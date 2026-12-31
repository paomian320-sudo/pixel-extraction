<script setup lang="ts">
import { computed } from 'vue';
import { RARITY_CONFIG, WEAPON_BALLISTICS } from '@/config/gameConfig';
import { getItemDef } from '@/data/items';
import type { EquipSlot, InventoryItem } from '@/data/types';
import { AFFIX_TIER_META, getHighestAffixTier, normalizeWeaponAffixes } from '@/data/weaponAffixes';
import { useGameStore, type GridContainerKind } from '@/core/gameStore';
import { getUpgradePoints } from '@/systems/WeaponUpgradeSystem';

const props = defineProps<{
  location: GridContainerKind | 'equipped';
  uid: string;
  dockLeft?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  'open-upgrade': [];
}>();

const store = useGameStore();

const itemInstance = computed<{
  defId: string;
  quantity: number;
  durability?: number;
  maxDurability?: number;
  upgradePoints: number;
  affixCount: number;
  affixColor: string;
} | null>(() => {
  if (props.location === 'equipped') {
    const slot = props.uid as EquipSlot;
    const defId = store.loadout[slot];
    if (!defId) return null;
    const armorState =
      slot === 'head'
        ? store.loadout.headArmor
        : slot === 'body'
          ? store.loadout.bodyArmor
          : null;
    const affixes = slot === 'weapon' ? normalizeWeaponAffixes(store.loadout.weaponAffixes) : [];
    const tier = affixes.length ? getHighestAffixTier(affixes) : null;
    return {
      defId,
      quantity: 1,
      durability: armorState?.currentDurability,
      maxDurability: armorState?.maxDurability,
      upgradePoints: slot === 'weapon' ? getUpgradePoints(store.loadout.weaponUpgrade) : 0,
      affixCount: affixes.length,
      affixColor: tier ? AFFIX_TIER_META[tier].color : '#94a3b8',
    };
  }
  const list: InventoryItem[] =
    props.location === 'stash'
      ? store.stash
      : props.location === 'pocket'
        ? store.pockets
        : props.location === 'safe'
          ? store.safeBox
          : store.raidBackpack;
  const found = list.find((i) => i.uid === props.uid);
  if (!found) return null;
  const affixes = normalizeWeaponAffixes(found.weaponAffixes);
  const tier = affixes.length ? getHighestAffixTier(affixes) : null;
  return {
    defId: found.defId,
    quantity: found.quantity,
    durability: found.durability,
    maxDurability: found.maxDurability,
    upgradePoints: getUpgradePoints(found.weaponUpgrade),
    affixCount: affixes.length,
    affixColor: tier ? AFFIX_TIER_META[tier].color : '#94a3b8',
  };
});

const itemDef = computed(() =>
  itemInstance.value ? getItemDef(itemInstance.value.defId) : null
);
const rarityMeta = computed(() =>
  itemDef.value ? RARITY_CONFIG[itemDef.value.rarity] : RARITY_CONFIG.common
);
const isModifiableWeapon = computed(() => {
  const def = itemDef.value;
  return Boolean(def && def.category === 'weapon' && def.id !== 'weapon_knife' && def.weaponStats?.ballisticsKey);
});
const statRows = computed(() => {
  const def = itemDef.value;
  const inst = itemInstance.value;
  if (!def || !inst) return [];
  const rows: { label: string; value: string; accent?: string }[] = [];
  if (def.category === 'weapon' && def.weaponStats) {
    const b = def.weaponStats.ballisticsKey ? WEAPON_BALLISTICS[def.weaponStats.ballisticsKey] : null;
    rows.push({
      label: '伤害',
      value: `${b ? (b.pelletDamage ?? b.damage) : def.weaponStats.damage}`,
      accent: '#fbbf24',
    });
    if (b && b.magSize > 0) {
      rows.push({ label: '弹匣', value: `${b.magSize} 发` });
    }
    if (def.weaponStats.fireRateMs > 0) {
      rows.push({ label: '射速', value: `${(1000 / def.weaponStats.fireRateMs).toFixed(1)} /s` });
    }
  }
  if (def.armorLevel) {
    rows.push({ label: '防弹等级', value: `${def.armorLevel} 级`, accent: '#38bdf8' });
  }
  if (inst.maxDurability && inst.maxDurability > 0) {
    rows.push({
      label: '耐久',
      value: `${Math.round(inst.durability ?? inst.maxDurability)} / ${Math.round(inst.maxDurability)}`,
    });
  }
  if (def.healAmount) {
    rows.push({ label: '恢复', value: `+${def.healAmount} HP`, accent: '#4ade80' });
  }
  if (def.ammoLevel) {
    rows.push({ label: '穿甲等级', value: `${def.ammoLevel} 级`, accent: '#fb923c' });
  }
  if (def.maxStack > 1) {
    rows.push({ label: '堆叠', value: `${inst.quantity} / ${def.maxStack}` });
  }
  rows.push({
    label: '规格 / 重',
    value: `${def.gridW}×${def.gridH} · ${(def.weightKg * inst.quantity).toFixed(2)}kg`,
  });
  rows.push({
    label: '估值',
    value: `${(def.baseValue * inst.quantity).toLocaleString()} G`,
    accent: '#fbbf24',
  });
  return rows;
});

