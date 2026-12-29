// Offline optimizer & converter: reads the high-poly reference Santana GLB
// ("Volkswagen Satana.glb", ~30.2MB / 1.09M tris) and produces an optimized,
// crash-part-split, physics-synchronized GLB ("car/santana.glb", ~2-3MB)
// with "君安驾校" surface-fitted UV decal patches, roof lightbox, and yellow plates.

// Offline dependency only: npm install --prefix tools --no-save --package-lock=false meshoptimizer@1.1.1
// node tools/optimize_santana.mjs <reference.glb> [output.glb]
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import fs from 'node:fs';
import path from 'node:path';
import { WHEELS, RW } from '../src/crash_phys.js';
import { COACH_DOOR } from '../src/coach_kits.js';
import {
  UV_BLANK,
  UV_DOOR_FRONT,
  UV_DOOR_REAR,
  UV_HOOD,
  UV_TRUNK,
  UV_ROOF_SIGN,
  UV_PLATE,
} from '../src/jetta95.js';

const SRC_GLB = process.argv[2] || 'C:\\Users\\Administrator\\Downloads\\volkswagen-satana\\source\\Volkswagen Satana.glb';
const OUT_GLB = process.argv[3] || path.resolve('car/santana.glb');

const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const COMP_TYPE = {
  5126: Float32Array,
  5125: Uint32Array,
  5123: Uint16Array,
  5121: Uint8Array,
  5122: Int16Array,
  5120: Int8Array,
};

function readGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const dv = new DataView(ab);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('Invalid GLB header');
  const jl = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 20, jl)));
  const bin0 = 20 + jl + 8;

  const acc = (idx) => {
    const a = json.accessors[idx];
    const bv = json.bufferViews[a.bufferView];
    const nc = NCOMP[a.type];
    const T = COMP_TYPE[a.componentType];
    const off = bin0 + (bv.byteOffset || 0) + (a.byteOffset || 0);
    const stride = bv.byteStride || T.BYTES_PER_ELEMENT * nc;
    if (!a.normalized && stride === T.BYTES_PER_ELEMENT * nc && off % T.BYTES_PER_ELEMENT === 0) {
      return { data: new T(ab, off, a.count * nc), nc, count: a.count };
    }
    const out = new Float32Array(a.count * nc);
    for (let k = 0; k < a.count; k++) {
      for (let c = 0; c < nc; c++) {
        out[k * nc + c] = new T(ab, off + k * stride + c * T.BYTES_PER_ELEMENT, 1)[0];
      }
    }
    return { data: out, nc, count: a.count };
  };
  return { json, acc };
}

// Reference wheel centers in Santana GLB (cm, Blender convention +X=left, +Y=up, +Z=front)
const CX0 = 71.307;
const CY0 = 29.301;
const CZF0 = 136.736;
const CZR0 = -124.117;
const W0_WIDTH = 19.607;

// Physics-synced body coordinate transform (cm -> Blender meters)
const txBody = (x) => x * 0.01 * 1.065;
const tyBody = (y) => (y <= 68 ? y * 0.01 * 1.10 : 68 * 0.01 * 1.10 + (y - 68) * 0.01 * 0.96);
const tzBody = (z) => {
  if (z > CZF0) return WHEELS[0][1] + (z - CZF0) * 0.01 * 1.07;
  if (z < CZR0) return WHEELS[2][1] + (z - CZR0) * 0.01 * 0.96;
  return WHEELS[2][1] + ((z - CZR0) / (CZF0 - CZR0)) * (WHEELS[0][1] - WHEELS[2][1]);
};

// Wheel translations in Blender space (+X = left, so FL has +0.83, FR has -0.83)
const WHEEL_DEFS = [
  { name: 'wheel_FL', piv: [-WHEELS[0][0], RW, WHEELS[0][1]], srcCenter: [CX0, CY0, CZF0] },
  { name: 'wheel_FR', piv: [-WHEELS[1][0], RW, WHEELS[1][1]], srcCenter: [-CX0, CY0, CZF0] },
  { name: 'wheel_RL', piv: [-WHEELS[2][0], RW, WHEELS[2][1]], srcCenter: [CX0, CY0, CZR0] },
  { name: 'wheel_RR', piv: [-WHEELS[3][0], RW, WHEELS[3][1]], srcCenter: [-CX0, CY0, CZR0] },
];

// Triangle budgets for the original materials, before the split into crash parts.
// Lock actual open boundaries (including the glass seals) and keep the source
// normals on hard edges. A bumper and its wing must never average their copies
// of a shared vertex independently.
const SURFACE_TRIANGLES = {
  carpaint: 26000, black: 32800, chrome: 8200, windowglass: 2850,
  redglass: 2700, clearglass: 3250, orangeglass: 1350,
  mirror: 640, interior: 4400, LicPlate_black: 1450,
};

