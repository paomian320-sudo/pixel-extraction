<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { soundEngine } from '@/audio/soundEngine';
import { RARITY_CONFIG } from '@/config/gameConfig';
import {
  getEffSize,
  useGameStore,
} from '@/core/gameStore';
import { getItemDef } from '@/data/items';
import type { EquipSlot, InventoryItem } from '@/data/types';
import { AFFIX_TIER_META, formatAffixText, getAffixDef } from '@/data/weaponAffixes';
import { aggregateWeaponAffixes } from '@/systems/WeaponAffixSystem';
import { getUpgradePoints } from '@/systems/WeaponUpgradeSystem';

const CONTAINER_COLS = 6;
const CONTAINER_ROWS = 6;
const vpSize = ref({
  w: typeof window !== 'undefined' ? window.innerWidth : 1280,
  h: typeof window !== 'undefined' ? window.innerHeight : 720,
});
function syncVpSize(): void {
  vpSize.value = { w: window.innerWidth, h: window.innerHeight };
}
const isCompactViewport = computed(() => vpSize.value.w <= 1180 || vpSize.value.h <= 780);
const carryCellPx = computed(() => {
  const totalCols = Math.max(7, store.pocketCols + store.safeCols);
  const colW = isCompactViewport.value
    ? store.activeContainer
      ? Math.floor(vpSize.value.w * 0.47)
      : Math.min(390, Math.floor(vpSize.value.w * 0.9))
    : 380;
  const byWidth = Math.floor((colW - 38) / totalCols);
  const hasBag = store.bagCols > 0 && store.bagRows > 0;
  const totalRows = Math.max(store.pocketRows, store.safeRows) + (hasBag ? store.bagRows : 0);
  const stageAndChrome = vpSize.value.h <= 740 ? (hasBag ? 260 : 230) : (hasBag ? 315 : 280);
  const availGridH = Math.max(110, vpSize.value.h - stageAndChrome);
  const byHeight = Math.floor(availGridH / Math.max(1, totalRows));
  return Math.max(22, Math.min(40, byWidth, byHeight));
});
const containerCellPx = computed(() => {
  const colW = isCompactViewport.value ? Math.floor(vpSize.value.w * 0.47) : 368;
  const byWidth = Math.floor((colW - 32) / CONTAINER_COLS);
  const byHeight = Math.floor(Math.max(150, vpSize.value.h - 165) / CONTAINER_ROWS);
  return Math.max(24, Math.min(42, byWidth, byHeight));
});

const store = useGameStore();
const searchingUid = ref<string | null>(null);
let revealTimer: number | null = null;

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

function clearRevealTimer(): void {
  if (revealTimer !== null) {
    window.clearTimeout(revealTimer);
    revealTimer = null;
  }
  searchingUid.value = null;
}

function advanceRevealQueue(): void {
  clearRevealTimer();
  const container = store.activeContainer;
  if (!container) return;

  const next = container.items.find((item) => item.revealed === false);
  if (!next) return;

  searchingUid.value = next.uid;
  soundEngine.playRevealTick();
  const def = getItemDef(next.defId);
  const delay = RARITY_CONFIG[def.rarity]?.revealMs ?? 500;

  revealTimer = window.setTimeout(() => {
    next.revealed = true;
    soundEngine.playRevealRarity(def.rarity);
    searchingUid.value = null;
    advanceRevealQueue();
  }, delay);
}

watch(
  () => store.activeContainer?.id,
  () => {
    advanceRevealQueue();
  },
  { immediate: true }
);

const revealedCount = computed(() =>
  store.activeContainer
    ? store.activeContainer.items.filter((i) => i.revealed !== false).length
    : 0
);

type CarryTarget = 'pocket' | 'safe' | 'bag';
type GridTarget = CarryTarget | 'container';
type DragPayload =
  | {
      source: GridTarget;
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
      uid: string;
      defId: string;
      rotated: boolean;
      grabX: number;
      grabY: number;
      cellPx: number;
    };

const activeDrag = ref<DragPayload | null>(null);
const hoveredItem = ref<{ container: GridTarget; uid: string } | null>(null);
const hoverGrid = ref<{ target: GridTarget; x: number; y: number } | null>(null);
const hoverSlot = ref<EquipSlot | null>(null);
const hoverCharacter = ref(false);
const tooltipItem = ref<InventoryItem | null>(null);
const tooltipPos = ref({ x: 0, y: 0 });
const selectedCarry = ref<{ target: CarryTarget; uid: string } | null>(null);

const selectedCarryItemObj = computed<InventoryItem | null>(() => {
  if (!selectedCarry.value) return null;
  const list =
    selectedCarry.value.target === 'pocket'
      ? store.pockets
      : selectedCarry.value.target === 'safe'
        ? store.safeBox
        : store.raidBackpack;
  return list.find((i) => i.uid === selectedCarry.value?.uid) ?? null;
});

const selectedCarryDef = computed(() =>
  selectedCarryItemObj.value ? getItemDef(selectedCarryItemObj.value.defId) : null
);

const selectedCarryCanUse = computed(() => {
  const def = selectedCarryDef.value;
  if (!def) return false;
  return Boolean(def.equipSlot || def.category === 'med' || def.category === 'ammo');
});

function selectCarryItem(target: CarryTarget, item: InventoryItem): void {
  if (selectedCarry.value?.uid === item.uid && selectedCarry.value?.target === target) {
    selectedCarry.value = null;
    return;
  }
  selectedCarry.value = { target, uid: item.uid };
}

