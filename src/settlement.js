// 局末定损结算界面与慢镜头录制系统：
// - 拦截局末自动重开，以本局录制的车祸慢镜头视频作为全屏循环重播背景
// - 生成可保存/分享的高清「车祸定损赔偿单」PNG 海报（含实景定格抓拍、损毁清单、教练评语与红色全责印章）
// - 支持保存慢镜头高光视频（MP4 优先 / WebM 回退）及微信分享/保存引导

const fmt = (n) => Math.round(Math.abs(n)).toLocaleString('zh-CN');
const esc = (s) => String(s || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

function computeGrade(pts) {
  if (pts >= 250000) return { code: 'SSS', label: '保险连夜破产', color: '#ff2e55' };
  if (pts >= 100000) return { code: 'S', label: '整条街都赔哭', color: '#ff5722' };
  if (pts >= 40000) return { code: 'A', label: '吊销驾照警告', color: '#ffd43b' };
  if (pts >= 12000) return { code: 'B', label: '交警重点盯防', color: '#38bdf8' };
  if (pts > 0) return { code: 'C', label: '轻微刮蹭赔付', color: '#5eead4' };
  return { code: 'D', label: '离奇报废未撞车', color: '#94a3b8' };
}

function pickVideoFormat() {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    '',
  ];
  for (const mime of candidates) {
    try {
      if (!mime || (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime))) {
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        return { mime, ext };
      }
    } catch { /* 忽略探测异常 */ }
  }
  return null;
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth) {
  const chars = Array.from(String(text || ''));
  const lines = [];
  let cur = '';
  for (const ch of chars) {
    const test = cur + ch;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = ch;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export class SettlementController {
  constructor({ root, onRetry, onHome, onLeaderboard }) {
    this.root = root;
    this.onRetry = onRetry;
    this.onHome = onHome;
    this.onLeaderboard = onLeaderboard;

    this.isOpen = false;
    this.report = null;
    this.stage = null;
    this.claimId = '';

    // 教练本局代表性台词
    this.lastCoachQuote = '';
    this.bestReplayQuote = '';

    // 现场定格抓拍画布
    this.snapshotCanvas = document.createElement('canvas');
    this.snapshotCanvas.width = 768;
    this.snapshotCanvas.height = 432;
    this.hasSnapshot = false;
    this.wantSnapshot = false;
    this.snapshotDelay = -1;

    // 慢镜头视频录制状态
    this.recorder = null;
    this.recChunks = [];
    this.recStream = null;
    this.recStartAt = 0;
    this.recEndedPromise = null;
    this.wasInSlow = false;
    this.recoveryIdle = 0;

    this.videoBlob = null;
    this.videoUrl = '';
    this.videoExt = 'webm';
    this.videoMime = 'video/webm';
    this.videoDurationSec = 0;

    // 定损单 PNG 海报
    this.posterBlob = null;
    this.posterUrl = '';

    this.previewMuted = true;
    this.wechatModalKind = null; // null | 'poster' | 'video'

    this.buildDOM();
  }

  get hasVideoLoop() {
    return !!(this.videoUrl && this.videoBlob && this.videoBlob.size > 0);
  }

  buildDOM() {
    if (!this.root) return;
    this.root.innerHTML = `
      <video id="st-bg-video" class="st-bg-video" autoplay loop muted playsinline></video>
      <div class="st-bg-scrim"></div>
      <div class="st-hazard-top"></div>

      <header class="st-topbar">
        <div class="st-replay-pill">
          <span class="st-rec-dot"></span>
          <span id="st-bg-badge">正在封装本局车祸慢镜头录像…</span>
        </div>
        <div class="st-claim-meta">
          <span id="st-stage-badge">STAGE 01 · 长堤骑楼街</span>
          <span class="st-sep">//</span>
          <span id="st-claim-no">定损单号 NO.GZ1994-0001</span>
        </div>
      </header>

      <main class="st-main">
        <section class="st-panel st-claim-panel" aria-label="车祸定损赔偿单">
          <div class="st-panel-head">
            <div>
              <span class="st-kicker">TRAFFIC ACCIDENT CLAIM SHEET</span>
              <h2>车祸定损赔偿单</h2>
            </div>
            <div class="st-grade-badge" id="st-grade-badge">
              <b id="st-grade-code">S</b>
              <span id="st-grade-label">整条街都赔哭</span>
            </div>
          </div>

          <div class="st-amount-row">
            <div class="st-amount-block">
              <span class="st-amount-lbl">本局核定赔偿总额</span>
              <div class="st-amount-val" id="st-total-pts">-¥0</div>
              <div class="st-rank-line" id="st-rank-line">正在核算历史排位…</div>
            </div>
            <div class="st-stamp" aria-hidden="true">
              <span>广州沿江路</span>
              <b>全责定损</b>
              <span>不予理赔</span>
            </div>
          </div>

          <div class="st-kpi-grid" id="st-kpi-grid"></div>

          <div class="st-items-wrap">
            <div class="st-sub-title">损毁公共设施及街景明细</div>
            <div class="st-items-list" id="st-items-list"></div>
          </div>

          <div class="st-coach-quote" id="st-coach-quote">
            <b>冧SIR 定责评语</b>
            <p id="st-coach-text"></p>
          </div>

          <div class="st-poster-preview-row">
            <button type="button" class="st-poster-thumb-btn" id="st-poster-zoom" title="点击放大查看高清定损赔偿单">
              <img id="st-poster-thumb" alt="车祸定损赔偿单预览">
              <span>点击放大海报</span>
            </button>
            <div class="st-card-actions">
              <button type="button" class="st-btn st-btn-gold" id="st-save-poster">💾 保存定损赔偿单 (PNG)</button>
              <button type="button" class="st-btn st-btn-wechat" id="st-share-poster-wx">💬 分享定损单到微信</button>
            </div>
          </div>
        </section>

        <section class="st-panel st-video-panel" aria-label="精彩慢镜头视频">
          <div class="st-panel-head">
            <div>
              <span class="st-kicker">SLOW-MOTION HIGHLIGHT REPLAY</span>
              <h2>本局精彩慢镜头</h2>
            </div>
            <span class="st-video-meta" id="st-video-meta">准备回放中…</span>
          </div>

          <div class="st-video-stage">
            <video id="st-preview-video" class="st-preview-video" controls autoplay loop muted playsinline></video>
            <div id="st-video-fallback" class="st-video-fallback">
              <img id="st-snapshot-fallback" alt="事故现场定格">
              <span>本局未触发慢镜头录像（或浏览器限制录制），当前以定格画面与实时绕车画面展示。</span>
            </div>
          </div>

          <div class="st-video-toolbar">
            <button type="button" class="st-chip" id="st-toggle-sound">🔇 慢镜原声：关</button>
            <span class="st-video-tip">背景与播放器同步循环重播本局撞车慢镜头</span>
          </div>

          <div class="st-card-actions st-video-actions">
            <button type="button" class="st-btn st-btn-gold" id="st-save-video">🎬 保存慢镜头视频</button>
            <button type="button" class="st-btn st-btn-wechat" id="st-share-video-wx">💬 分享视频到微信</button>
          </div>
          <p class="st-wx-hint" id="st-wx-hint">支持手机端一键唤起系统分享至微信；电脑端将自动导出高清 PNG / 慢镜视频并复制战绩文案，方便直接拖入微信发送。</p>
        </section>
      </main>

      <footer class="st-footer">
        <button type="button" class="st-act-btn st-act-retry" id="st-retry">↻ 再来一局（当前路段）</button>
        <button type="button" class="st-act-btn" id="st-home">☰ 返回首页菜单</button>
        <button type="button" class="st-act-btn" id="st-rank">🏆 查看排行榜</button>
      </footer>

      <div id="st-wechat-modal" class="st-wx-modal" aria-hidden="true">
        <div class="st-wx-dialog" role="dialog" aria-modal="true" aria-labelledby="st-wx-title">
          <div class="st-wx-head">
            <div>
              <span class="st-kicker">WECHAT SHARE // 微信分享助手</span>
              <h3 id="st-wx-title">分享到微信好友 / 朋友圈</h3>
            </div>
            <button type="button" class="st-wx-close" id="st-wx-close" aria-label="关闭">✕</button>
          </div>
          <div id="st-wx-media" class="st-wx-media"></div>
          <div class="st-wx-steps" id="st-wx-steps"></div>
          <div class="st-wx-caption-box">
            <textarea id="st-wx-caption" rows="3" readonly></textarea>
            <button type="button" class="st-btn st-btn-wechat" id="st-wx-copy">📋 复制微信分享文案</button>
          </div>
          <div class="st-wx-foot">
            <button type="button" class="st-btn st-btn-gold" id="st-wx-download-again">⬇ 再次保存文件</button>
            <span id="st-wx-toast" class="st-wx-toast"></span>
          </div>
        </div>
      </div>
    `;

    this.els = {
      bgVideo: this.root.querySelector('#st-bg-video'),
      bgBadge: this.root.querySelector('#st-bg-badge'),
      stageBadge: this.root.querySelector('#st-stage-badge'),
      claimNo: this.root.querySelector('#st-claim-no'),
      gradeBadge: this.root.querySelector('#st-grade-badge'),
      gradeCode: this.root.querySelector('#st-grade-code'),
      gradeLabel: this.root.querySelector('#st-grade-label'),
      totalPts: this.root.querySelector('#st-total-pts'),
      rankLine: this.root.querySelector('#st-rank-line'),
      kpiGrid: this.root.querySelector('#st-kpi-grid'),
      itemsList: this.root.querySelector('#st-items-list'),
      coachText: this.root.querySelector('#st-coach-text'),
      posterThumb: this.root.querySelector('#st-poster-thumb'),
      posterZoomBtn: this.root.querySelector('#st-poster-zoom'),
      savePosterBtn: this.root.querySelector('#st-save-poster'),
      sharePosterWxBtn: this.root.querySelector('#st-share-poster-wx'),
      videoMeta: this.root.querySelector('#st-video-meta'),
      previewVideo: this.root.querySelector('#st-preview-video'),
      videoFallback: this.root.querySelector('#st-video-fallback'),
      snapshotFallback: this.root.querySelector('#st-snapshot-fallback'),
      toggleSoundBtn: this.root.querySelector('#st-toggle-sound'),
      saveVideoBtn: this.root.querySelector('#st-save-video'),
      shareVideoWxBtn: this.root.querySelector('#st-share-video-wx'),
      wxHint: this.root.querySelector('#st-wx-hint'),
      retryBtn: this.root.querySelector('#st-retry'),
      homeBtn: this.root.querySelector('#st-home'),
      rankBtn: this.root.querySelector('#st-rank'),
      wxModal: this.root.querySelector('#st-wechat-modal'),
      wxTitle: this.root.querySelector('#st-wx-title'),
      wxMedia: this.root.querySelector('#st-wx-media'),
      wxSteps: this.root.querySelector('#st-wx-steps'),
      wxCaption: this.root.querySelector('#st-wx-caption'),
      wxCopyBtn: this.root.querySelector('#st-wx-copy'),
      wxDownloadAgainBtn: this.root.querySelector('#st-wx-download-again'),
      wxToast: this.root.querySelector('#st-wx-toast'),
      wxCloseBtn: this.root.querySelector('#st-wx-close'),
    };

    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'click']) {
      this.root.addEventListener(ev, (e) => e.stopPropagation());
    }

    this.els.bgVideo.addEventListener('loadeddata', () => this.els.bgVideo.classList.add('ready'));
    this.els.bgVideo.addEventListener('canplay', () => this.els.bgVideo.classList.add('ready'));

    this.els.toggleSoundBtn.addEventListener('click', () => {
      this.previewMuted = !this.previewMuted;
      this.els.previewVideo.muted = this.previewMuted;
      this.els.toggleSoundBtn.textContent = this.previewMuted ? '🔇 慢镜原声：关' : '🔊 慢镜原声：开';
      this.els.toggleSoundBtn.classList.toggle('on', !this.previewMuted);
      if (!this.previewMuted) this.els.previewVideo.play().catch(() => {});
    });

    this.els.savePosterBtn.addEventListener('click', () => this.downloadPoster());
    this.els.posterZoomBtn.addEventListener('click', () => this.openWechatModal('poster', false));
    this.els.sharePosterWxBtn.addEventListener('click', () => this.shareToWechat('poster'));

    this.els.saveVideoBtn.addEventListener('click', () => this.downloadVideo());
    this.els.shareVideoWxBtn.addEventListener('click', () => this.shareToWechat('video'));

    this.els.retryBtn.addEventListener('click', () => { if (this.onRetry) this.onRetry(); });
    this.els.homeBtn.addEventListener('click', () => { if (this.onHome) this.onHome(); });
    this.els.rankBtn.addEventListener('click', () => { if (this.onLeaderboard) this.onLeaderboard(); });

    this.els.wxCloseBtn.addEventListener('click', () => this.closeWechatModal());
    this.els.wxModal.addEventListener('click', (e) => {
      if (e.target === this.els.wxModal) this.closeWechatModal();
    });
    this.els.wxCopyBtn.addEventListener('click', () => this.copyWechatCaption());
    this.els.wxDownloadAgainBtn.addEventListener('click', () => {
      if (this.wechatModalKind === 'video') this.downloadVideo();
      else this.downloadPoster();
    });
  }

  setCoachQuote(payload) {
    if (!payload || !payload.text) return;
    this.lastCoachQuote = payload.text;
    if (payload.tone && payload.tone.startsWith('replay')) {
      this.bestReplayQuote = payload.text;
    }
  }

  shouldCaptureSnapshot() {
    return this.wantSnapshot;
  }

  captureCanvasSnapshot(glCanvas) {
    this.wantSnapshot = false;
    if (!glCanvas || !glCanvas.width || !glCanvas.height) return;
    try {
      const dst = this.snapshotCanvas;
      const ctx = dst.getContext('2d');
      ctx.drawImage(glCanvas, 0, 0, dst.width, dst.height);
      this.hasSnapshot = true;
    } catch { /* 忽略偶发画布抓取异常 */ }
  }

  startClipCapture(canvas, sound) {
    if (this.recorder) return;
    const fmtInfo = pickVideoFormat();
    if (!fmtInfo || typeof canvas.captureStream !== 'function') return;

    try {
      const videoStream = canvas.captureStream(30);
      const tracks = [...videoStream.getVideoTracks()];
      const audioStream = sound && !sound.muted && sound.getRecordStream ? sound.getRecordStream() : null;
      if (audioStream) {
        for (const t of audioStream.getAudioTracks()) tracks.push(t);
      }
      const combined = new MediaStream(tracks);
      const opts = { videoBitsPerSecond: 2_800_000 };
      if (fmtInfo.mime) opts.mimeType = fmtInfo.mime;

      const rec = new MediaRecorder(combined, opts);
      this.recChunks = [];
      this.recStream = combined;
      this.recStartAt = performance.now();
      this.videoExt = fmtInfo.ext;
      this.videoMime = fmtInfo.mime || rec.mimeType || (fmtInfo.ext === 'mp4' ? 'video/mp4' : 'video/webm');

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.recChunks.push(ev.data);
      };

      this.recEndedPromise = new Promise((resolve) => {
        rec.onstop = () => {
          const dur = Math.max(0.5, (performance.now() - this.recStartAt) / 1000);
          if (this.recStream) {
            for (const t of this.recStream.getTracks()) { try { t.stop(); } catch { /* ignore */ } }
          }
          this.recStream = null;
          this.recorder = null;
          if (this.recChunks.length) {
            const actualMime = rec.mimeType || this.videoMime;
            this.videoMime = actualMime;
            this.videoExt = actualMime.includes('mp4') ? 'mp4' : 'webm';
            if (this.videoUrl) { try { URL.revokeObjectURL(this.videoUrl); } catch { /* ignore */ } }
            this.videoBlob = new Blob(this.recChunks, { type: actualMime });
            this.videoUrl = URL.createObjectURL(this.videoBlob);
            this.videoDurationSec = dur;
          }
          resolve(true);
        };
      });

      rec.start(250);
      this.recorder = rec;
    } catch {
      this.recorder = null;
      this.recStream = null;
      this.recEndedPromise = null;
    }
  }

  async stopClipCapture() {
    if (!this.recorder) {
      if (this.recEndedPromise) await this.recEndedPromise;
      return;
    }
    const p = this.recEndedPromise;
    try {
      if (this.recorder.state !== 'inactive') this.recorder.stop();
    } catch {
      this.recorder = null;
    }
    if (p) {
      await Promise.race([p, new Promise(r => setTimeout(r, 1500))]);
    }
  }

  noteGameplayFrame(dtReal, crash, canvas, sound) {
    const inSlowCrash = !!(crash.on && (crash.playerDyn || crash.cam.on || crash.ts < 0.78));

    if (inSlowCrash && !this.wasInSlow) {
      this.recoveryIdle = 0;
      this.wantSnapshot = true;
      this.snapshotDelay = 0.55;
      if (!this.recorder) this.startClipCapture(canvas, sound);
    }

    if (inSlowCrash) {
      this.recoveryIdle = 0;
      if (this.snapshotDelay > 0) {
        this.snapshotDelay -= dtReal;
        if (this.snapshotDelay <= 0) this.wantSnapshot = true;
      }
      if (this.recorder && performance.now() - this.recStartAt > 18000) {
        this.stopClipCapture();
      }
    } else if (this.recorder && !crash.fadePhase) {
      this.recoveryIdle += dtReal;
      if (this.recoveryIdle > 1.6) {
        this.stopClipCapture();
      }
    }

    this.wasInSlow = inSlowCrash;
  }

  resetRoundCapture() {
    if (this.recorder && this.recorder.state !== 'inactive') {
      try { this.recorder.stop(); } catch { /* ignore */ }
    }
    this.recorder = null;
    this.recChunks = [];
    if (this.recStream) {
      for (const t of this.recStream.getTracks()) { try { t.stop(); } catch { /* ignore */ } }
      this.recStream = null;
    }
    this.recEndedPromise = null;
    this.wasInSlow = false;
    this.recoveryIdle = 0;
    this.hasSnapshot = false;
    this.wantSnapshot = false;
    this.snapshotDelay = -1;
    this.lastCoachQuote = '';
    this.bestReplayQuote = '';

    if (this.videoUrl) { try { URL.revokeObjectURL(this.videoUrl); } catch { /* ignore */ } }
    this.videoBlob = null;
    this.videoUrl = '';
    this.videoDurationSec = 0;

    if (this.posterUrl) { try { URL.revokeObjectURL(this.posterUrl); } catch { /* ignore */ } }
    this.posterBlob = null;
    this.posterUrl = '';
  }

  async open({ summary, stage, canvas }) {
    if (!this.root) return;
    if (!this.hasSnapshot && canvas) this.captureCanvasSnapshot(canvas);

    this.isOpen = true;
    this.report = summary || { pts: 0, rang: 0, totalRuns: 0, autos: 0, objets: 0, tours: 0, maxKmh: 0, maxMult: 1, items: {}, itemPts: {}, nom: '车手' };
    this.stage = stage || { code: 'STAGE 01', name: '长堤骑楼街' };
    this.claimId = 'GZ1994-' + String(Math.floor(100000 + Math.random() * 899999));

    document.body.classList.add('settlement-open');
    this.root.classList.add('on');
    this.closeWechatModal();

    this.els.bgVideo.classList.remove('ready');
    this.els.bgVideo.removeAttribute('src');
    this.els.previewVideo.removeAttribute('src');
    this.els.bgBadge.textContent = '正在封装本局车祸慢镜头录像…';
    this.els.videoMeta.textContent = '录像封装中…';

    this.renderSummaryDOM();

    // 生成高清定损单 PNG 海报
    await this.generateClaimPoster();

    // 等待慢镜头视频封装结束并同步设为背景循环重播与播放器片源
    await this.stopClipCapture();
    if (!this.isOpen) return;

    if (this.hasVideoLoop) {
      this.els.bgBadge.textContent = `慢镜头车祸录像循环重播中 · ${this.videoDurationSec.toFixed(1)}s`;
      this.els.videoMeta.textContent = `${this.videoExt.toUpperCase()} · ${this.videoDurationSec.toFixed(1)}s`;
      this.els.videoFallback.style.display = 'none';
      this.els.previewVideo.style.display = 'block';
      this.els.saveVideoBtn.disabled = false;
      this.els.shareVideoWxBtn.disabled = false;

      this.els.bgVideo.src = this.videoUrl;
      this.els.bgVideo.muted = true;
      this.els.bgVideo.loop = true;
      this.els.bgVideo.load();
      this.els.bgVideo.play().catch(() => {});

      this.els.previewVideo.src = this.videoUrl;
      this.els.previewVideo.muted = this.previewMuted;
      this.els.previewVideo.loop = true;
      this.els.previewVideo.load();
      this.els.previewVideo.play().catch(() => {});
    } else {
      this.els.bgBadge.textContent = '事故现场慢速环绕重播中';
      this.els.videoMeta.textContent = '现场定格模式';
      this.els.previewVideo.style.display = 'none';
      this.els.videoFallback.style.display = 'flex';
      if (this.hasSnapshot) this.els.snapshotFallback.src = this.snapshotCanvas.toDataURL('image/jpeg', 0.9);
      this.els.saveVideoBtn.disabled = true;
      this.els.shareVideoWxBtn.disabled = true;
    }
  }

  close() {
    this.isOpen = false;
    this.closeWechatModal();
    document.body.classList.remove('settlement-open');
    if (this.root) this.root.classList.remove('on');
    if (this.els?.bgVideo) {
      this.els.bgVideo.pause();
      this.els.bgVideo.removeAttribute('src');
      this.els.bgVideo.classList.remove('ready');
    }
    if (this.els?.previewVideo) {
      this.els.previewVideo.pause();
      this.els.previewVideo.removeAttribute('src');
    }
  }

  renderSummaryDOM() {
    const r = this.report;
    const grade = computeGrade(r.pts);

    this.els.stageBadge.textContent = `${this.stage.code} · ${this.stage.name}`;
    this.els.claimNo.textContent = `定损单号 NO.${this.claimId}`;
    this.els.gradeCode.textContent = grade.code;
    this.els.gradeLabel.textContent = grade.label;
    this.els.gradeBadge.style.setProperty('--grade-color', grade.color);

    this.els.totalPts.textContent = r.pts > 0 ? `-¥${fmt(r.pts)}` : '¥0';

    if (r.pts > 0) {
      const localTxt = r.rang === 1
        ? `刷新本机最高赔偿纪录！（第 1 / ${r.totalRuns} 局）`
        : r.rang > 0
          ? `本机历史第 ${r.rang} 名（共 ${r.totalRuns} 局）`
          : '本局赔偿已记入本地档案';
      this.els.rankLine.textContent = localTxt;
      if (r.onlinePromise) {
        r.onlinePromise.then((j) => {
          if (!this.isOpen || !this.els?.rankLine) return;
          if (j && j.rang) this.els.rankLine.textContent = `全球第 ${j.rang} 名 · ${r.nom}`;
          else if (j) this.els.rankLine.textContent = localTxt + ' · 暂未进入全球前 100';
        });
      }
    } else {
      this.els.rankLine.textContent = '车辆报废但未产生有效碰撞赔款';
    }

    const kpis = [
      ['撞毁车辆', `${r.autos} 辆`],
      ['破坏物件', `${r.objets} 件`],
      ['车身翻滚', `${r.tours} 次`],
      ['最强撞击', `${r.maxKmh || 0} KM/H`],
      ['最高倍率', `×${r.maxMult || 1}`],
    ];
    this.els.kpiGrid.innerHTML = kpis.map(([k, v]) => `<div class="st-kpi"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');

    const itemEntries = Object.entries(r.items || {}).sort((a, b) => (r.itemPts?.[b[0]] || 0) - (r.itemPts?.[a[0]] || 0));
    if (itemEntries.length) {
      this.els.itemsList.innerHTML = itemEntries.slice(0, 8).map(([name, cnt]) => {
        const subPts = r.itemPts?.[name] || 0;
        return `<span class="st-item-chip">${esc(name)} ×${cnt}${subPts > 0 ? ` <em>-¥${fmt(subPts)}</em>` : ''}</span>`;
      }).join('');
    } else if (r.autos > 0) {
      this.els.itemsList.innerHTML = `<span class="st-item-chip">涉事社会车辆 ×${r.autos}</span>`;
    } else {
      this.els.itemsList.innerHTML = '<span class="st-item-chip muted">本次事故未波及沿街市政设施</span>';
    }

    const quote = this.bestReplayQuote || this.lastCoachQuote || (r.pts > 0
      ? '「咁样揸车法，保险公司见到你都连夜卷铺盖走人啊！」'
      : '「未撞到车就报废，条街都畀你吓亲！」');
    this.els.coachText.textContent = quote;
  }

  async generateClaimPoster() {
    const r = this.report;
    const grade = computeGrade(r.pts);
    const W = 900, H = 1440;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');

    // 背景渐变
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0c0e14');
    bg.addColorStop(0.55, '#12151f');
    bg.addColorStop(1, '#090a0f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 顶部/底部黑黄交通警示斜纹
    const drawHazardBar = (y0, h) => {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, y0, W, h); ctx.clip();
      ctx.fillStyle = '#121318';
      ctx.fillRect(0, y0, W, h);
      ctx.fillStyle = '#ffd43b';
      for (let x = -h; x < W + h; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, y0 + h);
        ctx.lineTo(x + 20, y0 + h);
        ctx.lineTo(x + 20 + h, y0);
        ctx.lineTo(x + h, y0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };
    drawHazardBar(0, 18);
    drawHazardBar(H - 18, 18);

    // 报头区
    ctx.fillStyle = '#ffd43b';
    ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('CAUTION // 道路交通安全警示档案', 54, 78);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('文明驾驶.', 54, 146);
    const wLeft = ctx.measureText('文明驾驶.').width;
    const titleGrad = ctx.createLinearGradient(54 + wLeft, 100, 54 + wLeft + 280, 155);
    titleGrad.addColorStop(0, '#ffd43b');
    titleGrad.addColorStop(0.5, '#ff7b1c');
    titleGrad.addColorStop(1, '#ff2e55');
    ctx.fillStyle = titleGrad;
    ctx.fillText('车祸警示录', 54 + wLeft, 146);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 24px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(`交通事故定损赔偿单  ·  NO.${this.claimId}`, 54, 188);

    // 涉事档案条
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRectPath(ctx, 54, 214, W - 108, 66, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,212,59,0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 22px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    const dtStr = new Date().toLocaleString('zh-CN', { hour12: false });
    ctx.fillText(`车手：${r.nom || '匿名车手'}   |   路段：${this.stage.name}`, 76, 255);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 20px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(dtStr, W - 76, 254);
    ctx.textAlign = 'left';

    // 事故现场抓拍图
    const picX = 54, picY = 304, picW = W - 108, picH = 420;
    ctx.save();
    roundRectPath(ctx, picX, picY, picW, picH, 12);
    ctx.clip();
    if (this.hasSnapshot) {
      ctx.drawImage(this.snapshotCanvas, picX, picY, picW, picH);
    } else {
      ctx.fillStyle = '#181c26';
      ctx.fillRect(picX, picY, picW, picH);
    }
    const picShade = ctx.createLinearGradient(0, picY + picH - 120, 0, picY + picH);
    picShade.addColorStop(0, 'rgba(0,0,0,0)');
    picShade.addColorStop(1, 'rgba(8,10,16,0.88)');
    ctx.fillStyle = picShade;
    ctx.fillRect(picX, picY, picW, picH);
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,212,59,0.45)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, picX, picY, picW, picH, 12);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,46,85,0.92)';
    roundRectPath(ctx, picX + 18, picY + 18, 194, 34, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 18px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('● 事故现场取证抓拍', picX + 32, picY + 41);

    // 核定赔偿总额与定级
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 24px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('本局核定赔偿金额（RMB）', 54, 780);

    ctx.fillStyle = '#ffd43b';
    ctx.font = '900 84px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(r.pts > 0 ? `-¥${fmt(r.pts)}` : '¥0', 54, 868);

    // 定级徽章
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRectPath(ctx, W - 294, 754, 240, 124, 12);
    ctx.fill();
    ctx.strokeStyle = grade.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = grade.color;
    ctx.font = '900 54px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(grade.code, W - 174, 822);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(grade.label, W - 174, 858);
    ctx.textAlign = 'left';

    // KPI 五项格
    const kpis = [
      ['撞毁车辆', `${r.autos} 辆`],
      ['破坏物件', `${r.objets} 件`],
      ['车身翻滚', `${r.tours} 次`],
      ['最强撞击', `${r.maxKmh || 0} km/h`],
      ['最高倍率', `×${r.maxMult || 1}`],
    ];
    const kw = (W - 108 - 40) / 5;
    for (let i = 0; i < kpis.length; i++) {
      const kx = 54 + i * (kw + 10), ky = 908;
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      roundRectPath(ctx, kx, ky, kw, 94, 8);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 18px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      ctx.fillText(kpis[i][0], kx + 14, ky + 34);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 26px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      ctx.fillText(kpis[i][1], kx + 14, ky + 74);
    }

    // 损毁明细清单
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    roundRectPath(ctx, 54, 1026, W - 108, 178, 12);
    ctx.fill();
    ctx.fillStyle = '#ffd43b';
    ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('损毁公共设施 / 事故赔付清单', 76, 1064);

    const itemEntries = Object.entries(r.items || {}).sort((a, b) => (r.itemPts?.[b[0]] || 0) - (r.itemPts?.[a[0]] || 0)).slice(0, 6);
    ctx.font = '500 21px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    if (itemEntries.length) {
      for (let i = 0; i < itemEntries.length; i++) {
        const [name, cnt] = itemEntries[i];
        const col = i % 2, row = Math.floor(i / 2);
        const ix = 76 + col * 390, iy = 1102 + row * 34;
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(`• ${name} ×${cnt}`, ix, iy);
        const subPts = r.itemPts?.[name] || 0;
        if (subPts > 0) {
          ctx.fillStyle = '#fb7185';
          ctx.fillText(`-¥${fmt(subPts)}`, ix + 240, iy);
        }
      }
    } else {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(r.autos > 0 ? `• 碰撞损毁社会车辆 ×${r.autos} 辆` : '• 本局未撞毁沿街设施（仅车辆自毁拖车）', 76, 1112);
    }

    // 冧SIR 定责评语
    const quote = this.bestReplayQuote || this.lastCoachQuote || '咁样揸车法，保险公司见到你都连夜卷铺盖走人！';
    ctx.fillStyle = 'rgba(255,212,59,0.08)';
    roundRectPath(ctx, 54, 1222, W - 108, 124, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,212,59,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#ffd43b';
    ctx.font = '700 20px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('冧SIR 定责评语：', 76, 1258);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 23px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    const qLines = wrapTextLines(ctx, quote, W - 156).slice(0, 2);
    qLines.forEach((line, i) => ctx.fillText(line, 76, 1294 + i * 32));

    // 红色圆形公章
    ctx.save();
    ctx.translate(W - 158, 1126);
    ctx.rotate(-0.22);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.88)';
    ctx.fillStyle = 'rgba(239, 68, 68, 0.88)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, 0, 74, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 64, 0, Math.PI * 2); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = '800 17px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('沿江路交管所', 0, -24);
    ctx.font = '900 28px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('全责拒赔', 0, 10);
    ctx.font = '700 16px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('定损专用章', 0, 38);
    ctx.restore();

    // 底部提示
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 20px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('长按保存或转发微信好友 · 提醒身边人文明驾驶、谨慎慢行', 54, 1392);

    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
    if (blob) {
      if (this.posterUrl) { try { URL.revokeObjectURL(this.posterUrl); } catch { /* ignore */ } }
      this.posterBlob = blob;
      this.posterUrl = URL.createObjectURL(blob);
      if (this.els?.posterThumb) this.els.posterThumb.src = this.posterUrl;
    }
  }

  saveBlob(blob, filename) {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  downloadPoster() {
    if (!this.posterBlob) return;
    this.saveBlob(this.posterBlob, `文明驾驶-车祸定损赔偿单-${this.claimId}.png`);
  }

  downloadVideo() {
    if (!this.hasVideoLoop) return;
    this.saveBlob(this.videoBlob, `文明驾驶-精彩慢镜头-${this.claimId}.${this.videoExt}`);
  }

  buildShareText(kind) {
    const r = this.report || { pts: 0, autos: 0, maxKmh: 0 };
    const grade = computeGrade(r.pts);
    const quote = this.bestReplayQuote || this.lastCoachQuote || '一念遵章平安路，一脚油门赔偿榜！';
    const mediaLabel = kind === 'video' ? '车祸精彩慢镜头视频' : '车祸定损赔偿单';
    return `【文明驾驶.车祸警示录 · ${mediaLabel}】我在「${this.stage?.name || '沿江路'}」开出 ${grade.code} 级（${grade.label}），核定赔偿 -¥${fmt(r.pts)}，波及 ${r.autos} 辆车，最高撞击 ${r.maxKmh || 0} km/h！冧SIR 评语：“${quote}”`;
  }

  async shareToWechat(kind) {
    const isVideo = kind === 'video';
    const blob = isVideo ? this.videoBlob : this.posterBlob;
    if (!blob) return;

    const ext = isVideo ? this.videoExt : 'png';
    const mime = isVideo ? this.videoMime : 'image/png';
    const filename = isVideo
      ? `文明驾驶-精彩慢镜头-${this.claimId}.${ext}`
      : `文明驾驶-车祸定损赔偿单-${this.claimId}.png`;
    const shareText = this.buildShareText(kind);

    let sharedNative = false;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File !== 'undefined') {
        const file = new File([blob], filename, { type: mime });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: '文明驾驶.车祸警示录',
            text: shareText,
          });
          sharedNative = true;
        }
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }

    if (!sharedNative) {
      this.saveBlob(blob, filename);
      this.openWechatModal(kind, true);
    }
  }

  openWechatModal(kind, autoSaved = false) {
    if (!this.els?.wxModal) return;
    this.wechatModalKind = kind;
    const isVideo = kind === 'video';
    const caption = this.buildShareText(kind);

    this.els.wxTitle.textContent = isVideo ? '分享精彩慢镜头视频到微信' : '保存与分享车祸定损赔偿单到微信';
    this.els.wxCaption.value = caption;
    this.els.wxToast.textContent = autoSaved ? '✓ 文件已自动保存到下载目录' : '';

    if (isVideo && this.hasVideoLoop) {
      this.els.wxMedia.innerHTML = `<video src="${this.videoUrl}" controls autoplay loop muted playsinline></video>`;
      this.els.wxSteps.innerHTML = `
        <div><b>1. 保存视频文件</b>：${autoSaved ? '慢镜头视频已保存至本地下载目录' : '点击下方「再次保存文件」下载慢镜头视频'}（格式：${this.videoExt.toUpperCase()}）。</div>
        <div><b>2. 发送至微信</b>：在电脑版微信或手机微信中，直接将视频发送给好友或上传朋友圈。</div>
        <div><b>3. 附带战绩文案</b>：点击右侧按钮一键复制定损文案，发给好友一起围观车祸现场！</div>
      `;
    } else if (this.posterUrl) {
      this.els.wxMedia.innerHTML = `<img src="${this.posterUrl}" alt="车祸定损赔偿单高清海报">`;
      this.els.wxSteps.innerHTML = `
        <div><b>1. 保存高清定损单</b>：${autoSaved ? 'PNG 海报已自动下载到本地' : '可右键或长按上方定损单图片保存，或点击「再次保存文件」'}。</div>
        <div><b>2. 转发到微信</b>：将定损赔偿单图片直接拖入电脑微信聊天框，或在手机微信相册选取发送朋友圈。</div>
        <div><b>3. 附带教练辣评</b>：点击右侧复制战绩文案，配图发布效果更炸裂！</div>
      `;
    }

    this.els.wxModal.classList.add('on');
    this.els.wxModal.setAttribute('aria-hidden', 'false');
    if (autoSaved) this.copyWechatCaption(true);
  }

  closeWechatModal() {
    if (!this.els?.wxModal) return;
    this.wechatModalKind = null;
    this.els.wxModal.classList.remove('on');
    this.els.wxModal.setAttribute('aria-hidden', 'true');
    this.els.wxMedia.innerHTML = '';
  }

  async copyWechatCaption(silent = false) {
    const text = this.els?.wxCaption?.value || '';
    if (!text) return;
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch { /* fallback below */ }
    if (!ok) {
      try {
        this.els.wxCaption.select();
        ok = document.execCommand('copy');
      } catch { ok = false; }
    }
    if (this.els?.wxToast) {
      this.els.wxToast.textContent = ok ? '✓ 已复制微信分享文案' : (silent ? '文件已保存，可手动全选复制文案' : '请手动全选复制上方文案');
    }
  }
}
