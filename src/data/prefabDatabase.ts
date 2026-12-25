import type {
  MapDocument,
  PlacedContainer,
  PlacedDoor,
  PlacedProp,
  PlacedSpawn,
  PrefabMeta,
} from '@/data/mapCatalog';
import { deleteSavedMap, loadSavedMaps } from '@/game/map/tiledAdapter';

const TS = 64;

function makeGrid(cols: number, rows: number, fillTile: string): string[] {
  return new Array<string>(cols * rows).fill(fillTile);
}

function paintGroundRect(
  ground: string[],
  cols: number,
  rows: number,
  gx1: number,
  gy1: number,
  gx2: number,
  gy2: number,
  tile: string
): void {
  for (let y = Math.max(0, gy1); y <= Math.min(rows - 1, gy2); y++) {
    for (let x = Math.max(0, gx1); x <= Math.min(cols - 1, gx2); x++) {
      ground[y * cols + x] = tile;
    }
  }
}

function paintWallBox(
  wallGrid: number[],
  cols: number,
  rows: number,
  gx1: number,
  gy1: number,
  gx2: number,
  gy2: number,
  mat: number,
  door?: { gx: number; gy: number; side: 'left' | 'right' | 'top' | 'bottom' }
): PlacedDoor[] {
  for (let x = gx1; x <= gx2; x++) {
    if (x >= 0 && x < cols) {
      if (gy1 >= 0 && gy1 < rows) wallGrid[gy1 * cols + x] = mat;
      if (gy2 >= 0 && gy2 < rows) wallGrid[gy2 * cols + x] = mat;
    }
  }
  for (let y = gy1; y <= gy2; y++) {
    if (y >= 0 && y < rows) {
      if (gx1 >= 0 && gx1 < cols) wallGrid[y * cols + gx1] = mat;
      if (gx2 >= 0 && gx2 < cols) wallGrid[y * cols + gx2] = mat;
    }
  }
  if (!door) return [];
  if (door.gy >= 0 && door.gy < rows && door.gx >= 0 && door.gx < cols) {
    wallGrid[door.gy * cols + door.gx] = 0;
  }
  return [
    {
      id: `door_${door.gx}_${door.gy}`,
      x: door.gx * TS + TS / 2,
      y: door.gy * TS + TS / 2,
      side: door.side,
      doorKind: mat === 3 ? 'iron' : 'wood',
      doorWidth: 1,
    },
  ];
}

function propAt(
  id: string,
  key: string,
  gx: number,
  gy: number,
  hitboxW: number,
  hitboxH: number,
  opts?: { isLowCover?: boolean; isGround?: boolean }
): PlacedProp {
  return {
    id,
    key,
    x: Math.round(gx * TS),
    y: Math.round(gy * TS),
    hitboxW,
    hitboxH,
    isLowCover: opts?.isLowCover,
    isGround: opts?.isGround,
  };
}

function containerAt(
  id: string,
  kind: PlacedContainer['kind'],
  name: string,
  gx: number,
  gy: number,
  spawnChance = 100
): PlacedContainer {
  return {
    id,
    kind,
    name,
    x: Math.round(gx * TS),
    y: Math.round(gy * TS),
    spawnChance,
  };
}

function spawnAt(
  id: string,
  kind: PlacedSpawn['kind'],
  gx: number,
  gy: number,
  spawnChance = 100
): PlacedSpawn {
  return {
    id,
    kind,
    x: Math.round(gx * TS),
    y: Math.round(gy * TS),
    spawnChance,
  };
}

