// Full-state reference for the dynamic draw passes, not a wire format or a GPU test.
// Run with node tests/crash-replay-effects.mjs. Fixtures force several effects at once.
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { Crash } from '../src/crash.js';
import { Casse } from '../src/casse.js';
import { palmMesh } from '../src/meshes.js';
import { gzipSync,gunzipSync } from 'node:zlib';
import { serialize,deserialize } from 'node:v8';

class TestCrash extends Crash {
  initUI(){}
  initGL(){}
  depthCopy(){return {w:720,h:1280,tex:1};}
}
class TestCasse extends Casse { initGL(){} }
const palm = palmMesh();
function setup(){
  const world = new World();
  const sound = {event(){},play(){}};
  const log=[];
  const gl = new Proxy({canvas:{width:720,height:1280}},{
    get(obj,k) {
      if (k in obj) return obj[k];
      if (k === k.toUpperCase()) return k;
      return (...args)=>log.push([k,...structuredClone(args)]);
    }
  });
  const c=new TestCrash({world,gl,sound,Q:new URLSearchParams()});
  const d=new TestCasse({world,gl,crash:c,sound,score:{casse(){}}});
  for(const [owner,keys] of [[d,['m','s','p','o','g']],[c,['db','sk','fx','wh']]]) {
    for(const key of keys) {
      owner[key+'Vao']={va:key,ib:key};
      owner['p'+key[0].toUpperCase()+key.slice(1)]={name:key,set(...args){log.push([key,...structuredClone(args)]);}};
    }
  }
  c.whN=1; // Distinguish the cylinder path, no mesh submission to a real GPU.
  Object.assign(d.pVao,{n:palm.idx.length,nTronc:palm.nTronc,palme:palm.palme});
  world.build(0);
  if(d.aFinir) d.finir();
  log.length=0;
  return {world, c,d,log};
}
function stage({world:w,c,d}){
  const near = arr=>arr.slice().sort((x,y)=>Math.abs(x.s-40)-Math.abs(y.s-40))[0];
  const tree=near(d.palms.filter(a=>a.d===9.4 || a.d===17.2));
  d.abattre(tree,1,0,30);
  d.detacher(d.chus[0],3,6);
  const wall=near(d.immeubles);
  d.facade(wall,wall.cs,12,12,8);
  for(const type of ['borne','lampadaire','rembarde']) {
    const o=near(d.liste.filter(o=>o.type===type));
    d.casser(o,8,3,o.cs,o.cd);
  }
  c.step(1/120,{gas:0,steer:0,brake:0});
  c.explosion(c.pb);
  c.addSkid(0,40,2,43,.2,.9,0);
  c.addSkid(0,40,1,41,.3,.6,1);
  Object.assign(c.cam,{on:true,ps:34,pd:2,py:1.5,fs:40,fd:2,fy:.6});
  c.camRef={pos:[2,1.5,-6],r:[1,0,0],u:[0,1,0],f:[0,0,1],tanX:.36,tanY:.64};
  c.ts=.16;
  d.surf=1;
  for(let i=0;i<6;i++){
    w.p.s+=.25;
    d.frame(1/60,1/120,c.camRef,(i+1)/120);
    c.stepParticles(1/120);
  }
}
function draw({d,c,log}) {
  log.length=0;
  const common=p=>log.push(['pass',p.name]);
  d.communs({set:(k,...args)=>log.push([k,...structuredClone(args)])});
  d.dessinerOpaque(common,{name:'tree'});
  d.dessinerFx(common);
  c.draw(common);
  return log;
}

