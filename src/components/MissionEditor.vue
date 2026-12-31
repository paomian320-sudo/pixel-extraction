<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { configKey, enemies, newMission, problem, publications, type Goal, type Mission } from '@/data/missions';
import type { MapDocument } from '@/data/mapCatalog';
import { ITEM_CATALOG } from '@/data/items';
import { pushConfigToCloud } from '@/core/cloudDataSync';
import MerchantDialogue from './MerchantDialogue.vue';

const props = defineProps<{ doc: MapDocument }>();
defineEmits<{ close: [] }>();

const key = 'pixel_mission_editor_drafts_v1';
function drafts(): Mission[] {
  let local: Mission[] = [];
  try {
    local = JSON.parse(localStorage.getItem(key) || '[]');
  } catch {}
  const combined = new Map(publications.value.map((m) => [m.id, JSON.parse(JSON.stringify(m)) as Mission]));
  if (Array.isArray(local)) {
    for (const m of local) if (m?.id && Array.isArray(m.goals)) combined.set(m.id, m);
  }
  return combined.size ? [...combined.values()] : [newMission()];
}

const list = ref(drafts());
const current = ref(0);
const m = computed(() => list.value[current.value]);
const message = ref('');
const messageOk = ref(true);
const busy = ref(false);
const stage = ref(-1);
const stock = ref(false);

type DialogueTab = 'offer' | 'ask' | 'ongoing' | 'thanks';
const dialogueTab = ref<DialogueTab>('offer');

const publishedIds = computed(() => new Set(publications.value.map((p) => p.id)));
const entry = computed(() =>
  stage.value < 0
    ? undefined
    : { mission: m.value, step: stage.value, count: 0, claimed: stage.value > m.value.goals.length }
);

watch(
  list,
  () => {
    try {
      localStorage.setItem(key, JSON.stringify(list.value));
      message.value = '本机草稿已自动保存';
      messageOk.value = true;
    } catch {
      message.value = '本机草稿保存失败';
      messageOk.value = false;
    }
  },
  { deep: true, flush: 'sync' }
);

watch(current, () => {
  stage.value = -1;
  message.value = '';
});

function add(copy = false) {
  const next = newMission();
  list.value.push(copy ? { ...JSON.parse(JSON.stringify(m.value)), id: next.id, title: m.value.title + ' 副本' } : next);
  current.value = list.value.length - 1;
}

function removeCurrent() {
  if (list.value.length <= 1) return;
  list.value.splice(current.value, 1);
  current.value = Math.max(0, current.value - 1);
}

function changeGoal(index: number, kind: Goal['kind']) {
  m.value.goals[index] = {
    kind,
    target: kind === 'give' ? Object.keys(ITEM_CATALOG)[0] : kind === 'kill' ? enemies[0].kind : '',
    amount: 1,
  };
}

function bind(g: Goal, id: string) {
  delete g.object;
  delete g.map;
  delete g.label;
  const obj = (g.kind === 'inspect' ? props.doc.containers : props.doc.spawns).find((o) => o.id === id);
  if (obj) {
    g.object = id;
    g.map = props.doc.id;
    g.label = ('name' in obj && obj.name ? String(obj.name) : g.target) + ' (' + obj.x + ', ' + obj.y + ')';
  }
}

function goalBadge(kind: Goal['kind']): { icon: string; text: string; cls: string } {
  if (kind === 'kill') return { icon: '⚔', text: '消灭敌人', cls: 'kill' };
  if (kind === 'give') return { icon: '📦', text: '上交物品', cls: 'give' };
  return { icon: '🔍', text: '调查容器', cls: 'inspect' };
}

function selectDialogueTab(tab: DialogueTab) {
  dialogueTab.value = tab;
  if (tab === 'offer' || tab === 'ask') stage.value = -1;
  else if (tab === 'ongoing') stage.value = 0;
  else stage.value = m.value.goals.length;
}

