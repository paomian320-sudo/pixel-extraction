<script setup lang="ts">
import { computed, ref } from 'vue';
import { RARITY_CONFIG, WEAPON_AFFIX_CONFIG, WEAPON_BALLISTICS } from '@/config/gameConfig';
import { getAmmoTierDef } from '@/data/ammo';
import { getArmorTierDef } from '@/data/armor';
import { ITEM_CATALOG, getItemDef } from '@/data/items';
import type {
  AmmoCaliber,
  EquipSlot,
  InventoryItem,
  UpgradeDimension,
  WeaponAffixInstance,
  WeaponUpgradeState,
} from '@/data/types';
import {
  AFFIX_TIER_META,
  formatAffixText,
  getAffixDef,
  normalizeWeaponAffixes,
} from '@/data/weaponAffixes';
import {
  formatArmorAffix,
  getArmorAffixDef,
  normalizeArmorAffixes,
} from '@/data/armorAffixes';
import { aggregateWeaponAffixes } from '@/systems/WeaponAffixSystem';
import {
  getSpecialUpgradeDescription,
  getTotalUpgradeCost,
  getUpgradeConfig,
  getUpgradeEffectDescription,
  MAX_UPGRADE_LEVEL,
  UPGRADE_DIMENSION_TEMPLATES,
  UPGRADE_DIMENSIONS,
  type UpgradeMaterialReq,
} from '@/data/weaponUpgrade';
import { useGameStore, type GridContainerKind } from '@/core/gameStore';
import {
  applyUpgradesToBallistics,
  getInvestedUpgradeCost,
  normalizeWeaponUpgrade,
  type EffectiveWeaponBallistics,
} from '@/systems/WeaponUpgradeSystem';

const props = defineProps<{
  location: GridContainerKind | 'equipped';
  uid: string;
  besideGear?: boolean;
}>();

const emit = defineEmits<{ close: [] }>();
const store = useGameStore();
const feedbackMsg = ref('');
const hoverTarget = ref<UpgradeDimension | 'special' | null>(null);

const CALIBER_LABELS: Record<AmmoCaliber, string> = {
  pistol: '手枪口径',
  smg: '冲锋枪口径',
  rifle: '步枪口径',
  shotgun: '霰弹枪口径',
  sniper: '狙击枪口径',
};

const SLOT_LABELS: Record<EquipSlot, string> = {
  head: '头盔槽',
  body: '护甲槽',
  weapon: '主武器槽',
  backpack: '背包槽',
};

const itemInstance = computed<{
  defId: string;
  quantity: number;
  durability?: number;
  maxDurability?: number;
  upgrade: WeaponUpgradeState;
  affixes: WeaponAffixInstance[];
  armorAffixes: WeaponAffixInstance[];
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
    return {
      defId,
      quantity: 1,
      durability: armorState?.currentDurability,
      maxDurability: armorState?.maxDurability,
      upgrade: normalizeWeaponUpgrade(
        slot === 'weapon' ? store.loadout.weaponUpgrade : undefined
      ),
      affixes: slot === 'weapon' ? normalizeWeaponAffixes(store.loadout.weaponAffixes) : [],
      armorAffixes:
        slot === 'head'
          ? normalizeArmorAffixes(store.loadout.headAffixes)
          : slot === 'body'
            ? normalizeArmorAffixes(store.loadout.bodyAffixes)
            : [],
    };
  }
  const list =
    props.location === 'stash'
      ? store.stash
      : props.location === 'pocket'
        ? store.pockets
        : props.location === 'safe'
          ? store.safeBox
          : store.raidBackpack;
  const found: InventoryItem | undefined = list.find((i) => i.uid === props.uid);
  if (!found) return null;
  return {
    defId: found.defId,
    quantity: found.quantity,
    durability: found.durability,
    maxDurability: found.maxDurability,
    upgrade: normalizeWeaponUpgrade(found.weaponUpgrade),
    affixes: normalizeWeaponAffixes(found.weaponAffixes),
    armorAffixes: normalizeArmorAffixes(found.armorAffixes),
  };
});

const itemDef = computed(() =>
  itemInstance.value ? getItemDef(itemInstance.value.defId) : null
);

const isWeapon = computed(() => itemDef.value?.category === 'weapon');
const ballisticsKey = computed(() => itemDef.value?.weaponStats?.ballisticsKey);
const upgradeConfig = computed(() => getUpgradeConfig(ballisticsKey.value));
const upgradeState = computed<WeaponUpgradeState>(
  () => itemInstance.value?.upgrade ?? normalizeWeaponUpgrade(undefined)
);

const baseBallistics = computed(() => {
  const key = ballisticsKey.value;
  return key ? WEAPON_BALLISTICS[key] ?? null : null;
});

const effectiveStats = computed<EffectiveWeaponBallistics | null>(() => {
  const key = ballisticsKey.value;
  const base = baseBallistics.value;
  if (!key || !base) return null;
  return applyUpgradesToBallistics(
    key,
    base,
    upgradeState.value,
    itemInstance.value?.affixes
  );
});

const previewUpgradeState = computed<WeaponUpgradeState>(() => {
  const cur = { ...upgradeState.value };
  const target = hoverTarget.value;
  if (!target || !upgradeConfig.value) return cur;
  if (target === 'special') {
    if (!cur.special) cur.special = true;
    return cur;
  }
  if (cur[target] < MAX_UPGRADE_LEVEL) {
    cur[target] = (cur[target] + 1) as 1 | 2;
  }
  return cur;
});

const previewStats = computed<EffectiveWeaponBallistics | null>(() => {
  const key = ballisticsKey.value;
  const base = baseBallistics.value;
  if (!key || !base) return null;
  if (!hoverTarget.value) return effectiveStats.value;
  return applyUpgradesToBallistics(
    key,
    base,
    previewUpgradeState.value,
    itemInstance.value?.affixes
  );
});