function transformSurface(P, N) {
  const pos = new Float32Array(P.length), nrm = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i+1], z = P[i+2];
    pos[i] = txBody(x);
    pos[i+1] = tyBody(y);
    pos[i+2] = tzBody(z);
    // Inverse transpose of the piecewise centimetre-to-body transform.
    const sy = y <= 68 ? 0.011 : 0.0096;
    const sz = z > CZF0 ? 0.0107 : z < CZR0 ? 0.0096 :
      (WHEELS[0][1] - WHEELS[2][1]) / (CZF0 - CZR0);
    nrm.set(norm3(N[i] / 0.01065, N[i+1] / sy, N[i+2] / sz), i);
  }
  return { pos, nrm };
}

// The same original border is locked on both sides of each crash cut.
// Only collapse interior edges. No reclassification of long, simplified
// triangles that could attach a strip of the windscreen to a mirror.
function simplifyPanel(part, surface, indices, rawMat, sourceCount, mat) {
  const budget = SURFACE_TRIANGLES[rawMat] ?? sourceCount / 3;
  const target = Math.min(indices.length, Math.max(96, Math.round(budget * indices.length / sourceCount)) * 3);
  const {pos, nrm} = surface;
  const weight = mat === 'paint' || mat === 'glass' ? .012 : .005;
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(indices), pos, 3, nrm, 3, [weight, weight, weight], null,
    target, .003, ['ErrorAbsolute', 'LockBorder', 'Sparse']);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]*3, b = idx[i+1]*3, c = idx[i+2]*3;
    const x = pos[b]-pos[a], y = pos[b+1]-pos[a+1], z = pos[b+2]-pos[a+2];
    const u = pos[c]-pos[a], v = pos[c+1]-pos[a+1], w = pos[c+2]-pos[a+2];
    if (Math.hypot(y*w-z*v, z*u-x*w, x*v-y*u) < 1e-12) continue;
    appendSurface(part, mat, surface, [a,b,c]);
  }
}

// Only copy the vertices a part actually uses. Border copies keep identical
// positions and normals, even when the two parts have different local indices.
function appendSurface(bucket, mat, surface, corners) {
  let part = bucket.get(mat);
  if (!part) {
    part = { mat, pos: [], nrm: [], col: [], idx: [], remap: new Map() };
    bucket.set(mat, part);
  }
  if (part.source !== surface) {
    part.source = surface;
    part.remap.clear();
  }
  for (const i of corners) {
    let k = part.remap.get(i);
    if (k === undefined) {
      k = part.col.length;
      part.remap.set(i, k);
      const p = surface.pos, n = surface.nrm;
      const x = p[i], y = p[i+1], z = p[i+2];
      part.pos.push(x, y, z);
      part.nrm.push(n[i], n[i+1], n[i+2]);
      const up = .82 + .18 * Math.max(0, n[i+1]);
      const recess = mat === 'black' && Math.abs(x) < .50 && z > 2.20 ? .55 : 1;
      const ao = mat === 'interior_dark'
        ? .35 + .35 * Math.max(0, Math.min(1, (y - .35) / .85))
        : Math.min(1, .45 + .65 * Math.max(0, y - .24)) * up * recess;
      part.col.push(ao);
    }
    part.idx.push(k);
  }
}

// Only the original wheels still use spatial clustering.
const CELL_SIZE = { rubber: .048, wheel_metal: .036, brake: .045 };

