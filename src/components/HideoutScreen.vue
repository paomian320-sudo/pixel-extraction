<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue';
import ModeSelectModal from '@/components/ModeSelectModal.vue';
import TraderModal from '@/components/TraderModal.vue';
import { SHOW_DEV_TOOLS } from '@/config/featureFlags';
import SafeBoxUpgradeModal from '@/components/SafeBoxUpgradeModal.vue';
import ItemDetailCard from '@/components/ItemDetailCard.vue';
import WeaponUpgradeModal from '@/components/WeaponUpgradeModal.vue';
import OperatorRecruitModal from '@/components/OperatorRecruitModal.vue';

const ConfigSettingsModal = SHOW_DEV_TOOLS
  ? defineAsyncComponent(() => import('@/components/ConfigSettingsModal.vue'))
  : null;
const AdminPanelModal = defineAsyncComponent(() => import('@/components/AdminPanelModal.vue'));
import SquadPanel from '@/components/SquadPanel.vue';
import { useAuthStore } from '@/core/authStore';
import { useMultiplayerStore } from '@/core/multiplayerStore';
import {
  getEffSize,
  type GridContainerKind,
  useGameStore,
} from '@/core/gameStore';
import { getItemDef } from '@/data/items';
import { RARITY_CONFIG, RAID_COMBAT_CONFIG } from '@/config/gameConfig';
import { AFFIX_TIER_META, getHighestAffixTier } from '@/data/weaponAffixes';
import type { EquipSlot, InventoryItem } from '@/data/types';
import type { MapDocument } from '@/data/mapCatalog';
import type { TimeOfDayId } from '@/game/map/timeOfDay';
import { getUpgradePoints } from '@/systems/WeaponUpgradeSystem';

const vpSize = ref({
  w: typeof window !== 'undefined' ? window.innerWidth : 1280,
  h: typeof window !== 'undefined' ? window.innerHeight : 720,
});
function syncVpSize(): void {
  vpSize.value = { w: window.innerWidth, h: window.innerHeight };
}
const isCompactViewport = computed(() => vpSize.value.w <= 1280 || vpSize.value.h <= 800);
const leftColPx = computed(() => {
  if (props.gearOnly) return Math.min(304, Math.max(276, vpSize.value.w - 24));
  if (vpSize.value.w >= 1360 && vpSize.value.h > 820) return 490;
  if (vpSize.value.w >= 1180) return 430;
  return Math.max(240, Math.min(420, Math.floor(vpSize.value.w * 0.40)));
});
const carryCellPx = computed(() => {
  const totalCols = Math.max(7, store.pocketCols + store.safeCols);
  const sideReserve = props.gearOnly ? 68 : 54;
  const byWidth = Math.floor((leftColPx.value - sideReserve) / totalCols);
  // 同时根据屏幕高度自适应缩小口袋/安全箱/背包格子，保证整列一屏放得下无需滚动
  const hasBag = Boolean(store.loadout.backpack) && store.bagRows > 0;
  const totalRows = Math.max(store.pocketRows, store.safeRows) + (hasBag ? store.bagRows : 0);
  const stageReserve = vpSize.value.h <= 760 ? 236 : vpSize.value.h <= 860 ? 276 : 326;
  const chromeReserve = hasBag ? 210 : 175;
  const availGridH = Math.max(110, vpSize.value.h - stageReserve - chromeReserve);
  const byHeight = Math.floor(availGridH / Math.max(1, totalRows));
  return Math.max(20, Math.min(38, byWidth, byHeight));
});
const stashCellPx = computed(() => {
  const rightW = Math.max(220, vpSize.value.w - leftColPx.value - 92);
  return Math.max(19, Math.min(46, Math.floor(rightW / Math.max(1, store.stashCols))));
});
const props = defineProps<{ modalMode?: boolean; gearOnly?: boolean }>();
const emit = defineEmits<{
  'back-title': [];
  'open-editor': [];
  'close-modal': [];
  'play-tiled': [doc: MapDocument, timeOfDay: TimeOfDayId];
}>();
const auth = useAuthStore();
const mp = useMultiplayerStore();
const store = useGameStore();
const shopOpen = ref(false);
const showcaseOpen = ref(false);
const modeSelectOpen = ref(false);
const rightTab = ref<'stash' | 'safebox' | 'squad' | 'recruit'>('stash');
const squadNotice = ref('');
const configOpen = ref(false);
const adminOpen = ref(false);
const safeBoxModalOpen = ref(false);
const detailTarget = ref<{ location: GridContainerKind | 'equipped'; uid: string } | null>(null);
const upgradeTarget = ref<{ location: GridContainerKind | 'equipped'; uid: string } | null>(null);
const itemTooltip = ref<{ defId: string; quantity: number; x: number; y: number } | null>(null);
const contextMenu = ref<{
  location: GridContainerKind | 'equipped';
  uid: string;
  defId: string;
  quantity: number;
  x: number;
  y: number;
} | null>(null);

const tooltipDef = computed(() => (itemTooltip.value ? getItemDef(itemTooltip.value.defId) : null));
const tooltipMeta = computed(() => {
  const def = tooltipDef.value;
  if (!def) return null;
  const r = RARITY_CONFIG[def.rarity];
  const qty = itemTooltip.value?.quantity ?? 1;
  let stat = '';
  if (def.healAmount) stat = `+${def.healAmount} HP`;
  else if (def.armorLevel) stat = `${def.armorLevel}级护甲`;
  else if (def.category === 'weapon' && def.weaponStats) stat = `伤害 ${def.weaponStats.damage}`;
  else if (def.ammoLevel) stat = `${def.ammoLevel}级穿甲`;
  return {
    name: def.name,
    color: r.color,
    qty,
    stat,
    value: (def.baseValue * qty).toLocaleString(),
  };
});

const tooltipStyle = computed(() => {
  const t = itemTooltip.value;
  if (!t) return {};
  const vw = vpSize.value.w || 1280;
  const vh = vpSize.value.h || 720;
  const x = Math.min(vw - 184, t.x + 14);
  const y = Math.min(vh - 76, t.y + 14);
  return { left: `${Math.max(8, x)}px`, top: `${Math.max(8, y)}px` };
});

const contextDef = computed(() => (contextMenu.value ? getItemDef(contextMenu.value.defId) : null));
const contextCanUpgrade = computed(() => {
  const def = contextDef.value;
  return Boolean(def && def.category === 'weapon' && def.id !== 'weapon_knife' && def.weaponStats?.ballisticsKey);
});
const contextStyle = computed(() => {
  const m = contextMenu.value;
  if (!m) return {};
  const vw = vpSize.value.w || 1280;
  const vh = vpSize.value.h || 720;
  const x = Math.min(vw - 160, m.x + 6);
  const y = Math.min(vh - 220, m.y + 6);
  return { left: `${Math.max(8, x)}px`, top: `${Math.max(8, y)}px` };
});

function showItemTooltip(e: MouseEvent, defId: string, quantity = 1): void {
  if (contextMenu.value) return;
  itemTooltip.value = { defId, quantity, x: e.clientX, y: e.clientY };
}
function moveItemTooltip(e: MouseEvent): void {
  if (!itemTooltip.value) return;
  itemTooltip.value.x = e.clientX;
  itemTooltip.value.y = e.clientY;
}
function hideItemTooltip(): void {
  itemTooltip.value = null;
}

function openContextMenu(
  e: MouseEvent,
  location: GridContainerKind | 'equipped',
  uid: string,
  defId: string,
  quantity = 1
): void {
  hideItemTooltip();
  contextMenu.value = { location, uid, defId, quantity, x: e.clientX, y: e.clientY };
}
function closeContextMenu(): void {
  contextMenu.value = null;
}

function ctxOpenDetail(): void {
  if (!contextMenu.value) return;
  detailTarget.value = { location: contextMenu.value.location, uid: contextMenu.value.uid };
  closeContextMenu();
}
function ctxOpenUpgrade(): void {
  if (!contextMenu.value) return;
  upgradeTarget.value = { location: contextMenu.value.location, uid: contextMenu.value.uid };
  detailTarget.value = null;
  closeContextMenu();
}
function ctxEquip(): void {
  const m = contextMenu.value;
  if (!m || m.location === 'equipped' || !contextDef.value?.equipSlot) return;
  store.equipItemFromContainer(m.location, m.uid, contextDef.value.equipSlot);
  closeContextMenu();
}
function ctxUnequip(): void {
  const m = contextMenu.value;
  if (!m || m.location !== 'equipped') return;
  store.unequipSlot(m.uid as EquipSlot, 'stash');
  closeContextMenu();
}
function ctxTransfer(to: GridContainerKind): void {
  const m = contextMenu.value;
  if (!m || m.location === 'equipped') return;
  store.quickTransferItem(m.location, to, m.uid);
  closeContextMenu();
}
function ctxSell(): void {
  const m = contextMenu.value;
  if (!m || m.location === 'equipped') return;
  store.sellContainerItem(m.location, m.uid);
  closeContextMenu();
}
function ctxDrop(): void {
  const m = contextMenu.value;
  if (!m) return;
  if (m.location === 'equipped') store.dropEquippedSlot(m.uid as EquipSlot, true);
  else store.dropBackpackItem(m.uid, true);
  closeContextMenu();
}

function onSelectTiled(doc: MapDocument, timeOfDay: TimeOfDayId): void {
  modeSelectOpen.value = false;
  squadNotice.value = '';
  if (mp.currentRoom) {
    if (!mp.isHost) {
      squadNotice.value = '等待队长开启位面副本...';
      return;
    }
    mp.startRoom({ mapId: doc.id, timeOfDay });
    return;
  }
  mp.isMultiplayerRaid = false;
  emit('play-tiled', doc, timeOfDay);
}