// Copy the occupied prefix only. Keep pool order: some shaders use the slot as a seed.
function pool(p) {
  const n = p.n;
  const capacity = p.kind?.length ?? p.s.length;
  const result={n};
  for(const [k,v] of Object.entries(p)) {
    if(!ArrayBuffer.isView(v)) continue;
    assert.equal(v.length % capacity,0);
    result[k]=v.slice(0,n*(v.length/capacity));
  }
  return result;
}
function snapshot({c,d,world:w}) {
  return {
    w:{p:w.p, origin:w.origin, sun:w.sun, palmTable:w.palmTable},
    c:{P:pool(c.P),D:pool(c.D),nSk:c.nSk,sk:c.sk.slice(0,c.nSk*8),
      lum:c.lum,nLumFeu:c.nLumFeu,lumFeu:c.lumFeu.slice(0,c.nLumFeu),
      piecesJoueurAilleurs:c.piecesJoueurAilleurs,ts:c.ts,playerDyn:c.playerDyn,
      camRef:c.camRef,cam:Object.fromEntries(['on','ps','pd','py','fs','fd','fy'].map(k=>[k,c.cam[k]]))},
    d:{M:pool(d.M),Gr:pool(d.Gr),nOr:d.nOr,Or:d.Or.slice(0,d.nOr*8),
      chus:d.chus,palmes:d.palmes,jets:d.jets,trous:d.trous,trousL:d.trousL,
      partis:d.partis,marques:d.marques,y:d.y,ombre:d.ombre}
  };
}
function restore({c,d,world:w},state) {
  // setup() has built an identical unbroken map. Apply only visual changes, never award points.
  Object.assign(w,state.w);
  Object.assign(c,state.c);
  Object.assign(d,state.d);
  for(const k of d.partis.keys()) {
    const o=d.objs.get(k);
    if(o) {
      for(const i of o.b) w.boxes.fill(0,i+4,i+7);
      for(const i of o.c) w.cards[i+5]=0;
    } else {
      const tree=d.palms.find(t=>t.k===k);
      assert.ok(tree,'missing scene instance '+k);
      w.palms[tree.idx*8+1]=-1e4;
    }
  }
}
const source=setup();
stage(source);
const {c,d,world:w}=source;
assert.ok(d.chus.length && d.palmes.length && d.trousL.length && d.jets.length);
assert.ok(c.P.n && c.D.n && c.lum.length && c.nSk && d.M.n && d.Gr.n && d.nOr);
const packet=gzipSync(serialize(snapshot(source)));
const expected=draw(source);
const viewer=setup();
restore(viewer,deserialize(gunzipSync(packet)));
for(const [key,length] of [['boxes',w.nBoxes*16],['palms',w.nPalms*8],['cards',w.nCards*8],['palmTable',w.palmTable.length]]) {
  assert.deepEqual(viewer.world[key].subarray(0,length),w[key].subarray(0,length),key);
}
const actual=draw(viewer);
const passes=actual.filter(row=>row[0]==='pass').map(row=>row[1]);
assert.deepEqual(passes,['m','tree','g','s','o','g','sk','db','fx']);
const buffers=actual.filter(row=>row[0]==='bufferData');
assert.ok(buffers.every(row=>row[2].every(Number.isFinite)));
assert.ok(actual.some(row=>row[1]==='uLum') && actual.some(row=>row[1]==='uFum'));
assert.deepEqual(actual,expected);
console.log('Matched draw inputs:',passes.join(' -> '),buffers.length,'instance uploads');
console.log('P, D, sk, M, Gr, Or, trees, leaves, holes, jets:', c.P.n,c.D.n,c.nSk,d.M.n,d.Gr.n,d.nOr,d.chus.length,d.palmes.length,d.trousL.length,d.jets.length);
console.log('Single synthetic snapshot, V8 + gzip bytes:',packet.length);
// Confirm the comparison catches loss of the original focus and a missing effect track.
viewer.c.cam.fs+=20;
assert.notDeepEqual(draw(viewer).find(row=>row[1]==='uFum'),expected.find(row=>row[1]==='uFum'));
viewer.c.cam.fs-=20;
viewer.d.nOr=0;
assert.equal(draw(viewer).some(row=>row[0]==='pass' && row[1]==='o'),false);
