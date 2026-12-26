import type { MapDocument, PrefabMeta } from '@/data/mapCatalog';

export const DEFAULT_PREFAB_META: PrefabMeta = {
  zoneBias: 'any',
  weight: 2,
  minCount: 0,
  maxCount: 2,
  allowInRandomPool: true,
};

const BUILTIN_PREFAB_IDS = new Set([
  'prefab_logistics_hub',
  'prefab_tech_campus',
  'prefab_military_fortress',
  'prefab_industrial_factory',
  'prefab_ruined_block',
  'prefab_road_checkpoint',
]);

const prefabModules = import.meta.glob<MapDocument>('./prefabs/*.json', {
  eager: true,
  import: 'default',
});

function cloneDoc(doc: MapDocument): MapDocument {
  return JSON.parse(JSON.stringify(doc)) as MapDocument;
}

const builtinOrder = [
  'prefab_logistics_hub',
  'prefab_tech_campus',
  'prefab_military_fortress',
  'prefab_industrial_factory',
  'prefab_ruined_block',
  'prefab_road_checkpoint',
];

const cachedPrefabs: MapDocument[] = Object.values(prefabModules)
  .map((doc) => ({
    ...cloneDoc(doc),
    prefabMeta: { ...DEFAULT_PREFAB_META, ...doc.prefabMeta },
  }))
  .sort((a, b) => {
    const ia = builtinOrder.indexOf(a.id);
    const ib = builtinOrder.indexOf(b.id);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.name.localeCompare(b.name, 'zh-CN');
  });

export interface PrefabDatabaseEntry {
  doc: MapDocument;
  source: 'builtin' | 'custom';
}

export function getBuiltinPrefabs(): MapDocument[] {
  return cachedPrefabs.filter((d) => BUILTIN_PREFAB_IDS.has(d.id)).map(cloneDoc);
}

export function getMergedPrefabDatabase(): PrefabDatabaseEntry[] {
  return cachedPrefabs.map((doc) => ({
    doc: cloneDoc(doc),
    source: BUILTIN_PREFAB_IDS.has(doc.id) ? 'builtin' : 'custom',
  }));
}

export async function savePrefabToSource(doc: MapDocument): Promise<{
  ok: boolean;
  entries: PrefabDatabaseEntry[];
  error?: string;
}> {
  const normalized: MapDocument = {
    ...cloneDoc(doc),
    mode: 'prefab',
    prefabMeta: { ...DEFAULT_PREFAB_META, ...doc.prefabMeta },
  };
  const idx = cachedPrefabs.findIndex((p) => p.id === normalized.id);
  if (idx >= 0) {
    cachedPrefabs[idx] = normalized;
  } else {
    cachedPrefabs.push(normalized);
  }

  try {
    const res = await fetch('/__dev/save-prefab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(normalized),
    });
    if (!res.ok) {
      const txt = await res.text();
      return { ok: false, entries: getMergedPrefabDatabase(), error: txt || `HTTP ${res.status}` };
    }
    return { ok: true, entries: getMergedPrefabDatabase() };
  } catch (err) {
    return { ok: false, entries: getMergedPrefabDatabase(), error: String(err) };
  }
}

export async function deletePrefabFromSource(id: string): Promise<{
  ok: boolean;
  entries: PrefabDatabaseEntry[];
  error?: string;
}> {
  const idx = cachedPrefabs.findIndex((p) => p.id === id);
  if (idx >= 0) {
    cachedPrefabs.splice(idx, 1);
  }
  try {
    const res = await fetch('/__dev/delete-prefab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    if (!res.ok) {
      const txt = await res.text();
      return { ok: false, entries: getMergedPrefabDatabase(), error: txt || `HTTP ${res.status}` };
    }
    return { ok: true, entries: getMergedPrefabDatabase() };
  } catch (err) {
    return { ok: false, entries: getMergedPrefabDatabase(), error: String(err) };
  }
}

export function getRandomPoolPrefabs(): MapDocument[] {
  return cachedPrefabs
    .filter((d) => d.prefabMeta?.allowInRandomPool !== false)
    .map(cloneDoc);
}
