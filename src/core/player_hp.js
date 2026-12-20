// Player Vehicle HP State Machine & Secondary Fuel-Tank Blast Controller (Pure Logic, Zero Dependencies)
// Strictly adheres to ADR-0003: consumes read-only VehicleRuntimeConfig, emits one-way events.

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const DEFAULT_VEHICLE_CONFIG = Object.freeze({
  vehicleId: 'santana_coach',
  maxHp: 100,
  armorMitigation: 0,
  sideGlanceMitigation: 0.15,
  staggerSev: 8.5,
  blastRadiusM: 9.0,
  blastChargeMult: 1.0,
  blastForceMult: 1.0,
  barricadeNoSlow: false,
  globalHpDamageMult: 1.0,
});

const BASE_DAMAGE = Object.freeze({
  prop: 2,
  light_car: 12,
  mid_car: 17,
  heavy_car: 30,
  wall: 26,
});

export const IFRAME_DURATION = 0.35;
export const IFRAME_DMG_THRESHOLD = 8;
export const EMERGENCY_BLAST_HP_RATIO = 0.35;
export const WRECK_SETTLE_SPEED = 1.2;
export const WRECK_SETTLE_MAX_SEC = 2.8;

export function classifyCarCategory(other) {
  if (!other) return 'wall';
  if ((other.m && other.m >= 2100) || (other.shape !== undefined && (other.shape & 3) === 2 && (other.m || 0) >= 2000)) {
    return 'heavy_car';
  }
  const sh = (other.shape || 0) & 3;
  if (sh === 0 || sh === 2) return 'light_car';
  return 'mid_car';
}

export class PlayerHpController {
  constructor({ config = null, onPlayerDamaged = null, onFuelBlast = null, onVehicleWrecked = null } = {}) {
    this.onPlayerDamaged = onPlayerDamaged;
    this.onFuelBlast = onFuelBlast;
    this.onVehicleWrecked = onVehicleWrecked;
    this.reset(config || DEFAULT_VEHICLE_CONFIG);
  }

  reset(config = null) {
    const cfg = config || this.config || DEFAULT_VEHICLE_CONFIG;
    this.config = cfg;
    this.maxHp = Math.max(1, Math.round(cfg.maxHp || 100));
    this.hp = this.maxHp;
    this.invulnTimer = 0;
    this.reviveInvulnTimer = 0;
    this.blastCharge = 0;
    this.emergencyBlastUsed = false;
    this.blastCooldown = 0;
    this.blastCount = 0;
    this.wreckPending = false;
    this.wreckSettleTimer = 0;
    this.wreckEmitted = false;
    this.lastDamageAt = -9;
    this.elapsed = 0;
  }

  get hpRatio() {
    return this.maxHp > 0 ? this.hp / this.maxHp : 0;
  }

  get isCritical() {
    return this.hp > 0 && this.hpRatio <= EMERGENCY_BLAST_HP_RATIO;
  }

  get isWrecked() {
    return this.wreckPending || this.hp <= 0;
  }

  get isEmergencyBlastAvailable() {
    return !this.wreckPending && this.isCritical && !this.emergencyBlastUsed;
  }

  canTriggerBlast() {
    if (this.wreckPending || this.blastCooldown > 0) return false;
    return this.blastCharge >= 100 || this.isEmergencyBlastAvailable;
  }

  addBlastCharge(rawAmount) {
    if (this.wreckPending || !(rawAmount > 0)) return this.blastCharge;
    const mult = this.config.blastChargeMult || 1.0;
    this.blastCharge = Math.min(100, this.blastCharge + rawAmount * mult);
    return this.blastCharge;
  }

  consumeBlast() {
    if (!this.canTriggerBlast()) return { ok: false };
    const fullCharge = this.blastCharge >= 100;
    const emergency = !fullCharge;
    if (fullCharge) {
      this.blastCharge = 0;
    } else {
      this.emergencyBlastUsed = true;
      this.blastCharge = Math.max(0, this.blastCharge * 0.25);
    }
    this.blastCooldown = 0.85;
    this.blastCount += 1;
    const result = {
      ok: true,
      emergency,
      radiusM: this.config.blastRadiusM || 9.0,
      forceMult: this.config.blastForceMult || 1.0,
    };
    if (typeof this.onFuelBlast === 'function') {
      try { this.onFuelBlast(result); } catch {}
    }
    return result;
  }

