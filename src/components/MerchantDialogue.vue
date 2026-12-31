<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { goalText, type Mission, type JournalEntry } from '@/data/missions';

const p = defineProps<{ mission: Mission; entry?: JournalEntry; available: number }>();
defineEmits<{ accept: []; deliver: []; claim: []; trade: []; back: [] }>();

const asking = ref(false);
watch(() => p.mission.id, () => (asking.value = false));
const goal = computed(() => p.entry && p.mission.goals[p.entry.step]);
const dialogueText = computed(() => {
  if (asking.value) return p.mission.hint || '……这事儿我也不好说太细，你自己去看看。';
  if (!p.entry) return p.mission.offer || '最近外面风声紧，有桩差事你接不接？';
  if (p.entry.claimed || !goal.value) return p.mission.thanks || '干得漂亮，货款已经备好了。';
  return p.mission.ongoing || '事情办得怎么样了？';
});
</script>

<template>
  <section class="rpg-dialogue" role="region" aria-label="黑市商人对话">
    <div class="rpg-top">
      <div class="portrait-frame">
        <div class="portrait-sprite" aria-label="黑市商人头像"></div>
      </div>
      <div class="speaker-head">
        <div class="nameplate-row">
          <span class="nameplate">黑市商人</span>
          <span class="quest-title">{{ mission.title || '未命名委托' }}</span>
        </div>
        <div class="bubble-text">{{ dialogueText }}</div>
      </div>
    </div>

    <div class="meta-strip">
      <template v-if="goal">
        <span class="obj-tag">当前目标</span>
        <span class="obj-text">
          {{ goalText(goal) }}
          <strong>{{ goal.kind === 'give' ? available : entry?.count ?? 0 }} / {{ goal.amount }}</strong>
        </span>
      </template>
      <template v-else-if="!entry">
        <span class="obj-tag gold">委托报酬</span>
        <span class="obj-text">{{ mission.reward.toLocaleString() }} 卢布</span>
      </template>
      <template v-else-if="!entry.claimed">
        <span class="obj-tag done">可交付</span>
        <span class="obj-text">全部目标已完成，可领取 {{ mission.reward.toLocaleString() }} 卢布</span>
      </template>
      <template v-else>
        <span class="obj-tag done">已结清</span>
        <span class="obj-text">委托已归档</span>
      </template>
    </div>

    <div class="choices">
      <button v-if="asking" type="button" class="choice-btn" @click="asking = false">
        <span class="arrow">◀</span>
        <span>回到刚才的话题</span>
      </button>
      <template v-else>
        <button
          v-if="mission.question && !entry?.claimed"
          type="button"
          class="choice-btn ask"
          @click="asking = true"
        >
          <span class="arrow">▶</span>
          <span>{{ mission.question }}</span>
        </button>
        <button v-if="!entry" type="button" class="choice-btn primary" @click="$emit('accept')">
          <span class="arrow">▶</span>
          <span>接下委托</span>
        </button>
        <button
          v-else-if="goal?.kind === 'give'"
          type="button"
          class="choice-btn primary"
          :disabled="available < goal.amount"
          @click="$emit('deliver')"
        >
          <span class="arrow">▶</span>
          <span>上交物品（{{ available }}/{{ goal.amount }}）</span>
        </button>
        <button
          v-else-if="!goal && !entry.claimed"
          type="button"
          class="choice-btn primary"
          @click="$emit('claim')"
        >
          <span class="arrow">▶</span>
          <span>交差 · 领取 {{ mission.reward.toLocaleString() }} 卢布</span>
        </button>
        <button type="button" class="choice-btn" @click="$emit('trade')">
          <span class="arrow">▶</span>
          <span>看看货摊</span>
        </button>
        <button type="button" class="choice-btn muted" @click="$emit('back')">
          <span class="arrow">▶</span>
          <span>先离开</span>
        </button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.rpg-dialogue {
  background: linear-gradient(180deg, #161f29 0%, #10161d 100%);
  border: 1px solid rgba(255, 159, 64, 0.45);
  border-radius: 10px;
  padding: 12px 14px;
  color: #e6eef5;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.06);
}
.rpg-top {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}
.portrait-frame {
  width: 58px;
  height: 58px;
  flex-shrink: 0;
  border-radius: 8px;
  border: 1px solid rgba(243, 198, 79, 0.45);
  background: radial-gradient(circle at 50% 35%, #273545, #0e141b);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.portrait-sprite {
  width: 48px;
  height: 54px;
  background-image: url('/assets/characters/limezu/npc_trader.png');
  background-repeat: no-repeat;
  background-size: 1152px 288px;
  background-position: -144px -18px;
  image-rendering: pixelated;
}
.speaker-head {
  flex: 1;
  min-width: 0;
}
.nameplate-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 5px;
  flex-wrap: wrap;
}
.nameplate {
  background: rgba(243, 198, 79, 0.18);
  border: 1px solid rgba(243, 198, 79, 0.5);
  color: #f3c64f;
  font-size: 11px;
  font-weight: 800;
  padding: 1px 7px;
  border-radius: 4px;
}
.quest-title {
  font-size: 13px;
  font-weight: 700;
  color: #dce6f0;
}
.bubble-text {
  font-size: 13px;
  line-height: 1.55;
  color: #eef4f9;
  white-space: pre-line;
  min-height: 40px;
}
.meta-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 9px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.28);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 12px;
}
.obj-tag {
  font-size: 10px;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(92, 184, 255, 0.16);
  color: #7cc6ff;
  border: 1px solid rgba(92, 184, 255, 0.4);
  flex-shrink: 0;
}
.obj-tag.gold {
  background: rgba(243, 198, 79, 0.16);
  color: #f3c64f;
  border-color: rgba(243, 198, 79, 0.45);
}
.obj-tag.done {
  background: rgba(46, 229, 163, 0.16);
  color: #5ef2b9;
  border-color: rgba(46, 229, 163, 0.45);
}
.obj-text {
  color: #cfdbe6;
}
.obj-text strong {
  margin-left: 6px;
  font-family: monospace;
  color: #fff;
}
.choices {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.choice-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: #dbe5ef;
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease, transform 0.1s ease;
}
.choice-btn:hover:not(:disabled) {
  border-color: #ff9f40;
  background: rgba(255, 159, 64, 0.12);
  color: #fff;
  transform: translateX(2px);
}
.choice-btn.primary {
  border-color: rgba(46, 229, 163, 0.48);
  background: rgba(46, 229, 163, 0.12);
  color: #8af7cc;
  font-weight: 700;
}
.choice-btn.primary:hover:not(:disabled) {
  border-color: #2ee5a3;
  background: rgba(46, 229, 163, 0.22);
}
.choice-btn.ask {
  border-color: rgba(243, 198, 79, 0.35);
  color: #f6d57a;
}
.choice-btn.muted {
  color: #8ea0b2;
}
.choice-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.arrow {
  font-size: 10px;
  color: #ff9f40;
  flex-shrink: 0;
}
.choice-btn.primary .arrow {
  color: #2ee5a3;
}
</style>