function openItemDetail(location: GridContainerKind, item: InventoryItem): void {
  closeContextMenu();
  hideItemTooltip();
  detailTarget.value = { location, uid: item.uid };
}
function openEquippedDetail(slot: EquipSlot): void {
  closeContextMenu();
  hideItemTooltip();
  detailTarget.value = { location: 'equipped', uid: slot };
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

let stashClickTimer: number | null = null;
function handleStashClick(item: InventoryItem): void {
  if (Date.now() < suppressNextClickUntil) return;
  if (stashClickTimer !== null) {
    clearTimeout(stashClickTimer);
    stashClickTimer = null;
  }
  stashClickTimer = window.setTimeout(() => {
    stashClickTimer = null;
    openItemDetail('stash', item);
  }, 220);
}

function handleStashDblClick(item: InventoryItem): void {
  if (stashClickTimer !== null) {
    clearTimeout(stashClickTimer);
    stashClickTimer = null;
  }
  const def = getItemDef(item.defId);
  if (def.category === 'repair') {
    store.repairEquippedWithKit('stash', item.uid);
    return;
  }
  // 优先快速部署到随身口袋或背包；若均放不下，再退回到自动穿戴
  if (!store.quickDeployStashItem(item.uid)) {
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
const hoverGroundDrop = ref(false);
const hoverShop = ref(false);
const canDropToGround = computed(() => {
  if (!activeDrag.value) return false;
  return (
    activeDrag.value.source === 'slot' ||
    activeDrag.value.source === 'pocket' ||
    activeDrag.value.source === 'safe' ||
    activeDrag.value.source === 'bag'
  );
});
function onShellDragOver(e: DragEvent): void {
  if (!props.gearOnly || !canDropToGround.value) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  hoverGroundDrop.value = true;
}
function onDropToGround(e?: DragEvent): void {
  e?.preventDefault();
  hoverGroundDrop.value = false;
  if (!activeDrag.value) return;
  const src = activeDrag.value;
  if (src.source === 'slot') {
    store.dropEquippedSlot(src.slot, true);
  } else if (
    src.source === 'pocket' ||
    src.source === 'safe' ||
    src.source === 'bag'
  ) {
    store.dropBackpackItem(src.uid, true);
  }
  clearDrag();
}
const shopDragDefId = ref<string | null>(null);

function onShopBuyDragStart(defId: string): void {
  shopDragDefId.value = defId;
}
function onShopBuyDragEnd(): void {
  shopDragDefId.value = null;
  hoverGrid.value = null;
}
function onDragOverStash(e: DragEvent): void {
  if (shopDragDefId.value) {
    e.preventDefault();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const { w, h } = getEffSize(shopDragDefId.value, false);
    const gx = Math.round((e.clientX - rect.left - (w * stashCellPx.value) / 2) / stashCellPx.value);
    const gy = Math.round((e.clientY - rect.top - (h * stashCellPx.value) / 2) / stashCellPx.value);
    hoverGrid.value = {
      container: 'stash',
      x: Math.max(0, Math.min(Math.max(0, store.stashCols - w), gx)),
      y: Math.max(0, Math.min(Math.max(0, store.stashRows - h), gy)),
    };
    return;
  }
  onDragOverGrid(e, 'stash', store.stashCols, store.stashRows, stashCellPx.value);
}
function isShopPreviewValid(x: number, y: number): boolean {
  if (!shopDragDefId.value) return false;
  const def = getItemDef(shopDragDefId.value);
  if (store.roubles < def.baseValue) return false;
  return store.canPlaceInContainer('stash', shopDragDefId.value, x, y, false);
}
function onDropStashFromShop(e: DragEvent): void {
  const dropPos = hoverGrid.value?.container === 'stash' ? { x: hoverGrid.value.x, y: hoverGrid.value.y } : null;
  if (shopDragDefId.value) {
    const defId = shopDragDefId.value;
    shopDragDefId.value = null;
    hoverGrid.value = null;
    store.buyItem(defId, dropPos ?? {});
    return;
  }
  const raw = e.dataTransfer?.getData('text/plain') || '';
  if (raw.startsWith('shop:')) {
    hoverGrid.value = null;
    store.buyItem(raw.slice(5), dropPos ?? {});
    return;
  }
  onDropGrid('stash');
}
function onDropToShop(): void {
  hoverShop.value = false;
  if (activeDrag.value && activeDrag.value.source === 'stash') {
    store.sellStashItem(activeDrag.value.uid);
    clearDrag();
  }
}

function handleRotateKey(e: KeyboardEvent): void {
  if (e.key !== 'r' && e.key !== 'R') return;
  if (activeDrag.value) {
    activeDrag.value.rotated = !activeDrag.value.rotated;
  } else if (hoveredItem.value) {
    store.rotateItemInGrid(hoveredItem.value.container, hoveredItem.value.uid);
  }
}

// ── 移动端触控拖拽（PointerEvent 长按 150ms 触发，避免影响正常滚动） ──
const touchGhost = ref<{
  x: number;
  y: number;
  w: number;
  h: number;
  icon?: string;
  label: string;
} | null>(null);
let touchDragTimer: number | null = null;
let touchPending: {
  pointerId: number;
  startX: number;
  startY: number;
  source: GridContainerKind;
  item: InventoryItem;
  el: HTMLElement;
} | null = null;
let touchDragActive = false;
let suppressNextClickUntil = 0;

function onTouchItemDown(e: PointerEvent, source: GridContainerKind, item: InventoryItem): void {
  if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
  const el = e.currentTarget as HTMLElement;
  touchPending = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    source,
    item,
    el,
  };
  touchDragActive = false;
  if (touchDragTimer !== null) clearTimeout(touchDragTimer);
  touchDragTimer = window.setTimeout(() => {
    touchDragTimer = null;
    if (!touchPending) return;
    touchDragActive = true;
    const p = touchPending;
    const cellPx = p.source === 'stash' ? stashCellPx.value : carryCellPx.value;
    const def = getItemDef(p.item.defId);
    const eff = getEffSize(p.item.defId, Boolean(p.item.rotated));
    activeDrag.value = {
      source: p.source,
      uid: p.item.uid,
      defId: p.item.defId,
      rotated: Boolean(p.item.rotated),
      grabX: (eff.w * cellPx) / 2,
      grabY: (eff.h * cellPx) / 2,
      cellPx,
    };
    touchGhost.value = {
      x: p.startX,
      y: p.startY,
      w: Math.max(40, eff.w * carryCellPx.value),
      h: Math.max(40, eff.h * carryCellPx.value),
      icon: def.icon,
      label: def.shortName,
    };
    updateTouchDropTarget(p.startX, p.startY);
  }, 150);
}

function updateTouchDropTarget(clientX: number, clientY: number): void {
  if (!activeDrag.value) return;
  if (touchGhost.value) {
    touchGhost.value.x = clientX;
    touchGhost.value.y = clientY;
  }
  const els = document.elementsFromPoint(clientX, clientY);
  let foundGrid: HTMLElement | null = null;
  let foundSlot: HTMLElement | null = null;
  let foundShop = false;
  for (const el of els) {
    if (!foundGrid && el instanceof HTMLElement && el.dataset.dropGrid) {
      foundGrid = el;
    }
    if (!foundSlot && el instanceof HTMLElement && el.dataset.dropSlot) {
      foundSlot = el;
    }
    if (!foundShop && el instanceof HTMLElement && el.dataset.dropShop) {
      foundShop = true;
    }
  }
  hoverShop.value = foundShop && shopOpen.value && activeDrag.value.source === 'stash';
  if (foundShop && shopOpen.value && activeDrag.value.source === 'stash') {
    hoverGrid.value = null;
    hoverSlot.value = null;
  } else if (foundGrid) {
    const container = foundGrid.dataset.dropGrid as GridContainerKind;
    const cols =
      container === 'stash'
        ? store.stashCols
        : container === 'pocket'
          ? store.pocketCols
          : container === 'safe'
            ? store.safeCols
            : store.bagCols;
    const rows =
      container === 'stash'
        ? store.stashRows
        : container === 'pocket'
          ? store.pocketRows
          : container === 'safe'
            ? store.safeRows
            : store.bagRows;
    const cellPx = container === 'stash' ? stashCellPx.value : carryCellPx.value;
    const rect = foundGrid.getBoundingClientRect();
    const { w, h } = getEffSize(activeDrag.value.defId, activeDrag.value.rotated);
    const gx = Math.round((clientX - rect.left - (w * cellPx) / 2) / cellPx);
    const gy = Math.round((clientY - rect.top - (h * cellPx) / 2) / cellPx);
    hoverGrid.value = {
      container,
      x: Math.max(0, Math.min(Math.max(0, cols - w), gx)),
      y: Math.max(0, Math.min(Math.max(0, rows - h), gy)),
    };
    hoverSlot.value = null;
  } else if (foundSlot) {
    hoverGrid.value = null;
    hoverSlot.value = foundSlot.dataset.dropSlot as EquipSlot;
  } else {
    hoverGrid.value = null;
    hoverSlot.value = null;
  }
}

function onGlobalTouchPointerMove(e: PointerEvent): void {
  if (!touchPending || e.pointerId !== touchPending.pointerId) return;
  if (!touchDragActive) {
    // 长按阈值前大幅滑动：取消拖拽，保留正常滚动体验
    if (Math.hypot(e.clientX - touchPending.startX, e.clientY - touchPending.startY) > 10) {
      if (touchDragTimer !== null) {
        clearTimeout(touchDragTimer);
        touchDragTimer = null;
      }
      touchPending = null;
    }
    return;
  }
  e.preventDefault();
  updateTouchDropTarget(e.clientX, e.clientY);
}

function onGlobalTouchPointerUp(e: PointerEvent): void {
  if (!touchPending || e.pointerId !== touchPending.pointerId) return;
  if (touchDragTimer !== null) {
    clearTimeout(touchDragTimer);
    touchDragTimer = null;
  }
  if (touchDragActive && activeDrag.value) {
    suppressNextClickUntil = Date.now() + 260;
    if (hoverShop.value && shopOpen.value && activeDrag.value.source === 'stash') {
      onDropToShop();
    } else if (hoverGrid.value) {
      onDropGrid(hoverGrid.value.container);
    } else if (hoverSlot.value) {
      onDropSlot(hoverSlot.value);
    } else {
      clearDrag();
    }
  }
  hoverShop.value = false;
  touchPending = null;
  touchDragActive = false;
  touchGhost.value = null;
}

onMounted(() => {
  window.addEventListener('keydown', handleRotateKey);
  window.addEventListener('pointermove', onGlobalTouchPointerMove, { passive: false });
  window.addEventListener('pointerup', onGlobalTouchPointerUp);
  window.addEventListener('pointercancel', onGlobalTouchPointerUp);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleRotateKey);
  window.removeEventListener('pointermove', onGlobalTouchPointerMove);
  window.removeEventListener('pointerup', onGlobalTouchPointerUp);
  window.removeEventListener('pointercancel', onGlobalTouchPointerUp);
  if (touchDragTimer !== null) clearTimeout(touchDragTimer);
});

function isGridPreviewValid(container: GridContainerKind, x: number, y: number): boolean {
  if (!activeDrag.value) return false;
  if (activeDrag.value.source === 'slot' && container === 'bag' && activeDrag.value.slot === 'backpack') {
    return false;
  }
  const ignoreUid = activeDrag.value.source === container ? activeDrag.value.uid : undefined;
  if (store.canPlaceInContainer(
    container,
    activeDrag.value.defId,
    x,
    y,
    activeDrag.value.rotated,
    ignoreUid
  )) {
    return true;
  }
  const dstList =
    container === 'stash'
      ? store.stash
      : container === 'pocket'
        ? store.pockets
        : container === 'safe'
          ? store.safeBox
          : store.raidBackpack;
  const { w: iw, h: ih } = getEffSize(activeDrag.value.defId, activeDrag.value.rotated);
  const def = getItemDef(activeDrag.value.defId);
  // 同容器或跨容器：拖到同类型未满堆叠的物品（如子弹）上时显示绿色可合并预览
  if (def.maxStack > 1) {
    const canMerge = dstList.some((other) => {
      if (other.uid === ignoreUid) return false;
      if (other.defId !== activeDrag.value!.defId || other.quantity >= def.maxStack) return false;
      const { w: ow, h: oh } = getEffSize(other.defId, Boolean(other.rotated));
      const ox = other.gridX ?? 0;
      const oy = other.gridY ?? 0;
      return !(x + iw <= ox || ox + ow <= x || y + ih <= oy || oy + oh <= y);
    });
    if (canMerge) return true;
  }
  // 跨容器拖拽：若目标格仅重叠 1 个物品且可互换，预览显示为绿色有效框
  if (activeDrag.value.source !== 'slot' && activeDrag.value.source !== container) {
    const blockers = dstList.filter((other) => {
      const { w: ow, h: oh } = getEffSize(other.defId, Boolean(other.rotated));
      const ox = other.gridX ?? 0;
      const oy = other.gridY ?? 0;
      return !(x + iw <= ox || ox + ow <= x || y + ih <= oy || oy + oh <= y);
    });
    return blockers.length === 1;
  }
  return false;
}

function onDragStartGridItem(e: DragEvent, source: GridContainerKind, item: InventoryItem): void {
  const el = e.currentTarget as HTMLElement;
  const rect = el.getBoundingClientRect();
  const cellPx = source === 'stash' ? stashCellPx.value : carryCellPx.value;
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
    grabX: (def.gridW * stashCellPx.value) / 2,
    grabY: (def.gridH * stashCellPx.value) / 2,
    cellPx: stashCellPx.value,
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
  hoverGroundDrop.value = false;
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

onMounted(() => {
  window.addEventListener('resize', syncVpSize);
});
onUnmounted(() => {
  window.removeEventListener('resize', syncVpSize);
});
</script>

<template>
  <div
    class="hideout-shell"
    :class="{ 'is-modal-mode': props.modalMode, 'is-gear-only': props.gearOnly }"
    @click.self="props.gearOnly && emit('close-modal')"
    @dragover="onShellDragOver"
    @dragleave.self="hoverGroundDrop = false"
    @drop="props.gearOnly && canDropToGround && onDropToGround($event)"
  >
    <div
      v-if="props.gearOnly && canDropToGround"
      class="ground-drop-zone"
      :class="{ 'is-hover': hoverGroundDrop }"
      @dragover="onShellDragOver"
      @dragleave.self="hoverGroundDrop = false"
      @drop.stop="onDropToGround($event)"
    >
      <div class="ground-drop-hint">
        <span class="drop-icon">⬇</span>
        <span>松开丢弃到地面</span>
      </div>
    </div>
    <div v-if="store.miaNotice" class="mia-banner">
      <span>{{ store.miaNotice }}</span>
      <button type="button" class="mia-close" @click="store.dismissMiaNotice()">知道了</button>
    </div>

    <div v-if="squadNotice || mp.errorMsg" class="mia-banner">
      <span>{{ squadNotice || mp.errorMsg }}</span>
      <button type="button" class="mia-close" @click="squadNotice = ''; mp.errorMsg = ''">知道了</button>
    </div>

    <div v-if="mp.incomingInvites.length > 0 && rightTab !== 'squad'" class="mia-banner" style="background: rgba(255, 140, 26, 0.16); border-color: #ff8c1a; color: #ffd49e;">
      <span><strong>{{ mp.incomingInvites[0].fromUsername }}</strong> 邀请你加入好友小队 [{{ mp.incomingInvites[0].squadCode }}]</span>
      <div style="display: flex; gap: 6px;">
        <button type="button" class="mia-close" style="border-color: #2ecc71; color: #5ef29d;" @click="mp.acceptInvite(mp.incomingInvites[0].squadCode); rightTab = 'squad'">接受</button>
        <button type="button" class="mia-close" @click="mp.declineInvite(mp.incomingInvites[0].squadCode, mp.incomingInvites[0].fromUserId)">拒绝</button>
      </div>
    </div>

    <header class="topbar">
      <div class="brand">
        <span v-if="!props.modalMode" class="tag" style="cursor: pointer" title="返回标题页" @click="emit('back-title')">
          返回标题
        </span>
        <h1>{{ props.gearOnly ? '个人装备 // GEAR' : props.modalMode ? '特勤整备仓库 // STASH' : '无限地牢 // 特勤整备仓库' }}</h1>
      </div>
      <div class="topbar-right">
        <button v-if="!props.modalMode && auth.isAdmin" class="hideout-action-btn" style="border-color: rgba(243,198,79,0.55); color: #f3c64f;" @click="adminOpen = true">
          管理员后台
        </button>
        <button v-if="!props.modalMode && SHOW_DEV_TOOLS && auth.isAdmin" class="hideout-action-btn" @click="configOpen = true">
          配置设置
        </button>
        <button v-if="!props.modalMode && SHOW_DEV_TOOLS && auth.isAdmin" class="hideout-action-btn" @click="emit('open-editor')">
          地图编辑器
        </button>
        <button v-if="!props.modalMode" class="shop-open-btn" @click="shopOpen = !shopOpen">
          {{ shopOpen ? '返回角色整备' : '黑市军火商 // 商店' }}
        </button>
        <div class="currency-box">
          <span class="label">金币余额</span>
          <span class="value">{{ store.roubles.toLocaleString() }}</span>
          <span class="label muted">仓库 {{ store.stashValue.toLocaleString() }}</span>
        </div>
        <button v-if="props.modalMode && !props.gearOnly" class="hideout-action-btn" style="border-color: #ef4444; color: #fca5a5;" @click="emit('close-modal')">
          [ESC] 返回安全屋
        </button>
      </div>
    </header>

    <main
      class="hideout-two-col"
      :class="{ 'is-single-col': props.gearOnly }"
      :style="props.gearOnly ? { gridTemplateColumns: 'minmax(0, 1fr)' } : isCompactViewport && vpSize.w > 640 ? { gridTemplateColumns: `${leftColPx}px minmax(0, 1fr)` } : undefined"
    >
      <!-- Left: Operator Panel OR Embedded Black Market Shop (drag in to sell, drag out to buy) -->
      <section
        class="panel operator-panel"
        :class="{ 'shop-mode': shopOpen }"
        @dragover="shopOpen && activeDrag?.source === 'stash' && (($event.preventDefault()), (hoverShop = true))"
        @dragleave="hoverShop = false"
        @drop.prevent="shopOpen && onDropToShop()"
      >
        <TraderModal
          v-if="shopOpen"
          embedded
          :sell-hover="hoverShop && activeDrag?.source === 'stash'"
          @close="shopOpen = false"
          @buy-drag-start="onShopBuyDragStart"
          @buy-drag-end="onShopBuyDragEnd"
        />
        <template v-else>
        <div class="panel-header">
          <h2>角色整备</h2>
          <span class="armor-badge">
            {{ store.maxArmorLevel > 0 ? `Lv.${store.maxArmorLevel}` : '无护甲' }}
          </span>
        </div>

        <!-- 统一干员展示框：内部上方护甲/血量条，中间放大人物，两侧浮动包裹4个装备槽 -->
        <div
          class="operator-stage unified-stage"
          :class="{
            'drop-ok': hoverCharacter && canDropOnCharacter,
            'drop-bad': hoverCharacter && activeDrag && !canDropOnCharacter,
          }"
          @dragover.prevent="hoverCharacter = true"
          @dragleave="hoverCharacter = false"
          @drop.prevent.stop="onDropCharacter"
        >
          <!-- 顶部：《全境封锁 1》风格：每 25 点 1 格，纯色无渐变 -->
          <div class="div-vitals">
            <div class="dv-row">
              <span class="dv-lbl arm">ARM</span>
              <div class="dv-segs">
                <div
                  v-for="i in Math.max(1, Math.ceil(Math.max(100, store.totalMaxArmorBonus) / 25))"
                  :key="`a-${i}`"
                  class="dv-seg arm"
                >
                  <div
                    class="dv-seg-fill arm"
                    :style="{
                      width: `${Math.max(0, Math.min(100, ((store.totalArmorBonus - (i - 1) * 25) / 25) * 100))}%`,
                    }"
                  ></div>
                </div>
              </div>
              <span class="dv-num arm">{{ store.totalArmorBonus }}</span>
            </div>
            <div class="dv-row">
              <span class="dv-lbl hp">HP</span>
              <div class="dv-segs">
                <div
                  v-for="i in Math.max(1, Math.ceil(RAID_COMBAT_CONFIG.playerMaxHp / 25))"
                  :key="`h-${i}`"
                  class="dv-seg hp"
                >
                  <div
                    class="dv-seg-fill hp"
                    :style="{
                      width: `${Math.max(0, Math.min(100, ((RAID_COMBAT_CONFIG.playerMaxHp - (i - 1) * 25) / 25) * 100))}%`,
                    }"
                  ></div>
                </div>
              </div>
              <span class="dv-num hp">{{ RAID_COMBAT_CONFIG.playerMaxHp }}</span>
            </div>
          </div>

          <!-- 中间主体：左（头盔/背包） | 干员模型 | 右（护甲/主武器） -->
          <div class="stage-body">
            <div class="pd-side-col">
              <div
                class="slot-card pd-slot"
                :class="{
                  'drop-ok': hoverSlot === 'head' && canDropOnSlot('head'),
                  'drop-bad': hoverSlot === 'head' && activeDrag && !canDropOnSlot('head'),
                  'is-clickable': Boolean(equippedHead),
                }"
                :draggable="Boolean(equippedHead)"
                :title="equippedHead ? '单击查看详情 · 双击卸下' : '拖入头盔装备'"
                @click.stop="equippedHead && openEquippedDetail('head')"
                @dblclick.stop="equippedHead && store.unequipSlot('head')"
                @mouseenter="equippedHead && showItemTooltip($event, equippedHead.id, 1)"
                @mousemove="moveItemTooltip($event)"
                @mouseleave="hideItemTooltip"
                @contextmenu.prevent.stop="equippedHead && openContextMenu($event, 'equipped', 'head', equippedHead.id, 1)"
                @dragstart="onDragStartSlot($event, 'head', store.loadout.head)"
                @dragend="clearDrag"
                @dragover.prevent.stop="hoverSlot = 'head'"
                @dragleave="hoverSlot = null"
                @drop.prevent.stop="onDropSlot('head')"
              >
                <div class="pd-slot-head">
                  <span class="slot-title">头盔</span>
                </div>
                <div class="slot-icon-box pd-icon">
                  <img v-if="equippedHead?.icon" :src="equippedHead.icon" class="pixel-art slot-img" />
                  <span v-else class="slot-empty">+</span>
                </div>
                <div class="slot-name pd-name" :class="{ empty: !equippedHead }">
                  {{ equippedHead ? equippedHead.shortName : '未装备' }}
                </div>
                <div
                  v-if="equippedHead && store.loadout.headAffixes?.length"
                  class="slot-affix-tag pd-affix"
                  :style="{
                    color: AFFIX_TIER_META[getHighestAffixTier(store.loadout.headAffixes) ?? 'white'].color,
                  }"
                >◆{{ store.loadout.headAffixes.length }}词条</div>
              </div>

              <div
                class="slot-card pd-slot"
                :class="{
                  'drop-ok': hoverSlot === 'backpack' && canDropOnSlot('backpack'),
                  'drop-bad': hoverSlot === 'backpack' && activeDrag && !canDropOnSlot('backpack'),
                  'is-clickable': Boolean(equippedBag),
                }"
                :draggable="Boolean(equippedBag)"
                :title="equippedBag ? '单击查看详情 · 双击卸下' : '拖入背包装备'"
                @click.stop="equippedBag && openEquippedDetail('backpack')"
                @dblclick.stop="equippedBag && store.unequipSlot('backpack')"
                @mouseenter="equippedBag && showItemTooltip($event, equippedBag.id, 1)"
                @mousemove="moveItemTooltip($event)"
                @mouseleave="hideItemTooltip"
                @contextmenu.prevent.stop="equippedBag && openContextMenu($event, 'equipped', 'backpack', equippedBag.id, 1)"
                @dragstart="onDragStartSlot($event, 'backpack', store.loadout.backpack)"
                @dragend="clearDrag"
                @dragover.prevent.stop="hoverSlot = 'backpack'"
                @dragleave="hoverSlot = null"
                @drop.prevent.stop="onDropSlot('backpack')"
              >
                <div class="pd-slot-head">
                  <span class="slot-title">背包</span>
                </div>
                <div class="slot-icon-box pd-icon">
                  <img v-if="equippedBag?.icon" :src="equippedBag.icon" class="pixel-art slot-img" />
                  <span v-else class="slot-empty">+</span>
                </div>
                <div class="slot-name pd-name" :class="{ empty: !equippedBag }">
                  {{ equippedBag ? equippedBag.shortName : '未装备' }}
                </div>
              </div>
            </div>

            <div class="stage-doll-center">
              <div class="paper-doll">
                <img
                  v-if="equippedBag?.rigVisual"
                  :src="GEAR_OVERLAY_SRC[equippedBag.rigVisual.textureKey]"
                  class="doll-bag pixel-art"
                />
                <div
                  class="doll-base pixel-art"
                  :style="{
                    backgroundImage: `url('${store.activeOperatorDef.standSrc ?? store.activeOperatorDef.sheetSrc}')`,
                    backgroundSize: store.activeOperatorDef.standSrc ? 'contain' : '384px 96px',
                    backgroundRepeat: 'no-repeat',
                    backgroundPosition: 'center center',
                  }"
                ></div>
                <img
                  v-if="equippedBody?.rigVisual && !store.activeOperatorDef.standSrc"
                  :src="GEAR_OVERLAY_SRC[equippedBody.rigVisual.textureKey]"
                  class="doll-layer pixel-art"
                />
                <img
                  v-if="equippedHead?.rigVisual && !store.activeOperatorDef.standSrc"
                  :src="GEAR_OVERLAY_SRC[equippedHead.rigVisual.textureKey]"
                  class="doll-layer doll-head pixel-art"
                />
                <img
                  v-if="equippedWeapon?.icon"
                  :src="equippedWeapon.icon"
                  class="doll-weapon pixel-art"
                  :class="{ 'is-knife': equippedWeapon.id === 'weapon_knife' }"
                  :style="equippedWeapon.id === 'weapon_knife' ? undefined : dollWeaponStyle"
                />
              </div>
              <span class="stage-op-tag">{{ store.activeOperatorDef.name }}</span>
            </div>

            <div class="pd-side-col">
              <div
                class="slot-card pd-slot"
                :class="{
                  'drop-ok': hoverSlot === 'body' && canDropOnSlot('body'),
                  'drop-bad': hoverSlot === 'body' && activeDrag && !canDropOnSlot('body'),
                  'is-clickable': Boolean(equippedBody),
                }"
                :draggable="Boolean(equippedBody)"
                :title="equippedBody ? '单击查看详情 · 双击卸下' : '拖入护甲装备'"
                @click.stop="equippedBody && openEquippedDetail('body')"
                @dblclick.stop="equippedBody && store.unequipSlot('body')"
                @mouseenter="equippedBody && showItemTooltip($event, equippedBody.id, 1)"
                @mousemove="moveItemTooltip($event)"
                @mouseleave="hideItemTooltip"
                @contextmenu.prevent.stop="equippedBody && openContextMenu($event, 'equipped', 'body', equippedBody.id, 1)"
                @dragstart="onDragStartSlot($event, 'body', store.loadout.body)"
                @dragend="clearDrag"
                @dragover.prevent.stop="hoverSlot = 'body'"
                @dragleave="hoverSlot = null"
                @drop.prevent.stop="onDropSlot('body')"
              >
                <div class="pd-slot-head">
                  <span class="slot-title">护甲</span>
                </div>
                <div class="slot-icon-box pd-icon">
                  <img v-if="equippedBody?.icon" :src="equippedBody.icon" class="pixel-art slot-img" />
                  <span v-else class="slot-empty">+</span>
                </div>
                <div class="slot-name pd-name" :class="{ empty: !equippedBody }">
                  {{ equippedBody ? equippedBody.shortName : '未装备' }}
                </div>
                <div
                  v-if="equippedBody && store.loadout.bodyAffixes?.length"
                  class="slot-affix-tag pd-affix"
                  :style="{
                    color: AFFIX_TIER_META[getHighestAffixTier(store.loadout.bodyAffixes) ?? 'white'].color,
                  }"
                >◆{{ store.loadout.bodyAffixes.length }}词条</div>
              </div>

              <div
                class="slot-card pd-slot"
                :class="{
                  'drop-ok': hoverSlot === 'weapon' && canDropOnSlot('weapon'),
                  'drop-bad': hoverSlot === 'weapon' && activeDrag && !canDropOnSlot('weapon'),
                  'is-clickable': Boolean(equippedWeapon),
                  'is-broken': Boolean(store.loadout.weaponDurability && store.loadout.weaponDurability.current <= 0),
                }"
                :draggable="Boolean(equippedWeapon)"
                :title="equippedWeapon ? '单击查看详情 · 双击卸下' : '拖入武器装备'"
                @click.stop="equippedWeapon && openEquippedDetail('weapon')"
                @dblclick.stop="equippedWeapon && store.unequipSlot('weapon')"
                @mouseenter="equippedWeapon && showItemTooltip($event, equippedWeapon.id, 1)"
                @mousemove="moveItemTooltip($event)"
                @mouseleave="hideItemTooltip"
                @contextmenu.prevent.stop="equippedWeapon && openContextMenu($event, 'equipped', 'weapon', equippedWeapon.id, 1)"
                @dragstart="onDragStartSlot($event, 'weapon', store.loadout.weapon)"
                @dragend="clearDrag"
                @dragover.prevent.stop="hoverSlot = 'weapon'"
                @dragleave="hoverSlot = null"
                @drop.prevent.stop="onDropSlot('weapon')"
              >
                <div class="pd-slot-head">
                  <span class="slot-title">主武器</span>
                </div>
                <div class="slot-icon-box pd-icon">
                  <img
                    v-if="equippedWeapon?.icon"
                    :src="equippedWeapon.icon"
                    class="pixel-art slot-img"
                  />
                  <span v-else class="slot-empty">+</span>
                </div>
                <div class="slot-name pd-name" :class="{ empty: !equippedWeapon }">
                  {{ equippedWeapon ? equippedWeapon.shortName : '未装备' }}
                  <span
                    v-if="equippedWeapon && getUpgradePoints(store.loadout.weaponUpgrade) > 0"
                    class="slot-mod-tag"
                  >+{{ getUpgradePoints(store.loadout.weaponUpgrade) }}</span>
                </div>
                <div
                  v-if="equippedWeapon && store.loadout.weaponAffixes?.length"
                  class="slot-affix-tag pd-affix"
                  :style="{
                    color: AFFIX_TIER_META[getHighestAffixTier(store.loadout.weaponAffixes) ?? 'white'].color,
                  }"
                >◆{{ store.loadout.weaponAffixes.length }}词条</div>
                <div
                  v-if="equippedWeapon && store.loadout.weaponDurability"
                  style="width:100%;margin-top:3px;display:flex;flex-direction:column;gap:2px;"
                >
                  <div style="height:4px;border-radius:2px;background:rgba(0,0,0,0.45);overflow:hidden;">
                    <div
                      :style="{
                        height: '100%',
                        width: `${Math.max(0, Math.min(100, (store.loadout.weaponDurability.current / Math.max(1, store.loadout.weaponDurability.max)) * 100))}%`,
                        background:
                          store.loadout.weaponDurability.current <= 0
                            ? '#ff4d4f'
                            : store.loadout.weaponDurability.current / store.loadout.weaponDurability.max <= 0.2
                            ? '#ff7875'
                            : '#38e29d',
                      }"
                    ></div>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;font-family:monospace;">
                    <span :style="{ color: store.loadout.weaponDurability.current <= 0 ? '#ff6b6b' : '#9ab0c4' }">
                      {{ store.loadout.weaponDurability.current <= 0 ? '损坏(伤=1)' : `${store.loadout.weaponDurability.current}/${store.loadout.weaponDurability.max}` }}
                    </span>
                    <button
                      v-if="store.loadout.weaponDurability.current < store.loadout.weaponDurability.max"
                      type="button"
                      style="padding:1px 5px;font-size:10px;border-radius:3px;border:1px solid rgba(255,159,64,0.55);background:rgba(255,159,64,0.16);color:#ffd099;cursor:pointer;"
                      @click.stop="store.repairEquippedMeleeWeapon()"
                    >
                      维修
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <span v-if="hoverCharacter && canDropOnCharacter" class="stage-hint">松开即可穿戴装备</span>
        </div>

        <!-- 5x1 Pockets + 2x2 Safe Box -->
        <div class="carry-split">
          <div class="bag-section flex-1 pocket-panel">
            <div class="bag-head">
              <span class="safe-lbl">随身口袋 (5×1)</span>
            </div>
            <div class="bag-grid-wrap">
              <div
                class="bag-grid"
                data-drop-grid="pocket"
                :style="{
                  width: `${store.pocketCols * carryCellPx}px`,
                  height: `${store.pocketRows * carryCellPx}px`,
                  gridTemplateColumns: `repeat(${store.pocketCols}, ${carryCellPx}px)`,
                  gridTemplateRows: `repeat(${store.pocketRows}, ${carryCellPx}px)`,
                }"
                @dragover="onDragOverGrid($event, 'pocket', store.pocketCols, store.pocketRows, carryCellPx)"
                @dragleave="hoverGrid = null"
                @drop.prevent="onDropGrid('pocket')"
              >
                <div v-for="idx in store.pocketCols * store.pocketRows" :key="idx" class="bag-cell"></div>
                <div
                  v-if="activeDrag && hoverGrid?.container === 'pocket'"
                  class="drop-preview"
                  :class="isGridPreviewValid('pocket', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'"
                  :style="previewRectStyle(hoverGrid.x, hoverGrid.y, activeDrag.defId, carryCellPx, activeDrag.rotated)"
                ></div>
                <div
                  v-for="item in store.pockets"
                  :key="item.uid"
                  class="grid-item"
                  :class="`rarity-${getItemDef(item.defId).rarity}`"
                  :style="gridItemStyle(item, carryCellPx)"
                  draggable="true"
                  @mouseenter="hoveredItem = { container: 'pocket', uid: item.uid }; showItemTooltip($event, item.defId, item.quantity)"
                  @mousemove="moveItemTooltip($event)"
                  @mouseleave="hoveredItem = null; hideItemTooltip()"
                  @contextmenu.prevent.stop="openContextMenu($event, 'pocket', item.uid, item.defId, item.quantity)"
                  @click="Date.now() >= suppressNextClickUntil && openItemDetail('pocket', item)"
                  @pointerdown="onTouchItemDown($event, 'pocket', item)"
                  @dragstart="hideItemTooltip(); closeContextMenu(); onDragStartGridItem($event, 'pocket', item)"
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
                data-drop-grid="safe"
                :style="{
                  width: `${store.safeCols * carryCellPx}px`,
                  height: `${store.safeRows * carryCellPx}px`,
                  gridTemplateColumns: `repeat(${store.safeCols}, ${carryCellPx}px)`,
                  gridTemplateRows: `repeat(${store.safeRows}, ${carryCellPx}px)`,
                }"
                @dragover="onDragOverGrid($event, 'safe', store.safeCols, store.safeRows, carryCellPx)"
                @dragleave="hoverGrid = null"
                @drop.prevent="onDropGrid('safe')"
              >
                <div v-for="idx in store.safeCols * store.safeRows" :key="idx" class="bag-cell"></div>
                <div
                  v-if="activeDrag && hoverGrid?.container === 'safe'"
                  class="drop-preview"
                  :class="isGridPreviewValid('safe', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'"
                  :style="previewRectStyle(hoverGrid.x, hoverGrid.y, activeDrag.defId, carryCellPx, activeDrag.rotated)"
                ></div>
                <div
                  v-for="item in store.safeBox"
                  :key="item.uid"
                  class="grid-item"
                  :class="`rarity-${getItemDef(item.defId).rarity}`"
                  :style="gridItemStyle(item, carryCellPx)"
                  draggable="true"
                  @mouseenter="hoveredItem = { container: 'safe', uid: item.uid }; showItemTooltip($event, item.defId, item.quantity)"
                  @mousemove="moveItemTooltip($event)"
                  @mouseleave="hoveredItem = null; hideItemTooltip()"
                  @contextmenu.prevent.stop="openContextMenu($event, 'safe', item.uid, item.defId, item.quantity)"
                  @click="Date.now() >= suppressNextClickUntil && openItemDetail('safe', item)"
                  @pointerdown="onTouchItemDown($event, 'safe', item)"
                  @dragstart="hideItemTooltip(); closeContextMenu(); onDragStartGridItem($event, 'safe', item)"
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
          </div>
          <div class="bag-grid-wrap">
            <div
              class="bag-grid"
              data-drop-grid="bag"
              :style="{
                width: `${store.bagCols * carryCellPx}px`,
                height: `${store.bagRows * carryCellPx}px`,
                gridTemplateColumns: `repeat(${store.bagCols}, ${carryCellPx}px)`,
                gridTemplateRows: `repeat(${store.bagRows}, ${carryCellPx}px)`,
              }"
              @dragover="onDragOverGrid($event, 'bag', store.bagCols, store.bagRows, carryCellPx)"
              @dragleave="hoverGrid = null"
              @drop.prevent="onDropGrid('bag')"
            >
              <div v-for="idx in store.bagCols * store.bagRows" :key="idx" class="bag-cell"></div>
              <div
                v-if="activeDrag && hoverGrid?.container === 'bag'"
                class="drop-preview"
                :class="isGridPreviewValid('bag', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'"
                :style="previewRectStyle(hoverGrid.x, hoverGrid.y, activeDrag.defId, carryCellPx, activeDrag.rotated)"
              ></div>
              <div
                v-for="item in store.raidBackpack"
                :key="item.uid"
                class="grid-item"
                :class="`rarity-${getItemDef(item.defId).rarity}`"
                :style="gridItemStyle(item, carryCellPx)"
                draggable="true"
                @mouseenter="hoveredItem = { container: 'bag', uid: item.uid }; showItemTooltip($event, item.defId, item.quantity)"
                @mousemove="moveItemTooltip($event)"
                @mouseleave="hoveredItem = null; hideItemTooltip()"
                @contextmenu.prevent.stop="openContextMenu($event, 'bag', item.uid, item.defId, item.quantity)"
                @click="Date.now() >= suppressNextClickUntil && openItemDetail('bag', item)"
                @pointerdown="onTouchItemDown($event, 'bag', item)"
                @dragstart="hideItemTooltip(); closeContextMenu(); onDragStartGridItem($event, 'bag', item)"
                @dragend="clearDrag"
              >
                <img v-if="getItemDef(item.defId).icon" :src="getItemDef(item.defId).icon" class="pixel-art g-icon" />
                <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
                <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
              </div>
            </div>
          </div>
        </div>

        <button v-if="!props.gearOnly && !props.modalMode" class="deploy-btn" @click="modeSelectOpen = true">
          {{
            mp.currentRoom
              ? mp.isHost
                ? `DEPLOY // 小队出发 (${mp.currentRoom.members.length}/4)`
                : `等待队长出发 (${mp.currentRoom.members.length}/4)`
              : 'DEPLOY // 选择模式出发'
          }}
        </button>
        </template>
      </section>

      <!-- Right: Tabbed Panel (仓库 / 好友组队 / 异世界专精) -->
      <section v-if="!props.gearOnly" class="panel stash-panel">
        <template v-if="rightTab === 'stash'">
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
            data-drop-grid="stash"
            :style="{
              width: `${store.stashCols * stashCellPx}px`,
              height: `${store.stashRows * stashCellPx}px`,
              gridTemplateColumns: `repeat(${store.stashCols}, ${stashCellPx}px)`,
              gridTemplateRows: `repeat(${store.stashRows}, ${stashCellPx}px)`,
            }"
            @dragover="onDragOverStash($event)"
            @dragleave="hoverGrid = null"
            @drop.prevent="onDropStashFromShop($event)"
          >
            <div v-for="idx in store.stashCols * store.stashRows" :key="idx" class="grid-cell"></div>

            <div
              v-if="(activeDrag || shopDragDefId) && hoverGrid?.container === 'stash'"
              class="drop-preview"
              :class="
                shopDragDefId
                  ? isShopPreviewValid(hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'
                  : isGridPreviewValid('stash', hoverGrid.x, hoverGrid.y) ? 'valid' : 'invalid'
              "
              :style="
                previewRectStyle(
                  hoverGrid.x,
                  hoverGrid.y,
                  shopDragDefId || activeDrag!.defId,
                  stashCellPx,
                  shopDragDefId ? false : activeDrag!.rotated
                )
              "
            ></div>

            <div
              v-for="item in store.stash"
              :key="item.uid"
              class="grid-item"
              :class="`rarity-${getItemDef(item.defId).rarity}`"
              :style="gridItemStyle(item, stashCellPx)"
              draggable="true"
              @mouseenter="hoveredItem = { container: 'stash', uid: item.uid }; showItemTooltip($event, item.defId, item.quantity)"
              @mousemove="moveItemTooltip($event)"
              @mouseleave="hoveredItem = null; hideItemTooltip()"
              @contextmenu.prevent.stop="openContextMenu($event, 'stash', item.uid, item.defId, item.quantity)"
              @click="handleStashClick(item)"
              @pointerdown="onTouchItemDown($event, 'stash', item)"
              @dragstart="hideItemTooltip(); closeContextMenu(); onDragStartGridItem($event, 'stash', item)"
              @dragend="clearDrag"
              @dblclick.stop="handleStashDblClick(item)"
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
            </div>
          </div>
        </div>
        </template>

        <SafeBoxUpgradeModal v-else-if="rightTab === 'safebox'" embedded />
        <SquadPanel v-else-if="rightTab === 'squad'" />
        <OperatorRecruitModal v-else embedded />

        <!-- Right Panel Bottom Switch Tabs -->
        <nav class="right-bottom-tabs">
          <button
            type="button"
            class="r-tab-btn"
            :class="{ active: rightTab === 'stash' }"
            @click="rightTab = 'stash'"
          >
            仓库
          </button>
          <button
            type="button"
            class="r-tab-btn"
            :class="{ active: rightTab === 'safebox' }"
            @click="rightTab = 'safebox'"
          >
            安全箱扩容
          </button>
          <button
            type="button"
            class="r-tab-btn"
            :class="{ active: rightTab === 'squad' }"
            @click="rightTab = 'squad'; mp.refreshOnlinePlayers()"
          >
            好友组队
            <span v-if="mp.currentRoom" class="r-badge">{{ mp.currentRoom.members.length }}/4</span>
            <span v-else-if="mp.otherOnlinePlayers.length > 0" class="r-badge online">{{ mp.otherOnlinePlayers.length }}在线</span>
            <span v-if="mp.incomingInvites.length > 0" class="r-dot"></span>
          </button>
          <button
            type="button"
            class="r-tab-btn"
            :class="{ active: rightTab === 'recruit' }"
            @click="rightTab = 'recruit'"
          >
            魂核切换台
          </button>
        </nav>
      </section>
    </main>

    <TraderModal v-if="false" @close="shopOpen = false" />
    <ModeSelectModal
      :open="modeSelectOpen"
      :in-squad="Boolean(mp.currentRoom)"
      :is-host="mp.isHost"
      @close="modeSelectOpen = false"
      @select-tiled="onSelectTiled"
    />
    <ItemDetailCard
      v-if="detailTarget"
      :location="detailTarget.location"
      :uid="detailTarget.uid"
      :dock-left="props.gearOnly"
      @close="detailTarget = null"
      @open-upgrade="upgradeTarget = detailTarget; detailTarget = null"
    />
    <WeaponUpgradeModal
      v-if="upgradeTarget"
      :location="upgradeTarget.location"
      :uid="upgradeTarget.uid"
      @close="upgradeTarget = null"
    />

    <!-- 悬停极简信息 Tooltip -->
    <div v-if="tooltipMeta && !contextMenu" class="mini-item-tooltip" :style="tooltipStyle">
      <div class="mit-name" :style="{ color: tooltipMeta.color }">
        {{ tooltipMeta.name }}
        <span v-if="tooltipMeta.qty > 1" class="mit-qty">x{{ tooltipMeta.qty }}</span>
      </div>
      <div class="mit-meta">
        <span v-if="tooltipMeta.stat" class="mit-stat">{{ tooltipMeta.stat }}</span>
        <span class="mit-val">{{ tooltipMeta.value }} G</span>
      </div>
    </div>

    <!-- 右键轻量快捷菜单 -->
    <div v-if="contextMenu && contextDef" class="ctx-backdrop" @click="closeContextMenu" @contextmenu.prevent="closeContextMenu">
      <div class="ctx-menu" :style="contextStyle" @click.stop>
        <div class="ctx-head" :style="{ color: RARITY_CONFIG[contextDef.rarity].color }">
          {{ contextDef.name }}
        </div>
        <button type="button" class="ctx-item" @click="ctxOpenDetail">详情</button>
        <button v-if="contextCanUpgrade" type="button" class="ctx-item accent" @click="ctxOpenUpgrade">
          改装 / 词条
        </button>
        <template v-if="contextMenu.location === 'equipped'">
          <button type="button" class="ctx-item" @click="ctxUnequip">卸下</button>
          <button type="button" class="ctx-item danger" @click="ctxDrop">丢弃</button>
        </template>
        <template v-else>
          <button v-if="contextDef.equipSlot" type="button" class="ctx-item" @click="ctxEquip">装备</button>
          <button v-if="contextMenu.location !== 'safe'" type="button" class="ctx-item" @click="ctxTransfer('safe')">
            放入安全箱
          </button>
          <button v-if="contextMenu.location !== 'stash'" type="button" class="ctx-item" @click="ctxTransfer('stash')">
            放回仓库
          </button>
          <button type="button" class="ctx-item gold" @click="ctxSell">
            出售 (+{{ (contextDef.baseValue * contextMenu.quantity).toLocaleString() }})
          </button>
          <button
            v-if="contextMenu.location === 'pocket' || contextMenu.location === 'bag' || contextMenu.location === 'safe'"
            type="button"
            class="ctx-item danger"
            @click="ctxDrop"
          >
            丢弃
          </button>
        </template>
      </div>
    </div>
    <component :is="ConfigSettingsModal" v-if="SHOW_DEV_TOOLS && auth.isAdmin && ConfigSettingsModal && configOpen" @close="configOpen = false" />
    <component
      :is="AdminPanelModal"
      v-if="auth.isAdmin && adminOpen"
      @close="adminOpen = false"
      @open-config="adminOpen = false; configOpen = true"
      @open-editor="adminOpen = false; emit('open-editor')"
    />
    <SafeBoxUpgradeModal v-if="safeBoxModalOpen" @close="safeBoxModalOpen = false" />
    <!-- 手机端触摸拖拽浮影 -->
    <div
      v-if="touchGhost"
      class="touch-drag-ghost"
      :style="{
        left: `${touchGhost.x - touchGhost.w / 2}px`,
        top: `${touchGhost.y - touchGhost.h / 2}px`,
        width: `${touchGhost.w}px`,
        height: `${touchGhost.h}px`,
      }"
    >
      <img v-if="touchGhost.icon" :src="touchGhost.icon" class="pixel-art g-icon" />
      <span v-else class="g-cat">{{ touchGhost.label }}</span>
    </div>
  </div>
