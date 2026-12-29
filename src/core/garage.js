// WeChat Mini Game Garage & Vehicle Upgrade System (Pure Logic, Zero Platform/DOM Dependencies)
// Strictly adheres to ADR-0003: outputs frozen VehicleRuntimeConfig snapshots for one-way injection.

export const MAX_UPGRADE_LV = 10;

export const UPGRADE_DEFS = Object.freeze([
  Object.freeze({
    id: 'armor',
    name: '防撞装甲',
    flavor: '焊死大梁钢板',
    shortDesc: '血量+重量+霸体',
    baseCost: 1500,
    growth: 1.48,
    tiers: [3, 6, 9],
  }),
  Object.freeze({
    id: 'engine',
    name: '暴躁引擎',
    flavor: '红头化油器爆改',
    shortDesc: '极速+操控+撞飞',
    baseCost: 1400,
    growth: 1.45,
    tiers: [3, 6, 9],
  }),
  Object.freeze({
    id: 'tank',
    name: '改装油箱',
    flavor: '后备箱煤气罐直连',
    shortDesc: '爆破半径+充能',
    baseCost: 1800,
    growth: 1.50,
    tiers: [3, 6, 9],
  }),
  Object.freeze({
    id: 'insurance',
    name: '全险定损',
    flavor: '1994豪华全险单',
    shortDesc: '赔付倍率+保底金',
    baseCost: 1600,
    growth: 1.46,
    tiers: [3, 6, 9],
  }),
]);

export const VEHICLE_DEFS = Object.freeze([
  Object.freeze({
    id: 'santana_coach',
    name: '白色方头普桑',
    tag: '教练车',
    price: 0,
    meshKind: 'santana',
    useGlb: true,
    baseHp: 100,
    baseMassKg: 1400,
    speedMult: 1.0,
    handlingMult: 1.0,
    passiveName: '副驾急刹失灵',
    passiveDesc: '侧面剐蹭扣血 -15%',
    sideGlanceMitigation: 0.15,
    passivePayoutMult: 1.0,
    barricadeNoSlow: false,
    barricadePayoutMult: 1.0,
    auraSlowLightCars: null,
    sparkStyle: 'default',
    paint: Object.freeze([0.54, 0.54, 0.52]),
    paint2: Object.freeze([0.54, 0.54, 0.52]),
    decal: Object.freeze({
      brandLeft: '上海大众',
      brandRight: 'SANTANA',
      hoodSub: '普桑 · 教练车',
      coachNum: '095',
    }),
  }),
  Object.freeze({
    id: 'jetta_95',
    name: '墨绿95老捷达',
    tag: '铁皮耐造',
    price: 60000,
    meshKind: 'jetta95',
    useGlb: false,
    baseHp: 125,
    baseMassKg: 1520,
    speedMult: 1.02,
    handlingMult: 1.06,
    passiveName: '铁皮耐造王',
    passiveDesc: '撞路障铁马零减速且赔付×2',
    sideGlanceMitigation: 0.05,
    passivePayoutMult: 1.0,
    barricadeNoSlow: true,
    barricadePayoutMult: 2.0,
    auraSlowLightCars: null,
    sparkStyle: 'default',
    paint: Object.freeze([0.035, 0.15, 0.085]),
    paint2: Object.freeze([0.035, 0.15, 0.085]),
    decal: Object.freeze({
      brandLeft: '一汽-大众',
      brandRight: 'JETTA 95',
      hoodSub: '铁皮耐造王',
      coachNum: '952',
    }),
  }),
  Object.freeze({
    id: 'crown_taxi',
    name: '羊城红的士',
    tag: '皇冠款',
    price: 150000,
    meshKind: 'santana',
    useGlb: false,
    baseHp: 115,
    baseMassKg: 1460,
    speedMult: 1.05,
    handlingMult: 1.12,
    passiveName: '双倍跳表',
    passiveDesc: '高敏捷转向 · 每次定损+20%',
    sideGlanceMitigation: 0.08,
    passivePayoutMult: 1.20,
    barricadeNoSlow: false,
    barricadePayoutMult: 1.0,
    auraSlowLightCars: null,
    sparkStyle: 'default',
    paint: Object.freeze([0.46, 0.032, 0.028]),
    paint2: Object.freeze([0.56, 0.55, 0.52]),
    decal: Object.freeze({
      brandLeft: '羊城出租',
      brandRight: 'GZ TAXI',
      hoodSub: '红的 · 极速跳表',
      coachNum: '888',
    }),
  }),
  Object.freeze({
    id: 'crown_boss',
    name: '黑金皇冠3.0',
    tag: '大佬车',
    price: 350000,
    meshKind: 'jetta95',
    useGlb: false,
    baseHp: 155,
    baseMassKg: 1780,
    speedMult: 1.08,
    handlingMult: 0.98,
    passiveName: '气场震慑',
    passiveDesc: '周围轻车急刹降速30%易连环撞',
    sideGlanceMitigation: 0.10,
    passivePayoutMult: 1.15,
    barricadeNoSlow: false,
    barricadePayoutMult: 1.0,
    auraSlowLightCars: Object.freeze({ radiusM: 18, speedFactor: 0.70 }),
    sparkStyle: 'default',
    paint: Object.freeze([0.018, 0.019, 0.024]),
    paint2: Object.freeze([0.58, 0.44, 0.12]),
    decal: Object.freeze({
      brandLeft: 'CROWN 3.0',
      brandRight: 'ROYAL SALOON',
      hoodSub: '黑金皇冠 · 大佬车',
      coachNum: '001',
    }),
  }),
  Object.freeze({
    id: 'santana_gold94',
    name: '94黄金普桑',
    tag: '典藏限定',
    price: 260000,
    meshKind: 'santana',
    useGlb: false,
    baseHp: 140,
    baseMassKg: 1550,
    speedMult: 1.06,
    handlingMult: 1.05,
    passiveName: '全损金漆',
    passiveDesc: '总定损+50% · 专属金色碰撞火花',
    sideGlanceMitigation: 0.12,
    passivePayoutMult: 1.50,
    barricadeNoSlow: false,
    barricadePayoutMult: 1.0,
    auraSlowLightCars: null,
    sparkStyle: 'gold',
    paint: Object.freeze([0.74, 0.52, 0.09]),
    paint2: Object.freeze([0.86, 0.66, 0.14]),
    decal: Object.freeze({
      brandLeft: '1994 典藏',
      brandRight: 'GOLD 94',
      hoodSub: '黄金普桑 · 全损特赔',
      coachNum: '999',
    }),
  }),
]);