function buildLogisticsHub(): MapDocument {
  const cols = 18;
  const rows = 12;
  const ground = makeGrid(cols, rows, 'tile_concrete_cracked');
  const wallGrid = new Array<number>(cols * rows).fill(0);
  const doors: PlacedDoor[] = [];

  // Main warehouse (x: 2..11, y: 2..9) + interior partition at x=7
  paintGroundRect(ground, cols, rows, 2, 2, 11, 9, 'tile_warehouse_floor');
  paintGroundRect(ground, cols, rows, 3, 3, 10, 3, 'tile_warehouse_hazard');
  doors.push(...paintWallBox(wallGrid, cols, rows, 2, 2, 11, 9, 1, { gx: 6, gy: 9, side: 'bottom' }));
  for (let y = 3; y <= 8; y++) wallGrid[y * cols + 7] = 1;
  wallGrid[6 * cols + 7] = 0; // interior doorway

  // East dispatch annex (x: 13..16, y: 5..9)
  paintGroundRect(ground, cols, rows, 13, 5, 16, 9, 'tile_office_floor');
  doors.push(...paintWallBox(wallGrid, cols, rows, 13, 5, 16, 9, 1, { gx: 13, gy: 7, side: 'left' }));

  return {
    version: 1,
    id: 'prefab_logistics_hub',
    name: '大型物流园区',
    mode: 'prefab',
    cols,
    rows,
    tileSize: TS,
    prefabMeta: {
      zoneBias: 'any',
      weight: 2,
      minCount: 1,
      maxCount: 2,
      allowInRandomPool: true,
    },
    ground,
    wallGrid,
    walls: [],
    doors,
    props: [
      propAt('p1', 'prop_truck_military', 14.5, 3.0, 226, 62),
      propAt('p2', 'prop_pallet_crates', 1.2, 4.5, 74, 38),
      propAt('p3', 'prop_pallet_crates', 1.2, 6.2, 74, 38),
      propAt('p4', 'prop_barrel_rust_blue', 1.2, 7.6, 32, 24),
      propAt('p5', 'prop_barrel_rust_green', 1.8, 7.8, 32, 24),
      propAt('p6', 'prop_tarp_roll', 12.2, 9.8, 0, 0, { isGround: true }),
      propAt('p7', 'prop_tire', 1.2, 8.8, 0, 0, { isGround: true }),
    ],
    containers: [
      containerAt('c1', 'military_crate', '物流大厅补给箱', 4.2, 4.5, 100),
      containerAt('c2', 'parcel_box', '物流快递箱', 5.2, 7.5, 90),
      containerAt('c3', 'military_crate', '仓储区军用箱', 9.5, 4.5, 85),
      containerAt('c4', 'locker_cabinet', '调度室铁皮柜', 14.8, 7.2, 90),
    ],
    spawns: [
      spawnAt('s1', 'scavenger', 4.5, 6.0, 100),
      spawnAt('s2', 'mercenary', 9.5, 7.0, 100),
      spawnAt('s3', 'militia_bat', 12.5, 4.0, 90),
      spawnAt('s4', 'scavenger', 1.2, 3.0, 80),
    ],
    extracts: [],
  };
}

