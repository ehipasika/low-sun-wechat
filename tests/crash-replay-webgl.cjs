// Run with a local playwright-core and Chrome. Routes serve the current checkout only.
const {chromium}=require(process.env.PW_LIB || 'playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXE||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl']});
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true});
 const errors=[];
 p.on('pageerror',e=>{console.log(e);errors.push(String(e))});
 p.on('console',m=>{if(['warning','error'].includes(m.type()) || m.text().includes('Replay')) console.log(m.text().slice(0,260))});
 await p.route('**/*',async route=>{
  const u=new URL(route.request().url()),n=path.resolve('.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
  if(u.host!=='127.0.0.1:12345'||!n.startsWith(process.cwd()+path.sep)||!fs.existsSync(n))return route.abort();
  return route.fulfill({path:n});
 });
 await p.goto('http://127.0.0.1:12345/?cap&scale=.3&dpr=.6&pietons=0&envsize=32&hud=0&menu=0&voix=0');
 await p.waitForFunction(()=>window.__ready,null,{timeout:45000});
 console.log('ready');
 const compact=process.env.DRIVE4==='1';
 const result=await p.evaluate(async compact=>{
  const {game:g}=window,r=g.replay,c=g.crash,w=g.world;
  if(compact)r.onSegment(()=>{});
  const {trafficCar,mulberry32}=await import('./src/world.js');
  const rng=mulberry32(11);
  w.p.v=36;w.traffic.length=0;
  for(const s of [49,59,69]) w.traffic.push({...trafficCar(rng,0,s),v:4,cur:4});
  window.__input={gas:1,brake:0,steer:0};
  const num=36,raw=[],key=[];
  function pixels(){
    const gl=g.gl,a=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
    gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,a);
    return a;
  }
  for(let i=0;i<num;i++){
    if(i===20) c.explosion(c.pb);
    __frame(1000/30);
    raw.push({p:c.P.n,d:c.D.n,cam:c.cam.cuts});
    if(i===14||i===23||i===35) key.push([i,pixels()]);
  }
  if(!r.available) throw Error('no recording');
  const clip=r.clip, data=await r.encode(clip),decoded=await r.decode(data);
  if(compact&&decoded.version!=='drive4')throw Error('missing compact mode');
  const state=()=>[w.p.s,g.time,g.score.total,g.garage.coins,g.playerHp.snapshot().hp];
  const before=state(),test=[];
  r.play(decoded);
  r.angle(1);
  for(const [i,a] of key){
    r.seek(i/(num-1));__frame(0);
    const v=r.viewer;
    if(!v)throw Error('stopped');
    const b=pixels();
    const err=b.reduce((t,x,j)=>t+Math.abs(x-a[j]),0)/b.length;
    test.push({i,err,recorded:raw[i],shown:{p:v.crash.P.n,d:v.crash.D.n,cam:v.crash.cam.cuts}});
  }
  window.wx={getWindowInfo:()=>({windowWidth:360,windowHeight:740}),
    createCanvas:()=>document.createElement('canvas'),createImage:()=>new Image()};
  await import('./wx_hud.js');
  r.seek(.35);if (r.viewer.paused) r.toggle();
  __frame(0);
  const touch=(x,y)=>window.__wxHudOnTouchStart(x,y,13);
  if(!touch(44,685)||!r.viewer.paused) throw Error('pause');
  const angles=new Set(),hold=r.viewer.elapsed;
  for(let j=1;j<=4;j++){
    if(!touch(40+(j*69),638))throw Error('camera button');
    __frame(0);
    if(r.viewer.angle!==j || r.viewer.elapsed!==hold)throw Error('camera time');
    angles.add(pixels().reduce((a,b)=>a+b,0));
  }
  if(angles.size!==4) throw Error('camera views identical');
  touch(138,690);__frame(0);
  if(Math.abs(r.viewer.elapsed/r.viewer.duration-.37)>.02)throw Error('scrub');
  window.__wxHudOnTouchEnd(138,690,13);
  touch(40,58);
  if(r.viewer)throw Error('exit');
  const after=state();
  __frame(16);
  if(!touch(268,680) || !window.__wxHudCanEndRound()) throw Error('launch');
  __frame(33);
  c.explosion(c.pb);__frame(33);__frame(33);
  c.fadePhase=1;__frame(33);
  if(!window.__wxHudIsPaused() || !r.available) throw Error('missing settlement or replay');
  const earned=g.garage.coins;
  if(!touch(120,618)||!r.viewer) throw Error('settlement watch');
  __frame(33);__frame(33);
  if(!touch(40,58)||r.viewer||!window.__wxHudIsPaused()||g.garage.coins!==earned) throw Error('settlement restore');
  return {test,before,after,size:data.length,frames:clip.frames.length,gl:g.gl.getError()};
 },compact);
 console.log(JSON.stringify(result));
 assert.deepEqual(result.before,result.after);assert.equal(result.gl,0);
 for(const t of result.test){
   if(!compact)assert.deepEqual(t.recorded,t.shown);
   else {
     assert.equal(t.recorded.d,t.shown.d);assert.equal(t.recorded.cam,t.shown.cam);
     if(t.recorded.p>20)assert.ok(t.shown.p>0);
   }
   assert.ok(t.err<6);
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
