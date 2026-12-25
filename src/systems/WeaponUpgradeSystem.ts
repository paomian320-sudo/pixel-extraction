import type {
  UpgradeDimension,
  UpgradeDimensionState,
  WeaponAffixInstance,
  WeaponBallisticsDef,
  WeaponUpgradeState,
} from '@/data/types';
import { createDefaultUpgradeState } from '@/data/types';
import {
  getUpgradeConfig,
  MAX_UPGRADE_LEVEL,
  UPGRADE_DIMENSIONS,
  type SpecialUpgradeEffect,
  type UpgradeMaterialReq,
} from '@/data/weaponUpgrade';
import {
  applyAffixesToBallistics,
  type AggregatedWeaponAffixes,
} from '@/systems/WeaponAffixSystem';

export interface EffectiveWeaponBallistics extends WeaponBallisticsDef {
  /** 已解锁的专属特殊改装效果（未解锁则为 undefined） */
  specialEffect?: SpecialUpgradeEffect;
  /** 聚合后的武器词条属性与机制（未带词条则为默认空） */
  affixesAgg?: AggregatedWeaponAffixes;
}

function clampDimLevel(val: unknown): UpgradeDimensionState {
  if (val === 2 || val === '2') return 2;
  if (val === 1 || val === '1') return 1;
  return 0;
}

/** 规范化存档中的武器升级对象（旧存档自动补全为全 0） */
export function normalizeWeaponUpgrade(raw?: unknown): WeaponUpgradeState {
  if (!raw || typeof raw !== 'object') {
    return createDefaultUpgradeState();
  }
  const obj = raw as Record<string, unknown>;
  return {
    damage: clampDimLevel(obj.damage),
    magSize: clampDimLevel(obj.magSize),
    range: clampDimLevel(obj.range),
    fireRate: clampDimLevel(obj.fireRate),
    moveSpeed: clampDimLevel(obj.moveSpeed),
    special: Boolean(obj.special),
  };
}

/** 判断武器是否有任意升级 */
export function hasAnyUpgrade(upgrade?: WeaponUpgradeState | null): boolean {
  if (!upgrade) return false;
  return (
    upgrade.damage > 0 ||
    upgrade.magSize > 0 ||
    upgrade.range > 0 ||
    upgrade.fireRate > 0 ||
    upgrade.moveSpeed > 0 ||
    upgrade.special
  );
}

/** 统计总改装点数（基础最高 10 点 + 特殊 1 点 = 11） */
export function getUpgradePoints(upgrade?: WeaponUpgradeState | null): number {
  if (!upgrade) return 0;
  return (
    upgrade.damage +
    upgrade.magSize +
    upgrade.range +
    upgrade.fireRate +
    upgrade.moveSpeed +
    (upgrade.special ? 1 : 0)
  );
}

/** 计算已在该武器上投入的总卢布 */
export function getInvestedUpgradeCost(
  ballisticsKey: string | undefined,
  upgrade?: WeaponUpgradeState | null
): number {
  if (!upgrade) return 0;
  const config = getUpgradeConfig(ballisticsKey);
  if (!config) return 0;
  let total = upgrade.special ? config.special.cost : 0;
  for (const dim of UPGRADE_DIMENSIONS) {
    const lv = upgrade[dim];
    const dimCfg = config.dimensions[dim];
    if (!dimCfg) continue;
    if (lv >= 1) total += dimCfg.costs[0];
    if (lv >= 2) total += dimCfg.costs[1];
  }
  return total;
}

/** 检查指定维度或特殊改装是否还可继续升级 */
export function canUpgradeWeaponTarget(
  ballisticsKey: string | undefined,
  upgrade: WeaponUpgradeState,
  target: UpgradeDimension | 'special'
): boolean {
  const config = getUpgradeConfig(ballisticsKey);
  if (!config) return false;
  if (target === 'special') return !upgrade.special;
  return upgrade[target] < MAX_UPGRADE_LEVEL;
}

/** 获取指定维度下一级所需费用（已满级返回 0） */
export function getNextUpgradeCost(
  ballisticsKey: string | undefined,
  upgrade: WeaponUpgradeState,
  target: UpgradeDimension | 'special'
): number {
  const config = getUpgradeConfig(ballisticsKey);
  if (!config) return 0;
  if (target === 'special') return upgrade.special ? 0 : config.special.cost;
  const cur = upgrade[target];
  if (cur >= MAX_UPGRADE_LEVEL) return 0;
  return config.dimensions[target]?.costs[cur === 0 ? 0 : 1] ?? 0;
}

/** 获取指定维度下一级所需收藏品材料列表 */
export function getNextUpgradeMaterials(
  ballisticsKey: string | undefined,
  upgrade: WeaponUpgradeState,
  target: UpgradeDimension | 'special'
): UpgradeMaterialReq[] {
  const config = getUpgradeConfig(ballisticsKey);
  if (!config) return [];
  if (target === 'special') {
    return upgrade.special ? [] : config.special.materials ?? [];
  }
  const cur = upgrade[target];
  if (cur >= MAX_UPGRADE_LEVEL) return [];
  return config.dimensions[target]?.materials?.[cur === 0 ? 0 : 1] ?? [];
}

