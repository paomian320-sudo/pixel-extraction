import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import {
  ECONOMY_AND_STORAGE_CONFIG,
  WEAPON_AFFIX_CONFIG,
  WEAPON_BALLISTICS,
} from '@/config/gameConfig';
import { createArmorState, type ArmorState, type GearTier } from '@/data/armor';
import { getItemDef } from '@/data/items';
import { isUnrepairableThrowable } from '@/data/meleeWeapons';
import { getOperatorDef } from '@/data/operators';
import { createDefaultCatastropheMap } from '@/data/catastrophe';
import { loadSavedWardrobe, saveWardrobe, type WardrobeSelection } from '@/data/wardrobe';
import type { MapDocument } from '@/data/mapCatalog';
import { importMapJson, loadSavedMaps } from '@/game/map/tiledAdapter';
import {
  createDefaultOperatorSkillLevels,
  GENZI_OPERATOR_CONFIG,
  MAX_OPERATOR_SKILL_LEVEL,
  type OperatorSkillLevels,
  type OperatorSkillSlot,
} from '@/config/operatorConfig';
import {
  getNextSafeBoxTierDef,
  getSafeBoxTierDef,
  normalizeSafeBoxLevel,
  type SafeBoxLevel,
} from '@/data/safeBoxUpgrade';
import type {
  EquipSlot,
  EquipmentLoadout,
  HudSnapshot,
  InventoryItem,
  LootContainerData,
  RaidSummary,
  UpgradeDimension,
  WeaponAffixInstance,
  WeaponUpgradeState,
} from '@/data/types';
import { normalizeWeaponAffixes, rollWeaponAffixes } from '@/data/weaponAffixes';
import { normalizeArmorAffixes, rollArmorAffixes } from '@/data/armorAffixes';
import { aggregateArmorAffixes } from '@/systems/ArmorAffixSystem';
import { repairArmorState } from '@/systems/ArmorRepairSystem';
import { aggregateWeaponAffixes } from '@/systems/WeaponAffixSystem';
import {
  applyUpgradesToBallistics,
  normalizeWeaponUpgrade,
  performWeaponUpgrade,
} from '@/systems/WeaponUpgradeSystem';
import { eventBus, type CatastropheHudState } from './eventBus';

const SAVE_KEY = 'zero_sector_save_v6';
export const STASH_COLS = ECONOMY_AND_STORAGE_CONFIG.stashCols;
export const STASH_ROWS = ECONOMY_AND_STORAGE_CONFIG.stashRows;
export const POCKET_COLS = ECONOMY_AND_STORAGE_CONFIG.pocketCols;
export const POCKET_ROWS = ECONOMY_AND_STORAGE_CONFIG.pocketRows;
export const SAFE_COLS = ECONOMY_AND_STORAGE_CONFIG.safeCols;
export const SAFE_ROWS = ECONOMY_AND_STORAGE_CONFIG.safeRows;

export type GridContainerKind = 'stash' | 'pocket' | 'safe' | 'bag' | 'container';
export type RaidMode = 'wasteland_hunt' | 'catastrophe';

export function resolveCatastropheRaidMap(mapId?: string, playtestMap?: MapDocument): MapDocument {
  const saved = playtestMap ?? (mapId ? loadSavedMaps().find((map) => map?.id === mapId) : createDefaultCatastropheMap());
  if (!saved) throw new Error('所选关卡已删除，请重新选择灾变关卡。');
  const candidate = JSON.parse(JSON.stringify(saved)) as MapDocument;
  if (!candidate.catastrophe || candidate.mode !== 'map') throw new Error('所选地图缺少灾变配置，请在编辑器中检查关卡。');
  if (![candidate.cols, candidate.rows, candidate.tileSize].every((value) => Number.isInteger(value) && value > 0)) {
    throw new Error('关卡地图尺寸无效，请在编辑器中修复。');
  }
  for (const key of ['ground', 'walls', 'doors', 'props', 'containers', 'spawns', 'extracts'] as const) {
    if (!Array.isArray(candidate[key])) throw new Error('关卡地图数据不完整，请在编辑器中重新保存。');
  }
  if (candidate.ground.length !== candidate.cols * candidate.rows) throw new Error('关卡地表数据与地图尺寸不一致。');
  if (!candidate.spawns.some((spawn) => spawn?.kind === 'player_spawn')) throw new Error('关卡缺少玩家出生点，请在编辑器中添加。');
  return importMapJson(candidate);
}

import {
  applyMeleeDurabilityWear,
  createMeleeDurability,
  previewMeleeRepair,
} from '@/data/meleeDurability';
import { publications, recordGoal, type Journal } from '@/data/missions';

export interface SavedProfile {
  roubles: number;
  loadout: EquipmentLoadout;
  stash: InventoryItem[];
  pocketItems: InventoryItem[];
  safeItems: InventoryItem[];
  safeBoxLevel?: SafeBoxLevel;
  backpackItems: InventoryItem[];
  unlockedOperators?: string[];
  selectedOperatorId?: string;
  wardrobe?: WardrobeSelection;
  operatorUpgrades?: Record<string, OperatorSkillLevels>;
  activeRaid?: boolean;
  missionJournal?: Journal;
  showcase: string[];
}

function makeUid(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getEffSize(defId: string, rotated = false): { w: number; h: number } {
  const def = getItemDef(defId);
  return rotated ? { w: def.gridH, h: def.gridW } : { w: def.gridW, h: def.gridH };
}

function canPlaceInGrid(
  items: InventoryItem[],
  cols: number,
  rows: number,
  defId: string,
  gx: number,
  gy: number,
  rotated = false,
  ignoreUid?: string
): boolean {
  const { w, h } = getEffSize(defId, rotated);
  if (gx < 0 || gy < 0 || gx + w > cols || gy + h > rows) {
    return false;
  }
  for (const other of items) {
    if (other.uid === ignoreUid) continue;
    if (other.gridX === undefined || other.gridY === undefined) continue;
    const oSize = getEffSize(other.defId, Boolean(other.rotated));
    const overlapX = gx < other.gridX + oSize.w && gx + w > other.gridX;
    const overlapY = gy < other.gridY + oSize.h && gy + h > other.gridY;
    if (overlapX && overlapY) return false;
  }
  return true;
}

function findFreeCellInGrid(
  items: InventoryItem[],
  cols: number,
  rows: number,
  defId: string,
  rotated = false
): { x: number; y: number } | null {
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (canPlaceInGrid(items, cols, rows, defId, x, y, rotated)) {
        return { x, y };
      }
    }
  }
  return null;
}

function assignGridLayout(rawItems: InventoryItem[], cols: number, rows: number): InventoryItem[] {
  const placed: InventoryItem[] = [];
  for (const item of rawItems) {
    if (
      item.gridX !== undefined &&
      item.gridY !== undefined &&
      canPlaceInGrid(placed, cols, rows, item.defId, item.gridX, item.gridY, Boolean(item.rotated))
    ) {
      placed.push(item);
    } else {
      const cell = findFreeCellInGrid(placed, cols, rows, item.defId, Boolean(item.rotated));
      if (cell) {
        placed.push({ ...item, gridX: cell.x, gridY: cell.y });
      }
    }
  }
  return placed;
}

function createDefaultProfile(): SavedProfile {
  return {
    roubles: ECONOMY_AND_STORAGE_CONFIG.initialRoubles,
    loadout: { ...ECONOMY_AND_STORAGE_CONFIG.initialLoadout },
    stash: assignGridLayout(
      [
        { uid: makeUid(), defId: 'weapon_ar', quantity: 1 },
        { uid: makeUid(), defId: 'weapon_shotgun', quantity: 1 },
        { uid: makeUid(), defId: 'helmet_tactical', quantity: 1 },
        { uid: makeUid(), defId: 'armor_kevlar', quantity: 1 },
        { uid: makeUid(), defId: 'bag_red', quantity: 1 },
        { uid: makeUid(), defId: 'ammo_rifle_lv3', quantity: 30 },
      ],
      ECONOMY_AND_STORAGE_CONFIG.stashCols,
      ECONOMY_AND_STORAGE_CONFIG.stashRows
    ),
    pocketItems: assignGridLayout(
      [
        { uid: makeUid(), defId: 'med_ifak', quantity: 1 },
        { uid: makeUid(), defId: 'med_bandage', quantity: 2 },
        { uid: makeUid(), defId: 'ammo_pistol_lv2', quantity: 30 },
      ],
      ECONOMY_AND_STORAGE_CONFIG.pocketCols,
      ECONOMY_AND_STORAGE_CONFIG.pocketRows
    ),
    safeItems: [],
    safeBoxLevel: normalizeSafeBoxLevel(ECONOMY_AND_STORAGE_CONFIG.initialSafeBoxLevel, 1),
    backpackItems: [],
    showcase: [],
    unlockedOperators: ['default'],
    selectedOperatorId: 'default',
    operatorUpgrades: {},
  };
}

function normalizeLoadedProfile(parsed: SavedProfile): SavedProfile {
  // 旧存档兼容：若未记录 safeBoxLevel，默认继承 Lv.2 (2×2) 防止原安全箱物品溢出丢失
  const sbLevel = normalizeSafeBoxLevel(parsed.safeBoxLevel, 2);
  const sbTier = getSafeBoxTierDef(sbLevel);
  parsed.safeBoxLevel = sbLevel;
  parsed.stash = assignGridLayout(
    parsed.stash ?? [],
    ECONOMY_AND_STORAGE_CONFIG.stashCols,
    ECONOMY_AND_STORAGE_CONFIG.stashRows
  );
  parsed.pocketItems = assignGridLayout(
    parsed.pocketItems ?? [],
    ECONOMY_AND_STORAGE_CONFIG.pocketCols,
    ECONOMY_AND_STORAGE_CONFIG.pocketRows
  );
  parsed.safeItems = assignGridLayout(parsed.safeItems ?? [], sbTier.cols, sbTier.rows);
  const bagDef = parsed.loadout?.backpack ? getItemDef(parsed.loadout.backpack) : null;
  const bCols = bagDef?.bagCols ?? 0;
  const bRows = bagDef?.bagRows ?? 0;
  parsed.backpackItems =
    bCols > 0 ? assignGridLayout(parsed.backpackItems ?? [], bCols, bRows) : [];
  parsed.showcase = parsed.showcase ?? [];
  return parsed;
}

function loadProfile(): SavedProfile {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      return normalizeLoadedProfile(JSON.parse(raw) as SavedProfile);
    }
  } catch {
    // ignore corrupted save
  }
  return createDefaultProfile();
}

