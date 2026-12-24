import type { AffixTier, WeaponAffixInstance } from './types';

export interface AffixTierMeta {
  tier: AffixTier;
  rank: number; // 1..6 (0 for red)
  label: string;
  shortLabel: string;
  color: string;
  bgColor: string;
}

export const AFFIX_TIER_META: Record<AffixTier, AffixTierMeta> = {
  white: { tier: 'white', rank: 1, label: '白色·普通', shortLabel: '白', color: '#d8dee6', bgColor: 'rgba(216,222,230,0.12)' },
  green: { tier: 'green', rank: 2, label: '绿色·精良', shortLabel: '绿', color: '#2ecc71', bgColor: 'rgba(46,204,113,0.14)' },
  blue: { tier: 'blue', rank: 3, label: '蓝色·稀有', shortLabel: '蓝', color: '#3498db', bgColor: 'rgba(52,152,219,0.15)' },
  purple: { tier: 'purple', rank: 4, label: '紫色·史诗', shortLabel: '紫', color: '#b469ff', bgColor: 'rgba(180,105,255,0.16)' },
  gold: { tier: 'gold', rank: 5, label: '金色·传说', shortLabel: '金', color: '#f3c64f', bgColor: 'rgba(243,198,79,0.16)' },
  orange: { tier: 'orange', rank: 6, label: '橙色·绝世', shortLabel: '橙', color: '#ff8c1a', bgColor: 'rgba(255,140,26,0.18)' },
  red: { tier: 'red', rank: 0, label: '红色·缺陷', shortLabel: '红', color: '#ff4d4f', bgColor: 'rgba(255,77,79,0.16)' },
};

export const POSITIVE_TIERS: readonly Exclude<AffixTier, 'red'>[] = [
  'white',
  'green',
  'blue',
  'purple',
  'gold',
  'orange',
] as const;

/** 6档正面品阶通用区间倍率（相对词条 min~max 的插值比例，橙色最高 1.0 = 45% 封顶） */
const TIER_FRACTION_RANGES: Record<Exclude<AffixTier, 'red'>, [number, number]> = {
  white: [0.0, 0.12],
  green: [0.16, 0.3],
  blue: [0.34, 0.48],
  purple: [0.52, 0.68],
  gold: [0.72, 0.86],
  orange: [0.88, 1.0],
};

export type AffixCategory =
  | 'firepower'
  | 'ballistics'
  | 'magazine'
  | 'tactical'
  | 'negative'
  | 'mechanism';

