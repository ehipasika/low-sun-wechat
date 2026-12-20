import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// Parse CLI arguments
function parseArgs(argv) {
  const args = { label: 'run', out: '', md: '', compare: '', rounds: 30, mode: 'all' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--label' && argv[i + 1]) args.label = argv[++i];
    else if (a === '--out' && argv[i + 1]) args.out = argv[++i];
    else if (a === '--md' && argv[i + 1]) args.md = argv[++i];
    else if (a === '--compare' && argv[i + 1]) args.compare = argv[++i];
    else if (a === '--rounds' && argv[i + 1]) args.rounds = Math.max(7, parseInt(argv[++i], 10) || 30);
    else if (a === '--mode' && argv[i + 1]) args.mode = argv[++i];
  }
  return args;
}

// Deterministic PRNG for reproducible Before-vs-After audits
function createSeededRng(seed = 20261211) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Virtual clock + timer queue
class VirtualEnv {
  constructor() {
    this.nowMs = 0;
    this.nextTimerId = 1;
    this.timers = new Map();
    this.activeAudio = null;
  }
  setTimeout(fn, ms = 0) {
    const id = this.nextTimerId++;
    this.timers.set(id, { id, at: this.nowMs + Math.max(0, Number(ms) || 0), fn });
    return id;
  }
  clearTimeout(id) {
    this.timers.delete(id);
  }
  flushTimers() {
    while (true) {
      let earliest = null;
      for (const t of this.timers.values()) {
        if (t.at <= this.nowMs + 1e-6 && (!earliest || t.at < earliest.at || (t.at === earliest.at && t.id < earliest.id))) {
          earliest = t;
        }
      }
      if (!earliest) break;
      this.timers.delete(earliest.id);
      earliest.fn();
    }
  }
  advance(dtSec) {
    this.nowMs += dtSec * 1000;
    this.flushTimers();
    if (this.activeAudio && this.nowMs >= this.activeAudio.endMs) {
      const done = this.activeAudio;
      this.activeAudio = null;
      if (done.onEnded) done.onEnded(false);
    }
  }
  async settleMicrotasks() {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  }
}

const args = parseArgs(process.argv.slice(2));
Math.random = createSeededRng(20261211);

const venv = new VirtualEnv();
globalThis.setTimeout = (fn, ms) => venv.setTimeout(fn, ms);
globalThis.clearTimeout = (id) => venv.clearTimeout(id);

const { CoachDirector } = await import('../src/coach.js');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'Coach_Sound/voice_lines/manifest.json'), 'utf8'));

// Simulated Sound, World, Score, Crash, Casse faithfully matching real src/*.js timing & physics limits
class SimSound {
  constructor() {
    this.pret = true;
    this.voixOn = true;
    this.steam = 0;
    this.grind = 0;
    this.voixFin = 0;
    this.coach = null;
    this.curOnEnded = null;
    this.ctx = {
      state: 'running',
      get currentTime() { return venv.nowMs / 1000; },
    };
  }
  playVoiceBuffer(buf, { interrupt = false, onEnded = null } = {}) {
    const t = venv.nowMs / 1000;
    if (venv.activeAudio) {
      if (!interrupt && t < this.voixFin) return null;
      const old = venv.activeAudio;
      venv.activeAudio = null;
      if (old.onEnded) old.onEnded(true);
    }
    const dur = Number(buf && buf.duration) || 6.0;
    this.voixFin = t + dur;
    venv.activeAudio = {
      startMs: venv.nowMs,
      endMs: venv.nowMs + dur * 1000,
      onEnded,
    };
    return { startTime: t, duration: dur };
  }
}

class SimWorld {
  constructor() {
    this.p = { s: 40, d: 1.95, v: 21, yaw: 0, steer: 0, brake: 0, acc: 0 };
    this.traffic = [];
    this.pietons = [];
    this.tFeu = 0;
  }
  feu(j) {
    const x = ((this.tFeu + j * 7.3) % 26 + 26) % 26;
    return { bd: x < 12 ? 2 : x < 14.2 ? 1 : 0, tr: 0 };
  }
}

