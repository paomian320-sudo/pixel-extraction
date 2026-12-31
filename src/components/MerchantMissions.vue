<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useGameStore } from '@/core/gameStore';
import { goalText, publications, type Mission } from '@/data/missions';
import { compositeWardrobeToCanvas, loadSavedWardrobe } from '@/data/wardrobe';

const store = useGameStore();
const emit = defineEmits<{ close: []; trade: [] }>();

type Speaker = 'npc' | 'player';
interface ChatBubble {
  id: number;
  speaker: Speaker;
  text: string;
  missionCard?: {
    title: string;
    reward: number;
    goals: { text: string; progress?: string; done?: boolean }[];
    statusLabel?: string;
    statusCls?: string;
  };
}

const playerAvatarUrl = ref('/assets/characters/limezu/stand_scout_1.png');
const streamRef = ref<HTMLElement | null>(null);
const selectedId = ref('');
const asking = ref(false);
let nextBubbleId = 1;
let replyTimer: number | null = null;

const bubbles = ref<ChatBubble[]>([
  {
    id: nextBubbleId++,
    speaker: 'npc',
    text: '货刚到，你是想直接逛逛摊子，还是接点外面的差事？',
  },
]);

const missions = computed(() =>
  Array.from(
    new Map(
      [...publications.value, ...Object.values(store.missionJournal).map((e) => e.mission)].map((m) => [m.id, m])
    ).values()
  )
);
const mission = computed(() => missions.value.find((m) => m.id === selectedId.value));
const entry = computed(() => (selectedId.value ? store.missionJournal[selectedId.value] : undefined));
const goal = computed(() => entry.value?.mission.goals[entry.value.step]);
const available = computed(() =>
  store.stash.filter((i) => i.defId === goal.value?.target).reduce((sum, i) => sum + i.quantity, 0)
);

function statusOf(m: Mission): { sym: string; label: string; cls: string } {
  const e = store.missionJournal[m.id];
  if (e?.claimed) return { sym: '✓', label: '已完成', cls: 'done' };
  if (e && !e.mission.goals[e.step]) return { sym: '?', label: '可交付', cls: 'claim' };
  if (e) return { sym: '…', label: '进行中', cls: 'active' };
  return { sym: '!', label: '可接取', cls: 'avail' };
}

function scrollToBottom() {
  nextTick(() => {
    if (streamRef.value) {
      streamRef.value.scrollTop = streamRef.value.scrollHeight;
    }
  });
}

function pushBubble(bubble: Omit<ChatBubble, 'id'>) {
  bubbles.value.push({ id: nextBubbleId++, ...bubble });
  scrollToBottom();
}

function npcReply(text: string, missionCard?: ChatBubble['missionCard']) {
  if (replyTimer !== null) window.clearTimeout(replyTimer);
  replyTimer = window.setTimeout(() => {
    pushBubble({ speaker: 'npc', text, missionCard });
    replyTimer = null;
  }, 160);
}

function buildMissionCard(m: Mission): ChatBubble['missionCard'] {
  const e = store.missionJournal[m.id];
  const st = statusOf(m);
  const goals = m.goals.map((g, idx) => {
    if (!e) {
      return { text: goalText(g) };
    }
    if (e.claimed || idx < e.step) {
      return { text: goalText(g), progress: `${g.amount} / ${g.amount}`, done: true };
    }
    if (idx === e.step) {
      const cur = g.kind === 'give'
        ? store.stash.filter((i) => i.defId === g.target).reduce((sum, i) => sum + i.quantity, 0)
        : e.count;
      return { text: goalText(g), progress: `${cur} / ${g.amount}`, done: false };
    }
    return { text: goalText(g), progress: `0 / ${g.amount}`, done: false };
  });
  return {
    title: m.title,
    reward: m.reward,
    goals,
    statusLabel: st.label,
    statusCls: st.cls,
  };
}

function openMission(m: Mission) {
  selectedId.value = m.id;
  asking.value = false;
  const e = store.missionJournal[m.id];
  const g = e?.mission.goals[e.step];
  pushBubble({ speaker: 'player', text: `跟我说说「${m.title}」的事吧。` });
  const line = !e
    ? m.offer || '最近外面风声紧，有桩差事你接不接？'
    : e.claimed || !g
    ? m.thanks || '干得漂亮，货款已经备好了。'
    : m.ongoing || '事情办得怎么样了？';
  npcReply(line, buildMissionCard(m));
}

