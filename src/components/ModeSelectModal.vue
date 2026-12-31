<script setup lang="ts">
import { ref, watch } from 'vue';
import { resolveCatastropheRaidMap, type RaidMode } from '@/core/gameStore';
import type { MapDocument } from '@/data/mapCatalog';
import { loadSavedMaps } from '@/game/map/tiledAdapter';
import { buildMapDocumentFromTiled, loadTiledMap, STANDALONE_TILED_MAPS } from '@/game/map/tiledLoader';
import { TIME_OF_DAY_ORDER, TIME_OF_DAY_PRESETS, type TimeOfDayId } from '@/game/map/timeOfDay';

const props = defineProps<{
  open: boolean;
  inSquad?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  select: [modeId: RaidMode, mapId?: string];
  selectTiled: [doc: MapDocument, timeOfDay: TimeOfDayId];
}>();

const catastropheMaps = ref<MapDocument[]>([]);
const selectedMapId = ref('');
const mapError = ref('');

const selectedTiledId = ref(STANDALONE_TILED_MAPS[0]?.id ?? 'scrapyard');
const selectedTimeOfDay = ref<TimeOfDayId>('evening');
const tiledLoading = ref(false);
const tiledError = ref('');

async function selectStandaloneTiled(): Promise<void> {
  if (props.inSquad || tiledLoading.value) return;
  const def = STANDALONE_TILED_MAPS.find((m) => m.id === selectedTiledId.value);
  if (!def) return;
  tiledLoading.value = true;
  tiledError.value = '';
  try {
    const loaded = await loadTiledMap(def.url);
    const doc = buildMapDocumentFromTiled(def, loaded);
    emit('selectTiled', doc, selectedTimeOfDay.value);
  } catch (err) {
    tiledError.value = err instanceof Error ? err.message : '加载 Tiled 小图失败';
  } finally {
    tiledLoading.value = false;
  }
}

watch(() => props.open, (open) => {
  if (!open) return;
  catastropheMaps.value = loadSavedMaps().filter((map) => map?.catastrophe && map.mode === 'map');
  if (selectedMapId.value && !catastropheMaps.value.some((map) => map.id === selectedMapId.value)) selectedMapId.value = '';
  mapError.value = '';
}, { immediate: true });

function selectCatastrophe(): void {
  if (props.inSquad) return;
  mapError.value = '';
  try {
    resolveCatastropheRaidMap(selectedMapId.value || undefined);
    emit('select', 'catastrophe', selectedMapId.value || undefined);
  } catch (error) {
    mapError.value = error instanceof Error ? error.message : '关卡加载失败，请检查灾变地图配置。';
  }
}
</script>

<template>
  <div v-if="open" class="mode-overlay" @click.self="emit('close')">
    <div class="mode-modal">
      <div class="mode-header">
        <div>
          <span class="mode-kicker">OPERATION SELECT // 战区部署</span>
          <h2>选择行动模式</h2>
        </div>
        <button class="close-btn" @click="emit('close')">✕</button>
      </div>

      <div class="mode-list">
        <button class="mode-card" @click="emit('select', 'wasteland_hunt')">
          <div class="mode-badge">RANDOMIZED RAID</div>
          <div class="mode-title-row">
            <h3>荒野狩猎</h3>
            <span class="mode-tag">全随机生成</span>
          </div>
          <p class="mode-desc">
            深入未知荒野战区。每次部署都会随机生成地形地貌、废墟建筑、物资箱分布、游荡武装与撤离点位置（支持单人或最多4人小队同图出击）。
          </p>
          <div class="mode-meta">
            <span>随机物资箱 (12~16)</span>
            <span>随机敌对武装 + 首领</span>
            <span>随机撤离点 (2处)</span>
          </div>
          <div class="mode-cta">点击进入荒野狩猎 →</div>
        </button>
        <section class="mode-card catastrophe-card" :class="{ 'squad-disabled': inSquad }">
          <div class="mode-badge">CATASTROPHE // 单人行动</div>
          <div class="mode-title-row">
            <h3>灾变</h3>
            <span class="mode-tag">闯关生存</span>
          </div>
          <p class="mode-desc">
            携带仓库装备进入感染区域，完成阶段目标，击杀感染者并拾取积分。前往售卖机补充弹药、提升本局枪械伤害，突破最终防线。
          </p>
          <div class="mode-meta">
            <span>阶段任务推进</span>
            <span>积分补给与强化</span>
            <span>通关成功提取</span>
          </div>
          <label class="map-picker">
            <span>行动关卡</span>
            <select v-model="selectedMapId" :disabled="inSquad" @change="mapError = ''">
              <option value="">内置关卡 · 最后一班货运</option>
              <option v-for="map in catastropheMaps" :key="map.id" :value="map.id">{{ map.name }}</option>
            </select>
          </label>
          <p class="mode-rules">阵亡按撤离模式丢失装备与携带物资，安全箱保留。本局积分、购买弹药及强化在结算后清零。</p>
          <p v-if="mapError" class="map-error" role="alert">{{ mapError }}</p>
          <button class="catastrophe-deploy" :disabled="inSquad" @click="selectCatastrophe">{{ inSquad ? '请先退出小队房间后进入单人灾变' : '进入灾变 →' }}</button>
        </section>

        <section class="mode-card tiled-card" :class="{ 'squad-disabled': inSquad }">
          <div class="mode-badge tiled-badge">TILED QUICK RAID // 独立小图</div>
          <div class="mode-title-row">
            <h3>独立小图选关</h3>
            <span class="mode-tag">Tiled 地图</span>
          </div>
          <p class="mode-desc">
            直接选择一张 Tiled 制作的小地图与时段光影进入快速搜打撤（支持自动 Y 排序与进屋掀开屋顶，战局内按 F8 仍可实时切换时段）。
          </p>
          <label class="map-picker">
            <span>选择小图</span>
            <select v-model="selectedTiledId" :disabled="inSquad || tiledLoading">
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
                :disabled="inSquad || tiledLoading"
                @click="selectedTimeOfDay = tid"
              >
                {{ TIME_OF_DAY_PRESETS[tid].label.split(' · ')[0] }}
              </button>
            </div>
          </div>
          <p v-if="tiledError" class="map-error" role="alert">{{ tiledError }}</p>
          <button class="tiled-deploy" :disabled="inSquad || tiledLoading" @click="selectStandaloneTiled">
            {{ inSquad ? '请先退出小队房间后进入独立小图' : tiledLoading ? '加载地图中...' : '进入小图 →' }}
          </button>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mode-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(6, 8, 12, 0.84);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(8px, 2vh, 20px);
}