const investedCost = computed(() =>
  getInvestedUpgradeCost(ballisticsKey.value, upgradeState.value)
);

const totalMaxCost = computed(() =>
  upgradeConfig.value ? getTotalUpgradeCost(upgradeConfig.value) : 0
);

const stackSellPrice = computed(() => {
  if (!itemDef.value || !itemInstance.value) return 0;
  const mult =
    isWeapon.value && itemInstance.value.affixes.length > 0
      ? aggregateWeaponAffixes(itemInstance.value.affixes).sellValueMult
      : 1;
  return Math.round(itemDef.value.baseValue * mult) * itemInstance.value.quantity;
});

function handleRerollAffixes(): void {
  const res = store.rerollWeaponAffixesInstance(props.location, props.uid);
  feedbackMsg.value = res.message;
}

const compatibleGuns = computed(() => {
  if (!itemDef.value?.ammoCaliber) return [];
  const cal = itemDef.value.ammoCaliber;
  const seen = new Set<string>();
  return Object.values(ITEM_CATALOG).filter((d) => {
    if (d.category !== 'weapon' || d.ammoCaliber !== cal) return false;
    if (seen.has(d.name)) return false;
    seen.add(d.name);
    return true;
  });
});

function nextLevelIdx(dim: UpgradeDimension): 0 | 1 {
  return upgradeState.value[dim] === 0 ? 0 : 1;
}

function getStashMaterialCount(defId: string): number {
  return store.stash.reduce((s, it) => (it.defId === defId ? s + it.quantity : s), 0);
}

function hasEnoughMaterials(reqs?: UpgradeMaterialReq[]): boolean {
  if (!reqs || reqs.length === 0) return true;
  return reqs.every((r) => getStashMaterialCount(r.defId) >= r.count);
}

function doUpgrade(target: UpgradeDimension | 'special') {
  const res = store.upgradeWeaponInstance(props.location, props.uid, target);
  feedbackMsg.value = res.message;
}

function handleEquipItem() {
  if (props.location === 'equipped' || !itemDef.value?.equipSlot) return;
  if (store.equipItemFromContainer(props.location, props.uid, itemDef.value.equipSlot)) {
    emit('close');
  } else {
    feedbackMsg.value = '仓库空间不足，无法替换当前装备';
  }
}

function handleUnequipItem() {
  if (props.location !== 'equipped') return;
  if (store.unequipSlot(props.uid as EquipSlot, 'stash')) {
    emit('close');
  } else {
    feedbackMsg.value = '仓库已满，无法卸下';
  }
}

function handleQuickMove(to: GridContainerKind) {
  if (props.location === 'equipped' || props.location === to) return;
  if (store.quickTransferItem(props.location, to, props.uid)) {
    emit('close');
  } else {
    feedbackMsg.value = '目标容器空间不足';
  }
}

function handleRepairWithKit() {
  if (props.location === 'equipped') return;
  if (store.repairEquippedWithKit(props.location, props.uid)) {
    feedbackMsg.value = '维修成功！';
  } else {
    feedbackMsg.value = '当前未穿戴可维修的受损头盔/护甲';
  }
}

function handleSellStack() {
  if (props.location === 'equipped') return;
  if (store.sellContainerItem(props.location, props.uid)) {
    emit('close');
  }
}

interface StatBarRow {
  key: string;
  label: string;
  curText: string;
  nextText: string;
  curPct: number;
  nextPct: number;
  changed: boolean;
}

