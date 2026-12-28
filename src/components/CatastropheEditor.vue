<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  createCatastropheId,
  validateCatastropheDefinition,
  type CatastropheCondition,
  type CatastropheDefinition,
  type CatastropheEffect,
  type CatastrophePoint,
  type CatastropheRect,
  type CatastropheSpawnEntry,
  type CatastropheSpawnWaveEffect,
  type CatastropheTriggerItem,
} from '@/data/catastrophe';
import { MAP_SPAWN_PALETTE, type GearTier, type MapDocument, type SpawnKind } from '@/data/mapCatalog';

export type CatastrophePickRequest =
  | { kind: 'region'; triggerId: string; conditionId: string }
  | { kind: 'spawn_points'; triggerId: string; effectId: string }
  | { kind: 'gate_rect'; gateId: string }
  | { kind: 'console_pos'; consoleId: string }
  | null;

const props = defineProps<{
  document: MapDocument;
  showOverlay: boolean;
  pickRequest: CatastrophePickRequest;
}>();

const emit = defineEmits<{
  (event: 'before-change'): void;
  (event: 'change'): void;
  (event: 'load-default'): void;
  (event: 'close'): void;
  (event: 'overlay', enabled: boolean): void;
  (event: 'locate', position: { x: number; y: number }): void;
  (event: 'pick', req: CatastrophePickRequest): void;
  (event: 'select-trigger', triggerId: string | null): void;
}>();

const dockTab = ref<'triggers' | 'objects' | 'presets'>('triggers');
const selectedTriggerId = ref<string | null>(null);
const config = computed(() => props.document.catastrophe);
const enemyOptions = MAP_SPAWN_PALETTE.filter(
  (entry): entry is (typeof MAP_SPAWN_PALETTE)[number] & { kind: Exclude<SpawnKind, 'player_spawn'> } =>
    entry.kind !== 'player_spawn'
);

const selectedTrigger = computed<CatastropheTriggerItem | null>(() => {
  const list = config.value?.triggers ?? [];
  if (!list.length) return null;
  return list.find((t) => t.id === selectedTriggerId.value) ?? list[0];
});

watch(
  () => config.value?.triggers,
  (list) => {
    if (!list || list.length === 0) {
      selectedTriggerId.value = null;
      return;
    }
    if (!selectedTriggerId.value || !list.some((t) => t.id === selectedTriggerId.value)) {
      selectedTriggerId.value = list[0].id;
    }
  },
  { immediate: true }
);

watch(
  selectedTrigger,
  (t) => emit('select-trigger', t?.id ?? null),
  { immediate: true }
);

const timerOptions = computed(() => {
  const ids = new Set<string>();
  for (const t of config.value?.triggers ?? []) {
    for (const ef of t.effects) {
      if (ef.type === 'start_timer' && ef.timerId) ids.add(ef.timerId);
    }
  }
  return [...ids];
});

const validationError = computed(() => {
  if (!config.value) return '';
  try {
    validateCatastropheDefinition(config.value);
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : '配置无效';
  }
});

function update(mutate: (def: CatastropheDefinition) => void): void {
  if (!config.value) return;
  emit('before-change');
  mutate(config.value);
  emit('change');
}

function initialize(): void {
  emit('before-change');
  if (props.document.mode !== 'prefab' && !props.document.spawns.some((s) => s.kind === 'player_spawn')) {
    props.document.spawns.push({ id: createCatastropheId('sp_player'), kind: 'player_spawn', x: 320, y: 1152 });
  }
  props.document.catastrophe = {
    version: 2,
    initialStageName: '阶段 1',
    initialObjective: '配置初始目标',
    gates: [],
    consoles: [],
    spawnPresets: [],
    triggers: [
      {
        id: createCatastropheId('tr'),
        name: '01 · 开局触发',
        enabled: true,
        loop: false,
        matchMode: 'all',
        conditions: [{ id: createCatastropheId('c'), type: 'on_activate' }],
        effects: [{ id: createCatastropheId('e'), type: 'set_objective', stageName: '阶段 1', objective: '开始行动' }],
      },
    ],
  };
  emit('change');
}

function addTrigger(): void {
  update((def) => {
    const id = createCatastropheId('tr');
    def.triggers.push({
      id,
      name: `触发器 ${def.triggers.length + 1}`,
      enabled: true,
      loop: false,
      matchMode: 'all',
      conditions: [{ id: createCatastropheId('c'), type: 'on_activate' }],
      effects: [],
    });
    selectedTriggerId.value = id;
  });
}

function duplicateTrigger(t: CatastropheTriggerItem): void {
  update((def) => {
    const copy: CatastropheTriggerItem = JSON.parse(JSON.stringify(t));
    copy.id = createCatastropheId('tr');
    copy.name = `${t.name} (副本)`;
    copy.conditions.forEach((c) => (c.id = createCatastropheId('c')));
    copy.effects.forEach((e) => {
      e.id = createCatastropheId('e');
      if (e.type === 'spawn_wave') e.pool.forEach((p) => (p.id = createCatastropheId('sp')));
    });
    def.triggers.push(copy);
    selectedTriggerId.value = copy.id;
  });
}

