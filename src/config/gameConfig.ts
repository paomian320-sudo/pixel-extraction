import type {
  ContainerKind,
  EquipmentLoadout,
  ItemRarity,
  WeaponBallisticsDef,
} from '@/data/types';
import {
  ENEMY_TIER_MULTIPLIERS,
  MILITIA_ENEMY_CONFIG,
  RANGED_ENEMY_CONFIG,
} from './enemyConfig';

/**
 * ============================================================================
 * ZERO SECTOR // 像素撤离行动 — 游戏数值与平衡性总配置文件
 * ----------------------------------------------------------------------------
 * 你可以在这里集中修改仓库大小、初始资金、各等级搜刮转圈时间、容器爆率、
 * 战斗穿甲系数、撤离倒计时等所有核心参数；修改后保存文件即可热更新生效。
 *
 * 物品名称、占格大小、单价 (baseValue)、武器伤害、护甲耐久等请直接修改：
 *   src/data/items.ts
 * ============================================================================
 */

/** 1. 初始经济、仓库与口袋容量配置 */
export const ECONOMY_AND_STORAGE_CONFIG = {
  /** 新存档初始金币余额 */
  initialRoubles: 35000,
  /** 特勤格子仓库列数（默认 15 列） */
  stashCols: 10,
  /** 特勤格子仓库行数（默认 8 行，紧凑一屏） */
  stashRows: 8,
  /** 随身口袋列数（默认 5 列） */
  pocketCols: 5,
  /** 随身口袋行数（默认 1 行） */
  pocketRows: 1,
  /** 安全箱初始等级（1=1×2, 2=2×2, 3=2×3, 4=3×3，可在配置中心下拉修改） */
  initialSafeBoxLevel: 1 as 1 | 2 | 3 | 4,
  /** 兼容兜底的安全箱列数/行数 */
  safeCols: 2,
  safeRows: 1,
  /** 战局初始随身备弹数（当口袋/背包无实体弹药时的兜底） */
  initialReserveAmmo: 0,
  /** 新存档初始穿戴装备 */
  initialLoadout: {
    head: null,
    body: null,
    weapon: 'weapon_pistol',
    backpack: 'bag_tactical',
  } as EquipmentLoadout,
};

/** 2. 物品稀有度（1-6级）与《三角洲行动》式转圈鉴定时间配置 */
export const RARITY_CONFIG: Record<
  ItemRarity,
  {
    /** 等级序号 1~6 */
    tier: number;
    /** 中文等级名称 */
    label: string;
    /** 界面边框颜色 */
    color: string;
    /** 容器内搜刮转圈圈耗时（毫秒，等级越高转圈越久） */
    revealMs: number;
  }
> = {
  common: {
    tier: 1,
    label: '1级 (白色)',
    color: '#d8dee6',
    revealMs: 400, // 0.35秒
  },
  uncommon: {
    tier: 2,
    label: '2级 (绿色)',
    color: '#2ecc71',
    revealMs: 500, // 0.55秒
  },
  rare: {
    tier: 3,
    label: '3级 (蓝色)',
    color: '#3498db',
    revealMs: 750, // 0.85秒
  },
  epic: {
    tier: 4,
    label: '4级 (紫色)',
    color: '#b469ff',
    revealMs: 1000, // 1.25秒
  },
  legendary: {
    tier: 5,
    label: '5级 (金色)',
    color: '#f3c64f',
    revealMs: 1500, // 1.90秒（出大金）
  },
  mythic: {
    tier: 6,
    label: '6级 (红色)',
    color: '#ff4d4f',
    revealMs: 2500, // 2.80秒（出大红）
  },
};

/** 3. 地图可搜刮容器：掉落数量与 1-6 级爆率权重表 */
export const CONTAINER_LOOT_CONFIG: Record<
  ContainerKind,
  {
    /** 容器类型显示名 */
    label: string;
    /** 每次生成物品数量区间 [最少, 最多] */
    countRange: [number, number];
    /** 各等级爆率权重（同容器内总和建议为 100，便于直观按百分比理解） */
    weights: Record<ItemRarity, number>;
  }
