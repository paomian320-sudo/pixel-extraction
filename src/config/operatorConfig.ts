export interface SkillUpgradeMaterial {
  /** 收藏品 defId（对应 src/data/items.ts） */
  defId: string;
  /** 需要数量 */
  count: number;
}

export type OperatorSkillSlot = 'passive' | 'tactical' | 'ultimate';

export interface OperatorSkillLevels {
  passive: number; // 0..5
  tactical: number; // 0..5
  ultimate: number; // 0..5
}

export const MAX_OPERATOR_SKILL_LEVEL = 5;

export function createDefaultOperatorSkillLevels(): OperatorSkillLevels {
  return { passive: 0, tactical: 0, ultimate: 0 };
}

export interface GenziPassiveLevelDef {
  idleDelayMs: number;
  healIntervalMs: number;
  healAmount: number;
  hpCapRatio: number;
  goldCost: number;
  materials: SkillUpgradeMaterial[];
}

export interface GenziTacticalLevelDef {
  speedBonus: number;
  durationMs: number;
  cooldownMs: number;
  goldCost: number;
  materials: SkillUpgradeMaterial[];
}

export interface GenziUltimateLevelDef {
  durationMs: number;
  cooldownMs: number;
  ammoTier: 1 | 2 | 3 | 4 | 5 | 6;
  goldCost: number;
  materials: SkillUpgradeMaterial[];
}

export interface GenziOperatorConfig {
  /** 招募价格（金币） */
  recruitCost: number;
  /** 基础（0/5）被动参数 */
  passiveIdleDelayMs: number;
  passiveHealIntervalMs: number;
  passiveHealAmount: number;
  passiveHpCapRatio: number;
  /** 基础（0/5）小技能参数 */
  tacticalCooldownMs: number;
  tacticalDurationMs: number;
  tacticalSpeedBonus: number;
  /** 基础（0/5）大招参数 */
  ultimateCooldownMs: number;
  ultimateDurationMs: number;
  ultimateAmmoTier: 1 | 2 | 3 | 4 | 5 | 6;
  /** 5 段技能升级表（索引 0 = 升至 1/5，索引 4 = 升至 5/5；素材已整体提升 2 档，封顶红后叠加同级素材） */
  passiveUpgrades: GenziPassiveLevelDef[];
  tacticalUpgrades: GenziTacticalLevelDef[];
  ultimateUpgrades: GenziUltimateLevelDef[];
}

export const GENZI_OPERATOR_CONFIG: GenziOperatorConfig = {
  recruitCost: 50000,
  passiveIdleDelayMs: 5000,
  passiveHealIntervalMs: 500,
  passiveHealAmount: 1,
  passiveHpCapRatio: 0.5,
  tacticalCooldownMs: 15000,
  tacticalDurationMs: 5000,
  tacticalSpeedBonus: 0.2,
  ultimateCooldownMs: 50000,
  ultimateDurationMs: 10000,
  ultimateAmmoTier: 2,

  // 被动「根之呼吸」升级（原 绿/绿/蓝/紫/金 → 提升2档为 紫/紫/金/红/双红）
  passiveUpgrades: [
    {
      idleDelayMs: 4500,
      healIntervalMs: 500,
      healAmount: 1,
      hpCapRatio: 0.55,
      goldCost: 10000,
      materials: [{ defId: 'loot_intel', count: 1 }],
    },
    {
      idleDelayMs: 4000,
      healIntervalMs: 500,
      healAmount: 1,
      hpCapRatio: 0.6,
      goldCost: 20000,
      materials: [{ defId: 'loot_sat_phone', count: 1 }],
    },
    {
      idleDelayMs: 3500,
      healIntervalMs: 500,
      healAmount: 2,
      hpCapRatio: 0.65,
      goldCost: 35000,
      materials: [{ defId: 'loot_gpu', count: 1 }],
    },
    {
      idleDelayMs: 3000,
      healIntervalMs: 500,
      healAmount: 2,
      hpCapRatio: 0.7,
      goldCost: 55000,
      materials: [{ defId: 'loot_heart_of_africa', count: 1 }],
    },
    {
      idleDelayMs: 2500,
      healIntervalMs: 500,
      healAmount: 3,
      hpCapRatio: 0.8,
      goldCost: 85000,
      materials: [
        { defId: 'loot_quantum_terminal', count: 1 },
        { defId: 'loot_heart_of_africa', count: 1 },
      ],
    },
  ],

  // 小技能 Q「根之隐忍」升级（原 绿/蓝/蓝/紫/金 → 提升2档为 紫/金/金/红/双红）
  tacticalUpgrades: [
    {
      speedBonus: 0.24,
      durationMs: 5000,
      cooldownMs: 14000,
      goldCost: 12000,
      materials: [{ defId: 'loot_surveyor', count: 1 }],
    },
    {
      speedBonus: 0.28,
      durationMs: 5500,
      cooldownMs: 13000,
      goldCost: 24000,
      materials: [{ defId: 'loot_mandel_cpu', count: 1 }],
    },
    {
      speedBonus: 0.32,
      durationMs: 6000,
      cooldownMs: 12000,
      goldCost: 40000,
      materials: [{ defId: 'loot_gold_bar', count: 1 }],
    },
    {
      speedBonus: 0.36,
      durationMs: 6500,
      cooldownMs: 11000,
      goldCost: 65000,
      materials: [{ defId: 'loot_quantum_terminal', count: 1 }],
    },
    {
      speedBonus: 0.42,
      durationMs: 7500,
      cooldownMs: 10000,
      goldCost: 95000,
      materials: [
        { defId: 'loot_golden_rifle', count: 1 },
        { defId: 'loot_quantum_terminal', count: 1 },
      ],
    },
  ],

  // 大招 X「根之愤怒」升级（原 蓝/紫/金/金/红 → 提升2档为 金/红/双红/双红/三红）
  ultimateUpgrades: [
    {
      durationMs: 11000,
      cooldownMs: 47000,
      ammoTier: 2,
      goldCost: 20000,
      materials: [{ defId: 'loot_medal_box', count: 1 }],
    },
    {
      durationMs: 12000,
      cooldownMs: 44000,
      ammoTier: 2,
      goldCost: 35000,
      materials: [{ defId: 'loot_golden_rifle', count: 1 }],
    },
    {
      durationMs: 13000,
      cooldownMs: 41000,
      ammoTier: 3,
      goldCost: 60000,
      materials: [
        { defId: 'loot_heart_of_africa', count: 1 },
        { defId: 'loot_quantum_terminal', count: 1 },
      ],
    },
    {
      durationMs: 14000,
      cooldownMs: 38000,
      ammoTier: 3,
      goldCost: 95000,
      materials: [
        { defId: 'loot_golden_rifle', count: 1 },
        { defId: 'loot_heart_of_africa', count: 1 },
      ],
    },
    {
      durationMs: 16000,
      cooldownMs: 35000,
      ammoTier: 4,
      goldCost: 150000,
      materials: [
        { defId: 'loot_heart_of_africa', count: 1 },
        { defId: 'loot_quantum_terminal', count: 1 },
        { defId: 'loot_golden_rifle', count: 1 },
      ],
    },
  ],
};

