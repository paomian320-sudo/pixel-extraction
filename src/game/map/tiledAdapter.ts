import { deleteMapFromCloud, pushMapToCloud } from '@/core/cloudDataSync';
import {
  MAP_TILE_PALETTE,
  type EnemyFaction,
  type FactionDef,
  type MapDocument,
  type MapDocMode,
  type PlacedCollider,
  type PlacedContainer,
  type PlacedDoor,
  type PlacedExtract,
  type PlacedProp,
  type PlacedSpawn,
  type PlacedWall,
  type SpawnKind,
} from '@/data/mapCatalog';
import type { ContainerKind } from '@/data/types';
import type { DoorSide } from '@/game/map/mapGenerator';
import { mergeWallRects, rasterizeLegacyWallsToGrid } from '@/game/map/autoTile';
import { validateCatastropheDefinition, type CatastropheDefinition } from '@/data/catastrophe';

const STORAGE_KEY = 'zero_sector_custom_maps_v1';

interface TiledProperty {
  name: string;
  type: 'string' | 'int' | 'float' | 'bool';
  value: string | number | boolean;
}

interface TiledObject {
  id: number;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  properties?: TiledProperty[];
}

interface TiledLayer {
  id: number;
  name: string;
  type: 'tilelayer' | 'objectgroup';
  visible: boolean;
  opacity: number;
  width?: number;
  height?: number;
  data?: number[];
  objects?: TiledObject[];
  x: number;
  y: number;
}

export interface TiledMapJson {
  compressionlevel: number;
  height: number;
  infinite: boolean;
  layers: TiledLayer[];
  nextlayerid: number;
  nextobjectid: number;
  orientation: 'orthogonal';
  renderorder: 'right-down';
  tiledversion: string;
  tileheight: number;
  tilesets: {
    firstgid: number;
    name: string;
    tilewidth: number;
    tileheight: number;
    tilecount: number;
    columns: number;
    tiles: { id: number; type: string; image: string; imagewidth: number; imageheight: number }[];
  }[];
  tilewidth: number;
  type: 'map';
  version: string;
  width: number;
  properties: TiledProperty[];
}

function getProp(obj: TiledObject, name: string): string | number | boolean | undefined {
  return obj.properties?.find((p) => p.name === name)?.value;
}