function norm3(x, y, z) {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

// Normal-bucketed spatial vertex clustering for a set of triangles (positions already in target meters)
function decimateWheel(triList, matName) {
  const cell = CELL_SIZE[matName] || 0.022;
  const invC = 1 / cell;
  const clusterMap = new Map();
  const clusters = []; // { sx, sy, sz, nx, ny, nz, count, aoSum }

  const getCluster = (x, y, z, nx, ny, nz) => {
    const ix = Math.floor(x * invC);
    const iy = Math.floor(y * invC);
    const iz = Math.floor(z * invC);
    const nbx = Math.round(nx * 1.4);
    const nby = Math.round(ny * 1.4);
    const nbz = Math.round(nz * 1.4);
    const key = `${ix},${iy},${iz},${nbx},${nby},${nbz}`;
    let cid = clusterMap.get(key);
    if (cid === undefined) {
      cid = clusters.length;
      clusterMap.set(key, cid);
      clusters.push({ sx: x, sy: y, sz: z, nx: 0, ny: 0, nz: 0, snx: nx, sny: ny, snz: nz, count: 1 });
    } else {
      const c = clusters[cid];
      c.sx += x; c.sy += y; c.sz += z; c.snx += nx; c.sny += ny; c.snz += nz; c.count++;
    }
    return cid;
  };

  const rawTris = [];
  for (const t of triList) {
    const i0 = getCluster(t.p0[0], t.p0[1], t.p0[2], t.n0[0], t.n0[1], t.n0[2]);
    const i1 = getCluster(t.p1[0], t.p1[1], t.p1[2], t.n1[0], t.n1[1], t.n1[2]);
    const i2 = getCluster(t.p2[0], t.p2[1], t.p2[2], t.n2[0], t.n2[1], t.n2[2]);
    if (i0 === i1 || i1 === i2 || i0 === i2) continue;
    rawTris.push([i0, i1, i2]);
  }

  if (!rawTris.length) return null;

  // Average cluster positions
  const nC = clusters.length;
  const pos = new Float32Array(nC * 3);
  for (let i = 0; i < nC; i++) {
    const c = clusters[i];
    pos[i * 3] = c.sx / c.count;
    pos[i * 3 + 1] = c.sy / c.count;
    pos[i * 3 + 2] = c.sz / c.count;
  }

  // Deduplicate triangles & filter tiny degenerate ones, accumulate area-weighted normals
  const triSet = new Set();
  const idx = [];
  for (const [a, b, c] of rawTris) {
    const e1x = pos[b * 3] - pos[a * 3], e1y = pos[b * 3 + 1] - pos[a * 3 + 1], e1z = pos[b * 3 + 2] - pos[a * 3 + 2];
    const e2x = pos[c * 3] - pos[a * 3], e2y = pos[c * 3 + 1] - pos[a * 3 + 1], e2z = pos[c * 3 + 2] - pos[a * 3 + 2];
    const fx = e1y * e2z - e1z * e2y;
    const fy = e1z * e2x - e1x * e2z;
    const fz = e1x * e2y - e1y * e2x;
    const area2 = Math.hypot(fx, fy, fz);
    if (area2 < 1e-7) continue;

    // Canonical order check for duplicate triangle suppression
    const m0 = Math.min(a, b, c);
    const triKey = a === m0 ? `${a},${b},${c}` : b === m0 ? `${b},${c},${a}` : `${c},${a},${b}`;
    if (triSet.has(triKey)) continue;
    triSet.add(triKey);

    idx.push(a, b, c);
    clusters[a].nx += fx; clusters[a].ny += fy; clusters[a].nz += fz;
    clusters[b].nx += fx; clusters[b].ny += fy; clusters[b].nz += fz;
    clusters[c].nx += fx; clusters[c].ny += fy; clusters[c].nz += fz;
  }

  if (!idx.length) return null;

  // Compact used vertices only
  const remap = new Int32Array(nC).fill(-1);
  const usedIdx = new Uint32Array(idx.length);
  let nv = 0;
  for (let i = 0; i < idx.length; i++) {
    const old = idx[i];
    let nId = remap[old];
    if (nId < 0) { nId = nv++; remap[old] = nId; }
    usedIdx[i] = nId;
  }

  const outPos = new Float32Array(nv * 3);
  const outNrm = new Float32Array(nv * 3);
  const outCol = new Float32Array(nv);

  for (let i = 0; i < nC; i++) {
    const ni = remap[i];
    if (ni < 0) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    outPos[ni * 3] = x;
    outPos[ni * 3 + 1] = y;
    outPos[ni * 3 + 2] = z;

    const c = clusters[i];
    const nLen = Math.hypot(c.nx, c.ny, c.nz);
    const [nx, ny, nz] = nLen > 1e-6
      ? [c.nx / nLen, c.ny / nLen, c.nz / nLen]
      : (Math.hypot(c.snx, c.sny, c.snz) > 1e-6 ? norm3(c.snx, c.sny, c.snz) : [0, 1, 0]);
    outNrm[ni * 3] = nx;
    outNrm[ni * 3 + 1] = ny;
    outNrm[ni * 3 + 2] = nz;

    // Baked vertex AO matching coupe.glb / CarMesh look
    const r = Math.hypot(y, z);
    const ao = matName === 'brake' ? 0.42 : matName === 'rubber' ? 0.65 + 0.25 * (r / RW) : 0.72 + 0.24 * Math.max(0, ny * 0.4 + 0.6);
    outCol[ni] = ao;
  }

  return { mat: matName, pos: outPos, nrm: outNrm, col: outCol, idx: usedIdx };
}

// Helper to append procedural decal/plate/lightbox quads directly into a node's primitive list
function makeQuadMeshCollector(nodeName) {
  const byMat = new Map();
  const getBuf = (mat) => {
    let b = byMat.get(mat);
    if (!b) { b = { pos: [], nrm: [], col: [], uv: [], idx: [], ids: new Map() }; byMat.set(mat, b); }
    return b;
  };
  const vertex = (b, p, n, ao, uv) => {
    // Share decal corners but keep normal and texture seams separated.
    const key = [...p, ...n, ao, ...uv].map(Math.fround).join(',');
    let index = b.ids.get(key);
    if (index === undefined) {
      index = b.col.length;
      b.ids.set(key, index);
      b.pos.push(...p);
      b.nrm.push(...norm3(...n));
      b.col.push(ao);
      b.uv.push(...uv);
    }
    return index;
  };
  const addTri = (mat, p0, p1, p2, n0, n1, n2, ao0, ao1, ao2, uv0, uv1, uv2) => {
    const b = getBuf(mat);
    const i0 = vertex(b, p0, n0, ao0, uv0);
    const i1 = vertex(b, p1, n1, ao1, uv1);
    const i2 = vertex(b, p2, n2, ao2, uv2);
    // Verify CCW against normal in Blender space
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const rn = [n0[0] + n1[0] + n2[0], n0[1] + n1[1] + n2[1], n0[2] + n1[2] + n2[2]];
    if (fn[0] * rn[0] + fn[1] * rn[1] + fn[2] * rn[2] >= 0) b.idx.push(i0, i1, i2);
    else b.idx.push(i0, i2, i1);
  };
  const addQuad = (mat, p00, p10, p11, p01, n, ao = 0.97, uvs = null) => {
    const u0 = uvs ? uvs[0] : UV_BLANK;
    const u1 = uvs ? uvs[1] : UV_BLANK;
    const u2 = uvs ? uvs[2] : UV_BLANK;
    const u3 = uvs ? uvs[3] : UV_BLANK;
    addTri(mat, p00, p10, p11, n, n, n, ao, ao, ao, u0, u1, u2);
    addTri(mat, p00, p11, p01, n, n, n, ao, ao, ao, u0, u2, u3);
  };
  const addBox = (mat, cx, cy, cz, hx, hy, hz, ao = 0.75) => {
    const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
    addQuad(mat, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], ao);
    addQuad(mat, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], ao);
    addQuad(mat, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], ao);
    addQuad(mat, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], ao * 0.7);
    addQuad(mat, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], ao);
    addQuad(mat, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], ao);
  };
  const toPrims = () => [...byMat.entries()].map(([mat, b]) => ({
    mat,
    pos: new Float32Array(b.pos),
    nrm: new Float32Array(b.nrm),
    col: new Float32Array(b.col),
    uv: new Float32Array(b.uv),
    idx: new Uint32Array(b.idx),
  }));
  return { nodeName, addTri, addQuad, addBox, toPrims };
}

