<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { eventBus } from '@/core/eventBus';
import { useGameStore } from '@/core/gameStore';
import {
  compositeWardrobeToCanvas,
  DEFAULT_WARDROBE,
  loadSavedWardrobe,
  saveWardrobe,
  WARDROBE_ACCESSORIES,
  WARDROBE_BODIES,
  WARDROBE_EYES,
  WARDROBE_HAIR,
  WARDROBE_OUTFITS,
  type WardrobeCategory,
  type WardrobeOption,
  type WardrobeSelection,
} from '@/data/wardrobe';

const emit = defineEmits<{
  close: [];
}>();

const store = useGameStore();
const activeTab = ref<WardrobeCategory>('outfit');
const facing = ref<'down' | 'left' | 'right' | 'up'>('down');
const walking = ref(true);
const savedInit = loadSavedWardrobe();
const isUsingCustom = ref(savedInit.enabled);
const draft = ref<WardrobeSelection>({
  ...savedInit,
  accessories: [...savedInit.accessories],
});
const gridRef = ref<HTMLElement | null>(null);

function scrollToSelected(): void {
  void nextTick(() => {
    const el = gridRef.value?.querySelector('.wd-item.selected') as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest' });
  });
}
const previewCanvas = ref<HTMLCanvasElement | null>(null);
const sheetRef = ref<HTMLCanvasElement | null>(null);

const tabs: { id: WardrobeCategory; label: string; multi?: boolean }[] = [
  { id: 'body', label: '素体' },
  { id: 'eyes', label: '眼睛' },
  { id: 'hair', label: '发型' },
  { id: 'outfit', label: '衣服' },
  { id: 'accessories', label: '配饰/帽子', multi: true },
];

const currentOptions = computed<WardrobeOption[]>(() => {
  switch (activeTab.value) {
    case 'body': return WARDROBE_BODIES;
    case 'eyes': return WARDROBE_EYES;
    case 'hair': return WARDROBE_HAIR;
    case 'outfit': return WARDROBE_OUTFITS;
    case 'accessories': return WARDROBE_ACCESSORIES;
  }
});

function isSelected(id: string): boolean {
  if (!isUsingCustom.value) return false;
  if (activeTab.value === 'accessories') return draft.value.accessories.includes(id);
  return draft.value[activeTab.value] === id;
}

function selectOption(id: string): void {
  isUsingCustom.value = true;
  if (activeTab.value === 'accessories') {
    const idx = draft.value.accessories.indexOf(id);
    if (idx >= 0) {
      draft.value.accessories.splice(idx, 1);
    } else {
      draft.value.accessories.push(id);
    }
  } else {
    draft.value[activeTab.value] = id;
  }
}

function randomize(): void {
  isUsingCustom.value = true;
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const accPool = WARDROBE_ACCESSORIES.map((a) => a.id);
  const pickedAcc: string[] = [];
  if (Math.random() > 0.25) pickedAcc.push(pick(accPool));
  if (Math.random() > 0.65) {
    const second = pick(accPool);
    if (!pickedAcc.includes(second)) pickedAcc.push(second);
  }
  draft.value = {
    enabled: true,
    body: pick(WARDROBE_BODIES).id,
    eyes: pick(WARDROBE_EYES).id,
    hair: pick(WARDROBE_HAIR).id,
    outfit: pick(WARDROBE_OUTFITS).id,
    accessories: pickedAcc,
  };
}

function resetToDefault(): void {
  const reset: WardrobeSelection = {
    ...DEFAULT_WARDROBE,
    accessories: [...DEFAULT_WARDROBE.accessories],
    enabled: true,
  };
  isUsingCustom.value = true;
  draft.value = reset;
  saveWardrobe(reset);
  eventBus.emit('hideout:wardrobe-updated', { ...reset, accessories: [...reset.accessories] });
  scrollToSelected();
}

function applyAndClose(): void {
  const next: WardrobeSelection = {
    ...draft.value,
    enabled: true,
    accessories: [...draft.value.accessories],
  };
  saveWardrobe(next);
  eventBus.emit('hideout:wardrobe-updated', next);
  emit('close');
}

async function rebuildSheet(): Promise<void> {
  sheetRef.value = await compositeWardrobeToCanvas(draft.value);
}

