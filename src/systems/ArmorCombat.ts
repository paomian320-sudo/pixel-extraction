import { isArmorEffective, type ArmorState, type GearTier } from '@/data/armor';

export const MELEE_ARMOR_PEN_TIER = 3 as GearTier;
export const MELEE_DAMAGE = 35;

export interface ArmorHitResult {
  totalHit: number;
  armorDamage: number;
  healthDamage: number;
  armorBroken: boolean;
  multiplier: number;
}

/**
 * Cross-tier bullet vs armor multiplier:
 * - diff == 0 -> 1.0
 * - diff < 0  -> max(0.2, 1 + diff * 0.1)
 * - diff > 0  -> min(1.5, 1 + diff * 0.1)
 */
export function calcBulletDamageMultiplier(bulletTier: GearTier, armorTier: GearTier): number {
  const diff = bulletTier - armorTier;
  if (diff === 0) return 1.0;
  if (diff < 0) return Math.max(0.2, Number((1 + diff * 0.1).toFixed(2)));
  return Math.min(1.5, Number((1 + diff * 0.1).toFixed(2)));
}

export function applyDamageToArmorState(
  armor: ArmorState | null | undefined,
  baseDamage: number,
  bulletTier: GearTier
): ArmorHitResult {
  if (!isArmorEffective(armor)) {
    return {
      totalHit: baseDamage,
      armorDamage: 0,
      healthDamage: baseDamage,
      armorBroken: false,
      multiplier: 1.0,
    };
  }

  const mult = calcBulletDamageMultiplier(bulletTier, armor.tier);
  const effectiveDamage = Math.max(1, Math.round(baseDamage * mult));

  const absorbed = Math.min(effectiveDamage, armor.currentDurability);
  armor.currentDurability = Math.max(0, armor.currentDurability - absorbed);

  const overflow = effectiveDamage - absorbed;
  const healthDamage = Math.min(overflow, baseDamage);

  return {
    totalHit: effectiveDamage,
    armorDamage: absorbed,
    healthDamage,
    armorBroken: armor.currentDurability <= 0,
    multiplier: mult,
  };
}
