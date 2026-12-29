export type GearTier = 1 | 2 | 3 | 4 | 5 | 6;

export interface ArmorTierDef {
  tier: GearTier;
  name: string;
  initialMaxDurability: number;
  price: number;
  color: string;
}

export interface ArmorState {
  tier: GearTier;
  currentDurability: number;
  maxDurability: number;
}

export const ARMOR_TIERS: ArmorTierDef[] = [
  { tier: 1, name: '1级护甲', initialMaxDurability: 100, price: 100, color: '#94a3b8' },
  { tier: 2, name: '2级护甲', initialMaxDurability: 130, price: 200, color: '#22c55e' },
  { tier: 3, name: '3级护甲', initialMaxDurability: 160, price: 500, color: '#3b82f6' },
  { tier: 4, name: '4级护甲', initialMaxDurability: 190, price: 800, color: '#a855f7' },
  { tier: 5, name: '5级护甲', initialMaxDurability: 225, price: 1000, color: '#fbbf24' },
  { tier: 6, name: '6级护甲', initialMaxDurability: 270, price: 2000, color: '#ef4444' },
];

export function getArmorTierDef(tier: GearTier): ArmorTierDef {
  return ARMOR_TIERS[tier - 1] ?? ARMOR_TIERS[0];
}

export function createArmorState(
  tier: GearTier,
  current?: number,
  max?: number
): ArmorState {
  const def = getArmorTierDef(tier);
  const maxDur = max ?? def.initialMaxDurability;
  const curDur = current ?? maxDur;
  return {
    tier,
    maxDurability: Math.max(0, maxDur),
    currentDurability: Math.max(0, Math.min(maxDur, curDur)),
  };
}

export function isArmorEffective(armor: ArmorState | null | undefined): armor is ArmorState {
  return Boolean(armor && armor.currentDurability > 0);
}

export function getArmorRepairFloor(tier: GearTier): number {
  const def = getArmorTierDef(tier);
  return Math.round(def.initialMaxDurability * 0.3);
}

export function canArmorBeRepaired(armor: ArmorState | null | undefined): boolean {
  if (!armor) return false;
  if (armor.currentDurability >= armor.maxDurability) return false;
  return armor.maxDurability > getArmorRepairFloor(armor.tier);
}
