import authoredTraffic from './traffic_plan.js';
import { IncidentTape, IncidentViewer, replayActors, encodeIncident, decodeIncident } from './incident.js';
// Low Sun : boucle de jeu, rendu, commandes.
import { Program, makeTexture, makeTarget, freeTarget, perspective, viewFromBasis, mul4, v3 } from './glx.js';
import { roadAtlas, roadsideTile } from './road_decals.js';
import { STRIP_VS, ROAD_FS, RIGHT_FS, LEFT_FS, OCEAN_VS, OCEAN_FS, SKY_VS, SKY_FS } from './sh_world.js';
import { BOX_VS, BOX_FS, PALM_VS, PALM_FS, PEOPLE_VS, PEOPLE_FS, CARD_VS, CARD_FS, BIRD_VS, BIRD_FS } from './sh_objects.js';
import { CAR_VS, CAR_FS, SHAPES } from './sh_car.js';
import { FS_VS, DOWN_FS, UP_FS, COMPOSITE_FS, FINAL_FS, RENDER_DEFAULTS, speedBlur } from './sh_post.js';
import { World, CAR_PAINTS, mulberry32, JCT } from './world.js';
import { boxMesh, cubeMesh, palmMesh } from './meshes.js';
import { Sound } from './audio.js';
import { CoachDirector } from './coach.js';
// >>> MAILLAGE
import { CarMesh } from './carmesh.js';
import { Workshop } from './workshop.js';
import { buildJetta95, createDecalAtlas } from './jetta95.js';
import { buildSantana } from './santana.js';
import { buildVehicleProceduralMesh } from './car_mods.js';
// <<< MAILLAGE
// >>> GARAGE & HP（ADR-0003 顶层 SessionRunner 单向注入）
import { GarageManager } from './core/garage.js';
import { PlayerHpController } from './core/player_hp.js';
// <<< GARAGE & HP
// >>> POINTS
import { Score } from './score.js';
// <<< POINTS
// >>> PIETONS
import { Pietons3d, PORTEE } from './pietons3d.js';
// <<< PIETONS
// >>> CRASH mode crash
import { Crash } from './crash.js';
// <<< CRASH
// >>> CASSE rouler partout, tout casser
import { Casse } from './casse.js';
// <<< CASSE
// >>> MENU 首页主菜单与 3D 车祸实时背景导演
import { MenuController } from './menu.js';
// <<< MENU
// >>> SETTLEMENT 局末定损结算界面与慢镜头录像
import { SettlementController } from './settlement.js';
// <<< SETTLEMENT

const T0 = performance.now();
const Q = new URLSearchParams(window.__wxSearch || location.search);
const num = (k, d) => (Q.has(k) && !Number.isNaN(parseFloat(Q.get(k))) ? parseFloat(Q.get(k)) : d);
const CAP = Q.has('cap');
const canvas = document.getElementById('c');
const hint = document.getElementById('hint');
const errBox = document.getElementById('err');
const fail = (msg) => { errBox.textContent = msg; errBox.style.display = 'block'; console.error(msg); };

const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: CAP })
  || canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: CAP })
  || canvas.getContext('webgl2');
if (!gl) { fail('当前设备不支持 WebGL2。'); throw new Error('no webgl2'); }

let LDR = Q.has('ldr') || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
const hdrFmt = () => (LDR
  ? { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }
  : { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT });
if (!LDR) { const t = makeTarget(gl, 4, 4, hdrFmt(), true); if (!t.ok) LDR = true; freeTarget(gl, t); }
const ldrFmt = { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };

// --- monde et textures de données ---
let world = new World();
world.p.s = num('s0', 40);
world.p.d = num('d0', 1.95);
world.cruise = num('cruise', 21);
world.p.v = world.cruise;
if (authoredTraffic) world.setTrafficPlan(authoredTraffic);
const sound = new Sound();
// >>> CRASH
let crash = new Crash({ gl, world, sound, Q });
const tape = new IncidentTape();
crash.recorder = tape;
sound.onReplaySound = (...args) => {
  if (tape.armed && tape.audio.length < 128) tape.audio.push(args);
};
// >>> POINTS
const score = new Score({ crash, hud: Q.get('hud') !== '0' });
// <<< POINTS
// >>> SONS le son connaît la circulation (souffle des voitures croisées) ; le coach cantonais commente avec sous-titres
sound.world = world;
sound.voixOn = Q.get('voix') !== '0';
let remisesVues = 0;
const subBox = document.getElementById('sub');
// >>> POINTS fin de partie : on repart de zéro ailleurs sur la carte (le fondu au noir cache le saut) ; classement avec L ou en touchant le score
score.onFin = () => {
  const k = 1 + Math.floor(Math.random() * 14), ou = [-640, -330, 130, 470][Math.floor(Math.random() * 4)];
  world.p.s = k * JCT + ou; world.p.d = Math.random() < 0.5 ? 1.95 : 5.45;
  if (crash.pb) { crash.pb.s = world.p.s; crash.pb.d = world.p.d; }
  cam.d = world.p.d;
};
{
  const sb = document.getElementById('score'), tb = document.getElementById('top');
  if (sb) sb.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); score.classement(); });
  if (tb) tb.addEventListener('pointerdown', (e) => { if (e.target.closest('ol, .n')) { e.stopPropagation(); return; } e.preventDefault(); e.stopPropagation(); score.classement(false); });
  addEventListener('keydown', (e) => { if ((e.key === 'l' || e.key === 'L') && !e.repeat) score.classement(); });
}
// <<< POINTS
// radio de bord : titre affiché quelques secondes, bouton ou touche R pour changer de morceau
sound.radioOn = Q.get('radio') !== '0';
const radioBox = document.getElementById('radio'), radioBtn = document.getElementById('radiobtn');
let radioTimer = 0;
sound.onRadio = (titre, station) => {
  if (!radioBox || Q.get('hud') === '0') return;
  radioBox.innerHTML = '<span></span><b></b>'; radioBox.firstChild.textContent = station; radioBox.lastChild.textContent = titre;
  radioBox.classList.add('on'); clearTimeout(radioTimer); radioTimer = setTimeout(() => radioBox.classList.remove('on'), 5000);
};
if (radioBtn) {
  if (!sound.radioOn || Q.get('hud') === '0') radioBtn.style.display = 'none';
  radioBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); sound.start(); sound.radioSuivant(); });
}
// <<< SONS
// <<< CRASH
{
  const nd = new Uint8Array(256 * 256 * 4), r = mulberry32(12345);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.floor(r() * 256);
  var noiseTex = makeTexture(gl, 256, 256, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, wrap: gl.REPEAT, data: nd, mips: true });
  const roadsideMap = iron => makeTexture(gl, 128, 64, {
    internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE,
    data: roadsideTile(iron), mips: true, wrap: iron ? gl.CLAMP_TO_EDGE : gl.REPEAT
  });
  var drainTex = roadsideMap(true), curbTex = roadsideMap(false);
  var roadInk = makeTexture(gl, 128, 64, { internal: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, data: roadAtlas(), mips: true });
  var palmTex = makeTexture(gl, 1024, 2, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.NEAREST, data: world.palmTable });
}
// >>> CASSE
let casse = new Casse({ gl, world, crash, score, sound, palmTex });
casse.recorder = tape;
// <<< CASSE
// >>> GARAGE & HP 顶层车库管理与玩家血条状态机（单向冻结配置注入）
const garage = new GarageManager();
let activeVehicleCfg = garage.getRuntimeConfig();
const playerHp = new PlayerHpController({ config: activeVehicleCfg });
world.applyVehicleConfig(activeVehicleCfg);
crash.applyVehicleConfig(activeVehicleCfg, playerHp);
casse.applyVehicleConfig(activeVehicleCfg, playerHp);
score.applyVehicleConfig(activeVehicleCfg);
// <<< GARAGE & HP
const startWithMenu = !(CAP || Q.has('bot') || Q.has('crashbot') || Q.get('menu') === '0');
let menu = null;
let settlement = null;
let savedSoundMuted = false;

// >>> COACH 粤语毒舌教练语音与字幕导演
const coach = new CoachDirector({ sound, world, crash, casse, score });
sound.coach = coach;
crash.isVoiceHolding = () => !menu?.isOpen && !settlement?.isOpen && coach.isReplayVoiceHolding();

