<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue';
import ModeSelectModal from '@/components/ModeSelectModal.vue';
import QuestShowcaseModal from '@/components/QuestShowcaseModal.vue';
import TraderModal from '@/components/TraderModal.vue';
import { SHOW_DEV_TOOLS } from '@/config/featureFlags';
import SafeBoxUpgradeModal from '@/components/SafeBoxUpgradeModal.vue';
import WeaponUpgradeModal from '@/components/WeaponUpgradeModal.vue';

const ConfigSettingsModal = SHOW_DEV_TOOLS
  ? defineAsyncComponent(() => import('@/components/ConfigSettingsModal.vue'))
  : null;
import {
  getEffSize,
  type GridContainerKind,
  useGameStore,
} from '@/core/gameStore';
import { getItemDef } from '@/data/items';
import { AFFIX_TIER_META, getHighestAffixTier } from '@/data/weaponAffixes';
import { getUpgradeConfig } from '@/data/weaponUpgrade';
import type { EquipSlot, InventoryItem } from '@/data/types';
import { getUpgradePoints } from '@/systems/WeaponUpgradeSystem';

const STASH_CELL_PX = 48;
const CARRY_CELL_PX = 40;
const emit = defineEmits<{ 'back-title': []; 'open-editor': [] }>();
const store = useGameStore();
const shopOpen = ref(false);
const questOpen = ref(false);
const modeSelectOpen = ref(false);
const configOpen = ref(false);
const safeBoxModalOpen = ref(false);
const upgradeTarget = ref<{ location: GridContainerKind | 'equipped'; uid: string } | null>(null);

function onSelectMode(_modeId: 'wasteland_hunt'): void {
  modeSelectOpen.value = false;
  store.startRaid();
}

function isWeaponUpgradable(defId: string): boolean {
  const def = getItemDef(defId);
  return def.category === 'weapon' && Boolean(getUpgradeConfig(def.weaponStats?.ballisticsKey));
}

function openItemDetail(location: GridContainerKind, item: InventoryItem): void {
  upgradeTarget.value = { location, uid: item.uid };
}

const equippedWeapon = computed(() =>
  store.loadout.weapon ? getItemDef(store.loadout.weapon) : null
);
const dollWeaponStyle = computed(() => {
  const def = equippedWeapon.value;
  if (!def?.rigVisual) return {};
  const scale = def.rigVisual.scale ?? 0.42;
  const size = Math.round(96 * scale);
  const isCompact = scale <= 0.3;
  const offsetX = isCompact ? 20 : 6;
  const offsetY = isCompact ? 2 : 5;
  return {
    left: `${Math.round(48 - size / 2 + offsetX)}px`,
    top: `${Math.round(48 - size / 2 + offsetY)}px`,
    width: `${size}px`,
    height: `${size}px`,
  };
});
const equippedHead = computed(() =>
  store.loadout.head ? getItemDef(store.loadout.head) : null
);
const equippedBody = computed(() =>
  store.loadout.body ? getItemDef(store.loadout.body) : null
);
const equippedBag = computed(() =>
  store.loadout.backpack ? getItemDef(store.loadout.backpack) : null
);

const GEAR_OVERLAY_SRC: Record<string, string> = {
  rig_helmet_lv1: '/assets/gear/rig_helmet_lv1.png',
  rig_helmet_lv2: '/assets/gear/rig_helmet_lv2.png',
  rig_helmet_lv3: '/assets/gear/rig_helmet_lv3.png',
  rig_helmet_lv4: '/assets/gear/rig_helmet_lv4.png',
  rig_helmet_lv5: '/assets/gear/rig_helmet_lv5.png',
  rig_helmet_lv6: '/assets/gear/rig_helmet_lv6.png',
  rig_armor_lv1: '/assets/gear/rig_armor_lv1.png',
  rig_armor_lv2: '/assets/gear/rig_armor_lv2.png',
  rig_armor_lv3: '/assets/gear/rig_armor_lv3.png',
  rig_armor_lv4: '/assets/gear/rig_armor_lv4.png',
  rig_armor_lv5: '/assets/gear/rig_armor_lv5.png',
  rig_armor_lv6: '/assets/gear/rig_armor_lv6.png',
  gear_bag_tactical: '/assets/gear/bag_tactical.png',
  gear_bag_heavy: '/assets/gear/bag_heavy.png',
};

function handleStashDblClick(item: InventoryItem): void {
  const def = getItemDef(item.defId);
  if (def.category === 'repair') {
    store.repairEquippedWithKit('stash', item.uid);
  } else {
    store.equipItemFromStash(item.uid);
  }
}

type DragPayload =
  | {
      source: GridContainerKind;
      uid: string;
      defId: string;
      rotated: boolean;
      grabX: number;
      grabY: number;
      cellPx: number;
    }
  | {
      source: 'slot';
      slot: EquipSlot;
      defId: string;
      rotated: boolean;
      grabX: number;
      grabY: number;
      cellPx: number;
    };

const activeDrag = ref<DragPayload | null>(null);
const hoveredItem = ref<{ container: GridContainerKind; uid: string } | null>(null);
const hoverGrid = ref<{ container: GridContainerKind; x: number; y: number } | null>(null);
const hoverSlot = ref<EquipSlot | null>(null);
const hoverCharacter = ref(false);