class SimScore {
  constructor() {
    this.nSeries = 0;
    this.serie = null;
  }
  openSeries(carsCount = 1) {
    if (!this.serie) this.nSeries++;
    const set = new Set();
    for (let i = 0; i < carsCount; i++) set.add(i + 1);
    this.serie = { autos: set };
  }
  reset() {
    this.serie = null;
  }
}

class SimCrash {
  constructor() {
    this.ts = 1;
    this.slowHold = 0;
    this.slowTarget = 0.2;
    this.slowRun = 0;
    this.playerDyn = false;
    this.tReal = 0;
    this.tWaterSlow = -9;
    this.slowWasActive = false;
    this.stopT = 0;
    this.tDyn = 0;
    this.fadePhase = 0;
    this.stats = { remises: 0, tonneaux: 0, pieces: 0, explosions: 0 };
    this.cam = { type: 'cote', on: false };
    this.onCrashDetail = null;
    this.isVoiceHolding = null;
  }
  scaleDt(dt) {
    this.tReal += dt;
    const holdVoice = !!(this.isVoiceHolding && this.isVoiceHolding());
    if (holdVoice) {
      this.slowHold = Math.max(this.slowHold, 0.35);
      this.slowTarget = Math.min(this.slowTarget, 0.22);
    }
    if (this.slowHold > 0 && (holdVoice || this.slowRun < 7.5)) {
      this.ts += (this.slowTarget - this.ts) * (1 - Math.exp(-dt / 0.085));
      this.slowHold -= dt;
      this.slowRun += dt;
    } else {
      this.slowHold = 0;
      this.ts += (1 - this.ts) * (1 - Math.exp(-dt / 0.45));
      this.slowRun = Math.max(0, this.slowRun - dt * 0.7);
      if (this.ts > 0.985) { this.ts = 1; this.slowRun = 0; }
    }
    const inSlow = this.ts < 0.65;
    if (inSlow && !this.slowWasActive && this.onCrashDetail) {
      this.onCrashDetail('slow_enter', { ts: this.ts, camType: this.cam.type });
    }
    this.slowWasActive = inSlow;
    return dt * this.ts;
  }
  triggerWaterSlow() {
    if (this.tReal - this.tWaterSlow < 4.0) return;
    this.tWaterSlow = this.tReal;
    this.slowTarget = 0.20;
    this.slowHold = Math.max(this.slowHold, 2.6);
    this.cam.on = true;
    this.cam.type = 'roue';
  }
  stepCrashFrame(dtReal, dtSim) {
    const holdVoice = !!(this.isVoiceHolding && this.isVoiceHolding());
    if (this.playerDyn) {
      this.tDyn += dtSim;
      if (this.tDyn > 1.0) this.stopT += dtReal;
      if ((this.stopT > 5.2 && this.slowHold <= 0 && !holdVoice) || (!holdVoice && this.tDyn > 11)) {
        this.fadePhase = 1;
      }
    }
    if (this.fadePhase === 1) {
      this.replace();
      this.fadePhase = 0;
    }
  }
  replace() {
    this.playerDyn = false;
    this.stats.remises++;
    this.stopT = 0;
    this.tDyn = 0;
    this.slowHold = 0;
    this.cam.on = false;
  }
}

const sound = new SimSound();
const world = new SimWorld();
const score = new SimScore();
const crash = new SimCrash();
const casse = { onDetail: null, noye: 0 };

const coach = new CoachDirector({ sound, world, crash, casse, score });
sound.coach = coach;
if (typeof coach.isReplayVoiceHolding === 'function') {
  crash.isVoiceHolding = () => coach.isReplayVoiceHolding();
}
coach.loadManifestData(manifest);
coach.loaded = true;
coach.loadBuffer = async (item) => ({ duration: Number(item.duration) || 6.5 });

