<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { vInventoryTouchDrag } from './inventoryTouchDrag';
import { RARITY_CONFIG, RAID_COMBAT_CONFIG, WEAPON_BALLISTICS } from '@/config/gameConfig';
import { useGameStore, getEffSize } from '@/core/gameStore';
import { getAmmoTierDef } from '@/data/ammo';
import { getArmorRepairFloor } from '@/data/armor';
import { ITEM_CATALOG, getItemDef } from '@/data/items';
import { MELEE_WEAPON_SPECS } from '@/data/meleeWeapons';
import type { AmmoCaliber, EquipSlot, InventoryItem, ItemCategory, ItemDefinition } from '@/data/types';

const props = defineProps<{
  embedded?: boolean;
  sellHover?: boolean;
}>();
const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'buy-drag-start', defId: string): void;
  (e: 'buy-drag-end'): void;
}>();
const store = useGameStore();

function onShopItemDragStart(e: DragEvent, defId: string): void {
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('text/plain', `shop:${defId}`);
  }
  emit('buy-drag-start', defId);
}

type ShopTab = 'weapon' | 'melee' | 'gear' | 'repair' | 'med' | 'ammo' | 'all';
type RightTab = 'gear' | 'stash';

const activeTab = ref<ShopTab>('weapon');
const rightTab = ref<RightTab>('gear');

const TABS: { key: ShopTab; label: string }[] = [
  { key: 'weapon', label: '枪械武器' },
  { key: 'melee', label: '近战武器' },
  { key: 'gear', label: '防具背包' },
  { key: 'repair', label: '甲修套件' },
  { key: 'ammo', label: '弹药补给' },
  { key: 'med', label: '医疗药品' },
  { key: 'all', label: '全部商品' },
];

const CALIBER_LABEL: Record<AmmoCaliber, string> = {
  pistol: '手枪子弹',
  smg: '冲锋枪子弹',
  rifle: '步枪子弹',
  shotgun: '霰弹枪子弹',
  sniper: '狙击枪子弹',
};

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

const SHOP_ORDER = [
  'weapon_knife',
  'weapon_fire_axe',
  'weapon_cleaver',
  'weapon_bottle',
  ...MELEE_WEAPON_SPECS.filter(
    (s) => s.id !== 'weapon_bottle' && s.id !== 'weapon_cleaver' && s.id !== 'weapon_fire_axe'
  ).map((s) => s.id),
  'weapon_pistol',
  'weapon_glock',
  'weapon_revolver',
  'weapon_deagle',
  'weapon_smg',
  'weapon_rhino',
  'weapon_vector',
  'weapon_rifle',
  'weapon_m4a1',
  'weapon_rpk',
  'weapon_shotgun',
  'weapon_spas12',
  'weapon_m79',
  'weapon_dmr',
  'weapon_sniper',
  'helmet_lv1',
  'helmet_lv2',
  'helmet_tactical',
  'helmet_lv4',
  'helmet_nvg',
  'helmet_lv6',
  'armor_lv1',
  'armor_lv2',
  'armor_kevlar',
  'armor_lv4',
  'armor_heavy',
  'armor_lv6',
  'bag_olive',
  'bag_blue',
  'bag_red',
  'repair_lv1',
  'repair_lv2',
  'repair_lv3',
  'repair_lv4',
  'repair_lv5',
  'repair_lv6',
  'med_bandage',
  'med_ifak',
  'ammo_pistol_lv1',
  'ammo_pistol_lv2',
  'ammo_pistol_lv3',
  'ammo_pistol_lv4',
  'ammo_smg_lv1',
  'ammo_smg_lv2',
  'ammo_smg_lv3',
  'ammo_smg_lv4',
  'ammo_rifle_lv1',
  'ammo_rifle_lv2',
  'ammo_rifle_lv3',
  'ammo_rifle_lv4',
  'ammo_rifle_lv5',
  'ammo_shotgun_lv2',
  'ammo_shotgun_lv3',
  'ammo_shotgun_lv4',
  'ammo_sniper_lv3',
  'ammo_sniper_lv4',
  'ammo_sniper_lv5',
];

const isMeleeDef = (def: ItemDefinition): boolean =>
  def.category === 'weapon' && !def.weaponStats?.ballisticsKey;

const filteredItems = computed<ItemDefinition[]>(() => {
  const all = SHOP_ORDER.map((id) => ITEM_CATALOG[id]).filter(Boolean);
  if (activeTab.value === 'all') return all;
  if (activeTab.value === 'melee') return all.filter((def) => isMeleeDef(def));
  if (activeTab.value === 'weapon') return all.filter((def) => def.category === 'weapon' && !isMeleeDef(def));
  return all.filter((def) => def.category === (activeTab.value as ItemCategory));
});

const stashAmmoCounts = computed(() => {
  const counts: Record<string, number> = {};
  for (const item of store.stash) {
    counts[item.defId] = (counts[item.defId] ?? 0) + item.quantity;
  }
  return counts;
});

const selectedId = ref<string>('weapon_m4a1');

watch(
  filteredItems,
  (list) => {
    if (list.length > 0 && !list.some((i) => i.id === selectedId.value)) {
      selectedId.value = list[0].id;
    }
  },
  { immediate: true }
);

const selectedDef = computed(() => ITEM_CATALOG[selectedId.value] ?? filteredItems.value[0]);

