import { getMeleeTexturePath, MELEE_WEAPON_SPECS } from './meleeWeapons';

/**
 * Domin Dev Free Pixel Melee Weapon Pack（全部 50 把已正式启用并上架黑市商人）。
 * 源目录：E:\shucaibao\FreePixelMeleeWeaponPack
 * 手持预览：/melee-showcase.html
 * 创意设计表：/melee-design-showcase.html
 */

export interface MeleeLibraryEntry {
  id: number;
  name: string;
  previewSrc: string;
  flipY?: boolean;
  enabled?: boolean;
  itemId?: string;
}

export const MELEE_LIBRARY: MeleeLibraryEntry[] = MELEE_WEAPON_SPECS.map((s) => ({
  id: s.libId,
  name: s.name,
  previewSrc: getMeleeTexturePath(s),
  flipY: false,
  enabled: true,
  itemId: s.id,
}));
