// One 9-column row per gesture in coach_motion.webp, in original GIF order.
const frameMs = [120, 150, 110, 150, 120, 150];
// A single index in the recorded HUD preserves both the gesture and its exact
// frame across pauses and seeks. Old recordings have no pose.
export function recordedCoachFrame(atlas, pose) {
  if (!atlas || !Number.isInteger(pose) || pose < 0 || pose >= frameMs.length * 9) return null;
  return { image: atlas, row: Math.floor(pose / 9), column: pose % 9 };
}

export function coachGesture({ emotion, scene = '', bp = 0, trigger }) {
  if (trigger === 'near_ped' || trigger === 'ahead_ped' || trigger === 'wrong_way' ||
      trigger === 'steer_river' || trigger === 'sidewalk') return 4;
  if (trigger === 'bp_overload') return 5;
  switch (emotion) {
    case '暴怒': return 2;
    case '无奈': return 1;
    case '绝望': return 5;
    case '黑色幽默': return 3;
    case '恶毒': return 0;
    case '地狱S级':
      if (/珠江|翻滚|爆炸/.test(scene)) return 4;
      return bp >= 80 ? 5 : 2;
    case '地狱A级':
      if (/车内特写/.test(scene)) return 1;
      return /商铺|特色车/.test(scene) ? 3 : 0;
    default: return 0;
  }
}

// A spoken line can span multiple subtitle chunks. Only a new voice entry resets the clock.
export function createCoachMotion() {
  let current = null, started = 0;
  const frame = { image: null, row: 0, column: 0 };
  return (atlas, entry, now) => {
    if (current !== entry) {
      current = entry;
      started = now;
      if (entry) frame.row = coachGesture(entry);
    }
    if (!entry || !atlas || entry.interrupted || entry.completed) return null;
    frame.image = atlas;
    frame.column = Math.floor(Math.max(0, now - started) / frameMs[frame.row]) % 9;
    return frame;
  };
}

// Logical pixels. Reserve a stable touch zone above the caption, even between lines.
export function drawCoachHud(ctx, width, bottom, portrait, pressure, text, hint, motion = null) {
  const pad = Math.round(width * 0.04);
  const size = Math.min(12, Math.max(10.5, width / 34));
  const leading = Math.ceil(size * 1.3);
  const headW = Math.round(Math.min(108, width * 0.264));
  const left = pad + 10, right = width - pad - 10;
  const value = Math.max(0, Math.min(100, Math.round(pressure || 0)));
  const gold = '#ffd400';
  const body = size + 'px sans-serif';
  const bold = 'bold ' + body;
  const label = '冧SIR：';
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = bold;
  const indent = ctx.measureText(label).width + 2;
  ctx.font = body;
  const lines = [];
  let line = '';
  for (const ch of text || '') {
    const space = right - left - (lines.length ? 0 : indent);
    if (line && ctx.measureText(line + ch).width > space) {
      // Keep terminal punctuation with the preceding character on narrow screens.
      const tail = /[，。！？、；：…）》」”]/.test(ch) && line.length > 1
        ? line.match(/.[，。！？、；：…）》」”]*$/u)?.[0] || '' : '';
      lines.push(line.slice(0, line.length - tail.length));
      line = tail;
    }
    line += ch;
  }
  if (line) lines.push(line);

  function panel(y, h) {
    ctx.fillStyle = 'rgba(9, 13, 23, 0.92)';
    ctx.fillRect(pad, y, width - pad * 2, h);
    ctx.strokeStyle = 'rgba(195, 210, 237, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pad + 0.5, y + 0.5, width - pad * 2 - 1, h - 1);
  }
  const base = bottom - 41;
  const reserve = base - 40 - leading * 3;
  const top = lines.length ? base - 42 - leading * Math.max(2, lines.length) : base - 35;
  panel(top, base - top);
  if (motion && lines.length) {
    const { image, column, row } = motion;
    const side = Math.round(headW * 1.1);
    ctx.drawImage(image, column * 144, row * 144, 144, 144, pad, top - side, side, side);
  } else if (portrait) {
    const w = lines.length ? headW : Math.round(headW * 0.47);
    const h = Math.round(w * portrait.height / portrait.width);
    // Account for the 15 transparent rows below the original 1402px sticker.
    ctx.drawImage(portrait, pad, top - h + h * 15 / 1402, w, h);
  }
  ctx.font = bold;
  ctx.fillStyle = '#fff';
  ctx.fillText('冧SIR 崩溃血压', left, top + 12);
  ctx.textAlign = 'right';
  ctx.fillStyle = value >= 80 ? '#ffaaa3' : '#fff';
  ctx.fillText(value + ' / 100', right, top + 12);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#424857';
  ctx.fillRect(left, top + 21, right - left, 7);
  ctx.fillStyle = '#e5272b';
  ctx.fillRect(left, top + 21, (right - left) * value / 100, 7);
  if (lines.length) {
    const y = top + 35 + leading / 2;
    ctx.fillStyle = gold;
    ctx.fillText(label, left, y);
    ctx.font = body;
    ctx.fillStyle = '#fff';
    lines.forEach((s, i) => ctx.fillText(s, left + (i ? 0 : indent), y + i * leading));
  }

  panel(bottom - 33, 33);
  const tip = hint || '单指按住加速，左右滑动转向，双指刹车';
  ctx.font = body;
  const tw = Math.min(ctx.measureText(tip).width, width - 2 * pad - 40);
  const tx = (width - tw + 22) / 2;
  ctx.fillStyle = '#fff';
  ctx.fillText(tip, tx, bottom - 16, tw);
  ctx.translate(tx - 16, bottom - 18);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, -2, 4, Math.PI * 0.8, Math.PI * 2.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-1, 3);
  ctx.lineTo(-1, -2);
  ctx.quadraticCurveTo(0, -4, 1, -2);
  ctx.lineTo(1, 0);
  ctx.lineTo(6, 2);
  ctx.lineTo(5, 8);
  ctx.lineTo(0, 8);
  ctx.lineTo(-4, 3);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
  return Math.min(reserve, top);
}
