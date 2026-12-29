// node tests/santana-mesh.mjs [candidate.glb]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { CarMesh } from '../src/carmesh.js';

// Use the game's GLB decoder and part splitter without a GL context.
const bytes = readFileSync(process.argv[2] || new URL('../car/santana.glb', import.meta.url));
if (!process.argv[2]) {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0,8);
  const adapter = readFileSync(new URL('../wx_adapter.js', import.meta.url),'utf8');
  assert.ok(adapter.includes('car/santana-'+hash+'.glb'), 'Update WeChat CDN path for new 095 mesh');
}
const car = Object.create(CarMesh.prototype);
car._glbCache = new Map();
car._uploadBuffers = () => {};
const url = 'data:model/gltf-binary;base64,' + bytes.toString('base64');
await car.load(url);
const pieces = car._glbCache.get(url);
assert.equal(pieces.length, 13);
assert.equal(car.wheels.length, 4);
assert.ok(car.opaque.every(([,count]) => count > 0));
assert.ok(bytes.length <= 3143300 && car.tris <= 126966, 'original 095 asset budget');

// Match cut edges exactly, including the material. A gap can be visible even
// if the two adjacent vertices are only a few millimetres apart.
const seam = new Map();
const matched = { bumperL: 0, bumperR: 0, pillarL: 0, pillarR: 0 };
const panes = new Set();
for (const { name, prims } of pieces) {
  for (const { pos, nrm, mat, idx, uv } of prims) {
    const p = pos.data, n = nrm.data;
    assert.equal(n.length, p.length);
    assert.ok(p.every(Number.isFinite));
    assert.ok(idx.every(i => i < pos.count));
    if(name.startsWith('door_') && mat==='paint' && !uv){
      // The detachable skin must reach the same joint as the rub strip.
      const waist=[];
      for(let i=0;i<p.length;i+=3){
        if(Math.abs(p[i])<.74)continue;
        assert.ok(p[i+1]>.36,'fixed sill included in moving door');
        if(p[i+1]>=.493 && p[i+1]<=.655 && Math.abs(p[i])>.855)waist.push(p[i+2]);
      }
      assert.ok(Math.abs(Math.min(...waist)+.297)<.003, name+' wrong rear edge');
      assert.ok(Math.abs(Math.max(...waist)-.888)<.003, name+' wrong front edge');
    }
    for (let i = 0; i < n.length; i += 3)
      assert.ok(Math.abs(Math.hypot(n[i], n[i+1], n[i+2]) - 1) < 1e-5, name + ' normal');
    if (mat === 'glass' && name.startsWith('door_')) {
      const y = p.filter((_,i) => i%3 === 1);
      assert.ok(Math.min(...y) < 1 && Math.max(...y) > 1.38, name + ' incomplete glass');
      panes.add(name);
    }
    if (uv || !['body_shell','door_L','door_R','front_bumper'].includes(name)) continue;
    for (let i = 0; i < idx.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = 3*idx[i+j], b = 3*idx[i+(j+1)%3];
        const x = (p[a]+p[b])/2, y = (p[a+1]+p[b+1])/2, z = (p[a+2]+p[b+2])/2;
        const side = x > 0 ? 'L' : 'R'; // Blender +X points left.
        const bumper = mat === 'black' && Math.abs(x) > .79 && y > .32 && y < .67 && z > 1.7 && z < 2.14;
        const pillar = y > 1 && z > .23 && z < .96 && Math.abs(x) > .6;
        if (!bumper && !pillar) continue;
        const part = bumper ? 'front_bumper' : 'door_' + side;
        if (name !== part && name !== 'body_shell') continue;
        const from = p.subarray(a,a+3).join(), to = p.subarray(b,b+3).join();
        const key = mat + '/' + [from,to].sort().join('/');
        if (seam.has(key) && seam.get(key) !== name)
          matched[(bumper ? 'bumper' : 'pillar') + side]++;
        seam.set(key,name);
      }
    }
  }
}
assert.deepEqual(panes, new Set(['door_L','door_R']));
for (const [region, count] of Object.entries(matched))
  assert.ok(count > 50, region + ' disconnected from shell');
console.log('PASS 095 GLB', bytes.length, 'bytes', car.tris, 'triangles', matched);