function handleRotateKey(e: KeyboardEvent): void {
  if (e.key !== 'r' && e.key !== 'R') return;
  if (activeDrag.value) {
    activeDrag.value.rotated = !activeDrag.value.rotated;
  } else if (hoveredItem.value) {
    store.rotateItemInGrid(hoveredItem.value.container, hoveredItem.value.uid);
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleRotateKey);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleRotateKey);
});

function isGridPreviewValid(container: GridContainerKind, x: number, y: number): boolean {
  if (!activeDrag.value) return false;
  if (activeDrag.value.source === 'slot' && container === 'bag' && activeDrag.value.slot === 'backpack') {
    return false;
  }
  const ignoreUid = activeDrag.value.source === container ? activeDrag.value.uid : undefined;
  return store.canPlaceInContainer(
    container,
    activeDrag.value.defId,
    x,
    y,
    activeDrag.value.rotated,
    ignoreUid
  );
}

function onDragStartGridItem(e: DragEvent, source: GridContainerKind, item: InventoryItem): void {
  const el = e.currentTarget as HTMLElement;
  const rect = el.getBoundingClientRect();
  const cellPx = source === 'stash' ? STASH_CELL_PX : CARRY_CELL_PX;
  activeDrag.value = {
    source,
    uid: item.uid,
    defId: item.defId,
    rotated: Boolean(item.rotated),
    grabX: e.clientX - rect.left,
    grabY: e.clientY - rect.top,
    cellPx,
  };
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', item.uid);
  }
}

function onDragStartSlot(e: DragEvent, slot: EquipSlot, defId: string | null): void {
  if (!defId) return;
  const def = getItemDef(defId);
  activeDrag.value = {
    source: 'slot',
    slot,
    defId,
    rotated: false,
    grabX: (def.gridW * STASH_CELL_PX) / 2,
    grabY: (def.gridH * STASH_CELL_PX) / 2,
    cellPx: STASH_CELL_PX,
  };
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', slot);
  }
}

function onDragOverGrid(
  e: DragEvent,
  container: GridContainerKind,
  cols: number,
  rows: number,
  targetCellPx: number
): void {
  if (!activeDrag.value) return;
  e.preventDefault();
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const { w, h } = getEffSize(activeDrag.value.defId, activeDrag.value.rotated);
  const scale = targetCellPx / activeDrag.value.cellPx;
  const gx = Math.round((e.clientX - rect.left - activeDrag.value.grabX * scale) / targetCellPx);
  const gy = Math.round((e.clientY - rect.top - activeDrag.value.grabY * scale) / targetCellPx);
  hoverGrid.value = {
    container,
    x: Math.max(0, Math.min(Math.max(0, cols - w), gx)),
    y: Math.max(0, Math.min(Math.max(0, rows - h), gy)),
  };
}

function onDropGrid(container: GridContainerKind): void {
  if (!activeDrag.value || !hoverGrid.value || hoverGrid.value.container !== container) {
    clearDrag();
    return;
  }
  const { x, y } = hoverGrid.value;
  if (activeDrag.value.source === 'slot') {
    store.unequipSlot(activeDrag.value.slot, container, x, y);
  } else {
    store.moveOrTransferGridItem(
      activeDrag.value.source,
      container,
      activeDrag.value.uid,
      x,
      y,
      activeDrag.value.rotated
    );
  }
  clearDrag();
}

const canDropOnCharacter = computed(() => {
  if (!activeDrag.value || activeDrag.value.source === 'slot') return false;
  return Boolean(getItemDef(activeDrag.value.defId).equipSlot);
});

function onDropCharacter(): void {
  if (activeDrag.value && activeDrag.value.source !== 'slot') {
    store.equipItemFromContainer(activeDrag.value.source, activeDrag.value.uid);
  }
  clearDrag();
}

function canDropOnSlot(slot: EquipSlot): boolean {
  if (!activeDrag.value || activeDrag.value.source === 'slot') return false;
  return getItemDef(activeDrag.value.defId).equipSlot === slot;
}

function onDropSlot(slot: EquipSlot): void {
  if (activeDrag.value && activeDrag.value.source !== 'slot') {
    store.equipItemFromContainer(activeDrag.value.source, activeDrag.value.uid, slot);
  }
  clearDrag();
}

function clearDrag(): void {
  activeDrag.value = null;
  hoverGrid.value = null;
  hoverSlot.value = null;
  hoverCharacter.value = false;
}

function gridItemStyle(item: InventoryItem, cellPx: number): Record<string, string> {
  const { w, h } = getEffSize(item.defId, Boolean(item.rotated));
  return {
    left: `${(item.gridX ?? 0) * cellPx}px`,
    top: `${(item.gridY ?? 0) * cellPx}px`,
    width: `${w * cellPx}px`,
    height: `${h * cellPx}px`,
  };
}

function previewRectStyle(
  x: number,
  y: number,
  defId: string,
  cellPx: number,
  rotated = false
): Record<string, string> {
  const { w, h } = getEffSize(defId, rotated);
  return {
    left: `${x * cellPx}px`,
    top: `${y * cellPx}px`,
    width: `${w * cellPx}px`,
    height: `${h * cellPx}px`,
  };
}
</script>