> = {
  trash_bag: {
    label: '垃圾袋',
    countRange: [1, 4],
    weights: {
      common: 40.0, // 1级 58%
      uncommon: 30.0, // 2级 28%
      rare: 20.0, // 3级 10%
      epic: 5.0, // 4级 3.2%
      legendary: 0.5, // 5级 0.7%
      mythic: 0.01, // 6级 0.1%（垃圾袋奇迹出红）
    },
  },
  parcel_box: {
    label: '快递箱',
    countRange: [2, 3],
    weights: {
      common: 35.0,
      uncommon: 35.0,
      rare: 20.0,
      epic: 10.0,
      legendary: 0.7,
      mythic: 0.05,
    },
  },
  locker_cabinet: {
    label: '办公/铁皮柜子',
    countRange: [2, 4],
    weights: {
      common: 20.0,
      uncommon: 32.0,
      rare: 40.0,
      epic: 15.0,
      legendary: 2.0,
      mythic: 0.08,
    },
  },
  military_crate: {
    label: '军用补给箱',
    countRange: [2, 4],
    weights: {
      common: 10.0,
      uncommon: 25.0,
      rare: 32.0,
      epic: 42.0,
      legendary: 10.0,
      mythic: 0.5,
    },
  },
  high_tier_safe: {
    label: '高级储物箱/保险箱',
    countRange: [1, 6],
    weights: {
      common: 0.0,
      uncommon: 10.0,
      rare: 25.0,
      epic: 44.0,
      legendary: 20.0,
      mythic: 2, // 8% 高概率出大红
    },
  },
};

/** 4. 战局、移动、穿甲战斗与撤离参数配置 */
export const RAID_COMBAT_CONFIG = {
  /** 地图尺寸（像素） */
  worldWidth: 6400,
  worldHeight: 4400,
  /** 撤离点倒计时（毫秒） */
  extractDurationMs: 5000,
  /** 玩家基础最大生命值 */
  playerMaxHp: 100,
  /** 护甲维修每次损耗的最大耐久比例（0 = 维修不掉耐久上限，0.1 = 每次维修上限 -10%） */
  repairMaxDecayRate: 0,
  /** 玩家基础最大耐力值 */
  playerMaxStamina: 100,
  /** 普通行走速度（像素/秒） */
  walkSpeed: 175,
  /** 按住 Shift 冲刺速度（像素/秒） */
  sprintSpeed: 265,
  /** 战术匕首（未装备枪械时）近战参数 */
  knifeMelee: {
    cooldownMs: 380,
    rangePx: 76,
    damage: 35,
  },
  /** 穿甲伤害系数（当子弹等级 >= 目标护甲等级时） */
  penetratedDamageRatio: {
    playerToEnemyHp: 0.85,
    playerToEnemyArmorWear: 0.35,
    enemyToPlayerHp: 0.8,
    enemyToPlayerArmorWear: 0.35,
  },
  /** 未击穿防弹衣时的钝伤与削甲系数（当子弹等级 < 目标护甲等级时） */
  blockedDamageRatio: {
    playerToEnemyHp: 0.3,
    playerToEnemyArmorWear: 0.65,
    enemyToPlayerHp: 0.25,
    enemyToPlayerArmorWear: 0.7,
  },
  /**
   * 敌人等级属性倍率表（按敌人护甲/威胁等级 1~6 级生效）
   * ----------------------------------------------------------------------------
   * 最终血量     = 基础 hp × hpMult
   * 最终伤害     = 基础伤害 × damageMult
   * 最终移动速度 = 基础速度 × speedMult
   * 最终攻击间隔 = 基础间隔 × attackIntervalMult（越小攻击越快）
   */
  /** 敌人属性成长倍率、持枪/民兵/走私客兵种参数（统一由 src/config/enemyConfig.ts 驱动） */
  enemyTierMultipliers: ENEMY_TIER_MULTIPLIERS,
  enemy: RANGED_ENEMY_CONFIG,
  militia: MILITIA_ENEMY_CONFIG,

  /** 敌人发现惊叹号与战斗垃圾话气泡配置（可自由增删台词与调整概率） */
  enemyBarks: {
    /** 首次发现玩家时弹出对话气泡的概率（0~1） */
    spottedBubbleChance: 0.65,
    /** 战斗交火/挥击时触发垃圾话气泡的概率（0~1） */
    combatBubbleChance: 0.28,
    /** 同一名敌人两次发言的最小冷却时间（毫秒） */
    bubbleCooldownMs: 5500,
    /** 对话气泡停留时长（毫秒） */
    bubbleDurationMs: 2100,
    /** 发现玩家时的台词 */
    spottedLines: [
      '喂！好像有敌人！',
      '嘿！那边有只肥羊！',
      '发现目标！别让他跑了！',
      '有贼！',
    ],
    /** AK 拾荒者 / 精英 / BOSS 交火垃圾话 */
    rangedTrashTalk: [
      '来！咱俩练练！',
      '臭要饭的！胆子不小啊！',
      '遇到我算你倒霉！',
      '子弹管够，有本事露头啊！',
      '借你给我泄泄火！',
      '跑的快，有种别走！',
    ],
    /** 近战民兵（钢管 / 狼牙棒）追击挥击垃圾话 */
    militiaTrashTalk: [
      '尝尝老子的大铁管！',
      '别跑啊！让我敲两下！',
      '站着别动，保证不疼！',
      '哈哈哈哈，又能砸人了！！',
      '有种别用枪！',
      '跑得挺快，有种别走！',
    ],
  },
  /** 精英怪「大壮」参数（直线狂暴冲锋 60 米，可撞碎木墙木门，撞到玩家停下） */
  dazhuang: {
    spawnCountRange: [1, 2] as [number, number],
    hp: 260,
    armorLevelRange: [1, 2] as [number, number],
    walkSpeed: 88,
    patrolSpeed: 55,
    aggroRangePx: 540,
    chargeMinRangePx: 140,
    chargeMaxRangePx: 520,
    chargeDistanceM: 60,
    chargeSpeed: 330,
    chargeWindupMs: 380,
    chargeCooldownMs: 5500,
    chargeDamage: 26,
    chargePenLevel: 3,
    chargeKnockbackPx: 36,
    chargeStunMs: 1100,
    /** 默认体型/高度缩放倍率 */
    defaultScale: 1.06,
    punchRangePx: 76,
    punchCooldownMs: 1050,
    punchHitDelayMs: 190,
    punchDamage: 22,
    punchPenLevel: 2,
    punchKnockbackPx: 22,
  },
  /** 米到像素的换算比例（1米 = 36像素） */
  pxPerMeter: 36,
  /** 弹速换算系数（m/s * 14 = px/s） */
  bulletSpeedScale: 14,
};

