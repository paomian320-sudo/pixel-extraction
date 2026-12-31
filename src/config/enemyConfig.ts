import type { GearTier } from '@/data/armor';

/**
 * ============================================================================
 * 无限地牢 // 敌人兵种与词条数值总配置文件 (enemyConfig.ts)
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
    /** 默认体型/高度缩放倍率 */
    defaultScale: 0.75,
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
    /** 默认体型/高度缩放倍率 */
    defaultScale: 0.75,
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
    /** 默认体型/高度缩放倍率 */
    defaultScale: 0.95,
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
    /** 默认体型/高度缩放倍率 */
    defaultScale: 0.78,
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
    /** 默认体型/高度缩放倍率 */
    defaultScale: 0.78,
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
  /** 默认体型/高度缩放倍率 */
  defaultScale: 0.75,
};

/** 5. 重机枪兵精英配置（负重慢步 → 预热 → 站桩扫射 → 散热换链） */
export const HEAVY_GUNNER_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [1, 2] as [number, number],
  /** 基础生命值（× hpMult） */
  hp: 220,
  /** 基础护甲耐久值（× armorDurabilityMult） */
  armorDurability: 150,
  /** 随机护甲等级区间 [最小, 最大] */
  armorLevelRange: [4, 5] as [number, number],
  /** 负重追击移动速度（像素/秒，× speedMult） */
  chaseSpeed: 62,
  /** 巡逻移动速度（像素/秒，× speedMult） */
  patrolSpeed: 40,
  /** 警戒发现距离（像素） */
  aggroRangePx: 460,
  /** 子弹最大射程（像素） */
  attackRangePx: 480,
  /** 单发伤害（× damageMult，低单发高射速） */
  bulletDamage: 8,
  /** 子弹穿甲等级 */
  bulletPenLevel: 3,
  /** 子弹飞行速度（像素/秒） */
  bulletSpeedPx: 500,
  /** 连射开火间隔（毫秒，越小越快） */
  fireIntervalMs: 115,
  /** 单条弹链连射发数 */
  burstMagSize: 24,
  /** 扫射散布角度（度） */
  spreadDeg: 11,
  /** 发现目标后枪管预热前摇（毫秒，给玩家找掩体时间） */
  windupMs: 700,
  /** 打空弹链后的散热换链窗口（毫秒，强制过热冷却时长） */
  cooldownMs: 2500,
  /** 背面受击弱点伤害倍率 */
  backWeakPointMult: 1.3,
  /** 背面受击触发强制过热的概率 */
  backOverheatChance: 0.45,
  /** 强制过热瘫痪冷却时长（ms） */
  forcedOverheatMs: 3500,
  /** 附带 1 条精英词条的概率 */
  affixChance: 0.5,
  /** 默认体型/高度缩放倍率 */
  defaultScale: 1.08,
};

/** 6. 荒原猎犬配置（高速近战突进，巡逻慢走 → 奔跑扑咬） */
export const WASTELAND_HOUND_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [2, 3] as [number, number],
  /** 基础生命值 */
  hp: 65,
  /** 基础护甲耐久（野兽无护甲默认 0） */
  armorDurability: 0,
  /** 随机护甲等级区间 [最小, 最大] */
  armorLevelRange: [1, 1] as [number, number],
  /** 奔跑追击速度（px/s） */
  chaseSpeed: 178,
  /** 巡逻慢走速度（px/s） */
  patrolSpeed: 72,
  /** 警戒发现距离（px） */
  aggroRangePx: 460,
  /** 扑咬攻击距离（px） */
  attackRangePx: 54,
  /** 撕咬冷却（ms） */
  attackCooldownMs: 850,
  /** 撕咬伤害 */
  damage: 14,
  /** 等效穿甲等级 */
  penLevel: 2,
  /** 击退距离（px） */
  knockbackPx: 14,
  /** 默认体型/高度缩放倍率 */
  defaultScale: 0.78,
};

