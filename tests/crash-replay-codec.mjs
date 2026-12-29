import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { Crash } from '../src/crash.js';
import { Casse } from '../src/casse.js';
import { buildVehicleRuntimeConfig } from '../src/core/garage.js';
import { IncidentTape, IncidentViewer, encodeIncident, decodeIncident } from '../src/incident.js';
import {packFrame,unpackFrame} from '../src/replay_pack.js';

class TestCrash extends Crash { initUI(){} initGL(){} }
class TestCasse extends Casse { initGL(){} }
const world=new World(),sound={play(){},event(){}};
const gl={canvas:{width:360,height:740},activeTexture(){},bindTexture(){},texSubImage2D(){},texImage2D(){}};
const c=new TestCrash({world,sound,gl,Q:new URLSearchParams()});
const d=new TestCasse({world,sound,gl,crash:c,score:{casse(){}}});
const cfg=buildVehicleRuntimeConfig({upgrades:{armor:5}});
world.build(0);
if(d.aFinir) d.finir();
const tape=c.recorder=d.recorder=new IncidentTape();
const cam={pos:[2,1.5,-6],r:[1,0,0],u:[0,1,0],f:[0,0,1],tanX:.36,tanY:.64};
const nearest=arr=>arr.slice().sort((a,b)=>Math.abs(a.s-40)-Math.abs(b.s-40))[0];
c.step(1/120,{gas:0,steer:0,brake:0});
const original=[];
for(let i=0;i<120;i++){
  tape.begin(1/30,true);
  if(i===12){
    d.abattre(nearest(d.palms.filter(a=>a.d===9.4 || a.d===17.2)),1,0,30);
    d.detacher(d.chus[0],3,6);
    const wall=nearest(d.immeubles);
    d.facade(wall,wall.cs,12,12,8);
    for(const type of ['borne','lampadaire','rembarde']){
      const o=nearest(d.liste.filter(o=>o.type===type));
      d.casser(o,8,3,o.cs,o.cd);
    }
    c.explosion(c.pb);
    c.addSkid(0,40,2,43,.2,.9,0);
    d.surf=1;
    Object.assign(c.cam,{on:true,ps:34,pd:2,py:1.5,fs:40,fd:2,fy:.6});
  }
  const dt=1/120;
  tape.before('P',c.P,dt,c); c.stepParticles(dt); tape.after('P',c.P);
  d.frame(1/30,dt,cam,i*dt);
  tape.capture({world,crash:c,casse:d,cam,cfg,time:i*dt,cars:[],feux:new Float32Array(12),
    envTick:i,hud:{hp:{hp:100}},final:i===119});
  original.push([c.P.n,c.D.n,d.Gr.n,d.M.n,d.chus.length,d.palmes.length,c.P.life[0],d.Gr.life[0],d.Gr.s[0]]);
}
const clip=tape.clip, data=await encodeIncident(clip);
assert.equal(clip.frames.length,120);
assert.ok(clip.frames.filter(f=>f.key).length>=2);
const decoded=await decodeIncident(data);
// Repack this exact scene in the former wire format to exercise old cards.
let predictor,legacyPredictor;
const legacy={...clip,version:'drive2',frames:clip.frames.map(item=>{
  const next=unpackFrame(item.bytes,predictor,null,true);
  predictor=next.state;
  const old=packFrame(next.frame,legacyPredictor);
  legacyPredictor=old.state;
  return {...item,bytes:old.bytes};
})};
const oldBytes=await encodeIncident(legacy);
const older=new IncidentViewer(await decodeIncident(oldBytes),c,d);
older.seek(1);
assert.equal(older.frame.t,clip.frames.at(-1).t);
assert.ok(data.length<oldBytes.length);
const viewer=new IncidentViewer(decoded,c,d);
assert.equal(viewer.cfg.upgrades.armor,5);
for(const i of [0,12,52,119,5,82,35,10,119]){
  viewer.seek(i/119);
  const a=viewer.crash,b=viewer.casse;
  assert.deepEqual([a.P.n,a.D.n,b.Gr.n,b.M.n,b.chus.length,b.palmes.length,a.P.n && a.P.life[0],b.Gr.n && b.Gr.life[0],b.Gr.n && b.Gr.s[0]],original[i]);
  assert.equal(b.partis.size,i>=12 ? d.partis.size : 0);
}
assert.deepEqual(viewer.casse.trous,d.trous);
assert.equal(viewer.crash.nSk,c.nSk);
assert.equal(viewer.casse.nOr,d.nOr);
assert.deepEqual(viewer.world.palmTable,world.palmTable);
assert.equal(viewer.world.p.s,world.p.s);
assert.notEqual(viewer.crash.P.x,c.P.x);
await assert.rejects(decodeIncident(data.subarray(0,data.length-1)));
await assert.rejects(decodeIncident(new Uint8Array([255,255,255,255])));
tape.reset();
assert.equal(tape.clip,null);
console.log('Four seconds of simultaneous crash and street effects:',data.length,'bytes');

