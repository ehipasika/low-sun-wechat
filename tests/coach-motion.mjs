import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { COACH_ATLAS_PATH, loadCoachAtlas, assetUrl } from '../wx_assets.js';
import { CompactRecorder, unpackCompact } from '../src/replay_compact.js';
import { coachGesture, createCoachMotion, drawCoachHud, recordedCoachFrame } from '../src/coach_hud.js';

const lines = JSON.parse(readFileSync(new URL('../Coach_Sound/voice_lines/manifest.json', import.meta.url),
  'utf8').replace(/^\uFEFF/, ''));
const rows = new Set(lines.map(coachGesture));
assert.deepEqual([...rows].sort(), [0, 1, 2, 3, 4, 5]);
for (const trigger of ['near_ped', 'ahead_ped', 'wrong_way', 'steer_river', 'sidewalk']) {
  assert.equal(coachGesture({trigger, emotion: '黑色幽默'}), 4);
}
assert.equal(coachGesture({trigger:'bp_overload', emotion:'暴怒'}), 5);
const frame = createCoachMotion();
const webp = readFileSync(new URL('../src/coach_motion.webp', import.meta.url));
const png = readFileSync(new URL('../src/coach_lam.png', import.meta.url));
assert.ok(webp.length + png.length <= 200 * 1024, 'Coach assets exceed 200 KiB');
assert.equal(webp.toString('ascii',8,16), 'WEBPVP8X');
assert.ok(webp[20] & 0x10, 'Atlas must retain transparency');
const atlas = {width:1+webp.readUIntLE(24,3), height:1+webp.readUIntLE(27,3)};
assert.deepEqual(atlas, {width:9*144, height:6*144});
assert.equal(png.toString('ascii',1,4), 'PNG');
assert.equal(png.readUInt32BE(16)*5, png.readUInt32BE(20)*4);
assert.ok(png.includes(Buffer.from('tRNS')) || png[25]===6, 'Portrait must retain transparency');
const hash = createHash('sha256').update(webp).digest('hex').slice(0,12);
assert.equal(COACH_ATLAS_PATH, 'coach/coach_motion-'+hash+'.webp');
const cache = new Set();
let downloads = 0, broken = false;
globalThis.wx = {
  env:{USER_DATA_PATH:'wxfile://test'},
  getFileSystemManager:()=>({
    mkdirSync(){},
    accessSync(key){if (!cache.has(key)) throw Error('miss');},
    statSync:()=>({size:webp.length}),
    unlinkSync(key){cache.delete(key);}
  }),
  downloadFile({url,filePath,success}){
    assert.equal(url,assetUrl(COACH_ATLAS_PATH));
    downloads++;
    cache.add(filePath);
    success({statusCode:200,filePath});
  },
  createImage:()=>({...atlas, set src(path){
    assert.ok(cache.has(path));
    if (broken) this.onerror(); else this.onload();
  }})
};
await loadCoachAtlas();
await loadCoachAtlas();
assert.equal(downloads,1);
broken=true;
await assert.rejects(loadCoachAtlas(),/unavailable/);
assert.equal(cache.size,0);
broken=false;
await loadCoachAtlas();
assert.equal(downloads,2);
delete globalThis.wx;
for (const pose of [undefined, null, -1, 54, 0.1, '3']) assert.equal(recordedCoachFrame(atlas, pose), null);
assert.equal(recordedCoachFrame(null, 0), null);
for (let pose=0; pose<54; pose++) {
  const { row, column } = recordedCoachFrame(atlas, pose);
  assert.equal(9 * row + column, pose);
}
// Exercise the same compact transport used by the uploaded WeChat build.
const recorder = new CompactRecorder();
const trail = {head:0, count:0, start:0, values:[]};
let state;
for (let i=0; i<56; i++) {
  const hud = i===0 ? {text:'legacy'} : {text:'冧SIR', pose:i-2};
  const t=i/60;
  const bytes=recorder.pack({t,sim:t,key:i===0||i===27,cars:[],rags:[],hud,
    director:{cuts:1,on:true},events:[],audio:[],P:[null],Gr:[null],p:{s:0,d:0},
    sk:trail,or:trail,ground:{y:0}}, i===55);
  const decoded=unpackCompact(bytes,state);
  assert.deepEqual(decoded.frame.hud,hud);
  state=decoded.state;
}
const calm = { emotion:'无奈' };
const angry = { emotion:'暴怒' };
assert.equal(frame(null, calm, 0), null);
assert.equal(frame(atlas, calm, 300).column, 2);
assert.equal(frame(atlas, calm, 1350).column, 0);
assert.equal(frame(atlas, angry, 1400).column, 0);
assert.equal(frame(atlas, angry, 1510).row, 2);
assert.equal(frame(atlas, {...angry, interrupted:true}, 1520), null);
assert.equal(frame(atlas, {...angry, completed:true}, 1530), null);
assert.equal(frame(atlas, null, 1600), null);

for (const width of [320,360,390,430]) {
  const draws = [], cards = [];
  const ctx = new Proxy({
    measureText: s => ({width:Array.from(s).length*12}),
    drawImage: (...a) => draws.push(a),
    fillRect: (...a) => cards.push(a)
  }, {get: (o,k) => o[k] ?? (() => {})});
  for (const line of lines) {
    draws.length = cards.length = 0;
    drawCoachHud(ctx,width,650,null,80,line.sub || line.text,'',frame(atlas,line,1700));
    const [img,sx,sy,w,h,x,y,dw,dh] = draws[0];
    assert.equal(y+dh, cards[0][1]);
    assert.ok(x+dw < width-96);
    assert.ok(sx+w <= img.width && sy+h <= img.height);
  }
}
console.log(lines.length + ' lines, 6 gestures, 4 widths, transitions and fallback passed');