const selectedBallistics = computed(() => {
  const key = selectedDef.value?.weaponStats?.ballisticsKey;
  return key ? WEAPON_BALLISTICS[key] : null;
});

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
const armorTierLabel = computed(() => {
  const hl = equippedHead.value?.armorLevel ?? 0;
  const bl = equippedBody.value?.armorLevel ?? 0;
  const best = Math.max(hl, bl);
  return best > 0 ? `Lv.${best} 护甲` : '无护甲';
});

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

const carryCellPx = 33;
const stashCellPx = 28;

function gridItemStyle(item: InventoryItem, cellPx: number): Record<string, string> {
  const { w, h } = getEffSize(item.defId, Boolean(item.rotated));
  return {
    left: `${(item.gridX ?? 0) * cellPx}px`,
    top: `${(item.gridY ?? 0) * cellPx}px`,
    width: `${w * cellPx}px`,
    height: `${h * cellPx}px`,
  };
}

const shopNotice = ref('');
let noticeTimer: number | null = null;
function showNotice(msg: string): void {
  shopNotice.value = msg;
  if (noticeTimer !== null) window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    shopNotice.value = '';
  }, 1800);
}

function handleBuy(def: ItemDefinition): void {
  showNotice(store.buyItem(def.id));
}

function handleSellStashItem(item: InventoryItem): void {
  const def = getItemDef(item.defId);
  if (store.sellContainerItem('stash', item.uid)) {
    showNotice(`已出售 ${def.shortName} (+${(def.baseValue * item.quantity).toLocaleString()})`);
  }
}

type CarrySource = 'pocket' | 'safe' | 'bag';
const equipDrag = ref<{ source: CarrySource | 'stash'; uid: string; slot?: EquipSlot } | null>(null);
const slotDrag = ref<EquipSlot | null>(null);
const sellDropActive = ref(false);

function startItemDrag(event: DragEvent, source: CarrySource | 'stash', item: InventoryItem): void {
  const slot = getItemDef(item.defId).equipSlot;
  equipDrag.value = { source, uid: item.uid, slot };
  slotDrag.value = null;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `item:${source}:${item.uid}`);
  }
}

function startSlotDrag(event: DragEvent, slot: EquipSlot): void {
  if (!store.loadout[slot]) {
    event.preventDefault();
    return;
  }
  slotDrag.value = slot;
  equipDrag.value = null;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `slot:${slot}`);
  }
}

function clearAllDrag(): void {
  equipDrag.value = null;
  slotDrag.value = null;
  sellDropActive.value = false;
}

function equipHeldItem(slot?: EquipSlot): void {
  const drag = equipDrag.value;
  clearAllDrag();
  if (!drag || !drag.slot) return;
  if (slot && slot !== drag.slot) {
    showNotice('请拖到高亮的装备槽');
    return;
  }
  const ok = store.equipItemFromContainer(drag.source, drag.uid, drag.slot);
  showNotice(ok ? '已装备' : '无法换装，请检查旧装备的收纳空间');
}

function onGridDrop(event: DragEvent, target: CarrySource | 'stash', cellPx: number): void {
  const gridEl = event.currentTarget as HTMLElement | null;
  let gx = 0;
  let gy = 0;
  if (gridEl) {
    const rect = gridEl.getBoundingClientRect();
    gx = Math.max(0, Math.floor((event.clientX - rect.left) / cellPx));
    gy = Math.max(0, Math.floor((event.clientY - rect.top) / cellPx));
  }

  // 从已装备槽位拖入网格 -> 卸下到对应容器
  if (slotDrag.value) {
    const slot = slotDrag.value;
    clearAllDrag();
    store.unequipSlot(slot, target);
    return;
  }

  // 从商店商品拖入网格 -> 购买
  const raw = event.dataTransfer?.getData('text/plain') ?? '';
  if (raw.startsWith('shop:')) {
    const defId = raw.slice(5);
    const def = ITEM_CATALOG[defId];
    clearAllDrag();
    if (def) handleBuy(def);
    return;
  }

  const drag = equipDrag.value;
  clearAllDrag();
  if (!drag) return;
  const ok = store.moveOrTransferGridItem(drag.source, target, drag.uid, gx, gy);
  if (!ok && drag.source !== target) {
    // 若指定格子被占用，尝试自动寻找目标容器的空位
    const cols = target === 'stash' ? store.stashCols : target === 'pocket' ? store.pocketCols : target === 'safe' ? store.safeCols : store.bagCols;
    const rows = target === 'stash' ? store.stashRows : target === 'pocket' ? store.pocketRows : target === 'safe' ? store.safeRows : store.bagRows;
    outer: for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (store.moveOrTransferGridItem(drag.source, target, drag.uid, x, y)) break outer;
      }
    }
  }
}

function onMarketSellDrop(event: DragEvent): void {
  const drag = equipDrag.value;
  clearAllDrag();
  if (!drag) {
    event.preventDefault();
    return;
  }
  const ok = store.sellContainerItem(drag.source, drag.uid);
  if (ok) showNotice('已售出物品');
}

function handleSellContainerItem(source: CarrySource | 'stash', item: InventoryItem): void {
  const def = getItemDef(item.defId);
  const price = def.baseValue * item.quantity;
  const ok = store.sellContainerItem(source, item.uid);
  if (ok) showNotice(`已出售 ${def.shortName} (+${price.toLocaleString()} G)`);
}

function handleUnequip(slot: EquipSlot): void {
  store.unequipSlot(slot, 'stash');
}
</script>

