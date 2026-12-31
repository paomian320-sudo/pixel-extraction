<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { eventBus } from '@/core/eventBus';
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

const activeTab = ref<WardrobeCategory>('outfit');
const facing = ref<'down' | 'left' | 'right' | 'up'>('down');
const walking = ref(true);
const draft = ref<WardrobeSelection>({ ...loadSavedWardrobe() });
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
  if (activeTab.value === 'accessories') return draft.value.accessories.includes(id);
  return draft.value[activeTab.value] === id;
}

function selectOption(id: string): void {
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
  const reset: WardrobeSelection = { ...DEFAULT_WARDROBE, accessories: [], enabled: false };
  draft.value = reset;
  saveWardrobe(reset);
  eventBus.emit('hideout:wardrobe-updated', { ...reset, accessories: [] });
  emit('close');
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
  void rebuildSheet().then(() => drawPreview());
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
          <div class="wd-kicker">LIMEZU CHARACTER // WARDROBE</div>
          <h2>营地换装柜</h2>
        </div>
        <button type="button" class="wd-close" @click="emit('close')">[ESC] 关闭</button>
      </header>

      <div class="wd-body">
        <aside class="wd-preview-col">
          <div class="wd-stage">
            <canvas ref="previewCanvas" width="128" height="208" class="wd-canvas" />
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

          <div class="wd-grid">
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
  background: rgba(8, 12, 10, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.wd-modal {
  width: min(760px, 96vw);
  background: #141b17;
  border: 2px solid #596f55;
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.65);
  color: #f5f1e6;
  font-family: 'Microsoft YaHei', system-ui, sans-serif;
  display: flex;
  flex-direction: column;
}

.wd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid #334232;
  background: #101612;
}

.wd-kicker {
  font-family: monospace;
  font-size: 10px;
  color: #d9a441;
  letter-spacing: 0.08em;
}

.wd-head h2 {
  margin: 2px 0 0;
  font-size: 18px;
}

.wd-close {
  background: #1e2822;
  color: #f5f1e6;
  border: 1px solid #596f55;
  padding: 6px 10px;
  font-size: 12px;
  cursor: pointer;
}

.wd-close:hover {
  border-color: #f0b84e;
  color: #fef08a;
}

.wd-body {
  display: grid;
  grid-template-columns: 200px 1fr;
  gap: 16px;
  padding: 16px;
  min-height: 360px;
}

.wd-preview-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.wd-stage {
  background: radial-gradient(circle at 50% 70%, #2b382d 0%, #101612 75%);
  border: 1px solid #41523f;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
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
  gap: 4px;
}

.wd-stage-actions {
  grid-template-columns: repeat(2, 1fr);
}

.wd-dirs button,
.wd-stage-actions button,
.wd-tabs button {
  background: #1c251f;
  border: 1px solid #3c4d3b;
  color: #d6d3c9;
  padding: 6px 4px;
  font-size: 12px;
  cursor: pointer;
}

.wd-dirs button.active,
.wd-tabs button.active {
  background: #2f3e2f;
  border-color: #f0b84e;
  color: #fef08a;
}

.wd-picker {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.wd-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.wd-tabs button {
  padding: 6px 12px;
}

.wd-hint {
  font-size: 11px;
  color: #d9a441;
}

.wd-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: 8px;
  max-height: 270px;
  overflow-y: auto;
  padding-right: 4px;
}

.wd-item {
  background: #19221d;
  border: 1px solid #384737;
  padding: 8px 4px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  color: #e5e1d5;
}

.wd-item:hover {
  border-color: #7c9677;
}

.wd-item.selected {
  border-color: #f0b84e;
  background: #253124;
  color: #fef08a;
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
  padding: 12px 16px;
  border-top: 1px solid #334232;
  background: #101612;
}

.wd-foot-right {
  display: flex;
  gap: 8px;
}

.btn-muted {
  background: #1e2822;
  border: 1px solid #4d614a;
  color: #dedad0;
  padding: 7px 14px;
  font-size: 12px;
  cursor: pointer;
}

.btn-primary {
  background: #d9a441;
  border: 1px solid #f5d07a;
  color: #141b17;
  font-weight: 700;
  padding: 7px 18px;
  font-size: 12px;
  cursor: pointer;
}

.btn-primary:hover {
  background: #f0b84e;
}
</style>
