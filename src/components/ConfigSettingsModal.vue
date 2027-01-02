<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  resetRuntimeConfigToDefaults,
  saveAndApplyRuntimeConfig,
  snapshotLiveConfig,
  type RuntimeConfigBundle,
} from '@/config/runtimeConfig';
import { getItemDef } from '@/data/items';
import { useGameStore } from '@/core/gameStore';
import type { SafeBoxLevel } from '@/data/safeBoxUpgrade';
import type { ItemDefinition, ItemRarity, UpgradeDimension } from '@/data/types';
import { UPGRADE_DIMENSION_TEMPLATES, UPGRADE_DIMENSIONS, type UpgradeMaterialReq } from '@/data/weaponUpgrade';
import { MELEE_LIBRARY } from '@/data/meleeLibrary';
import CollectiblePickerTab from '@/components/CollectiblePickerTab.vue';

const emit = defineEmits<{ close: []; saved: [] }>();
const store = useGameStore();

type ConfigTab = 'player' | 'enemy' | 'weapon' | 'melee' | 'upgrade' | 'gear' | 'loot' | 'collectible' | 'picker' | 'safebox';
const ENEMY_CONFIG_TABS = [
  { key: 'ranged_common', label: '远程通用AI' },
  { key: 'scavenger', label: '拾荒者' },
  { key: 'mercenary', label: '精英佣兵' },
  { key: 'boss_anvil', label: '首领·铁砧' },
  { key: 'heavy_gunner', label: '重机枪兵' },
  { key: 'sniper', label: '狙击手' },
  { key: 'shield', label: '盾牌兵' },
  { key: 'raider_chief', label: '掠夺者首领' },
  { key: 'zombie', label: '丧尸' },
  { key: 'pyro', label: '纵火狂' },
  { key: 'web_spider', label: '织网蛛' },
  { key: 'jump_spider', label: '跳蛛精英' },
  { key: 'dazhuang', label: '大壮' },
  { key: 'militia_common', label: '民兵群刷新' },
  { key: 'militia_pipe', label: '民兵·钢管' },
  { key: 'militia_bat', label: '民兵·狼牙棒' },
  { key: 'wasteland_hound', label: '荒原猎犬' },
  { key: 'acid_sac_beast', label: '酸液囊兽' },
  { key: 'carrion_crawler', label: '腐肉爬行者' },
  { key: 'burrow_nest', label: '穴居虫巢' },
  { key: 'burrow_black_bug', label: '黑色撕咬虫' },
  { key: 'burrow_red_bug', label: '红色自爆虫' },
  { key: 'smuggler', label: '金色走私客' },
  { key: 'tier_mult', label: '等级成长倍率' },
] as const;
type EnemyConfigTabKey = (typeof ENEMY_CONFIG_TABS)[number]['key'];
const selectedEnemyKey = ref<EnemyConfigTabKey>('scavenger');
const safeBoxLevels: SafeBoxLevel[] = [1, 2, 3, 4];

const helmetItems = computed(() =>
  Object.values(draft.value.gearItems)
    .filter((d) => d.equipSlot === 'head')
    .sort((a, b) => (a.armorLevel ?? 0) - (b.armorLevel ?? 0))
);
const armorItems = computed(() =>
  Object.values(draft.value.gearItems)
    .filter((d) => d.equipSlot === 'body')
    .sort((a, b) => (a.armorLevel ?? 0) - (b.armorLevel ?? 0))
);

const activeTab = ref<ConfigTab>('player');
const draft = ref<RuntimeConfigBundle>(snapshotLiveConfig());
const statusMsg = ref('');

const WEAPON_LABELS: Record<string, string> = {
  pistol: 'M9 手枪',
  smg: 'MP5 冲锋枪',
  rhino: '犀牛冲锋枪',
  rifle: 'AK-74 步枪',
  m4a1: 'M4A1 步枪',
  rpk: 'RPK 轻机枪',
  shotgun: 'M870 霰弹枪',
  dmr: 'SKS 射手步枪',
  sniper: 'M24 狙击步枪',
};

const CONTAINER_LABELS: Record<string, string> = {
  trash_bag: '垃圾袋',
  parcel_box: '快递箱',
  locker_cabinet: '储物柜',
  military_crate: '军用补给箱',
  high_tier_safe: '高级保险箱',
};

const selectedUpgradeWeapon = ref<string>('pistol');
const upgradeWeaponKeys = computed(() => Object.keys(draft.value.weaponUpgrade));

// 可供选择的收藏品/物资列表（按稀有度从高到低排序）
const RARITY_ORDER: Record<string, number> = {
  mythic: 6,
  legendary: 5,
  epic: 4,
  rare: 3,
  uncommon: 2,
  common: 1,
};

const collectibleItems = computed(() =>
  Object.values(draft.value.collectibles)
    .sort((a, b) => (RARITY_ORDER[b.rarity] ?? 0) - (RARITY_ORDER[a.rarity] ?? 0))
);

// 收藏品增删改查筛选与新建表单
const colSearch = ref('');
const colRarityFilter = ref<'all' | ItemRarity>('all');
const showAddCollectible = ref(false);
const newCol = ref<{
  id: string;
  name: string;
  shortName: string;
  rarity: ItemRarity;
  baseValue: number;
  weightKg: number;
  gridW: number;
  gridH: number;
  maxStack: number;
  icon: string;
  description: string;
}>({
  id: '',
  name: '',
  shortName: '',
  rarity: 'legendary',
  baseValue: 30000,
  weightKg: 0.8,
  gridW: 1,
  gridH: 1,
  maxStack: 1,
  icon: '',
  description: '战区搜刮获得的稀缺收藏品。',
});

const filteredManageCollectibles = computed(() => {
  const q = colSearch.value.trim().toLowerCase();
  return collectibleItems.value.filter((d) => {
    if (colRarityFilter.value !== 'all' && d.rarity !== colRarityFilter.value) return false;
    if (!q) return true;
    return (
      d.name.toLowerCase().includes(q) ||
      d.shortName.toLowerCase().includes(q) ||
      d.id.toLowerCase().includes(q)
    );
  });
});

function createNewCollectible(): void {
  const name = newCol.value.name.trim();
  if (!name) {
    statusMsg.value = '请输入收藏品名称！';
    return;
  }
  let id = newCol.value.id.trim().replace(/[^a-zA-Z0-9_]/g, '_');
  if (!id) {
    id = `loot_custom_${Date.now().toString(36)}`;
  }
  if (draft.value.collectibles[id]) {
    statusMsg.value = `ID "${id}" 已存在，请更换！`;
    return;
  }
  const def: ItemDefinition = {
    id,
    name,
    shortName: newCol.value.shortName.trim() || name.slice(0, 6),
    category: 'valuable',
    rarity: newCol.value.rarity,
    gridW: Math.max(1, Math.min(4, newCol.value.gridW || 1)),
    gridH: Math.max(1, Math.min(4, newCol.value.gridH || 1)),
    weightKg: Math.max(0.05, Number(newCol.value.weightKg) || 0.5),
    baseValue: Math.max(1, Number(newCol.value.baseValue) || 1000),
    maxStack: Math.max(1, Number(newCol.value.maxStack) || 1),
    ...(newCol.value.icon.trim() ? { icon: newCol.value.icon.trim() } : {}),
    description: newCol.value.description.trim() || '自定义收藏品。',
  };
  draft.value.collectibles[id] = def;
  showAddCollectible.value = false;
  newCol.value.id = '';
  newCol.value.name = '';
  newCol.value.shortName = '';
  statusMsg.value = `已添加收藏品「${def.name}」（记得点击右下角「保存并应用」生效）`;
}

function deleteCollectible(id: string): void {
  delete draft.value.collectibles[id];
  statusMsg.value = `已移除收藏品 ${id}（点击右下角「保存并应用」后生效）`;
}

// 搜索下拉状态：key 形如 "damage-0" / "damage-1" / "special"
const openPickerKey = ref<string | null>(null);
const pickerSearch = ref('');

const filteredCollectibles = computed(() => {
  const q = pickerSearch.value.trim().toLowerCase();
  if (!q) return collectibleItems.value;
  return collectibleItems.value.filter(
    (d) =>
      d.name.toLowerCase().includes(q) ||
      d.shortName.toLowerCase().includes(q) ||
      d.id.toLowerCase().includes(q) ||
      (draft.value.rarity[d.rarity]?.label ?? '').toLowerCase().includes(q)
  );
});

function togglePicker(key: string): void {
  if (openPickerKey.value === key) {
    openPickerKey.value = null;
  } else {
    openPickerKey.value = key;
    pickerSearch.value = '';
  }
}

function getDimMaterials(dim: UpgradeDimension, lvIdx: 0 | 1): UpgradeMaterialReq[] {
  const cfg = draft.value.weaponUpgrade[selectedUpgradeWeapon.value]?.dimensions[dim];
  if (!cfg) return [];
  if (!cfg.materials) cfg.materials = [[], []];
  if (!cfg.materials[lvIdx]) cfg.materials[lvIdx] = [];
  return cfg.materials[lvIdx];
}

function getSpecialMaterials(): UpgradeMaterialReq[] {
  const cfg = draft.value.weaponUpgrade[selectedUpgradeWeapon.value]?.special;
  if (!cfg) return [];
  if (!cfg.materials) cfg.materials = [];
  return cfg.materials;
}

function getSafeBoxMaterials(lv: SafeBoxLevel): UpgradeMaterialReq[] {
  const tier = draft.value.safeBoxUpgrade[lv];
  if (!tier) return [];
  if (!tier.materials) tier.materials = [];
  return tier.materials;
}

function addMaterialToTarget(targetKey: string, defId: string): void {
  let list: UpgradeMaterialReq[];
  if (targetKey === 'special') {
    list = getSpecialMaterials();
  } else if (targetKey.startsWith('sb-')) {
    const lv = Number(targetKey.slice(3)) as SafeBoxLevel;
    list = getSafeBoxMaterials(lv);
  } else {
    const [dim, lvStr] = targetKey.split('-') as [UpgradeDimension, string];
    list = getDimMaterials(dim, lvStr === '1' ? 1 : 0);
  }
  const existing = list.find((m) => m.defId === defId);
  if (existing) {
    existing.count += 1;
  } else {
    list.push({ defId, count: 1 });
  }
  openPickerKey.value = null;
}

function removeMaterialFromTarget(list: UpgradeMaterialReq[], idx: number): void {
  list.splice(idx, 1);
}

async function handleSave(): Promise<void> {
  const res = await saveAndApplyRuntimeConfig(draft.value);
  store.syncStorageDimensions();
  statusMsg.value = res.ok
    ? '已覆盖写入源码：src/config/customConfig.json'
    : `已内存应用，但写回源码失败：${res.error ?? '请确认在 vite dev 下运行'}`;
  emit('saved');
}

