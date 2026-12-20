// Points du mode crash. Chaque choc rapporte selon sa violence ; chaque voiture de plus prise dans la même série
// monte le multiplicateur ; les tonneaux donnent un bonus. La série est encaissée quand tout se calme, puis on repart.
// Le module de crash prévient par crash.onImpact(A, B, violence, proche) ; tout le reste se lit ici.

const fmt = (n) => Math.round(Math.abs(n)).toLocaleString('zh-CN');
const fmtNeg = (n) => { const v = Math.round(Math.abs(n)); return v > 0 ? '-' + fmt(v) : '0'; };

export class Score {
  constructor({ crash, hud = true }) {
    this.crash = crash;
    this.total = 0; this.vu = 0;                 // total encaissé, total affiché (qui le rattrape)
    this.serie = null;                           // { pts, autos: Set, chocs, tours, calme, max }
    this.record = 0; this.meilleure = 0;
    this.roll0 = null; this.rollAcc = 0;
    this.pop = []; this.fin = 0;
    this.nSeries = 0;
    // partie en cours : tout repart de zéro à chaque voiture détruite
    this.partie = { autos: 0, objets: 0, tours: 0, series: 0, max: 0, maxMult: 1, items: {}, itemPts: {} };
    this.remVues = 0; this.onFin = null; this.top = [];
    this.payoutMult = 1.0;
    this.comboGraceSec = 2.4;
    this.policyFlatBonus = 0;
    try { this.top = JSON.parse(localStorage.getItem('lowsun.top') || '[]').filter(x => x && x.s > 0).slice(0, 100); } catch { this.top = []; }
    // classement mondial (fonction api/scores du site en ligne) : pseudo gardé sur l'appareil, modifiable dans le classement
    this.nom = '';
    try { this.nom = (localStorage.getItem('lowsun.nom') || '').slice(0, 12); } catch { /* rien */ }
    if (/^DRIVER\d{3}$/.test(this.nom)) { this.nom = '车手' + this.nom.slice(6); try { localStorage.setItem('lowsun.nom', this.nom); } catch { /* rien */ } }
    if (this.nom.length < 1) { this.nom = '车手' + (100 + Math.floor(Math.random() * 900)); try { localStorage.setItem('lowsun.nom', this.nom); } catch { /* rien */ } }
    this.monde = null;
    this.enLigne = !/^(localhost|127\.|192\.168\.)/.test(location.hostname) && location.protocol === 'https:';      // pas de classement mondial en local
    this.onEvent = null;                         // (nom) : 'choc_leger', 'choc_fort', 'tonneau', 'carambolage', 'record'
    try { this.record = +localStorage.getItem('lowsun.record') || 0; } catch { /* stockage indisponible */ }
    crash.onImpact = (A, B, sev, proche) => this.impact(A, B, sev, proche);
    this.el = hud ? { box: document.getElementById('score'), total: document.getElementById('sc-total'), serie: document.getElementById('sc-serie'),
      pts: document.getElementById('sc-pts'), mult: document.getElementById('sc-mult'), info: document.getElementById('sc-info'), pop: document.getElementById('sc-pop') } : null;
    if (this.el && !this.el.box) this.el = null;
    this.tAff = 0;
  }

  applyVehicleConfig(cfg) {
    this.payoutMult = (cfg && cfg.payoutMult) ? cfg.payoutMult : 1.0;
    this.comboGraceSec = (cfg && cfg.comboGraceSec) ? cfg.comboGraceSec : 2.4;
    this.policyFlatBonus = (cfg && cfg.policyFlatBonus) ? cfg.policyFlatBonus : 0;
  }

  get mult() { return this.serie ? Math.min(10, Math.max(1, this.serie.autos.size)) : 1; }

