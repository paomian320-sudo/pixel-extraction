<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ECONOMY_AND_STORAGE_CONFIG } from '@/config/gameConfig';
import { useAuthStore } from '@/core/authStore';
import { useGameStore, type SavedProfile } from '@/core/gameStore';
import { createArmorState } from '@/data/armor';
import { getItemDef, ITEM_CATALOG } from '@/data/items';
import { OPERATOR_CATALOG } from '@/data/operators';
import { getSafeBoxTierDef, type SafeBoxLevel } from '@/data/safeBoxUpgrade';
import type { InventoryItem } from '@/data/types';

interface AdminUserRow {
  id: number;
  username: string;
  role: 'player' | 'admin';
  createdAt: string;
  lastLoginAt: string | null;
  updatedAt: string | null;
  hasSave: boolean;
  summary: {
    roubles: number;
    stashCount: number;
    safeBoxLevel: number;
    questClaimed: number;
  };
}

type AdminTab = 'overview' | 'items' | 'loadout' | 'quests' | 'json';
type BagSection = 'stash' | 'pocketItems' | 'safeItems' | 'backpackItems';

const emit = defineEmits<{
  close: [];
  openConfig: [];
  openEditor: [];
}>();

const auth = useAuthStore();
const gameStore = useGameStore();

const users = ref<AdminUserRow[]>([]);
const searchQuery = ref('');
const loadingList = ref(false);
const selectedUserId = ref<number | null>(null);
const selectedSave = ref<SavedProfile | null>(null);
const selectedUpdatedAt = ref<string | null>(null);
const activeTab = ref<AdminTab>('items');
const activeBag = ref<BagSection>('stash');
const rawJsonText = ref('');
const statusMsg = ref('');

const itemFilter = ref('');
const grantItemId = ref('loot_heart_of_africa');
const grantItemQty = ref(1);

const allItemsList = computed(() =>
  Object.values(ITEM_CATALOG).sort(
    (a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name, 'zh-CN')
  )
);

const filteredGrantItems = computed(() => {
  const q = itemFilter.value.trim().toLowerCase();
  if (!q) return allItemsList.value;
  return allItemsList.value.filter(
    (d) =>
      d.name.toLowerCase().includes(q) ||
      d.id.toLowerCase().includes(q) ||
      d.category.toLowerCase().includes(q)
  );
});

const headOptions = computed(() => allItemsList.value.filter((d) => d.equipSlot === 'head'));
const bodyOptions = computed(() => allItemsList.value.filter((d) => d.equipSlot === 'body'));
const weaponOptions = computed(() => allItemsList.value.filter((d) => d.equipSlot === 'weapon'));
const bagOptions = computed(() => allItemsList.value.filter((d) => d.equipSlot === 'backpack'));

const filteredUsers = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return users.value;
  return users.value.filter(
    (u) => u.username.toLowerCase().includes(q) || String(u.id).includes(q)
  );
});

const selectedUser = computed(
  () => users.value.find((u) => u.id === selectedUserId.value) ?? null
);

const currentBagItems = computed<InventoryItem[]>(() => {
  if (!selectedSave.value) return [];
  return selectedSave.value[activeBag.value] ?? [];
});

const stashTotalValue = computed(() => {
  if (!selectedSave.value) return 0;
  return (selectedSave.value.stash ?? []).reduce((sum, it) => {
    const def = ITEM_CATALOG[it.defId];
    return sum + (def ? def.baseValue * (it.quantity || 1) : 0);
  }, 0);
});

function syncJsonPreview(): void {
  if (selectedSave.value) {
    rawJsonText.value = JSON.stringify(selectedSave.value, null, 2);
  }
}

async function fetchUsers(): Promise<void> {
  loadingList.value = true;
  try {
    const res = await auth.apiFetch('/api/admin/users');
    if (res.ok) {
      const data = (await res.json()) as { users: AdminUserRow[] };
      users.value = data.users;
      if (selectedUserId.value === null && users.value.length > 0) {
        await selectUser(users.value[0].id);
      }
    }
  } finally {
    loadingList.value = false;
  }
}