<template>
  <div class="hideout-shell">
    <header class="topbar">
      <div class="brand">
        <span class="tag" style="cursor: pointer" title="返回标题页" @click="emit('back-title')">
          返回标题
        </span>
        <h1>废土余生 // 特勤整备仓库</h1>
      </div>
      <div class="topbar-right">
        <button v-if="SHOW_DEV_TOOLS" class="quest-open-btn" @click="configOpen = true">
          ⚙️ 配置设置
        </button>
        <button v-if="SHOW_DEV_TOOLS" class="quest-open-btn" @click="emit('open-editor')">
          地图编辑器
        </button>
        <button class="quest-open-btn" @click="questOpen = true">
          收藏室
        </button>
        <button class="shop-open-btn" @click="shopOpen = true">
          黑市军火商 // 商店
        </button>
        <div class="currency-box">
          <span class="label">金币余额</span>
          <span class="value">🪙 {{ store.roubles.toLocaleString() }}</span>
          <span class="label muted">仓库 🪙 {{ store.stashValue.toLocaleString() }}</span>
        </div>
      </div>
    </header>

    <main class="hideout-two-col">
      <!-- Left: Operator Drop Zone + 4 Slots + 5x1 Pockets + 2x2 Safe Box + Backpack -->
      <section class="panel operator-panel">
        <div class="panel-header">
          <h2>干员整备</h2>
          <span class="armor-badge">
            {{
              store.maxArmorLevel > 0
                ? `Lv.${store.maxArmorLevel} 耐久 ${store.totalArmorBonus}/${store.totalMaxArmorBonus}`
                : '无护甲 0'
            }}
          </span>
        </div>

        <div
          class="operator-stage"
          :class="{
            'drop-ok': hoverCharacter && canDropOnCharacter,
            'drop-bad': hoverCharacter && activeDrag && !canDropOnCharacter,
          }"
          @dragover.prevent="hoverCharacter = true"
          @dragleave="hoverCharacter = false"
          @drop.prevent.stop="onDropCharacter"
        >
          <div class="paper-doll">
            <img
              v-if="equippedBag?.rigVisual"
              :src="GEAR_OVERLAY_SRC[equippedBag.rigVisual.textureKey]"
              class="doll-bag pixel-art"
            />
            <div class="doll-base pixel-art"></div>
            <img
              v-if="equippedBody?.rigVisual"
              :src="GEAR_OVERLAY_SRC[equippedBody.rigVisual.textureKey]"
              class="doll-layer pixel-art"
            />
            <img
              v-if="equippedHead?.rigVisual"
              :src="GEAR_OVERLAY_SRC[equippedHead.rigVisual.textureKey]"
              class="doll-layer doll-head pixel-art"
            />
            <img
              :src="equippedWeapon?.icon ?? '/assets/weapons/weapon_knife.png'"
              class="doll-weapon pixel-art"
              :class="{ 'is-knife': !equippedWeapon }"
              :style="equippedWeapon ? dollWeaponStyle : undefined"
            />
          </div>
          <span v-if="hoverCharacter && canDropOnCharacter" class="stage-hint">松开即可穿戴装备</span>
        </div>

        <div class="equip-slots">
          <div
            class="slot-card"
            :class="{
              'drop-ok': hoverSlot === 'head' && canDropOnSlot('head'),
              'drop-bad': hoverSlot === 'head' && activeDrag && !canDropOnSlot('head'),
              'is-clickable': Boolean(equippedHead),
            }"
            :draggable="Boolean(equippedHead)"
            @click="equippedHead && (upgradeTarget = { location: 'equipped', uid: 'head' })"
            @dragstart="onDragStartSlot($event, 'head', store.loadout.head)"
            @dragend="clearDrag"
            @dragover.prevent="hoverSlot = 'head'"
            @dragleave="hoverSlot = null"
            @drop.prevent.stop="onDropSlot('head')"
          >
            <div class="slot-icon-box">
              <img v-if="equippedHead?.icon" :src="equippedHead.icon" class="pixel-art slot-img" />
              <span v-else class="slot-empty">头部</span>
            </div>
            <div class="slot-info">
              <div class="slot-title">头盔</div>
              <div class="slot-name">{{ equippedHead ? equippedHead.shortName : '未装备' }}</div>
            </div>
            <button v-if="equippedHead" class="unequip-btn" @click.stop="store.unequipSlot('head')">
              卸下
            </button>
          </div>

          <div
            class="slot-card"
            :class="{
              'drop-ok': hoverSlot === 'body' && canDropOnSlot('body'),
              'drop-bad': hoverSlot === 'body' && activeDrag && !canDropOnSlot('body'),
              'is-clickable': Boolean(equippedBody),
            }"
            :draggable="Boolean(equippedBody)"
            @click="equippedBody && (upgradeTarget = { location: 'equipped', uid: 'body' })"
            @dragstart="onDragStartSlot($event, 'body', store.loadout.body)"
            @dragend="clearDrag"
            @dragover.prevent="hoverSlot = 'body'"
            @dragleave="hoverSlot = null"
            @drop.prevent.stop="onDropSlot('body')"
          >
            <div class="slot-icon-box">
              <img v-if="equippedBody?.icon" :src="equippedBody.icon" class="pixel-art slot-img" />
              <span v-else class="slot-empty">躯干</span>
            </div>
            <div class="slot-info">
              <div class="slot-title">防弹衣</div>
              <div class="slot-name">{{ equippedBody ? equippedBody.shortName : '绿背心' }}</div>
            </div>
            <button v-if="equippedBody" class="unequip-btn" @click.stop="store.unequipSlot('body')">
              卸下
            </button>
          </div>

          <div
            class="slot-card"
            :class="{
              'drop-ok': hoverSlot === 'weapon' && canDropOnSlot('weapon'),
              'drop-bad': hoverSlot === 'weapon' && activeDrag && !canDropOnSlot('weapon'),
              'is-clickable': Boolean(equippedWeapon),
            }"
            :draggable="Boolean(equippedWeapon)"
            @click="equippedWeapon && (upgradeTarget = { location: 'equipped', uid: 'weapon' })"
            @dragstart="onDragStartSlot($event, 'weapon', store.loadout.weapon)"
            @dragend="clearDrag"
            @dragover.prevent="hoverSlot = 'weapon'"
            @dragleave="hoverSlot = null"
            @drop.prevent.stop="onDropSlot('weapon')"
          >
            <div class="slot-icon-box">
              <img
                :src="equippedWeapon?.icon ?? '/assets/weapons/weapon_knife.png'"
                class="pixel-art slot-img"
              />
            </div>
            <div class="slot-info">
              <div class="slot-title">主武器</div>
              <div class="slot-name">
                {{ equippedWeapon ? equippedWeapon.shortName : '战术匕首' }}
                <span
                  v-if="equippedWeapon && getUpgradePoints(store.loadout.weaponUpgrade) > 0"
                  class="slot-mod-tag"
                >
                  +{{ getUpgradePoints(store.loadout.weaponUpgrade) }}
                </span>
                <span
                  v-if="equippedWeapon && store.loadout.weaponAffixes?.length"
                  class="slot-affix-tag"
                  :style="{
                    color: AFFIX_TIER_META[getHighestAffixTier(store.loadout.weaponAffixes) ?? 'white'].color,
                  }"
                >
                  ◆{{ store.loadout.weaponAffixes.length }}词条
                </span>
              </div>
            </div>
            <button
              v-if="equippedWeapon && isWeaponUpgradable(equippedWeapon.id)"
              class="mod-btn"
              @click.stop="upgradeTarget = { location: 'equipped', uid: 'weapon' }"
            >
              改装
            </button>
            <button v-if="equippedWeapon" class="unequip-btn" @click.stop="store.unequipSlot('weapon')">
              卸下
            </button>
          </div>

          <div
            class="slot-card"
            :class="{
              'drop-ok': hoverSlot === 'backpack' && canDropOnSlot('backpack'),
              'drop-bad': hoverSlot === 'backpack' && activeDrag && !canDropOnSlot('backpack'),
              'is-clickable': Boolean(equippedBag),
            }"
            :draggable="Boolean(equippedBag)"
            @click="equippedBag && (upgradeTarget = { location: 'equipped', uid: 'backpack' })"
            @dragstart="onDragStartSlot($event, 'backpack', store.loadout.backpack)"
            @dragend="clearDrag"
            @dragover.prevent="hoverSlot = 'backpack'"
            @dragleave="hoverSlot = null"
            @drop.prevent.stop="onDropSlot('backpack')"
          >
            <div class="slot-icon-box">
              <img v-if="equippedBag?.icon" :src="equippedBag.icon" class="pixel-art slot-img" />
              <span v-else class="slot-empty">背包</span>
            </div>
            <div class="slot-info">
              <div class="slot-title">背包</div>
              <div class="slot-name">{{ equippedBag ? equippedBag.shortName : '未装备' }}</div>
            </div>
            <button
              v-if="equippedBag"
              class="unequip-btn"
              @click.stop="store.unequipSlot('backpack')"
            >
              卸下
            </button>
          </div>
        </div>

        <!-- 5x1 Pockets + 2x2 Safe Box -->
        <div class="carry-split">
          <div class="bag-section flex-1">
            <div class="bag-head">
              <span>随身口袋 (5×1)</span>
            </div>
            <div class="bag-grid-wrap">
              <div
                class="bag-grid"
                :style="{
                  width: `${store.pocketCols * CARRY_CELL_PX}px`,
                  height: `${store.pocketRows * CARRY_CELL_PX}px`,
                  gridTemplateColumns: `repeat(${store.pocketCols}, ${CARRY_CELL_PX}px)`,
                  gridTemplateRows: `repeat(${store.pocketRows}, ${CARRY_CELL_PX}px)`,
                }"
                @dragover="onDragOverGrid($event, 'pocket', store.pocketCols, store.pocketRows, CARRY_CELL_PX)"
                @dragleave="hoverGrid = null"
                @drop.prevent="onDropGrid('pocket')"
              >
                <div v-for="idx in store.pocketCols * store.pocketRows" :key="idx" class="bag-cell"></div>
                <div
                  v-if="activeDrag && hoverGrid?.container === 'pocket'"
                  class="drop-preview"
                  :class="isGridPreviewValid('pocket', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'"
                  :style="previewRectStyle(hoverGrid.x, hoverGrid.y, activeDrag.defId, CARRY_CELL_PX, activeDrag.rotated)"
                ></div>
                <div
                  v-for="item in store.pockets"
                  :key="item.uid"
                  class="grid-item"
                  :class="`rarity-${getItemDef(item.defId).rarity}`"
                  :style="gridItemStyle(item, CARRY_CELL_PX)"
                  draggable="true"
                  @mouseenter="hoveredItem = { container: 'pocket', uid: item.uid }"
                  @mouseleave="hoveredItem = null"
                  @click="openItemDetail('pocket', item)"
                  @dragstart="onDragStartGridItem($event, 'pocket', item)"
                  @dragend="clearDrag"
                >
                  <img v-if="getItemDef(item.defId).icon" :src="getItemDef(item.defId).icon" class="pixel-art g-icon" />
                  <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
                  <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="bag-section safe-box-panel">
            <div class="bag-head">
              <span class="safe-lbl">安全箱 ({{ store.safeCols }}×{{ store.safeRows }})</span>
              <button class="sb-mini-btn" @click="safeBoxModalOpen = true">
                {{ store.safeBoxLevel < 4 ? `扩容` : 'MAX' }}
              </button>
            </div>
            <div class="bag-grid-wrap">
              <div
                class="bag-grid safe-border"
                :style="{
                  width: `${store.safeCols * CARRY_CELL_PX}px`,
                  height: `${store.safeRows * CARRY_CELL_PX}px`,
                  gridTemplateColumns: `repeat(${store.safeCols}, ${CARRY_CELL_PX}px)`,
                  gridTemplateRows: `repeat(${store.safeRows}, ${CARRY_CELL_PX}px)`,
                }"
                @dragover="onDragOverGrid($event, 'safe', store.safeCols, store.safeRows, CARRY_CELL_PX)"
                @dragleave="hoverGrid = null"
                @drop.prevent="onDropGrid('safe')"
              >
                <div v-for="idx in store.safeCols * store.safeRows" :key="idx" class="bag-cell"></div>
                <div
                  v-if="activeDrag && hoverGrid?.container === 'safe'"
                  class="drop-preview"
                  :class="isGridPreviewValid('safe', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'"
                  :style="previewRectStyle(hoverGrid.x, hoverGrid.y, activeDrag.defId, CARRY_CELL_PX, activeDrag.rotated)"
                ></div>
                <div
                  v-for="item in store.safeBox"
                  :key="item.uid"
                  class="grid-item"
                  :class="`rarity-${getItemDef(item.defId).rarity}`"
                  :style="gridItemStyle(item, CARRY_CELL_PX)"
                  draggable="true"
                  @mouseenter="hoveredItem = { container: 'safe', uid: item.uid }"
                  @mouseleave="hoveredItem = null"
                  @click="openItemDetail('safe', item)"
                  @dragstart="onDragStartGridItem($event, 'safe', item)"
                  @dragend="clearDrag"
                >
                  <img v-if="getItemDef(item.defId).icon" :src="getItemDef(item.defId).icon" class="pixel-art g-icon" />
                  <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
                  <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Equipped Backpack Grid -->
        <div v-if="equippedBag" class="bag-section">
          <div class="bag-head">
            <span>{{ equippedBag.shortName }} ({{ store.bagCols }}×{{ store.bagRows }})</span>
            <span class="bag-val">携行 🪙 {{ store.backpackValue.toLocaleString() }}</span>
          </div>
          <div class="bag-grid-wrap">
            <div
              class="bag-grid"
              :style="{
                width: `${store.bagCols * CARRY_CELL_PX}px`,
                height: `${store.bagRows * CARRY_CELL_PX}px`,
                gridTemplateColumns: `repeat(${store.bagCols}, ${CARRY_CELL_PX}px)`,
                gridTemplateRows: `repeat(${store.bagRows}, ${CARRY_CELL_PX}px)`,
              }"
              @dragover="onDragOverGrid($event, 'bag', store.bagCols, store.bagRows, CARRY_CELL_PX)"
              @dragleave="hoverGrid = null"
              @drop.prevent="onDropGrid('bag')"
            >
              <div v-for="idx in store.bagCols * store.bagRows" :key="idx" class="bag-cell"></div>
              <div
                v-if="activeDrag && hoverGrid?.container === 'bag'"
                class="drop-preview"
                :class="isGridPreviewValid('bag', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'"
                :style="previewRectStyle(hoverGrid.x, hoverGrid.y, activeDrag.defId, CARRY_CELL_PX, activeDrag.rotated)"
              ></div>
              <div
                v-for="item in store.raidBackpack"
                :key="item.uid"
                class="grid-item"
                :class="`rarity-${getItemDef(item.defId).rarity}`"
                :style="gridItemStyle(item, CARRY_CELL_PX)"
                draggable="true"
                @mouseenter="hoveredItem = { container: 'bag', uid: item.uid }"
                @mouseleave="hoveredItem = null"
                @click="openItemDetail('bag', item)"
                @dragstart="onDragStartGridItem($event, 'bag', item)"
                @dragend="clearDrag"
              >
                <img v-if="getItemDef(item.defId).icon" :src="getItemDef(item.defId).icon" class="pixel-art g-icon" />
                <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
                <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
              </div>
            </div>
          </div>
        </div>

        <button class="deploy-btn" @click="modeSelectOpen = true">
          DEPLOY // 选择模式出发
        </button>
      </section>

      <!-- Right: 15x50 Grid Stash -->
      <section class="panel stash-panel">
        <div class="panel-header">
          <h2>特勤格子仓库 ({{ store.stashCols }}×{{ store.stashRows }})</h2>
          <div class="stash-head-right">
            <span class="sub">悬停或拖拽按 [R] 旋转 · 拖至人物穿戴</span>
            <button class="sort-btn" title="自动合并堆叠并按类别、品质与占格整理仓库" @click="store.sortStash()">
              ⇅ 一键整理
            </button>
          </div>
        </div>

        <div class="stash-grid-scroll">
          <div
            class="stash-grid"
            :style="{
              width: `${store.stashCols * STASH_CELL_PX}px`,
              height: `${store.stashRows * STASH_CELL_PX}px`,
            }"
            @dragover="onDragOverGrid($event, 'stash', store.stashCols, store.stashRows, STASH_CELL_PX)"
            @dragleave="hoverGrid = null"
            @drop.prevent="onDropGrid('stash')"
          >
            <div v-for="idx in store.stashCols * store.stashRows" :key="idx" class="grid-cell"></div>

            <div
              v-if="activeDrag && hoverGrid?.container === 'stash'"
              class="drop-preview"
              :class="isGridPreviewValid('stash', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'"
              :style="previewRectStyle(hoverGrid.x, hoverGrid.y, activeDrag.defId, STASH_CELL_PX, activeDrag.rotated)"
            ></div>

            <div
              v-for="item in store.stash"
              :key="item.uid"
              class="grid-item"
              :class="`rarity-${getItemDef(item.defId).rarity}`"
              :style="gridItemStyle(item, STASH_CELL_PX)"
              draggable="true"
              :title="`${getItemDef(item.defId).name} (🪙${getItemDef(item.defId).baseValue.toLocaleString()}) - 按 R 旋转`"
              @mouseenter="hoveredItem = { container: 'stash', uid: item.uid }"
              @mouseleave="hoveredItem = null"
              @click="openItemDetail('stash', item)"
              @dragstart="onDragStartGridItem($event, 'stash', item)"
              @dragend="clearDrag"
              @dblclick="handleStashDblClick(item)"
            >
              <img
                v-if="getItemDef(item.defId).icon"
                :src="getItemDef(item.defId).icon"
                class="pixel-art g-icon"
                :class="{ 'img-rot': item.rotated }"
              />
              <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
              <span class="g-label">{{ getItemDef(item.defId).shortName }}</span>
              <span v-if="getUpgradePoints(item.weaponUpgrade) > 0" class="g-mod-lv">
                ★+{{ getUpgradePoints(item.weaponUpgrade) }}
              </span>
              <span
                v-if="item.weaponAffixes?.length"
                class="g-affix-badge"
                :style="{
                  color: AFFIX_TIER_META[getHighestAffixTier(item.weaponAffixes) ?? 'white'].color,
                }"
              >
                ◆{{ item.weaponAffixes.length }}
              </span>
              <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
              <button
                v-if="isWeaponUpgradable(item.defId)"
                class="g-mod"
                title="武器改装升级"
                @click.stop="upgradeTarget = { location: 'stash', uid: item.uid }"
              >
                🔧
              </button>
              <button
                class="g-sell"
                title="出售"
                @click.stop="store.sellStashItem(item.uid)"
              >
                $
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>

    <TraderModal v-if="shopOpen" @close="shopOpen = false" />
    <QuestShowcaseModal v-if="questOpen" @close="questOpen = false" />
    <ModeSelectModal
      :open="modeSelectOpen"
      @close="modeSelectOpen = false"
      @select="onSelectMode"
    />
    <WeaponUpgradeModal
      v-if="upgradeTarget"
      :location="upgradeTarget.location"
      :uid="upgradeTarget.uid"
      @close="upgradeTarget = null"
    />
    <component :is="ConfigSettingsModal" v-if="SHOW_DEV_TOOLS && ConfigSettingsModal && configOpen" @close="configOpen = false" />
    <SafeBoxUpgradeModal v-if="safeBoxModalOpen" @close="safeBoxModalOpen = false" />
  </div>
