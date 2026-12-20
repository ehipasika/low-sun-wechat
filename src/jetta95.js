// Procedurally generated 1995 FAW-VW Jetta (Mk2 / 方头捷达) driving-school car ("君安驾校" 教练车).
// Game local coordinate frame: +X right, +Y up, +Z forward, ground plane y = 0.
// Matches crash_phys.js dimensions: HL=2.30, HW=0.92, FL=2.44, FW=0.965, RW=0.335,
// WHEELS = [[-0.83, 1.40], [0.83, 1.40], [-0.83, -1.42], [0.83, -1.42]].

export const MAT_ID = {
  paint: 0,
  chrome: 1,
  glass: 2,
  rubber: 3,
  black: 4,
  lens_red: 5,
  lens_clear: 6,
  lens_amber: 7,
  reflector: 8,
  leather: 9,
  interior_dark: 10,
  wheel_metal: 11,
  brake: 12,
  under: 13,
  wood: 14,
  dial: 15,
  sign: 16,
  plate: 17,
};

const TRANSP_MATS = new Set([MAT_ID.glass, MAT_ID.lens_clear]);
const NG = 9;

// Atlas UV regions (1024x1024 Canvas2D, top=0 bottom=1)
const ATLAS_W = 1024, ATLAS_H = 1024;
const uvRect = (px0, py0, px1, py1) => [px0 / ATLAS_W, py0 / ATLAS_H, px1 / ATLAS_W, py1 / ATLAS_H];

export const UV_BLANK = [0.015, 0.015];
export const UV_DOOR_FRONT = uvRect(64, 32, 960, 332);
export const UV_DOOR_REAR = uvRect(64, 360, 520, 540);
export const UV_HOOD = uvRect(544, 360, 976, 540);
export const UV_TRUNK = uvRect(544, 560, 976, 660);
export const UV_ROOF_SIGN = uvRect(48, 688, 976, 832);
export const UV_PLATE = uvRect(48, 860, 624, 1000);

function norm3(x, y, z) {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function makeMeshBuilder() {
  const verts = [];
  const opaque = Array.from({ length: NG }, () => []);
  const verre = Array.from({ length: NG }, () => []);
  const wheels = [
    { name: 'wheel_FL', piv: [-0.82, 0.335, 1.40], front: true, rang: 0, idx: [] },
    { name: 'wheel_FR', piv: [0.82, 0.335, 1.40], front: true, rang: 1, idx: [] },
    { name: 'wheel_RL', piv: [-0.82, 0.335, -1.42], front: false, rang: 2, idx: [] },
    { name: 'wheel_RR', piv: [0.82, 0.335, -1.42], front: false, rang: 3, idx: [] },
  ];

  const pushV = (p, n, mat, grp, ao, u = UV_BLANK[0], v = UV_BLANK[1]) => {
    const idx = verts.length / 10;
    verts.push(p[0], p[1], p[2], n[0], n[1], n[2], mat + 32 * grp, ao, u, v);
    return idx;
  };

  const targetList = (mat, grp, wheelIdx) => {
    if (wheelIdx >= 0) return wheels[wheelIdx].idx;
    return TRANSP_MATS.has(mat) ? verre[grp] : opaque[grp];
  };

  // Adds a triangle with outward winding verified against provided normal
  const addTri = (p0, p1, p2, n0, n1, n2, mat, grp, ao0, ao1, ao2, uv0, uv1, uv2, wheelIdx = -1) => {
    const e1 = sub3(p1, p0), e2 = sub3(p2, p0);
    const fn = cross3(e1, e2);
    const refN = [n0[0] + n1[0] + n2[0], n0[1] + n1[1] + n2[1], n0[2] + n1[2] + n2[2]];
    const dot = fn[0] * refN[0] + fn[1] * refN[1] + fn[2] * refN[2];
    const i0 = pushV(p0, n0, mat, grp, ao0, uv0[0], uv0[1]);
    const i1 = pushV(p1, n1, mat, grp, ao1, uv1[0], uv1[1]);
    const i2 = pushV(p2, n2, mat, grp, ao2, uv2[0], uv2[1]);
    const out = targetList(mat, grp, wheelIdx);
    if (dot >= 0) out.push(i0, i1, i2);
    else out.push(i0, i2, i1);
  };

  // Adds a flat quad [p00, p10, p11, p01] with outward face normal
  const addQuad = (p00, p10, p11, p01, n, mat, grp, ao = 1, uvs = null, wheelIdx = -1) => {
    const u0 = uvs ? uvs[0] : UV_BLANK;
    const u1 = uvs ? uvs[1] : UV_BLANK;
    const u2 = uvs ? uvs[2] : UV_BLANK;
    const u3 = uvs ? uvs[3] : UV_BLANK;
    const a0 = Array.isArray(ao) ? ao[0] : ao;
    const a1 = Array.isArray(ao) ? ao[1] : ao;
    const a2 = Array.isArray(ao) ? ao[2] : ao;
    const a3 = Array.isArray(ao) ? ao[3] : ao;
    addTri(p00, p10, p11, n, n, n, mat, grp, a0, a1, a2, u0, u1, u2, wheelIdx);
    addTri(p00, p11, p01, n, n, n, mat, grp, a0, a2, a3, u0, u2, u3, wheelIdx);
  };

  // Adds a flat quad computing normal from (p10-p00) x (p01-p00), optional outward hint
  const addAutoQuad = (p00, p10, p11, p01, hintN, mat, grp, ao = 1, uvs = null, wheelIdx = -1) => {
    const e1 = sub3(p10, p00), e2 = sub3(p01, p00);
    let c = cross3(e1, e2);
    if (hintN && c[0] * hintN[0] + c[1] * hintN[1] + c[2] * hintN[2] < 0) {
      c = [-c[0], -c[1], -c[2]];
    }
    const n = norm3(c[0], c[1], c[2]);
    addQuad(p00, p10, p11, p01, n, mat, grp, ao, uvs, wheelIdx);
  };

  // Adds a beveled/solid axis-aligned box centered at (cx, cy, cz) with half-extents (hx, hy, hz)
  const addBox = (cx, cy, cz, hx, hy, hz, mat, grp, aoFn = null, wheelIdx = -1, skipFaces = null) => {
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;
    const ao = (x, y, z) => (aoFn ? aoFn(x, y, z) : Math.min(1, Math.max(0.32, 0.45 + 0.55 * (y - 0.18))));
    if (!skipFaces || !skipFaces.px) addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], mat, grp, [ao(x1, y0, z1), ao(x1, y0, z0), ao(x1, y1, z0), ao(x1, y1, z1)], null, wheelIdx);
    if (!skipFaces || !skipFaces.nx) addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], mat, grp, [ao(x0, y0, z0), ao(x0, y0, z1), ao(x0, y1, z1), ao(x0, y1, z0)], null, wheelIdx);
    if (!skipFaces || !skipFaces.py) addQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], mat, grp, [ao(x0, y1, z1), ao(x1, y1, z1), ao(x1, y1, z0), ao(x0, y1, z0)], null, wheelIdx);
    if (!skipFaces || !skipFaces.ny) addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], mat, grp, [ao(x0, y0, z0), ao(x1, y0, z0), ao(x1, y0, z1), ao(x0, y0, z1)], null, wheelIdx);
    if (!skipFaces || !skipFaces.pz) addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], mat, grp, [ao(x0, y0, z1), ao(x1, y0, z1), ao(x1, y1, z1), ao(x0, y1, z1)], null, wheelIdx);
    if (!skipFaces || !skipFaces.nz) addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], mat, grp, [ao(x1, y0, z0), ao(x0, y0, z0), ao(x0, y1, z0), ao(x1, y1, z0)], null, wheelIdx);
  };

  // Adds a tapered/chamfered prism from bottom rect [x0, x1, z0, z1, y0] to top rect [tx0, tx1, tz0, tz1, y1]
  const addPrism = (bx0, bx1, bz0, bz1, y0, tx0, tx1, tz0, tz1, y1, mat, grp, aoBase = 0.9, skipTop = false, skipBot = false) => {
    const ao0 = Math.min(1, aoBase * 0.85), ao1 = Math.min(1, aoBase);
    if (!skipBot) addQuad([bx0, y0, bz0], [bx1, y0, bz0], [bx1, y0, bz1], [bx0, y0, bz1], [0, -1, 0], mat, grp, ao0);
    if (!skipTop) addQuad([tx0, y1, tz1], [tx1, y1, tz1], [tx1, y1, tz0], [tx0, y1, tz0], [0, 1, 0], mat, grp, ao1);
    addAutoQuad([bx0, y0, bz1], [bx1, y0, bz1], [tx1, y1, tz1], [tx0, y1, tz1], [0, 0.3, 1], mat, grp, [ao0, ao0, ao1, ao1]);
    addAutoQuad([bx1, y0, bz0], [bx0, y0, bz0], [tx0, y1, tz0], [tx1, y1, tz0], [0, 0.3, -1], mat, grp, [ao0, ao0, ao1, ao1]);
    addAutoQuad([bx1, y0, bz1], [bx1, y0, bz0], [tx1, y1, tz0], [tx1, y1, tz1], [1, 0.3, 0], mat, grp, [ao0, ao0, ao1, ao1]);
    addAutoQuad([bx0, y0, bz0], [bx0, y0, bz1], [tx0, y1, tz1], [tx0, y1, tz0], [-1, 0.3, 0], mat, grp, [ao0, ao0, ao1, ao1]);
  };

  return { verts, opaque, verre, wheels, addTri, addQuad, addAutoQuad, addBox, addPrism };
}

