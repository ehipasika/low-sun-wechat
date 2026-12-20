// 场景配置唯一真相源：道路断面、棕榈/榕树行道树、天光雾效、色板与 5 大广州街区预设。
// 默认值精确还原原版沿江路视觉与物理参数，确保零回归。

export const DEFAULT_SCENE_CONFIG = {
  id: 'D2_ZHUJIANG_DIKE',
  name: '珠江堤岸大排档（默认沿江路）',
  road: {
    roadHalf: 7.6,
    lane: 3.65,
    cross: 480,
    jct: 960,
    block: 120,
    curvAmp: 1.0,
    // 右侧（海/江侧）横断面控制点：[d, y]，必须保持 8 个点以匹配 stripIndices
    rp: [
      [7.6, 0],
      [7.6, 0.16],
      [7.97, 0.16],
      [19.55, 0.16],
      [19.65, -0.45],
      [19.72, -1.90],
      [73, -1.92],
      [150, -1.95],
    ],
    // 左侧（城市侧）横断面控制点：[d, curbScale]，必须保持 6 个点以匹配 stripIndices
    lp: [
      [-7.6, 0],
      [-7.6, 1],
      [-7.97, 1],
      [-12.6, 1],
      [-70, 1],
      [-1300, 1],
    ],
  },
  palms: {
    palmA: { d: 9.4, sp: 13, jt: 4, h0: 9.5, hv: 4.5 },
    palmB: { d: 17.2, sp: 21, jt: 6, h0: 12, hv: 5 },
  },
  env: {
    sunAzDeg: 24,
    sunElDeg: 8.5,
    sunColor: [1.95, 1.36, 0.88],
    skyZenith: [0.34, 0.44, 0.66],
    skyHorizon: [0.74, 0.65, 0.58],
    hazeColor: [0.58, 0.54, 0.53],
    hazeDensity: 0.00105,
    neonA: [0.55, 0.08, 0.08],
    neonB: [0.55, 0.36, 0.06],
  },
  palettes: {
    pastel: ['#d4c7a9', '#c9bfa8', '#b8b4a6', '#aeb7ad', '#c8b496', '#d8cfbe', '#9ea69c', '#bfb8aa', '#ded9ce'],
    tower: ['#9a8468', '#8d7a64', '#b4ada2', '#7d7a74', '#a89f92'],
    neon: [
      [1.0, 0.14, 0.14],
      [1.0, 0.72, 0.08],
      [0.10, 0.92, 0.46],
      [0.95, 0.18, 0.65],
      [0.16, 0.80, 0.95],
    ],
    awn: ['#1a6343', '#a82c24', '#264b7a', '#b87d22', '#2f6a62'],
  },
  rules: {
    seed: 20261127,
    qilouRatio: 0.68,
    towerRatio: 0.18,
    neonDensity: 1.0,
    stallDensity: 0.55,
    palmBanyanSplit: 0.28,
  },
};

export function computeSunDir(env) {
  const az = ((env && typeof env.sunAzDeg === 'number') ? env.sunAzDeg : 24) * Math.PI / 180;
  const el = ((env && typeof env.sunElDeg === 'number') ? env.sunElDeg : 8.5) * Math.PI / 180;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
}

export function mergeSceneConfig(override) {
  const base = DEFAULT_SCENE_CONFIG;
  const o = override || {};
  const roadIn = o.road || {};
  const palmsIn = o.palms || {};
  const envIn = o.env || {};
  const palIn = o.palettes || {};
  const rulesIn = o.rules || {};

  // 保持 RP 长度 8、LP 长度 6，避免破坏 main.js 中静态条带索引缓冲
  const rp = Array.isArray(roadIn.rp) && roadIn.rp.length === base.road.rp.length
    ? roadIn.rp.map(p => [Number(p[0]), Number(p[1])])
    : base.road.rp.map(p => [p[0], p[1]]);
  const lp = Array.isArray(roadIn.lp) && roadIn.lp.length === base.road.lp.length
    ? roadIn.lp.map(p => [Number(p[0]), Number(p[1])])
    : base.road.lp.map(p => [p[0], p[1]]);

  return {
    id: o.id || base.id,
    name: o.name || base.name,
    road: {
      roadHalf: roadIn.roadHalf ?? base.road.roadHalf,
      lane: roadIn.lane ?? base.road.lane,
      cross: roadIn.cross ?? base.road.cross,
      jct: roadIn.jct ?? base.road.jct,
      block: roadIn.block ?? base.road.block,
      curvAmp: roadIn.curvAmp ?? base.road.curvAmp,
      rp,
      lp,
    },
    palms: {
      palmA: { ...base.palms.palmA, ...(palmsIn.palmA || {}) },
      palmB: { ...base.palms.palmB, ...(palmsIn.palmB || {}) },
    },
    env: {
      sunAzDeg: envIn.sunAzDeg ?? base.env.sunAzDeg,
      sunElDeg: envIn.sunElDeg ?? base.env.sunElDeg,
      sunColor: Array.isArray(envIn.sunColor) ? [...envIn.sunColor] : [...base.env.sunColor],
      skyZenith: Array.isArray(envIn.skyZenith) ? [...envIn.skyZenith] : [...base.env.skyZenith],
      skyHorizon: Array.isArray(envIn.skyHorizon) ? [...envIn.skyHorizon] : [...base.env.skyHorizon],
      hazeColor: Array.isArray(envIn.hazeColor) ? [...envIn.hazeColor] : [...base.env.hazeColor],
      hazeDensity: envIn.hazeDensity ?? base.env.hazeDensity,
      neonA: Array.isArray(envIn.neonA) ? [...envIn.neonA] : [...base.env.neonA],
      neonB: Array.isArray(envIn.neonB) ? [...envIn.neonB] : [...base.env.neonB],
    },
    palettes: {
      pastel: Array.isArray(palIn.pastel) && palIn.pastel.length ? [...palIn.pastel] : [...base.palettes.pastel],
      tower: Array.isArray(palIn.tower) && palIn.tower.length ? [...palIn.tower] : [...base.palettes.tower],
      neon: Array.isArray(palIn.neon) && palIn.neon.length ? palIn.neon.map(c => [...c]) : base.palettes.neon.map(c => [...c]),
      awn: Array.isArray(palIn.awn) && palIn.awn.length ? [...palIn.awn] : [...base.palettes.awn],
    },
    rules: {
      seed: rulesIn.seed ?? base.rules.seed,
      qilouRatio: rulesIn.qilouRatio ?? base.rules.qilouRatio,
      towerRatio: rulesIn.towerRatio ?? base.rules.towerRatio,
      neonDensity: rulesIn.neonDensity ?? base.rules.neonDensity,
      stallDensity: rulesIn.stallDensity ?? base.rules.stallDensity,
      palmBanyanSplit: rulesIn.palmBanyanSplit ?? base.rules.palmBanyanSplit,
    },
  };
}

