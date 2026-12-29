// Authoritative render samples for the stock game. No player input or collision
// solver runs on playback. Only the two cosmetic emitter pools advance between keys.
import { World } from './world.js';
import { derive } from './crash_phys.js';
import { buildVehicleRuntimeConfig } from './core/garage.js';
import { strToU8, strFromU8, deflateSync, inflateSync } from './replay_deflate.js';

import {packFrame,unpackFrame} from './replay_pack.js';
import {CompactRecorder,unpackCompact,interpolateCompact,betweenTicks} from './replay_compact.js';
const VERSION = 'drive3';
const compatible = v=>v==='drive4' || v===VERSION || v==='drive2' || v==='drive1';
const LIMIT = 24 * 1024 * 1024;
const MAX_FRAMES = 3600;
const q = v => Math.round(v * 1000) / 1000;
const cols = (p, names) => names.split(' ').map(k => [k, p[k].length / p.kind.length]);
const parts = 's d y q h col life rest kind idx own hero ctr sub feu';
const shards = 's d y q h col life rest style';
function fields(p, list) {
  if (!list) return Object.keys(p).filter(k => ArrayBuffer.isView(p[k])).map(k=>[k,1]);
  return cols(p.kind ? p : {...p,kind:p.style},list);
}
function rows(p,start=0,list) {
  if (p.n === start) return null;
  const data = [start,p.n];
  for (const [k,n] of fields(p,list)) {
    const v=p[k];
    for(let i=start*n;i<p.n*n;i++) data.push(list ? Math.round(v[i]*10000) : v[i]);
  }
  return data;
}
function putRows(p,data,list) {
  if (!data) { if(list) p.n=0; return; }
  const [start,end]=data;
  check(Number.isInteger(start) && Number.isInteger(end) && start>=0 && end>=start &&
    end <= (p.kind || p.style).length && (!list || start===0));
  // Cosmetic sparks can expire one step apart on different JS engines.
  // The recorded append offset wins. Hide any missing slots until the next
  // tick, and overwrite surplus particles instead of aborting the whole film.
  if(!list && start>p.n) {
    for(const [k] of fields(p)) p[k].fill(0,p.n,start);
    p.max?.fill(1,p.n,start);
  }
  let offset=2;
  for(const [k,n] of fields(p,list)) {
    const v=p[k];
    for(let i=start*n;i<end*n;i++) {
      const raw=data[offset++];
      check(Number.isFinite(raw));
      v[i]=list ? raw/10000 : raw;
      if (k==='s') check(Math.abs(v[i])<210000);
      if (k==='vs') check(Math.abs(v[i])<5000);
    }
  }
  check(offset===data.length);
  p.n=end;
}
// Skids and ruts are write-only rings of eight numbers per segment. Keep all
// slots at a key, then only the range overwritten since the previous sample.
function tracks(source, count, head, last, key) {
  const size=source.length/8;
  const full=key || !last || count<last.count;
  const start=full ? 0 : last.head;
  const n=full ? count : (head-start+size)%size;
  const values=[];
  for(let j=0;j<8*n;j++) values.push(q(source[(8*start+j)%source.length]));
  return {head,count,start,values};
}
function checkTracks(a,cap,key) {
  check(Number.isInteger(a.count) && a.count>=0 && a.count<=cap &&
    Number.isInteger(a.start) && a.start>=0 && a.start<cap && Array.isArray(a.values) &&
    a.values.length%8===0 && a.values.length<=8*a.count &&
    (!key || (a.start===0 && a.values.length===8*a.count)));
}
function putTracks(target,a) {
  for(let j=0;j<a.values.length;j++) target[(8*a.start+j)%target.length]=a.values[j];
}
function body(b) {
  const {steam,leak,puddles,tF,tR,...damage}=b.dm;
  if (b.suie > 0 && !b.explose) damage.fireZone = b.feuZ;
  return [b.id,b.kind,q(b.s),q(b.d),q(b.y),...b.q.map(x=>Math.round(32767*x)),
    damage,q(b.age),q(b.suie),q(b.feu),+b.explose,Array.from(b.wOff),b.crF,b.crR,b.yaw,
    q(b.vs),q(b.vd),q(b.vy),...Array.from(b.w,q)];
}
function readBody(a) {
  const b={id:a[0],kind:a[1],s:a[2],d:a[3],y:a[4],q:a.slice(5,9),R:new Float64Array(9),
    dm:a[9],age:a[10],suie:a[11],feu:a[12],explose:a[13],wOff:a[14],crF:a[15],crR:a[16],yaw:a[17],
    vs:a[18],vd:a[19],vy:a[20],w:a.slice(21,24)};
  b.feuZ = a[9].fireZone;
  derive(b);
  return b;
}
function actor(o) {
  return [q(o.s),q(o.d),o.dir,q(o.yaw||0),q(o.wheel||0),q(o.v||0),o.paint,o.shape,o.tir||0,
    o.body ? body(o.body) : null];
}
export function replayActors(f) {
  return f.cars.map(([s,d,dir,yaw,wheel,v,paint,shape,tir,b])=>
    ({s,d,dir,yaw,wheel,v,paint,shape,tir,body:b?readBody(b):null}));
}
function pick(o,keys) {
  const out={};
  for(const k of keys.split(' ')) out[k]=o[k];
  return out;
}
function copyRag(r) {
  return {...pick(r,'s d y h perso t ver'),P:Array.from(r.P||[]),
    os:r.os && Array.from(r.os),ombre:r.ombre && Array.from(r.ombre)};
}
const PLAYER='s d v yaw steer roll pitch wheel brake';
const DIRECTOR='on cuts type ps pd py fs fd fy tan gel pano';
const GROUND='y pitch roll derape ombre';
const pose=cam=>({pos:Array.from(cam.pos),r:Array.from(cam.r),u:Array.from(cam.u),f:Array.from(cam.f),tanX:cam.tanX,tanY:cam.tanY});