// Helper for drawing a rounded rectangle in Canvas2D
function fillRoundRect(ctx, x, y, w, h, r) {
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
  ctx.fill();
}

function strokeRoundRect(ctx, x, y, w, h, r) {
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
  ctx.stroke();
}

// Draws the "君安驾校" shield + steering wheel emblem centered at (cx, cy) with radius R
function drawJunanEmblem(ctx, cx, cy, R) {
  ctx.save();
  // Outer deep navy ring
  ctx.fillStyle = '#143366';
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();

  // Inner white ring
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.84, 0, Math.PI * 2);
  ctx.fill();

  // Crimson shield crest
  ctx.fillStyle = '#c41e1a';
  ctx.beginPath();
  ctx.moveTo(cx - R * 0.56, cy - R * 0.44);
  ctx.lineTo(cx + R * 0.56, cy - R * 0.44);
  ctx.lineTo(cx + R * 0.50, cy + R * 0.14);
  ctx.quadraticCurveTo(cx, cy + R * 0.68, cx, cy + R * 0.68);
  ctx.quadraticCurveTo(cx, cy + R * 0.68, cx - R * 0.50, cy + R * 0.14);
  ctx.closePath();
  ctx.fill();

  // Stylized white steering wheel inside shield
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, R * 0.11);
  ctx.beginPath();
  ctx.arc(cx, cy + R * 0.02, R * 0.31, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - R * 0.30, cy + R * 0.02);
  ctx.lineTo(cx + R * 0.30, cy + R * 0.02);
  ctx.moveTo(cx, cy + R * 0.02);
  ctx.lineTo(cx, cy + R * 0.32);
  ctx.stroke();
  ctx.restore();
}

export function createDecalAtlas(opts = {}) {
  const {
    brandLeft = '一汽-大众',
    brandRight = 'JETTA',
    hoodSub = '95捷达 · 教练车',
    coachNum = '095',
    plateCity = '粤A',
    plateNum = '8895',
  } = opts;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);

  const fontBold = '"Microsoft YaHei", "PingFang SC", "SimHei", "Noto Sans CJK SC", sans-serif';

  // Region 1: Front Door Logo (64..960, 32..332) -> transparent background for white paint blend
  {
    const x0 = 64, y0 = 32, w = 896, h = 300;
    drawJunanEmblem(ctx, x0 + 115, y0 + 128, 86);

    ctx.fillStyle = '#b91b16';
    ctx.font = `900 132px ${fontBold}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('君安驾校', x0 + 225, y0 + 112);

    // Deep navy divider rule
    ctx.fillStyle = '#143366';
    ctx.fillRect(x0 + 225, y0 + 194, w - 245, 8);

    // Navy subtitle
    ctx.fillStyle = '#143366';
    ctx.font = `700 44px ${fontBold}`;
    ctx.fillText('广州教练车 · 安全文明驾驶', x0 + 228, y0 + 242);
  }

  // Region 2: Rear Door Graphic (64..520, 360..540)
  {
    const x0 = 64, y0 = 360, w = 456, h = 180;
    ctx.fillStyle = '#143366';
    ctx.font = `800 58px ${fontBold}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('教练车', x0 + 18, y0 + 62);

    ctx.fillStyle = '#b91b16';
    fillRoundRect(ctx, x0 + 216, y0 + 22, 186, 78, 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 56px ${fontBold}`;
    ctx.textAlign = 'center';
    ctx.fillText(coachNum, x0 + 309, y0 + 63);

    // Matching navy rule line
    ctx.fillStyle = '#143366';
    ctx.fillRect(x0 + 18, y0 + 118, w - 40, 7);

    ctx.fillStyle = '#143366';
    ctx.font = `700 28px ${fontBold}`;
    ctx.textAlign = 'left';
    ctx.fillText('JUNAN DRIVING SCHOOL', x0 + 20, y0 + 150);
  }

  // Region 3: Hood Logo (544..976, 360..540)
  {
    const x0 = 544, y0 = 360, w = 432, h = 180;
    drawJunanEmblem(ctx, x0 + 82, y0 + 86, 52);
    ctx.fillStyle = '#b91b16';
    ctx.font = `900 72px ${fontBold}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('君安驾校', x0 + 146, y0 + 70);

    ctx.fillStyle = '#143366';
    ctx.fillRect(x0 + 148, y0 + 114, 266, 5);
    ctx.font = `700 30px ${fontBold}`;
    ctx.fillText(hoodSub, x0 + 150, y0 + 142);
  }

  // Region 4: Rear Trunk Strip (544..976, 560..660)
  {
    const x0 = 544, y0 = 560, w = 432, h = 100;
    ctx.fillStyle = '#18202a';
    ctx.font = `800 26px ${fontBold}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(brandLeft, x0 + 6, y0 + 52);

    drawJunanEmblem(ctx, x0 + 150, y0 + 50, 20);
    ctx.fillStyle = '#c41c16';
    ctx.font = `900 38px ${fontBold}`;
    ctx.fillText('君安驾校', x0 + 175, y0 + 52);

    ctx.fillStyle = '#18202a';
    ctx.font = `900 22px ${fontBold}`;
    ctx.textAlign = 'right';
    ctx.fillText(brandRight, x0 + w - 6, y0 + 52);
  }

  // Region 5: Roof Lightbox Sign (48..976, 688..832) -> opaque cream backlit face
  {
    const x0 = 48, y0 = 688, w = 928, h = 144;
    ctx.fillStyle = '#fcf8ec';
    ctx.fillRect(x0, y0, w, h);

    ctx.strokeStyle = '#1a468c';
    ctx.lineWidth = 10;
    strokeRoundRect(ctx, x0 + 10, y0 + 10, w - 20, h - 20, 14);

    drawJunanEmblem(ctx, x0 + 82, y0 + 72, 46);

    ctx.fillStyle = '#c41c16';
    ctx.font = `900 84px ${fontBold}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('君安驾校', x0 + 146, y0 + 74);

    ctx.fillStyle = '#1a468c';
    fillRoundRect(ctx, x0 + 540, y0 + 24, 356, 96, 14);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 60px ${fontBold}`;
    ctx.textAlign = 'center';
    ctx.fillText('教练车', x0 + 718, y0 + 74);
  }

  // Region 6: 92-Style Guangzhou Coach License Plate (48..624, 860..1000) -> opaque yellow
  {
    const x0 = 48, y0 = 860, w = 576, h = 140;
    ctx.fillStyle = '#eab31a';
    ctx.fillRect(x0, y0, w, h);

    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 7;
    strokeRoundRect(ctx, x0 + 8, y0 + 8, w - 16, h - 16, 12);

    ctx.fillStyle = '#111111';
    ctx.beginPath();
    ctx.arc(x0 + 132, y0 + 72, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `900 84px ${fontBold}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(plateCity, x0 + 22, y0 + 73);
    ctx.fillText(plateNum, x0 + 150, y0 + 73);

    ctx.fillStyle = '#bd1616';
    ctx.font = `900 88px ${fontBold}`;
    ctx.fillText('学', x0 + 448, y0 + 73);
  }

  return canvas;
}