// Clip the graphics to the actual painted triangles. The projected UV only
// depends on the panel coordinates, never on how dense the vertices are.
// A small offset avoids depth fighting without faceting the curved door skin.
function projectGraphic(host, uvRect, axis, sign, minDepth, u0, u1, v0, v1) {
  const { prims, col } = nodeCollectors[host];
  const paint = prims.find(p => p.mat === 'paint');
  const { pos, nrm, idx } = paint;
  const u = axis === 0 ? 2 : 0, v = axis === 0 ? 1 : 2;
  const [s0,t0,s1,t1] = uvRect;

  function clip(poly, k, edge, direction) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const da = direction * (a[k] - edge), db = direction * (b[k] - edge);
      if (da >= 0) out.push(a);
      if (da * db < 0) {
        const t = da / (da - db);
        out.push(a.map((x,j) => x + t * (b[j] - x)));
      }
    }
    return out;
  }
  for (let i = 0; i < idx.length; i += 3) {
    const a = 3*idx[i], b = 3*idx[i+1], c = 3*idx[i+2];
    if (sign * (pos[a+axis] + pos[b+axis] + pos[c+axis]) < 3*minDepth ||
        sign * (nrm[a+axis] + nrm[b+axis] + nrm[c+axis]) < 1.5) continue;
    let poly = [a,b,c].map(j => [
      (pos[j+u] - u0) / (u1-u0), (pos[j+v] - v0) / (v1-v0),
      pos[j+axis] + sign*.0016, nrm[j], nrm[j+1], nrm[j+2], paint.col[j/3],
    ]);
    for (let k = 0; k < 2 && poly.length; k++) {
      poly = clip(clip(poly, k, 0, 1), k, 1, -1);
    }
    if (poly.length < 3) continue;
    const vertices = poly.map(([x,y,d,nx,ny,nz,ao]) => {
      const p = [];
      p[u] = u0 + x*(u1-u0);
      p[v] = v0 + y*(v1-v0);
      p[axis] = d;
      return { p, n: norm3(nx,ny,nz), ao, uv: [s0 + x*(s1-s0), t1 + y*(t0-t1)] };
    });
    for (let j = 2; j < vertices.length; j++) {
      const [p,q,r] = [vertices[0], vertices[j-1], vertices[j]];
      if (Math.abs((q.p[u]-p.p[u])*(r.p[v]-p.p[v]) - (q.p[v]-p.p[v])*(r.p[u]-p.p[u])) < 1e-9) continue;
      col.addTri('paint', p.p,q.p,r.p, p.n,q.n,r.n, p.ao,q.ao,r.ao, p.uv,q.uv,r.uv);
    }
  }
}