function askQuestion() {
  if (!mission.value?.question) return;
  asking.value = true;
  pushBubble({ speaker: 'player', text: mission.value.question });
  npcReply(mission.value.hint || '这事儿你自己留个心眼就行。');
}

function acceptCurrent() {
  if (!mission.value) return;
  const m = mission.value;
  store.acceptMission(m.id);
  pushBubble({ speaker: 'player', text: '行，这活我接下了。' });
  npcReply('爽快，办妥了随时回来找我结账。', buildMissionCard(m));
}

function deliverCurrent() {
  if (!mission.value) return;
  const m = mission.value;
  store.deliverMission(m.id);
  pushBubble({ speaker: 'player', text: '你要的东西我带来啦。' });
  npcReply(m.ongoing || '不错，收到了。下一步也拜托你。', buildMissionCard(m));
}

function claimCurrent() {
  if (!mission.value) return;
  const m = mission.value;
  store.claimMission(m.id);
  pushBubble({ speaker: 'player', text: '差事办完了，来结个账。' });
  npcReply(m.thanks || `痛快！这是说好的 ${m.reward.toLocaleString()} 卢布。`, buildMissionCard(m));
}

function backToTopics() {
  selectedId.value = '';
  asking.value = false;
  pushBubble({ speaker: 'player', text: '换个话题吧。' });
  npcReply('行，还想聊点什么，或者直接逛摊？');
}

function goTrade() {
  emit('trade');
}

async function preparePlayerAvatar() {
  try {
    const sel = loadSavedWardrobe();
    const sheet = await compositeWardrobeToCanvas(sel);
    // 导出朝左站立头像 (frame 2: x=64, 居中裁切脸与肩 y=20, 32x32)
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 64;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sheet, 64, 20, 32, 32, 0, 0, 64, 64);
    playerAvatarUrl.value = cv.toDataURL('image/png');
  } catch {
    // fallback keeps default stand_scout_1.png
  }
}

onMounted(() => {
  void preparePlayerAvatar();
  scrollToBottom();
});

onUnmounted(() => {
  if (replyTimer !== null) window.clearTimeout(replyTimer);
});
</script>

