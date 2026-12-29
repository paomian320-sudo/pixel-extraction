import { MODERN_EXTERIORS_CURATED_PROPS, MODERN_EXTERIORS_GROUND_TILES } from './modernExteriors';
import { pushConfigToCloud } from '@/core/cloudDataSync';
import type { ContainerKind, EquipmentLoadout } from './types';
import type { DoorSide } from '@/game/map/mapGenerator';
import type { EnemyAffixId } from './enemyAffixes';
import type { GearTier } from './armor';
import type { CatastropheDefinition } from './catastrophe';

export interface PlaytestOptions {
  godMode: boolean;
  loadout: EquipmentLoadout;
  ammoLevel: number;
  ammoName: string;
  reserveAmmo: number;
}

export type MapDocMode = 'prefab' | 'map';
export type EditorToolLayer = 'ground' | 'walls' | 'doors' | 'props' | 'colliders' | 'containers' | 'spawns' | 'extracts' | 'erase';
export type SpawnKind =
  | 'player_spawn'
  | 'scavenger'
  | 'mercenary'
  | 'militia_pipe'
  | 'militia_bat'
  | 'heavy_gunner'
  | 'sniper'
  | 'shield'
  | 'raider_chief'
  | 'zombie'
  | 'pyro'
  | 'web_spider'
  | 'jump_spider'
  | 'dazhuang'
  | 'wasteland_hound'
  | 'acid_sac_beast'
  | 'carrion_crawler'
  | 'burrow_nest'
  | 'burrow_black_bug'
  | 'burrow_red_bug'
  | 'boss'
  | 'smuggler';

export type EnemyFaction = string;

export interface FactionDef {
  id: string;
  name: string;
  shortLabel: string;
  colorHex: string;
  hostileToPlayer: boolean;
}

export const DEFAULT_FACTIONS: FactionDef[] = [
  { id: 'raider', name: '匪帮 (默认敌对)', shortLabel: '匪', colorHex: '#f59e0b', hostileToPlayer: true },
  { id: 'mutant', name: '变异虫群', shortLabel: '异', colorHex: '#84cc16', hostileToPlayer: true },
  { id: 'merc', name: '雇佣势力', shortLabel: '佣', colorHex: '#60a5fa', hostileToPlayer: true },
  { id: 'ally', name: '友军 (助战玩家)', shortLabel: '友', colorHex: '#2ecc71', hostileToPlayer: false },
];

const FACTIONS_STORAGE_KEY = 'zero_sector_global_factions_v1';