</template>

<style scoped>
.hideout-shell {
  height: 100dvh;
  max-height: 100dvh;
  overflow: hidden;
  background: radial-gradient(circle at top, #17130f 0%, #090b0f 75%);
  color: #e8eef5;
  display: flex;
  flex-direction: column;
  padding: 10px 16px;
  gap: 8px;
}
.hideout-shell.is-modal-mode {
  position: fixed;
  inset: 0;
  z-index: 70;
  pointer-events: auto;
  background: rgba(7, 10, 15, 0.86);
  backdrop-filter: blur(5px);
}
.hideout-shell.is-gear-only {
  background: linear-gradient(
    90deg,
    rgba(7, 10, 15, 0.72) 0%,
    rgba(7, 10, 15, 0.24) 326px,
    rgba(7, 10, 15, 0.02) 100%
  );
  backdrop-filter: none;
  padding: 10px;
}
.hideout-shell.is-gear-only .topbar,
.hideout-shell.is-gear-only .hideout-two-col,
.hideout-shell.is-gear-only .mia-banner {
  position: relative;
  z-index: 72;
  width: min(304px, calc(100vw - 20px));
  margin-left: 0;
  margin-right: auto;
}
.hideout-shell.is-gear-only .topbar {
  background: rgba(11, 14, 19, 0.94);
  border: 1px solid rgba(175, 192, 212, 0.22);
  border-bottom: 1px solid rgba(255, 122, 0, 0.45);
  padding: 6px 10px;
}
.hideout-shell.is-gear-only .hideout-two-col {
  flex: 0 0 auto;
  overflow: visible;
}
.hideout-shell.is-gear-only .brand h1 {
  font-size: 13px;
}
.hideout-shell.is-gear-only .currency-box {
  display: none;
}
.hideout-shell.is-gear-only .operator-panel {
  padding: 8px 9px;
  gap: 7px;
  max-height: calc(100vh - 68px);
  overflow-y: auto;
}
.hideout-shell.is-gear-only .stage-body {
  grid-template-columns: 76px minmax(0, 1fr) 76px;
  gap: 5px;
}
.hideout-shell.is-gear-only .pd-slot {
  padding: 4px;
  min-height: 62px;
  min-width: 0;
  box-sizing: border-box;
  overflow: hidden;
}
.hideout-shell.is-gear-only .slot-icon-box.pd-icon {
  height: 46px;
}
.hideout-shell.is-gear-only .slot-icon-box.pd-icon .slot-img {
  width: 38px;
  height: 38px;
}
.hideout-shell.is-gear-only .paper-doll {
  transform: scale(0.84);
  transform-origin: center center;
  animation: dollBreathGear 1.8s ease-in-out infinite;
}
@keyframes dollBreathGear {
  0%, 100% { transform: scale(0.84) translateY(0); }
  50% { transform: scale(0.84, 0.87) translateY(-1px); }
}
.hideout-shell.is-gear-only .carry-split {
  gap: 6px;
  min-width: 0;
}
.hideout-shell.is-gear-only .bag-section {
  padding: 5px;
  min-width: 0;
  box-sizing: border-box;
}
.hideout-shell.is-gear-only .safe-box-panel {
  flex-shrink: 0;
}
.idc-anchor-unused {}
.mini-item-tooltip {
  position: fixed;
  z-index: 120;
  pointer-events: none;
  min-width: 112px;
  max-width: 196px;
  padding: 5px 8px;
  background: rgba(10, 14, 20, 0.94);
  border: 1px solid rgba(148, 163, 184, 0.36);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.65);
}
.mit-name {
  font-size: 11.5px;
  font-weight: 800;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mit-qty {
  color: #cbd5e1;
  font-size: 10px;
  margin-left: 3px;
}
.mit-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 2px;
  font-size: 10px;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}
