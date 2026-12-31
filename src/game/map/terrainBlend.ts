export type TerrainEdgeStyle = 'soft' | 'hard';

export interface TerrainLayerMeta {
  /** 渲染层级（越高越会自然覆盖/溢出到低层级相邻格边缘） */
  priority: number;
  /** soft = 像素抖动自然过渡（泥土/草地/碎石）；hard = 破损水泥/硬边压边 */
  edgeStyle: TerrainEdgeStyle;
}

/** AoE2 式地形优先级表（新增地形未登记时默认按 L0 软边处理） */
export const TERRAIN_LAYER_META: Record<string, TerrainLayerMeta> = {
  // 软边自然地表：严格递增层级，保证任意两种土壤/草地/碎石之间都能相互柔和过渡，绝不出现直角阶梯
  tile_wasteland_dirt: { priority: 0, edgeStyle: 'soft' },
  tile_wasteland_dirt_dry: { priority: 1, edgeStyle: 'soft' },
  tile_desert_cracked: { priority: 2, edgeStyle: 'soft' },
  tile_dirt_grass: { priority: 3, edgeStyle: 'soft' },
  tile_wasteland_grass: { priority: 4, edgeStyle: 'soft' },
  tile_dirt_gravel: { priority: 5, edgeStyle: 'soft' },
  tile_scorched_earth: { priority: 6, edgeStyle: 'soft' },
  // 硬边人造/铺装地表
  tile_curb_dirt: { priority: 7, edgeStyle: 'hard' },
  tile_dirt_concrete_edge: { priority: 7, edgeStyle: 'hard' },
  tile_concrete_cracked: { priority: 8, edgeStyle: 'hard' },
  tile_concrete_weathered: { priority: 9, edgeStyle: 'hard' },
  tile_concrete_dark: { priority: 10, edgeStyle: 'hard' },
  tile_warehouse_floor: { priority: 11, edgeStyle: 'hard' },
  tile_broken_tile: { priority: 11, edgeStyle: 'hard' },
  tile_office_floor: { priority: 11, edgeStyle: 'hard' },
  tile_metal_grate: { priority: 11, edgeStyle: 'hard' },
  tile_asphalt: { priority: 12, edgeStyle: 'hard' },
  tile_asphalt_line_h: { priority: 12, edgeStyle: 'hard' },
  tile_asphalt_line_v: { priority: 12, edgeStyle: 'hard' },
  tile_asphalt_crosswalk: { priority: 12, edgeStyle: 'hard' },
  tile_warehouse_hazard: { priority: 13, edgeStyle: 'hard' },
};

const DEFAULT_META: TerrainLayerMeta = { priority: 0, edgeStyle: 'soft' };

const DEFAULT_ME_GROUND = 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22';

export function parseTileKey(raw: string | undefined): { baseKey: string; rotDeg: number } {
  if (!raw) return { baseKey: DEFAULT_ME_GROUND, rotDeg: 0 };
  const idx = raw.indexOf('@');
  if (idx === -1) return { baseKey: raw, rotDeg: 0 };
  const baseKey = raw.slice(0, idx) || DEFAULT_ME_GROUND;
  const deg = Number(raw.slice(idx + 1));
  const rotDeg = deg === 90 || deg === 180 || deg === 270 ? deg : 0;
  return { baseKey, rotDeg };
}

export function drawRotatedImage(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  x: number,
  y: number,
  size: number,
  rotDeg: number
): void {
  if (!rotDeg) {
    ctx.drawImage(img, x, y, size, size);
    return;
  }
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
}

export function getTerrainMeta(tileKey: string): TerrainLayerMeta {
  return TERRAIN_LAYER_META[parseTileKey(tileKey).baseKey] ?? DEFAULT_META;
}

type BlendDir = 'n' | 'e' | 's' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const MASK_CACHE = new Map<string, HTMLCanvasElement>();
let scratchCanvas: HTMLCanvasElement | null = null;

