// Procedurally generated 1985 Shanghai-VW Santana (CN-spec B2 / 普桑) driving-school car ("君安驾校" 教练车).
// Proportions & styling referenced from the 1985 Santana B2 silhouette (wedge hood, high trunk deck,
// 6-window greenhouse with C-pillar quarter glass, chrome window/belt trim, bumper front turn signals,
// high-mounted wrap-around taillights), optimized with shared-vertex smooth lofting and strictly
// synchronized with crash_phys.js wheel/bumper/body bounds.

import { WHEELS, RW, FL, FW, HW } from './crash_phys.js';
import {
  MAT_ID,
  UV_BLANK,
  UV_DOOR_FRONT,
  UV_DOOR_REAR,
  UV_HOOD,
  UV_TRUNK,
  UV_ROOF_SIGN,
  UV_PLATE,
  createDecalAtlas,
} from './jetta95.js';

const TRANSP_MATS = new Set([MAT_ID.glass, MAT_ID.lens_clear]);
const NG = 9;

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

const uvsRect = (r) => [[r[0], r[3]], [r[2], r[3]], [r[2], r[1]], [r[0], r[1]]];

// Shared-vertex indexed mesh builder supporting both crisp flat panels and smooth-normal lofted grids.
function makeOptimizedMeshBuilder() {
  const verts = [];
  const opaque = Array.from({ length: NG }, () => []);
  const verre = Array.from({ length: NG }, () => []);
  const wheels = [
    { name: 'wheel_FL', piv: [WHEELS[0][0], RW, WHEELS[0][1]], front: true, rang: 0, idx: [] },
    { name: 'wheel_FR', piv: [WHEELS[1][0], RW, WHEELS[1][1]], front: true, rang: 1, idx: [] },
    { name: 'wheel_RL', piv: [WHEELS[2][0], RW, WHEELS[2][1]], front: false, rang: 2, idx: [] },
    { name: 'wheel_RR', piv: [WHEELS[3][0], RW, WHEELS[3][1]], front: false, rang: 3, idx: [] },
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

  // Adds a smooth shared-vertex grid: grid[row][col] = { p:[x,y,z], ao, uv:[u,v] }.
  // Computes smooth vertex normals averaged from incident triangles and verifies outward winding vs hintN.
  const addGrid = (grid, hintN, mat, grp, wheelIdx = -1, closeCols = false) => {
    const rows = grid.length;
    const cols = grid[0].length;
    const out = targetList(mat, grp, wheelIdx);
    const base = verts.length / 10;
    const nxAcc = new Float32Array(rows * cols);
    const nyAcc = new Float32Array(rows * cols);
    const nzAcc = new Float32Array(rows * cols);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const pt = grid[r][c];
        const uv = pt.uv || UV_BLANK;
        pushV(pt.p, [0, 1, 0], mat, grp, pt.ao ?? 0.95, uv[0], uv[1]);
      }
    }

    const triNormals = (a, b, c) => {
      const pa = grid[Math.floor(a / cols)][a % cols].p;
      const pb = grid[Math.floor(b / cols)][b % cols].p;
      const pc = grid[Math.floor(c / cols)][c % cols].p;
      const fn = cross3(sub3(pb, pa), sub3(pc, pa));
      nxAcc[a] += fn[0]; nyAcc[a] += fn[1]; nzAcc[a] += fn[2];
      nxAcc[b] += fn[0]; nyAcc[b] += fn[1]; nzAcc[b] += fn[2];
      nxAcc[c] += fn[0]; nyAcc[c] += fn[1]; nzAcc[c] += fn[2];
    };

    const cEnd = closeCols ? cols : cols - 1;
    // Detect winding flip once using first non-degenerate quad vs hintN
    let flip = false;
    if (hintN) {
      outer: for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cEnd; c++) {
          const c1 = (c + 1) % cols;
          const p00 = grid[r][c].p, p10 = grid[r][c1].p, p01 = grid[r + 1][c].p;
          const fn = cross3(sub3(p10, p00), sub3(p01, p00));
          const len = Math.hypot(fn[0], fn[1], fn[2]);
          if (len > 1e-7) {
            const h = typeof hintN === 'function' ? hintN(p00) : hintN;
            flip = fn[0] * h[0] + fn[1] * h[1] + fn[2] * h[2] < 0;
            break outer;
          }
        }
      }
    }

    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cEnd; c++) {
        const c1 = (c + 1) % cols;
        const i00 = r * cols + c;
        const i10 = r * cols + c1;
        const i11 = (r + 1) * cols + c1;
        const i01 = (r + 1) * cols + c;
        const a = flip ? i01 : i10;
        const b = flip ? i10 : i01;
        out.push(base + i00, base + a, base + i11);
        out.push(base + i00, base + i11, base + b);
        triNormals(i00, a, i11);
        triNormals(i00, i11, b);
      }
    }

    // Wrap seam normal averaging when closed circumferentially
    if (closeCols && cols > 2) {
      for (let r = 0; r < rows; r++) {
        const iA = r * cols, iB = r * cols + cols - 1;
        const sx = nxAcc[iA] + nxAcc[iB], sy = nyAcc[iA] + nyAcc[iB], sz = nzAcc[iA] + nzAcc[iB];
        nxAcc[iA] = nxAcc[iB] = sx; nyAcc[iA] = nyAcc[iB] = sy; nzAcc[iA] = nzAcc[iB] = sz;
      }
    }

    for (let k = 0; k < rows * cols; k++) {
      const n = norm3(nxAcc[k], nyAcc[k], nzAcc[k]);
      const o = (base + k) * 10;
      verts[o + 3] = n[0];
      verts[o + 4] = n[1];
      verts[o + 5] = n[2];
    }
  };

  // Adds a single triangle with shared or flat normals
  const addTri = (p0, p1, p2, n0, n1, n2, mat, grp, ao0, ao1, ao2, uv0, uv1, uv2, wheelIdx = -1) => {
    const fn = cross3(sub3(p1, p0), sub3(p2, p0));
    const refN = [n0[0] + n1[0] + n2[0], n0[1] + n1[1] + n2[1], n0[2] + n1[2] + n2[2]];
    const dot = fn[0] * refN[0] + fn[1] * refN[1] + fn[2] * refN[2];
    const i0 = pushV(p0, n0, mat, grp, ao0, uv0[0], uv0[1]);
    const i1 = pushV(p1, n1, mat, grp, ao1, uv1[0], uv1[1]);
    const i2 = pushV(p2, n2, mat, grp, ao2, uv2[0], uv2[1]);
    const out = targetList(mat, grp, wheelIdx);
    if (dot >= 0) out.push(i0, i1, i2);
    else out.push(i0, i2, i1);
  };

  // Adds a flat 4-vertex indexed quad (reuses 4 vertices across 2 triangles instead of 6!)
  const addQuad = (p00, p10, p11, p01, n, mat, grp, ao = 1, uvs = null, wheelIdx = -1) => {
    const u0 = uvs ? uvs[0] : UV_BLANK;
    const u1 = uvs ? uvs[1] : UV_BLANK;
    const u2 = uvs ? uvs[2] : UV_BLANK;
    const u3 = uvs ? uvs[3] : UV_BLANK;
    const a0 = Array.isArray(ao) ? ao[0] : ao;
    const a1 = Array.isArray(ao) ? ao[1] : ao;
    const a2 = Array.isArray(ao) ? ao[2] : ao;
    const a3 = Array.isArray(ao) ? ao[3] : ao;
    const fn = cross3(sub3(p10, p00), sub3(p11, p00));
    const dot = fn[0] * n[0] + fn[1] * n[1] + fn[2] * n[2];
    const i0 = pushV(p00, n, mat, grp, a0, u0[0], u0[1]);
    const i1 = pushV(p10, n, mat, grp, a1, u1[0], u1[1]);
    const i2 = pushV(p11, n, mat, grp, a2, u2[0], u2[1]);
    const i3 = pushV(p01, n, mat, grp, a3, u3[0], u3[1]);
    const out = targetList(mat, grp, wheelIdx);
    if (dot >= 0) out.push(i0, i1, i2, i0, i2, i3);
    else out.push(i0, i2, i1, i0, i3, i2);
  };

  const addAutoQuad = (p00, p10, p11, p01, hintN, mat, grp, ao = 1, uvs = null, wheelIdx = -1) => {
    let c = cross3(sub3(p10, p00), sub3(p01, p00));
    if (hintN && c[0] * hintN[0] + c[1] * hintN[1] + c[2] * hintN[2] < 0) c = [-c[0], -c[1], -c[2]];
    addQuad(p00, p10, p11, p01, norm3(c[0], c[1], c[2]), mat, grp, ao, uvs, wheelIdx);
  };

  const addBox = (cx, cy, cz, hx, hy, hz, mat, grp, aoFn = null, wheelIdx = -1, skip = null) => {
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;
    const ao = (x, y, z) => (aoFn ? aoFn(x, y, z) : Math.min(1, Math.max(0.32, 0.45 + 0.55 * (y - 0.18))));
    if (!skip || !skip.px) addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], mat, grp, [ao(x1, y0, z1), ao(x1, y0, z0), ao(x1, y1, z0), ao(x1, y1, z1)], null, wheelIdx);
    if (!skip || !skip.nx) addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], mat, grp, [ao(x0, y0, z0), ao(x0, y0, z1), ao(x0, y1, z1), ao(x0, y1, z0)], null, wheelIdx);
    if (!skip || !skip.py) addQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], mat, grp, [ao(x0, y1, z1), ao(x1, y1, z1), ao(x1, y1, z0), ao(x0, y1, z0)], null, wheelIdx);
    if (!skip || !skip.ny) addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], mat, grp, [ao(x0, y0, z0), ao(x1, y0, z0), ao(x1, y0, z1), ao(x0, y0, z1)], null, wheelIdx);
    if (!skip || !skip.pz) addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], mat, grp, [ao(x0, y0, z1), ao(x1, y0, z1), ao(x1, y1, z1), ao(x0, y1, z1)], null, wheelIdx);
    if (!skip || !skip.nz) addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], mat, grp, [ao(x1, y0, z0), ao(x0, y0, z0), ao(x0, y1, z0), ao(x1, y1, z0)], null, wheelIdx);
  };

  return { verts, opaque, verre, wheels, addGrid, addTri, addQuad, addAutoQuad, addBox };
}