export interface GenziEffectiveStats {
  passiveIdleDelayMs: number;
  passiveHealIntervalMs: number;
  passiveHealAmount: number;
  passiveHpCapRatio: number;
  tacticalCooldownMs: number;
  tacticalDurationMs: number;
  tacticalSpeedBonus: number;
  ultimateCooldownMs: number;
  ultimateDurationMs: number;
  ultimateAmmoTier: 1 | 2 | 3 | 4 | 5 | 6;
}

export function getGenziEffectiveStats(levels?: Partial<OperatorSkillLevels> | null): GenziEffectiveStats {
  const cfg = GENZI_OPERATOR_CONFIG;
  const pLv = Math.max(0, Math.min(MAX_OPERATOR_SKILL_LEVEL, levels?.passive ?? 0));
  const tLv = Math.max(0, Math.min(MAX_OPERATOR_SKILL_LEVEL, levels?.tactical ?? 0));
  const uLv = Math.max(0, Math.min(MAX_OPERATOR_SKILL_LEVEL, levels?.ultimate ?? 0));
  const pDef = pLv > 0 ? cfg.passiveUpgrades[pLv - 1] : null;
  const tDef = tLv > 0 ? cfg.tacticalUpgrades[tLv - 1] : null;
  const uDef = uLv > 0 ? cfg.ultimateUpgrades[uLv - 1] : null;
  return {
    passiveIdleDelayMs: pDef?.idleDelayMs ?? cfg.passiveIdleDelayMs,
    passiveHealIntervalMs: pDef?.healIntervalMs ?? cfg.passiveHealIntervalMs,
    passiveHealAmount: pDef?.healAmount ?? cfg.passiveHealAmount,
    passiveHpCapRatio: pDef?.hpCapRatio ?? cfg.passiveHpCapRatio,
    tacticalCooldownMs: tDef?.cooldownMs ?? cfg.tacticalCooldownMs,
    tacticalDurationMs: tDef?.durationMs ?? cfg.tacticalDurationMs,
    tacticalSpeedBonus: tDef?.speedBonus ?? cfg.tacticalSpeedBonus,
    ultimateCooldownMs: uDef?.cooldownMs ?? cfg.ultimateCooldownMs,
    ultimateDurationMs: uDef?.durationMs ?? cfg.ultimateDurationMs,
    ultimateAmmoTier: uDef?.ammoTier ?? cfg.ultimateAmmoTier,
  };
}
