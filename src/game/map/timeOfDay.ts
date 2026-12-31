export type TimeOfDayId = 'morning' | 'noon' | 'evening' | 'night';

export interface TimeOfDayPreset {
  id: TimeOfDayId;
  label: string;
  /** Screen-space color tint layer */
  tintHex: number;
  tintAlpha: number;
  /** Optional diagonal directional glow (screen-space gradient) */
  glow?: {
    colorRgba: string;
    fromX: number; // 0..1
    fromY: number; // 0..1
    radius: number; // fraction of diagonal
  };
  /** Edge vignette strength (0 = none, 1 = strong dark corners) */
  vignetteAlpha: number;
  /** Whether to punch a warm tactical spotlight around the player */
  flashlight?: {
    ambientAlpha: number;
    radiusRatio: number; // relative to min(viewW, viewH)
    warmGlowAlpha: number;
  };
}

export const TIME_OF_DAY_ORDER: TimeOfDayId[] = ['morning', 'noon', 'evening', 'night'];

/**
 * 与用户确认的 v2 四时段调色参数（早上/黄昏保持淡透清晰，夜晚带暖光手电聚光圈）。
 */
export const TIME_OF_DAY_PRESETS: Record<TimeOfDayId, TimeOfDayPreset> = {
  morning: {
    id: 'morning',
    label: '早上 · 清冷晨雾',
    tintHex: 0xa0bcd7,
    tintAlpha: 0.11,
    glow: {
      colorRgba: 'rgba(215, 228, 245, 0.12)',
      fromX: 0.15,
      fromY: 0.25,
      radius: 0.72,
    },
    vignetteAlpha: 0.18,
  },
  noon: {
    id: 'noon',
    label: '中午 · 清晰阴天',
    tintHex: 0x32383e,
    tintAlpha: 0.10,
    vignetteAlpha: 0.28,
  },
  evening: {
    id: 'evening',
    label: '黄昏 · 暖橙余晖',
    tintHex: 0x91563a,
    tintAlpha: 0.13,
    glow: {
      colorRgba: 'rgba(255, 165, 78, 0.14)',
      fromX: 0.85,
      fromY: 0.15,
      radius: 0.85,
    },
    vignetteAlpha: 0.36,
  },
  night: {
    id: 'night',
    label: '夜晚 · 潜入手电',
    tintHex: 0x121e34,
    tintAlpha: 0.32,
    vignetteAlpha: 0.42,
    flashlight: {
      ambientAlpha: 0.68,
      radiusRatio: 0.46,
      warmGlowAlpha: 0.14,
    },
  },
};

export function getNextTimeOfDay(current: TimeOfDayId): TimeOfDayId {
  const idx = TIME_OF_DAY_ORDER.indexOf(current);
  return TIME_OF_DAY_ORDER[(idx + 1) % TIME_OF_DAY_ORDER.length];
}
