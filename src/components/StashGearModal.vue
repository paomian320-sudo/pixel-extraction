<script setup lang="ts">
import { vInventoryTouchDrag } from "./inventoryTouchDrag";
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { soundEngine } from '@/audio/soundEngine';
import ItemDetailCard from '@/components/ItemDetailCard.vue';
import OperatorLoadoutPanel from '@/components/OperatorLoadoutPanel.vue';
import WeaponUpgradeModal from '@/components/WeaponUpgradeModal.vue';
import { RARITY_CONFIG, RAID_COMBAT_CONFIG } from '@/config/gameConfig';
import { getEffSize, type GridContainerKind, useGameStore } from '@/core/gameStore';
import { getItemDef } from '@/data/items';
import type { EquipSlot, InventoryItem } from '@/data/types';

const props = defineProps<{
  gearOnly?: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const store = useGameStore();

const vpSize = ref({
  w: typeof window !== 'undefined' ? window.innerWidth : 1280,
  h: typeof window !== 'undefined' ? window.innerHeight : 720,
});
function syncVpSize(): void {
  vpSize.value = { w: window.innerWidth, h: window.innerHeight };
}

const GEAR_OVERLAY_SRC: Record<string, string> = {
  gear_bag_tactical: '/assets/gear/bag_tactical.png',
  gear_bag_heavy: '/assets/gear/bag_heavy.png',
  gear_helmet_lv1: '/assets/gear/helmet_lv1.png',
  gear_helmet_lv2: '/assets/gear/helmet_lv2.png',
  gear_helmet_tactical: '/assets/gear/helmet_tactical.png',
  gear_helmet_lv4: '/assets/gear/helmet_lv4.png',
  gear_helmet_nvg: '/assets/gear/helmet_nvg.png',
  gear_helmet_lv6: '/assets/gear/helmet_lv6.png',
  gear_armor_lv1: '/assets/gear/armor_lv1.png',
  gear_armor_lv2: '/assets/gear/armor_lv2.png',
  gear_armor_kevlar: '/assets/gear/armor_kevlar.png',
  gear_armor_lv4: '/assets/gear/armor_lv4.png',
  gear_armor_heavy: '/assets/gear/armor_heavy.png',
  gear_armor_lv6: '/assets/gear/armor_lv6.png',
};

const notice = ref('');
let noticeTimer: number | null = null;
function showNotice(msg: string): void {
  notice.value = msg;
  if (noticeTimer !== null) window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    notice.value = '';
  }, 1800);
}

const equippedHead = computed(() => (store.loadout.head ? getItemDef(store.loadout.head) : null));
const equippedBody = computed(() => (store.loadout.body ? getItemDef(store.loadout.body) : null));
const equippedBag = computed(() => (store.loadout.backpack ? getItemDef(store.loadout.backpack) : null));
const equippedWeapon = computed(() => (store.loadout.weapon ? getItemDef(store.loadout.weapon) : null));

const totalArmor = computed(() => {
  const h = store.loadout.headArmor?.currentDurability ?? 0;
  const b = store.loadout.bodyArmor?.currentDurability ?? 0;
  return Math.round(h + b);
});
const maxArmor = computed(() => {
  const h = store.loadout.headArmor?.maxDurability ?? 0;
  const b = store.loadout.bodyArmor?.maxDurability ?? 0;
  return Math.round(h + b);
});
const maxHp = computed(() => RAID_COMBAT_CONFIG.playerMaxHp);
const armorSegCount = computed(() => Math.max(1, Math.ceil(maxArmor.value / 25)));
const hpSegCount = computed(() => Math.max(1, Math.ceil(maxHp.value / 25)));
function segFillPct(cur: number, idx: number, segSize = 25): number {
  return Math.max(0, Math.min(100, ((cur - (idx - 1) * segSize) / segSize) * 100));
}

const stashValue = computed(() =>
  store.stash.reduce((sum, item) => sum + getItemDef(item.defId).baseValue * item.quantity, 0)
);

const dollWeaponStyle = computed(() => {
  const key = equippedWeapon.value?.weaponStats?.ballisticsKey;
  if (!key) return { width: '56px', top: '44px', left: '28px' };
  if (key === 'sniper' || key === 'dmr') return { width: '80px', top: '40px', left: '16px' };
  if (key === 'rifle' || key === 'm4a1' || key === 'rpk' || key === 'shotgun' || key === 'spas12') {
    return { width: '70px', top: '41px', left: '21px' };
  }
  return { width: '50px', top: '44px', left: '34px' };
});

const carryCellPx = computed(() => {
  const totalCols = Math.max(7, store.pocketCols + store.safeCols);
  // 预留模块内边距(20) + 双卡间距(6) + 两卡内边距(24) + 边框与余量(14)
  const byWidth = Math.floor((318 - 64) / totalCols);
  return Math.max(22, Math.min(34, byWidth));
});

