import Phaser from 'phaser';
import { soundEngine } from '@/audio/soundEngine';
import {
  ENEMY_AFFIX_CONFIG,
  SMUGGLER_ENEMY_CONFIG,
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
import { eventBus } from '@/core/eventBus';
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
import { CharacterRig } from '@/game/entities/CharacterRig';
import {
  applyDamageToArmorState,
  MELEE_ARMOR_PEN_TIER,
  MELEE_DAMAGE,
} from '@/systems/ArmorCombat';
import { type AggregatedWeaponAffixes } from '@/systems/WeaponAffixSystem';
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
import type { MapDocument } from '@/data/mapCatalog';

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
  hitIds?: Set<EnemyEntity>;
  fromPlayer: boolean;
}

type EnemyRank = 'scavenger' | 'mercenary' | 'boss' | 'militia_pipe' | 'militia_bat' | 'smuggler';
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

const LOW_COVER_KEYS = new Set(['prop_barbed_wire', 'prop_hedgehog', 'prop_planter']);

function getObstacleMaterial(key: string): ObstacleMaterial {
  if (key.includes('car') || key.includes('truck') || key.includes('barrel')) return 'metal';
  if (key.includes('sandbag') || key.includes('pallet') || key.includes('crate')) return 'wood';
  return 'concrete';
}

interface EnemyEntity {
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
  aiPhase: 'move' | 'hold';
  aiPhaseUntil: number;
  slowUntil?: number;
  slowFactor?: number;
  bleedUntil?: number;
  bleedTickAt?: number;
  bleedDps?: number;
  isAttackingUntil?: number;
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
  affixes: EnemyAffixId[];
  auraCircle?: Phaser.GameObjects.Arc | null;
  enraged?: boolean;
  healUsed?: boolean;
  healingUntil?: number;
  fleeingUntil?: number;
}

interface WorldContainer {
  sprite: Phaser.Physics.Arcade.Image;
  data: LootContainerData;
}

interface WorldDoor {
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
        placed.push({
          uid: makeUid(),
          defId,
          quantity,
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
  const cfg = CONTAINER_LOOT_CONFIG[kind];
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
    const pool = TIER_POOLS[pickedRarity];
    const entry = pool[Phaser.Math.Between(0, pool.length - 1)];
    placeIn6x6(placed, entry.defId, Phaser.Math.Between(entry.qty[0], entry.qty[1]), false);
  }
  return placed;
}

export class RaidScene extends Phaser.Scene {
  private playerRig!: CharacterRig;
  private obstacles!: Phaser.Physics.Arcade.StaticGroup;
  private lowObstacles!: Phaser.Physics.Arcade.StaticGroup;
  private bushes: Phaser.GameObjects.Image[] = [];
  private shellCasings: Phaser.GameObjects.Image[] = [];
  private playerBullets!: Phaser.Physics.Arcade.Group;
  private enemyBullets!: Phaser.Physics.Arcade.Group;
  private enemies: EnemyEntity[] = [];
  private containers: WorldContainer[] = [];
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
  private shotPings: { x: number; y: number; expiresAt: number }[] = [];
  private occupiedRects: { x: number; y: number; w: number; h: number }[] = [];
  private buildingRooms: { x1: number; y1: number; x2: number; y2: number; doorSide: 'left' | 'right' | 'top' | 'bottom' }[] = [];
  private playerSpawn = { x: 240, y: WORLD_H / 2 };
  private roadY1 = 1408;
  private roadY2 = 2944;
  private roadX1 = 2048;
  private roadX2 = 4352;
  private pendingCompoundGuards: { x: number; y: number; rank: EnemyRank }[] = [];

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
  };

  private loadout: EquipmentLoadout = {
    head: null,
    body: null,
    weapon: 'weapon_pistol',
    backpack: null,
  };
  private usingKnife = false;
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
  private lastDryFireAt = 0;
  private wasLeftDown = false;
  private postReloadShotReady = false;
  private jammedByCurse = false;
  private firedSinceReload = 0;
  private playerSlowUntil = 0;
  private playerBleedUntil = 0;
  private playerBleedTickAt = 0;
  private lastExtractTickSound = 0;
  private isPausedByUi = false;
  private raidEnded = false;
  private raidStartTime = 0;
  private kills = 0;
  private extractTimerMs = 0;

  private unbindFns: (() => void)[] = [];
  private hudSyncTimer = 0;
  private pathfinder!: GridPathfinder;
  private navGrid!: NavGrid;
  private headAmmoText!: Phaser.GameObjects.Text;
  private headReloadRing!: Phaser.GameObjects.Graphics;
  private lastHeadAmmoStr = '';
  private lastHeadAmmoColor = '';
  private lastCrosshairX = -1;
  private lastCrosshairY = -1;
  private lastCrosshairAiming = false;
  private lastCrosshairVisible = false;
  private crosshairRecoil = 0;
  private lastFootDustAt = 0;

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
    const regReserve = this.registry.get('initialReserveAmmo');
    this.reserveAmmo =
      typeof regReserve === 'number' ? regReserve : ECONOMY_AND_STORAGE_CONFIG.initialReserveAmmo;
    this.stamina = RAID_COMBAT_CONFIG.playerMaxStamina;
    this.kills = 0;
    this.raidEnded = false;
    this.isPausedByUi = false;
    this.isReloading = false;
    this.reloadTimer = null;
    this.extractTimerMs = 0;
    this.raidStartTime = this.time.now;
    this.enemies = [];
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

    if (customMap) {
      this.loadCustomMap(customMap);
    } else {
      this.playerSpawn = {
        x: Phaser.Math.Between(180, 320),
        y: Phaser.Math.Between(1650, WORLD_H - 1650),
      };
      this.reserveRect(this.playerSpawn.x, this.playerSpawn.y, 360, 360);

      this.roadY1 = Phaser.Math.Between(20, 24) * 64;
      this.roadY2 = Phaser.Math.Between(44, 48) * 64;
      this.roadX1 = Phaser.Math.Between(30, 35) * 64;
      this.roadX2 = Phaser.Math.Between(66, 72) * 64;

      this.physics.world.setBounds(0, 0, WORLD_W, WORLD_H);
      this.createExtractionZones();
      this.buildWastelandTerrain();

      // Layered Paper-Doll Player Rig (must exist before createMapLayout adds colliders)
      this.playerRig = new CharacterRig(this, this.playerSpawn.x, this.playerSpawn.y, this.loadout);
      this.createHeadAmmoWidgets();
      this.createMapLayout();
      this.pathfinder = new GridPathfinder(WORLD_W, WORLD_H, 64);
      this.pathfinder.buildFromObstacles(this.obstacles);
    }

    this.playerBullets = this.physics.add.group({ maxSize: 80 });
    this.enemyBullets = this.physics.add.group({ maxSize: 80 });

    if (customMap) {
      for (const g of this.pendingCompoundGuards) {
        this.spawnEnemy(g.x, g.y, g.rank);
      }
    } else {
      this.spawnEnemies();
    }

    this.physics.add.collider(this.playerRig, this.obstacles);
    this.physics.add.collider(this.playerRig, this.lowObstacles);
    this.physics.add.collider(this.playerBullets, this.obstacles, (bulletObj, obstacleObj) => {
      this.handleBulletHitObstacle(bulletObj as Bullet, obstacleObj as Phaser.Physics.Arcade.Image);
    });
    this.physics.add.collider(this.enemyBullets, this.obstacles, (bulletObj, obstacleObj) => {
      this.handleBulletHitObstacle(bulletObj as Bullet, obstacleObj as Phaser.Physics.Arcade.Image);
    });

    const mapW = customMap ? customMap.cols * customMap.tileSize : WORLD_W;
    const mapH = customMap ? customMap.rows * customMap.tileSize : WORLD_H;
    this.cameras.main.setBounds(0, 0, mapW, mapH);
    this.cameras.main.startFollow(this.playerRig, true, 0.12, 0.12);
    this.cameras.main.setZoom(0.8);

    if (this.input.keyboard) {
      this.keys = this.input.keyboard.addKeys('W,A,S,D,R,E,TAB,SHIFT,ONE,TWO,FOUR,FIVE') as typeof this.keys;
      this.input.keyboard.addCapture([Phaser.Input.Keyboard.KeyCodes.TAB]);
    }
    this.input.mouse?.disableContextMenu();