let remisesVues = 0;
let spuriousSlowFromPedOrStall = 0;

async function stepSim(dtReal, input) {
  const dtSim = crash.scaleDt(dtReal);
  world.tFeu += dtReal;
  crash.stepCrashFrame(dtReal, dtSim);
  coach.update(dtReal, world.p, input);
  if (crash.stats.remises !== remisesVues) {
    remisesVues = crash.stats.remises;
    score.reset();
    coach.onReset();
  }
  venv.advance(dtReal);
  await venv.settleMicrotasks();
}

const drivingProfiles = [
  // 0: Overspeed + junction rushing (red light)
  (t, worldObj) => {
    worldObj.p.v = 36 + (t % 8);
    worldObj.p.d = 1.95;
    worldObj.p.yaw = 0.02;
    worldObj.p.s = 960 - 15 + ((t * 10) % 80); // near junction
    worldObj.tFeu = 18; // bd = 0 (red)
    return { gas: 1, brake: 0, steer: 0 };
  },
  // 1: Weaving + realistic yaw (world.js realistic yaw <= 0.25) + river steering
  (t, worldObj) => {
    const phase = Math.floor(t / 0.55) % 2 === 0 ? 1 : -1;
    worldObj.p.v = 24;
    worldObj.p.yaw = phase * 0.21;
    worldObj.p.d = t > 12 ? 6.2 : 3.2 + phase * 1.1;
    worldObj.p.s += worldObj.p.v * 0.1;
    return { gas: 1, brake: 0, steer: t > 12 ? 0.75 : phase * 0.9 };
  },
  // 2: Wrong-way + center-line straddle + lane shifts + near-miss shapes
  (t, worldObj) => {
    worldObj.p.v = 28;
    worldObj.p.yaw = 0.05;
    worldObj.p.d = t < 5 ? -2.1 : t < 11 ? 0.45 : (t % 3 < 1.5 ? 1.95 : 5.45);
    worldObj.p.s += worldObj.p.v * 0.1;
    return { gas: 1, brake: 0, steer: t >= 11 ? (Math.floor(t) % 2 === 0 ? 0.7 : -0.7) : 0 };
  },
  // 3: Braking at speed + gas/brake toggles + crawl/launch + backfire
  (t, worldObj) => {
    worldObj.p.s += 1.5;
    if (t < 3) {
      worldObj.p.v = 29;
      return { gas: 0, brake: 1, steer: 0 };
    } else if (t < 7) {
      worldObj.p.v = 18;
      return Math.floor(t / 0.45) % 2 === 0 ? { gas: 1, brake: 0, steer: 0 } : { gas: 0, brake: 1, steer: 0 };
    } else if (t < 12) {
      // Realistic slow speed after braking / coasting
      worldObj.p.v = 6.5;
      return { gas: 0, brake: 0.4, steer: 0 };
    }
    worldObj.p.v = 27;
    return { gas: 0, brake: 0, steer: 0 };
  },
  // 4: Sidewalk + pedestrians + street food stall (must NOT trigger slow-mo)
  (t, worldObj) => {
    worldObj.p.v = 21;
    worldObj.p.yaw = 0.08;
    worldObj.p.d = t < 8 ? 7.9 : 6.9;
    worldObj.p.s += worldObj.p.v * 0.1;
    worldObj.pietons = [{ sn: worldObj.p.s + 6, s: worldObj.p.s + 6, d: worldObj.p.d + 0.5 }];
    return { gas: 1, brake: 0, steer: 0.2 };
  },
  // 5: Tailgating / near miss luxury + klaxon + chaotic high-BP
  (t, worldObj) => {
    worldObj.p.v = t < 5 ? 4.5 : 32;
    worldObj.p.d = 1.95;
    worldObj.p.yaw = 0.17;
    worldObj.p.s += worldObj.p.v * 0.1;
    worldObj.traffic = [
      { s: worldObj.p.s + 11, d: 1.95, cur: 19, dir: 1, shape: 3 },
      { s: worldObj.p.s + 24, d: 5.45, cur: 17, dir: 1, shape: 1 },
    ];
    return { gas: 1, brake: 0, steer: Math.sin(t * 4) * 0.6 };
  },
];

