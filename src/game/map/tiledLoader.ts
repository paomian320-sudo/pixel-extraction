import { ITEM_CATALOG, ensureDynamicPropItemDef, makeStablePropDefId } from '@/data/items';
import type { MapDocument, PlacedCollider, PlacedContainer, PlacedExtract, PlacedSpawn } from '@/data/mapCatalog';

const FLIP_H = 0x80000000;
const FLIP_V = 0x40000000;
const FLIP_D = 0x20000000;
const GID_MASK = 0x1fffffff;

export interface RawTiledTilesetTile {
  id: number;
  image?: string;
  imagewidth?: number;
  imageheight?: number;
}

export interface RawTiledTileset {
  firstgid: number;
  source?: string;
  _baseUrl?: string;
  name: string;
  image?: string;
  imagewidth?: number;
  imageheight?: number;
  tilewidth: number;
  tileheight: number;
  tilecount: number;
  columns: number;
  spacing?: number;
  margin?: number;
  tiles?: RawTiledTilesetTile[];
}

export interface RawTiledObject {
  id: number;
  name?: string;
  type?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  gid?: number;
  visible?: boolean;
  properties?: { name: string; type?: string; value: string | number | boolean }[];
}

export interface RawTiledLayer {
  id: number;
  name: string;
  type: 'tilelayer' | 'objectgroup' | string;
  visible?: boolean;
  opacity?: number;
  width?: number;
  height?: number;
  data?: number[];
  objects?: RawTiledObject[];
}

export interface RawTiledMap {
  type: 'map';
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  tilesets: RawTiledTileset[];
  layers: RawTiledLayer[];
}

export interface LoadedTiledMap {
  url: string;
  raw: RawTiledMap;
  widthPx: number;
  heightPx: number;
  images: Map<string, HTMLImageElement>;
}

export interface StandaloneTiledMapDef {
  id: string;
  label: string;
  desc: string;
  url: string;
  cols: number;
  rows: number;
}

/** 当前开放可直接选关进局的独立 Tiled 地图（位于 public/assets/map/tiled/） */
export const STANDALONE_TILED_MAPS: StandaloneTiledMapDef[] = [
  { id: 'scrapyard', label: '废车拆解场', desc: '从西南林道进入中央废车场，穿过后方厂房抵达货运撤离院', url: '/assets/map/tiled/scrapyard-originals/scrapyard.tmj', cols: 80, rows: 52 },
  { id: 'tideway', label: '双晶潮桥', desc: '单路对决，护送己方怪物击破对岸水晶', url: '/assets/map/tiled/tideway/tideway.tmj', cols: 56, rows: 24 },
  { id: 'wave-test-arena', label: '波次测试场（无尽刷怪 · 大图）', desc: '测试专用（80×52，约11倍规模）：含废车场掩体与空气墙，从低级怪缓慢递增至精英与 BOSS，击杀必掉子弹和给养', url: '/assets/map/tiled/scrapyard-originals/scrapyard.tmj', cols: 80, rows: 52 },
];

