// 粤语毒舌教练导演系统（Coach_Sound）：
// - 懒加载 Coach_Sound/voice_lines/manifest.json 与 200 条 MP3（24 条 LRU 解码缓存）
// - 玩家输入与车流状态驱动「驾驶途中骂人」(DRV-001~100)
// - 落水或撞车慢镜触发 0.45s 细节聚合窗口，精准匹配「慢镜头地狱点评」(RPY-001~100)
// - 仅对“屌你老母 / 屌”做文雅谐音，按标点分段并与音频同步显示粤语主字幕

import { jctDist } from './world.js';

const MANIFEST_URL = 'Coach_Sound/voice_lines/manifest.json';
const MAX_CACHE = 24;
const PREWARM_IDS = ['DRV-001', 'DRV-016', 'RPY-001'];

const DRIVING_EMOTIONS = ['无奈', '黑色幽默', '恶毒', '暴怒', '绝望'];
const REPLAY_TIERS = ['地狱S级', '地狱A级'];

const STALL_PROPS = new Set([
  'table', 'chaise', 'parasol', 'parasolT', 'auvent', 'auventT',
  'kiosque', 'bar', 'neon', 'enseigne', 'serviette',
  'transat', 'marquise', 'planches', 'volley', 'guirlande',
]);
const LANDMARK_PROPS = new Set([
  'boiteLettres', 'lampadaire', 'lampe', 'abribus', 'borne',
  'poste', 'muretJ', 'jardiniere', 'pilier', 'rembarde', 'palmier',
  'feu', 'banc', 'corbeille', 'bac', 'haie', 'parcmetre', 'mat', 'catamaran', 'barriere',
]);

function pickWeighted(candidates) {
  if (!candidates || !candidates.length) return null;
  let total = 0;
  for (const c of candidates) total += Math.max(0.001, c.weight || 1);
  let r = Math.random() * total;
  for (const c of candidates) {
    r -= Math.max(0.001, c.weight || 1);
    if (r <= 0) return c;
  }
  return candidates[candidates.length - 1];
}

export function euphemize(text) {
  return String(text || '').replaceAll('屌你老母', '丢你老味').replaceAll('屌', '丢');
}

export function splitSubtitle(text, maxLen = 24) {
  const s = String(text || '').trim();
  if (!s) return [];
  if (s.length <= maxLen) return [s];

  const parts = s.split(/(?<=[！？。，；…])/).map(x => x.trim()).filter(Boolean);
  if (parts.length <= 1) return [s];

  const chunks = [];
  let cur = '';
  for (const seg of parts) {
    if (cur && cur.length + seg.length > maxLen) {
      chunks.push(cur);
      cur = seg;
    } else {
      cur += seg;
    }
  }
  if (cur) chunks.push(cur);

  // 合并过短尾巴（<= 4 字）或超出 3 段时合并最短相邻段，绝不丢字
  if (chunks.length > 1 && chunks[chunks.length - 1].length <= 4) {
    const tail = chunks.pop();
    chunks[chunks.length - 1] += tail;
  }
  while (chunks.length > 3) {
    let bestIdx = 0, bestLen = Infinity;
    for (let i = 0; i < chunks.length - 1; i++) {
      const len = chunks[i].length + chunks[i + 1].length;
      if (len < bestLen) { bestLen = len; bestIdx = i; }
    }
    chunks.splice(bestIdx, 2, chunks[bestIdx] + chunks[bestIdx + 1]);
  }
  return chunks;
}

function emotionToTone(category, emotion) {
  if (category === 'replay') {
    return emotion === '地狱S级' ? 'replay-s' : 'replay-a';
  }
  if (emotion === '暴怒' || emotion === '绝望') return 'rage';
  if (emotion === '恶毒') return 'toxic';
  if (emotion === '黑色幽默') return 'humor';
  return 'calm';
}

export class CoachDirector {
  constructor({ sound, world, crash, casse, score } = {}) {
    this.sound = sound || null;
    this.world = world || null;
    this.crash = crash || null;
    this.casse = casse || null;
    this.score = score || null;
    this.onSub = null;

    this.items = [];
    this.byId = new Map();
    this.byBucket = new Map(); // `${category}|${scene}|${emotion}` -> item[]
    this.byScene = new Map();  // `${category}|${scene}` -> item[]
    this.bags = new Map();     // key -> shuffled item[]
    this.usedRecently = new Set();
    this.playCount = new Map();
    this.lastPlayedSeq = new Map();
    this.playSeq = 0;
    this.scenePlayCount = new Map();
    this.sceneLastAt = new Map();
    this.lastDrivingScene = '';

    this.cache = new Map();    // id -> AudioBuffer (LRU)
    this.inflight = new Map(); // id -> Promise<AudioBuffer|null>
    this.loaded = false;
    this.loadingPromise = null;

    this.bp = 22;              // 教练血压值 0..100（跨局部分保留）
    this.playToken = 0;
    this.voiceEndAt = -1e9;
    this.nextDrivingAt = 1.6;
    this.lastReplayAt = -1e9;
    this.lastWaterReplayAt = -1e9;
    this.lastReplaySeries = -1;
    this.subTimers = [];
    this.resetTimer = 0;
    this.resetCount = 0;

    // 慢镜语音锁定状态
    this.replayActive = false;
    this.replayActiveSince = -1e9;
    this.replayVoiceFinishedAt = -1e9;
    this.loadingReplay = false;
    this.activeCategory = '';
    this.activeScene = '';

    // 驾驶输入追踪
    this.tNow = 0;
    this.gasHold = 0;
    this.cruiseSpeedT = 0;
    this.wrongWayT = 0;
    this.centerLineT = 0;
    this.sidewalkT = 0;
    this.crawlT = 0;
    this.steerHoldT = 0;
    this.highSpeedAt = -1e9;
    this.recentBrakeAt = -1e9;
    this.lastResetAt = -1e9;
    this.lastBackfireQueueAt = -1e9;
    this.prevGas = 0;
    this.lastLiftAt = -1e9;
    this.lastSteerSign = 0;
    this.steerFlips = [];
    this.lastYawSign = 0;
    this.prevGas = 0;
    this.lastLiftAt = -1e9;
    this.yawFlips = [];
    this.lastPedal = 0;
    this.gasBrakeToggles = [];
    this.lastLaneIdx = 0;
    this.laneChanges = [];
    this.pendingEvents = [];

    // 慢镜细节聚合窗口
    this.recentDetails = [];
    this.pendingReplay = false;
    this.replayTimer = 0;
    this.crashBag = [];

    // 实况记录器
    this.log = [];
    this.onLogUpdate = null;
    this.activeEntry = null;
    this.roundCount = 1;
    this.pendingReason = '';

    // 绑定外部回调
    if (this.crash) {
      this.crash.onCrashDetail = (kind, data) => this.onCrashDetail(kind, data);
    }
    if (this.casse) {
      this.casse.onDetail = (kind, data) => this.reportDetail(kind, data);
    }
  }