// Writes a GLB 2.0 binary file from node specs [{ name, translation?, prims }]
function writeGlb(outPath, nodes) {
  const matList = [];
  const matMap = new Map();
  const getMatIdx = (name) => {
    let i = matMap.get(name);
    if (i === undefined) { i = matList.length; matMap.set(name, i); matList.push({ name }); }
    return i;
  };

  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const glbNodes = [];
  const chunks = [];
  let byteOffset = 0;

  const pushBuf = (typedArr, target) => {
    const raw = new Uint8Array(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
    const pad = (4 - (raw.byteLength % 4)) % 4;
    const bvIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: raw.byteLength, ...(target ? { target } : {}) });
    chunks.push(raw);
    if (pad) chunks.push(new Uint8Array(pad));
    byteOffset += raw.byteLength + pad;
    return bvIdx;
  };

  for (const node of nodes) {
    const prims = [];
    for (const pr of node.prims) {
      if (!pr.idx.length) continue;
      const nv = pr.pos.length / 3;
      let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9;
      for (let i = 0; i < pr.pos.length; i += 3) {
        const x = pr.pos[i], y = pr.pos[i + 1], z = pr.pos[i + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }

      const bvPos = pushBuf(pr.pos, 34962);
      const accPos = accessors.length;
      accessors.push({ bufferView: bvPos, componentType: 5126, count: nv, type: 'VEC3', min: [minX, minY, minZ], max: [maxX, maxY, maxZ] });

      const bvNrm = pushBuf(pr.nrm, 34962);
      const accNrm = accessors.length;
      accessors.push({ bufferView: bvNrm, componentType: 5126, count: nv, type: 'VEC3' });

      // Four-byte alignment for vertex colours. Undecorated surfaces use
      // CarMesh's UV_BLANK default instead of storing an identical UV per vertex.
      const colU8 = new Uint8Array(nv * 4);
      for (let i = 0; i < nv; i++) {
        const v = Math.max(0, Math.min(255, Math.round(pr.col[i] * 255)));
        colU8[i * 4] = colU8[i * 4 + 1] = colU8[i * 4 + 2] = v;
        colU8[i * 4 + 3] = 255;
      }
      const bvCol = pushBuf(colU8, 34962);
      const accCol = accessors.length;
      accessors.push({ bufferView: bvCol, componentType: 5121, normalized: true, count: nv, type: 'VEC4' });
      const attributes = { POSITION: accPos, NORMAL: accNrm, COLOR_0: accCol };
      if (pr.uv) {
        attributes.TEXCOORD_0 = accessors.length;
        accessors.push({ bufferView: pushBuf(pr.uv, 34962), componentType: 5126, count: nv, type: 'VEC2' });
      }

      // Use Uint16 indices when nv < 65536 (cuts index buffer size in half!)
      const useU16 = nv < 65535;
      const idxArr = useU16 ? Uint16Array.from(pr.idx) : pr.idx;
      const bvIdx = pushBuf(idxArr, 34963);
      const accIdx = accessors.length;
      accessors.push({ bufferView: bvIdx, componentType: useU16 ? 5123 : 5125, count: idxArr.length, type: 'SCALAR' });

      prims.push({
        attributes,
        indices: accIdx,
        material: getMatIdx(pr.mat),
      });
    }
    if (!prims.length) continue;
    const meshIdx = meshes.length;
    meshes.push({ name: node.name, primitives: prims });
    glbNodes.push({
      name: node.name,
      mesh: meshIdx,
      ...(node.translation ? { translation: node.translation } : {}),
    });
  }

  const gltf = {
    asset: { version: '2.0', generator: 'LowSun optimize_santana.mjs' },
    scene: 0,
    scenes: [{ nodes: glbNodes.map((_, i) => i) }],
    nodes: glbNodes,
    meshes,
    materials: matList,
    bufferViews,
    accessors,
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  const jsonChunkLen = jsonBytes.byteLength + jsonPad;
  const binChunkLen = byteOffset;
  const totalLen = 12 + 8 + jsonChunkLen + 8 + binChunkLen;

  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // glTF
  dv.setUint32(4, 2, true);          // version 2
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jsonChunkLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // JSON
  out.set(jsonBytes, 20);
  for (let i = 0; i < jsonPad; i++) out[20 + jsonBytes.byteLength + i] = 0x20;
  const binHeaderOff = 20 + jsonChunkLen;
  dv.setUint32(binHeaderOff, binChunkLen, true);
  dv.setUint32(binHeaderOff + 4, 0x004e4942, true); // BIN
  let off = binHeaderOff + 8;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, out);
  return totalLen;
}