  impact(A, B, sev, proche) {
    const c = this.crash;
    if (!c.on || sev < 1.2) return;
    const pb = c.pb, joueur = A === pb || B === pb;
    // hors série, seul un choc du joueur ouvre le compteur ; ensuite tout ce qui se percute autour compte (carambolage)
    if (!this.serie) {
      if (!joueur) return;
      this.serie = { pts: 0, autos: new Set(), chocs: 0, tours: 0, calme: 0, max: 0 };
      this.tonVus = c.stats.tonneaux || 0;
      this.nSeries++;
    } else if (!joueur && !proche) return;
    const S = this.serie;
    S.calme = 0; S.chocs++; S.max = Math.max(S.max, sev);
    let nouvelles = 0;
    for (const X of [A, B]) if (X && X !== pb && !S.autos.has(X)) { S.autos.add(X); nouvelles++; }
    const m = this.mult;
    this.partie.maxMult = Math.max(this.partie.maxMult || 1, m);
    const base = Math.round(40 * Math.pow(sev, 1.5) / 10) * 10;
    let gain = Math.round(base * m * this.payoutMult);
    if (nouvelles) {
      gain += Math.round(1000 * S.autos.size * nouvelles * this.payoutMult);
      if (S.autos.size >= 2) this.dire(`连撞 ${S.autos.size} 车`, `×${m}`);
      if (S.autos.size === 3 && this.onEvent) this.onEvent('carambolage');
    }
    S.pts += gain;
    if (sev > 22 && joueur) this.dire('猛烈撞击', fmtNeg(Math.round(base * m * this.payoutMult)));
    if (joueur && this.onEvent) this.onEvent(sev > 16 ? 'choc_fort' : (sev < 7 ? 'choc_leger' : ''));
  }

  // Un objet du décor ou un passant percuté : il compte dans la série en cours (ou en ouvre une), avec le multiplicateur.
  casse(pts, label) {
    const c = this.crash;
    if (!c.on || !(pts > 0)) return 0;
    if (!this.serie) { this.serie = { pts: 0, autos: new Set(), chocs: 0, tours: 0, calme: 0, max: 0, objets: 0 }; this.nSeries++; this.tonVus = c.stats.tonneaux || 0; }
    const S = this.serie, g = Math.round(pts * this.mult * this.payoutMult);
    this.partie.maxMult = Math.max(this.partie.maxMult || 1, this.mult);
    if (label) {
      this.partie.items[label] = (this.partie.items[label] || 0) + 1;
      this.partie.itemPts[label] = (this.partie.itemPts[label] || 0) + g;
    }
    S.calme = 0; S.objets = (S.objets || 0) + 1; S.pts += g;
    if (label) this.dire(label, fmtNeg(g));
    return g;
  }

  dire(titre, detail) {
    this.pop.push({ titre, detail, t: 0 });
    if (this.pop.length > 3) this.pop.shift();
  }

  // dt réel (pas le temps ralenti du jeu)
  frame(dt) {
    const c = this.crash, S = this.serie;
    if (S) {
      // tonneaux : chaque voiture qui se retourne près du joueur (compteur du module de crash)
      const nt = c.stats.tonneaux || 0;
      if (this.tonVus === undefined) this.tonVus = nt;
      while (this.tonVus < nt) {
        this.tonVus++; S.tours++;
        const g = Math.round(1500 * this.mult * this.payoutMult); S.pts += g; S.calme = 0;
        this.dire(S.tours > 1 ? `连续翻滚 ${S.tours} 周` : '车身翻滚', fmtNeg(g));
        if (S.tours === 1 && this.onEvent) this.onEvent('tonneau');
      }
      S.calme += dt;
      if (S.calme > this.comboGraceSec && !c.playerDyn) this.encaisser();
    }
    // la voiture vient d'être remise sur la route : la partie est finie
    const rem = c.stats.remises || 0;
    if (rem !== this.remVues) { this.remVues = rem; this.finDePartie(); }
    for (const p of this.pop) p.t += dt;
    while (this.pop.length && this.pop[0].t > 2.2) this.pop.shift();
    if (this.fin > 0) this.fin -= dt;
    const cible = this.total + (S ? S.pts : 0);
    this.vu += (cible - this.vu) * (1 - Math.exp(-dt * 8));
    if (Math.abs(cible - this.vu) < 6) this.vu = cible;
    this.tAff -= dt;
    if (this.el && this.tAff <= 0) { this.tAff = 0.05; this.afficher(); }
  }

  encaisser() {
    const S = this.serie;
    this.serie = null; this.roll0 = null; this.rollAcc = 0;
    if (!S || S.pts <= 0) return;
    this.total += S.pts;
    const P = this.partie; P.autos += S.autos.size; P.objets += S.objets || 0; P.tours += S.tours; P.series++; P.max = Math.max(P.max, S.max);
    this.derniere = S; this.fin = 2.6;
    this.meilleure = Math.max(this.meilleure, S.pts);
    if (S.pts > this.record) { this.record = S.pts; try { localStorage.setItem('lowsun.record', String(S.pts)); } catch { /* rien */ } }
  }