<template>
  <div :class="props.embedded ? 'shop-embedded' : 'shop-backdrop'" @click.self="!props.embedded && emit('close')">
    <div :class="props.embedded ? 'shop-embedded-inner' : 'shop-modal'" data-drop-shop="1">
      <header class="shop-head" :class="{ 'is-embedded': props.embedded }">
        <div class="head-left">
          <span v-if="!props.embedded" class="tag">TRADING POST</span>
          <h2>{{ props.embedded ? '黑市商店' : '黑市交易行' }}</h2>
          <span v-if="shopNotice" class="shop-notice">{{ shopNotice }}</span>
        </div>
        <div class="head-right">
          <span v-if="!props.embedded" class="balance">{{ store.roubles.toLocaleString() }} G</span>
          <span v-else class="drag-tip">拖入售出 · 拖出购买</span>
          <button class="close-btn" @click="emit('close')">{{ props.embedded ? '返回整备' : '✕ 关闭' }}</button>
        </div>
      </header>

      <div v-if="props.embedded && props.sellHover" class="sell-drop-banner">
        <span>松开即可快速售出</span>
      </div>

      <!-- TWO MODULES: Left (Trading Post + Item Detail) | Right (Personal Gear <-> Stash) -->
      <div class="shop-two-col" :class="{ 'is-embedded': props.embedded }">
        <!-- MODULE 1 (LEFT): Trading Post (tabs + grid + item details) -->
        <section
          class="market-module"
          :class="{ 'is-sell-drop': sellDropActive && equipDrag }"
          @dragover.prevent="equipDrag && (sellDropActive = true)"
          @dragleave="sellDropActive = false"
          @drop.prevent="onMarketSellDrop"
        >
          <nav class="cat-top-tabs">
            <button
              v-for="tab in TABS"
              :key="tab.key"
              class="cat-top-btn"
              :class="{ active: activeTab === tab.key }"
              @click="activeTab = tab.key"
            >
              {{ tab.label }}
            </button>
          </nav>

          <div class="market-inner">
            <div class="cards-pane">
              <div class="cards-grid">
                <div
                  v-for="def in filteredItems"
                  :key="def.id"
                  class="clean-card"
                  :class="[`rarity-${def.rarity}`, { selected: selectedDef?.id === def.id }]"
                  draggable="true"
                  title="单击查看详情 · 双击快速购买"
                  @click="selectedId = def.id"
                  @dblclick="handleBuy(def)"
                  @dragstart="onShopItemDragStart($event, def.id)"
                  @dragend="emit('buy-drag-end')"
                >
                  <div class="c-name">{{ def.name }}</div>
                  <div class="c-media">
                    <img v-if="def.icon" :src="def.icon" class="pixel-art c-icon" />
                    <div v-else class="c-badge">{{ def.shortName }}</div>
                  </div>
                  <div class="c-footer">
                    <small v-if="def.category === 'ammo'" class="c-stock">仓库 {{ stashAmmoCounts[def.id] ?? 0 }} 发</small>
                    <span class="c-price">{{ def.baseValue.toLocaleString() }}</span>
                  </div>
                </div>
              </div>
            </div>

            <aside v-if="selectedDef" class="detail-pane">
              <div class="d-title-row">
                <h3 :style="{ color: RARITY_CONFIG[selectedDef.rarity].color }">{{ selectedDef.name }}</h3>
                <span class="d-size">{{ selectedDef.gridW }}×{{ selectedDef.gridH }}格 · {{ selectedDef.weightKg }}kg</span>
              </div>

              <div class="d-preview">
                <img v-if="selectedDef.icon" :src="selectedDef.icon" class="pixel-art d-img" />
                <div v-else class="d-badge">{{ selectedDef.shortName }}</div>
              </div>

              <p class="d-desc">{{ selectedDef.description }}</p>

              <div v-if="selectedBallistics" class="stats-block">
                <div class="stat-bar-row">
                  <div class="sb-top">
                    <span>基础伤害</span>
                    <strong>{{ selectedBallistics.pelletDamage ?? selectedBallistics.damage }}</strong>
                  </div>
                  <div class="sb-track">
                    <div
                      class="sb-fill"
                      :style="{ width: `${Math.min(100, selectedBallistics.pelletDamage ?? selectedBallistics.damage)}%` }"
                    ></div>
                  </div>
                </div>
                <div class="stat-bar-row">
                  <div class="sb-top">
                    <span>优势射程</span>
                    <strong>{{ selectedBallistics.maxRangeM }} 米</strong>
                  </div>
                  <div class="sb-track">
                    <div
                      class="sb-fill"
                      :style="{ width: `${Math.min(100, (selectedBallistics.maxRangeM / 70) * 100)}%` }"
                    ></div>
                  </div>
                </div>
                <div class="stat-bar-row">
                  <div class="sb-top">
                    <span>腰射精度</span>
                    <strong>{{ Math.round((1 - Math.min(0.9, selectedBallistics.hipSpread)) * 100) }}</strong>
                  </div>
                  <div class="sb-track">
                    <div
                      class="sb-fill"
                      :style="{ width: `${Math.round((1 - Math.min(0.9, selectedBallistics.hipSpread)) * 100)}%` }"
                    ></div>
                  </div>
                </div>
                <div class="stat-bar-row">
                  <div class="sb-top">
                    <span>瞄射精度</span>
                    <strong>{{ Math.round((1 - Math.min(0.9, selectedBallistics.aimSpread)) * 100) }}</strong>
                  </div>
                  <div class="sb-track">
                    <div
                      class="sb-fill"
                      :style="{ width: `${Math.round((1 - Math.min(0.9, selectedBallistics.aimSpread)) * 100)}%` }"
                    ></div>
                  </div>
                </div>
                <div class="kv-list">
                  <div class="kv-row"><span>射速</span><strong>{{ Math.round(60000 / selectedBallistics.fireIntervalMs) }} 发/分</strong></div>
                  <div class="kv-row"><span>弹匣容量</span><strong>{{ selectedBallistics.infiniteAmmo ? '无限' : `${selectedBallistics.magSize} 发` }}</strong></div>
                  <div class="kv-row"><span>开火模式</span><strong>{{ selectedBallistics.fireMode === 'auto' ? '全自动' : '半自动' }}</strong></div>
                  <div class="kv-row"><span>弹道初速</span><strong>{{ selectedBallistics.bulletSpeedMps }} 米/秒</strong></div>
                  <div class="kv-row"><span>移速惩罚</span><strong>-{{ Math.round(selectedBallistics.moveSpeedPenalty * 100) }}%</strong></div>
                  <div class="kv-row"><span>适用口径</span><strong>{{ selectedDef.ammoCaliber ? CALIBER_LABEL[selectedDef.ammoCaliber] : '无需弹药' }}</strong></div>
                </div>
              </div>

              <div v-else-if="selectedDef.armorLevel" class="kv-list">
                <div class="kv-row"><span>防护等级</span><strong>Lv.{{ selectedDef.armorLevel }} 护甲</strong></div>
                <div class="kv-row"><span>初始最大耐久</span><strong>{{ selectedDef.armorBonus }}</strong></div>
                <div class="kv-row"><span>最低维修下限</span><strong>{{ getArmorRepairFloor(selectedDef.armorLevel) }} (30%)</strong></div>
              </div>

              <div v-else-if="selectedDef.ammoLevel" class="kv-list">
                <div class="kv-row"><span>适用枪械</span><strong>{{ selectedDef.ammoCaliber ? CALIBER_LABEL[selectedDef.ammoCaliber] : '通用' }}</strong></div>
                <div class="kv-row"><span>穿甲等级</span><strong>Lv.{{ selectedDef.ammoLevel }} 穿甲</strong></div>
                <div class="kv-row"><span>伤害倍率</span><strong>×{{ getAmmoTierDef(selectedDef.ammoLevel).damageMultiplier }}</strong></div>
              </div>

              <div v-else class="kv-list">
                <div v-if="selectedDef.repairTier" class="kv-row"><span>甲修等级</span><strong>Lv.{{ selectedDef.repairTier }}</strong></div>
                <div v-if="selectedDef.repairStock" class="kv-row"><span>维修存量</span><strong>{{ selectedDef.repairStock }} 点</strong></div>
                <div v-if="selectedDef.healAmount" class="kv-row"><span>生命恢复</span><strong>+{{ selectedDef.healAmount }} HP</strong></div>
                <div v-if="selectedDef.bagCols" class="kv-row"><span>携行容量</span><strong>{{ selectedDef.bagCols }}×{{ selectedDef.bagRows }} 格</strong></div>
                <div v-if="selectedDef.category === 'weapon' && selectedDef.weaponStats" class="kv-row">
                  <span>近战伤害</span><strong>{{ selectedDef.weaponStats.damage }}</strong>
                </div>
              </div>

              <button
                class="buy-btn"
                :disabled="store.roubles < selectedDef.baseValue"
                @click="handleBuy(selectedDef)"
              >
                购买商品 · {{ selectedDef.baseValue.toLocaleString() }}
              </button>
            </aside>
          </div>
        </section>

        <!-- MODULE 2 (RIGHT): Personal Gear <-> Stash toggle (matches Hideout gear panel) -->
        <aside v-if="!props.embedded" class="right-module">
          <div class="right-switch-head">
            <button
              type="button"
              class="rs-btn"
              :class="{ active: rightTab === 'gear' }"
              @click="rightTab = 'gear'"
            >
              个人装备
            </button>
            <button
              type="button"
              class="rs-btn"
              :class="{ active: rightTab === 'stash' }"
              @click="rightTab = 'stash'"
            >
              仓库 ({{ store.stashCols }}×{{ store.stashRows }})
            </button>
          </div>

          <!-- Personal Gear (matches Hideout gear-only panel) -->
          <div v-if="rightTab === 'gear'" v-inventory-touch-drag="equipHeldItem" class="gear-view">
            <div class="gear-panel-head">
              <span>{{ equipDrag ? '松手装备，或拖到高亮槽位' : '角色整备' }}</span>
              <span class="armor-chip">{{ armorTierLabel }}</span>
            </div>

            <div class="operator-stage">
              <div class="div-vitals">
                <div class="dv-row">
                  <span class="dv-lbl arm">ARM</span>
                  <div
                    class="dv-segs"
                    :style="{
                      gridTemplateColumns: `repeat(${armorSegCount}, minmax(0, 1fr))`,
                      gap: armorSegCount > 10 ? '2px' : '4px',
                    }"
                  >
                    <div v-for="i in armorSegCount" :key="`a-${i}`" class="dv-seg arm">
                      <div
                        class="dv-seg-fill arm"
                        :style="{ width: `${maxArmor > 0 ? segFillPct(totalArmor, i, 25) : 0}%` }"
                      ></div>
                    </div>
                  </div>
                  <span class="dv-num arm">{{ totalArmor }}</span>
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
                    <div v-for="i in hpSegCount" :key="`h-${i}`" class="dv-seg hp">
                      <div
                        class="dv-seg-fill hp"
                        :style="{ width: `${segFillPct(maxHp, i, 25)}%` }"
                      ></div>
                    </div>
                  </div>
                  <span class="dv-num hp">{{ maxHp }}</span>
                </div>
              </div>

              <div class="stage-body">
                <div class="pd-side-col">
                  <div
                    class="pd-slot"
                    :class="{ 'equip-target': equipDrag?.slot === 'head' }"
                    :draggable="Boolean(equippedHead)"
                    @dragstart="startSlotDrag($event, 'head')"
                    @dragend="clearAllDrag"
                    @dragover.prevent
                    @drop.stop.prevent="equipHeldItem('head')"
                    :title="equippedHead ? `${equippedHead.name}（拖动/双击卸下）` : '头盔槽（空）'"
                    @dblclick="equippedHead && handleUnequip('head')"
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
                    :class="{ 'equip-target': equipDrag?.slot === 'backpack' }"
                    :draggable="Boolean(equippedBag)"
                    @dragstart="startSlotDrag($event, 'backpack')"
                    @dragend="clearAllDrag"
                    @dragover.prevent
                    @drop.stop.prevent="equipHeldItem('backpack')"
                    :title="equippedBag ? `${equippedBag.name}（拖动/双击卸下）` : '背包槽（空）'"
                    @dblclick="equippedBag && handleUnequip('backpack')"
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

                <div class="stage-doll-center" @dragover.prevent @drop.prevent="equipHeldItem()">
                  <div class="paper-doll">
                    <img
                      v-if="equippedBag?.rigVisual && GEAR_OVERLAY_SRC[equippedBag.rigVisual.textureKey]"
                      :src="GEAR_OVERLAY_SRC[equippedBag.rigVisual.textureKey]"
                      class="doll-bag pixel-art"
                    />
                    <div
                      class="doll-base pixel-art"
                      :style="{
                        backgroundImage: `url('${store.activeOperatorDef.standSrc ?? store.activeOperatorDef.sheetSrc}')`,
                        backgroundSize: store.activeOperatorDef.standSrc ? 'contain' : '384px 96px',
                      }"
                    ></div>
                    <img
                      v-if="equippedBody?.rigVisual && !store.activeOperatorDef.standSrc && GEAR_OVERLAY_SRC[equippedBody.rigVisual.textureKey]"
                      :src="GEAR_OVERLAY_SRC[equippedBody.rigVisual.textureKey]"
                      class="doll-layer pixel-art"
                    />
                    <img
                      v-if="equippedHead?.rigVisual && !store.activeOperatorDef.standSrc && GEAR_OVERLAY_SRC[equippedHead.rigVisual.textureKey]"
                      :src="GEAR_OVERLAY_SRC[equippedHead.rigVisual.textureKey]"
                      class="doll-layer doll-head pixel-art"
                    />
                  </div>
                  <span class="stage-op-tag">{{ store.activeOperatorDef.name }}</span>
                </div>

                <div class="pd-side-col">
                  <div
                    class="pd-slot"
                    :class="{ 'equip-target': equipDrag?.slot === 'body' }"
                    :draggable="Boolean(equippedBody)"
                    @dragstart="startSlotDrag($event, 'body')"
                    @dragend="clearAllDrag"
                    @dragover.prevent
                    @drop.stop.prevent="equipHeldItem('body')"
                    :title="equippedBody ? `${equippedBody.name}（拖动/双击卸下）` : '护甲槽（空）'"
                    @dblclick="equippedBody && handleUnequip('body')"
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
                    :class="{ 'equip-target': equipDrag?.slot === 'weapon' }"
                    :draggable="Boolean(equippedWeapon)"
                    @dragstart="startSlotDrag($event, 'weapon')"
                    @dragend="clearAllDrag"
                    @dragover.prevent
                    @drop.stop.prevent="equipHeldItem('weapon')"
                    :title="equippedWeapon ? `${equippedWeapon.name}（拖动/双击卸下）` : '主武器槽（空）'"
                    @dblclick="equippedWeapon && handleUnequip('weapon')"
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
              <div class="bag-section flex-1 pocket-panel">
                <div class="bag-head"><span class="safe-lbl">随身口袋 (5×1)</span></div>
                <div class="bag-grid-wrap">
                  <div
                    class="bag-grid"
                    :style="{
                      width: `${store.pocketCols * carryCellPx}px`,
                      height: `${store.pocketRows * carryCellPx}px`,
                      gridTemplateColumns: `repeat(${store.pocketCols}, ${carryCellPx}px)`,
                      gridTemplateRows: `repeat(${store.pocketRows}, ${carryCellPx}px)`,
                    }"
                    @dragover.prevent
                    @drop.stop.prevent="onGridDrop($event, 'pocket', carryCellPx)"
                  >
                    <div v-for="idx in store.pocketCols * store.pocketRows" :key="idx" class="bag-cell"></div>
                    <div
                      v-for="item in store.pockets"
                      :key="item.uid"
                      class="grid-item"
                      draggable="true"
                      @dragstart="startItemDrag($event, 'pocket', item)"
                      @dragend="clearAllDrag"
                      @contextmenu.prevent.stop="handleSellContainerItem('pocket', item)"
                      :class="`rarity-${getItemDef(item.defId).rarity}`"
                      :style="gridItemStyle(item, carryCellPx)"
                      :title="`${getItemDef(item.defId).name}（拖动移格/售出 · 右键出售）`"
                    >
                      <img v-if="getItemDef(item.defId).icon" :src="getItemDef(item.defId).icon" class="pixel-art g-icon" />
                      <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div class="bag-section safe-box-panel">
                <div class="bag-head"><span class="safe-lbl">安全箱 ({{ store.safeCols }}×{{ store.safeRows }})</span></div>
                <div class="bag-grid-wrap">
                  <div
                    class="bag-grid safe-border"
                    :style="{
                      width: `${store.safeCols * carryCellPx}px`,
                      height: `${store.safeRows * carryCellPx}px`,
                      gridTemplateColumns: `repeat(${store.safeCols}, ${carryCellPx}px)`,
                      gridTemplateRows: `repeat(${store.safeRows}, ${carryCellPx}px)`,
                    }"
                    @dragover.prevent
                    @drop.stop.prevent="onGridDrop($event, 'safe', carryCellPx)"
                  >
                    <div v-for="idx in store.safeCols * store.safeRows" :key="idx" class="bag-cell"></div>
                    <div
                      v-for="item in store.safeBox"
                      :key="item.uid"
                      class="grid-item"
                      draggable="true"
                      @dragstart="startItemDrag($event, 'safe', item)"
                      @dragend="clearAllDrag"
                      @contextmenu.prevent.stop="handleSellContainerItem('safe', item)"
                      :class="`rarity-${getItemDef(item.defId).rarity}`"
                      :style="gridItemStyle(item, carryCellPx)"
                      :title="`${getItemDef(item.defId).name}（拖动移格/售出 · 右键出售）`"
                    >
                      <img v-if="getItemDef(item.defId).icon" :src="getItemDef(item.defId).icon" class="pixel-art g-icon" />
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
                  :style="{
                    width: `${store.bagCols * carryCellPx}px`,
                    height: `${store.bagRows * carryCellPx}px`,
                    gridTemplateColumns: `repeat(${store.bagCols}, ${carryCellPx}px)`,
                    gridTemplateRows: `repeat(${store.bagRows}, ${carryCellPx}px)`,
                  }"
                  @dragover.prevent
                  @drop.stop.prevent="onGridDrop($event, 'bag', carryCellPx)"
                >
                  <div v-for="idx in store.bagCols * store.bagRows" :key="idx" class="bag-cell"></div>
                  <div
                    v-for="item in store.raidBackpack"
                    :key="item.uid"
                    class="grid-item"
                    draggable="true"
                    @dragstart="startItemDrag($event, 'bag', item)"
                    @dragend="clearAllDrag"
                    @contextmenu.prevent.stop="handleSellContainerItem('bag', item)"
                    :class="`rarity-${getItemDef(item.defId).rarity}`"
                    :style="gridItemStyle(item, carryCellPx)"
                    :title="`${getItemDef(item.defId).name}（拖动移格/售出 · 右键出售）`"
                  >
                    <img v-if="getItemDef(item.defId).icon" :src="getItemDef(item.defId).icon" class="pixel-art g-icon" />
                    <span v-if="item.quantity > 1" class="g-qty">x{{ item.quantity }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Stash Grid (Click/Right-click to Sell) -->
          <div v-else class="stash-view">
            <div class="stash-tip-row">
              <span>点击/右键物品快速出售</span>
              <span class="balance-mini">{{ store.stash.length }} 件</span>
            </div>
            <div class="stash-scroll">
              <div
                class="stash-grid"
                :style="{
                  width: `${store.stashCols * stashCellPx}px`,
                  height: `${store.stashRows * stashCellPx}px`,
                  gridTemplateColumns: `repeat(${store.stashCols}, ${stashCellPx}px)`,
                  gridTemplateRows: `repeat(${store.stashRows}, ${stashCellPx}px)`,
                }"
                @dragover.prevent
                @drop.stop.prevent="onGridDrop($event, 'stash', stashCellPx)"
              >
                <div v-for="idx in store.stashCols * store.stashRows" :key="idx" class="bag-cell"></div>
                <div
                  v-for="item in store.stash"
                  :key="item.uid"
                  class="grid-item stash-sellable"
                  draggable="true"
                  @dragstart="startItemDrag($event, 'stash', item)"
                  @dragend="clearAllDrag"
                  :class="`rarity-${getItemDef(item.defId).rarity}`"
                  :style="gridItemStyle(item, stashCellPx)"
                  :title="`${getItemDef(item.defId).name} · 拖动移格/售出 · 双击/右键出售 (+${(getItemDef(item.defId).baseValue * item.quantity).toLocaleString()})`"
                  @dblclick.stop="handleSellStashItem(item)"
                  @contextmenu.prevent.stop="handleSellStashItem(item)"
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
          </div>
        </aside>
      </div>
    </div>
  </div>
