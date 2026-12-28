<script setup lang="ts">
import { useGameStore } from '@/core/gameStore';
import { computed } from 'vue';

const store = useGameStore();
const statusText = computed(() => {
  if (store.isPlaytest) return '地图试玩结束';
  if (store.raidMode === 'catastrophe') {
    return store.raidSummary?.status === 'extracted' ? '灾变行动通关' : '灾变行动失败';
  }
  return store.raidSummary?.status === 'extracted' ? 'SURVIVED // 成功撤离' : 'KIA // 阵亡';
});
</script>

<template>
  <div v-if="store.raidSummary" class="result-backdrop">
    <div class="result-card" :class="store.raidSummary.status">
      <div class="badge-status">
        {{ statusText }}
      </div>
      <h2>
        {{
          store.isPlaytest
            ? '试玩已结束，入场前的装备和物资已恢复。'
            : store.raidSummary.status === 'extracted'
            ? '战利品已安全带回仓库！'
            : '你在战区中倒下了，穿戴装备、口袋与背包物资已丢失，安全箱内物资已保留。'
        }}
      </h2>
      <p v-if="store.raidMode === 'catastrophe'" class="mode-settlement">本局积分、购买弹药和枪械强化已清零。</p>

      <div class="stats-grid">
        <div class="stat">
          <span class="lbl">行动时长</span>
          <span class="val">{{ store.raidSummary.durationSec }}s</span>
        </div>
        <div class="stat">
          <span class="lbl">击倒敌人</span>
          <span class="val">{{ store.raidSummary.kills }}</span>
        </div>
        <div class="stat">
          <span class="lbl">带出/保底物资</span>
          <span class="val">{{ store.raidSummary.lootCount }} 件</span>
        </div>
        <div class="stat">
          <span class="lbl">战利品价值</span>
          <span class="val gold">🪙 {{ store.raidSummary.totalValue.toLocaleString() }}</span>
        </div>
      </div>

      <button class="return-btn" @click="store.exitToHideout()">返回藏身处仓库</button>
    </div>
  </div>
</template>

<style scoped>
.result-backdrop {
  position: fixed;
  inset: 0;
  padding: clamp(8px, 2vh, 18px);
  background: rgba(6, 8, 12, 0.86);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 60;
}
.result-card {
  width: min(470px, 92vw);
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  background: rgba(11, 14, 19, 0.94);
  border: 1px solid rgba(57, 229, 182, 0.5);
  border-left: 4px solid #39e5b6;
  clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
  padding: clamp(14px, 2.5vh, 24px);
  text-align: center;
  color: #e8eef5;
  display: flex;
  flex-direction: column;
  gap: clamp(10px, 2vh, 16px);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.78);
}
.result-card.kia {
  border-color: rgba(255, 59, 48, 0.55);
  border-left-color: #ff3b30;
}
.badge-status {
  font-family: monospace;
  font-size: 19px;
  font-weight: 900;
  letter-spacing: 0.12em;
  color: #39e5b6;
}
.result-card.kia .badge-status {
  color: #ff4d45;
}
.result-card h2 {
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
  color: #b7c2d0;
}
.stats-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.mode-settlement { margin: 0; color: #aeb8c4; font-size: 12px; line-height: 1.5; }
.stat {
  background: rgba(16, 20, 27, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.18);
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lbl {
  font-family: monospace;
  font-size: 11px;
  color: #8c9bae;
}
.val {
  font-size: 18px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.val.gold { color: #ff9529; }
.return-btn {
  padding: 12px;
  border: 1px solid rgba(255, 149, 41, 0.65);
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%);
  background: linear-gradient(135deg, #ff7a00, #d95d00);
  color: #0b0d10;
  font-size: 14px;
  font-weight: 900;
  letter-spacing: 0.06em;
  cursor: pointer;
}
.return-btn:hover {
  filter: brightness(1.1);
}
</style>
