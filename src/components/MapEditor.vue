<script setup lang="ts">
import { type PropArrangement } from '@/data/industrialProps';
import {
  formatModernExteriorsLabel,
  getModernExteriorsAnimDef,
  isModernExteriorsAnimKey,
  isModernExteriorsKey,
  loadModernExteriorsManifest,
  makeModernExteriorsKey,
  MODERN_EXTERIORS_ANIMATED_PROPS,
  MODERN_EXTERIORS_THEMES,
  resolveModernExteriorsUrl,
  type ModernExteriorsManifest,
} from '@/data/modernExteriors';
import {
  loadCustomStamps,
  ME_SHOWCASE_STAMPS,
  saveCustomStamps,
  stampToPlacedProps,
  type MeStampDef,
} from '@/data/meStamps';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import CatastropheEditor, { type CatastrophePickRequest } from './CatastropheEditor.vue';
import { createDefaultCatastropheMap, validateCatastropheDefinition } from '@/data/catastrophe';
import { drawMacroVariation, drawRotatedImage, drawTileBlendEdges, parseTileKey } from '@/game/map/terrainBlend';
import { applyMeAutotileRegion } from '@/game/map/meAutotile';
import {
  createEmptyMapDocument,
  DEFAULT_FACTIONS,
  getDefaultFactionForSpawn,
  loadGlobalFactions,
  MAP_CONTAINER_PALETTE,
  MAP_DOOR_PALETTE,
  MAP_PROP_CATEGORIES,
  MAP_PROP_PALETTE,
  MAP_SPAWN_PALETTE,
  MAP_TILE_PALETTE,
  MAP_WALL_MATERIAL_PALETTE,
  resolveFactionDef,
  saveGlobalFactions,
  type DoorWidth,
  type EditorToolLayer,
  type EnemyFaction,
  type FactionDef,
  type MapDocMode,
  type MapDocument,
  type PalettePropDef,
  type PlacedCollider,
  type PlacedProp,
  type PlacedSpawn,
  type PlaytestOptions,
  type PropCategory,
  type SpawnKind,
  type WallMaterial,
} from '@/data/mapCatalog';
import {
  ENEMY_AFFIX_DEFS,
  isAffixCompatibleWithAttackType,
  type EnemyAffixId,
} from '@/data/enemyAffixes';
import {
  ACID_SAC_BEAST_CONFIG,
  BURROW_BLACK_BUG_CONFIG,
  BURROW_NEST_CONFIG,
  BURROW_RED_BUG_CONFIG,
  CARRION_CRAWLER_CONFIG,
  ENEMY_TIER_MULTIPLIERS,
  HEAVY_GUNNER_CONFIG,
  MILITIA_ENEMY_CONFIG,
  RAIDER_CHIEF_CONFIG,
  RANGED_ENEMY_CONFIG,
  SHIELD_ENEMY_CONFIG,
  SNIPER_ENEMY_CONFIG,
  SMUGGLER_ENEMY_CONFIG,
  WASTELAND_HOUND_CONFIG,
} from '@/config/enemyConfig';
import { RAID_COMBAT_CONFIG } from '@/config/gameConfig';
import type { GearTier } from '@/data/armor';
import { ITEM_CATALOG } from '@/data/items';
import type { ContainerKind } from '@/data/types';
import {
  bresenhamLine,
  detectDoorSide,
  drawSeamlessWallGrid,
  floodFillGround,
  getBrushCells,
  getOrthoWallLine,
  getRectCells,
  rasterizeLegacyWallsToGrid,
  type GridPoint,
} from '@/game/map/autoTile';
import { NavGrid } from '@/game/map/mapGenerator';
import {
  DEFAULT_PREFAB_META,
  deletePrefabFromSource,
  getMergedPrefabDatabase,
  savePrefabToSource,
  type PrefabDatabaseEntry,
} from '@/data/prefabDatabase';
import {
  deleteSavedMap,
  exportToTiledJson,
  importMapJson,
  loadSavedMaps,
  saveMapToStorage,
} from '@/game/map/tiledAdapter';
import {
  drawTiledMapToCanvas,
  extractTiledColliders,
  extractTiledPortals,
  hydrateTiledMap,
  loadTiledMap,
  PRESET_TILED_BACKDROPS,
  STANDALONE_TILED_MAPS,
  type LoadedTiledMap,
  type RawTiledMap,
  type TiledPortalRect,
} from '@/game/map/tiledLoader';

type GroundSubMode = 'brush' | 'rect' | 'fill' | 'street';
type WallSubMode = 'line' | 'box' | 'room';

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'playtest', doc: MapDocument, opts?: PlaytestOptions): void;
}>();

const MAX_HISTORY = 40;

function ensureWallGrid(d: MapDocument): number[] {
  const expected = d.cols * d.rows;
  if (!d.wallGrid || d.wallGrid.length !== expected) {
    d.wallGrid = rasterizeLegacyWallsToGrid(d.walls ?? [], d.cols, d.rows, d.tileSize || 64);
  }
  return d.wallGrid;
}

const initialDoc = createEmptyMapDocument('prefab', '新据点蓝图');
initialDoc.prefabMeta = { ...DEFAULT_PREFAB_META };
ensureWallGrid(initialDoc);

const doc = ref<MapDocument>(initialDoc);
const loadedTiledBackdrop = ref<LoadedTiledMap | null>(null);
const showTiledBackdropModal = ref(false);
const tiledBackdropLoading = ref(false);
const tiledBackdropUrlInput = ref('/assets/map/tiled/country_villa_demo.tmj');
const showPortalLinksModal = ref(false);
const targetPortalOptionsMap = ref<Record<string, TiledPortalRect[]>>({});

const activeTiledPortals = computed<TiledPortalRect[]>(() =>
  loadedTiledBackdrop.value ? extractTiledPortals(loadedTiledBackdrop.value.raw) : []
);

function getPortalLink(portalName: string) {
  return doc.value.portalLinks?.find((l) => l.portalName === portalName);
}

async function ensureTargetPortalsLoaded(url: string): Promise<void> {
  if (!url || targetPortalOptionsMap.value[url]) return;
  try {
    const loaded = await loadTiledMap(url);
    targetPortalOptionsMap.value[url] = extractTiledPortals(loaded.raw);
  } catch {
    targetPortalOptionsMap.value[url] = [];
  }
}

function updatePortalLink(
  portalName: string,
  patch: { targetMapUrl?: string; targetPortalName?: string; trigger?: 'touch' | 'interact' },
): void {
  if (!doc.value.portalLinks) doc.value.portalLinks = [];
  const idx = doc.value.portalLinks.findIndex((l) => l.portalName === portalName);
  if (idx >= 0) {
    const next = { ...doc.value.portalLinks[idx], ...patch };
    if (!next.targetMapUrl) {
      doc.value.portalLinks.splice(idx, 1);
    } else {
      doc.value.portalLinks[idx] = next;
    }
  } else if (patch.targetMapUrl) {
    doc.value.portalLinks.push({
      portalName,
      targetMapUrl: patch.targetMapUrl,
      targetPortalName: patch.targetPortalName ?? '',
      trigger: patch.trigger ?? 'interact',
    });
  }
  if (patch.targetMapUrl) void ensureTargetPortalsLoaded(patch.targetMapUrl);
  draw();
}

watch(showPortalLinksModal, (open) => {
  if (!open) return;
  for (const l of doc.value.portalLinks ?? []) {
    if (l.targetMapUrl) void ensureTargetPortalsLoaded(l.targetMapUrl);
  }
});

async function ensureTiledBackdropLoaded(url?: string): Promise<void> {
  if (!url) {
    loadedTiledBackdrop.value = null;
    return;
  }
  tiledBackdropLoading.value = true;
  try {
    const loaded = await loadTiledMap(url);
    loadedTiledBackdrop.value = loaded;
    draw();
  } catch (err) {
    notify(`加载 Tiled 底图失败：${err instanceof Error ? err.message : '未知错误'}`);
  } finally {
    tiledBackdropLoading.value = false;
  }
}

async function applyTiledBackdropFromUrl(url: string): Promise<void> {
  const cleanUrl = url.trim();
  if (!cleanUrl) return;
  tiledBackdropLoading.value = true;
  try {
    const loaded = await loadTiledMap(cleanUrl);
    applyHydratedTiledBackdrop(loaded, cleanUrl);
    showTiledBackdropModal.value = false;
    notify(`已载入 Tiled 底图：${cleanUrl}（${loaded.raw.width}×${loaded.raw.height}，导入 ${extractTiledColliders(loaded.raw).length} 个碰撞框）`);
  } catch (err) {
    notify(`加载 Tiled 底图失败：${err instanceof Error ? err.message : '未知错误'}`);
  } finally {
    tiledBackdropLoading.value = false;
  }
}

function applyHydratedTiledBackdrop(loaded: LoadedTiledMap, urlOrEmpty?: string): void {
  pushHistory();
  const cols = loaded.raw.width;
  const rows = loaded.raw.height;
  const ts = loaded.raw.tilewidth || 32;
  doc.value.cols = cols;
  doc.value.rows = rows;
  doc.value.tileSize = ts;
  doc.value.ground = new Array<string>(cols * rows).fill('');
  doc.value.wallGrid = new Array<number>(cols * rows).fill(0);
  doc.value.walls = [];
  doc.value.doors = [];
  doc.value.props = [];
  doc.value.colliders = extractTiledColliders(loaded.raw);
  doc.value.tiledBackdrop = urlOrEmpty;
  loadedTiledBackdrop.value = loaded;
  fitView();
  draw();
}

function clearTiledBackdrop(): void {
  pushHistory();
  doc.value.tiledBackdrop = undefined;
  loadedTiledBackdrop.value = null;
  showTiledBackdropModal.value = false;
  draw();
  notify('已清除 Tiled 底图');
}

watch(
  () => doc.value.tiledBackdrop,
  (url) => {
    if (url && loadedTiledBackdrop.value?.url !== url) {
      void ensureTiledBackdropLoaded(url);
    } else if (!url && loadedTiledBackdrop.value && !loadedTiledBackdrop.value.url.startsWith('local:')) {
      loadedTiledBackdrop.value = null;
    }
  },
  { immediate: true },
);
const savedList = ref<MapDocument[]>(loadSavedMaps());
const prefabDb = ref<PrefabDatabaseEntry[]>(getMergedPrefabDatabase());
const dbTab = ref<'prefabs' | 'maps'>('prefabs');
const showLoadModal = ref(false);
const showPlaytestModal = ref(false);
const showCatastropheEditor = ref(false);
const showCatastropheOverlay = ref(true);
const catPickRequest = ref<CatastrophePickRequest>(null);
const catSelectedTriggerId = ref<string | null>(null);
let catPickDragStart: { x: number; y: number } | null = null;
let catPickDragEnd: { x: number; y: number } | null = null;
const ptGodMode = ref(false);
const ptHead = ref<string>('');
const ptBody = ref<string>('armor_kevlar');
const ptBackpack = ref<string>('bag_tactical');
const ptWeapon = ref<string>('weapon_ar');
const ptAmmoLevel = ref<number>(3);
const ptReserveAmmo = ref<number>(180);

const ptAllItems = Object.values(ITEM_CATALOG);
const ptHelmets = ptAllItems.filter((i) => i.equipSlot === 'head');
const ptArmors = ptAllItems.filter((i) => i.equipSlot === 'body');
const ptBackpacks = ptAllItems.filter((i) => i.equipSlot === 'backpack');
const ptWeapons = ptAllItems.filter((i) => i.category === 'weapon');
const showFactionModal = ref(false);
const factions = ref<FactionDef[]>(loadGlobalFactions());
const fileInput = ref<HTMLInputElement | null>(null);

function persistFactions(): void {
  saveGlobalFactions(factions.value);
  doc.value.factions = JSON.parse(JSON.stringify(factions.value));
  draw();
}

function addFaction(): void {
  const idx = factions.value.length + 1;
  const palette = ['#ec4899', '#14b8a6', '#a855f7', '#eab308', '#38bdf8', '#f97316', '#ef4444', '#22c55e'];
  const color = palette[(idx - 1) % palette.length];
  factions.value.push({
    id: `faction_${Date.now().toString(36)}`,
    name: `新阵营 ${idx}`,
    shortLabel: `阵${idx}`.slice(0, 2),
    colorHex: color,
    hostileToPlayer: true,
  });
  persistFactions();
}

function removeFaction(id: string): void {
  if (factions.value.length <= 1) {
    notify('至少保留 1 个阵营分组');
    return;
  }
  const idx = factions.value.findIndex((f) => f.id === id);
  if (idx < 0) return;
  factions.value.splice(idx, 1);
  const fallbackId = factions.value[0].id;
  for (const sp of doc.value.spawns) {
    if (sp.faction === id) sp.faction = fallbackId;
  }
  persistFactions();
  notify(`已删除阵营，原单位已归入「${factions.value[0].name}」`);
}

function resetDefaultFactions(): void {
  factions.value = DEFAULT_FACTIONS.map((f) => ({ ...f }));
  persistFactions();
  notify('已恢复默认 4 个阵营分组');
}

function factionMemberCount(id: string): number {
  return doc.value.spawns.filter(
    (s) => s.kind !== 'player_spawn' && (s.faction ?? getDefaultFactionForSpawn(s.kind)) === id
  ).length;
}
const toastMsg = ref('');
let toastTimer: number | null = null;

// Undo / Redo stacks
const undoStack = ref<string[]>([]);
const redoStack = ref<string[]>([]);

function pushHistory(): void {
  undoStack.value.push(JSON.stringify(doc.value));
  if (undoStack.value.length > MAX_HISTORY) undoStack.value.shift();
  redoStack.value = [];
}

function undo(): void {
  if (undoStack.value.length === 0) return;
  redoStack.value.push(JSON.stringify(doc.value));
  doc.value = JSON.parse(undoStack.value.pop()!);
  ensureWallGrid(doc.value);
  editCols.value = doc.value.cols;
  editRows.value = doc.value.rows;
  bfsReport.value.ran = false;
  draw();
  notify('已撤销');
}

function redo(): void {
  if (redoStack.value.length === 0) return;
  undoStack.value.push(JSON.stringify(doc.value));
  doc.value = JSON.parse(redoStack.value.pop()!);
  ensureWallGrid(doc.value);
  editCols.value = doc.value.cols;
  editRows.value = doc.value.rows;
  bfsReport.value.ran = false;
  draw();
  notify('已重做');
}

// Tool state
const activeTool = ref<EditorToolLayer>('ground');
const groundSubMode = ref<GroundSubMode>('brush');
const meAutoTile = ref(true);
const streetRoadWidth = ref<2 | 4 | 6>(4);
const streetAddProps = ref(true);
const propWireMode = ref(false);

const ME_ASPHALT_KEYS = [
  makeModernExteriorsKey('city_terrains', 'ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_24.png'),
  makeModernExteriorsKey('city_terrains', 'ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_26.png'),
  makeModernExteriorsKey('city_terrains', 'ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_21.png'),
  makeModernExteriorsKey('city_terrains', 'ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_25.png'),
];
const ME_SIDEWALK_KEY = makeModernExteriorsKey('city_terrains', 'ME_Singles_City_Terrains_32x32_Sidewalk_1_9.png');
const ME_WIRE_H_KEY = makeModernExteriorsKey('military', '23_MIlitary_Base_32x32_Barbed_Wire_1_Horizontal.png');
const ME_WIRE_V_KEY = makeModernExteriorsKey('military', '23_MIlitary_Base_32x32_Barbed_Wire_1_Vertical.png');
// Compact 1x1 street props that fit cleanly inside a single sidewalk tile without protruding into asphalt
const ME_STREET_PROP_KEYS = [
  makeModernExteriorsKey('city_props', 'ME_Singles_City_Props_32x32_Hydrant_1.png'),
  makeModernExteriorsKey('worksite', 'ME_Singles_Worksite_32x32_Cone_1.png'),
  makeModernExteriorsKey('city_props', 'ME_Singles_City_Props_32x32_Barrel_1.png'),
];

function computeStreetSpan(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  roadW: number
): { horiz: boolean; min: number; max: number; center: number; roadStart: number; roadEnd: number; swTop: number; swBot: number } {
  const horiz = Math.abs(x1 - x0) >= Math.abs(y1 - y0);
  const min = horiz ? Math.min(x0, x1) : Math.min(y0, y1);
  const max = horiz ? Math.max(x0, x1) : Math.max(y0, y1);
  const center = horiz ? y0 : x0;
  const roadStart = center - Math.floor(roadW / 2);
  const roadEnd = roadStart + roadW - 1;
  return { horiz, min, max, center, roadStart, roadEnd, swTop: roadStart - 1, swBot: roadEnd + 1 };
}
const brushSize = ref<1 | 3 | 5>(1);
const wallSubMode = ref<WallSubMode>('room');
const roomAutoDoor = ref(true);

const selectedTile = ref('me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22');
const groundRotDeg = ref<0 | 90 | 180 | 270>(0);
const selectedTileEncoded = computed(() =>
  groundRotDeg.value ? `${selectedTile.value}@${groundRotDeg.value}` : selectedTile.value
);
function rotateGroundTile(): void {
  groundRotDeg.value = ((groundRotDeg.value + 90) % 360) as 0 | 90 | 180 | 270;
  notify(`地砖旋转：${groundRotDeg.value}°`);
  draw();
}
const selectedWallType = ref<WallMaterial>(1);
const selectedDoorKind = ref<'wood' | 'iron'>('wood');
const selectedDoorWidth = ref<DoorWidth>(2);
const selectedPropCategory = ref<'all' | PropCategory>('all');
const arrangement = ref<PropArrangement | null>(null);
const selectedPropKey = ref(MAP_PROP_PALETTE[0].key);
const variantChoiceByGroup = ref<Record<string, string>>({});

// Modern Exteriors 24-theme lazy asset browser (default view for props tool)
const showMeBrowser = ref(true);
const meManifest = ref<ModernExteriorsManifest | null>(null);
const meLoading = ref(false);
const meThemeShort = ref<string>(MODERN_EXTERIORS_THEMES[0].short);
const meSearch = ref('');
const mePageLimit = ref(72);
const mePlacementMode = ref<'ground' | 'low' | 'cover'>('cover');
const customStamps = ref<MeStampDef[]>(loadCustomStamps());
const allStamps = computed<MeStampDef[]>(() => [...ME_SHOWCASE_STAMPS, ...customStamps.value]);
const expandedStampParentId = ref<string | null>(null);
const expandedStampParent = computed<MeStampDef | null>(() =>
  expandedStampParentId.value ? allStamps.value.find((s) => s.id === expandedStampParentId.value) ?? null : null
);
const displayedStamps = computed<MeStampDef[]>(() =>
  expandedStampParent.value?.children ?? allStamps.value
);
const stampCaptureMode = ref(false);
const activeStampId = ref<string | null>(null);
const activeStamp = computed<MeStampDef | null>(() => {
  if (!activeStampId.value) return null;
  for (const s of allStamps.value) {
    if (s.id === activeStampId.value) return s;
    const child = s.children?.find((c) => c.id === activeStampId.value);
    if (child) return child;
  }
  return null;
});

function selectStamp(stamp: MeStampDef): void {
  propWireMode.value = false;
  stampCaptureMode.value = false;
  arrangement.value = null;
  activeStampId.value = stamp.id;
  notify(`已选预设「${stamp.label}」(${stamp.wCells}×${stamp.hCells} 格)，点击画布一键盖章`);
  draw();
}

function openStampChildren(stamp: MeStampDef): void {
  if (!stamp.children?.length) return;
  expandedStampParentId.value = stamp.id;
  resetPaletteScroll();
}

function toggleStampCapture(): void {
  stampCaptureMode.value = !stampCaptureMode.value;
  if (stampCaptureMode.value) {
    propWireMode.value = false;
    activeStampId.value = null;
    notify('请在画布上按住左键框选要保存的区域（松手输入名称）');
  }
  draw();
}

function removeCustomStamp(id: string): void {
  customStamps.value = customStamps.value.filter((s) => s.id !== id);
  saveCustomStamps(customStamps.value);
  if (activeStampId.value === id) activeStampId.value = null;
  notify('已删除自定义预设');
}

async function ensureMeManifest(): Promise<void> {
  if (!meManifest.value && !meLoading.value) {
    meLoading.value = true;
    meManifest.value = await loadModernExteriorsManifest();
    meLoading.value = false;
  }
}

watch(
  activeTool,
  (tool) => {
    if (tool === 'props' || tool === 'ground') void ensureMeManifest();
  },
  { immediate: true }
);

// Ground tile theme browser (all Modern Exteriors terrain themes, lazy loaded)
const GROUND_THEME_TABS: { key: string; label: string }[] = [
  { key: '__common__', label: '常用地表' },
  { key: 'city_terrains', label: '城市道路' },
  { key: 'terrains', label: '地形围栏' },
  { key: 'subway', label: '地铁铁轨' },
  { key: 'beach', label: '海滩沙地' },
  { key: 'pool', label: '泳池水面' },
];
const groundThemeKey = ref<string>('__common__');
const groundSearch = ref('');
const groundPageLimit = ref(72);

const groundFilteredEntries = computed(() => {
  const q = groundSearch.value.trim().toLowerCase();
  if (groundThemeKey.value === '__common__') {
    const base = MAP_TILE_PALETTE;
    return q ? base.filter((t) => t.label.toLowerCase().includes(q) || t.key.toLowerCase().includes(q)) : base;
  }
  const theme = meManifest.value?.themes.find((t) => t.short === groundThemeKey.value);
  if (!theme) return [];
  // 剔除透明底围栏/墙体/贴花叠加件，避免误画在「地表」层擦掉底图（这些物件仍可在「道具」中正常选用）
  const SOLID_GROUND_EXCLUDE = /(^|_)(Fence|Wall|Props|Grass_Fenced|Mound|Others)(_|\.|$)|Chair|Bench|Table|Trash|Lamp|Sign|Car|Truck|Tree|Bush|Flower|Graffiti|Door|Window|Barrier|Cone|Barrel|Box|Dumpster/i;
  const solidFiles = theme.files.filter((f) => !SOLID_GROUND_EXCLUDE.test(f));
  const files = (q
    ? solidFiles.filter((f) => f.toLowerCase().includes(q) || formatModernExteriorsLabel(f).toLowerCase().includes(q))
    : solidFiles
  ).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return files.map((file) => {
    const key = makeModernExteriorsKey(theme.short, file);
    return {
      key,
      label: formatModernExteriorsLabel(file),
      src: resolveModernExteriorsUrl(key) ?? '',
    };
  });
});

const groundVisibleEntries = computed(() =>
  groundFilteredEntries.value.slice(0, groundPageLimit.value)
);

watch([groundThemeKey, groundSearch], () => {
  groundPageLimit.value = 72;
  resetPaletteScroll();
});

const meActiveTheme = computed(() =>
  meManifest.value?.themes.find((t) => t.short === meThemeShort.value) ?? null
);

const paletteScrollRef = ref<HTMLElement | null>(null);
const showAllPropThemes = ref(false);
const visiblePropThemes = computed(() =>
  showAllPropThemes.value ? MODERN_EXTERIORS_THEMES : MODERN_EXTERIORS_THEMES.slice(0, 6)
);
function fitView(): void {
  const wrap = canvasWrapRef.value;
  if (!wrap) return;
  const pad = 48;
  const zx = (wrap.clientWidth - pad) / Math.max(1, worldW.value);
  const zy = (wrap.clientHeight - pad) / Math.max(1, worldH.value);
  zoom.value = Math.max(0.25, Math.min(2.5, Math.floor(Math.min(zx, zy) * 100) / 100));
  panX.value = Math.round((wrap.clientWidth - worldW.value * zoom.value) / 2);
  panY.value = Math.round((wrap.clientHeight - worldH.value * zoom.value) / 2);
  draw();
}

const dragTick = ref(0);

function resetPaletteScroll(): void {
  nextTick(() => {
    if (paletteScrollRef.value) paletteScrollRef.value.scrollTop = 0;
  });
}

const meFilteredFiles = computed(() => {
  const theme = meActiveTheme.value;
  if (!theme) return [];
  const q = meSearch.value.trim().toLowerCase();
  const list = q
    ? theme.files.filter(
        (f) => f.toLowerCase().includes(q) || formatModernExteriorsLabel(f).toLowerCase().includes(q)
      )
    : [...theme.files];
  return list.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
});

const meVisibleEntries = computed(() => {
  const theme = meActiveTheme.value;
  if (!theme) return [];
  return meFilteredFiles.value.slice(0, mePageLimit.value).map((file) => {
    const key = makeModernExteriorsKey(theme.short, file);
    return {
      key,
      file,
      label: formatModernExteriorsLabel(file),
      src: resolveModernExteriorsUrl(key) ?? '',
    };
  });
});

watch([meThemeShort, meSearch], () => {
  mePageLimit.value = 72;
  resetPaletteScroll();
});

watch(activeTool, () => {
  resetPaletteScroll();
});

function selectMeProp(key: string): void {
  arrangement.value = null;
  propWireMode.value = false;
  activeStampId.value = null;
  selectedPropKey.value = key;
  draw();
}

function drawPropOnCanvas(
  ctx: CanvasRenderingContext2D,
  key: string,
  img: HTMLImageElement,
  x: number,
  y: number
): void {
  const anim = isModernExteriorsAnimKey(key) ? getModernExteriorsAnimDef(key) : undefined;
  if (anim) {
    const frameIdx = Math.floor((performance.now() / 1000) * anim.fps) % anim.frames;
    ctx.drawImage(
      img,
      frameIdx * anim.frameW,
      0,
      anim.frameW,
      anim.frameH,
      x - anim.frameW / 2,
      y - anim.frameH / 2,
      anim.frameW,
      anim.frameH
    );
    return;
  }
  ctx.drawImage(img, x - img.naturalWidth / 2, y - img.naturalHeight / 2);
}

let meAnimTimer: number | null = null;
onMounted(() => {
  meAnimTimer = window.setInterval(() => {
    const hasAnimProp = doc.value.props.some((p) => isModernExteriorsAnimKey(p.key));
    const hoveringAnim = activeTool.value === 'props' && isModernExteriorsAnimKey(selectedPropKey.value);
    if (hasAnimProp || hoveringAnim) {
      draw();
    }
  }, 125);
});
onUnmounted(() => {
  if (meAnimTimer !== null) {
    window.clearInterval(meAnimTimer);
    meAnimTimer = null;
  }
});

function resolveAnyPropDef(key: string): PalettePropDef | undefined {
  const found = propDefMap.get(key);
  if (found) return found;
  if (isModernExteriorsAnimKey(key)) {
    const a = getModernExteriorsAnimDef(key);
    if (!a) return undefined;
    return {
      key: a.key,
      label: a.label,
      src: a.url,
      hitboxW: a.hitboxW,
      hitboxH: a.hitboxH,
      group: a.isGround ? 'decor' : a.isLowCover ? 'low' : 'cover',
      isGround: a.isGround,
      isLowCover: a.isLowCover,
      badge: '动态',
      badgeTone: 'danger',
    };
  }
  if (isModernExteriorsKey(key)) {
    const src = resolveModernExteriorsUrl(key);
    if (!src) return undefined;
    const isGround = mePlacementMode.value === 'ground';
    const isLow = mePlacementMode.value === 'low';
    const img = getImage(src);
    const natW = img && img.naturalWidth > 0 ? img.naturalWidth : 32;
    const natH = img && img.naturalHeight > 0 ? img.naturalHeight : 32;
    const hitboxW = isGround ? 0 : Math.max(16, Math.round(natW * 0.88));
    const hitboxH = isGround ? 0 : Math.max(12, Math.round(natH * (isLow ? 0.35 : 0.5)));
    return {
      key,
      label: formatModernExteriorsLabel(key.split('__').slice(2).join('__')),
      src,
      hitboxW,
      hitboxH,
      group: isGround ? 'decor' : isLow ? 'low' : 'cover',
      isGround,
      isLowCover: isLow,
      badge: isGround ? '装饰' : isLow ? '低掩' : 'ME',
      badgeTone: isGround ? 'decor' : isLow ? 'low' : 'cover',
    };
  }
  return undefined;
}