<template>
  <div class="vn-shade" @click.self="$emit('close')">
    <article class="vn-dialog" role="dialog" aria-label="黑市商人对话">
      <!-- 顶部简洁标题栏 -->
      <header class="vn-header">
        <div class="vn-title-row">
          <span class="vn-brand">黑市商人</span>
          <span class="vn-sub">{{ mission ? mission.title : '营地对话' }}</span>
        </div>
        <button type="button" class="vn-close" @click="$emit('close')">离开 [ESC]</button>
      </header>

      <!-- 全宽气泡聊天区（每条气泡自带小头像，消除左右空洞） -->
      <main ref="streamRef" class="vn-stream">
        <div
          v-for="b in bubbles"
          :key="b.id"
          class="bubble-row"
          :class="b.speaker"
        >
          <!-- 左侧商人小头像 -->
          <div v-if="b.speaker === 'npc'" class="mini-avatar trader" title="黑市商人">
            <div class="trader-sprite"></div>
          </div>

          <div class="bubble" :class="b.speaker">
            <div class="bubble-text">{{ b.text }}</div>
            <div v-if="b.missionCard" class="bubble-card">
              <div class="bc-top">
                <span class="bc-title">{{ b.missionCard.title }}</span>
                <span class="bc-status" :class="b.missionCard.statusCls">{{ b.missionCard.statusLabel }}</span>
              </div>
              <div
                v-for="(gl, gi) in b.missionCard.goals"
                :key="gi"
                class="bc-goal"
                :class="{ done: gl.done }"
              >
                <span>{{ gl.done ? '✓ ' : '· ' }}{{ gl.text }}</span>
                <strong v-if="gl.progress">{{ gl.progress }}</strong>
              </div>
              <div class="bc-reward">报酬 {{ b.missionCard.reward.toLocaleString() }} 卢布</div>
            </div>
          </div>

          <!-- 右侧玩家小头像（实时换装） -->
          <div v-if="b.speaker === 'player'" class="mini-avatar player" title="我">
            <img :src="playerAvatarUrl" alt="我" class="player-img pixel-art" />
          </div>
        </div>
      </main>

      <!-- 底部清爽 RPG 菜单行（去厚重边框，固定高度无多余滚动条） -->
      <footer class="vn-choices">
        <template v-if="mission">
          <button v-if="asking" type="button" class="choice-row" @click="asking = false; backToTopics()">
            <span class="arr">◀</span>
            <span class="ch-txt">回到话题列表</span>
          </button>
          <template v-else>
            <button
              v-if="mission.question && !entry?.claimed"
              type="button"
              class="choice-row ask"
              @click="askQuestion"
            >
              <span class="arr">▶</span>
              <span class="ch-txt">{{ mission.question }}</span>
            </button>
            <button v-if="!entry" type="button" class="choice-row primary" @click="acceptCurrent">
              <span class="arr">▶</span>
              <span class="ch-txt">接下委托</span>
              <span class="ch-meta">{{ mission.reward.toLocaleString() }} 卢布</span>
            </button>
            <button
              v-else-if="goal?.kind === 'give'"
              type="button"
              class="choice-row primary"
              :disabled="available < goal.amount"
              @click="deliverCurrent"
            >
              <span class="arr">▶</span>
              <span class="ch-txt">上交物品</span>
              <span class="ch-meta">{{ available }}/{{ goal.amount }}</span>
            </button>
            <button
              v-else-if="!goal && !entry.claimed"
              type="button"
              class="choice-row primary"
              @click="claimCurrent"
            >
              <span class="arr">▶</span>
              <span class="ch-txt">交差领奖</span>
              <span class="ch-meta">+{{ mission.reward.toLocaleString() }} 卢布</span>
            </button>
            <button type="button" class="choice-row" @click="goTrade">
              <span class="arr">▶</span>
              <span class="ch-txt">看看货摊</span>
              <span class="ch-meta">[F]</span>
            </button>
            <button type="button" class="choice-row muted" @click="backToTopics">
              <span class="arr">◀</span>
              <span class="ch-txt">聊别的</span>
            </button>
          </template>
        </template>

        <template v-else>
          <button type="button" class="choice-row primary" @click="goTrade">
            <span class="arr">▶</span>
            <span class="ch-txt">交易 · 查看商品</span>
            <span class="ch-meta">[F]</span>
          </button>
          <button
            v-for="m in missions"
            :key="m.id"
            type="button"
            class="choice-row quest"
            :class="statusOf(m).cls"
            @click="openMission(m)"
          >
            <span class="q-sym" :class="statusOf(m).cls">{{ statusOf(m).sym }}</span>
            <span class="ch-txt">{{ m.title }}</span>
            <span class="ch-meta">{{ statusOf(m).label }} · {{ m.reward.toLocaleString() }} G</span>
          </button>
        </template>
      </footer>
    </article>
  </div>
</template>