  hasNativeVoice() {
    return typeof window !== 'undefined' && typeof window.__wxPlayVoice === 'function';
  }

  isVoiceReady() {
    if (!this.loaded || !this.sound || !this.sound.voixOn || this.sound.muted) return false;
    if (this.hasNativeVoice()) return true;
    const ctx = this.sound.ctx;
    return !!(this.sound.pret && ctx && ctx.state === 'running');
  }

  async init() {
    if (this.loaded) return true;
    if (this.loadingPromise) return this.loadingPromise;
    if (typeof window !== 'undefined' && window.__wxDiag) window.__wxDiag.coach = 'loading';
    this.loadingPromise = (async () => {
      try {
        const res = await fetch(MANIFEST_URL);
        if (!res.ok) throw new Error('coach manifest fetch failed: ' + res.status);
        const list = await res.json();
        this.loadManifestData(list);
        this.loaded = true;
        if (typeof window !== 'undefined' && window.__wxDiag) {
          window.__wxDiag.coach = 'ok(' + this.items.length + ')';
        }
        this.prewarm();
        return true;
      } catch (e) {
        if (typeof window !== 'undefined' && window.__wxDiag) {
          window.__wxDiag.coach = 'err:' + String((e && e.message) || e);
        }
        console.warn('[Coach] init failed:', e);
        return false;
      }
    })();
    return this.loadingPromise;
  }

  loadManifestData(list) {
    this.items = Array.isArray(list) ? list : [];
    this.byId.clear();
    this.byBucket.clear();
    this.byScene.clear();
    this.bags.clear();
    this.usedRecently.clear();
    for (const raw of this.items) {
      const item = {
        ...raw,
        sub: raw.sub ? euphemize(raw.sub) : euphemize(raw.text),
      };
      this.byId.set(item.id, item);
      const sk = `${item.category}|${item.scene}`;
      if (!this.byScene.has(sk)) this.byScene.set(sk, []);
      this.byScene.get(sk).push(item);

      const bk = `${item.category}|${item.scene}|${item.emotion}`;
      if (!this.byBucket.has(bk)) this.byBucket.set(bk, []);
      this.byBucket.get(bk).push(item);
    }
  }

  prewarm() {
    if (this.hasNativeVoice()) return;
    if (!this.sound || !this.sound.ctx) return;
    for (const id of PREWARM_IDS) {
      const item = this.byId.get(id);
      if (item) this.loadBuffer(item).catch(() => {});
    }
  }

  async loadBuffer(item) {
    if (!item || !this.sound || !this.sound.ctx) return null;
    if (this.cache.has(item.id)) {
      const buf = this.cache.get(item.id);
      this.cache.delete(item.id);
      this.cache.set(item.id, buf);
      return buf;
    }
    if (this.inflight.has(item.id)) return this.inflight.get(item.id);

    const p = (async () => {
      try {
        const res = await fetch(item.path);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const buf = await new Promise((ok, ko) => this.sound.ctx.decodeAudioData(arr, ok, ko));
        this.cache.set(item.id, buf);
        if (this.cache.size > MAX_CACHE) {
          const oldest = this.cache.keys().next().value;
          this.cache.delete(oldest);
        }
        return buf;
      } catch {
        return null;
      } finally {
        this.inflight.delete(item.id);
      }
    })();

    this.inflight.set(item.id, p);
    return p;
  }

  emotionWeightForBp(emotion) {
    // 软权重（所有情绪 >= 0.7），确保 5 种情绪均可轮转且随血压平滑偏移
    if (this.bp < 30) {
      return { '无奈': 1.7, '黑色幽默': 1.5, '恶毒': 1.15, '暴怒': 0.85, '绝望': 0.7 }[emotion] || 1;
    }
    if (this.bp < 58) {
      return { '恶毒': 1.65, '黑色幽默': 1.45, '无奈': 1.1, '暴怒': 1.25, '绝望': 0.85 }[emotion] || 1;
    }
    if (this.bp < 80) {
      return { '暴怒': 1.75, '恶毒': 1.5, '绝望': 1.25, '黑色幽默': 1.1, '无奈': 0.75 }[emotion] || 1;
    }
    return { '暴怒': 1.85, '绝望': 1.65, '恶毒': 1.4, '黑色幽默': 1.0, '无奈': 0.7 }[emotion] || 1;
  }

  pickItem(category, scene, preferIds = [], emotionOrder = null) {
    if (!this.items.length) return null;
    const sk = `${category}|${scene}`;
    const pool = this.byScene.get(sk);
    if (!pool || !pool.length) return null;

    // 1. 优先从同场景 playCount 最小的候选集合挑选（全量播完一轮再重复）
    let minCount = Infinity;
    for (const it of pool) {
      const c = this.playCount.get(it.id) || 0;
      if (c < minCount) minCount = c;
    }
    let minPool = pool.filter(it => (this.playCount.get(it.id) || 0) === minCount);

    // 2. 同次数集合内避开最近 3 条刚播过的 ID
    const notRecent = minPool.filter(it => (this.playSeq - (this.lastPlayedSeq.get(it.id) || -999)) > 3);
    if (notRecent.length) minPool = notRecent;

    const preferSet = new Set(Array.isArray(preferIds) ? preferIds : []);
    const primaryTier = Array.isArray(emotionOrder) && emotionOrder.length ? emotionOrder[0] : '地狱S级';

    const weighted = minPool.map(item => {
      let w = category === 'replay'
        ? (item.emotion === primaryTier ? 1.7 : 1.0)
        : this.emotionWeightForBp(item.emotion);
      if (preferSet.has(item.id)) w *= 1.9;
      return { item, weight: w };
    });

    const picked = pickWeighted(weighted);
    return picked ? picked.item : minPool[0];
  }

