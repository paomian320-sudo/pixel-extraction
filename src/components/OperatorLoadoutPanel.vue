<script setup lang="ts">
import { computed } from 'vue';
import { getEffSize, type GridContainerKind, useGameStore } from '@/core/gameStore';
import { getItemDef } from '@/data/items';
import type { EquipSlot, InventoryItem } from '@/data/types';

const props = defineProps<{
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  carryCellPx: number;
  hoverSlot?: EquipSlot | null;
  hoverGridTarget?: GridContainerKind | null;
  hoverCharacter?: boolean;
  dropOkSlot?: EquipSlot | null;
  dropBadSlot?: EquipSlot | null;
  dropOkCharacter?: boolean;
  dropBadCharacter?: boolean;
}>();

const emit = defineEmits<{
  'slot-click': [slot: EquipSlot, defId: string];
  'slot-dblclick': [slot: EquipSlot, defId: string];
  'slot-contextmenu': [e: MouseEvent, slot: EquipSlot, defId: string];
  'slot-mouseenter': [e: MouseEvent, slot: EquipSlot, defId: string];
  'slot-mousemove': [e: MouseEvent];
  'slot-mouseleave': [];
  'slot-dragstart': [e: DragEvent, slot: EquipSlot, defId: string];
  'slot-dragend': [];
  'slot-dragover': [e: DragEvent, slot: EquipSlot];
  'slot-dragleave': [];
  'slot-drop': [e: DragEvent, slot: EquipSlot];
  'char-dragover': [e: DragEvent];
  'char-dragleave': [];
  'char-drop': [e: DragEvent];
  'grid-dragover': [e: DragEvent, target: GridContainerKind, cellPx: number];
  'grid-dragleave': [];
  'grid-drop': [e: DragEvent, target: GridContainerKind, cellPx: number];
  'item-click': [source: GridContainerKind, item: InventoryItem];
  'item-dblclick': [source: GridContainerKind, item: InventoryItem];
  'item-contextmenu': [e: MouseEvent, source: GridContainerKind, item: InventoryItem];
  'item-dragstart': [e: DragEvent, source: GridContainerKind, item: InventoryItem];
  'item-dragend': [];
  'item-mouseenter': [e: MouseEvent, item: InventoryItem];
  'item-mousemove': [e: MouseEvent];
  'item-mouseleave': [];
}>();

const store = useGameStore();

const equippedHead = computed(() => (store.loadout.head ? getItemDef(store.loadout.head) : null));
const equippedBody = computed(() => (store.loadout.body ? getItemDef(store.loadout.body) : null));
const equippedBag = computed(() => (store.loadout.backpack ? getItemDef(store.loadout.backpack) : null));
const equippedWeapon = computed(() => (store.loadout.weapon ? getItemDef(store.loadout.weapon) : null));

const armorSegCount = computed(() => Math.max(1, Math.ceil(props.maxArmor / 25)));
const hpSegCount = computed(() => Math.max(1, Math.ceil(props.maxHp / 25)));
function segFillPct(cur: number, idx: number, segSize = 25): number {
  return Math.max(0, Math.min(100, ((cur - (idx - 1) * segSize) / segSize) * 100));
}

function gridItemStyle(item: InventoryItem, cellPx: number): Record<string, string> {
  const { w, h } = getEffSize(item.defId, Boolean(item.rotated));
  return {
    left: `${(item.gridX ?? 0) * cellPx}px`,
    top: `${(item.gridY ?? 0) * cellPx}px`,
    width: `${w * cellPx - 2}px`,
    height: `${h * cellPx - 2}px`,
  };
}

function slotClasses(slot: EquipSlot) {
  return {
    'slot-hover': props.hoverSlot === slot && !props.dropBadSlot,
    'drop-ok': props.dropOkSlot === slot,
    'drop-bad': props.dropBadSlot === slot,
  };
}
</script>

