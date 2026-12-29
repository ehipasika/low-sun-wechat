import {mulberry32,trafficCar,pickCar,followingSpeed,gameTraffic} from './traffic_flow.js';
export {mulberry32,trafficCar,followingSpeed};
// Le monde : tracé de la route, placement du décor, voiture du joueur, voitures de décor.
// Tout est déterministe : la même abscisse donne toujours le même décor.
import { DEFAULT_SCENE_CONFIG, mergeSceneConfig, computeSunDir } from './scene_config.js';

export const CFG = {
  roadHalf: DEFAULT_SCENE_CONFIG.road.roadHalf,
  lane: DEFAULT_SCENE_CONFIG.road.lane,
  palmA: { ...DEFAULT_SCENE_CONFIG.palms.palmA },
  palmB: { ...DEFAULT_SCENE_CONFIG.palms.palmB },
  cross: DEFAULT_SCENE_CONFIG.road.cross,
  block: DEFAULT_SCENE_CONFIG.road.block,
  sunAz: DEFAULT_SCENE_CONFIG.env.sunAzDeg * Math.PI / 180,
  sunEl: DEFAULT_SCENE_CONFIG.env.sunElDeg * Math.PI / 180,
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
function smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function hashN(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function snoise1(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hashN(i) * (1 - u) + hashN(i + 1) * u) * 2 - 1; }
const lin = (hex) => [0, 2, 4].map(i => Math.pow(parseInt(hex.slice(i + 1, i + 3), 16) / 255, 2.2));

const PASTEL = ['#d4c7a9', '#c9bfa8', '#b8b4a6', '#aeb7ad', '#c8b496', '#d8cfbe', '#9ea69c', '#bfb8aa', '#ded9ce'].map(lin);
const TOWER = ['#9a8468', '#8d7a64', '#b4ada2', '#7d7a74', '#a89f92'].map(lin);
const WHITE = lin('#dcd6ca');
const WOOD = lin('#7a5234');
const NEON = [[1.0, 0.14, 0.14], [1.0, 0.72, 0.08], [0.10, 0.92, 0.46], [0.95, 0.18, 0.65], [0.16, 0.80, 0.95]];
const AWN = ['#1a6343', '#a82c24', '#264b7a', '#b87d22', '#2f6a62'].map(lin);
const UMB = ['#b82824', '#1d568c', '#1c6b42', '#d49422', '#dcd8ce', '#7c345a'].map(lin);
export const CAR_PAINTS = [
  [0.36, 0.025, 0.020], [0.42, 0.04, 0.03], [0.35, 0.36, 0.37], [0.025, 0.055, 0.16],
  [0.012, 0.012, 0.014], [0.34, 0.30, 0.22], [0.08, 0.14, 0.08], [0.22, 0.23, 0.25],
];
export function pedestrianSample(rng, G) {
  const u0 = rng() * G, zone = rng(), seed = rng(), h = 1.56 + rng() * 0.34;
  const sp = (1.05 + rng() * 0.6) * (rng() < 0.5 ? 1 : -1) * (rng() < 0.12 ? 2.4 : 1);
  const lat = rng();
  return { u0, zone, seed, h, sp, lat };
}

// --- tracé ---
// >>> CARREFOUR tous les 960 m, la rue de la ville traverse le boulevard et continue sur une jetée carrossable ; une grande courbe y mène
export const JCT = 960;
const FEU_VERT = { bd: 2, tr: 0 };
export function jctDist(s) { const j = Math.round(s / JCT); return j < 1 ? 1e9 : Math.abs(s - j * JCT); }
// <<< CARREFOUR

export class Road {
  constructor() {
    this.ds = 2;
    this.curvAmp = 1.0;
    this.x = [0]; this.z = [0]; this.th = [0]; this.k = [0];
  }
  curv(s, th) {
    let k = 0.0017 * smooth(380, 470, s) * (1 - smooth(650, 760, s));       // long virage à droite d'ouverture
    const on = smooth(820, 1000, s);
    // >>> CARREFOUR grande courbe serrée qui débouche 45 m avant chaque carrefour, un coup à gauche, un coup à droite
    const j = Math.ceil((s + 45) / JCT), u = j * JCT - s;
    const par = j >= 1 ? smooth(45, 80, u) * (1 - smooth(140, 175, u)) : 0;
    k += on * (1 - par) * (0.0020 * snoise1(s / 520 + 3.1) + 0.0010 * snoise1(s / 190 + 17));
    k += (j % 2 ? -1 : 1) * 0.0048 * par;
    k *= this.curvAmp;
    const e = th / 0.27;
    k -= 0.0032 * e * e * e;
    return clamp(k, -0.0050, 0.0050);
    // <<< CARREFOUR
  }
  ensure(s) {
    while ((this.x.length - 1) * this.ds < s + 4) {
      const i = this.x.length - 1;
      const k = this.curv(i * this.ds, this.th[i]);
      const thm = this.th[i] + k * this.ds * 0.5;
      this.x.push(this.x[i] + Math.sin(thm) * this.ds);
      this.z.push(this.z[i] + Math.cos(thm) * this.ds);
      this.th.push(this.th[i] + k * this.ds);
      this.k.push(k);
    }
  }
  at(s, out = {}) {
    if (s <= 0) { out.x = 0; out.z = s; out.th = 0; out.k = 0; return out; }
    this.ensure(s);
    const f = s / this.ds, i = Math.floor(f), t = f - i;
    out.x = lerp(this.x[i], this.x[i + 1], t);
    out.z = lerp(this.z[i], this.z[i + 1], t);
    out.th = lerp(this.th[i], this.th[i + 1], t);
    out.k = lerp(this.k[i], this.k[i + 1], t);
    return out;
  }
}

const RP = [[7.6, 0], [7.6, 0.16], [7.97, 0.16], [19.55, 0.16], [19.65, -0.45], [19.72, -1.90], [73, -1.92], [150, -1.95]];
const LP = [[-7.6, 0], [-7.6, 1], [-7.97, 1], [-12.6, 1], [-70, 1], [-1300, 1]];   // y = 1 → hauteur de bordure
const MAXBOX = 15000, MAXPALM = 420, MAXPPL = 1400, MAXCARD = 2000;

function beachY(d) {
  for (let i = 3; i < RP.length - 1; i++) {
    if (d <= RP[i + 1][0]) return lerp(RP[i][1], RP[i + 1][1], (d - RP[i][0]) / (RP[i + 1][0] - RP[i][0]));
  }
  return -1.92;
}

// >>> MANNEQUIN
// Le passant percuté est un pantin désarticulé : quatorze billes (hanches, taille, épaules, tête, coudes, mains, genoux, chevilles)
// reliées par des tiges, avec des butées d'articulation (le genou ne plie que vers l'arrière, le coude vers l'avant, le buste
// surtout vers l'avant, la tête bascule…). Chaque bille touche le sol, y rebondit et y frotte : le corps vole, vrille, roule, glisse
// et finit couché à plat, jamais deux fois pareil. pietons3d.js en tire la pose des os du personnage.
// Repère des billes : x = écart latéral d, y = hauteur, z = distance s le long de la route. Longueurs du squelette en fractions de la taille.
// 0 hanche G, 1 hanche D, 2 taille, 3 épaule G, 4 épaule D, 5 tête, 6 coude G, 7 main G, 8 coude D, 9 main D,
// 10 genou G, 11 cheville G, 12 genou D, 13 cheville D. Le squelette d'un personnage compte aussi ses orteils (14 et 15 : pietons3d.js
// en tire l'orientation des pieds, sans bille) ; rayons 16 et 17 : milieu des épaules, milieu des hanches.
const MQ_N = 14, MQ_G = 9.81, MQ_MAX = 48;
const MQ_MASSE = [7, 7, 10, 6, 6, 5, 2.5, 1.8, 2.5, 1.8, 4.5, 4, 4.5, 4];
const MQ_W = MQ_MASSE.map(m => 1 / m), MQ_MTOT = MQ_MASSE.reduce((a, b) => a + b, 0);
const MQ_SECOUSSE = [0.5, 0.5, 0.7, 1.1, 1.1, 1.7, 2.0, 3.4, 2.0, 3.4, 1.8, 2.6, 1.8, 2.6];      // secousse de départ de chaque bille (m/s)
let mqW = MQ_W;                          // masses inverses du pantin en cours de résolution (une bille posée au sol pèse plus lourd)
let mqDose = 1;                          // ce qu'une butée peut déplacer en une passe (m) : elle ramène le membre sans le catapulter
// segments du corps, pour que deux pantins ne se traversent pas : cuisses, tibias, bras, avant-bras, hanches, épaules, flancs, cou
const MQ_SEG = [0, 10, 10, 11, 1, 12, 12, 13, 3, 6, 6, 7, 4, 8, 8, 9, 0, 1, 3, 4, 0, 3, 1, 4, 2, 5];
// squelette par défaut (tant que les personnages ne sont pas chargés) ; chaque personnage apporte le sien, mesuré sur son maillage
const MQ_DEFAUT = {
  J: new Float32Array([-0.052, 0.520, 0, 0.052, 0.520, 0, 0, 0.602, -0.008, -0.085, 0.762, -0.038, 0.085, 0.762, -0.038, 0, 0.946, -0.028,
    -0.112, 0.638, -0.025, -0.124, 0.485, 0.028, 0.112, 0.638, -0.025, 0.124, 0.485, 0.028,
    -0.062, 0.280, 0.004, -0.070, 0.058, -0.010, 0.062, 0.280, 0.004, 0.070, 0.058, -0.010, -0.100, 0.006, 0.062, 0.100, 0.006, 0.062]),
  R: new Float32Array([0.05, 0.05, 0.068, 0.043, 0.043, 0.055, 0.024, 0.016, 0.024, 0.016, 0.03, 0.034, 0.03, 0.034, 0.018, 0.018, 0.06, 0.07]),
  poses: null, nP: 0,
};
const MQ_F = new Float64Array(18), MQ_O = new Float64Array(3), MQ_O2 = new Float64Array(3), MQ_TRONC = new Float64Array(4);
// Repère d'un triangle du buste : droite (de la bille a vers la bille b), haut (du milieu de a-b vers c si sens = 1, l'inverse sinon), avant.
function mqRepere(P, a, b, c, sens, F, o) {
  a *= 3; b *= 3; c *= 3;
  let rx = P[b] - P[a], ry = P[b + 1] - P[a + 1], rz = P[b + 2] - P[a + 2], l = Math.hypot(rx, ry, rz) || 1;
  rx /= l; ry /= l; rz /= l;
  const ux = (P[c] - (P[a] + P[b]) * 0.5) * sens, uy = (P[c + 1] - (P[a + 1] + P[b + 1]) * 0.5) * sens, uz = (P[c + 2] - (P[a + 2] + P[b + 2]) * 0.5) * sens;
  let fx = ry * uz - rz * uy, fy = rz * ux - rx * uz, fz = rx * uy - ry * ux;
  l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
  F[o] = rx; F[o + 1] = ry; F[o + 2] = rz;
  F[o + 3] = fy * rz - fz * ry; F[o + 4] = fz * rx - fx * rz; F[o + 5] = fx * ry - fy * rx;
  F[o + 6] = fx; F[o + 7] = fy; F[o + 8] = fz;
}
// La rotation la plus courte qui amène a sur b (unitaires), appliquée à v.
function mqPorte(ax, ay, az, bx, by, bz, vx, vy, vz, o) {
  const kx = ay * bz - az * by, ky = az * bx - ax * bz, kz = ax * by - ay * bx, c = ax * bx + ay * by + az * bz;
  if (c < -0.9995) { o[0] = vx; o[1] = vy; o[2] = vz; return o; }
  const q = (kx * vx + ky * vy + kz * vz) / (1 + c);
  o[0] = vx * c + ky * vz - kz * vy + kx * q; o[1] = vy * c + kz * vx - kx * vz + ky * q; o[2] = vz * c + kx * vy - ky * vx + kz * q;
  return o;
}
// Pousse la bille j d'une longueur q le long de n, et la bille i à l'opposé, chacune selon sa masse.
function mqPousse(P, i, j, nx, ny, nz, q) {
  const wi = mqW[i], wj = mqW[j], k = Math.min(q, mqDose) / (wi + wj);
  i *= 3; j *= 3;
  P[j] += nx * k * wj; P[j + 1] += ny * k * wj; P[j + 2] += nz * k * wj;
  P[i] -= nx * k * wi; P[i + 1] -= ny * k * wi; P[i + 2] -= nz * k * wi;
}
// Tiges et butées d'un squelette, calculées une fois par personnage.
function mqPrepare(sq) {
  const J = sq.J, R = sq.R, T = [], M = [];
  const d = (i, j) => Math.hypot(J[i * 3] - J[j * 3], J[i * 3 + 1] - J[j * 3 + 1], J[i * 3 + 2] - J[j * 3 + 2]);
  const tige = (i, j, a = 1, b = a) => { const l = d(i, j); T.push(i, j, l * a, l * b); };
  const ecart = (i, j, mini) => T.push(i, j, mini, 1e9);
  tige(0, 1); tige(0, 2); tige(1, 2); tige(3, 4); tige(3, 2); tige(4, 2);                                // bassin et poitrine : deux triangles autour de la taille
  tige(0, 3, 0.76, 1.02); tige(1, 4, 0.76, 1.02); tige(0, 4, 0.82, 1.03); tige(1, 3, 0.82, 1.03);        // le buste se plie et se tord, dans des limites
  tige(5, 3, 0.90, 1.04); tige(5, 4, 0.90, 1.04); tige(5, 2, 0.87, 1.02);                                // la tête bascule
  tige(3, 6); tige(6, 7); tige(4, 8); tige(8, 9);                                                        // bras
  tige(0, 10); tige(10, 11); tige(1, 12); tige(12, 13);                                                  // jambes
  ecart(3, 7, 0.45 * (d(3, 6) + d(6, 7))); ecart(4, 9, 0.45 * (d(4, 8) + d(8, 9)));                      // le coude ne se referme pas tout à fait
  ecart(0, 11, 0.52 * (d(0, 10) + d(10, 11))); ecart(1, 13, 0.52 * (d(1, 12) + d(12, 13)));              // le genou non plus
  // le corps ne se traverse pas lui-même
  for (const m of [7, 9]) { ecart(m, 2, R[2] + 0.025); ecart(m, 5, R[5] + 0.02); M.push(m, 3, 4, R[16] + 0.02, m, 0, 1, R[17] + 0.015); }
  for (const c of [6, 8]) { ecart(c, 2, R[2] + 0.02); M.push(c, 3, 4, R[16] + 0.015); }
  for (const g of [10, 12]) { ecart(g, 2, 0.14); ecart(g, 5, 0.13); M.push(g, 3, 4, 0.13); }
  for (const c of [11, 13]) M.push(c, 0, 1, 0.13);
  ecart(10, 12, 0.075); ecart(11, 13, 0.06); ecart(10, 13, 0.06); ecart(12, 11, 0.06); ecart(10, 1, 0.15); ecart(12, 0, 0.15);
  ecart(7, 9, 0.04);
  sq.T = new Float64Array(T); sq.M = new Float64Array(M);
  // direction de chaque cuisse au repos, dans le repère du bassin
  const F = new Float64Array(9), D = sq.dC = new Float64Array(6);
  mqRepere(J, 0, 1, 2, 1, F, 0);
  for (let c = 0; c < 2; c++) {
    const g = (10 + c * 2) * 3, hh = c * 3, l = d(10 + c * 2, c), x = (J[g] - J[hh]) / l, y = (J[g + 1] - J[hh + 1]) / l, z = (J[g + 2] - J[hh + 2]) / l;
    D[c * 3] = x * F[0] + y * F[1] + z * F[2]; D[c * 3 + 1] = x * F[3] + y * F[4] + z * F[5]; D[c * 3 + 2] = x * F[6] + y * F[7] + z * F[8];
  }
  return sq;
}
// Butées d'articulation, sur les positions en cours de résolution.
function mqButees(r) {
  const P = r.Q, F = MQ_F, o = MQ_O, o2 = MQ_O2, D = r.sq.dC;
  mqRepere(P, 0, 1, 2, 1, F, 0);        // bassin : droite 0-2, haut 3-5, avant 6-8
  mqRepere(P, 3, 4, 2, -1, F, 9);       // poitrine : droite 9-11, haut 12-14, avant 15-17
  { // le buste ne se plie presque pas en arrière
    const cx = (P[9] + P[12]) * 0.5 - P[6], cy = (P[10] + P[13]) * 0.5 - P[7], cz = (P[11] + P[14]) * 0.5 - P[8];
    const l = Math.hypot(cx, cy, cz), a = cx * F[6] + cy * F[7] + cz * F[8];
    if (a < -0.25 * l) { const q = (-0.25 * l - a) * 0.5; mqPousse(P, 2, 3, F[6], F[7], F[8], q); mqPousse(P, 2, 4, F[6], F[7], F[8], q); }
  }
  for (let c = 0; c < 2; c++) {
    const sg = c ? 1 : -1;
    { // --- jambe : hanche H, genou K, cheville A ---
      const H = c, K = 10 + c * 2, A = 11 + c * 2;
      let tx = P[K * 3] - P[H * 3], ty = P[K * 3 + 1] - P[H * 3 + 1], tz = P[K * 3 + 2] - P[H * 3 + 2];
      const lt = Math.hypot(tx, ty, tz) || 1; tx /= lt; ty /= lt; tz /= lt;
      // la hanche : peu vers l'arrière, pas trop en travers, pas plus haut que la poitrine
      const zf = tx * F[6] + ty * F[7] + tz * F[8], xl = (tx * F[0] + ty * F[1] + tz * F[2]) * sg, yu = tx * F[3] + ty * F[4] + tz * F[5];
      if (zf < -0.34) mqPousse(P, H, K, F[6], F[7], F[8], (-0.34 - zf) * lt);
      if (xl > 0.62) mqPousse(P, H, K, -sg * F[0], -sg * F[1], -sg * F[2], (xl - 0.62) * lt);
      else if (xl < -0.26) mqPousse(P, H, K, sg * F[0], sg * F[1], sg * F[2], (-0.26 - xl) * lt);
      if (yu > 0.5) mqPousse(P, H, K, -F[3], -F[4], -F[5], (yu - 0.5) * lt);
      // le genou : le repère du bassin, porté par la cuisse, donne l'arrière (là où plie le tibia) et l'axe de la charnière
      const ax = F[0] * D[c * 3] + F[3] * D[c * 3 + 1] + F[6] * D[c * 3 + 2], ay = F[1] * D[c * 3] + F[4] * D[c * 3 + 1] + F[7] * D[c * 3 + 2], az = F[2] * D[c * 3] + F[5] * D[c * 3 + 1] + F[8] * D[c * 3 + 2];
      mqPorte(ax, ay, az, tx, ty, tz, -F[6], -F[7], -F[8], o);
      mqPorte(ax, ay, az, tx, ty, tz, F[0], F[1], F[2], o2);
      const sx = P[A * 3] - P[K * 3], sy = P[A * 3 + 1] - P[K * 3 + 1], sz = P[A * 3 + 2] - P[K * 3 + 2], ls = Math.hypot(sx, sy, sz) || 1;
      const x = sx * o[0] + sy * o[1] + sz * o[2], y = sx * o2[0] + sy * o2[1] + sz * o2[2];
      if (x < -0.12 * ls) mqPousse(P, K, A, o[0], o[1], o[2], -0.12 * ls - x);
      if (y > 0.4 * ls) mqPousse(P, K, A, -o2[0], -o2[1], -o2[2], y - 0.4 * ls);
      else if (y < -0.4 * ls) mqPousse(P, K, A, o2[0], o2[1], o2[2], -0.4 * ls - y);
    }
    { // --- bras : épaule S, coude E, main M ---
      const S = 3 + c, E = 6 + c * 2, M = 7 + c * 2;
      let ux = P[E * 3] - P[S * 3], uy = P[E * 3 + 1] - P[S * 3 + 1], uz = P[E * 3 + 2] - P[S * 3 + 2];
      const lu = Math.hypot(ux, uy, uz) || 1; ux /= lu; uy /= lu; uz /= lu;
      const ex = sg * F[9], ey = sg * F[10], ez = sg * F[11];              // vers l'extérieur du corps
      // l'épaule : le bras ne rentre pas dans le buste, et ne part pas loin dans le dos
      const xo = ux * ex + uy * ey + uz * ez, zb = ux * F[15] + uy * F[16] + uz * F[17];
      if (xo < -0.45) mqPousse(P, S, E, ex, ey, ez, (-0.45 - xo) * lu);
      if (zb < -0.75) mqPousse(P, S, E, F[15], F[16], F[17], (-0.75 - zb) * lu);
      // le coude plie vers l'avant du bras
      mqPorte(ex, ey, ez, ux, uy, uz, F[15], F[16], F[17], o);
      const sx = P[M * 3] - P[E * 3], sy = P[M * 3 + 1] - P[E * 3 + 1], sz = P[M * 3 + 2] - P[E * 3 + 2], ls = Math.hypot(sx, sy, sz) || 1;
      const x = sx * o[0] + sy * o[1] + sz * o[2];
      if (x < -0.15 * ls) mqPousse(P, E, M, o[0], o[1], o[2], -0.15 * ls - x);
    }
  }
}
// Ce qui rend le pantin lisible : on sépare le mouvement d'ensemble du corps (vitesse et rotation, comme un solide) de l'agitation
// de ses membres. L'agitation s'amortit (les articulations ne sont pas sans frottement) et reste bornée, la rotation d'ensemble aussi :
// un corps qui vrille à trois tours par seconde et des pieds qui fouettent à 25 m/s ne se lisent plus. Quantité de mouvement conservée.
function mqCalme(r, dt, touche) {
  const P = r.P, V = r.V;
  let cx = 0, cy = 0, cz = 0, ux = 0, uy = 0, uz = 0;
  for (let i = 0, j = 0; i < MQ_N; i++, j += 3) { const m = MQ_MASSE[i] / MQ_MTOT; cx += P[j] * m; cy += P[j + 1] * m; cz += P[j + 2] * m; ux += V[j] * m; uy += V[j + 1] * m; uz += V[j + 2] * m; }
  // moment cinétique et inertie autour du centre de gravité
  let lx = 0, ly = 0, lz = 0, ixx = 0, iyy = 0, izz = 0, ixy = 0, ixz = 0, iyz = 0;
  for (let i = 0, j = 0; i < MQ_N; i++, j += 3) {
    const m = MQ_MASSE[i], x = P[j] - cx, y = P[j + 1] - cy, z = P[j + 2] - cz, a = V[j] - ux, b = V[j + 1] - uy, c = V[j + 2] - uz;
    lx += m * (y * c - z * b); ly += m * (z * a - x * c); lz += m * (x * b - y * a);
    ixx += m * (y * y + z * z); iyy += m * (x * x + z * z); izz += m * (x * x + y * y); ixy -= m * x * y; ixz -= m * x * z; iyz -= m * y * z;
  }
  const e = 0.02 * MQ_MTOT * r.h * r.h; ixx += e; iyy += e; izz += e;                  // corps tout droit : l'inertie autour de son axe reste inversible
  const a11 = iyy * izz - iyz * iyz, a12 = ixz * iyz - ixy * izz, a13 = ixy * iyz - ixz * iyy, det = ixx * a11 + ixy * a12 + ixz * a13;
  if (!(Math.abs(det) > 1e-9)) return;
  let wx = (a11 * lx + a12 * ly + a13 * lz) / det, wy = (a12 * lx + (ixx * izz - ixz * ixz) * ly + (ixy * ixz - ixx * iyz) * lz) / det, wz = (a13 * lx + (ixy * ixz - ixx * iyz) * ly + (ixx * iyy - ixy * ixy) * lz) / det;
  const w = Math.hypot(wx, wy, wz), wmax = 11, garde = Math.exp(-dt * (touche > 2 ? 7 : touche ? 4.5 : 1.8));
  let tour = w > wmax ? wmax / w : 1;
  const vx0 = ux, vy0 = uy, vz0 = uz;                               // la vitesse d'ensemble avant qu'on la retouche
  // les rebonds décroissent : le corps ne repart jamais plus haut que la moitié de sa chute (une culbute à 100 km/h ne le renvoie pas
  // au ciel). Au sol et dans les petits sauts qui suivent, il perd sa vitesse en roulant (d'un coup à l'atterrissage, puis d'autant plus
  // vite qu'il va vite) : fauché à 130 km/h, il s'arrête une trentaine de mètres après avoir touché terre.
  if (touche) {
    const lim = 0.5 * r.chute + 0.4;
    if (uy > lim) uy = lim;
    if (r.vol > 0.08 && r.chute > 2) { ux *= 0.74; uz *= 0.74; }
    r.vol = 0;
  } else {
    r.vol += dt;
    if (uy > 0.5) r.chute = 0; else if (-uy > r.chute) r.chute = -uy;
  }
  if (r.vol < 0.25 && r.t > 0.3) {
    const v = Math.hypot(ux, uz), k = v > 1e-3 ? Math.max(0, v - (4 + 0.6 * v) * dt) / v : 0;
    ux *= k; uz *= k;
    tour *= Math.exp(-dt * (touche > 2 ? 4.5 : 2.2));           // et sa rotation s'épuise de même : il ne tourne pas sur place comme une toupie
    if (touche > 2 && v < 1.5) wx = wy = wz = 0;                 // presque arrêté, bien posé : il ne roule plus
  }
  for (let i = 0, j = 0; i < MQ_N; i++, j += 3) {
    const x = P[j] - cx, y = P[j + 1] - cy, z = P[j + 2] - cz;
    const sx = wy * z - wz * y, sy = wz * x - wx * z, sz = wx * y - wy * x;              // vitesse due à la rotation d'ensemble
    let ax = (V[j] - vx0 - sx) * garde, ay = (V[j + 1] - vy0 - sy) * garde, az = (V[j + 2] - vz0 - sz) * garde;
    const l = Math.hypot(ax, ay, az);
    if (l > 8) { const k = 8 / l; ax *= k; ay *= k; az *= k; }
    V[j] = ux + sx * tour + ax; V[j + 1] = uy + sy * tour + ay; V[j + 2] = uz + sz * tour + az;
  }
  r.tourne = Math.min(w, wmax);
}
// Dessus de la voiture du joueur (m au-dessus de ses roues), le long de sa longueur : nez, capot, pare-brise, pavillon, lunette, coffre.
const MQ_AUTO = [-2.44, 0.88, -1.9, 0.96, -0.6, 1.30, 0.35, 1.30, 1.10, 0.93, 2.44, 0.70];
function mqToit(lz) {
  const A = MQ_AUTO;
  for (let i = 2; i < A.length; i += 2) if (lz <= A[i]) return lerp(A[i - 1], A[i + 1], clamp((lz - A[i - 2]) / (A[i] - A[i - 2]), 0, 1));
  return A[A.length - 1];
}
// <<< MANNEQUIN
export class World {
  constructor(routeSource = null) {
    // Optional authored scenery uses exactly the same vehicle, row buffer,
    // floating origin and build cadence as the procedural driving world.
    this.routeSource = routeSource;
    this.road = routeSource?.road || new Road();
    this.sceneCfg = mergeSceneConfig();
    this.rp = this.sceneCfg.road.rp;
    this.lp = this.sceneCfg.road.lp;
    this.palettes = this._compilePalettes(this.sceneCfg.palettes);
    this.palmTable = new Uint8Array(1024 * 2 * 4);
    const rng = mulberry32(this.sceneCfg.rules.seed);
    for (let i = 0; i < this.palmTable.length; i++) this.palmTable[i] = Math.floor(rng() * 256);
    // >>> CASSE le quatrième octet à 0 veut dire « palmier abattu » (lu par les ombres et les jardinières) : aucun palmier ne naît avec
    for (let i = 3; i < this.palmTable.length; i += 4) if (!this.palmTable[i]) this.palmTable[i] = 1;
    this.casse = null; this._obj = null; this._gp = false;
    // <<< CASSE
    this.origin = { x: 0, z: 0 };
    this.sun = computeSunDir(this.sceneCfg.env);
    this.ROWS = 420; this.STEP = 4;
    this.roadV = new Float32Array(this.ROWS * 2 * 6);
    this.rightV = new Float32Array(this.ROWS * this.rp.length * 6);
    this.leftV = new Float32Array(this.ROWS * this.lp.length * 6);
    this.boxes = new Float32Array(MAXBOX * 16); this.nBoxes = 0;
    this.palms = new Float32Array(MAXPALM * 8); this.nPalms = 0;
    this.people = new Float32Array(MAXPPL * 8); this.nPeople = 0;
    this.cards = new Float32Array(MAXCARD * 8); this.nCards = 0;
    this.builtS = -1e9; this.builtT = -1e9; this.sStart = 0; this.sEnd = 0;
    this.p = { s: 40, d: 1.95, v: 21, yaw: 0, steer: 0, roll: 0, pitch: 0, wheel: 0, brake: 0, acc: 0, alat: 0, scrape: 0 };
    this.vehCfg = null;
    this.vmax = 44;
    this.traffic = [];
    this.trng = mulberry32(99);
    this.pietons = []; this.pietonsPartis = new Set(); this.ragdolls = [];       // TERRAIN : passants proches, passants percutés
    this.cross = []; this._feu = { bd: 2, tr: 0 }; this.tFeu = 0; this.xrng = mulberry32(4242);      // CARREFOUR : voitures qui traversent, horloge des feux
    this._a = {}; this._b = {};
  }

  setTrafficPlan(packet) {
    const next = packet == null ? null : gameTraffic(packet);
    this.flow?.release(this);
    this.traffic.length = this.cross.length = 0;
    this.flow = next;
    this.trafficPaused = false;
    this.builtS = -1e9;
    next?.update(this, 0);
  }
  unloadTraffic() {
    if (!this.flow) return;
    this.trafficPaused = true;
    this.flow.release(this);
  }
  loadTraffic() {
    this.trafficPaused = false;
    this.flow?.update(this, 0);
  }
  get trafficStats() {
    return this.flow?.engine.stats ?? { live: this.traffic.length };
  }

  static stripIndices(rows, k) {
    const idx = new Uint16Array((rows - 1) * (k - 1) * 6);
    let n = 0;
    for (let r = 0; r < rows - 1; r++) for (let j = 0; j < k - 1; j++) {
      const a = r * k + j, b = a + 1, c = a + k, d = c + 1;
      idx[n++] = a; idx[n++] = c; idx[n++] = b; idx[n++] = b; idx[n++] = c; idx[n++] = d;
    }
    return idx;
  }
  _compilePalettes(p) {
    return {
      pastel: p.pastel.map(lin),
      tower: p.tower.map(lin),
      neon: p.neon.map(c => [...c]),
      awn: p.awn.map(lin),
    };
  }
  applySceneConfig(cfg) {
    const next = mergeSceneConfig(cfg);
    this.sceneCfg = next;
    this.rp = next.road.rp;
    this.lp = next.road.lp;
    this.sun = computeSunDir(next.env);
    this.palettes = this._compilePalettes(next.palettes);
    CFG.roadHalf = next.road.roadHalf;
    CFG.lane = next.road.lane;
    CFG.cross = next.road.cross;
    CFG.block = next.road.block;
    CFG.palmA = { ...next.palms.palmA };
    CFG.palmB = { ...next.palms.palmB };
    CFG.sunAz = next.env.sunAzDeg * Math.PI / 180;
    CFG.sunEl = next.env.sunElDeg * Math.PI / 180;
    if (!this.routeSource && this.road.curvAmp !== next.road.curvAmp) {
      this.road.curvAmp = next.road.curvAmp;
      this.road.x = [0]; this.road.z = [0]; this.road.th = [0]; this.road.k = [0];
    }
    this.builtS = -1e9;
    return next;
  }
  get rightK() { return this.rp ? this.rp.length : RP.length; }
  get leftK() { return this.lp ? this.lp.length : LP.length; }

  palm(row, k) {
    const c = row === 0 ? CFG.palmA : CFG.palmB;
    const i = (row * 1024 + (((k % 1024) + 1024) % 1024)) * 4, t = this.palmTable;
    return { s: k * c.sp + (t[i] / 255 - 0.5) * c.jt, h: c.h0 + (t[i + 1] / 255) * c.hv, lean: t[i + 2] / 255, v: t[i + 3] / 255, d: c.d };
  }
  // >>> TERRAIN socle pour rouler partout et tout casser (沿江路长堤与珠江直落江岸)
  // Hauteur du sol en (s, d) : chaussée à 0, trottoir sous les qilou côté ville, promenade en granit jusqu'à 19,55 m, puis chute dans la Rivière des Perles.
  sol(s, d) {
    if (d > 7.6) {
      const jd = jctDist(s), fr = smooth(5.0, 11.0, jd);
      if (d < 19.55) return 0.16 * fr * smooth(7.6, 7.75, d);
      if (jd < 5.3 && d < 143.2) return 0;                        // tablier du pont métallique du carrefour
      if (jd < 15 && d >= 143.2 && d < 165.2) return 0;           // plate-forme du bout
      if (d < 19.72) return lerp(0.16 * fr, -2.55, (d - 19.55) / 0.17);
      return -2.55;
    }
    if (d < -7.6) return this.curbH(s) * smooth(7.6, 7.75, -d);
    return 0;
  }
  // Obstacle plein en (s, d) ? Renvoie sa hauteur au-dessus du sol (0 si rien) : façades côté ville, pavillon du pont.
  mur(s, d) {
    if (d < -7.6 && this.flow?.street(s,d)) return 0;
    if (d < -13.9) { const cs = Math.abs(((s + 240) % 480 + 480) % 480 - 240); return cs < 7 ? 0 : 12; }
    if (d > 160 && d < 167.5 && jctDist(s) < 6) return 3.4;       // pavillon au bout du pont
    return 0;
  }
  // Passants proches du joueur, à leur position de maintenant : { k, s, d, y, h, vel }. k est stable d'une image à l'autre.
  pietonsProches(time, out = []) {
    out.length = 0;
    for (const e of this.pietons) { e.sn = e.s + e.vel * (time - e.t0); out.push(e); }
    return out;
  }
  // Un passant percuté : il disparaît du décor et part en vol plané (vitesses dans le repère de la route, m/s). Renvoie l'objet lancé.
  // >>> MANNEQUIN le passant devient un pantin désarticulé (voir plus haut). choc, facultatif, décrit le coup :
  // { ns, nd : direction de ce qui frappe ; v : sa vitesse ; bas : 1 = fauché aux jambes (il culbute) ; cote : -1…1 = pris de côté (il part en toupie) ;
  //   avance : de combien le replacer vers l'avant, hors de ce qui le frappe }
  projeter(k, vs, vd, vy = 4.5, choc = null) {
    const i = this.pietons.findIndex(e => e.k === k);
    if (i < 0 || this.pietonsPartis.has(k)) return null;
    const e = this.pietons[i];
    this.pietons.splice(i, 1); this.pietonsPartis.add(k);
    const r = { k, s: e.sn === undefined ? e.s : e.sn, d: e.d, y: e.y, vs, vd, vy, h: e.h, seed: e.seed, perso: e.perso, t: 0, pose: false };
    this.lancerMannequin(r, e, choc);
    this.ragdolls.push(r);
    if (this.ragdolls.length > MQ_MAX) this.ragdolls.shift();
    this.builtT = -1e9;                      // la silhouette du décor est retirée à la prochaine image
    return r;
  }
  // Les billes du pantin, dans la pose qu'avait le passant (en pleine foulée ou debout), et leur vitesse de départ : celle du corps,
  // une vrille choisie d'après le coup, et de quoi le désarticuler (jambes fauchées, tête à la traîne, bras qui partent).
  lancerMannequin(r, e, choc) {
    const sq = r.sq = (this.squelettes && this.squelettes[((r.perso % 8) + 8) % 8]) || MQ_DEFAUT;
    if (!sq.T) mqPrepare(sq);
    const h = r.h, rng = mulberry32((Math.floor(r.seed * 1e6) + Math.floor(r.k % 1000003) * 7919) | 0);      // le hasard de ce passant : toujours le même pour lui
    const P = r.P = new Float64Array(MQ_N * 3), V = r.V = new Float64Array(MQ_N * 3);
    r.Q = new Float64Array(MQ_N * 3); r.G = new Float64Array(18); r.C = new Uint8Array(MQ_N); r.N = new Float64Array(MQ_N * 3); r.W = new Float64Array(MQ_N);
    r.calme = 0; r.ver = 0; r.sol = 0; r.chute = 2 * Math.abs(r.vy); r.vol = 0;
    const vel = e.vel || 0, nP = sq.nP, src = sq.poses || sq.J, sens = vel < 0 ? -1 : 1;
    let a = sq.poses ? nP * 48 : 0, b = a, f = 0;
    if (sq.poses && vel) {
      const temps = e.t0 + (r.s - e.s) / vel, ph = ((((e.seed * 7 + temps * Math.abs(vel) / (0.80 * h)) % 1) + 1) % 1) * nP;
      a = (Math.floor(ph) % nP) * 48; b = (a + 48) % (nP * 48); f = ph - Math.floor(ph);
    }
    if (choc && choc.avance) { r.s += choc.ns * choc.avance; r.d += choc.nd * choc.avance; }
    let gx = 0, gy = 0, gz = 0;
    for (let i = 0; i < MQ_N * 3; i += 3) {
      P[i] = r.d + sens * lerp(src[a + i], src[b + i], f) * h; P[i + 1] = r.y + lerp(src[a + i + 1], src[b + i + 1], f) * h; P[i + 2] = r.s + sens * lerp(src[a + i + 2], src[b + i + 2], f) * h;
      const m = MQ_MASSE[i / 3] / MQ_MTOT; gx += P[i] * m; gy += P[i + 1] * m; gz += P[i + 2] * m;
    }
    const hv = Math.hypot(r.vs, r.vd), v = choc ? choc.v : hv;
    const nz = choc ? choc.ns : hv > 0.1 ? r.vs / hv : 1, nx = choc ? choc.nd : hv > 0.1 ? r.vd / hv : 0;
    const bas = choc ? choc.bas : 0.7, cote = choc ? choc.cote : rng() * 2 - 1, fo = clamp(v / 20, 0.3, 1.3);
    // vrille : culbute (les pieds partent devant, la tête bascule vers ce qui frappe), toupie autour de la verticale, un peu de roulis
    const w1 = -bas * (3 + 4 * rng()) * fo, w2 = (cote * (4.5 + 4.5 * rng()) + (rng() - 0.5) * 2) * fo, w3 = (rng() - 0.5) * 4 * fo;
    const ox = w1 * nz + w3 * nx, oy = w2, oz = -w1 * nx + w3 * nz;
    // ce qui fait le pantin : les jambes fauchées partent devant, la tête reste à la traîne, le buste se casse en deux (vers l'avant ou
    // vers l'arrière, au hasard), et chaque articulation reçoit sa secousse, d'autant plus forte qu'elle est loin du tronc
    const fauche = bas * clamp(0.2 * v, 1.8, 4.5), traine = Math.min(0.12 * v, 3), pli = (rng() * 2 - 0.7) * Math.min(1.2 + 0.08 * v, 3), se = clamp(v / 14, 0.6, 1.2);
    let kx = 0, ky = 0, kz = 0;
    for (let i = 0; i < MQ_N; i++) {
      const j = i * 3, px = P[j] - gx, py = P[j + 1] - gy, pz = P[j + 2] - gz;
      const ax = oy * pz - oz * py, ay = oz * px - ox * pz, az = ox * py - oy * px;         // la vrille
      const al = MQ_SECOUSSE[i] * se * (0.5 + rng()), th = rng() * 6.283, el = (rng() - 0.35) * 1.4;
      let cx = Math.cos(th) * al, cy = el * al, cz = Math.sin(th) * al;
      const q = (i === 11 || i === 13 ? 1.1 * fauche : i === 10 || i === 12 ? 0.55 * fauche : i === 5 ? pli - traine : i === 3 || i === 4 ? pli : i < 2 ? -0.5 * pli : 0);
      cx += nx * q; cz += nz * q; if (i >= 10) cy += 0.3 * q;
      V[j] = ax + cx; V[j + 1] = ay + cy; V[j + 2] = az + cz;
      const m = MQ_MASSE[i] / MQ_MTOT; kx += cx * m; ky += cy * m; kz += cz * m;
    }
    for (let j = 0; j < MQ_N * 3; j += 3) { V[j] += r.vd - kx; V[j + 1] += r.vy - ky; V[j + 2] += r.vs - kz; }     // le centre de gravité part à la vitesse demandée
  }
  // Hauteur du sol pour un pantin : le sol du monde, et le muret de la promenade, vu comme une bosse aux flancs raides
  // (une marche franche ferait sauter les billes d'un coup : un corps resté en travers du muret n'en finirait pas de tressauter).
  solMannequin(s, d) {
    if (d > 19.0 && d < 19.84) {
      const m = this.mur(s, 19.42);
      if (m > 0 && m < 1) return lerp(this.sol(s, d), this.sol(s, 19.1) + m, clamp(Math.min(d - 19.0, 19.84 - d) / 0.26, 0, 1));
    }
    return this.sol(s, d);
  }
  // Un pas de pantin : chaque bille avance, puis tiges, butées et contacts (sol, voiture du joueur, façades) sont résolus sur les positions ;
  // les vitesses en découlent, avec rebond et frottement pour les billes qui touchent le sol.
  pasMannequin(r, dt, auto, voisins) {
    const P = r.P, V = r.V, Q = r.Q, G = r.G, C = r.C, N = r.N, sq = r.sq, Rr = sq.R, h = r.h, T = sq.T, M = sq.M, W = r.W;
    // le sol sous chaque bille, là où elle sera à la fin du pas, épaisseur du corps comprise ; garde la plus petite garde au sol
    let garde = 9;
    for (let i = 0; i < MQ_N; i++) {
      const j = i * 3;
      G[i] = this.solMannequin(P[j + 2] + V[j + 2] * dt, P[j] + V[j] * dt) + Rr[i] * h;
      garde = Math.min(garde, P[j + 1] + Math.min(V[j + 1], 0) * dt - G[i]);
    }
    G[16] = this.solMannequin((P[11] + P[14]) * 0.5, (P[9] + P[12]) * 0.5) + Rr[16] * h;
    G[17] = this.solMannequin((P[2] + P[5]) * 0.5, (P[0] + P[3]) * 0.5) + Rr[17] * h;
    if (auto && (Math.abs(P[2] - auto.s) > 7 || Math.abs(P[0] - auto.d) > 7)) auto = null;
    // les palmiers de la promenade tout proches (un par rangée au plus), s'ils sont encore debout : des troncs à ne pas traverser
    let nt = 0;
    for (let row = 0; row < 2; row++) {
      const c = row ? CFG.palmB : CFG.palmA;
      if (Math.abs(r.d - c.d) > 1.6) continue;
      const k0 = Math.round(r.s / c.sp);
      for (let k = k0 - 1; k <= k0 + 1 && nt < 4; k++) {
        const i = (row * 1024 + (((k % 1024) + 1024) % 1024)) * 4, s = k * c.sp + (this.palmTable[i] / 255 - 0.5) * c.jt;
        if (this.palmTable[i + 3] && Math.abs(s - r.s) < 1.6 && jctDist(s) >= 12) { MQ_TRONC[nt++] = s; MQ_TRONC[nt++] = c.d; }
      }
    }
    // en l'air, un pas suffit ; près du sol, de la voiture ou d'un tronc, trois petits pas : les chocs se résolvent bien mieux
    const pas = garde < 0.12 || auto || nt ? Math.max(1, Math.ceil(dt * 300 - 1e-6)) : 1, IT = 4, dtTout = dt;
    dt /= pas;
    let vmax = 0, touche = 0, cx = 0, cy = 0, cz = 0;
    for (let sp = 0; sp < pas; sp++) {
      // une bille en appui (sol, voiture, tronc, façade) pèse cinq fois plus lourd tant qu'elle y est : le corps s'appuie sur elle,
      // ou s'arrête avec elle, au lieu de la chasser ou de s'étirer
      for (let i = 0; i < MQ_N; i++) W[i] = MQ_W[i] * (C[i] ? 0.2 : 1);
      mqW = W;
      for (let j = 0; j < MQ_N * 3; j += 3) { V[j + 1] -= MQ_G * dt; Q[j] = P[j] + V[j] * dt; Q[j + 1] = P[j + 1] + V[j + 1] * dt; Q[j + 2] = P[j + 2] + V[j + 2] * dt; }
      // les tiges sont rigides ; les butées (écarts à tenir, articulations) ne corrigent qu'à 1,5 m/s par passe : elles amortissent, elles n'éjectent pas
      const dose = mqDose = 1.5 * dt;
      for (let it = 0; it < IT; it++) {
        for (let k = 0; k < T.length; k += 4) {
          const a = T[k], b = T[k + 1], i = a * 3, j = b * 3;
          const dx = Q[j] - Q[i], dy = Q[j + 1] - Q[i + 1], dz = Q[j + 2] - Q[i + 2], l = Math.hypot(dx, dy, dz), lo = T[k + 2] * h, hi = T[k + 3] * h;
          if ((l >= lo && l <= hi) || l < 1e-9) continue;
          const wi = W[a], wj = W[b];
          let e = l - (l < lo ? lo : hi);
          if (lo !== hi) e = clamp(e, -dose, dose);
          const q = e / (l * (wi + wj));
          Q[i] += dx * q * wi; Q[i + 1] += dy * q * wi; Q[i + 2] += dz * q * wi;
          Q[j] -= dx * q * wj; Q[j + 1] -= dy * q * wj; Q[j + 2] -= dz * q * wj;
        }
        // le milieu des épaules et celui des hanches tiennent mains, coudes, genoux et chevilles à distance
        for (let k = 0; k < M.length; k += 4) {
          const i = M[k] * 3, a = M[k + 1] * 3, b = M[k + 2] * 3, mini = M[k + 3] * h;
          const dx = Q[i] - (Q[a] + Q[b]) * 0.5, dy = Q[i + 1] - (Q[a + 1] + Q[b + 1]) * 0.5, dz = Q[i + 2] - (Q[a + 2] + Q[b + 2]) * 0.5, l = Math.hypot(dx, dy, dz);
          if (l >= mini || l < 1e-9) continue;
          const wi = W[M[k]], wa = W[M[k + 1]] * 0.5, wb = W[M[k + 2]] * 0.5, q = Math.min(mini - l, dose) / (l * (wi + (wa + wb) * 0.5));
          Q[i] += dx * q * wi; Q[i + 1] += dy * q * wi; Q[i + 2] += dz * q * wi;
          Q[a] -= dx * q * wa; Q[a + 1] -= dy * q * wa; Q[a + 2] -= dz * q * wa;
          Q[b] -= dx * q * wb; Q[b + 1] -= dy * q * wb; Q[b + 2] -= dz * q * wb;
        }
        if ((it & 1) || it === IT - 1) mqButees(r);
        C.fill(0);
        // la voiture du joueur (première et dernière passes : entre les deux, les tiges font suivre le reste du corps) : une bille qui
        // venait du dessus reste sur la tôle, les autres sortent par le plus court (nez, arrière ou flanc), sans jamais être déplacées
        // plus vite que la voiture ne vient sur elles ; ce qui est couché passe dessous
        if (auto && (it === 0 || it === IT - 1)) for (let i = 0; i < MQ_N; i++) {
          const j = i * 3, rad = Rr[i] * h, dx = Q[j] - auto.d, dz = Q[j + 2] - auto.s;
          const lz = dz * auto.cy + dx * auto.sy, lx = -dz * auto.sy + dx * auto.cy, ly = Q[j + 1] - auto.y;
          const co = 0.965 + rad - Math.abs(lx), av = 2.44 + rad - lz, ar = lz + 2.44 + rad;
          if (co <= 0 || av <= 0 || ar <= 0 || ly < 0.30) continue;
          const up = mqToit(lz) + rad - ly;
          if (up <= 0) continue;
          const lz0 = (P[j + 2] - auto.s) * auto.cy + (P[j] - auto.d) * auto.sy + auto.v * dt;        // où elle était, vue de la voiture
          let ax = 0, ay = 0, az = 0, m = up;
          if (r.t > 0.12 && P[j + 1] - auto.y >= mqToit(lz0) + rad - 0.1) ay = 1;                  // (à l'instant du choc, c'est le nez qui pousse)
          else {
            m = Math.min(av, ar, co);
            if (m === av) { ax = auto.sy; az = auto.cy; }
            else if (m === ar) { ax = -auto.sy; az = -auto.cy; }
            else { const g = lx >= 0 ? 1 : -1; ax = auto.cy * g; az = -auto.sy * g; }
          }
          const q = Math.min(m, (3 + Math.hypot(V[j] - auto.v * auto.sy, V[j + 1], V[j + 2] - auto.v * auto.cy)) * dt);
          Q[j] += ax * q; Q[j + 1] += ay * q; Q[j + 2] += az * q;
          N[j] = ax; N[j + 1] = ay; N[j + 2] = az; C[i] |= 2; W[i] = MQ_W[i] * 0.2;
        }
        // les façades, les troncs des palmiers (le corps s'y enroule)
        for (let i = 0; i < MQ_N; i++) {
          const j = i * 3, lim = -13.9 + Rr[i] * h;
          if (Q[j] < lim && P[j] > lim - 0.3 && this.mur(Q[j + 2], -14) > 1) { Q[j] = lim; C[i] |= 4; }
          if (it >= IT - 2) for (let t = 0; t < nt; t += 2) {
            const dx = Q[j] - MQ_TRONC[t + 1], dz = Q[j + 2] - MQ_TRONC[t], l = Math.hypot(dx, dz), manque = 0.24 + Rr[i] * h - l;
            if (manque <= 0 || l < 1e-6 || Q[j + 1] - G[i] > 5) continue;
            const q = Math.min(manque, (1 + 0.5 * Math.hypot(V[j], V[j + 2])) * dt) / l;
            Q[j] += dx * q; Q[j + 2] += dz * q; C[i] |= 4; W[i] = MQ_W[i] * 0.2;
          }
        }
        // les autres pantins (cinq au plus : c'est ce qui coûte le plus quand toute une terrasse vole) : chaque bille reste hors de
        // leurs membres ; un pantin couché ne bouge plus, un pantin en mouvement cède la moitié
        if (voisins && it >= IT - 2) for (const o of voisins) {
          const B = o.P, Ro = o.sq.R, part = o.pose ? 1 : 0.5;
          for (let i = 0; i < MQ_N; i++) {
            const j = i * 3, x = Q[j], y = Q[j + 1], z = Q[j + 2], ri = Rr[i] * h;
            let pire = 0, px = 0, py = 0, pz = 0;                 // le membre le plus enfoncé décide, lui seul
            for (let k = 0; k < MQ_SEG.length; k += 2) {
              const a = MQ_SEG[k] * 3, b = MQ_SEG[k + 1] * 3, ex = B[b] - B[a], ey = B[b + 1] - B[a + 1], ez = B[b + 2] - B[a + 2];
              const u = clamp(((x - B[a]) * ex + (y - B[a + 1]) * ey + (z - B[a + 2]) * ez) / (ex * ex + ey * ey + ez * ez + 1e-9), 0, 1);
              const dx = x - B[a] - ex * u, dy = y - B[a + 1] - ey * u, dz = z - B[a + 2] - ez * u, l = Math.hypot(dx, dy, dz);
              const manque = ri + lerp(Ro[MQ_SEG[k]], Ro[MQ_SEG[k + 1]], u) * o.h - l;
              if (manque > pire && l > 1e-6) { pire = manque; px = dx / l; py = dy / l; pz = dz / l; }
            }
            if (pire > 0) { const q = Math.min(pire, dose * 1.5) * part; Q[j] += px * q; Q[j + 1] += py * q; Q[j + 2] += pz * q; }
          }
        }
        // le sol
        for (let i = 0; i < MQ_N; i++) if (Q[i * 3 + 1] < G[i]) { Q[i * 3 + 1] = G[i]; C[i] |= 1; W[i] = MQ_W[i] * 0.2; }
        let m = (Q[10] + Q[13]) * 0.5;
        if (m < G[16]) { Q[10] += G[16] - m; Q[13] += G[16] - m; C[3] |= 1; C[4] |= 1; }
        m = (Q[1] + Q[4]) * 0.5;
        if (m < G[17]) { Q[1] += G[17] - m; Q[4] += G[17] - m; C[0] |= 1; C[1] |= 1; }
      }
      mqW = MQ_W;
      // vitesses ; au sol : rebond (le buste et la tête rebondissent plus que les membres ; le sable amortit) et frottement
      const inv = 1 / dt;
      let somme = 0;
      vmax = 0; touche = 0; cx = 0; cy = 0; cz = 0;
      for (let i = 0; i < MQ_N; i++) {
        const j = i * 3;
        let vx = (Q[j] - P[j]) * inv, vy = (Q[j + 1] - P[j + 1]) * inv, vz = (Q[j + 2] - P[j + 2]) * inv;
        if (C[i] & 2) {
          // contre la voiture : la bille prend au plus la vitesse de la tôle, elle n'est pas catapultée
          const ax = N[j], ay = N[j + 1], az = N[j + 2], ux = auto.v * auto.sy, uz = auto.v * auto.cy;
          const vn = (vx - ux) * ax + vy * ay + (vz - uz) * az, v0 = (V[j] - ux) * ax + V[j + 1] * ay + (V[j + 2] - uz) * az;
          const trop = vn - Math.max(v0, ay ? Math.min(vn, 2.5) : 0);                   // par-dessus, le capot ou le pare-brise le soulève un peu
          if (trop > 0) { vx -= ax * trop; vy -= ay * trop; vz -= az * trop; }
        }
        if (C[i] & 1) {
          const v0 = V[j + 1], sable = false;
          const rebond = v0 < -1.5 ? -v0 * (sable ? 0.10 : i < 6 ? 0.42 : 0.28) : 0;
          vy = Math.max(rebond, Math.min(vy, 0.5));
          const jt = (sable ? 1.3 : 0.8) * Math.max(vy - v0, 0), vt = Math.hypot(vx, vz);
          if (vt <= jt) vx = vz = 0; else { const k = 1 - jt / vt; vx *= k; vz *= k; }
          touche++;
        }
        const v2 = vx * vx + vy * vy + vz * vz;
        if (v2 > 14400) { const k = 120 / Math.sqrt(v2); vx *= k; vy *= k; vz *= k; }           // garde-fou, jamais atteint en jeu
        if (v2 > vmax) vmax = v2;
        V[j] = vx; V[j + 1] = vy; V[j + 2] = vz; P[j] = Q[j]; P[j + 1] = Q[j + 1]; P[j + 2] = Q[j + 2];
        const mm = MQ_MASSE[i] / MQ_MTOT; cx += vx * mm; cy += vy * mm; cz += vz * mm; somme += vx + vy + vz + Q[j] + Q[j + 1] + Q[j + 2];
      }
      if (!Number.isFinite(somme)) { r.invalide = true; return; }
      mqCalme(r, dt, touche);
    }
    dt = dtTout;
    r.s = (P[2] + P[5]) * 0.5; r.d = (P[0] + P[3]) * 0.5; r.y = (P[1] + P[4]) * 0.5;       // le bassin
    r.vs = cz; r.vd = cx; r.vy = cy; r.sol = touche; r.ver++;
    // il ne bouge plus (ou presque : posé, le corps arrêté, un membre qui frémit encore sur un voisin) : il reste couché là
    r.calme = touche && (vmax < 0.16 || (touche > 1 && vmax < 1 && cx * cx + cy * cy + cz * cz < 0.05)) ? r.calme + dt : 0;
    if (r.calme > (vmax < 0.16 ? 0.5 : 0.8) || (r.t > 20 && touche)) { r.pose = true; V.fill(0); }
  }
  stepRagdolls(dt) {
    const R = this.ragdolls;
    if (!R.length || !(dt > 0)) return;
    const p = this.p, c = this.casse;
    let auto = null;
    if (c && !(this.crash && this.crash.playerDyn)) {
      auto = this._auto || (this._auto = {});
      auto.s = p.s; auto.d = p.d; auto.y = c.y || 0; auto.v = p.v; auto.cy = Math.cos(p.yaw); auto.sy = Math.sin(p.yaw);
    }
    for (let i = R.length - 1; i >= 0; i--) {
      const r = R[i];
      r.t += dt;
      if (!r.pose) {
        let voisins = null;
        for (const o of R) if (o !== r && o.P && Math.abs(o.s - r.s) < 2.4 && Math.abs(o.d - r.d) < 2.4 && Math.abs(o.y - r.y) < 2.4 && (voisins || (voisins = [])).push(o) >= 5) break;
        this.pasMannequin(r, dt, auto, voisins);
      }
      if (r.t > 45 || r.s < this.p.s - 160 || r.invalide) R.splice(i, 1);
    }
  }
  // <<< MANNEQUIN
  // <<< TERRAIN
  // >>> CASSE objets cassables : les boîtes (et l'ombre, et les personnes) ajoutées après objet(type, s, d) forment un seul objet, jusqu'au prochain objet()
  objet(type, s, d) { this._obj = type && this.casse ? this.casse.objet(type, s, d) : null; }
  // <<< CASSE
  curbH(s) {
    if (this.flow?.street(s,-9,3,1)) return 0;
    if (this.routeSource) return this.routeSource.curbH(s);
    const cs = Math.abs(((s + 240) % 480 + 480) % 480 - 240);
    return 0.16 * smooth(6.0, 9.0, cs);
  }
  // position dans l'espace du rendu
  toRender(s, d, out) {
    const a = this.road.at(s, this._a);
    out.x = a.x + Math.cos(a.th) * d - this.origin.x;
    out.z = a.z - Math.sin(a.th) * d - this.origin.z;
    out.th = a.th;
    return out;
  }

  needsBuild(time) {
    if (Math.abs(this.p.s - this.builtS) > 64) return 'tout';
    return time - this.builtT > 2.0 ? 'passants' : '';
  }

  buildPeople(time) {
    this.nPeople = 0;
    this.nCards = this.nCardsFixe;
    if (this.routeSource) this.routeSource.people?.(this, time);
    else this.genPeople(time);
    this.builtT = time;
  }

  build(time) {
    const road = this.road, sP = this.p.s;
    const sStart = Math.floor((sP - 96) / this.STEP) * this.STEP;
    const sEnd = sStart + (this.ROWS - 1) * this.STEP;
    road.ensure(sEnd + 60);
    const o = road.at(sP, this._b);
    this.origin.x = o.x; this.origin.z = o.z;
    this.sStart = sStart; this.sEnd = sEnd;
    const ox = o.x, oz = o.z, a = this._a;
    const rp = this.rp || RP, lp = this.lp || LP;
    const RK = rp.length, LK = lp.length;
    const rh = this.routeSource?.roadHalf ?? (this.sceneCfg ? this.sceneCfg.road.roadHalf : CFG.roadHalf);
    const rightShift = this.routeSource ? rh - rp[0][0] : 0;
    const leftShift = this.routeSource ? -rh - lp[0][0] : 0;
    for (let r = 0; r < this.ROWS; r++) {
      const s = sStart + r * this.STEP;
      road.at(s, a);
      const cx = Math.cos(a.th), sn = Math.sin(a.th), bx = a.x - ox, bz = a.z - oz;
      let i = r * 2 * 6;
      for (const d of [-rh, rh]) {
        this.roadV[i++] = bx + cx * d; this.roadV[i++] = 0; this.roadV[i++] = bz - sn * d;
        this.roadV[i++] = s; this.roadV[i++] = d; this.roadV[i++] = a.th;
      }
      i = r * RK * 6;
      const fr = this.routeSource ? 1 : smooth(5.0, 11.0, jctDist(s));      // CARREFOUR : promenade à niveau de la route
      for (let j = 0; j < RK; j++) {
        const d = rp[j][0] + rightShift;
        this.rightV[i++] = bx + cx * d; this.rightV[i++] = rp[j][1] > 0 ? rp[j][1] * fr : rp[j][1]; this.rightV[i++] = bz - sn * d;
        this.rightV[i++] = s; this.rightV[i++] = d; this.rightV[i++] = a.th;
      }
      const ch = this.curbH(s);
      const lim = a.k < -1e-5 ? -0.85 / -a.k : -1e9;
      i = r * LK * 6;
      for (let j = 0; j < LK; j++) {
        const d = lp[j][0] + leftShift, dd = Math.max(d, lim);
        this.leftV[i++] = bx + cx * dd; this.leftV[i++] = lp[j][1] * ch; this.leftV[i++] = bz - sn * dd;
        this.leftV[i++] = s; this.leftV[i++] = d; this.leftV[i++] = a.th;
      }
    }
    // décor instancié
    this.nBoxes = 0; this.nPalms = 0; this.nPeople = 0; this.nCards = 0;
    /* >>> CASSE */ if (this.casse) this.casse.debut(); /* <<< CASSE */
    if (this.routeSource) {
      this.routeSource.build(this, time);
      this.nCardsFixe = this.nCards;
      this.buildPeople(time);
      this.builtS = sP;
      return;
    }
    const b0 = Math.floor(sStart / CFG.block), b1 = Math.floor(sEnd / CFG.block);
    for (let b = b0; b <= b1; b++) { this.genLeft(b); this.genRight(b); }
    const splitBanyan = this.sceneCfg ? this.sceneCfg.rules.palmBanyanSplit : 0.28;
    for (let row = 0; row < 2; row++) {
      const c = row === 0 ? CFG.palmA : CFG.palmB;
      for (let k = Math.ceil((sStart + 4) / c.sp); k <= Math.floor((sEnd - 4) / c.sp); k++) {
        const p = this.palm(row, k);
        if (jctDist(p.s) < 12) continue;               // CARREFOUR
        const isBanyan = p.v >= splitBanyan;
        const la = (p.lean - 0.5) * (isBanyan ? 0.34 : 0.72), lb = (p.v - 0.5) * (isBanyan ? 0.28 : 0.55);
        this.addPalm(p.s, p.d, 0.16, isBanyan ? p.h * 0.72 : p.h, p.v * 6.283, la, lb, (row === 0 ? 0.95 : 1.12) * (isBanyan ? 1.05 : 1.0));
      }
    }
    for (let k = Math.ceil((sStart + 8) / 13); k < Math.floor((sEnd - 20) / 13); k++) {
      const p0 = this.palm(0, k), p1 = this.palm(0, k + 1);
      /* >>> CASSE */ this.objet('guirlande', (p0.s + p1.s) / 2, 9.4); /* <<< CASSE */
      for (let i = 1; i < 9; i++) {
        const t = i / 9;
        this.addBox(lerp(p0.s, p1.s, t), 9.4, 0.16 + 5.6 - 1.1 * Math.sin(Math.PI * t), 0.09, 0.11, 0.09, 5, [0.55, 0.24, 0.08], 0.5);
      }
      const ms = (p0.s + p1.s) / 2;
      /* >>> CASSE */ this.objet('jardiniere', ms, 8.60); /* <<< CASSE */
      this.addBox(ms, 8.60, 0.16, 2.4, 0.36, 0.56, 6, [0.46, 0.45, 0.43], 0.4);
      this.addBox(ms, 8.60, 0.48, 2.2, 0.30, 0.44, 7, [0.4, 0.4, 0.4], 0.13 + (k % 5) * 0.2);
    }
    /* >>> CASSE */ this.objet(); /* <<< CASSE */
    this.nCardsFixe = this.nCards;
    this.genPeople(time);
    this.builtS = sP; this.builtT = time;
  }

  addBox(s, d, y, sx, sy, sz, style, col, seed, p0 = 0, p1 = 0) {
    if (d < -7.6 && this.flow?.street(s,d,sx/2,sz/2)) return;
    if (this.nBoxes >= MAXBOX || s < this.sStart - 40 || s > this.sEnd + 40) return;
    if (!this.routeSource && !this._jetee && d > 7.6 && d < 150 && jctDist(s) < (d < 19.6 ? 12 : 7.5 + sx * 0.5)) return;      // CARREFOUR : passage dégagé
    /* >>> CASSE objet déjà cassé : ses boîtes ne reviennent pas */ if (this._obj === 0) return; /* <<< CASSE */
    const a = this.road.at(s, this._a);
    const i = this.nBoxes++ * 16, B = this.boxes;
    B[i] = a.x + Math.cos(a.th) * d - this.origin.x; B[i + 1] = y; B[i + 2] = a.z - Math.sin(a.th) * d - this.origin.z; B[i + 3] = a.th;
    B[i + 4] = sx; B[i + 5] = sy; B[i + 6] = sz; B[i + 7] = style;
    B[i + 8] = col[0]; B[i + 9] = col[1]; B[i + 10] = col[2]; B[i + 11] = seed;
    B[i + 12] = s; B[i + 13] = d; B[i + 14] = p0; B[i + 15] = p1;
    /* >>> CASSE */ if (this._obj) this.casse.boite(this._obj, i, s, d); /* <<< CASSE */
  }
  addPalm(s, d, y, h, rot, leanX, leanZ, sc) {
    if (this.nPalms >= MAXPALM || s < this.sStart || s > this.sEnd) return;
    /* >>> CASSE palmier abattu : il ne revient pas */ if (this.casse && !this.casse.palmier(this.nPalms, s, d, y, h, rot, leanX, leanZ, sc)) return; /* <<< CASSE */
    const a = this.road.at(s, this._a);
    const i = this.nPalms++ * 8, P = this.palms;
    P[i] = a.x + Math.cos(a.th) * d - this.origin.x; P[i + 1] = y; P[i + 2] = a.z - Math.sin(a.th) * d - this.origin.z; P[i + 3] = h;
    P[i + 4] = rot; P[i + 5] = leanX; P[i + 6] = leanZ; P[i + 7] = sc;
  }
  // Un passant du décor, avec sa clé : ignoré s'il a été percuté ; noté dans la liste des proches s'il est près du joueur.
  addPieton(k, s, d, y, h, seed, vel) {
    if (this.pietonsPartis.has(k)) return;
    const proche = Math.abs(s - this.p.s - 30) < 110, n0 = this.nPeople;
    this.addPerson(s, d, y, h, seed, vel);
    if (proche && this.nPeople > n0) {
      // les clients assis (petite taille, immobiles) gardent leur silhouette : les personnages en volume n'ont pas de pose assise
      const plat = vel === 0 && h < 1.45;
      this.pietons.push({ k, s, d, y, h, seed, vel, t0: this._tGen, perso: Math.floor(seed * 977) % 8, plat });
      if (!plat) this.people[n0 * 8 + 7] = 1;            // sa silhouette s'efface près de la caméra : un personnage en volume la remplace
    }
  }
  addPerson(s, d, y, h, seed, vel) {
    // >>> CASSE les personnes posées par le décor (terrasses, abribus, bar, volley, jetées) sont gardées à part et rendues avec les passants : on peut les percuter
    if (!this._gp && this.casse) { this.casse.poser(this._obj, s, d, y, h, seed); return; }
    // <<< CASSE
    if (this.nPeople >= MAXPPL || s < this.sStart + 2 || s > this.sEnd - 2) return;
    const a = this.road.at(s, this._a);
    const x = a.x + Math.cos(a.th) * d - this.origin.x, z = a.z - Math.sin(a.th) * d - this.origin.z;
    let i = this.nPeople++ * 8;
    const P = this.people;
    P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = h; P[i + 4] = seed; P[i + 5] = vel; P[i + 6] = a.th; P[i + 7] = 0;
    this.addCard(x, y, z, Math.min(h / Math.tan(CFG.sunEl), 9.5), 0.50, 0.40, vel, a.th);
  }
  addCard(x, y, z, len, wid, alpha, vel, th) {
    if (this.nCards >= MAXCARD) return;
    /* >>> CASSE l'ombre d'un objet cassé part avec lui */ if (this._obj === 0) return; if (this._obj) this.casse.carte(this._obj, this.nCards * 8); /* <<< CASSE */
    const i = this.nCards++ * 8, C = this.cards;
    C[i] = x; C[i + 1] = y; C[i + 2] = z; C[i + 3] = len; C[i + 4] = wid; C[i + 5] = alpha; C[i + 6] = vel; C[i + 7] = th;
  }

  genLeft(b) {
    const pal = this.palettes || { pastel: PASTEL, tower: TOWER, neon: NEON, awn: AWN };
    const rules = this.sceneCfg ? this.sceneCfg.rules : { qilouRatio: 0.68, towerRatio: 0.18, neonDensity: 1.0, stallDensity: 0.55 };
    const rng = mulberry32(b * 9973 + 17);
    const S0 = b * CFG.block, S1 = S0 + CFG.block;
    const dF = -14.2;
    let s = S0 + 1 + rng() * 3;
    for (let guard = 0; guard < 12; guard++) {
      let w = 15 + rng() * 14;
      if (s + w > S1 - 1) w = S1 - 1 - s;
      if (w < 11) break;
      const sc = s + w / 2;
      const cross = Math.round(sc / CFG.cross) * CFG.cross;
      if (Math.abs(sc - cross) < w / 2 + 9) { s += w + 2; continue; }
      const t = rng(), seed = rng();
      const col = pal.pastel[Math.floor(rng() * pal.pastel.length)];
      const acc = Math.floor(rng() * 6);
      const pale = col.map(c => lerp(c, 0.85, 0.45));
      const yc = this.curbH(sc);
      if (t < rules.qilouRatio) {
        // 岭南南洋骑楼：底层铺面退在 d = -14.2，二层以上前挑至 d = -8.95 形成骑楼走廊
        const floors = 3 + Math.floor(rng() * 3);
        const H = floors * 3.3 + 0.9, depth = 14 + rng() * 6;
        /* >>> CASSE */ this.objet('immeuble', sc, dF); /* <<< CASSE */
        this.addBox(sc, dF - depth / 2, 0, w, H, depth, 0, col, seed, floors, acc);
        /* >>> CASSE */ this.objet(); /* <<< CASSE */
        // 二至顶层前挑骑楼体量（不纳入 immeuble 墙体，玩家可冲入廊下）
        this.addBox(sc, -11.58, 3.45, w - 0.12, H - 3.45, 5.25, 0, col, (seed * 1.7 + 0.13) % 1, floors - 1, acc);
        this.addBox(sc, -11.58, 3.32, w, 0.22, 5.45, 6, WHITE, 0.5);
        for (let f = 1; f < floors; f++) this.addBox(sc, -8.84, f * 3.3 + 2.64, w - 0.6, 0.18, 0.36, 6, WHITE, 0.5);
        // 骑楼女儿墙山花装饰
        this.addBox(sc, -9.06, H, w * 0.38, 0.95, 0.28, 6, col, seed);
        this.addBox(sc, -9.06, H + 0.95, w * 0.18, 0.65, 0.28, 6, WHITE, seed);
        if (floors >= 3 && rng() < 0.55) {
          const nb = 1 + Math.floor(rng() * 2), iron = [0.05, 0.05, 0.055];
          for (let i = 0; i < nb; i++) {
            const bx = sc + (i - (nb - 1) / 2) * w * 0.45 + (rng() - 0.5) * 1.0;
            for (let f = 1; f < floors; f++) {
              const y = f * 3.3 + 0.62;
              this.addBox(bx, -8.62, y, 2.8, 0.12, 0.92, 6, WHITE, 0.5);
              this.addBox(bx, -8.18, y + 0.12, 2.8, 0.96, 0.04, 10, iron, 0.5);
              this.addBox(bx - 1.38, -8.62, y + 0.12, 0.04, 0.96, 0.92, 10, iron, 0.5);
              this.addBox(bx + 1.38, -8.62, y + 0.12, 0.04, 0.96, 0.92, 10, iron, 0.5);
            }
          }
        }
        // 可撞毁的骑楼方形立柱（沿 d = -9.25 排列）
        const nCol = Math.max(2, Math.round((w - 1.2) / 3.8));
        for (let ic = 0; ic <= nCol; ic++) {
          const px = s + 0.65 + ic * (w - 1.3) / nCol;
          /* >>> CASSE */ this.objet('pilier', px, -9.25); /* <<< CASSE */
          this.addBox(px, -9.25, yc, 0.56, 0.44, 0.56, 6, [0.36, 0.35, 0.33], 0.3);
          this.addBox(px, -9.25, yc + 0.44, 0.44, 2.88 - yc, 0.44, 6, pale, 0.4);
        }
        /* >>> CASSE */ this.objet(); /* <<< CASSE */
        // 港风悬挑霓虹大灯箱（垂直街道伸出，高低错落）与骑楼横匾灯箱
        const nSign = Math.max(0, Math.round((1 + Math.floor(rng() * 3)) * rules.neonDensity));
        for (let k = 0; k < nSign; k++) {
          const nc = pal.neon[Math.floor(rng() * pal.neon.length)];
          const sxp = s + 2.0 + (k + 0.5) * (w - 4.0) / nSign;
          const sy0 = 4.2 + rng() * Math.max(1.2, H - 6.8), sh = 1.0 + rng() * 1.9, sz = 1.8 + rng() * 1.5;
          /* >>> CASSE */ this.objet('neon', sxp, -8.8); /* <<< CASSE */
          this.addBox(sxp, -8.85 + sz * 0.42, sy0, 0.24, sh, sz, 5, nc, 0.3 + k * 0.23);
          this.addBox(sxp, -8.92 + sz * 0.2, sy0 + sh * 0.85, 0.06, 0.06, sz * 0.5, 6, [0.06, 0.06, 0.07], 0.2);
          this.addBox(sxp, -8.92 + sz * 0.2, sy0 + sh * 0.15, 0.06, 0.06, sz * 0.5, 6, [0.06, 0.06, 0.07], 0.2);
        }
        /* >>> CASSE */ this.objet('enseigne', sc, -8.85); /* <<< CASSE */
        if (rng() < 0.85) {
          const nc = pal.neon[Math.floor(rng() * pal.neon.length)];
          this.addBox(sc + (rng() - 0.5) * w * 0.3, -8.82, 3.50, Math.min(w * 0.65, 6.2), 0.78, 0.18, 5, nc.map(c => c * 0.85), rng());
        }
        /* >>> CASSE */ this.objet('auvent', sc, -8.7); /* <<< CASSE */
        if (rng() < 0.55) this.addBox(sc, -8.35, 2.75, w * 0.62, 0.12, 1.35, 8, pal.awn[Math.floor(rng() * pal.awn.length)], rng());
        /* >>> CASSE */ this.objet(); /* <<< CASSE */
        for (let i = 0; i < 2; i++) this.addBox(sc + (rng() - 0.5) * w * 0.6, dF - depth * (0.25 + rng() * 0.5), H, 1.2 + rng() * 1.6, 0.8 + rng() * 0.8, 1.2 + rng() * 1.4, 6, [0.36, 0.35, 0.33], rng());
        this.addBox(sc + (rng() - 0.5) * w * 0.5, dF - depth * 0.3, H + 0.5, 0.08, 3.8 + rng() * 2.5, 0.08, 6, [0.20, 0.20, 0.20], rng());
        if (rng() < 0.45) this.addBox(sc - w * 0.3, dF - depth * 0.5, H, 2.0, 1.9, 2.0, 6, [0.30, 0.25, 0.20], rng());
        // 骑楼廊下：广式大排档外摆或单车花箱
        if (rng() < rules.stallDensity) {
          const nt = Math.max(2, Math.floor((w - 3) / 3.8));
          for (let i = 0; i < nt; i++) {
            const ts = s + 1.8 + (i + 0.5) * (w - 3.6) / nt, td = -11.55 + (rng() - 0.5) * 0.6;
            /* >>> CASSE */ this.objet('table', ts, td); /* <<< CASSE */
            this.addBox(ts, td, yc, 0.92, 0.74, 0.92, 6, [0.22, 0.14, 0.09], 0.2);
            const scCol = i % 2 ? [0.58, 0.05, 0.05] : [0.05, 0.16, 0.52];
            for (const sg of [-1, 1]) {
              /* >>> CASSE */ this.objet('chaise', ts + sg * 0.75, td); /* <<< CASSE */
              this.addBox(ts + sg * 0.75, td, yc, 0.34, 0.46, 0.34, 6, scCol, 0.2);
              if (rng() < 0.72) this.addPerson(ts + sg * 0.76, td + 0.02, yc, 1.28 + rng() * 0.08, rng(), 0);
            }
          }
          /* >>> CASSE */ this.objet('bac', s + 0.8, -11.55); /* <<< CASSE */
          this.addBox(s + 0.8, -11.55, yc, 0.55, 0.90, 2.2, 7, col, rng());
          /* >>> CASSE */ this.objet('auventT', sc, -8.5); /* <<< CASSE */
          this.addBox(sc, -8.35, 2.55, w * 0.78, 0.12, 1.45, 8, AWN[Math.floor(rng() * AWN.length)], rng());
        } else {
          const nb = 2 + Math.floor(rng() * 3);
          /* >>> CASSE */ this.objet('velos', sc, -10.35); /* <<< CASSE */
          for (let i = 0; i < nb; i++) {
            const bs = sc + (i - (nb - 1) / 2) * 0.72;
            this.addBox(bs, -10.35, yc, 0.14, 0.76, 1.55, 10, [0.04, 0.06, 0.05], 0.3);
            this.addBox(bs, -9.85, yc + 0.76, 0.46, 0.06, 0.12, 6, [0.55, 0.55, 0.56], 0.3);
          }
        }
        /* >>> CASSE */ this.objet(); /* <<< CASSE */
      } else if (t < rules.qilouRatio + rules.towerRatio) {
        // 80-90年代沿江路白瓷砖/马赛克商业大厦与老牌宾馆（爱群大厦 / 广州宾馆风格）
        const floors = 8 + Math.floor(rng() * 7);
        const H = floors * 3.2 + 1.0, depth = 16 + rng() * 4;
        const c2 = [pal.pastel[5], pal.pastel[8], pal.pastel[0], pal.pastel[4], pal.pastel[6]][Math.floor(rng() * 5)];
        /* >>> CASSE */ this.objet('immeuble', sc, dF); /* <<< CASSE */
        this.addBox(sc, dF - depth / 2, 0, w, H, depth, 1, c2, seed, floors, acc);
        /* >>> CASSE */ this.objet(); /* <<< CASSE */
        for (let f = 1; f < floors; f++) {
          this.addBox(sc, dF + 0.58, f * 3.2 - 0.02, w - 0.6, 0.24, 1.2, 6, WHITE, 0.5);
          this.addBox(sc, dF + 1.16, f * 3.2 + 0.22, w - 0.6, 0.96, 0.04, 10, [0.05, 0.05, 0.055], 0.5);
        }
        this.addBox(sc - w * 0.18, dF - depth * 0.5, H, w * 0.32, 2.8, depth * 0.42, 6, c2, rng());
        // 楼顶巨型红字/金字霓虹招牌与钢桁架
        const rnc = rng() < 0.65 ? NEON[0] : NEON[1];
        this.addBox(sc, dF - 0.3, H, w * 0.68, 2.2, 0.12, 10, [0.08, 0.08, 0.09], 0.5);
        this.addBox(sc, dF - 0.1, H + 0.4, w * 0.64, 2.1, 0.24, 5, rnc, seed);
        /* >>> CASSE */ this.objet('marquise', sc, dF); /* <<< CASSE */
        this.addBox(sc, dF + 1.5, 3.1, w * 0.72, 0.30, 3.0, 6, WHITE, rng());
        /* >>> CASSE */ this.objet('enseigne', sc, dF); /* <<< CASSE */
        this.addBox(sc, dF + 3.05, 3.42, w * 0.55, 0.95, 0.20, 5, NEON[Math.floor(rng() * NEON.length)], seed);
        /* >>> CASSE */ this.objet(); /* <<< CASSE */
      } else {
        // 民国西洋新古典地标（粤海关“大钟楼” / 邮政大楼风格）
        const floors = 4, H = 14.8, depth = 18;
        const stone = [0.68, 0.64, 0.57];
        /* >>> CASSE */ this.objet('immeuble', sc, dF); /* <<< CASSE */
        this.addBox(sc, dF - depth / 2, 0, w, H, depth, 0, stone, seed, floors, 4);
        /* >>> CASSE */ this.objet(); /* <<< CASSE */
        // 大门柱廊
        const nPc = 4 + (w > 21 ? 2 : 0);
        for (let ic = 0; ic < nPc; ic++) {
          const px = sc + (ic - (nPc - 1) / 2) * (w * 0.78 / (nPc - 1));
          /* >>> CASSE */ this.objet('pilier', px, -10.5); /* <<< CASSE */
          this.addBox(px, -10.5, yc, 0.74, 0.70, 0.74, 6, [0.46, 0.44, 0.41], 0.2);
          this.addBox(px, -10.5, yc + 0.70, 0.60, 10.6 - yc, 0.60, 6, stone, 0.4);
        }
        /* >>> CASSE */ this.objet(); /* <<< CASSE */
        this.addBox(sc, -12.3, 11.3, w * 0.94, 0.90, 4.2, 6, stone, 0.4);
        this.addBox(sc, -12.3, H, w * 0.98, 0.55, 4.4, 6, WHITE, 0.5);
        // 粤海关式中央钟楼穹顶塔
        const tw = Math.min(5.2, w * 0.34);
        this.addBox(sc, dF - 2.6, H, tw, 5.4, tw, 6, stone, 0.5);
        this.addBox(sc, dF - 2.6, H + 5.4, tw * 1.08, 0.45, tw * 1.08, 6, WHITE, 0.5);
        this.addBox(sc, dF - 2.6 + tw * 0.51, H + 2.8, tw * 0.44, tw * 0.44, 0.14, 5, [0.95, 0.68, 0.24], 0.2);
        this.addBox(sc, dF - 2.6, H + 5.85, tw * 0.96, 3.6, tw * 0.96, 9, [0.16, 0.36, 0.30], 0.4);
      }
      if (rng() < 0.42) {
        const rv = rng(), isBanyan = rv >= 0.28;
        this.addPalm(s + w + 0.8, -13.4, yc, (6.0 + rng() * 4.0) * (isBanyan ? 0.76 : 1.0), rv * 6.283, (rng() - 0.5) * (isBanyan ? 0.25 : 0.5), (rng() - 0.5) * (isBanyan ? 0.25 : 0.5), isBanyan ? 0.85 : 0.8);
      }
      s += w + 1.2 + rng() * 3.2;
      if (s > S1 - 11) break;
    }
    // 第二、三排城市建筑天际线（90年代茶色玻璃幕墙大厦、白瓷砖宾馆大楼）
    const n2 = 1 + (rng() < 0.70 ? 1 : 0);
    for (let i = 0; i < n2; i++) {
      const sc = S0 + (i + 0.2 + rng() * 0.6) * CFG.block / n2;
      const floors = 14 + Math.floor(rng() * 19), style = rng() < 0.55 ? 2 : 3;
      const w = 22 + rng() * 14, depth = 20 + rng() * 6, H = floors * (style === 2 ? 3.6 : 3.3) + 2;
      const dC = -38 - rng() * 12 - depth / 2;
      this.addBox(sc, dC, 0, w, H, depth, style, style === 2 ? TOWER[Math.floor(rng() * TOWER.length)] : WHITE, rng(), floors, 0);
      this.addBox(sc, dC, H, w * 0.35, 3.5, depth * 0.4, 6, [0.42, 0.41, 0.39], rng());
      if (rng() < 0.6) this.addBox(sc, dC + depth * 0.45, H + 0.2, w * 0.55, 2.4, 0.3, 5, i % 2 ? NEON[0] : NEON[1], rng());
    }
    const n3 = 1 + (rng() < 0.55 ? 1 : 0);
    for (let i = 0; i < n3; i++) {
      const sc = S0 + rng() * CFG.block;
      const floors = 18 + Math.floor(rng() * 24), style = rng() < 0.6 ? 2 : 3;
      const w = 26 + rng() * 16, depth = 24 + rng() * 8, H = floors * 3.5 + 2;
      this.addBox(sc, -95 - rng() * 110, 0, w, H, depth, style, style === 2 ? TOWER[Math.floor(rng() * TOWER.length)] : WHITE, rng(), floors, 0);
    }
    // 咪表、消防栓、路边铁马护栏、红绿灯
    for (let s2 = Math.ceil(S0 / 8) * 8; s2 < S1; s2 += 8) {
      const cs = Math.abs(((s2 + 240) % 480 + 480) % 480 - 240);
      if (cs < 11) continue;
      const y = this.curbH(s2);
      /* >>> CASSE */ this.objet('parcmetre', s2 + 2, -8.18); /* <<< CASSE */
      this.addBox(s2 + 2, -8.18, y, 0.07, 1.12, 0.07, 6, [0.07, 0.075, 0.08], 0.3);
      this.addBox(s2 + 2, -8.18, y + 1.12, 0.17, 0.24, 0.13, 6, [0.22, 0.23, 0.24], 0.3);
      /* >>> CASSE */ this.objet('borne', s2 + 5, -8.35); /* <<< CASSE */
      if (((s2 / 8) % 7 + 7) % 7 === 3) this.addBox(s2 + 5, -8.35, y, 0.26, 0.64, 0.26, 6, [0.48, 0.04, 0.03], 0.3);
      if (((s2 / 8) % 3 + 3) % 3 === 1) {
        /* >>> CASSE */ this.objet('barriere', s2 + 4, -7.92); /* <<< CASSE */
        this.addBox(s2 + 4, -7.92, y, 3.6, 0.92, 0.06, 10, [0.76, 0.76, 0.74], 0.3);
        this.addBox(s2 + 4, -7.92, y + 0.88, 3.6, 0.07, 0.08, 6, [0.65, 0.20, 0.06], 0.3);
      }
    }
    /* >>> CASSE */ this.objet(); /* <<< CASSE */
    const crossS = Math.round((S0 + 60) / CFG.cross) * CFG.cross;
    if (crossS >= S0 && crossS < S1) {
      for (const side of [-1, 1]) {
        const sp = crossS + 8.6 * side * -1;
        /* >>> CASSE */ this.objet('feu', sp, 8.45 * side); /* <<< CASSE */
        this.addBox(sp, 8.45 * side, 0.16 * (side > 0 ? 1 : 0), 0.20, 6.3, 0.20, 6, [0.07, 0.075, 0.08], 0.2);
        this.addBox(sp, 4.85 * side, 6.05, 0.14, 0.14, 7.2, 6, [0.07, 0.075, 0.08], 0.2);
        for (const dd of [5.5, 1.9]) {
          this.addBox(sp, dd * side, 5.05, 0.30, 1.0, 0.34, 6, [0.035, 0.035, 0.035], 0.2);
          this.addBox(sp + 0.17 * side, dd * side, 5.12, 0.04, 0.20, 0.20, 5, [0.10, 1.0, 0.45], 0.2, 1);
        }
      }
      /* >>> CASSE */ this.objet(); /* <<< CASSE */
    }
    // 90年代广州公交候车亭（每240米）、中国邮政绿色邮筒
    if (((b % 2) + 2) % 2 === 1) {
      const s2 = S0 + 30, y = this.curbH(s2);
      /* >>> CASSE */ this.objet('abribus', s2, -8.8); /* <<< CASSE */
      for (const o of [-2.0, 2.0]) this.addBox(s2 + o, -8.5, y, 0.08, 2.4, 0.08, 6, [0.08, 0.26, 0.14], 0.2);
      this.addBox(s2, -8.7, y + 2.4, 4.5, 0.12, 1.6, 6, [0.06, 0.28, 0.15], 0.2);
      this.addBox(s2, -9.25, y + 0.3, 4.2, 2.0, 0.05, 11, [0.3, 0.35, 0.36], 0.2);
      this.addBox(s2 - 2.1, -8.7, y + 0.4, 0.22, 1.8, 1.1, 5, [0.95, 0.65, 0.18], 0.3);
      this.addBox(s2, -9.0, y, 2.6, 0.45, 0.40, 6, WOOD, 0.3);
      this.addPerson(s2 - 0.6, -8.7, y, 1.7, 0.31 + (b % 7) * 0.09, 0);
      this.addPerson(s2 + 1.1, -8.55, y, 1.62, 0.77 - (b % 5) * 0.11, 0);
    }
    /* >>> CASSE */ this.objet('boiteLettres', S0 + 77, -8.5); /* <<< CASSE */
    if (((b % 3) + 3) % 3 === 0) this.addBox(S0 + 77, -8.5, this.curbH(S0 + 77), 0.52, 1.18, 0.52, 6, [0.02, 0.22, 0.08], 0.3);
    // 沿江路北侧双臂路灯
    for (let s2 = Math.ceil(S0 / 40) * 40; s2 < S1; s2 += 40) {
      const cs = Math.abs(((s2 + 240) % 480 + 480) % 480 - 240);
      if (cs < 12) continue;
      /* >>> CASSE */ this.objet('lampadaire', s2 + 6, -8.35); /* <<< CASSE */
      this.addBox(s2 + 6, -8.35, this.curbH(s2), 0.16, 7.6, 0.16, 6, [0.08, 0.09, 0.09], 0.3);
      this.addBox(s2 + 6, -7.45, this.curbH(s2) + 7.5, 0.12, 0.12, 2.0, 6, [0.08, 0.09, 0.09], 0.3);
      this.addBox(s2 + 6, -6.55, this.curbH(s2) + 7.38, 0.34, 0.14, 0.60, 5, [0.85, 0.68, 0.38], 0.3);
    }
    /* >>> CASSE */ this.objet(); /* <<< CASSE */
  }

  genRight(b) {
    const rng = mulberry32(b * 7127 + 5);
    const S0 = b * CFG.block;
    const hasFerry = ((b % 3) + 3) % 3 === 1 && jctDist(S0 + 54) > 30;
    const hasGrand = ((b % 10) + 10) % 10 === 4;
    // 沿江长堤可撞毁花岗岩麻石栏杆（d = 19.36）
    for (let i = 0; i < 10; i++) {
      const sSeg = S0 + i * 12 + 6;
      if (jctDist(sSeg) < 13) continue;
      if (hasFerry && Math.abs(sSeg - (S0 + 54)) < 7) continue;
      if (hasGrand && Math.abs(sSeg - (S0 + 60)) < 7) continue;
      /* >>> CASSE */ this.objet('rembarde', sSeg, 19.36); /* <<< CASSE */
      this.addBox(sSeg, 19.36, 0.16, 11.6, 0.22, 0.34, 6, [0.48, 0.46, 0.43], 0.3 + i * 0.05);
      this.addBox(sSeg, 19.36, 0.38, 11.4, 0.68, 0.18, 10, [0.56, 0.54, 0.50], 0.4);
      this.addBox(sSeg, 19.36, 1.06, 11.6, 0.12, 0.32, 6, [0.58, 0.56, 0.52], 0.4);
      this.addBox(sSeg - 5.75, 19.36, 0.16, 0.38, 1.14, 0.38, 6, [0.52, 0.50, 0.47], 0.3);
      this.addBox(sSeg, 19.36, 0.16, 0.36, 1.10, 0.36, 6, [0.52, 0.50, 0.47], 0.3);
    }
    // 沿江路标志性五球铸铁玉兰华灯（6盏/街区）
    for (let i = 0; i < 6; i++) {
      const s = S0 + i * 20 + 10;
      if (jctDist(s) < 13) continue;
      /* >>> CASSE */ this.objet('lampe', s, 18.70); /* <<< CASSE */
      this.addBox(s, 18.70, 0.16, 0.36, 0.55, 0.36, 6, [0.06, 0.07, 0.065], 0.3);
      this.addBox(s, 18.70, 0.71, 0.14, 3.85, 0.14, 6, [0.06, 0.07, 0.065], 0.3);
      this.addBox(s, 18.70, 3.92, 0.90, 0.08, 0.90, 6, [0.06, 0.07, 0.065], 0.3);
      this.addBox(s, 18.70, 4.55, 0.36, 0.40, 0.36, 5, [0.92, 0.76, 0.46], 0.3);
      for (const [os, od] of [[-0.44, 0], [0.44, 0], [0, -0.44], [0, 0.44]]) {
        this.addBox(s + os, 18.70 + od, 4.00, 0.28, 0.32, 0.28, 5, [0.90, 0.72, 0.42], 0.3);
      }
    }
    // 长堤麻石长凳与果皮箱
    for (let i = 0; i < 3; i++) {
      const s = S0 + 14 + i * 38 + rng() * 8;
      if (jctDist(s) < 13) continue;
      /* >>> CASSE */ this.objet('banc', s, 17.85); /* <<< CASSE */
      this.addBox(s, 17.85, 0.16, 1.9, 0.44, 0.50, 6, [0.54, 0.52, 0.49], rng());
      this.addBox(s, 18.08, 0.16, 1.9, 0.88, 0.08, 6, [0.50, 0.48, 0.45], rng());
      /* >>> CASSE */ this.objet('corbeille', s + 2.2, 17.85); /* <<< CASSE */
      if (rng() < 0.7) this.addBox(s + 2.2, 17.85, 0.16, 0.48, 0.86, 0.48, 6, [0.05, 0.24, 0.12], rng());
    }
    // 报刊冷饮士多亭（奇数街区）
    /* >>> CASSE */ this.objet(); /* <<< CASSE */
    if (((b % 2) + 2) % 2 === 1) {
      const k = Math.round((S0 + 60) / CFG.palmB.sp), s = k * CFG.palmB.sp + CFG.palmB.sp / 2;
      if (jctDist(s) > 15) {
        const ac = AWN[Math.floor(rng() * AWN.length)];
        /* >>> CASSE */ this.objet('kiosque', s, 16.8); /* <<< CASSE */
        this.addBox(s, 16.8, 0.16, 3.4, 2.45, 2.3, 6, [0.10, 0.34, 0.20], 0.6);
        this.addBox(s, 16.8, 2.61, 3.9, 0.28, 2.8, 9, [0.08, 0.30, 0.18], 0.5);
        this.addBox(s, 15.15, 2.15, 3.4, 0.10, 1.2, 8, ac, 0.4);
        this.addBox(s, 15.65, 2.50, 2.4, 0.52, 0.14, 5, NEON[0], 0.4);
        this.addBox(s, 15.62, 1.02, 3.0, 0.08, 0.48, 6, WOOD, 0.4);
      }
    }
    // 长堤单车停放排
    if (rng() < 0.7) {
      const s = S0 + 24 + rng() * 68;
      if (jctDist(s) > 14) {
        /* >>> CASSE */ this.objet('velos', s, 10.7); /* <<< CASSE */
        for (let i = 0; i < 5; i++) {
          this.addBox(s - 1.4 + i * 0.7, 10.7, 0.16, 0.14, 0.76, 1.55, 10, [0.04, 0.06, 0.05], 0.3);
          this.addBox(s - 1.4 + i * 0.7, 10.2, 0.92, 0.46, 0.06, 0.12, 6, [0.55, 0.55, 0.56], 0.3);
        }
      }
    }
    /* >>> CASSE */ this.objet(); /* <<< CASSE */
    // 珠江轮渡码头（每3个街区一座）
    if (hasFerry) {
      const s = S0 + 54;
      this.addBox(s, 27.0, -0.35, 8.0, 0.51, 15.0, 6, [0.36, 0.35, 0.33], 0.4);
      for (const o of [-3.4, 3.4]) for (const d of [22, 32]) this.addBox(s + o, d, -3.2, 0.38, 2.9, 0.38, 6, [0.22, 0.21, 0.20], 0.3);
      for (const o of [-3.7, 3.7]) this.addBox(s + o, 31.2, 0.16, 0.24, 2.8, 6.4, 6, WHITE, 0.4);
      this.addBox(s, 31.2, 2.96, 8.4, 1.35, 7.2, 9, [0.08, 0.34, 0.20], 0.5);
      this.addBox(s, 27.9, 2.45, 4.2, 0.55, 0.16, 5, NEON[0], 0.4);
      for (let i = 0; i < 4; i++) this.addPerson(s - 2.1 + i * 1.4, 29.5 + rng() * 3, 0.16, 1.60 + rng() * 0.25, rng(), 0);
    }
    // 珠江江面船只：双层客轮 / 夜游画舫 & 运砂驳船
    const sShip = S0 + 25 + rng() * 70;
    if (jctDist(sShip) > 28) {
      if (b % 2 === 0) {
        const d = 44 + rng() * 42;
        this.addBox(sShip, d, -1.92, 21.0, 1.25, 5.4, 6, WHITE, 0.4);
        this.addBox(sShip, d, -0.95, 21.3, 0.35, 5.55, 6, [0.58, 0.06, 0.05], 0.4);
        this.addBox(sShip, d, -0.67, 14.5, 1.9, 4.4, 6, WHITE, 0.4);
        this.addBox(sShip, d, -0.15, 13.0, 0.95, 4.48, 5, [0.85, 0.62, 0.26], 0.4);
        this.addBox(sShip, d, 1.23, 12.0, 1.6, 4.0, 6, WHITE, 0.4);
        this.addBox(sShip, d, 1.65, 10.6, 0.78, 4.08, 5, [0.85, 0.62, 0.26], 0.4);
        this.addBox(sShip, d, 2.83, 13.4, 0.85, 4.6, 9, [0.08, 0.34, 0.20], 0.5);
        this.addBox(sShip - 4.5, d, 3.2, 1.0, 1.6, 1.0, 6, [0.65, 0.10, 0.06], 0.3);
      } else {
        const d = 88 + rng() * 82;
        this.addBox(sShip, d, -1.92, 22.0, 1.05, 5.0, 6, [0.16, 0.14, 0.13], 0.4);
        this.addBox(sShip + 1.5, d, -0.87, 13.0, 1.55, 3.8, 9, [0.42, 0.34, 0.22], 0.5);
        this.addBox(sShip - 7.8, d, -0.87, 3.4, 2.4, 3.4, 6, WHITE, 0.4);
        this.addBox(sShip - 7.8, d, 0.65, 3.48, 0.75, 3.48, 5, [0.85, 0.62, 0.26], 0.4);
      }
    }
    // >>> CARREFOUR 海珠桥式灰黑钢桁架跨江大桥（每 960m 十字路口可驶入）
    if (((b % 8) + 8) % 8 === 0 && b >= 8) {
      const s = S0, L = 124, d0 = 19.2, dm = d0 + L / 2, gris = [0.105, 0.100, 0.096], steel = [0.095, 0.10, 0.11];
      this._jetee = true;
      this.addBox(s, dm, -0.42, 10.6, 0.42, L, 6, gris, 0.35);
      for (const o of [-5.15, 5.15]) {
        this.addBox(s + o, dm, 0.0, 0.30, 0.14, L, 6, [0.46, 0.44, 0.41], 0.4);
        this.addBox(s + o, dm, 0.14, 0.05, 0.95, L, 10, [0.78, 0.77, 0.73], 0.5);
      }
      for (let i = 0; i < 9; i++) for (const o of [-4.5, 4.5]) this.addBox(s + o, 30 + i * 14, -3.6, 0.42, 3.2, 0.42, 6, [0.22, 0.20, 0.18], 0.3);
      // 灰黑钢桁架门架与拱顶横梁
      for (let i = 0; i <= 8; i++) {
        const d = d0 + i * (L / 8), t = Math.sin(Math.PI * i / 8), th = 6.2 + 3.2 * t;
        for (const o of [-5.25, 5.25]) this.addBox(s + o, d, 0.0, 0.38, th, 0.38, 6, steel, 0.3);
        this.addBox(s, d, th - 0.4, 10.9, 0.45, 0.42, 6, steel, 0.3);
        if (i < 8) {
          const dn = d0 + (i + 0.5) * (L / 8), tn = Math.sin(Math.PI * (i + 0.5) / 8), thn = 6.2 + 3.2 * tn;
          for (const o of [-5.25, 5.25]) this.addBox(s + o, dn, thn - 0.35, 0.34, 0.34, L / 8, 6, steel, 0.3);
        }
      }
      for (let i = 0; i < 6; i++) {
        const o = i % 2 ? -4.85 : 4.85, d = 30 + i * 20;
        /* >>> CASSE */ this.objet('lampe', s + o, d); /* <<< CASSE */
        this.addBox(s + o, d, 0.14, 0.10, 4.4, 0.10, 6, steel, 0.3);
        this.addBox(s + o * 0.94, d, 4.5, 0.34, 0.30, 0.34, 5, [0.90, 0.72, 0.40], 0.3);
      }
      /* >>> CASSE */ this.objet(); /* <<< CASSE */
      for (let i = 0; i < 20; i++) this.addBox(s, 24 + i * 6, 0.0, 0.12, 0.012, 2.6, 6, [0.50, 0.49, 0.46], 0.4);
      const de = d0 + L + 11;
      this.addBox(s, de, -0.42, 30, 0.42, 22, 6, gris, 0.35);
      for (const [o, q] of [[-13, -9], [13, -9], [-13, 9], [13, 9], [0, 9]]) this.addBox(s + o, de + q, -3.8, 0.5, 3.4, 0.5, 6, [0.22, 0.20, 0.18], 0.3);
      for (const o of [-14.9, 14.9]) this.addBox(s + o, de, 0.0, 0.05, 1.0, 22, 10, [0.78, 0.77, 0.73], 0.5);
      this.addBox(s, de + 10.9, 0.0, 30, 1.0, 0.05, 10, [0.78, 0.77, 0.73], 0.5);
      for (const o of [-10.2, 10.2]) this.addBox(s + o, de - 10.9, 0.0, 9.4, 1.0, 0.05, 10, [0.78, 0.77, 0.73], 0.5);
      this.addBox(s, de + 5.5, 0.0, 12, 3.4, 7, 6, WHITE, 0.6);
      this.addBox(s, de + 5.5, 3.4, 14, 1.9, 9, 9, [0.08, 0.34, 0.20], 0.5);
      this.addBox(s, de + 1.9, 2.5, 12.4, 0.10, 1.6, 8, AWN[((b % 4) + 4) % 4], 0.4);
      for (let i = 0; i < 4; i++) this.addPerson(s - 9 + i * 6 + rng() * 2, de - 6 + rng() * 3, 0.0, 1.6 + rng() * 0.25, rng(), 0);
      this._jetee = false;
    }
    // <<< CARREFOUR
    // 天字码头式重檐绿琉璃瓦江心大码头（每 1200 m，可驶入）
    if (hasGrand) {
      const s = S0 + 60;
      this.addBox(s, 35.8, -0.35, 9.0, 0.51, 32.5, 6, [0.36, 0.35, 0.33], 0.4);
      for (let i = 0; i < 4; i++) for (const o of [-3.9, 3.9]) this.addBox(s + o, 24 + i * 8, -3.2, 0.42, 3.0, 0.42, 6, [0.22, 0.20, 0.18], 0.3);
      for (const o of [-4.45, 4.45]) this.addBox(s + o, 35.8, 0.16, 0.05, 1.0, 32.5, 10, [0.75, 0.74, 0.70], 0.5);
      for (const o of [-3.6, 3.6]) for (const d of [42.5, 49.5]) this.addBox(s + o, d, 0.16, 0.34, 3.4, 0.34, 6, [0.58, 0.08, 0.06], 0.3);
      this.addBox(s, 46.0, 3.56, 10.6, 1.7, 10.6, 9, [0.06, 0.32, 0.18], 0.5);
      this.addBox(s, 46.0, 4.86, 7.6, 1.6, 7.6, 9, [0.06, 0.32, 0.18], 0.5);
      this.addBox(s, 41.2, 2.85, 4.8, 0.65, 0.18, 5, NEON[1], 0.4);
      for (let i = 0; i < 5; i++) this.addPerson(s + (rng() - 0.5) * 6.0, 26 + rng() * 20, 0.16, 1.58 + rng() * 0.3, rng(), 0);
    }
    // 珠江南岸（海珠区/河南滨江路）防洪堤与90年代对岸楼群剪影（d = 285 .. 450 m）
    this.addBox(S0 + 60, 285, -1.95, 121, 3.0, 8, 6, [0.28, 0.27, 0.26], 0.3);
    const nOpp = 3 + Math.floor(rng() * 3);
    for (let i = 0; i < nOpp; i++) {
      const sc = S0 + (i + 0.5) * (CFG.block / nOpp) + (rng() - 0.5) * 8;
      const w = 18 + rng() * 18, depth = 18 + rng() * 10, d = 304 + rng() * 135;
      const st = rng() < 0.22 ? 0 : rng() < 0.55 ? 1 : rng() < 0.8 ? 3 : 2;
      const fl = st === 0 ? 3 + Math.floor(rng() * 3) : 9 + Math.floor(rng() * 16);
      const H = fl * 3.3 + 2;
      const col = st === 0 ? [0.46, 0.22, 0.16] : st === 2 ? TOWER[Math.floor(rng() * TOWER.length)] : PASTEL[Math.floor(rng() * PASTEL.length)];
      this.addBox(sc, d, 0, w, H, depth, st, col, rng(), fl, 0);
      if (st === 0 && rng() < 0.65) this.addBox(sc + w * 0.3, d + 2, H, 1.4, 14 + rng() * 8, 1.4, 6, [0.36, 0.20, 0.16], 0.4);
      else if (rng() < 0.4) this.addBox(sc, d - depth * 0.48, H + 0.2, w * 0.5, 1.8, 0.3, 5, i % 2 ? NEON[0] : NEON[1], rng());
    }
  }

  genPeople(time) {
    const G = 2400;
    this.pietons.length = 0; this._tGen = time;
    /* >>> CASSE */ this._gp = true; this._obj = null; /* <<< CASSE */
    const g0 = Math.floor(this.sStart / G), g1 = Math.floor(this.sEnd / G);
    for (let g = g0; g <= g1; g++) {
      const rng = mulberry32(g * 331 + 7);
      for (let i = 0; i < 560; i++) {
        const { u0, zone, seed, h, sp, lat } = pedestrianSample(rng, G);
        const s = g * G + (((u0 + sp * time) % G) + G) % G;
        if (s < this.sStart + 2 || s > this.sEnd - 2) continue;
        const duo = seed > 0.55;
        if (zone < 0.44) {
          // 骑楼廊下人行道（避开 -9.25 骑楼柱与 -14.2 墙面）
          const dd = -(9.7 + lat * 3.1), k = g * 8192 + i * 4;
          this.addPieton(k, s, dd, this.curbH(s), h, seed, sp);
          if (duo) this.addPieton(k + 1, s + 0.2, dd - 0.62, this.curbH(s), 1.56 + seed * 0.3, seed * 0.77 + 0.11, sp);
        } else {
          // 沿江长堤亲水步道
          const dd = 10.4 + lat * 7.6, k = g * 8192 + i * 4;
          this.addPieton(k, s, dd, this.sol(s, dd), h, seed, sp);
          if (duo) this.addPieton(k + 1, s - 0.15, dd + 0.64, this.sol(s, dd + 0.64), 1.56 + seed * 0.3, seed * 0.77 + 0.11, sp);
          if (seed > 0.86) this.addPieton(k + 2, s + 0.3, dd + 1.25, this.sol(s, dd + 1.25), 1.30 + seed * 0.3, seed * 0.53 + 0.2, sp);
        }
      }
    }
    /* >>> CASSE les personnes posées par le décor, à chaque reconstruction */ if (this.casse) this.casse.occupants(); this._gp = false; /* <<< CASSE */
  }

  // voitures garées le long du trottoir côté ville, toujours aux mêmes places
  parkedNear(out) {
    if (this.flow) { out.length = 0; return out; }
    const p = this.p;
    out.length = 0;
    for (let k = Math.floor((p.s - 40) / 6.6); k <= Math.floor((p.s + 1460) / 6.6); k++) {
      if (hashN(k * 3.17 + 11) > 0.55) continue;
      const s = k * 6.6 + 3.3;
      // >>> CRASH voiture garée arrachée de sa place
      if (this.crash && this.crash.parkedGone.has(k)) continue;
      // <<< CRASH
      if (Math.abs(((s + 240) % 480 + 480) % 480 - 240) < 13) continue;
      const c0 = pickCar(hashN(k * 5.1), hashN(k * 7.7));
      out.push({ s, d: -6.40 + (hashN(k * 1.3) - 0.5) * 0.18, paint: c0.paint, shape: c0.shape });
    }
    return out;
  }

  // 只读注入车辆运行时配置（ADR-0003 零循环依赖）
  applyVehicleConfig(cfg) {
    this.vehCfg = cfg || null;
    this.vmax = (cfg && cfg.vmaxMs) ? cfg.vmaxMs : 44;
  }

  // --- voiture du joueur ---
  step(dt, input) {
    const p = this.p, a = this.road.at(p.s, this._a);
    const safeDt = Math.max(dt, 1e-4);
    // >>> CRASH voiture en perdition : c'est le module crash qui la déplace
    if (this.crash && this.crash.playerDyn) { this.stepTraffic(dt); this.stepCross(dt); this.stepRagdolls(dt); return; }
    // <<< CRASH
    const cfg = this.vehCfg;
    const cruise = this.cruise || 21;
    const vmax = this.vmax = (cfg && cfg.vmaxMs) ? cfg.vmaxMs : 44;
    const accelMult = (cfg && cfg.accelMult) ? cfg.accelMult : 1.0;
    const handlingMult = (cfg && cfg.handlingMult) ? cfg.handlingMult : 1.0;
    let acc;
    if (input.brake > 0) acc = -30 * (0.9 + 0.1 * handlingMult) * input.brake;
    else if (input.gas > 0) acc = 15.5 * accelMult * (1 - Math.pow(Math.min(p.v, vmax) / vmax, 2.1)) * input.gas;
    else acc = clamp((cruise - p.v) * 0.55, -3.5, 3.0);
    const v0 = p.v;
    p.v = Math.max(0, p.v + acc * dt);
    // >>> CRASH
    const vLibre = p.v;
    // <<< CRASH
    // circulation : on suit la voiture de devant au lieu de la percuter, et on ne se rabat pas sur une voiture
    let bloqueG = 1.05, bloqueD = 6.5, suit = false, sLimite = 1e12, vLimite = 0;
    for (const c of this.traffic) {
      if (c.dir < 0 || c.exiting) continue;
      const ds = c.s - p.s, dd = c.d - p.d;
      if (Math.abs(dd) < 1.92 && ds > 0 && ds < 70) {
        const gap = ds - 4.95;
        const vmaxF = Math.max(0, c.cur + Math.max(gap, 0) * 0.85 - (gap < 0.3 ? 3 : 0));
        if (p.v > vmaxF) { p.v = Math.max(vmaxF, p.v - 34 * dt); suit = true; }
        if (c.s - 4.96 < sLimite) { sLimite = c.s - 4.96; vLimite = c.cur; }
      }
      const marge = 5.4 + Math.max(0, p.v - c.cur) * 0.42;
      if (ds > -5.4 && ds < marge && Math.abs(dd) > 1.2) { if (dd > 0) bloqueD = Math.min(bloqueD, c.d - 2.02); else bloqueG = Math.max(bloqueG, c.d + 2.02); }
    }
    if (bloqueG > bloqueD) { bloqueG = Math.min(bloqueG, p.d); bloqueD = Math.max(bloqueD, p.d); }
    // >>> CRASH en mode crash, plus d'assistance : on peut percuter, et franchir la ligne jaune
    if (this.crash && this.crash.on) { p.v = vLibre; bloqueG = -6.5; bloqueD = 6.5; suit = false; sLimite = 1e12; }
    // <<< CRASH
    // >>> CASSE en mode crash on roule partout (trottoir, promenade, plage, jetées) : plus de couloir, les murs et le terrain sont l'affaire de casse.js
    const libre = this.casse && this.casse.libre;
    if (libre) { bloqueG = -1e6; bloqueD = 1e6; }
    // <<< CASSE
    p.acc += (acc - p.acc) * (1 - Math.exp(-dt * 6));
    const ralentit = (p.v - v0) / safeDt < -3.0;
    p.brake += ((input.brake > 0 || ralentit ? 1 : 0) - p.brake) * (1 - Math.exp(-dt * 14));
    p.steer += (input.steer - p.steer) * (1 - Math.exp(-dt * (7.2 * Math.sqrt(handlingMult))));
    // >>> AGILITÉ en mode crash, la voiture change de file bien plus vite (on se sentait « bloqué dans certaines lignes »)
    const vif = this.crash && this.crash.on;
    const latMax = (vif ? Math.min(9.4, 1.8 + p.v * 0.24) : Math.min(5.4, 1.3 + p.v * 0.16)) * handlingMult;
    // <<< AGILITÉ
    const yawMax = Math.asin(Math.min(0.32, latMax / Math.max(p.v, 3)));
    let yawT = p.steer * yawMax * Math.min(1, p.v / 3);
    // >>> CASSE volant tenu hors de la chaussée (ou à un carrefour) : la voiture braque bien plus, pour aller vers la mer ou s'engager sur une jetée
    if (libre) yawT = this.casse.lacet(yawT, yawMax, dt);
    // <<< CASSE
    const lo = bloqueG, hi = bloqueD, marge = 1.4;
    if (yawT > 0) yawT *= clamp((hi - p.d) / marge, 0, 1);
    if (yawT < 0) yawT *= clamp((p.d - lo) / marge, 0, 1);
    const yaw0 = p.yaw;
    p.yaw += (yawT - p.yaw) * (1 - Math.exp(-dt * (vif ? 5.8 * handlingMult : 3.5 * handlingMult)));
    const yr = (p.yaw - yaw0) / safeDt;
    p.d = clamp(p.d + p.v * Math.sin(p.yaw) * dt, Math.min(lo, p.d), Math.max(hi, p.d));
    // >>> CARREFOUR dans la grande courbe, la voiture tire vers l'extérieur : il faut la tenir
    { const kx = Math.sign(a.k) * Math.max(0, Math.abs(a.k) - 0.0031); p.derive = clamp(-p.v * p.v * kx * (0.40 / handlingMult), -4.2, 4.2); p.d = clamp(p.d + p.derive * dt, Math.min(lo, p.d), Math.max(hi, p.d)); }
    // <<< CARREFOUR
    p.s += p.v * Math.cos(p.yaw) * dt / Math.max(0.5, 1 - a.k * clamp(p.d, -22, 22));
    if (p.s > sLimite && p.s - sLimite < 3.0) { p.s = Math.max(sLimite, p.s - p.v * dt); p.v = Math.min(p.v, vLimite); }
    p.scrape = 0;
    const alat = p.v * yr + p.v * p.v * a.k;
    p.alat += (alat - p.alat) * (1 - Math.exp(-dt * 7));
    p.roll += (clamp(p.alat * 0.0055, -0.05, 0.05) - p.roll) * (1 - Math.exp(-dt * 6));
    p.pitch += (clamp(-p.acc * 0.0026, -0.042, 0.05) - p.pitch) * (1 - Math.exp(-dt * 6));
    p.wheel += p.v / 0.335 * dt;
    if (this.routeSource) {
      this.routeSource.step?.(this, dt);
      if (this.flow) this.stepTraffic(dt);
    } else {
      this.stepTraffic(dt);
      this.stepCross(dt);
    }
    this.stepRagdolls(dt);
  }

  // >>> CARREFOUR
  // État des feux du carrefour j : bd pour le boulevard, tr pour la rue transversale (0 rouge, 1 orange, 2 vert).
  // Hors mode crash, le joueur a l'onde verte : le boulevard passe au vert à son approche et la traversée attend.
  feu(j) {
    const p = this.p, S = j * JCT, libre = this.crash && this.crash.on;
    if (!libre && p.s > S - Math.max(150, p.v * 7) && p.s < S + 16) return FEU_VERT;
    const x = ((this.tFeu + j * 7.3) % 26 + 26) % 26;
    this._feu.bd = x < 12 ? 2 : x < 14.2 ? 1 : 0;
    this._feu.tr = x >= 15.4 && x < 22.6 ? 2 : (x >= 22.6 && x < 24.8 ? 1 : 0);
    return this._feu;
  }
  // Voitures qui traversent le boulevard, de la rue de la ville à la jetée et retour. s fixe (une voie par sens), d qui avance.
  stepCross(dt) {
    if (this.flow) { this.tFeu += dt; return; }
    const p = this.p, X = this.cross, rng = this.xrng;
    this.tFeu += dt;
    const j0 = Math.max(1, Math.floor((p.s - 160) / JCT) + 1), j1 = Math.floor((p.s + 900) / JCT);
    const epaves = this.crash ? this.crash.bodies : null;
    for (let i = X.length - 1; i >= 0; i--) {
      const c = X[i];
      if (c.body) { if (!epaves || epaves.indexOf(c.body) < 0) X.splice(i, 1); }
      else if (c.j < j0 || c.j > j1 || (c.dir > 0 ? c.d > 152 : c.d < -96)) X.splice(i, 1);
    }
    for (let j = j0; j <= j1; j++) for (const dir of [1, -1]) {
      const depart = dir > 0 ? -95 : 150;
      let n = 0, proche = 1e9;
      for (const c of X) if (c.j === j && c.dir === dir) { n++; proche = Math.min(proche, Math.abs(c.d - depart)); }
      if (n < 6 && proche > 15 && rng() < dt * 0.6) {
        const v = this.crash && this.crash.on ? 12.5 + rng() * 6 : 9.5 + rng() * 4;
        const c0 = pickCar(rng(), rng());
        X.push({ j, dir, s: j * JCT - 1.75 * dir, d: depart, v, cur: v, yaw: dir > 0 ? Math.PI / 2 : -Math.PI / 2, paint: c0.paint, shape: c0.shape, wheel: 0, cross: 1 });
      }
    }
    for (const c of X) {
      if (c.body) continue;
      let lead = 1e9, vLead = c.v;
      for (const o of X) { if (o === c || o.j !== c.j || o.dir !== c.dir) continue; const g = (o.d - c.d) * c.dir; if (g > 0 && g < lead) { lead = g; vLead = o.cur; } }
      // ligne d'arrêt avant le boulevard : feu, et hors mode crash on laisse toujours passer le joueur
      const g = (-9.6 * c.dir - c.d) * c.dir;
      if (g > -0.5 && g < 60) {
        const S = c.j * JCT, e = this.feu(c.j).tr, libre = this.crash && this.crash.on;
        const joueur = !libre && p.s > S - Math.max(90, p.v * 6) && p.s < S + 14;
        if ((e !== 2 && !(e === 1 && g < 4)) || joueur) { if (g + 7.5 < lead) { lead = Math.max(0.01, g + 7.5); vLead = 0; } }
      }
      // une épave ou la voiture du joueur en travers de la voie : on freine
      // >>> CARAMBOLAGE ceux qui traversent ne s'arrêtent plus net devant une épave : ils la voient plus ou moins tard (crash.attention)
      // et freinent comme ils peuvent ; celui qui n'a pas le temps la percute
      let epave = false;
      const cur0 = c.cur;
      if (epaves && this.crash.on) {
        const obst = (b) => {
          const g2 = (b.d - c.d) * c.dir;
          if (g2 > 1 && g2 < 60 && g2 < lead && Math.abs(b.cs - c.s) < 0.9 + b.eL && this.crash.attention(c, g2, b.vd * c.dir)) { lead = g2; vLead = 0; epave = true; }
        };
        for (const b of epaves) obst(b);
        if (this.crash.playerDyn) obst(this.crash.pb);
      }
      const cible = lead < 45 ? Math.min(c.v, Math.max(0, vLead + (lead - 7.5) * 0.7)) : c.v;
      c.cur += (cible - c.cur) * (1 - Math.exp(-dt * 2.2));
      if (epave) c.cur = Math.max(c.cur, cur0 - (c.dec || 8.5) * dt, 0);
      else if (lead < 5.3) c.cur = Math.min(c.cur, Math.max(0, vLead));
      // <<< CARAMBOLAGE
      c.d += c.cur * c.dir * dt;
      c.wheel += c.cur / 0.335 * dt;
    }
  }
  // <<< CARREFOUR

  // Circulation : des voitures dans nos deux files, plus lentes, qu'on rattrape et qu'on double ; celles d'en face.
  // Elles naissent au fond, hors de vue, gardent leurs distances, et ne sortent qu'une fois loin derrière.
  stepTraffic(dt) {
    if (this.flow) { if (!this.trafficPaused) this.flow.update(this, dt); return; }
    const p = this.p, T = this.traffic, rng = this.trng, FAR = 1440;
    let maxSame = p.s + 25, maxOn = p.s + 10;
    for (const c of T) { if (c.dir > 0) { if (c.s > maxSame) maxSame = c.s; } else if (c.s > maxOn) maxOn = c.s; }
    // >>> TRAFIC en mode crash : circulation deux fois plus dense et nettement plus rapide, pour de gros carambolages
    const dense = this.crash && this.crash.on;
    // <<< TRAFIC
    for (let g = 0; g < 90 && maxSame < p.s + FAR; g++) {
      maxSame += dense ? 22 + rng() * 44 : 42 + rng() * 85;
      const lane = rng() < 0.5 ? 0 : 1;
      T.push(trafficCar(rng, lane, maxSame, dense));
    }
    for (let g = 0; g < 90 && maxOn < p.s + FAR; g++) {
      maxOn += dense ? 22 + rng() * 42 : 38 + rng() * 75;
      T.push(trafficCar(rng, -1, maxOn, dense));
    }
    for (const c of T) {
      // >>> CRASH une épave ne conduit plus
      if (c.body) continue;
      // <<< CRASH
      let lead = 1e9, vLead = c.v;
      for (const o of T) {
        if (o === c || o.lane !== c.lane) continue;
        const gap = (o.s - c.s) * c.dir;
        if (gap > 0 && gap < lead) { lead = gap; vLead = o.cur; }
      }
      if (c.dir > 0) {
        const gap = p.s - c.s;
        if (gap > 0 && gap < lead && Math.abs(p.d - c.d) < 1.92) { lead = gap; vLead = p.v; }
      }
      // >>> CARREFOUR feu orange ou rouge : arrêt à la ligne (un feu orange trop proche se franchit)
      {
        const j = c.dir > 0 ? Math.ceil((c.s + 9.5) / JCT) : Math.floor((c.s - 9.5) / JCT);
        if (j >= 1) {
          const g = (j * JCT - 9.5 * c.dir - c.s) * c.dir, e = this.feu(j).bd;
          if (g > 0 && g < 90 && (e === 0 || (e === 1 && g > c.cur * 1.1)) && g + 9.5 < lead) { lead = g + 9.5; vLead = 0; }
        }
      }
      // <<< CARREFOUR
      // >>> CRASH les conducteurs freinent devant une épave ou une voiture à contresens
      const cur0 = c.cur, cb = this.crash && this.crash.on ? this.crash.leadFor(c, lead) : null;
      if (cb) { lead = cb.gap; vLead = cb.v; }
      // <<< CRASH
      let target = followingSpeed(c.v, lead, vLead);
      // 黑金皇冠 3.0 被动「气场震慑」：周围轻型车急刹降速 30%，极易滚出连环追尾
      const aura = this.crash && this.crash.on && this.vehCfg && this.vehCfg.auraSlowLightCars;
      let auraHit = false;
      if (aura && (c.shape === 0 || c.shape === 1)) {
        const dsA = c.s - p.s, ddA = c.d - p.d;
        if (dsA > -4 && dsA < aura.radiusM && Math.abs(ddA) < 7.5) {
          target *= aura.speedFactor;
          auraHit = true;
        }
      }
      c.cur += (target - c.cur) * (1 - Math.exp(-dt * (auraHit ? 5.0 : 1.6)));
      // >>> CRASH freinage d'urgence, limité par l'adhérence
      // >>> CARAMBOLAGE chacun freine comme il peut (cb.dec, en m/s²) : celui qui a vu trop tard ne s'arrête pas à temps
      if (cb) c.cur = Math.max(Math.min(c.cur, Math.max(0, cb.v + (cb.gap - 7.5) * 1.1)), cur0 - (cb.dec || 8.5) * dt, 0);
      // <<< CARAMBOLAGE
      // <<< CRASH
      c.s += c.cur * c.dir * dt;
      // >>> CRASH en mode crash, plus de garde-fou : les voitures peuvent se toucher
      const sansChoc = !(this.crash && this.crash.on);
      // <<< CRASH
      if (sansChoc && lead < 5.25 && lead > 0) { c.s -= (5.25 - lead) * c.dir * Math.min(1, dt * 20); c.cur = Math.min(c.cur, vLead); }
      if (sansChoc && c.dir > 0 && Math.abs(p.d - c.d) < 1.92 && c.s < p.s && p.s - c.s < 4.96) { c.s = p.s - 4.96; c.cur = Math.min(c.cur, p.v); }
      c.wheel += c.cur / 0.335 * dt;
    }
    for (let i = T.length - 1; i >= 0; i--) {
      const c = T[i];
      if (c.s < p.s - (c.dir > 0 ? 150 : 60) || c.s > p.s + FAR + 300) T.splice(i, 1);
    }
  }
}