function onTapEmptyCell(target: CarryTarget, cellIdx: number, cols: number): void {
  if (!selectedCarry.value) return;
  const zeroIdx = cellIdx - 1;
  const gx = zeroIdx % cols;
  const gy = Math.floor(zeroIdx / cols);
  if (store.moveGridItem(selectedCarry.value.target, target, selectedCarry.value.uid, gx, gy)) {
    selectedCarry.value = null;
  }
}

function onSelectedUse(): void {
  if (!selectedCarry.value || !selectedCarryItemObj.value) return;
  store.useBackpackItem(selectedCarryItemObj.value.uid);
  selectedCarry.value = null;
}

function onSelectedMove(dest: CarryTarget): void {
  if (!selectedCarry.value) return;
  if (store.autoTransferGridItem(selectedCarry.value.target, dest, selectedCarry.value.uid)) {
    selectedCarry.value = { target: dest, uid: selectedCarry.value.uid };
  }
}

function onSelectedRotate(): void {
  if (!selectedCarry.value) return;
  store.rotateItemInGrid(selectedCarry.value.target, selectedCarry.value.uid);
}

function onSelectedDrop(): void {
  if (!selectedCarry.value) return;
  store.dropBackpackItem(selectedCarry.value.uid);
  selectedCarry.value = null;
}

function updateTooltipPos(e: MouseEvent): void {
  const pad = 14;
  const maxX = window.innerWidth - 250;
  const maxY = window.innerHeight - 170;
  tooltipPos.value = {
    x: Math.min(e.clientX + pad, Math.max(8, maxX)),
    y: Math.min(e.clientY + pad, Math.max(8, maxY)),
  };
}

function onHoverItem(item: InventoryItem, e: MouseEvent): void {
  if (item.revealed === false) {
    tooltipItem.value = null;
    return;
  }
  tooltipItem.value = item;
  updateTooltipPos(e);
}

function onMoveItem(item: InventoryItem, e: MouseEvent): void {
  if (item.revealed === false) return;
  if (tooltipItem.value?.uid !== item.uid) {
    tooltipItem.value = item;
  }
  updateTooltipPos(e);
}

function onLeaveItem(): void {
  tooltipItem.value = null;
}

const tooltipInfo = computed(() => {
  const item = tooltipItem.value;
  if (!item || item.revealed === false) return null;
  const def = getItemDef(item.defId);
  const rarity = RARITY_CONFIG[def.rarity];
  const sellMult =
    def.category === 'weapon' && item.weaponAffixes?.length
      ? aggregateWeaponAffixes(item.weaponAffixes).sellValueMult
      : 1;
  const unitValue = Math.round(def.baseValue * sellMult);
  const totalValue = unitValue * item.quantity;
  return {
    name: def.name,
    rarityLabel: rarity.label,
    rarityColor: rarity.color,
    quantity: item.quantity,
    unitValue,
    totalValue,
    weight: Math.round(def.weightKg * item.quantity * 100) / 100,
    sizeText: `${def.gridW}×${def.gridH}格`,
    affixes: item.weaponAffixes ?? [],
  };
});

const equippedHead = computed(() => (store.loadout.head ? getItemDef(store.loadout.head) : null));
const equippedBody = computed(() => (store.loadout.body ? getItemDef(store.loadout.body) : null));
const equippedWeapon = computed(() =>
  store.loadout.weapon ? getItemDef(store.loadout.weapon) : null
);
const equippedBag = computed(() =>
  store.loadout.backpack ? getItemDef(store.loadout.backpack) : null
);

const dollWeaponStyle = computed(() => {
  const def = equippedWeapon.value;
  if (!def?.rigVisual) return {};
  const scale = def.rigVisual.scale ?? 0.42;
  const size = Math.round(96 * scale);
  const isCompact = scale <= 0.3;
  const offsetX = isCompact ? 16 : 6;
  const offsetY = isCompact ? 4 : 5;
  return {
    left: `${Math.round(48 - size / 2 + offsetX)}px`,
    top: `${Math.round(48 - size / 2 + offsetY)}px`,
    width: `${size}px`,
    height: `${size}px`,
  };
});

function handleModalKey(e: KeyboardEvent): void {
  if (e.key === 'Tab' || e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    store.closeInventory();
    return;
  }
  if (e.key !== 'r' && e.key !== 'R') return;
  if (activeDrag.value) {
    activeDrag.value.rotated = !activeDrag.value.rotated;
  } else if (hoveredItem.value) {
    store.rotateItemInGrid(hoveredItem.value.container, hoveredItem.value.uid);
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleModalKey, true);
  window.addEventListener('resize', syncVpSize);
});

onUnmounted(() => {
  clearRevealTimer();
  window.removeEventListener('keydown', handleModalKey, true);
  window.removeEventListener('resize', syncVpSize);
});

function onDragStartItem(
  e: DragEvent,
  source: CarryTarget | 'container',
  item: InventoryItem
): void {
  if (source === 'container' && item.revealed === false) {
    e.preventDefault();
    return;
  }
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const cellPx = source === 'container' ? containerCellPx.value : carryCellPx.value;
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
    uid: slot,
    defId,
    rotated: false,
    grabX: (def.gridW * carryCellPx.value) / 2,
    grabY: (def.gridH * carryCellPx.value) / 2,
    cellPx: carryCellPx.value,
  };
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', slot);
  }
}

function onDragOverTarget(e: DragEvent, target: GridTarget, cols: number, rows: number): void {
  if (!activeDrag.value) return;
  e.preventDefault();
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const { w, h } = getEffSize(activeDrag.value.defId, activeDrag.value.rotated);
  const targetCellPx = target === 'container' ? containerCellPx.value : carryCellPx.value;
  const scale = targetCellPx / activeDrag.value.cellPx;
  const gx = Math.round((e.clientX - rect.left - activeDrag.value.grabX * scale) / targetCellPx);
  const gy = Math.round((e.clientY - rect.top - activeDrag.value.grabY * scale) / targetCellPx);
  hoverGrid.value = {
    target,
    x: Math.max(0, Math.min(Math.max(0, cols - w), gx)),
    y: Math.max(0, Math.min(Math.max(0, rows - h), gy)),
  };
}