const stashCellPx = computed(() => {
  const modalW = Math.min(920, vpSize.value.w * 0.96);
  const stashAreaW = Math.max(260, modalW - 316 - 68);
  const byW = Math.floor(stashAreaW / Math.max(1, store.stashCols));
  const availH = Math.max(220, Math.min(520, vpSize.value.h - 150));
  const byH = Math.floor(availH / Math.max(1, store.stashRows));
  return Math.max(24, Math.min(48, byW, byH));
});

function gridItemStyle(item: InventoryItem, cellPx: number): Record<string, string> {
  const { w, h } = getEffSize(item.defId, Boolean(item.rotated));
  return {
    left: `${(item.gridX ?? 0) * cellPx}px`,
    top: `${(item.gridY ?? 0) * cellPx}px`,
    width: `${w * cellPx - 2}px`,
    height: `${h * cellPx - 2}px`,
  };
}

// ---------- Drag & Drop ----------
type DragPayload =
  | {
      kind: 'grid';
      source: GridContainerKind;
      uid: string;
      defId: string;
      rotated: boolean;
    }
  | {
      kind: 'slot';
      slot: EquipSlot;
      defId: string;
    };

const activeDrag = ref<DragPayload | null>(null);
const hoverGrid = ref<{ target: GridContainerKind; x: number; y: number } | null>(null);
const hoverSlot = ref<EquipSlot | null>(null);

function startGridDrag(e: DragEvent, source: GridContainerKind, item: InventoryItem): void {
  activeDrag.value = {
    kind: 'grid',
    source,
    uid: item.uid,
    defId: item.defId,
    rotated: Boolean(item.rotated),
  };
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', `${source}:${item.uid}`);
  }
}

function startSlotDrag(e: DragEvent, slot: EquipSlot, defId: string): void {
  activeDrag.value = { kind: 'slot', slot, defId };
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', `slot:${slot}`);
  }
}

function endDrag(): void {
  activeDrag.value = null;
  hoverGrid.value = null;
  hoverSlot.value = null;
}

function onGridDragOver(e: DragEvent, target: GridContainerKind, cellPx: number): void {
  if (!activeDrag.value) return;
  e.preventDefault();
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const gx = Math.max(0, Math.floor((e.clientX - rect.left) / cellPx));
  const gy = Math.max(0, Math.floor((e.clientY - rect.top) / cellPx));
  hoverGrid.value = { target, x: gx, y: gy };
}

function onGridDrop(e: DragEvent, target: GridContainerKind, cellPx: number): void {
  e.preventDefault();
  const drag = activeDrag.value;
  if (!drag) return;
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const gx = Math.max(0, Math.floor((e.clientX - rect.left) / cellPx));
  const gy = Math.max(0, Math.floor((e.clientY - rect.top) / cellPx));

  let ok = false;
  if (drag.kind === 'grid') {
    ok = store.moveOrTransferGridItem(drag.source, target, drag.uid, gx, gy, drag.rotated);
  } else {
    ok = store.unequipSlot(drag.slot, target, gx, gy);
  }
  if (ok) {
    soundEngine.playRevealTick();
  } else {
    showNotice('此处空间不足或无法放置');
  }
  endDrag();
}

function onSlotDragOver(e: DragEvent, slot: EquipSlot): void {
  const drag = activeDrag.value;
  if (!drag || drag.kind !== 'grid') return;
  const def = getItemDef(drag.defId);
  if (def.equipSlot !== slot) return;
  e.preventDefault();
  hoverSlot.value = slot;
}

function onSlotDrop(e: DragEvent, slot: EquipSlot): void {
  e.preventDefault();
  const drag = activeDrag.value;
  if (!drag || drag.kind !== 'grid') {
    endDrag();
    return;
  }
  const ok = store.equipItemFromContainer(drag.source, drag.uid, slot);
  if (ok) {
    soundEngine.playRevealTick();
    showNotice('已装备');
  } else {
    showNotice('无法装备到该槽位');
  }
  endDrag();
}

function onGroundDragOver(e: DragEvent): void {
  if (!activeDrag.value) return;
  if ((e.target as HTMLElement | null)?.closest('.sg-modal')) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
}