// An impact can invalidate builtT (-1e9) before the next pedestrian rebuild.
// Use the actual generation time, never extrapolate movement from that flag.
function generationTime(time, built) {
  return Number.isFinite(built) && Math.abs(time-built)<=3 ? built : Math.floor(time);
}

function check(ok) { if(!ok) throw new Error('事故档案损坏或版本不兼容'); }
function validate(f,prev) {
  check(f && Number.isFinite(f.t) && f.t>=0 && (!prev ? f.key : f.t>prev.t) &&
    Number.isFinite(f.p.s) && Number.isFinite(f.base) && Number.isFinite(f.built) &&
    Number.isFinite(f.time) && f.feux.length===12 && f.holes.length===32 &&
    Array.isArray(f.cars) && Array.isArray(f.rags) && Array.isArray(f.marks) && f.marks.length<=4096 &&
    Array.isArray(f.audio) && Array.isArray(f.events) && f.events.length<=128 &&
    Array.isArray(f.P) && Array.isArray(f.Gr) && (!f.key || (f.P.length===1 && f.Gr.length===1)) &&
    Math.abs(f.p.s)<200000 && Math.abs(f.base)<200000 && Math.abs(f.p.s-f.base)<200 &&
    Math.abs(f.p.d)<500 && f.cam.tanX>0 && f.cam.tanY>0 &&
    f.cars.length<=1024 && f.rags.length<=64 && f.chus.length<=28 && f.palmes.length<=36 &&
    f.audio.length<=128 && f.lum.length<=5 && f.fire.length<=128 &&
    f.gone.length<=4096 && f.absent.length<=4096);
  checkTracks(f.sk,1700,f.key);
  checkTracks(f.or,640,f.key);
  for(const axis of [f.cam.pos,f.cam.r,f.cam.u,f.cam.f])
    check(Array.isArray(axis) && axis.length===3 && axis.every(Number.isFinite));
  for(const row of f.audio) check(Array.isArray(row) && row.length===6 && typeof row[0]==='string');
  for(const o of f.cars) check(Number.isFinite(o[0]) && Math.abs(o[0]-f.p.s)<4000 && o[7]>=0 && o[7]<128);
  for(const a of [f.hero,...f.cars.map(o=>o[9]).filter(Boolean)]) {
    check(Number.isFinite(a[2]) && Math.abs(a[2]-f.p.s)<4000 && a[9].dents.length<=4 &&
      a[9].parts && a[9].wheels && a[14].length===4 && Math.hypot(...a.slice(5,9))>1);
  }
  for(const a of [f.director.fs,f.director.ps,...f.chus.map(x=>x.s),...f.palmes.map(x=>x.s),...f.rags.map(x=>x.s)]) {
    check(Number.isFinite(a) && Math.abs(a)<210000);
  }
}
function parse(bytes) {
  const frame=JSON.parse(strFromU8(bytes), (k,v)=>{
    check(k!=='__proto__' && k!=='constructor' && k!=='prototype' &&
      (typeof v!=='number'||Number.isFinite(v)) && (typeof v!=='string'||v.length<512));
    return v;
  });
  return frame;
}

