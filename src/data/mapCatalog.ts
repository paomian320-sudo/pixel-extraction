import type { ContainerKind } from './types';
import type { DoorSide } from '@/game/map/mapGenerator';

export type MapDocMode = 'prefab' | 'map';
export type EditorToolLayer = 'ground' | 'walls' | 'doors' | 'props' | 'containers' | 'spawns' | 'extracts' | 'erase';
export type SpawnKind = 'player_spawn' | 'scavenger' | 'mercenary' | 'militia_pipe' | 'militia_bat' | 'boss';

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

export const MAP_DOOR_PALETTE: PaletteDoorDef[] = [
  { id: 'door_wood_1', kind: 'wood', width: 1, label: '1格木门' },
  { id: 'door_wood_2', kind: 'wood', width: 2, label: '2格木门' },
  { id: 'door_iron_1', kind: 'iron', width: 1, label: '1格铁门' },
  { id: 'door_iron_2', kind: 'iron', width: 2, label: '2格铁门' },
];

export interface PlacedProp {
  id: string;
  key: string;
  x: number;
  y: number;
  hitboxW: number;
  hitboxH: number;
  isLowCover?: boolean;
  isGround?: boolean;
}

export interface PlacedContainer {
  id: string;
  kind: ContainerKind;
  name: string;
  x: number;
  y: number;
}

export interface PlacedSpawn {
  id: string;
  kind: SpawnKind;
  x: number;
  y: number;
}

export interface PlacedExtract {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
}

export interface MapDocument {
  version: 1;
  id: string;
  name: string;
  mode: MapDocMode;
  cols: number;
  rows: number;
  tileSize: number;
  /** Row-major flat array of tile texture keys (empty string = default wasteland dirt). */
  ground: string[];
  /** Row-major flat array of wall cells (0 = empty, 1 = seamless brick wall). */
  wallGrid?: number[];
  walls: PlacedWall[];
  doors: PlacedDoor[];
  props: PlacedProp[];
  containers: PlacedContainer[];
  spawns: PlacedSpawn[];
  extracts: PlacedExtract[];
}

export interface PaletteTileDef {
  key: string;
  label: string;
  src: string;
}

export interface PalettePropDef {
  key: string;
  label: string;
  src: string;
  hitboxW: number;
  hitboxH: number;
  isLowCover?: boolean;
  isGround?: boolean;
}

export interface PaletteContainerDef {
  kind: ContainerKind;
  label: string;
  src: string;
}

export interface PaletteSpawnDef {
  kind: SpawnKind;
  label: string;
  color: string;
}

export const MAP_TILE_PALETTE: PaletteTileDef[] = [
  { key: 'tile_wasteland_dirt', label: '废土泥地', src: '/assets/map/tiles/tile_wasteland_dirt.png' },
  { key: 'tile_wasteland_dirt_dry', label: '干裂泥地', src: '/assets/map/tiles/tile_wasteland_dirt_dry.png' },
  { key: 'tile_wasteland_grass', label: '荒草地', src: '/assets/map/tiles/tile_wasteland_grass.png' },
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
  { key: 'tile_sidewalk_curb', label: '人行道缘', src: '/assets/map/tiles/tile_sidewalk_curb.png' },
  { key: 'tile_puddle_dirt', label: '积水洼地', src: '/assets/map/tiles/tile_puddle_dirt.png' },
];

export type WallMaterial = 1 | 2 | 3; // 1 = stone, 2 = wood (destructible), 3 = iron

export interface PaletteWallMaterialDef {
  value: WallMaterial;
  label: string;
  desc: string;
  color: string;
  destructible?: boolean;
}

export const MAP_WALL_MATERIAL_PALETTE: PaletteWallMaterialDef[] = [
  { value: 1, label: '石墙', desc: '坚固不可破', color: '#6c625a' },
  { value: 2, label: '木墙', desc: '可打烂突破', color: '#8f5e36', destructible: true },
  { value: 3, label: '铁墙', desc: '重型钢板', color: '#52606e' },
];

export const MAP_WALL_PALETTE: { key: 'wall_brick_h' | 'wall_brick_v' | 'wall_pillar'; label: string; w: number; h: number; color: string }[] = [
  { key: 'wall_brick_h', label: '横砖墙 (64×56)', w: 64, h: 56, color: '#6c625a' },
  { key: 'wall_brick_v', label: '竖砖墙 (28×64)', w: 28, h: 64, color: '#584f48' },
  { key: 'wall_pillar', label: '转角柱 (32×56)', w: 32, h: 56, color: '#756b62' },
];

