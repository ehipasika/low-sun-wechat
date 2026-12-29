// Drive4. The camera, player, clock, cues and cuts have one sample per
// original render tick. Moving scenery has its own clock in simulation time.
import {Reader, Writer} from './replay_pack.js';
import {strToU8, strFromU8} from './replay_deflate.js';
const check=b=>{if(!b) throw Error('Invalid replay track');};
const keyFields=['D','M'];
const KEY=1, SCENE=2, TRAFFIC=4;
const q=(n,s)=>Math.round(n*s);
const encodeJSON=(w,json)=>{
  const b=strToU8(json);
  w.uint(b.length);w.space(b.length);w.data.set(b,w.pos);w.pos+=b.length;
};
function readJSON(r,parse) {
  const size=r.uint();
  check(size>0 && size<=1048576 && size<=r.data.length-r.pos);
  const bytes=r.data.subarray(r.pos,r.pos+size);r.pos+=size;
  return parse?parse(bytes):JSON.parse(strFromU8(bytes));
}
// Reuse the previous object layout until a field, actor or array changes.
// Numbers use fixed point deltas, IDs stay integers. Never mutate a template.
function writeTrack(w,obj,prev,scale=1000) {
  const values=[];
  const shape=JSON.stringify(obj,(_,v)=>{
    if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v*scale)>=2**45)return v;
    values.push(q(v,scale));return 0;
  });
  const changed=shape!==prev?.shape;
  w.uint(+changed);
  if(changed) encodeJSON(w,shape);
  w.delta(values,prev?.values);
  return {shape,values};
}
function readTrack(r,parse,prev,scale=1000) {
  const shape=r.uint()?readJSON(r,parse):prev?.shape;
  const values=r.delta(prev?.values,262144)||[];
  let i=0;
  function restore(v,depth) {
    check(depth<48);
    if(v===0) {check(i<values.length);return values[i++]/scale;}
    if(!v||typeof v!=='object') return v;
    const dest=Array.isArray(v)?[]:{};
    for(const k of Object.keys(v))dest[k]=restore(v[k],depth+1);
    return dest;
  }
  const value=restore(shape,0);
  check(value && i===values.length);
  return {shape,values,value};
}
// Keep the visible transform, box dimensions, material, attached-part ID and
// fade. Physics timers far from the fade threshold do not affect rendering.
function pieces(a,kind,decode) {
  if(!a)return null;
  const n=a[1], vehicle=kind==='D';
  check(a[0]===0 && n>0 && n<=(vehicle?250:460) && a.length===2+n*(vehicle?25:17));
  const b=a.slice();
  for(let i=2;i<a.length;i++) {
    const col=Math.floor((i-2)/n);
    let v=a[i];
    const step=col<3?100:col<7?50:col<10?20:col<14?50:col===14?500:col>=20&&col<=22?20:col===24?500:10000;
    if(!decode && col===14)v=vehicle?0:Math.min(6000,v);
    if(!decode && col===24)v=Math.min(12000,Math.max(0,v));
    b[i]=decode?v*step:Math.round(v/step);
  }
  return b;
}
const sparks=[100,100,100,10,10,10,100,100,100,32,32,32,32,10,10,50,1,1,100,1,50,100];
const grains=[100,1,1,100,100,10,10,10,100,100,100,50,32,32,32,32,10,10,100,50];
// Stratify only secondary smoke, dust and spark emissions. Keep flashes,
// shock waves and their spawn tick even in a large burst.
function emission(data,scales) {
  if(!data)return null;
  const [start,end]=data,n=end-start,idx=[];
  const flash=scales===sparks?16:1;
  for(let j=0;j<n;j++){
    const type=data[2+flash*n+j];
    if((start+j)%5===0 || type===6 || type===7)idx.push(j);
  }
  if(!idx.length)return null;
  const out=[0,idx.length];
  for(let c=0;c<scales.length;c++)for(const j of idx) {
    const value=q(data[2+c*n+j],scales[c]);
    out.push(c===(scales===sparks?7:9)?Math.max(1,value):value);
  }
  return out;
}
function expand(a,scales) {
  if(!a)return null;
  const n=a[1];
  check(a[0]===0 && n>0 && a.length===2+n*scales.length);
  for(let j=2;j<a.length;j++)a[j]/=scales[Math.floor((j-2)/n)];
  return a;
}
function tracks(w,a) {
  w.uint(a.head);w.uint(a.count);w.uint(a.start);
  const b=a.values.map(x=>q(x,100));
  for(let i=b.length-1;i>=8;i--)b[i]-=b[i-8];
  w.delta(b);
}
function readTracks(r) {
  const head=r.uint(),count=r.uint(),start=r.uint(),values=r.delta(null,13600)||[];
  for(let i=8;i<values.length;i++)values[i]+=values[i-8];
  return {head,count,start,values:values.map(n=>n/100)};
}
function actors(f) {
  // Rendering sorts by proximity every tick. Match undamaged vehicles by
  // their stable paint/plate seed, parked vehicles by their road coordinate.
  return f.cars.filter(a=>!a[9]).sort((a,b)=>a[8]-b[8] || a[0]-b[0] || a[1]-b[1]);
}
function scene(f,cars) {
  // Rebuild bone matrices and shadows from the same 14 recorded joints.
  return {cars,rags:f.rags.map(({os,ombre,...r})=>r),
    chus:f.chus,palmes:f.palmes,jets:f.jets,lum:f.lum,fire:f.fire};
}
// Every render tick carries the pose of every impacted vehicle. The order is
// stable until a new scene sample. Use the original mm / int16 steps inside
// the 1e4 core track, leaving damage and cosmetic timers on the slower track.
function poses(cars) {
  const values=[];
  for(const c of cars) {
    const b=c[9];
    values.push(b[2]/10,b[3]/10,b[4]/10,b[5]/1e4,b[6]/1e4,b[7]/1e4,b[8]/1e4,c[4]/10,b[17]||0);
  }
  return values;
}
function applyPoses(cars,values) {
  if(values===undefined)return cars; // Original Drive4 cards
  check(Array.isArray(values) && values.length===cars.length*9 && values.every(Number.isFinite));
  return cars.map((c,i)=>{
    const row=c.slice(),b=row[9]=c[9].slice(),p=i*9;
    for(let j=0;j<3;j++)b[j+2]=Math.round(values[p+j]*1e4)/1000;
    for(let j=3;j<7;j++)b[j+2]=Math.round(values[p+j]*1e4);
    row[0]=b[2];row[1]=b[3];row[4]=values[p+7]*10;b[17]=values[p+8];
    return row;
  });
}
export class CompactRecorder {
  constructor(){this.writer=new Writer();}
  pack(f,finish=false) {
    const w=this.writer;w.pos=0;
    const prev=f.key?{}:this.last;
    check(prev);
    const cut=f.director.cuts!==prev.cut || !!f.director.on!==prev.on;
    const cars=f.cars.filter(a=>a[9]).sort((a,b)=>a[9][0]-b[9][0]);
    const bodies=cars.map(c=>c[9][0]).join(',');
    const contact=f.events.some(e=>e[1]==='contact');
    const changed=bodies!==prev.bodies;
    const snapshot=f.key || finish || cut || changed || f.sim-prev.sceneSim>=.10 || f.t-prev.sceneAt>=.22 ||
      f.D?.[1]!==prev.dc || f.M?.[1]!==prev.mc || f.rags.length!==prev.rags ||
      (contact && !prev.contact) || f.events.some(e=>e[1]==='explosion');
    const traffic=f.key || finish || changed || f.sim-prev.carSim>=.38 || f.t-prev.carAt>=.78;
    w.uint(+f.key | (snapshot?SCENE:0) | (traffic?TRAFFIC:0));
    const now=q(f.t,1e6);
    w.uint(now-(prev.now||0));prev.now=now;
    if(snapshot) {
      prev.sceneAt=f.t;prev.sceneSim=f.sim;
      prev.scene=writeTrack(w,scene(f,cars),prev.scene);
      for(const k of keyFields) {
        const a=pieces(f[k],k,false);
        w.delta(a,prev[k]);prev[k]=a;
      }
    }
    if(traffic){
      prev.carAt=f.t;prev.carSim=f.sim;
      const cars=[];
      for(const a of actors(f))for(let i=0;i<9;i++)cars.push(q(a[i],i===8?100000:i===3?1000:100));
      w.delta(cars,prev.cars);prev.cars=cars;
    }
    prev.cut=f.director.cuts;prev.on=!!f.director.on;prev.dc=f.D?.[1];prev.mc=f.M?.[1];
    prev.rags=f.rags.length;prev.bodies=bodies;prev.contact=contact;
    const {time,sim,ts,fade,envTick,glb,base,built,p,hero,dyn,director,subjects,cam,feux,
      holes,gone,marks,absent,hud,events,audio}=f;
    prev.core=writeTrack(w,{time,sim,ts,fade,envTick,glb,base,built,p,hero,dyn,director,subjects,cam,
      ground:f.ground,rigid:poses(cars)},prev.core,10000);
    prev.static=writeTrack(w,{feux,holes,gone,marks,absent,hud},prev.static);
    if(events.length || audio.length){w.uint(1);encodeJSON(w,JSON.stringify([events,audio]));}else w.uint(0);
    for(const k of ['P','Gr']){
      const a=f[k],scales=k==='P'?sparks:grains;
      w.delta(emission(a[0],scales));
      if(a.length>1) {
        w.uint(1);w.uint(q(a[1],1e6));w.uint(a[2]>>>0);
        w.uint(q((a[3]+210000),100));w.uint(+a[4]);w.delta(emission(a[5],scales));
      }else w.uint(0);
    }
    tracks(w,f.sk);tracks(w,f.or);
    this.last=prev;
    return w.data.slice(0,w.pos);
  }
}