const statRows = computed<StatBarRow[]>(() => {
  const def = itemDef.value;
  const inst = itemInstance.value;
  if (!def || !inst) return [];

  // 1. 武器属性条（支持悬停预增长）
  if (def.category === 'weapon') {
    const cur = effectiveStats.value;
    const nxt = previewStats.value;
    if (!cur || !nxt) return [];

    const curDmg = cur.pelletDamage ?? cur.damage;
    const nxtDmg = nxt.pelletDamage ?? nxt.damage;
    const curPellets = cur.pelletCount ?? 1;
    const nxtPellets = nxt.pelletCount ?? 1;
    const curTotalDmg = curDmg * curPellets;
    const nxtTotalDmg = nxtDmg * nxtPellets;

    const curRpm = Math.round(60000 / Math.max(45, cur.fireIntervalMs));
    const nxtRpm = Math.round(60000 / Math.max(45, nxt.fireIntervalMs));
    const curMob = Math.round((1 - cur.moveSpeedPenalty) * 100);
    const nxtMob = Math.round((1 - nxt.moveSpeedPenalty) * 100);
    const curAcc = Math.max(10, Math.round(100 - cur.hipSpread * 90));
    const nxtAcc = Math.max(10, Math.round(100 - nxt.hipSpread * 90));

    return [
      {
        key: 'damage',
        label: '单发伤害',
        curText: curPellets > 1 ? `${curDmg}×${curPellets}` : `${curDmg}`,
        nextText: nxtPellets > 1 ? `${nxtDmg}×${nxtPellets}` : `${nxtDmg}`,
        curPct: Math.min(100, Math.round((curTotalDmg / 145) * 100)),
        nextPct: Math.min(100, Math.round((nxtTotalDmg / 145) * 100)),
        changed: curDmg !== nxtDmg || curPellets !== nxtPellets,
      },
      {
        key: 'mag',
        label: '弹匣容量',
        curText: cur.infiniteAmmo ? '无限' : `${cur.magSize} 发`,
        nextText: nxt.infiniteAmmo ? '无限' : `${nxt.magSize} 发`,
        curPct: cur.infiniteAmmo ? 100 : Math.min(100, Math.round((cur.magSize / 100) * 100)),
        nextPct: nxt.infiniteAmmo ? 100 : Math.min(100, Math.round((nxt.magSize / 100) * 100)),
        changed: cur.magSize !== nxt.magSize,
      },
      {
        key: 'range',
        label: '有效射程',
        curText: `${cur.maxRangeM} m`,
        nextText: `${nxt.maxRangeM} m`,
        curPct: Math.min(100, Math.round((cur.maxRangeM / 100) * 100)),
        nextPct: Math.min(100, Math.round((nxt.maxRangeM / 100) * 100)),
        changed: cur.maxRangeM !== nxt.maxRangeM,
      },
      {
        key: 'rpm',
        label: '射击速率',
        curText: `${curRpm} 发/分`,
        nextText: `${nxtRpm} 发/分`,
        curPct: Math.min(100, Math.round((curRpm / 1150) * 100)),
        nextPct: Math.min(100, Math.round((nxtRpm / 1150) * 100)),
        changed: cur.fireIntervalMs !== nxt.fireIntervalMs,
      },
      {
        key: 'mobility',
        label: '持枪机动',
        curText: `${curMob}% (-${Math.round(cur.moveSpeedPenalty * 100)}%)`,
        nextText: `${nxtMob}% (-${Math.round(nxt.moveSpeedPenalty * 100)}%)`,
        curPct: Math.min(100, curMob),
        nextPct: Math.min(100, nxtMob),
        changed: cur.moveSpeedPenalty !== nxt.moveSpeedPenalty,
      },
      {
        key: 'accuracy',
        label: '腰射精度',
        curText: `${curAcc}`,
        nextText: `${nxtAcc}`,
        curPct: Math.min(100, curAcc),
        nextPct: Math.min(100, nxtAcc),
        changed: cur.hipSpread !== nxt.hipSpread,
      },
    ];
  }

  // 2. 防具/背包属性条
  if (def.category === 'gear') {
    if (def.equipSlot === 'backpack') {
      const cols = def.bagCols ?? 4;
      const rows = def.bagRows ?? 3;
      const cap = cols * rows;
      return [
        {
          key: 'cap',
          label: '携行空间',
          curText: `${cols}×${rows} (${cap} 格)`,
          nextText: '',
          curPct: Math.min(100, Math.round((cap / 24) * 100)),
          nextPct: 0,
          changed: false,
        },
        {
          key: 'size',
          label: '占用格数',
          curText: `${def.gridW}×${def.gridH} 格`,
          nextText: '',
          curPct: Math.min(100, Math.round(((def.gridW * def.gridH) / 6) * 100)),
          nextPct: 0,
          changed: false,
        },
        {
          key: 'weight',
          label: '自重',
          curText: `${def.weightKg} kg`,
          nextText: '',
          curPct: Math.min(100, Math.round((def.weightKg / 5) * 100)),
          nextPct: 0,
          changed: false,
        },
      ];
    }

    const lv = def.armorLevel ?? 1;
    const initMax = getArmorTierDef(lv).initialMaxDurability;
    const maxDur = inst.maxDurability ?? def.armorBonus ?? initMax;
    const curDur = inst.durability ?? maxDur;
    return [
      {
        key: 'tier',
        label: '防护等级',
        curText: `${lv} 级防护`,
        nextText: '',
        curPct: Math.round((lv / 6) * 100),
        nextPct: 0,
        changed: false,
      },
      {
        key: 'dur',
        label: '当前耐久',
        curText: `${Math.round(curDur)} / ${Math.round(maxDur)}`,
        nextText: '',
        curPct: maxDur > 0 ? Math.min(100, Math.round((curDur / maxDur) * 100)) : 0,
        nextPct: 0,
        changed: false,
      },
      {
        key: 'initDur',
        label: '初始满耐久',
        curText: `${initMax}`,
        nextText: '',
        curPct: Math.min(100, Math.round((initMax / 150) * 100)),
        nextPct: 0,
        changed: false,
      },
      {
        key: 'weight',
        label: '装备重量',
        curText: `${def.weightKg} kg · ${def.gridW}×${def.gridH}格`,
        nextText: '',
        curPct: Math.min(100, Math.round((def.weightKg / 10) * 100)),
        nextPct: 0,
        changed: false,
      },
    ];
  }

  // 3. 医疗药品属性条
  if (def.category === 'med') {
    const heal = def.healAmount ?? 0;
    return [
      {
        key: 'heal',
        label: '生命恢复',
        curText: `+${heal} HP`,
        nextText: '',
        curPct: Math.min(100, Math.round((heal / 100) * 100)),
        nextPct: 0,
        changed: false,
      },
      {
        key: 'stack',
        label: '当前数量',
        curText: `${inst.quantity} / ${def.maxStack}`,
        nextText: '',
        curPct: Math.min(100, Math.round((inst.quantity / def.maxStack) * 100)),
        nextPct: 0,
        changed: false,
      },
      {
        key: 'weight',
        label: '单件重量',
        curText: `${def.weightKg} kg · ${def.gridW}×${def.gridH}格`,
        nextText: '',
        curPct: Math.min(100, Math.round((def.weightKg / 2) * 100)),
        nextPct: 0,
        changed: false,
      },
    ];
  }

  // 4. 弹药属性条
  if (def.category === 'ammo') {
    const lv = def.ammoLevel ?? 1;
    const mult = getAmmoTierDef(lv).damageMultiplier;
    return [
      {
        key: 'pen',
        label: '穿甲等级',
        curText: `${lv} 级弹`,
        nextText: '',
        curPct: Math.round((lv / 6) * 100),
        nextPct: 0,
        changed: false,
      },
      {
        key: 'mult',
        label: '伤害倍率',
        curText: `×${mult}`,
        nextText: '',
        curPct: Math.min(100, Math.round((mult / 2.5) * 100)),
        nextPct: 0,
        changed: false,
      },
      {
        key: 'caliber',
        label: '适用口径',
        curText: def.ammoCaliber ? CALIBER_LABELS[def.ammoCaliber] : '通用',
        nextText: '',
        curPct: 100,
        nextPct: 0,
        changed: false,
      },
      {
        key: 'stack',
        label: '弹药数量',
        curText: `${inst.quantity} / ${def.maxStack} 发`,
        nextText: '',
        curPct: Math.min(100, Math.round((inst.quantity / def.maxStack) * 100)),
        nextPct: 0,
        changed: false,
      },
    ];
  }

  // 5. 甲修套件属性条
  if (def.category === 'repair') {
    const lv = def.repairTier ?? 1;
    const stockMax = def.repairStock ?? 60;
    return [
      {
        key: 'tier',
        label: '甲修等级',
        curText: `${lv} 级甲修`,
        nextText: '',
        curPct: Math.round((lv / 6) * 100),
        nextPct: 0,
        changed: false,
      },
      {
        key: 'stock',
        label: '剩余存量',
        curText: `${inst.quantity} / ${stockMax}`,
        nextText: '',
        curPct: Math.min(100, Math.round((inst.quantity / stockMax) * 100)),
        nextPct: 0,
        changed: false,
      },
      {
        key: 'weight',
        label: '重量与占格',
        curText: `${def.weightKg} kg · ${def.gridW}×${def.gridH}格`,
        nextText: '',
        curPct: Math.min(100, Math.round((def.weightKg / 5) * 100)),
        nextPct: 0,
        changed: false,
      },
    ];
  }

  // 6. 高价值收藏品属性条
  const rarityInfo = RARITY_CONFIG[def.rarity];
  const cells = Math.max(1, def.gridW * def.gridH);
  const perCell = Math.round(def.baseValue / cells);
  return [
    {
      key: 'rarity',
      label: '藏品品阶',
      curText: rarityInfo.label,
      nextText: '',
      curPct: Math.round((rarityInfo.tier / 6) * 100),
      nextPct: 0,
      changed: false,
    },
    {
      key: 'val',
      label: '单件估值',
      curText: `${def.baseValue.toLocaleString()}`,
      nextText: '',
      curPct: Math.min(100, Math.round((Math.log10(Math.max(100, def.baseValue)) / 6) * 100)),
      nextPct: 0,
      changed: false,
    },
    {
      key: 'perCell',
      label: '单格价值',
      curText: `${perCell.toLocaleString()} / 格`,
      nextText: '',
      curPct: Math.min(100, Math.round((Math.log10(Math.max(100, perCell)) / 5.5) * 100)),
      nextPct: 0,
      changed: false,
    },
    {
      key: 'weight',
      label: '重量与占格',
      curText: `${def.weightKg} kg · ${def.gridW}×${def.gridH}格`,
      nextText: '',
      curPct: Math.min(100, Math.round((def.weightKg / 8) * 100)),
      nextPct: 0,
      changed: false,
    },
  ];
});
</script>