</template>

<style scoped>
.hideout-shell {
  min-height: 100vh;
  background: radial-gradient(circle at top, #17130f 0%, #090b0f 75%);
  color: #e8eef5;
  display: flex;
  flex-direction: column;
  padding: 12px 18px;
  gap: 10px;
}
.topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid rgba(255, 122, 0, 0.35);
  padding-bottom: 10px;
}
.brand { display: flex; align-items: center; gap: 12px; }
.brand h1 { font-size: 18px; letter-spacing: 0.08em; margin: 0; }
.tag {
  background: rgba(255, 122, 0, 0.16);
  color: #ff9529;
  border: 1px solid rgba(255, 122, 0, 0.55);
  font-family: monospace;
  font-weight: 800;
  font-size: 11px;
  padding: 3px 8px;
}
.topbar-right { display: flex; align-items: center; gap: 10px; }
.quest-open-btn {
  position: relative;
  background: rgba(16, 20, 27, 0.9);
  color: #dce6f2;
  border: 1px solid rgba(175, 192, 212, 0.25);
  padding: 8px 12px;
  font-weight: 700;
  font-size: 12px;
  cursor: pointer;
}
.quest-open-btn:hover {
  border-color: #ff7a00;
  color: #ff9529;
}
.q-dot {
  margin-left: 4px;
  background: #39e5b6;
  color: #08150d;
  padding: 0 5px;
  font-size: 10px;
}
.shop-open-btn {
  background: linear-gradient(135deg, #ff7a00 0%, #d95d00 100%);
  color: #0b0d10;
  border: 1px solid rgba(255, 149, 41, 0.65);
  clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 0 100%);
  padding: 9px 14px;
  font-weight: 900;
  font-size: 13px;
  cursor: pointer;
}
.currency-box {
  display: flex;
  align-items: baseline;
  gap: 10px;
  background: rgba(12, 15, 20, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.22);
  border-left: 2px solid #ff7a00;
  padding: 7px 12px;
}
.currency-box .value { color: #ff9529; font-weight: 800; font-size: 16px; font-variant-numeric: tabular-nums; }
.currency-box .muted { color: #8c9bae; font-size: 12px; font-variant-numeric: tabular-nums; }
.hideout-two-col { display: grid; grid-template-columns: 375px 1fr; gap: 14px; flex: 1; }
.panel {
  background: rgba(11, 14, 19, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.2);
  border-top: 2px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 0 100%);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.panel h2 { margin: 0; font-size: 14px; color: #e8eef5; letter-spacing: 0.04em; }
.panel-header { display: flex; justify-content: space-between; align-items: baseline; }
.panel-header .sub { font-size: 11px; color: #8c9bae; }
.armor-badge {
  font-size: 11px;
  font-weight: 700;
  color: #4cc9f0;
  background: rgba(76, 201, 240, 0.12);
  border: 1px solid rgba(76, 201, 240, 0.42);
  padding: 2px 8px;
}
.operator-stage {
  position: relative;
  height: 116px;
  background: radial-gradient(circle, #1f1b17 0%, #0d1014 82%);
  border: 1px solid rgba(255, 122, 0, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
}
.operator-stage.drop-ok { border-color: #39e5b6; background: radial-gradient(circle, #142c24 0%, #0c1412 82%); }
.operator-stage.drop-bad { border-color: #ff3b30; }
.stage-hint {
  position: absolute;
  bottom: 4px;
  font-size: 11px;
  font-weight: 700;
  color: #5ef29d;
  background: rgba(8, 16, 12, 0.85);
  padding: 2px 8px;
  border-radius: 4px;
}
.paper-doll {
  position: relative;
  width: 96px;
  height: 96px;
  transform: scale(1.15);
  animation: dollBreath 1.8s ease-in-out infinite;
  pointer-events: none;
}
@keyframes dollBreath {
  0%, 100% { transform: scale(1.15) translateY(0); }
  50% { transform: scale(1.15, 1.18) translateY(-1px); }
}
.doll-bag { position: absolute; left: 12px; top: 28px; width: 42px; height: 42px; }
.doll-base {
  position: absolute;
  inset: 0;
  background-image: url('/assets/sprites/operator_base_sheet.png');
  background-position: 0 0;
  background-size: 384px 96px;
}
.doll-layer { position: absolute; inset: 0; width: 96px; height: 96px; }
.doll-head { transform: scale(0.68, 0.72); transform-origin: 50% 14%; }
.doll-weapon { position: absolute; left: 28px; top: 28px; width: 48px; height: 48px; transform: rotate(8deg); }
.doll-weapon.is-knife { left: 48px; top: 40px; width: 24px; height: 24px; transform: rotate(-18deg); }
.equip-slots { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
.slot-card {
  display: flex;
  align-items: center;
  gap: 6px;
  background: rgba(14, 18, 24, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.2);
  padding: 4px 6px;
  cursor: grab;
}
.slot-card.drop-ok { border-color: #39e5b6; background: rgba(57, 229, 182, 0.14); }
.slot-card.drop-bad { border-color: #ff3b30; background: rgba(255, 59, 48, 0.14); }
.slot-icon-box {
  width: 28px;
  height: 28px;
  background: #0a0d11;
  border: 1px solid rgba(175, 192, 212, 0.16);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.slot-img { width: 24px; height: 24px; }
.slot-empty { font-size: 9px; color: #5c6674; }
.slot-info { flex: 1; min-width: 0; }
.slot-title { font-size: 9px; color: #7e8a98; }
.slot-name { font-size: 11px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.unequip-btn { background: #2d3642; color: #dce2e8; border: none; border-radius: 3px; padding: 2px 5px; font-size: 10px; cursor: pointer; }
.carry-split { display: flex; gap: 8px; align-items: flex-start; }
.flex-1 { flex: 1; }
.bag-section {
  background: rgba(12, 15, 20, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.18);
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.safe-box-panel { border-color: rgba(255, 149, 41, 0.55); }
.safe-lbl { color: #ff9529; }
.safe-border { border-color: rgba(255, 149, 41, 0.72) !important; }
.bag-head { display: flex; justify-content: space-between; font-size: 11px; font-weight: 700; color: #b7c2d0; }
.bag-val { color: #ff9529; font-variant-numeric: tabular-nums; }
.bag-grid-wrap { display: flex; justify-content: center; }
.bag-grid { position: relative; display: grid; background: #0c0f13; border: 1px solid #2a333e; }
.bag-cell { width: 40px; height: 40px; border-right: 1px solid #1c222a; border-bottom: 1px solid #1c222a; }
.deploy-btn {
  margin-top: auto;
  padding: 11px;
  font-size: 14px;
  font-weight: 900;
  letter-spacing: 0.08em;
  background: linear-gradient(135deg, #ff7a00 0%, #d95d00 100%);
  color: #0b0d10;
  border: 1px solid rgba(255, 149, 41, 0.7);
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%);
  box-shadow: 0 8px 24px rgba(255, 122, 0, 0.25);
  cursor: pointer;
}
.deploy-btn:hover {
  filter: brightness(1.08);
}
.stash-panel { min-height: 0; max-height: calc(100vh - 92px); }
.stash-grid-scroll {
  overflow: auto;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 10px;
  background: #0a0d11;
  border: 1px solid rgba(175, 192, 212, 0.18);
  flex: 1;
  min-height: 0;
}
.stash-grid {
  position: relative;
  display: grid;
  grid-template-columns: repeat(15, 48px);
  grid-template-rows: repeat(50, 48px);
  background: #11151a;
  border: 1px solid #28313c;
  flex-shrink: 0;
}
.grid-cell { width: 48px; height: 48px; border-right: 1px solid #1e242c; border-bottom: 1px solid #1e242c; }
.drop-preview { position: absolute; pointer-events: none; z-index: 4; border: 2px dashed; }
.drop-preview.valid { background: rgba(46, 204, 113, 0.22); border-color: #2ecc71; }
.drop-preview.invalid { background: rgba(231, 76, 60, 0.22); border-color: #e74c3c; }
.grid-item {
  position: absolute;
  z-index: 5;
  background: rgba(26, 33, 41, 0.94);
  border: 1px solid #3b4756;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  overflow: hidden;
  padding: 2px;
}
.grid-item:hover { border-color: #6ab0f3; z-index: 8; }
.grid-item.rarity-common { border-color: #d8dee6cc; background: rgba(34, 39, 46, 0.94); }
.grid-item.rarity-uncommon { border-color: #2ecc71cc; background: rgba(21, 37, 29, 0.94); }
.grid-item.rarity-rare { border-color: #3498dbcc; background: rgba(20, 32, 46, 0.94); }
.grid-item.rarity-epic { border-color: #b469ffcc; background: rgba(34, 22, 46, 0.94); }
.grid-item.rarity-legendary { border-color: #f3c64fdd; background: rgba(46, 36, 16, 0.94); }
.grid-item.rarity-mythic { border-color: #ff4d4fee; background: rgba(52, 18, 22, 0.94); }
.g-icon { max-width: 86%; max-height: 78%; object-fit: contain; pointer-events: none; }
.img-rot { transform: rotate(90deg); }
.g-cat { font-size: 10px; font-weight: 700; color: #aeb8c4; }
.g-label { position: absolute; left: 3px; top: 2px; font-size: 9px; color: #c8d2de; text-shadow: 0 1px 2px #000; pointer-events: none; }
.g-qty { position: absolute; right: 3px; bottom: 2px; font-size: 10px; font-weight: 700; color: #f3c64f; pointer-events: none; }
.g-sell {
  position: absolute;
  right: 2px;
  top: 2px;
  width: 15px;
  height: 15px;
  border: none;
  border-radius: 2px;
  background: rgba(58, 67, 78, 0.85);
  color: #f3c64f;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
  opacity: 0;
  padding: 0;
}
.g-mod {
  position: absolute;
  right: 20px;
  top: 2px;
  width: 17px;
  height: 15px;
  border: none;
  border-radius: 2px;
  background: rgba(46, 139, 87, 0.9);
  color: #fff;
  font-size: 9px;
  cursor: pointer;
  opacity: 0;
  padding: 0;
  line-height: 15px;
}
.g-mod-lv {
  position: absolute;
  left: 3px;
  bottom: 2px;
  font-size: 9px;
  font-weight: 700;
  color: #5ef29d;
  text-shadow: 0 1px 2px #000;
  pointer-events: none;
}
.slot-mod-tag {
  margin-left: 4px;
  font-size: 10px;
  font-weight: 700;
  color: #5ef29d;
}
.mod-btn {
  padding: 3px 7px;
  font-size: 11px;
  border: 1px solid rgba(94, 242, 157, 0.45);
  border-radius: 4px;
  background: rgba(46, 139, 87, 0.25);
  color: #5ef29d;
  cursor: pointer;
  margin-right: 4px;
}
.slot-card.is-clickable {
  cursor: pointer;
}
.slot-card.is-clickable:hover {
  border-color: #6ab0f3;
}
.grid-item:hover .g-sell,
.grid-item:hover .g-mod { opacity: 1; }
.slot-affix-tag {
  margin-left: 4px;
  font-size: 10px;
  font-weight: 800;
}
.g-affix-badge {
  position: absolute;
  left: 3px;
  top: 14px;
  font-size: 9px;
  font-weight: 800;
  text-shadow: 0 1px 2px #000;
  pointer-events: none;
}
.safe-box-panel {
  flex-shrink: 0;
  min-width: 112px;
}
.safe-box-panel .bag-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  white-space: nowrap;
}
.safe-lbl {
  white-space: nowrap;
}
.sb-mini-btn {
  padding: 2px 7px;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
  flex-shrink: 0;
  border-radius: 3px;
  border: 1px solid rgba(243, 198, 79, 0.55);
  background: rgba(243, 198, 79, 0.14);
  color: #f3c64f;
  cursor: pointer;
}
.sb-mini-btn:hover {
  background: rgba(243, 198, 79, 0.28);
}
.stash-head-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.sort-btn {
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 700;
  border-radius: 4px;
  border: 1px solid rgba(94, 242, 157, 0.5);
  background: rgba(46, 204, 113, 0.14);
  color: #6df5b2;
  cursor: pointer;
  white-space: nowrap;
}
.sort-btn:hover {
  background: rgba(46, 204, 113, 0.28);
}
</style>