</template>

<style scoped>
.shop-backdrop {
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
.shop-modal {
  width: min(1140px, 97vw);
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
.shop-head {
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
.shop-head h2 { margin: 0; font-size: 16px; color: #f3c64f; letter-spacing: 0.02em; }
.shop-notice {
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

/* TWO MODULES: Left (Personal Gear <-> Stash) | Right (Trading Post + Item Detail) */
.shop-two-col {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 316px minmax(0, 1fr);
  gap: 10px;
}

/* MODULE 1: Trading Post */
.market-module {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-height: 0;
  min-width: 0;
  border-radius: 8px;
  transition: box-shadow 0.15s ease, outline-color 0.15s ease;
}
.market-module.is-sell-drop {
  outline: 2px dashed #f5b942;
  outline-offset: 2px;
  box-shadow: 0 0 18px rgba(245, 185, 66, 0.25);
}
.cat-top-tabs {
  display: flex;
  flex-wrap: nowrap;
  gap: 5px;
  overflow-x: auto;
  flex-shrink: 0;
}
.cat-top-btn {
  padding: 6px 11px;
  font-size: 12px;
  font-weight: 700;
  color: #8a97a6;
  background: #171e26;
  border: 1px solid #28323f;
  border-radius: 6px;
  white-space: nowrap;
  cursor: pointer;
}
.cat-top-btn:hover { color: #e6edf5; border-color: #4f88c6; }
.cat-top-btn.active {
  color: #ffffff;
  border-color: #4f88c6;
  background: #1e2c3a;
}
.market-inner {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 256px;
  gap: 8px;
}
.cards-pane {
  overflow-y: auto;
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 8px;
  padding: 8px;
  min-height: 0;
}
.cards-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
}
.clean-card {
  background: #161d25;
  border: 1px solid #26313d;
  border-radius: 6px;
  padding: 7px 8px;
  height: 98px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  cursor: pointer;
  transition: border-color 0.12s, background 0.12s;
}
.clean-card:hover { background: #1e2630; }
.clean-card.selected {
  border-color: #f3c64f !important;
  background: #1e2c3a;
}
.clean-card.rarity-common { border-left: 3px solid #d8dee6; }
.clean-card.rarity-uncommon { border-left: 3px solid #2ecc71; }
.clean-card.rarity-rare { border-left: 3px solid #3498db; }
.clean-card.rarity-epic { border-left: 3px solid #b469ff; }
.clean-card.rarity-legendary { border-left: 3px solid #f3c64f; }
.clean-card.rarity-mythic { border-left: 3px solid #ff4d4f; }
.c-name { font-size: 11.5px; font-weight: 700; color: #e4e8ec; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.c-media { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 2px 0; overflow: hidden; }
.c-icon { width: 88%; height: 62px; max-width: 118px; max-height: 100%; object-fit: contain; image-rendering: pixelated; }
.c-badge { background: #1d252f; border: 1px solid #33404f; padding: 4px 7px; font-size: 11px; font-weight: 700; color: #f3c64f; }
.c-footer { display: flex; flex-shrink: 0; align-items: baseline; gap: 4px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.c-stock { font-size: 10px; line-height: 12px; color: #aebdca; }
.c-price { margin-left: auto; font-size: 11.5px; font-weight: 800; color: #f3c64f; }

.detail-pane {
  background: #161d25;
  border: 1px solid #26313d;
  border-radius: 8px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  min-height: 0;
}
.d-title-row { display: flex; flex-direction: column; gap: 2px; }
.d-title-row h3 { margin: 0; font-size: 14.5px; }
.d-size { font-size: 10.5px; color: #7e8a98; }
.d-preview {
  height: 78px;
  background: #141920;
  border: 1px solid #262e38;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
}
.d-img { width: 86%; height: 70px; max-width: 156px; object-fit: contain; image-rendering: pixelated; }
.d-badge { font-size: 14px; font-weight: 800; color: #f3c64f; }
.d-desc { margin: 0; font-size: 10.5px; color: #8d99a8; line-height: 1.4; }
.stats-block { display: flex; flex-direction: column; gap: 6px; }
.stat-bar-row { display: flex; flex-direction: column; gap: 2px; }
.sb-top { display: flex; justify-content: space-between; font-size: 10.5px; color: #aeb8c4; }
.sb-track { height: 4px; background: #1d242d; overflow: hidden; }
.sb-fill { height: 100%; background: #8da4be; }
.kv-list { display: flex; flex-direction: column; gap: 4px; border-top: 1px solid #222932; padding-top: 6px; }
.kv-row { display: flex; justify-content: space-between; font-size: 10.5px; color: #8f9ba8; }
.kv-row strong { color: #e4e8ec; }
.buy-btn {
  margin-top: auto;
  padding: 10px;
  background: linear-gradient(180deg, #f3c64f 0%, #d4a12a 100%);
  color: #161105;
  border: none;
  font-size: 12.5px;
  font-weight: 800;
  cursor: pointer;
}
.buy-btn:disabled { opacity: 0.4; cursor: not-allowed; }

/* MODULE 2: Right Panel (Personal Gear <-> Stash) */
.right-module {
  order: -1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  background: #161d25;
  border: 1px solid #26313d;
  border-radius: 8px;
  padding: 10px;
}
.right-switch-head {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  flex-shrink: 0;
}
.rs-btn {
  padding: 6px 8px;
  font-size: 12px;
  font-weight: 800;
  color: #8a97a6;
  background: #171e26;
  border: 1px solid #28323f;
  border-radius: 6px;
  cursor: pointer;
}
.rs-btn.active {
  color: #ffffff;
  border-color: #4f88c6;
  background: #1e2c3a;
}

.gear-view {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.gear-panel-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11.5px;
  font-weight: 800;
  color: #e2e8f0;
}
.armor-chip {
  font-size: 10px;
  color: #7dd3fc;
  border: 1px solid rgba(56, 189, 248, 0.45);
  background: rgba(14, 165, 233, 0.12);
  padding: 1px 6px;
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
.pd-slot.equip-target { outline: 2px solid #eab65c; outline-offset: -2px; }
.pd-slot:hover { border-color: #f3c64f; background: #1e2c3a; }
.slot-title { font-size: 9px; font-weight: 700; color: #f1f5f9; }
.pd-icon {
  width: 100%;
  height: 46px;
  box-sizing: border-box;
  background: rgba(6, 9, 13, 0.7);
  border: 1px solid rgba(175, 192, 212, 0.16);
  display: flex;
  align-items: center;
  justify-content: center;
}
.slot-img { width: 38px; height: 38px; object-fit: contain; pointer-events: none; }
.slot-empty { font-size: 18px; color: #475569; }
.pd-name { font-size: 9.5px; text-align: center; color: #f1f5f9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pd-name.empty { color: #6b7280; }

.stage-doll-center { position: relative; display: flex; align-items: center; justify-content: center; }
.paper-doll {
  position: relative;
  width: 96px;
  height: 96px;
  transform: scale(0.84);
  transform-origin: center center;
  animation: dollBreathTrader 1.8s ease-in-out infinite;
  pointer-events: none;
}
@keyframes dollBreathTrader {
  0%, 100% { transform: scale(0.84) translateY(0); }
  50% { transform: scale(0.84, 0.87) translateY(-1px); }
}
.doll-bag { position: absolute; left: 12px; top: 28px; width: 42px; height: 42px; }
.doll-base { position: absolute; inset: 0; background-position: center center; background-repeat: no-repeat; background-size: contain; }
.doll-layer { position: absolute; inset: 0; width: 96px; height: 96px; }
.doll-head { transform: scale(0.68, 0.72); transform-origin: 50% 14%; }
.doll-weapon { position: absolute; left: 28px; top: 28px; width: 48px; height: 48px; transform: rotate(8deg); }
.doll-weapon.is-knife { left: 56px; top: 52px; width: 24px; height: 24px; transform: rotate(-18deg); }
.stage-op-tag {
  position: absolute;
  bottom: 0;
  font-size: 9.5px;
  font-weight: 700;
  color: #ffb86c;
  background: rgba(10, 14, 18, 0.85);
  border: 1px solid rgba(255, 140, 26, 0.35);
  padding: 1px 7px;
  border-radius: 3px;
}

.carry-split { display: flex; gap: 6px; align-items: stretch; min-width: 0; }
.flex-1 { flex: 1; }
.bag-section {
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 6px;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  box-sizing: border-box;
}
.pocket-panel, .safe-box-panel { border-color: rgba(243, 198, 79, 0.45); }
.safe-box-panel { flex-shrink: 0; }
.bag-head { display: flex; justify-content: space-between; font-size: 10px; font-weight: 700; color: #93a1b0; }
.safe-lbl { color: #f3c64f; }
.bag-val { color: #f3c64f; font-variant-numeric: tabular-nums; }
.bag-grid-wrap { display: flex; justify-content: center; }
.bag-grid { position: relative; display: grid; box-sizing: content-box; background: #0d1217; border: 1px solid #283340; border-radius: 4px; }
.safe-border { border-color: rgba(243, 198, 79, 0.6) !important; }
.bag-cell { width: 100%; height: 100%; border-right: 1px solid #1c222a; border-bottom: 1px solid #1c222a; }
.grid-item {
  position: absolute;
  z-index: 4;
  background: rgba(26, 33, 41, 0.94);
  border: 1px solid #3b4756;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 1px;
}
.stash-sellable { cursor: pointer; }
.stash-sellable:hover { border-color: #f3c64f; z-index: 6; }
.grid-item.rarity-common { border-color: #d8dee6aa; }
.grid-item.rarity-uncommon { border-color: #2ecc71cc; }
.grid-item.rarity-rare { border-color: #3498dbcc; }
.grid-item.rarity-epic { border-color: #b469ffcc; }
.grid-item.rarity-legendary { border-color: #f3c64fdd; }
.grid-item.rarity-mythic { border-color: #ff4d4fee; }
.g-icon { max-width: 86%; max-height: 86%; object-fit: contain; pointer-events: none; }
.img-rot { transform: rotate(90deg); }
.g-cat { font-size: 9px; font-weight: 700; color: #aeb8c4; }
.g-qty { position: absolute; right: 2px; bottom: 0; font-size: 8.5px; font-weight: 700; color: #f3c64f; pointer-events: none; }

.stash-view { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 6px; }
.stash-tip-row { display: flex; justify-content: space-between; font-size: 10.5px; color: #fbbf24; }
.balance-mini { color: #94a3b8; }
.stash-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 6px;
  padding: 6px;
}
.stash-grid { position: relative; display: grid; background: #0d1217; border: 1px solid #283340; border-radius: 4px; flex-shrink: 0; }

/* Embedded fallback */
.shop-embedded { display: flex; flex-direction: column; height: 100%; min-height: 0; width: 100%; position: relative; }
.shop-embedded-inner { display: flex; flex-direction: column; height: 100%; min-height: 0; position: relative; }
.shop-two-col.is-embedded { grid-template-columns: minmax(0, 1fr); }
.drag-tip { font-size: 10px; color: #f3c64f; opacity: 0.85; }
.sell-drop-banner {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(245, 158, 11, 0.18);
  border: 2px dashed #f3c64f;
  pointer-events: none;
}
.sell-drop-banner span {
  padding: 8px 16px;
  background: rgba(12, 16, 22, 0.92);
  border: 1px solid #f3c64f;
  color: #f3c64f;
  font-size: 14px;
  font-weight: 800;
}
@media (max-width: 980px) {
  .market-inner { grid-template-columns: minmax(0, 1fr) 210px; }
  .cards-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