// A bounded, independently seekable ring. Clip data is kept as bytes instead of retaining
// live game objects, pooled arrays or GPU references. Deflate after settlement or on explicit share.
export class IncidentTape {
  constructor() { this.reset(); }
  useCompact() { this.compact=new CompactRecorder(); }
  get version(){return this.compact?'drive4':VERSION;}
  reset() {
    this.segments=[];this.roundFrames=[];
    this.clock=0; this.ring=[]; this.size=0; this.lastKey=-10;
    this.saved=null; this.live=false; this.lastActive=0; this.audio=[];
    this.pending={}; this.counts={}; this.hit=false; this.armed=false; this.events=[];
    this.sk=null; this.or=null; this.predictor=null; this.kept=0;
  }
  event(time,kind,detail) {
    if(this.armed && this.events.length<128) this.events.push([time,kind,detail]);
  }
  begin(dt,enabled) {
    this.armed=enabled && dt>0;
    if(!this.armed) {
      if(!enabled) { this.lastKey=-10; this.hit=false; }
      return;
    }
    this.clock+=dt;
    this.key=this.clock-this.lastKey>=(this.live?3:1) || !this.ring.length ||
      !!(this.onSegment && this.live && this.size>=2*1024*1024);
    this.pending={};
  }
  // Called immediately before and after each pool's update. Bursts emitted by
  // stepParticles itself are regenerated using exactly its original random state.
  before(name,p,dt,crash) {
    if(!this.armed || this.key) return;
    const n=this.counts[name]||0;
    if(n>p.n) {this.key=true;return;}
    this.pending[name]=[rows(p,n),dt,crash.fS,crash.world.p.s,+crash.cam.on];
  }
  after(name,p) { if(this.armed) this.counts[name]=p.n; }
  pool(name,p) {
    const a=this.pending[name];
    const out=this.key||!a ? [rows(p)] : [...a,rows(p,this.counts[name])];
    this.counts[name]=p.n;
    return out;
  }
  capture({world:w,crash:c,casse:d,cam,time,cars,feux,cfg,hud,envTick,glb=false,final=false}) {
    if(!this.armed) return;
    this.armed=false;
    const active=c.cam.on || c.playerDyn || c.ts<.78 || this.hit;
    // A new key is self-contained, including particles and ground marks.
    if(this.onSegment && this.live && this.key && this.ring.length>=2) this.seal();
    this.hit=false;
    if(active || (final && !this.saved && !this.live)) {
      this.lastActive=this.clock;
      if(!this.live) {
        this.live=true; this.saved=null;
        this.impact=this.clock;
        this.build={selectedVehicleId:cfg.vehicleId,upgrades:cfg.upgrades,equippedCosmeticId:cfg.attachments.cosmeticId};
      }
    }
    if(this.key) this.lastKey=this.clock;
    const f={
      t:this.clock,key:this.key,time,sim:c.tSim,ts:c.ts,fade:c.fade,envTick,glb,
      events:this.events.splice(0),jets:d.jets,
      base:w.builtS,built:generationTime(time,w._tGen ?? w.builtT),p:pick(w.p,PLAYER),hero:body(c.pb),dyn:c.playerDyn,
      director:pick(c.cam,DIRECTOR),subjects:[c.cam.A?.id,c.cam.B?.id,c.cam.suit?.kind],
      cam:pose(cam),cars:cars.map(actor),feux:Array.from(feux),
      D:rows(c.D,0,parts),M:rows(d.M,0,shards),P:this.pool('P',c.P),Gr:this.pool('Gr',d.Gr),
      sk:tracks(c.sk,c.nSk,c.skHead,this.sk,this.key),or:tracks(d.Or,d.nOr,d.orTete,this.or,this.key),
      lum:c.lum,fire:c.lumFeu.slice(0,c.nLumFeu),ground:pick(d,GROUND),
      chus:d.chus,palmes:d.palmes,holes:Array.from(d.trous),gone:[...d.partis],
      marks:[...d.marques.values()].map(m=>m.i),absent:[...w.pietonsPartis],
      rags:w.ragdolls.filter(r=>r.P).map(copyRag),hud,audio:this.audio.splice(0,128)
    };
    this.sk=f.sk;this.or=f.or;
    let bytes;
    const finish=final || (this.live && this.clock-this.lastActive>.85);
    if(this.compact)bytes=this.compact.pack(f,finish);
    else {
      const packed=packFrame(f,this.predictor,true);
      bytes=packed.bytes;this.predictor=packed.state;
    }
    const item={t:this.compact?Math.round(f.t*1e6)/1e6:f.t,sim:Math.round(f.sim*1e4)/1e4,
      key:f.key,bytes,shot:f.director.on?f.director.cuts:0};
    if(this.ring.length) this.kept+=item.t-this.ring[this.ring.length-1].t;
    else this.kept=0;
    this.ring.push(item); this.size+=bytes.length;
    const cutoff=this.clock-1.5;
    while(this.ring.length>1) {
      // Keep the approach, first impact and initial cuts pinned. Under
      // pressure drop whole middle groups, never just the opening shots.
      if(this.live && this.size<=LIMIT && this.ring.length<=MAX_FRAMES && this.kept<=60) break;
      let start=0;
      if(this.live) {
        start=this.ring.findIndex(x=>x.key && x.t>=this.impact+9);
        if(start<0) start=this.ring.findIndex(x=>x.key && x.t>=this.impact+2);
        if(start<0) start=0;
      }
      let next=start+1;
      while(next<this.ring.length && !this.ring[next].key) next++;
      if(next===this.ring.length || (!this.live && this.ring[next].t>cutoff && this.size<=LIMIT)) break;
      this.kept-=this.ring[next].t-this.ring[start].t;
      for(const x of this.ring.splice(start,next-start)) this.size-=x.bytes.length;
    }
    if(this.size>LIMIT || this.ring.length>MAX_FRAMES) {
      this.ring=[];this.size=0;this.live=false;return;
    }
    if(finish) this.finish();
  }
  seal() {
    if(!this.ring.length) return;
    const frames=this.ring;
    const segment={version:this.version,build:this.build,frames};
    this.segments.push(segment);
    for(const frame of frames) this.roundFrames.push(frame);
    this.ring=[];this.size=0;this.kept=0;
    this.onSegment(segment,this.segments.length-1);
  }
  finish() {
    if(this.live && this.onSegment) {
      this.seal();
      this.saved={version:this.version,build:this.build,frames:this.roundFrames,segments:this.segments};
      this.predictor=null;this.lastKey=-10;
    } else if(this.live && this.ring.length>=2) this.saved={version:this.version,build:this.build,frames:this.ring.slice()};
    this.live=false;
  }
  get clip() {
    if(this.live && this.ring.length+this.roundFrames.length>1)
      return {version:this.version,build:this.build,frames:this.roundFrames.concat(this.ring)};
    return this.saved;
  }
}

