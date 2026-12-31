import { WEAPON_BALLISTICS } from '@/config/gameConfig';
import type { UpgradeDimension, WeaponBallisticsDef } from './types';

/**
 * ============================================================================
 * ZERO SECTOR // 武器个体金币改装升级总配置文件
 * ----------------------------------------------------------------------------
 * 你可以在这里集中调整每把武器的：
 * 1. 五个基础维度的 Lv.1 / Lv.2 数值增量（damageAdd / magAdd / rangeAdd / fireRateMsOff / movePenaltyOff）
 * 2. 每个维度每级的升级花费（costs: [Lv1花费, Lv2花费]）—— 表中价格即最终售价
 * 3. 专属特殊改装的名称、图标、效果参数与花费（special）
 *
 * 注意：
 * - 键名（pistol / smg / rhino / rifle / m4a1 / rpk / shotgun / dmr / sniper）
 *   对应 src/config/gameConfig.ts 中 WEAPON_BALLISTICS 的 key。
 * - 商店永远只出售未升级（全 0）白板武器；升级仅作用于已购买的具体武器个体。
 * - 升级项的说明文案（如「伤害 25→30」）不再写死在配置里，
 *   由 getUpgradeEffectDescription() / getSpecialUpgradeDescription() 根据
 *   WEAPON_BALLISTICS 中的武器实时基础属性自动推算，改基础数值后文案自动跟随。
 * ============================================================================
 */

export const UPGRADE_DIMENSIONS: readonly UpgradeDimension[] = [
  'damage',
  'magSize',
  'range',
  'fireRate',
  'moveSpeed',
] as const;

/** 每个基础维度最多升级次数 */
export const MAX_UPGRADE_LEVEL = 2;

/** 单级升级效果修正 */
export interface UpgradeEffectPerLevel {
  /** 伤害增量：每级基础伤害 +X（霰弹枪为每颗弹丸 +X） */
  damageAdd?: number;
  /** 弹夹增量：每级弹匣容量 +X 发 */
  magAdd?: number;
  /** 射程增量：每级最大有效射程 +X 米（并按比例延长衰减起始距离） */
  rangeAdd?: number;
  /** 射速增量：每级开火间隔减少 X 毫秒（越小射速越快） */
  fireRateMsOff?: number;
  /** 移速增量：每级持枪移速惩罚减少 X（如 0.10 -> 0.07 表示 -10% -> -7%） */
  movePenaltyOff?: number;
}

/** 全局升级维度显示模板 */
export const UPGRADE_DIMENSION_TEMPLATES: Record<
  UpgradeDimension,
  { dimension: UpgradeDimension; label: string; icon: string }
> = {
  damage: { dimension: 'damage', label: '伤害', icon: 'DMG' },
  magSize: { dimension: 'magSize', label: '弹夹', icon: 'MAG' },
  range: { dimension: 'range', label: '射程', icon: 'RNG' },
  fireRate: { dimension: 'fireRate', label: '射速', icon: 'RPM' },
  moveSpeed: { dimension: 'moveSpeed', label: '移速', icon: 'SPD' },
};

/** 武器专属特殊改装效果类型 */
export type SpecialUpgradeEffect =
  | { kind: 'slowOnHit'; slowPercent: number; durationMs: number } // 命中减速
  | { kind: 'knockback'; knockbackM: number } // 额外击退（米）
  | { kind: 'pierce'; enabled: true } // 子弹贯穿多目标
  | { kind: 'healOnKill'; healAmount: number } // 击杀回血
  | { kind: 'spreadReduce'; percent: number } // 散布缩小百分比（0.25 = -25%）
  | { kind: 'pelletPlus'; count: number } // 霰弹每次发射额外弹丸数
  | { kind: 'damageBonusVsArmor'; percent: number }; // 对护甲额外伤害百分比

export interface UpgradeMaterialReq {
  /** 所需收藏品/材料物品 ID（对应 items.ts 中 ITEM_CATALOG 的 key） */
  defId: string;
  /** 所需数量 */
  count: number;
}

