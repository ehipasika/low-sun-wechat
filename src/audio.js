// Son du jeu : de vrais bruitages (fichiers dans sons/), mixés et pilotés par la conduite, et la voix de l'IA de bord.
// Le moteur est fait de boucles à régime fixe, classées par leur hauteur mesurée (sons.json), fondues entre elles et
// accordées à la hauteur voulue ; une boucle de ralenti prend le relais à l'arrêt.
// Tout démarre au premier geste (règle des navigateurs). Sans fichiers, le jeu reste muet plutôt que de synthétiser.

const MOTEURS = ['moteur_bas', 'moteur_moyen', 'moteur_haut'];
const HAUTEUR = { moteur_ralenti: 112, moteur_bas: 112, moteur_moyen: 84, moteur_haut: 243 };     // grave dominant de chaque boucle, en Hz (secours)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function decodeAudio(ctx, arr) {
  return new Promise((ok, ko) => {
    let settled = false;
    const fin = (isOk, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (isOk) ok(val);
      else ko(val);
    };
    const timer = setTimeout(() => fin(false, new Error('decodeAudioData timeout')), 10000);
    try {
      const ret = ctx.decodeAudioData(arr, (b) => fin(true, b), (e) => fin(false, e));
      if (ret && typeof ret.then === 'function') {
        ret.then((b) => fin(true, b), (e) => fin(false, e));
      }
    } catch (e) {
      fin(false, e);
    }
  });
}
// La radio de bord : morceaux originaux, lus en flux.
// Dix morceaux gardés après écoute par un modèle audio : vrai funk et disco d'époque (les séries jugées « trop pop » sont retirées).
const RADIO = [['radio_14', '十二寸日出'], ['radio_13', '排气管放克'], ['radio_18', '一条过即兴'], ['radio_15', '海岸公路'],
  ['radio_20', '嘶鸣大道'], ['radio_21', '狂飙律动'], ['radio_22', '迪斯科快车'], ['radio_17', '夜班布吉'],
  ['radio_19', '午夜之后'], ['radio_6', '天鹅绒弦乐']];
const STATION = '落日调频 FM';

export class Sound {
  constructor() {
    this.ctx = null; this.muted = false; this.pret = false;
    this.buf = {}; this.voix = {}; this.sacs = {};
    this.slow = 1; this.slowVu = 1; this.grind = 0; this.skid = 0; this.steam = 0; this.fire = 0;
    this.world = null; this.onSub = null; this.voixOn = true;
    this.rpm = 900; this.charge = 0; this.rapport = 0;
    this.actifs = [];
    this.voixLibre = 0; this.voixProchaine = 0; this.derniereVoix = 0; this.attente = 22; this.aParle = false;
    this.tV200 = -1e9; this.vHaut = -1e9; this.vPrec = 0; this.tPet = 0; this.tCoachRev = 0; this.tCoup = {};
    this.radioOn = true; this.radioI = Math.floor(Math.random() * 5);      // on commence par l'un des cinq mieux notés this.onRadio = null; this.voixFin = 0; this.radioRate = 1;
    this.coach = null; this.curVoiceSrc = null; this.curVoiceGain = null; this.curVoiceOnEnded = null;
  }

