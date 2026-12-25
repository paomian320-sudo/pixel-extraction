import { RAID_COMBAT_CONFIG } from '@/config/gameConfig';
import { isArmorEffective, type ArmorState, type GearTier } from '@/data/armor';

export const MELEE_ARMOR_PEN_TIER = 3 as GearTier;
export const MELEE_DAMAGE = 35;

export interface ArmorHitResult {
  totalHit: number;
  armorDamage: number;
  healthDamage: number;
  armorBroken: boolean;
  penetrated: boolean;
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
  bulletTier: GearTier,
  direction: 'playerToEnemy' | 'enemyToPlayer' = 'playerToEnemy'
): ArmorHitResult {
  if (!isArmorEffective(armor)) {
    return {
      totalHit: baseDamage,
      armorDamage: 0,
      healthDamage: baseDamage,
      armorBroken: false,
      penetrated: true,
      multiplier: 1.0,
    };
  }

  const mult = calcBulletDamageMultiplier(bulletTier, armor.tier);
  const effectiveDamage = Math.max(1, Math.round(baseDamage * mult));
  const penetrated = bulletTier >= armor.tier;

  const ratios = penetrated
    ? RAID_COMBAT_CONFIG.penetratedDamageRatio
    : RAID_COMBAT_CONFIG.blockedDamageRatio;
  const hpRatio = direction === 'playerToEnemy' ? ratios.playerToEnemyHp : ratios.enemyToPlayerHp;
  const wearRatio =
    direction === 'playerToEnemy' ? ratios.playerToEnemyArmorWear : ratios.enemyToPlayerArmorWear;

  const rawArmorWear = Math.max(1, Math.round(effectiveDamage * wearRatio));
  const armorDamage = Math.min(rawArmorWear, armor.currentDurability);
  armor.currentDurability = Math.max(0, armor.currentDurability - armorDamage);
  const armorBroken = armor.currentDurability <= 0;

  let healthDamage = Math.round(effectiveDamage * hpRatio);
  if (armorBroken) {
    // 护甲被打碎时，未被吸收的甲伤溢出部分也转为肉伤
    const overflow = Math.max(0, rawArmorWear - armorDamage);
    healthDamage += overflow;
  }

  return {
    totalHit: armorDamage + healthDamage,
    armorDamage,
    healthDamage,
    armorBroken,
    penetrated,
    multiplier: mult,
  };
}
