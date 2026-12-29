// Run with node tests/vehicle-damage.mjs
import assert from 'node:assert/strict';
import { Crash } from '../src/crash.js';
import { replayActors } from '../src/incident.js';

// Suppress the random mirror-detachment branch, which needs a particle pool.
const c = Object.assign(Object.create(Crash.prototype), {nextId:1, tSim:0, boum:'0', rnd:()=>0.99});
const hero = c.pb = c.mkBody('joueur');
function uniforms(body) {
  const values = {};
  c.carUniforms({set(name,...v) { values[name]=v; }}, {body});
  // The renderer has already set the original paint and stripes.
  for (const key of ['uPaint','uPaint2','uStripes']) assert.ok(!(key in values),key);
  return values;
}

for (const car of [hero, ...[0,1,2,3].map(i=>c.mkBody('trafic',i))]) {
  assert.deepEqual(uniforms(car), {uDmgOn:[0]});
  car.suie=1;
  for (const zone of [1,-1,0]) {
    car.feuZ=zone;
    const u=uniforms(car);
    assert.equal(u.uDmgOn[0],1);
    assert.equal(u.uCrush2[3],zone);
    assert.equal(u.uCrashD[3],1);
  }
  car.explose=true;
  assert.equal(uniforms(car).uCrush2[3],2);
  c.eteint(car);
  assert.deepEqual(uniforms(car), {uDmgOn:[0]});
}

// Second strike on the other side upgrades the fracture, without moving it.
c.crush(hero,0.47,0.88,0,0,1,0,1500,9);
const first=uniforms(hero);
assert.equal(first.uCrashC[1],1);
assert.ok(Math.abs(first.uParts2[3]-0.47)<1e-5);
c.crush(hero,-0.62,0.9,0,0,1,0,3000,20);
const second=uniforms(hero);
assert.equal(second.uCrashC[1],2);
assert.deepEqual(second.uParts2,first.uParts2);

// The recorded fire source takes priority over the largest dent. Older
// replays with no fireZone or impact offset must also remain playable.
const dm={...hero.dm,rear:0.45,front:0.1};
function recorded(damage) {
  const b=[1,'trafic',0,0,0.5,32767,0,0,0,damage,2,0.5,0,0,[0,0,0,0],0,0,0,0,0,0,0,0,0];
  return uniforms(replayActors({cars:[[0,0,1,0,0,0,0,0,0,b]]})[0].body);
}
assert.equal(recorded({...dm,fireZone:1}).uCrush2[3],1);
assert.equal(recorded({...dm,fireZone:0}).uCrush2[3],0);
delete dm.glassX;
assert.equal(recorded(dm).uCrush2[3],-1);
assert.equal(recorded(dm).uParts2[3],0);
console.log('Local burn zones, intact paint, stable glass and legacy replay passed');
