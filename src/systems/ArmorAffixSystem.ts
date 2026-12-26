import type { WeaponAffixInstance } from '@/data/types';

export interface AggregatedArmorAffixes {
  /** 护甲最大耐久倍率（如 1.25 或 0.6） */
  maxDurabilityMult: number;
  /** 酸液毒池减伤（0..0.75） */
  acidResist: number;
  /** 流血/腐蚀持续伤害减伤（0..0.75） */
  dotResist: number;
  /** 脱战 5s 后每秒自动恢复护甲耐久 */
  autoRepairPerSec: number;
  /** 每局首次破甲移速加成（0..0.65） */
  emergencyCoatSpeedBonus: number;
  /** 被穿透子弹跳弹概率（0..0.2） */
  ricochetChance: number;
  /** 140px 内减伤（0..0.5） */
  closeDmgResist: number;
  /** 250px 外子弹减伤（0..0.5） */
  farDmgResist: number;
  /** 静止瞄准/开火减伤（0..0.5） */
  stationaryDmgResist: number;
  /** 低血(<35%)全伤害减免（0..0.5） */
  lowHpDmgResist: number;
  /** 步行移速修正（如 +0.08 或 -0.2） */
  moveSpeedBonus: number;
  /** 最大体力上限加成 */
  maxStaminaAdd: number;
  /** 击退减免比例（0..0.8） */
  knockbackResist: number;
  /** 甲修消耗倍率（如 0.8 或 1.25） */
  repairCostMult: number;
  /** 散布缩减比例（0..0.5） */
  spreadReduce: number;
  /** 换弹速度加成（0..0.6） */
  reloadSpeedBonus: number;
  /** 近战反弹比例（0..0.5） */
  thornsRatio: number;
  /** 磁力弹开概率（0..0.3） */
  reflectBulletChance: number;
  /** 击杀精英/Boss 吓退周围小怪 */
  hasBloodFear: boolean;
  /** 弹匣打空 2s 换弹翻倍 + 移速 +25% */
  hasEmptyMagFrenzy: boolean;
  /** 换弹期间额外移速惩罚（0.35） */
  reloadMovePenalty: number;
}

export function createEmptyArmorAffixes(): AggregatedArmorAffixes {
  return {
    maxDurabilityMult: 1,
    acidResist: 0,
    dotResist: 0,
    autoRepairPerSec: 0,
    emergencyCoatSpeedBonus: 0,
    ricochetChance: 0,
    closeDmgResist: 0,
    farDmgResist: 0,
    stationaryDmgResist: 0,
    lowHpDmgResist: 0,
    moveSpeedBonus: 0,
    maxStaminaAdd: 0,
    knockbackResist: 0,
    repairCostMult: 1,
    spreadReduce: 0,
    reloadSpeedBonus: 0,
    thornsRatio: 0,
    reflectBulletChance: 0,
    hasBloodFear: false,
    hasEmptyMagFrenzy: false,
    reloadMovePenalty: 0,
  };
}

export function aggregateArmorAffixes(
  ...lists: (WeaponAffixInstance[] | null | undefined)[]
): AggregatedArmorAffixes {
  const agg = createEmptyArmorAffixes();
  for (const list of lists) {
    if (!list) continue;
    for (const inst of list) {
      const v = inst.value;
      switch (inst.id) {
        case 'AR01': agg.maxDurabilityMult += v; break;
        case 'AR02': agg.acidResist = Math.min(0.75, agg.acidResist + v); break;
        case 'AR03': agg.dotResist = Math.min(0.75, agg.dotResist + v); break;
        case 'AR04': agg.autoRepairPerSec += v; break;
        case 'AR05': agg.emergencyCoatSpeedBonus = Math.max(agg.emergencyCoatSpeedBonus, v); break;
        case 'AR06': agg.ricochetChance = Math.min(0.45, agg.ricochetChance + v); break;
        case 'AR07': agg.closeDmgResist = Math.min(0.5, agg.closeDmgResist + v); break;
        case 'AR08': agg.farDmgResist = Math.min(0.5, agg.farDmgResist + v); break;
        case 'AR09': agg.stationaryDmgResist = Math.min(0.5, agg.stationaryDmgResist + v); break;
        case 'AR10': agg.lowHpDmgResist = Math.min(0.5, agg.lowHpDmgResist + v); break;
        case 'AR11': {
          agg.moveSpeedBonus += v;
          agg.maxStaminaAdd += Math.round(5 + ((v - 0.03) / 0.09) * 10);
          agg.maxDurabilityMult -= 0.3;
          break;
        }
        case 'AR12': agg.maxStaminaAdd += Math.round(v); break;
        case 'AR13': agg.knockbackResist = Math.min(0.8, agg.knockbackResist + v); break;
        case 'AR14': agg.repairCostMult -= v; break;
        case 'AR15': {
          agg.spreadReduce = Math.min(0.5, agg.spreadReduce + v);
          const durPen = (30 - ((v - 0.06) / 0.14) * 20) / 100;
          agg.maxDurabilityMult -= Math.max(0.1, durPen);
          break;
        }
        case 'AR16': agg.reloadSpeedBonus = Math.min(0.6, agg.reloadSpeedBonus + v); break;
        case 'AR17': agg.thornsRatio = Math.min(0.5, agg.thornsRatio + v); break;
        case 'AR18': agg.reflectBulletChance = Math.min(0.35, agg.reflectBulletChance + v); break;
        case 'AR19': agg.hasBloodFear = true; break;
        case 'AR20': agg.hasEmptyMagFrenzy = true; break;
        case 'AN01': agg.reloadMovePenalty = Math.max(agg.reloadMovePenalty, 0.35); break;
        case 'AN02': agg.moveSpeedBonus -= 0.2; break;
        case 'AN03': agg.maxDurabilityMult -= 0.4; break;
        case 'AN04': agg.repairCostMult += v; break;
      }
    }
  }
  agg.maxDurabilityMult = Math.max(0.3, Number(agg.maxDurabilityMult.toFixed(2)));
  agg.repairCostMult = Math.max(0.4, Number(agg.repairCostMult.toFixed(2)));
  return agg;
}