export function shotsPerSecondToIntervalMs(sps: number): number {
  return Math.round(1000 / Math.max(0.1, sps));
}

/**
 * 5. 10把枪械弹道与属性总表（可在此直接微调所有武器数值）
 * ----------------------------------------------------------------------------
 * 字段说明：
 *   - fireMode         : 开火模式 ('semi' 半自动单发 | 'auto' 全自动连发)
 *   - fireIntervalMs   : 射击间隔（毫秒），shotsPerSecondToIntervalMs(N) 表示每秒 N 发
 *   - magSize          : 弹匣容量（0 表示无需装弹）
 *   - reloadTimeMs     : 换弹耗时（毫秒）
 *   - damage           : 单发基础伤害（再按子弹穿甲等级加成）
 *   - pelletCount      : 霰弹单次射出的弹丸数量（仅霰弹枪使用）
 *   - pelletDamage     : 霰弹单颗弹丸基础伤害
 *   - falloffStartM    : 伤害开始衰减的距离（米）
 *   - falloffMultiplier: 超过衰减距离后的伤害保留倍率（如 0.75 = 保留 75% 伤害）
 *   - maxRangeM        : 最大有效射程（米，超出后子弹销毁）
 *   - bulletSpeedMps   : 子弹飞行初速（米/秒，游戏内乘以 bulletSpeedScale 换算像素速度）
 *   - hipSpread        : 腰射散布（弧度，数值越大子弹越散）
 *   - aimSpread        : 右键精准瞄准散布（弧度）
 *   - moveSpeedPenalty : 持枪移动速度惩罚比例（如 0.1 = 移速降低 10%）
 *   - enemyKnockbackM  : 击中敌人时的击退距离（米）
 *   - infiniteAmmo     : 是否无限备弹（无需消耗背包弹药）
 *   - piercing         : 是否可穿透多个敌人（狙击枪专属）
 *   - tracer           : 是否开启即时射线白线曳光效果（狙击枪专属）
 */