// Schedule of all 7 replay scenarios across rounds
const replayScenarioCycle = [
  'water',      // 冲破石栏跌落珠江
  'breakup',    // 翻滚/解体/爆炸
  'ped_bike',   // 撞飞路人/单车/道具
  'stall',      // 铲入大排档/商铺
  'landmark',   // 撞毁沿江路地标
  'car_minor',  // 撞烂90年代特色车 (with realistic minor mirror detach)
  'closeup',    // 车内特写/灵魂出窍
];

const roadReplayCycle = ['breakup', 'car_minor', 'closeup'];

const DT = 0.1;

for (let roundIdx = 0; roundIdx < args.rounds; roundIdx++) {
  world.p.s = 200 + roundIdx * 960;
  world.p.d = 1.95;
  world.p.v = 25;
  world.p.yaw = 0;
  world.pietons = [];
  world.traffic = [];
  sound.steam = 0;
  sound.grind = 0;

  if (args.mode === 'road') {
    // 贴近真实网页端 37 局实况：沿沥青路面巡航/变道闪避（21~28 m/s，微调 yaw ~ 0.06..0.12），频繁擦车、回火、刹车、路口违章
    const drvDuration = 18.0;
    for (let elapsed = 0; elapsed < drvDuration; elapsed += DT) {
      const phase = Math.floor(elapsed / 2.2) % 2 === 0 ? 1 : -1;
      const weaving = (elapsed % 6.0) < 2.2;
      const braking = (roundIdx % 2 === 0) ? (elapsed > 3.0 && elapsed < 5.0) : (elapsed > 12.5 && elapsed < 14.5);
      const cruising = elapsed < 4.5 && roundIdx % 2 === 0;
      world.p.v = braking ? 11.5 : cruising ? 23.0 : (25.5 + (elapsed % 3));
      world.p.d = weaving ? (1.95 + phase * 1.45) : (elapsed > 8 && elapsed < 11 ? 0.35 : 3.2);
      world.p.yaw = weaving ? phase * 0.095 : 0.015;
      world.p.s += world.p.v * DT;
      if (elapsed > 15.0) { world.p.s = 960 - 20; world.tFeu = 18; }
      world.traffic = [
        { s: world.p.s + 12, d: world.p.d, cur: 18, dir: 1, shape: roundIdx % 4 },
      ];
      const inp = {
        gas: braking ? 0 : (cruising ? 0 : 1),
        brake: braking ? 1 : 0,
        steer: weaving ? phase * 0.45 : 0,
      };
      if (Math.abs(elapsed - 3.5) < 0.05) coach.onNearMiss(roundIdx % 4, 1);
      if (Math.abs(elapsed - 7.5) < 0.05) coach.onNearMiss((roundIdx + 1) % 4, -1);
      if (Math.abs(elapsed - 11.5) < 0.05) coach.onBackfire();
      if (Math.abs(elapsed - 14.8) < 0.05) coach.onKlaxon();
      await stepSim(DT, inp);
    }
  } else {
    const profIdx = roundIdx % drivingProfiles.length;
    const profile = drivingProfiles[profIdx];
    const drvDuration = 19.0;

    for (let elapsed = 0; elapsed < drvDuration; elapsed += DT) {
      const inp = profile(elapsed, world);
      // Inject discrete driving events matching gameplay
      if (profIdx === 2 && Math.abs(elapsed - 6.0) < 0.05) coach.onNearMiss(0, 1);
      if (profIdx === 2 && Math.abs(elapsed - 12.5) < 0.05) coach.onNearMiss(2, -1);
      if (profIdx === 3 && Math.abs(elapsed - 13.0) < 0.05) coach.onBackfire();
      if (profIdx === 4 && Math.abs(elapsed - 5.0) < 0.05) {
        casse.onDetail('pedestrian', { v: 21 });
        if (crash.ts < 0.85) spuriousSlowFromPedOrStall++;
      }
      if (profIdx === 4 && Math.abs(elapsed - 10.0) < 0.05) {
        casse.onDetail('prop', { type: 'table' });
        if (crash.ts < 0.85) spuriousSlowFromPedOrStall++;
      }
      if (profIdx === 5 && Math.abs(elapsed - 2.0) < 0.05) coach.onKlaxon();
      if (profIdx === 5 && Math.abs(elapsed - 8.5) < 0.05) coach.onNearMiss(3, 1);
      if (profIdx === 5 && Math.abs(elapsed - 14.0) < 0.05) coach.onNearMiss(1, 1);

      await stepSim(DT, inp);
    }
  }

  // Trigger crash / water plunge replay scenario
  const scType = args.mode === 'road'
    ? roadReplayCycle[roundIdx % roadReplayCycle.length]
    : replayScenarioCycle[roundIdx % replayScenarioCycle.length];
  if (scType === 'water') {
    // Realistic muret jump + plouf 0.7s later
    crash.triggerWaterSlow();
    casse.onDetail('water', { sub: 'muret', v: 29 });
    casse.noye = 0;
    for (let t = 0; t < 24.0; t += DT) {
      if (Math.abs(t - 0.7) < 0.05) {
        crash.triggerWaterSlow();
        casse.onDetail('water', { sub: 'plouf', v: 24 });
      }
      const holdVoice = !!(crash.isVoiceHolding && crash.isVoiceHolding());
      casse.noye += DT / Math.max(0.22, crash.ts || 1);
      await stepSim(DT, { gas: 0, brake: 0, steer: 0 });
      // Water auto-reset check mirroring casse.js
      if (t >= 1.5 && casse.noye > 1.8 && !holdVoice) {
        crash.fadePhase = 1;
        await stepSim(DT, { gas: 0, brake: 0, steer: 0 });
        break;
      }
    }
  } else {
    // Pre-crash incidental details + car crash slow-motion
    crash.playerDyn = true;
    crash.tDyn = 0;
    crash.stopT = 0;
    crash.cam.on = true;
    if (scType === 'breakup') {
      score.openSeries(3);
      crash.cam.type = 'cote';
      crash.slowTarget = 0.16;
      crash.slowHold = 3.5;
      crash.onCrashDetail('impact', { sev: 26, otherShape: 1, kind: 'trafic', camType: 'cote' });
      crash.onCrashDetail('tonneau', { player: true, sev: 22 });
      crash.onCrashDetail('piece', { partKind: 1, player: true });
      crash.onCrashDetail('explosion', { dist: 2, sev: 30 });
    } else if (scType === 'ped_bike') {
      casse.onDetail('pedestrian', { v: 24 });
      casse.onDetail('pedestrian', { v: 23 });
      casse.onDetail('prop', { type: 'velos' });
      score.openSeries(1);
      crash.cam.type = 'poursuite';
      crash.slowTarget = 0.20;
      crash.slowHold = 2.8;
      crash.onCrashDetail('impact', { sev: 16, otherShape: 0, kind: 'trafic', camType: 'poursuite' });
    } else if (scType === 'stall') {
      casse.onDetail('prop', { type: ['table', 'kiosque', 'neon'][roundIdx % 3] });
      casse.onDetail('facade', { fort: false, vn: 6 });
      score.openSeries(1);
      crash.cam.type = 'cote';
      crash.slowTarget = 0.20;
      crash.slowHold = 2.8;
      crash.onCrashDetail('impact', { sev: 15, otherShape: 1, kind: 'garee', camType: 'cote' });
    } else if (scType === 'landmark') {
      const lm = ['lampadaire', 'boiteLettres', 'palmier', 'abribus', 'rembarde'][roundIdx % 5];
      casse.onDetail('prop', { type: lm });
      score.openSeries(1);
      crash.cam.type = 'haut';
      crash.slowTarget = 0.20;
      crash.slowHold = 2.8;
      crash.onCrashDetail('impact', { sev: 17, otherShape: 2, kind: 'trafic', camType: 'haut' });
    } else if (scType === 'car_minor') {
      score.openSeries(1);
      crash.cam.type = 'cote';
      crash.slowTarget = 0.20;
      crash.slowHold = 2.8;
      const sh = roundIdx % 4;
      crash.onCrashDetail('impact', { sev: 18, otherShape: sh, kind: 'trafic', camType: 'cote' });
      // Side mirror (partKind: 6) falls off on 70% of >2.5 sev crashes in real crash.js
      crash.onCrashDetail('piece', { partKind: 6, player: true });
    } else {
      // closeup
      score.openSeries(1);
      crash.cam.type = 'avant';
      crash.slowTarget = 0.16;
      crash.slowHold = 3.0;
      crash.onCrashDetail('impact', { sev: 28, otherShape: 0, kind: 'trafic', camType: 'avant' });
    }

    const startRemises = crash.stats.remises;
    for (let t = 0; t < 26.0; t += DT) {
      await stepSim(DT, { gas: 0, brake: 0, steer: 0 });
      if (crash.stats.remises > startRemises) break;
    }
  }

  // Wait out initial reset grace period before next driving round
  for (let t = 0; t < 2.2; t += DT) {
    await stepSim(DT, { gas: 1, brake: 0, steer: 0 });
  }
}