<template>
  <div class="modal-backdrop" :class="{ 'is-beside-gear': props.besideGear }" @click.self="emit('close')">
    <div v-if="itemDef && itemInstance" class="upgrade-modal">
      <div class="quad-grid">
        <!-- 左上：物品展示 -->
        <section class="quad-box box-weapon">
          <div class="box-tag">物品展示</div>
          <div class="weapon-stage" :class="`rarity-${itemDef.rarity}`">
            <img v-if="itemDef.icon" :src="itemDef.icon" class="pixel-art weapon-hero" />
            <span v-else class="hero-fallback">{{ itemDef.shortName }}</span>
          </div>
          <div class="weapon-meta">
            <div class="weapon-name">
              {{ itemDef.name }}
              <span v-if="itemInstance.quantity > 1" class="qty-tag">x{{ itemInstance.quantity }}</span>
            </div>
            <div class="weapon-sub">{{ itemDef.description }}</div>
            <div v-if="isWeapon && upgradeConfig" class="invest-row">
              <span>已投入改装：{{ investedCost.toLocaleString() }}</span>
              <span>满改：{{ totalMaxCost.toLocaleString() }}</span>
            </div>
          </div>
        </section>

        <!-- 右上：操作按钮 -->
        <section class="quad-box box-actions">
          <div class="actions-head">
            <span class="box-tag">操作面板</span>
            <button type="button" class="wu-close-btn" @click="emit('close')">✕ 关闭</button>
          </div>
          <div class="action-buttons">
            <button
              v-if="props.location !== 'equipped' && itemDef.equipSlot"
              class="op-btn op-primary"
              @click="handleEquipItem"
            >
              装备到{{ SLOT_LABELS[itemDef.equipSlot] }}
            </button>
            <button
              v-else-if="props.location === 'equipped'"
              class="op-btn op-secondary"
              @click="handleUnequipItem"
            >
              卸下放回仓库
            </button>

            <button
              v-if="props.location !== 'equipped' && itemDef.category === 'repair'"
              class="op-btn op-primary"
              @click="handleRepairWithKit"
            >
              一键维修当前穿戴护甲/头盔
            </button>

            <div
              v-if="props.location !== 'equipped' && !itemDef.equipSlot"
              class="quick-transfer-row"
            >
              <button
                v-if="props.location !== 'pocket'"
                class="op-btn op-secondary"
                @click="handleQuickMove('pocket')"
              >
                放入随身口袋
              </button>
              <button
                v-if="props.location !== 'safe'"
                class="op-btn op-secondary"
                @click="handleQuickMove('safe')"
              >
                放入安全箱
              </button>
              <button
                v-if="props.location !== 'stash'"
                class="op-btn op-secondary"
                @click="handleQuickMove('stash')"
              >
                放回仓库
              </button>
            </div>

            <button
              v-if="isWeapon && !store.inRaid"
              class="op-btn op-reroll"
              :disabled="store.roubles < WEAPON_AFFIX_CONFIG.rerollCostRoubles"
              @click="handleRerollAffixes"
            >
              洗练词条 ({{ WEAPON_AFFIX_CONFIG.rerollCostRoubles.toLocaleString() }})
            </button>
            <button
              v-if="props.location !== 'equipped'"
              class="op-btn op-sell"
              @click="handleSellStack"
            >
              {{ itemInstance.quantity > 1 ? '整组出售' : '出售物品' }} (+{{
                stackSellPrice.toLocaleString()
              }})
            </button>
            <button class="op-btn op-close" @click="emit('close')">关闭窗口</button>
          </div>
          <div class="action-tip">
            <span v-if="feedbackMsg" class="feedback-ok">{{ feedbackMsg }}</span>
            <span v-else>除安全箱外，带入战局的装备与物资阵亡后全部掉落。</span>
          </div>
        </section>

        <!-- 左下：属性面板 -->
        <section class="quad-box box-stats">
          <div class="stats-head">
            <span class="box-tag">属性参数</span>
          </div>
          <div class="stats-list">
            <div v-for="row in statRows" :key="row.key" class="stat-row">
              <div class="stat-top">
                <span class="stat-label">{{ row.label }}</span>
                <span class="stat-val" :class="{ 'is-boost': row.changed }">
                  <template v-if="row.changed">
                    {{ row.curText }} <span class="arrow">→</span> {{ row.nextText }}
                  </template>
                  <template v-else>{{ row.curText }}</template>
                </span>
              </div>
              <div class="stat-bar-bg">
                <div
                  v-if="row.nextPct > row.curPct"
                  class="stat-bar-preview"
                  :style="{ width: `${row.nextPct}%` }"
                ></div>
                <div class="stat-bar-cur" :style="{ width: `${row.curPct}%` }"></div>
              </div>
            </div>

            <div v-if="isWeapon && upgradeConfig" class="stat-extra">
              <span class="stat-label">特殊词条</span>
              <span
                class="extra-val"
                :class="{
                  active: upgradeState.special,
                  preview: hoverTarget === 'special' && !upgradeState.special,
                }"
              >
                <template v-if="upgradeState.special">
                  {{ upgradeConfig.special.icon }} {{ upgradeConfig.special.label }}（已激活）
                </template>
                <template v-else-if="hoverTarget === 'special'">
                  {{ upgradeConfig.special.icon }} {{ upgradeConfig.special.label }}
                </template>
                <template v-else>未解锁</template>
              </span>
            </div>

            <div v-if="isWeapon" class="affix-section">
              <div class="affix-head">
                <span class="stat-label">随机词条 ({{ itemInstance.affixes.length }})</span>
                <span v-if="itemInstance.affixes.length === 0" class="affix-none">白板无词条</span>
              </div>
              <div v-if="itemInstance.affixes.length > 0" class="affix-list">
                <div
                  v-for="(af, aIdx) in itemInstance.affixes"
                  :key="`${af.id}_${aIdx}`"
                  class="affix-row"
                  :style="{
                    borderColor: AFFIX_TIER_META[af.tier].color,
                    background: AFFIX_TIER_META[af.tier].bgColor,
                  }"
                >
                  <span
                    class="affix-tier-pill"
                    :style="{ color: AFFIX_TIER_META[af.tier].color }"
                  >
                    {{ AFFIX_TIER_META[af.tier].shortLabel }}
                  </span>
                  <span class="affix-name" :style="{ color: AFFIX_TIER_META[af.tier].color }">
                    {{ getAffixDef(af.id)?.name ?? af.id }}
                  </span>
                  <span class="affix-desc">{{ formatAffixText(af) }}</span>
                </div>
              </div>
            </div>

            <div
              v-else-if="itemDef?.equipSlot === 'head' || itemDef?.equipSlot === 'body'"
              class="affix-section"
            >
              <div class="affix-head">
                <span class="stat-label">护甲词条 ({{ itemInstance.armorAffixes.length }})</span>
                <span v-if="itemInstance.armorAffixes.length === 0" class="affix-none">白板无词条</span>
              </div>
              <div v-if="itemInstance.armorAffixes.length > 0" class="affix-list">
                <div
                  v-for="(af, aIdx) in itemInstance.armorAffixes"
                  :key="`ar_${af.id}_${aIdx}`"
                  class="affix-row"
                  :style="{
                    borderColor: AFFIX_TIER_META[af.tier].color,
                    background: AFFIX_TIER_META[af.tier].bgColor,
                  }"
                >
                  <span
                    class="affix-tier-pill"
                    :style="{ color: AFFIX_TIER_META[af.tier].color }"
                  >
                    {{ AFFIX_TIER_META[af.tier].shortLabel }}
                  </span>
                  <span class="affix-name" :style="{ color: AFFIX_TIER_META[af.tier].color }">
                    {{ getArmorAffixDef(af.id)?.name ?? af.id }}
                  </span>
                  <span class="affix-desc">{{ formatArmorAffix(af) }}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 右下：武器显示升级项；其他物品显示适配/容量/战术说明 -->
        <section class="quad-box box-upgrades">
          <template v-if="isWeapon">
            <div class="box-tag">升级改装项（每项最多 2 次）</div>
            <div v-if="upgradeConfig" class="upgrade-list">
              <div
                v-for="dim in UPGRADE_DIMENSIONS"
                :key="dim"
                class="up-row"
                :class="{ maxed: upgradeState[dim] >= MAX_UPGRADE_LEVEL }"
              >
                <div class="up-info">
                  <div class="up-name">
                    <span>{{ UPGRADE_DIMENSION_TEMPLATES[dim].icon }}</span>
                    <span>{{ UPGRADE_DIMENSION_TEMPLATES[dim].label }}</span>
                    <span class="up-lv">Lv.{{ upgradeState[dim] }}/{{ MAX_UPGRADE_LEVEL }}</span>
                  </div>
                  <div class="up-desc">
                    {{ getUpgradeEffectDescription(ballisticsKey, dim, nextLevelIdx(dim)) }}
                  </div>
                  <div
                    v-if="upgradeState[dim] < MAX_UPGRADE_LEVEL && upgradeConfig.dimensions[dim].materials?.[nextLevelIdx(dim)]?.length"
                    class="up-mats"
                  >
                    <span
                      v-for="mat in upgradeConfig.dimensions[dim].materials?.[nextLevelIdx(dim)]"
                      :key="mat.defId"
                      class="mat-chip"
                      :style="{
                        borderColor: RARITY_CONFIG[getItemDef(mat.defId).rarity]?.color,
                        color: RARITY_CONFIG[getItemDef(mat.defId).rarity]?.color,
                      }"
                    >
                      <img v-if="getItemDef(mat.defId).icon" :src="getItemDef(mat.defId).icon" class="mat-icon pixel-art" />
                      <span class="mat-name">{{ getItemDef(mat.defId).shortName }}</span>
                      <span class="mat-cnt-txt" :class="getStashMaterialCount(mat.defId) >= mat.count ? 'ok' : 'lack'">
                        {{ getStashMaterialCount(mat.defId) }}/{{ mat.count }}
                      </span>
                    </span>
                  </div>
                </div>
                <button
                  v-if="upgradeState[dim] < MAX_UPGRADE_LEVEL"
                  class="up-btn"
                  :disabled="
                    store.roubles < upgradeConfig.dimensions[dim].costs[nextLevelIdx(dim)] ||
                    !hasEnoughMaterials(upgradeConfig.dimensions[dim].materials?.[nextLevelIdx(dim)])
                  "
                  @mouseenter="hoverTarget = dim"
                  @mouseleave="hoverTarget = null"
                  @click="doUpgrade(dim)"
                >
                  {{ upgradeConfig.dimensions[dim].costs[nextLevelIdx(dim)].toLocaleString() }}
                </button>
                <span v-else class="max-badge">MAX</span>
              </div>

              <div class="up-row special-row" :class="{ maxed: upgradeState.special }">
                <div class="up-info">
                  <div class="up-name">
                    <span>{{ upgradeConfig.special.icon }}</span>
                    <span>{{ upgradeConfig.special.label }}</span>
                  </div>
                  <div class="up-desc">{{ getSpecialUpgradeDescription(ballisticsKey) }}</div>
                  <div v-if="!upgradeState.special && upgradeConfig.special.materials?.length" class="up-mats">
                    <span
                      v-for="mat in upgradeConfig.special.materials"
                      :key="mat.defId"
                      class="mat-chip"
                      :style="{
                        borderColor: RARITY_CONFIG[getItemDef(mat.defId).rarity]?.color,
                        color: RARITY_CONFIG[getItemDef(mat.defId).rarity]?.color,
                      }"
                    >
                      <img v-if="getItemDef(mat.defId).icon" :src="getItemDef(mat.defId).icon" class="mat-icon pixel-art" />
                      <span class="mat-name">{{ getItemDef(mat.defId).shortName }}</span>
                      <span class="mat-cnt-txt" :class="getStashMaterialCount(mat.defId) >= mat.count ? 'ok' : 'lack'">
                        {{ getStashMaterialCount(mat.defId) }}/{{ mat.count }}
                      </span>
                    </span>
                  </div>
                </div>
                <button
                  v-if="!upgradeState.special"
                  class="special-btn"
                  :disabled="
                    store.roubles < upgradeConfig.special.cost ||
                    !hasEnoughMaterials(upgradeConfig.special.materials)
                  "
                  @mouseenter="hoverTarget = 'special'"
                  @mouseleave="hoverTarget = null"
                  @click="doUpgrade('special')"
                >
                  {{ upgradeConfig.special.cost.toLocaleString() }}
                </button>
                <span v-else class="max-badge">已解锁</span>
              </div>
            </div>
            <div v-else class="no-upgrade-tip">该武器为入门过渡武器，暂不开放改装升级。</div>
          </template>

          <template v-else-if="itemDef.category === 'ammo'">
            <div class="box-tag">适配枪械清单</div>
            <div class="compat-list">
              <div v-for="gun in compatibleGuns" :key="gun.id" class="compat-chip">
                <img v-if="gun.icon" :src="gun.icon" class="pixel-art compat-icon" />
                <span>{{ gun.name }}</span>
              </div>
            </div>
            <div class="side-note">
              穿透等级高于或等于目标护甲等级时，可打出完整穿甲伤害；建议携带进入随身口袋或安全箱。
            </div>
          </template>

          <template v-else-if="itemDef.category === 'gear' && itemDef.equipSlot === 'backpack'">
            <div class="box-tag">背包空间示意图（{{ itemDef.bagCols }}×{{ itemDef.bagRows }}）</div>
            <div
              class="bag-preview-grid"
              :style="{
                gridTemplateColumns: `repeat(${itemDef.bagCols ?? 4}, 24px)`,
              }"
            >
              <div
                v-for="n in (itemDef.bagCols ?? 4) * (itemDef.bagRows ?? 3)"
                :key="n"
                class="bag-preview-cell"
              ></div>
            </div>
            <div class="side-note">
              装备背包后可携带更多战利品撤离；若在战局中阵亡，背包及内部物品将全部丢失。
            </div>
          </template>

          <template v-else>
            <div class="box-tag">战术用途与说明</div>
            <div class="tactical-card">
              <p v-if="itemDef.category === 'gear'">
                防护等级越高，抵御低级子弹的能力越强；护甲受损后可在仓库中使用「甲修套件」修复（每次维修最大耐久打 9 折，不低于初始耐久的 30%）。
              </p>
              <p v-else-if="itemDef.category === 'med'">
                建议放入随身口袋（5×1）或安全箱带入战局。战局内打开背包或点击快捷医疗即可快速恢复生命值。
              </p>
              <p v-else-if="itemDef.category === 'repair'">
                支持同级及跨级修甲，高阶甲修修复低阶护甲效率最高 +30%；点击右上角「一键维修」可直接修复当前穿戴的受损头盔/护甲。
              </p>
              <p v-else>
                高价值收藏品可在战局内放入 2×2 安全箱带出，回仓库后直接出售换取金币；金色与红色藏品也会点亮收藏室陈列架。
              </p>
            </div>
          </template>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  padding: clamp(8px, 1.5vh, 16px);
  background: rgba(6, 9, 13, 0.82);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}