function blankPool(src) {
  const p={n:0};
  for(const [k,v] of Object.entries(src)) if(ArrayBuffer.isView(v)) p[k]=new v.constructor(v.length);
  return p;
}
function restoreEmitter(target, name, data, c,compact) {
  const p=target[name];
  if(data.length===1) {p.n=0;putRows(p,data[0]);return;}
  function add(a) {
    if(!compact || !a)return putRows(p,a);
    // The compact channel carries births, not source pool offsets.
    const n=a[1],start=Math.min(p.n,p.kind.length-n);
    putRows(p,[start,start+n,...a.slice(2)]);
  }
  const [pre,dt,seed,s,on,post]=data;
  check(Number.isFinite(dt) && dt>=0 && dt<=.051 && Number.isFinite(s) && Math.abs(s)<200000);
  add(pre);
  if(name==='P') {
    c.fS=seed;c.world.p.s=s;c.cam.on=!!on;c.stepParticles(dt);
  } else target.stepGrains(dt);
  add(post);
}

// Reuse only programs and scratch buffers. All world objects, persistent effects,
// camera and vehicle state belong to this viewer. No input, HP or score callbacks.
export class IncidentViewer {
  constructor(clip,liveCrash,liveCasse) {
    check(compatible(clip.version) && clip.frames.length>=1);
    this.clip=clip; this.cfg=buildVehicleRuntimeConfig(clip.build);
    this.index=-1; this.elapsed=0; this.paused=false; this.frame=null;
    this.times=[0];this.cuts=[0];this.angle=1;
    this.extend();
    const world=this.world=new World();
    this.initWorld(world,liveCrash,liveCasse);
  }
  extend() {
    const clip=this.clip;
    for(let i=this.times.length;i<clip.frames.length;i++) {
      const delta=clip.frames[i].t-clip.frames[i-1].t;
      this.times.push(this.times[i-1]+(delta>.1 && clip.frames[i].key?1/30:delta));
      if(clip.frames[i].shot!==clip.frames[i-1].shot) this.cuts.push(this.times[i]);
    }
    this.duration=this.times[this.times.length-1];
  }
  initWorld(world,liveCrash,liveCasse) {
    // Bound the replay-only road cache even for malformed effect coordinates.
    const ensure=world.road.ensure.bind(world.road);
    world.road.ensure=s=>{check(Number.isFinite(s) && Math.abs(s)<220000);ensure(s);};
    world.vmax=this.cfg.vmaxMs;
    world.flow=liveCrash.world.flow;
    const c=this.crash=Object.create(liveCrash);
    const d=this.casse=Object.create(liveCasse);
    Object.assign(c,{world,cam:{},on:true,D:blankPool(c.D),P:blankPool(c.P),sk:new Float64Array(c.sk.length),
      nSk:0,skHead:0,piecesJoueurAilleurs:false,recorder:null});
    Object.assign(d,{world,crash:c,recorder:null,M:blankPool(d.M),Gr:blankPool(d.Gr),Or:new Float64Array(d.Or.length),
      partis:new Map(),marques:new Map(),trousL:[],trous:new Float32Array(32),objs:new Map(),
      liste:[],palms:[],poses:[],immeubles:[],sale:0});
    world.casse=d;world.crash=c;
    this.palmBase=world.palmTable.slice();
  }
  advance(dt,emit) {
    if(this.times.length!==this.clip.frames.length)this.extend();
    if(!this.paused) this.elapsed=Math.min(this.duration,this.elapsed+dt);
    this.buffering=this.elapsed>=this.duration && !!this.clip.loading;
    if(this.elapsed>=this.duration && !this.buffering)this.paused=true;
    const frames=this.clip.frames, t=this.elapsed;
    let i=this.index;
    while(i+1<frames.length && this.times[i+1]<=t+1e-6) i++;
    const compact=this.clip.version==='drive4';
    if(i===this.index && (!compact || this.displayedAt===t))return false;
    if(i!==this.index)this.load(i,emit,true);
    this.displayedAt=t;
    const fraction=t-this.times[i];
    if(compact && fraction>1e-6 && i+1<frames.length && frames[i+1].t-frames[i].t<=.055) {
      if(!this.nextDecoded) {
        const next=this.nextDecoded=unpackCompact(frames[i+1].bytes,this.predictor);
        interpolateCompact(next.frame,next.state,frames,i+1);
      }
      return this.applyFrame(betweenTicks(this.sample,this.nextDecoded.frame,
        fraction/(this.times[i+1]-this.times[i])));
    }
    return this.applyFrame(this.sample);
  }
  seek(ratio) {
    this.elapsed=Math.max(0,Math.min(1,ratio))*this.duration;
    const a=this.clip.frames;
    let i=a.length-1;
    while(i>0 && this.times[i]>this.elapsed+1e-6) i--;
    this.index=-1;this.nextDecoded=null;this.displayedAt=undefined;
    return this.load(i);
  }
  load(i,emit,defer=false) {
    const c=this.crash,d=this.casse,frames=this.clip.frames;
    let start=this.index+1;
    if(this.index<0) {start=i;while(start>0 && !frames[start].key) start--;}
    let f;
    for(let j=start;j<=i;j++) {
      const compact=this.clip.version==='drive4';
      if(compact){
        const cached=this.nextDecoded;
        const decoded=cached || unpackCompact(frames[j].bytes,this.predictor);
        this.nextDecoded=null;
        this.predictor=decoded.state;f=decoded.frame;
        if(j===i && !cached)interpolateCompact(f,this.predictor,frames,j);
      } else if(this.clip.version!=='drive1') {
        const decoded=unpackFrame(frames[j].bytes,this.predictor,null,this.clip.version===VERSION);
        this.predictor=decoded.state;f=decoded.frame;
      } else f=JSON.parse(strFromU8(frames[j].bytes));
      restoreEmitter(c,'P',f.P,c,compact);
      restoreEmitter(d,'Gr',f.Gr,c,compact);
      putTracks(c.sk,f.sk);putTracks(d.Or,f.or);
      if(emit) emit(f);
    }
    this.sample=f;this.index=i;
    if(!defer)return this.applyFrame(f);
  }
  applyFrame(f) {
    const w=this.world,c=this.crash,d=this.casse;
    this.frame=f;
    const built=generationTime(f.time,f.built); // Also handle older cards.
    const stamp=JSON.stringify([f.base,built,f.gone,f.marks,f.absent]);
    const changed=this.stamp!==stamp;
    if(changed) {
      w.p.s=f.base; w.pietonsPartis=new Set(f.absent);
      w.palmTable.set(this.palmBase);
      for(const k of f.marks) w.palmTable[k]=0;
      d.partis=new Map(f.gone);
      w.build(built);
      this.stamp=stamp;
    }
    Object.assign(w.p,pick(f.p,PLAYER));
    Object.assign(c.cam,pick(f.director,DIRECTOR));
    c.pb=readBody(f.hero);c.playerDyn=f.dyn;c.ts=f.ts;c.tSim=f.sim;c.fade=f.fade;
    c.lum=f.lum;c.lumFeu=f.fire;c.nLumFeu=f.fire.length;
    c.nSk=f.sk.count;c.skHead=f.sk.head;
    putRows(c.D,f.D,parts); putRows(d.M,f.M,shards);
    Object.assign(d,pick(f.ground,GROUND));
    d.chus=f.chus;d.palmes=f.palmes;d.jets=f.jets;d.time=f.time;d.trous.set(f.holes);
    d.nOr=f.or.count;d.orTete=f.or.head;
    w.ragdolls=this.clip.version==='drive4'?f.rags.map(r=>({...r,osVer:-1})):
      f.rags.filter(r=>r.os && r.ombre).map(r=>({...r,osVer:r.ver}));
    return changed;
  }
}