export const COSMETIC_DEFS = Object.freeze([
  Object.freeze({
    id: 'skin_neon_sign',
    name: '羊城靓仔灯箱',
    price: 12000,
    desc: '车顶复古霓虹自发光灯牌',
  }),
  Object.freeze({
    id: 'skin_speaker_horn',
    name: '大排档高音喇叭',
    price: 24000,
    desc: '车顶双联大喇叭外挂支架',
  }),
]);

const STORAGE_KEY = 'lowsun.wx.garage.v1';

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || lo)));

export function upgradeCostForLevel(partId, currentLv, costMult = 1.0) {
  const def = UPGRADE_DEFS.find((u) => u.id === partId);
  if (!def || currentLv >= MAX_UPGRADE_LV) return 0;
  return Math.round(def.baseCost * Math.pow(def.growth, Math.max(0, currentLv - 1)) * costMult);
}

export function visualTierOf(lv) {
  if (lv >= 9) return 3;
  if (lv >= 6) return 2;
  if (lv >= 3) return 1;
  return 0;
}

export function getVehicleDef(id) {
  return VEHICLE_DEFS.find((v) => v.id === id) || VEHICLE_DEFS[0];
}

export function buildVehicleRuntimeConfig(state, { trialVehicleId = null, tuning = null } = {}) {
  const up = state && state.upgrades ? state.upgrades : {};
  const armorLv = clampInt(up.armor ?? 1, 1, MAX_UPGRADE_LV);
  const engineLv = clampInt(up.engine ?? 1, 1, MAX_UPGRADE_LV);
  const tankLv = clampInt(up.tank ?? 1, 1, MAX_UPGRADE_LV);
  const insLv = clampInt(up.insurance ?? 1, 1, MAX_UPGRADE_LV);

  const vehicle = getVehicleDef(trialVehicleId || (state && state.selectedVehicleId) || 'santana_coach');
  // Replays can supply an older build directly, bypassing GarageManager._load.
  const cosmeticId = COSMETIC_DEFS.find(c => c.id === state?.equippedCosmeticId)?.id ?? null;

  const maxHp = Math.round(vehicle.baseHp + 15 * (armorLv - 1));
  const armorMitigation = Number((0.03 * (armorLv - 1)).toFixed(4));
  const massKg = Math.round(vehicle.baseMassKg + 55 * (armorLv - 1));
  const crushStiffMult = Number((1.0 + 0.08 * (armorLv - 1)).toFixed(4));
  const staggerSev = Number((8.5 + 1.4 * (armorLv - 1)).toFixed(2));
  const wheelResistMult = Number((1.0 + 0.12 * (armorLv - 1)).toFixed(4));

  // Option A speed calibration: Lv.1 = 44 m/s (~158 km/h), Lv.10 = 69.2 m/s (~249 km/h) before vehicle mult
  const vmaxMs = Number(((44.0 + 2.8 * (engineLv - 1)) * vehicle.speedMult).toFixed(2));
  const topSpeedKmh = Math.round(vmaxMs * 3.6);
  const accelMult = Number((1.0 + 0.07 * (engineLv - 1)).toFixed(4));
  const handlingMult = Number(((1.0 + 0.04 * (engineLv - 1)) * vehicle.handlingMult).toFixed(4));
  const launchImpulseMult = Number((1.0 + 0.08 * (engineLv - 1)).toFixed(4));

  const blastRadiusM = Number((9.0 + 0.7 * (tankLv - 1)).toFixed(2));
  const blastChargeMult = Number((1.0 + 0.06 * (tankLv - 1)).toFixed(4));
  const blastForceMult = Number((1.0 + 0.07 * (tankLv - 1)).toFixed(4));

  const payoutMult = Number(((1.0 + 0.12 * (insLv - 1)) * vehicle.passivePayoutMult).toFixed(4));
  const policyFlatBonus = 500 * (insLv - 1);
  const comboGraceSec = Number((2.4 + 0.15 * (insLv - 1)).toFixed(2));

  const globalDmgMult = (tuning && typeof tuning.globalHpDamageMult === 'number') ? tuning.globalHpDamageMult : 1.0;
  const upgrades = Object.freeze({ armor: armorLv, engine: engineLv, tank: tankLv, insurance: insLv });

  return Object.freeze({
    vehicleId: vehicle.id,
    vehicleName: vehicle.name,
    vehicleTag: vehicle.tag,
    meshKind: vehicle.meshKind,
    useGlb: !!vehicle.useGlb,
    paint: vehicle.paint,
    paint2: vehicle.paint2,
    decal: vehicle.decal,
    isTrial: !!trialVehicleId,
    upgrades,
    maxHp,
    armorMitigation,
    sideGlanceMitigation: vehicle.sideGlanceMitigation,
    massKg,
    crushStiffMult,
    staggerSev,
    wheelResistMult,
    vmaxMs,
    topSpeedKmh,
    accelMult,
    handlingMult,
    launchImpulseMult,
    blastRadiusM,
    blastChargeMult,
    blastForceMult,
    payoutMult,
    policyFlatBonus,
    comboGraceSec,
    barricadeNoSlow: !!vehicle.barricadeNoSlow,
    barricadePayoutMult: vehicle.barricadePayoutMult,
    auraSlowLightCars: vehicle.auraSlowLightCars,
    sparkStyle: vehicle.sparkStyle,
    globalHpDamageMult: globalDmgMult,
    // Keep the original three-tier lookup for the rest of the fleet.
    attachments: Object.freeze(vehicle.id === 'santana_coach' ? { coachLevels: upgrades, cosmeticId } : {
      bullbarTier: visualTierOf(armorLv),
      engineTier: visualTierOf(engineLv),
      tankTier: visualTierOf(tankLv),
      insuranceTier: visualTierOf(insLv),
      cosmeticId,
    }),
  });
}