watch(draft, () => {
  void rebuildSheet();
}, { deep: true });

watch(activeTab, () => {
  scrollToSelected();
});

let animTimer = 0;
let animFrame = 0;

function drawPreview(): void {
  const c = previewCanvas.value;
  const s = sheetRef.value;
  if (!c || !s) return;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, c.width, c.height);

  // Row 0 = idle (cols 0..3: R, U, L, D), Row 2 = walk (R:0..5, U:6..11, L:12..17, D:18..23)
  let sx = 0;
  let sy = 0;
  if (walking.value) {
    sy = 128;
    const baseCol =
      facing.value === 'right' ? 0 : facing.value === 'up' ? 6 : facing.value === 'left' ? 12 : 18;
    sx = (baseCol + (animFrame % 6)) * 32;
  } else {
    sy = 0;
    const col =
      facing.value === 'right' ? 0 : facing.value === 'up' ? 1 : facing.value === 'left' ? 2 : 3;
    sx = col * 32;
  }
  ctx.drawImage(s, sx, sy, 32, 64, 16, 8, 96, 192);
}

onMounted(() => {
  const latest = loadSavedWardrobe();
  isUsingCustom.value = latest.enabled;
  draft.value = {
    ...latest,
    accessories: [...latest.accessories],
  };
  void rebuildSheet().then(() => drawPreview());
  scrollToSelected();
  animTimer = window.setInterval(() => {
    animFrame = (animFrame + 1) % 6;
    drawPreview();
  }, 135);
});

onUnmounted(() => {
  if (animTimer) window.clearInterval(animTimer);
});
</script>

<template>
  <div class="wd-backdrop" @click.self="emit('close')">
    <div class="wd-modal">
      <header class="wd-head">
        <div>
          <h2>营地换装柜</h2>
        </div>
        <button type="button" class="wd-close" @click="emit('close')">✕ 关闭</button>
      </header>

      <div class="wd-body">
        <aside class="wd-preview-col">
          <div class="wd-stage">
            <canvas v-show="isUsingCustom" ref="previewCanvas" width="128" height="208" class="wd-canvas" />
            <div v-if="!isUsingCustom" class="wd-default-preview">
              <img
                :src="store.activeOperatorDef.standSrc ?? store.activeOperatorDef.sheetSrc"
                class="wd-default-img pixel-art"
              />
              <span class="wd-mode-tag">当前：{{ store.activeOperatorDef.name }}预设</span>
            </div>
          </div>
          <div class="wd-dirs">
            <button type="button" :class="{ active: facing === 'down' }" @click="facing = 'down'">正面</button>
            <button type="button" :class="{ active: facing === 'left' }" @click="facing = 'left'">左</button>
            <button type="button" :class="{ active: facing === 'right' }" @click="facing = 'right'">右</button>
            <button type="button" :class="{ active: facing === 'up' }" @click="facing = 'up'">背面</button>
          </div>
          <div class="wd-stage-actions">
            <button type="button" @click="walking = !walking">{{ walking ? '暂停动作' : '播放走路' }}</button>
            <button type="button" @click="randomize">随机搭配</button>
          </div>
        </aside>

        <section class="wd-picker">
          <div class="wd-tabs">
            <button
              v-for="tab in tabs"
              :key="tab.id"
              type="button"
              :class="{ active: activeTab === tab.id }"
              @click="activeTab = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>

          <div class="wd-hint" v-if="activeTab === 'accessories'">
            配饰支持多选叠加（如：毛线帽 + 眼镜 + 背包）
          </div>

          <div ref="gridRef" class="wd-grid">
            <button
              v-for="opt in currentOptions"
              :key="opt.id"
              type="button"
              class="wd-item"
              :class="{ selected: isSelected(opt.id) }"
              @click="selectOption(opt.id)"
            >
              <span
                class="wd-thumb"
                :style="{
                  backgroundImage: `url(${opt.url})`,
                  backgroundPosition: opt.id === 'acc_backpack' ? '-32px 0' : '-96px 0',
                }"
              />
              <span class="wd-label">{{ opt.label }}</span>
            </button>
          </div>
        </section>
      </div>

      <footer class="wd-foot">
        <button type="button" class="btn-muted" @click="resetToDefault">恢复干员默认外观</button>
        <div class="wd-foot-right">
          <button type="button" class="btn-muted" @click="emit('close')">取消</button>
          <button type="button" class="btn-primary" @click="applyAndClose">应用外观</button>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.wd-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(6, 9, 13, 0.82);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(8px, 1.5vh, 16px);
}