/** 暂时隐藏的独立 Tiled 地图（保留配置，随时可移回上方列表重新开放） */
export const HIDDEN_TILED_MAPS: StandaloneTiledMapDef[] = [
  { id: 'urban-worksite', label: '城市工地', desc: '施工路障与工地掩体区', url: '/assets/map/tiled/urban-worksite/urban-worksite.tmj', cols: 25, rows: 19 },
  { id: 'graffiti-metro', label: '涂鸦地铁站', desc: '大型废弃列车与站台掩体', url: '/assets/map/tiled/graffiti-metro/graffiti-metro.tmj', cols: 37, rows: 26 },
  { id: 'canal-hardware-district', label: '运河五金街区', desc: '大型多建筑街道与河道商业区', url: '/assets/map/tiled/canal-hardware-district/canal-hardware-district.tmj', cols: 47, rows: 42 },
  { id: 'shopping-center', label: '购物中心', desc: '停车场与大型商业建筑立面', url: '/assets/map/tiled/shopping-center/shopping-center.tmj', cols: 34, rows: 18 },
  { id: 'woodland-camp', label: '林地营地', desc: '野外营地与林间小径', url: '/assets/map/tiled/woodland-camp/woodland-camp.tmj', cols: 16, rows: 19 },
  { id: 'forest-clearing', label: '林间空地', desc: '穿过四面环林的开阔草甸，从东北林缘撤离。岩石和树桩提供零星掩护', url: '/assets/map/tiled/forest-clearing/forest-clearing.tmj', cols: 48, rows: 30 },
  { id: 'fishing-pier', label: '钓鱼码头', desc: '水岸栈桥与码头物资点', url: '/assets/map/tiled/fishing-pier/fishing-pier.tmj', cols: 14, rows: 14 },
  { id: 'autumn-football', label: '秋日足球场', desc: '开阔草皮球场与秋林', url: '/assets/map/tiled/autumn-football/autumn-football.tmj', cols: 19, rows: 20 },
  { id: 'school-play-yard', label: '学校操场', desc: '校园运动场地与器材区', url: '/assets/map/tiled/school-play-yard/school-play-yard.tmj', cols: 15, rows: 17 },
  { id: 'residential-crossing', label: '居民区十字路口', desc: '街道路口与人行道拐角', url: '/assets/map/tiled/residential-crossing/residential-crossing.tmj', cols: 20, rows: 25 },
  { id: 'garage-sale-square', label: '庭院集市广场', desc: '社区广场与临时摊位', url: '/assets/map/tiled/garage-sale-square/garage-sale-square.tmj', cols: 19, rows: 17 },
  { id: 'swing-courtyard', label: '秋千庭院', desc: '建筑围合的狭长内院', url: '/assets/map/tiled/swing-courtyard/swing-courtyard.tmj', cols: 23, rows: 31 },
  { id: 'villa-playground', label: '别墅游乐场', desc: '大型院落与住宅区', url: '/assets/map/tiled/villa-playground/villa-playground.tmj', cols: 29, rows: 21 },
  { id: 'volleyball-beach-bar', label: '海滩排球酒吧', desc: '沙滩酒吧与排球场', url: '/assets/map/tiled/volleyball-beach-bar/volleyball-beach-bar.tmj', cols: 22, rows: 20 },
  { id: 'sandcastle-cove', label: '沙堡海湾', desc: '小型海滩沙地地形', url: '/assets/map/tiled/sandcastle-cove/sandcastle-cove.tmj', cols: 15, rows: 9 },
  { id: 'country_villa_demo', label: '乡间别墅街区', desc: '含碰撞框的蓝顶别墅街区示范图', url: '/assets/map/tiled/country_villa_demo.tmj', cols: 26, rows: 22 },
];

/** 预置的 Tiled 示范/模板底图列表（位于 public/assets/map/tiled/） */
export const PRESET_TILED_BACKDROPS: { label: string; url: string }[] = [
  ...STANDALONE_TILED_MAPS.map((m) => ({ label: `${m.label} (${m.cols}×${m.rows})`, url: m.url })),
  { label: '空白废土起始模板 (wasteland_starter.tmj)', url: '/assets/map/tiled/wasteland_starter.tmj' },
];

function isPointBlocked(x: number, y: number, cols: PlacedCollider[], pad = 18): boolean {
  return cols.some((c) => x >= c.x - pad && x <= c.x + c.w + pad && y >= c.y - pad && y <= c.y + c.h + pad);
}

function findWalkablePoint(
  targetX: number,
  targetY: number,
  mapW: number,
  mapH: number,
  cols: PlacedCollider[],
): { x: number; y: number } {
  const clampX = (v: number) => Math.max(48, Math.min(mapW - 48, Math.round(v)));
  const clampY = (v: number) => Math.max(48, Math.min(mapH - 48, Math.round(v)));
  const tx = clampX(targetX);
  const ty = clampY(targetY);
  if (!isPointBlocked(tx, ty, cols)) return { x: tx, y: ty };
  for (let r = 32; r <= 240; r += 32) {
    for (let a = 0; a < 8; a++) {
      const ang = (a * Math.PI) / 4;
      const px = clampX(tx + Math.cos(ang) * r);
      const py = clampY(ty + Math.sin(ang) * r);
      if (!isPointBlocked(px, py, cols)) return { x: px, y: py };
    }
  }
  return { x: tx, y: ty };
}