/** 7. 酸液囊兽配置（远程抛物线吐酸 → 落地溅射 → 残留腐蚀毒池） */
export const ACID_SAC_BEAST_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [1, 2] as [number, number],
  /** 基础生命值 */
  hp: 135,
  /** 基础护甲耐久 */
  armorDurability: 45,
  /** 随机护甲等级区间 [最小, 最大] */
  armorLevelRange: [2, 3] as [number, number],
  /** 爬行追击速度（px/s） */
  chaseSpeed: 68,
  /** 巡逻移动速度（px/s） */
  patrolSpeed: 42,
  /** 警戒发现距离（px） */
  aggroRangePx: 480,
  /** 吐酸最大射程（px） */
  attackRangePx: 420,
  /** 吐酸前摇蓄力（ms） */
  windupMs: 650,
  /** 吐酸冷却（ms） */
  attackCooldownMs: 2800,
  /** 酸弹直击伤害 */
  projectileDamage: 16,
  /** 酸弹穿甲等级 */
  projectilePenLevel: 2,
  /** 酸弹抛物线飞行时长（ms） */
  flightTimeMs: 720,
  /** 落地毒池半径（px） */
  puddleRadiusPx: 54,
  /** 毒池持续时长（ms） */
  puddleDurationMs: 4500,
  /** 毒池伤害跳频（ms） */
  puddleTickMs: 600,
  /** 毒池单次腐蚀伤害 */
  puddleDamage: 5,
  /** 毒池减速比例（0~0.7） */
  puddleSlowFactor: 0.35,
  /** 默认体型/高度缩放倍率 */
  defaultScale: 0.88,
};

/** 8. 腐肉爬行者配置（伏击型：潜伏装死 → 靠近惊醒 → 爬行飞扑） */
export const CARRION_CRAWLER_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [2, 3] as [number, number],
  /** 基础生命值 */
  hp: 85,
  /** 基础护甲耐久 */
  armorDurability: 20,
  /** 随机护甲等级区间 [最小, 最大] */
  armorLevelRange: [1, 2] as [number, number],
  /** 潜伏惊醒触发距离（px） */
  awakenRangePx: 230,
  /** 惊醒起身耗时（ms） */
  awakenMs: 720,
  /** 爬行追击速度（px/s） */
  chaseSpeed: 128,
  /** 巡逻移动速度（px/s） */
  patrolSpeed: 45,
  /** 飞扑触发距离（px） */
  pounceRangePx: 140,
  /** 飞扑冲刺速度（px/s） */
  pounceSpeed: 310,
  /** 飞扑冷却（ms） */
  pounceCooldownMs: 2600,
  /** 扑击伤害 */
  damage: 18,
  /** 等效穿甲等级 */
  penLevel: 2,
  /** 击退距离（px） */
  knockbackPx: 18,
  /** 默认体型/高度缩放倍率 */
  defaultScale: 0.82,
};

/** 9. 穴居虫巢配置（固定可摧毁建筑：首次触发出 2 只，触发范围内每 2~8s 出 1 只，上限 5 只） */
export const BURROW_NEST_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [1, 2] as [number, number],
  /** 巢穴基础生命值 */
  hp: 260,
  /** 巢穴基础护甲耐久 */
  armorDurability: 40,
  /** 巢穴护甲等级区间 [最小, 最大] */
  armorLevelRange: [1, 2] as [number, number],
  /** 玩家进入该范围（px）或巢穴受击后激活出虫 */
  triggerRangePx: 460,
  /** 首次触发立即生成的虫子数量 */
  initialSpawnCount: 2,
  /** 之后每次出虫随机间隔（毫秒）[最短, 最长] */
  spawnIntervalMsRange: [2000, 8000] as [number, number],
  /** 单个巢穴同时存活虫子数量上限 */
  maxAliveBugs: 5,
  /** 黑虫生成比例（0~1，0.7 = 70% 黑虫 + 30% 红虫） */
  blackBugRatio: 0.7,
  /** 该巢穴生成虫子的等级（1~6，0 表示随巢穴等级） */
  spawnBugLevel: 0,
  /** 该巢穴生成虫子的血量倍率 */
  spawnBugHpMult: 1.0,
  /** 该巢穴生成虫子的伤害倍率 */
  spawnBugDamageMult: 1.0,
  /** 该巢穴生成虫子的移速倍率 */
  spawnBugSpeedMult: 1.0,
  /** 默认体型/高度缩放倍率 */
  defaultScale: 1.0,
};

