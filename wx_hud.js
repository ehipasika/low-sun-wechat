import { createCoachMotion, drawCoachHud, recordedCoachFrame } from './src/coach_hud.js';
import { loadCoachAtlas } from './wx_assets.js';
import { STAGES } from './src/menu.js';
import { createArcade } from './src/arcade_ui.js';
import { VEHICLE_DEFS } from './src/core/garage.js';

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
  screen: 'cover',
  garageTab: 'upgrades',
  previewVehicleIdx: 0,
  stageIdx: 0,
  mode: 'crash',
  progress: null,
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
  if (getGarage()?.state.driver.noBuzz) return;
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

let coachPortrait = null;
let coachAtlas = null;
let atlasLoading = false, atlasAttempts = 0, atlasRetryAt = 0;
const coachMotion = createCoachMotion();
if (typeof wx.createImage === 'function') {
  const portrait = wx.createImage();
  portrait.onload = () => { coachPortrait = portrait; ui.dirty = true; };
  portrait.src = 'src/coach_lam.png';
}

// Never block driving or subtitles on the optional animation download.
function requestCoachAtlas() {
  if (coachAtlas || atlasLoading || atlasAttempts >= 2 || Date.now() < atlasRetryAt) return;
  atlasLoading = true;
  atlasAttempts++;
  loadCoachAtlas().then(image => {
    atlasLoading = false;
    coachAtlas = image;
    ui.dirty = true;
  }, () => {
    atlasLoading = false;
    atlasRetryAt = Date.now() + 15000;
  });
}

function getGarage() {
  return window.game && window.game.garage ? window.game.garage : null;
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
    if (ui.summary) {
      const st=STAGES[ui.stageIdx];
      window.game.resetStageState(st.s0,st.d0,st.cruise);
      window.game.applyHeroBuild(g.getRuntimeConfig());
      ui.summary=null;
    }
    window.game.setGarageShowcase(true, undefined, arcade.garageLayout);
  }
  vibrate('light');
  ui.dirty = true;
}