function buildTechCampus(): MapDocument {
  const cols = 16;
  const rows = 13;
  const ground = makeGrid(cols, rows, 'tile_concrete_weathered');
  const wallGrid = new Array<number>(cols * rows).fill(0);
  const doors: PlacedDoor[] = [];

  // Main 3-room office building (x: 3..12, y: 2..9)
  paintGroundRect(ground, cols, rows, 3, 2, 12, 9, 'tile_office_floor');
  doors.push(...paintWallBox(wallGrid, cols, rows, 3, 2, 12, 9, 1, { gx: 7, gy: 9, side: 'bottom' }));
  for (let y = 3; y <= 8; y++) wallGrid[y * cols + 7] = 1;
  wallGrid[6 * cols + 7] = 0; // doorway
  for (let x = 8; x <= 11; x++) wallGrid[5 * cols + x] = 1;
  wallGrid[5 * cols + 10] = 0; // doorway

  return {
    version: 1,
    id: 'prefab_tech_campus',
    name: '大型科技园',
    mode: 'prefab',
    cols,
    rows,
    tileSize: TS,
    prefabMeta: {
      zoneBias: 'any',
      weight: 2,
      minCount: 1,
      maxCount: 2,
      allowInRandomPool: true,
    },
    ground,
    wallGrid,
    walls: [],
    doors,
    props: [
      propAt('p1', 'prop_planter', 5.5, 10.8, 162, 32, { isLowCover: true }),
      propAt('p2', 'prop_planter', 10.2, 10.8, 162, 32, { isLowCover: true }),
      propAt('p3', 'prop_car_sedan_v', 1.5, 5.5, 78, 76),
      propAt('p4', 'prop_car_sedan_h', 14.0, 6.5, 152, 38),
      propAt('p5', 'prop_barrier_concrete', 13.8, 4.2, 92, 26),
    ],
    containers: [
      containerAt('c1', 'parcel_box', '科技楼前台快递箱', 4.8, 4.0, 100),
      containerAt('c2', 'locker_cabinet', '机房档案铁皮柜', 10.8, 3.6, 95),
      containerAt('c3', 'high_tier_safe', '总监室加密保险箱', 10.8, 7.6, 85),
      containerAt('c4', 'locker_cabinet', '办公区铁皮柜', 5.0, 7.6, 90),
    ],
    spawns: [
      spawnAt('s1', 'scavenger', 5.2, 5.8, 100),
      spawnAt('s2', 'mercenary', 9.5, 3.8, 100),
      spawnAt('s3', 'mercenary', 9.5, 7.2, 90),
      spawnAt('s4', 'militia_pipe', 7.8, 11.2, 85),
    ],
    extracts: [],
  };
}

function buildMilitaryFortress(): MapDocument {
  const cols = 18;
  const rows = 14;
  const ground = makeGrid(cols, rows, 'tile_concrete_dark');
  const wallGrid = new Array<number>(cols * rows).fill(0);
  const doors: PlacedDoor[] = [];

  // Core bunker (x: 3..11, y: 3..10)
  paintGroundRect(ground, cols, rows, 3, 3, 11, 10, 'tile_metal_grate');
  doors.push(...paintWallBox(wallGrid, cols, rows, 3, 3, 11, 10, 3, { gx: 7, gy: 10, side: 'bottom' }));
  for (let y = 4; y <= 9; y++) wallGrid[y * cols + 7] = 3;
  wallGrid[7 * cols + 7] = 0;
  for (let x = 4; x <= 6; x++) wallGrid[6 * cols + x] = 3;
  wallGrid[6 * cols + 5] = 0;

  // Guard tower annex (x: 13..16, y: 3..6)
  paintGroundRect(ground, cols, rows, 13, 3, 16, 6, 'tile_warehouse_floor');
  doors.push(...paintWallBox(wallGrid, cols, rows, 13, 3, 16, 6, 3, { gx: 13, gy: 5, side: 'left' }));

  return {
    version: 1,
    id: 'prefab_military_fortress',
    name: '军事核心要塞 (Boss)',
    mode: 'prefab',
    cols,
    rows,
    tileSize: TS,
    prefabMeta: {
      zoneBias: 'east_boss',
      weight: 1,
      minCount: 1,
      maxCount: 1,
      allowInRandomPool: true,
    },
    ground,
    wallGrid,
    walls: [],
    doors,
    props: [
      propAt('p1', 'prop_sandbag_corner', 1.6, 2.0, 84, 38),
      propAt('p2', 'prop_sandbag_corner', 16.5, 11.5, 84, 38),
      propAt('p3', 'prop_barbed_wire', 6.5, 1.5, 106, 24, { isLowCover: true }),
      propAt('p4', 'prop_barbed_wire', 9.2, 1.5, 106, 24, { isLowCover: true }),
      propAt('p5', 'prop_hedgehog', 1.6, 7.8, 48, 32, { isLowCover: true }),
      propAt('p6', 'prop_barrel_red', 1.6, 5.5, 32, 24),
      propAt('p7', 'prop_truck_military', 14.5, 9.2, 226, 62),
      propAt('p8', 'prop_barrel_red', 12.6, 9.6, 32, 24),
    ],
    containers: [
      containerAt('c1', 'military_crate', '要塞军械箱', 4.6, 4.5, 100),
      containerAt('c2', 'high_tier_safe', '作战室保险箱', 4.6, 8.6, 90),
      containerAt('c3', 'high_tier_safe', '首领核心保险箱', 9.6, 4.8, 100),
      containerAt('c4', 'military_crate', '弹药库军用箱', 9.6, 8.6, 95),
      containerAt('c5', 'locker_cabinet', '哨塔铁皮柜', 14.8, 4.6, 90),
    ],
    spawns: [
      spawnAt('s1', 'boss', 9.2, 6.8, 100),
      spawnAt('s2', 'mercenary', 5.2, 4.8, 100),
      spawnAt('s3', 'mercenary', 5.2, 8.4, 100),
      spawnAt('s4', 'mercenary', 14.2, 7.8, 90),
    ],
    extracts: [],
  };
}