/** 10. 黑色撕咬虫配置（独立个体：低血高速冲刺咬击） */
export const BURROW_BLACK_BUG_CONFIG = {
  /** 每局荒野额外独立刷新数量区间 [最少, 最多] */
  spawnCountRange: [0, 0] as [number, number],
  /** 基础生命值 */
  hp: 38,
  /** 基础护甲耐久 */
  armorDurability: 0,
  /** 护甲等级区间 */
  armorLevelRange: [1, 1] as [number, number],
  /** 冲刺追击速度（px/s） */
  chaseSpeed: 165,
  /** 巡逻移动速度（px/s） */
  patrolSpeed: 72,
  /** 警戒发现距离（px） */
  aggroRangePx: 500,
  /** 撕咬距离（px） */
  attackRangePx: 42,
  /** 撕咬冷却（ms） */
  attackCooldownMs: 780,
  /** 撕咬伤害 */
  damage: 9,
  /** 穿甲等级 */
  penLevel: 1,
  /** 击退距离（px） */
  knockbackPx: 10,
  /** 默认体型/高度缩放倍率 */
  defaultScale: 0.95,
};

/** 11. 红色自爆虫配置（独立个体：被玩家打死不爆；主动引爆波及敌人 10% 伤害 + 3 米击退） */
export const BURROW_RED_BUG_CONFIG = {
  /** 每局荒野额外独立刷新数量区间 [最少, 最多] */
  spawnCountRange: [0, 0] as [number, number],
  /** 基础生命值 */
  hp: 46,
  /** 基础护甲耐久 */
  armorDurability: 0,
  /** 护甲等级区间 */
  armorLevelRange: [1, 1] as [number, number],
  /** 冲刺逼近速度（px/s） */
  chaseSpeed: 148,
  /** 巡逻移动速度（px/s） */
  patrolSpeed: 64,
  /** 警戒发现距离（px） */
  aggroRangePx: 500,
  /** 触发自爆预警的距离（px） */
  warningTriggerRangePx: 68,
  /** 预警倒计时（ms） */
  warningDurationMs: 760,
  /** 爆炸伤害半径（px） */
  blastRadiusPx: 120,
  /** 对玩家的爆炸伤害 */
  explosionDamage: 32,
  /** 爆炸穿甲等级 */
  explosionPenLevel: 3,
  /** 对周围其他敌人的伤害倍率（0.1 = 10%） */
  enemySplashDamageRatio: 0.1,
  /** 爆炸击退敌人距离（px，3 米 ≈ 96px） */
  enemyKnockbackPx: 96,
  /** 爆炸击退玩家距离（px） */
  playerKnockbackPx: 52,
  /** 默认体型/高度缩放倍率 */
  defaultScale: 1.0,
};

/** 12. 狙击手配置（超远红线瞄准预警 → 高伤穿甲狙击 → 拉栓冷却） */
export const SNIPER_ENEMY_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [1, 2] as [number, number],
  /** 基础生命值（× hpMult） */
  hp: 95,
  /** 基础护甲耐久（× armorDurabilityMult） */
  armorDurability: 60,
  /** 随机护甲等级区间 [最小, 最大] */
  armorLevelRange: [2, 3] as [number, number],
  /** 追击/拉距移动速度（px/s） */
  chaseSpeed: 88,
  /** 巡逻移动速度（px/s） */
  patrolSpeed: 50,
  /** 警戒发现距离（px） */
  aggroRangePx: 720,
  /** 理想交战最小距离（小于该距离缓慢后撤） */
  preferredMinRangePx: 320,
  /** 子弹最大射程（px） */
  attackRangePx: 760,
  /** 单发伤害（× damageMult） */
  bulletDamage: 32,
  /** 子弹穿甲等级 */
  bulletPenLevel: 4,
  /** 子弹飞行速度（px/s） */
  bulletSpeedPx: 880,
  /** 红线瞄准预警时长（ms） */
  aimWarningMs: 1100,
  /** 拉栓射击冷却（ms） */
  fireIntervalMs: 2600,
  /** 散布角度（度，非常精准） */
  spreadDeg: 1.5,
  /** 附带 1 条远程词条的概率 */
  affixChance: 0.4,
  /** 默认体型缩放倍率 */
  defaultScale: 0.88,
};