function hash2D(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function getScratch(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  if (!scratchCanvas || scratchCanvas.width !== size || scratchCanvas.height !== size) {
    scratchCanvas = document.createElement('canvas');
    scratchCanvas.width = size;
    scratchCanvas.height = size;
  }
  const ctx = scratchCanvas.getContext('2d')!;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, size, size);
  return [scratchCanvas, ctx];
}

/** 生成带像素噪点抖动的方向遮罩（按 variant 缓存，避免每帧重算） */
function getEdgeMask(size: number, dir: BlendDir, style: TerrainEdgeStyle, variant: number): HTMLCanvasElement {
  const key = `${size}_${dir}_${style}_${variant}`;
  const cached = MASK_CACHE.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const reach = style === 'soft' ? size * 0.44 : size * 0.22;
  const cornerReach = style === 'soft' ? size * 0.42 : size * 0.24;
  const stepPx = 1;
  const seed = variant * 131 + dir.charCodeAt(0) * 17 + (dir.charCodeAt(1) || 0) * 31;

  for (let y = 0; y < size; y += stepPx) {
    for (let x = 0; x < size; x += stepPx) {
      let dist = size;
      if (dir === 'n') dist = y;
      else if (dir === 's') dist = size - 1 - y;
      else if (dir === 'w') dist = x;
      else if (dir === 'e') dist = size - 1 - x;
      else if (dir === 'nw') dist = Math.hypot(x, y);
      else if (dir === 'ne') dist = Math.hypot(size - 1 - x, y);
      else if (dir === 'sw') dist = Math.hypot(x, size - 1 - y);
      else if (dir === 'se') dist = Math.hypot(size - 1 - x, size - 1 - y);

      const isCorner = dir.length === 2;
      const limit = isCorner ? cornerReach : reach;
      if (dist > limit + 8) continue;

      const along = isCorner ? dist : dir === 'n' || dir === 's' ? x : y;
      const wave =
        Math.sin(along * 0.14 + variant * 1.9) * (style === 'soft' ? 5.5 : 2.8) +
        Math.cos(along * 0.31 - variant * 1.3) * (style === 'soft' ? 2.4 : 1.4);
      const noise = (hash2D(x >> 1, y >> 1, seed) - 0.5) * (style === 'soft' ? 16 : 7.5);
      const t = (dist + wave + noise) / limit;

      let alpha = 0;
      if (style === 'soft') {
        if (t < 0.38) alpha = 255;
        else if (t < 0.88) {
          const fade = 1 - (t - 0.38) / 0.50;
          alpha = hash2D(x, y, seed + 7) < fade * fade ? 255 : Math.round(fade * 90);
        }
      } else {
        // 硬边：破损锯齿边缘 + 极轻微扬尘过渡
        if (t < 0.68) alpha = 255;
        else if (t < 0.94 && hash2D(x >> 1, y >> 1, seed + 13) > 0.45) alpha = 235;
      }

      if (alpha === 0) continue;
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = alpha;
    }
  }
  ctx.putImageData(img, 0, 0);
  MASK_CACHE.set(key, canvas);
  return canvas;
}

const DIRS: { dir: BlendDir; dx: number; dy: number }[] = [
  { dir: 'n', dx: 0, dy: -1 },
  { dir: 'e', dx: 1, dy: 0 },
  { dir: 's', dx: 0, dy: 1 },
  { dir: 'w', dx: -1, dy: 0 },
  { dir: 'nw', dx: -1, dy: -1 },
  { dir: 'ne', dx: 1, dy: -1 },
  { dir: 'sw', dx: -1, dy: 1 },
  { dir: 'se', dx: 1, dy: 1 },
];

const ROAD_TILE_KEYS = new Set([
  'tile_asphalt',
  'tile_asphalt_line_h',
  'tile_asphalt_line_v',
  'tile_asphalt_crosswalk',
]);