function moveTrigger(idx: number, dir: -1 | 1): void {
  update((def) => {
    const next = idx + dir;
    if (next < 0 || next >= def.triggers.length) return;
    const [item] = def.triggers.splice(idx, 1);
    def.triggers.splice(next, 0, item);
  });
}

function removeTrigger(id: string): void {
  update((def) => {
    const idx = def.triggers.findIndex((t) => t.id === id);
    if (idx >= 0) def.triggers.splice(idx, 1);
    if (selectedTriggerId.value === id) {
      selectedTriggerId.value = def.triggers[0]?.id ?? null;
    }
  });
}

function addWaveTemplate(): void {
  update((def) => {
    const cId = def.consoles[0]?.id ?? '';
    const gId = def.gates[0]?.id ?? '';
    const tId = createCatastropheId('tr');
    const clearId = createCatastropheId('tr');
    def.triggers.push({
      id: tId,
      name: `模板 · 清剿波次`,
      enabled: true,
      loop: false,
      matchMode: 'all',
      conditions: [
        cId
          ? { id: createCatastropheId('c'), type: 'console_interact', consoleId: cId }
          : { id: createCatastropheId('c'), type: 'on_activate' },
      ],
      effects: [
        {
          id: createCatastropheId('e'),
          type: 'spawn_wave',
          name: '混合波次',
          pool: [
            { id: createCatastropheId('sp'), kind: 'militia_pipe', level: 1, weight: 50 },
            { id: createCatastropheId('sp'), kind: 'scavenger', level: 1, weight: 30 },
            { id: createCatastropheId('sp'), kind: 'scavenger', level: 3, weight: 20 },
          ],
          points: [{ x: 960, y: 1152 }],
          pickMode: 'round_robin',
          count: 8,
          intervalMs: 900,
          maxAlive: 4,
        },
      ],
    });
    def.triggers.push({
      id: clearId,
      name: `模板 · 清场开闸`,
      enabled: true,
      loop: false,
      matchMode: 'all',
      conditions: [{ id: createCatastropheId('c'), type: 'wave_cleared', triggerId: tId }],
      effects: [
        ...(gId ? [{ id: createCatastropheId('e'), type: 'open_gate' as const, gateId: gId }] : []),
        { id: createCatastropheId('e'), type: 'set_objective', objective: '区域已清场，继续前进' },
      ],
    });
    selectedTriggerId.value = tId;
  });
}

function addCondition(t: CatastropheTriggerItem): void {
  update(() => {
    t.conditions.push({ id: createCatastropheId('c'), type: 'on_activate' });
  });
}

function setConditionType(t: CatastropheTriggerItem, idx: number, type: CatastropheCondition['type']): void {
  update((def) => {
    const cid = t.conditions[idx].id;
    if (type === 'on_activate') t.conditions[idx] = { id: cid, type };
    else if (type === 'region_enter') t.conditions[idx] = { id: cid, type, regionName: '新区域', rect: { x: 640, y: 896, w: 320, h: 320 } };
    else if (type === 'console_interact') t.conditions[idx] = { id: cid, type, consoleId: def.consoles[0]?.id ?? '' };
    else if (type === 'wave_cleared') t.conditions[idx] = { id: cid, type, triggerId: def.triggers.find((x) => x.id !== t.id)?.id ?? t.id };
    else if (type === 'timer_done') t.conditions[idx] = { id: cid, type, timerId: timerOptions.value[0] ?? '' };
    else t.conditions[idx] = { id: cid, type: 'elapsed_sec', seconds: 10 };
  });
}

function addEffect(t: CatastropheTriggerItem, type: CatastropheEffect['type'] = 'spawn_wave'): void {
  update((def) => {
    const eid = createCatastropheId('e');
    if (type === 'spawn_wave') {
      t.effects.push({
        id: eid,
        type: 'spawn_wave',
        name: '刷怪波次',
        pool: [{ id: createCatastropheId('sp'), kind: 'scavenger', level: 1, weight: 100 }],
        points: [],
        pickMode: 'round_robin',
        count: 6,
        intervalMs: 1000,
        maxAlive: 3,
      });
    } else if (type === 'stop_wave') t.effects.push({ id: eid, type, triggerId: t.id });
    else if (type === 'open_gate' || type === 'close_gate') t.effects.push({ id: eid, type, gateId: def.gates[0]?.id ?? '' });
    else if (type === 'enable_shop') t.effects.push({ id: eid, type, consoleId: def.consoles.find((c) => c.shop)?.id ?? def.consoles[0]?.id ?? '', enabled: true });
    else if (type === 'activate_trigger' || type === 'deactivate_trigger') t.effects.push({ id: eid, type, triggerId: def.triggers.find((x) => x.id !== t.id)?.id ?? t.id });
    else if (type === 'start_timer') t.effects.push({ id: eid, type, timerId: createCatastropheId('tmr'), label: '防守倒计时', durationMs: 60000 });
    else if (type === 'set_objective') t.effects.push({ id: eid, type, stageName: '', objective: '更新关卡目标' });
    else t.effects.push({ id: eid, type: 'victory' });
  });
}