/** 执行一次升级并返回新状态、花费与所需材料（纯函数，不直接扣款） */
export function performWeaponUpgrade(
  ballisticsKey: string | undefined,
  upgrade: WeaponUpgradeState,
  target: UpgradeDimension | 'special'
): { ok: boolean; upgrade: WeaponUpgradeState; cost: number; materials: UpgradeMaterialReq[]; message: string } {
  const config = getUpgradeConfig(ballisticsKey);
  if (!config) {
    return { ok: false, upgrade, cost: 0, materials: [], message: '该武器不支持改装升级' };
  }
  const next = { ...upgrade };
  if (target === 'special') {
    if (upgrade.special) {
      return { ok: false, upgrade, cost: 0, materials: [], message: '特殊改装已解锁' };
    }
    next.special = true;
    return {
      ok: true,
      upgrade: next,
      cost: config.special.cost,
      materials: config.special.materials ?? [],
      message: `已解锁专属改装：${config.special.label}`,
    };
  }

  const current = upgrade[target];
  if (current >= MAX_UPGRADE_LEVEL) {
    return { ok: false, upgrade, cost: 0, materials: [], message: '该维度已达满级' };
  }
  const nextLevel = (current + 1) as 1 | 2;
  const cost = config.dimensions[target]?.costs[nextLevel - 1] ?? 0;
  const materials = config.dimensions[target]?.materials?.[nextLevel - 1] ?? [];
  next[target] = nextLevel;
  return {
    ok: true,
    upgrade: next,
    cost,
    materials,
    message: `升级成功 (Lv.${nextLevel})`,
  };
}

/**
 * 纯函数：将基础弹道配置与武器个体升级状态合并为最终战斗弹道属性。
 * 供 UI 预览与 RaidScene 战斗系统共同调用，确保展示与实战 100% 一致。
 */
export function applyUpgradesToBallistics(
  ballisticsKey: string | undefined,
  base: WeaponBallisticsDef,
  upgrade?: WeaponUpgradeState | null,
  affixes?: WeaponAffixInstance[] | null
): EffectiveWeaponBallistics {
  const config = getUpgradeConfig(ballisticsKey);
  if (!upgrade || !config) {
    return affixes && affixes.length > 0 ? applyAffixesToBallistics({ ...base }, affixes) : { ...base };
  }

  const result: EffectiveWeaponBallistics = { ...base };
  const isShotgun = typeof base.pelletDamage === 'number';

  // 1. 伤害升级（霰弹枪加在单颗弹丸 pelletDamage 上）
  for (let lv = 0; lv < upgrade.damage; lv++) {
    const add = config.dimensions.damage?.levels[lv]?.damageAdd ?? 0;
    if (isShotgun && typeof result.pelletDamage === 'number') {
      result.pelletDamage += add;
    } else {
      result.damage += add;
    }
  }

  // 2. 弹夹装弹数升级
  for (let lv = 0; lv < upgrade.magSize; lv++) {
    const add = config.dimensions.magSize?.levels[lv]?.magAdd ?? 0;
    if (!result.infiniteAmmo) {
      result.magSize += add;
    }
  }

  // 3. 射程升级（同步按比例延长衰减起始距离）
  const origRange = Math.max(1, base.maxRangeM);
  for (let lv = 0; lv < upgrade.range; lv++) {
    const add = config.dimensions.range?.levels[lv]?.rangeAdd ?? 0;
    result.maxRangeM += add;
  }
  if (result.maxRangeM !== base.maxRangeM) {
    result.falloffStartM = Math.round((base.falloffStartM * (result.maxRangeM / origRange)) * 10) / 10;
  }

  // 4. 射速升级（减少开火间隔毫秒数，下限保护 45ms）
  for (let lv = 0; lv < upgrade.fireRate; lv++) {
    const off = config.dimensions.fireRate?.levels[lv]?.fireRateMsOff ?? 0;
    result.fireIntervalMs = Math.max(45, result.fireIntervalMs - off);
  }

  // 5. 持枪移速升级（降低移动速度惩罚，下限 0）
  for (let lv = 0; lv < upgrade.moveSpeed; lv++) {
    const off = config.dimensions.moveSpeed?.levels[lv]?.movePenaltyOff ?? 0;
    result.moveSpeedPenalty = Math.max(0, Math.round((result.moveSpeedPenalty - off) * 1000) / 1000);
  }

  // 6. 专属特殊改装
  if (upgrade.special) {
    const sp = config.special.effect;
    result.specialEffect = sp;
    if (sp.kind === 'pierce') {
      result.piercing = true;
    } else if (sp.kind === 'knockback') {
      result.enemyKnockbackM = Math.round((result.enemyKnockbackM + sp.knockbackM) * 100) / 100;
    } else if (sp.kind === 'spreadReduce') {
      result.hipSpread = Math.round(result.hipSpread * (1 - sp.percent) * 1000) / 1000;
      result.aimSpread = Math.round(result.aimSpread * (1 - sp.percent) * 1000) / 1000;
    } else if (sp.kind === 'pelletPlus') {
      result.pelletCount = (result.pelletCount ?? 1) + sp.count;
    }
  }

  return affixes && affixes.length > 0 ? applyAffixesToBallistics(result, affixes) : result;
}