interface PropSlotEntry {
  groupId: string;
  displayLabel: string;
  variants: PalettePropDef[];
  activeDef: PalettePropDef;
  activeIndex: number;
}

const buildPropSlots = (items: PalettePropDef[]): PropSlotEntry[] => {
  const slots: PropSlotEntry[] = [];
  const seen = new Map<string, PropSlotEntry>();
  for (const p of items) {
    const gid = p.variantGroup ?? p.key;
    const existing = seen.get(gid);
    if (existing) {
      existing.variants.push(p);
    } else {
      const slot: PropSlotEntry = {
        groupId: gid,
        displayLabel: p.baseLabel ?? p.label,
        variants: [p],
        activeDef: p,
        activeIndex: 0,
      };
      seen.set(gid, slot);
      slots.push(slot);
    }
  }
  for (const slot of slots) {
    if (slot.variants.length > 1) {
      const savedKey = variantChoiceByGroup.value[slot.groupId];
      const idx = savedKey ? slot.variants.findIndex((v) => v.key === savedKey) : 0;
      const validIdx = idx >= 0 ? idx : 0;
      slot.activeIndex = validIdx;
      slot.activeDef = slot.variants[validIdx];
    }
  }
  return slots;
};

const groupedFilteredProps = computed<PropSlotEntry[]>(() => {
  const raw =
    selectedPropCategory.value === 'all'
      ? MAP_PROP_PALETTE
      : MAP_PROP_PALETTE.filter((p) => p.group === selectedPropCategory.value);
  return buildPropSlots(raw);
});

const selectedPropSlot = computed<PropSlotEntry | null>(() => {
  const all = buildPropSlots(MAP_PROP_PALETTE);
  return all.find((slot) => slot.variants.some((v) => v.key === selectedPropKey.value)) ?? null;
});

const selectedPropHasVariants = computed(
  () => activeTool.value === 'props' && (selectedPropSlot.value?.variants.length ?? 0) > 1
);

const isPropSlotSelected = (slot: PropSlotEntry): boolean =>
  slot.variants.some((v) => v.key === selectedPropKey.value);

const propCountByCat = (cat: 'all' | PropCategory) => {
  const raw =
    cat === 'all'
      ? MAP_PROP_PALETTE
      : MAP_PROP_PALETTE.filter((p) => p.group === cat);
  return buildPropSlots(raw).length;
};

function selectPropSlot(slot: PropSlotEntry): void {
  arrangement.value = null;
  if (isPropSlotSelected(slot) && slot.variants.length > 1) {
    cyclePropVariant(1, slot);
    return;
  }
  selectedPropKey.value = slot.activeDef.key;
  draw();
}

function setPropVariant(def: PalettePropDef): void {
  arrangement.value = null;
  if (def.variantGroup) {
    variantChoiceByGroup.value = {
      ...variantChoiceByGroup.value,
      [def.variantGroup]: def.key,
    };
  }
  selectedPropKey.value = def.key;
  draw();
}

function cyclePropVariant(step: 1 | -1, targetSlot?: PropSlotEntry): void {
  const slot = targetSlot ?? selectedPropSlot.value;
  if (!slot || slot.variants.length <= 1) return;
  const curIdx = Math.max(0, slot.variants.findIndex((v) => v.key === selectedPropKey.value));
  const nextIdx = (curIdx + step + slot.variants.length) % slot.variants.length;
  const nextDef = slot.variants[nextIdx];
  variantChoiceByGroup.value = {
    ...variantChoiceByGroup.value,
    [slot.groupId]: nextDef.key,
  };
  selectedPropKey.value = nextDef.key;
  notify(`${slot.displayLabel} · ${nextDef.variantLabel ?? nextDef.label} (${nextIdx + 1}/${slot.variants.length})`);
  draw();
}
const selectedContainer = ref<ContainerKind>('military_crate');
const selectedContainerTexKey = ref<string>('container_military_crate');
const containerVariantByGroup = ref<Record<string, string>>({});

interface ContainerSlotEntry {
  groupId: string;
  displayLabel: string;
  variants: (typeof MAP_CONTAINER_PALETTE)[number][];
  activeDef: (typeof MAP_CONTAINER_PALETTE)[number];
  activeIndex: number;
}

const groupedContainers = computed<ContainerSlotEntry[]>(() => {
  const slots: ContainerSlotEntry[] = [];
  const seen = new Map<string, ContainerSlotEntry>();
  for (const c of MAP_CONTAINER_PALETTE) {
    const gid = c.variantGroup ?? c.kind;
    const existing = seen.get(gid);
    if (existing) {
      existing.variants.push(c);
    } else {
      const slot: ContainerSlotEntry = {
        groupId: gid,
        displayLabel: c.baseLabel ?? c.label,
        variants: [c],
        activeDef: c,
        activeIndex: 0,
      };
      seen.set(gid, slot);
      slots.push(slot);
    }
  }
  for (const slot of slots) {
    if (slot.variants.length > 1) {
      const savedTex = containerVariantByGroup.value[slot.groupId];
      const idx = savedTex ? slot.variants.findIndex((v) => v.textureKey === savedTex) : 0;
      const validIdx = idx >= 0 ? idx : 0;
      slot.activeIndex = validIdx;
      slot.activeDef = slot.variants[validIdx];
    }
  }
  return slots;
});

const selectedContainerSlot = computed<ContainerSlotEntry | null>(
  () => groupedContainers.value.find((s) => s.variants.some((v) => v.textureKey === selectedContainerTexKey.value)) ?? null
);

const selectedContainerHasVariants = computed(
  () => activeTool.value === 'containers' && (selectedContainerSlot.value?.variants.length ?? 0) > 1
);

const isContainerSlotSelected = (slot: ContainerSlotEntry): boolean =>
  slot.variants.some((v) => v.textureKey === selectedContainerTexKey.value);

function selectContainerSlot(slot: ContainerSlotEntry): void {
  if (isContainerSlotSelected(slot) && slot.variants.length > 1) {
    cycleContainerVariant(1, slot);
    return;
  }
  selectedContainer.value = slot.activeDef.kind;
  selectedContainerTexKey.value = slot.activeDef.textureKey ?? `container_${slot.activeDef.kind}`;
  draw();
}

function cycleContainerVariant(step: 1 | -1, targetSlot?: ContainerSlotEntry): void {
  const slot = targetSlot ?? selectedContainerSlot.value;
  if (!slot || slot.variants.length <= 1) return;
  const curIdx = Math.max(0, slot.variants.findIndex((v) => v.textureKey === selectedContainerTexKey.value));
  const nextIdx = (curIdx + step + slot.variants.length) % slot.variants.length;
  const nextDef = slot.variants[nextIdx];
  const nextKey = nextDef.textureKey ?? `container_${nextDef.kind}`;
  containerVariantByGroup.value = {
    ...containerVariantByGroup.value,
    [slot.groupId]: nextKey,
  };
  selectedContainer.value = nextDef.kind;
  selectedContainerTexKey.value = nextKey;
  notify(`${slot.displayLabel} · ${nextDef.variantLabel ?? nextDef.label} (${nextIdx + 1}/${slot.variants.length})`);
  draw();
}
const selectedSpawn = ref<SpawnKind>('scavenger');
const spawnSubMode = ref<'place' | 'patrol'>('place');
type ColliderSubMode = 'draw' | 'toggle_prop';
const colliderSubMode = ref<ColliderSubMode>('draw');
const colliderBlockBullets = ref(true);
const showColliders = ref(true);
let colliderDragStart: { x: number; y: number } | null = null;
let colliderDragEnd: { x: number; y: number } | null = null;

// Overlays
const showGrid = ref(true);
const showHitboxes = ref(true);
const showDoorClear = ref(true);
const showBfsOverlay = ref(false);
const snapGrid = ref(true);

// Canvas & viewport state
const canvasRef = ref<HTMLCanvasElement | null>(null);
const canvasWrapRef = ref<HTMLDivElement | null>(null);
const zoom = ref(0.75);
const panX = ref(36);
const panY = ref(36);
const isPanning = ref(false);
const isDrawing = ref(false);
const isRightErasing = ref(false);
const spaceHeld = ref(false);
const shiftHeld = ref(false);
let panStartX = 0;
let panStartY = 0;
let panOriginX = 0;
let panOriginY = 0;

let lastBrushCell: GridPoint | null = null;
let dragStartCell: GridPoint | null = null;
let dragCurrentCell: GridPoint | null = null;
const hoverWorld = ref<{ x: number; y: number } | null>(null);
const hoverCell = ref<GridPoint | null>(null);
const pointerScreen = ref<{ x: number; y: number }>({ x: 0, y: 0 });

// Resize inputs
const editCols = ref(doc.value.cols);
const editRows = ref(doc.value.rows);

// BFS report
const bfsReport = ref<{
  ran: boolean;
  unreachableContainers: number;
  unreachableExtracts: number;
  visited: Uint8Array | null;
  grid: NavGrid | null;
}>({
  ran: false,
  unreachableContainers: 0,
  unreachableExtracts: 0,
  visited: null,
  grid: null,
});

// Image cache for canvas rendering
const imgCache = new Map<string, HTMLImageElement>();
function getImage(src: string): HTMLImageElement | null {
  const existing = imgCache.get(src);
  if (existing) return existing.complete && existing.naturalWidth > 0 ? existing : null;
  const img = new Image();
  img.src = src;
  img.onload = () => draw();
  imgCache.set(src, img);
  return null;
}

const tileSrcMap = new Map(MAP_TILE_PALETTE.map((t) => [t.key, t.src]));
const propDefMap = new Map(MAP_PROP_PALETTE.map((p) => [p.key, p]));
const containerSrcMap = new Map(
  MAP_CONTAINER_PALETTE.map((c) => [c.textureKey ?? `container_${c.kind}`, c.src])
);
const containerFallbackSrcMap = new Map<ContainerKind, string>();
for (const c of MAP_CONTAINER_PALETTE) {
  if (!containerFallbackSrcMap.has(c.kind)) containerFallbackSrcMap.set(c.kind, c.src);
}
const spawnColorMap = new Map(MAP_SPAWN_PALETTE.map((s) => [s.kind, s.color]));
const spawnLabelMap = new Map(MAP_SPAWN_PALETTE.map((s) => [s.kind, s.label]));
const spawnDefMap = new Map(MAP_SPAWN_PALETTE.map((s) => [s.kind, s]));
const allEnemyAffixList = Object.values(ENEMY_AFFIX_DEFS);

const selectedSpawnId = ref<string | null>(null);
const selectedPlacedSpawn = computed<PlacedSpawn | null>(
  () => doc.value.spawns.find((s) => s.id === selectedSpawnId.value) ?? null
);

function getDefaultSpawnStats(sp: PlacedSpawn) {
  const lv = (sp.level ?? (sp.kind === 'boss' || sp.kind === 'raider_chief' ? 5 : sp.kind === 'heavy_gunner' ? 4 : sp.kind === 'shield' || sp.kind === 'mercenary' ? 3 : sp.kind === 'sniper' || sp.kind === 'smuggler' ? 2 : 1)) as GearTier;
  const mult = ENEMY_TIER_MULTIPLIERS[lv] ?? ENEMY_TIER_MULTIPLIERS[1];
  const baseHp =
    sp.kind === 'boss' ? RANGED_ENEMY_CONFIG.boss.hp
      : sp.kind === 'raider_chief' ? RAIDER_CHIEF_CONFIG.hp
        : sp.kind === 'sniper' ? SNIPER_ENEMY_CONFIG.hp
          : sp.kind === 'shield' ? SHIELD_ENEMY_CONFIG.hp
            : sp.kind === 'heavy_gunner' ? HEAVY_GUNNER_CONFIG.hp
        : sp.kind === 'dazhuang' ? RAID_COMBAT_CONFIG.dazhuang.hp
          : sp.kind === 'burrow_nest' ? BURROW_NEST_CONFIG.hp
            : sp.kind === 'burrow_black_bug' ? BURROW_BLACK_BUG_CONFIG.hp
              : sp.kind === 'burrow_red_bug' ? BURROW_RED_BUG_CONFIG.hp
                : sp.kind === 'wasteland_hound' ? WASTELAND_HOUND_CONFIG.hp
                  : sp.kind === 'acid_sac_beast' ? ACID_SAC_BEAST_CONFIG.hp
                    : sp.kind === 'carrion_crawler' ? CARRION_CRAWLER_CONFIG.hp
                      : sp.kind === 'mercenary' ? RANGED_ENEMY_CONFIG.mercenary.hp
                        : sp.kind === 'smuggler' ? SMUGGLER_ENEMY_CONFIG.hp
                          : sp.kind === 'militia_pipe' ? MILITIA_ENEMY_CONFIG.pipe.hp
                            : sp.kind === 'militia_bat' ? MILITIA_ENEMY_CONFIG.bat.hp
                              : RANGED_ENEMY_CONFIG.scavenger.hp;
  const baseArmor =
    sp.kind === 'boss' ? RANGED_ENEMY_CONFIG.boss.armorDurability
      : sp.kind === 'raider_chief' ? RAIDER_CHIEF_CONFIG.armorDurability
        : sp.kind === 'sniper' ? SNIPER_ENEMY_CONFIG.armorDurability
          : sp.kind === 'shield' ? SHIELD_ENEMY_CONFIG.armorDurability
            : sp.kind === 'heavy_gunner' ? HEAVY_GUNNER_CONFIG.armorDurability
        : sp.kind === 'burrow_nest' ? BURROW_NEST_CONFIG.armorDurability
          : sp.kind === 'burrow_black_bug' ? BURROW_BLACK_BUG_CONFIG.armorDurability
            : sp.kind === 'burrow_red_bug' ? BURROW_RED_BUG_CONFIG.armorDurability
              : sp.kind === 'wasteland_hound' ? WASTELAND_HOUND_CONFIG.armorDurability
                : sp.kind === 'acid_sac_beast' ? ACID_SAC_BEAST_CONFIG.armorDurability
                  : sp.kind === 'carrion_crawler' ? CARRION_CRAWLER_CONFIG.armorDurability
                    : sp.kind === 'mercenary' ? RANGED_ENEMY_CONFIG.mercenary.armorDurability
                      : sp.kind === 'smuggler' ? SMUGGLER_ENEMY_CONFIG.armorDurability
                        : sp.kind === 'militia_pipe' ? MILITIA_ENEMY_CONFIG.pipe.armorDurability
                          : sp.kind === 'militia_bat' ? MILITIA_ENEMY_CONFIG.bat.armorDurability
                            : RANGED_ENEMY_CONFIG.scavenger.armorDurability;
  const baseDmg =
    sp.kind === 'boss' ? RANGED_ENEMY_CONFIG.boss.bulletDamage
      : sp.kind === 'raider_chief' ? RAIDER_CHIEF_CONFIG.bulletDamage
        : sp.kind === 'sniper' ? SNIPER_ENEMY_CONFIG.bulletDamage
          : sp.kind === 'shield' ? SHIELD_ENEMY_CONFIG.damage
            : sp.kind === 'heavy_gunner' ? HEAVY_GUNNER_CONFIG.bulletDamage
        : sp.kind === 'dazhuang' ? RAID_COMBAT_CONFIG.dazhuang.chargeDamage
          : sp.kind === 'burrow_nest' ? 0
            : sp.kind === 'burrow_black_bug' ? BURROW_BLACK_BUG_CONFIG.damage
              : sp.kind === 'burrow_red_bug' ? BURROW_RED_BUG_CONFIG.explosionDamage
                : sp.kind === 'wasteland_hound' ? WASTELAND_HOUND_CONFIG.damage
                  : sp.kind === 'acid_sac_beast' ? ACID_SAC_BEAST_CONFIG.projectileDamage
                    : sp.kind === 'carrion_crawler' ? CARRION_CRAWLER_CONFIG.damage
                      : sp.kind === 'mercenary' ? RANGED_ENEMY_CONFIG.mercenary.bulletDamage
                        : sp.kind === 'smuggler' ? SMUGGLER_ENEMY_CONFIG.bulletDamage
                          : sp.kind === 'militia_pipe' ? MILITIA_ENEMY_CONFIG.pipe.damage
                            : sp.kind === 'militia_bat' ? MILITIA_ENEMY_CONFIG.bat.damage
                              : RANGED_ENEMY_CONFIG.scavenger.bulletDamage;
  const baseSpeed =
    sp.kind === 'boss' ? RANGED_ENEMY_CONFIG.boss.chaseSpeed
      : sp.kind === 'raider_chief' ? RAIDER_CHIEF_CONFIG.chaseSpeed
        : sp.kind === 'sniper' ? SNIPER_ENEMY_CONFIG.chaseSpeed
          : sp.kind === 'shield' ? SHIELD_ENEMY_CONFIG.chaseSpeed
            : sp.kind === 'heavy_gunner' ? HEAVY_GUNNER_CONFIG.chaseSpeed
        : sp.kind === 'dazhuang' ? RAID_COMBAT_CONFIG.dazhuang.walkSpeed
          : sp.kind === 'burrow_nest' ? 0
            : sp.kind === 'burrow_black_bug' ? BURROW_BLACK_BUG_CONFIG.chaseSpeed
              : sp.kind === 'burrow_red_bug' ? BURROW_RED_BUG_CONFIG.chaseSpeed
                : sp.kind === 'wasteland_hound' ? WASTELAND_HOUND_CONFIG.chaseSpeed
                  : sp.kind === 'acid_sac_beast' ? ACID_SAC_BEAST_CONFIG.chaseSpeed
                    : sp.kind === 'carrion_crawler' ? CARRION_CRAWLER_CONFIG.chaseSpeed
                      : sp.kind === 'mercenary' ? RANGED_ENEMY_CONFIG.mercenary.chaseSpeed
                        : sp.kind === 'smuggler' ? SMUGGLER_ENEMY_CONFIG.fleeSpeed
                          : sp.kind === 'militia_pipe' ? MILITIA_ENEMY_CONFIG.pipe.chaseSpeed
                            : sp.kind === 'militia_bat' ? MILITIA_ENEMY_CONFIG.bat.chaseSpeed
                              : RANGED_ENEMY_CONFIG.scavenger.chaseSpeed;
  return {
    hp: Math.round(baseHp * mult.hpMult),
    armor: Math.round(baseArmor * mult.armorDurabilityMult),
    damage: Math.round(baseDmg * mult.damageMult),
    speed: Math.round(baseSpeed * mult.speedMult),
  };
}

const MELEE_SPAWN_KINDS = new Set<SpawnKind>([
  'militia_pipe',
  'militia_bat',
  'shield',
  'dazhuang',
  'wasteland_hound',
  'carrion_crawler',
]);

function getSpawnAttackType(kind: SpawnKind): 'melee' | 'ranged' {
  return MELEE_SPAWN_KINDS.has(kind) ? 'melee' : 'ranged';
}

function isSpawnAffixCompatible(sp: PlacedSpawn, id: EnemyAffixId): boolean {
  return isAffixCompatibleWithAttackType(id, getSpawnAttackType(sp.kind));
}

function toggleSpawnAffix(sp: PlacedSpawn, id: EnemyAffixId): void {
  if (!sp.affixes) sp.affixes = [];
  const idx = sp.affixes.indexOf(id);
  if (idx >= 0) {
    sp.affixes.splice(idx, 1);
    draw();
    return;
  }
  if (!isSpawnAffixCompatible(sp, id)) return;
  sp.affixes.push(id);
  draw();
}

function getEditorEnemyHitbox(
  kind: SpawnKind,
  drawScale: number,
  frameH: number,
  isBottomOrigin: boolean
): { offsetY: number; rx: number; ry: number } {
  // 将 RaidScene 基于脚底原点的偏移转换为编辑器居中绘制的偏移
  const originShift = isBottomOrigin ? Math.round((frameH * drawScale) * 0.43) : 0;
  if (kind === 'burrow_nest') return { offsetY: originShift - 38 * drawScale, rx: 46 * drawScale, ry: 38 * drawScale };
  if (kind === 'burrow_black_bug' || kind === 'burrow_red_bug') {
    return { offsetY: originShift - 16 * drawScale, rx: 20 * drawScale, ry: 16 * drawScale };
  }
  if (kind === 'heavy_gunner') return { offsetY: originShift - 54 * drawScale, rx: 36 * drawScale, ry: 52 * drawScale };
  if (kind === 'raider_chief') return { offsetY: originShift - 58 * drawScale, rx: 36 * drawScale, ry: 56 * drawScale };
  if (kind === 'dazhuang') return { offsetY: originShift - 44 * drawScale, rx: 30 * drawScale, ry: 48 * drawScale };
  if (kind === 'sniper' || kind === 'shield') {
    return { offsetY: originShift - 42 * drawScale, rx: 28 * drawScale, ry: 44 * drawScale };
  }
  if (kind === 'wasteland_hound' || kind === 'acid_sac_beast' || kind === 'carrion_crawler') {
    return { offsetY: originShift - 28 * drawScale, rx: 32 * drawScale, ry: 28 * drawScale };
  }
  return { offsetY: -4 * drawScale, rx: 24 * drawScale, ry: 38 * drawScale };
}

function getDefaultSpawnScale(sp: PlacedSpawn): number {
  return sp.kind === 'heavy_gunner'
    ? HEAVY_GUNNER_CONFIG.defaultScale
    : sp.kind === 'sniper'
      ? SNIPER_ENEMY_CONFIG.defaultScale
      : sp.kind === 'shield'
        ? SHIELD_ENEMY_CONFIG.defaultScale
        : sp.kind === 'raider_chief'
          ? RAIDER_CHIEF_CONFIG.defaultScale
          : sp.kind === 'dazhuang'
      ? RAID_COMBAT_CONFIG.dazhuang.defaultScale
      : sp.kind === 'wasteland_hound'
        ? WASTELAND_HOUND_CONFIG.defaultScale
        : sp.kind === 'acid_sac_beast'
          ? ACID_SAC_BEAST_CONFIG.defaultScale
          : sp.kind === 'carrion_crawler'
            ? CARRION_CRAWLER_CONFIG.defaultScale
            : sp.kind === 'burrow_nest'
              ? BURROW_NEST_CONFIG.defaultScale
              : sp.kind === 'burrow_black_bug'
                ? BURROW_BLACK_BUG_CONFIG.defaultScale
                : sp.kind === 'burrow_red_bug'
                  ? BURROW_RED_BUG_CONFIG.defaultScale
                  : sp.kind === 'boss'
                    ? RANGED_ENEMY_CONFIG.boss.defaultScale
                    : sp.kind === 'mercenary'
                      ? RANGED_ENEMY_CONFIG.mercenary.defaultScale
                      : sp.kind === 'smuggler'
                        ? SMUGGLER_ENEMY_CONFIG.defaultScale
                        : sp.kind === 'militia_pipe'
                          ? MILITIA_ENEMY_CONFIG.pipe.defaultScale
                          : sp.kind === 'militia_bat'
                            ? MILITIA_ENEMY_CONFIG.bat.defaultScale
                            : RANGED_ENEMY_CONFIG.scavenger.defaultScale;
}

function resetSpawnOverrides(sp: PlacedSpawn): void {
  sp.level = undefined;
  sp.hpOverride = undefined;
  sp.armorDurabilityOverride = undefined;
  sp.damageOverride = undefined;
  sp.penLevelOverride = undefined;
  sp.chaseSpeedOverride = undefined;
  sp.scaleOverride = undefined;
  sp.faction = undefined;
  sp.affixes = [];
  draw();
}

function clearPatrolPoints(sp: PlacedSpawn): void {
  pushHistory();
  sp.patrolPoints = [];
  draw();
  notify('已清空巡逻路径');
}

function startEditPatrol(): void {
  activeTool.value = 'spawns';
  spawnSubMode.value = 'patrol';
  notify('点击画布添加巡逻路径点，右键路径点可删除');
}

function lineHitsBlockedWall(nav: NavGrid, x1: number, y1: number, x2: number, y2: number): boolean {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(1, Math.ceil(dist / 16));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    const gx = Math.floor(x / nav.cellSize);
    const gy = Math.floor(y / nav.cellSize);
    if (nav.getCell(gx, gy) === 1) return true;
  }
  return false;
}

function deleteSelectedSpawn(): void {
  if (!selectedSpawnId.value) return;
  pushHistory();
  doc.value.spawns = doc.value.spawns.filter((s) => s.id !== selectedSpawnId.value);
  selectedSpawnId.value = null;
  draw();
}

function duplicateSelectedSpawn(): void {
  const sp = selectedPlacedSpawn.value;
  if (!sp || sp.kind === 'player_spawn') return;
  pushHistory();
  const copy: PlacedSpawn = {
    ...sp,
    id: uid('sp'),
    x: sp.x + 48,
    y: sp.y + 12,
    ...(sp.affixes ? { affixes: [...sp.affixes] } : {}),
  };
  doc.value.spawns.push(copy);
  selectedSpawnId.value = copy.id;
  draw();
}

const worldW = computed(() => doc.value.cols * doc.value.tileSize);
const worldH = computed(() => doc.value.rows * doc.value.tileSize);
const wallCount = computed(() => ensureWallGrid(doc.value).reduce((s, v) => s + (v > 0 ? 1 : 0), 0));

const dragSizeBadge = computed(() => {
  void dragTick.value;
  if (activeTool.value === 'colliders' && colliderSubMode.value === 'draw' && isDrawing.value && colliderDragStart && colliderDragEnd) {
    const rw = Math.round(Math.abs(colliderDragEnd.x - colliderDragStart.x));
    const rh = Math.round(Math.abs(colliderDragEnd.y - colliderDragStart.y));
    return `${rw} × ${rh} px`;
  }
  if (!isDrawing.value || !dragStartCell || !dragCurrentCell) return '';
  const w = Math.abs(dragCurrentCell.gx - dragStartCell.gx) + 1;
  const h = Math.abs(dragCurrentCell.gy - dragStartCell.gy) + 1;
  if (activeTool.value === 'ground' && groundSubMode.value === 'rect') {
    return `${w} × ${h} 格`;
  }
  if (activeTool.value === 'walls') {
    if (wallSubMode.value === 'line' && !shiftHeld.value) {
      return `${Math.max(w, h)} 格墙`;
    }
    return `${w} × ${h} 格`;
  }
  return '';
});

function notify(msg: string): void {
  toastMsg.value = msg;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastMsg.value = ''), 2400);
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function switchMode(mode: MapDocMode): void {
  doc.value = createEmptyMapDocument(mode);
  ensureWallGrid(doc.value);
  undoStack.value = [];
  redoStack.value = [];
  editCols.value = doc.value.cols;
  editRows.value = doc.value.rows;
  zoom.value = mode === 'prefab' ? 0.78 : 0.45;
  panX.value = 32;
  panY.value = 32;
  bfsReport.value = { ran: false, unreachableContainers: 0, unreachableExtracts: 0, visited: null, grid: null };
  showBfsOverlay.value = false;
  draw();
}