/** Export a MapDocument to standard Tiled 1.10+ JSON (.tmj / .json). */
export function exportToTiledJson(doc: MapDocument): TiledMapJson {
  if (doc.catastrophe !== undefined) validateCatastropheDefinition(doc.catastrophe, doc.spawns);
  const tileKeyToGid = new Map<string, number>();
  const tiles = MAP_TILE_PALETTE.map((t, i) => {
    tileKeyToGid.set(t.key, i + 1);
    return {
      id: i,
      type: t.key,
      image: t.src,
      imagewidth: doc.tileSize,
      imageheight: doc.tileSize,
    };
  });

  const groundData = doc.ground.map((k) => tileKeyToGid.get(k) ?? 0);
  let nextObjId = 1;

  const wallGrid = doc.wallGrid?.length === doc.cols * doc.rows
    ? doc.wallGrid
    : rasterizeLegacyWallsToGrid(doc.walls, doc.cols, doc.rows, doc.tileSize);
  const merged = mergeWallRects(wallGrid, doc.cols, doc.rows, doc.tileSize);
  const walls: TiledObject[] = merged.map((r) => ({
    id: nextObjId++,
    name: `wall_${r.gw}x${r.gh}`,
    type: 'wall',
    x: r.x,
    y: r.y,
    width: r.w,
    height: r.h,
    properties: [
      { name: 'merged', type: 'bool', value: true },
      { name: 'gw', type: 'int', value: r.gw },
      { name: 'gh', type: 'int', value: r.gh },
      { name: 'wallType', type: 'int', value: r.wallType },
    ],
  }));

  const doors: TiledObject[] = doc.doors.map((d) => ({
    id: nextObjId++,
    name: `door_${d.doorKind ?? 'wood'}_${d.doorWidth ?? 2}`,
    type: 'door',
    x: d.x,
    y: d.y,
    width: (d.doorWidth ?? 2) * 64,
    height: 64,
    properties: [
      { name: 'side', type: 'string', value: d.side },
      { name: 'doorKind', type: 'string', value: d.doorKind ?? 'wood' },
      { name: 'doorWidth', type: 'int', value: d.doorWidth ?? 2 },
    ],
  }));

  const props: TiledObject[] = doc.props.map((p) => ({
    id: nextObjId++,
    name: p.key,
    type: 'prop',
    x: p.x,
    y: p.y,
    width: p.hitboxW,
    height: p.hitboxH,
    properties: [
      { name: 'key', type: 'string', value: p.key },
      { name: 'hitboxW', type: 'int', value: p.hitboxW },
      { name: 'hitboxH', type: 'int', value: p.hitboxH },
      { name: 'isLowCover', type: 'bool', value: Boolean(p.isLowCover) },
      { name: 'isGround', type: 'bool', value: Boolean(p.isGround) },
      { name: 'propId', type: 'string', value: p.id },
      { name: 'attachedTo', type: 'string', value: p.attachedTo ?? '' },
      { name: 'ignoreCollision', type: 'bool', value: Boolean(p.ignoreCollision) },
    ],
  }));

  const colliders: TiledObject[] = (doc.colliders ?? []).map((col) => ({
    id: nextObjId++,
    name: col.blockBullets ? 'collider_solid' : 'collider_move',
    type: 'collider',
    x: col.x,
    y: col.y,
    width: col.w,
    height: col.h,
    properties: [{ name: 'blockBullets', type: 'bool', value: Boolean(col.blockBullets) }],
  }));

  const containers: TiledObject[] = doc.containers.map((c) => ({
    id: nextObjId++,
    name: c.name,
    type: 'container',
    x: c.x,
    y: c.y,
    width: 48,
    height: 48,
    properties: [
      { name: 'kind', type: 'string', value: c.kind },
      { name: 'label', type: 'string', value: c.name },
    ],
  }));

  const spawns: TiledObject[] = doc.spawns.map((s) => {
    const props: TiledProperty[] = [
      { name: 'kind', type: 'string', value: s.kind },
      { name: 'docId', type: 'string', value: s.id },
      { name: 'spawnData', type: 'string', value: JSON.stringify(s) },
    ];
    if (s.patrolPoints && s.patrolPoints.length > 0) {
      props.push({ name: 'patrolPoints', type: 'string', value: JSON.stringify(s.patrolPoints) });
    }
    if (s.patrolMode) {
      props.push({ name: 'patrolMode', type: 'string', value: s.patrolMode });
    }
    if (s.patrolWaitMs !== undefined) {
      props.push({ name: 'patrolWaitMs', type: 'int', value: s.patrolWaitMs });
    }
    if (s.scaleOverride !== undefined) {
      props.push({ name: 'scaleOverride', type: 'float', value: s.scaleOverride });
    }
    if (s.faction) {
      props.push({ name: 'faction', type: 'string', value: s.faction });
    }
    return {
      id: nextObjId++,
      name: s.kind,
      type: 'spawn',
      x: s.x,
      y: s.y,
      width: 32,
      height: 32,
      properties: props,
    };
  });

  const extracts: TiledObject[] = doc.extracts.map((e) => ({
    id: nextObjId++,
    name: e.label,
    type: 'extract',
    x: e.x,
    y: e.y,
    width: e.radius * 2,
    height: e.radius * 2,
    properties: [
      { name: 'label', type: 'string', value: e.label },
      { name: 'radius', type: 'int', value: e.radius },
    ],
  }));

  return {
    compressionlevel: -1,
    height: doc.rows,
    infinite: false,
    layers: [
      {
        id: 1,
        name: 'ground',
        type: 'tilelayer',
        visible: true,
        opacity: 1,
        width: doc.cols,
        height: doc.rows,
        data: groundData,
        x: 0,
        y: 0,
      },
      { id: 2, name: 'walls', type: 'objectgroup', visible: true, opacity: 1, objects: walls, x: 0, y: 0 },
      { id: 3, name: 'doors', type: 'objectgroup', visible: true, opacity: 1, objects: doors, x: 0, y: 0 },
      { id: 4, name: 'props', type: 'objectgroup', visible: true, opacity: 1, objects: props, x: 0, y: 0 },
      { id: 5, name: 'containers', type: 'objectgroup', visible: true, opacity: 1, objects: containers, x: 0, y: 0 },
      { id: 6, name: 'spawns', type: 'objectgroup', visible: true, opacity: 1, objects: spawns, x: 0, y: 0 },
      { id: 7, name: 'extracts', type: 'objectgroup', visible: true, opacity: 1, objects: extracts, x: 0, y: 0 },
      { id: 8, name: 'colliders', type: 'objectgroup', visible: true, opacity: 1, objects: colliders, x: 0, y: 0 },
    ],
    nextlayerid: 9,
    nextobjectid: nextObjId,
    orientation: 'orthogonal',
    renderorder: 'right-down',
    tiledversion: '1.10.2',
    tileheight: doc.tileSize,
    tilesets: [
      {
        firstgid: 1,
        name: 'pixel_extraction_tiles',
        tilewidth: doc.tileSize,
        tileheight: doc.tileSize,
        tilecount: tiles.length,
        columns: 0,
        tiles,
      },
    ],
    tilewidth: doc.tileSize,
    type: 'map',
    version: '1.10',
    width: doc.cols,
    properties: [
      { name: 'docId', type: 'string', value: doc.id },
      { name: 'docName', type: 'string', value: doc.name },
      { name: 'mode', type: 'string', value: doc.mode },
      { name: 'wallGrid', type: 'string', value: wallGrid.join('') },
      ...(doc.factions ? [{ name: 'factions', type: 'string' as const, value: JSON.stringify(doc.factions) }] : []),
      ...(doc.catastrophe ? [{ name: 'catastrophe', type: 'string' as const, value: JSON.stringify(doc.catastrophe) }] : []),
    ],
  };
}