.modal-backdrop.is-beside-gear {
  background: transparent;
  backdrop-filter: none;
  align-items: flex-start;
  justify-content: flex-start;
  padding: 14px 14px 14px min(384px, 44vw);
  pointer-events: none;
}
.upgrade-modal {
  width: min(680px, 95vw);
  height: min(560px, calc(100dvh - 28px));
  max-height: calc(100dvh - 28px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #12171e;
  border: 1px solid #354352;
  border-radius: 10px;
  padding: 12px 14px;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.7);
  color: #e6edf5;
  pointer-events: auto;
}
.quad-grid {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 8px;
}
.quad-box {
  background: #161d25;
  border: 1px solid #26313d;
  border-radius: 8px;
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  min-height: 0;
}
.quad-box:nth-child(n + 3) {
  overflow-y: auto;
}
.box-tag {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: #f3c64f;
}
.actions-head-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.wu-close-btn {
  padding: 3px 9px;
  border-radius: 5px;
  border: 1px solid #384656;
  background: #1e2630;
  color: #d6e0ea;
  font-size: 11px;
  cursor: pointer;
}
.wu-close-btn:hover {
  border-color: #f3c64f;
  color: #f3c64f;
}
.weapon-stage {
  height: 76px;
  background: #0d1217;
  border: 1px solid #283340;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.weapon-stage.rarity-uncommon { border-color: rgba(46, 204, 113, 0.5); }
.weapon-stage.rarity-rare { border-color: rgba(52, 152, 219, 0.55); }
.weapon-stage.rarity-epic { border-color: rgba(180, 105, 255, 0.55); }
.weapon-stage.rarity-legendary { border-color: rgba(243, 198, 79, 0.65); }
.weapon-stage.rarity-mythic { border-color: rgba(255, 77, 79, 0.7); }
.weapon-hero {
  max-width: 82%;
  max-height: 82%;
  object-fit: contain;
}
.hero-fallback {
  font-size: 18px;
  font-weight: 700;
  color: #9cb0c2;
}
.weapon-name {
  font-size: 16px;
  font-weight: 700;
  color: #f3c64f;
  display: flex;
  align-items: center;
  gap: 8px;
}
.qty-tag {
  font-size: 12px;
  color: #5ef29d;
}
.weapon-sub {
  font-size: 11px;
  color: #96a7b8;
  margin-top: 2px;
}
.invest-row {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #82c4ff;
  margin-top: 6px;
}
.actions-head,
.stats-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.rouble-pill {
  font-size: 13px;
  font-weight: 800;
  color: #ff9529;
  background: rgba(255, 122, 0, 0.12);
  border: 1px solid rgba(255, 122, 0, 0.42);
  padding: 3px 10px;
  font-variant-numeric: tabular-nums;
}
.action-buttons {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.quick-transfer-row {
  grid-column: 1 / -1;
  display: flex;
  gap: 6px;
}
.op-btn {
  width: 100%;
  padding: 7px 9px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  border: 1px solid transparent;
}
.op-primary {
  background: #2e8b57;
  color: #fff;
}
.op-secondary {
  background: #253445;
  border-color: #3d556e;
  color: #d6e4f2;
}
.op-sell {
  background: rgba(243, 198, 79, 0.14);
  border-color: rgba(243, 198, 79, 0.45);
  color: #f3c64f;
}
.op-close {
  background: #212932;
  border-color: #35414f;
  color: #aebbc8;
}
.action-tip {
  font-size: 11px;
  color: #8696a6;
  margin-top: auto;
}
.feedback-ok {
  color: #5ef29d;
  font-weight: 700;
}
.stats-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.stat-top {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  margin-bottom: 4px;
}
.stat-label {
  color: #9bb0c4;
}
.stat-val {
  font-weight: 700;
  color: #e4e8ec;
}
.stat-val.is-boost {
  color: #5ef29d;
}
.stat-val .arrow {
  color: #7f91a3;
  margin: 0 2px;
}
.stat-bar-bg {
  position: relative;
  height: 7px;
  background: #0c1014;
  border-radius: 999px;
  overflow: hidden;
}
.stat-bar-cur {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  background: #4aa3df;
  border-radius: 999px;
  transition: width 0.2s ease;
}
.stat-bar-preview {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  background: #5ef29d;
  border-radius: 999px;
  box-shadow: 0 0 8px rgba(94, 242, 157, 0.65);
  transition: width 0.15s ease;
}
.stat-extra {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 6px;
  border-top: 1px solid #26303b;
  font-size: 12px;
}
.extra-val {
  color: #6d7e90;
}
.extra-val.active,
.extra-val.preview {
  color: #f3c64f;
  font-weight: 700;
}
.upgrade-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.up-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 10px;
  background: #1d2630;
  border: 1px solid #2d3a48;
  border-radius: 6px;
}
.up-row.special-row {
  border-color: rgba(243, 198, 79, 0.45);
  background: linear-gradient(90deg, rgba(243, 198, 79, 0.08), #1d2630);
}
.up-info {
  flex: 1;
  min-width: 0;
}
.up-name {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 700;
}
.up-lv {
  margin-left: auto;
  font-size: 11px;
  color: #8596a8;
}
.up-desc {
  font-size: 11px;
  color: #9cb0c2;
  margin-top: 2px;
}
.up-btn,
.special-btn {
  min-width: 78px;
  padding: 6px 10px;
  border-radius: 4px;
  border: none;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.up-btn {
  background: #2e8b57;
  color: #fff;
}
.up-btn:hover:not(:disabled) {
  background: #36a366;
}
.special-btn {
  background: #d99b26;
  color: #111;
}
.special-btn:hover:not(:disabled) {
  background: #f0b138;
}
.up-btn:disabled,
.special-btn:disabled {
  background: #27303a;
  color: #657485;
  cursor: not-allowed;
}
.max-badge {
  min-width: 78px;
  text-align: center;
  font-size: 11px;
  font-weight: 700;
  padding: 4px 8px;
  border-radius: 4px;
  color: #5ef29d;
  background: rgba(94, 242, 157, 0.14);
  border: 1px solid rgba(94, 242, 157, 0.4);
}
.no-upgrade-tip {
  font-size: 12px;
  color: #8293a4;
  padding: 20px 0;
  text-align: center;
}
.compat-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.compat-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  background: #1d2630;
  border: 1px solid #2e3b49;
  border-radius: 5px;
  font-size: 12px;
}
.compat-icon {
  width: 24px;
  height: 24px;
  object-fit: contain;
}
.bag-preview-grid {
  display: grid;
  gap: 4px;
  padding: 8px;
  background: #0f1419;
  border: 1px solid #25303b;
  border-radius: 6px;
  width: fit-content;
}
.bag-preview-cell {
  width: 24px;
  height: 24px;
  background: #1b242d;
  border: 1px solid #2c3947;
  border-radius: 3px;
}
.tactical-card {
  padding: 12px;
  background: #1a222b;
  border: 1px solid #2c3845;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.65;
  color: #aebec9;
}
.tactical-card p {
  margin: 0;
}
.side-note {
  margin-top: auto;
  font-size: 11px;
  line-height: 1.5;
  color: #8394a5;
}
.op-reroll {
  background: #233346;
  border: 1px solid #3c6999;
  color: #9ed4ff;
}
.op-reroll:hover:not(:disabled) {
  background: #2b415a;
}
.op-reroll:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.affix-section {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed #26313c;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.affix-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.affix-none {
  font-size: 11px;
  color: #6c7d8e;
}
.affix-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.affix-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 7px;
  border-left: 3px solid #d8dee6;
  border-radius: 4px;
  font-size: 11px;
  line-height: 1.35;
}
.affix-tier-pill {
  font-weight: 800;
  flex-shrink: 0;
}
.affix-name {
  font-weight: 700;
  flex-shrink: 0;
}
.affix-desc {
  color: #dce6f0;
  margin-left: auto;
  text-align: right;
}
.up-mats {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 4px;
}
.mat-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  background: rgba(16, 22, 29, 0.9);
  border: 1px solid #2b3744;
}
.mat-cnt-txt.ok {
  color: #5ef29d;
}
.mat-cnt-txt.lack {
  color: #ff6b6b;
}
.mat-icon {
  width: 14px;
  height: 14px;
  object-fit: contain;
}