function loadDefaultCatastrophe(): void {
  const current = doc.value;
  const defaultGround = current.mode === 'prefab' ? 'me__city_terrains__ME_Singles_City_Terrains_32x32_Sidewalk_1_9' : 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22';
  const hasContent = current.spawns.length > 0 || current.props.length > 0 || current.containers.length > 0
    || current.doors.length > 0 || current.walls.length > 0 || (current.colliders?.length ?? 0) > 0
    || current.wallGrid?.some((cell) => cell !== 0) || !!current.catastrophe
    || current.extracts.length > 0 || current.ground.some((tile) => tile !== defaultGround)
    || current.cols !== (current.mode === 'prefab' ? 22 : 50) || current.rows !== (current.mode === 'prefab' ? 16 : 36);
  if (hasContent && !window.confirm('载入默认灾变测试图将替换当前地图，请先保存需要保留的修改。是否继续？')) return;
  loadDoc(createDefaultCatastropheMap());
  showCatastropheEditor.value = true;
  showCatastropheOverlay.value = true;
  selectedSpawnId.value = null;
  void nextTick(() => {
    const wrap = canvasWrapRef.value;
    if (wrap) {
      zoom.value = Math.min((wrap.clientWidth - 56) / worldW.value, (wrap.clientHeight - 56) / worldH.value, 1);
      panX.value = (wrap.clientWidth - worldW.value * zoom.value) / 2;
      panY.value = (wrap.clientHeight - worldH.value * zoom.value) / 2;
    }
    draw();
  });
}

function locateCatastrophe(position: { x: number; y: number }): void {
  const wrap = canvasWrapRef.value;
  if (!wrap) return;
  zoom.value = Math.max(0.5, zoom.value);
  panX.value = wrap.clientWidth / 2 - position.x * zoom.value;
  panY.value = wrap.clientHeight / 2 - position.y * zoom.value;
  draw();
}

function drawCatastropheOverlay(ctx: CanvasRenderingContext2D): void {
  const definition = doc.value.catastrophe;
  if (!definition || !showCatastropheOverlay.value) return;
  ctx.save();
  const fontSize = Math.max(9, 11 / zoom.value);
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const label = (text: string, x: number, y: number, color: string) => {
    const padding = 4 / zoom.value;
    ctx.fillStyle = 'rgba(5, 10, 16, 0.88)';
    ctx.fillRect(x, y, ctx.measureText(text).width + padding * 2, fontSize + padding * 2);
    ctx.fillStyle = color;
    ctx.fillText(text, x + padding, y + padding);
  };

  // 闸门
  for (const gate of definition.gates) {
    const color = gate.initiallyOpen ? '#86efac' : '#fb923c';
    ctx.fillStyle = gate.initiallyOpen ? 'rgba(74, 222, 128, 0.14)' : 'rgba(251, 146, 60, 0.36)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3 / zoom.value;
    ctx.fillRect(gate.x, gate.y, gate.w, gate.h);
    ctx.strokeRect(gate.x, gate.y, gate.w, gate.h);
    label(`闸门 ${gate.name} · ${gate.initiallyOpen ? '开' : '关'}`, gate.x, gate.y + gate.h + 3 / zoom.value, color);
  }

  // 交互终端 / 补给站
  for (const con of definition.consoles) {
    const color = con.shop ? '#fcd34d' : '#d8b4fe';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2 / zoom.value;
    ctx.setLineDash([4 / zoom.value, 4 / zoom.value]);
    ctx.beginPath();
    ctx.arc(con.x, con.y, Math.max(0, Number(con.radius) || 0), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const size = 12 / zoom.value;
    ctx.fillStyle = con.shop ? '#9a720b' : '#6b31a0';
    ctx.fillRect(con.x - size, con.y - size, size * 2, size * 2);
    ctx.strokeRect(con.x - size, con.y - size, size * 2, size * 2);
    label(`${con.shop ? '' : ''} ${con.name}`, con.x + size, con.y - size, color);
  }

  // 触发器条件区域（高亮当前选中触发器）
  for (const tr of definition.triggers) {
    const isSel = tr.id === catSelectedTriggerId.value;
    for (const cond of tr.conditions) {
      if (cond.type !== 'region_enter') continue;
      const r = cond.rect;
      ctx.fillStyle = isSel ? 'rgba(56, 189, 248, 0.22)' : 'rgba(56, 189, 248, 0.08)';
      ctx.strokeStyle = isSel ? '#38bdf8' : 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = (isSel ? 3 : 1.5) / zoom.value;
      ctx.setLineDash([8 / zoom.value, 5 / zoom.value]);
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.setLineDash([]);
      label(`区域 ${cond.regionName} (${tr.name})`, r.x, r.y, isSel ? '#e0f2fe' : '#7dd3fc');
    }

    // 触发器刷怪点编号圆圈
    for (const ef of tr.effects) {
      if (ef.type !== 'spawn_wave') continue;
      if (!isSel && catSelectedTriggerId.value) continue;
      ef.points.forEach((pt, idx) => {
        const rad = 14 / zoom.value;
        ctx.fillStyle = isSel ? 'rgba(255, 107, 107, 0.85)' : 'rgba(255, 140, 26, 0.45)';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5 / zoom.value;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), pt.x, pt.y);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
      });
    }
  }

  // 正在画布拉框拾取区域/闸门时的实时虚线框
  if (catPickDragStart && catPickDragEnd) {
    const x = Math.min(catPickDragStart.x, catPickDragEnd.x);
    const y = Math.min(catPickDragStart.y, catPickDragEnd.y);
    const w = Math.abs(catPickDragEnd.x - catPickDragStart.x);
    const h = Math.abs(catPickDragEnd.y - catPickDragStart.y);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5 / zoom.value;
    ctx.setLineDash([6 / zoom.value, 4 / zoom.value]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
    label(`${Math.round(w)} × ${Math.round(h)}`, x, y, '#fff');
  }
  ctx.restore();
}

function applyResize(): void {
  pushHistory();
  const newCols = Math.max(8, Math.min(120, Math.round(editCols.value)));
  const newRows = Math.max(8, Math.min(90, Math.round(editRows.value)));
  const fill = doc.value.mode === 'prefab' ? 'me__city_terrains__ME_Singles_City_Terrains_32x32_Sidewalk_1_9' : 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22';
  const oldWalls = ensureWallGrid(doc.value);
  const nextGround = new Array<string>(newCols * newRows).fill(fill);
  const nextWalls = new Array<number>(newCols * newRows).fill(0);
  for (let y = 0; y < Math.min(doc.value.rows, newRows); y++) {
    for (let x = 0; x < Math.min(doc.value.cols, newCols); x++) {
      nextGround[y * newCols + x] = doc.value.ground[y * doc.value.cols + x] || fill;
      nextWalls[y * newCols + x] = oldWalls[y * doc.value.cols + x] || 0;
    }
  }
  doc.value.cols = newCols;
  doc.value.rows = newRows;
  doc.value.ground = nextGround;
  doc.value.wallGrid = nextWalls;
  editCols.value = newCols;
  editRows.value = newRows;
  draw();
  notify(`画布已调整为 ${newCols}×${newRows}`);
}

function buildNavGrid(): NavGrid {
  const nav = new NavGrid(worldW.value, worldH.value, 32);
  const wg = ensureWallGrid(doc.value);
  const ts = doc.value.tileSize;
  for (let gy = 0; gy < doc.value.rows; gy++) {
    for (let gx = 0; gx < doc.value.cols; gx++) {
      if (wg[gy * doc.value.cols + gx] > 0) {
        nav.markBlockedRect(gx * ts, gy * ts, (gx + 1) * ts, (gy + 1) * ts);
      }
    }
  }
  for (const p of doc.value.props) {
    if (!p.isGround && !p.isLowCover && !p.ignoreCollision && !p.attachedTo && p.hitboxW > 0 && p.hitboxH > 0) {
      nav.markBlockedRect(p.x - p.hitboxW / 2, p.y - p.hitboxH / 2, p.x + p.hitboxW / 2, p.y + p.hitboxH / 2);
    }
  }
  for (const col of doc.value.colliders ?? []) {
    if (col.blockBullets) {
      nav.markBlockedRect(col.x, col.y, col.x + col.w, col.y + col.h);
    }
  }
  for (const d of doc.value.doors) {
    nav.markDoorClearance(d.x, d.y, d.side, 96, 96);
  }
  return nav;
}

function runBfsCheck(): void {
  const nav = buildNavGrid();
  const playerSp = doc.value.spawns.find((s) => s.kind === 'player_spawn');
  const startX = playerSp ? playerSp.x : 64;
  const startY = playerSp ? playerSp.y : 64;
  const visited = nav.bfsReachableFrom(startX, startY);
  const badContainers = nav.findUnreachableTargets(startX, startY, doc.value.containers, visited);
  const badExtracts = nav.findUnreachableTargets(startX, startY, doc.value.extracts, visited);
  bfsReport.value = {
    ran: true,
    unreachableContainers: badContainers.length,
    unreachableExtracts: badExtracts.length,
    visited,
    grid: nav,
  };
  showBfsOverlay.value = true;
  draw();
  if (badContainers.length === 0 && badExtracts.length === 0) {
    notify('BFS 校验通过：所有物资箱与撤离点均可到达！');
  } else {
    notify(`发现 ${badContainers.length} 个不可达物资箱、${badExtracts.length} 个不可达撤离点`);
  }
}

function screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
  const canvas = canvasRef.value;
  if (!canvas) return { x: 0, y: 0 };
  const rect = canvas.getBoundingClientRect();
  return {
    x: (clientX - rect.left - panX.value) / zoom.value,
    y: (clientY - rect.top - panY.value) / zoom.value,
  };
}

function worldToCell(wx: number, wy: number): GridPoint {
  const ts = doc.value.tileSize;
  return {
    gx: Math.max(0, Math.min(doc.value.cols - 1, Math.floor(wx / ts))),
    gy: Math.max(0, Math.min(doc.value.rows - 1, Math.floor(wy / ts))),
  };
}

function snapCoord(wx: number, wy: number): { x: number; y: number } {
  if (!snapGrid.value) return { x: Math.round(wx), y: Math.round(wy) };
  const half = doc.value.tileSize / 2;
  return {
    x: Math.floor(wx / half) * half + half / 2,
    y: Math.floor(wy / half) * half + half / 2,
  };
}

function paintBrushStroke(from: GridPoint, to: GridPoint): void {
  const line = bresenhamLine(from.gx, from.gy, to.gx, to.gy);
  let minX = doc.value.cols;
  let minY = doc.value.rows;
  let maxX = -1;
  let maxY = -1;
  for (const pt of line) {
    const cells = getBrushCells(pt.gx, pt.gy, brushSize.value, doc.value.cols, doc.value.rows);
    for (const c of cells) {
      doc.value.ground[c.gy * doc.value.cols + c.gx] = selectedTileEncoded.value;
      if (c.gx < minX) minX = c.gx;
      if (c.gy < minY) minY = c.gy;
      if (c.gx > maxX) maxX = c.gx;
      if (c.gy > maxY) maxY = c.gy;
    }
  }
  if (meAutoTile.value && maxX >= minX && maxY >= minY) {
    applyMeAutotileRegion(doc.value.ground, doc.value.cols, doc.value.rows, minX, minY, maxX, maxY);
  }
}

function eraseAt(wx: number, wy: number): void {
  const sel = selectedPlacedSpawn.value;
  if (sel?.patrolPoints && sel.patrolPoints.length > 0) {
    const wpIdx = sel.patrolPoints.findIndex((pt) => Math.hypot(pt.x - wx, pt.y - wy) < 22);
    if (wpIdx >= 0) {
      sel.patrolPoints.splice(wpIdx, 1);
      draw();
      return;
    }
  }
  const hitR = 30;
  const rmClosest = <T extends { x: number; y: number }>(arr: T[]): boolean => {
    const idx = arr.findIndex((o) => Math.hypot(o.x - wx, o.y - wy) < hitR);
    if (idx >= 0) {
      arr.splice(idx, 1);
      return true;
    }
    return false;
  };
  // Hit-test props by their actual rendered image rectangle (fixes deleting large tents/tanks/cars)
  for (let i = doc.value.props.length - 1; i >= 0; i--) {
    const p = doc.value.props[i];
    const animDef = isModernExteriorsAnimKey(p.key) ? getModernExteriorsAnimDef(p.key) : undefined;
    const def = resolveAnyPropDef(p.key);
    const img = def ? getImage(def.src) : null;
    const rw = animDef ? animDef.frameW : img && img.naturalWidth > 0 ? img.naturalWidth : Math.max(32, p.hitboxW || 32);
    const rh = animDef ? animDef.frameH : img && img.naturalHeight > 0 ? img.naturalHeight : Math.max(32, p.hitboxH || 32);
    if (wx >= p.x - rw / 2 && wx <= p.x + rw / 2 && wy >= p.y - rh / 2 && wy <= p.y + rh / 2) {
      for (const child of doc.value.props) if (child.attachedTo === p.id) delete child.attachedTo;
      doc.value.props.splice(i, 1);
      bfsReport.value.ran = false;
      draw();
      return;
    }
  }
  if (
    rmClosest(doc.value.spawns) ||
    rmClosest(doc.value.containers) ||
    rmClosest(doc.value.doors) ||
    rmClosest(doc.value.extracts)
  ) {
    bfsReport.value.ran = false;
    draw();
    return;
  }

  // Delete air-wall collider under cursor
  if (doc.value.colliders && doc.value.colliders.length > 0) {
    const colIdx = doc.value.colliders.findIndex(
      (col) => wx >= col.x && wx <= col.x + col.w && wy >= col.y && wy <= col.y + col.h
    );
    if (colIdx >= 0) {
      doc.value.colliders.splice(colIdx, 1);
      bfsReport.value.ran = false;
      draw();
      return;
    }
  }

  const c = worldToCell(wx, wy);
  const wg = ensureWallGrid(doc.value);
  const idx = c.gy * doc.value.cols + c.gx;
  const canEraseWall = activeTool.value === 'walls' || activeTool.value === 'erase';
  const canEraseGround = activeTool.value === 'ground' || activeTool.value === 'erase';
  if (canEraseWall && wg[idx] > 0) {
    wg[idx] = 0;
  } else if (canEraseGround) {
    doc.value.ground[idx] = 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22';
  } else {
    return;
  }
  bfsReport.value.ran = false;
  draw();
}

function placeDoorAtCell(gx: number, gy: number): void {
  const wg = ensureWallGrid(doc.value);
  const cols = doc.value.cols;
  const rows = doc.value.rows;
  const ts = doc.value.tileSize;
  const side = detectDoorSide(wg, cols, rows, gx, gy);
  const width = selectedDoorWidth.value;

  // Carve 1-tile or 2-tile doorway out of wallGrid
  wg[gy * cols + gx] = 0;
  let doorX = (gx + 0.5) * ts;
  let doorY = (gy + 0.5) * ts;
  if (width === 2) {
    if (side === 'left' || side === 'right') {
      if (gy + 1 < rows) {
        wg[(gy + 1) * cols + gx] = 0;
        doorY = (gy + 1) * ts;
      }
    } else {
      if (gx + 1 < cols) {
        wg[gy * cols + (gx + 1)] = 0;
        doorX = (gx + 1) * ts;
      }
    }
  }

  // Replace any existing overlapping door at this spot instead of stacking duplicates
  doc.value.doors = doc.value.doors.filter(
    (existing) => Math.hypot(existing.x - doorX, existing.y - doorY) > 28
  );
  doc.value.doors.push({
    id: uid('d'),
    x: doorX,
    y: doorY,
    side,
    doorKind: selectedDoorKind.value,
    doorWidth: width,
  });
  notify(`已在墙体开洞并放置 ${width} 格${selectedDoorKind.value === 'iron' ? '铁门' : '木门'}`);
}

function plannedProps(anchor: { x: number; y: number }) {
  const parts = arrangement.value?.parts ?? [{ key: selectedPropKey.value, dx: 0, dy: 0 }];
  return parts.flatMap(part => {
    const def = resolveAnyPropDef(part.key);
    return def ? [{ def, x: anchor.x + part.dx, y: anchor.y + part.dy }] : [];
  });
}

function placeSingleAt(wx: number, wy: number): void {
  const ts = doc.value.tileSize;
  if (wx < 0 || wy < 0 || wx >= worldW.value || wy >= worldH.value) return;

  if (activeTool.value === 'doors') {
    pushHistory();
    const cell = worldToCell(wx, wy);
    placeDoorAtCell(cell.gx, cell.gy);
  } else if (activeTool.value === 'props') {
    // 整组预设（Stamp）一键盖章：多层地表 + 自动拼接 + 贴花 + 建筑/物件/动态精灵
    if (activeStamp.value) {
      const st = activeStamp.value;
      const cell = worldToCell(wx, wy);
      const ox = Math.max(0, Math.min(doc.value.cols - st.wCells, cell.gx - Math.floor(st.wCells / 2)));
      const oy = Math.max(0, Math.min(doc.value.rows - st.hCells, cell.gy - Math.floor(st.hCells / 2)));
      pushHistory();
      for (const t of st.tiles) {
        const gx = ox + t.dx;
        const gy = oy + t.dy;
        if (gx >= 0 && gy >= 0 && gx < doc.value.cols && gy < doc.value.rows) {
          doc.value.ground[gy * doc.value.cols + gx] = t.key;
        }
      }
      // 保留预设自带的手工过渡切片，不再用自动拼接覆盖
      doc.value.props.push(...stampToPlacedProps(st, ox, oy, ts));
      bfsReport.value.ran = false;
      notify(`已盖章「${st.label}」（可按 Ctrl+Z 一步撤销）`);
      draw();
      return;
    }
    const p = snapCoord(wx, wy);
    const parts = plannedProps(p);
    if (!parts.length) return;
    const nav = buildNavGrid();
    for (const { def, x, y } of parts) {
      if (x < 0 || y < 0 || x >= worldW.value || y >= worldH.value) {
        notify('组合超出地图边界');
        return;
      }
      if (!def.isGround && !def.isLowCover && !nav.isDoorClear(x, y, def.hitboxW, def.hitboxH, 8)) {
        notify('该位置位于门前禁放区内');
        return;
      }
    }
    pushHistory();
    for (const { def, x, y } of parts) {
      doc.value.props.push({ id: uid('p'), key: def.key, x, y, hitboxW: def.hitboxW,
        hitboxH: def.hitboxH, isLowCover: def.isLowCover, isGround: def.isGround });
    }
  } else if (activeTool.value === 'containers') {
    pushHistory();
    const p = snapCoord(wx, wy);
    const def = MAP_CONTAINER_PALETTE.find(
      (c) => (c.textureKey ?? `container_${c.kind}`) === selectedContainerTexKey.value
    );
    const texKey = def?.textureKey ?? `container_${selectedContainer.value}`;
    doc.value.containers.push({
      id: uid('c'),
      kind: selectedContainer.value,
      name: def?.baseLabel ?? def?.label ?? '物资箱',
      x: p.x,
      y: p.y,
      textureKey: texKey !== `container_${selectedContainer.value}` ? texKey : undefined,
    });
  } else if (activeTool.value === 'spawns') {
    if (spawnSubMode.value === 'patrol' && selectedPlacedSpawn.value && selectedPlacedSpawn.value.kind !== 'player_spawn') {
      pushHistory();
      const p = snapCoord(wx, wy);
      const sp = selectedPlacedSpawn.value;
      if (!sp.patrolPoints) sp.patrolPoints = [];
      if (!sp.patrolMode) sp.patrolMode = 'loop';
      sp.patrolPoints.push({ x: p.x, y: p.y });
      bfsReport.value.ran = false;
      draw();
      return;
    }
    // 优先检测是否点击了已有刷怪点 -> 选中编辑
    let hitSpawn: PlacedSpawn | null = null;
    let bestD = 34;
    for (const s of doc.value.spawns) {
      const d = Math.hypot(s.x - wx, s.y - wy);
      if (d < bestD) {
        bestD = d;
        hitSpawn = s;
      }
    }
    if (hitSpawn) {
      selectedSpawnId.value = hitSpawn.id;
      draw();
      return;
    }
    pushHistory();
    const p = snapCoord(wx, wy);
    if (selectedSpawn.value === 'player_spawn') {
      doc.value.spawns = doc.value.spawns.filter((s) => s.kind !== 'player_spawn');
    }
    const created: PlacedSpawn = { id: uid('sp'), kind: selectedSpawn.value, x: p.x, y: p.y };
    doc.value.spawns.push(created);
    selectedSpawnId.value = created.id;
  } else if (activeTool.value === 'colliders' && colliderSubMode.value === 'toggle_prop') {
    let hitProp: typeof doc.value.props[number] | null = null;
    for (let i = doc.value.props.length - 1; i >= 0; i--) {
      const pr = doc.value.props[i];
      if (pr.isGround) continue;
      const hw = Math.max(24, (pr.hitboxW || 48) / 2);
      const hh = Math.max(24, (pr.hitboxH || 48) / 2);
      if (Math.abs(wx - pr.x) <= hw && Math.abs(wy - pr.y) <= hh) {
        hitProp = pr;
        break;
      }
    }
    if (hitProp) {
      pushHistory();
      hitProp.ignoreCollision = !hitProp.ignoreCollision;
      notify(hitProp.ignoreCollision ? '已禁用该物件原有碰撞体积' : '已恢复该物件原有碰撞体积');
    } else {
      notify('未点中物件（可在「显示碰撞箱」下点击物件）');
    }
  } else if (activeTool.value === 'extracts') {
    pushHistory();
    const p = snapCoord(wx, wy);
    doc.value.extracts.push({
      id: uid('ex'),
      label: `撤离点 ${doc.value.extracts.length + 1}`,
      x: p.x,
      y: p.y,
      radius: 110,
    });
  } else if (activeTool.value === 'ground' && groundSubMode.value === 'fill') {
    const cell = worldToCell(wx, wy);
    if (doc.value.ground[cell.gy * doc.value.cols + cell.gx] !== selectedTileEncoded.value) {
      pushHistory();
      const changed = floodFillGround(
        doc.value.ground,
        doc.value.cols,
        doc.value.rows,
        cell.gx,
        cell.gy,
        selectedTileEncoded.value
      );
      notify(`已填充 ${changed} 格地表`);
    }
  } else if (activeTool.value === 'erase') {
    pushHistory();
    eraseAt(wx, wy);
    return;
  }

  // Keep tileSize referenced for clarity
  void ts;
  bfsReport.value.ran = false;
  draw();
}