const report = coach.getReport();
const drivingScenes = Object.values(report.byScene).filter(s => s.category === 'driving');
const replayScenes = Object.values(report.byScene).filter(s => s.category === 'replay');
const zeroScenes = Object.values(report.byScene).filter(s => s.plays === 0).map(s => s.scene);
const maxIdRepeat = report.topRepeated.length ? report.topRepeated[0].count : 0;
const resetEntries = report.timeline.filter(e => e.trigger === 'reset_round');
const uniqueResetIds = new Set(resetEntries.map(e => e.id)).size;

const summary = {
  label: args.label,
  roundsSimulated: args.rounds,
  spuriousSlowFromPedOrStall,
  zeroScenes,
  uniqueResetIds,
  resetPlays: resetEntries.length,
  maxIdRepeat,
  ...report,
};

function fmtDiff(beforeVal, afterVal) {
  const d = afterVal - beforeVal;
  return `${d >= 0 ? '+' : ''}${d}`;
}

let baseline = null;
if (args.compare && fs.existsSync(args.compare)) {
  baseline = JSON.parse(fs.readFileSync(args.compare, 'utf8'));
}

const lines = [];
lines.push(`# Voice Audit Report (${args.label})`);
lines.push('');
lines.push(`- Rounds simulated: **${args.rounds}** (${summary.elapsedSec}s virtual gameplay)`);
lines.push(`- Total voice plays: **${summary.totalPlayed}** | Unique IDs: **${summary.uniqueIds}/200** | Repeat plays: **${summary.repeatCount}** | Max single-ID count: **${maxIdRepeat}**`);
lines.push(`- Driving unique: **${summary.uniqueDriving}/100** (${summary.byCategory.driving} plays) | Replay unique: **${summary.uniqueReplay}/100** (${summary.byCategory.replay} plays)`);
lines.push(`- Replay completion: completed **${summary.completedReplays}**, interrupted/cut **${summary.interruptedReplays}**`);
lines.push(`- Reset lines: **${summary.resetPlays}** plays, **${summary.uniqueResetIds}/10** unique IDs`);
lines.push(`- Pedestrian/Stall spurious slow-mo count: **${spuriousSlowFromPedOrStall}**`);
lines.push(`- Zero-trigger scenes (${zeroScenes.length}/14): ${zeroScenes.length ? zeroScenes.join(', ') : 'NONE (14/14 covered!)'}`);
lines.push('');

