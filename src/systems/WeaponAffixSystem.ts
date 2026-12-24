import type { WeaponBallisticsDef, WeaponAffixInstance } from '@/data/types';

export interface AggregatedWeaponAffixes {
  // === 静态属性倍率/加成 ===
  damageMult: number;
  knockbackMult: number;
  fireRateSpeedMult: number; // 射速提升，>1 表示更快（除以该值）
  reloadTimeMult: number; // <1 更短，>1 更长
  magSizeMult: number;
  maxRangeMult: number;
  falloffStartMult: number;
  falloffRetentionAdd: number; // A05 远程稳态
  bulletSpeedMult: number;
  hipSpreadMult: number;
  aimSpreadMult: number;
  movePenaltyMult: number; // A23 碳纤维护木降低惩罚
  movePenaltyAdd: number; // A43 铅块配重额外惩罚
  aimMoveMult: number; // A24 / A44 右键瞄准移速修正
  shakeMult: number; // A14 枪口制退器
  weightMult: number; // A26 / A50 重量倍率
  soundRadiusMult: number; // A28 / A49 枪声传播倍率
  sellValueMult: number; // A32 高价值涂装
  bulletScaleMult: number; // A27 大口径：子弹渲染尺寸与碰撞体积倍率

  // === 条件与动态战斗修正 ===
  armorDmgMult: number; // A03 / A45 / M8
  fleshDmgMult: number; // A04 达姆破肉
  closeRangeBonus: number; // A06 近距爆发
  fullHpFirstShotBonus: number; // A07 狙击要害
  executeBonus: number; // A08 斩杀补刀
  postReloadNextShotBonus: number; // A20 战术预备仓
  freeShotChance: number; // A21 节弹扳机
  pelletUpgradeTier: number; // A22 弹丸升级（0=无，1..6=对应品阶等级，10%概率）
  vsMilitiaBonus: number; // A29
  vsBossEliteBonus: number; // A30
  hardenedPenChance: number; // A31 硬化钢芯：额外+1穿甲级概率
  misfireChance: number; // A47 漏气导气孔
  shortLoadRounds: number; // A48 劣质供弹

  // === 10 种专属机制 (M1 ~ M10) ===
  hasDoubleTrigger: boolean; // M1 双发扳机
  hasSoulRefillBag: boolean; // M2 噬魂回填（50%概率在敌人包内刷新35%致死等级弹药）
  hasBleedDot: boolean; // M3 撕裂锯齿
  hasCryoSlow: boolean; // M4 冷冻盐弹
  hasArmorShock: boolean; // M5 震荡碎甲
  hasRicochetPierce: boolean; // M6 穿墙跳弹
  hasBloodSacrifice: boolean; // M7 嗜血献祭
  hasOverheatMelt: boolean; // M8 过载热熔
  hasExplosiveFuse: boolean; // M9 爆裂引信
  hasCursedJam: boolean; // M10 诅咒哑弹
}

export function createEmptyAggregatedAffixes(): AggregatedWeaponAffixes {
  return {
    damageMult: 1,
    knockbackMult: 1,
    fireRateSpeedMult: 1,
    reloadTimeMult: 1,
    magSizeMult: 1,
    maxRangeMult: 1,
    falloffStartMult: 1,
    falloffRetentionAdd: 0,
    bulletSpeedMult: 1,
    hipSpreadMult: 1,
    aimSpreadMult: 1,
    movePenaltyMult: 1,
    movePenaltyAdd: 0,
    aimMoveMult: 1,
    shakeMult: 1,
    weightMult: 1,
    soundRadiusMult: 1,
    sellValueMult: 1,
    bulletScaleMult: 1,

    armorDmgMult: 1,
    fleshDmgMult: 1,
    closeRangeBonus: 0,
    fullHpFirstShotBonus: 0,
    executeBonus: 0,
    postReloadNextShotBonus: 0,
    freeShotChance: 0,
    pelletUpgradeTier: 0,
    vsMilitiaBonus: 0,
    vsBossEliteBonus: 0,
    hardenedPenChance: 0,
    misfireChance: 0,
    shortLoadRounds: 0,

    hasDoubleTrigger: false,
    hasSoulRefillBag: false,
    hasBleedDot: false,
    hasCryoSlow: false,
    hasArmorShock: false,
    hasRicochetPierce: false,
    hasBloodSacrifice: false,
    hasOverheatMelt: false,
    hasExplosiveFuse: false,
    hasCursedJam: false,
  };
}