export const useGameStore = defineStore('game', () => {
  const initial = loadProfile();

  const roubles = ref(initial.roubles);
  const loadout = ref<EquipmentLoadout>(initial.loadout);
  const stashCols = ref(ECONOMY_AND_STORAGE_CONFIG.stashCols);
  const stashRows = ref(ECONOMY_AND_STORAGE_CONFIG.stashRows);
  const pocketCols = ref(ECONOMY_AND_STORAGE_CONFIG.pocketCols);
  const pocketRows = ref(ECONOMY_AND_STORAGE_CONFIG.pocketRows);

  function syncStorageDimensions(): void {
    stashCols.value = Math.max(6, ECONOMY_AND_STORAGE_CONFIG.stashCols);
    stashRows.value = Math.max(6, ECONOMY_AND_STORAGE_CONFIG.stashRows);
    pocketCols.value = Math.max(1, ECONOMY_AND_STORAGE_CONFIG.pocketCols);
    pocketRows.value = Math.max(1, ECONOMY_AND_STORAGE_CONFIG.pocketRows);
  }

  const stash = ref<InventoryItem[]>(initial.stash);
  const pockets = ref<InventoryItem[]>(initial.pocketItems);
  const safeBox = ref<InventoryItem[]>(initial.safeItems);
  const safeBoxLevel = ref<SafeBoxLevel>(normalizeSafeBoxLevel(initial.safeBoxLevel, 1));
  const safeCols = computed(() => getSafeBoxTierDef(safeBoxLevel.value).cols);
  const safeRows = computed(() => getSafeBoxTierDef(safeBoxLevel.value).rows);
  const raidBackpack = ref<InventoryItem[]>(initial.backpackItems);
  const missionJournal = ref<Journal>(initial.missionJournal ?? {});
  function acceptMission(id: string) {
    const mission = publications.value.find(m => m.id === id);
    if (inRaid.value || !mission || missionJournal.value[id]) return;
    missionJournal.value[id] = { mission: JSON.parse(JSON.stringify(mission)), step: 0, count: 0, claimed: false };
    saveProfile();
  }
  function deliverMission(id: string) {
    const entry = missionJournal.value[id];
    const goal = entry?.mission.goals[entry.step];
    if (inRaid.value || !goal || goal.kind !== 'give') return;
    const stacks = stash.value.filter(i => i.defId === goal.target);
    if (stacks.reduce((n, i) => n + i.quantity, 0) < goal.amount) return;
    let remaining = goal.amount;
    for (const item of stacks) {
      const used = Math.min(item.quantity, remaining);
      item.quantity -= used;
      remaining -= used;
      if (!remaining) break;
    }
    stash.value = stash.value.filter(i => i.quantity > 0);
    entry.step++;
    entry.count = 0;
    saveProfile();
  }
  function claimMission(id: string) {
    const entry = missionJournal.value[id];
    if (inRaid.value || !entry || entry.claimed || entry.step !== entry.mission.goals.length) return;
    entry.claimed = true;
    roubles.value += entry.mission.reward;
    saveProfile();
  }
  function noteMissionGoal(kind: 'kill' | 'inspect', target: string, map?: string, object?: string) {
    if (recordGoal(missionJournal.value, kind, target, map, object)) saveProfile();
  }
  const showcase = ref<string[]>(initial.showcase);
  const unlockedOperators = ref<string[]>(
    Array.isArray(initial.unlockedOperators) && initial.unlockedOperators.length > 0
      ? Array.from(new Set(['default', ...initial.unlockedOperators]))
      : ['default']
  );
  const selectedOperatorId = ref<string>(
    initial.selectedOperatorId && unlockedOperators.value.includes(initial.selectedOperatorId)
      ? initial.selectedOperatorId
      : 'default'
  );
  const wardrobe = ref<WardrobeSelection>(initial.wardrobe ?? loadSavedWardrobe());
  const activeOperatorDef = computed(() => getOperatorDef(selectedOperatorId.value));
  const operatorUpgrades = ref<Record<string, OperatorSkillLevels>>(
    initial.operatorUpgrades && typeof initial.operatorUpgrades === 'object'
      ? { ...initial.operatorUpgrades }
      : {}
  );

  const inRaid = ref(false);
  const raidMode = ref<RaidMode>('wasteland_hunt');
  const selectedRaidMapId = ref<string | null>(null);
  const isPlaytest = ref(false);
  const catastropheHud = ref<CatastropheHudState | null>(null);
  const catastropheAmmo = ref<Record<string, number>>({});
  let playtestProfile: SavedProfile | null = null;
  let playtestSelectedAmmoId = '';
  const activeRaid = ref(false);
  const miaNotice = ref<string | null>(null);
  const inventoryOpen = ref(false);
  const activeContainer = ref<LootContainerData | null>(null);
  const raidSummary = ref<RaidSummary | null>(null);
  const raidLogs = ref<{ id: number; text: string; tone: string }[]>([]);

  const bagCols = computed(() => {
    if (!loadout.value.backpack) return 0;
    return getItemDef(loadout.value.backpack).bagCols ?? 4;
  });

  const bagRows = computed(() => {
    if (!loadout.value.backpack) return 0;
    return getItemDef(loadout.value.backpack).bagRows ?? 3;
  });

  const carriedItems = computed(() => [...pockets.value, ...raidBackpack.value, ...safeBox.value]);

  const totalArmorBonus = computed(() => {
    const h = loadout.value.head
      ? loadout.value.headArmor?.currentDurability ?? getItemDef(loadout.value.head).armorBonus ?? 0
      : 0;
    const b = loadout.value.body
      ? loadout.value.bodyArmor?.currentDurability ?? getItemDef(loadout.value.body).armorBonus ?? 0
      : 0;
    return h + b;
  });

  const totalMaxArmorBonus = computed(() => {
    const h = loadout.value.head
      ? loadout.value.headArmor?.maxDurability ?? getItemDef(loadout.value.head).armorBonus ?? 0
      : 0;
    const b = loadout.value.body
      ? loadout.value.bodyArmor?.maxDurability ?? getItemDef(loadout.value.body).armorBonus ?? 0
      : 0;
    return h + b;
  });

  const maxArmorLevel = computed(() => {
    const headLv = loadout.value.head ? getItemDef(loadout.value.head).armorLevel ?? 0 : 0;
    const bodyLv = loadout.value.body ? getItemDef(loadout.value.body).armorLevel ?? 0 : 0;
    return Math.max(headLv, bodyLv);
  });

  const selectedAmmoId = ref<string>('ammo_pistol_lv2');

  const activeWeaponCaliber = computed(() =>
    loadout.value.weapon ? getItemDef(loadout.value.weapon).ammoCaliber ?? null : null
  );

  const activeAmmoDef = computed(() => {
    const cal = activeWeaponCaliber.value;
    if ((catastropheAmmo.value[selectedAmmoId.value] ?? 0) > 0) {
      const temporaryAmmo = getItemDef(selectedAmmoId.value);
      if (!cal || temporaryAmmo.ammoCaliber === cal) return temporaryAmmo;
    }
    const carriedAmmo = carriedItems.value.filter((i) => {
      const def = getItemDef(i.defId);
      return def.category === 'ammo' && (!cal || def.ammoCaliber === cal);
    });
    const chosen = carriedAmmo.find((i) => i.defId === selectedAmmoId.value);
    if (chosen) return getItemDef(chosen.defId);
    if (carriedAmmo.length > 0) {
      carriedAmmo.sort(
        (a, b) => (getItemDef(b.defId).ammoLevel ?? 1) - (getItemDef(a.defId).ammoLevel ?? 1)
      );
      return getItemDef(carriedAmmo[0].defId);
    }
    return getItemDef(cal ? `ammo_${cal}_lv${cal === 'sniper' ? 3 : cal === 'shotgun' ? 2 : 1}` : 'ammo_pistol_lv1');
  });

  const realReserveAmmo = computed(() => {
    const cal = activeWeaponCaliber.value;
    if (!cal) return 0;
    const targetId = activeAmmoDef.value.id;
    return carriedItems.value
      .filter((i) => getItemDef(i.defId).id === targetId)
      .reduce((sum, i) => sum + i.quantity, 0);
  });

  const raidReserveAmmo = computed(() =>
    realReserveAmmo.value + (catastropheAmmo.value[activeAmmoDef.value.id] ?? 0)
  );

  function addCatastropheAmmo(amount: number): void {
    if (raidMode.value !== 'catastrophe' || !inRaid.value || !Number.isFinite(amount)) return;
    const ammoId = activeAmmoDef.value.id;
    selectedAmmoId.value = ammoId;
    catastropheAmmo.value[ammoId] = (catastropheAmmo.value[ammoId] ?? 0) + Math.max(0, Math.floor(amount));
    eventBus.emit('player:ammo-change', {
      ammoLevel: activeAmmoDef.value.ammoLevel ?? 1,
      ammoName: activeAmmoDef.value.shortName,
      reserveAmmo: raidReserveAmmo.value,
    });
  }

  const activeWeaponId = computed(() => loadout.value.weapon);

  const hud = ref<HudSnapshot>({
    hp: 100,
    maxHp: 100,
    armor: totalArmorBonus.value,
    maxArmor: totalArmorBonus.value,
    armorLevel: maxArmorLevel.value,
    ammoLevel: activeAmmoDef.value.ammoLevel ?? 1,
    ammoName: activeAmmoDef.value.shortName,
    stamina: 100,
    maxStamina: 100,
    weaponName: activeWeaponId.value ? getItemDef(activeWeaponId.value).shortName : '空手',
    usingKnife: !activeWeaponId.value,
    ammoInMag: activeWeaponId.value
      ? getItemDef(activeWeaponId.value).weaponStats?.magSize ?? 15
      : 0,
    magSize: activeWeaponId.value
      ? getItemDef(activeWeaponId.value).weaponStats?.magSize ?? 15
      : 0,
    reserveAmmo: realReserveAmmo.value,
    isReloading: false,
    interactPrompt: null,
    extractProgress: 0,
    isExtracting: false,
    extractSecondsLeft: 0,
    playerX: 220,
    playerY: 800,
    worldW: 2400,
    worldH: 1600,
    extractZones: [],
    shotPings: [],
  });

  const backpackValue = computed(() =>
    carriedItems.value.reduce((sum, item) => sum + getItemDef(item.defId).baseValue * item.quantity, 0)
  );
  const medIfakCount = computed(() =>
    carriedItems.value
      .filter((i) => i.defId === 'med_ifak')
      .reduce((s, i) => s + i.quantity, 0)
  );
  const medBandageCount = computed(() =>
    carriedItems.value
      .filter((i) => i.defId === 'med_bandage')
      .reduce((s, i) => s + i.quantity, 0)
  );

  const backpackWeight = computed(() =>
    carriedItems.value.reduce((sum, item) => sum + getItemDef(item.defId).weightKg * item.quantity, 0)
  );

  const stashValue = computed(() =>
    stash.value.reduce((sum, item) => sum + getItemDef(item.defId).baseValue * item.quantity, 0)
  );

  let cloudSaveTimer: number | null = null;

  function buildProfileSnapshot(): SavedProfile {
    return {
      roubles: roubles.value,
      loadout: loadout.value,
      stash: stash.value,
      pocketItems: pockets.value,
      safeItems: safeBox.value,
      safeBoxLevel: safeBoxLevel.value,
      backpackItems: raidBackpack.value,
      missionJournal: missionJournal.value,
    showcase: showcase.value,
      unlockedOperators: unlockedOperators.value,
      selectedOperatorId: selectedOperatorId.value,
      wardrobe: wardrobe.value,
      operatorUpgrades: operatorUpgrades.value,
      activeRaid: activeRaid.value,
    };
  }

  async function syncCloudSaveNow(): Promise<void> {
    if (isPlaytest.value) return;
    const token = localStorage.getItem('pixel_ext_auth_token');
    if (!token) return;
    try {
      await fetch('/api/save', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ save: buildProfileSnapshot() }),
      });
    } catch {
      // ignore transient network errors
    }
  }

  function applyProfile(profile: SavedProfile): void {
    const norm = normalizeLoadedProfile(profile);
    roubles.value = norm.roubles;
    loadout.value = norm.loadout;
    stash.value = norm.stash;
    pockets.value = norm.pocketItems;
    safeBox.value = norm.safeItems;
    safeBoxLevel.value = normalizeSafeBoxLevel(norm.safeBoxLevel, 1);
    raidBackpack.value = norm.backpackItems;
    missionJournal.value = norm.missionJournal ?? {};
    showcase.value = norm.showcase;
    unlockedOperators.value =
      Array.isArray(norm.unlockedOperators) && norm.unlockedOperators.length > 0
        ? Array.from(new Set(['default', ...norm.unlockedOperators]))
        : ['default'];
    selectedOperatorId.value =
      norm.selectedOperatorId && unlockedOperators.value.includes(norm.selectedOperatorId)
        ? norm.selectedOperatorId
        : 'default';
    if (norm.wardrobe) {
      const nextW: WardrobeSelection = {
        ...norm.wardrobe,
        accessories: Array.isArray(norm.wardrobe.accessories) ? [...norm.wardrobe.accessories] : [],
      };
      wardrobe.value = nextW;
      saveWardrobe(nextW);
      eventBus.emit('hideout:wardrobe-updated', nextW);
    }
    operatorUpgrades.value =
      norm.operatorUpgrades && typeof norm.operatorUpgrades === 'object'
        ? { ...norm.operatorUpgrades }
        : {};
    activeRaid.value = false;
    inRaid.value = false;
    localStorage.setItem(SAVE_KEY, JSON.stringify(buildProfileSnapshot()));
  }

  async function loadFromCloud(): Promise<void> {
    const token = localStorage.getItem('pixel_ext_auth_token');
    if (!token) return;
    try {
      const res = await fetch('/api/save', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { save: SavedProfile | null };
      if (data.save) {
        applyProfile(data.save);
      } else {
        applyProfile(createDefaultProfile());
        await syncCloudSaveNow();
      }
    } catch {
      // fallback to local profile
    }
  }

  function resetToFreshProfile(): void {
    if (cloudSaveTimer !== null) {
      window.clearTimeout(cloudSaveTimer);
      cloudSaveTimer = null;
    }
    localStorage.removeItem(SAVE_KEY);
    applyProfile(createDefaultProfile());
  }

  function saveProfile(): void {
    if (isPlaytest.value) return;
    const snap = buildProfileSnapshot();
    localStorage.setItem(SAVE_KEY, JSON.stringify(snap));
    if (localStorage.getItem('pixel_ext_auth_token')) {
      if (cloudSaveTimer !== null) {
        window.clearTimeout(cloudSaveTimer);
      }
      cloudSaveTimer = window.setTimeout(() => {
        cloudSaveTimer = null;
        void syncCloudSaveNow();
      }, 250);
    }
  }

  function dismissMiaNotice(): void {
    miaNotice.value = null;
  }

  function recruitOperator(id: string): boolean {
    const def = getOperatorDef(id);
    if (def.id !== id) return false;
    if (def.isDefault || unlockedOperators.value.includes(id)) return true;
    if (roubles.value < def.recruitCost) return false;
    roubles.value -= def.recruitCost;
    unlockedOperators.value.push(id);
    selectedOperatorId.value = id;
    saveProfile();
    pushLog(`成功招募干员「${def.name}」并切换出战！`, 'loot');
    return true;
  }

  function selectOperator(id: string): boolean {
    if (id !== 'default' && !unlockedOperators.value.includes(id)) return false;
    selectedOperatorId.value = id;
    saveProfile();
    return true;
  }

  function getOperatorSkillLevels(opId: string): OperatorSkillLevels {
    const raw = operatorUpgrades.value[opId];
    return {
      passive: Math.max(0, Math.min(MAX_OPERATOR_SKILL_LEVEL, raw?.passive ?? 0)),
      tactical: Math.max(0, Math.min(MAX_OPERATOR_SKILL_LEVEL, raw?.tactical ?? 0)),
      ultimate: Math.max(0, Math.min(MAX_OPERATOR_SKILL_LEVEL, raw?.ultimate ?? 0)),
    };
  }

  function countMaterialInStash(defId: string): number {
    let total = 0;
    for (const item of stash.value) {
      if (item.defId === defId) total += item.quantity;
    }
    return total;
  }

  function consumeMaterialFromStash(defId: string, need: number): void {
    let left = need;
    for (let i = stash.value.length - 1; i >= 0 && left > 0; i--) {
      const it = stash.value[i];
      if (it.defId !== defId) continue;
      if (it.quantity <= left) {
        left -= it.quantity;
        stash.value.splice(i, 1);
      } else {
        it.quantity -= left;
        left = 0;
      }
    }
  }

  function upgradeOperatorSkill(opId: string, slot: OperatorSkillSlot): { ok: boolean; msg: string } {
    if (opId !== 'genzi') return { ok: false, msg: '该干员暂无可升级技能' };
    if (!unlockedOperators.value.includes(opId)) return { ok: false, msg: '请先招募该干员' };
    const levels = getOperatorSkillLevels(opId);
    const curLv = levels[slot];
    if (curLv >= MAX_OPERATOR_SKILL_LEVEL) return { ok: false, msg: '该技能已满级' };
    const table =
      slot === 'passive'
        ? GENZI_OPERATOR_CONFIG.passiveUpgrades
        : slot === 'tactical'
          ? GENZI_OPERATOR_CONFIG.tacticalUpgrades
          : GENZI_OPERATOR_CONFIG.ultimateUpgrades;
    const step = table[curLv];
    if (!step) return { ok: false, msg: '未找到升级配置' };
    if (roubles.value < step.goldCost) return { ok: false, msg: '金币不足' };
    for (const m of step.materials) {
      if (countMaterialInStash(m.defId) < m.count) {
        return { ok: false, msg: `缺少素材：${getItemDef(m.defId).shortName}` };
      }
    }
    roubles.value -= step.goldCost;
    for (const m of step.materials) {
      consumeMaterialFromStash(m.defId, m.count);
    }
    operatorUpgrades.value = {
      ...operatorUpgrades.value,
      [opId]: {
        ...createDefaultOperatorSkillLevels(),
        ...levels,
        [slot]: curLv + 1,
      },
    };
    saveProfile();
    return { ok: true, msg: `技能已升至 ${curLv + 1}/5` };
  }

  // 若上次战局未正常结算就刷新/关闭页面，按失踪（MIA）结算：保留安全箱，清空携带装备与背包
  if (initial.activeRaid) {
    pockets.value = [];
    raidBackpack.value = [];
    loadout.value = {
      head: null,
      body: null,
      weapon: null,
      backpack: null,
      headArmor: null,
      bodyArmor: null,
      weaponUpgrade: null,
      weaponAffixes: null,
      headAffixes: null,
      bodyAffixes: null,
    };
    activeRaid.value = false;
    miaNotice.value =
      '检测到上一局战局未正常撤离，已按失踪（MIA）结算，除安全箱外携带装备与物资已丢失。';
    saveProfile();
  }

  function pushLog(text: string, tone: 'info' | 'warn' | 'loot' | 'danger' = 'info'): void {
    raidLogs.value.unshift({ id: Date.now() + Math.random(), text, tone });
    if (raidLogs.value.length > 6) {
      raidLogs.value.length = 6;
    }
  }

  function copyInstanceMeta(src: InventoryItem, dst: InventoryItem | undefined): void {
  if (!dst) return;
  if (src.durability !== undefined) dst.durability = src.durability;
  if (src.maxDurability !== undefined) dst.maxDurability = src.maxDurability;
  if (src.weaponUpgrade) dst.weaponUpgrade = normalizeWeaponUpgrade(src.weaponUpgrade);
  if (src.weaponAffixes && src.weaponAffixes.length > 0) {
    dst.weaponAffixes = normalizeWeaponAffixes(src.weaponAffixes);
  }
  if (src.armorAffixes && src.armorAffixes.length > 0) {
    dst.armorAffixes = normalizeArmorAffixes(src.armorAffixes);
  }
}

function addItemToGrid(
    targetList: InventoryItem[],
    cols: number,
    rows: number,
    defId: string,
    quantity: number,
    preferredX?: number,
    preferredY?: number,
    rotated = false,
    instanceMeta?: InventoryItem
  ): boolean {
    if (cols <= 0 || rows <= 0) return false;
    const def = getItemDef(defId);
    if (def.maxStack > 1 && preferredX === undefined) {
      const existing = targetList.find((s) => s.defId === defId && s.quantity < def.maxStack);
      if (existing) {
        const space = def.maxStack - existing.quantity;
        const take = Math.min(space, quantity);
        existing.quantity += take;
        quantity -= take;
        if (quantity <= 0) return true;
      }
    }

    if (preferredX !== undefined && preferredY !== undefined) {
      if (!canPlaceInGrid(targetList, cols, rows, defId, preferredX, preferredY, rotated)) {
        return false;
      }
      const nextItem: InventoryItem = {
        uid: makeUid(),
        defId,
        quantity,
        gridX: preferredX,
        gridY: preferredY,
        rotated,
      };
      if (instanceMeta) copyInstanceMeta(instanceMeta, nextItem);
      targetList.push(nextItem);
      return true;
    }

    const cell = findFreeCellInGrid(targetList, cols, rows, defId, rotated);
    if (!cell) return false;
    const nextItem: InventoryItem = {
      uid: makeUid(),
      defId,
      quantity,
      gridX: cell.x,
      gridY: cell.y,
      rotated,
    };
    if (instanceMeta) copyInstanceMeta(instanceMeta, nextItem);
    targetList.push(nextItem);
    return true;
  }

  function getContainerMeta(container: GridContainerKind) {
    if (container === 'stash') return { list: stash.value, cols: stashCols.value, rows: stashRows.value };
    if (container === 'pocket') return { list: pockets.value, cols: pocketCols.value, rows: pocketRows.value };
    if (container === 'safe') return { list: safeBox.value, cols: safeCols.value, rows: safeRows.value };
    if (container === 'container') {
      return { list: activeContainer.value?.items ?? [], cols: 6, rows: 6 };
    }
    return { list: raidBackpack.value, cols: bagCols.value, rows: bagRows.value };
  }

  function canPlaceInContainer(
    container: GridContainerKind,
    defId: string,
    gx: number,
    gy: number,
    rotated = false,
    ignoreUid?: string
  ): boolean {
    if (container === 'container' && !activeContainer.value) return false;
    const meta = getContainerMeta(container);
    return canPlaceInGrid(meta.list, meta.cols, meta.rows, defId, gx, gy, rotated, ignoreUid);
  }

  function rotateItemInGrid(container: GridContainerKind, uid: string): boolean {
    if (container === 'container' && !activeContainer.value) return false;
    const meta = getContainerMeta(container);
    const item = meta.list.find((i) => i.uid === uid);
    if (!item || item.gridX === undefined || item.gridY === undefined) return false;
    if (container === 'container' && item.revealed === false) return false;
    const def = getItemDef(item.defId);
    if (def.gridW === def.gridH) return false; // square item doesn't change shape
    const nextRot = !item.rotated;
    if (canPlaceInGrid(meta.list, meta.cols, meta.rows, item.defId, item.gridX, item.gridY, nextRot, uid)) {
      item.rotated = nextRot;
      saveProfile();
      return true;
    }
    return false;
  }

  function moveOrTransferGridItem(
    from: GridContainerKind,
    to: GridContainerKind,
    uid: string,
    gx: number,
    gy: number,
    rotated?: boolean
  ): boolean {
    if ((from === 'container' || to === 'container') && !activeContainer.value) return false;
    const src = getContainerMeta(from);
    const dst = getContainerMeta(to);
    const idx = src.list.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = src.list[idx];
    if (from === 'container' && item.revealed === false) return false;
    const nextRot = rotated ?? Boolean(item.rotated);

    // 拖动到同类型且未满堆叠上限的物品上时：直接合并堆叠（支持同容器与跨容器，如子弹叠加到 999）
    const def = getItemDef(item.defId);
    if (def.maxStack > 1) {
      const { w: iw, h: ih } = getEffSize(item.defId, nextRot);
      const mergeTarget = dst.list.find((other) => {
        if (other.uid === item.uid) return false;
        if (other.defId !== item.defId || other.quantity >= def.maxStack) return false;
        if (to === 'container' && other.revealed === false) return false;
        const { w: ow, h: oh } = getEffSize(other.defId, Boolean(other.rotated));
        const ox = other.gridX ?? 0;
        const oy = other.gridY ?? 0;
        return !(gx + iw <= ox || ox + ow <= gx || gy + ih <= oy || oy + oh <= gy);
      });
      if (mergeTarget) {
        const space = def.maxStack - mergeTarget.quantity;
        const add = Math.min(item.quantity, space);
        mergeTarget.quantity += add;
        item.quantity -= add;
        if (item.quantity <= 0) {
          src.list.splice(idx, 1);
        }
        saveProfile();
        return true;
      }
    }

    if (from === to) {
      if (!canPlaceInGrid(dst.list, dst.cols, dst.rows, item.defId, gx, gy, nextRot, uid)) {
        return false;
      }
      item.gridX = gx;
      item.gridY = gy;
      item.rotated = nextRot;
      saveProfile();
      return true;
    }

    if (!addItemToGrid(dst.list, dst.cols, dst.rows, item.defId, item.quantity, gx, gy, nextRot, item)) {
      // 目标位置被占用时：若仅重叠 1 个物品，则尝试双方互换位置（swap）
      const { w: iw, h: ih } = getEffSize(item.defId, nextRot);
      const blockers = dst.list.filter((other) => {
        const { w: ow, h: oh } = getEffSize(other.defId, Boolean(other.rotated));
        const ox = other.gridX ?? 0;
        const oy = other.gridY ?? 0;
        return !(gx + iw <= ox || ox + ow <= gx || gy + ih <= oy || oy + oh <= gy);
      });
      if (blockers.length !== 1) return false;
      const blocker = blockers[0];
      if (to === 'container' && blocker.revealed === false) return false;
      const blockerIdx = dst.list.findIndex((i) => i.uid === blocker.uid);
      if (blockerIdx === -1) return false;

      const origX = item.gridX ?? 0;
      const origY = item.gridY ?? 0;
      const bRot = Boolean(blocker.rotated);
      src.list.splice(idx, 1);
      dst.list.splice(blockerIdx, 1);

      const canPutItem = canPlaceInGrid(dst.list, dst.cols, dst.rows, item.defId, gx, gy, nextRot);
      let putBlockerX = -1;
      let putBlockerY = -1;
      let putBlockerRot = bRot;
      if (canPutItem) {
        if (canPlaceInGrid(src.list, src.cols, src.rows, blocker.defId, origX, origY, bRot)) {
          putBlockerX = origX;
          putBlockerY = origY;
          putBlockerRot = bRot;
        } else if (canPlaceInGrid(src.list, src.cols, src.rows, blocker.defId, origX, origY, !bRot)) {
          putBlockerX = origX;
          putBlockerY = origY;
          putBlockerRot = !bRot;
        } else {
          const spot = findFreeCellInGrid(src.list, src.cols, src.rows, blocker.defId, bRot);
          if (spot) {
            putBlockerX = spot.x;
            putBlockerY = spot.y;
            putBlockerRot = bRot;
          } else {
            const altSpot = findFreeCellInGrid(src.list, src.cols, src.rows, blocker.defId, !bRot);
            if (altSpot) {
              putBlockerX = altSpot.x;
              putBlockerY = altSpot.y;
              putBlockerRot = !bRot;
            }
          }
        }
      }

      if (!canPutItem || putBlockerX === -1) {
        src.list.splice(idx, 0, item);
        dst.list.splice(blockerIdx, 0, blocker);
        return false;
      }

      item.gridX = gx;
      item.gridY = gy;
      item.rotated = nextRot;
      blocker.gridX = putBlockerX;
      blocker.gridY = putBlockerY;
      blocker.rotated = putBlockerRot;
      if (to === 'container') item.revealed = true;
      if (from === 'container') blocker.revealed = true;
      dst.list.push(item);
      src.list.push(blocker);
      saveProfile();
      return true;
    }
    if (to === 'container' && dst.list.length > 0) {
      dst.list[dst.list.length - 1].revealed = true;
    }
    src.list.splice(idx, 1);
    saveProfile();
    return true;
  }

  /** 双击仓库物品：优先快速部署到随身口袋，放不下再尝试背包 */
  function quickDeployStashItem(uid: string): boolean {
    const idx = stash.value.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = stash.value[idx];
    const order: GridContainerKind[] = ['pocket', 'bag'];
    for (const target of order) {
      const dst = getContainerMeta(target);
      if (addItemToGrid(dst.list, dst.cols, dst.rows, item.defId, item.quantity, undefined, undefined, Boolean(item.rotated), item)) {
        stash.value.splice(idx, 1);
        saveProfile();
        return true;
      }
    }
    return false;
  }

  function loadoutWithItem(item: InventoryItem, slot: EquipSlot): EquipmentLoadout {
    const def = getItemDef(item.defId);
    const nextLoadout: EquipmentLoadout = { ...loadout.value, [slot]: item.defId };
    if (slot === 'head' && def.armorLevel) {
      const aff = item.armorAffixes?.length ? normalizeArmorAffixes(item.armorAffixes) : null;
      const baseState = createArmorState(def.armorLevel, item.durability, item.maxDurability);
      if (aff && item.maxDurability === undefined) {
        const mult = aggregateArmorAffixes(aff).maxDurabilityMult;
        const scaled = Math.max(10, Math.round(baseState.maxDurability * mult));
        baseState.maxDurability = scaled;
        baseState.currentDurability = scaled;
      }
      nextLoadout.headArmor = baseState;
      nextLoadout.headAffixes = aff;
    } else if (slot === 'body' && def.armorLevel) {
      const aff = item.armorAffixes?.length ? normalizeArmorAffixes(item.armorAffixes) : null;
      const baseState = createArmorState(def.armorLevel, item.durability, item.maxDurability);
      if (aff && item.maxDurability === undefined) {
        const mult = aggregateArmorAffixes(aff).maxDurabilityMult;
        const scaled = Math.max(10, Math.round(baseState.maxDurability * mult));
        baseState.maxDurability = scaled;
        baseState.currentDurability = scaled;
      }
      nextLoadout.bodyArmor = baseState;
      nextLoadout.bodyAffixes = aff;
    } else if (slot === 'weapon') {
      nextLoadout.weaponUpgrade = item.weaponUpgrade
        ? normalizeWeaponUpgrade(item.weaponUpgrade)
        : null;
      nextLoadout.weaponAffixes = item.weaponAffixes?.length
        ? normalizeWeaponAffixes(item.weaponAffixes)
        : null;
    }
    return nextLoadout;
  }

  function equipItemFromContainer(
    source: GridContainerKind,
    uid: string,
    targetSlot?: EquipSlot
  ): boolean {
    const src = getContainerMeta(source);
    const idx = src.list.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = src.list[idx];
    const def = getItemDef(item.defId);
    if (!def.equipSlot) return false;
    if (targetSlot && def.equipSlot !== targetSlot) return false;

    const slot = def.equipSlot;
    const prevId = loadout.value[slot];
    const prevArmorState: ArmorState | null =
      slot === 'head'
        ? loadout.value.headArmor ?? null
        : slot === 'body'
          ? loadout.value.bodyArmor ?? null
          : null;
    const prevWeaponUpgrade: WeaponUpgradeState | null =
      slot === 'weapon' ? loadout.value.weaponUpgrade ?? null : null;
    const prevWeaponAffixes: WeaponAffixInstance[] | null =
      slot === 'weapon' ? loadout.value.weaponAffixes ?? null : null;
    const prevArmorAffixes: WeaponAffixInstance[] | null =
      slot === 'head'
        ? loadout.value.headAffixes ?? null
        : slot === 'body'
          ? loadout.value.bodyAffixes ?? null
          : null;

    const nextLoadout = loadoutWithItem(item, slot);

    // 先从源容器移除待穿戴物品，再处理旧装备放回，若放回失败则回滚，杜绝丢失或复制
    const [removedItem] = src.list.splice(idx, 1);

    if (prevId) {
      let targetList: InventoryItem[] | null = null;
      let movedToStashFallback = false;
      // 优先原位互换回源容器（如口袋→武器槽，旧武器直接回到刚才的口袋格子）
      if (
        removedItem.gridX !== undefined &&
        removedItem.gridY !== undefined &&
        addItemToGrid(src.list, src.cols, src.rows, prevId, 1, removedItem.gridX, removedItem.gridY)
      ) {
        targetList = src.list;
      } else if (addItemToGrid(src.list, src.cols, src.rows, prevId, 1)) {
        targetList = src.list;
      } else if (
        !inRaid.value &&
        source !== 'stash' &&
        addItemToGrid(stash.value, stashCols.value, stashRows.value, prevId, 1)
      ) {
        targetList = stash.value;
        movedToStashFallback = true;
      } else if (inRaid.value && source !== 'pocket' && addItemToGrid(pockets.value, pocketCols.value, pocketRows.value, prevId, 1)) {
        targetList = pockets.value;
      } else if (
        inRaid.value &&
        source !== 'bag' &&
        slot !== 'backpack' &&
        bagCols.value > 0 &&
        addItemToGrid(raidBackpack.value, bagCols.value, bagRows.value, prevId, 1)
      ) {
        targetList = raidBackpack.value;
      }
      if (!targetList) {
        // 回滚：空间不足无法完成替换
        src.list.splice(idx, 0, removedItem);
        return false;
      }
      if (movedToStashFallback) {
        eventBus.emit('hideout:toast', '原装备已自动放回仓库');
      }
      const added = targetList[targetList.length - 1];
      if (prevArmorState && added && added.defId === prevId) {
        added.durability = prevArmorState.currentDurability;
        added.maxDurability = prevArmorState.maxDurability;
      }
      if (prevWeaponUpgrade && added && added.defId === prevId) {
        added.weaponUpgrade = normalizeWeaponUpgrade(prevWeaponUpgrade);
      }
      if (prevWeaponAffixes && prevWeaponAffixes.length > 0 && added && added.defId === prevId) {
        added.weaponAffixes = normalizeWeaponAffixes(prevWeaponAffixes);
      }
      if (prevArmorAffixes && prevArmorAffixes.length > 0 && added && added.defId === prevId) {
        added.armorAffixes = normalizeArmorAffixes(prevArmorAffixes);
      }
    }

    loadout.value = nextLoadout;

    if (slot === 'backpack') {
      const newCols = def.bagCols ?? 4;
      const newRows = def.bagRows ?? 3;
      const kept: InventoryItem[] = [];
      const overflow: InventoryItem[] = [];
      for (const bi of raidBackpack.value) {
        if (!addItemToGrid(kept, newCols, newRows, bi.defId, bi.quantity, undefined, undefined, Boolean(bi.rotated), bi)) {
          overflow.push(bi);
        }
      }
      for (const bi of overflow) {
        if (
          inRaid.value ||
          !addItemToGrid(stash.value, stashCols.value, stashRows.value, bi.defId, bi.quantity, undefined, undefined, Boolean(bi.rotated), bi)
        ) {
          addItemToGrid(pockets.value, pocketCols.value, pocketRows.value, bi.defId, bi.quantity, undefined, undefined, Boolean(bi.rotated), bi);
        }
      }
      raidBackpack.value = kept;
    }
    saveProfile();
    if (inRaid.value) {
      eventBus.emit('player:loadout-change', { ...loadout.value });
    }
    return true;
  }

  let pocketWeaponCursor = -1;

  /** 滚轮按顺序循环切换口袋中的所有武器（优先原位互换，保留改装/词条；若口袋无武器则返回 false） */
  function cyclePocketWeapon(dir: 1 | -1): boolean {
    const candidates = pockets.value
      .filter((i) => getItemDef(i.defId).equipSlot === 'weapon')
      .sort((a, b) => ((a.gridY ?? 0) * 100 + (a.gridX ?? 0)) - ((b.gridY ?? 0) * 100 + (b.gridX ?? 0)));
    if (candidates.length === 0) return false;
    if (candidates.length === 1) {
      pocketWeaponCursor = 0;
      return equipItemFromContainer('pocket', candidates[0].uid, 'weapon');
    }
    if (pocketWeaponCursor < 0 || pocketWeaponCursor >= candidates.length) {
      pocketWeaponCursor = dir >= 0 ? 0 : candidates.length - 1;
    } else {
      pocketWeaponCursor = (pocketWeaponCursor + dir + candidates.length) % candidates.length;
    }
    const chosen = candidates[pocketWeaponCursor];
    return equipItemFromContainer('pocket', chosen.uid, 'weapon');
  }

  function equipFromLootContainer(uid: string, targetSlot?: EquipSlot): boolean {
    if (!activeContainer.value) return false;
    const idx = activeContainer.value.items.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = activeContainer.value.items[idx];
    if (item.revealed === false) return false;
    const def = getItemDef(item.defId);
    if (!def.equipSlot) return false;
    if (targetSlot && def.equipSlot !== targetSlot) return false;

    const slot = def.equipSlot;
    const prevId = loadout.value[slot];
    const prevArmorState: ArmorState | null =
      slot === 'head'
        ? loadout.value.headArmor ?? null
        : slot === 'body'
          ? loadout.value.bodyArmor ?? null
          : null;
    const prevWeaponUpgrade: WeaponUpgradeState | null =
      slot === 'weapon' ? loadout.value.weaponUpgrade ?? null : null;
    const prevWeaponAffixes: WeaponAffixInstance[] | null =
      slot === 'weapon' ? loadout.value.weaponAffixes ?? null : null;
    const prevArmorAffixes: WeaponAffixInstance[] | null =
      slot === 'head'
        ? loadout.value.headAffixes ?? null
        : slot === 'body'
          ? loadout.value.bodyAffixes ?? null
          : null;

    const nextLoadout = loadoutWithItem(item, slot);

    const [removedItem] = activeContainer.value.items.splice(idx, 1);

    if (prevId) {
      let targetList: InventoryItem[] | null = null;
      if (addItemToGrid(pockets.value, pocketCols.value, pocketRows.value, prevId, 1)) {
        targetList = pockets.value;
      } else if (
        slot !== 'backpack' &&
        bagCols.value > 0 &&
        addItemToGrid(raidBackpack.value, bagCols.value, bagRows.value, prevId, 1)
      ) {
        targetList = raidBackpack.value;
      } else if (addItemToGrid(activeContainer.value.items, 6, 6, prevId, 1)) {
        targetList = activeContainer.value.items;
      }
      if (!targetList) {
        activeContainer.value.items.splice(idx, 0, removedItem);
        pushLog('空间不足，无法替换当前装备', 'warn');
        return false;
      }
      const added = targetList[targetList.length - 1];
      if (added) {
        added.revealed = true;
        if (prevArmorState && added.defId === prevId) {
          added.durability = prevArmorState.currentDurability;
          added.maxDurability = prevArmorState.maxDurability;
        }
        if (prevWeaponUpgrade && added.defId === prevId) {
          added.weaponUpgrade = normalizeWeaponUpgrade(prevWeaponUpgrade);
        }
        if (prevWeaponAffixes && prevWeaponAffixes.length > 0 && added.defId === prevId) {
          added.weaponAffixes = normalizeWeaponAffixes(prevWeaponAffixes);
        }
        if (prevArmorAffixes && prevArmorAffixes.length > 0 && added.defId === prevId) {
          added.armorAffixes = normalizeArmorAffixes(prevArmorAffixes);
        }
      }
    }

    loadout.value = nextLoadout;

    if (slot === 'backpack') {
      const newCols = def.bagCols ?? 4;
      const newRows = def.bagRows ?? 3;
      const kept: InventoryItem[] = [];
      for (const bi of raidBackpack.value) {
        if (!addItemToGrid(kept, newCols, newRows, bi.defId, bi.quantity, undefined, undefined, Boolean(bi.rotated), bi)) {
          if (!addItemToGrid(pockets.value, pocketCols.value, pocketRows.value, bi.defId, bi.quantity, undefined, undefined, Boolean(bi.rotated), bi)) {
            if (addItemToGrid(activeContainer.value.items, 6, 6, bi.defId, bi.quantity, undefined, undefined, Boolean(bi.rotated), bi)) {
              activeContainer.value.items[activeContainer.value.items.length - 1].revealed = true;
            }
          }
        }
      }
      raidBackpack.value = kept;
    }

    saveProfile();
    eventBus.emit('player:loadout-change', { ...loadout.value });
    pushLog(`战局中穿戴: ${def.name}`, 'loot');
    return true;
  }

  function unequipSlot(
    slot: EquipSlot,
    targetContainer: GridContainerKind = 'stash',
    targetX?: number,
    targetY?: number
  ): boolean {
    const prevId = loadout.value[slot];
    if (!prevId) return false;
    if (inRaid.value && targetContainer === 'stash') {
      targetContainer = 'pocket';
    }
    let movedToStash: InventoryItem[] | null = null;
    let movedToPockets: InventoryItem[] | null = null;
    let remainingBag: InventoryItem[] | null = null;
    if (slot === 'backpack') {
      if (raidBackpack.value.length > 0) {
        const msg = '请先清空背包内物品再卸下背包';
        pushLog(msg, 'warn');
        eventBus.emit('hideout:toast', msg);
        return false;
      }
      if (targetContainer === 'bag') {
        targetContainer = inRaid.value ? 'pocket' : 'stash';
      }
    }
    const dstList =
      slot === 'backpack' && targetContainer === 'stash' && movedToStash
        ? movedToStash
        : slot === 'backpack' && targetContainer === 'pocket' && movedToPockets
          ? movedToPockets
          : getContainerMeta(targetContainer).list;
    const dstMeta = getContainerMeta(targetContainer);
    if (!addItemToGrid(dstList, dstMeta.cols, dstMeta.rows, prevId, 1, targetX, targetY)) {
      return false;
    }
    if (slot === 'backpack' && movedToStash && remainingBag) {
      stash.value = movedToStash;
      raidBackpack.value = remainingBag;
    } else if (slot === 'backpack' && movedToPockets && remainingBag) {
      pockets.value = movedToPockets;
      raidBackpack.value = remainingBag;
    }
    const finalDst = getContainerMeta(targetContainer).list;
    const added = finalDst[finalDst.length - 1];
    if (targetContainer === 'container' && added) {
      added.revealed = true;
    }
    if (slot === 'head' && loadout.value.headArmor && added) {
      added.durability = loadout.value.headArmor.currentDurability;
      added.maxDurability = loadout.value.headArmor.maxDurability;
      if (loadout.value.headAffixes?.length) {
        added.armorAffixes = normalizeArmorAffixes(loadout.value.headAffixes);
      }
      loadout.value = { ...loadout.value, head: null, headArmor: null, headAffixes: null };
    } else if (slot === 'body' && loadout.value.bodyArmor && added) {
      added.durability = loadout.value.bodyArmor.currentDurability;
      added.maxDurability = loadout.value.bodyArmor.maxDurability;
      if (loadout.value.bodyAffixes?.length) {
        added.armorAffixes = normalizeArmorAffixes(loadout.value.bodyAffixes);
      }
      loadout.value = { ...loadout.value, body: null, bodyArmor: null, bodyAffixes: null };
    } else if (slot === 'weapon') {
      if (loadout.value.weaponUpgrade && added) {
        added.weaponUpgrade = normalizeWeaponUpgrade(loadout.value.weaponUpgrade);
      }
      if (loadout.value.weaponAffixes && loadout.value.weaponAffixes.length > 0 && added) {
        added.weaponAffixes = normalizeWeaponAffixes(loadout.value.weaponAffixes);
      }
      loadout.value = { ...loadout.value, weapon: null, weaponUpgrade: null, weaponAffixes: null };
    } else {
      loadout.value = { ...loadout.value, [slot]: null };
    }
    saveProfile();
    if (inRaid.value) {
      eventBus.emit('player:loadout-change', { ...loadout.value });
    }
    return true;
  }

  function dropEquippedSlot(slot: EquipSlot, allowOutsideRaid = false): boolean {
    if (!inRaid.value && !allowOutsideRaid) return false;
    const prevId = loadout.value[slot];
    if (!prevId) return false;

    const dropped: InventoryItem = {
      uid: makeUid(),
      defId: prevId,
      quantity: 1,
      revealed: true,
    };

    if (slot === 'head') {
      if (loadout.value.headArmor) {
        dropped.durability = loadout.value.headArmor.currentDurability;
        dropped.maxDurability = loadout.value.headArmor.maxDurability;
      }
      if (loadout.value.headAffixes?.length) {
        dropped.armorAffixes = normalizeArmorAffixes(loadout.value.headAffixes);
      }
      loadout.value = { ...loadout.value, head: null, headArmor: null, headAffixes: null };
    } else if (slot === 'body') {
      if (loadout.value.bodyArmor) {
        dropped.durability = loadout.value.bodyArmor.currentDurability;
        dropped.maxDurability = loadout.value.bodyArmor.maxDurability;
      }
      if (loadout.value.bodyAffixes?.length) {
        dropped.armorAffixes = normalizeArmorAffixes(loadout.value.bodyAffixes);
      }
      loadout.value = { ...loadout.value, body: null, bodyArmor: null, bodyAffixes: null };
    } else if (slot === 'weapon') {
      if (loadout.value.weaponUpgrade) {
        dropped.weaponUpgrade = normalizeWeaponUpgrade(loadout.value.weaponUpgrade);
      }
      if (loadout.value.weaponAffixes?.length) {
        dropped.weaponAffixes = normalizeWeaponAffixes(loadout.value.weaponAffixes);
      }
      loadout.value = { ...loadout.value, weapon: null, weaponUpgrade: null, weaponAffixes: null };
    } else if (slot === 'backpack') {
      loadout.value = { ...loadout.value, backpack: null };
      if (raidBackpack.value.length > 0) {
        const spilled = raidBackpack.value.splice(0, raidBackpack.value.length);
        for (const item of spilled) {
          eventBus.emit('player:drop-item', { item: { ...item, revealed: true } });
        }
      }
    }

    eventBus.emit('player:drop-item', { item: dropped });
    saveProfile();
    eventBus.emit('player:loadout-change', { ...loadout.value });
    return true;
  }

  function repairEquippedWithKit(source: GridContainerKind, kitUid: string): boolean {
    const src = getContainerMeta(source);
    const idx = src.list.findIndex((i) => i.uid === kitUid);
    if (idx === -1) return false;
    const kit = src.list[idx];
    const def = getItemDef(kit.defId);
    if (def.category !== 'repair' || !def.repairTier) return false;

    // Prefer repairing body armor first, then helmet
    const targets: ('body' | 'head')[] = ['body', 'head'];
    for (const slot of targets) {
      const armorId = loadout.value[slot];
      if (!armorId) continue;
      const armorDef = getItemDef(armorId);
      const key = slot === 'body' ? 'bodyArmor' : 'headArmor';
      const armorState =
        loadout.value[key] ??
        (armorDef.armorLevel ? createArmorState(armorDef.armorLevel) : null);
      if (!armorState) continue;

      const res = repairArmorState(armorState, def.repairTier as GearTier, kit.quantity);
      if (res.repaired) {
        const slotAffixes = slot === 'body' ? loadout.value.bodyAffixes : loadout.value.headAffixes;
        const costMult = aggregateArmorAffixes(slotAffixes).repairCostMult;
        const actualUsed = Math.min(kit.quantity, Math.max(1, Math.round(res.usedStock * costMult)));
        loadout.value = { ...loadout.value, [key]: { ...armorState } };
        kit.quantity -= actualUsed;
        if (kit.quantity <= 0) src.list.splice(idx, 1);
        saveProfile();
        if (inRaid.value) {
          eventBus.emit('player:loadout-change', { ...loadout.value });
          pushLog(
            `维修${slot === 'body' ? '防弹衣' : '头盔'} +${res.effectiveRestore} 耐久 (上限 ${res.newMaxDurability})`,
            'info'
          );
        }
        return true;
      }
    }
    if (inRaid.value) pushLog('当前护甲无需维修或已达维修下限', 'warn');
    return false;
  }

  function sortStash(): boolean {
    const CAT_ORDER: Record<string, number> = {
      weapon: 0,
      gear: 1,
      repair: 2,
      ammo: 3,
      med: 4,
      valuable: 5,
    };
    const RARITY_ORDER: Record<string, number> = {
      mythic: 6,
      legendary: 5,
      epic: 4,
      rare: 3,
      uncommon: 2,
      common: 1,
    };

    // 1. 先合并同类可堆叠物品（仅合并无个体改装/词条/耐久差异的堆叠）
    const merged: InventoryItem[] = [];
    for (const raw of stash.value) {
      const def = getItemDef(raw.defId);
      const isPlainStackable =
        def.maxStack > 1 &&
        !raw.weaponUpgrade &&
        !(raw.weaponAffixes && raw.weaponAffixes.length > 0) &&
        raw.durability === undefined;

      if (isPlainStackable) {
        let left = raw.quantity;
        for (const existing of merged) {
          if (existing.defId !== raw.defId || existing.quantity >= def.maxStack) continue;
          const add = Math.min(left, def.maxStack - existing.quantity);
          existing.quantity += add;
          left -= add;
          if (left <= 0) break;
        }
        if (left > 0) {
          merged.push({ ...raw, quantity: left });
        }
      } else {
        merged.push({ ...raw });
      }
    }

    // 2. 按 类别 → 品质(红→白) → 占格面积(大→小) → 估值(高→低) 排序
    merged.sort((a, b) => {
      const da = getItemDef(a.defId);
      const db = getItemDef(b.defId);
      const ca = CAT_ORDER[da.category] ?? 9;
      const cb = CAT_ORDER[db.category] ?? 9;
      if (ca !== cb) return ca - cb;

      const ra = RARITY_ORDER[da.rarity] ?? 0;
      const rb = RARITY_ORDER[db.rarity] ?? 0;
      if (ra !== rb) return rb - ra;

      const areaA = da.gridW * da.gridH;
      const areaB = db.gridW * db.gridH;
      if (areaA !== areaB) return areaB - areaA;

      if (da.baseValue !== db.baseValue) return db.baseValue - da.baseValue;
      if (a.defId !== b.defId) return a.defId.localeCompare(b.defId);
      return b.quantity - a.quantity;
    });

    // 3. 在临时列表中重新排布（尝试原方向，放不下则尝试旋转 90°）
    const nextPlaced: InventoryItem[] = [];
    for (const item of merged) {
      let cell = findFreeCellInGrid(nextPlaced, stashCols.value, stashRows.value, item.defId, false);
      let rot = false;
      if (!cell) {
        const def = getItemDef(item.defId);
        if (def.gridW !== def.gridH) {
          cell = findFreeCellInGrid(nextPlaced, stashCols.value, stashRows.value, item.defId, true);
          rot = true;
        }
      }
      if (!cell) {
        // 极少数极端情况兜底：放弃重排，保证绝对不丢任何物品
        return false;
      }
      nextPlaced.push({
        ...item,
        gridX: cell.x,
        gridY: cell.y,
        rotated: rot,
      });
    }

    stash.value = nextPlaced;
    saveProfile();
    return true;
  }

  function sellStashItem(uid: string): void {
    sellContainerItem('stash', uid);
  }

  function sellContainerItem(container: GridContainerKind, uid: string): boolean {
    const meta = getContainerMeta(container);
    const idx = meta.list.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = meta.list[idx];
    const def = getItemDef(item.defId);
    const sellMult =
      def.category === 'weapon' && item.weaponAffixes?.length
        ? aggregateWeaponAffixes(item.weaponAffixes).sellValueMult
        : 1;
    roubles.value += Math.round(def.baseValue * sellMult) * item.quantity;
    meta.list.splice(idx, 1);
    saveProfile();
    return true;
  }

  function quickTransferItem(
    from: GridContainerKind,
    to: GridContainerKind,
    uid: string
  ): boolean {
    if (from === to) return false;
    const src = getContainerMeta(from);
    const dst = getContainerMeta(to);
    const idx = src.list.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = src.list[idx];
    if (!addItemToGrid(dst.list, dst.cols, dst.rows, item.defId, item.quantity)) {
      return false;
    }
    copyInstanceMeta(item, dst.list[dst.list.length - 1]);
    src.list.splice(idx, 1);
    saveProfile();
    return true;
  }

  function autoTransferGridItem(from: GridContainerKind, to: GridContainerKind, uid: string): boolean {
    if (from === to) return false;
    const src = getContainerMeta(from);
    const dst = getContainerMeta(to);
    const item = src.list.find((i) => i.uid === uid);
    if (!item) return false;
    const rot = Boolean(item.rotated);
    const slot = findFreeCellInGrid(dst.list, dst.cols, dst.rows, item.defId, rot);
    if (slot) {
      return moveOrTransferGridItem(from, to, uid, slot.x, slot.y, rot);
    }
    const altSlot = findFreeCellInGrid(dst.list, dst.cols, dst.rows, item.defId, !rot);
    if (altSlot) {
      return moveOrTransferGridItem(from, to, uid, altSlot.x, altSlot.y, !rot);
    }
    return false;
  }

  function upgradeWeaponInstance(
    location: GridContainerKind | 'equipped',
    uidOrSlot: string,
    target: UpgradeDimension | 'special'
  ): { ok: boolean; message: string } {
    let defId: string | null = null;
    let currentUpgrade: WeaponUpgradeState = normalizeWeaponUpgrade(undefined);
    let stashItem: InventoryItem | undefined;

    if (location === 'equipped') {
      defId = loadout.value.weapon;
      currentUpgrade = normalizeWeaponUpgrade(loadout.value.weaponUpgrade);
    } else {
      const meta = getContainerMeta(location);
      stashItem = meta.list.find((i) => i.uid === uidOrSlot);
      if (stashItem) {
        defId = stashItem.defId;
        currentUpgrade = normalizeWeaponUpgrade(stashItem.weaponUpgrade);
      }
    }

    if (!defId) {
      return { ok: false, message: '未找到目标武器个体' };
    }
    const def = getItemDef(defId);
    if (def.category !== 'weapon' || !def.weaponStats?.ballisticsKey) {
      return { ok: false, message: '该物品不支持改装升级' };
    }

    const res = performWeaponUpgrade(def.weaponStats.ballisticsKey, currentUpgrade, target);
    if (!res.ok) {
      return { ok: false, message: res.message };
    }
    if (roubles.value < res.cost) {
      return { ok: false, message: `金币不足（需要 ${res.cost.toLocaleString()}）` };
    }

    // 校验仓库中所需收藏品材料是否充足
    for (const req of res.materials) {
      const owned = stash.value.reduce((s, it) => (it.defId === req.defId ? s + it.quantity : s), 0);
      if (owned < req.count) {
        const mDef = getItemDef(req.defId);
        return { ok: false, message: `仓库材料不足：需要 ${mDef.shortName} ×${req.count}（当前 ${owned}）` };
      }
    }

    // 扣除仓库材料
    for (const req of res.materials) {
      let left = req.count;
      for (let i = stash.value.length - 1; i >= 0 && left > 0; i--) {
        if (stash.value[i].defId !== req.defId) continue;
        const take = Math.min(left, stash.value[i].quantity);
        stash.value[i].quantity -= take;
        left -= take;
        if (stash.value[i].quantity <= 0) {
          stash.value.splice(i, 1);
        }
      }
    }

    roubles.value -= res.cost;
    if (location === 'equipped') {
      loadout.value = { ...loadout.value, weaponUpgrade: res.upgrade };
    } else if (stashItem) {
      stashItem.weaponUpgrade = res.upgrade;
    }
    saveProfile();
    return { ok: true, message: res.message };
  }

  function upgradeSafeBox(): { ok: boolean; message: string } {
    const nextTier = getNextSafeBoxTierDef(safeBoxLevel.value);
    if (!nextTier) {
      return { ok: false, message: '安全箱已达最高等级（3×3 钛金安全箱）' };
    }
    if (roubles.value < nextTier.costRoubles) {
      return { ok: false, message: `金币不足（需要 ${nextTier.costRoubles.toLocaleString()}）` };
    }
    for (const req of nextTier.materials) {
      const owned = stash.value.reduce((s, it) => (it.defId === req.defId ? s + it.quantity : s), 0);
      if (owned < req.count) {
        const mDef = getItemDef(req.defId);
        return { ok: false, message: `仓库收藏品不足：需要 ${mDef.shortName} ×${req.count}（当前 ${owned}）` };
      }
    }
    for (const req of nextTier.materials) {
      let left = req.count;
      for (let i = stash.value.length - 1; i >= 0 && left > 0; i--) {
        if (stash.value[i].defId !== req.defId) continue;
        const take = Math.min(left, stash.value[i].quantity);
        stash.value[i].quantity -= take;
        left -= take;
        if (stash.value[i].quantity <= 0) {
          stash.value.splice(i, 1);
        }
      }
    }
    roubles.value -= nextTier.costRoubles;
    safeBoxLevel.value = nextTier.level;
    saveProfile();
    return { ok: true, message: `扩容成功！当前为 ${nextTier.name}（${nextTier.cols}×${nextTier.rows}）` };
  }

  function rerollWeaponAffixesInstance(
    location: GridContainerKind | 'equipped',
    uidOrSlot: string
  ): { ok: boolean; message: string } {
    const cost = WEAPON_AFFIX_CONFIG.rerollCostRoubles;
    if (roubles.value < cost) {
      return { ok: false, message: `金币不足（需要 ${cost.toLocaleString()}）` };
    }
    let defId: string | null = null;
    let stashItem: InventoryItem | undefined;
    if (location === 'equipped') {
      defId = loadout.value.weapon;
    } else {
      const meta = getContainerMeta(location);
      stashItem = meta.list.find((i) => i.uid === uidOrSlot);
      defId = stashItem?.defId ?? null;
    }
    if (!defId || getItemDef(defId).category !== 'weapon') {
      return { ok: false, message: '未找到可洗练的武器' };
    }
    const rolled = rollWeaponAffixes({
      countRange: WEAPON_AFFIX_CONFIG.lootAffixCountRange,
      mechanismChance: WEAPON_AFFIX_CONFIG.lootMechanismChance,
      negativeChance: WEAPON_AFFIX_CONFIG.lootNegativeChance,
      tierWeights: WEAPON_AFFIX_CONFIG.tierWeights,
    });
    roubles.value -= cost;
    if (location === 'equipped') {
      loadout.value = { ...loadout.value, weaponAffixes: rolled };
    } else if (stashItem) {
      stashItem.weaponAffixes = rolled;
    }
    saveProfile();
    return { ok: true, message: `已重随 ${rolled.length} 条武器词条` };
  }

  function buyItem(defId: string, stashDrop?: { x?: number; y?: number }): string {
    const def = getItemDef(defId);
    if (roubles.value < def.baseValue) return '金币不足';
    const quantity = def.category === 'ammo' ? 100 : def.category === 'repair' ? (def.repairStock ?? 60) : 1;
    const item: InventoryItem = { uid: makeUid(), defId, quantity };
    if (!WEAPON_AFFIX_CONFIG.shopWeaponsClean && def.category === 'weapon') {
      item.weaponAffixes = rollWeaponAffixes({
        countRange: WEAPON_AFFIX_CONFIG.lootAffixCountRange,
        mechanismChance: WEAPON_AFFIX_CONFIG.lootMechanismChance,
        negativeChance: WEAPON_AFFIX_CONFIG.lootNegativeChance,
        tierWeights: WEAPON_AFFIX_CONFIG.tierWeights,
      });
    } else if (def.category === 'gear' && (def.equipSlot === 'head' || def.equipSlot === 'body')) {
      item.armorAffixes = rollArmorAffixes(def.equipSlot);
    }

    let remaining = quantity;
    const deliveries: string[] = [];
    const commit: (() => void)[] = [];
    const order = stashDrop ? ['stash'] as const : ['pocket', 'bag', 'safe', 'stash'] as const;
    const labels = { pocket: '口袋', bag: '背包', safe: '安全箱', stash: '仓库' };
    for (const kind of order) {
      if (kind === 'stash' && !stashDrop && def.equipSlot && !loadout.value[def.equipSlot]) {
        loadout.value = loadoutWithItem(item, def.equipSlot);
        deliveries.push('已装备');
        remaining = 0;
        break;
      }
      const { list, cols, rows } = getContainerMeta(kind);
      if (cols <= 0 || rows <= 0) continue;
      const before = remaining;
      // 先规划整笔交易，避免空间不足时留下部分弹药或扣款。
      if (stashDrop?.x === undefined && def.maxStack > 1) {
        for (const stack of list) {
          if (stack.defId !== defId || stack.quantity >= def.maxStack) continue;
          const take = Math.min(remaining, def.maxStack - stack.quantity);
          commit.push(() => { stack.quantity += take; });
          remaining -= take;
          if (!remaining) break;
        }
      }
      const grid = [...list];
      while (remaining > 0) {
        let rotated = false;
        let cell;
        if (stashDrop?.x !== undefined && stashDrop.y !== undefined) {
          const { x, y } = stashDrop;
          if (!canPlaceInGrid(grid, cols, rows, defId, x, y, false)) break;
          cell = { x, y };
        } else {
          cell = findFreeCellInGrid(grid, cols, rows, defId);
          if (!cell && def.gridW !== def.gridH) {
            rotated = true;
            cell = findFreeCellInGrid(grid, cols, rows, defId, true);
          }
        }
        if (!cell) break;
        const take = Math.min(remaining, Math.max(1, def.maxStack));
        const placed = { ...item, uid: makeUid(), quantity: take, gridX: cell.x, gridY: cell.y, rotated };
        grid.push(placed);
        commit.push(() => { list.push(placed); });
        remaining -= take;
      }
      if (remaining < before) {
        const amount = before - remaining;
        deliveries.push(labels[kind] + (def.category === 'ammo' ? ' ' + amount + ' 发' : ''));
      }
      if (!remaining) break;
    }
    if (remaining) return '空间不足，购买失败';
    for (const apply of commit) apply();
    roubles.value -= def.baseValue;
    saveProfile();
    if (deliveries[0] === '已装备') return def.shortName + '已装备';
    return def.shortName + '已送到' + deliveries.join('、');
  }

  function consumeReserveAmmo(needed: number): number {
    const targetId = activeAmmoDef.value.id;
    let loaded = Math.min(needed, catastropheAmmo.value[targetId] ?? 0);
    if (loaded > 0) catastropheAmmo.value[targetId] -= loaded;
    const lists = [pockets.value, raidBackpack.value, safeBox.value];
    for (const list of lists) {
      for (let i = list.length - 1; i >= 0 && loaded < needed; i--) {
        if (list[i].defId === targetId) {
          const take = Math.min(needed - loaded, list[i].quantity);
          list[i].quantity -= take;
          loaded += take;
          if (list[i].quantity <= 0) {
            list.splice(i, 1);
          }
        }
      }
    }
    return loaded;
  }

  function useQuickMed(defId: string): boolean {
    const lists = [pockets.value, raidBackpack.value, safeBox.value];
    for (const list of lists) {
      const idx = list.findIndex((i) => i.defId === defId);
      if (idx !== -1) {
        const def = getItemDef(defId);
        if (def.healAmount) {
          eventBus.emit('player:use-med', { uid: list[idx].uid, healAmount: def.healAmount });
          list[idx].quantity -= 1;
          if (list[idx].quantity <= 0) list.splice(idx, 1);
          pushLog(`快捷使用 ${def.name}`, 'info');
          return true;
        }
      }
    }
    pushLog(`未携带 ${getItemDef(defId).shortName}`, 'warn');
    return false;
  }

  function startRaid(playtest = false, mode: RaidMode = 'wasteland_hunt', mapId?: string): void {
    if (inRaid.value) return;
    if (!playtest && mode === 'catastrophe') resolveCatastropheRaidMap(mapId);
    playtestProfile = playtest ? JSON.parse(JSON.stringify(buildProfileSnapshot())) as SavedProfile : null;
    playtestSelectedAmmoId = selectedAmmoId.value;
    isPlaytest.value = playtest;
    raidMode.value = mode;
    selectedRaidMapId.value = mode === 'catastrophe' ? mapId ?? null : null;
    catastropheHud.value = null;
    catastropheAmmo.value = {};
    raidSummary.value = null;
    activeContainer.value = null;
    inventoryOpen.value = false;
    raidLogs.value = [];
    // 非编辑器试玩：立即写入战局锁定标记，防止中途刷新 F5 回滚存档
    activeRaid.value = !playtest;
    if (!playtest) {
      saveProfile();
    }
    const weaponDef = activeWeaponId.value ? getItemDef(activeWeaponId.value) : null;
    const bKey = weaponDef?.weaponStats?.ballisticsKey;
    const baseBallistics = bKey ? WEAPON_BALLISTICS[bKey] : null;
    const effectiveMagSize = baseBallistics
      ? applyUpgradesToBallistics(bKey, baseBallistics, loadout.value.weaponUpgrade, loadout.value.weaponAffixes).magSize
      : weaponDef?.weaponStats?.magSize ?? 0;
    hud.value = {
      hp: 100,
      maxHp: 100,
      armor: totalArmorBonus.value,
      maxArmor: totalArmorBonus.value,
      armorLevel: maxArmorLevel.value,
      ammoLevel: activeAmmoDef.value.ammoLevel ?? 1,
      ammoName: activeAmmoDef.value.shortName,
      stamina: 100,
      maxStamina: 100,
      weaponName: weaponDef ? weaponDef.shortName : '空手',
      usingKnife: !weaponDef,
      ammoInMag: effectiveMagSize,
      magSize: effectiveMagSize,
      reserveAmmo: raidReserveAmmo.value,
      isReloading: false,
      interactPrompt: null,
      extractProgress: 0,
      isExtracting: false,
      extractSecondsLeft: 0,
      playerX: 220,
      playerY: 800,
      worldW: 2400,
      worldH: 1600,
      extractZones: [],
      shotPings: [],
    };
    inRaid.value = true;
    pushLog(
      mode === 'catastrophe'
        ? '灾变行动开始，跟随任务提示推进，击杀敌人并拾取积分后可前往售卖机补给。'
        : weaponDef
        ? '已空降工业前哨战区，按 [1/2] 切枪刀，[4/5] 快捷打药，前往绿色撤离点！'
        : '空手入场，搜刮物资与武器后前往绿色撤离点！',
      'info'
    );
  }

  function addItemToCarry(item: InventoryItem): boolean {
    if (
      addItemToGrid(
        pockets.value,
        pocketCols.value,
        pocketRows.value,
        item.defId,
        item.quantity,
        undefined,
        undefined,
        Boolean(item.rotated),
        item
      )
    ) {
      return true;
    }
    if (
      bagCols.value > 0 &&
      addItemToGrid(
        raidBackpack.value,
        bagCols.value,
        bagRows.value,
        item.defId,
        item.quantity,
        undefined,
        undefined,
        Boolean(item.rotated),
        item
      )
    ) {
      return true;
    }
    pushLog('口袋与背包格子空间不足！可手动拖入 2×2 安全箱', 'warn');
    return false;
  }

  let isMpRaidActive = false;
  const pendingContainerTakes = new Map<
    string,
    { targetContainer?: 'pocket' | 'safe' | 'bag'; gx?: number; gy?: number; rotated?: boolean; name: string }
  >();

  eventBus.on('mp:raid-start', () => {
    isMpRaidActive = true;
    pendingContainerTakes.clear();
  });

  eventBus.on('mp:exit-raid', () => {
    isMpRaidActive = false;
    pendingContainerTakes.clear();
  });

  eventBus.on('raid:end', () => {
    isMpRaidActive = false;
    pendingContainerTakes.clear();
  });

  function hasSpaceForItem(
    item: InventoryItem,
    targetContainer?: 'pocket' | 'safe' | 'bag',
    gx?: number,
    gy?: number,
    rotated?: boolean
  ): boolean {
    const nextRot = rotated ?? Boolean(item.rotated);
    if (targetContainer === 'pocket') {
      if (gx !== undefined && gy !== undefined) {
        return canPlaceInGrid(pockets.value, pocketCols.value, pocketRows.value, item.defId, gx, gy, nextRot);
      }
      return canFitAnywhere(pockets.value, pocketCols.value, pocketRows.value, item.defId, nextRot);
    }
    if (targetContainer === 'safe') {
      if (gx !== undefined && gy !== undefined) {
        return canPlaceInGrid(safeBox.value, safeCols.value, safeRows.value, item.defId, gx, gy, nextRot);
      }
      return canFitAnywhere(safeBox.value, safeCols.value, safeRows.value, item.defId, nextRot);
    }
    if (targetContainer === 'bag') {
      if (bagCols.value <= 0) return false;
      if (gx !== undefined && gy !== undefined) {
        return canPlaceInGrid(raidBackpack.value, bagCols.value, bagRows.value, item.defId, gx, gy, nextRot);
      }
      return canFitAnywhere(raidBackpack.value, bagCols.value, bagRows.value, item.defId, nextRot);
    }
    return (
      canFitAnywhere(pockets.value, pocketCols.value, pocketRows.value, item.defId, nextRot) ||
      (bagCols.value > 0 && canFitAnywhere(raidBackpack.value, bagCols.value, bagRows.value, item.defId, nextRot))
    );
  }

  function canFitAnywhere(
    list: InventoryItem[],
    cols: number,
    rows: number,
    defId: string,
    rotated: boolean
  ): boolean {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (canPlaceInGrid(list, cols, rows, defId, x, y, rotated)) return true;
      }
    }
    if (getEffSize(defId, false).w !== getEffSize(defId, false).h) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (canPlaceInGrid(list, cols, rows, defId, x, y, !rotated)) return true;
        }
      }
    }
    return false;
  }

  function placeContainerItem(
    item: InventoryItem,
    targetContainer?: 'pocket' | 'safe' | 'bag',
    gx?: number,
    gy?: number,
    rotated?: boolean
  ): boolean {
    const nextRot = rotated ?? Boolean(item.rotated);
    if (targetContainer === 'pocket') {
      return addItemToGrid(pockets.value, pocketCols.value, pocketRows.value, item.defId, item.quantity, gx, gy, nextRot, item);
    }
    if (targetContainer === 'safe') {
      return addItemToGrid(safeBox.value, safeCols.value, safeRows.value, item.defId, item.quantity, gx, gy, nextRot, item);
    }
    if (targetContainer === 'bag' && bagCols.value > 0) {
      return addItemToGrid(raidBackpack.value, bagCols.value, bagRows.value, item.defId, item.quantity, gx, gy, nextRot, item);
    }
    return addItemToCarry({ ...item });
  }

  eventBus.on('mp:container-take-ok', ({ containerId, item }) => {
    const key = `${containerId}:${item.uid}`;
    const pending = pendingContainerTakes.get(key);
    pendingContainerTakes.delete(key);

    if (activeContainer.value?.id === containerId) {
      const idx = activeContainer.value.items.findIndex((i) => i.uid === item.uid);
      if (idx !== -1) activeContainer.value.items.splice(idx, 1);
    }

    const placed =
      placeContainerItem(item, pending?.targetContainer, pending?.gx, pending?.gy, pending?.rotated) ||
      addItemToCarry({ ...item });

    if (placed) {
      if (pending?.targetContainer === 'safe') saveProfile();
      const def = getItemDef(item.defId);
      pushLog(`获得战利品: ${def.name}`, 'loot');
    } else {
      pushLog(`背包已满，未能存放: ${pending?.name ?? item.defId}`, 'warn');
    }
  });

  eventBus.on('mp:container-take-denied', ({ containerId, itemUid }) => {
    const key = `${containerId}:${itemUid}`;
    pendingContainerTakes.delete(key);
    if (activeContainer.value?.id === containerId) {
      const idx = activeContainer.value.items.findIndex((i) => i.uid === itemUid);
      if (idx !== -1) activeContainer.value.items.splice(idx, 1);
    }
    pushLog('该物品已被队友拾取！', 'warn');
  });

  function transferFromContainer(
    uid: string,
    targetContainer?: 'pocket' | 'safe' | 'bag',
    gx?: number,
    gy?: number,
    rotated?: boolean
  ): void {
    if (!activeContainer.value) return;
    const idx = activeContainer.value.items.findIndex((i) => i.uid === uid);
    if (idx === -1) return;
    const item = activeContainer.value.items[idx];
    if (item.revealed === false) return;
    const def = getItemDef(item.defId);

    // 联机模式：规则1——先校验空间并请求服务端确认，收到 take_ok 才真正入包，彻底杜绝抢物复制
    if (isMpRaidActive) {
      const cid = activeContainer.value.id;
      const key = `${cid}:${item.uid}`;
      if (pendingContainerTakes.has(key)) return;
      if (!hasSpaceForItem(item, targetContainer, gx, gy, rotated)) {
        pushLog('目标格子空间不足！', 'warn');
        return;
      }
      pendingContainerTakes.set(key, {
        targetContainer,
        gx,
        gy,
        rotated,
        name: def.name,
      });
      eventBus.emit('mp:container-take', { containerId: cid, itemUid: item.uid });
      return;
    }

    const placed = placeContainerItem(item, targetContainer, gx, gy, rotated);
    if (placed) {
      activeContainer.value.items.splice(idx, 1);
      if (targetContainer === 'safe') saveProfile();
      pushLog(`获得战利品: ${def.name}`, 'loot');
    } else {
      pushLog('目标格子空间不足！', 'warn');
    }
  }

  function transferAllFromContainer(): void {
    if (!activeContainer.value) return;
    const revealedCopy = activeContainer.value.items.filter((i) => i.revealed !== false);
    for (const item of revealedCopy) {
      transferFromContainer(item.uid);
    }
  }

  function useCarriedItem(uid: string): void {
    const containers: { kind: GridContainerKind; list: InventoryItem[]; cols: number; rows: number }[] = [
      { kind: 'pocket', list: pockets.value, cols: pocketCols.value, rows: pocketRows.value },
      { kind: 'bag', list: raidBackpack.value, cols: bagCols.value, rows: bagRows.value },
      { kind: 'safe', list: safeBox.value, cols: safeCols.value, rows: safeRows.value },
    ];
    for (const c of containers) {
      const idx = c.list.findIndex((i) => i.uid === uid);
      if (idx === -1) continue;
      const item = c.list[idx];
      const def = getItemDef(item.defId);

      if (def.category === 'med' && def.healAmount) {
        eventBus.emit('player:use-med', { uid: item.uid, healAmount: def.healAmount });
        item.quantity -= 1;
        if (item.quantity <= 0) c.list.splice(idx, 1);
        if (c.kind === 'safe') saveProfile();
        pushLog(`使用 ${def.name} 恢复生命值`, 'info');
      } else if (def.category === 'ammo') {
        selectedAmmoId.value = def.id;
        eventBus.emit('player:ammo-change', {
          ammoLevel: def.ammoLevel ?? 1,
          ammoName: def.shortName,
          reserveAmmo: raidReserveAmmo.value,
        });
        pushLog(`切换装填弹药: ${def.name} (备弹 ${raidReserveAmmo.value})`, 'info');
      } else if (def.category === 'repair') {
        repairEquippedWithKit(c.kind, item.uid);
      } else if (def.equipSlot) {
        if (equipItemFromContainer(c.kind, item.uid, def.equipSlot)) {
          eventBus.emit('player:loadout-change', { ...loadout.value });
          pushLog(`战局中换装: ${def.name}`, 'info');
        } else {
          pushLog('空间不足，无法替换当前装备', 'warn');
        }
      }
      return;
    }
  }

  function dropCarriedItem(uid: string, allowOutsideRaid = false): void {
    for (const list of [pockets.value, raidBackpack.value, safeBox.value]) {
      const idx = list.findIndex((i) => i.uid === uid);
      if (idx !== -1) {
        const [removed] = list.splice(idx, 1);
        if (list === safeBox.value || allowOutsideRaid) saveProfile();
        if ((inRaid.value || allowOutsideRaid) && removed) {
          eventBus.emit('player:drop-item', { item: { ...removed, revealed: true } });
        }
        return;
      }
    }
  }

  function closeInventory(): void {
    inventoryOpen.value = false;
    activeContainer.value = null;
    eventBus.emit('inventory:toggle', false);
  }

  function completeRaid(summary: RaidSummary): void {
    if (raidSummary.value) return;
    inventoryOpen.value = false;
    activeContainer.value = null;
    catastropheHud.value = null;
    catastropheAmmo.value = {};
    if (isPlaytest.value) {
      restorePlaytestProfile();
      activeRaid.value = false;
      raidSummary.value = { ...summary, lootCount: 0, totalValue: 0, rareLootCount: 0 };
      return;
    }

    // Safe Box items NEVER lost on KIA!
    const keptItems =
      summary.status === 'extracted'
        ? [...pockets.value, ...raidBackpack.value, ...safeBox.value]
        : [...safeBox.value];

    let rareCount = 0;
    for (const item of keptItems) {
      const def = getItemDef(item.defId);
      if (
        def.category === 'valuable' &&
        (def.rarity === 'rare' ||
          def.rarity === 'epic' ||
          def.rarity === 'legendary' ||
          def.rarity === 'mythic')
      ) {
        rareCount += item.quantity;
      }
      if (
        def.category === 'valuable' &&
        (def.rarity === 'legendary' || def.rarity === 'mythic') &&
        !showcase.value.includes(def.id)
      ) {
        showcase.value.push(def.id);
      }
    }


    const totalVal = keptItems.reduce(
      (s, i) => s + getItemDef(i.defId).baseValue * i.quantity,
      0
    );

    if (summary.status === 'extracted') {
      const unplacedPockets: InventoryItem[] = [];
      for (const item of pockets.value) {
        if (!addItemToGrid(stash.value, stashCols.value, stashRows.value, item.defId, item.quantity, undefined, undefined, Boolean(item.rotated), item)) {
          unplacedPockets.push(item);
        }
      }
      const unplacedBag: InventoryItem[] = [];
      for (const item of raidBackpack.value) {
        if (!addItemToGrid(stash.value, stashCols.value, stashRows.value, item.defId, item.quantity, undefined, undefined, Boolean(item.rotated), item)) {
          unplacedBag.push(item);
        }
      }
      pockets.value = unplacedPockets;
      raidBackpack.value = unplacedBag;
    } else {
      // 阵亡（KIA）：除 2x2 安全箱外，角色身上穿戴的武器（含已升级个体）、头盔、护甲、背包及包内物品全部消失
      pockets.value = [];
      raidBackpack.value = [];
      loadout.value = {
        head: null,
        body: null,
        weapon: null,
        backpack: null,
        headArmor: null,
        bodyArmor: null,
        weaponUpgrade: null,
        weaponAffixes: null,
      };
    }

    activeRaid.value = false;
    saveProfile();
    raidSummary.value = {
      ...summary,
      lootCount: keptItems.reduce((s, i) => s + i.quantity, 0),
      totalValue: totalVal,
      rareLootCount: rareCount,
    };
  }

  function restorePlaytestProfile(): void {
    if (!playtestProfile) return;
    const profile = playtestProfile;
    roubles.value = profile.roubles;
    loadout.value = profile.loadout;
    stash.value = profile.stash;
    pockets.value = profile.pocketItems;
    safeBox.value = profile.safeItems;
    safeBoxLevel.value = normalizeSafeBoxLevel(profile.safeBoxLevel, 1);
    raidBackpack.value = profile.backpackItems;
    missionJournal.value = profile.missionJournal ?? {};
    showcase.value = profile.showcase;
    selectedAmmoId.value = playtestSelectedAmmoId;
    playtestProfile = null;
  }

  function exitToHideout(): void {
    restorePlaytestProfile();
    inRaid.value = false;
    isPlaytest.value = false;
    raidMode.value = 'wasteland_hunt';
    selectedRaidMapId.value = null;
    catastropheHud.value = null;
    catastropheAmmo.value = {};
    raidSummary.value = null;
    eventBus.emit('mp:exit-raid', undefined);
  }

  eventBus.on('hud:update', (snapshot) => {
    hud.value = { ...snapshot, reserveAmmo: isPlaytest.value ? snapshot.reserveAmmo : raidReserveAmmo.value };
  });

  eventBus.on('catastrophe:update', (snapshot) => {
    if (!raidSummary.value) catastropheHud.value = snapshot;
  });

  eventBus.on('loot:open', (container) => {
    activeContainer.value = container;
    inventoryOpen.value = true;
    eventBus.emit('inventory:toggle', true);
  });

  eventBus.on('raid:end', (summary) => {
    completeRaid(summary);
  });

  eventBus.on('raid:log', ({ text, tone }) => {
    pushLog(text, tone ?? 'info');
  });

  eventBus.on('player:consume-ammo', ({ amount, callback }) => {
    if (amount <= 0) {
      callback(raidReserveAmmo.value);
      return;
    }
    const loaded = consumeReserveAmmo(amount);
    callback(loaded);
    eventBus.emit('player:ammo-change', {
      ammoLevel: activeAmmoDef.value.ammoLevel ?? 1,
      ammoName: activeAmmoDef.value.shortName,
      reserveAmmo: raidReserveAmmo.value,
    });
  });

  eventBus.on('player:quick-med', ({ defId }) => {
    useQuickMed(defId);
  });

  eventBus.on('player:armor-sync', ({ headCurrent, bodyCurrent }) => {
    if (loadout.value.headArmor) {
      loadout.value.headArmor.currentDurability = headCurrent;
    }
    if (loadout.value.bodyArmor) {
      loadout.value.bodyArmor.currentDurability = bodyCurrent;
    }
  });

  function ensureEquippedMeleeDurability(): void {
    const wid = loadout.value.weapon;
    if (!wid) {
      loadout.value.weaponDurability = null;
      return;
    }
    const maxD = getItemDef(wid).weaponStats?.meleeMaxDurability;
    if (!maxD) {
      loadout.value.weaponDurability = null;
      return;
    }
    if (!loadout.value.weaponDurability || loadout.value.weaponDurability.initialMax !== maxD) {
      loadout.value.weaponDurability = createMeleeDurability(maxD);
    }
  }

  function wearEquippedMeleeWeapon(amount = 1, chance = 0.9): { worn: boolean; broke: boolean } {
    ensureEquippedMeleeDurability();
    const cur = loadout.value.weaponDurability;
    if (!cur) return { worn: false, broke: false };
    const res = applyMeleeDurabilityWear(cur, amount, chance);
    if (res.worn) {
      loadout.value.weaponDurability = res.state;
      saveProfile();
    }
    return { worn: res.worn, broke: res.broke };
  }

  function repairEquippedMeleeWeapon(): { ok: boolean; message: string } {
    if (isUnrepairableThrowable(loadout.value.weapon)) {
      return { ok: false, message: '投掷物无法维修，碎了就是碎了' };
    }
    ensureEquippedMeleeDurability();
    const cur = loadout.value.weaponDurability;
    if (!cur) return { ok: false, message: '当前武器无需维修' };
    const pv = previewMeleeRepair(cur);
    if (!pv.canRepair) return { ok: false, message: '当前武器耐久已满' };
    if (roubles.value < pv.cost) return { ok: false, message: `金币不足（需要 ${pv.cost.toLocaleString()}）` };
    roubles.value -= pv.cost;
    loadout.value.weaponDurability = pv.next;
    saveProfile();
    return {
      ok: true,
      message: `维修完成！耐久上限 ${cur.max} → ${pv.next.max}（损耗 -${pv.maxReducedBy}）`,
    };
  }

  watch(
    () => loadout.value.weapon,
    () => {
      ensureEquippedMeleeDurability();
    },
    { immediate: true }
  );

  return {
    roubles,
    loadout,
    ensureEquippedMeleeDurability,
    wearEquippedMeleeWeapon,
    repairEquippedMeleeWeapon,
    activeWeaponId,
    totalArmorBonus,
    totalMaxArmorBonus,
    maxArmorLevel,
    activeAmmoDef,
    realReserveAmmo,
    raidReserveAmmo,
    addCatastropheAmmo,
    stash,
    stashCols,
    stashRows,
    pocketCols,
    pocketRows,
    syncStorageDimensions,
    pockets,
    safeBox,
    safeBoxLevel,
    safeCols,
    safeRows,
    raidBackpack,
    upgradeSafeBox,
    carriedItems,
    bagCols,
    bagRows,
    missionJournal, acceptMission, deliverMission, claimMission, noteMissionGoal,
        showcase,
    unlockedOperators,
    selectedOperatorId,
    wardrobe,
    setWardrobe: (next: WardrobeSelection): void => {
      const copy: WardrobeSelection = {
        ...next,
        accessories: Array.isArray(next.accessories) ? [...next.accessories] : [],
      };
      wardrobe.value = copy;
      saveWardrobe(copy);
      eventBus.emit('hideout:wardrobe-updated', copy);
      saveProfile();
    },
    activeOperatorDef,
    operatorUpgrades,
    getOperatorSkillLevels,
    countMaterialInStash,
    upgradeOperatorSkill,
    recruitOperator,
    selectOperator,
    inRaid,
    raidMode,
    selectedRaidMapId,
    isPlaytest,
    catastropheHud,
    activeRaid,
    miaNotice,
    dismissMiaNotice,
    inventoryOpen,
    activeContainer,
    raidSummary,
    raidLogs,
    hud,
    backpackValue,
    medIfakCount,
    medBandageCount,
    backpackWeight,
    stashValue,
    canPlaceInContainer,
    rotateItemInGrid,
    moveOrTransferGridItem,
    quickDeployStashItem,
    autoTransferGridItem,
    equipItemFromContainer,
    equipFromLootContainer,
    equipItemFromStash: (uid: string, slot?: EquipSlot) => equipItemFromContainer('stash', uid, slot),
    unequipSlot,
    repairEquippedWithKit,
    sellStashItem,
    sortStash,
    sellContainerItem,
    quickTransferItem,
    upgradeWeaponInstance,
    rerollWeaponAffixesInstance,
    buyItem,
    collectToPocketOrStash: (defId: string, quantity = 1): 'equipped' | 'pocket' | 'backpack' | 'safe' | 'full' => {
      const def = getItemDef(defId);
      // 可穿戴装备若对应槽位为空，优先直接穿到身上
      if (def.equipSlot && !loadout.value[def.equipSlot]) {
        const nextLoadout: EquipmentLoadout = { ...loadout.value, [def.equipSlot]: defId };
        if (def.equipSlot === 'head' && def.armorLevel) {
          nextLoadout.headArmor = createArmorState(def.armorLevel);
        } else if (def.equipSlot === 'body' && def.armorLevel) {
          nextLoadout.bodyArmor = createArmorState(def.armorLevel);
        }
        loadout.value = nextLoadout;
        saveProfile();
        return 'equipped';
      }
      if (addItemToGrid(pockets.value, pocketCols.value, pocketRows.value, defId, quantity)) {
        saveProfile();
        return 'pocket';
      }
      if (
        bagCols.value > 0 &&
        bagRows.value > 0 &&
        addItemToGrid(raidBackpack.value, bagCols.value, bagRows.value, defId, quantity)
      ) {
        saveProfile();
        return 'backpack';
      }
      if (addItemToGrid(safeBox.value, safeCols.value, safeRows.value, defId, quantity)) {
        saveProfile();
        return 'safe';
      }
      return 'full';
    },
    startRaid,
    transferFromContainer,
    transferAllFromContainer,
    useBackpackItem: useCarriedItem,
    dropBackpackItem: dropCarriedItem,
    dropEquippedSlot,
    cyclePocketWeapon,
    closeInventory,
    exitToHideout,
    loadFromCloud,
    syncCloudSaveNow,
    resetToFreshProfile,
  };
});
