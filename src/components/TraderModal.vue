<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { WEAPON_BALLISTICS } from '@/config/gameConfig';
import { useGameStore } from '@/core/gameStore';
import { getAmmoTierDef } from '@/data/ammo';
import { getArmorRepairFloor } from '@/data/armor';
import { ITEM_CATALOG } from '@/data/items';
import type { AmmoCaliber, ItemCategory, ItemDefinition } from '@/data/types';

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

type ShopTab = 'weapon' | 'gear' | 'repair' | 'med' | 'ammo' | 'all';
const activeTab = ref<ShopTab>('weapon');

const TABS: { key: ShopTab; label: string }[] = [
  { key: 'weapon', label: '枪械武器' },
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

const SHOP_ORDER = [
  // Weapons (15)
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
  // Helmets Lv.1 - Lv.6
  'helmet_lv1',
  'helmet_lv2',
  'helmet_tactical',
  'helmet_lv4',
  'helmet_nvg',
  'helmet_lv6',
  // Body Armor Lv.1 - Lv.6
  'armor_lv1',
  'armor_lv2',
  'armor_kevlar',
  'armor_lv4',
  'armor_heavy',
  'armor_lv6',
  // Backpacks
  'bag_tactical',
  'bag_heavy',
  // Repair Kits Lv.1 - Lv.6
  'repair_lv1',
  'repair_lv2',
  'repair_lv3',
  'repair_lv4',
  'repair_lv5',
  'repair_lv6',
  // Medical
  'med_bandage',
  'med_ifak',
  // 5 Caliber Ammo Sets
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

const filteredItems = computed<ItemDefinition[]>(() => {
  const all = SHOP_ORDER.map((id) => ITEM_CATALOG[id]).filter(Boolean);
  if (activeTab.value === 'all') return all;
  return all.filter((def) => def.category === (activeTab.value as ItemCategory));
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
</script>

<template>
  <div :class="props.embedded ? 'shop-embedded' : 'shop-backdrop'" @click.self="!props.embedded && emit('close')">
    <div :class="props.embedded ? 'shop-embedded-inner' : 'shop-modal'" data-drop-shop="1">
      <header class="shop-head" :class="{ 'is-embedded': props.embedded }">
        <div class="head-left">
          <span v-if="!props.embedded" class="tag">TRADING POST</span>
          <h2>{{ props.embedded ? '黑市商店' : '黑市交易行' }}</h2>
        </div>
        <div class="head-right">
          <span v-if="!props.embedded" class="balance">{{ store.roubles.toLocaleString() }}</span>
          <span v-else class="drag-tip">拖入售出 · 拖出购买</span>
          <button class="close-btn" @click="emit('close')">{{ props.embedded ? '返回整备' : '关闭' }}</button>
        </div>
      </header>

      <!-- Embedded mode: horizontal category tabs at TOP -->
      <nav v-if="props.embedded" class="cat-top-tabs">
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

      <!-- Drop-to-sell visual overlay when dragging warehouse item over shop -->
      <div v-if="props.embedded && props.sellHover" class="sell-drop-banner">
        <span>松开即可快速售出</span>
      </div>

      <!-- Fixed-height layout: 2-column in embedded mode (matches screenshot), 3-column in modal -->
      <div class="shop-body" :class="{ 'is-embedded': props.embedded }">
        <!-- Left: Category Navigation (modal mode only) -->
        <aside v-if="!props.embedded" class="cat-sidebar">
          <button
            v-for="tab in TABS"
            :key="tab.key"
            class="cat-btn"
            :class="{ active: activeTab === tab.key }"
            @click="activeTab = tab.key"
          >
            {{ tab.label }}
          </button>
        </aside>

        <!-- Center: Clean Item Cards (Name + Icon + Price only) -->
        <section class="cards-pane">
          <div class="cards-grid" :class="{ 'is-embedded': props.embedded }">
            <div
              v-for="def in filteredItems"
              :key="def.id"
              class="clean-card"
              :class="[`rarity-${def.rarity}`, { selected: selectedDef?.id === def.id }]"
              draggable="true"
              title="点击查看详情 · 拖到右侧仓库快速购买"
              @click="selectedId = def.id"
              @dragstart="onShopItemDragStart($event, def.id)"
              @dragend="emit('buy-drag-end')"
            >
              <div class="c-name">{{ def.name }}</div>
              <div class="c-media">
                <img v-if="def.icon" :src="def.icon" class="pixel-art c-icon" />
                <div v-else class="c-badge">
                  {{
                    def.ammoLevel
                      ? `${def.shortName}`
                      : def.repairTier
                        ? `Lv.${def.repairTier} 甲修`
                        : def.shortName
                  }}
                </div>
              </div>
              <div class="c-price">{{ def.baseValue.toLocaleString() }}</div>
            </div>
          </div>
        </section>

        <!-- Right: Detailed Stats & Purchase Panel -->
        <aside v-if="selectedDef" class="detail-pane">
          <div class="d-title-row">
            <h3 :class="`text-${selectedDef.rarity}`">{{ selectedDef.name }}</h3>
            <span class="d-size">{{ selectedDef.gridW }}×{{ selectedDef.gridH }}格 · {{ selectedDef.weightKg }}kg</span>
          </div>

          <div class="d-preview">
            <img v-if="selectedDef.icon" :src="selectedDef.icon" class="pixel-art d-img" />
            <div v-else class="d-badge">{{ selectedDef.shortName }}</div>
          </div>

          <p class="d-desc">{{ selectedDef.description }}</p>

          <!-- Weapon Ballistics Bars (Delta Force style) -->
          <div v-if="selectedBallistics" class="stats-block">
            <div class="stat-bar-row">
              <div class="sb-top">
                <span>基础伤害</span>
                <strong>{{ selectedBallistics.pelletDamage ?? selectedBallistics.damage }}</strong>
              </div>
              <div class="sb-track">
                <div
                  class="sb-fill"
                  :style="{
                    width: `${Math.min(100, (selectedBallistics.pelletDamage ?? selectedBallistics.damage))}%`,
                  }"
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
                  :style="{
                    width: `${Math.round((1 - Math.min(0.9, selectedBallistics.hipSpread)) * 100)}%`,
                  }"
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
                  :style="{
                    width: `${Math.round((1 - Math.min(0.9, selectedBallistics.aimSpread)) * 100)}%`,
                  }"
                ></div>
              </div>
            </div>

            <div class="kv-list">
              <div class="kv-row">
                <span>射速</span>
                <strong>{{ Math.round(60000 / selectedBallistics.fireIntervalMs) }} 发/分</strong>
              </div>
              <div class="kv-row">
                <span>弹匣容量</span>
                <strong>{{ selectedBallistics.infiniteAmmo ? '无限' : `${selectedBallistics.magSize} 发` }}</strong>
              </div>
              <div class="kv-row">
                <span>开火模式</span>
                <strong>{{ selectedBallistics.fireMode === 'auto' ? '全自动' : '半自动' }}</strong>
              </div>
              <div class="kv-row">
                <span>弹道初速</span>
                <strong>{{ selectedBallistics.bulletSpeedMps }} 米/秒</strong>
              </div>
              <div class="kv-row">
                <span>移速惩罚</span>
                <strong>-{{ Math.round(selectedBallistics.moveSpeedPenalty * 100) }}%</strong>
              </div>
              <div class="kv-row">
                <span>适用口径</span>
                <strong>{{ selectedDef.ammoCaliber ? CALIBER_LABEL[selectedDef.ammoCaliber] : '无需弹药' }}</strong>
              </div>
            </div>
          </div>

          <!-- Armor / Helmet Stats -->
          <div v-else-if="selectedDef.armorLevel" class="kv-list">
            <div class="kv-row">
              <span>防护等级</span>
              <strong>Lv.{{ selectedDef.armorLevel }} 护甲</strong>
            </div>
            <div class="kv-row">
              <span>初始最大耐久</span>
              <strong>{{ selectedDef.armorBonus }}</strong>
            </div>
            <div class="kv-row">
              <span>最低维修下限</span>
              <strong>{{ getArmorRepairFloor(selectedDef.armorLevel) }} (30%)</strong>
            </div>
          </div>

          <!-- Ammo Stats -->
          <div v-else-if="selectedDef.ammoLevel" class="kv-list">
            <div class="kv-row">
              <span>适用枪械</span>
              <strong>{{ selectedDef.ammoCaliber ? CALIBER_LABEL[selectedDef.ammoCaliber] : '通用' }}</strong>
            </div>
            <div class="kv-row">
              <span>穿甲等级</span>
              <strong>Lv.{{ selectedDef.ammoLevel }} 穿甲</strong>
            </div>
            <div class="kv-row">
              <span>伤害倍率</span>
              <strong>×{{ getAmmoTierDef(selectedDef.ammoLevel).damageMultiplier }}</strong>
            </div>
          </div>

          <!-- Repair Kit / Med / Backpack Stats -->
          <div v-else class="kv-list">
            <div v-if="selectedDef.repairTier" class="kv-row">
              <span>甲修等级</span>
              <strong>Lv.{{ selectedDef.repairTier }}</strong>
            </div>
            <div v-if="selectedDef.repairStock" class="kv-row">
              <span>维修存量</span>
              <strong>{{ selectedDef.repairStock }} 点</strong>
            </div>
            <div v-if="selectedDef.healAmount" class="kv-row">
              <span>生命恢复</span>
              <strong>+{{ selectedDef.healAmount }} HP</strong>
            </div>
            <div v-if="selectedDef.bagCols" class="kv-row">
              <span>携行容量</span>
              <strong>{{ selectedDef.bagCols }}×{{ selectedDef.bagRows }} 格</strong>
            </div>
          </div>

          <button
            class="buy-btn"
            :disabled="store.roubles < selectedDef.baseValue"
            @click="store.buyItem(selectedDef.id)"
          >
            购买商品 · {{ selectedDef.baseValue.toLocaleString() }}
          </button>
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
  background: rgba(6, 8, 12, 0.84);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 50;
}
.shop-modal {
  width: min(1060px, 96vw);
  height: min(620px, calc(100dvh - 16px));
  max-height: calc(100dvh - 16px);
  background: rgba(11, 14, 19, 0.95);
  border: 1px solid rgba(175, 192, 212, 0.24);
  border-top: 2px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: #e8eef5;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.78);
}
.shop-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #262e38;
  padding-bottom: 10px;
  flex-shrink: 0;
}
.head-left { display: flex; align-items: center; gap: 10px; }
.tag {
  background: rgba(255, 122, 0, 0.16);
  color: #ff9529;
  border: 1px solid rgba(255, 122, 0, 0.5);
  font-family: monospace;
  font-size: 10px;
  font-weight: 800;
  padding: 2px 6px;
}
.shop-head h2 { margin: 0; font-size: 17px; letter-spacing: 0.04em; }
.head-right { display: flex; align-items: center; gap: 12px; }
.balance { font-size: 16px; font-weight: 800; color: #ff9529; font-variant-numeric: tabular-nums; }
.close-btn {
  background: rgba(18, 23, 30, 0.9);
  color: #e4e8ec;
  border: 1px solid rgba(175, 192, 212, 0.24);
  padding: 6px 12px;
  cursor: pointer;
}
.close-btn:hover { border-color: #ff7a00; color: #ff9529; }
.shop-body {
  display: grid;
  grid-template-columns: 145px 1fr 295px;
  gap: 12px;
  flex: 1;
  min-height: 0;
}
.cat-sidebar {
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: rgba(10, 12, 16, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.18);
  padding: 8px;
}
.cat-btn {
  text-align: left;
  background: transparent;
  color: #96a2b0;
  border: 1px solid transparent;
  border-left: 2px solid transparent;
  padding: 9px 10px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.cat-btn:hover { background: rgba(255, 122, 0, 0.08); color: #e8eef5; }
.cat-btn.active {
  background: rgba(255, 122, 0, 0.14);
  border-color: rgba(255, 122, 0, 0.45);
  border-left: 3px solid #ff7a00;
  color: #ff9529;
}
.cards-pane {
  overflow-y: auto;
  background: rgba(10, 12, 16, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.18);
  padding: 10px;
  min-height: 0;
}
.cards-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.clean-card {
  background: rgba(16, 20, 27, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.2);
  padding: 8px 10px;
  height: 112px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  cursor: pointer;
  transition: border-color 0.12s, background 0.12s;
}
.clean-card:hover { background: #1b222b; }
.clean-card.selected {
  border-color: #5ef29d !important;
  background: #162620;
}
.clean-card.rarity-common { border-left: 3px solid #d8dee6; }
.clean-card.rarity-uncommon { border-left: 3px solid #2ecc71; }
.clean-card.rarity-rare { border-left: 3px solid #3498db; }
.clean-card.rarity-epic { border-left: 3px solid #b469ff; }
.clean-card.rarity-legendary { border-left: 3px solid #f3c64f; }
.clean-card.rarity-mythic { border-left: 3px solid #ff4d4f; }
.c-name {
  font-size: 12px;
  font-weight: 600;
  color: #e4e8ec;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.c-media {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}
.c-icon { width: 54px; height: 54px; object-fit: contain; }
.c-badge {
  background: #1d252f;
  border: 1px solid #33404f;
  border-radius: 4px;
  padding: 6px 10px;
  font-size: 12px;
  font-weight: 700;
  color: #f3c64f;
}
.c-price {
  text-align: right;
  font-size: 12px;
  font-weight: 700;
  color: #f3c64f;
}
.detail-pane {
  background: #0e1217;
  border: 1px solid #27303b;
  border-radius: 6px;
  padding: 10px 11px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  overflow-y: auto;
  min-height: 0;
}
.d-title-row { display: flex; flex-direction: column; gap: 2px; }
.d-title-row h3 { margin: 0; font-size: 15px; }
.text-uncommon { color: #5ef29d; }
.text-rare { color: #5dade2; }
.text-epic { color: #c88cff; }
.text-legendary { color: #f3c64f; }
.text-mythic { color: #ff6b6b; }
.d-size { font-size: 11px; color: #7e8a98; }
.d-preview {
  height: 66px;
  background: #141920;
  border: 1px solid #262e38;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.d-img { width: 58px; height: 58px; object-fit: contain; }
.d-badge { font-size: 15px; font-weight: 800; color: #f3c64f; }
.d-desc { margin: 0; font-size: 11px; color: #8d99a8; line-height: 1.4; }
.stats-block { display: flex; flex-direction: column; gap: 7px; }
.stat-bar-row { display: flex; flex-direction: column; gap: 3px; }
.sb-top { display: flex; justify-content: space-between; font-size: 11px; color: #aeb8c4; }
.sb-track { height: 5px; background: #1d242d; border-radius: 3px; overflow: hidden; }
.sb-fill { height: 100%; background: #8da4be; }
.kv-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  border-top: 1px solid #222932;
  padding-top: 8px;
}
.kv-row {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #8f9ba8;
}
.kv-row strong { color: #e4e8ec; }
.buy-btn {
  margin-top: auto;
  padding: 11px;
  background: linear-gradient(180deg, #f3c64f 0%, #d4a12a 100%);
  color: #161105;
  border: none;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}
.buy-btn:disabled { opacity: 0.4; cursor: not-allowed; }

@media (max-height: 760px), (max-width: 960px), (pointer: coarse) {
  .shop-backdrop {
    padding: 6px;
  }
  .shop-modal {
    width: min(980px, 98vw);
    height: min(580px, calc(100dvh - 12px));
    max-height: calc(100dvh - 12px);
    padding: 8px 10px;
    gap: 6px;
  }
  .shop-head {
    padding-bottom: 6px;
  }
  .shop-head h2 {
    font-size: 14px;
  }
  .shop-body {
    grid-template-columns: 112px minmax(0, 1fr) 235px;
    gap: 6px;
  }
  .cat-btn {
    padding: 6px 8px;
    font-size: 11px;
  }
  .cards-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
  .clean-card {
    height: 94px;
    padding: 6px 8px;
  }
  .c-icon {
    width: 44px;
    height: 44px;
  }
  .c-name,
  .c-price {
    font-size: 11px;
  }
  .detail-pane {
    padding: 8px;
    gap: 5px;
  }
  .d-preview {
    height: 52px;
  }
  .d-img {
    width: 44px;
    height: 44px;
  }
  .buy-btn {
    padding: 8px 10px;
    font-size: 12px;
  }
}

@media (max-width: 720px) {
  .shop-body {
    grid-template-columns: 96px minmax(0, 1fr) 190px;
  }
  .cards-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

/* ── Embedded left-panel shop (category tabs at top, 2-column body matching screenshot) ── */
.shop-embedded {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  width: 100%;
  position: relative;
}
.shop-embedded-inner {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: transparent;
  position: relative;
}
.shop-head.is-embedded {
  padding: 6px 8px;
  margin-bottom: 6px;
}
.shop-head.is-embedded h2 {
  font-size: 14px;
}
.drag-tip {
  font-size: 10px;
  color: #f3c64f;
  opacity: 0.85;
  white-space: nowrap;
}
.cat-top-tabs {
  display: flex;
  flex-wrap: nowrap;
  gap: 4px;
  overflow-x: auto;
  padding: 0 2px 6px;
  border-bottom: 1px solid rgba(175, 192, 212, 0.16);
  margin-bottom: 6px;
  flex-shrink: 0;
}
.cat-top-btn {
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 700;
  color: #9bb0c4;
  background: rgba(14, 19, 26, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.2);
  border-radius: 3px;
  white-space: nowrap;
  cursor: pointer;
}
.cat-top-btn.active {
  color: #f3c64f;
  border-color: #f3c64f;
  background: rgba(243, 198, 79, 0.14);
}
.shop-body.is-embedded {
  flex: 1;
  min-height: 0;
  height: auto;
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr);
  gap: 8px;
  overflow: hidden;
}
.cards-grid.is-embedded {
  grid-template-columns: 1fr;
  gap: 6px;
}
.shop-body.is-embedded .cards-pane {
  overflow-y: auto;
  min-height: 0;
  padding-right: 2px;
}
.shop-body.is-embedded .detail-pane {
  overflow-y: auto;
  min-height: 0;
  padding: 10px;
}
.shop-body.is-embedded .clean-card {
  height: 82px;
  padding: 5px 6px;
  cursor: grab;
}
.shop-body.is-embedded .c-icon {
  width: 38px;
  height: 38px;
}
.shop-body.is-embedded .c-name,
.shop-body.is-embedded .c-price {
  font-size: 11px;
}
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
</style>