function commitDragShape(): void {
  if (!dragStartCell || !dragCurrentCell) return;
  const cols = doc.value.cols;
  const wg = ensureWallGrid(doc.value);
  const ts = doc.value.tileSize;

  if (activeTool.value === 'ground' && groundSubMode.value === 'rect') {
    pushHistory();
    const cells = getRectCells(
      dragStartCell.gx,
      dragStartCell.gy,
      dragCurrentCell.gx,
      dragCurrentCell.gy,
      false
    );
    for (const c of cells) {
      doc.value.ground[c.gy * cols + c.gx] = selectedTileEncoded.value;
    }
    if (meAutoTile.value && cells.length > 0) {
      const minX = Math.min(dragStartCell.gx, dragCurrentCell.gx);
      const maxX = Math.max(dragStartCell.gx, dragCurrentCell.gx);
      const minY = Math.min(dragStartCell.gy, dragCurrentCell.gy);
      const maxY = Math.max(dragStartCell.gy, dragCurrentCell.gy);
      applyMeAutotileRegion(doc.value.ground, cols, doc.value.rows, minX, minY, maxX, maxY);
    }
  } else if (activeTool.value === 'ground' && groundSubMode.value === 'street') {
    pushHistory();
    const rows = doc.value.rows;
    const sp = computeStreetSpan(
      dragStartCell.gx,
      dragStartCell.gy,
      dragCurrentCell.gx,
      dragCurrentCell.gy,
      streetRoadWidth.value
    );
    const setTile = (gx: number, gy: number, key: string) => {
      if (gx >= 0 && gy >= 0 && gx < cols && gy < rows) {
        doc.value.ground[gy * cols + gx] = key;
      }
    };
    for (let t = sp.min; t <= sp.max; t++) {
      for (let off = sp.roadStart; off <= sp.roadEnd; off++) {
        const gx = sp.horiz ? t : off;
        const gy = sp.horiz ? off : t;
        const hash = Math.abs((gx * 73856093) ^ (gy * 19349663));
        setTile(gx, gy, ME_ASPHALT_KEYS[hash % ME_ASPHALT_KEYS.length]);
      }
      if (sp.horiz) {
        setTile(t, sp.swTop, ME_SIDEWALK_KEY);
        setTile(t, sp.swBot, ME_SIDEWALK_KEY);
      } else {
        setTile(sp.swTop, t, ME_SIDEWALK_KEY);
        setTile(sp.swBot, t, ME_SIDEWALK_KEY);
      }
      // 可选：每 7 格在人行道点缀街边物件
      if (streetAddProps.value && (t - sp.min) % 7 === 3) {
        const side = ((t - sp.min) % 14 === 3) ? sp.swTop : sp.swBot;
        const pgx = sp.horiz ? t : side;
        const pgy = sp.horiz ? side : t;
        if (pgx >= 0 && pgy >= 0 && pgx < cols && pgy < rows) {
          const pKey = ME_STREET_PROP_KEYS[((t - sp.min) / 7 | 0) % ME_STREET_PROP_KEYS.length];
          const def = resolveAnyPropDef(pKey);
          if (def) {
            doc.value.props.push({
              id: `p_${Date.now()}_${t}_${side}`,
              key: pKey,
              x: pgx * ts + ts / 2,
              y: pgy * ts + ts / 2,
              hitboxW: def.hitboxW,
              hitboxH: def.hitboxH,
              isLowCover: def.isLowCover,
              isGround: def.isGround,
            });
          }
        }
      }
    }
    notify(`已拉出${sp.horiz ? '横向' : '竖向'}街道（路面 ${streetRoadWidth.value} 格 + 两侧人行道）`);
  } else if (activeTool.value === 'props' && stampCaptureMode.value) {
    const minX = Math.min(dragStartCell.gx, dragCurrentCell.gx);
    const maxX = Math.max(dragStartCell.gx, dragCurrentCell.gx);
    const minY = Math.min(dragStartCell.gy, dragCurrentCell.gy);
    const maxY = Math.max(dragStartCell.gy, dragCurrentCell.gy);
    const wCells = maxX - minX + 1;
    const hCells = maxY - minY + 1;
    const label = window.prompt(`给这个 ${wCells}×${hCells} 格预设起个名字：`, `自定义预设 ${customStamps.value.length + 1}`)?.trim();
    stampCaptureMode.value = false;
    if (label) {
      const tiles: MeStampDef['tiles'] = [];
      for (let gy = minY; gy <= maxY; gy++) {
        for (let gx = minX; gx <= maxX; gx++) {
          const k = doc.value.ground[gy * cols + gx];
          if (k) tiles.push({ dx: gx - minX, dy: gy - minY, key: k });
        }
      }
      const x0 = minX * ts;
      const y0 = minY * ts;
      const x1 = (maxX + 1) * ts;
      const y1 = (maxY + 1) * ts;
      const captured = doc.value.props
        .filter((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1);
      const props: MeStampDef['props'] = captured.map((p) => ({
          parentIndex: p.attachedTo ? captured.findIndex(q => q.id === p.attachedTo) : undefined,
          key: p.key,
          dx: (p.x - x0) / ts,
          dy: (p.y - y0) / ts,
          hitboxW: p.hitboxW,
          hitboxH: p.hitboxH,
          isGround: p.isGround,
          isLowCover: p.isLowCover,
        }));
      const created: MeStampDef = {
        id: `custom_stamp_${Date.now()}`,
        label,
        desc: `${wCells}×${hCells} 格 · ${props.length} 个物件`,
        wCells,
        hCells,
        tiles,
        props,
        isCustom: true,
      };
      customStamps.value = [...customStamps.value, created];
      saveCustomStamps(customStamps.value);
      activeStampId.value = created.id;
      notify(`已保存自定义预设「${label}」（${wCells}×${hCells} 格，${props.length} 个物件）`);
    }
  } else if (activeTool.value === 'props' && propWireMode.value) {
    pushHistory();
    const horiz = Math.abs(dragCurrentCell.gx - dragStartCell.gx) >= Math.abs(dragCurrentCell.gy - dragStartCell.gy);
    const min = horiz ? Math.min(dragStartCell.gx, dragCurrentCell.gx) : Math.min(dragStartCell.gy, dragCurrentCell.gy);
    const max = horiz ? Math.max(dragStartCell.gx, dragCurrentCell.gx) : Math.max(dragStartCell.gy, dragCurrentCell.gy);
    const fixed = horiz ? dragStartCell.gy : dragStartCell.gx;
    const key = horiz ? ME_WIRE_H_KEY : ME_WIRE_V_KEY;
    for (let t = min; t <= max; t++) {
      const gx = horiz ? t : fixed;
      const gy = horiz ? fixed : t;
      doc.value.props.push({
        id: `wire_${Date.now()}_${t}`,
        key,
        x: gx * ts + ts / 2,
        y: gy * ts + ts / 2,
        hitboxW: horiz ? 32 : 16,
        hitboxH: horiz ? 16 : 32,
        isLowCover: true,
        isGround: false,
      });
    }
    notify(`已铺设 ${max - min + 1} 段${horiz ? '横向' : '竖向'}铁丝网`);
  } else if (activeTool.value === 'walls') {
    pushHistory();
    const wt = selectedWallType.value;
    if (wallSubMode.value === 'line') {
      const cells = getOrthoWallLine(
        dragStartCell.gx,
        dragStartCell.gy,
        dragCurrentCell.gx,
        dragCurrentCell.gy,
        shiftHeld.value
      );
      for (const c of cells) wg[c.gy * cols + c.gx] = wt;
    } else if (wallSubMode.value === 'box') {
      const cells = getRectCells(
        dragStartCell.gx,
        dragStartCell.gy,
        dragCurrentCell.gx,
        dragCurrentCell.gy,
        true
      );
      for (const c of cells) wg[c.gy * cols + c.gx] = wt;
    } else if (wallSubMode.value === 'room') {
      const minX = Math.min(dragStartCell.gx, dragCurrentCell.gx);
      const maxX = Math.max(dragStartCell.gx, dragCurrentCell.gx);
      const minY = Math.min(dragStartCell.gy, dragCurrentCell.gy);
      const maxY = Math.max(dragStartCell.gy, dragCurrentCell.gy);
      const allCells = getRectCells(minX, minY, maxX, maxY, false);
      for (const c of allCells) {
        doc.value.ground[c.gy * cols + c.gx] = selectedTile.value;
      }
      const wallCells = getRectCells(minX, minY, maxX, maxY, true);
      for (const c of wallCells) wg[c.gy * cols + c.gx] = wt;
      if (roomAutoDoor.value && maxX - minX >= 3 && maxY - minY >= 3) {
        const midX = Math.floor((minX + maxX) / 2);
        wg[maxY * cols + midX] = 0;
        wg[maxY * cols + (midX + 1)] = 0;
        doc.value.doors.push({
          id: uid('d'),
          x: (midX + 1) * ts,
          y: (maxY + 0.5) * ts,
          side: 'bottom',
          doorKind: selectedDoorKind.value,
          doorWidth: 2,
        });
      }
      notify(`已生成房间 (${maxX - minX + 1}×${maxY - minY + 1})`);
    }
  }
  bfsReport.value.ran = false;
}

const editingProps = ref(false);
const selectedPlacedId = ref('');
const pickingParent = ref(false);
const selectedPlaced = computed(() => doc.value.props.find(p => p.id === selectedPlacedId.value));
let movingProp: { x: number; y: number; moved: boolean } | null = null;

function exitPropEdit() {
  editingProps.value = false;
  pickingParent.value = false;
  selectedPlacedId.value = '';
  movingProp = null;
}

watch([activeTool, doc], exitPropEdit);

function propDimensions(p: PlacedProp) {
  const anim = getModernExteriorsAnimDef(p.key);
  const def = resolveAnyPropDef(p.key);
  const image = def && getImage(def.src);
  return { w: anim?.frameW || image?.naturalWidth || 32, h: anim?.frameH || image?.naturalHeight || 32 };
}

function editPropAt(x: number, y: number) {
  const selected = selectedPlaced.value;
  const hits = doc.value.props.filter(p => !p.isGround && (!pickingParent.value || p !== selected))
    .map(p => ({ p, ...propDimensions(p) }))
    .filter(q => Math.abs(q.p.x - x) <= q.w / 2 && Math.abs(q.p.y - y) <= q.h / 2)
    .sort((a,b) => a.w * a.h - b.w * b.h);
  const target = hits[0]?.p;
  if (pickingParent.value && selected) {
    if (!target || target.attachedTo || doc.value.props.some(p => p.attachedTo === selected.id)) {
      notify('请选择独立的承载物件，组合之间不能嵌套');
      return;
    }
    pushHistory();
    selected.attachedTo = target.id;
    pickingParent.value = false;
    notify('已附着，可拖动物件调整位置');
  } else {
    selectedPlacedId.value = target?.id ?? '';
    movingProp = target ? { x, y, moved: false } : null;
  }
  draw();
}

function onPointerDown(e: MouseEvent): void {
  if (e.button === 1 || (e.button === 0 && spaceHeld.value)) {
    isPanning.value = true;
    panStartX = e.clientX;
    panStartY = e.clientY;
    panOriginX = panX.value;
    panOriginY = panY.value;
    return;
  }
  const wp = screenToWorld(e.clientX, e.clientY);
  if (e.button === 2 && editingProps.value) { exitPropEdit(); draw(); return; }
  if (e.button === 2) {
    if (catPickRequest.value) {
      catPickRequest.value = null;
      catPickDragStart = null;
      catPickDragEnd = null;
      notify('已结束画布拾取');
      draw();
      return;
    }
    pushHistory();
    isRightErasing.value = true;
    eraseAt(wp.x, wp.y);
    return;
  }
  if (e.button !== 0) return;
  if (wp.x < 0 || wp.y < 0 || wp.x >= worldW.value || wp.y >= worldH.value) return;

  if (editingProps.value) { editPropAt(wp.x, wp.y); return; }

  // AoE2 触发器画布直接拾取（区域/闸门拉框、终端点选、出生点连点）
  const pick = catPickRequest.value;
  if (pick && doc.value.catastrophe) {
    const px = snapGrid.value ? Math.round(wp.x / 32) * 32 : Math.round(wp.x);
    const py = snapGrid.value ? Math.round(wp.y / 32) * 32 : Math.round(wp.y);
    if (pick.kind === 'region' || pick.kind === 'gate_rect') {
      catPickDragStart = { x: px, y: py };
      catPickDragEnd = { x: px, y: py };
      draw();
      return;
    }
    if (pick.kind === 'console_pos') {
      const con = doc.value.catastrophe.consoles.find((c) => c.id === pick.consoleId);
      if (con) {
        pushHistory();
        con.x = px;
        con.y = py;
        notify(`已定位「${con.name}」(${px}, ${py})`);
      }
      catPickRequest.value = null;
      draw();
      return;
    }
    if (pick.kind === 'spawn_points') {
      const tr = doc.value.catastrophe.triggers.find((t) => t.id === pick.triggerId);
      const ef = tr?.effects.find((item) => item.id === pick.effectId);
      if (ef && ef.type === 'spawn_wave') {
        pushHistory();
        ef.points.push({ x: px, y: py });
        notify(`已添加出生点 #${ef.points.length} (${px}, ${py}) · 右键结束`);
      }
      draw();
      return;
    }
  }

  const cell = worldToCell(wp.x, wp.y);

  // Brush drag (continuous Bresenham interpolation)
  if (activeTool.value === 'ground' && groundSubMode.value === 'brush') {
    pushHistory();
    isDrawing.value = true;
    lastBrushCell = cell;
    paintBrushStroke(cell, cell);
    draw();
    return;
  }

  // Drag air-wall collider rectangle (free rect, respects half-grid snap)
  if (activeTool.value === 'colliders' && colliderSubMode.value === 'draw') {
    const p = snapGrid.value
      ? { x: Math.round(wp.x / 16) * 16, y: Math.round(wp.y / 16) * 16 }
      : { x: Math.round(wp.x), y: Math.round(wp.y) };
    isDrawing.value = true;
    colliderDragStart = p;
    colliderDragEnd = p;
    draw();
    return;
  }

  // Drag shapes (rect floor, street brush, barbed wire line, stamp capture box, wall line, wall box, room tool)
  if (
    (activeTool.value === 'ground' && (groundSubMode.value === 'rect' || groundSubMode.value === 'street')) ||
    (activeTool.value === 'props' && (propWireMode.value || stampCaptureMode.value)) ||
    activeTool.value === 'walls'
  ) {
    isDrawing.value = true;
    dragStartCell = cell;
    dragCurrentCell = cell;
    dragTick.value++;
    draw();
    return;
  }

  // Eraser drag
  if (activeTool.value === 'erase') {
    pushHistory();
    isDrawing.value = true;
    eraseAt(wp.x, wp.y);
    return;
  }

  placeSingleAt(wp.x, wp.y);
}

function onPointerMove(e: MouseEvent): void {
  const wrap = canvasWrapRef.value;
  if (wrap) {
    const r = wrap.getBoundingClientRect();
    pointerScreen.value = { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  if (isPanning.value) {
    panX.value = panOriginX + (e.clientX - panStartX);
    panY.value = panOriginY + (e.clientY - panStartY);
    draw();
    return;
  }
  const wp = screenToWorld(e.clientX, e.clientY);
  if (movingProp && selectedPlaced.value) {
    const dx = Math.round(wp.x - movingProp.x);
    const dy = Math.round(wp.y - movingProp.y);
    if (dx || dy) {
      if (!movingProp.moved) pushHistory();
      movingProp.moved = true;
      for (const p of doc.value.props) {
        if (p.id === selectedPlacedId.value || p.attachedTo === selectedPlacedId.value) { p.x += dx; p.y += dy; }
      }
      movingProp.x += dx; movingProp.y += dy;
      draw();
    }
    return;
  }
  hoverWorld.value = wp;
  const cell =
    wp.x >= 0 && wp.y >= 0 && wp.x < worldW.value && wp.y < worldH.value
      ? worldToCell(wp.x, wp.y)
      : null;
  hoverCell.value = cell;

  if (isRightErasing.value) {
    eraseAt(wp.x, wp.y);
    return;
  }
  if (catPickDragStart) {
    catPickDragEnd = {
      x: snapGrid.value ? Math.round(wp.x / 32) * 32 : Math.round(wp.x),
      y: snapGrid.value ? Math.round(wp.y / 32) * 32 : Math.round(wp.y),
    };
    draw();
    return;
  }
  if (isDrawing.value) {
    if (activeTool.value === 'colliders' && colliderSubMode.value === 'draw' && colliderDragStart) {
      colliderDragEnd = snapGrid.value
        ? { x: Math.round(wp.x / 16) * 16, y: Math.round(wp.y / 16) * 16 }
        : { x: Math.round(wp.x), y: Math.round(wp.y) };
    } else if (activeTool.value === 'ground' && groundSubMode.value === 'brush' && cell && lastBrushCell) {
      paintBrushStroke(lastBrushCell, cell);
      lastBrushCell = cell;
    } else if (activeTool.value === 'erase') {
      eraseAt(wp.x, wp.y);
    } else if (cell) {
      dragCurrentCell = cell;
      dragTick.value++;
    }
  }
  draw();
}

function onPointerUp(): void {
  movingProp = null;
  if (catPickDragStart && catPickDragEnd && catPickRequest.value && doc.value.catastrophe) {
    const x = Math.min(catPickDragStart.x, catPickDragEnd.x);
    const y = Math.min(catPickDragStart.y, catPickDragEnd.y);
    const w = Math.max(32, Math.abs(catPickDragEnd.x - catPickDragStart.x));
    const h = Math.max(32, Math.abs(catPickDragEnd.y - catPickDragStart.y));
    const pick = catPickRequest.value;
    if (pick.kind === 'region') {
      const tr = doc.value.catastrophe.triggers.find((t) => t.id === pick.triggerId);
      const cond = tr?.conditions.find((c) => c.id === pick.conditionId);
      if (cond && cond.type === 'region_enter') {
        pushHistory();
        cond.rect = { x, y, w, h };
        notify(`已设定触发区域 (${x}, ${y}) ${w}×${h}`);
      }
    } else if (pick.kind === 'gate_rect') {
      const gate = doc.value.catastrophe.gates.find((g) => g.id === pick.gateId);
      if (gate) {
        pushHistory();
        gate.x = x;
        gate.y = y;
        gate.w = w;
        gate.h = h;
        notify(`已设定闸门「${gate.name}」${w}×${h}`);
      }
    }
    catPickDragStart = null;
    catPickDragEnd = null;
    catPickRequest.value = null;
    draw();
    return;
  }
  if (
    isDrawing.value &&
    activeTool.value === 'colliders' &&
    colliderSubMode.value === 'draw' &&
    colliderDragStart &&
    colliderDragEnd
  ) {
    const x = Math.min(colliderDragStart.x, colliderDragEnd.x);
    const y = Math.min(colliderDragStart.y, colliderDragEnd.y);
    const w = Math.abs(colliderDragEnd.x - colliderDragStart.x);
    const h = Math.abs(colliderDragEnd.y - colliderDragStart.y);
    if (w >= 8 && h >= 8) {
      pushHistory();
      if (!doc.value.colliders) doc.value.colliders = [];
      const created: PlacedCollider = {
        id: uid('col'),
        x,
        y,
        w,
        h,
        blockBullets: colliderBlockBullets.value,
      };
      doc.value.colliders.push(created);
      bfsReport.value.ran = false;
      notify(`已创建${created.blockBullets ? '实心' : '仅挡人'}空气墙 (${w}×${h})`);
    }
  } else if (isDrawing.value && dragStartCell && dragCurrentCell) {
    commitDragShape();
  }
  isPanning.value = false;
  isDrawing.value = false;
  isRightErasing.value = false;
  lastBrushCell = null;
  dragStartCell = null;
  dragCurrentCell = null;
  dragTick.value++;
  colliderDragStart = null;
  colliderDragEnd = null;
  draw();
}

function onWindowBlur(): void {
  movingProp = null;
  spaceHeld.value = false;
  shiftHeld.value = false;
  isPanning.value = false;
  isRightErasing.value = false;
  if (catPickDragStart) {
    catPickDragEnd = {
      x: snapGrid.value ? Math.round(wp.x / 32) * 32 : Math.round(wp.x),
      y: snapGrid.value ? Math.round(wp.y / 32) * 32 : Math.round(wp.y),
    };
    draw();
    return;
  }
  if (isDrawing.value) {
    isDrawing.value = false;
    lastBrushCell = null;
    dragStartCell = null;
    dragCurrentCell = null;
  dragTick.value++;
    draw();
  }
}

function onWheel(e: WheelEvent): void {
  e.preventDefault();
  if (selectedPropHasVariants.value && !e.ctrlKey && !e.metaKey) {
    cyclePropVariant(e.deltaY > 0 ? 1 : -1);
    return;
  }
  if (selectedContainerHasVariants.value && !e.ctrlKey && !e.metaKey) {
    cycleContainerVariant(e.deltaY > 0 ? 1 : -1);
    return;
  }
  const factor = e.deltaY < 0 ? 1.12 : 0.89;
  const next = Math.max(0.2, Math.min(2.2, zoom.value * factor));
  const canvas = canvasRef.value;
  if (canvas) {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    panX.value = mx - ((mx - panX.value) / zoom.value) * next;
    panY.value = my - ((my - panY.value) / zoom.value) * next;
  }
  zoom.value = next;
  draw();
}

function clearCurrentLayer(): void {
  if (!window.confirm('确定清空当前图层的所有内容吗？（之后仍可按 Ctrl+Z 撤销）')) return;
  pushHistory();
  if (activeTool.value === 'ground') {
    const fill = doc.value.mode === 'prefab' ? 'me__city_terrains__ME_Singles_City_Terrains_32x32_Sidewalk_1_9' : 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22';
    doc.value.ground.fill(fill);
  } else if (activeTool.value === 'walls') {
    doc.value.wallGrid = new Array<number>(doc.value.cols * doc.value.rows).fill(0);
    doc.value.walls = [];
  } else if (activeTool.value === 'doors') doc.value.doors = [];
  else if (activeTool.value === 'props') doc.value.props = [];
  else if (activeTool.value === 'colliders') doc.value.colliders = [];
  else if (activeTool.value === 'containers') doc.value.containers = [];
  else if (activeTool.value === 'spawns') doc.value.spawns = [];
  else if (activeTool.value === 'extracts') doc.value.extracts = [];
  bfsReport.value.ran = false;
  draw();
  notify('已清空当前图层');
}

async function saveToBrowser(): Promise<void> {
  if (doc.value.mode === 'prefab') {
    if (!doc.value.prefabMeta) {
      doc.value.prefabMeta = { ...DEFAULT_PREFAB_META };
    }
    const res = await savePrefabToSource(doc.value);
    prefabDb.value = res.entries;
    if (res.ok) {
      notify(`已覆盖写入源码：src/data/prefabs/${doc.value.id}.json`);
    } else {
      notify(`写入源码失败（请确认在 vite dev 下运行）：${res.error ?? '未知错误'}`);
    }
    return;
  }
  savedList.value = saveMapToStorage(doc.value);
  notify(`已保存固定关卡：${doc.value.name}`);
}

function openDatabaseModal(): void {
  savedList.value = loadSavedMaps();
  prefabDb.value = getMergedPrefabDatabase();
  dbTab.value = doc.value.mode === 'prefab' ? 'prefabs' : 'maps';
  showLoadModal.value = true;
}

async function createNewPrefab(): Promise<void> {
  const next = createEmptyMapDocument('prefab', `自定义据点_${prefabDb.value.length + 1}`);
  next.prefabMeta = { ...DEFAULT_PREFAB_META };
  ensureWallGrid(next);
  const res = await savePrefabToSource(next);
  prefabDb.value = res.entries;
  loadDoc(next);
}

async function duplicatePrefab(source: MapDocument): Promise<void> {
  const clone = JSON.parse(JSON.stringify(source)) as MapDocument;
  clone.id = `prefab_${Date.now().toString(36)}`;
  clone.name = `${source.name} (副本)`;
  clone.mode = 'prefab';
  clone.prefabMeta = { ...DEFAULT_PREFAB_META, ...source.prefabMeta };
  ensureWallGrid(clone);
  const res = await savePrefabToSource(clone);
  prefabDb.value = res.entries;
  loadDoc(clone);
}

function loadDoc(target: MapDocument): void {
  const copy = JSON.parse(JSON.stringify(target)) as MapDocument;
  if (copy.mode === 'prefab' && !copy.prefabMeta) {
    copy.prefabMeta = { ...DEFAULT_PREFAB_META };
  }
  ensureWallGrid(copy);
  doc.value = copy;
  undoStack.value = [];
  redoStack.value = [];
  editCols.value = doc.value.cols;
  editRows.value = doc.value.rows;
  showLoadModal.value = false;
  bfsReport.value = { ran: false, unreachableContainers: 0, unreachableExtracts: 0, visited: null, grid: null };
  showBfsOverlay.value = false;
  draw();
  notify(`已加载：${doc.value.name}`);
}

async function removeSaved(id: string): Promise<void> {
  savedList.value = deleteSavedMap(id);
  const res = await deletePrefabFromSource(id);
  prefabDb.value = res.entries;
}

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportTiled(): void {
  try {
    const tiled = exportToTiledJson(doc.value);
    downloadJson(`${doc.value.id}.tmj.json`, tiled);
    notify('已导出 Tiled JSON (.tmj.json)');
  } catch (error) {
    notify(error instanceof Error ? error.message : '导出失败，请检查地图配置');
  }
}

function exportNative(): void {
  downloadJson(`${doc.value.id}.blueprint.json`, doc.value);
  notify('已导出蓝图/地图 JSON');
}

function triggerImport(): void {
  fileInput.value?.click();
}

async function handleFileImport(e: Event): Promise<void> {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      // 识别标准 Tiled .tmj（带图集 image 或多图层 tilelayer），直接作为底图导入
      const looksLikeStandardTmj =
        parsed &&
        typeof parsed === 'object' &&
        parsed.type === 'map' &&
        Array.isArray(parsed.tilesets) &&
        parsed.tilesets.some((ts: { image?: string; name?: string }) => Boolean(ts.image) || ts.name !== 'pixel_extraction_tiles');
      if (looksLikeStandardTmj) {
        const loaded = await hydrateTiledMap(parsed as RawTiledMap, '/assets/map/tiled/');
        const guessUrl = `/assets/map/tiled/${file.name}`;
        applyHydratedTiledBackdrop(loaded, guessUrl);
        notify(`已作为 Tiled 底图导入：${file.name}（提取 ${doc.value.colliders?.length ?? 0} 个碰撞框）`);
        return;
      }
      const imported = importMapJson(parsed);
      loadDoc(imported);
    } catch (err) {
      notify(`导入失败：${err instanceof Error ? err.message : '格式错误'}`);
    }
  };
  reader.readAsText(file);
  (e.target as HTMLInputElement).value = '';
}

function handlePlaytest(): void {
  if (doc.value.catastrophe) {
    try {
      validateCatastropheDefinition(doc.value.catastrophe);
    } catch (error) {
      showCatastropheEditor.value = true;
      notify(error instanceof Error ? error.message : '请修复灾变配置后再试玩');
      return;
    }
  }
  showPlaytestModal.value = true;
}

function confirmPlaytest(): void {
  showPlaytestModal.value = false;
  if (doc.value.mode !== 'prefab') {
    saveMapToStorage(doc.value);
  }
  const testDoc: MapDocument = JSON.parse(JSON.stringify(doc.value));
  const hasPlayerSpawn = testDoc.spawns.some((s) => s.kind === 'player_spawn');
  if (!hasPlayerSpawn) {
    const nav = buildNavGrid();
    const ts = testDoc.tileSize || 64;
    let spawnX = Math.min(worldW.value - ts, 160);
    let spawnY = Math.round(worldH.value / 2);
    outer: for (let r = 1; r < testDoc.rows - 1; r++) {
      for (let c = 1; c < testDoc.cols - 1; c++) {
        const px = c * ts + ts / 2;
        const py = r * ts + ts / 2;
        const gx = Math.floor(px / nav.cellSize);
        const gy = Math.floor(py / nav.cellSize);
        if (nav.getCell(gx, gy) !== 1) {
          spawnX = px;
          spawnY = py;
          break outer;
        }
      }
    }
    testDoc.spawns.push({ id: uid('sp_test'), kind: 'player_spawn', x: spawnX, y: spawnY });
  }
  const opts: PlaytestOptions = {
    godMode: ptGodMode.value,
    loadout: {
      head: ptHead.value || null,
      body: ptBody.value || null,
      backpack: ptBackpack.value || null,
      weapon: ptWeapon.value || null,
    },
    ammoLevel: ptAmmoLevel.value,
    ammoName: `Lv${ptAmmoLevel.value}弹`,
    reserveAmmo: Math.max(0, ptReserveAmmo.value),
  };
  emit('playtest', testDoc, opts);
}

function draw(): void {
  const canvas = canvasRef.value;
  const wrap = canvasWrapRef.value;
  if (!canvas || !wrap) return;
  if (canvas.width !== wrap.clientWidth || canvas.height !== wrap.clientHeight) {
    canvas.width = wrap.clientWidth;
    canvas.height = wrap.clientHeight;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#0a0d11';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(panX.value, panY.value);
  ctx.scale(zoom.value, zoom.value);

  const ts = doc.value.tileSize;
  const wg = ensureWallGrid(doc.value);

  const getGroundKey = (nx: number, ny: number): string | undefined => {
    if (nx < 0 || ny < 0 || nx >= doc.value.cols || ny >= doc.value.rows) return undefined;
    return doc.value.ground[ny * doc.value.cols + nx];
  };
  const getGroundImg = (tKey: string): CanvasImageSource | null => {
    const src = tileSrcMap.get(tKey) ?? (isModernExteriorsKey(tKey) ? resolveModernExteriorsUrl(tKey) : null);
    return src ? getImage(src) : null;
  };

  // 1. Ground tiles (优先渲染 Tiled .tmj 底图；否则使用传统 Ground 块)
  if (loadedTiledBackdrop.value) {
    drawTiledMapToCanvas(ctx, loadedTiledBackdrop.value, 'all');
    // 在编辑器画布上高亮显示 Tiled `portals` 对象层的传送门矩形与当前连线
    for (const pt of activeTiledPortals.value) {
      const link = getPortalLink(pt.name);
      ctx.save();
      ctx.fillStyle = link ? 'rgba(56, 189, 248, 0.22)' : 'rgba(148, 163, 184, 0.16)';
      ctx.strokeStyle = link ? '#38bdf8' : '#94a3b8';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.fillRect(pt.x, pt.y, pt.w, pt.h);
      ctx.strokeRect(pt.x, pt.y, pt.w, pt.h);
      ctx.setLineDash([]);
      ctx.font = 'bold 11px monospace';
      ctx.fillStyle = '#e0f2fe';
      const targetDef = link ? STANDALONE_TILED_MAPS.find((m) => m.url === link.targetMapUrl) : undefined;
      const tag = link ? `${pt.name} → ${targetDef?.label ?? '已连线'}` : `${pt.name} (未连线)`;
      ctx.fillText(tag, pt.x + 2, Math.max(12, pt.y - 4));
      ctx.restore();
    }
  } else {
    for (let r = 0; r < doc.value.rows; r++) {
      for (let c = 0; c < doc.value.cols; c++) {
        const rawKey = doc.value.ground[r * doc.value.cols + c];
        const { baseKey, rotDeg } = parseTileKey(rawKey);
        const img = getGroundImg(baseKey);
        if (img) {
          drawRotatedImage(ctx, img, c * ts, r * ts, ts, rotDeg);
          drawTileBlendEdges(ctx, c, r, ts, rawKey, getGroundKey, getGroundImg);
        } else {
          ctx.fillStyle = '#23272c';
          ctx.fillRect(c * ts, r * ts, ts, ts);
        }
      }
    }
    // 世界级大尺度脏污/明暗斑块（消除重复格感）
    drawMacroVariation(ctx, 0, 0, doc.value.cols * ts, doc.value.rows * ts);
  }

  // 1.5 Decal layer: transparent ground overlays (isGround === true) drawn ABOVE ground, BELOW shadows/props/walls
  for (const p of doc.value.props) {
    if (!p.isGround) continue;
    const def = resolveAnyPropDef(p.key);
    const img = def ? getImage(def.src) : null;
    if (img) drawPropOnCanvas(ctx, p.key, img, p.x, p.y);
  }

  // 2. Grid lines
  if (showGrid.value) {
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1 / zoom.value;
    ctx.beginPath();
    for (let c = 0; c <= doc.value.cols; c++) {
      ctx.moveTo(c * ts, 0);
      ctx.lineTo(c * ts, worldH.value);
    }
    for (let r = 0; r <= doc.value.rows; r++) {
      ctx.moveTo(0, r * ts);
      ctx.lineTo(worldW.value, r * ts);
    }
    ctx.stroke();
  }

  // 3. Door clearance overlay
  if (showDoorClear.value) {
    ctx.fillStyle = 'rgba(46, 204, 113, 0.2)';
    ctx.strokeStyle = '#2ecc71';
    ctx.lineWidth = 1.5;
    for (const d of doc.value.doors) {
      const isLR = d.side === 'left' || d.side === 'right';
      const span = (d.doorWidth === 1 ? 1 : 2) * 64 + 32;
      const w = isLR ? 192 : span;
      const h = isLR ? span : 192;
      ctx.fillRect(d.x - w / 2, d.y - h / 2, w, h);
      ctx.strokeRect(d.x - w / 2, d.y - h / 2, w, h);
    }
  }

  // 4. BFS unreachable overlay
  if (showBfsOverlay.value && bfsReport.value.visited && bfsReport.value.grid) {
    const nav = bfsReport.value.grid;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.36)';
    for (let gy = 0; gy < nav.rows; gy++) {
      for (let gx = 0; gx < nav.cols; gx++) {
        const idx = gy * nav.cols + gx;
        if (!bfsReport.value.visited[idx] && nav.getCell(gx, gy) !== 1) {
          ctx.fillRect(gx * nav.cellSize, gy * nav.cellSize, nav.cellSize, nav.cellSize);
        }
      }
    }
  }

  // 5. Extraction zones
  for (const ex of doc.value.extracts) {
    ctx.fillStyle = 'rgba(46, 204, 113, 0.2)';
    ctx.strokeStyle = '#2ecc71';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5ef29d';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`撤离: ${ex.label}`, ex.x, ex.y + 4);
  }

  // 6 & 7. 16px-sliced seamless walls + all props sorted by bottom-edge Y
  const mapW = doc.value.cols * ts;
  const mapH = doc.value.rows * ts;
  let wallBuf = (draw as unknown as { _wallBuf?: HTMLCanvasElement })._wallBuf;
  if (!wallBuf) {
    wallBuf = document.createElement('canvas');
    (draw as unknown as { _wallBuf?: HTMLCanvasElement })._wallBuf = wallBuf;
  }
  if (wallBuf.width !== mapW || wallBuf.height !== mapH) {
    wallBuf.width = mapW;
    wallBuf.height = mapH;
  }
  const wCtx = wallBuf.getContext('2d');
  if (wCtx) {
    wCtx.clearRect(0, 0, mapW, mapH);
    drawSeamlessWallGrid(wCtx, wg, doc.value.cols, doc.value.rows, ts, 1);
  }

  const STRIP_H = 16;
  const propParents = new Map(doc.value.props.map(p => [p.id, p]));
  const ySortList: { sortY: number; draw: () => void }[] = [];
  for (let gy = 0; gy < doc.value.rows; gy++) {
    let hasWall = false;
    const rowBase = gy * doc.value.cols;
    for (let gx = 0; gx < doc.value.cols; gx++) {
      if ((wg[rowBase + gx] ?? 0) > 0) {
        hasWall = true;
        break;
      }
    }
    if (hasWall && wCtx) {
      const rowTop = gy * ts;
      for (let off = 0; off < ts; off += STRIP_H) {
        const sy = rowTop + off;
        const sh = Math.min(STRIP_H, ts - off);
        ySortList.push({
          sortY: sy + sh,
          draw: () => {
            ctx.drawImage(wallBuf!, 0, sy, mapW, sh, 0, sy, mapW, sh);
          },
        });
      }
    }
  }

  for (const p of doc.value.props) {
    if (p.isGround) continue;
    const def = resolveAnyPropDef(p.key);
    const img = def ? getImage(def.src) : null;
    const animDef = isModernExteriorsAnimKey(p.key) ? getModernExteriorsAnimDef(p.key) : undefined;
    const sprW = animDef ? animDef.frameW : img && img.naturalWidth > 0 ? img.naturalWidth : 32;
    const sprH = animDef ? animDef.frameH : img && img.naturalHeight > 0 ? img.naturalHeight : 32;
    const parent = p.attachedTo && propParents.get(p.attachedTo);
    ySortList.push({
      sortY: parent ? parent.y + propDimensions(parent).h / 2 + 0.001 : p.y + sprH / 2,
      draw: () => {
        // 统一左上→右下柔和接地阴影（与游戏内 Zero Sievert 阴影风格一致）
        const sw = Math.max(18, Math.min(260, (p.hitboxW > 0 ? p.hitboxW : sprW) * 0.92));
        const sh = Math.max(8, Math.min(48, (p.hitboxH > 0 ? p.hitboxH : sprH * 0.34) * 0.58));
        ctx.save();
        ctx.fillStyle = 'rgba(5, 7, 9, 0.34)';
        ctx.beginPath();
        if (!parent) ctx.ellipse(p.x + 5, p.y + sprH / 2 - sh * 0.25, sw / 2, sh / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (img) {
          drawPropOnCanvas(ctx, p.key, img, p.x, p.y);
        } else {
          ctx.fillStyle = '#4f5d6b';
          ctx.fillRect(p.x - 20, p.y - 16, 40, 32);
        }
      },
    });
  }

  ySortList.sort((a, b) => a.sortY - b.sortY);
  for (const item of ySortList) {
    item.draw();
  }
  if (editingProps.value && selectedPlaced.value) {
    const p = selectedPlaced.value;
    const { w, h } = propDimensions(p);
    ctx.save(); ctx.strokeStyle = '#ffc856'; ctx.strokeRect(p.x-w/2,p.y-h/2,w,h); ctx.restore();
  }

  // 7.2 Prop hitboxes overlay (bottom-aligned to sprite foot for 3/4 top-down props)
  if (showHitboxes.value) {
    for (const p of doc.value.props) {
      if (p.isGround || p.hitboxW <= 0 || p.hitboxH <= 0) continue;
      const animDef = isModernExteriorsAnimKey(p.key) ? getModernExteriorsAnimDef(p.key) : undefined;
      const def = resolveAnyPropDef(p.key);
      const img = def ? getImage(def.src) : null;
      const sprH = animDef ? animDef.frameH : img && img.naturalHeight > 0 ? img.naturalHeight : p.hitboxH;
      const rx = p.x - p.hitboxW / 2;
      const ry = (isModernExteriorsKey(p.key) || isModernExteriorsAnimKey(p.key))
        ? p.y + sprH / 2 - p.hitboxH
        : p.y - p.hitboxH / 2;
      if (p.ignoreCollision) {
        ctx.save();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.75)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(rx, ry, p.hitboxW, p.hitboxH);
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + p.hitboxW, ry + p.hitboxH);
        ctx.moveTo(rx + p.hitboxW, ry);
        ctx.lineTo(rx, ry + p.hitboxH);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.strokeStyle = p.isLowCover ? '#f59e0b' : '#ef4444';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx, ry, p.hitboxW, p.hitboxH);
      }
    }
  }

  // 7.5 Invisible air-wall colliders overlay
  if (showColliders.value && doc.value.colliders && doc.value.colliders.length > 0) {
    for (const col of doc.value.colliders) {
      const isSolid = col.blockBullets;
      ctx.save();
      ctx.fillStyle = isSolid ? 'rgba(217, 70, 239, 0.24)' : 'rgba(6, 182, 212, 0.22)';
      ctx.strokeStyle = isSolid ? '#e879f9' : '#22d3ee';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(col.x, col.y, col.w, col.h);
      ctx.strokeRect(col.x, col.y, col.w, col.h);
      ctx.setLineDash([]);
      ctx.fillStyle = isSolid ? '#f5d0fe' : '#cffafe';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(isSolid ? '空气墙·实心' : '空气墙·仅挡人', col.x + col.w / 2, col.y + col.h / 2 + 4);
      ctx.restore();
    }
  }

  // 8. Doors (Wood & Iron, 1-tile single & 2-tile double — matches BootScene weathered pixel art)
  for (const d of doc.value.doors) {
    const isIron = d.doorKind === 'iron';
    const isV = d.side === 'left' || d.side === 'right';
    const tiles = d.doorWidth === 1 ? 1 : 2;
    const len = tiles * 64;
    const dw = isV ? 28 : len;
    const dh = isV ? len : 28;
    const x = d.x - dw / 2;
    const y = d.y - dh / 2;

    // Grounded threshold shadow + sill
    ctx.fillStyle = 'rgba(11,13,16,0.38)';
    ctx.fillRect(x - (isV ? 5 : 0), y - (isV ? 0 : 5), dw + (isV ? 10 : 0), dh + (isV ? 0 : 10));
    ctx.fillStyle = '#2d333b';
    ctx.fillRect(x - (isV ? 3 : 0), y - (isV ? 0 : 3), dw + (isV ? 6 : 0), dh + (isV ? 0 : 6));

    // Crisp outer outline
    ctx.fillStyle = '#17130f';
    ctx.fillRect(x, y, dw, dh);

    const leaves = tiles === 2 ? [0, 64] : [0];
    for (let li = 0; li < leaves.length; li++) {
      const lx = isV ? x : x + leaves[li];
      const ly = isV ? y + leaves[li] : y;
      const lw = isV ? dw : 64;
      const lh = isV ? 64 : dh;
      const handleAtEnd = li === 0;

      if (!isIron) {
        const plankColors = ['#6e4727', '#7e532e', '#623e21', '#764c29'];
        ctx.fillStyle = '#2c1b0e';
        ctx.fillRect(lx + 1, ly + 1, lw - 2, lh - 2);
        if (!isV) {
          for (let i = 0; i < 4; i++) {
            const px = lx + 2 + i * 15;
            ctx.fillStyle = plankColors[i];
            ctx.fillRect(px, ly + 2, 14, lh - 4);
            ctx.fillStyle = 'rgba(168,118,74,0.55)';
            ctx.fillRect(px, ly + 2, 14, 2);
            ctx.fillStyle = 'rgba(42,24,11,0.45)';
            ctx.fillRect(px, ly + lh - 5, 14, 3);
          }
          ctx.fillStyle = '#462c16';
          ctx.fillRect(lx + 2, ly + 11, lw - 4, 5);
          const hx = handleAtEnd ? lx + 2 : lx + lw - 16;
          ctx.fillStyle = '#2b3036';
          ctx.fillRect(hx, ly + 4, 14, 4);
          ctx.fillRect(hx, ly + lh - 8, 14, 4);
          const kx = handleAtEnd ? lx + lw - 12 : lx + 5;
          ctx.fillStyle = '#dba93f';
          ctx.fillRect(kx, ly + 10, 7, 8);
        } else {
          for (let i = 0; i < 4; i++) {
            const py = ly + 2 + i * 15;
            ctx.fillStyle = plankColors[i];
            ctx.fillRect(lx + 2, py, lw - 4, 14);
            ctx.fillStyle = 'rgba(168,118,74,0.55)';
            ctx.fillRect(lx + 2, py, 2, 14);
            ctx.fillStyle = 'rgba(42,24,11,0.45)';
            ctx.fillRect(lx + lw - 5, py, 3, 14);
          }
          ctx.fillStyle = '#462c16';
          ctx.fillRect(lx + 11, ly + 2, 5, lh - 4);
          const hy = handleAtEnd ? ly + 2 : ly + lh - 16;
          ctx.fillStyle = '#2b3036';
          ctx.fillRect(lx + 4, hy, 4, 14);
          ctx.fillRect(lx + lw - 8, hy, 4, 14);
          const ky = handleAtEnd ? ly + lh - 12 : ly + 5;
          ctx.fillStyle = '#dba93f';
          ctx.fillRect(lx + 10, ky, 8, 7);
        }
      } else {
        ctx.fillStyle = '#222a33';
        ctx.fillRect(lx + 1, ly + 1, lw - 2, lh - 2);
        ctx.fillStyle = '#4b5967';
        ctx.fillRect(lx + 2, ly + 2, lw - 4, lh - 4);
        if (!isV) {
          ctx.fillStyle = 'rgba(124,142,158,0.7)';
          ctx.fillRect(lx + 2, ly + 2, lw - 4, 2);
          ctx.fillStyle = '#35404b';
          ctx.fillRect(lx + 5, ly + 6, lw - 10, lh - 13);
          ctx.fillStyle = '#556473';
          ctx.fillRect(lx + 6, ly + 7, lw - 12, lh - 15);
          ctx.fillStyle = '#1f3640';
          ctx.fillRect(lx + (handleAtEnd ? 18 : 28), ly + 9, 14, 6);
          ctx.fillStyle = '#1c1917';
          ctx.fillRect(lx + 4, ly + lh - 6, lw - 8, 4);
          ctx.fillStyle = '#d99b26';
          for (let sx = lx + 5; sx < lx + lw - 9; sx += 9) ctx.fillRect(sx, ly + lh - 5, 5, 2);
          const kx = handleAtEnd ? lx + lw - 12 : lx + 5;
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(kx, ly + 10, 6, 7);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(lx + (handleAtEnd ? lw - 16 : 13), ly + 3, 3, 3);
        } else {
          ctx.fillStyle = 'rgba(124,142,158,0.7)';
          ctx.fillRect(lx + 2, ly + 2, 2, lh - 4);
          ctx.fillStyle = '#35404b';
          ctx.fillRect(lx + 6, ly + 5, lw - 13, lh - 10);
          ctx.fillStyle = '#556473';
          ctx.fillRect(lx + 7, ly + 6, lw - 15, lh - 12);
          ctx.fillStyle = '#1f3640';
          ctx.fillRect(lx + 9, ly + (handleAtEnd ? 18 : 28), 6, 14);
          ctx.fillStyle = '#1c1917';
          ctx.fillRect(lx + lw - 6, ly + 4, 4, lh - 8);
          ctx.fillStyle = '#d99b26';
          for (let sy = ly + 5; sy < ly + lh - 9; sy += 9) ctx.fillRect(lx + lw - 5, sy, 2, 5);
          const ky = handleAtEnd ? ly + lh - 12 : ly + 5;
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(lx + 10, ky, 7, 6);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(lx + 3, ly + (handleAtEnd ? lh - 16 : 13), 3, 3);
        }
      }
    }

    // Center seam on double-leaf doors
    if (tiles === 2) {
      ctx.fillStyle = '#17130f';
      if (isV) ctx.fillRect(x + 1, d.y - 1, dw - 2, 2);
      else ctx.fillRect(d.x - 1, y + 1, 2, dh - 2);
    }

    // Subtle editor label pill
    ctx.fillStyle = 'rgba(15,23,42,0.72)';
    ctx.fillRect(d.x - 18, d.y - 7, 36, 13);
    ctx.fillStyle = isIron ? '#e2e8f0' : '#f3c64f';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${tiles}格${isIron ? '铁' : '木'}`, d.x, d.y + 3);
  }

  // 9. Loot containers
  for (const c of doc.value.containers) {
    const src =
      (c.textureKey ? containerSrcMap.get(c.textureKey) : undefined) ??
      containerSrcMap.get(`container_${c.kind}`) ??
      containerFallbackSrcMap.get(c.kind);
    const img = src ? getImage(src) : null;
    if (img) {
      ctx.drawImage(img, c.x - img.naturalWidth / 2, c.y - img.naturalHeight / 2);
    } else {
      ctx.fillStyle = '#f3c64f';
      ctx.fillRect(c.x - 16, c.y - 16, 32, 32);
    }
    ctx.strokeStyle = '#f3c64f';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(c.x - 20, c.y - 20, 40, 40);
  }

  // 9.5 AI patrol paths
  const spawnsWithPatrol = doc.value.spawns.filter((s) => s.patrolPoints && s.patrolPoints.length > 0);
  if (spawnsWithPatrol.length > 0) {
    const patrolNav = buildNavGrid();
    for (const s of spawnsWithPatrol) {
      const pts = s.patrolPoints!;
      const isSel = selectedSpawnId.value === s.id;
      const alpha = isSel ? 0.95 : 0.45;
      const mode = s.patrolMode ?? 'loop';
      ctx.save();
      ctx.globalAlpha = alpha;
      const drawSeg = (x1: number, y1: number, x2: number, y2: number, dashed = true) => {
        const blocked = lineHitsBlockedWall(patrolNav, x1, y1, x2, y2);
        ctx.strokeStyle = blocked ? '#f59e0b' : '#38bdf8';
        ctx.lineWidth = isSel ? 2.5 : 1.8;
        ctx.setLineDash(dashed ? [7, 5] : []);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      };
      drawSeg(s.x, s.y, pts[0].x, pts[0].y, true);
      for (let i = 0; i < pts.length - 1; i++) {
        drawSeg(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, true);
      }
      if (mode === 'loop' && pts.length > 1) {
        drawSeg(pts[pts.length - 1].x, pts[pts.length - 1].y, pts[0].x, pts[0].y, true);
      }
      ctx.setLineDash([]);
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        ctx.fillStyle = isSel ? '#0ea5e9' : '#1e3a4c';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = isSel ? 2 : 1;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isSel ? 10 : 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(i + 1), pt.x, pt.y + 3.5);
      }
      ctx.restore();
    }
  }

  // 10. Spawns（直接绘制怪物像素模型首帧、词条光环与等级标签）
  for (const s of doc.value.spawns) {
    const def = spawnDefMap.get(s.kind);
    const color = spawnColorMap.get(s.kind) ?? '#fff';
    const isSel = selectedSpawnId.value === s.id;
    const primaryAffix = s.affixes && s.affixes.length > 0 ? ENEMY_AFFIX_DEFS[s.affixes[0]] : null;

    const defaultScale = getDefaultSpawnScale(s);
    const drawScale =
      s.scaleOverride && s.scaleOverride > 0
        ? Math.max(0.3, Math.min(3.0, s.scaleOverride))
        : defaultScale;
    const isBig =
      s.kind === 'heavy_gunner' ||
      s.kind === 'dazhuang' ||
      s.kind === 'raider_chief' ||
      s.kind === 'burrow_nest';
    const scaleRatio = drawScale / Math.max(0.01, defaultScale);

    // 脚底光环 / 选中高亮圈
    if (primaryAffix || isSel) {
      const ringBase = isSel ? (isBig ? 34 : 24) : (isBig ? 28 : 20);
      ctx.beginPath();
      ctx.arc(s.x, s.y + Math.round((isBig ? 18 : 12) * scaleRatio), Math.round(ringBase * scaleRatio), 0, Math.PI * 2);
      ctx.fillStyle = primaryAffix ? `${primaryAffix.colorHex}44` : 'rgba(94, 242, 157, 0.2)';
      ctx.fill();
      ctx.strokeStyle = isSel ? '#5ef29d' : primaryAffix!.colorHex;
      ctx.lineWidth = isSel ? 2.5 : 1.5;
      ctx.stroke();
    }

    let labelTopY = s.y - 38;
    const img = def ? getImage(def.src) : null;
    if (img) {
      const fw = def?.isSheet ? Math.floor(img.width / 4) : img.width;
      const fh = img.height;
      // 与 RaidScene 保持 1:1 真实渲染缩放，避免 160x144 画布被误压成小蚂蚁
      const drawW = Math.round(fw * drawScale);
      const drawH = Math.round(fh * drawScale);
      const topPadRatio =
        s.kind === 'sniper' || s.kind === 'shield'
          ? 0.30
          : s.kind === 'raider_chief' || s.kind === 'heavy_gunner'
            ? 0.10
            : s.kind === 'dazhuang'
              ? 0.14
              : 0.08;
      labelTopY = s.y - drawH / 2 + Math.round(drawH * topPadRatio) - 16;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, fw, fh, s.x - drawW / 2, s.y - drawH / 2, drawW, drawH);
      ctx.restore();
    } else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0e12';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 敌人受击面积椭圆框（与 RaidScene.getEnemyHitbox 保持一致）
    if (s.kind !== 'player_spawn' && (showHitboxes.value || isSel)) {
      const hb = getEditorEnemyHitbox(s.kind, drawScale, img ? img.height : 96, s.kind === 'sniper' || s.kind === 'shield' || s.kind === 'raider_chief' || s.kind === 'heavy_gunner' || s.kind === 'dazhuang' || s.kind === 'burrow_nest' || s.kind === 'burrow_black_bug' || s.kind === 'burrow_red_bug' || s.kind === 'wasteland_hound' || s.kind === 'acid_sac_beast' || s.kind === 'carrion_crawler');
      ctx.save();
      ctx.strokeStyle = isSel ? '#5ef29d' : 'rgba(255, 107, 107, 0.85)';
      ctx.fillStyle = isSel ? 'rgba(94, 242, 157, 0.08)' : 'rgba(255, 107, 107, 0.08)';
      ctx.lineWidth = isSel ? 2 : 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + hb.offsetY, hb.rx, hb.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    const prefix =
      s.affixes && s.affixes.length > 0
        ? `[${s.affixes.map((aid) => ENEMY_AFFIX_DEFS[aid].label).join('·')}] `
        : '';
    const lvTxt = s.level ? ` Lv.${s.level}` : '';
    const fKey = s.kind !== 'player_spawn' ? (s.faction ?? getDefaultFactionForSpawn(s.kind)) : null;
    const fDef = fKey ? resolveFactionDef(fKey, factions.value) : null;
    const fTag = fDef ? `[${fDef.shortLabel}] ` : '';
    const lbl = `${fTag}${prefix}${spawnLabelMap.get(s.kind) ?? s.kind}${lvTxt}`;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(lbl).width + 8;
    ctx.fillStyle = 'rgba(10, 14, 18, 0.82)';
    ctx.fillRect(s.x - tw / 2, labelTopY, tw, 14);
    ctx.fillStyle = primaryAffix ? primaryAffix.colorHex : (fDef ? fDef.colorHex : color);
    ctx.fillText(lbl, s.x, labelTopY + 10);
  }

  // 11. Live Drag Ghost Preview (AoE-style!)
  if (
    isDrawing.value &&
    activeTool.value === 'colliders' &&
    colliderSubMode.value === 'draw' &&
    colliderDragStart &&
    colliderDragEnd
  ) {
    const x = Math.min(colliderDragStart.x, colliderDragEnd.x);
    const y = Math.min(colliderDragStart.y, colliderDragEnd.y);
    const w = Math.abs(colliderDragEnd.x - colliderDragStart.x);
    const h = Math.abs(colliderDragEnd.y - colliderDragStart.y);
    const isSolid = colliderBlockBullets.value;
    ctx.save();
    ctx.fillStyle = isSolid ? 'rgba(217, 70, 239, 0.34)' : 'rgba(6, 182, 212, 0.3)';
    ctx.strokeStyle = isSolid ? '#f0abfc' : '#67e8f9';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }
  if (isDrawing.value && dragStartCell && dragCurrentCell) {
    if (activeTool.value === 'ground' && groundSubMode.value === 'rect') {
      const cells = getRectCells(dragStartCell.gx, dragStartCell.gy, dragCurrentCell.gx, dragCurrentCell.gy, false);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.3)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      for (const c of cells) ctx.fillRect(c.gx * ts, c.gy * ts, ts, ts);
      const minX = Math.min(dragStartCell.gx, dragCurrentCell.gx) * ts;
      const minY = Math.min(dragStartCell.gy, dragCurrentCell.gy) * ts;
      const w = (Math.abs(dragCurrentCell.gx - dragStartCell.gx) + 1) * ts;
      const h = (Math.abs(dragCurrentCell.gy - dragStartCell.gy) + 1) * ts;
      ctx.strokeRect(minX, minY, w, h);
    } else if (activeTool.value === 'ground' && groundSubMode.value === 'street') {
      const sp = computeStreetSpan(dragStartCell.gx, dragStartCell.gy, dragCurrentCell.gx, dragCurrentCell.gy, streetRoadWidth.value);
      for (let t = sp.min; t <= sp.max; t++) {
        ctx.fillStyle = 'rgba(51, 65, 85, 0.65)';
        for (let off = sp.roadStart; off <= sp.roadEnd; off++) {
          ctx.fillRect((sp.horiz ? t : off) * ts, (sp.horiz ? off : t) * ts, ts, ts);
        }
        ctx.fillStyle = 'rgba(203, 213, 225, 0.45)';
        ctx.fillRect((sp.horiz ? t : sp.swTop) * ts, (sp.horiz ? sp.swTop : t) * ts, ts, ts);
        ctx.fillRect((sp.horiz ? t : sp.swBot) * ts, (sp.horiz ? sp.swBot : t) * ts, ts, ts);
      }
    } else if (activeTool.value === 'props' && stampCaptureMode.value) {
      const minX = Math.min(dragStartCell.gx, dragCurrentCell.gx) * ts;
      const minY = Math.min(dragStartCell.gy, dragCurrentCell.gy) * ts;
      const w = (Math.abs(dragCurrentCell.gx - dragStartCell.gx) + 1) * ts;
      const h = (Math.abs(dragCurrentCell.gy - dragStartCell.gy) + 1) * ts;
      ctx.save();
      ctx.fillStyle = 'rgba(168, 85, 247, 0.25)';
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(minX, minY, w, h);
      ctx.strokeRect(minX, minY, w, h);
      ctx.restore();
    } else if (activeTool.value === 'props' && propWireMode.value) {
      const horiz = Math.abs(dragCurrentCell.gx - dragStartCell.gx) >= Math.abs(dragCurrentCell.gy - dragStartCell.gy);
      const min = horiz ? Math.min(dragStartCell.gx, dragCurrentCell.gx) : Math.min(dragStartCell.gy, dragCurrentCell.gy);
      const max = horiz ? Math.max(dragStartCell.gx, dragCurrentCell.gx) : Math.max(dragStartCell.gy, dragCurrentCell.gy);
      const fixed = horiz ? dragStartCell.gy : dragStartCell.gx;
      ctx.fillStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      for (let t = min; t <= max; t++) {
        const gx = horiz ? t : fixed;
        const gy = horiz ? fixed : t;
        ctx.fillRect(gx * ts, gy * ts, ts, ts);
        ctx.strokeRect(gx * ts, gy * ts, ts, ts);
      }
    } else if (activeTool.value === 'walls') {
      const previewGrid = [...wg];
      const wt = selectedWallType.value;
      if (wallSubMode.value === 'room') {
        const minX = Math.min(dragStartCell.gx, dragCurrentCell.gx);
        const maxX = Math.max(dragStartCell.gx, dragCurrentCell.gx);
        const minY = Math.min(dragStartCell.gy, dragCurrentCell.gy);
        const maxY = Math.max(dragStartCell.gy, dragCurrentCell.gy);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.fillRect(minX * ts, minY * ts, (maxX - minX + 1) * ts, (maxY - minY + 1) * ts);
        const wallCells = getRectCells(minX, minY, maxX, maxY, true);
        for (const c of wallCells) previewGrid[c.gy * doc.value.cols + c.gx] = wt;
        if (roomAutoDoor.value && maxX - minX >= 3 && maxY - minY >= 3) {
          const midX = Math.floor((minX + maxX) / 2);
          previewGrid[maxY * doc.value.cols + midX] = 0;
          previewGrid[maxY * doc.value.cols + (midX + 1)] = 0;
        }
      } else if (wallSubMode.value === 'box') {
        for (const c of getRectCells(dragStartCell.gx, dragStartCell.gy, dragCurrentCell.gx, dragCurrentCell.gy, true)) {
          previewGrid[c.gy * doc.value.cols + c.gx] = wt;
        }
      } else {
        for (const c of getOrthoWallLine(dragStartCell.gx, dragStartCell.gy, dragCurrentCell.gx, dragCurrentCell.gy, shiftHeld.value)) {
          previewGrid[c.gy * doc.value.cols + c.gx] = wt;
        }
      }
      drawSeamlessWallGrid(ctx, previewGrid, doc.value.cols, doc.value.rows, ts, 0.65);
    }
  }

  // 12. Hover cursor preview
  if (!isDrawing.value && hoverCell.value) {
    if (activeTool.value === 'ground' && groundSubMode.value === 'brush') {
      const cells = getBrushCells(hoverCell.value.gx, hoverCell.value.gy, brushSize.value, doc.value.cols, doc.value.rows);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      for (const c of cells) ctx.strokeRect(c.gx * ts, c.gy * ts, ts, ts);
    } else if (activeTool.value === 'ground' || activeTool.value === 'walls' || activeTool.value === 'doors' || activeTool.value === 'erase') {
      ctx.strokeStyle = activeTool.value === 'erase' ? '#ef4444' : activeTool.value === 'doors' ? '#10b981' : '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(hoverCell.value.gx * ts, hoverCell.value.gy * ts, ts, ts);
    } else if (activeTool.value === 'props' && !editingProps.value && hoverWorld.value && activeStamp.value) {
      const st = activeStamp.value;
      const cell = worldToCell(hoverWorld.value.x, hoverWorld.value.y);
      const ox = Math.max(0, Math.min(doc.value.cols - st.wCells, cell.gx - Math.floor(st.wCells / 2)));
      const oy = Math.max(0, Math.min(doc.value.rows - st.hCells, cell.gy - Math.floor(st.hCells / 2)));
      ctx.save();
      ctx.globalAlpha = 0.72;
      for (const t of st.tiles) {
        const img = getGroundImg(t.key);
        if (img) ctx.drawImage(img, (ox + t.dx) * ts, (oy + t.dy) * ts, ts, ts);
      }
      for (const sp of st.props) {
        const def = resolveAnyPropDef(sp.key);
        const img = def ? getImage(def.src) : null;
        if (img) drawPropOnCanvas(ctx, sp.key, img, (ox + sp.dx) * ts, (oy + sp.dy) * ts);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(ox * ts, oy * ts, st.wCells * ts, st.hCells * ts);
      ctx.restore();
    } else if (activeTool.value === 'props' && !editingProps.value && hoverWorld.value) {
      const p = snapCoord(hoverWorld.value.x, hoverWorld.value.y);
      for (const { def, x, y } of plannedProps(p)) {
        const img = def ? getImage(def.src) : null;
        if (def && img) {
          ctx.save();
          ctx.globalAlpha = 0.65;
          drawPropOnCanvas(ctx, def.key, img, x, y);
          ctx.restore();
        }
        if (def && showHitboxes.value && !def.isGround && def.hitboxW > 0 && def.hitboxH > 0) {
          ctx.strokeStyle = def.isLowCover ? '#f59e0b' : '#5ef29d';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([5, 4]);
          ctx.strokeRect(x - def.hitboxW / 2, y - def.hitboxH / 2, def.hitboxW, def.hitboxH);
          ctx.setLineDash([]);
        }
        if (!arrangement.value && def?.variantLabel && selectedPropSlot.value && selectedPropSlot.value.variants.length > 1) {
          const tag = `${def.variantLabel} · 滚轮切换`;
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          const tw = ctx.measureText(tag).width + 10;
          const ty = img ? p.y - img.naturalHeight / 2 - 18 : p.y - 30;
          ctx.fillStyle = 'rgba(10, 14, 20, 0.88)';
          ctx.fillRect(p.x - tw / 2, ty, tw, 15);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillText(tag, p.x, ty + 11);
        }
      }
    } else if (activeTool.value === 'containers' && hoverWorld.value) {
      const p = snapCoord(hoverWorld.value.x, hoverWorld.value.y);
      const src =
        containerSrcMap.get(selectedContainerTexKey.value) ??
        containerFallbackSrcMap.get(selectedContainer.value);
      const img = src ? getImage(src) : null;
      if (img) {
        ctx.save();
        ctx.globalAlpha = 0.7;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, p.x - img.naturalWidth / 2, p.y - img.naturalHeight / 2);
        ctx.restore();
      }
      ctx.save();
      ctx.strokeStyle = '#f3c64f';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
      const bw = img ? Math.max(36, img.naturalWidth) : 40;
      const bh = img ? Math.max(32, img.naturalHeight) : 40;
      ctx.strokeRect(p.x - bw / 2, p.y - bh / 2, bw, bh);
      ctx.setLineDash([]);
      ctx.restore();
      const slot = selectedContainerSlot.value;
      if (slot && slot.variants.length > 1) {
        const tag = `${slot.activeDef.variantLabel ?? slot.displayLabel} · 滚轮切换`;
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        const tw = ctx.measureText(tag).width + 10;
        const ty = p.y - bh / 2 - 18;
        ctx.fillStyle = 'rgba(10, 14, 20, 0.88)';
        ctx.fillRect(p.x - tw / 2, ty, tw, 15);
        ctx.fillStyle = '#f3c64f';
        ctx.fillText(tag, p.x, ty + 11);
      }
    } else if (activeTool.value === 'spawns' && spawnSubMode.value === 'place' && hoverWorld.value) {
      const p = snapCoord(hoverWorld.value.x, hoverWorld.value.y);
      const def = spawnDefMap.get(selectedSpawn.value);
      const img = def ? getImage(def.src) : null;
      const tempSpawn: PlacedSpawn = { id: '__preview', kind: selectedSpawn.value, x: p.x, y: p.y };
      const drawScale = getDefaultSpawnScale(tempSpawn);
      const fw = img ? (def?.isSheet ? Math.floor(img.width / 4) : img.width) : 96;
      const fh = img ? img.height : 96;
      const drawW = Math.round(fw * drawScale);
      const drawH = Math.round(fh * drawScale);
      if (img) {
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, fw, fh, p.x - drawW / 2, p.y - drawH / 2, drawW, drawH);
        ctx.restore();
      }
      if (selectedSpawn.value !== 'player_spawn') {
        const isBottomOrigin =
          selectedSpawn.value === 'sniper' ||
          selectedSpawn.value === 'shield' ||
          selectedSpawn.value === 'raider_chief' ||
          selectedSpawn.value === 'heavy_gunner' ||
          selectedSpawn.value === 'dazhuang' ||
          selectedSpawn.value === 'burrow_nest' ||
          selectedSpawn.value === 'burrow_black_bug' ||
          selectedSpawn.value === 'burrow_red_bug' ||
          selectedSpawn.value === 'wasteland_hound' ||
          selectedSpawn.value === 'acid_sac_beast' ||
          selectedSpawn.value === 'carrion_crawler';
        const hb = getEditorEnemyHitbox(selectedSpawn.value, drawScale, fh, isBottomOrigin);
        ctx.save();
        ctx.strokeStyle = '#ff6b6b';
        ctx.fillStyle = 'rgba(255, 107, 107, 0.14)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + hb.offsetY, hb.rx, hb.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    } else if (hoverWorld.value) {
      const p = snapCoord(hoverWorld.value.x, hoverWorld.value.y);
      ctx.strokeStyle = '#5ef29d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawCatastropheOverlay(ctx);

  // Border
  ctx.strokeStyle = '#3b4858';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, worldW.value, worldH.value);
  ctx.restore();
}

function isTypingInInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function onKeyDown(e: KeyboardEvent): void {
  if (isTypingInInput(e.target)) return;
  if (e.key === 'Escape' && editingProps.value) { exitPropEdit(); draw(); return; }
  if (e.code === 'Space') {
    e.preventDefault();
    spaceHeld.value = true;
  }
  if (e.key === 'Shift') {
    shiftHeld.value = true;
    if (isDrawing.value) draw();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
  } else if (e.key === '[') {
    brushSize.value = brushSize.value === 5 ? 3 : 1;
  } else if (e.key === ']') {
    brushSize.value = brushSize.value === 1 ? 3 : 5;
  } else if (e.key.toLowerCase() === 'r' && activeTool.value === 'ground') {
    rotateGroundTile();
  }
}
function onKeyUp(e: KeyboardEvent): void {
  if (e.code === 'Space') spaceHeld.value = false;
  if (e.key === 'Shift') {
    shiftHeld.value = false;
    if (isDrawing.value) draw();
  }
}
function onResize(): void {
  draw();
}

watch([showGrid, showHitboxes, showDoorClear, showBfsOverlay, brushSize], draw);
watch([showCatastropheEditor, showCatastropheOverlay], () => { void nextTick(draw); });
watch(() => doc.value.catastrophe, draw, { deep: true });

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mouseup', onPointerUp);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('resize', onResize);
  draw();
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('mouseup', onPointerUp);
  window.removeEventListener('blur', onWindowBlur);
  window.removeEventListener('resize', onResize);
  if (toastTimer) window.clearTimeout(toastTimer);
});
</script>

<template>
  <div class="editor-root">
    <!-- Top Toolbar -->
    <header class="ed-toolbar">
      <div class="tb-left">
        <button class="tb-btn ghost" @click="emit('close')">← 返回</button>
        <div class="mode-switch">
          <button :class="{ active: doc.mode === 'prefab' }" @click="switchMode('prefab')">
            据点蓝图
          </button>
          <button :class="{ active: doc.mode === 'map' }" @click="switchMode('map')">
            整张地图
          </button>
        </div>
        <input v-model="doc.name" class="name-input" placeholder="地图/蓝图名称" />
        <button class="tb-btn" :disabled="undoStack.length === 0" title="Ctrl+Z" @click="undo">
          ↶ 撤销
        </button>
        <button class="tb-btn" :disabled="redoStack.length === 0" title="Ctrl+Y" @click="redo">
          ↷ 重做
        </button>
      </div>

      <div class="tb-right">
        <button class="tb-btn catastrophe-toggle" :class="{ selected: showCatastropheEditor }" @click="showCatastropheEditor = !showCatastropheEditor">触发器</button>
        <button class="tb-btn" @click="showFactionModal = true">阵营 ({{ factions.length }})</button>
        <button class="tb-btn accent-blue" @click="openDatabaseModal">
          蓝图库 ({{ prefabDb.length }})
        </button>
        <button
          class="tb-btn"
          :class="{ 'accent-green': Boolean(doc.tiledBackdrop) }"
          title="选择 Tiled .tmj 作为只读美术底图并自动提取碰撞框"
          @click="showTiledBackdropModal = true"
        >
          {{ doc.tiledBackdrop ? 'Tiled 底图 ✓' : 'Tiled 底图' }}
        </button>
        <button
          v-if="doc.tiledBackdrop"
          class="tb-btn"
          :class="{ 'accent-blue': activeTiledPortals.length > 0 }"
          title="编辑 Tiled portals 对象层的跨图传送门连线"
          @click="showPortalLinksModal = true"
        >
          传送门 ({{ activeTiledPortals.length }})
        </button>
        <button class="tb-btn" @click="saveToBrowser">保存</button>
        <button class="tb-btn" @click="triggerImport">导入 JSON/Tiled</button>
        <button class="tb-btn accent-blue" @click="exportTiled">导出 Tiled</button>
        <button class="tb-btn" @click="exportNative">导出蓝图</button>
        <button class="tb-btn accent-green" title="保存并直接进入当前地图/蓝图测试游玩" @click="handlePlaytest">
          ▶ 测试游玩
        </button>
        <input ref="fileInput" type="file" accept=".json,.tmj" hidden @change="handleFileImport" />
      </div>
    </header>

    <div class="ed-body" :class="{ 'catastrophe-active': showCatastropheEditor }">
      <!-- Left Palette -->
      <aside class="ed-palette">
        <div class="tool-tabs">
          <button :class="{ active: activeTool === 'ground' }" @click="activeTool = 'ground'">地表</button>
          <button :class="{ active: activeTool === 'walls' }" @click="activeTool = 'walls'">墙体</button>
          <button :class="{ active: activeTool === 'doors' }" @click="activeTool = 'doors'">门</button>
          <button :class="{ active: activeTool === 'props' }" @click="activeTool = 'props'">道具</button>
          <button :class="{ active: activeTool === 'colliders' }" @click="activeTool = 'colliders'">空气墙</button>
          <button :class="{ active: activeTool === 'containers' }" @click="activeTool = 'containers'">物资</button>
          <button :class="{ active: activeTool === 'spawns' }" @click="activeTool = 'spawns'">刷怪</button>
          <button :class="{ active: activeTool === 'extracts' }" @click="activeTool = 'extracts'">撤离</button>
          <button :class="{ active: activeTool === 'erase' }" @click="activeTool = 'erase'">橡皮</button>
        </div>

        <!-- Contextual AoE sub-mode bar -->
        <div v-if="activeTool === 'ground'" class="submode-bar">
          <div class="submode-row">
            <button :class="{ active: groundSubMode === 'brush' }" @click="groundSubMode = 'brush'">笔刷</button>
            <button :class="{ active: groundSubMode === 'rect' }" @click="groundSubMode = 'rect'">拉矩形</button>
            <button :class="{ active: groundSubMode === 'fill' }" @click="groundSubMode = 'fill'">油漆桶</button>
            <button :class="{ active: groundSubMode === 'street' }" @click="groundSubMode = 'street'">拉街道</button>
            <button title="快捷键 R 旋转地砖 90°" @click="rotateGroundTile">↻ {{ groundRotDeg }}°</button>
            <label class="chk-mini" style="margin-left: 4px" title="开启后笔刷/拉矩形会自动把草地、人行道、深水拼接成边缘与纯色内部">
              <input v-model="meAutoTile" type="checkbox" /> 自动拼接
            </label>
          </div>
          <div v-if="groundSubMode === 'brush'" class="submode-row">
            <span class="sub-lbl">笔刷</span>
            <button :class="{ active: brushSize === 1 }" @click="brushSize = 1">1×1</button>
            <button :class="{ active: brushSize === 3 }" @click="brushSize = 3">3×3</button>
            <button :class="{ active: brushSize === 5 }" @click="brushSize = 5">5×5</button>
          </div>
          <div v-else-if="groundSubMode === 'street'" class="submode-row">
            <span class="sub-lbl">路宽</span>
            <button :class="{ active: streetRoadWidth === 2 }" @click="streetRoadWidth = 2">2格</button>
            <button :class="{ active: streetRoadWidth === 4 }" @click="streetRoadWidth = 4">4格</button>
            <button :class="{ active: streetRoadWidth === 6 }" @click="streetRoadWidth = 6">6格</button>
            <label class="chk-mini" style="margin-left: 4px">
              <input v-model="streetAddProps" type="checkbox" /> 街景
            </label>
          </div>
          <div class="me-browser-head">
            <div class="me-theme-pills">
              <button
                v-for="tab in GROUND_THEME_TABS"
                :key="tab.key"
                class="me-theme-pill"
                :class="{ active: groundThemeKey === tab.key }"
                @click="groundThemeKey = tab.key"
              >
                {{ tab.label }}
              </button>
            </div>
            <input
              v-model="groundSearch"
              class="me-search-input"
              type="text"
              placeholder="搜地表：柏油 / 草地 / sidewalk"
            />
          </div>
        </div>

        <div v-else-if="activeTool === 'walls'" class="submode-bar">
          <div class="submode-row">
            <button :class="{ active: wallSubMode === 'line' }" @click="wallSubMode = 'line'">拉墙</button>
            <button :class="{ active: wallSubMode === 'box' }" @click="wallSubMode = 'box'">框墙</button>
          </div>
          <div class="submode-row">
            <button
              v-for="wm in MAP_WALL_MATERIAL_PALETTE"
              :key="wm.value"
              class="mat-chip"
              :class="{ active: selectedWallType === wm.value }"
              :title="wm.desc"
              @click="selectedWallType = wm.value"
            >
              <span class="mat-dot" :style="{ background: wm.color }"></span>
              {{ wm.label }}
            </button>
          </div>
          <label v-if="wallSubMode === 'room'" class="chk-mini">
            <input v-model="roomAutoDoor" type="checkbox" /> 建房自动在南墙开 2 格门
          </label>
          <div v-else-if="wallSubMode === 'line'" class="sub-hint">按住 Shift 可拉 L 形折线墙</div>
        </div>

        <div v-else-if="activeTool === 'props'" class="submode-bar">
          <button
            type="button"
            class="me-theme-pill"
            :class="{ active: editingProps }"
            @click="editingProps ? exitPropEdit() : (editingProps = true); draw()"
          >
            {{ editingProps ? '✓ 退出物件编辑' : '编辑已放置物件' }}
          </button>
          <template v-if="editingProps">
            <span>{{ pickingParent ? '点击承载物件 · Esc 退出' : '点击选中，拖动调整位置' }}</span>
            <button :disabled="!selectedPlaced" @click="pickingParent = true">附着到物件</button>
            <button v-if="selectedPlaced?.attachedTo" @click="pushHistory(); delete selectedPlaced.attachedTo; pickingParent = false; draw()">解除附着</button>
          </template>
          <div class="me-browser-head">
            <div class="me-theme-pills">
              <button
                class="me-theme-pill me-stamp-pill"
                :class="{ active: meThemeShort === '__stamps__' }"
                @click="propWireMode = false; meThemeShort = '__stamps__'"
              >
                整组预设
              </button>
              <button
                class="me-theme-pill me-anim-pill"
                :class="{ active: meThemeShort === '__animated__' }"
                @click="propWireMode = false; activeStampId = null; meThemeShort = '__animated__'"
              >
                动态元素
              </button>
              <button
                v-for="th in visiblePropThemes"
                :key="th.short"
                class="me-theme-pill"
                :class="{ active: meThemeShort === th.short }"
                @click="propWireMode = false; activeStampId = null; meThemeShort = th.short"
              >
                {{ th.label }}
              </button>
              <button
                class="me-theme-pill me-expand-pill"
                @click="showAllPropThemes = !showAllPropThemes"
              >
                {{ showAllPropThemes ? '收起 ▲' : `全部 ${MODERN_EXTERIORS_THEMES.length} ▼` }}
              </button>
            </div>
            <input
              v-model="meSearch"
              class="me-search-input"
              type="text"
              placeholder="搜道具：铁丝网 / 坦克 / car"
            />
          </div>
        </div>

        <div v-else-if="activeTool === 'colliders'" class="submode-bar">
          <div class="submode-row">
            <button :class="{ active: colliderSubMode === 'draw' }" @click="colliderSubMode = 'draw'">画空气墙</button>
            <button :class="{ active: colliderSubMode === 'toggle_prop' }" @click="colliderSubMode = 'toggle_prop'">删物件原碰撞</button>
          </div>
          <div v-if="colliderSubMode === 'draw'" class="submode-row">
            <button :class="{ active: colliderBlockBullets }" @click="colliderBlockBullets = true">实心(挡子弹)</button>
            <button :class="{ active: !colliderBlockBullets }" @click="colliderBlockBullets = false">仅挡人</button>
          </div>
        </div>

        <div v-else-if="activeTool === 'spawns'" class="submode-bar">
          <div class="submode-row">
            <button :class="{ active: spawnSubMode === 'place' }" @click="spawnSubMode = 'place'">放置敌人</button>
            <button
              :class="{ active: spawnSubMode === 'patrol' }"
              :disabled="!selectedPlacedSpawn || selectedPlacedSpawn.kind === 'player_spawn'"
              @click="spawnSubMode = 'patrol'"
            >
              编巡逻线
            </button>
          </div>
          <div v-if="spawnSubMode === 'patrol'" class="sub-hint">
            左键添加路径点 · 右键路径点删除
          </div>
        </div>

        <div ref="paletteScrollRef" class="palette-scroll">
          <div v-if="activeTool === 'ground' || (activeTool === 'walls' && wallSubMode === 'room')" class="me-browser-body">
            <div v-if="groundThemeKey !== '__common__' && meLoading" class="pal-hint">正在读取地表素材索引...</div>
            <template v-else>
              <div class="pal-grid">
                <button
                  v-for="t in groundVisibleEntries"
                  :key="t.key"
                  class="pal-item"
                  :class="{ selected: selectedTile === t.key }"
                  :title="t.label"
                  @click="selectedTile = t.key"
                >
                  <img :src="t.src" loading="lazy" class="pixel-art pal-img" />
                  <span class="pal-name">{{ t.label }}</span>
                </button>
              </div>
              <button
                v-if="groundFilteredEntries.length > groundPageLimit"
                class="me-load-more"
                @click="groundPageLimit += 72"
              >
                加载更多（{{ groundVisibleEntries.length }} / {{ groundFilteredEntries.length }}）
              </button>
            </template>
          </div>

          <div v-else-if="activeTool === 'walls'" class="pal-hint">
            墙体已升级为**自动无缝拼接（Auto-Tiling）**！<br />
            直接在画布按住左键拖拽即可拉出连贯砖墙，拐角会自动无缝连接。
          </div>

          <div v-else-if="activeTool === 'doors'" class="pal-grid">
            <button
              v-for="door in MAP_DOOR_PALETTE"
              :key="door.id"
              class="pal-item"
              :class="{ selected: selectedDoorKind === door.kind && selectedDoorWidth === door.width }"
              @click="selectedDoorKind = door.kind; selectedDoorWidth = door.width"
            >
              <div class="door-thumb" :class="[door.kind, `w-${door.width}`]">
                <span class="leaf"></span>
                <span v-if="door.width === 2" class="leaf"></span>
              </div>
              <span>{{ door.label }}</span>
            </button>
          </div>

          <div v-else-if="activeTool === 'props' && showMeBrowser && meThemeShort === '__stamps__'" class="me-browser-body">
            <button
              v-if="expandedStampParent"
              type="button"
              class="stamp-back-btn"
              @click="expandedStampParentId = null; resetPaletteScroll()"
            >
              ← 返回大预设（当前：{{ expandedStampParent.label }}）
            </button>
            <button
              v-else
              type="button"
              class="stamp-capture-btn"
              :class="{ active: stampCaptureMode }"
              @click="toggleStampCapture"
            >
              {{ stampCaptureMode ? '正在框选…（再次点击取消）' : '+ 框选画布存为自定义预设' }}
            </button>
            <div class="stamp-list">
              <div
                v-for="st in displayedStamps"
                :key="st.id"
                class="stamp-card"
                :class="{ selected: activeStampId === st.id }"
                @click="selectStamp(st)"
              >
                <div class="stamp-card-head">
                  <span class="stamp-name">
                    {{ st.label }}
                    <em v-if="st.isCustom" class="stamp-custom-tag">自定义</em>
                  </span>
                  <span class="stamp-head-right">
                    <button
                      v-if="st.children && st.children.length > 0"
                      type="button"
                      class="stamp-split-btn"
                      title="进入二级分类查看拆分的小预设"
                      @click.stop="openStampChildren(st)"
                    >
                      拆分 ({{ st.children.length }})
                    </button>
                    <span class="stamp-size">{{ st.wCells }}×{{ st.hCells }} 格</span>
                    <button
                      v-if="st.isCustom"
                      type="button"
                      class="stamp-del-btn"
                      title="删除此预设"
                      @click.stop="removeCustomStamp(st.id)"
                    >
                      ✕
                    </button>
                  </span>
                </div>
                <div class="stamp-desc">{{ st.desc }}</div>
              </div>
            </div>
          </div>

          <div v-else-if="activeTool === 'props' && showMeBrowser && meThemeShort === '__animated__'" class="me-browser-body">
            <div class="pal-grid">
              <button
                v-for="anim in MODERN_EXTERIORS_ANIMATED_PROPS"
                :key="anim.key"
                class="pal-item has-badge"
                :class="{ selected: selectedPropKey === anim.key }"
                :title="`${anim.label}（${anim.frames} 帧 @ ${anim.fps} FPS）`"
                @click="selectMeProp(anim.key)"
              >
                <span class="prop-badge danger">动态</span>
                <div
                  class="me-anim-thumb pixel-art"
                  :style="{
                    backgroundImage: `url(${anim.url})`,
                    backgroundSize: `${anim.frames * 100}% 100%`,
                  }"
                ></div>
                <span class="pal-name">{{ anim.label }}</span>
              </button>
            </div>
          </div>

          <div v-else-if="activeTool === 'props' && showMeBrowser" class="me-browser-body">
            <div v-if="meLoading" class="pal-hint">正在读取现代素材库索引...</div>
            <div v-else-if="!meManifest" class="pal-hint">未找到 modern_exteriors/manifest.json</div>
            <template v-else>
              <div class="pal-grid">
                <button
                  v-for="item in meVisibleEntries"
                  :key="item.key"
                  class="pal-item"
                  :class="{ selected: selectedPropKey === item.key }"
                  :title="item.file"
                  @click="selectMeProp(item.key)"
                >
                  <img :src="item.src" loading="lazy" class="pixel-art pal-img" />
                  <span class="pal-name">{{ item.label }}</span>
                </button>
              </div>
              <button
                v-if="meFilteredFiles.length > mePageLimit"
                class="me-load-more"
                @click="mePageLimit += 72"
              >
                加载更多（{{ meVisibleEntries.length }} / {{ meFilteredFiles.length }}）
              </button>
            </template>
          </div>

          <div v-else-if="activeTool === 'props'" class="pal-grid">
            <button
              v-for="slot in groupedFilteredProps"
              :key="slot.groupId"
              class="pal-item has-badge"
              :class="{ selected: isPropSlotSelected(slot) }"
              :title="slot.variants.length > 1 ? `${slot.displayLabel}（共${slot.variants.length}面，选中后滚轮切换）` : slot.displayLabel"
              @click="selectPropSlot(slot)"
            >
              <span v-if="slot.variants.length > 1" class="variant-badge">
                {{ slot.activeDef.variantLabel ?? `${slot.variants.length}面` }} · {{ slot.variants.length }}
              </span>
              <span v-if="slot.activeDef.badge" class="prop-badge" :class="slot.activeDef.badgeTone">{{ slot.activeDef.badge }}</span>
              <img :src="slot.activeDef.src" class="pixel-art pal-img" />
              <span class="pal-name">{{ slot.displayLabel }}</span>
            </button>
          </div>

          <div v-else-if="activeTool === 'containers'" class="pal-grid">
            <button
              v-for="slot in groupedContainers"
              :key="slot.groupId"
              class="pal-item has-badge"
              :class="{ selected: isContainerSlotSelected(slot) }"
              :title="slot.variants.length > 1 ? `${slot.displayLabel}（共${slot.variants.length}面，点击或滚轮切换）` : slot.displayLabel"
              @click="selectContainerSlot(slot)"
            >
              <span v-if="slot.variants.length > 1" class="variant-badge">
                {{ slot.activeDef.variantLabel ?? `${slot.variants.length}面` }} · {{ slot.variants.length }}
              </span>
              <img :src="slot.activeDef.src" class="pixel-art pal-img" />
              <span class="pal-name">{{ slot.displayLabel }}</span>
            </button>
          </div>

          <div v-else-if="activeTool === 'spawns'" class="pal-list">
            <button
              v-for="s in MAP_SPAWN_PALETTE"
              :key="s.kind"
              class="pal-row"
              :class="{ selected: selectedSpawn === s.kind }"
              @click="selectedSpawn = s.kind"
            >
              <span
                class="spawn-thumb pixel-art"
                :style="{
                  backgroundImage: `url(${s.src})`,
                  backgroundSize: s.isSheet ? '400% 100%' : 'contain',
                  borderColor: s.color,
                }"
              ></span>
              <span>{{ s.label }}</span>
            </button>
            <div class="pal-hint" style="margin-top: 4px">
              提示：点击画布上已放置的怪物可在右侧自定义等级、血量、攻击与词条；点击空白处放置新怪物。
            </div>
          </div>

          <div v-else-if="activeTool === 'colliders'" class="pal-hint">
            <template v-if="colliderSubMode === 'draw'">
              左键在画布上<strong>拖拉矩形</strong>创建空气墙（局内隐形）。<br />
             · <strong>实心</strong>：挡人 + 挡子弹 + 参与寻路<br />
             · <strong>仅挡人</strong>：子弹可穿，大壮冲锋撞上会停下眩晕<br />
              右键点击或使用橡皮可删除空气墙。
            </template>
            <template v-else>
              点击画布上已有的物件，可<strong>禁用/恢复</strong>它原有的占位碰撞体积（禁用后显示灰色叉线虚线框），再切回「画空气墙」自己补画更贴合的范围。
            </template>
          </div>

          <div v-else-if="activeTool === 'extracts'" class="pal-hint">
            点击画布放置绿色撤离点（半径 110px）。固定关卡建议至少放置 2 个撤离点。
          </div>

          <div v-else class="pal-hint">
            点击或拖动擦除画布上的物体、墙体或恢复默认地表。在任意工具下**右键点击**也可快速擦除。
          </div>
        </div>
      </aside>

      <!-- Center Canvas -->
      <div
        ref="canvasWrapRef"
        class="ed-canvas-wrap"
        :class="{ 'pan-ready': spaceHeld && !isPanning, panning: isPanning }"
        @contextmenu.prevent
        @mousedown="onPointerDown"
        @mousemove="onPointerMove"
        @mouseleave="hoverWorld = null; hoverCell = null; draw()"
        @wheel="onWheel"
      >
        <canvas ref="canvasRef"></canvas>
        <div
          v-if="dragSizeBadge"
          class="size-badge"
          :style="{ left: `${pointerScreen.x + 14}px`, top: `${pointerScreen.y + 14}px` }"
        >
          {{ dragSizeBadge }}
        </div>
        <div class="canvas-hud">
          <div class="hud-zoom-ctrl" @mousedown.stop @click.stop @mouseup.stop>
            <button type="button" class="hz-btn" title="缩小" @click="zoom = Math.max(0.25, +(zoom - 0.15).toFixed(2)); draw()">-</button>
            <span class="hz-val">{{ Math.round(zoom * 100) }}%</span>
            <button type="button" class="hz-btn" title="放大" @click="zoom = Math.min(3, +(zoom + 0.15).toFixed(2)); draw()">+</button>
            <button type="button" class="hz-btn" title="100%" @click="zoom = 1; draw()">1:1</button>
            <button type="button" class="hz-btn" title="适应画布" @click="fitView()">适应</button>
          </div>
          <span v-if="hoverWorld">坐标 {{ Math.round(hoverWorld.x) }}, {{ Math.round(hoverWorld.y) }}</span>
          <span v-if="selectedPropHasVariants" class="hud-highlight">滚轮切视角 · Ctrl+滚轮缩放 · Space+拖拽平移 · 右键擦除</span>
          <span v-else>Space+拖拽 / 中键 平移 · 滚轮缩放 · Ctrl+Z 撤销 · [ / ] 笔刷大小 · 右键擦除</span>
        </div>
        <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
      </div>

      <!-- Right Inspector -->
      <aside class="ed-inspector">
        <div v-if="selectedPlacedSpawn" class="ins-card spawn-editor-card">
          <div class="se-head">
            <h3>
              {{ spawnLabelMap.get(selectedPlacedSpawn.kind) ?? selectedPlacedSpawn.kind }}
            </h3>
            <button class="se-x" @click="selectedSpawnId = null">✕</button>
          </div>

          <template v-if="selectedPlacedSpawn.kind !== 'player_spawn'">
            <div class="se-grid">
              <label>
                等级 (留空随机)
                <select
                  :value="selectedPlacedSpawn.level ?? ''"
                  @change="(e) => { const v = (e.target as HTMLSelectElement).value; selectedPlacedSpawn!.level = v ? (Number(v) as GearTier) : undefined; draw(); }"
                >
                  <option value="">默认随机</option>
                  <option v-for="lv in ([1, 2, 3, 4, 5, 6] as const)" :key="lv" :value="lv">Lv.{{ lv }}</option>
                </select>
              </label>
              <label>
                血量 (默认 {{ getDefaultSpawnStats(selectedPlacedSpawn).hp }})
                <input
                  type="number"
                  min="1"
                  :placeholder="String(getDefaultSpawnStats(selectedPlacedSpawn).hp)"
                  :value="selectedPlacedSpawn.hpOverride ?? ''"
                  @input="(e) => { const v = (e.target as HTMLInputElement).value; selectedPlacedSpawn!.hpOverride = v ? Number(v) : undefined; }"
                />
              </label>
              <label>
                护甲耐久 ({{ getDefaultSpawnStats(selectedPlacedSpawn).armor }})
                <input
                  type="number"
                  min="0"
                  :placeholder="String(getDefaultSpawnStats(selectedPlacedSpawn).armor)"
                  :value="selectedPlacedSpawn.armorDurabilityOverride ?? ''"
                  @input="(e) => { const v = (e.target as HTMLInputElement).value; selectedPlacedSpawn!.armorDurabilityOverride = v ? Number(v) : undefined; }"
                />
              </label>
              <label>
                伤害 (默认 {{ getDefaultSpawnStats(selectedPlacedSpawn).damage }})
                <input
                  type="number"
                  min="1"
                  :placeholder="String(getDefaultSpawnStats(selectedPlacedSpawn).damage)"
                  :value="selectedPlacedSpawn.damageOverride ?? ''"
                  @input="(e) => { const v = (e.target as HTMLInputElement).value; selectedPlacedSpawn!.damageOverride = v ? Number(v) : undefined; }"
                />
              </label>
              <label>
                穿甲等级 (1~6)
                <input
                  type="number"
                  min="1"
                  max="6"
                  placeholder="默认"
                  :value="selectedPlacedSpawn.penLevelOverride ?? ''"
                  @input="(e) => { const v = (e.target as HTMLInputElement).value; selectedPlacedSpawn!.penLevelOverride = v ? (Math.max(1, Math.min(6, Number(v))) as GearTier) : undefined; }"
                />
              </label>
              <label>
                移速 ({{ getDefaultSpawnStats(selectedPlacedSpawn).speed }})
                <input
                  type="number"
                  min="20"
                  :placeholder="String(getDefaultSpawnStats(selectedPlacedSpawn).speed)"
                  :value="selectedPlacedSpawn.chaseSpeedOverride ?? ''"
                  @input="(e) => { const v = (e.target as HTMLInputElement).value; selectedPlacedSpawn!.chaseSpeedOverride = v ? Number(v) : undefined; }"
                />
              </label>
              <label>
                体型倍率 (默认 {{ getDefaultSpawnScale(selectedPlacedSpawn).toFixed(2) }})
                <input
                  type="number"
                  min="0.3"
                  max="3"
                  step="0.05"
                  :placeholder="getDefaultSpawnScale(selectedPlacedSpawn).toFixed(2)"
                  :value="selectedPlacedSpawn.scaleOverride ?? ''"
                  @input="(e) => { const v = (e.target as HTMLInputElement).value; selectedPlacedSpawn!.scaleOverride = v ? Math.max(0.3, Math.min(3, Number(v))) : undefined; draw(); }"
                />
              </label>
              <template v-if="selectedPlacedSpawn.kind === 'burrow_nest'">
                <label>
                  最大存活虫数 ({{ BURROW_NEST_CONFIG.maxAliveBugs }})
                  <input
                    type="number"
                    min="1"
                    max="20"
                    :placeholder="String(BURROW_NEST_CONFIG.maxAliveBugs)"
                    :value="selectedPlacedSpawn.nestMaxBugs ?? ''"
                    @input="(e) => { const v = (e.target as HTMLInputElement).value; selectedPlacedSpawn!.nestMaxBugs = v ? Math.max(1, Number(v)) : undefined; }"
                  />
                </label>
                <label>
                  黑虫比例 ({{ BURROW_NEST_CONFIG.blackBugRatio }})
                  <input
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    :placeholder="String(BURROW_NEST_CONFIG.blackBugRatio)"
                    :value="selectedPlacedSpawn.nestBlackRatio ?? ''"
                    @input="(e) => { const v = (e.target as HTMLInputElement).value; selectedPlacedSpawn!.nestBlackRatio = v ? Math.max(0, Math.min(1, Number(v))) : undefined; }"
                  />
                </label>
                <label>
                  子虫血量倍率 ({{ BURROW_NEST_CONFIG.spawnBugHpMult }})
                  <input
                    type="number"
                    min="0.2"
                    step="0.1"
                    :placeholder="String(BURROW_NEST_CONFIG.spawnBugHpMult)"
                    :value="selectedPlacedSpawn.nestBugHpMult ?? ''"
                    @input="(e) => { const v = (e.target as HTMLInputElement).value; selectedPlacedSpawn!.nestBugHpMult = v ? Math.max(0.2, Number(v)) : undefined; }"
                  />
                </label>
                <label>
                  子虫伤害倍率 ({{ BURROW_NEST_CONFIG.spawnBugDamageMult }})
                  <input
                    type="number"
                    min="0.2"
                    step="0.1"
                    :placeholder="String(BURROW_NEST_CONFIG.spawnBugDamageMult)"
                    :value="selectedPlacedSpawn.nestBugDamageMult ?? ''"
                    @input="(e) => { const v = (e.target as HTMLInputElement).value; selectedPlacedSpawn!.nestBugDamageMult = v ? Math.max(0.2, Number(v)) : undefined; }"
                  />
                </label>
              </template>
            </div>

            <div class="se-affix-block">
              <div class="se-faction-head">
                <span class="se-sub">所属阵营（非同阵营即互殴）</span>
                <button type="button" class="se-wchip" @click="showFactionModal = true">管理分组</button>
              </div>
              <div class="se-faction-chips">
                <button
                  v-for="fDef in factions"
                  :key="fDef.id"
                  type="button"
                  class="se-pbtn"
                  :class="{ active: (selectedPlacedSpawn.faction ?? getDefaultFactionForSpawn(selectedPlacedSpawn.kind)) === fDef.id }"
                  :style="{
                    borderColor: (selectedPlacedSpawn.faction ?? getDefaultFactionForSpawn(selectedPlacedSpawn.kind)) === fDef.id ? fDef.colorHex : '#2d3a48',
                    color: (selectedPlacedSpawn.faction ?? getDefaultFactionForSpawn(selectedPlacedSpawn.kind)) === fDef.id ? fDef.colorHex : '#9aa7b4',
                  }"
                  :title="`${fDef.name}${fDef.hostileToPlayer ? ' · 敌对玩家' : ' · 友军'}`"
                  @click="selectedPlacedSpawn!.faction = fDef.id as EnemyFaction; draw();"
                >
                  {{ fDef.shortLabel }}
                </button>
              </div>
            </div>

            <div class="se-affix-block">
              <div class="se-sub">自定义词条（勾选即覆盖默认随机）</div>
              <div class="se-affix-list">
                <button
                  v-for="af in allEnemyAffixList"
                  :key="af.id"
                  type="button"
                  class="se-af-chip"
                  :class="{
                    active: selectedPlacedSpawn.affixes?.includes(af.id),
                  }"
                  :disabled="!isSpawnAffixCompatible(selectedPlacedSpawn, af.id) && !selectedPlacedSpawn.affixes?.includes(af.id)"
                  :title="!isSpawnAffixCompatible(selectedPlacedSpawn, af.id) ? `不兼容当前兵种（${af.desc}）` : af.desc"
                  :style="{
                    borderColor: selectedPlacedSpawn.affixes?.includes(af.id) ? af.colorHex : '#2c3846',
                    color: selectedPlacedSpawn.affixes?.includes(af.id) ? af.colorHex : '#9aa7b4',
                    opacity: !isSpawnAffixCompatible(selectedPlacedSpawn, af.id) && !selectedPlacedSpawn.affixes?.includes(af.id) ? 0.35 : 1,
                    cursor: !isSpawnAffixCompatible(selectedPlacedSpawn, af.id) && !selectedPlacedSpawn.affixes?.includes(af.id) ? 'not-allowed' : 'pointer',
                  }"
                  @click="toggleSpawnAffix(selectedPlacedSpawn, af.id)"
                >
                  {{ af.label }}
                </button>
              </div>
            </div>

            <div class="se-patrol-block">
              <div class="se-sub">
                巡逻路径（{{ selectedPlacedSpawn.patrolPoints?.length ?? 0 }} 点）
              </div>
              <div class="se-patrol-row">
                <button
                  type="button"
                  class="se-pbtn"
                  :class="{ active: (selectedPlacedSpawn.patrolMode ?? 'loop') === 'loop' }"
                  @click="selectedPlacedSpawn!.patrolMode = 'loop'; draw();"
                >
                  闭环循环
                </button>
                <button
                  type="button"
                  class="se-pbtn"
                  :class="{ active: selectedPlacedSpawn.patrolMode === 'pingpong' }"
                  @click="selectedPlacedSpawn!.patrolMode = 'pingpong'; draw();"
                >
                  往返折返
                </button>
              </div>
              <div class="se-wait-row">
                <span>停留(ms)</span>
                <input
                  type="number"
                  min="0"
                  step="100"
                  :value="selectedPlacedSpawn.patrolWaitMs ?? 0"
                  @input="(e) => { const v = Math.max(0, Number((e.target as HTMLInputElement).value) || 0); selectedPlacedSpawn!.patrolWaitMs = v; }"
                />
                <button type="button" class="se-wchip" @click="selectedPlacedSpawn!.patrolWaitMs = 0">0</button>
                <button type="button" class="se-wchip" @click="selectedPlacedSpawn!.patrolWaitMs = 800">0.8s</button>
                <button type="button" class="se-wchip" @click="selectedPlacedSpawn!.patrolWaitMs = 1500">1.5s</button>
              </div>
              <div class="se-patrol-row">
                <button type="button" class="ins-btn accent-green" @click="startEditPatrol">画路径点</button>
                <button type="button" class="ins-btn danger" @click="clearPatrolPoints(selectedPlacedSpawn)">清空路径</button>
              </div>
            </div>

            <div class="se-actions">
              <button class="ins-btn" @click="duplicateSelectedSpawn">复制</button>
              <button class="ins-btn" @click="resetSpawnOverrides(selectedPlacedSpawn)">重置</button>
              <button class="ins-btn danger" @click="deleteSelectedSpawn">删除</button>
            </div>
          </template>
          <template v-else>
            <div class="ins-sub">玩家出生点，可点击删除。</div>
            <button class="ins-btn danger" @click="deleteSelectedSpawn">删除出生点</button>
          </template>
        </div>

        <div v-if="doc.mode === 'prefab' && doc.prefabMeta" class="ins-card">
          <h3>随机池规则</h3>
          <label class="chk">
            <input v-model="doc.prefabMeta.allowInRandomPool" type="checkbox" />
            允许加入荒野随机大地图
          </label>
          <div class="dim-row">
            <label>
              区域偏好
              <select v-model="doc.prefabMeta.zoneBias" class="meta-select">
                <option value="any">任意板块</option>
                <option value="east_boss">东侧 Boss 区</option>
                <option value="roadside">公路沿线</option>
              </select>
            </label>
            <label>权重 <input v-model.number="doc.prefabMeta.weight" type="number" min="1" max="10" /></label>
          </div>
          <div class="dim-row">
            <label>最少 <input v-model.number="doc.prefabMeta.minCount" type="number" min="0" max="4" /></label>
            <label>最多 <input v-model.number="doc.prefabMeta.maxCount" type="number" min="1" max="5" /></label>
          </div>
        </div>

        <div class="ins-card">
          <h3>画布尺寸</h3>
          <div class="dim-row">
            <label>列 <input v-model.number="editCols" type="number" min="8" max="120" /></label>
            <label>行 <input v-model.number="editRows" type="number" min="8" max="90" /></label>
          </div>
          <div class="ins-sub">实际像素：{{ worldW }} × {{ worldH }} px</div>
          <button class="ins-btn" @click="applyResize">应用尺寸</button>
        </div>

        <div class="ins-card">
          <h3>视图与校验</h3>
          <label class="chk"><input v-model="showGrid" type="checkbox" /> 显示网格线</label>
          <label class="chk"><input v-model="snapGrid" type="checkbox" /> 吸附半格对齐</label>
          <label class="chk"><input v-model="showHitboxes" type="checkbox" /> 显示碰撞箱</label>
          <label class="chk"><input v-model="showColliders" type="checkbox" /> 显示空气墙</label>
          <label class="chk"><input v-model="showDoorClear" type="checkbox" /> 显示门禁放区</label>
          <label class="chk"><input v-model="showBfsOverlay" type="checkbox" /> 显示 BFS 不可达</label>
          <button class="ins-btn accent-green" @click="runBfsCheck">一键 BFS 连通性校验</button>
          <div v-if="bfsReport.ran" class="bfs-status" :class="bfsReport.unreachableContainers + bfsReport.unreachableExtracts === 0 ? 'ok' : 'bad'">
            <template v-if="bfsReport.unreachableContainers + bfsReport.unreachableExtracts === 0">
              全部可达
            </template>
            <template v-else>
              物资不可达: {{ bfsReport.unreachableContainers }} · 撤离不可达: {{ bfsReport.unreachableExtracts }}
            </template>
          </div>
        </div>

        <div class="ins-card">
          <h3>对象统计</h3>
          <div class="stat-grid">
            <span>墙格: {{ wallCount }}</span>
            <span>门: {{ doc.doors.length }}</span>
            <span>道具: {{ doc.props.length }}</span>
            <span>空气墙: {{ doc.colliders?.length ?? 0 }}</span>
            <span>物资箱: {{ doc.containers.length }}</span>
            <span>刷怪点: {{ doc.spawns.length }}</span>
            <span>撤离点: {{ doc.extracts.length }}</span>
          </div>
          <button class="ins-btn danger" @click="clearCurrentLayer">清空当前图层</button>
        </div>
      </aside>

      <!-- Bottom-Docked AoE2-Style Catastrophe Trigger Workbench -->
      <CatastropheEditor
        v-if="showCatastropheEditor"
        :document="doc"
        :show-overlay="showCatastropheOverlay"
        :pick-request="catPickRequest"
        @before-change="pushHistory"
        @change="draw"
        @load-default="loadDefaultCatastrophe"
        @locate="locateCatastrophe"
        @overlay="showCatastropheOverlay = $event"
        @pick="catPickRequest = $event; draw()"
        @select-trigger="catSelectedTriggerId = $event; draw()"
        @close="showCatastropheEditor = false; catPickRequest = null"
      />
    </div>

    <!-- Global Faction Group Manager Modal -->
    <div v-if="showFactionModal" class="load-backdrop" @click.self="showFactionModal = false">
      <div class="load-card db-card">
        <div class="load-head">
          <h3>全局阵营分组管理（非同阵营即互殴）</h3>
          <div class="db-head-actions">
            <button class="tb-btn accent-green" @click="addFaction">+ 新增阵营</button>
            <button class="tb-btn" @click="resetDefaultFactions">恢复默认</button>
            <button class="tb-btn" @click="showFactionModal = false">关闭</button>
          </div>
        </div>
        <div class="saved-list">
          <div v-for="f in factions" :key="f.id" class="faction-row">
            <input v-model="f.colorHex" type="color" class="fac-color" @input="persistFactions" />
            <input v-model="f.shortLabel" maxlength="2" placeholder="简称" class="fac-short" @input="persistFactions" />
            <input v-model="f.name" placeholder="阵营名称" class="fac-name" @input="persistFactions" />
            <label class="fac-hostile">
              <input v-model="f.hostileToPlayer" type="checkbox" @change="persistFactions" />
              敌对玩家
            </label>
            <span class="fac-count">{{ factionMemberCount(f.id) }} 人</span>
            <button class="tb-btn danger-sm" :disabled="factions.length <= 1" @click="removeFaction(f.id)">删除</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Load Saved / Blueprint Database Modal -->
    <div v-if="showLoadModal" class="load-backdrop" @click.self="showLoadModal = false">
      <div class="load-card db-card">
        <div class="load-head">
          <div class="db-tabs">
            <button :class="{ active: dbTab === 'prefabs' }" @click="dbTab = 'prefabs'">
              据点蓝图数据库 ({{ prefabDb.length }})
            </button>
            <button :class="{ active: dbTab === 'maps' }" @click="dbTab = 'maps'">
              固定关卡 ({{ savedList.filter((m) => m.mode === 'map').length }})
            </button>
          </div>
          <div class="db-head-actions">
            <button v-if="dbTab === 'prefabs'" class="tb-btn accent-green" @click="createNewPrefab">
              + 新建蓝图
            </button>
            <button class="tb-btn" @click="showLoadModal = false">关闭</button>
          </div>
        </div>

        <template v-if="dbTab === 'prefabs'">
          <div class="saved-list">
            <div v-for="entry in prefabDb" :key="entry.doc.id" class="saved-row">
              <div>
                <div class="s-name">
                  {{ entry.doc.name }}
                  <span class="db-badge" :class="entry.source">
                    {{ entry.source === 'builtin' ? '内置' : '自定义' }}
                  </span>
                  <span class="db-badge" :class="entry.doc.prefabMeta?.allowInRandomPool !== false ? 'pool-on' : 'pool-off'">
                    {{ entry.doc.prefabMeta?.allowInRandomPool !== false ? '入池中' : '已停用' }}
                  </span>
                </div>
                <div class="s-meta">
                  {{ entry.doc.cols }}×{{ entry.doc.rows }} ·
                  物资:{{ entry.doc.containers.length }} · 刷怪:{{ entry.doc.spawns.length }} ·
                  偏好:{{
                    entry.doc.prefabMeta?.zoneBias === 'east_boss'
                      ? '东侧Boss'
                      : entry.doc.prefabMeta?.zoneBias === 'roadside'
                        ? '公路沿线'
                        : '任意板块'
                  }}
                </div>
              </div>
              <div class="s-actions">
                <button class="tb-btn accent-blue" @click="loadDoc(entry.doc)">编辑</button>
                <button class="tb-btn" @click="duplicatePrefab(entry.doc)">复制</button>
                <button
                  v-if="entry.source === 'custom'"
                  class="tb-btn danger-sm"
                  @click="removeSaved(entry.doc.id)"
                >
                  删除
                </button>
              </div>
            </div>
          </div>
        </template>

        <template v-else>
          <div v-if="savedList.filter((m) => m.mode === 'map').length === 0" class="empty-saved">
            暂无本地保存的固定关卡
          </div>
          <div v-else class="saved-list">
            <div v-for="m in savedList.filter((x) => x.mode === 'map')" :key="m.id" class="saved-row">
              <div>
                <div class="s-name">{{ m.name }}</div>
                <div class="s-meta">固定关卡 · {{ m.cols }}×{{ m.rows }}</div>
              </div>
              <div class="s-actions">
                <button class="tb-btn accent-blue" @click="loadDoc(m)">加载</button>
                <button class="tb-btn danger-sm" @click="removeSaved(m.id)">删除</button>
              </div>
            </div>
          </div>
        </template>
      </div>
    </div>

    <!-- Playtest Configuration Modal -->
    <div v-if="showPlaytestModal" class="load-backdrop" @click.self="showPlaytestModal = false">
      <div class="load-card pt-card">
        <div class="load-head">
          <h3>试玩出装与调试设置</h3>
          <button class="tb-btn" @click="showPlaytestModal = false">取消</button>
        </div>

        <label class="pt-god-toggle">
          <input v-model="ptGodMode" type="checkbox" />
          <div>
            <div class="pt-god-title">开启玩家无敌 (God Mode)</div>
            <div class="pt-god-sub">免疫所有伤害、流血、爆炸与护甲损耗，方便专注测试地图与 AI</div>
          </div>
        </label>

        <div class="pt-grid">
          <label>
            主武器
            <select v-model="ptWeapon">
              <option value="">战术匕首 (空手)</option>
              <option v-for="w in ptWeapons" :key="w.id" :value="w.id">{{ w.name }}</option>
            </select>
          </label>
          <label>
            头盔
            <select v-model="ptHead">
              <option value="">未装备</option>
              <option v-for="h in ptHelmets" :key="h.id" :value="h.id">{{ h.name }}</option>
            </select>
          </label>
          <label>
            防弹衣
            <select v-model="ptBody">
              <option value="">未装备</option>
              <option v-for="a in ptArmors" :key="a.id" :value="a.id">{{ a.name }}</option>
            </select>
          </label>
          <label>
            背包
            <select v-model="ptBackpack">
              <option value="">未装备</option>
              <option v-for="b in ptBackpacks" :key="b.id" :value="b.id">{{ b.name }}</option>
            </select>
          </label>
          <label>
            子弹穿甲等级
            <select v-model.number="ptAmmoLevel">
              <option :value="1">Lv1 常规弹</option>
              <option :value="2">Lv2 穿甲弹</option>
              <option :value="3">Lv3 穿甲弹</option>
              <option :value="4">Lv4 高穿弹</option>
              <option :value="5">Lv5 顶级穿甲弹</option>
            </select>
          </label>
          <label>
            随身备弹数
            <input v-model.number="ptReserveAmmo" type="number" min="0" max="999" />
          </label>
        </div>

        <button class="tb-btn accent-green pt-launch-btn" @click="confirmPlaytest">
          ▶ 保存并开始试玩
        </button>
      </div>
    </div>

    <!-- Tiled .tmj 底图选择弹窗 -->
    <div v-if="showTiledBackdropModal" class="modal-backdrop" @click.self="showTiledBackdropModal = false">
      <div class="modal-card" style="width: 480px; max-width: 92vw;">
        <div class="modal-head">
          <h3>选择 Tiled 底图 (.tmj)</h3>
          <button class="tb-btn" @click="showTiledBackdropModal = false">关闭</button>
        </div>
        <p style="font-size: 12px; color: #9aa7b4; margin: 4px 0 12px; line-height: 1.5;">
          载入后，Tiled 负责渲染地形、建筑、围栏和前景遮挡，并自动把 <code>collision</code> 层提取为空气墙；你可以在底图上继续摆出生点、刷怪、物资、撤离点和触发器。
        </p>
        <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px;">
          <button
            v-for="preset in PRESET_TILED_BACKDROPS"
            :key="preset.url"
            class="tb-btn"
            :class="{ 'accent-blue': doc.tiledBackdrop === preset.url }"
            style="text-align: left; justify-content: flex-start;"
            :disabled="tiledBackdropLoading"
            @click="applyTiledBackdropFromUrl(preset.url)"
          >
            {{ preset.label }}
          </button>
        </div>
        <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 12px;">
          <input
            v-model="tiledBackdropUrlInput"
            type="text"
            placeholder="/assets/map/tiled/your_map.tmj"
            style="flex: 1; padding: 6px 8px; background: #10161d; color: #e6edf3; border: 1px solid #2d3a48; border-radius: 4px; font-size: 12px;"
          />
          <button
            class="tb-btn accent-green"
            :disabled="tiledBackdropLoading"
            @click="applyTiledBackdropFromUrl(tiledBackdropUrlInput)"
          >
            {{ tiledBackdropLoading ? '加载中...' : '载入路径' }}
          </button>
        </div>
        <div style="display: flex; gap: 8px; justify-content: space-between; align-items: center;">
          <button class="tb-btn" @click="showTiledBackdropModal = false; triggerImport();">
            从本地选择 .tmj 文件
          </button>
          <button v-if="doc.tiledBackdrop" class="tb-btn" style="color: #f87171;" @click="clearTiledBackdrop">
            清除当前底图
          </button>
        </div>
      </div>
    </div>

    <!-- Tiled 传送门跨图连线弹窗 -->
    <div v-if="showPortalLinksModal" class="modal-backdrop" @click.self="showPortalLinksModal = false">
      <div class="modal-card" style="width: 580px; max-width: 94vw; max-height: 82vh; overflow-y: auto;">
        <div class="modal-head">
          <h3>传送门连线（Tiled portals 对象层）</h3>
          <button class="tb-btn" @click="showPortalLinksModal = false">关闭</button>
        </div>
        <p style="font-size: 12px; color: #9aa7b4; margin: 4px 0 12px; line-height: 1.5;">
          在 Tiled 里新建名为 <code>portals</code> 的对象层，在门口/路口画矩形并起个短名（如 <code>east_exit</code>）。在这里用下拉框把门连到任意另一张 <code>.tmj</code> 地图，<b>不会改动原 .tmj 文件</b>。
        </p>

        <div v-if="activeTiledPortals.length === 0" style="padding: 18px; text-align: center; color: #94a3b8; font-size: 13px; background: #0f141a; border: 1px dashed #2d3a48; border-radius: 6px;">
          当前底图未检测到 <code>portals</code> 对象层。<br />
          请先在 Tiled 中新增对象层 <code>portals</code> 并拉一个门框矩形，保存后重新载入底图。
        </div>

        <div v-else style="display: flex; flex-direction: column; gap: 10px;">
          <div
            v-for="pt in activeTiledPortals"
            :key="pt.id"
            style="padding: 10px 12px; background: #0f141a; border: 1px solid #2d3a48; border-radius: 6px; display: flex; flex-direction: column; gap: 8px;"
          >
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <strong style="color: #7dd3fc; font-size: 13px;">{{ pt.name }}</strong>
              <span style="font-size: 11px; color: #64748b;">({{ pt.x }}, {{ pt.y }}) {{ pt.w }}×{{ pt.h }}</span>
            </div>
            <div style="display: grid; grid-template-columns: 1.4fr 1fr 0.9fr; gap: 8px;">
              <label style="font-size: 11px; color: #9aa7b4; display: flex; flex-direction: column; gap: 4px;">
                目标地图
                <select
                  :value="getPortalLink(pt.name)?.targetMapUrl ?? pt.targetMap ?? ''"
                  style="padding: 5px; background: #161d26; color: #e6edf3; border: 1px solid #354456; border-radius: 4px; font-size: 12px;"
                  @change="(e) => updatePortalLink(pt.name, { targetMapUrl: (e.target as HTMLSelectElement).value, targetPortalName: '' })"
                >
                  <option value="">（未连接）</option>
                  <option v-for="m in STANDALONE_TILED_MAPS" :key="m.id" :value="m.url">
                    {{ m.label }}（{{ m.cols }}×{{ m.rows }}）
                  </option>
                </select>
              </label>
              <label style="font-size: 11px; color: #9aa7b4; display: flex; flex-direction: column; gap: 4px;">
                目标入口门名
                <select
                  :value="getPortalLink(pt.name)?.targetPortalName ?? pt.targetSpawn ?? ''"
                  :disabled="!(getPortalLink(pt.name)?.targetMapUrl ?? pt.targetMap)"
                  style="padding: 5px; background: #161d26; color: #e6edf3; border: 1px solid #354456; border-radius: 4px; font-size: 12px;"
                  @change="(e) => updatePortalLink(pt.name, { targetMapUrl: getPortalLink(pt.name)?.targetMapUrl ?? pt.targetMap ?? '', targetPortalName: (e.target as HTMLSelectElement).value })"
                >
                  <option value="">（默认出生点）</option>
                  <option
                    v-for="tp in targetPortalOptionsMap[getPortalLink(pt.name)?.targetMapUrl ?? pt.targetMap ?? ''] ?? []"
                    :key="tp.id"
                    :value="tp.name"
                  >
                    {{ tp.name }}
                  </option>
                </select>
              </label>
              <label style="font-size: 11px; color: #9aa7b4; display: flex; flex-direction: column; gap: 4px;">
                触发方式
                <select
                  :value="getPortalLink(pt.name)?.trigger ?? pt.trigger ?? 'interact'"
                  style="padding: 5px; background: #161d26; color: #e6edf3; border: 1px solid #354456; border-radius: 4px; font-size: 12px;"
                  @change="(e) => updatePortalLink(pt.name, { targetMapUrl: getPortalLink(pt.name)?.targetMapUrl ?? pt.targetMap ?? '', trigger: (e.target as HTMLSelectElement).value as 'touch' | 'interact' })"
                >
                  <option value="interact">按 E 进门</option>
                  <option value="touch">踩到自动切</option>
                </select>
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.editor-root {
  width: 100vw;
  height: 100vh;
  background: #0d1117;
  color: #e4e8ec;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-family: 'Segoe UI', system-ui, sans-serif;
}
.ed-toolbar {
  height: 48px;
  background: #141a22;
  border-bottom: 1px solid #28323e;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 12px;
  gap: 10px;
}
.tb-left, .tb-right { display: flex; align-items: center; gap: 6px; }
.mode-switch {
  display: flex;
  background: #0d1218;
  border: 1px solid #2a3441;
  border-radius: 5px;
  overflow: hidden;
}
.mode-switch button {
  border: none;
  background: transparent;
  color: #9ba7b4;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.mode-switch button.active { background: #2563eb; color: #fff; }
.name-input {
  width: 150px;
  background: #0d1218;
  border: 1px solid #2f3a48;
  border-radius: 5px;
  padding: 5px 8px;
  color: #e4e8ec;
  font-size: 12px;
}
.tb-btn {
  background: #222b36;
  color: #dce2e8;
  border: 1px solid #33404f;
  border-radius: 5px;
  padding: 5px 9px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.tb-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.tb-btn:hover:not(:disabled) { background: #2d3847; }
.tb-btn.ghost { background: transparent; border-color: #2f3a48; }
.tb-btn.accent-blue { background: #1d4ed8; border-color: #2563eb; color: #fff; }
.tb-btn.accent-green { background: #16a34a; border-color: #22c55e; color: #fff; }
.tb-btn.danger-sm { background: #7f1d1d; border-color: #991b1b; color: #fecaca; }
.ed-body {
  flex: 1;
  display: grid;
  grid-template-columns: 264px 1fr 240px;
  min-height: 0;
}
.ed-body.catastrophe-active {
  grid-template-columns: 264px minmax(180px, 1fr) 264px;
  grid-template-rows: minmax(0, 1fr) auto;
}
.catastrophe-toggle { color: #ffd5a3; border-color: #915f31; }
.catastrophe-toggle.selected { background: #6b3c19; }
.ed-toolbar { flex-wrap: wrap; height: auto; min-height: 48px; padding-top: 5px; padding-bottom: 5px; }
.tb-right { flex-wrap: wrap; }
.ed-palette {
  background: #12171e;
  border-right: 1px solid #26303c;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.tool-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
  padding: 8px;
  border-bottom: 1px solid #222b35;
}
.tool-tabs button {
  background: #192029;
  color: #9aa7b5;
  border: 1px solid #2a3441;
  border-radius: 4px;
  padding: 5px 2px;
  font-size: 11px;
  cursor: pointer;
}
.tool-tabs button.active {
  background: #2ecc71;
  color: #07130c;
  border-color: #2ecc71;
  font-weight: 700;
}
.submode-bar {
  padding: 6px 8px;
  border-bottom: 1px solid #222b35;
  background: #10151c;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.submode-row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.sub-lbl { font-size: 10px; color: #7d8998; margin-right: 2px; }
.submode-row button {
  flex: 1;
  background: #1a212b;
  color: #aeb8c4;
  border: 1px solid #2c3644;
  border-radius: 4px;
  padding: 4px 4px;
  font-size: 11px;
  cursor: pointer;
}
.submode-row button.active {
  background: #2563eb;
  border-color: #3b82f6;
  color: #fff;
  font-weight: 700;
}
.chk-mini { display: flex; align-items: center; gap: 5px; font-size: 11px; color: #c8d2de; cursor: pointer; }
.mat-chip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}
.mat-dot {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  flex-shrink: 0;
}
.sub-hint { font-size: 10px; color: #7e8b99; }
.palette-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  scrollbar-width: thin;
  scrollbar-color: #334155 #12171e;
}
.palette-scroll::-webkit-scrollbar { width: 6px; }
.palette-scroll::-webkit-scrollbar-track { background: #12171e; }
.palette-scroll::-webkit-scrollbar-thumb { background: #334155; border-radius: 3px; }
.palette-scroll::-webkit-scrollbar-thumb:hover { background: #475569; }
.prop-cat-pills {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}
.prop-pill {
  background: #171e27;
  border: 1px solid #2a3442;
  border-radius: 4px;
  color: #a3b1c2;
  font-size: 10px;
  padding: 4px 3px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.12s, background 0.12s, color 0.12s;
}
.prop-pill:hover { border-color: #475569; color: #e2e8f0; }
.prop-pill.active {
  background: #1d4ed8;
  border-color: #3b82f6;
  color: #fff;
  font-weight: 700;
}
.pill-count {
  font-size: 9px;
  opacity: 0.72;
}
.pal-item.has-badge {
  position: relative;
  padding-top: 18px;
}
.variant-strip {
  margin-top: 2px;
  padding: 5px 6px;
  background: #141c26;
  border: 1px solid #26384d;
  border-radius: 5px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.variant-strip-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10px;
  color: #cfe3f7;
  font-weight: 600;
}
.variant-hint {
  font-size: 9px;
  color: #38bdf8;
  font-weight: 400;
}
.variant-btns {
  display: flex;
  gap: 4px;
}
.variant-btn {
  flex: 1;
  padding: 3px 4px;
  font-size: 10px;
  border-radius: 4px;
  border: 1px solid #2c3f54;
  background: #10161e;
  color: #9fb4c9;
  cursor: pointer;
}
.variant-btn.active {
  background: #0284c7;
  border-color: #38bdf8;
  color: #ffffff;
  font-weight: 700;
}
.variant-badge {
  position: absolute;
  top: 3px;
  left: 3px;
  font-size: 8px;
  font-weight: 700;
  padding: 1px 4px;
  border-radius: 3px;
  line-height: 1.2;
  background: rgba(14, 165, 233, 0.22);
  color: #7dd3fc;
  border: 1px solid rgba(56, 189, 248, 0.35);
}
.prop-badge {
  position: absolute;
  top: 3px;
  right: 3px;
  font-size: 8px;
  font-weight: 700;
  padding: 1px 4px;
  border-radius: 3px;
  line-height: 1.2;
}
.prop-badge.cover { background: rgba(56, 189, 248, 0.18); color: #7dd3fc; }
.prop-badge.low { background: rgba(245, 158, 11, 0.2); color: #fcd34d; }
.prop-badge.decor { background: rgba(148, 163, 184, 0.18); color: #cbd5e1; }
.prop-badge.danger { background: rgba(239, 68, 68, 0.24); color: #fca5a5; }
.pal-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.pal-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.pal-item {
  background: #171d25;
  border: 1px solid #2a3441;
  border-radius: 5px;
  padding: 6px 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  color: #c8d2de;
  font-size: 10px;
  cursor: pointer;
}
.pal-item.selected { border-color: #2ecc71; background: #142a1f; color: #5ef29d; }
.pal-img { width: 40px; height: 40px; object-fit: contain; }
.door-thumb {
  width: 68px;
  height: 22px;
  display: flex;
  align-items: stretch;
  justify-content: center;
  gap: 2px;
  margin: 9px 0;
}
.door-thumb.w-1 .leaf {
  width: 34px;
}
.door-thumb.w-2 .leaf {
  flex: 1;
}
.door-thumb.wood .leaf {
  background: linear-gradient(180deg, #a67145 0%, #7c502d 45%, #5b371d 100%);
  border: 2px solid #3f2614;
  box-shadow: inset 0 0 0 1px rgba(216, 168, 62, 0.35);
}
.door-thumb.iron .leaf {
  background: linear-gradient(180deg, #7c8d9e 0%, #52606e 50%, #36414d 100%);
  border: 2px solid #262f38;
  box-shadow: inset 0 -3px 0 #d99b26;
}
.pal-list { display: flex; flex-direction: column; gap: 5px; }
.pal-row {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #171d25;
  border: 1px solid #2a3441;
  border-radius: 5px;
  padding: 8px;
  color: #dce2e8;
  font-size: 12px;
  cursor: pointer;
}
.pal-row.selected { border-color: #2ecc71; background: #142a1f; color: #5ef29d; }
.swatch { width: 16px; height: 16px; border-radius: 3px; flex-shrink: 0; }
.swatch.round { border-radius: 50%; }
.pal-hint { font-size: 11px; color: #8c98a6; line-height: 1.55; padding: 4px; }
.ed-canvas-wrap { position: relative; overflow: hidden; background: #0a0d11; cursor: crosshair; }
.ed-canvas-wrap.pan-ready { cursor: grab; }
.ed-canvas-wrap.panning { cursor: grabbing; }
.ed-canvas-wrap canvas { display: block; width: 100%; height: 100%; }
.size-badge {
  position: absolute;
  background: rgba(10, 14, 20, 0.92);
  border: 1px solid #38bdf8;
  color: #7dd3fc;
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 700;
  pointer-events: none;
}
.canvas-hud {
  position: absolute;
  left: 10px;
  bottom: 10px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 12px;
  background: rgba(12, 16, 22, 0.84);
  border: 1px solid #28323f;
  border-radius: 5px;
  padding: 4px 10px;
  font-size: 11px;
  color: #9ba7b5;
  pointer-events: none;
}
.toast {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(16, 24, 32, 0.94);
  border: 1px solid #2ecc71;
  color: #5ef29d;
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  pointer-events: none;
}
.hud-highlight {
  color: #7dd3fc;
  font-weight: 600;
}
.ed-inspector {
  background: #12171e;
  border-left: 1px solid #26303c;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: #334155 #12171e;
}
.ed-inspector::-webkit-scrollbar { width: 6px; }
.ed-inspector::-webkit-scrollbar-track { background: #12171e; }
.ed-inspector::-webkit-scrollbar-thumb { background: #334155; border-radius: 3px; }
.ed-inspector::-webkit-scrollbar-thumb:hover { background: #475569; }
.ins-card {
  background: #171d25;
  border: 1px solid #293340;
  border-radius: 6px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.ins-card h3 { margin: 0; font-size: 12px; color: #c8d2de; }
.dim-row { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.dim-row label { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: #8c98a6; }
.dim-row input {
  background: #0e1319;
  border: 1px solid #2e3845;
  border-radius: 4px;
  padding: 4px 6px;
  color: #e4e8ec;
  font-size: 12px;
}
.ins-sub { font-size: 10px; color: #7e8b99; }
.chk { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #c8d2de; cursor: pointer; }
.ins-btn {
  background: #24303e;
  color: #e4e8ec;
  border: 1px solid #364556;
  border-radius: 5px;
  padding: 6px 8px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.ins-btn.accent-green { background: #15803d; border-color: #22c55e; color: #fff; }
.ins-btn.danger { background: #5c1a1a; border-color: #7f1d1d; color: #fecaca; }
.bfs-status { font-size: 11px; font-weight: 700; padding: 5px 8px; border-radius: 4px; text-align: center; }
.bfs-status.ok { background: #102a1b; color: #5ef29d; }
.bfs-status.bad { background: #2e1517; color: #fca5a5; }
.stat-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; font-size: 11px; color: #9aa7b5; }
.load-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(6, 8, 12, 0.78);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 60;
}
.load-card {
  width: min(460px, 92vw);
  background: #151b23;
  border: 1px solid #344150;
  border-radius: 8px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.load-head { display: flex; justify-content: space-between; align-items: center; }
.load-head h3 { margin: 0; font-size: 14px; }
.empty-saved { font-size: 12px; color: #7e8b99; text-align: center; padding: 18px 0; }
.saved-list { display: flex; flex-direction: column; gap: 6px; max-height: 320px; overflow-y: auto; }
.saved-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #10151c;
  border: 1px solid #293340;
  border-radius: 5px;
  padding: 8px 10px;
}
.s-name { font-size: 13px; font-weight: 700; }
.s-meta { font-size: 11px; color: #8c98a6; }
.s-actions { display: flex; gap: 6px; }
.spawn-thumb {
  width: 30px;
  height: 30px;
  border-radius: 4px;
  border: 1px solid #3c4b5c;
  background-color: #0e1318;
  background-position: 0 0;
  background-repeat: no-repeat;
  flex-shrink: 0;
}
.spawn-editor-card {
  border-color: rgba(94, 242, 157, 0.45);
}
.se-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.se-head h3 {
  margin: 0;
  color: #5ef29d;
}
.se-x {
  background: transparent;
  border: none;
  color: #9aa7b4;
  cursor: pointer;
  font-size: 13px;
}
.se-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.se-grid label {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 10px;
  color: #9fb0c0;
}
.se-grid input,
.se-grid select {
  width: 100%;
  box-sizing: border-box;
  background: #0d1217;
  border: 1px solid #2d3a48;
  border-radius: 4px;
  padding: 4px 5px;
  color: #f3f7fb;
  font-size: 11px;
}
.se-affix-block {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.se-faction-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.se-faction-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.se-faction-chips .se-pbtn {
  min-width: 34px;
}
.faction-row {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #10151c;
  border: 1px solid #293340;
  border-radius: 5px;
  padding: 7px 10px;
}
.fac-color {
  width: 28px;
  height: 26px;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0;
}
.fac-short {
  width: 44px;
  background: #0d1217;
  border: 1px solid #2d3a48;
  border-radius: 4px;
  padding: 4px 6px;
  color: #f3f7fb;
  font-size: 12px;
  text-align: center;
}
.fac-name {
  flex: 1;
  background: #0d1217;
  border: 1px solid #2d3a48;
  border-radius: 4px;
  padding: 4px 8px;
  color: #f3f7fb;
  font-size: 12px;
}
.fac-hostile {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: #cbd5e1;
  white-space: nowrap;
  cursor: pointer;
}
.fac-count {
  font-size: 11px;
  color: #8c98a6;
  min-width: 40px;
  text-align: right;
}
.se-patrol-block {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 6px;
  border-top: 1px solid #26323e;
}
.se-patrol-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
}
.se-pbtn {
  padding: 4px 6px;
  font-size: 11px;
  border-radius: 4px;
  border: 1px solid #2d3a48;
  background: #10151c;
  color: #9aa7b4;
  cursor: pointer;
}
.se-pbtn.active {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.16);
  color: #7dd3fc;
  font-weight: 700;
}
.se-wait-row {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  color: #9fb0c0;
}
.se-wait-row input {
  width: 56px;
  background: #0d1217;
  border: 1px solid #2d3a48;
  border-radius: 4px;
  padding: 3px 4px;
  color: #f3f7fb;
  font-size: 11px;
}
.se-wchip {
  padding: 2px 5px;
  font-size: 10px;
  border-radius: 3px;
  border: 1px solid #2c3846;
  background: #10151c;
  color: #cbd5e1;
  cursor: pointer;
}
.se-sub {
  font-size: 10px;
  color: #9fb0c0;
}
.se-affix-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.se-af-chip {
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 700;
  border-radius: 4px;
  border: 1px solid #2c3846;
  background: #10151c;
  cursor: pointer;
}
.se-actions {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 5px;
}
.meta-select {
  width: 100%;
  background: #0d1217;
  border: 1px solid #2d3a48;
  border-radius: 4px;
  padding: 4px 5px;
  color: #e4e8ec;
  font-size: 11px;
}
.db-card {
  width: min(700px, 94vw) !important;
  max-height: 82vh;
}
.db-tabs {
  display: flex;
  gap: 6px;
}
.db-tabs button {
  background: #10151c;
  border: 1px solid #2a3441;
  color: #96a4b3;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 700;
  border-radius: 4px;
  cursor: pointer;
}
.db-tabs button.active {
  background: rgba(255, 122, 0, 0.16);
  border-color: #ff7a00;
  color: #ff9529;
}
.db-head-actions {
  display: flex;
  gap: 6px;
}
.db-badge {
  display: inline-block;
  margin-left: 6px;
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 3px;
  font-weight: 700;
}
.db-badge.builtin { background: #1d2836; color: #7cc4fa; }
.db-badge.modified { background: rgba(255, 122, 0, 0.2); color: #ff9529; }
.db-badge.custom { background: rgba(57, 229, 182, 0.18); color: #39e5b6; }
.db-badge.pool-on { background: rgba(46, 204, 113, 0.16); color: #5ef29d; }
.db-badge.pool-off { background: rgba(255, 59, 48, 0.16); color: #ff7875; }
.pt-card {
  width: min(500px, 94vw) !important;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.pt-god-toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: rgba(255, 122, 0, 0.12);
  border: 1px solid rgba(255, 122, 0, 0.45);
  border-radius: 6px;
  cursor: pointer;
}
.pt-god-toggle input {
  width: 18px;
  height: 18px;
  accent-color: #ff7a00;
}
.pt-god-title {
  font-size: 13px;
  font-weight: 800;
  color: #ff9529;
}
.pt-god-sub {
  font-size: 11px;
  color: #9fb0c0;
}
.pt-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.pt-grid label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  color: #9fb0c0;
}
.pt-grid select,
.pt-grid input {
  background: #0d1217;
  border: 1px solid #2d3a48;
  border-radius: 4px;
  padding: 6px 8px;
  color: #e8eef5;
  font-size: 12px;
}
.pt-launch-btn {
  width: 100%;
  padding: 10px !important;
  font-size: 13px !important;
  font-weight: 800;
}
.me-toggle-pill {
  border-color: rgba(56, 189, 248, 0.45);
  color: #7dd3fc;
}
.me-toggle-pill.active {
  background: rgba(14, 165, 233, 0.25);
  border-color: #38bdf8;
  color: #e0f2fe;
}
.submode-row button {
  white-space: nowrap;
}
.hud-zoom-ctrl {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  pointer-events: auto;
}
.hz-btn {
  padding: 1px 6px;
  font-size: 11px;
  border-radius: 3px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(30, 41, 59, 0.85);
  color: #e2e8f0;
  cursor: pointer;
  white-space: nowrap;
}
.hz-btn:hover {
  background: rgba(56, 189, 248, 0.25);
  border-color: #38bdf8;
}
.hz-val {
  min-width: 36px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.me-expand-pill {
  border-color: rgba(148, 163, 184, 0.4);
  color: #93c5fd;
}
.me-browser-body .pal-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.me-browser-body .pal-item {
  min-width: 0;
  overflow: hidden;
  padding: 6px 4px;
}
.me-browser-body .pal-name {
  display: block;
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  text-align: center;
}
.me-stamp-pill {
  border-color: rgba(168, 85, 247, 0.55);
  color: #d8b4fe;
}
.me-stamp-pill.active {
  background: #7e22ce;
  border-color: #c084fc;
  color: #fff;
}
.stamp-back-btn {
  width: 100%;
  padding: 6px 10px;
  font-size: 12px;
  text-align: left;
  border-radius: 6px;
  border: 1px solid rgba(56, 189, 248, 0.45);
  background: rgba(14, 165, 233, 0.14);
  color: #bae6fd;
  cursor: pointer;
}
.stamp-back-btn:hover {
  background: rgba(14, 165, 233, 0.28);
}
.stamp-split-btn {
  padding: 1px 6px;
  font-size: 10px;
  font-weight: 600;
  border-radius: 3px;
  border: 1px solid rgba(56, 189, 248, 0.55);
  background: rgba(2, 132, 199, 0.28);
  color: #e0f2fe;
  cursor: pointer;
  white-space: nowrap;
}
.stamp-split-btn:hover {
  background: #0284c7;
  color: #fff;
}
.stamp-capture-btn {
  width: 100%;
  padding: 7px 10px;
  font-size: 12px;
  font-weight: 600;
  border-radius: 6px;
  border: 1px dashed rgba(192, 132, 252, 0.7);
  background: rgba(126, 34, 206, 0.16);
  color: #e9d5ff;
  cursor: pointer;
}
.stamp-capture-btn.active {
  background: #7e22ce;
  border-style: solid;
  color: #fff;
}
.stamp-custom-tag {
  margin-left: 5px;
  padding: 0 4px;
  font-style: normal;
  font-size: 10px;
  border-radius: 3px;
  background: rgba(56, 189, 248, 0.22);
  color: #7dd3fc;
}
.stamp-head-right {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.stamp-del-btn {
  padding: 0 4px;
  font-size: 11px;
  border: none;
  border-radius: 3px;
  background: rgba(239, 68, 68, 0.2);
  color: #fca5a5;
  cursor: pointer;
}
.stamp-del-btn:hover {
  background: #ef4444;
  color: #fff;
}
.stamp-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.stamp-card {
  width: 100%;
  text-align: left;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(15, 23, 42, 0.85);
  color: #e2e8f0;
  cursor: pointer;
}
.stamp-card:hover {
  border-color: #a855f7;
  background: rgba(88, 28, 135, 0.28);
}
.stamp-card.selected {
  border-color: #c084fc;
  background: rgba(126, 34, 206, 0.35);
}
.stamp-card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 3px;
}
.stamp-name {
  font-size: 12px;
  font-weight: 700;
  color: #f3e8ff;
}
.stamp-size {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 3px;
  background: rgba(168, 85, 247, 0.25);
  color: #d8b4fe;
}
.stamp-desc {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.35;
}
.me-anim-pill {
  border-color: rgba(245, 158, 11, 0.5);
  color: #fcd34d;
}
.me-anim-pill.active {
  background: #d97706;
  border-color: #fbbf24;
  color: #fff;
}
.me-anim-thumb {
  width: 44px;
  height: 44px;
  background-repeat: no-repeat;
  background-position: 0 50%;
  image-rendering: pixelated;
  margin: 0 auto 2px;
}
.me-browser-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.me-theme-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.me-theme-pill {
  padding: 2px 6px;
  font-size: 11px;
  border-radius: 4px;
  background: rgba(30, 41, 59, 0.8);
  border: 1px solid rgba(148, 163, 184, 0.22);
  color: #cbd5e1;
  cursor: pointer;
}
.me-theme-pill.active {
  background: #0284c7;
  border-color: #38bdf8;
  color: #fff;
}
.me-search-input {
  width: 100%;
  box-sizing: border-box;
  padding: 4px 8px;
  font-size: 12px;
  border-radius: 4px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.9);
  color: #e2e8f0;
}
.me-mode-row {
  margin-top: 0;
}
.me-browser-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.me-load-more {
  width: 100%;
  padding: 6px 8px;
  font-size: 12px;
  border-radius: 4px;
  border: 1px solid rgba(56, 189, 248, 0.4);
  background: rgba(14, 165, 233, 0.14);
  color: #7dd3fc;
  cursor: pointer;
}
.me-load-more:hover {
  background: rgba(14, 165, 233, 0.26);
}
</style>
