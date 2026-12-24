import type { GearTier } from '@/data/armor';

/**
 * ============================================================================
 * 废土余生 // 敌人兵种与词条数值总配置文件 (enemyConfig.ts)
 * ----------------------------------------------------------------------------
 * 本文件专门集中存放所有敌人的基础属性、每级成长倍率、刷新数量、AI 行为参数、
 * 金色「走私客」参数以及敌人词条刷新概率。修改后保存即可热更新生效。
 *
 * 【等级成长计算公式】
 *   最终血量     = 兵种基础 hp × ENEMY_TIER_MULTIPLIERS[等级].hpMult
 *   最终护甲值   = (兵种基础 armorDurability 或 默认护甲耐久) × armorDurabilityMult
 *   最终伤害     = 兵种基础伤害 × ENEMY_TIER_MULTIPLIERS[等级].damageMult
 *   最终移动速度 = 兵种基础速度 × ENEMY_TIER_MULTIPLIERS[等级].speedMult
 *   最终攻击间隔 = 兵种基础间隔 × ENEMY_TIER_MULTIPLIERS[等级].attackIntervalMult（越小越快）
 * ============================================================================
 */

export interface EnemyTierMultiplier {
  /** 生命值倍率 */
  hpMult: number;
  /** 护甲耐久倍率（在对应护甲等级基础耐久上的额外缩放） */
  armorDurabilityMult: number;
  /** 攻击伤害倍率 */
  damageMult: number;
  /** 移动速度倍率 */
  speedMult: number;
  /** 攻击间隔倍率（< 1 表示攻击更快） */
  attackIntervalMult: number;
}

/** 1. 敌人 1~6 级属性成长倍率表（每升一级各属性乘以下表倍率） */
export const ENEMY_TIER_MULTIPLIERS: Record<GearTier, EnemyTierMultiplier> = {
  1: { hpMult: 1.0, armorDurabilityMult: 1.0, damageMult: 1.0, speedMult: 1.0, attackIntervalMult: 1.0 },
  2: { hpMult: 1.15, armorDurabilityMult: 1.05, damageMult: 1.1, speedMult: 1.04, attackIntervalMult: 0.96 },
  3: { hpMult: 1.3, armorDurabilityMult: 1.1, damageMult: 1.2, speedMult: 1.08, attackIntervalMult: 0.92 },
  4: { hpMult: 1.5, armorDurabilityMult: 1.15, damageMult: 1.32, speedMult: 1.12, attackIntervalMult: 0.88 },
  5: { hpMult: 1.75, armorDurabilityMult: 1.2, damageMult: 1.45, speedMult: 1.15, attackIntervalMult: 0.84 },
  6: { hpMult: 2.0, armorDurabilityMult: 1.3, damageMult: 1.6, speedMult: 1.18, attackIntervalMult: 0.8 },
};