export interface SpecialUpgradeDef {
  id: string;
  label: string;
  icon: string;
  /** 解锁特殊改装所需金币 */
  cost: number;
  /** 解锁特殊改装所需收藏品材料（可为空数组） */
  materials?: UpgradeMaterialReq[];
  effect: SpecialUpgradeEffect;
}

export interface WeaponDimensionUpgradeDef {
  /** [Lv.1 增量, Lv.2 增量] */
  levels: [UpgradeEffectPerLevel, UpgradeEffectPerLevel];
  /** [Lv.1 花费, Lv.2 花费] */
  costs: [number, number];
  /** [Lv.1 所需材料列表, Lv.2 所需材料列表] */
  materials?: [UpgradeMaterialReq[], UpgradeMaterialReq[]];
}

export interface WeaponUpgradeConfig {
  /** 对应 WEAPON_BALLISTICS 的键名 */
  weaponId: string;
  dimensions: Record<UpgradeDimension, WeaponDimensionUpgradeDef>;
  special: SpecialUpgradeDef;
}

/**
 * 9 把可改装枪械的升级数值与费用配置表（可直接修改后热更新生效）
 * 注：自制弹弓（slingshot）定位为 0 成本入门过渡武器，不开放改装。
 */
export const WEAPON_UPGRADE_CONFIGS: Record<string, WeaponUpgradeConfig> = {
  /** 1. M9 手枪 (pistol) — 轻武器档位（Lv1 绿/蓝 → Lv2 紫 → 特殊 金） */
  pistol: {
    weaponId: 'pistol',
    dimensions: {
      damage: {
        levels: [{ damageAdd: 5 }, { damageAdd: 8 }],
        costs: [1500, 3600],
        materials: [[{ defId: 'loot_bolts', count: 1 }], [{ defId: 'loot_intel', count: 1 }]],
      },
      magSize: {
        levels: [{ magAdd: 3 }, { magAdd: 4 }],
        costs: [1200, 2700],
        materials: [[{ defId: 'loot_copper_wire', count: 1 }], [{ defId: 'loot_sat_phone', count: 1 }]],
      },
      range: {
        levels: [{ rangeAdd: 2 }, { rangeAdd: 3 }],
        costs: [1200, 2400],
        materials: [[{ defId: 'loot_usb', count: 1 }], [{ defId: 'loot_surveyor', count: 1 }]],
      },
      fireRate: {
        levels: [{ fireRateMsOff: 50 }, { fireRateMsOff: 80 }],
        costs: [1800, 4200],
        materials: [[{ defId: 'loot_radio', count: 1 }], [{ defId: 'loot_gold_watch', count: 1 }]],
      },
      moveSpeed: {
        levels: [{ movePenaltyOff: 0.02 }, { movePenaltyOff: 0.02 }],
        costs: [900, 1800],
        materials: [[{ defId: 'loot_tape', count: 1 }], [{ defId: 'loot_sat_phone', count: 1 }]],
      },
    },
    special: {
      id: 'pistol-slow',
      label: '冰弹头',
      icon: 'ICE',
      cost: 6000,
      materials: [{ defId: 'loot_gpu', count: 1 }],
      effect: { kind: 'slowOnHit', slowPercent: 0.2, durationMs: 2000 },
    },
  },

  /** 2. MP5 冲锋枪 (smg) — 轻武器档位（Lv1 绿/蓝 → Lv2 紫 → 特殊 金） */
  smg: {
    weaponId: 'smg',
    dimensions: {
      damage: {
        levels: [{ damageAdd: 3 }, { damageAdd: 5 }],
        costs: [1800, 4500],
        materials: [[{ defId: 'loot_usb', count: 1 }], [{ defId: 'loot_intel', count: 1 }]],
      },
      magSize: {
        levels: [{ magAdd: 5 }, { magAdd: 10 }],
        costs: [1500, 3600],
        materials: [[{ defId: 'loot_bolts', count: 1 }], [{ defId: 'loot_sat_phone', count: 1 }]],
      },
      range: {
        levels: [{ rangeAdd: 1 }, { rangeAdd: 2 }],
        costs: [1500, 3000],
        materials: [[{ defId: 'loot_radio', count: 1 }], [{ defId: 'loot_surveyor', count: 1 }]],
      },
      fireRate: {
        levels: [{ fireRateMsOff: 10 }, { fireRateMsOff: 17 }],
        costs: [2100, 4800],
        materials: [[{ defId: 'loot_battery_pack', count: 1 }], [{ defId: 'loot_gold_watch', count: 1 }]],
      },
      moveSpeed: {
        levels: [{ movePenaltyOff: 0.02 }, { movePenaltyOff: 0.02 }],
        costs: [900, 1800],
        materials: [[{ defId: 'loot_copper_wire', count: 1 }], [{ defId: 'loot_sat_phone', count: 1 }]],
      },
    },
    special: {
      id: 'smg-knockback',
      label: '冲击弹头',
      icon: '',
      cost: 5400,
      materials: [{ defId: 'loot_gold_bar', count: 1 }],
      effect: { kind: 'knockback', knockbackM: 0.5 },
    },
  },

  /** 3. 犀牛冲锋枪 (rhino) — 轻武器档位（Lv1 绿/蓝 → Lv2 紫 → 特殊 金） */
  rhino: {
    weaponId: 'rhino',
    dimensions: {
      damage: {
        levels: [{ damageAdd: 2 }, { damageAdd: 3 }],
        costs: [1500, 3000],
        materials: [[{ defId: 'loot_usb', count: 1 }], [{ defId: 'loot_intel', count: 1 }]],
      },
      magSize: {
        levels: [{ magAdd: 10 }, { magAdd: 16 }],
        costs: [1800, 4200],
        materials: [[{ defId: 'loot_battery_pack', count: 1 }], [{ defId: 'loot_sat_phone', count: 1 }]],
      },
      range: {
        levels: [{ rangeAdd: 1 }, { rangeAdd: 2 }],
        costs: [1200, 2400],
        materials: [[{ defId: 'loot_silver_watch', count: 1 }], [{ defId: 'loot_surveyor', count: 1 }]],
      },
      fireRate: {
        levels: [{ fireRateMsOff: 5 }, { fireRateMsOff: 8 }],
        costs: [2400, 5400],
        materials: [[{ defId: 'loot_radio', count: 1 }], [{ defId: 'loot_gold_watch', count: 1 }]],
      },
      moveSpeed: {
        levels: [{ movePenaltyOff: 0.02 }, { movePenaltyOff: 0.02 }],
        costs: [900, 1800],
        materials: [[{ defId: 'loot_powerbank', count: 1 }], [{ defId: 'loot_sat_phone', count: 1 }]],
      },
    },
    special: {
      id: 'rhino-heal',
      label: '吸血弹头',
      icon: 'HP',
      cost: 7500,
      materials: [{ defId: 'loot_medal_box', count: 1 }],
      effect: { kind: 'healOnKill', healAmount: 5 },
    },
  },

  /** 4. AK-74 步枪 (rifle) — 主力步枪档位（Lv1 蓝/紫 → Lv2 金 → 特殊 红） */
  rifle: {
    weaponId: 'rifle',
    dimensions: {
      damage: {
        levels: [{ damageAdd: 5 }, { damageAdd: 8 }],
        costs: [2400, 6000],
        materials: [[{ defId: 'loot_intel', count: 1 }], [{ defId: 'loot_gpu', count: 1 }]],
      },
      magSize: {
        levels: [{ magAdd: 5 }, { magAdd: 10 }],
        costs: [1800, 4200],
        materials: [[{ defId: 'loot_battery_pack', count: 1 }], [{ defId: 'loot_medal_box', count: 1 }]],
      },
      range: {
        levels: [{ rangeAdd: 2 }, { rangeAdd: 3 }],
        costs: [2100, 4500],
        materials: [[{ defId: 'loot_surveyor', count: 1 }], [{ defId: 'loot_mandel_cpu', count: 1 }]],
      },
      fireRate: {
        levels: [{ fireRateMsOff: 20 }, { fireRateMsOff: 30 }],
        costs: [2700, 6600],
        materials: [[{ defId: 'loot_sat_phone', count: 1 }], [{ defId: 'loot_gold_bar', count: 1 }]],
      },
      moveSpeed: {
        levels: [{ movePenaltyOff: 0.03 }, { movePenaltyOff: 0.03 }],
        costs: [1200, 2700],
        materials: [[{ defId: 'loot_radio', count: 1 }], [{ defId: 'loot_medal_box', count: 1 }]],
      },
    },
    special: {
      id: 'rifle-pierce',
      label: '穿甲弹头',
      icon: '',
      cost: 12000,
      materials: [{ defId: 'loot_golden_rifle', count: 1 }],
      effect: { kind: 'pierce', enabled: true },
    },
  },

  /** 5. M4A1 步枪 (m4a1) — 主力步枪档位（Lv1 蓝/紫 → Lv2 金 → 特殊 红） */
  m4a1: {
    weaponId: 'm4a1',
    dimensions: {
      damage: {
        levels: [{ damageAdd: 4 }, { damageAdd: 7 }],
        costs: [2400, 5400],
        materials: [[{ defId: 'loot_intel', count: 1 }], [{ defId: 'loot_gpu', count: 1 }]],
      },
      magSize: {
        levels: [{ magAdd: 5 }, { magAdd: 10 }],
        costs: [1800, 4200],
        materials: [[{ defId: 'loot_battery_pack', count: 1 }], [{ defId: 'loot_medal_box', count: 1 }]],
      },
      range: {
        levels: [{ rangeAdd: 2 }, { rangeAdd: 3 }],
        costs: [2100, 4500],
        materials: [[{ defId: 'loot_surveyor', count: 1 }], [{ defId: 'loot_mandel_cpu', count: 1 }]],
      },
      fireRate: {
        levels: [{ fireRateMsOff: 15 }, { fireRateMsOff: 25 }],
        costs: [2700, 6000],
        materials: [[{ defId: 'loot_sat_phone', count: 1 }], [{ defId: 'loot_gold_bar', count: 1 }]],
      },
      moveSpeed: {
        levels: [{ movePenaltyOff: 0.03 }, { movePenaltyOff: 0.03 }],
        costs: [1200, 2700],
        materials: [[{ defId: 'loot_radio', count: 1 }], [{ defId: 'loot_gpu', count: 1 }]],
      },
    },
    special: {
      id: 'm4a1-spread',
      label: '精准套件',
      icon: '',
      cost: 10500,
      materials: [{ defId: 'loot_quantum_terminal', count: 1 }],
      effect: { kind: 'spreadReduce', percent: 0.25 },
    },
  },

  /** 6. RPK 轻机枪 (rpk) — 重武器档位（Lv1 紫/金 → Lv2 红 → 特殊 双红） */
  rpk: {
    weaponId: 'rpk',
    dimensions: {
      damage: {
        levels: [{ damageAdd: 4 }, { damageAdd: 6 }],
        costs: [2700, 6000],
        materials: [[{ defId: 'loot_gpu', count: 1 }], [{ defId: 'loot_golden_rifle', count: 1 }]],
      },
      magSize: {
        levels: [{ magAdd: 10 }, { magAdd: 20 }],
        costs: [2400, 6000],
        materials: [[{ defId: 'loot_intel', count: 1 }], [{ defId: 'loot_quantum_terminal', count: 1 }]],
      },
      range: {
        levels: [{ rangeAdd: 2 }, { rangeAdd: 3 }],
        costs: [1800, 3900],
        materials: [[{ defId: 'loot_surveyor', count: 1 }], [{ defId: 'loot_heart_of_africa', count: 1 }]],
      },
      fireRate: {
        levels: [{ fireRateMsOff: 5 }, { fireRateMsOff: 8 }],
        costs: [3000, 6600],
        materials: [[{ defId: 'loot_mandel_cpu', count: 1 }], [{ defId: 'loot_quantum_terminal', count: 1 }]],
      },
      moveSpeed: {
        levels: [{ movePenaltyOff: 0.05 }, { movePenaltyOff: 0.05 }],
        costs: [1500, 3600],
        materials: [[{ defId: 'loot_sat_phone', count: 1 }], [{ defId: 'loot_golden_rifle', count: 1 }]],
      },
    },
    special: {
      id: 'rpk-slow',
      label: '重型弹头',
      icon: '',
      cost: 13500,
      materials: [{ defId: 'loot_heart_of_africa', count: 1 }, { defId: 'loot_golden_rifle', count: 1 }],
      effect: { kind: 'slowOnHit', slowPercent: 0.25, durationMs: 3000 },
    },
  },

  /** 7. M870 霰弹枪 (shotgun) — 主力霰弹档位（Lv1 蓝/紫 → Lv2 金 → 特殊 红） */
  shotgun: {
    weaponId: 'shotgun',
    dimensions: {
      damage: {
        levels: [{ damageAdd: 2 }, { damageAdd: 3 }],
        costs: [2100, 4800],
        materials: [[{ defId: 'loot_intel', count: 1 }], [{ defId: 'loot_gpu', count: 1 }]],
      },
      magSize: {
        levels: [{ magAdd: 2 }, { magAdd: 2 }],
        costs: [1800, 3900],
        materials: [[{ defId: 'loot_battery_pack', count: 1 }], [{ defId: 'loot_medal_box', count: 1 }]],
      },
      range: {
        levels: [{ rangeAdd: 1 }, { rangeAdd: 2 }],
        costs: [1500, 3300],
        materials: [[{ defId: 'loot_radio', count: 1 }], [{ defId: 'loot_gold_bar', count: 1 }]],
      },
      fireRate: {
        levels: [{ fireRateMsOff: 100 }, { fireRateMsOff: 150 }],
        costs: [2700, 6000],
        materials: [[{ defId: 'loot_sat_phone', count: 1 }], [{ defId: 'loot_mandel_cpu', count: 1 }]],
      },
      moveSpeed: {
        levels: [{ movePenaltyOff: 0.03 }, { movePenaltyOff: 0.03 }],
        costs: [1200, 2700],
        materials: [[{ defId: 'loot_usb', count: 1 }], [{ defId: 'loot_medal_box', count: 1 }]],
      },
    },
    special: {
      id: 'shotgun-pellet',
      label: '扩展弹仓',
      icon: '',
      cost: 11400,
      materials: [{ defId: 'loot_golden_rifle', count: 1 }],
      effect: { kind: 'pelletPlus', count: 1 },
    },
  },

  /** 8. SKS 射手步枪 (dmr) — 重武器档位（Lv1 紫/金 → Lv2 红 → 特殊 双红） */
  dmr: {
    weaponId: 'dmr',
    dimensions: {
      damage: {
        levels: [{ damageAdd: 10 }, { damageAdd: 15 }],
        costs: [3600, 9000],
        materials: [[{ defId: 'loot_mandel_cpu', count: 1 }], [{ defId: 'loot_quantum_terminal', count: 1 }]],
      },
      magSize: {
        levels: [{ magAdd: 3 }, { magAdd: 5 }],
        costs: [2100, 4800],
        materials: [[{ defId: 'loot_intel', count: 1 }], [{ defId: 'loot_golden_rifle', count: 1 }]],
      },
      range: {
        levels: [{ rangeAdd: 5 }, { rangeAdd: 10 }],
        costs: [2700, 6000],
        materials: [[{ defId: 'loot_surveyor', count: 1 }], [{ defId: 'loot_heart_of_africa', count: 1 }]],
      },
      fireRate: {
        levels: [{ fireRateMsOff: 100 }, { fireRateMsOff: 150 }],
        costs: [3600, 8400],
        materials: [[{ defId: 'loot_gpu', count: 1 }], [{ defId: 'loot_quantum_terminal', count: 1 }]],
      },
      moveSpeed: {
        levels: [{ movePenaltyOff: 0.03 }, { movePenaltyOff: 0.03 }],
        costs: [1500, 3600],
        materials: [[{ defId: 'loot_gold_watch', count: 1 }], [{ defId: 'loot_golden_rifle', count: 1 }]],
      },
    },
    special: {
      id: 'dmr-armor',
      label: '反器材弹头',
      icon: 'ARM',
      cost: 15000,
      materials: [{ defId: 'loot_quantum_terminal', count: 1 }, { defId: 'loot_golden_rifle', count: 1 }],
      effect: { kind: 'damageBonusVsArmor', percent: 0.2 },
    },
  },

  /** 9. M24 狙击步枪 (sniper) — 顶级狙击档位（Lv1 紫/金 → Lv2 红 → 特殊 双红） */
  sniper: {
    weaponId: 'sniper',
    dimensions: {
      damage: {
        levels: [{ damageAdd: 15 }, { damageAdd: 25 }],
        costs: [4500, 12000],
        materials: [[{ defId: 'loot_gpu', count: 1 }], [{ defId: 'loot_heart_of_africa', count: 1 }]],
      },
      magSize: {
        levels: [{ magAdd: 2 }, { magAdd: 3 }],
        costs: [2400, 5400],
        materials: [[{ defId: 'loot_medal_box', count: 1 }], [{ defId: 'loot_quantum_terminal', count: 1 }]],
      },
      range: {
        levels: [{ rangeAdd: 10 }, { rangeAdd: 20 }],
        costs: [3000, 7500],
        materials: [[{ defId: 'loot_surveyor', count: 1 }], [{ defId: 'loot_heart_of_africa', count: 1 }]],
      },
      fireRate: {
        levels: [{ fireRateMsOff: 100 }, { fireRateMsOff: 200 }],
        costs: [4500, 10500],
        materials: [[{ defId: 'loot_mandel_cpu', count: 1 }], [{ defId: 'loot_golden_rifle', count: 1 }]],
      },
      moveSpeed: {
        levels: [{ movePenaltyOff: 0.03 }, { movePenaltyOff: 0.03 }],
        costs: [1500, 3600],
        materials: [[{ defId: 'loot_gold_bar', count: 1 }], [{ defId: 'loot_quantum_terminal', count: 1 }]],
      },
    },
    special: {
      id: 'sniper-slow',
      label: '标记弹头',
      icon: '',
      cost: 16500,
      materials: [{ defId: 'loot_heart_of_africa', count: 1 }, { defId: 'loot_quantum_terminal', count: 1 }],
      effect: { kind: 'slowOnHit', slowPercent: 0.15, durationMs: 4000 },
    },
  },
};