export interface WeaponAffixDef {
  id: string;
  name: string;
  category: AffixCategory;
  isNegative?: boolean;
  isMechanism?: boolean;
  /** 最低允许出现的正面品阶 */
  minPositiveTier?: Exclude<AffixTier, 'red'>;
  /** 机制词条固定/推荐品阶 */
  fixedTier?: AffixTier;
  /** 白色(或最低档)数值，橙色封顶不超过 0.45 */
  minVal: number;
  maxVal: number;
  /** 数值显示单位：'pct' 百分比 | 'int' 整数 | 'tier' 等级 */
  unit: 'pct' | 'int' | 'tier';
  formatDesc: (val: number, tier: AffixTier) => string;
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

/**
 * 50 种基础词条（1~32 正面，33~50 红色负面）+ 10 种专属机制（M1~M10）
 * 严格遵循橙色上限 45%（0.45）以及用户确认的 3 项修改：
 *  - A22 弹丸升级：10%概率把发射出去的子弹升级到对应属性品阶等级（1~6级）
 *  - A27 大口径：子弹碰撞体积与子弹渲染尺寸同步按百分比变大
 *  - M2  噬魂回填：击杀敌人时 50%概率 在敌人包里刷新致死子弹等级的 35% 弹匣容量弹药
 */
export const WEAPON_AFFIX_DEFS: WeaponAffixDef[] = [
  // === 1. 火力与伤害类 (A01 ~ A08) ===
  { id: 'A01', name: '高膛压', category: 'firepower', minVal: 0.05, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `基础伤害 +${pct(v)}` },
  { id: 'A02', name: '重型弹头', category: 'firepower', minVal: 0.1, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `命中击退距离 +${pct(v)}` },
  { id: 'A03', name: '钨芯穿甲', category: 'firepower', minVal: 0.05, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `对护甲伤害 +${pct(v)}` },
  { id: 'A04', name: '达姆破肉', category: 'firepower', minVal: 0.06, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `对无甲/破甲目标血量伤害 +${pct(v)}` },
  { id: 'A05', name: '远程稳态', category: 'firepower', minVal: 0.04, maxVal: 0.35, unit: 'pct', formatDesc: (v) => `远距离衰减保留率 +${pct(v)}` },
  { id: 'A06', name: '近距爆发', category: 'firepower', minVal: 0.06, maxVal: 0.42, unit: 'pct', formatDesc: (v) => `衰减起始距离内伤害 +${pct(v)}` },
  { id: 'A07', name: '狙击要害', category: 'firepower', minVal: 0.08, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `对满血敌人首枪伤害 +${pct(v)}` },
  { id: 'A08', name: '斩杀补刀', category: 'firepower', minVal: 0.08, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `对生命低于 35% 敌人伤害 +${pct(v)}` },

  // === 2. 射速与弹道操控类 (A09 ~ A17) ===
  { id: 'A09', name: '轻量化枪机', category: 'ballistics', minVal: 0.05, maxVal: 0.4, unit: 'pct', formatDesc: (v) => `射速提升 +${pct(v)}` },
  { id: 'A10', name: '高速复进簧', category: 'ballistics', minVal: 0.06, maxVal: 0.42, unit: 'pct', formatDesc: (v) => `连续点射/连发速度 +${pct(v)}` },
  { id: 'A11', name: '高精度膛线', category: 'ballistics', minVal: 0.06, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `腰射与瞄射总散布 -${pct(v)}` },
  { id: 'A12', name: '腰射稳定器', category: 'ballistics', minVal: 0.08, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `腰射散布 -${pct(v)}` },
  { id: 'A13', name: '光学镜校准', category: 'ballistics', minVal: 0.08, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `右键瞄射散布 -${pct(v)}` },
  { id: 'A14', name: '枪口制退器', category: 'ballistics', minVal: 0.1, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `连续开火镜头震动 -${pct(v)}` },
  { id: 'A15', name: '加长精密管', category: 'ballistics', minVal: 0.06, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `最大有效射程 +${pct(v)}` },
  { id: 'A16', name: '延迟衰减膛', category: 'ballistics', minVal: 0.08, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `伤害衰减起始距离 +${pct(v)}` },
  { id: 'A17', name: '高初速装药', category: 'ballistics', minVal: 0.08, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `子弹飞行速度 +${pct(v)}` },

  // === 3. 弹匣与续航类 (A18 ~ A22) ===
  { id: 'A18', name: '扩容弹匣', category: 'magazine', minVal: 0.1, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `弹匣容量 +${pct(v)}` },
  { id: 'A19', name: '快拆弹鼓', category: 'magazine', minVal: 0.06, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `换弹耗时 -${pct(v)}` },
  { id: 'A20', name: '战术预备仓', category: 'magazine', minVal: 0.08, maxVal: 0.4, unit: 'pct', formatDesc: (v) => `每次换弹后首枪伤害 +${pct(v)}` },
  { id: 'A21', name: '节弹扳机', category: 'magazine', minVal: 0.04, maxVal: 0.25, unit: 'pct', formatDesc: (v) => `开火有 ${pct(v)} 概率不消耗弹药` },
  {
    id: 'A22',
    name: '弹丸升级',
    category: 'magazine',
    minVal: 1,
    maxVal: 6,
    unit: 'tier',
    formatDesc: (v) => `10% 概率将射出子弹升为 ${Math.round(v)} 级穿甲弹`,
  },

  // === 4. 机动与战术辅助类 (A23 ~ A32) ===
  { id: 'A23', name: '碳纤维护木', category: 'tactical', minVal: 0.15, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `持枪移速惩罚 -${pct(v)}` },
  { id: 'A24', name: '轻便折叠托', category: 'tactical', minVal: 0.06, maxVal: 0.35, unit: 'pct', formatDesc: (v) => `右键瞄准移速提升 +${pct(v)}` },
  { id: 'A25', name: '战术握把', category: 'tactical', minVal: 0.1, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `移动中首枪稳定度 +${pct(v)}` },
  { id: 'A26', name: '枪械减重', category: 'tactical', minVal: 0.1, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `武器携带重量 -${pct(v)}` },
  { id: 'A27', name: '大口径', category: 'tactical', minVal: 0.1, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `子弹体积与碰撞判定 +${pct(v)}` },
  { id: 'A28', name: '微声抑制', category: 'tactical', minVal: 0.1, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `开火声响警戒范围 -${pct(v)}` },
  { id: 'A29', name: '对民兵特攻', category: 'tactical', minVal: 0.06, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `对民兵单位伤害 +${pct(v)}` },
  { id: 'A30', name: '对精英特攻', category: 'tactical', minVal: 0.06, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `对佣兵与首领铁砧伤害 +${pct(v)}` },
  { id: 'A31', name: '硬化钢芯', category: 'tactical', minPositiveTier: 'blue', minVal: 0.1, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `${pct(v)} 概率穿甲判定视作额外 +1 级` },
  { id: 'A32', name: '高价值涂装', category: 'tactical', minVal: 0.1, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `黑市出售估值 +${pct(v)}` },

  // === 5. 红色负面词条 (A33 ~ A50) ===
  { id: 'A33', name: '低膛压劣弹', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.08, maxVal: 0.2, unit: 'pct', formatDesc: (v) => `基础伤害 -${pct(v)}` },
  { id: 'A34', name: '磨损膛线', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.15, maxVal: 0.35, unit: 'pct', formatDesc: (v) => `腰射与瞄射散布 +${pct(v)}` },
  { id: 'A35', name: '歪斜准星', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.15, maxVal: 0.38, unit: 'pct', formatDesc: (v) => `右键瞄射散布 +${pct(v)}` },
  { id: 'A36', name: '失控枪口', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.18, maxVal: 0.4, unit: 'pct', formatDesc: (v) => `腰射散布 +${pct(v)}` },
  { id: 'A37', name: '卡壳弹簧', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.15, maxVal: 0.35, unit: 'pct', formatDesc: (v) => `换弹耗时 +${pct(v)}` },
  { id: 'A38', name: '生锈闭锁', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.1, maxVal: 0.25, unit: 'pct', formatDesc: (v) => `开火间隔 +${pct(v)}（射速变慢）` },
  { id: 'A39', name: '短缩弹仓', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.15, maxVal: 0.3, unit: 'pct', formatDesc: (v) => `弹匣容量 -${pct(v)}` },
  { id: 'A40', name: '截短废管', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.12, maxVal: 0.28, unit: 'pct', formatDesc: (v) => `最大有效射程 -${pct(v)}` },
  { id: 'A41', name: '软头衰减', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.15, maxVal: 0.3, unit: 'pct', formatDesc: (v) => `伤害衰减起始距离 -${pct(v)}` },
  { id: 'A42', name: '低初速哑药', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.15, maxVal: 0.3, unit: 'pct', formatDesc: (v) => `子弹飞行速度 -${pct(v)}` },
  { id: 'A43', name: '铅块配重', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.05, maxVal: 0.12, unit: 'pct', formatDesc: (v) => `持枪移速惩罚额外 +${pct(v)}` },
  { id: 'A44', name: '僵硬扳机', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.1, maxVal: 0.22, unit: 'pct', formatDesc: (v) => `右键瞄准移速额外 -${pct(v)}` },
  { id: 'A45', name: '钝化弹头', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.12, maxVal: 0.28, unit: 'pct', formatDesc: (v) => `对护甲伤害 -${pct(v)}` },
  { id: 'A46', name: '毫无冲击', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.3, maxVal: 0.5, unit: 'pct', formatDesc: (v) => `命中击退距离 -${pct(v)}` },
  { id: 'A47', name: '漏气导气孔', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.05, maxVal: 0.12, unit: 'pct', formatDesc: (v) => `开火有 ${pct(v)} 概率发生哑火` },
  { id: 'A48', name: '劣质供弹', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 1, maxVal: 2, unit: 'int', formatDesc: (v) => `每次换弹少装 ${Math.round(v)} 发子弹` },
  { id: 'A49', name: '枪口巨响', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.25, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `开火声响暴露范围 +${pct(v)}` },
  { id: 'A50', name: '超重枪身', category: 'negative', isNegative: true, fixedTier: 'red', minVal: 0.2, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `武器携带重量 +${pct(v)}` },

  // === 6. 10 种专属机制词条 (M1 ~ M10) ===
  { id: 'M1', name: '双发扳机', category: 'mechanism', isMechanism: true, fixedTier: 'orange', minVal: 0.25, maxVal: 0.25, unit: 'pct', formatDesc: () => '每次开火 25% 概率免费多发射 1 发子弹' },
  { id: 'M2', name: '噬魂回填', category: 'mechanism', isMechanism: true, fixedTier: 'orange', minVal: 0.5, maxVal: 0.5, unit: 'pct', formatDesc: () => '击杀敌人 50% 概率在其包内刷新 35% 弹匣容量对应致死等级弹药' },
  { id: 'M3', name: '撕裂锯齿', category: 'mechanism', isMechanism: true, fixedTier: 'gold', minVal: 6, maxVal: 6, unit: 'int', formatDesc: () => '命中附加 3 秒流血（每秒 6 点无视护甲真伤）' },
  { id: 'M4', name: '冷冻盐弹', category: 'mechanism', isMechanism: true, fixedTier: 'purple', minVal: 0.22, maxVal: 0.22, unit: 'pct', formatDesc: () => '命中减速敌人 22%，持续 2 秒' },
  { id: 'M5', name: '震荡碎甲', category: 'mechanism', isMechanism: true, fixedTier: 'gold', minVal: 0.35, maxVal: 0.35, unit: 'pct', formatDesc: () => '命中重甲额外削甲 35% 并触发短暂硬直' },
  { id: 'M6', name: '穿墙跳弹', category: 'mechanism', isMechanism: true, fixedTier: 'orange', minVal: 1, maxVal: 1, unit: 'int', formatDesc: () => '子弹获得穿透多目标能力（穿透不再衰减）' },
  { id: 'M7', name: '嗜血献祭', category: 'mechanism', isMechanism: true, fixedTier: 'orange', minVal: 0.42, maxVal: 0.42, unit: 'pct', formatDesc: () => '伤害 +42%，但每次开火消耗自身 1 HP（最低保留 1 血）' },
  { id: 'M8', name: '过载热熔', category: 'mechanism', isMechanism: true, fixedTier: 'orange', minVal: 0.4, maxVal: 0.4, unit: 'pct', formatDesc: () => '射速 +40% 且对甲伤害 +30%；打空半弹匣后换弹耗时 +40%' },
  { id: 'M9', name: '爆裂引信', category: 'mechanism', isMechanism: true, fixedTier: 'orange', minVal: 0.3, maxVal: 0.3, unit: 'pct', formatDesc: () => '命中产生 48px 爆破溅射（30% 伤害，可引爆油桶）' },
  { id: 'M10', name: '诅咒哑弹', category: 'mechanism', isMechanism: true, isNegative: true, fixedTier: 'red', minVal: 0.2, maxVal: 0.2, unit: 'pct', formatDesc: () => '弹匣最后 25% 有 20% 概率卡壳，需按 R 换弹解除' },
];

const AFFIX_MAP: Record<string, WeaponAffixDef> = Object.fromEntries(
  WEAPON_AFFIX_DEFS.map((d) => [d.id, d])
);

export function getAffixDef(id: string): WeaponAffixDef | undefined {
  return AFFIX_MAP[id];
}

export function formatAffixText(affix: WeaponAffixInstance): string {
  const def = AFFIX_MAP[affix.id];
  if (!def) return affix.id;
  return def.formatDesc(affix.value, affix.tier);
}

/** 规范化存档里的词条数组 */
export function normalizeWeaponAffixes(raw: unknown): WeaponAffixInstance[] {
  if (!Array.isArray(raw)) return [];
  const out: WeaponAffixInstance[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id : '';
    const def = AFFIX_MAP[id];
    if (!def) continue;
    const tier = (typeof rec.tier === 'string' && rec.tier in AFFIX_TIER_META
      ? rec.tier
      : def.fixedTier ?? 'white') as AffixTier;
    const val = typeof rec.value === 'number' && Number.isFinite(rec.value)
      ? rec.value
      : def.minVal;
    out.push({ id, tier, value: val });
  }
  return out;
}

/** 返回词条列表中的最高品阶（用于边框与角标展示） */
export function getHighestAffixTier(affixes?: WeaponAffixInstance[] | null): AffixTier | null {
  if (!affixes || affixes.length === 0) return null;
  let best: AffixTier | null = null;
  let bestRank = -1;
  for (const a of affixes) {
    const rank = AFFIX_TIER_META[a.tier]?.rank ?? 0;
    if (rank > bestRank) {
      bestRank = rank;
      best = a.tier;
    }
  }
  return best;
}

function rollPositiveTier(weights: Record<Exclude<AffixTier, 'red'>, number>): Exclude<AffixTier, 'red'> {
  const entries = POSITIVE_TIERS.map((t) => [t, weights[t] ?? 1] as const);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [tier, w] of entries) {
    r -= w;
    if (r <= 0) return tier;
  }
  return 'white';
}