/** 将独立 Tiled .tmj 地图包装为可直接进局游玩的 MapDocument（自动生成出生点/物资/刷怪/撤离） */
export function buildMapDocumentFromTiled(def: StandaloneTiledMapDef, loaded: LoadedTiledMap): MapDocument {
  const cols = loaded.raw.width;
  const rows = loaded.raw.height;
  const tileSize = loaded.raw.tilewidth || 32;
  const mapW = cols * tileSize;
  const mapH = rows * tileSize;
  const colliders = extractTiledColliders(loaded.raw);

  const markers = loaded.raw.layers.find((layer) => layer.name === '战局点位')?.objects;
  const position = (name: string, fx: number, fy: number) => {
    const marker = markers?.find((obj) => obj.name === name);
    return findWalkablePoint(marker?.x ?? mapW * fx, marker?.y ?? mapH * fy, mapW, mapH, colliders);
  };
  const playerPos = position('player', 0.14, 0.80);
  const exfilPos = position('exit', 0.86, 0.20);

  const spawns: PlacedSpawn[] = [
    { id: `tmj_sp_player`, kind: 'player_spawn', x: playerPos.x, y: playerPos.y },
  ];

  const containers: PlacedContainer[] = [
    { kind: 'parcel_box' as const, name: '快递箱', fx: 0.32, fy: 0.62 },
    { kind: 'locker_cabinet' as const, name: '铁皮柜', fx: 0.56, fy: 0.50 },
    { kind: 'military_crate' as const, name: '军用补给箱', fx: 0.70, fy: 0.38 },
    { kind: 'high_tier_safe' as const, name: '保险箱', fx: 0.48, fy: 0.22 },
  ].map((c, idx) => {
    const p = position(c.kind, c.fx, c.fy);
    return { id: `tmj_cnt_${idx}`, kind: c.kind, name: c.name, x: p.x, y: p.y };
  });

  const markerPoint = (name: string) => {
    const point = markers?.find(obj => obj.name === name);
    if (!point) throw new Error(`水晶战场缺少点位 ${name}`);
    return { x: point.x, y: point.y };
  };
  const crystalLane = def.id === 'tideway' ? {
    west: { player: playerPos, wave: markerPoint('westWave'), core: markerPoint('westCore') },
    east: { player: markerPoint('rival'), wave: markerPoint('eastWave'), core: markerPoint('eastCore') },
  } : undefined;

  const freight = markers?.find((marker) => marker.name === 'freight_cache');
  if (freight) {
    const p = findWalkablePoint(freight.x, freight.y, mapW, mapH, colliders);
    containers.push({ id: 'tmj_cnt_freight', kind: 'parcel_box', name: '床尾储物箱', x: p.x, y: p.y });
  }

  const extracts: PlacedExtract[] = [
    { id: 'tmj_exfil_0', label: `${def.label}撤离点`, x: exfilPos.x, y: exfilPos.y, radius: 56 },
  ];

  return {
    version: 1,
    id: `tiled_${def.id}`,
    name: def.label,
    mode: 'map',
    cols,
    rows,
    tileSize,
    tiledBackdrop: def.url,
    ground: new Array<string>(cols * rows).fill(''),
    wallGrid: new Array<number>(cols * rows).fill(0),
    walls: [],
    doors: [],
    props: [],
    colliders,
    crystalLane,
    containers: crystalLane ? [] : containers,
    spawns,
    extracts: crystalLane ? [] : extracts,
  };
}

const FOREGROUND_LAYER_NAMES = new Set(['foreground', 'overhead', 'canopy']);
const ROOF_LAYER_NAMES = new Set(['roof', 'roofs']);

const mapCache = new Map<string, LoadedTiledMap>();
const inflightCache = new Map<string, Promise<LoadedTiledMap>>();

function resolveRelativeUrl(baseUrl: string, relPath: string): string {
  if (/^(https?:)?\/\//.test(relPath) || relPath.startsWith('/')) return relPath;
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
  const base = new URL(baseUrl, origin);
  const resolved = new URL(relPath, base);
  return resolved.pathname + resolved.search;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`无法加载 Tiled 图集图片: ${src}`));
    img.src = src;
  });
}

function collectImageUrls(raw: RawTiledMap, baseUrl: string): string[] {
  const urls = new Set<string>();
  for (const ts of raw.tilesets ?? []) {
    const tsBase = ts._baseUrl ?? baseUrl;
    if (ts.image) {
      urls.add(resolveRelativeUrl(tsBase, ts.image));
    }
    if (ts.tiles) {
      for (const t of ts.tiles) {
        if (t.image) urls.add(resolveRelativeUrl(tsBase, t.image));
      }
    }
  }
  return Array.from(urls);
}