function open(bytes,last,parse) {
  const r=new Reader(bytes),flags=r.uint(),key=!!(flags&KEY);
  check(flags<8 && (key ? flags===7 : !!last));
  const prev=key?{}:last;
  const now=(prev.now||0)+r.uint(),t=now/1e6;
  let scene=prev.scene,cars=prev.cars;
  if(flags&SCENE){
    const track=readTrack(r,parse,prev.scene?.track);
    scene={track,t};
    for(const k of keyFields){
      const a=r.delta(prev.scene?.[k],8192);
      scene[k]=a;track.value[k]=pieces(a,k,true);
    }
  }
  if(flags&TRAFFIC){
    const values=r.delta(prev.cars?.values,9216)||[];
    check(values.length%9===0);
    const value=[];
    for(let i=0;i<values.length;i+=9) {
      const a=[];
      for(let j=0;j<9;j++)a.push(values[i+j]/(j===8?100000:j===3?1000:100));
      value.push(a);
    }
    cars={values,value,t};
  }
  return {r,state:{scene,cars,now},t,key};
}
export function unpackCompact(bytes,last,parse) {
  const {r,state,t,key}=open(bytes,last,parse);
  state.core=readTrack(r,parse,key?null:last.core,10000);
  state.static=readTrack(r,parse,key?null:last.static);
  const [events,audio]=r.uint()?readJSON(r,parse):[[],[]];
  const f={...state.core.value,...state.static.value,...state.scene.track.value,t,key,events,audio};
  if(state.scene.t===t)state.scene.sim=f.sim;
  if(state.cars.t===t)state.cars.sim=f.sim;
  check(Array.isArray(f.cars) && Array.isArray(f.rags));
  for(const rag of f.rags)check(Array.isArray(rag.P)&&rag.P.length===42&&rag.P.every(Number.isFinite));
  f.cars=applyPoses(f.cars,f.rigid).concat(state.cars.value);
  for(const k of ['P','Gr']){
    const scales=k==='P'?sparks:grains;
    const a=expand(r.delta(null,72000),scales);
    f[k]=r.uint()?[a,r.uint()/1e6,r.uint(),r.uint()/100-210000,r.uint(),expand(r.delta(null,72000),scales)]:[a];
  }
  f.sk=readTracks(r);f.or=readTracks(r);
  check(r.pos===bytes.length);
  return {frame:f,state};
}
const mix=(a,b,u)=>a+(b-a)*u;
function lerpPieces(a,b,u) {
  if(!a || !b)return a;
  const n=a[1],m=b[1],out=a.slice();
  for(let i=0;i<Math.min(n,m);i++) {
    // Swap-removal can put a completely unrelated shard at the same index.
    if(a[2+7*n+i*3]!==b[2+7*m+i*3]||a[2+10*n+i*4]!==b[2+10*m+i*4]||
      Math.abs(a[2+i]-b[2+i])>1e5)continue;
    for(let j=0;j<3;j++)out[2+j*n+i]=mix(a[2+j*n+i],b[2+j*m+i],u);
    const p=2+n*3+i*4,q=2+m*3+i*4;
    let dot=0;
    for(let j=0;j<4;j++)dot+=a[p+j]*b[q+j];
    const scale=dot<0?-1:1;
    let norm=0;
    for(let j=0;j<4;j++){
      const v=out[p+j]=mix(a[p+j],scale*b[q+j],u);norm+=v*v;
    }
    if(norm>0)for(let j=0;j<4;j++)out[p+j]*=10000/Math.sqrt(norm);
  }
  return out;
}
const angle=(a,b,u)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*u;
function lerpBody(x,y,u) {
  const v=x.slice();
  for(let j=2;j<5;j++)v[j]=mix(x[j],y[j],u);
  const flip=x[5]*y[5]+x[6]*y[6]+x[7]*y[7]+x[8]*y[8]<0?-1:1;
  for(let j=5;j<=8;j++)v[j]=mix(x[j],flip*y[j],u);
  if(Number.isFinite(x[17])&&Number.isFinite(y[17]))v[17]=angle(x[17],y[17],u);
  return v;
}
function lerpCars(a,b,u,collided) {
  let bodies,traffic;
  return a.map((c,i)=>{
    const x=c[9];
    if(!x && !c[8])return c; // parked
    let other=b[i];
    if(x && x[0]!==other?.[9]?.[0]) {
      bodies??=new Map(b.filter(v=>v[9]).map(v=>[v[9][0],v]));
      other=bodies.get(x[0]);
    } else if(!x && (other?.[9] || c[8]!==other?.[8])) {
      traffic??=new Map(b.filter(v=>!v[9]).map(v=>[v[8],v]));
      other=traffic.get(c[8]);
      // At first contact the car leaves the traffic track. Its new scene
      // sample is also the endpoint of the approach, at scene precision.
      if(!other && collided) {
        const hit=collided.find(v=>v[8] && Math.abs(v[8]-c[8])<=.00051 && v[6]===c[6] && v[7]===c[7]);
        if(hit)other=[hit[0],hit[1],c[2],c[3],hit[4],hit[5],c[6],c[7],c[8]];
      }
    }
    const y=other?.[9];
    if(!other || c[8]!==other[8] || c[6]!==other[6] || c[7]!==other[7] ||
        x?.[0]!==y?.[0] || Math.abs(other[0]-c[0])>24 || Math.abs(other[1]-c[1])>12)return c;
    const row=c.slice();
    for(const j of [0,1,4,5])row[j]=mix(c[j],other[j],u);
    row[3]=angle(c[3],other[3],u);
    if(x&&y)row[9]=lerpBody(x,y,u);
    return row;
  });
}
function lerpRags(a,b,u) {
  return a.map((r,j)=>{
    const next=b[j];
    if(!next || r.perso!==next.perso || Math.abs(r.s-next.s)>10)return r;
    return {...r,s:mix(r.s,next.s,u),d:mix(r.d,next.d,u),y:mix(r.y,next.y,u),
      P:r.P.map((p,l)=>mix(p,next.P[l],u))};
  });
}
// Render between recorded ticks without advancing physics, audio or emitters.
// A change of world origin, camera cut or missing interval is a hard boundary.
export function betweenTicks(a,b,u) {
  if(!(u>0 && u<1) || a.base!==b.base || a.dyn!==b.dyn ||
     a.director.cuts!==b.director.cuts || a.director.on!==b.director.on ||
     b.t-a.t>.055 || b.t<=a.t || Math.abs(a.p.s-b.p.s)>10)return a;
  const vec=(v,w)=>v.map((x,i)=>mix(x,w[i],u));
  const unit=v=>{const m=Math.hypot(...v)||1;return v.map(x=>x/m);};
  const cross=(v,w)=>[v[1]*w[2]-v[2]*w[1],v[2]*w[0]-v[0]*w[2],v[0]*w[1]-v[1]*w[0]];
  const x=a.cam,y=b.cam;
  if(Math.hypot(...x.pos.map((p,i)=>p-y.pos[i]))>10 ||
      x.f.reduce((n,p,i)=>n+p*y.f[i],0)<.5)return a;
  const f=unit(vec(x.f,y.f)),up=unit(cross(f,vec(x.r,y.r)));
  const cam={pos:vec(x.pos,y.pos),f,u:up,r:cross(up,f),tanX:mix(x.tanX,y.tanX,u),tanY:mix(x.tanY,y.tanY,u)};
  const p={...a.p},ground={...a.ground};
  for(const k of ['s','d','v','steer','wheel','pitch','roll'])
    if(Number.isFinite(p[k])&&Number.isFinite(b.p[k]))p[k]=mix(p[k],b.p[k],u);
  if(Number.isFinite(p.yaw)&&Number.isFinite(b.p.yaw))p.yaw=angle(p.yaw,b.p.yaw,u);
  for(const k of ['y','pitch','roll'])
    if(Number.isFinite(ground[k])&&Number.isFinite(b.ground[k]))ground[k]=mix(ground[k],b.ground[k],u);
  return {...a,p,cam,ground,hero:lerpBody(a.hero,b.hero,u),cars:lerpCars(a.cars,b.cars,u),
    time:mix(a.time,b.time,u),sim:mix(a.sim,b.sim,u),rags:lerpRags(a.rags,b.rags,u),
    D:lerpPieces(a.D,b.D,u),M:lerpPieces(a.M,b.M,u)};
}
// Look ahead only as far as the next sample. Each track resets at keyframes.
// Reconstruct positions for the displayed frame, never for dropped render ticks.
export function interpolateCompact(f,state,frames,i) {
  function ahead(track,flag,k) {
    if(!track.next && track.scanned!==frames.length){
      track.next=null;
      track.scanned=frames.length;
      let s=state;
      for(let j=i+1;j<frames.length;j++) {
        if(frames[j].t-frames[j-1].t>.055)break;
        const b=frames[j].bytes;
        if(!(b[0]&(SCENE|TRAFFIC)))continue;
        s=open(b,s).state;
        // open() reads a delta from the preceding tick. We skipped ticks,
        // so only the sequentially decoded timeline has the correct time.
        if(b[0]&flag){
          track.next={...s[k],t:frames[j].t,sim:frames[j].sim};
          if(flag===TRAFFIC && b[0]&SCENE)track.next.collided=s.scene.track.value.cars;
          break;
        }
      }
    }
    return track.next;
  }
  // The physics clock slows down independently of the display clock.
  const progress=(a,b)=>b.sim>a.sim && f.sim>=a.sim && f.sim<=b.sim
    ? (f.sim-a.sim)/(b.sim-a.sim) : Math.min(1,(f.t-a.t)/(b.t-a.t));
  const a=state.scene,b=ahead(a,SCENE,'scene'),c=state.cars,d=ahead(c,TRAFFIC,'cars');
  let bodies=f.cars.slice(0,a.track.value.cars.length);
  if(b && b.t>a.t && f.t>a.t) {
    const u=progress(a,b),other=b.track.value;
    for(const k of keyFields)f[k]=lerpPieces(f[k],other[k],u);
    if(!f.rigid)bodies=lerpCars(bodies,other.cars,u);
    f.rags=lerpRags(f.rags,other.rags,u);
  }
  const traffic=d&&d.t>c.t&&f.t>c.t?lerpCars(c.value,d.value,progress(c,d),d.collided):c.value;
  f.cars=bodies.concat(traffic);
  const score=x=>Math.hypot(x[0]-f.p.s-22,(x[1]-(f.p.d||0))*1.4)*(x[9] ? .35 : 1)+(!x[9]&&!x[8]?18:0);
  f.cars.sort((x,y)=>score(x)-score(y));
}