.wd-modal {
  width: min(740px, 95vw);
  height: min(560px, calc(100dvh - 28px));
  background: #12171e;
  border: 1px solid #354352;
  border-radius: 10px;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.7);
  color: #e6edf5;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.wd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid #242e39;
  flex-shrink: 0;
}

.wd-head h2 {
  margin: 0;
  font-size: 16px;
  color: #f3c64f;
}

.wd-close {
  padding: 5px 11px;
  border-radius: 5px;
  border: 1px solid #384656;
  background: #1e2630;
  color: #d6e0ea;
  font-size: 12px;
  cursor: pointer;
}

.wd-close:hover {
  border-color: #f3c64f;
  color: #f3c64f;
}

.wd-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 204px minmax(0, 1fr);
  gap: 14px;
  padding: 14px 16px;
  overflow: hidden;
}

.wd-preview-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.wd-stage {
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  height: 232px;
}

.wd-default-preview {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.wd-default-img {
  width: 112px;
  height: 152px;
  object-fit: contain;
  image-rendering: pixelated;
}

.wd-mode-tag {
  font-size: 10.5px;
  font-weight: 700;
  color: #f3c64f;
  background: #171e26;
  border: 1px solid rgba(243, 198, 79, 0.4);
  border-radius: 4px;
  padding: 2px 7px;
  white-space: nowrap;
}

.wd-canvas {
  width: 128px;
  height: 208px;
  image-rendering: pixelated;
}

.wd-dirs,
.wd-stage-actions {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
}

.wd-stage-actions {
  grid-template-columns: repeat(2, 1fr);
}

.wd-dirs button,
.wd-stage-actions button,
.wd-tabs button {
  background: #171e26;
  border: 1px solid #28323f;
  border-radius: 6px;
  color: #8a97a6;
  padding: 6px 4px;
  font-size: 12px;
  cursor: pointer;
}

.wd-dirs button:hover,
.wd-stage-actions button:hover,
.wd-tabs button:hover {
  border-color: #4f88c6;
  color: #e6edf5;
}

.wd-dirs button.active,
.wd-tabs button.active {
  background: #1e2c3a;
  border-color: #4f88c6;
  color: #ffffff;
}

.wd-picker {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  gap: 10px;
}

.wd-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  flex-shrink: 0;
}

.wd-tabs button {
  padding: 6px 12px;
}

.wd-hint {
  font-size: 11px;
  color: #f3c64f;
  flex-shrink: 0;
}

.wd-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  align-content: start;
  gap: 8px;
  overflow-y: auto;
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 8px;
  padding: 8px;
}

.wd-item {
  background: #161d25;
  border: 1px solid #26313d;
  border-radius: 6px;
  padding: 8px 4px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  color: #d6e0ea;
}

.wd-item:hover {
  border-color: #4f88c6;
  background: #1e2630;
}

.wd-item.selected {
  border-color: #f3c64f;
  background: #1e2c3a;
  color: #f3c64f;
}

.wd-thumb {
  width: 32px;
  height: 64px;
  background-position: -96px 0;
  background-size: 768px 192px;
  image-rendering: pixelated;
  display: block;
}

.wd-label {
  font-size: 11px;
  text-align: center;
}

.wd-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-top: 1px solid #242e39;
  flex-shrink: 0;
}

.wd-foot-right {
  display: flex;
  gap: 8px;
}

.btn-muted {
  background: #1e2630;
  border: 1px solid #384656;
  border-radius: 5px;
  color: #d6e0ea;
  padding: 6px 14px;
  font-size: 12px;
  cursor: pointer;
}

.btn-muted:hover {
  border-color: #4f88c6;
}

.btn-primary {
  background: #f3c64f;
  border: 1px solid #f5d07a;
  border-radius: 5px;
  color: #12171e;
  font-weight: 800;
  padding: 6px 18px;
  font-size: 12px;
  cursor: pointer;
}

.btn-primary:hover {
  background: #ffd66b;
}
</style>
