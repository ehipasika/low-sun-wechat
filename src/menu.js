// 首页主菜单系统「文明驾驶.车祸警示录」：
// - 01 关卡选择 / 02 模式选择（车祸模拟 vs 绝对安全）/ 03 天梯排名（S1 全球排位前瞻 + 本机/云端 Top10）
// - 后台 3D WebGL 车祸实时演算导演：4 套高冲击事故剧本循环切换 + 相机右偏构图 + 动态模糊强度调控

import { JCT } from './world.js';

export const STAGES = [
  {
    id: 'qilou',
    code: 'STAGE 01',
    num: '01',
    name: '长堤骑楼街',
    subtitle: '岭南霓虹夜色 · 街区热身',
    s0: 40,
    d0: 1.95,
    cruise: 21,
    stars: '★★☆☆☆',
    tag: '街区热身',
    km: '0.0 KM',
    desc: '穿梭岭南骑楼霓虹招牌与广式大排档外摆之间，车流平缓，适合熟悉君安驾校经典桑塔纳教练车转向与制动节奏。',
  },
  {
    id: 'tianzi',
    code: 'STAGE 02',
    num: '02',
    name: '天字大码头',
    subtitle: '沿江麻石长堤 · 破栏飞江',
    s0: 380,
    d0: 5.45,
    cruise: 26,
    stars: '★★★☆☆',
    tag: '破栏飞江',
    km: '0.4 KM',
    desc: '紧贴沿江麻石栏杆疾驰逼近重檐绿瓦天字码头与珠江夜游画舫，稍有偏航即可撞碎石栏飞入航道。',
  },
  {
    id: 'haizhu',
    code: 'STAGE 03',
    num: '03',
    name: '海珠桥十字劫',
    subtitle: '钢桁架跨江口 · 连环冲撞',
    s0: 780,
    d0: 1.95,
    cruise: 30,
    stars: '★★★★☆',
    tag: '连环冲撞',
    km: '0.8 KM',
    desc: '高速急弯直插海珠钢桁架大桥红绿灯十字路口，横向过江车流密集交汇，T字连环大车祸一触即发。',
  },
  {
    id: 'customs',
    code: 'STAGE 04',
    num: '04',
    name: '粤海关晚高峰',
    subtitle: '大钟楼走廊 · 极限车流',
    s0: 1680,
    d0: 1.95,
    cruise: 35,
    stars: '★★★★★',
    tag: '极限车流',
    km: '1.7 KM',
    desc: '大钟楼与沿江宾馆繁华走廊，高巡航车速叠加双向密集车流，挑战极限闪避或冲击千万级赔偿纪录。',
  },
];

const LADDER_TIERS = [
  { name: '青铜 · 实习司机', range: '0 - 10万', cls: 't1' },
  { name: '白银 · 违章常客', range: '10万 - 50万', cls: 't2' },
  { name: '黄金 · 路怒先锋', range: '50万 - 200万', cls: 't3' },
  { name: '铂金 · 保险克星', range: '200万 - 800万', cls: 't4' },
  { name: '传奇 · 车祸警示录', range: '800万+', cls: 't5' },
];

