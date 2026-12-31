import type Phaser from 'phaser';

export const WORLD_FONT_FAMILY = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';

export function getWorldTextResolution(): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(4, Math.max(2, Math.ceil(dpr * 2)));
}

export function worldTextStyle(
  fontSize: string,
  color = '#ffffff',
  strokeThickness = 1.5,
  extra: Partial<Phaser.Types.GameObjects.Text.TextStyle> = {}
): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: WORLD_FONT_FAMILY,
    fontSize,
    fontStyle: 'normal',
    color,
    stroke: '#0b0f14',
    strokeThickness,
    padding: { x: 3, y: 2 },
    resolution: getWorldTextResolution(),
    ...extra,
  };
}