/** 13. 盾牌兵配置（正面举盾减伤 -75%，逼玩家绕侧/绕后；近战挥棍） */
export const SHIELD_ENEMY_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [1, 3] as [number, number],
  /** 基础生命值（× hpMult） */
  hp: 150,
  /** 基础护甲耐久（× armorDurabilityMult） */
  armorDurability: 110,
  /** 随机护甲等级区间 [最小, 最大] */
  armorLevelRange: [3, 4] as [number, number],
  /** 举盾推进速度（px/s） */
  chaseSpeed: 74,
  /** 巡逻移动速度（px/s） */
  patrolSpeed: 48,
  /** 警戒发现距离（px） */
  aggroRangePx: 440,
  /** 近战挥棍触发距离（px） */
  attackRangePx: 75,
  /** 近战伤害（× damageMult） */
  damage: 16,
  /** 等效穿甲等级 */
  penLevel: 3,
  /** 近战攻击冷却（ms） */
  attackCooldownMs: 1150,
  /** 命中玩家击退距离（px） */
  knockbackPx: 26,
  /** 正面举盾受到伤害的保留倍率（0.25 = 减免 75%） */
  frontalDamageMult: 0.25,
  /** 盾牌独立耐久上限（归零触发破盾） */
  shieldHp: 120,
  /** 破盾后硬直时间（ms） */
  breakStunMs: 1000,
  /** 破盾后持刀追击移速倍率 */
  brokenSpeedMult: 1.25,
  /** 附带 1 条近战词条的概率 */
  affixChance: 0.45,
  /** 默认体型缩放倍率 */
  defaultScale: 0.88,
};

/** 14. BOSS 装甲掠夺者首领配置（中远二连射 + 近战重劈横扫 + 半血狂暴） */
export const RAIDER_CHIEF_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [1, 1] as [number, number],
  /** 基础生命值（× hpMult） */
  hp: 480,
  /** 基础护甲耐久（× armorDurabilityMult） */
  armorDurability: 280,
  /** 随机护甲等级区间 [最小, 最大] */
  armorLevelRange: [5, 6] as [number, number],
  /** 追击移动速度（px/s） */
  chaseSpeed: 82,
  /** 巡逻移动速度（px/s） */
  patrolSpeed: 46,
  /** 警戒发现距离（px） */
  aggroRangePx: 540,
  /** 远程射程（px） */
  attackRangePx: 500,
  /** 近战重劈触发距离（px） */
  cleaveRangePx: 120,
  /** 远程单发伤害（二连发） */
  bulletDamage: 20,
  /** 子弹穿甲等级 */
  bulletPenLevel: 4,
  /** 子弹飞行速度（px/s） */
  bulletSpeedPx: 580,
  /** 远程二连发散布（度） */
  spreadDeg: 6,
  /** 远程射击冷却（ms） */
  shootCooldownMs: 1950,
  /** 近战重劈伤害 */
  cleaveDamage: 32,
  /** 重劈穿甲等级 */
  cleavePenLevel: 4,
  /** 重劈冷却（ms） */
  cleaveCooldownMs: 1750,
  /** 重劈击退距离（px） */
  cleaveKnockbackPx: 42,
  /** 半血狂暴触发血量比例 */
  enrageHpRatio: 0.5,
  /** 狂暴移速与攻速倍率 */
  enrageMult: 1.25,
  /** 固定附带词条数 */
  affixCount: 2,
  /** 默认体型缩放倍率 */
  defaultScale: 0.96,
};