@media (max-height: 860px) {
  .upgrade-modal {
    padding: 9px 11px;
  }
  .quad-grid {
    gap: 8px;
  }
  .quad-box {
    padding: 8px 10px;
    gap: 6px;
  }
  .weapon-stage {
    height: 68px;
  }
  .weapon-name {
    font-size: 14px;
  }
  .op-btn {
    padding: 5px 8px;
    font-size: 11px;
  }
  .stats-list {
    gap: 5px;
  }
  .stat-top {
    font-size: 11px;
    margin-bottom: 2px;
  }
  .stat-bar-bg {
    height: 5px;
  }
  .affix-section {
    margin-top: 4px;
    padding-top: 5px;
    gap: 4px;
  }
  .affix-row {
    padding: 3px 6px;
    font-size: 10.5px;
  }
  .upgrade-list {
    gap: 5px;
  }
  .up-row {
    padding: 5px 8px;
    gap: 8px;
  }
  .up-name {
    font-size: 11.5px;
  }
  .up-desc {
    font-size: 10.5px;
    margin-top: 1px;
  }
  .up-mats {
    margin-top: 2px;
    gap: 4px;
  }
  .mat-chip {
    padding: 1px 5px;
    font-size: 9.5px;
  }
  .up-btn,
  .special-btn {
    padding: 5px 8px;
    font-size: 11px;
    min-width: 72px;
  }
}

@media (max-height: 660px), (max-width: 960px), (pointer: coarse) {
  .modal-backdrop {
    padding: 6px;
  }
  .upgrade-modal {
    width: min(900px, 98vw);
    max-height: calc(100dvh - 12px);
    padding: 8px 10px;
  }
  .tactical-card {
    padding: 8px;
    font-size: 11px;
  }
}

@media (max-width: 720px) {
  .quad-grid {
    grid-template-columns: 1fr;
  }
}
</style>