/** 根据弹道键名获取升级配置 */
export function getUpgradeConfig(ballisticsKey?: string): WeaponUpgradeConfig | undefined {
  if (!ballisticsKey) return undefined;
  return WEAPON_UPGRADE_CONFIGS[ballisticsKey];
}

/**
 * 把某维度前 uptoLevel 级的增量累加到基础属性后的实际值。
 * 与 WeaponUpgradeSystem.applyUpgradesToBallistics 的累加口径保持一致
 * （霰弹取单颗弹丸、射速下限 45ms、移速惩罚下限 0、无限弹药不加弹匣）。
 */
function calcDimValueAtLevel(
  ballistics: WeaponBallisticsDef,
  dim: UpgradeDimension,
  uptoLevel: number,
  levels: readonly UpgradeEffectPerLevel[],
): number {
  switch (dim) {
    case 'damage': {
      const isShotgun = typeof ballistics.pelletDamage === 'number';
      let v = isShotgun ? (ballistics.pelletDamage ?? ballistics.damage) : ballistics.damage;
      for (let i = 0; i < uptoLevel && i < levels.length; i++) v += levels[i].damageAdd ?? 0;
      return v;
    }
    case 'magSize': {
      if (ballistics.infiniteAmmo) return ballistics.magSize;
      let v = ballistics.magSize;
      for (let i = 0; i < uptoLevel && i < levels.length; i++) v += levels[i].magAdd ?? 0;
      return v;
    }
    case 'range': {
      let v = ballistics.maxRangeM;
      for (let i = 0; i < uptoLevel && i < levels.length; i++) v += levels[i].rangeAdd ?? 0;
      return v;
    }
    case 'fireRate': {
      let v = ballistics.fireIntervalMs;
      for (let i = 0; i < uptoLevel && i < levels.length; i++) v -= levels[i].fireRateMsOff ?? 0;
      return Math.max(45, v);
    }
    case 'moveSpeed': {
      let v = ballistics.moveSpeedPenalty;
      for (let i = 0; i < uptoLevel && i < levels.length; i++) v -= levels[i].movePenaltyOff ?? 0;
      return Math.max(0, Math.round(v * 1000) / 1000);
    }
  }
}