export function buildSantana(roofSign = true, decal) {
  const mb = makeOptimizedMeshBuilder();
  const M = MAT_ID;

  // Physics-derived wheel & overall dimension anchors
  const XW = Math.abs(WHEELS[0][0]); // 0.83
  const ZF_W = WHEELS[0][1];         // 1.40
  const ZR_W = WHEELS[2][1];         // -1.42
  const ARCH_R = RW + 0.062;         // 0.397 clearance around 0.335 wheel

  // Santana B2 proportions fitted inside FL=2.44, HW=0.92, FW=0.965
  const Z_FRONT = 2.265;             // front grille/headlight plane
  const Z_HOOD_F = 2.24;             // leading edge of sloped hood
  const Z_COWL = 1.03;               // windshield base
  const Z_WS_TOP = 0.46;             // roof front header
  const Z_B_PIL = -0.12;             // front/rear door seam
  const Z_RD_END = -1.01;            // rear door aft seam (clears rear wheel arch at -1.023)
  const Z_C_PIL_BOT = -1.56;         // rear glass base / trunk front edge
  const Z_TAIL = -2.275;             // rear taillight/trunk plane

  const Y_SILL = 0.255;              // bottom rocker edge
  const Y_BELLY = 0.55;              // lower door bulge & rub strip level
  const Y_BELT = 0.915;              // window sill / beltline crease
  const Y_ROOF = 1.405;              // roof edge above cantrail (center crowns to 1.425)

  const X_SILL = 0.83;               // rocker tuck-in
  const X_BELLY = 0.910;             // widest door belly (< HW=0.92)
  const X_BELT = 0.875;              // beltline shoulder
  const X_ROOF = 0.675;              // greenhouse roof edge (Santana tumblehome)

  // Santana B2 side profile cross-section width & height helper for smooth lofting
  // t in [0..1] along z: 0 = front/belt, applies slight nose/tail plan-view taper
  const planTaper = (z) => {
    if (z > 1.72) return 1 - 0.055 * ((z - 1.72) / (Z_FRONT - 1.72)) ** 1.6;
    if (z < -1.78) return 1 - 0.045 * ((-1.78 - z) / (-1.78 - Z_TAIL)) ** 1.6;
    return 1;
  };
  const beltYAt = (z) => {
    if (z > Z_COWL) {
      // Sloped Santana wedge hood/fender beltline: 0.945 at cowl -> 0.830 at nose
      const t = (z - Z_COWL) / (Z_FRONT - Z_COWL);
      return 0.945 - 0.115 * t;
    }
    if (z < Z_C_PIL_BOT) {
      // Proud high Santana rear deck: 0.985 at rear glass -> 0.960 at tail
      const t = (Z_C_PIL_BOT - z) / (Z_C_PIL_BOT - Z_TAIL);
      return 0.985 - 0.025 * t;
    }
    return Y_BELT + (z < 0 ? 0.070 * (-z / -Z_C_PIL_BOT) : 0.030 * (z / Z_COWL));
  };

  // Builds a sculpted multi-row side panel strip (with rounded belly and shoulder bevel) between [z0..z1]
  // Using addGrid so normals across the rocker -> belly -> upper door -> beltline curve smoothly!
  const buildSculptedFlank = (sg, zArr, yBotArr, yTopArr, grp, mat = M.paint, aoBot = 0.44, aoTop = 0.97) => {
    const rows = 5;
    const grid = [];
    for (let r = 0; r < rows; r++) {
      const f = r / (rows - 1);
      const rowPts = [];
      for (let c = 0; c < zArr.length; c++) {
        const z = zArr[c];
        const tp = planTaper(z);
        const yb = yBotArr[c];
        const yt = yTopArr[c];
        const y = yb + (yt - yb) * f;
        // Santana B2 sculpted cross-section: tucked sill -> rounded mid-belly -> crisp shoulder crease
        let xOff;
        if (y < Y_BELLY) {
          const u = Math.max(0, Math.min(1, (y - Y_SILL) / (Y_BELLY - Y_SILL)));
          xOff = X_SILL + (X_BELLY - X_SILL) * Math.sin(u * Math.PI * 0.5);
        } else {
          const u = Math.max(0, Math.min(1, (y - Y_BELLY) / (yt - Y_BELLY || 0.1)));
          xOff = X_BELLY + (X_BELT - X_BELLY) * (u ** 1.35);
        }
        const ao = aoBot + (aoTop - aoBot) * (0.25 + 0.75 * f);
        rowPts.push({ p: [sg * xOff * tp, y, z], ao });
      }
      grid.push(rowPts);
    }
    mb.addGrid(grid, [sg, 0.1, 0], mat, grp);
  };

  // Builds a sculpted fender with clean semicircular wheel-arch cutout + arch lip + wheel well tub
  const buildWheelArchFender = (sg, wz, zStart, zEnd, grp) => {
    const zMin = Math.min(zStart, zEnd), zMax = Math.max(zStart, zEnd);
    const aZ0 = wz - ARCH_R, aZ1 = wz + ARCH_R;

    if (zMin < aZ0 - 0.01) {
      const za = zMin, zb = Math.min(zMax, aZ0);
      const zs = [za, (za + zb) * 0.5, zb];
      buildSculptedFlank(sg, zs, zs.map(() => Y_SILL), zs.map(beltYAt), grp);
    }
    if (zMax > aZ1 + 0.01) {
      const za = Math.max(zMin, aZ1), zb = zMax;
      const zs = [za, (za + zb) * 0.5, zb];
      buildSculptedFlank(sg, zs, zs.map(() => Y_SILL), zs.map(beltYAt), grp);
    }

    // Semicircular arch span lofted cleanly around (wz, RW)
    const segs = 14;
    const archZs = [], archYBot = [], archYTop = [];
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI;
      const az = wz - Math.cos(th) * ARCH_R;
      const ay = Math.max(Y_SILL, RW + Math.sin(th) * ARCH_R);
      if (az < zMin - 0.02 || az > zMax + 0.02) continue;
      archZs.push(Math.max(zMin, Math.min(zMax, az)));
      archYBot.push(ay);
      archYTop.push(beltYAt(az));
    }
    if (archZs.length >= 2) {
      buildSculptedFlank(sg, archZs, archYBot, archYTop, grp, M.paint, 0.65, 0.97);
    }

    // Matte black B2 fender flare lip + inner dark wheel-well liner
    const xIn = sg * 0.59;
    const lipR = ARCH_R + 0.024;
    const xLipOut = sg * (X_BELLY + 0.014);
    for (let i = 0; i < segs; i++) {
      const t0 = (i / segs) * Math.PI, t1 = ((i + 1) / segs) * Math.PI;
      const az0 = wz - Math.cos(t0) * ARCH_R, ay0 = Math.max(Y_SILL, RW + Math.sin(t0) * ARCH_R);
      const az1 = wz - Math.cos(t1) * ARCH_R, ay1 = Math.max(Y_SILL, RW + Math.sin(t1) * ARCH_R);
      if (az1 <= zMin || az0 >= zMax) continue;
      const tp0 = planTaper(az0), tp1 = planTaper(az1);
      const lz0 = wz - Math.cos(t0) * lipR, ly0 = Math.max(Y_SILL, RW + Math.sin(t0) * lipR);
      const lz1 = wz - Math.cos(t1) * lipR, ly1 = Math.max(Y_SILL, RW + Math.sin(t1) * lipR);
      const xA0 = sg * (X_SILL + (X_BELLY - X_SILL) * Math.min(1, (ay0 - Y_SILL) / 0.25)) * tp0;
      const xA1 = sg * (X_SILL + (X_BELLY - X_SILL) * Math.min(1, (ay1 - Y_SILL) / 0.25)) * tp1;
      mb.addAutoQuad([xA0, ay0, az0], [xA1, ay1, az1], [xLipOut * tp1, ly1, lz1], [xLipOut * tp0, ly0, lz0], [sg, 0, 0], M.black, grp, 0.55);

      const nArch = norm3(0, -Math.sin((t0 + t1) * 0.5), Math.cos((t0 + t1) * 0.5));
      mb.addAutoQuad([xIn, ay0, az0], [xIn, ay1, az1], [xA1, ay1, az1], [xA0, ay0, az0], nArch, M.under, grp, 0.28);
    }
    mb.addQuad([xIn, Y_SILL, wz - ARCH_R], [xIn, Y_SILL, wz + ARCH_R], [xIn, RW + ARCH_R, wz + ARCH_R], [xIn, RW + ARCH_R, wz - ARCH_R], [sg, 0, 0], M.under, grp, 0.24);
  };

  // ============================================================================
  // 1. GROUP 0: BODY SHELL, FENDERS, REAR DOORS, 6-WINDOW GREENHOUSE, ROOF
  // ============================================================================
  for (const sg of [-1, 1]) {
    // Front fender (z = 0.92 .. Z_FRONT)
    buildWheelArchFender(sg, ZF_W, 0.92, Z_FRONT, 0);
    // Front fender top deck beside hood
    {
      const zs = [Z_COWL, 1.45, 1.88, Z_HOOD_F];
      const grid = [
        zs.map((z) => ({ p: [sg * 0.77 * planTaper(z), beltYAt(z) + 0.005, z], ao: 0.98 })),
        zs.map((z) => ({ p: [sg * X_BELT * planTaper(z), beltYAt(z), z], ao: 0.98 })),
      ];
      mb.addGrid(grid, [0, 1, 0], M.paint, 0);
    }

    // Rear door sculpted outer body (z = Z_RD_END .. Z_B_PIL)
    {
      const zs = [Z_RD_END, -0.72, -0.42, Z_B_PIL];
      buildSculptedFlank(sg, zs, zs.map(() => Y_SILL), zs.map(beltYAt), 0);
      // "教练车 095" graphic overlay flush on rear door upper panel (y = 0.61 .. 0.87)
      const xLow = sg * 0.908, xHigh = sg * 0.887;
      if (sg < 0) {
        mb.addQuad([xLow - 0.003, 0.61, -0.18], [xLow - 0.003, 0.61, -0.95], [xHigh - 0.003, 0.87, -0.95], [xHigh - 0.003, 0.87, -0.18], [-1, 0.08, 0], M.paint, 0, 0.97, uvsRect(UV_DOOR_REAR));
      } else {
        mb.addQuad([xLow + 0.003, 0.61, -0.95], [xLow + 0.003, 0.61, -0.18], [xHigh + 0.003, 0.87, -0.18], [xHigh + 0.003, 0.87, -0.95], [1, 0.08, 0], M.paint, 0, 0.97, uvsRect(UV_DOOR_REAR));
      }
    }

    // Rear quarter panel (z = Z_TAIL .. Z_RD_END)
    buildWheelArchFender(sg, ZR_W, Z_TAIL, Z_RD_END, 0);
    // Rear quarter top deck beside trunk lid
    {
      const zs = [Z_TAIL, -1.92, Z_C_PIL_BOT];
      const grid = [
        zs.map((z) => ({ p: [sg * 0.74 * planTaper(z), beltYAt(z), z], ao: 0.98 })),
        zs.map((z) => ({ p: [sg * X_BELT * planTaper(z), beltYAt(z), z], ao: 0.98 })),
      ];
      mb.addGrid(grid, [0, 1, 0], M.paint, 0);
    }

    // Side rocker sill under doors
    mb.addBox(sg * 0.82, Y_SILL + 0.01, -0.10, 0.03, 0.025, 0.96, M.black, 0, () => 0.34);

    // Wide black B2 side rub strips + chrome insert stripe (front fender, rear door, rear quarter)
    const addSideMolding = (zc, hz) => {
      const tp = planTaper(zc);
      const xm = sg * (X_BELLY * tp + 0.004);
      mb.addBox(xm, Y_BELLY + 0.015, zc, 0.012, 0.032, hz, M.black, 0, () => 0.65);
      mb.addBox(xm + sg * 0.006, Y_BELLY + 0.018, zc, 0.007, 0.010, hz - 0.004, M.chrome, 0, () => 0.95);
    };
    addSideMolding(0.97, 0.048);   // front fender behind wheel arch
    addSideMolding(2.02, 0.19);    // front fender ahead of wheel arch
    addSideMolding(-0.565, 0.43);  // rear door molding
    addSideMolding(-2.05, 0.19);   // rear quarter behind wheel arch

    // Rear door handle & panel seam
    mb.addBox(sg * 0.888, 0.855, -0.84, 0.014, 0.016, 0.068, M.black, 0, () => 0.74);
    mb.addBox(sg * 0.89, 0.60, Z_RD_END, 0.005, 0.32, 0.004, M.black, 0, () => 0.45);

    // 6-WINDOW SANTANA GREENHOUSE (A-pillar, B-pillar, rear-door divider, C-pillar quarter glass, chrome trim)
    const pN = norm3(sg * 0.92, 0.39, 0);
    // A-pillar
    mb.addAutoQuad([sg * X_BELT, beltYAt(Z_COWL), Z_COWL], [sg * X_BELT, beltYAt(Z_COWL - 0.08), Z_COWL - 0.08], [sg * X_ROOF, Y_ROOF, Z_WS_TOP - 0.07], [sg * X_ROOF, Y_ROOF, Z_WS_TOP], pN, M.paint, 0, 0.96);
    // B-pillar (black satin trim)
    mb.addAutoQuad([sg * X_BELT, beltYAt(-0.17), -0.17], [sg * X_BELT, beltYAt(-0.07), -0.07], [sg * X_ROOF, Y_ROOF, -0.07], [sg * X_ROOF, Y_ROOF, -0.17], pN, M.black, 0, 0.76);
    // Slim rear door / quarter-glass pillar divider at z = -1.01
    mb.addAutoQuad([sg * X_BELT, beltYAt(-1.04), -1.04], [sg * X_BELT, beltYAt(-0.98), -0.98], [sg * X_ROOF, Y_ROOF, -0.90], [sg * X_ROOF, Y_ROOF, -0.96], pN, M.black, 0, 0.78);
    // Characteristic slanted Santana B2 C-pillar
    mb.addAutoQuad([sg * X_BELT * planTaper(Z_C_PIL_BOT), beltYAt(Z_C_PIL_BOT), Z_C_PIL_BOT], [sg * X_BELT, beltYAt(-1.42), -1.42], [sg * X_ROOF, Y_ROOF, -1.15], [sg * X_ROOF, Y_ROOF, -1.26], pN, M.paint, 0, 0.97);

    // Roof side cantrail + chrome rain gutter trim (z = -1.26 .. 0.46)
    mb.addAutoQuad([sg * (X_ROOF + 0.025), Y_ROOF - 0.038, -1.26], [sg * (X_ROOF + 0.025), Y_ROOF - 0.038, Z_WS_TOP], [sg * X_ROOF, Y_ROOF, Z_WS_TOP], [sg * X_ROOF, Y_ROOF, -1.26], pN, M.paint, 0, 0.98);
    mb.addBox(sg * (X_ROOF + 0.01), Y_ROOF - 0.015, -0.40, 0.008, 0.009, 0.85, M.chrome, 0, () => 0.96);

    // Chrome window beltline trim along rear door + quarter window
    mb.addBox(sg * (X_BELT + 0.002), beltYAt(-0.76) + 0.005, -0.76, 0.008, 0.010, 0.65, M.chrome, 0, () => 0.95);

    // Rear door glass + Santana C-pillar triangular opera window (transparent glass, group 0)
    mb.addAutoQuad([sg * (X_BELT - 0.015), beltYAt(-0.98) + 0.01, -0.98], [sg * (X_BELT - 0.015), beltYAt(-0.17) + 0.01, -0.17], [sg * (X_ROOF + 0.018), Y_ROOF - 0.038, -0.17], [sg * (X_ROOF + 0.018), Y_ROOF - 0.038, -0.90], pN, M.glass, 0, 0.92);
    mb.addAutoQuad([sg * (X_BELT - 0.015), beltYAt(-1.41) + 0.01, -1.41], [sg * (X_BELT - 0.015), beltYAt(-1.04) + 0.01, -1.04], [sg * (X_ROOF + 0.018), Y_ROOF - 0.038, -0.96], [sg * (X_ROOF + 0.018), Y_ROOF - 0.038, -1.15], pN, M.glass, 0, 0.92);
  }

  // Sculpted gently crowned Santana roof (smooth 5-column lofted grid)
  {
    const zs = [-1.26, -0.70, -0.10, Z_WS_TOP];
    const xs = [-X_ROOF, -0.36, 0, 0.36, X_ROOF];
    const grid = zs.map((z) => xs.map((x) => {
      const u = x / X_ROOF;
      const crown = 0.022 * (1 - u * u);
      const zSlope = z > 0.2 ? -0.01 * ((z - 0.2) / 0.26) : z < -0.95 ? -0.012 * ((-0.95 - z) / 0.31) : 0;
      return { p: [x, Y_ROOF + crown + zSlope, z], ao: 1.0 };
    }));
    mb.addGrid(grid, [0, 1, 0], M.paint, 0);
  }

  // Windshield & rear window + black rubber gaskets + wipers
  const wsN = norm3(0, 0.72, 0.69);
  mb.addAutoQuad([-X_BELT + 0.09, beltYAt(Z_COWL) + 0.01, Z_COWL - 0.05], [X_BELT - 0.09, beltYAt(Z_COWL) + 0.01, Z_COWL - 0.05], [X_ROOF - 0.02, Y_ROOF - 0.02, Z_WS_TOP + 0.02], [-X_ROOF + 0.02, Y_ROOF - 0.02, Z_WS_TOP + 0.02], wsN, M.glass, 0, 0.95);
  mb.addBox(0, beltYAt(Z_COWL) + 0.008, Z_COWL - 0.02, 0.76, 0.020, 0.055, M.black, 0, () => 0.60);
  mb.addBox(-0.27, beltYAt(Z_COWL) + 0.034, Z_COWL - 0.06, 0.23, 0.007, 0.008, M.rubber, 0, () => 0.55);
  mb.addBox(0.24, beltYAt(Z_COWL) + 0.034, Z_COWL - 0.06, 0.23, 0.007, 0.008, M.rubber, 0, () => 0.55);

  const rwN = norm3(0, 0.72, -0.69);
  mb.addAutoQuad([X_BELT - 0.12, beltYAt(Z_C_PIL_BOT) + 0.01, Z_C_PIL_BOT + 0.02], [-X_BELT + 0.12, beltYAt(Z_C_PIL_BOT) + 0.01, Z_C_PIL_BOT + 0.02], [-X_ROOF + 0.02, Y_ROOF - 0.02, -1.26], [X_ROOF - 0.02, Y_ROOF - 0.02, -1.26], rwN, M.glass, 0, 0.95);
  mb.addBox(0, beltYAt(Z_C_PIL_BOT) + 0.01, Z_C_PIL_BOT + 0.01, 0.74, 0.015, 0.025, M.rubber, 0, () => 0.65);

  // ============================================================================
  // 2. FRONT END: SANTANA 5-SLAT CHROME-FRAMED GRILLE, VW EMBLEM & HEADLIGHTS
  // ============================================================================
  // Black recessed grille housing & 5 horizontal slats
  mb.addBox(0, 0.695, Z_FRONT - 0.025, 0.83, 0.115, 0.025, M.black, 0, () => 0.36);
  for (let i = 0; i < 5; i++) {
    mb.addBox(0, 0.61 + i * 0.042, Z_FRONT + 0.002, 0.45, 0.009, 0.014, M.black, 0, () => 0.60);
  }
  // Santana B2 chrome grille perimeter frame (top, bottom, left/right divider bars)
  mb.addBox(0, 0.800, Z_FRONT + 0.006, 0.46, 0.008, 0.010, M.chrome, 0, () => 0.95);
  mb.addBox(0, 0.592, Z_FRONT + 0.006, 0.46, 0.008, 0.010, M.chrome, 0, () => 0.95);
  mb.addBox(-0.455, 0.696, Z_FRONT + 0.006, 0.009, 0.108, 0.010, M.chrome, 0, () => 0.95);
  mb.addBox(0.455, 0.696, Z_FRONT + 0.006, 0.009, 0.108, 0.010, M.chrome, 0, () => 0.95);

  // Center circular chrome VW emblem
  {
    const ecY = 0.696, ecZ = Z_FRONT + 0.014, rOut = 0.068, rIn = 0.050, segs = 16;
    const ringGrid = [[], []];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ringGrid[0].push({ p: [Math.cos(a) * rIn, ecY + Math.sin(a) * rIn, ecZ], ao: 0.96 });
      ringGrid[1].push({ p: [Math.cos(a) * rOut, ecY + Math.sin(a) * rOut, ecZ], ao: 0.96 });
    }
    mb.addGrid(ringGrid, [0, 0, 1], M.chrome, 0, -1, true);
    mb.addBox(0, ecY, ecZ - 0.005, 0.052, 0.052, 0.004, M.black, 0, () => 0.35);
    mb.addBox(-0.016, ecY + 0.004, ecZ, 0.007, 0.036, 0.005, M.chrome, 0, () => 0.96);
    mb.addBox(0.016, ecY + 0.004, ecZ, 0.007, 0.036, 0.005, M.chrome, 0, () => 0.96);
    mb.addBox(0, ecY - 0.014, ecZ, 0.025, 0.007, 0.005, M.chrome, 0, () => 0.96);
  }

  // Wide rectangular Santana headlights (reflector + clear outer lens + side wrap marker)
  for (const sg of [-1, 1]) {
    const x0 = sg < 0 ? -0.825 : 0.465, x1 = sg < 0 ? -0.465 : 0.825;
    mb.addQuad([x0, 0.595, Z_FRONT - 0.002], [x1, 0.595, Z_FRONT - 0.002], [x1, 0.798, Z_FRONT - 0.002], [x0, 0.798, Z_FRONT - 0.002], [0, 0, 1], M.reflector, 0, 0.96);
    mb.addQuad([x0, 0.595, Z_FRONT + 0.014], [x1, 0.595, Z_FRONT + 0.014], [x1, 0.798, Z_FRONT + 0.014], [x0, 0.798, Z_FRONT + 0.014], [0, 0, 1], M.lens_clear, 0, 0.97);
    // Corner wrap-around clear/white side marker
    const sx = sg * 0.855 * planTaper(Z_FRONT - 0.04);
    if (sg < 0) mb.addAutoQuad([sx, 0.60, Z_FRONT + 0.005], [sx, 0.60, Z_FRONT - 0.11], [sx, 0.79, Z_FRONT - 0.11], [sx, 0.79, Z_FRONT + 0.005], [-1, 0, 0.2], M.lens_clear, 0, 0.92);
    else mb.addAutoQuad([sx, 0.60, Z_FRONT - 0.11], [sx, 0.60, Z_FRONT + 0.005], [sx, 0.79, Z_FRONT + 0.005], [sx, 0.79, Z_FRONT - 0.11], [1, 0, 0.2], M.lens_clear, 0, 0.92);
  }
  // White front lower apron between bumper and grille
  mb.addBox(0, 0.568, Z_FRONT - 0.015, 0.83, 0.024, 0.03, M.paint, 0, () => 0.82);

  // ============================================================================
  // 3. REAR END: HIGH-MOUNTED WIDE SANTANA TAILLIGHTS, CHROME TRIM & EXHAUST
  // ============================================================================
  // Lower white rear apron below taillights (y = 0.56 .. 0.755)
  mb.addBox(0, 0.655, Z_TAIL + 0.025, 0.84, 0.098, 0.028, M.paint, 0, () => 0.85);
  // Recessed dark backing behind taillight band (safely forward at Z_TAIL + 0.032 so nothing occludes rear plate)
  mb.addBox(0, 0.83, Z_TAIL + 0.032, 0.84, 0.078, 0.018, M.black, 0, () => 0.40);
  // Chrome upper & lower horizontal accent bars framing the Santana rear light band
  mb.addBox(0, 0.906, Z_TAIL + 0.005, 0.84, 0.007, 0.012, M.chrome, 0, () => 0.95);
  mb.addBox(0, 0.752, Z_TAIL + 0.005, 0.84, 0.007, 0.012, M.chrome, 0, () => 0.95);

  // Wide high-mounted wrap-around Santana taillights (y = 0.758 .. 0.900)
  for (const sg of [-1, 1]) {
    const zL = Z_TAIL - 0.008;
    // Outer amber turn signal (x = ±0.67 .. ±0.855, wrapping around corner!)
    const ax0 = sg < 0 ? -0.855 : 0.67, ax1 = sg < 0 ? -0.67 : 0.855;
    mb.addQuad([ax1, 0.758, zL], [ax0, 0.758, zL], [ax0, 0.900, zL], [ax1, 0.900, zL], [0, 0, -1], M.lens_amber, 0, 0.92);
    const sx = sg * 0.865 * planTaper(Z_TAIL + 0.05);
    if (sg < 0) mb.addAutoQuad([sx, 0.758, Z_TAIL + 0.11], [sx, 0.758, zL], [sx, 0.900, zL], [sx, 0.900, Z_TAIL + 0.11], [-1, 0, -0.2], M.lens_amber, 0, 0.88);
    else mb.addAutoQuad([sx, 0.758, zL], [sx, 0.758, Z_TAIL + 0.11], [sx, 0.900, Z_TAIL + 0.11], [sx, 0.900, zL], [1, 0, -0.2], M.lens_amber, 0, 0.88);

    // Wide red brake/tail lens (x = ±0.28 .. ±0.665)
    const rx0 = sg < 0 ? -0.665 : 0.28, rx1 = sg < 0 ? -0.28 : 0.665;
    mb.addQuad([rx1, 0.758, zL], [rx0, 0.758, zL], [rx0, 0.900, zL], [rx1, 0.900, zL], [0, 0, -1], M.lens_red, 0, 0.93);

    // Inner clear reverse lamp inset (x = ±0.30 .. ±0.42, y = 0.785 .. 0.892)
    const cx0 = sg < 0 ? -0.42 : 0.30, cx1 = sg < 0 ? -0.30 : 0.42;
    mb.addQuad([cx1, 0.785, zL - 0.003], [cx0, 0.785, zL - 0.003], [cx0, 0.892, zL - 0.003], [cx1, 0.892, zL - 0.003], [0, 0, -1], M.lens_clear, 0, 0.95);
  }

  // Center recessed black plate surround + Rear 92-style yellow coach plate ("粤A·8895学")
  mb.addBox(0, 0.830, Z_TAIL + 0.004, 0.275, 0.072, 0.008, M.black, 0, () => 0.40);
  mb.addQuad([-0.225, 0.772, Z_TAIL - 0.012], [0.225, 0.772, Z_TAIL - 0.012], [0.225, 0.888, Z_TAIL - 0.012], [-0.225, 0.888, Z_TAIL - 0.012], [0, 0, -1], M.plate, 0, 0.96, uvsRect(UV_PLATE));

  // Single left-side chrome exhaust tailpipe
  mb.addBox(-0.52, 0.245, Z_TAIL - 0.05, 0.032, 0.032, 0.13, M.chrome, 0, () => 0.62);
  mb.addBox(-0.52, 0.245, Z_TAIL - 0.182, 0.023, 0.023, 0.005, M.black, 0, () => 0.15);

  // ============================================================================
  // 4. ROOF LIGHTBOX SIGN ("君安驾校 教练车") - Group 0
  // ============================================================================
  if (roofSign) {
    const sW = 0.36, sZ0 = -0.14, sZ1 = 0.08, sY0 = Y_ROOF + 0.022, sY1 = Y_ROOF + 0.175;
    mb.addBox(-0.26, sY0 - 0.005, -0.03, 0.04, 0.012, 0.07, M.rubber, 0, () => 0.55);
    mb.addBox(0.26, sY0 - 0.005, -0.03, 0.04, 0.012, 0.07, M.rubber, 0, () => 0.55);
    mb.addQuad([-sW + 0.03, sY1, sZ1 - 0.03], [sW - 0.03, sY1, sZ1 - 0.03], [sW - 0.03, sY1, sZ0 + 0.03], [-sW + 0.03, sY1, sZ0 + 0.03], [0, 1, 0], M.black, 0, 0.85);
    mb.addQuad([-sW, sY0, sZ0], [sW, sY0, sZ0], [sW, sY0, sZ1], [-sW, sY0, sZ1], [0, -1, 0], M.black, 0, 0.45);
    mb.addAutoQuad([-sW, sY0, sZ0], [-sW, sY0, sZ1], [-sW + 0.03, sY1, sZ1 - 0.03], [-sW + 0.03, sY1, sZ0 + 0.03], [-1, 0.1, 0], M.black, 0, 0.78);
    mb.addAutoQuad([sW, sY0, sZ1], [sW, sY0, sZ0], [sW - 0.03, sY1, sZ0 + 0.03], [sW - 0.03, sY1, sZ1 - 0.03], [1, 0.1, 0], M.black, 0, 0.78);
    const signUvs = uvsRect(UV_ROOF_SIGN);
    mb.addAutoQuad([sW, sY0, sZ1], [-sW, sY0, sZ1], [-sW + 0.03, sY1, sZ1 - 0.03], [sW - 0.03, sY1, sZ1 - 0.03], [0, 0.18, 0.98], M.sign, 0, 1.0, signUvs);
    mb.addAutoQuad([-sW, sY0, sZ0], [sW, sY0, sZ0], [sW - 0.03, sY1, sZ0 + 0.03], [-sW + 0.03, sY1, sZ0 + 0.03], [0, 0.18, -0.98], M.sign, 0, 1.0, signUvs);
  }

  // ============================================================================
  // 5. UNDERBODY FLOORPAN, ENGINE BAY & INTERIOR (Group 0)
  // ============================================================================
  mb.addQuad([-0.78, Y_SILL, -2.18], [0.78, Y_SILL, -2.18], [0.78, Y_SILL, 2.18], [-0.78, Y_SILL, 2.18], [0, -1, 0], M.under, 0, 0.35);

  // Engine bay + longitudinal 1.8L inline-4 block (Santana signature layout)
  mb.addBox(0, 0.45, 1.64, 0.66, 0.03, 0.56, M.under, 0, () => 0.35);
  mb.addBox(0, 0.64, 1.64, 0.21, 0.16, 0.30, M.wheel_metal, 0, () => 0.55);
  mb.addBox(0, 0.80, 1.64, 0.13, 0.04, 0.25, M.black, 0, () => 0.65);
  mb.addBox(-0.44, 0.65, 1.48, 0.11, 0.09, 0.13, M.black, 0, () => 0.55);
  mb.addBox(0, 0.64, 2.10, 0.42, 0.15, 0.03, M.black, 0, () => 0.45);

  // Interior cabin: floor, firewall, B2 dash, gauge cluster, steering wheel, seats, parcel shelf
  mb.addBox(0, 0.31, -0.15, 0.72, 0.03, 1.15, M.interior_dark, 0, () => 0.32);
  mb.addBox(0, 0.64, 0.98, 0.72, 0.28, 0.04, M.interior_dark, 0, () => 0.38);
  mb.addBox(0, 0.82, 0.66, 0.71, 0.14, 0.24, M.black, 0, () => 0.58);
  mb.addBox(-0.36, 0.92, 0.62, 0.20, 0.08, 0.12, M.black, 0, () => 0.62);
  mb.addQuad([-0.49, 0.87, 0.49], [-0.23, 0.87, 0.49], [-0.23, 0.97, 0.51], [-0.49, 0.97, 0.51], [0, 0.2, -0.98], M.dial, 0, 0.85);
  {
    const swX = -0.36, swY = 0.96, swZ = 0.38, R = 0.155;
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) / 12) * Math.PI * 2;
      mb.addBox(swX + Math.cos(a) * R, swY + Math.sin(a) * R * 0.92, swZ + Math.sin(a) * R * 0.38, 0.017, 0.017, 0.017, M.rubber, 0, () => 0.65);
    }
    mb.addBox(swX, swY, swZ, 0.045, 0.045, 0.025, M.black, 0, () => 0.6);
    mb.addBox(swX, swY - 0.02, swZ + 0.07, 0.022, 0.022, 0.09, M.black, 0, () => 0.5);
  }
  for (const sx of [-0.36, 0.36]) {
    mb.addBox(sx, 0.52, -0.02, 0.23, 0.08, 0.24, M.interior_dark, 0, () => 0.48);
    mb.addBox(sx, 0.79, -0.22, 0.22, 0.23, 0.07, M.interior_dark, 0, () => 0.55);
    mb.addBox(sx, 1.09, -0.24, 0.10, 0.065, 0.045, M.interior_dark, 0, () => 0.68);
  }
  mb.addBox(0, 0.54, -0.82, 0.65, 0.10, 0.24, M.interior_dark, 0, () => 0.46);
  mb.addBox(0, 0.80, -1.08, 0.65, 0.24, 0.08, M.interior_dark, 0, () => 0.54);
  mb.addBox(0, 0.95, -1.32, 0.66, 0.02, 0.22, M.interior_dark, 0, () => 0.62);
  mb.addBox(0, 0.46, -1.88, 0.68, 0.03, 0.38, M.interior_dark, 0, () => 0.35);

  // ============================================================================
  // 6. GROUP 1: FRONT BUMPER + CHROME TRIM + BUMPER TURN SIGNALS + FRONT PLATE
  // ============================================================================
  {
    const zB = 2.345, yB = 0.485; // bumper outer tip at 2.345 + 0.065 = 2.41 < FL (2.44)
    mb.addBox(0, yB, zB, 0.86, 0.076, 0.065, M.black, 1, (x, y) => 0.56 + 0.28 * (y - 0.40));
    mb.addBox(0, yB + 0.022, zB + 0.062, 0.85, 0.011, 0.008, M.chrome, 1, () => 0.95); // chrome bumper strip
    mb.addBox(0, 0.355, zB - 0.03, 0.81, 0.042, 0.045, M.black, 1, () => 0.40);       // lower chin spoiler
    for (const sg of [-1, 1]) {
      mb.addBox(sg * 0.865, yB, 2.04, 0.042, 0.072, 0.25, M.black, 1, () => 0.58);
      mb.addBox(sg * 0.865 + sg * 0.039, yB + 0.022, 2.04, 0.006, 0.011, 0.24, M.chrome, 1, () => 0.92);
      // Classic 1985 Santana bumper-mounted amber front turn signals!
      mb.addBox(sg * 0.66, yB - 0.015, zB + 0.061, 0.115, 0.028, 0.009, M.lens_amber, 1, () => 0.90);
    }
    // Front 92-style yellow coach plate ("粤A·8895学")
    const pW = 0.225, pH = 0.056, pZ = zB + 0.070;
    mb.addQuad([pW, yB - pH - 0.01, pZ], [-pW, yB - pH - 0.01, pZ], [-pW, yB + pH - 0.01, pZ], [pW, yB + pH - 0.01, pZ], [0, 0, 1], M.plate, 1, 0.96, uvsRect(UV_PLATE));
  }

  // ============================================================================
  // 7. GROUP 2: REAR BUMPER + CHROME TRIM
  // ============================================================================
  {
    const zB = -2.345, yB = 0.495; // outer tip at -2.41 > -FL (-2.44)
    mb.addBox(0, yB, zB, 0.86, 0.076, 0.065, M.black, 2, (x, y) => 0.56 + 0.28 * (y - 0.40));
    mb.addBox(0, yB + 0.022, zB - 0.062, 0.85, 0.011, 0.008, M.chrome, 2, () => 0.95);
    mb.addBox(0, 0.375, zB + 0.03, 0.81, 0.032, 0.045, M.black, 2, () => 0.42);
    for (const sg of [-1, 1]) {
      mb.addBox(sg * 0.865, yB, -2.05, 0.042, 0.072, 0.24, M.black, 2, () => 0.58);
      mb.addBox(sg * 0.865 + sg * 0.039, yB + 0.022, -2.05, 0.006, 0.011, 0.23, M.chrome, 2, () => 0.92);
    }
  }

  // ============================================================================
  // 8. GROUPS 3 & 4: SIDE MIRRORS (Left=3, Right=4)
  // ============================================================================
  for (const [sg, grp] of [[-1, 3], [1, 4]]) {
    mb.addBox(sg * 0.85, 0.965, 0.72, 0.045, 0.018, 0.034, M.black, grp, () => 0.72);
    mb.addBox(sg * 0.95, 0.985, 0.70, 0.075, 0.050, 0.042, M.black, grp, () => 0.80);
    mb.addQuad([sg * 0.89, 0.945, 0.654], [sg * 1.01, 0.945, 0.654], [sg * 1.01, 1.025, 0.654], [sg * 0.89, 1.025, 0.654], [0, 0, -1], M.reflector, grp, 0.95);
  }

  // ============================================================================
  // 9. GROUP 5: SCULPTED WEDGE HOOD WITH "君安驾校 · 普桑教练车" LOGO
  // ============================================================================
  {
    const zs = [Z_COWL + 0.01, 1.35, 1.72, 2.02, Z_HOOD_F];
    const xs = [-0.765, -0.38, 0, 0.38, 0.765];
    const grid = zs.map((z) => xs.map((x) => {
      const u = x / 0.765;
      const crown = 0.015 * (1 - u * u);
      return { p: [x * planTaper(z), beltYAt(z) + 0.008 + crown, z], ao: 0.99 };
    }));
    mb.addGrid(grid, [0, 1, 0.1], M.paint, 5);
    // Hood underside & front lip edge
    mb.addQuad([0.75, beltYAt(Z_COWL) - 0.018, Z_COWL + 0.01], [-0.75, beltYAt(Z_COWL) - 0.018, Z_COWL + 0.01], [-0.73, beltYAt(Z_HOOD_F) - 0.018, Z_HOOD_F], [0.73, beltYAt(Z_HOOD_F) - 0.018, Z_HOOD_F], [0, -1, 0], M.under, 5, 0.40);
    mb.addQuad([-0.73, beltYAt(Z_HOOD_F) - 0.018, Z_HOOD_F], [0.73, beltYAt(Z_HOOD_F) - 0.018, Z_HOOD_F], [0.73, beltYAt(Z_HOOD_F) + 0.008, Z_HOOD_F], [-0.73, beltYAt(Z_HOOD_F) + 0.008, Z_HOOD_F], [0, 0, 1], M.paint, 5, 0.88);

    // "君安驾校" Hood Logo Decal Overlay (readable upright from front)
    const hz0 = 1.24, hz1 = 1.84, hx = 0.56;
    const hy0 = beltYAt(hz0) + 0.025, hy1 = beltYAt(hz1) + 0.025;
    mb.addAutoQuad([hx, hy1, hz1], [-hx, hy1, hz1], [-hx, hy0, hz0], [hx, hy0, hz0], [0, 1, 0.1], M.paint, 5, 0.99, uvsRect(UV_HOOD));
  }

  // ============================================================================
  // 10. GROUP 6: HIGH TRUNK LID + "上海大众 · 君安驾校 · SANTANA" REAR STRIP
  // ============================================================================
  {
    const zs = [Z_TAIL, -1.92, Z_C_PIL_BOT];
    const xs = [-0.735, -0.36, 0, 0.36, 0.735];
    const grid = zs.map((z) => xs.map((x) => {
      const u = x / 0.735;
      const crown = 0.012 * (1 - u * u);
      return { p: [x * planTaper(z), beltYAt(z) + crown, z], ao: 0.99 };
    }));
    mb.addGrid(grid, [0, 1, 0], M.paint, 6);
    mb.addQuad([0.72, beltYAt(Z_C_PIL_BOT) - 0.022, Z_C_PIL_BOT], [-0.72, beltYAt(Z_C_PIL_BOT) - 0.022, Z_C_PIL_BOT], [-0.70, beltYAt(Z_TAIL) - 0.022, Z_TAIL], [0.70, beltYAt(Z_TAIL) - 0.022, Z_TAIL], [0, -1, 0], M.under, 6, 0.40);

    // Upper vertical trunk lip (y = 0.910 .. 0.975) carrying "上海大众 · 君安驾校 · SANTANA"
    const yTailTop = beltYAt(Z_TAIL);
    mb.addQuad([-0.72, 0.908, Z_TAIL + 0.004], [0.72, 0.908, Z_TAIL + 0.004], [0.72, yTailTop, Z_TAIL + 0.004], [-0.72, yTailTop, Z_TAIL + 0.004], [0, 0, -1], M.paint, 6, 0.95);
    mb.addQuad([-0.46, 0.910, Z_TAIL - 0.003], [0.46, 0.910, Z_TAIL - 0.003], [0.46, yTailTop + 0.006, Z_TAIL - 0.003], [-0.46, yTailTop + 0.006, Z_TAIL - 0.003], [0, 0, -1], M.paint, 6, 0.97, uvsRect(UV_TRUNK));
  }

  // ============================================================================
  // 11. GROUPS 7 & 8: FRONT DOORS (Left=7, Right=8) + MAIN "君安驾校" LOGO
  // ============================================================================
  for (const [sg, grp] of [[-1, 7], [1, 8]]) {
    const zF = 0.92, zR = Z_B_PIL;
    const zs = [zR, 0.22, 0.57, zF];
    buildSculptedFlank(sg, zs, zs.map(() => Y_SILL), zs.map(beltYAt), grp);

    // Inner door trim card
    mb.addQuad([sg * 0.82, Y_SILL + 0.04, sg < 0 ? zF : zR], [sg * 0.82, Y_SILL + 0.04, sg < 0 ? zR : zF], [sg * 0.80, Y_BELT, sg < 0 ? zR : zF], [sg * 0.80, Y_BELT, sg < 0 ? zF : zR], [-sg, 0, 0], M.interior_dark, grp, 0.42);

    // Large "君安驾校" front door decal (flush with gentle upper door tumblehome, non-mirrored UVs)
    const xLow = sg * 0.908, xHigh = sg * 0.887;
    if (sg < 0) {
      mb.addQuad([xLow - 0.003, 0.60, 0.85], [xLow - 0.003, 0.60, -0.06], [xHigh - 0.003, 0.87, -0.06], [xHigh - 0.003, 0.87, 0.85], [-1, 0.08, 0], M.paint, grp, 0.97, uvsRect(UV_DOOR_FRONT));
    } else {
      mb.addQuad([xLow + 0.003, 0.60, -0.06], [xLow + 0.003, 0.60, 0.85], [xHigh + 0.003, 0.87, 0.85], [xHigh + 0.003, 0.87, -0.06], [1, 0.08, 0], M.paint, grp, 0.97, uvsRect(UV_DOOR_FRONT));
    }

    // Black + chrome rub strip, recessed pull handle, shutlines, chrome window beltline
    mb.addBox(sg * (X_BELLY + 0.004), Y_BELLY + 0.015, (zF + zR) * 0.5, 0.012, 0.032, 0.50, M.black, grp, () => 0.65);
    mb.addBox(sg * (X_BELLY + 0.010), Y_BELLY + 0.018, (zF + zR) * 0.5, 0.007, 0.010, 0.495, M.chrome, grp, () => 0.95);
    mb.addBox(sg * 0.888, 0.848, 0.01, 0.014, 0.016, 0.068, M.black, grp, () => 0.74);
    mb.addBox(sg * 0.89, 0.60, zF, 0.005, 0.31, 0.004, M.black, grp, () => 0.45);
    mb.addBox(sg * 0.89, 0.60, zR, 0.005, 0.31, 0.004, M.black, grp, () => 0.45);
    mb.addBox(sg * (X_BELT + 0.002), Y_BELT + 0.012, (zF + zR) * 0.5, 0.008, 0.010, 0.50, M.chrome, grp, () => 0.95);

    // Front door glass in verre[grp]
    const pN = norm3(sg * 0.92, 0.39, 0);
    const gf00 = [sg * (X_BELT - 0.015), beltYAt(zR + 0.04) + 0.01, zR + 0.04];
    const gf10 = [sg * (X_BELT - 0.015), beltYAt(zF - 0.04) + 0.01, zF - 0.04];
    const gf11 = [sg * (X_ROOF + 0.018), Y_ROOF - 0.038, Z_WS_TOP - 0.02];
    const gf01 = [sg * (X_ROOF + 0.018), Y_ROOF - 0.038, zR + 0.04];
    if (sg < 0) mb.addAutoQuad(gf00, gf10, gf11, gf01, pN, M.glass, grp, 0.92);
    else mb.addAutoQuad(gf10, gf00, gf01, gf11, pN, M.glass, grp, 0.92);
  }

  // ============================================================================
  // 12. FOUR SMOOTH LOFTED WHEELS (Synced to RW=0.335 & WHEELS[] pivots)
  // ============================================================================
  const R_OUT = RW, R_RIM = 0.205, R_CAP = 0.078, W_HALF = 0.102;
  const W_SEGS = 24;

  for (let wi = 0; wi < 4; wi++) {
    const sg = wi % 2 === 0 ? -1 : 1;
    // Smooth lathe tire tread + rounded shoulders via addGrid
    const tireProf = [
      [sg * -0.088, R_RIM],
      [sg * -0.098, R_OUT - 0.032],
      [sg * -0.092, R_OUT - 0.004],
      [sg * 0.0, R_OUT],
      [sg * 0.092, R_OUT - 0.004],
      [sg * 0.098, R_OUT - 0.032],
      [sg * 0.088, R_RIM],
    ];
    const tGrid = tireProf.map(([px, pr]) => {
      const row = [];
      for (let i = 0; i < W_SEGS; i++) {
        const a = (i / W_SEGS) * Math.PI * 2;
        row.push({ p: [px, Math.sin(a) * pr, Math.cos(a) * pr], ao: Math.abs(px) > 0.09 ? 0.80 : 0.72 });
      }
      return row;
    });
    mb.addGrid(tGrid, (p) => norm3(p[0] * 0.3, p[1], p[2]), M.rubber, 0, wi, true);

    // Chrome Santana beauty trim ring + deep steel rim dish + hubcap + inner brake drum
    const xOut = sg * W_HALF, xDish = sg * (W_HALF - 0.032), xIn = -sg * (W_HALF - 0.045);
    for (let i = 0; i < W_SEGS; i++) {
      const a0 = (i / W_SEGS) * Math.PI * 2, a1 = ((i + 1) / W_SEGS) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const nOut = [sg, 0, 0], nIn = [-sg, 0, 0];

      // Outer chrome beauty rim lip
      if (sg < 0) mb.addAutoQuad([xDish, s0 * R_RIM * 0.86, c0 * R_RIM * 0.86], [xDish, s1 * R_RIM * 0.86, c1 * R_RIM * 0.86], [xOut * 0.90, s1 * R_RIM, c1 * R_RIM], [xOut * 0.90, s0 * R_RIM, c0 * R_RIM], nOut, M.chrome, 0, 0.92, null, wi);
      else mb.addAutoQuad([xOut * 0.90, s0 * R_RIM, c0 * R_RIM], [xOut * 0.90, s1 * R_RIM, c1 * R_RIM], [xDish, s1 * R_RIM * 0.86, c1 * R_RIM * 0.86], [xDish, s0 * R_RIM * 0.86, c0 * R_RIM * 0.86], nOut, M.chrome, 0, 0.92, null, wi);

      // Ventilated steel rim slots (8 cooling cutouts around 24 segments)
      const rimMat = i % 3 === 1 ? M.black : M.wheel_metal;
      const rimAo = rimMat === M.black ? 0.34 : 0.88;
      if (sg < 0) {
        mb.addAutoQuad([xDish, s0 * R_CAP, c0 * R_CAP], [xDish, s1 * R_CAP, c1 * R_CAP], [xDish, s1 * R_RIM * 0.86, c1 * R_RIM * 0.86], [xDish, s0 * R_RIM * 0.86, c0 * R_RIM * 0.86], nOut, rimMat, 0, rimAo, null, wi);
        mb.addTri([sg * (W_HALF - 0.010), 0, 0], [xDish, s0 * R_CAP, c0 * R_CAP], [xDish, s1 * R_CAP, c1 * R_CAP], nOut, nOut, nOut, M.chrome, 0, 0.92, 0.78, 0.78, UV_BLANK, UV_BLANK, UV_BLANK, wi);
        mb.addTri([xIn, 0, 0], [xIn, s1 * R_RIM * 0.82, c1 * R_RIM * 0.82], [xIn, s0 * R_RIM * 0.82, c0 * R_RIM * 0.82], nIn, nIn, nIn, M.brake, 0, 0.42, 0.42, 0.42, UV_BLANK, UV_BLANK, UV_BLANK, wi);
      } else {
        mb.addAutoQuad([xDish, s0 * R_RIM * 0.86, c0 * R_RIM * 0.86], [xDish, s1 * R_RIM * 0.86, c1 * R_RIM * 0.86], [xDish, s1 * R_CAP, c1 * R_CAP], [xDish, s0 * R_CAP, c0 * R_CAP], nOut, rimMat, 0, rimAo, null, wi);
        mb.addTri([sg * (W_HALF - 0.010), 0, 0], [xDish, s1 * R_CAP, c1 * R_CAP], [xDish, s0 * R_CAP, c0 * R_CAP], nOut, nOut, nOut, M.chrome, 0, 0.92, 0.78, 0.78, UV_BLANK, UV_BLANK, UV_BLANK, wi);
        mb.addTri([xIn, 0, 0], [xIn, s0 * R_RIM * 0.82, c0 * R_RIM * 0.82], [xIn, s1 * R_RIM * 0.82, c1 * R_RIM * 0.82], nIn, nIn, nIn, M.brake, 0, 0.42, 0.42, 0.42, UV_BLANK, UV_BLANK, UV_BLANK, wi);
      }
    }
  }

  return {
    verts: new Float32Array(mb.verts),
    opaque: mb.opaque,
    verre: mb.verre,
    wheels: mb.wheels,
    decalCanvas: roofSign ? createDecalAtlas(decal || {
      brandLeft: '上海大众',
      brandRight: 'SANTANA',
      hoodSub: '普桑 · 教练车',
      coachNum: '095',
    }) : null,
  };
}
