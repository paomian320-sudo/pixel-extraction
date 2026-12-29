import { isArmorEffective, type ArmorState, type GearTier } from '@/data/armor';

export const MELEE_ARMOR_PEN_TIER = 3 as GearTier;
export const MELEE_DAMAGE = 30;

export interface ArmorHitResult {
  totalHit: number;
  armorDamage: number;
  healthDamage: number;
  armorBroken: boolean;
  penetrated: boolean;
  multiplier: number;
}

/**
 * 跨级穿甲倍率参考（供外部展示或兼容调用）：
 * - diff == 0 -> 1.0
 * - diff < 0  -> max(0.05, 1 + diff * 0.2)
 * - diff > 0  -> 1.0
 */
export function calcBulletDamageMultiplier(bulletTier: GearTier, armorTier: GearTier): number {
  const diff = bulletTier - armorTier;
  if (diff >= 0) return 1.0;
  return Math.max(0.05, Number((1 + diff * 0.2).toFixed(2)));
}

function getPenetrationRatios(diff: number): { armorWearRatio: number; hpRatio: number } {
  if (diff < 0) {
    // 低级子弹打高级甲：每低1级扣减 20% 甲伤（最低保底 1 点甲伤），0 肉伤
    return { armorWearRatio: Math.max(0, 1 + diff * 0.2), hpRatio: 0 };
  }
  if (diff === 0) {
    // 同级子弹打同级甲：100% 甲伤，50% 肉伤
    return { armorWearRatio: 1.0, hpRatio: 0.5 };
  }
  // 高级子弹打低级甲：越级越多，削甲越快且穿透肉伤更高
  if (diff === 1) return { armorWearRatio: 1.2, hpRatio: 0.7 };
  if (diff === 2) return { armorWearRatio: 1.5, hpRatio: 0.9 };
  if (diff === 3) return { armorWearRatio: 2.0, hpRatio: 1.0 };
  return { armorWearRatio: 4.0, hpRatio: 1.0 };
}

export function applyDamageToArmorState(
  armor: ArmorState | null | undefined,
  baseDamage: number,
  bulletTier: GearTier,
  _direction: 'playerToEnemy' | 'enemyToPlayer' = 'playerToEnemy'
): ArmorHitResult {
  const baseDmg = Math.max(1, Math.round(baseDamage));

  if (!isArmorEffective(armor)) {
    return {
      totalHit: baseDmg,
      armorDamage: 0,
      healthDamage: baseDmg,
      armorBroken: false,
      penetrated: true,
      multiplier: 1.0,
    };
  }

  const diff = bulletTier - armor.tier;
  const penetrated = diff >= 0;
  const { armorWearRatio, hpRatio } = getPenetrationRatios(diff);

  const rawArmorWear = Math.max(1, Math.round(baseDmg * armorWearRatio));
  const armorDamage = Math.min(rawArmorWear, armor.currentDurability);
  armor.currentDurability = Math.max(0, armor.currentDurability - armorDamage);
  const armorBroken = armor.currentDurability <= 0;

  let healthDamage = Math.round(baseDmg * hpRatio);
  if (armorBroken) {
    // 碎甲溢出转肉伤，但单发总肉伤封顶不超过 100% 基础伤害
    const overflow = Math.max(0, rawArmorWear - armorDamage);
    healthDamage = Math.min(baseDmg, healthDamage + overflow);
  }

  return {
    totalHit: armorDamage + healthDamage,
    armorDamage,
    healthDamage,
    armorBroken,
    penetrated,
    multiplier: penetrated ? 1.0 : Math.max(0.05, Number((1 + diff * 0.2).toFixed(2))),
  };
}