const SIDEWALK_CURB_KEYS = new Set([
  'tile_concrete_cracked',
  'tile_concrete_weathered',
  'tile_concrete_dark',
  'tile_warehouse_floor',
  'tile_office_floor',
  'tile_broken_tile',
]);

/**
 * 柏油路面与混凝土/人行道相邻时，自动在道路一侧绘制灰冷路缘石与排水暗沟阴影
 * （类似《帝国时代 2》/《僵毁》自动边缘，拐角自动闭环，无需手动拼转角地砖）。
 */
function drawAutoRoadCurb(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  tileSize: number,
  getKeyAt: (nx: number, ny: number) => string | undefined
): void {
  const isSidewalk = (nx: number, ny: number): boolean => {
    const k = getKeyAt(nx, ny);
    return k ? SIDEWALK_CURB_KEYS.has(parseTileKey(k).baseKey) : false;
  };

  const n = isSidewalk(gx, gy - 1);
  const e = isSidewalk(gx + 1, gy);
  const s = isSidewalk(gx, gy + 1);
  const w = isSidewalk(gx - 1, gy);
  const nw = isSidewalk(gx - 1, gy - 1);
  const ne = isSidewalk(gx + 1, gy - 1);
  const sw = isSidewalk(gx - 1, gy + 1);
  const se = isSidewalk(gx + 1, gy + 1);

  if (!n && !e && !s && !w && !nw && !ne && !sw && !se) return;

  const px = gx * tileSize;
  const py = gy * tileSize;
  const cw = Math.max(4, Math.round(tileSize * 0.085)); // ~5px 路缘石
  const gw = Math.max(4, Math.round(tileSize * 0.095)); // ~6px 暗沟阴影
  const seg = Math.max(12, Math.round(tileSize / 4));

  ctx.save();

  // 1) 排水暗沟软阴影（贴在道路一侧，先画避免盖住路缘石高光）
  if (n) {
    const grad = ctx.createLinearGradient(0, py + cw, 0, py + cw + gw);
    grad.addColorStop(0, 'rgba(18, 20, 24, 0.56)');
    grad.addColorStop(1, 'rgba(18, 20, 24, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py + cw, tileSize, gw);
  }
  if (s) {
    const grad = ctx.createLinearGradient(0, py + tileSize - cw, 0, py + tileSize - cw - gw);
    grad.addColorStop(0, 'rgba(18, 20, 24, 0.45)');
    grad.addColorStop(1, 'rgba(18, 20, 24, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py + tileSize - cw - gw, tileSize, gw);
  }
  if (w) {
    const grad = ctx.createLinearGradient(px + cw, 0, px + cw + gw, 0);
    grad.addColorStop(0, 'rgba(18, 20, 24, 0.48)');
    grad.addColorStop(1, 'rgba(18, 20, 24, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px + cw, py, gw, tileSize);
  }
  if (e) {
    const grad = ctx.createLinearGradient(px + tileSize - cw, 0, px + tileSize - cw - gw, 0);
    grad.addColorStop(0, 'rgba(18, 20, 24, 0.42)');
    grad.addColorStop(1, 'rgba(18, 20, 24, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px + tileSize - cw - gw, py, gw, tileSize);
  }

  // 2) 灰冷路缘石本体（顶边浅灰高光 + 侧面冷灰 + 外沿暗缝）
  const drawSeamTicksH = (y0: number) => {
    ctx.fillStyle = 'rgba(42, 46, 52, 0.65)';
    for (let x = seg; x < tileSize; x += seg) {
      ctx.fillRect(px + x, y0, 1, cw);
    }
  };
  const drawSeamTicksV = (x0: number) => {
    ctx.fillStyle = 'rgba(42, 46, 52, 0.65)';
    for (let y = seg; y < tileSize; y += seg) {
      ctx.fillRect(x0, py + y, cw, 1);
    }
  };

  if (n) {
    ctx.fillStyle = '#737980';
    ctx.fillRect(px, py, tileSize, cw);
    ctx.fillStyle = '#9aa1a8';
    ctx.fillRect(px, py, tileSize, 1);
    ctx.fillStyle = '#4f555c';
    ctx.fillRect(px, py + cw - 2, tileSize, 2);
    ctx.fillStyle = '#25292e';
    ctx.fillRect(px, py + cw - 1, tileSize, 1);
    drawSeamTicksH(py);
  }
  if (s) {
    ctx.fillStyle = '#6f757c';
    ctx.fillRect(px, py + tileSize - cw, tileSize, cw);
    ctx.fillStyle = '#9aa1a8';
    ctx.fillRect(px, py + tileSize - cw + 1, tileSize, 1);
    ctx.fillStyle = '#25292e';
    ctx.fillRect(px, py + tileSize - cw, tileSize, 1);
    drawSeamTicksH(py + tileSize - cw);
  }
  if (w) {
    ctx.fillStyle = '#737980';
    ctx.fillRect(px, py, cw, tileSize);
    ctx.fillStyle = '#9aa1a8';
    ctx.fillRect(px, py, 1, tileSize);
    ctx.fillStyle = '#4f555c';
    ctx.fillRect(px + cw - 2, py, 2, tileSize);
    ctx.fillStyle = '#25292e';
    ctx.fillRect(px + cw - 1, py, 1, tileSize);
    drawSeamTicksV(px);
  }
  if (e) {
    ctx.fillStyle = '#6f757c';
    ctx.fillRect(px + tileSize - cw, py, cw, tileSize);
    ctx.fillStyle = '#9aa1a8';
    ctx.fillRect(px + tileSize - cw + 1, py, 1, tileSize);
    ctx.fillStyle = '#25292e';
    ctx.fillRect(px + tileSize - cw, py, 1, tileSize);
    drawSeamTicksV(px + tileSize - cw);
  }

  // 3) 对角外转角补块（L 形街角自动闭合）
  const drawOuterCorner = (cx: number, cy: number) => {
    ctx.fillStyle = 'rgba(18, 20, 24, 0.35)';
    ctx.fillRect(cx - 1, cy - 1, cw + 2, cw + 2);
    ctx.fillStyle = '#737980';
    ctx.fillRect(cx, cy, cw, cw);
    ctx.fillStyle = '#9aa1a8';
    ctx.fillRect(cx, cy, cw, 1);
    ctx.fillStyle = '#25292e';
    ctx.fillRect(cx + cw - 1, cy, 1, cw);
    ctx.fillRect(cx, cy + cw - 1, cw, 1);
  };
  if (!n && !w && nw) drawOuterCorner(px, py);
  if (!n && !e && ne) drawOuterCorner(px + tileSize - cw, py);
  if (!s && !w && sw) drawOuterCorner(px, py + tileSize - cw);
  if (!s && !e && se) drawOuterCorner(px + tileSize - cw, py + tileSize - cw);

  ctx.restore();
}

/**
 * 在目标 Canvas 上绘制单个格子的 AoE2 自动过渡边缘（调用前须已画好该格自身底图）。
 * 仅混合 priority 严格高于当前格的邻居，避免双向重复叠色。
 */
export function drawTileBlendEdges(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  tileSize: number,
  selfKey: string,
  getKeyAt: (nx: number, ny: number) => string | undefined,
  getImg: (tileKey: string) => CanvasImageSource | null
): void {
  const selfBase = parseTileKey(selfKey).baseKey;
  // Modern Exteriors 图块为原生 32×32 锐利像素砖，不套用旧版废土软边模糊混合
  if (selfBase.startsWith('me__')) return;
  const selfMeta = getTerrainMeta(selfBase);
  const variant = ((gx * 73 + gy * 139) & 0x7fffffff) % 4;

  // 收集优先级更高的邻居并按优先级从低到高叠加
  const overlays: { dir: BlendDir; key: string; meta: TerrainLayerMeta }[] = [];
  for (const { dir, dx, dy } of DIRS) {
    const rawN = getKeyAt(gx + dx, gy + dy);
    if (!rawN) continue;
    const nBase = parseTileKey(rawN).baseKey;
    if (nBase === selfBase) continue;
    const nMeta = getTerrainMeta(nBase);
    // 若同层级且为软边地表，用 key 字典序做确定性裁决，确保任何相邻软边地形都不会出现硬方格阶梯
    const shouldOverlay =
      nMeta.priority > selfMeta.priority ||
      (nMeta.priority === selfMeta.priority &&
        nMeta.edgeStyle === 'soft' &&
        selfMeta.edgeStyle === 'soft' &&
        nBase > selfBase);
    if (!shouldOverlay) continue;
    overlays.push({ dir, key: nBase, meta: nMeta });
  }

  if (overlays.length > 0) {
    overlays.sort((a, b) => a.meta.priority - b.meta.priority);
    const px = gx * tileSize;
    const py = gy * tileSize;
    const [sc, sctx] = getScratch(tileSize);

    for (const ov of overlays) {
      const img = getImg(ov.key);
      if (!img) continue;
      const mask = getEdgeMask(tileSize, ov.dir, ov.meta.edgeStyle, variant);
      sctx.globalCompositeOperation = 'source-over';
      sctx.clearRect(0, 0, tileSize, tileSize);
      sctx.drawImage(img, 0, 0, tileSize, tileSize);
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(mask, 0, 0);
      ctx.drawImage(sc, px, py);
    }
  }

  // 柏油路 × 混凝土/人行道相邻时，自动绘制灰冷路缘石与排水暗沟
  if (ROAD_TILE_KEYS.has(selfBase)) {
    drawAutoRoadCurb(ctx, gx, gy, tileSize, getKeyAt);
  }
}

let macroCanvas: HTMLCanvasElement | null = null;

function getMacroCanvas(): HTMLCanvasElement {
  if (macroCanvas) return macroCanvas;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  // 256x256 无缝周期大尺度明暗与干湿扬尘斑块（打破地砖重复感）
  const freq1 = 4;
  const freq2 = 8;
  const samplePeriodic = (x: number, y: number, freq: number, seed: number): number => {
    const fx = (x / size) * freq;
    const fy = (y / size) * freq;
    const x0 = Math.floor(fx) % freq;
    const y0 = Math.floor(fy) % freq;
    const x1 = (x0 + 1) % freq;
    const y1 = (y0 + 1) % freq;
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const n00 = hash2D(x0, y0, seed);
    const n10 = hash2D(x1, y0, seed);
    const n01 = hash2D(x0, y1, seed);
    const n11 = hash2D(x1, y1, seed);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n =
        samplePeriodic(x, y, freq1, 701) * 0.62 +
        samplePeriodic(x, y, freq2, 919) * 0.38;
      const i = (y * size + x) * 4;
      if (n > 0.5) {
        // 温暖微尘提亮斑块
        d[i] = 225;
        d[i + 1] = 200;
        d[i + 2] = 160;
        d[i + 3] = Math.round((n - 0.5) * 2 * 26);
      } else {
        // 微暗潮湿/风化阴影斑块
        d[i] = 18;
        d[i + 1] = 16;
        d[i + 2] = 14;
        d[i + 3] = Math.round((0.5 - n) * 2 * 34);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  macroCanvas = c;
  return c;
}

/**
 * 在世界坐标矩形 [x, y, w, h] 上平铺 256×256 的无缝大尺度脏污/明暗斑块，
 * 消除相同 64×64 地砖平铺带来的重复棋盘格感（区块之间无缝衔接）。
 */
export function drawMacroVariation(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const macro = getMacroCanvas();
  const pattern = ctx.createPattern(macro, 'repeat');
  if (!pattern) return;
  ctx.save();
  ctx.fillStyle = pattern;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}