const SCENARIOS = [
  {
    id: 'haizhu_tbone',
    label: '海珠桥十字路口 · T字连环冲撞',
    s0: 882,
    d0: 1.95,
    v0: 42,
    setup(world) {
      // 将海珠桥十字路口 (s = 960) 切至横向绿灯相位，让横穿车流涌入路心
      const j = 1;
      world.tFeu += ((16.0 - (world.tFeu + j * 7.3)) % 26 + 26) % 26;
      world.cross.push(
        { j, dir: 1, s: JCT - 1.75, d: -5.2, v: 13.5, cur: 13.5, yaw: Math.PI / 2, paint: 0, shape: 0, wheel: 0, cross: 1 },
        { j, dir: -1, s: JCT + 1.75, d: 6.4, v: 14.0, cur: 14.0, yaw: -Math.PI / 2, paint: 3, shape: 2, wheel: 0, cross: 1 },
        { j, dir: 1, s: JCT - 1.75, d: -15.5, v: 15.0, cur: 15.0, yaw: Math.PI / 2, paint: 2, shape: 1, wheel: 0, cross: 1 }
      );
      world.traffic.push(
        { s: 938, d: 5.45, lane: 1, v: 14, cur: 14, dir: 1, paint: 1, shape: 0, wheel: 0 },
        { s: 948, d: 1.95, lane: 0, v: 9, cur: 9, dir: 1, paint: 4, shape: 3, wheel: 0 }
      );
    },
    steer(world, t) {
      const target = t < 0.7 ? 1.95 : 2.35;
      return clamp((target - world.p.d) * 0.35 - world.p.yaw * 3.0, -1, 1);
    },
  },
  {
    id: 'headon_neon',
    label: '长堤霓虹大道 · 逆行迎头对撞',
    s0: 155,
    d0: 1.4,
    v0: 44,
    setup(world) {
      world.traffic.push(
        { s: 208, d: -1.95, lane: -1, v: 23, cur: 23, dir: -1, paint: 1, shape: 0, wheel: 0 },
        { s: 232, d: -1.95, lane: -1, v: 24, cur: 24, dir: -1, paint: 2, shape: 2, wheel: 0 },
        { s: 196, d: 1.95, lane: 0, v: 16, cur: 16, dir: 1, paint: 5, shape: 1, wheel: 0 }
      );
    },
    steer(world) {
      return clamp((-1.95 - world.p.d) * 0.42 - world.p.yaw * 2.8, -1, 1);
    },
  },
  {
    id: 'pileup_rear',
    label: '天字码头路段 · 高速连环追尾',
    s0: 450,
    d0: 3.1,
    v0: 46,
    setup(world) {
      world.traffic.push(
        { s: 492, d: 1.95, lane: 0, v: 13, cur: 13, dir: 1, paint: 0, shape: 0, wheel: 0 },
        { s: 500, d: 5.45, lane: 1, v: 14, cur: 14, dir: 1, paint: 3, shape: 1, wheel: 0 },
        { s: 511, d: 1.95, lane: 0, v: 12, cur: 12, dir: 1, paint: 2, shape: 2, wheel: 0 },
        { s: 522, d: 5.45, lane: 1, v: 15, cur: 15, dir: 1, paint: 4, shape: 3, wheel: 0 }
      );
    },
    steer(world, t) {
      const target = t < 0.45 ? 2.55 : 2.35;
      return clamp((target - world.p.d) * 0.36 - world.p.yaw * 2.8, -1, 1);
    },
  },
  {
    id: 'qilou_parked',
    label: '老城骑楼廊下 · 失控撞碎招牌',
    s0: 245,
    d0: -0.9,
    v0: 42,
    setup(world) {
      world.traffic.push(
        { s: 282, d: -1.95, lane: -1, v: 20, cur: 20, dir: -1, paint: 6, shape: 1, wheel: 0 }
      );
    },
    steer(world, t) {
      const target = t < 0.25 ? -2.2 : -7.8;
      return clamp((target - world.p.d) * 0.38 - world.p.yaw * 2.5, -1, 1);
    },
  },
];

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const fmt = (n) => Math.round(Math.abs(n)).toLocaleString('zh-CN');
const esc = (s) => String(s || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

function safeGet(store, key, defVal) {
  try {
    const v = store.getItem(key);
    return v === null ? defVal : v;
  } catch {
    return defVal;
  }
}

function safeSet(store, key, val) {
  try { store.setItem(key, val); } catch { /* 存储不可用 */ }
}

export class MenuController {
  constructor({ root, world, crash, score, resetStageState, onStartGame, onToggleAudio, initialMode = 'crash' }) {
    this.root = root;
    this.world = world;
    this.crash = crash;
    this.score = score;
    this.resetStageState = resetStageState;
    this.onStartGame = onStartGame;
    this.onToggleAudio = onToggleAudio;

    const savedStage = safeGet(sessionStorage, 'lowsun.stage', 'qilou');
    this.selectedStageId = STAGES.some(s => s.id === savedStage) ? savedStage : 'qilou';
    const savedMode = safeGet(sessionStorage, 'lowsun.mode', '');
    this.selectedMode = (savedMode === 'crash' || savedMode === 'safe') ? savedMode : initialMode;

    this.activePanel = null; // null | 'levels' | 'ladder'
    this.isOpen = false;
    this.audioOn = false;

    this.scenarioIdx = 0;
    this.scenarioTimer = 0;
    this.postImpactTimer = 0;
    this.remisesBase = crash.stats.remises || 0;
    this.peakG = 0;

    // 动态模糊状态
    this.blurFade = 0;
    this.shockBlur = 0;
    this.prevFwd = null;
    this.blurDir = [0.025, 0.008];
    this.telTimer = 0;
    this._tA = {};

    this.buildDOM();
  }

  get selectedStage() {
    return STAGES.find(s => s.id === this.selectedStageId) || STAGES[0];
  }

  buildDOM() {
    if (!this.root) return;
    this.root.innerHTML = `
      <div class="hm-bg-vignette"></div>
      <div class="hm-hazard-top"></div>

      <header class="hm-topbar">
        <div class="hm-live-pill">
          <span class="hm-rec-dot"></span>
          <span class="hm-live-tag">WEBGL2 实景演算</span>
          <span class="hm-live-sep">//</span>
          <span id="hm-scene-name" class="hm-live-scene">海珠桥十字路口 · T字连环冲撞</span>
        </div>
        <div class="hm-top-actions">
          <div class="hm-telemetry" id="hm-telemetry">
            <span>车速 <b id="hm-speed">148</b> KM/H</span>
            <span>冲击 <b id="hm-peak-g">0.0</b> G</span>
            <span>动态模糊 <b id="hm-blur-val">ON</b></span>
          </div>
          <button type="button" class="hm-chip-btn" id="hm-nextdemo" title="切换事故现场">↻ 切换事故现场</button>
          <button type="button" class="hm-chip-btn" id="hm-audiobtn" title="开启或关闭菜单环境音效">🔇 环境音效：关</button>
        </div>
      </header>

      <main class="hm-layout">
        <section class="hm-col">
          <div class="hm-masthead">
            <div class="hm-eyebrow">
              <span class="hm-warn-badge">CAUTION // 交通安全警示档案</span>
              <span class="hm-year">GUANGZHOU · 1994</span>
            </div>
            <h1 class="hm-title" aria-label="文明驾驶.车祸警示录">
              <span class="hm-title-civil">文明驾驶</span><span class="hm-title-dot">.</span><span class="hm-title-apoc" data-text="车祸警示录">车祸警示录</span>
            </h1>
            <p class="hm-tagline">一念遵章平安路 · 一脚油门赔偿榜</p>
          </div>

          <nav class="hm-nav" aria-label="主菜单">
            <button type="button" class="hm-blade" data-blade="levels">
              <span class="hm-num">01</span>
              <span class="hm-blade-body">
                <span class="hm-blade-top"><b>关卡选择</b><em>STAGE SELECT</em></span>
                <span class="hm-blade-sub" id="hm-blade-stage-sub">STAGE 01 · 长堤骑楼街 ★★☆☆☆</span>
              </span>
              <span class="hm-blade-arrow">›</span>
            </button>

            <div class="hm-blade hm-blade-mode" data-blade="mode">
              <span class="hm-num">02</span>
              <div class="hm-blade-body">
                <div class="hm-blade-top"><b>模式选择</b><em>COLLISION TOGGLE</em></div>
                <div class="hm-mode-switch" role="group" aria-label="驾驶碰撞模式">
                  <button type="button" class="hm-mode-pill" data-mode-pick="crash">
                    <span class="hm-mp-title">车祸模拟</span>
                    <span class="hm-mp-desc">开启碰撞损毁 · 慢镜特写</span>
                  </button>
                  <button type="button" class="hm-mode-pill" data-mode-pick="safe">
                    <span class="hm-mp-title">绝对安全</span>
                    <span class="hm-mp-desc">关闭碰撞 · 绿波防撞巡航</span>
                  </button>
                </div>
              </div>
            </div>

            <button type="button" class="hm-blade" data-blade="ladder">
              <span class="hm-num">03</span>
              <span class="hm-blade-body">
                <span class="hm-blade-top"><b>天梯排名</b><em>GLOBAL LADDER</em></span>
                <span class="hm-blade-sub" id="hm-blade-ladder-sub">S1 玩家排位筹备中 · 本机纪录预览</span>
              </span>
              <span class="hm-blade-arrow">›</span>
            </button>
          </nav>

          <div class="hm-cta-wrap">
            <button type="button" class="hm-launch" id="hm-launch">
              <span class="hm-launch-main">立即发车 · 开始驾驶 <span class="hm-launch-tri">▶</span></span>
              <span class="hm-launch-sub" id="hm-launch-sub">长堤骑楼街 · 车祸模拟模式 · 按 ENTER 快速出发</span>
            </button>
          </div>
        </section>

        <aside class="hm-drawer" id="hm-drawer" aria-hidden="true"></aside>
      </main>

      <footer class="hm-footer">
        <span>键盘：方向键 / WASD 驾驶 · 空格 刹车 · C 随时切换碰撞模式 · R 切歌 · ESC 返回本页</span>
        <span class="hm-footer-right">3D WEBGL2 REALTIME PHYSICS &amp; MOTION BLUR</span>
      </footer>
    `;

    this.els = {
      sceneName: this.root.querySelector('#hm-scene-name'),
      speed: this.root.querySelector('#hm-speed'),
      peakG: this.root.querySelector('#hm-peak-g'),
      blurVal: this.root.querySelector('#hm-blur-val'),
      audioBtn: this.root.querySelector('#hm-audiobtn'),
      nextBtn: this.root.querySelector('#hm-nextdemo'),
      stageSub: this.root.querySelector('#hm-blade-stage-sub'),
      ladderSub: this.root.querySelector('#hm-blade-ladder-sub'),
      launchBtn: this.root.querySelector('#hm-launch'),
      launchSub: this.root.querySelector('#hm-launch-sub'),
      drawer: this.root.querySelector('#hm-drawer'),
      levelsBlade: this.root.querySelector('[data-blade="levels"]'),
      ladderBlade: this.root.querySelector('[data-blade="ladder"]'),
      modePills: [...this.root.querySelectorAll('[data-mode-pick]')],
    };

    // 事件隔离：阻止画布接管菜单上的点击或指针操作
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'click']) {
      this.root.addEventListener(ev, (e) => e.stopPropagation());
    }

    this.els.levelsBlade.addEventListener('click', () => this.togglePanel('levels'));
    this.els.ladderBlade.addEventListener('click', () => this.togglePanel('ladder'));

    for (const pill of this.els.modePills) {
      pill.addEventListener('click', () => {
        this.setSelectedMode(pill.getAttribute('data-mode-pick'));
      });
    }

    this.els.audioBtn.addEventListener('click', () => {
      this.audioOn = !this.audioOn;
      this.els.audioBtn.textContent = this.audioOn ? '🔊 环境音效：开' : '🔇 环境音效：关';
      this.els.audioBtn.classList.toggle('on', this.audioOn);
      if (this.onToggleAudio) this.onToggleAudio(this.audioOn);
    });

    this.els.nextBtn.addEventListener('click', () => {
      this.startScenario((this.scenarioIdx + 1) % SCENARIOS.length);
    });

    this.els.launchBtn.addEventListener('click', () => this.launch());

    this.els.drawer.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-hm-close]');
      if (closeBtn) { this.setPanel(null); return; }

      const startStageBtn = e.target.closest('[data-stage-launch]');
      if (startStageBtn) {
        this.setSelectedStage(startStageBtn.getAttribute('data-stage-launch'));
        this.launch();
        return;
      }

      const stageCard = e.target.closest('[data-stage-id]');
      if (stageCard) {
        this.setSelectedStage(stageCard.getAttribute('data-stage-id'));
      }
    });

    this.refreshUI();
  }

  setSelectedStage(id) {
    if (!STAGES.some(s => s.id === id)) return;
    this.selectedStageId = id;
    safeSet(sessionStorage, 'lowsun.stage', id);
    this.refreshUI();
    if (this.activePanel === 'levels') this.renderDrawer();
  }

  setSelectedMode(mode) {
    if (mode !== 'crash' && mode !== 'safe') return;
    this.selectedMode = mode;
    safeSet(sessionStorage, 'lowsun.mode', mode);
    this.refreshUI();
  }

  syncModeFromGame(isCrashOn) {
    const mode = isCrashOn ? 'crash' : 'safe';
    if (this.selectedMode !== mode) {
      this.selectedMode = mode;
      safeSet(sessionStorage, 'lowsun.mode', mode);
      this.refreshUI();
    }
  }

  togglePanel(name) {
    this.setPanel(this.activePanel === name ? null : name);
  }

  setPanel(name) {
    this.activePanel = name;
    this.refreshUI();
    this.renderDrawer();
    if (name === 'ladder' && this.score && this.score.lireMonde) {
      this.score.lireMonde().then((list) => {
        if (list && this.isOpen && this.activePanel === 'ladder' && document.activeElement?.tagName !== 'INPUT') {
          this.renderDrawer();
        }
      });
    }
  }

  refreshUI() {
    if (!this.root) return;
    const st = this.selectedStage;
    const modeLabel = this.selectedMode === 'crash' ? '车祸模拟模式（开启碰撞）' : '绝对安全模式（关闭碰撞）';
    this.root.dataset.mode = this.selectedMode;
    this.els.stageSub.textContent = `${st.code} · ${st.name} ${st.stars}`;
    this.els.launchSub.textContent = `${st.name} · ${modeLabel} · 按 ENTER 快速出发`;

    const rec = this.score ? (this.score.record || 0) : 0;
    this.els.ladderSub.textContent = rec > 0
      ? `S1 天梯筹备中 · 本机单波最高 -${fmt(rec)}`
      : 'S1 全球玩家天梯筹备中 · 抢先查看赛制';

    this.els.levelsBlade.classList.toggle('active', this.activePanel === 'levels');
    this.els.ladderBlade.classList.toggle('active', this.activePanel === 'ladder');
    for (const pill of this.els.modePills) {
      pill.classList.toggle('on', pill.getAttribute('data-mode-pick') === this.selectedMode);
    }
    const open = !!this.activePanel;
    this.els.drawer.classList.toggle('on', open);
    this.els.drawer.setAttribute('aria-hidden', open ? 'false' : 'true');
  }

  renderDrawer() {
    if (!this.els?.drawer) return;
    if (!this.activePanel) {
      this.els.drawer.innerHTML = '';
      return;
    }

    if (this.activePanel === 'levels') {
      const cards = STAGES.map((st) => {
        const active = st.id === this.selectedStageId;
        return `
          <div class="hm-stage-card ${active ? 'on' : ''}" data-stage-id="${st.id}">
            <div class="hm-sc-head">
              <span class="hm-sc-code">${st.code} · ${st.km}</span>
              <span class="hm-sc-tag">${st.tag}</span>
            </div>
            <div class="hm-sc-name">${st.name}</div>
            <div class="hm-sc-meta"><span>${st.subtitle}</span><span class="hm-stars">${st.stars}</span></div>
            <p class="hm-sc-desc">${st.desc}</p>
            <div class="hm-sc-foot">
              <span>巡航 ${Math.round(st.cruise * 3.6)} KM/H</span>
              <button type="button" class="hm-sc-go" data-stage-launch="${st.id}">在此路段发车 ▶</button>
            </div>
          </div>
        `;
      }).join('');

      this.els.drawer.innerHTML = `
        <div class="hm-dw-head">
          <div>
            <span class="hm-dw-kicker">01 // STAGE SELECTION</span>
            <h2>选择事故多发路段</h2>
          </div>
          <button type="button" class="hm-dw-close" data-hm-close aria-label="关闭">✕</button>
        </div>
        <div class="hm-stage-grid">${cards}</div>
      `;
      return;
    }

    if (this.activePanel === 'ladder') {
      const sc = this.score;
      const mondial = !!(sc && sc.monde && sc.monde.length);
      const list = (mondial ? sc.monde : (sc ? sc.top : [])) || [];
      const driverName = sc ? sc.nom : '车手100';
      const bestRec = sc ? (sc.record || 0) : 0;

      const tiersHtml = LADDER_TIERS.map(t => `<div class="hm-tier ${t.cls}"><b>${t.name}</b><span>${t.range}</span></div>`).join('');
      const rowsHtml = list.length
        ? list.slice(0, 8).map((x, idx) => {
            const name = mondial ? esc(x.n || '匿名车手') : (idx === 0 ? `${esc(driverName)} (本机)` : esc(driverName));
            const cars = (mondial ? x.c : x.a) || 0;
            const isMe = mondial && x.n === driverName;
            return `<li class="${isMe ? 'me' : ''}"><em>#${idx + 1}</em><b>-${fmt(x.s)}</b><span>${name}</span><i>毁车 ${cars}</i></li>`;
          }).join('')
        : '<li class="empty">尚无赔偿记录 —— 启动「车祸模拟」撞出一场大事故即可登榜！</li>';

      this.els.drawer.innerHTML = `
        <div class="hm-dw-head">
          <div>
            <span class="hm-dw-kicker">03 // SEASON 01 RANKED ROADMAP</span>
            <h2>天梯排名 · 全球赛区前瞻</h2>
          </div>
          <button type="button" class="hm-dw-close" data-hm-close aria-label="关闭">✕</button>
        </div>

        <div class="hm-ladder-future">
          <div class="hm-lf-top">
            <span class="hm-lf-badge">COMING SOON · S1 赛季「马路警示录」</span>
            <span class="hm-lf-status">实时全球玩家天梯建设中</span>
          </div>
          <p class="hm-lf-desc">未来将开放全服玩家实时积分排位：统计单局最高赔偿额、连环波及车辆数与「零事故文明里程」双榜单，并支持前十名事故慢镜回放观摩。</p>
          <div class="hm-tiers">${tiersHtml}</div>
        </div>

        <div class="hm-driver-bar">
          <label for="hm-driver-inp">车手代号</label>
          <input id="hm-driver-inp" maxlength="12" autocomplete="off" spellcheck="false" value="${esc(driverName)}">
          <div class="hm-driver-best">单波最高：<b>${bestRec > 0 ? '-' + fmt(bestRec) : '暂无'}</b></div>
        </div>

        <div class="hm-rank-preview">
          <div class="hm-rp-title">${mondial ? '当前云端前 8 赔偿榜单' : '当前本机前 8 赔偿预览'}</div>
          <ol class="hm-rank-list">${rowsHtml}</ol>
        </div>
      `;

      const inp = this.els.drawer.querySelector('#hm-driver-inp');
      if (inp && sc) {
        for (const ev of ['keydown', 'keyup', 'pointerdown', 'touchstart']) inp.addEventListener(ev, (e) => e.stopPropagation());
        const updateName = () => {
          const clean = inp.value.replace(/[^A-Za-z0-9\u4e00-\u9fff _.-]/g, '').slice(0, 12);
          if (clean !== inp.value) inp.value = clean;
          if (clean.trim().length >= 1) {
            sc.nom = clean.trim();
            safeSet(localStorage, 'lowsun.nom', sc.nom);
          }
        };
        inp.addEventListener('input', (e) => { if (!e.isComposing) updateName(); });
        inp.addEventListener('compositionend', updateName);
      }
    }
  }

  openMenu() {
    this.isOpen = true;
    this.blurFade = 1;
    this.shockBlur = 0;
    this.prevFwd = null;
    document.body.classList.add('menu-open');
    if (this.root) this.root.classList.add('on');
    this.setPanel(null);
    this.crash.setMode(true);
    this.startScenario(this.scenarioIdx);
  }

  closeMenu() {
    this.isOpen = false;
    this.activePanel = null;
    document.body.classList.remove('menu-open');
    if (this.root) this.root.classList.remove('on');
    this.refreshUI();
  }

  launch() {
    const stage = this.selectedStage;
    const mode = this.selectedMode;
    this.closeMenu();
    if (this.onStartGame) this.onStartGame({ stage, mode });
  }

  startScenario(idx) {
    this.scenarioIdx = ((idx % SCENARIOS.length) + SCENARIOS.length) % SCENARIOS.length;
    const sc = SCENARIOS[this.scenarioIdx];
    this.scenarioTimer = 0;
    this.postImpactTimer = 0;
    this.peakG = 0;
    this.shockBlur = 0.024;
    this.prevFwd = null;
    this.remisesBase = this.crash.stats.remises || 0;

    if (this.els?.sceneName) this.els.sceneName.textContent = sc.label;

    this.crash.setMode(true);
    this.resetStageState(sc.s0, sc.d0, sc.v0);
    this.world.p.v = sc.v0;
    if (sc.setup) sc.setup(this.world);
  }

  onShowcaseImpact(A, B, sev) {
    if (!this.isOpen) return;
    const pb = this.crash.pb;
    if (A === pb || B === pb || sev > 10) {
      this.shockBlur = Math.max(this.shockBlur, Math.min(0.072, 0.022 + sev * 0.0024));
      this.peakG = Math.max(this.peakG, Math.round(sev * 1.35 * 10) / 10);
    }
  }

  update(dtReal, dtGame) {
    if (!this.isOpen) return;
    this.blurFade = 1;
    this.scenarioTimer += dtGame;
    this.shockBlur *= Math.exp(-dtReal * 2.8);

    const sc = SCENARIOS[this.scenarioIdx];
    if (this.crash.playerDyn || this.crash.fadePhase) {
      this.postImpactTimer += dtReal;
      window.__input = { steer: 0, gas: 0, brake: 0 };
      const resetHappened = (this.crash.stats.remises || 0) !== this.remisesBase;
      if (resetHappened || this.crash.fade > 0.85 || this.postImpactTimer > 6.8) {
        this.startScenario((this.scenarioIdx + 1) % SCENARIOS.length);
      }
    } else {
      const steer = sc.steer ? sc.steer(this.world, this.scenarioTimer) : 0;
      window.__input = { steer, gas: 1, brake: 0 };
      if (this.scenarioTimer > 5.8) {
        this.startScenario((this.scenarioIdx + 1) % SCENARIOS.length);
      }
    }

    this.telTimer -= dtReal;
    if (this.telTimer <= 0 && this.els) {
      this.telTimer = 0.1;
      const kmh = Math.round(Math.hypot(this.world.p.v || 0, this.crash.playerDyn ? (this.crash.pb.vd || 0) : 0) * 3.6);
      if (this.els.speed) this.els.speed.textContent = String(kmh);
      if (this.els.peakG) this.els.peakG.textContent = this.peakG.toFixed(1);
      if (this.els.blurVal) this.els.blurVal.textContent = this.crash.cam.on ? '慢镜快门' : '高速拖影';
    }
  }

  updateTransition(dtReal) {
    if (this.isOpen) { this.blurFade = 1; return; }
    if (this.blurFade > 0) {
      this.blurFade = Math.max(0, this.blurFade - dtReal / 0.45);
      this.shockBlur *= Math.exp(-dtReal * 4.0);
    }
  }

  // 菜单未触发碰撞慢镜前：将相机置于左侧低位略向右前方构图，使跑车与碰撞中心落在屏幕右侧约 60% 区域
  applyShowcaseCamera(cam, world, time) {
    const p = world.p;
    const a = world.road.at(p.s, this._tA);
    const ox = world.origin.x, oz = world.origin.z;
    const camHeading = a.th + p.yaw * 0.25 + 0.08 + Math.sin(time * 0.7) * 0.025;
    const ch = Math.cos(camHeading), sh = Math.sin(camHeading);
    const targetD = p.d - 2.35;
    const back = 6.0;
    const bx = a.x + Math.cos(a.th) * targetD - ox;
    const bz = a.z - Math.sin(a.th) * targetD - oz;
    const px = bx - sh * back;
    const py = 1.52;
    const pz = bz - ch * back;

    const lookA = world.road.at(p.s + 16, this._tA);
    const lx = lookA.x + Math.cos(lookA.th) * (p.d + 1.9) - ox;
    const lz = lookA.z - Math.sin(lookA.th) * (p.d + 1.9) - oz;
    const ly = 0.85;

    let fx = lx - px, fy = ly - py, fz = lz - pz;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    cam.pos = [px, py, pz];
    cam.f = [fx, fy, fz];
  }

  getBlurUniforms(cam, world, crash) {
    if (this.blurFade <= 0.001) return { blur: 0, dx: 0, dy: 0 };

    const f = cam.f || [0, 0, 1];
    const r = cam.r || [1, 0, 0];
    const u = cam.u || [0, 1, 0];
    let dx = 0.02, dy = 0.004;
    if (this.prevFwd) {
      const dfx = f[0] - this.prevFwd[0];
      const dfy = f[1] - this.prevFwd[1];
      const dfz = f[2] - this.prevFwd[2];
      const panX = dfx * r[0] + dfy * r[1] + dfz * r[2];
      const panY = dfx * u[0] + dfy * u[1] + dfz * u[2];
      this.blurDir[0] += (clamp(panX * 4.5, -0.22, 0.22) - this.blurDir[0]) * 0.28;
      this.blurDir[1] += (clamp(panY * 4.5, -0.16, 0.16) - this.blurDir[1]) * 0.28;
      dx = this.blurDir[0];
      dy = this.blurDir[1];
    }
    this.prevFwd = [f[0], f[1], f[2]];

    const speed = crash.playerDyn ? Math.hypot(crash.pb.vs, crash.pb.vd) : (world.p.v || 0);
    const speedK = clamp(speed / 45, 0, 1.25);
    const camBoost = crash.cam.on ? 0.024 : 0.032;
    const blur = (camBoost + 0.022 * speedK + this.shockBlur) * this.blurFade;
    return { blur, dx, dy };
  }
}