function isPreviewValid(target: GridTarget, x: number, y: number): boolean {
  if (!activeDrag.value) return false;
  if (activeDrag.value.source === 'slot' && activeDrag.value.slot === 'backpack' && target === 'bag') {
    return false;
  }
  const ignoreUid = activeDrag.value.source === target ? activeDrag.value.uid : undefined;
  return store.canPlaceInContainer(
    target,
    activeDrag.value.defId,
    x,
    y,
    activeDrag.value.rotated,
    ignoreUid
  );
}

const canDropOnCharacter = computed(() => {
  if (!activeDrag.value || activeDrag.value.source === 'slot') return false;
  return Boolean(getItemDef(activeDrag.value.defId).equipSlot);
});

function onDropCharacter(): void {
  if (activeDrag.value && activeDrag.value.source !== 'slot') {
    if (activeDrag.value.source === 'container') {
      store.equipFromLootContainer(activeDrag.value.uid);
    } else if (store.equipItemFromContainer(activeDrag.value.source, activeDrag.value.uid)) {
      store.raidLogs.unshift({
        id: Date.now() + Math.random(),
        text: `战局中换装: ${getItemDef(activeDrag.value.defId).name}`,
        tone: 'info',
      });
    }
  }
  clearDrag();
}

function canDropOnSlot(slot: EquipSlot): boolean {
  if (!activeDrag.value || activeDrag.value.source === 'slot') return false;
  return getItemDef(activeDrag.value.defId).equipSlot === slot;
}

function onDropSlot(slot: EquipSlot): void {
  if (!activeDrag.value || activeDrag.value.source === 'slot') {
    clearDrag();
    return;
  }
  if (activeDrag.value.source === 'container') {
    store.equipFromLootContainer(activeDrag.value.uid, slot);
  } else if (store.equipItemFromContainer(activeDrag.value.source, activeDrag.value.uid, slot)) {
    store.raidLogs.unshift({
      id: Date.now() + Math.random(),
      text: `战局中换装: ${getItemDef(activeDrag.value.defId).name}`,
      tone: 'info',
    });
  }
  clearDrag();
}

function onDropTarget(target: GridTarget): void {
  if (!activeDrag.value || !hoverGrid.value || hoverGrid.value.target !== target) {
    clearDrag();
    return;
  }
  const { x, y } = hoverGrid.value;
  if (activeDrag.value.source === 'slot') {
    store.unequipSlot(activeDrag.value.slot, target, x, y);
  } else if (activeDrag.value.source === 'container' && target !== 'container') {
    store.transferFromContainer(activeDrag.value.uid, target, x, y, activeDrag.value.rotated);
  } else {
    store.moveOrTransferGridItem(
      activeDrag.value.source,
      target,
      activeDrag.value.uid,
      x,
      y,
      activeDrag.value.rotated
    );
  }
  clearDrag();
}

function onDropToGround(): void {
  if (!activeDrag.value) {
    clearDrag();
    return;
  }
  if (
    activeDrag.value.source === 'pocket' ||
    activeDrag.value.source === 'bag' ||
    activeDrag.value.source === 'safe'
  ) {
    store.dropBackpackItem(activeDrag.value.uid);
  } else if (activeDrag.value.source === 'slot' && activeDrag.value.slot) {
    store.dropEquippedSlot(activeDrag.value.slot);
  }
  clearDrag();
}

function clearDrag(): void {
  activeDrag.value = null;
  hoverGrid.value = null;
  hoverSlot.value = null;
  hoverCharacter.value = false;
}

function itemStyle(item: InventoryItem, cellPx: number): Record<string, string> {
  const { w, h } = getEffSize(item.defId, Boolean(item.rotated));
  return {
    left: `${(item.gridX ?? 0) * cellPx}px`,
    top: `${(item.gridY ?? 0) * cellPx}px`,
    width: `${w * cellPx}px`,
    height: `${h * cellPx}px`,
  };
}