function onGroundDrop(e: DragEvent): void {
  const drag = activeDrag.value;
  if (!drag) return;
  if ((e.target as HTMLElement | null)?.closest('.sg-modal')) return;
  e.preventDefault();
  if (drag.kind === 'slot') {
    if (store.dropEquippedSlot(drag.slot, true)) {
      soundEngine.playRevealTick();
      showNotice(`已丢弃 ${getItemDef(drag.defId).shortName}`);
    }
  } else if (drag.source === 'pocket' || drag.source === 'bag' || drag.source === 'safe') {
    store.dropBackpackItem(drag.uid, true);
    soundEngine.playRevealTick();
    showNotice(`已丢弃 ${getItemDef(drag.defId).shortName}`);
  } else {
    showNotice('请先放入随身口袋或背包后再丢到地面');
  }
  endDrag();
}

function handleUnequip(slot: EquipSlot): void {
  const target: GridContainerKind = props.gearOnly ? 'bag' : 'stash';
  let ok = store.unequipSlot(slot, target);
  if (!ok && target === 'bag') ok = store.unequipSlot(slot, 'pocket');
  if (!ok && target === 'bag') ok = store.unequipSlot(slot, 'stash');
  if (ok) {
    soundEngine.playRevealTick();
    showNotice('已卸下装备');
  } else {
    showNotice('空间已满，无法卸下');
  }
}

function handleItemDblClick(source: GridContainerKind, item: InventoryItem): void {
  const def = getItemDef(item.defId);
  if (def.equipSlot) {
    if (store.equipItemFromContainer(source, item.uid)) {
      soundEngine.playRevealTick();
      showNotice(`已装备 ${def.shortName}`);
      return;
    }
  }
  if (source === 'stash') {
    if (store.quickTransferItem('stash', 'bag', item.uid) || store.quickTransferItem('stash', 'pocket', item.uid)) {
      soundEngine.playRevealTick();
      showNotice(`已携带 ${def.shortName}`);
      return;
    }
    showNotice('背包与口袋已满');
  } else if (!props.gearOnly) {
    if (store.quickTransferItem(source, 'stash', item.uid)) {
      soundEngine.playRevealTick();
      showNotice(`已存入仓库`);
      return;
    }
    showNotice('仓库已满');
  }
}

function handleItemRightClick(e: MouseEvent, source: GridContainerKind, item: InventoryItem): void {
  const def = getItemDef(item.defId);
  hoveredItem.value = null;
  hoveredSlotDef.value = null;
  contextMenu.value = {
    location: source,
    uid: item.uid,
    defId: item.defId,
    quantity: item.quantity,
    canEquip: Boolean(def.equipSlot),
    canRotate: def.gridW !== def.gridH,
    x: Math.min(window.innerWidth - 156, e.clientX),
    y: Math.min(window.innerHeight - 210, e.clientY),
  };
}

function handleSlotRightClick(e: MouseEvent, slot: EquipSlot, defId: string): void {
  hoveredItem.value = null;
  hoveredSlotDef.value = null;
  contextMenu.value = {
    location: 'equipped',
    uid: slot,
    defId,
    quantity: 1,
    canEquip: false,
    canRotate: false,
    x: Math.min(window.innerWidth - 156, e.clientX),
    y: Math.min(window.innerHeight - 170, e.clientY),
  };
}

function openDetail(location: GridContainerKind | 'equipped', uid: string): void {
  contextMenu.value = null;
  detailTarget.value = { location, uid };
}

function openUpgrade(location: GridContainerKind | 'equipped', uid: string): void {
  contextMenu.value = null;
  detailTarget.value = null;
  upgradeTarget.value = { location, uid };
}

function ctxEquip(): void {
  const cm = contextMenu.value;
  if (!cm || cm.location === 'equipped') return;
  contextMenu.value = null;
  if (store.equipItemFromContainer(cm.location, cm.uid)) {
    soundEngine.playRevealTick();
    showNotice('已装备');
  } else {
    showNotice('无法装备');
  }
}

function ctxRotate(): void {
  const cm = contextMenu.value;
  if (!cm || cm.location === 'equipped') return;
  contextMenu.value = null;
  if (store.rotateItemInGrid(cm.location, cm.uid)) {
    soundEngine.playRevealTick();
  } else {
    showNotice('空间不足，无法旋转');
  }
}

function ctxTransfer(): void {
  const cm = contextMenu.value;
  if (!cm || cm.location === 'equipped') return;
  contextMenu.value = null;
  if (cm.location === 'stash') {
    if (store.quickTransferItem('stash', 'bag', cm.uid) || store.quickTransferItem('stash', 'pocket', cm.uid)) {
      soundEngine.playRevealTick();
      showNotice('已取出携带');
    } else {
      showNotice('背包与口袋已满');
    }
  } else {
    if (store.quickTransferItem(cm.location, 'stash', cm.uid)) {
      soundEngine.playRevealTick();
      showNotice('已存入仓库');
    } else {
      showNotice('仓库已满');
    }
  }
}