/** Import either a native MapDocument JSON or a Tiled JSON (.tmj / .json). */
export function importMapJson(raw: unknown): MapDocument {
  if (!raw || typeof raw !== 'object') {
    throw new Error('无效的 JSON 文件内容');
  }
  const obj = raw as Record<string, unknown>;

  // Native MapDocument
  if (obj.version === 1 && Array.isArray(obj.ground) && typeof obj.cols === 'number') {
    const doc = obj as unknown as MapDocument;
    if (doc.catastrophe !== undefined) validateCatastropheDefinition(doc.catastrophe, doc.spawns);
    if (!doc.wallGrid || doc.wallGrid.length !== doc.cols * doc.rows) {
      doc.wallGrid = rasterizeLegacyWallsToGrid(doc.walls ?? [], doc.cols, doc.rows, doc.tileSize || 64);
    }
    return doc;
  }

  // Tiled JSON
  if (obj.type === 'map' && Array.isArray(obj.layers)) {
    const tiled = obj as unknown as TiledMapJson;
    const cols = tiled.width || 22;
    const rows = tiled.height || 16;
    const tileSize = tiled.tilewidth || 64;

    const mapProps = new Map<string, string | number | boolean>();
    for (const p of tiled.properties ?? []) {
      mapProps.set(p.name, p.value);
    }
    const mode: MapDocMode = mapProps.get('mode') === 'map' ? 'map' : 'prefab';
    const docId = String(mapProps.get('docId') ?? `${mode}_${Date.now().toString(36)}`);
    const docName = String(mapProps.get('docName') ?? 'Tiled 导入地图');

    // Build gid -> tileKey lookup
    const gidToKey = new Map<number, string>();
    for (const ts of tiled.tilesets ?? []) {
      for (const t of ts.tiles ?? []) {
        gidToKey.set(ts.firstgid + t.id, t.type || `tile_${t.id}`);
      }
    }
    // Fallback to palette order if tileset didn't include tile types
    if (gidToKey.size === 0) {
      MAP_TILE_PALETTE.forEach((t, i) => gidToKey.set(i + 1, t.key));
    }

    const groundLayer = tiled.layers.find((l) => l.type === 'tilelayer');
    const ground = new Array<string>(cols * rows).fill('tile_wasteland_dirt');
    if (groundLayer?.data) {
      for (let i = 0; i < Math.min(ground.length, groundLayer.data.length); i++) {
        const gid = groundLayer.data[i];
        if (gid > 0 && gidToKey.has(gid)) {
          ground[i] = gidToKey.get(gid)!;
        }
      }
    }

    const walls: PlacedWall[] = [];
    const doors: PlacedDoor[] = [];
    const props: PlacedProp[] = [];
    const colliders: PlacedCollider[] = [];
    const containers: PlacedContainer[] = [];
    const spawns: PlacedSpawn[] = [];
    const extracts: PlacedExtract[] = [];

    for (const layer of tiled.layers) {
      if (layer.type !== 'objectgroup' || !layer.objects) continue;
      for (const o of layer.objects) {
        const kind = (o.type || layer.name).toLowerCase();
        const uid = String(getProp(o, 'docId') ?? `imp_${o.id}_${Math.random().toString(36).slice(2, 5)}`);
        if (layer.name === 'walls' || kind === 'wall') {
          const wk = String(getProp(o, 'key') ?? o.name) as PlacedWall['key'];
          if (wk === 'wall_brick_h' || wk === 'wall_brick_v' || wk === 'wall_pillar') {
            walls.push({ id: uid, key: wk, x: o.x, y: o.y });
          }
        } else if (layer.name === 'doors' || kind === 'door') {
          const side = String(getProp(o, 'side') ?? 'bottom') as DoorSide;
          const doorKind = getProp(o, 'doorKind') === 'iron' ? 'iron' : 'wood';
          const doorWidth = Number(getProp(o, 'doorWidth')) === 1 ? 1 : 2;
          doors.push({ id: uid, x: o.x, y: o.y, side, doorKind, doorWidth });
        } else if (layer.name === 'props' || kind === 'prop') {
          props.push({
            id: String(getProp(o, 'propId') || uid),
            attachedTo: String(getProp(o, 'attachedTo') || '') || undefined,
            key: String(getProp(o, 'key') ?? o.name),
            x: o.x,
            y: o.y,
            hitboxW: Number(getProp(o, 'hitboxW') ?? o.width ?? 48),
            hitboxH: Number(getProp(o, 'hitboxH') ?? o.height ?? 32),
            isLowCover: Boolean(getProp(o, 'isLowCover')),
            isGround: Boolean(getProp(o, 'isGround')),
            ignoreCollision: Boolean(getProp(o, 'ignoreCollision')),
          });
        } else if (layer.name === 'colliders' || kind === 'collider') {
          const w = Math.max(8, Number(o.width ?? 64));
          const h = Math.max(8, Number(o.height ?? 64));
          colliders.push({
            id: uid,
            x: o.x,
            y: o.y,
            w,
            h,
            blockBullets: getProp(o, 'blockBullets') !== false,
          });
        } else if (layer.name === 'containers' || kind === 'container') {
          containers.push({
            id: uid,
            kind: String(getProp(o, 'kind') ?? 'parcel_box') as ContainerKind,
            name: String(getProp(o, 'label') ?? o.name ?? '物资箱'),
            x: o.x,
            y: o.y,
          });
        } else if (layer.name === 'spawns' || kind === 'spawn') {
          let spawnData: Partial<PlacedSpawn> = {};
          const serializedSpawn = getProp(o, 'spawnData');
          if (typeof serializedSpawn === 'string') {
            try {
              const parsed: unknown = JSON.parse(serializedSpawn);
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) spawnData = parsed as Partial<PlacedSpawn>;
            } catch {
              throw new Error(`刷怪点 ${uid} 的参数 JSON 无效`);
            }
          }
          let patrolPoints: { x: number; y: number }[] | undefined;
          const rawPts = getProp(o, 'patrolPoints');
          if (typeof rawPts === 'string' && rawPts.trim()) {
            try {
              const parsed = JSON.parse(rawPts);
              if (Array.isArray(parsed)) patrolPoints = parsed;
            } catch {
              // ignore malformed patrolPoints
            }
          }
          const rawMode = getProp(o, 'patrolMode');
          const patrolMode: 'loop' | 'pingpong' | undefined =
            rawMode === 'loop' || rawMode === 'pingpong' ? rawMode : undefined;
          const rawWait = getProp(o, 'patrolWaitMs');
          const patrolWaitMs = typeof rawWait === 'number' ? rawWait : undefined;
          const rawScale = getProp(o, 'scaleOverride');
          const scaleOverride = typeof rawScale === 'number' && rawScale > 0 ? rawScale : undefined;
          const rawFaction = getProp(o, 'faction');
          const faction: EnemyFaction | undefined =
            typeof rawFaction === 'string' && rawFaction.trim() ? rawFaction.trim() : undefined;
          spawns.push({
            ...spawnData,
            id: uid,
            kind: String(getProp(o, 'kind') ?? o.name ?? 'scavenger') as SpawnKind,
            x: o.x,
            y: o.y,
            patrolPoints,
            patrolMode,
            patrolWaitMs,
            scaleOverride,
            faction,
          });
        } else if (layer.name === 'extracts' || kind === 'extract') {
          extracts.push({
            id: uid,
            label: String(getProp(o, 'label') ?? o.name ?? '撤离点'),
            x: o.x,
            y: o.y,
            radius: Number(getProp(o, 'radius') ?? Math.max(80, o.width / 2)),
          });
        }
      }
    }

    const wallGridRaw = mapProps.get('wallGrid');
    const wallGrid: number[] =
      typeof wallGridRaw === 'string' && wallGridRaw.length === cols * rows
        ? Array.from(wallGridRaw, (ch) => {
            const n = Number(ch);
            return n === 1 || n === 2 || n === 3 ? n : 0;
          })
        : rasterizeLegacyWallsToGrid(walls, cols, rows, tileSize);

    const rawFactions = mapProps.get('factions');
    let factions: FactionDef[] | undefined;
    if (typeof rawFactions === 'string' && rawFactions.trim()) {
      try {
        const parsed = JSON.parse(rawFactions);
        if (Array.isArray(parsed)) factions = parsed as FactionDef[];
      } catch {
        // ignore invalid factions JSON
      }
    }
    const rawCatastrophe = mapProps.get('catastrophe');
    let catastrophe: CatastropheDefinition | undefined;
    if (rawCatastrophe !== undefined) {
      if (typeof rawCatastrophe !== 'string') throw new Error('灾变配置必须为 JSON 字符串');
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawCatastrophe);
      } catch {
        throw new Error('灾变配置 JSON 无效');
      }
      validateCatastropheDefinition(parsed, spawns);
      catastrophe = parsed;
    }

    return {
      version: 1,
      id: docId,
      name: docName,
      mode,
      cols,
      rows,
      tileSize,
      factions,
      catastrophe,
      ground,
      wallGrid,
      walls,
      doors,
      props,
      colliders,
      containers,
      spawns,
      extracts,
    };
  }

  throw new Error('不支持的地图格式（请导入本编辑器 JSON 或 Tiled .json/.tmj）');
}

export function loadSavedMaps(): MapDocument[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMapToStorage(doc: MapDocument): MapDocument[] {
  const list = loadSavedMaps();
  const idx = list.findIndex((m) => m.id === doc.id);
  const copy: MapDocument = JSON.parse(JSON.stringify(doc));
  if (idx >= 0) {
    list[idx] = copy;
  } else {
    list.unshift(copy);
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  pushMapToCloud(copy);
  return list;
}

export function deleteSavedMap(id: string): MapDocument[] {
  const list = loadSavedMaps().filter((m) => m.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  deleteMapFromCloud(id);
  return list;
}