function buildIndustrialFactory(): MapDocument {
  const cols = 18;
  const rows = 12;
  const ground = makeGrid(cols, rows, 'tile_concrete_cracked');
  const wallGrid = new Array<number>(cols * rows).fill(0);
  const doors: PlacedDoor[] = [];

  // 3-bay factory hall (x: 3..14, y: 2..8)
  paintGroundRect(ground, cols, rows, 3, 2, 14, 8, 'tile_warehouse_floor');
  paintGroundRect(ground, cols, rows, 4, 3, 13, 3, 'tile_warehouse_hazard');
  doors.push(...paintWallBox(wallGrid, cols, rows, 3, 2, 14, 8, 1, { gx: 8, gy: 8, side: 'bottom' }));
  for (let y = 3; y <= 7; y++) {
    wallGrid[y * cols + 7] = 1;
    wallGrid[y * cols + 11] = 1;
  }
  wallGrid[5 * cols + 7] = 0;
  wallGrid[5 * cols + 11] = 0;

  return {
    version: 1,
    id: 'prefab_industrial_factory',
    name: '大型工业厂区',
    mode: 'prefab',
    cols,
    rows,
    tileSize: TS,
    prefabMeta: {
      zoneBias: 'any',
      weight: 2,
      minCount: 1,
      maxCount: 2,
      allowInRandomPool: true,
    },
    ground,
    wallGrid,
    walls: [],
    doors,
    props: [
      propAt('p1', 'prop_pallet_crates', 1.5, 4.2, 74, 38),
      propAt('p2', 'prop_pallet_crates', 16.2, 6.2, 74, 38),
      propAt('p3', 'prop_barrel_rust_blue', 16.2, 4.2, 32, 24),
      propAt('p4', 'prop_barrel_red', 16.8, 4.4, 32, 24),
      propAt('p5', 'prop_car_sedan_h', 8.5, 10.2, 152, 38),
      propAt('p6', 'prop_tarp_roll', 1.6, 6.8, 0, 0, { isGround: true }),
      propAt('p7', 'prop_tire', 5.8, 10.2, 0, 0, { isGround: true }),
    ],
    containers: [
      containerAt('c1', 'military_crate', '一车间补给箱', 4.8, 4.4, 100),
      containerAt('c2', 'parcel_box', '主厂房快递箱', 9.0, 6.4, 95),
      containerAt('c3', 'locker_cabinet', '三车间铁皮柜', 12.8, 4.2, 90),
      containerAt('c4', 'high_tier_safe', '厂长室保险箱', 12.8, 6.8, 80),
    ],
    spawns: [
      spawnAt('s1', 'scavenger', 4.8, 6.5, 100),
      spawnAt('s2', 'militia_pipe', 9.0, 4.4, 100),
      spawnAt('s3', 'mercenary', 12.6, 5.5, 95),
      spawnAt('s4', 'scavenger', 11.2, 10.4, 80),
    ],
    extracts: [],
  };
}