function setEffectType(t: CatastropheTriggerItem, idx: number, type: CatastropheEffect['type']): void {
  update((def) => {
    const eid = t.effects[idx].id;
    if (type === 'spawn_wave') {
      t.effects[idx] = {
        id: eid,
        type: 'spawn_wave',
        name: '刷怪波次',
        pool: [{ id: createCatastropheId('sp'), kind: 'scavenger', level: 1, weight: 100 }],
        points: [],
        pickMode: 'round_robin',
        count: 6,
        intervalMs: 1000,
        maxAlive: 3,
      };
    } else if (type === 'stop_wave') t.effects[idx] = { id: eid, type, triggerId: t.id };
    else if (type === 'open_gate' || type === 'close_gate') t.effects[idx] = { id: eid, type, gateId: def.gates[0]?.id ?? '' };
    else if (type === 'enable_shop') t.effects[idx] = { id: eid, type, consoleId: def.consoles.find((c) => c.shop)?.id ?? def.consoles[0]?.id ?? '', enabled: true };
    else if (type === 'activate_trigger' || type === 'deactivate_trigger') t.effects[idx] = { id: eid, type, triggerId: def.triggers.find((x) => x.id !== t.id)?.id ?? t.id };
    else if (type === 'start_timer') t.effects[idx] = { id: eid, type, timerId: createCatastropheId('tmr'), label: '倒计时', durationMs: 60000 };
    else if (type === 'set_objective') t.effects[idx] = { id: eid, type, stageName: '', objective: '更新目标' };
    else t.effects[idx] = { id: eid, type: 'victory' };
  });
}

function addPoolRow(target: { pool: CatastropheSpawnEntry[] }): void {
  update(() => {
    target.pool.push({ id: createCatastropheId('sp'), kind: 'scavenger', level: 1, weight: 20 });
  });
}

function poolTotalWeight(pool: CatastropheSpawnEntry[]): number {
  return pool.reduce((sum, r) => sum + Math.max(0, Number(r.weight) || 0), 0);
}

function weightPct(pool: CatastropheSpawnEntry[], weight: number): string {
  const total = poolTotalWeight(pool);
  if (total <= 0) return '0%';
  return `${Math.round((Math.max(0, Number(weight) || 0) / total) * 100)}%`;
}

function saveWaveAsPreset(ef: CatastropheSpawnWaveEffect): void {
  update((def) => {
    const pid = createCatastropheId('preset');
    def.spawnPresets.push({
      id: pid,
      name: ef.name || `刷怪预设 ${def.spawnPresets.length + 1}`,
      pool: JSON.parse(JSON.stringify(ef.pool)).map((r: CatastropheSpawnEntry) => ({ ...r, id: createCatastropheId('pr') })),
    });
    ef.presetId = pid;
  });
}

function addPreset(): void {
  update((def) => {
    def.spawnPresets.push({
      id: createCatastropheId('preset'),
      name: `预设组 ${def.spawnPresets.length + 1}`,
      pool: [
        { id: createCatastropheId('pr'), kind: 'scavenger', level: 1, weight: 50 },
        { id: createCatastropheId('pr'), kind: 'scavenger', level: 3, weight: 50 },
      ],
    });
  });
}

function addGate(): void {
  update((def) => {
    def.gates.push({ id: createCatastropheId('gate'), name: `闸门 ${def.gates.length + 1}`, x: 1024, y: 896, w: 64, h: 320, initiallyOpen: false });
  });
}

function addConsole(shop: boolean): void {
  update((def) => {
    def.consoles.push({ id: createCatastropheId('con'), name: shop ? `补给站 ${def.consoles.length + 1}` : `交互台 ${def.consoles.length + 1}`, x: 640, y: 1152, radius: 115, shop });
  });
}

function isPicking(req: NonNullable<CatastrophePickRequest>): boolean {
  const cur = props.pickRequest;
  if (!cur || cur.kind !== req.kind) return false;
  if (cur.kind === 'region' && req.kind === 'region') return cur.triggerId === req.triggerId && cur.conditionId === req.conditionId;
  if (cur.kind === 'spawn_points' && req.kind === 'spawn_points') return cur.triggerId === req.triggerId && cur.effectId === req.effectId;
  if (cur.kind === 'gate_rect' && req.kind === 'gate_rect') return cur.gateId === req.gateId;
  if (cur.kind === 'console_pos' && req.kind === 'console_pos') return cur.consoleId === req.consoleId;
  return false;
}

function togglePick(req: NonNullable<CatastrophePickRequest>): void {
  emit('pick', isPicking(req) ? null : req);
}

