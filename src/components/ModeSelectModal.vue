<script setup lang="ts">
import { ref } from 'vue';
import type { MapDocument } from '@/data/mapCatalog';
import { buildMapDocumentFromTiled, loadTiledMap, STANDALONE_TILED_MAPS } from '@/game/map/tiledLoader';
import { TIME_OF_DAY_ORDER, TIME_OF_DAY_PRESETS, type TimeOfDayId } from '@/game/map/timeOfDay';

const props = defineProps<{
  open: boolean;
  inSquad?: boolean;
  isHost?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  selectTiled: [doc: MapDocument, timeOfDay: TimeOfDayId];
}>();

const selectedTiledId = ref(STANDALONE_TILED_MAPS[0]?.id ?? 'scrapyard');
const selectedTimeOfDay = ref<TimeOfDayId>('evening');
const tiledLoading = ref(false);
const tiledError = ref('');

async function selectStandaloneTiled(): Promise<void> {
  if (tiledLoading.value) return;
  if (props.inSquad && props.isHost === false) return;
  const def = STANDALONE_TILED_MAPS.find((m) => m.id === selectedTiledId.value);
  if (!def) return;
  tiledLoading.value = true;
  tiledError.value = '';
  try {
    const loaded = await loadTiledMap(def.url);
    const doc = buildMapDocumentFromTiled(def, loaded);
    emit('selectTiled', doc, selectedTimeOfDay.value);
  } catch (err) {
    tiledError.value = err instanceof Error ? err.message : '加载位面地图失败';
  } finally {
    tiledLoading.value = false;
  }
}
</script>

<template>
  <div v-if="open" class="mode-overlay" @click.self="emit('close')">
    <div class="mode-modal">
      <div class="mode-header">
        <div>
          <span class="mode-kicker">INFINITE DUNGEON // 位面穿越</span>
          <h2>选择位面副本</h2>
        </div>
        <button class="close-btn" @click="emit('close')">✕</button>
      </div>

      <section class="mode-card tiled-card" :class="{ 'squad-disabled': inSquad && isHost === false }">
        <div class="mode-badge tiled-badge">DIMENSION RIFT // 搜打撤副本</div>
        <p class="mode-desc">
          <template v-if="selectedTiledId === 'tideway'">单人练习或双人对决。每 12 秒两岸各出三只怪物，护送己方兵线攻破敌方水晶。联机中击败对手也可获胜。</template>
          <template v-else>选择要穿越的目标世界与时段光影。搜刮物资并活着抵达撤离点即可带回安全屋（战局内按 <kbd>F8</kbd> 可随时切换时段）。</template>
        </p>

        <label class="map-picker">
          <span>目标位面</span>
          <select v-model="selectedTiledId" :disabled="(inSquad && isHost === false) || tiledLoading">
            <option v-for="m in STANDALONE_TILED_MAPS" :key="m.id" :value="m.id">
              {{ m.label }}（{{ m.cols }}×{{ m.rows }}）— {{ m.desc }}
            </option>
          </select>
        </label>

        <div class="tod-row">
          <span class="tod-label">时段滤镜</span>
          <div class="tod-btns">
            <button
              v-for="tid in TIME_OF_DAY_ORDER"
              :key="tid"
              type="button"
              class="tod-btn"
              :class="{ active: selectedTimeOfDay === tid }"
              :disabled="(inSquad && isHost === false) || tiledLoading"
              @click="selectedTimeOfDay = tid"
            >
              {{ TIME_OF_DAY_PRESETS[tid].label.split(' · ')[0] }}
            </button>
          </div>
        </div>

        <p v-if="tiledError" class="map-error" role="alert">{{ tiledError }}</p>
        <button class="tiled-deploy" :disabled="(inSquad && isHost === false) || tiledLoading" @click="selectStandaloneTiled">
          {{
            inSquad && isHost === false
              ? '等待队长开启位面副本...'
              : tiledLoading
                ? '正在开启裂隙...'
                : inSquad
                  ? '小队穿越进入 →'
                  : '穿越进入 →'
          }}
        </button>
      </section>
    </div>
  </div>
</template>

<style scoped>
.mode-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(8, 12, 10, 0.8);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(8px, 2vh, 20px);
}

.mode-modal {
  width: min(540px, 100%);
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  background: rgba(20, 27, 23, 0.96);
  border: 2px solid #596f55;
  outline: 2px solid #101612;
  padding: clamp(16px, 2.5vh, 24px);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.78);
  color: #edf2eb;
}

.mode-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 16px;
}

.mode-kicker {
  display: block;
  font-family: monospace;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: #d9a441;
  margin-bottom: 4px;
}

.mode-header h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
}

.close-btn {
  background: #141c17;
  border: 2px solid #495d47;
  color: #b7c8b2;
  width: 32px;
  height: 32px;
  cursor: pointer;
  font-size: 14px;
}
.close-btn:hover {
  color: #fde68a;
  border-color: #d9a441;
}

.mode-card {
  width: 100%;
  background: rgba(13, 19, 15, 0.85);
  border: 1px solid #40523d;
  border-left: 3px solid #d9a441;
  padding: 18px;
}
.mode-card.squad-disabled {
  opacity: 0.55;
}

.mode-badge {
  display: inline-block;
  font-family: monospace;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.08em;
  padding: 2px 8px;
  border: 1px solid rgba(217, 164, 65, 0.45);
  background: rgba(217, 164, 65, 0.14);
  color: #fde68a;
  margin-bottom: 10px;
}

.mode-desc {
  margin: 0 0 14px;
  font-size: 13px;
  line-height: 1.55;
  color: #b7c8b2;
}
.mode-desc kbd {
  padding: 1px 5px;
  background: #232f27;
  border: 1px solid #596f55;
  color: #fde68a;
  font-family: monospace;
  font-size: 11px;
}

.map-picker {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-bottom: 14px;
  font-size: 12px;
  color: #c5d4c0;
}
.map-picker select {
  width: 100%;
  padding: 9px 10px;
  background: #0f1512;
  border: 2px solid #3d4f3b;
  color: #f0f5ee;
  font: inherit;
}
.map-picker select:focus {
  border-color: #d9a441;
  outline: none;
}

.tod-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 16px;
  font-size: 12px;
  color: #c5d4c0;
}
.tod-btns {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.tod-btn {
  padding: 5px 12px;
  font-size: 12px;
  background: #141c17;
  border: 2px solid #3d4f3b;
  color: #b7c8b2;
  cursor: pointer;
}
.tod-btn.active {
  border-color: #d9a441;
  background: rgba(217, 164, 65, 0.22);
  color: #fef3c7;
  font-weight: 700;
}

.map-error {
  margin: 0 0 12px;
  color: #fca5a5;
  font-size: 12px;
}

.tiled-deploy {
  width: 100%;
  padding: 12px;
  background: linear-gradient(180deg, #e0aa43 0%, #c08624 100%);
  border: 2px solid #f6d37b;
  color: #16140d;
  font-size: 14px;
  font-weight: 900;
  letter-spacing: 0.06em;
  cursor: pointer;
  box-shadow: 0 3px 0 #5b3f10;
}
.tiled-deploy:disabled {
  cursor: default;
  opacity: 0.6;
}
</style>
