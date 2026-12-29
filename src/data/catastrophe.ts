import type { EnemyAffixId } from './enemyAffixes';
import type { GearTier } from './armor';
import type { MapDocument, SpawnKind } from './mapCatalog';

export interface CatastropheRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CatastrophePoint {
  x: number;
  y: number;
}

export interface CatastropheGate extends CatastropheRect {
  id: string;
  name: string;
  initiallyOpen: boolean;
}

export interface CatastropheConsole {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  shop?: boolean;
}

/** 刷怪权重池条目：同兵种不同等级可重复添加。 */
export interface CatastropheSpawnEntry {
  id: string;
  kind: Exclude<SpawnKind, 'player_spawn'>;
  level: GearTier;
  weight: number;
  hpOverride?: number;
  armorOverride?: number;
  damageOverride?: number;
  scaleOverride?: number;
  affixes?: EnemyAffixId[];
}

/** 可复用的刷怪组模板，既可被触发器引用也可复制为内联编辑。 */
export interface CatastropheSpawnPreset {
  id: string;
  name: string;
  pool: CatastropheSpawnEntry[];
}

export type CatastropheCondition =
  | { id: string; type: 'on_activate' }
  | { id: string; type: 'region_enter'; regionName: string; rect: CatastropheRect }
  | { id: string; type: 'console_interact'; consoleId: string }
  | { id: string; type: 'wave_cleared'; triggerId: string }
  | { id: string; type: 'timer_done'; timerId: string }
  | { id: string; type: 'elapsed_sec'; seconds: number };

export interface CatastropheSpawnWaveEffect {
  id: string;
  type: 'spawn_wave';
  /** 刷怪组显示名 */
  name: string;
  /** 可选引用共享刷怪组预设 ID；为空则使用内联 pool */
  presetId?: string;
  /** 内联刷怪权重池（支持同怪不同等级重复添加） */
  pool: CatastropheSpawnEntry[];
  /** 地图上的出生点坐标列表 */
  points: CatastrophePoint[];
  /** 轮流 / 随机选点 */
  pickMode: 'round_robin' | 'random';
  /** 总刷怪数量，0 表示持续增援直到 stop_wave / 禁用触发器 */
  count: number;
  intervalMs: number;
  maxAlive: number;
}

export type CatastropheEffect =
  | CatastropheSpawnWaveEffect
  | { id: string; type: 'stop_wave'; triggerId?: string }
  | { id: string; type: 'open_gate'; gateId: string }
  | { id: string; type: 'close_gate'; gateId: string }
  | { id: string; type: 'enable_shop'; consoleId: string; enabled: boolean }
  | { id: string; type: 'activate_trigger'; triggerId: string }
  | { id: string; type: 'deactivate_trigger'; triggerId: string }
  | { id: string; type: 'start_timer'; timerId: string; label?: string; durationMs: number }
  | { id: string; type: 'set_objective'; stageName?: string; objective: string }
  | { id: string; type: 'victory' };

export interface CatastropheTriggerItem {
  id: string;
  name: string;
  enabled: boolean;
  loop: boolean;
  matchMode: 'all' | 'any';
  conditions: CatastropheCondition[];
  effects: CatastropheEffect[];
}

export interface CatastropheDefinition {
  version: 2;
  initialStageName: string;
  initialObjective: string;
  gates: CatastropheGate[];
  consoles: CatastropheConsole[];
  spawnPresets: CatastropheSpawnPreset[];
  triggers: CatastropheTriggerItem[];
}