function rollValueForDef(def: WeaponAffixDef, tier: AffixTier): number {
  if (def.id === 'A22') {
    return AFFIX_TIER_META[tier]?.rank || 1;
  }
  if (def.unit === 'int') {
    return Math.round(def.minVal + Math.random() * (def.maxVal - def.minVal));
  }
  if (tier === 'red' || def.isMechanism) {
    const raw = def.minVal + Math.random() * (def.maxVal - def.minVal);
    return Math.round(raw * 100) / 100;
  }
  const [fMin, fMax] = TIER_FRACTION_RANGES[tier];
  const frac = fMin + Math.random() * (fMax - fMin);
  const val = def.minVal + frac * (def.maxVal - def.minVal);
  // 严格封顶橙色不超过 45% (0.45)
  const capped = Math.min(val, def.maxVal, 0.45);
  return Math.round(capped * 100) / 100;
}

export interface RollAffixOptions {
  countRange?: [number, number];
  mechanismChance?: number;
  negativeChance?: number;
  tierWeights?: Record<Exclude<AffixTier, 'red'>, number>;
}

/** 为一把武器随机生成一套词条 */
export function rollWeaponAffixes(opts: RollAffixOptions = {}): WeaponAffixInstance[] {
  const [minC, maxC] = opts.countRange ?? [1, 4];
  const count = minC + Math.floor(Math.random() * (maxC - minC + 1));
  const mechanismChance = opts.mechanismChance ?? 0.22;
  const negativeChance = opts.negativeChance ?? 0.28;
  const weights = opts.tierWeights ?? {
    white: 34,
    green: 28,
    blue: 18,
    purple: 11,
    gold: 6,
    orange: 3,
  };

  const positivePool = WEAPON_AFFIX_DEFS.filter((d) => !d.isNegative && !d.isMechanism);
  const negativePool = WEAPON_AFFIX_DEFS.filter((d) => d.isNegative && !d.isMechanism);
  const mechanismPool = WEAPON_AFFIX_DEFS.filter((d) => d.isMechanism);

  const pickedIds = new Set<string>();
  const result: WeaponAffixInstance[] = [];

  // 1. 专属机制词条（最多 1 条）
  if (Math.random() < mechanismChance && mechanismPool.length > 0) {
    const mDef = mechanismPool[Math.floor(Math.random() * mechanismPool.length)];
    pickedIds.add(mDef.id);
    const tier = mDef.fixedTier ?? 'orange';
    result.push({ id: mDef.id, tier, value: rollValueForDef(mDef, tier) });
  }

  // 2. 常规正面词条
  while (result.length < count) {
    const candidates = positivePool.filter((d) => !pickedIds.has(d.id));
    if (candidates.length === 0) break;
    const def = candidates[Math.floor(Math.random() * candidates.length)];
    pickedIds.add(def.id);
    let tier = rollPositiveTier(weights);
    if (def.minPositiveTier) {
      const minRank = AFFIX_TIER_META[def.minPositiveTier].rank;
      if (AFFIX_TIER_META[tier].rank < minRank) {
        tier = def.minPositiveTier;
      }
    }
    result.push({ id: def.id, tier, value: rollValueForDef(def, tier) });
  }

  // 3. 有概率额外伴生 1 条红色负面词条
  if (Math.random() < negativeChance && negativePool.length > 0) {
    const nDef = negativePool[Math.floor(Math.random() * negativePool.length)];
    if (!pickedIds.has(nDef.id)) {
      result.push({ id: nDef.id, tier: 'red', value: rollValueForDef(nDef, 'red') });
    }
  }

  return result;
}
