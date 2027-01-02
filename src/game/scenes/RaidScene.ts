import Phaser from 'phaser';
import { worldTextStyle } from '@/game/utils/worldText';
import { soundEngine } from '@/audio/soundEngine';
import { drawMacroVariation, drawRotatedImage, drawTileBlendEdges, parseTileKey } from '@/game/map/terrainBlend';
import {
  buildMapDocumentFromTiled,
  drawTiledMapToCanvas,
  extractTiledPortals,
  extractTiledYSortObjects,
  resolveTiledPickup,
  loadTiledMap,
  renderTiledObjectToCanvas,
  STANDALONE_TILED_MAPS,
  type TiledPortalRect,
} from '@/game/map/tiledLoader';
import {
  TIME_OF_DAY_PRESETS,
  getNextTimeOfDay,
  type TimeOfDayId,
} from '@/game/map/timeOfDay';
import {
  WeatherController,
  WEATHER_PRESETS,
  type WeatherId,
} from '@/game/map/weatherSystem';
import {
  BESTIARY_ORIGIN_X,
  BESTIARY_ORIGIN_Y,
  getBestiaryEnemyDef,
  isBestiaryEnemyRank,
  type BestiaryEnemyId,
} from '@/data/bestiaryEnemies';
import {
  ensureModernExteriorTexturesLoaded,
  isModernExteriorsAnimKey,
  isModernExteriorsKey,
} from '@/data/modernExteriors';
import {
  ACID_SAC_BEAST_CONFIG,
  BURROW_BLACK_BUG_CONFIG,
  BURROW_NEST_CONFIG,
  BURROW_RED_BUG_CONFIG,
  CARRION_CRAWLER_CONFIG,
  ENEMY_AFFIX_CONFIG,
  HEAVY_GUNNER_CONFIG,
  JUMP_SPIDER_CONFIG,
  LPC_ZOMBIE_CONFIG,
  PYRO_ENEMY_CONFIG,
  RAIDER_CHIEF_CONFIG,
  SHIELD_ENEMY_CONFIG,
  SMUGGLER_ENEMY_CONFIG,
  SNIPER_ENEMY_CONFIG,
  WASTELAND_HOUND_CONFIG,
  WEB_SPIDER_CONFIG,
  ZOMBIE_ENEMY_CONFIG,
} from '@/config/enemyConfig';
import {
  CONTAINER_LOOT_CONFIG,
  ECONOMY_AND_STORAGE_CONFIG,
  RAID_COMBAT_CONFIG,
  WEAPON_AFFIX_CONFIG,
  WEAPON_BALLISTICS,
} from '@/config/gameConfig';
import {
  ENEMY_AFFIX_DEFS,
  rollAffixesForRole,
  type EnemyAffixId,
} from '@/data/enemyAffixes';
import {
  GENZI_OPERATOR_CONFIG,
  getGenziEffectiveStats,
  type OperatorSkillLevels,
} from '@/config/operatorConfig';
import { getOperatorDef } from '@/data/operators';
import { useAuthStore } from '@/core/authStore';
import { eventBus, type GameEvents } from '@/core/eventBus';
import { useGameStore } from '@/core/gameStore';
import { useMultiplayerStore } from '@/core/multiplayerStore';
import { getRandomPoolPrefabs } from '@/data/prefabDatabase';
import { calcAmmoDamage } from '@/data/ammo';
import { createArmorState, type ArmorState, type GearTier } from '@/data/armor';
import { ITEM_CATALOG, getItemDef } from '@/data/items';
import type {
  AmmoCaliber,
  ContainerKind,
  EquipmentLoadout,
  InventoryItem,
  ItemRarity,
  LootContainerData,
} from '@/data/types';
import { rollWeaponAffixes } from '@/data/weaponAffixes';
import { rollArmorAffixes } from '@/data/armorAffixes';
import { CharacterRig } from '@/game/entities/CharacterRig';
import {
  drawAxeSpinIndicator,
  drawKnifeLungeIndicator,
  getMeleeComboSteps,
  MELEE_COMBO_RESET_MS,
  spawnAxeSpinVfx,
  spawnAxeTelegraph,
  spawnKnifeLungeVfx,
  spawnMeleeComboVfx,
} from '@/game/systems/meleeVfx';
import { CatastropheWorld, type CatastropheSyncState } from '@/game/systems/CatastropheWorld';
import {
  applyDamageToArmorState,
  MELEE_ARMOR_PEN_TIER,
  MELEE_DAMAGE,
} from '@/systems/ArmorCombat';
import { type AggregatedWeaponAffixes } from '@/systems/WeaponAffixSystem';
import { aggregateArmorAffixes, type AggregatedArmorAffixes } from '@/systems/ArmorAffixSystem';
import {
  applyUpgradesToBallistics,
  type EffectiveWeaponBallistics,
} from '@/systems/WeaponUpgradeSystem';
import type { SpecialUpgradeEffect } from '@/data/weaponUpgrade';
import { GridPathfinder } from '@/systems/GridPathfinder';
import { NavGrid, poissonDiskSample } from '@/game/map/mapGenerator';
import {
  drawSeamlessWallGrid,
  mergeWallRects,
  rasterizeLegacyWallsToGrid,
} from '@/game/map/autoTile';
import {
  getDefaultFactionForSpawn,
  loadGlobalFactions,
  resolveFactionDef,
  type EnemyFaction,
  type FactionDef,
  type MapDocument,
  type PlacedSpawn,
} from '@/data/mapCatalog';

interface Bullet extends Phaser.Physics.Arcade.Image {
  damage: number;
  penLevel: number;
  spawnX: number;
  spawnY: number;
  maxRange: number;
  falloffStartPx: number;
  falloffMultiplier: number;
  knockbackPx: number;
  piercing: boolean;
  specialEffect?: SpecialUpgradeEffect;
  affixes?: AggregatedWeaponAffixes;
  bulletScale?: number;
  bulletCaliber?: AmmoCaliber;
  bulletTier?: number;
  enemyArmorWearMult?: number;
  enemyConcussMs?: number;
  enemyMarkPlayer?: boolean;
  enemyLifestealOwner?: EnemyEntity;
  shooterLabel?: string;
  hitIds?: Set<EnemyEntity>;
  fromPlayer: boolean;
}

type EnemyRank =
  | 'scavenger'
  | 'mercenary'
  | 'boss'
  | 'militia_pipe'
  | 'militia_bat'
  | 'heavy_gunner'
  | 'sniper'
  | 'shield'
  | 'raider_chief'
  | 'zombie'
  | 'lpc_zombie'
  | BestiaryEnemyId
  | 'pyro'
  | 'web_spider'
  | 'jump_spider'
  | 'dazhuang'
  | 'wasteland_hound'
  | 'acid_sac_beast'
  | 'carrion_crawler'
  | 'burrow_nest'
  | 'burrow_black_bug'
  | 'burrow_red_bug'
  | 'smuggler';
type ObstacleMaterial = 'metal' | 'concrete' | 'wood';

function getBulletTierColor(tier: number): number {
  switch (Math.max(1, Math.min(6, Math.round(tier)))) {
    case 1: return 0xd8dee6; // 1级 白色
    case 2: return 0x2ecc71; // 2级 绿色
    case 3: return 0x3498db; // 3级 蓝色
    case 4: return 0xb469ff; // 4级 紫色
    case 5: return 0xf3c64f; // 5级 金色
    case 6: return 0xff4d4f; // 6级 红色
    default: return 0xd8dee6;
  }
}

const LOW_COVER_KEYS = new Set([
  'prop_barbed_wire',
  'prop_hedgehog',
  'prop_planter',
  'prop_sandbag_stack',
  'prop_barrier_striped',
  'prop_barrier_striped_h',
  'prop_barrier_striped_v',
  'prop_tire_stack',
  'prop_tire_stack_h',
  'prop_tire_stack_v',
]);

function getObstacleMaterial(key: string): ObstacleMaterial {
  if (key.includes('car') || key.includes('truck') || key.includes('barrel')) return 'metal';
  if (key.includes('sandbag') || key.includes('pallet') || key.includes('crate')) return 'wood';
  return 'concrete';
}

interface EnemyEntity {
  catastropheToken?: string;
  netId?: number;
  mpTargetX?: number;
  mpTargetY?: number;
  sprite: Phaser.Physics.Arcade.Sprite;
  rank: EnemyRank;
  hpBarBg: Phaser.GameObjects.Rectangle;
  hpBarFill: Phaser.GameObjects.Rectangle;
  armorBarBg: Phaser.GameObjects.Rectangle;
  armorBarFill: Phaser.GameObjects.Rectangle;
  labelText: Phaser.GameObjects.Text;
  hp: number;
  maxHp: number;
  armorState: ArmorState;
  damage: number;
  penLevel: number;
  chaseSpeed: number;
  patrolSpeed: number;
  attackRangePx: number;
  knockbackPx: number;
  fireIntervalMs: number;
  lastShotAt: number;
  patrolOrigin: Phaser.Math.Vector2;
  patrolTarget: Phaser.Math.Vector2;
  patrolPoints?: { x: number; y: number }[];
  patrolMode?: 'loop' | 'pingpong';
  patrolWaitMs?: number;
  patrolIndex?: number;
  patrolDir?: 1 | -1;
  patrolWaitUntil?: number;
  aiPhase: 'move' | 'hold';
  aiPhaseUntil: number;
  slowUntil?: number;
  slowFactor?: number;
  bleedUntil?: number;
  bleedTickAt?: number;
  bleedDps?: number;
  isAttackingUntil?: number;
  chargeState?: 'idle' | 'windup' | 'charging' | 'stunned';
  chargeUntil?: number;
  chargeAngle?: number;
  chargeStartX?: number;
  chargeStartY?: number;
  chargeCooldownUntil?: number;
  chargeTelegraph?: Phaser.GameObjects.Graphics | null;
  zombieStage?: 0 | 1 | 2;
  zombieTransUntil?: number;
  shieldHp?: number;
  shieldBroken?: boolean;
  shieldStunUntil?: number;
  pyroTankHp?: number;
  pyroPanic?: boolean;
  pyroIgniteUntil?: number;
  pyroExplodeAt?: number;
  pyroNextTrailAt?: number;
  pyroPanicDir?: number;
  pyroPanicTurnAt?: number;
  hgOverheatStartUntil?: number;
  groundShadow?: Phaser.GameObjects.Ellipse | null;
  chargeDustAt?: number;
  alertUntil?: number;
  pathNext?: { x: number; y: number } | null;
  pathUpdatedAt?: number;
  wasAlerted?: boolean;
  lastBarkAt?: number;
  activeBubble?: Phaser.GameObjects.Container | null;
  ammoInMag?: number;
  magMax?: number;
  reloadTimeMs?: number;
  reloadUntil?: number;
  baseLabel?: string;
  baseLabelColor?: string;
  faction: EnemyFaction;
  affixes: EnemyAffixId[];
  auraCircle?: Phaser.GameObjects.Arc | null;
  enraged?: boolean;
  healUsed?: boolean;
  healingUntil?: number;
  fleeingUntil?: number;
  hgPhase?: 'idle' | 'walk' | 'windup' | 'fire' | 'cooldown';
  hgPhaseUntil?: number;
  hgAmmo?: number;
  sniperPhase?: 'walk' | 'aim' | 'cooldown';
  sniperPhaseUntil?: number;
  aimLine?: Phaser.GameObjects.Graphics | null;
  shieldBlockUntil?: number;
  bestiaryCharge?: {
    phase: 'windup' | 'rush' | 'stun';
    until: number;
    angle: number;
    telegraph?: Phaser.GameObjects.Rectangle;
    didHit?: boolean;
  };
  chiefEnraged?: boolean;
  pounceCooldownUntil?: number;
  lifestealCdUntil?: number;
  // Mutants state
  mutantState?: 'dormant' | 'awaken' | 'active' | 'windup' | 'pounce' | 'warning' | 'detonate';
  mutantUntil?: number;
  mutantCooldownUntil?: number;
  pounceAngle?: number;
  // [LPC] Zombie 四方向与动态战损叠加层
  lpcDir?: 'up' | 'left' | 'down' | 'right';
  lpcGoreStage?: 0 | 1 | 2;
  lpcActiveLayers?: Array<'eye' | 'arm' | 'mouth' | 'brain' | 'ribs'>;
  lpcOverlays?: Array<{ layer: 'eye' | 'arm' | 'mouth' | 'brain' | 'ribs'; sprite: Phaser.GameObjects.Sprite }>;
  // Burrow Nest & spawned bug link
  ownerNest?: EnemyEntity;
  nestActivated?: boolean;
  nestNextSpawnAt?: number;
  nestCfg?: {
    maxAliveBugs: number;
    blackBugRatio: number;
    hpMult: number;
    damageMult: number;
    speedMult: number;
  };
}

interface WorldContainer {
  sprite: Phaser.Physics.Arcade.Image;
  data: LootContainerData;
  groundShadow?: Phaser.GameObjects.Ellipse;
}

interface WorldDoor {
  id: string;
  collider: Phaser.GameObjects.Zone;
  threshold: Phaser.GameObjects.Image;
  leafA: Phaser.GameObjects.Image;
  leafB: Phaser.GameObjects.Image | null;
  kind: 'wood' | 'iron';
  orientation: 'h' | 'v';
  width: 1 | 2;
  hp: number;
  maxHp: number;
  isOpen: boolean;
  x: number;
  y: number;
}

interface ExtractZone {
  x: number;
  y: number;
  radius: number;
  label: string;
}

const WORLD_W = RAID_COMBAT_CONFIG.worldWidth;
const WORLD_H = RAID_COMBAT_CONFIG.worldHeight;
const EXTRACT_DURATION_MS = RAID_COMBAT_CONFIG.extractDurationMs;

function makeUid(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const TIER_POOLS: Record<ItemRarity, { defId: string; qty: [number, number] }[]> = {
  common: [
    { defId: 'loot_newspaper', qty: [1, 2] },
    { defId: 'loot_lighter', qty: [1, 2] },
    { defId: 'loot_water_bottle', qty: [1, 1] },
    { defId: 'loot_screws', qty: [1, 3] },
    { defId: 'med_bandage', qty: [1, 2] },
    { defId: 'ammo_pistol_lv1', qty: [10, 20] },
    { defId: 'ammo_smg_lv1', qty: [15, 25] },
    { defId: 'ammo_rifle_lv1', qty: [12, 24] },
  ],
  uncommon: [
    { defId: 'loot_bolts', qty: [1, 2] },
    { defId: 'loot_tape', qty: [1, 2] },
    { defId: 'loot_powerbank', qty: [1, 1] },
    { defId: 'loot_copper_wire', qty: [1, 1] },
    { defId: 'med_ifak', qty: [1, 1] },
    { defId: 'ammo_pistol_lv2', qty: [12, 24] },
    { defId: 'ammo_smg_lv2', qty: [15, 30] },
    { defId: 'ammo_shotgun_lv2', qty: [8, 16] },
  ],
  rare: [
    { defId: 'loot_usb', qty: [1, 1] },
    { defId: 'loot_silver_watch', qty: [1, 1] },
    { defId: 'loot_radio', qty: [1, 1] },
    { defId: 'loot_battery_pack', qty: [1, 1] },
    { defId: 'ammo_rifle_lv3', qty: [12, 24] },
    { defId: 'ammo_sniper_lv3', qty: [8, 15] },
    { defId: 'helmet_tactical', qty: [1, 1] },
    { defId: 'armor_kevlar', qty: [1, 1] },
  ],
  epic: [
    { defId: 'loot_gold_watch', qty: [1, 1] },
    { defId: 'loot_sat_phone', qty: [1, 1] },
    { defId: 'loot_surveyor', qty: [1, 1] },
    { defId: 'loot_intel', qty: [1, 1] },
    { defId: 'ammo_rifle_lv4', qty: [10, 20] },
    { defId: 'ammo_shotgun_lv4', qty: [8, 14] },
    { defId: 'ammo_sniper_lv4', qty: [6, 12] },
    { defId: 'weapon_m4a1', qty: [1, 1] },
  ],
  legendary: [
    { defId: 'loot_gpu', qty: [1, 1] },
    { defId: 'loot_medal_box', qty: [1, 1] },
    { defId: 'loot_mandel_cpu', qty: [1, 1] },
    { defId: 'loot_gold_bar', qty: [1, 1] },
    { defId: 'ammo_rifle_lv5', qty: [10, 18] },
    { defId: 'ammo_sniper_lv5', qty: [5, 10] },
    { defId: 'helmet_nvg', qty: [1, 1] },
  ],
  mythic: [
    { defId: 'loot_heart_of_africa', qty: [1, 1] },
    { defId: 'loot_quantum_terminal', qty: [1, 1] },
    { defId: 'loot_golden_rifle', qty: [1, 1] },
  ],
};

function placeIn6x6(placed: InventoryItem[], defId: string, quantity: number, revealed = false): void {
  const def = getItemDef(defId);
  for (let y = 0; y <= 6 - def.gridH; y++) {
    for (let x = 0; x <= 6 - def.gridW; x++) {
      let ok = true;
      for (const other of placed) {
        const oDef = getItemDef(other.defId);
        if (
          x < (other.gridX ?? 0) + oDef.gridW &&
          x + def.gridW > (other.gridX ?? 0) &&
          y < (other.gridY ?? 0) + oDef.gridH &&
          y + def.gridH > (other.gridY ?? 0)
        ) {
          ok = false;
          break;
        }
      }
      if (ok) {
        const rolledAffixes =
          def.category === 'weapon'
            ? rollWeaponAffixes({
                countRange: WEAPON_AFFIX_CONFIG.lootAffixCountRange,
                mechanismChance: WEAPON_AFFIX_CONFIG.lootMechanismChance,
                negativeChance: WEAPON_AFFIX_CONFIG.lootNegativeChance,
                tierWeights: WEAPON_AFFIX_CONFIG.tierWeights,
              })
            : undefined;
        const rolledArmorAffixes =
          def.category === 'gear' && (def.equipSlot === 'head' || def.equipSlot === 'body')
            ? rollArmorAffixes(def.equipSlot)
            : undefined;
        placed.push({
          uid: makeUid(),
          defId,
          quantity,
          ...(rolledArmorAffixes && rolledArmorAffixes.length > 0
            ? { armorAffixes: rolledArmorAffixes }
            : {}),
          gridX: x,
          gridY: y,
          revealed,
          ...(rolledAffixes ? { weaponAffixes: rolledAffixes } : {}),
        });
        return;
      }
    }
  }
}

function rollContainerLoot(kind: ContainerKind): InventoryItem[] {
  const cfg = CONTAINER_LOOT_CONFIG[kind] ?? CONTAINER_LOOT_CONFIG.parcel_box;
  const count = Phaser.Math.Between(cfg.countRange[0], cfg.countRange[1]);
  const weightEntries = Object.entries(cfg.weights) as [ItemRarity, number][];
  const totalW = weightEntries.reduce((s, [, w]) => s + w, 0);
  const placed: InventoryItem[] = [];

  for (let i = 0; i < count; i++) {
    let roll = Math.random() * totalW;
    let pickedRarity: ItemRarity = 'common';
    for (const [r, w] of weightEntries) {
      roll -= w;
      if (roll <= 0) {
        pickedRarity = r;
        break;
      }
    }
    const staticPool = TIER_POOLS[pickedRarity].filter((e) => getItemDef(e.defId).category !== 'valuable');
    const dynamicValuables = Object.values(ITEM_CATALOG)
      .filter((d) => d.category === 'valuable' && d.rarity === pickedRarity && d.id !== 'loot_dogtag')
      .map((d) => ({
        defId: d.id,
        qty: (d.maxStack > 1 ? [1, Math.min(3, d.maxStack)] : [1, 1]) as [number, number],
      }));
    const pool = [...dynamicValuables, ...staticPool];
    if (pool.length === 0) continue;
    const entry = pool[Phaser.Math.Between(0, pool.length - 1)];
    placeIn6x6(placed, entry.defId, Phaser.Math.Between(entry.qty[0], entry.qty[1]), false);
  }
  return placed;
}

export class RaidScene extends Phaser.Scene {
  private catastrophe: CatastropheWorld | null = null;
  private catastropheEnemySerial = 0;
  private mpCatastropheSyncAt = 0;
  private playerRig!: CharacterRig;
  private obstacles!: Phaser.Physics.Arcade.StaticGroup;
  private lowObstacles!: Phaser.Physics.Arcade.StaticGroup;
  private bushes: Phaser.GameObjects.Image[] = [];
  private shellCasings: Phaser.GameObjects.Image[] = [];
  private playerBullets!: Phaser.Physics.Arcade.Group;
  private enemyBullets!: Phaser.Physics.Arcade.Group;
  private enemies: EnemyEntity[] = [];
  private isWaveTestMap = false;
  private waveNumber = 0;
  private wavePending = false;
  private waveNextAt = 0;
  private waveBannerEl: HTMLDivElement | null = null;
  private waveBannerTimer: number | null = null;
  private wavePickups: {
    sprite: Phaser.GameObjects.Container;
    kind: 'ammo' | 'heal';
    value: number;
    expiresAt: number;
  }[] = [];
  private containers: WorldContainer[] = [];
  private activeVicinityDrops: { containerId: string; itemUid: string }[] = [];
  private activeVicinityData: LootContainerData | null = null;
  private doors: WorldDoor[] = [];
  private randomWallGrid: number[] = [];
  private randomWallCols = 0;
  private randomWallRows = 0;
  private wallCanvasTex: Phaser.Textures.CanvasTexture | null = null;
  private activeWallGrid: number[] = [];
  private activeWallCols = 0;
  private activeWallRows = 0;
  private activeWallTs = 64;
  private extractZones: ExtractZone[] = [];
  private activeFactions: FactionDef[] = loadGlobalFactions();
  private shotPings: { x: number; y: number; expiresAt: number }[] = [];
  private occupiedRects: { x: number; y: number; w: number; h: number }[] = [];
  private buildingRooms: { x1: number; y1: number; x2: number; y2: number; doorSide: 'left' | 'right' | 'top' | 'bottom' }[] = [];
  private playerSpawn = { x: 240, y: WORLD_H / 2 };
  private roadY1 = 1408;
  private roadY2 = 2944;
  private roadX1 = 2048;
  private roadX2 = 4352;
  private pendingCompoundGuards: { x: number; y: number; rank: EnemyRank; custom?: Partial<PlacedSpawn> }[] = [];

  private keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    R: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    TAB: Phaser.Input.Keyboard.Key;
    SHIFT: Phaser.Input.Keyboard.Key;
    ONE: Phaser.Input.Keyboard.Key;
    TWO: Phaser.Input.Keyboard.Key;
    FOUR: Phaser.Input.Keyboard.Key;
    FIVE: Phaser.Input.Keyboard.Key;
    F: Phaser.Input.Keyboard.Key;
    G: Phaser.Input.Keyboard.Key;
    X: Phaser.Input.Keyboard.Key;
  };
  private selectedOperatorId = 'default';
  private selectedOperatorUpgrades: OperatorSkillLevels = { passive: 0, tactical: 0, ultimate: 0 };
  private opIdleSinceMs = 0;
  private opLastHealTickMs = 0;
  private opLastHpSeen = 100;
  private opQCdUntil = 0;
  private opQActiveUntil = 0;
  private opXCdUntil = 0;
  private opXActiveUntil = 0;
  private opUltAura: Phaser.GameObjects.Arc | null = null;

  private loadout: EquipmentLoadout = {
    head: null,
    body: null,
    weapon: 'weapon_pistol',
    backpack: null,
  };
  private usingKnife = false;
  private weaponHolstered = false;
  private baseCameraZoom = 1;
  private lastMoveAngle = 0;
  private hp = RAID_COMBAT_CONFIG.playerMaxHp;
  private maxHp = RAID_COMBAT_CONFIG.playerMaxHp;
  private headArmorState: ArmorState | null = null;
  private bodyArmorState: ArmorState | null = null;
  private ammoLevel = 1;
  private ammoName = 'Lv1弹';
  private stamina = RAID_COMBAT_CONFIG.playerMaxStamina;
  private maxStamina = RAID_COMBAT_CONFIG.playerMaxStamina;
  private ammoInMag = 15;
  private reserveAmmo = ECONOMY_AND_STORAGE_CONFIG.initialReserveAmmo;
  private isReloading = false;
  private reloadTimer: Phaser.Time.TimerEvent | null = null;
  private lastShotAt = 0;
  private touchMoveVec = { x: 0, y: 0, sprint: false };
  private touchAimState: { angle: number | null; active: boolean; firing: boolean } = {
    angle: null,
    active: false,
    firing: false,
  };
  private touchAdsActive = false;
  private useTouchAim = false;
  private lastAimAngle = 0;
  private lastDryFireAt = 0;
  private wasLeftDown = false;
  private postReloadShotReady = false;
  private jammedByCurse = false;
  private firedSinceReload = 0;
  private playerSlowUntil = 0;
  private bestiaryAcidPools: Array<{ x: number; y: number; radius: number; expiresAt: number }> = [];
  private playerAcidSlowUntil = 0;
  private playerBleedUntil = 0;
  private playerBleedTickAt = 0;
  private playerPoisonMedUntil = 0;
  private lastPlayerDamagedAt = 0;
  private emergencyCoatUsed = false;
  private emergencyCoatUntil = 0;
  private emptyMagFrenzyUntil = 0;
  private lastArmorAutoRepairAt = 0;
  private lastPlayerMoving = false;
  private armorAffixAgg: AggregatedArmorAffixes = aggregateArmorAffixes(null, null);
  private lastExtractTickSound = 0;
  private isPausedByUi = false;
  private raidEnded = false;
  private godMode = false;
  private raidStartTime = 0;
  private kills = 0;
  private extractTimerMs = 0;

  private unbindFns: (() => void)[] = [];
  private hudSyncTimer = 0;
  private pathfinder!: GridPathfinder;
  private navGrid!: NavGrid;
  private headAmmoText!: Phaser.GameObjects.Text;
  private headReloadRing!: Phaser.GameObjects.Graphics;
  private headVitalsGfx!: Phaser.GameObjects.Graphics;
  private aimRangeGfx: Phaser.GameObjects.Graphics | null = null;
  private lastHeadAmmoStr = '';
  private lastHeadAmmoColor = '';
  private lockedEnemy: EnemyEntity | null = null;
  private lastTargetKey = '';
  private lastCrosshairX = -1;
  private lastCrosshairY = -1;
  private lastCrosshairAiming = false;
  private lastCrosshairVisible = false;
  private crosshairRecoil = 0;
  private meleeComboIndex = 0;
  private meleeComboResetAt = 0;
  private meleeCooldownMs = 260;
  private meleeLungeUntil = 0;
  private meleeLungeVx = 0;
  private meleeLungeVy = 0;
  private meleeSlowUntil = 0;
  private axeChargeActive = false;
  private axeChargeStartAt = 0;
  private axeChargeGfx: Phaser.GameObjects.Graphics | null = null;
  private axeChargeWarnAt = 0;
  private knifeChargeActive = false;
  private knifeChargeStartAt = 0;
  private knifeIndicatorGfx: Phaser.GameObjects.Graphics | null = null;
  private lastWeaponWheelAt = 0;
  private lastFootDustAt = 0;
  private remotePlayers = new Map<
    number,
    {
      userId: number;
      username: string;
      rig: CharacterRig;
      nameText: Phaser.GameObjects.Text;
      hpBarBg: Phaser.GameObjects.Rectangle;
      hpBarFill: Phaser.GameObjects.Rectangle;
      targetX: number;
      targetY: number;
      targetAim: number;
      moving: boolean;
      alive: boolean;
      hp: number;
      maxHp: number;
      operatorId: string;
    }
  >();
  private mpStateSyncAt = 0;
  private mpEnemySyncAt = 0;
  private nextEnemyNetId = 0;
  private crystalLane?: MapDocument['crystalLane'];
  private laneSide: 'west' | 'east' = 'west';
  private coreHp = { west: 100, east: 100 };
  private coreBars: Partial<Record<'west' | 'east', Phaser.GameObjects.Rectangle>> = {};

  private getMpSpawnPos(spawnIndex: number): { x: number; y: number } {
    if (this.crystalLane) return this.crystalLane[spawnIndex === 1 ? 'east' : 'west'].player;
    const base = { x: 240, y: Math.round(WORLD_H / 2) };
    const col = spawnIndex % 2;
    const row = Math.floor(spawnIndex / 2);
    return {
      x: base.x + (col === 0 ? 0 : 48),
      y: base.y + (row === 0 ? 0 : row % 2 === 1 ? -48 : 48),
    };
  }

  constructor() {
    super({ key: 'RaidScene' });
  }

  create(): void {
    const initialLoadout = (this.registry.get('initialLoadout') as EquipmentLoadout) || {
      head: null,
      body: null,
      weapon: 'weapon_pistol',
      backpack: null,
    };
    this.loadout = { ...initialLoadout };
    this.usingKnife = !this.loadout.weapon;

    this.ammoInMag = this.getActiveWeaponBallistics()?.magSize ?? 0;
    this.hp = RAID_COMBAT_CONFIG.playerMaxHp;
    this.initPlayerArmorStates(this.loadout);
    this.ammoLevel = (this.registry.get('initialAmmoLevel') as number) || 1;
    this.ammoName = (this.registry.get('initialAmmoName') as string) || 'Lv1弹';
    this.selectedOperatorId = (this.registry.get('selectedOperatorId') as string) || 'default';
    const rawOpUp = this.registry.get('selectedOperatorUpgrades') as Partial<OperatorSkillLevels> | null;
    this.selectedOperatorUpgrades = {
      passive: rawOpUp?.passive ?? 0,
      tactical: rawOpUp?.tactical ?? 0,
      ultimate: rawOpUp?.ultimate ?? 0,
    };
    this.opIdleSinceMs = 0;
    this.opLastHealTickMs = 0;
    this.opLastHpSeen = this.hp;
    this.opQCdUntil = 0;
    this.opQActiveUntil = 0;
    this.opXCdUntil = 0;
    this.opXActiveUntil = 0;
    this.opUltAura = null;
    this.playerPoisonMedUntil = 0;
    this.lastPlayerDamagedAt = 0;
    this.emergencyCoatUsed = false;
    this.emergencyCoatUntil = 0;
    this.emptyMagFrenzyUntil = 0;
    this.lastArmorAutoRepairAt = 0;
    this.armorAffixAgg = aggregateArmorAffixes(this.loadout.headAffixes, this.loadout.bodyAffixes);
    this.maxStamina = Math.max(40, RAID_COMBAT_CONFIG.playerMaxStamina + this.armorAffixAgg.maxStaminaAdd);
    this.stamina = this.maxStamina;
    const regReserve = this.registry.get('initialReserveAmmo');
    this.reserveAmmo =
      typeof regReserve === 'number' ? regReserve : ECONOMY_AND_STORAGE_CONFIG.initialReserveAmmo;
    this.stamina = RAID_COMBAT_CONFIG.playerMaxStamina;
    this.kills = 0;
    this.raidEnded = false;
    this.godMode = Boolean(this.registry.get('playtestGodMode'));
    this.isPausedByUi = false;
    this.isReloading = false;
    this.reloadTimer = null;
    this.extractTimerMs = 0;
    this.raidStartTime = this.time.now;
    this.enemies = [];
    this.nextEnemyNetId = 0;
    this.mpEnemySyncAt = 0;
    this.containers = [];
    this.doors = [];
    this.randomWallCols = Math.ceil(WORLD_W / 64);
    this.randomWallRows = Math.ceil(WORLD_H / 64);
    this.randomWallGrid = new Array<number>(this.randomWallCols * this.randomWallRows).fill(0);
    this.shotPings = [];
    this.occupiedRects = [];
    this.buildingRooms = [];
    this.bushes = [];
    this.shellCasings = [];
    this.pendingCompoundGuards = [];
    this.navGrid = new NavGrid(WORLD_W, WORLD_H, 32);

    const customMap = (this.registry.get('customMapDocument') as MapDocument | null) ?? null;
    this.obstacles = this.physics.add.staticGroup();
    this.lowObstacles = this.physics.add.staticGroup();

    const mp = useMultiplayerStore();
    const isMp = mp.isMultiplayerRaid && Boolean(mp.currentRoom);
    this.crystalLane = customMap?.crystalLane;
    this.coreHp = { west: 100, east: 100 };
    this.coreBars = {};
    this.laneSide = isMp && mp.selfMember?.spawnIndex === 1 ? 'east' : 'west';
    const origRandom = Math.random;
    if (isMp && mp.currentRoom) {
      let s = mp.currentRoom.seed >>> 0;
      Math.random = () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      Phaser.Math.RND.sow([String(mp.currentRoom.seed)]);
    }

    try {
      if (customMap) {
        this.loadCustomMap(customMap);
      } else {
        if (isMp) {
          // 所有联机队友使用同一复活基点，确保地图排除区和刷怪完全一致
          this.playerSpawn = { x: 240, y: Math.round(WORLD_H / 2) };
        } else {
          this.playerSpawn = {
            x: Phaser.Math.Between(180, 320),
            y: Phaser.Math.Between(1650, WORLD_H - 1650),
          };
        }
        this.reserveRect(this.playerSpawn.x, this.playerSpawn.y, 360, 360);

        this.roadY1 = Phaser.Math.Between(20, 24) * 64;
        this.roadY2 = Phaser.Math.Between(44, 48) * 64;
        this.roadX1 = Phaser.Math.Between(30, 35) * 64;
        this.roadX2 = Phaser.Math.Between(66, 72) * 64;

        this.physics.world.setBounds(0, 0, WORLD_W, WORLD_H);
        this.createExtractionZones();
        this.buildWastelandTerrain();

        // Layered Paper-Doll Player Rig (must exist before createMapLayout adds colliders)
        const opDefEarly = getOperatorDef(this.selectedOperatorId);
        const startPos = isMp
          ? this.getMpSpawnPos(mp.selfMember?.spawnIndex ?? 0)
          : this.playerSpawn;
        this.playerRig = new CharacterRig(
          this,
          startPos.x,
          startPos.y,
          this.loadout,
          opDefEarly.sheetKey,
          opDefEarly.walkAnimKey
        );
        this.playerRig.setScale(opDefEarly.sheetKey.startsWith('limezu_') ? 1 : 0.72);
        this.createHeadAmmoWidgets();
        this.createMapLayout();
        this.pathfinder = new GridPathfinder(WORLD_W, WORLD_H, 64);
        this.pathfinder.buildFromObstacles(this.obstacles);
      }

      this.playerBullets = this.physics.add.group({ maxSize: 80 });
      this.enemyBullets = this.physics.add.group({ maxSize: 80 });

      if (customMap) {
        if (this.crystalLane) {
          this.initCrystalLane();
        } else if (customMap.id === 'tiled_wave-test-arena') {
          this.initWaveTestArena();
        } else {
          for (const g of this.pendingCompoundGuards) {
            this.spawnEnemy(
              g.x,
              g.y,
              g.rank,
              g.custom?.affixes && g.custom.affixes.length > 0 ? g.custom.affixes : undefined,
              g.custom
            );
          }
        }
      } else {
        this.spawnEnemies();
      }
    } finally {
      Math.random = origRandom;
    }

    this.physics.add.collider(this.playerRig, this.obstacles);
    this.physics.add.collider(this.playerRig, this.lowObstacles);
    this.physics.add.collider(this.playerBullets, this.obstacles, (bulletObj, obstacleObj) => {
      this.handleBulletHitObstacle(bulletObj as Bullet, obstacleObj as Phaser.Physics.Arcade.Image);
    });
    this.physics.add.collider(
      this.playerBullets,
      this.lowObstacles,
      (bulletObj, obstacleObj) => {
        this.handleBulletHitObstacle(bulletObj as Bullet, obstacleObj as Phaser.Physics.Arcade.Image);
      },
      (_bulletObj, obstacleObj) => (obstacleObj as Phaser.GameObjects.GameObject).getData('ignoreBullets') !== true
    );
    this.physics.add.collider(this.enemyBullets, this.obstacles, (bulletObj, obstacleObj) => {
      this.handleBulletHitObstacle(bulletObj as Bullet, obstacleObj as Phaser.Physics.Arcade.Image);
    });
    this.physics.add.collider(
      this.enemyBullets,
      this.lowObstacles,
      (bulletObj, obstacleObj) => {
        this.handleBulletHitObstacle(bulletObj as Bullet, obstacleObj as Phaser.Physics.Arcade.Image);
      },
      (_bulletObj, obstacleObj) => (obstacleObj as Phaser.GameObjects.GameObject).getData('ignoreBullets') !== true
    );

    const mapW = customMap ? customMap.cols * customMap.tileSize : WORLD_W;
    const mapH = customMap ? customMap.rows * customMap.tileSize : WORLD_H;
    this.cameras.main.setBounds(0, 0, mapW, mapH);
    this.cameras.main.startFollow(this.playerRig, true, 0.12, 0.12);
    const applyResponsiveZoom = () => {
      this.baseCameraZoom = 1;
      this.cameras.main.setZoom(this.weaponHolstered ? this.baseCameraZoom : this.baseCameraZoom * 0.88);
      this.syncTodOverlaySize();
    };
    applyResponsiveZoom();
    this.scale.on('resize', applyResponsiveZoom);
    this.input.addPointer(2);

    if (this.input.keyboard) {
      this.keys = this.input.keyboard.addKeys('W,A,S,D,R,E,TAB,SHIFT,ONE,TWO,FOUR,FIVE,F,G,X') as typeof this.keys;
      this.input.keyboard.addCapture([Phaser.Input.Keyboard.KeyCodes.TAB]);
    }
    this.input.on('wheel', (_pointer: Phaser.Input.Pointer, _gameObjects: unknown[], _dx: number, dy: number) => {
      if (this.raidEnded || this.isPausedByUi || Math.abs(dy) < 4) return;
      const now = this.time.now;
      if (now - this.lastWeaponWheelAt < 180) return;
      this.lastWeaponWheelAt = now;
      const store = useGameStore();
      if (store.cyclePocketWeapon(dy > 0 ? 1 : -1)) {
        this.usingKnife = false;
        this.setWeaponHolstered(false);
        this.axeChargeActive = false;
        this.knifeChargeActive = false;
        this.axeChargeGfx?.clear();
        this.knifeIndicatorGfx?.clear();
        const wId = store.loadout.weapon;
        if (wId) {
          this.spawnFloatingBanner(this.playerRig.x, this.playerRig.y - 36, `切换：${getItemDef(wId).shortName}`, '#f3c64f');
        }
      }
    });
    this.input.mouse?.disableContextMenu();

    this.bindEvents();
    this.initTimeOfDayOverlay();
    if (customMap?.catastrophe) {
      this.catastrophe = new CatastropheWorld(this, customMap, this.playerRig, this.obstacles, {
        spawn: (spawn) => {
          if (spawn.kind === 'player_spawn' || this.enemies.length >= 80) return undefined;
          this.spawnEnemy(spawn.x, spawn.y, spawn.kind, spawn.affixes ?? [], spawn);
          const enemy = this.enemies[this.enemies.length - 1];
          const token = `catastrophe_${++this.catastropheEnemySerial}`;
          enemy.catastropheToken = token;
          enemy.alertUntil = Number.POSITIVE_INFINITY;
          return token;
        },
        rebuildPaths: () => this.pathfinder.buildFromObstacles(this.obstacles),
        victory: () => this.finishRaid('extracted'),
        hasWeapon: () => Boolean(this.loadout.weapon),
        addAmmo: (amount) => {
          if (useGameStore().isPlaytest) this.reserveAmmo += amount;
          else useGameStore().addCatastropheAmmo(amount);
          this.syncHud();
        },
        isMpFollower: () => {
          const mp = useMultiplayerStore();
          return mp.isMultiplayerRaid && !mp.isHost;
        },
        sendInteract: (consoleId) => {
          useMultiplayerStore().sendWs('raid:catastrophe_interact', { consoleId });
        },
      });
      this.catastrophe.start();
    }
    this.setupMultiplayer();
    this.syncHud();
    this.updateHeadAmmoUi();
    if (this.godMode) {
      eventBus.emit('raid:log', { text: 'GOD MODE // 试玩无敌模式已开启（免疫所有伤害与护甲损耗）', tone: 'loot' });
    }
    eventBus.emit('raid:ready', undefined);
  }

  private createHeadAmmoWidgets(): void {
    this.headVitalsGfx = this.add.graphics().setDepth(9349);
    this.headReloadRing = this.add.graphics().setDepth(9350);
    this.headAmmoText = this.add
      .text(this.playerSpawn.x, this.playerSpawn.y - 58, '', {
        fontFamily: 'Consolas, "JetBrains Mono", ui-monospace, monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setResolution(Math.max(2, Math.min(4, window.devicePixelRatio || 2)))
      .setOrigin(0.5)
      .setDepth(9351);
  }

  private timeOfDay: TimeOfDayId = 'noon';
  private todTintRect?: Phaser.GameObjects.Rectangle;
  private todGlowImg?: Phaser.GameObjects.Image;
  private todOverlayImg?: Phaser.GameObjects.Image;
  private todToastText?: Phaser.GameObjects.Text;
  private weatherController?: WeatherController;
  private playerIndoors = false;

  private initTimeOfDayOverlay(): void {
    const initial = this.registry.get('timeOfDay') as TimeOfDayId | undefined;
    this.timeOfDay = initial && TIME_OF_DAY_PRESETS[initial] ? initial : 'noon';
    this.applyTimeOfDay(this.timeOfDay, false);

    const initialWeather = this.registry.get('weather') as WeatherId | undefined;
    const validWeather: WeatherId =
      initialWeather && WEATHER_PRESETS[initialWeather] ? initialWeather : 'clear';
    this.weatherController?.destroy();
    this.weatherController = new WeatherController(this, validWeather);

    // 按 F8 实时循环切换：早上 → 中午 → 黄昏 → 夜晚
    this.input.keyboard?.on('keydown-F8', () => {
      if (this.raidEnded) return;
      this.applyTimeOfDay(getNextTimeOfDay(this.timeOfDay), true);
    });

    // 按 F9 实时循环切换天气：晴 → 降雨 → 雷暴 → 浓雾 → 飘雪
    this.input.keyboard?.on('keydown-F9', () => {
      if (this.raidEnded) return;
      this.weatherController?.cycleWeather(true);
    });

    // 按 F 直接拾取空手状态下靠近的场景物件（不替换成物资袋）
    this.input.keyboard?.on('keydown-F', () => {
      if (this.raidEnded || this.isPausedByUi) return;
      this.tryPickupWorldProp();
    });

    this.scale.on('resize', () => {
      if (!this.raidEnded && this.scene?.isActive()) {
        this.applyTimeOfDay(this.timeOfDay, false);
      }
    });
  }

  private syncTodOverlaySize(): void {
    const vw = Math.max(1, this.scale.width);
    const vh = Math.max(1, this.scale.height);
    const zoom = this.cameras.main.zoom || 1;
    const dw = vw / zoom + 16;
    const dh = vh / zoom + 16;
    const cx = vw / 2;
    const cy = vh / 2;
    if (this.todTintRect) {
      this.todTintRect.setPosition(cx, cy).setSize(dw, dh);
      this.todTintRect.setDisplaySize(dw, dh);
    }
    if (this.todGlowImg) {
      this.todGlowImg.setPosition(cx, cy).setDisplaySize(dw, dh);
    }
    if (this.todOverlayImg) {
      this.todOverlayImg.setPosition(cx, cy).setDisplaySize(dw, dh);
    }
  }

  private applyTimeOfDay(id: TimeOfDayId, showToast: boolean): void {
    this.timeOfDay = id;
    const preset = TIME_OF_DAY_PRESETS[id];
    const vw = Math.max(1, this.scale.width);
    const vh = Math.max(1, this.scale.height);
    const zoom = this.cameras.main.zoom || 1;
    // scrollFactor(0) 尺寸需按 camera zoom 补偿以铺满视口
    const dw = vw / zoom + 4;
    const dh = vh / zoom + 4;
    const cx = vw / 2;
    const cy = vh / 2;

    if (this.todTintRect) this.todTintRect.destroy();
    this.todTintRect = this.add
      .rectangle(cx, cy, dw, dh, preset.tintHex, preset.tintAlpha)
      .setScrollFactor(0)
      .setDepth(9990);

    // 可选斜向环境光（早上晨雾冷光 / 黄昏暖橙余晖）
    if (this.todGlowImg) {
      this.todGlowImg.destroy();
      this.todGlowImg = undefined;
    }
    if (preset.glow) {
      const gKey = '__tod_glow_tex';
      if (this.textures.exists(gKey)) this.textures.remove(gKey);
      const tex = this.textures.createCanvas(gKey, 256, 256);
      if (tex) {
        const ctx = tex.getContext();
        const gx = preset.glow.fromX * 256;
        const gy = preset.glow.fromY * 256;
        const gr = Math.hypot(256, 256) * preset.glow.radius;
        const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
        grad.addColorStop(0, preset.glow.colorRgba);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 256, 256);
        tex.refresh();
        this.todGlowImg = this.add
          .image(cx, cy, gKey)
          .setScrollFactor(0)
          .setDisplaySize(dw, dh)
          .setDepth(9991);
      }
    }

    // 暗角 / 夜晚手电聚光圈
    if (this.todOverlayImg) {
      this.todOverlayImg.destroy();
      this.todOverlayImg = undefined;
    }
    const oKey = '__tod_vignette_tex';
    if (this.textures.exists(oKey)) this.textures.remove(oKey);
    const oTex = this.textures.createCanvas(oKey, 320, 180);
    if (oTex) {
      const ctx = oTex.getContext();
      if (preset.flashlight) {
        const fl = preset.flashlight;
        const rOuter = Math.max(120, Math.min(320, 180) * fl.radiusRatio * 1.45);
        const grad = ctx.createRadialGradient(160, 90, rOuter * 0.18, 160, 90, rOuter);
        grad.addColorStop(0, `rgba(255, 240, 210, ${fl.warmGlowAlpha})`);
        grad.addColorStop(0.32, 'rgba(18, 28, 46, 0.08)');
        grad.addColorStop(0.75, `rgba(12, 20, 36, ${fl.ambientAlpha * 0.82})`);
        grad.addColorStop(1, `rgba(8, 14, 26, ${fl.ambientAlpha})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 320, 180);
      } else {
        const grad = ctx.createRadialGradient(160, 90, 58, 160, 90, 205);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(10, 14, 20, ${preset.vignetteAlpha})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 320, 180);
      }
      oTex.refresh();
      this.todOverlayImg = this.add
        .image(cx, cy, oKey)
        .setScrollFactor(0)
        .setDisplaySize(dw, dh)
        .setDepth(9992);
    }

    if (showToast) {
      eventBus.emit('raid:log', { text: `时段切换：${preset.label}`, tone: 'info' });
      if (this.todToastText) this.todToastText.destroy();
      this.todToastText = this.add
        .text(cx, cy - (vh / zoom) * 0.36, `天气/时段：${preset.label}（F8 切换）`, worldTextStyle('13px', '#e2e8f0', 2.5))
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(9995);
      this.tweens.add({
        targets: this.todToastText,
        alpha: 0,
        delay: 1400,
        duration: 450,
        onComplete: () => {
          this.todToastText?.destroy();
          this.todToastText = undefined;
        },
      });
    }
  }

  private tiledOccluders: {
    image: Phaser.GameObjects.Image;
    left: number;
    right: number;
    top: number;
    bottom: number;
    baseAlpha: number;
    isRoof: boolean;
  }[] = [];

  private worldPropPickups: {
    id: string;
    defId: string;
    name: string;
    x: number;
    y: number;
    sprite: Phaser.GameObjects.Image;
    outline?: Phaser.GameObjects.Image;
    collected: boolean;
  }[] = [];
  private activeWorldPropId = '';
  private worldPropBadge?: Phaser.GameObjects.Text;

  private createWhiteOutlineCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
    const w = src.width;
    const h = src.height;
    const out = document.createElement('canvas');
    out.width = w + 2;
    out.height = h + 2;
    const octx = out.getContext('2d');
    const sctx = src.getContext('2d');
    if (!octx || !sctx) return out;
    const srcData = sctx.getImageData(0, 0, w, h).data;
    const dstImg = octx.createImageData(w + 2, h + 2);
    const d = dstImg.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (srcData[(y * w + x) * 4 + 3] > 20) continue;
        const hasNeighbor =
          (x > 0 && srcData[(y * w + x - 1) * 4 + 3] > 20) ||
          (x + 1 < w && srcData[(y * w + x + 1) * 4 + 3] > 20) ||
          (y > 0 && srcData[((y - 1) * w + x) * 4 + 3] > 20) ||
          (y + 1 < h && srcData[((y + 1) * w + x) * 4 + 3] > 20);
        if (hasNeighbor) {
          const i = ((y + 1) * (w + 2) + (x + 1)) * 4;
          d[i] = 255;
          d[i + 1] = 255;
          d[i + 2] = 255;
          d[i + 3] = 255;
        }
      }
    }
    octx.putImageData(dstImg, 0, 0);
    return out;
  }

  private updateWorldPropPickups(): void {
    if (!this.playerRig || this.worldPropPickups.length === 0) {
      this.activeWorldPropId = '';
      this.worldPropBadge?.setVisible(false);
      return;
    }
    let best: (typeof this.worldPropPickups)[number] | null = null;
    if (this.weaponHolstered && !this.isPausedByUi) {
      let bestDist = 56;
      for (const p of this.worldPropPickups) {
        if (p.collected) continue;
        const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, p.x, p.y - 8);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
    }
    this.activeWorldPropId = best ? best.id : '';
    for (const p of this.worldPropPickups) {
      const show = Boolean(best && p.id === best.id && !p.collected);
      p.outline?.setVisible(show);
    }
    if (best && !this.useTouchAim && !this.sys.game.device.input.touch) {
      if (!this.worldPropBadge) {
        this.worldPropBadge = this.add
          .text(0, 0, '[F]', {
            fontFamily: '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#0b0f14',
            strokeThickness: 2.5,
            padding: { x: 3, y: 2 },
            resolution: Math.min(4, Math.max(2, Math.ceil((window.devicePixelRatio || 1) * 2))),
          })
          .setOrigin(0.5, 1)
          .setDepth(this.physics.world.bounds.height + 900);
      }
      const top = best.sprite.getTopCenter();
      this.worldPropBadge
        .setText(`[F] ${best.name}`)
        .setPosition(Math.round(top.x), Math.round(top.y - 4))
        .setVisible(true);
    } else {
      this.worldPropBadge?.setVisible(false);
    }
  }

  private tryPickupWorldProp(): void {
    if (!this.weaponHolstered || !this.activeWorldPropId) return;
    const p = this.worldPropPickups.find((x) => x.id === this.activeWorldPropId && !x.collected);
    if (!p) return;
    const store = useGameStore();
    const dest = store.collectToPocketOrStash(p.defId, 1);
    if (dest === 'full') {
      soundEngine.playHit?.(false);
      this.showRaidPropToast('随身口袋、背包和安全箱都满了');
      return;
    }
    p.collected = true;
    p.outline?.setVisible(false);
    p.outline?.destroy();
    p.outline = undefined;
    this.worldPropBadge?.setVisible(false);
    this.tiledOccluders = this.tiledOccluders.filter((o) => o.image !== p.sprite);
    soundEngine.playHit?.(true);
    this.tweens.add({
      targets: p.sprite,
      y: p.y - 24,
      scaleX: p.sprite.scaleX * 0.45,
      scaleY: p.sprite.scaleY * 0.45,
      alpha: 0,
      duration: 220,
      ease: 'Quad.Out',
      onComplete: () => p.sprite.destroy(),
    });
    const destLabel = dest === 'pocket' ? '随身口袋' : dest === 'backpack' ? '战术背包' : '安全箱';
    this.showRaidPropToast(`已拾取 ${p.name} → ${destLabel}`);
  }

  private showRaidPropToast(text: string): void {
    const t = this.add
      .text(this.scale.width / 2, 74, text, {
        fontFamily: 'sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fef3c7',
        backgroundColor: '#0f172ae6',
        padding: { x: 10, y: 5 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(9999);
    this.tweens.add({
      targets: t,
      y: 62,
      alpha: 0,
      delay: 1100,
      duration: 380,
      onComplete: () => t.destroy(),
    });
  }

  private updateTiledOccluders(delta: number): void {
    if (this.tiledOccluders.length === 0 || !this.playerRig) {
      this.playerIndoors = false;
      return;
    }
    const px = this.playerRig.x;
    const py = this.playerRig.y;
    const pHalfW = 14;
    const pHeight = 32;
    const lerp = Math.min(1, delta * 0.012);
    let anyIndoors = false;
    for (const occ of this.tiledOccluders) {
      let target = occ.baseAlpha;
      if (occ.isRoof) {
        // 屋顶/帐篷：玩家踏入室内矩形即完全掀开（alpha → 0），走出后平滑盖回
        const inside =
          px >= occ.left + 4 &&
          px <= occ.right - 4 &&
          py >= occ.top + 12 &&
          py <= occ.bottom - 2;
        if (inside) {
          target = 0;
          anyIndoors = true;
        }
      } else {
        // 普通建筑/树/车：玩家在物件北边且贴图重叠 → 半透明（0.38）
        const behind =
          py < occ.bottom - 2 &&
          px + pHalfW > occ.left &&
          px - pHalfW < occ.right &&
          py > occ.top &&
          py - pHeight < occ.bottom;
        if (behind) target = occ.baseAlpha * 0.38;
      }
      const cur = occ.image.alpha;
      if (Math.abs(target - cur) > 0.01) {
        occ.image.setAlpha(cur + (target - cur) * lerp);
      } else if (cur !== target) {
        occ.image.setAlpha(target);
      }
    }
    this.playerIndoors = anyIndoors;
  }

  private activePortals: {
    rect: TiledPortalRect;
    targetMapUrl: string;
    targetPortalName: string;
    trigger: 'touch' | 'interact';
    label: string;
  }[] = [];
  private portalTransitioning = false;
  private portalCooldownUntil = 0;
  private portalAction = '';
  private portalPromptText?: Phaser.GameObjects.Text;

  private updatePortals(time: number, interact = false): boolean {
    this.portalAction = '';
    if (this.portalTransitioning || this.activePortals.length === 0 || !this.playerRig) {
      if (this.portalPromptText) this.portalPromptText.setVisible(false);
      return false;
    }
    const px = this.playerRig.x;
    const py = this.playerRig.y;
    const pad = 16;
    let hovered: (typeof this.activePortals)[number] | null = null;

    for (const p of this.activePortals) {
      const r = p.rect;
      const inside = px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad;
      if (!inside) continue;
      if (p.trigger === 'touch' && time >= this.portalCooldownUntil) {
        this.triggerPortalTransition(p);
        return true;
      }
      hovered = p;
      break;
    }

    if (hovered) {
      const label = `[E] 前往 ${hovered.label}`;
      if (time >= this.portalCooldownUntil) this.portalAction = '前往' + hovered.label;
      if (!this.portalPromptText) {
        this.portalPromptText = this.add
          .text(0, 0, label, worldTextStyle('11px', '#e0f2fe', 2.5))
          .setOrigin(0.5)
          .setDepth(9980);
      }
      this.portalPromptText.setText(label).setPosition(hovered.rect.x + hovered.rect.w / 2, hovered.rect.y - 14)
        .setVisible(!this.useTouchAim && !this.sys.game.device.input.touch);
      if (time >= this.portalCooldownUntil && (interact || (this.keys?.E && Phaser.Input.Keyboard.JustDown(this.keys.E)))) {
        this.triggerPortalTransition(hovered);
        return true;
      }
    } else if (this.portalPromptText) {
      this.portalPromptText.setVisible(false);
    }
    return false;
  }

  private triggerPortalTransition(p: (typeof this.activePortals)[number]): void {
    if (this.portalTransitioning) return;
    this.portalTransitioning = true;
    this.portalPromptText?.setVisible(false);
    const cam = this.cameras.main;
    cam.fadeOut(220, 0, 0, 0);
    cam.once('camerafadeoutcomplete', () => {
      void loadTiledMap(p.targetMapUrl)
        .then((loaded) => {
          const def = STANDALONE_TILED_MAPS.find((m) => m.url === p.targetMapUrl) ?? {
            id: p.targetMapUrl.replace(/[^a-z0-9]+/gi, '_'),
            label: p.label,
            desc: '',
            url: p.targetMapUrl,
            cols: loaded.raw.width,
            rows: loaded.raw.height,
          };
          const nextDoc = buildMapDocumentFromTiled(def, loaded);
          this.registry.set('customMapDocument', nextDoc);
          this.registry.set('pendingPortalSpawnName', p.targetPortalName || '');
          this.registry.set('timeOfDay', this.timeOfDay);
          this.scene.restart();
        })
        .catch((err) => {
          console.warn('[RaidScene] 传送门加载目标地图失败:', err);
          this.portalTransitioning = false;
          cam.fadeIn(180, 0, 0, 0);
        });
    });
  }

  private loadCustomMap(doc: MapDocument): void {
    this.tiledOccluders = [];
    this.worldPropPickups = [];
    this.activeWorldPropId = '';
    this.worldPropBadge?.destroy();
    this.worldPropBadge = undefined;
    this.activePortals = [];
    this.portalTransitioning = false;
    this.portalCooldownUntil = this.time.now + 700;
    const mapW = doc.cols * doc.tileSize;
    const mapH = doc.rows * doc.tileSize;
    const ts = doc.tileSize;
    this.navGrid = new NavGrid(mapW, mapH, 32);
    this.physics.world.setBounds(0, 0, mapW, mapH);
    this.activeFactions = loadGlobalFactions();
    if (doc.factions && doc.factions.length > 0) {
      for (const df of doc.factions) {
        if (!this.activeFactions.some((f) => f.id === df.id)) {
          this.activeFactions.push({ ...df });
        }
      }
    }

    // 1. Ground tiles (AoE2 式层级边缘自动混合，按 16x16 区块烘焙到 CanvasTexture，兼容移动端并大幅减少 Draw Call)
    const getGroundKey = (nx: number, ny: number): string | undefined => {
      if (nx < 0 || ny < 0 || nx >= doc.cols || ny >= doc.rows) return undefined;
      return doc.ground[ny * doc.cols + nx] || 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22';
    };
    const getTileSource = (tKey: string): CanvasImageSource | null => {
      const k = this.textures.exists(tKey) ? tKey : 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22';
      return this.textures.exists(k) ? (this.textures.get(k).getSourceImage() as CanvasImageSource) : null;
    };
    const isMobileBake = this.scale.width < 920 || this.scale.height < 540 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const bakeScale = isMobileBake ? 0.5 : 1;
    const bakeCustomGroundChunks = () => {
      const chunkTiles = 16;
      for (let cr = 0; cr < doc.rows; cr += chunkTiles) {
        for (let cc = 0; cc < doc.cols; cc += chunkTiles) {
          const cw = Math.min(chunkTiles, doc.cols - cc);
          const ch = Math.min(chunkTiles, doc.rows - cr);
          const texKey = `__ground_chunk_${cr}_${cc}`;
          if (this.textures.exists(texKey)) this.textures.remove(texKey);
          const bw = Math.max(1, Math.round(cw * ts * bakeScale));
          const bh = Math.max(1, Math.round(ch * ts * bakeScale));
          const canvasTex = this.textures.createCanvas(texKey, bw, bh);
          if (!canvasTex) continue;
          const cctx = canvasTex.getContext();
          cctx.imageSmoothingEnabled = false;
          cctx.save();
          cctx.scale(bakeScale, bakeScale);
          cctx.translate(-cc * ts, -cr * ts);
          for (let r = cr; r < cr + ch; r++) {
            for (let c = cc; c < cc + cw; c++) {
              const rawKey = getGroundKey(c, r) ?? 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22';
              const { baseKey, rotDeg } = parseTileKey(rawKey);
              const img = getTileSource(baseKey);
              if (img) {
                drawRotatedImage(cctx, img, c * ts, r * ts, ts, rotDeg);
                drawTileBlendEdges(cctx, c, r, ts, rawKey, getGroundKey, getTileSource);
              }
            }
          }
          // 叠加世界级 256×256 无缝明暗/扬尘斑块（因为已 translate(-cc*ts, -cr*ts)，跨区块无缝对齐）
          drawMacroVariation(cctx, cc * ts, cr * ts, cw * ts, ch * ts);
          cctx.restore();
          canvasTex.refresh();
          this.add
            .image(cc * ts + (cw * ts) / 2, cr * ts + (ch * ts) / 2, texKey)
            .setDisplaySize(cw * ts, ch * ts)
            .setDepth(-100);
        }
      }
    };
    const meGroundKeys = doc.ground
      .map((raw) => (raw ? parseTileKey(raw).baseKey : ''))
      .filter(isModernExteriorsKey);
    if (doc.tiledBackdrop) {
      const backdropUrl = doc.tiledBackdrop;
      void loadTiledMap(backdropUrl)
        .then((loaded) => {
          if (this.raidEnded || !this.scene?.isActive()) return;
          const baseKey = '__tiled_backdrop_base';
          const fgKey = '__tiled_backdrop_fg';
          if (this.textures.exists(baseKey)) this.textures.remove(baseKey);
          if (this.textures.exists(fgKey)) this.textures.remove(fgKey);

          const baseTex = this.textures.createCanvas(baseKey, loaded.widthPx, loaded.heightPx);
          if (baseTex) {
            // 图块对象单独提取为 Y 排序精灵（支持人在屋前遮屋、人在屋后半透明）
            drawTiledMapToCanvas(baseTex.getContext(), loaded, 'base', { skipTileObjects: true });
            baseTex.refresh();
            this.add
              .image(loaded.widthPx / 2, loaded.heightPx / 2, baseKey)
              .setDisplaySize(loaded.widthPx, loaded.heightPx)
              .setDepth(-100);
          }

          // 做法 A：非前景对象层中的每个图块对象独立生成 Y 排序 Sprite + 靠近自动半透明
          const ySortObjs = extractTiledYSortObjects(loaded);
          ySortObjs.forEach((obj, idx) => {
            const objCanvas = renderTiledObjectToCanvas(loaded, obj);
            if (!objCanvas) return;
            const texKey = `__tiled_obj_${obj.id}_${idx}`;
            if (this.textures.exists(texKey)) this.textures.remove(texKey);
            const tex = this.textures.addCanvas(texKey, objCanvas);
            if (!tex) return;
            const depth = obj.isRoof ? loaded.heightPx + 100 + obj.bottomY * 0.01 : obj.bottomY;
            const img = this.add
              .image(obj.x + obj.width / 2, obj.bottomY, texKey)
              .setOrigin(0.5, 1)
              .setDisplaySize(obj.width, obj.height)
              .setAlpha(obj.opacity)
              .setDepth(depth);
            this.tiledOccluders.push({
              image: img,
              left: obj.x,
              right: obj.x + obj.width,
              top: obj.topY,
              bottom: obj.bottomY,
              baseAlpha: obj.opacity,
              isRoof: Boolean(obj.isRoof),
            });

            // 保留原图贴图，不再替换成 loot_bag 物资袋；空手靠近显示白框按 F 直拾
            const pickupDef = resolveTiledPickup(loaded, obj, `prop_tiled_${obj.gid}`);
            if (pickupDef) {
              const oKey = `__outline_tiled_prop_${obj.id}_${idx}`;
              if (this.textures.exists(oKey)) this.textures.remove(oKey);
              let outline: Phaser.GameObjects.Image | undefined;
              if (this.textures.addCanvas(oKey, this.createWhiteOutlineCanvas(objCanvas))) {
                outline = this.add
                  .image(obj.x + obj.width / 2, obj.bottomY + 1, oKey)
                  .setOrigin(0.5, 1)
                  .setDisplaySize(obj.width + 2, obj.height + 2)
                  .setDepth(depth + 0.05)
                  .setVisible(false);
              }
              this.worldPropPickups.push({
                id: `tiled_prop_${obj.id}_${idx}`,
                defId: pickupDef.id,
                name: pickupDef.name,
                x: obj.x + obj.width / 2,
                y: obj.bottomY,
                sprite: img,
                outline,
                collected: false,
              });
            }
          });

          const fgTex = this.textures.createCanvas(fgKey, loaded.widthPx, loaded.heightPx);
          if (fgTex) {
            drawTiledMapToCanvas(fgTex.getContext(), loaded, 'foreground', { skipTileObjects: true });
            fgTex.refresh();
            this.add
              .image(loaded.widthPx / 2, loaded.heightPx / 2, fgKey)
              .setDisplaySize(loaded.widthPx, loaded.heightPx)
              .setDepth(loaded.heightPx + 500);
          }

          // 解析跨图传送门（优先使用编辑器 portalLinks 下拉连线，兜底读 Tiled targetMap 属性）
          const portalRects = extractTiledPortals(loaded.raw);
          const pendingSpawn = String(this.registry.get('pendingPortalSpawnName') ?? '');
          if (pendingSpawn) {
            const match = portalRects.find((r) => r.name === pendingSpawn);
            if (match && this.playerRig) {
              this.playerRig.setPosition(match.x + match.w / 2, match.y + match.h / 2);
              this.portalCooldownUntil = this.time.now + 950;
            }
            this.registry.set('pendingPortalSpawnName', '');
          }
          for (const pr of portalRects) {
            const link = doc.portalLinks?.find((l) => l.portalName === pr.name);
            const targetMapUrl = link?.targetMapUrl || pr.targetMap || '';
            if (!targetMapUrl) continue;
            const targetPortalName = link?.targetPortalName || pr.targetSpawn || '';
            const trigger: 'touch' | 'interact' = link?.trigger ?? pr.trigger ?? 'interact';
            const targetDef = STANDALONE_TILED_MAPS.find((m) => m.url === targetMapUrl);
            this.activePortals.push({
              rect: pr,
              targetMapUrl,
              targetPortalName,
              trigger,
              label: targetDef?.label ?? pr.name,
            });
            // 可视化门框微光提示
            this.add
              .rectangle(pr.x + pr.w / 2, pr.y + pr.h / 2, pr.w, pr.h, 0x38bdf8, 0.16)
              .setStrokeStyle(1.5, 0x38bdf8, 0.65)
              .setDepth(pr.y + pr.h - 2);
          }
          this.cameras.main.fadeIn(220, 0, 0, 0);
        })
        .catch((err) => {
          console.warn('[RaidScene] 加载 Tiled 底图失败:', err);
          bakeCustomGroundChunks();
        });
    } else if (meGroundKeys.length > 0) {
      ensureModernExteriorTexturesLoaded(this, meGroundKeys, () => {
        if (!this.raidEnded && this.scene?.isActive()) bakeCustomGroundChunks();
      });
    } else {
      bakeCustomGroundChunks();
    }

    // 2. Player spawn
    const pSp = doc.spawns.find((s) => s.kind === 'player_spawn');
    this.playerSpawn = pSp ? { x: pSp.x, y: pSp.y } : { x: 256, y: Math.round(mapH / 2) };
    if (this.crystalLane) this.playerSpawn = this.crystalLane[this.laneSide].player;
    const opDef = getOperatorDef(this.selectedOperatorId);
    const useLimezuPlayer = opDef.sheetKey.startsWith('limezu_') || Boolean(doc.tiledBackdrop && this.textures.exists('limezu_scout_1'));
    this.playerRig = new CharacterRig(
      this,
      this.playerSpawn.x,
      this.playerSpawn.y,
      this.loadout,
      opDef.sheetKey.startsWith('limezu_') ? opDef.sheetKey : (useLimezuPlayer ? 'limezu_scout_1' : opDef.sheetKey),
      opDef.sheetKey.startsWith('limezu_') ? opDef.walkAnimKey : (useLimezuPlayer ? 'limezu_scout_1_walk_down' : opDef.walkAnimKey)
    );
    this.playerRig.setScale(useLimezuPlayer ? 1 : 0.72);
    this.createHeadAmmoWidgets();

    // 在 Tiled 小图示范中放置 1 个同风格 LimeZu 丧尸待机预览（不攻击，方便验收画风统一性）
    if (!this.crystalLane && useLimezuPlayer && this.textures.exists('limezu_zombie_1')) {
      if (!this.anims.exists('limezu_zombie_1_idle_down')) {
        this.anims.create({
          key: 'limezu_zombie_1_idle_down',
          frames: this.anims.generateFrameNumbers('limezu_zombie_1', { start: 42, end: 47 }),
          frameRate: 6,
          repeat: -1,
        });
      }
      const zx = Math.round(mapW * 0.34);
      const zy = Math.round(mapH * 0.62);
      this.add.ellipse(zx, zy + 4, 28, 10, 0x000000, 0.35).setDepth(zy - 1);
      this.add
        .sprite(zx, zy + 6, 'limezu_zombie_1', 3)
        .setOrigin(0.5, 0.92)
        .setScale(1.32)
        .setDepth(zy)
        .play('limezu_zombie_1_idle_down');
    }

    // 3. Extraction zones
    this.extractZones = doc.extracts.map((e) => ({ x: e.x, y: e.y, radius: e.radius, label: e.label }));
    for (const zone of this.extractZones) {
      const circle = this.add.circle(zone.x, zone.y, zone.radius, 0x2ecc71, 0.18).setDepth(-50);
      this.add.circle(zone.x, zone.y, zone.radius, 0x2ecc71, 0).setStrokeStyle(3, 0x2ecc71, 0.8).setDepth(-49);
      this.add
        .text(zone.x, zone.y - zone.radius - 16, `EXFIL // ${zone.label}`, worldTextStyle('12px', '#5ef29d', 2.5))
        .setOrigin(0.5)
        .setDepth(-48);
      this.tweens.add({ targets: circle, alpha: { from: 0.12, to: 0.32 }, duration: 1100, yoyo: true, repeat: -1 });
    }

    // 4. Seamless auto-tiled walls & interactive doors
    const wallGrid =
      doc.wallGrid && doc.wallGrid.length === doc.cols * doc.rows
        ? doc.wallGrid
        : rasterizeLegacyWallsToGrid(doc.walls, doc.cols, doc.rows, ts);
    this.buildSeamlessWallsFromGrid(wallGrid, doc.cols, doc.rows, ts, `custom_walls_${doc.id}_${Date.now()}`);
    for (const d of doc.doors) {
      this.navGrid.markDoorClearance(d.x, d.y, d.side, 96, 96);
      const orient: 'h' | 'v' = d.side === 'left' || d.side === 'right' ? 'v' : 'h';
      this.spawnDoor(d.x, d.y, d.doorKind ?? 'wood', orient, false, d.doorWidth ?? 2);
    }

    // 5. Props (lazy-load any Modern Exteriors static/animated textures on demand)
    const placeCustomProps = () => {
      const parents = new Map(doc.props.map(p => [p.id, p]));
      for (const p of doc.props) {
        if (!this.textures.exists(p.key)) continue;
        const parent = p.attachedTo && parents.get(p.attachedTo);
        if (parent && this.textures.exists(parent.key)) {
          const animated = isModernExteriorsAnimKey(p.key);
          const sprite = this.add.sprite(p.x, p.y, p.key, animated ? 0 : undefined);
          const frame = this.textures.getFrame(parent.key, isModernExteriorsAnimKey(parent.key) ? 0 : undefined);
          sprite.setDepth(parent.y + frame.realHeight / 2 + 0.001);
          if (animated && this.anims.exists(p.key)) sprite.play(p.key);
          continue;
        }
        if (isModernExteriorsAnimKey(p.key)) {
          const spr = this.add.sprite(p.x, p.y, p.key, 0);
          spr.setDepth(p.isGround ? -15 : p.y + spr.displayHeight / 2);
          if (this.anims.exists(p.key)) spr.play(p.key);
          continue;
        }
        if (p.isGround) {
          this.addGroundProp(p.x, p.y, p.key);
        } else if (p.ignoreCollision) {
          // 物件原有碰撞体积已被空气墙工具禁用：只渲染画面，不添加碰撞与寻路阻挡
          const pImg = this.add.image(p.x, p.y, p.key);
          pImg.setDepth(p.y + pImg.displayHeight / 2);
        } else {
          this.addObstacleProp(p.x, p.y, p.key, p.hitboxW || undefined, p.hitboxH || undefined);
          if (!p.isLowCover && p.hitboxW > 0 && p.hitboxH > 0) {
            this.navGrid.markBlockedRect(p.x - p.hitboxW / 2, p.y - p.hitboxH / 2, p.x + p.hitboxW / 2, p.y + p.hitboxH / 2);
          }
        }
      }
    };
    const meDocKeys = doc.props.map((p) => p.key).filter((k) => isModernExteriorsKey(k) || isModernExteriorsAnimKey(k));
    if (meDocKeys.length > 0) {
      ensureModernExteriorTexturesLoaded(this, meDocKeys, () => {
        if (!this.raidEnded && this.scene?.isActive()) placeCustomProps();
      });
    } else {
      placeCustomProps();
    }

    // 5.5 Invisible air-wall colliders (solid = blocks movement + bullets + pathfinding; moveOnly = blocks movement only)
    for (const col of doc.colliders ?? []) {
      const cw = Math.max(8, col.w);
      const ch = Math.max(8, col.h);
      const cx = col.x + cw / 2;
      const cy = col.y + ch / 2;
      const zone = this.add.zone(cx, cy, cw, ch);
      this.physics.add.existing(zone, true);
      zone.setData('isAirWall', true);
      if (col.blockBullets) {
        this.obstacles.add(zone);
        this.navGrid.markBlockedRect(col.x, col.y, col.x + cw, col.y + ch);
      } else {
        zone.setData('ignoreBullets', true);
        this.lowObstacles.add(zone);
      }
    }

    // 6. Containers
    doc.containers.forEach((c, idx) => {
      const rawTexKey = c.textureKey && this.textures.exists(c.textureKey) ? c.textureKey : `container_${c.kind}`;
      const texKey = this.textures.exists(rawTexKey) ? rawTexKey : 'loot_bag';
      const sprite = this.physics.add.staticImage(c.x, c.y, texKey);
      sprite.setData('missionContainer', c.id);
      if (texKey.startsWith('container_')) {
        sprite.setScale(0.56).refreshBody();
      }
      sprite.setDepth(c.y + sprite.displayHeight / 2);
      this.physics.add.collider(this.playerRig, sprite);
      this.containers.push({
        sprite,
        data: {
          id: `custom_crate_${idx}`,
          kind: c.kind,
          name: c.name,
          searched: false,
          items: rollContainerLoot(c.kind),
        },
      });
    });

    // 7. Enemy spawns
    const eventSpawnIds = new Set<string>();
    for (const s of doc.spawns) {
      if (s.kind !== 'player_spawn' && !eventSpawnIds.has(s.id)) {
        this.pendingCompoundGuards.push({ x: s.x, y: s.y, rank: s.kind, custom: s });
      }
    }

    this.pathfinder = new GridPathfinder(mapW, mapH, 64);
    this.pathfinder.buildFromObstacles(this.obstacles);
  }

  private updateTargetEnemyLock(): void {
    const pointer = this.input.activePointer;
    if (pointer.rightButtonDown()) {
      const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      let best: EnemyEntity | null = null;
      let bestDist = 76;
      for (const e of this.enemies) {
        if (!e || !e.sprite?.active || e.hp <= 0) continue;
        const d = Phaser.Math.Distance.Between(worldPt.x, worldPt.y, e.sprite.x, e.sprite.y);
        if (d < bestDist) {
          bestDist = d;
          best = e;
        }
      }
      if (best) {
        this.lockedEnemy = best;
      }
    }

    if (
      this.lockedEnemy &&
      (!this.lockedEnemy.sprite?.active ||
        this.lockedEnemy.hp <= 0 ||
        !this.enemies.includes(this.lockedEnemy))
    ) {
      this.lockedEnemy = null;
    }

    if (!this.lockedEnemy) {
      if (this.lastTargetKey !== '') {
        this.lastTargetKey = '';
        eventBus.emit('target:update', null);
      }
      return;
    }

    const e = this.lockedEnemy;
    const isMilitiaPipe = e.rank === 'militia_pipe';
    const isMilitiaBat = e.rank === 'militia_bat';
    const isHeavyGunner = e.rank === 'heavy_gunner';
    const isSniper = e.rank === 'sniper';
    const isShield = e.rank === 'shield';
    const isChief = e.rank === 'raider_chief';
    const isZombie = e.rank === 'zombie';
    const isLpcZombie = e.rank === 'lpc_zombie';
    const isPyro = e.rank === 'pyro';
    const isWebSpider = e.rank === 'web_spider';
    const isJumpSpider = e.rank === 'jump_spider';
    const bestiaryTargetDef = getBestiaryEnemyDef(e.rank);
    const rawName =
      bestiaryTargetDef
        ? `${bestiaryTargetDef.label}${bestiaryTargetDef.role === 'boss' ? ' [Boss]' : bestiaryTargetDef.role === 'elite' ? ' [精英]' : ''}`
        : e.rank === 'boss'
        ? '首领·铁砧'
        : isChief
          ? '装甲掠夺者首领'
          : isLpcZombie
            ? '腐尸行者'
          : isPyro
            ? '纵火狂'
            : isWebSpider
              ? '织网蛛'
              : isJumpSpider
                ? '跳蛛精英'
                : isZombie
            ? e.zombieStage === 2
              ? '爬行丧尸'
              : e.zombieStage === 1
                ? '断臂丧尸'
                : '丧尸'
            : isHeavyGunner
              ? '重机枪兵'
              : isSniper
                ? '狙击手'
                : isShield
                  ? '盾牌兵'
                  : e.rank === 'mercenary'
                    ? '精英佣兵'
                    : e.rank === 'smuggler'
                      ? '走私客'
                      : isMilitiaPipe
                        ? '民兵·钢管'
                        : isMilitiaBat
                          ? '民兵·狼牙棒'
                          : '拾荒者';
    const avatarSrc = bestiaryTargetDef
      ? `/assets/sprites/bestiary/${bestiaryTargetDef.fileName}`
      : isLpcZombie
        ? '/assets/sprites/lpc_zombie_preview.png'
        : '/assets/characters/limezu/stand_scout_1.png';
    const armor = Math.max(0, Math.round(e.armorState.currentDurability));
    const maxArmor = Math.max(0, Math.round(e.armorState.maxDurability));
    const hp = Math.max(0, Math.round(e.hp));
    const maxHp = Math.max(1, Math.round(e.maxHp));
    const key = `${rawName}|${e.armorState.tier}|${armor}|${maxArmor}|${hp}|${maxHp}|${e.affixes.join(',')}`;
    if (key === this.lastTargetKey) return;
    this.lastTargetKey = key;

    eventBus.emit('target:update', {
      name: rawName,
      level: e.armorState.tier,
      avatarSrc,
      isSheet: !(isHeavyGunner || isSniper || isShield || isChief),
      tint:
        e.rank === 'boss'
          ? '#ffb86c'
          : e.rank === 'mercenary'
            ? '#9bc4ff'
            : e.rank === 'smuggler'
              ? '#f3c64f'
              : undefined,
      affixes: e.affixes.map((aid) => ({
        label: ENEMY_AFFIX_DEFS[aid]?.label ?? aid,
        color: ENEMY_AFFIX_DEFS[aid]?.colorHex ?? '#d8dee6',
      })),
      armorLevel: e.armorState.tier,
      armor,
      maxArmor,
      hp,
      maxHp,
    });
  }

  private updateAimRangeLine(aimAngle: number): void {
    if (!this.playerRig) return;
    if (!this.aimRangeGfx) {
      this.aimRangeGfx = this.add.graphics().setDepth(8800);
    }
    const g = this.aimRangeGfx;
    g.clear();

    if (this.raidEnded || this.weaponHolstered || !this.loadout.weapon || this.usingKnife) return;
    const ballistics = this.getActiveWeaponBallistics();
    if (!ballistics) return;

    const pointer = this.input.activePointer;
    const isAiming = pointer.rightButtonDown() || this.touchAdsActive;
    const pxPerM = RAID_COMBAT_CONFIG.pxPerMeter;
    const falloffPx = Math.max(0, ballistics.falloffStartM * pxPerM);
    const maxRangePx = Math.max(0, ballistics.maxRangeM * pxPerM);
    if (maxRangePx <= 30) return;

    const muzzle = this.playerRig.getMuzzleWorldPosition(aimAngle);
    const ox = muzzle.x;
    const oy = muzzle.y;
    const cos = Math.cos(aimAngle);
    const sin = Math.sin(aimAngle);

    // 保留 3px 枪口间距，让枪口火焰更清晰突出
    const startDist = 3;
    const dashLen = 12;
    const gapLen = 9;
    const step = dashLen + gapLen;

    const effectiveAlpha = isAiming ? 0.68 : 0.46;
    const tailAlpha = isAiming ? 0.38 : 0.24;
    const effectiveWidth = isAiming ? 2.6 : 2.1;
    const tailWidth = isAiming ? 1.8 : 1.5;

    for (let d = startDist; d < maxRangePx; d += step) {
      const segEnd = Math.min(d + dashLen, maxRangePx);
      const inEffective = d < falloffPx;
      g.lineStyle(
        inEffective ? effectiveWidth : tailWidth,
        inEffective ? 0xfbbf24 : 0x38bdf8,
        inEffective ? effectiveAlpha : tailAlpha
      );
      g.beginPath();
      g.moveTo(ox + cos * d, oy + sin * d);
      g.lineTo(ox + cos * segEnd, oy + sin * segEnd);
      g.strokePath();
    }

    // 有效射程衰减分界刻度
    const px = -sin;
    const py = cos;
    if (falloffPx > startDist && falloffPx < maxRangePx) {
      const fx = ox + cos * falloffPx;
      const fy = oy + sin * falloffPx;
      g.lineStyle(2, 0xfbbf24, Math.min(0.9, effectiveAlpha + 0.18));
      g.beginPath();
      g.moveTo(fx - px * 6, fy - py * 6);
      g.lineTo(fx + px * 6, fy + py * 6);
      g.strokePath();
    }

    // 最大射程末端刻度与瞄准点
    const ex = ox + cos * maxRangePx;
    const ey = oy + sin * maxRangePx;
    g.lineStyle(2, 0x38bdf8, Math.min(0.85, tailAlpha + 0.25));
    g.beginPath();
    g.moveTo(ex - px * 6, ey - py * 6);
    g.lineTo(ex + px * 6, ey + py * 6);
    g.strokePath();
    g.fillStyle(0xfbbf24, effectiveAlpha);
    g.fillCircle(ex, ey, 2.5);
  }

  private updateHeadVitalsBar(): void {
    if (!this.headVitalsGfx || !this.playerRig) return;
    this.headVitalsGfx.clear();

    const w = 34;
    const left = Math.round(this.playerRig.x - w / 2);
    const armY = Math.round(this.playerRig.y - 60);
    const hpY = armY + 4;

    const maxArm = this.getPlayerArmorMax();
    const curArm = this.getPlayerArmorCurrent();
    const armRatio = maxArm > 0 ? Phaser.Math.Clamp(curArm / maxArm, 0, 1) : 0;
    const hpRatio = this.maxHp > 0 ? Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1) : 0;

    // 外框底（护甲 3px + 间距 1px + 血量 4px）
    this.headVitalsGfx.fillStyle(0x090d11, 0.88);
    this.headVitalsGfx.fillRect(left - 1, armY - 1, w + 2, 10);

    // 护甲细条
    if (maxArm > 0) {
      this.headVitalsGfx.fillStyle(curArm <= 0 ? 0x450a0a : 0x162230, 0.95);
      this.headVitalsGfx.fillRect(left, armY, w, 3);
      if (armRatio > 0) {
        this.headVitalsGfx.fillStyle(0x38bdf8, 1);
        this.headVitalsGfx.fillRect(left, armY, Math.max(1, Math.round(w * armRatio)), 3);
      }
    } else {
      this.headVitalsGfx.fillStyle(0x1b2330, 0.65);
      this.headVitalsGfx.fillRect(left, armY, w, 3);
    }

    // 血量细条
    this.headVitalsGfx.fillStyle(0x161b22, 0.95);
    this.headVitalsGfx.fillRect(left, hpY, w, 4);
    if (hpRatio > 0) {
      const hpCol = hpRatio <= 0.33 ? 0xef4444 : hpRatio <= 0.6 ? 0xf59e0b : 0x22c55e;
      this.headVitalsGfx.fillStyle(hpCol, 1);
      this.headVitalsGfx.fillRect(left, hpY, Math.max(1, Math.round(w * hpRatio)), 4);
    }
  }

  private updateHeadAmmoUi(): void {
    this.updateHeadVitalsBar();
    if (!this.headAmmoText || !this.headReloadRing || !this.playerRig) return;

    // 紧贴角色脚下（世界坐标跟随角色，避免地图边缘/镜头偏移时错位到屏幕中央）
    const hx = this.playerRig.x;
    const hy = this.playerRig.y + 30;
    const ballistics = !this.usingKnife ? this.getActiveWeaponBallistics() : null;

    if (!ballistics) {
      this.headAmmoText.setVisible(false);
      this.headReloadRing.clear();
      return;
    }

    this.headAmmoText.setVisible(true);
    this.headAmmoText.setPosition(Math.round(hx), Math.round(hy));

    const tierColorMap: Record<number, string> = {
      1: '#f8fafc',
      2: '#4ade80',
      3: '#60a5fa',
      4: '#c084fc',
      5: '#facc15',
      6: '#f87171',
    };
    const tierHex = tierColorMap[Math.max(1, Math.min(6, Math.round(this.ammoLevel)))] ?? '#f8fafc';

    if (ballistics.infiniteAmmo) {
      if (this.lastHeadAmmoStr !== '∞') {
        this.lastHeadAmmoStr = '∞';
        this.headAmmoText.setText('∞');
      }
      if (this.lastHeadAmmoColor !== tierHex) {
        this.lastHeadAmmoColor = tierHex;
        this.headAmmoText.setColor(tierHex);
      }
      this.headReloadRing.clear();
      return;
    }

    const ammoStr = `${this.ammoInMag} / ${this.reserveAmmo}`;
    if (this.lastHeadAmmoStr !== ammoStr) {
      this.lastHeadAmmoStr = ammoStr;
      this.headAmmoText.setText(ammoStr);
    }

    if (this.isReloading && this.reloadTimer) {
      const progress = Phaser.Math.Clamp(this.reloadTimer.getProgress(), 0, 1);
      this.playerRig.setReloadProgress(progress);
      if (this.lastHeadAmmoColor !== '#ff9f40') {
        this.lastHeadAmmoColor = '#ff9f40';
        this.headAmmoText.setColor('#ff9f40');
      }

      // 脚下紧凑换弹横条（38×5px）
      const bw = 38;
      const bh = 5;
      const left = Math.round(this.playerRig.x - bw / 2);
      const top = Math.round(this.playerRig.y + 18);
      this.headReloadRing.clear();
      this.headReloadRing.setDepth(9200);
      this.headReloadRing.fillStyle(0x090d11, 0.85);
      this.headReloadRing.fillRect(left - 1, top - 1, bw + 2, bh + 2);
      this.headReloadRing.fillStyle(0x1f2937, 0.9);
      this.headReloadRing.fillRect(left, top, bw, bh);
      this.headReloadRing.fillStyle(0xf3c64f, 1);
      this.headReloadRing.fillRect(left, top, Math.max(2, Math.round(bw * progress)), bh);
    } else {
      this.playerRig.setReloadProgress(-1);
      this.headReloadRing.clear();
      const col = this.ammoInMag === 0 ? '#ff4d4f' : tierHex;
      if (this.lastHeadAmmoColor !== col) {
        this.lastHeadAmmoColor = col;
        this.headAmmoText.setColor(col);
      }
    }
  }

  private initPlayerArmorStates(loadout: EquipmentLoadout): void {
    if (loadout.head) {
      const def = getItemDef(loadout.head);
      const tier = (def.armorLevel ?? 1) as GearTier;
      this.headArmorState = loadout.headArmor
        ? { ...loadout.headArmor }
        : createArmorState(tier);
    } else {
      this.headArmorState = null;
    }
    if (loadout.body) {
      const def = getItemDef(loadout.body);
      const tier = (def.armorLevel ?? 1) as GearTier;
      this.bodyArmorState = loadout.bodyArmor
        ? { ...loadout.bodyArmor }
        : createArmorState(tier);
    } else {
      this.bodyArmorState = null;
    }
  }

  private getActiveWeaponBallistics(): EffectiveWeaponBallistics | null {
    const weaponId = this.loadout.weapon;
    if (!weaponId) return null;
    const bKey = getItemDef(weaponId).weaponStats?.ballisticsKey;
    if (!bKey) return null;
    const base = WEAPON_BALLISTICS[bKey];
    if (!base) return null;
    const effective = applyUpgradesToBallistics(
      bKey,
      base,
      this.loadout.weaponUpgrade,
      this.loadout.weaponAffixes
    );
    const multiplier = this.catastrophe?.damageMultiplier ?? 1;
    return {
      ...effective,
      damage: effective.damage * multiplier,
      ...(effective.pelletDamage !== undefined ? { pelletDamage: effective.pelletDamage * multiplier } : {}),
    };
  }

  private getPlayerArmorCurrent(): number {
    return (
      (this.headArmorState?.currentDurability ?? 0) +
      (this.bodyArmorState?.currentDurability ?? 0)
    );
  }

  private getPlayerArmorMax(): number {
    return (
      (this.headArmorState?.maxDurability ?? 0) +
      (this.bodyArmorState?.maxDurability ?? 0)
    );
  }

  private getPlayerArmorLevel(): number {
    return Math.max(this.headArmorState?.tier ?? 0, this.bodyArmorState?.tier ?? 0);
  }

  private reserveRect(cx: number, cy: number, w: number, h: number): void {
    this.occupiedRects.push({ x: cx - w / 2, y: cy - h / 2, w, h });
  }

  private isAreaFree(cx: number, cy: number, w: number, h: number, pad = 16): boolean {
    const rx = cx - w / 2 - pad;
    const ry = cy - h / 2 - pad;
    const rw = w + pad * 2;
    const rh = h + pad * 2;
    if (rx < 48 || ry < 48 || rx + rw > WORLD_W - 48 || ry + rh > WORLD_H - 48) {
      return false;
    }
    for (const r of this.occupiedRects) {
      if (rx < r.x + r.w && rx + rw > r.x && ry < r.y + r.h && ry + rh > r.y) {
        return false;
      }
    }
    return true;
  }

  private createExtractionZones(): void {
    const candidates: { x: number; y: number; label: string }[] = [
      { x: WORLD_W - 200, y: Phaser.Math.Between(260, 440), label: '东北铁门撤离点' },
      { x: WORLD_W - 200, y: Phaser.Math.Between(WORLD_H - 440, WORLD_H - 260), label: '东南货运撤离点' },
      { x: this.roadX2, y: 190, label: '北境公路哨卡撤离点' },
      { x: this.roadX1, y: WORLD_H - 190, label: '南岸废墟撤离点' },
      { x: WORLD_W - 200, y: this.roadY1, label: '东区北高速撤离点' },
      { x: WORLD_W - 200, y: this.roadY2, label: '东区南高速撤离点' },
      { x: this.roadX2, y: WORLD_H - 190, label: '南境铁路货运撤离点' },
    ];
    Phaser.Utils.Array.Shuffle(candidates);

    const picked: { x: number; y: number; label: string }[] = [];
    for (const c of candidates) {
      const farFromSpawn = Phaser.Math.Distance.Between(c.x, c.y, this.playerSpawn.x, this.playerSpawn.y) > 2400;
      if (farFromSpawn) {
        picked.push(c);
        break;
      }
    }
    if (picked.length === 0 && candidates.length > 0) {
      picked.push(candidates[0]);
    }

    this.extractZones = picked.map((p) => ({ x: p.x, y: p.y, radius: 110, label: p.label }));

    for (const zone of this.extractZones) {
      this.reserveRect(zone.x, zone.y, 260, 260);
      const circle = this.add.circle(zone.x, zone.y, zone.radius, 0x2ecc71, 0.18).setDepth(-50);
      this.add.circle(zone.x, zone.y, zone.radius, 0x2ecc71, 0).setStrokeStyle(3, 0x2ecc71, 0.8).setDepth(-49);
      this.add
        .text(zone.x, zone.y - zone.radius - 16, `EXFIL // ${zone.label}`, worldTextStyle('12px', '#5ef29d', 2.5))
        .setOrigin(0.5)
        .setDepth(-48);

      this.tweens.add({
        targets: circle,
        alpha: { from: 0.12, to: 0.32 },
        duration: 1100,
        yoyo: true,
        repeat: -1,
      });
    }
  }

  private buildSeamlessWallsFromGrid(
    wallGrid: number[],
    cols: number,
    rows: number,
    ts: number,
    texKey: string
  ): void {
    const hasWall = wallGrid.some((v) => v > 0);
    if (!hasWall) return;
    const mapW = cols * ts;
    const mapH = rows * ts;
    const canvasTex = this.textures.createCanvas(texKey, mapW, mapH);
    this.wallCanvasTex = canvasTex;
    this.activeWallGrid = wallGrid;
    this.activeWallCols = cols;
    this.activeWallRows = rows;
    this.activeWallTs = ts;
    if (canvasTex) {
      const ctx = canvasTex.getContext();
      drawSeamlessWallGrid(ctx, wallGrid, cols, rows, ts);
      canvasTex.refresh();
      for (let gy = 0; gy < rows; gy++) {
        let hasWall = false;
        const rowBase = gy * cols;
        for (let gx = 0; gx < cols; gx++) {
          if ((wallGrid[rowBase + gx] ?? 0) > 0) {
            hasWall = true;
            break;
          }
        }
        if (hasWall) {
          const STRIP_H = 16;
          const rowTop = gy * ts;
          for (let off = 0; off < ts; off += STRIP_H) {
            const sy = rowTop + off;
            const sh = Math.min(STRIP_H, ts - off);
            this.add
              .image(0, 0, texKey)
              .setOrigin(0, 0)
              .setCrop(0, sy, mapW, sh)
              .setDepth(sy + sh);
          }
        }
      }
    }

    // 1 = stone (merged), 3 = iron (merged)
    for (const matType of [1, 3] as const) {
      const merged = mergeWallRects(wallGrid, cols, rows, ts, matType);
      for (const r of merged) {
        const zone = this.add.zone(r.x + r.w / 2, r.y + r.h / 2, r.w, r.h);
        this.physics.add.existing(zone, true);
        const body = zone.body as Phaser.Physics.Arcade.StaticBody;
        body.setSize(r.w, r.h);
        zone.setData('material', matType === 3 ? 'metal' : 'concrete');
        this.obstacles.add(zone);
        this.navGrid.markBlockedRect(r.x, r.y, r.x + r.w, r.y + r.h);
      }
    }

    // 2 = wood (individual destructible 64x64 cells so players can breach holes!)
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        if ((wallGrid[gy * cols + gx] ?? 0) !== 2) continue;
        const x = gx * ts;
        const y = gy * ts;
        const zone = this.add.zone(x + ts / 2, y + ts / 2, ts, ts);
        this.physics.add.existing(zone, true);
        const body = zone.body as Phaser.Physics.Arcade.StaticBody;
        body.setSize(ts, ts);
        zone.setData('material', 'wood');
        zone.setData('woodWallHp', 90);
        zone.setData('woodWallCell', { gx, gy });
        this.obstacles.add(zone);
        this.navGrid.markBlockedRect(x, y, x + ts, y + ts);
      }
    }
  }

  private spawnDoor(
    x: number,
    y: number,
    kind: 'wood' | 'iron',
    orientation: 'h' | 'v',
    isOpen = false,
    width: 1 | 2 = 2
  ): WorldDoor {
    const isH = orientation === 'h';
    const len = width * 64;
    const cw = isH ? len : 28;
    const ch = isH ? 28 : len;

    // Grounded threshold plate under the doorway
    const threshold = this.add
      .image(x, y, `door_threshold_${orientation}_${width}`)
      .setDepth(-88);

    // Invisible static physics collider (toggled immediately when door opens/closes)
    const collider = this.add.zone(x, y, cw, ch);
    this.physics.add.existing(collider, true);
    const body = collider.body as Phaser.Physics.Arcade.StaticBody;
    body.setSize(cw, ch);
    body.enable = !isOpen;
    collider.setData('material', kind === 'iron' ? 'metal' : 'wood');
    if (kind === 'wood') {
      collider.setData('woodDoorRef', null);
    }
    this.obstacles.add(collider);

    let leafA: Phaser.GameObjects.Image;
    let leafB: Phaser.GameObjects.Image | null = null;
    if (width === 2) {
      if (isH) {
        leafA = this.add.image(x - 32, y, `door_${kind}_h_a`).setDepth(y + 4);
        leafB = this.add.image(x + 32, y, `door_${kind}_h_b`).setDepth(y + 4);
      } else {
        leafA = this.add.image(x, y - 32, `door_${kind}_v_a`).setDepth(y + 4);
        leafB = this.add.image(x, y + 32, `door_${kind}_v_b`).setDepth(y + 4);
      }
    } else {
      leafA = this.add.image(x, y, `door_${kind}_${orientation}_a`).setDepth(y + 4);
    }

    const maxHp = kind === 'wood' ? 75 : 999999;
    const door: WorldDoor = {
      id: `door_${this.doors.length}`,
      collider,
      threshold,
      leafA,
      leafB,
      kind,
      orientation,
      width,
      hp: maxHp,
      maxHp,
      isOpen,
      x,
      y,
    };
    if (kind === 'wood') {
      collider.setData('woodDoorRef', door);
    }
    if (isOpen) {
      this.applyDoorLeafInstant(door, true);
    }
    this.doors.push(door);
    return door;
  }

  private applyDoorLeafInstant(door: WorldDoor, open: boolean): void {
    const isH = door.orientation === 'h';
    if (door.width === 2 && door.leafB) {
      const closedOff = 32;
      const openOff = 60;
      const off = open ? openOff : closedOff;
      const scale = open ? 0.28 : 1;
      door.leafA.setPosition(isH ? door.x - off : door.x, isH ? door.y : door.y - off);
      door.leafB.setPosition(isH ? door.x + off : door.x, isH ? door.y : door.y + off);
      door.leafA.setScale(isH ? scale : 1, isH ? 1 : scale);
      door.leafB.setScale(isH ? scale : 1, isH ? 1 : scale);
    } else {
      const off = open ? 28 : 0;
      const scale = open ? 0.28 : 1;
      door.leafA.setPosition(isH ? door.x - off : door.x, isH ? door.y : door.y - off);
      door.leafA.setScale(isH ? scale : 1, isH ? 1 : scale);
    }
  }

  private setDoorOpen(door: WorldDoor, open: boolean, fromNetwork = false): void {
    if (door.isOpen === open) return;
    door.isOpen = open;
    if (!fromNetwork) {
      const mp = useMultiplayerStore();
      if (mp.isMultiplayerRaid) {
        mp.sendWs('raid:door_toggle', { doorId: door.id, isOpen: open });
      }
    }
    const body = door.collider.body as Phaser.Physics.Arcade.StaticBody | undefined;
    if (body) {
      body.enable = !open;
    }

    this.tweens.killTweensOf(door.leafA);
    if (door.leafB) this.tweens.killTweensOf(door.leafB);

    const isH = door.orientation === 'h';
    const dur = door.kind === 'iron' ? 250 : 200;
    const ease = open ? 'Cubic.easeOut' : 'Cubic.easeInOut';

    if (door.width === 2 && door.leafB) {
      const off = open ? 60 : 32;
      const scale = open ? 0.28 : 1;
      this.tweens.add({
        targets: door.leafA,
        x: isH ? door.x - off : door.x,
        y: isH ? door.y : door.y - off,
        scaleX: isH ? scale : 1,
        scaleY: isH ? 1 : scale,
        alpha: open ? 0.85 : 1,
        duration: dur,
        ease,
      });
      this.tweens.add({
        targets: door.leafB,
        x: isH ? door.x + off : door.x,
        y: isH ? door.y : door.y + off,
        scaleX: isH ? scale : 1,
        scaleY: isH ? 1 : scale,
        alpha: open ? 0.85 : 1,
        duration: dur,
        ease,
      });
    } else {
      const off = open ? 28 : 0;
      const scale = open ? 0.28 : 1;
      this.tweens.add({
        targets: door.leafA,
        x: isH ? door.x - off : door.x,
        y: isH ? door.y : door.y - off,
        scaleX: isH ? scale : 1,
        scaleY: isH ? 1 : scale,
        alpha: open ? 0.85 : 1,
        duration: dur,
        ease,
      });
    }

    soundEngine.playCoverImpact(door.kind === 'iron' ? 'metal' : 'wood');
    if (door.kind === 'iron') {
      this.cameras.main.shake(55, 0.0022);
      for (let i = 0; i < 4; i++) {
        const puff = this.add
          .circle(
            door.x + Phaser.Math.Between(-24, 24),
            door.y + Phaser.Math.Between(-8, 8),
            Phaser.Math.Between(3, 6),
            0x9aa5b1,
            0.35
          )
          .setDepth(door.y + 6);
        this.tweens.add({
          targets: puff,
          y: puff.y - 12,
          scale: 1.8,
          alpha: 0,
          duration: 280,
          onComplete: () => puff.destroy(),
        });
      }
    }
  }

  private getNearestDoor(maxDist = 92): WorldDoor | null {
    let best: WorldDoor | null = null;
    let bestDist = maxDist;
    for (const d of this.doors) {
      const dist = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, d.x, d.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = d;
      }
    }
    return best;
  }

  private buildWastelandTerrain(): void {
    const ts = 64;
    const cols = Math.ceil(WORLD_W / ts);
    const rows = Math.ceil(WORLD_H / ts);
    const ground = new Array<string>(cols * rows).fill('me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22');

    // Deterministic PRNG so terrain stays consistent across teammates in multiplayer
    let seed = 0x51a7c3d9;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const randInt = (min: number, max: number): number =>
      min + Math.floor(rand() * (max - min + 1));

    // Organic elliptical wasteland patches (dry dirt, cracked desert, grass, gravel, scorched earth)
    const patchDefs: { key: string; count: number; rxMin: number; rxMax: number; ryMin: number; ryMax: number }[] = [
      { key: 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_2_21', count: 26, rxMin: 4, rxMax: 9, ryMin: 3, ryMax: 7 },
      { key: 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_3_22', count: 16, rxMin: 3, rxMax: 8, ryMin: 3, ryMax: 6 },
      { key: 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_4_22', count: 22, rxMin: 3, rxMax: 8, ryMin: 2, ryMax: 6 },
      { key: 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22', count: 16, rxMin: 2, rxMax: 6, ryMin: 2, ryMax: 5 },
      { key: 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_21', count: 18, rxMin: 3, rxMax: 7, ryMin: 2, ryMax: 5 },
      { key: 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_21', count: 8, rxMin: 2, rxMax: 4, ryMin: 2, ryMax: 3 },
    ];
    for (const def of patchDefs) {
      for (let i = 0; i < def.count; i++) {
        const cx = randInt(3, cols - 4);
        const cy = randInt(3, rows - 4);
        const rx = randInt(def.rxMin, def.rxMax);
        const ry = randInt(def.ryMin, def.ryMax);
        const rMinX = Math.max(0, cx - rx - 1);
        const rMaxX = Math.min(cols - 1, cx + rx + 1);
        const rMinY = Math.max(0, cy - ry - 1);
        const rMaxY = Math.min(rows - 1, cy + ry + 1);
        for (let gy = rMinY; gy <= rMaxY; gy++) {
          for (let gx = rMinX; gx <= rMaxX; gx++) {
            const dx = (gx - cx) / rx;
            const dy = (gy - cy) / ry;
            // Subtle organic edge wobble
            const wobble = Math.sin(gx * 0.9 + i * 1.7) * 0.14 + Math.cos(gy * 1.1 - i * 1.3) * 0.14;
            if (dx * dx + dy * dy <= 1.0 + wobble) {
              ground[gy * cols + gx] = def.key;
            }
          }
        }
      }
    }

    // Concrete pads under extraction zones (participates in AoE2 blend + auto-curb)
    for (const zone of this.extractZones) {
      const x0 = Math.max(0, Math.floor((zone.x - 170) / ts));
      const x1 = Math.min(cols - 1, Math.floor((zone.x + 170) / ts));
      const y0 = Math.max(0, Math.floor((zone.y - 150) / ts));
      const y1 = Math.min(rows - 1, Math.floor((zone.y + 150) / ts));
      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          ground[gy * cols + gx] = 'me__city_terrains__ME_Singles_City_Terrains_32x32_Sidewalk_1_9';
        }
      }
    }

    // 2x2 Logical Highway Grid baked into ground grid (asphalt blends cleanly with dirt & concrete auto-curbs)
    for (const ry of [this.roadY1, this.roadY2]) {
      const rowTop = Math.max(0, Math.round((ry - 64) / ts));
      const rowBot = Math.min(rows - 1, rowTop + 1);
      for (let gx = 0; gx < cols; gx++) {
        ground[rowTop * cols + gx] = 'me__city_terrains__ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_24';
        ground[rowBot * cols + gx] = 'me__city_terrains__ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_24';
      }
      this.reserveRect(WORLD_W / 2, ry, WORLD_W, 200);
    }
    for (const rx of [this.roadX1, this.roadX2]) {
      const colLeft = Math.max(0, Math.round((rx - 64) / ts));
      const colRight = Math.min(cols - 1, colLeft + 1);
      for (let gy = 0; gy < rows; gy++) {
        ground[gy * cols + colLeft] = 'me__city_terrains__ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_24';
        ground[gy * cols + colRight] = 'me__city_terrains__ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_24';
      }
      this.reserveRect(rx, WORLD_H / 2, 200, WORLD_H);
    }

    // Bake entire terrain into 16x16 CanvasTexture chunks using AoE2 blend edges + macro variation
    const getGroundKey = (nx: number, ny: number): string | undefined => {
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) return undefined;
      return ground[ny * cols + nx] || 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22';
    };
    const getTileSource = (tKey: string): CanvasImageSource | null => {
      const k = this.textures.exists(tKey) ? tKey : 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22';
      return this.textures.exists(k) ? (this.textures.get(k).getSourceImage() as CanvasImageSource) : null;
    };
    const isMobileWild = this.scale.width < 920 || this.scale.height < 540 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const wildBakeScale = isMobileWild ? 0.5 : 1;
    const chunkTiles = 16;
    for (let cr = 0; cr < rows; cr += chunkTiles) {
      for (let cc = 0; cc < cols; cc += chunkTiles) {
        const cw = Math.min(chunkTiles, cols - cc);
        const ch = Math.min(chunkTiles, rows - cr);
        const texKey = `__wild_chunk_${cr}_${cc}`;
        if (this.textures.exists(texKey)) this.textures.remove(texKey);
        const bw = Math.max(1, Math.round(cw * ts * wildBakeScale));
        const bh = Math.max(1, Math.round(ch * ts * wildBakeScale));
        const canvasTex = this.textures.createCanvas(texKey, bw, bh);
        if (!canvasTex) continue;
        const cctx = canvasTex.getContext();
        cctx.imageSmoothingEnabled = false;
        cctx.save();
        cctx.scale(wildBakeScale, wildBakeScale);
        cctx.translate(-cc * ts, -cr * ts);
        for (let r = cr; r < cr + ch; r++) {
          for (let c = cc; c < cc + cw; c++) {
            const rawKey = getGroundKey(c, r) ?? 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_1_22';
            const { baseKey, rotDeg } = parseTileKey(rawKey);
            const img = getTileSource(baseKey);
            if (img) {
              drawRotatedImage(cctx, img, c * ts, r * ts, ts, rotDeg);
              drawTileBlendEdges(cctx, c, r, ts, rawKey, getGroundKey, getTileSource);
            }
          }
        }
        drawMacroVariation(cctx, cc * ts, cr * ts, cw * ts, ch * ts);
        cctx.restore();
        canvasTex.refresh();
        this.add
          .image(cc * ts + (cw * ts) / 2, cr * ts + (ch * ts) / 2, texKey)
          .setDisplaySize(cw * ts, ch * ts)
          .setDepth(-100);
      }
    }

    // Road lane markings & crosswalks overlay
    for (const rx of [this.roadX1, this.roadX2]) {
      for (const ry of [this.roadY1, this.roadY2]) {
        this.add.tileSprite(rx, ry, 128, 128, 'me__city_terrains__ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_24').setDepth(-94);
      }
    }

    // Ground decals (classic + new Tier 1/2 wasteland decals)
    const decalKeys = [
      'tile_decal_oil',
      'tile_decal_puddle',
      'tile_decal_manhole',
      'tile_decal_rubble',
      'prop_blast_crater',
      'prop_tire_tracks',
      'prop_animal_bones',
      'prop_spent_shells',
    ].filter((k) => this.textures.exists(k));
    for (let i = 0; i < 48; i++) {
      const dx = 160 + Math.floor(rand() * (WORLD_W - 320));
      const dy = 160 + Math.floor(rand() * (WORLD_H - 320));
      const key = decalKeys[Math.floor(rand() * decalKeys.length)];
      this.add.image(dx, dy, key).setDepth(-90).setAlpha(0.84);
    }
  }

  private addObstacleProp(
    x: number,
    y: number,
    key: string,
    hitboxW?: number,
    hitboxH?: number
  ): Phaser.Physics.Arcade.Image {
    const targetGroup = LOW_COVER_KEYS.has(key) ? this.lowObstacles : this.obstacles;
    const img = targetGroup.create(x, y, key) as Phaser.Physics.Arcade.Image;
    img.setDepth(y + img.displayHeight / 2);
    img.setData('material', getObstacleMaterial(key));
    if (key === 'prop_barrel_red') {
      img.setData('explosiveHp', 40);
    }
    img.refreshBody();
    const body = img.body as Phaser.Physics.Arcade.StaticBody;
    if (body && hitboxW && hitboxH) {
      const bw = Math.min(img.width, hitboxW);
      const bh = Math.min(img.height, hitboxH);
      body.setSize(bw, bh);
      body.setOffset((img.width - bw) / 2, img.height - bh);
    }
    // 零希沃特式：统一左上→右下接地阴影（静态物件一次绘制，零运行开销）
    const sw = Math.max(24, Math.min(240, (hitboxW ?? img.displayWidth) * 0.92));
    const sh = Math.max(10, Math.min(48, (hitboxH ?? img.displayHeight * 0.34) * 0.62));
    this.add
      .ellipse(x + 6, y + img.displayHeight / 2 - sh * 0.25, sw, sh, 0x050709, 0.34)
      .setDepth(-11);
    return img;
  }

  private addGroundProp(x: number, y: number, key: string, depth?: number): Phaser.GameObjects.Image {
    const img = this.add.image(x, y, key);
    img.setDepth(depth ?? y + img.displayHeight / 2);
    return img;
  }

  private stampPrefabCompound(
    cx: number,
    cy: number,
    prefab: MapDocument,
    lootSpots: { x: number; y: number; name: string; kind: ContainerKind }[]
  ): void {
    const ts = prefab.tileSize || 64;
    const ox = Phaser.Math.Clamp(
      Math.round((cx - (prefab.cols * ts) / 2) / ts),
      1,
      Math.max(1, this.randomWallCols - prefab.cols - 1)
    );
    const oy = Phaser.Math.Clamp(
      Math.round((cy - (prefab.rows * ts) / 2) / ts),
      1,
      Math.max(1, this.randomWallRows - prefab.rows - 1)
    );
    const wx0 = ox * ts;
    const wy0 = oy * ts;
    const bw = prefab.cols * ts;
    const bh = prefab.rows * ts;

    this.reserveRect(wx0 + bw / 2, wy0 + bh / 2, bw + 64, bh + 64);

    // 1. Ground tiles
    for (let r = 0; r < prefab.rows; r++) {
      for (let c = 0; c < prefab.cols; c++) {
        const key = prefab.ground[r * prefab.cols + c];
        if (!key || !this.textures.exists(key)) continue;
        const depth =
          key.includes('warehouse') || key.includes('office') || key.includes('metal_grate')
            ? -94
            : -97;
        this.add.image(wx0 + c * ts + ts / 2, wy0 + r * ts + ts / 2, key).setDepth(depth);
      }
    }

    // 2. Seamless Wall Grid
    const wallGrid =
      prefab.wallGrid && prefab.wallGrid.length === prefab.cols * prefab.rows
        ? prefab.wallGrid
        : rasterizeLegacyWallsToGrid(prefab.walls ?? [], prefab.cols, prefab.rows, ts);
    let hasWalls = false;
    for (let r = 0; r < prefab.rows; r++) {
      for (let c = 0; c < prefab.cols; c++) {
        const val = wallGrid[r * prefab.cols + c] ?? 0;
        if (val <= 0) continue;
        hasWalls = true;
        const gx = ox + c;
        const gy = oy + r;
        this.randomWallGrid[gy * this.randomWallCols + gx] = val;
        this.navGrid.markBlockedRect(
          gx * ts,
          gy * ts,
          (gx + 1) * ts,
          (gy + 1) * ts
        );
      }
    }

    if (hasWalls) {
      this.buildingRooms.push({
        x1: wx0 + ts,
        y1: wy0 + ts,
        x2: wx0 + bw - ts,
        y2: wy0 + bh - ts,
        doorSide: 'bottom',
      });
    }

    // 3. Doors
    for (const d of prefab.doors ?? []) {
      const dx = wx0 + d.x;
      const dy = wy0 + d.y;
      this.navGrid.markDoorClearance(dx, dy, d.side, 96, 96);
      const orient: 'h' | 'v' = d.side === 'left' || d.side === 'right' ? 'v' : 'h';
      this.spawnDoor(dx, dy, d.doorKind ?? 'wood', orient, false, d.doorWidth ?? 1);
    }

    // 4. Props (lazy-load any Modern Exteriors textures on demand)
    const placePrefabProps = () => {
      for (const p of prefab.props ?? []) {
        if (!this.textures.exists(p.key)) continue;
        const px = wx0 + p.x;
        const py = wy0 + p.y;
        if (p.isGround) {
          this.addGroundProp(px, py, p.key);
        } else {
          this.addObstacleProp(px, py, p.key, p.hitboxW || undefined, p.hitboxH || undefined);
          if (!p.isLowCover && p.hitboxW > 0 && p.hitboxH > 0) {
            this.navGrid.markBlockedRect(
              px - p.hitboxW / 2,
              py - p.hitboxH / 2,
              px + p.hitboxW / 2,
              py + p.hitboxH / 2
            );
          }
        }
      }
    };
    const mePrefabKeys = (prefab.props ?? []).map((p) => p.key).filter(isModernExteriorsKey);
    if (mePrefabKeys.length > 0) {
      ensureModernExteriorTexturesLoaded(this, mePrefabKeys, () => {
        if (!this.raidEnded && this.scene?.isActive()) placePrefabProps();
      });
    } else {
      placePrefabProps();
    }

    // 5. Containers (with optional spawnChance)
    for (const c of prefab.containers ?? []) {
      const chance = c.spawnChance ?? 100;
      if (chance < 100 && Math.random() * 100 > chance) continue;
      lootSpots.push({
        x: wx0 + c.x,
        y: wy0 + c.y,
        name: c.name,
        kind: c.kind,
      });
    }

    // 6. Enemy Spawns (with optional spawnChance)
    for (const s of prefab.spawns ?? []) {
      if (s.kind === 'player_spawn') continue;
      const chance = s.spawnChance ?? 100;
      if (chance < 100 && Math.random() * 100 > chance) continue;
      this.pendingCompoundGuards.push({
        x: wx0 + s.x,
        y: wy0 + s.y,
        rank: s.kind,
      });
    }
  }

  private createMapLayout(): void {
    const lootSpots: { x: number; y: number; name: string; kind: ContainerKind }[] = [];

    // 每个地块从路肩开始计算可用空间，给大型蓝图保留完整占地。
    const xEdges = [0, this.roadX1, this.roadX2, WORLD_W];
    const yEdges = [0, this.roadY1, this.roadY2, WORLD_H];

    const pool = getRandomPoolPrefabs();
    const bossPrefabs = pool.filter((p) => p.prefabMeta?.zoneBias === 'east_boss');
    const regularPrefabs = pool.filter((p) => p.prefabMeta?.zoneBias !== 'east_boss');
    const fallbackPool = regularPrefabs.length > 0 ? regularPrefabs : pool;

    const eastIndices = [2, 5, 8];
    const bossSector = eastIndices[Phaser.Math.Between(0, eastIndices.length - 1)];

    // Respect minCount / maxCount and weight when sampling blueprints
    const counts = new Map<string, number>();
    const pickWeightedPrefab = (candidates: MapDocument[]): MapDocument | null => {
      const eligible = candidates.filter((p) => {
        const cur = counts.get(p.id) ?? 0;
        const max = p.prefabMeta?.maxCount ?? 2;
        return cur < max;
      });
      const list = eligible.length > 0 ? eligible : candidates;
      if (list.length === 0) return null;
      const totalW = list.reduce((s, p) => s + Math.max(1, p.prefabMeta?.weight ?? 1), 0);
      let roll = Math.random() * totalW;
      for (const p of list) {
        roll -= Math.max(1, p.prefabMeta?.weight ?? 1);
        if (roll <= 0) {
          counts.set(p.id, (counts.get(p.id) ?? 0) + 1);
          return p;
        }
      }
      const chosen = list[0];
      counts.set(chosen.id, (counts.get(chosen.id) ?? 0) + 1);
      return chosen;
    };

    for (let s = 0; s < 9; s++) {
      const prefab =
        s === bossSector && bossPrefabs.length > 0
          ? pickWeightedPrefab(bossPrefabs)
          : pickWeightedPrefab(fallbackPool);
      if (!prefab) continue;
      const ts = prefab.tileSize || 64;
      const bw = prefab.cols * ts;
      const bh = prefab.rows * ts;
      const col = s % 3;
      const row = Math.floor(s / 3);
      const sites: { x: number; y: number }[] = [];
      // 按实际贴图网格筛选落点，避免先随机后对齐造成偏移或漏放。
      for (let y = Math.ceil((yEdges[row] + 64) / ts) * ts; y + bh < yEdges[row + 1]; y += ts) {
        for (let x = Math.ceil((xEdges[col] + 64) / ts) * ts; x + bw < xEdges[col + 1]; x += ts) {
          if (this.isAreaFree(x + bw / 2, y + bh / 2, bw + 64, bh + 64, 20)) {
            sites.push({ x, y });
          }
        }
      }
      if (!sites.length) continue;
      const { x, y } = Phaser.Utils.Array.GetRandom(sites);
      this.stampPrefabCompound(x + bw / 2, y + bh / 2, prefab, lootSpots);
    }

    // Old procedural tire tracks, extraction wrecks, highway wrecks, and wasteland plants removed
    // to keep a clean Modern Exteriors style baseline (ground + player + enemies + loot containers).

    // Extra Outdoor Loot Spots (Poisson Disk Sampling so crates never clump together)
    const outdoorKinds: { kind: ContainerKind; label: string }[] = [
      { kind: 'trash_bag', label: '荒野垃圾袋' },
      { kind: 'parcel_box', label: '遗落快递箱' },
      { kind: 'locker_cabinet', label: '路边铁皮柜' },
      { kind: 'military_crate', label: '空投军用箱' },
      { kind: 'high_tier_safe', label: '荒野加密保险箱' },
    ];
    const outdoorLootPoints = poissonDiskSample(
      420,
      240,
      WORLD_W - 280,
      WORLD_H - 240,
      420,
      14,
      (x, y) => this.isAreaFree(x, y, 56, 56, 20) && this.navGrid.isDoorClear(x, y, 56, 56, 12)
    );
    for (const pt of outdoorLootPoints) {
      const roll = Math.random();
      const pick =
        roll < 0.3
          ? outdoorKinds[0]
          : roll < 0.58
            ? outdoorKinds[1]
            : roll < 0.78
              ? outdoorKinds[2]
              : roll < 0.94
                ? outdoorKinds[3]
                : outdoorKinds[4];
      lootSpots.push({ x: pt.x, y: pt.y, name: pick.label, kind: pick.kind });
      this.reserveRect(pt.x, pt.y, 56, 56);
    }

    // Build seamless auto-tiled walls & merged physics colliders for all random compounds
    this.buildSeamlessWallsFromGrid(
      this.randomWallGrid,
      this.randomWallCols,
      this.randomWallRows,
      64,
      `random_walls_${Date.now()}`
    );

    // BFS flood-fill connectivity verification from playerSpawn to all loot spots & extract zones
    const reachableMap = this.navGrid.bfsReachableFrom(this.playerSpawn.x, this.playerSpawn.y);
    const badLoot = this.navGrid.findUnreachableTargets(
      this.playerSpawn.x,
      this.playerSpawn.y,
      lootSpots,
      reachableMap
    );
    for (const idx of badLoot) {
      const spot = lootSpots[idx];
      const safePt = this.navGrid.findNearestReachable(spot.x, spot.y, reachableMap, 18);
      if (safePt) {
        spot.x = safePt.x;
        spot.y = safePt.y;
      }
    }
    const badExtracts = this.navGrid.findUnreachableTargets(
      this.playerSpawn.x,
      this.playerSpawn.y,
      this.extractZones,
      reachableMap
    );
    if (badExtracts.length > 0) {
      console.warn('[MapGen] Unreachable extraction zones detected:', badExtracts);
    }

    lootSpots.forEach((spot, idx) => {
      const texKey = this.textures.exists(`container_${spot.kind}`) ? `container_${spot.kind}` : 'loot_bag';
      const sprite = this.physics.add.staticImage(spot.x, spot.y, texKey);
      if (texKey.startsWith('container_')) {
        sprite.setScale(0.56).refreshBody();
      }
      sprite.setDepth(spot.y);
      this.physics.add.collider(this.playerRig, sprite);
      this.containers.push({
        sprite,
        data: {
          id: `crate_${idx}`,
          kind: spot.kind,
          name: spot.name,
          searched: false,
          items: rollContainerLoot(spot.kind),
        },
      });
    });
  }

  private spawnEnemy(
    x: number,
    y: number,
    rank: EnemyRank,
    forceAffixes?: EnemyAffixId[],
    custom?: Partial<PlacedSpawn>
  ): void {
    // 保留腐尸行者与 Bestiary Vol. 1（12 只暗黑奇幻怪物）
    if ((rank as string) !== 'lpc_zombie' && !isBestiaryEnemyRank(rank)) return;
    const bestiaryDef = getBestiaryEnemyDef(rank);
    const isMilitiaPipe = false;
    const isMilitiaBat = false;
    const isMilitia = isMilitiaPipe || isMilitiaBat;
    const isHeavyGunner = rank === 'heavy_gunner';
    const isSniper = rank === 'sniper';
    const isShield = rank === 'shield';
    const isChief = rank === 'raider_chief';
    const isZombie = rank === 'zombie';
    const isLpcZombie = rank === 'lpc_zombie';
    const isPyro = rank === 'pyro';
    const isWebSpider = rank === 'web_spider';
    const isJumpSpider = rank === 'jump_spider';
    const isDazhuang = rank === 'dazhuang';
    const isHound = rank === 'wasteland_hound';
    const isAcidBeast = rank === 'acid_sac_beast';
    const isCrawler = rank === 'carrion_crawler';
    const isNest = rank === 'burrow_nest';
    const isBlackBug = rank === 'burrow_black_bug';
    const isRedBug = rank === 'burrow_red_bug';
    const isSmuggler = rank === 'smuggler';
    const textureKey = bestiaryDef
      ? bestiaryDef.textureKey
      : isHeavyGunner
      ? 'heavy_gunner_idle'
      : isSniper
        ? 'enemy_sniper_idle'
        : isShield
          ? 'enemy_shield_idle'
          : isChief
            ? 'raider_chief_idle'
            : isZombie
              ? 'zombie_normal_idle'
              : isLpcZombie
                ? 'lpc_zombie_body'
              : isPyro
                ? 'enemy_pyro_idle'
                : isWebSpider
                  ? 'web_spider_idle'
                  : isJumpSpider
                    ? 'jump_spider_idle'
                    : isDazhuang
        ? 'dazhuang_idle'
        : isHound
          ? 'wasteland_hound_idle'
          : isAcidBeast
            ? 'acid_sac_beast_idle'
            : isCrawler
              ? 'carrion_crawler_dormant'
              : isNest
                ? 'burrow_nest_idle'
                : isBlackBug
                  ? 'burrow_black_bug_idle'
                  : isRedBug
                    ? 'burrow_red_bug_idle'
                    : isMilitiaPipe
                      ? 'militia_pipe_walk'
                      : isMilitiaBat
                        ? 'militia_bat_walk'
                        : 'enemy_walk_sheet';

    const affixes: EnemyAffixId[] =
      forceAffixes ??
      (isSmuggler
        ? ['E12']
        : rank === 'boss'
          ? rollAffixesForRole('boss', ENEMY_AFFIX_CONFIG.bossAffixCount)
          : isChief
            ? rollAffixesForRole('boss', RAIDER_CHIEF_CONFIG.affixCount)
            : isSniper && Math.random() < SNIPER_ENEMY_CONFIG.affixChance
              ? rollAffixesForRole('mercenary', 1)
              : isShield && Math.random() < SHIELD_ENEMY_CONFIG.affixChance
                ? rollAffixesForRole('militia_leader', 1)
                : isHeavyGunner && Math.random() < HEAVY_GUNNER_CONFIG.affixChance
            ? rollAffixesForRole('mercenary', 1)
            : isPyro && Math.random() < PYRO_ENEMY_CONFIG.affixChance
              ? rollAffixesForRole('mercenary', 1)
            : rank === 'mercenary' && Math.random() < ENEMY_AFFIX_CONFIG.mercenaryChance
              ? rollAffixesForRole('mercenary', 1)
              : []);

    const sprite = this.physics.add.sprite(x, y, textureKey, 0);
    const cfgDefaultScale = bestiaryDef
      ? bestiaryDef.defaultScale
      : isHeavyGunner
      ? HEAVY_GUNNER_CONFIG.defaultScale
      : isSniper
        ? SNIPER_ENEMY_CONFIG.defaultScale
        : isShield
          ? SHIELD_ENEMY_CONFIG.defaultScale
          : isChief
            ? RAIDER_CHIEF_CONFIG.defaultScale
            : isZombie
              ? ZOMBIE_ENEMY_CONFIG.defaultScale
              : isLpcZombie
                ? LPC_ZOMBIE_CONFIG.defaultScale
              : isPyro
                ? PYRO_ENEMY_CONFIG.defaultScale
                : isWebSpider
                  ? WEB_SPIDER_CONFIG.defaultScale
                  : isJumpSpider
                    ? JUMP_SPIDER_CONFIG.defaultScale
                    : isDazhuang
        ? RAID_COMBAT_CONFIG.dazhuang.defaultScale
        : isHound
          ? WASTELAND_HOUND_CONFIG.defaultScale
          : isAcidBeast
            ? ACID_SAC_BEAST_CONFIG.defaultScale
            : isCrawler
              ? CARRION_CRAWLER_CONFIG.defaultScale
              : isNest
                ? BURROW_NEST_CONFIG.defaultScale
                : isBlackBug
                  ? BURROW_BLACK_BUG_CONFIG.defaultScale
                  : isRedBug
                    ? BURROW_RED_BUG_CONFIG.defaultScale
                    : rank === 'boss'
                ? RAID_COMBAT_CONFIG.enemy.boss.defaultScale
                : rank === 'mercenary'
                  ? RAID_COMBAT_CONFIG.enemy.mercenary.defaultScale
                  : isSmuggler
                    ? SMUGGLER_ENEMY_CONFIG.defaultScale
                    : isMilitiaPipe
                      ? RAID_COMBAT_CONFIG.militia.pipe.defaultScale
                      : isMilitiaBat
                        ? RAID_COMBAT_CONFIG.militia.bat.defaultScale
                        : RAID_COMBAT_CONFIG.enemy.scavenger.defaultScale;
    let baseScale =
      custom?.scaleOverride && custom.scaleOverride > 0
        ? Math.max(0.3, Math.min(3.0, custom.scaleOverride))
        : cfgDefaultScale;
    if (affixes.includes('E5')) baseScale *= 1.08; // E5 强壮：体型微幅放大
    // Route A: match Modern Exteriors 32x32 native world scale
    sprite.setScale(isLpcZombie || bestiaryDef ? baseScale * 1.15 : baseScale * 0.72);
    if (bestiaryDef) sprite.setOrigin(BESTIARY_ORIGIN_X, BESTIARY_ORIGIN_Y);
    else if (isHeavyGunner) sprite.setOrigin(0.4, 0.9375);
    else if (isLpcZombie) sprite.setOrigin(0.5, 0.9375);
    else if (isSniper || isShield || isChief || isPyro) sprite.setOrigin(0.5, 0.9306);
    else if (isNest) sprite.setOrigin(0.5, 0.9286);
    else if (isBlackBug || isRedBug) sprite.setOrigin(0.5, 0.875);
    else if (isHound || isAcidBeast || isCrawler || isZombie || isWebSpider || isJumpSpider) sprite.setOrigin(0.5, 0.8929);
    if (rank === 'mercenary') sprite.setTint(0x9bc4ff);
    if (rank === 'boss') sprite.setTint(0xffb86c);
    if (isSmuggler) sprite.setTint(0xf3c64f);
    sprite.setCollideWorldBounds(true);
    if (isNest) {
      sprite.setImmovable(true);
      sprite.body?.setSize(86, 48);
      sprite.body?.setOffset(21, 56);
    } else if (isBlackBug || isRedBug) {
      sprite.body?.setSize(38, 24);
      sprite.body?.setOffset(13, 32);
    } else if (isZombie) {
      sprite.body?.setSize(42, 28);
      sprite.body?.setOffset(43, 72);
    } else if (bestiaryDef) {
      sprite.body?.setSize(28, 22);
      sprite.body?.setOffset(18, 36);
      sprite.play(`${bestiaryDef.textureKey}_idle`, true);
    } else if (isLpcZombie) {
      sprite.body?.setSize(28, 22);
      sprite.body?.setOffset(18, 40);
    } else if (isWebSpider || isJumpSpider) {
      sprite.body?.setSize(52, 28);
      sprite.body?.setOffset(38, 72);
    } else if (isHeavyGunner) {
      sprite.body?.setSize(52, 34);
      sprite.body?.setOffset(54, 86);
    } else if (isChief) {
      sprite.body?.setSize(54, 34);
      sprite.body?.setOffset(53, 100);
    } else if (isSniper || isShield) {
      sprite.body?.setSize(42, 28);
      sprite.body?.setOffset(59, 104);
    } else if (isDazhuang) {
      sprite.body?.setSize(52, 34);
      sprite.body?.setOffset(38, 86);
    } else if (isHound || isAcidBeast || isCrawler) {
      sprite.body?.setSize(56, 30);
      sprite.body?.setOffset(36, 70);
    } else {
      sprite.body?.setSize(38, 26);
      sprite.body?.setOffset(29, 62);
    }
    const solidCollision = this.physics.add.collider(sprite, this.obstacles);
    const lowCollision = this.physics.add.collider(sprite, this.lowObstacles);
    sprite.once('destroy', () => {
      if (solidCollision.world) solidCollision.destroy();
      if (lowCollision.world) lowCollision.destroy();
    });

    const mCfg = RAID_COMBAT_CONFIG.militia;
    const dzCfg = RAID_COMBAT_CONFIG.dazhuang;
    const hgCfg = HEAVY_GUNNER_CONFIG;
    const eCfg = RAID_COMBAT_CONFIG.enemy;
    const sCfg = SMUGGLER_ENEMY_CONFIG;
    const tierMults = RAID_COMBAT_CONFIG.enemyTierMultipliers;

    let armorLevel = (
      bestiaryDef
        ? (bestiaryDef.armorLevel ?? 1)
        : isHeavyGunner
        ? Phaser.Math.Between(hgCfg.armorLevelRange[0], hgCfg.armorLevelRange[1])
        : isChief
        ? Phaser.Math.Between(RAIDER_CHIEF_CONFIG.armorLevelRange[0], RAIDER_CHIEF_CONFIG.armorLevelRange[1])
        : isSniper
        ? Phaser.Math.Between(SNIPER_ENEMY_CONFIG.armorLevelRange[0], SNIPER_ENEMY_CONFIG.armorLevelRange[1])
        : isShield
        ? Phaser.Math.Between(SHIELD_ENEMY_CONFIG.armorLevelRange[0], SHIELD_ENEMY_CONFIG.armorLevelRange[1])
        : isLpcZombie
        ? Phaser.Math.Between(LPC_ZOMBIE_CONFIG.armorLevelRange[0], LPC_ZOMBIE_CONFIG.armorLevelRange[1])
        : isPyro
        ? Phaser.Math.Between(PYRO_ENEMY_CONFIG.armorLevelRange[0], PYRO_ENEMY_CONFIG.armorLevelRange[1])
        : isDazhuang
        ? Phaser.Math.Between(dzCfg.armorLevelRange[0], dzCfg.armorLevelRange[1])
        : rank === 'boss'
        ? Phaser.Math.Between(eCfg.boss.armorLevelRange[0], eCfg.boss.armorLevelRange[1])
        : rank === 'mercenary'
          ? Phaser.Math.Between(eCfg.mercenary.armorLevelRange[0], eCfg.mercenary.armorLevelRange[1])
          : isSmuggler
            ? Phaser.Math.Between(sCfg.armorLevelRange[0], sCfg.armorLevelRange[1])
            : isMilitiaPipe
              ? Phaser.Math.Between(mCfg.pipe.armorLevelRange[0], mCfg.pipe.armorLevelRange[1])
              : isMilitiaBat
                ? Phaser.Math.Between(mCfg.bat.armorLevelRange[0], mCfg.bat.armorLevelRange[1])
                : Phaser.Math.Between(eCfg.scavenger.armorLevelRange[0], eCfg.scavenger.armorLevelRange[1])
    ) as GearTier;

    if (custom?.level) {
      armorLevel = Math.max(1, Math.min(6, custom.level)) as GearTier;
    }
    if (affixes.includes('E4')) {
      armorLevel = Math.min(6, armorLevel + 1) as GearTier;
    }

    const mult = tierMults[armorLevel] ?? tierMults[1];

    const baseHp =
      bestiaryDef
        ? bestiaryDef.hp
        : isHeavyGunner
        ? hgCfg.hp
        : isChief
        ? RAIDER_CHIEF_CONFIG.hp
        : isZombie
        ? ZOMBIE_ENEMY_CONFIG.hp
        : isLpcZombie
        ? LPC_ZOMBIE_CONFIG.hp
        : isPyro
        ? PYRO_ENEMY_CONFIG.hp
        : isWebSpider
        ? WEB_SPIDER_CONFIG.hp
        : isJumpSpider
        ? JUMP_SPIDER_CONFIG.hp
        : isSniper
        ? SNIPER_ENEMY_CONFIG.hp
        : isShield
        ? SHIELD_ENEMY_CONFIG.hp
        : isDazhuang
        ? dzCfg.hp
        : isHound
        ? WASTELAND_HOUND_CONFIG.hp
        : isAcidBeast
        ? ACID_SAC_BEAST_CONFIG.hp
        : isCrawler
        ? CARRION_CRAWLER_CONFIG.hp
        : isNest
        ? BURROW_NEST_CONFIG.hp
        : isBlackBug
        ? BURROW_BLACK_BUG_CONFIG.hp
        : isRedBug
        ? BURROW_RED_BUG_CONFIG.hp
        : rank === 'boss'
        ? eCfg.boss.hp
        : rank === 'mercenary'
          ? eCfg.mercenary.hp
          : isSmuggler
            ? sCfg.hp
            : isMilitiaPipe
              ? mCfg.pipe.hp
              : isMilitiaBat
                ? mCfg.bat.hp
                : eCfg.scavenger.hp;
    let maxHp = custom?.hpOverride
      ? Math.max(1, Math.round(custom.hpOverride))
      : Math.max(1, Math.round(baseHp * mult.hpMult));
    if (affixes.includes('E5')) {
      maxHp = Math.round(maxHp * 1.5); // E5 强壮：血量 +50%
    }
    if (affixes.includes('E25')) {
      maxHp = Math.round(maxHp * 1.2); // E25 贪财：血量 +20%
    }

    const baseDamage =
      bestiaryDef
        ? bestiaryDef.damage
        : isHeavyGunner
        ? hgCfg.bulletDamage
        : isChief
        ? RAIDER_CHIEF_CONFIG.bulletDamage
        : isZombie
        ? ZOMBIE_ENEMY_CONFIG.damage
        : isLpcZombie
        ? LPC_ZOMBIE_CONFIG.damage
        : isPyro
        ? PYRO_ENEMY_CONFIG.impactDamage
        : isWebSpider
        ? WEB_SPIDER_CONFIG.damage
        : isJumpSpider
        ? JUMP_SPIDER_CONFIG.leapDamage
        : isSniper
        ? SNIPER_ENEMY_CONFIG.bulletDamage
        : isShield
        ? SHIELD_ENEMY_CONFIG.damage
        : isDazhuang
        ? dzCfg.punchDamage
        : isHound
        ? WASTELAND_HOUND_CONFIG.damage
        : isAcidBeast
        ? ACID_SAC_BEAST_CONFIG.projectileDamage
        : isCrawler
        ? CARRION_CRAWLER_CONFIG.damage
        : isNest
        ? 0
        : isBlackBug
        ? BURROW_BLACK_BUG_CONFIG.damage
        : isRedBug
        ? BURROW_RED_BUG_CONFIG.explosionDamage
        : rank === 'boss'
        ? eCfg.boss.bulletDamage
        : rank === 'mercenary'
          ? eCfg.mercenary.bulletDamage
          : isSmuggler
            ? sCfg.bulletDamage
            : isMilitiaPipe
              ? mCfg.pipe.damage
              : isMilitiaBat
                ? mCfg.bat.damage
                : eCfg.scavenger.bulletDamage;
    const damage = custom?.damageOverride
      ? Math.max(1, Math.round(custom.damageOverride))
      : Math.max(1, Math.round(baseDamage * mult.damageMult));

    const penLevel = custom?.penLevelOverride
      ? (Math.max(1, Math.min(6, custom.penLevelOverride)) as number)
      : bestiaryDef
        ? bestiaryDef.penLevel
        : isHeavyGunner
        ? hgCfg.bulletPenLevel
        : isChief
        ? RAIDER_CHIEF_CONFIG.bulletPenLevel
        : isZombie
        ? ZOMBIE_ENEMY_CONFIG.penLevel
        : isLpcZombie
        ? LPC_ZOMBIE_CONFIG.penLevel
        : isPyro
        ? PYRO_ENEMY_CONFIG.penLevel
        : isWebSpider
        ? WEB_SPIDER_CONFIG.penLevel
        : isJumpSpider
        ? JUMP_SPIDER_CONFIG.penLevel
        : isSniper
        ? SNIPER_ENEMY_CONFIG.bulletPenLevel
        : isShield
        ? SHIELD_ENEMY_CONFIG.penLevel
        : isDazhuang
        ? dzCfg.punchPenLevel
        : rank === 'boss'
        ? eCfg.boss.bulletPenLevel
        : rank === 'mercenary'
          ? eCfg.mercenary.bulletPenLevel
          : isSmuggler
            ? sCfg.bulletPenLevel
            : isMilitiaPipe
              ? mCfg.pipe.penLevel
              : isMilitiaBat
                ? mCfg.bat.penLevel
                : eCfg.scavenger.bulletPenLevel;

    const baseChase = bestiaryDef
      ? bestiaryDef.chaseSpeed
      : isHeavyGunner
      ? hgCfg.chaseSpeed
      : isChief
      ? RAIDER_CHIEF_CONFIG.chaseSpeed
      : isZombie
      ? ZOMBIE_ENEMY_CONFIG.chaseSpeed
      : isLpcZombie
      ? LPC_ZOMBIE_CONFIG.chaseSpeed
      : isPyro
      ? PYRO_ENEMY_CONFIG.chaseSpeed
      : isWebSpider
      ? WEB_SPIDER_CONFIG.chaseSpeed
      : isJumpSpider
      ? JUMP_SPIDER_CONFIG.chaseSpeed
      : isSniper
      ? SNIPER_ENEMY_CONFIG.chaseSpeed
      : isShield
      ? SHIELD_ENEMY_CONFIG.chaseSpeed
      : isDazhuang
      ? dzCfg.walkSpeed
      : isMilitiaPipe
      ? mCfg.pipe.chaseSpeed
      : isMilitiaBat
        ? mCfg.bat.chaseSpeed
        : isSmuggler
          ? sCfg.fleeSpeed
          : rank === 'boss'
            ? eCfg.boss.chaseSpeed
            : rank === 'mercenary'
              ? eCfg.mercenary.chaseSpeed
              : eCfg.scavenger.chaseSpeed;
    const basePatrol = bestiaryDef
      ? bestiaryDef.patrolSpeed
      : isHeavyGunner
      ? hgCfg.patrolSpeed
      : isChief
      ? RAIDER_CHIEF_CONFIG.patrolSpeed
      : isZombie
      ? ZOMBIE_ENEMY_CONFIG.patrolSpeed
      : isLpcZombie
      ? LPC_ZOMBIE_CONFIG.patrolSpeed
      : isPyro
      ? PYRO_ENEMY_CONFIG.patrolSpeed
      : isWebSpider
      ? WEB_SPIDER_CONFIG.patrolSpeed
      : isJumpSpider
      ? JUMP_SPIDER_CONFIG.patrolSpeed
      : isSniper
      ? SNIPER_ENEMY_CONFIG.patrolSpeed
      : isShield
      ? SHIELD_ENEMY_CONFIG.patrolSpeed
      : isDazhuang
      ? dzCfg.patrolSpeed
      : isMilitia
      ? mCfg.patrolSpeed
      : isSmuggler
        ? sCfg.patrolSpeed
        : rank === 'boss'
          ? eCfg.boss.patrolSpeed
          : rank === 'mercenary'
            ? eCfg.mercenary.patrolSpeed
            : eCfg.scavenger.patrolSpeed;
    let chaseSpeed = custom?.chaseSpeedOverride
      ? Math.max(20, Math.round(custom.chaseSpeedOverride))
      : Math.round(baseChase * mult.speedMult);
    let patrolSpeed = Math.round(basePatrol * mult.speedMult);
    if (affixes.includes('E3')) {
      chaseSpeed = Math.round(chaseSpeed * 1.25);
      patrolSpeed = Math.round(patrolSpeed * 1.2);
    }
    if (affixes.includes('E4')) {
      chaseSpeed = Math.round(chaseSpeed * 0.88);
    }

    const attackRangePx = bestiaryDef
      ? bestiaryDef.attackRangePx
      : isHeavyGunner
      ? hgCfg.attackRangePx
      : isChief
      ? RAIDER_CHIEF_CONFIG.attackRangePx
      : isZombie
      ? ZOMBIE_ENEMY_CONFIG.attackRangePx
      : isLpcZombie
      ? LPC_ZOMBIE_CONFIG.attackRangePx
      : isPyro
      ? PYRO_ENEMY_CONFIG.attackRangePx
      : isWebSpider
      ? WEB_SPIDER_CONFIG.attackRangePx
      : isJumpSpider
      ? JUMP_SPIDER_CONFIG.attackRangePx
      : isSniper
      ? SNIPER_ENEMY_CONFIG.attackRangePx
      : isShield
      ? SHIELD_ENEMY_CONFIG.attackRangePx
      : isDazhuang
      ? dzCfg.punchRangePx
      : isMilitiaPipe
      ? mCfg.pipe.attackRangePx
      : isMilitiaBat
        ? mCfg.bat.attackRangePx
        : eCfg.attackRangePx;
    const baseKnockback = bestiaryDef
      ? bestiaryDef.knockbackPx
      : isDazhuang
      ? dzCfg.punchKnockbackPx
      : isShield
      ? SHIELD_ENEMY_CONFIG.knockbackPx
      : isChief
      ? RAIDER_CHIEF_CONFIG.cleaveKnockbackPx
      : isZombie
      ? ZOMBIE_ENEMY_CONFIG.knockbackPx
      : isLpcZombie
      ? LPC_ZOMBIE_CONFIG.knockbackPx
      : isJumpSpider
      ? JUMP_SPIDER_CONFIG.knockbackPx
      : isMilitiaPipe
      ? mCfg.pipe.knockbackPx
      : isMilitiaBat
        ? mCfg.bat.knockbackPx
        : 0;
    const knockbackPx = affixes.includes('E14') ? baseKnockback * 2 : baseKnockback;

    const baseInterval =
      bestiaryDef
        ? bestiaryDef.attackCooldownMs
        : isHeavyGunner
        ? hgCfg.fireIntervalMs
        : isChief
        ? RAIDER_CHIEF_CONFIG.shootCooldownMs
        : isZombie
        ? ZOMBIE_ENEMY_CONFIG.attackCooldownMs
        : isLpcZombie
        ? LPC_ZOMBIE_CONFIG.attackCooldownMs
        : isPyro
        ? PYRO_ENEMY_CONFIG.throwCooldownMs
        : isWebSpider
        ? WEB_SPIDER_CONFIG.spitCooldownMs
        : isJumpSpider
        ? JUMP_SPIDER_CONFIG.leapCooldownMs
        : isSniper
        ? SNIPER_ENEMY_CONFIG.fireIntervalMs
        : isShield
        ? SHIELD_ENEMY_CONFIG.attackCooldownMs
        : isDazhuang
        ? dzCfg.punchCooldownMs
        : rank === 'boss'
        ? eCfg.boss.fireIntervalMs
        : rank === 'mercenary'
          ? eCfg.mercenary.fireIntervalMs
          : isSmuggler
            ? sCfg.fireIntervalMs
            : isMilitiaPipe
              ? mCfg.pipe.attackCooldownMs
              : isMilitiaBat
                ? mCfg.bat.attackCooldownMs
                : eCfg.scavenger.fireIntervalMs;
    const rapidMult = isMilitia && affixes.includes('E13') ? 0.75 : 1;
    const fireIntervalMs = isHeavyGunner
      ? Math.max(60, Math.round(baseInterval * mult.attackIntervalMult))
      : Math.max(200, Math.round(baseInterval * mult.attackIntervalMult * rapidMult));

    const baseArmorDur =
      bestiaryDef
        ? (bestiaryDef.armorDurability ?? 0)
        : isHeavyGunner
        ? hgCfg.armorDurability
        : isChief
        ? RAIDER_CHIEF_CONFIG.armorDurability
        : isSniper
        ? SNIPER_ENEMY_CONFIG.armorDurability
        : isShield
        ? SHIELD_ENEMY_CONFIG.armorDurability
        : isZombie || isLpcZombie || isWebSpider || isJumpSpider
        ? 0
        : isPyro
        ? PYRO_ENEMY_CONFIG.armorDurability
        : rank === 'boss'
        ? eCfg.boss.armorDurability
        : rank === 'mercenary'
          ? eCfg.mercenary.armorDurability
          : isSmuggler
            ? sCfg.armorDurability
            : isMilitiaPipe
              ? mCfg.pipe.armorDurability
              : isMilitiaBat
                ? mCfg.bat.armorDurability
                : eCfg.scavenger.armorDurability;
    let finalArmorDur =
      custom?.armorDurabilityOverride !== undefined
        ? Math.max(0, Math.round(custom.armorDurabilityOverride))
        : Math.round(baseArmorDur * mult.armorDurabilityMult);
    if (affixes.includes('E4')) {
      finalArmorDur = Math.round(finalArmorDur * 1.4);
    }
    const armorState = createArmorState(armorLevel, finalArmorDur, finalArmorDur);

    const primaryAffix = affixes.length > 0 ? ENEMY_AFFIX_DEFS[affixes[0]] : null;
    const auraCircle = primaryAffix
      ? this.add
          .circle(x, y + 18, rank === 'boss' ? 26 : 21, primaryAffix.colorInt, ENEMY_AFFIX_CONFIG.auraAlpha)
          .setStrokeStyle(1.5, primaryAffix.colorInt, 0.78)
          .setDepth(y - 5)
      : null;

    const hpBarBg = this.add.rectangle(x, y - 48, 44, 5, 0x101418, 0.9).setDepth(9200);
    const hpBarFill = this.add
      .rectangle(x - 22, y - 48, 44, 5, isSmuggler ? 0xf3c64f : rank === 'boss' ? 0xff8c1a : 0xe74c3c)
      .setOrigin(0, 0.5)
      .setDepth(9201);
    const armorBarBg = this.add.rectangle(x, y - 54, 44, 3, 0x101418, 0.9).setDepth(9200);
    const armorBarFill = this.add
      .rectangle(x - 22, y - 54, 44, 3, 0xe2e8f0)
      .setOrigin(0, 0.5)
      .setDepth(9201);
    const rawName =
      bestiaryDef
        ? `${bestiaryDef.label}${bestiaryDef.role === 'boss' ? ' [Boss]' : bestiaryDef.role === 'elite' ? ' [精英]' : ''} Lv${armorLevel}`
        : isHeavyGunner
        ? `重机枪兵 Lv${armorLevel}`
        : isChief
        ? `装甲掠夺者首领 Lv${armorLevel}`
        : isZombie
        ? `丧尸 Lv${armorLevel}`
        : isLpcZombie
        ? `腐尸行者 Lv${armorLevel}`
        : isPyro
        ? `纵火狂 Lv${armorLevel}`
        : isWebSpider
        ? `织网蛛 Lv${armorLevel}`
        : isJumpSpider
        ? `跳蛛精英 Lv${armorLevel}`
        : isSniper
        ? `狙击手 Lv${armorLevel}`
        : isShield
        ? `盾牌兵 Lv${armorLevel}`
        : isDazhuang
        ? `精英·大壮 Lv${armorLevel}`
        : isHound
        ? `荒原猎犬 Lv${armorLevel}`
        : isAcidBeast
        ? `酸液囊兽 Lv${armorLevel}`
        : isCrawler
        ? `腐肉爬行者 Lv${armorLevel}`
        : isNest
        ? `穴居虫巢 Lv${armorLevel}`
        : isBlackBug
        ? `撕咬虫 Lv${armorLevel}`
        : isRedBug
        ? `自爆虫 Lv${armorLevel}`
        : rank === 'boss'
        ? `首领铁砧 Lv${armorLevel}`
        : rank === 'mercenary'
          ? `⌖ 精英 Lv${armorLevel}`
          : isSmuggler
            ? `拾荒者 Lv${armorLevel}`
            : isMilitiaPipe
              ? `民兵·钢管 Lv${armorLevel}`
              : isMilitiaBat
                ? `民兵·狼牙棒 Lv${armorLevel}`
                : `⌖ 拾荒者 Lv${armorLevel}`;
    const prefix =
      affixes.length > 0
        ? `[${affixes.map((id) => ENEMY_AFFIX_DEFS[id].label).join('·')}] `
        : '';
    const fKey = custom?.faction ?? getDefaultFactionForSpawn(rank);
    const fDef = resolveFactionDef(fKey, this.activeFactions);
    const fPrefix = !fDef.hostileToPlayer ? `[${fDef.shortLabel}] ` : '';
    const labelStr = `${fPrefix}${prefix}${rawName}`;
    const labelColor = primaryAffix
      ? primaryAffix.colorHex
      : isChief
        ? '#fb923c'
        : isSniper
        ? '#38bdf8'
        : isShield
        ? '#94a3b8'
        : isHeavyGunner
        ? '#f87171'
        : isDazhuang
        ? '#f87171'
        : rank === 'boss'
        ? '#ff9f40'
        : isMilitia
          ? '#ffad7a'
          : '#e2e8f0';
    const labelText = this.add
      .text(x, y - 64, labelStr, worldTextStyle('10px', labelColor, 2.5))
      .setOrigin(0.5)
      .setDepth(9202);

    const magMax = isHeavyGunner
      ? affixes.includes('E8')
        ? hgCfg.burstMagSize * 2
        : hgCfg.burstMagSize
      : isMilitia || isDazhuang
        ? undefined
        : affixes.includes('E8')
          ? eCfg.magSize * 2
          : eCfg.magSize;
    const reloadTimeMs = isHeavyGunner
      ? affixes.includes('E8')
        ? Math.round(hgCfg.cooldownMs * 1.4)
        : hgCfg.cooldownMs
      : affixes.includes('E8')
        ? Math.round(eCfg.reloadTimeMs * 1.4)
        : eCfg.reloadTimeMs;

    const shadowW = isNest ? 86 : isChief || isHeavyGunner ? 64 : isDazhuang ? 54 : isLpcZombie ? 34 : isBlackBug || isRedBug ? 30 : 44;
    const shadowH = isNest ? 28 : isChief || isHeavyGunner ? 20 : isLpcZombie ? 11 : isBlackBug || isRedBug ? 10 : 14;
    const groundShadow = this.add.ellipse(isLpcZombie ? x : x + 3, isLpcZombie ? y - 2 : y, shadowW, shadowH, 0x050709, 0.36).setDepth(-9);

    const lpcInitPresets: Array<Array<'eye' | 'arm' | 'mouth' | 'brain' | 'ribs'>> = [
      [],
      ['eye'],
      ['mouth'],
      ['brain'],
    ];
    const lpcInitialLayers = isLpcZombie ? [...lpcInitPresets[Phaser.Math.Between(0, lpcInitPresets.length - 1)]] : undefined;
    const lpcOverlays = isLpcZombie && lpcInitialLayers
      ? lpcInitialLayers.map((layer, idx) => ({
          layer,
          sprite: this.add
            .sprite(x, y, `lpc_zombie_${layer}`, 130)
            .setOrigin(0.5, 0.9375)
            .setScale(sprite.scaleX, sprite.scaleY)
            .setDepth(y + 0.01 * (idx + 1)),
        }))
      : undefined;

    sprite.setData("missionSpawn", custom?.id);
    this.enemies.push({
      netId: this.nextEnemyNetId++,
      sprite,
      rank,
      groundShadow,
      faction: custom?.faction ?? getDefaultFactionForSpawn(rank),
      lpcDir: isLpcZombie ? 'down' : undefined,
      lpcGoreStage: isLpcZombie ? 0 : undefined,
      lpcActiveLayers: lpcInitialLayers,
      lpcOverlays,
      hpBarBg,
      hpBarFill,
      armorBarBg,
      armorBarFill,
      labelText,
      hp: maxHp,
      maxHp,
      armorState,
      damage,
      penLevel,
      chaseSpeed,
      patrolSpeed,
      attackRangePx,
      knockbackPx,
      fireIntervalMs,
      ammoInMag: magMax,
      magMax,
      reloadTimeMs,
      baseLabel: labelStr,
      baseLabelColor: labelColor,
      affixes,
      auraCircle,
      lastShotAt: 0,
      patrolOrigin: new Phaser.Math.Vector2(x, y),
      patrolTarget: new Phaser.Math.Vector2(
        x + Phaser.Math.Between(-110, 110),
        y + Phaser.Math.Between(-110, 110)
      ),
      patrolPoints:
        custom?.patrolPoints && custom.patrolPoints.length > 0
          ? custom.patrolPoints.map((pt) => ({ x: pt.x, y: pt.y }))
          : undefined,
      patrolMode: custom?.patrolMode ?? 'loop',
      patrolWaitMs: custom?.patrolWaitMs ?? 0,
      patrolIndex: 0,
      patrolDir: 1,
      patrolWaitUntil: 0,
      aiPhase: 'move',
      aiPhaseUntil: 0,
      hgPhase: isHeavyGunner ? 'walk' : undefined,
      hgAmmo: isHeavyGunner ? magMax : undefined,
      mutantState: isCrawler ? 'dormant' : isHound || isAcidBeast || isBlackBug || isRedBug ? 'active' : undefined,
      mutantUntil: 0,
      mutantCooldownUntil: 0,
      nestActivated: false,
      nestNextSpawnAt: 0,
      nestCfg: isNest
        ? {
            maxAliveBugs: custom?.nestMaxBugs ?? BURROW_NEST_CONFIG.maxAliveBugs,
            blackBugRatio: custom?.nestBlackRatio ?? BURROW_NEST_CONFIG.blackBugRatio,
            hpMult: custom?.nestBugHpMult ?? BURROW_NEST_CONFIG.spawnBugHpMult,
            damageMult: custom?.nestBugDamageMult ?? BURROW_NEST_CONFIG.spawnBugDamageMult,
            speedMult: custom?.nestBugSpeedMult ?? BURROW_NEST_CONFIG.spawnBugSpeedMult,
          }
        : undefined,
    });
  }

  private findEnemySpawn(minDistFromPlayer: number): [number, number] {
    for (let attempt = 0; attempt < 40; attempt++) {
      const x = Phaser.Math.Between(360, WORLD_W - 180);
      const y = Phaser.Math.Between(160, WORLD_H - 160);
      if (Phaser.Math.Distance.Between(x, y, this.playerSpawn.x, this.playerSpawn.y) < minDistFromPlayer) {
        continue;
      }
      if (this.isAreaFree(x, y, 48, 48, 12)) {
        return [x, y];
      }
    }
    return [Phaser.Math.Between(900, WORLD_W - 220), Phaser.Math.Between(240, WORLD_H - 240)];
  }

  private initCrystalLane(): void {
    const lane = this.crystalLane!;
    for (const side of ['west', 'east'] as const) {
      const { x, y } = lane[side].core;
      this.add.rectangle(x, y - 164, 84, 7, 0x19232c).setDepth(y + 1);
      this.coreBars[side] = this.add.rectangle(x - 40, y - 164, 80, 3, side === 'west' ? 0x76ede4 : 0xff977d)
        .setOrigin(0, 0.5).setDepth(y + 2);
    }
    const spawnWave = () => {
      const mp = useMultiplayerStore();
      if (this.raidEnded || (mp.isMultiplayerRaid && !mp.isHost)) return;
      for (const side of ['west', 'east'] as const) {
        const count = this.enemies.filter(e => e.faction === side).length;
        const { x, y } = lane[side].wave;
        for (let i = 0; i < Math.min(3, 15 - count); i++) {
          this.spawnLaneUnit(side, x, y + (i - 1) * 36);
        }
      }
    };
    spawnWave();
    this.time.addEvent({ delay: 12000, loop: true, callback: spawnWave });
  }

  private spawnLaneUnit(side: 'west' | 'east', x: number, y: number): EnemyEntity {
    const rank = side === 'west' ? 'bestiary_skeleton_warrior' : 'bestiary_goblin_spearman';
    this.spawnEnemy(x, y, rank, [], { faction: side, hpOverride: 80, damageOverride: 10,
      armorDurabilityOverride: 0, level: 1, scaleOverride: 1, chaseSpeedOverride: 76 });
    const enemy = this.enemies[this.enemies.length - 1];
    enemy.hpBarFill.setFillStyle(side === 'west' ? 0x76ede4 : 0xff977d);
    return enemy;
  }

  private updateLaneUnit(enemy: EnemyEntity, time: number): void {
    if (this.raidEnded) return;
    const side = enemy.faction === 'west' ? 'east' : 'west';
    const core = this.crystalLane![side].core;
    let target: EnemyEntity | undefined;
    let nearest = 195;
    for (const other of this.enemies) {
      if (other.faction !== side || other.hp <= 0) continue;
      const distance = Phaser.Math.Distance.BetweenPoints(enemy.sprite, other.sprite);
      if (distance < nearest) {
        nearest = distance;
        target = other;
      }
    }
    const destination = target?.sprite ?? core;
    const distance = Phaser.Math.Distance.BetweenPoints(enemy.sprite, destination);
    enemy.sprite.setFlipX(destination.x < enemy.sprite.x);
    if (distance > (target ? 44 : 78)) {
      this.physics.moveTo(enemy.sprite, destination.x, destination.y, 76);
      enemy.sprite.play(`${enemy.rank}_move`, true);
      return;
    }
    enemy.sprite.setVelocity(0, 0);
    if (time - enemy.lastShotAt < 1000) return;
    enemy.lastShotAt = time;
    enemy.sprite.play(`${enemy.rank}_attack`, true);
    if (target) {
      this.damageEnemyFromFaction(enemy, target, 10, 0);
    } else {
      const hp = Math.max(0, this.coreHp[side] - 5);
      this.spawnDamageNumber(core.x, core.y - 110, 5, false);
      const mp = useMultiplayerStore();
      if (hp === 0 && mp.isMultiplayerRaid && mp.isHost) {
        mp.sendWs('raid:enemies_sync', { enemies: [], cores: { ...this.coreHp, [side]: 0 } });
      }
      this.setCoreHp(side, hp);
    }
  }

  private setCoreHp(side: 'west' | 'east', hp: number): void {
    if (!Number.isFinite(hp) || this.raidEnded) return;
    this.coreHp[side] = Phaser.Math.Clamp(hp, 0, 100);
    this.coreBars[side]?.setScale(this.coreHp[side] / 100, 1);
    if (this.coreHp[side] === 0) {
      eventBus.emit('raid:log', { text: side === this.laneSide ? '己方水晶已破碎' : '敌方水晶已击破', tone: 'info' });
      this.finishRaid(side === this.laneSide ? 'kia' : 'extracted');
    }
  }

  private initWaveTestArena(): void {
    this.isWaveTestMap = true;
    this.waveNumber = 0;
    this.wavePending = true;
    this.waveNextAt = this.time.now + 1800;
    this.showWaveBanner('波次测试场已就绪', '从低级怪缓慢递增至精英与 BOSS · 击杀必掉子弹和给养', '#38bdf8', 2200);
    this.events.once('shutdown', () => this.clearWaveBanner());
    this.events.once('destroy', () => this.clearWaveBanner());
  }

  private spawnEnemies(): void {
    const customDoc = this.registry.get('customMapDocument') as MapDocument | null;
    if (customDoc?.id === 'tiled_wave-test-arena') {
      this.initWaveTestArena();
      return;
    }
    // 仅刷新保留的腐尸行者（旧的 21 种怪物素材与刷怪逻辑已按清单清理）
    const lpcZbRange = LPC_ZOMBIE_CONFIG.spawnCountRange;
    for (let i = 0; i < Phaser.Math.Between(lpcZbRange[0], lpcZbRange[1]); i++) {
      const [lx, ly] = this.findEnemySpawn(680);
      this.spawnEnemy(lx, ly, 'lpc_zombie');
    }
  }

  private clearWaveBanner(): void {
    if (this.waveBannerTimer !== null) {
      window.clearTimeout(this.waveBannerTimer);
      this.waveBannerTimer = null;
    }
    if (this.waveBannerEl) {
      this.waveBannerEl.remove();
      this.waveBannerEl = null;
    }
  }

  private showWaveBanner(title: string, subtitle: string, accent = '#f5b942', durationMs = 3200): void {
    if (typeof document === 'undefined') return;
    this.clearWaveBanner();
    const el = document.createElement('div');
    el.style.cssText = [
      'position:fixed',
      'top:68px',
      'left:50%',
      'transform:translateX(-50%)',
      'z-index:1200',
      'pointer-events:none',
      'text-align:center',
      'padding:10px 26px',
      'border-radius:10px',
      'background:rgba(12,17,24,0.88)',
      `border:1.5px solid ${accent}`,
      'box-shadow:0 8px 28px rgba(0,0,0,0.45)',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif',
      'transition:opacity 0.3s ease',
    ].join(';');
    const t = document.createElement('div');
    t.textContent = title;
    t.style.cssText = `font-size:20px;font-weight:800;letter-spacing:1px;color:${accent};`;
    const sub = document.createElement('div');
    sub.textContent = subtitle;
    sub.style.cssText = 'font-size:12px;color:#cbd5e1;margin-top:3px;';
    el.appendChild(t);
    el.appendChild(sub);
    document.body.appendChild(el);
    this.waveBannerEl = el;
    this.waveBannerTimer = window.setTimeout(() => {
      if (this.waveBannerEl === el) {
        el.style.opacity = '0';
        window.setTimeout(() => {
          if (this.waveBannerEl === el) {
            el.remove();
            this.waveBannerEl = null;
          }
        }, 320);
      }
    }, durationMs);
  }

  private getWaveComposition(wave: number): { label: string; isBoss?: boolean; list: EnemyRank[] } {
    const table: { label: string; isBoss?: boolean; list: EnemyRank[] }[] = [
      { label: '沼泽史莱姆 ×2 · 巨型森林蛛 ×1', list: ['bestiary_swamp_slime', 'bestiary_swamp_slime', 'bestiary_giant_spider'] },
      { label: '哥布林矛兵 ×2 · 林地野狼 ×2', list: ['bestiary_goblin_spearman', 'bestiary_goblin_spearman', 'bestiary_forest_wolf', 'bestiary_forest_wolf'] },
      { label: '骷髅弓箭手 ×2 · 荒野土匪 ×2', list: ['bestiary_skeleton_archer', 'bestiary_skeleton_archer', 'bestiary_bandit', 'bestiary_bandit'] },
      { label: '骷髅战士 ×2 · 沼泽丧尸 ×2', list: ['bestiary_skeleton_warrior', 'bestiary_skeleton_warrior', 'bestiary_bog_zombie', 'bestiary_bog_zombie'] },
      { label: '冰霜怨灵 ×2 · 沼泽丧尸 ×2 · 骷髅弓箭手 ×1', list: ['bestiary_ice_wraith', 'bestiary_ice_wraith', 'bestiary_bog_zombie', 'bestiary_bog_zombie', 'bestiary_skeleton_archer'] },
      { label: '精英登场：腐蚀之鹿 ×1 · 骷髅战士 ×2 · 冰霜怨灵 ×1', list: ['bestiary_corrupted_stag', 'bestiary_skeleton_warrior', 'bestiary_skeleton_warrior', 'bestiary_ice_wraith'] },
      { label: '腐蚀之鹿 ×1 · 沼泽丧尸 ×2 · 骷髅弓箭手 ×2', list: ['bestiary_corrupted_stag', 'bestiary_bog_zombie', 'bestiary_bog_zombie', 'bestiary_skeleton_archer', 'bestiary_skeleton_archer'] },
      { label: '⚠️ 小 BOSS：荒冢骑士 ×1 · 哥布林矛兵 ×2', isBoss: true, list: ['bestiary_barrow_knight', 'bestiary_goblin_spearman', 'bestiary_goblin_spearman'] },
      { label: '⚠️ 荒冢骑士 ×1 · 腐蚀之鹿 ×1 · 骷髅战士 ×2', isBoss: true, list: ['bestiary_barrow_knight', 'bestiary_corrupted_stag', 'bestiary_skeleton_warrior', 'bestiary_skeleton_warrior'] },
      { label: '🔥 终极 BOSS：腐朽之王 ×1 · 冰霜怨灵 ×2 · 沼泽丧尸 ×2', isBoss: true, list: ['bestiary_rotting_king', 'bestiary_ice_wraith', 'bestiary_ice_wraith', 'bestiary_bog_zombie', 'bestiary_bog_zombie'] },
    ];
    if (wave <= table.length) return table[wave - 1];
    // 第 11 波起无尽循环（缓慢增强）
    const extraLoop = Math.floor((wave - 1) / 5);
    const base = table[5 + ((wave - 1) % 5)];
    const list: EnemyRank[] = [...base.list];
    for (let i = 0; i < Math.min(3, extraLoop); i++) {
      list.push(i % 2 === 0 ? 'bestiary_skeleton_warrior' : 'bestiary_bog_zombie');
    }
    return {
      label: `${base.label}（无尽强化 +${extraLoop}）`,
      isBoss: base.isBoss,
      list,
    };
  }

  private spawnNextWave(): void {
    this.waveNumber += 1;
    this.wavePending = false;
    const comp = this.getWaveComposition(this.waveNumber);
    const accent = comp.isBoss ? '#ff6b6b' : '#f5b942';
    const title = comp.isBoss ? `第 ${this.waveNumber} 波 · BOSS 降临！` : `第 ${this.waveNumber} 波敌人来袭！`;
    this.showWaveBanner(title, comp.label, accent, 3600);
    soundEngine.playRevealRarity?.(comp.isBoss ? 'mythic' : 'rare');

    const obstacleRects: Phaser.Geom.Rectangle[] = [];
    for (const o of this.obstacles.getChildren()) {
      const obj = o as Phaser.GameObjects.GameObject & { getBounds?: () => Phaser.Geom.Rectangle };
      if (obj.getBounds) obstacleRects.push(obj.getBounds());
    }
    const isClearLine = (x1: number, y1: number, x2: number, y2: number): boolean => {
      const steps = 16;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const px = x1 + (x2 - x1) * t;
        const py = y1 + (y2 - y1) * t;
        for (const b of obstacleRects) {
          if (px >= b.x - 16 && px <= b.x + b.width + 16 && py >= b.y - 16 && py <= b.y + b.height + 16) {
            return false;
          }
        }
      }
      return true;
    };

    for (const rank of comp.list) {
      let tx = this.playerRig.x;
      let ty = this.playerRig.y;
      let found = false;
      const rings: [number, number, number][] = [
        [190, 340, 36],
        [120, 210, 24],
        [75, 130, 16],
      ];
      for (const [minD, maxD, tries] of rings) {
        for (let attempt = 0; attempt < tries; attempt++) {
          const ang = Math.random() * Math.PI * 2;
          const dist = Phaser.Math.Between(minD, maxD);
          const cx = Phaser.Math.Clamp(this.playerRig.x + Math.cos(ang) * dist, 96, WORLD_W - 96);
          const cy = Phaser.Math.Clamp(this.playerRig.y + Math.sin(ang) * dist, 96, WORLD_H - 96);
          if (isClearLine(this.playerRig.x, this.playerRig.y, cx, cy)) {
            tx = cx;
            ty = cy;
            found = true;
            break;
          }
        }
        if (found) break;
      }
      this.spawnEnemy(tx, ty, rank);
    }
  }

  private spawnWaveDrop(x: number, y: number, kind: 'ammo' | 'heal', value: number): void {
    const color = kind === 'ammo' ? 0xfbbf24 : 0x34d399;
    const halo = this.add.circle(0, 0, 11, color, 0.25).setBlendMode(Phaser.BlendModes.ADD);
    const core = this.add.circle(0, 0, 6, color, 0.95).setStrokeStyle(1.5, 0xffffff, 0.9);
    const icon = this.add.text(0, 0, kind === 'ammo' ? '弹' : '+', {
      fontSize: kind === 'ammo' ? '9px' : '12px',
      color: '#0c1118',
      fontStyle: 'bold',
    }).setOrigin(0.5);
    const ct = this.add.container(x, y, [halo, core, icon]).setDepth(680);
    this.tweens.add({ targets: ct, y: y - 5, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.wavePickups.push({ sprite: ct, kind, value, expiresAt: this.time.now + 35000 });
  }

  private updateWaveTest(time: number, delta: number): void {
    if (!this.isWaveTestMap || this.raidEnded) return;
    if (this.wavePending && time >= this.waveNextAt) {
      this.spawnNextWave();
    }
    const dt = delta / 1000;
    for (let i = this.wavePickups.length - 1; i >= 0; i--) {
      const p = this.wavePickups[i];
      if (time >= p.expiresAt) {
        p.sprite.destroy();
        this.wavePickups.splice(i, 1);
        continue;
      }
      const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, p.sprite.x, p.sprite.y);
      if (d <= 110) {
        const pull = (1 - d / 110) * 260 + 90;
        const ang = Phaser.Math.Angle.Between(p.sprite.x, p.sprite.y, this.playerRig.x, this.playerRig.y);
        p.sprite.x += Math.cos(ang) * pull * dt;
        p.sprite.y += Math.sin(ang) * pull * dt;
      }
      if (d <= 22) {
        if (p.kind === 'ammo') {
          this.reserveAmmo += p.value;
          this.spawnDamageNumber(this.playerRig.x, this.playerRig.y - 24, p.value, true);
          eventBus.emit('raid:log', { text: `拾取补给弹药 +${p.value} 发`, tone: 'loot' });
        } else {
          const healed = Math.min(this.maxHp - this.hp, p.value);
          this.hp = Math.min(this.maxHp, this.hp + p.value);
          soundEngine.playHeal();
          eventBus.emit('raid:log', { text: `拾取医疗给养 +${healed || p.value} HP`, tone: 'loot' });
        }
        this.syncHud();
        p.sprite.destroy();
        this.wavePickups.splice(i, 1);
      }
    }
  }

  private bindEvents(): void {
    this.unbindFns.push(
      eventBus.on('catastrophe:purchase', (action) => {
        if (this.raidEnded) return;
        this.catastrophe?.purchase(action);
        this.time.paused = Boolean(this.catastrophe?.shopOpen);
        this.syncHud();
      }),
      eventBus.on('inventory:toggle', (open) => {
        if (this.raidEnded || !this.sys?.isActive()) return;
        this.isPausedByUi = open;
        if (open) {
          this.hideCrosshair();
        } else {
          // 若刚关闭的是「周围地面物资」聚合面板，同步移除已拿走的地面散落物品
          if (this.activeVicinityData) {
            const remainingUids = new Set(this.activeVicinityData.items.map((it) => it.uid));
            const trackedUids = new Set(this.activeVicinityDrops.map((d) => d.itemUid));
            const mp = useMultiplayerStore();
            for (const entry of this.activeVicinityDrops) {
              if (!remainingUids.has(entry.itemUid)) {
                const idx = this.containers.findIndex((c) => c.data.id === entry.containerId);
                if (idx !== -1) {
                  this.containers[idx].groundShadow?.destroy();
                  this.containers[idx].sprite.destroy();
                  this.containers.splice(idx, 1);
                }
                if (mp.isMultiplayerRaid) {
                  mp.sendWs('raid:container_take', {
                    containerId: entry.containerId,
                    itemUid: entry.itemUid,
                  });
                }
              }
            }
            for (const extra of this.activeVicinityData.items) {
              if (!trackedUids.has(extra.uid)) {
                this.dropItemOnGround(extra);
              }
            }
            this.activeVicinityData = null;
            this.activeVicinityDrops = [];
          }
          // 清理已经被捡空的地面丢弃物品，并刷新普通容器开盖/空箱状态
          for (let i = this.containers.length - 1; i >= 0; i--) {
            const c = this.containers[i];
            if (c.data.id.startsWith('drop_') && c.data.items.length === 0) {
              c.groundShadow?.destroy();
              c.sprite.destroy();
              this.containers.splice(i, 1);
            } else {
              this.refreshContainerVisual(c);
            }
          }
        }
      }),
      eventBus.on('player:drop-item', ({ item }) => {
        if (this.raidEnded || !this.sys?.isActive()) return;
        this.dropItemOnGround(item);
      }),
      eventBus.on('player:use-med', ({ healAmount }) => {
        if (this.raidEnded || !this.sys?.isActive()) return;
        if (this.time.now < this.playerPoisonMedUntil) {
          this.playerPoisonMedUntil = 0;
          eventBus.emit('raid:log', { text: '「淬毒」影响：药品生效延迟 1.2s！', tone: 'warn' });
          this.time.delayedCall(1200, () => {
            if (this.raidEnded || !this.sys?.isActive()) return;
            this.hp = Math.min(this.maxHp, this.hp + healAmount);
            soundEngine.playHeal();
            this.syncHud();
          });
          return;
        }
        this.hp = Math.min(this.maxHp, this.hp + healAmount);
        soundEngine.playHeal();
        this.syncHud();
      }),
      eventBus.on('player:loadout-change', (nextLoadout) => {
        if (this.raidEnded || !this.sys?.isActive()) return;
        const weaponChanged = nextLoadout.weapon !== this.loadout.weapon;
        this.loadout = { ...nextLoadout };
        this.armorAffixAgg = aggregateArmorAffixes(this.loadout.headAffixes, this.loadout.bodyAffixes);
        this.maxStamina = Math.max(40, RAID_COMBAT_CONFIG.playerMaxStamina + this.armorAffixAgg.maxStaminaAdd);
        this.stamina = Math.min(this.stamina, this.maxStamina);
        if (weaponChanged) {
          this.usingKnife = !this.loadout.weapon;
        }
        this.playerRig.setLoadout(
          this.usingKnife ? { ...this.loadout, weapon: null } : this.loadout
        );

        this.initPlayerArmorStates(this.loadout);

        if (weaponChanged) {
          this.reloadTimer?.remove(false);
          this.reloadTimer = null;
          this.isReloading = false;
          this.ammoInMag = this.loadout.weapon
            ? (this.getActiveWeaponBallistics()?.magSize ?? 15)
            : 0;
          this.consumePlayerAmmo(0, (val) => {
            this.reserveAmmo = val;
          });
        }
        this.syncHud();
      }),
      eventBus.on('player:ammo-change', ({ ammoLevel, ammoName, reserveAmmo }) => {
        if (this.raidEnded || !this.sys?.isActive()) return;
        this.ammoLevel = ammoLevel;
        this.ammoName = ammoName;
        this.reserveAmmo = reserveAmmo;
        this.syncHud();
      }),
      eventBus.on('touch:move', (vec) => {
        this.touchMoveVec = vec;
        if (Math.hypot(vec.x, vec.y) > 0.05) {
          this.useTouchAim = true;
        }
      }),
      eventBus.on('touch:aim', (aim) => {
        this.touchAimState = aim;
        this.useTouchAim = true;
      }),
      eventBus.on('touch:ads', (ads) => {
        this.touchAdsActive = ads;
        this.useTouchAim = true;
      }),
      eventBus.on('touch:action', ({ type }) => {
        if (this.raidEnded || !this.sys?.isActive() || this.isPausedByUi || this.catastrophe?.shopOpen) return;
        this.useTouchAim = true;
        if (type === 'reload') {
          this.startReload();
        } else if (type === 'interact') {
          if (!this.updatePortals(this.time.now, true)) this.performInteract();
        } else if (type === 'pickup') {
          this.tryPickupWorldProp();
        } else if (type === 'weapon' && this.loadout.weapon) {
          this.usingKnife = false;
          this.setWeaponHolstered(false);
          this.syncHud();
        } else if (type === 'knife') {
          this.usingKnife = true;
          this.setWeaponHolstered(false);
          this.syncHud();
        } else if (type === 'holster') {
          this.setWeaponHolstered(!this.weaponHolstered);
        } else if (type === 'med_ifak') {
          eventBus.emit('player:quick-med', { defId: 'med_ifak' });
        } else if (type === 'med_bandage') {
          eventBus.emit('player:quick-med', { defId: 'med_bandage' });
        } else if (type === 'skill_q' && this.selectedOperatorId === 'genzi') {
          const now = this.time.now;
          if (now >= this.opQCdUntil) {
            this.opQCdUntil = now + GENZI_OPERATOR_CONFIG.tacticalCooldownMs;
            this.opQActiveUntil = now + GENZI_OPERATOR_CONFIG.tacticalDurationMs;
            eventBus.emit('raid:log', { text: '释放「根之隐忍」：移速 +20%，持续 5 秒！', tone: 'info' });
            this.emitOperatorSkillsHud(now);
          }
        } else if (type === 'skill_x' && this.selectedOperatorId === 'genzi') {
          const now = this.time.now;
          if (now >= this.opXCdUntil) {
            this.opXCdUntil = now + GENZI_OPERATOR_CONFIG.ultimateCooldownMs;
            this.opXActiveUntil = now + GENZI_OPERATOR_CONFIG.ultimateDurationMs;
            eventBus.emit('raid:log', { text: '释放「根之愤怒」：10 秒内无限射击（强制 2 级弹）！', tone: 'warn' });
            this.emitOperatorSkillsHud(now);
          }
        }
      })
    );

    const onPointerMove = (pointer: Phaser.Input.Pointer) => {
      if (this.raidEnded || this.isPausedByUi) return;
      if (pointer.wasTouch) {
        this.useTouchAim = true;
        return;
      }
      this.useTouchAim = false;
      this.emitCrosshairUpdate(pointer.x, pointer.y, pointer.rightButtonDown() || this.touchAdsActive, true);
    };
    this.input.on('pointermove', onPointerMove);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      this.reloadTimer?.remove(false);
      this.reloadTimer = null;
      this.input?.off('pointermove', onPointerMove);
      this.hideCrosshair();
      this.unbindFns.forEach((fn) => fn());
      this.unbindFns = [];
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
    this.events.once(Phaser.Scenes.Events.DESTROY, cleanup);
  }

  private emitCrosshairUpdate(
    screenX: number,
    screenY: number,
    isAiming: boolean,
    visible: boolean
  ): void {
    this.lastCrosshairX = screenX;
    this.lastCrosshairY = screenY;
    this.lastCrosshairAiming = isAiming;
    this.lastCrosshairVisible = visible;
    eventBus.emit('crosshair:update', {
      visible,
      screenX,
      screenY,
      isAiming,
      targetSize: (isAiming ? 14 : 28) + this.crosshairRecoil,
    });
  }

  private setupMultiplayer(): void {
    const mp = useMultiplayerStore();
    const auth = useAuthStore();
    if (!mp.isMultiplayerRaid || !mp.currentRoom) return;

    const selfId = auth.user?.id;
    for (const m of mp.currentRoom.members) {
      if (m.userId === selfId) continue;
      const opDef = getOperatorDef(m.operatorId || 'default');
      const loadout = m.loadout ?? { head: null, body: null, weapon: 'weapon_pistol', backpack: null };
      const teammateSpawn = this.getMpSpawnPos(m.spawnIndex ?? 0);
      const rig = new CharacterRig(this, teammateSpawn.x, teammateSpawn.y, loadout, opDef.sheetKey, opDef.walkAnimKey);
      const nameText = this.add
        .text(teammateSpawn.x, teammateSpawn.y - 68, `${m.username}`, {
          fontFamily: 'sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#7dd3fc',
          backgroundColor: '#0b0e12cc',
          padding: { x: 4, y: 1 },
        })
        .setOrigin(0.5)
        .setDepth(9500);
      const hpBarBg = this.add.rectangle(teammateSpawn.x, teammateSpawn.y - 54, 42, 4, 0x1e293b).setDepth(9500);
      const hpBarFill = this.add.rectangle(teammateSpawn.x - 21, teammateSpawn.y - 54, 42, 4, 0x2ecc71).setOrigin(0, 0.5).setDepth(9501);
      this.remotePlayers.set(m.userId, {
        userId: m.userId,
        username: m.username,
        rig,
        nameText,
        hpBarBg,
        hpBarFill,
        targetX: teammateSpawn.x,
        targetY: teammateSpawn.y,
        targetAim: 0,
        moving: false,
        alive: true,
        hp: 100,
        maxHp: 100,
        operatorId: m.operatorId || 'default',
      });
    }

    const unsubMp = mp.onRaidMessage((msg) => {
      if (!this.sys?.isActive() || this.raidEnded) return;
      const t = String(msg.type || '');
      if (t === 'raid:player_state') {
        const uid = Number(msg.userId);
        const rp = this.remotePlayers.get(uid);
        if (!rp) return;
        rp.targetX = Number(msg.x) || rp.targetX;
        rp.targetY = Number(msg.y) || rp.targetY;
        rp.targetAim = Number(msg.aimAngle) || 0;
        rp.moving = Boolean(msg.moving);
        rp.hp = Number(msg.hp) ?? rp.hp;
        rp.maxHp = Number(msg.maxHp) || rp.maxHp;
        rp.alive = msg.alive !== false;
        if (msg.loadout) {
          const l = msg.loadout as EquipmentLoadout;
          rp.rig.setLoadout(msg.usingKnife ? { ...l, weapon: null } : l);
        }
        return;
      }

      if (t === 'raid:player_shoot') {
        const uid = Number(msg.userId);
        const rp = this.remotePlayers.get(uid);
        if (!rp || !rp.alive) return;
        const sx = Number(msg.x) || rp.rig.x;
        const sy = Number(msg.y) || rp.rig.y;
        const ang = Number(msg.angle) || 0;
        if (msg.isKnife) {
          rp.rig.triggerMeleeSlash();
          return;
        }
        const wId = (msg.weaponId as string) || 'weapon_pistol';
        const ammoLevel = Math.max(1, Math.min(6, Number(msg.ammoLevel) || 2));
        const maxRange = Math.max(120, Math.min(1800, Number(msg.range) || 520));
        const speed = Math.max(250, Math.min(2400, Number(msg.speed) || 900));
        const bScale = Math.max(0.5, Math.min(2.5, Number(msg.bulletScale) || 1));
        const color = getBulletTierColor(ammoLevel);
        soundEngine.playShot(wId);
        rp.rig.triggerRecoil?.();

        if (msg.hitscan) {
          const endX = sx + Math.cos(ang) * maxRange;
          const endY = sy + Math.sin(ang) * maxRange;
          const tracer = this.add.graphics().setDepth(9400);
          tracer.lineStyle(2, color, 0.85);
          tracer.lineBetween(sx, sy, endX, endY);
          this.tweens.add({ targets: tracer, alpha: 0, duration: 220, onComplete: () => tracer.destroy() });
          return;
        }

        // 视觉飞行子弹（不造成重复伤害，撞墙或到达射程自动销毁）
        const vb = this.physics.add.image(sx, sy, 'bullet_player');
        vb.setTint(color);
        vb.setScale(bScale);
        vb.setRotation(ang);
        vb.setDepth(sy + 10);
        if (vb.body) {
          this.physics.velocityFromRotation(ang, speed, (vb.body as Phaser.Physics.Arcade.Body).velocity);
        }
        const lifeMs = Math.max(60, Math.round((maxRange / speed) * 1000));
        const destroyVb = () => {
          if (vb.active) vb.destroy();
        };
        this.physics.add.collider(vb, this.obstacles, destroyVb);
        this.physics.add.collider(vb, this.lowObstacles, destroyVb);
        this.time.delayedCall(lifeMs, destroyVb);
        return;
      }

      if (t === 'raid:player_damaged') {
        const targetId = Number(msg.targetId);
        const hpDmg = Number(msg.hpDmg) || 0;
        const armorDmg = Number(msg.armorDmg) || 0;
        if (targetId === selfId) {
          this.hp = Math.max(0, Number(msg.hp) ?? this.hp);
          this.playerRig.flashHit();
          this.spawnDamageNumber(this.playerRig.x, this.playerRig.y - 24, hpDmg + armorDmg, true);
          eventBus.emit('combat:log', {
            side: 'enemy',
            actor: String(msg.attackerName || '玩家'),
            weapon: String(msg.weaponName || '武器'),
            target: '你',
            armorDamage: armorDmg,
            healthDamage: hpDmg,
          });
          this.syncHud();
          if (this.hp <= 0) {
            this.finishRaid('kia');
          }
        } else {
          const rp = this.remotePlayers.get(targetId);
          if (rp) {
            rp.hp = Math.max(0, Number(msg.hp) ?? rp.hp);
            rp.rig.flashHit();
            this.spawnDamageNumber(rp.rig.x, rp.rig.y - 24, hpDmg + armorDmg, false);
          }
        }
        return;
      }

      if (t === 'raid:player_killed') {
        const victimId = Number(msg.victimId);
        const killerId = Number(msg.killerId);
        if (killerId === selfId) this.kills++;
        if (this.crystalLane && victimId !== selfId) {
          this.finishRaid('extracted');
          return;
        }
        const rp = this.remotePlayers.get(victimId);
        if (rp) {
          rp.alive = false;
          rp.rig.setVisible(false);
          rp.nameText.setVisible(false);
          rp.hpBarBg.setVisible(false);
          rp.hpBarFill.setVisible(false);
        }
        eventBus.emit('raid:log', {
          text: `${msg.killerName} 使用 ${msg.weaponName} 淘汰了 ${msg.victimName}`,
          tone: 'danger',
        });
        return;
      }

      if (t === 'raid:death_box_spawned') {
        const box = msg.box as {
          id: string;
          kind: ContainerKind;
          name: string;
          x: number;
          y: number;
          items: InventoryItem[];
          isGroundDrop?: boolean;
        };
        if (!box) return;
        if (this.containers.some((c) => c.data.id === box.id)) return;
        if (box.isGroundDrop && box.items?.[0]) {
          this.spawnGroundItemSprite(box.id, box.x, box.y, box.name, box.items[0]);
          return;
        }
        const sprite = this.physics.add.staticImage(box.x, box.y, 'container_military_crate');
        sprite.setScale(0.56).refreshBody();
        sprite.setDepth(box.y + sprite.displayHeight / 2);
        this.physics.add.collider(this.playerRig, sprite);
        this.containers.push({
          sprite,
          data: {
            id: box.id,
            kind: 'military_crate',
            name: box.name,
            searched: true,
            items: box.items || [],
          },
        });
        eventBus.emit('raid:log', { text: `${box.name} 已掉落`, tone: 'loot' });
        return;
      }

      if (t === 'raid:container_updated') {
        const cid = String(msg.containerId || '');
        const idx = this.containers.findIndex((c) => c.data.id === cid);
        if (idx !== -1) {
          const target = this.containers[idx];
          target.data.items = (msg.items as InventoryItem[]) || [];
          target.data.searched = true;
          const gs = useGameStore();
          if (gs.activeContainer?.id === cid) {
            gs.activeContainer.items = target.data.items;
          }
          if (target.data.id.startsWith('drop_') && target.data.items.length === 0) {
            target.groundShadow?.destroy();
            target.sprite.destroy();
            this.containers.splice(idx, 1);
          } else {
            this.refreshContainerVisual(target);
          }
        }
        return;
      }

      if (t === 'raid:door_toggled') {
        const door = this.doors.find((d) => d.id === String(msg.doorId || ''));
        if (door) {
          this.setDoorOpen(door, Boolean(msg.isOpen), true);
        }
        return;
      }

      if (t === 'raid:enemies_state') {
        if (mp.isHost) return;
        const list = Array.isArray(msg.enemies) ? (msg.enemies as Array<Record<string, unknown>>) : [];
        if (this.crystalLane) {
          const cores = msg.cores as Record<string, number> | undefined;
          if (cores) {
            this.setCoreHp('west', cores.west);
            this.setCoreHp('east', cores.east);
            if (this.raidEnded) return;
          }
          for (const item of list) {
            const side = item.side;
            if ((side !== 'west' && side !== 'east') || !Number.isInteger(item.id)) continue;
            if (this.enemies.some(e => e.netId === item.id)) continue;
            const unit = this.spawnLaneUnit(side, Number(item.x), Number(item.y));
            unit.netId = Number(item.id);
            this.nextEnemyNetId = Math.max(this.nextEnemyNetId, unit.netId + 1);
          }
        }
        const snapshot = new Map<number, Record<string, unknown>>();
        for (const item of list) {
          const id = Number(item.id);
          if (Number.isFinite(id)) snapshot.set(id, item);
        }
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          const enemy = this.enemies[i];
          if (!enemy || enemy.netId === undefined) continue;
          const st = snapshot.get(enemy.netId);
          if (!st || Number(st.hp) <= 0) {
            this.killEnemy(i);
            continue;
          }
          if (this.crystalLane && typeof st.anim === 'string' && st.anim.startsWith(enemy.rank) && this.anims.exists(st.anim)) {
            enemy.sprite.play(st.anim, true);
          }
          enemy.mpTargetX = Number(st.x);
          enemy.mpTargetY = Number(st.y);
          enemy.hp = Math.max(0, Number(st.hp));
          if (Number(st.maxHp) > 0) enemy.maxHp = Number(st.maxHp);
          if (st.arm !== undefined) {
            enemy.armorState.currentDurability = Math.max(0, Number(st.arm));
          }
          if (st.maxArm !== undefined && Number(st.maxArm) >= 0) {
            enemy.armorState.maxDurability = Number(st.maxArm);
          }
          if (st.flipX !== undefined) {
            enemy.sprite.setFlipX(Boolean(st.flipX));
          }
        }
        return;
      }

      if (t === 'raid:enemy_hit_relay') {
        if (!mp.isHost) return;
        const netId = Number(msg.enemyIndex);
        const dmg = Math.max(1, Number(msg.damage) || 10);
        const idx = this.enemies.findIndex((e) => e.netId === netId && e.sprite?.active && e.hp > 0);
        if (idx === -1) return;
        const enemy = this.enemies[idx];
        if (this.crystalLane && enemy.faction !== this.laneSide) return;
        const hit = applyDamageToArmorState(enemy.armorState, dmg, 1, 'playerToEnemy');
        enemy.hp -= hit.healthDamage;
        enemy.alertUntil = this.time.now + 5000;
        this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y, Math.max(1, hit.healthDamage || hit.totalHit), hit.penetrated);
        enemy.sprite.setTint(hit.penetrated ? 0xff6b6b : 0x5dade2);
        this.time.delayedCall(80, () => {
          if (enemy.sprite.active) {
            if (enemy.rank === 'mercenary') enemy.sprite.setTint(0x9bc4ff);
            else if (enemy.rank === 'boss') enemy.sprite.setTint(0xffb86c);
            else if (enemy.rank === 'smuggler') enemy.sprite.setTint(0xf3c64f);
            else enemy.sprite.clearTint();
          }
        });
        if (enemy.hp <= 0) {
          this.killEnemy(idx);
        }
        return;
      }

      if (t === 'raid:catastrophe_state') {
        if (mp.isHost || !this.catastrophe || !msg.state) return;
        this.catastrophe.applySyncState(msg.state as CatastropheSyncState);
        return;
      }

      if (t === 'raid:catastrophe_interact_relay') {
        if (!mp.isHost || !this.catastrophe) return;
        this.catastrophe.interactById(String(msg.consoleId || ''));
        mp.sendWs('raid:catastrophe_sync', { state: this.catastrophe.getSyncState() });
        return;
      }

      if (t === 'raid:host_changed') {
        const hostName = String(msg.hostName || '队友');
        const isNowMe = Number(msg.hostId) === selfId;
        eventBus.emit('raid:log', {
          text: isNowMe ? `房主已切换为你，已接管战局怪物控制` : `房主已切换为 ${hostName}`,
          tone: 'info',
        });
        return;
      }

      if (t === 'raid:player_left' || t === 'raid:player_extracted') {
        const uid = Number(msg.userId);
        if (this.crystalLane && uid !== selfId && t === 'raid:player_left') {
          this.finishRaid('extracted');
          return;
        }
        const rp = this.remotePlayers.get(uid);
        if (rp) {
          rp.alive = false;
          rp.rig.setVisible(false);
          rp.nameText.setVisible(false);
          rp.hpBarBg.setVisible(false);
          rp.hpBarFill.setVisible(false);
        }
        eventBus.emit('raid:log', {
          text: t === 'raid:player_extracted' ? `${msg.username} 已成功撤离战区` : `${msg.username} 已断开连接`,
          tone: 'info',
        });
      }
    });

    this.unbindFns.push(unsubMp);
    this.unbindFns.push(() => {
      for (const rp of this.remotePlayers.values()) {
        rp.rig.destroy();
        rp.nameText.destroy();
        rp.hpBarBg.destroy();
        rp.hpBarFill.destroy();
      }
      this.remotePlayers.clear();
    });
  }

  private updateMultiplayer(time: number): void {
    const mp = useMultiplayerStore();
    if (!mp.isMultiplayerRaid) return;

    for (const rp of this.remotePlayers.values()) {
      if (!rp.alive) continue;
      rp.rig.x = Phaser.Math.Linear(rp.rig.x, rp.targetX, 0.28);
      rp.rig.y = Phaser.Math.Linear(rp.rig.y, rp.targetY, 0.28);
      rp.rig.updateRig(time, rp.moving, rp.targetAim);
      rp.nameText.setPosition(rp.rig.x, rp.rig.y - 68);
      rp.hpBarBg.setPosition(rp.rig.x, rp.rig.y - 54);
      rp.hpBarFill.setPosition(rp.rig.x - 21, rp.rig.y - 54);
      const ratio = rp.maxHp > 0 ? Math.max(0, Math.min(1, rp.hp / rp.maxHp)) : 0;
      rp.hpBarFill.width = Math.round(42 * ratio);
    }

    if (time - this.mpStateSyncAt >= 50) {
      this.mpStateSyncAt = time;
      const armorCur =
        (this.headArmorState?.currentDurability ?? 0) + (this.bodyArmorState?.currentDurability ?? 0);
      const armorMax =
        (this.headArmorState?.maxDurability ?? 0) + (this.bodyArmorState?.maxDurability ?? 0);
      mp.sendWs('raid:state', {
        x: Math.round(this.playerRig.x),
        y: Math.round(this.playerRig.y),
        aimAngle: Number((this.weaponHolstered ? this.lastMoveAngle : this.lastAimAngle).toFixed(2)),
        moving: this.lastPlayerMoving,
        usingKnife: this.usingKnife || this.weaponHolstered,
        hp: this.hp,
        maxHp: this.maxHp,
        armor: armorCur,
        maxArmor: armorMax,
        loadout: this.loadout,
        operatorId: this.selectedOperatorId,
      });
    }

    // 房主每 100ms 同步一次敌人位置/血量/护甲给所有队友
    if (mp.isHost && time - this.mpEnemySyncAt >= 100) {
      this.mpEnemySyncAt = time;
      const enemiesPayload = [];
      for (const e of this.enemies) {
        if (!e || !e.sprite?.active || e.hp <= 0 || e.netId === undefined) continue;
        enemiesPayload.push({
          id: e.netId,
          ...(this.crystalLane && { side: e.faction, anim: e.sprite.anims.currentAnim?.key }),
          x: Math.round(e.sprite.x),
          y: Math.round(e.sprite.y),
          hp: Math.round(e.hp),
          maxHp: Math.round(e.maxHp),
          arm: Math.round(e.armorState.currentDurability),
          maxArm: Math.round(e.armorState.maxDurability),
          flipX: e.sprite.flipX ? 1 : 0,
        });
      }
      mp.sendWs('raid:enemies_sync', { enemies: enemiesPayload, ...(this.crystalLane && { cores: this.coreHp }) });
    }

    // 房主每 150ms 同步一次大灾变阶段/目标/倒计时/闸门/商店状态
    if (mp.isHost && this.catastrophe && time - this.mpCatastropheSyncAt >= 150) {
      this.mpCatastropheSyncAt = time;
      mp.sendWs('raid:catastrophe_sync', { state: this.catastrophe.getSyncState() });
    }
  }

  private hideCrosshair(): void {
    if (!this.lastCrosshairVisible) return;
    this.lastCrosshairVisible = false;
    this.lastCrosshairAiming = false;
    eventBus.emit('crosshair:update', {
      visible: false,
      screenX: this.lastCrosshairX,
      screenY: this.lastCrosshairY,
      isAiming: false,
      targetSize: 28,
    });
  }

  update(time: number, delta: number): void {
    if (this.raidEnded) {
      this.hideCrosshair();
      return;
    }

    if (this.godMode) {
      this.hp = this.maxHp;
      this.playerBleedUntil = 0;
      if (this.headArmorState) this.headArmorState.currentDurability = this.headArmorState.maxDurability;
      if (this.bodyArmorState) this.bodyArmorState.currentDurability = this.bodyArmorState.maxDurability;
    }

    const body = this.playerRig.body as Phaser.Physics.Arcade.Body;

    if (Phaser.Input.Keyboard.JustDown(this.keys.TAB) && !this.catastrophe?.shopOpen) {
      this.isPausedByUi = !this.isPausedByUi;
      eventBus.emit('inventory:toggle', this.isPausedByUi);
    }

    this.updateMultiplayer(time);
    this.updateWaveTest(time, delta);

    if (this.isPausedByUi || this.catastrophe?.shopOpen) {
      if (this.catastrophe?.shopOpen) this.time.paused = true;
      const mp = useMultiplayerStore();
      if (!mp.isMultiplayerRaid && !this.physics.world.isPaused) {
        this.physics.world.pause();
      }
      body.setVelocity(0, 0);
      this.hideCrosshair();
      this.playerRig.updateRig(time, false, 0);
      return;
    }
    if (this.physics.world.isPaused) {
      this.physics.world.resume();
    }
    this.catastrophe?.update(delta);
    this.updateTiledOccluders(delta);
    this.updateWorldPropPickups();
    this.weatherController?.update(delta, this.playerIndoors);
    this.updatePortals(time);
    if (this.raidEnded) return;

    this.handleQuickKeys();
    if (this.playerBleedUntil > time && time >= this.playerBleedTickAt) {
      this.playerBleedTickAt = time + 1000;
      const dotDmg = Math.max(1, Math.round(3 * (1 - this.armorAffixAgg.dotResist)));
      this.hp = Math.max(0, this.hp - dotDmg);
      this.spawnDamageNumber(this.playerRig.x, this.playerRig.y - 12, 3, true);
      eventBus.emit('combat:log', {
        side: 'enemy',
        actor: '流血效果',
        target: '玩家',
        healthDamage: 3,
        tags: ['流血'],
      });
      if (this.hp <= 0) {
        this.finishRaid('kia');
        return;
      }
    }
    const moving = this.handleMovement(delta, body);
    this.lastPlayerMoving = moving;
    if (this.armorAffixAgg.autoRepairPerSec > 0 && time - this.lastPlayerDamagedAt >= 5000) {
      if (time - this.lastArmorAutoRepairAt >= 1000) {
        this.lastArmorAutoRepairAt = time;
        const amt = this.armorAffixAgg.autoRepairPerSec;
        if (this.bodyArmorState && this.bodyArmorState.currentDurability < this.bodyArmorState.maxDurability) {
          this.bodyArmorState.currentDurability = Math.min(
            this.bodyArmorState.maxDurability,
            this.bodyArmorState.currentDurability + amt
          );
        } else if (this.headArmorState && this.headArmorState.currentDurability < this.headArmorState.maxDurability) {
          this.headArmorState.currentDurability = Math.min(
            this.headArmorState.maxDurability,
            this.headArmorState.currentDurability + amt
          );
        }
        eventBus.emit('player:armor-sync', {
          headCurrent: this.headArmorState?.currentDurability ?? 0,
          bodyCurrent: this.bodyArmorState?.currentDurability ?? 0,
        });
      }
    }
    // 遇到敌人自动掏出武器（警戒半径 420px）
    if (this.weaponHolstered && this.enemies.some((en) => Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, en.sprite.x, en.sprite.y) <= 420)) {
      this.setWeaponHolstered(false, 'auto');
    }

    this.updateOperatorSkills(time, moving);
    const aimAngle = this.handleAimAndShoot(time);
    const bodyNow = this.playerRig.body as Phaser.Physics.Arcade.Body;
    if (moving && (Math.abs(bodyNow.velocity.x) > 1 || Math.abs(bodyNow.velocity.y) > 1)) {
      this.lastMoveAngle = Math.atan2(bodyNow.velocity.y, bodyNow.velocity.x);
    }
    this.playerRig.updateRig(time, moving, this.weaponHolstered ? this.lastMoveAngle : aimAngle);
    if (this.weaponHolstered) {
      this.aimRangeGfx?.clear();
    } else {
      this.updateAimRangeLine(aimAngle);
    }
    this.updateHeadAmmoUi();
    this.updateBushes();

    this.handleReload();
    this.handleInteract();
    this.updateBullets(time);
    this.updateEnemies(time);
    this.emitRaidWorldLabels();
    this.updateTargetEnemyLock();
    this.updateExtraction(time, delta);

    this.hudSyncTimer += delta;
    if (this.hudSyncTimer >= 100) {
      this.hudSyncTimer = 0;
      this.syncHud();
    }

    const pointer = this.input.activePointer;
    const isAiming = pointer.rightButtonDown() || this.touchAdsActive;
    if (this.useTouchAim || this.weaponHolstered) {
      if (this.lastCrosshairVisible) {
        this.hideCrosshair();
      }
    } else {
      const movedEnough =
        Math.hypot(pointer.x - this.lastCrosshairX, pointer.y - this.lastCrosshairY) > 0.5;
      if (!this.lastCrosshairVisible || movedEnough || isAiming !== this.lastCrosshairAiming) {
        this.emitCrosshairUpdate(pointer.x, pointer.y, isAiming, true);
      }
    }
  }

  private handleQuickKeys(): void {
    if (Phaser.Input.Keyboard.JustDown(this.keys.X)) {
      this.setWeaponHolstered(!this.weaponHolstered);
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.ONE) && this.loadout.weapon) {
      this.usingKnife = false;
      this.setWeaponHolstered(false);
      this.syncHud();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) {
      this.usingKnife = true;
      this.setWeaponHolstered(false);
      this.syncHud();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.FOUR)) {
      eventBus.emit('player:quick-med', { defId: 'med_ifak' });
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.FIVE)) {
      eventBus.emit('player:quick-med', { defId: 'med_bandage' });
    }
    if (this.selectedOperatorId === 'genzi') {
      const now = this.time.now;
      const gStats = getGenziEffectiveStats(this.selectedOperatorUpgrades);
      if (Phaser.Input.Keyboard.JustDown(this.keys.F) && now >= this.opQCdUntil) {
        this.opQCdUntil = now + gStats.tacticalCooldownMs;
        this.opQActiveUntil = now + gStats.tacticalDurationMs;
        eventBus.emit('raid:log', {
          text: `释放「根之隐忍」：移速 +${Math.round(gStats.tacticalSpeedBonus * 100)}%，持续 ${(gStats.tacticalDurationMs / 1000).toFixed(1)} 秒！`,
          tone: 'info',
        });
        this.emitOperatorSkillsHud(now);
      }
      if (Phaser.Input.Keyboard.JustDown(this.keys.G) && now >= this.opXCdUntil) {
        this.opXCdUntil = now + gStats.ultimateCooldownMs;
        this.opXActiveUntil = now + gStats.ultimateDurationMs;
        eventBus.emit('raid:log', {
          text: `释放「根之愤怒」：${(gStats.ultimateDurationMs / 1000).toFixed(0)} 秒内无限射击（强制 ${gStats.ultimateAmmoTier} 级弹）！`,
          tone: 'warn',
        });
        this.emitOperatorSkillsHud(now);
      }
    }
  }

  private setWeaponHolstered(holstered: boolean, reason?: 'auto' | 'manual'): void {
    if (this.weaponHolstered === holstered) return;
    this.weaponHolstered = holstered;
    if (holstered) {
      this.playerRig.setLoadout({ ...this.loadout, weapon: null });
      this.aimRangeGfx?.clear();
      this.hideCrosshair();
      eventBus.emit('raid:log', { text: '已收起武器（探索视角）', tone: 'info' });
    } else {
      this.playerRig.setLoadout(this.usingKnife ? { ...this.loadout, weapon: null } : this.loadout);
      eventBus.emit('raid:log', {
        text: reason === 'auto' ? '发现敌情，自动掏出武器！' : '已掏出武器（战斗视角）',
        tone: reason === 'auto' ? 'warn' : 'info',
      });
    }
    const targetZoom = holstered ? this.baseCameraZoom : this.baseCameraZoom * 0.88;
    this.tweens.killTweensOf(this.cameras.main);
    this.tweens.add({
      targets: this.cameras.main,
      zoom: targetZoom,
      duration: 200,
      ease: 'Sine.Out',
      onUpdate: () => this.syncTodOverlaySize(),
      onComplete: () => this.syncTodOverlaySize(),
    });
    this.syncHud();
  }

  private updateOperatorSkills(time: number, moving: boolean): void {
    if (this.selectedOperatorId !== 'genzi') return;
    const cfg = getGenziEffectiveStats(this.selectedOperatorUpgrades);
    if (this.hp < this.opLastHpSeen) {
      this.opIdleSinceMs = time;
    }
    this.opLastHpSeen = this.hp;

    const hpCap = Math.round(this.maxHp * cfg.passiveHpCapRatio);
    if (moving || this.hp >= hpCap) {
      this.opIdleSinceMs = time;
    } else if (time - this.opIdleSinceMs >= cfg.passiveIdleDelayMs) {
      if (time - this.opLastHealTickMs >= cfg.passiveHealIntervalMs) {
        this.opLastHealTickMs = time;
        const healAmt = Math.min(cfg.passiveHealAmount, hpCap - this.hp);
        if (healAmt > 0) {
          this.hp += healAmt;
          this.opLastHpSeen = this.hp;
          this.spawnDamageNumber(this.playerRig.x, this.playerRig.y - 26, healAmt, true);
        }
      }
    }

    const ultActive = time < this.opXActiveUntil;
    if (ultActive) {
      if (!this.opUltAura || !this.opUltAura.active) {
        this.opUltAura = this.add
          .circle(this.playerRig.x, this.playerRig.y + 18, 28, 0xff5a1f, 0.16)
          .setStrokeStyle(2, 0xff7a29, 0.85)
          .setDepth(this.playerRig.y - 2);
      }
      const pulse = 1 + Math.sin(time * 0.015) * 0.08;
      this.opUltAura
        .setPosition(this.playerRig.x, this.playerRig.y + 18)
        .setScale(pulse)
        .setDepth(this.playerRig.y - 2);
    } else if (this.opUltAura) {
      this.opUltAura.destroy();
      this.opUltAura = null;
    this.playerPoisonMedUntil = 0;
    this.lastPlayerDamagedAt = 0;
    this.emergencyCoatUsed = false;
    this.emergencyCoatUntil = 0;
    this.emptyMagFrenzyUntil = 0;
    this.lastArmorAutoRepairAt = 0;
    this.armorAffixAgg = aggregateArmorAffixes(this.loadout.headAffixes, this.loadout.bodyAffixes);
    this.maxStamina = Math.max(40, RAID_COMBAT_CONFIG.playerMaxStamina + this.armorAffixAgg.maxStaminaAdd);
    this.stamina = this.maxStamina;
    }
  }

  private emitOperatorSkillsHud(now: number): void {
    if (this.selectedOperatorId !== 'genzi') {
      eventBus.emit('operator:skills-update', null);
      return;
    }
    const cfg = getGenziEffectiveStats(this.selectedOperatorUpgrades);
    const def = getOperatorDef('genzi');
    const hpCap = Math.round(this.maxHp * cfg.passiveHpCapRatio);
    const passiveActive = this.hp < hpCap && now - this.opIdleSinceMs >= cfg.passiveIdleDelayMs;
    eventBus.emit('operator:skills-update', {
      operatorId: 'genzi',
      operatorName: def.name,
      avatarSrc: def.avatarSrc,
      passiveActive,
      passiveLabel: '根之呼吸',
      tacticalKey: 'F',
      tacticalName: def.tactical?.name ?? '根之隐忍',
      tacticalCdLeftMs: Math.max(0, this.opQCdUntil - now),
      tacticalCdTotalMs: cfg.tacticalCooldownMs,
      tacticalActiveLeftMs: Math.max(0, this.opQActiveUntil - now),
      ultimateKey: 'G',
      ultimateName: def.ultimate?.name ?? '根之愤怒',
      ultimateCdLeftMs: Math.max(0, this.opXCdUntil - now),
      ultimateCdTotalMs: cfg.ultimateCooldownMs,
      ultimateActiveLeftMs: Math.max(0, this.opXActiveUntil - now),
    });
  }

  private handleMovement(delta: number, body: Phaser.Physics.Arcade.Body): boolean {
    let vx = 0;
    let vy = 0;
    if (this.keys.A.isDown) vx -= 1;
    if (this.keys.D.isDown) vx += 1;
    if (this.keys.W.isDown) vy -= 1;
    if (this.keys.S.isDown) vy += 1;

    const touchMag = Math.hypot(this.touchMoveVec.x, this.touchMoveVec.y);
    if (touchMag > 0.05) {
      vx = this.touchMoveVec.x;
      vy = this.touchMoveVec.y;
    }

    const moving = vx !== 0 || vy !== 0;
    const isAiming = this.input.activePointer.rightButtonDown() || this.touchAdsActive;
    const sprinting =
      moving && !isAiming && (this.keys.SHIFT.isDown || this.touchMoveVec.sprint) && this.stamina > 5;

    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - (delta / 1000) * 28);
    } else {
      this.stamina = Math.min(this.maxStamina, this.stamina + (delta / 1000) * 18);
    }

    const activeBallistics = !this.usingKnife ? this.getActiveWeaponBallistics() : null;
    const penalty = activeBallistics?.moveSpeedPenalty ?? 0;
    const baseSpeed = sprinting ? RAID_COMBAT_CONFIG.sprintSpeed : RAID_COMBAT_CONFIG.walkSpeed;
    const aimMult = isAiming
      ? Math.min(0.85, 0.5 * (activeBallistics?.affixesAgg?.aimMoveMult ?? 1))
      : 1;
    const concussMult = this.time.now < this.playerSlowUntil ? 0.8 : 1;
    const acidMult =
      this.time.now < this.playerAcidSlowUntil
        ? Math.max(0.3, 1 - ACID_SAC_BEAST_CONFIG.puddleSlowFactor)
        : 1;
    const opSpeedMult =
      this.selectedOperatorId === 'genzi' && this.time.now < this.opQActiveUntil
        ? 1 + getGenziEffectiveStats(this.selectedOperatorUpgrades).tacticalSpeedBonus
        : 1;
    const armorSpeedMult = Math.max(0.45, 1 + this.armorAffixAgg.moveSpeedBonus);
    const coatSpeedMult =
      this.time.now < this.emergencyCoatUntil
        ? 1 + this.armorAffixAgg.emergencyCoatSpeedBonus
        : 1;
    const frenzySpeedMult = this.time.now < this.emptyMagFrenzyUntil ? 1.25 : 1;
    const reloadPenMult =
      this.isReloading && this.armorAffixAgg.reloadMovePenalty > 0
        ? Math.max(0.3, 1 - this.armorAffixAgg.reloadMovePenalty)
        : 1;
    const meleeSlowMult =
      this.time.now < this.meleeSlowUntil || this.axeChargeActive
        ? 0.5
        : this.knifeChargeActive
          ? 0.7
          : 1;
    const speed =
      baseSpeed *
      aimMult *
      concussMult *
      acidMult *
      opSpeedMult *
      armorSpeedMult *
      coatSpeedMult *
      frenzySpeedMult *
      reloadPenMult *
      meleeSlowMult *
      (1 - penalty);
    if (this.time.now < this.meleeLungeUntil) {
      body.setVelocity(this.meleeLungeVx, this.meleeLungeVy);
    } else if (moving) {
      const len = Math.hypot(vx, vy);
      body.setVelocity((vx / len) * speed, (vy / len) * speed);
      if (sprinting && this.time.now - this.lastFootDustAt > 140) {
        this.lastFootDustAt = this.time.now;
        const dust = this.add
          .circle(
            this.playerRig.x + Phaser.Math.Between(-6, 6),
            this.playerRig.y + 30,
            Phaser.Math.Between(3, 5),
            0x8b7e6d,
            0.42
          )
          .setDepth(this.playerRig.y - 4);
        this.tweens.add({
          targets: dust,
          x: dust.x - (vx / len) * 14,
          y: dust.y - (vy / len) * 8 - 4,
          scale: 1.9,
          alpha: 0,
          duration: 280,
          onComplete: () => dust.destroy(),
        });
      }
    } else {
      body.setVelocity(0, 0);
    }
    this.crosshairRecoil = Math.max(0, this.crosshairRecoil - delta * 0.09);
    return moving;
  }

  private handleAimAndShoot(time: number): number {
    const pointer = this.input.activePointer;
    let angle = this.lastAimAngle;

    if (this.useTouchAim) {
      if (this.touchAimState.active && this.touchAimState.angle !== null) {
        angle = this.touchAimState.angle;
        this.lastAimAngle = angle;
      } else if (Math.hypot(this.touchMoveVec.x, this.touchMoveVec.y) > 0.15) {
        angle = Math.atan2(this.touchMoveVec.y, this.touchMoveVec.x);
        this.lastAimAngle = angle;
      }
    } else {
      const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      angle = Phaser.Math.Angle.Between(
        this.playerRig.x,
        this.playerRig.y - 6,
        worldPoint.x,
        worldPoint.y
      );
      this.lastAimAngle = angle;
    }

    const isAiming = pointer.rightButtonDown() || this.touchAdsActive;

    const leftDown = this.useTouchAim ? this.touchAimState.firing : pointer.leftButtonDown();
    const justPressed = leftDown && !this.wasLeftDown;
    this.wasLeftDown = leftDown;

    if (!leftDown || this.isReloading) return angle;

    if (this.weaponHolstered) {
      this.setWeaponHolstered(false);
    }

    const weaponId = this.loadout.weapon;
    const rawBallistics = !this.usingKnife ? this.getActiveWeaponBallistics() : null;
    if (!weaponId || this.usingKnife || !rawBallistics) {
      // 消防斧专属：按住右键蓄力，松开释放 360° 旋风重击（消耗体力，无额外冷却）
      if (weaponId === 'weapon_fire_axe' && !this.usingKnife && !this.useTouchAim) {
        const rightDown = pointer.rightButtonDown();
        if (rightDown && !this.axeChargeActive) {
          if (this.stamina >= 25) {
            this.axeChargeActive = true;
            this.axeChargeStartAt = time;
          } else if (time - this.axeChargeWarnAt > 800) {
            this.axeChargeWarnAt = time;
            this.spawnFloatingBanner(this.playerRig.x, this.playerRig.y - 36, '体力不足', '#fca5a5');
          }
        } else if (this.axeChargeActive && rightDown) {
          this.updateAxeChargeRing(time);
        } else if (this.axeChargeActive && !rightDown) {
          const heldMs = time - this.axeChargeStartAt;
          this.axeChargeActive = false;
          this.axeChargeGfx?.clear();
          // 必须蓄满（>= 800ms）才能释放重击
          if (heldMs >= 800 && this.stamina >= 25) {
            this.performAxeSpin(heldMs);
            return angle;
          }
        }
      } else if (this.axeChargeActive) {
        this.axeChargeActive = false;
        this.axeChargeGfx?.clear();
      }
      // 战术匕首专属：按住右键 480ms 满蓄，松开释放滑步突进穿刺（消耗 18 体力）
      if (weaponId === 'weapon_knife' && !this.useTouchAim) {
        const rightDown = pointer.rightButtonDown();
        if (rightDown && !this.knifeChargeActive) {
          if (this.stamina >= 18) {
            this.knifeChargeActive = true;
            this.knifeChargeStartAt = time;
          } else if (time - this.axeChargeWarnAt > 800) {
            this.axeChargeWarnAt = time;
            this.spawnFloatingBanner(this.playerRig.x, this.playerRig.y - 36, '体力不足', '#fca5a5');
          }
        } else if (this.knifeChargeActive && rightDown) {
          this.updateKnifeChargeBar(time, angle);
        } else if (this.knifeChargeActive && !rightDown) {
          const heldMs = time - this.knifeChargeStartAt;
          this.knifeChargeActive = false;
          this.axeChargeGfx?.clear();
          this.knifeIndicatorGfx?.clear();
          if (heldMs >= 480 && this.stamina >= 18) {
            this.performKnifeLunge(angle);
            return angle;
          }
        }
      } else if (this.knifeChargeActive) {
        this.knifeChargeActive = false;
        this.axeChargeGfx?.clear();
        this.knifeIndicatorGfx?.clear();
      }
      if (this.axeChargeActive || this.knifeChargeActive) return angle;
      if (time - this.lastShotAt < this.meleeCooldownMs) return angle;
      this.lastShotAt = time;
      this.performKnifeSlash(angle);
      return angle;
    }
    if (this.axeChargeActive || this.knifeChargeActive) {
      this.axeChargeActive = false;
      this.knifeChargeActive = false;
      this.axeChargeGfx?.clear();
    }

    const ballistics: EffectiveWeaponBallistics = rawBallistics;
    const agg = ballistics.affixesAgg;

    if (ballistics.fireMode === 'semi' && !justPressed) return angle;
    if (time - this.lastShotAt < ballistics.fireIntervalMs) return angle;

    if (this.jammedByCurse) {
      if (justPressed) {
        this.triggerDryFire(time);
        eventBus.emit('raid:log', { text: '枪械卡壳中！请按 R 换弹解除', tone: 'warn' });
      }
      return angle;
    }

    const genziUltActive =
      this.selectedOperatorId === 'genzi' && time < this.opXActiveUntil;

    if (!ballistics.infiniteAmmo && !genziUltActive) {
      if (this.ammoInMag <= 0) {
        if (justPressed) {
          this.startReload();
        }
        return angle;
      }
      // M10 诅咒哑弹：最后 25% 弹匣有 20% 概率卡壳
      if (
        agg?.hasCursedJam &&
        this.ammoInMag <= Math.max(1, Math.ceil(ballistics.magSize * 0.25)) &&
        Math.random() < 0.2
      ) {
        this.jammedByCurse = true;
        this.lastShotAt = time;
        this.triggerDryFire(time);
        eventBus.emit('raid:log', { text: '触发「诅咒哑弹」卡壳！请按 R 换弹', tone: 'warn' });
        return angle;
      }
      // A47 漏气导气孔：哑火判定
      if (agg && agg.misfireChance > 0 && Math.random() < agg.misfireChance) {
        this.lastShotAt = time;
        this.triggerDryFire(time);
        return angle;
      }
      // A21 节弹扳机：概率不消耗弹药
      const freeShot = Boolean(agg && agg.freeShotChance > 0 && Math.random() < agg.freeShotChance);
      if (!freeShot) {
        this.ammoInMag -= 1;
        if (this.ammoInMag <= 0 && this.armorAffixAgg.hasEmptyMagFrenzy) {
          this.emptyMagFrenzyUntil = time + 2000;
          eventBus.emit('raid:log', { text: '「空仓狂暴」触发！移速+25%、换弹翻倍 2s', tone: 'info' });
        }
      }
    }

    this.firedSinceReload += 1;
    // M7 嗜血献祭：每次开火消耗自身 1 HP（最低保留 1 血）
    if (agg?.hasBloodSacrifice && this.hp > 1) {
      this.hp = Math.max(1, this.hp - 1);
    }

    this.lastShotAt = time;
    this.playerRig.triggerRecoil();
    soundEngine.playShot(weaponId);
    this.shotPings.push({ x: this.playerRig.x, y: this.playerRig.y, expiresAt: time + 2200 });

    const muzzle = this.playerRig.getMuzzleWorldPosition(angle);
    const grip = this.playerRig.getWeaponGripWorldPosition();
    this.spawnMuzzleFlash(muzzle.x, muzzle.y, angle, weaponId);
    this.spawnShellCasing(grip.x, grip.y, angle, weaponId);
    this.crosshairRecoil = Math.min(
      22,
      this.crosshairRecoil +
        (weaponId === 'weapon_shotgun'
          ? 14
          : weaponId === 'weapon_sniper' || weaponId === 'weapon_dmr'
            ? 12
            : weaponId === 'weapon_rpk' || weaponId === 'weapon_rifle' || weaponId === 'weapon_m4a1'
              ? 7
              : 5)
    );
    const baseShake =
      weaponId === 'weapon_shotgun' || weaponId === 'weapon_m24'
        ? 0.0045
        : weaponId === 'weapon_rpk' || weaponId === 'weapon_ak74' || weaponId === 'weapon_ar'
          ? 0.0022
          : 0.0014;
    const shakeIntensity = baseShake * (agg?.shakeMult ?? 1);
    this.cameras.main.shake(55, shakeIntensity);

    const pxPerM = RAID_COMBAT_CONFIG.pxPerMeter;
    const speedPx = ballistics.bulletSpeedMps * RAID_COMBAT_CONFIG.bulletSpeedScale;
    const maxRangePx = ballistics.maxRangeM * pxPerM;
    const falloffStartPx = ballistics.falloffStartM * pxPerM;
    const knockbackPx = ballistics.enemyKnockbackM * 18;
    const baseSpreadRad = isAiming ? ballistics.aimSpread : ballistics.hipSpread;
    const spreadRad = baseSpreadRad * (1 - this.armorAffixAgg.spreadReduce);
    // M1 双发扳机：25% 概率免费多射一发
    const extraDoubleShot = agg?.hasDoubleTrigger && Math.random() < 0.25 ? 1 : 0;
    const pellets = (ballistics.pelletCount ?? 1) + extraDoubleShot;
    const rawDmgPerPellet = ballistics.pelletDamage ?? ballistics.damage;
    const shotAmmoTier = genziUltActive
      ? getGenziEffectiveStats(this.selectedOperatorUpgrades).ultimateAmmoTier
      : (this.ammoLevel as GearTier);
    let dmgWithAmmo = calcAmmoDamage(rawDmgPerPellet, shotAmmoTier);
    // A20 战术预备仓：换弹后首枪伤害加成
    if (this.postReloadShotReady) {
      this.postReloadShotReady = false;
      if (agg && agg.postReloadNextShotBonus > 0) {
        dmgWithAmmo = Math.round(dmgWithAmmo * (1 + agg.postReloadNextShotBonus));
      }
    }

    const weaponCaliber: AmmoCaliber = getItemDef(weaponId).ammoCaliber ?? 'pistol';
    const bulletScale = agg?.bulletScaleMult ?? 1;
    const isHitscan = Boolean(ballistics.piercing && ballistics.tracer);

    for (let i = 0; i < pellets; i++) {
      // A22 弹丸升级：10% 概率将射出的子弹升级为词条对应品阶等级（只升不降）
      let effectiveBulletTier: number = shotAmmoTier;
      if (agg && agg.pelletUpgradeTier > 0 && Math.random() < 0.1) {
        effectiveBulletTier = Math.max(effectiveBulletTier, agg.pelletUpgradeTier);
      }

      const pelletSpread =
        pellets > 1 ? spreadRad * Phaser.Math.FloatBetween(0.6, 1.4) : spreadRad;
      const spread = Phaser.Math.FloatBetween(-pelletSpread, pelletSpread);
      const shotAngle = angle + spread;
      const sx = muzzle.x;
      const sy = muzzle.y;

      if (isHitscan) {
        this.fireHitscanRay(
          sx,
          sy,
          shotAngle,
          maxRangePx,
          dmgWithAmmo,
          effectiveBulletTier,
          falloffStartPx,
          ballistics.falloffMultiplier,
          knockbackPx,
          ballistics.specialEffect,
          time,
          agg,
          weaponCaliber
        );
        const mpHs = useMultiplayerStore();
        if (mpHs.isMultiplayerRaid) {
          mpHs.sendWs('raid:shoot', {
            x: Math.round(sx),
            y: Math.round(sy),
            angle: Number(shotAngle.toFixed(3)),
            weaponId,
            isKnife: false,
            ammoLevel: effectiveBulletTier,
            range: Math.round(maxRangePx),
            hitscan: true,
          });
        }
        continue;
      }

      if (ballistics.tracer) {
        const tracerG = this.add.graphics().setDepth(9400);
        tracerG.lineStyle(2, getBulletTierColor(effectiveBulletTier), 0.85);
        tracerG.lineBetween(
          sx,
          sy,
          sx + Math.cos(shotAngle) * maxRangePx,
          sy + Math.sin(shotAngle) * maxRangePx
        );
        this.tweens.add({
          targets: tracerG,
          alpha: 0,
          duration: 500,
          onComplete: () => tracerG.destroy(),
        });
      }

      this.spawnBullet(
        sx,
        sy,
        shotAngle,
        speedPx,
        dmgWithAmmo,
        maxRangePx,
        true,
        effectiveBulletTier,
        falloffStartPx,
        ballistics.falloffMultiplier,
        knockbackPx,
        Boolean(ballistics.piercing),
        ballistics.specialEffect,
        agg,
        bulletScale,
        weaponCaliber
      );
      const mp = useMultiplayerStore();
      if (mp.isMultiplayerRaid) {
        mp.sendWs('raid:shoot', {
          x: Math.round(sx),
          y: Math.round(sy),
          angle: Number(shotAngle.toFixed(3)),
          weaponId,
          isKnife: false,
          ammoLevel: effectiveBulletTier,
          speed: Math.round(speedPx),
          range: Math.round(maxRangePx),
          bulletScale,
          hitscan: false,
        });
      }
    }
    return angle;
  }

  private fireHitscanRay(
    sx: number,
    sy: number,
    angle: number,
    maxRangePx: number,
    damage: number,
    penLevel: number,
    falloffStartPx: number,
    falloffMultiplier: number,
    knockbackPx: number,
    specialEffect: SpecialUpgradeEffect | undefined,
    time: number,
    affixes?: AggregatedWeaponAffixes,
    bulletCaliber?: AmmoCaliber
  ): void {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let hitDist = maxRangePx;

    // 1. 与地图边界截断
    if (dx > 0.0001) hitDist = Math.min(hitDist, (WORLD_W - sx) / dx);
    else if (dx < -0.0001) hitDist = Math.min(hitDist, (0 - sx) / dx);
    if (dy > 0.0001) hitDist = Math.min(hitDist, (WORLD_H - sy) / dy);
    else if (dy < -0.0001) hitDist = Math.min(hitDist, (0 - sy) / dy);

    // 2. 与障碍物矩形截断
    let hitObstacle: Phaser.Physics.Arcade.Image | null = null;
    const fullLine = new Phaser.Geom.Line(sx, sy, sx + dx * hitDist, sy + dy * hitDist);
    for (const obj of [...this.obstacles.getChildren(), ...this.lowObstacles.getChildren()]) {
      const sprite = obj as Phaser.Physics.Arcade.Image;
      if (!sprite.active) continue;
      const body = sprite.body as Phaser.Physics.Arcade.StaticBody | undefined;
      const b = body
        ? new Phaser.Geom.Rectangle(body.x, body.y, body.width, body.height)
        : sprite.getBounds();
      const pts = Phaser.Geom.Intersects.GetLineToRectangle(fullLine, b);
      for (const pt of pts) {
        const d = Phaser.Math.Distance.Between(sx, sy, pt.x, pt.y);
        if (d < hitDist) {
          hitDist = d;
          hitObstacle = sprite;
        }
      }
    }

    if (this.crystalLane) {
      for (const rp of this.remotePlayers.values()) {
        if (!rp.alive) continue;
        const vx = rp.rig.x - sx;
        const vy = rp.rig.y - 18 - sy;
        const proj = vx * dx + vy * dy;
        if (proj < 0 || proj > hitDist || Math.abs(vx * dy - vy * dx) > 18) continue;
        hitDist = proj;
        hitObstacle = null;
        useMultiplayerStore().sendWs('raid:hit_player', {
          targetUserId: rp.userId, damage, ammoLevel: penLevel,
          weaponName: this.loadout.weapon ? getItemDef(this.loadout.weapon).name : '武器',
        });
      }
    }
    const ex = sx + dx * hitDist;
    const ey = sy + dy * hitDist;
    if (hitObstacle) {
      this.applyObstacleImpact(ex, ey, angle + Math.PI, hitObstacle, damage);
    }

    // 3. 收集射线附近的所有敌人并按距离由近到远排序（实现穿透多目标）
    const hits: { enemy: EnemyEntity; dist: number }[] = [];
    for (const enemy of this.enemies) {
      if (!enemy || !enemy.sprite?.active || enemy.hp <= 0) continue;
      const hb = this.getEnemyHitbox(enemy);
      const vx = hb.cx - sx;
      const vy = hb.cy - sy;
      const proj = vx * dx + vy * dy;
      if (proj < 0 || proj > hitDist) continue;
      const perp = Math.abs(vx * dy - vy * dx);
      if (perp < Math.max(hb.rx, hb.ry * 0.85)) {
        hits.push({ enemy, dist: proj });
      }
    }
    hits.sort((a, b) => a.dist - b.dist);

    for (const { enemy, dist } of hits) {
      const idx = this.enemies.indexOf(enemy);
      if (idx === -1) continue;
      this.applyPlayerHitToEnemy(
        idx,
        enemy,
        time,
        damage,
        dist,
        falloffStartPx,
        falloffMultiplier,
        angle,
        knockbackPx,
        penLevel,
        specialEffect,
        affixes,
        bulletCaliber
      );
    }

    // 4. 500ms 弹道线（tracer，按子弹等级着色）
    const tracerG = this.add.graphics().setDepth(9400);
    tracerG.lineStyle(2, getBulletTierColor(penLevel), 0.9);
    tracerG.lineBetween(sx, sy, ex, ey);
    this.tweens.add({
      targets: tracerG,
      alpha: 0,
      duration: 500,
      onComplete: () => tracerG.destroy(),
    });
  }

  private applyPlayerHitToEnemy(
    _enemyIndex: number,
    enemy: EnemyEntity,
    time: number,
    damage: number,
    traveledPx: number,
    falloffStartPx: number,
    falloffMultiplier: number,
    angle: number,
    knockbackPx: number,
    penLevel: number,
    specialEffect?: SpecialUpgradeEffect,
    affixes?: AggregatedWeaponAffixes,
    bulletCaliber?: AmmoCaliber
  ): void {
    if (!this.isFactionHostileToPlayer(enemy.faction)) return;
    const inFalloffRange = traveledPx <= falloffStartPx;
    let baseDmg = !inFalloffRange ? Math.round(damage * falloffMultiplier) : damage;
    // E11 铁壁（首领专属）：300px 外远程伤害减免 25%
    if (enemy.affixes.includes('E11') && traveledPx > 300) {
      baseDmg = Math.max(1, Math.round(baseDmg * 0.75));
    }
    // E24 铁皮：正面减伤 20%，背后受击 +25%
    if (enemy.affixes.includes('E24')) {
      const facingRight = !enemy.sprite.flipX;
      const incomingFromRight = Math.cos(angle) < 0;
      const isFrontHit = facingRight === incomingFromRight;
      baseDmg = Math.max(1, Math.round(baseDmg * (isFrontHit ? 0.8 : 1.25)));
    }
    // 盾牌兵正面举盾格挡：独立盾牌耐久 + 破盾硬直转持刀狂冲
    if (enemy.rank === 'shield' && !enemy.shieldBroken) {
      const facingRight = !enemy.sprite.flipX;
      const incomingFromRight = Math.cos(angle) < 0;
      if (facingRight === incomingFromRight) {
        const sCfg = SHIELD_ENEMY_CONFIG;
        const shieldDmg = Math.max(1, Math.round(baseDmg * (1 + penLevel * 0.15)));
        enemy.shieldHp = (enemy.shieldHp ?? sCfg.shieldHp) - shieldDmg;
        if (enemy.shieldHp <= 0) {
          enemy.shieldHp = 0;
          enemy.shieldBroken = true;
          enemy.shieldStunUntil = time + sCfg.breakStunMs;
          enemy.chaseSpeed = Math.round(enemy.chaseSpeed * sCfg.brokenSpeedMult);
          enemy.sprite.setVelocity(0, 0);
          if (this.anims.exists('enemy_shield_break')) {
            enemy.sprite.play('enemy_shield_break', true);
          }
          this.time.delayedCall(125, () => {
            if (this.raidEnded || !enemy.sprite?.active) return;
            if (this.anims.exists('shield_break_debris')) {
              const deb = this.add.sprite(enemy.sprite.x, enemy.sprite.y - 26, 'shield_break_debris', 0).setDepth(enemy.sprite.y + 8);
              deb.play('shield_break_debris', true);
              deb.once('animationcomplete', () => deb.destroy());
            }
          });
          this.spawnSpeechBubble(enemy, '盾碎了！', time);
          eventBus.emit('combat:log', {
            side: 'player',
            actor: '玩家',
            target: enemy.baseLabel ?? '盾牌兵',
            healthDamage: baseDmg,
            tags: ['破盾硬直'],
          });
        } else {
          baseDmg = Math.max(1, Math.round(baseDmg * sCfg.frontalDamageMult));
          enemy.shieldBlockUntil = time + 260;
          enemy.sprite.play('enemy_shield_block', true);
          soundEngine.playHit(false);
          this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y - 42, baseDmg, false);
          eventBus.emit('combat:log', {
            side: 'player',
            actor: '玩家',
            target: enemy.baseLabel ?? '盾牌兵',
            healthDamage: baseDmg,
            tags: ['盾牌格挡'],
          });
        }
      }
    }

    // Bestiary 骷髅战士等正面概率完全格挡（让该发子弹无效）
    const hitBestiaryDef = getBestiaryEnemyDef(enemy.rank);
    if (hitBestiaryDef?.frontalBlockChance && hitBestiaryDef.frontalBlockChance > 0) {
      const facingRight = !enemy.sprite.flipX;
      const incomingFromRight = Math.cos(angle) < 0;
      const isFrontHit = facingRight === incomingFromRight;
      if (isFrontHit && Math.random() < hitBestiaryDef.frontalBlockChance) {
        enemy.shieldBlockUntil = time + 220;
        soundEngine.playHit(false);
        this.spawnSpeechBubble(enemy, '格挡!', time);
        eventBus.emit('combat:log', {
          side: 'player',
          actor: '玩家',
          target: enemy.baseLabel ?? hitBestiaryDef.label,
          healthDamage: 0,
          tags: ['正面格挡·无效'],
        });
        return;
      }
    }

    // 纵火狂背部燃料罐弱点 / 低血量概率引燃 → 起火乱窜 → 延迟殉爆
    if (enemy.rank === 'pyro' && !enemy.pyroPanic) {
      const pCfg = PYRO_ENEMY_CONFIG;
      const facingRight = !enemy.sprite.flipX;
      const incomingFromRight = Math.cos(angle) < 0;
      const isBackHit = facingRight !== incomingFromRight;
      if (isBackHit) {
        enemy.pyroTankHp = (enemy.pyroTankHp ?? pCfg.fuelTankHp) - baseDmg;
      }
      const nextHpRatio = enemy.maxHp > 0 ? Math.max(0, enemy.hp - baseDmg) / enemy.maxHp : 0;
      const lowHpIgnite = nextHpRatio > 0 && nextHpRatio <= pCfg.fuelPanicHpRatio && Math.random() < pCfg.fuelPanicChance;
      if ((enemy.pyroTankHp ?? pCfg.fuelTankHp) <= 0 || lowHpIgnite) {
        this.triggerPyroPanic(enemy, time);
      }
    }

    // 重机枪兵背部弹链弱点：1.3x 易伤 + 概率强制触发过热冒烟瘫痪（方案 A）
    if (enemy.rank === 'heavy_gunner') {
      const hgCfg = HEAVY_GUNNER_CONFIG;
      const facingRight = !enemy.sprite.flipX;
      const incomingFromRight = Math.cos(angle) < 0;
      const isBackHit = facingRight !== incomingFromRight;
      if (isBackHit) {
        baseDmg = Math.max(1, Math.round(baseDmg * hgCfg.backWeakPointMult));
        if (enemy.hgPhase !== 'cooldown' && Math.random() < hgCfg.backOverheatChance) {
          enemy.hgPhase = 'cooldown';
          enemy.hgOverheatStartUntil = time + 500;
          enemy.hgPhaseUntil = time + hgCfg.forcedOverheatMs;
          enemy.sprite.setVelocity(0, 0);
          if (this.anims.exists('heavy_gunner_overheat')) {
            enemy.sprite.play('heavy_gunner_overheat', true);
          }
          this.spawnSpeechBubble(enemy, '弹链过热！', time);
          eventBus.emit('combat:log', {
            side: 'player',
            actor: '玩家',
            target: enemy.baseLabel ?? '重机枪兵',
            healthDamage: baseDmg,
            tags: ['背击弱点', '强制过热'],
          });
        }
      }
    }

    if (affixes) {
      if (inFalloffRange && affixes.closeRangeBonus > 0) {
        baseDmg = Math.round(baseDmg * (1 + affixes.closeRangeBonus));
      }
      if (affixes.fullHpFirstShotBonus > 0 && enemy.hp >= enemy.maxHp) {
        baseDmg = Math.round(baseDmg * (1 + affixes.fullHpFirstShotBonus));
      }
      if (affixes.executeBonus > 0 && enemy.hp <= enemy.maxHp * 0.35) {
        baseDmg = Math.round(baseDmg * (1 + affixes.executeBonus));
      }
      const isMilitia = enemy.rank === 'militia_pipe' || enemy.rank === 'militia_bat';
      if (isMilitia && affixes.vsMilitiaBonus > 0) {
        baseDmg = Math.round(baseDmg * (1 + affixes.vsMilitiaBonus));
      }
      if ((enemy.rank === 'mercenary' || enemy.rank === 'boss') && affixes.vsBossEliteBonus > 0) {
        baseDmg = Math.round(baseDmg * (1 + affixes.vsBossEliteBonus));
      }
      if (enemy.armorState.currentDurability > 0) {
        let armorMult = affixes.armorDmgMult;
        if (affixes.hasArmorShock) armorMult += 0.35;
        if (armorMult !== 1) {
          baseDmg = Math.round(baseDmg * armorMult);
        }
      } else if (affixes.fleshDmgMult !== 1) {
        baseDmg = Math.round(baseDmg * affixes.fleshDmgMult);
      }
    }

    if (
      specialEffect?.kind === 'damageBonusVsArmor' &&
      enemy.armorState.currentDurability > 0
    ) {
      baseDmg = Math.round(baseDmg * (1 + specialEffect.percent));
    }

    let effectivePen = penLevel;
    const hitTags: string[] = [];
    if (penLevel > this.ammoLevel) {
      hitTags.push('弹丸升级');
    }
    if (affixes && affixes.hardenedPenChance > 0 && Math.random() < affixes.hardenedPenChance) {
      effectivePen = Math.min(6, effectivePen + 1);
      hitTags.push('硬化钢芯');
    }

    const hit = applyDamageToArmorState(enemy.armorState, baseDmg, effectivePen as GearTier, 'playerToEnemy');
    enemy.hp -= hit.healthDamage;
    enemy.alertUntil = time + 5000;
    {
      const mp = useMultiplayerStore();
      if (mp.isMultiplayerRaid && !mp.isHost && enemy.netId !== undefined) {
        mp.sendWs('raid:enemy_hit', {
          enemyIndex: enemy.netId,
          damage: baseDmg,
          x: Math.round(enemy.sprite.x),
          y: Math.round(enemy.sprite.y),
        });
      }
    }
    const penetrated = hit.penetrated;
    if (hit.armorBroken) hitTags.push('破甲');
    if (specialEffect?.kind === 'slowOnHit') {
      enemy.slowUntil = time + specialEffect.durationMs;
      enemy.slowFactor = specialEffect.slowPercent;
      hitTags.push('减速');
    }
    // M4 冷冻盐弹
    if (affixes?.hasCryoSlow) {
      enemy.slowUntil = Math.max(enemy.slowUntil ?? 0, time + 2000);
      enemy.slowFactor = Math.max(enemy.slowFactor ?? 0, 0.22);
      hitTags.push('冷冻盐弹');
    }
    // M5 震荡碎甲：短暂硬直
    if (affixes?.hasArmorShock && enemy.armorState.currentDurability > 0) {
      enemy.slowUntil = Math.max(enemy.slowUntil ?? 0, time + 450);
      enemy.slowFactor = Math.max(enemy.slowFactor ?? 0, 0.65);
      hitTags.push('震荡碎甲');
    }
    // M3 撕裂锯齿：3 秒流血 DOT
    if (affixes?.hasBleedDot) {
      enemy.bleedUntil = time + 3000;
      enemy.bleedTickAt = enemy.bleedTickAt ?? time + 900;
      enemy.bleedDps = 6;
      hitTags.push('撕裂流血');
    }
    // M9 爆裂引信：48px 小范围溅射 + 引爆油桶
    if (affixes?.hasExplosiveFuse) {
      hitTags.push('爆裂引信');
      const splashDmg = Math.max(4, Math.round(baseDmg * 0.3));
      const ex = enemy.sprite.x;
      const ey = enemy.sprite.y;
      const blast = this.add.circle(ex, ey, 48, 0xff7b22, 0.28).setDepth(9380);
      this.tweens.add({ targets: blast, alpha: 0, scale: 1.25, duration: 180, onComplete: () => blast.destroy() });
      for (const obj of [...this.obstacles.getChildren()]) {
        const obs = obj as Phaser.Physics.Arcade.Image;
        if (obs.active && obs.getData('explosiveHp') !== undefined && Phaser.Math.Distance.Between(ex, ey, obs.x, obs.y) <= 56) {
          this.explodeRedBarrel(obs);
        }
      }
      for (const other of [...this.enemies]) {
        if (other === enemy || !other.sprite?.active || other.hp <= 0) continue;
        if (Phaser.Math.Distance.Between(ex, ey, other.sprite.x, other.sprite.y) <= 48) {
          other.hp -= splashDmg;
          this.spawnDamageNumber(other.sprite.x, other.sprite.y, splashDmg, true);
          const splashTags = ['爆裂溅射'];
          if (other.hp <= 0) {
            splashTags.push('击杀');
            const oIdx = this.enemies.indexOf(other);
            if (oIdx !== -1) this.killEnemy(oIdx);
          }
          eventBus.emit('combat:log', {
            side: 'player',
            actor: '玩家',
            weapon: this.loadout.weapon ? getItemDef(this.loadout.weapon).shortName : '武器',
            target: other.baseLabel ?? '敌人',
            healthDamage: splashDmg,
            tags: splashTags,
          });
        }
      }
    }
    if (enemy.hp <= 0) {
      hitTags.push('击杀');
    }
    eventBus.emit('combat:log', {
      side: 'player',
      actor: '玩家',
      weapon: this.loadout.weapon ? getItemDef(this.loadout.weapon).shortName : '武器',
      bulletTier: effectivePen,
      target: enemy.baseLabel ?? '敌人',
      penetrated,
      armorDamage: hit.armorDamage,
      healthDamage: hit.healthDamage,
      tags: hitTags.length > 0 ? hitTags : undefined,
    });
    if (knockbackPx > 0 && !enemy.affixes.includes('E11')) {
      this.applyKnockbackSafely(
        enemy.sprite,
        Math.cos(angle) * knockbackPx,
        Math.sin(angle) * knockbackPx
      );
    }
    // E12 走私客：受击进入逃跑
    if (enemy.affixes.includes('E12')) {
      enemy.fleeingUntil = time + SMUGGLER_ENEMY_CONFIG.fleeResetMs;
    }
    // E2 狂暴：半血以下触发加速加攻速
    if (enemy.affixes.includes('E2') && !enemy.enraged && enemy.hp > 0 && enemy.hp <= enemy.maxHp * 0.5) {
      enemy.enraged = true;
      enemy.chaseSpeed = Math.round(enemy.chaseSpeed * 1.3);
      enemy.fireIntervalMs = Math.max(220, Math.round(enemy.fireIntervalMs * 0.75));
      this.spawnSpeechBubble(enemy, '休想活命！', time);
    }
    // E6 急救：首次跌破 45% 血量触发读条包扎
    if (enemy.affixes.includes('E6') && !enemy.healUsed && enemy.hp > 0 && enemy.hp <= enemy.maxHp * 0.45) {
      enemy.healUsed = true;
      enemy.healingUntil = time + 1800;
      this.spawnSpeechBubble(enemy, '撑住…快缠上绷带！', time);
    }
    soundEngine.playHit(penetrated);
    this.spawnHitEffects(enemy.sprite.x, enemy.sprite.y - 4, angle, penetrated);
    this.spawnHitmarker(enemy.sprite.x, enemy.sprite.y - 26, penetrated, enemy.hp <= 0);
    this.spawnDamageNumber(
      enemy.sprite.x,
      enemy.sprite.y,
      hit.healthDamage > 0 ? hit.healthDamage : hit.armorDamage,
      penetrated
    );
    enemy.sprite.setTint(penetrated ? 0xff6b6b : 0x5dade2);
    this.time.delayedCall(80, () => {
      if (enemy.sprite.active) {
        if (enemy.rank === 'mercenary') enemy.sprite.setTint(0x9bc4ff);
        else if (enemy.rank === 'boss') enemy.sprite.setTint(0xffb86c);
        else if (enemy.rank === 'smuggler') enemy.sprite.setTint(0xf3c64f);
        else enemy.sprite.clearTint();
      }
    });
    if (enemy.hp <= 0) {
      if (specialEffect?.kind === 'healOnKill') {
        this.hp = Math.min(this.maxHp, this.hp + specialEffect.healAmount);
        soundEngine.playHeal();
      }
      const curIdx = this.enemies.indexOf(enemy);
      if (curIdx !== -1) {
        useGameStore().noteMissionGoal('kill', enemy.rank, this.registry.get('customMapDocument')?.id, enemy.sprite.getData('missionSpawn'));
        this.killEnemy(curIdx, {
          hasSoulRefill: Boolean(affixes?.hasSoulRefillBag),
          caliber: bulletCaliber ?? 'pistol',
          tier: penLevel,
          magSize: this.getActiveWeaponBallistics()?.magSize ?? 30,
        });
      }
    }
  }

  private spawnDamageNumber(x: number, y: number, dmg: number, penetrated: boolean): void {
    const isHeavy = penetrated && dmg >= 45;
    const color = !penetrated ? '#60a5fa' : isHeavy ? '#ff8c1a' : '#f8fafc';
    const txt = this.add
      .text(x + Phaser.Math.Between(-10, 10), y - 24, `${dmg}`, worldTextStyle(isHeavy ? '15px' : penetrated ? '13px' : '11px', color, 3))
      .setOrigin(0.5)
      .setDepth(9500);

    this.tweens.add({
      targets: txt,
      y: txt.y - 26,
      alpha: 0,
      duration: 520,
      onComplete: () => txt.destroy(),
    });
  }

  private handleBulletHitObstacle(bullet: Bullet, obstacle: Phaser.Physics.Arcade.Image): void {
    if (!bullet.active) return;
    const bx = bullet.x;
    const by = bullet.y;
    const revAngle = bullet.rotation + Math.PI;
    const dmg = bullet.damage ?? 20;
    bullet.destroy();
    this.applyObstacleImpact(bx, by, revAngle, obstacle, dmg);
  }

  private applyObstacleImpact(
    x: number,
    y: number,
    reverseAngle: number,
    obstacle: Phaser.Physics.Arcade.Image,
    damage: number
  ): void {
    if (!obstacle.active) return;
    const material = (obstacle.getData('material') as ObstacleMaterial) || 'concrete';
    soundEngine.playCoverImpact(material);

    // Material-specific spark / dust / debris particles
    const count = material === 'metal' ? 6 : 5;
    const colors =
      material === 'metal'
        ? [0xffe066, 0xff9f1c, 0xffffff]
        : material === 'wood'
          ? [0xc9a66b, 0x8c6d46, 0xe0c896]
          : [0xd0d5dd, 0x98a2b3, 0x667085];

    for (let i = 0; i < count; i++) {
      const a = reverseAngle + Phaser.Math.FloatBetween(-0.85, 0.85);
      const speed = Phaser.Math.Between(22, material === 'metal' ? 64 : 42);
      const size = material === 'metal' ? 3 : 4;
      const color = colors[i % colors.length];
      const p = this.add.rectangle(x, y, size, size, color, 1).setDepth(9350);
      this.tweens.add({
        targets: p,
        x: x + Math.cos(a) * speed,
        y: y + Math.sin(a) * speed,
        alpha: 0,
        scale: 0.4,
        duration: Phaser.Math.Between(140, 260),
        onComplete: () => p.destroy(),
      });
    }

    // Brief flash on non-wall sprites (skip merged wall Zones without setTint)
    if (
      obstacle.texture?.key &&
      !obstacle.texture.key.startsWith('wall_') &&
      typeof obstacle.setTint === 'function'
    ) {
      obstacle.setTint(0xffffff);
      this.time.delayedCall(45, () => {
        if (obstacle.active) obstacle.clearTint();
      });
    }

    // Destructible wood wall & wood door damage
    this.damageDestructibleObstacle(obstacle, damage);

    // Explosive red oil barrel check
    const explosiveHp = obstacle.getData('explosiveHp') as number | undefined;
    if (explosiveHp !== undefined) {
      const nextHp = explosiveHp - damage;
      obstacle.setData('explosiveHp', nextHp);
      if (nextHp <= 0) {
        this.explodeRedBarrel(obstacle);
      }
    }
  }

  private explodeRedBarrel(barrel: Phaser.Physics.Arcade.Image): void {
    const bx = barrel.x;
    const by = barrel.y;
    barrel.setData('explosiveHp', undefined);
    barrel.destroy();
    this.pathfinder?.buildFromObstacles(this.obstacles);

    soundEngine.playExplosion();
    this.cameras.main.shake(220, 0.012);
    this.add.image(bx, by + 6, 'decal_scorch').setDepth(-89);

    const blast = this.add.circle(bx, by, 18, 0xff9f1c, 0.92).setDepth(9450);
    const ring = this.add.circle(bx, by, 24, 0xff4d4f, 0).setStrokeStyle(4, 0xff6b35, 0.9).setDepth(9451);
    this.tweens.add({
      targets: blast,
      scale: 4.5,
      alpha: 0,
      duration: 280,
      onComplete: () => blast.destroy(),
    });
    this.tweens.add({
      targets: ring,
      scale: 5.5,
      alpha: 0,
      duration: 340,
      onComplete: () => ring.destroy(),
    });

    const radius = 155;
    // 连锁引爆附近其他红色汽油桶
    for (const obj of this.obstacles.getChildren()) {
      const other = obj as Phaser.Physics.Arcade.Image;
      if (!other.active) continue;
      const otherHp = other.getData('explosiveHp') as number | undefined;
      if (otherHp !== undefined && Phaser.Math.Distance.Between(bx, by, other.x, other.y) <= radius) {
        other.setData('explosiveHp', undefined);
        this.time.delayedCall(90, () => {
          if (other.active) this.explodeRedBarrel(other);
        });
      }
    }
    for (const enemy of [...this.enemies]) {
      if (!enemy || !enemy.sprite?.active || enemy.hp <= 0) continue;
      const d = Phaser.Math.Distance.Between(bx, by, enemy.sprite.x, enemy.sprite.y);
      if (d <= radius) {
        const dmg = Math.round(110 * (1 - d / (radius * 1.3)));
        enemy.hp -= dmg;
        this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y, dmg, true);
        this.spawnHitEffects(enemy.sprite.x, enemy.sprite.y, 0, true);
        const bTags = ['油桶爆炸'];
        if (enemy.hp <= 0) {
          bTags.push('击杀');
          const curIdx = this.enemies.indexOf(enemy);
          if (curIdx !== -1) this.killEnemy(curIdx);
        }
        eventBus.emit('combat:log', {
          side: 'env',
          actor: '红油桶',
          target: enemy.baseLabel ?? '敌人',
          healthDamage: dmg,
          tags: bTags,
        });
      }
    }

    const playerDist = Phaser.Math.Distance.Between(bx, by, this.playerRig.x, this.playerRig.y);
    if (playerDist <= radius) {
      const dmg = Math.round(55 * (1 - playerDist / (radius * 1.3)));
      this.hp = Math.max(0, this.hp - dmg);
      eventBus.emit('combat:log', {
        side: 'env',
        actor: '红油桶',
        target: '玩家',
        healthDamage: dmg,
        tags: ['油桶爆炸'],
      });
      this.playerRig.flashHit();
      this.syncHud();
      if (this.hp <= 0) {
        this.finishRaid('kia');
      }
    }
  }

  private spawnMuzzleFlash(
    x: number,
    y: number,
    angle: number,
    weaponId = 'weapon_rifle'
  ): void {
    const isShotgun = weaponId === 'weapon_shotgun' || weaponId === 'weapon_spas12';
    const isSniper = weaponId === 'weapon_sniper' || weaponId === 'weapon_dmr';
    const isRifle =
      weaponId === 'weapon_rifle' ||
      weaponId === 'weapon_m4a1' ||
      weaponId === 'weapon_rpk' ||
      weaponId === 'weapon_ak74';

    const flashScale = isShotgun ? 2.65 : isSniper ? 2.4 : isRifle ? 2.05 : 1.55;
    const sparkCount = isShotgun ? 9 : isSniper ? 7 : isRifle ? 6 : 4;
    const glowJitter = Phaser.Math.FloatBetween(0.65, 1.08);
    const glowRadius = (isShotgun ? 34 : isSniper ? 30 : isRifle ? 24 : 18) * glowJitter;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // 1. Additive warm muzzle glow illuminating character & surroundings (subtle randomized size)
    const glow = this.add
      .circle(x + cosA * 4, y + sinA * 4, glowRadius, isShotgun ? 0xff8c24 : isSniper ? 0xfff3b0 : 0xffc83b, Phaser.Math.FloatBetween(0.42, 0.56))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9378);
    this.tweens.add({
      targets: glow,
      alpha: 0,
      scale: 1.45,
      duration: isShotgun || isSniper ? 115 : 88,
      onComplete: () => glow.destroy(),
    });

    // 2. Primary directional muzzle flame
    const flash = this.add
      .image(x + cosA * 3, y + sinA * 3, 'muzzle_flash')
      .setRotation(angle)
      .setScale(flashScale, isShotgun ? flashScale * 1.2 : flashScale * 0.96)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9380);
    this.tweens.add({
      targets: flash,
      alpha: 0,
      scaleX: flashScale * 1.4,
      scaleY: flashScale * 0.68,
      duration: isShotgun || isSniper ? 110 : 84,
      onComplete: () => flash.destroy(),
    });

    // 3. White-hot crisp inner muzzle core (pops even on bright daylight ground)
    const core = this.add
      .ellipse(x + cosA * 5, y + sinA * 5, isShotgun ? 18 : isRifle ? 14 : 10, isShotgun ? 9 : isRifle ? 6.5 : 5, 0xfffbeb, 0.96)
      .setRotation(angle)
      .setDepth(9382);
    this.tweens.add({
      targets: core,
      alpha: 0,
      scaleX: 1.5,
      scaleY: 0.4,
      duration: 65,
      onComplete: () => core.destroy(),
    });

    // Side muzzle-brake flame jets on sniper/DMR rifles
    if (isSniper) {
      for (const side of [-1, 1]) {
        const jet = this.add
          .image(x, y, 'muzzle_flash')
          .setRotation(angle + side * (Math.PI / 2))
          .setScale(1.05, 0.55)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(9379);
        this.tweens.add({
          targets: jet,
          alpha: 0,
          scaleX: 1.4,
          duration: 60,
          onComplete: () => jet.destroy(),
        });
      }
    }

    // 3. Flying bright yellow -> orange spark streaks
    const sparkColors = [0xfff8c5, 0xffd166, 0xff8c24];
    for (let i = 0; i < sparkCount; i++) {
      const spread = isShotgun ? 0.8 : isSniper ? 0.55 : 0.65;
      const sa = angle + Phaser.Math.FloatBetween(-spread, spread);
      const dist = Phaser.Math.Between(isShotgun ? 34 : 24, isShotgun ? 72 : 52);
      const len = Phaser.Math.Between(5, 11);
      const spark = this.add
        .rectangle(x, y, len, 2, sparkColors[i % sparkColors.length], 1)
        .setRotation(sa)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(9382);
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(sa) * dist,
        y: y + Math.sin(sa) * dist,
        scaleX: 0.2,
        alpha: 0,
        duration: Phaser.Math.Between(90, 175),
        ease: 'Quad.easeOut',
        onComplete: () => spark.destroy(),
      });
    }

    // 4. Lingering translucent gunsmoke puff
    const smokeCount = isShotgun ? 2 : 1;
    for (let i = 0; i < smokeCount; i++) {
      const smoke = this.add
        .circle(
          x + Math.cos(angle) * (6 + i * 8),
          y + Math.sin(angle) * (6 + i * 8),
          isShotgun ? 7 : 5,
          0xb4bdc6,
          0.26
        )
        .setDepth(9375);
      this.tweens.add({
        targets: smoke,
        x: smoke.x + Math.cos(angle) * Phaser.Math.Between(14, 28),
        y: smoke.y + Math.sin(angle) * Phaser.Math.Between(6, 14) - 12,
        scale: isShotgun ? 2.5 : 1.9,
        alpha: 0,
        duration: Phaser.Math.Between(260, 420),
        onComplete: () => smoke.destroy(),
      });
    }
  }

  private spawnShellCasing(x: number, y: number, aimAngle: number, weaponId: string): void {
    const key =
      weaponId === 'weapon_shotgun'
        ? 'casing_shotgun'
        : weaponId === 'weapon_pistol' || weaponId === 'weapon_smg' || weaponId === 'weapon_rhino'
          ? 'casing_brass'
          : 'casing_rifle';

    const ejectAngle = aimAngle + Math.PI * 0.55 + Phaser.Math.FloatBetween(-0.35, 0.35);
    const dist = Phaser.Math.Between(16, 30);
    const landX = x + Math.cos(ejectAngle) * dist;
    const landY = y + 18 + Math.sin(ejectAngle) * (dist * 0.65);

    const casing = this.add
      .image(x, y, key)
      .setDepth(9300)
      .setRotation(Phaser.Math.FloatBetween(0, Math.PI * 2));

    this.shellCasings.push(casing);
    if (this.shellCasings.length > 120) {
      const oldest = this.shellCasings.shift();
      oldest?.destroy();
    }

    this.tweens.add({
      targets: casing,
      x: landX,
      y: landY - 8,
      angle: casing.angle + Phaser.Math.Between(180, 420),
      duration: 180,
      ease: 'Quad.easeOut',
      onComplete: () => {
        if (!casing.active) return;
        this.tweens.add({
          targets: casing,
          y: landY,
          duration: 130,
          ease: 'Bounce.easeOut',
          onComplete: () => {
            if (casing.active) casing.setDepth(-88);
          },
        });
      },
    });
  }

  private spawnHitEffects(x: number, y: number, bulletAngle: number, penetrated: boolean): void {
    if (penetrated) {
      this.add
        .image(x + Phaser.Math.Between(-8, 8), y + 16, 'decal_blood')
        .setDepth(-89)
        .setRotation(Phaser.Math.FloatBetween(0, Math.PI * 2))
        .setAlpha(0.85);
    }
    const count = penetrated ? 6 : 4;
    const color = penetrated ? 0xd63031 : 0x74b9ff;
    for (let i = 0; i < count; i++) {
      const a = bulletAngle + Phaser.Math.FloatBetween(-0.7, 0.7);
      const dist = Phaser.Math.Between(14, 34);
      const p = this.add.rectangle(x, y, 3, 3, color, 1).setDepth(9360);
      this.tweens.add({
        targets: p,
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        alpha: 0,
        duration: 210,
        onComplete: () => p.destroy(),
      });
    }
  }

  private spawnHitmarker(x: number, y: number, penetrated: boolean, killed: boolean): void {
    const color = killed ? 0xff4d4f : penetrated ? 0xffffff : 0x74b9ff;
    const g = this.add.graphics().setDepth(9600);
    g.lineStyle(2, color, 0.95);
    const s = 6;
    const gap = 3;
    g.lineBetween(x - s, y - s, x - gap, y - gap);
    g.lineBetween(x + s, y - s, x + gap, y - gap);
    g.lineBetween(x - s, y + s, x - gap, y + gap);
    g.lineBetween(x + s, y + s, x + gap, y + gap);
    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 140,
      onComplete: () => g.destroy(),
    });
  }

  private updateBushes(): void {
    for (const bush of this.bushes) {
      const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y + 18, bush.x, bush.y);
      const targetAlpha = d < 46 ? 0.52 : 1;
      if (Math.abs(bush.alpha - targetAlpha) > 0.05) {
        bush.setAlpha(targetAlpha);
      }
    }
  }

  private spawnWoodBreakBurst(x: number, y: number): void {
    const colors = [0x9a683b, 0x734826, 0xb88352, 0x4f2e17];
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = Phaser.Math.Between(18, 56);
      const piece = this.add
        .rectangle(x, y, Phaser.Math.Between(4, 9), Phaser.Math.Between(3, 5), colors[i % colors.length], 1)
        .setRotation(Math.random() * Math.PI)
        .setDepth(y + 12);
      this.tweens.add({
        targets: piece,
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        rotation: piece.rotation + Phaser.Math.FloatBetween(-2, 2),
        alpha: 0,
        duration: Phaser.Math.Between(240, 420),
        onComplete: () => piece.destroy(),
      });
    }
    this.add.image(x, y, 'prop_planks').setScale(0.65).setAlpha(0.75).setDepth(-84);
  }

  private damageDestructibleObstacle(obstacle: Phaser.GameObjects.GameObject, damage: number): void {
    // 1. Destructible wood door
    const woodDoor = obstacle.getData('woodDoorRef') as WorldDoor | undefined;
    if (woodDoor && woodDoor.kind === 'wood' && woodDoor.hp > 0) {
      woodDoor.hp -= damage;
      woodDoor.leafA.setTint(0xffd6a5);
      woodDoor.leafB?.setTint(0xffd6a5);
      this.time.delayedCall(60, () => {
        if (woodDoor.leafA.active) woodDoor.leafA.clearTint();
        if (woodDoor.leafB?.active) woodDoor.leafB.clearTint();
      });
      if (woodDoor.hp <= 0) {
        soundEngine.playCoverImpact('wood');
        this.spawnWoodBreakBurst(woodDoor.x, woodDoor.y);
        this.cameras.main.shake(65, 0.003);
        woodDoor.leafA.destroy();
        woodDoor.leafB?.destroy();
        woodDoor.collider.destroy();
        this.doors = this.doors.filter((d) => d !== woodDoor);
      }
      return;
    }

    // 2. Destructible wood wall cell
    const wwHp = obstacle.getData('woodWallHp') as number | undefined;
    const cell = obstacle.getData('woodWallCell') as { gx: number; gy: number } | undefined;
    if (wwHp !== undefined && cell) {
      const nextHp = wwHp - damage;
      obstacle.setData('woodWallHp', nextHp);
      if (nextHp <= 0) {
        const ts = this.activeWallTs;
        const cx = cell.gx * ts + ts / 2;
        const cy = cell.gy * ts + ts / 2;
        soundEngine.playCoverImpact('wood');
        this.spawnWoodBreakBurst(cx, cy);
        this.cameras.main.shake(70, 0.0035);
        this.activeWallGrid[cell.gy * this.activeWallCols + cell.gx] = 0;
        if (this.wallCanvasTex) {
          const ctx = this.wallCanvasTex.getContext();
          ctx.clearRect(0, 0, this.wallCanvasTex.width, this.wallCanvasTex.height);
          drawSeamlessWallGrid(ctx, this.activeWallGrid, this.activeWallCols, this.activeWallRows, ts);
          this.wallCanvasTex.refresh();
        }
        obstacle.destroy();
        this.pathfinder?.buildFromObstacles(this.obstacles);
      }
    }
  }

  private performKnifeSlash(angle: number): void {
    const now = this.time.now;
    const weaponId = this.loadout.weapon;
    const steps = getMeleeComboSteps(weaponId);
    if (now > this.meleeComboResetAt) {
      this.meleeComboIndex = 0;
    }
    const step = steps[this.meleeComboIndex % steps.length];
    const lightStaminaCost = weaponId === 'weapon_fire_axe' ? 16 : weaponId === 'weapon_knife' ? 6 : 5;
    if (this.stamina < Math.min(4, lightStaminaCost)) {
      if (now - this.axeChargeWarnAt > 800) {
        this.axeChargeWarnAt = now;
        this.spawnFloatingBanner(this.playerRig.x, this.playerRig.y - 36, '体力不足', '#fca5a5');
      }
      return;
    }
    this.stamina = Math.max(0, this.stamina - lightStaminaCost);
    this.meleeComboIndex = (this.meleeComboIndex + 1) % steps.length;
    this.meleeComboResetAt = now + MELEE_COMBO_RESET_MS;
    this.meleeCooldownMs = step.cooldownMs;

    const meleeLabel = weaponId === 'weapon_knife' ? `战术匕首·${step.label}` : weaponId ? `${getItemDef(weaponId).shortName}·${step.label}` : `空手·${step.label}`;
    const baseMeleeDmg = (weaponId ? getItemDef(weaponId).weaponStats?.damage : undefined) || MELEE_DAMAGE;
    const stepDamage = Math.max(1, Math.round(baseMeleeDmg * step.damageMult));
    const stepRange =
      step.kind === 'axe_slam'
        ? 78
        : Math.max(46, RAID_COMBAT_CONFIG.knifeMelee.rangePx + step.rangeBonus);

    this.playerRig.triggerMeleeSlash(step.kind, angle);
    if (step.kind === 'axe_slam') {
      this.meleeSlowUntil = now + 520;
    }
    soundEngine.playKnifeSlash();

    // 轻量前冲（由物理速度驱动；重砸在前摇后再前冲）
    const applyImpact = () => {
      if (!this.sys?.isActive() || this.raidEnded) return;
      if (step.lungePx > 0) {
        const lungeSpeed = step.lungePx / 0.11;
        this.meleeLungeVx = Math.cos(angle) * lungeSpeed;
        this.meleeLungeVy = Math.sin(angle) * lungeSpeed;
        this.meleeLungeUntil = this.time.now + 110;
      }

      const mp = useMultiplayerStore();
      if (mp.isMultiplayerRaid) {
        mp.sendWs('raid:shoot', {
          x: Math.round(this.playerRig.x),
          y: Math.round(this.playerRig.y),
          angle: Number(angle.toFixed(2)),
          isKnife: true,
        });
        for (const rp of this.remotePlayers.values()) {
          if (!rp.alive) continue;
          const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, rp.rig.x, rp.rig.y);
          if (d <= stepRange) {
            mp.sendWs('raid:hit_player', {
              targetUserId: rp.userId,
              damage: stepDamage,
              ammoLevel: MELEE_ARMOR_PEN_TIER,
              weaponName: meleeLabel,
            });
          }
        }
      }

      spawnMeleeComboVfx(
        this,
        this.playerRig.x,
        this.playerRig.y - 4,
        angle,
        step,
        this.playerRig.y + 60,
        34
      );
      if (step.kind === 'axe_slam') {
        this.cameras.main.shake(95, 0.0046);
      }

      // Melee can also smash destructible wood doors & wood walls right in front of the player!
      const probeX = this.playerRig.x + Math.cos(angle) * Math.min(64, stepRange * 0.72);
      const probeY = this.playerRig.y + Math.sin(angle) * Math.min(64, stepRange * 0.72);
      for (const obs of [...this.obstacles.getChildren()]) {
        if (!obs.active) continue;
        if (obs.getData('woodDoorRef') || obs.getData('woodWallHp') !== undefined) {
          const go = obs as Phaser.GameObjects.Zone;
          if (Phaser.Math.Distance.Between(probeX, probeY, go.x, go.y) < 58) {
            this.damageDestructibleObstacle(obs, stepDamage);
          }
        }
      }

      let hitAny = false;
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const enemy = this.enemies[i];
        const dist = Phaser.Math.Distance.Between(
          this.playerRig.x,
          this.playerRig.y,
          enemy.sprite.x,
          enemy.sprite.y
        );
        if (this.crystalLane && enemy.faction === this.laneSide) continue;
        if (dist <= stepRange) {
          const angleToEnemy = Phaser.Math.Angle.Between(
            this.playerRig.x,
            this.playerRig.y,
            enemy.sprite.x,
            enemy.sprite.y
          );
          const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToEnemy - angle));
          const dot = Math.cos(angleToEnemy) * Math.cos(angle) + Math.sin(angleToEnemy) * Math.sin(angle);
          // 严格限制在正前方锥形扇面（绝不伤及背后敌人）
          if (dot > 0.35 && diff <= step.halfArcRad) {
            hitAny = true;
            const hit = applyDamageToArmorState(enemy.armorState, stepDamage, MELEE_ARMOR_PEN_TIER, 'playerToEnemy');
            const dmg = Math.max(1, hit.healthDamage || hit.totalHit);
            enemy.hp -= hit.healthDamage;
            enemy.alertUntil = this.time.now + 5000;
            if (step.knockbackPx > 0) {
              const eBody = enemy.sprite.body as Phaser.Physics.Arcade.Body | undefined;
              if (eBody) {
                enemy.sprite.x += Math.cos(angleToEnemy) * (step.knockbackPx * 0.42);
                enemy.sprite.y += Math.sin(angleToEnemy) * (step.knockbackPx * 0.42);
              }
            }
            {
              const mp = useMultiplayerStore();
              if (mp.isMultiplayerRaid && !mp.isHost && enemy.netId !== undefined) {
                mp.sendWs('raid:enemy_hit', {
                  enemyIndex: enemy.netId,
                  damage: stepDamage,
                  x: Math.round(enemy.sprite.x),
                  y: Math.round(enemy.sprite.y),
                });
              }
            }
            const penetrated = hit.penetrated;
            const kTags: string[] = [];
            if (hit.armorBroken) kTags.push('破甲');
            if (enemy.hp <= 0) kTags.push('击杀');
            eventBus.emit('combat:log', {
              side: 'player',
              actor: '玩家',
              weapon: meleeLabel,
              bulletTier: MELEE_ARMOR_PEN_TIER,
              target: enemy.baseLabel ?? '敌人',
              penetrated,
              armorDamage: hit.armorDamage,
              healthDamage: hit.healthDamage,
              tags: kTags.length > 0 ? kTags : undefined,
            });
            soundEngine.playHit(penetrated);
            this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y, dmg, penetrated);
            enemy.sprite.setTint(step.kind === 'chop_down' || step.kind === 'axe_slam' ? 0xfbbf24 : 0xff6b6b);
            this.time.delayedCall(90, () => {
              if (enemy.sprite.active) {
                if (enemy.rank === 'mercenary') enemy.sprite.setTint(0x9bc4ff);
                else if (enemy.rank === 'boss') enemy.sprite.setTint(0xffb86c);
                else enemy.sprite.clearTint();
              }
            });
            if (enemy.hp <= 0) {
              useGameStore().noteMissionGoal('kill', enemy.rank, this.registry.get('customMapDocument')?.id, enemy.sprite.getData('missionSpawn'));
              this.killEnemy(i);
            }
            // E23 荆棘：近战命中反弹 25% 伤害给玩家
            if (enemy.affixes.includes('E23')) {
              const reflect = Math.max(1, Math.round(dmg * 0.25));
              this.hp = Math.max(0, this.hp - reflect);
              this.playerRig.flashHit();
              eventBus.emit('combat:log', {
                side: 'enemy',
                actor: enemy.baseLabel ?? '敌人',
                target: '玩家',
                healthDamage: reflect,
                tags: ['荆棘反伤'],
              });
              if (this.hp <= 0) {
                this.finishRaid('kia');
              }
            }
          }
        }
      }

      if (hitAny && step.hitstopMs > 0) {
        this.cameras.main.shake(70, 0.0042);
        if (this.physics.world) {
          this.physics.world.pause();
          window.setTimeout(() => {
            if (this.sys?.isActive() && this.physics?.world) {
              this.physics.world.resume();
            }
          }, step.hitstopMs);
        }
      }
    };

    if (step.impactDelayMs && step.impactDelayMs > 0) {
      spawnAxeTelegraph(this, this.playerRig.x, this.playerRig.y - 4, angle, 52, 2, step.impactDelayMs);
      this.time.delayedCall(step.impactDelayMs, applyImpact);
    } else {
      applyImpact();
    }
  }

  private updateAxeChargeRing(time: number): void {
    if (!this.axeChargeGfx) {
      this.axeChargeGfx = this.add.graphics().setDepth(2);
    }
    const g = this.axeChargeGfx;
    g.clear();
    const p = Phaser.Math.Clamp((time - this.axeChargeStartAt) / 800, 0, 1);
    drawAxeSpinIndicator(g, this.playerRig.x, this.playerRig.y, p, 72);
  }

  private performAxeSpin(heldMs: number): void {
    const charge = Phaser.Math.Clamp(heldMs / 800, 0.35, 1);
    const full = charge >= 0.94;
    this.stamina = Math.max(0, this.stamina - (full ? 34 : 28));
    this.meleeSlowUntil = this.time.now + 320;
    this.meleeCooldownMs = 0; // 无额外冷却，完全由体力控制

    this.playerRig.triggerMeleeSlash('axe_spin', this.lastAimAngle);
    soundEngine.playKnifeSlash();
    spawnAxeSpinVfx(this, this.playerRig.x, this.playerRig.y - 2, full, this.playerRig.y + 55, full ? 72 : 62);
    this.cameras.main.shake(full ? 120 : 85, full ? 0.0056 : 0.0038);

    const baseDmg = getItemDef('weapon_fire_axe').weaponStats?.damage ?? 58;
    const spinDmg = Math.round(baseDmg * Phaser.Math.Linear(1.2, 2.0, charge));
    const spinRadius = full ? 78 : 68;

    // 破坏周围木门/木墙
    for (const obs of [...this.obstacles.getChildren()]) {
      if (!obs.active) continue;
      if (obs.getData('woodDoorRef') || obs.getData('woodWallHp') !== undefined) {
        const go = obs as Phaser.GameObjects.Zone;
        if (Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, go.x, go.y) <= spinRadius + 14) {
          this.damageDestructibleObstacle(obs, spinDmg);
        }
      }
    }

    let hitAny = false;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      const dist = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, enemy.sprite.x, enemy.sprite.y);
      if (this.crystalLane && enemy.faction === this.laneSide) continue;
      if (dist <= spinRadius) {
        hitAny = true;
        const hit = applyDamageToArmorState(enemy.armorState, spinDmg, MELEE_ARMOR_PEN_TIER, 'playerToEnemy');
        const dmg = Math.max(1, hit.healthDamage || hit.totalHit);
        enemy.hp -= hit.healthDamage;
        enemy.alertUntil = this.time.now + 5000;
        const outAng = Phaser.Math.Angle.Between(this.playerRig.x, this.playerRig.y, enemy.sprite.x, enemy.sprite.y);
        enemy.sprite.x += Math.cos(outAng) * (full ? 28 : 20);
        enemy.sprite.y += Math.sin(outAng) * (full ? 28 : 20);
        soundEngine.playHit(hit.penetrated);
        this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y, dmg, hit.penetrated);
        eventBus.emit('combat:log', {
          side: 'player',
          actor: '玩家',
          weapon: full ? '消防斧·满蓄旋风斩' : '消防斧·旋风斩',
          bulletTier: MELEE_ARMOR_PEN_TIER,
          target: enemy.baseLabel ?? '敌人',
          penetrated: hit.penetrated,
          armorDamage: hit.armorDamage,
          healthDamage: hit.healthDamage,
          tags: enemy.hp <= 0 ? ['击杀'] : hit.armorBroken ? ['破甲'] : undefined,
        });
        enemy.sprite.setTint(full ? 0xfbbf24 : 0xff6b6b);
        this.time.delayedCall(100, () => {
          if (enemy.sprite.active) {
            if (enemy.rank === 'mercenary') enemy.sprite.setTint(0x9bc4ff);
            else if (enemy.rank === 'boss') enemy.sprite.setTint(0xffb86c);
            else enemy.sprite.clearTint();
          }
        });
        if (enemy.hp <= 0) {
          useGameStore().noteMissionGoal('kill', enemy.rank, this.registry.get('customMapDocument')?.id, enemy.sprite.getData('missionSpawn'));
          this.killEnemy(i);
        }
      }
    }
    if (hitAny && this.physics.world) {
      this.physics.world.pause();
      window.setTimeout(() => {
        if (this.sys?.isActive() && this.physics?.world) this.physics.world.resume();
      }, full ? 55 : 35);
    }
  }

  private updateKnifeChargeBar(time: number, angle: number): void {
    const p = Phaser.Math.Clamp((time - this.knifeChargeStartAt) / 480, 0, 1);
    if (!this.knifeIndicatorGfx) {
      this.knifeIndicatorGfx = this.add.graphics().setDepth(2);
    }
    this.knifeIndicatorGfx.clear();
    drawKnifeLungeIndicator(this.knifeIndicatorGfx, this.playerRig.x, this.playerRig.y + 6, angle, p, 102, 12);
  }

  private performKnifeLunge(angle: number): void {
    this.stamina = Math.max(0, this.stamina - 18);
    this.meleeCooldownMs = 180;
    const lungeSpeed = 68 / 0.14;
    this.meleeLungeVx = Math.cos(angle) * lungeSpeed;
    this.meleeLungeVy = Math.sin(angle) * lungeSpeed;
    this.meleeLungeUntil = this.time.now + 140;

    this.playerRig.triggerMeleeSlash('knife_lunge', angle);
    soundEngine.playKnifeSlash();
    spawnKnifeLungeVfx(this, this.playerRig.x, this.playerRig.y - 4, angle, this.playerRig.y + 55, 87);

    const baseDmg = getItemDef('weapon_knife').weaponStats?.damage ?? MELEE_DAMAGE;
    const lungeDmg = Math.round(baseDmg * 1.8);
    const lungeRange = 120;
    let hitAny = false;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      const dist = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, enemy.sprite.x, enemy.sprite.y);
      if (this.crystalLane && enemy.faction === this.laneSide) continue;
      if (dist <= lungeRange) {
        const angToE = Phaser.Math.Angle.Between(this.playerRig.x, this.playerRig.y, enemy.sprite.x, enemy.sprite.y);
        const diff = Math.abs(Phaser.Math.Angle.Wrap(angToE - angle));
        const dot = Math.cos(angToE) * Math.cos(angle) + Math.sin(angToE) * Math.sin(angle);
        if (dot > 0.5 && diff <= 0.36) {
          hitAny = true;
          const penTier = Math.min(6, MELEE_ARMOR_PEN_TIER + 1) as GearTier;
          const hit = applyDamageToArmorState(enemy.armorState, lungeDmg, penTier, 'playerToEnemy');
          const dmg = Math.max(1, hit.healthDamage || hit.totalHit);
          enemy.hp -= hit.healthDamage;
          enemy.alertUntil = this.time.now + 5000;
          enemy.sprite.x += Math.cos(angle) * 14;
          enemy.sprite.y += Math.sin(angle) * 14;
          soundEngine.playHit(hit.penetrated);
          this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y, dmg, hit.penetrated);
          eventBus.emit('combat:log', {
            side: 'player',
            actor: '玩家',
            weapon: '战术匕首·突进穿刺',
            bulletTier: penTier,
            target: enemy.baseLabel ?? '敌人',
            penetrated: hit.penetrated,
            armorDamage: hit.armorDamage,
            healthDamage: hit.healthDamage,
            tags: enemy.hp <= 0 ? ['击杀'] : hit.armorBroken ? ['破甲'] : undefined,
          });
          enemy.sprite.setTint(0xe0f2fe);
          this.time.delayedCall(90, () => {
            if (enemy.sprite.active) {
              if (enemy.rank === 'mercenary') enemy.sprite.setTint(0x9bc4ff);
              else if (enemy.rank === 'boss') enemy.sprite.setTint(0xffb86c);
              else enemy.sprite.clearTint();
            }
          });
          if (enemy.hp <= 0) {
            useGameStore().noteMissionGoal('kill', enemy.rank, this.registry.get('customMapDocument')?.id, enemy.sprite.getData('missionSpawn'));
            this.killEnemy(i);
          }
        }
      }
    }
    if (hitAny) {
      this.cameras.main.shake(60, 0.0032);
      if (this.physics.world) {
        this.physics.world.pause();
        window.setTimeout(() => {
          if (this.sys?.isActive() && this.physics?.world) this.physics.world.resume();
        }, 30);
      }
    }
  }

  private spawnBullet(
    x: number,
    y: number,
    angle: number,
    speed: number,
    damage: number,
    range: number,
    fromPlayer: boolean,
    penLevel = 2,
    falloffStartPx = 9999,
    falloffMultiplier = 1,
    knockbackPx = 0,
    piercing = false,
    specialEffect?: SpecialUpgradeEffect,
    affixes?: AggregatedWeaponAffixes,
    bulletScale = 1,
    bulletCaliber?: AmmoCaliber
  ): void {
    const group = fromPlayer ? this.playerBullets : this.enemyBullets;
    const key = fromPlayer ? 'bullet_player' : 'bullet_enemy';
    const bullet = group.get(x, y, key) as Bullet | null;
    if (!bullet) return;

    bullet.setActive(true).setVisible(true);
    if (fromPlayer) {
      bullet.setTint(getBulletTierColor(penLevel));
    } else {
      bullet.clearTint();
    }
    bullet.setScale(bulletScale);
    if (bullet.body) {
      const baseR = Math.max(4, Math.round(6 * bulletScale));
      (bullet.body as Phaser.Physics.Arcade.Body).setCircle(baseR);
    }
    bullet.setRotation(angle);
    bullet.setDepth(y + 10);
    bullet.damage = damage;
    bullet.penLevel = penLevel;
    bullet.spawnX = x;
    bullet.spawnY = y;
    bullet.maxRange = range;
    bullet.falloffStartPx = falloffStartPx;
    bullet.falloffMultiplier = falloffMultiplier;
    bullet.knockbackPx = knockbackPx;
    bullet.piercing = piercing;
    bullet.specialEffect = specialEffect;
    bullet.affixes = affixes;
    bullet.bulletScale = bulletScale;
    bullet.bulletCaliber = bulletCaliber;
    bullet.bulletTier = penLevel;
    bullet.hitIds = piercing ? new Set() : undefined;
    bullet.fromPlayer = fromPlayer;
    this.physics.velocityFromRotation(angle, speed, bullet.body!.velocity);

    // Distinct high-contrast bullet & tracer visuals per weapon caliber / faction
    const tierColor = fromPlayer ? getBulletTierColor(penLevel) : 0xff5a52;
    if (!fromPlayer) {
      // 敌人子弹：亮红圆球（带纯白中心），混战中一眼区分躲避
      const eGlow = this.add.circle(x, y, 5.2, tierColor, 0.42).setBlendMode(Phaser.BlendModes.ADD).setDepth(y + 9);
      const eCore = this.add.circle(x, y, 2.2, 0xffffff, 0.95).setBlendMode(Phaser.BlendModes.ADD).setDepth(y + 10);
      const travel = speed * 0.08;
      this.tweens.add({
        targets: [eGlow, eCore],
        x: x + Math.cos(angle) * travel,
        y: y + Math.sin(angle) * travel,
        alpha: 0,
        duration: 90,
        onComplete: () => {
          eGlow.destroy();
          eCore.destroy();
        },
      });
    } else if (bulletCaliber === 'shotgun') {
      // 霰弹枪：圆形钢珠/弹丸 + 短促光晕
      const pGlow = this.add.circle(x, y, 4.8, tierColor, 0.48).setBlendMode(Phaser.BlendModes.ADD).setDepth(y + 9);
      const pCore = this.add.circle(x, y, 1.9, 0xffffff, 0.96).setBlendMode(Phaser.BlendModes.ADD).setDepth(y + 10);
      const travel = speed * 0.065;
      this.tweens.add({
        targets: [pGlow, pCore],
        x: x + Math.cos(angle) * travel,
        y: y + Math.sin(angle) * travel,
        alpha: 0,
        duration: 75,
        onComplete: () => {
          pGlow.destroy();
          pCore.destroy();
        },
      });
    } else if (bulletCaliber === 'smg' || bulletCaliber === 'pistol') {
      // 手枪 / 冲锋枪：紧凑圆润药丸胶囊 + 短尾迹
      const isSmg = bulletCaliber === 'smg';
      const len = isSmg ? 10 : 13;
      const h = isSmg ? 3.4 : 4.0;
      const tx = x + Math.cos(angle) * (len / 2);
      const ty = y + Math.sin(angle) * (len / 2);
      const outer = this.add.ellipse(tx, ty, len, h, tierColor, 0.85).setRotation(angle).setBlendMode(Phaser.BlendModes.ADD).setDepth(y + 9);
      const core = this.add.ellipse(tx, ty, Math.round(len * 0.55), h * 0.48, 0xffffff, 0.98).setRotation(angle).setBlendMode(Phaser.BlendModes.ADD).setDepth(y + 10);
      const travel = speed * 0.07 + len / 2;
      this.tweens.add({
        targets: [outer, core],
        x: x + Math.cos(angle) * travel,
        y: y + Math.sin(angle) * travel,
        alpha: 0,
        duration: 80,
        onComplete: () => {
          outer.destroy();
          core.destroy();
        },
      });
    } else {
      // 步枪 / 机枪 / 狙击 / 穿甲：流线型拉长高亮曳光弹
      const isSniper = bulletCaliber === 'sniper' || piercing;
      const tracerLen = isSniper ? 56 : penLevel >= 3 ? 36 : 24;
      const tx = x + Math.cos(angle) * (tracerLen / 2);
      const ty = y + Math.sin(angle) * (tracerLen / 2);
      const outer = this.add
        .rectangle(tx, ty, tracerLen, isSniper ? 3.8 : 3.2, tierColor, 0.85)
        .setRotation(angle)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(y + 9);
      const core = this.add
        .rectangle(tx, ty, Math.round(tracerLen * 0.72), isSniper ? 1.6 : 1.4, 0xffffff, 0.96)
        .setRotation(angle)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(y + 10);
      const travel = speed * 0.09 + tracerLen / 2;
      this.tweens.add({
        targets: [outer, core],
        x: x + Math.cos(angle) * travel,
        y: y + Math.sin(angle) * travel,
        alpha: 0,
        duration: isSniper ? 115 : 92,
        onComplete: () => {
          outer.destroy();
          core.destroy();
        },
      });
    }
  }

  private handleReload(): void {
    if (Phaser.Input.Keyboard.JustDown(this.keys.R)) {
      this.startReload();
    }
  }

  private startReload(): void {
    if (this.isReloading || !this.loadout.weapon || this.usingKnife) return;
    const weaponStats = getItemDef(this.loadout.weapon).weaponStats!;
    const effBallistics = this.getActiveWeaponBallistics();
    const effectiveMagSize = effBallistics?.magSize ?? weaponStats.magSize;
    if (effectiveMagSize <= 0 || (this.ammoInMag >= effectiveMagSize && !this.jammedByCurse)) return;

    const needed = Math.max(1, effectiveMagSize - this.ammoInMag);
    let available = 0;
    this.consumePlayerAmmo(0, (val) => {
      available = val;
    });
    this.reserveAmmo = available;
    // Check reserve via store event
    if (available <= 0 && !this.jammedByCurse) {
      this.triggerDryFire(this.time.now);
      return;
    }

    const agg = effBallistics?.affixesAgg;
    let reloadMs = effBallistics?.reloadTimeMs ?? weaponStats.reloadMs;
    if (this.armorAffixAgg.reloadSpeedBonus > 0) {
      reloadMs = Math.round(reloadMs / (1 + this.armorAffixAgg.reloadSpeedBonus));
    }
    if (this.time.now < this.emptyMagFrenzyUntil) {
      reloadMs = Math.round(reloadMs * 0.5);
    }
    // M8 过载热熔：连续开火超过半个弹匣后枪管过热，换弹耗时 +40%
    if (agg?.hasOverheatMelt && this.firedSinceReload > effectiveMagSize * 0.5) {
      reloadMs = Math.round(reloadMs * 1.4);
      eventBus.emit('raid:log', { text: '枪管过热！换弹速度变慢', tone: 'warn' });
    }

    this.reloadTimer?.remove(false);
    this.isReloading = true;
    // 卸下空弹匣视觉（掉落在脚下短暂停留后淡出）
    const magDrop = this.add
      .rectangle(this.playerRig.x + (Math.cos(this.lastAimAngle) >= 0 ? 6 : -6), this.playerRig.y + 4, 4, 6, 0x2a313a, 0.92)
      .setDepth(2);
    this.tweens.add({
      targets: magDrop,
      y: this.playerRig.y + 14,
      angle: 65,
      alpha: 0,
      duration: 420,
      ease: 'Quad.In',
      onComplete: () => magDrop.destroy(),
    });
    soundEngine.playReload();
    this.syncHud();
    this.reloadTimer = this.time.delayedCall(reloadMs, () => {
      this.reloadTimer = null;
      if (this.raidEnded || !this.loadout.weapon) {
        this.isReloading = false;
        return;
      }
      this.jammedByCurse = false;
      this.firedSinceReload = 0;
      this.postReloadShotReady = true;
      const curStats = this.getActiveWeaponBallistics();
      const rawNeeded = Math.max(0, (curStats?.magSize ?? needed) - this.ammoInMag);
      const shortRounds = curStats?.affixesAgg?.shortLoadRounds ?? 0;
      const curNeeded = shortRounds > 0 && rawNeeded > 1 ? Math.max(1, rawNeeded - shortRounds) : rawNeeded;
      if (curNeeded <= 0) {
        this.isReloading = false;
        this.syncHud();
        return;
      }
      this.consumePlayerAmmo(curNeeded, (loaded) => {
        this.ammoInMag += loaded;
        this.isReloading = false;
        this.syncHud();
      });
    });
  }

  private consumePlayerAmmo(amount: number, callback: (loaded: number) => void): void {
    // 编辑器的自定义装备与备弹独立于玩家仓库。
    if (useGameStore().isPlaytest) {
      const loaded = amount > 0 ? Math.min(amount, this.reserveAmmo) : this.reserveAmmo;
      if (amount > 0) this.reserveAmmo -= loaded;
      callback(loaded);
      return;
    }
    eventBus.emit('player:consume-ammo', { amount, callback });
  }

  private triggerDryFire(time: number): void {
    if (time - this.lastDryFireAt < 350) return;
    this.lastDryFireAt = time;
    soundEngine.playDryFire();
    eventBus.emit('raid:log', { text: '咔哒——弹匣与备弹均已打空！', tone: 'warn' });

    const tip = this.add
      .text(this.playerRig.x, this.playerRig.y - 76, '弹匣已空', worldTextStyle('11px', '#ff4d4f', 2.5))
      .setOrigin(0.5)
      .setDepth(9550);

    this.tweens.add({
      targets: tip,
      y: tip.y - 18,
      alpha: 0,
      duration: 550,
      onComplete: () => tip.destroy(),
    });
  }

  private getNearestContainer(): WorldContainer | null {
    let best: WorldContainer | null = null;
    let bestDist = 72;
    for (const c of this.containers) {
      const d = Phaser.Math.Distance.Between(
        this.playerRig.x,
        this.playerRig.y,
        c.sprite.x,
        c.sprite.y
      );
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  }

  private handleInteract(): void {
    if (!Phaser.Input.Keyboard.JustDown(this.keys.E)) return;
    this.performInteract();
  }

  private performInteract(): void {
    if (this.catastrophe?.interact()) return;
    const nearestCrate = this.getNearestContainer();
    const nearestDoor = this.getNearestDoor(92);

    if (nearestCrate && nearestDoor) {
      const dCrate = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, nearestCrate.sprite.x, nearestCrate.sprite.y);
      const dDoor = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, nearestDoor.x, nearestDoor.y);
      if (dDoor < dCrate) {
        this.setDoorOpen(nearestDoor, !nearestDoor.isOpen);
        return;
      }
    } else if (nearestDoor) {
      this.setDoorOpen(nearestDoor, !nearestDoor.isOpen);
      return;
    }

    if (!nearestCrate) return;
    if (nearestCrate.data.id.startsWith('drop_')) {
      this.openVicinityDrops(nearestCrate);
      return;
    }
    useGameStore().noteMissionGoal('inspect', '', this.registry.get('customMapDocument')?.id, nearestCrate.sprite.getData('missionContainer'));
    nearestCrate.data.searched = true;
    this.refreshContainerVisual(nearestCrate);
    const mp = useMultiplayerStore();
    if (mp.isMultiplayerRaid) {
      mp.sendWs('raid:container_init', {
        containerId: nearestCrate.data.id,
        items: nearestCrate.data.items,
      });
    }
    this.isPausedByUi = true;
    eventBus.emit('loot:open', nearestCrate.data);
  }

  private getEnemyHitbox(enemy: EnemyEntity): { cx: number; cy: number; rx: number; ry: number } {
    const sp = enemy.sprite;
    const scX = Math.max(0.3, Math.abs(sp.scaleX || 1));
    const scY = Math.max(0.3, Math.abs(sp.scaleY || 1));
    const r = enemy.rank;
    if (r === 'burrow_nest') {
      return { cx: sp.x, cy: sp.y - 38 * scY, rx: 46 * scX, ry: 38 * scY };
    }
    if (r === 'burrow_black_bug' || r === 'burrow_red_bug') {
      return { cx: sp.x, cy: sp.y - 16 * scY, rx: 20 * scX, ry: 16 * scY };
    }
    if (r === 'heavy_gunner') {
      return { cx: sp.x, cy: sp.y - 54 * scY, rx: 36 * scX, ry: 52 * scY };
    }
    if (r === 'raider_chief') {
      return { cx: sp.x, cy: sp.y - 58 * scY, rx: 36 * scX, ry: 56 * scY };
    }
    if (r === 'zombie') {
      if (enemy.zombieStage === 2) {
        return { cx: sp.x, cy: sp.y - 22 * scY, rx: 34 * scX, ry: 22 * scY };
      }
      return { cx: sp.x, cy: sp.y - 44 * scY, rx: 28 * scX, ry: 44 * scY };
    }
    if (isBestiaryEnemyRank(r)) {
      return { cx: sp.x, cy: sp.y - 26 * scY, rx: 22 * scX, ry: 28 * scY };
    }
    if (r === 'lpc_zombie') {
      return { cx: sp.x, cy: sp.y - 30 * scY, rx: 22 * scX, ry: 30 * scY };
    }
    if (r === 'dazhuang') {
      return { cx: sp.x, cy: sp.y - 44 * scY, rx: 30 * scX, ry: 48 * scY };
    }
    if (r === 'sniper' || r === 'shield' || r === 'pyro') {
      return { cx: sp.x, cy: sp.y - 42 * scY, rx: 28 * scX, ry: 44 * scY };
    }
    if (r === 'wasteland_hound' || r === 'acid_sac_beast' || r === 'carrion_crawler' || r === 'web_spider' || r === 'jump_spider') {
      return { cx: sp.x, cy: sp.y - 28 * scY, rx: 32 * scX, ry: 28 * scY };
    }
    // 标准人形（origin 居中 0.5, 0.5）
    return { cx: sp.x, cy: sp.y - 4 * scY, rx: 24 * scX, ry: 38 * scY };
  }

  private updateBullets(time: number): void {
    this.shotPings = this.shotPings.filter((p) => p.expiresAt > time);

    const checkGroup = (group: Phaser.Physics.Arcade.Group, isPlayer: boolean) => {
      for (const obj of [...group.getChildren()]) {
        const b = obj as Bullet;
        if (!b.active) continue;
        if (Phaser.Math.Distance.Between(b.spawnX, b.spawnY, b.x, b.y) > b.maxRange) {
          b.destroy();
          continue;
        }
        if (isPlayer) {
          const traveledPx = Phaser.Math.Distance.Between(b.spawnX, b.spawnY, b.x, b.y);
          const hitRadius = 28 * Math.max(1, b.bulletScale ?? 1);
          const mp = useMultiplayerStore();
          if (mp.isMultiplayerRaid) {
            let hitRemote = false;
            for (const rp of this.remotePlayers.values()) {
              if (!rp.alive) continue;
              if (Phaser.Math.Distance.Between(b.x, b.y, rp.rig.x, rp.rig.y) < hitRadius) {
                const weaponDef = this.loadout.weapon ? getItemDef(this.loadout.weapon) : null;
                mp.sendWs('raid:hit_player', {
                  targetUserId: rp.userId,
                  damage: Math.max(1, Math.round(b.damage)),
                  ammoLevel: b.penLevel ?? this.ammoLevel,
                  weaponName: weaponDef?.name ?? '武器',
                });
                this.spawnHitmarker(b.x, b.y, true, false);
                b.destroy();
                hitRemote = true;
                break;
              }
            }
            if (hitRemote) continue;
          }
          for (const enemy of [...this.enemies]) {
            if (!enemy || !enemy.sprite?.active || enemy.hp <= 0) continue;
            if (this.crystalLane && enemy.faction === this.laneSide) continue;
            if (b.hitIds?.has(enemy)) continue;
            const hb = this.getEnemyHitbox(enemy);
            const pad = 6 * Math.max(1, b.bulletScale ?? 1);
            const nx = (b.x - hb.cx) / (hb.rx + pad);
            const ny = (b.y - hb.cy) / (hb.ry + pad);
            if (nx * nx + ny * ny <= 1) {
              const curIdx = this.enemies.indexOf(enemy);
              if (curIdx === -1) continue;
              this.applyPlayerHitToEnemy(
                curIdx,
                enemy,
                time,
                b.damage,
                traveledPx,
                b.falloffStartPx,
                b.falloffMultiplier,
                b.rotation,
                b.knockbackPx,
                b.penLevel,
                b.specialEffect,
                b.affixes,
                b.bulletCaliber
              );
              if (b.piercing) {
                b.hitIds?.add(enemy);
              } else {
                b.destroy();
              }
              if (!b.piercing) break;
            }
          }
        } else {
          if (Phaser.Math.Distance.Between(b.x, b.y, this.playerRig.x, this.playerRig.y) < 24) {
            const eTags: string[] = [];
            const aa = this.armorAffixAgg;
            if (aa.reflectBulletChance > 0 && Math.random() < aa.reflectBulletChance) {
              const revAng = b.rotation + Math.PI;
              const refRange = Math.max(480, b.maxRange);
              this.spawnBullet(
                this.playerRig.x,
                this.playerRig.y,
                revAng,
                680,
                b.damage,
                refRange,
                true,
                b.penLevel
              );
              const refBullet = this.playerBullets.getLast(true) as Bullet | null;
              if (refBullet && refBullet.active) {
                refBullet.bulletTier = b.penLevel;
                refBullet.setTint(getBulletTierColor(b.penLevel));
              }
              b.destroy();
              eventBus.emit('combat:log', {
                side: 'player',
                actor: '磁力弹开',
                target: b.shooterLabel ?? '敌方枪手',
                tags: ['弹反子弹'],
              });
              soundEngine.playHit(false);
              continue;
            }
            const activeArmor =
              this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                ? this.bodyArmorState
                : this.headArmorState;
            const hit = applyDamageToArmorState(activeArmor, b.damage, b.penLevel as GearTier, 'enemyToPlayer');
            let extraWear = 0;
            if (b.enemyArmorWearMult && b.enemyArmorWearMult > 1 && activeArmor && activeArmor.currentDurability > 0) {
              extraWear = Math.round(hit.armorDamage * (b.enemyArmorWearMult - 1));
              activeArmor.currentDurability = Math.max(0, activeArmor.currentDurability - extraWear);
              eTags.push('碎甲');
            }
            if (b.enemyConcussMs && b.enemyConcussMs > 0) {
              this.playerSlowUntil = Math.max(this.playerSlowUntil, time + b.enemyConcussMs);
              eTags.push('震荡');
            }
            if (b.enemyMarkPlayer) {
              eTags.push('曳光标记');
              for (const ally of this.enemies) {
                if (ally.hp > 0 && Phaser.Math.Distance.Between(ally.sprite.x, ally.sprite.y, this.playerRig.x, this.playerRig.y) <= 420) {
                  ally.alertUntil = Math.max(ally.alertUntil ?? 0, time + 3000);
                }
              }
            }
            if (hit.healthDamage > 0 && b.enemyLifestealOwner && b.enemyLifestealOwner.hp > 0 && b.enemyLifestealOwner.sprite?.active) {
              const owner = b.enemyLifestealOwner;
              if (!owner.lifestealCdUntil || time >= owner.lifestealCdUntil) {
                owner.lifestealCdUntil = time + 3000;
                const healAmt = Math.max(5, Math.round(owner.maxHp * 0.15));
                owner.hp = Math.min(owner.maxHp, owner.hp + healAmt);
                this.spawnDamageNumber(owner.sprite.x, owner.sprite.y - 14, healAmt, true);
                eTags.push('嗜血');
              }
            }
            let dmgMult = 1;
            const shotDist = Phaser.Math.Distance.Between(b.spawnX, b.spawnY, this.playerRig.x, this.playerRig.y);
            if (hit.penetrated && aa.ricochetChance > 0 && Math.random() < aa.ricochetChance) {
              dmgMult *= 0.3;
              eTags.push('跳弹');
            }
            if (shotDist <= 140 && aa.closeDmgResist > 0) dmgMult *= 1 - aa.closeDmgResist;
            if (shotDist >= 250 && aa.farDmgResist > 0) dmgMult *= 1 - aa.farDmgResist;
            if (!this.lastPlayerMoving && (this.input.activePointer.rightButtonDown() || this.input.activePointer.leftButtonDown()) && aa.stationaryDmgResist > 0) {
              dmgMult *= 1 - aa.stationaryDmgResist;
            }
            if (this.hp <= this.maxHp * 0.35 && aa.lowHpDmgResist > 0) dmgMult *= 1 - aa.lowHpDmgResist;
            if (time < this.emergencyCoatUntil) {
              dmgMult *= 0.5;
              eTags.push('应急镀膜');
            }
            if (hit.armorBroken) {
              eTags.push('破甲');
              if (!this.emergencyCoatUsed && aa.emergencyCoatSpeedBonus > 0) {
                this.emergencyCoatUsed = true;
                this.emergencyCoatUntil = time + 4000;
                eventBus.emit('raid:log', { text: '「应急镀膜」触发！免伤50%并加速 4s', tone: 'info' });
              }
            }
            const penetrated = hit.penetrated;
            const finalHpDmg = Math.max(0, Math.round(hit.healthDamage * dmgMult));
            this.lastPlayerDamagedAt = time;
            this.hp = Math.max(0, this.hp - finalHpDmg);
            eventBus.emit('combat:log', {
              side: 'enemy',
              actor: b.shooterLabel ?? '敌方枪手',
              weapon: '步枪',
              bulletTier: b.penLevel,
              target: '玩家',
              penetrated,
              armorDamage: hit.armorDamage + extraWear,
              healthDamage: hit.healthDamage,
              tags: eTags.length > 0 ? eTags : undefined,
            });
            eventBus.emit('player:armor-sync', {
              headCurrent: this.headArmorState?.currentDurability ?? 0,
              bodyCurrent: this.bodyArmorState?.currentDurability ?? 0,
            });
            soundEngine.playHit(penetrated);
            this.spawnHitEffects(this.playerRig.x, this.playerRig.y, b.rotation, penetrated);
            this.playerRig.flashHit();
            b.destroy();
            if (this.hp <= 0) {
              this.finishRaid('kia');
            }
          }
        }
      }
    };

    checkGroup(this.playerBullets, true);
    checkGroup(this.enemyBullets, false);
  }

  private killEnemy(
    index: number,
    _lethalInfo?: {
      hasSoulRefill: boolean;
      caliber: AmmoCaliber;
      tier: number;
      magSize: number;
    }
  ): void {
    const enemy = this.enemies[index];
    const ex = enemy.sprite.x;
    const ey = enemy.sprite.y;
    const rank = enemy.rank;
    const eFlip = enemy.sprite.flipX;
    const eScaleX = enemy.sprite.scaleX;
    const eScaleY = enemy.sprite.scaleY;
    const eOriginX = enemy.sprite.originX;
    const eOriginY = enemy.sprite.originY;
    enemy.sprite.destroy();
    if (
      rank === 'wasteland_hound' ||
      rank === 'acid_sac_beast' ||
      rank === 'carrion_crawler' ||
      rank === 'burrow_nest' ||
      rank === 'burrow_black_bug' ||
      rank === 'burrow_red_bug' ||
      rank === 'sniper' ||
      rank === 'shield' ||
      rank === 'raider_chief' ||
      rank === 'zombie' ||
      rank === 'lpc_zombie' ||
      isBestiaryEnemyRank(rank) ||
      rank === 'pyro' ||
      rank === 'web_spider' ||
      rank === 'jump_spider'
    ) {
      const deathKey =
        rank === 'burrow_nest'
          ? 'burrow_nest_destroy'
          : rank === 'sniper'
            ? 'enemy_sniper_death'
            : rank === 'shield'
              ? 'enemy_shield_death'
              : rank === 'pyro'
                ? 'enemy_pyro_death'
                : rank === 'zombie'
                ? enemy.zombieStage === 2
                  ? 'zombie_crawler_death'
                  : enemy.zombieStage === 1
                    ? 'zombie_one_arm_death'
                    : 'zombie_normal_death'
                : rank === 'lpc_zombie'
                  ? 'lpc_zombie_body_death'
                : isBestiaryEnemyRank(rank)
                  ? `${rank}_death`
                : `${rank}_death`;
      if (this.anims.exists(deathKey)) {
        const corpseTex = rank === 'lpc_zombie' ? 'lpc_zombie_body' : isBestiaryEnemyRank(rank) ? rank : deathKey;
        const corpseFrame = rank === 'lpc_zombie' ? 260 : isBestiaryEnemyRank(rank) ? 32 : 0;
        const corpse = this.add
          .sprite(ex, ey, corpseTex, corpseFrame)
          .setOrigin(eOriginX, eOriginY)
          .setScale(eScaleX, eScaleY)
          .setFlipX(eFlip)
          .setDepth(ey - 2);
        const deadBestiaryDef = getBestiaryEnemyDef(rank);
        enemy.bestiaryCharge?.telegraph?.destroy();
        enemy.bestiaryCharge = undefined;
        if (deadBestiaryDef?.deathAcidPool) {
          const pool = this.add.ellipse(ex, ey - 2, 56, 32, 0x34d399, 0.38).setDepth(ey - 10);
          pool.setStrokeStyle(1.5, 0x6ee7b7, 0.55);
          this.bestiaryAcidPools.push({ x: ex, y: ey - 2, radius: 30, expiresAt: this.time.now + 3000 });
          this.tweens.add({
            targets: pool,
            alpha: 0,
            delay: 2200,
            duration: 800,
            onComplete: () => pool.destroy(),
          });
        }
        const corpseParts: Phaser.GameObjects.Sprite[] = [corpse];
        if (rank === 'lpc_zombie' && enemy.lpcActiveLayers?.length) {
          enemy.lpcActiveLayers.forEach((layer, idx) => {
            const oKey = `lpc_zombie_${layer}_death`;
            if (this.anims.exists(oKey)) {
              const os = this.add
                .sprite(ex, ey, `lpc_zombie_${layer}`, 260)
                .setOrigin(eOriginX, eOriginY)
                .setScale(eScaleX, eScaleY)
                .setDepth(ey - 2 + 0.01 * (idx + 1));
              os.play(oKey, true);
              corpseParts.push(os);
            }
          });
        }
        corpse.play(deathKey, true);
        corpse.once('animationcomplete', () => {
          this.tweens.add({
            targets: corpseParts,
            alpha: 0,
            duration: 600,
            onComplete: () => corpseParts.forEach((s) => s.destroy()),
          });
        });
      }
    }
    if (enemy.lpcOverlays) {
      for (const ov of enemy.lpcOverlays) ov.sprite.destroy();
      enemy.lpcOverlays = undefined;
    }
    enemy.groundShadow?.destroy();
    enemy.hpBarBg.destroy();
    enemy.hpBarFill.destroy();
    enemy.armorBarBg.destroy();
    enemy.armorBarFill.destroy();
    enemy.labelText.destroy();
    enemy.activeBubble?.destroy();
    enemy.auraCircle?.destroy();
    enemy.chargeTelegraph?.destroy();
    enemy.aimLine?.destroy();
    this.enemies.splice(index, 1);
    if (this.crystalLane) return;
    this.kills += 1;
    if (this.isWaveTestMap) {
      const isBoss = rank === 'bestiary_barrow_knight' || rank === 'bestiary_rotting_king';
      const isElite = rank === 'bestiary_corrupted_stag';
      const ammoAmt = isBoss ? 60 : isElite ? 36 : Phaser.Math.Between(18, 28);
      this.spawnWaveDrop(ex - 8, ey - 4, 'ammo', ammoAmt);
      if (isBoss || isElite || Math.random() < 0.45) {
        this.spawnWaveDrop(ex + 10, ey - 4, 'heal', isBoss ? 55 : isElite ? 35 : 22);
      }
      if (this.enemies.length === 0 && !this.wavePending) {
        this.wavePending = true;
        this.waveNextAt = this.time.now + 4000;
        this.showWaveBanner(
          `第 ${this.waveNumber} 波已清空！`,
          '趁现在拾取子弹与给养，4 秒后刷新下一波敌人…',
          '#34d399',
          3600
        );
      }
    }
    if (this.catastrophe) {
      const points = rank === 'raider_chief' || rank === 'boss' ? 500 : rank === 'dazhuang' || rank === 'heavy_gunner' ? 100 : 30;
      this.catastrophe.enemyRemoved(enemy.catastropheToken, ex, ey, points);
    }
    if (
      this.armorAffixAgg.hasBloodFear &&
      (rank === 'boss' || rank === 'raider_chief' || rank === 'heavy_gunner' || rank === 'dazhuang' || rank === 'mercenary')
    ) {
      const now = this.time.now;
      for (const other of this.enemies) {
        if (other.hp <= 0 || !other.sprite?.active) continue;
        if (other.rank === 'scavenger' || other.rank === 'militia_pipe' || other.rank === 'militia_bat') {
          if (Phaser.Math.Distance.Between(ex, ey, other.sprite.x, other.sprite.y) <= 240) {
            other.fleeingUntil = Math.max(other.fleeingUntil ?? 0, now + 2500);
            this.spawnSpeechBubble(other, '别杀我！我跑了！', now);
          }
        }
      }
    }

    // E21 自爆：死亡 0.8s 延迟后红圈爆炸
    if (enemy.affixes.includes('E21')) {
      const blastR = 95;
      const ring = this.add.circle(ex, ey, blastR, 0xff4d4f, 0.22).setStrokeStyle(2, 0xff4d4f, 0.9).setDepth(ey - 1);
      this.tweens.add({ targets: ring, scale: { from: 0.45, to: 1 }, alpha: { from: 0.8, to: 0.3 }, duration: 800 });
      this.time.delayedCall(800, () => {
        ring.destroy();
        if (this.raidEnded || !this.sys?.isActive()) return;
        const boom = this.add.circle(ex, ey, blastR, 0xff8c1a, 0.5).setDepth(9500);
        this.tweens.add({ targets: boom, alpha: 0, scale: 1.2, duration: 280, onComplete: () => boom.destroy() });
        this.cameras.main.shake(180, 0.008);
        soundEngine.playShot('weapon_shotgun');
        const pDist = Phaser.Math.Distance.Between(ex, ey, this.playerRig.x, this.playerRig.y);
        if (pDist <= blastR) {
          const bDmg = 28;
          this.hp = Math.max(0, this.hp - bDmg);
          this.playerRig.flashHit();
          eventBus.emit('combat:log', { side: 'enemy', actor: '自爆词条', target: '玩家', healthDamage: bDmg, tags: ['自爆'] });
          if (this.hp <= 0) this.finishRaid('kia');
        }
        for (const other of [...this.enemies]) {
          if (other.hp <= 0 || !other.sprite?.active) continue;
          if (Phaser.Math.Distance.Between(ex, ey, other.sprite.x, other.sprite.y) <= blastR) {
            other.hp -= 28;
            const oIdx = this.enemies.indexOf(other);
            if (other.hp <= 0 && oIdx !== -1) this.killEnemy(oIdx);
          }
        }
      });
    }

    // 怪物阵亡不再掉落可搜索包袱
    return;
  }

  private refreshContainerVisual(c: WorldContainer): void {
    if (c.data.id.startsWith('drop_')) return;
    if (c.data.searched) {
      const openKey = `container_${c.data.kind}_open`;
      if (this.textures.exists(openKey) && c.sprite.texture.key !== openKey) {
        c.sprite.setTexture(openKey);
      }
    }
    c.sprite.setAlpha(c.data.searched && c.data.items.length === 0 ? 0.8 : 1);
  }

  private getNearbyGroundDrops(radius = 104): WorldContainer[] {
    const list: { container: WorldContainer; dist: number }[] = [];
    for (const c of this.containers) {
      if (!c.data.id.startsWith('drop_') || c.data.items.length === 0) continue;
      const dist = Phaser.Math.Distance.Between(
        this.playerRig.x,
        this.playerRig.y,
        c.sprite.x,
        c.sprite.y
      );
      if (dist <= radius) {
        list.push({ container: c, dist });
      }
    }
    list.sort((a, b) => a.dist - b.dist);
    return list.map((x) => x.container);
  }

  private openVicinityDrops(fallback: WorldContainer): void {
    const nearby = this.getNearbyGroundDrops(104);
    const targets = nearby.length > 0 ? nearby : [fallback];
    const aggregated: InventoryItem[] = [];
    const tracked: { containerId: string; itemUid: string }[] = [];

    for (const c of targets) {
      const srcItem = c.data.items[0];
      if (!srcItem) continue;
      const def = getItemDef(srcItem.defId);
      let placedPos: { x: number; y: number } | null = null;
      for (let y = 0; y <= 6 - def.gridH && !placedPos; y++) {
        for (let x = 0; x <= 6 - def.gridW && !placedPos; x++) {
          let ok = true;
          for (const other of aggregated) {
            const oDef = getItemDef(other.defId);
            if (
              x < (other.gridX ?? 0) + oDef.gridW &&
              x + def.gridW > (other.gridX ?? 0) &&
              y < (other.gridY ?? 0) + oDef.gridH &&
              y + def.gridH > (other.gridY ?? 0)
            ) {
              ok = false;
              break;
            }
          }
          if (ok) placedPos = { x, y };
        }
      }
      if (!placedPos) continue;
      aggregated.push({
        ...srcItem,
        gridX: placedPos.x,
        gridY: placedPos.y,
        rotated: false,
        revealed: true,
      });
      tracked.push({ containerId: c.data.id, itemUid: srcItem.uid });
    }

    this.activeVicinityDrops = tracked;
    this.activeVicinityData = {
      id: 'vicinity_drops',
      kind: 'trash_bag',
      name: tracked.length > 1 ? `周围地面物资 (${tracked.length})` : targets[0].data.name,
      searched: true,
      items: aggregated,
    };
    this.isPausedByUi = true;
    eventBus.emit('loot:open', this.activeVicinityData);
  }

  private spawnGroundItemSprite(
    boxId: string,
    dropX: number,
    dropY: number,
    displayName: string,
    dropped: InventoryItem
  ): void {
    const def = getItemDef(dropped.defId);
    const iconKey = def.icon ? `item_icon:${def.icon}` : '';
    const hasIcon = Boolean(iconKey && this.textures.exists(iconKey));
    const texKey = hasIcon ? iconKey : 'loot_bag';
    const maxCells = Math.max(def.gridW, def.gridH);
    const targetSize = maxCells >= 3 ? 40 : maxCells === 2 ? 32 : 24;

    const itemSprite = this.physics.add.staticImage(dropX, dropY, texKey).setDepth(dropY);
    const applyScale = () => {
      const scale = Math.min(
        targetSize / Math.max(1, itemSprite.width),
        targetSize / Math.max(1, itemSprite.height)
      );
      itemSprite.setScale(scale);
    };
    applyScale();

    // 紧贴地面与阴影（去掉半空漂浮起始与弹跳）
    const shadow = this.add
      .ellipse(
        dropX,
        dropY + Math.max(4, itemSprite.displayHeight * 0.28),
        Math.max(16, itemSprite.displayWidth * 0.8),
        7,
        0x000000,
        0.38
      )
      .setDepth(dropY - 1);

    // 若该物品（如动态场景物件）的 PNG 还没缓存，立即按原图懒加载并替换，避免变成物资袋
    if (!hasIcon && iconKey && def.icon) {
      this.load.image(iconKey, def.icon);
      this.load.once(`filecomplete-image-${iconKey}`, () => {
        if (!itemSprite.active || !this.textures.exists(iconKey)) return;
        itemSprite.setTexture(iconKey);
        applyScale();
        shadow.setPosition(dropX, dropY + Math.max(4, itemSprite.displayHeight * 0.28));
        shadow.setDisplaySize(Math.max(16, itemSprite.displayWidth * 0.8), 7);
      });
      this.load.start();
    }

    this.containers.push({
      sprite: itemSprite,
      groundShadow: shadow,
      data: {
        id: boxId,
        kind: 'trash_bag',
        name: displayName,
        searched: true,
        items: [dropped],
      },
    });
  }

  private dropItemOnGround(item: InventoryItem): void {
    const def = getItemDef(item.defId);
    const dropX = Math.round(this.playerRig.x + Phaser.Math.Between(-20, 20));
    const dropY = Math.round(this.playerRig.y + Phaser.Math.Between(14, 26));
    const dropped: InventoryItem = {
      ...item,
      gridX: 0,
      gridY: 0,
      rotated: false,
      revealed: true,
    };
    const boxId = `drop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const displayName = item.quantity > 1 ? `${def.name} ×${item.quantity}` : def.name;
    this.spawnGroundItemSprite(boxId, dropX, dropY, displayName, dropped);

    const mp = useMultiplayerStore();
    if (mp.isMultiplayerRaid) {
      mp.sendWs('raid:drop_death_box', {
        boxId,
        isGroundDrop: true,
        name: displayName,
        x: dropX,
        y: dropY,
        items: [dropped],
      });
    }
    eventBus.emit('raid:log', { text: `已将「${displayName}」丢弃在地上（按 E 可拾回）`, tone: 'info' });
  }

  private moveEnemyToward(
    enemy: EnemyEntity,
    goalX: number,
    goalY: number,
    speed: number,
    time: number
  ): void {
    if (this.pathfinder.hasLineOfSight(enemy.sprite.x, enemy.sprite.y, goalX, goalY)) {
      enemy.pathNext = null;
      this.physics.moveTo(enemy.sprite, goalX, goalY, speed);
      enemy.sprite.setFlipX(goalX < enemy.sprite.x);
      return;
    }

    const needRefresh =
      !enemy.pathNext ||
      !enemy.pathUpdatedAt ||
      time - enemy.pathUpdatedAt > 340 ||
      Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, enemy.pathNext.x, enemy.pathNext.y) < 18;

    if (needRefresh) {
      enemy.pathNext = this.pathfinder.findNextWaypoint(
        enemy.sprite.x,
        enemy.sprite.y,
        goalX,
        goalY
      );
      enemy.pathUpdatedAt = time;
    }

    const wp = enemy.pathNext;
    if (wp) {
      this.physics.moveTo(enemy.sprite, wp.x, wp.y, speed);
      enemy.sprite.setFlipX(wp.x < enemy.sprite.x);
    } else {
      enemy.sprite.setVelocity(0, 0);
    }
  }

  private spawnAlertExclamation(enemy: EnemyEntity): void {
    const badge = this.add
      .text(enemy.sprite.x, enemy.sprite.y - 84, '!', worldTextStyle('18px', '#ff8c1a', 3))
      .setOrigin(0.5)
      .setScale(0.35)
      .setDepth(9650);

    this.tweens.add({
      targets: badge,
      scale: 1.3,
      y: badge.y - 8,
      duration: 130,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: badge,
          scale: 1.0,
          duration: 120,
          onComplete: () => {
            this.tweens.add({
              targets: badge,
              alpha: 0,
              y: badge.y - 6,
              delay: 360,
              duration: 180,
              onComplete: () => badge.destroy(),
            });
          },
        });
      },
    });
  }

  private spawnSpeechBubble(enemy: EnemyEntity, line: string, time: number): void {
    const cfg = RAID_COMBAT_CONFIG.enemyBarks;
    enemy.lastBarkAt = time;
    if (enemy.activeBubble) {
      enemy.activeBubble.destroy();
      enemy.activeBubble = null;
    }

    const container = this.add
      .container(enemy.sprite.x, enemy.sprite.y - 86)
      .setDepth(9620)
      .setScale(0.5);

    const txt = this.add
      .text(0, 0, line, {
        fontFamily: 'sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#f8fafc',
      })
      .setOrigin(0.5);

    const padX = 8;
    const padY = 5;
    const bw = Math.max(46, txt.width + padX * 2);
    const bh = txt.height + padY * 2;

    const bg = this.add.graphics();
    bg.fillStyle(0x10151c, 0.92);
    bg.lineStyle(1.5, 0xff8c1a, 0.9);
    bg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 6);
    bg.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 6);
    // 气泡底部指向头顶的小三角
    bg.fillStyle(0x10151c, 0.92);
    bg.fillTriangle(-5, bh / 2 - 1, 5, bh / 2 - 1, 0, bh / 2 + 6);
    bg.lineStyle(1.5, 0xff8c1a, 0.9);
    bg.lineBetween(-5, bh / 2, 0, bh / 2 + 6);
    bg.lineBetween(5, bh / 2, 0, bh / 2 + 6);

    container.add([bg, txt]);
    enemy.activeBubble = container;

    this.tweens.add({
      targets: container,
      scale: 1,
      duration: 130,
      ease: 'Back.easeOut',
    });

    this.time.delayedCall(cfg.bubbleDurationMs, () => {
      if (!container.active) return;
      this.tweens.add({
        targets: container,
        alpha: 0,
        duration: 220,
        onComplete: () => {
          if (enemy.activeBubble === container) {
            enemy.activeBubble = null;
          }
          container.destroy();
        },
      });
    });
  }

  private maybeTriggerCombatBark(enemy: EnemyEntity, isMilitia: boolean, time: number): void {
    const cfg = RAID_COMBAT_CONFIG.enemyBarks;
    if (enemy.lastBarkAt && time - enemy.lastBarkAt < cfg.bubbleCooldownMs) return;
    if (Math.random() > cfg.combatBubbleChance) return;
    const pool = isMilitia ? cfg.militiaTrashTalk : cfg.rangedTrashTalk;
    const line = pool[Phaser.Math.Between(0, pool.length - 1)];
    if (line) this.spawnSpeechBubble(enemy, line, time);
  }

  private updateDazhuangAI(
    enemy: EnemyEntity,
    time: number,
    dist: number,
    slowMult: number
  ): void {
    const dzCfg = RAID_COMBAT_CONFIG.dazhuang;
    const state = enemy.chargeState ?? 'idle';
    const maxChargePx = dzCfg.chargeDistanceM * RAID_COMBAT_CONFIG.pxPerMeter;

    // Stunned after hitting a solid stone/iron wall
    if (state === 'stunned') {
      enemy.sprite.setVelocity(0, 0);
      enemy.sprite.play('dazhuang_idle', true);
      if (time >= (enemy.chargeUntil ?? 0)) {
        enemy.chargeState = 'idle';
        enemy.sprite.clearTint();
      }
      return;
    }

    // Straight-line charge windup (locks direction + draws red telegraph arrow)
    if (state === 'windup') {
      enemy.sprite.setVelocity(0, 0);
      const angle = enemy.chargeAngle ?? 0;
      enemy.sprite.setFlipX(Math.cos(angle) < 0);
      if (!enemy.chargeTelegraph) {
        enemy.chargeTelegraph = this.add.graphics().setDepth(enemy.sprite.y - 6);
      }
      const g = enemy.chargeTelegraph;
      g.clear();
      const previewLen = Math.min(340, maxChargePx);
      g.lineStyle(18, 0xef4444, 0.24);
      g.beginPath();
      g.moveTo(enemy.sprite.x, enemy.sprite.y + 8);
      g.lineTo(enemy.sprite.x + Math.cos(angle) * previewLen, enemy.sprite.y + 8 + Math.sin(angle) * previewLen);
      g.strokePath();
      g.lineStyle(2, 0xf87171, 0.8);
      g.beginPath();
      g.moveTo(enemy.sprite.x, enemy.sprite.y + 8);
      g.lineTo(enemy.sprite.x + Math.cos(angle) * previewLen, enemy.sprite.y + 8 + Math.sin(angle) * previewLen);
      g.strokePath();

      if (time >= (enemy.chargeUntil ?? 0)) {
        enemy.chargeTelegraph?.destroy();
        enemy.chargeTelegraph = null;
        enemy.chargeState = 'charging';
        enemy.chargeStartX = enemy.sprite.x;
        enemy.chargeStartY = enemy.sprite.y;
        enemy.sprite.play('dazhuang_charge_run', true);
        this.cameras.main.shake(65, 0.0025);
      }
      return;
    }

    // Active straight-line bull rush (60m max, smashes wood walls/doors, stops on player)
    if (state === 'charging') {
      const angle = enemy.chargeAngle ?? 0;
      const spd = dzCfg.chargeSpeed * slowMult;
      const vx = Math.cos(angle) * spd;
      const vy = Math.sin(angle) * spd;
      enemy.sprite.setVelocity(vx, vy);
      enemy.sprite.setFlipX(Math.cos(angle) < 0);
      if (enemy.sprite.anims.currentAnim?.key !== 'dazhuang_charge_run') {
        enemy.sprite.play('dazhuang_charge_run', true);
      }

      // Dust trail while charging
      if (!enemy.chargeDustAt || time - enemy.chargeDustAt > 90) {
        enemy.chargeDustAt = time;
        const dust = this.add
          .circle(enemy.sprite.x, enemy.sprite.y + 24, Phaser.Math.Between(5, 8), 0x8b7e6d, 0.48)
          .setDepth(enemy.sprite.y - 4);
        this.tweens.add({
          targets: dust,
          scale: 2.1,
          alpha: 0,
          duration: 300,
          onComplete: () => dust.destroy(),
        });
      }

      // Check wood doors & wood walls straight ahead -> SMASH through them!
      const probeX = enemy.sprite.x + Math.cos(angle) * 44;
      const probeY = enemy.sprite.y + Math.sin(angle) * 44;
      let smashedWood = false;
      for (const obs of [...this.obstacles.getChildren()]) {
        if (!obs.active) continue;
        if (obs.getData('woodDoorRef') || obs.getData('woodWallHp') !== undefined) {
          const go = obs as Phaser.GameObjects.Zone;
          if (Phaser.Math.Distance.Between(probeX, probeY, go.x, go.y) < 52) {
            this.damageDestructibleObstacle(obs, 999);
            smashedWood = true;
          }
        }
      }

      // Hit player -> deal heavy damage, knockback & STOP immediately
      if (dist < 56) {
        const activeArmor =
          this.bodyArmorState && this.bodyArmorState.currentDurability > 0
            ? this.bodyArmorState
            : this.headArmorState;
        const hit = applyDamageToArmorState(activeArmor, dzCfg.chargeDamage, dzCfg.chargePenLevel as GearTier);
        this.hp = Math.max(0, this.hp - hit.healthDamage);
        eventBus.emit('player:armor-sync', {
          headCurrent: this.headArmorState?.currentDurability ?? 0,
          bodyCurrent: this.bodyArmorState?.currentDurability ?? 0,
        });
        this.playerRig.flashHit();
        this.applyKnockbackSafely(
          this.playerRig,
          Math.cos(angle) * dzCfg.chargeKnockbackPx,
          Math.sin(angle) * dzCfg.chargeKnockbackPx
        );
        this.cameras.main.shake(140, 0.006);
        soundEngine.playHit(hit.multiplier >= 1.0 || hit.armorDamage === 0);
        enemy.sprite.setVelocity(0, 0);
        enemy.chargeState = 'idle';
        enemy.chargeCooldownUntil = time + dzCfg.chargeCooldownMs;
        if (this.hp <= 0) this.finishRaid('kia');
        return;
      }

      // Stop if reached 60m straight-line max distance
      const traveled = Phaser.Math.Distance.Between(
        enemy.chargeStartX ?? enemy.sprite.x,
        enemy.chargeStartY ?? enemy.sprite.y,
        enemy.sprite.x,
        enemy.sprite.y
      );
      if (traveled >= maxChargePx) {
        enemy.sprite.setVelocity(0, 0);
        enemy.chargeState = 'idle';
        enemy.chargeCooldownUntil = time + dzCfg.chargeCooldownMs;
        return;
      }

      // Hit solid stone/iron wall or world bounds -> stop & stun
      const body = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
      const blocked =
        !smashedWood &&
        body &&
        (body.blocked.left || body.blocked.right || body.blocked.up || body.blocked.down);
      if (blocked) {
        enemy.sprite.setVelocity(0, 0);
        enemy.chargeState = 'stunned';
        enemy.chargeUntil = time + dzCfg.chargeStunMs;
        enemy.chargeCooldownUntil = time + dzCfg.chargeCooldownMs;
        enemy.sprite.setTint(0xfde68a);
        this.cameras.main.shake(100, 0.004);
      }
      return;
    }

    // Idle / chase / punch / initiate charge
    const hasLoS =
      dist < dzCfg.aggroRangePx &&
      this.pathfinder.hasLineOfSight(
        enemy.sprite.x,
        enemy.sprite.y,
        this.playerRig.x,
        this.playerRig.y
      );

    if (hasLoS) {
      enemy.alertUntil = time + 5000;
      const isPunching = Boolean(enemy.isAttackingUntil && time < enemy.isAttackingUntil);
      if (isPunching) {
        enemy.sprite.setVelocity(0, 0);
        return;
      }

      // Trigger straight-line charge when mid-range & cooldown ready
      if (
        dist >= dzCfg.chargeMinRangePx &&
        dist <= dzCfg.chargeMaxRangePx &&
        time >= (enemy.chargeCooldownUntil ?? 0)
      ) {
        enemy.chargeState = 'windup';
        enemy.chargeAngle = Phaser.Math.Angle.Between(
          enemy.sprite.x,
          enemy.sprite.y,
          this.playerRig.x,
          this.playerRig.y
        );
        enemy.chargeUntil = time + dzCfg.chargeWindupMs;
        enemy.sprite.setVelocity(0, 0);
        enemy.sprite.play('dazhuang_charge_windup', true);
        return;
      }

      if (dist <= dzCfg.punchRangePx) {
        enemy.sprite.setVelocity(0, 0);
        enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
        if (time - enemy.lastShotAt >= dzCfg.punchCooldownMs) {
          enemy.lastShotAt = time;
          enemy.isAttackingUntil = time + 420;
          enemy.sprite.play('dazhuang_punch', true);
          this.time.delayedCall(dzCfg.punchHitDelayMs, () => {
            if (this.raidEnded || this.isPausedByUi || !enemy.sprite.active || enemy.hp <= 0) return;
            const curDist = Phaser.Math.Distance.Between(
              enemy.sprite.x,
              enemy.sprite.y,
              this.playerRig.x,
              this.playerRig.y
            );
            if (curDist <= dzCfg.punchRangePx + 18) {
              const activeArmor =
                this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                  ? this.bodyArmorState
                  : this.headArmorState;
              const hit = applyDamageToArmorState(
                activeArmor,
                dzCfg.punchDamage,
                dzCfg.punchPenLevel as GearTier
              );
              this.hp = Math.max(0, this.hp - hit.healthDamage);
              eventBus.emit('player:armor-sync', {
                headCurrent: this.headArmorState?.currentDurability ?? 0,
                bodyCurrent: this.bodyArmorState?.currentDurability ?? 0,
              });
              this.playerRig.flashHit();
              const hitAngle = Phaser.Math.Angle.Between(
                enemy.sprite.x,
                enemy.sprite.y,
                this.playerRig.x,
                this.playerRig.y
              );
              this.applyKnockbackSafely(
                this.playerRig,
                Math.cos(hitAngle) * dzCfg.punchKnockbackPx,
                Math.sin(hitAngle) * dzCfg.punchKnockbackPx
              );
              this.cameras.main.shake(90, 0.004);
              soundEngine.playHit(hit.multiplier >= 1.0 || hit.armorDamage === 0);
              if (this.hp <= 0) this.finishRaid('kia');
            }
          });
        }
      } else {
        this.physics.moveToObject(enemy.sprite, this.playerRig, dzCfg.walkSpeed * slowMult);
        enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
        if (enemy.sprite.anims.currentAnim?.key !== 'dazhuang_walk') {
          enemy.sprite.play('dazhuang_walk', true);
        }
      }
    } else {
      // Follow authored patrol path if present, otherwise gentle random patrol
      if (!this.stepEnemyPatrol(enemy, time, dzCfg.patrolSpeed, slowMult)) {
        const pd = Phaser.Math.Distance.Between(
          enemy.sprite.x,
          enemy.sprite.y,
          enemy.patrolTarget.x,
          enemy.patrolTarget.y
        );
        if (pd < 18) {
          enemy.patrolTarget.set(
            enemy.patrolOrigin.x + Phaser.Math.Between(-110, 110),
            enemy.patrolOrigin.y + Phaser.Math.Between(-110, 110)
          );
        }
        this.physics.moveTo(
          enemy.sprite,
          enemy.patrolTarget.x,
          enemy.patrolTarget.y,
          dzCfg.patrolSpeed * slowMult
        );
        enemy.sprite.setFlipX(enemy.patrolTarget.x < enemy.sprite.x);
      }
      const b = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
      if (b && b.velocity.length() > 6 && enemy.sprite.anims.currentAnim?.key !== 'dazhuang_walk') {
        enemy.sprite.play('dazhuang_walk', true);
      }
    }
  }

  private stepEnemyPatrol(enemy: EnemyEntity, time: number, speed: number, slowMult: number): boolean {
    const pts = enemy.patrolPoints;
    if (!pts || pts.length === 0) return false;
    if (enemy.patrolWaitUntil && time < enemy.patrolWaitUntil) {
      enemy.sprite.setVelocity(0, 0);
      return true;
    }
    const idx = Math.max(0, Math.min(pts.length - 1, enemy.patrolIndex ?? 0));
    const wp = pts[idx];
    const dist = Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, wp.x, wp.y);
    if (dist < 18) {
      if (pts.length > 1) {
        const mode = enemy.patrolMode ?? 'loop';
        if (mode === 'pingpong') {
          let dir: 1 | -1 = enemy.patrolDir ?? 1;
          let next = idx + dir;
          if (next >= pts.length) {
            dir = -1;
            next = pts.length - 2;
          } else if (next < 0) {
            dir = 1;
            next = 1;
          }
          enemy.patrolDir = dir;
          enemy.patrolIndex = next;
        } else {
          enemy.patrolIndex = (idx + 1) % pts.length;
        }
      }
      if (enemy.patrolWaitMs && enemy.patrolWaitMs > 0) {
        enemy.patrolWaitUntil = time + enemy.patrolWaitMs;
        enemy.sprite.setVelocity(0, 0);
        return true;
      }
    }
    const target = pts[Math.max(0, Math.min(pts.length - 1, enemy.patrolIndex ?? 0))];
    this.physics.moveTo(enemy.sprite, target.x, target.y, speed * slowMult);
    enemy.sprite.setFlipX(target.x < enemy.sprite.x);
    return true;
  }

  private updateHoundAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = WASTELAND_HOUND_CONFIG;
    if (enemy.isAttackingUntil && time < enemy.isAttackingUntil) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }
    const hasLoS =
      dist < cfg.aggroRangePx &&
      this.pathfinder.hasLineOfSight(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);

    if (hasLoS) {
      enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
      if (dist <= cfg.attackRangePx) {
        enemy.sprite.setVelocity(0, 0);
        if (time - enemy.lastShotAt >= cfg.attackCooldownMs) {
          enemy.lastShotAt = time;
          enemy.isAttackingUntil = time + 420;
          enemy.sprite.play('wasteland_hound_bite', true);
          this.time.delayedCall(180, () => {
            if (!enemy.sprite?.active || enemy.hp <= 0 || this.raidEnded) return;
            const d = Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
            if (d <= cfg.attackRangePx + 24) {
              const activeArmor =
                this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                  ? this.bodyArmorState
                  : this.headArmorState;
              const hit = applyDamageToArmorState(activeArmor, enemy.damage, cfg.penLevel as GearTier);
              this.hp = Math.max(0, this.hp - hit.healthDamage);
              eventBus.emit('player:armor-sync', {
                headCurrent: this.headArmorState?.currentDurability ?? 0,
                bodyCurrent: this.bodyArmorState?.currentDurability ?? 0,
              });
              this.playerRig.flashHit();
              const ang = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
              this.applyKnockbackSafely(this.playerRig, Math.cos(ang) * cfg.knockbackPx, Math.sin(ang) * cfg.knockbackPx);
              soundEngine.playHit(hit.multiplier >= 1.0 || hit.armorDamage === 0);
              if (this.hp <= 0) this.finishRaid('kia');
            }
          });
        }
      } else {
        this.physics.moveToObject(enemy.sprite, this.playerRig, cfg.chaseSpeed * slowMult);
        if (enemy.sprite.anims.currentAnim?.key !== 'wasteland_hound_run') {
          enemy.sprite.play('wasteland_hound_run', true);
        }
      }
    } else {
      if (!this.stepEnemyPatrol(enemy, time, cfg.patrolSpeed, slowMult)) {
        const pd = Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, enemy.patrolTarget.x, enemy.patrolTarget.y);
        if (pd < 18) {
          enemy.patrolTarget.set(
            enemy.patrolOrigin.x + Phaser.Math.Between(-120, 120),
            enemy.patrolOrigin.y + Phaser.Math.Between(-120, 120)
          );
        }
        this.physics.moveTo(enemy.sprite, enemy.patrolTarget.x, enemy.patrolTarget.y, cfg.patrolSpeed * slowMult);
        enemy.sprite.setFlipX(enemy.patrolTarget.x < enemy.sprite.x);
      }
      const b = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
      if (b && b.velocity.length() > 6 && enemy.sprite.anims.currentAnim?.key !== 'wasteland_hound_walk') {
        enemy.sprite.play('wasteland_hound_walk', true);
      }
    }
  }

  private updateAcidBeastAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = ACID_SAC_BEAST_CONFIG;
    if (enemy.mutantState === 'windup') {
      enemy.sprite.setVelocity(0, 0);
      enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
      if (time >= (enemy.mutantUntil ?? 0)) {
        enemy.mutantState = 'active';
        enemy.mutantCooldownUntil = time + cfg.attackCooldownMs;
        enemy.isAttackingUntil = time + 450;
        enemy.sprite.play('acid_sac_beast_spit', true);
        this.fireAcidProjectile(enemy.sprite.x, enemy.sprite.y - 36, this.playerRig.x, this.playerRig.y, enemy.damage);
      }
      return;
    }
    if (enemy.isAttackingUntil && time < enemy.isAttackingUntil) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }

    const hasLoS =
      dist < cfg.aggroRangePx &&
      this.pathfinder.hasLineOfSight(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
    if (hasLoS) {
      enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
      if (dist <= cfg.attackRangePx && time >= (enemy.mutantCooldownUntil ?? 0)) {
        enemy.sprite.setVelocity(0, 0);
        enemy.mutantState = 'windup';
        enemy.mutantUntil = time + cfg.windupMs;
        enemy.sprite.play('acid_sac_beast_windup', true);
      } else if (dist > cfg.attackRangePx * 0.72) {
        this.physics.moveToObject(enemy.sprite, this.playerRig, cfg.chaseSpeed * slowMult);
        if (enemy.sprite.anims.currentAnim?.key !== 'acid_sac_beast_crawl') {
          enemy.sprite.play('acid_sac_beast_crawl', true);
        }
      } else {
        enemy.sprite.setVelocity(0, 0);
        if (enemy.sprite.anims.currentAnim?.key !== 'acid_sac_beast_idle') {
          enemy.sprite.play('acid_sac_beast_idle', true);
        }
      }
    } else {
      if (!this.stepEnemyPatrol(enemy, time, cfg.patrolSpeed, slowMult)) {
        const pd = Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, enemy.patrolTarget.x, enemy.patrolTarget.y);
        if (pd < 18) {
          enemy.patrolTarget.set(
            enemy.patrolOrigin.x + Phaser.Math.Between(-90, 90),
            enemy.patrolOrigin.y + Phaser.Math.Between(-90, 90)
          );
        }
        this.physics.moveTo(enemy.sprite, enemy.patrolTarget.x, enemy.patrolTarget.y, cfg.patrolSpeed * slowMult);
        enemy.sprite.setFlipX(enemy.patrolTarget.x < enemy.sprite.x);
      }
      const b = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
      if (b && b.velocity.length() > 6 && enemy.sprite.anims.currentAnim?.key !== 'acid_sac_beast_crawl') {
        enemy.sprite.play('acid_sac_beast_crawl', true);
      }
    }
  }

  private fireAcidProjectile(startX: number, startY: number, targetX: number, targetY: number, damage: number): void {
    const cfg = ACID_SAC_BEAST_CONFIG;
    const proj = this.add.sprite(startX, startY, 'acid_projectile', 0).setDepth(9000);
    proj.play('acid_projectile', true);
    const arcHeight = Math.max(58, Math.min(130, Phaser.Math.Distance.Between(startX, startY, targetX, targetY) * 0.34));
    const ctrlX = (startX + targetX) / 2;
    const ctrlY = Math.min(startY, targetY) - arcHeight;
    let prevX = startX;
    let prevY = startY;
    const prog = { t: 0 };
    this.tweens.add({
      targets: prog,
      t: 1,
      duration: cfg.flightTimeMs,
      ease: 'Linear',
      onUpdate: () => {
        if (!proj.active) return;
        const u = 1 - prog.t;
        const nx = u * u * startX + 2 * u * prog.t * ctrlX + prog.t * prog.t * targetX;
        const ny = u * u * startY + 2 * u * prog.t * ctrlY + prog.t * prog.t * targetY;
        const dx = nx - prevX;
        const dy = ny - prevY;
        if (Math.abs(dx) + Math.abs(dy) > 0.2) {
          proj.setRotation(Math.atan2(dy, dx));
        }
        proj.setPosition(nx, ny);
        prevX = nx;
        prevY = ny;
      },
      onComplete: () => {
        proj.destroy();
        if (this.raidEnded) return;
        const impact = this.add.sprite(targetX, targetY, 'acid_impact', 0).setOrigin(0.5, 0.90625).setScale(1.3).setDepth(targetY + 10);
        impact.play('acid_impact', true);
        impact.once('animationcomplete', () => impact.destroy());

        // Direct hit damage
        const hd = Phaser.Math.Distance.Between(targetX, targetY, this.playerRig.x, this.playerRig.y);
        if (hd <= cfg.puddleRadiusPx) {
          const activeArmor =
            this.bodyArmorState && this.bodyArmorState.currentDurability > 0
              ? this.bodyArmorState
              : this.headArmorState;
          const hit = applyDamageToArmorState(activeArmor, damage, cfg.projectilePenLevel as GearTier);
          this.hp = Math.max(0, this.hp - hit.healthDamage);
          eventBus.emit('player:armor-sync', {
            headCurrent: this.headArmorState?.currentDurability ?? 0,
            bodyCurrent: this.bodyArmorState?.currentDurability ?? 0,
          });
          this.playerRig.flashHit();
          if (this.hp <= 0) this.finishRaid('kia');
        }
        this.spawnAcidPuddle(targetX, targetY);
      },
    });
  }

  private spawnAcidPuddle(x: number, y: number): void {
    const cfg = ACID_SAC_BEAST_CONFIG;
    const puddle = this.add
      .sprite(x, y, 'acid_puddle', 0)
      .setOrigin(0.5, 0.90625)
      .setScale(1.5)
      .setAlpha(0.88)
      .setDepth(-30);
    puddle.play('acid_puddle', true);
    const tickEvent = this.time.addEvent({
      delay: cfg.puddleTickMs,
      repeat: Math.floor(cfg.puddleDurationMs / cfg.puddleTickMs),
      callback: () => {
        if (!puddle.active || this.raidEnded) return;
        const d = Phaser.Math.Distance.Between(x, y, this.playerRig.x, this.playerRig.y);
        if (d <= cfg.puddleRadiusPx) {
          const acidDmg = Math.max(
            1,
            Math.round(cfg.puddleDamage * (1 - this.armorAffixAgg.acidResist) * (1 - this.armorAffixAgg.dotResist * 0.5))
          );
          this.hp = Math.max(0, this.hp - acidDmg);
          this.playerAcidSlowUntil = Math.max(this.playerAcidSlowUntil, this.time.now + cfg.puddleTickMs + 250);
          this.spawnDamageNumber(this.playerRig.x, this.playerRig.y - 26, acidDmg, false);
          this.playerRig.flashHit();
          soundEngine.playHit(false);
          if (this.hp <= 0) this.finishRaid('kia');
        }
      },
    });
    this.time.delayedCall(cfg.puddleDurationMs, () => {
      tickEvent.remove(false);
      this.tweens.add({
        targets: puddle,
        alpha: 0,
        duration: 450,
        onComplete: () => puddle.destroy(),
      });
    });
  }

  private updateCrawlerAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = CARRION_CRAWLER_CONFIG;
    // Dormant ambush: wake up when player comes close or when damaged
    if (enemy.mutantState === 'dormant') {
      enemy.sprite.setVelocity(0, 0);
      if (enemy.sprite.anims.currentAnim?.key !== 'carrion_crawler_dormant') {
        enemy.sprite.play('carrion_crawler_dormant', true);
      }
      if (dist <= cfg.awakenRangePx || enemy.hp < enemy.maxHp) {
        enemy.mutantState = 'awaken';
        enemy.mutantUntil = time + cfg.awakenMs;
        enemy.sprite.play('carrion_crawler_awaken', true);
      }
      return;
    }
    if (enemy.mutantState === 'awaken') {
      enemy.sprite.setVelocity(0, 0);
      if (time >= (enemy.mutantUntil ?? 0)) {
        enemy.mutantState = 'active';
      }
      return;
    }
    if (enemy.mutantState === 'pounce') {
      const ang = enemy.pounceAngle ?? 0;
      enemy.sprite.setVelocity(Math.cos(ang) * cfg.pounceSpeed, Math.sin(ang) * cfg.pounceSpeed);
      if (dist < 48) {
        const activeArmor =
          this.bodyArmorState && this.bodyArmorState.currentDurability > 0
            ? this.bodyArmorState
            : this.headArmorState;
        const hit = applyDamageToArmorState(activeArmor, enemy.damage, cfg.penLevel as GearTier);
        this.hp = Math.max(0, this.hp - hit.healthDamage);
        eventBus.emit('player:armor-sync', {
          headCurrent: this.headArmorState?.currentDurability ?? 0,
          bodyCurrent: this.bodyArmorState?.currentDurability ?? 0,
        });
        this.playerRig.flashHit();
        this.applyKnockbackSafely(this.playerRig, Math.cos(ang) * cfg.knockbackPx, Math.sin(ang) * cfg.knockbackPx);
        soundEngine.playHit(hit.multiplier >= 1.0 || hit.armorDamage === 0);
        enemy.mutantState = 'active';
        enemy.sprite.setVelocity(0, 0);
        if (this.hp <= 0) this.finishRaid('kia');
        return;
      }
      if (time >= (enemy.mutantUntil ?? 0)) {
        enemy.mutantState = 'active';
      }
      return;
    }

    const hasLoS =
      dist < 480 &&
      this.pathfinder.hasLineOfSight(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
    if (hasLoS) {
      enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
      if (dist <= cfg.pounceRangePx && time >= (enemy.mutantCooldownUntil ?? 0)) {
        enemy.mutantState = 'pounce';
        enemy.mutantUntil = time + 420;
        enemy.mutantCooldownUntil = time + cfg.pounceCooldownMs;
        enemy.pounceAngle = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
        enemy.sprite.play('carrion_crawler_pounce', true);
      } else {
        this.physics.moveToObject(enemy.sprite, this.playerRig, cfg.chaseSpeed * slowMult);
        if (enemy.sprite.anims.currentAnim?.key !== 'carrion_crawler_crawl') {
          enemy.sprite.play('carrion_crawler_crawl', true);
        }
      }
    } else if (this.stepEnemyPatrol(enemy, time, cfg.patrolSpeed, slowMult)) {
      if (enemy.sprite.anims.currentAnim?.key !== 'carrion_crawler_crawl') {
        enemy.sprite.play('carrion_crawler_crawl', true);
      }
    } else {
      enemy.sprite.setVelocity(0, 0);
    }
  }

  private updateBurrowNestAI(enemy: EnemyEntity, time: number, dist: number): void {
    const cfg = BURROW_NEST_CONFIG;
    enemy.sprite.setVelocity(0, 0);
    const nCfg = enemy.nestCfg ?? {
      maxAliveBugs: cfg.maxAliveBugs,
      blackBugRatio: cfg.blackBugRatio,
      hpMult: cfg.spawnBugHpMult,
      damageMult: cfg.spawnBugDamageMult,
      speedMult: cfg.spawnBugSpeedMult,
    };
    const inTrigger = dist <= cfg.triggerRangePx;
    if (!enemy.nestActivated) {
      if (inTrigger || enemy.hp < enemy.maxHp) {
        enemy.nestActivated = true;
        // 首次触发立即生成 initialSpawnCount（默认 2 只）
        for (let i = 0; i < cfg.initialSpawnCount; i++) {
          this.spawnBugFromNest(enemy, nCfg);
        }
        enemy.nestNextSpawnAt =
          time + Phaser.Math.Between(cfg.spawnIntervalMsRange[0], cfg.spawnIntervalMsRange[1]);
      }
      return;
    }

    // 之后仅当玩家在巢穴触发范围内且存活虫子 < maxAliveBugs 时才出虫
    if (inTrigger && time >= (enemy.nestNextSpawnAt ?? 0)) {
      const aliveCount = this.enemies.filter((e) => e.ownerNest === enemy && e.hp > 0 && e.sprite?.active).length;
      if (aliveCount < nCfg.maxAliveBugs) {
        this.spawnBugFromNest(enemy, nCfg);
      }
      enemy.nestNextSpawnAt =
        time + Phaser.Math.Between(cfg.spawnIntervalMsRange[0], cfg.spawnIntervalMsRange[1]);
    }
  }

  private spawnBugFromNest(
    nest: EnemyEntity,
    nCfg: { maxAliveBugs: number; blackBugRatio: number; hpMult: number; damageMult: number; speedMult: number }
  ): void {
    const aliveCount = this.enemies.filter((e) => e.ownerNest === nest && e.hp > 0 && e.sprite?.active).length;
    if (aliveCount >= nCfg.maxAliveBugs) return;
    if (this.anims.exists('burrow_nest_spawn')) {
      nest.sprite.play('burrow_nest_spawn', true);
      nest.sprite.once('animationcomplete', () => {
        if (nest.sprite?.active && nest.hp > 0) {
          nest.sprite.play('burrow_nest_idle', true);
        }
      });
    }
    const isBlack = Math.random() < nCfg.blackBugRatio;
    const rank: EnemyRank = isBlack ? 'burrow_black_bug' : 'burrow_red_bug';
    const baseCfg = isBlack ? BURROW_BLACK_BUG_CONFIG : BURROW_RED_BUG_CONFIG;
    const spawnX = nest.sprite.x + Phaser.Math.Between(-28, 36);
    const spawnY = nest.sprite.y + Phaser.Math.Between(6, 26);
    const bugDamage = isBlack ? BURROW_BLACK_BUG_CONFIG.damage : BURROW_RED_BUG_CONFIG.explosionDamage;
    const levelOverride =
      BURROW_NEST_CONFIG.spawnBugLevel > 0
        ? (Math.max(1, Math.min(6, BURROW_NEST_CONFIG.spawnBugLevel)) as GearTier)
        : undefined;
    this.spawnEnemy(spawnX, spawnY, rank, [], {
      level: levelOverride,
      faction: nest.faction,
      hpOverride: Math.max(1, Math.round(baseCfg.hp * nCfg.hpMult)),
      damageOverride: Math.max(1, Math.round(bugDamage * nCfg.damageMult)),
      chaseSpeedOverride: Math.max(40, Math.round(baseCfg.chaseSpeed * nCfg.speedMult)),
    });
    const spawned = this.enemies[this.enemies.length - 1];
    if (spawned) {
      spawned.ownerNest = nest;
    }
  }

  private updateBlackBugAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = BURROW_BLACK_BUG_CONFIG;
    if (enemy.isAttackingUntil && time < enemy.isAttackingUntil) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }
    const hasLoS =
      dist < cfg.aggroRangePx &&
      this.pathfinder.hasLineOfSight(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
    if (hasLoS) {
      enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
      if (dist <= cfg.attackRangePx) {
        enemy.sprite.setVelocity(0, 0);
        if (time - enemy.lastShotAt >= cfg.attackCooldownMs) {
          enemy.lastShotAt = time;
          enemy.isAttackingUntil = time + 360;
          enemy.sprite.play('burrow_black_bug_bite', true);
          this.time.delayedCall(150, () => {
            if (!enemy.sprite?.active || enemy.hp <= 0 || this.raidEnded) return;
            const d = Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
            if (d <= cfg.attackRangePx + 22) {
              const activeArmor =
                this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                  ? this.bodyArmorState
                  : this.headArmorState;
              const hit = applyDamageToArmorState(activeArmor, enemy.damage, cfg.penLevel as GearTier);
              this.hp = Math.max(0, this.hp - hit.healthDamage);
              eventBus.emit('player:armor-sync', {
                headCurrent: this.headArmorState?.currentDurability ?? 0,
                bodyCurrent: this.bodyArmorState?.currentDurability ?? 0,
              });
              this.playerRig.flashHit();
              const ang = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
              this.applyKnockbackSafely(this.playerRig, Math.cos(ang) * cfg.knockbackPx, Math.sin(ang) * cfg.knockbackPx);
              soundEngine.playHit(hit.multiplier >= 1.0 || hit.armorDamage === 0);
              if (this.hp <= 0) this.finishRaid('kia');
            }
          });
        }
      } else {
        this.physics.moveToObject(enemy.sprite, this.playerRig, enemy.chaseSpeed * slowMult);
        if (enemy.sprite.anims.currentAnim?.key !== 'burrow_black_bug_rush') {
          enemy.sprite.play('burrow_black_bug_rush', true);
        }
      }
    } else if (this.stepEnemyPatrol(enemy, time, cfg.patrolSpeed, slowMult)) {
      if (enemy.sprite.anims.currentAnim?.key !== 'burrow_black_bug_walk') {
        enemy.sprite.play('burrow_black_bug_walk', true);
      }
    } else {
      enemy.sprite.setVelocity(0, 0);
    }
  }

  private updateRedBugAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = BURROW_RED_BUG_CONFIG;
    if (enemy.mutantState === 'warning') {
      enemy.sprite.setVelocity(0, 0);
      enemy.sprite.setTint(Math.floor(time / 90) % 2 === 0 ? 0xff4d4f : 0xffffff);
      if (time >= (enemy.mutantUntil ?? 0)) {
        this.detonateRedBug(enemy);
      }
      return;
    }

    const hasLoS =
      dist < cfg.aggroRangePx &&
      this.pathfinder.hasLineOfSight(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
    if (hasLoS) {
      enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
      if (dist <= cfg.warningTriggerRangePx) {
        enemy.mutantState = 'warning';
        enemy.mutantUntil = time + cfg.warningDurationMs;
        enemy.sprite.setVelocity(0, 0);
        enemy.sprite.play('burrow_red_bug_warning', true);
      } else {
        this.physics.moveToObject(enemy.sprite, this.playerRig, enemy.chaseSpeed * slowMult);
        if (enemy.sprite.anims.currentAnim?.key !== 'burrow_red_bug_rush') {
          enemy.sprite.play('burrow_red_bug_rush', true);
        }
      }
    } else if (this.stepEnemyPatrol(enemy, time, cfg.patrolSpeed, slowMult)) {
      if (enemy.sprite.anims.currentAnim?.key !== 'burrow_red_bug_walk') {
        enemy.sprite.play('burrow_red_bug_walk', true);
      }
    } else {
      enemy.sprite.setVelocity(0, 0);
    }
  }

  private detonateRedBug(enemy: EnemyEntity): void {
    if (!enemy.sprite?.active || enemy.hp <= 0) return;
    const cfg = BURROW_RED_BUG_CONFIG;
    const bx = enemy.sprite.x;
    const by = enemy.sprite.y;
    const blastDmg = enemy.damage;

    // Cleanup self directly (NOT killEnemy -> no loot bag explosion loop)
    const idx = this.enemies.indexOf(enemy);
    enemy.sprite.destroy();
    enemy.groundShadow?.destroy();
    enemy.hpBarBg.destroy();
    enemy.hpBarFill.destroy();
    enemy.armorBarBg.destroy();
    enemy.armorBarFill.destroy();
    enemy.labelText.destroy();
    enemy.activeBubble?.destroy();
    enemy.auraCircle?.destroy();
    enemy.chargeTelegraph?.destroy();
    if (idx !== -1) this.enemies.splice(idx, 1);

    // Explosion VFX (blast + smoke)
    soundEngine.playExplosion();
    this.cameras.main.shake(170, 0.008);
    const blast = this.add.sprite(bx, by, 'burrow_explosion_blast', 0).setOrigin(0.5, 0.9167).setScale(1.35).setDepth(9450);
    blast.play('burrow_explosion_blast', true);
    blast.once('animationcomplete', () => blast.destroy());
    const smoke = this.add.sprite(bx, by, 'burrow_explosion_smoke', 0).setOrigin(0.5, 0.9167).setScale(1.45).setDepth(9449);
    smoke.play('burrow_explosion_smoke', true);
    smoke.once('animationcomplete', () => smoke.destroy());

    // Damage & knockback player
    const pd = Phaser.Math.Distance.Between(bx, by, this.playerRig.x, this.playerRig.y);
    if (pd <= cfg.blastRadiusPx) {
      const activeArmor =
        this.bodyArmorState && this.bodyArmorState.currentDurability > 0
          ? this.bodyArmorState
          : this.headArmorState;
      const hit = applyDamageToArmorState(activeArmor, blastDmg, cfg.explosionPenLevel as GearTier);
      this.hp = Math.max(0, this.hp - hit.healthDamage);
      eventBus.emit('player:armor-sync', {
        headCurrent: this.headArmorState?.currentDurability ?? 0,
        bodyCurrent: this.bodyArmorState?.currentDurability ?? 0,
      });
      this.playerRig.flashHit();
      const ang = Phaser.Math.Angle.Between(bx, by, this.playerRig.x, this.playerRig.y);
      this.applyKnockbackSafely(this.playerRig, Math.cos(ang) * cfg.playerKnockbackPx, Math.sin(ang) * cfg.playerKnockbackPx);
      if (this.hp <= 0) this.finishRaid('kia');
    }

    // Splash nearby enemies: 10% damage + 3m (96px) knockback
    if (this.raidEnded) return;
    const splashDmg = Math.max(1, Math.round(blastDmg * cfg.enemySplashDamageRatio));
    for (const other of [...this.enemies]) {
      if (!other || !other.sprite?.active || other.hp <= 0) continue;
      const ed = Phaser.Math.Distance.Between(bx, by, other.sprite.x, other.sprite.y);
      if (ed <= cfg.blastRadiusPx) {
        other.hp -= splashDmg;
        this.spawnDamageNumber(other.sprite.x, other.sprite.y - 24, splashDmg, false);
        if (other.rank !== 'burrow_nest') {
          const ang = Phaser.Math.Angle.Between(bx, by, other.sprite.x, other.sprite.y);
          this.applyKnockbackSafely(other.sprite, Math.cos(ang) * cfg.enemyKnockbackPx, Math.sin(ang) * cfg.enemyKnockbackPx);
        }
        if (other.hp <= 0) {
          const oi = this.enemies.indexOf(other);
          if (oi !== -1) this.killEnemy(oi);
        }
      }
    }
    // 自爆伤害结算完毕后再通知清场，保证致死自爆优先判定阵亡。
    if (!this.raidEnded) this.catastrophe?.enemyRemoved(enemy.catastropheToken, bx, by);
  }

  private isFactionHostileToPlayer(factionId: EnemyFaction): boolean {
    if (this.crystalLane) return factionId !== this.laneSide;
    return resolveFactionDef(factionId, this.activeFactions).hostileToPlayer;
  }

  private findNearestHostileTarget(
    enemy: EnemyEntity,
    maxRange: number
  ):
    | { kind: 'player'; dist: number }
    | { kind: 'enemy'; target: EnemyEntity; dist: number }
    | null {
    let bestEnemy: EnemyEntity | null = null;
    let bestDist = maxRange;

    for (const other of this.enemies) {
      if (!other || other === enemy || !other.sprite?.active || other.hp <= 0) continue;
      if (other.faction === enemy.faction) continue;
      const d = Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, other.sprite.x, other.sprite.y);
      if (d < bestDist && this.pathfinder.hasLineOfSight(enemy.sprite.x, enemy.sprite.y, other.sprite.x, other.sprite.y)) {
        bestDist = d;
        bestEnemy = other;
      }
    }

    if (this.isFactionHostileToPlayer(enemy.faction)) {
      const pd = Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
      if (pd < bestDist && this.pathfinder.hasLineOfSight(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y)) {
        return { kind: 'player', dist: pd };
      }
    }

    if (bestEnemy) {
      return { kind: 'enemy', target: bestEnemy, dist: bestDist };
    }
    return null;
  }

  private updateFactionDuelAI(
    enemy: EnemyEntity,
    target: EnemyEntity,
    dist: number,
    time: number,
    slowMult: number
  ): void {
    const tx = target.sprite.x;
    const ty = target.sprite.y;
    enemy.sprite.setFlipX(tx < enemy.sprite.x);

    // Red self-destruct bug blows up on enemy faction targets too
    if (enemy.rank === 'burrow_red_bug') {
      if (dist <= BURROW_RED_BUG_CONFIG.warningTriggerRangePx) {
        this.detonateRedBug(enemy);
      } else {
        this.physics.moveTo(enemy.sprite, tx, ty, enemy.chaseSpeed * slowMult);
        if (enemy.sprite.anims.currentAnim?.key !== 'burrow_red_bug_rush') {
          enemy.sprite.play('burrow_red_bug_rush', true);
        }
      }
      return;
    }

    const isMelee =
      enemy.rank === 'militia_pipe' ||
      enemy.rank === 'militia_bat' ||
      enemy.rank === 'dazhuang' ||
      enemy.rank === 'wasteland_hound' ||
      enemy.rank === 'carrion_crawler' ||
      enemy.rank === 'burrow_black_bug';

    if (isMelee) {
      const atkRange = Math.max(46, enemy.attackRangePx);
      if (dist <= atkRange) {
        enemy.sprite.setVelocity(0, 0);
        if (time - enemy.lastShotAt >= Math.max(400, enemy.fireIntervalMs)) {
          enemy.lastShotAt = time;
          this.damageEnemyFromFaction(enemy, target, enemy.damage, 14);
        }
      } else {
        this.physics.moveTo(enemy.sprite, tx, ty, enemy.chaseSpeed * slowMult);
      }
      return;
    }

    // Ranged / Acid / Heavy gunner duel
    const holdRange = Math.min(enemy.attackRangePx * 0.72, 260);
    if (dist > holdRange) {
      this.physics.moveTo(enemy.sprite, tx, ty, enemy.chaseSpeed * slowMult);
    } else {
      enemy.sprite.setVelocity(0, 0);
    }
    if (time - enemy.lastShotAt >= enemy.fireIntervalMs) {
      enemy.lastShotAt = time;
      const angle = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y - 16, tx, ty - 16);
      const mx = enemy.sprite.x + Math.cos(angle) * 20;
      const my = enemy.sprite.y - 16 + Math.sin(angle) * 20;
      this.spawnMuzzleFlash(mx, my, angle);
      this.damageEnemyFromFaction(enemy, target, enemy.damage, 6);
    }
  }

  private damageEnemyFromFaction(
    attacker: EnemyEntity,
    target: EnemyEntity,
    damage: number,
    knockbackPx: number
  ): void {
    if (!target || !target.sprite?.active || target.hp <= 0) return;
    target.hp -= damage;
    this.spawnDamageNumber(target.sprite.x, target.sprite.y - 24, damage, false);
    target.sprite.setTint(0xffffff);
    this.time.delayedCall(60, () => {
      if (target.sprite?.active) target.sprite.clearTint();
    });
    if (target.rank !== 'burrow_nest' && knockbackPx > 0) {
      const ang = Phaser.Math.Angle.Between(attacker.sprite.x, attacker.sprite.y, target.sprite.x, target.sprite.y);
      this.applyKnockbackSafely(target.sprite, Math.cos(ang) * knockbackPx, Math.sin(ang) * knockbackPx);
    }
    if (target.hp <= 0) {
      const oi = this.enemies.indexOf(target);
      if (oi !== -1) this.killEnemy(oi);
    }
  }

  /** 狙击手 AI：超远红线瞄准预警 → 高伤穿甲狙击 → 拉栓冷却，过近缓慢后撤 */
  private updateSniperAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = SNIPER_ENEMY_CONFIG;
    const hasLoS =
      dist <= cfg.aggroRangePx &&
      this.pathfinder.hasLineOfSight(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);

    if (!hasLoS) {
      enemy.aimLine?.clear();
      if (dist <= cfg.aggroRangePx * 1.15) {
        enemy.sniperPhase = 'walk';
        this.moveEnemyToward(enemy, this.playerRig.x, this.playerRig.y, enemy.chaseSpeed * slowMult, time);
        enemy.sprite.play('enemy_sniper_walk', true);
      } else {
        enemy.sprite.setVelocity(0, 0);
        enemy.sprite.play('enemy_sniper_idle', true);
      }
      return;
    }

    enemy.alertUntil = time + 6000;
    enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
    const phase = enemy.sniperPhase ?? 'walk';

    // 太近则先短暂拉距后撤
    if (phase === 'walk' && dist < cfg.preferredMinRangePx) {
      const away = Phaser.Math.Angle.Between(this.playerRig.x, this.playerRig.y, enemy.sprite.x, enemy.sprite.y);
      enemy.sprite.setVelocity(
        Math.cos(away) * enemy.chaseSpeed * 0.8 * slowMult,
        Math.sin(away) * enemy.chaseSpeed * 0.8 * slowMult
      );
      enemy.sprite.play('enemy_sniper_walk', true);
      enemy.aimLine?.clear();
      if (time - enemy.lastShotAt >= enemy.fireIntervalMs) {
        enemy.sniperPhase = 'aim';
        enemy.sniperPhaseUntil = time + cfg.aimWarningMs;
      }
      return;
    }

    if (phase === 'cooldown') {
      enemy.sprite.setVelocity(0, 0);
      enemy.sprite.play('enemy_sniper_idle', true);
      enemy.aimLine?.clear();
      if (!enemy.sniperPhaseUntil || time >= enemy.sniperPhaseUntil) {
        enemy.sniperPhase = 'aim';
        enemy.sniperPhaseUntil = time + cfg.aimWarningMs;
      }
      return;
    }

    if (phase === 'walk') {
      enemy.sniperPhase = 'aim';
      enemy.sniperPhaseUntil = time + cfg.aimWarningMs;
    }

    // 站桩红线瞄准阶段
    enemy.sprite.setVelocity(0, 0);
    enemy.sprite.play('enemy_sniper_idle', true);
    if (!enemy.aimLine || !enemy.aimLine.active) {
      enemy.aimLine = this.add.graphics().setDepth(9150);
    }
    const leftMs = Math.max(0, (enemy.sniperPhaseUntil ?? time) - time);
    const progress = 1 - Math.min(1, leftMs / Math.max(1, cfg.aimWarningMs));
    const facing = enemy.sprite.flipX ? -1 : 1;
    const mx = enemy.sprite.x + facing * 34 * enemy.sprite.scaleX;
    const my = enemy.sprite.y - 42 * enemy.sprite.scaleY;
    enemy.aimLine.clear();
    enemy.aimLine.lineStyle(1 + progress * 1.5, 0xff2b2b, 0.25 + progress * 0.65);
    enemy.aimLine.beginPath();
    enemy.aimLine.moveTo(mx, my);
    enemy.aimLine.lineTo(this.playerRig.x, this.playerRig.y);
    enemy.aimLine.strokePath();

    if (leftMs <= 0) {
      enemy.aimLine.clear();
      enemy.lastShotAt = time;
      enemy.sniperPhase = 'cooldown';
      enemy.sniperPhaseUntil = time + enemy.fireIntervalMs;
      enemy.sprite.play('enemy_sniper_shoot', true);
      const angle = Phaser.Math.Angle.Between(mx, my, this.playerRig.x, this.playerRig.y);
      const spread = Phaser.Math.DegToRad(Phaser.Math.FloatBetween(-cfg.spreadDeg, cfg.spreadDeg));
      this.spawnMuzzleFlash(mx, my, angle);
      this.spawnBullet(
        mx,
        my,
        angle + spread,
        cfg.bulletSpeedPx * (enemy.affixes.includes('E18') ? 1.25 : 1),
        enemy.damage,
        cfg.attackRangePx,
        false,
        enemy.penLevel
      );
      const b = this.enemyBullets.getLast(true) as Bullet | null;
      if (b && b.active) {
        b.enemyArmorWearMult = (enemy.affixes.includes('E7') ? 1.35 : 1) * (enemy.affixes.includes('E19') ? 1.2 : 1);
        b.enemyConcussMs = enemy.affixes.includes('E9') ? 800 : 0;
        b.enemyMarkPlayer = enemy.affixes.includes('E20');
        b.enemyLifestealOwner = enemy.affixes.includes('E22') ? enemy : undefined;
        b.shooterLabel = enemy.baseLabel ?? '狙击手';
      }
      soundEngine.playShot('weapon_sniper');
    }
  }

  /** 盾牌兵 AI：未破盾正面举盾格挡；破盾硬直 1s 后持短刀加速追击 */
  private updateShieldAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = SHIELD_ENEMY_CONFIG;
    if (enemy.shieldStunUntil && time < enemy.shieldStunUntil) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }
    if (enemy.shieldBlockUntil && time < enemy.shieldBlockUntil) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }
    const isSwinging = Boolean(enemy.isAttackingUntil && time < enemy.isAttackingUntil);
    if (isSwinging) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }
    const broken = Boolean(enemy.shieldBroken);
    const idleKey = broken && this.anims.exists('enemy_shield_broken_idle') ? 'enemy_shield_broken_idle' : 'enemy_shield_idle';
    const walkKey = broken && this.anims.exists('enemy_shield_broken_walk') ? 'enemy_shield_broken_walk' : 'enemy_shield_walk';
    const meleeKey = broken && this.anims.exists('enemy_shield_broken_melee') ? 'enemy_shield_broken_melee' : 'enemy_shield_melee';

    const hasLoS =
      dist <= cfg.aggroRangePx &&
      this.pathfinder.hasLineOfSight(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);

    if (dist <= enemy.attackRangePx && hasLoS) {
      enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
      enemy.sprite.setVelocity(0, 0);
      if (time - enemy.lastShotAt >= enemy.fireIntervalMs) {
        enemy.lastShotAt = time;
        enemy.isAttackingUntil = time + 420;
        enemy.sprite.play(meleeKey, true);
        this.time.delayedCall(190, () => {
          if (this.raidEnded || !enemy.sprite.active || enemy.hp <= 0) return;
          if (Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y) <= enemy.attackRangePx + 18) {
            const activeArmor =
              this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                ? this.bodyArmorState
                : this.headArmorState;
            const hit = applyDamageToArmorState(activeArmor, enemy.damage, enemy.penLevel as GearTier, 'enemyToPlayer');
            let shieldHpDmg = hit.healthDamage;
            if (this.hp <= this.maxHp * 0.35 && this.armorAffixAgg.lowHpDmgResist > 0) {
              shieldHpDmg = Math.max(0, Math.round(shieldHpDmg * (1 - this.armorAffixAgg.lowHpDmgResist)));
            }
            if (this.armorAffixAgg.closeDmgResist > 0) {
              shieldHpDmg = Math.max(0, Math.round(shieldHpDmg * (1 - this.armorAffixAgg.closeDmgResist)));
            }
            if (this.time.now < this.emergencyCoatUntil) {
              shieldHpDmg = Math.max(0, Math.round(shieldHpDmg * 0.5));
            }
            if (hit.armorBroken && !this.emergencyCoatUsed && this.armorAffixAgg.emergencyCoatSpeedBonus > 0) {
              this.emergencyCoatUsed = true;
              this.emergencyCoatUntil = this.time.now + 4000;
              eventBus.emit('raid:log', { text: '「应急镀膜」触发！免伤50%并加速 4s', tone: 'info' });
            }
            this.lastPlayerDamagedAt = this.time.now;
            this.hp = Math.max(0, this.hp - shieldHpDmg);
            this.playerRig.flashHit();
            const ang = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
            this.applyKnockbackSafely(this.playerRig, Math.cos(ang) * enemy.knockbackPx, Math.sin(ang) * enemy.knockbackPx);
            soundEngine.playHit(hit.penetrated);
            eventBus.emit('combat:log', {
              side: 'enemy',
              actor: enemy.baseLabel ?? '盾牌兵',
              weapon: '防爆警棍',
              bulletTier: enemy.penLevel,
              target: '玩家',
              penetrated: hit.penetrated,
              armorDamage: hit.armorDamage,
              healthDamage: hit.healthDamage,
            });
            if (this.hp <= 0) this.finishRaid('kia');
          }
        });
      } else {
        enemy.sprite.play(idleKey, true);
      }
      return;
    }

    if (dist <= cfg.aggroRangePx * 1.25 || (enemy.alertUntil && time < enemy.alertUntil)) {
      enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
      this.moveEnemyToward(enemy, this.playerRig.x, this.playerRig.y, enemy.chaseSpeed * slowMult, time);
      enemy.sprite.play(walkKey, true);
    } else {
      enemy.sprite.setVelocity(0, 0);
      enemy.sprite.play(idleKey, true);
    }
  }

  /** BOSS 装甲掠夺者首领 AI：中远二连射 + 近战背刀重劈 + 半血狂暴 */
  private updateRaiderChiefAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = RAIDER_CHIEF_CONFIG;
    if (!enemy.chiefEnraged && enemy.hp <= enemy.maxHp * cfg.enrageHpRatio) {
      enemy.chiefEnraged = true;
      enemy.labelText.setColor('#ff4d4f');
      if (enemy.baseLabel) {
        enemy.baseLabel = `${enemy.baseLabel} [狂暴]`;
        enemy.labelText.setText(enemy.baseLabel);
      }
      this.spawnSpeechBubble(enemy, '你们把老子彻底惹火了！', time);
    }
    const rageMult = enemy.chiefEnraged ? cfg.enrageMult : 1;
    const isActing = Boolean(enemy.isAttackingUntil && time < enemy.isAttackingUntil);
    if (isActing) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }

    const hasLoS =
      dist <= cfg.aggroRangePx &&
      this.pathfinder.hasLineOfSight(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);

    if (!hasLoS) {
      if (dist <= cfg.aggroRangePx * 1.35 || (enemy.alertUntil && time < enemy.alertUntil)) {
        this.moveEnemyToward(enemy, this.playerRig.x, this.playerRig.y, enemy.chaseSpeed * slowMult * rageMult, time);
        enemy.sprite.play('raider_chief_walk', true);
      } else {
        enemy.sprite.setVelocity(0, 0);
        enemy.sprite.play('raider_chief_idle', true);
      }
      return;
    }

    enemy.alertUntil = time + 7000;
    enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);

    // 近战重劈横扫
    if (dist <= cfg.cleaveRangePx) {
      enemy.sprite.setVelocity(0, 0);
      if (time - enemy.lastShotAt >= cfg.cleaveCooldownMs / rageMult) {
        enemy.lastShotAt = time;
        enemy.isAttackingUntil = time + 480;
        enemy.sprite.play('raider_chief_cleave', true);
        this.time.delayedCall(220, () => {
          if (this.raidEnded || !enemy.sprite.active || enemy.hp <= 0) return;
          if (Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y) <= cfg.cleaveRangePx + 24) {
            const activeArmor =
              this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                ? this.bodyArmorState
                : this.headArmorState;
            const hit = applyDamageToArmorState(activeArmor, cfg.cleaveDamage, cfg.cleavePenLevel as GearTier, 'enemyToPlayer');
            let cleaveHpDmg = hit.healthDamage;
            if (this.hp <= this.maxHp * 0.35 && this.armorAffixAgg.lowHpDmgResist > 0) {
              cleaveHpDmg = Math.max(0, Math.round(cleaveHpDmg * (1 - this.armorAffixAgg.lowHpDmgResist)));
            }
            if (this.armorAffixAgg.closeDmgResist > 0) {
              cleaveHpDmg = Math.max(0, Math.round(cleaveHpDmg * (1 - this.armorAffixAgg.closeDmgResist)));
            }
            if (this.time.now < this.emergencyCoatUntil) {
              cleaveHpDmg = Math.max(0, Math.round(cleaveHpDmg * 0.5));
            }
            if (hit.armorBroken && !this.emergencyCoatUsed && this.armorAffixAgg.emergencyCoatSpeedBonus > 0) {
              this.emergencyCoatUsed = true;
              this.emergencyCoatUntil = this.time.now + 4000;
              eventBus.emit('raid:log', { text: '「应急镀膜」触发！免伤50%并加速 4s', tone: 'info' });
            }
            this.lastPlayerDamagedAt = this.time.now;
            this.hp = Math.max(0, this.hp - cleaveHpDmg);
            this.playerBleedUntil = Math.max(this.playerBleedUntil, this.time.now + 2400);
            this.playerRig.flashHit();
            const ang = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
            this.applyKnockbackSafely(this.playerRig, Math.cos(ang) * cfg.cleaveKnockbackPx, Math.sin(ang) * cfg.cleaveKnockbackPx);
            soundEngine.playHit(hit.penetrated);
            eventBus.emit('combat:log', {
              side: 'enemy',
              actor: enemy.baseLabel ?? '装甲掠夺者首领',
              weapon: '掠夺者重刀',
              bulletTier: cfg.cleavePenLevel,
              target: '玩家',
              penetrated: hit.penetrated,
              armorDamage: hit.armorDamage,
              healthDamage: hit.healthDamage,
              tags: ['重劈', '流血'],
            });
            if (this.hp <= 0) this.finishRaid('kia');
          }
        });
      } else {
        enemy.sprite.play('raider_chief_idle', true);
      }
      return;
    }

    // 中远距离慢步逼近 + 二连发重弹
    this.moveEnemyToward(enemy, this.playerRig.x, this.playerRig.y, enemy.chaseSpeed * 0.72 * slowMult * rageMult, time);
    if (time - enemy.lastShotAt >= cfg.shootCooldownMs / rageMult) {
      enemy.lastShotAt = time;
      enemy.isAttackingUntil = time + 460;
      enemy.sprite.setVelocity(0, 0);
      enemy.sprite.play('raider_chief_shoot', true);
      const fireChiefShot = () => {
        if (this.raidEnded || !enemy.sprite.active || enemy.hp <= 0) return;
        const facing = enemy.sprite.flipX ? -1 : 1;
        const mx = enemy.sprite.x + facing * 42 * enemy.sprite.scaleX;
        const my = enemy.sprite.y - 44 * enemy.sprite.scaleY;
        const ang = Phaser.Math.Angle.Between(mx, my, this.playerRig.x, this.playerRig.y);
        const sp = Phaser.Math.DegToRad(Phaser.Math.FloatBetween(-cfg.spreadDeg, cfg.spreadDeg));
        this.spawnMuzzleFlash(mx, my, ang);
        this.spawnBullet(mx, my, ang + sp, cfg.bulletSpeedPx, enemy.damage, cfg.attackRangePx, false, enemy.penLevel);
        const b = this.enemyBullets.getLast(true) as Bullet | null;
        if (b && b.active) {
          b.enemyArmorWearMult = (enemy.affixes.includes('E7') ? 1.35 : 1) * (enemy.affixes.includes('E19') ? 1.2 : 1);
          b.enemyConcussMs = enemy.affixes.includes('E9') ? 800 : 0;
          b.enemyMarkPlayer = enemy.affixes.includes('E20');
          b.enemyLifestealOwner = enemy.affixes.includes('E22') ? enemy : undefined;
          b.shooterLabel = enemy.baseLabel ?? '装甲掠夺者首领';
        }
        soundEngine.playShot('weapon_shotgun');
      };
      this.time.delayedCall(120, fireChiefShot);
      this.time.delayedCall(260, fireChiefShot);
    } else {
      enemy.sprite.play('raider_chief_walk', true);
    }
  }

  private spawnZombieSeverVfx(x: number, y: number, partKey: 'zombie_detached_arm' | 'zombie_detached_leg', flipDir: number): void {
    // 断肢飞溅特效帧
    if (this.anims.exists('zombie_sever_fx') || this.anims.exists('zombie_sever_effect')) {
      const fxKey = this.anims.exists('zombie_sever_effect') ? 'zombie_sever_effect' : 'zombie_sever_fx';
      const fx = this.add.sprite(x, y - 34, fxKey, 0).setDepth(y + 10).setScale(1.1);
      fx.play(fxKey, true);
      fx.once('animationcomplete', () => fx.destroy());
    }
    // 断掉的手臂 / 大腿抛物线飞出并留在地面淡出
    if (this.textures.exists(partKey)) {
      const part = this.add.image(x, y - 30, partKey).setDepth(y + 8).setScale(1.2);
      const landX = x + flipDir * Phaser.Math.Between(36, 72);
      const landY = y + Phaser.Math.Between(-8, 18);
      this.tweens.add({
        targets: part,
        x: landX,
        y: landY - 18,
        angle: flipDir * Phaser.Math.Between(220, 420),
        duration: 240,
        ease: 'Cubic.easeOut',
        onComplete: () => {
          this.tweens.add({
            targets: part,
            y: landY,
            duration: 160,
            ease: 'Bounce.easeOut',
            onComplete: () => {
              part.setDepth(landY - 4);
              this.tweens.add({
                targets: part,
                alpha: 0,
                delay: 4500,
                duration: 1200,
                onComplete: () => part.destroy(),
              });
            },
          });
        },
      });
    }
  }

  private updateZombieAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = ZOMBIE_ENEMY_CONFIG;
    const stage: 0 | 1 | 2 = enemy.zombieStage ?? 0;
    const hpRatio = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 0;

    // 1. 阶段断肢进化判定（完整 → 断臂 → 断腿爬行）
    if (stage === 0 && hpRatio <= cfg.oneArmHpRatio) {
      enemy.zombieStage = 1;
      enemy.zombieTransUntil = time + 420;
      enemy.sprite.setVelocity(0, 0);
      if (this.anims.exists('zombie_one_arm_sever')) {
        enemy.sprite.play('zombie_one_arm_sever', true);
      }
      const dir = this.playerRig.x >= enemy.sprite.x ? -1 : 1;
      this.spawnZombieSeverVfx(enemy.sprite.x, enemy.sprite.y, 'zombie_detached_arm', dir);
      enemy.labelText.setText(enemy.labelText.text.replace('丧尸', '断臂丧尸'));
      return;
    }
    if (stage === 1 && hpRatio <= cfg.crawlerHpRatio) {
      enemy.zombieStage = 2;
      enemy.zombieTransUntil = time + 520;
      enemy.chaseSpeed = cfg.crawlerSpeed;
      enemy.damage = cfg.crawlerDamage;
      enemy.sprite.setVelocity(0, 0);
      if (this.anims.exists('zombie_crawler_collapse')) {
        enemy.sprite.play('zombie_crawler_collapse', true);
      }
      const dir = this.playerRig.x >= enemy.sprite.x ? -1 : 1;
      this.spawnZombieSeverVfx(enemy.sprite.x, enemy.sprite.y, 'zombie_detached_leg', dir);
      enemy.labelText.setText(enemy.labelText.text.replace('断臂丧尸', '爬行丧尸').replace('丧尸', '爬行丧尸'));
      return;
    }

    // 断肢硬直动画播放期间暂不移动
    if (enemy.zombieTransUntil && time < enemy.zombieTransUntil) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }

    const curStage: 0 | 1 | 2 = enemy.zombieStage ?? 0;
    const walkAnim =
      curStage === 2 ? 'zombie_crawler_crawl' : curStage === 1 ? 'zombie_one_arm_walk' : 'zombie_normal_walk';
    const atkAnim =
      curStage === 2 ? 'zombie_crawler_bite' : curStage === 1 ? 'zombie_one_arm_attack' : 'zombie_normal_attack';
    const idleAnim =
      curStage === 2 ? 'zombie_crawler_crawl' : curStage === 1 ? 'zombie_one_arm_walk' : 'zombie_normal_idle';

    // 攻击动画硬直中
    if (enemy.isAttackingUntil && time < enemy.isAttackingUntil) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }

    const inAggro = dist <= cfg.aggroRangePx || (enemy.alertUntil && time < enemy.alertUntil);
    if (!inAggro) {
      enemy.sprite.setVelocity(0, 0);
      if (this.anims.exists(idleAnim) && enemy.sprite.anims.currentAnim?.key !== idleAnim) {
        enemy.sprite.play(idleAnim, true);
      }
      return;
    }

    enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
    if (dist <= enemy.attackRangePx) {
      enemy.sprite.setVelocity(0, 0);
      if (time - enemy.lastShotAt >= enemy.fireIntervalMs) {
        enemy.lastShotAt = time;
        enemy.isAttackingUntil = time + 380;
        if (this.anims.exists(atkAnim)) {
          enemy.sprite.play(atkAnim, true);
        }
        this.time.delayedCall(180, () => {
          if (this.raidEnded || !enemy.sprite?.active || enemy.hp <= 0) return;
          const d = Phaser.Math.Distance.Between(
            enemy.sprite.x,
            enemy.sprite.y,
            this.playerRig.x,
            this.playerRig.y
          );
          if (d <= enemy.attackRangePx + 24) {
            const activeArmor =
              this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                ? this.bodyArmorState
                : this.headArmorState;
            const hit = applyDamageToArmorState(activeArmor, enemy.damage, enemy.penLevel as GearTier, 'enemyToPlayer');
            let hpDmg = hit.healthDamage;
            if (this.time.now < this.emergencyCoatUntil) {
              hpDmg = Math.max(0, Math.round(hpDmg * 0.5));
            }
            if (hit.armorBroken && !this.emergencyCoatUsed && this.armorAffixAgg.emergencyCoatSpeedBonus > 0) {
              this.emergencyCoatUsed = true;
              this.emergencyCoatUntil = this.time.now + 4000;
              eventBus.emit('raid:log', { text: '「应急镀膜」触发！免伤50%并加速 4s', tone: 'info' });
            }
            this.lastPlayerDamagedAt = this.time.now;
            this.hp = Math.max(0, this.hp - hpDmg);
            this.playerRig.flashHit();
            const ang = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
            this.applyKnockbackSafely(this.playerRig, Math.cos(ang) * enemy.knockbackPx, Math.sin(ang) * enemy.knockbackPx);
            soundEngine.playHit(hit.penetrated);
            eventBus.emit('combat:log', {
              side: 'enemy',
              actor: enemy.baseLabel ?? (curStage === 2 ? '爬行丧尸' : curStage === 1 ? '断臂丧尸' : '丧尸'),
              weapon: curStage === 2 ? '撕咬' : '利爪扑击',
              bulletTier: enemy.penLevel,
              target: '玩家',
              penetrated: hit.penetrated,
              armorDamage: hit.armorDamage,
              healthDamage: hit.healthDamage,
              tags: curStage === 2 ? ['爬行撕咬'] : ['近战'],
            });
            if (this.hp <= 0) this.finishRaid('kia');
          }
        });
      }
    } else {
      const spd = (curStage === 2 ? cfg.crawlerSpeed : enemy.chaseSpeed) * slowMult;
      this.physics.moveTo(enemy.sprite, this.playerRig.x, this.playerRig.y, spd);
      if (this.anims.exists(walkAnim) && enemy.sprite.anims.currentAnim?.key !== walkAnim) {
        enemy.sprite.play(walkAnim, true);
      }
    }
  }

  private addLpcZombieLayer(enemy: EnemyEntity, layer: 'eye' | 'arm' | 'mouth' | 'brain' | 'ribs', animSuffix: string): void {
    if (!enemy.lpcActiveLayers) enemy.lpcActiveLayers = [];
    if (!enemy.lpcOverlays) enemy.lpcOverlays = [];
    if (enemy.lpcActiveLayers.includes(layer)) return;
    enemy.lpcActiveLayers.push(layer);
    const idx = enemy.lpcOverlays.length;
    const os = this.add
      .sprite(enemy.sprite.x, enemy.sprite.y, `lpc_zombie_${layer}`, 130)
      .setOrigin(enemy.sprite.originX, enemy.sprite.originY)
      .setScale(enemy.sprite.scaleX, enemy.sprite.scaleY)
      .setDepth(enemy.sprite.depth + 0.01 * (idx + 1));
    const animKey = `lpc_zombie_${layer}_${animSuffix}`;
    if (this.anims.exists(animKey)) {
      os.play(animKey, true);
      const curIdx = enemy.sprite.anims.currentFrame?.index;
      if (typeof curIdx === 'number' && curIdx > 1 && os.anims.currentAnim) {
        const frameObj = os.anims.currentAnim.frames[curIdx - 1];
        if (frameObj) os.anims.setCurrentFrame(frameObj);
      }
    }
    enemy.lpcOverlays.push({ layer, sprite: os });
  }

  private syncLpcZombieOverlays(enemy: EnemyEntity, animSuffix: string): void {
    if (!enemy.lpcOverlays) return;
    for (let i = 0; i < enemy.lpcOverlays.length; i++) {
      const ov = enemy.lpcOverlays[i];
      const os = ov.sprite;
      os.setPosition(enemy.sprite.x, enemy.sprite.y);
      os.setScale(enemy.sprite.scaleX, enemy.sprite.scaleY);
      os.setDepth(enemy.sprite.depth + 0.01 * (i + 1));
      os.setAlpha(enemy.sprite.alpha);
      if (enemy.sprite.isTinted) {
        os.setTint(enemy.sprite.tintTopLeft);
      } else {
        os.clearTint();
      }
      const key = `lpc_zombie_${ov.layer}_${animSuffix}`;
      if (this.anims.exists(key) && os.anims.currentAnim?.key !== key) {
        os.play(key, true);
      }
    }
  }

  private updateLpcZombieAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = LPC_ZOMBIE_CONFIG;
    const dx = this.playerRig.x - enemy.sprite.x;
    const dy = this.playerRig.y - enemy.sprite.y;
    const dir: 'up' | 'left' | 'down' | 'right' =
      Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'down' : 'up';
    enemy.lpcDir = dir;

    const hpRatio = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 0;
    const stage = enemy.lpcGoreStage ?? 0;

    let animSuffix = `idle_${dir}`;
    if (enemy.isAttackingUntil && time < enemy.isAttackingUntil) {
      enemy.sprite.setVelocity(0, 0);
      animSuffix = `attack_${dir}`;
    } else {
      const inAggro = dist <= cfg.aggroRangePx || (enemy.alertUntil && time < enemy.alertUntil);
      if (!inAggro) {
        enemy.sprite.setVelocity(0, 0);
        animSuffix = `idle_${dir}`;
      } else if (dist <= enemy.attackRangePx) {
        enemy.sprite.setVelocity(0, 0);
        if (time - enemy.lastShotAt >= enemy.fireIntervalMs) {
          enemy.lastShotAt = time;
          enemy.isAttackingUntil = time + 460;
          animSuffix = `attack_${dir}`;
          const bodyAtk = `lpc_zombie_body_${animSuffix}`;
          if (this.anims.exists(bodyAtk)) {
            enemy.sprite.play(bodyAtk, true);
          }
          this.time.delayedCall(220, () => {
            if (this.raidEnded || !enemy.sprite?.active || enemy.hp <= 0) return;
            const d = Phaser.Math.Distance.Between(
              enemy.sprite.x,
              enemy.sprite.y,
              this.playerRig.x,
              this.playerRig.y
            );
            if (d <= enemy.attackRangePx + 22) {
              const activeArmor =
                this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                  ? this.bodyArmorState
                  : this.headArmorState;
              const hit = applyDamageToArmorState(activeArmor, enemy.damage, enemy.penLevel as GearTier, 'enemyToPlayer');
              let hpDmg = hit.healthDamage;
              if (this.time.now < this.emergencyCoatUntil) {
                hpDmg = Math.max(0, Math.round(hpDmg * 0.5));
              }
              if (hit.armorBroken && !this.emergencyCoatUsed && this.armorAffixAgg.emergencyCoatSpeedBonus > 0) {
                this.emergencyCoatUsed = true;
                this.emergencyCoatUntil = this.time.now + 4000;
                eventBus.emit('raid:log', { text: '「应急镀膜」触发！免伤50%并加速 4s', tone: 'info' });
              }
              this.lastPlayerDamagedAt = this.time.now;
              this.hp = Math.max(0, this.hp - hpDmg);
              this.playerRig.flashHit();
              const ang = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
              this.applyKnockbackSafely(this.playerRig, Math.cos(ang) * enemy.knockbackPx, Math.sin(ang) * enemy.knockbackPx);
              soundEngine.playHit(hit.penetrated);
              eventBus.emit('combat:log', {
                side: 'enemy',
                actor: enemy.baseLabel ?? '腐尸行者',
                weapon: '腐爪挥击',
                bulletTier: enemy.penLevel,
                target: '玩家',
                penetrated: hit.penetrated,
                armorDamage: hit.armorDamage,
                healthDamage: hit.healthDamage,
                tags: ['近战'],
              });
              if (this.hp <= 0) this.finishRaid('kia');
            }
          });
        } else {
          animSuffix = `idle_${dir}`;
        }
      } else {
        const spd = enemy.chaseSpeed * slowMult;
        this.physics.moveTo(enemy.sprite, this.playerRig.x, this.playerRig.y, spd);
        animSuffix = `walk_${dir}`;
      }
    }

    const bodyKey = `lpc_zombie_body_${animSuffix}`;
    if (this.anims.exists(bodyKey) && enemy.sprite.anims.currentAnim?.key !== bodyKey) {
      enemy.sprite.play(bodyKey, true);
    }

    // 做法 3：随血量动态叠加战损层（与初始随机特征互补）
    if (stage < 1 && hpRatio <= cfg.stage1HpRatio) {
      enemy.lpcGoreStage = 1;
      this.addLpcZombieLayer(enemy, 'arm', animSuffix);
      this.addLpcZombieLayer(enemy, 'mouth', animSuffix);
    }
    if ((enemy.lpcGoreStage ?? 0) < 2 && hpRatio <= cfg.stage2HpRatio) {
      enemy.lpcGoreStage = 2;
      this.addLpcZombieLayer(enemy, 'ribs', animSuffix);
      this.addLpcZombieLayer(enemy, 'brain', animSuffix);
      this.addLpcZombieLayer(enemy, 'eye', animSuffix);
    }

    this.syncLpcZombieOverlays(enemy, animSuffix);
  }

  private launchMolotov(enemy: EnemyEntity, tx: number, ty: number): void {
    const cfg = PYRO_ENEMY_CONFIG;
    const facing = tx >= enemy.sprite.x ? 1 : -1;
    const sx = enemy.sprite.x + facing * 18;
    const sy = enemy.sprite.y - 52 * enemy.sprite.scaleY;

    // 落点警示圈
    const warn = this.add.circle(tx, ty, cfg.fireRadiusPx, 0xf97316, 0.14).setDepth(-4);
    warn.setStrokeStyle(2, 0xfb923c, 0.72);
    this.tweens.add({
      targets: warn,
      alpha: 0.45,
      scaleX: 1.04,
      scaleY: 1.04,
      yoyo: true,
      repeat: -1,
      duration: 180,
    });

    // 抛物线飞行的燃烧瓶
    const bottle = this.add.circle(sx, sy, 6, 0xf97316, 1).setDepth(Math.max(sy, ty) + 20);
    bottle.setStrokeStyle(2, 0xfef08a, 0.95);
    const arcHeight = Math.min(130, Math.max(55, Phaser.Math.Distance.Between(sx, sy, tx, ty) * 0.34));
    const state = { t: 0 };

    this.tweens.add({
      targets: state,
      t: 1,
      duration: cfg.flightMs,
      ease: 'Linear',
      onUpdate: () => {
        const u = state.t;
        const bx = Phaser.Math.Linear(sx, tx, u);
        const by = Phaser.Math.Linear(sy, ty, u) - 4 * arcHeight * u * (1 - u);
        bottle.setPosition(bx, by);
      },
      onComplete: () => {
        bottle.destroy();
        warn.destroy();
        if (this.raidEnded) return;
        this.spawnMolotovFireZone(tx, ty, enemy);
      },
    });
  }

  private spawnMolotovFireZone(tx: number, ty: number, owner: EnemyEntity): void {
    const cfg = PYRO_ENEMY_CONFIG;
    soundEngine.playHit(true);

    // 落地瞬爆闪光
    const flash = this.add.circle(tx, ty, cfg.fireRadiusPx * 0.4, 0xfef08a, 0.85).setDepth(ty + 10);
    this.tweens.add({
      targets: flash,
      scaleX: 2.6,
      scaleY: 2.6,
      alpha: 0,
      duration: 280,
      onComplete: () => flash.destroy(),
    });

    // 直击爆炸判定
    const impactDist = Phaser.Math.Distance.Between(tx, ty, this.playerRig.x, this.playerRig.y);
    if (impactDist <= cfg.fireRadiusPx) {
      const activeArmor =
        this.bodyArmorState && this.bodyArmorState.currentDurability > 0
          ? this.bodyArmorState
          : this.headArmorState;
      const hit = applyDamageToArmorState(activeArmor, owner.damage, owner.penLevel as GearTier, 'enemyToPlayer');
      let hpDmg = hit.healthDamage;
      if (this.time.now < this.emergencyCoatUntil) hpDmg = Math.max(0, Math.round(hpDmg * 0.5));
      this.lastPlayerDamagedAt = this.time.now;
      this.hp = Math.max(0, this.hp - hpDmg);
      this.playerRig.flashHit();
      eventBus.emit('combat:log', {
        side: 'enemy',
        actor: owner.baseLabel ?? '纵火狂',
        weapon: '燃烧瓶',
        bulletTier: owner.penLevel,
        target: '玩家',
        penetrated: hit.penetrated,
        armorDamage: hit.armorDamage,
        healthDamage: hit.healthDamage,
        tags: ['燃烧爆炸'],
      });
      if (this.hp <= 0) this.finishRaid('kia');
    }

    // 持续燃烧火焰区域
    const poolOuter = this.add.circle(tx, ty, cfg.fireRadiusPx, 0xea580c, 0.28).setDepth(-8);
    poolOuter.setStrokeStyle(2, 0xfbbf24, 0.58);
    const poolInner = this.add.circle(tx, ty, cfg.fireRadiusPx * 0.62, 0xf97316, 0.36).setDepth(-7);
    const flicker = this.tweens.add({
      targets: [poolOuter, poolInner],
      alpha: 0.52,
      scaleX: 1.05,
      scaleY: 1.05,
      yoyo: true,
      repeat: -1,
      duration: 220,
    });

    const startedAt = this.time.now;
    const burnEvent = this.time.addEvent({
      delay: cfg.burnTickMs,
      loop: true,
      callback: () => {
        if (this.raidEnded || !poolOuter.active) {
          burnEvent.remove();
          return;
        }
        if (this.time.now - startedAt >= cfg.fireDurationMs) {
          burnEvent.remove();
          flicker.stop();
          this.tweens.add({
            targets: [poolOuter, poolInner],
            alpha: 0,
            duration: 360,
            onComplete: () => {
              poolOuter.destroy();
              poolInner.destroy();
            },
          });
          return;
        }
        const d = Phaser.Math.Distance.Between(tx, ty, this.playerRig.x, this.playerRig.y);
        if (d <= cfg.fireRadiusPx) {
          const reduced = Math.max(
            1,
            Math.round(cfg.burnDamagePerTick * (1 - (this.armorAffixAgg.dotResist ?? 0)))
          );
          this.lastPlayerDamagedAt = this.time.now;
          this.hp = Math.max(0, this.hp - reduced);
          this.playerRig.flashHit();
          this.spawnDamageNumber(this.playerRig.x, this.playerRig.y - 34, reduced, false);
          if (this.hp <= 0) this.finishRaid('kia');
        }
      },
    });
  }

  private triggerPyroPanic(enemy: EnemyEntity, time: number): void {
    const cfg = PYRO_ENEMY_CONFIG;
    if (enemy.pyroPanic) return;
    enemy.pyroPanic = true;
    enemy.pyroIgniteUntil = time + 500;
    enemy.pyroExplodeAt = time + cfg.panicDurationMs;
    enemy.pyroNextTrailAt = time + 400;
    enemy.pyroPanicDir = Math.random() * Math.PI * 2;
    enemy.pyroPanicTurnAt = time + 420;
    enemy.sprite.setVelocity(0, 0);
    if (this.anims.exists('enemy_pyro_ignite')) {
      enemy.sprite.play('enemy_pyro_ignite', true);
    }
    this.spawnSpeechBubble(enemy, '背罐漏油了！着火啦！', time);
    enemy.labelText.setColor('#ff4d4f');
    if (enemy.baseLabel) {
      enemy.labelText.setText(`${enemy.baseLabel} [着火乱窜]`);
    }
  }

  private detonatePyroFuelTank(enemy: EnemyEntity): void {
    const cfg = PYRO_ENEMY_CONFIG;
    const bx = enemy.sprite.x;
    const by = enemy.sprite.y;
    soundEngine.playHit(true);

    if (this.anims.exists('pyro_fuel_explosion_blast')) {
      const blast = this.add.sprite(bx, by - 16, 'pyro_fuel_explosion_blast', 0).setDepth(by + 18).setScale(1.65);
      blast.play('pyro_fuel_explosion_blast', true);
      blast.once('animationcomplete', () => blast.destroy());
    }
    if (this.anims.exists('pyro_fuel_explosion_smoke')) {
      const smoke = this.add.sprite(bx, by - 22, 'pyro_fuel_explosion_smoke', 0).setDepth(by + 16).setScale(1.55);
      smoke.play('pyro_fuel_explosion_smoke', true);
      smoke.once('animationcomplete', () => smoke.destroy());
    }
    this.cameras.main.shake(200, 0.01);

    // 伤及玩家
    const pd = Phaser.Math.Distance.Between(bx, by, this.playerRig.x, this.playerRig.y);
    if (pd <= cfg.fuelExplosionRadiusPx) {
      const activeArmor =
        this.bodyArmorState && this.bodyArmorState.currentDurability > 0
          ? this.bodyArmorState
          : this.headArmorState;
      const hit = applyDamageToArmorState(activeArmor, cfg.fuelExplosionDamage, 3 as GearTier, 'enemyToPlayer');
      let hpDmg = hit.healthDamage;
      if (this.time.now < this.emergencyCoatUntil) hpDmg = Math.max(0, Math.round(hpDmg * 0.5));
      this.lastPlayerDamagedAt = this.time.now;
      this.hp = Math.max(0, this.hp - hpDmg);
      this.playerRig.flashHit();
      const ang = Phaser.Math.Angle.Between(bx, by, this.playerRig.x, this.playerRig.y);
      this.applyKnockbackSafely(this.playerRig, Math.cos(ang) * 44, Math.sin(ang) * 44);
      if (this.hp <= 0) this.finishRaid('kia');
    }

    // 波及周围其他敌人 / 民兵
    for (const other of [...this.enemies]) {
      if (other === enemy || !other?.sprite?.active || other.hp <= 0) continue;
      const d = Phaser.Math.Distance.Between(bx, by, other.sprite.x, other.sprite.y);
      if (d <= cfg.fuelExplosionRadiusPx) {
        const splash = Math.max(10, Math.round(cfg.fuelExplosionDamage * 0.85));
        other.hp -= splash;
        this.spawnDamageNumber(other.sprite.x, other.sprite.y - 32, splash, true);
        if (other.hp <= 0) {
          const oi = this.enemies.indexOf(other);
          if (oi !== -1) this.killEnemy(oi);
        }
      }
    }

    // 原地留下一团燃烧区
    this.spawnMolotovFireZone(bx, by, enemy);

    const selfIdx = this.enemies.indexOf(enemy);
    if (selfIdx !== -1) {
      this.killEnemy(selfIdx);
    }
  }

  private updatePyroAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = PYRO_ENEMY_CONFIG;

    // 燃料罐起火乱窜 → 延迟殉爆
    if (enemy.pyroPanic) {
      if (enemy.pyroExplodeAt && time >= enemy.pyroExplodeAt) {
        this.detonatePyroFuelTank(enemy);
        return;
      }
      if (enemy.pyroIgniteUntil && time < enemy.pyroIgniteUntil) {
        enemy.sprite.setVelocity(0, 0);
        return;
      }
      if (!enemy.pyroPanicTurnAt || time >= enemy.pyroPanicTurnAt) {
        enemy.pyroPanicDir = Math.random() * Math.PI * 2;
        enemy.pyroPanicTurnAt = time + Phaser.Math.Between(360, 560);
      }
      const dir = enemy.pyroPanicDir ?? 0;
      const spd = enemy.chaseSpeed * cfg.panicSpeedMult * slowMult;
      enemy.sprite.setVelocity(Math.cos(dir) * spd, Math.sin(dir) * spd);
      enemy.sprite.setFlipX(Math.cos(dir) < 0);
      if (this.anims.exists('enemy_pyro_panic') && enemy.sprite.anims.currentAnim?.key !== 'enemy_pyro_panic') {
        enemy.sprite.play('enemy_pyro_panic', true);
      }
      // 经过地面留下小火焰灼烧（烧玩家也烧周围敌人）
      if (!enemy.pyroNextTrailAt || time >= enemy.pyroNextTrailAt) {
        enemy.pyroNextTrailAt = time + cfg.trailFireIntervalMs;
        const tx = enemy.sprite.x;
        const ty = enemy.sprite.y;
        const pool = this.add.circle(tx, ty, 34, 0xf97316, 0.34).setDepth(-7);
        pool.setStrokeStyle(1.5, 0xfef08a, 0.55);
        const startT = time;
        const trailEv = this.time.addEvent({
          delay: 450,
          loop: true,
          callback: () => {
            if (this.raidEnded || !pool.active) {
              trailEv.remove();
              return;
            }
            if (this.time.now - startT >= 2200) {
              trailEv.remove();
              this.tweens.add({ targets: pool, alpha: 0, duration: 240, onComplete: () => pool.destroy() });
              return;
            }
            if (Phaser.Math.Distance.Between(tx, ty, this.playerRig.x, this.playerRig.y) <= 36) {
              const dmg = Math.max(1, Math.round(cfg.burnDamagePerTick * (1 - (this.armorAffixAgg.dotResist ?? 0))));
              this.hp = Math.max(0, this.hp - dmg);
              this.playerRig.flashHit();
              if (this.hp <= 0) this.finishRaid('kia');
            }
            for (const other of [...this.enemies]) {
              if (other === enemy || !other?.sprite?.active || other.hp <= 0) continue;
              if (Phaser.Math.Distance.Between(tx, ty, other.sprite.x, other.sprite.y) <= 36) {
                other.hp -= 5;
                if (other.hp <= 0) {
                  const oi = this.enemies.indexOf(other);
                  if (oi !== -1) this.killEnemy(oi);
                }
              }
            }
          },
        });
      }
      return;
    }

    if (enemy.isAttackingUntil && time < enemy.isAttackingUntil) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }

    const inAggro = dist <= cfg.aggroRangePx || (enemy.alertUntil && time < enemy.alertUntil);
    if (!inAggro) {
      enemy.sprite.setVelocity(0, 0);
      if (this.anims.exists('enemy_pyro_idle') && enemy.sprite.anims.currentAnim?.key !== 'enemy_pyro_idle') {
        enemy.sprite.play('enemy_pyro_idle', true);
      }
      return;
    }

    const tx = this.playerRig.x;
    const ty = this.playerRig.y;
    enemy.sprite.setFlipX(tx < enemy.sprite.x);

    // 距离过近略微后撤
    if (dist < cfg.preferredMinRangePx) {
      const ang = Phaser.Math.Angle.Between(tx, ty, enemy.sprite.x, enemy.sprite.y);
      enemy.sprite.setVelocity(Math.cos(ang) * enemy.chaseSpeed * 0.85 * slowMult, Math.sin(ang) * enemy.chaseSpeed * 0.85 * slowMult);
      if (enemy.sprite.anims.currentAnim?.key !== 'enemy_pyro_walk') {
        enemy.sprite.play('enemy_pyro_walk', true);
      }
      return;
    }

    // 超出最大射程则拉近
    if (dist > cfg.attackRangePx) {
      this.physics.moveTo(enemy.sprite, tx, ty, enemy.chaseSpeed * slowMult);
      if (enemy.sprite.anims.currentAnim?.key !== 'enemy_pyro_walk') {
        enemy.sprite.play('enemy_pyro_walk', true);
      }
      return;
    }

    // 处于最佳投掷区间
    enemy.sprite.setVelocity(0, 0);
    if (time - enemy.lastShotAt >= enemy.fireIntervalMs) {
      enemy.lastShotAt = time;
      enemy.isAttackingUntil = time + 520;
      enemy.sprite.play('enemy_pyro_throw', true);
      // throwFrame = 1 @ 8fps ≈ 125ms 脱手抛投
      const lockX = tx;
      const lockY = ty;
      this.time.delayedCall(125, () => {
        if (this.raidEnded || !enemy.sprite?.active || enemy.hp <= 0) return;
        this.launchMolotov(enemy, lockX, lockY);
      });
    } else if (enemy.sprite.anims.currentAnim?.key !== 'enemy_pyro_idle') {
      enemy.sprite.play('enemy_pyro_idle', true);
    }
  }

  private launchWebGlob(enemy: EnemyEntity, tx: number, ty: number): void {
    const cfg = WEB_SPIDER_CONFIG;
    const facing = tx >= enemy.sprite.x ? 1 : -1;
    const sx = enemy.sprite.x + facing * 18;
    const sy = enemy.sprite.y - 26 * enemy.sprite.scaleY;

    const warn = this.add.circle(tx, ty, cfg.webRadiusPx, 0xe2e8f0, 0.1).setDepth(-4);
    warn.setStrokeStyle(1.5, 0xf8fafc, 0.5);

    const glob = this.add.circle(sx, sy, 6, 0xf1f5f9, 0.95).setDepth(Math.max(sy, ty) + 20);
    glob.setStrokeStyle(2, 0x94a3b8, 0.9);
    const arcH = Math.min(90, Math.max(40, Phaser.Math.Distance.Between(sx, sy, tx, ty) * 0.25));
    const state = { t: 0 };

    this.tweens.add({
      targets: state,
      t: 1,
      duration: cfg.flightMs,
      ease: 'Linear',
      onUpdate: () => {
        const u = state.t;
        glob.setPosition(
          Phaser.Math.Linear(sx, tx, u),
          Phaser.Math.Linear(sy, ty, u) - 4 * arcH * u * (1 - u)
        );
      },
      onComplete: () => {
        glob.destroy();
        warn.destroy();
        if (this.raidEnded) return;

        // 直击伤害
        if (Phaser.Math.Distance.Between(tx, ty, this.playerRig.x, this.playerRig.y) <= cfg.webRadiusPx) {
          const activeArmor =
            this.bodyArmorState && this.bodyArmorState.currentDurability > 0
              ? this.bodyArmorState
              : this.headArmorState;
          const hit = applyDamageToArmorState(activeArmor, enemy.damage, enemy.penLevel as GearTier, 'enemyToPlayer');
          this.lastPlayerDamagedAt = this.time.now;
          this.hp = Math.max(0, this.hp - hit.healthDamage);
          this.playerSlowUntil = Math.max(this.playerSlowUntil, this.time.now + 1800);
          this.playerRig.flashHit();
          if (this.hp <= 0) this.finishRaid('kia');
        }

        // 地面减速蛛网区域
        const webGfx = this.add.graphics().setDepth(-6);
        webGfx.fillStyle(0xe2e8f0, 0.22);
        webGfx.fillCircle(tx, ty, cfg.webRadiusPx);
        webGfx.lineStyle(1.5, 0xf8fafc, 0.45);
        webGfx.strokeCircle(tx, ty, cfg.webRadiusPx * 0.92);
        webGfx.strokeCircle(tx, ty, cfg.webRadiusPx * 0.56);
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI) / 3;
          webGfx.beginPath();
          webGfx.moveTo(tx, ty);
          webGfx.lineTo(tx + Math.cos(ang) * cfg.webRadiusPx, ty + Math.sin(ang) * cfg.webRadiusPx);
          webGfx.strokePath();
        }
        const startedAt = this.time.now;
        const slowTick = this.time.addEvent({
          delay: 180,
          loop: true,
          callback: () => {
            if (this.raidEnded || !webGfx.active) {
              slowTick.remove();
              return;
            }
            if (this.time.now - startedAt >= cfg.webDurationMs) {
              slowTick.remove();
              this.tweens.add({
                targets: webGfx,
                alpha: 0,
                duration: 300,
                onComplete: () => webGfx.destroy(),
              });
              return;
            }
            if (Phaser.Math.Distance.Between(tx, ty, this.playerRig.x, this.playerRig.y) <= cfg.webRadiusPx) {
              this.playerSlowUntil = Math.max(this.playerSlowUntil, this.time.now + 450);
            }
          },
        });
      },
    });
  }

  private updateWebSpiderAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = WEB_SPIDER_CONFIG;
    if (enemy.isAttackingUntil && time < enemy.isAttackingUntil) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }
    const inAggro = dist <= cfg.aggroRangePx || (enemy.alertUntil && time < enemy.alertUntil);
    if (!inAggro) {
      enemy.sprite.setVelocity(0, 0);
      if (enemy.sprite.anims.currentAnim?.key !== 'web_spider_idle') enemy.sprite.play('web_spider_idle', true);
      return;
    }
    const tx = this.playerRig.x;
    const ty = this.playerRig.y;
    enemy.sprite.setFlipX(tx < enemy.sprite.x);

    if (dist < cfg.preferredMinRangePx) {
      const ang = Phaser.Math.Angle.Between(tx, ty, enemy.sprite.x, enemy.sprite.y);
      enemy.sprite.setVelocity(Math.cos(ang) * enemy.chaseSpeed * slowMult, Math.sin(ang) * enemy.chaseSpeed * slowMult);
      if (enemy.sprite.anims.currentAnim?.key !== 'web_spider_walk') enemy.sprite.play('web_spider_walk', true);
      return;
    }
    if (dist > cfg.attackRangePx) {
      this.physics.moveTo(enemy.sprite, tx, ty, enemy.chaseSpeed * slowMult);
      if (enemy.sprite.anims.currentAnim?.key !== 'web_spider_walk') enemy.sprite.play('web_spider_walk', true);
      return;
    }

    enemy.sprite.setVelocity(0, 0);
    if (time - enemy.lastShotAt >= enemy.fireIntervalMs) {
      enemy.lastShotAt = time;
      enemy.isAttackingUntil = time + 500;
      enemy.sprite.play('web_spider_spit', true);
      const lx = tx;
      const ly = ty;
      this.time.delayedCall(125, () => {
        if (this.raidEnded || !enemy.sprite?.active || enemy.hp <= 0) return;
        this.launchWebGlob(enemy, lx, ly);
      });
    } else if (enemy.sprite.anims.currentAnim?.key !== 'web_spider_idle') {
      enemy.sprite.play('web_spider_idle', true);
    }
  }

  private updateJumpSpiderAI(enemy: EnemyEntity, time: number, dist: number, slowMult: number): void {
    const cfg = JUMP_SPIDER_CONFIG;
    if (enemy.isAttackingUntil && time < enemy.isAttackingUntil) {
      return;
    }
    const inAggro = dist <= cfg.aggroRangePx || (enemy.alertUntil && time < enemy.alertUntil);
    if (!inAggro) {
      enemy.sprite.setVelocity(0, 0);
      if (enemy.sprite.anims.currentAnim?.key !== 'jump_spider_idle') enemy.sprite.play('jump_spider_idle', true);
      return;
    }
    const tx = this.playerRig.x;
    const ty = this.playerRig.y;
    enemy.sprite.setFlipX(tx < enemy.sprite.x);

    // 弹射飞扑
    if (dist >= cfg.leapMinRangePx && dist <= cfg.leapMaxRangePx && time - enemy.lastShotAt >= enemy.fireIntervalMs) {
      enemy.lastShotAt = time;
      enemy.isAttackingUntil = time + cfg.leapFlightMs + 220;
      enemy.sprite.setVelocity(0, 0);
      enemy.sprite.play('jump_spider_leap', true);
      const sx = enemy.sprite.x;
      const sy = enemy.sprite.y;
      const lx = tx;
      const ly = ty;
      this.time.delayedCall(100, () => {
        if (this.raidEnded || !enemy.sprite?.active || enemy.hp <= 0) return;
        const arcH = 56;
        const state = { t: 0 };
        this.tweens.add({
          targets: state,
          t: 1,
          duration: cfg.leapFlightMs,
          ease: 'Sine.easeInOut',
          onUpdate: () => {
            if (!enemy.sprite?.active || enemy.hp <= 0) return;
            const u = state.t;
            enemy.sprite.setPosition(
              Phaser.Math.Linear(sx, lx, u),
              Phaser.Math.Linear(sy, ly, u) - 4 * arcH * u * (1 - u)
            );
          },
          onComplete: () => {
            if (this.raidEnded || !enemy.sprite?.active || enemy.hp <= 0) return;
            if (Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y) <= 68) {
              const activeArmor =
                this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                  ? this.bodyArmorState
                  : this.headArmorState;
              const hit = applyDamageToArmorState(activeArmor, cfg.leapDamage, enemy.penLevel as GearTier, 'enemyToPlayer');
              this.lastPlayerDamagedAt = this.time.now;
              this.hp = Math.max(0, this.hp - hit.healthDamage);
              this.playerRig.flashHit();
              const ang = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
              this.applyKnockbackSafely(this.playerRig, Math.cos(ang) * enemy.knockbackPx, Math.sin(ang) * enemy.knockbackPx);
              soundEngine.playHit(hit.penetrated);
              if (this.hp <= 0) this.finishRaid('kia');
            }
          },
        });
      });
      return;
    }

    if (dist <= cfg.attackRangePx && time - enemy.lastShotAt >= 900) {
      enemy.lastShotAt = time;
      enemy.isAttackingUntil = time + 260;
      enemy.sprite.setVelocity(0, 0);
      const activeArmor =
        this.bodyArmorState && this.bodyArmorState.currentDurability > 0
          ? this.bodyArmorState
          : this.headArmorState;
      const hit = applyDamageToArmorState(activeArmor, cfg.biteDamage, enemy.penLevel as GearTier, 'enemyToPlayer');
      this.lastPlayerDamagedAt = this.time.now;
      this.hp = Math.max(0, this.hp - hit.healthDamage);
      this.playerRig.flashHit();
      soundEngine.playHit(hit.penetrated);
      if (this.hp <= 0) this.finishRaid('kia');
      return;
    }

    this.physics.moveTo(enemy.sprite, tx, ty, enemy.chaseSpeed * slowMult);
    if (enemy.sprite.anims.currentAnim?.key !== 'jump_spider_walk') enemy.sprite.play('jump_spider_walk', true);
  }

  private shouldShowEnemyOverhead(enemy: EnemyEntity): boolean {
    if (!enemy?.sprite?.active || enemy.hp <= 0) return false;
    const def = getBestiaryEnemyDef(enemy.rank);
    const isImportant =
      def?.role === 'elite' ||
      def?.role === 'boss' ||
      enemy.rank === 'boss' ||
      enemy.rank === 'raider_chief' ||
      enemy.rank === 'heavy_gunner';
    if (isImportant) return true;
    // 受伤或锁定时显示
    if (enemy.hp < enemy.maxHp) return true;
    if (enemy.armorState.maxDurability > 0 && enemy.armorState.currentDurability < enemy.armorState.maxDurability) return true;
    if (this.lockedEnemy === enemy) return true;
    // 鼠标/准星靠近时显示
    const pointer = this.input?.activePointer;
    if (pointer) {
      const dist = Phaser.Math.Distance.Between(pointer.worldX, pointer.worldY, enemy.sprite.x, enemy.sprite.y - 20);
      if (dist <= 68) return true;
    }
    return false;
  }

  private emitRaidWorldLabels(): void {
    if (this.raidEnded || this.isPausedByUi || !this.game?.canvas) {
      eventBus.emit('raid:world-labels', []);
      return;
    }
    const cam = this.cameras.main;
    const rect = this.game.canvas.getBoundingClientRect();
    const toScreen = (wx: number, wy: number) => ({
      x: rect.left + (wx - cam.worldView.x) * cam.zoom,
      y: rect.top + (wy - cam.worldView.y) * cam.zoom,
    });
    const labels: GameEvents['raid:world-labels'] = [];

    for (let idx = 0; idx < this.enemies.length; idx++) {
      const enemy = this.enemies[idx];
      if (!enemy.sprite?.active || !enemy.labelText?.active) continue;
      if (!this.shouldShowEnemyOverhead(enemy)) continue;
      const wx = enemy.labelText.x;
      const wy = enemy.labelText.y;
      if (
        wx < cam.worldView.x - 80 ||
        wx > cam.worldView.right + 80 ||
        wy < cam.worldView.y - 80 ||
        wy > cam.worldView.bottom + 80
      ) {
        continue;
      }
      const pt = toScreen(wx, wy);
      const col = typeof enemy.labelText.style.color === 'string' ? enemy.labelText.style.color : '#f8fafc';
      labels.push({
        id: `e_${idx}`,
        text: enemy.labelText.text,
        x: pt.x,
        y: pt.y,
        color: col,
        kind: 'enemy',
      });
    }

    if (this.activeWorldPropId) {
      const prop = this.worldPropPickups.find((p) => p.id === this.activeWorldPropId && !p.collected);
      if (prop) {
        this.worldPropBadge?.setVisible(false);
        const top = prop.sprite.getTopCenter();
        const pt = toScreen(top.x, top.y - 4);
        labels.push({
          id: `p_${prop.id}`,
          text: `[F] ${prop.name}`,
          pickupName: prop.name,
          x: pt.x,
          y: pt.y,
          color: '#ffffff',
          kind: 'prompt',
        });
      }
    }
    eventBus.emit('raid:world-labels', labels);
  }

  private updateBestiaryEnemy(
    enemy: EnemyEntity,
    def: NonNullable<ReturnType<typeof getBestiaryEnemyDef>>,
    dist: number,
    slowMult: number,
    time: number
  ): void {
    const dx = this.playerRig.x - enemy.sprite.x;
    const ang = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y, this.playerRig.x, this.playerRig.y);
    const hpRatio = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 1;

    // 腐朽之王二阶段：HP <= 50% 加快攻击频率并泛出幽绿狂暴光晕
    const phase2 = Boolean(def.isTwoPhaseBoss && hpRatio <= 0.5);
    if (phase2 && !enemy.sprite.isTinted) {
      enemy.sprite.setTint(0x9effc8);
    }

    // 荒野土匪：血量低于 25% 试图逃离（无看掉落物分心设定）
    if (def.fleeHpRatio && hpRatio > 0 && hpRatio <= def.fleeHpRatio) {
      const fleeAng = ang + Math.PI;
      const spd = enemy.chaseSpeed * 1.15 * slowMult;
      enemy.sprite.setVelocity(Math.cos(fleeAng) * spd, Math.sin(fleeAng) * spd);
      enemy.sprite.setFlipX(Math.cos(fleeAng) < 0);
      const mk = `${def.textureKey}_move`;
      if (this.anims.exists(mk) && enemy.sprite.anims.currentAnim?.key !== mk) {
        enemy.sprite.play(mk, true);
      }
      return;
    }

    if (dist > def.aggroRangePx) {
      enemy.sprite.setVelocity(0, 0);
      const ik = `${def.textureKey}_idle`;
      if (this.anims.exists(ik) && enemy.sprite.anims.currentAnim?.key !== ik) {
        enemy.sprite.play(ik, true);
      }
      return;
    }

    enemy.sprite.setFlipX(dx < 0);

    // 腐蚀之鹿：中距离红线预警 → 直线高速冲锋 → 撞墙晕眩 1.8s
    if (def.isCharger) {
      if (enemy.bestiaryCharge) {
        const ch = enemy.bestiaryCharge;
        if (ch.phase === 'windup') {
          enemy.sprite.setVelocity(0, 0);
          if (time >= ch.until) {
            ch.telegraph?.destroy();
            ch.telegraph = undefined;
            ch.phase = 'rush';
            ch.until = time + 520;
            ch.didHit = false;
            const mk = `${def.textureKey}_move`;
            if (this.anims.exists(mk)) enemy.sprite.play(mk, true);
          }
          return;
        }
        if (ch.phase === 'rush') {
          const body = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
          enemy.sprite.setVelocity(Math.cos(ch.angle) * 320, Math.sin(ch.angle) * 320);
          enemy.sprite.setFlipX(Math.cos(ch.angle) < 0);
          if (body && (body.blocked.left || body.blocked.right || body.blocked.up || body.blocked.down)) {
            ch.phase = 'stun';
            ch.until = time + 1800;
            enemy.sprite.setVelocity(0, 0);
            enemy.sprite.setTint(0xfde68a);
            this.spawnSpeechBubble(enemy, '眩晕!', time);
            return;
          }
          if (!ch.didHit && dist <= 46) {
            ch.didHit = true;
            const activeArmor =
              this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                ? this.bodyArmorState
                : this.headArmorState;
            const hit = applyDamageToArmorState(activeArmor, enemy.damage, enemy.penLevel as GearTier, 'enemyToPlayer');
            this.lastPlayerDamagedAt = this.time.now;
            this.hp = Math.max(0, this.hp - Math.max(0, Math.round(hit.healthDamage)));
            this.playerRig.flashHit();
            this.applyKnockbackSafely(this.playerRig, Math.cos(ch.angle) * enemy.knockbackPx, Math.sin(ch.angle) * enemy.knockbackPx);
            soundEngine.playHit(hit.penetrated);
            if (this.hp <= 0) this.finishRaid('kia');
          }
          if (time >= ch.until) {
            enemy.bestiaryCharge = undefined;
          }
          return;
        }
        if (ch.phase === 'stun') {
          enemy.sprite.setVelocity(0, 0);
          if (time >= ch.until) {
            enemy.sprite.clearTint();
            enemy.bestiaryCharge = undefined;
          }
          return;
        }
      } else if (dist >= 110 && dist <= 290 && time - enemy.lastShotAt >= enemy.fireIntervalMs) {
        enemy.lastShotAt = time;
        const chargeAng = ang;
        enemy.sprite.setFlipX(Math.cos(chargeAng) < 0);
        const telegraph = this.add
          .rectangle(enemy.sprite.x, enemy.sprite.y - 6, 175, 18, 0xef4444, 0.32)
          .setOrigin(0, 0.5)
          .setRotation(chargeAng)
          .setDepth(enemy.sprite.y - 8);
        enemy.bestiaryCharge = { phase: 'windup', until: time + 550, angle: chargeAng, telegraph };
        enemy.sprite.setVelocity(0, 0);
        this.spawnSpeechBubble(enemy, '蓄力!', time);
        return;
      }
    }

    // 攻击动画播放中保持原地
    const atkKey = `${def.textureKey}_attack`;
    if (enemy.sprite.anims.isPlaying && enemy.sprite.anims.currentAnim?.key === atkKey) {
      enemy.sprite.setVelocity(0, 0);
      return;
    }

    // 骷髅弓箭手：玩家靠近至 140px 内主动后撤
    if (def.id === 'bestiary_skeleton_archer' && dist < 140) {
      const backAng = ang + Math.PI;
      const spd = enemy.chaseSpeed * 0.9 * slowMult;
      enemy.sprite.setVelocity(Math.cos(backAng) * spd, Math.sin(backAng) * spd);
      const mk = `${def.textureKey}_move`;
      if (this.anims.exists(mk) && enemy.sprite.anims.currentAnim?.key !== mk) {
        enemy.sprite.play(mk, true);
      }
      return;
    }

    const effectiveCd = phase2 ? Math.round(enemy.fireIntervalMs * 0.72) : enemy.fireIntervalMs;

    if (dist <= enemy.attackRangePx) {
      enemy.sprite.setVelocity(0, 0);
      if (time - enemy.lastShotAt >= effectiveCd) {
        enemy.lastShotAt = time;
        if (this.anims.exists(atkKey)) {
          enemy.sprite.play(atkKey, true);
        }
        if (def.isRanged) {
          this.time.delayedCall(340, () => {
            if (this.raidEnded || !enemy.sprite?.active || enemy.hp <= 0) return;
            const aim = Phaser.Math.Angle.Between(
              enemy.sprite.x,
              enemy.sprite.y - 24,
              this.playerRig.x,
              this.playerRig.y
            );
            this.spawnBullet(
              enemy.sprite.x,
              enemy.sprite.y - 24,
              aim,
              def.projectileSpeed ?? 300,
              enemy.damage,
              def.attackRangePx + 140,
              false,
              enemy.penLevel
            );
            const b = this.enemyBullets.getLast(true) as Bullet | null;
            if (b && b.active) {
              b.shooterLabel = enemy.baseLabel ?? def.label;
              if (def.projectileColor) b.setTint(def.projectileColor);
              if (def.slowOnHit) {
                b.enemyConcussMs = Math.max(b.enemyConcussMs ?? 0, def.slowOnHit.durationMs);
              }
            }
          });
        } else {
          this.time.delayedCall(360, () => {
            if (this.raidEnded || !enemy.sprite?.active || enemy.hp <= 0) return;
            const nowDist = Phaser.Math.Distance.Between(
              enemy.sprite.x,
              enemy.sprite.y,
              this.playerRig.x,
              this.playerRig.y
            );
            if (nowDist > enemy.attackRangePx + 30) return;
            const activeArmor =
              this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                ? this.bodyArmorState
                : this.headArmorState;
            const hit = applyDamageToArmorState(activeArmor, enemy.damage, enemy.penLevel as GearTier, 'enemyToPlayer');
            let hpDmg = hit.healthDamage;
            if (this.time.now < this.emergencyCoatUntil) {
              hpDmg = Math.max(0, Math.round(hpDmg * 0.5));
            }
            if (hit.armorBroken && !this.emergencyCoatUsed && this.armorAffixAgg.emergencyCoatSpeedBonus > 0) {
              this.emergencyCoatUsed = true;
              this.emergencyCoatUntil = this.time.now + 4000;
              eventBus.emit('raid:log', { text: '「应急镀膜」触发！免伤50%并加速 4s', tone: 'info' });
            }
            this.lastPlayerDamagedAt = this.time.now;
            this.hp = Math.max(0, this.hp - Math.max(0, Math.round(hpDmg)));
            this.playerRig.flashHit();
            const hitAng = Phaser.Math.Angle.Between(
              enemy.sprite.x,
              enemy.sprite.y,
              this.playerRig.x,
              this.playerRig.y
            );
            this.applyKnockbackSafely(
              this.playerRig,
              Math.cos(hitAng) * enemy.knockbackPx,
              Math.sin(hitAng) * enemy.knockbackPx
            );
            soundEngine.playHit(hit.penetrated);
            eventBus.emit('combat:log', {
              side: 'enemy',
              actor: enemy.baseLabel ?? def.label,
              weapon: def.attackName,
              bulletTier: enemy.penLevel,
              target: '玩家',
              penetrated: hit.penetrated,
              armorDamage: hit.armorDamage,
              healthDamage: hit.healthDamage,
              tags: ['近战'],
            });
            if (this.hp <= 0) this.finishRaid('kia');
          });
        }
      } else {
        const ik = `${def.textureKey}_idle`;
        if (this.anims.exists(ik) && enemy.sprite.anims.currentAnim?.key !== ik) {
          enemy.sprite.play(ik, true);
        }
      }
      return;
    }

    const spd = enemy.chaseSpeed * slowMult;
    this.physics.moveTo(enemy.sprite, this.playerRig.x, this.playerRig.y, spd);
    const mk = `${def.textureKey}_move`;
    if (this.anims.exists(mk) && enemy.sprite.anims.currentAnim?.key !== mk) {
      enemy.sprite.play(mk, true);
    }
  }

  private updateEnemies(time: number): void {
    // 沼泽史莱姆死亡酸池：玩家踩入减速
    if (this.bestiaryAcidPools.length > 0) {
      this.bestiaryAcidPools = this.bestiaryAcidPools.filter((p) => p.expiresAt > time);
      for (const p of this.bestiaryAcidPools) {
        if (Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, p.x, p.y) <= p.radius) {
          this.playerSlowUntil = Math.max(this.playerSlowUntil, time + 220);
          break;
        }
      }
    }
    const mp = useMultiplayerStore();
    const isMpFollower = mp.isMultiplayerRaid && !mp.isHost;
    for (const enemy of [...this.enemies]) {
      if (!enemy || !enemy.sprite?.active || enemy.hp <= 0) continue;
      if (isMpFollower && enemy.mpTargetX !== undefined && enemy.mpTargetY !== undefined) {
        const nextX = Phaser.Math.Linear(enemy.sprite.x, enemy.mpTargetX, 0.35);
        const nextY = Phaser.Math.Linear(enemy.sprite.y, enemy.mpTargetY, 0.35);
        enemy.sprite.setPosition(nextX, nextY);
        enemy.sprite.setVelocity(0, 0);
      }
      enemy.sprite.setDepth(enemy.sprite.y);
      if (enemy.groundShadow) {
        const footY =
          enemy.rank === 'lpc_zombie' || isBestiaryEnemyRank(enemy.rank)
            ? enemy.sprite.y - 2
            : enemy.sprite.y + (enemy.sprite.originY === 0.5 ? enemy.sprite.displayHeight * 0.42 : 0);
        const shadowX = enemy.rank === 'lpc_zombie' || isBestiaryEnemyRank(enemy.rank) ? enemy.sprite.x : enemy.sprite.x + 3;
        enemy.groundShadow.setPosition(shadowX, footY);
      }
      // Enemies automatically open closed doors right in front of them
      for (const door of this.doors) {
        if (door.isOpen) continue;
        if (Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, door.x, door.y) < 82) {
          this.setDoorOpen(door, true);
        }
      }
      const bestiaryHeadPx: Record<string, number> = {
        bestiary_swamp_slime: 14,
        bestiary_giant_spider: 22,
        bestiary_forest_wolf: 25,
        bestiary_goblin_spearman: 31,
        bestiary_ice_wraith: 33,
        bestiary_bog_zombie: 34,
        bestiary_skeleton_warrior: 35,
        bestiary_skeleton_archer: 35,
        bestiary_bandit: 36,
        bestiary_corrupted_stag: 49,
        bestiary_barrow_knight: 49,
        bestiary_rotting_king: 49,
      };
      const baseOffsetY =
        isBestiaryEnemyRank(enemy.rank)
          ? (bestiaryHeadPx[enemy.rank] ?? 36) * enemy.sprite.scaleY + 8
          : enemy.rank === 'heavy_gunner'
          ? 134 * (enemy.sprite.scaleY / HEAVY_GUNNER_CONFIG.defaultScale)
          : enemy.rank === 'raider_chief'
            ? 124 * (enemy.sprite.scaleY / RAIDER_CHIEF_CONFIG.defaultScale)
            : enemy.rank === 'sniper'
              ? 98 * (enemy.sprite.scaleY / SNIPER_ENEMY_CONFIG.defaultScale)
              : enemy.rank === 'shield'
                ? 100 * (enemy.sprite.scaleY / SHIELD_ENEMY_CONFIG.defaultScale)
                : enemy.rank === 'dazhuang'
            ? 72 * (enemy.sprite.scaleY / RAID_COMBAT_CONFIG.dazhuang.defaultScale)
            : enemy.rank === 'wasteland_hound'
              ? 80 * (enemy.sprite.scaleY / WASTELAND_HOUND_CONFIG.defaultScale)
              : enemy.rank === 'acid_sac_beast'
                ? 88 * (enemy.sprite.scaleY / ACID_SAC_BEAST_CONFIG.defaultScale)
                : enemy.rank === 'carrion_crawler'
                  ? 68 * (enemy.sprite.scaleY / CARRION_CRAWLER_CONFIG.defaultScale)
                  : enemy.rank === 'burrow_nest'
                    ? 100 * (enemy.sprite.scaleY / BURROW_NEST_CONFIG.defaultScale)
                    : enemy.rank === 'burrow_black_bug'
                      ? 46 * (enemy.sprite.scaleY / BURROW_BLACK_BUG_CONFIG.defaultScale)
                      : enemy.rank === 'burrow_red_bug'
                        ? 48 * (enemy.sprite.scaleY / BURROW_RED_BUG_CONFIG.defaultScale)
                        : 48 * (enemy.sprite.scaleY / (enemy.rank === 'boss' ? RAID_COMBAT_CONFIG.enemy.boss.defaultScale : RAID_COMBAT_CONFIG.enemy.scavenger.defaultScale));
      const barBaseY = enemy.sprite.y - Math.round(baseOffsetY);
      const armorBarY = barBaseY - 6;
      const labelY = barBaseY - 16;
      const bubbleY = barBaseY - 38;
      const showOverhead = this.shouldShowEnemyOverhead(enemy);
      enemy.hpBarBg.setPosition(enemy.sprite.x, barBaseY).setVisible(showOverhead);
      enemy.hpBarFill.setPosition(enemy.sprite.x - 22, barBaseY).setVisible(showOverhead);
      enemy.hpBarFill.width = Math.max(0, (enemy.hp / enemy.maxHp) * 44);
      enemy.armorBarBg.setPosition(enemy.sprite.x, armorBarY);
      enemy.armorBarFill.setPosition(enemy.sprite.x - 22, armorBarY);
      const armRatio =
        enemy.armorState.maxDurability > 0
          ? Math.max(0, enemy.armorState.currentDurability / enemy.armorState.maxDurability)
          : 0;
      enemy.armorBarFill.width = armRatio * 44;
      enemy.armorBarBg.setVisible(showOverhead && enemy.armorState.maxDurability > 0);
      enemy.armorBarFill.setVisible(showOverhead && armRatio > 0);
      enemy.labelText.setPosition(enemy.sprite.x, labelY).setVisible(false);
      if (enemy.activeBubble?.active) {
        enemy.activeBubble.setPosition(enemy.sprite.x, bubbleY);
      }

      if (enemy.auraCircle?.active) {
        const isBottomOrigin =
          enemy.rank === 'heavy_gunner' ||
          enemy.rank === 'sniper' ||
          enemy.rank === 'shield' ||
          enemy.rank === 'raider_chief' ||
          enemy.rank === 'wasteland_hound' ||
          enemy.rank === 'acid_sac_beast' ||
          enemy.rank === 'lpc_zombie' ||
          isBestiaryEnemyRank(enemy.rank) ||
          enemy.rank === 'carrion_crawler' ||
          enemy.rank === 'burrow_nest' ||
          enemy.rank === 'burrow_black_bug' ||
          enemy.rank === 'burrow_red_bug';
        const auraY = isBottomOrigin ? enemy.sprite.y - 4 : enemy.sprite.y + 18;
        enemy.auraCircle.setPosition(enemy.sprite.x, auraY).setDepth(enemy.sprite.y - 5);
      }

      if (this.crystalLane && !isMpFollower) {
        this.updateLaneUnit(enemy, time);
        continue;
      }
      if (isMpFollower) {
        enemy.sprite.setVelocity(0, 0);
        continue;
      }

      const dist = Phaser.Math.Distance.Between(
        enemy.sprite.x,
        enemy.sprite.y,
        this.playerRig.x,
        this.playerRig.y
      );

      let slowMult =
        enemy.slowUntil && time < enemy.slowUntil
          ? Math.max(0.2, 1 - (enemy.slowFactor ?? 0))
          : 1;
      // E3 疾步：抗减速 30%
      if (slowMult < 1 && enemy.affixes.includes('E3')) {
        slowMult = 1 - (1 - slowMult) * 0.7;
      }

      const bestiaryDef = getBestiaryEnemyDef(enemy.rank);
      if (bestiaryDef) {
        this.updateBestiaryEnemy(enemy, bestiaryDef, dist, slowMult, time);
        continue;
      }

      // E6 急救：读条包扎期间停步，完成后回复 25% 生命
      if (enemy.healingUntil) {
        if (time < enemy.healingUntil) {
          enemy.sprite.setVelocity(0, 0);
          if (enemy.baseLabel) {
            enemy.labelText.setText(`${enemy.baseLabel} [包扎中]`);
            enemy.labelText.setColor('#2ecc71');
          }
          continue;
        } else {
          enemy.healingUntil = undefined;
          const healAmt = Math.max(10, Math.round(enemy.maxHp * 0.25));
          enemy.hp = Math.min(enemy.maxHp, enemy.hp + healAmt);
          this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y - 12, healAmt, true);
          if (enemy.baseLabel) {
            enemy.labelText.setText(enemy.baseLabel);
            enemy.labelText.setColor(enemy.baseLabelColor ?? '#e2e8f0');
          }
        }
      }

      // M3 撕裂锯齿：流血真伤 DOT
      if (enemy.bleedUntil && time < enemy.bleedUntil && enemy.bleedTickAt && time >= enemy.bleedTickAt) {
        enemy.bleedTickAt = time + 1000;
        const bleedDmg = enemy.bleedDps ?? 6;
        enemy.hp -= bleedDmg;
        this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y - 6, bleedDmg, true);
        const bleedTags = ['流血'];
        if (enemy.hp <= 0) {
          bleedTags.push('击杀');
          const curIdx = this.enemies.indexOf(enemy);
          if (curIdx !== -1) {
            this.killEnemy(curIdx);
          }
          eventBus.emit('combat:log', {
            side: 'player',
            actor: '撕裂流血',
            target: enemy.baseLabel ?? '敌人',
            healthDamage: bleedDmg,
            tags: bleedTags,
          });
          continue;
        }
        eventBus.emit('combat:log', {
          side: 'player',
          actor: '撕裂流血',
          target: enemy.baseLabel ?? '敌人',
          healthDamage: bleedDmg,
          tags: bleedTags,
        });
      }

      if (enemy.rank === 'burrow_nest') {
        this.updateBurrowNestAI(enemy, time, dist);
        continue;
      }

      // Faction vs Faction: always attack the nearest hostile target (other faction AI or player)
      const nearest = this.findNearestHostileTarget(enemy, 560);
      if (nearest?.kind === 'enemy') {
        this.updateFactionDuelAI(enemy, nearest.target, nearest.dist, time, slowMult);
        continue;
      }
      // Ally units never attack the player; patrol when no enemy faction target is in range
      if (!this.isFactionHostileToPlayer(enemy.faction)) {
        if (!this.stepEnemyPatrol(enemy, time, enemy.patrolSpeed, slowMult)) {
          enemy.sprite.setVelocity(0, 0);
        }
        continue;
      }
      // 阶段增援持续向玩家靠近，让远处刷新点也能参与本阶段战斗。
      const reinforcementChaseRange = enemy.rank === 'dazhuang'
        ? RAID_COMBAT_CONFIG.dazhuang.chargeMaxRangePx
        : Math.max(280, enemy.attackRangePx);
      const committedAttack = (enemy.chargeState && enemy.chargeState !== 'idle')
        || (enemy.isAttackingUntil ?? 0) > time
        || enemy.mutantState === 'windup' || enemy.mutantState === 'pounce'
        || enemy.mutantState === 'warning' || enemy.mutantState === 'detonate';
      if (enemy.catastropheToken && dist > reinforcementChaseRange && !committedAttack) {
        this.moveEnemyToward(enemy, this.playerRig.x, this.playerRig.y, enemy.chaseSpeed * slowMult, time);
        enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
        const walkKey = enemy.rank === 'militia_pipe' || enemy.rank === 'militia_bat'
          ? `${enemy.rank}_walk`
          : enemy.rank === 'scavenger' || enemy.rank === 'mercenary' || enemy.rank === 'boss'
            ? 'enemy_walk'
            : `${enemy.rank}_walk`;
        if (this.anims.exists(walkKey)) enemy.sprite.play(walkKey, true);
        continue;
      }

      if (enemy.rank === 'dazhuang') {
        this.updateDazhuangAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'sniper') {
        this.updateSniperAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'shield') {
        this.updateShieldAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'raider_chief') {
        this.updateRaiderChiefAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'zombie') {
        this.updateZombieAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'lpc_zombie') {
        this.updateLpcZombieAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'pyro') {
        this.updatePyroAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'web_spider') {
        this.updateWebSpiderAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'jump_spider') {
        this.updateJumpSpiderAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'wasteland_hound') {
        this.updateHoundAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'acid_sac_beast') {
        this.updateAcidBeastAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'carrion_crawler') {
        this.updateCrawlerAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'burrow_black_bug') {
        this.updateBlackBugAI(enemy, time, dist, slowMult);
        continue;
      }
      if (enemy.rank === 'burrow_red_bug') {
        this.updateRedBugAI(enemy, time, dist, slowMult);
        continue;
      }

      const isHeavyGunner = enemy.rank === 'heavy_gunner';
      const isMilitia = enemy.rank === 'militia_pipe' || enemy.rank === 'militia_bat';
      const aggroRange = isHeavyGunner
        ? HEAVY_GUNNER_CONFIG.aggroRangePx
        : isMilitia
          ? RAID_COMBAT_CONFIG.militia.aggroRangePx
          : RAID_COMBAT_CONFIG.enemy.aggroRangePx;

      const inRange = dist < aggroRange;
      const hasLoS =
        inRange &&
        this.pathfinder.hasLineOfSight(
          enemy.sprite.x,
          enemy.sprite.y,
          this.playerRig.x,
          this.playerRig.y
        );

      if (hasLoS) {
        enemy.alertUntil = time + 5000;
        if (!enemy.wasAlerted) {
          enemy.wasAlerted = true;
          this.spawnAlertExclamation(enemy);
          const bCfg = RAID_COMBAT_CONFIG.enemyBarks;
          if (
            (!enemy.lastBarkAt || time - enemy.lastBarkAt >= bCfg.bubbleCooldownMs) &&
            Math.random() < bCfg.spottedBubbleChance
          ) {
            const line = bCfg.spottedLines[Phaser.Math.Between(0, bCfg.spottedLines.length - 1)];
            if (line) {
              this.time.delayedCall(220, () => {
                if (!this.raidEnded && enemy.sprite.active && enemy.hp > 0) {
                  this.spawnSpeechBubble(enemy, line, this.time.now);
                }
              });
            }
          }
        }
      }
      const isAlerted =
        hasLoS ||
        Boolean(enemy.alertUntil && time < enemy.alertUntil && dist < aggroRange * 1.45);

      // AR19 嗜血恐惧：被吓到的小怪暂停攻击并朝反方向逃跑
      if (!enemy.affixes.includes('E12') && enemy.fleeingUntil && time < enemy.fleeingUntil) {
        const awayAngle = Phaser.Math.Angle.Between(
          this.playerRig.x,
          this.playerRig.y,
          enemy.sprite.x,
          enemy.sprite.y
        );
        const goalX = Phaser.Math.Clamp(enemy.sprite.x + Math.cos(awayAngle) * 220, 120, WORLD_W - 120);
        const goalY = Phaser.Math.Clamp(enemy.sprite.y + Math.sin(awayAngle) * 220, 120, WORLD_H - 120);
        this.moveEnemyToward(enemy, goalX, goalY, Math.max(90, enemy.chaseSpeed * 1.1) * slowMult, time);
        continue;
      }

      // E12 金色走私客：发现玩家或受击后朝反方向逃跑（脱战不消失）
      if (enemy.affixes.includes('E12')) {
        const shouldFlee =
          isAlerted || Boolean(enemy.fleeingUntil && time < enemy.fleeingUntil);
        if (shouldFlee && dist < SMUGGLER_ENEMY_CONFIG.fleeSafeDistancePx) {
          if (!enemy.fleeingUntil || time >= enemy.fleeingUntil - 2000) {
            enemy.fleeingUntil = time + SMUGGLER_ENEMY_CONFIG.fleeResetMs;
          }
          const awayAngle = Phaser.Math.Angle.Between(
            this.playerRig.x,
            this.playerRig.y,
            enemy.sprite.x,
            enemy.sprite.y
          );
          const goalX = Phaser.Math.Clamp(enemy.sprite.x + Math.cos(awayAngle) * 260, 120, WORLD_W - 120);
          const goalY = Phaser.Math.Clamp(enemy.sprite.y + Math.sin(awayAngle) * 260, 120, WORLD_H - 120);
          this.moveEnemyToward(enemy, goalX, goalY, enemy.chaseSpeed * slowMult, time);
          if (!enemy.lastBarkAt || time - enemy.lastBarkAt >= 4800) {
            const smBarks = ENEMY_AFFIX_DEFS.E12.barks;
            this.spawnSpeechBubble(enemy, smBarks[Phaser.Math.Between(0, smBarks.length - 1)], time);
          }
          continue;
        }
      }

      if (isAlerted) {
        if (isHeavyGunner) {
          const hgCfg = HEAVY_GUNNER_CONFIG;
          const phase = enemy.hgPhase ?? 'walk';
          if (phase === 'cooldown') {
            enemy.sprite.setVelocity(0, 0);
            if (enemy.hgOverheatStartUntil && time < enemy.hgOverheatStartUntil) {
              if (this.anims.exists('heavy_gunner_overheat') && enemy.sprite.anims.currentAnim?.key !== 'heavy_gunner_overheat') {
                enemy.sprite.play('heavy_gunner_overheat', true);
              }
            } else if (this.anims.exists('heavy_gunner_cooling')) {
              if (enemy.sprite.anims.currentAnim?.key !== 'heavy_gunner_cooling') {
                enemy.sprite.play('heavy_gunner_cooling', true);
              }
            } else {
              enemy.sprite.play('heavy_gunner_idle', true);
            }
            if (enemy.baseLabel) {
              enemy.labelText.setText(`${enemy.baseLabel} [过热冷却]`);
              enemy.labelText.setColor('#38bdf8');
            }
            if (!enemy.hgPhaseUntil || time >= enemy.hgPhaseUntil) {
              enemy.hgAmmo = enemy.magMax ?? hgCfg.burstMagSize;
              enemy.hgPhase = 'windup';
              enemy.hgPhaseUntil = time + hgCfg.windupMs;
            }
            continue;
          }
          if (!hasLoS || dist > enemy.attackRangePx) {
            if (enemy.baseLabel) {
              enemy.labelText.setText(enemy.baseLabel);
              enemy.labelText.setColor(enemy.baseLabelColor ?? '#f87171');
            }
            enemy.hgPhase = 'walk';
            this.moveEnemyToward(enemy, this.playerRig.x, this.playerRig.y, enemy.chaseSpeed * slowMult, time);
            enemy.sprite.play('heavy_gunner_walk', true);
            continue;
          }
          enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
          enemy.sprite.setVelocity(0, 0);
          if (phase === 'walk') {
            enemy.hgPhase = 'windup';
            enemy.hgPhaseUntil = time + hgCfg.windupMs;
            if (enemy.baseLabel) {
              enemy.labelText.setText(`${enemy.baseLabel} [预热中]`);
              enemy.labelText.setColor('#facc15');
            }
            enemy.sprite.play('heavy_gunner_idle', true);
            continue;
          }
          if (phase === 'windup') {
            enemy.sprite.play('heavy_gunner_idle', true);
            if (enemy.baseLabel) {
              enemy.labelText.setText(`${enemy.baseLabel} [预热中]`);
              enemy.labelText.setColor('#facc15');
            }
            if (!enemy.hgPhaseUntil || time >= enemy.hgPhaseUntil) {
              enemy.hgPhase = 'fire';
              if (enemy.baseLabel) {
                enemy.labelText.setText(enemy.baseLabel);
                enemy.labelText.setColor(enemy.baseLabelColor ?? '#f87171');
              }
            }
            continue;
          }
          // phase === 'fire': 站桩扫射（移速 = 0）
          enemy.sprite.play('heavy_gunner_fire', true);
          if (time - enemy.lastShotAt >= enemy.fireIntervalMs) {
            enemy.lastShotAt = time;
            this.maybeTriggerCombatBark(enemy, false, time);
            this.shotPings.push({ x: enemy.sprite.x, y: enemy.sprite.y, expiresAt: time + 1800 });
            const facing = enemy.sprite.flipX ? -1 : 1;
            const mx = enemy.sprite.x + facing * 56 * enemy.sprite.scaleX;
            const my = enemy.sprite.y - 44 * enemy.sprite.scaleY;
            const angle = Phaser.Math.Angle.Between(mx, my, this.playerRig.x, this.playerRig.y);
            const spreadDeg = hgCfg.spreadDeg * (enemy.affixes.includes('E18') ? 0.5 : 1);
            const spread = Phaser.Math.DegToRad(Phaser.Math.FloatBetween(-spreadDeg, spreadDeg));
            const hgSpeed = hgCfg.bulletSpeedPx * (enemy.affixes.includes('E18') ? 1.25 : 1);
            const hgDmg = enemy.affixes.includes('E20') ? Math.max(1, Math.round(enemy.damage * 0.9)) : enemy.damage;
            this.spawnMuzzleFlash(mx, my, angle);
            this.spawnShellCasing(
              enemy.sprite.x + facing * 8 * enemy.sprite.scaleX,
              my,
              angle,
              'weapon_rpk'
            );
            this.spawnBullet(
              mx,
              my,
              angle + spread,
              hgSpeed,
              hgDmg,
              enemy.attackRangePx,
              false,
              enemy.penLevel
            );
            const lastEnemyBullet = this.enemyBullets.getLast(true) as Bullet | null;
            if (lastEnemyBullet && lastEnemyBullet.active) {
              lastEnemyBullet.enemyArmorWearMult =
                (enemy.affixes.includes('E7') ? 1.35 : 1) * (enemy.affixes.includes('E19') ? 1.2 : 1);
              lastEnemyBullet.enemyConcussMs = enemy.affixes.includes('E9') ? 800 : 0;
              lastEnemyBullet.enemyMarkPlayer = enemy.affixes.includes('E20');
              lastEnemyBullet.enemyLifestealOwner = enemy.affixes.includes('E22') ? enemy : undefined;
              lastEnemyBullet.shooterLabel = enemy.baseLabel ?? '重机枪兵';
            }
            enemy.hgAmmo = (enemy.hgAmmo ?? enemy.magMax ?? hgCfg.burstMagSize) - 1;
            if (enemy.hgAmmo <= 0) {
              enemy.hgPhase = 'cooldown';
              enemy.hgOverheatStartUntil = time + 500;
              enemy.hgPhaseUntil = time + (enemy.reloadTimeMs ?? hgCfg.cooldownMs);
            }
          }
          continue;
        }
        if (isMilitia) {
          // E1 战吼光环：附近 180px 内存在带 E1 的民兵小队长时，移速+20%、攻击间隔-15%
          const hasWarcryBuff =
            enemy.affixes.includes('E1') ||
            this.enemies.some(
              (other) =>
                other !== enemy &&
                other.hp > 0 &&
                other.affixes.includes('E1') &&
                Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, other.sprite.x, other.sprite.y) <= 180
            );
          const warcrySpeedMult = hasWarcryBuff ? 1.2 : 1;
          const warcryAtkMult = hasWarcryBuff ? 0.85 : 1;
          const mCfg = RAID_COMBAT_CONFIG.militia;
          const isSwinging = Boolean(enemy.isAttackingUntil && time < enemy.isAttackingUntil);

          if (isSwinging) {
            enemy.sprite.setVelocity(0, 0);
          } else if (!hasLoS || dist > enemy.attackRangePx) {
            // E15 扑击：进入 180px 内每 4s 短距离猛冲一段
            if (
              hasLoS &&
              dist <= 180 &&
              enemy.affixes.includes('E15') &&
              (!enemy.pounceCooldownUntil || time >= enemy.pounceCooldownUntil)
            ) {
              enemy.pounceCooldownUntil = time + 4000;
              const pAng = Phaser.Math.Angle.Between(
                enemy.sprite.x,
                enemy.sprite.y,
                this.playerRig.x,
                this.playerRig.y
              );
              enemy.sprite.setVelocity(Math.cos(pAng) * 340, Math.sin(pAng) * 340);
            } else {
              this.moveEnemyToward(
                enemy,
                this.playerRig.x,
                this.playerRig.y,
                enemy.chaseSpeed * slowMult * warcrySpeedMult,
                time
              );
            }
          } else {
            enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
            enemy.sprite.setVelocity(0, 0);
            if (time - enemy.lastShotAt > enemy.fireIntervalMs * warcryAtkMult) {
              enemy.lastShotAt = time;
              enemy.isAttackingUntil = time + 370;
              const atkKey =
                enemy.rank === 'militia_pipe' ? 'militia_pipe_attack' : 'militia_bat_attack';
              enemy.sprite.play(atkKey, true);
              this.maybeTriggerCombatBark(enemy, true, time);
              this.time.delayedCall(mCfg.hitDelayMs, () => {
                if (this.raidEnded || this.isPausedByUi || !enemy.sprite.active || enemy.hp <= 0) return;
                const curDist = Phaser.Math.Distance.Between(
                  enemy.sprite.x,
                  enemy.sprite.y,
                  this.playerRig.x,
                  this.playerRig.y
                );
                const stillLoS = this.pathfinder.hasLineOfSight(
                  enemy.sprite.x,
                  enemy.sprite.y,
                  this.playerRig.x,
                  this.playerRig.y
                );
                if (curDist <= mCfg.hitCheckRadiusPx && stillLoS) {
                  const activeArmor =
                    this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                      ? this.bodyArmorState
                      : this.headArmorState;
                  const hit = applyDamageToArmorState(
                    activeArmor,
                    enemy.damage,
                    enemy.penLevel as GearTier,
                    'enemyToPlayer'
                  );
                  const penetrated = hit.penetrated;
                  const mTags: string[] = [];
                  // E7 碎甲（通用）：近战命中同样额外磨损护甲 +35%
                  if (enemy.affixes.includes('E7') && activeArmor && activeArmor.currentDurability > 0) {
                    const extraWear = Math.round(hit.armorDamage * 0.35);
                    if (extraWear > 0) {
                      activeArmor.currentDurability = Math.max(0, activeArmor.currentDurability - extraWear);
                    }
                    mTags.push('碎甲');
                  }
                  // E9 震荡（通用）：近战命中同样减速玩家 0.8s
                  if (enemy.affixes.includes('E9')) {
                    this.playerSlowUntil = Math.max(this.playerSlowUntil, this.time.now + 800);
                    mTags.push('震荡');
                  }
                  // E14 重击：额外消耗玩家 15 点体力
                  if (enemy.affixes.includes('E14')) {
                    this.stamina = Math.max(0, this.stamina - 15);
                    mTags.push('重击');
                  }
                  // E16 淬毒：使玩家 5s 内下一次用药疗效延迟
                  if (enemy.affixes.includes('E16')) {
                    this.playerPoisonMedUntil = Math.max(this.playerPoisonMedUntil, this.time.now + 5000);
                    mTags.push('淬毒');
                  }
                  // E22 嗜血：造成生命伤害时回复 15% 生命（3s CD）
                  if (
                    hit.healthDamage > 0 &&
                    enemy.affixes.includes('E22') &&
                    (!enemy.lifestealCdUntil || this.time.now >= enemy.lifestealCdUntil)
                  ) {
                    enemy.lifestealCdUntil = this.time.now + 3000;
                    const healAmt = Math.max(5, Math.round(enemy.maxHp * 0.15));
                    enemy.hp = Math.min(enemy.maxHp, enemy.hp + healAmt);
                    this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y - 14, healAmt, true);
                    mTags.push('嗜血');
                  }
                  if (hit.armorBroken) {
                    mTags.push('破甲');
                    if (!this.emergencyCoatUsed && this.armorAffixAgg.emergencyCoatSpeedBonus > 0) {
                      this.emergencyCoatUsed = true;
                      this.emergencyCoatUntil = this.time.now + 4000;
                      eventBus.emit('raid:log', { text: '「应急镀膜」触发！免伤50%并加速 4s', tone: 'info' });
                    }
                  }
                  let meleeHpDmg = hit.healthDamage;
                  if (this.armorAffixAgg.closeDmgResist > 0) {
                    meleeHpDmg = Math.max(0, Math.round(meleeHpDmg * (1 - this.armorAffixAgg.closeDmgResist)));
                  }
                  if (this.hp <= this.maxHp * 0.35 && this.armorAffixAgg.lowHpDmgResist > 0) {
                    meleeHpDmg = Math.max(0, Math.round(meleeHpDmg * (1 - this.armorAffixAgg.lowHpDmgResist)));
                  }
                  if (this.time.now < this.emergencyCoatUntil) {
                    meleeHpDmg = Math.max(0, Math.round(meleeHpDmg * 0.5));
                    mTags.push('应急镀膜');
                  }
                  this.lastPlayerDamagedAt = this.time.now;
                  this.hp = Math.max(0, this.hp - meleeHpDmg);
                  eventBus.emit('player:armor-sync', {
                    headCurrent: this.headArmorState?.currentDurability ?? 0,
                    bodyCurrent: this.bodyArmorState?.currentDurability ?? 0,
                  });
                  this.playerRig.flashHit();
                  // AR17 反震棘刺：受到近战攻击反弹伤害给攻击者
                  if (this.armorAffixAgg.thornsRatio > 0 && enemy.hp > 0) {
                    const thornsDmg = Math.max(1, Math.round(enemy.damage * this.armorAffixAgg.thornsRatio));
                    enemy.hp -= thornsDmg;
                    this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y - 16, thornsDmg, true);
                    mTags.push('反震棘刺');
                    if (enemy.hp <= 0) {
                      const eIdx = this.enemies.indexOf(enemy);
                      if (eIdx !== -1) this.killEnemy(eIdx);
                    }
                  }
                  // E10 锯齿：近战命中附加 2 秒轻度流血
                  if (enemy.affixes.includes('E10')) {
                    this.playerBleedUntil = Math.max(this.playerBleedUntil, this.time.now + 2200);
                    if (!this.playerBleedTickAt || this.playerBleedTickAt < this.time.now) {
                      this.playerBleedTickAt = this.time.now + 900;
                    }
                    mTags.push('锯齿流血');
                  }
                  eventBus.emit('combat:log', {
                    side: 'enemy',
                    actor: enemy.baseLabel ?? '民兵',
                    weapon: enemy.rank === 'militia_pipe' ? '钢管' : '狼牙棒',
                    bulletTier: enemy.penLevel,
                    target: '玩家',
                    penetrated,
                    armorDamage: hit.armorDamage,
                    healthDamage: hit.healthDamage,
                    tags: mTags.length > 0 ? mTags : undefined,
                  });
                  const hitAngle = Phaser.Math.Angle.Between(
                    enemy.sprite.x,
                    enemy.sprite.y,
                    this.playerRig.x,
                    this.playerRig.y
                  );
                  this.applyKnockbackSafely(
                    this.playerRig,
                    Math.cos(hitAngle) * enemy.knockbackPx,
                    Math.sin(hitAngle) * enemy.knockbackPx
                  );
                  soundEngine.playHit(penetrated);
                  if (this.hp <= 0) {
                    this.finishRaid('kia');
                  }
                }
              });
            }
          }
        } else {
          const isReloadingNow = Boolean(enemy.reloadUntil && time < enemy.reloadUntil);
          if (isReloadingNow) {
            enemy.sprite.setVelocity(0, 0);
            if (enemy.baseLabel) {
              enemy.labelText.setText(`${enemy.baseLabel} [换弹中]`);
              enemy.labelText.setColor('#ff9f40');
            }
          } else {
            if (enemy.reloadUntil && time >= enemy.reloadUntil) {
              enemy.reloadUntil = undefined;
              if (enemy.baseLabel) {
                enemy.labelText.setText(enemy.baseLabel);
                enemy.labelText.setColor(enemy.baseLabelColor ?? (enemy.rank === 'boss' ? '#ff9f40' : '#e2e8f0'));
              }
            }
            // AK / 远程单位：有视线才开枪；无视线（隔着墙）时绝不开枪，而是绕障包抄寻路
            if (!hasLoS) {
              this.moveEnemyToward(
                enemy,
                this.playerRig.x,
                this.playerRig.y,
                enemy.chaseSpeed * slowMult,
                time
              );
            } else {
              enemy.sprite.setFlipX(this.playerRig.x < enemy.sprite.x);
              const holdRange = RAID_COMBAT_CONFIG.enemy.holdFireRangePx;
              if (time >= enemy.aiPhaseUntil) {
                if (enemy.aiPhase === 'move' || dist <= holdRange) {
                  enemy.aiPhase = 'hold';
                  enemy.aiPhaseUntil = time + Phaser.Math.Between(950, 1550);
                } else {
                  enemy.aiPhase = 'move';
                  enemy.aiPhaseUntil = time + Phaser.Math.Between(650, 1150);
                }
              }

              const isMovingInCombat = enemy.aiPhase === 'move' && dist > holdRange;
              if (isMovingInCombat) {
                this.moveEnemyToward(
                  enemy,
                  this.playerRig.x,
                  this.playerRig.y,
                  enemy.chaseSpeed * slowMult,
                  time
                );
              } else {
                enemy.sprite.setVelocity(0, 0);
              }

              if (time - enemy.lastShotAt > enemy.fireIntervalMs) {
                enemy.lastShotAt = time;
                const shouldShoot = !isMovingInCombat || Math.random() < 0.1;
                if (shouldShoot) {
                  this.maybeTriggerCombatBark(enemy, false, time);
                  this.shotPings.push({ x: enemy.sprite.x, y: enemy.sprite.y, expiresAt: time + 1800 });
                  const angle = Phaser.Math.Angle.Between(
                    enemy.sprite.x,
                    enemy.sprite.y,
                    this.playerRig.x,
                    this.playerRig.y
                  );
                  const maxSpread = (isMovingInCombat ? 12 : 5) * (enemy.affixes.includes('E18') ? 0.5 : 1);
                  const shotSpeed = RAID_COMBAT_CONFIG.enemy.bulletSpeedPx * (enemy.affixes.includes('E18') ? 1.25 : 1);
                  const shotDmg = enemy.affixes.includes('E20') ? Math.max(1, Math.round(enemy.damage * 0.9)) : enemy.damage;
                  const armorWearMult = (enemy.affixes.includes('E7') ? 1.35 : 1) * (enemy.affixes.includes('E19') ? 1.2 : 1);
                  const fireOne = (angOffset: number) => {
                    const mx = enemy.sprite.x + Math.cos(angle) * 18;
                    const my = enemy.sprite.y - 4 + Math.sin(angle) * 18;
                    this.spawnMuzzleFlash(mx, my, angle);
                    this.spawnShellCasing(enemy.sprite.x, enemy.sprite.y, angle, 'weapon_ak74');
                    this.spawnBullet(
                      mx,
                      my,
                      angle + angOffset,
                      shotSpeed,
                      shotDmg,
                      enemy.attackRangePx,
                      false,
                      enemy.penLevel
                    );
                    const lastEnemyBullet = this.enemyBullets.getLast(true) as Bullet | null;
                    if (lastEnemyBullet && lastEnemyBullet.active) {
                      lastEnemyBullet.enemyArmorWearMult = armorWearMult;
                      lastEnemyBullet.enemyConcussMs = enemy.affixes.includes('E9') ? 800 : 0;
                      lastEnemyBullet.enemyMarkPlayer = enemy.affixes.includes('E20');
                      lastEnemyBullet.enemyLifestealOwner = enemy.affixes.includes('E22') ? enemy : undefined;
                      lastEnemyBullet.shooterLabel = enemy.baseLabel ?? '敌方枪手';
                    }
                  };
                  const spread = Phaser.Math.DegToRad(Phaser.Math.FloatBetween(-maxSpread, maxSpread));
                  fireOne(spread);
                  // E17 连发：30% 概率补射一发二连射
                  if (enemy.affixes.includes('E17') && Math.random() < 0.3) {
                    this.time.delayedCall(120, () => {
                      if (this.raidEnded || !enemy.sprite.active || enemy.hp <= 0) return;
                      fireOne(Phaser.Math.DegToRad(Phaser.Math.FloatBetween(-maxSpread, maxSpread)));
                    });
                  }
                  const magMax = enemy.magMax ?? RAID_COMBAT_CONFIG.enemy.magSize;
                  enemy.ammoInMag = (enemy.ammoInMag ?? magMax) - 1;
                  if (enemy.ammoInMag <= 0) {
                    enemy.reloadUntil = time + (enemy.reloadTimeMs ?? RAID_COMBAT_CONFIG.enemy.reloadTimeMs);
                    enemy.ammoInMag = magMax;
                  }
                }
              }
            }
          }
        }
      } else if (!this.stepEnemyPatrol(enemy, time, enemy.patrolSpeed, slowMult)) {
        const pd = Phaser.Math.Distance.Between(
          enemy.sprite.x,
          enemy.sprite.y,
          enemy.patrolTarget.x,
          enemy.patrolTarget.y
        );
        if (
          pd < 18 ||
          !this.pathfinder.hasLineOfSight(
            enemy.sprite.x,
            enemy.sprite.y,
            enemy.patrolTarget.x,
            enemy.patrolTarget.y
          )
        ) {
          enemy.patrolTarget.set(
            enemy.patrolOrigin.x + Phaser.Math.Between(-110, 110),
            enemy.patrolOrigin.y + Phaser.Math.Between(-110, 110)
          );
        }
        this.physics.moveTo(
          enemy.sprite,
          enemy.patrolTarget.x,
          enemy.patrolTarget.y,
          enemy.patrolSpeed * slowMult
        );
        enemy.sprite.setFlipX(enemy.patrolTarget.x < enemy.sprite.x);
      }

      const body = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
      const isSwinging = Boolean(enemy.isAttackingUntil && time < enemy.isAttackingUntil);
      if (isSwinging) {
        // Attack animation already playing
      } else if (body && body.velocity.length() > 8) {
        const walkKey =
          enemy.rank === 'heavy_gunner'
            ? 'heavy_gunner_walk'
            : enemy.rank === 'militia_pipe'
              ? 'militia_pipe_walk'
              : enemy.rank === 'militia_bat'
                ? 'militia_bat_walk'
                : 'enemy_walk';
        enemy.sprite.play(walkKey, true);
      } else if (enemy.rank === 'heavy_gunner') {
        enemy.sprite.play('heavy_gunner_idle', true);
      } else {
        enemy.sprite.stop();
        const idleTex =
          enemy.rank === 'militia_pipe'
            ? 'militia_pipe_walk'
            : enemy.rank === 'militia_bat'
              ? 'militia_bat_walk'
              : 'enemy_walk_sheet';
        if (enemy.sprite.texture.key !== idleTex) {
          enemy.sprite.setTexture(idleTex, 0);
        } else {
          enemy.sprite.setFrame(0);
        }
      }
    }
  }

  private updateExtraction(time: number, delta: number): void {
    const inZone = this.extractZones.some(
      (z) => Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, z.x, z.y) <= z.radius
    );

    if (inZone) {
      this.extractTimerMs += delta;
      if (time - this.lastExtractTickSound > 1000) {
        this.lastExtractTickSound = time;
        soundEngine.playExtractTick();
      }
      if (this.extractTimerMs >= EXTRACT_DURATION_MS) {
        this.finishRaid('extracted');
      }
    } else {
      this.extractTimerMs = 0;
    }
  }

  private applyKnockbackSafely(
    target: { x: number; y: number },
    dx: number,
    dy: number,
    radius = 14
  ): void {
    const kbMult = target === this.playerRig ? Math.max(0.2, 1 - this.armorAffixAgg.knockbackResist) : 1;
    const dist = Math.hypot(dx * kbMult, dy * kbMult);
    if (dist <= 0.01) return;
    const steps = Math.max(1, Math.ceil(dist / 10));
    const sx = (dx * kbMult) / steps;
    const sy = (dy * kbMult) / steps;

    for (let i = 0; i < steps; i++) {
      const nx = Phaser.Math.Clamp(target.x + sx, 24, WORLD_W - 24);
      const ny = Phaser.Math.Clamp(target.y + sy, 24, WORLD_H - 24);
      const probe = new Phaser.Geom.Rectangle(nx - radius, ny - radius, radius * 2, radius * 2);
      let blocked = false;
      for (const obj of this.obstacles.getChildren()) {
        const sprite = obj as Phaser.Physics.Arcade.Image;
        if (!sprite.active) continue;
        const body = sprite.body as Phaser.Physics.Arcade.StaticBody | undefined;
        if (!body) continue;
        if (
          probe.right > body.x &&
          probe.left < body.x + body.width &&
          probe.bottom > body.y &&
          probe.top < body.y + body.height
        ) {
          blocked = true;
          break;
        }
      }
      if (blocked) break;
      target.x = nx;
      target.y = ny;
    }
  }

  private finishRaid(status: 'extracted' | 'kia'): void {
    if (this.godMode && status === 'kia' && !this.crystalLane) {
      this.hp = this.maxHp;
      return;
    }
    if (this.raidEnded) return;
    this.raidEnded = true;
    const mp = useMultiplayerStore();
    if (mp.isMultiplayerRaid) {
      if (status === 'extracted') {
        mp.sendWs('raid:extract');
      } else {
        const gs = useGameStore();
        const dropItems: InventoryItem[] = [];
        if (gs.loadout.head) dropItems.push({ uid: `drop_h_${Date.now()}`, defId: gs.loadout.head, quantity: 1 });
        if (gs.loadout.body) dropItems.push({ uid: `drop_b_${Date.now()}`, defId: gs.loadout.body, quantity: 1 });
        if (gs.loadout.weapon) dropItems.push({ uid: `drop_w_${Date.now()}`, defId: gs.loadout.weapon, quantity: 1 });
        if (gs.loadout.backpack) dropItems.push({ uid: `drop_bg_${Date.now()}`, defId: gs.loadout.backpack, quantity: 1 });
        for (const it of gs.pockets) dropItems.push({ ...it });
        for (const it of gs.raidBackpack) dropItems.push({ ...it });
        mp.sendWs('raid:drop_death_box', {
          x: Math.round(this.playerRig.x),
          y: Math.round(this.playerRig.y),
          items: dropItems,
        });
        mp.sendWs('raid:player_dead', {
          x: Math.round(this.playerRig.x),
          y: Math.round(this.playerRig.y),
        });
      }
    }
    this.reloadTimer?.remove(false);
    this.reloadTimer = null;
    this.isReloading = false;
    if (!this.physics.world.isPaused) {
      this.physics.world.pause();
    }
    (this.playerRig.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    this.hideCrosshair();
    this.syncHud();
    eventBus.emit('raid:end', {
      status,
      durationSec: Math.round((this.time.now - this.raidStartTime) / 1000),
      kills: this.kills,
      lootCount: 0,
      totalValue: 0,
      rareLootCount: 0,
    });
  }

  private syncHud(): void {
    const weaponDef = this.loadout.weapon && !this.usingKnife ? getItemDef(this.loadout.weapon) : null;
    const nearest = this.getNearestContainer();
    const inZone = this.extractTimerMs > 0;
    const now = this.time.now;
    const threatSectorMap = new Map<number, number>();
    let alertEnemyCount = 0;
    for (const enemy of this.enemies) {
      const d = Phaser.Math.Distance.Between(
        this.playerRig.x,
        this.playerRig.y,
        enemy.sprite.x,
        enemy.sprite.y
      );
      const alerted = Boolean(enemy.alertUntil && now < enemy.alertUntil) || d < 540;
      if (alerted && d < 760) {
        alertEnemyCount++;
        const ang = Phaser.Math.Angle.Between(
          this.playerRig.x,
          this.playerRig.y,
          enemy.sprite.x,
          enemy.sprite.y
        );
        const bucket = Math.round(ang / (Math.PI / 4));
        if (!threatSectorMap.has(bucket)) {
          threatSectorMap.set(bucket, ang);
        }
      }
    }

    this.emitOperatorSkillsHud(this.time.now);
    eventBus.emit('hud:update', {
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      armor: Math.round(this.getPlayerArmorCurrent()),
      maxArmor: Math.round(this.getPlayerArmorMax()),
      armorLevel: this.getPlayerArmorLevel(),
      ammoLevel: this.ammoLevel,
      ammoName: this.ammoName,
      stamina: Math.round(this.stamina),
      maxStamina: this.maxStamina,
      weaponName: weaponDef ? weaponDef.shortName : '空手',
      usingKnife: !weaponDef,
      weaponHolstered: this.weaponHolstered,
      ammoInMag: this.ammoInMag,
      magSize: this.getActiveWeaponBallistics()?.magSize ?? 0,
      reserveAmmo: this.reserveAmmo,
      isReloading: this.isReloading,
      portalAction: this.portalAction,
      interactPrompt: (() => {
        if (this.catastrophe?.prompt) return this.catastrophe.prompt;
        const nearDoor = this.getNearestDoor(92);
        const crateLabel = (() => {
          if (!nearest) return null;
          if (nearest.data.id.startsWith('drop_')) {
            const nearbyCount = this.getNearbyGroundDrops(104).length;
            if (nearbyCount > 1) return `周围地面物资 (${nearbyCount})`;
          }
          return nearest.data.name;
        })();
        if (nearest && nearDoor) {
          const dCrate = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, nearest.sprite.x, nearest.sprite.y);
          const dDoor = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, nearDoor.x, nearDoor.y);
          if (dDoor < dCrate) {
            return `[E] ${nearDoor.isOpen ? '关闭' : '打开'}${nearDoor.kind === 'iron' ? '铁门' : '木门'}`;
          }
          return `[E] 搜刮 ${crateLabel}`;
        }
        if (nearDoor) {
          return `[E] ${nearDoor.isOpen ? '关闭' : '打开'}${nearDoor.kind === 'iron' ? '铁门' : '木门'}`;
        }
        if (crateLabel) return `[E] 搜刮 ${crateLabel}`;
        if (this.activeWorldPropId) {
          const wp = this.worldPropPickups.find((p) => p.id === this.activeWorldPropId && !p.collected);
          if (wp) return `[F] 拾取 ${wp.name}`;
        }
        return null;
      })(),
      extractProgress: Math.min(1, this.extractTimerMs / EXTRACT_DURATION_MS),
      isExtracting: inZone,
      extractSecondsLeft: Math.max(0, Math.ceil((EXTRACT_DURATION_MS - this.extractTimerMs) / 1000)),
      playerX: this.playerRig.x,
      playerY: this.playerRig.y,
      worldW: this.physics.world.bounds.width,
      worldH: this.physics.world.bounds.height,
      extractZones: this.extractZones.map((z) => ({ x: z.x, y: z.y, label: z.label })),
      shotPings: this.shotPings.map((p) => ({ x: p.x, y: p.y })),
      buildings: this.buildingRooms.map((r) => ({ x: r.x1, y: r.y1, w: r.x2 - r.x1, h: r.y2 - r.y1 })),
      threatAngles: Array.from(threatSectorMap.values()),
      alertEnemyCount,
    });
  }
}