/**
 * 动态生成某维度升级说明文案（如「伤害 25→30」）。
 * @param levelIndex 要展示的是从哪一级升到哪一级：0 = Lv0→Lv1，1 = Lv1→Lv2
 * 数值由武器当前基础属性（WEAPON_BALLISTICS）+ 已累积增量实时推算，
 * 这样 gameConfig 里改了基础数值后，文案无需手动同步。
 */
export function getUpgradeEffectDescription(
  ballisticsKey: string | undefined,
  dim: UpgradeDimension,
  levelIndex: 0 | 1,
): string {
  const config = getUpgradeConfig(ballisticsKey);
  const ballistics = ballisticsKey ? WEAPON_BALLISTICS[ballisticsKey] : undefined;
  if (!config || !ballistics) return '';
  const def = config.dimensions[dim];
  if (!def) return '';

  const isShotgun = typeof ballistics.pelletDamage === 'number';
  const before = calcDimValueAtLevel(ballistics, dim, levelIndex, def.levels);
  const after = calcDimValueAtLevel(ballistics, dim, levelIndex + 1, def.levels);

  switch (dim) {
    case 'damage':
      return isShotgun
        ? `单颗弹丸 ${before}→${after}`
        : `伤害 ${before}→${after}`;
    case 'magSize':
      return `弹匣 ${before}→${after}`;
    case 'range':
      return `射程 ${before}→${after}m`;
    case 'fireRate':
      return `开火间隔 ${before}→${after}ms`;
    case 'moveSpeed':
      return `移速惩罚 ${Math.round(before * 100)}%→${Math.round(after * 100)}%`;
    default:
      return '';
  }
}

