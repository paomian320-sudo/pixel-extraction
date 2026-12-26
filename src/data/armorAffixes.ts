import type { AffixTier, WeaponAffixInstance } from './types';
import { AFFIX_TIER_META } from './weaponAffixes';

export type ArmorAffixSlotScope = 'any' | 'head' | 'body';

export interface ArmorAffixDef {
  id: string;
  name: string;
  scope: ArmorAffixSlotScope;
  isNegative?: boolean;
  /** 正面词条是否带有固定/联动负效果 */
  minVal: number;
  maxVal: number;
  /** 数值显示单位：'pct' 百分比 | 'int' 整数 | 'float' 小数 */
  unit: 'pct' | 'int' | 'float';
  formatDesc: (val: number, tier: AffixTier) => string;
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

/**
 * 护甲词条库：20 条正面/机制词条 (AR01~AR20) + 4 条负面红色词条 (AN01~AN04)
 */
export const ARMOR_AFFIX_DEFS: ArmorAffixDef[] = [
  // === 正面 / 机制词条 (20 条) ===
  { id: 'AR01', name: '加固插板', scope: 'any', minVal: 0.05, maxVal: 0.35, unit: 'pct', formatDesc: (v) => `护甲最大耐久 +${pct(v)}` },
  { id: 'AR02', name: '耐腐衬里', scope: 'body', minVal: 0.15, maxVal: 0.45, unit: 'pct', formatDesc: (v) => `酸液毒池伤害 -${pct(v)}` },
  { id: 'AR03', name: '防火纤维', scope: 'any', minVal: 0.12, maxVal: 0.35, unit: 'pct', formatDesc: (v) => `流血/腐蚀持续伤害 -${pct(v)}` },
  { id: 'AR04', name: '自修微层', scope: 'any', minVal: 0.5, maxVal: 2.0, unit: 'float', formatDesc: (v) => `脱战 5s 后每秒自动恢复 ${v.toFixed(1)} 点护甲耐久` },
  { id: 'AR05', name: '应急镀膜', scope: 'any', minVal: 0.1, maxVal: 0.65, unit: 'pct', formatDesc: (v) => `每局首次破甲时移速 +${pct(v)} 且免伤 50%（持续 4s）` },
  { id: 'AR06', name: '导流斜面', scope: 'any', minVal: 0.05, maxVal: 0.2, unit: 'pct', formatDesc: (v) => `被穿透子弹命中时 ${pct(v)} 概率跳弹（仅受 30% 伤）` },
  { id: 'AR07', name: '抵近防护', scope: 'body', minVal: 0.05, maxVal: 0.2, unit: 'pct', formatDesc: (v) => `受到 140px 内伤害 -${pct(v)}` },
  { id: 'AR08', name: '远程抗性', scope: 'body', minVal: 0.05, maxVal: 0.2, unit: 'pct', formatDesc: (v) => `受到 250px 外子弹伤害 -${pct(v)}` },
  { id: 'AR09', name: '站桩稳甲', scope: 'body', minVal: 0.05, maxVal: 0.2, unit: 'pct', formatDesc: (v) => `静止瞄准或开火时受伤 -${pct(v)}` },
  { id: 'AR10', name: '低血铁壁', scope: 'any', minVal: 0.05, maxVal: 0.2, unit: 'pct', formatDesc: (v) => `生命低于 35% 时全伤害减免 +${pct(v)}` },
  {
    id: 'AR11',
    name: '外骨骼',
    scope: 'body',
    minVal: 0.03,
    maxVal: 0.12,
    unit: 'pct',
    formatDesc: (v) => {
      const stm = Math.round(5 + ((v - 0.03) / 0.09) * 10);
      return `步行移速 +${pct(v)}，体力上限 +${stm}，护甲最大耐久 -30%`;
    },
  },
  { id: 'AR12', name: '肺活强化', scope: 'head', minVal: 10, maxVal: 35, unit: 'int', formatDesc: (v) => `最大体力上限 +${Math.round(v)}` },
  { id: 'AR13', name: '稳固下盘', scope: 'body', minVal: 0.2, maxVal: 0.6, unit: 'pct', formatDesc: (v) => `受击击退距离 -${pct(v)}` },
  { id: 'AR14', name: '甲修精通', scope: 'any', minVal: 0.15, maxVal: 0.3, unit: 'pct', formatDesc: (v) => `维修本装备消耗甲修存量 -${pct(v)}` },
  {
    id: 'AR15',
    name: '战术护目镜',
    scope: 'head',
    minVal: 0.06,
    maxVal: 0.2,
    unit: 'pct',
    formatDesc: (v) => {
      const pen = Math.round(30 - ((v - 0.06) / 0.14) * 20);
      return `腰射与瞄准散布 -${pct(v)}，护甲最大耐久 -${pen}%`;
    },
  },
  { id: 'AR16', name: '快装弹挂', scope: 'body', minVal: 0.08, maxVal: 0.26, unit: 'pct', formatDesc: (v) => `换弹速度 +${pct(v)}` },
  { id: 'AR17', name: '反震棘刺', scope: 'body', minVal: 0.1, maxVal: 0.3, unit: 'pct', formatDesc: (v) => `受近战攻击反弹 ${pct(v)} 伤害` },
  { id: 'AR18', name: '磁力弹开', scope: 'body', minVal: 0.05, maxVal: 0.15, unit: 'pct', formatDesc: (v) => `${pct(v)} 概率弹回命中你的子弹` },
  { id: 'AR19', name: '嗜血恐惧', scope: 'body', minVal: 1, maxVal: 1, unit: 'int', formatDesc: () => `击杀精英/Boss 使 240px 内小怪惊慌后退 2.5s` },
  { id: 'AR20', name: '空仓狂暴', scope: 'body', minVal: 1, maxVal: 1, unit: 'int', formatDesc: () => `弹匣打空获得 2s 换弹速度翻倍 + 移速 +25%` },

  // === 负面红色词条 (4 条) ===
  { id: 'AN01', name: '急躁换弹', scope: 'body', isNegative: true, minVal: 0.35, maxVal: 0.35, unit: 'pct', formatDesc: () => `换弹期间移动速度额外 -35%` },
  { id: 'AN02', name: '笨重', scope: 'any', isNegative: true, minVal: 0.2, maxVal: 0.2, unit: 'pct', formatDesc: () => `移动速度 -20%` },
  { id: 'AN03', name: '破铜烂铁', scope: 'any', isNegative: true, minVal: 0.4, maxVal: 0.4, unit: 'pct', formatDesc: () => `护甲最大耐久 -40%` },
  { id: 'AN04', name: '华丽服饰', scope: 'any', isNegative: true, minVal: 0.15, maxVal: 0.3, unit: 'pct', formatDesc: (v) => `维修本装备消耗甲修存量 +${pct(v)}` },
];

const ARMOR_AFFIX_MAP = new Map(ARMOR_AFFIX_DEFS.map((d) => [d.id, d]));

const TIER_FRACTION_RANGES: Record<Exclude<AffixTier, 'red'>, [number, number]> = {
  white: [0.0, 0.12],
  green: [0.16, 0.3],
  blue: [0.34, 0.48],
  purple: [0.52, 0.68],
  gold: [0.72, 0.86],
  orange: [0.88, 1.0],
};

export function getArmorAffixDef(id: string): ArmorAffixDef | undefined {
  return ARMOR_AFFIX_MAP.get(id);
}

export function formatArmorAffix(inst: WeaponAffixInstance): string {
  const def = getArmorAffixDef(inst.id);
  if (!def) return inst.id;
  return `${def.name}：${def.formatDesc(inst.value, inst.tier)}`;
}

export function normalizeArmorAffixes(raw: unknown): WeaponAffixInstance[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (x): x is WeaponAffixInstance =>
        Boolean(x) &&
        typeof x === 'object' &&
        typeof (x as WeaponAffixInstance).id === 'string' &&
        ARMOR_AFFIX_MAP.has((x as WeaponAffixInstance).id) &&
        typeof (x as WeaponAffixInstance).value === 'number'
    )
    .map((x) => ({
      id: x.id,
      tier: x.tier in AFFIX_TIER_META ? x.tier : 'white',
      value: x.value,
    }));
}