// ============================================================================
// MAIN PIPELINE
// ============================================================================
await MeshoptSimplifier.ready;
const tStart = performance.now();
const { json, acc } = readGlb(SRC_GLB);
const srcMesh = json.meshes[json.nodes[0].mesh];

// Group buckets: body groups by node name, plus 4 wheels
const BODY_GROUPS = ['body_shell', 'front_bumper', 'rear_bumper', 'ext_mirror_L', 'ext_mirror_R', 'hood', 'trunk', 'door_L', 'door_R'];
const partBuckets = Object.fromEntries(BODY_GROUPS.map((g) => [g, new Map()]));
const wheelBuckets = WHEEL_DEFS.map(() => new Map());

const addTriToBucket = (bucketMap, mat, tri) => {
  let list = bucketMap.get(mat);
  if (!list) { list = []; bucketMap.set(mat, list); }
  list.push(tri);
};

// Also record plate bounds in transformed meters for exact replacement
const plateBoxes = { front: [1e9, -1e9, 1e9, -1e9, 1e9, -1e9], rear: [1e9, -1e9, 1e9, -1e9, 1e9, -1e9] };

for (const pr of srcMesh.primitives) {
  const rawMat = json.materials[pr.material].name.replace(/\.\d+$/, '');
  if (rawMat === 'LicPlate_white' || rawMat === 'LicPlate_blue' || rawMat === 'LicPlate_yellow') continue;

  const P = acc(pr.attributes.POSITION).data;
  const N = acc(pr.attributes.NORMAL).data;
  const I = acc(pr.indices).data;
  const isWheelMat = rawMat === 'tire' || rawMat === 'rim' || rawMat === 'brakedisk';

  if (isWheelMat) {
    const targetMat = rawMat === 'tire' ? 'rubber' : rawMat === 'rim' ? 'wheel_metal' : 'brake';
    const scaleX = 0.21 / W0_WIDTH;
    const scaleR = RW / CY0;
    for (let k = 0; k < I.length; k += 3) {
      const i0 = I[k] * 3, i1 = I[k + 1] * 3, i2 = I[k + 2] * 3;
      const cx = (P[i0] + P[i1] + P[i2]) / 3;
      const cz = (P[i0 + 2] + P[i1 + 2] + P[i2 + 2]) / 3;
      const wi = (cz > 0 ? 0 : 2) + (cx > 0 ? 0 : 1); // FL(x>0,z>0), FR(x<0,z>0), RL(x>0,z<0), RR(x<0,z<0)
      const [sx0, sy0, sz0] = WHEEL_DEFS[wi].srcCenter;
      const xform = (i) => [
        (P[i] - sx0) * scaleX,
        (P[i + 1] - sy0) * scaleR,
        (P[i + 2] - sz0) * scaleR,
      ];
      const nrmX = (i) => norm3(N[i] * scaleX, N[i + 1] * scaleR, N[i + 2] * scaleR);
      addTriToBucket(wheelBuckets[wi], targetMat, {
        p0: xform(i0), p1: xform(i1), p2: xform(i2),
        n0: nrmX(i0), n1: nrmX(i1), n2: nrmX(i2),
      });
    }
    continue;
  }

  const surface = transformSurface(P, N);
  const panels = new Map();
  const { pos: p, nrm: n } = surface;
  for (let k = 0; k < I.length; k += 3) {
    const i0 = I[k] * 3, i1 = I[k + 1] * 3, i2 = I[k + 2] * 3;
    const p0 = p.subarray(i0, i0+3), p1 = p.subarray(i1, i1+3), p2 = p.subarray(i2, i2+3);
    const cx = (p0[0] + p1[0] + p2[0]) / 3;
    const cy = (p0[1] + p1[1] + p2[1]) / 3;
    const cz = (p0[2] + p1[2] + p2[2]) / 3;

    let mat;
    if (rawMat === 'carpaint') mat = 'paint';
    else if (rawMat === 'windowglass') mat = 'glass';
    else if (rawMat === 'black' || rawMat === 'LicPlate_black') mat = 'black';
    else if (rawMat === 'chrome') mat = 'chrome';
    else if (rawMat === 'redglass') mat = cz > 0 ? 'lens_amber' : 'lens_red';
    else if (rawMat === 'clearglass') mat = 'lens_clear';
    else if (rawMat === 'orangeglass') mat = 'lens_amber';
    else if (rawMat === 'mirror') mat = 'reflector';
    else if (rawMat === 'interior') mat = 'interior_dark';
    else mat = 'black';

    if (rawMat === 'LicPlate_black') {
      const pb = cz > 0 ? plateBoxes.front : plateBoxes.rear;
      for (const p of [p0, p1, p2]) {
        pb[0] = Math.min(pb[0], p[0]); pb[1] = Math.max(pb[1], p[0]);
        pb[2] = Math.min(pb[2], p[1]); pb[3] = Math.max(pb[3], p[1]);
        pb[4] = Math.min(pb[4], p[2]); pb[5] = Math.max(pb[5], p[2]);
      }
    }

    const ny = (n[i0 + 1] + n[i1 + 1] + n[i2 + 1]) / 3;

    // Classify triangle into one of the 9 crash-part groups
    let grp = 'body_shell';
    if (mat === 'glass') {
      // Both skins of a front window belong to its door all the way to
      // the roof. Slicing at X=.73 leaves a saw-tooth transparency seam.
      const nx = (n[i0] + n[i1] + n[i2]) / 3;
      if (cz > -.30 && Math.abs(nx) > .7) grp = cx > 0 ? 'door_L' : 'door_R';
    } else if (Math.abs(cx) > 0.88 && cy > 0.90 && cz > 0.52 && cz < 0.98) {
      grp = cx > 0 ? 'ext_mirror_L' : 'ext_mirror_R';
    } else if ((cz > 2.20 && cy < 0.66) || (Math.abs(cx) > 0.82 && cz > 1.85 && cy > 0.36 && cy < 0.65 && mat !== 'paint')) {
      grp = 'front_bumper';
    } else if ((cz < -2.20 && cy < 0.68) || (Math.abs(cx) > 0.82 && cz < -1.85 && cy > 0.36 && cy < 0.67 && mat !== 'paint')) {
      grp = 'rear_bumper';
    } else if (mat === 'paint' && ny > 0.45 && Math.abs(cx) < 0.81 && cy > 0.82 && cz > 1.04 && cz < 2.26) {
      grp = 'hood';
    } else if (mat === 'paint' && ny > 0.45 && Math.abs(cx) < 0.78 && cy > 0.94 && cz < -1.62 && cz > -2.33) {
      grp = 'trunk';
    } else if (Math.abs(cx) > 0.73 && cy > .375 - .012*cz && cy < 1.42 &&
               cz > COACH_DOOR.seam && cz < COACH_DOOR.front && mat !== 'interior_dark') {
      // Leave the fixed black rocker below the painted door skin on the body.
      grp = cx > 0 ? 'door_L' : 'door_R';
    }

    const key = grp + '/' + mat;
    if (!panels.has(key)) panels.set(key, {grp, mat, indices: []});
    panels.get(key).indices.push(I[k], I[k+1], I[k+2]);
  }
  for (const {grp, mat, indices} of panels.values()) {
    simplifyPanel(partBuckets[grp], surface, indices, rawMat, I.length, mat);
  }
}