  // Fin de partie : la voiture est détruite et remise sur la route. Le score est classé, le décompte s'affiche, tout repart de zéro.
  finalizeRound({ showLegacyToast = true, runOnFin = true } = {}) {
    if (this.serie) this.encaisser();
    const pts = Math.round(this.total), P = this.partie;
    const snap = {
      autos: P.autos,
      objets: P.objets,
      tours: P.tours,
      series: P.series,
      max: P.max,
      maxKmh: Math.round((P.max || 0) * 3.6),
      maxMult: P.maxMult || 1,
      items: { ...(P.items || {}) },
      itemPts: { ...(P.itemPts || {}) },
    };
    let rang = 0;
    if (pts > 0) {
      this.top.push({ s: pts, t: Date.now(), a: snap.autos, o: snap.objets });
      this.top.sort((x, y) => y.s - x.s);
      this.top.length = Math.min(this.top.length, 100);
      rang = this.top.findIndex(x => x.s === pts) + 1;
      try { localStorage.setItem('lowsun.top', JSON.stringify(this.top)); } catch { /* stockage indisponible */ }
    }
    const onlinePromise = pts > 0 ? this.envoyer(pts, snap.autos) : Promise.resolve(null);
    const f = document.getElementById('fin');
    if (showLegacyToast && f && pts > 0 && this.el) {
      const lignes = [];
      if (snap.autos) lignes.push(['撞毁车辆', `${snap.autos} 辆`]);
      if (snap.objets) lignes.push(['破坏物件', `${snap.objets} 件`]);
      if (snap.tours) lignes.push(['车身翻滚', `${snap.tours} 次`]);
      if (snap.max > 0) lignes.push(['最强撞击', snap.maxKmh + ' 公里/时']);
      f.innerHTML = '<div class="t">本局赔偿结算</div><div class="s"></div><div class="r"></div><div class="l"></div>';
      f.querySelector('.s').textContent = fmtNeg(pts);
      f.querySelector('.r').textContent = rang ? (rang === 1 ? '刷新个人最高赔偿纪录！' : `本机历史第 ${rang} 名（共 ${this.top.length} 局）`) : '';
      const l = f.querySelector('.l');
      for (const [k, v] of lignes) { const d = document.createElement('div'); d.innerHTML = '<span></span><b></b>'; d.firstChild.textContent = k; d.lastChild.textContent = v; l.appendChild(d); }
      f.classList.add('on'); clearTimeout(this.tFin); this.tFin = setTimeout(() => f.classList.remove('on'), 5200);
      const ligneRang = f.querySelector('.r'), local = ligneRang.textContent;
      onlinePromise.then((j) => { if (j && j.rang) ligneRang.textContent = `全球第 ${j.rang} 名 · ${this.nom}`; else if (j) ligneRang.textContent = local + ' · 暂未进入全球前 100'; });
    }
    this.derniere = null; this.fin = 0;
    if (this.el) this.el.serie.classList.remove('on', 'fin');
    this.total = 0; this.vu = 0;
    this.partie = { autos: 0, objets: 0, tours: 0, series: 0, max: 0, maxMult: 1, items: {}, itemPts: {} };
    if (runOnFin && this.onFin) this.onFin(pts, rang);
    if (this.onEvent && rang === 1 && pts > 0) this.onEvent('record');
    return {
      pts,
      rang,
      totalRuns: this.top.length,
      nom: this.nom,
      onlinePromise,
      ...snap,
    };
  }
  finDePartie() {
    return this.finalizeRound({ showLegacyToast: true, runOnFin: true });
  }