async function publish() {
  const data: Mission = JSON.parse(JSON.stringify(m.value));
  const err = problem(data);
  if (err) {
    message.value = err;
    messageOk.value = false;
    return;
  }
  if (busy.value) return;
  busy.value = true;
  try {
    const result = await pushConfigToCloud(configKey(data.id), data);
    if (result.ok) {
      publications.value = [...publications.value.filter((p) => p.id !== data.id), data];
      message.value = '已发布到黑市商人';
      messageOk.value = true;
    } else {
      message.value = result.error || '发布失败';
      messageOk.value = false;
    }
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="mission-editor" role="dialog" aria-label="商人任务编辑器">
    <!-- 顶部主栏 -->
    <header class="me-header">
      <div class="me-title-group">
        <h2>商人任务编辑器 <span class="en-sub">// QUEST & DIALOGUE</span></h2>
        <span v-if="message" class="status-pill" :class="{ ok: messageOk, err: !messageOk }" role="status">
          {{ message }}
        </span>
      </div>
      <div class="me-header-actions">
        <button type="button" class="btn-publish" :disabled="busy" @click="publish">
          {{ busy ? '正在发布…' : '发布到黑市商人' }}
        </button>
        <button type="button" class="btn-ghost" @click="$emit('close')">← 返回地图</button>
      </div>
    </header>

    <!-- 三栏稳定工作区（固定外框，内部滚动，绝不跳动） -->
    <div class="me-body">
      <!-- 左栏：委托列表 -->
      <aside class="col-list">
        <div class="col-head">
          <span class="col-title">委托清单 ({{ list.length }})</span>
          <div class="col-mini-btns">
            <button type="button" class="btn-mini primary" @click="add()">＋ 新建</button>
            <button type="button" class="btn-mini" @click="add(true)">复制</button>
          </div>
        </div>
        <div class="scroll-zone">
          <button
            v-for="(item, i) in list"
            :key="item.id"
            type="button"
            class="quest-card"
            :class="{ selected: i === current }"
            @click="current = i"
          >
            <div class="qc-top">
              <span class="qc-dot" :class="{ pub: publishedIds.has(item.id) }" :title="publishedIds.has(item.id) ? '已发布' : '草稿'"></span>
              <span class="qc-title">{{ item.title || '未命名委托' }}</span>
            </div>
            <div class="qc-meta">
              <span class="qc-gold">{{ item.reward.toLocaleString() }} G</span>
              <span class="qc-steps">{{ item.goals.length }} 个目标</span>
            </div>
          </button>
        </div>
      </aside>

      <!-- 中栏：任务信息 & 目标时间轴 -->
      <main class="col-main">
        <div class="scroll-zone">
          <div class="meta-card">
            <div class="meta-row">
              <label class="field grow">
                <span class="f-lbl">委托名称</span>
                <input v-model="m.title" type="text" placeholder="输入任务标题…" />
              </label>
              <label class="field reward-field">
                <span class="f-lbl">卢布报酬</span>
                <input v-model.number="m.reward" type="number" min="0" />
              </label>
              <button
                type="button"
                class="btn-del-quest"
                :disabled="list.length <= 1"
                title="删除当前草稿"
                @click="removeCurrent"
              >
                删除
              </button>
            </div>
          </div>

          <div class="sec-bar">
            <span class="col-title">任务目标链（按顺序完成）</span>
            <button
              type="button"
              class="btn-mini primary"
              @click="m.goals.push({ kind: 'kill', target: enemies[0].kind, amount: 1 })"
            >
              ＋ 添加目标
            </button>
          </div>

          <div class="goal-timeline">
            <div v-for="(g, i) in m.goals" :key="i" class="goal-card">
              <div class="goal-head">
                <div class="goal-head-left">
                  <span class="step-num">{{ i + 1 }}</span>
                  <span class="goal-badge" :class="goalBadge(g.kind).cls">
                    {{ goalBadge(g.kind).icon }} {{ goalBadge(g.kind).text }}
                  </span>
                </div>
                <div class="goal-head-right">
                  <button type="button" class="btn-tiny" :disabled="i === 0" @click="m.goals.splice(i - 1, 0, ...m.goals.splice(i, 1))">
                    ↑
                  </button>
                  <button type="button" class="btn-tiny danger" @click="m.goals.splice(i, 1)">删除</button>
                </div>
              </div>

              <div class="goal-fields">
                <label class="field">
                  <span class="f-lbl">目标类型</span>
                  <select :value="g.kind" @change="changeGoal(i, ($event.target as HTMLSelectElement).value as Goal['kind'])">
                    <option value="kill">消灭敌人</option>
                    <option value="give">上交物品</option>
                    <option value="inspect">调查容器</option>
                  </select>
                </label>

                <label v-if="g.kind === 'kill'" class="field grow">
                  <span class="f-lbl">指定敌人</span>
                  <select v-model="g.target" @change="bind(g, '')">
                    <option v-for="e in enemies" :key="e.kind" :value="e.kind">{{ e.label }}</option>
                  </select>
                </label>

                <label v-if="g.kind === 'give'" class="field grow">
                  <span class="f-lbl">上交物品</span>
                  <select v-model="g.target">
                    <option v-for="item in ITEM_CATALOG" :key="item.id" :value="item.id">{{ item.name }}</option>
                  </select>
                </label>

                <label v-if="g.kind !== 'give'" class="field grow">
                  <span class="f-lbl">{{ g.kind === 'kill' ? '绑定地图点位（可选）' : '绑定容器' }}</span>
                  <select :value="g.object || ''" @change="bind(g, ($event.target as HTMLSelectElement).value)">
                    <option value="">{{ g.kind === 'kill' ? '任意同类敌人' : '选择当前地图容器' }}</option>
                    <option v-if="g.object && g.map !== doc.id" :value="g.object">{{ g.label }}</option>
                    <option
                      v-for="o in g.kind === 'inspect' ? doc.containers : doc.spawns.filter((s) => s.kind === g.target)"
                      :key="o.id"
                      :value="o.id"
                    >
                      {{ 'name' in o ? o.name : o.kind }} ({{ o.x }}, {{ o.y }})
                    </option>
                  </select>
                </label>

                <label v-if="g.kind !== 'inspect'" class="field qty-field">
                  <span class="f-lbl">数量</span>
                  <input v-model.number="g.amount" type="number" min="1" />
                </label>
              </div>
            </div>

            <div v-if="m.goals.length === 0" class="empty-goal">
              还没有任务目标，点击右上角「＋ 添加目标」开始编排。
            </div>
          </div>
        </div>
      </main>

      <!-- 右栏：RPG 对话框编剧器 + 实时玩家预览 -->
      <aside class="col-dialogue">
        <div class="col-head">
          <span class="col-title">RPG 对话框编剧</span>
          <span class="col-hint">点框内直接改台词</span>
        </div>

        <nav class="dlg-tabs">
          <button type="button" :class="{ active: dialogueTab === 'offer' }" @click="selectDialogueTab('offer')">① 开场白</button>
          <button type="button" :class="{ active: dialogueTab === 'ask' }" @click="selectDialogueTab('ask')">② 玩家追问</button>
          <button type="button" :class="{ active: dialogueTab === 'ongoing' }" @click="selectDialogueTab('ongoing')">③ 进行中</button>
          <button type="button" :class="{ active: dialogueTab === 'thanks' }" @click="selectDialogueTab('thanks')">④ 完成领奖</button>
        </nav>

        <!-- 所见即所得 RPG 对话编辑框（固定高度防跳动） -->
        <div class="dlg-composer">
          <div class="dlg-composer-head">
            <div class="cmp-portrait">
              <div class="cmp-portrait-sprite" aria-label="黑市商人头像"></div>
            </div>
            <div class="cmp-speaker">
              <span class="nameplate">黑市商人</span>
              <span class="cmp-stage-lbl">
                {{
                  dialogueTab === 'offer'
                    ? '玩家尚未接取任务时说出'
                    : dialogueTab === 'ask'
                    ? '玩家点击「追问选项」后的回应'
                    : dialogueTab === 'ongoing'
                    ? '任务进行中再次对话'
                    : '全部目标完成交差时说出'
                }}
              </span>
            </div>
          </div>

          <textarea
            v-if="dialogueTab === 'offer'"
            v-model="m.offer"
            class="dlg-input"
            placeholder="写下黑市商人的开场白…"
          />
          <textarea
            v-else-if="dialogueTab === 'ask'"
            v-model="m.hint"
            class="dlg-input"
            placeholder="写下商人对玩家追问的回答 / 提示…"
          />
          <textarea
            v-else-if="dialogueTab === 'ongoing'"
            v-model="m.ongoing"
            class="dlg-input"
            placeholder="写下任务进行中的催促或提醒…"
          />
          <textarea
            v-else
            v-model="m.thanks"
            class="dlg-input"
            placeholder="写下任务完成交付时的台词…"
          />

          <div class="dlg-choice-editor">
            <span class="arrow">▶</span>
            <span class="ch-lbl">玩家追问选项：</span>
            <input v-model="m.question" type="text" placeholder="留空则不显示追问按钮" />
          </div>
        </div>

        <!-- 实时玩家视角预览 -->
        <div class="preview-head">
          <span class="col-title">玩家视角实时预览</span>
          <div class="pv-controls">
            <select v-model.number="stage">
              <option :value="-1">尚未接取</option>
              <option v-for="(_, i) in m.goals" :key="i" :value="i">目标 {{ i + 1 }}</option>
              <option :value="m.goals.length">可以领奖</option>
              <option :value="m.goals.length + 1">已经结清</option>
            </select>
            <label class="stock-chk">
              <input v-model="stock" type="checkbox" />
              模拟物品充足
            </label>
          </div>
        </div>

        <div class="scroll-zone">
          <MerchantDialogue
            :mission="m"
            :entry="entry"
            :available="stock ? (m.goals[stage]?.amount ?? 0) : 0"
            @accept="stage = 0"
            @deliver="stage++"
            @claim="stage++"
            @back="stage = -1"
            @trade="message = '正式游戏中会打开黑市商店'; messageOk = true"
          />
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.mission-editor {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: #0d131a;
  color: #e6eef5;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-family: "Microsoft YaHei", system-ui, sans-serif;
}
.me-header {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 18px;
  background: #10161d;
  border-bottom: 1px solid rgba(255, 159, 64, 0.35);
}
.me-title-group {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.me-header h2 {
  margin: 0;
  font-size: 16px;
  color: #ff9f40;
  letter-spacing: 0.3px;
}
.en-sub {
  font-size: 11px;
  color: #7d8f9f;
  font-weight: 500;
}
.status-pill {
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 99px;
  border: 1px solid transparent;
}
.status-pill.ok {
  background: rgba(46, 229, 163, 0.14);
  border-color: rgba(46, 229, 163, 0.45);
  color: #6df0b8;
}
.status-pill.err {
  background: rgba(255, 107, 107, 0.16);
  border-color: rgba(255, 107, 107, 0.45);
  color: #ff9a9a;
}
.me-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.btn-publish {
  padding: 7px 14px;
  border-radius: 6px;
  border: 1px solid rgba(46, 229, 163, 0.65);
  background: rgba(46, 229, 163, 0.18);
  color: #7af5c4;
  font-weight: 700;
  font-size: 12.5px;
  cursor: pointer;
}
.btn-publish:hover:not(:disabled) {
  background: rgba(46, 229, 163, 0.28);
}
.btn-ghost {
  padding: 7px 12px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: #dce6f0;
  font-size: 12.5px;
  cursor: pointer;
}
.btn-ghost:hover {
  background: rgba(255, 255, 255, 0.14);
}

.me-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 230px minmax(320px, 1fr) 420px;
  overflow: hidden;
}
.col-list,
.col-main,
.col-dialogue {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  padding: 12px 14px;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
}
.col-dialogue {
  border-right: none;
  background: #10161e;
  gap: 10px;
}
.col-head,
.sec-bar,
.preview-head {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
.preview-head {
  margin-bottom: 0;
  margin-top: 2px;
}
.col-title {
  font-size: 12px;
  font-weight: 800;
  color: #f3c64f;
  letter-spacing: 0.3px;
}
.col-hint {
  font-size: 11px;
  color: #7d8f9f;
}
.scroll-zone {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 2px;
}
.col-mini-btns {
  display: flex;
  gap: 4px;
}
.btn-mini {
  padding: 3px 8px;
  border-radius: 5px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: #1c2631;
  color: #d6e2ec;
  font-size: 11px;
  cursor: pointer;
}
.btn-mini.primary {
  border-color: rgba(255, 159, 64, 0.55);
  background: rgba(255, 159, 64, 0.14);
  color: #ffbd73;
  font-weight: 700;
}
.btn-tiny {
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: #1a232d;
  color: #cbd7e3;
  font-size: 11px;
  cursor: pointer;
}
.btn-tiny.danger {
  color: #ff9a9a;
  border-color: rgba(255, 107, 107, 0.35);
}
.btn-tiny:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

/* Left Quest Cards */
.quest-card {
  width: 100%;
  text-align: left;
  background: #141c25;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  padding: 9px 10px;
  color: #d8e3ee;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.quest-card:hover {
  border-color: rgba(255, 159, 64, 0.45);
}
.quest-card.selected {
  background: rgba(255, 159, 64, 0.12);
  border-color: #ff9f40;
  color: #fff;
}
.qc-top {
  display: flex;
  align-items: center;
  gap: 6px;
}
.qc-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #64748b;
  flex-shrink: 0;
}
.qc-dot.pub {
  background: #2ee5a3;
  box-shadow: 0 0 6px rgba(46, 229, 163, 0.65);
}
.qc-title {
  font-size: 12.5px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.qc-meta {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #8ea0b2;
}
.qc-gold {
  color: #f3c64f;
  font-family: monospace;
}

/* Center Meta & Timeline */
.meta-card {
  background: #141c25;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 4px;
}
.meta-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.field.grow {
  flex: 1;
  min-width: 0;
}
.reward-field {
  width: 120px;
}
.qty-field {
  width: 76px;
}
.f-lbl {
  font-size: 11px;
  color: #8ea0b2;
}
.mission-editor :is(input, select, textarea) {
  background: #0e141c;
  color: #eef4f9;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 6px;
  padding: 6px 8px;
  font-size: 12.5px;
  font-family: inherit;
}
.mission-editor :is(input, select, textarea):focus {
  outline: none;
  border-color: #ff9f40;
}
.btn-del-quest {
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid rgba(255, 107, 107, 0.35);
  background: rgba(255, 107, 107, 0.1);
  color: #ff9a9a;
  font-size: 12px;
  cursor: pointer;
}
.btn-del-quest:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.goal-timeline {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.goal-card {
  background: #141c25;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-left: 3px solid #ff9f40;
  border-radius: 8px;
  padding: 9px 11px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.goal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.goal-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
}
.step-num {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #ff9f40;
  color: #10161d;
  font-size: 11px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
}
.goal-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 4px;
}
.goal-badge.kill {
  background: rgba(255, 107, 107, 0.16);
  color: #ff9494;
}
.goal-badge.give {
  background: rgba(243, 198, 79, 0.16);
  color: #f3c64f;
}
.goal-badge.inspect {
  background: rgba(92, 184, 255, 0.16);
  color: #7cc6ff;
}
.goal-fields {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.empty-goal {
  padding: 28px;
  text-align: center;
  border: 1px dashed rgba(255, 255, 255, 0.14);
  border-radius: 8px;
  color: #7d8f9f;
  font-size: 12.5px;
}

/* Right RPG Dialogue Composer */
.dlg-tabs {
  flex-shrink: 0;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
}
.dlg-tabs button {
  padding: 6px 4px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: #161f29;
  color: #9ab0c4;
  font-size: 11.5px;
  cursor: pointer;
}
.dlg-tabs button.active {
  border-color: #ff9f40;
  background: rgba(255, 159, 64, 0.16);
  color: #ffd099;
  font-weight: 700;
}
.dlg-composer {
  flex-shrink: 0;
  height: 196px;
  background: linear-gradient(180deg, #18222d, #111821);
  border: 1px solid rgba(243, 198, 79, 0.42);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dlg-composer-head {
  display: flex;
  align-items: center;
  gap: 9px;
}
.cmp-portrait {
  width: 36px;
  height: 36px;
  border-radius: 6px;
  border: 1px solid rgba(243, 198, 79, 0.4);
  background: #0d131a;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.cmp-portrait-sprite {
  width: 32px;
  height: 34px;
  background-image: url('/assets/characters/limezu/npc_trader.png');
  background-repeat: no-repeat;
  background-size: 768px 192px;
  background-position: -96px -14px;
  image-rendering: pixelated;
}
.cmp-speaker {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.nameplate {
  font-size: 11px;
  font-weight: 800;
  color: #f3c64f;
}
.cmp-stage-lbl {
  font-size: 10.5px;
  color: #8ea0b2;
}
.dlg-input {
  flex: 1;
  min-height: 0;
  resize: none;
  line-height: 1.5;
}
.dlg-choice-editor {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-top: 4px;
  border-top: 1px dashed rgba(255, 255, 255, 0.1);
}
.arrow {
  font-size: 10px;
  color: #ff9f40;
}
.ch-lbl {
  font-size: 11px;
  color: #f6d57a;
  white-space: nowrap;
}
.dlg-choice-editor input {
  flex: 1;
  min-width: 0;
  padding: 4px 7px;
  font-size: 12px;
}
.pv-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pv-controls select {
  padding: 3px 6px;
  font-size: 11.5px;
}
.stock-chk {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: #9ab0c4;
  white-space: nowrap;
}
</style>
