<script setup lang="ts">
import { computed } from 'vue';
import { useGameStore } from '@/core/gameStore';
import { ITEM_CATALOG } from '@/data/items';

const emit = defineEmits<{ (e: 'close'): void }>();
const store = useGameStore();

const allTrophies = computed(() =>
  Object.values(ITEM_CATALOG).filter(
    (def) =>
      def.category === 'valuable' && (def.rarity === 'legendary' || def.rarity === 'mythic')
  )
);
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-card">
      <header class="modal-head">
        <h2>传奇战利品陈列馆</h2>
        <button class="close-btn" @click="emit('close')">关闭</button>
      </header>

      <div class="modal-cols single">
        <!-- Trophy Showcase (Quests temporarily hidden) -->
        <section class="panel">
          <h3>大金 / 大红收藏陈列柜 ({{ store.showcase.length }}/{{ allTrophies.length }})</h3>
          <div class="trophy-grid">
            <div
              v-for="def in allTrophies"
              :key="def.id"
              class="trophy-card"
              :class="[
                `rarity-${def.rarity}`,
                { unlocked: store.showcase.includes(def.id) },
              ]"
            >
              <div class="t-badge">{{ def.rarity === 'mythic' ? '6级大红' : '5级大金' }}</div>
              <div class="t-name">{{ def.name }}</div>
              <div class="t-val">🪙 {{ def.baseValue.toLocaleString() }}</div>
              <div class="t-state">
                {{ store.showcase.includes(def.id) ? '★ 已点亮收藏' : '未带出' }}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  padding: clamp(8px, 1.5vh, 16px);
  background: rgba(6, 8, 12, 0.84);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 50;
}
.modal-card {
  width: min(560px, 94vw);
  max-height: calc(100dvh - 16px);
  background: rgba(11, 14, 19, 0.95);
  border: 1px solid rgba(175, 192, 212, 0.24);
  border-top: 2px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: #e8eef5;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.78);
}
.modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid rgba(255, 122, 0, 0.32);
  padding-bottom: 10px;
}
.modal-head h2 { margin: 0; font-size: 17px; letter-spacing: 0.04em; }
.close-btn {
  background: rgba(18, 23, 30, 0.9);
  color: #e4e8ec;
  border: 1px solid rgba(175, 192, 212, 0.24);
  padding: 6px 12px;
  cursor: pointer;
}
.close-btn:hover { border-color: #ff7a00; color: #ff9529; }
.modal-cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  overflow-y: auto;
}
.modal-cols.single {
  grid-template-columns: 1fr;
}
.panel {
  background: rgba(10, 12, 16, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.18);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.panel h3 { margin: 0; font-size: 14px; color: #c8d1dc; }
.quest-list { display: flex; flex-direction: column; gap: 8px; }
.quest-row {
  display: flex;
  align-items: center;
  gap: 10px;
  background: rgba(16, 20, 27, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.2);
  border-left: 3px solid #ff7a00;
  padding: 10px;
}
.q-info { flex: 1; }
.q-title { font-size: 13px; font-weight: 700; }
.q-desc { font-size: 11px; color: #8c9bae; margin: 2px 0; }
.q-prog { font-size: 11px; color: #ff9529; font-weight: 700; font-variant-numeric: tabular-nums; }
.claim-btn {
  background: linear-gradient(135deg, #ff7a00, #d95d00);
  color: #0b0d10;
  border: 1px solid rgba(255, 149, 41, 0.65);
  clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 0 100%);
  padding: 6px 11px;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
}
.claim-btn:disabled { background: #1e242c; border-color: #2c3541; color: #6c7886; cursor: not-allowed; }
.done-tag { font-size: 11px; color: #39e5b6; font-weight: 700; }
.trophy-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.trophy-card {
  background: rgba(16, 20, 27, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.18);
  padding: 9px;
  opacity: 0.45;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.trophy-card.unlocked { opacity: 1; }
.trophy-card.rarity-legendary.unlocked { border-color: #ff9529; background: #291d11; }
.trophy-card.rarity-mythic.unlocked { border-color: #ff3b30; background: #2e1316; }
.t-badge { font-size: 10px; font-weight: 700; color: #ff9529; }
.trophy-card.rarity-mythic .t-badge { color: #ff6b6b; }
.t-name { font-size: 12px; font-weight: 700; }
.t-val { font-size: 11px; color: #cfd6df; }
.t-state { font-size: 10px; color: #39e5b6; margin-top: 2px; }
</style>