function buildRuinedBlock(): MapDocument {
  const cols = 16;
  const rows = 12;
  const ground = makeGrid(cols, rows, 'tile_concrete_cracked');
  const wallGrid = new Array<number>(cols * rows).fill(0);
  const doors: PlacedDoor[] = [];

  // West ruined building (x: 2..5, y: 2..5)
  paintGroundRect(ground, cols, rows, 2, 2, 5, 5, 'tile_concrete_dark');
  doors.push(...paintWallBox(wallGrid, cols, rows, 2, 2, 5, 5, 1, { gx: 5, gy: 4, side: 'right' }));

  // East ruined building (x: 9..13, y: 2..5)
  paintGroundRect(ground, cols, rows, 9, 2, 13, 5, 'tile_concrete_weathered');
  doors.push(...paintWallBox(wallGrid, cols, rows, 9, 2, 13, 5, 1, { gx: 9, gy: 4, side: 'left' }));

  // South ruined building (x: 5..10, y: 7..10)
  paintGroundRect(ground, cols, rows, 5, 7, 10, 10, 'tile_concrete_dark');
  doors.push(...paintWallBox(wallGrid, cols, rows, 5, 7, 10, 10, 1, { gx: 7, gy: 7, side: 'top' }));

  return {
    version: 1,
    id: 'prefab_ruined_block',
    name: '大型废墟街区',
    mode: 'prefab',
    cols,
    rows,
    tileSize: TS,
    prefabMeta: {
      zoneBias: 'any',
      weight: 2,
      minCount: 1,
      maxCount: 2,
      allowInRandomPool: true,
    },
    ground,
    wallGrid,
    walls: [],
    doors,
    props: [
      propAt('p1', 'prop_barrier_cloth', 7.2, 3.8, 92, 28),
      propAt('p2', 'prop_car_sedan_h', 12.2, 8.8, 152, 38),
      propAt('p3', 'prop_barrel_tipped', 3.2, 8.8, 34, 24),
      propAt('p4', 'prop_rubble_bricks', 6.5, 5.4, 0, 0, { isGround: true }),
      propAt('p5', 'prop_rubble_mixed', 8.2, 5.8, 0, 0, { isGround: true }),
      propAt('p6', 'prop_planks', 3.8, 7.6, 0, 0, { isGround: true }),
    ],
    containers: [
      containerAt('c1', 'parcel_box', '西楼废墟快递箱', 3.5, 3.5, 100),
      containerAt('c2', 'locker_cabinet', '东楼铁皮柜', 11.2, 3.5, 95),
      containerAt('c3', 'military_crate', '南楼军用补给箱', 8.2, 8.8, 90),
      containerAt('c4', 'trash_bag', '巷口垃圾袋', 7.0, 5.6, 85),
    ],
    spawns: [
      spawnAt('s1', 'scavenger', 7.2, 4.8, 100),
      spawnAt('s2', 'militia_bat', 11.0, 4.0, 95),
      spawnAt('s3', 'scavenger', 6.8, 8.6, 85),
    ],
    extracts: [],
  };
}