// Length-prefixed blocks keep decompression and upload work bounded on mobile.
const yieldFrame = () => new Promise(resolve=>setTimeout(resolve,0));
function join(chunks) {
  const out=new Uint8Array(chunks.reduce((n,b)=>n+b.length,0));
  let offset=0;
  for(const b of chunks) {out.set(b,offset);offset+=b.length;}
  return out;
}
function number(n) {
  const b=new Uint8Array(4);
  new DataView(b.buffer).setUint32(0,n,true);
  return b;
}
// Keep the current and adjacent group hot while looking ahead across a seam.
let cachedBlock,cachedBytes,previousBlock,previousBytes;
function archive(frames,start,end,compressed,raw) {
  let offset=4;
  for(let j=start;j<end;j++) {
    const frame=frames[j],len=frame.bytes.length,at=offset;
    Object.defineProperty(frame,'bytes',{configurable:true,get(){
      if(cachedBlock!==compressed) {
        const next=previousBlock===compressed?previousBytes:inflateSync(compressed,{out:new Uint8Array(raw)});
        previousBlock=cachedBlock;previousBytes=cachedBytes;
        cachedBlock=compressed;cachedBytes=next;
      }
      return cachedBytes.subarray(at,at+len);
    }});
    offset+=4+len;
  }
}
export async function encodeIncident(clip,onProgress,archiveFrames=false) {
  check(clip && clip.frames.length>=1 && clip.frames.length<=MAX_FRAMES);
  const header=strToU8(JSON.stringify({version:clip.version,build:clip.build,count:clip.frames.length}));
  const blocks=[number(header.length),header];
  for(let i=0;i<clip.frames.length;) {
    const group=[],start=i;
    let length=0;
    while(i<clip.frames.length && length<196608) {
      const b=clip.frames[i++].bytes;
      group.push(number(b.length),b);
      length+=4+b.length;
    }
    const bytes=deflateSync(join(group),{level:clip.version==='drive4'?5:3});
    if(archiveFrames) archive(clip.frames,start,i,bytes,length);
    blocks.push(number(length),number(bytes.length),bytes);
    onProgress?.(i,clip.frames.length);
    await yieldFrame();
  }
  return join(blocks);
}
export async function decodeIncident(data,onProgress,archiveFrames=false) {
  // A large upload is already assembled in a bounded Uint8Array on the client.
  const bytes=data instanceof Uint8Array ? data : new Uint8Array(data);
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let offset=0,total=0,prev=null,predictor=null;
  const read=()=>{check(offset+4<=bytes.length);offset+=4;return view.getUint32(offset-4,true);};
  const take=n=>{check(n>0 && offset+n<=bytes.length);offset+=n;return bytes.subarray(offset-n,offset);};
  const n=read();check(n<1024);
  const {version,build,count}=parse(take(n));
  check(compatible(version) && count>=(version===VERSION||version==='drive4'?1:2) && count<=MAX_FRAMES && build && typeof build.selectedVehicleId==='string');
  const frames=[];
  while(offset<bytes.length) {
    const raw=read(), size=read();
    total+=raw;
    check(raw>4 && raw<=3*1024*1024 && total<=LIMIT+4*MAX_FRAMES && size>0);
    const compressed=take(size),start=frames.length;
    const group=inflateSync(compressed,{out:new Uint8Array(raw)});
    check(group.length===raw);
    const dv=new DataView(group.buffer,group.byteOffset,raw);
    let sliceStart=Date.now();
    for(let i=0;i<raw;) {
      check(i+4<=raw && frames.length<count);
      const len=dv.getUint32(i,true);i+=4;
      check(len>0 && len<=raw-i);
      const b=group.subarray(i,i+len);i+=len;
      let f;
      if(version==='drive4'){
        const result=unpackCompact(b,predictor,parse);
        predictor=result.state;f=result.frame;
      } else if(version!=='drive1') {
        const result=unpackFrame(b,predictor,parse,version===VERSION);
        predictor=result.state;f=result.frame;
      } else f=parse(b);
      validate(f,prev);
      check(frames.length<count);
      frames.push({t:f.t,sim:f.sim,key:f.key,bytes:b,shot:f.director.on?f.director.cuts:0});
      prev=f;
      if(version==='drive4' && frames.length%4===0 && Date.now()-sliceStart>=3) {
        onProgress?.(frames.length,count);
        await yieldFrame();
        sliceStart=Date.now();
      }
    }
    if(archiveFrames) archive(frames,start,frames.length,compressed,raw);
    onProgress?.(frames.length,count);
    await yieldFrame();
  }
  check(frames.length===count && prev.t-frames[0].t<86400);
  return {version,build,frames};
}