/** 2. 持枪远程敌人配置（拾荒者 / 精英佣兵 / 首领铁砧） */
export const RANGED_ENEMY_CONFIG = {
  /** 警戒发现玩家距离（像素） */
  aggroRangePx: 420,
  /** 进入该距离后停步站桩射击（像素） */
  holdFireRangePx: 190,
  /** 子弹最大射程 / 攻击距离（像素） */
  attackRangePx: 460,
  /** 敌人子弹飞行速度（像素/秒） */
  bulletSpeedPx: 480,
  /** 单弹匣连射发数（打空后进入换弹窗口） */
  magSize: 10,
  /** 换弹耗时（毫秒，玩家可趁此窗口反打） */
  reloadTimeMs: 1650,
  /** 通用基础追击移动速度（像素/秒，各兵种未单独覆盖时使用） */
  chaseSpeed: 95,
  /** 通用基础巡逻移动速度（像素/秒） */
  patrolSpeed: 55,

  // 兼容旧字段兜底值
  hp: 75,
  armor: 35,
  armorLevelRange: [1, 2] as [number, number],
  bulletPenLevel: 2,
  bulletDamage: 11,
  fireIntervalMs: 950,

  /** 2.1 普通 AK 拾荒者（基础远程单位，保持白板无词条） */
  scavenger: {
    /** 荒野游荡刷新数量区间 [最少, 最多] */
    spawnCountRange: [5, 7] as [number, number],
    /** 基础生命值（× 等级 hpMult） */
    hp: 75,
    /** 基础护甲耐久值（若为 0 则按护甲等级默认耐久，× armorDurabilityMult） */
    armorDurability: 55,
    /** 随机护甲等级区间 [最小, 最大]（1~6 级） */
    armorLevelRange: [1, 2] as [number, number],
    /** 基础追击移动速度（像素/秒，× speedMult） */
    chaseSpeed: 95,
    /** 基础巡逻移动速度（像素/秒，× speedMult） */
    patrolSpeed: 55,
    /** 基础单发子弹伤害（× damageMult） */
    bulletDamage: 11,
    /** 子弹穿甲等级（1~6 级） */
    bulletPenLevel: 2,
    /** 基础开火间隔（毫秒，× attackIntervalMult） */
    fireIntervalMs: 950,
  },

  /** 2.2 精英 AK 佣兵（中高甲远程单位，可刷新词条） */
  mercenary: {
    /** 荒野游荡刷新数量区间 [最少, 最多] */
    spawnCountRange: [2, 3] as [number, number],
    /** 基础生命值（× 等级 hpMult） */
    hp: 100,
    /** 基础护甲耐久值（× armorDurabilityMult） */
    armorDurability: 100,
    /** 随机护甲等级区间 [最小, 最大]（1~6 级） */
    armorLevelRange: [3, 4] as [number, number],
    /** 基础追击移动速度（像素/秒，× speedMult） */
    chaseSpeed: 104,
    /** 基础巡逻移动速度（像素/秒，× speedMult） */
    patrolSpeed: 60,
    /** 基础单发子弹伤害（× damageMult） */
    bulletDamage: 13,
    /** 子弹穿甲等级（1~6 级） */
    bulletPenLevel: 3,
    /** 基础开火间隔（毫秒，× attackIntervalMult） */
    fireIntervalMs: 820,
  },

  /** 2.3 据点首领「铁砧」（BOSS 重甲枪手，必带 2 个词条） */
  boss: {
    /** 基础生命值（× 等级 hpMult） */
    hp: 200,
    /** 基础护甲耐久值（× armorDurabilityMult） */
    armorDurability: 155,
    /** 随机护甲等级区间 [最小, 最大]（1~6 级） */
    armorLevelRange: [5, 6] as [number, number],
    /** 基础追击移动速度（像素/秒，× speedMult） */
    chaseSpeed: 98,
    /** 基础巡逻移动速度（像素/秒，× speedMult） */
    patrolSpeed: 52,
    /** 基础单发子弹伤害（× damageMult） */
    bulletDamage: 15,
    /** 子弹穿甲等级（1~6 级） */
    bulletPenLevel: 4,
    /** 基础开火间隔（毫秒，× attackIntervalMult） */
    fireIntervalMs: 680,
  },
};