    this.bindEvents();
    this.syncHud();
    this.updateHeadAmmoUi();
    eventBus.emit('raid:ready', undefined);
  }

  private createHeadAmmoWidgets(): void {
    this.headReloadRing = this.add.graphics().setDepth(9350);
    this.headAmmoText = this.add
      .text(this.playerSpawn.x, this.playerSpawn.y - 58, '', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#f3c64f',
        backgroundColor: '#0c1014bb',
        padding: { x: 5, y: 2 },
        stroke: '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(9351);
  }

  private loadCustomMap(doc: MapDocument): void {
    const mapW = doc.cols * doc.tileSize;
    const mapH = doc.rows * doc.tileSize;
    const ts = doc.tileSize;
    this.navGrid = new NavGrid(mapW, mapH, 32);
    this.physics.world.setBounds(0, 0, mapW, mapH);

    // 1. Ground tiles
    for (let r = 0; r < doc.rows; r++) {
      for (let c = 0; c < doc.cols; c++) {
        const key = doc.ground[r * doc.cols + c] || 'tile_wasteland_dirt';
        const imgKey = this.textures.exists(key) ? key : 'tile_wasteland_dirt';
        this.add.image(c * ts + ts / 2, r * ts + ts / 2, imgKey).setDisplaySize(ts, ts).setDepth(-100);
      }
    }

    // 2. Player spawn
    const pSp = doc.spawns.find((s) => s.kind === 'player_spawn');
    this.playerSpawn = pSp ? { x: pSp.x, y: pSp.y } : { x: 256, y: Math.round(mapH / 2) };
    this.playerRig = new CharacterRig(this, this.playerSpawn.x, this.playerSpawn.y, this.loadout);
    this.createHeadAmmoWidgets();

    // 3. Extraction zones
    this.extractZones = doc.extracts.map((e) => ({ x: e.x, y: e.y, radius: e.radius, label: e.label }));
    for (const zone of this.extractZones) {
      const circle = this.add.circle(zone.x, zone.y, zone.radius, 0x2ecc71, 0.18).setDepth(-50);
      this.add.circle(zone.x, zone.y, zone.radius, 0x2ecc71, 0).setStrokeStyle(3, 0x2ecc71, 0.8).setDepth(-49);
      this.add
        .text(zone.x, zone.y - zone.radius - 16, `EXFIL // ${zone.label}`, {
          fontFamily: 'monospace',
          fontSize: '13px',
          color: '#5ef29d',
          backgroundColor: '#0b1410cc',
          padding: { x: 6, y: 3 },
        })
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

    // 5. Props
    for (const p of doc.props) {
      if (!this.textures.exists(p.key)) continue;
      if (p.isGround) {
        this.addGroundProp(p.x, p.y, p.key);
      } else {
        this.addObstacleProp(p.x, p.y, p.key, p.hitboxW || undefined, p.hitboxH || undefined);
        if (!p.isLowCover && p.hitboxW > 0 && p.hitboxH > 0) {
          this.navGrid.markBlockedRect(p.x - p.hitboxW / 2, p.y - p.hitboxH / 2, p.x + p.hitboxW / 2, p.y + p.hitboxH / 2);
        }
      }
    }

    // 6. Containers
    doc.containers.forEach((c, idx) => {
      const sprite = this.physics.add.staticImage(c.x, c.y, `container_${c.kind}`);
      sprite.setDepth(c.y);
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
    for (const s of doc.spawns) {
      if (s.kind !== 'player_spawn') {
        this.pendingCompoundGuards.push({ x: s.x, y: s.y, rank: s.kind });
      }
    }

    this.pathfinder = new GridPathfinder(mapW, mapH, 64);
    this.pathfinder.buildFromObstacles(this.obstacles);
  }

  private updateHeadAmmoUi(): void {
    if (!this.headAmmoText || !this.headReloadRing || !this.playerRig) return;

    const hx = this.playerRig.x;
    const hy = this.playerRig.y - 58;
    const ballistics = !this.usingKnife ? this.getActiveWeaponBallistics() : null;

    if (!ballistics) {
      this.headAmmoText.setVisible(false);
      this.headReloadRing.clear();
      return;
    }

    this.headAmmoText.setVisible(true);
    this.headAmmoText.setPosition(hx, hy);

    if (ballistics.infiniteAmmo) {
      if (this.lastHeadAmmoStr !== '∞') {
        this.lastHeadAmmoStr = '∞';
        this.headAmmoText.setText('∞');
      }
      if (this.lastHeadAmmoColor !== '#5ef29d') {
        this.lastHeadAmmoColor = '#5ef29d';
        this.headAmmoText.setColor('#5ef29d');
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
      if (this.lastHeadAmmoColor !== '#ff9f40') {
        this.lastHeadAmmoColor = '#ff9f40';
        this.headAmmoText.setColor('#ff9f40');
      }

      const rx = hx;
      const ry = hy - 22;
      const radius = 10;
      this.headReloadRing.clear();
      this.headReloadRing.lineStyle(3, 0x101418, 0.92);
      this.headReloadRing.strokeCircle(rx, ry, radius);
      this.headReloadRing.lineStyle(3, 0xff8c1a, 1);
      this.headReloadRing.beginPath();
      this.headReloadRing.arc(
        rx,
        ry,
        radius,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * progress,
        false
      );
      this.headReloadRing.strokePath();
    } else {
      this.headReloadRing.clear();
      const col = this.ammoInMag === 0 ? '#ff4d4f' : '#ff9f40';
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
    const bKey = getItemDef(weaponId).weaponStats?.ballisticsKey ?? 'pistol';
    const base = WEAPON_BALLISTICS[bKey] ?? WEAPON_BALLISTICS.pistol;
    return applyUpgradesToBallistics(
      bKey,
      base,
      this.loadout.weaponUpgrade,
      this.loadout.weaponAffixes
    );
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
        .text(zone.x, zone.y - zone.radius - 16, `EXFIL // ${zone.label}`, {
          fontFamily: 'monospace',
          fontSize: '13px',
          color: '#5ef29d',
          backgroundColor: '#0b1410cc',
          padding: { x: 6, y: 3 },
        })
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
      this.add.image(0, 0, texKey).setOrigin(0, 0).setDepth(5);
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

  private setDoorOpen(door: WorldDoor, open: boolean): void {
    if (door.isOpen === open) return;
    door.isOpen = open;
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

  private addWallRect(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    doorSide: 'left' | 'right' | 'top' | 'bottom',
    doorKind: 'wood' | 'iron' = 'wood',
    wallMaterial: 1 | 2 | 3 = 1
  ): void {
    const ts = 64;
    const cols = this.randomWallCols;
    const rows = this.randomWallRows;
    const gx1 = Math.max(0, Math.min(cols - 1, Math.floor(x1 / ts)));
    const gy1 = Math.max(0, Math.min(rows - 1, Math.floor(y1 / ts)));
    const gx2 = Math.max(gx1 + 2, Math.min(cols - 1, Math.floor(x2 / ts)));
    const gy2 = Math.max(gy1 + 2, Math.min(rows - 1, Math.floor(y2 / ts)));

    const setWall = (gx: number, gy: number, val: number) => {
      if (gx >= 0 && gy >= 0 && gx < cols && gy < rows) {
        this.randomWallGrid[gy * cols + gx] = val;
      }
    };

    for (let gx = gx1; gx <= gx2; gx++) {
      setWall(gx, gy1, wallMaterial);
      setWall(gx, gy2, wallMaterial);
    }
    for (let gy = gy1; gy <= gy2; gy++) {
      setWall(gx1, gy, wallMaterial);
      setWall(gx2, gy, wallMaterial);
    }

    // Carve 2-tile wide doorway and place interactive door
    const midX = Math.floor((gx1 + gx2) / 2);
    const midY = Math.floor((gy1 + gy2) / 2);
    let doorX = (midX + 1) * ts;
    let doorY = (midY + 1) * ts;
    let orient: 'h' | 'v' = 'h';

    if (doorSide === 'top') {
      setWall(midX, gy1, 0);
      setWall(midX + 1, gy1, 0);
      doorX = (midX + 1) * ts;
      doorY = (gy1 + 0.5) * ts;
      orient = 'h';
    } else if (doorSide === 'bottom') {
      setWall(midX, gy2, 0);
      setWall(midX + 1, gy2, 0);
      doorX = (midX + 1) * ts;
      doorY = (gy2 + 0.5) * ts;
      orient = 'h';
    } else if (doorSide === 'left') {
      setWall(gx1, midY, 0);
      setWall(gx1, midY + 1, 0);
      doorX = (gx1 + 0.5) * ts;
      doorY = (midY + 1) * ts;
      orient = 'v';
    } else {
      setWall(gx2, midY, 0);
      setWall(gx2, midY + 1, 0);
      doorX = (gx2 + 0.5) * ts;
      doorY = (midY + 1) * ts;
      orient = 'v';
    }

    this.spawnDoor(doorX, doorY, doorKind, orient, false);
    this.navGrid.markDoorClearance(doorX, doorY, doorSide, 128, 96);
  }

  private addInteriorWall(
    orientation: 'h' | 'v',
    fixedCoord: number,
    start: number,
    end: number,
    doorCoord: number,
    doorKind: 'wood' | 'iron' = 'wood'
  ): void {
    const ts = 64;
    const cols = this.randomWallCols;
    const rows = this.randomWallRows;
    const setWall = (gx: number, gy: number, val: number) => {
      if (gx >= 0 && gy >= 0 && gx < cols && gy < rows) {
        this.randomWallGrid[gy * cols + gx] = val;
      }
    };

    if (orientation === 'h') {
      const gy = Math.max(0, Math.min(rows - 1, Math.floor(fixedCoord / ts)));
      const gx1 = Math.max(0, Math.min(cols - 1, Math.floor(start / ts)));
      const gx2 = Math.max(0, Math.min(cols - 1, Math.floor(end / ts)));
      const doorGx = Math.max(gx1 + 1, Math.min(gx2 - 1, Math.floor(doorCoord / ts)));
      for (let gx = gx1; gx <= gx2; gx++) setWall(gx, gy, 1);
      setWall(doorGx, gy, 0);
      setWall(doorGx + 1, gy, 0);
      const dx = (doorGx + 1) * ts;
      const dy = (gy + 0.5) * ts;
      this.spawnDoor(dx, dy, doorKind, 'h', false);
      this.navGrid.markDoorClearance(dx, dy, 'top', 128, 80);
    } else {
      const gx = Math.max(0, Math.min(cols - 1, Math.floor(fixedCoord / ts)));
      const gy1 = Math.max(0, Math.min(rows - 1, Math.floor(start / ts)));
      const gy2 = Math.max(0, Math.min(rows - 1, Math.floor(end / ts)));
      const doorGy = Math.max(gy1 + 1, Math.min(gy2 - 1, Math.floor(doorCoord / ts)));
      for (let gy = gy1; gy <= gy2; gy++) setWall(gx, gy, 1);
      setWall(gx, doorGy, 0);
      setWall(gx, doorGy + 1, 0);
      const dx = (gx + 0.5) * ts;
      const dy = (doorGy + 1) * ts;
      this.spawnDoor(dx, dy, doorKind, 'v', false);
      this.navGrid.markDoorClearance(dx, dy, 'left', 128, 80);
    }
  }

  private buildWastelandTerrain(): void {
    // Base layer: weathered wasteland dirt across 6400x4400
    this.add.tileSprite(WORLD_W / 2, WORLD_H / 2, WORLD_W, WORLD_H, 'tile_wasteland_dirt').setDepth(-100);

    // Organic grass, gravel & dry-dirt patches across the valley
    const patchKeys = ['tile_dirt_grass', 'tile_wasteland_grass', 'tile_dirt_gravel', 'tile_wasteland_dirt_dry'];
    for (let i = 0; i < 36; i++) {
      const pw = Phaser.Math.Between(5, 12) * 64;
      const ph = Phaser.Math.Between(4, 9) * 64;
      const px = Phaser.Math.Between(192, WORLD_W - 192);
      const py = Phaser.Math.Between(192, WORLD_H - 192);
      const key = patchKeys[Phaser.Math.Between(0, patchKeys.length - 1)];
      this.add.tileSprite(px, py, pw, ph, key).setDepth(-99);
    }

    // 2x2 Logical Highway Grid (2 East-West highways + 2 North-South spur roads)
    for (const ry of [this.roadY1, this.roadY2]) {
      this.add.tileSprite(WORLD_W / 2, ry, WORLD_W, 128, 'tile_asphalt').setDepth(-96);
      this.add.tileSprite(WORLD_W / 2, ry - 80, WORLD_W, 32, 'tile_curb_dirt').setDepth(-96);
      this.add.tileSprite(WORLD_W / 2, ry + 80, WORLD_W, 32, 'tile_sidewalk_curb').setDepth(-96);
      this.add.tileSprite(WORLD_W / 2, ry, WORLD_W, 64, 'tile_asphalt_line_h').setDepth(-95);
      this.reserveRect(WORLD_W / 2, ry, WORLD_W, 200);
      for (const cx of [960, this.roadX1 - 224, 3200, this.roadX2 + 224, 5440]) {
        this.add.image(cx, ry - 32, 'tile_asphalt_crosswalk').setDepth(-94);
        this.add.image(cx, ry + 32, 'tile_asphalt_crosswalk').setDepth(-94);
      }
    }

    for (const rx of [this.roadX1, this.roadX2]) {
      this.add.tileSprite(rx, WORLD_H / 2, 128, WORLD_H, 'tile_asphalt').setDepth(-96);
      this.add.tileSprite(rx, WORLD_H / 2, 64, WORLD_H, 'tile_asphalt_line_v').setDepth(-95);
      this.reserveRect(rx, WORLD_H / 2, 200, WORLD_H);
      for (const ry of [this.roadY1, this.roadY2]) {
        this.add.tileSprite(rx, ry, 128, 128, 'tile_asphalt').setDepth(-95);
      }
    }

    // Concrete pads under extraction zones
    for (const zone of this.extractZones) {
      this.add.tileSprite(zone.x, zone.y, 340, 300, 'tile_concrete_cracked').setDepth(-97);
    }

    // Ground decals on roads & concrete
    const decalKeys = ['tile_decal_oil', 'tile_decal_puddle', 'tile_decal_manhole', 'tile_decal_rubble'];
    for (let i = 0; i < 36; i++) {
      const dx = Phaser.Math.Between(160, WORLD_W - 160);
      const dy = Phaser.Math.Between(160, WORLD_H - 160);
      const key = decalKeys[Phaser.Math.Between(0, decalKeys.length - 1)];
      this.add.image(dx, dy, key).setDepth(-90).setAlpha(0.8);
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
    img.setDepth(y);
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
    return img;
  }

  private addGroundProp(x: number, y: number, key: string, depth = -85): Phaser.GameObjects.Image {
    return this.add.image(x, y, key).setDepth(depth);
  }

  private tryPlaceObstacle(
    x: number,
    y: number,
    key: string,
    hitboxW: number,
    hitboxH: number,
    pad = 18
  ): boolean {
    if (!this.isAreaFree(x, y, hitboxW, hitboxH, pad)) return false;
    if (!this.navGrid.isDoorClear(x, y, hitboxW, hitboxH, pad)) return false;
    this.addObstacleProp(x, y, key, hitboxW, hitboxH);
    this.reserveRect(x, y, hitboxW, hitboxH);
    if (!LOW_COVER_KEYS.has(key)) {
      this.navGrid.markBlockedRect(x - hitboxW / 2, y - hitboxH / 2, x + hitboxW / 2, y + hitboxH / 2);
    }
    return true;
  }

  private addBuildingWing(
    cx: number,
    cy: number,
    bw: number,
    bh: number,
    doorSide: 'left' | 'right' | 'top' | 'bottom',
    floorKey: string,
    padKey: string,
    hasHazard = false,
    doorKind: 'wood' | 'iron' = 'wood',
    wallMaterial: 1 | 2 | 3 = 1
  ): { x1: number; y1: number; x2: number; y2: number } {
    const x1 = Math.round((cx - bw / 2) / 64) * 64;
    const y1 = Math.round((cy - bh / 2) / 64) * 64;
    const gw = Math.max(4, Math.round(bw / 64));
    const gh = Math.max(4, Math.round(bh / 64));
    const x2 = x1 + gw * 64;
    const y2 = y1 + gh * 64;
    const acx = (x1 + x2) / 2;
    const acy = (y1 + y2) / 2;
    this.add.tileSprite(acx, acy, gw * 64 + 140, gh * 64 + 140, padKey).setDepth(-97);
    this.add.tileSprite(acx, acy, gw * 64, gh * 64, floorKey).setDepth(-94);
    if (hasHazard) {
      this.add.tileSprite(acx, y1 + 38, gw * 64 - 32, 42, 'tile_warehouse_hazard').setDepth(-93);
    }
    this.addWallRect(x1, y1, x2 - 64, y2 - 64, doorSide, doorKind, wallMaterial);
    this.buildingRooms.push({ x1, y1, x2, y2, doorSide });
    return { x1, y1, x2, y2 };
  }

  private createCompound(
    cx: number,
    cy: number,
    kind: 'logistics_hub' | 'tech_campus' | 'military_fortress' | 'industrial_factory' | 'ruined_block' | 'checkpoint',
    lootSpots: { x: number; y: number; name: string; kind: ContainerKind }[]
  ): void {
    const doorToRoad: 'left' | 'right' | 'top' | 'bottom' =
      Math.abs(cy - this.roadY1) < Math.abs(cy - this.roadY2)
        ? cy < this.roadY1
          ? 'bottom'
          : 'top'
        : cy < this.roadY2
          ? 'bottom'
          : 'top';

    if (kind === 'checkpoint') {
      this.add.tileSprite(cx, cy, 520, 340, 'tile_concrete_cracked').setDepth(-97);
      this.reserveRect(cx, cy, 540, 360);
      this.tryPlaceObstacle(cx - 150, cy - 95, 'prop_barrier_hazard', 96, 28, 6);
      this.tryPlaceObstacle(cx + 150, cy - 95, 'prop_barrier_concrete', 92, 26, 6);
      this.tryPlaceObstacle(cx - 140, cy + 95, 'prop_sandbag_h', 96, 24, 6);
      this.tryPlaceObstacle(cx + 120, cy + 85, 'prop_car_sedan_h', 152, 38, 6);
      this.tryPlaceObstacle(cx - 30, cy - 10, 'prop_barrel_red', 32, 24, 6);
      this.tryPlaceObstacle(cx + 10, cy - 10, 'prop_barrel_green', 32, 24, 6);
      this.tryPlaceObstacle(cx + 210, cy - 15, 'prop_barbed_wire', 106, 24, 6);
      this.tryPlaceObstacle(cx - 210, cy - 15, 'prop_hedgehog', 48, 32, 6);
      lootSpots.push({ x: cx - 60, y: cy + 55, name: '哨卡铁皮柜', kind: 'locker_cabinet' });
      lootSpots.push({ x: cx + 65, y: cy - 85, name: '哨卡垃圾袋', kind: 'trash_bag' });
      lootSpots.push({ x: cx + 25, y: cy + 95, name: '哨卡补给箱', kind: 'parcel_box' });
      this.pendingCompoundGuards.push(
        { x: cx - 80, y: cy, rank: 'scavenger' },
        { x: cx + 80, y: cy + 20, rank: 'scavenger' },
        { x: cx, y: cy - 55, rank: 'militia_pipe' }
      );
      return;
    }

    if (kind === 'logistics_hub') {
      this.reserveRect(cx, cy, 1180, 760);
      const main = this.addBuildingWing(cx - 100, cy, 640, 448, doorToRoad, 'tile_warehouse_floor', 'tile_concrete_cracked', true);
      this.addInteriorWall('v', cx, main.y1, main.y2, cy);
      // Keep >= 84px clear alley between main wall and annex doorway (avoid blocked entrance)
      const annex = this.addBuildingWing(main.x2 + 240, cy + 80, 256, 256, 'left', 'tile_office_floor', 'tile_concrete_weathered', false, 'wood', 2);
      this.addObstacleProp(main.x2 + 240, main.y1 + 52, 'prop_truck_military', 226, 62);
      this.addObstacleProp(main.x1 - 76, cy - 60, 'prop_pallet_crates', 74, 38);
      this.addObstacleProp(main.x1 - 76, cy + 40, 'prop_pallet_crates', 74, 38);
      this.addObstacleProp(main.x1 - 70, cy + 125, 'prop_barrel_rust_blue', 32, 24);
      this.addObstacleProp(main.x1 - 35, cy + 130, 'prop_barrel_rust_green', 32, 24);
      this.addGroundProp(annex.x1 - 55, annex.y2 + 45, 'prop_tarp_roll');
      this.addGroundProp(main.x1 - 120, cy + 100, 'prop_tire');
      lootSpots.push({ x: main.x1 + 90, y: cy - 80, name: '物流大厅补给箱', kind: 'military_crate' });
      lootSpots.push({ x: main.x1 + 140, y: cy + 110, name: '物流快递箱', kind: 'parcel_box' });
      lootSpots.push({ x: main.x2 - 90, y: cy - 90, name: '仓储区军用箱', kind: 'military_crate' });
      lootSpots.push({ x: annex.x1 + 110, y: annex.y1 + 100, name: '调度室铁皮柜', kind: 'locker_cabinet' });
      this.pendingCompoundGuards.push(
        { x: main.x1 + 120, y: cy, rank: 'scavenger' },
        { x: main.x2 - 110, y: cy + 40, rank: 'mercenary' },
        { x: main.x2 + 100, y: cy - 20, rank: 'militia_bat' },
        { x: main.x1 - 95, y: cy - 130, rank: 'scavenger' }
      );
    } else if (kind === 'tech_campus') {
      this.reserveRect(cx, cy, 1020, 820);
      const main = this.addBuildingWing(cx, cy - 40, 640, 512, doorToRoad, 'tile_office_floor', 'tile_concrete_weathered', false, 'iron');
      this.addInteriorWall('v', cx - 40, main.y1, main.y2, cy - 40);
      this.addInteriorWall('h', cy - 40, cx - 40, main.x2, cx + 140);
      this.addObstacleProp(cx - 150, main.y2 + 64, 'prop_planter', 162, 32);
      this.addObstacleProp(cx + 150, main.y2 + 64, 'prop_planter', 162, 32);
      this.addObstacleProp(main.x1 - 90, cy - 40, 'prop_car_sedan_v', 78, 76);
      this.addObstacleProp(main.x2 + 96, cy + 40, 'prop_car_sedan_h', 152, 38);
      this.addObstacleProp(main.x2 + 80, cy - 90, 'prop_barrier_concrete', 92, 26);
      lootSpots.push({ x: main.x1 + 100, y: main.y1 + 90, name: '科技楼前台快递箱', kind: 'parcel_box' });
      lootSpots.push({ x: main.x2 - 90, y: main.y1 + 90, name: '机房档案铁皮柜', kind: 'locker_cabinet' });
      lootSpots.push({ x: main.x2 - 90, y: main.y2 - 90, name: '总监室加密保险箱', kind: 'high_tier_safe' });
      lootSpots.push({ x: main.x1 + 110, y: main.y2 - 90, name: '办公区铁皮柜', kind: 'locker_cabinet' });
      this.pendingCompoundGuards.push(
        { x: main.x1 + 140, y: cy - 40, rank: 'scavenger' },
        { x: cx + 120, y: main.y1 + 120, rank: 'mercenary' },
        { x: cx + 120, y: main.y2 - 120, rank: 'mercenary' },
        { x: cx, y: main.y2 + 110, rank: 'militia_pipe' }
      );
    } else if (kind === 'military_fortress') {
      this.reserveRect(cx, cy, 1220, 860);
      const bunker = this.addBuildingWing(cx - 80, cy, 576, 512, doorToRoad, 'tile_metal_grate', 'tile_concrete_dark', false, 'iron', 3);
      this.addInteriorWall('v', cx - 80, bunker.y1, bunker.y2, cy, 'iron');
      this.addInteriorWall('h', cy, bunker.x1, cx - 80, bunker.x1 + 140, 'iron');
      // Keep >= 84px clear alley between bunker wall and guardhouse doorway
      const guardhouse = this.addBuildingWing(bunker.x2 + 240, cy - 60, 256, 256, 'left', 'tile_warehouse_floor', 'tile_concrete_dark', false, 'iron', 3);
      this.addObstacleProp(bunker.x1 - 80, bunker.y1 - 40, 'prop_sandbag_corner', 84, 38);
      this.addObstacleProp(bunker.x2 + 330, bunker.y2 + 40, 'prop_sandbag_corner', 84, 38);
      this.addObstacleProp(cx - 80, bunker.y1 - 76, 'prop_barbed_wire', 106, 24);
      this.addObstacleProp(cx + 80, bunker.y1 - 76, 'prop_barbed_wire', 106, 24);
      this.addObstacleProp(bunker.x1 - 80, cy + 70, 'prop_hedgehog', 48, 32);
      this.addObstacleProp(bunker.x1 - 80, cy - 20, 'prop_barrel_red', 32, 24);
      this.addObstacleProp(guardhouse.x1 + 128, guardhouse.y2 + 100, 'prop_truck_military', 226, 62);
      this.addObstacleProp(bunker.x2 + 70, bunker.y2 - 20, 'prop_barrel_red', 32, 24);
      lootSpots.push({ x: bunker.x1 + 90, y: bunker.y1 + 90, name: '要塞军械箱', kind: 'military_crate' });
      lootSpots.push({ x: bunker.x1 + 90, y: bunker.y2 - 90, name: '作战室保险箱', kind: 'high_tier_safe' });
      lootSpots.push({ x: bunker.x2 - 90, y: cy - 80, name: '首领核心保险箱', kind: 'high_tier_safe' });
      lootSpots.push({ x: bunker.x2 - 90, y: cy + 90, name: '弹药库军用箱', kind: 'military_crate' });
      lootSpots.push({ x: guardhouse.x1 + 110, y: guardhouse.y1 + 110, name: '哨塔铁皮柜', kind: 'locker_cabinet' });
      this.pendingCompoundGuards.push(
        { x: bunker.x2 - 140, y: cy, rank: 'boss' },
        { x: bunker.x1 + 130, y: cy - 110, rank: 'mercenary' },
        { x: bunker.x1 + 130, y: cy + 110, rank: 'mercenary' },
        { x: guardhouse.x1 + 100, y: guardhouse.y2 + 40, rank: 'mercenary' }
      );
    } else if (kind === 'industrial_factory') {
      this.reserveRect(cx, cy, 1060, 760);
      const plant = this.addBuildingWing(cx, cy, 704, 448, doorToRoad, 'tile_warehouse_floor', 'tile_concrete_cracked', true);
      this.addInteriorWall('v', cx - 110, plant.y1, plant.y2, cy);
      this.addInteriorWall('v', cx + 110, plant.y1, plant.y2, cy);
      this.addObstacleProp(plant.x1 - 80, cy - 50, 'prop_pallet_crates', 74, 38);
      this.addObstacleProp(plant.x2 + 80, cy + 50, 'prop_pallet_crates', 74, 38);
      this.addObstacleProp(plant.x2 + 84, cy - 60, 'prop_barrel_rust_blue', 32, 24);
      this.addObstacleProp(plant.x2 + 120, cy - 55, 'prop_barrel_red', 32, 24);
      this.addObstacleProp(cx - 190, plant.y2 + 86, 'prop_car_sedan_h', 152, 38);
      this.addGroundProp(plant.x1 - 75, cy + 65, 'prop_tarp_roll');
      this.addGroundProp(cx - 160, plant.y2 + 70, 'prop_tire');
      lootSpots.push({ x: plant.x1 + 95, y: cy - 70, name: '一车间补给箱', kind: 'military_crate' });
      lootSpots.push({ x: cx, y: cy + 80, name: '主厂房快递箱', kind: 'parcel_box' });
      lootSpots.push({ x: plant.x2 - 95, y: cy - 80, name: '三车间铁皮柜', kind: 'locker_cabinet' });
      lootSpots.push({ x: plant.x2 - 95, y: cy + 90, name: '厂长室保险箱', kind: 'high_tier_safe' });
      this.pendingCompoundGuards.push(
        { x: plant.x1 + 90, y: cy + 80, rank: 'scavenger' },
        { x: cx, y: cy - 70, rank: 'militia_pipe' },
        { x: plant.x2 - 90, y: cy, rank: 'mercenary' },
        { x: cx + 160, y: plant.y2 + 95, rank: 'scavenger' }
      );
    } else {
      this.reserveRect(cx, cy, 1020, 820);
      const r1 = this.addBuildingWing(cx - 210, cy - 110, 256, 256, 'right', 'tile_concrete_dark', 'tile_concrete_cracked', false, 'wood', 2);
      const r2 = this.addBuildingWing(cx + 180, cy - 90, 320, 256, 'left', 'tile_concrete_weathered', 'tile_concrete_cracked', false, 'wood', 1);
      const r3 = this.addBuildingWing(cx, cy + 210, 320, 192, 'top', 'tile_concrete_dark', 'tile_concrete_cracked', false, 'wood', 2);
      this.addObstacleProp(cx - 210, cy + 120, 'prop_barrier_cloth', 92, 28);
      this.addObstacleProp(cx + 220, cy + 150, 'prop_car_sedan_h', 152, 38);
      this.addObstacleProp(cx - 220, cy + 190, 'prop_barrel_tipped', 34, 24);
      this.addGroundProp(r1.x2 + 45, cy - 20, 'prop_rubble_bricks');
      this.addGroundProp(r2.x1 - 45, cy + 40, 'prop_rubble_mixed');
      this.addGroundProp(r3.x1 - 65, r3.y1 + 40, 'prop_planks');
      lootSpots.push({ x: r1.x1 + 100, y: r1.y1 + 100, name: '西楼废墟快递箱', kind: 'parcel_box' });
      lootSpots.push({ x: r2.x1 + 140, y: r2.y1 + 100, name: '东楼铁皮柜', kind: 'locker_cabinet' });
      lootSpots.push({ x: r3.x1 + 140, y: r3.y1 + 90, name: '南楼军用补给箱', kind: 'military_crate' });
      lootSpots.push({ x: cx - 30, y: cy + 10, name: '巷口垃圾袋', kind: 'trash_bag' });
      this.pendingCompoundGuards.push(
        { x: cx - 20, y: cy - 30, rank: 'scavenger' },
        { x: r2.x1 + 100, y: cy - 90, rank: 'militia_bat' },
        { x: r3.x1 + 100, y: r3.y1 + 60, rank: 'scavenger' }
      );
    }
  }

  private createMapLayout(): void {
    const lootSpots: { x: number; y: number; name: string; kind: ContainerKind }[] = [];

    // 3x3 Logical Sectors across 6400x4400 (separated by 2 EW + 2 NS highways)
    const sectors: { xRange: [number, number]; yRange: [number, number] }[] = [
      { xRange: [760, this.roadX1 - 560], yRange: [500, this.roadY1 - 460] },
      { xRange: [this.roadX1 + 580, this.roadX2 - 580], yRange: [500, this.roadY1 - 460] },
      { xRange: [this.roadX2 + 580, WORLD_W - 640], yRange: [500, this.roadY1 - 460] },
      { xRange: [860, this.roadX1 - 560], yRange: [this.roadY1 + 480, this.roadY2 - 480] },
      { xRange: [this.roadX1 + 580, this.roadX2 - 580], yRange: [this.roadY1 + 480, this.roadY2 - 480] },
      { xRange: [this.roadX2 + 580, WORLD_W - 640], yRange: [this.roadY1 + 480, this.roadY2 - 480] },
      { xRange: [760, this.roadX1 - 560], yRange: [this.roadY2 + 480, WORLD_H - 500] },
      { xRange: [this.roadX1 + 580, this.roadX2 - 580], yRange: [this.roadY2 + 480, WORLD_H - 500] },
      { xRange: [this.roadX2 + 580, WORLD_W - 640], yRange: [this.roadY2 + 480, WORLD_H - 500] },
    ];

    const eastIndices = [2, 5, 8];
    const bossSector = eastIndices[Phaser.Math.Between(0, eastIndices.length - 1)];
    const otherBlueprints: ('logistics_hub' | 'tech_campus' | 'industrial_factory' | 'ruined_block' | 'checkpoint')[] = [
      'logistics_hub',
      'tech_campus',
      'industrial_factory',
      'ruined_block',
      'logistics_hub',
      'tech_campus',
      'checkpoint',
      'ruined_block',
    ];
    Phaser.Utils.Array.Shuffle(otherBlueprints);

    let bpCursor = 0;
    for (let s = 0; s < sectors.length; s++) {
      const sec = sectors[s];
      const kind = s === bossSector ? 'military_fortress' : otherBlueprints[bpCursor++];
      const cx = Phaser.Math.Between(sec.xRange[0], sec.xRange[1]);
      const cy = Phaser.Math.Between(sec.yRange[0], sec.yRange[1]);
      if (this.isAreaFree(cx, cy, 980, 760, 20)) {
        this.createCompound(cx, cy, kind, lootSpots);
      }
    }

    // Extraction Zone Landmarks
    for (let i = 0; i < this.extractZones.length; i++) {
      const z = this.extractZones[i];
      const offsetX = z.x > WORLD_W / 2 ? -180 : 180;
      if (i % 2 === 0) {
        this.tryPlaceObstacle(z.x + offsetX, z.y - 40, 'prop_truck_military', 226, 62, 8);
      } else {
        this.tryPlaceObstacle(z.x + offsetX, z.y + 30, 'prop_sandbag_h', 96, 24, 8);
        this.tryPlaceObstacle(z.x + offsetX, z.y - 50, 'prop_pallet_crates', 74, 38, 8);
      }
    }

    // Highway Convoy Wrecks & Roadside Checkpoints
    for (const ry of [this.roadY1, this.roadY2]) {
      for (let i = 0; i < 4; i++) {
        const vx = Phaser.Math.Between(700, WORLD_W - 700);
        const laneOffset = i % 2 === 0 ? -28 : 28;
        this.tryPlaceObstacle(
          vx,
          ry + laneOffset,
          i === 0 ? 'prop_truck_military' : 'prop_car_sedan_h',
          i === 0 ? 226 : 152,
          48,
          24
        );
      }
    }

    // Dense Wilderness Wetland & Grove Clusters (Poisson Disk Sampling for organic even spacing)
    const grovePoints = poissonDiskSample(
      220,
      220,
      WORLD_W - 220,
      WORLD_H - 220,
      320,
      40,
      (x, y) => this.isAreaFree(x, y, 170, 150, 20) && this.navGrid.isDoorClear(x, y, 140, 140, 16)
    );
    grovePoints.forEach((pt, i) => {
      const gx = pt.x;
      const gy = pt.y;
      if (i % 3 === 0) {
        this.add.image(gx, gy, 'tile_puddle_dirt').setDepth(-90).setAlpha(0.85);
        this.addGroundProp(gx + Phaser.Math.Between(-45, 45), gy - 26, 'prop_reeds');
      }
      const bush = this.add.image(gx + 36, gy + 18, 'prop_bush_dead').setDepth(gy + 18);
      this.bushes.push(bush);
      this.addGroundProp(gx - 38, gy + 24, i % 2 === 0 ? 'prop_grass_dry_a' : 'prop_grass_dry_b');
      if (i % 2 === 0) {
        this.addGroundProp(gx + 10, gy - 32, 'prop_branches');
      }
    });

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
      const sprite = this.physics.add.staticImage(spot.x, spot.y, `container_${spot.kind}`);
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

  private spawnEnemy(x: number, y: number, rank: EnemyRank, forceAffixes?: EnemyAffixId[]): void {
    if (!this.anims.exists('enemy_walk')) {
      this.anims.create({
        key: 'enemy_walk',
        frames: this.anims.generateFrameNumbers('enemy_walk_sheet', {
          frames: [1, 0, 3, 2],
        }),
        frameRate: 9,
        repeat: -1,
      });
    }
    const isMilitiaPipe = rank === 'militia_pipe';
    const isMilitiaBat = rank === 'militia_bat';
    const isMilitia = isMilitiaPipe || isMilitiaBat;
    const isSmuggler = rank === 'smuggler';
    const textureKey = isMilitiaPipe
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
          : rank === 'mercenary' && Math.random() < ENEMY_AFFIX_CONFIG.mercenaryChance
            ? rollAffixesForRole('mercenary', 1)
            : []);

    const sprite = this.physics.add.sprite(x, y, textureKey, 0);
    let baseScale = rank === 'boss' ? 0.95 : isMilitia ? 0.78 : 0.75;
    if (affixes.includes('E5')) baseScale *= 1.08; // E5 强壮：体型微幅放大
    sprite.setScale(baseScale);
    if (rank === 'mercenary') sprite.setTint(0x9bc4ff);
    if (rank === 'boss') sprite.setTint(0xffb86c);
    if (isSmuggler) sprite.setTint(0xf3c64f);
    sprite.setCollideWorldBounds(true);
    sprite.body?.setSize(38, 26);
    sprite.body?.setOffset(29, 62);
    this.physics.add.collider(sprite, this.obstacles);
    this.physics.add.collider(sprite, this.lowObstacles);

    const mCfg = RAID_COMBAT_CONFIG.militia;
    const eCfg = RAID_COMBAT_CONFIG.enemy;
    const sCfg = SMUGGLER_ENEMY_CONFIG;
    const tierMults = RAID_COMBAT_CONFIG.enemyTierMultipliers;

    let armorLevel = (
      rank === 'boss'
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

    if (affixes.includes('E4')) {
      armorLevel = Math.min(6, armorLevel + 1) as GearTier;
    }

    const mult = tierMults[armorLevel] ?? tierMults[1];

    const baseHp =
      rank === 'boss'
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
    let maxHp = Math.max(1, Math.round(baseHp * mult.hpMult));
    if (affixes.includes('E5')) {
      maxHp = Math.round(maxHp * 1.5); // E5 强壮：血量 +50%
    }

    const baseDamage =
      rank === 'boss'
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
    const damage = Math.max(1, Math.round(baseDamage * mult.damageMult));

    const penLevel =
      rank === 'boss'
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

    const baseChase = isMilitiaPipe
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
    const basePatrol = isMilitia
      ? mCfg.patrolSpeed
      : isSmuggler
        ? sCfg.patrolSpeed
        : rank === 'boss'
          ? eCfg.boss.patrolSpeed
          : rank === 'mercenary'
            ? eCfg.mercenary.patrolSpeed
            : eCfg.scavenger.patrolSpeed;
    let chaseSpeed = Math.round(baseChase * mult.speedMult);
    let patrolSpeed = Math.round(basePatrol * mult.speedMult);
    if (affixes.includes('E3')) {
      chaseSpeed = Math.round(chaseSpeed * 1.25);
      patrolSpeed = Math.round(patrolSpeed * 1.2);
    }
    if (affixes.includes('E4')) {
      chaseSpeed = Math.round(chaseSpeed * 0.88);
    }

    const attackRangePx = isMilitiaPipe
      ? mCfg.pipe.attackRangePx
      : isMilitiaBat
        ? mCfg.bat.attackRangePx
        : eCfg.attackRangePx;
    const knockbackPx = isMilitiaPipe
      ? mCfg.pipe.knockbackPx
      : isMilitiaBat
        ? mCfg.bat.knockbackPx
        : 0;

    const baseInterval =
      rank === 'boss'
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
    const fireIntervalMs = Math.max(250, Math.round(baseInterval * mult.attackIntervalMult));

    const baseArmorDur =
      rank === 'boss'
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
    let finalArmorDur = Math.round(baseArmorDur * mult.armorDurabilityMult);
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
      rank === 'boss'
        ? `💀 首领铁砧 Lv${armorLevel}`
        : rank === 'mercenary'
          ? `⌖ 精英 Lv${armorLevel}`
          : isSmuggler
            ? `💰 拾荒者 Lv${armorLevel}`
            : isMilitiaPipe
              ? `⚡ 民兵·钢管 Lv${armorLevel}`
              : isMilitiaBat
                ? `⚡ 民兵·狼牙棒 Lv${armorLevel}`
                : `⌖ 拾荒者 Lv${armorLevel}`;
    const prefix =
      affixes.length > 0
        ? `[${affixes.map((id) => ENEMY_AFFIX_DEFS[id].label).join('·')}] `
        : '';
    const labelStr = `${prefix}${rawName}`;
    const labelColor = primaryAffix
      ? primaryAffix.colorHex
      : rank === 'boss'
        ? '#ff9f40'
        : isMilitia
          ? '#ffad7a'
          : '#e2e8f0';
    const labelText = this.add
      .text(x, y - 64, labelStr, {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: labelColor,
        backgroundColor: '#0c1014bb',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5)
      .setDepth(9202);

    const magMax = isMilitia ? undefined : affixes.includes('E8') ? eCfg.magSize * 2 : eCfg.magSize;
    const reloadTimeMs = affixes.includes('E8') ? Math.round(eCfg.reloadTimeMs * 1.4) : eCfg.reloadTimeMs;

    this.enemies.push({
      sprite,
      rank,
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
      aiPhase: 'move',
      aiPhaseUntil: 0,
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

  private spawnEnemies(): void {
    // 1. Spawn logical compound guards (skip any too close to playerSpawn)
    let hasBoss = false;
    for (const g of this.pendingCompoundGuards) {
      if (Phaser.Math.Distance.Between(g.x, g.y, this.playerSpawn.x, this.playerSpawn.y) < 560) {
        continue;
      }
      this.spawnEnemy(g.x, g.y, g.rank);
      if (g.rank === 'boss') hasBoss = true;
    }

    // 2. Spawn roaming wasteland patrols across the 4800x3200 map
    const scavRange = RAID_COMBAT_CONFIG.enemy.scavenger.spawnCountRange;
    const scavCount = Phaser.Math.Between(scavRange[0], scavRange[1]);
    for (let i = 0; i < scavCount; i++) {
      const [x, y] = this.findEnemySpawn(600);
      this.spawnEnemy(x, y, 'scavenger');
    }

    // 民兵为群居单位：按群落聚堆刷新，每堆 2-6 人
    const mCfg = RAID_COMBAT_CONFIG.militia;
    const groupCount = Phaser.Math.Between(mCfg.groupCountRange[0], mCfg.groupCountRange[1]);
    for (let g = 0; g < groupCount; g++) {
      const [cx, cy] = this.findEnemySpawn(560);
      const groupSize = Phaser.Math.Between(mCfg.groupSizeRange[0], mCfg.groupSizeRange[1]);
      for (let m = 0; m < groupSize; m++) {
        let sx = cx;
        let sy = cy;
        for (let attempt = 0; attempt < 12; attempt++) {
          const ang = Phaser.Math.FloatBetween(0, Math.PI * 2);
          const rad = Phaser.Math.FloatBetween(24, mCfg.clusterRadiusPx);
          const tx = Phaser.Math.Clamp(cx + Math.cos(ang) * rad, 140, WORLD_W - 140);
          const ty = Phaser.Math.Clamp(cy + Math.sin(ang) * rad, 140, WORLD_H - 140);
          if (this.isAreaFree(tx, ty, 44, 44, 8)) {
            sx = tx;
            sy = ty;
            break;
          }
        }
        const mRank: EnemyRank = Math.random() < mCfg.pipeRatio ? 'militia_pipe' : 'militia_bat';
        const leaderAffix =
          m === 0 && Math.random() < ENEMY_AFFIX_CONFIG.militiaLeaderChance
            ? rollAffixesForRole('militia_leader', 1)
            : undefined;
        this.spawnEnemy(sx, sy, mRank, leaderAffix);
      }
    }

    const mercRange = RAID_COMBAT_CONFIG.enemy.mercenary.spawnCountRange;
    const mercCount = Phaser.Math.Between(mercRange[0], mercRange[1]);
    for (let i = 0; i < mercCount; i++) {
      const [x, y] = this.findEnemySpawn(1100);
      this.spawnEnemy(x, y, 'mercenary');
    }

    // 3. 刷新金色财宝怪「走私客」
    const smRange = SMUGGLER_ENEMY_CONFIG.spawnCountRange;
    const smCount = Phaser.Math.Between(smRange[0], smRange[1]);
    for (let i = 0; i < smCount; i++) {
      const [x, y] = this.findEnemySpawn(850);
      this.spawnEnemy(x, y, 'smuggler');
    }

    if (!hasBoss) {
      const [bx, by] = this.findEnemySpawn(1800);
      this.spawnEnemy(bx, by, 'boss');
    }
  }

  private bindEvents(): void {
    this.unbindFns.push(
      eventBus.on('inventory:toggle', (open) => {
        if (this.raidEnded || !this.sys?.isActive()) return;
        this.isPausedByUi = open;
        if (open) {
          this.hideCrosshair();
        }
      }),
      eventBus.on('player:use-med', ({ healAmount }) => {
        if (this.raidEnded || !this.sys?.isActive()) return;
        this.hp = Math.min(this.maxHp, this.hp + healAmount);
        soundEngine.playHeal();
        this.syncHud();
      }),
      eventBus.on('player:loadout-change', (nextLoadout) => {
        if (this.raidEnded || !this.sys?.isActive()) return;
        const weaponChanged = nextLoadout.weapon !== this.loadout.weapon;
        this.loadout = { ...nextLoadout };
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
          eventBus.emit('player:consume-ammo', {
            amount: 0,
            callback: (val) => {
              this.reserveAmmo = val;
            },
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
      })
    );

    const onPointerMove = (pointer: Phaser.Input.Pointer) => {
      if (this.raidEnded || this.isPausedByUi) return;
      this.emitCrosshairUpdate(pointer.x, pointer.y, pointer.rightButtonDown(), true);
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

    const body = this.playerRig.body as Phaser.Physics.Arcade.Body;

    if (Phaser.Input.Keyboard.JustDown(this.keys.TAB)) {
      this.isPausedByUi = !this.isPausedByUi;
      eventBus.emit('inventory:toggle', this.isPausedByUi);
    }

    if (this.isPausedByUi) {
      if (!this.physics.world.isPaused) {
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

    this.handleQuickKeys();
    if (this.playerBleedUntil > time && time >= this.playerBleedTickAt) {
      this.playerBleedTickAt = time + 1000;
      this.hp = Math.max(0, this.hp - 3);
      this.spawnDamageNumber(this.playerRig.x, this.playerRig.y - 12, 3, true);
      if (this.hp <= 0) {
        this.finishRaid('kia');
        return;
      }
    }
    const moving = this.handleMovement(delta, body);
    const aimAngle = this.handleAimAndShoot(time);
    this.playerRig.updateRig(time, moving, aimAngle);
    this.updateHeadAmmoUi();
    this.updateBushes();

    this.handleReload();
    this.handleInteract();
    this.updateBullets(time);
    this.updateEnemies(time);
    this.updateExtraction(time, delta);

    this.hudSyncTimer += delta;
    if (this.hudSyncTimer >= 100) {
      this.hudSyncTimer = 0;
      this.syncHud();
    }

    const pointer = this.input.activePointer;
    const isAiming = pointer.rightButtonDown();
    const movedEnough =
      Math.hypot(pointer.x - this.lastCrosshairX, pointer.y - this.lastCrosshairY) > 0.5;
    if (!this.lastCrosshairVisible || movedEnough || isAiming !== this.lastCrosshairAiming) {
      this.emitCrosshairUpdate(pointer.x, pointer.y, isAiming, true);
    }
  }

  private handleQuickKeys(): void {
    if (Phaser.Input.Keyboard.JustDown(this.keys.ONE) && this.loadout.weapon) {
      this.usingKnife = false;
      this.playerRig.setLoadout(this.loadout);
      this.syncHud();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) {
      this.usingKnife = true;
      this.playerRig.setLoadout({ ...this.loadout, weapon: null });
      this.syncHud();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.FOUR)) {
      eventBus.emit('player:quick-med', { defId: 'med_ifak' });
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.FIVE)) {
      eventBus.emit('player:quick-med', { defId: 'med_bandage' });
    }
  }

  private handleMovement(delta: number, body: Phaser.Physics.Arcade.Body): boolean {
    let vx = 0;
    let vy = 0;
    if (this.keys.A.isDown) vx -= 1;
    if (this.keys.D.isDown) vx += 1;
    if (this.keys.W.isDown) vy -= 1;
    if (this.keys.S.isDown) vy += 1;

    const moving = vx !== 0 || vy !== 0;
    const isAiming = this.input.activePointer.rightButtonDown();
    const sprinting = moving && !isAiming && this.keys.SHIFT.isDown && this.stamina > 5;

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
    const speed = baseSpeed * aimMult * concussMult * (1 - penalty);
    if (moving) {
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
    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const angle = Phaser.Math.Angle.Between(
      this.playerRig.x,
      this.playerRig.y,
      worldPoint.x,
      worldPoint.y
    );

    const isAiming = pointer.rightButtonDown();

    const leftDown = pointer.leftButtonDown();
    const justPressed = leftDown && !this.wasLeftDown;
    this.wasLeftDown = leftDown;

    if (!leftDown || this.isReloading) return angle;

    const weaponId = this.loadout.weapon;
    if (!weaponId || this.usingKnife) {
      if (time - this.lastShotAt < RAID_COMBAT_CONFIG.knifeMelee.cooldownMs) return angle;
      this.lastShotAt = time;
      this.performKnifeSlash(angle);
      return angle;
    }

    const ballistics: EffectiveWeaponBallistics =
      this.getActiveWeaponBallistics() ?? WEAPON_BALLISTICS.pistol;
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

    if (!ballistics.infiniteAmmo) {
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

    if (weaponId !== 'weapon_slingshot') {
      const mx = this.playerRig.x + Math.cos(angle) * 20;
      const my = this.playerRig.y + 1 + Math.sin(angle) * 20;
      this.spawnMuzzleFlash(mx, my, angle, weaponId);
      this.spawnShellCasing(this.playerRig.x, this.playerRig.y + 2, angle, weaponId);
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
    }

    const pxPerM = RAID_COMBAT_CONFIG.pxPerMeter;
    const speedPx = ballistics.bulletSpeedMps * RAID_COMBAT_CONFIG.bulletSpeedScale;
    const maxRangePx = ballistics.maxRangeM * pxPerM;
    const falloffStartPx = ballistics.falloffStartM * pxPerM;
    const knockbackPx = ballistics.enemyKnockbackM * 18;
    const spreadRad = isAiming ? ballistics.aimSpread : ballistics.hipSpread;
    // M1 双发扳机：25% 概率免费多射一发
    const extraDoubleShot = agg?.hasDoubleTrigger && Math.random() < 0.25 ? 1 : 0;
    const pellets = (ballistics.pelletCount ?? 1) + extraDoubleShot;
    const rawDmgPerPellet = ballistics.pelletDamage ?? ballistics.damage;
    let dmgWithAmmo = calcAmmoDamage(rawDmgPerPellet, this.ammoLevel as GearTier);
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
      let effectiveBulletTier = this.ammoLevel;
      if (agg && agg.pelletUpgradeTier > 0 && Math.random() < 0.1) {
        effectiveBulletTier = Math.max(effectiveBulletTier, agg.pelletUpgradeTier);
      }

      const pelletSpread =
        pellets > 1 ? spreadRad * Phaser.Math.FloatBetween(0.6, 1.4) : spreadRad;
      const spread = Phaser.Math.FloatBetween(-pelletSpread, pelletSpread);
      const shotAngle = angle + spread;
      const sx = this.playerRig.x + Math.cos(shotAngle) * 16;
      const sy = this.playerRig.y + 1 + Math.sin(shotAngle) * 16;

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
    for (const obj of this.obstacles.getChildren()) {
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

    const ex = sx + dx * hitDist;
    const ey = sy + dy * hitDist;
    if (hitObstacle) {
      this.applyObstacleImpact(ex, ey, angle + Math.PI, hitObstacle, damage);
    }

    // 3. 收集射线附近的所有敌人并按距离由近到远排序（实现穿透多目标）
    const hits: { enemy: EnemyEntity; dist: number }[] = [];
    for (const enemy of this.enemies) {
      const vx = enemy.sprite.x - sx;
      const vy = enemy.sprite.y - sy;
      const proj = vx * dx + vy * dy;
      if (proj < 0 || proj > hitDist) continue;
      const perp = Math.abs(vx * dy - vy * dx);
      if (perp < 28) {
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
    const inFalloffRange = traveledPx <= falloffStartPx;
    let baseDmg = !inFalloffRange ? Math.round(damage * falloffMultiplier) : damage;
    // E11 铁壁（首领专属）：300px 外远程伤害减免 25%
    if (enemy.affixes.includes('E11') && traveledPx > 300) {
      baseDmg = Math.max(1, Math.round(baseDmg * 0.75));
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
    if (affixes && affixes.hardenedPenChance > 0 && Math.random() < affixes.hardenedPenChance) {
      effectivePen = Math.min(6, effectivePen + 1);
    }

    const hit = applyDamageToArmorState(enemy.armorState, baseDmg, effectivePen as GearTier);
    enemy.hp -= hit.healthDamage;
    enemy.alertUntil = time + 5000;
    const penetrated = hit.multiplier >= 1.0 || hit.armorDamage === 0;
    if (specialEffect?.kind === 'slowOnHit') {
      enemy.slowUntil = time + specialEffect.durationMs;
      enemy.slowFactor = specialEffect.slowPercent;
    }
    // M4 冷冻盐弹
    if (affixes?.hasCryoSlow) {
      enemy.slowUntil = Math.max(enemy.slowUntil ?? 0, time + 2000);
      enemy.slowFactor = Math.max(enemy.slowFactor ?? 0, 0.22);
    }
    // M5 震荡碎甲：短暂硬直
    if (affixes?.hasArmorShock && enemy.armorState.currentDurability > 0) {
      enemy.slowUntil = Math.max(enemy.slowUntil ?? 0, time + 450);
      enemy.slowFactor = Math.max(enemy.slowFactor ?? 0, 0.65);
    }
    // M3 撕裂锯齿：3 秒流血 DOT
    if (affixes?.hasBleedDot) {
      enemy.bleedUntil = time + 3000;
      enemy.bleedTickAt = enemy.bleedTickAt ?? time + 900;
      enemy.bleedDps = 6;
    }
    // M9 爆裂引信：48px 小范围溅射 + 引爆油桶
    if (affixes?.hasExplosiveFuse) {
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
          if (other.hp <= 0) {
            const oIdx = this.enemies.indexOf(other);
            if (oIdx !== -1) this.killEnemy(oIdx);
          }
        }
      }
    }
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
      .text(x + Phaser.Math.Between(-10, 10), y - 24, `${dmg}`, {
        fontFamily: 'monospace',
        fontSize: isHeavy ? '16px' : penetrated ? '13px' : '11px',
        fontStyle: 'bold',
        color,
        stroke: '#000000',
        strokeThickness: 3,
      })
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
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      const d = Phaser.Math.Distance.Between(bx, by, enemy.sprite.x, enemy.sprite.y);
      if (d <= radius) {
        const dmg = Math.round(110 * (1 - d / (radius * 1.3)));
        enemy.hp -= dmg;
        this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y, dmg, true);
        this.spawnHitEffects(enemy.sprite.x, enemy.sprite.y, 0, true);
        if (enemy.hp <= 0) {
          this.killEnemy(i);
        }
      }
    }

    const playerDist = Phaser.Math.Distance.Between(bx, by, this.playerRig.x, this.playerRig.y);
    if (playerDist <= radius) {
      const dmg = Math.round(55 * (1 - playerDist / (radius * 1.3)));
      this.hp = Math.max(0, this.hp - dmg);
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
    // Slingshot fires silently with just a subtle dust puff (no gunpowder flame)
    if (weaponId === 'weapon_slingshot') {
      const puff = this.add.circle(x, y, 4, 0xc9b99b, 0.35).setDepth(9380);
      this.tweens.add({
        targets: puff,
        scale: 1.8,
        alpha: 0,
        duration: 180,
        onComplete: () => puff.destroy(),
      });
      return;
    }

    const isShotgun = weaponId === 'weapon_shotgun';
    const isSniper = weaponId === 'weapon_sniper' || weaponId === 'weapon_dmr';
    const isRifle =
      weaponId === 'weapon_rifle' ||
      weaponId === 'weapon_m4a1' ||
      weaponId === 'weapon_rpk' ||
      weaponId === 'weapon_ak74';

    const flashScale = isShotgun ? 2.1 : isSniper ? 1.9 : isRifle ? 1.55 : 1.15;
    const sparkCount = isShotgun ? 8 : isSniper ? 6 : isRifle ? 5 : 3;
    const glowRadius = isShotgun ? 44 : isSniper ? 40 : isRifle ? 30 : 22;

    // 1. Additive warm muzzle glow illuminating character & surroundings
    const glow = this.add
      .circle(x, y, glowRadius, isShotgun ? 0xff8c24 : isSniper ? 0xfff3b0 : 0xffbe3b, 0.34)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9378);
    this.tweens.add({
      targets: glow,
      alpha: 0,
      scale: 1.35,
      duration: isShotgun || isSniper ? 75 : 55,
      onComplete: () => glow.destroy(),
    });

    // 2. Primary directional muzzle flame
    const flash = this.add
      .image(x, y, 'muzzle_flash')
      .setRotation(angle)
      .setScale(flashScale, isShotgun ? flashScale * 1.15 : flashScale * 0.9)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9380);
    this.tweens.add({
      targets: flash,
      alpha: 0,
      scaleX: flashScale * 1.35,
      scaleY: flashScale * 0.65,
      duration: isShotgun || isSniper ? 70 : 50,
      onComplete: () => flash.destroy(),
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
    this.playerRig.triggerMeleeSlash();
    soundEngine.playKnifeSlash();
    const slash = this.add.graphics().setDepth(this.playerRig.y + 60);
    slash.lineStyle(4, 0xdff6ff, 0.9);
    slash.beginPath();
    slash.arc(this.playerRig.x, this.playerRig.y + 2, 46, angle - 0.7, angle + 0.7, false);
    slash.strokePath();
    this.time.delayedCall(110, () => slash.destroy());

    // Knife can also smash destructible wood doors & wood walls right in front of the player!
    const probeX = this.playerRig.x + Math.cos(angle) * 44;
    const probeY = this.playerRig.y + Math.sin(angle) * 44;
    for (const obs of [...this.obstacles.getChildren()]) {
      if (!obs.active) continue;
      if (obs.getData('woodDoorRef') || obs.getData('woodWallHp') !== undefined) {
        const go = obs as Phaser.GameObjects.Zone;
        if (Phaser.Math.Distance.Between(probeX, probeY, go.x, go.y) < 52) {
          this.damageDestructibleObstacle(obs, MELEE_DAMAGE);
        }
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      const dist = Phaser.Math.Distance.Between(
        this.playerRig.x,
        this.playerRig.y,
        enemy.sprite.x,
        enemy.sprite.y
      );
      if (dist <= RAID_COMBAT_CONFIG.knifeMelee.rangePx) {
        const angleToEnemy = Phaser.Math.Angle.Between(
          this.playerRig.x,
          this.playerRig.y,
          enemy.sprite.x,
          enemy.sprite.y
        );
        const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToEnemy - angle));
        if (diff <= 1.05) {
          const hit = applyDamageToArmorState(enemy.armorState, MELEE_DAMAGE, MELEE_ARMOR_PEN_TIER);
          const dmg = Math.max(1, hit.healthDamage || hit.totalHit);
          enemy.hp -= hit.healthDamage;
          enemy.alertUntil = this.time.now + 5000;
          const penetrated = hit.multiplier >= 1.0 || hit.armorDamage === 0;
          soundEngine.playHit(penetrated);
          this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y, dmg, penetrated);
          enemy.sprite.setTint(0xff6b6b);
          this.time.delayedCall(90, () => {
            if (enemy.sprite.active) {
              if (enemy.rank === 'mercenary') enemy.sprite.setTint(0x9bc4ff);
              else if (enemy.rank === 'boss') enemy.sprite.setTint(0xffb86c);
              else enemy.sprite.clearTint();
            }
          });
          if (enemy.hp <= 0) {
            this.killEnemy(i);
          }
        }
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

    // Subtle fading tracer streak for high-velocity / armor-piercing rounds
    if (penLevel >= 3 || piercing) {
      const tracerLen = piercing ? 58 : 34;
      const tracerColor = fromPlayer ? getBulletTierColor(penLevel) : 0xff7b72;
      const tx = x + Math.cos(angle) * (tracerLen / 2);
      const ty = y + Math.sin(angle) * (tracerLen / 2);
      const tracer = this.add
        .rectangle(tx, ty, tracerLen, piercing ? 2.5 : 2, tracerColor, 0.72)
        .setRotation(angle)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(y + 9);
      this.tweens.add({
        targets: tracer,
        x: x + Math.cos(angle) * (speed * 0.08 + tracerLen / 2),
        y: y + Math.sin(angle) * (speed * 0.08 + tracerLen / 2),
        alpha: 0,
        duration: 85,
        onComplete: () => tracer.destroy(),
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
    eventBus.emit('player:consume-ammo', {
      amount: 0,
      callback: (val) => {
        available = val;
      },
    });
    this.reserveAmmo = available;
    // Check reserve via store event
    if (available <= 0 && !this.jammedByCurse) {
      this.triggerDryFire(this.time.now);
      return;
    }

    const agg = effBallistics?.affixesAgg;
    let reloadMs = effBallistics?.reloadTimeMs ?? weaponStats.reloadMs;
    // M8 过载热熔：连续开火超过半个弹匣后枪管过热，换弹耗时 +40%
    if (agg?.hasOverheatMelt && this.firedSinceReload > effectiveMagSize * 0.5) {
      reloadMs = Math.round(reloadMs * 1.4);
      eventBus.emit('raid:log', { text: '枪管过热！换弹速度变慢', tone: 'warn' });
    }

    this.reloadTimer?.remove(false);
    this.isReloading = true;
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
      eventBus.emit('player:consume-ammo', {
        amount: curNeeded,
        callback: (loaded) => {
          this.ammoInMag += loaded;
          this.isReloading = false;
          this.syncHud();
        },
      });
    });
  }

  private triggerDryFire(time: number): void {
    if (time - this.lastDryFireAt < 350) return;
    this.lastDryFireAt = time;
    soundEngine.playDryFire();
    eventBus.emit('raid:log', { text: '咔哒——弹匣与备弹均已打空！', tone: 'warn' });

    const tip = this.add
      .text(this.playerRig.x, this.playerRig.y - 76, '弹匣已空', {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ff4d4f',
        backgroundColor: '#101418dd',
        padding: { x: 5, y: 2 },
        stroke: '#000000',
        strokeThickness: 2,
      })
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
    nearestCrate.data.searched = true;
    this.isPausedByUi = true;
    eventBus.emit('loot:open', nearestCrate.data);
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
          for (const enemy of [...this.enemies]) {
            if (!enemy || !enemy.sprite?.active || enemy.hp <= 0) continue;
            if (b.hitIds?.has(enemy)) continue;
            if (Phaser.Math.Distance.Between(b.x, b.y, enemy.sprite.x, enemy.sprite.y) < hitRadius) {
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
            const activeArmor =
              this.bodyArmorState && this.bodyArmorState.currentDurability > 0
                ? this.bodyArmorState
                : this.headArmorState;
            const hit = applyDamageToArmorState(activeArmor, b.damage, b.penLevel as GearTier);
            if (b.enemyArmorWearMult && b.enemyArmorWearMult > 1 && activeArmor && activeArmor.currentDurability > 0) {
              const extraWear = Math.round(hit.armorDamage * (b.enemyArmorWearMult - 1));
              activeArmor.currentDurability = Math.max(0, activeArmor.currentDurability - extraWear);
            }
            if (b.enemyConcussMs && b.enemyConcussMs > 0) {
              this.playerSlowUntil = Math.max(this.playerSlowUntil, time + b.enemyConcussMs);
            }
            const penetrated = hit.multiplier >= 1.0 || hit.armorDamage === 0;
            this.hp = Math.max(0, this.hp - hit.healthDamage);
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
    lethalInfo?: {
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
    enemy.sprite.destroy();
    enemy.hpBarBg.destroy();
    enemy.hpBarFill.destroy();
    enemy.armorBarBg.destroy();
    enemy.armorBarFill.destroy();
    enemy.labelText.destroy();
    enemy.activeBubble?.destroy();
    enemy.auraCircle?.destroy();
    this.enemies.splice(index, 1);
    this.kills += 1;

    const bag = this.physics.add.staticImage(ex, ey, 'loot_bag').setDepth(ey);
    const bodyLoot: InventoryItem[] = [];
    placeIn6x6(bodyLoot, 'loot_dogtag', 1, false);
    if (rank === 'smuggler') {
      // 金色走私客保底：必掉 1 把随机词条武器或 1 件 4~6 级大金/大红，再附带 2 件军用物资
      if (Math.random() < 0.55) {
        const smugglerWeapons = ['weapon_smg', 'weapon_rhino', 'weapon_rifle', 'weapon_m4a1', 'weapon_shotgun', 'weapon_dmr'];
        const pickW = smugglerWeapons[Phaser.Math.Between(0, smugglerWeapons.length - 1)];
        placeIn6x6(bodyLoot, pickW, 1, false);
      } else {
        const highLoot = rollContainerLoot('high_tier_safe');
        const rarePick = highLoot.find((it) => {
          const r = getItemDef(it.defId).rarity;
          return r === 'epic' || r === 'legendary' || r === 'mythic';
        }) ?? highLoot[0];
        if (rarePick) placeIn6x6(bodyLoot, rarePick.defId, rarePick.quantity, false);
      }
      for (const extra of rollContainerLoot('military_crate').slice(0, 2)) {
        placeIn6x6(bodyLoot, extra.defId, extra.quantity, false);
      }
      eventBus.emit('raid:log', { text: '击倒金色「走私客」！掉落满载稀罕货的走私包！', tone: 'loot' });
    } else if (rank === 'boss') {
      for (const extra of rollContainerLoot('high_tier_safe').slice(0, 4)) {
        placeIn6x6(bodyLoot, extra.defId, extra.quantity, false);
      }
      eventBus.emit('raid:log', { text: '击倒据点首领「铁砧」！掉落高价值保险战利品袋！', tone: 'loot' });
    } else if (enemy.affixes.length > 0) {
      const lootKind = rank === 'mercenary' ? 'high_tier_safe' : 'military_crate';
      const extraCount = rank === 'mercenary' ? 3 : 3;
      for (const extra of rollContainerLoot(lootKind).slice(0, extraCount)) {
        placeIn6x6(bodyLoot, extra.defId, extra.quantity, false);
      }
      eventBus.emit('raid:log', { text: '击倒词条精英单位！掉落强化战利品袋！', tone: 'loot' });
    } else {
      for (const extra of rollContainerLoot(rank === 'mercenary' ? 'military_crate' : 'locker_cabinet').slice(0, 2)) {
        placeIn6x6(bodyLoot, extra.defId, extra.quantity, false);
      }
      eventBus.emit('raid:log', { text: '击倒敌方武装人员！可前往搜刮战利品袋', tone: 'info' });
    }

    // M2 噬魂回填：击杀敌人 50% 概率在敌人包内刷新 35% 弹匣容量的致死等级弹药
    if (lethalInfo?.hasSoulRefill && Math.random() < 0.5) {
      const refillQty = Math.max(1, Math.round(lethalInfo.magSize * 0.35));
      let ammoDefId: string | null = null;
      for (let t = Math.min(6, Math.max(1, Math.round(lethalInfo.tier))); t >= 1; t--) {
        const candidate = `ammo_${lethalInfo.caliber}_lv${t}`;
        if (ITEM_CATALOG[candidate]) {
          ammoDefId = candidate;
          break;
        }
      }
      if (!ammoDefId) {
        ammoDefId = `ammo_${lethalInfo.caliber}_lv3`;
      }
      if (ITEM_CATALOG[ammoDefId]) {
        placeIn6x6(bodyLoot, ammoDefId, refillQty, false);
        eventBus.emit('raid:log', {
          text: `「噬魂回填」生效！战利品袋内刷新了 ${refillQty} 发 ${ITEM_CATALOG[ammoDefId].shortName}`,
          tone: 'loot',
        });
      }
    }
    this.containers.push({
      sprite: bag,
      data: {
        id: `body_${Date.now()}_${index}`,
        kind: rank === 'boss' || rank === 'smuggler' ? 'high_tier_safe' : 'trash_bag',
        name:
          rank === 'smuggler'
            ? '走私客的走私包'
            : rank === 'boss'
              ? '首领「铁砧」战利品袋'
              : '武装人员战利品袋',
        searched: false,
        items: bodyLoot,
      },
    });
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
      .text(enemy.sprite.x, enemy.sprite.y - 84, '!', {
        fontFamily: 'monospace',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ff8c1a',
        backgroundColor: '#1a0c08dd',
        padding: { x: 6, y: 1 },
        stroke: '#000000',
        strokeThickness: 3,
      })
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

  private updateEnemies(time: number): void {
    for (const enemy of [...this.enemies]) {
      if (!enemy || !enemy.sprite?.active || enemy.hp <= 0) continue;
      enemy.sprite.setDepth(enemy.sprite.y);
      // Enemies automatically open closed doors right in front of them
      for (const door of this.doors) {
        if (door.isOpen) continue;
        if (Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, door.x, door.y) < 82) {
          this.setDoorOpen(door, true);
        }
      }
      enemy.hpBarBg.setPosition(enemy.sprite.x, enemy.sprite.y - 48);
      enemy.hpBarFill.setPosition(enemy.sprite.x - 22, enemy.sprite.y - 48);
      enemy.hpBarFill.width = Math.max(0, (enemy.hp / enemy.maxHp) * 44);
      enemy.armorBarBg.setPosition(enemy.sprite.x, enemy.sprite.y - 54);
      enemy.armorBarFill.setPosition(enemy.sprite.x - 22, enemy.sprite.y - 54);
      const armRatio =
        enemy.armorState.maxDurability > 0
          ? Math.max(0, enemy.armorState.currentDurability / enemy.armorState.maxDurability)
          : 0;
      enemy.armorBarFill.width = armRatio * 44;
      enemy.armorBarBg.setVisible(enemy.armorState.maxDurability > 0);
      enemy.armorBarFill.setVisible(armRatio > 0);
      enemy.labelText.setPosition(enemy.sprite.x, enemy.sprite.y - 64);
      if (enemy.activeBubble?.active) {
        enemy.activeBubble.setPosition(enemy.sprite.x, enemy.sprite.y - 86);
      }

      if (enemy.auraCircle?.active) {
        enemy.auraCircle.setPosition(enemy.sprite.x, enemy.sprite.y + 18).setDepth(enemy.sprite.y - 5);
      }

      // Enemies automatically open closed doors in front of them
      for (const door of this.doors) {
        if (door.isOpen) continue;
        if (Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, door.x, door.y) < 82) {
          this.setDoorOpen(door, true);
        }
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
        if (enemy.hp <= 0) {
          const curIdx = this.enemies.indexOf(enemy);
          if (curIdx !== -1) {
            this.killEnemy(curIdx);
          }
          continue;
        }
      }

      const isMilitia = enemy.rank === 'militia_pipe' || enemy.rank === 'militia_bat';
      const aggroRange = isMilitia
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
            this.moveEnemyToward(
              enemy,
              this.playerRig.x,
              this.playerRig.y,
              enemy.chaseSpeed * slowMult * warcrySpeedMult,
              time
            );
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
                    enemy.penLevel as GearTier
                  );
                  const penetrated = hit.multiplier >= 1.0 || hit.armorDamage === 0;
                  this.hp = Math.max(0, this.hp - hit.healthDamage);
                  eventBus.emit('player:armor-sync', {
                    headCurrent: this.headArmorState?.currentDurability ?? 0,
                    bodyCurrent: this.bodyArmorState?.currentDurability ?? 0,
                  });
                  this.playerRig.flashHit();
                  // E10 锯齿：近战命中附加 2 秒轻度流血
                  if (enemy.affixes.includes('E10')) {
                    this.playerBleedUntil = Math.max(this.playerBleedUntil, this.time.now + 2200);
                    if (!this.playerBleedTickAt || this.playerBleedTickAt < this.time.now) {
                      this.playerBleedTickAt = this.time.now + 900;
                    }
                  }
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
                  const maxSpread = isMovingInCombat ? 12 : 5;
                  const spread = Phaser.Math.DegToRad(Phaser.Math.FloatBetween(-maxSpread, maxSpread));
                  const mx = enemy.sprite.x + Math.cos(angle) * 18;
                  const my = enemy.sprite.y - 4 + Math.sin(angle) * 18;
                  this.spawnMuzzleFlash(mx, my, angle);
                  this.spawnShellCasing(enemy.sprite.x, enemy.sprite.y, angle, 'weapon_ak74');
                  this.spawnBullet(
                    enemy.sprite.x,
                    enemy.sprite.y - 4,
                    angle + spread,
                    RAID_COMBAT_CONFIG.enemy.bulletSpeedPx,
                    enemy.damage,
                    enemy.attackRangePx,
                    false,
                    enemy.penLevel
                  );
                  const lastEnemyBullet = this.enemyBullets.getLast(true) as Bullet | null;
                  if (lastEnemyBullet && lastEnemyBullet.active) {
                    lastEnemyBullet.enemyArmorWearMult = enemy.affixes.includes('E7') ? 1.35 : 1;
                    lastEnemyBullet.enemyConcussMs = enemy.affixes.includes('E9') ? 800 : 0;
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
      } else {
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
          enemy.rank === 'militia_pipe'
            ? 'militia_pipe_walk'
            : enemy.rank === 'militia_bat'
              ? 'militia_bat_walk'
              : 'enemy_walk';
        enemy.sprite.play(walkKey, true);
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
    const dist = Math.hypot(dx, dy);
    if (dist <= 0.01) return;
    const steps = Math.max(1, Math.ceil(dist / 10));
    const sx = dx / steps;
    const sy = dy / steps;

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
    if (this.raidEnded) return;
    this.raidEnded = true;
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
      weaponName: weaponDef ? weaponDef.shortName : '战术匕首',
      usingKnife: !weaponDef,
      ammoInMag: this.ammoInMag,
      magSize: this.getActiveWeaponBallistics()?.magSize ?? 0,
      reserveAmmo: this.reserveAmmo,
      isReloading: this.isReloading,
      interactPrompt: (() => {
        const nearDoor = this.getNearestDoor(92);
        if (nearest && nearDoor) {
          const dCrate = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, nearest.sprite.x, nearest.sprite.y);
          const dDoor = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, nearDoor.x, nearDoor.y);
          if (dDoor < dCrate) {
            return `[E] ${nearDoor.isOpen ? '关闭' : '打开'}${nearDoor.kind === 'iron' ? '铁门' : '木门'}`;
          }
          return `[E] 搜刮 ${nearest.data.name}`;
        }
        if (nearDoor) {
          return `[E] ${nearDoor.isOpen ? '关闭' : '打开'}${nearDoor.kind === 'iron' ? '铁门' : '木门'}`;
        }
        return nearest ? `[E] 搜刮 ${nearest.data.name}` : null;
      })(),
      extractProgress: Math.min(1, this.extractTimerMs / EXTRACT_DURATION_MS),
      isExtracting: inZone,
      extractSecondsLeft: Math.max(0, Math.ceil((EXTRACT_DURATION_MS - this.extractTimerMs) / 1000)),
      playerX: this.playerRig.x,
      playerY: this.playerRig.y,
      worldW: WORLD_W,
      worldH: WORLD_H,
      extractZones: this.extractZones.map((z) => ({ x: z.x, y: z.y, label: z.label })),
      shotPings: this.shotPings.map((p) => ({ x: p.x, y: p.y })),
      buildings: this.buildingRooms.map((r) => ({ x: r.x1, y: r.y1, w: r.x2 - r.x1, h: r.y2 - r.y1 })),
      threatAngles: Array.from(threatSectorMap.values()),
      alertEnemyCount,
    });
  }
}