/** 15. 丧尸（三阶段断肢进化：完整 → 断臂 → 断腿爬行） */
export const ZOMBIE_ENEMY_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [4, 7] as [number, number],
  /** 基础生命值（× hpMult） */
  hp: 165,
  /** 完整/断臂阶段追击移速（px/s） */
  chaseSpeed: 68,
  /** 断腿爬行阶段移速（px/s） */
  crawlerSpeed: 42,
  /** 巡逻移速（px/s） */
  patrolSpeed: 34,
  /** 警戒发现距离（px） */
  aggroRangePx: 430,
  /** 近战抓咬触发距离（px） */
  attackRangePx: 58,
  /** 完整阶段近战伤害（× damageMult） */
  damage: 14,
  /** 爬行阶段撕咬伤害（× damageMult） */
  crawlerDamage: 18,
  /** 等效穿甲等级 */
  penLevel: 2,
  /** 近战攻击冷却（ms） */
  attackCooldownMs: 1100,
  /** 命中玩家击退距离（px） */
  knockbackPx: 20,
  /** 断臂阶段触发血量比例（≤ 65% 触发断臂动画 + 断臂飞溅） */
  oneArmHpRatio: 0.65,
  /** 断腿爬行阶段触发血量比例（≤ 30% 触发断腿倒地动画 + 断腿飞溅） */
  crawlerHpRatio: 0.30,
  /** 默认体型缩放倍率 */
  defaultScale: 0.86,
};

/** 16. 纵火狂 / 燃烧弹投弹手（中距抛投燃烧瓶 + 落点预警圈 + 持续火焰区域） */
export const PYRO_ENEMY_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [2, 3] as [number, number],
  /** 基础生命值（× hpMult） */
  hp: 175,
  /** 基础护甲耐久（× armorDurabilityMult） */
  armorDurability: 95,
  /** 随机护甲等级区间 [最小, 最大] */
  armorLevelRange: [2, 3] as [number, number],
  /** 追击/保持距离移动速度（px/s） */
  chaseSpeed: 76,
  /** 巡逻移速（px/s） */
  patrolSpeed: 42,
  /** 警戒发现距离（px） */
  aggroRangePx: 500,
  /** 最佳投掷最小距离（小于该值稍微后撤） */
  preferredMinRangePx: 170,
  /** 最大投掷射程（px） */
  attackRangePx: 430,
  /** 燃烧瓶爆炸直击伤害 */
  impactDamage: 14,
  /** 燃烧瓶落地持续火焰单次伤害 */
  burnDamagePerTick: 6,
  /** 燃烧区跳伤间隔（ms） */
  burnTickMs: 500,
  /** 燃烧区持续时长（ms） */
  fireDurationMs: 4500,
  /** 燃烧区半径（px） */
  fireRadiusPx: 64,
  /** 等效穿甲等级 */
  penLevel: 2,
  /** 投掷冷却（ms） */
  throwCooldownMs: 3600,
  /** 瓶子飞行时间（ms） */
  flightMs: 650,
  /** 附带 1 条词条的概率 */
  affixChance: 0.35,
  /** 背部燃料罐独立耐久（绕后打爆直接引燃） */
  fuelTankHp: 60,
  /** 低血量触发概率引燃阈值（≤ 35%） */
  fuelPanicHpRatio: 0.35,
  /** 低血量每次受击触发引燃概率 */
  fuelPanicChance: 0.35,
  /** 起火乱窜持续时间（ms） */
  panicDurationMs: 2600,
  /** 起火乱窜移速倍率 */
  panicSpeedMult: 1.45,
  /** 乱窜时身后点燃地面间隔（ms） */
  trailFireIntervalMs: 320,
  /** 燃料罐殉爆伤害 */
  fuelExplosionDamage: 48,
  /** 燃料罐殉爆半径（px） */
  fuelExplosionRadiusPx: 120,
  /** 默认体型缩放倍率 */
  defaultScale: 0.88,
};