const outNodes = [];
const nodeCollectors = {};
for (const grp of BODY_GROUPS) {
  const prims = Array.from(partBuckets[grp].values(), ({mat, pos, nrm, idx, col}) => ({
    mat, pos: Float32Array.from(pos), nrm: Float32Array.from(nrm),
    idx: Uint32Array.from(idx), col: Float32Array.from(col),
  }));
  partBuckets[grp].clear();
  nodeCollectors[grp] = { prims, col: makeQuadMeshCollector(grp) };
}

// Graphic bounds in body metres. Keep decals attached to their painted host.
projectGraphic('door_L', UV_DOOR_FRONT, 0,  1, .85,  .85, -.115, .655, .91);
projectGraphic('door_R', UV_DOOR_FRONT, 0, -1, .85, -.115,  .85, .655, .91);
projectGraphic('body_shell', UV_DOOR_REAR, 0,  1, .85, -.32, -.985, .665, .91);
projectGraphic('body_shell', UV_DOOR_REAR, 0, -1, .85, -.985, -.32, .665, .91);
projectGraphic('hood', UV_HOOD, 1, 1, .83, -.55, .55, 1.84, 1.22);

// 4. Rear trunk badge strip ("上海大众 · 君安驾校 · SANTANA") right above taillights & plate
{
  const [u0, v0, u1, v1] = UV_TRUNK;
  // Facing -Z (chase cam): viewer LEFT = +X (Blender), viewer RIGHT = -X (Blender)
  const zT = -2.333;
  nodeCollectors.body_shell.col.addQuad(
    'paint',
    [0.45, 0.960, zT], [-0.45, 0.960, zT],
    [-0.45, 1.032, zT], [0.45, 1.032, zT],
    [0, 0, -1], 0.97,
    [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]
  );
}