async function handleReset(): Promise<void> {
  const res = await resetRuntimeConfigToDefaults();
  draft.value = res.bundle;
  store.syncStorageDimensions();
  statusMsg.value = res.ok
    ? '↺ 已恢复出厂默认并清空 src/config/customConfig.json。'
    : `↺ 已恢复默认，但清空源码失败：${res.error ?? '未知错误'}`;
  emit('saved');
}
</script>

<template>
  <div class="cfg-backdrop" @mousedown.stop @click.self="emit('close')">
    <div class="cfg-modal">
      <header class="cfg-header">
        <div>
          <h2>全局数值与配置设置</h2>
          <p>所有修改保存后自动持久化到本地，无需改代码，下次启动自动生效</p>
        </div>
        <button class="cfg-close" @click="emit('close')">✕ 关闭</button>
      </header>

      <nav class="cfg-tabs">
        <button :class="{ active: activeTab === 'player' }" @click="activeTab = 'player'">
          主角与经济
        </button>
        <button :class="{ active: activeTab === 'enemy' }" @click="activeTab = 'enemy'">
          敌人设置
        </button>
        <button :class="{ active: activeTab === 'weapon' }" @click="activeTab = 'weapon'">
          武器与词条
        </button>
        <button :class="{ active: activeTab === 'upgrade' }" @click="activeTab = 'upgrade'">
          武器升级与材料
        </button>
        <button :class="{ active: activeTab === 'gear' }" @click="activeTab = 'gear'">
          头盔与护甲
        </button>
        <button :class="{ active: activeTab === 'loot' }" @click="activeTab = 'loot'">
          战利品与爆率
        </button>
        <button :class="{ active: activeTab === 'collectible' }" @click="activeTab = 'collectible'">
          收藏品管理 ({{ collectibleItems.length }})
        </button>
        <button :class="{ active: activeTab === 'picker' }" @click="activeTab = 'picker'">
          收藏品图鉴 (873)
        </button>
        <button :class="{ active: activeTab === 'melee' }" @click="activeTab = 'melee'">
          近战武器库 ({{ MELEE_LIBRARY.length }})
        </button>
        <button :class="{ active: activeTab === 'safebox' }" @click="activeTab = 'safebox'">
          安全箱配置
        </button>
      </nav>

      <div class="cfg-body" @click="openPickerKey = null">
        <!-- 1. 主角与经济 -->
        <section v-if="activeTab === 'melee'" class="cfg-section">
          <div class="cfg-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px;">
              <div>
                <h3 style="margin:0;">近战武器素材库（Domin Dev 50 把）</h3>
                <p style="margin:4px 0 0;font-size:12px;color:#8fa0b2;">
                  目前仅启用 <strong>#44 消防斧</strong>（已上架黑市商人）。其余 49 把保留在此，后期需要哪把随时启用。
                </p>
              </div>
              <a
                href="/melee-showcase.html"
                target="_blank"
                style="padding:6px 12px;border-radius:6px;border:1px solid rgba(255,159,64,0.55);color:#ffd099;text-decoration:none;font-size:12px;white-space:nowrap;"
              >
                打开手持预览页 ↗
              </a>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;">
              <div
                v-for="mw in MELEE_LIBRARY"
                :key="mw.id"
                :style="{
                  background: mw.enabled ? 'rgba(46,229,163,0.1)' : '#111821',
                  border: mw.enabled ? '1px solid rgba(46,229,163,0.55)' : '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '8px',
                  padding: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '4px',
                }"
              >
                <div style="width:96px;height:48px;display:flex;align-items:center;justify-content:center;">
                  <img
                    :src="mw.previewSrc"
                    :alt="mw.name"
                    class="pixel-art"
                    :style="{
                      maxWidth: '92px',
                      maxHeight: '46px',
                      transform: mw.flipY ? 'scaleY(-1)' : undefined,
                    }"
                  />
                </div>
                <span style="font-size:11px;color:#8fa0b2;font-family:monospace;">#{{ mw.id }}</span>
                <span style="font-size:12px;font-weight:700;color:#eef4f9;">{{ mw.name }}</span>
                <span
                  :style="{
                    fontSize: '10px',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    background: mw.enabled ? 'rgba(46,229,163,0.2)' : 'rgba(255,255,255,0.06)',
                    color: mw.enabled ? '#6df0b8' : '#8ea0b2',
                  }"
                >
                  {{ mw.enabled ? '已启用 · 商店可购' : '待启用' }}
                </span>
              </div>
            </div>
          </div>
        </section>

        <section v-if="activeTab === 'player'" class="cfg-section">
          <div class="cfg-card">
            <h3>干员战斗属性</h3>
            <div class="form-grid">
              <label>最大生命值 (HP)<input v-model.number="draft.player.playerMaxHp" type="number" min="10" /></label>
              <label>最大体力值<input v-model.number="draft.player.playerMaxStamina" type="number" min="10" /></label>
              <label>步行移动速度 (px/s)<input v-model.number="draft.player.walkSpeed" type="number" min="20" /></label>
              <label>冲刺移动速度 (px/s)<input v-model.number="draft.player.sprintSpeed" type="number" min="40" /></label>
              <label>撤离倒计时 (毫秒)<input v-model.number="draft.player.extractDurationMs" type="number" step="500" min="1000" /></label>
              <label>子弹飞行速度缩放<input v-model.number="draft.player.bulletSpeedScale" type="number" step="0.5" min="1" /></label>
            </div>
            <h3 style="margin-top: 12px">穿甲与未穿甲双伤系数（甲伤 + 肉伤同步结算）</h3>
            <div class="form-grid">
              <label>玩家穿甲→敌人肉伤比例<input v-model.number="draft.player.penetratedDamageRatio.playerToEnemyHp" type="number" step="0.05" min="0" max="2" /></label>
              <label>玩家穿甲→敌人甲伤比例<input v-model.number="draft.player.penetratedDamageRatio.playerToEnemyArmorWear" type="number" step="0.05" min="0" max="2" /></label>
              <label>敌人穿甲→玩家肉伤比例<input v-model.number="draft.player.penetratedDamageRatio.enemyToPlayerHp" type="number" step="0.05" min="0" max="2" /></label>
              <label>敌人穿甲→玩家甲伤比例<input v-model.number="draft.player.penetratedDamageRatio.enemyToPlayerArmorWear" type="number" step="0.05" min="0" max="2" /></label>
              <label>玩家未穿→敌人钝伤比例<input v-model.number="draft.player.blockedDamageRatio.playerToEnemyHp" type="number" step="0.05" min="0" max="1" /></label>
              <label>玩家未穿→敌人甲伤比例<input v-model.number="draft.player.blockedDamageRatio.playerToEnemyArmorWear" type="number" step="0.05" min="0" max="2" /></label>
              <label>敌人未穿→玩家钝伤比例<input v-model.number="draft.player.blockedDamageRatio.enemyToPlayerHp" type="number" step="0.05" min="0" max="1" /></label>
              <label>敌人未穿→玩家甲伤比例<input v-model.number="draft.player.blockedDamageRatio.enemyToPlayerArmorWear" type="number" step="0.05" min="0" max="2" /></label>
            </div>
          </div>

          <div class="cfg-card">
            <h3>经济与容器容量（新存档生效 / 仓库格子即时生效）</h3>
            <div class="form-grid">
              <label>新存档初始金币<input v-model.number="draft.economy.initialRoubles" type="number" step="1000" min="0" /></label>
              <label>仓库列数 (宽)<input v-model.number="draft.economy.stashCols" type="number" min="6" max="24" /></label>
              <label>仓库行数 (高)<input v-model.number="draft.economy.stashRows" type="number" min="10" max="80" /></label>
              <label>随身口袋列数<input v-model.number="draft.economy.pocketCols" type="number" min="1" max="10" /></label>
              <label>
                安全箱初始等级（新存档生效）
                <select v-model.number="draft.economy.initialSafeBoxLevel" class="col-select" style="padding: 5px 8px; font-size: 12px">
                  <option v-for="lv in safeBoxLevels" :key="lv" :value="lv">
                    Lv.{{ lv }} {{ draft.safeBoxUpgrade[lv].name }} ({{ draft.safeBoxUpgrade[lv].cols }}×{{ draft.safeBoxUpgrade[lv].rows }})
                  </option>
                </select>
              </label>
            </div>
          </div>
        </section>

        <!-- 2. 敌人设置（同武器升级页的分类按钮切换） -->
        <section v-if="activeTab === 'enemy'" class="cfg-section">
          <div class="weapon-pill-bar">
            <button
              v-for="ek in ENEMY_CONFIG_TABS"
              :key="ek.key"
              :class="{ active: selectedEnemyKey === ek.key }"
              @click="selectedEnemyKey = ek.key"
            >
              {{ ek.label }}
            </button>
          </div>

          <div v-if="selectedEnemyKey === 'ranged_common'" class="cfg-card">
            <h3>远程通用 AI 参数</h3>
            <div class="form-grid">
              <label>警戒发现距离 (px)<input v-model.number="draft.rangedEnemy.aggroRangePx" type="number" /></label>
              <label>停步站桩距离 (px)<input v-model.number="draft.rangedEnemy.holdFireRangePx" type="number" /></label>
              <label>攻击射程 (px)<input v-model.number="draft.rangedEnemy.attackRangePx" type="number" /></label>
              <label>弹匣容量 (发)<input v-model.number="draft.rangedEnemy.magSize" type="number" min="1" /></label>
              <label>换弹耗时 (ms)<input v-model.number="draft.rangedEnemy.reloadTimeMs" type="number" step="50" /></label>
              <label>子弹飞速 (px/s)<input v-model.number="draft.rangedEnemy.bulletSpeedPx" type="number" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'scavenger'" class="cfg-card">
            <h3>拾荒者</h3>
            <div class="form-grid">
              <label>血量<input v-model.number="draft.rangedEnemy.scavenger.hp" type="number" /></label>
              <label>护甲耐久<input v-model.number="draft.rangedEnemy.scavenger.armorDurability" type="number" /></label>
              <label>最低甲级<input v-model.number="draft.rangedEnemy.scavenger.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高甲级<input v-model.number="draft.rangedEnemy.scavenger.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>追击速度<input v-model.number="draft.rangedEnemy.scavenger.chaseSpeed" type="number" /></label>
              <label>伤害<input v-model.number="draft.rangedEnemy.scavenger.bulletDamage" type="number" /></label>
              <label>穿甲级<input v-model.number="draft.rangedEnemy.scavenger.bulletPenLevel" type="number" min="1" max="6" /></label>
              <label>开火间隔(ms)<input v-model.number="draft.rangedEnemy.scavenger.fireIntervalMs" type="number" /></label>
              <label>默认体型<input v-model.number="draft.rangedEnemy.scavenger.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'mercenary'" class="cfg-card">
            <h3>精英佣兵</h3>
            <div class="form-grid">
              <label>血量<input v-model.number="draft.rangedEnemy.mercenary.hp" type="number" /></label>
              <label>护甲耐久<input v-model.number="draft.rangedEnemy.mercenary.armorDurability" type="number" /></label>
              <label>最低甲级<input v-model.number="draft.rangedEnemy.mercenary.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高甲级<input v-model.number="draft.rangedEnemy.mercenary.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>追击速度<input v-model.number="draft.rangedEnemy.mercenary.chaseSpeed" type="number" /></label>
              <label>伤害<input v-model.number="draft.rangedEnemy.mercenary.bulletDamage" type="number" /></label>
              <label>穿甲级<input v-model.number="draft.rangedEnemy.mercenary.bulletPenLevel" type="number" min="1" max="6" /></label>
              <label>开火间隔(ms)<input v-model.number="draft.rangedEnemy.mercenary.fireIntervalMs" type="number" /></label>
              <label>词条概率<input v-model.number="draft.enemyAffix.mercenaryChance" type="number" step="0.05" min="0" max="1" /></label>
              <label>默认体型<input v-model.number="draft.rangedEnemy.mercenary.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'boss_anvil'" class="cfg-card">
            <h3>首领 · 铁砧</h3>
            <div class="form-grid">
              <label>血量<input v-model.number="draft.rangedEnemy.boss.hp" type="number" /></label>
              <label>护甲耐久<input v-model.number="draft.rangedEnemy.boss.armorDurability" type="number" /></label>
              <label>最低甲级<input v-model.number="draft.rangedEnemy.boss.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高甲级<input v-model.number="draft.rangedEnemy.boss.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>追击速度<input v-model.number="draft.rangedEnemy.boss.chaseSpeed" type="number" /></label>
              <label>伤害<input v-model.number="draft.rangedEnemy.boss.bulletDamage" type="number" /></label>
              <label>穿甲级<input v-model.number="draft.rangedEnemy.boss.bulletPenLevel" type="number" min="1" max="6" /></label>
              <label>开火间隔(ms)<input v-model.number="draft.rangedEnemy.boss.fireIntervalMs" type="number" /></label>
              <label>默认体型<input v-model.number="draft.rangedEnemy.boss.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'heavy_gunner'" class="cfg-card">
            <h3>重机枪兵（精英）</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.heavyGunner.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.heavyGunner.spawnCountRange[1]" type="number" min="0" /></label>
              <label>基础血量<input v-model.number="draft.heavyGunner.hp" type="number" /></label>
              <label>基础护甲耐久<input v-model.number="draft.heavyGunner.armorDurability" type="number" /></label>
              <label>最低护甲等级<input v-model.number="draft.heavyGunner.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高护甲等级<input v-model.number="draft.heavyGunner.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>追击速度 (px/s)<input v-model.number="draft.heavyGunner.chaseSpeed" type="number" /></label>
              <label>巡逻速度 (px/s)<input v-model.number="draft.heavyGunner.patrolSpeed" type="number" /></label>
              <label>单发伤害<input v-model.number="draft.heavyGunner.bulletDamage" type="number" /></label>
              <label>子弹穿甲等级<input v-model.number="draft.heavyGunner.bulletPenLevel" type="number" min="1" max="6" /></label>
              <label>连射间隔 (ms)<input v-model.number="draft.heavyGunner.fireIntervalMs" type="number" min="30" /></label>
              <label>单链发数<input v-model.number="draft.heavyGunner.burstMagSize" type="number" min="1" /></label>
              <label>散布角度 (度)<input v-model.number="draft.heavyGunner.spreadDeg" type="number" min="0" /></label>
              <label>预热前摇 (ms)<input v-model.number="draft.heavyGunner.windupMs" type="number" min="0" step="50" /></label>
              <label>散热换链 (ms)<input v-model.number="draft.heavyGunner.cooldownMs" type="number" min="200" step="100" /></label>
              <label>背击易伤倍率<input v-model.number="draft.heavyGunner.backWeakPointMult" type="number" step="0.05" min="1" max="3" /></label>
              <label>背击过热概率<input v-model.number="draft.heavyGunner.backOverheatChance" type="number" step="0.05" min="0" max="1" /></label>
              <label>强制过热时长(ms)<input v-model.number="draft.heavyGunner.forcedOverheatMs" type="number" step="100" min="500" /></label>
              <label>精英词条概率<input v-model.number="draft.heavyGunner.affixChance" type="number" step="0.05" min="0" max="1" /></label>
              <label>默认体型/高度倍率<input v-model.number="draft.heavyGunner.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'sniper'" class="cfg-card">
            <h3>狙击手</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.sniperEnemy.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.sniperEnemy.spawnCountRange[1]" type="number" min="0" /></label>
              <label>基础血量<input v-model.number="draft.sniperEnemy.hp" type="number" /></label>
              <label>基础护甲耐久<input v-model.number="draft.sniperEnemy.armorDurability" type="number" /></label>
              <label>最低护甲等级<input v-model.number="draft.sniperEnemy.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高护甲等级<input v-model.number="draft.sniperEnemy.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>拉距移速 (px/s)<input v-model.number="draft.sniperEnemy.chaseSpeed" type="number" /></label>
              <label>警戒距离 (px)<input v-model.number="draft.sniperEnemy.aggroRangePx" type="number" /></label>
              <label>后撤阈值 (px)<input v-model.number="draft.sniperEnemy.preferredMinRangePx" type="number" /></label>
              <label>单发伤害<input v-model.number="draft.sniperEnemy.bulletDamage" type="number" /></label>
              <label>穿甲等级<input v-model.number="draft.sniperEnemy.bulletPenLevel" type="number" min="1" max="6" /></label>
              <label>子弹速度 (px/s)<input v-model.number="draft.sniperEnemy.bulletSpeedPx" type="number" /></label>
              <label>红线预警 (ms)<input v-model.number="draft.sniperEnemy.aimWarningMs" type="number" step="50" /></label>
              <label>拉栓冷却 (ms)<input v-model.number="draft.sniperEnemy.fireIntervalMs" type="number" step="100" /></label>
              <label>散布角度 (度)<input v-model.number="draft.sniperEnemy.spreadDeg" type="number" step="0.5" /></label>
              <label>词条概率<input v-model.number="draft.sniperEnemy.affixChance" type="number" step="0.05" min="0" max="1" /></label>
              <label>默认体型倍率<input v-model.number="draft.sniperEnemy.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'shield'" class="cfg-card">
            <h3>盾牌兵</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.shieldEnemy.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.shieldEnemy.spawnCountRange[1]" type="number" min="0" /></label>
              <label>基础血量<input v-model.number="draft.shieldEnemy.hp" type="number" /></label>
              <label>基础护甲耐久<input v-model.number="draft.shieldEnemy.armorDurability" type="number" /></label>
              <label>最低护甲等级<input v-model.number="draft.shieldEnemy.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高护甲等级<input v-model.number="draft.shieldEnemy.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>推进速度 (px/s)<input v-model.number="draft.shieldEnemy.chaseSpeed" type="number" /></label>
              <label>挥棍距离 (px)<input v-model.number="draft.shieldEnemy.attackRangePx" type="number" /></label>
              <label>近战伤害<input v-model.number="draft.shieldEnemy.damage" type="number" /></label>
              <label>穿甲等级<input v-model.number="draft.shieldEnemy.penLevel" type="number" min="1" max="6" /></label>
              <label>攻击冷却 (ms)<input v-model.number="draft.shieldEnemy.attackCooldownMs" type="number" step="50" /></label>
              <label>击退距离 (px)<input v-model.number="draft.shieldEnemy.knockbackPx" type="number" /></label>
              <label>正面受伤倍率<input v-model.number="draft.shieldEnemy.frontalDamageMult" type="number" step="0.05" min="0.05" max="1" /></label>
              <label>盾牌独立耐久<input v-model.number="draft.shieldEnemy.shieldHp" type="number" min="10" /></label>
              <label>破盾硬直 (ms)<input v-model.number="draft.shieldEnemy.breakStunMs" type="number" step="50" min="0" /></label>
              <label>破盾移速倍率<input v-model.number="draft.shieldEnemy.brokenSpeedMult" type="number" step="0.05" min="0.8" max="2" /></label>
              <label>词条概率<input v-model.number="draft.shieldEnemy.affixChance" type="number" step="0.05" min="0" max="1" /></label>
              <label>默认体型倍率<input v-model.number="draft.shieldEnemy.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'raider_chief'" class="cfg-card">
            <h3>BOSS · 装甲掠夺者首领</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.raiderChief.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.raiderChief.spawnCountRange[1]" type="number" min="0" /></label>
              <label>基础血量<input v-model.number="draft.raiderChief.hp" type="number" /></label>
              <label>基础护甲耐久<input v-model.number="draft.raiderChief.armorDurability" type="number" /></label>
              <label>最低护甲等级<input v-model.number="draft.raiderChief.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高护甲等级<input v-model.number="draft.raiderChief.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>追击速度 (px/s)<input v-model.number="draft.raiderChief.chaseSpeed" type="number" /></label>
              <label>远程射程 (px)<input v-model.number="draft.raiderChief.attackRangePx" type="number" /></label>
              <label>远程单发伤害<input v-model.number="draft.raiderChief.bulletDamage" type="number" /></label>
              <label>远程穿甲级<input v-model.number="draft.raiderChief.bulletPenLevel" type="number" min="1" max="6" /></label>
              <label>射击冷却 (ms)<input v-model.number="draft.raiderChief.shootCooldownMs" type="number" step="50" /></label>
              <label>重劈距离 (px)<input v-model.number="draft.raiderChief.cleaveRangePx" type="number" /></label>
              <label>重劈伤害<input v-model.number="draft.raiderChief.cleaveDamage" type="number" /></label>
              <label>重劈冷却 (ms)<input v-model.number="draft.raiderChief.cleaveCooldownMs" type="number" step="50" /></label>
              <label>狂暴血量线<input v-model.number="draft.raiderChief.enrageHpRatio" type="number" step="0.05" min="0.1" max="0.9" /></label>
              <label>狂暴倍率<input v-model.number="draft.raiderChief.enrageMult" type="number" step="0.05" min="1" max="2" /></label>
              <label>固定词条数<input v-model.number="draft.raiderChief.affixCount" type="number" min="0" max="4" /></label>
              <label>默认体型倍率<input v-model.number="draft.raiderChief.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'zombie'" class="cfg-card">
            <h3>丧尸（三阶段断肢）</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.zombieEnemy.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.zombieEnemy.spawnCountRange[1]" type="number" min="0" /></label>
              <label>基础血量<input v-model.number="draft.zombieEnemy.hp" type="number" /></label>
              <label>追击速度 (px/s)<input v-model.number="draft.zombieEnemy.chaseSpeed" type="number" /></label>
              <label>爬行速度 (px/s)<input v-model.number="draft.zombieEnemy.crawlerSpeed" type="number" /></label>
              <label>巡逻速度 (px/s)<input v-model.number="draft.zombieEnemy.patrolSpeed" type="number" /></label>
              <label>警戒距离 (px)<input v-model.number="draft.zombieEnemy.aggroRangePx" type="number" /></label>
              <label>攻击距离 (px)<input v-model.number="draft.zombieEnemy.attackRangePx" type="number" /></label>
              <label>完整阶段伤害<input v-model.number="draft.zombieEnemy.damage" type="number" /></label>
              <label>爬行撕咬伤害<input v-model.number="draft.zombieEnemy.crawlerDamage" type="number" /></label>
              <label>穿甲等级<input v-model.number="draft.zombieEnemy.penLevel" type="number" min="1" max="6" /></label>
              <label>攻击冷却 (ms)<input v-model.number="draft.zombieEnemy.attackCooldownMs" type="number" step="50" /></label>
              <label>击退距离 (px)<input v-model.number="draft.zombieEnemy.knockbackPx" type="number" /></label>
              <label>断臂血量线<input v-model.number="draft.zombieEnemy.oneArmHpRatio" type="number" step="0.05" min="0.1" max="0.95" /></label>
              <label>断腿血量线<input v-model.number="draft.zombieEnemy.crawlerHpRatio" type="number" step="0.05" min="0.05" max="0.8" /></label>
              <label>默认体型倍率<input v-model.number="draft.zombieEnemy.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'pyro'" class="cfg-card">
            <h3>纵火狂 · 投弹手</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.pyroEnemy.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.pyroEnemy.spawnCountRange[1]" type="number" min="0" /></label>
              <label>基础血量<input v-model.number="draft.pyroEnemy.hp" type="number" /></label>
              <label>基础护甲耐久<input v-model.number="draft.pyroEnemy.armorDurability" type="number" /></label>
              <label>最低护甲等级<input v-model.number="draft.pyroEnemy.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高护甲等级<input v-model.number="draft.pyroEnemy.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>移动速度 (px/s)<input v-model.number="draft.pyroEnemy.chaseSpeed" type="number" /></label>
              <label>警戒距离 (px)<input v-model.number="draft.pyroEnemy.aggroRangePx" type="number" /></label>
              <label>后撤距离 (px)<input v-model.number="draft.pyroEnemy.preferredMinRangePx" type="number" /></label>
              <label>最大投距 (px)<input v-model.number="draft.pyroEnemy.attackRangePx" type="number" /></label>
              <label>直击爆炸伤害<input v-model.number="draft.pyroEnemy.impactDamage" type="number" /></label>
              <label>火焰单次伤害<input v-model.number="draft.pyroEnemy.burnDamagePerTick" type="number" /></label>
              <label>灼烧间隔 (ms)<input v-model.number="draft.pyroEnemy.burnTickMs" type="number" step="50" /></label>
              <label>火焰持续 (ms)<input v-model.number="draft.pyroEnemy.fireDurationMs" type="number" step="200" /></label>
              <label>火焰半径 (px)<input v-model.number="draft.pyroEnemy.fireRadiusPx" type="number" /></label>
              <label>穿甲等级<input v-model.number="draft.pyroEnemy.penLevel" type="number" min="1" max="6" /></label>
              <label>投掷冷却 (ms)<input v-model.number="draft.pyroEnemy.throwCooldownMs" type="number" step="100" /></label>
              <label>飞行时间 (ms)<input v-model.number="draft.pyroEnemy.flightMs" type="number" step="50" /></label>
              <label>词条概率<input v-model.number="draft.pyroEnemy.affixChance" type="number" step="0.05" min="0" max="1" /></label>
              <label>背罐独立耐久<input v-model.number="draft.pyroEnemy.fuelTankHp" type="number" min="10" /></label>
              <label>低血引燃阈值<input v-model.number="draft.pyroEnemy.fuelPanicHpRatio" type="number" step="0.05" min="0.05" max="0.9" /></label>
              <label>低血引燃概率<input v-model.number="draft.pyroEnemy.fuelPanicChance" type="number" step="0.05" min="0" max="1" /></label>
              <label>乱窜时长 (ms)<input v-model.number="draft.pyroEnemy.panicDurationMs" type="number" step="100" /></label>
              <label>乱窜移速倍率<input v-model.number="draft.pyroEnemy.panicSpeedMult" type="number" step="0.05" min="1" max="2.5" /></label>
              <label>殉爆伤害<input v-model.number="draft.pyroEnemy.fuelExplosionDamage" type="number" min="1" /></label>
              <label>殉爆半径 (px)<input v-model.number="draft.pyroEnemy.fuelExplosionRadiusPx" type="number" min="40" /></label>
              <label>默认体型倍率<input v-model.number="draft.pyroEnemy.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'web_spider'" class="cfg-card">
            <h3>织网蛛</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.webSpider.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.webSpider.spawnCountRange[1]" type="number" min="0" /></label>
              <label>基础血量<input v-model.number="draft.webSpider.hp" type="number" /></label>
              <label>爬行速度 (px/s)<input v-model.number="draft.webSpider.chaseSpeed" type="number" /></label>
              <label>警戒距离 (px)<input v-model.number="draft.webSpider.aggroRangePx" type="number" /></label>
              <label>保持最小距离<input v-model.number="draft.webSpider.preferredMinRangePx" type="number" /></label>
              <label>最大吐网射程<input v-model.number="draft.webSpider.attackRangePx" type="number" /></label>
              <label>直击伤害<input v-model.number="draft.webSpider.damage" type="number" /></label>
              <label>穿甲等级<input v-model.number="draft.webSpider.penLevel" type="number" min="1" max="6" /></label>
              <label>吐网冷却 (ms)<input v-model.number="draft.webSpider.spitCooldownMs" type="number" step="100" /></label>
              <label>飞行时间 (ms)<input v-model.number="draft.webSpider.flightMs" type="number" step="50" /></label>
              <label>蛛网持续 (ms)<input v-model.number="draft.webSpider.webDurationMs" type="number" step="200" /></label>
              <label>蛛网半径 (px)<input v-model.number="draft.webSpider.webRadiusPx" type="number" /></label>
              <label>默认体型倍率<input v-model.number="draft.webSpider.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'jump_spider'" class="cfg-card">
            <h3>跳蛛精英</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.jumpSpider.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.jumpSpider.spawnCountRange[1]" type="number" min="0" /></label>
              <label>基础血量<input v-model.number="draft.jumpSpider.hp" type="number" /></label>
              <label>潜行速度 (px/s)<input v-model.number="draft.jumpSpider.chaseSpeed" type="number" /></label>
              <label>警戒距离 (px)<input v-model.number="draft.jumpSpider.aggroRangePx" type="number" /></label>
              <label>飞扑最小距离<input v-model.number="draft.jumpSpider.leapMinRangePx" type="number" /></label>
              <label>飞扑最大距离<input v-model.number="draft.jumpSpider.leapMaxRangePx" type="number" /></label>
              <label>飞扑落地伤害<input v-model.number="draft.jumpSpider.leapDamage" type="number" /></label>
              <label>近身咬击伤害<input v-model.number="draft.jumpSpider.biteDamage" type="number" /></label>
              <label>穿甲等级<input v-model.number="draft.jumpSpider.penLevel" type="number" min="1" max="6" /></label>
              <label>飞扑冷却 (ms)<input v-model.number="draft.jumpSpider.leapCooldownMs" type="number" step="100" /></label>
              <label>滞空时间 (ms)<input v-model.number="draft.jumpSpider.leapFlightMs" type="number" step="20" /></label>
              <label>击退距离 (px)<input v-model.number="draft.jumpSpider.knockbackPx" type="number" /></label>
              <label>默认体型倍率<input v-model.number="draft.jumpSpider.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'dazhuang'" class="cfg-card">
            <h3>大壮（精英）</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.dazhuang.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.dazhuang.spawnCountRange[1]" type="number" min="0" /></label>
              <label>基础血量<input v-model.number="draft.dazhuang.hp" type="number" /></label>
              <label>最低护甲等级<input v-model.number="draft.dazhuang.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高护甲等级<input v-model.number="draft.dazhuang.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>步行追击速度<input v-model.number="draft.dazhuang.walkSpeed" type="number" /></label>
              <label>巡逻速度 (px/s)<input v-model.number="draft.dazhuang.patrolSpeed" type="number" /></label>
              <label>冲锋速度 (px/s)<input v-model.number="draft.dazhuang.chargeSpeed" type="number" /></label>
              <label>冲锋距离 (m)<input v-model.number="draft.dazhuang.chargeDistanceM" type="number" min="5" /></label>
              <label>冲锋前摇 (ms)<input v-model.number="draft.dazhuang.chargeWindupMs" type="number" min="0" step="50" /></label>
              <label>冲锋冷却 (ms)<input v-model.number="draft.dazhuang.chargeCooldownMs" type="number" min="500" step="100" /></label>
              <label>冲锋伤害<input v-model.number="draft.dazhuang.chargeDamage" type="number" /></label>
              <label>冲锋穿甲级<input v-model.number="draft.dazhuang.chargePenLevel" type="number" min="1" max="6" /></label>
              <label>撞墙眩晕 (ms)<input v-model.number="draft.dazhuang.chargeStunMs" type="number" min="0" step="100" /></label>
              <label>默认体型/高度倍率<input v-model.number="draft.dazhuang.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'militia_common'" class="cfg-card">
            <h3>民兵群刷新与小队长词条</h3>
            <div class="form-grid">
              <label>聚堆群数(最小)<input v-model.number="draft.militiaEnemy.groupCountRange[0]" type="number" min="0" /></label>
              <label>聚堆群数(最大)<input v-model.number="draft.militiaEnemy.groupCountRange[1]" type="number" min="0" /></label>
              <label>每堆最少人数<input v-model.number="draft.militiaEnemy.groupSizeRange[0]" type="number" min="1" /></label>
              <label>每堆最多人数<input v-model.number="draft.militiaEnemy.groupSizeRange[1]" type="number" min="1" /></label>
              <label>小队长词条概率<input v-model.number="draft.enemyAffix.militiaLeaderChance" type="number" step="0.05" min="0" max="1" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'militia_pipe'" class="cfg-card">
            <h3>民兵 · 钢管</h3>
            <div class="form-grid">
              <label>血量<input v-model.number="draft.militiaEnemy.pipe.hp" type="number" /></label>
              <label>护甲耐久<input v-model.number="draft.militiaEnemy.pipe.armorDurability" type="number" /></label>
              <label>最低甲级<input v-model.number="draft.militiaEnemy.pipe.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高甲级<input v-model.number="draft.militiaEnemy.pipe.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>追击速度<input v-model.number="draft.militiaEnemy.pipe.chaseSpeed" type="number" /></label>
              <label>近战伤害<input v-model.number="draft.militiaEnemy.pipe.damage" type="number" /></label>
              <label>穿甲级<input v-model.number="draft.militiaEnemy.pipe.penLevel" type="number" min="1" max="6" /></label>
              <label>攻击间隔(ms)<input v-model.number="draft.militiaEnemy.pipe.attackCooldownMs" type="number" /></label>
              <label>默认体型<input v-model.number="draft.militiaEnemy.pipe.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'militia_bat'" class="cfg-card">
            <h3>民兵 · 狼牙棒</h3>
            <div class="form-grid">
              <label>血量<input v-model.number="draft.militiaEnemy.bat.hp" type="number" /></label>
              <label>护甲耐久<input v-model.number="draft.militiaEnemy.bat.armorDurability" type="number" /></label>
              <label>最低甲级<input v-model.number="draft.militiaEnemy.bat.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高甲级<input v-model.number="draft.militiaEnemy.bat.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>追击速度<input v-model.number="draft.militiaEnemy.bat.chaseSpeed" type="number" /></label>
              <label>近战伤害<input v-model.number="draft.militiaEnemy.bat.damage" type="number" /></label>
              <label>穿甲级<input v-model.number="draft.militiaEnemy.bat.penLevel" type="number" min="1" max="6" /></label>
              <label>攻击间隔(ms)<input v-model.number="draft.militiaEnemy.bat.attackCooldownMs" type="number" /></label>
              <label>默认体型<input v-model.number="draft.militiaEnemy.bat.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'wasteland_hound'" class="cfg-card">
            <h3>荒原猎犬</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.wastelandHound.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.wastelandHound.spawnCountRange[1]" type="number" min="0" /></label>
              <label>血量<input v-model.number="draft.wastelandHound.hp" type="number" /></label>
              <label>奔跑速度<input v-model.number="draft.wastelandHound.chaseSpeed" type="number" /></label>
              <label>咬击伤害<input v-model.number="draft.wastelandHound.damage" type="number" /></label>
              <label>默认体型<input v-model.number="draft.wastelandHound.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'acid_sac_beast'" class="cfg-card">
            <h3>酸液囊兽</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.acidSacBeast.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.acidSacBeast.spawnCountRange[1]" type="number" min="0" /></label>
              <label>血量<input v-model.number="draft.acidSacBeast.hp" type="number" /></label>
              <label>酸弹伤害<input v-model.number="draft.acidSacBeast.projectileDamage" type="number" /></label>
              <label>毒池单次伤害<input v-model.number="draft.acidSacBeast.puddleDamage" type="number" /></label>
              <label>默认体型<input v-model.number="draft.acidSacBeast.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'carrion_crawler'" class="cfg-card">
            <h3>腐肉爬行者</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.carrionCrawler.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.carrionCrawler.spawnCountRange[1]" type="number" min="0" /></label>
              <label>血量<input v-model.number="draft.carrionCrawler.hp" type="number" /></label>
              <label>惊醒距离<input v-model.number="draft.carrionCrawler.awakenRangePx" type="number" /></label>
              <label>扑击伤害<input v-model.number="draft.carrionCrawler.damage" type="number" /></label>
              <label>默认体型<input v-model.number="draft.carrionCrawler.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'burrow_nest'" class="cfg-card">
            <h3>穴居虫巢（建筑）</h3>
            <div class="form-grid">
              <label>随机刷新(最少)<input v-model.number="draft.burrowNest.spawnCountRange[0]" type="number" min="0" /></label>
              <label>随机刷新(最多)<input v-model.number="draft.burrowNest.spawnCountRange[1]" type="number" min="0" /></label>
              <label>巢穴血量<input v-model.number="draft.burrowNest.hp" type="number" /></label>
              <label>触发范围 (px)<input v-model.number="draft.burrowNest.triggerRangePx" type="number" min="100" /></label>
              <label>首次触发数量<input v-model.number="draft.burrowNest.initialSpawnCount" type="number" min="1" /></label>
              <label>最大存活虫数<input v-model.number="draft.burrowNest.maxAliveBugs" type="number" min="1" /></label>
              <label>出虫最小间隔(ms)<input v-model.number="draft.burrowNest.spawnIntervalMsRange[0]" type="number" min="500" step="200" /></label>
              <label>出虫最大间隔(ms)<input v-model.number="draft.burrowNest.spawnIntervalMsRange[1]" type="number" min="500" step="200" /></label>
              <label>黑虫比例 (0~1)<input v-model.number="draft.burrowNest.blackBugRatio" type="number" min="0" max="1" step="0.05" /></label>
              <label>子虫等级(0=随巢)<input v-model.number="draft.burrowNest.spawnBugLevel" type="number" min="0" max="6" /></label>
              <label>子虫血量倍率<input v-model.number="draft.burrowNest.spawnBugHpMult" type="number" min="0.2" step="0.1" /></label>
              <label>子虫伤害倍率<input v-model.number="draft.burrowNest.spawnBugDamageMult" type="number" min="0.2" step="0.1" /></label>
              <label>子虫移速倍率<input v-model.number="draft.burrowNest.spawnBugSpeedMult" type="number" min="0.2" step="0.1" /></label>
              <label>巢穴默认体型<input v-model.number="draft.burrowNest.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'burrow_black_bug'" class="cfg-card">
            <h3>黑色撕咬虫</h3>
            <div class="form-grid">
              <label>独立刷新(最少)<input v-model.number="draft.burrowBlackBug.spawnCountRange[0]" type="number" min="0" /></label>
              <label>独立刷新(最多)<input v-model.number="draft.burrowBlackBug.spawnCountRange[1]" type="number" min="0" /></label>
              <label>血量<input v-model.number="draft.burrowBlackBug.hp" type="number" /></label>
              <label>追击速度<input v-model.number="draft.burrowBlackBug.chaseSpeed" type="number" /></label>
              <label>撕咬伤害<input v-model.number="draft.burrowBlackBug.damage" type="number" /></label>
              <label>默认体型<input v-model.number="draft.burrowBlackBug.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'burrow_red_bug'" class="cfg-card">
            <h3>红色自爆虫</h3>
            <div class="form-grid">
              <label>独立刷新(最少)<input v-model.number="draft.burrowRedBug.spawnCountRange[0]" type="number" min="0" /></label>
              <label>独立刷新(最多)<input v-model.number="draft.burrowRedBug.spawnCountRange[1]" type="number" min="0" /></label>
              <label>血量<input v-model.number="draft.burrowRedBug.hp" type="number" /></label>
              <label>追击速度<input v-model.number="draft.burrowRedBug.chaseSpeed" type="number" /></label>
              <label>预警时长(ms)<input v-model.number="draft.burrowRedBug.warningDurationMs" type="number" step="50" /></label>
              <label>爆炸伤害<input v-model.number="draft.burrowRedBug.explosionDamage" type="number" /></label>
              <label>爆炸半径(px)<input v-model.number="draft.burrowRedBug.blastRadiusPx" type="number" /></label>
              <label>波及敌人伤害比例<input v-model.number="draft.burrowRedBug.enemySplashDamageRatio" type="number" step="0.05" min="0" max="1" /></label>
              <label>击退敌人距离(px)<input v-model.number="draft.burrowRedBug.enemyKnockbackPx" type="number" /></label>
              <label>默认体型<input v-model.number="draft.burrowRedBug.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'smuggler'" class="cfg-card">
            <h3>金色走私客</h3>
            <div class="form-grid">
              <label>刷新数量(最少)<input v-model.number="draft.smugglerEnemy.spawnCountRange[0]" type="number" min="0" /></label>
              <label>刷新数量(最多)<input v-model.number="draft.smugglerEnemy.spawnCountRange[1]" type="number" min="0" /></label>
              <label>血量<input v-model.number="draft.smugglerEnemy.hp" type="number" /></label>
              <label>护甲耐久<input v-model.number="draft.smugglerEnemy.armorDurability" type="number" /></label>
              <label>最低甲级<input v-model.number="draft.smugglerEnemy.armorLevelRange[0]" type="number" min="1" max="6" /></label>
              <label>最高甲级<input v-model.number="draft.smugglerEnemy.armorLevelRange[1]" type="number" min="1" max="6" /></label>
              <label>巡逻移速 (px/s)<input v-model.number="draft.smugglerEnemy.patrolSpeed" type="number" /></label>
              <label>逃跑移速 (px/s)<input v-model.number="draft.smugglerEnemy.fleeSpeed" type="number" /></label>
              <label>安全脱战距离(px)<input v-model.number="draft.smugglerEnemy.fleeSafeDistancePx" type="number" /></label>
              <label>默认体型/高度倍率<input v-model.number="draft.smugglerEnemy.defaultScale" type="number" step="0.05" min="0.3" max="3" /></label>
            </div>
          </div>

          <div v-else-if="selectedEnemyKey === 'tier_mult'" class="cfg-card">
            <h3>敌人等级成长倍率 (Lv.1 ~ Lv.6)</h3>
            <div class="sub-table">
              <div class="sub-row head">
                <span>等级</span><span>血量倍率</span><span>护甲倍率</span><span>伤害倍率</span><span>移速倍率</span><span>攻击间隔倍率</span>
              </div>
              <div v-for="(m, lv) in draft.enemyTierMultipliers" :key="lv" class="sub-row">
                <span>Lv.{{ lv }}</span>
                <input v-model.number="m.hpMult" type="number" step="0.05" />
                <input v-model.number="m.armorDurabilityMult" type="number" step="0.05" />
                <input v-model.number="m.damageMult" type="number" step="0.05" />
                <input v-model.number="m.speedMult" type="number" step="0.02" />
                <input v-model.number="m.attackIntervalMult" type="number" step="0.02" />
              </div>
            </div>
          </div>
        </section>

        <!-- 3. 武器与词条 -->
        <section v-if="activeTab === 'weapon'" class="cfg-section">
          <div class="cfg-card">
            <h3>武器随机词条掉落与洗练配置</h3>
            <div class="form-grid">
              <label class="chk-lbl">
                <input v-model="draft.weaponAffix.shopWeaponsClean" type="checkbox" />
                商店只卖白板无词条武器
              </label>
              <label>洗练一次所需金币<input v-model.number="draft.weaponAffix.rerollCostRoubles" type="number" step="100" min="0" /></label>
              <label>掉落词条数(最少)<input v-model.number="draft.weaponAffix.lootAffixCountRange[0]" type="number" min="0" max="6" /></label>
              <label>掉落词条数(最多)<input v-model.number="draft.weaponAffix.lootAffixCountRange[1]" type="number" min="1" max="8" /></label>
              <label>专属机制词条概率<input v-model.number="draft.weaponAffix.lootMechanismChance" type="number" step="0.05" min="0" max="1" /></label>
              <label>红色负面词条概率<input v-model.number="draft.weaponAffix.lootNegativeChance" type="number" step="0.05" min="0" max="1" /></label>
            </div>
          </div>

          <div class="cfg-card">
            <h3>全枪械基础弹道参数</h3>
            <div class="sub-table">
              <div class="sub-row head">
                <span>枪械</span><span>基础伤害</span><span>射速间隔(ms)</span><span>弹匣容量</span><span>换弹(ms)</span><span>射程(m)</span><span>弹速(m/s)</span><span>腰射散布</span><span>瞄射散布</span><span>移速惩罚</span>
              </div>
              <div v-for="(b, key) in draft.weaponBallistics" :key="key" class="sub-row">
                <span>{{ WEAPON_LABELS[key] ?? key }}</span>
                <input v-model.number="b.damage" type="number" min="1" />
                <input v-model.number="b.fireIntervalMs" type="number" min="30" />
                <input v-model.number="b.magSize" type="number" min="0" />
                <input v-model.number="b.reloadTimeMs" type="number" min="0" />
                <input v-model.number="b.maxRangeM" type="number" min="1" />
                <input v-model.number="b.bulletSpeedMps" type="number" min="5" />
                <input v-model.number="b.hipSpread" type="number" step="0.02" min="0" />
                <input v-model.number="b.aimSpread" type="number" step="0.01" min="0" />
                <input v-model.number="b.moveSpeedPenalty" type="number" step="0.01" min="0" max="0.8" />
              </div>
            </div>
          </div>
        </section>

        <!-- 4. 武器升级与材料（带可搜索收藏品下拉） -->
        <section v-if="activeTab === 'upgrade'" class="cfg-section">
          <div class="weapon-pill-bar">
            <button
              v-for="wk in upgradeWeaponKeys"
              :key="wk"
              :class="{ active: selectedUpgradeWeapon === wk }"
              @click="selectedUpgradeWeapon = wk"
            >
              {{ WEAPON_LABELS[wk] ?? wk }}
            </button>
          </div>

          <div v-if="draft.weaponUpgrade[selectedUpgradeWeapon]" class="cfg-card">
            <h3>{{ WEAPON_LABELS[selectedUpgradeWeapon] ?? selectedUpgradeWeapon }} · 升级数值、金币与所需收藏品</h3>
            <div class="up-cfg-list">
              <div v-for="dim in UPGRADE_DIMENSIONS" :key="dim" class="up-cfg-block">
                <div class="up-cfg-title">
                  {{ UPGRADE_DIMENSION_TEMPLATES[dim].icon }} {{ UPGRADE_DIMENSION_TEMPLATES[dim].label }}
                </div>
                <div v-for="lvIdx in ([0, 1] as const)" :key="lvIdx" class="up-cfg-lv-row">
                  <span class="lv-badge">Lv.{{ lvIdx + 1 }}</span>
                  <label class="inline-num">
                    <span>金币</span>
                    <input v-model.number="draft.weaponUpgrade[selectedUpgradeWeapon].dimensions[dim].costs[lvIdx]" type="number" step="100" />
                  </label>
                  <label v-if="dim === 'damage'" class="inline-num">
                    <span>+伤害</span>
                    <input v-model.number="draft.weaponUpgrade[selectedUpgradeWeapon].dimensions[dim].levels[lvIdx].damageAdd" type="number" />
                  </label>
                  <label v-else-if="dim === 'magSize'" class="inline-num">
                    <span>+弹匣</span>
                    <input v-model.number="draft.weaponUpgrade[selectedUpgradeWeapon].dimensions[dim].levels[lvIdx].magAdd" type="number" />
                  </label>
                  <label v-else-if="dim === 'range'" class="inline-num">
                    <span>+射程</span>
                    <input v-model.number="draft.weaponUpgrade[selectedUpgradeWeapon].dimensions[dim].levels[lvIdx].rangeAdd" type="number" />
                  </label>
                  <label v-else-if="dim === 'fireRate'" class="inline-num">
                    <span>-间隔ms</span>
                    <input v-model.number="draft.weaponUpgrade[selectedUpgradeWeapon].dimensions[dim].levels[lvIdx].fireRateMsOff" type="number" />
                  </label>
                  <label v-else-if="dim === 'moveSpeed'" class="inline-num">
                    <span>-移速惩罚</span>
                    <input v-model.number="draft.weaponUpgrade[selectedUpgradeWeapon].dimensions[dim].levels[lvIdx].movePenaltyOff" type="number" step="0.01" />
                  </label>

                  <!-- 材料列表 + 可搜索下拉 -->
                  <div class="mats-editor">
                    <div
                      v-for="(mat, mIdx) in getDimMaterials(dim, lvIdx)"
                      :key="`${mat.defId}_${mIdx}`"
                      class="mat-tag"
                    >
                      <img v-if="getItemDef(mat.defId).icon" :src="getItemDef(mat.defId).icon" class="mat-mini-icon pixel-art" />
                      <span :style="{ color: draft.rarity[getItemDef(mat.defId).rarity]?.color }">
                        {{ getItemDef(mat.defId).shortName }}
                      </span>
                      <input v-model.number="mat.count" type="number" min="1" max="99" class="mat-cnt" />
                      <button class="mat-del" @click="removeMaterialFromTarget(getDimMaterials(dim, lvIdx), mIdx)">×</button>
                    </div>
                    <div class="picker-wrap" @click.stop>
                      <button class="picker-btn" @click="togglePicker(`${dim}-${lvIdx}`)">+ 选收藏品</button>
                      <div v-if="openPickerKey === `${dim}-${lvIdx}`" class="picker-dropdown">
                        <input
                          v-model="pickerSearch"
                          type="text"
                          class="picker-search"
                          placeholder="搜索收藏品名称 / 等级..."
                          autofocus
                        />
                        <div class="picker-list">
                          <button
                            v-for="ci in filteredCollectibles"
                            :key="ci.id"
                            class="picker-item"
                            @click="addMaterialToTarget(`${dim}-${lvIdx}`, ci.id)"
                          >
                            <img v-if="ci.icon" :src="ci.icon" class="mat-mini-icon pixel-art" />
                            <span :style="{ color: draft.rarity[ci.rarity]?.color }">{{ ci.name }}</span>
                            <span class="pi-val">{{ ci.baseValue.toLocaleString() }}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 特殊改装 -->
              <div class="up-cfg-block special-cfg">
                <div class="up-cfg-title">
                  {{ draft.weaponUpgrade[selectedUpgradeWeapon].special.icon }}
                  专属特殊改装：{{ draft.weaponUpgrade[selectedUpgradeWeapon].special.label }}
                </div>
                <div class="up-cfg-lv-row">
                  <span class="lv-badge sp">特殊</span>
                  <label class="inline-num">
                    <span>金币</span>
                    <input v-model.number="draft.weaponUpgrade[selectedUpgradeWeapon].special.cost" type="number" step="500" />
                  </label>
                  <div class="mats-editor">
                    <div
                      v-for="(mat, mIdx) in getSpecialMaterials()"
                      :key="`${mat.defId}_${mIdx}`"
                      class="mat-tag"
                    >
                      <img v-if="getItemDef(mat.defId).icon" :src="getItemDef(mat.defId).icon" class="mat-mini-icon pixel-art" />
                      <span :style="{ color: draft.rarity[getItemDef(mat.defId).rarity]?.color }">
                        {{ getItemDef(mat.defId).shortName }}
                      </span>
                      <input v-model.number="mat.count" type="number" min="1" max="99" class="mat-cnt" />
                      <button class="mat-del" @click="removeMaterialFromTarget(getSpecialMaterials(), mIdx)">×</button>
                    </div>
                    <div class="picker-wrap" @click.stop>
                      <button class="picker-btn" @click="togglePicker('special')">+ 选收藏品</button>
                      <div v-if="openPickerKey === 'special'" class="picker-dropdown">
                        <input
                          v-model="pickerSearch"
                          type="text"
                          class="picker-search"
                          placeholder="搜索收藏品名称 / 等级..."
                          autofocus
                        />
                        <div class="picker-list">
                          <button
                            v-for="ci in filteredCollectibles"
                            :key="ci.id"
                            class="picker-item"
                            @click="addMaterialToTarget('special', ci.id)"
                          >
                            <img v-if="ci.icon" :src="ci.icon" class="mat-mini-icon pixel-art" />
                            <span :style="{ color: draft.rarity[ci.rarity]?.color }">{{ ci.name }}</span>
                            <span class="pi-val">{{ ci.baseValue.toLocaleString() }}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 4.5 头盔与护甲设置 -->
        <section v-if="activeTab === 'gear'" class="cfg-section">
          <div class="cfg-card">
            <h3>1~6 级护甲通用初始最大耐久表（ARMOR_TIERS）</h3>
            <div class="sub-table">
              <div class="sub-row head" style="grid-template-columns: 90px 1fr 1fr">
                <span>等级</span><span>初始最大耐久</span><span>参考单价</span>
              </div>
              <div
                v-for="t in draft.armorTiers"
                :key="t.tier"
                class="sub-row"
                style="grid-template-columns: 90px 1fr 1fr"
              >
                <span :style="{ color: t.color, fontWeight: 700 }">Lv.{{ t.tier }} {{ t.name }}</span>
                <input v-model.number="t.initialMaxDurability" type="number" min="1" />
                <input v-model.number="t.price" type="number" min="0" step="50" />
              </div>
            </div>
          </div>

          <div class="cfg-card">
            <h3>头盔列表（1~6 级）</h3>
            <div class="sub-table">
              <div class="sub-row head" style="grid-template-columns: 120px 80px 64px 72px 92px 64px 54px 54px">
                <span>名称</span><span>简称</span><span>等级</span><span>护甲值</span><span>售价(金币)</span><span>重量</span><span>宽</span><span>高</span>
              </div>
              <div
                v-for="g in helmetItems"
                :key="g.id"
                class="sub-row"
                style="grid-template-columns: 120px 80px 64px 72px 92px 64px 54px 54px"
              >
                <input v-model="g.name" type="text" :style="{ color: draft.rarity[g.rarity]?.color }" />
                <input v-model="g.shortName" type="text" />
                <input v-model.number="g.armorLevel" type="number" min="1" max="6" />
                <input v-model.number="g.armorBonus" type="number" min="0" />
                <input v-model.number="g.baseValue" type="number" min="0" step="100" />
                <input v-model.number="g.weightKg" type="number" min="0.1" step="0.1" />
                <input v-model.number="g.gridW" type="number" min="1" max="4" />
                <input v-model.number="g.gridH" type="number" min="1" max="4" />
              </div>
            </div>
          </div>

          <div class="cfg-card">
            <h3>护甲 / 防弹衣列表（1~6 级）</h3>
            <div class="sub-table">
              <div class="sub-row head" style="grid-template-columns: 120px 80px 64px 72px 92px 64px 54px 54px">
                <span>名称</span><span>简称</span><span>等级</span><span>护甲值</span><span>售价(金币)</span><span>重量</span><span>宽</span><span>高</span>
              </div>
              <div
                v-for="g in armorItems"
                :key="g.id"
                class="sub-row"
                style="grid-template-columns: 120px 80px 64px 72px 92px 64px 54px 54px"
              >
                <input v-model="g.name" type="text" :style="{ color: draft.rarity[g.rarity]?.color }" />
                <input v-model="g.shortName" type="text" />
                <input v-model.number="g.armorLevel" type="number" min="1" max="6" />
                <input v-model.number="g.armorBonus" type="number" min="0" />
                <input v-model.number="g.baseValue" type="number" min="0" step="100" />
                <input v-model.number="g.weightKg" type="number" min="0.1" step="0.1" />
                <input v-model.number="g.gridW" type="number" min="1" max="4" />
                <input v-model.number="g.gridH" type="number" min="1" max="4" />
              </div>
            </div>
          </div>
        </section>

        <!-- 5. 战利品与爆率 -->
        <section v-if="activeTab === 'loot'" class="cfg-section">
          <div class="cfg-card">
            <h3>1~6 级品质搜刮转圈鉴定时间 (ms)</h3>
            <div class="form-grid">
              <label v-for="(r, rk) in draft.rarity" :key="rk">
                <span :style="{ color: r.color }">{{ r.label }}</span>
                <input v-model.number="r.revealMs" type="number" step="50" min="50" />
              </label>
            </div>
          </div>

          <div class="cfg-card">
            <h3>地图容器掉落数量与 1~6 级权重</h3>
            <div class="sub-table">
              <div class="sub-row head">
                <span>容器类型</span><span>最少</span><span>最多</span><span>1级白</span><span>2级绿</span><span>3级蓝</span><span>4级紫</span><span>5级金</span><span>6级红</span>
              </div>
              <div v-for="(c, ck) in draft.containerLoot" :key="ck" class="sub-row">
                <span>{{ CONTAINER_LABELS[ck] ?? ck }}</span>
                <input v-model.number="c.countRange[0]" type="number" min="0" />
                <input v-model.number="c.countRange[1]" type="number" min="1" />
                <input v-model.number="c.weights.common" type="number" min="0" />
                <input v-model.number="c.weights.uncommon" type="number" min="0" />
                <input v-model.number="c.weights.rare" type="number" min="0" />
                <input v-model.number="c.weights.epic" type="number" min="0" />
                <input v-model.number="c.weights.legendary" type="number" min="0" />
                <input v-model.number="c.weights.mythic" type="number" min="0" />
              </div>
            </div>
          </div>
        </section>

        <!-- 6. 收藏品增删改查 -->
        <section v-if="activeTab === 'collectible'" class="cfg-section">
          <div class="col-toolbar">
            <input
              v-model="colSearch"
              type="text"
              class="col-search"
              placeholder="搜索收藏品名称 / 简称 / ID..."
            />
            <select v-model="colRarityFilter" class="col-filter">
              <option value="all">全部品质</option>
              <option v-for="(r, rk) in draft.rarity" :key="rk" :value="rk">{{ r.label }}</option>
            </select>
            <button class="col-add-btn" @click="showAddCollectible = !showAddCollectible">
              {{ showAddCollectible ? '收起表单' : '+ 新增收藏品' }}
            </button>
          </div>

          <div v-if="showAddCollectible" class="cfg-card add-col-card">
            <h3>新增收藏品（保存后自动进入容器爆率池与武器升级材料可选列表）</h3>
            <div class="form-grid">
              <label>物品名称 *<input v-model="newCol.name" type="text" placeholder="如：黄金机密硬盘" /></label>
              <label>格子简称<input v-model="newCol.shortName" type="text" placeholder="留空自动截取" /></label>
              <label>自定义ID (可选)<input v-model="newCol.id" type="text" placeholder="如：loot_gold_hdd" /></label>
              <label>
                品质等级
                <select v-model="newCol.rarity" class="col-select">
                  <option v-for="(r, rk) in draft.rarity" :key="rk" :value="rk">{{ r.label }}</option>
                </select>
              </label>
              <label>售价/估值 (金币)<input v-model.number="newCol.baseValue" type="number" step="500" min="1" /></label>
              <label>重量 (kg)<input v-model.number="newCol.weightKg" type="number" step="0.1" min="0.05" /></label>
              <label>占格宽 (1~4)<input v-model.number="newCol.gridW" type="number" min="1" max="4" /></label>
              <label>占格高 (1~4)<input v-model.number="newCol.gridH" type="number" min="1" max="4" /></label>
              <label>堆叠上限<input v-model.number="newCol.maxStack" type="number" min="1" max="99" /></label>
              <label>描述说明<input v-model="newCol.description" type="text" /></label>
            </div>
            <div class="add-col-actions">
              <button class="btn-save" @click="createNewCollectible">确认添加到列表</button>
            </div>
          </div>

          <div class="cfg-card">
            <h3>收藏品列表（共 {{ filteredManageCollectibles.length }} 件）</h3>
            <div class="col-list">
              <div v-for="ci in filteredManageCollectibles" :key="ci.id" class="col-row">
                <div class="col-id-col">
                  <img v-if="ci.icon" :src="ci.icon" class="mat-mini-icon pixel-art" />
                  <span class="col-id-txt" :style="{ color: draft.rarity[ci.rarity]?.color }">{{ ci.id }}</span>
                </div>
                <input v-model="ci.name" type="text" class="col-inp" title="完整名称" />
                <input v-model="ci.shortName" type="text" class="col-inp short" title="格子简称" />
                <select v-model="ci.rarity" class="col-select" :style="{ color: draft.rarity[ci.rarity]?.color }">
                  <option v-for="(r, rk) in draft.rarity" :key="rk" :value="rk">{{ r.label }}</option>
                </select>
                <label class="col-num">
                  <span></span>
                  <input v-model.number="ci.baseValue" type="number" step="100" min="1" />
                </label>
                <label class="col-num sm">
                  <span>kg</span>
                  <input v-model.number="ci.weightKg" type="number" step="0.1" min="0.05" />
                </label>
                <label class="col-num xs">
                  <span>宽</span>
                  <input v-model.number="ci.gridW" type="number" min="1" max="4" />
                </label>
                <label class="col-num xs">
                  <span>高</span>
                  <input v-model.number="ci.gridH" type="number" min="1" max="4" />
                </label>
                <button class="col-del-btn" title="删除该收藏品" @click="deleteCollectible(ci.id)">删除</button>
              </div>
            </div>
          </div>
        </section>

        <!-- 7. 安全箱扩容配置 -->
        <section v-if="activeTab === 'picker'" class="cfg-section">
          <CollectiblePickerTab @updated="draft = snapshotLiveConfig()" />
        </section>

        <section v-if="activeTab === 'safebox'" class="cfg-section">
          <div class="cfg-card">
            <h3>安全箱 4 档扩容配置（初始 1×2 → 2×2 → 2×3 → 3×3）</h3>
            <div class="up-cfg-list">
              <div v-for="lv in safeBoxLevels" :key="lv" class="up-cfg-block" :class="{ 'special-cfg': lv === 4 }">
                <div class="up-cfg-lv-row">
                  <span class="lv-badge" :class="{ sp: lv === 4 }">Lv.{{ lv }}</span>
                  <label class="inline-num">
                    <span>名称</span>
                    <input v-model="draft.safeBoxUpgrade[lv].name" type="text" style="width: 110px" />
                  </label>
                  <label class="inline-num">
                    <span>宽(列)</span>
                    <input v-model.number="draft.safeBoxUpgrade[lv].cols" type="number" min="1" max="5" style="width: 52px" />
                  </label>
                  <label class="inline-num">
                    <span>高(行)</span>
                    <input v-model.number="draft.safeBoxUpgrade[lv].rows" type="number" min="1" max="5" style="width: 52px" />
                  </label>
                  <label class="inline-num">
                    <span>金币</span>
                    <input v-model.number="draft.safeBoxUpgrade[lv].costRoubles" type="number" step="1000" min="0" style="width: 90px" />
                  </label>
                </div>
                <div class="up-cfg-lv-row">
                  <span style="font-size: 11px; color: #8b98a6; min-width: 52px">缴纳材料</span>
                  <div class="mats-editor">
                    <div
                      v-for="(mat, mIdx) in getSafeBoxMaterials(lv)"
                      :key="`${mat.defId}_${mIdx}`"
                      class="mat-tag"
                      :style="{ borderColor: draft.rarity[getItemDef(mat.defId).rarity]?.color }"
                    >
                      <img v-if="getItemDef(mat.defId).icon" :src="getItemDef(mat.defId).icon" class="mat-mini-icon pixel-art" />
                      <span :style="{ color: draft.rarity[getItemDef(mat.defId).rarity]?.color }">
                        {{ getItemDef(mat.defId).shortName }}
                      </span>
                      <input v-model.number="mat.count" type="number" min="1" max="99" class="mat-cnt" />
                      <button class="mat-del" @click="removeMaterialFromTarget(getSafeBoxMaterials(lv), mIdx)">×</button>
                    </div>
                    <div class="picker-wrap" @click.stop>
                      <button class="picker-btn" @click="togglePicker(`sb-${lv}`)">+ 选收藏品</button>
                      <div v-if="openPickerKey === `sb-${lv}`" class="picker-dropdown">
                        <input
                          v-model="pickerSearch"
                          type="text"
                          class="picker-search"
                          placeholder="搜索收藏品名称 / 等级..."
                          autofocus
                        />
                        <div class="picker-list">
                          <button
                            v-for="ci in filteredCollectibles"
                            :key="ci.id"
                            class="picker-item"
                            @click="addMaterialToTarget(`sb-${lv}`, ci.id)"
                          >
                            <img v-if="ci.icon" :src="ci.icon" class="mat-mini-icon pixel-art" />
                            <span :style="{ color: draft.rarity[ci.rarity]?.color }">{{ ci.name }}</span>
                            <span class="pi-val">{{ ci.baseValue.toLocaleString() }}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <footer class="cfg-footer">
        <span class="cfg-status">{{ statusMsg || '提示：点击「保存并应用」后，数值会立即写入本地配置并在后续战斗/改装中生效。' }}</span>
        <div class="cfg-actions">
          <button class="btn-reset" @click="handleReset">↺ 恢复默认</button>
          <button class="btn-cancel" @click="emit('close')">关闭</button>
          <button class="btn-save" @click="handleSave">保存并应用</button>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.cfg-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(6, 9, 13, 0.85);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(6px, 1.5vh, 14px);
}
.cfg-modal {
  width: min(1100px, 96vw);
  height: min(780px, calc(100dvh - 16px));
  max-height: calc(100dvh - 16px);
  background: #12171e;
  border: 1px solid #2d3846;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  color: #e6edf5;
  overflow: hidden;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
}
.cfg-header {
  padding: 12px 18px;
  border-bottom: 1px solid #232d38;
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #151c24;
}
.cfg-header h2 {
  margin: 0;
  font-size: 16px;
  color: #f3c64f;
}
.cfg-header p {
  margin: 2px 0 0;
  font-size: 11px;
  color: #8b98a6;
}
.cfg-close {
  padding: 6px 12px;
  background: #232c36;
  border: 1px solid #354352;
  color: #d6e0ea;
  border-radius: 5px;
  cursor: pointer;
}
.cfg-tabs {
  display: flex;
  gap: 6px;
  padding: 10px 18px;
  background: #0f141a;
  border-bottom: 1px solid #222b35;
  flex-wrap: wrap;
}
.cfg-tabs button {
  padding: 6px 13px;
  border-radius: 5px;
  border: 1px solid #283340;
  background: #171f28;
  color: #a9b6c4;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.cfg-tabs button.active {
  background: #24364a;
  border-color: #4f88c6;
  color: #ffffff;
}
.cfg-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.cfg-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.cfg-card {
  background: #161d25;
  border: 1px solid #26313e;
  border-radius: 8px;
  padding: 12px 14px;
}
.cfg-card h3 {
  margin: 0 0 10px;
  font-size: 13px;
  color: #9ec5f0;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
  gap: 10px;
}
.form-grid label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  color: #b4c0cc;
}
.form-grid input[type='number'] {
  background: #0d1217;
  border: 1px solid #2c3846;
  border-radius: 4px;
  padding: 5px 8px;
  color: #f3f7fb;
  font-size: 12px;
}
.chk-lbl {
  flex-direction: row !important;
  align-items: center;
  gap: 8px !important;
  padding-top: 14px;
}
.sub-table {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-x: auto;
}
.sub-row {
  display: grid;
  grid-template-columns: 95px repeat(9, minmax(64px, 1fr));
  gap: 6px;
  align-items: center;
  font-size: 11px;
}
.sub-row.head {
  color: #8b98a6;
  font-weight: 700;
  padding-bottom: 4px;
  border-bottom: 1px solid #26303c;
}
.sub-row input {
  width: 100%;
  box-sizing: border-box;
  background: #0d1217;
  border: 1px solid #2b3744;
  border-radius: 4px;
  padding: 4px 6px;
  color: #f3f7fb;
  font-size: 11px;
}
.weapon-pill-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.weapon-pill-bar button {
  padding: 5px 11px;
  border-radius: 5px;
  border: 1px solid #2c3846;
  background: #171e26;
  color: #b8c4d0;
  font-size: 12px;
  cursor: pointer;
}
.weapon-pill-bar button.active {
  background: #1e3f30;
  border-color: #3bb97d;
  color: #62f5a9;
  font-weight: 700;
}
.up-cfg-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.up-cfg-block {
  background: #11161d;
  border: 1px solid #232d38;
  border-radius: 6px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.up-cfg-block.special-cfg {
  border-color: rgba(243, 198, 79, 0.35);
}
.up-cfg-title {
  font-size: 12px;
  font-weight: 700;
  color: #e6edf5;
}
.up-cfg-lv-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.lv-badge {
  font-size: 11px;
  font-weight: 800;
  padding: 2px 6px;
  border-radius: 4px;
  background: #1e2833;
  color: #9dc7f5;
}
.lv-badge.sp {
  background: rgba(243, 198, 79, 0.18);
  color: #f3c64f;
}
.inline-num {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: #9aa7b4;
}
.inline-num input {
  width: 72px;
  background: #0c1015;
  border: 1px solid #2b3744;
  border-radius: 4px;
  padding: 3px 6px;
  color: #f3f7fb;
  font-size: 11px;
}
.mats-editor {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  flex: 1;
}
.mat-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #19222c;
  border: 1px solid #2f3d4c;
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 11px;
}
.mat-mini-icon {
  width: 15px;
  height: 15px;
  object-fit: contain;
}
.mat-cnt {
  width: 38px;
  background: #0d1217;
  border: 1px solid #2f3d4c;
  border-radius: 3px;
  color: #f3c64f;
  font-size: 11px;
  padding: 1px 4px;
}
.mat-del {
  border: none;
  background: transparent;
  color: #ff7a7a;
  cursor: pointer;
  font-size: 12px;
  padding: 0 2px;
}
.picker-wrap {
  position: relative;
}
.picker-btn {
  padding: 3px 8px;
  font-size: 11px;
  border-radius: 4px;
  border: 1px dashed #4a637d;
  background: #141c24;
  color: #8cc2ff;
  cursor: pointer;
}
.picker-dropdown {
  position: absolute;
  left: 0;
  top: 28px;
  z-index: 30;
  width: 240px;
  background: #10151b;
  border: 1px solid #3c4f63;
  border-radius: 6px;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.75);
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.picker-search {
  width: 100%;
  box-sizing: border-box;
  background: #0a0e12;
  border: 1px solid #2e3d4c;
  border-radius: 4px;
  padding: 5px 8px;
  color: #f0f6fc;
  font-size: 11px;
}
.picker-list {
  max-height: 200px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.picker-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px;
  background: #161d25;
  border: 1px solid transparent;
  border-radius: 4px;
  cursor: pointer;
  font-size: 11px;
  text-align: left;
}
.picker-item:hover {
  background: #1f2a36;
  border-color: #3d5266;
}
.pi-val {
  margin-left: auto;
  font-size: 10px;
  color: #f3c64f;
  font-family: monospace;
}
.cfg-footer {
  padding: 10px 18px;
  border-top: 1px solid #232d38;
  background: #151c24;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.cfg-status {
  font-size: 11px;
  color: #7ee3ad;
}
.cfg-actions {
  display: flex;
  gap: 8px;
}
.btn-reset,
.btn-cancel,
.btn-save {
  padding: 7px 14px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.btn-reset {
  background: #232830;
  border: 1px solid #3c434f;
  color: #c8d1dc;
}
.btn-cancel {
  background: #1a2129;
  border: 1px solid #2f3b48;
  color: #a9b6c4;
}
.btn-save {
  background: #218c54;
  border: 1px solid #32b872;
  color: #ffffff;
}
.btn-save:hover {
  background: #27a362;
}
.col-toolbar {
  display: flex;
  gap: 8px;
  align-items: center;
}
.col-search {
  flex: 1;
  background: #0d1217;
  border: 1px solid #2c3846;
  border-radius: 5px;
  padding: 6px 10px;
  color: #f0f6fc;
  font-size: 12px;
}
.col-filter,
.col-select {
  background: #0d1217;
  border: 1px solid #2c3846;
  border-radius: 4px;
  padding: 5px 8px;
  color: #e6edf5;
  font-size: 11px;
}
.col-add-btn {
  padding: 6px 12px;
  border-radius: 5px;
  border: 1px solid #3bb97d;
  background: #1a3d2b;
  color: #6df5b2;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.add-col-card {
  border-color: rgba(94, 242, 157, 0.35);
}
.add-col-actions {
  margin-top: 10px;
  display: flex;
  justify-content: flex-end;
}
.col-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.col-row {
  display: grid;
  grid-template-columns: 140px 1fr 90px 115px 105px 72px 58px 58px 54px;
  gap: 6px;
  align-items: center;
  padding: 5px 6px;
  background: #11161d;
  border: 1px solid #232d38;
  border-radius: 5px;
}
.col-id-col {
  display: flex;
  align-items: center;
  gap: 5px;
  overflow: hidden;
}
.col-id-txt {
  font-size: 10px;
  font-family: monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.col-inp {
  width: 100%;
  box-sizing: border-box;
  background: #0c1015;
  border: 1px solid #2b3744;
  border-radius: 4px;
  padding: 4px 6px;
  color: #f3f7fb;
  font-size: 11px;
}
.col-num {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 10px;
  color: #9aa7b4;
}
.col-num input {
  width: 100%;
  box-sizing: border-box;
  background: #0c1015;
  border: 1px solid #2b3744;
  border-radius: 4px;
  padding: 4px 5px;
  color: #f3c64f;
  font-size: 11px;
}
.col-del-btn {
  padding: 4px 6px;
  border-radius: 4px;
  border: 1px solid rgba(255, 77, 79, 0.45);
  background: rgba(255, 77, 79, 0.12);
  color: #ff8e8e;
  font-size: 11px;
  cursor: pointer;
}
/* ── 敌人独立折叠百叶窗样式 ── */
.enemy-acc-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.enemy-acc-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 6px 2px;
}
.acc-tip {
  font-size: 11px;
  color: #8c9bae;
}
.acc-btns {
  display: flex;
  gap: 6px;
}
.acc-btn {
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 700;
  color: #dbe7f3;
  background: rgba(22, 30, 40, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.25);
  border-radius: 4px;
  cursor: pointer;
}
.acc-btn:hover {
  border-color: #f3c64f;
  color: #f3c64f;
}
details.enemy-acc {
  padding: 0;
  overflow: hidden;
}
details.enemy-acc > summary.enemy-acc-head {
  list-style: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  font-size: 13px;
  font-weight: 800;
  color: #93c5fd;
  cursor: pointer;
  user-select: none;
  background: rgba(15, 22, 30, 0.85);
}
details.enemy-acc > summary.enemy-acc-head::-webkit-details-marker {
  display: none;
}
details.enemy-acc > summary.enemy-acc-head::before {
  content: '▸';
  font-size: 12px;
  color: #f3c64f;
  transition: transform 0.14s ease;
}
details.enemy-acc[open] > summary.enemy-acc-head::before {
  transform: rotate(90deg);
}
details.enemy-acc[open] > summary.enemy-acc-head {
  border-bottom: 1px solid rgba(175, 192, 212, 0.15);
  color: #f3c64f;
}
details.enemy-acc > .enemy-acc-body {
  padding: 12px 14px;
}
</style>