<style scoped>
.vn-shade {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(6, 10, 14, 0.72);
  backdrop-filter: blur(3px);
  pointer-events: auto;
}
/* 固定尺寸外框，遵循 AGENTS.md 禁止弹窗尺寸跳动规范 */
.vn-dialog {
  width: min(640px, 94vw);
  height: min(510px, calc(100dvh - 32px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #10161e;
  border: 1px solid rgba(255, 159, 64, 0.36);
  border-radius: 12px;
  color: #e6eef5;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
  font-family: "Microsoft YaHei", system-ui, sans-serif;
}
.vn-header {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 16px;
  background: #141c26;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.vn-title-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.vn-brand {
  font-size: 15px;
  font-weight: 800;
  color: #ff9f40;
}
.vn-sub {
  font-size: 12px;
  color: #7d8f9f;
}
.vn-close {
  padding: 4px 10px;
  border-radius: 6px;
  border: none;
  background: rgba(255, 255, 255, 0.08);
  color: #cfdbe6;
  font-size: 12px;
  cursor: pointer;
}
.vn-close:hover {
  background: rgba(255, 255, 255, 0.16);
  color: #fff;
}

/* 全宽气泡聊天流 */
.vn-stream {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: #0f151d;
}
.bubble-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  animation: bubble-pop 0.18s ease-out;
}
.bubble-row.npc {
  justify-content: flex-start;
}
.bubble-row.player {
  justify-content: flex-end;
}
@keyframes bubble-pop {
  0% { opacity: 0; transform: translateY(6px); }
  100% { opacity: 1; transform: translateY(0); }
}

.mini-avatar {
  width: 42px;
  height: 42px;
  border-radius: 8px;
  flex-shrink: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #1a2430;
}
.mini-avatar.trader {
  box-shadow: inset 0 0 0 1px rgba(243, 198, 79, 0.38);
}
.mini-avatar.player {
  box-shadow: inset 0 0 0 1px rgba(46, 229, 163, 0.38);
}
.trader-sprite {
  width: 42px;
  height: 42px;
  /* npc_trader.png: 768x192, 24x3 frames @ 32x64; frame 0 = 朝右，裁切脸部与肩 y=20..52 (1.3125x) */
  background-image: url('/assets/characters/limezu/npc_trader.png');
  background-repeat: no-repeat;
  background-size: 1008px 252px;
  background-position: 0 -26px;
  image-rendering: pixelated;
}
.player-img {
  width: 42px;
  height: 42px;
  image-rendering: pixelated;
}

.bubble {
  max-width: 78%;
  padding: 9px 13px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.55;
  white-space: pre-line;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bubble.npc {
  background: #1a2430;
  border-top-left-radius: 2px;
  color: #edf3f8;
}
.bubble.player {
  background: rgba(46, 229, 163, 0.14);
  border-top-right-radius: 2px;
  color: #d6ffee;
}
.bubble-card {
  padding: 8px 10px;
  border-radius: 7px;
  background: rgba(0, 0, 0, 0.28);
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
}
.bc-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.bc-title {
  font-weight: 800;
  color: #fff;
}
.bc-status {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 700;
}
.bc-status.avail { background: rgba(243, 198, 79, 0.18); color: #f3c64f; }
.bc-status.active { background: rgba(92, 184, 255, 0.18); color: #7cc6ff; }
.bc-status.claim { background: rgba(46, 229, 163, 0.2); color: #5ef2b9; }
.bc-status.done { background: rgba(255, 255, 255, 0.08); color: #9aa7b4; }
.bc-goal {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: #c9d6e2;
}
.bc-goal strong {
  color: #fff;
  font-family: monospace;
}
.bc-goal.done {
  color: #6df0b8;
  opacity: 0.85;
}
.bc-goal.done strong {
  color: #6df0b8;
}
.bc-reward {
  color: #f3c64f;
  font-family: monospace;
  font-size: 11.5px;
}

/* 底部清爽 RPG 菜单行（去厚重边框，固定高度恰好容下 4 项无滚动条） */
.vn-choices {
  flex-shrink: 0;
  height: 162px;
  overflow-y: auto;
  padding: 8px 10px;
  background: #141c26;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.choice-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 12px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #dce6f0;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease, padding-left 0.12s ease;
}
.choice-row:hover:not(:disabled) {
  background: rgba(255, 159, 64, 0.14);
  color: #fff;
  padding-left: 16px;
}
.choice-row:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.choice-row.primary {
  color: #6df0b8;
  font-weight: 700;
}
.choice-row.primary:hover:not(:disabled) {
  background: rgba(46, 229, 163, 0.16);
  color: #a6ffdc;
}
.choice-row.ask {
  color: #f6d57a;
}
.choice-row.muted {
  color: #8496a8;
}
.arr {
  font-size: 10px;
  color: #ff9f40;
  width: 12px;
  flex-shrink: 0;
}
.choice-row.primary .arr {
  color: #2ee5a3;
}
.ch-txt {
  flex: 1;
  min-width: 0;
}
.ch-meta {
  font-size: 11.5px;
  color: #8ea0b2;
  font-family: monospace;
  flex-shrink: 0;
}
.q-sym {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 900;
  flex-shrink: 0;
}
.q-sym.avail { background: rgba(243, 198, 79, 0.2); color: #f3c64f; }
.q-sym.active { background: rgba(92, 184, 255, 0.2); color: #7cc6ff; }
.q-sym.claim { background: rgba(46, 229, 163, 0.22); color: #5ef2b9; }
.q-sym.done { background: rgba(255, 255, 255, 0.08); color: #9aa7b4; }
</style>
