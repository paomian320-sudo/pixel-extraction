import type { PlacedProp } from './mapCatalog';

export interface MeStampTile {
  dx: number;
  dy: number;
  key: string;
}

export interface MeStampProp {
  parentIndex?: number;
  key: string;
  /** Cell offset from stamp top-left origin */
  dx: number;
  dy: number;
  hitboxW: number;
  hitboxH: number;
  isGround?: boolean;
  isLowCover?: boolean;
}

export interface MeStampDef {
  id: string;
  label: string;
  desc: string;
  wCells: number;
  hCells: number;
  tiles: MeStampTile[];
  props: MeStampProp[];
  /** 拆分后的二级小预设列表（大预设专用） */
  children?: MeStampDef[];
  isCustom?: boolean;
}

const CUSTOM_STAMPS_KEY = 'me_custom_stamps_v1';

export function loadCustomStamps(): MeStampDef[] {
  try {
    const raw = localStorage.getItem(CUSTOM_STAMPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomStamps(list: MeStampDef[]): void {
  try {
    localStorage.setItem(CUSTOM_STAMPS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * 预置整组预设已全部清空，仅保留「框选画布存为自定义预设」功能。
 * 完整场景请直接使用顶部「Tiled 底图」载入 .tmj 地图。
 */
export const ME_SHOWCASE_STAMPS: MeStampDef[] = [];

export function stampToPlacedProps(stamp: MeStampDef, originGx: number, originGy: number, tileSize: number): PlacedProp[] {
  const now = crypto.randomUUID?.() ?? `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  return stamp.props.map((p, idx) => ({
    id: `st_${now}_${idx}`,
    attachedTo: p.parentIndex != null && stamp.props[p.parentIndex] ? `st_${now}_${p.parentIndex}` : undefined,
    key: p.key,
    x: (originGx + p.dx) * tileSize,
    y: (originGy + p.dy) * tileSize,
    hitboxW: p.hitboxW,
    hitboxH: p.hitboxH,
    isGround: p.isGround,
    isLowCover: p.isLowCover,
  }));
}
