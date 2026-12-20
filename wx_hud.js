import { STAGES } from './src/menu.js';
import { UPGRADE_DEFS, VEHICLE_DEFS, COSMETIC_DEFS, MAX_UPGRADE_LV } from './src/core/garage.js';

const HUD_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  float x = (gl_VertexID == 1) ? 3.0 : -1.0;
  float y = (gl_VertexID == 2) ? 3.0 : -1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
  vUv = vec2(x * 0.5 + 0.5, 1.0 - (y * 0.5 + 0.5));
}
`;

const HUD_FS = `#version 300 es
precision mediump float;
uniform sampler2D uHudTex;
in vec2 vUv;
out vec4 fragColor;
void main() {
  fragColor = texture(uHudTex, vUv);
}
`;

const sys = typeof wx.getWindowInfo === 'function'
  ? wx.getWindowInfo()
  : wx.getSystemInfoSync();

const W = sys.windowWidth || 390;
const H = sys.windowHeight || 844;
const DPR = Math.min(sys.pixelRatio || 2, 1.5);

const capsule = typeof wx.getMenuButtonBoundingClientRect === 'function'
  ? wx.getMenuButtonBoundingClientRect()
  : { top: 48, bottom: 80, left: W - 102, right: W - 12, width: 90, height: 32 };

const safeTop = Math.max(sys.statusBarHeight || 28, capsule.top || 44);
const safeBottom = Math.max(22, (sys.screenHeight || H) - ((sys.safeArea && sys.safeArea.bottom) || H));

const hudCanvas = wx.createCanvas();
hudCanvas.width = Math.round(W * DPR);
hudCanvas.height = Math.round(H * DPR);
const ctx = hudCanvas.getContext('2d');

const ui = {
  screen: 'cover', // 'cover' | 'garage' | 'playing' | 'settlement'
  garageTab: 'upgrades', // 'upgrades' | 'vehicles'
  previewVehicleIdx: 0,
  stageIdx: 0,
  mode: 'crash',
  radioMuted: false,
  diagOpen: false,
  summary: null,
  toastText: '',
  toastUntil: 0,
  lastRedrawAt: 0,
  dirty: true,
  drag: { active: false, id: null, lastX: 0, lastY: 0, startY: 0, zone: '' }
};

let buttons = [];

function vibrate(type = 'light') {
  if (typeof wx !== 'undefined' && typeof wx.vibrateShort === 'function') {
    try { wx.vibrateShort({ type }); } catch {}
  }
}

function showToast(text, ms = 1800) {
  ui.toastText = String(text || '');
  ui.toastUntil = Date.now() + ms;
  ui.dirty = true;
}

function fmtNum(n) {
  return Math.round(Math.abs(n || 0)).toLocaleString('zh-CN');
}

function gradeOf(pts) {
  if (pts >= 250000) return { code: 'SSS', label: '保险连夜破产', color: '#ff2e55' };
  if (pts >= 100000) return { code: 'S', label: '整条街都赔哭', color: '#ff5722' };
  if (pts >= 40000) return { code: 'A', label: '吊销驾照警告', color: '#ffd43b' };
  if (pts >= 12000) return { code: 'B', label: '交警重点盯防', color: '#38bdf8' };
  if (pts > 0) return { code: 'C', label: '轻微刮蹭赔付', color: '#5eead4' };
  return { code: 'D', label: '平安无事', color: '#94a3b8' };
}

function roundRect(x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawButton(id, x, y, w, h, { fill, stroke, strokeWidth = 1.2, radius = 8, onTap }) {
  roundRect(x, y, w, h, radius);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    ctx.stroke();
  }
  buttons.push({ id, x, y, w, h, onTap });
}

function wrapLines(text, maxW) {
  const chars = Array.from(String(text || ''));
  const lines = [];
  let line = '';
  for (const ch of chars) {
    const next = line + ch;
    if (ctx.measureText(next).width > maxW && line) {
      lines.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function getGarage() {
  return window.game && window.game.garage ? window.game.garage : null;
}

function getCfg() {
  const g = getGarage();
  if (g) return g.getRuntimeConfig();
  return window.game && window.game.getActiveVehicleConfig ? window.game.getActiveVehicleConfig() : null;
}

function openGarage(tab = 'upgrades') {
  const g = getGarage();
  if (g) {
    const idx = VEHICLE_DEFS.findIndex((v) => v.id === g.selectedVehicleId);
    ui.previewVehicleIdx = idx >= 0 ? idx : 0;
  }
  ui.garageTab = tab;
  ui.screen = 'garage';
  if (window.game && window.game.setGarageShowcase) {
    window.game.setGarageShowcase(true);
  }
  vibrate('light');
  ui.dirty = true;
}

function closeGarageToCover() {
  const g = getGarage();
  const st = STAGES[ui.stageIdx] || STAGES[0];
  ui.screen = 'cover';
  if (window.game) {
    if (window.game.applyHeroBuild && g) window.game.applyHeroBuild(g.getRuntimeConfig());
    if (window.game.setGarageShowcase) window.game.setGarageShowcase(false, st.cruise);
  }
  vibrate('light');
  ui.dirty = true;
}

function launchFromCurrentState() {
  const picked = STAGES[ui.stageIdx] || STAGES[0];
  ui.screen = 'playing';
  ui.summary = null;
  if (window.game && window.game.restartRound) {
    window.game.restartRound(picked, ui.mode);
  }
  vibrate('medium');
  ui.dirty = true;
}

function drawCurrencyPill(x, y, maxRight) {
  const g = getGarage();
  const coins = g ? g.coins : 0;
  const w = Math.min(180, Math.max(118, maxRight - x));
  roundRect(x, y, w, 28, 14);
  ctx.fillStyle = 'rgba(10, 14, 22, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 212, 59, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(`¥ ${fmtNum(coins)}`, x + 12, y + 14.5, w - 20);
  ctx.textBaseline = 'top';
}

function drawCover() {
  const g = getGarage();
  const cfg = getCfg();
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(7, 9, 14, 0.72)');
  grad.addColorStop(0.32, 'rgba(7, 9, 14, 0.14)');
  grad.addColorStop(0.55, 'rgba(7, 9, 14, 0.28)');
  grad.addColorStop(1, 'rgba(7, 9, 14, 0.90)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#ffd43b';
  ctx.fillRect(0, 0, W, 4);

  const topY = safeTop + 4;
  const capLeft = Math.max(210, (capsule.left || W - 104) - 10);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  // Top-left wallet pill (strictly clear of WeChat capsule)
  drawCurrencyPill(16, topY, capLeft);

  // Title & vehicle badge
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('安全驾驶 · 车祸警示录', 16, topY + 38);

  if (cfg) {
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`${cfg.vehicleName} · HP ${cfg.maxHp} · 极速 ${cfg.topSpeedKmh} KM/H`, 16, topY + 74);
  }

  // Small diagnostics toggle aligned cleanly below capsule
  const diagX = W - 74;
  const diagY = Math.max(topY + 36, (capsule.bottom || topY + 32) + 8);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  drawButton('cover-diag-btn', diagX, diagY, 58, 24, {
    fill: ui.diagOpen ? 'rgba(56, 189, 248, 0.35)' : 'rgba(10, 12, 18, 0.65)',
    stroke: ui.diagOpen ? '#38bdf8' : 'rgba(255, 255, 255, 0.28)',
    radius: 12,
    onTap: () => { ui.diagOpen = !ui.diagOpen; ui.dirty = true; }
  });
  ctx.fillStyle = ui.diagOpen ? '#38bdf8' : '#cbd5e1';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('诊断', diagX + 29, diagY + 12.5);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  // Bottom controls card
  const pad = 16;
  const cardW = W - pad * 2;
  const ctaH = 54;
  const ctaY = H - safeBottom - ctaH - 8;
  const modeY = ctaY - 54;
  const stageY = modeY - 92;

  // Stage picker (2x2 grid)
  const stage = STAGES[ui.stageIdx] || STAGES[0];
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`关卡选择 · ${stage.subtitle}`, pad, stageY - 20);

  const cellW = (cardW - 10) / 2;
  const cellH = 38;
  STAGES.slice(0, 4).forEach((st, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const bx = pad + col * (cellW + 10);
    const by = stageY + row * (cellH + 8);
    const active = idx === ui.stageIdx;
    drawButton(`stage-${idx}`, bx, by, cellW, cellH, {
      fill: active ? 'rgba(255, 212, 59, 0.22)' : 'rgba(12, 14, 22, 0.76)',
      stroke: active ? '#ffd43b' : 'rgba(255, 255, 255, 0.22)',
      radius: 7,
      onTap: () => {
        ui.stageIdx = idx;
        if (window.game && window.game.resetStageState) {
          window.game.resetStageState(st.s0, st.d0, st.cruise);
        }
        vibrate('light');
        ui.dirty = true;
      }
    });
    ctx.fillStyle = active ? '#ffd43b' : '#f1f5f9';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`${st.num} ${st.name}`, bx + 12, by + 12);
  });

  // Mode toggle
  const modeW = (cardW - 10) / 2;
  drawButton('mode-crash', pad, modeY, modeW, 44, {
    fill: ui.mode === 'crash' ? 'rgba(255, 46, 85, 0.30)' : 'rgba(12, 14, 22, 0.76)',
    stroke: ui.mode === 'crash' ? '#ff4769' : 'rgba(255, 255, 255, 0.22)',
    radius: 7,
    onTap: () => { ui.mode = 'crash'; vibrate('light'); ui.dirty = true; }
  });
  ctx.fillStyle = ui.mode === 'crash' ? '#ffd43b' : '#cbd5e1';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('车祸模拟模式', pad + 12, modeY + 8);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px sans-serif';
  ctx.fillText('HP耐撞改装 + 油箱爆破', pad + 12, modeY + 25);

  const safeX = pad + modeW + 10;
  drawButton('mode-safe', safeX, modeY, modeW, 44, {
    fill: ui.mode === 'safe' ? 'rgba(46, 229, 157, 0.26)' : 'rgba(12, 14, 22, 0.76)',
    stroke: ui.mode === 'safe' ? '#2ee59d' : 'rgba(255, 255, 255, 0.22)',
    radius: 7,
    onTap: () => { ui.mode = 'safe'; vibrate('light'); ui.dirty = true; }
  });
  ctx.fillStyle = ui.mode === 'safe' ? '#5eead4' : '#cbd5e1';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('绝对安全巡航', safeX + 12, modeY + 8);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px sans-serif';
  ctx.fillText('夕阳兜风 · 永不翻车', safeX + 12, modeY + 25);

  // Bottom thumb row: Garage button + Launch CTA
  const garageW = Math.round(cardW * 0.36);
  const launchX = pad + garageW + 10;
  const launchW = cardW - garageW - 10;
  const affordCnt = g ? g.countAffordableUpgrades() : 0;

  drawButton('open-garage', pad, ctaY, garageW, ctaH, {
    fill: 'rgba(22, 54, 88, 0.92)',
    stroke: affordCnt > 0 ? '#ffd43b' : '#38bdf8',
    strokeWidth: affordCnt > 0 ? 1.8 : 1.2,
    radius: 10,
    onTap: () => openGarage('upgrades')
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('汽修厂车库', pad + garageW / 2, ctaY + 12);
  ctx.fillStyle = affordCnt > 0 ? '#ffd43b' : '#93c5fd';
  ctx.font = 'bold 10px sans-serif';
  ctx.fillText(affordCnt > 0 ? `可升 ${affordCnt} 项!` : '改装 · 换车', pad + garageW / 2, ctaY + 32);

  if (affordCnt > 0) {
    ctx.beginPath();
    ctx.arc(pad + garageW - 10, ctaY + 10, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ff2e55';
    ctx.fill();
  }

  const ctaGrad = ctx.createLinearGradient(launchX, ctaY, launchX + launchW, ctaY);
  if (ui.mode === 'safe') {
    ctaGrad.addColorStop(0, '#5eead4');
    ctaGrad.addColorStop(1, '#10b981');
  } else {
    ctaGrad.addColorStop(0, '#ffd43b');
    ctaGrad.addColorStop(0.55, '#ff8a1f');
    ctaGrad.addColorStop(1, '#ff2e55');
  }
  drawButton('launch', launchX, ctaY, launchW, ctaH, {
    fill: ctaGrad,
    radius: 10,
    onTap: launchFromCurrentState
  });
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(ui.mode === 'safe' ? '开始巡航兜风 ▶' : '踩油门发车 ▶', launchX + launchW / 2, ctaY + 18);
  ctx.textAlign = 'left';
}

function upgradeStatSummary(partId, lv, cfg) {
  if (partId === 'armor') {
    return `HP ${cfg.maxHp} · 重${cfg.massKg}kg`;
  }
  if (partId === 'engine') {
    return `极速 ${cfg.topSpeedKmh} · 冲+${Math.round((cfg.launchImpulseMult - 1) * 100)}%`;
  }
  if (partId === 'tank') {
    return `爆破 ${cfg.blastRadiusM.toFixed(1)}m · 充+${Math.round((cfg.blastChargeMult - 1) * 100)}%`;
  }
  return `赔付 ×${cfg.payoutMult.toFixed(2)} · 返¥${cfg.policyFlatBonus}`;
}

function drawGarage() {
  const g = getGarage();
  const cfg = getCfg();
  if (!g || !cfg) {
    drawCover();
    return;
  }

  const drawerTop = Math.max(Math.round(H * 0.45), safeTop + 175);
  const topY = safeTop + 4;
  const capLeft = Math.max(210, (capsule.left || W - 104) - 10);

  // Subtle top vignette only (keep center 3D car crystal clear!)
  const topGrad = ctx.createLinearGradient(0, 0, 0, safeTop + 90);
  topGrad.addColorStop(0, 'rgba(7, 10, 18, 0.72)');
  topGrad.addColorStop(1, 'rgba(7, 10, 18, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, safeTop + 90);

  // Back pill + currency pill
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  drawButton('garage-back', 14, topY, 62, 28, {
    fill: 'rgba(10, 14, 22, 0.78)',
    stroke: 'rgba(255, 255, 255, 0.32)',
    radius: 14,
    onTap: closeGarageToCover
  });
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('← 返回', 45, topY + 14.5);

  drawCurrencyPill(84, topY, capLeft);

  // Compact live spec badge below top bar
  const statY = topY + 34;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  roundRect(14, statY, Math.min(W - 28, 320), 22, 6);
  ctx.fillStyle = 'rgba(8, 12, 20, 0.62)';
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText(`${cfg.vehicleName} · HP ${cfg.maxHp} · ${cfg.topSpeedKmh}KM/H · ${cfg.massKg}kg`, 22, statY + 5, Math.min(W - 44, 304));

  // Rotate hint above drawer
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 249, 236, 0.78)';
  ctx.font = '11px sans-serif';
  ctx.fillText('↔ 左右拖动 360° 赏车 · 改装实时上车', W / 2, drawerTop - 20);
  ctx.textAlign = 'left';

  // Lower-half translucent steel drawer shell
  roundRect(0, drawerTop, W, H - drawerTop + 16, 18);
  ctx.fillStyle = 'rgba(11, 14, 24, 0.90)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 212, 59, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Handle bar
  roundRect(W / 2 - 22, drawerTop + 7, 44, 4, 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.30)';
  ctx.fill();

  const pad = 14;
  const innerW = W - pad * 2;
  const tabY = drawerTop + 18;
  const tabH = 34;
  const tabW = (innerW - 8) / 2;

  // Tab 1: 改装升级
  const isUp = ui.garageTab === 'upgrades';
  drawButton('tab-upgrades', pad, tabY, tabW, tabH, {
    fill: isUp ? 'rgba(255, 212, 59, 0.24)' : 'rgba(255, 255, 255, 0.06)',
    stroke: isUp ? '#ffd43b' : 'rgba(255, 255, 255, 0.16)',
    radius: 8,
    onTap: () => { ui.garageTab = 'upgrades'; vibrate('light'); ui.dirty = true; }
  });
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = isUp ? '#ffd43b' : '#cbd5e1';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('改装升级（全车共享）', pad + tabW / 2, tabY + tabH / 2);

  // Tab 2: 换车·涂装
  const isVeh = ui.garageTab === 'vehicles';
  drawButton('tab-vehicles', pad + tabW + 8, tabY, tabW, tabH, {
    fill: isVeh ? 'rgba(255, 212, 59, 0.24)' : 'rgba(255, 255, 255, 0.06)',
    stroke: isVeh ? '#ffd43b' : 'rgba(255, 255, 255, 0.16)',
    radius: 8,
    onTap: () => { ui.garageTab = 'vehicles'; vibrate('light'); ui.dirty = true; }
  });
  ctx.fillStyle = isVeh ? '#ffd43b' : '#cbd5e1';
  ctx.fillText('换车 · 趣味外饰', pad + tabW + 8 + tabW / 2, tabY + tabH / 2);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const footerH = 46;
  const footerY = H - safeBottom - footerH - 6;
  const contentY = tabY + tabH + 10;
  const contentH = Math.max(180, footerY - contentY - 10);

  if (isUp) {
    // 2x2 Steel Upgrade Cards
    const gap = 8;
    const cw = (innerW - gap) / 2;
    const ch = Math.min(118, Math.floor((contentH - gap) / 2));

    UPGRADE_DEFS.forEach((def, idx) => {
      const info = g.getUpgradeInfo(def.id);
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = pad + col * (cw + gap);
      const cy = contentY + row * (ch + gap);

      roundRect(cx, cy, cw, ch, 10);
      ctx.fillStyle = info.affordable ? 'rgba(24, 34, 52, 0.94)' : 'rgba(18, 22, 34, 0.88)';
      ctx.fill();
      ctx.strokeStyle = info.affordable ? 'rgba(255, 212, 59, 0.72)' : 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = info.affordable ? 1.4 : 1;
      ctx.stroke();

      // Header: Name + Lv
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(def.name, cx + 10, cy + 9);

      ctx.textAlign = 'right';
      ctx.fillStyle = info.maxed ? '#2ee59d' : '#ffd43b';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(`Lv.${info.lv}/${MAX_UPGRADE_LV}`, cx + cw - 10, cy + 10);
      ctx.textAlign = 'left';

      // Flavor & live stat
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px sans-serif';
      ctx.fillText(def.flavor, cx + 10, cy + 28, cw - 20);

      ctx.fillStyle = '#7dd3fc';
      ctx.font = 'bold 10.5px sans-serif';
      ctx.fillText(upgradeStatSummary(def.id, info.lv, cfg), cx + 10, cy + 44, cw - 20);

      // Level progress bar
      const barY = cy + 62;
      const barW = cw - 20;
      roundRect(cx + 10, barY, barW, 5, 2.5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fill();
      roundRect(cx + 10, barY, Math.max(6, barW * (info.lv / MAX_UPGRADE_LV)), 5, 2.5);
      ctx.fillStyle = info.maxed ? '#2ee59d' : '#ffd43b';
      ctx.fill();

      // Upgrade button
      const btnH = 29;
      const btnY = cy + ch - btnH - 8;
      drawButton(`up-${def.id}`, cx + 9, btnY, cw - 18, btnH, {
        fill: info.maxed
          ? 'rgba(16, 185, 129, 0.25)'
          : (info.affordable ? '#ffd43b' : 'rgba(255, 255, 255, 0.10)'),
        stroke: info.maxed ? '#2ee59d' : null,
        radius: 6,
        onTap: () => {
          if (info.maxed) {
            showToast(`${def.name}已满级！`);
            return;
          }
          const res = g.upgradePart(def.id);
          if (!res.ok) {
            showToast(`定损金不足，还差 ¥${fmtNum(info.cost - g.coins)}`);
            vibrate('light');
            return;
          }
          if (window.game && window.game.applyHeroBuild) {
            window.game.applyHeroBuild(g.getRuntimeConfig(), { sparks: true });
          }
          vibrate('medium');
          showToast(res.tierChanged ? `${def.name} Lv.${res.newLv} · 新改装件已焊装上车！` : `${def.name} 升至 Lv.${res.newLv}`);
        }
      });
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillStyle = info.maxed ? '#5eead4' : (info.affordable ? '#111111' : '#94a3b8');
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(info.maxed ? '已满级 MAX' : `升级 ¥${fmtNum(info.cost)}`, cx + cw / 2, btnY + btnH / 2);
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
    });
  } else {
    // Tab 2: 5-Vehicle Selector + Spotlight + 3 P8 Cosmetics
    const pillGap = 6;
    const pillW = (innerW - pillGap * (VEHICLE_DEFS.length - 1)) / VEHICLE_DEFS.length;
    const pillH = 28;
    VEHICLE_DEFS.forEach((v, idx) => {
      const px = pad + idx * (pillW + pillGap);
      const selected = idx === ui.previewVehicleIdx;
      const owned = g.isVehicleOwned(v.id);
      drawButton(`vpill-${idx}`, px, contentY, pillW, pillH, {
        fill: selected ? 'rgba(255, 212, 59, 0.28)' : 'rgba(255, 255, 255, 0.07)',
        stroke: selected ? '#ffd43b' : (owned ? 'rgba(94, 234, 212, 0.4)' : 'rgba(255, 255, 255, 0.14)'),
        radius: 6,
        onTap: () => {
          ui.previewVehicleIdx = idx;
          if (window.game && window.game.applyHeroBuild) {
            // 实时在 3D 展车台预览所选车型（未购买只预览不写存档）
            const previewCfg = g.getRuntimeConfig();
            const tmpState = { ...g.state, selectedVehicleId: v.id };
            if (owned) {
              g.buyOrSelectVehicle(v.id);
              window.game.applyHeroBuild(g.getRuntimeConfig());
            } else {
              // 使用临时试看配置刷新 3D 预览
              g.setTrialVehicle(v.id);
              window.game.applyHeroBuild(g.getRuntimeConfig());
              g.clearTrialVehicle();
            }
          }
          vibrate('light');
          ui.dirty = true;
        }
      });
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillStyle = selected ? '#ffd43b' : (owned ? '#f1f5f9' : '#94a3b8');
      ctx.font = 'bold 10.5px sans-serif';
      const shortNames = ['普桑', '95捷达', '红的士', '皇冠3.0', '黄金桑'];
      ctx.fillText(shortNames[idx] || v.name.slice(0, 3), px + pillW / 2, contentY + pillH / 2);
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
    });

    // Focused vehicle detail card
    const v = VEHICLE_DEFS[ui.previewVehicleIdx] || VEHICLE_DEFS[0];
    const owned = g.isVehicleOwned(v.id);
    const active = g.selectedVehicleId === v.id;
    const cardY = contentY + pillH + 8;
    const cardH = Math.min(116, Math.max(96, contentH - pillH - 86));

    roundRect(pad, cardY, innerW, cardH, 10);
    ctx.fillStyle = 'rgba(20, 26, 40, 0.92)';
    ctx.fill();
    ctx.strokeStyle = active ? '#2ee59d' : 'rgba(255, 212, 59, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`${v.name}`, pad + 12, cardY + 10);

    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(`[${v.tag}]`, pad + 12 + ctx.measureText(v.name).width + 16, cardY + 12);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '11px sans-serif';
    ctx.fillText(`基础HP ${v.baseHp} · 车重 ${v.baseMassKg}kg · 极速 ×${v.speedMult.toFixed(2)}`, pad + 12, cardY + 32);

    ctx.fillStyle = '#5eead4';
    ctx.font = 'bold 11.5px sans-serif';
    ctx.fillText(`专属被动「${v.passiveName}」：${v.passiveDesc}`, pad + 12, cardY + 50, innerW - 24);

    const vBtnH = 30;
    const vBtnY = cardY + cardH - vBtnH - 8;
    const canBuy = !owned && g.coins >= v.price;
    drawButton('veh-action', pad + 10, vBtnY, innerW - 20, vBtnH, {
      fill: active
        ? 'rgba(16, 185, 129, 0.26)'
        : (owned || canBuy ? '#ffd43b' : 'rgba(255, 255, 255, 0.10)'),
      stroke: active ? '#2ee59d' : null,
      radius: 7,
      onTap: () => {
        const res = g.buyOrSelectVehicle(v.id);
        if (!res.ok) {
          showToast(`定损金不足，还差 ¥${fmtNum(v.price - g.coins)}`);
          vibrate('light');
          return;
        }
        if (window.game && window.game.applyHeroBuild) {
          window.game.applyHeroBuild(g.getRuntimeConfig(), { sparks: res.action === 'purchased' });
        }
        vibrate('medium');
        showToast(res.action === 'purchased' ? `恭喜提车：${v.name}！` : `已切换出战：${v.name}`);
      }
    });
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = active ? '#5eead4' : (owned || canBuy ? '#111111' : '#94a3b8');
    ctx.font = 'bold 12.5px sans-serif';
    ctx.fillText(
      active ? '当前出战座驾' : (owned ? '选择此车出战' : `¥${fmtNum(v.price)} 提车`),
      pad + innerW / 2,
      vBtnY + vBtnH / 2
    );
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    // 3 P8 Cosmetics row
    const cosY = cardY + cardH + 8;
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 10.5px sans-serif';
    ctx.fillText('趣味车顶/尾翼外饰（点击装配或购买）', pad, cosY);

    const cosBtnY = cosY + 16;
    const cosH = Math.max(44, footerY - cosBtnY - 10);
    const cosW = (innerW - 12) / 3;
    COSMETIC_DEFS.forEach((cos, i) => {
      const cx = pad + i * (cosW + 6);
      const cOwned = g.isCosmeticOwned(cos.id);
      const equipped = g.state.equippedCosmeticId === cos.id;
      const afford = !cOwned && g.coins >= cos.price;
      drawButton(`cos-${cos.id}`, cx, cosBtnY, cosW, cosH, {
        fill: equipped
          ? 'rgba(255, 212, 59, 0.26)'
          : (cOwned ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255, 255, 255, 0.06)'),
        stroke: equipped ? '#ffd43b' : (afford ? 'rgba(255, 212, 59, 0.55)' : 'rgba(255, 255, 255, 0.14)'),
        radius: 7,
        onTap: () => {
          const res = g.buyOrToggleCosmetic(cos.id);
          if (!res.ok) {
            showToast(`需要 ¥${fmtNum(cos.price)} 购买${cos.name}`);
            vibrate('light');
            return;
          }
          if (window.game && window.game.applyHeroBuild) {
            window.game.applyHeroBuild(g.getRuntimeConfig(), { sparks: res.action === 'purchased' });
          }
          vibrate('light');
          showToast(res.action === 'unequipped' ? `已卸下：${cos.name}` : `已装配：${cos.name}`);
        }
      });
      ctx.textAlign = 'center';
      ctx.fillStyle = equipped ? '#ffd43b' : '#f1f5f9';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(cos.name, cx + cosW / 2, cosBtnY + 9, cosW - 8);
      ctx.fillStyle = equipped ? '#5eead4' : (cOwned ? '#7dd3fc' : (afford ? '#ffd43b' : '#94a3b8'));
      ctx.font = '10px sans-serif';
      ctx.fillText(equipped ? '已装配' : (cOwned ? '点击装上' : `¥${fmtNum(cos.price)}`), cx + cosW / 2, cosBtnY + 26, cosW - 8);
      ctx.textAlign = 'left';
    });
  }

  // Drawer bottom action bar
  const closeW = Math.round(innerW * 0.34);
  const goX = pad + closeW + 10;
  const goW = innerW - closeW - 10;

  drawButton('garage-close', pad, footerY, closeW, footerH, {
    fill: 'rgba(255, 255, 255, 0.10)',
    stroke: 'rgba(255, 255, 255, 0.24)',
    radius: 9,
    onTap: closeGarageToCover
  });
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('收起回首页', pad + closeW / 2, footerY + footerH / 2);

  const goGrad = ctx.createLinearGradient(goX, footerY, goX + goW, footerY);
  goGrad.addColorStop(0, '#ffd43b');
  goGrad.addColorStop(0.55, '#ff8a1f');
  goGrad.addColorStop(1, '#ff2e55');
  drawButton('garage-launch', goX, footerY, goW, footerH, {
    fill: goGrad,
    radius: 9,
    onTap: launchFromCurrentState
  });
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('装好直接发车 ▶', goX + goW / 2, footerY + footerH / 2);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
}

function drawPlaying() {
  const game = window.game;
  const hudState = window.__wxHudState || {};
  const topY = Math.max(safeTop, 32);
  const leftMaxX = Math.max(210, (capsule.left || W - 104) - 10);

  // Top-left action pills (clear of WeChat capsule button)
  ctx.textBaseline = 'middle';
  drawButton('menu-btn', 12, topY, 54, 30, {
    fill: 'rgba(10, 12, 18, 0.65)',
    stroke: 'rgba(255, 212, 59, 0.5)',
    radius: 15,
    onTap: () => {
      ui.screen = 'cover';
      if (window.game && window.game.crash) window.game.crash.setMode(false);
      ui.dirty = true;
    }
  });
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('菜单', 39, topY + 15);

  const isCrash = !!(game && game.crash && game.crash.on);
  drawButton('mode-btn', 72, topY, 60, 30, {
    fill: isCrash ? 'rgba(255, 46, 85, 0.42)' : 'rgba(16, 185, 129, 0.38)',
    stroke: isCrash ? '#ff4769' : '#2ee59d',
    radius: 15,
    onTap: () => {
      if (game && game.crash) {
        ui.mode = isCrash ? 'safe' : 'crash';
        game.crash.setMode(!isCrash);
        ui.dirty = true;
      }
    }
  });
  ctx.fillStyle = '#ffffff';
  ctx.fillText(isCrash ? '车祸' : '安全', 102, topY + 15);

  if (138 + 54 <= leftMaxX) {
    drawButton('radio-btn', 138, topY, 54, 30, {
      fill: 'rgba(10, 12, 18, 0.62)',
      stroke: 'rgba(255, 255, 255, 0.25)',
      radius: 15,
      onTap: () => {
        if (game && game.sound) {
          game.sound.start();
          game.sound.radioSuivant();
          ui.dirty = true;
        }
      }
    });
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('电台', 165, topY + 15);
  }
  ctx.textBaseline = 'top';

  // Score & Speed header below capsule
  const headerY = Math.max(topY + 40, (capsule.bottom || topY + 32) + 8);
  const kmh = game && game.world && game.world.p ? Math.round(game.world.p.v * 3.6) : 0;

  // Speed pill on left (tap to toggle diagnostics overlay)
  ctx.textAlign = 'left';
  drawButton('speed-diag-btn', 12, headerY, 96, 44, {
    fill: ui.diagOpen ? 'rgba(14, 34, 52, 0.78)' : 'rgba(10, 12, 18, 0.56)',
    stroke: ui.diagOpen ? 'rgba(56, 189, 248, 0.7)' : null,
    radius: 8,
    onTap: () => { ui.diagOpen = !ui.diagOpen; ui.dirty = true; }
  });
  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px sans-serif';
  ctx.fillText('车速 KM/H', 22, headerY + 7);
  ctx.fillStyle = kmh >= 140 ? '#ff4769' : '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(String(kmh), 22, headerY + 20);

  // Crash damage counter on right
  if (isCrash && game && game.score) {
    const sc = game.score;
    const total = Math.round(sc.vu || sc.total || 0);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(10, 12, 18, 0.56)';
    roundRect(W - 178, headerY, 166, 44, 8);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.fillText('定损赔付', W - 22, headerY + 7);
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(`¥ ${fmtNum(total)}`, W - 22, headerY + 20);
  }

  // Player Vehicle HP Bar (crash mode)
  let afterHpY = headerY + 50;
  if (isCrash && game && game.playerHp) {
    const hpSnap = game.playerHp.snapshot();
    const cfg = getCfg();
    const hpX = 12;
    const hpW = W - 24;
    const hpH = 24;
    roundRect(hpX, afterHpY, hpW, hpH, 6);
    ctx.fillStyle = 'rgba(8, 12, 20, 0.68)';
    ctx.fill();
    ctx.strokeStyle = hpSnap.isCritical ? '#ff2e55' : 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = hpSnap.isCritical ? 1.5 : 1;
    ctx.stroke();

    const fillW = Math.max(0, (hpW - 4) * hpSnap.hpRatio);
    if (fillW > 2) {
      roundRect(hpX + 2, afterHpY + 2, fillW, hpH - 4, 4);
      ctx.fillStyle = hpSnap.hpRatio > 0.6 ? '#10b981' : (hpSnap.hpRatio > 0.35 ? '#f59e0b' : '#ef4444');
      ctx.fill();
    }

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(`${cfg ? cfg.vehicleName : '座驾'} HP ${hpSnap.hp}/${hpSnap.maxHp}`, hpX + 10, afterHpY + hpH / 2);

    ctx.textAlign = 'right';
    ctx.fillStyle = hpSnap.isCritical ? '#ffd43b' : '#e2e8f0';
    ctx.font = 'bold 10.5px sans-serif';
    ctx.fillText(
      hpSnap.wrecked ? '车辆报废中...' : (hpSnap.isCritical ? '濒危 · 绝境爆破就绪!' : `油箱充能 ${hpSnap.blastCharge}%`),
      hpX + hpW - 10,
      afterHpY + hpH / 2
    );
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    afterHpY += hpH + 8;

    // Combo & pop text below HP bar
    if (game.score) {
      const sc = game.score;
      if (sc.serie && sc.serie.pts > 0) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffff00';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(`连撞 +${fmtNum(sc.serie.pts)}  ×${sc.mult}`, W - 16, afterHpY);
      }
      if (sc.pop && sc.pop.length > 0) {
        const latest = sc.pop[sc.pop.length - 1];
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd43b';
        ctx.font = 'bold 15px sans-serif';
        ctx.fillText(`${latest.titre} ${latest.detail || ''}`, W / 2, afterHpY + 22);
      }
      ctx.textAlign = 'left';
    }

    // Bottom-right Secondary Fuel Tank Blast Circular Button (thumb hotzone)
    const bR = 36;
    const bx = W - 18 - bR;
    const by = H - safeBottom - 104;
    const ready = hpSnap.canBlast;

    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, bR, 0, Math.PI * 2);
    ctx.fillStyle = ready
      ? (hpSnap.isEmergencyBlast ? 'rgba(239, 68, 68, 0.90)' : 'rgba(255, 138, 31, 0.92)')
      : 'rgba(12, 16, 26, 0.72)';
    ctx.fill();
    ctx.strokeStyle = ready ? '#ffd43b' : 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = ready ? 2.6 : 1.5;
    ctx.stroke();

    // Charge ring arc
    const pct = ready ? 1 : Math.min(1, hpSnap.blastCharge / 100);
    if (pct > 0.01) {
      ctx.beginPath();
      ctx.arc(bx, by, bR - 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.strokeStyle = ready ? '#ffffff' : '#ffd43b';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = ready ? '#111111' : '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(ready ? (hpSnap.isEmergencyBlast ? '绝境爆!' : '油箱爆破') : '副油箱', bx, by - 7);
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = ready ? '#ffffff' : '#ffd43b';
    ctx.fillText(ready ? '点击引爆' : `${hpSnap.blastCharge}%`, bx, by + 11);
    ctx.restore();

    buttons.push({
      id: 'fuel-blast-btn',
      x: bx - bR - 6,
      y: by - bR - 6,
      w: (bR + 6) * 2,
      h: (bR + 6) * 2,
      onTap: () => {
        if (!window.game || !window.game.triggerFuelBlast) return;
        const r = window.game.triggerFuelBlast();
        if (r && r.ok) {
          showToast(r.emergency ? `绝境油箱爆破！掀翻 ${r.victims} 台车！` : `二段油箱爆破！掀翻 ${r.victims} 台车！`, 2000);
        } else {
          showToast('撞车充能满100%或残血35%即可引爆', 1400);
        }
        ui.dirty = true;
      }
    });
  }

  // Radio notification
  if (hudState.radioOn && hudState.radioTitle) {
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(10, 12, 18, 0.65)';
    roundRect(12, afterHpY + 4, 164, 34, 6);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.fillText(hudState.radioStation || '落日调频 FM', 20, afterHpY + 9);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(hudState.radioTitle, 20, afterHpY + 22);
  }

  // Coach subtitle bar near bottom
  ctx.textAlign = 'center';
  if (hudState.subOn && hudState.subText) {
    ctx.font = '13px sans-serif';
    const boxW = W - 28;
    const lines = wrapLines(`${hudState.subBadge || '牛教练'}：${hudState.subText}`, boxW - 24).slice(0, 3);
    const boxH = 18 + lines.length * 19;
    const boxY = H - safeBottom - 36 - boxH;
    roundRect(14, boxY, boxW, boxH, 9);
    ctx.fillStyle = 'rgba(8, 10, 16, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 212, 59, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    lines.forEach((ln, i) => {
      ctx.fillText(ln, 26, boxY + 11 + i * 19);
    });
  }

  // Bottom touch hint
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.font = '12px sans-serif';
  ctx.fillText(
    hudState.hintOn && hudState.hint ? hudState.hint : '单指按住加速 · 左右滑动转向 · 双指刹车',
    W / 2,
    H - safeBottom - 20
  );
  ctx.textAlign = 'left';
}

function drawSettlement() {
  const s = ui.summary || {};
  const gMgr = getGarage();
  // 修复：兼容 score.finalizeRound() 返回的 pts 字段
  const pts = Math.round(s.pts ?? s.total ?? 0);
  const flatBonus = Math.round(s.flatBonus || 0);
  const addedCoins = Math.round(s.addedCoins ?? (pts + flatBonus));
  const coinsTotal = gMgr ? gMgr.coins : Math.round(s.coinsAfter || 0);
  const g = gradeOf(pts);

  ctx.fillStyle = 'rgba(6, 7, 12, 0.78)';
  ctx.fillRect(0, 0, W, H);

  const pad = 18;
  const cardW = W - pad * 2;
  const cardY = safeTop + 20;
  const cardH = Math.min(390, H - cardY - safeBottom - 168);

  roundRect(pad, cardY, cardW, cardH, 12);
  ctx.fillStyle = 'rgba(12, 15, 24, 0.94)';
  ctx.fill();
  ctx.strokeStyle = '#ffd43b';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText(`1994 事故定损赔付单 · ${s.vehicleName || '教练车'}`, pad + 16, cardY + 16);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText('本局车辆报废结算', pad + 16, cardY + 34);

  // Grade pill
  roundRect(pad + cardW - 98, cardY + 16, 82, 46, 8);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.strokeStyle = g.color;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = g.color;
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(g.code, pad + cardW - 57, cardY + 21);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '10px sans-serif';
  ctx.fillText(g.label, pad + cardW - 57, cardY + 47);

  // Total amount + wallet deposit
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '11.5px sans-serif';
  ctx.fillText(flatBonus > 0 ? `本局定损 + ¥${fmtNum(flatBonus)} 全险返现` : '本局事故定损入账', pad + 16, cardY + 80);
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 32px sans-serif';
  ctx.fillText(`+ ¥ ${fmtNum(addedCoins)}`, pad + 16, cardY + 98);

  ctx.fillStyle = '#5eead4';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`当前汽修厂资金：¥ ${fmtNum(coinsTotal)}`, pad + 16, cardY + 138);

  // KPIs
  const kpiY = cardY + 166;
  const kpis = [
    ['撞毁车辆', `${s.autos || 0} 台`],
    ['毁坏公物', `${s.objets || 0} 件`],
    ['最高连撞', `×${s.maxMult || 1}`],
    ['翻滚次数', `${s.tours || 0} 周`]
  ];
  const kw = (cardW - 32 - 14) / 2;
  kpis.forEach(([k, v], i) => {
    const x = pad + 16 + (i % 2) * (kw + 14);
    const y = kpiY + Math.floor(i / 2) * 50;
    roundRect(x, y, kw, 42, 6);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10.5px sans-serif';
    ctx.fillText(k, x + 10, y + 6);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(v, x + 10, y + 22);
  });

  // Action buttons
  const btnY = cardY + cardH + 14;
  const halfW = (cardW - 10) / 2;
  const affordCnt = gMgr ? gMgr.countAffordableUpgrades() : 0;

  // Primary row: Upgrade in Garage + Retry
  drawButton('st-garage', pad, btnY, halfW, 48, {
    fill: 'rgba(22, 54, 88, 0.94)',
    stroke: affordCnt > 0 ? '#ffd43b' : '#38bdf8',
    strokeWidth: affordCnt > 0 ? 1.8 : 1.2,
    radius: 9,
    onTap: () => {
      ui.summary = null;
      openGarage('upgrades');
    }
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('进车库改装', pad + halfW / 2, btnY + 11);
  ctx.fillStyle = affordCnt > 0 ? '#ffd43b' : '#93c5fd';
  ctx.font = 'bold 10px sans-serif';
  ctx.fillText(affordCnt > 0 ? `可升 ${affordCnt} 项!` : '强化装甲/引擎', pad + halfW / 2, btnY + 29);

  if (affordCnt > 0) {
    ctx.beginPath();
    ctx.arc(pad + halfW - 10, btnY + 10, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ff2e55';
    ctx.fill();
  }

  drawButton('st-retry', pad + halfW + 10, btnY, halfW, 48, {
    fill: '#ffd43b',
    radius: 9,
    onTap: launchFromCurrentState
  });
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('再来一局 ▶', pad + halfW + 10 + halfW / 2, btnY + 16);

  drawButton('st-home', pad, btnY + 58, halfW, 40, {
    fill: 'rgba(255, 255, 255, 0.10)',
    stroke: 'rgba(255, 255, 255, 0.25)',
    radius: 8,
    onTap: () => {
      ui.screen = 'cover';
      ui.summary = null;
      if (window.game && window.game.crash) window.game.crash.setMode(false);
      ui.dirty = true;
    }
  });
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 13.5px sans-serif';
  ctx.fillText('返回主菜单', pad + halfW / 2, btnY + 71);

  drawButton('st-share', pad + halfW + 10, btnY + 58, halfW, 40, {
    fill: '#07c160',
    radius: 8,
    onTap: () => {
      if (typeof wx.shareAppMessage === 'function') {
        wx.shareAppMessage({
          title: `我在《安全驾驶·车祸警示录》撞出 ¥${fmtNum(pts)}（${g.code}级：${g.label}），来试试！`
        });
      }
    }
  });
  ctx.fillStyle = '#ffffff';
  ctx.fillText('转发战绩', pad + halfW + 10 + halfW / 2, btnY + 71);
  ctx.textAlign = 'left';
}

function drawToastOverlay() {
  if (!ui.toastText || Date.now() > ui.toastUntil) return;
  ctx.save();
  ctx.font = 'bold 12px sans-serif';
  const tw = Math.min(W - 40, ctx.measureText(ui.toastText).width + 28);
  const tx = (W - tw) / 2;
  const ty = Math.max(safeTop + 72, (capsule.bottom || safeTop + 32) + 42);
  roundRect(tx, ty, tw, 30, 15);
  ctx.fillStyle = 'rgba(10, 14, 24, 0.90)';
  ctx.fill();
  ctx.strokeStyle = '#ffd43b';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd43b';
  ctx.fillText(ui.toastText, W / 2, ty + 15.5, tw - 16);
  ctx.restore();
}

function drawDiagOverlay() {
  const hudState = window.__wxHudState || {};
  const errText = hudState.error || '';
  if (errText) {
    const ey = Math.max(safeTop + 40, (capsule.bottom || safeTop + 32) + 58);
    roundRect(12, ey, W - 24, 36, 6);
    ctx.fillStyle = 'rgba(180, 24, 48, 0.9)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(`ERR: ${errText.slice(0, 60)}`, 20, ey + 11, W - 40);
  }
  if (!ui.diagOpen) return;

  const d = window.__wxDiag || {};
  const x = 14;
  const y = Math.max(safeTop + 88, (capsule.bottom || safeTop + 32) + 60);
  const w = W - 28;
  const lines = [
    `GL: ${(d.version || '?').slice(0, 32)}`,
    `GPU: ${(d.renderer || '?').slice(0, 34)}`,
    `LDR:${d.ldr} ENV:${d.envOn} Scene:${d.sceneOk} Sh:${d.heroShOk} VAO:${d.vaoMode || '?'}`,
    `Box:${d.nBoxes || 0} Palm:${d.nPalms || 0} Ppl:${d.nPeople || 0} Car:${d.drawCars || 0}+${d.nCarBox || 0}`,
    `Hero: ${d.hero || '?'} | Pieton: ${d.pietons || '?'}`,
    `Coach: ${d.coach || '?'} | Audio: ${d.audio || '?'}`,
    `glErr: ${d.glErr || 0}${d.glbErr ? ' | glbErr: ' + d.glbErr : ''}`
  ];
  const h = 16 + lines.length * 17;
  roundRect(x, y, w, h, 8);
  ctx.fillStyle = 'rgba(6, 10, 18, 0.88)';
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '11px monospace';
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, x + 10, y + 9 + idx * 17, w - 20);
  });
}

function redrawHudCanvas() {
  if (!ctx) return;
  buttons = [];
  ctx.save();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  if (ui.screen === 'cover') drawCover();
  else if (ui.screen === 'garage') drawGarage();
  else if (ui.screen === 'settlement') drawSettlement();
  else drawPlaying();
  drawToastOverlay();
  drawDiagOverlay();
  ctx.restore();
}

let hudRes = null;
let diagLogged = false;
function initHudGl(gl) {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vs, HUD_VS);
  gl.compileShader(vs);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(fs, HUD_FS);
  gl.compileShader(fs);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);

  const vao = gl.createVertexArray();
  const uLoc = gl.getUniformLocation(prog, 'uHudTex');
  return { prog, tex, vao, uLoc };
}

window.__wxHudMarkDirty = () => { ui.dirty = true; };

window.__wxHudOnTouchStart = (x, y, id) => {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      if (b.onTap) b.onTap();
      return true;
    }
  }
  if (ui.screen === 'garage') {
    const drawerTop = Math.max(Math.round(H * 0.45), safeTop + 175);
    ui.drag.active = true;
    ui.drag.id = id;
    ui.drag.lastX = x;
    ui.drag.lastY = y;
    ui.drag.startY = y;
    ui.drag.zone = y < drawerTop ? 'showcase' : 'drawer';
    return true;
  }
  return ui.screen !== 'playing';
};

window.__wxHudOnTouchMove = (x, y, id) => {
  if (!ui.drag.active || ui.drag.id !== id) return;
  const dx = x - ui.drag.lastX;
  const dy = y - ui.drag.lastY;
  ui.drag.lastX = x;
  ui.drag.lastY = y;
  if (ui.screen === 'garage' && ui.drag.zone === 'showcase') {
    if (window.game && window.game.rotateShowcase) {
      window.game.rotateShowcase(dx);
    }
  } else if (ui.screen === 'garage' && ui.drag.zone === 'drawer') {
    if (y - ui.drag.startY > 48 && Math.abs(dy) > Math.abs(dx) * 1.4) {
      ui.drag.active = false;
      closeGarageToCover();
    }
  }
};

window.__wxHudOnTouchEnd = (x, y, id) => {
  if (ui.drag.active && ui.drag.id === id) {
    ui.drag.active = false;
    ui.drag.id = null;
  }
};

window.__wxHudCanEndRound = () => ui.screen === 'playing';
window.__wxHudIsPaused = () => ui.screen === 'settlement';

window.__wxOnRoundEnd = (summary) => {
  if (ui.screen !== 'playing') return false;
  ui.screen = 'settlement';
  ui.summary = summary || {};
  ui.dirty = true;
  return true;
};

window.__onAfterFinalRender = (gl, mainCanvas) => {
  if (!hudRes) hudRes = initHudGl(gl);
  if (!diagLogged && window.__wxDiag && window.__wxDiag._f >= 10) {
    diagLogged = true;
    console.log('[WechatSG] diag', JSON.stringify(window.__wxDiag));
  }
  const now = Date.now();
  const toastActive = ui.toastText && now <= ui.toastUntil;
  const interval = ui.screen === 'playing' ? 120 : (toastActive ? 350 : (ui.diagOpen ? 1000 : 1e12));
  if (ui.dirty || (ui.toastText && now > ui.toastUntil) || now - ui.lastRedrawAt >= interval) {
    if (ui.toastText && now > ui.toastUntil) ui.toastText = '';
    redrawHudCanvas();
    ui.lastRedrawAt = now;
    ui.dirty = false;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, hudRes.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hudCanvas);
  } else {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, hudRes.tex);
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, mainCanvas.width, mainCanvas.height);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(hudRes.prog);
  gl.uniform1i(hudRes.uLoc, 0);
  gl.bindVertexArray(hudRes.vao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
  gl.disable(gl.BLEND);
};
