<script setup lang="ts">
import { computed, ref } from 'vue';
import { RARITY_CONFIG } from '@/config/gameConfig';
import { useGameStore } from '@/core/gameStore';
import { getItemDef } from '@/data/items';
import {
  getNextSafeBoxTierDef,
  getSafeBoxTierDef,
  SAFEBOX_UPGRADE_TIERS,
  type SafeBoxLevel,
} from '@/data/safeBoxUpgrade';

const props = defineProps<{ embedded?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const store = useGameStore();
const feedbackMsg = ref('');

const curTier = computed(() => getSafeBoxTierDef(store.safeBoxLevel));
const nextTier = computed(() => getNextSafeBoxTierDef(store.safeBoxLevel));

const allLevels: SafeBoxLevel[] = [1, 2, 3, 4];

function getOwnedCount(defId: string): number {
  return store.stash.reduce((s, it) => (it.defId === defId ? s + it.quantity : s), 0);
}

const canUpgradeNow = computed(() => {
  const nxt = nextTier.value;
  if (!nxt) return false;
  if (store.roubles < nxt.costRoubles) return false;
  return nxt.materials.every((m) => getOwnedCount(m.defId) >= m.count);
});

function handleUpgrade(): void {
  const res = store.upgradeSafeBox();
  feedbackMsg.value = res.message;
}
</script>

<template>
  <div
    :class="props.embedded ? 'sb-embedded-root' : 'sb-backdrop'"
    @mousedown.stop
    @click.self="!props.embedded && emit('close')"
  >
    <div class="sb-modal" :class="{ embedded: props.embedded }">
      <header class="sb-header">
        <div>
          <h2>隐匿安全箱扩容</h2>
          <p>安全箱内物品阵亡不掉落 · 缴纳金币与仓库收藏品即可永久扩容</p>
        </div>
        <button v-if="!props.embedded" class="sb-close" @click="emit('close')">✕ 关闭</button>
      </header>

      <div class="sb-tiers-strip">
        <div
          v-for="lv in allLevels"
          :key="lv"
          class="tier-pill"
          :class="{
            done: store.safeBoxLevel > lv,
            current: store.safeBoxLevel === lv,
            next: nextTier?.level === lv,
          }"
        >
          <span class="tp-lv">Lv.{{ lv }}</span>
          <span class="tp-name">{{ SAFEBOX_UPGRADE_TIERS[lv].name }}</span>
          <span class="tp-size">{{ SAFEBOX_UPGRADE_TIERS[lv].cols }}×{{ SAFEBOX_UPGRADE_TIERS[lv].rows }}</span>
        </div>
      </div>

      <div class="sb-compare">
        <div class="sb-box-card">
          <div class="bc-title">当前：{{ curTier.name }} ({{ curTier.cols }}×{{ curTier.rows }})</div>
          <div
            class="preview-grid"
            :style="{
              gridTemplateColumns: `repeat(${curTier.cols}, 30px)`,
            }"
          >
            <div v-for="i in curTier.cols * curTier.rows" :key="i" class="preview-cell cur"></div>
          </div>
          <p class="bc-desc">{{ curTier.description }}</p>
        </div>

        <div class="sb-arrow">➜</div>

        <div v-if="nextTier" class="sb-box-card next-card">
          <div class="bc-title gold">下一级：{{ nextTier.name }} ({{ nextTier.cols }}×{{ nextTier.rows }})</div>
          <div
            class="preview-grid"
            :style="{
              gridTemplateColumns: `repeat(${nextTier.cols}, 30px)`,
            }"
          >
            <div v-for="i in nextTier.cols * nextTier.rows" :key="i" class="preview-cell nxt"></div>
          </div>
          <p class="bc-desc">{{ nextTier.description }}</p>
        </div>
        <div v-else class="sb-box-card max-card">
          <div class="bc-title max">已达终极等级</div>
          <div class="max-tag">MAX 3×3</div>
          <p class="bc-desc">你已解锁最高规格的钛金安全箱！</p>
        </div>
      </div>

      <div v-if="nextTier" class="sb-req-section">
        <div class="req-head">
          <span>扩容所需缴纳</span>
          <span class="req-balance">当前金币：{{ store.roubles.toLocaleString() }}</span>
        </div>
        <div class="req-list">
          <div class="req-chip" :class="store.roubles >= nextTier.costRoubles ? 'ok' : 'lack'">
            <span>金币</span>
            <strong>{{ store.roubles.toLocaleString() }} / {{ nextTier.costRoubles.toLocaleString() }}</strong>
          </div>
          <div
            v-for="mat in nextTier.materials"
            :key="mat.defId"
            class="req-chip"
            :style="{
              borderColor: RARITY_CONFIG[getItemDef(mat.defId).rarity]?.color,
              color: RARITY_CONFIG[getItemDef(mat.defId).rarity]?.color,
            }"
          >
            <img v-if="getItemDef(mat.defId).icon" :src="getItemDef(mat.defId).icon" class="mat-icon pixel-art" />
            <span>{{ getItemDef(mat.defId).name }}</span>
            <strong :class="getOwnedCount(mat.defId) >= mat.count ? 'cnt-ok' : 'cnt-lack'">
              {{ getOwnedCount(mat.defId) }} / {{ mat.count }}
            </strong>
          </div>
        </div>
      </div>

      <footer class="sb-footer">
        <span class="sb-msg">{{ feedbackMsg || '材料将仅从特勤仓库中扣除。' }}</span>
        <button
          v-if="nextTier"
          class="sb-up-btn"
          :disabled="!canUpgradeNow"
          @click="handleUpgrade"
        >
          缴纳材料并扩容至 {{ nextTier.cols }}×{{ nextTier.rows }}
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.sb-backdrop {
  position: fixed;
  inset: 0;
  z-index: 55;
  background: rgba(6, 9, 13, 0.82);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(8px, 1.5vh, 16px);
}
.sb-modal {
  width: min(680px, 95vw);
  height: min(560px, calc(100dvh - 32px));
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  background: #12171e;
  border: 1px solid #354352;
  border-radius: 10px;
  padding: 14px 18px;
  color: #e6edf5;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.7);
}
.sb-embedded-root {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.sb-modal.embedded {
  width: 100%;
  height: 100%;
  max-height: none;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  border: none;
  border-radius: 0;
  box-shadow: none;
  background: transparent;
  padding: 2px;
}
.sb-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #242e39;
  padding-bottom: 10px;
}
.sb-header h2 {
  margin: 0;
  font-size: 16px;
  color: #f3c64f;
}
.sb-header p {
  margin: 2px 0 0;
  font-size: 11px;
  color: #8b98a6;
}
.sb-close {
  padding: 5px 11px;
  border-radius: 5px;
  border: 1px solid #384656;
  background: #1e2630;
  color: #d6e0ea;
  cursor: pointer;
}
.sb-tiers-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}
.tier-pill {
  background: #171e26;
  border: 1px solid #28323f;
  border-radius: 6px;
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  font-size: 11px;
  color: #8a97a6;
}
.tier-pill.done {
  border-color: rgba(94, 242, 157, 0.45);
  color: #7ee3ad;
}
.tier-pill.current {
  background: #1e2c3a;
  border-color: #4f88c6;
  color: #ffffff;
}
.tier-pill.next {
  border-color: rgba(243, 198, 79, 0.65);
  color: #f3c64f;
}
.tp-lv {
  font-weight: 800;
}
.tp-size {
  font-family: monospace;
  font-size: 10px;
}
.sb-compare {
  display: flex;
  align-items: center;
  gap: 14px;
}
.sb-box-card {
  flex: 1;
  background: #161d25;
  border: 1px solid #26313d;
  border-radius: 8px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  min-height: 138px;
  justify-content: center;
}
.sb-box-card.next-card {
  border-color: rgba(243, 198, 79, 0.45);
}
.bc-title {
  font-size: 12px;
  font-weight: 700;
}
.bc-title.gold {
  color: #f3c64f;
}
.bc-title.max {
  color: #5ef29d;
}
.preview-grid {
  display: grid;
  gap: 4px;
  padding: 8px;
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 6px;
}
.preview-cell {
  width: 30px;
  height: 30px;
  border-radius: 3px;
}
.preview-cell.cur {
  background: rgba(79, 136, 198, 0.25);
  border: 1px solid #4f88c6;
}
.preview-cell.nxt {
  background: rgba(243, 198, 79, 0.22);
  border: 1px solid #f3c64f;
}
.bc-desc {
  margin: 0;
  font-size: 11px;
  color: #93a1b0;
  text-align: center;
  line-height: 1.45;
}
.sb-arrow {
  font-size: 22px;
  color: #f3c64f;
  font-weight: 800;
}
.max-tag {
  padding: 10px 18px;
  border-radius: 6px;
  background: rgba(94, 242, 157, 0.14);
  border: 1px solid rgba(94, 242, 157, 0.5);
  color: #5ef29d;
  font-size: 18px;
  font-weight: 800;
}
.sb-req-section {
  background: #141a22;
  border: 1px solid #25303c;
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.req-head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: #b4c0cc;
}
.req-balance {
  color: #f3c64f;
  font-weight: 700;
}
.req-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.req-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 5px;
  font-size: 12px;
  border: 1px solid #2b3744;
  background: #10151b;
}
.req-chip.ok {
  color: #5ef29d;
  border-color: rgba(94, 242, 157, 0.45);
  background: rgba(46, 204, 113, 0.1);
}
.req-chip.lack {
  color: #ff8e8e;
  border-color: rgba(255, 77, 79, 0.45);
  background: rgba(255, 77, 79, 0.1);
}
.cnt-ok {
  color: #5ef29d;
}
.cnt-lack {
  color: #ff6b6b;
}
.mat-icon {
  width: 18px;
  height: 18px;
  object-fit: contain;
}
.sb-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding-top: 6px;
  border-top: 1px solid #242e39;
}
.sb-msg {
  font-size: 11px;
  color: #93a1b0;
}
.sb-up-btn {
  padding: 8px 16px;
  border-radius: 5px;
  border: 1px solid #f3c64f;
  background: linear-gradient(135deg, #d99b1e, #b87c0d);
  color: #101418;
  font-weight: 800;
  font-size: 12px;
  cursor: pointer;
}
.sb-up-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

@media (max-height: 760px), (max-width: 960px), (pointer: coarse) {
  .sb-backdrop {
    padding: 6px;
  }
  .sb-modal {
    width: min(680px, 96vw);
    max-height: calc(100dvh - 12px);
    padding: 10px 14px;
    gap: 8px;
  }
  .sb-box-card {
    min-height: 112px;
    padding: 8px;
    gap: 6px;
  }
  .preview-cell {
    width: 24px;
    height: 24px;
  }
  .sb-up-btn {
    padding: 6px 12px;
    font-size: 11px;
  }
}
</style>