/** 专属特殊改装说明文案：由 effect 参数 + 武器当前基础属性动态生成，配置里不再写死 */
export function getSpecialUpgradeDescription(ballisticsKey: string | undefined): string {
  const config = getUpgradeConfig(ballisticsKey);
  if (!config) return '';
  const effect = config.special.effect;
  switch (effect.kind) {
    case 'slowOnHit':
      return `命中敌人后减速 ${Math.round(effect.slowPercent * 100)}%，持续 ${effect.durationMs / 1000} 秒`;
    case 'knockback':
      return `命中额外击退敌人 ${effect.knockbackM} 米`;
    case 'pierce':
      return '子弹获得穿透能力，可贯穿多个目标';
    case 'healOnKill':
      return `每击杀一名敌人回复 ${effect.healAmount} 点生命`;
    case 'spreadReduce':
      return `散布缩小 ${Math.round(effect.percent * 100)}%，腰射更精准`;
    case 'pelletPlus': {
      const pelletCount = ballisticsKey
        ? WEAPON_BALLISTICS[ballisticsKey]?.pelletCount
        : undefined;
      return pelletCount
        ? `每发弹丸数 +${effect.count}（${pelletCount}→${pelletCount + effect.count}）`
        : `每发弹丸数 +${effect.count}`;
    }
    case 'damageBonusVsArmor':
      return `对护甲伤害 +${Math.round(effect.percent * 100)}%`;
    default:
      return '';
  }
}

/** 计算某把武器满改总价 */
export function getTotalUpgradeCost(config: WeaponUpgradeConfig): number {
  let total = config.special.cost;
  for (const dim of UPGRADE_DIMENSIONS) {
    const d = config.dimensions[dim];
    if (d) total += d.costs[0] + d.costs[1];
  }
  return total;
}