  applyCollisionDamage({ sev = 0, category = 'mid_car', angleDot = 0.8, isBarricade = false } = {}) {
    if (this.wreckPending || this.hp <= 0) {
      return { applied: 0, hp: 0, maxHp: this.maxHp, wrecked: true, blockedByIFrame: false };
    }
    if (this.reviveInvulnTimer > 0) {
      return { applied: 0, hp: this.hp, maxHp: this.maxHp, wrecked: false, blockedByIFrame: true };
    }
    if (isBarricade && this.config.barricadeNoSlow) {
      this.addBlastCharge(5);
      return { applied: 0, hp: this.hp, maxHp: this.maxHp, wrecked: false, blockedByIFrame: false };
    }

    const base = BASE_DAMAGE[category] ?? BASE_DAMAGE.mid_car;
    const speedKmh = Math.max(0, sev) * 3.6;
    const speedFactor = clamp(speedKmh / 60, 0.5, 1.6);

    const absDot = Math.abs(angleDot);
    let angleMod = 1.0;
    if (absDot >= 0.7) {
      angleMod = 1.25;
    } else if (absDot <= 0.4) {
      const sideMit = clamp(this.config.sideGlanceMitigation || 0, 0, 0.45);
      angleMod = 0.70 * (1 - sideMit);
    }

    const rawArmor = clamp(this.config.armorMitigation || 0, 0, 0.45);
    const isHeavy = category === 'heavy_car' || category === 'wall';
    const effectiveArmor = clamp(isHeavy ? rawArmor : rawArmor * 0.65, 0, 0.45);
    const globalMult = this.config.globalHpDamageMult || 1.0;

    const computed = Math.max(1, Math.round(base * speedFactor * (1 - effectiveArmor) * angleMod * globalMult));

    // Charge fuel tank even if i-frame blocks duplicate multi-contact damage
    if (category === 'prop') {
      this.addBlastCharge(5);
    } else if (category !== 'wall') {
      this.addBlastCharge(20);
    }

    if (this.invulnTimer > 0) {
      return { applied: 0, hp: this.hp, maxHp: this.maxHp, wrecked: false, blockedByIFrame: true };
    }

    const prevHp = this.hp;
    this.hp = Math.max(0, this.hp - computed);
    const applied = prevHp - this.hp;
    this.lastDamageAt = this.elapsed;

    if (applied >= IFRAME_DMG_THRESHOLD) {
      this.invulnTimer = IFRAME_DURATION;
    }

    // Extra charge from HP lost (+10% charge per 10% maxHp lost)
    if (applied > 0 && this.maxHp > 0) {
      this.addBlastCharge((applied / this.maxHp) * 100);
    }

    if (typeof this.onPlayerDamaged === 'function') {
      try { this.onPlayerDamaged(applied, this.hp, this.maxHp, category); } catch {}
    }

    if (this.hp <= 0 && !this.wreckPending) {
      this.wreckPending = true;
      this.wreckSettleTimer = 0;
    }

    return {
      applied,
      hp: this.hp,
      maxHp: this.maxHp,
      wrecked: this.wreckPending,
      blockedByIFrame: false,
    };
  }

  revive({ hpRatio = 0.45, chargeBonus = 50, invulnSec = 3.0 } = {}) {
    this.hp = Math.max(1, Math.round(this.maxHp * clamp(hpRatio, 0.1, 1)));
    this.blastCharge = Math.min(100, this.blastCharge + chargeBonus);
    this.emergencyBlastUsed = false;
    this.invulnTimer = 0;
    this.reviveInvulnTimer = Math.max(0, invulnSec);
    this.wreckPending = false;
    this.wreckSettleTimer = 0;
    this.wreckEmitted = false;
  }

  step(dtReal, { speedMs = 0, isAir = false, isPlayerDyn = false } = {}) {
    if (!(dtReal > 0)) return false;
    this.elapsed += dtReal;
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dtReal);
    if (this.reviveInvulnTimer > 0) this.reviveInvulnTimer = Math.max(0, this.reviveInvulnTimer - dtReal);
    if (this.blastCooldown > 0) this.blastCooldown = Math.max(0, this.blastCooldown - dtReal);

    if (this.wreckPending && !this.wreckEmitted) {
      this.wreckSettleTimer += dtReal;
      const settled = (!isPlayerDyn && this.wreckSettleTimer >= 0.4)
        || (!isAir && speedMs < WRECK_SETTLE_SPEED && this.wreckSettleTimer >= 0.55)
        || this.wreckSettleTimer >= WRECK_SETTLE_MAX_SEC;
      if (settled) {
        this.wreckEmitted = true;
        if (typeof this.onVehicleWrecked === 'function') {
          try { this.onVehicleWrecked({ blastCount: this.blastCount, elapsed: this.elapsed }); } catch {}
        }
        return true;
      }
    }
    return false;
  }

  snapshot() {
    return {
      hp: this.hp,
      maxHp: this.maxHp,
      hpRatio: this.hpRatio,
      blastCharge: Math.round(this.blastCharge),
      canBlast: this.canTriggerBlast(),
      isEmergencyBlast: this.isEmergencyBlastAvailable && this.blastCharge < 100,
      isCritical: this.isCritical,
      wrecked: this.wreckPending,
      invuln: this.invulnTimer > 0 || this.reviveInvulnTimer > 0,
    };
  }
}
