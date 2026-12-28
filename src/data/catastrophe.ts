import type { EnemyAffixId, GearTier, MapDocument, SpawnKind } from './mapCatalog';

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

/** 默认线性灾变地图（v2 触发器结构，三段不同风景与战术掩体线）。 */
export function createDefaultCatastropheMap(): MapDocument {
  const cols = 96;
  const rows = 36;
  const tileSize = 64;
  const ground: string[] = [];
  const wallGrid: number[] = [];

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (x < 32) {
        // 区域1：荒野检查站
        if (y >= 15 && y <= 20) {
          ground.push(y === 17 || y === 18 ? 'tile_asphalt_line_h' : 'tile_asphalt');
        } else if (y === 14 || y === 21) {
          ground.push('tile_curb_dirt');
        } else if ((x + y) % 11 === 0) {
          ground.push('tile_wasteland_grass');
        } else if ((x * 3 + y * 5) % 13 === 0) {
          ground.push('tile_wasteland_dirt_dry');
        } else {
          ground.push('tile_wasteland_dirt');
        }
      } else if (x < 64) {
        // 区域2：废墟中心广场
        const inCore = x >= 41 && x <= 54 && y >= 11 && y <= 24;
        const inPath = y >= 15 && y <= 20;
        if (inCore) {
          ground.push((x === 41 || x === 54 || y === 11 || y === 24) ? 'tile_concrete_weathered' : 'tile_concrete_dark');
        } else if (inPath) {
          ground.push('tile_concrete_weathered');
        } else if ((x + y * 2) % 9 === 0) {
          ground.push('tile_dirt_gravel');
        } else {
          ground.push('tile_concrete_cracked');
        }
      } else {
        // 区域3：工业厂房仓库
        const inBossArena = x >= 76 && x <= 90 && y >= 11 && y <= 24;
        const onHazardRing =
          (inBossArena && (x === 76 || x === 90 || y === 11 || y === 24)) ||
          (x >= 65 && x <= 75 && (y === 14 || y === 21));
        if (onHazardRing) {
          ground.push('tile_warehouse_hazard');
        } else if (inBossArena && x >= 80 && x <= 86 && y >= 15 && y <= 20) {
          ground.push('tile_metal_grate');
        } else if (x >= 72 && x <= 74 && y >= 4 && y <= 31) {
          ground.push('tile_concrete_dark');
        } else {
          ground.push('tile_warehouse_floor');
        }
      }
      const border = x === 0 || y === 0 || x === cols - 1 || y === rows - 1;
      const divider = (x === 32 || x === 64) && (y < 14 || y >= 22);
      wallGrid.push(border || divider ? 3 : 0);
    }
  }

  const catastrophe: CatastropheDefinition = {
    version: 2,
    initialStageName: '荒野检查站',
    initialObjective: '靠近入口终端按 E，启动检查站清剿波次',
    gates: [
      { id: 'entry_gate', name: '入口闸门', x: 2048, y: 896, w: 64, h: 512, initiallyOpen: false },
      { id: 'factory_gate', name: '厂房闸门', x: 4096, y: 896, w: 64, h: 512, initiallyOpen: false },
    ],
    consoles: [
      { id: 'entry_console', name: '入口清剿终端', x: 600, y: 1152, radius: 115 },
      { id: 'entry_shop', name: '入口补给站', x: 1856, y: 928, radius: 115, shop: true },
      { id: 'square_console', name: '广场防守终端', x: 2944, y: 1152, radius: 115 },
      { id: 'square_shop', name: '厂房前补给站', x: 3904, y: 928, radius: 115, shop: true },
    ],
    spawnPresets: [
      {
        id: 'preset_checkpoint_mixed',
        name: '检查站混合杂兵',
        pool: [
          { id: 'pr_1', kind: 'militia_pipe', level: 1, weight: 45, hpOverride: 70, armorOverride: 0, damageOverride: 9 },
          { id: 'pr_2', kind: 'militia_bat', level: 1, weight: 35, hpOverride: 80, armorOverride: 0, damageOverride: 10 },
          { id: 'pr_3', kind: 'scavenger', level: 1, weight: 20, hpOverride: 90, armorOverride: 25, damageOverride: 9 },
        ],
      },
      {
        id: 'preset_plaza_horde',
        name: '广场防守混合群',
        pool: [
          { id: 'ph_1', kind: 'militia_pipe', level: 2, weight: 30, hpOverride: 95, armorOverride: 30, damageOverride: 11 },
          { id: 'ph_2', kind: 'militia_bat', level: 2, weight: 25, hpOverride: 105, armorOverride: 35, damageOverride: 12 },
          { id: 'ph_3', kind: 'scavenger', level: 1, weight: 20, hpOverride: 90, armorOverride: 30, damageOverride: 10 },
          { id: 'ph_4', kind: 'scavenger', level: 3, weight: 15, hpOverride: 130, armorOverride: 65, damageOverride: 13 },
          { id: 'ph_5', kind: 'mercenary', level: 2, weight: 10, hpOverride: 135, armorOverride: 80, damageOverride: 12 },
        ],
      },
    ],
    triggers: [
      {
        id: 'tr_entry_wave1',
        name: '01 · 入口第一波',
        enabled: true,
        loop: false,
        matchMode: 'all',
        conditions: [{ id: 'c_ew1', type: 'console_interact', consoleId: 'entry_console' }],
        effects: [
          { id: 'e_ew1_obj', type: 'set_objective', stageName: '荒野检查站', objective: '清除第一波袭击者（共两波）' },
          {
            id: 'e_ew1_sp',
            type: 'spawn_wave',
            name: '检查站第一波',
            presetId: 'preset_checkpoint_mixed',
            pool: [
              { id: 'w1_1', kind: 'militia_pipe', level: 1, weight: 50, hpOverride: 70, armorOverride: 0, damageOverride: 9 },
              { id: 'w1_2', kind: 'scavenger', level: 1, weight: 30, hpOverride: 90, armorOverride: 20, damageOverride: 9 },
              { id: 'w1_3', kind: 'scavenger', level: 2, weight: 20, hpOverride: 110, armorOverride: 45, damageOverride: 11 },
            ],
            points: [{ x: 1536, y: 540 }, { x: 1664, y: 1760 }],
            pickMode: 'round_robin',
            count: 6,
            intervalMs: 950,
            maxAlive: 3,
          },
        ],
      },
      {
        id: 'tr_entry_wave2',
        name: '02 · 入口第二波(含精英)',
        enabled: true,
        loop: false,
        matchMode: 'all',
        conditions: [{ id: 'c_ew2', type: 'wave_cleared', triggerId: 'tr_entry_wave1' }],
        effects: [
          { id: 'e_ew2_obj', type: 'set_objective', objective: '清除最后一波检查站敌人' },
          {
            id: 'e_ew2_sp',
            type: 'spawn_wave',
            name: '检查站第二波',
            pool: [
              { id: 'w2_1', kind: 'militia_bat', level: 1, weight: 35, hpOverride: 80, armorOverride: 0, damageOverride: 10 },
              { id: 'w2_2', kind: 'scavenger', level: 1, weight: 25, hpOverride: 90, armorOverride: 25, damageOverride: 10 },
              { id: 'w2_3', kind: 'scavenger', level: 3, weight: 25, hpOverride: 130, armorOverride: 60, damageOverride: 12 },
              { id: 'w2_4', kind: 'mercenary', level: 2, weight: 15, hpOverride: 140, armorOverride: 80, damageOverride: 13 },
            ],
            points: [{ x: 1536, y: 540 }, { x: 1664, y: 1760 }, { x: 1792, y: 1152 }],
            pickMode: 'random',
            count: 9,
            intervalMs: 850,
            maxAlive: 5,
          },
        ],
      },
      {
        id: 'tr_entry_clear',
        name: '03 · 检查站清场开闸',
        enabled: true,
        loop: false,
        matchMode: 'all',
        conditions: [{ id: 'c_ec', type: 'wave_cleared', triggerId: 'tr_entry_wave2' }],
        effects: [
          { id: 'e_ec_g', type: 'open_gate', gateId: 'entry_gate' },
          { id: 'e_ec_s', type: 'enable_shop', consoleId: 'entry_shop', enabled: true },
          { id: 'e_ec_o', type: 'set_objective', objective: '检查站已清场，可前往补给站整备，再向东进入广场' },
        ],
      },
      {
        id: 'tr_enter_square',
        name: '04 · 进入废墟广场',
        enabled: true,
        loop: false,
        matchMode: 'all',
        conditions: [{ id: 'c_esq', type: 'region_enter', regionName: '广场入口', rect: { x: 2176, y: 896, w: 384, h: 512 } }],
        effects: [
          { id: 'e_esq_o', type: 'set_objective', stageName: '废墟中心广场', objective: '靠近广场终端按 E，坚守 90 秒' },
          { id: 'e_esq_a', type: 'activate_trigger', triggerId: 'tr_square_start' },
        ],
      },
      {
        id: 'tr_square_start',
        name: '05 · 启动广场90秒防守',
        enabled: false,
        loop: false,
        matchMode: 'all',
        conditions: [{ id: 'c_sqs', type: 'console_interact', consoleId: 'square_console' }],
        effects: [
          { id: 'e_sqs_g', type: 'close_gate', gateId: 'entry_gate' },
          { id: 'e_sqs_t', type: 'start_timer', timerId: 'square_defense', label: '广场防守', durationMs: 90000 },
          { id: 'e_sqs_o', type: 'set_objective', objective: '坚守广场 90 秒，消灭持续涌来的增援' },
          {
            id: 'e_sqs_sp',
            type: 'spawn_wave',
            name: '广场无限增援',
            presetId: 'preset_plaza_horde',
            pool: [
              { id: 'sq_1', kind: 'militia_pipe', level: 2, weight: 35, hpOverride: 95, armorOverride: 30, damageOverride: 11 },
              { id: 'sq_2', kind: 'scavenger', level: 2, weight: 30, hpOverride: 110, armorOverride: 45, damageOverride: 11 },
              { id: 'sq_3', kind: 'mercenary', level: 2, weight: 20, hpOverride: 135, armorOverride: 80, damageOverride: 12 },
              { id: 'sq_4', kind: 'heavy_gunner', level: 3, weight: 15, hpOverride: 190, armorOverride: 120, damageOverride: 14 },
            ],
            points: [{ x: 2944, y: 384 }, { x: 3456, y: 1920 }, { x: 3840, y: 1152 }],
            pickMode: 'random',
            count: 0,
            intervalMs: 1800,
            maxAlive: 8,
          },
        ],
      },
      {
        id: 'tr_square_timer_done',
        name: '06 · 防守时间到停刷',
        enabled: true,
        loop: false,
        matchMode: 'all',
        conditions: [{ id: 'c_sqd', type: 'timer_done', timerId: 'square_defense' }],
        effects: [
          { id: 'e_sqd_stop', type: 'stop_wave', triggerId: 'tr_square_start' },
          { id: 'e_sqd_o', type: 'set_objective', objective: '增援已停止，清理广场剩余敌人' },
        ],
      },
      {
        id: 'tr_square_clear',
        name: '07 · 广场清场开厂房门',
        enabled: true,
        loop: false,
        matchMode: 'all',
        conditions: [{ id: 'c_sqc', type: 'wave_cleared', triggerId: 'tr_square_start' }],
        effects: [
          { id: 'e_sqc_g1', type: 'open_gate', gateId: 'entry_gate' },
          { id: 'e_sqc_g2', type: 'open_gate', gateId: 'factory_gate' },
          { id: 'e_sqc_s', type: 'enable_shop', consoleId: 'square_shop', enabled: true },
          { id: 'e_sqc_o', type: 'set_objective', objective: '广场已清场，补给站已开放，向东进入厂房决战！' },
        ],
      },
      {
        id: 'tr_factory_boss',
        name: '08 · 厂房首领决战',
        enabled: true,
        loop: false,
        matchMode: 'all',
        conditions: [{ id: 'c_fb', type: 'region_enter', regionName: '厂房决战区', rect: { x: 4224, y: 896, w: 384, h: 512 } }],
        effects: [
          { id: 'e_fb_g', type: 'close_gate', gateId: 'factory_gate' },
          { id: 'e_fb_o', type: 'set_objective', stageName: '工业厂房仓库', objective: '击败装甲掠夺首领及其护卫！' },
          {
            id: 'e_fb_sp1',
            type: 'spawn_wave',
            name: '首领本体',
            pool: [
              { id: 'fb_chief', kind: 'raider_chief', level: 2, weight: 100, hpOverride: 1600, armorOverride: 240, damageOverride: 28, scaleOverride: 1.25 },
            ],
            points: [{ x: 5632, y: 1152 }],
            pickMode: 'round_robin',
            count: 1,
            intervalMs: 1000,
            maxAlive: 1,
          },
          {
            id: 'e_fb_sp2',
            type: 'spawn_wave',
            name: '厂房护卫',
            pool: [
              { id: 'fb_g1', kind: 'heavy_gunner', level: 3, weight: 50, hpOverride: 180, armorOverride: 140, damageOverride: 14 },
              { id: 'fb_g2', kind: 'mercenary', level: 2, weight: 50, hpOverride: 160, armorOverride: 100, damageOverride: 14 },
            ],
            points: [{ x: 5248, y: 576 }, { x: 5376, y: 1728 }],
            pickMode: 'round_robin',
            count: 4,
            intervalMs: 2000,
            maxAlive: 4,
          },
        ],
      },
      {
        id: 'tr_victory',
        name: '09 · 击败首领胜利结算',
        enabled: true,
        loop: false,
        matchMode: 'all',
        conditions: [{ id: 'c_vic', type: 'wave_cleared', triggerId: 'tr_factory_boss' }],
        effects: [{ id: 'e_vic', type: 'victory' }],
      },
    ],
  };

  const props: MapDocument['props'] = [
    // 区域1：荒野检查站
    { id: 'entry_truck_n', key: 'prop_truck_military_side', x: 1088, y: 740, hitboxW: 226, hitboxH: 62 },
    { id: 'entry_truck_v', key: 'prop_truck_military_front', x: 1480, y: 1580, hitboxW: 88, hitboxH: 204 },
    { id: 'entry_cover_car', key: 'prop_car_sedan_h', x: 1120, y: 1480, hitboxW: 152, hitboxH: 38 },
    { id: 'entry_sb_l', key: 'prop_sandbag_corner', x: 820, y: 920, hitboxW: 84, hitboxH: 38 },
    { id: 'entry_sb_r', key: 'prop_sandbag_corner_front', x: 820, y: 1380, hitboxW: 84, hitboxH: 38 },
    { id: 'entry_sb_v1', key: 'prop_sandbag_h_side', x: 1340, y: 960, hitboxW: 32, hitboxH: 106 },
    { id: 'entry_sb_v2', key: 'prop_sandbag_h_side', x: 1340, y: 1340, hitboxW: 32, hitboxH: 106 },
    { id: 'entry_bar_1', key: 'prop_barrier_hazard', x: 960, y: 1152, hitboxW: 96, hitboxH: 28 },
    { id: 'entry_bar_2', key: 'prop_barrier_concrete', x: 1620, y: 980, hitboxW: 92, hitboxH: 26 },
    { id: 'entry_wire_1', key: 'prop_barbed_wire', x: 1220, y: 560, hitboxW: 106, hitboxH: 24, isLowCover: true },
    { id: 'entry_wire_2', key: 'prop_barbed_wire', x: 1220, y: 1740, hitboxW: 106, hitboxH: 24, isLowCover: true },
    { id: 'entry_barrel_1', key: 'prop_barrel_red', x: 1460, y: 1040, hitboxW: 32, hitboxH: 24 },
    { id: 'entry_barrel_2', key: 'prop_barrel_red', x: 1460, y: 1270, hitboxW: 32, hitboxH: 24 },
    { id: 'entry_bush_1', key: 'prop_bush_dead', x: 520, y: 680, hitboxW: 0, hitboxH: 0, isGround: true },
    { id: 'entry_bush_2', key: 'prop_bush_dead', x: 640, y: 1620, hitboxW: 0, hitboxH: 0, isGround: true },
    { id: 'entry_rubble_1', key: 'prop_rubble_bricks', x: 920, y: 620, hitboxW: 0, hitboxH: 0, isGround: true },
    { id: 'entry_rubble_2', key: 'prop_rubble_mixed', x: 1780, y: 1520, hitboxW: 0, hitboxH: 0, isGround: true },
    // 区域2：废墟中心广场
    { id: 'sq_gen', key: 'prop_generator', x: 3120, y: 820, hitboxW: 72, hitboxH: 58 },
    { id: 'sq_truck', key: 'prop_truck_military_side', x: 3328, y: 1560, hitboxW: 226, hitboxH: 62 },
    { id: 'sq_car_v', key: 'prop_car_sedan_v', x: 2660, y: 760, hitboxW: 78, hitboxH: 76 },
    { id: 'sq_car_h', key: 'prop_car_sedan_h', x: 3640, y: 820, hitboxW: 152, hitboxH: 38 },
    { id: 'sq_sb_n', key: 'prop_sandbag_stack', x: 2944, y: 920, hitboxW: 126, hitboxH: 48, isLowCover: true },
    { id: 'sq_sb_s', key: 'prop_sandbag_stack', x: 2944, y: 1384, hitboxW: 126, hitboxH: 48, isLowCover: true },
    { id: 'sq_sb_w', key: 'prop_sandbag_h_side', x: 2740, y: 1152, hitboxW: 32, hitboxH: 106 },
    { id: 'sq_sb_e', key: 'prop_sandbag_h_side', x: 3160, y: 1152, hitboxW: 32, hitboxH: 106 },
    { id: 'sq_planter_n', key: 'prop_planter', x: 3420, y: 620, hitboxW: 162, hitboxH: 32, isLowCover: true },
    { id: 'sq_tire_1', key: 'prop_tire_stack_h', x: 3480, y: 1120, hitboxW: 116, hitboxH: 36, isLowCover: true },
    { id: 'sq_striped_1', key: 'prop_barrier_striped_h', x: 2560, y: 1460, hitboxW: 128, hitboxH: 24, isLowCover: true },
    { id: 'sq_barrel_1', key: 'prop_barrel_red', x: 3280, y: 1020, hitboxW: 32, hitboxH: 24 },
    { id: 'sq_barrel_2', key: 'prop_barrel_red', x: 3600, y: 1340, hitboxW: 32, hitboxH: 24 },
    { id: 'sq_rubble_1', key: 'prop_concrete_rubble', x: 2420, y: 580, hitboxW: 0, hitboxH: 0, isGround: true },
    { id: 'sq_rubble_2', key: 'prop_machinery_rubble', x: 3820, y: 1680, hitboxW: 0, hitboxH: 0, isGround: true },
    // 区域3：工业厂房仓库
    { id: 'fac_shelf_f1', key: 'prop_warehouse_shelf_front', x: 4860, y: 680, hitboxW: 118, hitboxH: 54 },
    { id: 'fac_shelf_f2', key: 'prop_warehouse_shelf_front', x: 4860, y: 1620, hitboxW: 118, hitboxH: 54 },
    { id: 'fac_shelf_v1', key: 'prop_warehouse_shelf_side', x: 5120, y: 860, hitboxW: 44, hitboxH: 148 },
    { id: 'fac_shelf_v2', key: 'prop_warehouse_shelf_side', x: 5120, y: 1440, hitboxW: 44, hitboxH: 148 },
    { id: 'fac_shelf_v3', key: 'prop_warehouse_shelf_side', x: 5500, y: 820, hitboxW: 44, hitboxH: 148 },
    { id: 'fac_shelf_v4', key: 'prop_warehouse_shelf_side', x: 5500, y: 1480, hitboxW: 44, hitboxH: 148 },
    { id: 'fac_elec_1', key: 'prop_electrical_cabinet_front', x: 4520, y: 740, hitboxW: 42, hitboxH: 62 },
    { id: 'fac_elec_2', key: 'prop_electrical_cabinet_side', x: 4520, y: 1560, hitboxW: 38, hitboxH: 62 },
    { id: 'fac_forklift', key: 'prop_forklift_h', x: 4720, y: 1152, hitboxW: 144, hitboxH: 40 },
    { id: 'fac_conveyor', key: 'prop_conveyor_h', x: 5310, y: 480, hitboxW: 144, hitboxH: 24 },
    { id: 'fac_pipe', key: 'prop_pipe_bundle_h', x: 5310, y: 1820, hitboxW: 126, hitboxH: 22 },
    { id: 'fac_crates', key: 'prop_pallet_crates', x: 5860, y: 920, hitboxW: 74, hitboxH: 38 },
    { id: 'fac_cluster', key: 'prop_barrel_cluster', x: 5860, y: 1380, hitboxW: 62, hitboxH: 60 },
    { id: 'fac_barrel_1', key: 'prop_barrel_red', x: 5280, y: 1020, hitboxW: 32, hitboxH: 24 },
    { id: 'fac_barrel_2', key: 'prop_barrel_red', x: 5280, y: 1280, hitboxW: 32, hitboxH: 24 },
    { id: 'fac_barrel_3', key: 'prop_barrel_red', x: 5720, y: 1152, hitboxW: 32, hitboxH: 24 },
  ];

  return {
    version: 1,
    id: 'catastrophe_abandoned_factory',
    name: '灾变 · 废弃工厂',
    mode: 'map',
    cols,
    rows,
    tileSize,
    ground,
    wallGrid,
    walls: [],
    doors: [],
    props,
    colliders: [],
    containers: [],
    spawns: [{ id: 'cat_player', kind: 'player_spawn', x: 320, y: 1152 }],
    extracts: [],
    catastrophe,
  };
}