export const WEAPON_BALLISTICS: Record<string, WeaponBallisticsDef> = {
  /** 1. 弹弓（新手/无限弹药兜底武器） */
  slingshot: {
    fireMode: 'semi', // 半自动单发
    fireIntervalMs: shotsPerSecondToIntervalMs(1), // 射速：1发/秒
    magSize: 0, // 无需弹匣
    reloadTimeMs: 0, // 无需换弹
    damage: 8, // 基础伤害
    falloffStartM: 6, // 4米开始衰减
    falloffMultiplier: 0.6, // 衰减后保留60%伤害
    maxRangeM: 12, // 最大射程8米
    bulletSpeedMps: 45, // 弹速45m/s
    hipSpread: 0.5, // 腰射散布（弧度）
    aimSpread: 0.25, // 瞄准散布（弧度）
    moveSpeedPenalty: 0.02, // 持枪移速惩罚2%
    enemyKnockbackM: 0.1, // 击退0.1米
    infiniteAmmo: true, // 无限弹药
  },
  /** 2. M9 战术手枪 */
  pistol: {
    fireMode: 'semi', // 半自动单发
    fireIntervalMs: shotsPerSecondToIntervalMs(2), // 射速：2发/秒
    magSize: 7, // 弹匣容量7发
    reloadTimeMs: 1000, // 换弹1.0秒
    damage: 25, // 基础伤害
    falloffStartM: 8, // 5米开始衰减
    falloffMultiplier: 0.7, // 衰减后保留70%伤害
    maxRangeM: 16, // 最大射程10米
    bulletSpeedMps: 50, // 弹速50m/s
    hipSpread: 0.3, // 腰射散布
    aimSpread: 0.1, // 瞄准散布
    moveSpeedPenalty: 0.05, // 持枪移速惩罚5%
    enemyKnockbackM: 0.3, // 击退0.3米
  },
  /** 3. 野牛/犀牛冲锋手枪（高射速大弹鼓） */
  rhino: {
    fireMode: 'auto', // 全自动连发
    fireIntervalMs: shotsPerSecondToIntervalMs(15), // 射速：15发/秒
    magSize: 64, // 弹匣容量64发
    reloadTimeMs: 2200, // 换弹2.2秒
    damage: 12, // 基础伤害
    falloffStartM: 6, // 4米开始衰减
    falloffMultiplier: 0.6, // 衰减后保留60%伤害
    maxRangeM: 12, // 最大射程8米
    bulletSpeedMps: 50, // 弹速50m/s
    hipSpread: 0.65, // 腰射散布
    aimSpread: 0.25, // 瞄准散布
    moveSpeedPenalty: 0.05, // 持枪移速惩罚5%
    enemyKnockbackM: 0.05, // 击退0.05米
  },
  /** 4. MP5 冲锋枪 */
  smg: {
    fireMode: 'auto', // 全自动连发
    fireIntervalMs: shotsPerSecondToIntervalMs(10), // 射速：10发/秒
    magSize: 30, // 弹匣容量30发
    reloadTimeMs: 1500, // 换弹1.5秒
    damage: 25, // 基础伤害
    falloffStartM: 8, // 5米开始衰减
    falloffMultiplier: 0.75, // 衰减后保留75%伤害
    maxRangeM: 16, // 最大射程9米
    bulletSpeedMps: 50, // 弹速50m/s
    hipSpread: 0.4, // 腰射散布
    aimSpread: 0.2, // 瞄准散布
    moveSpeedPenalty: 0.05, // 持枪移速惩罚5%
    enemyKnockbackM: 0.2, // 击退0.2米
  },
  /** 5. AK-74 突击步枪 */
  rifle: {
    fireMode: 'auto', // 全自动连发
    fireIntervalMs: shotsPerSecondToIntervalMs(5), // 射速：5发/秒
    magSize: 30, // 弹匣容量30发
    reloadTimeMs: 1750, // 换弹1.75秒
    damage: 35, // 基础伤害
    falloffStartM: 14, // 8米开始衰减
    falloffMultiplier: 0.8, // 衰减后保留80%伤害
    maxRangeM: 22, // 最大射程15米
    bulletSpeedMps: 70, // 弹速70m/s
    hipSpread: 0.4, // 腰射散布
    aimSpread: 0.1, // 瞄准散布
    moveSpeedPenalty: 0.1, // 持枪移速惩罚10%
    enemyKnockbackM: 0.4, // 击退0.4米
  },
  /** 6. M4A1 卡宾枪 */
  m4a1: {
    fireMode: 'auto', // 全自动连发
    fireIntervalMs: shotsPerSecondToIntervalMs(7), // 射速：7发/秒
    magSize: 30, // 弹匣容量30发
    reloadTimeMs: 1750, // 换弹1.75秒
    damage: 32, // 基础伤害
    falloffStartM: 11, // 7米开始衰减
    falloffMultiplier: 0.75, // 衰减后保留75%伤害
    maxRangeM: 22, // 最大射程15米
    bulletSpeedMps: 80, // 弹速80m/s
    hipSpread: 0.2, // 腰射散布
    aimSpread: 0.1, // 瞄准散布
    moveSpeedPenalty: 0.1, // 持枪移速惩罚10%
    enemyKnockbackM: 0.3, // 击退0.3米
  },
  /** 7. RPK 轻机枪（高射速大弹鼓火力压制） */
  rpk: {
    fireMode: 'auto', // 全自动连发
    fireIntervalMs: shotsPerSecondToIntervalMs(15), // 射速：15发/秒
    magSize: 50, // 弹匣容量50发
    reloadTimeMs: 2750, // 换弹2.75秒
    damage: 33, // 基础伤害
    falloffStartM: 15, // 10米开始衰减
    falloffMultiplier: 0.75, // 衰减后保留75%伤害
    maxRangeM: 24, // 最大射程20米
    bulletSpeedMps: 50, // 弹速50m/s
    hipSpread: 0.6, // 腰射散布
    aimSpread: 0.3, // 瞄准散布
    moveSpeedPenalty: 0.2, // 持枪移速惩罚20%（重武器）
    enemyKnockbackM: 0.4, // 击退0.4米
  },
  /** 8. M870 霰弹枪（近战多弹丸散射） */
  shotgun: {
    fireMode: 'semi', // 半自动单发
    fireIntervalMs: shotsPerSecondToIntervalMs(3), // 射速：3发/秒
    magSize: 8, // 弹匣容量8发
    reloadTimeMs: 1750, // 换弹1.75秒
    damage: 8, // 基础参考伤害
    pelletCount: 5, // 每次射出5颗弹丸
    pelletDamage: 8, // 单颗弹丸伤害8（总计40）
    falloffStartM: 13, // 4米开始衰减
    falloffMultiplier: 0.75, // 衰减后保留75%伤害
    maxRangeM: 15, // 最大射程10米
    bulletSpeedMps: 50, // 弹速50m/s
    hipSpread: 0.5, // 腰射散布（大散射）
    aimSpread: 0.4, // 瞄准散布
    moveSpeedPenalty: 0.1, // 持枪移速惩罚10%
    enemyKnockbackM: 0.8, // 击退0.8米（强力击退）
  },
  /** 9. SKS 精确射手步枪（半自动中远距离） */
  dmr: {
    fireMode: 'semi', // 半自动单发
    fireIntervalMs: shotsPerSecondToIntervalMs(2), // 射速：2发/秒
    magSize: 10, // 弹匣容量10发
    reloadTimeMs: 1500, // 换弹1.5秒
    damage: 75, // 基础伤害
    falloffStartM: 40, // 10米开始衰减
    falloffMultiplier: 0.8, // 衰减后保留80%伤害
    maxRangeM: 50, // 最大射程50米
    bulletSpeedMps: 80, // 弹速80m/s
    hipSpread: 0.6, // 腰射散布
    aimSpread: 0.03, // 瞄准散布（极高精准度）
    moveSpeedPenalty: 0.1, // 持枪移速惩罚10%
    enemyKnockbackM: 5, // 击退5米
  },
  /** 10. M24 栓动狙击步枪（超远距穿透曳光射线） */
  sniper: {
    fireMode: 'semi', // 半自动单发
    fireIntervalMs: shotsPerSecondToIntervalMs(2), // 射速：2发/秒
    magSize: 7, // 弹匣容量7发
    reloadTimeMs: 2000, // 换弹2.0秒
    damage: 100, // 基础伤害
    falloffStartM: 80, // 15米开始衰减
    falloffMultiplier: 0.8, // 衰减后保留80%伤害
    maxRangeM: 80, // 最大射程70米
    bulletSpeedMps: 80, // 弹速80m/s
    hipSpread: 0.6, // 腰射散布
    aimSpread: 0.03, // 瞄准散布（极高精准度）
    moveSpeedPenalty: 0.1, // 持枪移速惩罚10%
    enemyKnockbackM: 5, // 击退5米
    piercing: true, // 可穿透多个敌人
    tracer: true, // 开启即时射线白线曳光效果
  },
  /** 11. Glock 17（入门高射速手枪） */
  glock: {
    fireMode: 'semi',
    fireIntervalMs: shotsPerSecondToIntervalMs(7.5),
    magSize: 17,
    reloadTimeMs: 1350,
    damage: 19,
    falloffStartM: 12,
    falloffMultiplier: 0.65,
    maxRangeM: 22,
    bulletSpeedMps: 42,
    hipSpread: 0.14,
    aimSpread: 0.05,
    moveSpeedPenalty: 0,
    enemyKnockbackM: 0.4,
  },
  /** 12. 沙漠之鹰（重型大威力手枪） */
  deagle: {
    fireMode: 'semi',
    fireIntervalMs: shotsPerSecondToIntervalMs(2.8),
    magSize: 7,
    reloadTimeMs: 1750,
    damage: 58,
    falloffStartM: 18,
    falloffMultiplier: 0.72,
    maxRangeM: 32,
    bulletSpeedMps: 56,
    hipSpread: 0.2,
    aimSpread: 0.04,
    moveSpeedPenalty: 0.02,
    enemyKnockbackM: 2.2,
    tracer: true,
  },
  /** 13. 左轮手枪（高伤害精准副武器） */
  revolver: {
    fireMode: 'semi',
    fireIntervalMs: shotsPerSecondToIntervalMs(2.4),
    magSize: 6,
    reloadTimeMs: 2100,
    damage: 48,
    falloffStartM: 16,
    falloffMultiplier: 0.7,
    maxRangeM: 30,
    bulletSpeedMps: 52,
    hipSpread: 0.16,
    aimSpread: 0.04,
    moveSpeedPenalty: 0.01,
    enemyKnockbackM: 1.8,
  },
  /** 14. TDI Vector（超高射速近战激光冲锋枪） */
  vector: {
    fireMode: 'auto',
    fireIntervalMs: shotsPerSecondToIntervalMs(16),
    magSize: 25,
    reloadTimeMs: 1500,
    damage: 16,
    falloffStartM: 10,
    falloffMultiplier: 0.6,
    maxRangeM: 20,
    bulletSpeedMps: 44,
    hipSpread: 0.16,
    aimSpread: 0.06,
    moveSpeedPenalty: 0.03,
    enemyKnockbackM: 0.5,
  },
  /** 15. SPAS-12（重型战术霰弹枪） */
  spas12: {
    fireMode: 'semi',
    fireIntervalMs: shotsPerSecondToIntervalMs(1.6),
    magSize: 8,
    reloadTimeMs: 2400,
    damage: 64,
    pelletCount: 6,
    pelletDamage: 12,
    falloffStartM: 9,
    falloffMultiplier: 0.45,
    maxRangeM: 16,
    bulletSpeedMps: 46,
    hipSpread: 0.24,
    aimSpread: 0.12,
    moveSpeedPenalty: 0.06,
    enemyKnockbackM: 3.6,
  },
  /** 16. M79（单发重型榴弹/重弹发射器） */
  m79: {
    fireMode: 'semi',
    fireIntervalMs: shotsPerSecondToIntervalMs(0.75),
    magSize: 1,
    reloadTimeMs: 2200,
    damage: 135,
    falloffStartM: 28,
    falloffMultiplier: 0.85,
    maxRangeM: 36,
    bulletSpeedMps: 38,
    hipSpread: 0.12,
    aimSpread: 0.05,
    moveSpeedPenalty: 0.08,
    enemyKnockbackM: 6.5,
    piercing: true,
    tracer: true,
  },
};

/** 8. 武器随机词条（无主之地风格）掉落与洗练配置 */
export const WEAPON_AFFIX_CONFIG = {
  /** 商店购买武器是否保持无词条白板（true = 白板，战局掉落带词条；false = 商店也有概率出词条） */
  shopWeaponsClean: true,
  /** 在仓库/装备栏重随一次武器词条的卢布费用 */
  rerollCostRoubles: 1800,
  /** 战局容器/敌人掉落武器生成词条数量范围 */
  lootAffixCountRange: [1, 4] as [number, number],
  /** 战局掉落武器附加专属机制词条（M1~M10）的概率 */
  lootMechanismChance: 0.22,
  /** 战局掉落武器附加红色负面词条的概率（高词条数量时略高） */
  lootNegativeChance: 0.28,
  /** 各品阶正面词条随机权重 */
  tierWeights: {
    white: 34,
    green: 28,
    blue: 18,
    purple: 11,
    gold: 6,
    orange: 3,
  },
};