  // Envoie une partie au classement mondial ; sans réseau ou hors du site en ligne, on reste sur le classement de l'appareil.
  async envoyer(pts, autos) {
    if (!this.enLigne) return null;
    try {
      const r = await fetch('api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ n: this.nom, s: pts, c: autos }) });
      if (!r.ok) return null;
      const j = await r.json();
      if (j && j.top) this.monde = j.top;
      return j;
    } catch { return null; }
  }
  async lireMonde() {
    if (!this.enLigne) return null;
    try { const r = await fetch('api/scores'); if (!r.ok) return null; const j = await r.json(); this.monde = j.top || []; return this.monde; } catch { return null; }
  }

  // Classement : les 100 meilleures parties de tous les joueurs (ou, hors ligne, celles de cet appareil).
  classement(montrer) {
    const b = document.getElementById('top');
    if (!b) return;
    const voir = montrer === undefined ? !b.classList.contains('on') : montrer;
    if (voir) {
      const dessiner = (L, mondial) => {
        b.innerHTML = '<div class="t"></div><div class="n"><span>你的昵称</span><input maxlength="12" autocomplete="off" spellcheck="false"></div><ol></ol><div class="c">按 L 键或点击列表外关闭</div>';
        b.querySelector('.t').textContent = mondial ? '全球前 100 赔偿榜' : '本机前 100 赔偿榜';
        const inp = b.querySelector('input');
        inp.value = this.nom;
        for (const ev of ['keydown', 'keyup', 'pointerdown', 'touchstart']) inp.addEventListener(ev, (e) => e.stopPropagation());
        const majNom = () => {
          const v = inp.value.replace(/[^A-Za-z0-9\u4e00-\u9fff _.-]/g, '').slice(0, 12);
          if (v !== inp.value) inp.value = v;
          if (v.trim().length >= 1) { this.nom = v.trim(); try { localStorage.setItem('lowsun.nom', this.nom); } catch { /* rien */ } }
        };
        inp.addEventListener('input', (e) => { if (!e.isComposing) majNom(); });
        inp.addEventListener('compositionend', majNom);
        const ol = b.querySelector('ol');
        if (!L.length) { const li = document.createElement('li'); li.textContent = '暂无记录，快去撞点什么吧！'; li.className = 'v'; ol.appendChild(li); }
        L.forEach((x) => {
          const li = document.createElement('li'), d = new Date(x.t);
          li.innerHTML = '<b></b><i></i><span></span>'; li.firstChild.textContent = fmtNeg(x.s);
          li.children[1].textContent = mondial ? x.n : '';
          if (mondial && x.n === this.nom) li.className = 'moi';
          li.lastChild.textContent = `撞毁 ${(mondial ? x.c : x.a) || 0} 辆车 · ${d.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}`;
          ol.appendChild(li);
        });
      };
      if (this.monde) dessiner(this.monde, true); else dessiner(this.top, false);
      this.lireMonde().then((L) => { if (L && b.classList.contains('on') && document.activeElement !== b.querySelector('input')) dessiner(L, true); });
    }
    b.classList.toggle('on', voir);
  }

  afficher() {
    const e = this.el, c = this.crash, S = this.serie, D = this.fin > 0 ? this.derniere : null;
    const on = c.on;
    if (e.box.classList.contains('on') !== on) e.box.classList.toggle('on', on);
    if (!on) return;
    const t = fmtNeg(this.vu);
    if (e.total.textContent !== t) e.total.textContent = t;
    const actif = S || D;
    if (e.serie.classList.contains('on') !== !!actif) e.serie.classList.toggle('on', !!actif);
    e.serie.classList.toggle('fin', !S && !!D);
    if (actif) {
      const X = S || D, m = Math.min(10, Math.max(1, X.autos.size));
      e.pts.textContent = fmtNeg(X.pts);
      e.mult.textContent = m > 1 ? '×' + m : '';
      const bouts = [];
      if (X.autos.size) bouts.push(`${X.autos.size} 辆车`);
      if (X.tours) bouts.push(`${X.tours} 次翻滚`);
      if (X.objets) bouts.push(`破坏 ${X.objets} 件物品`);
      e.info.textContent = bouts.join(' · ');
    }
    const p = this.pop[this.pop.length - 1];
    const txt = p ? `${p.titre} ${p.detail}` : '';
    if (e.pop.textContent !== txt) { e.pop.textContent = txt; e.pop.classList.remove('on'); void e.pop.offsetWidth; if (txt) e.pop.classList.add('on'); }
  }

  etat() {
    const S = this.serie;
    return { total: this.total, serie: S ? S.pts : 0, mult: this.mult, autos: S ? S.autos.size : 0, tours: S ? S.tours : 0, series: this.nSeries, meilleure: this.meilleure, record: this.record };
  }
}
