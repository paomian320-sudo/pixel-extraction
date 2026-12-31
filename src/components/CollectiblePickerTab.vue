<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ITEM_CATALOG } from '@/data/items';
import { saveAndApplyRuntimeConfig, snapshotLiveConfig } from '@/config/runtimeConfig';
import type { ItemRarity } from '@/data/types';

interface CandidateSprite {
  cat: string;
  file: string;
  name: string;
  url: string;
  w: number;
  h: number;
}

const emit = defineEmits<{
  updated: [];
}>();

const loading = ref(true);
const candidates = ref<CandidateSprite[]>([]);
const selectedCat = ref<string>('all');
const search = ref('');
const filterMode = ref<'all' | 'added' | 'unadded'>('all');
const selected = ref<CandidateSprite | null>(null);
const toast = ref('');

// 编辑表单
const formId = ref('');
const formName = ref('');
const formShortName = ref('');
const formRarity = ref<ItemRarity>('common');
const formPrice = ref(50);
const formWeight = ref(0.5);
const formDesc = ref('');

const addedByUrl = computed(() => {
  const map = new Map<string, string>();
  for (const [id, def] of Object.entries(ITEM_CATALOG)) {
    if (def.category === 'valuable' && def.icon) {
      map.set(def.icon, id);
    }
  }
  return map;
});

const categories = computed(() => {
  const set = new Set<string>();
  for (const c of candidates.value) set.add(c.cat);
  return Array.from(set);
});

const filtered = computed(() => {
  const kw = search.value.trim().toLowerCase();
  return candidates.value.filter((c) => {
    if (selectedCat.value !== 'all' && c.cat !== selectedCat.value) return false;
    const isAdded = addedByUrl.value.has(c.url);
    if (filterMode.value === 'added' && !isAdded) return false;
    if (filterMode.value === 'unadded' && isAdded) return false;
    if (kw && !c.name.toLowerCase().includes(kw) && !c.file.toLowerCase().includes(kw)) return false;
    return true;
  });
});

