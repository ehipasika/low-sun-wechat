// Run beside tests/arcade-ui.cjs. Exercise the real renderer and WeChat touch
// handlers, including the switch from procedural preview to the live road.
const {chromium}=require(process.env.PW_LIB || 'playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_EXE,headless:true,
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl']});
  try{
    for(const [width,height,inset] of [[390,844,59],[360,640,48],[320,568,24]]){
      const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,hasTouch:true});
      const errors=[];
      p.on('pageerror',e=>{console.error(e);errors.push(String(e));});
      p.on('console',m=>{if(['warning','error'].includes(m.type()))console.log(m.text().slice(0,420));});
      await p.route('**/*',route=>{
        const u=new URL(route.request().url());
        if(u.pathname.startsWith('/game-assets/coach/coach_motion-') && u.pathname.endsWith('.webp')){
          return route.fulfill({path:path.resolve('src/coach_motion.webp')});
        }
        const file=path.resolve('.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
        if(u.hostname!=='localhost'||!file.startsWith(process.cwd()+path.sep)||!fs.existsSync(file))return route.abort();
        if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="UTF-8">'});
        if(u.pathname==='/wx_hud.js')return route.fulfill({contentType:'text/javascript',
          body:fs.readFileSync(file,'utf8')+'\nwindow.probe={ui,get buttons(){return buttons},layout:arcade.garageLayout,draw:redrawHudCanvas};'});
        return route.fulfill({path:file});
      });
      await p.goto('http://localhost/?cap&scale=.35&pietons=0&envsize=32&hud=0&menu=0&voix=0'+(width===320?'&ldr':''));
      const result=await p.evaluate(async ({inset,save})=>{
        const create=document.createElement.bind(document), ImageType=window.Image;
        const localFetch=window.fetch.bind(window), touch={};
        const pics={};
        function check(v,msg){if(!v)throw Error(msg);}
        window.wx={getWindowInfo:()=>({windowWidth:innerWidth,windowHeight:innerHeight,pixelRatio:2,statusBarHeight:inset}),
          getMenuButtonBoundingClientRect:()=>({top:inset,bottom:inset+32,left:innerWidth-102}),
          onTouchStart:f=>touch.start=f,onTouchMove:f=>touch.move=f,onTouchEnd:f=>touch.end=f,
          onTouchCancel(){},onHide(){},onShow(){},
          createCanvas:()=>create('canvas'),createImage:()=>new ImageType()};
        await import('./wx_adapter.js');
        // Select stepped frames and resolve binary assets only from this checkout.
        window.__wxSearch=location.search;
        window.fetch=localFetch;
        await import('./game.js');
        const g=window.game, gl=g.gl;
        g.sound.start=()=>{}; // No audio SDK or CDN in this graphics test.
        check(window.__ready && window.__wxDiag.vaoMode==='virtual','WeChat WebGL adapter');
        const send=(phase,x,y,id)=>touch[phase]({changedTouches:[{identifier:id,clientX:x,clientY:y}]});
        function view(name) {
          __frame(33);
          check(gl.getError()===0,'WebGL error at '+name);
          if(name&&save)pics[name]=gl.canvas.toDataURL().split(',')[1];
        }
        function tap(id,name) {
          const b=probe.buttons.find(b=>b.id===id);
          check(b,'missing button '+id);
          const x=b.x+b.w/2,y=b.y+b.h/2;
          send('start',x,y,1);send('end',x,y,1);
          view(name);
        }
        g.garage.depositRoundEarnings(12400);
        probe.draw();
        tap('open-garage','garage');tap('vehicles','coach');
        if(innerWidth===390){
          const until=performance.now()+15000;
          while(!__wxDiag.hero.includes(':glb') && performance.now()<until)await new Promise(resolve=>setTimeout(resolve,30));
          check(__wxDiag.hero.includes(':glb'),'original coach mesh');
          view('coach-glb');
        }
        tap('next-car','jetta');
        const before=g.world.p.s, coins=g.garage.coins;
        check(__wxDiag.hero.startsWith('jetta_95:proc'),'procedural Jetta');
        check(g.getActiveVehicleConfig().vehicleId==='jetta_95','preview');
        const {header,deck}=probe.layout;
        function pixels(y){
          const data=new Uint8Array(gl.drawingBufferWidth*4);
          gl.readPixels(0,gl.drawingBufferHeight-Math.round(y*2),gl.drawingBufferWidth,1,gl.RGBA,gl.UNSIGNED_BYTE,data);
          return data;
        }
        const mid=deck-.21*innerWidth, car=pixels(mid);
        const wallY=header+Math.max(innerWidth*.074,deck-header-innerWidth*.574);
        const wall=pixels(wallY);
        const letters = new Uint8Array(gl.drawingBufferWidth*4*40);
        gl.readPixels(0,gl.drawingBufferHeight-Math.round(wallY*2)-20,gl.drawingBufferWidth,40,gl.RGBA,gl.UNSIGNED_BYTE,letters);
        check(letters.filter((n,i)=>i%4===0 && i%wall.length<wall.length*.4 && n>letters[i+1]+50).length>240,'red shop lettering');
        send('start',innerWidth/2,mid,2);
        send('move',innerWidth*.89,mid,2);send('end',innerWidth*.89,mid,2);
        view('turned');
        const pixelsAfter=pixels(mid),wallAfter=pixels(wallY);
        check(car.some((n,i)=>Math.abs(n-pixelsAfter[i])>20),'car did not turn');
        check(wall.every((n,i)=>n===wallAfter[i]),'room moved during drag');
        tap('settings');tap('done');tap('buy-car');
        check(probe.ui.screen==='garage' && probe.ui.garageTab==='vehicles','settings return');
        check(g.garage.coins===coins&&g.garage.selectedVehicleId==='santana_coach','locked purchase');
        const ids=['santana_coach','jetta_95','crown_taxi','crown_boss','santana_gold94'];
        for(const i of [2,3,4,0,1]){
          tap('car-'+i,'v'+i);
          check(g.getActiveVehicleConfig().vehicleId===ids[i] && !__wxDiag.hero.startsWith('procErr'),'thumbnail '+i);
        }
        check(g.world.p.s===before && !g.garage.trialVehicleId,'preview modified driving state');
        tap('back');tap('back');view();
        check(g.getActiveVehicleConfig().vehicleId==='santana_coach','restore selected car');
        check(g.world.cruise>0 && g.world.p.s>before,'road did not resume');
        if(innerWidth===390){
          g.garage.depositRoundEarnings(47600);
          tap('open-garage');tap('vehicles');tap('car-1');tap('buy-car');
          check(g.garage.coins===0 && g.garage.selectedVehicleId==='jetta_95','purchase');
          tap('back');tap('garage-launch');view();
          check(g.getActiveVehicleConfig().vehicleId==='jetta_95' && __wxHudCanEndRound(),'launch after purchase');
        }
        return pics;
      },{inset,save:!!process.env.UI_SHOTS});
      for(const [name,data] of Object.entries(result))fs.writeFileSync(path.join(process.env.UI_SHOTS,'bay-'+width+'-'+name+'.png'),Buffer.from(data,'base64'));
      assert.deepEqual(errors,[]);
      console.log('PASS workshop '+width+'x'+height);
      await p.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
