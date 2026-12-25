import type { UpgradeMaterialReq } from '@/data/weaponUpgrade';

export type SafeBoxLevel = 1 | 2 | 3 | 4;

export interface SafeBoxTierDef {
  /** 安全箱等级：1=初始(2×1), 2=2×2, 3=2×3, 4=3×3 */
  level: SafeBoxLevel;
  name: string;
  cols: number;
  rows: number;
  /** 升到该等级所需金币（Lv.1 为 0） */
  costRoubles: number;
  /** 升到该等级所需缴纳的收藏品列表（从仓库扣除） */
  materials: UpgradeMaterialReq[];
  description: string;
}

/**
 * 安全箱 4 档扩容配置表（可通过「⚙️ 配置设置」在线调整并持久化）
 */
export const SAFEBOX_UPGRADE_TIERS: Record<SafeBoxLevel, SafeBoxTierDef> = {
  1: {
    level: 1,
    name: '基础安全盒',
    cols: 2,
    rows: 1,
    costRoubles: 0,
    materials: [],
    description: '初始自带 2×1（2 格）基础保险盒，阵亡不掉落（可放入 U盘、无线电、医疗包或一组弹药）。',
  },
  2: {
    level: 2,
    name: '战术安全箱',
    cols: 2,
    rows: 2,
    costRoubles: 20000,
    materials: [
      { defId: 'loot_bolts', count: 2 },
      { defId: 'loot_battery_pack', count: 1 },
      { defId: 'loot_usb', count: 1 },
    ],
    description: '扩容至 2×2（4 格），可安全带出显卡、曼德尔超算、卫星电话等中型高价值物品。',
  },
  3: {
    level: 3,
    name: '加密安全箱',
    cols: 2,
    rows: 3,
    costRoubles: 60000,
    materials: [
      { defId: 'loot_sat_phone', count: 1 },
      { defId: 'loot_intel', count: 1 },
      { defId: 'loot_gpu', count: 1 },
    ],
    description: '扩容至 2×3（6 格），可同时容纳大金与多件高价值收藏品。',
  },
  4: {
    level: 4,
    name: '钛金安全箱',
    cols: 3,
    rows: 3,
    costRoubles: 150000,
    materials: [
      { defId: 'loot_gold_bar', count: 1 },
      { defId: 'loot_quantum_terminal', count: 1 },
      { defId: 'loot_heart_of_africa', count: 1 },
    ],
    description: '终极 3×3（9 格）钛金安全箱，可容纳黄金步枪模型、非洲之心等多件大红收藏品。',
  },
};

export function normalizeSafeBoxLevel(raw: unknown, fallback: SafeBoxLevel = 1): SafeBoxLevel {
  if (raw === 1 || raw === 2 || raw === 3 || raw === 4) return raw;
  return fallback;
}

export function getSafeBoxTierDef(level: SafeBoxLevel): SafeBoxTierDef {
  return SAFEBOX_UPGRADE_TIERS[level] ?? SAFEBOX_UPGRADE_TIERS[1];
}

export function getNextSafeBoxTierDef(level: SafeBoxLevel): SafeBoxTierDef | null {
  if (level >= 4) return null;
  return SAFEBOX_UPGRADE_TIERS[(level + 1) as SafeBoxLevel] ?? null;
}