/** 解析外部 .tsj 图块集引用（如 scrapyard.tmj -> scrapyard.tsj） */
async function resolveExternalTilesets(raw: RawTiledMap, baseUrl: string): Promise<RawTiledMap> {
  if (!Array.isArray(raw.tilesets)) return raw;
  const resolved: RawTiledTileset[] = await Promise.all(
    raw.tilesets.map(async (ts) => {
      if (!ts.source || ts.image || (ts.tiles && ts.tiles.length > 0)) {
        return { ...ts, _baseUrl: ts._baseUrl ?? baseUrl };
      }
      const tsUrl = resolveRelativeUrl(baseUrl, ts.source);
      try {
        const res = await fetch(tsUrl, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const ext = (await res.json()) as Partial<RawTiledTileset>;
        return {
          ...ext,
          firstgid: ts.firstgid,
          _baseUrl: tsUrl,
          name: ext.name ?? ts.name ?? ts.source,
          tilewidth: ext.tilewidth ?? ts.tilewidth ?? raw.tilewidth,
          tileheight: ext.tileheight ?? ts.tileheight ?? raw.tileheight,
          tilecount: ext.tilecount ?? ts.tilecount ?? 0,
          columns: ext.columns ?? ts.columns ?? 0,
        };
      } catch (err) {
        console.warn('[tiledLoader] 加载外部图块集失败:', tsUrl, err);
        return { ...ts, _baseUrl: tsUrl };
      }
    }),
  );
  return { ...raw, tilesets: resolved };
}

/** 从 URL 加载并缓存 Tiled .tmj 地图及其所有图集/单图资源 */
export async function loadTiledMap(url: string): Promise<LoadedTiledMap> {
  const cached = mapCache.get(url);
  if (cached) return cached;
  const pending = inflightCache.get(url);
  if (pending) return pending;

  const task = (async () => {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`加载 Tiled 地图失败 (${res.status}): ${url}`);
    const raw = (await res.json()) as RawTiledMap;
    const loaded = await hydrateTiledMap(raw, url);
    mapCache.set(url, loaded);
    return loaded;
  })();

  inflightCache.set(url, task);
  try {
    return await task;
  } finally {
    inflightCache.delete(url);
  }
}

/** 从已解析的 RawTiledMap 对象构建可绘制资源（用于本地上传 .tmj 预览） */
export async function hydrateTiledMap(raw: RawTiledMap, baseUrl = '/assets/map/tiled/'): Promise<LoadedTiledMap> {
  if (!raw || raw.type !== 'map' || !Array.isArray(raw.layers)) {
    throw new Error('无效的 Tiled .tmj 文件（缺少 type: "map" 或 layers）');
  }
  const expanded = await resolveExternalTilesets(raw, baseUrl);
  const urls = collectImageUrls(expanded, baseUrl);
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(
    urls.map(async (u) => {
      try {
        const img = await loadHtmlImage(u);
        images.set(u, img);
      } catch (err) {
        console.warn('[tiledLoader]', err);
      }
    }),
  );
  return {
    url: baseUrl,
    raw: expanded,
    widthPx: expanded.width * expanded.tilewidth,
    heightPx: expanded.height * expanded.tileheight,
    images,
  };
}

export function getCachedTiledMap(url: string): LoadedTiledMap | null {
  return mapCache.get(url) ?? null;
}

function findTileset(tilesets: RawTiledTileset[], gid: number): RawTiledTileset | null {
  let found: RawTiledTileset | null = null;
  for (const ts of tilesets) {
    if (ts.firstgid <= gid) {
      if (!found || ts.firstgid > found.firstgid) found = ts;
    }
  }
  return found;
}

