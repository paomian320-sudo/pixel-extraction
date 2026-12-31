/**
 * Crowware Dark Fantasy Bestiary Vol. 1（10 种敌人 + 2 个 Boss）
 * 统一规格：80×64 像素格，8 列 × 5 行（Idle / Move / Attack / Hurt / Death），脚底锚点 (32, 54)，默认朝右。
 * 源目录：E:\shucaibao\Crowware-Dark-Fantasy-Bestiary-Vol1
 * 协议：免费可商用，无需署名（可选署名 Crowware）。
 */

export type BestiaryEnemyId =
  | 'bestiary_skeleton_warrior'
  | 'bestiary_skeleton_archer'
  | 'bestiary_swamp_slime'
  | 'bestiary_giant_spider'
  | 'bestiary_ice_wraith'
  | 'bestiary_forest_wolf'
  | 'bestiary_corrupted_stag'
  | 'bestiary_bandit'
  | 'bestiary_goblin_spearman'
  | 'bestiary_bog_zombie'
  | 'bestiary_barrow_knight'
  | 'bestiary_rotting_king';

export type BestiaryRole = 'normal' | 'ranged' | 'elite' | 'boss';

export interface BestiaryEnemyDef {
  id: BestiaryEnemyId;
  /** 英文原名（对应 PNG 文件名） */
  fileName: string;
  /** 纹理 key */
  textureKey: string;
  /** 中文显示名 */
  label: string;
  /** 角色定位 */
  role: BestiaryRole;
  /** 攻击名称 */
  attackName: string;
  /** 攻击方式说明 */
  attackDesc: string;
  /** 特殊个性说明 */
  traitDesc: string;
  /** 攻击判定帧（0-based，相对 Attack 行 0..7） */
  activeFrames: number[];
  /** 基础生命值 */
  hp: number;
  /** 单次伤害 */
  damage: number;
  /** 等效穿甲等级 */
  penLevel: number;
  /** 追击速度（px/s） */
  chaseSpeed: number;
  /** 巡逻速度（px/s） */
  patrolSpeed: number;
  /** 警戒距离（px） */
  aggroRangePx: number;
  /** 攻击触发距离（px） */
  attackRangePx: number;
  /** 攻击冷却（ms） */
  attackCooldownMs: number;
  /** 击退力度（px） */
  knockbackPx: number;
  /** 显示缩放倍率 */
  defaultScale: number;
  /** 地图编辑器代表色 */
  color: string;
  /** 是否远程攻击 */
  isRanged?: boolean;
  /** 远程弹道颜色（hex） */
  projectileColor?: number;
  /** 远程弹道速度（px/s） */
  projectileSpeed?: number;
  /** 正面子弹完全格挡几率（0~1），骷髅战士为 0.1（10%） */
  frontalBlockChance?: number;
  /** 残血逃跑阈值（0~1），荒野土匪为 0.25 */
  fleeHpRatio?: number;
  /** 死亡后留下减速毒池 */
  deathAcidPool?: boolean;
  /** 命中施加减速（ratio: 0~1, durationMs） */
  slowOnHit?: { ratio: number; durationMs: number };
  /** 冲锋型精英（如腐蚀之鹿） */
  isCharger?: boolean;
  /** 二阶段 Boss（如腐朽之王） */
  isTwoPhaseBoss?: boolean;
  /** 默认护甲等级（0 表示无甲） */
  armorLevel?: number;
  /** 默认护甲耐久 */
  armorDurability?: number;
}

export const BESTIARY_FRAME_W = 80;
export const BESTIARY_FRAME_H = 64;
export const BESTIARY_PIVOT_X = 32;
export const BESTIARY_PIVOT_Y = 54;
export const BESTIARY_ORIGIN_X = BESTIARY_PIVOT_X / BESTIARY_FRAME_W; // 0.4
export const BESTIARY_ORIGIN_Y = BESTIARY_PIVOT_Y / BESTIARY_FRAME_H; // 0.84375