  sceneUniqueCount(category, scene) {
    const pool = this.byScene.get(`${category}|${scene}`);
    if (!pool || !pool.length) return 0;
    let n = 0;
    for (const it of pool) {
      if ((this.playCount.get(it.id) || 0) > 0) n++;
    }
    return n;
  }

  markUsed(item) {
    if (!item) return;
    this.playSeq++;
    this.playCount.set(item.id, (this.playCount.get(item.id) || 0) + 1);
    this.lastPlayedSeq.set(item.id, this.playSeq);
    this.scenePlayCount.set(item.scene, (this.scenePlayCount.get(item.scene) || 0) + 1);
    this.sceneLastAt.set(item.scene, this.tNow);
    if (item.category === 'driving') this.lastDrivingScene = item.scene;

    this.usedRecently.add(item.id);
    if (this.usedRecently.size >= 160) {
      this.usedRecently.clear();
    }
  }

  // ---------- 实况记录器 ----------

  recordPlay(item, dur, trigger = '') {
    this.markUsed(item);
    const entry = {
      seq: this.log.length + 1,
      t: +this.tNow.toFixed(2),
      round: this.roundCount,
      id: item.id,
      category: item.category,
      scene: item.scene,
      emotion: item.emotion,
      trigger: trigger || item.scene,
      duration: +Number(dur || item.duration || 0).toFixed(2),
      bp: Math.round(this.bp),
      sub: item.sub || euphemize(item.text),
      completed: false,
      interrupted: false,
      cutByNewRound: false,
      interruptReason: '',
      playedSec: 0,
    };
    this.log.push(entry);
    this.activeEntry = entry;
    if (this.onLogUpdate) this.onLogUpdate(entry, this);
    return entry;
  }

  finishEntry(entry, interrupted, reason = '') {
    if (!entry || entry.completed || entry.interrupted) return;
    entry.playedSec = +Math.max(0, this.tNow - entry.t).toFixed(2);
    entry.interrupted = !!interrupted;
    entry.completed = !interrupted;
    entry.interruptReason = interrupted ? (reason || entry.interruptReason || 'audio_interrupt') : '';
    if (this.activeEntry === entry) {
      this.activeEntry = null;
      this.activeCategory = '';
      this.activeScene = '';
    }
    if (entry.category === 'replay') {
      this.replayActive = false;
      if (!interrupted) this.replayVoiceFinishedAt = this.tNow;
    }
    if (this.onLogUpdate) this.onLogUpdate(entry, this);
  }

  isReplayVoiceHolding() {
    if (!this.isVoiceReady()) return false;
    // 防死锁安全上限（最长 19 秒）
    if (this.replayActive && this.tNow - this.replayActiveSince > 19.0) return false;
    if (this.pendingReplay || this.loadingReplay) return true;
    if (this.replayActive && this.activeCategory === 'replay' && this.tNow < this.voiceEndAt + 0.6) return true;
    if (this.replayVoiceFinishedAt > -1e8 && (this.tNow - this.replayVoiceFinishedAt) < 0.45) return true;
    return false;
  }

  markRoundCut() {
    if (this.activeEntry && this.activeEntry.category === 'replay' && !this.activeEntry.completed && this.tNow < this.voiceEndAt - 0.15) {
      this.activeEntry.cutByNewRound = true;
      this.activeEntry.interruptReason = this.activeEntry.interruptReason || 'new_round_cutoff';
      if (this.onLogUpdate) this.onLogUpdate(this.activeEntry, this);
    }
    this.roundCount++;
  }

  clearLog() {
    this.log.length = 0;
    this.activeEntry = null;
    if (this.onLogUpdate) this.onLogUpdate(null, this);
  }

  getReport() {
    const byCategory = { driving: 0, replay: 0 };
    const byScene = {};
    for (const [sk, pool] of this.byScene.entries()) {
      const [cat, scene] = sk.split('|');
      byScene[scene] = {
        category: cat,
        scene,
        plays: 0,
        unique: 0,
        totalInManifest: pool.length,
        _ids: new Set(),
      };
    }
    const byEmotion = {};
    const byTrigger = {};
    const byId = {};
    const uniqueAll = new Set();
    const uniqueDrv = new Set();
    const uniqueRpy = new Set();
    let interruptedReplays = 0;
    let completedReplays = 0;

    for (const e of this.log) {
      if (e.category === 'replay') byCategory.replay++;
      else byCategory.driving++;

      uniqueAll.add(e.id);
      if (e.category === 'replay') uniqueRpy.add(e.id);
      else uniqueDrv.add(e.id);

      if (!byScene[e.scene]) {
        byScene[e.scene] = {
          category: e.category,
          scene: e.scene,
          plays: 0,
          unique: 0,
          totalInManifest: 0,
          _ids: new Set(),
        };
      }
      byScene[e.scene].plays++;
      byScene[e.scene]._ids.add(e.id);

      byEmotion[e.emotion] = (byEmotion[e.emotion] || 0) + 1;
      byTrigger[e.trigger] = (byTrigger[e.trigger] || 0) + 1;
      byId[e.id] = (byId[e.id] || 0) + 1;

      if (e.category === 'replay') {
        if (e.interrupted || e.cutByNewRound) interruptedReplays++;
        else if (e.completed) completedReplays++;
      }
    }

    const cleanScenes = {};
    for (const [k, v] of Object.entries(byScene)) {
      cleanScenes[k] = {
        category: v.category,
        scene: v.scene,
        plays: v.plays,
        unique: v._ids.size,
        totalInManifest: v.totalInManifest,
      };
    }

    const topRepeated = Object.entries(byId)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([id, count]) => {
        const it = this.byId.get(id);
        return {
          id,
          count,
          scene: it ? it.scene : '',
          emotion: it ? it.emotion : '',
          sub: it ? it.sub : '',
        };
      });