// 5. Front & Rear 92-style yellow coach license plates ("粤A·8895学")
{
  const [u0, v0, u1, v1] = UV_PLATE;
  const f = plateBoxes.front;
  const fz = f[5] + 0.005;
  // Front facing +Z: viewer LEFT = -X (Blender), viewer RIGHT = +X (Blender)
  nodeCollectors.front_bumper.col.addQuad(
    'plate',
    [f[0] + 0.015, f[2] + 0.008, fz], [f[1] - 0.015, f[2] + 0.008, fz],
    [f[1] - 0.015, f[3] - 0.008, fz], [f[0] + 0.015, f[3] - 0.008, fz],
    [0, 0, 1], 0.96,
    [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]
  );

  const r = plateBoxes.rear;
  const rz = r[4] - 0.006;
  // Rear facing -Z: viewer LEFT = +X (Blender), viewer RIGHT = -X (Blender)
  nodeCollectors.body_shell.col.addQuad(
    'plate',
    [r[1] - 0.015, r[2] + 0.008, rz], [r[0] + 0.015, r[2] + 0.008, rz],
    [r[0] + 0.015, r[3] - 0.008, rz], [r[1] - 0.015, r[3] - 0.008, rz],
    [0, 0, -1], 0.96,
    [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]
  );
}

// 6. Roof Lightbox Sign ("君安驾校 教练车") centered on Santana roof crown (y = 1.461)
{
  const [u0, v0, u1, v1] = UV_ROOF_SIGN;
  const sW = 0.36, sZ0 = -0.30, sZ1 = -0.08, sY0 = 1.462, sY1 = 1.615;
  const col = nodeCollectors.body_shell.col;
  col.addBox('rubber', -0.26, sY0 - 0.005, -0.19, 0.04, 0.012, 0.07, 0.55);
  col.addBox('rubber', 0.26, sY0 - 0.005, -0.19, 0.04, 0.012, 0.07, 0.55);
  col.addQuad('black', [-sW + 0.03, sY1, sZ1 - 0.03], [sW - 0.03, sY1, sZ1 - 0.03], [sW - 0.03, sY1, sZ0 + 0.03], [-sW + 0.03, sY1, sZ0 + 0.03], [0, 1, 0], 0.85);
  col.addQuad('black', [sW, sY0, sZ0], [-sW, sY0, sZ0], [-sW, sY0, sZ1], [sW, sY0, sZ1], [0, -1, 0], 0.45);
  col.addQuad('black', [sW, sY0, sZ0], [sW, sY0, sZ1], [sW - 0.03, sY1, sZ1 - 0.03], [sW - 0.03, sY1, sZ0 + 0.03], [1, 0.1, 0], 0.78);
  col.addQuad('black', [-sW, sY0, sZ1], [-sW, sY0, sZ0], [-sW + 0.03, sY1, sZ0 + 0.03], [-sW + 0.03, sY1, sZ1 - 0.03], [-1, 0.1, 0], 0.78);

  // Front face (+Z): viewer LEFT = -X (Blender), RIGHT = +X (Blender)
  const nF = norm3(0, 0.18, 0.98);
  col.addQuad('sign', [-sW, sY0, sZ1], [sW, sY0, sZ1], [sW - 0.03, sY1, sZ1 - 0.03], [-sW + 0.03, sY1, sZ1 - 0.03], nF, 1.0, [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]);
  // Rear face (-Z): viewer LEFT = +X (Blender), RIGHT = -X (Blender)
  const nR = norm3(0, 0.18, -0.98);
  col.addQuad('sign', [sW, sY0, sZ0], [-sW, sY0, sZ0], [-sW + 0.03, sY1, sZ0 + 0.03], [sW - 0.03, sY1, sZ0 + 0.03], nR, 1.0, [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]);
}

// 7. Flat underbody floorpan (mat 'under', n = (0,-1,0)) so dessousCaisse() renders underside details when flipped
nodeCollectors.body_shell.col.addQuad(
  'under',
  [-0.78, 0.27, -2.18], [0.78, 0.27, -2.18],
  [0.78, 0.27, 2.18], [-0.78, 0.27, 2.18],
  [0, -1, 0], 0.35
);

for (const grp of BODY_GROUPS) {
  const { prims, col } = nodeCollectors[grp];
  outNodes.push({ name: grp, prims: prims.concat(col.toPrims()) });
}

for (let wi = 0; wi < WHEEL_DEFS.length; wi++) {
  const prims = [];
  for (const [mat, triList] of wheelBuckets[wi].entries()) {
    const dec = decimateWheel(triList, mat);
    if (dec) prims.push(dec);
  }
  outNodes.push({ name: WHEEL_DEFS[wi].name, translation: WHEEL_DEFS[wi].piv, prims });
}

const bytes = writeGlb(OUT_GLB, outNodes);
let totalV = 0, totalT = 0;
for (const n of outNodes) {
  let nv = 0, nt = 0;
  for (const p of n.prims) { nv += p.pos.length / 3; nt += p.idx.length / 3; }
  totalV += nv; totalT += nt;
  console.log(n.name.padEnd(14), 'verts:', String(nv).padStart(6), 'tris:', String(nt).padStart(6));
}
console.log(`WROTE ${OUT_GLB}: ${(bytes / 1048576).toFixed(2)} MB, verts=${totalV}, tris=${totalT}, time=${(performance.now() - tStart).toFixed(0)}ms`);