<template>
  <section class="olp-module">
    <div class="olp-head">
      <span class="olp-title">角色整备</span>
      <span class="olp-armor-chip">ARM {{ armor }}/{{ maxArmor }}</span>
    </div>

    <div class="olp-scroll">
      <div
        class="olp-stage"
        :class="{ 'drop-ok': props.dropOkCharacter, 'drop-bad': props.dropBadCharacter }"
        @dragover.prevent="emit('char-dragover', $event)"
        @dragleave="emit('char-dragleave')"
        @drop.prevent.stop="emit('char-drop', $event)"
      >
        <div class="olp-vitals">
          <div class="dv-row">
            <span class="dv-lbl arm">ARM</span>
            <div
              class="dv-segs"
              :style="{
                gridTemplateColumns: `repeat(${armorSegCount}, minmax(0, 1fr))`,
                gap: armorSegCount > 10 ? '2px' : '4px',
              }"
            >
              <div v-for="i in armorSegCount" :key="`a-${i}`" class="dv-seg">
                <div
                  class="dv-seg-fill arm"
                  :style="{ width: `${maxArmor > 0 ? segFillPct(armor, i, 25) : 0}%` }"
                ></div>
              </div>
            </div>
            <span class="dv-num arm">{{ armor }}</span>
          </div>
          <div class="dv-row">
            <span class="dv-lbl hp">HP</span>
            <div
              class="dv-segs"
              :style="{
                gridTemplateColumns: `repeat(${hpSegCount}, minmax(0, 1fr))`,
                gap: hpSegCount > 10 ? '2px' : '4px',
              }"
            >
              <div v-for="i in hpSegCount" :key="`h-${i}`" class="dv-seg">
                <div
                  class="dv-seg-fill hp"
                  :style="{ width: `${segFillPct(hp, i, 25)}%` }"
                ></div>
              </div>
            </div>
            <span class="dv-num hp">{{ hp }}</span>
          </div>
        </div>

        <div class="olp-stage-body">
          <div class="pd-side-col">
            <div
              class="pd-slot"
              :class="slotClasses('head')"
              :draggable="Boolean(equippedHead)"
              @click.stop="equippedHead && emit('slot-click', 'head', equippedHead.id)"
              @dblclick.stop="equippedHead && emit('slot-dblclick', 'head', equippedHead.id)"
              @contextmenu.prevent.stop="equippedHead && emit('slot-contextmenu', $event, 'head', equippedHead.id)"
              @mouseenter="equippedHead && emit('slot-mouseenter', $event, 'head', equippedHead.id)"
              @mousemove="emit('slot-mousemove', $event)"
              @mouseleave="emit('slot-mouseleave')"
              @dragstart="equippedHead && emit('slot-dragstart', $event, 'head', equippedHead.id)"
              @dragend="emit('slot-dragend')"
              @dragover.prevent="emit('slot-dragover', $event, 'head')"
              @dragleave="emit('slot-dragleave')"
              @drop.prevent.stop="emit('slot-drop', $event, 'head')"
            >
              <span class="slot-title">头盔</span>
              <div class="pd-icon">
                <img v-if="equippedHead?.icon" :src="equippedHead.icon" class="pixel-art slot-img" />
                <span v-else class="slot-empty">+</span>
              </div>
              <div class="pd-name" :class="{ empty: !equippedHead }">
                {{ equippedHead ? equippedHead.shortName : '未装备' }}
              </div>
            </div>

            <div
              class="pd-slot"
              :class="slotClasses('backpack')"
              :draggable="Boolean(equippedBag)"
              @click.stop="equippedBag && emit('slot-click', 'backpack', equippedBag.id)"
              @dblclick.stop="equippedBag && emit('slot-dblclick', 'backpack', equippedBag.id)"
              @contextmenu.prevent.stop="equippedBag && emit('slot-contextmenu', $event, 'backpack', equippedBag.id)"
              @mouseenter="equippedBag && emit('slot-mouseenter', $event, 'backpack', equippedBag.id)"
              @mousemove="emit('slot-mousemove', $event)"
              @mouseleave="emit('slot-mouseleave')"
              @dragstart="equippedBag && emit('slot-dragstart', $event, 'backpack', equippedBag.id)"
              @dragend="emit('slot-dragend')"
              @dragover.prevent="emit('slot-dragover', $event, 'backpack')"
              @dragleave="emit('slot-dragleave')"
              @drop.prevent.stop="emit('slot-drop', $event, 'backpack')"
            >
              <span class="slot-title">背包</span>
              <div class="pd-icon">
                <img v-if="equippedBag?.icon" :src="equippedBag.icon" class="pixel-art slot-img" />
                <span v-else class="slot-empty">+</span>
              </div>
              <div class="pd-name" :class="{ empty: !equippedBag }">
                {{ equippedBag ? equippedBag.shortName : '未装备' }}
              </div>
            </div>
          </div>

          <div class="stage-doll-center">
            <div class="paper-doll">
              <div
                class="doll-base pixel-art"
                :style="{
                  backgroundImage: `url('${store.activeOperatorDef.standSrc ?? store.activeOperatorDef.sheetSrc}')`,
                }"
              ></div>
            </div>
            <span class="stage-op-tag">{{ store.activeOperatorDef.name }}</span>
          </div>

          <div class="pd-side-col">
            <div
              class="pd-slot"
              :class="slotClasses('body')"
              :draggable="Boolean(equippedBody)"
              @click.stop="equippedBody && emit('slot-click', 'body', equippedBody.id)"
              @dblclick.stop="equippedBody && emit('slot-dblclick', 'body', equippedBody.id)"
              @contextmenu.prevent.stop="equippedBody && emit('slot-contextmenu', $event, 'body', equippedBody.id)"
              @mouseenter="equippedBody && emit('slot-mouseenter', $event, 'body', equippedBody.id)"
              @mousemove="emit('slot-mousemove', $event)"
              @mouseleave="emit('slot-mouseleave')"
              @dragstart="equippedBody && emit('slot-dragstart', $event, 'body', equippedBody.id)"
              @dragend="emit('slot-dragend')"
              @dragover.prevent="emit('slot-dragover', $event, 'body')"
              @dragleave="emit('slot-dragleave')"
              @drop.prevent.stop="emit('slot-drop', $event, 'body')"
            >
              <span class="slot-title">护甲</span>
              <div class="pd-icon">
                <img v-if="equippedBody?.icon" :src="equippedBody.icon" class="pixel-art slot-img" />
                <span v-else class="slot-empty">+</span>
              </div>
              <div class="pd-name" :class="{ empty: !equippedBody }">
                {{ equippedBody ? equippedBody.shortName : '未装备' }}
              </div>
            </div>

            <div
              class="pd-slot"
              :class="slotClasses('weapon')"
              :draggable="Boolean(equippedWeapon)"
              @click.stop="equippedWeapon && emit('slot-click', 'weapon', equippedWeapon.id)"
              @dblclick.stop="equippedWeapon && emit('slot-dblclick', 'weapon', equippedWeapon.id)"
              @contextmenu.prevent.stop="equippedWeapon && emit('slot-contextmenu', $event, 'weapon', equippedWeapon.id)"
              @mouseenter="equippedWeapon && emit('slot-mouseenter', $event, 'weapon', equippedWeapon.id)"
              @mousemove="emit('slot-mousemove', $event)"
              @mouseleave="emit('slot-mouseleave')"
              @dragstart="equippedWeapon && emit('slot-dragstart', $event, 'weapon', equippedWeapon.id)"
              @dragend="emit('slot-dragend')"
              @dragover.prevent="emit('slot-dragover', $event, 'weapon')"
              @dragleave="emit('slot-dragleave')"
              @drop.prevent.stop="emit('slot-drop', $event, 'weapon')"
            >
              <span class="slot-title">主武器</span>
              <div class="pd-icon">
                <img v-if="equippedWeapon?.icon" :src="equippedWeapon.icon" class="pixel-art slot-img" />
                <span v-else class="slot-empty">+</span>
              </div>
              <div class="pd-name" :class="{ empty: !equippedWeapon }">
                {{ equippedWeapon ? equippedWeapon.shortName : '未装备' }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="carry-split">
        <div class="bag-section flex-1 gold-panel">
          <div class="bag-head">
            <span class="safe-lbl">随身口袋 ({{ store.pocketCols }}×{{ store.pocketRows }})</span>
          </div>
          <div class="bag-grid-wrap">
            <div
              class="bag-grid"
              :class="{ 'grid-hover': props.hoverGridTarget === 'pocket' }"
              :style="{
                width: `${store.pocketCols * carryCellPx}px`,
                height: `${store.pocketRows * carryCellPx}px`,
                gridTemplateColumns: `repeat(${store.pocketCols}, ${carryCellPx}px)`,
                gridTemplateRows: `repeat(${store.pocketRows}, ${carryCellPx}px)`,
              }"
              @dragover.prevent="emit('grid-dragover', $event, 'pocket', carryCellPx)"
              @dragleave="emit('grid-dragleave')"
              @drop.prevent.stop="emit('grid-drop', $event, 'pocket', carryCellPx)"
            >
              <div v-for="idx in store.pocketCols * store.pocketRows" :key="idx" class="bag-cell"></div>
              <div
                v-for="item in store.pockets"
                :key="item.uid"
                class="grid-item"
                :class="`rarity-${getItemDef(item.defId).rarity}`"
                :style="gridItemStyle(item, carryCellPx)"
                draggable="true"
                @dragstart="emit('item-dragstart', $event, 'pocket', item)"
                @dragend="emit('item-dragend')"
                @click.stop="emit('item-click', 'pocket', item)"
                @dblclick.stop="emit('item-dblclick', 'pocket', item)"
                @contextmenu.prevent.stop="emit('item-contextmenu', $event, 'pocket', item)"
                @mouseenter="emit('item-mouseenter', $event, item)"
                @mousemove="emit('item-mousemove', $event)"
                @mouseleave="emit('item-mouseleave')"
              >
                <img v-if="getItemDef(item.defId).icon" :src="getItemDef(item.defId).icon" class="pixel-art g-icon" :class="{ 'img-rot': item.rotated }" />
                <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
                <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="bag-section safe-panel gold-panel">
          <div class="bag-head">
            <span class="safe-lbl">安全箱 ({{ store.safeCols }}×{{ store.safeRows }})</span>
          </div>
          <div class="bag-grid-wrap">
            <div
              class="bag-grid safe-border"
              :class="{ 'grid-hover': props.hoverGridTarget === 'safe' }"
              :style="{
                width: `${store.safeCols * carryCellPx}px`,
                height: `${store.safeRows * carryCellPx}px`,
                gridTemplateColumns: `repeat(${store.safeCols}, ${carryCellPx}px)`,
                gridTemplateRows: `repeat(${store.safeRows}, ${carryCellPx}px)`,
              }"
              @dragover.prevent="emit('grid-dragover', $event, 'safe', carryCellPx)"
              @dragleave="emit('grid-dragleave')"
              @drop.prevent.stop="emit('grid-drop', $event, 'safe', carryCellPx)"
            >
              <div v-for="idx in store.safeCols * store.safeRows" :key="idx" class="bag-cell"></div>
              <div
                v-for="item in store.safeBox"
                :key="item.uid"
                class="grid-item"
                :class="`rarity-${getItemDef(item.defId).rarity}`"
                :style="gridItemStyle(item, carryCellPx)"
                draggable="true"
                @dragstart="emit('item-dragstart', $event, 'safe', item)"
                @dragend="emit('item-dragend')"
                @click.stop="emit('item-click', 'safe', item)"
                @dblclick.stop="emit('item-dblclick', 'safe', item)"
                @contextmenu.prevent.stop="emit('item-contextmenu', $event, 'safe', item)"
                @mouseenter="emit('item-mouseenter', $event, item)"
                @mousemove="emit('item-mousemove', $event)"
                @mouseleave="emit('item-mouseleave')"
              >
                <img v-if="getItemDef(item.defId).icon" :src="getItemDef(item.defId).icon" class="pixel-art g-icon" :class="{ 'img-rot': item.rotated }" />
                <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
                <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="equippedBag" class="bag-section">
        <div class="bag-head">
          <span>{{ equippedBag.shortName }} ({{ store.bagCols }}×{{ store.bagRows }})</span>
        </div>
        <div class="bag-grid-wrap">
          <div
            class="bag-grid"
            :class="{ 'grid-hover': props.hoverGridTarget === 'bag' }"
            :style="{
              width: `${store.bagCols * carryCellPx}px`,
              height: `${store.bagRows * carryCellPx}px`,
              gridTemplateColumns: `repeat(${store.bagCols}, ${carryCellPx}px)`,
              gridTemplateRows: `repeat(${store.bagRows}, ${carryCellPx}px)`,
            }"
            @dragover.prevent="emit('grid-dragover', $event, 'bag', carryCellPx)"
            @dragleave="emit('grid-dragleave')"
            @drop.prevent.stop="emit('grid-drop', $event, 'bag', carryCellPx)"
          >
            <div v-for="idx in store.bagCols * store.bagRows" :key="idx" class="bag-cell"></div>
            <div
              v-for="item in store.raidBackpack"
              :key="item.uid"
              class="grid-item"
              :class="`rarity-${getItemDef(item.defId).rarity}`"
              :style="gridItemStyle(item, carryCellPx)"
              draggable="true"
              @dragstart="emit('item-dragstart', $event, 'bag', item)"
              @dragend="emit('item-dragend')"
              @click.stop="emit('item-click', 'bag', item)"
              @dblclick.stop="emit('item-dblclick', 'bag', item)"
              @contextmenu.prevent.stop="emit('item-contextmenu', $event, 'bag', item)"
              @mouseenter="emit('item-mouseenter', $event, item)"
              @mousemove="emit('item-mousemove', $event)"
              @mouseleave="emit('item-mouseleave')"
            >
              <img v-if="getItemDef(item.defId).icon" :src="getItemDef(item.defId).icon" class="pixel-art g-icon" :class="{ 'img-rot': item.rotated }" />
              <span v-else class="g-cat">{{ getItemDef(item.defId).shortName }}</span>
              <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.olp-module {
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
.olp-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid #242e39;
  flex-shrink: 0;
}
.olp-title {
  font-size: 12.5px;
  font-weight: 800;
  color: #f3c64f;
  letter-spacing: 0.02em;
}
.olp-armor-chip {
  font-size: 10px;
  color: #7eb8f5;
  border: 1px solid #4f88c6;
  background: #1e2c3a;
  border-radius: 4px;
  padding: 1px 6px;
}
.olp-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.olp-stage {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 6px;
}
.olp-stage.drop-ok { border-color: #5ef29d; }
.olp-stage.drop-bad { border-color: #ff4d4f; }
.olp-vitals { display: flex; flex-direction: column; gap: 4px; }
.dv-row { display: grid; grid-template-columns: 28px 1fr 28px; align-items: center; gap: 6px; }
.dv-lbl { font-size: 9px; font-weight: 800; font-family: monospace; }
.dv-lbl.arm { color: #7eb8f5; }
.dv-lbl.hp { color: #7ee3ad; }
.dv-segs { display: grid; gap: 4px; }
.dv-seg { height: 8px; background: #1c2430; border: 1px solid #283340; border-radius: 2px; overflow: hidden; }
.dv-seg-fill { height: 100%; }
.dv-seg-fill.arm { background: #4f88c6; }
.dv-seg-fill.hp { background: #5ef29d; }
.dv-num { font-size: 10.5px; font-weight: 800; text-align: right; font-variant-numeric: tabular-nums; }
.dv-num.arm { color: #b7d7fa; }
.dv-num.hp { color: #b6f5d2; }

.olp-stage-body {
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
.pd-slot.drop-ok { border-color: #5ef29d; background: rgba(94, 242, 157, 0.14); }
.pd-slot.drop-bad { border-color: #ff4d4f; background: rgba(255, 77, 79, 0.14); }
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
.doll-base { position: absolute; inset: 0; background-repeat: no-repeat; background-position: center; background-size: contain; }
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
.gold-panel { border-color: rgba(243, 198, 79, 0.45); }
.safe-panel { flex-shrink: 0; }
.bag-head { display: flex; justify-content: space-between; align-items: center; font-size: 10px; font-weight: 700; color: #93a1b0; }
.safe-lbl { color: #f3c64f; }
.bag-val { color: #93a1b0; font-variant-numeric: tabular-nums; }
.bag-grid-wrap { display: flex; justify-content: center; overflow: visible; }
.bag-grid {
  position: relative;
  display: grid;
  box-sizing: content-box;
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 4px;
}
.bag-grid.safe-border { border-color: rgba(243, 198, 79, 0.55); }
.bag-grid.grid-hover { outline: 1px dashed #f3c64f; }
.bag-cell { border: 1px solid rgba(148, 163, 184, 0.08); box-sizing: border-box; }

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
</style>