function ctxSell(): void {
  const cm = contextMenu.value;
  if (!cm || cm.location !== 'stash') return;
  contextMenu.value = null;
  const def = getItemDef(cm.defId);
  store.sellStashItem(cm.uid);
  soundEngine.playRevealTick();
  showNotice(`已出售 ${def.shortName} (+${(def.baseValue * cm.quantity).toLocaleString()} G)`);
}

function ctxUnequip(): void {
  const cm = contextMenu.value;
  if (!cm || cm.location !== 'equipped') return;
  contextMenu.value = null;
  handleUnequip(cm.uid as EquipSlot);
}

function handleSortStash(): void {
  if (store.sortStash()) {
    soundEngine.playRevealTick();
    showNotice('仓库已自动整理');
  }
}

// ---------- Hover Tooltip & Detail / Context Menu ----------
const hoveredItem = ref<InventoryItem | null>(null);
const hoveredSlotDef = ref<{ slot: EquipSlot; defId: string } | null>(null);
const tooltipPos = ref({ x: 0, y: 0 });
const detailTarget = ref<{ location: GridContainerKind | 'equipped'; uid: string } | null>(null);
const upgradeTarget = ref<{ location: GridContainerKind | 'equipped'; uid: string } | null>(null);
const contextMenu = ref<{
  location: GridContainerKind | 'equipped';
  uid: string;
  defId: string;
  quantity: number;
  canEquip: boolean;
  canRotate: boolean;
  x: number;
  y: number;
} | null>(null);

function onItemMouseEnter(e: MouseEvent, item: InventoryItem): void {
  hoveredSlotDef.value = null;
  hoveredItem.value = item;
  tooltipPos.value = { x: e.clientX + 14, y: e.clientY + 14 };
}
function onSlotMouseEnter(e: MouseEvent, slot: EquipSlot, defId: string): void {
  hoveredItem.value = null;
  hoveredSlotDef.value = { slot, defId };
  tooltipPos.value = { x: e.clientX + 14, y: e.clientY + 14 };
}
function onItemMouseMove(e: MouseEvent): void {
  if (!hoveredItem.value && !hoveredSlotDef.value) return;
  tooltipPos.value = {
    x: Math.min(window.innerWidth - 220, e.clientX + 14),
    y: Math.min(window.innerHeight - 150, e.clientY + 14),
  };
}
function onItemMouseLeave(): void {
  hoveredItem.value = null;
  hoveredSlotDef.value = null;
}
const hoveredDef = computed(() => {
  if (hoveredItem.value) return getItemDef(hoveredItem.value.defId);
  if (hoveredSlotDef.value) return getItemDef(hoveredSlotDef.value.defId);
  return null;
});
const hoveredQty = computed(() => hoveredItem.value?.quantity ?? 1);
const hoveredArmorText = computed(() => {
  if (!hoveredSlotDef.value) return '';
  if (hoveredSlotDef.value.slot === 'head' && store.loadout.headArmor) {
    return `耐久 ${Math.round(store.loadout.headArmor.currentDurability)}/${Math.round(store.loadout.headArmor.maxDurability)}`;
  }
  if (hoveredSlotDef.value.slot === 'body' && store.loadout.bodyArmor) {
    return `耐久 ${Math.round(store.loadout.bodyArmor.currentDurability)}/${Math.round(store.loadout.bodyArmor.maxDurability)}`;
  }
  return '';
});
const ctxDef = computed(() => (contextMenu.value ? getItemDef(contextMenu.value.defId) : null));
const ctxCanUpgrade = computed(() => {
  const def = ctxDef.value;
  if (!def) return false;
  return Boolean(
    (def.category === 'weapon' && def.id !== 'weapon_knife' && def.weaponStats?.ballisticsKey) ||
      def.equipSlot === 'head' ||
      def.equipSlot === 'body'
  );
});

function onKeyDown(e: KeyboardEvent): void {
  if ((e.key === 'r' || e.key === 'R') && activeDrag.value?.kind === 'grid') {
    activeDrag.value.rotated = !activeDrag.value.rotated;
  }
}

onMounted(() => {
  window.addEventListener('resize', syncVpSize);
  window.addEventListener('keydown', onKeyDown);
});
onUnmounted(() => {
  window.removeEventListener('resize', syncVpSize);
  window.removeEventListener('keydown', onKeyDown);
  if (noticeTimer !== null) window.clearTimeout(noticeTimer);
});
</script>

