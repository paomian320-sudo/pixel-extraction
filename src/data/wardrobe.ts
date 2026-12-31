import Phaser from 'phaser';

export type WardrobeCategory = 'body' | 'eyes' | 'hair' | 'outfit' | 'accessories';

export interface WardrobeOption {
  id: string;
  label: string;
  url: string;
}

export interface WardrobeSelection {
  enabled: boolean;
  body: string;
  eyes: string;
  hair: string;
  outfit: string;
  accessories: string[];
}

export const WARDROBE_STORAGE_KEY = 'infinite_dungeon_wardrobe_v1';
export const WARDROBE_TEXTURE_KEY = 'limezu_custom_wardrobe';

export const WARDROBE_BODIES: WardrobeOption[] = [
  { id: 'body_01', label: '浅肤色', url: '/assets/characters/limezu/wardrobe/bodies/body_01.png' },
  { id: 'body_02', label: '暖肤色', url: '/assets/characters/limezu/wardrobe/bodies/body_02.png' },
  { id: 'body_03', label: '小麦色', url: '/assets/characters/limezu/wardrobe/bodies/body_03.png' },
  { id: 'body_04', label: '深肤色', url: '/assets/characters/limezu/wardrobe/bodies/body_04.png' },
];

export const WARDROBE_EYES: WardrobeOption[] = [
  { id: 'eyes_01', label: '深棕瞳', url: '/assets/characters/limezu/wardrobe/eyes/eyes_01.png' },
  { id: 'eyes_02', label: '琥珀瞳', url: '/assets/characters/limezu/wardrobe/eyes/eyes_02.png' },
  { id: 'eyes_03', label: '冰蓝瞳', url: '/assets/characters/limezu/wardrobe/eyes/eyes_03.png' },
  { id: 'eyes_04', label: '翠绿瞳', url: '/assets/characters/limezu/wardrobe/eyes/eyes_04.png' },
];

export const WARDROBE_HAIR: WardrobeOption[] = [
  { id: 'hair_01', label: '短碎发 A', url: '/assets/characters/limezu/wardrobe/hair/hair_01.png' },
  { id: 'hair_02', label: '短碎发 B', url: '/assets/characters/limezu/wardrobe/hair/hair_02.png' },
  { id: 'hair_03', label: '短碎发 C', url: '/assets/characters/limezu/wardrobe/hair/hair_03.png' },
  { id: 'hair_04', label: '干练偏分 A', url: '/assets/characters/limezu/wardrobe/hair/hair_04.png' },
  { id: 'hair_05', label: '干练偏分 B', url: '/assets/characters/limezu/wardrobe/hair/hair_05.png' },
  { id: 'hair_06', label: '蓬松短发', url: '/assets/characters/limezu/wardrobe/hair/hair_06.png' },
  { id: 'hair_07', label: '层次中发', url: '/assets/characters/limezu/wardrobe/hair/hair_07.png' },
  { id: 'hair_08', label: '长发披肩', url: '/assets/characters/limezu/wardrobe/hair/hair_08.png' },
];

export const WARDROBE_OUTFITS: WardrobeOption[] = [
  { id: 'outfit_01', label: '便装夹克 A', url: '/assets/characters/limezu/wardrobe/outfits/outfit_01.png' },
  { id: 'outfit_02', label: '便装夹克 B', url: '/assets/characters/limezu/wardrobe/outfits/outfit_02.png' },
  { id: 'outfit_03', label: '便装夹克 C', url: '/assets/characters/limezu/wardrobe/outfits/outfit_03.png' },
  { id: 'outfit_04', label: '运动外套 A', url: '/assets/characters/limezu/wardrobe/outfits/outfit_04.png' },
  { id: 'outfit_05', label: '运动外套 B', url: '/assets/characters/limezu/wardrobe/outfits/outfit_05.png' },
  { id: 'outfit_06', label: '休闲卫衣', url: '/assets/characters/limezu/wardrobe/outfits/outfit_06.png' },
  { id: 'outfit_07', label: '风衣套装', url: '/assets/characters/limezu/wardrobe/outfits/outfit_07.png' },
  { id: 'outfit_08', label: '衬衫西裤', url: '/assets/characters/limezu/wardrobe/outfits/outfit_08.png' },
  { id: 'outfit_09', label: '工装制服', url: '/assets/characters/limezu/wardrobe/outfits/outfit_09.png' },
  { id: 'outfit_10', label: '特勤便服', url: '/assets/characters/limezu/wardrobe/outfits/outfit_10.png' },
];