function makeSlug(c: CandidateSprite): string {
  const raw = c.file
    .replace(/^ME_Singles_/, '')
    .replace(/_32x32_/, '_')
    .replace(/\.png$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `collectible_${raw}`;
}

function selectSprite(c: CandidateSprite): void {
  selected.value = c;
  const existingId = addedByUrl.value.get(c.url);
  if (existingId && ITEM_CATALOG[existingId]) {
    const def = ITEM_CATALOG[existingId];
    formId.value = existingId;
    formName.value = def.name;
    formShortName.value = def.shortName;
    formRarity.value = def.rarity;
    formPrice.value = def.baseValue;
    formWeight.value = def.weightKg;
    formDesc.value = def.description;
  } else {
    formId.value = makeSlug(c);
    formName.value = c.name;
    formShortName.value = c.name.slice(0, 6);
    formRarity.value = 'common';
    formPrice.value = 50;
    formWeight.value = 0.5;
    formDesc.value = `从「${c.cat}」收集的 1×1 像素物件。`;
  }
}

function showToast(msg: string): void {
  toast.value = msg;
  window.setTimeout(() => {
    if (toast.value === msg) toast.value = '';
  }, 2200);
}

async function saveToProject(): Promise<void> {
  if (!selected.value) return;
  const id = formId.value.trim().startsWith('collectible_')
    ? formId.value.trim()
    : `collectible_${formId.value.trim()}`;
  ITEM_CATALOG[id] = {
    id,
    name: formName.value.trim() || selected.value.name,
    shortName: formShortName.value.trim() || formName.value.trim() || selected.value.name,
    category: 'valuable',
    rarity: formRarity.value,
    gridW: 1,
    gridH: 1,
    weightKg: Math.max(0.05, Number(formWeight.value) || 0.5),
    baseValue: Math.max(1, Math.round(Number(formPrice.value) || 10)),
    maxStack: 1,
    icon: selected.value.url,
    description: formDesc.value.trim(),
  };
  await saveAndApplyRuntimeConfig(snapshotLiveConfig());
  emit('updated');
  showToast(`已保存收藏品：${ITEM_CATALOG[id].name}（已写回 customConfig.json）`);
}

async function removeFromProject(): Promise<void> {
  if (!selected.value) return;
  const existingId = addedByUrl.value.get(selected.value.url);
  if (!existingId) return;
  const name = ITEM_CATALOG[existingId]?.name ?? existingId;
  delete ITEM_CATALOG[existingId];
  await saveAndApplyRuntimeConfig(snapshotLiveConfig());
  emit('updated');
  showToast(`已移出收藏品：${name}`);
}

const isSelectedAdded = computed(() =>
  selected.value ? addedByUrl.value.has(selected.value.url) : false
);

onMounted(async () => {
  try {
    const res = await fetch('/assets/map/collectible-candidates.json');
    if (res.ok) {
      candidates.value = (await res.json()) as CandidateSprite[];
    }
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div class="pk-root">
    <div class="pk-bar">
      <select v-model="selectedCat" class="pk-input">
        <option value="all">全部主题 ({{ candidates.length }})</option>
        <option v-for="cat in categories" :key="cat" :value="cat">{{ cat }}</option>
      </select>
      <input
        v-model="search"
        type="text"
        class="pk-input pk-search"
        placeholder="搜索英文素材名（如 Ball / Cup / Lamp / Book）"
      />
      <div class="pk-mode">
        <button type="button" :class="{ active: filterMode === 'all' }" @click="filterMode = 'all'">全部</button>
        <button type="button" :class="{ active: filterMode === 'added' }" @click="filterMode = 'added'">已加入</button>
        <button type="button" :class="{ active: filterMode === 'unadded' }" @click="filterMode = 'unadded'">未加入</button>
      </div>
      <span v-if="toast" class="pk-toast">{{ toast }}</span>
    </div>

    <div class="pk-main">
      <div class="pk-grid-wrap">
        <div v-if="loading" class="pk-empty">正在加载素材图鉴索引…</div>
        <div v-else-if="filtered.length === 0" class="pk-empty">没有匹配的素材</div>
        <div v-else class="pk-grid">
          <button
            v-for="c in filtered.slice(0, 360)"
            :key="c.url"
            type="button"
            class="pk-card"
            :class="{
              selected: selected?.url === c.url,
              added: addedByUrl.has(c.url),
            }"
            :title="`${c.cat} / ${c.file} (${c.w}×${c.h})`"
            @click="selectSprite(c)"
          >
            <img :src="c.url" :alt="c.name" class="pk-img" loading="lazy" />
            <span class="pk-name">{{ c.name }}</span>
            <span v-if="addedByUrl.has(c.url)" class="pk-badge">✓ 已加入</span>
          </button>
        </div>
        <div v-if="filtered.length > 360" class="pk-limit-tip">
          当前匹配 {{ filtered.length }} 项，仅显示前 360 项；请用主题筛选或关键词缩小范围。
        </div>
      </div>

      <aside class="pk-editor">
        <template v-if="selected">
          <div class="pk-preview">
            <img :src="selected.url" :alt="selected.name" class="pk-preview-img" />
            <div>
              <div class="pk-pv-cat">{{ selected.cat }}</div>
              <div class="pk-pv-size">{{ selected.w }} × {{ selected.h }} px</div>
            </div>
          </div>

          <label class="pk-field">
            <span>物品 ID（自动以 collectible_ 开头）</span>
            <input v-model="formId" type="text" class="pk-input" :disabled="isSelectedAdded" />
          </label>
          <label class="pk-field">
            <span>物品名称</span>
            <input v-model="formName" type="text" class="pk-input" />
          </label>
          <label class="pk-field">
            <span>格子简称</span>
            <input v-model="formShortName" type="text" class="pk-input" />
          </label>
          <div class="pk-row">
            <label class="pk-field">
              <span>品质</span>
              <select v-model="formRarity" class="pk-input">
                <option value="common">白色 (common)</option>
                <option value="uncommon">绿色 (uncommon)</option>
                <option value="rare">蓝色 (rare)</option>
                <option value="epic">紫色 (epic)</option>
                <option value="legendary">金色 (legendary)</option>
                <option value="mythic">红色 (mythic)</option>
              </select>
            </label>
            <label class="pk-field">
              <span>现实价格</span>
              <input v-model.number="formPrice" type="number" min="1" class="pk-input" />
            </label>
          </div>
          <label class="pk-field">
            <span>重量 (kg)</span>
            <input v-model.number="formWeight" type="number" step="0.1" min="0.05" class="pk-input" />
          </label>
          <label class="pk-field">
            <span>简介</span>
            <textarea v-model="formDesc" rows="2" class="pk-input" />
          </label>

          <div class="pk-actions">
            <button type="button" class="pk-btn-primary" @click="saveToProject">
              {{ isSelectedAdded ? '保存修改' : '加入收藏品' }}
            </button>
            <button v-if="isSelectedAdded" type="button" class="pk-btn-danger" @click="removeFromProject">
              移出
            </button>
          </div>
        </template>
        <div v-else class="pk-empty-side">
          在左侧点击任意 LimeZu 素材，<br />即可填写名称/价格并一键加入游戏收藏品库（1×1 单格）。
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.pk-root {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pk-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pk-input {
  background: #101612;
  border: 1px solid #41523f;
  color: #f5f1e6;
  padding: 6px 8px;
  font-size: 12px;
  width: 100%;
  box-sizing: border-box;
}

.pk-bar > select.pk-input {
  width: auto;
  min-width: 150px;
}

.pk-search {
  flex: 1;
  min-width: 180px;
}

.pk-mode {
  display: flex;
  gap: 4px;
}

.pk-mode button {
  background: #1c251f;
  border: 1px solid #3c4d3b;
  color: #d6d3c9;
  padding: 6px 10px;
  font-size: 12px;
  cursor: pointer;
}

.pk-mode button.active {
  border-color: #f0b84e;
  color: #fef08a;
  background: #2f3e2f;
}

.pk-toast {
  color: #86efac;
  font-size: 12px;
  font-weight: 600;
}

.pk-main {
  display: grid;
  grid-template-columns: 1fr 270px;
  gap: 12px;
  min-height: 390px;
}

.pk-grid-wrap {
  background: #101612;
  border: 1px solid #334232;
  padding: 10px;
  max-height: 440px;
  overflow-y: auto;
}

.pk-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
  gap: 6px;
}

.pk-card {
  position: relative;
  background: #19221d;
  border: 1px solid #344333;
  padding: 8px 4px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  color: #dedad0;
}

.pk-card:hover {
  border-color: #7c9677;
}

.pk-card.selected {
  border-color: #f0b84e;
  background: #263225;
}

.pk-card.added {
  border-color: #34d399;
}

.pk-img {
  width: 32px;
  height: 32px;
  object-fit: contain;
  image-rendering: pixelated;
}

.pk-name {
  font-size: 10px;
  text-align: center;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pk-badge {
  position: absolute;
  top: 2px;
  right: 2px;
  font-size: 9px;
  background: #065f46;
  color: #a7f3d0;
  padding: 1px 4px;
}

.pk-editor {
  background: #141b17;
  border: 1px solid #41523f;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pk-preview {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px;
  background: #0f1511;
  border: 1px solid #334232;
}

.pk-preview-img {
  width: 56px;
  height: 56px;
  object-fit: contain;
  image-rendering: pixelated;
}

.pk-pv-cat {
  font-size: 12px;
  color: #f0b84e;
  font-weight: 700;
}

.pk-pv-size {
  font-size: 11px;
  color: #9ca3af;
  font-family: monospace;
}

.pk-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 11px;
  color: #cbd5e1;
}

.pk-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.pk-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}

.pk-btn-primary {
  flex: 1;
  background: #d9a441;
  border: 1px solid #f5d07a;
  color: #141b17;
  font-weight: 700;
  padding: 7px 10px;
  cursor: pointer;
}

.pk-btn-danger {
  background: #7f1d1d;
  border: 1px solid #ef4444;
  color: #fee2e2;
  padding: 7px 12px;
  cursor: pointer;
}

.pk-empty,
.pk-empty-side,
.pk-limit-tip {
  color: #94a3b8;
  font-size: 12px;
  text-align: center;
  padding: 20px 8px;
}
</style>
