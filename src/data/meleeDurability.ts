import type { MeleeDurabilityState } from './types';

/** 创建全新近战耐久状态 */
export function createMeleeDurability(max: number): MeleeDurabilityState {
  const safeMax = Math.max(1, Math.round(max));
  return { current: safeMax, max: safeMax, initialMax: safeMax };
}

/** 是否已完全损坏（伤害降为 1，图标变红，需维修） */
export function isMeleeBroken(state?: MeleeDurabilityState | null): boolean {
  return Boolean(state && state.current <= 0);
}

/**
 * 命中后扣除近战耐久（挥空不调用）
 * @param chance 扣耐久概率（普攻默认 0.9 = 90%；重击/投掷传 1）
 */
export function applyMeleeDurabilityWear(
  state: MeleeDurabilityState,
  amount = 1,
  chance = 0.9
): { state: MeleeDurabilityState; worn: boolean; broke: boolean } {
  if (state.current <= 0) {
    return { state, worn: false, broke: false };
  }
  if (chance < 1 && Math.random() > chance) {
    return { state, worn: false, broke: false };
  }
  const nextCurrent = Math.max(0, state.current - Math.max(1, Math.round(amount)));
  return {
    state: { ...state, current: nextCurrent },
    worn: true,
    broke: nextCurrent === 0,
  };
}

/** 计算维修后的新耐久上限与费用（每次维修上限减去本次损耗量的 10%） */
export function previewMeleeRepair(state: MeleeDurabilityState): {
  next: MeleeDurabilityState;
  loss: number;
  maxReducedBy: number;
  cost: number;
  canRepair: boolean;
} {
  const loss = Math.max(0, state.max - state.current);
  if (loss <= 0) {
    return { next: state, loss: 0, maxReducedBy: 0, cost: 0, canRepair: false };
  }
  const minMax = Math.max(10, Math.round(state.initialMax * 0.2));
  const maxReducedBy = Math.ceil(loss * 0.1);
  const newMax = Math.max(minMax, state.max - maxReducedBy);
  const cost = Math.max(20, Math.round(loss * 3));
  return {
    next: { current: newMax, max: newMax, initialMax: state.initialMax },
    loss,
    maxReducedBy,
    cost,
    canRepair: true,
  };
}