// Drive through the rolling limit with both ground-effect buffers occupied.
c.P.n=c.D.n=d.M.n=d.Gr.n=0;
d.chus=[];d.palmes=[];d.jets=[];d.surf=0;
c.cam.on=true;
const sample=(final=false)=>tape.capture({world,crash:c,casse:d,cam,cfg,time:tape.clock,cars:[],
  feux:new Float32Array(12),envTick:0,hud:{hp:{hp:100}},final});
for(let i=0;i<4100;i++){
  tape.begin(1/60,true);
  c.cam.cuts=1+Math.floor(i/120);
  c.addSkid(0,i,1,i+2,.2,.9,0);
  c.addSkid(0,i,1,i+3,.3,.7,1);
  d.Or[d.orTete*8]=i;
  d.orTete=(d.orTete+1)%640;d.nOr=Math.min(d.nOr+1,640);
  sample(i===4099);
}
const saved=tape.clip;
assert.ok(saved.frames[0].key && saved.frames.length<=3600 && tape.size<=24*1024*1024);
assert.equal(saved.frames[0].shot,1);
assert.equal(saved.frames.at(-1).shot,35);
const end=new IncidentViewer(saved,c,d);
assert.ok(end.duration>50 && end.duration<=60.1 && end.cuts.length>20);
end.seek(1);
assert.deepEqual(end.casse.Or,d.Or);
assert.ok(end.crash.sk.every((x,i)=>Math.abs(x-c.sk[i])<=.00051));
console.log('Rolling history:',saved.frames.length,'frames,',tape.size,'bytes');

// WeChat archives every key group instead of evicting the middle of the round.
tape.reset();
const segments=[];
tape.onSegment=(part,n)=>{assert.equal(n,segments.length);segments.push(part);};
for(let i=0;i<4100;i++) {
  tape.begin(1/60,true);
  c.cam.cuts=1+Math.floor(i/120);
  sample(i===4099);
}
assert.equal(tape.clip.frames.length,4100);
assert.equal(new Set(tape.clip.frames.map(f=>f.shot)).size,35);
assert.ok(segments.length>20 && segments.every(s=>s.frames[0].key));
for(const segment of segments) {
  const bytes=await encodeIncident(segment,null,true);
  const copy=await decodeIncident(bytes,null,true);
  assert.deepEqual(copy.frames.at(-1).bytes,segment.frames.at(-1).bytes);
}
const all=new IncidentViewer(tape.clip,c,d);
for(const i of [0,67,2000,4099,354,0]) {
  all.seek(i/4099);
  assert.equal(all.frame.director.cuts,1+Math.floor(i/120));
}
console.log('Full round:',tape.clip.frames.length,'frames,',segments.length,'segments,',all.cuts.length,'shots');