/** 17. 织网蛛（中距喷吐蛛网团 + 地面减速蛛网区域） */
export const WEB_SPIDER_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [2, 4] as [number, number],
  /** 基础生命值（× hpMult） */
  hp: 110,
  /** 爬行移速（px/s） */
  chaseSpeed: 88,
  /** 巡逻移速（px/s） */
  patrolSpeed: 48,
  /** 警戒发现距离（px） */
  aggroRangePx: 460,
  /** 保持距离最小阈值（px） */
  preferredMinRangePx: 150,
  /** 吐网最大射程（px） */
  attackRangePx: 380,
  /** 蛛网团直击伤害 */
  damage: 10,
  /** 等效穿甲等级 */
  penLevel: 1,
  /** 吐网冷却（ms） */
  spitCooldownMs: 3200,
  /** 蛛网飞行时间（ms） */
  flightMs: 520,
  /** 地面蛛网持续时长（ms） */
  webDurationMs: 4500,
  /** 地面蛛网半径（px） */
  webRadiusPx: 54,
  /** 默认体型缩放倍率 */
  defaultScale: 0.92,
};

/** 18. 跳蛛精英（潜行接近 + 弹射飞扑重击） */
export const JUMP_SPIDER_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [2, 3] as [number, number],
  /** 基础生命值（× hpMult） */
  hp: 155,
  /** 潜行追击移速（px/s） */
  chaseSpeed: 112,
  /** 巡逻移速（px/s） */
  patrolSpeed: 54,
  /** 警戒发现距离（px） */
  aggroRangePx: 480,
  /** 飞扑最小距离（px） */
  leapMinRangePx: 110,
  /** 飞扑最大距离（px） */
  leapMaxRangePx: 270,
  /** 飞扑落地伤害 */
  leapDamage: 24,
  /** 近身咬击距离（px） */
  attackRangePx: 54,
  /** 近身咬击伤害 */
  biteDamage: 14,
  /** 等效穿甲等级 */
  penLevel: 2,
  /** 飞扑冷却（ms） */
  leapCooldownMs: 2800,
  /** 飞扑滞空时间（ms） */
  leapFlightMs: 340,
  /** 落地击退距离（px） */
  knockbackPx: 28,
  /** 默认体型缩放倍率 */
  defaultScale: 0.96,
};

/** 19. 腐尸行者 [LPC] Zombie（四方向 + 随机初始战损变种 + 随血量动态叠加战损） */
export const LPC_ZOMBIE_CONFIG = {
  /** 每局随机地图刷新数量区间 [最少, 最多] */
  spawnCountRange: [3, 5] as [number, number],
  /** 基础生命值（× hpMult） */
  hp: 135,
  /** 基础护甲耐久（腐尸无甲） */
  armorDurability: 0,
  /** 护甲等级区间 [最小, 最大] */
  armorLevelRange: [1, 2] as [number, number],
  /** 追击移速（px/s） */
  chaseSpeed: 74,
  /** 巡逻移速（px/s） */
  patrolSpeed: 38,
  /** 警戒发现距离（px） */
  aggroRangePx: 440,
  /** 近战抓击触发距离（px） */
  attackRangePx: 54,
  /** 近战伤害（× damageMult） */
  damage: 13,
  /** 等效穿甲等级 */
  penLevel: 2,
  /** 近战攻击冷却（ms） */
  attackCooldownMs: 1050,
  /** 命中玩家击退距离（px） */
  knockbackPx: 18,
  /** 随血量叠加战损阈值（HP <= stage1HpRatio 叠加血臂/血口） */
  stage1HpRatio: 0.66,
  /** 随血量叠加战损阈值（HP <= stage2HpRatio 叠加露肋骨/露脑/流血眼） */
  stage2HpRatio: 0.33,
  /** 默认体型缩放倍率 */
  defaultScale: 1.0,
};

/** 20. 敌人词条刷新概率配置 */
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