if (baseline) {
  lines.push('## Before vs After Comparison');
  lines.push('');
  lines.push('| Metric | Before | After | Delta |');
  lines.push('| --- | ---: | ---: | ---: |');
  lines.push(`| Total plays | ${baseline.totalPlayed} | ${summary.totalPlayed} | ${fmtDiff(baseline.totalPlayed, summary.totalPlayed)} |`);
  lines.push(`| Unique IDs (/200) | ${baseline.uniqueIds} | ${summary.uniqueIds} | ${fmtDiff(baseline.uniqueIds, summary.uniqueIds)} |`);
  lines.push(`| Driving unique (/100) | ${baseline.uniqueDriving} | ${summary.uniqueDriving} | ${fmtDiff(baseline.uniqueDriving, summary.uniqueDriving)} |`);
  lines.push(`| Replay unique (/100) | ${baseline.uniqueReplay} | ${summary.uniqueReplay} | ${fmtDiff(baseline.uniqueReplay, summary.uniqueReplay)} |`);
  lines.push(`| Repeat plays | ${baseline.repeatCount} | ${summary.repeatCount} | ${fmtDiff(baseline.repeatCount, summary.repeatCount)} |`);
  lines.push(`| Max repeat of any single ID | ${baseline.maxIdRepeat} | ${maxIdRepeat} | ${fmtDiff(baseline.maxIdRepeat, maxIdRepeat)} |`);
  lines.push(`| Interrupted replays | ${baseline.interruptedReplays} | ${summary.interruptedReplays} | ${fmtDiff(baseline.interruptedReplays, summary.interruptedReplays)} |`);
  lines.push(`| Reset unique IDs (/10) | ${baseline.uniqueResetIds} | ${summary.uniqueResetIds} | ${fmtDiff(baseline.uniqueResetIds, summary.uniqueResetIds)} |`);
  lines.push(`| Zero-trigger scenes | ${baseline.zeroScenes.length} | ${zeroScenes.length} | ${fmtDiff(baseline.zeroScenes.length, zeroScenes.length)} |`);
  lines.push('');
}