function previewStyle(
  x: number,
  y: number,
  defId: string,
  rotated = false,
  cellPx = carryCellPx.value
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
  <div
    class="modal-backdrop"
    @mousedown.stop
    @dragover.prevent
    @drop.prevent="onDropToGround"
    @click.self="store.closeInventory()"
  >
    <div class="inv-shell" :class="{ 'has-container': Boolean(store.activeContainer) }">
      <!-- Left: Hideout-style Operator Panel -->
      <section class="panel operator-panel">
        <div class="panel-header">
          <div class="head-title-group">
            <h2>干员整备</h2>
            <span class="weight-sub">{{ store.backpackWeight.toFixed(1) }} kg</span>
          </div>
          <div class="head-actions">
            <span class="armor-badge">
              {{
                store.maxArmorLevel > 0
                  ? `Lv.${store.maxArmorLevel} 耐久 ${store.totalArmorBonus}/${store.totalMaxArmorBonus}`
                  : '无护甲 0'
              }}
            </span>
            <button v-if="!store.activeContainer" class="close-btn" @click="store.closeInventory()">
              关闭 [TAB]
            </button>
          </div>
        </div>

        <!-- Paper Doll Stage -->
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

        <!-- 2x2 Equipment Slots -->
        <div class="equip-slots">
          <div
            class="slot-card"
            :class="{
              'drop-ok': hoverSlot === 'head' && canDropOnSlot('head'),
              'drop-bad': hoverSlot === 'head' && activeDrag && !canDropOnSlot('head'),
            }"
            :draggable="Boolean(equippedHead)"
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
              <div class="slot-name">
                {{ equippedHead ? equippedHead.shortName : '未装备' }}
                <span v-if="store.loadout.headArmor" class="slot-dur">
                  {{ store.loadout.headArmor.currentDurability }}/{{ store.loadout.headArmor.maxDurability }}
                </span>
              </div>
            </div>
            <div v-if="equippedHead" class="slot-actions">
              <button class="unequip-btn" @click.stop="store.unequipSlot('head', 'pocket')">
                卸下
              </button>
              <button class="slot-drop-btn" @click.stop="store.dropEquippedSlot('head')">
                丢弃
              </button>
            </div>
          </div>

          <div
            class="slot-card"
            :class="{
              'drop-ok': hoverSlot === 'body' && canDropOnSlot('body'),
              'drop-bad': hoverSlot === 'body' && activeDrag && !canDropOnSlot('body'),
            }"
            :draggable="Boolean(equippedBody)"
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
              <div class="slot-name">
                {{ equippedBody ? equippedBody.shortName : '未装备' }}
                <span v-if="store.loadout.bodyArmor" class="slot-dur">
                  {{ store.loadout.bodyArmor.currentDurability }}/{{ store.loadout.bodyArmor.maxDurability }}
                </span>
              </div>
            </div>
            <div v-if="equippedBody" class="slot-actions">
              <button class="unequip-btn" @click.stop="store.unequipSlot('body', 'pocket')">
                卸下
              </button>
              <button class="slot-drop-btn" @click.stop="store.dropEquippedSlot('body')">
                丢弃
              </button>
            </div>
          </div>

          <div
            class="slot-card"
            :class="{
              'drop-ok': hoverSlot === 'weapon' && canDropOnSlot('weapon'),
              'drop-bad': hoverSlot === 'weapon' && activeDrag && !canDropOnSlot('weapon'),
            }"
            :draggable="Boolean(equippedWeapon)"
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
              </div>
            </div>
            <div v-if="equippedWeapon" class="slot-actions">
              <button class="unequip-btn" @click.stop="store.unequipSlot('weapon', 'pocket')">
                卸下
              </button>
              <button class="slot-drop-btn" @click.stop="store.dropEquippedSlot('weapon')">
                丢弃
              </button>
            </div>
          </div>

          <div
            class="slot-card"
            :class="{
              'drop-ok': hoverSlot === 'backpack' && canDropOnSlot('backpack'),
              'drop-bad': hoverSlot === 'backpack' && activeDrag && !canDropOnSlot('backpack'),
            }"
            :draggable="Boolean(equippedBag)"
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
            <div v-if="equippedBag" class="slot-actions">
              <button class="unequip-btn" @click.stop="store.unequipSlot('backpack', 'pocket')">
                卸下
              </button>
              <button class="slot-drop-btn" @click.stop="store.dropEquippedSlot('backpack')">
                丢弃
              </button>
            </div>
          </div>
        </div>

        <!-- Pockets (5x1) + Safe Box (2x2) -->
        <div class="carry-split">
          <div class="bag-section flex-1">
            <div class="bag-head">
              <span>随身口袋 ({{ store.pocketCols }}×{{ store.pocketRows }})</span>
            </div>
            <div class="bag-grid-wrap">
              <div
                class="bag-grid"
                :style="{
                  width: `${store.pocketCols * carryCellPx}px`,
                  height: `${store.pocketRows * carryCellPx}px`,
                  gridTemplateColumns: `repeat(${store.pocketCols}, ${carryCellPx}px)`,
                  gridTemplateRows: `repeat(${store.pocketRows}, ${carryCellPx}px)`,
                }"
                @dragover="onDragOverTarget($event, 'pocket', store.pocketCols, store.pocketRows)"
                @dragleave="hoverGrid = null"
                @drop.prevent="onDropTarget('pocket')"
              >
                <div
                  v-for="idx in store.pocketCols * store.pocketRows"
                  :key="idx"
                  class="bag-cell"
                  @click="onTapEmptyCell('pocket', idx, store.pocketCols)"
                ></div>
                <div
                  v-if="activeDrag && hoverGrid?.target === 'pocket'"
                  class="drop-preview"
                  :class="isPreviewValid('pocket', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'"
                  :style="previewStyle(hoverGrid.x, hoverGrid.y, activeDrag.defId, activeDrag.rotated)"
                ></div>
                <div
                  v-for="item in store.pockets"
                  :key="item.uid"
                  class="grid-item"
                  :class="[
                    `rarity-${getItemDef(item.defId).rarity}`,
                    { 'is-selected': selectedCarry?.uid === item.uid && selectedCarry?.target === 'pocket' },
                  ]"
                  :style="itemStyle(item, carryCellPx)"
                  draggable="true"
                  @dragstart="onDragStartItem($event, 'pocket', item)"
                  @dragend="clearDrag"
                  @mouseenter="hoveredItem = { container: 'pocket', uid: item.uid }; onHoverItem(item, $event)"
                  @mousemove="onMoveItem(item, $event)"
                  @mouseleave="hoveredItem = null; onLeaveItem()"
                  @click.stop="selectCarryItem('pocket', item)"
                  @dblclick="store.useBackpackItem(item.uid)"
                >
                  <img
                    v-if="getItemDef(item.defId).icon"
                    :src="getItemDef(item.defId).icon"
                    class="pixel-art g-icon"
                    :class="{ 'img-rot': item.rotated }"
                  />
                  <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
                  <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
                  <button class="g-drop" @click.stop="store.dropBackpackItem(item.uid)">×</button>
                </div>
              </div>
            </div>
          </div>

          <div class="bag-section safe-box-panel">
            <div class="bag-head">
              <span class="safe-lbl">安全箱 ({{ store.safeCols }}×{{ store.safeRows }})</span>
            </div>
            <div class="bag-grid-wrap">
              <div
                class="bag-grid safe-border"
                :style="{
                  width: `${store.safeCols * carryCellPx}px`,
                  height: `${store.safeRows * carryCellPx}px`,
                  gridTemplateColumns: `repeat(${store.safeCols}, ${carryCellPx}px)`,
                  gridTemplateRows: `repeat(${store.safeRows}, ${carryCellPx}px)`,
                }"
                @dragover="onDragOverTarget($event, 'safe', store.safeCols, store.safeRows)"
                @dragleave="hoverGrid = null"
                @drop.prevent="onDropTarget('safe')"
              >
                <div
                  v-for="idx in store.safeCols * store.safeRows"
                  :key="idx"
                  class="bag-cell"
                  @click="onTapEmptyCell('safe', idx, store.safeCols)"
                ></div>
                <div
                  v-if="activeDrag && hoverGrid?.target === 'safe'"
                  class="drop-preview"
                  :class="isPreviewValid('safe', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'"
                  :style="previewStyle(hoverGrid.x, hoverGrid.y, activeDrag.defId, activeDrag.rotated)"
                ></div>
                <div
                  v-for="item in store.safeBox"
                  :key="item.uid"
                  class="grid-item"
                  :class="[
                    `rarity-${getItemDef(item.defId).rarity}`,
                    { 'is-selected': selectedCarry?.uid === item.uid && selectedCarry?.target === 'safe' },
                  ]"
                  :style="itemStyle(item, carryCellPx)"
                  draggable="true"
                  @dragstart="onDragStartItem($event, 'safe', item)"
                  @dragend="clearDrag"
                  @mouseenter="hoveredItem = { container: 'safe', uid: item.uid }; onHoverItem(item, $event)"
                  @mousemove="onMoveItem(item, $event)"
                  @mouseleave="hoveredItem = null; onLeaveItem()"
                  @click.stop="selectCarryItem('safe', item)"
                  @dblclick="store.useBackpackItem(item.uid)"
                >
                  <img
                    v-if="getItemDef(item.defId).icon"
                    :src="getItemDef(item.defId).icon"
                    class="pixel-art g-icon"
                    :class="{ 'img-rot': item.rotated }"
                  />
                  <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
                  <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
                  <button class="g-drop" @click.stop="store.dropBackpackItem(item.uid)">×</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Equipped Backpack Grid -->
        <div v-if="store.bagCols > 0" class="bag-section">
          <div class="bag-head">
            <span>{{ equippedBag?.shortName ?? '战术背包' }} ({{ store.bagCols }}×{{ store.bagRows }})</span>
            <span class="bag-val">携行 {{ store.backpackValue.toLocaleString() }}</span>
          </div>
          <div class="bag-grid-wrap">
            <div
              class="bag-grid"
              :style="{
                width: `${store.bagCols * carryCellPx}px`,
                height: `${store.bagRows * carryCellPx}px`,
                gridTemplateColumns: `repeat(${store.bagCols}, ${carryCellPx}px)`,
                gridTemplateRows: `repeat(${store.bagRows}, ${carryCellPx}px)`,
              }"
              @dragover="onDragOverTarget($event, 'bag', store.bagCols, store.bagRows)"
              @dragleave="hoverGrid = null"
              @drop.prevent="onDropTarget('bag')"
            >
              <div
                v-for="idx in store.bagCols * store.bagRows"
                :key="idx"
                class="bag-cell"
                @click="onTapEmptyCell('bag', idx, store.bagCols)"
              ></div>
              <div
                v-if="activeDrag && hoverGrid?.target === 'bag'"
                class="drop-preview"
                :class="isPreviewValid('bag', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'"
                :style="previewStyle(hoverGrid.x, hoverGrid.y, activeDrag.defId, activeDrag.rotated)"
              ></div>
              <div
                v-for="item in store.raidBackpack"
                :key="item.uid"
                class="grid-item"
                :class="[
                  `rarity-${getItemDef(item.defId).rarity}`,
                  { 'is-selected': selectedCarry?.uid === item.uid && selectedCarry?.target === 'bag' },
                ]"
                :style="itemStyle(item, carryCellPx)"
                draggable="true"
                @dragstart="onDragStartItem($event, 'bag', item)"
                @dragend="clearDrag"
                @mouseenter="hoveredItem = { container: 'bag', uid: item.uid }; onHoverItem(item, $event)"
                @mousemove="onMoveItem(item, $event)"
                @mouseleave="hoveredItem = null; onLeaveItem()"
                @click.stop="selectCarryItem('bag', item)"
                @dblclick="store.useBackpackItem(item.uid)"
              >
                <img
                  v-if="getItemDef(item.defId).icon"
                  :src="getItemDef(item.defId).icon"
                  class="pixel-art g-icon"
                  :class="{ 'img-rot': item.rotated }"
                />
                <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
                <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
                <button class="g-drop" @click.stop="store.dropBackpackItem(item.uid)">×</button>
              </div>
            </div>
          </div>
        </div>

        <div v-if="selectedCarry && selectedCarryItemObj && selectedCarryDef" class="touch-action-bar">
          <span class="ta-name">{{ selectedCarryDef.shortName }}</span>
          <div class="ta-btns">
            <button v-if="selectedCarryCanUse" type="button" class="ta-btn primary" @click="onSelectedUse">
              使用/装备
            </button>
            <button
              v-if="selectedCarry.target !== 'safe'"
              type="button"
              class="ta-btn"
              @click="onSelectedMove('safe')"
            >
              存安全箱
            </button>
            <button
              v-if="selectedCarry.target === 'safe' && store.bagCols > 0"
              type="button"
              class="ta-btn"
              @click="onSelectedMove('bag')"
            >
              移入背包
            </button>
            <button type="button" class="ta-btn" @click="onSelectedRotate">旋转</button>
            <button type="button" class="ta-btn danger" @click="onSelectedDrop">丢弃</button>
          </div>
        </div>

        <div class="hint-bar">点击物品可快捷操作 · 双击使用 · 按 [R] 旋转 · 高价值存安全箱</div>
      </section>

      <!-- Right: 6x6 Loot Container (only shown when looting) -->
      <section v-if="store.activeContainer" class="panel container-panel">
        <div class="panel-header">
          <h2>{{ store.activeContainer.name }} (6×6)</h2>
          <div class="head-actions">
            <button
              v-if="revealedCount > 0"
              class="take-all"
              @click="store.transferAllFromContainer()"
            >
              拿取已搜出 ({{ revealedCount }})
            </button>
            <button class="close-btn" @click="store.closeInventory()">关闭 [TAB]</button>
          </div>
        </div>

        <div class="container-grid-wrap">
          <div
            class="bag-grid"
            :style="{
              width: `${CONTAINER_COLS * containerCellPx}px`,
              height: `${CONTAINER_ROWS * containerCellPx}px`,
              gridTemplateColumns: `repeat(${CONTAINER_COLS}, ${containerCellPx}px)`,
              gridTemplateRows: `repeat(${CONTAINER_ROWS}, ${containerCellPx}px)`,
            }"
            @dragover="onDragOverTarget($event, 'container', CONTAINER_COLS, CONTAINER_ROWS)"
            @dragleave="hoverGrid = null"
            @drop.prevent="onDropTarget('container')"
          >
            <div
              v-for="idx in CONTAINER_COLS * CONTAINER_ROWS"
              :key="idx"
              class="container-cell"
            ></div>
            <div
              v-if="activeDrag && hoverGrid?.target === 'container'"
              class="drop-preview"
              :class="isPreviewValid('container', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'"
              :style="previewStyle(hoverGrid.x, hoverGrid.y, activeDrag.defId, activeDrag.rotated, containerCellPx)"
            ></div>
            <div
              v-for="item in store.activeContainer.items"
              :key="item.uid"
              class="grid-item"
              :class="
                item.revealed === false
                  ? 'unrevealed'
                  : `revealed rarity-${getItemDef(item.defId).rarity}`
              "
              :style="itemStyle(item, containerCellPx)"
              :draggable="item.revealed !== false"
              @dragstart="onDragStartItem($event, 'container', item)"
              @dragend="clearDrag"
              @mouseenter="item.revealed !== false && (hoveredItem = { container: 'container', uid: item.uid }); onHoverItem(item, $event)"
              @mousemove="onMoveItem(item, $event)"
              @mouseleave="hoveredItem = null; onLeaveItem()"
              @click="item.revealed !== false && store.transferFromContainer(item.uid)"
            >
              <template v-if="item.revealed === false">
                <div v-if="searchingUid === item.uid" class="spinner-box">
                  <div class="spinner"></div>
                </div>
                <span v-else class="mystery-q">?</span>
              </template>
              <template v-else>
                <img
                  v-if="getItemDef(item.defId).icon"
                  :src="getItemDef(item.defId).icon"
                  class="pixel-art g-icon"
                  :class="{ 'img-rot': item.rotated }"
                />
                <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
                <span class="g-label">{{ getItemDef(item.defId).shortName }}</span>
                <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
              </template>
            </div>
          </div>
        </div>

        <div class="hint-bar">
          <span v-if="searchingUid">正在逐个搜刮鉴定物品（转圈越久，品质越高）...</span>
          <span v-else-if="store.activeContainer.items.length === 0">容器已被搜刮一空</span>
          <span v-else>点击拾取，或直接拖到左侧人物/槽位/背包</span>
        </div>
      </section>
    </div>

    <!-- 战利品悬停价值浮窗 -->
    <div
      v-if="tooltipInfo && !activeDrag"
      class="loot-tooltip"
      :style="{
        left: `${tooltipPos.x}px`,
        top: `${tooltipPos.y}px`,
        borderColor: tooltipInfo.rarityColor,
      }"
    >
      <div class="tt-head">
        <span class="tt-name" :style="{ color: tooltipInfo.rarityColor }">{{ tooltipInfo.name }}</span>
        <span class="tt-tier" :style="{ color: tooltipInfo.rarityColor }">{{ tooltipInfo.rarityLabel }}</span>
      </div>
      <div class="tt-value-row">
        <span class="tt-val-label">{{ tooltipInfo.quantity > 1 ? `总价值 (×${tooltipInfo.quantity})` : '物品价值' }}</span>
        <span class="tt-val-num">{{ tooltipInfo.totalValue.toLocaleString() }}</span>
      </div>
      <div v-if="tooltipInfo.quantity > 1" class="tt-sub-row">
        <span>单价：{{ tooltipInfo.unitValue.toLocaleString() }}</span>
        <span>{{ tooltipInfo.weight }} kg · {{ tooltipInfo.sizeText }}</span>
      </div>
      <div v-else class="tt-sub-row">
        <span>重量：{{ tooltipInfo.weight }} kg</span>
        <span>占格：{{ tooltipInfo.sizeText }}</span>
      </div>
      <div v-if="tooltipInfo.affixes.length > 0" class="tt-affixes">
        <div
          v-for="(af, idx) in tooltipInfo.affixes"
          :key="`${af.id}_${idx}`"
          class="tt-affix-line"
          :style="{ color: AFFIX_TIER_META[af.tier].color }"
        >
          [{{ AFFIX_TIER_META[af.tier].shortLabel }}] {{ getAffixDef(af.id)?.name }}：{{ formatAffixText(af) }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  padding: clamp(6px, 1.5vh, 14px);
  background: rgba(6, 8, 12, 0.78);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 40;
}
.inv-shell {
  width: min(404px, 95vw);
  max-height: calc(100dvh - 16px);
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;
  color: #e4e8ec;
}
.inv-shell.has-container {
  width: min(768px, 96vw);
  grid-template-columns: minmax(0, 392px) minmax(0, 1fr);
}
.panel {
  max-height: calc(100dvh - 16px);
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  background: rgba(11, 14, 19, 0.94);
  border: 1px solid rgba(175, 192, 212, 0.22);
  border-top: 2px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 0 100%);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  box-shadow: 0 20px 54px rgba(0, 0, 0, 0.68);
}
.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.head-title-group {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.panel h2 {
  margin: 0;
  font-size: 14px;
  color: #e4e8ec;
  white-space: nowrap;
}
.weight-sub {
  font-size: 11px;
  color: #7d8794;
}
.head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.armor-badge {
  font-size: 11px;
  font-weight: 700;
  color: #4cc9f0;
  background: rgba(76, 201, 240, 0.12);
  border: 1px solid rgba(76, 201, 240, 0.42);
  padding: 2px 8px;
  white-space: nowrap;
}
.close-btn {
  background: rgba(22, 28, 36, 0.9);
  color: #dce2e8;
  border: 1px solid rgba(175, 192, 212, 0.24);
  padding: 2px 8px;
  font-size: 11px;
  cursor: pointer;
  white-space: nowrap;
}
.close-btn:hover {
  border-color: #ff7a00;
  color: #ff9529;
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
.operator-stage.drop-ok {
  border-color: #39e5b6;
  background: radial-gradient(circle, #142c24 0%, #0c1412 82%);
}
.operator-stage.drop-bad {
  border-color: #ff3b30;
}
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
  background-image: url('/assets/characters/limezu/stand_scout_1.png');
  background-position: center center;
  background-size: contain;
  background-repeat: no-repeat;
}
.doll-layer { position: absolute; inset: 0; width: 96px; height: 96px; }
.doll-head { transform: scale(0.68, 0.72); transform-origin: 50% 14%; }
.doll-weapon { position: absolute; left: 28px; top: 28px; width: 48px; height: 48px; transform: rotate(8deg); }
.doll-weapon.is-knife { left: 48px; top: 40px; width: 24px; height: 24px; transform: rotate(-18deg); }
.equip-slots {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
}
.slot-card {
  display: flex;
  align-items: center;
  gap: 6px;
  background: rgba(14, 18, 24, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.2);
  padding: 5px 6px;
  cursor: grab;
  transition: border-color 0.12s, background 0.12s;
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
.slot-img { width: 24px; height: 24px; object-fit: contain; pointer-events: none; }
.slot-empty { font-size: 9px; color: #5c6674; }
.slot-info { flex: 1; min-width: 0; }
.slot-title { font-size: 9px; color: #7e8a98; white-space: nowrap; }
.slot-name {
  font-size: 11px;
  font-weight: 600;
  color: #e4e8ec;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.slot-dur {
  font-size: 9px;
  color: #5dade2;
  margin-left: 3px;
  font-weight: 600;
}
.slot-mod-tag {
  margin-left: 3px;
  font-size: 10px;
  font-weight: 700;
  color: #5ef29d;
}
.slot-actions {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex-shrink: 0;
}
.slot-drop-btn {
  cursor: pointer;
  background: rgba(239, 68, 68, 0.16);
  border: 1px solid rgba(239, 68, 68, 0.5);
  color: #fca5a5;
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 700;
}
.slot-drop-btn:hover {
  background: rgba(239, 68, 68, 0.32);
  color: #fff;
}
.unequip-btn {
  background: #2d3642;
  color: #dce2e8;
  border: none;
  border-radius: 3px;
  padding: 2px 5px;
  font-size: 10px;
  cursor: pointer;
  flex-shrink: 0;
}
.unequip-btn:hover { background: #3a4656; }
.carry-split {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}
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
.bag-head {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 700;
  color: #b7c2d0;
  white-space: nowrap;
}
.bag-val { color: #ff9529; font-variant-numeric: tabular-nums; }
.bag-grid-wrap,
.container-grid-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
}
.container-grid-wrap {
  flex: 1;
  background: rgba(12, 15, 20, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.18);
  padding: 12px;
}
.bag-grid {
  position: relative;
  box-sizing: content-box;
  display: grid;
  background: #0c0f13;
  border: 1px solid #2a333e;
}
.bag-cell {
  width: 100%;
  height: 100%;
  border-right: 1px solid #1c222a;
  border-bottom: 1px solid #1c222a;
}
.container-cell {
  width: 100%;
  height: 100%;
  border-right: 1px solid #1c222a;
  border-bottom: 1px solid #1c222a;
}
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
.grid-item.unrevealed { background: #1b2026; border-color: #36404c; cursor: wait; }
.grid-item.revealed { animation: revealPop 0.22s ease-out; cursor: pointer; }
@keyframes revealPop {
  0% { transform: scale(0.88); filter: brightness(1.6); }
  100% { transform: scale(1); filter: brightness(1); }
}
.spinner-box { display: flex; align-items: center; justify-content: center; }
.spinner {
  width: 22px;
  height: 22px;
  border: 3px solid rgba(255, 122, 0, 0.22);
  border-top-color: #ff8c1a;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
.mystery-q { font-size: 16px; font-weight: 800; color: #54606e; }
.grid-item.rarity-common { border-color: #d8dee6cc; background: rgba(34, 39, 46, 0.94); }
.grid-item.rarity-uncommon { border-color: #2ecc71cc; background: rgba(21, 37, 29, 0.94); }
.grid-item.rarity-rare { border-color: #3498dbcc; background: rgba(20, 32, 46, 0.94); }
.grid-item.rarity-epic { border-color: #b469ffcc; background: rgba(34, 22, 46, 0.94); }
.grid-item.rarity-legendary { border-color: #f3c64fdd; background: rgba(46, 36, 16, 0.94); }
.grid-item.rarity-mythic { border-color: #ff4d4fee; background: rgba(52, 18, 22, 0.94); }
.g-icon { max-width: 86%; max-height: 78%; object-fit: contain; pointer-events: none; }
.img-rot { transform: rotate(90deg); }
.g-cat { font-size: 10px; font-weight: 700; color: #aeb8c4; text-align: center; }
.g-label {
  position: absolute;
  left: 3px;
  top: 2px;
  font-size: 9px;
  color: #c8d2de;
  text-shadow: 0 1px 2px #000;
  pointer-events: none;
}
.g-qty { position: absolute; right: 3px; bottom: 2px; font-size: 10px; font-weight: 700; color: #f3c64f; pointer-events: none; }
.g-drop {
  position: absolute;
  right: 2px;
  top: 2px;
  width: 14px;
  height: 14px;
  border: none;
  border-radius: 2px;
  background: rgba(65, 32, 32, 0.85);
  color: #ff9c9c;
  font-size: 10px;
  cursor: pointer;
  opacity: 0;
  padding: 0;
}
.grid-item:hover .g-drop { opacity: 1; }
.take-all {
  background: linear-gradient(135deg, #ff7a00, #d95d00);
  color: #0b0d10;
  border: 1px solid rgba(255, 149, 41, 0.65);
  clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 0 100%);
  padding: 3px 10px;
  font-weight: 800;
  font-size: 11px;
  cursor: pointer;
  white-space: nowrap;
}
.hint-bar {
  font-size: 10px;
  color: #7d8794;
  text-align: center;
}
.loot-tooltip {
  position: fixed;
  z-index: 9999;
  min-width: 210px;
  max-width: 270px;
  padding: 8px 10px;
  background: rgba(11, 15, 20, 0.96);
  border: 1px solid #3c4b5c;
  border-left-width: 3px;
  border-radius: 6px;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.65);
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.tt-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.tt-name {
  font-size: 12px;
  font-weight: 800;
}
.tt-tier {
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
}
.tt-value-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 6px;
  background: rgba(243, 198, 79, 0.1);
  border-radius: 4px;
}
.tt-val-label {
  font-size: 11px;
  color: #aeb8c4;
}
.tt-val-num {
  font-size: 13px;
  font-weight: 800;
  color: #f3c64f;
  font-family: monospace;
}
.tt-sub-row {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: #8b98a6;
}
.tt-affixes {
  padding-top: 4px;
  border-top: 1px dashed #29333e;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.tt-affix-line {
  font-size: 10px;
  line-height: 1.35;
}
.grid-item.is-selected {
  outline: 2px solid #ff9f40;
  outline-offset: -1px;
  box-shadow: 0 0 12px rgba(255, 159, 64, 0.55);
  z-index: 4;
}
.touch-action-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  background: rgba(255, 122, 0, 0.12);
  border: 1px solid rgba(255, 140, 26, 0.45);
  border-left: 3px solid #ff8c1a;
  flex-wrap: wrap;
}
.ta-name {
  font-size: 11px;
  font-weight: 800;
  color: #ff9f40;
}
.ta-btns {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}
.ta-btn {
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 700;
  background: rgba(16, 22, 29, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.35);
  color: #e4ebf2;
  cursor: pointer;
}
.ta-btn.primary {
  background: rgba(46, 204, 113, 0.22);
  border-color: #2ecc71;
  color: #7ef7b2;
}
.ta-btn.danger {
  background: rgba(255, 59, 48, 0.18);
  border-color: rgba(255, 59, 48, 0.55);
  color: #ff8e88;
}

@media (max-height: 820px) {
  .operator-stage {
    height: 84px;
  }
  .paper-doll {
    transform: scale(0.92);
  }
  @keyframes dollBreath {
    0%, 100% { transform: scale(0.92) translateY(0); }
    50% { transform: scale(0.92, 0.95) translateY(-1px); }
  }
  .panel {
    padding: 8px 10px;
    gap: 5px;
  }
  .bag-section {
    padding: 4px 6px;
    gap: 3px;
  }
}

@media (max-height: 640px), (max-width: 1024px), (pointer: coarse) {
  .modal-backdrop {
    padding: 6px;
  }
  .inv-shell {
    max-height: calc(100dvh - 12px);
  }
  .inv-shell.has-container {
    width: min(760px, 98vw);
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .panel {
    max-height: calc(100dvh - 12px);
    padding: 7px 8px;
    gap: 5px;
    min-width: 0;
  }
  .panel h2 {
    font-size: 12px;
  }
  .bag-head,
  .hint-bar,
  .slot-title {
    font-size: 9px;
  }
  .slot-name {
    font-size: 10px;
  }
  .bag-grid-wrap,
  .container-grid-wrap {
    overflow: visible;
    max-width: 100%;
  }
  .g-drop {
    opacity: 0.85;
  }
}
</style>