async function selectUser(userId: number): Promise<void> {
  selectedUserId.value = userId;
  statusMsg.value = '';
  const res = await auth.apiFetch(`/api/admin/saves/${userId}`);
  if (!res.ok) {
    statusMsg.value = '加载玩家存档失败';
    return;
  }
  const data = (await res.json()) as { save: SavedProfile | null; updatedAt: string | null };
  selectedSave.value = data.save;
  selectedUpdatedAt.value = data.updatedAt;
  rawJsonText.value = data.save ? JSON.stringify(data.save, null, 2) : '';
}

async function savePlayerData(overrideSave?: SavedProfile): Promise<void> {
  if (!selectedUserId.value) return;
  let payloadSave: SavedProfile | null = overrideSave ?? selectedSave.value;
  if (!overrideSave && activeTab.value === 'json') {
    try {
      payloadSave = JSON.parse(rawJsonText.value) as SavedProfile;
    } catch {
      statusMsg.value = '❌ JSON 格式错误，请检查语法';
      return;
    }
  }
  if (!payloadSave) {
    statusMsg.value = '⚠️ 该玩家尚未生成云端存档（请让玩家先登录一次）';
    return;
  }
  const res = await auth.apiFetch(`/api/admin/saves/${selectedUserId.value}`, {
    method: 'PUT',
    body: JSON.stringify({ save: payloadSave }),
  });
  if (res.ok) {
    selectedSave.value = payloadSave;
    syncJsonPreview();
    statusMsg.value = '✅ 已保存玩家云端存档';
    await fetchUsers();
    if (selectedUserId.value === auth.user?.id) {
      await gameStore.loadFromCloud();
    }
  } else {
    statusMsg.value = '❌ 保存失败';
  }
}

function addRoubles(delta: number): void {
  if (!selectedSave.value) return;
  selectedSave.value.roubles = Math.max(0, (selectedSave.value.roubles ?? 0) + delta);
  syncJsonPreview();
}

function getGridDimsForSection(section: BagSection): { cols: number; rows: number } {
  if (section === 'stash') {
    return { cols: ECONOMY_AND_STORAGE_CONFIG.stashCols, rows: ECONOMY_AND_STORAGE_CONFIG.stashRows };
  }
  if (section === 'pocketItems') {
    return { cols: ECONOMY_AND_STORAGE_CONFIG.pocketCols, rows: ECONOMY_AND_STORAGE_CONFIG.pocketRows };
  }
  if (section === 'safeItems') {
    const sb = getSafeBoxTierDef((selectedSave.value?.safeBoxLevel ?? 1) as SafeBoxLevel);
    return { cols: sb.cols, rows: sb.rows };
  }
  const bagId = selectedSave.value?.loadout?.backpack;
  const bagDef = bagId ? ITEM_CATALOG[bagId] : null;
  return { cols: bagDef?.bagCols ?? 4, rows: bagDef?.bagRows ?? 3 };
}

function findFreeSpot(list: InventoryItem[], cols: number, rows: number, w: number, h: number): { x: number; y: number } {
  for (let y = 0; y <= Math.max(0, rows - h); y++) {
    for (let x = 0; x <= Math.max(0, cols - w); x++) {
      const collides = list.some((other) => {
        const oDef = ITEM_CATALOG[other.defId];
        const ow = other.rotated ? (oDef?.gridH ?? 1) : (oDef?.gridW ?? 1);
        const oh = other.rotated ? (oDef?.gridW ?? 1) : (oDef?.gridH ?? 1);
        const ox = other.gridX ?? 0;
        const oy = other.gridY ?? 0;
        return x < ox + ow && x + w > ox && y < oy + oh && y + h > oy;
      });
      if (!collides) return { x, y };
    }
  }
  return { x: 0, y: 0 };
}