function drawGid(
  ctx: CanvasRenderingContext2D,
  loaded: LoadedTiledMap,
  rawGid: number,
  dx: number,
  dy: number,
  overrideW?: number,
  overrideH?: number,
): void {
  const gid = rawGid & GID_MASK;
  if (gid <= 0) return;
  const ts = findTileset(loaded.raw.tilesets, gid);
  if (!ts) return;

  const localId = gid - ts.firstgid;
  const flipH = (rawGid & FLIP_H) !== 0;
  const flipV = (rawGid & FLIP_V) !== 0;
  const flipD = (rawGid & FLIP_D) !== 0;

  // Image-collection tileset (e.g. exact_singles / fence_exact / scrapyard.tsj)
  if (!ts.image && ts.tiles) {
    const tDef = ts.tiles.find((t) => t.id === localId);
    if (!tDef?.image) return;
    const imgUrl = resolveRelativeUrl(ts._baseUrl ?? loaded.url, tDef.image);
    const img = loaded.images.get(imgUrl);
    if (!img) return;
    const dw = overrideW ?? tDef.imagewidth ?? img.naturalWidth;
    const dh = overrideH ?? tDef.imageheight ?? img.naturalHeight;
    if (!flipH && !flipV && !flipD) {
      ctx.drawImage(img, dx, dy, dw, dh);
    } else {
      ctx.save();
      ctx.translate(dx + dw / 2, dy + dh / 2);
      if (flipD) {
        ctx.rotate(Math.PI / 2);
        ctx.scale(flipV ? -1 : 1, flipH ? -1 : 1);
      } else {
        ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      }
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }
    return;
  }

  // Standard spritesheet tileset
  if (!ts.image) return;
  const imgUrl = resolveRelativeUrl(ts._baseUrl ?? loaded.url, ts.image);
  const img = loaded.images.get(imgUrl);
  if (!img) return;

  const margin = ts.margin ?? 0;
  const spacing = ts.spacing ?? 0;
  const cols = ts.columns > 0 ? ts.columns : Math.max(1, Math.floor((img.naturalWidth - margin * 2 + spacing) / (ts.tilewidth + spacing)));
  const sx = margin + (localId % cols) * (ts.tilewidth + spacing);
  const sy = margin + Math.floor(localId / cols) * (ts.tileheight + spacing);
  const dw = overrideW ?? ts.tilewidth;
  const dh = overrideH ?? ts.tileheight;

  if (!flipH && !flipV && !flipD) {
    ctx.drawImage(img, sx, sy, ts.tilewidth, ts.tileheight, dx, dy, dw, dh);
  } else {
    ctx.save();
    ctx.translate(dx + dw / 2, dy + dh / 2);
    if (flipD) {
      ctx.rotate(Math.PI / 2);
      ctx.scale(flipV ? -1 : 1, flipH ? -1 : 1);
    } else {
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    }
    ctx.drawImage(img, sx, sy, ts.tilewidth, ts.tileheight, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  }
}

export interface TiledYSortObject {
  id: number;
  name: string;
  layerName: string;
  x: number;
  topY: number;
  bottomY: number;
  width: number;
  height: number;
  gid: number;
  opacity: number;
  /** True for enterable building/tent roofs that peel away completely (alpha → 0) when player steps inside */
  isRoof?: boolean;
  raw: RawTiledObject;
}

const SKIP_OBJECT_LAYERS = new Set(['collision', 'colliders', 'solid', 'spawns', 'extracts', 'containers']);
const GROUND_OBJECT_LAYERS = new Set(['场地与铺板']);

/** 获取某个 Tiled 图块对象引用的图片文件名（用于自动匹配收藏品图标） */
export function getTiledObjectImageFilename(loaded: LoadedTiledMap, rawGid: number): string | null {
  const gid = rawGid & GID_MASK;
  if (gid <= 0) return null;
  const ts = findTileset(loaded.raw.tilesets, gid);
  if (!ts) return null;
  const localId = gid - ts.firstgid;
  const tileDef = ts.tiles?.find((t) => t.id === localId);
  const src = tileDef?.image;
  if (!src) return null;
  const parts = src.replace(/\\/g, '/').split('/');
  return parts[parts.length - 1] || null;
}

/** 获取某个 Tiled 图块对象的完整可访问图片 URL（供动态物件直拾与背包图标复用） */
export function getTiledObjectImageUrl(loaded: LoadedTiledMap, rawGid: number): string | null {
  const gid = rawGid & GID_MASK;
  if (gid <= 0) return null;
  const ts = findTileset(loaded.raw.tilesets, gid);
  if (!ts) return null;
  const localId = gid - ts.firstgid;
  const tileDef = ts.tiles?.find((t) => t.id === localId);
  const src = tileDef?.image;
  if (!src) return null;
  const norm = src.replace(/\\/g, '/');
  if (norm.startsWith('/') || norm.startsWith('http://') || norm.startsWith('https://')) {
    return norm;
  }
  const mapDir = loaded.url.replace(/\/[^/]*$/, '');
  const segs = `${mapDir}/${norm}`.split('/');
  const out: string[] = [];
  for (const s of segs) {
    if (!s || s === '.') continue;
    if (s === '..') out.pop();
    else out.push(s);
  }
  return `/${out.join('/')}`;
}

const NON_PICKUP_LAYER_RE = /树林|植被|围网|围墙|结构|顶盖|roof|fence|wall|collision|collider|solid/i;
const NON_PICKUP_FILE_RE =
  /fence|wall|roof|tree|bush|grass|road|asphalt|awning|lamp|street_?light|pole|car\b|truck|van\b|bus\b|tank|tent|barbed|wire|sandbag|sand_?bag|wood_?plank|deck|stair|escalator|shelf|locker|table|desk|counter|console|radio|showcase|display|safe|campfire|target|dummy|trash_?pile|cardboard_?trash|scrap_?metal|danger_?sign|junk|broken_?ladder|debris|rubble|modular|rail|edge_?middle|platform|track|pillar|column|window|door|gate|curb|sidewalk|beam|girder|pier_\d+/i;

/** 判断场景里的独立物件是否可作为「1×1 场景家具/道具」直接按 F 搬进背包 */
export function isPickupableWorldProp(loaded: LoadedTiledMap, obj: TiledYSortObject): boolean {
  if (obj.isRoof) return false;
  const lootProp = obj.raw.properties?.find((p) => p.name.toLowerCase() === 'lootable');
  if (lootProp?.value === true) return true;
  if (lootProp?.value === false) return false;
  if (NON_PICKUP_LAYER_RE.test(obj.layerName)) return false;
  if (obj.width > 64 || obj.height > 96) return false;
  const file = getTiledObjectImageFilename(loaded, obj.gid);
  if (!file) return false;
  if (NON_PICKUP_FILE_RE.test(file)) return false;
  return true;
}

// 保留素材包前缀，以免不同套装里同名的道具被合并。
function variantKey(filename: string): string {
  return filename.toLowerCase().replace(/(?:_\d+|_(?:front|back|left|right))?\.png$/, '');
}

const collectibleIcons = new Map<string, (typeof ITEM_CATALOG)[string]>();
const collectibleVariants = new Map<string, (typeof ITEM_CATALOG)[string] | null>();
for (const def of Object.values(ITEM_CATALOG)) {
  if (def.category !== 'valuable' || !def.icon || def.id.startsWith('prop_')) continue;
  const filename = def.icon.split('/').pop()!.toLowerCase();
  collectibleIcons.set(filename, def);
  const key = variantKey(filename);
  // 多种收藏品共用词干时只接受精确匹配。
  collectibleVariants.set(key, collectibleVariants.has(key) ? null : def);
}

const propNames: Record<string, string> = {
  cut_wood_bench: '原木长凳', cut_wood: '木柴',
  tool_box: '工具箱', traffic_sign: '交通标志', traffic_light: '交通灯', led_light: '指示灯',
  pier_props: '码头杂物', control_buttons: '控制按钮', pine_cone: '松果',
  life_buoy: '救生圈', bird_house: '鸟屋', fishing_rod: '钓竿', med_kit: '急救箱',
  starfish: '海星', shell: '贝壳', mushrooms: '蘑菇', flowers: '花卉', sprout: '幼苗',
  manhole: '井盖', grate: '格栅', shrub: '灌木', bush: '灌木', rock: '石块',
  trashbin: '垃圾桶', dumpster: '垃圾箱', trash: '废弃杂物', brick: '砖块',
  mattress: '床垫', bench: '长椅', chair: '椅子', tire: '轮胎', barrel: '桶',
  backpack: '背包', bottle: '瓶子', bucket: '水桶', lantern: '提灯', cone: '路锥',
  pot: '盆', vase: '花瓶', crate: '板条箱', box: '箱子', sign: '标牌',
};

function propDisplayName(obj: TiledYSortObject, filename: string): string {
  const custom = obj.raw.properties?.find(p => p.name.toLowerCase() === 'itemname')?.value;
  for (const name of [custom, obj.name]) {
    if (typeof name === 'string' && /[\u3400-\u9fff]/.test(name)) return name.trim();
  }
  const stem = '_' + filename.toLowerCase().split('32x32_').pop()!.replace(/\.png$/, '') + '_';
  for (const [token, label] of Object.entries(propNames)) {
    if (stem.includes('_' + token + '_')) return label;
  }
  return '场景物件';
}

/** 安全屋和战局共用收藏品身份、中文名称与拾取规则（严格白名单：仅正式收藏品/物品表，或 Tiled 显式标记 lootable=true）。 */
export function resolveTiledPickup(loaded: LoadedTiledMap, obj: TiledYSortObject, _fallbackId?: string) {
  const lootProp = obj.raw.properties?.find(p => p.name.toLowerCase() === 'lootable');
  if (lootProp?.value === false) return null;
  const file = getTiledObjectImageFilename(loaded, obj.gid)?.toLowerCase();
  if (!file) return null;
  const collectible = collectibleIcons.get(file) ?? collectibleVariants.get(variantKey(file));
  if (collectible) return collectible;
  // 非收藏品配置表内的图块默认不可拾取，除非在 Tiled 对象上显式勾选 lootable=true
  if (lootProp?.value !== true) return null;
  const icon = getTiledObjectImageUrl(loaded, obj.gid);
  if (!icon) return null;
  return ensureDynamicPropItemDef({
    defId: makeStablePropDefId(icon), icon, name: propDisplayName(obj, file), width: obj.width, height: obj.height,
  });
}

/** 将单个 Tiled 图块对象渲染到独立的紧致 Canvas 上（用于 Y 排序和独立半透明） */
export function renderTiledObjectToCanvas(loaded: LoadedTiledMap, obj: TiledYSortObject): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(obj.width));
  canvas.height = Math.max(1, Math.round(obj.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  drawGid(ctx, loaded, obj.gid, 0, 0, obj.width, obj.height);
  return canvas;
}

/** 提取非前景对象层中的独立图块对象，供游戏内按 bottomY 排序 + 靠近自动半透明 */
export function extractTiledYSortObjects(loaded: LoadedTiledMap): TiledYSortObject[] {
  const { raw } = loaded;
  const tw = raw.tilewidth;
  const th = raw.tileheight;
  const out: TiledYSortObject[] = [];

  for (const layer of raw.layers ?? []) {
    if (layer.visible === false || layer.type !== 'objectgroup' || !Array.isArray(layer.objects)) continue;
    const ln = layer.name.toLowerCase();
    if (FOREGROUND_LAYER_NAMES.has(ln) || SKIP_OBJECT_LAYERS.has(ln) || GROUND_OBJECT_LAYERS.has(layer.name)) continue;

    for (const o of layer.objects) {
      if (o.visible === false || typeof o.gid !== 'number' || o.gid <= 0) continue;
      const w = o.width ?? tw;
      const h = o.height ?? th;
      if (w <= 0 || h <= 0) continue;
      const roofProp = o.properties?.find((p) => p.name.toLowerCase() === 'roof');
      const isRoof = ROOF_LAYER_NAMES.has(ln) || roofProp?.value === true;
      out.push({
        id: o.id,
        name: o.name ?? '',
        layerName: layer.name,
        x: o.x,
        topY: o.y - h,
        bottomY: o.y,
        width: w,
        height: h,
        gid: o.gid,
        opacity: layer.opacity ?? 1,
        isRoof,
        raw: o,
      });
    }
  }
  return out;
}

/** 将 Tiled 地图绘制到 Canvas 上，可指定绘制底层（非 foreground）或前景层（foreground） */
export function drawTiledMapToCanvas(
  ctx: CanvasRenderingContext2D,
  loaded: LoadedTiledMap,
  mode: 'all' | 'base' | 'foreground' = 'all',
  opts?: { skipTileObjects?: boolean },
): void {
  const { raw } = loaded;
  const tw = raw.tilewidth;
  const th = raw.tileheight;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  for (const layer of raw.layers ?? []) {
    if (layer.visible === false) continue;
    const isFg = FOREGROUND_LAYER_NAMES.has(layer.name.toLowerCase());
    if (mode === 'base' && isFg) continue;
    if (mode === 'foreground' && !isFg) continue;

    ctx.globalAlpha = layer.opacity ?? 1;

    if (layer.type === 'tilelayer' && Array.isArray(layer.data)) {
      const lw = layer.width ?? raw.width;
      const lh = layer.height ?? raw.height;
      for (let r = 0; r < lh; r++) {
        for (let c = 0; c < lw; c++) {
          const gid = layer.data[r * lw + c];
          if (gid > 0) drawGid(ctx, loaded, gid, c * tw, r * th);
        }
      }
    } else if ((!opts?.skipTileObjects || GROUND_OBJECT_LAYERS.has(layer.name)) && layer.type === 'objectgroup' && Array.isArray(layer.objects)) {
      // Draw tile objects (objects with gid, bottom-left origin in Tiled!)
      const tileObjs = layer.objects.filter((o) => o.visible !== false && typeof o.gid === 'number' && o.gid > 0);
      tileObjs.sort((a, b) => a.y - b.y);
      for (const o of tileObjs) {
        const w = o.width ?? tw;
        const h = o.height ?? th;
        drawGid(ctx, loaded, o.gid!, o.x, o.y - h, w, h);
      }
    }
  }

  ctx.restore();
}

export interface TiledPortalRect {
  id: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Optional fallback attributes defined directly in Tiled */
  targetMap?: string;
  targetSpawn?: string;
  trigger?: 'touch' | 'interact';
}

const PORTAL_LAYER_NAMES = new Set(['portals', 'portal', 'doors', 'exits']);

/** 提取 Tiled `portals` 对象层中的传送门矩形（用于编辑器下拉连线和游戏内切图） */
export function extractTiledPortals(raw: RawTiledMap): TiledPortalRect[] {
  const out: TiledPortalRect[] = [];
  for (const layer of raw.layers ?? []) {
    if (layer.type !== 'objectgroup' || !Array.isArray(layer.objects)) continue;
    if (!PORTAL_LAYER_NAMES.has(layer.name.toLowerCase())) continue;
    for (const o of layer.objects) {
      if (o.visible === false) continue;
      if (typeof o.gid === 'number' && o.gid > 0) continue; // skip tile objects
      const w = Math.max(24, Math.round(o.width ?? 32));
      const h = Math.max(24, Math.round(o.height ?? 32));
      const getStr = (k: string) => {
        const p = o.properties?.find((pr) => pr.name.toLowerCase() === k.toLowerCase());
        return typeof p?.value === 'string' && p.value.trim() ? p.value.trim() : undefined;
      };
      const trigRaw = getStr('trigger');
      out.push({
        id: o.id,
        name: (o.name ?? '').trim() || `portal_${o.id}`,
        x: Math.round(o.x),
        y: Math.round(o.y),
        w,
        h,
        targetMap: getStr('targetMap'),
        targetSpawn: getStr('targetSpawn') ?? getStr('targetPortal'),
        trigger: trigRaw === 'touch' ? 'touch' : trigRaw === 'interact' ? 'interact' : undefined,
      });
    }
  }
  return out;
}

/** 提取 Tiled `collision` 对象层中的矩形碰撞体为 MapDocument PlacedCollider[] */
export function extractTiledColliders(raw: RawTiledMap): PlacedCollider[] {
  const out: PlacedCollider[] = [];
  for (const layer of raw.layers ?? []) {
    if (layer.type !== 'objectgroup' || !Array.isArray(layer.objects)) continue;
    const ln = layer.name.toLowerCase();
    if (ln !== 'collision' && ln !== 'colliders' && ln !== 'solid') continue;
    for (const o of layer.objects) {
      if (typeof o.gid === 'number' && o.gid > 0) continue; // skip tile objects
      const w = Math.max(8, Math.round(o.width ?? 0));
      const h = Math.max(8, Math.round(o.height ?? 0));
      if (w < 8 || h < 8) continue;
      const blockBulletsProp = o.properties?.find((p) => p.name === 'blockBullets');
      out.push({
        id: `tmj_col_${o.id}`,
        x: Math.round(o.x),
        y: Math.round(o.y),
        w,
        h,
        blockBullets: blockBulletsProp ? Boolean(blockBulletsProp.value) : true,
      });
    }
  }
  return out;
}
