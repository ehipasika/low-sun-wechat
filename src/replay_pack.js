// drive2 stores the rendering state, never pixels. Each key resets all predictors.
import {strToU8,strFromU8} from './replay_deflate.js';

function ok(b) { if (!b) throw Error('回放分帧数据无效'); }
// drive3: per-channel steps for cosmetic emitters, in source pool order.
// Zero keeps the source precision (including particle expiry and longitudinal grain position).
const spark=[1024,1024,1024,512,512,512,0,0,4096,255,255,255,255,512,512,1024,1,1,1024,1,1024,4096];
const grain=[0,1,1,0,0,0,0,0,0,0,4096,1024,255,255,255,255,512,512,0,1024];
function channels(io,wide,a) {
  const writing=!!a;
  if(writing) {io.uint(a[0]);io.uint(a[1]);}
  const start=writing?a[0]:io.uint(),end=writing?a[1]:io.uint(),n=end-start;
  const scales=wide===2?spark:grain;
  ok(n>0 && end<=16384 && (!writing || a.length===2+n*scales.length));
  const out=a||[start,end];
  let i=2;
  for(let k=0;k<scales.length;k++) {
    const scale=scales[k];
    if(!scale) {
      const width=k===0?8:4;
      if(writing) io.space(width*n);
      else ok(io.pos+width*n<=io.data.length);
      const v=writing?new DataView(io.data.buffer):io.view;
      for(let j=0;j<n;j++,i++,io.pos+=width) {
        if(writing) {
          if(width===8) v.setFloat64(io.pos,a[i],true);else v.setFloat32(io.pos,a[i],true);
        } else out[i]=width===8?v.getFloat64(io.pos,true):v.getFloat32(io.pos,true);
      }
      continue;
    }
    // Spatial differences for world positions, absolute codes for colours and flags.
    let base=0;
    for(let j=0;j<n;j++,i++) {
      let v;
      if(writing) {
        v=Math.round(a[i]*scale);
        const d=v-base;
        ok(Number.isSafeInteger(d) && Math.abs(d)<2**47);
        io.uint(d<0?-2*d-1:2*d);
      } else {
        const d=io.uint();
        v=base+(d%2?-(d+1)/2:d/2);
        ok(Number.isSafeInteger(v));
        out[i]=v/scale;
      }
      if(k<3) base=v;
    }
  }
  return out;
}
export class Writer {
  constructor() { this.data=new Uint8Array(8192); this.pos=0; }
  space(n) {
    if(this.pos+n<=this.data.length) return;
    const a=new Uint8Array(Math.max(this.data.length*2,this.pos+n));
    a.set(this.data);this.data=a;
  }
  uint(v) {
    this.space(8);
    while(v>=128) { this.data[this.pos++]=128|(v&127);v=Math.floor(v/128); }
    this.data[this.pos++]=v;
  }
  // Store runs of unchanged columns together. D and M are already fixed point.
  delta(a,prev) {
    const n=a?.length||0;
    this.uint(n);
    let zeros=0;
    for(let i=0;i<n;i++) {
      const d=a[i]-(prev?.[i]||0);
      if(!d) {zeros++;continue;}
      if(zeros) {this.uint(0);this.uint(zeros);zeros=0;}
      ok(Number.isSafeInteger(d) && Math.abs(d)<2**47);
      this.uint(d<0?-2*d-1:2*d);
    }
    if(zeros) {this.uint(0);this.uint(zeros);}
  }
  // Match the source pool's precision. Only longitudinal/world coordinates
  // use doubles. Keep RNG state and all step times in the JSON envelope.
  pool(a,wide,compact) {
    if(!a) {this.uint(0);return;}
    if(compact) {this.uint(1);channels(this,wide,a);return;}
    const n=a[1]-a[0], split=2+wide*n;
    this.uint(a.length);this.uint(a[0]);this.uint(a[1]);
    this.space(4*(a.length-2+wide*n));
    const v=new DataView(this.data.buffer);
    for(let j=2;j<split;j++) {v.setFloat64(this.pos,a[j],true);this.pos+=8;}
    for(let j=split;j<a.length;j++) {v.setFloat32(this.pos,a[j],true);this.pos+=4;}
  }
}
export class Reader {
  constructor(bytes) {
    this.data=bytes;this.pos=0;
    this.view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  }
  uint() {
    let value=0;
    for(let scale=1;scale<=2**42;scale*=128) {
      ok(this.pos<this.data.length);
      const b=this.data[this.pos++];
      value+=(b&127)*scale;
      if(b<128) return value;
    }
    throw Error('回放整数超限');
  }
  delta(prev,limit) {
    const n=this.uint();ok(n<=limit);
    if(!n) return null;
    const a=new Array(n);
    for(let i=0;i<n;) {
      const d=this.uint();
      if(d) {
        a[i]=(prev?.[i]||0)+(d%2?-(d+1)/2:d/2);
        i++;
      } else {
        const end=i+this.uint();ok(end>i && end<=n);
        for(;i<end;i++) a[i]=prev?.[i]||0;
      }
    }
    return a;
  }
  pool(wide,compact) {
    const len=this.uint();
    if(!len) return null;
    if(compact) {ok(len===1);return channels(this,wide);}
    const start=this.uint(),end=this.uint(),n=end-start;
    ok(n>0 && end<=16384 && len===2+n*(wide===2?22:20));
    const split=2+wide*n;
    ok(this.pos+4*(len-2+n*wide)<=this.data.length);
    const a=new Array(len);a[0]=start;a[1]=end;
    for(let j=2;j<split;j++) {a[j]=this.view.getFloat64(this.pos,true);this.pos+=8;}
    for(let j=split;j<len;j++) {a[j]=this.view.getFloat32(this.pos,true);this.pos+=4;}
    return a;
  }
}
function numericCars(cars) {
  const a=[];
  for(const c of cars) for(let i=0;i<8;i++) a.push(Math.round(c[i]*1000));
  return a;
}
// Encode the second difference on the same column only. A population change
// invalidates the layout, so both sides restart with a first difference.
function predict(a,b,n) {
  if(!a || !b || a.length!==n || b.length!==n) return a;
  const values=new Array(n);
  for(let i=0;i<n;i++) values[i]=2*a[i]-b[i];
  return values;
}
export function packFrame(f,prev,compact=false) {
  if(f.key) prev=null;
  const w=new Writer();
  w.uint(f.key?1:0);
  const meta={...f,D:undefined,M:undefined};
  for(const k of ['P','Gr']) {
    const p=f[k];
    w.pool(p[0],k==='P'?2:1,compact);
    w.uint(p.length>1?1:0);
    if(p.length>1) w.pool(p[5],k==='P'?2:1,compact);
    meta[k]=p.slice(1,5);
  }
  for(const k of ['D','M']) w.delta(f[k],compact?predict(prev?.[k],prev?.older?.[k],f[k]?.length):prev?.[k]);
  const cars=numericCars(f.cars);
  w.delta(cars,prev?.carValues);
  meta.cars=f.cars.map(c=>c[8] || c[9] ? c.slice(8) : null);
  // Sleeping ragdolls keep their bone matrices and projected shadows. An
  // index alone is insufficient when an old ragdoll leaves the pool.
  meta.rags=f.rags.map((r,i)=>{
    const p=prev?.rags[i];
    if(p && p.perso===r.perso && p.ver===r.ver && p.s===r.s && p.d===r.d &&
      p.h===r.h && p.y===r.y && !!p.os===!!r.os && !!p.ombre===!!r.ombre) return r.t;
    return r;
  });
  let values;
  if(compact) {
    // Keep simulation times, seeds and event payloads exact. Move the high
    // churn transforms out of JSON into one temporal integer stream.
    values=[];
    const motion={};
    for(const k of ['hero','cars','cam','director','rags','lum','fire','chus','palmes','jets','ground']) {
      motion[k]=meta[k];delete meta[k];
    }
    const shape=strToU8(JSON.stringify(motion,(_,v)=>{
      if(typeof v!=='number' || !Number.isFinite(v)) return v;
      const x=Math.round(v*100000);
      if(Math.abs(x)>=2**45) return v;
      values.push(x);
      return 0;
    }));
    w.delta(values,prev?.values);
    w.uint(shape.length);w.space(shape.length);w.data.set(shape,w.pos);w.pos+=shape.length;
  }
  const json=strToU8(JSON.stringify(meta));
  w.space(json.length);w.data.set(json,w.pos);
  return {bytes:w.data.slice(0,w.pos+json.length),state:{D:f.D,M:f.M,carValues:cars,rags:f.rags,values,older:{D:prev?.D,M:prev?.M}}};
}
export function unpackFrame(bytes,prev,parse,compact=false) {
  const r=new Reader(bytes),pools={};
  const key=r.uint();
  if(key) prev=null;
  // The pool header is independent of the frame predictors.
  for(const k of ['P','Gr']) {
    const wide=k==='P'?2:1;
    pools[k]=[r.pool(wide,compact)];
    if(r.uint()) pools[k].push(r.pool(wide,compact));
  }
  const read=k=>{
    let ref=prev?.[k];
    if(compact && ref) {
      const pos=r.pos,n=r.uint();r.pos=pos;
      ref=predict(ref,prev.older?.[k],n);
    }
    return r.delta(ref,32768);
  };
  const D=read('D'),M=read('M');
  const carValues=r.delta(prev?.carValues,9216)||[];
  const decode=parse||(b=>JSON.parse(strFromU8(b)));
  let values,motion;
  if(compact) {
    values=r.delta(prev?.values,262144)||[];
    const len=r.uint();ok(len>0 && r.pos+len<bytes.length);
    motion=decode(bytes.subarray(r.pos,r.pos+len));r.pos+=len;
    let i=0;
    function restore(obj,depth) {
      ok(depth<48);
      for(const k of Object.keys(obj)) {
        if(obj[k]===0) {ok(i<values.length);obj[k]=values[i++]/100000;}
        else if(obj[k] && typeof obj[k]==='object') restore(obj[k],depth+1);
      }
    }
    restore(motion,0);ok(i===values.length);
  }
  const f=decode(bytes.subarray(r.pos));
  if(compact) for(const k of ['hero','cars','cam','director','rags','lum','fire','chus','palmes','jets','ground']) f[k]=motion[k];
  ok(key===+f.key);
  ok(f && Array.isArray(f.cars) && f.cars.length*8===carValues.length &&
    Array.isArray(f.rags) && f.rags.length<=64);
  for(const k of ['P','Gr']) {
    const p=pools[k];
    ok(Array.isArray(f[k]) && f[k].length===(p.length-1)*4);
    f[k]=p.length===1?p:[p[0],...f[k],p[1]];
  }
  f.D=D;f.M=M;
  f.cars=f.cars.map((tail,i)=>[...carValues.slice(8*i,8*i+8).map(n=>n/1000),...(tail||[0,null])]);
  f.rags=f.rags.map((rag,i)=>{
    if(typeof rag!=='number') return rag;
    ok(prev?.rags[i]);return {...prev.rags[i],t:rag};
  });
  return {frame:f,state:{D,M,carValues,rags:f.rags,values,older:{D:prev?.D,M:prev?.M}}};
}