<template>
  <div
    v-inventory-touch-drag
    class="sg-backdrop"
    :class="{ 'is-gear-only': props.gearOnly, 'is-dragging': Boolean(activeDrag) }"
    @click="contextMenu = null"
    @click.self="emit('close')"
    @dragover="onGroundDragOver"
    @drop="onGroundDrop"
  >
    <div class="sg-modal" :class="{ 'is-gear-only': props.gearOnly }">
      <header class="sg-head">
        <div class="head-left">
          <h2>{{ props.gearOnly ? '角色整备' : '角色整备 · 基地仓库' }}</h2>
          <span v-if="notice" class="sg-notice">{{ notice }}</span>
        </div>
        <div class="head-right">
          <span class="balance">{{ store.roubles.toLocaleString() }} G</span>
          <button type="button" class="close-btn" @click="emit('close')">✕ 关闭</button>
        </div>
      </header>

      <!-- 两个独立模块并排显示（无标签切换） -->
      <div class="sg-two-col" :class="{ 'is-gear-only': props.gearOnly }">
        <!-- 模块 1：复用公共角色整备面板 -->
        <OperatorLoadoutPanel
          :hp="maxHp"
          :max-hp="maxHp"
          :armor="totalArmor"
          :max-armor="maxArmor"
          :carry-cell-px="carryCellPx"
          :hover-slot="hoverSlot"
          :hover-grid-target="hoverGrid?.target ?? null"
          @slot-click="(slot) => openDetail('equipped', slot)"
          @slot-dblclick="(slot) => handleUnequip(slot)"
          @slot-contextmenu="(e, slot, defId) => handleSlotRightClick(e, slot, defId)"
          @slot-mouseenter="(e, slot, defId) => onSlotMouseEnter(e, slot, defId)"
          @slot-mousemove="onItemMouseMove"
          @slot-mouseleave="onItemMouseLeave"
          @slot-dragstart="(e, slot, defId) => startSlotDrag(e, slot, defId)"
          @slot-dragend="endDrag"
          @slot-dragover="(e, slot) => onSlotDragOver(e, slot)"
          @slot-dragleave="hoverSlot = null"
          @slot-drop="(e, slot) => onSlotDrop(e, slot)"
          @grid-dragover="(e, target, cellPx) => onGridDragOver(e, target, cellPx)"
          @grid-dragleave="hoverGrid = null"
          @grid-drop="(e, target, cellPx) => onGridDrop(e, target, cellPx)"
          @item-click="(source, item) => openDetail(source, item.uid)"
          @item-dblclick="(source, item) => handleItemDblClick(source, item)"
          @item-contextmenu="(e, source, item) => handleItemRightClick(e, source, item)"
          @item-dragstart="(e, source, item) => startGridDrag(e, source, item)"
          @item-dragend="endDrag"
          @item-mouseenter="(e, item) => onItemMouseEnter(e, item)"
          @item-mousemove="onItemMouseMove"
          @item-mouseleave="onItemMouseLeave"
        />

        <!-- 模块 2：基地仓库 -->
        <section v-if="!props.gearOnly" class="module-panel stash-module">
          <div class="module-head">
            <div class="stash-head-left">
              <span class="module-title">基地仓库</span>
              <span class="stash-meta">{{ store.stashCols }}×{{ store.stashRows }} · {{ store.stash.length }} 件 · 资产 {{ stashValue.toLocaleString() }}</span>
            </div>
            <button type="button" class="sort-btn" @click="handleSortStash">一键整理</button>
          </div>

          <div class="stash-tip-row">
            <span>拖拽移动 / 双击快速装备或存取 / 右键旋转（拖动时按 R 旋转）</span>
          </div>

          <div class="stash-scroll">
            <div
              class="stash-grid"
              :class="{ 'grid-hover': hoverGrid?.target === 'stash' }"
              :style="{
                width: `${store.stashCols * stashCellPx}px`,
                height: `${store.stashRows * stashCellPx}px`,
                gridTemplateColumns: `repeat(${store.stashCols}, ${stashCellPx}px)`,
                gridTemplateRows: `repeat(${store.stashRows}, ${stashCellPx}px)`,
              }"
              @dragover="onGridDragOver($event, 'stash', stashCellPx)"
              @dragleave="hoverGrid = null"
              @drop="onGridDrop($event, 'stash', stashCellPx)"
            >
              <div v-for="idx in store.stashCols * store.stashRows" :key="idx" class="bag-cell"></div>
              <div
                v-for="item in store.stash"
                :key="item.uid"
                class="grid-item"
                :class="`rarity-${getItemDef(item.defId).rarity}`"
                :style="gridItemStyle(item, stashCellPx)"
                draggable="true"
                @dragstart="startGridDrag($event, 'stash', item)"
                @dragend="endDrag"
                @click.stop="openDetail('stash', item.uid)"
                @dblclick.stop="handleItemDblClick('stash', item)"
                @contextmenu.prevent.stop="handleItemRightClick($event, 'stash', item)"
                @mouseenter="onItemMouseEnter($event, item)"
                @mousemove="onItemMouseMove"
                @mouseleave="onItemMouseLeave"
              >
                <img
                  v-if="getItemDef(item.defId).icon"
                  :src="getItemDef(item.defId).icon"
                  class="pixel-art g-icon"
                  :class="{ 'img-rot': item.rotated }"
                />
                <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
                <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>

    <!-- 悬停物品详情 -->
    <div
      v-if="hoveredDef && !activeDrag && !contextMenu"
      class="sg-tooltip"
      :style="{ left: `${tooltipPos.x}px`, top: `${tooltipPos.y}px` }"
    >
      <div class="tt-name" :style="{ color: RARITY_CONFIG[hoveredDef.rarity].color }">{{ hoveredDef.name }}</div>
      <div class="tt-meta">
        {{ hoveredDef.gridW }}×{{ hoveredDef.gridH }}格 · {{ hoveredDef.weightKg }}kg · 价值 {{ (hoveredDef.baseValue * hoveredQty).toLocaleString() }}
      </div>
      <div v-if="hoveredArmorText" class="tt-stat">{{ hoveredArmorText }}</div>
      <div v-if="hoveredDef.description" class="tt-desc">{{ hoveredDef.description }}</div>
      <div class="tt-hint">左键详情 · 右键菜单</div>
    </div>

    <!-- 右键菜单 -->
    <div
      v-if="contextMenu && ctxDef"
      class="sg-ctx-menu"
      :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
      @click.stop
    >
      <div class="ctx-title" :style="{ color: RARITY_CONFIG[ctxDef.rarity].color }">{{ ctxDef.shortName }}</div>
      <button type="button" class="ctx-btn" @click="openDetail(contextMenu.location, contextMenu.uid)">查看详情</button>
      <button v-if="ctxCanUpgrade" type="button" class="ctx-btn" @click="openUpgrade(contextMenu.location, contextMenu.uid)">改装 / 升级</button>
      <button v-if="contextMenu.location === 'equipped'" type="button" class="ctx-btn" @click="ctxUnequip">卸下装备</button>
      <template v-else>
        <button v-if="contextMenu.canEquip" type="button" class="ctx-btn" @click="ctxEquip">装备</button>
        <button v-if="contextMenu.canRotate" type="button" class="ctx-btn" @click="ctxRotate">旋转</button>
        <button type="button" class="ctx-btn" @click="ctxTransfer">
          {{ contextMenu.location === 'stash' ? '取出携带' : '存入仓库' }}
        </button>
        <button v-if="contextMenu.location === 'stash'" type="button" class="ctx-btn danger" @click="ctxSell">
          出售 (+{{ (ctxDef.baseValue * contextMenu.quantity).toLocaleString() }} G)
        </button>
      </template>
    </div>

    <!-- 物品详情弹窗 -->
    <ItemDetailCard
      v-if="detailTarget"
      :location="detailTarget.location"
      :uid="detailTarget.uid"
      :dock-left="props.gearOnly"
      @close="detailTarget = null"
      @open-upgrade="openUpgrade(detailTarget.location, detailTarget.uid)"
    />

    <!-- 武器/防具改装升级弹窗 -->
    <WeaponUpgradeModal
      v-if="upgradeTarget"
      :location="upgradeTarget.location"
      :uid="upgradeTarget.uid"
      :beside-gear="props.gearOnly"
      @close="upgradeTarget = null"
    />
  </div>