function onEquip(): void {
  if (props.location === 'equipped' || !itemDef.value?.equipSlot) return;
  if (store.equipItemFromContainer(props.location, props.uid, itemDef.value.equipSlot)) {
    emit('close');
  }
}

function onUnequip(): void {
  if (props.location !== 'equipped') return;
  if (store.unequipSlot(props.uid as EquipSlot, 'stash')) {
    emit('close');
  }
}

function onTransfer(to: GridContainerKind): void {
  if (props.location === 'equipped') return;
  if (store.quickTransferItem(props.location, to, props.uid)) {
    emit('close');
  }
}

function onSell(): void {
  if (props.location === 'equipped') return;
  if (store.sellContainerItem(props.location, props.uid)) {
    emit('close');
  }
}

function onDrop(): void {
  if (props.location === 'equipped') {
    store.dropEquippedSlot(props.uid as EquipSlot, true);
    emit('close');
    return;
  }
  if (props.location === 'pocket' || props.location === 'bag' || props.location === 'safe') {
    store.dropBackpackItem(props.uid, true);
    emit('close');
  }
}
</script>

<template>
  <div v-if="itemDef && itemInstance" class="idc-backdrop" @click.self="emit('close')">
    <div
      class="idc-card"
      :class="{ 'is-dock-left': dockLeft }"
      :style="{ borderTopColor: rarityMeta.color }"
    >
      <div class="idc-head">
        <div class="idc-icon-box" :style="{ borderColor: `${rarityMeta.color}88` }">
          <img v-if="itemDef.icon" :src="itemDef.icon" class="pixel-art idc-icon" />
          <span v-else class="idc-fallback">{{ itemDef.shortName }}</span>
        </div>
        <div class="idc-title-wrap">
          <div class="idc-name" :style="{ color: rarityMeta.color }">
            {{ itemDef.name }}
            <span v-if="itemInstance.upgradePoints > 0" class="idc-mod">
              +{{ itemInstance.upgradePoints }}
            </span>
          </div>
          <div class="idc-sub">
            <span>{{ rarityMeta.label }}</span>
            <span v-if="itemInstance.affixCount > 0" :style="{ color: itemInstance.affixColor }">
              · ◆{{ itemInstance.affixCount }}词条
            </span>
          </div>
        </div>
        <button type="button" class="idc-close" title="关闭" @click="emit('close')">✕</button>
      </div>

      <div class="idc-stats">
        <div v-for="row in statRows" :key="row.label" class="idc-row">
          <span class="idc-lbl">{{ row.label }}</span>
          <span class="idc-val" :style="row.accent ? { color: row.accent } : undefined">
            {{ row.value }}
          </span>
        </div>
      </div>

      <p v-if="itemDef.description" class="idc-desc">{{ itemDef.description }}</p>

      <div class="idc-actions">
        <button
          v-if="isModifiableWeapon"
          type="button"
          class="idc-btn idc-btn-accent idc-span2"
          @click="emit('open-upgrade')"
        >
          改装 / 词条
        </button>

        <template v-if="props.location === 'equipped'">
          <button type="button" class="idc-btn" @click="onUnequip">卸下放回仓库</button>
          <button type="button" class="idc-btn idc-btn-danger" @click="onDrop">丢弃</button>
        </template>

        <template v-else>
          <button v-if="itemDef.equipSlot" type="button" class="idc-btn" @click="onEquip">
            装备
          </button>
          <button v-if="props.location !== 'safe'" type="button" class="idc-btn" @click="onTransfer('safe')">
            放入安全箱
          </button>
          <button v-if="props.location !== 'stash'" type="button" class="idc-btn" @click="onTransfer('stash')">
            放回仓库
          </button>
          <button type="button" class="idc-btn idc-btn-gold" @click="onSell">
            出售 (+{{ (itemDef.baseValue * itemInstance.quantity).toLocaleString() }})
          </button>
          <button
            v-if="props.location === 'pocket' || props.location === 'bag' || props.location === 'safe'"
            type="button"
            class="idc-btn idc-btn-danger"
            @click="onDrop"
          >
            丢弃
          </button>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.idc-backdrop {
  position: fixed;
  inset: 0;
  z-index: 95;
  background: rgba(5, 8, 12, 0.28);
  pointer-events: auto;
}
.idc-card {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 276px;
  max-width: calc(100vw - 24px);
  background: rgba(13, 17, 23, 0.96);
  border: 1px solid rgba(148, 163, 184, 0.3);
  border-top: 2px solid #f59e0b;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.72);
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: #e2e8f0;
}
.idc-card.is-dock-left {
  left: 384px;
  top: 14px;
  transform: none;
}
@media (max-width: 640px) {
  .idc-card.is-dock-left {
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
  }
}
.idc-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.idc-icon-box {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  background: #090c10;
  border: 1px solid rgba(148, 163, 184, 0.28);
  display: flex;
  align-items: center;
  justify-content: center;
}
.idc-icon {
  width: 36px;
  height: 36px;
  object-fit: contain;
}
.idc-fallback {
  font-size: 10px;
  color: #94a3b8;
}
.idc-title-wrap {
  flex: 1;
  min-width: 0;
}
.idc-name {
  font-size: 13px;
  font-weight: 800;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.idc-mod {
  color: #4ade80;
  font-size: 11px;
  margin-left: 3px;
}
.idc-sub {
  font-size: 10px;
  color: #94a3b8;
  margin-top: 1px;
}
.idc-close {
  align-self: flex-start;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(30, 41, 59, 0.7);
  color: #cbd5e1;
  font-size: 11px;
  cursor: pointer;
}
.idc-close:hover {
  border-color: #f59e0b;
  color: #fff;
}
.idc-stats {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 6px 8px;
  background: rgba(8, 11, 16, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.14);
}
.idc-row {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  gap: 8px;
}
.idc-lbl {
  color: #94a3b8;
}
.idc-val {
  color: #f1f5f9;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.idc-desc {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.45;
  color: #94a3b8;
}
.idc-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
}
.idc-btn {
  cursor: pointer;
  padding: 5px 6px;
  font-size: 11px;
  font-weight: 700;
  color: #e2e8f0;
  background: #1e293b;
  border: 1px solid rgba(148, 163, 184, 0.28);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.idc-btn:hover {
  background: #283548;
  border-color: #94a3b8;
}
.idc-btn-accent {
  background: rgba(245, 158, 11, 0.18);
  border-color: rgba(245, 158, 11, 0.65);
  color: #fde68a;
}
.idc-btn-accent:hover {
  background: rgba(245, 158, 11, 0.3);
}
.idc-btn-gold {
  background: rgba(234, 179, 8, 0.14);
  border-color: rgba(234, 179, 8, 0.45);
  color: #fde047;
}
.idc-btn-danger {
  background: rgba(239, 68, 68, 0.14);
  border-color: rgba(239, 68, 68, 0.45);
  color: #fca5a5;
}
.idc-span2 {
  grid-column: span 2;
}
</style>