  start() {
    if (this.coach) {
      try { this.coach.init(); } catch (e) { console.warn('coach init :', e); }
    }
    if (this.radioOn && !this.radioEl) {
      try {
        const el = this.radioEl = new Audio();
        el.preload = 'auto'; el.crossOrigin = 'anonymous';
        el.preservesPitch = false; el.webkitPreservesPitch = false; el.mozPreservesPitch = false;
        el.addEventListener('ended', () => this.radioSuivant());
        this.radioJoue(this.radioI);
      } catch (e) {
        console.warn('radio :', e);
      }
    }
    try {
      if (this.ctx) {
        if (this.ctx.state && this.ctx.state !== 'running' && typeof this.ctx.resume === 'function') {
          this.ctx.resume();
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      this.comp = comp;
      comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.22;
      this.master = ctx.createGain(); this.master.gain.value = 0;
      this.master.connect(comp); comp.connect(ctx.destination);
      // le monde (moteur, route, chocs) passe par un filtre qui s'étouffe au ralenti ; la voix et les effets de film restent nets
      this.monde = ctx.createGain(); this.mondeLP = ctx.createBiquadFilter(); this.mondeLP.type = 'lowpass'; this.mondeLP.frequency.value = 20000; this.mondeLP.Q.value = 0.5;
      this.monde.connect(this.mondeLP); this.mondeLP.connect(this.master);
      this.film = ctx.createGain(); this.film.connect(this.master);
      // la voix de l'ordinateur de bord : pleine et proche, à peine colorée par l'habitacle
      this.voixIn = ctx.createGain(); this.voixIn.gain.value = 1.25;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 85;
      const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 3000; pk.Q.value = 0.8; pk.gain.value = 1.5;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 11000;
      this.voixIn.connect(hp); hp.connect(pk); pk.connect(lp); lp.connect(this.master);
      if (typeof window !== 'undefined' && window.__wxDiag) window.__wxDiag.audio = 'loading';
      this.charger().catch(e => {
        if (typeof window !== 'undefined' && window.__wxDiag) window.__wxDiag.audio = 'err:' + String(e && e.message || e);
        console.warn('sons : ' + e);
      });
      if (this.radioEl && typeof ctx.createMediaElementSource === 'function') {
        try {
          const src = ctx.createMediaElementSource(this.radioEl);
          const rhp = ctx.createBiquadFilter(); rhp.type = 'highpass'; rhp.frequency.value = 60;
          this.radioLP = ctx.createBiquadFilter(); this.radioLP.type = 'lowpass'; this.radioLP.frequency.value = 14000; this.radioLP.Q.value = 0.5;
          this.radioG = ctx.createGain(); this.radioG.gain.value = 0;
          src.connect(rhp); rhp.connect(this.radioLP); this.radioLP.connect(this.radioG); this.radioG.connect(this.master);
        } catch (_) {}
      }
    } catch (e) {
      if (typeof window !== 'undefined' && window.__wxDiag) window.__wxDiag.audio = 'err:' + String(e && e.message || e);
      console.warn('AudioContext :', e);
    }
  }

  radioJoue(i) {
    const el = this.radioEl;
    if (!el) return;
    this.radioI = ((i % RADIO.length) + RADIO.length) % RADIO.length;
    el.src = 'sons/radio/' + RADIO[this.radioI][0] + '.mp3';
    el.playbackRate = this.radioRate = 1;
    const p = el.play();
    if (p && p.catch) p.catch(() => {});
    if (this.onRadio) this.onRadio(RADIO[this.radioI][1], STATION);
  }
  radioSuivant() { if (this.radioEl && this.radioOn) this.radioJoue(this.radioI + 1); }

  async charger() {
    const ctx = this.ctx;
    const r = await fetch('sons/sons.json');
    if (!r.ok) throw new Error('liste des sons introuvable');
    const M = this.manifeste = await r.json();
    const lire = async (f) => { const a = await (await fetch('sons/' + f + '?v=' + (M.version || 1))).arrayBuffer(); return await decodeAudio(ctx, a); };
    const noms = [...M.boucles, ...M.coups];
    let idx = 0;
    const worker = async () => {
      while (idx < noms.length) {
        const n = noms[idx++];
        try {
          const b = await lire(n + '.mp3');
          this.buf[n] = M.boucles.includes(n) ? this.boucle(b) : b;
        } catch (e) {
          console.warn('son manquant : ' + n);
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    this.demarrer();
    this.pret = true; this.tPret = ctx.currentTime;
    if (typeof window !== 'undefined' && window.__wxDiag) {
      window.__wxDiag.audio = 'ok(' + Object.keys(this.buf).length + '/' + noms.length + ')';
    }
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.7, ctx.currentTime, 0.6);
    if (this.coach && !this.coach.loaded) this.coach.init();
  }

  // Rend un son parfaitement bouclable : la fin est fondue dans le début (les fichiers compressés ont toujours un petit blanc aux extrémités).
  boucle(b, xf = 0.32, rogne = 0.045) {
    const sr = b.sampleRate, a = Math.round(rogne * sr), X = Math.round(Math.min(xf, b.duration * 0.25) * sr), M = b.length - 2 * a, L = M - X;
    if (L < sr * 0.5) return b;
    const out = this.ctx.createBuffer(b.numberOfChannels, L, sr);
    for (let c = 0; c < b.numberOfChannels; c++) {
      const s = b.getChannelData(c), d = out.getChannelData(c);
      for (let i = 0; i < L; i++) d[i] = s[a + i];
      for (let i = 0; i < X; i++) { const t = i / X; d[i] = s[a + i] * Math.sqrt(t) + s[a + L + i] * Math.sqrt(1 - t); }
    }
    return out;
  }

  demarrer() {
    const ctx = this.ctx, M = this.manifeste;
    const piste = (nom, sortie) => {
      if (!this.buf[nom]) return null;
      const s = ctx.createBufferSource(); s.buffer = this.buf[nom]; s.loop = true;
      const g = ctx.createGain(); g.gain.value = 0;
      s.connect(g); g.connect(sortie); s.start(0, Math.random() * s.buffer.duration);
      return { s, g };
    };
    this.motLP = ctx.createBiquadFilter(); this.motLP.type = 'lowpass'; this.motLP.frequency.value = 2500; this.motLP.Q.value = 0.6;
    this.motG = ctx.createGain(); this.motG.gain.value = 0.62;
    this.motLP.connect(this.motG); this.motG.connect(this.monde);
    // hauteur réelle de chaque boucle : le générateur ne respecte pas un régime demandé, on se fie à la mesure
    this.moteurs = MOTEURS.map(n => ({ n, p: piste(n, this.motLP), f: (M.f0 && M.f0[n]) || HAUTEUR[n] })).filter(m => m.p).sort((x, y) => x.f - y.f);
    this.ralenti = piste('moteur_ralenti', this.motLP);
    this.vent = piste('vent_route', this.monde);
    this.amb = piste('ambiance', this.master);
    this.criss = piste('crissement', this.monde);
    this.racle = piste('raclement', this.monde);
    this.vap = piste('vapeur', this.monde);
    this.feu = piste('feu', this.monde);
  }

  // Un bruitage ponctuel. sortie : 'monde' (ralentit et s'étouffe avec le jeu) ou 'film'.
  play(nom, { gain = 1, rate = 1, pan = 0, sortie = 'monde', dans = 0 } = {}) {
    if (this.onReplaySound) this.onReplaySound(nom, gain, rate, pan, sortie, dans);
    const ctx = this.ctx, b = this.buf[nom];
    if (!ctx || !b || (ctx.state && ctx.state !== 'running')) return null;
    const s = ctx.createBufferSource(); s.buffer = b;
    const monde = sortie === 'monde';
    s.playbackRate.value = rate * (monde ? this.q() : 1);
    const g = ctx.createGain(); g.gain.value = gain;
    s.connect(g);
    let fin = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); fin = p; }
    fin.connect(monde ? this.monde : this.film);
    s.start(ctx.currentTime + dans);
    if (monde) { const a = { s, rate }; this.actifs.push(a); s.onended = () => { const i = this.actifs.indexOf(a); if (i >= 0) this.actifs.splice(i, 1); }; }
    return s;
  }
  q() { return 0.42 + 0.58 * this.slowVu; }
  un(base, n) { return `${base}_${1 + Math.floor(Math.random() * n)}`; }

  // Événements du module de crash : 'choc' (k de 0 à 1), 'frotte', 'tonneau'.
  event(kind, k = 0.5, pan = 0) {
    if (!this.pret) return;
    const t = this.ctx.currentTime, r = 0.92 + Math.random() * 0.16;
    const libre = (cle, ecart) => { if (t - (this.tCoup[cle] || -9) < ecart) return false; this.tCoup[cle] = t; return true; };
    // EXPLOSION : une voiture qui explose (k : force de 0 à 1). Le grondement reste net même au ralenti.
    if (kind === 'explosion') { if (libre('explosion', 0.5)) { this.play(this.un('explosion', 2), { gain: 0.7 + 0.5 * k, rate: 0.94 + Math.random() * 0.12, pan, sortie: 'film' }); this.play('debris', { gain: 0.5 * k, rate: 0.85, dans: 0.55 }); } return; }
    if (kind === 'frotte') { if (libre('frotte', 0.22)) this.play('choc_leger_2', { gain: 0.35 + 0.4 * k, rate: r, pan }); return; }
    if (kind === 'tonneau') { if (libre('tonneau', 0.18)) this.play(this.un('tonneau', 2), { gain: 0.5 + 0.5 * k, rate: r, pan }); return; }
    if (k >= 0.62) {
      if (!libre('fort', 0.30)) return;
      this.play(this.un('choc_fort', 3), { gain: 0.75 + 0.35 * k, rate: r, pan });
      this.play(this.un('verre', 2), { gain: 0.5 * k, rate: r, pan, dans: 0.06 + Math.random() * 0.1 });
      this.play('debris', { gain: 0.45 * k, rate: r, dans: 0.35 });
    } else if (k >= 0.30) {
      if (!libre('moyen', 0.16)) return;
      this.play(this.un('choc_moyen', 2), { gain: 0.55 + 0.6 * k, rate: r, pan });
      if (k > 0.45 && Math.random() < 0.6) this.play(this.un('verre', 2), { gain: 0.35 * k, rate: r, pan, dans: 0.05 });
    } else if (libre('leger', 0.12)) this.play(this.un('choc_leger', 2), { gain: 0.4 + 1.2 * k, rate: r, pan });
  }

  playVoiceBuffer(buf, { interrupt = false, onEnded = null } = {}) {
    const ctx = this.ctx;
    if (!this.pret || !this.voixOn || !ctx || (ctx.state && ctx.state !== 'running') || !buf) return null;
    const t = ctx.currentTime;
    if (this.curVoiceSrc) {
      if (!interrupt && t < this.voixFin) return null;
      const oldSrc = this.curVoiceSrc;
      const oldGain = this.curVoiceGain;
      const oldEnd = this.curVoiceOnEnded;
      this.curVoiceSrc = null;
      this.curVoiceGain = null;
      this.curVoiceOnEnded = null;
      if (oldGain) {
        oldGain.gain.cancelScheduledValues(t);
        oldGain.gain.setValueAtTime(oldGain.gain.value, t);
        oldGain.gain.linearRampToValueAtTime(0, t + 0.12);
      }
      try { oldSrc.stop(t + 0.13); } catch { /* déjà arrêté */ }
      if (oldEnd) oldEnd(true);
    }

    const vg = ctx.createGain();
    vg.gain.setValueAtTime(1, t);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(vg);
    vg.connect(this.voixIn);
    s.start(t);

    let settled = false;
    const finish = (interrupted) => {
      if (settled) return;
      settled = true;
      if (onEnded) onEnded(!!interrupted);
    };

    this.curVoiceSrc = s;
    this.curVoiceGain = vg;
    this.curVoiceOnEnded = finish;
    s.onended = () => {
      if (this.curVoiceSrc === s) {
        this.curVoiceSrc = null;
        this.curVoiceGain = null;
        this.curVoiceOnEnded = null;
      }
      finish(false);
    };

    const dur = buf.duration;
    this.voixFin = t + dur;
    this.voixLibre = t + dur + 2.2;
    this.voixProchaine = this.voixLibre + 6;
    this.derniereVoix = this.voixLibre;
    this.monde.gain.cancelScheduledValues(t);
    this.monde.gain.setTargetAtTime(0.5, t, 0.10);
    this.monde.gain.setTargetAtTime(1, t + dur, 0.35);
    return { startTime: t, duration: dur };
  }

  playVoiceUrl(path, { duration = 4, interrupt = false, onEnded = null, onStart = null } = {}) {
    if (!this.voixOn || this.muted || !path || typeof window === 'undefined' || typeof window.__wxPlayVoice !== 'function') {
      return null;
    }
    const nowSec = (this.ctx && typeof this.ctx.currentTime === 'number') ? this.ctx.currentTime : performance.now() / 1000;
    if (this.curVoiceSrc) {
      if (!interrupt && nowSec < this.voixFin) return null;
      const oldSrc = this.curVoiceSrc;
      this.curVoiceSrc = null;
      this.curVoiceGain = null;
      this.curVoiceOnEnded = null;
      try { if (oldSrc.stop) oldSrc.stop(); } catch (_) {}
    }

    if (this.radioEl && !this.muted) {
      try { this.radioEl.volume = 0.25; } catch (_) {}
    }
    if (this.ctx && this.monde) {
      const t = this.ctx.currentTime;
      this.monde.gain.cancelScheduledValues(t);
      this.monde.gain.setTargetAtTime(0.5, t, 0.10);
    }

    let settled = false;
    let handle = null;
    const finish = (interrupted) => {
      if (settled) return;
      settled = true;
      if (this.curVoiceSrc === handle) {
        this.curVoiceSrc = null;
        this.curVoiceGain = null;
        this.curVoiceOnEnded = null;
      }
      if (this.radioEl) {
        try { this.radioEl.volume = this.muted ? 0 : 1; } catch (_) {}
      }
      if (this.ctx && this.monde) {
        const t = this.ctx.currentTime;
        this.monde.gain.setTargetAtTime(1, t, 0.35);
      }
      if (onEnded) onEnded(!!interrupted);
    };

    handle = window.__wxPlayVoice(path, {
      volume: 1,
      duration,
      onStart,
      onEnded: finish
    });
    if (!handle) {
      if (this.radioEl) {
        try { this.radioEl.volume = this.muted ? 0 : 1; } catch (_) {}
      }
      return null;
    }

    this.curVoiceSrc = handle;
    this.curVoiceOnEnded = finish;
    const dur = handle.duration || duration || 4;
    this.voixFin = nowSec + dur;
    this.voixLibre = nowSec + dur + 2.2;
    this.voixProchaine = this.voixLibre + 6;
    this.derniereVoix = this.voixLibre;
    return { startTime: nowSec, duration: dur };
  }

  // Conservé en compatibilité ascendante : toutes les répliques passent désormais par CoachDirector.
  say() { return false; }

  update(dt, p, gas, brake = 0) {
    const sl = this.slow === undefined ? 1 : this.slow;
    const tNow = (this.ctx && typeof this.ctx.currentTime === 'number') ? this.ctx.currentTime : performance.now() / 1000;
    if (this.radioEl) {
      if (this.radioG) this.radioG.gain.setTargetAtTime(this.radioOn ? 0.86 * (tNow < this.voixFin ? 0.30 : 1) * (0.7 + 0.3 * sl) : 0, tNow, 0.18);
      if (this.radioLP) this.radioLP.frequency.setTargetAtTime(sl < 0.98 ? 700 + 9000 * sl * sl : 14000, tNow, 0.1);
      const rr = Math.round((0.55 + 0.45 * sl) * 50) / 50;
      if (rr !== this.radioRate) { this.radioRate = rr; try { this.radioEl.playbackRate = rr; } catch (e) { /* rien */ } }
    }
    const ctx = this.ctx;
    if (!ctx || (ctx.state && ctx.state !== 'running') || !this.pret) return;
    const t = ctx.currentTime, v = p.v;
    // --- ralenti : tout le monde sonore descend et s'étouffe, avec un effet de film à l'entrée et à la sortie
    if (sl < 0.6 && this.slowVu >= 0.6) this.play('ralenti_entree', { gain: 0.8, sortie: 'film' });
    if (sl > 0.8 && this.slowVu <= 0.8) this.play('ralenti_sortie', { gain: 0.45, sortie: 'film' });
    this.slowVu = sl;
    const q = this.q();
    this.mondeLP.frequency.setTargetAtTime(sl < 0.98 ? 500 + 9000 * sl * sl : 20000, t, 0.08);
    for (const a of this.actifs) a.s.playbackRate.setTargetAtTime(a.rate * q, t, 0.05);
    // --- moteur : régime tiré de la vitesse et du rapport
    const gears = [0, 17, 31, 47, 76];
    let gi = 0;
    while (gi < 3 && v > gears[gi + 1]) gi++;
    const frac = clamp((v - gears[gi]) / (gears[gi + 1] - gears[gi]), 0, 1);
    const cible = v < 0.8 ? 880 + gas * 900 : (gi === 0 ? 1100 : 2300) + frac * (gi === 0 ? 5200 : 4000) + gas * 250;
    this.rpm += (cible - this.rpm) * (1 - Math.exp(-dt * (cible < this.rpm ? 7 : 11)));
    const chargeCible = brake > 0 ? 0 : (gas > 0 ? 1 : (v > 2 ? 0.34 : 0.12));
    const avant = this.charge;
    this.charge += (chargeCible - this.charge) * (1 - Math.exp(-dt * 9));
    if (gi !== this.rapport) { this.rapport = gi; this.motG.gain.setValueAtTime(0.32, t); this.motG.gain.setTargetAtTime(0.62, t + 0.05, 0.09); }
    // pétarade quand on lâche les gaz à haut régime
    if (avant > 0.8 && chargeCible < 0.5 && this.rpm > 4200 && t - this.tPet > 4 && Math.random() < 0.6) { this.tPet = t; this.play('petarade', { gain: 0.5, dans: 0.12 }); if (this.coach) { this.tCoachRev = t; this.coach.onBackfire(); } }
    else if (avant > 0.7 && chargeCible < 0.5 && v > 24 && t - this.tCoachRev > 4) { this.tCoachRev = t; if (this.coach) this.coach.onBackfire(); }
    // hauteur voulue : elle monte avec le régime, d'environ 95 Hz au ralenti à 420 Hz en haut du compte-tours
    const cible2 = 95 * Math.pow(clamp(this.rpm, 600, 7000) / 900, 0.765);
    const E = this.moteurs, lr = Math.log(cible2);
    const wR = this.ralenti ? clamp(1 - v / 5, 0, 1) * (1 - 0.75 * this.charge) : 0;
    if (this.ralenti) { this.ralenti.g.gain.setTargetAtTime(wR * 0.9, t, 0.08); this.ralenti.s.playbackRate.setTargetAtTime(clamp(0.94 + (this.rpm - 880) / 2600, 0.9, 1.45) * q, t, 0.05); }
    for (let i = 0; i < E.length; i++) {
      const l0 = Math.log(E[i].f), bas = i > 0 ? Math.log(E[i - 1].f) : -1e9, haut = i < E.length - 1 ? Math.log(E[i + 1].f) : 1e9;
      let w = lr <= l0 ? (i === 0 ? 1 : clamp((lr - bas) / (l0 - bas), 0, 1)) : (i === E.length - 1 ? 1 : clamp((haut - lr) / (haut - l0), 0, 1));
      w = Math.sqrt(w) * (1 - 0.85 * wR);
      E[i].p.g.gain.setTargetAtTime(w * (0.42 + 0.58 * this.charge), t, 0.05);
      E[i].p.s.playbackRate.setTargetAtTime(clamp(cible2 / E[i].f, 0.55, 1.95) * q, t, 0.045);
    }
    this.motLP.frequency.setTargetAtTime(1100 + this.charge * 9500 + frac * 2500, t, 0.07);
    // --- route, vent, bord de mer
    const k = Math.min(1, v / 72);
    if (this.vent) { this.vent.g.gain.setTargetAtTime(Math.pow(k, 1.5) * 0.46, t, 0.2); this.vent.s.playbackRate.setTargetAtTime((0.75 + 0.5 * k) * q, t, 0.2); }
    if (this.amb) this.amb.g.gain.setTargetAtTime(0.40 * (1 - 0.62 * k), t, 0.5);
    const glisse = Math.max(clamp((p.scrape || 0) * 0.07, 0, 0.3), brake > 0.5 && v > 12 ? 0.32 * Math.min(1, v / 30) : 0, this.skid || 0);
    if (this.criss) { this.criss.g.gain.setTargetAtTime(glisse, t, 0.06); this.criss.s.playbackRate.setTargetAtTime((0.9 + 0.25 * k) * q, t, 0.1); }
    if (this.racle) { this.racle.g.gain.setTargetAtTime(clamp(this.grind || 0, 0, 1) * 0.8, t, 0.06); this.racle.s.playbackRate.setTargetAtTime(q, t, 0.1); }
    if (this.vap) this.vap.g.gain.setTargetAtTime(clamp(this.steam || 0, 0, 1) * 0.5, t, 0.3);
    if (this.feu) { this.feu.g.gain.setTargetAtTime(clamp(this.fire || 0, 0, 1) * 0.7, t, 0.25); this.feu.s.playbackRate.setTargetAtTime(q, t, 0.1); }      // FEU : une épave qui brûle (niveau posé par le module de crash)
    // --- les autres voitures qu'on croise ou qu'on double : un souffle qui passe du bon côté
    const W = this.world;
    let frole = false, froleCar = null, coachNearMiss = null;
    if (W && W.traffic) for (const c of W.traffic) {
      const ds = c.s - p.s, d0 = c._ds;
      c._ds = ds;
      if (d0 === undefined || (d0 > 0) === (ds > 0) || Math.abs(ds) > 12 || c.body) continue;
      const dd = c.d - p.d, dv = Math.abs(v - c.cur * c.dir);
      if (Math.abs(dd) > 6 || dv < 9) continue;
      this.play(this.un('passage', 2), { gain: clamp(dv / 70, 0.15, 0.8) * clamp(1.4 - Math.abs(dd) / 5, 0.3, 1), rate: clamp(0.8 + dv / 90, 0.8, 1.5), pan: clamp(dd / 3, -1, 1) });
      if (Math.abs(dd) < 2.35 && dv > 16) { frole = true; froleCar = c; }
      if (!coachNearMiss && Math.abs(dd) < 2.8 && dv > 9.5) coachNearMiss = c;
    }
    // --- les conducteurs bloqués derrière un accident s'impatientent
    if (W && W.traffic && t - (this.tKlaxon || 0) > 2.5) for (const c of W.traffic) {
      if (c.body || c.cur > 1.2 || c.v < 5 || Math.abs(c.s - p.s) > 45) continue;
      if (Math.random() < 0.012) { this.tKlaxon = t; this.play(this.un('klaxon', 2), { gain: clamp(0.5 - Math.abs(c.s - p.s) / 110, 0.12, 0.5), rate: 0.92 + Math.random() * 0.2, pan: clamp((c.d - p.d) / 4, -1, 1) }); if (this.coach) this.coach.onKlaxon(); break; }
    }
    if (this.voixOn && this.coach && (froleCar || coachNearMiss) && this.slowVu > 0.95) {
      const nc = froleCar || coachNearMiss;
      this.coach.onNearMiss(nc.shape, nc.dir);
    }
    this.vPrec = v;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.1);
    if (m && typeof window !== 'undefined' && typeof window.__wxStopVoice === 'function') {
      window.__wxStopVoice(true);
    }
    if (this.radioEl) {
      try { this.radioEl.volume = m ? 0 : (this.curVoiceSrc ? 0.25 : 1); } catch (_) {}
    }
  }
  getRecordStream() {
    if (!this.ctx || !this.comp || typeof this.ctx.createMediaStreamDestination !== 'function') return null;
    if (!this.recDest) {
      this.recDest = this.ctx.createMediaStreamDestination();
      this.comp.connect(this.recDest);
    }
    return this.recDest.stream;
  }
  suspend() { if (this.ctx && (!this.ctx.state || this.ctx.state === 'running') && typeof this.ctx.suspend === 'function') { try { this.ctx.suspend(); } catch {} } if (this.radioEl) this.radioEl.pause(); }
  resume() { if (this.ctx && (!this.ctx.state || this.ctx.state === 'suspended') && !this.muted && typeof this.ctx.resume === 'function') { try { this.ctx.resume(); } catch {} } if (this.radioEl && this.radioOn) { const p = this.radioEl.play(); if (p && p.catch) p.catch(() => {}); } }
}