export function validateCatastropheDefinition(raw: unknown): asserts raw is CatastropheDefinition {
  const fail = (message: string): never => {
    throw new Error(`灾变触发器配置无效：${message}`);
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('需要对象');
  const def = raw as Record<string, unknown>;
  if (def.version !== 2) fail('请使用新版 Trigger (v2) 格式配置（可点击「加载默认灾变图」重建）');
  if (!Array.isArray(def.gates)) fail('gates 必须为数组');
  if (!Array.isArray(def.consoles)) fail('consoles 必须为数组');
  if (!Array.isArray(def.spawnPresets)) fail('spawnPresets 必须为数组');
  if (!Array.isArray(def.triggers)) fail('triggers 必须为数组');

  const gateIds = new Set<string>();
  for (const g of def.gates as CatastropheGate[]) {
    if (!g?.id) fail('闸门缺少 ID');
    gateIds.add(g.id);
  }
  const consoleIds = new Set<string>();
  for (const c of def.consoles as CatastropheConsole[]) {
    if (!c?.id) fail('交互台缺少 ID');
    consoleIds.add(c.id);
  }
  const triggerIds = new Set<string>();
  for (const t of def.triggers as CatastropheTriggerItem[]) {
    if (!t?.id) fail('触发器缺少 ID');
    if (triggerIds.has(t.id)) fail(`触发器 ID 重复: ${t.id}`);
    triggerIds.add(t.id);
  }
  const timerIds = new Set<string>();
  for (const t of def.triggers as CatastropheTriggerItem[]) {
    for (const ef of t.effects ?? []) {
      if (ef.type === 'start_timer' && ef.timerId) timerIds.add(ef.timerId);
    }
  }
  for (const t of def.triggers as CatastropheTriggerItem[]) {
    for (const cond of t.conditions ?? []) {
      if (cond.type === 'console_interact' && !consoleIds.has(cond.consoleId)) {
        fail(`触发器「${t.name}」引用了不存在的交互台: ${cond.consoleId}`);
      }
      if (cond.type === 'wave_cleared' && !triggerIds.has(cond.triggerId)) {
        fail(`触发器「${t.name}」引用了不存在的波次触发器: ${cond.triggerId}`);
      }
      if (cond.type === 'timer_done' && !timerIds.has(cond.timerId)) {
        fail(`触发器「${t.name}」引用了不存在的计时器: ${cond.timerId}`);
      }
    }
    for (const ef of t.effects ?? []) {
      if ((ef.type === 'open_gate' || ef.type === 'close_gate') && !gateIds.has(ef.gateId)) {
        fail(`触发器「${t.name}」引用了不存在的闸门: ${ef.gateId}`);
      }
      if (ef.type === 'enable_shop' && !consoleIds.has(ef.consoleId)) {
        fail(`触发器「${t.name}」引用了不存在的补给站: ${ef.consoleId}`);
      }
      if ((ef.type === 'activate_trigger' || ef.type === 'deactivate_trigger') && !triggerIds.has(ef.triggerId)) {
        fail(`触发器「${t.name}」引用了不存在的目标触发器: ${ef.triggerId}`);
      }
    }
  }
}

export function createCatastropheId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/** 默认货运站关卡。坐标以地块中心编排，闸门和触发区以地块边界编排。 */
export function createDefaultCatastropheMap(): MapDocument {
  const cols = 46;
  const rows = 24;
  const tileSize = 64;
  const point = (col: number, row: number) => ({ x: (col + 0.5) * tileSize, y: (row + 0.5) * tileSize });
  const rect = (col: number, row: number, width: number, height: number) => ({
    x: col * tileSize, y: row * tileSize, w: width * tileSize, h: height * tileSize,
  });
  const ground: string[] = [];
  const wallGrid: number[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      let tile = 'tile_concrete_weathered';
      if (row <= 2) tile = 'tile_metal_grate';
      else if (row === 3) tile = 'tile_warehouse_hazard';
      else if (row <= 7) tile = 'tile_warehouse_floor';
      else if (col < 13) tile = row === 12 ? 'tile_asphalt_line_h' : 'tile_asphalt';
      else if (row >= 17 && col <= 35) tile = 'tile_warehouse_floor';
      else if (col >= 37) tile = 'tile_metal_grate';
      else if (row === 12 || row === 16) tile = 'tile_warehouse_hazard';
      ground.push(tile);
      const border = !col || !row || col === cols - 1 || row === rows - 1;
      const platform = row === 7 && (col < 37 || col > 40);
      const checkpoint = col === 13 && row > 7 && (row < 11 || row > 14);
      const workshop = row === 17 && col >= 20 && col <= 32;
      wallGrid.push(border || platform || checkpoint || workshop ? 3 : 0);
    }
  }

  const props: MapDocument['props'] = [];
  function prop(id: string, key: string, col: number, row: number, hitboxW: number, hitboxH: number) {
    props.push({ id, key, ...point(col, row), hitboxW, hitboxH, isGround: hitboxW === 0 });
  }
  // 集装箱车身和两端轮组沿轨道排列，西端车厢外侧留出登车通道。
  for (const col of [5, 10, 15, 20, 25]) {
    prop('wheels_w_' + col, 'prop_tire', col - 1, 2.5, 0, 0);
    prop('wheels_e_' + col, 'prop_tire', col + 1, 2.5, 0, 0);
    prop('wagon_' + col, col === 5 ? 'prop_container_red_h' : 'prop_container_green_h', col, 2, 160, 54);
  }
  prop('abandoned_truck', 'prop_truck_military_side', 8, 15, 226, 62);
  prop('post_cover', 'prop_sandbag_corner', 8, 10, 84, 38);
  prop('casings', 'prop_spent_shells', 9, 10.6, 0, 0);
  prop('forklift', 'prop_forklift_h', 21, 13, 144, 40);
  prop('yard_cargo', 'prop_container_red_h', 28, 10, 160, 54);
  prop('tracks', 'prop_tire_tracks', 24, 13, 0, 0);
  prop('shelf', 'prop_warehouse_shelf_front', 22, 20, 118, 54);
  prop('parts', 'prop_pipe_bundle_h', 30, 21, 126, 22);
  prop('generator', 'prop_generator', 41, 13, 72, 58);
  prop('switchgear', 'prop_electrical_cabinet_front', 42, 11, 42, 62);
  prop('platform_crates', 'prop_pallet_crates', 14, 5, 74, 38);
  prop('platform_cover', 'prop_pallet_crates', 24, 4, 74, 38);

  prop('repair_oil', 'prop_atmo_oil_puddle', 8.8, 15.6, 0, 0);
  prop('workshop_wires', 'prop_atmo_cable_bundle', 40.3, 13.4, 0, 0);
  prop('dock_papers', 'prop_atmo_paper_scraps', 14.9, 5.6, 0, 0);
  prop('checkpoint_cone', 'prop_atmo_traffic_cone', 9, 11, 0, 0);

  // 装卸坪的排水沟折入维修区，站台黄线沿登车方向延伸。
  for (let col = 20; col < 27; col++) {
    prop('yard_drain_' + col, 'prop_mod_drain_ew', col, 15, 0, 0);
  }
  prop('yard_drain_turn', 'prop_mod_drain_sw', 27, 15, 0, 0);
  prop('yard_drain_end', 'prop_mod_drain_n', 27, 16, 0, 0);
  for (let col = 6; col <= 13; col++) {
    prop('platform_line_' + col, 'prop_mod_stripe_ew', col, 3.7, 0, 0);
  }

  const triggers: CatastropheTriggerItem[] = [];
  function trigger(id: string, name: string, condition: CatastropheCondition, effects: CatastropheEffect[], enabled = false) {
    triggers.push({ id, name, enabled, loop: false, matchMode: 'all', conditions: [condition], effects });
  }
  const activate = (triggerId: string): CatastropheEffect => ({ id: 'enable_' + triggerId, type: 'activate_trigger', triggerId });
  const objective = (id: string, stageName: string, text: string): CatastropheEffect => ({
    id, type: 'set_objective', stageName, objective: text,
  });
  const wave = (id: string, name: string, points: CatastrophePoint[], count: number, maxAlive: number, intervalMs: number): CatastropheSpawnWaveEffect => ({
    id, name, type: 'spawn_wave', presetId: 'freight_raiders', pool: [], points, count, maxAlive, intervalMs, pickMode: 'round_robin',
  });
  trigger('checkpoint', '检查站遇袭', { id: 'arrival', type: 'on_activate' }, [
    wave('post_wave', '检查站巡逻队', [point(10, 11), point(11, 17)], 4, 2, 2000),
  ], true);
  trigger('clear_post', '清场开放货场', { id: 'post_clear', type: 'wave_cleared', triggerId: 'checkpoint' }, [
    { id: 'open_yard', type: 'open_gate', gateId: 'yard' },
    { id: 'supply_on', type: 'enable_shop', consoleId: 'supply', enabled: true },
    objective('route_hint', '停电的装卸场', '向东到配电间合闸。穿过叉车坪最快，南侧维修库可补给。'),
    activate('yard_patrol'), activate('power'),
  ], true);
  trigger('yard_patrol', '装卸坪巡逻队', { id: 'cross_post', type: 'region_enter', regionName: '货场', rect: rect(14, 8, 31, 15) }, [
    wave('yard_wave', '货场守卫', [point(34, 13), point(36, 18)], 6, 3, 3200),
  ]);
  trigger('power', '道岔恢复供电', { id: 'switch', type: 'console_interact', consoleId: 'switchgear' }, [
    { id: 'platform_open', type: 'open_gate', gateId: 'platform' },
    objective('return_hint', '货运站台', '北侧货运闸已开，沿站台向西返回红色尾车，启动装车口。'),
    activate('hold'),
  ]);
  trigger('hold', '启动装车口', { id: 'start_loading', type: 'console_interact', consoleId: 'loading' }, [
    objective('hold_hint', '守住装车口', '车门正在解锁。利用托盘掩护，留意东侧站台的追兵。'),
    { id: 'door_timer', type: 'start_timer', timerId: 'unlock', label: '车门解锁', durationMs: 35000 },
    wave('pursuit', '站台追兵', [point(26, 5), point(30, 4)], 8, 3, 4200),
    activate('unlock'),
  ]);
  trigger('unlock', '车门解锁', { id: 'unlocked', type: 'timer_done', timerId: 'unlock' }, [
    { id: 'end_pursuit', type: 'stop_wave', triggerId: 'hold' },
    objective('board_hint', '最后一班货运', '红色尾车已开门，靠近尾车按 E 登车撤离。'),
    activate('board'),
  ]);
  trigger('board', '登车撤离', { id: 'boarding', type: 'console_interact', consoleId: 'tail' }, [
    { id: 'depart', type: 'victory' },
  ]);
  return {
    version: 1, id: 'catastrophe_abandoned_factory', name: '灾变 · 最后一班货运', mode: 'map',
    cols, rows, tileSize, ground, wallGrid, props, walls: [], doors: [], colliders: [], extracts: [],
    containers: [], spawns: [{ id: 'cat_player', kind: 'player_spawn', ...point(5, 9) }],
    catastrophe: {
      version: 2, initialStageName: '失守的检查站', initialObjective: '清除东侧检查站巡逻队，打开货场入口。',
      gates: [
        { id: 'yard', name: '检查站闸门', ...rect(13, 11, 1, 4), initiallyOpen: false },
        { id: 'platform', name: '北侧货运闸', ...rect(37, 7, 4, 1), initiallyOpen: false },
      ],
      consoles: [
        { id: 'supply', name: '维修库补给机', ...point(26, 20), radius: 105, shop: true },
        { id: 'switchgear', name: '道岔配电台', ...point(40, 11), radius: 105 },
        { id: 'loading', name: '装车口控制台', ...point(10, 5), radius: 96 },
        { id: 'tail', name: '红色尾车踏板', ...point(5, 3.5), radius: 88 },
      ],
      spawnPresets: [{ id: 'freight_raiders', name: '货场袭击者', pool: [
        { id: 'pipe', kind: 'militia_pipe', level: 1, weight: 4, hpOverride: 70, damageOverride: 9 },
        { id: 'scav', kind: 'scavenger', level: 1, weight: 3, hpOverride: 90, damageOverride: 10 },
      ] }], triggers,
    },
  };
}
