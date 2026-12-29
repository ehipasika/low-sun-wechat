// Run with playwright-core, from the project root. No SDK requests leave localhost.
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PW_LIB || 'playwright-core');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_EXE,headless:true});
  try {
    for (const [width,height] of [[320,568],[360,640],[390,844]]) {
      const p=await browser.newPage({viewport:{width,height}});
      await p.route('**/*',route=>{
        const u=new URL(route.request().url()), file=path.resolve('.'+u.pathname);
        if(u.hostname!=='localhost')return route.abort();
        if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="UTF-8">'});
        if(!file.startsWith(process.cwd()+path.sep)||!fs.existsSync(file))return route.abort();
        if(u.pathname==='/wx_hud.js')return route.fulfill({contentType:'text/javascript',
          body:fs.readFileSync(file,'utf8')+'\nwindow.probe={ui,draw:redrawHudCanvas,get buttons(){return buttons},canvas:hudCanvas};'});
        return route.fulfill({path:file});
      });
      await p.goto('http://localhost/');
      const out=await p.evaluate(async capture=>{
        const {GarageManager}=await import('./src/core/garage.js');
        const g=new GarageManager(),images=[],snapshots={};
        let starts=0,shares=0,onShow;
        const hides=[],shows=[];
        const inset=innerWidth===390?59:innerWidth===320?24:48;
        window.wx={getWindowInfo:()=>({windowWidth:innerWidth,windowHeight:innerHeight,pixelRatio:1,statusBarHeight:inset}),
          getMenuButtonBoundingClientRect:()=>({top:inset,bottom:inset+32,left:innerWidth-102}),
          createCanvas:()=>document.createElement('canvas'),createImage:()=>{const i=new Image(); images.push(i);return i;},
          onHide:fn=>hides.push(fn),onShow:fn=>{onShow=fn;shows.push(fn);},shareAppMessage:()=>shares++};
        window.game={garage:g,crash:{on:false,setMode(b){this.on=b}},applyHeroBuild(){},resetStageState(){},
          restartRound(){starts++},sound:{setMuted(){}},world:{p:{v:20}}};
        await import('./wx_hud.js');
        await Promise.all(images.map(img=>img.decode()));
        const {ui,draw,canvas}=probe;
        function check(x,err){if(!x) throw Error(ui.screen+': '+err)}
        function view(name){
          ui.toastText='';draw();
          for (const {id,x,y,w,h} of probe.buttons) {
            check(x>=0 && y>=0 && x+w<=innerWidth+1 && y+h<=innerHeight+1,'out of bounds '+id);
          }
          if(name&&capture)snapshots[name]=canvas.toDataURL().split(',')[1];
        }
        function tap(id,name) {
          const b=probe.buttons.find(b=>b.id===id);
          check(b,'missing '+id);
          const {x,y,w,h}=b;
          check(__wxHudOnTouchStart(x+w/2,y+h/2,1),id);
          __wxHudOnTouchEnd(x+w/2,y+h/2,1);
          view(name);
        }
        ui.progress=.5;view('boot');ui.progress=null;view('cover');
        const pixels=canvas.getContext('2d').getImageData(0,0,innerWidth,inset+1).data;
        for(let i=3;i<pixels.length;i+=4)check(pixels[i]===255,'uncovered top safe area');
        const gear=probe.buttons.find(b=>b.id==='settings');
        check(gear.x+gear.w<innerWidth-102,'gear overlaps WeChat capsule');
        tap('settings','settings');check(ui.screen==='settings','gear did not open settings');
        tap('mute');tap('noBuzz');tap('done');
        tap('stages','stage');tap('stage-2');tap('mode-safe');tap('confirm-stage');
        check(ui.stageIdx===2&&ui.mode==='safe','stage or mode');
        tap('checkin','checkin');tap('sign');tap('sign');check(g.coins===100,'sign-in duplicate');
        tap('licence','licence');tap('tasks','tasks');tap('back');
        tap('board','friends');tap('tab-2','cities');tap('tab-1','group');
        tap('next-page');tap('prev-page');tap('rules','rules');tap('weekly-action');
        tap('board-more','weekly');tap('weekly-action');tap('boast');check(shares===1,'share');
        tap('video-double');check(!g.state.driver.double,'ad unavailable');
        tap('back');tap('open-garage','garage');tap('vehicles');tap('next-car','vehicles');
        tap('trial','trial');tap('confirm-trial');check(!g.trialVehicleId&&starts===0,'free trial bypass');
        tap('cancel-trial');tap('back');tap('skins','skins');tap('back');tap('back');
        tap('lesson','tutorial');tap('start-tutorial','driving');tap('menu-btn','pause');
        check(__wxHudIsPaused(),'pause');tap('resume');check(!__wxHudIsPaused(),'resume');
        tap('menu-btn');tap('home');tap('board');tap('rush');
        check(starts===2&&ui.mode==='crash','rush');
        const summary={pts:12400,maxMult:4,tours:2,autos:4,addedCoins:g.depositRoundEarnings(12400).added};
        check(__wxOnRoundEnd(summary)&&!__wxOnRoundEnd(summary),'duplicate settlement');view('settle');
        tap('st-bonus');check(g.coins===12500,'ad skipped');
        tap('back');tap('tasks');tap('task-0');tap('task-0');tap('task-1');
        check(g.coins===13800,'task rewards');tap('back');
        tap('board');tap('tab-1');tap('my-rank','rank');tap('back');
        tap('open-garage');tap('part-0');tap('upgrade');check(g.upgrades.armor===2,'upgrade');
        tap('back');
        let report;
        window.safeDriveServices={
          rewardedAdUnitId:'test-only',
          submit:r=>{report=r},
          loadBoard:async({kind})=>kind==='friends'?[{name:'测试车手',score:18000},{name:'我',me:true,score:12400}]:[]
        };
        let close;
        window.wx.createRewardedVideoAd=()=>({
          onClose:fn=>{close=fn},onError(){},show(){close({isEnded:true})}
        });
        const settleAsync=()=>new Promise(r=>setTimeout(r,0));
        onShow({query:{board:'0'}});await settleAsync();view('fixture');
        check(ui.screen==='board','share deep link');
        tap('video-double');await settleAsync();view();
        check(g.state.driver.double,'ad grant');
        tap('rush');
        const before=g.coins;
        const added=g.depositRoundEarnings(4000).added;
        __wxOnRoundEnd({pts:4000,addedCoins:added});await settleAsync();view();
        check(report.best===12400 && report.score===4000,'ad inflated score');
        check(g.coins===before+2*added,'double payout');
        tap('st-bonus');await settleAsync();view();tap('st-bonus');await settleAsync();view();
        check(g.coins===before+2*added+2000,'duplicate bonus');
        tap('st-garage');tap('vehicles');tap('next-car');tap('trial');tap('confirm-trial');
        await settleAsync();view();check(g.trialVehicleId==='jetta_95','trial not applied');
        tap('menu-btn');tap('restart');
        check(!g.trialVehicleId && g.selectedVehicleId==='santana_coach','trial carried over');
        tap('menu-btn');tap('home');
        const {installRanks}=await import('./src/rank_wx.js');
        const {period}=await import('./src/core/driver.js');
        const week=period().week, time=Date.now();
        let reads=0,chosen='',native,login=0,gets=0,edits=0;
        const buttonsLive=new Set();
        // Drive real WeChat lifecycle hooks without touching a live account.
        wx.createUserInfoButton=options=>{
          const {style}=options;
          check(style.left>=0&&style.left+style.width<=innerWidth&&style.top>inset&&
            style.top+style.height<=innerHeight-22,'native bounds');
          const button={options,onTap(fn){this.tap=fn},hide(){this.hidden=true;},
            destroy(){buttonsLive.delete(this);},show(){this.hidden=false;}};
          native=button;buttonsLive.add(button);
          check(buttonsLive.size===1,'duplicate native overlay');
          return button;
        };
        wx.login=({success})=>{login++;success({code:'not-for-upload'});};
        wx.getUserInfo=({success,withCredentials})=>{
          check(withCredentials,'expected CloudID');gets++;success({cloudID:'proof'});
        };
        let player={name:'车手 A12BC3',runs:23,seen:g.state.runs,shared:false,revision:0};
        const list=Array.from({length:100},(_,i)=>({name:'车手 '+(i+1),score:60000-50*i,rank:i+1,title:'油门焊死'}));
        const mine={me:true,name:'车手 88',score:12400,rank:122,gap:800};
        wx.cloud={init(){},async callFunction({data}) {
          if(data.op==='driver')return {result:{ok:true,week,player}};
          if(data.op==='profile'){
            check(!data.userInfo&&!data.avatarUrl&&!data.name&&!data.code,'unexpected private data');
            check(data.hide||data.cloudID==='proof','invalid proof');
            edits++;
            player={...player,revision:edits,shared:!data.hide,name:data.hide?'车手 A12BC3':'珠江小车手',
              avatar:data.hide?'':'src/coach_lam.png'};
            return {result:{ok:true,week,player}};
          }
          if(data.op==='district'){chosen=data.area;return {result:{ok:true,week,area:chosen}}}
          check(data.op==='snapshot','unexpected operation');reads++;
          return {result:{ok:true,week,serverTime:time,life:{time,top:list,mine},weekly:{time,top:list,mine,
            group:[list[0],{...mine,rank:2}],districts:[{name:'海珠区',score:132000,rank:1}]},
            previous:{week:week-1,best:13000,rank:4}}};
        }};
        const service=installRanks(wx);
        await settleAsync();view('player-cover');
        check(!native&&!login&&!gets,'automatic user info prompt');
        tap('licence');await settleAsync();view('driver-anon');
        const first=native;
        check(first&&service.playerStatus().level===5,'cloud progress');
        await first.tap({errMsg:'getUserInfo:fail auth deny'});view();
        check(!edits&&!login&&!gets&&first===native,'denial should keep anonymous');
        await first.tap({userInfo:{nickName:'untrusted'}});
        await settleAsync();view();
        const avatars=images.filter(img=>img.src.endsWith('/src/coach_lam.png'));
        check(avatars.length===2,'one shared avatar image should load');
        await avatars[1].decode();
        view('driver-wechat');
        check(login===1&&gets===1&&edits===1&&service.playerStatus().name==='珠江小车手','profile sync');
        check(first.hidden&&native!==first&&native.options.style.width<first.options.style.width,'wrong overlay');
        const anon=probe.buttons.find(b=>b.id==='hide-profile');
        check(native.options.style.left+native.options.style.width<anon.x,'anonymous button occluded');
        const stale=native;
        tap('rank-2');await settleAsync();view('driver-group');
        check(!buttonsLive.size&&ui.screen==='board','native button survived navigation');
        await stale.tap({cloudID:'proof'});check(edits===1,'stale tap');
        tap('back','driver-home');tap('licence');await settleAsync();view();
        tap('hide-profile');await settleAsync();view();
        check(edits===2&&!service.playerStatus().shared,'anonymity');
        await native.tap({cloudID:'proof'});await settleAsync();view();
        check(edits===3&&login===1&&gets===1,'direct CloudID');
        tap('rank-1');await settleAsync();view();
        check(!buttonsLive.size&&probe.buttons.some(b=>b.id==='scope'),'weekly shortcut');
        tap('back');tap('licence');await settleAsync();view();
        tap('rank-0');await settleAsync();view();
        check(!buttonsLive.size&&probe.buttons.some(b=>b.id==='scope'),'life shortcut');
        tap('back');tap('licence');await settleAsync();view();
        ui.progress=.2;view();check(!buttonsLive.size,'boot overlay');
        ui.progress=null;view();check(buttonsLive.size===1,'button restoration');
        hides.forEach(fn=>fn());view();check(!buttonsLive.size,'background button');
        shows.forEach(fn=>fn({}));view();check(buttonsLive.size===1,'foreground button');
        window.game.replay={viewer:{clean:true,clip:{},cuts:[],elapsed:1,duration:3}};view();check(!buttonsLive.size,'replay button');
        window.game.replay=null;view();check(buttonsLive.size===1,'replay closed');
        tap('back');
        tap('board');await settleAsync();view('global');
        tap('next-page');tap('my-rank');tap('scope');await settleAsync();view('global-week');
        tap('tab-1');await settleAsync();view('server-team');tap('board-more','server-prize');tap('back');
        tap('tab-2');await settleAsync();view('district');tap('choose-area','choose');tap('area-3');
        await settleAsync();view();
        check(chosen==='海珠' && reads===1,'all pages must share one snapshot');
        return snapshots;
      },!!process.env.UI_SHOTS && width===360);
      if(process.env.UI_SHOTS)for(const [name,img] of Object.entries(out))fs.writeFileSync(path.join(process.env.UI_SHOTS,'ui-'+name+'.png'),Buffer.from(img,'base64'));
      console.log('PASS UI '+width+'x'+height);
      await p.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