export const MAP_PROP_PALETTE: PalettePropDef[] = [
  { key: 'prop_truck_military', label: '军用卡车', src: '/assets/map/props/prop_truck_military.png', hitboxW: 226, hitboxH: 62 },
  { key: 'prop_car_sedan_h', label: '轿车(横)', src: '/assets/map/props/prop_car_sedan_h.png', hitboxW: 152, hitboxH: 38 },
  { key: 'prop_car_sedan_v', label: '轿车(竖)', src: '/assets/map/props/prop_car_sedan_v.png', hitboxW: 78, hitboxH: 76 },
  { key: 'prop_sandbag_h', label: '沙袋掩体', src: '/assets/map/props/prop_sandbag_h.png', hitboxW: 96, hitboxH: 24 },
  { key: 'prop_sandbag_corner', label: '转角沙袋', src: '/assets/map/props/prop_sandbag_corner.png', hitboxW: 84, hitboxH: 38 },
  { key: 'prop_barrier_concrete', label: '水泥路障', src: '/assets/map/props/prop_barrier_concrete.png', hitboxW: 92, hitboxH: 26 },
  { key: 'prop_barrier_hazard', label: '警示路障', src: '/assets/map/props/prop_barrier_hazard.png', hitboxW: 96, hitboxH: 28 },
  { key: 'prop_barrier_cloth', label: '布围路障', src: '/assets/map/props/prop_barrier_cloth.png', hitboxW: 92, hitboxH: 28 },
  { key: 'prop_pallet_crates', label: '木箱托盘', src: '/assets/map/props/prop_pallet_crates.png', hitboxW: 74, hitboxH: 38 },
  { key: 'prop_barrel_red', label: '红油桶(可爆)', src: '/assets/map/props/prop_barrel_red.png', hitboxW: 32, hitboxH: 24 },
  { key: 'prop_barrel_green', label: '绿油桶', src: '/assets/map/props/prop_barrel_green.png', hitboxW: 32, hitboxH: 24 },
  { key: 'prop_barrel_rust_blue', label: '锈蓝油桶', src: '/assets/map/props/prop_barrel_rust_blue.png', hitboxW: 32, hitboxH: 24 },
  { key: 'prop_barrel_tipped', label: '倾倒油桶', src: '/assets/map/props/prop_barrel_tipped.png', hitboxW: 34, hitboxH: 24 },
  { key: 'prop_barbed_wire', label: '铁丝网(低)', src: '/assets/map/props/prop_barbed_wire.png', hitboxW: 106, hitboxH: 24, isLowCover: true },
  { key: 'prop_hedgehog', label: '拒马(低)', src: '/assets/map/props/prop_hedgehog.png', hitboxW: 48, hitboxH: 32, isLowCover: true },
  { key: 'prop_planter', label: '花坛(低)', src: '/assets/map/props/prop_planter.png', hitboxW: 162, hitboxH: 32, isLowCover: true },
  { key: 'prop_bush_dead', label: '枯灌木(饰)', src: '/assets/map/props/prop_bush_dead.png', hitboxW: 0, hitboxH: 0, isGround: true },
  { key: 'prop_rubble_bricks', label: '碎砖堆(饰)', src: '/assets/map/props/prop_rubble_bricks.png', hitboxW: 0, hitboxH: 0, isGround: true },
  { key: 'prop_rubble_mixed', label: '混合瓦砾(饰)', src: '/assets/map/props/prop_rubble_mixed.png', hitboxW: 0, hitboxH: 0, isGround: true },
  { key: 'prop_tarp_roll', label: '帆布卷(饰)', src: '/assets/map/props/prop_tarp_roll.png', hitboxW: 0, hitboxH: 0, isGround: true },
  { key: 'prop_tire', label: '废轮胎(饰)', src: '/assets/map/props/prop_tire.png', hitboxW: 0, hitboxH: 0, isGround: true },
  { key: 'prop_planks', label: '木板(饰)', src: '/assets/map/props/prop_planks.png', hitboxW: 0, hitboxH: 0, isGround: true },
];

export const MAP_CONTAINER_PALETTE: PaletteContainerDef[] = [
  { kind: 'trash_bag', label: '垃圾袋', src: '/assets/map/containers/container_trash_bag.png' },
  { kind: 'parcel_box', label: '快递箱', src: '/assets/map/containers/container_parcel_box.png' },
  { kind: 'locker_cabinet', label: '铁皮柜', src: '/assets/map/containers/container_locker_cabinet.png' },
  { kind: 'military_crate', label: '军用补给箱', src: '/assets/map/containers/container_military_crate.png' },
  { kind: 'high_tier_safe', label: '加密保险箱', src: '/assets/map/containers/container_high_tier_safe.png' },
];

export const MAP_SPAWN_PALETTE: PaletteSpawnDef[] = [
  { kind: 'player_spawn', label: '玩家出生点', color: '#38bdf8' },
  { kind: 'scavenger', label: '拾荒者', color: '#f59e0b' },
  { kind: 'militia_pipe', label: '民兵·钢管', color: '#fb7185' },
  { kind: 'militia_bat', label: '民兵·狼牙棒', color: '#f43f5e' },
  { kind: 'mercenary', label: '雇佣兵', color: '#60a5fa' },
  { kind: 'boss', label: 'BOSS 首领', color: '#a855f7' },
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
    ground: new Array<string>(cols * rows).fill(mode === 'prefab' ? 'tile_concrete_cracked' : 'tile_wasteland_dirt'),
    wallGrid: new Array<number>(cols * rows).fill(0),
    walls: [],
    doors: [],
    props: [],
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