function closeGarageToCover() {
  const g = getGarage();
  g?.clearTrialVehicle();
  window.game?.crash?.setMode(false);
  ui.summary = null;
  const st = STAGES[ui.stageIdx] || STAGES[0];
  ui.screen = 'cover';
  if (window.game) {
    if (window.game.setGarageShowcase) window.game.setGarageShowcase(false, st.cruise);
    if (window.game.applyHeroBuild && g) window.game.applyHeroBuild(g.getRuntimeConfig());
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

const arcade = createArcade({
  ctx, W, H, safeTop, safeBottom, ui, hit: b => buttons.push(b),
  portrait: () => coachPortrait, toast: showToast, launch: launchFromCurrentState,
  openGarage, home: closeGarageToCover
});

function drawSpeedometer(x,y,kmh) {
  ctx.save();
  ctx.translate(x+52,y+53);
  const start = Math.PI*.82, sweep = Math.PI*1.36;
  function arc(a,b,color,radius,width) {
    ctx.beginPath();
    ctx.arc(0,0,radius,start+sweep*a,start+sweep*b);
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
  }
  ctx.beginPath();ctx.arc(0,0,51,start,start+sweep);ctx.closePath();
  ctx.fillStyle='rgba(7,11,21,.92)';ctx.fill();
  arc(0,.7,'#1763ff',50,4);arc(.7,1,'#ef2f32',50,4);
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle='#fff';ctx.font='bold 8px sans-serif';
  for(let n=0;n<=14;n++) {
    const a=start+n*sweep/14;
    arc(n/14-.004,n/14+.004,'white',46,n%2?3:5);
    if(n%2===0)ctx.fillText(String(n*10),Math.cos(a)*37,Math.sin(a)*36);
  }
  ctx.save();ctx.rotate(start+sweep*Math.max(0,Math.min(1,kmh/140)));
  ctx.fillStyle='#ff3939';ctx.fillRect(23,-1.6,22,3.2);ctx.restore();
  ctx.transform(1,0,-.13,1,0,0);
  ctx.font='bold 25px sans-serif';ctx.fillText(String(kmh),0,-1,46);
  ctx.font='bold 10px sans-serif';ctx.fillText('KM/H',0,18);
  ctx.restore();
  buttons.push({id:'speed-diag-btn',x,y,w:104,h:80,onTap:()=>{ui.diagOpen=!ui.diagOpen;ui.dirty=true;}});
}

function drawPlaying(viewer) {
  if (!coachAtlas) requestCoachAtlas();
  const h = viewer ? (viewer.frame?.hud || {}) : null;
  // Older or partial recordings may lack the vehicle instruments. Never
  // substitute the viewer's live vehicle state for missing recorded values.
  const hp = h?.hp;
  const hasHp = hp && [hp.hp,hp.maxHp,hp.hpRatio,hp.blastCharge].every(Number.isFinite);
  const game = h ? {
    world: viewer.world, crash: viewer.crash, coach: { bp: h.bp },
    playerHp: hasHp ? { snapshot: () => hp } : null,
    score: { total: h.total, serie: h.combo && { pts: h.combo[0] }, mult: h.combo?.[1],
      pop: h.popup && [{ titre: h.popup[0], detail: h.popup[1] }] }
  } : window.game;
  const hudState = h ? { subOn: !!h.text, subText: h.text, hintOn: !!h.hint, hint: h.hint,
    radioOn: !!h.radio, radioStation: h.radio?.[0], radioTitle: h.radio?.[1] } : window.__wxHudState || {};
  const isCrash = !!game?.crash?.on;
  const topY = Math.max(safeTop, 32);
  const leftMaxX = Math.max(210, (capsule.left || W - 104) - 10);

  // Top-left action pills (clear of WeChat capsule button)
  if (!viewer) {
  ctx.textBaseline = 'middle';
  drawButton('menu-btn', 12, topY, 54, 30, {
    fill: 'rgba(10, 12, 18, 0.65)',
    stroke: 'rgba(255, 212, 59, 0.5)',
    radius: 15,
    onTap: () => {
      ui.screen = 'paused';
      ui.dirty = true;
    }
  });
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('暂停', 39, topY + 15);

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
  if (game?.replay?.available && !game.crash.cam.on) {
    const wide = leftMaxX >= 256;
    replayButton('watch-last', wide ? 198 : 12, wide ? topY : topY + 148, 58, 30,
      '回看', () => game.replay.play(), true);
  }
  }
  ctx.textBaseline = 'top';

  // Score & Speed header below capsule
  const headerY = Math.max(topY + 40, (capsule.bottom || topY + 32) + 8);
  const kmh = game && game.world && game.world.p ? Math.round(game.world.p.v * 3.6) : 0;

  drawSpeedometer(W-113,headerY,kmh);
  if (isCrash && game?.score) {
    const sc = game.score;
    const total = Math.round(sc.vu || sc.total || 0);
    ctx.save();
    ctx.translate(16,headerY+4);
    ctx.transform(1,0,-.14,1,0,0);
    ctx.fillStyle='rgba(7,11,21,.91)';
    ctx.fillRect(0,0,W-143,32);
    ctx.textAlign='left';
    ctx.fillStyle='#ffdb00';ctx.font='bold 13px sans-serif';
    ctx.fillText('定损',10,9);
    ctx.textAlign='right';
    ctx.font='bold 20px sans-serif';ctx.fillStyle='#fff';
    ctx.fillText('¥ '+fmtNum(total),W-154,5,W-205);
    ctx.restore();
  }

  const speaking = !viewer && hudState.subOn && hudState.subText;
  const motion = viewer ? recordedCoachFrame(coachAtlas, h.pose)
    : coachMotion(coachAtlas, speaking ? game?.coach?.activeEntry : null, Date.now());
  if (!viewer) {
    hudState.coachPose = motion ? motion.row * 9 + motion.column : -1;
    hudState.poseEntry = motion ? game.coach.activeEntry : null;
  }
  const coachTop = getGarage()?.state.driver.noSub ? H - safeBottom - (viewer ? 102 : 0) : drawCoachHud(ctx, W, H - safeBottom - (viewer ? 102 : 0), coachPortrait,
    game && game.coach && game.coach.bp, hudState.subOn ? hudState.subText : '',
    hudState.hintOn && hudState.hint, motion);

  // Player Vehicle HP Bar (crash mode)
  let afterHpY = headerY + 43;
  if (isCrash && game && game.playerHp) {
    const hpSnap = game.playerHp.snapshot();
    const hpX = 12;
    const hpW = W - 143;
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
      ctx.fillStyle = hpSnap.hpRatio > 0.6 ? '#094ee7' : (hpSnap.hpRatio > 0.35 ? '#f59e0b' : '#ef4444');
      ctx.fill();
    }

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('耐久  '+Math.round(hpSnap.hpRatio*100)+'%',hpX+9,afterHpY+12);
    ctx.textAlign = 'right';
    ctx.fillText(hpSnap.wrecked ? '车辆报废' : hpSnap.isCritical ? '绝境爆破就绪' :
      '充能 '+hpSnap.blastCharge+'%',hpX+hpW-9,afterHpY+12,hpW-90);
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    afterHpY += hpH + 20;

    // Combo & pop text below HP bar
    if (game.score) {
      const sc = game.score;
      if (sc.serie && sc.serie.pts > 0) {
        ctx.save();
        ctx.translate(W-70,afterHpY+12);ctx.rotate(-.09);
        ctx.fillStyle='#101421';ctx.fillRect(-60,-16,120,32);
        ctx.fillStyle='#ffdb00';ctx.fillRect(-58,-14,116,28);
        ctx.fillStyle='#101421';ctx.font='bold 15px sans-serif';ctx.textAlign='center';
        ctx.fillText('×'+sc.mult+' 连撞  +'+fmtNum(sc.serie.pts),0,-8,107);
        ctx.restore();
      }
      if (sc.pop && sc.pop.length > 0) {
        const latest = sc.pop[sc.pop.length - 1];
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd43b';
        ctx.font = 'bold 15px sans-serif';
        ctx.fillText(`${latest.titre} ${latest.detail || ''}`, W / 2, afterHpY + 36);
      }
      ctx.textAlign = 'left';
    }

    // Bottom-right Secondary Fuel Tank Blast Circular Button (thumb hotzone)
    const bR = 36;
    const bx = W - 18 - bR;
    const by = coachTop - 48;
    const ready = hpSnap.canBlast;

    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, bR, 0, Math.PI * 2);
    ctx.fillStyle = ready
      ? (hpSnap.isEmergencyBlast ? 'rgba(239, 68, 68, 0.90)' : '#ffdb00')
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
    ctx.fillText(ready ? (hpSnap.isEmergencyBlast ? '绝境爆!' : '油箱爆破') : '爆破', bx, by - 7);
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = ready ? '#101421' : '#ffd43b';
    ctx.fillText(ready ? (viewer ? '已就绪' : '点击引爆') : `${hpSnap.blastCharge}%`, bx, by + 11);
    ctx.restore();

    if (!viewer) buttons.push({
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

  ctx.textAlign = 'left';
}

function replayButton(id, x, y, w, height, label, onTap, gold = false) {
  ctx.save();
  drawButton(id, x, y, w, height, { fill: gold ? '#ffd43b' : 'rgba(9,14,23,.85)',
    stroke: gold ? null : 'rgba(255,255,255,.6)', radius: 4, onTap });
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = gold ? '#15171d' : '#fff';
  ctx.fillText(label, x + w / 2, y + height / 2);
  ctx.restore();
}

let scrub = null;
function drawReplay(v) {
  const r = window.game.replay;
  if (!v.clean && v.frame) drawPlaying(v);
  buttons = []; // Recorded HUD is read-only.
  const y = Math.max(safeTop, 32);
  replayButton('replay-exit', 12, y, 54, 30, '退出', () => r.close());
  replayButton('replay-audio', 72, y, 54, 30, v.silent ? '开声' : '静音', () => r.mute());
  replayButton('replay-hud', 132, y, 66, 30, v.clean ? '显仪表' : '隐仪表', () => {
    v.clean = !v.clean; ui.dirty = true;
  });
  if(v.clean) {
    ctx.save(); ctx.translate(18,y+40);ctx.transform(1,0,-.17,1,0,0);
    ctx.fillStyle='#ffdb00';ctx.fillRect(0,0,146,35);
    ctx.fillStyle='#090d17';ctx.font='bold 23px sans-serif';ctx.fillText('碰撞回放  ///',9,5);
    ctx.restore();
  }
  const barY = H - safeBottom - 58, width = W - 206;
  ctx.fillStyle='rgba(9,14,23,.9)';ctx.fillRect(0,barY-44,W,H-barY+44);
  const cell=(W-36)/5;
  ['自动','原镜头','追车','侧拍','俯视'].forEach((label,i)=>{
    replayButton('replay-angle-'+i,10+i*(cell+4),barY-38,cell,32,label,
      ()=>r.angle(i),v.angle===i);
  });
  ctx.fillStyle = 'rgba(9,14,23,.86)';
  roundRect(10, barY, W - 20, 50, 16);
  ctx.fill();
  const {loading,received,total,retry}=v.clip;
  replayButton('replay-play', 18, barY + 8, 52, 34, !loading && v.elapsed >= v.duration ? '重播' :
    v.paused ? '继续' : '暂停', () => r.toggle());
  replayButton('replay-share', W - 114, barY + 6, 99, 39, retry?'重新下载':loading?received+'/'+total:'分享本局回放',
    () => retry?retry():!loading && window.__wxShareReplay(), !loading||!!retry);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  const angle=['自动','原镜头','追车','侧拍','俯视'][v.visibleAngle||1];
  const state=retry?'下载中断':loading?v.buffering?'缓冲中':'已缓冲':angle;
  ctx.fillText(`${state}  ${v.elapsed.toFixed(1)} / ${v.duration.toFixed(1)} s`, 81 + width / 2, barY + 10);
  ctx.fillStyle = '#475569';
  ctx.fillRect(81, barY + 32, width, 3);
  ctx.fillStyle = '#ffd43b';
  const progress = v.duration?width * v.elapsed / v.duration:0;
  ctx.fillRect(81, barY + 32, progress, 3);
  ctx.fillStyle='#f8fafc';
  for(const t of v.cuts) if(t>0) ctx.fillRect(81+width*t/v.duration,barY+29,1.5,9);
  ctx.fillStyle='#ffd43b';
  ctx.beginPath(); ctx.arc(81 + progress, barY + 33, 5, 0, Math.PI * 2); ctx.fill();
  buttons.push({ id: 'replay-seek', x: 81, y: barY, w: width, h: 50 });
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
  const viewer = window.game?.replay?.viewer;
  if (viewer || ui.screen === 'playing') arcade.hideProfileButton();
  if (viewer) drawReplay(viewer);
  else if (ui.screen === 'playing') drawPlaying();
  else arcade.draw();
  drawToastOverlay();
  if (!viewer) drawDiagOverlay();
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
  const replay = window.game?.replay;
  if (ui.progress != null) return true;
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (!!replay?.viewer !== b.id.startsWith('replay-')) continue;
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      if (b.id === 'replay-seek') {
        scrub = { id, x: b.x, w: b.w };
        replay.seek((x - b.x) / b.w);
      }
      const screen = ui.screen;
      if (b.onTap) b.onTap();
      if (screen !== ui.screen || ui.dirty) buttons = [];
      return true;
    }
  }
  if (replay?.viewer) return true;
  if (ui.screen === 'garage') {
    const drawerTop = arcade.garageLayout.deck;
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
  if (scrub && scrub.id === id) return window.game.replay.seek((x - scrub.x) / scrub.w);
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
  if (scrub && scrub.id === id) scrub = null;
  if (ui.drag.active && ui.drag.id === id) {
    ui.drag.active = false;
    ui.drag.id = null;
  }
};

window.__wxReplayClosed = () => { buttons = []; scrub = null; ui.dirty = true; };
window.__wxReplayError = message => showToast(message, 3000);
window.__wxHudCanEndRound = () => !window.game?.replay?.viewer && ui.screen === 'playing';
window.__wxHudIsPaused = () => ui.screen === 'settlement' || ui.screen === 'paused';

window.__wxOnRoundEnd = (summary) => {
  if (ui.screen !== 'playing') return false;
  ui.screen = 'settlement';
  ui.summary = summary || {};
  arcade.record(ui.summary);
  buttons = [];
  ui.dirty = true;
  return true;
};

window.__wxBootProgress = (gl, canvas, value) => {
  if (value === ui.progress && !ui.dirty) return;
  ui.progress = value;
  ui.dirty = true;
  if (value != null) window.__onAfterFinalRender(gl, canvas);
};

window.__onAfterFinalRender = (gl, mainCanvas) => {
  if (!hudRes) hudRes = initHudGl(gl);
  if (!diagLogged && window.__wxDiag && window.__wxDiag._f >= 10) {
    diagLogged = true;
    console.log('[WechatSG] diag', JSON.stringify(window.__wxDiag));
  }
  const now = Date.now();
  const toastActive = ui.toastText && now <= ui.toastUntil;
  const interval = window.game?.replay?.viewer ? 50 : ui.screen === 'playing' ? 120 : (toastActive ? 350 : (ui.diagOpen || ui.screen === 'settlement' ? 1000 : 30000));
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
