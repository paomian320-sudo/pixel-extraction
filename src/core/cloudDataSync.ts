import { configKey, publications, salvageAid, scrapyardZombieSweep, problem, type Mission } from '@/data/missions';
import { applyRuntimeConfigBundle, type RuntimeConfigBundle } from '@/config/runtimeConfig';
import type { MapDocument } from '@/data/mapCatalog';

const MAPS_STORAGE_KEY = 'zero_sector_custom_maps_v1';
const FACTIONS_STORAGE_KEY = 'zero_sector_global_factions_v1';
const TOKEN_KEY = 'pixel_ext_auth_token';

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem(TOKEN_KEY) || '';
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

function readLocalMaps(): MapDocument[] {
  try {
    const raw = localStorage.getItem(MAPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * 从后端 SQLite 拉取所有公共/自己的蓝图、自定义地图、触发器地图及游戏配置：
 * - 云端有的覆盖到本地缓存
 * - 若已登录且本地还有未入库的旧地图，自动上传合并到 SQLite（避免旧数据丢失）
 */
export async function hydrateCloudData(): Promise<void> {
  try {
    const [mapsRes, cfgRes] = await Promise.all([
      fetch('/api/maps', { headers: getAuthHeaders() }),
      fetch('/api/configs'),
    ]);

    if (mapsRes.ok) {
      const payload = (await mapsRes.json()) as { maps?: MapDocument[] };
      const cloudMaps = Array.isArray(payload.maps) ? payload.maps : [];
      const cloudIds = new Set(cloudMaps.map((m) => m.id));
      const localMaps = readLocalMaps();
      const localOnly = localMaps.filter((m) => m && typeof m.id === 'string' && !cloudIds.has(m.id));

      const merged = [...cloudMaps, ...localOnly];
      localStorage.setItem(MAPS_STORAGE_KEY, JSON.stringify(merged));

      // 自动把历史本地地图上传到数据库
      if (localOnly.length > 0 && localStorage.getItem(TOKEN_KEY)) {
        void fetch('/api/maps/sync', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({ maps: localOnly }),
        }).catch(() => {
          // ignore network errors
        });
      }
    }

    if (cfgRes.ok) {
      const payload = (await cfgRes.json()) as { configs?: Record<string, unknown> };
      const configs = payload.configs ?? {};
      const published = Object.entries(configs).flatMap(([key, data]) => {
        if (!key.startsWith('mission_')) return [];
        try {
          const mission = data as Mission;
          return configKey(mission.id) === key && !problem(mission) ? [mission] : [];
        } catch { return []; }
      });
      const defaults = [salvageAid, scrapyardZombieSweep];
      const missingDefaults = defaults.filter(def => !published.some(m => m.id === def.id));
      publications.value = [...missingDefaults, ...published];
      if (configs.runtime_config && typeof configs.runtime_config === 'object') {
        applyRuntimeConfigBundle(configs.runtime_config as Partial<RuntimeConfigBundle>);
      }
      if (Array.isArray(configs.factions) && configs.factions.length > 0) {
        localStorage.setItem(FACTIONS_STORAGE_KEY, JSON.stringify(configs.factions));
      }
    }
  } catch {
    // 离线或后端未启动时自动回退到本地缓存
  }
}

export function pushMapToCloud(doc: MapDocument): void {
  if (!localStorage.getItem(TOKEN_KEY)) return;
  void fetch(`/api/maps/${encodeURIComponent(doc.id)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify({ map: doc }),
  }).catch(() => {
    // ignore offline error
  });
}

export function deleteMapFromCloud(id: string): void {
  if (!localStorage.getItem(TOKEN_KEY)) return;
  void fetch(`/api/maps/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  }).catch(() => {
    // ignore offline error
  });
}

export async function pushConfigToCloud(
  key: string,
  data: unknown
): Promise<{ ok: boolean; error?: string }> {
  if (!localStorage.getItem(TOKEN_KEY)) {
    return { ok: false, error: '未登录管理员账号' };
  }
  try {
    const res = await fetch(`/api/admin/configs/${encodeURIComponent(key)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ data }),
    });
    if (!res.ok) {
      const text = await res.text();
      return { ok: false, error: text || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function deleteConfigFromCloud(key: string): Promise<{ ok: boolean; error?: string }> {
  if (!localStorage.getItem(TOKEN_KEY)) {
    return { ok: false, error: '未登录管理员账号' };
  }
  try {
    const res = await fetch(`/api/admin/configs/${encodeURIComponent(key)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      const text = await res.text();
      return { ok: false, error: text || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