.mit-stat {
  color: #cbd5e1;
}
.mit-val {
  color: #fbbf24;
  font-weight: 700;
}
.ctx-backdrop {
  position: fixed;
  inset: 0;
  z-index: 110;
  background: transparent;
  pointer-events: auto;
}
.ctx-menu {
  position: fixed;
  width: 148px;
  background: rgba(13, 17, 23, 0.97);
  border: 1px solid rgba(148, 163, 184, 0.38);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.78);
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ctx-head {
  padding: 3px 6px 4px;
  font-size: 11px;
  font-weight: 800;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ctx-item {
  cursor: pointer;
  text-align: left;
  padding: 5px 7px;
  font-size: 11.5px;
  font-weight: 600;
  color: #e2e8f0;
  background: transparent;
  border: 1px solid transparent;
}
.ctx-item:hover {
  background: rgba(51, 65, 85, 0.72);
  border-color: rgba(148, 163, 184, 0.25);
}
.ctx-item.accent { color: #fde68a; }
.ctx-item.gold { color: #fde047; }
.ctx-item.danger { color: #fca5a5; }
.ground-drop-zone {
  position: fixed;
  inset: 0;
  z-index: 71;
  border: 2px dashed rgba(255, 149, 41, 0.42);
  background: rgba(7, 10, 15, 0.14);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-left: 160px;
  padding-bottom: 36px;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.ground-drop-zone.is-hover {
  border-color: #ff9529;
  background: rgba(255, 122, 0, 0.14);
}
.ground-drop-hint {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 18px;
  background: rgba(11, 14, 19, 0.92);
  border: 1px solid #ff9529;
  color: #ffd49e;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.04em;
  pointer-events: none;
}
.ground-drop-hint .drop-icon {
  color: #ff9529;
}
.hideout-two-col.is-single-col {
  grid-template-columns: minmax(0, 1fr);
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
.hideout-action-btn {
  position: relative;
  background: rgba(16, 20, 27, 0.9);
  color: #dce6f2;
  border: 1px solid rgba(175, 192, 212, 0.25);
  padding: 8px 12px;
  font-weight: 700;
  font-size: 12px;
  cursor: pointer;
}
.hideout-action-btn:hover {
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
.hideout-two-col {
  display: grid;
  grid-template-columns: 490px minmax(0, 1fr);
  gap: 12px;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.panel {
  background: rgba(11, 14, 19, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.2);
  border-top: 2px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 0 100%);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-height: 0;
}
.operator-panel {
  overflow-y: auto;
  overflow-x: hidden;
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
.operator-stage.unified-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 10px 12px;
  min-height: 318px;
  background: radial-gradient(circle at 50% 60%, #241e18 0%, #0d1014 82%);
  border: 1.5px solid #ff7a00;
  border-radius: 4px;
  overflow: hidden;
}
/* 《全境封锁 1》分段状态条 */
.div-vitals {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 6px 10px;
  background: rgba(6, 9, 13, 0.72);
  border: 1px solid rgba(175, 192, 212, 0.16);
}
.dv-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dv-lbl {
  width: 28px;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.08em;
  font-family: monospace;
}
.dv-lbl.arm { color: #7ee3ff; }
.dv-lbl.hp { color: #ffad66; }
.dv-segs {
  flex: 1;
  display: flex;
  gap: 4px;
}
.dv-seg {
  flex: 1;
  height: 8px;
  background: rgba(255, 255, 255, 0.09);
  border: 1px solid rgba(255, 255, 255, 0.12);
  overflow: hidden;
}
.dv-seg.hp {
  height: 11px;
}
.dv-seg-fill {
  height: 100%;
  transition: width 0.2s ease;
}
.dv-seg-fill.arm {
  background: #38bdf8;
}
.dv-seg-fill.hp {
  background: #ff8c1a;
}
.dv-num {
  width: 30px;
  text-align: right;
  font-size: 11px;
  font-weight: 700;
  font-family: monospace;
  font-variant-numeric: tabular-nums;
}
.dv-num.arm { color: #bae6fd; }
.dv-num.hp { color: #ffd4a3; }
.stage-body {
  flex: 1;
  display: grid;
  grid-template-columns: 108px minmax(0, 1fr) 108px;
  gap: 6px;
  align-items: stretch;
}
.stage-doll-center {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}
.pd-side-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
  justify-content: center;
}
.pd-slot {
  flex-direction: column;
  align-items: stretch;
  justify-content: space-between;
  gap: 2px;
  padding: 5px 5px 4px;
  min-height: 102px;
  background: rgba(12, 16, 22, 0.8);
  border: 1px solid rgba(175, 192, 212, 0.34);
}
.pd-slot-head {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
}
.pd-slot .slot-title {
  font-size: 9px;
  color: #f1f5f9;
  font-weight: 600;
  text-align: left;
  white-space: nowrap;
}
.pd-btns {
  display: flex;
  gap: 2px;
}
.slot-icon-box.pd-icon {
  width: 100%;
  height: 62px;
  margin: 0 auto;
  box-sizing: border-box;
  min-width: 0;
  background: rgba(6, 9, 13, 0.65);
  border-color: rgba(175, 192, 212, 0.14);
}
.slot-icon-box.pd-icon .slot-img {
  width: 50px;
  height: 50px;
  object-fit: contain;
}
.slot-icon-box.pd-icon .slot-empty {
  font-size: 20px;
  font-weight: 300;
  color: #3f4b5a;
}
.pd-name {
  text-align: center;
  font-size: 9.5px;
  line-height: 1.2;
  color: #f1f5f9;
}
.pd-name.empty {
  color: #6b7280;
}
.pd-affix {
  text-align: center;
  font-size: 8.5px;
}
.stage-op-tag {
  position: absolute;
  bottom: 0;
  font-size: 10px;
  font-weight: 700;
  color: #ffb86c;
  background: rgba(10, 14, 18, 0.82);
  border: 1px solid rgba(255, 140, 26, 0.35);
  padding: 1px 8px;
  border-radius: 3px;
}
.operator-stage.drop-ok { border-color: #39e5b6; background: radial-gradient(circle, #142c24 0%, #0c1412 82%); }
.operator-stage.drop-bad { border-color: #ff3b30; }
.stage-hint {
  position: absolute;
  bottom: 6px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 11px;
  font-weight: 700;
  color: #5ef29d;
  background: rgba(8, 16, 12, 0.88);
  padding: 2px 10px;
  border-radius: 4px;
  white-space: nowrap;
}
.paper-doll {
  position: relative;
  width: 96px;
  height: 96px;
  transform: scale(1.42);
  animation: dollBreath 1.8s ease-in-out infinite;
  pointer-events: none;
}
@keyframes dollBreath {
  0%, 100% { transform: scale(1.42) translateY(0); }
  50% { transform: scale(1.42, 1.46) translateY(-1px); }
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
.doll-weapon.is-knife { left: 56px; top: 52px; width: 24px; height: 24px; transform: rotate(-18deg); }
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
  width: 80px;
  height: 80px;
  background: #0a0d11;
  border: 1px solid rgba(175, 192, 212, 0.16);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.slot-img { width: 24px; height: 24px; pointer-events: none; -webkit-user-drag: none; user-select: none; }
.slot-empty { font-size: 9px; color: #5c6674; }
.slot-info { flex: 1; min-width: 0; }
.slot-title { font-size: 9px; color: #7e8a98; text-align: left; }
.slot-name { font-size: 11px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.unequip-btn { background: #2d3642; color: #dce2e8; border: none; border-radius: 3px; padding: 2px 5px; font-size: 10px; cursor: pointer; }
.carry-split { display: flex; gap: 8px; align-items: stretch; }
.pocket-panel { border-color: rgba(255, 149, 41, 0.55); display: flex; flex-direction: column; }
.pocket-panel .bag-grid-wrap,
.safe-box-panel .bag-grid-wrap { flex: 1; display: flex; align-items: center; justify-content: center; }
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
.bag-grid { position: relative; display: grid; box-sizing: content-box; background: #0c0f13; border: 1px solid #2a333e; }
.bag-cell { width: 100%; height: 100%; border-right: 1px solid #1c222a; border-bottom: 1px solid #1c222a; }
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
.stash-panel { min-height: 0; height: 100%; overflow: hidden; }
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
  background: #11151a;
  border: 1px solid #28313c;
  flex-shrink: 0;
}
.grid-cell { width: 100%; height: 100%; border-right: 1px solid #1e242c; border-bottom: 1px solid #1e242c; }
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
.g-icon { max-width: 86%; max-height: 78%; object-fit: contain; pointer-events: none; -webkit-user-drag: none; user-select: none; }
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
.slot-card.is-broken {
  border-color: rgba(255, 77, 79, 0.85) !important;
  background: rgba(255, 77, 79, 0.16) !important;
  box-shadow: 0 0 12px rgba(255, 77, 79, 0.25);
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
.mia-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
  padding: 10px 14px;
  background: rgba(255, 77, 79, 0.16);
  border: 1px solid rgba(255, 77, 79, 0.55);
  border-radius: 6px;
  color: #ffb3b5;
  font-size: 13px;
}
.mia-close {
  padding: 4px 10px;
  border-radius: 4px;
  border: 1px solid rgba(255, 179, 181, 0.45);
  background: rgba(0, 0, 0, 0.25);
  color: #ffe3e4;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.mia-close:hover {
  background: rgba(255, 77, 79, 0.35);
}

@media (max-height: 860px) {
  .hideout-shell {
    padding: 8px 12px;
    gap: 6px;
  }
  .topbar {
    padding-bottom: 6px;
  }
  .hideout-two-col {
    grid-template-columns: 430px minmax(0, 1fr);
    gap: 10px;
  }
  .operator-stage.unified-stage {
    min-height: 256px;
    padding: 7px 8px 8px;
    gap: 5px;
  }
  .pd-slot {
    min-height: 82px;
    padding: 4px 5px 3px;
  }
  .pd-icon {
    height: 48px;
  }
  .pd-icon .slot-img {
    width: 42px;
    height: 42px;
  }
  .paper-doll {
    transform: scale(1.55);
  }
  @keyframes dollBreath {
    0%, 100% { transform: scale(1.55) translateY(0); }
    50% { transform: scale(1.55, 1.58) translateY(-1px); }
  }
  .bag-section {
    padding: 4px 6px;
    gap: 3px;
  }
  .deploy-btn {
    padding: 8px 10px;
    font-size: 13px;
  }
  .r-tab-btn {
    padding: 6px 13px;
    font-size: 12px;
  }
}

@media (max-height: 740px) {
  .operator-stage.unified-stage {
    min-height: 216px;
    padding: 5px 7px 6px;
    gap: 4px;
  }
  .div-vitals {
    padding: 4px 8px;
    gap: 3px;
  }
  .pd-slot {
    min-height: 68px;
    padding: 3px 4px;
  }
  .pd-icon {
    height: 38px;
  }
  .pd-icon .slot-img {
    width: 34px;
    height: 34px;
  }
  .paper-doll {
    transform: scale(1.32);
  }
  @keyframes dollBreath {
    0%, 100% { transform: scale(1.32) translateY(0); }
    50% { transform: scale(1.32, 1.35) translateY(-1px); }
  }
}

@media (max-height: 650px), (max-width: 1220px), (pointer: coarse) {
  .hideout-shell {
    height: 100dvh;
    max-height: 100dvh;
    max-width: 100vw;
    overflow: hidden;
    padding: max(6px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right))
      max(6px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
    gap: 6px;
  }
  .topbar {
    flex-wrap: wrap;
    gap: 4px 8px;
    padding-bottom: 5px;
  }
  .brand { gap: 6px; }
  .brand h1 {
    font-size: 12px;
  }
  .tag {
    font-size: 9px;
    padding: 2px 5px;
  }
  .topbar-right {
    flex-wrap: wrap;
    gap: 4px;
  }
  .hideout-action-btn,
  .shop-open-btn {
    padding: 4px 7px;
    font-size: 10px;
  }
  .currency-box {
    padding: 3px 7px;
    gap: 6px;
  }
  .currency-box .value {
    font-size: 11px;
  }
  .currency-box .muted {
    font-size: 10px;
  }
  .hideout-two-col {
    gap: 6px;
  }
  .panel {
    min-width: 0;
    padding: 7px 8px;
    gap: 5px;
  }
  .panel h2 {
    font-size: 11px;
  }
  .armor-badge {
    font-size: 9px;
    padding: 1px 5px;
  }
  .operator-panel {
    overflow-x: hidden;
    overflow-y: auto;
    max-height: calc(100dvh - 64px);
  }
  .safe-box-panel {
    min-width: 0;
  }
  .safe-box-panel .bag-head {
    gap: 4px;
  }
  .carry-split {
    gap: 5px;
  }
  .bag-section {
    padding: 4px 5px;
  }
  .bag-head {
    font-size: 9px;
    margin-bottom: 3px;
  }
  .sb-mini-btn {
    font-size: 9px;
    padding: 1px 4px;
  }
  .deploy-btn {
    padding: 6px 8px;
    font-size: 11px;
  }
  .stash-head-right .sub {
    display: none;
  }
  .sort-btn {
    font-size: 10px;
    padding: 3px 7px;
  }
  .stash-grid-scroll {
    padding: 5px;
    justify-content: flex-start;
    overflow: auto;
    max-width: 100%;
    max-height: 74dvh;
  }
  .g-label {
    font-size: 7.5px;
    padding-right: 14px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: calc(100% - 14px);
  }
  .g-qty,
  .g-mod-lv,
  .g-affix-badge {
    font-size: 7.5px;
  }
  .g-sell,
  .g-mod {
    opacity: 0.92;
    font-size: 8px;
    width: 12px;
    height: 12px;
    line-height: 12px;
    padding: 0;
  }
}

@media (max-width: 760px) {
  .carry-split {
    flex-direction: column;
    align-items: stretch;
  }
  .g-label {
    display: none;
  }
}

@media (max-width: 640px) {
  .hideout-two-col {
    grid-template-columns: 1fr;
  }
}

.right-bottom-tabs {
  display: flex;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(175, 192, 212, 0.16);
  flex-shrink: 0;
}
.r-tab-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  background: rgba(16, 21, 28, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.24);
  color: #9bb0c4;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
  clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 0 100%);
}
.r-tab-btn:hover {
  border-color: rgba(255, 140, 26, 0.55);
  color: #e8eef5;
}
.r-tab-btn.active {
  background: rgba(255, 122, 0, 0.18);
  border-color: #ff7a00;
  border-bottom: 2px solid #ff9f40;
  color: #ff9f40;
}
.r-badge {
  font-family: monospace;
  font-size: 10px;
  padding: 1px 5px;
  background: rgba(243, 198, 79, 0.18);
  color: #f3c64f;
}
.r-badge.online {
  background: rgba(46, 204, 113, 0.18);
  color: #5ef29d;
}
.r-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ff4d4f;
  box-shadow: 0 0 6px #ff4d4f;
}
.touch-drag-ghost {
  position: fixed;
  z-index: 9999;
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(16, 22, 30, 0.88);
  border: 2px solid #f3c64f;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
  opacity: 0.92;
}
</style>
