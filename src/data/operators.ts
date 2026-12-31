import { GENZI_OPERATOR_CONFIG } from '@/config/operatorConfig';

export type OperatorId = 'default' | 'genzi';

export interface OperatorDef {
  id: OperatorId;
  name: string;
  title: string;
  avatarSrc: string;
  sheetKey: string;
  sheetSrc: string;
  /** UI 纸娃娃单帧正面立绘（96x96 透明 PNG） */
  standSrc?: string;
  walkAnimKey: string;
  recruitCost: number;
  isDefault?: boolean;
  passive?: {
    name: string;
    desc: string;
  };
  tactical?: {
    key: 'Q';
    name: string;
    desc: string;
    cooldownMs: number;
    durationMs: number;
  };
  ultimate?: {
    key: 'X';
    name: string;
    desc: string;
    cooldownMs: number;
    durationMs: number;
  };
}

export const OPERATOR_CATALOG: OperatorDef[] = [
  {
    id: 'default',
    name: '特勤干员',
    title: '废土幸存者 // 通用',
    avatarSrc: '/assets/characters/limezu/avatar_scout_1.png',
    sheetKey: 'limezu_scout_1',
    sheetSrc: '/assets/characters/limezu/limezu_scout_1_sheet.png',
    standSrc: '/assets/characters/limezu/stand_scout_1.png',
    walkAnimKey: 'limezu_scout_1_walk_down',
    recruitCost: 0,
    isDefault: true,
  },
  {
    id: 'genzi',
    name: '根子',
    title: '隐忍突击手 // 专属',
    avatarSrc: '/assets/characters/limezu/avatar_soldier_1.png',
    sheetKey: 'limezu_soldier_1',
    sheetSrc: '/assets/characters/limezu/custom_soldier_01.png',
    standSrc: '/assets/characters/limezu/stand_soldier_1.png',
    walkAnimKey: 'limezu_soldier_1_walk_down',
    recruitCost: GENZI_OPERATOR_CONFIG.recruitCost,
    passive: {
      name: '根之呼吸',
      desc: `站立不动 ${GENZI_OPERATOR_CONFIG.passiveIdleDelayMs / 1000}s 后，每 ${GENZI_OPERATOR_CONFIG.passiveHealIntervalMs / 1000}s 回复 ${GENZI_OPERATOR_CONFIG.passiveHealAmount} 点生命，恢复至 ${Math.round(GENZI_OPERATOR_CONFIG.passiveHpCapRatio * 100)}% 停下（受击或移动中断）。`,
    },
    tactical: {
      key: 'Q',
      name: '根之隐忍',
      desc: `移动速度 +${Math.round(GENZI_OPERATOR_CONFIG.tacticalSpeedBonus * 100)}%，持续 ${GENZI_OPERATOR_CONFIG.tacticalDurationMs / 1000}s。`,
      cooldownMs: GENZI_OPERATOR_CONFIG.tacticalCooldownMs,
      durationMs: GENZI_OPERATOR_CONFIG.tacticalDurationMs,
    },
    ultimate: {
      key: 'X',
      name: '根之愤怒',
      desc: `持续 ${GENZI_OPERATOR_CONFIG.ultimateDurationMs / 1000}s：无限射击不消耗弹匣与备弹（强制 ${GENZI_OPERATOR_CONFIG.ultimateAmmoTier} 级弹）。`,
      cooldownMs: GENZI_OPERATOR_CONFIG.ultimateCooldownMs,
      durationMs: GENZI_OPERATOR_CONFIG.ultimateDurationMs,
    },
  },
];

export function getOperatorDef(id: string | undefined | null): OperatorDef {
  return OPERATOR_CATALOG.find((o) => o.id === id) ?? OPERATOR_CATALOG[0];
}