lines.push('## Scene Coverage');
lines.push('');
lines.push('| Category | Scene | Plays | Unique / Manifest |');
lines.push('| --- | --- | ---: | ---: |');
for (const s of [...drivingScenes, ...replayScenes]) {
  lines.push(`| ${s.category} | ${s.scene} | ${s.plays} | ${s.unique} / ${s.totalInManifest} |`);
}
lines.push('');

lines.push('## Emotion Coverage');
lines.push('');
for (const [emo, cnt] of Object.entries(summary.byEmotion).sort((a, b) => b[1] - a[1])) {
  lines.push(`- ${emo}: ${cnt}`);
}
lines.push('');

lines.push('## Trigger Breakdown');
lines.push('');
for (const [tr, cnt] of Object.entries(summary.byTrigger).sort((a, b) => b[1] - a[1])) {
  lines.push(`- \`${tr}\`: ${cnt}`);
}
lines.push('');

lines.push('## Top Repeated IDs');
lines.push('');
for (const x of summary.topRepeated) {
  lines.push(`- \`${x.id}\` ×${x.count} (${x.scene} · ${x.emotion})`);
}
lines.push('');

const mdText = lines.join('\n');
if (args.out) {
  fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(summary, null, 2), 'utf8');
}
if (args.md) {
  fs.mkdirSync(path.dirname(path.resolve(args.md)), { recursive: true });
  fs.writeFileSync(args.md, mdText, 'utf8');
}

console.log(mdText);