// 首页菜单及结算界面期间隔离得分与教练台词；首页菜单期间向其输送撞击烈度用于动态模糊冲击波
{
  const origSetMode = crash.setMode.bind(crash);
  crash.setMode = (on) => {
    origSetMode(on);
    if (menu && !menu.isOpen) menu.syncModeFromGame(on);
  };
  const origImpact = crash.onImpact;
  crash.onImpact = (A, B, sev, proche) => {
    if (menu && menu.isOpen) { menu.onShowcaseImpact(A, B, sev); return; }
    if (settlement && settlement.isOpen) return;
    if (A === crash.pb || B === crash.pb || proche) tape.hit = true;
    tape.event(crash.tSim, 'contact', { a:A?.id, b:B?.id ?? null, sev, proche,
      s:A?.s, d:A?.d, y:A?.y, otherS:B?.s, otherD:B?.d, otherY:B?.y });
    if (origImpact) origImpact(A, B, sev, proche);
  };
  const origDetail = crash.onCrashDetail;
  crash.onCrashDetail = (kind, data) => {
    if ((menu && menu.isOpen) || (settlement && settlement.isOpen)) return;
    if (kind === 'explosion' || kind === 'tonneau') tape.hit = true;
    tape.event(crash.tSim, kind, data);
    if (origDetail) origDetail(kind, data);
  };
  const origCasseDetail = casse.onDetail;
  casse.onDetail = (kind, data) => {
    if ((menu && menu.isOpen) || (settlement && settlement.isOpen)) return;
    if(tape.armed) tape.hit=true;
    tape.event(crash.tSim, kind, kind === 'pedestrian' ? { v:data.v } : data);
    if (origCasseDetail) origCasseDetail(kind, data);
  };
  const origScoreCasse = score.casse.bind(score);
  score.casse = (pts, label) => {
    if ((menu && menu.isOpen) || (settlement && settlement.isOpen)) return 0;
    return origScoreCasse(pts, label);
  };
}
coach.onSub = (payload) => {
  if (settlement && payload && payload.text && !menu?.isOpen && !settlement.isOpen) {
    settlement.setCoachQuote(payload);
  }
  if (!subBox || Q.get('hud') === '0') return;
  if (!payload || !payload.text) {
    subBox.classList.remove('on', 'tone-calm', 'tone-humor', 'tone-toxic', 'tone-rage', 'tone-replay-a', 'tone-replay-s');
    return;
  }
  subBox.classList.remove('tone-calm', 'tone-humor', 'tone-toxic', 'tone-rage', 'tone-replay-a', 'tone-replay-s');
  if (payload.tone) subBox.classList.add('tone-' + payload.tone);
  subBox.innerHTML = '<b></b><span></span>';
  subBox.firstChild.textContent = payload.badge || '冧SIR';
  subBox.lastChild.textContent = payload.text;
  subBox.classList.add('on');
};
// 实况语音记录面板：右上角按钮 / 快捷键 T / ?rec=1 打开，用于统计语音触发次数、去重率与慢镜中断情况
const recBtn = document.getElementById('recbtn'), recPanel = document.getElementById('recpanel');
let recOpen = Q.get('rec') === '1';
const escHtml = (s) => String(s || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
function renderRecPanel() {
  if (!recPanel) return;
  recPanel.classList.toggle('on', recOpen);
  if (recBtn) recBtn.classList.toggle('on', recOpen);
  if (!recOpen) return;
  const r = coach.getReport();
  const inSlow = crash.ts < 0.85 || crash.playerDyn;
  const scenesHtml = Object.values(r.byScene)
    .sort((a, b) => (a.category === b.category ? b.plays - a.plays : (a.category === 'driving' ? -1 : 1)))
    .map(s => `<div class="${s.plays === 0 ? 'z' : ''}">${escHtml(s.category === 'replay' ? '[慢镜]' : '[驾驶]')} ${escHtml(s.scene)}</div><div class="c">${s.plays}次 (${s.unique}/${s.totalInManifest})</div>`)
    .join('');
  const logsHtml = r.recent.slice(0, 10).map(e => {
    const cls = e.cutByNewRound || e.interrupted ? 'cut' : (e.category === 'replay' ? 'rpy' : '');
    const st = e.cutByNewRound ? '重开切断' : e.interrupted ? '被打断' : e.completed ? '播完' : '播放中';
    return `<div class="ri ${cls}"><div class="top"><b>#${e.seq} ${escHtml(e.id)} · R${e.round} · ${escHtml(e.emotion)}</b><span>${escHtml(e.trigger)} · ${st} (${e.duration}s)</span></div><div class="sub">${escHtml(e.sub)}</div></div>`;
  }).join('') || '<div class="z">点击画布启动音频并开始驾驶，实况触发将实时记录在此…</div>';
  recPanel.innerHTML = `<div class="rh"><b>语音实况记录 · R${r.rounds}</b><div class="rb"><button type="button" data-rec="export">导出 JSON</button><button type="button" data-rec="clear">清空</button><button type="button" data-rec="close">收起</button></div></div>`
    + `<div class="rk">`
    + `<div><span>总触发：</span><b>${r.totalPlayed}</b> (重复 ${r.repeatCount})</div>`
    + `<div><span>独立条数：</span><b>${r.uniqueIds}/200</b></div>`
    + `<div><span>驾驶去重：</span><b>${r.uniqueDriving}/100</b> (${r.byCategory.driving}次)</div>`
    + `<div><span>慢镜去重：</span><b>${r.uniqueReplay}/100</b> (${r.byCategory.replay}次)</div>`
    + `<div><span>慢镜中断：</span><b class="${r.interruptedReplays > 0 ? 'warn' : 'ok'}">${r.interruptedReplays}</b> (播完 ${r.completedReplays})</div>`
    + `<div><span>教练血压：</span><b>${r.bp}</b> · 慢镜:${inSlow ? '开' : '关'}</div>`
    + `</div>`
    + `<div class="rt">14 场景触发覆盖（次数 / 去重）</div><div class="rs">${scenesHtml}</div>`
    + `<div class="rt">最近触发流水</div><div class="rl">${logsHtml}</div>`;
}
if (recPanel) {
  recPanel.addEventListener('pointerdown', (e) => e.stopPropagation());
  recPanel.addEventListener('click', (e) => {
    e.stopPropagation();
    const btn = e.target.closest('button[data-rec]');
    if (!btn) return;
    const act = btn.getAttribute('data-rec');
    if (act === 'close') { recOpen = false; renderRecPanel(); }
    else if (act === 'clear') { coach.clearLog(); renderRecPanel(); }
    else if (act === 'export') {
      const blob = new Blob([JSON.stringify(coach.getReport(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `lowsun-voice-log-${Date.now()}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  });
}
if (recBtn) {
  recBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); recOpen = !recOpen; renderRecPanel(); });
}
coach.onLogUpdate = () => renderRecPanel();
setInterval(() => { if (recOpen) renderRecPanel(); }, 300);
if (recOpen) renderRecPanel();
// <<< COACH

// --- programmes ---
const P = {};
try {
  P.road = new Program(gl, STRIP_VS, ROAD_FS, 'route');
  P.right = new Program(gl, STRIP_VS, RIGHT_FS, 'plage');
  P.left = new Program(gl, STRIP_VS, LEFT_FS, 'ville');
  P.ocean = new Program(gl, OCEAN_VS, OCEAN_FS, 'mer');
  P.sky = new Program(gl, SKY_VS, SKY_FS, 'ciel');
  P.box = new Program(gl, BOX_VS, BOX_FS, 'boites');
  P.palm = new Program(gl, PALM_VS, PALM_FS, 'palmiers');
  P.people = new Program(gl, PEOPLE_VS, PEOPLE_FS, 'passants');
  P.card = new Program(gl, CARD_VS, CARD_FS, 'ombres');
  P.bird = new Program(gl, BIRD_VS, BIRD_FS, 'mouettes');
  P.car = new Program(gl, CAR_VS, CAR_FS, 'voiture');
  P.down = new Program(gl, FS_VS, DOWN_FS, 'halo-reduction');
  P.up = new Program(gl, FS_VS, UP_FS, 'halo-agrandissement');
  P.comp = new Program(gl, FS_VS, COMPOSITE_FS, 'composition');
  P.final = new Program(gl, FS_VS, FINAL_FS, 'final');
} catch (e) { fail(String(e.message || e)); throw e; }

// --- géométrie ---
const F = Float32Array.BYTES_PER_ELEMENT;
const mkVao = (fn) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); fn(); gl.bindVertexArray(null); return v; };
const attr = (loc, size, stride, off, div = 0) => {
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
  gl.vertexAttribDivisor(loc, div);
};
const staticBuf = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
const dynBuf = (bytes) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW); return b; };

const strips = {};
for (const [name, arr, k] of [['road', world.roadV, 2], ['right', world.rightV, world.rightK], ['left', world.leftV, world.leftK]]) {
  const idx = World.stripIndices(world.ROWS, k);
  let vb;
  const va = mkVao(() => {
    vb = dynBuf(arr.byteLength);
    attr(0, 3, 6 * F, 0); attr(1, 3, 6 * F, 3 * F);
    staticBuf(gl.ELEMENT_ARRAY_BUFFER, idx);
  });
  strips[name] = { va, vb, arr, n: idx.length };
}
const inst = {};
{
  const m = boxMesh();
  let ib;
  const va = mkVao(() => {
    staticBuf(gl.ARRAY_BUFFER, m.v);
    attr(0, 3, 6 * F, 0); attr(1, 3, 6 * F, 3 * F);
    ib = dynBuf(world.boxes.byteLength);
    for (let i = 0; i < 4; i++) attr(2 + i, 4, 16 * F, i * 4 * F, 1);
    staticBuf(gl.ELEMENT_ARRAY_BUFFER, m.idx);
  });
  inst.box = { va, ib, n: m.idx.length };
  let ib2;
  const va2 = mkVao(() => {
    staticBuf(gl.ARRAY_BUFFER, m.v);
    attr(0, 3, 6 * F, 0); attr(1, 3, 6 * F, 3 * F);
    ib2 = dynBuf(900 * 16 * F);
    for (let i = 0; i < 4; i++) attr(2 + i, 4, 16 * F, i * 4 * F, 1);
    staticBuf(gl.ELEMENT_ARRAY_BUFFER, m.idx);
  });
  inst.carbox = { va: va2, ib: ib2, n: m.idx.length };
  let ib3;
  const va3 = mkVao(() => {
    staticBuf(gl.ARRAY_BUFFER, m.v);
    attr(0, 3, 6 * F, 0); attr(1, 3, 6 * F, 3 * F);
    ib3 = dynBuf(900 * 16 * F);
    for (let i = 0; i < 4; i++) attr(2 + i, 4, 16 * F, i * 4 * F, 1);
    staticBuf(gl.ELEMENT_ARRAY_BUFFER, m.idx);
  });
  inst.carboxAll = { va: va3, ib: ib3, n: m.idx.length };
}
{
  const m = palmMesh();
  let ib;
  const va = mkVao(() => {
    staticBuf(gl.ARRAY_BUFFER, m.v);
    attr(0, 3, 9 * F, 0); attr(1, 3, 9 * F, 3 * F); attr(2, 2, 9 * F, 6 * F); attr(3, 1, 9 * F, 8 * F);
    ib = dynBuf(world.palms.byteLength);
    attr(4, 4, 8 * F, 0, 1); attr(5, 4, 8 * F, 4 * F, 1);
    staticBuf(gl.ELEMENT_ARRAY_BUFFER, m.idx);
  });
  inst.palm = { va, ib, n: m.idx.length };
}
{
  let ib;
  const va = mkVao(() => {
    staticBuf(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, 1, 1, -1, 1]));
    attr(0, 2, 2 * F, 0);
    ib = dynBuf(world.people.byteLength);
    attr(1, 4, 8 * F, 0, 1); attr(2, 4, 8 * F, 4 * F, 1);
  });
  inst.people = { va, ib };
}
{
  let ib;
  const va = mkVao(() => {
    staticBuf(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]));
    attr(0, 2, 2 * F, 0);
    ib = dynBuf(world.cards.byteLength);
    attr(1, 4, 8 * F, 0, 1); attr(2, 4, 8 * F, 4 * F, 1);
  });
  inst.card = { va, ib };
}
const carMesh = cubeMesh();
const carVao = mkVao(() => { staticBuf(gl.ARRAY_BUFFER, carMesh.v); attr(0, 3, 3 * F, 0); staticBuf(gl.ELEMENT_ARRAY_BUFFER, carMesh.idx); });
const birdVao = mkVao(() => { staticBuf(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1])); attr(0, 2, 2 * F, 0); });
const oceanVao = mkVao(() => { staticBuf(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1])); attr(0, 2, 2 * F, 0); });
const emptyVao = gl.createVertexArray();

// On redéclare chaque tampon au lieu de l'écraser : le GPU n'a pas à attendre l'image en cours.
const put = (buf, arr, n) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, n === undefined ? arr : arr.subarray(0, Math.max(n, 8)), gl.DYNAMIC_DRAW); };
const putSub = (buf, arr, n) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr.subarray(0, Math.max(n, 8))); };
function uploadWorld(quoi = 'tout') {
  if (quoi === 'tout') {
    for (const k of ['road', 'right', 'left']) put(strips[k].vb, world[k + 'V']);
    put(inst.box.ib, world.boxes, world.nBoxes * 16);
    put(inst.palm.ib, world.palms, world.nPalms * 8);
  }
  put(inst.people.ib, world.people, world.nPeople * 8);
  put(inst.card.ib, world.cards, world.nCards * 8);
}

// --- cibles de rendu et résolution ---
const SCALES = RENDER_DEFAULTS.scales;
const fixedScale = num('scale', 0);
const isTouch = matchMedia('(pointer: coarse)').matches;
let scaleIdx = isTouch ? 2 : 1;
const T = { scene: null, ldr: null, down: [], up: [] };
let tirSuite = 0;      // DÉTAIL : compteur des tirages par voiture
const NB = RENDER_DEFAULTS.levels;
function allocTargets() {
  freeTarget(gl, T.scene); freeTarget(gl, T.ldr);
  T.down.forEach(t => freeTarget(gl, t)); T.up.forEach(t => freeTarget(gl, t));
  const sc = fixedScale > 0 ? fixedScale : SCALES[scaleIdx];
  const w = Math.max(64, Math.round(canvas.width * sc / 2) * 2), h = Math.max(64, Math.round(canvas.height * sc / 2) * 2);
  T.scene = makeTarget(gl, w, h, hdrFmt(), 'tex');      // PROFONDEUR : la profondeur est lue par le flou de mise au point
  if (!T.scene.ok && !LDR) {
    freeTarget(gl, T.scene);
    LDR = true;
    T.scene = makeTarget(gl, w, h, hdrFmt(), 'tex');
  }
  if (!T.scene.ok) {
    freeTarget(gl, T.scene);
    T.scene = makeTarget(gl, w, h, hdrFmt(), true);
  }
  if (window.__wxDiag) {
    window.__wxDiag.ldr = LDR;
    window.__wxDiag.sceneOk = !!(T.scene && T.scene.ok);
  }
  T.ldr = makeTarget(gl, w, h, ldrFmt);
  T.down = []; T.up = [];
  let bw = w, bh = h;
  for (let i = 0; i < NB; i++) {
    bw = Math.max(4, bw >> 1); bh = Math.max(4, bh >> 1);
    T.down.push(makeTarget(gl, bw, bh, hdrFmt()));
    T.up.push(makeTarget(gl, bw, bh, hdrFmt()));
  }
}
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, num('dpr', 2));
  let w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  const m = Math.max(w, h), cap = 1920;
  if (m > cap) { w = Math.round(w * cap / m); h = Math.round(h * cap / m); }
  w = Math.max(2, w); h = Math.max(2, h);
  if (canvas.width !== w || canvas.height !== h || !T.scene) { canvas.width = w; canvas.height = h; allocTargets(); }
}

// --- commandes ---
const input = { steer: 0, gas: 0, brake: 0 };
const keys = new Set();
const pointers = new Map();
const tilt = { on: false, raw: 0, asked: false, off: Q.get('tilt') === '0' };
let userActive = false, hintTimer = 0;
function onOrient(e) {
  if (e.beta == null || e.gamma == null) return;
  const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b);
  const ang = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0);
  const sx = ang === 90 ? -uy : (ang === 270 || ang === -90) ? uy : ang === 180 ? -ux : ux;
  tilt.raw = -sx;
  tilt.on = true;
}
function askTilt() {
  if (tilt.asked || tilt.off || typeof DeviceOrientationEvent === 'undefined') return;
  tilt.asked = true;
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then(r => { if (r === 'granted') addEventListener('deviceorientation', onOrient); }).catch(() => { tilt.asked = false; });
  } else addEventListener('deviceorientation', onOrient);
}
function gesture() {
  try { sound.start(); } catch (e) { console.warn('[Sound] start err:', e); }
  askTilt();
  if (!userActive) { userActive = true; hintTimer = 3.5; }
}
canvas.addEventListener('pointerdown', e => {
  if (viewing) return;
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  pointers.set(e.pointerId, { x0: e.clientX, x: e.clientX });
  gesture(); e.preventDefault();
});
canvas.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  p.x = e.clientX;
  // 竖屏防粘滞转向：滑动超出满舵阈值 1.15 倍时平滑拉动锚点 x0，反打方向立即响应
  const maxDrag = Math.max(52, canvas.clientWidth * 0.13);
  const dx = p.x - p.x0;
  if (Math.abs(dx) > maxDrag * 1.15) {
    p.x0 = p.x - Math.sign(dx) * maxDrag * 1.15;
  }
});
const pUp = e => { pointers.delete(e.pointerId); };
canvas.addEventListener('pointerup', e => { pUp(e); askTilt(); });
canvas.addEventListener('pointercancel', pUp);
canvas.addEventListener('touchend', () => askTilt(), { passive: true });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  if (viewing) {
    if (e.key === 'Escape') replay.close();
    if (e.code === 'Space' && !e.repeat) replay.toggle();
    e.preventDefault();
    return;
  }
  if (menu && menu.isOpen) {
    if (document.activeElement && document.activeElement.tagName === 'INPUT') {
      if (e.key === 'Escape') { e.preventDefault(); document.activeElement.blur(); }
      e.stopImmediatePropagation();
      return;
    }
    if (e.key === 'Enter' && !e.repeat) {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag !== 'BUTTON') { e.preventDefault(); menu.launch(); }
    } else if (e.key === 'Escape' && !e.repeat) {
      e.preventDefault();
      if (menu.activePanel) menu.setPanel(null);
    }
    e.stopImmediatePropagation();
    return;
  }
  if (settlement && settlement.isOpen) {
    const topEl = document.getElementById('top');
    if (topEl && topEl.classList.contains('on')) {
      if (e.key === 'Escape' && !e.repeat) { score.classement(false); e.stopImmediatePropagation(); }
      return;
    }
    if (settlement.wechatModalKind) {
      if (e.key === 'Escape' && !e.repeat) { e.preventDefault(); settlement.closeWechatModal(); }
      e.stopImmediatePropagation();
      return;
    }
    if (e.key === 'Escape' && !e.repeat) { e.preventDefault(); if (settlement.onHome) settlement.onHome(); }
    else if (e.key === 'Enter' && !e.repeat && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); if (settlement.onRetry) settlement.onRetry(); }
    e.stopImmediatePropagation();
    return;
  }
  if (e.key === 'Escape' && !e.repeat && startWithMenu && menu) {
    const topEl = document.getElementById('top');
    if (topEl && topEl.classList.contains('on')) { score.classement(false); e.stopImmediatePropagation(); return; }
    e.preventDefault();
    openHomeMenu();
    e.stopImmediatePropagation();
    return;
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  if (e.key === 'm' || e.key === 'M') sound.setMuted(!sound.muted);
  if (e.key === 'r' || e.key === 'R') sound.radioSuivant();
  if ((e.key === 't' || e.key === 'T') && !e.repeat && (!document.activeElement || document.activeElement.tagName !== 'INPUT')) {
    recOpen = !recOpen;
    renderRecPanel();
  }
  gesture();
}, true);
addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
addEventListener('blur', () => { keys.clear(); pointers.clear(); });

const BOT = Q.has('bot');
const bot = { lane: 1.95, t: 1, speed: num('speed', 0) };
function readInput(dt) {
  const p = world.p;
  if (window.__tilt !== undefined) { tilt.on = true; tilt.raw = window.__tilt; userActive = true; }
  if (window.__input) { input.steer = window.__input.steer || 0; input.gas = window.__input.gas || 0; input.brake = window.__input.brake || 0; return; }
  if (BOT || !userActive) {
    bot.t -= dt;
    // le pilote automatique double les voitures plus lentes quand l'autre file est libre
    const devant = (lane) => { let g = 1e9; for (const c of world.traffic) if (c.dir > 0 && Math.abs(c.d - lane) < 1 && c.s > p.s - 7) g = Math.min(g, c.s - p.s); return g; };
    const autre = bot.lane < 3 ? 5.45 : 1.95;
    if (bot.t < 0 && devant(bot.lane) < 24 + p.v * 1.2 && devant(autre) > devant(bot.lane) + 28) { bot.lane = autre; bot.t = 2.5; }
    input.steer = Math.max(-1, Math.min(1, (bot.lane - p.d) * 0.22 - p.yaw * 3.2));
    input.gas = bot.speed > 0 && p.v < bot.speed ? 1 : 0;
    input.brake = 0;
    return;
  }
  let st = 0;
  if (keys.has('ArrowLeft') || keys.has('a') || keys.has('q')) st -= 1;
  if (keys.has('ArrowRight') || keys.has('d')) st += 1;
  if (tilt.on) {
    let t = tilt.raw / 0.36;
    t = Math.sign(t) * Math.max(0, Math.abs(t) - 0.06) / 0.94;
    st += Math.max(-1, Math.min(1, t));
  } else if (pointers.size) {
    const first = pointers.values().next().value;
    st += Math.max(-1, Math.min(1, (first.x - first.x0) / Math.max(60, canvas.clientWidth * 0.13)));
  }
  input.steer = Math.max(-1, Math.min(1, st));
  const kb = keys.has('ArrowDown') || keys.has('s') || keys.has(' ');
  const kg = keys.has('ArrowUp') || keys.has('w') || keys.has('z');
  input.brake = (kb || pointers.size >= 2) ? 1 : 0;
  input.gas = (!input.brake && (kg || pointers.size === 1)) ? 1 : 0;
}

// --- caméra ---
const proj = new Float32Array(16), view = new Float32Array(16), vp = new Float32Array(16);
let cam = { heading: 0, d: world.p.d, pos: [0, 2.3, -7], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1], tanX: 1, tanY: 1, shake: 0 };
const garageShowcase = new Workshop(gl);
const tA = {};
const ORBIT = Q.has('orbit') ? num('orbit', 0) * Math.PI / 180 : null;
function updateCamera(dt) {
  const p = world.p, a = world.road.at(p.s, tA);
  const ox = world.origin.x, oz = world.origin.z;
  const aspect = canvas.width / canvas.height;
  cam.heading += ((a.th + p.yaw * 0.30) - cam.heading) * (1 - Math.exp(-dt * 3.5));
  /* >>> CASSE hors chaussée, la caméra tourne avec la voiture */ cam.heading += casse.capCamera() * (1 - Math.exp(-dt * 3.5)); /* <<< CASSE */
  cam.d += (p.d - cam.d) * (1 - Math.exp(-dt * 6.5));
  const vmaxRef = world.vmax || 44;
  const k = Math.min(1.25, p.v / vmaxRef);
  cam.kick = (cam.kick || 0) + (Math.max(0, p.acc) / 17 - (cam.kick || 0)) * (1 - Math.exp(-dt * 3));
  const back = num('camb', aspect < 1 ? 6.85 : 6.35) + k * 1.15 + cam.kick * 0.55, height = num('camh', aspect < 1 ? 2.48 : 2.32), pitch = num('camp', 0.136);
  const fx = Math.sin(cam.heading), fz = Math.cos(cam.heading);
  const bx = a.x + Math.cos(a.th) * cam.d - ox, bz = a.z - Math.sin(a.th) * cam.d - oz;
  let pos = [bx - fx * back, height, bz - fz * back];
  let f = [fx * Math.cos(pitch), -Math.sin(pitch), fz * Math.cos(pitch)];
  if (ORBIT !== null) {
    const h = a.th + p.yaw + ORBIT + num('orbv', 0) * Math.PI / 180 * time, R = num('orbr', 6.5), H = num('orbh', 1.6);   // orbv : tour de la voiture, en degrés par seconde
    const od = p.d + num('orbd', 0);      // orbd : décale le centre de l'orbite sur le côté (pour regarder le trottoir ou la plage)
    const cx = a.x + Math.cos(a.th) * od - ox, cz = a.z - Math.sin(a.th) * od - oz;
    pos = [cx - Math.sin(h) * R, H, cz - Math.cos(h) * R];
    f = v3.norm([cx - pos[0], 0.7 - H, cz - pos[2]]);
  }
  /* >>> CASSE la caméra suit la hauteur du sol (trottoir, plage) */ pos[1] += casse.camY; /* <<< CASSE */
  // >>> CRASH caméra de crash pendant le ralenti
  { const cc = crash.camera(pos, f); if (cc) { pos = cc.pos; f = cc.f; } }
  // <<< CRASH
  // >>> MENU 首页未进入慢镜碰撞时采用右偏展示机位
  if (menu && menu.isOpen && !crash.cam.on) {
    menu.applyShowcaseCamera(cam, world, time);
    pos = cam.pos; f = cam.f;
  }
  // <<< MENU
  // léger tremblement avec la vitesse
  const sh = 0.010 * k * k + cam.shake;
  cam.shake *= Math.exp(-dt * 6);
  pos[0] += Math.sin(time * 37.1) * sh; pos[1] += Math.sin(time * 51.7 + 1.3) * sh * 0.8;
  let r = v3.norm([f[2], 0, -f[0]]);
  let u = v3.cross(f, r);
  const roll = -p.steer * 0.010 * Math.min(1, k * 2);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const r2 = [r[0] * cr + u[0] * sr, r[1] * cr + u[1] * sr, r[2] * cr + u[2] * sr];
  u = [u[0] * cr - r[0] * sr, u[1] * cr - r[1] * sr, u[2] * cr - r[2] * sr];
  r = r2;
  cam.pos = pos; cam.f = f; cam.r = r; cam.u = u;
  let tanY = Math.tan(32.5 * Math.PI / 180) * 9 / 16;
  if (aspect < 16 / 9) tanY = Math.min(Math.tan(43 * Math.PI / 180), Math.tan(32.5 * Math.PI / 180) / aspect);
  tanY *= num('fov', 1) * (1 + 0.20 * k * k + 0.035 * (cam.kick || 0));
  // >>> CRASH
  tanY *= crash.fovK;
  // <<< CRASH
  cam.tanY = tanY; cam.tanX = tanY * aspect;
  perspective(proj, 2 * Math.atan(tanY), aspect, 0.4, 26000);
  viewFromBasis(view, r, u, f, pos);
  mul4(vp, proj, view);
}
function project(x, y, z) {
  const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  return [cx / cw * 0.5 + 0.5, cy / cw * 0.5 + 0.5, cw];
}

// >>> MAILLAGE voiture du joueur en vrai maillage ; 支持车库多车型切换、实时改装挂件合批与异步 GLB 竞态防护
const heroMesh = new CarMesh(gl);
let heroGLB = false;
let heroLoadSeq = 0;

function spawnGarageUpgradeSparks() {
  if (garageShowcase.active) {
    garageShowcase.flash = 1;
    try { sound.event('choc', 0.32); } catch {}
    return;
  }
  const p = world.p;
  const a = world.road.at(p.s, tA);
  const wx = a.x + Math.cos(a.th) * p.d;
  const wz = a.z - Math.sin(a.th) * p.d;
  crash.gNow = 0;
  for (let i = 0; i < 38; i++) {
    const an = Math.random() * Math.PI * 2;
    const rad = 0.6 + Math.random() * 1.4;
    crash.spark(wx + Math.cos(an) * rad, 0.45 + Math.random() * 0.7, wz + Math.sin(an) * rad, 0, 0, 4.5 + Math.random() * 4);
  }
  try { sound.event('choc', 0.32); } catch {}
}

function applyHeroBuild(cfg = null, { sparks = false, resetHp = false } = {}) {
  const nextCfg = cfg || garage.getRuntimeConfig();
  if (garageShowcase.active && nextCfg.vehicleId !== activeVehicleCfg.vehicleId) garageShowcase.faceFront();
  activeVehicleCfg = nextCfg;
  if (!garageShowcase.active) {
    if (resetHp) playerHp.reset(nextCfg);
    world.applyVehicleConfig(nextCfg);
    crash.applyVehicleConfig(nextCfg, playerHp);
    casse.applyVehicleConfig(nextCfg, playerHp);
    score.applyVehicleConfig(nextCfg);
  }

  if (garageShowcase.active || Q.get('mesh') !== '0') {
    const seq = ++heroLoadSeq;
    heroGLB = false;
    const glbOverride = Q.get('glb');
    const carOverride = Q.get('car');
    if (glbOverride) {
      heroMesh.load(glbOverride, null, nextCfg.attachments, () => seq === heroLoadSeq).then(() => {
        if (seq !== heroLoadSeq) return;
        crash.setPlayerParts(heroMesh.partBoxes);
        window.__mesh = heroMesh.tris;
      }).catch(e => console.warn(String(e)));
    } else if (carOverride === 'jetta' || carOverride === 'proc') {
      const data = carOverride === 'jetta' ? buildJetta95() : buildSantana();
      heroMesh.loadProcedural(data);
      crash.setPlayerParts(heroMesh.partBoxes);
      window.__mesh = heroMesh.tris;
    } else {
      let procData = null;
      try {
        procData = buildVehicleProceduralMesh(nextCfg, garageShowcase.active);
        heroMesh.loadProcedural(procData);
        crash.setPlayerParts(heroMesh.partBoxes);
        window.__mesh = heroMesh.tris;
        if (window.__wxDiag) window.__wxDiag.hero = `${nextCfg.vehicleId}:proc(${heroMesh.tris})`;
      } catch (e) {
        if (window.__wxDiag) window.__wxDiag.hero = `procErr:${String(e.message || e)}`;
      }
      if (nextCfg.useGlb) {
        const decalCanvas = (procData && procData.decalCanvas) || createDecalAtlas(nextCfg.decal);
        heroMesh.load('car/santana.glb', decalCanvas, nextCfg.attachments, () => seq === heroLoadSeq).then(() => {
          if (seq !== heroLoadSeq) return;
          heroGLB = true;
          crash.setPlayerParts(heroMesh.partBoxes);
          window.__mesh = heroMesh.tris;
          if (window.__wxDiag) window.__wxDiag.hero = `${nextCfg.vehicleId}:glb(${heroMesh.tris})`;
        }).catch(e => {
          if (window.__wxDiag) window.__wxDiag.glbErr = String(e.message || e);
          console.warn(String(e));
        });
      }
    }
  }
  if (sparks) spawnGarageUpgradeSparks();
  return nextCfg;
}

applyHeroBuild(activeVehicleCfg, { resetHp: true });
// >>> PIETONS passants en volume près de la caméra ; sans leurs fichiers (ou avec ?pietons=0), les silhouettes plates restent partout
const pietons = new Pietons3d(gl);
if (Q.get('pietons') !== '0') {
  pietons.load()
    .then(() => { if (window.__wxDiag) window.__wxDiag.pietons = 'ok'; })
    .catch(e => {
      if (window.__wxDiag) window.__wxDiag.pietons = 'err:' + String(e.message || e);
      console.warn(String(e));
    });
} else if (window.__wxDiag) {
  window.__wxDiag.pietons = 'disabled';
}
// <<< PIETONS
const MESH_CULL = { front: gl.FRONT, back: gl.BACK }[Q.get('mcull')] || 0;
let heros = null;
const poseHero = { pos: [0, 0, 0], rot: new Float32Array(9) };
const piecesTmp = [];
const OMBRE_PROPRE = Q.get('ombre') !== '0';
function drawHeroMesh(c, pass) {
  const pr = heroMesh.prog, b = world.road.at(c.s, tA), ox = world.origin.x, oz = world.origin.z;
  setCommon(pr);
  pr.set('uEnv', 2); pr.set('uEnvOn', ENV.on ? 1 : 0);
  pr.set('uCarPos', b.x + Math.cos(b.th) * c.d - ox, 0, b.z - Math.sin(b.th) * c.d - oz);
  pr.set('uCarRot', carMatrix(c.heading, c.roll, c.pitch, carRot));
  /* >>> CASSE la voiture suit le sol */ if (c.y) pr.set('uCarPos', b.x + Math.cos(b.th) * c.d - ox, c.y, b.z - Math.sin(b.th) * c.d - oz); /* <<< CASSE */
  pr.set('uCarRoad', c.s, c.d, c.th, c.wheel % (Math.PI * 2));
  pr.set('uCarState', c.brake, c.steer, c.v, 1);
  pr.set('uPaint', c.paint); pr.set('uPaint2', c.paint2);
  pr.set('uDecal', 3); pr.set('uDecalOn', heroMesh.decalTex ? 1 : 0);
  if (heroMesh.decalTex) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, heroMesh.decalTex); }
  pr.set('uShadowOn', heroMesh.shOk && OMBRE_PROPRE ? 1 : 0); pr.set('uShadowMat', heroMesh.shMat); pr.set('uShadow', 4);
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, heroMesh.shTex);
  crash.carUniforms(pr, c);
  if (MESH_CULL) { gl.enable(gl.CULL_FACE); gl.cullFace(MESH_CULL); } else gl.disable(gl.CULL_FACE);
  const dm = crash.on && crash.pb ? crash.pb.dm : null;
  if (pass === 0) {
    heroMesh.drawOpaque(c, dm);
    // les pièces arrachées à la voiture du joueur : les vraies pièces du maillage, à la pose donnée par le module de crash
    crash.piecesJoueurAilleurs = true;
    if (crash.on && crash.pieces) for (const e of crash.pieces(piecesTmp)) if (e.joueur) { pr.set('uCarRoad', e.s, e.d, c.th, 0); heroMesh.drawPiece(e); }
  } else { gl.blendFuncSeparate(gl.ONE, gl.SRC_ALPHA, gl.ZERO, gl.ONE); heroMesh.drawGlass(dm); }
  gl.disable(gl.CULL_FACE);
}
// <<< MAILLAGE

function carMatrix(heading, roll, pitch, out) {
  const ch = Math.cos(heading), sh = Math.sin(heading), cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const axes = [[cr, sr, 0], [-sr, cr, 0], [0, 0, 1]];
  for (let i = 0; i < 3; i++) {
    const a = axes[i];
    const y = a[1] * cp + a[2] * sp, z = -a[1] * sp + a[2] * cp, x = a[0];
    out[i * 3] = x * ch + z * sh; out[i * 3 + 1] = y; out[i * 3 + 2] = -x * sh + z * ch;
  }
  return out;
}

// --- rendu ---
let time = 0;
const carsA = new Float32Array(32), carsB = new Float32Array(32);
const carRot = new Float32Array(9);
const drawList = [];
const parked = [];
const NSDF = num('nsdf', isTouch ? 24 : 36), MAXCARBOX = 900;
const carBoxes = new Float32Array(MAXCARBOX * 16), carBoxesAll = new Float32Array(MAXCARBOX * 16);
let nCarBox = 0, nCarBoxAll = 0;
const tB = {};
const CAB_OFF = [-0.15, -0.15, 0.02, -0.18], CAB_LEN = [2.25, 2.30, 4.10, 2.45], CAB_H = [0.48, 0.50, 0.78, 0.55];
const CULL = Q.get('cull') === 'back' ? gl.BACK : gl.FRONT;
const P_EXPOSURE = num('exp', RENDER_DEFAULTS.exp), P_BLOOM = num('bloom', RENDER_DEFAULTS.bloom);

const VIEW = { vp, pos: [0, 0, 0], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1], tanX: 1, tanY: 1, sunDisk: 1 };
function setCommon(pr) {
  const p = world.p;
  pr.use();
  pr.set('uViewProj', VIEW.vp); pr.set('uCam', VIEW.pos); pr.set('uSunDir', world.sun); pr.set('uTime', time);
  const sc = world.sceneCfg;
  if (sc) {
    pr.set('uSunCol', sc.env.sunColor); pr.set('uSkyZen', sc.env.skyZenith); pr.set('uSkyHor', sc.env.skyHorizon);
    pr.set('uHazeCol', sc.env.hazeColor); pr.set('uHazeDens', sc.env.hazeDensity);
    pr.set('uNeonA', sc.env.neonA); pr.set('uNeonB', sc.env.neonB);
    const pa = sc.palms.palmA, pb = sc.palms.palmB;
    pr.set('uPalmA', pa.d, pa.sp, pa.jt, pa.h0); pr.set('uPalmB', pb.d, pb.sp, pb.jt, pb.h0);
    pr.set('uPalmHV', pa.hv, pb.hv); pr.set('uJct', sc.road.jct);
  }
  pr.set('uSpeed', p.v); pr.set('uOriginXZ', ((world.origin.x % 1024) + 1024) % 1024, ((world.origin.z % 1024) + 1024) % 1024);
  pr.set('uCars', carsA); pr.set('uCarsB', carsB); pr.set('uLdr', LDR ? 1 : 0);
  pr.set('uNoise', 0); pr.set('uPalmTex', 1);
  pr.set('uCamR', VIEW.r); pr.set('uCamU', VIEW.u); pr.set('uCamF', VIEW.f); pr.set('uTanFov', VIEW.tanX, VIEW.tanY);
  pr.set('uBuildTime', world.builtT); pr.set('uHero', p.s, p.d, p.yaw, p.brake); pr.set('uSunDisk', VIEW.sunDisk);
  pr.set('uFeux', feux);       // CARREFOUR
  /* >>> CASSE hauteur de la voiture (ombre hors chaussée), trous des façades */ casse.communs(pr); /* <<< CASSE */
  // >>> MAILLAGE ombre de la vraie silhouette sur la route (unité 4), sauf quand la voiture part en tonneau
  pr.set('uHeroSh', 4); pr.set('uHeroShMat', heroMesh.shMat); pr.set('uHeroShOn', heroMesh.ready && heroMesh.shOk && OMBRE_PROPRE && !crash.playerDyn ? 1 : 0);
  // <<< MAILLAGE
}

let flowRoad=null,flowOwner=null;
function bindFlowRoad(pr){
  if(flowOwner!==world.flow){
    if(flowRoad)gl.deleteTexture(flowRoad);
    flowOwner=world.flow;
    const mask=flowOwner?.roadMask();
    flowRoad=mask?makeTexture(gl,mask.width,mask.height,{
      internal:gl.R8,format:gl.RED,type:gl.UNSIGNED_BYTE,data:mask.data
    }):null;
  }
  tex(7,flowRoad||roadInk);
  pr.set('uFlowRoad',7);
  pr.set('uFlowSpan',flowRoad?flowOwner.packet.length:0,flowRoad&&flowOwner.packet.loop?1:0);
}

// Le décor, dessiné pour l'image du jeu (principal) ou pour une face du cube d'environnement.
function drawWorld(principal) {
  const p = world.p;
  for (const [k, pr] of [['road', P.road], ['right', P.right], ['left', P.left]]) {
    setCommon(pr);
    if (k !== 'left') tex(6, k === 'road' ? drainTex : curbTex);
    else bindFlowRoad(pr);
    pr.set('uRoadside', 6);
    pr.set('uRoadHalf', world.routeSource?.roadHalf ?? world.sceneCfg.road.roadHalf);
    if (k === 'road') {
      tex(7, roadInk);
      pr.set('uRoadInk', 7);
      const road = world.sceneCfg.road;
      pr.set('uStrip', road.roadHalf, road.lane, road.cross);
    }
    gl.bindVertexArray(strips[k].va);
    gl.drawElements(gl.TRIANGLES, strips[k].n, gl.UNSIGNED_SHORT, 0);
  }
  setCommon(P.box);
  gl.bindVertexArray(inst.box.va);
  gl.drawElementsInstanced(gl.TRIANGLES, inst.box.n, gl.UNSIGNED_SHORT, 0, world.nBoxes);
  const cb = principal ? inst.carbox : inst.carboxAll, ncb = principal ? nCarBox : nCarBoxAll;
  if (ncb > 0) {
    gl.bindVertexArray(cb.va);
    gl.drawElementsInstanced(gl.TRIANGLES, cb.n, gl.UNSIGNED_SHORT, 0, ncb);
  }
  if (principal || ENV.palms) {
    setCommon(P.palm);
    gl.bindVertexArray(inst.palm.va);
    gl.drawElementsInstanced(gl.TRIANGLES, inst.palm.n, gl.UNSIGNED_SHORT, 0, world.nPalms);
  }
  if (principal) {
    // >>> PIETONS
    pietons.draw(setCommon);
    // <<< PIETONS
    setCommon(P.people);
    P.people.set('uVolume', pietons.pret ? PORTEE : 0);       // PIETONS : les silhouettes proches laissent la place aux personnages en volume
    gl.bindVertexArray(inst.people.va);
    gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, 4, world.nPeople);
    setCommon(P.bird);
    P.bird.set('uHeading', world.road.at(p.s, tA).th);
    gl.bindVertexArray(birdVao);
    gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, 4, 12);
  }
  setCommon(P.ocean);
  gl.bindVertexArray(oceanVao);
  gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
  gl.depthFunc(gl.LEQUAL);
  setCommon(P.sky);
  gl.bindVertexArray(emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.depthFunc(gl.LESS);
}

// Cube d'environnement : la scène vue depuis la voiture, pour de vraies réflexions sur la carrosserie.
const ENV = { on: Q.get('env') !== '0', size: num('envsize', isTouch ? 128 : 256), palms: !isTouch, tex: null, fbs: [], tick: 0, pos: [0, 1, 0],
  faces: [
    { f: [1, 0, 0], r: [0, 0, -1], u: [0, -1, 0] }, { f: [-1, 0, 0], r: [0, 0, 1], u: [0, -1, 0] },
    { f: [0, 1, 0], r: [1, 0, 0], u: [0, 0, 1] }, { f: [0, -1, 0], r: [1, 0, 0], u: [0, 0, -1] },
    { f: [0, 0, 1], r: [1, 0, 0], u: [0, -1, 0] }, { f: [0, 0, -1], r: [-1, 0, 0], u: [0, -1, 0] }],
  proj: new Float32Array(16), view: new Float32Array(16), vp: new Float32Array(16) };
function bindDummyEnv() {
  const dt = gl.createTexture();
  const px = new Uint8Array([140, 130, 125, 255]);
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, dt);
  for (let i = 0; i < 6; i++) {
    gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  ENV.tex = dt;
}
function initEnv() {
  if (window.__wxDiag) window.__wxDiag.heroShOk = !!heroMesh.shOk;
  if (!ENV.on) {
    bindDummyEnv();
    if (window.__wxDiag) window.__wxDiag.envOn = false;
    return;
  }
  const f = hdrFmt(), t = gl.createTexture(), n = ENV.size;
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, t);
  for (let i = 0; i < 6; i++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, f.internal, n, n, 0, f.format, f.type, null);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const rb = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, n, n);
  let ok = true;
  for (let i = 0; i < 6; i++) {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, t, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    ok = ok && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    ENV.fbs.push(fb);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok) {
    ENV.on = false;
    bindDummyEnv();
    if (window.__wxDiag) window.__wxDiag.envOn = false;
    return;
  }
  gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  ENV.tex = t;
  if (window.__wxDiag) window.__wxDiag.envOn = true;
  perspective(ENV.proj, Math.PI / 2, 1, 0.3, 26000);
}
function renderEnv(cx, cz) {
  if (!ENV.on) return;
  ENV.tick++;
  const faces = isTouch ? (ENV.tick % 2 ? [0, 1, 4] : [5, 2, 3]) : (ENV.tick < 3 ? [0, 1, 2, 3, 4, 5] : [[0, 1], [2, 3], [4, 5]][ENV.tick % 3]);
  ENV.pos = [cx, 1.05, cz];
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
  gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
  for (const i of (ENV.tick < 3 ? [0, 1, 2, 3, 4, 5] : faces)) {
    const B = ENV.faces[i];
    viewFromBasis(ENV.view, B.r, B.u, B.f, ENV.pos);
    mul4(ENV.vp, ENV.proj, ENV.view);
    VIEW.vp = ENV.vp; VIEW.pos = ENV.pos; VIEW.r = B.r; VIEW.u = B.u; VIEW.f = B.f; VIEW.tanX = 1; VIEW.tanY = 1; VIEW.sunDisk = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, ENV.fbs[i]);
    gl.viewport(0, 0, ENV.size, ENV.size);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawWorld(false);
  }
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_CUBE_MAP, ENV.tex);
  gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
}

const feux = new Float32Array(12);
function gatherCars(frame) {
  const p = world.p, a = world.road.at(p.s, tA);
  // >>> CARREFOUR état des feux des trois carrefours proches, pour le rendu
  { const j0 = Math.max(1, Math.round(p.s / JCT)); for (let i = 0; i < 3; i++) { const j = j0 - 1 + i, f = j >= 1 ? world.feu(j) : null; feux[i * 4] = j >= 1 ? j * JCT : -1e6; feux[i * 4 + 1] = f ? f.bd : 2; feux[i * 4 + 2] = f ? f.tr : 0; } }
  // <<< CARREFOUR
  drawList.length = 0;
  const hp1 = (activeVehicleCfg && activeVehicleCfg.paint) ? activeVehicleCfg.paint : [0.54, 0.54, 0.52];
  const hp2 = (activeVehicleCfg && activeVehicleCfg.paint2) ? activeVehicleCfg.paint2 : hp1;
  drawList.push({ s: p.s, d: p.d, heading: a.th + p.yaw, yawRel: p.yaw, roll: p.roll, pitch: -p.pitch, wheel: p.wheel, brake: p.brake, steer: p.steer, v: p.v, hero: 1, paint: hp1, paint2: hp2, stripes: 0, th: a.th, shape: SHAPES[1] });
  // >>> CRASH
  crash.decorateHero(drawList[0], a);
  // <<< CRASH
  /* >>> CASSE hauteur, tangage et roulis sur le terrain */ casse.decorer(drawList[0]); /* <<< CASSE */
  const autres = frame ? replayActors(frame) : [];
  if (frame) feux.set(frame.feux);
  else {
  // DÉTAIL : un tirage par voiture (tir), pour que deux berlines de la même couleur n'aient ni la même plaque ni la même sellerie
  for (const c of world.traffic) if (c.s > p.s - 75 && c.s < p.s + 1480) autres.push({ s: c.s, d: c.d, dir: c.dir, yaw: c.yaw || 0, wheel: c.wheel, v: c.cur, paint: c.paint, shape: c.shape, tir: c._tir || (c._tir = (++tirSuite * 0.6180339) % 1 + 0.001) });
  for (const c of world.parkedNear(parked)) autres.push({ s: c.s, d: c.d, dir: -1, wheel: 0, v: 0, paint: c.paint, shape: c.shape, parked: 1 });      // garées : pas de tirage, pour qu'elles ne changent pas de plaque en devenant des épaves
  // >>> CARREFOUR voitures qui traversent
  for (const c of world.cross) {
    if (c.body) autres.push({ s: c.body.s, d: c.body.d, dir: 1, wheel: c.body.wheel, v: 0, paint: c.paint, shape: c.shape, body: c.body, tir: c._tir || (c._tir = (++tirSuite * 0.6180339) % 1 + 0.001) });
    else if (c.s > p.s - 75 && c.s < p.s + 1480) autres.push({ s: c.s, d: c.d, dir: 1, yaw: c.yaw, wheel: c.wheel, v: c.cur, paint: c.paint, shape: c.shape, tir: c._tir || (c._tir = (++tirSuite * 0.6180339) % 1 + 0.001) });
  }
  // <<< CARREFOUR
  // >>> CRASH épaves : leur orientation, et les voitures garées qui ont été déplacées
  crash.collect(autres);
  // <<< CRASH
  const scoreCar = (c) => {
    const ds = c.s - (p.s + 22), dd = c.d - p.d;
    let dist = Math.hypot(ds, dd * 1.4);
    if (c.body) dist *= 0.35;
    else if (c.parked) dist += 18;
    return dist;
  };
  autres.sort((x, y) => scoreCar(x) - scoreCar(y));
  }
  nCarBox = 0; nCarBoxAll = 0;
  const ox = world.origin.x, oz = world.origin.z;
  for (let i = 0; i < autres.length; i++) {
    const c = autres[i];
    const b = world.road.at(c.s, tA);
    const cx = Math.cos(b.th), sn = Math.sin(b.th), col = CAR_PAINTS[c.paint];
    const boite = (arr, n, ds, y, sx, sy, sz, style, r, g, bl) => {
      const k = n * 16, s2 = c.s + ds, b2 = ds ? world.road.at(s2, tB) : b;
      arr[k] = b2.x + Math.cos(b2.th) * c.d - ox; arr[k + 1] = y; arr[k + 2] = b2.z - Math.sin(b2.th) * c.d - oz; arr[k + 3] = b.th + (c.yaw || 0);
      arr[k + 4] = sx; arr[k + 5] = sy; arr[k + 6] = sz; arr[k + 7] = style;
      arr[k + 8] = r; arr[k + 9] = g; arr[k + 10] = bl; arr[k + 11] = 0.5;
      arr[k + 12] = s2; arr[k + 13] = c.d; arr[k + 14] = 0; arr[k + 15] = 0;
    };
    if (i < NSDF) {
      drawList.push({ s: c.s, d: c.d, heading: b.th + (c.dir < 0 ? Math.PI : 0) + (c.yaw || 0), yawRel: c.yaw || 0, roll: 0, pitch: 0, wheel: c.wheel, brake: 0, steer: 0, v: c.v, hero: 0, paint: CAR_PAINTS[c.paint], paint2: CAR_PAINTS[c.paint], stripes: 0, th: b.th, shape: [SHAPES[c.shape][0], SHAPES[c.shape][1], c.tir || 0] });
      // >>> CRASH
      crash.decorate(drawList[drawList.length - 1], c, b);
      // <<< CRASH
    } else if (nCarBox < MAXCARBOX - 3) {
      boite(carBoxes, nCarBox++, 0, 0, 4.3, 0.24, 1.78, 6, 0.012, 0.012, 0.012);
      boite(carBoxes, nCarBox++, 0, 0.20, 4.6, 0.64, 1.84, 6, col[0], col[1], col[2]);
      boite(carBoxes, nCarBox++, CAB_OFF[c.shape] * c.dir, 0.84, CAB_LEN[c.shape], CAB_H[c.shape], 1.54, 11, col[0], col[1], col[2]);
    }
    if (Math.abs(c.s - p.s) < 420 && nCarBoxAll < MAXCARBOX - 3) {
      boite(carBoxesAll, nCarBoxAll++, 0, 0, 4.3, 0.24, 1.78, 6, 0.012, 0.012, 0.012);
      boite(carBoxesAll, nCarBoxAll++, 0, 0.20, 4.6, 0.64, 1.84, 6, col[0], col[1], col[2]);
      boite(carBoxesAll, nCarBoxAll++, CAB_OFF[c.shape] * c.dir, 0.84, CAB_LEN[c.shape], CAB_H[c.shape], 1.54, 11, col[0], col[1], col[2]);
    }
  }
  for (let i = 0; i < 8; i++) {
    const c = drawList[i];
    carsA[i * 4] = c ? c.s : 1e9; carsA[i * 4 + 1] = c ? c.d : 0; carsA[i * 4 + 2] = 2.30; carsA[i * 4 + 3] = 0.92;
    carsB[i * 4] = 1.24; carsB[i * 4 + 1] = c ? c.yawRel : 0; carsB[i * 4 + 2] = 0.20; carsB[i * 4 + 3] = 0;
  }
  return autres;
}

function fsPass(pr, target, w, h) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
  gl.viewport(0, 0, w, h);
  pr.use();
  pr.set('uLdr', LDR ? 1 : 0);
  return pr;
}
const tex = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };

function render(frame = null) {
  const S = T.scene, p = world.p;
  const ox = world.origin.x, oz = world.origin.z;
  const actors = gatherCars(frame);
  tex(0, noiseTex); tex(1, palmTex);
  if (nCarBox > 0) putSub(inst.carbox.ib, carBoxes, nCarBox * 16);
  if (nCarBoxAll > 0) putSub(inst.carboxAll.ib, carBoxesAll, nCarBoxAll * 16);
  // >>> MAILLAGE la voiture vue du soleil, pour ses ombres propres
  if (heroMesh.ready && OMBRE_PROPRE) {
    const c = drawList[0];
    // en plein tonneau, la voiture a une vraie orientation 3D : c'est elle qui donne le sens du soleil dans son repère
    const rot = c.dynPos && c.body ? crash.pose(c.body, poseHero).rot : carMatrix(c.heading, c.roll, c.pitch, carRot);
    heroMesh.renderShadow(c, world.sun, rot, (pr) => crash.carUniforms(pr, c), crash.on && crash.pb ? crash.pb.dm : null);
  }
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, heroMesh.shTex);
  // <<< MAILLAGE
  const h0 = world.road.at(p.s, tA);
  renderEnv(h0.x + Math.cos(h0.th) * p.d - ox, h0.z - Math.sin(h0.th) * p.d - oz);

  // >>> PIETONS
  pietons.update(world, time, cam.pos);
  if (!frame && tape.armed) {
    try {
      tape.capture({world, crash, casse, cam, time, cars: actors, feux, cfg: activeVehicleCfg,
        hud: replayHud(), envTick: Math.max(0, ENV.tick - 1), glb: heroGLB, final: replayFinal});
      if (replayFinal && tape.saved) window.__wxPrepareReplay?.(tape.saved);
    } catch (e) {
      console.warn('[Replay] capture', e);
      tape.reset();
      window.__wxResetReplayShare?.();
    }
    replayFinal = false;
  }
  // <<< PIETONS
  VIEW.vp = vp; VIEW.pos = cam.pos; VIEW.r = cam.r; VIEW.u = cam.u; VIEW.f = cam.f; VIEW.tanX = cam.tanX; VIEW.tanY = cam.tanY; VIEW.sunDisk = 1;
  gl.bindFramebuffer(gl.FRAMEBUFFER, S.fb);
  gl.viewport(0, 0, S.w, S.h);
  gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // voitures, tracées au rayon
  gl.enable(gl.CULL_FACE); gl.cullFace(CULL);
  setCommon(P.car);
  gl.bindVertexArray(carVao);
  P.car.set('uEnv', 2); P.car.set('uEnvOn', ENV.on ? 1 : 0);
  P.car.set('uBoxC', 0, 0.88, 0); P.car.set('uBoxH', 1.09, 0.90, 2.50);
  heros = null;
  for (const c of drawList) {
    // >>> MAILLAGE
    if (c.hero && heroMesh.ready) { heros = c; continue; }
    // <<< MAILLAGE
    const b = world.road.at(c.s, tA);
    P.car.set('uCarPos', b.x + Math.cos(b.th) * c.d - ox, 0, b.z - Math.sin(b.th) * c.d - oz);
    P.car.set('uCarRot', carMatrix(c.heading, c.roll, c.pitch, carRot));
    /* >>> CASSE */ if (c.y) P.car.set('uCarPos', b.x + Math.cos(b.th) * c.d - ox, c.y, b.z - Math.sin(b.th) * c.d - oz); /* <<< CASSE */
    P.car.set('uCarRoad', c.s, c.d, c.th, c.wheel % (Math.PI * 2));
    P.car.set('uCarState', c.brake, c.steer, c.v, c.hero);
    P.car.set('uPaint', c.paint); P.car.set('uPaint2', c.paint2); P.car.set('uStripes', c.stripes); P.car.set('uShape', c.shape);
    // >>> CRASH position des épaves et dégâts
    crash.carUniforms(P.car, c);
    // <<< CRASH
    gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
  }
  gl.disable(gl.CULL_FACE);
  // >>> MAILLAGE
  if (heros) drawHeroMesh(heros, 0);
  // <<< MAILLAGE

  drawWorld(true);
  /* >>> CASSE morceaux, palmiers couchés, éclats */ casse.dessinerOpaque(setCommon, P.palm); /* <<< CASSE */
  // ombres portées des passants
  gl.depthMask(false);
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
  setCommon(P.card);
  gl.bindVertexArray(inst.card.va);
  gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, 4, world.nCards);
  // >>> MAILLAGE vitres de la voiture, par-dessus le décor
  if (heros) drawHeroMesh(heros, 1);
  // <<< MAILLAGE
  gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
  /* >>> CASSE ornières, gerbes de sable et d'eau, étincelles */ casse.dessinerFx(setCommon); /* <<< CASSE */
  // >>> CRASH étincelles, verre, débris, fumée, traces de pneus
  crash.draw(setCommon);
  // <<< CRASH

  // halo lumineux
  gl.bindVertexArray(emptyVao);
  let src = S;
  for (let i = 0; i < NB; i++) {
    const d = T.down[i];
    fsPass(P.down, d, d.w, d.h).set('uTex', 0).set('uTexel', 0.5 / src.w, 0.5 / src.h).set('uFirst', i === 0 ? 1 : 0);
    tex(0, src.tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    src = d;
  }
  let low = T.down[NB - 1];
  for (let i = NB - 2; i >= 0; i--) {
    const u = T.up[i];
    fsPass(P.up, u, u.w, u.h).set('uTex', 0).set('uTex2', 1).set('uTexel', 1 / low.w, 1 / low.h).set('uSpread', RENDER_DEFAULTS.spread);
    tex(0, low.tex); tex(1, T.down[i].tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    low = u;
  }
  // composition et étalonnage
  const a = world.road.at(p.s + 420, tA);
  const vpt = project(a.x + Math.cos(a.th) * p.d - ox, 1.0, a.z - Math.sin(a.th) * p.d - oz);
  const sun = project(cam.pos[0] + world.sun[0] * 1000, cam.pos[1] + world.sun[1] * 1000, cam.pos[2] + world.sun[2] * 1000);
  const aspect = canvas.width / canvas.height;
  const pr = fsPass(P.comp, T.ldr, T.ldr.w, T.ldr.h);
  pr.set('uScene', 0).set('uBloom', 1).set('uVP', vpt[2] > 0 ? vpt[0] : 0.5, vpt[2] > 0 ? vpt[1] : 0.6);
  const blur = speedBlur(p.v, world.vmax, num('blur', RENDER_DEFAULTS.blur));
  pr.set('uSunUv', sun[0], sun[1], sun[2] > 0 ? 1 : 0);
  pr.set('uAspect', aspect).set('uBloomK', P_BLOOM).set('uTime', time).set('uRays', num('rays', RENDER_DEFAULTS.rays));
  // >>> CRASH fondu de remise sur la route, flou réduit pendant le ralenti
  pr.set('uExposure', P_EXPOSURE * crash.expo).set('uBlur', blur * crash.blurK);
  // <<< CRASH
  // >>> MENU 首页动态模糊滤镜
  const mb = menu && !frame ? menu.getBlurUniforms(cam, world, crash) : { blur: 0, dx: 0, dy: 0 };
  pr.set('uMenuBlur', mb.blur).set('uMenuDir', mb.dx, mb.dy);
  // <<< MENU
  // >>> PROFONDEUR de champ pendant les plans de crash : la mise au point suit le sujet de la caméra. Ouverture d'un objectif de cinéma
  // (capteur de 24 mm, f/1,8) : les plans serrés en longue focale ont peu de profondeur, les plans larges restent nets.
  { const cc = crash.cam, on = cc.on && !!S.depthTex && Q.get('dof') !== '0';
    const zf = on ? Math.max(1.5, Math.hypot(cc.ps - cc.fs, cc.pd - cc.fd, cc.py - cc.fy)) : 10;
    pr.set('uDepth', 2).set('uDof', zf, on ? num('dof', 1) * 0.024 / (4 * 1.8 * cam.tanY * cam.tanY) : 0, 0.017);
    if (S.depthTex) tex(2, S.depthTex); }
  // <<< PROFONDEUR
  tex(0, S.tex); tex(1, low.tex);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const fp = fsPass(P.final, null, canvas.width, canvas.height);
  fp.set('uTex', 0).set('uTexel', 1 / T.ldr.w, 1 / T.ldr.h).set('uTime', time).set('uAspect', aspect);
  tex(0, T.ldr.tex);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
  if (window.__wxDiag) {
    const D = window.__wxDiag;
    D.nBoxes = world.nBoxes;
    D.nPalms = world.nPalms;
    D.nPeople = world.nPeople;
    D.drawCars = drawList.length;
    D.nCarBox = nCarBox;
    D._f = (D._f || 0) + 1;
    if (D._f % 30 === 1) D.glErr = gl.getError();
  }
  if (window.__onAfterFinalRender) window.__onAfterFinalRender(gl, canvas);
  if (settlement && settlement.shouldCaptureSnapshot()) settlement.captureCanvasSnapshot(canvas);
}

// The recorder samples the completed frame, including the sorted proxy vehicles.
// Only swap render bindings during this synchronous pass. Gameplay retains its own world.
let viewing = null, replayFinal = false, replayMuted = false, replayMesh = false;
let replayVoice = null;
const replaySounds = new Set();
const markHud = () => window.__wxHudMarkDirty?.();
function replayHud() {
  const h = window.__wxHudState || {}, a = coach.activeEntry;
  const popup = score.pop?.[score.pop.length - 1];
  return {
    hp: playerHp.snapshot(), bp: Math.round(coach.bp || 0), voice: a?.id || null,
      pose: h.subOn && a && h.poseEntry === a ? h.coachPose : -1,
    hint: h.hintOn ? h.hint : '', text: h.subOn ? h.subText : '', total: Math.round(score.vu || score.total || 0),
    combo: score.serie ? [score.serie.pts, score.mult] : null,
    popup: popup ? [popup.titre, popup.detail] : null,
    radio: h.radioOn ? [h.radioStation,h.radioTitle] : null
  };
}
function stopReplayAudio() {
  for (const s of replaySounds) { try { s.stop(); } catch {} }
  replaySounds.clear();
  if (replayVoice != null) window.__wxStopVoice?.(true);
  replayVoice = null;
}
function playReplayAudio(f) {
  const ctx = sound.ctx;
  if (!viewing || viewing.silent || document.hidden) return;
  if (ctx && ctx.state !== 'suspended') for (const [name, gain, rate, pan, bus, delay] of f.audio) {
    if (!Object.prototype.hasOwnProperty.call(sound.buf, name) || !sound.buf[name] || replaySounds.size >= 32) continue;
    try {
      const src = ctx.createBufferSource(), volume = ctx.createGain();
      src.buffer = sound.buf[name];
      src.playbackRate.value = Math.min(3, Math.max(.1, rate * (bus === 'monde' ? .42 + .58 * f.ts : 1)));
      volume.gain.value = Math.min(.55, Math.max(0, gain * .42));
      src.connect(volume);
      if (pan && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1,Math.min(1,pan));
        volume.connect(p); p.connect(ctx.destination);
      } else volume.connect(ctx.destination);
      src.onended = () => replaySounds.delete(src);
      src.start(ctx.currentTime + Math.max(0, Math.min(2,delay)));
      replaySounds.add(src);
    } catch {}
  }
  const id = f.hud.voice;
  if (id !== replayVoice) {
    if (replayVoice != null) window.__wxStopVoice?.(true);
    replayVoice = id;
    const item = coach.byId.get(id);
    if (item && window.__wxPlayVoice) window.__wxPlayVoice(item.path, { duration: item.duration });
  }
}
function replayGeometry(cfg, glb, restore = false) {
  const seq = ++heroLoadSeq;
  const data = buildVehicleProceduralMesh(cfg);
  heroMesh.loadProcedural(data);
  heroGLB = false;
  if (data.decalCanvas) heroMesh.uploadDecal(data.decalCanvas);
  if (restore) crash.setPlayerParts(heroMesh.partBoxes);
  if (glb && cfg.useGlb) {
    heroMesh.load('car/santana.glb', data.decalCanvas || createDecalAtlas(cfg.decal),
      cfg.attachments, () => seq === heroLoadSeq).then(() => {
        if (seq !== heroLoadSeq) return;
        heroGLB = true;
        if (restore) crash.setPlayerParts(heroMesh.partBoxes);
      }).catch(() => window.__wxReplayError?.('精细车模未载入，使用基础车模'));
  }
}
function closeReplay() {
  if (!viewing) return;
  viewing = null;
  stopReplayAudio();
  if (replayMesh) replayGeometry(activeVehicleCfg, activeVehicleCfg.useGlb, true);
  replayMesh = false;
  uploadWorld(); casse.majTable(); ENV.tick = 0;
  sound.setMuted(replayMuted);
  keys.clear(); pointers.clear(); last = 0;
  window.__wxReplayClosed?.();
  markHud();
}
function startReplay(clip = tape.clip) {
  if (!clip) return false;
  if (viewing) closeReplay();
  const v = new IncidentViewer(clip, crash, casse);
  v.dirty = true;
  v.silent = sound.muted && !window.__wxSearch;
  viewing = v;
  replayMuted = sound.muted;
  try {
    v.otherBuild = JSON.stringify(v.cfg.attachments) !== JSON.stringify(activeVehicleCfg.attachments) ||
        v.cfg.vehicleId !== activeVehicleCfg.vehicleId;
    keys.clear(); pointers.clear();
    try { sound.start(); sound.setMuted(true); } catch {}
    coach.init().catch(() => {});
    ENV.tick = 0;
    markHud();
    return true;
  } catch(e) { closeReplay(); throw e; }
}
// Reframe the recorded world without moving bodies or rerunning collisions.
// Keep the recorded edits independent of the amount downloaded so far.
function replayCamera(v,f,aspect) {
  let angle=v.angle;
  if(!angle) {
    let cut=0;
    while(cut+1<v.cuts.length && v.cuts[cut+1]<=v.elapsed)cut++;
    angle=[1,3,4,2][Math.floor((v.elapsed-v.cuts[cut])/3.4)%4];
  }
  v.visibleAngle=angle;
  if(angle===1) {
    const tanY=Math.max(f.cam.tanY,f.cam.tanX/aspect);
    return {...f.cam,tanY,tanX:tanY*aspect};
  }
  const [s,d,y]=f.dyn?f.hero.slice(2,5):[f.p.s,f.p.d,f.ground.y+.7];
  const road=world.road.at(s,{}), sn=Math.sin(road.th),cs=Math.cos(road.th);
  const x=road.x+cs*d-world.origin.x,z=road.z-sn*d-world.origin.z;
  const side=v.viewSide??=(d>0?-1:1), height=Math.max(.8,y);
  const [ahead,across,up]=angle===2?[-8,side*1.3,3.1]:
    angle===3?[3.8,side*8.5,3.6]:[-3,side*2,15];
  const pos=[x+sn*ahead+cs*across,height+up,z+cs*ahead-sn*across];
  const dir=v3.norm([x-pos[0],height-pos[1],z-pos[2]]);
  const r=v3.norm([dir[2],0,-dir[0]]),u=v3.cross(dir,r);
  const tanY=Math.max(.58,.45/aspect);
  return {pos,r,u,f:dir,tanX:tanY*aspect,tanY};
}
function showReplay(dt) {
  const v = viewing;
  const refresh = v.advance(v.frame ? dt : 0, playReplayAudio) || v.dirty;
  const f = v.frame;
  if (v.glb !== f.glb && (v.otherBuild || replayMesh || f.glb !== heroGLB)) {
    replayMesh = true;
    replayGeometry(v.cfg, f.glb);
  }
  v.glb = f.glb;
  const live = [world,crash,casse,cam,time,activeVehicleCfg];
  const oldVP = vp.slice();
  try {
    world = v.world; crash = v.crash; casse = v.casse;
    time = f.time; activeVehicleCfg = v.cfg;
    const aspect = canvas.width/canvas.height;
    cam = replayCamera(v,f,aspect);
    const tanY=cam.tanY;
    crash.camRef = cam;
    perspective(proj,2*Math.atan(tanY),aspect,.4,26000);
    viewFromBasis(view,cam.r,cam.u,cam.f,cam.pos);
    mul4(vp,proj,view);
    if (refresh) { uploadWorld(); casse.majTable(); v.dirty = false; }
    if (ENV.tick >= 2) ENV.tick = f.envTick;
    render(f);
  } finally {
    [world,crash,casse,cam,time,activeVehicleCfg] = live;
    vp.set(oldVP);
  }
}
const replay = {
  onSegment(handler) { tape.useCompact();tape.onSegment=handler; },
  refresh: markHud,
  get viewer() { return viewing; },
  get available() { return !!(tape.saved || (tape.live && tape.ring.length>1)); },
  get clip() { return viewing?.clip || tape.clip; },
  play: startReplay, close: closeReplay,
  angle(index) {
    if(!viewing || !Number.isInteger(index) || index<0 || index>4) return;
    viewing.angle=index; viewing.viewSide=null; viewing.dirty=true; ENV.tick=0;markHud();
  },
  toggle() {
    if (!viewing) return;
    if (!viewing.clip.loading && viewing.elapsed >= viewing.duration) this.seek(0);
    viewing.paused = !viewing.paused;
    if (viewing.paused) stopReplayAudio();
    markHud();
  },
  seek(ratio) {
    if (!viewing || !Number.isFinite(ratio)) return;
    try {
      stopReplayAudio();
      viewing.seek(ratio); viewing.dirty = true; ENV.tick = 0; markHud();
    } catch {
      closeReplay();
      window.__wxReplayError?.('回放无法读取，已退出');
    }
  },
  mute() {
    if (!viewing) return;
    viewing.silent = !viewing.silent;
    if (viewing.silent) stopReplayAudio();
    else { sound.start(); sound.ctx?.resume?.(); }
    markHud();
  },
  encode: encodeIncident, decode: decodeIncident
};

// --- boucle ---
function tick(dt) {
  resize();
  if (viewing) {
    try { showReplay(dt); }
    catch (e) {
      console.warn('[Replay] invalid frame', e);
      closeReplay();
      window.__wxReplayError?.('回放无法读取，已退出');
    }
    return;
  }
  if (garageShowcase.active) {
    garageShowcase.render(dt, canvas, heroMesh, activeVehicleCfg, noiseTex, emptyVao);
    window.__onAfterFinalRender?.(gl, canvas);
    return;
  }
  // >>> SETTLEMENT 结算界面期间停止局内自动重开，循环播放慢镜视频（或无录像时保持慢速环绕背景）
  if ((settlement && settlement.isOpen) || (window.__wxHudIsPaused && window.__wxHudIsPaused())) {
    if (settlement && settlement.hasVideoLoop) return;
    time += dt * 0.18;
    if (!crash.cam.on) updateCamera(dt * 0.18);
    render();
    return;
  }
  // <<< SETTLEMENT
  // >>> CRASH ralenti : le temps du jeu ralentit, pas l'horloge
  tape.begin(dt, crash.on && !menu?.isOpen && !garageShowcase.active &&
    (!window.__wxHudCanEndRound || window.__wxHudCanEndRound()));
  const dtReel = dt; dt = crash.scaleDt(dt);
  // <<< CRASH
  if (menu) {
    if (menu.isOpen) menu.update(dtReel, dt);
    else menu.updateTransition(dtReel);
  }
  readInput(dt);
  let left = dt;
  while (left > 1e-5) { const h = Math.min(left, 1 / 120); world.step(h, input); /* >>> CRASH */ crash.step(h, input); /* <<< CRASH */ /* >>> CASSE */ casse.step(h, input, time); /* <<< CASSE */ left -= h; }
  time += dt;
  // >>> CRASH
  crash.frame(dtReel, dt, cam);
  // >>> POINTS
  if (menu && menu.isOpen) {
    score.remVues = crash.stats.remises || 0;
  } else {
    score.frame(dtReel);
  }
  // <<< POINTS
  // <<< CRASH
  // >>> CASSE effets par image ; ce qui vient de casser quitte les tampons du décor
  casse.frame(dtReel, dt, cam, time);
  { const q = casse.aEnvoyer(); if (q & 1) put(inst.box.ib, world.boxes, world.nBoxes * 16); if (q & 2) put(inst.palm.ib, world.palms, world.nPalms * 8); if (q & 4) put(inst.card.ib, world.cards, world.nCards * 8); }
  // <<< CASSE
  const quoi = world.needsBuild(time);
  if (quoi === 'tout') { world.build(time); uploadWorld('tout'); } else if (quoi) { world.buildPeople(time); uploadWorld('passants'); }
  updateCamera(dt);
  sound.update(dt, world.p, input.gas, input.brake);
  if (menu && menu.isOpen) {
    remisesVues = crash.stats.remises || 0;
  } else {
    coach.update(dtReel, world.p, input);
    if (settlement && !window.__wxSearch) settlement.noteGameplayFrame(dtReel, crash, canvas, sound);
    // >>> SONS répliques liées aux crashs
    if (crash.stats.remises !== remisesVues) { remisesVues = crash.stats.remises; coach.onReset(); }
    // <<< SONS
  }
  if (hintTimer > 0) { hintTimer -= dt; if (hintTimer <= 0) hint.classList.remove('on'); }
  render();
}

// résolution dynamique : on descend si la cadence chute, on retente de monter de temps en temps
const perf = { acc: 0, n: 0, cool: 4, retry: 8, slow: 0 };
function adapt(ms) {
  if (fixedScale > 0 || CAP) return;
  perf.acc += ms; perf.n++;
  if (perf.acc < 1000) return;
  const avg = perf.acc / perf.n;
  perf.acc = 0; perf.n = 0;
  perf.cool -= 1;
  perf.best = Math.min((perf.best || 16.7) * 1.01, avg);
  const target = perf.best < 10.5 ? 8.34 : 16.67;          // écran 120 Hz ou 60 Hz
  if (avg > target * 1.17) perf.slow++; else perf.slow = 0;
  if (perf.slow >= 2 && scaleIdx < SCALES.length - 1) { scaleIdx++; allocTargets(); perf.slow = 0; perf.cool = perf.retry; perf.retry = Math.min(60, perf.retry * 2); }
  else if (avg < target * 1.045 && perf.cool <= 0 && scaleIdx > 0) { scaleIdx--; allocTargets(); perf.cool = 6; }
}

const fpsBox = Q.has('fps') ? document.getElementById('fps') : null;
let last = 0, fAcc = 0, fN = 0, firstFrameLogged = false;
function loop(now) {
  requestAnimationFrame(loop);
  if (document.hidden) { last = now; return; }
  const ms = last ? now - last : 16.7;
  last = now;
  if (!garageShowcase.active) adapt(ms);
  try {
    tick(Math.min(0.05, ms / 1000));
    if (!firstFrameLogged) { firstFrameLogged = true; console.log('[LowSun] first frame:', (performance.now() - T0).toFixed(0) + 'ms'); }
  } catch (e) { fail(String(e.message || e)); throw e; }
  if (fpsBox) { fAcc += ms; fN++; if (fAcc > 500) { fpsBox.textContent = `${(1000 * fN / fAcc).toFixed(0)} 帧/秒 · ${T.scene.w}×${T.scene.h}${LDR ? ' · 8位' : ''}`; fAcc = 0; fN = 0; } }
}

document.addEventListener('visibilitychange', () => {
  if (viewing) {
    if (document.hidden) { viewing.paused = true; stopReplayAudio(); markHud(); }
    last = 0;
    return;
  }
  if (document.hidden) { world.unloadTraffic(); sound.suspend(); }
  else { world.loadTraffic(); sound.resume(); last = 0; }
});
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); });
canvas.addEventListener('webglcontextrestored', () => location.reload());

const driveHint = isTouch
  ? (window.isSecureContext && !tilt.off ? '倾斜手机转向 · 单指按住加速 · 双指按住刹车' : '单指按住加速 · 左右滑动转向 · 双指按住刹车')
  : '方向键 / WASD 驾驶 · 空格 刹车 · R 切换电台 · L 排行榜';
hint.textContent = driveHint;
if (Q.get('hud') !== '0' && !CAP) hint.classList.add('on');
if (fpsBox) fpsBox.style.display = 'block';

resize();
initEnv();

// >>> MENU 场景重置与首页控制
function resetStageState(s0, d0, cruise) {
  closeReplay(); tape.reset(); replayFinal = false;
  window.__wxResetReplayShare?.();
  crash.clearAll();
  crash.ts = 1; crash.slowHold = 0; crash.slowRun = 0; crash.fade = 0; crash.fadePhase = 0;
  for (const m of casse.marques.values()) world.palmTable[m.i] = m.v;
  casse.marques.clear();
  if (casse.majTable) casse.majTable();
  casse.partis.clear();
  casse.trousL.length = 0;
  if (casse.majTrous) casse.majTrous();
  casse.M.n = 0; casse.Gr.n = 0; casse.chus.length = 0; casse.palmes.length = 0; casse.jets.length = 0;
  casse.y = 0; casse.vy = 0; casse.air = false; casse.pitch = 0; casse.pw = 0; casse.roll = 0; casse.rw = 0;
  casse.camY = 0; casse.coince = 0; casse.noye = 0; casse.enlise = 0; casse.dansEau = 0;
  casse.Or.fill(0); casse.nOr = 0; casse.orTete = 0;

  world.pietonsPartis.clear();
  world.ragdolls.length = 0;
  world.traffic.length = 0;
  world.cross.length = 0;

  world.cruise = cruise;
  world.p.s = s0; world.p.d = d0; world.p.v = cruise;
  world.p.yaw = 0; world.p.steer = 0; world.p.brake = 0; world.p.acc = 0; world.p.roll = 0; world.p.pitch = 0;
  if (crash.pb) { crash.pb.s = s0; crash.pb.d = d0; crash.pb.vs = cruise; crash.pb.vd = 0; }

  const a0 = world.road.at(s0, tA);
  cam.heading = a0.th; cam.d = d0; cam.kick = 0; cam.shake = 0;
  world.build(time);
  world.unloadTraffic(); world.loadTraffic();
  world.stepTraffic(0.016);
  world.stepCross(0.016);
  uploadWorld('tout');
}

function openHomeMenu() {
  if (!menu) return;
  if (settlement) { settlement.close(); settlement.resetRoundCapture(); }
  keys.clear(); pointers.clear();
  coach.clearSub();
  score.classement(false);
  const finEl = document.getElementById('fin');
  if (finEl) finEl.classList.remove('on');
  sound.voixOn = false;
  if (!menu.audioOn && sound.ctx) sound.setMuted(true);
  menu.openMenu();
}

function openSettlement() {
  if (!settlement || settlement.isOpen) return;
  keys.clear(); pointers.clear();
  coach.clearSub();
  if (sound.curVoiceSrc) { try { sound.curVoiceSrc.stop(); } catch {} sound.curVoiceSrc = null; }
  savedSoundMuted = sound.muted;
  sound.voixOn = false;
  if (sound.ctx) sound.setMuted(true);
  crash.fadePhase = 0;
  crash.fade = 0;
  const summary = score.finalizeRound({ showLegacyToast: false, runOnFin: false });
  score.remVues = crash.stats.remises || 0;
  remisesVues = crash.stats.remises || 0;
  settlement.open({ summary, stage: menu.selectedStage, canvas });
}

settlement = new SettlementController({
  root: document.getElementById('settlement'),
  onRetry() {
    const stage = menu.selectedStage;
    const mode = menu.selectedMode;
    settlement.close();
    settlement.resetRoundCapture();
    window.__input = null;
    keys.clear(); pointers.clear();
    resetStageState(stage.s0, stage.d0, stage.cruise);
    crash.setMode(mode === 'crash');
    score.total = 0; score.vu = 0; score.serie = null;
    score.partie = { autos: 0, objets: 0, tours: 0, series: 0, max: 0, maxMult: 1, items: {}, itemPts: {} };
    score.remVues = crash.stats.remises || 0;
    remisesVues = crash.stats.remises || 0;
    sound.voixOn = Q.get('voix') !== '0';
    sound.setMuted(savedSoundMuted);
    userActive = false;
    gesture();
    if (Q.get('hud') !== '0') { hint.textContent = driveHint; hint.classList.add('on'); hintTimer = 4.5; }
    canvas.focus();
  },
  onHome() {
    openHomeMenu();
  },
  onLeaderboard() {
    score.classement(true);
  },
});

crash.onRoundEnd = () => {
  if (window.__wxOnRoundEnd) {
    if (window.__wxHudCanEndRound && !window.__wxHudCanEndRound()) return false;
    replayFinal = true;
    keys.clear();
    pointers.clear();
    crash.fadePhase = 0;
    crash.fade = 0;
    const summary = score.finalizeRound({ showLegacyToast: false, runOnFin: false });
    const earnings = garage.depositRoundEarnings(summary.pts);
    summary.total = summary.pts;
    summary.flatBonus = earnings.flatBonus;
    summary.addedCoins = earnings.added;
    summary.coinsAfter = earnings.coins;
    summary.vehicleName = activeVehicleCfg.vehicleName;
    score.remVues = crash.stats.remises || 0;
    remisesVues = crash.stats.remises || 0;
    return !!window.__wxOnRoundEnd(summary);
  }
  if (!startWithMenu || menu?.isOpen || settlement?.isOpen || !crash.on) return false;
  openSettlement();
  return true;
};

const menuBtn = document.getElementById('menubtn');
if (menuBtn) {
  if (!startWithMenu || Q.get('hud') === '0') menuBtn.style.display = 'none';
  menuBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    openHomeMenu();
  });
}

menu = new MenuController({
  root: document.getElementById('home-menu'),
  world,
  crash,
  score,
  resetStageState,
  initialMode: Q.get('mode') === 'normal' ? 'safe' : 'crash',
  onToggleAudio(on) {
    sound.voixOn = false;
    if (on) { sound.start(); sound.setMuted(false); }
    else if (sound.ctx) sound.setMuted(true);
  },
  onStartGame({ stage, mode }) {
    if (settlement) { settlement.close(); settlement.resetRoundCapture(); }
    window.__input = null;
    keys.clear(); pointers.clear();
    resetStageState(stage.s0, stage.d0, stage.cruise);
    crash.setMode(mode === 'crash');
    score.total = 0; score.vu = 0; score.serie = null;
    score.partie = { autos: 0, objets: 0, tours: 0, series: 0, max: 0, maxMult: 1, items: {}, itemPts: {} };
    score.remVues = crash.stats.remises || 0;
    remisesVues = crash.stats.remises || 0;
    sound.voixOn = Q.get('voix') !== '0';
    sound.setMuted(false);
    userActive = false;
    gesture();
    if (Q.get('hud') !== '0') { hint.textContent = driveHint; hint.classList.add('on'); hintTimer = 4.5; }
    canvas.focus();
  },
});
// <<< MENU

if (startWithMenu) {
  sound.voixOn = false;
  menu.openMenu();
} else {
  world.build(0);
  uploadWorld();
  cam.heading = world.road.at(world.p.s, tA).th;
  if (window.__wxSearch) crash.setMode(false);
}
window.__applySceneConfig = (cfg) => { world.applySceneConfig(cfg); world.build(time); uploadWorld('tout'); };
window.game = {
  replay,
  setTrafficPlan(packet) { world.setTrafficPlan(packet); world.build(time); uploadWorld('tout'); },
  unloadTraffic() { world.unloadTraffic(); },
  loadTraffic() { world.loadTraffic(); },
  getTrafficStats() { return world.trafficStats; },
  world,
  cam,
  gl,
  T,
  get time() { return time; },
  input,
  menu,
  settlement,
  garage,
  playerHp,
  resetStageState,
  startGesture: gesture,
  applyHeroBuild,
  getActiveVehicleConfig: () => activeVehicleCfg,
  setGarageShowcase(on, restoreCruise = 21, layout) {
    if (on) {
      garageShowcase.open(layout || {
        screenWidth: canvas.width, screenHeight: canvas.height,
        bottom: canvas.height * .54, deck: canvas.height * .48, header: canvas.height * .17,
      });
      world.p.v = 0;
      world.cruise = 0;
      crash.setMode(false);
      if (!heroMesh.ready || !activeVehicleCfg.useGlb) applyHeroBuild(activeVehicleCfg);
    } else {
      garageShowcase.close();
      if (world.cruise === 0) {
        world.cruise = restoreCruise || 21;
        world.p.v = Math.max(world.p.v, world.cruise * 0.7);
      }
    }
  },
  rotateShowcase(dxPx) {
    garageShowcase.drag(dxPx);
  },
  inspectCoachKit(part, closeUp) {
    if (garageShowcase.active && activeVehicleCfg.vehicleId === 'santana_coach') garageShowcase.inspect(part, closeUp);
  },
  get inspectedCoachKit() { return garageShowcase.active && garageShowcase.detail; },
  spawnGarageUpgradeSparks,
  triggerFuelBlast() {
    if (viewing) return { ok: false, reason: 'replay' };
    if (!crash.on) return { ok: false, reason: 'safe_mode' };
    const res = playerHp.consumeBlast();
    if (!res.ok) return res;
    const blast = crash.triggerFuelBlast(res.radiusM, res.forceMult);
    if (!garage.state.driver.noBuzz && typeof wx !== 'undefined' && typeof wx.vibrateShort === 'function') {
      try { wx.vibrateShort({ type: 'heavy' }); } catch {}
    }
    return { ...res, victims: blast.victims };
  },
  restartRound(stage, mode) {
    const st = stage || (menu && menu.selectedStage) || { s0: 40, d0: 1.95, cruise: 21 };
    const md = mode || 'crash';
    garageShowcase.close();
    window.__input = null;
    keys.clear();
    pointers.clear();
    const cfg = applyHeroBuild(garage.getRuntimeConfig(), { resetHp: true });
    resetStageState(st.s0, st.d0, st.cruise);
    crash.setMode(md === 'crash');
    score.total = 0;
    score.vu = 0;
    score.serie = null;
    score.partie = { autos: 0, objets: 0, tours: 0, series: 0, max: 0, maxMult: 1, items: {}, itemPts: {} };
    score.remVues = crash.stats.remises || 0;
    remisesVues = crash.stats.remises || 0;
    sound.voixOn = Q.get('voix') !== '0';
    sound.setMuted(!!garage.state.driver.mute);
    userActive = false;
    gesture();
    return cfg;
  }
};
// >>> CRASH
window.game.crash = crash;
window.game.score = score;
window.game.sound = sound;
window.game.pietons = pietons;
// <<< CRASH
window.game.casse = casse;       // CASSE
window.game.coach = coach;
if (CAP) {
  for (const pr of Object.values(P)) pr.finish();
  window.__frame = (ms) => { tick(ms / 1000); };
  window.__shot = (q = 0.92) => canvas.toDataURL('image/jpeg', q);
  window.__ready = true;
} else {
  const coreProgs = Object.values(P);
  const waitReady = () => {
    try {
      const ready = coreProgs.filter(pr => pr.ready()).length;
      window.__wxBootProgress?.(gl, canvas, ready === coreProgs.length ? null : ready / coreProgs.length);
      if (ready === coreProgs.length) {
        console.log('[LowSun] shaders ready:', (performance.now() - T0).toFixed(0) + 'ms');
        hint.textContent = driveHint;
        requestAnimationFrame(loop);
        return;
      }
    } catch (e) { fail(String(e.message || e)); throw e; }
    if (Q.get('hud') !== '0') { hint.textContent = '正在加载场景…'; hint.classList.add('on'); }
    requestAnimationFrame(waitReady);
  };
  requestAnimationFrame(waitReady);
}
