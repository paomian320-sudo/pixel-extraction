import { RAID_COMBAT_CONFIG } from '@/config/gameConfig';
import {
  getArmorRepairFloor,
  type ArmorState,
  type GearTier,
} from '@/data/armor';

export interface RepairResult {
  repaired: boolean;
  usedStock: number;
  effectiveRestore: number;
  newMaxDurability: number;
  newCurrentDurability: number;
  reason?: string;
}

export function calcEffectiveRepairAmount(
  kitTier: GearTier,
  armorTier: GearTier,
  rawAmount: number
): number {
  const diff = kitTier - armorTier;
  let efficiency = 1.0;
  if (diff < 0) {
    efficiency = Math.max(0, 1 - Math.abs(diff) * 0.1);
  } else if (diff > 0) {
    efficiency = 1 + Math.min(diff * 0.05, 0.3);
  }
  return Math.max(0, Math.round(rawAmount * efficiency));
}

export function repairArmorState(
  armor: ArmorState | null | undefined,
  kitTier: GearTier,
  kitStock: number
): RepairResult {
  if (!armor) {
    return {
      repaired: false,
      usedStock: 0,
      effectiveRestore: 0,
      newMaxDurability: 0,
      newCurrentDurability: 0,
      reason: '未穿戴护甲或头盔',
    };
  }
  if (kitStock <= 0) {
    return {
      repaired: false,
      usedStock: 0,
      effectiveRestore: 0,
      newMaxDurability: armor.maxDurability,
      newCurrentDurability: armor.currentDurability,
      reason: '甲修存量已耗尽',
    };
  }
  if (Math.abs(kitTier - armor.tier) > 5) {
    return {
      repaired: false,
      usedStock: 0,
      effectiveRestore: 0,
      newMaxDurability: armor.maxDurability,
      newCurrentDurability: armor.currentDurability,
      reason: '甲修与护甲代差超过 5 级',
    };
  }

  const decayRate = Math.max(0, Math.min(0.5, RAID_COMBAT_CONFIG.repairMaxDecayRate ?? 0));
  const floor = getArmorRepairFloor(armor.tier);
  if (decayRate > 0 && armor.maxDurability <= floor) {
    return {
      repaired: false,
      usedStock: 0,
      effectiveRestore: 0,
      newMaxDurability: armor.maxDurability,
      newCurrentDurability: armor.currentDurability,
      reason: '护甲已达到最低维修下限，无法继续修复',
    };
  }
  if (armor.currentDurability >= armor.maxDurability) {
    return {
      repaired: false,
      usedStock: 0,
      effectiveRestore: 0,
      newMaxDurability: armor.maxDurability,
      newCurrentDurability: armor.currentDurability,
      reason: '护甲耐久已满，无需维修',
    };
  }

  // 默认 decayRate = 0：维修不掉耐久上限，微损（如 95/100）也可直接修满
  const newMax =
    decayRate > 0
      ? Math.max(Math.round(armor.maxDurability * (1 - decayRate)), floor)
      : armor.maxDurability;
  const missing = Math.max(0, newMax - armor.currentDurability);
  if (missing <= 0) {
    return {
      repaired: false,
      usedStock: 0,
      effectiveRestore: 0,
      newMaxDurability: armor.maxDurability,
      newCurrentDurability: armor.currentDurability,
      reason: '当前耐久已高于衰减后上限，无需维修',
    };
  }

  const maxPossibleRestore = calcEffectiveRepairAmount(kitTier, armor.tier, kitStock);
  const effectiveRestore = Math.min(missing, maxPossibleRestore);

  // Back-calculate stock consumed
  const efficiency = maxPossibleRestore / Math.max(1, kitStock);
  const usedStock = Math.min(kitStock, Math.max(1, Math.ceil(effectiveRestore / Math.max(0.1, efficiency))));

  armor.maxDurability = newMax;
  armor.currentDurability = Math.min(newMax, armor.currentDurability + effectiveRestore);

  return {
    repaired: true,
    usedStock,
    effectiveRestore,
    newMaxDurability: armor.maxDurability,
    newCurrentDurability: armor.currentDurability,
  };
}
