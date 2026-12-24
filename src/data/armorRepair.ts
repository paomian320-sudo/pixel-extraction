import type { GearTier } from './armor';

export interface RepairKitTierDef {
  tier: GearTier;
  stock: number;
  price: number;
}

export const REPAIR_KIT_TIERS: RepairKitTierDef[] = [
  { tier: 1, stock: 60, price: 50 },
  { tier: 2, stock: 80, price: 100 },
  { tier: 3, stock: 100, price: 250 },
  { tier: 4, stock: 120, price: 400 },
  { tier: 5, stock: 150, price: 500 },
  { tier: 6, stock: 200, price: 1000 },
];

export function getRepairKitTierDef(tier: GearTier): RepairKitTierDef {
  return REPAIR_KIT_TIERS[tier - 1] ?? REPAIR_KIT_TIERS[0];
}