function buildRoadCheckpoint(): MapDocument {
  const cols = 10;
  const rows = 7;
  const ground = makeGrid(cols, rows, 'tile_concrete_cracked');
  const wallGrid = new Array<number>(cols * rows).fill(0);

  return {
    version: 1,
    id: 'prefab_road_checkpoint',
    name: '公路武装哨卡',
    mode: 'prefab',
    cols,
    rows,
    tileSize: TS,
    prefabMeta: {
      zoneBias: 'roadside',
      weight: 2,
      minCount: 1,
      maxCount: 2,
      allowInRandomPool: true,
    },
    ground,
    wallGrid,
    walls: [],
    doors: [],
    props: [
      propAt('p1', 'prop_barrier_hazard', 2.5, 1.8, 96, 28),
      propAt('p2', 'prop_barrier_concrete', 7.2, 1.8, 92, 26),
      propAt('p3', 'prop_sandbag_h', 2.6, 5.2, 96, 24),
      propAt('p4', 'prop_car_sedan_h', 6.8, 5.0, 152, 38),
      propAt('p5', 'prop_barrel_red', 4.5, 3.3, 32, 24),
      propAt('p6', 'prop_barrel_green', 5.2, 3.3, 32, 24),
      propAt('p7', 'prop_barbed_wire', 8.3, 3.3, 106, 24, { isLowCover: true }),
      propAt('p8', 'prop_hedgehog', 1.4, 3.3, 48, 32, { isLowCover: true }),
    ],
    containers: [
      containerAt('c1', 'locker_cabinet', '哨卡铁皮柜', 4.0, 4.6, 100),
      containerAt('c2', 'trash_bag', '哨卡垃圾袋', 5.8, 2.0, 90),
      containerAt('c3', 'parcel_box', '哨卡补给箱', 5.2, 5.2, 80),
    ],
    spawns: [
      spawnAt('s1', 'scavenger', 3.6, 3.5, 100),
      spawnAt('s2', 'scavenger', 6.2, 3.8, 90),
      spawnAt('s3', 'militia_pipe', 4.8, 2.4, 85),
    ],
    extracts: [],
  };
}

export const BUILTIN_PREFAB_IDS = new Set([
  'prefab_logistics_hub',
  'prefab_tech_campus',
  'prefab_military_fortress',
  'prefab_industrial_factory',
  'prefab_ruined_block',
  'prefab_road_checkpoint',
]);

export const DEFAULT_PREFAB_META: PrefabMeta = {
  zoneBias: 'any',
  weight: 2,
  minCount: 0,
  maxCount: 2,
  allowInRandomPool: true,
};

export function getBuiltinPrefabs(): MapDocument[] {
  return [
    buildLogisticsHub(),
    buildTechCampus(),
    buildMilitaryFortress(),
    buildIndustrialFactory(),
    buildRuinedBlock(),
    buildRoadCheckpoint(),
  ];
}

export interface PrefabDatabaseEntry {
  doc: MapDocument;
  source: 'builtin' | 'modified' | 'custom';
}

export function getMergedPrefabDatabase(): PrefabDatabaseEntry[] {
  const builtins = getBuiltinPrefabs();
  const savedPrefabs = loadSavedMaps().filter((m) => m.mode === 'prefab');
  const savedById = new Map(savedPrefabs.map((m) => [m.id, m]));

  const entries: PrefabDatabaseEntry[] = [];
  for (const b of builtins) {
    const override = savedById.get(b.id);
    if (override) {
      entries.push({
        doc: { ...override, prefabMeta: { ...DEFAULT_PREFAB_META, ...b.prefabMeta, ...override.prefabMeta } },
        source: 'modified',
      });
      savedById.delete(b.id);
    } else {
      entries.push({ doc: b, source: 'builtin' });
    }
  }

  for (const custom of savedById.values()) {
    entries.push({
      doc: { ...custom, prefabMeta: { ...DEFAULT_PREFAB_META, ...custom.prefabMeta } },
      source: 'custom',
    });
  }

  return entries;
}

export function resetBuiltinPrefab(id: string): PrefabDatabaseEntry[] {
  deleteSavedMap(id);
  return getMergedPrefabDatabase();
}

export function getRandomPoolPrefabs(): MapDocument[] {
  return getMergedPrefabDatabase()
    .map((e) => e.doc)
    .filter((d) => d.prefabMeta?.allowInRandomPool !== false);
}