export class GarageManager {
  constructor({ storage = null, onChange = null } = {}) {
    this.storage = storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
    this.onChange = onChange;
    this.trialVehicleId = null;
    this.state = this._load();
  }

  _defaultState() {
    return {
      v: 1,
      coins: 0,
      totalEarned: 0,
      runs: 0,
      driver: {},
      selectedVehicleId: 'santana_coach',
      ownedVehicles: ['santana_coach'],
      ownedCosmetics: [],
      equippedCosmeticId: null,
      upgrades: { armor: 1, engine: 1, tank: 1, insurance: 1 },
    };
  }

  _load() {
    const def = this._defaultState();
    if (!this.storage || typeof this.storage.getItem !== 'function') return def;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return def;
      const ownedV = Array.isArray(parsed.ownedVehicles)
        ? [...new Set(['santana_coach', ...parsed.ownedVehicles.filter((id) => VEHICLE_DEFS.some((v) => v.id === id))])]
        : def.ownedVehicles;
      const ownedC = Array.isArray(parsed.ownedCosmetics)
        ? [...new Set(parsed.ownedCosmetics.filter((id) => COSMETIC_DEFS.some((c) => c.id === id)))]
        : [];
      const selected = ownedV.includes(parsed.selectedVehicleId) ? parsed.selectedVehicleId : 'santana_coach';
      const eqCos = ownedC.includes(parsed.equippedCosmeticId) ? parsed.equippedCosmeticId : null;
      const up = parsed.upgrades || {};
      return {
        v: 1,
        coins: Math.max(0, Math.round(Number(parsed.coins) || 0)),
        totalEarned: Math.max(0, Math.round(Number(parsed.totalEarned) || 0)),
        runs: Math.max(0, Math.floor(Number(parsed.runs) || 0)),
        driver: parsed.driver && typeof parsed.driver === 'object' ? parsed.driver : {},
        selectedVehicleId: selected,
        ownedVehicles: ownedV,
        ownedCosmetics: ownedC,
        equippedCosmeticId: eqCos,
        upgrades: {
          armor: clampInt(up.armor ?? 1, 1, MAX_UPGRADE_LV),
          engine: clampInt(up.engine ?? 1, 1, MAX_UPGRADE_LV),
          tank: clampInt(up.tank ?? 1, 1, MAX_UPGRADE_LV),
          insurance: clampInt(up.insurance ?? 1, 1, MAX_UPGRADE_LV),
        },
      };
    } catch {
      return def;
    }
  }

  _save() {
    if (this.storage && typeof this.storage.setItem === 'function') {
      try {
        this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      } catch {
        // Ignore quota errors on restricted environments
      }
    }
    if (typeof this.onChange === 'function') {
      try { this.onChange(this.state); } catch {}
    }
  }

  get coins() { return this.state.coins; }

  // Store the claim marker and coins in one save. A bonus isn't another run.
  saveDriver(driver, bonus = 0) {
    const amount = Math.max(0, Math.floor(Number(bonus) || 0));
    this.state.driver = driver;
    this.state.coins += amount;
    this.state.totalEarned += amount;
    this._save();
  }
  get upgrades() { return this.state.upgrades; }
  get selectedVehicleId() { return this.state.selectedVehicleId; }

  getRuntimeConfig(tuning = null) {
    return buildVehicleRuntimeConfig(this.state, { trialVehicleId: this.trialVehicleId, tuning });
  }

  setTrialVehicle(vehicleId) {
    this.trialVehicleId = VEHICLE_DEFS.some((v) => v.id === vehicleId) ? vehicleId : null;
  }

  clearTrialVehicle() {
    this.trialVehicleId = null;
  }

  depositRoundEarnings(rawPts, { includeFlatBonus = true } = {}) {
    const cfg = this.getRuntimeConfig();
    const basePts = Math.max(0, Math.round(Number(rawPts) || 0));
    const flatBonus = includeFlatBonus ? cfg.policyFlatBonus : 0;
    const added = basePts + flatBonus;
    this.state.coins += added;
    this.state.totalEarned += added;
    this.state.runs += 1;
    this.clearTrialVehicle();
    this._save();
    return { basePts, flatBonus, added, coins: this.state.coins };
  }

  getUpgradeInfo(partId) {
    const def = UPGRADE_DEFS.find((u) => u.id === partId);
    if (!def) return null;
    const lv = this.state.upgrades[partId] || 1;
    const maxed = lv >= MAX_UPGRADE_LV;
    const cost = maxed ? 0 : upgradeCostForLevel(partId, lv);
    const affordable = !maxed && this.state.coins >= cost;
    return { def, lv, maxed, cost, affordable };
  }

  canAffordAnyUpgrade() {
    return UPGRADE_DEFS.some((u) => {
      const info = this.getUpgradeInfo(u.id);
      return info && info.affordable;
    });
  }

  countAffordableUpgrades() {
    let n = 0;
    for (const u of UPGRADE_DEFS) {
      const info = this.getUpgradeInfo(u.id);
      if (info && info.affordable) n++;
    }
    return n;
  }

  upgradePart(partId, { free = false } = {}) {
    const info = this.getUpgradeInfo(partId);
    if (!info || info.maxed) return { ok: false, reason: 'maxed' };
    if (!free && this.state.coins < info.cost) return { ok: false, reason: 'insufficient_coins', cost: info.cost };
    if (!free) this.state.coins -= info.cost;
    this.state.upgrades[partId] = info.lv + 1;
    this._save();
    return {
      ok: true,
      partId,
      newLv: this.state.upgrades[partId],
      spent: free ? 0 : info.cost,
      coins: this.state.coins,
      tierChanged: (this.trialVehicleId || this.selectedVehicleId) === 'santana_coach' ||
        visualTierOf(this.state.upgrades[partId]) !== visualTierOf(info.lv),
    };
  }

  isVehicleOwned(vehicleId) {
    return this.state.ownedVehicles.includes(vehicleId);
  }

  buyOrSelectVehicle(vehicleId) {
    const def = VEHICLE_DEFS.find((v) => v.id === vehicleId);
    if (!def) return { ok: false, reason: 'not_found' };
    if (this.isVehicleOwned(vehicleId)) {
      if (this.state.selectedVehicleId === vehicleId) return { ok: true, action: 'already_selected', vehicleId };
      this.state.selectedVehicleId = vehicleId;
      this._save();
      return { ok: true, action: 'selected', vehicleId };
    }
    if (this.state.coins < def.price) {
      return { ok: false, reason: 'insufficient_coins', price: def.price };
    }
    this.state.coins -= def.price;
    this.state.ownedVehicles.push(vehicleId);
    this.state.selectedVehicleId = vehicleId;
    this._save();
    return { ok: true, action: 'purchased', vehicleId, spent: def.price, coins: this.state.coins };
  }

  isCosmeticOwned(cosmeticId) {
    return this.state.ownedCosmetics.includes(cosmeticId);
  }

  buyOrToggleCosmetic(cosmeticId) {
    const def = COSMETIC_DEFS.find((c) => c.id === cosmeticId);
    if (!def) return { ok: false, reason: 'not_found' };
    if (this.isCosmeticOwned(cosmeticId)) {
      const next = this.state.equippedCosmeticId === cosmeticId ? null : cosmeticId;
      this.state.equippedCosmeticId = next;
      this._save();
      return { ok: true, action: next ? 'equipped' : 'unequipped', cosmeticId: next };
    }
    if (this.state.coins < def.price) {
      return { ok: false, reason: 'insufficient_coins', price: def.price };
    }
    this.state.coins -= def.price;
    this.state.ownedCosmetics.push(cosmeticId);
    this.state.equippedCosmeticId = cosmeticId;
    this._save();
    return { ok: true, action: 'purchased', cosmeticId, spent: def.price, coins: this.state.coins };
  }
}