function rectCenter(r: CatastropheRect): CatastrophePoint {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

function spawnKindLabel(kind: SpawnKind): string {
  return MAP_SPAWN_PALETTE.find((s) => s.kind === kind)?.label ?? kind;
}
</script>

<template>
  <section class="aoe-dock">
    <header class="dock-head">
      <div class="head-left">
        <strong class="dock-title">⚡ 触发器工作台</strong>
        <template v-if="config">
          <nav class="dock-tabs">
            <button :class="{ active: dockTab === 'triggers' }" @click="dockTab = 'triggers'">
              触发器 ({{ config.triggers.length }})
            </button>
            <button :class="{ active: dockTab === 'objects' }" @click="dockTab = 'objects'">
              闸门/终端 ({{ config.gates.length + config.consoles.length }})
            </button>
            <button :class="{ active: dockTab === 'presets' }" @click="dockTab = 'presets'">
              刷怪预设组 ({{ config.spawnPresets.length }})
            </button>
          </nav>
          <span v-if="validationError" class="pill err">⚠ {{ validationError }}</span>
          <span v-else class="pill ok">✓ 校验通过</span>
          <span v-if="pickRequest" class="pill picking">
            📍 画布拾取中... <button class="link-btn" @click="emit('pick', null)">结束</button>
          </span>
        </template>
      </div>
      <div class="head-right">
        <label v-if="config" class="ov-chk">
          <input type="checkbox" :checked="showOverlay" @change="emit('overlay', ($event.target as HTMLInputElement).checked)" />
          高亮叠加
        </label>
        <button class="d-btn" @click="emit('load-default')">载入默认灾变图</button>
        <button class="d-btn" @click="emit('close')">收起</button>
      </div>
    </header>

    <div v-if="!config" class="empty-dock">
      <p>当前{{ props.document.mode === 'prefab' ? '蓝图' : '地图' }}尚未启用触发器。</p>
      <div class="row-gap">
        <button class="d-btn primary" @click="initialize">新建空白触发器</button>
        <button v-if="props.document.mode !== 'prefab'" class="d-btn" @click="emit('load-default')">载入默认三段式灾变图</button>
      </div>
    </div>

    <!-- ═══ Tab 1: AoE2 三栏触发器编辑 ═══ -->
    <div v-else-if="dockTab === 'triggers'" class="aoe-grid">
      <!-- Left: Triggers List -->
      <aside class="col-list">
        <div class="col-bar">
          <button class="d-btn primary" @click="addTrigger">+ 新建</button>
          <button class="d-btn" @click="addWaveTemplate">+ 波次模板</button>
        </div>
        <div class="scroll-area">
          <div
            v-for="(t, i) in config.triggers"
            :key="t.id"
            class="tr-row"
            :class="{ selected: selectedTrigger?.id === t.id, disabled: !t.enabled }"
            @click="selectedTriggerId = t.id"
          >
            <input
              type="checkbox"
              v-model="t.enabled"
              title="初始是否启用"
              @click.stop
              @change="emit('change')"
            />
            <span class="tr-name">{{ t.name }}</span>
            <span v-if="t.loop" class="tag-loop" title="循环触发">🔁</span>
            <div class="tr-ops" @click.stop>
              <button @click="moveTrigger(i, -1)" title="上移">↑</button>
              <button @click="moveTrigger(i, 1)" title="下移">↓</button>
              <button @click="duplicateTrigger(t)" title="复制">⧉</button>
              <button class="del" @click="removeTrigger(t.id)" title="删除">×</button>
            </div>
          </div>
        </div>
      </aside>

      <!-- Middle: Conditions -->
      <div class="col-pane" v-if="selectedTrigger">
        <div class="col-bar">
          <input v-model="selectedTrigger.name" class="name-in" @change="emit('change')" />
          <label class="mini-chk"><input type="checkbox" v-model="selectedTrigger.enabled" @change="emit('change')" />启用</label>
          <label class="mini-chk"><input type="checkbox" v-model="selectedTrigger.loop" @change="emit('change')" />循环</label>
          <select v-model="selectedTrigger.matchMode" class="mini-sel" @change="emit('change')">
            <option value="all">全部满足(AND)</option>
            <option value="any">任一满足(OR)</option>
          </select>
          <button class="d-btn primary" @click="addCondition(selectedTrigger)">+ 条件</button>
        </div>
        <div class="scroll-area cards">
          <div v-for="(c, idx) in selectedTrigger.conditions" :key="c.id" class="logic-card cond">
            <div class="lc-head">
              <select :value="c.type" class="mini-sel flex-1" @change="setConditionType(selectedTrigger, idx, ($event.target as HTMLSelectElement).value as CatastropheCondition['type'])">
                <option value="on_activate">关卡开始 / 触发器被激活时</option>
                <option value="region_enter">玩家进入区域 (画布拉框)</option>
                <option value="console_interact">玩家按 E 交互终端</option>
                <option value="wave_cleared">指定触发器刷出的怪已清空</option>
                <option value="timer_done">计时器倒计时结束</option>
                <option value="elapsed_sec">启用后经过 X 秒</option>
              </select>
              <button class="del-btn" @click="update(() => selectedTrigger!.conditions.splice(idx, 1))">删</button>
            </div>

            <template v-if="c.type === 'region_enter'">
              <div class="inline-row">
                <input v-model="c.regionName" class="mini-in flex-1" placeholder="区域名称" @change="emit('change')" />
                <button
                  class="d-btn pick-btn"
                  :class="{ active: isPicking({ kind: 'region', triggerId: selectedTrigger.id, conditionId: c.id }) }"
                  @click="togglePick({ kind: 'region', triggerId: selectedTrigger.id, conditionId: c.id })"
                >
                  📍 拉框设定
                </button>
                <button class="d-btn" @click="emit('locate', rectCenter(c.rect))">定位</button>
              </div>
              <small class="coord-txt">({{ c.rect.x }}, {{ c.rect.y }}) {{ c.rect.w }}×{{ c.rect.h }}</small>
            </template>

            <template v-else-if="c.type === 'console_interact'">
              <select v-model="c.consoleId" class="mini-sel" @change="emit('change')">
                <option v-for="con in config.consoles" :key="con.id" :value="con.id">
                  {{ con.shop ? '🛒' : '💻' }} {{ con.name }}
                </option>
              </select>
            </template>

            <template v-else-if="c.type === 'wave_cleared'">
              <select v-model="c.triggerId" class="mini-sel" @change="emit('change')">
                <option v-for="tr in config.triggers" :key="tr.id" :value="tr.id">
                  {{ tr.name }}
                </option>
              </select>
            </template>

            <template v-else-if="c.type === 'timer_done'">
              <select v-model="c.timerId" class="mini-sel" @change="emit('change')">
                <option v-for="tid in timerOptions" :key="tid" :value="tid">{{ tid }}</option>
              </select>
            </template>

            <template v-else-if="c.type === 'elapsed_sec'">
              <label class="inline-row">秒数 <input v-model.number="c.seconds" type="number" min="0" class="num-in" @change="emit('change')" /></label>
            </template>
          </div>
          <div v-if="selectedTrigger.conditions.length === 0" class="empty-tip">暂无条件（点击「+ 条件」添加）</div>
        </div>
      </div>

      <!-- Right: Effects -->
      <div class="col-pane" v-if="selectedTrigger">
        <div class="col-bar">
          <span class="pane-lbl">效果 (按顺序执行)</span>
          <button class="d-btn primary" @click="addEffect(selectedTrigger, 'spawn_wave')">+ 刷怪波次</button>
          <button class="d-btn" @click="addEffect(selectedTrigger, 'set_objective')">+ 其他效果</button>
        </div>
        <div class="scroll-area cards">
          <div v-for="(ef, idx) in selectedTrigger.effects" :key="ef.id" class="logic-card eff">
            <div class="lc-head">
              <select :value="ef.type" class="mini-sel flex-1" @change="setEffectType(selectedTrigger, idx, ($event.target as HTMLSelectElement).value as CatastropheEffect['type'])">
                <option value="spawn_wave">⚔️ 刷怪波次（内联权重池 / 预设）</option>
                <option value="stop_wave">🛑 停止刷怪</option>
                <option value="open_gate">🟢 开启闸门</option>
                <option value="close_gate">🔴 关闭闸门</option>
                <option value="enable_shop">🛒 开放 / 关闭补给站</option>
                <option value="activate_trigger">▶ 激活其他触发器</option>
                <option value="deactivate_trigger">⏸ 禁用其他触发器</option>
                <option value="start_timer">⏱ 启动倒计时</option>
                <option value="set_objective">🎯 更新目标文字 / 区域名</option>
                <option value="victory">🏆 胜利结算</option>
              </select>
              <button class="del-btn" @click="update(() => selectedTrigger!.effects.splice(idx, 1))">删</button>
            </div>

            <!-- Inline Weighted Spawn Wave -->
            <template v-if="ef.type === 'spawn_wave'">
              <div class="inline-row">
                <input v-model="ef.name" class="mini-in flex-1" placeholder="波次名" @change="emit('change')" />
                <select v-model="ef.presetId" class="mini-sel" @change="emit('change')">
                  <option :value="undefined">使用内联权重池</option>
                  <option v-for="pr in config.spawnPresets" :key="pr.id" :value="pr.id">
                    引用: {{ pr.name }}
                  </option>
                </select>
                <button v-if="!ef.presetId" class="d-btn" @click="saveWaveAsPreset(ef)" title="存为可复用预设组">存预设</button>
              </div>

              <div class="inline-row compact">
                <label>总数 <input v-model.number="ef.count" type="number" min="0" class="num-in" @change="emit('change')" /></label>
                <label>间隔ms <input v-model.number="ef.intervalMs" type="number" min="100" step="50" class="num-in" @change="emit('change')" /></label>
                <label>同场上限 <input v-model.number="ef.maxAlive" type="number" min="1" class="num-in" @change="emit('change')" /></label>
                <select v-model="ef.pickMode" class="mini-sel" @change="emit('change')">
                  <option value="round_robin">轮流选点</option>
                  <option value="random">随机选点</option>
                </select>
              </div>

              <!-- Points -->
              <div class="points-strip">
                <button
                  class="d-btn pick-btn"
                  :class="{ active: isPicking({ kind: 'spawn_points', triggerId: selectedTrigger.id, effectId: ef.id }) }"
                  @click="togglePick({ kind: 'spawn_points', triggerId: selectedTrigger.id, effectId: ef.id })"
                >
                  📍 地图连点加出生点 ({{ ef.points.length }})
                </button>
                <span v-for="(pt, pi) in ef.points" :key="pi" class="pt-chip" @click="emit('locate', pt)">
                  #{{ pi + 1 }} ({{ pt.x }},{{ pt.y }})
                  <button @click.stop="update(() => ef.points.splice(pi, 1))">×</button>
                </span>
              </div>

              <!-- Inline Pool (supports duplicate monsters with different levels) -->
              <div v-if="!ef.presetId" class="pool-box">
                <div class="pool-head">
                  <span>怪物权重池（同怪不同等级可重复添加）</span>
                  <button class="d-btn" @click="addPoolRow(ef)">+ 添加怪物</button>
                </div>
                <div v-for="(row, ri) in ef.pool" :key="row.id" class="pool-row">
                  <select v-model="row.kind" class="mini-sel flex-1" @change="emit('change')">
                    <option v-for="en in enemyOptions" :key="en.kind" :value="en.kind">{{ en.label }}</option>
                  </select>
                  <select v-model.number="row.level" class="mini-sel" @change="emit('change')">
                    <option v-for="lv in ([1, 2, 3, 4, 5, 6] as GearTier[])" :key="lv" :value="lv">Lv.{{ lv }}</option>
                  </select>
                  <input v-model.number="row.weight" type="number" min="0" class="num-in" title="权重" @change="emit('change')" />
                  <span class="pct">{{ weightPct(ef.pool, row.weight) }}</span>
                  <input v-model.number="row.hpOverride" type="number" min="1" class="num-in wide" placeholder="HP" @change="emit('change')" />
                  <button class="del-btn" @click="update(() => ef.pool.splice(ri, 1))">×</button>
                </div>
              </div>
            </template>

            <template v-else-if="ef.type === 'stop_wave' || ef.type === 'activate_trigger' || ef.type === 'deactivate_trigger'">
              <select v-model="ef.triggerId" class="mini-sel" @change="emit('change')">
                <option v-for="tr in config.triggers" :key="tr.id" :value="tr.id">{{ tr.name }}</option>
              </select>
            </template>

            <template v-else-if="ef.type === 'open_gate' || ef.type === 'close_gate'">
              <select v-model="ef.gateId" class="mini-sel" @change="emit('change')">
                <option v-for="g in config.gates" :key="g.id" :value="g.id">{{ g.name }}</option>
              </select>
            </template>

            <template v-else-if="ef.type === 'enable_shop'">
              <div class="inline-row">
                <select v-model="ef.consoleId" class="mini-sel flex-1" @change="emit('change')">
                  <option v-for="con in config.consoles" :key="con.id" :value="con.id">{{ con.name }}</option>
                </select>
                <label class="mini-chk"><input type="checkbox" v-model="ef.enabled" @change="emit('change')" />开放购买</label>
              </div>
            </template>

            <template v-else-if="ef.type === 'start_timer'">
              <div class="inline-row">
                <input v-model="ef.timerId" class="mini-in" placeholder="计时器ID" @change="emit('change')" />
                <label>秒 <input :value="Math.round(ef.durationMs / 1000)" type="number" min="1" class="num-in" @change="ef.durationMs = Math.max(1, Number(($event.target as HTMLInputElement).value)) * 1000; emit('change')" /></label>
              </div>
            </template>

            <template v-else-if="ef.type === 'set_objective'">
              <div class="inline-row">
                <input v-model="ef.stageName" class="mini-in" placeholder="区域/阶段名(可选)" @change="emit('change')" />
                <input v-model="ef.objective" class="mini-in flex-1" placeholder="HUD 目标文字" @change="emit('change')" />
              </div>
            </template>
          </div>
          <div v-if="selectedTrigger.effects.length === 0" class="empty-tip">暂无效果</div>
        </div>
      </div>
    </div>

    <!-- ═══ Tab 2: Gates & Consoles ═══ -->
    <div v-else-if="dockTab === 'objects'" class="obj-grid">
      <div class="col-pane">
        <div class="col-bar">
          <span class="pane-lbl">闸门 ({{ config.gates.length }})</span>
          <button class="d-btn primary" @click="addGate">+ 新建闸门</button>
        </div>
        <div class="scroll-area cards">
          <div v-for="(g, gi) in config.gates" :key="g.id" class="logic-card">
            <div class="inline-row">
              <input v-model="g.name" class="mini-in flex-1" @change="emit('change')" />
              <label class="mini-chk"><input type="checkbox" v-model="g.initiallyOpen" @change="emit('change')" />初始开</label>
              <button class="d-btn pick-btn" :class="{ active: isPicking({ kind: 'gate_rect', gateId: g.id }) }" @click="togglePick({ kind: 'gate_rect', gateId: g.id })">📍 拉框</button>
              <button class="d-btn" @click="emit('locate', rectCenter(g))">定位</button>
              <button class="del-btn" @click="update(() => config!.gates.splice(gi, 1))">删</button>
            </div>
            <small class="coord-txt">({{ g.x }}, {{ g.y }}) {{ g.w }}×{{ g.h }}</small>
          </div>
        </div>
      </div>
      <div class="col-pane">
        <div class="col-bar">
          <span class="pane-lbl">终端 / 补给站 ({{ config.consoles.length }})</span>
          <button class="d-btn primary" @click="addConsole(false)">+ 交互终端</button>
          <button class="d-btn" @click="addConsole(true)">+ 补给站</button>
        </div>
        <div class="scroll-area cards">
          <div v-for="(con, ci) in config.consoles" :key="con.id" class="logic-card">
            <div class="inline-row">
              <input v-model="con.name" class="mini-in flex-1" @change="emit('change')" />
              <label class="mini-chk"><input type="checkbox" v-model="con.shop" @change="emit('change')" />商店</label>
              <button class="d-btn pick-btn" :class="{ active: isPicking({ kind: 'console_pos', consoleId: con.id }) }" @click="togglePick({ kind: 'console_pos', consoleId: con.id })">📍 选点</button>
              <button class="d-btn" @click="emit('locate', con)">定位</button>
              <button class="del-btn" @click="update(() => config!.consoles.splice(ci, 1))">删</button>
            </div>
            <small class="coord-txt">({{ con.x }}, {{ con.y }}) 半径 {{ con.radius }}</small>
          </div>
        </div>
      </div>
    </div>

    <!-- ═══ Tab 3: Reusable Spawn Presets ═══ -->
    <div v-else class="preset-pane">
      <div class="col-bar">
        <span class="pane-lbl">可复用刷怪组预设（同怪不同等级可重复选取）</span>
        <button class="d-btn primary" @click="addPreset">+ 新建预设组</button>
      </div>
      <div class="scroll-area preset-grid">
        <div v-for="(pr, pi) in config.spawnPresets" :key="pr.id" class="logic-card">
          <div class="inline-row">
            <input v-model="pr.name" class="mini-in flex-1" @change="emit('change')" />
            <button class="d-btn" @click="addPoolRow(pr)">+ 怪物</button>
            <button class="del-btn" @click="update(() => config!.spawnPresets.splice(pi, 1))">删</button>
          </div>
          <div v-for="(row, ri) in pr.pool" :key="row.id" class="pool-row">
            <select v-model="row.kind" class="mini-sel flex-1" @change="emit('change')">
              <option v-for="en in enemyOptions" :key="en.kind" :value="en.kind">{{ en.label }}</option>
            </select>
            <select v-model.number="row.level" class="mini-sel" @change="emit('change')">
              <option v-for="lv in ([1, 2, 3, 4, 5, 6] as GearTier[])" :key="lv" :value="lv">Lv.{{ lv }}</option>
            </select>
            <input v-model.number="row.weight" type="number" min="0" class="num-in" @change="emit('change')" />
            <span class="pct">{{ weightPct(pr.pool, row.weight) }}</span>
            <input v-model.number="row.hpOverride" type="number" min="1" class="num-in wide" placeholder="HP" @change="emit('change')" />
            <button class="del-btn" @click="update(() => pr.pool.splice(ri, 1))">×</button>
          </div>
          <small class="coord-txt">总权重: {{ poolTotalWeight(pr.pool) }} · 预览: {{ pr.pool.map((r) => `${spawnKindLabel(r.kind)}Lv${r.level}`).join(' / ') }}</small>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.aoe-dock {
  grid-column: 1 / -1;
  height: 295px;
  min-height: 220px;
  max-height: 46vh;
  background: #0d1218;
  border-top: 2px solid #ff8c1a;
  display: flex;
  flex-direction: column;
  color: #e6eef5;
  font-size: 12px;
  overflow: hidden;
  z-index: 20;
}
.dock-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 12px;
  background: #131a23;
  border-bottom: 1px solid #263240;
  flex-shrink: 0;
}
.head-left, .head-right, .dock-tabs, .row-gap { display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; }
.dock-title { color: #ff9f40; font-size: 12px; white-space: nowrap; }
.dock-tabs button, .d-btn {
  padding: 4px 9px;
  background: #1a232e;
  border: 1px solid #314154;
  color: #c8d5e3;
  border-radius: 4px;
  font-size: 11px;
  cursor: pointer;
  white-space: nowrap;
}
.dock-tabs button.active { background: #3e2815; border-color: #ff8c1a; color: #ffd4a3; font-weight: 700; }
.d-btn.primary { background: #1c4734; border-color: #36a374; color: #9df5c8; font-weight: 700; }
.pick-btn.active { background: #164e63; border-color: #38bdf8; color: #bae6fd; font-weight: 700; }
.pill { font-size: 11px; padding: 2px 7px; border-radius: 4px; white-space: nowrap; }
.pill.ok { background: rgba(46, 204, 113, 0.14); color: #6df5b2; }
.pill.err { background: rgba(255, 77, 79, 0.18); color: #ffb3b5; max-width: 340px; overflow: hidden; text-overflow: ellipsis; }
.pill.picking { background: rgba(56, 189, 248, 0.22); border: 1px solid #38bdf8; color: #e0f2fe; }
.link-btn { background: none; border: none; color: #ff9f40; cursor: pointer; font-weight: 700; padding: 0 3px; }
.ov-chk, .mini-chk { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: #a9bacb; white-space: nowrap; }
.empty-dock { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; color: #8c9bae; }
.aoe-grid { flex: 1; min-height: 0; display: grid; grid-template-columns: 270px minmax(260px, 1fr) minmax(380px, 1.45fr); }
.obj-grid { flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr 1fr; }
.preset-pane { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.col-list, .col-pane { min-height: 0; display: flex; flex-direction: column; border-right: 1px solid #222c38; }
.col-bar { display: flex; align-items: center; gap: 5px; padding: 5px 8px; background: #10161e; border-bottom: 1px solid #222c38; flex-shrink: 0; }
.pane-lbl { font-size: 11px; font-weight: 700; color: #9db2c6; margin-right: auto; }
.scroll-area { flex: 1; min-height: 0; overflow-y: auto; padding: 6px; }
.scroll-area.cards { display: flex; flex-direction: column; gap: 6px; }
.preset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 8px; align-content: start; }
.tr-row { display: flex; align-items: center; gap: 5px; padding: 5px 6px; border-radius: 4px; cursor: pointer; border: 1px solid transparent; }
.tr-row:hover { background: #161f29; }
.tr-row.selected { background: #1f2b38; border-color: #ff8c1a; }
.tr-row.disabled { opacity: 0.55; }
.tr-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; }
.tr-ops { display: flex; gap: 2px; }
.tr-ops button { padding: 1px 4px; font-size: 10px; background: #121820; border: 1px solid #2a3746; color: #9eb1c4; cursor: pointer; }
.tr-ops button.del:hover, .del-btn:hover { border-color: #ff4d4f; color: #ff8e88; }
.tag-loop { font-size: 10px; }
.logic-card { background: #141b24; border: 1px solid #283444; border-left: 3px solid #4a5c70; border-radius: 4px; padding: 6px 8px; display: flex; flex-direction: column; gap: 5px; }
.logic-card.cond { border-left-color: #38bdf8; }
.logic-card.eff { border-left-color: #ff8c1a; }
.lc-head, .inline-row { display: flex; align-items: center; gap: 5px; flex-wrap: nowrap; }
.inline-row.compact { flex-wrap: wrap; font-size: 11px; color: #9eb1c4; }
.inline-row.compact label { display: inline-flex; align-items: center; gap: 3px; }
.mini-in, .mini-sel, .name-in, .num-in { background: #0a0f15; border: 1px solid #2b3847; color: #e6eef5; border-radius: 3px; padding: 3px 6px; font-size: 11px; min-width: 0; }
.name-in { flex: 1; font-weight: 700; }
.num-in { width: 52px; }
.num-in.wide { width: 60px; }
.flex-1 { flex: 1; min-width: 80px; }
.del-btn { padding: 2px 6px; font-size: 11px; background: #1b1618; border: 1px solid #4d2c30; color: #ff9c9c; border-radius: 3px; cursor: pointer; }
.coord-txt { font-size: 10px; color: #7c91a6; font-family: monospace; }
.points-strip { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.pt-chip { display: inline-flex; align-items: center; gap: 3px; padding: 2px 6px; font-size: 10px; font-family: monospace; background: #1d2633; border: 1px solid #3c536e; border-radius: 3px; color: #9bd6ff; cursor: pointer; }
.pt-chip button { background: none; border: none; color: #ff8e88; cursor: pointer; padding: 0; }
.pool-box { background: #0f151c; border: 1px solid #24303e; border-radius: 4px; padding: 5px 6px; display: flex; flex-direction: column; gap: 4px; }
.pool-head { display: flex; align-items: center; justify-content: space-between; font-size: 10px; color: #8fa4b8; }
.pool-row { display: flex; align-items: center; gap: 4px; }
.pct { min-width: 34px; text-align: right; font-family: monospace; font-size: 10px; color: #f3c64f; }
.empty-tip { padding: 14px; text-align: center; color: #6c7f92; font-size: 11px; }
</style>