export const BESTIARY_ENEMIES: BestiaryEnemyDef[] = [
  {
    id: 'bestiary_skeleton_warrior',
    fileName: 'Skeleton Warrior.png',
    textureKey: 'bestiary_skeleton_warrior',
    label: '骷髅战士',
    role: 'normal',
    attackName: '曜钢斜劈',
    attackDesc: '蓄力后挥出金色弧形剑气（判定帧 4–5）',
    traitDesc: '正面受枪击时有 10% 几率完全格挡，让一发子弹无效',
    activeFrames: [4, 5],
    hp: 95,
    damage: 18,
    penLevel: 2,
    chaseSpeed: 96,
    patrolSpeed: 48,
    aggroRangePx: 420,
    attackRangePx: 62,
    attackCooldownMs: 1600,
    knockbackPx: 20,
    defaultScale: 1.0,
    color: '#cbd5e1',
    frontalBlockChance: 0.1,
  },
  {
    id: 'bestiary_skeleton_archer',
    fileName: 'Skeleton Archer.png',
    textureKey: 'bestiary_skeleton_archer',
    label: '骷髅弓箭手',
    role: 'ranged',
    attackName: '引弦齐射',
    attackDesc: '拉弓蓄力后射出高速骨箭（判定帧 4–5）',
    traitDesc: '玩家靠近至 140px 内会主动后撤拉开距离',
    activeFrames: [4, 5],
    hp: 60,
    damage: 16,
    penLevel: 2,
    chaseSpeed: 100,
    patrolSpeed: 48,
    aggroRangePx: 480,
    attackRangePx: 320,
    attackCooldownMs: 2200,
    knockbackPx: 14,
    defaultScale: 1.0,
    color: '#94a3b8',
    isRanged: true,
    projectileColor: 0xe2e8f0,
    projectileSpeed: 390,
  },
  {
    id: 'bestiary_swamp_slime',
    fileName: 'Swamp Slime.png',
    textureKey: 'bestiary_swamp_slime',
    label: '沼泽史莱姆',
    role: 'ranged',
    attackName: '孢子喷吐',
    attackDesc: '压缩蓄力后吐出毒液孢子球（判定帧 3–5）',
    traitDesc: '击杀后原地留下持续 3 秒的浅层减速酸池',
    activeFrames: [3, 4, 5],
    hp: 75,
    damage: 12,
    penLevel: 1,
    chaseSpeed: 68,
    patrolSpeed: 34,
    aggroRangePx: 400,
    attackRangePx: 250,
    attackCooldownMs: 2400,
    knockbackPx: 12,
    defaultScale: 1.0,
    color: '#4ade80',
    isRanged: true,
    projectileColor: 0x6ee7b7,
    projectileSpeed: 240,
    deathAcidPool: true,
  },
  {
    id: 'bestiary_giant_spider',
    fileName: 'Giant Spider.png',
    textureKey: 'bestiary_giant_spider',
    label: '巨型森林蛛',
    role: 'normal',
    attackName: '毒牙突咬',
    attackDesc: '压低前足后猛扑撕咬（判定帧 4–5）',
    traitDesc: '高速切入逼近，受击容易被打断',
    activeFrames: [4, 5],
    hp: 65,
    damage: 15,
    penLevel: 2,
    chaseSpeed: 132,
    patrolSpeed: 56,
    aggroRangePx: 420,
    attackRangePx: 56,
    attackCooldownMs: 1300,
    knockbackPx: 18,
    defaultScale: 1.0,
    color: '#6b7280',
  },
  {
    id: 'bestiary_ice_wraith',
    fileName: 'Ice Wraith.png',
    textureKey: 'bestiary_ice_wraith',
    label: '冰霜怨灵',
    role: 'ranged',
    attackName: '寒霜魔弹',
    attackDesc: '聚能发射冰蓝色霜弹（判定帧 4–6）',
    traitDesc: '命中附带 1.5 秒移速降低 30%，浮空飘行',
    activeFrames: [4, 5, 6],
    hp: 80,
    damage: 14,
    penLevel: 2,
    chaseSpeed: 96,
    patrolSpeed: 50,
    aggroRangePx: 460,
    attackRangePx: 290,
    attackCooldownMs: 2500,
    knockbackPx: 12,
    defaultScale: 1.0,
    color: '#67e8f9',
    isRanged: true,
    projectileColor: 0x67e8f9,
    projectileSpeed: 300,
    slowOnHit: { ratio: 0.3, durationMs: 1500 },
  },
  {
    id: 'bestiary_forest_wolf',
    fileName: 'Forest Wolf.png',
    textureKey: 'bestiary_forest_wolf',
    label: '林地野狼',
    role: 'normal',
    attackName: '迅捷撕咬',
    attackDesc: '弓身前冲一口咬击（判定帧 3–5）',
    traitDesc: '极高移速突袭，适合 2–3 只结伴出现',
    activeFrames: [3, 4, 5],
    hp: 70,
    damage: 14,
    penLevel: 2,
    chaseSpeed: 142,
    patrolSpeed: 64,
    aggroRangePx: 460,
    attackRangePx: 54,
    attackCooldownMs: 1200,
    knockbackPx: 20,
    defaultScale: 1.0,
    color: '#9ca3af',
  },
  {
    id: 'bestiary_corrupted_stag',
    fileName: 'Corrupted Stag.png',
    textureKey: 'bestiary_corrupted_stag',
    label: '腐蚀之鹿',
    role: 'elite',
    attackName: '腐角冲撞',
    attackDesc: '原地刨蹄蓄力后沿直线高速顶撞（判定帧 4–5）',
    traitDesc: '直线冲锋精英，击退强、撞击伤害高',
    activeFrames: [4, 5],
    hp: 220,
    damage: 32,
    penLevel: 3,
    chaseSpeed: 112,
    patrolSpeed: 54,
    aggroRangePx: 480,
    attackRangePx: 72,
    attackCooldownMs: 3200,
    knockbackPx: 36,
    defaultScale: 1.12,
    color: '#a78bfa',
    isCharger: true,
    armorLevel: 2,
    armorDurability: 45,
  },
  {
    id: 'bestiary_bandit',
    fileName: 'Bandit.png',
    textureKey: 'bestiary_bandit',
    label: '荒野土匪',
    role: 'normal',
    attackName: '短刃挥砍',
    attackDesc: '侧身滑步后快速挥刀（判定帧 3–5）',
    traitDesc: '血量低于 25% 会试图转身逃离',
    activeFrames: [3, 4, 5],
    hp: 85,
    damage: 16,
    penLevel: 2,
    chaseSpeed: 108,
    patrolSpeed: 52,
    aggroRangePx: 420,
    attackRangePx: 56,
    attackCooldownMs: 1400,
    knockbackPx: 18,
    defaultScale: 1.0,
    color: '#d97706',
    fleeHpRatio: 0.25,
  },
  {
    id: 'bestiary_goblin_spearman',
    fileName: 'Goblin Spearman.png',
    textureKey: 'bestiary_goblin_spearman',
    label: '哥布林矛兵',
    role: 'normal',
    attackName: '长矛戳刺',
    attackDesc: '压低身形直线远距离突刺（判定帧 4–5）',
    traitDesc: '攻击距离长于普通近战怪',
    activeFrames: [4, 5],
    hp: 65,
    damage: 15,
    penLevel: 2,
    chaseSpeed: 116,
    patrolSpeed: 54,
    aggroRangePx: 420,
    attackRangePx: 74,
    attackCooldownMs: 1500,
    knockbackPx: 18,
    defaultScale: 1.0,
    color: '#84cc16',
  },
  {
    id: 'bestiary_bog_zombie',
    fileName: 'Bog Zombie.png',
    textureKey: 'bestiary_bog_zombie',
    label: '沼泽丧尸',
    role: 'normal',
    attackName: '腐爪抓挠',
    attackDesc: '拖步逼近后挥出沉重腐爪（判定帧 4–5）',
    traitDesc: '高血量慢速肉盾，几乎不受轻武器击退',
    activeFrames: [4, 5],
    hp: 135,
    damage: 20,
    penLevel: 2,
    chaseSpeed: 64,
    patrolSpeed: 32,
    aggroRangePx: 400,
    attackRangePx: 56,
    attackCooldownMs: 1900,
    knockbackPx: 22,
    defaultScale: 1.0,
    color: '#65a30d',
  },
  {
    id: 'bestiary_barrow_knight',
    fileName: 'Barrow Knight.png',
    textureKey: 'bestiary_barrow_knight',
    label: '荒冢骑士',
    role: 'boss',
    attackName: '大剑重劈',
    attackDesc: '双手高举重剑蓄力后砸地重劈（判定帧 3–5）',
    traitDesc: '高护甲重装小 Boss，正面强硬、出刀后有破绽',
    activeFrames: [3, 4, 5],
    hp: 420,
    damage: 42,
    penLevel: 4,
    chaseSpeed: 84,
    patrolSpeed: 40,
    aggroRangePx: 500,
    attackRangePx: 78,
    attackCooldownMs: 2800,
    knockbackPx: 38,
    defaultScale: 1.18,
    color: '#64748b',
    armorLevel: 4,
    armorDurability: 110,
  },
  {
    id: 'bestiary_rotting_king',
    fileName: 'The Rotting King.png',
    textureKey: 'bestiary_rotting_king',
    label: '腐朽之王',
    role: 'boss',
    attackName: '根须地刺',
    attackDesc: '法杖敲地从地面破土窜出带毒藤蔓地刺（判定帧 3–6）',
    traitDesc: '双阶段区域 Boss：半血后攻速加快并持续施放远程毒刺波',
    activeFrames: [3, 4, 5, 6],
    hp: 760,
    damage: 35,
    penLevel: 4,
    chaseSpeed: 76,
    patrolSpeed: 38,
    aggroRangePx: 540,
    attackRangePx: 260,
    attackCooldownMs: 2600,
    knockbackPx: 34,
    defaultScale: 1.24,
    color: '#10b981',
    isRanged: true,
    projectileColor: 0x34d399,
    projectileSpeed: 280,
    isTwoPhaseBoss: true,
    armorLevel: 3,
    armorDurability: 130,
  },
];

export const BESTIARY_ENEMY_MAP: Record<BestiaryEnemyId, BestiaryEnemyDef> = BESTIARY_ENEMIES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<BestiaryEnemyId, BestiaryEnemyDef>
);

export function isBestiaryEnemyRank(rank: string): rank is BestiaryEnemyId {
  return rank in BESTIARY_ENEMY_MAP;
}

export function getBestiaryEnemyDef(rank: string): BestiaryEnemyDef | undefined {
  return isBestiaryEnemyRank(rank) ? BESTIARY_ENEMY_MAP[rank] : undefined;
}