export function loadGlobalFactions(): FactionDef[] {
  try {
    const raw = localStorage.getItem(FACTIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
          .filter((f): f is FactionDef => Boolean(f && typeof f.id === 'string' && typeof f.name === 'string'))
          .map((f) => ({
            id: f.id,
            name: f.name,
            shortLabel: (f.shortLabel || f.name.slice(0, 1) || '阵').slice(0, 2),
            colorHex: f.colorHex || '#f59e0b',
            hostileToPlayer: f.hostileToPlayer !== false,
          }));
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_FACTIONS.map((f) => ({ ...f }));
}

export function saveGlobalFactions(list: FactionDef[]): void {
  try {
    localStorage.setItem(FACTIONS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
  void pushConfigToCloud('factions', list);
}

export function resolveFactionDef(id: string | undefined, list?: FactionDef[]): FactionDef {
  const src = list && list.length > 0 ? list : DEFAULT_FACTIONS;
  if (id) {
    const found = src.find((f) => f.id === id);
    if (found) return found;
    const defFound = DEFAULT_FACTIONS.find((f) => f.id === id);
    if (defFound) return defFound;
  }
  return src[0] ?? DEFAULT_FACTIONS[0];
}

export const ENEMY_FACTION_DEFS: Record<string, { label: string; shortLabel: string; colorHex: string }> = {
  raider: { label: '匪帮 (默认敌对)', shortLabel: '匪', colorHex: '#f59e0b' },
  mutant: { label: '变异虫群', shortLabel: '异', colorHex: '#84cc16' },
  merc: { label: '雇佣势力', shortLabel: '佣', colorHex: '#60a5fa' },
  ally: { label: '友军 (助战玩家)', shortLabel: '友', colorHex: '#2ecc71' },
};

export function getDefaultFactionForSpawn(kind: SpawnKind): EnemyFaction {
  if (
    kind === 'wasteland_hound' ||
    kind === 'acid_sac_beast' ||
    kind === 'carrion_crawler' ||
    kind === 'burrow_nest' ||
    kind === 'burrow_black_bug' ||
    kind === 'burrow_red_bug'
  ) {
    return 'mutant';
  }
  return 'raider';
}

export interface PlacedWall {
  id: string;
  key: 'wall_brick_h' | 'wall_brick_v' | 'wall_pillar';
  x: number;
  y: number;
}

export type DoorKind = 'wood' | 'iron';
export type DoorWidth = 1 | 2;

export interface PlacedDoor {
  id: string;
  x: number;
  y: number;
  side: DoorSide;
  doorKind?: DoorKind;
  doorWidth?: DoorWidth;
}

export interface PaletteDoorDef {
  id: string;
  kind: DoorKind;
  width: DoorWidth;
  label: string;
}

export const MAP_DOOR_PALETTE: { id: string; kind: 'wood' | 'iron'; width: DoorWidth; label: string }[] = [];

export interface PlacedProp {
  id: string;
  key: string;
  x: number;
  y: number;
  hitboxW: number;
  hitboxH: number;
  isLowCover?: boolean;
  isGround?: boolean;
  /** 禁用该物件原有的占位碰撞体积（仍保留原 hitboxW/H 以便恢复） */
  ignoreCollision?: boolean;
}

export interface PlacedCollider {
  id: string;
  /** 矩形左上角 X (px) */
  x: number;
  /** 矩形左上角 Y (px) */
  y: number;
  w: number;
  h: number;
  /** true = 实心空气墙(挡人+挡子弹+参与寻路)；false = 仅挡人(子弹穿透) */
  blockBullets: boolean;
}

export interface PlacedContainer {
  id: string;
  kind: ContainerKind;
  name: string;
  x: number;
  y: number;
  /** 可选方向贴图 key（如 container_parcel_box_front / _side），不填则使用默认 container_${kind} */
  textureKey?: string;
  /** 可选刷新概率 (0~100)，默认 100 */
  spawnChance?: number;
}

export interface PlacedSpawn {
  id: string;
  kind: SpawnKind;
  x: number;
  y: number;
  /** 可选刷新概率 (0~100)，默认 100 */
  spawnChance?: number;
  /** 可选自定义等级（1~6），不填则按全局配置区间随机 */
  level?: GearTier;
  /** 可选自定义最大生命值覆盖 */
  hpOverride?: number;
  /** 可选自定义护甲耐久覆盖 */
  armorDurabilityOverride?: number;
  /** 可选自定义伤害覆盖 */
  damageOverride?: number;
  /** 可选自定义穿甲等级覆盖（1~6） */
  penLevelOverride?: GearTier;
  /** 可选自定义巡逻路径点（不含出生点本身） */
  patrolPoints?: { x: number; y: number }[];
  /** 巡逻模式：loop 闭环循环 | pingpong 往返折返 */
  patrolMode?: 'loop' | 'pingpong';
  /** 每个路点停留时间（毫秒，0 = 不停留连续走） */
  patrolWaitMs?: number;
  /** 可选自定义阵营（留空按兵种默认：变异体为 mutant，其余为 raider） */
  faction?: EnemyFaction;
  /** 可选自定义追击移速覆盖（px/s） */
  chaseSpeedOverride?: number;
  /** 可选自定义体型缩放倍率覆盖（针对单个敌人个体，默认按兵种） */
  scaleOverride?: number;
  /** 可选：穴居虫巢个体覆盖生成参数 */
  nestMaxBugs?: number;
  nestBlackRatio?: number;
  nestBugHpMult?: number;
  nestBugDamageMult?: number;
  nestBugSpeedMult?: number;
  /** 可选自定义词条列表（留空则走默认随机规则） */
  affixes?: EnemyAffixId[];
}

export interface PlacedExtract {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
}

export type PrefabZoneBias = 'any' | 'east_boss' | 'roadside';

export interface PrefabMeta {
  zoneBias: PrefabZoneBias;
  weight: number;
  minCount: number;
  maxCount: number;
  allowInRandomPool: boolean;
}

export interface MapDocument {
  version: 1;
  id: string;
  name: string;
  mode: MapDocMode;
  cols: number;
  rows: number;
  tileSize: number;
  /** 灾变关卡的阶段、区域和事件配置。 */
  catastrophe?: CatastropheDefinition;
  /** 蓝图随机拼接元数据（mode === 'prefab' 时使用） */
  prefabMeta?: PrefabMeta;
  /** 可选：导出的阵营分组定义快照（运行时优先使用全局阵营） */
  factions?: FactionDef[];
  /** Row-major flat array of tile texture keys (empty string = default wasteland dirt). */
  ground: string[];
  /** Row-major flat array of wall cells (0 = empty, 1 = seamless brick wall). */
  wallGrid?: number[];
  walls: PlacedWall[];
  doors: PlacedDoor[];
  props: PlacedProp[];
  /** 可自由拖拉的隐形空气墙矩形列表 */
  colliders?: PlacedCollider[];
  containers: PlacedContainer[];
  spawns: PlacedSpawn[];
  extracts: PlacedExtract[];
}

export interface PaletteTileDef {
  key: string;
  label: string;
  src: string;
}

export type PropCategory = 'vehicle' | 'cover' | 'low' | 'barrel' | 'decor';

export const MAP_PROP_CATEGORIES: { key: 'all' | PropCategory; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'vehicle', label: '载具工业' },
  { key: 'cover', label: '高掩体' },
  { key: 'low', label: '低矮障碍' },
  { key: 'barrel', label: '油桶' },
  { key: 'decor', label: '装饰品' },
];

export interface PalettePropDef {
  key: string;
  label: string;
  src: string;
  hitboxW: number;
  hitboxH: number;
  group: PropCategory;
  badge?: string;
  badgeTone?: 'cover' | 'low' | 'decor' | 'danger';
  isLowCover?: boolean;
  isGround?: boolean;
  /** 同物品多视角面分组 ID（在地图编辑器左侧合并为一个格子，滚轮切换） */
  variantGroup?: string;
  /** 视角面显示名（例如：斜面 / 侧面 / 正面 / 横 / 竖） */
  variantLabel?: string;
  /** 合并后在左侧格子显示的基础名称 */
  baseLabel?: string;
}

export interface PaletteContainerDef {
  kind: ContainerKind;
  label: string;
  src: string;
  /** 对应 Phaser 纹理 key（默认 container_${kind}） */
  textureKey?: string;
  /** 同类箱柜多朝向分组 ID（在地图编辑器合并为一个格子，点击/滚轮切换） */
  variantGroup?: string;
  /** 朝向显示名（例如：默认 / 正面 / 侧面） */
  variantLabel?: string;
  /** 合并后在左侧格子显示的基础名称 */
  baseLabel?: string;
}

export interface PaletteSpawnDef {
  kind: SpawnKind;
  label: string;
  color: string;
  /** 精灵图（首帧用于编辑器列表与画布渲染） */
  src: string;
  /** 精灵图是否为 4 帧横向步行表 */
  isSheet?: boolean;
  /** 预览色调 */
  tint?: string;
}

export const MAP_TILE_PALETTE: PaletteTileDef[] = [
  { key: 'tile_wasteland_dirt', label: '废土泥地', src: '/assets/map/tiles/tile_wasteland_dirt.png' },
  { key: 'tile_wasteland_dirt_dry', label: '干裂泥地', src: '/assets/map/tiles/tile_wasteland_dirt_dry.png' },
  { key: 'tile_wasteland_grass', label: '荒草地', src: '/assets/map/tiles/tile_wasteland_grass.png' },
  { key: 'tile_desert_cracked', label: '干裂荒漠土', src: '/assets/map/tiles/tile_desert_cracked.png' },
  { key: 'tile_scorched_earth', label: '焦黑烧灼地', src: '/assets/map/tiles/tile_scorched_earth.png' },
  { key: 'tile_broken_tile', label: '破损白灰瓷砖', src: '/assets/map/tiles/tile_broken_tile.png' },
  { key: 'tile_dirt_grass', label: '草泥过渡', src: '/assets/map/tiles/tile_dirt_grass.png' },
  { key: 'tile_dirt_gravel', label: '碎石土路', src: '/assets/map/tiles/tile_dirt_gravel.png' },
  { key: 'tile_concrete_cracked', label: '开裂水泥', src: '/assets/map/tiles/tile_concrete_cracked.png' },
  { key: 'tile_concrete_weathered', label: '风化水泥', src: '/assets/map/tiles/tile_concrete_weathered.png' },
  { key: 'tile_concrete_dark', label: '深色水泥', src: '/assets/map/tiles/tile_concrete_dark.png' },
  { key: 'tile_warehouse_floor', label: '仓库地板', src: '/assets/map/tiles/tile_warehouse_floor.png' },
  { key: 'tile_warehouse_hazard', label: '警示条纹', src: '/assets/map/tiles/tile_warehouse_hazard.png' },
  { key: 'tile_office_floor', label: '办公地砖', src: '/assets/map/tiles/tile_office_floor.png' },
  { key: 'tile_metal_grate', label: '金属格栅', src: '/assets/map/tiles/tile_metal_grate.png' },
  { key: 'tile_asphalt', label: '柏油路面', src: '/assets/map/tiles/tile_asphalt.png' },
  { key: 'tile_asphalt_line_h', label: '横标线', src: '/assets/map/tiles/tile_asphalt_line_h.png' },
  { key: 'tile_asphalt_line_v', label: '竖标线', src: '/assets/map/tiles/tile_asphalt_line_v.png' },
  { key: 'tile_asphalt_crosswalk', label: '斑马线', src: '/assets/map/tiles/tile_asphalt_crosswalk.png' },
  ...MODERN_EXTERIORS_GROUND_TILES,
];

export type WallMaterial = 1 | 2 | 3; // 1 = stone, 2 = wood (destructible), 3 = iron

export interface PaletteWallMaterialDef {
  value: WallMaterial;
  label: string;
  desc: string;
  color: string;
  destructible?: boolean;
}

export const MAP_WALL_MATERIAL_PALETTE: PaletteWallMaterialDef[] = [];

export const MAP_WALL_PALETTE: { key: 'wall_brick_h' | 'wall_brick_v' | 'wall_pillar'; label: string; w: number; h: number; color: string }[] = [];

export const MAP_PROP_PALETTE: PalettePropDef[] = [
  ...MODERN_EXTERIORS_CURATED_PROPS,
];

export const MAP_CONTAINER_PALETTE: PaletteContainerDef[] = [];

export const MAP_SPAWN_PALETTE: PaletteSpawnDef[] = [
  { kind: 'player_spawn', label: '玩家出生点', color: '#38bdf8', src: '/assets/sprites/operator_base_sheet.png', isSheet: true },
  { kind: 'scavenger', label: '拾荒者', color: '#f59e0b', src: '/assets/sprites/enemy_walk_sheet.png', isSheet: true },
  { kind: 'militia_pipe', label: '民兵·钢管', color: '#fb7185', src: '/assets/sprites/militia_pipe_walk.png', isSheet: true },
  { kind: 'militia_bat', label: '民兵·狼牙棒', color: '#f43f5e', src: '/assets/sprites/militia_bat_walk.png', isSheet: true },
  { kind: 'heavy_gunner', label: '重机枪兵', color: '#ef4444', src: '/assets/sprites/heavy_gunner_idle.png', isSheet: true },
  { kind: 'sniper', label: '狙击手', color: '#0ea5e9', src: '/assets/sprites/enemy_sniper.png' },
  { kind: 'shield', label: '盾牌兵', color: '#64748b', src: '/assets/sprites/enemy_shield.png' },
  { kind: 'raider_chief', label: '装甲掠夺者首领', color: '#f97316', src: '/assets/sprites/raider_chief.png' },
  { kind: 'zombie', label: '丧尸 (可断肢)', color: '#65a30d', src: '/assets/sprites/zombie_normal_idle.png', isSheet: true },
  { kind: 'pyro', label: '纵火狂 (投弹手)', color: '#f97316', src: '/assets/sprites/enemy_pyro.png' },
  { kind: 'web_spider', label: '织网蛛 (减速)', color: '#cbd5e1', src: '/assets/sprites/web_spider.png' },
  { kind: 'jump_spider', label: '跳蛛精英 (飞扑)', color: '#a855f7', src: '/assets/sprites/jump_spider.png' },
  { kind: 'dazhuang', label: '大壮 (精英)', color: '#ef4444', src: '/assets/sprites/dazhuang.png' },
  { kind: 'wasteland_hound', label: '荒原猎犬', color: '#a16207', src: '/assets/sprites/wasteland_hound.png' },
  { kind: 'acid_sac_beast', label: '酸液囊兽', color: '#84cc16', src: '/assets/sprites/acid_sac_beast.png' },
  { kind: 'carrion_crawler', label: '腐肉爬行者', color: '#be185d', src: '/assets/sprites/carrion_crawler.png' },
  { kind: 'burrow_nest', label: '穴居虫巢', color: '#b45309', src: '/assets/sprites/burrow_nest.png' },
  { kind: 'burrow_black_bug', label: '黑色撕咬虫', color: '#475569', src: '/assets/sprites/burrow_black_bug.png' },
  { kind: 'burrow_red_bug', label: '红色自爆虫', color: '#dc2626', src: '/assets/sprites/burrow_red_bug.png' },
  { kind: 'mercenary', label: '雇佣兵', color: '#60a5fa', src: '/assets/sprites/enemy_walk_sheet.png', isSheet: true, tint: '#9bc4ff' },
  { kind: 'boss', label: 'BOSS 首领', color: '#a855f7', src: '/assets/sprites/enemy_walk_sheet.png', isSheet: true, tint: '#ffb86c' },
  { kind: 'smuggler', label: '金色走私客', color: '#f3c64f', src: '/assets/sprites/enemy_walk_sheet.png', isSheet: true, tint: '#f3c64f' },
];

export function createEmptyMapDocument(mode: MapDocMode, name?: string): MapDocument {
  const cols = mode === 'prefab' ? 22 : 50;
  const rows = mode === 'prefab' ? 16 : 36;
  const tileSize = 64;
  return {
    version: 1,
    id: `${mode}_${Date.now().toString(36)}`,
    name: name ?? (mode === 'prefab' ? '新建据点蓝图' : '新建固定关卡'),
    mode,
    cols,
    rows,
    tileSize,
    ground: new Array<string>(cols * rows).fill('tile_wasteland_dirt'),
    wallGrid: new Array<number>(cols * rows).fill(0),
    walls: [],
    doors: [],
    props: [],
    colliders: [],
    containers: [],
    spawns:
      mode === 'map'
        ? [{ id: 'sp_player_default', kind: 'player_spawn', x: 256, y: Math.round((rows * tileSize) / 2) }]
        : [],
    extracts:
      mode === 'map'
        ? [{ id: 'ex_default', label: '东侧撤离点', x: (cols - 4) * tileSize, y: Math.round((rows * tileSize) / 2), radius: 110 }]
        : [],
  };
}