export const WARDROBE_ACCESSORIES: WardrobeOption[] = [
  { id: 'acc_backpack', label: '露营背包', url: '/assets/characters/limezu/wardrobe/accessories/acc_backpack.png' },
  { id: 'acc_snapback_1', label: '棒球帽 A', url: '/assets/characters/limezu/wardrobe/accessories/acc_snapback_1.png' },
  { id: 'acc_snapback_2', label: '棒球帽 B', url: '/assets/characters/limezu/wardrobe/accessories/acc_snapback_2.png' },
  { id: 'acc_beanie_1', label: '毛线帽 A', url: '/assets/characters/limezu/wardrobe/accessories/acc_beanie_1.png' },
  { id: 'acc_beanie_2', label: '毛线帽 B', url: '/assets/characters/limezu/wardrobe/accessories/acc_beanie_2.png' },
  { id: 'acc_police_hat', label: '巡警帽', url: '/assets/characters/limezu/wardrobe/accessories/acc_police_hat.png' },
  { id: 'acc_detective_hat', label: '侦探帽', url: '/assets/characters/limezu/wardrobe/accessories/acc_detective_hat.png' },
  { id: 'acc_balaclava', label: '战术头套', url: '/assets/characters/limezu/wardrobe/accessories/acc_balaclava.png' },
  { id: 'acc_glasses', label: '眼镜', url: '/assets/characters/limezu/wardrobe/accessories/acc_glasses.png' },
  { id: 'acc_mask', label: '防护口罩', url: '/assets/characters/limezu/wardrobe/accessories/acc_mask.png' },
];

export const DEFAULT_WARDROBE: WardrobeSelection = {
  enabled: true,
  body: 'body_02',
  eyes: 'eyes_01',
  hair: 'hair_01',
  outfit: 'outfit_04',
  accessories: ['acc_snapback_2'],
};

const imageCache = new Map<string, Promise<HTMLImageElement>>();

function loadImg(url: string): Promise<HTMLImageElement> {
  const existing = imageCache.get(url);
  if (existing) return existing;
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
  imageCache.set(url, p);
  return p;
}

export function loadSavedWardrobe(): WardrobeSelection {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_WARDROBE, accessories: [...DEFAULT_WARDROBE.accessories] };
  try {
    const raw = localStorage.getItem(WARDROBE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WARDROBE, accessories: [...DEFAULT_WARDROBE.accessories] };
    const parsed = JSON.parse(raw) as Partial<WardrobeSelection>;
    return {
      enabled: Boolean(parsed.enabled),
      body: WARDROBE_BODIES.some((o) => o.id === parsed.body) ? (parsed.body as string) : DEFAULT_WARDROBE.body,
      eyes: WARDROBE_EYES.some((o) => o.id === parsed.eyes) ? (parsed.eyes as string) : DEFAULT_WARDROBE.eyes,
      hair: WARDROBE_HAIR.some((o) => o.id === parsed.hair) ? (parsed.hair as string) : DEFAULT_WARDROBE.hair,
      outfit: WARDROBE_OUTFITS.some((o) => o.id === parsed.outfit) ? (parsed.outfit as string) : DEFAULT_WARDROBE.outfit,
      accessories: Array.isArray(parsed.accessories)
        ? parsed.accessories.filter((id) => WARDROBE_ACCESSORIES.some((o) => o.id === id))
        : [],
    };
  } catch {
    return { ...DEFAULT_WARDROBE, accessories: [...DEFAULT_WARDROBE.accessories] };
  }
}

export function saveWardrobe(sel: WardrobeSelection): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(WARDROBE_STORAGE_KEY, JSON.stringify(sel));
  } catch {
    // ignore quota errors
  }
}

export function getLayerUrls(sel: WardrobeSelection): string[] {
  const urls: string[] = [];
  const push = (list: WardrobeOption[], id: string) => {
    const found = list.find((o) => o.id === id);
    if (found) urls.push(found.url);
  };
  push(WARDROBE_BODIES, sel.body);
  push(WARDROBE_EYES, sel.eyes);
  push(WARDROBE_OUTFITS, sel.outfit);
  push(WARDROBE_HAIR, sel.hair);
  for (const id of sel.accessories) {
    push(WARDROBE_ACCESSORIES, id);
  }
  return urls;
}

/** 将所选原生 LimeZu 分层合成为标准 768×192 精灵表（32×64 单帧） */
export async function compositeWardrobeToCanvas(sel: WardrobeSelection): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const imgs = await Promise.all(getLayerUrls(sel).map((u) => loadImg(u)));
  for (const img of imgs) {
    ctx.drawImage(img, 0, 0, 768, 192, 0, 0, 768, 192);
  }
  return canvas;
}

/** 将合成好的换装精灵表注入 Phaser 纹理系统并返回 textureKey */
export async function applyWardrobeTextureToScene(
  scene: Phaser.Scene,
  sel: WardrobeSelection
): Promise<string | null> {
  if (!sel.enabled) return null;
  try {
    const canvas = await compositeWardrobeToCanvas(sel);
    if (scene.textures.exists(WARDROBE_TEXTURE_KEY)) {
      scene.textures.remove(WARDROBE_TEXTURE_KEY);
    }
    scene.textures.addSpriteSheet(WARDROBE_TEXTURE_KEY, canvas as unknown as HTMLImageElement, {
      frameWidth: 32,
      frameHeight: 64,
    });
    return WARDROBE_TEXTURE_KEY;
  } catch (err) {
    console.warn('[Wardrobe] 合成外观贴图失败:', err);
    return null;
  }
}
