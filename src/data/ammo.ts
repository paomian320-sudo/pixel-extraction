import type { GearTier } from './armor';

export interface AmmoTierDef {
  tier: GearTier;
  damageMultiplier: number;
  pricePerRound: number;
}

export const AMMO_TIERS: AmmoTierDef[] = [
  { tier: 1, damageMultiplier: 0.5, pricePerRound: 5 },
  { tier: 2, damageMultiplier: 0.75, pricePerRound: 15 },
  { tier: 3, damageMultiplier: 1.0, pricePerRound: 50 },
  { tier: 4, damageMultiplier: 1.5, pricePerRound: 100 },
  { tier: 5, damageMultiplier: 2.0, pricePerRound: 200 },
  { tier: 6, damageMultiplier: 2.5, pricePerRound: 600 },
];

export function getAmmoTierDef(tier: GearTier): AmmoTierDef {
  return AMMO_TIERS[tier - 1] ?? AMMO_TIERS[0];
}

export function calcAmmoDamage(weaponDamage: number, ammoTier: GearTier): number {
  const def = getAmmoTierDef(ammoTier);
  return Math.max(1, Math.round(weaponDamage * def.damageMultiplier));
}