</template>

<style scoped>
.sg-backdrop {
  position: fixed;
  inset: 0;
  padding: clamp(8px, 1.5vh, 16px);
  background: rgba(6, 9, 13, 0.82);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 80;
}
.sg-modal {
  width: min(920px, 96vw);
  height: min(630px, calc(100dvh - 32px));
  background: #12171e;
  border: 1px solid #354352;
  border-radius: 10px;
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: #e6edf5;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.7);
}
.sg-backdrop.is-gear-only {
  align-items: flex-start;
  justify-content: flex-start;
  padding: 14px;
  background: transparent;
  backdrop-filter: none;
  pointer-events: none;
}
.sg-backdrop.is-gear-only.is-dragging {
  pointer-events: auto;
}
.sg-modal.is-gear-only {
  width: min(358px, 96vw);
  height: auto;
  max-height: calc(100dvh - 28px);
  pointer-events: auto;
}
.sg-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #242e39;
  padding-bottom: 10px;
  flex-shrink: 0;
}
.head-left { display: flex; align-items: center; gap: 8px; min-width: 0; }
.tag {
  background: #1e2c3a;
  color: #7eb8f5;
  border: 1px solid #4f88c6;
  border-radius: 4px;
  font-family: monospace;
  font-size: 9px;
  font-weight: 800;
  padding: 2px 6px;
}
.sg-head h2 { margin: 0; font-size: 16px; color: #f3c64f; letter-spacing: 0.02em; }
.sg-notice {
  font-size: 11px;
  font-weight: 700;
  color: #7ee3ad;
  background: rgba(94, 242, 157, 0.12);
  border: 1px solid rgba(94, 242, 157, 0.45);
  border-radius: 4px;
  padding: 2px 8px;
}
.head-right { display: flex; align-items: center; gap: 10px; }
.balance { font-size: 15px; font-weight: 800; color: #f3c64f; font-variant-numeric: tabular-nums; }
.close-btn {
  padding: 5px 11px;
  border-radius: 5px;
  border: 1px solid #384656;
  background: #1e2630;
  color: #d6e0ea;
  font-size: 12px;
  cursor: pointer;
}
.close-btn:hover { border-color: #f3c64f; color: #f3c64f; }

.sg-two-col {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 318px minmax(0, 1fr);
  gap: 12px;
}
.sg-two-col.is-gear-only {
  grid-template-columns: 1fr;
}

.module-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  min-width: 0;
  background: #161d25;
  border: 1px solid #26313d;
  border-radius: 8px;
  padding: 10px;
}
.module-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid #242e39;
  flex-shrink: 0;
}
.module-title {
  font-size: 12.5px;
  font-weight: 800;
  color: #f3c64f;
  letter-spacing: 0.02em;
}
.stash-head-left { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.stash-meta { font-size: 11px; color: #8b98a6; font-variant-numeric: tabular-nums; }
.armor-chip {
  font-size: 10px;
  color: #7eb8f5;
  border: 1px solid #4f88c6;
  background: #1e2c3a;
  border-radius: 4px;
  padding: 1px 6px;
}
.sort-btn {
  padding: 4px 10px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 700;
  color: #d6e0ea;
  background: #1e2630;
  border: 1px solid #384656;
  cursor: pointer;
}
.sort-btn:hover { border-color: #f3c64f; color: #f3c64f; }

.gear-view {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.operator-stage {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 6px;
}
.div-vitals { display: flex; flex-direction: column; gap: 4px; }
.dv-row { display: grid; grid-template-columns: 28px 1fr 28px; align-items: center; gap: 6px; }
.dv-lbl { font-size: 9px; font-weight: 800; font-family: monospace; }
.dv-lbl.arm { color: #7eb8f5; }
.dv-lbl.hp { color: #7ee3ad; }
.dv-segs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
.dv-seg { height: 8px; background: #1c2430; border: 1px solid #283340; border-radius: 2px; overflow: hidden; }
.dv-seg-fill { height: 100%; }
.dv-seg-fill.arm { background: #4f88c6; }
.dv-seg-fill.hp { background: #5ef29d; }
.dv-num { font-size: 10.5px; font-weight: 800; text-align: right; font-variant-numeric: tabular-nums; }
.dv-num.arm { color: #b7d7fa; }
.dv-num.hp { color: #b6f5d2; }

.stage-body {
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr) 76px;
  gap: 5px;
  align-items: stretch;
}
.pd-side-col { display: flex; flex-direction: column; gap: 6px; justify-content: center; }
.pd-slot {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  min-width: 0;
  box-sizing: border-box;
  background: #171e26;
  border: 1px solid #28323f;
  border-radius: 6px;
  cursor: pointer;
}
.pd-slot:hover,
.pd-slot.slot-hover { border-color: #f3c64f; background: #1e2c3a; }
.slot-title { font-size: 9px; font-weight: 700; color: #93a1b0; }
.pd-icon {
  width: 100%;
  height: 46px;
  box-sizing: border-box;
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.slot-img { width: 38px; height: 38px; object-fit: contain; pointer-events: none; }
.slot-empty { font-size: 18px; color: #475569; }
.pd-name { font-size: 9.5px; text-align: center; color: #e6edf5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pd-name.empty { color: #6b7280; }

.stage-doll-center { position: relative; display: flex; align-items: center; justify-content: center; }
.paper-doll { position: relative; width: 96px; height: 96px; }
.doll-bag { position: absolute; width: 42px; height: 42px; left: 2px; top: 34px; object-fit: contain; }
.doll-base { position: absolute; inset: 0; background-repeat: no-repeat; background-position: center; }
.doll-layer { position: absolute; inset: 0; width: 96px; height: 96px; object-fit: contain; }
.doll-weapon { position: absolute; object-fit: contain; pointer-events: none; }
.doll-weapon.is-knife { width: 44px; top: 48px; left: 36px; }
.stage-op-tag {
  position: absolute;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  font-size: 9px;
  font-weight: 700;
  color: #f3c64f;
  background: #171e26;
  border: 1px solid rgba(243, 198, 79, 0.45);
  border-radius: 4px;
  padding: 1px 6px;
  white-space: nowrap;
}

.carry-split { display: flex; gap: 6px; align-items: flex-start; }
.flex-1 { flex: 1; }
.bag-section {
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 6px;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pocket-panel,
.safe-box-panel {
  border-color: rgba(243, 198, 79, 0.45);
}
.safe-box-panel {
  flex-shrink: 0;
}
.bag-head { display: flex; justify-content: space-between; align-items: center; font-size: 10px; font-weight: 700; color: #93a1b0; }
.safe-lbl { color: #f3c64f; }
.bag-val { color: #93a1b0; font-variant-numeric: tabular-nums; }
.bag-grid-wrap { display: flex; justify-content: center; overflow: visible; }
.bag-grid,
.stash-grid {
  position: relative;
  display: grid;
  box-sizing: content-box;
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 4px;
}
.bag-grid.safe-border { border-color: rgba(243, 198, 79, 0.55); }
.bag-grid.grid-hover,
.stash-grid.grid-hover { outline: 1px dashed #f3c64f; }
.bag-cell { border: 1px solid rgba(148, 163, 184, 0.08); box-sizing: border-box; }

.stash-tip-row {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  color: #8b98a6;
  flex-shrink: 0;
}
.stash-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 6px;
  padding: 8px;
}

.grid-item {
  position: absolute;
  box-sizing: border-box;
  margin: 1px;
  background: #171e26;
  border: 1px solid #384656;
  border-radius: 3px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  overflow: hidden;
  user-select: none;
}
.grid-item:hover { border-color: #f3c64f; background: #1e2c3a; }
.grid-item.rarity-common { border-color: rgba(216, 222, 230, 0.45); }
.grid-item.rarity-uncommon { border-color: rgba(46, 204, 113, 0.65); }
.grid-item.rarity-rare { border-color: rgba(52, 152, 219, 0.72); }
.grid-item.rarity-epic { border-color: rgba(180, 105, 255, 0.78); }
.grid-item.rarity-legendary { border-color: rgba(243, 198, 79, 0.85); }
.grid-item.rarity-mythic { border-color: rgba(255, 77, 79, 0.9); }
.g-icon { width: 88%; height: 88%; object-fit: contain; pointer-events: none; }
.g-icon.img-rot { transform: rotate(90deg); }
.g-cat { font-size: 9px; font-weight: 700; color: #e2e8f0; text-align: center; padding: 0 2px; line-height: 1.1; pointer-events: none; }
.g-qty {
  position: absolute;
  right: 2px;
  bottom: 1px;
  font-size: 9px;
  font-weight: 800;
  color: #f8fafc;
  text-shadow: 0 1px 2px #000;
  pointer-events: none;
}
.pixel-art { image-rendering: pixelated; }

.sg-tooltip {
  position: fixed;
  z-index: 120;
  pointer-events: none;
  width: 205px;
  background: rgba(10, 13, 18, 0.97);
  border: 1px solid rgba(255, 149, 41, 0.55);
  padding: 7px 9px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.75);
}
.tt-name { font-size: 12px; font-weight: 800; }
.tt-meta { font-size: 10px; color: #8fa0b2; margin-top: 2px; }
.tt-stat { font-size: 10.5px; color: #7eb8f5; margin-top: 3px; font-weight: 700; }
.tt-desc { font-size: 10.5px; color: #cbd5e1; margin-top: 4px; line-height: 1.35; }
.tt-hint { font-size: 9.5px; color: #6b7f94; margin-top: 4px; border-top: 1px solid #242e39; padding-top: 3px; }

.sg-ctx-menu {
  position: fixed;
  z-index: 130;
  pointer-events: auto;
  min-width: 142px;
  background: #12171e;
  border: 1px solid #354352;
  border-radius: 7px;
  padding: 5px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.78);
}
.ctx-title {
  font-size: 10.5px;
  font-weight: 800;
  padding: 3px 8px 4px;
  border-bottom: 1px solid #242e39;
  margin-bottom: 2px;
}
.ctx-btn {
  text-align: left;
  padding: 5px 8px;
  border-radius: 4px;
  border: none;
  background: transparent;
  color: #d6e0ea;
  font-size: 11.5px;
  cursor: pointer;
}
.ctx-btn:hover { background: #1e2c3a; color: #f3c64f; }
.ctx-btn.danger { color: #f87171; }
.ctx-btn.danger:hover { background: rgba(248, 113, 113, 0.14); color: #fca5a5; }
@media (any-pointer: coarse) {
  .sg-modal, .sg-modal.is-gear-only { max-width: calc(100vw - 96px); }
}
</style>