.mode-modal {
  width: min(560px, 100%);
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  background: rgba(11, 14, 19, 0.95);
  border: 1px solid rgba(175, 192, 212, 0.24);
  border-top: 2px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
  padding: clamp(14px, 2.5vh, 22px);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.75);
  color: #e8eef5;
}

.mode-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 18px;
}

.mode-kicker {
  display: block;
  font-family: monospace;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: #ff9529;
  margin-bottom: 4px;
}

.mode-header h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
}

.close-btn {
  background: rgba(18, 23, 30, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.24);
  color: #9fb0c0;
  width: 32px;
  height: 32px;
  cursor: pointer;
  font-size: 14px;
}

.close-btn:hover {
  color: #ff9529;
  border-color: #ff7a00;
}

.mode-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mode-card {
  width: 100%;
  text-align: left;
  background: linear-gradient(145deg, rgba(20, 25, 33, 0.95) 0%, rgba(12, 15, 20, 0.95) 100%);
  border: 1px solid rgba(175, 192, 212, 0.24);
  border-left: 3px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%);
  padding: 18px;
  cursor: pointer;
  color: inherit;
  transition: border-color 0.18s ease, transform 0.18s ease, box-shadow 0.18s ease;
}

.mode-card:hover {
  border-color: #ff7a00;
  transform: translateY(-2px);
  box-shadow: 0 10px 28px rgba(255, 122, 0, 0.2);
}

.catastrophe-card { border-left-color: #dd4b51; cursor: default; }
.catastrophe-card.squad-disabled { opacity: 0.55; }
.map-picker { display: flex; flex-direction: column; gap: 7px; margin-bottom: 14px; font-size: 12px; color: #b8c7d8; }
.map-picker select { width: 100%; padding: 9px; background: #111923; border: 1px solid #415064; color: #edf2f7; font: inherit; }
.map-error { margin: 0 0 12px; color: #ffb0a5; font-size: 12px; line-height: 1.6; }
.catastrophe-deploy { width: 100%; padding: 11px; border: 1px solid #a85d4e; background: #58332b; color: #ffd0b9; font-size: 13px; font-weight: 800; cursor: pointer; }
.catastrophe-deploy:disabled { cursor: default; }
.tiled-card { border-left-color: #38bdf8; cursor: default; }
.tiled-badge { color: #38bdf8 !important; border-color: rgba(56, 189, 248, 0.35) !important; background: rgba(56, 189, 248, 0.1) !important; }
.tod-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 14px; font-size: 12px; color: #b8c7d8; }
.tod-btns { display: flex; gap: 6px; flex-wrap: wrap; }
.tod-btn { padding: 5px 10px; font-size: 12px; background: #111923; border: 1px solid #354456; color: #b8c7d8; cursor: pointer; }
.tod-btn.active { border-color: #38bdf8; background: rgba(56, 189, 248, 0.22); color: #e0f2fe; font-weight: 700; }
.tiled-deploy { width: 100%; padding: 11px; border: 1px solid #0284c7; background: rgba(14, 165, 233, 0.2); color: #bae6fd; font-size: 13px; font-weight: 800; cursor: pointer; }
.tiled-deploy:disabled { cursor: default; opacity: 0.6; }
.mode-card:disabled { cursor: default; opacity: 0.55; transform: none; box-shadow: none; }
.mode-rules { margin: 0 0 12px; color: #b5a7ab; font-size: 11px; line-height: 1.6; }

.mode-badge {
  display: inline-block;
  font-family: monospace;
  font-size: 10px;
  font-weight: 800;
  color: #ff9529;
  background: rgba(255, 122, 0, 0.14);
  border: 1px solid rgba(255, 122, 0, 0.45);
  padding: 2px 8px;
  margin-bottom: 10px;
}

.mode-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.mode-title-row h3 {
  margin: 0;
  font-size: 20px;
  color: #ffffff;
}

.mode-tag {
  font-family: monospace;
  font-size: 11px;
  font-weight: 700;
  color: #4cc9f0;
  background: rgba(76, 201, 240, 0.12);
  border: 1px solid rgba(76, 201, 240, 0.42);
  padding: 2px 8px;
}

.mode-desc {
  margin: 0 0 14px;
  font-size: 13px;
  line-height: 1.55;
  color: #9eb0c2;
}

.mode-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12px;
  color: #c8d4e0;
  margin-bottom: 14px;
}

.mode-meta span {
  background: rgba(10, 12, 16, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.18);
  padding: 4px 9px;
}

.mode-cta {
  font-family: monospace;
  font-size: 13px;
  font-weight: 800;
  color: #ff9529;
  text-align: right;
}
</style>