export function buildJetta95() {
  const mb = makeMeshBuilder();
  const M = MAT_ID;

  // Shorthand for UV corners of an atlas rectangle [u0, v0, u1, v1]
  // Note: Canvas2D y=0 (top) is v0, y=H (bottom) is v1.
  // Quad vertex order [p00(bottom-left), p10(bottom-right), p11(top-right), p01(top-left)]
  const uvsFrontFacing = (r) => [[r[0], r[3]], [r[2], r[3]], [r[2], r[1]], [r[0], r[1]]];

  // Key 1995 Jetta Mk2 dimensions (aligned to HL=2.30, FL=2.44, FW=0.965)
  const X_SIDE = 0.875;        // outer body side
  const X_BELT = 0.855;        // shoulder crease
  const X_ROOF = 0.705;        // greenhouse roof edge
  const Y_FLOOR = 0.245;       // sill bottom
  const Y_RUB = 0.50;          // side rub strip center
  const Y_BELT = 0.875;        // window beltline
  const Y_ROOF = 1.385;        // roof panel

  const Z_FRONT = 2.25;        // front grille/headlight plane
  const Z_HOOD_FRONT = 2.22;   // leading edge of hood
  const Z_COWL = 0.98;         // base of windshield
  const Z_WINDSHIELD_TOP = 0.50;
  const Z_B_PILLAR = -0.14;    // split between front & rear doors
  const Z_REAR_DOOR_END = -1.12;
  const Z_C_PILLAR_BOT = -1.52;
  const Z_TRUNK_END = -2.26;

  // Wheel arch geometry (front z=+1.40, rear z=-1.42, center y=0.335, radius=0.395)
  const ARCH_R = 0.395;
  const ARCH_Y = 0.335;
  const ZF_W = 1.40, ZR_W = -1.42;

  // Helper to build a side panel around a semicircular wheel arch cutout
  const buildWheelArchSection = (sideSign, wz, zStart, zEnd, yTop, matBody, grp, aoBot = 0.45, aoTop = 0.96) => {
    const xS = sideSign * X_SIDE;
    const xB = sideSign * X_BELT;
    const xIn = sideSign * 0.61; // inner wheel well wall
    const nOut = [sideSign, 0, 0];
    const nShoulder = norm3(sideSign * 0.96, 0.28, 0);
    const segs = 12;
    const zMin = Math.min(zStart, zEnd), zMax = Math.max(zStart, zEnd);
    const aZ0 = wz - ARCH_R, aZ1 = wz + ARCH_R;

    // Front & rear rectangular flanks outside arch radius
    const addSideStrip = (za, zb) => {
      if (zb - za < 0.004) return;
      const p00 = [xS * 0.97, Y_FLOOR, za];
      const p10 = [xS * 0.97, Y_FLOOR, zb];
      const p11 = [xS, Y_BELT - 0.04, zb];
      const p01 = [xS, Y_BELT - 0.04, za];
      if (sideSign < 0) mb.addAutoQuad(p00, p10, p11, p01, nOut, matBody, grp, [aoBot, aoBot, aoTop, aoTop]);
      else mb.addAutoQuad(p10, p00, p01, p11, nOut, matBody, grp, [aoBot, aoBot, aoTop, aoTop]);

      // Shoulder bevel up to beltline
      const s00 = [xS, Y_BELT - 0.04, za], s10 = [xS, Y_BELT - 0.04, zb];
      const s11 = [xB, yTop, zb], s01 = [xB, yTop, za];
      if (sideSign < 0) mb.addAutoQuad(s00, s10, s11, s01, nShoulder, matBody, grp, [aoTop, aoTop, 0.98, 0.98]);
      else mb.addAutoQuad(s10, s00, s01, s11, nShoulder, matBody, grp, [aoTop, aoTop, 0.98, 0.98]);
    };

    if (zMin < aZ0) addSideStrip(zMin, Math.min(zMax, aZ0));
    if (zMax > aZ1) addSideStrip(Math.max(zMin, aZ1), zMax);

    // Semicircular arch span over [0 .. PI]
    for (let i = 0; i < segs; i++) {
      const t0 = (i / segs) * Math.PI;
      const t1 = ((i + 1) / segs) * Math.PI;
      const az0 = wz - Math.cos(t0) * ARCH_R;
      const ay0 = Math.max(Y_FLOOR, ARCH_Y + Math.sin(t0) * ARCH_R);
      const az1 = wz - Math.cos(t1) * ARCH_R;
      const ay1 = Math.max(Y_FLOOR, ARCH_Y + Math.sin(t1) * ARCH_R);
      if (az1 <= zMin || az0 >= zMax) continue;

      const xArch0 = xS * (0.97 + 0.03 * Math.sin(t0));
      const xArch1 = xS * (0.97 + 0.03 * Math.sin(t1));

      // Outer white fender above arch
      const p00 = [xArch0, ay0, az0];
      const p10 = [xArch1, ay1, az1];
      const p11 = [xS, Y_BELT - 0.04, az1];
      const p01 = [xS, Y_BELT - 0.04, az0];
      if (sideSign < 0) mb.addAutoQuad(p00, p10, p11, p01, nOut, matBody, grp, [0.68, 0.68, aoTop, aoTop]);
      else mb.addAutoQuad(p10, p00, p01, p11, nOut, matBody, grp, [0.68, 0.68, aoTop, aoTop]);

      // Shoulder bevel above arch
      const s00 = [xS, Y_BELT - 0.04, az0], s10 = [xS, Y_BELT - 0.04, az1];
      const s11 = [xB, yTop, az1], s01 = [xB, yTop, az0];
      if (sideSign < 0) mb.addAutoQuad(s00, s10, s11, s01, nShoulder, matBody, grp, [aoTop, aoTop, 0.98, 0.98]);
      else mb.addAutoQuad(s10, s00, s01, s11, nShoulder, matBody, grp, [aoTop, aoTop, 0.98, 0.98]);

      // Black matte Mk2 fender flare lip
      const rLip = ARCH_R + 0.025;
      const lz0 = wz - Math.cos(t0) * rLip, ly0 = Math.max(Y_FLOOR, ARCH_Y + Math.sin(t0) * rLip);
      const lz1 = wz - Math.cos(t1) * rLip, ly1 = Math.max(Y_FLOOR, ARCH_Y + Math.sin(t1) * rLip);
      const xLip = sideSign * (X_SIDE + 0.012);
      if (sideSign < 0) {
        mb.addAutoQuad([xArch0, ay0, az0], [xArch1, ay1, az1], [xLip, ly1, lz1], [xLip, ly0, lz0], nOut, M.black, grp, 0.55);
      } else {
        mb.addAutoQuad([xArch1, ay1, az1], [xArch0, ay0, az0], [xLip, ly0, lz0], [xLip, ly1, lz1], nOut, M.black, grp, 0.55);
      }

      // Inner dark wheel-well arch liner
      const nArchIn = norm3(0, -Math.sin((t0 + t1) * 0.5), Math.cos((t0 + t1) * 0.5));
      if (sideSign < 0) mb.addAutoQuad([xIn, ay0, az0], [xIn, ay1, az1], [xArch1, ay1, az1], [xArch0, ay0, az0], nArchIn, M.under, grp, 0.30);
      else mb.addAutoQuad([xArch0, ay0, az0], [xArch1, ay1, az1], [xIn, ay1, az1], [xIn, ay0, az0], nArchIn, M.under, grp, 0.30);
    }

    // Inner vertical backing plate of wheel well
    mb.addQuad([xIn, Y_FLOOR, wz - ARCH_R], [xIn, Y_FLOOR, wz + ARCH_R], [xIn, ARCH_Y + ARCH_R, wz + ARCH_R], [xIn, ARCH_Y + ARCH_R, wz - ARCH_R], nOut, M.under, grp, 0.25);
  };

  // ============================================================================
  // 1. GROUP 0: MAIN BODY SHELL (Fenders, Rear Doors, Quarter Panels, Roof, Pillars)
  // ============================================================================
  for (const sg of [-1, 1]) {
    // Front fender (z = 0.88 .. 2.24), slightly sloping forward at beltline
    buildWheelArchSection(sg, ZF_W, 0.88, Z_FRONT, Y_BELT - 0.03, M.paint, 0, 0.45, 0.95);
    // Front fender top deck edge (x = sg*0.79 .. sg*X_BELT)
    const fTop00 = [sg * 0.79, 0.895, 0.98], fTop10 = [sg * 0.79, 0.805, Z_HOOD_FRONT];
    const fTop11 = [sg * X_BELT, 0.805, Z_HOOD_FRONT], fTop01 = [sg * X_BELT, Y_BELT - 0.015, 0.98];
    if (sg < 0) mb.addAutoQuad(fTop00, fTop10, fTop11, fTop01, [0, 1, 0], M.paint, 0, 0.97);
    else mb.addAutoQuad(fTop10, fTop00, fTop01, fTop11, [0, 1, 0], M.paint, 0, 0.97);

    // Rear door lower body (z = -1.12 .. -0.14) - includes "教练车 · 095" UV graphic!
    const xS = sg * X_SIDE, xB = sg * X_BELT, nOut = [sg, 0, 0];
    const nSh = norm3(sg * 0.96, 0.28, 0);
    if (sg < 0) {
      mb.addQuad([xS * 0.97, Y_FLOOR, Z_REAR_DOOR_END], [xS * 0.97, Y_FLOOR, Z_B_PILLAR], [xS, Y_BELT - 0.04, Z_B_PILLAR], [xS, Y_BELT - 0.04, Z_REAR_DOOR_END], nOut, M.paint, 0, [0.45, 0.45, 0.96, 0.96]);
      mb.addAutoQuad([xS, Y_BELT - 0.04, Z_REAR_DOOR_END], [xS, Y_BELT - 0.04, Z_B_PILLAR], [xB, Y_BELT, Z_B_PILLAR], [xB, Y_BELT, Z_REAR_DOOR_END], nSh, M.paint, 0, 0.98);
      // Rear door graphic overlay panel (above black rub strip, crisp non-mirrored UV: +Z=u0, -Z=u1)
      mb.addQuad(
        [xS - 0.002, 0.56, -0.22], [xS - 0.002, 0.56, -1.04],
        [xS - 0.002, 0.81, -1.04], [xS - 0.002, 0.81, -0.22],
        nOut, M.paint, 0, 0.96, uvsFrontFacing(UV_DOOR_REAR)
      );
    } else {
      mb.addQuad([xS * 0.97, Y_FLOOR, Z_B_PILLAR], [xS * 0.97, Y_FLOOR, Z_REAR_DOOR_END], [xS, Y_BELT - 0.04, Z_REAR_DOOR_END], [xS, Y_BELT - 0.04, Z_B_PILLAR], nOut, M.paint, 0, [0.45, 0.45, 0.96, 0.96]);
      mb.addAutoQuad([xS, Y_BELT - 0.04, Z_B_PILLAR], [xS, Y_BELT - 0.04, Z_REAR_DOOR_END], [xB, Y_BELT, Z_REAR_DOOR_END], [xB, Y_BELT, Z_B_PILLAR], nSh, M.paint, 0, 0.98);
      // Right rear door graphic: -Z=u0, +Z=u1
      mb.addQuad(
        [xS + 0.002, 0.56, -1.04], [xS + 0.002, 0.56, -0.22],
        [xS + 0.002, 0.81, -0.22], [xS + 0.002, 0.81, -1.04],
        nOut, M.paint, 0, 0.96, uvsFrontFacing(UV_DOOR_REAR)
      );
    }

    // Rear quarter panel (z = -2.26 .. -1.12)
    buildWheelArchSection(sg, ZR_W, Z_TRUNK_END, Z_REAR_DOOR_END, Y_BELT + 0.015, M.paint, 0, 0.45, 0.96);
    // Rear quarter top deck beside trunk lid (x = sg*0.76 .. sg*X_BELT, z = -2.26 .. -1.48)
    const rTop00 = [sg * 0.76, 0.875, Z_TRUNK_END], rTop10 = [sg * 0.76, 0.90, -1.48];
    const rTop11 = [sg * X_BELT, 0.895, -1.48], rTop01 = [sg * X_BELT, 0.87, Z_TRUNK_END];
    if (sg < 0) mb.addAutoQuad(rTop00, rTop10, rTop11, rTop01, [0, 1, 0], M.paint, 0, 0.97);
    else mb.addAutoQuad(rTop10, rTop00, rTop01, rTop11, [0, 1, 0], M.paint, 0, 0.97);

    // Side rocker sill panel under front door (z = -0.14 .. 0.88, y = 0.245 .. 0.30)
    mb.addBox(sg * 0.835, 0.265, 0.37, 0.035, 0.025, 0.52, M.black, 0, () => 0.35);

    // Side black matte rub strips (Mk2 signature trim at y = 0.50)
    mb.addBox(sg * 0.878, Y_RUB, 0.93, 0.012, 0.026, 0.055, M.black, 0, () => 0.65);     // front fender aft of arch
    mb.addBox(sg * 0.878, Y_RUB, 2.02, 0.012, 0.026, 0.20, M.black, 0, () => 0.65);      // front fender ahead of arch
    mb.addBox(sg * 0.878, Y_RUB, -0.63, 0.012, 0.026, 0.47, M.black, 0, () => 0.65);     // rear door rub strip
    mb.addBox(sg * 0.878, Y_RUB, -2.04, 0.012, 0.026, 0.20, M.black, 0, () => 0.65);     // rear quarter aft of arch

    // Rear door recessed black handle & seam
    mb.addBox(sg * 0.875, 0.805, -0.92, 0.015, 0.016, 0.068, M.black, 0, () => 0.72);
    mb.addBox(sg * 0.868, 0.58, -1.12, 0.004, 0.29, 0.004, M.black, 0, () => 0.45); // rear door shutline

    // Greenhouse pillars & rear door window frame
    const pN = norm3(sg * 0.94, 0.32, 0);
    // A-pillar (cowl z=0.98, y=0.89 -> roof z=0.50, y=1.385)
    const a00 = [sg * X_BELT, Y_BELT, Z_COWL], a10 = [sg * (X_BELT - 0.01), Y_BELT, Z_COWL - 0.09];
    const a11 = [sg * X_ROOF, Y_ROOF, Z_WINDSHIELD_TOP - 0.07], a01 = [sg * X_ROOF, Y_ROOF, Z_WINDSHIELD_TOP];
    if (sg < 0) mb.addAutoQuad(a00, a10, a11, a01, pN, M.paint, 0, 0.95);
    else mb.addAutoQuad(a10, a00, a01, a11, pN, M.paint, 0, 0.95);
    // A-pillar black rain gutter trim
    mb.addBox(sg * ((X_BELT + X_ROOF) * 0.5 + 0.01), (Y_BELT + Y_ROOF) * 0.5, (Z_COWL + Z_WINDSHIELD_TOP) * 0.5, 0.01, 0.01, 0.01, M.black, 0);

    // B-pillar (black vertical trim between front and rear doors, z=-0.14)
    if (sg < 0) {
      mb.addAutoQuad([sg * X_BELT, Y_BELT, -0.19], [sg * X_BELT, Y_BELT, -0.10], [sg * X_ROOF, Y_ROOF, -0.10], [sg * X_ROOF, Y_ROOF, -0.19], pN, M.black, 0, 0.75);
    } else {
      mb.addAutoQuad([sg * X_BELT, Y_BELT, -0.10], [sg * X_BELT, Y_BELT, -0.19], [sg * X_ROOF, Y_ROOF, -0.19], [sg * X_ROOF, Y_ROOF, -0.10], pN, M.black, 0, 0.75);
    }

    // C-pillar (wide boxy Jetta Mk2 C-pillar: z=-1.52.. -1.12 at belt, -1.18..-0.85 at roof)
    const c00 = [sg * X_BELT, Y_BELT, Z_C_PILLAR_BOT], c10 = [sg * X_BELT, Y_BELT, -1.04];
    const c11 = [sg * X_ROOF, Y_ROOF, -0.82], c01 = [sg * X_ROOF, Y_ROOF, -1.16];
    if (sg < 0) mb.addAutoQuad(c00, c10, c11, c01, pN, M.paint, 0, 0.96);
    else mb.addAutoQuad(c10, c00, c01, c11, pN, M.paint, 0, 0.96);

    // Roof cantrail above doors (z = -1.16 .. 0.50)
    const r00 = [sg * (X_ROOF + 0.025), Y_ROOF - 0.04, -1.16], r10 = [sg * (X_ROOF + 0.025), Y_ROOF - 0.04, 0.50];
    const r11 = [sg * X_ROOF, Y_ROOF, 0.50], r01 = [sg * X_ROOF, Y_ROOF, -1.16];
    if (sg < 0) mb.addAutoQuad(r00, r10, r11, r01, pN, M.paint, 0, 0.98);
    else mb.addAutoQuad(r10, r00, r01, r11, pN, M.paint, 0, 0.98);

    // Rear door window glass + small quarter triangle glass (mat 2 glass, group 0)
    const g00 = [sg * (X_BELT - 0.015), Y_BELT + 0.01, -0.82], g10 = [sg * (X_BELT - 0.015), Y_BELT + 0.01, -0.19];
    const g11 = [sg * (X_ROOF + 0.015), Y_ROOF - 0.04, -0.19], g01 = [sg * (X_ROOF + 0.015), Y_ROOF - 0.04, -0.78];
    if (sg < 0) mb.addAutoQuad(g00, g10, g11, g01, pN, M.glass, 0, 0.92);
    else mb.addAutoQuad(g10, g00, g01, g11, pN, M.glass, 0, 0.92);

    // Rear door black vertical quarter divider bar + quarter window glass
    if (sg < 0) {
      mb.addAutoQuad([sg * X_BELT, Y_BELT, -0.86], [sg * X_BELT, Y_BELT, -0.82], [sg * X_ROOF, Y_ROOF - 0.03, -0.78], [sg * X_ROOF, Y_ROOF - 0.03, -0.82], pN, M.black, 0, 0.72);
      mb.addAutoQuad([sg * (X_BELT - 0.015), Y_BELT + 0.01, -1.04], [sg * (X_BELT - 0.015), Y_BELT + 0.01, -0.86], [sg * (X_ROOF + 0.015), Y_ROOF - 0.04, -0.82], [sg * (X_ROOF + 0.015), Y_ROOF - 0.04, -0.82], pN, M.glass, 0, 0.9);
    } else {
      mb.addAutoQuad([sg * X_BELT, Y_BELT, -0.82], [sg * X_BELT, Y_BELT, -0.86], [sg * X_ROOF, Y_ROOF - 0.03, -0.82], [sg * X_ROOF, Y_ROOF - 0.03, -0.78], pN, M.black, 0, 0.72);
      mb.addAutoQuad([sg * (X_BELT - 0.015), Y_BELT + 0.01, -0.86], [sg * (X_BELT - 0.015), Y_BELT + 0.01, -1.04], [sg * (X_ROOF + 0.015), Y_ROOF - 0.04, -0.82], [sg * (X_ROOF + 0.015), Y_ROOF - 0.04, -0.82], pN, M.glass, 0, 0.9);
    }

    // Black window rubber belt strip on rear door
    mb.addBox(sg * (X_BELT + 0.003), Y_BELT + 0.005, -0.62, 0.007, 0.012, 0.44, M.rubber, 0, () => 0.65);
  }

  // Roof panel (slight crown at center)
  mb.addAutoQuad([-X_ROOF, Y_ROOF, 0.50], [0, Y_ROOF + 0.022, 0.50], [0, Y_ROOF + 0.022, -1.16], [-X_ROOF, Y_ROOF, -1.16], [0, 1, 0], M.paint, 0, 1.0);
  mb.addAutoQuad([0, Y_ROOF + 0.022, 0.50], [X_ROOF, Y_ROOF, 0.50], [X_ROOF, Y_ROOF, -1.16], [0, Y_ROOF + 0.022, -1.16], [0, 1, 0], M.paint, 0, 1.0);
  // Roof front & rear headers
  mb.addAutoQuad([-X_ROOF, Y_ROOF, 0.50], [X_ROOF, Y_ROOF, 0.50], [X_ROOF, Y_ROOF - 0.025, 0.53], [-X_ROOF, Y_ROOF - 0.025, 0.53], [0, 0.6, 0.8], M.paint, 0, 0.98);
  mb.addAutoQuad([X_ROOF, Y_ROOF, -1.16], [-X_ROOF, Y_ROOF, -1.16], [-X_ROOF, Y_ROOF - 0.025, -1.19], [X_ROOF, Y_ROOF - 0.025, -1.19], [0, 0.6, -0.8], M.paint, 0, 0.98);

  // Windshield (glass, group 0) + black rubber gasket + cowl + wipers
  const wsN = norm3(0, 0.72, 0.69);
  mb.addAutoQuad([-X_BELT + 0.08, Y_BELT + 0.015, Z_COWL - 0.04], [X_BELT - 0.08, Y_BELT + 0.015, Z_COWL - 0.04], [X_ROOF - 0.02, Y_ROOF - 0.02, Z_WINDSHIELD_TOP + 0.02], [-X_ROOF + 0.02, Y_ROOF - 0.02, Z_WINDSHIELD_TOP + 0.02], wsN, M.glass, 0, 0.95);
  // Cowl vent & dual black wipers
  mb.addBox(0, Y_BELT + 0.005, Z_COWL - 0.02, 0.76, 0.022, 0.06, M.black, 0, () => 0.6);
  mb.addBox(-0.28, Y_BELT + 0.032, Z_COWL - 0.05, 0.24, 0.008, 0.008, M.rubber, 0, () => 0.55);
  mb.addBox(0.24, Y_BELT + 0.032, Z_COWL - 0.05, 0.24, 0.008, 0.008, M.rubber, 0, () => 0.55);

  // Rear window (glass, group 0) + black rubber surround
  const rwN = norm3(0, 0.72, -0.69);
  mb.addAutoQuad([X_BELT - 0.11, Y_BELT + 0.02, Z_C_PILLAR_BOT + 0.02], [-X_BELT + 0.11, Y_BELT + 0.02, Z_C_PILLAR_BOT + 0.02], [-X_ROOF + 0.02, Y_ROOF - 0.02, -1.18], [X_ROOF - 0.02, Y_ROOF - 0.02, -1.18], rwN, M.glass, 0, 0.95);
  mb.addBox(0, Y_BELT + 0.015, Z_C_PILLAR_BOT + 0.01, 0.75, 0.016, 0.03, M.rubber, 0, () => 0.65);

  // ============================================================================
  // 2. FRONT FACE: Grille, VW-Style Emblem, Square Headlights & Amber Corner Signals
  // ============================================================================
  // Recessed black grille core (x = -0.46 .. 0.46, y = 0.55 .. 0.79, z = 2.225)
  mb.addBox(0, 0.67, Z_FRONT - 0.02, 0.84, 0.125, 0.03, M.black, 0, () => 0.35);
  // 4 horizontal Mk2 grille slats
  for (let i = 0; i < 4; i++) {
    mb.addBox(0, 0.585 + i * 0.055, Z_FRONT + 0.004, 0.45, 0.011, 0.014, M.black, 0, () => 0.58);
  }
  // Chrome upper & lower grille accent trim lines (1995 Jetta facelift style)
  mb.addBox(0, 0.775, Z_FRONT + 0.005, 0.45, 0.008, 0.012, M.chrome, 0, () => 0.92);
  // Circular chrome emblem in center of grille
  {
    const ecY = 0.675, ecZ = Z_FRONT + 0.012, rOut = 0.068, rIn = 0.050, segs = 16;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const p00 = [Math.cos(a0) * rIn, ecY + Math.sin(a0) * rIn, ecZ];
      const p10 = [Math.cos(a0) * rOut, ecY + Math.sin(a0) * rOut, ecZ];
      const p11 = [Math.cos(a1) * rOut, ecY + Math.sin(a1) * rOut, ecZ];
      const p01 = [Math.cos(a1) * rIn, ecY + Math.sin(a1) * rIn, ecZ];
      mb.addAutoQuad(p00, p10, p11, p01, [0, 0, 1], M.chrome, 0, 0.96);
    }
    mb.addBox(0, ecY, ecZ - 0.004, 0.052, 0.052, 0.005, M.black, 0, () => 0.35);
    // Inner V/W crossbars
    mb.addBox(-0.016, ecY + 0.004, ecZ, 0.007, 0.036, 0.005, M.chrome, 0, () => 0.95);
    mb.addBox(0.016, ecY + 0.004, ecZ, 0.007, 0.036, 0.005, M.chrome, 0, () => 0.95);
    mb.addBox(0, ecY - 0.015, ecZ, 0.025, 0.007, 0.005, M.chrome, 0, () => 0.95);
  }
  // White lower front apron below grille (between bumper & grille, y=0.50..0.56)
  mb.addBox(0, 0.535, Z_FRONT - 0.01, 0.85, 0.032, 0.035, M.paint, 0, () => 0.80);

  // Iconic Rectangular Mk2 Headlights + Wrap-around Amber Corner Turn Signals
  for (const sg of [-1, 1]) {
    // Reflector bowl behind headlight lens
    mb.addQuad(
      [sg * 0.47, 0.57, Z_FRONT - 0.004], [sg * 0.80, 0.57, Z_FRONT - 0.004],
      [sg * 0.80, 0.775, Z_FRONT - 0.004], [sg * 0.47, 0.775, Z_FRONT - 0.004],
      [0, 0, 1], M.reflector, 0, 0.95
    );
    // Clear outer glass lens
    const lx0 = sg < 0 ? -0.80 : 0.47, lx1 = sg < 0 ? -0.47 : 0.80;
    mb.addQuad([lx0, 0.57, Z_FRONT + 0.014], [lx1, 0.57, Z_FRONT + 0.014], [lx1, 0.775, Z_FRONT + 0.014], [lx0, 0.775, Z_FRONT + 0.014], [0, 0, 1], M.lens_clear, 0, 0.96);
    // Amber corner turn signal (front + side wrap)
    const ax0 = sg < 0 ? -0.87 : 0.805, ax1 = sg < 0 ? -0.805 : 0.87;
    mb.addQuad([ax0, 0.575, Z_FRONT + 0.01], [ax1, 0.575, Z_FRONT + 0.01], [ax1, 0.765, Z_FRONT + 0.01], [ax0, 0.765, Z_FRONT + 0.01], [0, 0, 1], M.lens_amber, 0, 0.92);
    const sx = sg * 0.875;
    if (sg < 0) mb.addQuad([sx, 0.575, Z_FRONT + 0.005], [sx, 0.575, Z_FRONT - 0.10], [sx, 0.765, Z_FRONT - 0.10], [sx, 0.765, Z_FRONT + 0.005], [-1, 0, 0], M.lens_amber, 0, 0.9);
    else mb.addQuad([sx, 0.575, Z_FRONT - 0.10], [sx, 0.575, Z_FRONT + 0.005], [sx, 0.765, Z_FRONT + 0.005], [sx, 0.765, Z_FRONT - 0.10], [1, 0, 0], M.lens_amber, 0, 0.9);
  }

  // ============================================================================
  // 3. REAR FACE (Lower Tail Panel, Wide Segmented Taillights, Exhaust)
  // ============================================================================
  // Rear painted lower panel (below trunk lid & taillights, y = 0.50 .. 0.58)
  mb.addBox(0, 0.535, Z_TRUNK_END + 0.025, 0.86, 0.045, 0.03, M.paint, 0, () => 0.78);
  // Black surround behind taillight/trunk band (recessed inside Z_TRUNK_END so it never occludes rear plate/trunk)
  mb.addBox(0, 0.68, Z_TRUNK_END + 0.032, 0.86, 0.115, 0.020, M.black, 0, () => 0.42);

  // Iconic wide rectangular segmented 1995 Jetta Mk2 taillights
  for (const sg of [-1, 1]) {
    const xInner = 0.455, xOuter = 0.865;
    const tx0 = sg < 0 ? -xOuter : xInner;
    const tx1 = sg < 0 ? -xInner : xOuter;
    const zL = Z_TRUNK_END - 0.014;

    // Lower full-width red brake/tail band (y = 0.575 .. 0.685)
    mb.addQuad([tx1, 0.575, zL], [tx0, 0.575, zL], [tx0, 0.685, zL], [tx1, 0.685, zL], [0, 0, -1], M.lens_red, 0, 0.92);

    // Upper outer amber turn indicator (outer half of upper row)
    const ox0 = sg < 0 ? -xOuter : 0.64;
    const ox1 = sg < 0 ? -0.64 : xOuter;
    mb.addQuad([ox1, 0.692, zL], [ox0, 0.692, zL], [ox0, 0.785, zL], [ox1, 0.785, zL], [0, 0, -1], M.lens_amber, 0, 0.92);

    // Upper inner clear/white reverse lamp (inner half of upper row)
    const ix0 = sg < 0 ? -0.632 : xInner;
    const ix1 = sg < 0 ? -xInner : 0.632;
    mb.addQuad([ix1, 0.692, zL], [ix0, 0.692, zL], [ix0, 0.785, zL], [ix1, 0.785, zL], [0, 0, -1], M.lens_clear, 0, 0.94);

    // Side wrap-around tail lens edge
    const sx = sg * 0.872;
    if (sg < 0) mb.addQuad([sx, 0.575, Z_TRUNK_END + 0.08], [sx, 0.575, Z_TRUNK_END - 0.008], [sx, 0.785, Z_TRUNK_END - 0.008], [sx, 0.785, Z_TRUNK_END + 0.08], [-1, 0, 0], M.lens_red, 0, 0.88);
    else mb.addQuad([sx, 0.575, Z_TRUNK_END - 0.008], [sx, 0.575, Z_TRUNK_END + 0.08], [sx, 0.785, Z_TRUNK_END + 0.08], [sx, 0.785, Z_TRUNK_END - 0.008], [1, 0, 0], M.lens_red, 0, 0.88);
  }

  // Single left-side exhaust tailpipe (chrome/steel tube)
  mb.addBox(-0.52, 0.225, Z_TRUNK_END - 0.06, 0.034, 0.034, 0.14, M.chrome, 0, () => 0.6);
  mb.addBox(-0.52, 0.225, Z_TRUNK_END - 0.205, 0.025, 0.025, 0.005, M.black, 0, () => 0.15);

  // ============================================================================
  // 4. ROOF LIGHTBOX SIGN ("君安驾校 教练车") - Group 0
  // ============================================================================
  {
    const sW = 0.36, sZ0 = -0.13, sZ1 = 0.09, sY0 = Y_ROOF + 0.024, sY1 = Y_ROOF + 0.178;
    // Rubber roof mounting feet
    mb.addBox(-0.26, sY0 - 0.006, -0.02, 0.04, 0.012, 0.075, M.rubber, 0, () => 0.55);
    mb.addBox(0.26, sY0 - 0.006, -0.02, 0.04, 0.012, 0.075, M.rubber, 0, () => 0.55);
    // Top cap & dark side end caps (deep navy/black housing)
    mb.addQuad([-sW + 0.03, sY1, sZ1 - 0.03], [sW - 0.03, sY1, sZ1 - 0.03], [sW - 0.03, sY1, sZ0 + 0.03], [-sW + 0.03, sY1, sZ0 + 0.03], [0, 1, 0], M.black, 0, 0.85);
    mb.addQuad([-sW, sY0, sZ0], [sW, sY0, sZ0], [sW, sY0, sZ1], [-sW, sY0, sZ1], [0, -1, 0], M.black, 0, 0.45);
    mb.addAutoQuad([-sW, sY0, sZ0], [-sW, sY0, sZ1], [-sW + 0.03, sY1, sZ1 - 0.03], [-sW + 0.03, sY1, sZ0 + 0.03], [-1, 0.1, 0], M.black, 0, 0.78);
    mb.addAutoQuad([sW, sY0, sZ1], [sW, sY0, sZ0], [sW - 0.03, sY1, sZ0 + 0.03], [sW - 0.03, sY1, sZ1 - 0.03], [1, 0.1, 0], M.black, 0, 0.78);

    // Front (+Z) illuminated sign face: +X is left-side of viewer looking from front!
    const signUvs = uvsFrontFacing(UV_ROOF_SIGN);
    mb.addAutoQuad(
      [sW, sY0, sZ1], [-sW, sY0, sZ1],
      [-sW + 0.03, sY1, sZ1 - 0.03], [sW - 0.03, sY1, sZ1 - 0.03],
      [0, 0.18, 0.98], M.sign, 0, 1.0, signUvs
    );
    // Rear (-Z) illuminated sign face (primary chase-camera view!): -X is left-side of viewer!
    mb.addAutoQuad(
      [-sW, sY0, sZ0], [sW, sY0, sZ0],
      [sW - 0.03, sY1, sZ0 + 0.03], [-sW + 0.03, sY1, sZ0 + 0.03],
      [0, 0.18, -0.98], M.sign, 0, 1.0, signUvs
    );
  }

  // ============================================================================
  // 5. UNDERBODY FLOORPAN, ENGINE BAY & INTERIOR (Group 0)
  // ============================================================================
  // Underbody floorpan at y=0.24 facing downward (triggers detailed dessousCaisse() when flipped)
  mb.addQuad([-0.78, 0.24, -2.18], [0.78, 0.24, -2.18], [0.78, 0.24, 2.16], [-0.78, 0.24, 2.16], [0, -1, 0], M.under, 0, 0.35);

  // Engine bay floor & simplified inline-4 engine block (revealed if hood flies off)
  mb.addBox(0, 0.44, 1.62, 0.66, 0.03, 0.56, M.under, 0, () => 0.35);
  mb.addBox(0, 0.62, 1.62, 0.22, 0.16, 0.28, M.wheel_metal, 0, () => 0.55);   // engine block
  mb.addBox(0, 0.78, 1.62, 0.14, 0.04, 0.24, M.black, 0, () => 0.65);         // valve cover
  mb.addBox(-0.44, 0.64, 1.46, 0.11, 0.09, 0.13, M.black, 0, () => 0.55);     // battery
  mb.addBox(0, 0.62, 2.08, 0.42, 0.15, 0.03, M.black, 0, () => 0.45);         // radiator core

  // Interior floor, firewall, dashboard, steering wheel, seats, rear parcel shelf
  mb.addBox(0, 0.30, -0.15, 0.72, 0.03, 1.15, M.interior_dark, 0, () => 0.32);
  mb.addBox(0, 0.62, 0.94, 0.72, 0.28, 0.04, M.interior_dark, 0, () => 0.38); // firewall
  mb.addBox(0, 0.80, 0.64, 0.71, 0.14, 0.24, M.black, 0, () => 0.58);         // boxy Mk2 dashboard
  mb.addBox(-0.36, 0.90, 0.60, 0.20, 0.08, 0.12, M.black, 0, () => 0.62);     // gauge binnacle
  mb.addQuad([-0.49, 0.85, 0.47], [-0.23, 0.85, 0.47], [-0.23, 0.95, 0.49], [-0.49, 0.95, 0.49], [0, 0.2, -0.98], M.dial, 0, 0.85);
  // Steering wheel rim (octagonal ring on driver side x = -0.36)
  {
    const swX = -0.36, swY = 0.94, swZ = 0.36, R = 0.155;
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) / 12) * Math.PI * 2;
      mb.addBox(swX + Math.cos(a) * R, swY + Math.sin(a) * R * 0.92, swZ + Math.sin(a) * R * 0.38, 0.018, 0.018, 0.018, M.rubber, 0, () => 0.65);
    }
    mb.addBox(swX, swY, swZ, 0.045, 0.045, 0.025, M.black, 0, () => 0.6);
    mb.addBox(swX, swY - 0.02, swZ + 0.07, 0.022, 0.022, 0.09, M.black, 0, () => 0.5);
  }
  // Front bucket seats + headrests + rear bench + parcel shelf
  for (const sx of [-0.36, 0.36]) {
    mb.addBox(sx, 0.50, -0.02, 0.23, 0.08, 0.24, M.interior_dark, 0, () => 0.48); // seat cushion
    mb.addBox(sx, 0.77, -0.22, 0.22, 0.23, 0.07, M.interior_dark, 0, () => 0.55); // seat back
    mb.addBox(sx, 1.07, -0.24, 0.10, 0.065, 0.045, M.interior_dark, 0, () => 0.68); // headrest
  }
  mb.addBox(0, 0.52, -0.82, 0.65, 0.10, 0.24, M.interior_dark, 0, () => 0.46); // rear bench bottom
  mb.addBox(0, 0.78, -1.08, 0.65, 0.24, 0.08, M.interior_dark, 0, () => 0.54); // rear bench back
  mb.addBox(0, 0.89, -1.30, 0.66, 0.02, 0.22, M.interior_dark, 0, () => 0.62); // rear parcel shelf

  // Trunk interior floor & wall (revealed if trunk lid grp 6 flies off)
  mb.addBox(0, 0.44, -1.86, 0.68, 0.03, 0.38, M.interior_dark, 0, () => 0.35);

  // ============================================================================
  // 6. DETACHABLE GROUP 1: FRONT BUMPER + FRONT LICENSE PLATE ("粤A·8895学")
  // ============================================================================
  {
    const zB = 2.34, yB = 0.425;
    // Main wrap-around black plastic bumper bar
    mb.addBox(0, yB, zB, 0.88, 0.078, 0.085, M.black, 1, (x, y) => 0.55 + 0.3 * (y - 0.34));
    // Lower black front air dam lip
    mb.addBox(0, 0.315, zB - 0.03, 0.82, 0.038, 0.045, M.black, 1, () => 0.40);
    // Side wrap-around wings back toward front wheel arch
    for (const sg of [-1, 1]) {
      mb.addBox(sg * 0.875, yB, 2.04, 0.042, 0.075, 0.24, M.black, 1, () => 0.58);
      // Small bumper amber indicator/fog accent
      mb.addBox(sg * 0.64, yB + 0.005, zB + 0.082, 0.085, 0.022, 0.008, M.lens_amber, 1, () => 0.85);
    }
    // Front 92-style yellow coach plate: +X is left-side when viewing front!
    const pW = 0.22, pH = 0.056, pZ = zB + 0.089;
    mb.addQuad([pW, yB - pH, pZ], [-pW, yB - pH, pZ], [-pW, yB + pH, pZ], [pW, yB + pH, pZ], [0, 0, 1], M.plate, 1, 0.96, uvsFrontFacing(UV_PLATE));
  }

  // ============================================================================
  // 7. DETACHABLE GROUP 2: REAR BUMPER
  // ============================================================================
  {
    const zB = -2.34, yB = 0.425;
    mb.addBox(0, yB, zB, 0.88, 0.078, 0.085, M.black, 2, (x, y) => 0.55 + 0.3 * (y - 0.34));
    mb.addBox(0, 0.32, zB + 0.03, 0.82, 0.032, 0.045, M.black, 2, () => 0.42);
    for (const sg of [-1, 1]) {
      mb.addBox(sg * 0.875, yB, -2.04, 0.042, 0.075, 0.24, M.black, 2, () => 0.58);
    }
  }

  // ============================================================================
  // 8. DETACHABLE GROUPS 3 & 4: SIDE MIRRORS (Left=3, Right=4)
  // ============================================================================
  for (const [sg, grp] of [[-1, 3], [1, 4]]) {
    // Mounting stalk at front corner of front door window
    mb.addBox(sg * 0.865, 0.92, 0.66, 0.045, 0.018, 0.035, M.black, grp, () => 0.7);
    // Boxy 90s black plastic mirror housing
    mb.addBox(sg * 0.96, 0.945, 0.63, 0.075, 0.052, 0.045, M.black, grp, () => 0.78);
    // Mirror glass facing rearward (-Z)
    mb.addQuad([sg * 0.90, 0.905, 0.582], [sg * 1.02, 0.905, 0.582], [sg * 1.02, 0.985, 0.582], [sg * 0.90, 0.985, 0.582], [0, 0, -1], M.reflector, grp, 0.95);
  }

  // ============================================================================
  // 9. DETACHABLE GROUP 5: HOOD WITH "君安驾校" LOGO
  // ============================================================================
  {
    const xH = 0.785, z0 = 0.99, z1 = Z_HOOD_FRONT, y0 = 0.902, y1 = 0.808, th = 0.025;
    const hN = norm3(0, 1.0, (y0 - y1) / (z1 - z0));
    // Hood top skin with slight central ridge
    mb.addAutoQuad([-xH, y0, z0], [0, y0 + 0.012, z0], [0, y1 + 0.010, z1], [-xH, y1, z1], hN, M.paint, 5, 0.99);
    mb.addAutoQuad([0, y0 + 0.012, z0], [xH, y0, z0], [xH, y1, z1], [0, y1 + 0.010, z1], hN, M.paint, 5, 0.99);
    // Hood underside & front/side edges
    mb.addQuad([xH, y0 - th, z0], [-xH, y0 - th, z0], [-xH, y1 - th, z1], [xH, y1 - th, z1], [0, -1, 0], M.under, 5, 0.40);
    mb.addQuad([-xH, y1 - th, z1], [xH, y1 - th, z1], [xH, y1, z1], [-xH, y1, z1], [0, 0, 1], M.paint, 5, 0.88);

    // "君安驾校" Hood Logo Decal Overlay (readable upright from front of car: +X -> u0, -X -> u1; rear z=1.18 -> v0, front z=1.78 -> v1)
    const hz0 = 1.18, hz1 = 1.76, hx = 0.58;
    const hy0 = y0 + (y1 - y0) * ((hz0 - z0) / (z1 - z0)) + 0.014;
    const hy1 = y0 + (y1 - y0) * ((hz1 - z0) / (z1 - z0)) + 0.014;
    mb.addAutoQuad(
      [hx, hy1, hz1], [-hx, hy1, hz1],
      [-hx, hy0, hz0], [hx, hy0, hz0],
      hN, M.paint, 5, 0.99, uvsFrontFacing(UV_HOOD)
    );
  }

  // ============================================================================
  // 10. DETACHABLE GROUP 6: TRUNK LID + REAR "君安驾校" LOGO + REAR PLATE ("粤A·8895学")
  // ============================================================================
  {
    const xT = 0.755, zF = -1.49, zR = Z_TRUNK_END, yF = 0.905, yR = 0.875;
    // Trunk top deck
    mb.addAutoQuad([-xT, yF, zF], [xT, yF, zF], [xT, yR, zR], [-xT, yR, zR], [0, 1, 0], M.paint, 6, 0.99);
    mb.addQuad([xT, yF - 0.025, zF], [-xT, yF - 0.025, zF], [-xT, yR - 0.025, zR], [xT, yR - 0.025, zR], [0, -1, 0], M.under, 6, 0.40);
    // Mk2 black rubber trunk lip spoiler strip
    mb.addBox(0, yR + 0.008, zR + 0.02, 0.74, 0.012, 0.024, M.black, 6, () => 0.72);

    // Trunk vertical rear panel between taillights (x = -0.455 .. 0.455, y = 0.58 .. 0.875, z = -2.255)
    const zBack = Z_TRUNK_END + 0.005;
    mb.addQuad([-0.455, 0.58, zBack], [0.455, 0.58, zBack], [0.455, yR, zBack], [-0.455, yR, zBack], [0, 0, -1], M.paint, 6, 0.92);
    // Dark plastic license plate recess garnish (back face at zBack - 0.010)
    mb.addBox(0, 0.675, zBack - 0.002, 0.34, 0.088, 0.008, M.black, 6, () => 0.42);
    // Rear trunk top badge strip ("一汽-大众 · 君安驾校 · JETTA") at y = 0.768 .. 0.868 right above plate!
    mb.addQuad(
      [-0.43, 0.768, zBack - 0.006], [0.43, 0.768, zBack - 0.006],
      [0.43, 0.868, zBack - 0.006], [-0.43, 0.868, zBack - 0.006],
      [0, 0, -1], M.paint, 6, 0.96, uvsFrontFacing(UV_TRUNK)
    );
    // Rear 92-style yellow coach license plate ("粤A·8895学") sitting cleanly proud of black recess at zBack - 0.018
    mb.addQuad(
      [-0.23, 0.612, zBack - 0.018], [0.23, 0.612, zBack - 0.018],
      [0.23, 0.732, zBack - 0.018], [-0.23, 0.732, zBack - 0.018],
      [0, 0, -1], M.plate, 6, 0.96, uvsFrontFacing(UV_PLATE)
    );
  }

  // ============================================================================
  // 11. DETACHABLE GROUPS 7 & 8: FRONT DOORS (Left=7, Right=8) + MAIN "君安驾校" LOGO
  // ============================================================================
  for (const [sg, grp] of [[-1, 7], [1, 8]]) {
    const zF = 0.88, zR = -0.14;
    const xS = sg * X_SIDE, xB = sg * X_BELT, nOut = [sg, 0, 0];
    const nSh = norm3(sg * 0.96, 0.28, 0);
    const pN = norm3(sg * 0.94, 0.32, 0);

    // Lower door skin + shoulder bevel
    if (sg < 0) {
      mb.addQuad([xS * 0.97, Y_FLOOR, zR], [xS * 0.97, Y_FLOOR, zF], [xS, Y_BELT - 0.04, zF], [xS, Y_BELT - 0.04, zR], nOut, M.paint, grp, [0.46, 0.46, 0.96, 0.96]);
      mb.addAutoQuad([xS, Y_BELT - 0.04, zR], [xS, Y_BELT - 0.04, zF], [xB, Y_BELT, zF], [xB, Y_BELT, zR], nSh, M.paint, grp, 0.98);
      // Inner door panel
      mb.addQuad([xS + 0.06, Y_FLOOR + 0.04, zF], [xS + 0.06, Y_FLOOR + 0.04, zR], [xB + 0.06, Y_BELT, zR], [xB + 0.06, Y_BELT, zF], [1, 0, 0], M.interior_dark, grp, 0.42);
      // Large "君安驾校" Front Door Logo (+Z is left edge u0, -Z is right edge u1 -> readable left-to-right!)
      mb.addQuad(
        [xS - 0.003, 0.545, 0.83], [xS - 0.003, 0.545, -0.09],
        [xS - 0.003, 0.835, -0.09], [xS - 0.003, 0.835, 0.83],
        nOut, M.paint, grp, 0.97, uvsFrontFacing(UV_DOOR_FRONT)
      );
    } else {
      mb.addQuad([xS * 0.97, Y_FLOOR, zF], [xS * 0.97, Y_FLOOR, zR], [xS, Y_BELT - 0.04, zR], [xS, Y_BELT - 0.04, zF], nOut, M.paint, grp, [0.46, 0.46, 0.96, 0.96]);
      mb.addAutoQuad([xS, Y_BELT - 0.04, zF], [xS, Y_BELT - 0.04, zR], [xB, Y_BELT, zR], [xB, Y_BELT, zF], nSh, M.paint, grp, 0.98);
      mb.addQuad([xS - 0.06, Y_FLOOR + 0.04, zR], [xS - 0.06, Y_FLOOR + 0.04, zF], [xB - 0.06, Y_BELT, zF], [xB - 0.06, Y_BELT, zR], [-1, 0, 0], M.interior_dark, grp, 0.42);
      // Right front door logo (-Z is left edge u0, +Z is right edge u1 -> readable left-to-right!)
      mb.addQuad(
        [xS + 0.003, 0.545, -0.09], [xS + 0.003, 0.545, 0.83],
        [xS + 0.003, 0.835, 0.83], [xS + 0.003, 0.835, -0.09],
        nOut, M.paint, grp, 0.97, uvsFrontFacing(UV_DOOR_FRONT)
      );
    }

    // Black door rub strip, recessed door handle, and shutline seam
    mb.addBox(sg * 0.878, Y_RUB, (zF + zR) * 0.5, 0.012, 0.026, 0.49, M.black, grp, () => 0.65);
    mb.addBox(sg * 0.875, 0.805, -0.01, 0.015, 0.016, 0.068, M.black, grp, () => 0.72);
    mb.addBox(sg * 0.868, 0.58, zF, 0.004, 0.29, 0.004, M.black, grp, () => 0.45);
    mb.addBox(sg * 0.868, 0.58, zR, 0.004, 0.29, 0.004, M.black, grp, () => 0.45);

    // Front door upper window frame + black belt gasket
    mb.addBox(sg * (X_BELT + 0.003), Y_BELT + 0.005, (zF + zR) * 0.5, 0.007, 0.012, 0.50, M.rubber, grp, () => 0.65);
    // Front door glass (transparent verre[grp] so glass follows door when detached)
    const gf00 = [sg * (X_BELT - 0.015), Y_BELT + 0.01, zR + 0.04];
    const gf10 = [sg * (X_BELT - 0.015), Y_BELT + 0.01, zF - 0.04];
    const gf11 = [sg * (X_ROOF + 0.015), Y_ROOF - 0.04, 0.48];
    const gf01 = [sg * (X_ROOF + 0.015), Y_ROOF - 0.04, zR + 0.04];
    if (sg < 0) mb.addAutoQuad(gf00, gf10, gf11, gf01, pN, M.glass, grp, 0.92);
    else mb.addAutoQuad(gf10, gf00, gf01, gf11, pN, M.glass, grp, 0.92);
  }

  // ============================================================================
  // 12. FOUR WHEELS (14-inch Mk2 Steel Wheels + Rounded Tires + Center Caps)
  // ============================================================================
  const R_OUT = 0.335, R_RIM = 0.205, R_HUB = 0.072, W_HALF = 0.105;
  const W_SEGS = 24;

  for (let wi = 0; wi < 4; wi++) {
    const sg = wi % 2 === 0 ? -1 : 1; // left=-1, right=+1
    const xOut = sg * W_HALF, xIn = -sg * W_HALF, xDish = sg * (W_HALF - 0.028);

    for (let i = 0; i < W_SEGS; i++) {
      const a0 = (i / W_SEGS) * Math.PI * 2;
      const a1 = ((i + 1) / W_SEGS) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const y0o = s0 * R_OUT, z0o = c0 * R_OUT;
      const y1o = s1 * R_OUT, z1o = c1 * R_OUT;
      const y0s = s0 * (R_OUT - 0.022), z0s = c0 * (R_OUT - 0.022);
      const y1s = s1 * (R_OUT - 0.022), z1s = c1 * (R_OUT - 0.022);
      const y0r = s0 * R_RIM, z0r = c0 * R_RIM;
      const y1r = s1 * R_RIM, z1r = c1 * R_RIM;
      const y0h = s0 * R_HUB, z0h = c0 * R_HUB;
      const y1h = s1 * R_HUB, z1h = c1 * R_HUB;

      const nOut = [sg, 0, 0], nIn = [-sg, 0, 0];
      const nTread = norm3(0, (s0 + s1) * 0.5, (c0 + c1) * 0.5);

      // Tire tread + chamfered shoulders
      mb.addAutoQuad([xIn * 0.88, y0s, z0s], [xIn * 0.88, y1s, z1s], [xIn * 0.96, y1o, z1o], [xIn * 0.96, y0o, z0o], nTread, M.rubber, 0, 0.72, null, wi);
      mb.addAutoQuad([xIn * 0.96, y0o, z0o], [xIn * 0.96, y1o, z1o], [xOut * 0.96, y1o, z1o], [xOut * 0.96, y0o, z0o], nTread, M.rubber, 0, 0.80, null, wi);
      mb.addAutoQuad([xOut * 0.96, y0o, z0o], [xOut * 0.96, y1o, z1o], [xOut * 0.88, y1s, z1s], [xOut * 0.88, y0s, z0s], nTread, M.rubber, 0, 0.84, null, wi);

      // Outer & inner tire sidewalls
      if (sg < 0) {
        mb.addAutoQuad([xOut * 0.88, y0r, z0r], [xOut * 0.88, y1r, z1r], [xOut * 0.88, y1s, z1s], [xOut * 0.88, y0s, z0s], nOut, M.rubber, 0, 0.76, null, wi);
        mb.addAutoQuad([xIn * 0.88, y0s, z0s], [xIn * 0.88, y1s, z1s], [xIn * 0.88, y1r, z1r], [xIn * 0.88, y0r, z0r], nIn, M.rubber, 0, 0.45, null, wi);
      } else {
        mb.addAutoQuad([xOut * 0.88, y0s, z0s], [xOut * 0.88, y1s, z1s], [xOut * 0.88, y1r, z1r], [xOut * 0.88, y0r, z0r], nOut, M.rubber, 0, 0.76, null, wi);
        mb.addAutoQuad([xIn * 0.88, y0r, z0r], [xIn * 0.88, y1r, z1r], [xIn * 0.88, y1s, z1s], [xIn * 0.88, y0s, z0s], nIn, M.rubber, 0, 0.45, null, wi);
      }

      // Rim outer barrel lip & deep dish step
      if (sg < 0) {
        mb.addAutoQuad([xDish, y0r * 0.92, z0r * 0.92], [xDish, y1r * 0.92, z1r * 0.92], [xOut * 0.92, y1r, z1r], [xOut * 0.92, y0r, z0r], nOut, M.wheel_metal, 0, 0.82, null, wi);
      } else {
        mb.addAutoQuad([xOut * 0.92, y0r, z0r], [xOut * 0.92, y1r, z1r], [xDish, y1r * 0.92, z1r * 0.92], [xDish, y0r * 0.92, z0r * 0.92], nOut, M.wheel_metal, 0, 0.82, null, wi);
      }

      // Classic 14" Mk2 steel wheel ventilated ring (alternating silver steel spokes and dark cooling slots)
      const rimMat = i % 3 === 1 ? M.black : M.wheel_metal;
      const rimAo = rimMat === M.black ? 0.35 : 0.88;
      if (sg < 0) {
        mb.addAutoQuad([xDish, y0h, z0h], [xDish, y1h, z1h], [xDish, y1r * 0.92, z1r * 0.92], [xDish, y0r * 0.92, z0r * 0.92], nOut, rimMat, 0, rimAo, null, wi);
        mb.addTri([sg * (W_HALF - 0.014), 0, 0], [xDish, y0h, z0h], [xDish, y1h, z1h], nOut, nOut, nOut, M.black, 0, 0.8, 0.7, 0.7, UV_BLANK, UV_BLANK, UV_BLANK, wi);
      } else {
        mb.addAutoQuad([xDish, y0r * 0.92, z0r * 0.92], [xDish, y1r * 0.92, z1r * 0.92], [xDish, y1h, z1h], [xDish, y0h, z0h], nOut, rimMat, 0, rimAo, null, wi);
        mb.addTri([sg * (W_HALF - 0.014), 0, 0], [xDish, y1h, z1h], [xDish, y0h, z0h], nOut, nOut, nOut, M.black, 0, 0.8, 0.7, 0.7, UV_BLANK, UV_BLANK, UV_BLANK, wi);
      }

      // Inner brake disc / drum backing plate
      if (sg < 0) {
        mb.addTri([xIn * 0.55, 0, 0], [xIn * 0.55, y1r * 0.78, z1r * 0.78], [xIn * 0.55, y0r * 0.78, z0r * 0.78], nIn, nIn, nIn, M.brake, 0, 0.45, 0.45, 0.45, UV_BLANK, UV_BLANK, UV_BLANK, wi);
      } else {
        mb.addTri([xIn * 0.55, 0, 0], [xIn * 0.55, y0r * 0.78, z0r * 0.78], [xIn * 0.55, y1r * 0.78, z1r * 0.78], nIn, nIn, nIn, M.brake, 0, 0.45, 0.45, 0.45, UV_BLANK, UV_BLANK, UV_BLANK, wi);
      }
    }
  }

  return {
    verts: new Float32Array(mb.verts),
    opaque: mb.opaque,
    verre: mb.verre,
    wheels: mb.wheels,
    decalCanvas: createDecalAtlas(),
  };
}