export function aggregateWeaponAffixes(
  affixes?: WeaponAffixInstance[] | null
): AggregatedWeaponAffixes {
  const agg = createEmptyAggregatedAffixes();
  if (!affixes || affixes.length === 0) return agg;

  for (const a of affixes) {
    const v = a.value;
    switch (a.id) {
      case 'A01': agg.damageMult += v; break;
      case 'A02': agg.knockbackMult += v; break;
      case 'A03': agg.armorDmgMult += v; break;
      case 'A04': agg.fleshDmgMult += v; break;
      case 'A05': agg.falloffRetentionAdd += v; break;
      case 'A06': agg.closeRangeBonus += v; break;
      case 'A07': agg.fullHpFirstShotBonus += v; break;
      case 'A08': agg.executeBonus += v; break;

      case 'A09': agg.fireRateSpeedMult += v; break;
      case 'A10': agg.fireRateSpeedMult += v * 0.85; break;
      case 'A11':
        agg.hipSpreadMult *= Math.max(0.25, 1 - v);
        agg.aimSpreadMult *= Math.max(0.25, 1 - v);
        break;
      case 'A12': agg.hipSpreadMult *= Math.max(0.25, 1 - v); break;
      case 'A13': agg.aimSpreadMult *= Math.max(0.25, 1 - v); break;
      case 'A14': agg.shakeMult *= Math.max(0.2, 1 - v); break;
      case 'A15': agg.maxRangeMult += v; break;
      case 'A16': agg.falloffStartMult += v; break;
      case 'A17': agg.bulletSpeedMult += v; break;

      case 'A18': agg.magSizeMult += v; break;
      case 'A19': agg.reloadTimeMult *= Math.max(0.35, 1 - v); break;
      case 'A20': agg.postReloadNextShotBonus += v; break;
      case 'A21': agg.freeShotChance = Math.min(0.65, agg.freeShotChance + v); break;
      case 'A22': agg.pelletUpgradeTier = Math.max(agg.pelletUpgradeTier, Math.round(v)); break;

      case 'A23': agg.movePenaltyMult *= Math.max(0.25, 1 - v); break;
      case 'A24': agg.aimMoveMult += v; break;
      case 'A25': agg.hipSpreadMult *= Math.max(0.4, 1 - v * 0.45); break;
      case 'A26': agg.weightMult *= Math.max(0.4, 1 - v); break;
      case 'A27': agg.bulletScaleMult += v; break;
      case 'A28': agg.soundRadiusMult *= Math.max(0.35, 1 - v); break;
      case 'A29': agg.vsMilitiaBonus += v; break;
      case 'A30': agg.vsBossEliteBonus += v; break;
      case 'A31': agg.hardenedPenChance = Math.min(0.75, agg.hardenedPenChance + v); break;
      case 'A32': agg.sellValueMult += v; break;

      // 红色负面词条
      case 'A33': agg.damageMult *= Math.max(0.5, 1 - v); break;
      case 'A34':
        agg.hipSpreadMult *= 1 + v;
        agg.aimSpreadMult *= 1 + v;
        break;
      case 'A35': agg.aimSpreadMult *= 1 + v; break;
      case 'A36': agg.hipSpreadMult *= 1 + v; break;
      case 'A37': agg.reloadTimeMult *= 1 + v; break;
      case 'A38': agg.fireRateSpeedMult *= Math.max(0.5, 1 - v); break;
      case 'A39': agg.magSizeMult *= Math.max(0.4, 1 - v); break;
      case 'A40': agg.maxRangeMult *= Math.max(0.4, 1 - v); break;
      case 'A41': agg.falloffStartMult *= Math.max(0.4, 1 - v); break;
      case 'A42': agg.bulletSpeedMult *= Math.max(0.5, 1 - v); break;
      case 'A43': agg.movePenaltyAdd += v; break;
      case 'A44': agg.aimMoveMult *= Math.max(0.5, 1 - v); break;
      case 'A45': agg.armorDmgMult *= Math.max(0.4, 1 - v); break;
      case 'A46': agg.knockbackMult *= Math.max(0.2, 1 - v); break;
      case 'A47': agg.misfireChance = Math.min(0.4, agg.misfireChance + v); break;
      case 'A48': agg.shortLoadRounds += Math.round(v); break;
      case 'A49': agg.soundRadiusMult *= 1 + v; break;
      case 'A50': agg.weightMult *= 1 + v; break;

      // 10 种专属机制
      case 'M1': agg.hasDoubleTrigger = true; break;
      case 'M2': agg.hasSoulRefillBag = true; break;
      case 'M3': agg.hasBleedDot = true; break;
      case 'M4': agg.hasCryoSlow = true; break;
      case 'M5': agg.hasArmorShock = true; break;
      case 'M6': agg.hasRicochetPierce = true; break;
      case 'M7':
        agg.hasBloodSacrifice = true;
        agg.damageMult += 0.42;
        break;
      case 'M8':
        agg.hasOverheatMelt = true;
        agg.fireRateSpeedMult += 0.4;
        agg.armorDmgMult += 0.3;
        break;
      case 'M9': agg.hasExplosiveFuse = true; break;
      case 'M10': agg.hasCursedJam = true; break;
    }
  }

  return agg;
}