/** 3. 群居近战民兵配置（持钢管 / 废土狼牙棒，2-6 人聚堆刷新） */
export const MILITIA_ENEMY_CONFIG = {
  /** 每局战区刷新的民兵群落数量区间 [最少几堆, 最多几堆] */
  groupCountRange: [2, 3] as [number, number],
  /** 每堆聚居人数区间 [最少, 最多] */
  groupSizeRange: [2, 6] as [number, number],
  /** 同群落聚堆刷新散布半径（像素） */
  clusterRadiusPx: 95,
  /** 同群内钢管民兵生成比例（0.55 = 55% 钢管，45% 废土狼牙棒） */
  pipeRatio: 0.55,
  /** 警戒发现玩家距离（像素） */
  aggroRangePx: 460,
  /** 基础巡逻移动速度（像素/秒，× speedMult） */
  patrolSpeed: 60,
  /** 挥击前摇命中判定延迟（毫秒） */
  hitDelayMs: 170,
  /** 攻击动画触发后的有效挥击判定半径（像素） */
  hitCheckRadiusPx: 78,

  /** 3.1 钢管民兵 */
  pipe: {
    /** 基础生命值（× hpMult） */
    hp: 80,
    /** 基础护甲耐久值（× armorDurabilityMult） */
    armorDurability: 50,
    /** 随机护甲等级区间 [最小, 最大] */
    armorLevelRange: [1, 2] as [number, number],
    /** 基础追击移动速度（像素/秒，× speedMult） */
    chaseSpeed: 132,
    /** 进入该距离后停步挥击（像素） */
    attackRangePx: 62,
    /** 基础攻击间隔（毫秒，× attackIntervalMult） */
    attackCooldownMs: 950,
    /** 基础近战伤害（× damageMult） */
    damage: 13,
    /** 近战等效穿甲等级 */
    penLevel: 2,
    /** 命中玩家击退距离（像素） */
    knockbackPx: 14,
  },

  /** 3.2 废土狼牙棒民兵 */
  bat: {
    /** 基础生命值（× hpMult） */
    hp: 95,
    /** 基础护甲耐久值（× armorDurabilityMult） */
    armorDurability: 75,
    /** 随机护甲等级区间 [最小, 最大] */
    armorLevelRange: [2, 3] as [number, number],
    /** 基础追击移动速度（像素/秒，× speedMult） */
    chaseSpeed: 140,
    /** 进入该距离后停步挥击（像素） */
    attackRangePx: 68,
    /** 基础攻击间隔（毫秒，× attackIntervalMult） */
    attackCooldownMs: 1050,
    /** 基础近战伤害（× damageMult） */
    damage: 17,
    /** 近战等效穿甲等级 */
    penLevel: 3,
    /** 命中玩家击退距离（像素） */
    knockbackPx: 18,
  },
};

/** 4. 金色财宝怪「走私客」专属配置（发现玩家后逃跑，击杀必掉高价值物资/词条武器） */
export const SMUGGLER_ENEMY_CONFIG = {
  /** 每局地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [1, 2] as [number, number],
  /** 基础生命值（血厚，× hpMult） */
  hp: 195,
  /** 基础护甲耐久值（× armorDurabilityMult） */
  armorDurability: 95,
  /** 随机护甲等级区间 [最小, 最大] */
  armorLevelRange: [2, 3] as [number, number],
  /** 巡逻移动速度（像素/秒） */
  patrolSpeed: 65,
  /** 发现玩家/受击后的逃跑移动速度（像素/秒） */
  fleeSpeed: 148,
  /** 逃离该距离（像素）且脱战超过 fleeResetMs 后恢复巡逻（不消失） */
  fleeSafeDistancePx: 880,
  /** 脱战恢复巡逻计时（毫秒） */
  fleeResetMs: 11000,
  /** 极低反击伤害（被逼近角落时偶尔自卫） */
  bulletDamage: 6,
  bulletPenLevel: 1,
  fireIntervalMs: 1800,
};

/** 5. 敌人词条刷新概率配置 */
export const ENEMY_AFFIX_CONFIG = {
  /** 民兵聚堆中指定第 1 名为“民兵小队长”并附带 1 条词条的概率 */
  militiaLeaderChance: 0.7,
  /** 武装佣兵（精英）附带 1 条词条的概率 */
  mercenaryChance: 0.5,
  /** 首领「铁砧」固定附带的词条数量 */
  bossAffixCount: 2,
  /** 脚底光环透明度 */
  auraAlpha: 0.32,
};