function grantItemToBag(): void {
  if (!selectedSave.value) return;
  const def = ITEM_CATALOG[grantItemId.value];
  if (!def) return;
  const qty = Math.max(1, Math.min(999, Math.round(grantItemQty.value || 1)));
  if (!selectedSave.value[activeBag.value]) {
    selectedSave.value[activeBag.value] = [];
  }
  const list = selectedSave.value[activeBag.value];
  const { cols, rows } = getGridDimsForSection(activeBag.value);
  const pos = findFreeSpot(list, cols, rows, def.gridW, def.gridH);
  list.push({
    uid: `adm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    defId: def.id,
    quantity: qty,
    gridX: pos.x,
    gridY: pos.y,
  });
  syncJsonPreview();
  statusMsg.value = `已添加 ${def.name} ×${qty} 到当前区域（请点“保存修改到云端”）`;
}

function removeBagItem(uid: string): void {
  if (!selectedSave.value) return;
  const list = selectedSave.value[activeBag.value];
  if (!list) return;
  const idx = list.findIndex((i) => i.uid === uid);
  if (idx >= 0) {
    list.splice(idx, 1);
    syncJsonPreview();
    statusMsg.value = '已移除该物品（请点“保存修改到云端”生效）';
  }
}

function clearActiveBag(): void {
  if (!selectedSave.value) return;
  if (!window.confirm('确定清空该区域的所有物品？')) return;
  selectedSave.value[activeBag.value] = [];
  syncJsonPreview();
  statusMsg.value = '已清空该区域物品（请点“保存修改到云端”生效）';
}

function toggleOperatorUnlock(opId: string): void {
  if (!selectedSave.value || opId === 'default') return;
  const cur = new Set(selectedSave.value.unlockedOperators ?? ['default']);
  if (cur.has(opId)) {
    cur.delete(opId);
    if (selectedSave.value.selectedOperatorId === opId) {
      selectedSave.value.selectedOperatorId = 'default';
    }
  } else {
    cur.add(opId);
  }
  selectedSave.value.unlockedOperators = Array.from(cur);
  syncJsonPreview();
}

function unlockAllOperators(): void {
  if (!selectedSave.value) return;
  selectedSave.value.unlockedOperators = OPERATOR_CATALOG.map((o) => o.id);
  syncJsonPreview();
  statusMsg.value = '已解锁全部干员（请点“保存修改到云端”生效）';
}

function onLoadoutEquipChange(slot: 'head' | 'body' | 'weapon' | 'backpack', nextId: string | null): void {
  if (!selectedSave.value) return;
  selectedSave.value.loadout[slot] = nextId || null;
  if (slot === 'head') {
    const def = nextId ? ITEM_CATALOG[nextId] : null;
    selectedSave.value.loadout.headArmor = def?.armorLevel
      ? createArmorState(def.armorLevel, def.armorBonus)
      : null;
  } else if (slot === 'body') {
    const def = nextId ? ITEM_CATALOG[nextId] : null;
    selectedSave.value.loadout.bodyArmor = def?.armorLevel
      ? createArmorState(def.armorLevel, def.armorBonus)
      : null;
  }
  syncJsonPreview();
}

async function deletePlayer(userId: number, name: string): Promise<void> {
  if (!window.confirm(`确定删除玩家 "${name}" 及其云端存档？`)) return;
  const res = await auth.apiFetch(`/api/admin/users/${userId}`, { method: 'DELETE' });
  if (res.ok) {
    if (selectedUserId.value === userId) {
      selectedUserId.value = null;
      selectedSave.value = null;
    }
    await fetchUsers();
  }
}

onMounted(() => {
  void fetchUsers();
});
</script>

<template>
  <div class="adm-backdrop" @mousedown.stop @click.self="emit('close')">
    <div class="adm-modal">
      <header class="adm-head">
        <div>
          <h2>👑 管理员后台 // 全服玩家存档与开发工具</h2>
          <p>当前登录：{{ auth.user?.username }}（管理员） · SQLite 云端存档</p>
        </div>
        <div class="head-actions">
          <button type="button" class="tool-btn" @click="emit('openConfig')">⚙️ 配置设置</button>
          <button type="button" class="tool-btn" @click="emit('openEditor')">🗺️ 地图编辑器</button>
          <button type="button" class="close-btn" @click="emit('close')">✕ 关闭</button>
        </div>
      </header>

      <div class="adm-body">
        <!-- Left: Players List -->
        <aside class="users-pane">
          <div class="pane-top">
            <input
              v-model="searchQuery"
              type="text"
              class="search-input"
              placeholder="搜索用户名 / ID..."
            />
            <button type="button" class="refresh-btn" :disabled="loadingList" @click="fetchUsers">
              ↻
            </button>
          </div>

          <div class="users-list">
            <div
              v-for="u in filteredUsers"
              :key="u.id"
              class="user-row"
              :class="{ active: selectedUserId === u.id }"
              @click="selectUser(u.id)"
            >
              <div class="u-top">
                <span class="u-name">#{{ u.id }} {{ u.username }}</span>
                <span class="u-role" :class="u.role">{{ u.role === 'admin' ? '管理员' : '玩家' }}</span>
              </div>
              <div class="u-meta">
                <span v-if="u.hasSave">
                  🪙 {{ u.summary.roubles.toLocaleString() }} · 仓库 {{ u.summary.stashCount }}件 · 安全箱Lv{{ u.summary.safeBoxLevel }}
                </span>
                <span v-else class="no-save">暂无云存档</span>
              </div>
            </div>
          </div>
        </aside>

        <!-- Right: Selected Player Save Editor -->
        <section class="detail-pane">
          <template v-if="selectedUser">
            <div class="d-header">
              <div>
                <h3>{{ selectedUser.username }} 的云端档案</h3>
                <span class="d-sub">
                  最近同步：{{ selectedUpdatedAt ? new Date(selectedUpdatedAt).toLocaleString() : '尚未保存' }}
                  <template v-if="selectedSave">
                    · 仓库估值 🪙 {{ stashTotalValue.toLocaleString() }}
                  </template>
                </span>
              </div>
              <div class="d-actions">
                <button
                  v-if="selectedUser.role !== 'admin'"
                  type="button"
                  class="mini-btn danger"
                  @click="deletePlayer(selectedUser.id, selectedUser.username)"
                >
                  删除账号
                </button>
              </div>
            </div>

            <div v-if="!selectedSave" class="empty-save">
              该账号尚未生成云端存档（玩家登录后进入大厅会自动初始化）。
            </div>

            <template v-else>
              <div class="sub-tabs">
                <button
                  type="button"
                  class="stab"
                  :class="{ active: activeTab === 'items' }"
                  @click="activeTab = 'items'"
                >
                  📦 仓库与背包 ({{ (selectedSave.stash?.length ?? 0) }})
                </button>
                <button
                  type="button"
                  class="stab"
                  :class="{ active: activeTab === 'loadout' }"
                  @click="activeTab = 'loadout'"
                >
                  🪖 穿戴装备
                </button>
                <button
                  type="button"
                  class="stab"
                  :class="{ active: activeTab === 'overview' }"
                  @click="activeTab = 'overview'"
                >
                  💰 金币与干员
                </button>
                <button
                  type="button"
                  class="stab"
                  :class="{ active: activeTab === 'quests' }"
                  @click="activeTab = 'quests'"
                >
                  📋 任务进度 ({{ selectedSave.quests?.length ?? 0 }})
                </button>
                <button
                  type="button"
                  class="stab"
                  :class="{ active: activeTab === 'json' }"
                  @click="syncJsonPreview(); activeTab = 'json'"
                >
                  { } JSON
                </button>
              </div>

              <!-- TAB: 仓库与背包物品 -->
              <div v-if="activeTab === 'items'" class="tab-content">
                <div class="bag-switch-row">
                  <button
                    type="button"
                    class="bag-pill"
                    :class="{ active: activeBag === 'stash' }"
                    @click="activeBag = 'stash'"
                  >
                    特勤仓库 ({{ selectedSave.stash?.length ?? 0 }})
                  </button>
                  <button
                    type="button"
                    class="bag-pill"
                    :class="{ active: activeBag === 'pocketItems' }"
                    @click="activeBag = 'pocketItems'"
                  >
                    随身口袋 ({{ selectedSave.pocketItems?.length ?? 0 }})
                  </button>
                  <button
                    type="button"
                    class="bag-pill"
                    :class="{ active: activeBag === 'safeItems' }"
                    @click="activeBag = 'safeItems'"
                  >
                    安全箱 ({{ selectedSave.safeItems?.length ?? 0 }})
                  </button>
                  <button
                    type="button"
                    class="bag-pill"
                    :class="{ active: activeBag === 'backpackItems' }"
                    @click="activeBag = 'backpackItems'"
                  >
                    随身背包 ({{ selectedSave.backpackItems?.length ?? 0 }})
                  </button>
                  <button type="button" class="mini-btn danger ml-auto" @click="clearActiveBag">
                    清空当前区
                  </button>
                </div>

                <!-- 发放物品栏 -->
                <div class="grant-bar">
                  <input
                    v-model="itemFilter"
                    type="text"
                    class="filter-in"
                    placeholder="筛选物品名称..."
                  />
                  <select v-model="grantItemId" class="sel-in flex-1">
                    <option v-for="item in filteredGrantItems" :key="item.id" :value="item.id">
                      {{ item.name }} [{{ item.gridW }}×{{ item.gridH }}] 🪙{{ item.baseValue.toLocaleString() }}
                    </option>
                  </select>
                  <input v-model.number="grantItemQty" type="number" min="1" max="999" class="qty-in" />
                  <button type="button" class="mini-btn accent" @click="grantItemToBag">
                    + 发放物品
                  </button>
                </div>

                <!-- 物品清单 -->
                <div class="items-scroll">
                  <div v-if="currentBagItems.length === 0" class="empty-bag">该区域暂无物品</div>
                  <div
                    v-for="item in currentBagItems"
                    :key="item.uid"
                    class="item-row"
                    :class="`rarity-${getItemDef(item.defId).rarity}`"
                  >
                    <img
                      v-if="getItemDef(item.defId).icon"
                      :src="getItemDef(item.defId).icon"
                      class="it-icon pixel-art"
                    />
                    <div class="it-info">
                      <div class="it-name">
                        {{ getItemDef(item.defId).name }}
                        <span v-if="item.weaponAffixes?.length" class="it-tag">
                          {{ item.weaponAffixes.length }}词条
                        </span>
                      </div>
                      <div class="it-meta">
                        坐标 ({{ item.gridX ?? 0 }}, {{ item.gridY ?? 0 }}) ·
                        {{ getItemDef(item.defId).gridW }}×{{ getItemDef(item.defId).gridH }} ·
                        单价 🪙{{ getItemDef(item.defId).baseValue.toLocaleString() }}
                      </div>
                    </div>
                    <div class="it-actions">
                      <span class="qty-lbl">数量</span>
                      <input
                        v-model.number="item.quantity"
                        type="number"
                        min="1"
                        max="999"
                        class="qty-in"
                        @change="syncJsonPreview()"
                      />
                      <button type="button" class="mini-btn danger" @click="removeBagItem(item.uid)">
                        删除
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- TAB: 穿戴装备 -->
              <div v-else-if="activeTab === 'loadout'" class="tab-content">
                <div class="edit-card">
                  <div class="ec-title">头部防具（头盔）</div>
                  <div class="ec-row">
                    <select
                      :value="selectedSave.loadout.head ?? ''"
                      class="sel-in flex-1"
                      @change="onLoadoutEquipChange('head', ($event.target as HTMLSelectElement).value || null)"
                    >
                      <option value="">未装备</option>
                      <option v-for="d in headOptions" :key="d.id" :value="d.id">
                        {{ d.name }} (Lv.{{ d.armorLevel }} · 耐久 {{ d.armorBonus }})
                      </option>
                    </select>
                    <template v-if="selectedSave.loadout.headArmor">
                      <span class="qty-lbl">耐久</span>
                      <input
                        v-model.number="selectedSave.loadout.headArmor.currentDurability"
                        type="number"
                        min="0"
                        :max="selectedSave.loadout.headArmor.maxDurability"
                        class="qty-in"
                        @change="syncJsonPreview()"
                      />
                    </template>
                  </div>
                </div>

                <div class="edit-card">
                  <div class="ec-title">躯干防具（防弹衣）</div>
                  <div class="ec-row">
                    <select
                      :value="selectedSave.loadout.body ?? ''"
                      class="sel-in flex-1"
                      @change="onLoadoutEquipChange('body', ($event.target as HTMLSelectElement).value || null)"
                    >
                      <option value="">未装备</option>
                      <option v-for="d in bodyOptions" :key="d.id" :value="d.id">
                        {{ d.name }} (Lv.{{ d.armorLevel }} · 耐久 {{ d.armorBonus }})
                      </option>
                    </select>
                    <template v-if="selectedSave.loadout.bodyArmor">
                      <span class="qty-lbl">耐久</span>
                      <input
                        v-model.number="selectedSave.loadout.bodyArmor.currentDurability"
                        type="number"
                        min="0"
                        :max="selectedSave.loadout.bodyArmor.maxDurability"
                        class="qty-in"
                        @change="syncJsonPreview()"
                      />
                    </template>
                  </div>
                </div>

                <div class="edit-card">
                  <div class="ec-title">主武器</div>
                  <div class="ec-row">
                    <select
                      :value="selectedSave.loadout.weapon ?? ''"
                      class="sel-in flex-1"
                      @change="onLoadoutEquipChange('weapon', ($event.target as HTMLSelectElement).value || null)"
                    >
                      <option value="">未装备（仅匕首）</option>
                      <option v-for="d in weaponOptions" :key="d.id" :value="d.id">
                        {{ d.name }}
                      </option>
                    </select>
                  </div>
                </div>

                <div class="edit-card">
                  <div class="ec-title">战术背包</div>
                  <div class="ec-row">
                    <select
                      :value="selectedSave.loadout.backpack ?? ''"
                      class="sel-in flex-1"
                      @change="onLoadoutEquipChange('backpack', ($event.target as HTMLSelectElement).value || null)"
                    >
                      <option value="">未装备</option>
                      <option v-for="d in bagOptions" :key="d.id" :value="d.id">
                        {{ d.name }} ({{ d.bagCols }}×{{ d.bagRows }})
                      </option>
                    </select>
                  </div>
                </div>
              </div>

              <!-- TAB: 金币、安全箱与干员 -->
              <div v-else-if="activeTab === 'overview'" class="tab-content">
                <div class="edit-card">
                  <div class="ec-title">金币余额</div>
                  <div class="ec-row">
                    <input
                      v-model.number="selectedSave.roubles"
                      type="number"
                      min="0"
                      class="num-in"
                      @change="syncJsonPreview()"
                    />
                    <button type="button" class="mini-btn" @click="addRoubles(10000)">+1万</button>
                    <button type="button" class="mini-btn" @click="addRoubles(100000)">+10万</button>
                    <button type="button" class="mini-btn" @click="addRoubles(1000000)">+100万</button>
                    <button
                      type="button"
                      class="mini-btn danger"
                      @click="selectedSave.roubles = 0; syncJsonPreview()"
                    >
                      清零
                    </button>
                  </div>
                </div>

                <div class="edit-card">
                  <div class="ec-title">安全箱等级</div>
                  <div class="ec-row">
                    <select
                      v-model.number="selectedSave.safeBoxLevel"
                      class="sel-in"
                      @change="syncJsonPreview()"
                    >
                      <option :value="1">Lv.1 (2×1)</option>
                      <option :value="2">Lv.2 (2×2)</option>
                      <option :value="3">Lv.3 (3×2)</option>
                      <option :value="4">Lv.4 (3×3)</option>
                    </select>
                  </div>
                </div>

                <div class="edit-card">
                  <div class="ec-title">干员解锁与出战</div>
                  <div class="ec-row">
                    <label
                      v-for="op in OPERATOR_CATALOG"
                      :key="op.id"
                      class="op-chk"
                    >
                      <input
                        type="checkbox"
                        :checked="op.isDefault || (selectedSave.unlockedOperators ?? ['default']).includes(op.id)"
                        :disabled="op.isDefault"
                        @change="toggleOperatorUnlock(op.id)"
                      />
                      <span>{{ op.name }}</span>
                    </label>
                    <button type="button" class="mini-btn accent" @click="unlockAllOperators">
                      解锁全部
                    </button>
                  </div>
                  <div class="ec-row" style="margin-top: 4px;">
                    <span class="qty-lbl">当前出战：</span>
                    <select
                      v-model="selectedSave.selectedOperatorId"
                      class="sel-in"
                      @change="syncJsonPreview()"
                    >
                      <option v-for="op in OPERATOR_CATALOG" :key="op.id" :value="op.id">
                        {{ op.name }}
                      </option>
                    </select>
                  </div>
                </div>
              </div>

              <!-- TAB: 任务进度 -->
              <div v-else-if="activeTab === 'quests'" class="tab-content">
                <div class="items-scroll">
                  <div v-for="q in selectedSave.quests" :key="q.id" class="quest-row">
                    <div class="q-info">
                      <div class="it-name">{{ q.title }}</div>
                      <div class="it-meta">{{ q.description }} · 奖励 🪙{{ q.rewardRoubles.toLocaleString() }}</div>
                    </div>
                    <div class="it-actions">
                      <input
                        v-model.number="q.progress"
                        type="number"
                        min="0"
                        :max="q.target"
                        class="qty-in"
                        @change="syncJsonPreview()"
                      />
                      <span class="qty-lbl">/ {{ q.target }}</span>
                      <button
                        type="button"
                        class="mini-btn"
                        @click="q.progress = q.target; syncJsonPreview()"
                      >
                        标为完成
                      </button>
                      <label class="op-chk">
                        <input
                          v-model="q.claimed"
                          type="checkbox"
                          @change="syncJsonPreview()"
                        />
                        <span>已领奖</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              <!-- TAB: JSON -->
              <div v-else class="json-editor">
                <textarea v-model="rawJsonText" class="json-area" spellcheck="false"></textarea>
              </div>

              <div class="save-bar">
                <span class="status-msg">{{ statusMsg }}</span>
                <button type="button" class="save-btn" @click="savePlayerData()">
                  💾 保存修改到云端
                </button>
              </div>
            </template>
          </template>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.adm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 75;
  background: rgba(6, 8, 12, 0.82);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
}
.adm-modal {
  width: min(1060px, 97vw);
  height: min(680px, 94dvh);
  background: rgba(11, 15, 20, 0.96);
  border: 1px solid rgba(243, 198, 79, 0.4);
  border-top: 2px solid #f3c64f;
  clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: #e8eef5;
}
.adm-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid rgba(175, 192, 212, 0.16);
  padding-bottom: 8px;
}
.adm-head h2 {
  margin: 0;
  font-size: 16px;
  color: #f3c64f;
}
.adm-head p {
  margin: 2px 0 0;
  font-size: 11px;
  color: #8c9bae;
}
.head-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.tool-btn,
.close-btn {
  padding: 6px 10px;
  font-size: 11px;
  font-weight: 700;
  background: rgba(20, 26, 34, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.28);
  color: #dce4ee;
  cursor: pointer;
}
.adm-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 10px;
}
.users-pane {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  background: rgba(8, 11, 15, 0.85);
  border: 1px solid rgba(175, 192, 212, 0.16);
  padding: 8px;
}
.pane-top {
  display: flex;
  gap: 6px;
}
.search-input {
  flex: 1;
  padding: 6px 8px;
  background: #0d1117;
  border: 1px solid #2b3644;
  color: #e8eef5;
  font-size: 12px;
}
.refresh-btn {
  padding: 6px 10px;
  background: #18212b;
  border: 1px solid #324152;
  color: #dce4ee;
  cursor: pointer;
}
.users-list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.user-row {
  padding: 8px;
  background: rgba(16, 21, 28, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.14);
  cursor: pointer;
}
.user-row.active {
  border-color: #f3c64f;
  background: rgba(243, 198, 79, 0.1);
}
.u-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}
.u-name {
  font-size: 13px;
  font-weight: 800;
}
.u-role {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 3px;
  background: rgba(76, 201, 240, 0.15);
  color: #7dd3fc;
}
.u-role.admin {
  background: rgba(243, 198, 79, 0.2);
  color: #f3c64f;
}
.u-meta {
  font-size: 11px;
  color: #93a4b6;
}
.no-save {
  color: #64748b;
  font-style: italic;
}
.detail-pane {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  background: rgba(8, 11, 15, 0.85);
  border: 1px solid rgba(175, 192, 212, 0.16);
  padding: 10px 12px;
}
.d-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.d-header h3 {
  margin: 0;
  font-size: 15px;
}
.d-sub {
  font-size: 11px;
  color: #8c9bae;
}
.sub-tabs {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
  border-bottom: 1px solid #202a35;
  padding-bottom: 6px;
}
.stab {
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 700;
  background: rgba(18, 24, 32, 0.9);
  border: 1px solid #2a3644;
  color: #9bb0c4;
  cursor: pointer;
}
.stab.active {
  border-color: #ff8c1a;
  background: rgba(255, 140, 26, 0.16);
  color: #ff9f40;
}
.tab-content {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
}
.bag-switch-row {
  display: flex;
  gap: 5px;
  align-items: center;
  flex-wrap: wrap;
}
.bag-pill {
  padding: 4px 9px;
  font-size: 11px;
  font-weight: 700;
  background: #141b24;
  border: 1px solid #2b3746;
  color: #9bb0c4;
  cursor: pointer;
}
.bag-pill.active {
  border-color: #4cc9f0;
  background: rgba(76, 201, 240, 0.16);
  color: #7dd3fc;
}
.ml-auto {
  margin-left: auto;
}
.grant-bar {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
  padding: 6px 8px;
  background: rgba(15, 22, 30, 0.92);
  border: 1px solid #273341;
}
.filter-in {
  width: 120px;
  padding: 5px 8px;
  background: #0a0d12;
  border: 1px solid #2c3846;
  color: #e8eef5;
  font-size: 11px;
}
.items-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.empty-bag,
.empty-save {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #7f8f9f;
  font-size: 12px;
  padding: 20px;
}
.item-row,
.quest-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  background: rgba(16, 22, 29, 0.92);
  border: 1px solid #283442;
  border-left: 3px solid #64748b;
}
.item-row.rarity-uncommon { border-left-color: #2ecc71; }
.item-row.rarity-rare { border-left-color: #3498db; }
.item-row.rarity-epic { border-left-color: #b469ff; }
.item-row.rarity-legendary { border-left-color: #f3c64f; }
.item-row.rarity-mythic { border-left-color: #ff4d4f; }
.it-icon {
  width: 28px;
  height: 28px;
  object-fit: contain;
  background: #0a0e13;
  border: 1px solid #25313e;
  flex-shrink: 0;
}
.it-info,
.q-info {
  flex: 1;
  min-width: 0;
}
.it-name {
  font-size: 12px;
  font-weight: 700;
  color: #e8eef5;
}
.it-tag {
  margin-left: 4px;
  font-size: 10px;
  padding: 0 4px;
  background: rgba(243, 198, 79, 0.16);
  color: #f3c64f;
}
.it-meta {
  font-size: 10px;
  color: #8c9bae;
}
.it-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}
.qty-lbl {
  font-size: 11px;
  color: #8c9bae;
}
.edit-card {
  background: rgba(15, 20, 27, 0.9);
  border: 1px solid #26313d;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ec-title {
  font-size: 12px;
  font-weight: 700;
  color: #ff9f40;
}
.ec-row {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}
.op-chk {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #dce4ee;
  cursor: pointer;
}
.num-in,
.sel-in,
.qty-in {
  padding: 5px 8px;
  background: #0a0d12;
  border: 1px solid #2c3846;
  color: #e8eef5;
  font-size: 12px;
}
.qty-in {
  width: 60px;
}
.flex-1 {
  flex: 1;
  min-width: 140px;
}
.mini-btn {
  padding: 5px 9px;
  font-size: 11px;
  font-weight: 700;
  background: #1a232e;
  border: 1px solid #354556;
  color: #dce4ee;
  cursor: pointer;
}
.mini-btn.accent {
  border-color: #2ecc71;
  background: rgba(46, 204, 113, 0.16);
  color: #6df5b2;
}
.mini-btn.danger {
  border-color: rgba(255, 59, 48, 0.5);
  color: #ff7e77;
}
.json-editor {
  flex: 1;
  min-height: 0;
  display: flex;
}
.json-area {
  width: 100%;
  height: 100%;
  background: #090c10;
  border: 1px solid #2b3744;
  color: #a7f3d0;
  font-family: monospace;
  font-size: 11px;
  padding: 8px;
  resize: none;
}
.save-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid #232d38;
}
.status-msg {
  font-size: 12px;
  color: #93f0be;
}
.save-btn {
  padding: 8px 16px;
  background: linear-gradient(135deg, #f3c64f 0%, #d49b1e 100%);
  border: none;
  color: #141006;
  font-size: 12px;
  font-weight: 900;
  cursor: pointer;
}

@media (max-height: 600px), (max-width: 820px) {
  .adm-body {
    grid-template-columns: 200px minmax(0, 1fr);
    gap: 8px;
  }
}
</style>