export const DISTRICT_PRESETS = [
  mergeSceneConfig({
    id: 'D1_SHANGXIAJIU',
    name: '第1章 · 上下九骑楼黄昏',
    env: {
      sunAzDeg: 28,
      sunElDeg: 7.2,
      sunColor: [2.15, 1.32, 0.76],
      skyZenith: [0.36, 0.38, 0.58],
      skyHorizon: [0.84, 0.62, 0.48],
      hazeColor: [0.64, 0.53, 0.46],
      hazeDensity: 0.00115,
      neonA: [0.72, 0.14, 0.08],
      neonB: [0.75, 0.45, 0.08],
    },
    rules: { qilouRatio: 0.86, towerRatio: 0.10, neonDensity: 1.2, stallDensity: 0.75, palmBanyanSplit: 0.15 },
  }),
  mergeSceneConfig(DEFAULT_SCENE_CONFIG),
  mergeSceneConfig({
    id: 'D3_YIDELU_MARKET',
    name: '第3章 · 一德路海味批发街',
    env: {
      sunAzDeg: 18,
      sunElDeg: 10.5,
      sunColor: [1.85, 1.44, 0.96],
      skyZenith: [0.32, 0.42, 0.56],
      skyHorizon: [0.72, 0.66, 0.58],
      hazeColor: [0.56, 0.55, 0.50],
      hazeDensity: 0.00125,
      neonA: [0.18, 0.62, 0.48],
      neonB: [0.68, 0.42, 0.10],
    },
    palms: {
      palmA: { d: 9.4, sp: 15, jt: 3, h0: 8.5, hv: 4.0 },
      palmB: { d: 17.2, sp: 24, jt: 5, h0: 11.0, hv: 4.5 },
    },
    rules: { qilouRatio: 0.75, towerRatio: 0.16, neonDensity: 0.9, stallDensity: 0.80, palmBanyanSplit: 0.22 },
  }),
  mergeSceneConfig({
    id: 'D4_TIANHE_FLYOVER',
    name: '第4章 · 天河立交晚高峰',
    road: { curvAmp: 1.35 },
    env: {
      sunAzDeg: 34,
      sunElDeg: 6.0,
      sunColor: [2.25, 1.18, 0.68],
      skyZenith: [0.24, 0.28, 0.46],
      skyHorizon: [0.80, 0.52, 0.40],
      hazeColor: [0.54, 0.44, 0.42],
      hazeDensity: 0.00130,
      neonA: [0.68, 0.18, 0.12],
      neonB: [0.25, 0.52, 0.72],
    },
    rules: { qilouRatio: 0.30, towerRatio: 0.55, neonDensity: 1.1, stallDensity: 0.30, palmBanyanSplit: 0.38 },
  }),
  mergeSceneConfig({
    id: 'D5_BEIJINGLU_NIGHT',
    name: '第5章 · 北京路霓虹夜市',
    env: {
      sunAzDeg: 20,
      sunElDeg: 3.8,
      sunColor: [1.45, 0.85, 0.95],
      skyZenith: [0.10, 0.13, 0.26],
      skyHorizon: [0.36, 0.24, 0.38],
      hazeColor: [0.26, 0.20, 0.30],
      hazeDensity: 0.00135,
      neonA: [0.95, 0.15, 0.55],
      neonB: [0.14, 0.82, 0.76],
    },
    rules: { qilouRatio: 0.64, towerRatio: 0.28, neonDensity: 1.6, stallDensity: 0.88, palmBanyanSplit: 0.35 },
  }),
];