    return {
      elapsedSec: +this.tNow.toFixed(2),
      rounds: this.roundCount,
      bp: Math.round(this.bp),
      totalPlayed: this.log.length,
      uniqueIds: uniqueAll.size,
      uniqueDriving: uniqueDrv.size,
      uniqueReplay: uniqueRpy.size,
      repeatCount: this.log.length - uniqueAll.size,
      interruptedReplays,
      completedReplays,
      byCategory,
      byScene: cleanScenes,
      byEmotion,
      byTrigger,
      byId,
      topRepeated,
      recent: this.log.slice(-12).reverse(),
      timeline: this.log.slice(),
    };
  }

  clearSub() {
    for (const id of this.subTimers) clearTimeout(id);
    this.subTimers.length = 0;
    if (this.onSub) this.onSub(null);
  }

  scheduleSubtitles(item, dur) {
    this.clearSub();
    if (!this.onSub) return;
    const text = item.sub || euphemize(item.text);
    const chunks = splitSubtitle(text, typeof wx !== 'undefined' ? 40 : 24);
    if (!chunks.length) return;

    const badge = item.category === 'replay'
      ? `冧SIR 慢镜点评 · ${item.emotion}`
      : `冧SIR · ${item.emotion}`;
    const tone = emotionToTone(item.category, item.emotion);

    const totalWeight = chunks.reduce((s, c) => s + Math.max(4, c.length), 0);
    let offsetMs = 0;
    chunks.forEach((chunk, i) => {
      const delay = offsetMs;
      const tid = setTimeout(() => {
        if (this.onSub) this.onSub({ text: chunk, badge, tone });
      }, delay);
      this.subTimers.push(tid);
      offsetMs += Math.round((Math.max(4, chunk.length) / totalWeight) * dur * 1000);
      if (i === chunks.length - 1) {
        const endTid = setTimeout(() => {
          if (this.onSub) this.onSub(null);
        }, Math.round((dur + 0.55) * 1000));
        this.subTimers.push(endTid);
      }
    });
  }

  async playItem(item, { interrupt = false, trigger = '' } = {}) {
    if (!item || !this.isVoiceReady()) return false;

    if (!interrupt && this.tNow < this.voiceEndAt) return false;

    const useNative = this.hasNativeVoice();
    const isReplay = item.category === 'replay';
    let entry = null;
    let res = null;
    let startNow = this.tNow;

    const durEst = item.duration || 4;
    if (useNative) {
      res = this.sound.playVoiceUrl(item.path, {
        duration: durEst,
        interrupt,
        onStart: () => {
          if (entry && !entry.interrupted && this.activeEntry === entry) {
            this.scheduleSubtitles(item, durEst);
          }
        },
        onEnded: (wasInterrupted) => this.finishEntry(entry, wasInterrupted, wasInterrupted ? 'audio_interrupt' : ''),
      });
      if (!res) return false;
      if (typeof window !== 'undefined' && window.__wxDiag) {
        window.__wxDiag.coach = 'play:' + item.id;
      }
    } else {
      const token = ++this.playToken;
      if (isReplay) this.loadingReplay = true;
      const buf = await this.loadBuffer(item);
      if (token !== this.playToken) {
        if (isReplay) this.loadingReplay = false;
        return false;
      }
      if (!buf) {
        if (isReplay) { this.loadingReplay = false; this.replayActive = false; }
        return false;
      }

      startNow = this.tNow;
      if (!interrupt && startNow < this.voiceEndAt) {
        if (isReplay) { this.loadingReplay = false; }
        return false;
      }

      res = this.sound.playVoiceBuffer(buf, {
        interrupt,
        onEnded: (wasInterrupted) => this.finishEntry(entry, wasInterrupted, wasInterrupted ? 'audio_interrupt' : ''),
      });
      if (!res) {
        if (isReplay) this.loadingReplay = false;
        return false;
      }
    }

    const dur = res.duration || item.duration || 4;
    this.loadingReplay = false;
    this.activeCategory = item.category;
    this.activeScene = item.scene;
    if (isReplay) {
      this.replayActive = true;
      this.replayVoiceFinishedAt = -1e9;
      if (this.replayActiveSince < startNow - 2) this.replayActiveSince = startNow;
    } else {
      this.replayActive = false;
    }

    entry = this.recordPlay(item, dur, trigger);
    this.voiceEndAt = startNow + dur;
    if (trigger === 'reset_round') {
      this.nextDrivingAt = this.voiceEndAt + 1.8;
    } else if (isReplay) {
      this.nextDrivingAt = this.voiceEndAt + 2.6;
    } else {
      this.nextDrivingAt = this.voiceEndAt + 2.0 + Math.random() * 1.4;
    }
    if (!useNative) this.scheduleSubtitles(item, dur);
    return true;
  }

  tryTriggerDriving(scene, preferIds = [], bpDelta = 10, trigger = '') {
    if (!this.isVoiceReady()) return false;
    if (this.pendingReplay || this.loadingReplay || this.replayActive) return false;
    if (this.crash && (this.crash.ts < 0.85 || this.crash.playerDyn)) return false;
    if (this.tNow < this.nextDrivingAt || this.tNow < this.voiceEndAt) return false;

    this.bp = Math.min(100, this.bp + bpDelta);
    const item = this.pickItem('driving', scene, preferIds);
    if (!item) return false;
    // 预留冷却防止并发异步重复触发
    this.nextDrivingAt = this.tNow + 2.2;
    this.playItem(item, { interrupt: false, trigger: trigger || scene });
    return true;
  }

  queueDrivingEvent(scene, prefer = [], bpDelta = 5, trigger = '', weight = 1.4) {
    if (!this.isVoiceReady()) return;
    this.pendingEvents.push({ scene, prefer, bpDelta, trigger: trigger || scene, weight, t: this.tNow });
    if (this.pendingEvents.length > 16) this.pendingEvents.shift();
  }

  // ---------- 外部事件入口（统一入队，参与场景均衡竞争） ----------

  onNearMiss(shape, _dir) {
    this.bp = Math.min(100, this.bp + 6);
    if (shape === 3) {
      this.queueDrivingEvent('豪车/违章/交警', ['DRV-077', 'DRV-083'], 6, 'near_miss_luxury', 1.4);
    } else if (shape === 1) {
      this.queueDrivingEvent('豪车/违章/交警', ['DRV-079'], 5, 'near_miss_mid', 1.35);
    } else {
      this.queueDrivingEvent('唔睇镜/乱切线', ['DRV-031', 'DRV-034', 'DRV-035'], 5, 'near_miss_cut', 1.4);
    }
  }

  onKlaxon() {
    const v = this.world && this.world.p ? this.world.p.v : 20;
    if (v < 8) {
      this.queueDrivingEvent('豪车/违章/交警', ['DRV-089'], 6, 'klaxon_blocked', 1.35);
    } else {
      this.queueDrivingEvent('唔睇镜/乱切线', ['DRV-040'], 5, 'klaxon_cut', 1.35);
    }
  }

  onBackfire() {
    if (this.tNow - this.lastBackfireQueueAt < 6.0) return;
    this.lastBackfireQueueAt = this.tNow;
    this.queueDrivingEvent('挂挡/离合/手刹', ['DRV-050', 'DRV-055'], 4, 'backfire', 1.55);
  }

  onReset() {
    this.markRoundCut();
    if (this.resetTimer) { clearTimeout(this.resetTimer); this.resetTimer = 0; }
    this.resetCount++;
    this.lastResetAt = this.tNow;
    // 跨局保留部分教练血压：越撞越暴躁，不再锁死在低血压无奈桶
    this.bp = Math.min(82, Math.max(22, Math.round(this.bp * 0.55 + 12)));
    this.gasHold = 0;
    this.cruiseSpeedT = 0;
    this.wrongWayT = 0;
    this.centerLineT = 0;
    this.sidewalkT = 0;
    this.crawlT = 0;
    this.steerHoldT = 0;
    this.lastYawSign = 0;
    this.prevGas = 0;
    this.lastLiftAt = -1e9;
    this.steerFlips.length = 0;
    this.yawFlips.length = 0;
    this.gasBrakeToggles.length = 0;
    this.laneChanges.length = 0;
    this.pendingEvents.length = 0;
    this.recentDetails.length = 0;
    this.pendingReplay = false;
    this.loadingReplay = false;
    this.replayActive = false;
    this.replayVoiceFinishedAt = -1e9;
    if (this.replayTimer) { clearTimeout(this.replayTimer); this.replayTimer = 0; }
    this.crashBag.length = 0;

    if (!this.isVoiceReady()) return;
    // 首局约 100%、后续约 45% 重开局触发全 10 条崩溃轮转吐槽，避免挤压驾驶场景占比
    if (this.resetCount > 1 && Math.random() >= 0.45) {
      this.nextDrivingAt = Math.max(this.nextDrivingAt, this.tNow + 1.1);
      return;
    }
    this.resetTimer = setTimeout(() => {
      this.resetTimer = 0;
      if (this.crash && (this.crash.ts < 0.85 || this.crash.playerDyn)) return;
      if (this.pendingReplay || this.replayActive) return;
      const item = this.pickItem('driving', '教练崩溃/人身攻击', []);
      if (item) this.playItem(item, { interrupt: true, trigger: 'reset_round' });
    }, 750);
  }

  // ---------- 驾驶输入与状态检测 ----------

  update(dt, p, input) {
    if (!p || !input) return;
    this.tNow += dt;

    // 清理超过 5.0 秒的最近细节（捕获撞车前 5s 内的路灯/大排档/路人等场景联动）
    while (this.recentDetails.length && this.tNow - this.recentDetails[0].t > 5.0) {
      this.recentDetails.shift();
    }
    while (this.pendingEvents.length && this.tNow - this.pendingEvents[0].t > 6.5) {
      this.pendingEvents.shift();
    }

    const inSlow = this.crash && (this.crash.ts < 0.85 || this.crash.playerDyn);
    if (!inSlow) {
      this.bp = Math.max(15, this.bp - 0.9 * dt);
    }

    // 滚动输入统计（贴合 world.js 真实键盘/触摸/巡航物理范围）
    this.gasHold = (input.gas > 0 && p.v > 18) ? this.gasHold + dt : Math.max(0, this.gasHold - dt * 1.4);
    this.cruiseSpeedT = (p.v > 20.5) ? this.cruiseSpeedT + dt : Math.max(0, this.cruiseSpeedT - dt * 1.5);
    this.wrongWayT = (p.d < -0.6 && p.v > 8) ? this.wrongWayT + dt : Math.max(0, this.wrongWayT - dt * 1.2);
    this.centerLineT = (Math.abs(p.d) < 1.15 && p.v > 10) ? this.centerLineT + dt : Math.max(0, this.centerLineT - dt * 1.2);
    this.sidewalkT = (Math.abs(p.d) > 6.1 && p.v > 6) ? this.sidewalkT + dt : Math.max(0, this.sidewalkT - dt * 1.2);
    // 重开后前 3.5 秒起步过程不算死火爬行
    this.crawlT = (p.v < 8.5 && p.v > 0.2 && (input.brake > 0.2 || (input.gas === 0 && this.tNow - this.lastResetAt > 3.5)))
      ? this.crawlT + dt
      : Math.max(0, this.crawlT - dt * 1.5);
    this.steerHoldT = ((Math.abs(input.steer) > 0.28 || Math.abs(p.yaw) > 0.085) && p.v > 10)
      ? this.steerHoldT + dt
      : Math.max(0, this.steerHoldT - dt * 1.6);
    if (p.v > 22) this.highSpeedAt = this.tNow;
    if (input.brake > 0.5 && p.v > 5) this.recentBrakeAt = this.tNow;
    if (this.prevGas > 0.5 && input.gas < 0.2 && p.v > 18) this.lastLiftAt = this.tNow;
    this.prevGas = input.gas;

    const sgn = input.steer > 0.20 ? 1 : (input.steer < -0.20 ? -1 : 0);
    if (sgn !== 0 && sgn !== this.lastSteerSign) {
      if (this.lastSteerSign !== 0) this.steerFlips.push(this.tNow);
      this.lastSteerSign = sgn;
    }
    while (this.steerFlips.length && this.tNow - this.steerFlips[0] > 4.0) this.steerFlips.shift();

    const ySgn = p.yaw > 0.035 ? 1 : (p.yaw < -0.035 ? -1 : 0);
    if (ySgn !== 0 && ySgn !== this.lastYawSign) {
      if (this.lastYawSign !== 0) this.yawFlips.push(this.tNow);
      this.lastYawSign = ySgn;
    }
    while (this.yawFlips.length && this.tNow - this.yawFlips[0] > 4.5) this.yawFlips.shift();

    const ped = input.brake > 0.5 ? -1 : (input.gas > 0.5 ? 1 : 0);
    if (ped !== 0 && ped !== this.lastPedal) {
      if (this.lastPedal !== 0) this.gasBrakeToggles.push(this.tNow);
      this.lastPedal = ped;
    }
    while (this.gasBrakeToggles.length && this.tNow - this.gasBrakeToggles[0] > 3.0) this.gasBrakeToggles.shift();

    const laneIdx = p.d < 0 ? -1 : (p.d < 3.7 ? 0 : 1);
    if (laneIdx !== this.lastLaneIdx && p.v > 10) {
      this.laneChanges.push(this.tNow);
      this.lastLaneIdx = laneIdx;
    }
    while (this.laneChanges.length && this.tNow - this.laneChanges[0] > 3.5) this.laneChanges.shift();

    if (!this.isVoiceReady()) return;
    if (inSlow || this.pendingReplay || this.loadingReplay || this.replayActive || this.tNow < this.nextDrivingAt || this.tNow < this.voiceEndAt) return;

    // 贴近行人检测（不触发慢镜，仅做驾驶途中吐槽）
    let nearPed = false;
    let aheadPed = false;
    if (this.world && this.world.pietons) {
      for (const e of this.world.pietons) {
        const es = e.sn !== undefined ? e.sn : e.s;
        const ds = es - p.s, dd = e.d - p.d;
        if (ds > -2 && ds < 32 && Math.abs(dd) < 5.5 && p.v > 12) aheadPed = true;
        if (Math.abs(ds) < 11 && Math.abs(dd) < 4.5 && p.v > 6) { nearPed = true; break; }
      }
    }

    // 多候选采集 + 均衡轮转打分（离散事件与持续状态同池竞争，按未播覆盖度加权）
    const bySceneCand = new Map();
    const addCand = (scene, prefer, bpDelta, trigger, weight) => {
      const prev = bySceneCand.get(scene);
      if (!prev || weight > prev.weight) {
        bySceneCand.set(scene, { scene, prefer, bpDelta, trigger, weight });
      }
    };

    for (const ev of this.pendingEvents) {
      addCand(ev.scene, ev.prefer, ev.bpDelta, ev.trigger, ev.weight);
    }

    if (p.d > 5.0 && (input.steer > 0.20 || p.yaw > 0.045) && p.v > 12) {
      addCand('乱打方向盘/蛇形', ['DRV-029'], 12, 'steer_river', 2.2);
    }
    if (this.steerFlips.length >= 2 || this.yawFlips.length >= 2 || this.steerHoldT > 0.45 || (Math.abs(p.yaw) > 0.095 && p.v > 12)) {
      addCand('乱打方向盘/蛇形', ['DRV-016', 'DRV-018', 'DRV-019', 'DRV-023'], 10, 'steer_weave_or_yaw', 1.95);
    }

    if (this.wrongWayT > 0.7) {
      addCand('唔睇镜/乱切线', ['DRV-038'], 12, 'wrong_way', 1.85);
    }
    if (this.centerLineT > 0.8 || this.laneChanges.length >= 1) {
      addCand('唔睇镜/乱切线', ['DRV-036', 'DRV-043', 'DRV-031', 'DRV-034'], 8, this.centerLineT > 0.8 ? 'center_line' : 'lane_change', 1.5);
    }

    if (this.sidewalkT > 0.45) {
      addCand('沿江路/避让路人', ['DRV-072'], 11, 'sidewalk', 2.1);
    }
    if (nearPed || aheadPed) {
      addCand('沿江路/避让路人', ['DRV-062', 'DRV-065', 'DRV-066', 'DRV-068'], 9, nearPed ? 'near_ped' : 'ahead_ped', nearPed ? 1.9 : 1.35);
    }

    const jd = jctDist(p.s);
    const jIdx = Math.max(1, Math.round(p.s / 960));
    const feuBd = this.world && typeof this.world.feu === 'function' ? this.world.feu(jIdx).bd : 2;
    if (jd < 55 && p.v > 16 && (feuBd !== 2 || p.v > 24)) {
      addCand('豪车/违章/交警', ['DRV-076', 'DRV-080', 'DRV-081'], 11, 'junction_speeding', feuBd === 0 ? 2.0 : 1.45);
    }
    if (this.world && this.world.traffic) {
      for (const c of this.world.traffic) {
        if (c.body) continue;
        const ds = c.s - p.s;
        if (ds > 3.5 && ds < 22 && Math.abs(c.d - p.d) < 2.3 && p.v > c.cur + 4) {
          const pref = c.shape === 3 ? ['DRV-077', 'DRV-083'] : (c.shape === 1 ? ['DRV-079'] : ['DRV-082']);
          addCand('豪车/违章/交警', pref, 9, 'tailgate_traffic', 1.6);
          break;
        }
      }
    }

    if ((input.brake > 0.5 && p.v > 5) || this.gasBrakeToggles.length >= 2 || (this.tNow - this.recentBrakeAt < 4.5) || (this.tNow - this.lastLiftAt < 4.5) || (this.sound.steam > 0.2 || this.sound.grind > 0.2)) {
      addCand('挂挡/离合/手刹', ['DRV-046', 'DRV-056', 'DRV-057'], 9, 'brake_or_stall', 1.85);
    }
    if (this.crawlT > 1.6 || (p.v < 14 && input.gas > 0 && this.tNow - this.recentBrakeAt < 2.0)) {
      addCand('挂挡/离合/手刹', ['DRV-048', 'DRV-054', 'DRV-059', 'DRV-055'], 8, 'crawl_or_gear', 1.6);
    }

    if ((p.v > 25 && input.gas > 0) || this.gasHold > 1.3) {
      const prefer = jd < 75 ? ['DRV-007'] : (aheadPed ? ['DRV-014'] : []);
      addCand('猛踩油门/超速', prefer, 9, 'overspeed', 1.95);
    } else if (this.cruiseSpeedT > 2.2) {
      addCand('猛踩油门/超速', [], 7, 'cruise_overspeed', 1.55);
    }

    if (this.bp >= 72 && (this.gasHold > 1.5 || this.steerFlips.length >= 2 || this.steerHoldT > 0.8 || this.wrongWayT > 0.4)) {
      addCand('教练崩溃/人身攻击', [], 5, 'bp_overload', 1.45);
    }

    const candidates = Array.from(bySceneCand.values()).map(c => {
      const scPlays = this.scenePlayCount.get(c.scene) || 0;
      const scPool = this.byScene.get(`driving|${c.scene}`);
      const scTotal = (scPool && scPool.length) || 15;
      const scUniq = this.sceneUniqueCount('driving', c.scene);
      const unseenMult = scUniq < scTotal ? 2.2 : 0.45;
      let score = c.weight * unseenMult / Math.pow(1 + scPlays, 0.75);
      if (c.scene === this.lastDrivingScene) score *= 0.20;
      const lastAt = this.sceneLastAt.get(c.scene);
      if (lastAt !== undefined && this.tNow - lastAt < 18) score *= 0.45;
      return { ...c, weight: score };
    });

    const chosen = pickWeighted(candidates);
    if (chosen) {
      this.pendingEvents.length = 0;
      this.tryTriggerDriving(chosen.scene, chosen.prefer, chosen.bpDelta, chosen.trigger);
    }
  }

  // ---------- 慢镜头细节聚合与地狱点评 (RPY-001~100) ----------

  reportDetail(kind, data = {}) {
    const entry = { kind, data, t: this.tNow };
    this.recentDetails.push(entry);
    if (this.recentDetails.length > 40) this.recentDetails.shift();

    if (this.pendingReplay) {
      this.crashBag.push(entry);
    }

    // 规则 3：落水触发慢镜联动 + 地狱点评；撞飞路人/铲大排档绝不触发慢镜！
    if (kind === 'water') {
      this.bp = Math.min(100, this.bp + 28);
      this.scheduleReplay('water', 0.45);
    } else if (kind === 'pedestrian' || kind === 'prop' || kind === 'facade') {
      this.bp = Math.min(100, this.bp + 6);
      if (data.voiture !== false && !this.pendingReplay && (!this.crash || this.crash.ts > 0.85)) {
        if (kind === 'pedestrian') {
          this.queueDrivingEvent('沿江路/避让路人', ['DRV-062', 'DRV-065', 'DRV-068'], 4, 'hit_pedestrian', 1.45);
        } else if (kind === 'prop' && STALL_PROPS.has(data.type)) {
          this.queueDrivingEvent('沿江路/避让路人', ['DRV-066'], 4, 'hit_stall', 1.45);
        }
      }
    }
  }

  onCrashDetail(kind, data = {}) {
    if (kind === 'slow_enter') {
      this.bp = Math.min(100, this.bp + 25);
      this.scheduleReplay('crash', 0.45);
      return;
    }

    const entry = { kind, data, t: this.tNow };
    this.recentDetails.push(entry);
    if (this.recentDetails.length > 40) this.recentDetails.shift();
    if (this.pendingReplay) this.crashBag.push(entry);

    // 二次特大升级（爆炸或翻滚）如果在同一事故里隔了 4 秒以上，允许补一条 S 级点评
    if (kind === 'explosion' && this.crash && this.crash.ts < 0.65 && this.tNow - this.lastReplayAt > 4.0) {
      this.scheduleReplay('explosion', 0.35);
    }
  }

  scheduleReplay(reason, delaySec = 0.45) {
    if (!this.isVoiceReady()) return;
    const curSeries = this.score ? this.score.nSeries : 0;

    // 防止落水（muret + plouf）双触发自打断
    if (reason === 'water') {
      if ((this.replayActive && this.activeScene === '冲破石栏跌落珠江') || (this.tNow - this.lastWaterReplayAt < 12.0)) {
        return;
      }
      this.lastWaterReplayAt = this.tNow;
    } else {
      if (this.replayActive && this.tNow < this.voiceEndAt) return;
      if (this.lastReplaySeries === curSeries && curSeries > 0 && this.tNow - this.lastReplayAt < 4.5) return;
      if (this.tNow - this.lastReplayAt < 4.0) return;
    }

    if (this.pendingReplay) return;
    this.pendingReplay = true;
    this.pendingReason = reason;
    this.replayActiveSince = this.tNow;
    this.replayVoiceFinishedAt = -1e9;
    this.crashBag = this.recentDetails.slice();
    this.lastReplaySeries = curSeries;

    this.replayTimer = setTimeout(() => {
      this.replayTimer = 0;
      this.flushReplay();
    }, Math.round(delaySec * 1000));
  }

  resolveReplaySelection(events) {
    let hasWater = false, waterSub = '', hasExp = false, hasTonneau = false;
    let pieceWheel = false, pieceOther = false;
    let pedCount = 0, hasBikes = false;
    let stallProp = null, hasFacade = false;
    let landmarkProp = null;
    let maxSev = 0, otherShape = null, multiCar = 0, camType = '';
    const seenShapes = new Set();

    if (this.score && this.score.serie) {
      multiCar = this.score.serie.autos ? this.score.serie.autos.size : 0;
    }

    for (const ev of events) {
      const d = ev.data || {};
      if (ev.kind === 'water') { hasWater = true; waterSub = d.sub || waterSub; }
      else if (ev.kind === 'explosion') { hasExp = true; maxSev = Math.max(maxSev, 30); }
      else if (ev.kind === 'tonneau') { hasTonneau = true; maxSev = Math.max(maxSev, 20); }
      else if (ev.kind === 'piece') {
        if (d.partKind === 1) pieceWheel = true;
        else if (d.partKind !== 6) pieceOther = true; // 小碰撞掉落后视镜不再劫持解体慢镜
      }
      else if (ev.kind === 'pedestrian') { pedCount++; }
      else if (ev.kind === 'facade') { hasFacade = true; }
      else if (ev.kind === 'prop') {
        if (d.type === 'velos') hasBikes = true;
        else if (STALL_PROPS.has(d.type)) stallProp = d.type;
        else if (LANDMARK_PROPS.has(d.type)) landmarkProp = d.type;
      } else if (ev.kind === 'impact') {
        maxSev = Math.max(maxSev, d.sev || 0);
        if (d.camType) camType = d.camType;
        if (d.otherShape !== null && d.otherShape !== undefined) {
          otherShape = d.otherShape;
          seenShapes.add(d.otherShape);
        }
      }
    }

    if (!camType && this.crash && this.crash.cam && this.crash.cam.type) {
      camType = this.crash.cam.type;
    }

    const sTier = (maxSev >= 18 || hasWater || hasExp || hasTonneau || multiCar >= 2)
      ? ['地狱S级', '地狱A级']
      : ['地狱A级', '地狱S级'];

    // 1. 冲破石栏跌落珠江（最高优先级）
    if (hasWater) {
      const prefer = waterSub === 'muret'
        ? ['RPY-001', 'RPY-002', 'RPY-013']
        : ['RPY-003', 'RPY-005', 'RPY-014', 'RPY-015'];
      return { scene: '冲破石栏跌落珠江', prefer, tier: sTier };
    }

    const cands = [];
    // 2. 翻滚/解体/爆炸
    if (hasExp || hasTonneau || pieceWheel || pieceOther || (this.sound && this.sound.steam > 0.45)) {
      let prefer = [];
      if (hasExp) prefer = ['RPY-080', 'RPY-084'];
      else if (hasTonneau) prefer = ['RPY-076', 'RPY-078', 'RPY-085', 'RPY-086', 'RPY-089'];
      else if (pieceWheel) prefer = ['RPY-077', 'RPY-088'];
      else if (pieceOther) prefer = ['RPY-081', 'RPY-082', 'RPY-083'];
      else prefer = ['RPY-079'];
      cands.push({ scene: '翻滚/解体/爆炸', prefer, tier: sTier, prio: hasExp || hasTonneau ? 2.6 : (pieceWheel ? 2.0 : 1.35) });
    }
    // 3. 撞飞路人/单车/道具（在撞车慢镜前后附带发生）
    if (hasBikes || pedCount > 0) {
      const prefer = hasBikes ? ['RPY-018'] : (pedCount >= 2 ? ['RPY-016', 'RPY-026', 'RPY-030'] : []);
      cands.push({ scene: '撞飞路人/单车/道具', prefer, tier: sTier, prio: 2.1 });
    }
    // 4. 铲入大排档/商铺
    if (stallProp || hasFacade) {
      let prefer = [];
      if (stallProp === 'neon' || stallProp === 'enseigne') prefer = ['RPY-044'];
      else if (stallProp === 'kiosque') prefer = ['RPY-033', 'RPY-040'];
      else if (stallProp === 'table' || stallProp === 'chaise' || stallProp === 'bar') prefer = ['RPY-031', 'RPY-032', 'RPY-045'];
      cands.push({ scene: '铲入大排档/商铺', prefer, tier: sTier, prio: 2.1 });
    }
    // 5. 撞毁沿江路地标
    if (landmarkProp) {
      let prefer = [];
      if (landmarkProp === 'boiteLettres') prefer = ['RPY-051'];
      else if (landmarkProp === 'lampadaire' || landmarkProp === 'lampe') prefer = ['RPY-058'];
      else if (landmarkProp === 'palmier') prefer = ['RPY-055'];
      else if (landmarkProp === 'borne') prefer = ['RPY-050'];
      else if (landmarkProp === 'abribus') prefer = ['RPY-049', 'RPY-054'];
      else if (landmarkProp === 'muretJ' || landmarkProp === 'jardiniere') prefer = ['RPY-053'];
      else if (landmarkProp === 'rembarde' || landmarkProp === 'pilier') prefer = ['RPY-046', 'RPY-048', 'RPY-052'];
      cands.push({ scene: '撞毁沿江路地标', prefer, tier: sTier, prio: 2.1 });
    }
    // 6. 激烈撞击或近景视角 -> 车内特写/灵魂出窍
    if (maxSev >= 12 || hasTonneau || multiCar >= 2) {
      cands.push({
        scene: '车内特写/灵魂出窍',
        prefer: ['RPY-091', 'RPY-092', 'RPY-095', 'RPY-098'],
        tier: sTier,
        prio: (camType === 'avant' || camType === 'roue') ? 1.75 : 1.35,
      });
    }
    // 7. 撞烂90年代特色车
    if (otherShape !== null || multiCar > 0 || seenShapes.size > 0) {
      let prefer = [];
      if (multiCar >= 2) prefer = ['RPY-075', 'RPY-063'];
      else if (otherShape === 0) prefer = ['RPY-063'];
      else if (otherShape === 1) prefer = ['RPY-062', 'RPY-075'];
      else if (otherShape === 2) prefer = ['RPY-070', 'RPY-065', 'RPY-067'];
      else if (otherShape === 3) prefer = ['RPY-061', 'RPY-073'];
      cands.push({ scene: '撞烂90年代特色车', prefer, tier: sTier, prio: 1.4 });
    }

    if (cands.length) {
      const weighted = cands.map(c => {
        const scPlays = this.scenePlayCount.get(c.scene) || 0;
        const scPool = this.byScene.get(`replay|${c.scene}`);
        const scTotal = (scPool && scPool.length) || 15;
        const scUniq = this.sceneUniqueCount('replay', c.scene);
        const unseenMult = scUniq < scTotal ? 2.0 : 0.6;
        return {
          ...c,
          weight: c.prio * unseenMult / Math.pow(1 + scPlays, 0.75),
        };
      });
      const picked = pickWeighted(weighted);
      if (picked) return picked;
    }

    // 8. 兜底车内特写/灵魂出窍
    return { scene: '车内特写/灵魂出窍', prefer: [], tier: sTier };
  }

  flushReplay() {
    this.pendingReplay = false;
    const reason = this.pendingReason || 'crash';
    this.pendingReason = '';
    const events = this.crashBag.slice();
    this.crashBag.length = 0;

    const sel = this.resolveReplaySelection(events);
    const item = this.pickItem('replay', sel.scene, sel.prefer, sel.tier);
    if (!item) {
      this.loadingReplay = false;
      this.replayActive = false;
      return;
    }

    this.lastReplayAt = this.tNow;
    this.playItem(item, { interrupt: true, trigger: `replay:${reason}:${sel.scene}` });
  }
}