function rollPositiveTier(): Exclude<AffixTier, 'red'> {
  const r = Math.random();
  if (r < 0.3) return 'white';
  if (r < 0.56) return 'green';
  if (r < 0.76) return 'blue';
  if (r < 0.9) return 'purple';
  if (r < 0.97) return 'gold';
  return 'orange';
}

function rollValue(def: ArmorAffixDef, tier: AffixTier): number {
  if (def.minVal === def.maxVal) return def.minVal;
  if (def.isNegative || tier === 'red') {
    const raw = def.minVal + Math.random() * (def.maxVal - def.minVal);
    return def.unit === 'int' ? Math.round(raw) : Number(raw.toFixed(2));
  }
  const [lo, hi] = TIER_FRACTION_RANGES[tier];
  const frac = lo + Math.random() * (hi - lo);
  const raw = def.minVal + (def.maxVal - def.minVal) * frac;
  if (def.unit === 'int') return Math.round(raw);
  if (def.unit === 'float') return Number(raw.toFixed(1));
  return Number(raw.toFixed(2));
}

export function rollArmorAffixes(slot: 'head' | 'body'): WeaponAffixInstance[] {
  const posPool = ARMOR_AFFIX_DEFS.filter(
    (d) => !d.isNegative && (d.scope === 'any' || d.scope === slot)
  );
  const negPool = ARMOR_AFFIX_DEFS.filter(
    (d) => d.isNegative && (d.scope === 'any' || d.scope === slot)
  );

  // 85% 概率带 1 条正面，35% 概率第 2 条正面，25% 概率伴生 1 条负面红色词条
  const picked: WeaponAffixInstance[] = [];
  const used = new Set<string>();
  const posCount = Math.random() < 0.35 ? 2 : Math.random() < 0.85 ? 1 : 0;

  for (let i = 0; i < posCount; i++) {
    const avail = posPool.filter((d) => !used.has(d.id));
    if (!avail.length) break;
    const def = avail[Math.floor(Math.random() * avail.length)];
    used.add(def.id);
    const tier = rollPositiveTier();
    picked.push({ id: def.id, tier, value: rollValue(def, tier) });
  }

  if (picked.length > 0 && Math.random() < 0.25 && negPool.length > 0) {
    const def = negPool[Math.floor(Math.random() * negPool.length)];
    picked.push({ id: def.id, tier: 'red', value: rollValue(def, 'red') });
  }

  return picked;
}