/** 将词条的静态数值属性叠加到武器弹道上 */
export function applyAffixesToBallistics<T extends WeaponBallisticsDef>(
  base: T,
  affixes?: WeaponAffixInstance[] | null
): T & { affixesAgg: AggregatedWeaponAffixes } {
  const agg = aggregateWeaponAffixes(affixes);
  const next: T & { affixesAgg: AggregatedWeaponAffixes } = {
    ...base,
    affixesAgg: agg,
  };

  next.damage = Math.max(1, Math.round(next.damage * agg.damageMult));
  if (next.pelletDamage !== undefined) {
    next.pelletDamage = Math.max(1, Math.round(next.pelletDamage * agg.damageMult));
  }
  if (!next.infiniteAmmo && next.magSize > 0) {
    next.magSize = Math.max(1, Math.ceil(next.magSize * agg.magSizeMult));
  }
  next.maxRangeM = Math.max(2, Math.round(next.maxRangeM * agg.maxRangeMult * 10) / 10);
  next.falloffStartM = Math.max(1, Math.round(next.falloffStartM * agg.falloffStartMult * 10) / 10);
  next.falloffMultiplier = Math.min(0.98, next.falloffMultiplier + agg.falloffRetentionAdd);
  next.fireIntervalMs = Math.max(40, Math.round(next.fireIntervalMs / Math.max(0.4, agg.fireRateSpeedMult)));
  next.reloadTimeMs = Math.max(300, Math.round(next.reloadTimeMs * agg.reloadTimeMult));
  next.bulletSpeedMps = Math.max(15, Math.round(next.bulletSpeedMps * agg.bulletSpeedMult));
  next.hipSpread = Math.max(0.01, next.hipSpread * agg.hipSpreadMult);
  next.aimSpread = Math.max(0.005, next.aimSpread * agg.aimSpreadMult);
  next.moveSpeedPenalty = Math.min(0.65, Math.max(0, next.moveSpeedPenalty * agg.movePenaltyMult + agg.movePenaltyAdd));
  next.enemyKnockbackM = Math.max(0, Math.round(next.enemyKnockbackM * agg.knockbackMult * 100) / 100);
  if (agg.hasRicochetPierce) {
    next.piercing = true;
  }

  return next;
}
