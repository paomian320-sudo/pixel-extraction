import Phaser from 'phaser';
import { worldTextStyle } from '@/game/utils/worldText';
import { useMultiplayerStore, type HideoutPose } from '@/core/multiplayerStore';
import { useGameStore } from '@/core/gameStore';
import { RAID_COMBAT_CONFIG, WEAPON_BALLISTICS } from '@/config/gameConfig';
import { eventBus, type GameEvents } from '@/core/eventBus';
import { soundEngine } from '@/audio/soundEngine';
import { createArmorState, type ArmorState, type GearTier } from '@/data/armor';
import { applyDamageToArmorState } from '@/systems/ArmorCombat';
import { useAuthStore } from '@/core/authStore';
import { getMeleeWeaponSpec, MELEE_WEAPON_SPECS, type MeleeWeaponSpec } from '@/data/meleeWeapons';
import { getItemDef } from '@/data/items';
import { getOperatorDef } from '@/data/operators';
import type { EquipmentLoadout, WeaponBallisticsDef } from '@/data/types';
import { getWeaponGripOrigin, getWeaponMuzzleNorm } from '@/game/entities/CharacterRig';
import {
  drawAxeSpinIndicator,
  drawFanChargeIndicator,
  drawKnifeLungeIndicator,
  getMeleeComboSteps,
  MELEE_COMBO_RESET_MS,
  spawnAxeSpinVfx,
  spawnAxeTelegraph,
  spawnKnifeLungeVfx,
  spawnMeleeComboVfx,
  type MeleeComboStep,
} from '@/game/systems/meleeVfx';
import {
  drawTiledMapToCanvas,
  extractTiledColliders,
  extractTiledYSortObjects,
  resolveTiledPickup,
  loadTiledMap,
  renderTiledObjectToCanvas,
  type LoadedTiledMap,
  type TiledYSortObject,
} from '@/game/map/tiledLoader';
import {
  WeatherController,
  isFoliageObject,
  getWindStrength,
  type FoliageSwayEntry,
} from '@/game/map/weatherSystem';
import {
  ensureWindSwayPipeline,
  padCanvasForWind,
  WIND_SWAY_PIPELINE_KEY,
  type WindSwayGameObject,
} from '@/game/map/windSwayPipeline';
import {
  LightingController,
  extractTiledLights,
  type WorldLightDef,
} from '@/game/map/lightingSystem';
import {
  applyWardrobeTextureToScene,
  loadSavedWardrobe,
  WARDROBE_TEXTURE_KEY,
} from '@/data/wardrobe';

function createWhiteOutlineCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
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

interface HideoutPickup {
  id: string;
  defId: string;
  name: string;
  x: number;
  y: number;
  sprite: Phaser.GameObjects.Image;
  shadow?: Phaser.GameObjects.Ellipse;
  outline?: Phaser.GameObjects.Image;
  footprint?: Phaser.Geom.Rectangle;
  collected: boolean;
}

interface HideoutStation {
  id: string;
  label: string;
  shortTitle: string;
  x: number;
  y: number;
  accent: number;
  title: Phaser.GameObjects.Text;
  indoors: boolean;
  targetObject?: number;
  /** 靠近时显示的 1px 白色像素外描边高光 */
  outlineImg?: Phaser.GameObjects.Image;
}

interface RangeTarget {
  id: string;
  label: string;
  armorLevel: GearTier;
  armorState: ArmorState;
  maxHp: number;
  hp: number;
  x: number;
  y: number;
  sprite: Phaser.GameObjects.Image;
  hpFill: Phaser.GameObjects.Rectangle;
  armFill: Phaser.GameObjects.Rectangle;
  resetAt: number;
}

interface RangeBullet {
  sprite: Phaser.GameObjects.Container;
  vx: number;
  vy: number;
  damage: number;
  penetrationLevel: number;
  expiresAt: number;
}

const TILE = 32;
const COLS = 40;
const ROWS = 26;
const WORLD_W = COLS * TILE;
const WORLD_H = ROWS * TILE;
const FOREST_OUTPOST_TMJ = '/assets/map/tiled/forest-outpost/forest-outpost.tmj';

export class HideoutScene extends Phaser.Scene {
  private playerRig!: Phaser.GameObjects.Container;
  private playerBody!: Phaser.GameObjects.Sprite;
  private playerWeaponSprite!: Phaser.GameObjects.Image;
  private playerHandGrip!: Phaser.GameObjects.Rectangle;
  private keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    R: Phaser.Input.Keyboard.Key;
    ONE: Phaser.Input.Keyboard.Key;
    TWO: Phaser.Input.Keyboard.Key;
    X: Phaser.Input.Keyboard.Key;
    UP: Phaser.Input.Keyboard.Key;
    DOWN: Phaser.Input.Keyboard.Key;
    LEFT: Phaser.Input.Keyboard.Key;
    RIGHT: Phaser.Input.Keyboard.Key;
  };
  private wallGroup!: Phaser.Physics.Arcade.StaticGroup;
  private worldColliders: { body: Phaser.GameObjects.Rectangle; rect: Phaser.Geom.Rectangle }[] = [];
  private bulletBlockers: Phaser.Geom.Rectangle[] = [];
  private stations: HideoutStation[] = [];
  private targets: RangeTarget[] = [];
  private bullets: RangeBullet[] = [];
  private tentRoofImg?: Phaser.GameObjects.Image;
  private tentRevealRect?: Phaser.Geom.Rectangle;
  private tentLanternImg?: Phaser.GameObjects.Image;
  private tentLanternShadow?: Phaser.GameObjects.Ellipse;
  private tentLanternOutline?: Phaser.GameObjects.Image;
  private carryingLantern = false;
  private lanternStowed = false;
  private carriedLanternPickup: HideoutPickup | null = null;
  private carriedBall: HideoutPickup | null = null;
  private ballChargeStartAt = 0;
  private ballChargeGfx?: Phaser.GameObjects.Graphics;
  private cleaverChargeActive = false;
  private cleaverChargeStartAt = 0;
  private cleaverChargeGfx?: Phaser.GameObjects.Graphics;
  private genericHeavyChargeActive = false;
  private genericHeavyChargeStartAt = 0;
  private genericHeavyChargeGfx?: Phaser.GameObjects.Graphics;
  private genericHeavyCooldownUntil = 0;
  private bottleAimActive = false;
  private bottleAimGfx?: Phaser.GameObjects.Graphics;
  private bottleAimTargetX = 0;
  private bottleAimTargetY = 0;
  private nailLeapAimActive = false;
  private nailLeapStartAt = 0;
  private nailLeapGfx?: Phaser.GameObjects.Graphics;
  private nailLeapTargetX = 0;
  private nailLeapTargetY = 0;
  private nailLeaping = false;
  private guitarPlaying = false;
  private guitarNextPulseAt = 0;
  private guitarNextWearAt = 0;
  private pipeChargeActive = false;
  private pipeChargeStartAt = 0;
  private pipeChargeGfx?: Phaser.GameObjects.Graphics;
  private bottleZones: Array<{
    x: number;
    y: number;
    radius: number;
    expiresAt: number;
    gfx: Phaser.GameObjects.Graphics;
  }> = [];
  private bottleTargetNextTick = new Map<string, number>();
  private thrownGroundDrops: Array<{
    sprite: Phaser.GameObjects.Image;
    glint: Phaser.GameObjects.Arc;
    specId: string;
    name: string;
    x: number;
    y: number;
  }> = [];
  private meleeTestMode = false;
  private meleeTestIndex = 0;
  private meleeTestSavedWeapon: string | null = null;
  private readonly meleeTestList: string[] = ['weapon_knife', ...MELEE_WEAPON_SPECS.map((s) => s.id)];
  private flyingCleaver?: {
    sprite: Phaser.GameObjects.Image;
    returning: boolean;
    vx: number;
    vy: number;
    startX: number;
    startY: number;
    maxDist: number;
    damage: number;
    hitOut: Set<string>;
    hitBack: Set<string>;
  };
  private flyingBalls: {
    pickup: HideoutPickup;
    groundX: number;
    groundY: number;
    vx: number;
    vy: number;
    z: number;
    vz: number;
  }[] = [];
  private lanternPos = { x: 314, y: 438 };
  private tentDeskLanternImg?: Phaser.GameObjects.Image;
  private redLanternLitImg?: Phaser.GameObjects.Image;
  private campfireSprite?: Phaser.GameObjects.Sprite;
  private campfireOutline?: Phaser.GameObjects.Image;
  private campfireOutlineKeys: string[] = [];
  private campfireLit = true;
  private readonly campfirePos = { x: 447, y: 553 };
  private campCats: {
    sprite: Phaser.GameObjects.Sprite;
    shadow: Phaser.GameObjects.Ellipse;
    texKey: string;
    name: string;
    homeX: number;
    homeY: number;
    radius: number;
    state: 'idle' | 'walk' | 'sleep';
    stateUntil: number;
    targetX: number;
    targetY: number;
    speed: number;
    facingLeft: boolean;
    nextMeowAt: number;
    followUntil: number;
  }[] = [];
  private isSitting = false;
  private sitExitPos = { x: 0, y: 0 };
  private seats: { sprite?: Phaser.GameObjects.Image; x: number; y: number; facing: 'down' | 'up' | 'left' | 'right'; label: string }[] = [];
  private pickups: HideoutPickup[] = [];
  private weather?: WeatherController;
  private lighting?: LightingController;
  private foliageTargets: FoliageSwayEntry[] = [];
  private interactKeyBadge?: Phaser.GameObjects.Text;
  private nextStepFxAt = 0;
  private nextEaveDripAt = 0;
  private readonly teammates = new Map<number, {
    rig: Phaser.GameObjects.Container;
    sprite: Phaser.GameObjects.Sprite;
  }>();
  private hideoutRoom = '';
  private lastPose?: HideoutPose;
  private nextPoseAt = 0;
  private forestOutpostReady = false;

  private loadout: EquipmentLoadout = {
    head: null,
    body: null,
    weapon: null,
    backpack: null,
  };
  private operatorId = 'default';
  private useCustomWardrobe = false;
  private ammoLevel = 1;
  private usingKnife = false;
  private weaponHolstered = true;
  private pointerGuardUntil = 0;
  private baseCameraZoom = 1;
  private ammoInMag = 0;
  private isReloading = false;
  private reloadTimer: Phaser.Time.TimerEvent | null = null;
  private reloadBarGfx?: Phaser.GameObjects.Graphics;
  private lastFireAt = 0;
  private lastHitText: string | null = null;
  private aimAngle = 0;
  private weaponRecoil = 0;
  private meleeComboIndex = 0;
  private meleeComboResetAt = 0;
  private meleeCooldownMs = 260;
  private meleeAnimKind: MeleeComboStep['kind'] = 'thrust_high';
  private meleeAnimStart = -1;
  private meleeAnimDuration = 0;
  private meleeAnimSweepHalf = 0.72;
  private meleeAnimAngle = 0;
  private meleeSlowUntil = 0;
  private axeChargeActive = false;
  private axeChargeStartAt = 0;
  private axeChargeGfx?: Phaser.GameObjects.Graphics;
  private knifeChargeActive = false;
  private knifeChargeStartAt = 0;
  private knifeIndicatorGfx?: Phaser.GameObjects.Graphics;
  private lastWeaponWheelAt = 0;
  private meleeLungeUntil = 0;
  private meleeLungeVx = 0;
  private meleeLungeVy = 0;
  private aimRangeGfx?: Phaser.GameObjects.Graphics;
  private isPausedByUi = false;
  private lastPromptKey = '';
  private lastHudSyncAt = 0;
  private walkAnimPhase = 0;
  private lastFacingDir: 'down' | 'up' | 'left' | 'right' = 'down';

  private touchMoveVec = { x: 0, y: 0, sprint: false };
  private useTouchAim = false;
  private touchAimState: { angle: number | null; active: boolean; firing: boolean } = {
    angle: null,
    active: false,
    firing: false,
  };
  private unbindFns: (() => void)[] = [];

  constructor() {
    super({ key: 'HideoutScene' });
  }

  create(): void {
    this.lastPromptKey = '';
    this.physics.world.setBounds(0, 0, WORLD_W, WORLD_H);
    this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);
    this.updateCameraZoom();
    this.scale.on('resize', () => this.updateCameraZoom());

    this.loadout = {
      ...(this.registry.get('initialLoadout') as EquipmentLoadout),
    };
    this.operatorId = (this.registry.get('selectedOperatorId') as string) || 'default';
    this.ammoLevel = (this.registry.get('initialAmmoLevel') as number) || 1;
    this.usingKnife = !this.loadout.weapon;
    this.resetMagToFull();

    this.buildHideoutMap();
    this.buildStations();
    this.targets = [];
    this.buildPlayer();
    this.bindInputs();
    this.bindEvents();

    this.cameras.main.startFollow(this.playerRig, true, 0.14, 0.14);
    this.weather = new WeatherController(this, 'clear');
    this.lighting = new LightingController(this, WORLD_W, WORLD_H, 'noon');
    if (this.foliageTargets.length > 0) {
      this.weather.setFoliageTargets(this.foliageTargets);
    }
    this.interactKeyBadge = this.add
      .text(0, 0, '[E]', worldTextStyle('10px', '#ffffff', 2.5))
      .setOrigin(0.5, 1)
      .setDepth(999)
      .setVisible(false)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        if (!this.isPausedByUi && this.sys.isActive()) this.tryPickupNearest();
      });
    this.syncRangeHud();
    eventBus.emit('hideout:ready', undefined);
  }

  private updateCameraZoom(): void {
    this.baseCameraZoom = 1;
    const targetZoom = this.weaponHolstered ? this.baseCameraZoom * 1.15 : this.baseCameraZoom;
    this.cameras.main.setZoom(targetZoom);
  }

  private setWeaponHolstered(holstered: boolean): void {
    if (this.weaponHolstered === holstered) return;
    this.weaponHolstered = holstered;
    this.refreshLoadoutVisuals();
    const targetZoom = holstered ? this.baseCameraZoom * 1.15 : this.baseCameraZoom;
    this.cameras.main.zoomTo(targetZoom, 220, 'Sine.easeOut', true);
    this.syncRangeHud();
  }

  private buildHideoutMap(): void {
    const walls = this.physics.add.staticGroup();
    this.wallGroup = walls;
    this.forestOutpostReady = false;
    this.worldColliders = [];
    this.bulletBlockers = [];
    this.tentRoofImg = undefined;
    this.tentRevealRect = undefined;

    // 临时深林底色，异步载入 forest-outpost.tmj 后立即覆盖渲染
    this.add.rectangle(WORLD_W / 2, WORLD_H / 2, WORLD_W, WORLD_H, 0x1c2b22, 1).setDepth(-20);

    void loadTiledMap(FOREST_OUTPOST_TMJ)
      .then((loaded) => {
        if (!this.scene?.isActive() || this.wallGroup !== walls) return;
        this.applyForestOutpostLayers(loaded);
      })
      .catch((err) => {
        console.warn('[HideoutScene] 加载林地前哨安全屋失败:', err);
        eventBus.emit('hideout:map-ready', undefined);
      });
  }

  private applyForestOutpostLayers(loaded: LoadedTiledMap): void {
    const baseKey = '__hideout_forest_base';
    const roofKey = '__hideout_tent_roof';
    if (this.textures.exists(baseKey)) this.textures.remove(baseKey);
    if (this.textures.exists(roofKey)) this.textures.remove(roofKey);

    const roofLayerNames = new Set(['帐篷顶盖', 'roof', 'roofs']);
    const sortedLayers = new Set(['外围树林', '帐内陈设', '营地设施']);
    const baseRaw = {
      ...loaded.raw,
      layers: loaded.raw.layers.filter((l) => !roofLayerNames.has(l.name) && !sortedLayers.has(l.name)),
    };
    const roofRaw = {
      ...loaded.raw,
      layers: loaded.raw.layers.filter((l) => roofLayerNames.has(l.name)),
    };

    const baseTex = this.textures.createCanvas(baseKey, loaded.widthPx, loaded.heightPx);
    if (baseTex) {
      drawTiledMapToCanvas(baseTex.getContext(), { ...loaded, raw: baseRaw }, 'all');
      baseTex.refresh();
      this.add
        .image(loaded.widthPx / 2, loaded.heightPx / 2, baseKey)
        .setDisplaySize(loaded.widthPx, loaded.heightPx)
        .setDepth(-10);
    }

    const placedProps: {
      obj: TiledYSortObject;
      image: Phaser.GameObjects.Image;
      x: number;
      bottomY: number;
      width: number;
      height: number;
      depth: number;
      layerName: string;
      canvas: HTMLCanvasElement;
    }[] = [];

    const foliageTargets: FoliageSwayEntry[] = [];
    const hasWindShader = ensureWindSwayPipeline(this);

    for (const obj of extractTiledYSortObjects(loaded)) {
      if (!sortedLayers.has(obj.layerName)) continue;
      const sway = isFoliageObject(obj.layerName, obj.name, obj.raw.properties);
      const key = sway
        ? `__forest_outpost_wind_${obj.gid}_${obj.width}x${obj.height}`
        : `__forest_outpost_${obj.gid}_${obj.width}x${obj.height}`;
      let objCanvas: HTMLCanvasElement | null = null;
      if (!this.textures.exists(key)) {
        objCanvas = renderTiledObjectToCanvas(loaded, obj);
        if (!objCanvas) continue;
        const texCanvas = sway ? padCanvasForWind(objCanvas) : objCanvas;
        if (!this.textures.addCanvas(key, texCanvas)) continue;
      } else {
        objCanvas = renderTiledObjectToCanvas(loaded, obj);
      }
      const offset = obj.raw.properties?.find((p) => p.name === 'sortOffset')?.value;
      const depth = obj.bottomY + (typeof offset === 'number' ? offset : 0);
      const img = sway
        ? this.add.image(obj.x + obj.width / 2, obj.bottomY, key)
            .setOrigin(0.5, 1)
            .setAlpha(obj.opacity)
            .setDepth(depth)
        : this.add.image(obj.x, obj.bottomY, key)
            .setOrigin(0, 1)
            .setAlpha(obj.opacity)
            .setDepth(depth);
      if (sway) {
        const wStrength = getWindStrength(obj.raw.properties);
        const wPhase = obj.x * 0.017 + obj.bottomY * 0.013;
        if (hasWindShader) {
          const wObj = img as WindSwayGameObject;
          wObj.__windPhase = wPhase;
          wObj.__windStrength = wStrength;
          wObj.__windTexW = img.width;
          wObj.setPipeline(WIND_SWAY_PIPELINE_KEY);
        }
        foliageTargets.push({
          image: img,
          phase: wPhase,
          strength: wStrength,
          baseScaleX: img.scaleX,
          baseScaleY: img.scaleY,
        });
      }
      if (objCanvas && (obj.layerName === '帐内陈设' || obj.layerName === '营地设施')) {
        placedProps.push({
          obj,
          image: img,
          x: obj.x,
          bottomY: obj.bottomY,
          width: obj.width,
          height: obj.height,
          depth,
          layerName: obj.layerName,
          canvas: objCanvas,
        });
      }
    }
    this.foliageTargets = foliageTargets;
    this.weather?.setFoliageTargets(foliageTargets);

    for (const rect of extractTiledColliders(loaded.raw)) {
      const box = this.add.rectangle(rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w, rect.h, 0x000000, 0);
      this.physics.add.existing(box, true);
      this.wallGroup.add(box);
      const bounds = new Phaser.Geom.Rectangle(rect.x, rect.y, rect.w, rect.h);
      this.worldColliders.push({ body: box, rect: bounds });
      if (rect.blockBullets) {
        this.bulletBlockers.push(bounds);
      }
    }
    this.wallGroup.refresh();

    const roofTex = this.textures.createCanvas(roofKey, loaded.widthPx, loaded.heightPx);
    if (roofTex) {
      drawTiledMapToCanvas(roofTex.getContext(), { ...loaded, raw: roofRaw }, 'all');
      roofTex.refresh();
      this.tentRoofImg = this.add
        .image(loaded.widthPx / 2, loaded.heightPx / 2, roofKey)
        .setDisplaySize(loaded.widthPx, loaded.heightPx)
        .setDepth((roofRaw.layers[0]?.objects?.[0]?.y ?? WORLD_H) - 32);
    }

    // 读取 Tiled「帐内透视区域」矩形（玩家踏入即平滑掀开帐篷顶盖）
    const triggerLayer = loaded.raw.layers.find((l) => l.name === '帐内透视区域');
    const triggerObj = triggerLayer?.objects?.find((o) => (o.width ?? 0) > 0 && (o.height ?? 0) > 0);
    if (triggerObj) {
      this.tentRevealRect = new Phaser.Geom.Rectangle(
        triggerObj.x,
        triggerObj.y,
        triggerObj.width ?? 0,
        triggerObj.height ?? 0,
      );
    } else {
      this.tentRevealRect = new Phaser.Geom.Rectangle(100, 222, 330, 178);
    }

    // 同步读取 Tiled「功能点位」层中的设施坐标
    const pointLayer = loaded.raw.layers.find((l) => l.name === '功能点位');
    if (pointLayer?.objects) {
      for (const obj of pointLayer.objects) {
        const sidProp = obj.properties?.find((p) => p.name === 'stationId');
        const sid = typeof sidProp?.value === 'string' ? sidProp.value : '';
        if (!sid) continue;
        const st = this.stations.find((s) => s.id === sid);
        if (st) {
          const target = obj.properties?.find(p => p.name === 'targetObject' && p.type === 'object');
          if (typeof target?.value === 'number') st.targetObject = target.value;
          st.x = obj.x;
          st.y = obj.y;
          st.title.setPosition(obj.x, st.id === 'trader' ? obj.y - 76 : obj.y - 22);
        }
      }
    }

    // 为除「黑市商人」（已有 NPC 轮廓）外的 功能点自动绑定最近设施的 1px 白色像素外描边
    for (const st of this.stations) {
      if (st.id === 'trader' || st.outlineImg) continue;
      let best: (typeof placedProps)[number] | null = null;
      let bestDist = 110;
      for (const p of placedProps) {
        if (st.targetObject !== undefined) {
          if (st.targetObject !== p.obj.id) continue;
          best = p;
          break;
        }
        const cx = p.x + p.width / 2;
        const cy = p.bottomY - p.height * 0.35;
        const d = Math.hypot(cx - st.x, cy - st.y);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      if (!best) continue;
      if (st.targetObject !== undefined) st.title.setPosition(best.x + best.width / 2, best.bottomY - best.height + 5);
      const oKey = `__outline_prop_${st.id}`;
      if (this.textures.exists(oKey)) this.textures.remove(oKey);
      const outlineCanvas = createWhiteOutlineCanvas(best.canvas);
      if (this.textures.addCanvas(oKey, outlineCanvas)) {
        st.outlineImg = this.add
          .image(best.x - 1, best.bottomY + 1, oKey)
          .setOrigin(0, 1)
          .setDepth(best.depth + 0.05)
          .setVisible(false);
      }
    }

    const hearth = placedProps.find(p => p.obj.name === '中央营火');
    if (hearth) {
      this.campfirePos.x = hearth.x + hearth.width / 2;
      this.campfirePos.y = hearth.bottomY;
    }

    this.buildShootingRangeTargets(loaded);
    this.buildGroundPickups();
    this.registerWorldPropPickups(loaded, placedProps);

    // 帐篷门口摆放现有 LimeZu 露营黄铜提灯（可按 E 提起随身照明，再次按 E 放到地面）
    const lx = this.lanternPos.x;
    const ly = this.lanternPos.y;
    if (this.textures.exists('camp_lantern_off')) {
      this.tentLanternShadow = this.add.ellipse(lx, ly + 1, 18, 6, 0x000000, 0.32).setDepth(ly - 1);
      this.tentLanternImg = this.add
        .image(lx, ly, 'camp_lantern_off')
        .setOrigin(0.5, 1)
        .setScale(0.9)
        .setDepth(ly);
      const lSrc = this.textures.get('camp_lantern_off').getSourceImage() as HTMLImageElement;
      if (lSrc && lSrc.width > 0 && lSrc.height > 0) {
        const tmp = document.createElement('canvas');
        tmp.width = lSrc.width;
        tmp.height = lSrc.height;
        const tctx = tmp.getContext('2d');
        if (tctx) {
          tctx.drawImage(lSrc, 0, 0);
          const oKey = '__outline_camp_lantern';
          if (this.textures.exists(oKey)) this.textures.remove(oKey);
          if (this.textures.addCanvas(oKey, createWhiteOutlineCanvas(tmp))) {
            this.tentLanternOutline = this.add
              .image(lx, ly + 1, oKey)
              .setOrigin(0.5, 1)
              .setScale(0.9)
              .setDepth(ly + 0.05)
              .setVisible(false);
          }
        }
      }
    }

    // 以柴堆底部为锚点，连续播放同一簇火焰的燃烧帧。
    if (this.textures.exists('camp_fire')) {
      if (!this.anims.exists('camp_fire_burn')) {
        this.anims.create({
          key: 'camp_fire_burn',
          frames: this.anims.generateFrameNumbers('camp_fire', { start: 0, end: 5 }),
          frameRate: 8,
          repeat: -1,
        });
      }
      this.campfireSprite = this.add
        .sprite(this.campfirePos.x, this.campfirePos.y, 'camp_fire', 0)
        .setOrigin(0.5, 1)
        .setDepth(this.campfirePos.y + 1)
        .play('camp_fire_burn');
      const fSrc = this.textures.get('camp_fire').getSourceImage() as HTMLImageElement;
      if (fSrc && fSrc.width >= 32 && fSrc.height >= 64) {
        const frameCount = Math.min(6, Math.floor(fSrc.width / 32));
        this.campfireOutlineKeys = [];
        for (let i = 0; i < frameCount; i++) {
          const tmp = document.createElement('canvas');
          tmp.width = 32;
          tmp.height = 64;
          const fctx = tmp.getContext('2d');
          if (!fctx) continue;
          fctx.drawImage(fSrc, i * 32, 0, 32, 64, 0, 0, 32, 64);
          const oKey = `__outline_campfire_${i}`;
          if (this.textures.exists(oKey)) this.textures.remove(oKey);
          if (this.textures.addCanvas(oKey, createWhiteOutlineCanvas(tmp))) {
            this.campfireOutlineKeys.push(oKey);
          }
        }
        if (this.campfireOutlineKeys.length > 0) {
          this.campfireOutline = this.add
            .image(this.campfirePos.x, this.campfirePos.y + 1, this.campfireOutlineKeys[0])
            .setOrigin(0.5, 1)
            .setDepth(this.campfirePos.y + 1.05)
            .setVisible(false);
        }
      }
    }
    if (this.textures.exists('camp_lantern_red_on')) {
      this.redLanternLitImg = this.add
        .image(451 + 16, 567, 'camp_lantern_red_on')
        .setOrigin(0.5, 1)
        .setDepth(568)
        .setVisible(false);
    }

    // 大帐篷内办公桌 (id:137, 308,347, 64x64) 放置黄铜桌灯（揭顶且黄昏/夜晚/雷暴自动点亮）
    const dlx = 344;
    const dly = 314;
    if (this.textures.exists('camp_lantern_off')) {
      this.tentDeskLanternImg = this.add
        .image(dlx, dly, 'camp_lantern_off')
        .setOrigin(0.5, 1)
        .setScale(0.75)
        .setDepth(348);
    }

    // 灯光系统：优先读取 Tiled `lights` 对象层，未配置时仅保留画面中真实存在的物理光源
    const tiledLights = extractTiledLights(loaded.raw);
    const defaultCampLights: WorldLightDef[] = [
      // 3 盏真实路灯
      { x: 511, y: 646, color: 0xffd27a, radius: 138, intensity: 0.92, flicker: false },
      { x: 797, y: 653, color: 0xffd27a, radius: 138, intensity: 0.92, flicker: false },
      { x: 1186, y: 204, color: 0xffd27a, radius: 132, intensity: 0.88, flicker: false },
      // 大帐篷门口露营提灯（可提起移动）
      ...(this.tentLanternImg
        ? [{ id: 'tent_lantern', x: lx, y: ly - 12, color: 0xffc460, radius: 128, intensity: 0.94, flicker: true }]
        : []),
      // 帐内办公桌提灯（揭顶后温暖亮起）
      ...(this.tentDeskLanternImg
        ? [{ x: dlx, y: dly - 10, color: 0xffda8e, radius: 145, intensity: 0.9, flicker: true, indoor: true }]
        : []),
      // 营地中央真实篝火（带上升橙色火星，可按 E 点燃/熄灭）+ 旁边红提灯
      { id: 'campfire', x: this.campfirePos.x, y: this.campfirePos.y - 13, color: 0xff9d4a, radius: 136, intensity: 0.92, flicker: true, ember: true },
      { x: 467, y: 556, color: 0xffb85c, radius: 74, intensity: 0.72, flicker: true },
    ];
    this.lighting?.setLights(tiledLights.length > 0 ? tiledLights : defaultCampLights);

    this.seats = [
      ...placedProps.filter(p => p.obj.raw.properties?.some(prop => prop.name === 'seat' && prop.value === true))
        .map(p => ({ x: p.x + p.width / 2, y: p.bottomY - 15, facing: 'down' as const, label: '木头长凳', sprite: p.image })),
      { x: 597, y: 234, facing: 'down', label: '军用折椅' },
      { x: 340, y: 328, facing: 'up', label: '办公椅' },
    ];
    this.spawnCampCats();
    this.forestOutpostReady = true;
    eventBus.emit('hideout:map-ready', undefined);
  }

  private spawnCampCats(): void {
    const configs = [
      { texKey: 'camp_cat_1', name: '煤球', x: 416, y: 566, homeX: 422, homeY: 566, radius: 78 },
      { texKey: 'camp_cat_2', name: '橘座', x: 358, y: 476, homeX: 358, homeY: 476, radius: 92 },
      { texKey: 'camp_cat_3', name: '奶酪', x: 566, y: 564, homeX: 566, homeY: 564, radius: 104 },
    ];
    for (const cfg of configs) {
      if (!this.textures.exists(cfg.texKey)) continue;
      this.ensureCatAnims(cfg.texKey);
      const shadow = this.add
        .ellipse(cfg.x, cfg.y - 1, 15, 5, 0x0b0f14, 0.34)
        .setDepth(Math.max(1, cfg.y - 0.5));
      const sprite = this.add
        .sprite(cfg.x, cfg.y, cfg.texKey, 0)
        .setOrigin(0.5, 0.78)
        .setDepth(cfg.y)
        .play(`${cfg.texKey}_idle`);
      this.campCats.push({
        sprite,
        shadow,
        texKey: cfg.texKey,
        name: cfg.name,
        homeX: cfg.homeX,
        homeY: cfg.homeY,
        radius: cfg.radius,
        state: 'idle',
        stateUntil: this.time.now + Phaser.Math.Between(1400, 3200),
        targetX: cfg.x,
        targetY: cfg.y,
        speed: Phaser.Math.FloatBetween(30, 42),
        facingLeft: Math.random() < 0.5,
        nextMeowAt: this.time.now + 2000,
        followUntil: 0,
      });
    }
  }

  private ensureCatAnims(texKey: string): void {
    const def = (suffix: string, start: number, end: number, frameRate: number, repeat = -1) => {
      const key = `${texKey}_${suffix}`;
      if (this.anims.exists(key)) return;
      this.anims.create({
        key,
        frames: this.anims.generateFrameNumbers(texKey, { start, end }),
        frameRate,
        repeat,
      });
    };
    // Last tick 32x32 cat sprite sheet (11 cols/row): row*11+col
    def('idle', 0, 5, 3, -1);
    def('walk_down', 44, 47, 7, -1);
    def('walk_up', 55, 58, 7, -1);
    def('walk_right', 66, 73, 9, -1);
    def('walk_left', 77, 84, 9, -1);
    def('sleep_l', 176, 177, 2, -1);
    def('sleep_r', 187, 188, 2, -1);
    def('meow', 308, 310, 6, 0);
    def('yawn', 352, 359, 6, 0);
    def('wash', 396, 404, 6, -1);
  }

  private getNearestCat() {
    if (!this.playerRig || this.campCats.length === 0) return null;
    let best: (typeof this.campCats)[number] | null = null;
    let bestDist = 42;
    for (const cat of this.campCats) {
      const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, cat.sprite.x, cat.sprite.y);
      if (d < bestDist) {
        bestDist = d;
        best = cat;
      }
    }
    return best;
  }

  private petCat(cat: (typeof this.campCats)[number]): void {
    const now = this.time.now;
    const sp = cat.sprite;
    cat.state = 'idle';
    cat.stateUntil = now + 1300;
    cat.followUntil = now + 6500;
    cat.nextMeowAt = now + 5000;
    const roll = Math.random();
    const anim = roll < 0.45 ? 'meow' : roll < 0.78 ? 'wash' : 'yawn';
    sp.play(`${cat.texKey}_${anim}`, true);
    const msgs = ['♥', '呼噜~', '喵~'];
    this.spawnCatHeart(sp.x, sp.y, msgs[Math.floor(Math.random() * msgs.length)]);
    soundEngine.playHit?.(true);
    this.tweens.killTweensOf(sp);
    sp.setScale(1, 1);
    this.tweens.add({
      targets: sp,
      scaleX: 1.12,
      scaleY: 0.88,
      duration: 90,
      yoyo: true,
      ease: 'Sine.Out',
    });
  }

  private spawnCatHeart(x: number, y: number, text: string): void {
    const label = this.add
      .text(Math.round(x), Math.round(y - 24), text, worldTextStyle('10px', text === '♥' ? '#fb7185' : '#ffffff', 2))
      .setOrigin(0.5, 1)
      .setDepth(Math.max(950, y + 40));
    this.tweens.add({
      targets: label,
      y: label.y - 16,
      alpha: 0,
      duration: 950,
      ease: 'Sine.Out',
      onComplete: () => label.destroy(),
    });
  }

  private updateCampCats(time: number, dt: number): void {
    if (this.campCats.length === 0) return;
    for (const cat of this.campCats) {
      const sp = cat.sprite;
      // 被抚摸后短期内开心地跟在玩家脚边
      if (this.playerRig && time < cat.followUntil && cat.state !== 'sleep') {
        const dxP = this.playerRig.x - sp.x;
        const dyP = this.playerRig.y - sp.y;
        const distP = Math.hypot(dxP, dyP);
        if (distP > 30 && time >= cat.stateUntil - 600) {
          const step = 64 * dt;
          sp.x += (dxP / distP) * step;
          sp.y += (dyP / distP) * step;
          if (Math.abs(dxP) >= Math.abs(dyP)) {
            cat.facingLeft = dxP < 0;
            const animKey = `${cat.texKey}_${dxP < 0 ? 'walk_left' : 'walk_right'}`;
            if (sp.anims.currentAnim?.key !== animKey) sp.play(animKey, true);
          } else {
            const animKey = `${cat.texKey}_${dyP < 0 ? 'walk_up' : 'walk_down'}`;
            if (sp.anims.currentAnim?.key !== animKey) sp.play(animKey, true);
          }
          const d = Math.round(sp.y);
          cat.shadow.setPosition(sp.x, sp.y - 1).setDepth(Math.max(1, d - 0.5));
          sp.setDepth(d);
          continue;
        }
      }
      // 玩家靠近时轻轻喵一声 + 冒爱心
      if (this.playerRig && time >= cat.nextMeowAt) {
        const distToPlayer = Phaser.Math.Distance.Between(sp.x, sp.y, this.playerRig.x, this.playerRig.y);
        if (distToPlayer < 40) {
          cat.nextMeowAt = time + 4800;
          cat.state = 'idle';
          cat.stateUntil = time + 1800;
          sp.play(`${cat.texKey}_meow`, true);
          this.spawnCatHeart(sp.x, sp.y, Math.random() < 0.5 ? '喵~' : '♥');
        }
      }

      if (cat.state === 'walk') {
        const dx = cat.targetX - sp.x;
        const dy = cat.targetY - sp.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 4 || time >= cat.stateUntil) {
          cat.state = 'idle';
          cat.stateUntil = time + Phaser.Math.Between(2200, 4800);
          sp.play(`${cat.texKey}_${Math.random() < 0.4 ? 'wash' : 'idle'}`, true);
        } else {
          const step = cat.speed * dt;
          sp.x += (dx / dist) * step;
          sp.y += (dy / dist) * step;
          if (Math.abs(dx) >= Math.abs(dy)) {
            cat.facingLeft = dx < 0;
            const animKey = `${cat.texKey}_${dx < 0 ? 'walk_left' : 'walk_right'}`;
            if (sp.anims.currentAnim?.key !== animKey) sp.play(animKey, true);
          } else {
            const animKey = `${cat.texKey}_${dy < 0 ? 'walk_up' : 'walk_down'}`;
            if (sp.anims.currentAnim?.key !== animKey) sp.play(animKey, true);
          }
        }
      } else if (time >= cat.stateUntil) {
        const nearFire =
          this.campfireLit &&
          Phaser.Math.Distance.Between(sp.x, sp.y, this.campfirePos.x, this.campfirePos.y) < 90;
        const roll = Math.random();
        if (roll < (nearFire ? 0.38 : 0.22)) {
          cat.state = 'sleep';
          cat.stateUntil = time + Phaser.Math.Between(4500, 8800);
          sp.play(`${cat.texKey}_${cat.facingLeft ? 'sleep_l' : 'sleep_r'}`, true);
        } else {
          const ang = Phaser.Math.FloatBetween(0, Math.PI * 2);
          const rad = Phaser.Math.FloatBetween(24, cat.radius);
          cat.targetX = Phaser.Math.Clamp(cat.homeX + Math.cos(ang) * rad, 120, WORLD_W - 120);
          cat.targetY = Phaser.Math.Clamp(cat.homeY + Math.sin(ang) * rad, 120, WORLD_H - 120);
          cat.state = 'walk';
          cat.stateUntil = time + 4500;
        }
      }

      const d = Math.round(sp.y);
      cat.shadow.setPosition(sp.x, sp.y - 1).setDepth(Math.max(1, d - 0.5));
      sp.setDepth(d);
    }
  }

  private buildStations(): void {
    // 坐标严格对齐 forest-outpost.tmj「功能点位」层
    const defs: {
      id: string;
      label: string;
      shortTitle: string;
      x: number;
      y: number;
      accent: number;
      icon: string;
    }[] = [
      { id: 'stash', label: '打开特勤仓库与整备', shortTitle: '特勤仓库', x: 167, y: 347, accent: 0x38bdf8, icon: 'STASH' },
      { id: 'recruit', label: '切换异世界人物专精', shortTitle: '异世界专精', x: 331, y: 355, accent: 0xa78bfa, icon: 'AGENT' },
      { id: 'wardrobe', label: '打开营地换装柜', shortTitle: '换装柜', x: 387, y: 302, accent: 0x34d399, icon: 'LOOK' },
      { id: 'squad', label: '好友组队联机', shortTitle: '组队电台', x: 547, y: 269, accent: 0x60a5fa, icon: 'SQUAD' },
      { id: 'safebox', label: '安全箱扩容', shortTitle: '安全箱', x: 406, y: 377, accent: 0xf59e0b, icon: 'SAFE' },
      { id: 'trader', label: '黑市商人', shortTitle: '黑市商人', x: 227, y: 660, accent: 0xfacc15, icon: 'SHOP' },
      { id: 'deploy', label: '选择战区出发', shortTitle: '战区出发', x: 755, y: 730, accent: 0x22c55e, icon: 'DEPLOY' },
    ];

    this.stations = defs.map((d) => {
      const { x, y } = d;
      const isTent = d.id === 'safebox' || d.id === 'stash' || d.id === 'recruit' || d.id === 'wardrobe';
      let outlineImg: Phaser.GameObjects.Image | undefined;

      // 黑市商人 NPC（使用 mi_Premade_Character_32x32_19，站立不动面向南 + 1px 白色外描边）
      if (d.id === 'trader' && this.textures.exists('limezu_npc_trader')) {
        if (!this.anims.exists('limezu_npc_trader_idle_down')) {
          this.anims.create({
            key: 'limezu_npc_trader_idle_down',
            frames: this.anims.generateFrameNumbers('limezu_npc_trader', { start: 42, end: 47 }),
            frameRate: 4,
            repeat: -1,
          });
        }
        const nx = x;
        const ny = y - 16;
        this.add.ellipse(nx, ny + 13, 24, 9, 0x000000, 0.35).setDepth(ny - 1);
        this.add
          .sprite(nx, ny + 4, 'limezu_npc_trader', 3)
          .setOrigin(0.5, 0.85)
          .setScale(1.0)
          .setDepth(ny)
          .play('limezu_npc_trader_idle_down');
        const npcCol = this.add.rectangle(nx, ny, 20, 14, 0x000000, 0);
        this.physics.add.existing(npcCol, true);
        this.wallGroup.add(npcCol);

        // 生成 1px 白色像素外轮廓描边（平时隐藏，走近亮起）
        const srcImg = this.textures.get('limezu_npc_trader').getSourceImage() as HTMLImageElement;
        if (srcImg && srcImg.width >= 128 && srcImg.height >= 64) {
          const frameCanvas = document.createElement('canvas');
          frameCanvas.width = 32;
          frameCanvas.height = 64;
          const fctx = frameCanvas.getContext('2d');
          if (fctx) {
            fctx.drawImage(srcImg, 96, 0, 32, 64, 0, 0, 32, 64);
            const oKey = '__outline_npc_trader';
            if (this.textures.exists(oKey)) this.textures.remove(oKey);
            const oCanvas = createWhiteOutlineCanvas(frameCanvas);
            if (this.textures.addCanvas(oKey, oCanvas)) {
              outlineImg = this.add
                .image(nx, ny + 5, oKey)
                .setOrigin(0.5, 0.85)
                .setScale(1.0)
                .setDepth(ny + 0.05)
                .setVisible(false);
            }
          }
        }
      }

      // 帐内标签随揭顶一同显现；平时干净文字标签，无地上彩色边框
      const title = this.add
        .text(x, d.id === 'trader' ? y - 76 : y - 22, d.shortTitle, worldTextStyle('10px', '#f8fafc', 2.5))
        .setOrigin(0.5)
        .setDepth(1600)
        .setAlpha(isTent ? 0 : 1);

      return { id: d.id, label: d.label, shortTitle: d.shortTitle, x, y, accent: d.accent, title, indoors: isTent, outlineImg };
    });
  }

  private buildShootingRangeTargets(loaded: LoadedTiledMap): void {
    const configs: Record<string, { label: string; armorLevel: GearTier; cropX: number }> = {
      t1: { label: 'Lv1 轻甲靶', armorLevel: 1, cropX: 224 },
      t3: { label: 'Lv3 战术靶', armorLevel: 3, cropX: 256 },
      t5: { label: 'Lv5 重甲靶', armorLevel: 5, cropX: 288 },
    };
    const markers = loaded.raw.layers.find((layer) => layer.name === '靶位')?.objects ?? [];
    const texture = this.textures.get('hideout_range');
    this.targets = markers.filter((marker) => marker.name && configs[marker.name]).map((marker) => {
      const id = marker.name!;
      const c = configs[id];
      const { x, y } = marker;
      if (!texture.has(id)) texture.add(id, 0, c.cropX, 24, 32, 56);
      const sprite = this.add.image(x, y, texture.key, id).setOrigin(0.5, 0.72).setDepth(y);
      this.add.ellipse(x, y + 8, 22, 8, 0x000000, 0.4).setDepth(y - 1);

      this.add
        .text(x, y - 42, c.label, worldTextStyle('9px', '#e2e8f0', 2))
        .setOrigin(0.5)
        .setDepth(650);

      // 护甲条 + 血条
      this.add.rectangle(x - 16, y - 31, 32, 3, 0x0f172a).setOrigin(0, 0.5).setDepth(650);
      const armFill = this.add.rectangle(x - 16, y - 31, 32, 3, 0x38bdf8).setOrigin(0, 0.5).setDepth(651);
      this.add.rectangle(x - 16, y - 27, 32, 3, 0x0f172a).setOrigin(0, 0.5).setDepth(650);
      const hpFill = this.add.rectangle(x - 16, y - 27, 32, 3, 0xef4444).setOrigin(0, 0.5).setDepth(651);

      return {
        id,
        label: c.label,
        armorLevel: c.armorLevel,
        armorState: createArmorState(c.armorLevel),
        maxHp: 100,
        hp: 100,
        x,
        y,
        sprite,
        hpFill,
        armFill,
        resetAt: 0,
      };
    });
  }

  private buildPlayer(): void {
    // 出生在林地前哨营地中央偏南（左侧可见大帐篷，北侧木平台，右侧靶场，南侧出发车）
    const startX = 630;
    const startY = 540;
    this.playerRig = this.add.container(startX, startY).setDepth(startY);
    this.physics.add.existing(this.playerRig);
    const body = this.playerRig.body as Phaser.Physics.Arcade.Body;
    body.setSize(18, 16);
    body.setOffset(-9, 2);
    body.setCollideWorldBounds(true);

    const opDef = getOperatorDef(this.operatorId);
    const sheetKey = this.textures.exists(opDef.sheetKey) ? opDef.sheetKey : 'limezu_scout_1';
    const isLmz = sheetKey.startsWith('limezu_');
    const playerShadow = this.add.ellipse(0, isLmz ? 13 : 10, 22, 8, 0x000000, 0.32);
    this.playerBody = this.add.sprite(0, isLmz ? 4 : 0, sheetKey, isLmz ? 3 : 0);
    if (isLmz) {
      this.playerBody.setOrigin(0.5, 0.85).setScale(1.0);
    } else {
      this.playerBody.setScale(0.55);
    }
    this.playerWeaponSprite = this.add.image(8, -2, 'weapon_knife').setScale(0.32);
    this.playerHandGrip = this.add
      .rectangle(8, -2, 5, 5, 0xf2c6a0, 1)
      .setStrokeStyle(1, 0x2c2430, 1)
      .setVisible(false);

    this.playerRig.add([
      playerShadow,
      this.playerBody,
      this.playerWeaponSprite,
      this.playerHandGrip,
    ]);
    this.refreshLoadoutVisuals();

    const savedWardrobe = loadSavedWardrobe();
    if (savedWardrobe.enabled) {
      void applyWardrobeTextureToScene(this, savedWardrobe).then((key) => {
        if (!key || !this.playerBody || !this.scene?.isActive()) return;
        this.useCustomWardrobe = true;
        this.refreshLoadoutVisuals();
      });
    }

    this.physics.add.collider(this.playerRig, this.wallGroup);
  }

  private refreshLoadoutVisuals(): void {
    const opDef = getOperatorDef(this.operatorId);
    const sheetKey =
      this.useCustomWardrobe && this.textures.exists(WARDROBE_TEXTURE_KEY)
        ? WARDROBE_TEXTURE_KEY
        : this.textures.exists(opDef.sheetKey)
        ? opDef.sheetKey
        : 'limezu_scout_1';
    const isLmz = sheetKey.startsWith('limezu_');
    if (this.playerBody && this.playerBody.texture.key !== sheetKey) {
      this.playerBody.setTexture(sheetKey, isLmz ? 3 : 0);
      if (isLmz) {
        this.playerBody.setOrigin(0.5, 0.85).setPosition(0, 4).setScale(1.0);
      } else {
        this.playerBody.setOrigin(0.5, 0.5).setPosition(0, 0).setScale(0.55);
      }
    }
    const wDef = this.loadout.weapon ? getItemDef(this.loadout.weapon) : null;
    if (wDef?.rigVisual) {
      const isKnifeOnly = wDef.id === 'weapon_knife';
      const isMelee = isKnifeOnly || (wDef.weaponStats?.magSize === 0 && !wDef.weaponStats?.ballisticsKey);
      this.playerWeaponSprite
        .setTexture(wDef.rigVisual.textureKey)
        .setScale(isKnifeOnly ? 0.44 : isMelee ? (wDef.rigVisual.scale ?? 0.90) * 0.90 : (wDef.rigVisual.scale ?? 0.4) * 0.92);
    } else {
      this.playerWeaponSprite.setVisible(false);
    }
    const showWeapon = !this.weaponHolstered && Boolean(this.loadout.weapon);
    this.playerWeaponSprite.setVisible(showWeapon);
    this.playerHandGrip?.setVisible(showWeapon);
  }

  private getActiveBallistics(): WeaponBallisticsDef | null {
    if (this.usingKnife || !this.loadout.weapon) return null;
    const def = getItemDef(this.loadout.weapon);
    const key = def.weaponStats?.ballisticsKey;
    return key ? WEAPON_BALLISTICS[key] ?? null : null;
  }

  private resetMagToFull(): void {
    const b = this.getActiveBallistics();
    this.ammoInMag = b ? (b.infiniteAmmo ? 0 : b.magSize) : 0;
  }

  private bindInputs(): void {
    const kb = this.input.keyboard!;
    this.keys = {
      W: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      A: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      S: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      D: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      E: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      R: kb.addKey(Phaser.Input.Keyboard.KeyCodes.R),
      X: kb.addKey(Phaser.Input.Keyboard.KeyCodes.X),
      ONE: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE),
      TWO: kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO),
      UP: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      DOWN: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      LEFT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      RIGHT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
    };
    kb.on('keydown-F9', () => {
      if (this.isPausedByUi || !this.sys?.isActive()) return;
      this.weather?.cycleWeather(true);
    });
    kb.on('keydown-F8', () => {
      if (this.isPausedByUi || !this.sys?.isActive()) return;
      this.lighting?.cycleTimeOfDay(true);
    });
    kb.on('keydown-F', () => {
      if (this.isPausedByUi || !this.sys?.isActive()) return;
      this.pickupOrTrade();
    });
    kb.on('keydown-L', () => {
      if (this.isPausedByUi || !this.sys?.isActive()) return;
      this.lighting?.toggleFlashlight(true);
    });
    this.input.on('wheel', (_pointer: Phaser.Input.Pointer, _gameObjects: unknown[], _dx: number, dy: number) => {
      if (this.isPausedByUi || !this.sys?.isActive() || Math.abs(dy) < 2) return;
      if (this.meleeTestMode && useAuthStore().isAdmin) {
        const now = this.time.now;
        if (now - this.lastWeaponWheelAt < 90) return;
        this.lastWeaponWheelAt = now;
        const len = this.meleeTestList.length;
        this.meleeTestIndex = (this.meleeTestIndex + (dy > 0 ? 1 : -1) + len) % len;
        this.equipMeleeTestWeapon(this.meleeTestIndex);
        return;
      }
      if (Math.abs(dy) < 4) return;
      const now = this.time.now;
      if (now - this.lastWeaponWheelAt < 180) return;
      this.lastWeaponWheelAt = now;
      const store = useGameStore();
      if (store.cyclePocketWeapon(dy > 0 ? 1 : -1)) {
        this.loadout = { ...store.loadout };
        this.usingKnife = false;
        this.setWeaponHolstered(false);
        this.axeChargeActive = false;
        this.knifeChargeActive = false;
        this.axeChargeGfx?.clear();
        this.knifeIndicatorGfx?.clear();
        this.refreshLoadoutVisuals();
        this.syncRangeHud();
        const wId = store.loadout.weapon;
        if (wId) {
          eventBus.emit('hideout:toast', `已切换武器：${getItemDef(wId).shortName}`);
        }
      }
    });
  }

  private bindEvents(): void {
    this.unbindFns.push(
      eventBus.on('hideout:shoot', (shot) => {
        const mp = useMultiplayerStore();
        const room = mp.currentRoom;
        if (!room || room.status !== 'lobby' || shot.code !== room.code || shot.hostId !== room.hostId) return;
        this.lighting?.triggerMuzzleFlash(shot.x, shot.y, 92);
        const flash = this.add.circle(shot.x, shot.y, 3.2, 0xfef08a, 0.9).setDepth(710);
        this.tweens.add({ targets: flash, scale: 1.5, alpha: 0, duration: 55, onComplete: () => flash.destroy() });
        const bSprite = this.createTracerBullet(shot.x, shot.y, shot.angle, shot.weaponId || 'weapon_pistol', 0x38bdf8);
        this.bullets.push({
          sprite: bSprite,
          vx: Math.cos(shot.angle) * shot.speed,
          vy: Math.sin(shot.angle) * shot.speed,
          damage: 0,
          penetrationLevel: 1,
          expiresAt: this.time.now + shot.durationMs,
        });
        if (shot.weaponId) soundEngine.playShot?.(shot.weaponId);
      }),
      eventBus.on('hideout:paused', (paused) => {
        if (!this.sys?.isActive()) return;
        this.isPausedByUi = paused;
        this.pointerGuardUntil = this.time.now + 300;
        this.touchAimState.firing = false;
        if (this.input?.activePointer) {
          this.input.activePointer.isDown = false;
        }
        if (paused && this.playerRig?.body) {
          (this.playerRig.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
        }
      }),
      eventBus.on('player:drop-item', ({ item }) => {
        if (!this.sys?.isActive()) return;
        this.pointerGuardUntil = this.time.now + 400;
        this.touchAimState.firing = false;
        if (this.input?.activePointer) {
          this.input.activePointer.isDown = false;
        }
        this.spawnDroppedItem(item.defId, item.quantity);
      }),
      eventBus.on('hideout:loadout-updated', ({ loadout, ammoLevel, operatorId }) => {
        if (!this.sys?.isActive() || !this.playerBody) return;
        this.loadout = { ...loadout };
        this.ammoLevel = ammoLevel;
        this.operatorId = operatorId;
        this.usingKnife = !this.loadout.weapon;
        this.isReloading = false;
        this.reloadTimer?.remove(false);
        this.resetMagToFull();
        this.refreshLoadoutVisuals();
        this.syncRangeHud();
      }),
      eventBus.on('hideout:melee-test', (enabled) => {
        if (!useAuthStore().isAdmin) return;
        this.meleeTestMode = enabled;
        if (enabled) {
          this.meleeTestSavedWeapon = this.loadout.weapon;
          const curIdx = this.loadout.weapon ? this.meleeTestList.indexOf(this.loadout.weapon) : -1;
          this.meleeTestIndex = curIdx >= 0 ? curIdx : 0;
          this.equipMeleeTestWeapon(this.meleeTestIndex);
        } else {
          this.loadout.weapon = this.meleeTestSavedWeapon;
          this.meleeTestSavedWeapon = null;
          this.refreshLoadoutVisuals();
          this.syncRangeHud();
          eventBus.emit('hideout:toast', '已退出近战测试模式，恢复原装备武器');
        }
      }),
      eventBus.on('hideout:melee-test-step', (step) => {
        if (!this.meleeTestMode || !useAuthStore().isAdmin || this.isPausedByUi || !this.sys?.isActive()) return;
        const now = this.time.now;
        if (now - this.lastWeaponWheelAt < 90) return;
        this.lastWeaponWheelAt = now;
        const len = this.meleeTestList.length;
        this.meleeTestIndex = (this.meleeTestIndex + step + len) % len;
        this.equipMeleeTestWeapon(this.meleeTestIndex);
      }),
      eventBus.on('hideout:wardrobe-updated', (sel) => {
        if (!this.sys?.isActive() || !this.playerBody) return;
        if (!sel.enabled) {
          this.useCustomWardrobe = false;
          this.refreshLoadoutVisuals();
          return;
        }
        void applyWardrobeTextureToScene(this, sel).then((key) => {
          if (!key || !this.playerBody || !this.sys?.isActive()) return;
          this.useCustomWardrobe = true;
          this.playerBody.setTexture(key, 3).setOrigin(0.5, 0.85).setPosition(0, 4).setScale(1.0);
          this.refreshLoadoutVisuals();
        });
      }),
      eventBus.on('touch:move', (vec) => {
        this.touchMoveVec = vec;
        if (Math.hypot(vec.x, vec.y) > 0.05) {
          this.useTouchAim = true;
        }
      }),
      eventBus.on('touch:aim', (aim) => {
        this.useTouchAim = true;
        this.touchAimState = aim;
      }),
      eventBus.on('touch:action', ({ type }) => {
        if (this.isPausedByUi || !this.sys?.isActive()) return;
        if (type === 'interact') {
          if (this.carriedBall) this.releaseCarriedBall(this.time.now);
          else this.tryInteractNearest();
        } else if (type === 'pickup') {
          this.pickupOrTrade();
        } else if (type === 'reload') {
          this.startReload();
        } else if (type === 'weapon') {
          if (this.loadout.weapon) {
            this.usingKnife = false;
            this.setWeaponHolstered(false);
            this.syncRangeHud();
          }
        } else if (type === 'knife') {
          this.usingKnife = true;
          this.setWeaponHolstered(false);
          this.syncRangeHud();
        } else if (type === 'holster') {
          this.setWeaponHolstered(!this.weaponHolstered);
        }
      })
    );

    const clearPresence = () => {
      const mp = useMultiplayerStore();
      const room = mp.currentRoom;
      if (room && this.hideoutRoom === `${room.code}/${room.hostId}`) {
        mp.sendWs('hideout:pose', { code: room.code, hostId: room.hostId, pose: null });
      }
      this.teammates.clear();
      this.hideoutRoom = '';
      this.lastPose = undefined;
      this.events.off('destroy', clearPresence);
    };
    this.events.once('destroy', clearPresence);
    this.events.once('shutdown', () => {
      clearPresence();
      this.weather?.destroy();
      this.weather = undefined;
      this.lighting?.destroy();
      this.lighting = undefined;
      for (const fn of this.unbindFns) fn();
      this.unbindFns = [];
    });
  }

  private getNearestStation(): HideoutStation | null {
    let best: HideoutStation | null = null;
    let bestDist = 58;
    const body = this.playerRig.body as Phaser.Physics.Arcade.Body;
    const inTent = this.tentRevealRect?.contains(body.center.x, body.center.y);
    for (const s of this.stations) {
      if (s.indoors && !inTent) continue;
      const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, s.x, s.y);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  private buildGroundPickups(): void {
    const specs: { id: string; defId: string; texKey: string; name: string; x: number; y: number }[] = [
      { id: 'ball', defId: 'collectible_basketball', texKey: 'collectible_basketball', name: '校园篮球', x: 374, y: 540 },
      { id: 'bino', defId: 'collectible_binoculars', texKey: 'collectible_binoculars', name: '军用望远镜', x: 1037, y: 374 },
    ];
    this.pickups = [];
    for (const s of specs) {
      if (!this.textures.exists(s.texKey)) continue;
      this.addGroundPickup(s.id, s.defId, s.texKey, s.name, s.x, s.y);
    }
  }

  private registerWorldPropPickups(
    loaded: LoadedTiledMap,
    placedProps: {
      obj: TiledYSortObject;
      image: Phaser.GameObjects.Image;
      x: number;
      bottomY: number;
      width: number;
      height: number;
      depth: number;
      layerName: string;
      canvas: HTMLCanvasElement;
    }[]
  ): void {
    const reserved: { x: number; y: number; r: number }[] = [
      ...this.stations.map((s) => ({ x: s.x, y: s.y, r: 42 })),
      { x: this.lanternPos.x, y: this.lanternPos.y, r: 28 },
      { x: this.campfirePos.x, y: this.campfirePos.y, r: 34 },
      { x: 467, y: 567, r: 20 },
      { x: 344, y: 314, r: 28 },
    ];
    for (const p of placedProps) {
      const cx = p.x + p.width / 2;
      const cy = p.bottomY - p.height * 0.35;
      if (this.stations.some(st => st.targetObject === p.obj.id)) continue;
      if (reserved.some((pt) => Math.hypot(cx - pt.x, cy - pt.y) < pt.r)) continue;
      const pickup = resolveTiledPickup(loaded, p.obj, `prop_hideout_${p.obj.gid}`);
      if (!pickup) continue;
      const { id: defId, name } = pickup;
      const oKey = `__outline_world_prop_${p.obj.id}`;
      if (this.textures.exists(oKey)) this.textures.remove(oKey);
      let outline: Phaser.GameObjects.Image | undefined;
      if (this.textures.addCanvas(oKey, createWhiteOutlineCanvas(p.canvas))) {
        outline = this.add
          .image(p.x - 1, p.bottomY + 1, oKey)
          .setOrigin(0, 1)
          .setDepth(p.depth + 0.05)
          .setVisible(false);
      }
      this.pickups.push({
        id: `world_prop_${p.obj.id}`,
        defId,
        name,
        x: cx,
        y: p.bottomY,
        sprite: p.image,
        outline,
        footprint: new Phaser.Geom.Rectangle(p.x, p.bottomY - Math.min(p.height, 28), p.width, Math.min(p.height, 28)),
        collected: false,
      });
    }
  }

  private addGroundPickup(
    id: string,
    defId: string,
    texKey: string,
    name: string,
    x: number,
    y: number
  ): void {
    if (!this.textures.exists(texKey)) return;
    let scale = 0.9;
    let bottomPad = 0;
    let visW = 20;
    let visH = 20;
    let outline: Phaser.GameObjects.Image | undefined;
    const srcImg = this.textures.get(texKey).getSourceImage() as HTMLImageElement;
    if (srcImg && srcImg.width > 0 && srcImg.height > 0) {
      const tmp = document.createElement('canvas');
      tmp.width = srcImg.width;
      tmp.height = srcImg.height;
      const ctx = tmp.getContext('2d');
      if (ctx) {
        ctx.drawImage(srcImg, 0, 0);
        const imgData = ctx.getImageData(0, 0, tmp.width, tmp.height).data;
        let minX = tmp.width;
        let maxX = -1;
        let minY = tmp.height;
        let maxY = -1;
        for (let py = 0; py < tmp.height; py++) {
          for (let px = 0; px < tmp.width; px++) {
            if (imgData[(py * tmp.width + px) * 4 + 3] > 20) {
              if (px < minX) minX = px;
              if (px > maxX) maxX = px;
              if (py < minY) minY = py;
              if (py > maxY) maxY = py;
            }
          }
        }
        if (maxY >= minY && maxX >= minX) {
          bottomPad = tmp.height - 1 - maxY;
          visW = maxX - minX + 1;
          visH = maxY - minY + 1;
          const visMax = Math.max(visW, visH);
          const idKey = `${defId} ${texKey}`.toLowerCase();
          if (defId.startsWith('prop_')) {
            // 场景物件保持与拾取前 Tiled 地图原图 1:1 的真实尺寸
            scale = 1;
          } else {
            const targetPx = idKey.includes('weapon_')
              ? 28
              : idKey.includes('helmet_')
              ? 18
              : idKey.includes('armor_') || idKey.includes('bag_')
              ? 24
              : 22;
            scale = Math.min(1, targetPx / Math.max(1, visMax));
          }
        }
        const oKey = `__outline_pickup_${id}`;
        if (this.textures.exists(oKey)) this.textures.remove(oKey);
        if (this.textures.addCanvas(oKey, createWhiteOutlineCanvas(tmp))) {
          outline = this.add
            .image(x, y + 1 + bottomPad * scale, oKey)
            .setOrigin(0.5, 1)
            .setScale(scale)
            .setDepth(y + 0.05)
            .setVisible(false);
        }
      }
    }
    const isWorldProp = defId.startsWith('prop_');
    const shadowW = isWorldProp ? Math.max(18, Math.min(48, Math.round(visW * scale * 0.85))) : 18;
    const shadowH = isWorldProp ? Math.max(6, Math.min(16, Math.round(visH * scale * 0.22))) : 6;
    const shadow = this.add.ellipse(x, y + 1, shadowW, shadowH, 0x000000, 0.32).setDepth(y - 1);
    const sprite = this.add
      .image(x, y + bottomPad * scale, texKey)
      .setOrigin(0.5, 1)
      .setScale(scale)
      .setDepth(y);
    let footprint: Phaser.Geom.Rectangle | undefined;
    if (isWorldProp) {
      const colW = Math.max(16, Math.min(Math.round(visW * scale), 48));
      const colH = Math.max(10, Math.min(Math.round(visH * scale * 0.42), 24));
      const colX = x;
      const colY = y - colH / 2;
      const colRect = new Phaser.Geom.Rectangle(colX - colW / 2, y - colH, colW, colH);
      const colBody = this.add.rectangle(colX, colY, colW, colH, 0xff00ff, 0);
      this.wallGroup.add(colBody);
      this.worldColliders.push({ body: colBody, rect: colRect });
      this.wallGroup.refresh();
      footprint = colRect;
    }
    this.pickups.push({
      id,
      defId,
      name,
      x,
      y,
      sprite,
      shadow,
      outline,
      footprint,
      collected: false,
    });
    // 若丢下的是提灯类物品，自动赋予动态暖光光源
    if (/lantern|提灯|露营灯/.test(`${defId} ${name}`.toLowerCase())) {
      this.lighting?.addLight({
        id: `pickup_lantern_${id}`,
        x,
        y: y - 10,
        color: defId.includes('red') ? 0xff9f5a : 0xffc460,
        radius: 120,
        intensity: 0.92,
        flicker: true,
      });
    }
  }

  private spawnDroppedItem(defId: string, quantity = 1): void {
    if (!this.playerRig) return;
    const def = getItemDef(defId);
    const isWorldProp = defId.startsWith('prop_');
    let x = Math.round(this.playerRig.x + Phaser.Math.Between(-18, 18));
    let y = Math.round(this.playerRig.y + Phaser.Math.Between(12, 22));
    if (isWorldProp) {
      // 场景物件带空气墙，丢在玩家面朝方向前方安全距离，避免把玩家卡在碰撞盒里
      const off =
        this.lastFacingDir === 'up'
          ? { dx: 0, dy: -38 }
          : this.lastFacingDir === 'left'
            ? { dx: -40, dy: 4 }
            : this.lastFacingDir === 'right'
              ? { dx: 40, dy: 4 }
              : { dx: 0, dy: 38 };
      x = Math.round(this.playerRig.x + off.dx);
      y = Math.round(this.playerRig.y + off.dy);
    }
    const id = `drop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const name = quantity > 1 ? `${def.shortName} ×${quantity}` : def.shortName;
    const iconKey = def.icon ? `item_icon:${def.icon}` : '';

    if (iconKey && this.textures.exists(iconKey)) {
      this.addGroundPickup(id, defId, iconKey, name, x, y);
      this.lighting?.notify(`已丢弃 ${name}`);
      return;
    }
    if (def.icon) {
      this.load.image(iconKey, def.icon);
      this.load.once(`filecomplete-image-${iconKey}`, () => {
        if (!this.sys?.isActive()) return;
        this.addGroundPickup(id, defId, iconKey, name, x, y);
        this.lighting?.notify(`已丢弃 ${name}`);
      });
      this.load.start();
    }
  }

  private getNearestPickup(): HideoutPickup | null {
    // 只有收起武器（空手状态）时才能高亮并拾取收藏品
    if (!this.playerRig || !this.weaponHolstered) return null;
    let best: HideoutPickup | null = null;
    let bestDist = 48;
    for (const p of this.pickups) {
      if (p.collected) continue;
      const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, p.x, p.y - 6);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  private isNearLantern(): boolean {
    if (!this.tentLanternImg || this.carryingLantern || this.lanternStowed || !this.playerRig) return false;
    return (
      Phaser.Math.Distance.Between(
        this.playerRig.x,
        this.playerRig.y,
        this.lanternPos.x,
        this.lanternPos.y - 6
      ) <= 50
    );
  }

  private isNearCampfire(): boolean {
    if (!this.campfireSprite || !this.playerRig) return false;
    return (
      Phaser.Math.Distance.Between(
        this.playerRig.x,
        this.playerRig.y,
        this.campfirePos.x,
        this.campfirePos.y - 8
      ) <= 54
    );
  }

  private setCampfireLit(lit: boolean, withSteam = false): void {
    this.campfireLit = lit;
    if (this.campfireSprite) {
      this.campfireSprite.setVisible(lit);
      if (lit) {
        this.campfireSprite.play('camp_fire_burn');
      } else {
        this.campfireSprite.stop();
      }
    }
    this.lighting?.setLightEnabled('campfire', lit);
    if (withSteam) {
      for (let i = 0; i < 6; i++) {
        const puff = this.add
          .circle(
            this.campfirePos.x + Phaser.Math.Between(-10, 10),
            this.campfirePos.y - 10,
            Phaser.Math.Between(3, 5),
            0xe2e8f0,
            0.65
          )
          .setDepth(560);
        this.tweens.add({
          targets: puff,
          y: puff.y - Phaser.Math.Between(18, 32),
          scale: 2.1,
          alpha: 0,
          duration: 620,
          ease: 'Sine.Out',
          onComplete: () => puff.destroy(),
        });
      }
    }
  }

  private isLanternPickup(p: HideoutPickup): boolean {
    return /lantern|提灯|露营灯/.test(`${p.defId} ${p.name}`.toLowerCase());
  }

  private getNearestLanternPickup(): HideoutPickup | null {
    if (!this.playerRig || this.carriedLanternPickup) return null;
    let best: HideoutPickup | null = null;
    let bestDist = 48;
    for (const p of this.pickups) {
      if (p.collected || !this.isLanternPickup(p)) continue;
      const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, p.sprite.x, p.sprite.y);
      if (d <= bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  private isBallPickup(p: HideoutPickup): boolean {
    return /ball|篮球|足球|排球|沙滩球|球/.test(`${p.defId} ${p.name}`.toLowerCase());
  }

  private getNearestBall(): HideoutPickup | null {
    if (!this.playerRig || this.carriedBall) return null;
    let best: HideoutPickup | null = null;
    let bestDist = 48;
    for (const p of this.pickups) {
      if (p.collected || !this.isBallPickup(p)) continue;
      const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, p.sprite.x, p.sprite.y);
      if (d <= bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  private releaseCarriedBall(time: number): void {
    const ball = this.carriedBall;
    if (!ball) return;
    const heldMs = this.ballChargeStartAt > 0 ? time - this.ballChargeStartAt : 0;
    this.ballChargeStartAt = 0;
    this.ballChargeGfx?.clear();
    this.carriedBall = null;

    if (heldMs < 220) {
      // 短按 E：轻轻放在脚边地面
      const dropX = Phaser.Math.Clamp(this.playerRig.x + Math.cos(this.aimAngle) * 20, 60, WORLD_W - 60);
      const dropY = Phaser.Math.Clamp(this.playerRig.y + Math.sin(this.aimAngle) * 14 + 4, 60, WORLD_H - 60);
      ball.sprite.setPosition(dropX, dropY).setDepth(Math.round(dropY));
      ball.outline?.setPosition(dropX, dropY).setDepth(Math.round(dropY) + 0.05);
      ball.shadow?.setPosition(dropX, dropY + 2).setVisible(true).setDepth(Math.max(1, Math.round(dropY) - 0.5));
      soundEngine.playHit?.(true);
      return;
    }

    // 长按 E 松手：中等舒适抛投距离（轻抛约 1.5 格，满蓄力约 4.5~5 格 ≈ 150px）
    const power = Phaser.Math.Clamp((heldMs - 220) / 880, 0.15, 1);
    const speed = 85 + power * 125;
    const ang = this.aimAngle;
    const sx = this.playerRig.x + Math.cos(ang) * 12;
    const sy = this.playerRig.y + Math.sin(ang) * 6;
    ball.sprite.setPosition(sx, sy);
    ball.shadow?.setVisible(true);
    this.flyingBalls.push({
      pickup: ball,
      groundX: sx,
      groundY: sy,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      z: 9,
      vz: 90 + power * 70,
    });
    soundEngine.playHit?.(true);
  }

  private updateBallPhysics(time: number, dt: number): void {
    if (this.carriedLanternPickup) {
      const lp = this.carriedLanternPickup;
      const facingLeft = this.lastFacingDir === 'left';
      const facingUp = this.lastFacingDir === 'up';
      const handCenterX = this.playerRig.x + (facingLeft ? -10 : 10);
      const handCenterY = this.playerRig.y + (facingUp ? -10 : -2);
      const sp = lp.sprite;
      const hx = handCenterX + (sp.originX - 0.5) * sp.displayWidth;
      const hy = handCenterY + (sp.originY - 0.5) * sp.displayHeight;
      const playerDepth = (this.playerRig.body as Phaser.Physics.Arcade.Body)?.bottom ?? this.playerRig.y + 12;
      sp.setPosition(hx, hy).setDepth(playerDepth + (facingUp ? -2 : 4));
      lp.outline?.setVisible(false);
      lp.shadow?.setVisible(false);
      this.lighting?.updateLightPosition(`pickup_lantern_${lp.id}`, handCenterX, handCenterY - 6);
    }

    // 1) 手持球：按球体中心对齐到角色真实手部坐标（与武器握持点 playerRig.x±8, y-2 一致）
    if (this.carriedBall) {
      const sp = this.carriedBall.sprite;
      const facingLeft = this.lastFacingDir === 'left';
      const facingUp = this.lastFacingDir === 'up';
      const facingDown = this.lastFacingDir === 'down';
      const handCenterX = this.playerRig.x + (facingLeft ? -9 : facingUp || facingDown ? 0 : 9);
      const handCenterY = this.playerRig.y + (facingUp ? -10 : facingDown ? 6 : -1);
      // 根据当前精灵的 originY 换算出放置坐标，确保球的视觉中心恰好在手里
      const hx = handCenterX + (sp.originX - 0.5) * sp.displayWidth;
      const hy = handCenterY + (sp.originY - 0.5) * sp.displayHeight;
      // playerRig 的深度为 body.bottom（高于 playerRig.y），需相对 playerRig.depth 偏移，避免朝下移动时被角色遮挡
      const playerDepth = (this.playerRig.body as Phaser.Physics.Arcade.Body)?.bottom ?? this.playerRig.y + 12;
      sp.setPosition(hx, hy).setDepth(playerDepth + (facingUp ? -2 : 4));
      this.carriedBall.outline?.setVisible(false);
      this.carriedBall.shadow?.setVisible(false);

      if (!this.ballChargeGfx) {
        this.ballChargeGfx = this.add.graphics().setDepth(940);
      }
      const g = this.ballChargeGfx;
      g.clear();
      if (this.ballChargeStartAt > 0) {
        const heldMs = time - this.ballChargeStartAt;
        if (heldMs >= 160) {
          const power = Phaser.Math.Clamp((heldMs - 220) / 880, 0, 1);
          // 瞄准方向虚线（与中等抛投实际落点大致对应）
          const lineLen = 22 + power * 76;
          g.lineStyle(2, power > 0.8 ? 0xfb7185 : 0xfbbf24, 0.85);
          for (let d = 14; d < lineLen; d += 12) {
            const x1 = this.playerRig.x + Math.cos(this.aimAngle) * d;
            const y1 = this.playerRig.y - 6 + Math.sin(this.aimAngle) * d;
            const x2 = this.playerRig.x + Math.cos(this.aimAngle) * Math.min(d + 6, lineLen);
            const y2 = this.playerRig.y - 6 + Math.sin(this.aimAngle) * Math.min(d + 6, lineLen);
            g.beginPath();
            g.moveTo(x1, y1);
            g.lineTo(x2, y2);
            g.strokePath();
          }
          // 头顶迷你蓄力槽
          const bx = this.playerRig.x - 16;
          const by = this.playerRig.y - 44;
          g.fillStyle(0x0b0f14, 0.82);
          g.fillRect(bx - 1, by - 1, 34, 6);
          g.fillStyle(power > 0.8 ? 0xfb7185 : 0xfacc15, 1);
          g.fillRect(bx, by, Math.round(32 * power), 4);
        }
      }
    } else if (this.ballChargeGfx) {
      this.ballChargeGfx.clear();
    }

    // 2) 飞行中球的抛物线重力与落地反弹（独立维护真实地面坐标 groundX/groundY，避免重复减去高度 z）
    for (let i = this.flyingBalls.length - 1; i >= 0; i--) {
      const fb = this.flyingBalls[i];
      const sp = fb.pickup.sprite;
      fb.groundX += fb.vx * dt;
      fb.groundY += fb.vy * dt;
      if (fb.groundX < 60 || fb.groundX > WORLD_W - 60) {
        fb.vx = -fb.vx * 0.6;
        fb.groundX = Phaser.Math.Clamp(fb.groundX, 60, WORLD_W - 60);
      }
      if (fb.groundY < 60 || fb.groundY > WORLD_H - 60) {
        fb.vy = -fb.vy * 0.6;
        fb.groundY = Phaser.Math.Clamp(fb.groundY, 60, WORLD_H - 60);
      }
      fb.vz -= 820 * dt;
      fb.z += fb.vz * dt;
      if (fb.z <= 0) {
        fb.z = 0;
        if (Math.abs(fb.vz) > 40) {
          fb.vz = -fb.vz * 0.48;
          fb.vx *= 0.65;
          fb.vy *= 0.65;
          soundEngine.playHit?.(false);
        } else {
          fb.vz = 0;
          fb.vx *= Math.max(0, 1 - 6.2 * dt);
          fb.vy *= Math.max(0, 1 - 6.2 * dt);
        }
      }
      sp.setPosition(fb.groundX, fb.groundY - fb.z).setDepth(Math.round(fb.groundY));
      fb.pickup.outline?.setPosition(fb.groundX, fb.groundY - fb.z).setDepth(Math.round(fb.groundY) + 0.05);
      fb.pickup.shadow?.setPosition(fb.groundX, fb.groundY + 2).setDepth(Math.max(1, Math.round(fb.groundY) - 0.5));
      if (fb.z <= 0 && Math.hypot(fb.vx, fb.vy) < 8) {
        sp.setPosition(fb.groundX, fb.groundY).setDepth(Math.round(fb.groundY));
        fb.pickup.outline?.setPosition(fb.groundX, fb.groundY);
        this.flyingBalls.splice(i, 1);
      }
    }
  }

  private pickupOrTrade(): void {
    if (this.getNearestStation()?.id === 'trader') {
      soundEngine.playHit?.(true);
      eventBus.emit('hideout:open-station', { stationId: 'tradeShop' });
      return;
    }
    // 优先拾回掉在地上的投掷物
    if (this.thrownGroundDrops.length > 0) {
      let bestIdx = -1;
      let bestDist = 56;
      for (let i = 0; i < this.thrownGroundDrops.length; i++) {
        const d = Phaser.Math.Distance.Between(
          this.playerRig.x,
          this.playerRig.y,
          this.thrownGroundDrops[i].x,
          this.thrownGroundDrops[i].y
        );
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        const item = this.thrownGroundDrops.splice(bestIdx, 1)[0];
        item.sprite.destroy();
        item.glint.destroy();
        soundEngine.playHit?.(true);
        eventBus.emit('hideout:toast', `已拾回：${item.name}`);
        return;
      }
    }
    this.tryPickupNearest();
  }

  private tryPickupNearest(): void {
    const pickup = this.getNearestPickup();
    if (!pickup) {
      // 若手里拿着提灯，按 F 直接收进随身口袋/背包/安全箱并移除光源
      if (this.carriedLanternPickup) {
        const lp = this.carriedLanternPickup;
        const store = useGameStore();
        const dest = store.collectToPocketOrStash(lp.defId, 1);
        if (dest === 'full') {
          soundEngine.playHit?.(false);
          this.lighting?.notify('随身口袋、背包和安全箱都满了');
          return;
        }
        lp.collected = true;
        lp.sprite.setVisible(false);
        lp.outline?.setVisible(false);
        lp.shadow?.setVisible(false);
        this.lighting?.removeLight(`pickup_lantern_${lp.id}`);
        this.carriedLanternPickup = null;
        soundEngine.playHit?.(true);
        if (dest === 'equipped') {
          this.loadout = { ...store.loadout };
          this.refreshLoadoutVisuals();
          this.lighting?.notify(`已装备 ${lp.name}`);
        } else {
          const destLabel = dest === 'pocket' ? '随身口袋' : dest === 'backpack' ? '战术背包' : '安全箱';
          this.lighting?.notify(`已收起 ${lp.name} → ${destLabel}`);
        }
        return;
      }
      // 若手里拿着球，按 F 直接收进随身口袋/背包/安全箱
      if (this.carriedBall) {
        const ball = this.carriedBall;
        const store = useGameStore();
        const dest = store.collectToPocketOrStash(ball.defId, 1);
        if (dest === 'full') {
          soundEngine.playHit?.(false);
          this.lighting?.notify('随身口袋、背包和安全箱都满了');
          return;
        }
        ball.collected = true;
        ball.sprite.setVisible(false);
        ball.outline?.setVisible(false);
        ball.shadow?.setVisible(false);
        this.carriedBall = null;
        this.ballChargeStartAt = 0;
        this.ballChargeGfx?.clear();
        soundEngine.playHit?.(true);
        const destLabel =
          dest === 'pocket' ? '随身口袋' : dest === 'backpack' ? '战术背包' : dest === 'safe' ? '安全箱' : '仓库';
        this.lighting?.notify(`已收起 ${ball.name} → ${destLabel}`);
        return;
      }
      // 靠近地上的露营提灯，或手里正提着灯时，按 F 可将其收进随身口袋/背包/安全箱
      if (this.carryingLantern || this.isNearLantern()) {
        const store = useGameStore();
        const dest = store.collectToPocketOrStash('camp_brass_lantern', 1);
        if (dest === 'full') {
          soundEngine.playHit?.(false);
          this.lighting?.notify('随身口袋、背包和安全箱都满了');
          return;
        }
        this.carryingLantern = false;
        this.lanternStowed = true;
        this.tentLanternImg?.setVisible(false);
        this.tentLanternShadow?.setVisible(false);
        this.tentLanternOutline?.setVisible(false);
        this.lighting?.setLightEnabled('tent_lantern', false);
        soundEngine.playHit?.(true);
        const destLabel =
          dest === 'pocket' ? '随身口袋' : dest === 'backpack' ? '战术背包' : dest === 'safe' ? '安全箱' : '仓库';
        this.lighting?.notify(`已收起 露营提灯 → ${destLabel}`);
      }
      return;
    }
    const store = useGameStore();
    const dest = store.collectToPocketOrStash(pickup.defId, 1);
    if (dest === 'full') {
      soundEngine.playHit?.(false);
      this.lighting?.notify('随身口袋、背包和安全箱都满了');
      return;
    }
    const seat = this.seats.find(s => s.sprite === pickup.sprite);
    if (seat) {
      if (this.isSitting && this.playerRig.x === seat.x && this.playerRig.y === seat.y) this.standUp();
      this.seats = this.seats.filter(s => s !== seat);
    }
    pickup.collected = true;
    pickup.outline?.setVisible(false);
    pickup.shadow?.setVisible(false);
    this.lighting?.removeLight(`pickup_lantern_${pickup.id}`);
    if (pickup.footprint) {
      let removedAny = false;
      this.worldColliders = this.worldColliders.filter((c) => {
        if (Phaser.Geom.Intersects.RectangleToRectangle(pickup.footprint!, c.rect)) {
          this.wallGroup.remove(c.body, true, true);
          this.bulletBlockers = this.bulletBlockers.filter(rect => rect !== c.rect);
          removedAny = true;
          return false;
        }
        return true;
      });
      if (removedAny) {
        this.wallGroup.refresh();
      }
    }
    soundEngine.playHit?.(true);
    this.tweens.add({
      targets: pickup.sprite,
      y: pickup.y - 26,
      scale: 0.4,
      alpha: 0,
      duration: 240,
      ease: 'Quad.Out',
      onComplete: () => pickup.sprite.destroy(),
    });
    if (dest === 'equipped') {
      const store2 = useGameStore();
      this.loadout = { ...store2.loadout };
      this.resetMagToFull();
      this.refreshLoadoutVisuals();
      this.syncRangeHud();
      this.lighting?.notify(`已装备 ${pickup.name}`);
    } else {
      const destLabel = dest === 'pocket' ? '随身口袋' : dest === 'backpack' ? '战术背包' : '安全箱';
      this.lighting?.notify(`已拾取 ${pickup.name} → ${destLabel}`);
    }
  }

  private getNearestSeat() {
    if (!this.playerRig || this.isSitting || this.seats.length === 0) return null;
    let best: (typeof this.seats)[number] | null = null;
    let bestDist = 48;
    for (const s of this.seats) {
      const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, s.x, s.y);
      if (d <= bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  private sitOnSeat(seat: (typeof this.seats)[number]): void {
    const body = this.playerRig.body as Phaser.Physics.Arcade.Body | undefined;
    this.sitExitPos = { x: this.playerRig.x, y: this.playerRig.y };
    this.isSitting = true;
    this.lastFacingDir = seat.facing;
    if (body) {
      body.setVelocity(0, 0);
      body.setEnable(false);
    }
    this.playerRig.setPosition(seat.x, seat.y);
    this.playerRig.setDepth(seat.y + 8);
    this.playerBody.setPosition(0, 7);
    if (!this.weaponHolstered) this.setWeaponHolstered(true);
    soundEngine.playHit?.(true);
  }

  private standUp(): void {
    if (!this.isSitting) return;
    this.isSitting = false;
    const body = this.playerRig.body as Phaser.Physics.Arcade.Body | undefined;
    this.playerBody.setPosition(0, this.playerBody.texture.key.startsWith('limezu_') ? 4 : 0);
    this.playerRig.setPosition(this.sitExitPos.x, this.sitExitPos.y);
    if (body) {
      body.setEnable(true);
      body.setVelocity(0, 0);
    }
    soundEngine.playHit?.(false);
  }

  private resolveInteraction(nearest: HideoutStation | null): { label: string; run: () => void } | null {
    // 0) 正在椅子上坐着 → 按 E 起身
    if (this.isSitting) {
      return {
        label: '起身',
        run: () => {
          this.standUp();
        },
      };
    }

    // 1) 未提灯且靠近提灯 → 优先提起提灯
    if (!this.carryingLantern && this.isNearLantern()) {
      return {
        label: '提起',
        run: () => {
          this.carryingLantern = true;
          this.tentLanternShadow?.setVisible(false);
          this.tentLanternOutline?.setVisible(false);
          soundEngine.playHit?.(true);
        },
      };
    }

    // 2) 靠近篝火 → 按 E 切换燃烧/熄灭（下雨/雷暴无法点燃）
    const nearSeat = this.getNearestSeat();
    const seatCloserThanFire = nearSeat && Math.hypot(this.playerRig.x - nearSeat.x, this.playerRig.y - nearSeat.y)
      < Math.hypot(this.playerRig.x - this.campfirePos.x, this.playerRig.y - (this.campfirePos.y - 8));
    if (this.isNearCampfire() && !seatCloserThanFire) {
      return {
        label: this.campfireLit ? '熄灭篝火' : '点燃篝火',
        run: () => {
          const wId = this.weather?.getWeather() ?? 'clear';
          if (!this.campfireLit && (wId === 'rain' || wId === 'storm')) {
            soundEngine.playHit?.(false);
            this.lighting?.notify('下雨天潮湿，无法点燃篝火');
            return;
          }
          const nextLit = !this.campfireLit;
          this.setCampfireLit(nextLit, !nextLit);
          soundEngine.playHit?.(nextLit);
        },
      };
    }

    // 2) 优先交互靠近的设施
    if (nearest) {
      return {
        label: nearest.id === 'trader' ? '对话' : nearest.shortTitle,
        run: () => {
          soundEngine.playHit?.(true);
          eventBus.emit('hideout:open-station', { stationId: nearest.id });
        },
      };
    }

    // 2.4) 手里正提着丢弃/拾取的提灯 → 按 E 放在脚边地面
    if (this.carriedLanternPickup) {
      return {
        label: '放下提灯',
        run: () => {
          const lp = this.carriedLanternPickup;
          if (!lp) return;
          const body = this.playerRig.body as Phaser.Physics.Arcade.Body;
          const dx = Phaser.Math.Clamp(this.playerRig.x + (this.lastFacingDir === 'left' ? -14 : 14), 60, WORLD_W - 60);
          const dy = Phaser.Math.Clamp(body ? body.bottom : this.playerRig.y + 8, 60, WORLD_H - 60);
          lp.x = dx;
          lp.y = dy;
          lp.sprite.setPosition(dx, dy).setDepth(Math.round(dy));
          lp.outline?.setPosition(dx, dy + 1).setDepth(Math.round(dy) + 0.05);
          lp.shadow?.setPosition(dx, dy + 1).setVisible(true).setDepth(Math.max(1, Math.round(dy) - 0.5));
          this.lighting?.updateLightPosition(`pickup_lantern_${lp.id}`, dx, dy - 10);
          this.carriedLanternPickup = null;
          soundEngine.playHit?.(true);
        },
      };
    }

    // 2.45) 靠近地面上的任意提灯 → 按 E 提在手上照明
    const nearLanternP = this.getNearestLanternPickup();
    if (nearLanternP) {
      return {
        label: '提起',
        run: () => {
          this.carriedLanternPickup = nearLanternP;
          nearLanternP.outline?.setVisible(false);
          nearLanternP.shadow?.setVisible(false);
          soundEngine.playHit?.(true);
        },
      };
    }

    // 2.5) 靠近地面球类物件 → 按 E 拿在手上
    const nearBall = this.getNearestBall();
    if (nearBall) {
      return {
        label: '拿球',
        run: () => {
          this.carriedBall = nearBall;
          this.flyingBalls = this.flyingBalls.filter((fb) => fb.pickup !== nearBall);
          nearBall.outline?.setVisible(false);
          nearBall.shadow?.setVisible(false);
          soundEngine.playHit?.(true);
        },
      };
    }

    // 2.5) 靠近小猫 → 按 E 抚摸互动
    const nearCat = this.getNearestCat();
    if (nearCat) {
      return {
        label: '抚摸',
        run: () => {
          this.petCat(nearCat);
        },
      };
    }

    // 2.6) 靠近椅子/长凳 → 按 E 坐下休息
    if (nearSeat) {
      return {
        label: '坐下',
        run: () => {
          this.sitOnSeat(nearSeat);
        },
      };
    }

    // 3) 手里提着灯且不在设施旁 → 按 E 把提灯放到地面
    if (this.carryingLantern && this.tentLanternImg) {
      return {
        label: '放下提灯',
        run: () => {
          const body = this.playerRig.body as Phaser.Physics.Arcade.Body;
          const side = this.lastFacingDir === 'left' ? -1 : this.lastFacingDir === 'right' ? 1 : 0;
          const dx = side !== 0 ? side * 14 : 0;
          const dy = side === 0 ? (this.lastFacingDir === 'up' ? -10 : 12) : 4;
          this.lanternPos.x = Math.round(body.center.x + dx);
          this.lanternPos.y = Math.round(body.bottom + dy);
          this.carryingLantern = false;
          this.tentLanternImg?.setPosition(this.lanternPos.x, this.lanternPos.y).setDepth(this.lanternPos.y);
          this.tentLanternShadow?.setPosition(this.lanternPos.x, this.lanternPos.y + 1).setDepth(this.lanternPos.y - 1).setVisible(true);
          this.tentLanternOutline?.setPosition(this.lanternPos.x, this.lanternPos.y + 1).setDepth(this.lanternPos.y + 0.05);
          this.lighting?.updateLightPosition('tent_lantern', this.lanternPos.x, this.lanternPos.y - 12);
          soundEngine.playHit?.(false);
        },
      };
    }
    return null;
  }

  private tryInteractNearest(): void {
    this.resolveInteraction(this.getNearestStation())?.run();
  }

  private startReload(): void {
    const b = this.getActiveBallistics();
    if (!b || b.infiniteAmmo || this.isReloading || this.ammoInMag >= b.magSize) return;
    this.isReloading = true;
    soundEngine.playReload?.();
    const magDrop = this.add
      .rectangle(this.playerRig.x + (Math.cos(this.aimAngle) >= 0 ? 5 : -5), this.playerRig.y + 2, 3.5, 5.5, 0x2a313a, 0.92)
      .setDepth(2);
    this.tweens.add({
      targets: magDrop,
      y: this.playerRig.y + 13,
      angle: 60,
      alpha: 0,
      duration: 400,
      ease: 'Quad.In',
      onComplete: () => magDrop.destroy(),
    });
    this.syncRangeHud();
    this.reloadTimer = this.time.delayedCall(Math.min(900, b.reloadTimeMs), () => {
      this.isReloading = false;
      this.ammoInMag = b.magSize;
      this.syncRangeHud();
    });
  }

  private playMeleeSlashVisual(step: MeleeComboStep, time: number): void {
    this.meleeAnimKind = step.kind;
    this.meleeAnimStart = time;
    this.meleeAnimDuration =
      step.kind === 'axe_slam'
        ? 520
        : step.kind === 'pipe_swing'
          ? 300
          : step.kind === 'heavy_crush'
            ? 280
            : step.kind === 'guitar_chord'
              ? 260
              : step.kind === 'nail_bat_smash'
                ? 240
                : step.kind === 'hook_reap'
                  ? 230
                  : step.kind === 'wood_sweep'
                    ? 220
                    : step.kind === 'bottle_swing' || step.kind === 'shock_ping'
                      ? 210
                      : step.kind === 'guitar_strum'
                        ? 200
                        : step.kind === 'hatchet_cleave'
                          ? 195
                          : step.kind === 'guitar_slap' || step.kind === 'saw_grind' || step.kind === 'chop_down'
                            ? 190
                            : step.kind === 'katana_flash'
                              ? 170
                              : step.kind === 'bottle_jab' || step.kind === 'blade_arc_fast'
                                ? 150
                                : 155;
    if (step.kind === 'guitar_chord' || step.kind === 'heavy_crush') {
      this.cameras.main.shake(step.kind === 'heavy_crush' ? 95 : 80, step.kind === 'heavy_crush' ? 0.005 : 0.0038);
    }
    if (step.kind === 'axe_slam') {
      this.meleeSlowUntil = time + 520;
    }
    this.meleeAnimAngle = this.aimAngle;
    if (step.impactDelayMs && step.impactDelayMs > 0) {
      const ang = this.aimAngle;
      if (step.kind === 'axe_slam') {
        spawnAxeTelegraph(this, this.playerRig.x, this.playerRig.y - 6, ang, 52, 2, step.impactDelayMs);
      }
      this.time.delayedCall(step.impactDelayMs, () => {
        if (!this.sys?.isActive()) return;
        spawnMeleeComboVfx(this, this.playerRig.x, this.playerRig.y - 6, ang, step, 710, 32);
        this.cameras.main.shake(step.kind === 'pipe_swing' ? 65 : 95, step.kind === 'pipe_swing' ? 0.003 : 0.0045);
      });
    } else {
      // 长距离刺击武器（rangeBonus > 14）起点前移至 28px，长度与判定距离 1:1 对应
      const thrustLen = step.rangeBonus > 14 ? Math.max(32, 64 + step.rangeBonus - 46) : 32;
      spawnMeleeComboVfx(
        this,
        this.playerRig.x,
        this.playerRig.y - 6,
        this.aimAngle,
        step,
        710,
        thrustLen
      );
    }
  }

  private equipMeleeTestWeapon(index: number): void {
    const id = this.meleeTestList[index];
    if (!id) return;
    this.loadout.weapon = id;
    this.usingKnife = false;
    this.genericHeavyChargeActive = false;
    this.axeChargeActive = false;
    this.knifeChargeActive = false;
    this.cleaverChargeActive = false;
    this.bottleAimActive = false;
    this.nailLeapAimActive = false;
    this.guitarPlaying = false;
    this.pipeChargeActive = false;
    this.genericHeavyChargeGfx?.clear();
    this.axeChargeGfx?.clear();
    this.knifeIndicatorGfx?.clear();
    this.cleaverChargeGfx?.clear();
    this.bottleAimGfx?.clear();
    this.nailLeapGfx?.clear();
    this.pipeChargeGfx?.clear();
    this.setWeaponHolstered(false);
    this.refreshLoadoutVisuals();
    this.syncRangeHud();
    const spec = getMeleeWeaponSpec(id);
    const label = spec ? `${spec.name}（右键：${spec.heavyName}）` : getItemDef(id).name;
    eventBus.emit('hideout:toast', `[近战测试 ${index + 1}/${this.meleeTestList.length}] ${label}`);
  }

  private throwBottleTo(tx: number, ty: number, _time: number): void {
    const startX = this.playerRig.x;
    const startY = this.playerRig.y - 6;
    const dist = Phaser.Math.Distance.Between(startX, startY, tx, ty);
    const dur = Math.round(Phaser.Math.Clamp(dist * 2.1, 220, 420));
    const peakH = Math.round(Phaser.Math.Clamp(dist * 0.28, 28, 56));
    const aoeRadius = 56;
    const impactDmg = 42;

    soundEngine.playKnifeSlash();
    const proj = this.add.image(startX, startY, 'weapon_bottle').setScale(0.9).setDepth(900);
    const animState = { t: 0 };
    this.tweens.add({
      targets: animState,
      t: 1,
      duration: dur,
      ease: 'Linear',
      onUpdate: () => {
        const t = animState.t;
        const x = Phaser.Math.Linear(startX, tx, t);
        const y = Phaser.Math.Linear(startY, ty, t) - Math.sin(t * Math.PI) * peakH;
        proj.setPosition(x, y);
        proj.rotation = t * Math.PI * 5;
      },
      onComplete: () => {
        proj.destroy();
        if (!this.sys?.isActive()) return;
        const now = this.time.now;
        soundEngine.playHit?.(true);
        this.cameras.main.shake(90, 0.0035);

        // 1) 碎裂闪光环 + 飞溅玻璃渣
        const ring = this.add.circle(tx, ty, 12, 0x34d399, 0.35).setDepth(ty + 4);
        ring.setStrokeStyle(3, 0xecfdf5, 0.95);
        this.tweens.add({
          targets: ring,
          radius: aoeRadius,
          alpha: 0,
          duration: 280,
          ease: 'Quad.Out',
          onComplete: () => ring.destroy(),
        });
        for (let i = 0; i < 14; i++) {
          const sa = Phaser.Math.FloatBetween(0, Math.PI * 2);
          const sd = Phaser.Math.FloatBetween(18, aoeRadius + 8);
          const shardColor = i % 3 === 0 ? 0xecfdf5 : i % 3 === 1 ? 0x34d399 : 0x10b981;
          const shard = this.add
            .rectangle(tx, ty, Phaser.Math.FloatBetween(4, 7), Phaser.Math.FloatBetween(1.8, 3.2), shardColor, 0.95)
            .setRotation(sa)
            .setDepth(ty + 6);
          this.tweens.add({
            targets: shard,
            x: tx + Math.cos(sa) * sd,
            y: ty + Math.sin(sa) * sd - Phaser.Math.FloatBetween(4, 14),
            angle: shard.angle + Phaser.Math.Between(-180, 180),
            alpha: 0,
            duration: Phaser.Math.Between(260, 420),
            ease: 'Quad.Out',
            onComplete: () => shard.destroy(),
          });
        }

        // 2) 落地瞬间伤害
        for (const t of this.targets) {
          if (Phaser.Math.Distance.Between(tx, ty, t.x, t.y) <= aoeRadius + 12) {
            this.hitRangeTarget(t, impactDmg, 3, now);
          }
        }

        // 3) 生成 5 秒持续碎玻璃减速伤害区（depth = 2 贴地）
        const zg = this.add.graphics().setDepth(2);
        zg.fillStyle(0x065f46, 0.22);
        zg.fillCircle(tx, ty, aoeRadius);
        zg.lineStyle(2, 0x34d399, 0.72);
        zg.strokeCircle(tx, ty, aoeRadius);
        // 圈内散落的绿色/白色反光碎玻璃片
        for (let i = 0; i < 20; i++) {
          const ga = Phaser.Math.FloatBetween(0, Math.PI * 2);
          const gr = Math.sqrt(Math.random()) * (aoeRadius - 7);
          const gx = tx + Math.cos(ga) * gr;
          const gy = ty + Math.sin(ga) * gr;
          const rot = Phaser.Math.FloatBetween(0, Math.PI * 2);
          const len = Phaser.Math.FloatBetween(4, 8);
          const wid = Phaser.Math.FloatBetween(1.8, 3.2);
          const col = i % 3 === 0 ? 0xecfdf5 : i % 3 === 1 ? 0x6ee7b7 : 0x10b981;
          zg.fillStyle(col, i % 3 === 0 ? 0.9 : 0.75);
          zg.beginPath();
          zg.moveTo(gx + Math.cos(rot) * len * 0.5, gy + Math.sin(rot) * len * 0.5);
          zg.lineTo(gx + Math.cos(rot + 2.1) * wid, gy + Math.sin(rot + 2.1) * wid);
          zg.lineTo(gx + Math.cos(rot - 2.1) * wid, gy + Math.sin(rot - 2.1) * wid);
          zg.closePath();
          zg.fillPath();
        }
        this.bottleZones.push({
          x: tx,
          y: ty,
          radius: aoeRadius,
          expiresAt: now + 5000,
          gfx: zg,
        });
      },
    });
  }

  private executeNailLeapSlam(tx: number, ty: number): void {
    if (this.nailLeaping) return;
    this.nailLeaping = true;
    const startX = this.playerRig.x;
    const startY = this.playerRig.y;
    const aoeRadius = 44;
    const dmg = Math.round(36 * 1.7); // 61
    const dur = 260;

    // 触发起跳砸棒武器动画
    this.meleeAnimKind = 'nail_bat_smash';
    this.meleeAnimStart = this.time.now;
    this.meleeAnimDuration = dur + 90;
    this.meleeAnimAngle = Phaser.Math.Angle.Between(startX, startY, tx, ty);
    soundEngine.playKnifeSlash();

    // 起跳扬尘
    for (let i = 0; i < 4; i++) {
      const dust = this.add
        .circle(startX + Phaser.Math.FloatBetween(-8, 8), startY + 10, Phaser.Math.FloatBetween(3, 5), 0xd6cfc2, 0.55)
        .setDepth(2);
      this.tweens.add({
        targets: dust,
        y: dust.y - 6,
        scale: 1.6,
        alpha: 0,
        duration: 240,
        onComplete: () => dust.destroy(),
      });
    }

    const animState = { t: 0 };
    this.tweens.add({
      targets: animState,
      t: 1,
      duration: dur,
      ease: 'Quad.InOut',
      onUpdate: () => {
        const t = animState.t;
        const nx = Phaser.Math.Linear(startX, tx, t);
        const ny = Phaser.Math.Linear(startY, ty, t) - Math.sin(t * Math.PI) * 32;
        this.playerRig.setPosition(nx, ny);
      },
      onComplete: () => {
        this.nailLeaping = false;
        if (!this.sys?.isActive()) return;
        this.playerRig.setPosition(tx, ty);
        const now = this.time.now;
        soundEngine.playHit?.(true);
        this.cameras.main.shake(130, 0.006);

        // 1) 红橙冲击波圆环 + 贴地径向小裂纹
        const ring = this.add.circle(tx, ty + 4, 10, 0xef4444, 0.28).setDepth(ty + 4);
        ring.setStrokeStyle(3, 0xfbbf24, 0.95);
        this.tweens.add({
          targets: ring,
          radius: aoeRadius + 8,
          alpha: 0,
          duration: 300,
          ease: 'Quad.Out',
          onComplete: () => ring.destroy(),
        });

        const crack = this.add.graphics().setDepth(2);
        for (let i = 0; i < 6; i++) {
          const ca = (Math.PI * 2 * i) / 6 + Phaser.Math.FloatBetween(-0.22, 0.22);
          const len = Phaser.Math.FloatBetween(aoeRadius * 0.55, aoeRadius * 0.95);
          crack.lineStyle(2.4, 0x3e2c1e, 0.7);
          crack.beginPath();
          crack.moveTo(tx, ty + 6);
          crack.lineTo(tx + Math.cos(ca) * len * 0.5 + Phaser.Math.FloatBetween(-3, 3), ty + 6 + Math.sin(ca) * len * 0.45);
          crack.lineTo(tx + Math.cos(ca) * len, ty + 6 + Math.sin(ca) * len * 0.85);
          crack.strokePath();
        }
        this.tweens.add({
          targets: crack,
          alpha: 0,
          delay: 1100,
          duration: 600,
          ease: 'Quad.In',
          onComplete: () => crack.destroy(),
        });

        // 2) 四散尘土
        const dustCols = [0xd6cfc2, 0xc2b299, 0xa89b84];
        for (let i = 0; i < 8; i++) {
          const da = (Math.PI * 2 * i) / 8 + Phaser.Math.FloatBetween(-0.2, 0.2);
          const dd = Phaser.Math.FloatBetween(aoeRadius * 0.45, aoeRadius * 1.05);
          const puff = this.add
            .circle(tx + Math.cos(da) * 10, ty + 8 + Math.sin(da) * 6, Phaser.Math.FloatBetween(3.5, 6), dustCols[i % dustCols.length], 0.62)
            .setDepth(2);
          this.tweens.add({
            targets: puff,
            x: tx + Math.cos(da) * dd,
            y: ty + 8 + Math.sin(da) * dd * 0.8 - 6,
            scale: 1.9,
            alpha: 0,
            duration: Phaser.Math.Between(280, 420),
            ease: 'Quad.Out',
            onComplete: () => puff.destroy(),
          });
        }

        // 3) 范围伤害 + 击退 + 3 秒流血
        for (const t of this.targets) {
          const dist = Phaser.Math.Distance.Between(tx, ty, t.x, t.y);
          if (dist <= aoeRadius + 16) {
            this.hitRangeTarget(t, dmg, 4, now);
            // 轻微击退可视化抖动（靶场木偶固定站位，用向外弹跳表现击退）
            const pushA = Phaser.Math.Angle.Between(tx, ty, t.x, t.y);
            const ox = t.sprite.x;
            const oy = t.sprite.y;
            this.tweens.add({
              targets: t.sprite,
              x: ox + Math.cos(pushA) * 10,
              y: oy + Math.sin(pushA) * 6,
              duration: 90,
              yoyo: true,
              ease: 'Quad.Out',
            });
            for (let sec = 1; sec <= 3; sec++) {
              this.time.delayedCall(sec * 1000, () => {
                if (!this.sys.isActive()) return;
                this.hitRangeTarget(t, 6, 3, this.time.now);
              });
            }
          }
        }
      },
    });
  }

  private executeMeleeHeavy(spec: MeleeWeaponSpec, time: number): void {
    const px = this.playerRig.x;
    const py = this.playerRig.y;
    const ang = this.aimAngle;
    const dmg = Math.round(spec.damage * spec.heavyDamageMult);
    const kind = spec.heavyKind;

    soundEngine.playKnifeSlash();

    // 1) 投掷系（#4 粗树枝 / #7 小战斧 / #19 螺丝刀 / #27 工兵铲 / #33 短刀 / #46 迷你手斧）：丢出后落在地面常驻，耐久耗尽才碎裂消失
    if (kind === 'bullet_throw' || kind === 'throw_drop' || kind === 'throw_stick' || kind === 'bottle_smash') {
      const spd = kind === 'bullet_throw' ? 760 : 420;
      const proj = this.add.image(px, py - 4, spec.id).setScale(0.95).setRotation(ang).setDepth(py + 15);
      const tx = px + Math.cos(ang) * spec.heavyRange;
      const ty = py + Math.sin(ang) * spec.heavyRange;
      const dur = Math.max(140, Math.round((spec.heavyRange / spd) * 1000));
      const store = useGameStore();
      const durState = store.loadout.weapon === spec.id ? store.loadout.weaponDurability : undefined;
      const willBreak = Boolean(durState && durState.current <= 1);
      this.tweens.add({
        targets: proj,
        x: tx,
        y: ty,
        angle: kind === 'bullet_throw' ? Phaser.Math.RadToDeg(ang) : proj.angle + (kind === 'throw_stick' ? 360 : 540),
        duration: dur,
        onComplete: () => {
          for (const t of this.targets) {
            if (Phaser.Math.Distance.Between(proj.x, proj.y, t.x, t.y) <= 36) {
              this.hitRangeTarget(t, dmg, 3, time);
              break;
            }
          }
          // 耐久耗尽或碎酒瓶才碎裂消失；否则常驻掉在地面等待按 F 拾回
          if (willBreak || kind === 'bottle_smash') {
            const burst = this.add.circle(proj.x, proj.y, 18, spec.heavyColor, 0.5).setDepth(proj.y + 4);
            this.tweens.add({ targets: burst, scale: 1.8, alpha: 0, duration: 260, onComplete: () => burst.destroy() });
            proj.destroy();
            if (willBreak) {
              eventBus.emit('hideout:toast', `${spec.name}耐久耗尽已碎裂（投掷物不可维修）`);
            }
            return;
          }
          const landX = proj.x;
          const landY = proj.y + 6;
          this.tweens.add({
            targets: proj,
            y: landY,
            duration: 180,
            ease: 'Quad.Out',
            onComplete: () => {
              proj.setDepth(4);
              const glint = this.add.circle(landX, landY + 2, 10, spec.heavyColor, 0.22).setDepth(3);
              glint.setStrokeStyle(1.4, 0xf8fafc, 0.55);
              this.tweens.add({
                targets: glint,
                alpha: 0.45,
                scale: 1.15,
                duration: 750,
                yoyo: true,
                repeat: -1,
              });
              this.thrownGroundDrops.push({
                sprite: proj,
                glint,
                specId: spec.id,
                name: spec.name,
                x: landX,
                y: landY,
              });
              eventBus.emit('hideout:toast', `${spec.name}已落在地面（走近按 F 拾回）`);
            },
          });
        },
      });
      return;
    }

    // 2) 环形震波/音波系（#5 木吉他、#37 警棍、#38 大锤、#43 铝棒）
    if (kind === 'stun_wave') {
      const ring = this.add.circle(px, py, 16, spec.heavyColor, 0.18).setDepth(py + 8);
      ring.setStrokeStyle(3, spec.heavyColor, 0.9);
      this.tweens.add({
        targets: ring,
        radius: spec.heavyRange,
        alpha: 0,
        duration: 360,
        onComplete: () => ring.destroy(),
      });
      this.cameras.main.shake(120, 0.005);
      for (const t of this.targets) {
        if (Phaser.Math.Distance.Between(px, py, t.x, t.y) <= spec.heavyRange) {
          this.hitRangeTarget(t, dmg, 3, time);
        }
      }
      return;
    }

    // 3) 冲刺剑线系（#47 武士刀、#48 短太刀、#28 海盗军刀、#31 直刃砍刀）
    const fanHalf = kind === 'sweep_knockback' || kind === 'homerun' ? 1.15 : 0.72;
    if (kind === 'dash_slash') {
      const endX = px + Math.cos(ang) * Math.min(92, spec.heavyRange * 0.75);
      const endY = py + Math.sin(ang) * Math.min(92, spec.heavyRange * 0.75);
      const line = this.add.graphics().setDepth(py + 14);
      line.lineStyle(3.5, spec.heavyColor, 0.95);
      line.beginPath();
      line.moveTo(px, py - 4);
      line.lineTo(endX, endY - 4);
      line.strokePath();
      this.tweens.add({ targets: line, alpha: 0, duration: 300, onComplete: () => line.destroy() });
      this.meleeLungeVx = Math.cos(ang) * 420;
      this.meleeLungeVy = Math.sin(ang) * 420;
      this.meleeLungeUntil = time + 120;
    } else if (kind === 'uppercut_launch') {
      // #29 金色军刀：由下往上黄金上挑斩
      const arc = this.add.graphics().setDepth(py + 16);
      arc.lineStyle(5, spec.heavyColor, 0.95);
      arc.beginPath();
      arc.arc(px, py - 2, 46, ang + 0.9, ang - 1.1, true);
      arc.strokePath();
      this.tweens.add({ targets: arc, alpha: 0, y: -12, duration: 280, onComplete: () => arc.destroy() });
    } else if (kind === 'deflect') {
      // #24 平底锅 / #16 长剑 / #40 三叉短刃：金色格挡光环
      const shield = this.add.circle(px + Math.cos(ang) * 18, py - 2 + Math.sin(ang) * 18, 28, spec.heavyColor, 0.25).setDepth(py + 12);
      shield.setStrokeStyle(3, spec.heavyColor, 0.95);
      this.tweens.add({ targets: shield, scale: 1.3, alpha: 0, duration: 280, onComplete: () => shield.destroy() });
    } else {
      // 扇形重击/横扫/绕盾/拆甲/撬盾/流血/电锯 Sparks：同步触发武器横扫动画与高亮刀弧
      this.meleeAnimKind = 'fan_sweep';
      this.meleeAnimStart = time;
      this.meleeAnimDuration = 260;
      this.meleeAnimAngle = ang;
      this.meleeAnimSweepHalf = fanHalf;

      const sweep = this.add.graphics().setDepth(py + 12);
      sweep.fillStyle(spec.heavyColor, 0.28);
      sweep.beginPath();
      sweep.slice(px, py - 2, spec.heavyRange, ang - fanHalf, ang + fanHalf, false);
      sweep.closePath();
      sweep.fillPath();
      sweep.lineStyle(4, spec.heavyColor, 0.92);
      sweep.beginPath();
      sweep.arc(px, py - 2, spec.heavyRange - 2, ang - fanHalf, ang + fanHalf, false);
      sweep.strokePath();
      sweep.lineStyle(1.8, 0xf8fafc, 0.95);
      sweep.beginPath();
      sweep.arc(px, py - 2, spec.heavyRange - 6, ang - fanHalf, ang + fanHalf, false);
      sweep.strokePath();
      this.tweens.add({ targets: sweep, alpha: 0, duration: 280, ease: 'Quad.Out', onComplete: () => sweep.destroy() });

      // 一道随时间扫过扇面的亮白弧光拖尾 + 同步刻画地面弧形裂痕
      const segCount = 18;
      const crackR = spec.heavyRange * 0.88;
      const crackPts: { x: number; y: number }[] = [];
      for (let i = 0; i <= segCount; i++) {
        const t = i / segCount;
        const aSeg = Phaser.Math.Linear(ang - fanHalf, ang + fanHalf, t);
        const jitter = i === 0 || i === segCount ? 0 : Phaser.Math.FloatBetween(-2.6, 2.6);
        crackPts.push({
          x: px + Math.cos(aSeg) * (crackR + jitter),
          y: py + 8 + Math.sin(aSeg) * (crackR + jitter) * 0.88,
        });
      }
      const branchIdx = [4, 9, 14];
      const branches = branchIdx.map((idx) => {
        const base = crackPts[idx];
        const aBase = Phaser.Math.Linear(ang - fanHalf, ang + fanHalf, idx / segCount) + Phaser.Math.FloatBetween(-0.55, 0.55);
        const side = Math.random() < 0.5 ? 1 : -1;
        const blen = Phaser.Math.FloatBetween(6, 11);
        return {
          idx,
          x0: base.x,
          y0: base.y,
          x1: base.x + Math.cos(aBase) * blen * side,
          y1: base.y + Math.sin(aBase) * blen * 0.85 * side,
        };
      });

      const groundCrack = this.add.graphics().setDepth(2);
      const drawCrackUpTo = (count: number) => {
        if (count < 2) return;
        groundCrack.clear();
        const strokePts = (width: number, color: number, alpha: number) => {
          groundCrack.lineStyle(width, color, alpha);
          groundCrack.beginPath();
          groundCrack.moveTo(crackPts[0].x, crackPts[0].y);
          for (let i = 1; i < count; i++) {
            groundCrack.lineTo(crackPts[i].x, crackPts[i].y);
          }
          groundCrack.strokePath();
        };
        strokePts(5.5, 0xc7b99e, 0.3);
        strokePts(3.2, 0x3e2c1e, 0.56);
        strokePts(1.5, 0x1f150e, 0.78);
        for (const br of branches) {
          if (br.idx < count) {
            groundCrack.lineStyle(1.4, 0x2a1d13, 0.68);
            groundCrack.beginPath();
            groundCrack.moveTo(br.x0, br.y0);
            groundCrack.lineTo(br.x1, br.y1);
            groundCrack.strokePath();
          }
        }
      };

      const arcState = { p: 0 };
      const slashArc = this.add.graphics().setDepth(py + 16);
      this.tweens.add({
        targets: arcState,
        p: 1,
        duration: 210,
        ease: 'Quad.Out',
        onUpdate: () => {
          slashArc.clear();
          const curA = Phaser.Math.Linear(ang - fanHalf, ang + fanHalf, arcState.p);
          const tailA = Math.max(ang - fanHalf, curA - 0.55);
          slashArc.lineStyle(5, 0xf8fafc, 0.95 * (1 - arcState.p * 0.4));
          slashArc.beginPath();
          slashArc.arc(px, py - 2, spec.heavyRange * 0.92, tailA, curA, false);
          slashArc.strokePath();
          drawCrackUpTo(Math.max(2, Math.round(arcState.p * crackPts.length)));
        },
        onComplete: () => {
          slashArc.destroy();
          drawCrackUpTo(crackPts.length);
          this.tweens.add({
            targets: groundCrack,
            alpha: 0,
            delay: 1300,
            duration: 650,
            ease: 'Quad.In',
            onComplete: () => groundCrack.destroy(),
          });
        },
      });

      // 沿扇面扫起贴地灰尘粒子
      const dustColors = [0xd6cfc2, 0xc2b299, 0xa89b84];
      const puffCount = 10;
      for (let i = 0; i < puffCount; i++) {
        const t = i / (puffCount - 1);
        const da = Phaser.Math.Linear(ang - fanHalf, ang + fanHalf, t) + Phaser.Math.FloatBetween(-0.08, 0.08);
        const dist = spec.heavyRange * Phaser.Math.FloatBetween(0.45, 0.96);
        const sx = px + Math.cos(da) * dist;
        const sy = py + 8 + Math.sin(da) * dist * 0.85;
        const size = Phaser.Math.FloatBetween(5, 10);
        const puff = this.add
          .circle(sx, sy, size * 0.5, dustColors[i % dustColors.length], Phaser.Math.FloatBetween(0.48, 0.68))
          .setDepth(2);
        this.tweens.add({
          targets: puff,
          x: sx + Math.cos(da) * Phaser.Math.FloatBetween(10, 22),
          y: sy + Math.sin(da) * Phaser.Math.FloatBetween(6, 14) - Phaser.Math.FloatBetween(6, 12),
          scale: Phaser.Math.FloatBetween(1.6, 2.3),
          alpha: 0,
          duration: Phaser.Math.Between(300, 480),
          delay: Math.round(t * 140),
          ease: 'Quad.Out',
          onComplete: () => puff.destroy(),
        });
      }
    }

    // 统一扇形判定（与绘制扇形半角 1:1 对齐；上挑斩只打面前第 1 个敌人）
    let hits = 0;
    for (const t of this.targets) {
      const d = Phaser.Math.Distance.Between(px, py, t.x, t.y);
      if (d > spec.heavyRange + 16) continue;
      const toT = Phaser.Math.Angle.Between(px, py, t.x, t.y);
      const diff = Math.abs(Phaser.Math.Angle.Wrap(toT - ang));
      if (diff <= fanHalf || kind === 'chainsaw_saw') {
        this.hitRangeTarget(t, dmg, kind === 'armor_shred' || kind === 'shield_break' || kind === 'shield_bypass' ? 5 : 3, time);
        hits++;
        // 流血持续跳伤（如 #35 水果刀 5 秒流血）
        if (spec.bleedSec && spec.bleedSec > 0) {
          for (let sec = 1; sec <= spec.bleedSec; sec++) {
            this.time.delayedCall(sec * 1000, () => {
              if (!this.sys.isActive()) return;
              this.hitRangeTarget(t, 6, 3, this.time.now);
            });
          }
        }
        if (kind === 'uppercut_launch' && hits >= 1) break;
      }
    }
  }

  private getBulletTierColor(tier: number): number {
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

  private fireRangeWeapon(time: number): void {
    if (!this.loadout.weapon) return;
    const b = this.getActiveBallistics();
    if (!b) {
      // 战术匕首三连击（与局内共用 meleeVfx，严格判定正前方锥形）
      if (time - this.lastFireAt < this.meleeCooldownMs) return;
      const steps = getMeleeComboSteps(this.loadout.weapon);
      if (time > this.meleeComboResetAt) {
        this.meleeComboIndex = 0;
      }
      const step = steps[this.meleeComboIndex % steps.length];
      this.meleeComboIndex = (this.meleeComboIndex + 1) % steps.length;
      this.meleeComboResetAt = time + MELEE_COMBO_RESET_MS;
      this.meleeCooldownMs = step.cooldownMs;
      this.lastFireAt = time;
      const baseDmg = (this.loadout.weapon ? getItemDef(this.loadout.weapon).weaponStats?.damage : undefined) || 30;
      const stepDmg = Math.max(1, Math.round(baseDmg * step.damageMult));
      const stepRange = step.kind === 'axe_slam' ? 76 : 64 + Math.max(0, step.rangeBonus);
      const hitAng = this.aimAngle;
      const doTargetHit = (angUse = hitAng) => {
        if (!this.sys?.isActive()) return;
        for (const t of this.targets) {
          const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, t.x, t.y);
          if (d <= stepRange) {
            const angToT = Phaser.Math.Angle.Between(this.playerRig.x, this.playerRig.y, t.x, t.y);
            const diff = Math.abs(Phaser.Math.Angle.Wrap(angToT - angUse));
            const dot = Math.cos(angToT) * Math.cos(angUse) + Math.sin(angToT) * Math.sin(angUse);
            if (dot > 0.35 && diff <= step.halfArcRad) {
              if (step.kind === 'nail_bat_smash' && Math.random() < 0.3) {
                // 30% 触发铁钉暴击：1.6× 伤害 + 红白十字闪光 + 微震 + 2s 流血
                const critDmg = Math.round(stepDmg * 1.6);
                this.hitRangeTarget(t, critDmg, 4, this.time.now);
                this.cameras.main.shake(85, 0.004);
                const cx = t.x;
                const cy = t.y - 6;
                const cross = this.add.graphics().setPosition(cx, cy).setDepth(920);
                cross.lineStyle(3.2, 0xef4444, 0.95);
                cross.beginPath();
                cross.moveTo(-14, 0);
                cross.lineTo(14, 0);
                cross.moveTo(0, -14);
                cross.lineTo(0, 14);
                cross.strokePath();
                cross.lineStyle(1.6, 0xffffff, 0.98);
                cross.beginPath();
                cross.moveTo(-10, 0);
                cross.lineTo(10, 0);
                cross.moveTo(0, -10);
                cross.lineTo(0, 10);
                cross.strokePath();
                this.tweens.add({
                  targets: cross,
                  scale: 1.35,
                  alpha: 0,
                  duration: 240,
                  ease: 'Quad.Out',
                  onComplete: () => cross.destroy(),
                });
                for (let s = 0; s < 6; s++) {
                  const sa = Phaser.Math.FloatBetween(0, Math.PI * 2);
                  const sd = Phaser.Math.FloatBetween(12, 26);
                  const sp = this.add
                    .rectangle(cx, cy, Phaser.Math.FloatBetween(3.5, 6), 1.8, s % 2 === 0 ? 0xef4444 : 0xfbbf24, 0.95)
                    .setRotation(sa)
                    .setDepth(921);
                  this.tweens.add({
                    targets: sp,
                    x: cx + Math.cos(sa) * sd,
                    y: cy + Math.sin(sa) * sd,
                    alpha: 0,
                    duration: 210,
                    ease: 'Quad.Out',
                    onComplete: () => sp.destroy(),
                  });
                }
                eventBus.emit('hideout:toast', '铁钉暴击！触发 2 秒流血');
                for (let sec = 1; sec <= 2; sec++) {
                  this.time.delayedCall(sec * 1000, () => {
                    if (!this.sys.isActive()) return;
                    this.hitRangeTarget(t, 8, 3, this.time.now);
                  });
                }
              } else {
                this.hitRangeTarget(t, stepDmg, 3, this.time.now);
              }
            }
          }
        }
      };
      if (step.multiHits && step.multiHits > 1) {
        const interval = step.multiHitIntervalMs ?? 75;
        const count = step.multiHits;
        // 第 1 下立刻触发，后续快速补刺
        soundEngine.playKnifeSlash();
        this.playMeleeSlashVisual(step, time);
        doTargetHit(hitAng);
        for (let i = 1; i < count; i++) {
          this.time.delayedCall(i * interval, () => {
            if (!this.sys?.isActive() || this.weaponHolstered) return;
            const jitter = (i % 2 === 0 ? -1 : 1) * 0.055;
            const subStep: MeleeComboStep = {
              ...step,
              kind: i % 2 === 1 ? 'thrust_low' : 'thrust_high',
            };
            const prevAim = this.aimAngle;
            this.aimAngle = prevAim + jitter;
            soundEngine.playKnifeSlash();
            this.playMeleeSlashVisual(subStep, this.time.now);
            this.aimAngle = prevAim;
            doTargetHit(prevAim + jitter);
          });
        }
        return;
      }
      soundEngine.playKnifeSlash();
      this.playMeleeSlashVisual(step, time);
      if (step.impactDelayMs && step.impactDelayMs > 0) {
        this.time.delayedCall(step.impactDelayMs, () => doTargetHit(hitAng));
      } else {
        doTargetHit(hitAng);
      }
      return;
    }
    if (this.isReloading) return;
    if (time - this.lastFireAt < b.fireIntervalMs) return;
    if (!b.infiniteAmmo && this.ammoInMag <= 0) {
      this.startReload();
      return;
    }

    this.lastFireAt = time;
    if (!b.infiniteAmmo) {
      this.ammoInMag = Math.max(0, this.ammoInMag - 1);
    }

    soundEngine.playShot?.(this.loadout.weapon || 'weapon_pistol');
    this.weaponRecoil = 4;
    this.cameras.main.shake(55, 0.0022);

    // 抛出黄铜小弹壳落地反弹后淡出
    const shell = this.add
      .rectangle(this.playerRig.x + this.playerWeaponSprite.x, this.playerRig.y - 6, 3, 1.8, 0xf2c94c)
      .setDepth(705);
    const side = Math.cos(this.aimAngle) >= 0 ? -1 : 1;
    this.tweens.add({
      targets: shell,
      x: shell.x + side * Phaser.Math.Between(10, 20),
      y: shell.y + 12,
      angle: side * 240,
      duration: 280,
      ease: 'Quad.Out',
      onComplete: () => {
        this.tweens.add({
          targets: shell,
          alpha: 0,
          delay: 420,
          duration: 380,
          onComplete: () => shell.destroy(),
        });
      },
    });

    const w = this.playerWeaponSprite;
    const muzzle = getWeaponMuzzleNorm(this, w.texture.key);
    const rawMuzzleY = w.flipY ? 1 - muzzle.y : muzzle.y;
    const localDx = (muzzle.x - w.originX) * Math.abs(w.displayWidth);
    const localDy = (rawMuzzleY - w.originY) * Math.abs(w.displayHeight);
    const wc = Math.cos(w.rotation);
    const ws = Math.sin(w.rotation);
    const muzzleX = this.playerRig.x + w.x + wc * localDx - ws * localDy;
    const muzzleY = this.playerRig.y + w.y + ws * localDx + wc * localDy;
    this.lighting?.triggerMuzzleFlash(muzzleX, muzzleY, Phaser.Math.Between(96, 128));
    const cosF = Math.cos(this.aimAngle);
    const sinF = Math.sin(this.aimAngle);
    const glowRadius = Phaser.Math.FloatBetween(11, 19);
    const glow = this.add
      .circle(muzzleX + cosF * 3, muzzleY + sinF * 3, glowRadius, 0xffc83b, Phaser.Math.FloatBetween(0.4, 0.54))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(709);
    this.tweens.add({
      targets: glow,
      alpha: 0,
      scale: 1.45,
      duration: 85,
      onComplete: () => glow.destroy(),
    });
    if (this.textures.exists('muzzle_flash')) {
      const fl = this.add
        .image(muzzleX + cosF * 3, muzzleY + sinF * 3, 'muzzle_flash')
        .setRotation(this.aimAngle)
        .setScale(1.65, 1.45)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(711);
      this.tweens.add({
        targets: fl,
        alpha: 0,
        scaleX: 2.2,
        scaleY: 0.9,
        duration: 85,
        onComplete: () => fl.destroy(),
      });
    }
    const core = this.add
      .ellipse(muzzleX + cosF * 4, muzzleY + sinF * 4, 11, 5, 0xfffbeb, 0.96)
      .setRotation(this.aimAngle)
      .setDepth(712);
    this.tweens.add({
      targets: core,
      scaleX: 1.5,
      scaleY: 0.4,
      alpha: 0,
      duration: 65,
      onComplete: () => core.destroy(),
    });

    const count = b.pelletCount ?? 1;
    const dmg = b.pelletDamage ?? b.damage;
    const speed = Math.max(420, b.bulletSpeedMps * 12);
    const maxRangePx = Math.max(28, b.maxRangeM * RAID_COMBAT_CONFIG.pxPerMeter);
    const travelMs = Math.round((maxRangePx / speed) * 1000);
    const spread = b.hipSpread ?? 0.05;

    for (let i = 0; i < count; i++) {
      const ang = this.aimAngle + Phaser.Math.FloatBetween(-spread, spread);
      const bx = muzzleX;
      const by = muzzleY;
      const bullet = this.createTracerBullet(bx, by, ang, this.loadout.weapon || 'weapon_pistol', this.getBulletTierColor(this.ammoLevel));
      this.bullets.push({
        sprite: bullet,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        damage: dmg,
        penetrationLevel: this.ammoLevel,
        expiresAt: time + travelMs,
      });
      const mpShoot = useMultiplayerStore();
      const lobbyRoom = mpShoot.currentRoom;
      if (lobbyRoom?.status === 'lobby') {
        mpShoot.sendWs('hideout:shoot', {
          code: lobbyRoom.code,
          hostId: lobbyRoom.hostId,
          x: Math.round(bx),
          y: Math.round(by),
          angle: Number(ang.toFixed(3)),
          speed: Math.round(speed),
          weaponId: this.loadout.weapon,
          durationMs: 700,
        });
      }
    }

    if (!b.infiniteAmmo && this.ammoInMag === 0) {
      this.startReload();
    } else {
      this.syncRangeHud();
    }
  }

  private syncTeammates(time: number, delta: number): void {
    const mp = useMultiplayerStore();
    const room = mp.currentRoom?.status === 'lobby' ? mp.currentRoom : null;
    const self = mp.selfMember;
    const key = room ? `${room.code}/${room.hostId}` : '';
    if (key !== this.hideoutRoom) {
      if (!room || self?.userId !== room.hostId) {
        const slot = self?.spawnIndex ?? 0;
        (this.playerRig.body as Phaser.Physics.Arcade.Body).reset(630 + 26 * (slot % 4), 540 + 26 * Math.floor(slot / 4));
      }
      this.hideoutRoom = key;
      this.lastPose = undefined;
    }

    for (const [id, peer] of this.teammates) {
      if (!room?.members.some((m) => m.userId === id && m.hideoutPose)) {
        peer.rig.destroy();
        this.teammates.delete(id);
      }
    }
    if (!room || !self) return;
    if (time >= this.nextPoseAt) {
      this.nextPoseAt = time + 80;
      const pose = { x: Math.round(this.playerRig.x), y: Math.round(this.playerRig.y), frame: Number(this.playerBody.frame.name) };
      if (pose.x !== this.lastPose?.x || pose.y !== this.lastPose?.y || pose.frame !== this.lastPose?.frame) {
        mp.sendWs('hideout:pose', { code: room.code, hostId: room.hostId, pose });
        this.lastPose = pose;
      }
    }

    for (const member of room.members) {
      const pose = member.hideoutPose;
      if (!pose || member.userId === self.userId) continue;
      const sheet = getOperatorDef(member.operatorId).sheetKey;
      const texture = this.textures.exists(sheet) ? sheet : 'limezu_scout_1';
      let peer = this.teammates.get(member.userId);
      if (!peer) {
        const sprite = this.add.sprite(0, 0, texture);
        const name = this.add.text(0, -48, member.username, worldTextStyle('11px', '#bbf7d0', 2.5)).setOrigin(0.5, 1);
        peer = { sprite, rig: this.add.container(pose.x, pose.y, [sprite, name]) };
        this.teammates.set(member.userId, peer);
      }
      const limezu = texture.startsWith('limezu_');
      const frame = this.textures.get(texture).has(String(pose.frame)) ? pose.frame : 0;
      peer.sprite.setTexture(texture, frame).setOrigin(0.5, limezu ? 0.85 : 0.5)
        .setScale(limezu ? 1 : 0.55).setY(limezu ? 4 : 0);
      const blend = 1 - Math.exp(-delta / 45);
      peer.rig.x += (pose.x - peer.rig.x) * blend;
      peer.rig.y += (pose.y - peer.rig.y) * blend;
      peer.rig.setDepth(peer.rig.y + 18);
    }
  }

  update(time: number, delta: number): void {
    this.syncTeammates(time, delta);
    const dt = delta / 1000;
    this.updateRangeTargets(time);
    this.updateBullets(time, dt);
    this.updateCampCats(time, dt);
    this.updateBallPhysics(time, dt);

    if (this.isPausedByUi || !this.forestOutpostReady) return;

    // 瞄准角（触控模式下保留右摇杆方向，避免左摇杆触摸点抢夺瞄准）
    if (this.useTouchAim) {
      if (this.touchAimState.active && this.touchAimState.angle !== null) {
        this.aimAngle = this.touchAimState.angle;
        if (this.weaponHolstered && this.loadout.weapon) {
          this.setWeaponHolstered(false);
        }
      } else if (Math.hypot(this.touchMoveVec.x, this.touchMoveVec.y) > 0.15) {
        this.aimAngle = Math.atan2(this.touchMoveVec.y, this.touchMoveVec.x);
      }
    } else {
      const ptr = this.input.activePointer;
      const wp = this.cameras.main.getWorldPoint(ptr.x, ptr.y);
      this.aimAngle = Phaser.Math.Angle.Between(this.playerRig.x, this.playerRig.y, wp.x, wp.y);
    }

    // 拔/收枪统一由 X 键手动控制，不再靠近靶场自动拔枪

    // 移动
    let vx = this.touchMoveVec.x;
    let vy = this.touchMoveVec.y;
    if (this.keys.A.isDown || this.keys.LEFT.isDown) vx -= 1;
    if (this.keys.D.isDown || this.keys.RIGHT.isDown) vx += 1;
    if (this.keys.W.isDown || this.keys.UP.isDown) vy -= 1;
    if (this.keys.S.isDown || this.keys.DOWN.isDown) vy += 1;

    const mag = Math.hypot(vx, vy);
    if (this.isSitting && mag > 0.1) {
      this.standUp();
    }
    const speed = 175;
    const body = this.playerRig.body as Phaser.Physics.Arcade.Body;
    // 拔枪状态：朝向跟随瞄准方向（支持边左退边右射）；收枪状态：朝向跟随移动方向
    if (!this.weaponHolstered) {
      const ax = Math.cos(this.aimAngle);
      const ay = Math.sin(this.aimAngle);
      if (Math.abs(ax) >= Math.abs(ay)) {
        this.lastFacingDir = ax < 0 ? 'left' : 'right';
      } else {
        this.lastFacingDir = ay < 0 ? 'up' : 'down';
      }
    } else if (mag > 0.05) {
      if (Math.abs(vx) >= Math.abs(vy)) {
        this.lastFacingDir = vx < 0 ? 'left' : 'right';
      } else {
        this.lastFacingDir = vy < 0 ? 'up' : 'down';
      }
    }

    if (time < this.meleeLungeUntil) {
      body.setVelocity(this.meleeLungeVx, this.meleeLungeVy);
    } else if (mag > 0.05) {
      const moveSpeed = time < this.meleeSlowUntil || this.axeChargeActive ? speed * 0.5 : this.knifeChargeActive ? speed * 0.7 : speed;
      body.setVelocity((vx / mag) * moveSpeed, (vy / mag) * moveSpeed);
      this.walkAnimPhase += dt * 10;
      const isLmz = this.playerBody.texture.key.startsWith('limezu_');
      if (isLmz) {
        const walkStart =
          this.lastFacingDir === 'right'
            ? 48
            : this.lastFacingDir === 'up'
            ? 54
            : this.lastFacingDir === 'left'
            ? 60
            : 66;
        this.playerBody.setFrame(walkStart + (Math.floor(this.walkAnimPhase) % 6));
      } else {
        const frameBase =
          this.lastFacingDir === 'down'
            ? 0
            : this.lastFacingDir === 'left'
            ? 4
            : this.lastFacingDir === 'right'
            ? 8
            : 12;
        this.playerBody.setFrame(frameBase + (Math.floor(this.walkAnimPhase) % 4));
      }
    } else {
      body.setVelocity(0, 0);
      const isLmz = this.playerBody.texture.key.startsWith('limezu_');
      if (isLmz) {
        const idleFrame =
          this.lastFacingDir === 'right'
            ? 0
            : this.lastFacingDir === 'up'
            ? 1
            : this.lastFacingDir === 'left'
            ? 2
            : 3;
        this.playerBody.setFrame(idleFrame);
      } else {
        const idleFrame =
          this.lastFacingDir === 'down'
            ? 0
            : this.lastFacingDir === 'left'
            ? 4
            : this.lastFacingDir === 'right'
            ? 8
            : 12;
        this.playerBody.setFrame(idleFrame);
      }
    }

    this.playerRig.setDepth(body.bottom);

    // 走进左侧大帐篷（帐内透视区域）平滑揭开「帐篷顶盖」，走出平滑盖回
    let isIndoors = false;
    if (this.tentRoofImg && this.tentRevealRect) {
      const inside = this.tentRevealRect.contains(body.center.x, body.center.y);
      isIndoors = inside;
      const targetAlpha = inside ? 0 : 1;
      const cur = this.tentRoofImg.alpha;
      const lerp = Math.min(1, delta * 0.014);
      if (Math.abs(targetAlpha - cur) > 0.01) {
        this.tentRoofImg.setAlpha(cur + (targetAlpha - cur) * lerp);
      } else if (cur !== targetAlpha) {
        this.tentRoofImg.setAlpha(targetAlpha);
      }
    }
    this.weather?.update(delta, isIndoors);
    // 玩家提起提灯时，灯具与真实光源随手跟随（微幅轻晃）
    if (this.carryingLantern && this.tentLanternImg) {
      const handSide = this.lastFacingDir === 'left' ? -12 : 12;
      const swayY = mag > 0.05 ? Math.sin(time * 0.012) * 1.5 : 0;
      const lx = body.center.x + handSide;
      const ly = body.center.y + 8 + swayY;
      this.tentLanternImg.setPosition(lx, ly).setDepth(body.bottom + 1);
      this.lighting?.updateLightPosition('tent_lantern', lx, ly - 12);
    }

    const curWeather = this.weather?.getWeather() ?? 'clear';
    const curTod = this.lighting?.getTimeOfDay() ?? 'noon';
    // 下雨 / 雷暴会自动浇灭正在燃烧的篝火
    if (this.campfireLit && (curWeather === 'rain' || curWeather === 'storm')) {
      this.setCampfireLit(false, true);
      this.lighting?.notify('雨水浇灭了篝火');
    }
    this.lighting?.update(delta, body.center.x, body.center.y, isIndoors, curWeather, this.aimAngle);
    const lit = curTod === 'evening' || curTod === 'night' || curWeather === 'storm';
    if (this.tentLanternImg && this.textures.exists('camp_lantern_on')) {
      const targetKey = lit ? 'camp_lantern_on' : 'camp_lantern_off';
      if (this.tentLanternImg.texture.key !== targetKey) {
        this.tentLanternImg.setTexture(targetKey);
      }
    }
    if (this.tentDeskLanternImg && this.textures.exists('camp_lantern_on')) {
      const targetKey = lit ? 'camp_lantern_on' : 'camp_lantern_off';
      if (this.tentDeskLanternImg.texture.key !== targetKey) {
        this.tentDeskLanternImg.setTexture(targetKey);
      }
      // 跟随帐篷顶盖同步显隐，避免盖顶时看到桌灯穿模
      this.tentDeskLanternImg.setAlpha(1 - (this.tentRoofImg?.alpha ?? 1));
    }
    if (this.redLanternLitImg) {
      this.redLanternLitImg.setVisible(lit);
    }

    // 雨天 / 雷暴时大帐篷前檐滴水落到台阶溅起小水花
    if (
      (curWeather === 'rain' || curWeather === 'storm') &&
      (this.tentRoofImg?.alpha ?? 0) > 0.5 &&
      time >= this.nextEaveDripAt
    ) {
      this.nextEaveDripAt = time + (curWeather === 'storm' ? 140 : 280);
      const dx = Phaser.Math.Between(118, 412);
      const drop = this.add.rectangle(dx, 412, 1.5, 4, 0xcbe5ff, 0.72).setDepth(450);
      this.tweens.add({
        targets: drop,
        y: 446,
        duration: 240,
        ease: 'Quad.In',
        onComplete: () => {
          drop.destroy();
          const sp = this.add.ellipse(dx, 447, 5, 2).setStrokeStyle(1, 0xdbeeff, 0.5).setDepth(449);
          this.tweens.add({
            targets: sp,
            width: 12,
            height: 4,
            alpha: 0,
            duration: 220,
            onComplete: () => sp.destroy(),
          });
        },
      });
    }

    // 走路脚底扬尘 / 雨天踩水波纹
    if (mag > 0.05 && time >= this.nextStepFxAt) {
      this.nextStepFxAt = time + 145;
      const wId = this.weather?.getWeather() ?? 'clear';
      if (!isIndoors && (wId === 'rain' || wId === 'storm')) {
        const rip = this.add
          .ellipse(body.center.x, body.bottom + 1, 6, 2.5)
          .setStrokeStyle(1, 0xdbeeff, 0.58)
          .setDepth(Math.max(0, body.bottom - 1));
        this.tweens.add({
          targets: rip,
          width: 18,
          height: 7,
          alpha: 0,
          duration: 360,
          ease: 'Sine.Out',
          onComplete: () => rip.destroy(),
        });
      } else {
        const dust = this.add
          .rectangle(
            body.center.x + Phaser.Math.Between(-5, 5),
            body.bottom + 1,
            3,
            3,
            0xdcc6a0,
            0.62
          )
          .setDepth(Math.max(0, body.bottom - 1));
        this.tweens.add({
          targets: dust,
          y: dust.y - 5,
          scale: 1.5,
          alpha: 0,
          duration: 280,
          onComplete: () => dust.destroy(),
        });
      }
    }

    this.weaponRecoil = Phaser.Math.Linear(this.weaponRecoil, 0, 0.25);
    const facingLeft = Math.cos(this.aimAngle) < 0;
    const aimingUp = Math.sin(this.aimAngle) < -0.35;
    const isAxeNow = this.playerWeaponSprite.texture.key === 'weapon_fire_axe';
    const isKnifeNow = this.playerWeaponSprite.texture.key === 'weapon_knife';
    const isPistolNow =
      this.playerWeaponSprite.texture.key === 'weapon_pistol' ||
      this.playerWeaponSprite.texture.key === 'weapon_glock' ||
      this.playerWeaponSprite.texture.key === 'weapon_deagle' ||
      this.playerWeaponSprite.texture.key === 'weapon_revolver';
    const isLongGun = !isAxeNow && !isKnifeNow && !isPistolNow;
    const grip = getWeaponGripOrigin(this.playerWeaponSprite.texture.key);
    const meleeElapsed = this.meleeAnimStart >= 0 ? time - this.meleeAnimStart : this.meleeAnimDuration;
    const inMelee = this.meleeAnimStart >= 0 && meleeElapsed >= 0 && meleeElapsed < this.meleeAnimDuration;
    const meleeP = inMelee ? Math.min(1, meleeElapsed / Math.max(1, this.meleeAnimDuration)) : 1;
    let meleeReach = 0;
    let meleeRot = 0;
    let bodyKickX = 0;
    let bodyKickY = 0;
    if (inMelee) {
      const k = Math.sin(meleeP * Math.PI);
      const a = this.meleeAnimAngle;
      if (this.meleeAnimKind === 'axe_spin') {
        // 人物按 4 方向帧依次转身（右→下→左→上），不再纸片式旋转
        const spinA = meleeP * Math.PI * 2;
        meleeRot = spinA;
        meleeReach = 4;
        bodyKickX = Math.cos(spinA) * 2.0;
        bodyKickY = Math.sin(spinA) * 1.4;
        this.playerBody?.setRotation(0);
        const isLmzSpin = this.playerBody?.texture.key.startsWith('limezu_');
        if (isLmzSpin && this.playerBody) {
          const dirIdx = Math.floor(((spinA % (Math.PI * 2)) / (Math.PI * 2)) * 4) % 4;
          // LimeZu idle frames: right=0, up=1, left=2, down=3
          const spinFrames = [0, 3, 2, 1];
          this.playerBody.setFrame(spinFrames[dirIdx]);
        }
      } else if (this.meleeAnimKind === 'axe_slam') {
        const idleA = facingLeft ? 0.78 : -0.78;
        const raiseA = facingLeft ? 1.82 : -1.82;
        const slamA = facingLeft ? -1.04 : 1.04;
        if (meleeP < 0.34) {
          const p0 = meleeP / 0.34;
          const e0 = 1 - Math.pow(1 - p0, 2);
          meleeRot = Phaser.Math.Linear(idleA, raiseA, e0);
          meleeReach = -1 * e0;
          bodyKickX = -Math.cos(a) * e0 * 2.5;
          bodyKickY = -e0 * 2.8;
        } else if (meleeP < 0.42) {
          meleeRot = raiseA;
          meleeReach = -1;
          bodyKickX = -Math.cos(a) * 2.5;
          bodyKickY = -2.8;
        } else if (meleeP < 0.56) {
          const p1 = (meleeP - 0.42) / 0.14;
          const eIn = p1 * p1 * p1;
          meleeRot = Phaser.Math.Linear(raiseA, slamA, eIn);
          meleeReach = Phaser.Math.Linear(-1, 4, eIn);
          bodyKickX = Phaser.Math.Linear(-2.5, 6.0, eIn) * Math.cos(a);
          bodyKickY = Phaser.Math.Linear(-2.8, 3.6, eIn) + Math.sin(a) * p1 * 2.6;
        } else if (meleeP < 0.75) {
          meleeRot = slamA;
          meleeReach = 4;
          bodyKickX = Math.cos(a) * 6.0;
          bodyKickY = 3.6 + Math.sin(a) * 2.6;
        } else {
          const p3 = (meleeP - 0.75) / 0.25;
          const e3 = 1 - Math.pow(1 - p3, 2);
          meleeRot = Phaser.Math.Linear(slamA, idleA, e3);
          meleeReach = Phaser.Math.Linear(4, 0, e3);
          bodyKickX = Math.cos(a) * 6.0 * (1 - e3);
          bodyKickY = (3.6 + Math.sin(a) * 2.6) * (1 - e3);
        }
      } else if (this.meleeAnimKind === 'fan_sweep') {
        const half = this.meleeAnimSweepHalf || 0.72;
        const ease = 1 - Math.pow(1 - meleeP, 2.2);
        const sweepRel = Phaser.Math.Linear(-half, half, ease);
        meleeRot = sweepRel;
        const specNow = getMeleeWeaponSpec(this.loadout.weapon);
        const pushBase = specNow && specNow.range >= 90 ? 22 : 10;
        meleeReach = k * pushBase;
        bodyKickX = Math.cos(a + sweepRel * 0.35) * k * 5.0;
        bodyKickY = Math.sin(a + sweepRel * 0.35) * k * 4.0;
      } else if (this.meleeAnimKind === 'bottle_swing') {
        const ease = 1 - Math.pow(1 - meleeP, 2);
        const startA = facingLeft ? 0.85 : -0.85;
        const endA = facingLeft ? -0.95 : 0.95;
        meleeRot = Phaser.Math.Linear(startA, endA, ease);
        meleeReach = k * 11;
        bodyKickX = Math.cos(a) * k * 4.5;
        bodyKickY = Math.sin(a) * k * 3.5;
      } else if (this.meleeAnimKind === 'bottle_jab') {
        meleeReach = k * 15;
        meleeRot = facingLeft ? -0.14 * k : 0.14 * k;
        bodyKickX = Math.cos(a) * k * 6.0;
        bodyKickY = Math.sin(a) * k * 4.5;
      } else if (this.meleeAnimKind === 'nail_bat_smash') {
        // 带蓄势高举感的沉重下砸
        const upAng = facingLeft ? 1.45 : -1.45;
        const downAng = facingLeft ? -1.05 : 1.05;
        if (meleeP < 0.28) {
          const p0 = meleeP / 0.28;
          meleeRot = Phaser.Math.Linear(upAng * 0.5, upAng, p0);
          meleeReach = -2 * p0;
          bodyKickX = -Math.cos(a) * 2.5 * p0;
          bodyKickY = -2.2 * p0;
        } else {
          const p1 = (meleeP - 0.28) / 0.72;
          const e = 1 - Math.pow(1 - p1, 3);
          meleeRot = Phaser.Math.Linear(upAng, downAng, e);
          meleeReach = Math.sin(p1 * Math.PI) * 15;
          bodyKickX = Math.cos(a) * Math.sin(p1 * Math.PI) * 6;
          bodyKickY = Math.sin(a) * Math.sin(p1 * Math.PI) * 4 + Math.sin(p1 * Math.PI) * 3;
        }
      } else if (this.meleeAnimKind === 'blade_arc_fast') {
        const ease = 1 - Math.pow(1 - meleeP, 2.4);
        meleeRot = Phaser.Math.Linear(facingLeft ? 0.9 : -0.9, facingLeft ? -0.9 : 0.9, ease);
        meleeReach = k * 11;
        bodyKickX = Math.cos(a) * k * 4.5;
        bodyKickY = Math.sin(a) * k * 3.5;
      } else if (this.meleeAnimKind === 'katana_flash') {
        const isLmz = this.playerBody?.texture.key.startsWith('limezu_');
        const ease = 1 - Math.pow(1 - meleeP, 3);
        meleeRot = Phaser.Math.Linear(facingLeft ? -1.35 : 1.35, facingLeft ? 1.25 : -1.25, ease);
        meleeReach = k * 18;
        bodyKickX = Math.cos(a) * k * 9.0;
        bodyKickY = Math.sin(a) * k * 6.0;
        if (isLmz && this.playerBody && meleeP < 0.25 && Math.abs(Math.cos(a)) >= Math.abs(Math.sin(a))) {
          this.playerBody.setFrame(3);
        } else if (isLmz && this.playerBody) {
          this.playerBody.setFrame(Math.abs(Math.cos(a)) >= Math.abs(Math.sin(a)) ? (Math.cos(a) >= 0 ? 0 : 2) : (Math.sin(a) >= 0 ? 3 : 1));
        }
      } else if (this.meleeAnimKind === 'hook_reap') {
        const ease = 1 - Math.pow(1 - meleeP, 2);
        meleeRot = Phaser.Math.Linear(facingLeft ? -1.25 : 1.25, facingLeft ? 0.95 : -0.95, ease);
        meleeReach = k * 15;
        bodyKickX = Math.cos(a) * k * 5.0;
        bodyKickY = Math.sin(a) * k * 4.0;
      } else if (this.meleeAnimKind === 'wood_sweep') {
        const isLmz = this.playerBody?.texture.key.startsWith('limezu_');
        const ease = 1 - Math.pow(1 - meleeP, 2.2);
        meleeRot = Phaser.Math.Linear(facingLeft ? 1.2 : -1.2, facingLeft ? -1.15 : 1.15, ease);
        meleeReach = k * 16;
        bodyKickX = Math.cos(a) * k * 6.0;
        bodyKickY = Math.sin(a) * k * 4.0;
        if (isLmz && this.playerBody && meleeP < 0.25 && Math.abs(Math.cos(a)) >= Math.abs(Math.sin(a))) {
          this.playerBody.setFrame(3);
        } else if (isLmz && this.playerBody) {
          this.playerBody.setFrame(Math.abs(Math.cos(a)) >= Math.abs(Math.sin(a)) ? (Math.cos(a) >= 0 ? 0 : 2) : (Math.sin(a) >= 0 ? 3 : 1));
        }
      } else if (this.meleeAnimKind === 'saw_grind') {
        meleeReach = k * 14 + Math.sin(time * 0.14) * 2;
        meleeRot = Math.sin(time * 0.18) * 0.12;
        bodyKickX = Math.cos(a) * k * 4.0;
        bodyKickY = Math.sin(a) * k * 3.0;
      } else if (this.meleeAnimKind === 'heavy_crush') {
        const upA = facingLeft ? 1.55 : -1.55;
        const downA = facingLeft ? -1.05 : 1.05;
        if (meleeP < 0.3) {
          const p0 = meleeP / 0.3;
          meleeRot = Phaser.Math.Linear(upA * 0.35, upA, p0);
          meleeReach = -2 * p0;
          bodyKickY = -3.2 * p0;
        } else {
          const p1 = (meleeP - 0.3) / 0.7;
          const e = 1 - Math.pow(1 - p1, 3);
          meleeRot = Phaser.Math.Linear(upA, downA, e);
          meleeReach = Math.sin(p1 * Math.PI) * 16;
          bodyKickX = Math.cos(a) * Math.sin(p1 * Math.PI) * 6.5;
          bodyKickY = Math.sin(a) * Math.sin(p1 * Math.PI) * 4.5 + Math.sin(p1 * Math.PI) * 3.5;
        }
      } else if (this.meleeAnimKind === 'shock_ping') {
        const ease = 1 - Math.pow(1 - meleeP, 2);
        meleeRot = Phaser.Math.Linear(facingLeft ? 1.0 : -1.0, facingLeft ? -1.0 : 1.0, ease);
        meleeReach = k * 14;
        bodyKickX = Math.cos(a) * k * 5.0;
        bodyKickY = Math.sin(a) * k * 3.5;
      } else if (this.meleeAnimKind === 'hatchet_cleave') {
        const ease = 1 - Math.pow(1 - meleeP, 2.5);
        meleeRot = Phaser.Math.Linear(facingLeft ? 1.25 : -1.25, facingLeft ? -0.9 : 0.9, ease);
        meleeReach = k * 13;
        bodyKickX = Math.cos(a) * k * 5.5;
        bodyKickY = Math.sin(a) * k * 4.0;
      } else if (this.meleeAnimKind === 'pipe_swing') {
        // 假 3D 扭腰转身挥击：先切朝下（或侧向）蓄力 → 猛转向攻击方向横甩
        const isLmz = this.playerBody?.texture.key.startsWith('limezu_');
        const absCos = Math.abs(Math.cos(a));
        const absSin = Math.abs(Math.sin(a));
        // LimeZu frames: right=0, up=1, left=2, down=3
        const targetFrame = absCos >= absSin ? (Math.cos(a) >= 0 ? 0 : 2) : (Math.sin(a) >= 0 ? 3 : 1);
        const windupFrame = absCos >= absSin ? 3 : (Math.cos(a) >= 0 ? 0 : 2);
        const windupA = facingLeft ? -1.15 : 1.15;
        const swingEndA = facingLeft ? 1.05 : -1.05;
        if (meleeP < 0.34) {
          const p0 = meleeP / 0.34;
          const e0 = 1 - Math.pow(1 - p0, 2);
          meleeRot = Phaser.Math.Linear(0, windupA, e0);
          meleeReach = -3 * e0;
          bodyKickX = -Math.cos(a) * 2.5 * e0;
          bodyKickY = -Math.sin(a) * 1.5 * e0 + 1.5 * e0;
          if (isLmz && this.playerBody) this.playerBody.setFrame(windupFrame);
        } else if (meleeP < 0.72) {
          const p1 = (meleeP - 0.34) / 0.38;
          const e1 = 1 - Math.pow(1 - p1, 3);
          meleeRot = Phaser.Math.Linear(windupA, swingEndA, e1);
          meleeReach = Math.sin(p1 * Math.PI) * 16;
          bodyKickX = Math.cos(a) * Math.sin(p1 * Math.PI) * 7.5;
          bodyKickY = Math.sin(a) * Math.sin(p1 * Math.PI) * 5.0;
          if (isLmz && this.playerBody) this.playerBody.setFrame(targetFrame);
        } else {
          const p2 = (meleeP - 0.72) / 0.28;
          const e2 = 1 - Math.pow(1 - p2, 2);
          meleeRot = Phaser.Math.Linear(swingEndA, 0, e2);
          meleeReach = 0;
          bodyKickX = Math.cos(a) * 3.0 * (1 - e2);
          bodyKickY = Math.sin(a) * 2.0 * (1 - e2);
          if (isLmz && this.playerBody) this.playerBody.setFrame(targetFrame);
        }
      } else if (this.meleeAnimKind === 'guitar_strum') {
        const ease = 1 - Math.pow(1 - meleeP, 2);
        meleeRot = Phaser.Math.Linear(facingLeft ? 0.9 : -0.9, facingLeft ? -0.7 : 0.7, ease);
        meleeReach = k * 10;
        bodyKickX = Math.cos(a) * k * 4.0;
        bodyKickY = Math.sin(a) * k * 3.0;
      } else if (this.meleeAnimKind === 'guitar_slap') {
        const ease = 1 - Math.pow(1 - meleeP, 2);
        meleeRot = Phaser.Math.Linear(facingLeft ? -0.95 : 0.95, facingLeft ? 0.85 : -0.85, ease);
        meleeReach = k * 13;
        bodyKickX = Math.cos(a) * k * 5.0;
        bodyKickY = Math.sin(a) * k * 3.5;
      } else if (this.meleeAnimKind === 'guitar_chord') {
        const upAng = facingLeft ? 1.45 : -1.45;
        const downAng = facingLeft ? -1.0 : 1.0;
        if (meleeP < 0.3) {
          const p0 = meleeP / 0.3;
          meleeRot = Phaser.Math.Linear(upAng * 0.4, upAng, p0);
          meleeReach = -2 * p0;
          bodyKickY = -3 * p0;
        } else {
          const p1 = (meleeP - 0.3) / 0.7;
          const e = 1 - Math.pow(1 - p1, 3);
          meleeRot = Phaser.Math.Linear(upAng, downAng, e);
          meleeReach = Math.sin(p1 * Math.PI) * 16;
          bodyKickX = Math.cos(a) * Math.sin(p1 * Math.PI) * 6;
          bodyKickY = Math.sin(a) * Math.sin(p1 * Math.PI) * 4 + Math.sin(p1 * Math.PI) * 3;
        }
      } else if (this.meleeAnimKind === 'chop_down') {
        const easeOut = 1 - Math.pow(1 - meleeP, 2);
        meleeReach = k * 12;
        const upAng = facingLeft ? 1.15 : -1.15;
        const downAng = facingLeft ? -0.95 : 0.95;
        meleeRot = Phaser.Math.Linear(upAng, downAng, easeOut);
        bodyKickX = Math.cos(a) * k * 4.5;
        bodyKickY = Math.sin(a) * k * 3 + k * 2.5;
      } else {
        const lane = this.meleeAnimKind === 'thrust_high' ? -3 : this.meleeAnimKind === 'thrust_low' ? 3 : 0;
        const specNow = getMeleeWeaponSpec(this.loadout.weapon);
        const thrustPush =
          specNow && specNow.range >= 90
            ? Math.min(38, 12 + Math.round((specNow.range - 80) * 0.48))
            : 9;
        const kickPush = specNow && specNow.range >= 90 ? 7.0 : 4.5;
        meleeReach = k * thrustPush;
        meleeRot = 0;
        bodyKickX = Math.cos(a) * k * kickPush - Math.sin(a) * (lane * 0.4 * k);
        bodyKickY = Math.sin(a) * k * kickPush + Math.cos(a) * (lane * 0.4 * k);
      }
    } else {
      this.meleeAnimStart = -1;
      this.playerBody?.setRotation(0);
    }
    this.playerSprite?.setPosition(bodyKickX, bodyKickY);
    const isPipeNow = this.playerWeaponSprite.texture.key === 'weapon_m06';
    const isThrustNow = inMelee && this.meleeAnimKind !== 'chop_down' && this.meleeAnimKind !== 'axe_slam';
    const reach = (isAxeNow ? 1 : isPipeNow ? 0 : Math.max(1, 4 - this.weaponRecoil)) + meleeReach;
    const sideX = facingLeft
      ? (isLongGun ? -2 : isPipeNow ? -4 : isAxeNow ? -6 : -8)
      : (isLongGun ? 2 : isPipeNow ? 4 : isAxeNow ? 6 : 8);
    const baseWy = isAxeNow ? 2 : isPipeNow ? 1 : isLongGun ? 4 : -2;
    const wx = sideX + Math.cos(this.aimAngle) * reach + bodyKickX * 0.6;
    const wy = baseWy + Math.sin(this.aimAngle) * reach * (isAxeNow ? 0.25 : isThrustNow ? 0.95 : 0.7) + bodyKickY * 0.6;
    const rp = this.isReloading && this.reloadTimer ? Phaser.Math.Clamp(this.reloadTimer.getProgress(), 0, 1) : -1;
    let reloadTilt = 0;
    let reloadDropY = 0;
    if (rp >= 0) {
      if (rp < 0.25) {
        const t = rp / 0.25;
        reloadTilt = (facingLeft ? -0.62 : 0.62) * t;
        reloadDropY = 4 * t;
      } else if (rp < 0.75) {
        const t = (rp - 0.25) / 0.5;
        reloadTilt = (facingLeft ? -0.62 : 0.62) + Math.sin(t * Math.PI * 2) * 0.14;
        reloadDropY = 4 + Math.sin(t * Math.PI) * 1.5;
      } else {
        const t = (rp - 0.75) / 0.25;
        reloadTilt = (facingLeft ? -0.62 : 0.62) * (1 - t);
        reloadDropY = 4 * (1 - t);
      }
      if (!this.reloadBarGfx) this.reloadBarGfx = this.add.graphics().setDepth(9200);
      const rb = this.reloadBarGfx;
      rb.clear();
      const bw = 38;
      const bh = 5;
      const left = Math.round(this.playerRig.x - bw / 2);
      const top = Math.round(this.playerRig.y + 18);
      rb.fillStyle(0x090d11, 0.85);
      rb.fillRect(left - 1, top - 1, bw + 2, bh + 2);
      rb.fillStyle(0x1f2937, 0.9);
      rb.fillRect(left, top, bw, bh);
      rb.fillStyle(0xf3c64f, 1);
      rb.fillRect(left, top, Math.max(2, Math.round(bw * rp)), bh);
    } else {
      this.reloadBarGfx?.clear();
    }
    const genericCharging =
      this.genericHeavyChargeActive && !this.weaponHolstered && !this.usingKnife && !inMelee;
    const gWeaponId = genericCharging ? (this.loadout.weapon ?? '') : '';
    const isStaffTwirl = gWeaponId === 'weapon_m09' || gWeaponId === 'weapon_m25';
    const isKatanaStance = gWeaponId === 'weapon_m47' || gWeaponId === 'weapon_m48' || gWeaponId === 'weapon_m29';
    const isHeavyRaise = gWeaponId === 'weapon_m38' || gWeaponId === 'weapon_m30' || gWeaponId === 'weapon_m20' || gWeaponId === 'weapon_m45';
    const isDeflectGuard = gWeaponId === 'weapon_m24' || gWeaponId === 'weapon_m16' || gWeaponId === 'weapon_m40';
    const isBatterWindup = gWeaponId === 'weapon_m41' || gWeaponId === 'weapon_m42' || gWeaponId === 'weapon_m36' || gWeaponId === 'weapon_m50';
    const isThrowCock = gWeaponId === 'weapon_m07' || gWeaponId === 'weapon_m27' || gWeaponId === 'weapon_m19' || gWeaponId === 'weapon_m33' || gWeaponId === 'weapon_m46';
    const isBuzzTremble = gWeaponId === 'weapon_m37' || gWeaponId === 'weapon_m43';
    const isHookCoil = gWeaponId === 'weapon_m10' || gWeaponId === 'weapon_m11';

    const spearTwirling =
      this.genericHeavyChargeActive &&
      this.loadout.weapon === 'weapon_m01' &&
      !this.weaponHolstered &&
      !this.usingKnife &&
      !inMelee;
    const anyTwirl = spearTwirling || isStaffTwirl;
    const guitarStrumPose = this.guitarPlaying && !this.weaponHolstered && !this.usingKnife && !inMelee;
    const pipeChargingPose = this.pipeChargeActive && !this.weaponHolstered && !this.usingKnife && !inMelee;
    const pipeChargeP = pipeChargingPose ? Phaser.Math.Clamp((time - this.pipeChargeStartAt) / 420, 0, 1) : 0;
    const pipeJitterAmt = 0.9 + pipeChargeP * 1.1;
    const twirlAng = anyTwirl
      ? ((time - this.genericHeavyChargeStartAt) / 1000) * Math.PI * 6.5
      : 0;
    const genJitter = Math.sin(time * 0.11) * 0.06;
    const finalRot = anyTwirl
      ? twirlAng
      : pipeChargingPose || isHeavyRaise
        ? -Math.PI / 2 + Math.sin(time * 0.11) * (0.045 + pipeChargeP * 0.045)
        : isKatanaStance
          ? (facingLeft ? Math.PI - 0.18 : 0.18) + Math.sin(time * 0.14) * 0.03
          : isDeflectGuard
            ? (facingLeft ? Math.PI / 2 : -Math.PI / 2) + (facingLeft ? -0.18 : 0.18)
            : isBatterWindup
              ? (facingLeft ? -0.95 : 0.95 - Math.PI) + Math.PI * 0.85 + genJitter * 0.5
              : isThrowCock
                ? (facingLeft ? 0.85 : -2.25) + genJitter * 0.6
                : isBuzzTremble
                  ? this.aimAngle + Math.sin(time * 0.22) * 0.11
                  : isHookCoil
                    ? (facingLeft ? Math.PI + 0.95 : -0.95) + genJitter
                    : guitarStrumPose
                      ? (facingLeft ? 0.22 : -0.22) + Math.sin(time / 70) * 0.06
                      : isAxeNow
                        ? (inMelee
                            ? this.meleeAnimKind === 'axe_spin'
                              ? meleeRot
                              : (facingLeft ? Math.PI : 0) + meleeRot
                            : (facingLeft ? Math.PI + 0.78 : -0.78))
                        : isKnifeNow
                          ? (inMelee
                              ? this.aimAngle + meleeRot
                              : (facingLeft ? Math.PI + 0.55 : -0.55))
                          : this.aimAngle + meleeRot + reloadTilt;
    this.playerWeaponSprite
      .setOrigin(
        anyTwirl ? 0.46 : guitarStrumPose ? 0.5 : pipeChargingPose || isHeavyRaise ? 0.3 : grip.x,
        anyTwirl || guitarStrumPose ? 0.5 : pipeChargingPose || isHeavyRaise ? 0.5 : (facingLeft ? 1 - grip.y : grip.y)
      )
      .setPosition(
        anyTwirl
          ? (facingLeft ? -4 : 4)
          : pipeChargingPose || isHeavyRaise
            ? (facingLeft ? -4 : 4) + Math.sin(time * 0.09) * pipeJitterAmt
            : isKatanaStance
              ? (facingLeft ? 4 : -4) + Math.sin(time * 0.15) * 0.8
              : isDeflectGuard
                ? (facingLeft ? -8 : 8)
                : isBatterWindup
                  ? (facingLeft ? 6 : -6)
                  : isThrowCock
                    ? (facingLeft ? 5 : -5)
                    : guitarStrumPose
                      ? (facingLeft ? -3 : 3) + Math.sin(time / 70) * 0.8
                      : inMelee && this.meleeAnimKind === 'axe_spin'
                        ? Math.cos(meleeRot) * 10
                        : wx,
        anyTwirl
          ? -2
          : pipeChargingPose || isHeavyRaise
            ? 2 + Math.cos(time * 0.12) * (pipeJitterAmt * 0.6)
            : isKatanaStance
              ? 6
              : isDeflectGuard
                ? -1
                : isBatterWindup
                  ? -4
                  : isThrowCock
                    ? -6
                    : guitarStrumPose
                      ? -2 + Math.abs(Math.sin(time / 70)) * 0.8
                      : inMelee && this.meleeAnimKind === 'axe_spin'
                        ? Math.sin(meleeRot) * 8
                        : wy + reloadDropY
      )
      .setRotation(finalRot)
      .setFlipX(guitarStrumPose ? !facingLeft : false)
      .setFlipY(anyTwirl || guitarStrumPose || pipeChargingPose || isHeavyRaise || isDeflectGuard ? false : facingLeft);

    // 消防斧右键蓄力旋风斩（靶场无体力限制，便于直接测试手感）
    if (this.loadout.weapon === 'weapon_fire_axe' && !this.weaponHolstered && !this.usingKnife) {
      const rightDown = this.input.activePointer.rightButtonDown();
      if (rightDown && !this.axeChargeActive) {
        this.axeChargeActive = true;
        this.axeChargeStartAt = time;
      } else if (this.axeChargeActive && rightDown) {
        if (!this.axeChargeGfx) this.axeChargeGfx = this.add.graphics().setDepth(2);
        const cg = this.axeChargeGfx;
        cg.clear();
        const p = Phaser.Math.Clamp((time - this.axeChargeStartAt) / 800, 0, 1);
        drawAxeSpinIndicator(cg, this.playerRig.x, this.playerRig.y, p, 64);
      } else if (this.axeChargeActive && !rightDown) {
        const heldMs = time - this.axeChargeStartAt;
        this.axeChargeActive = false;
        this.axeChargeGfx?.clear();
        // 必须蓄满（>= 800ms）才能释放重击
        if (heldMs >= 800) {
          const charge = 1;
          const full = true;
          this.meleeAnimKind = 'axe_spin';
          this.meleeAnimStart = time;
          this.meleeAnimDuration = 320;
          this.meleeSlowUntil = time + 320;
          soundEngine.playKnifeSlash();
          spawnAxeSpinVfx(this, this.playerRig.x, this.playerRig.y - 2, full, 710, full ? 64 : 56);
          this.cameras.main.shake(full ? 115 : 80, full ? 0.0052 : 0.0036);
          const spinDmg = Math.round(58 * Phaser.Math.Linear(1.2, 2.0, charge));
          const spinR = full ? 70 : 62;
          for (const t of this.targets) {
            if (Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, t.x, t.y) <= spinR) {
              this.hitRangeTarget(t, spinDmg, 3, time);
            }
          }
        }
      }
    } else if (this.axeChargeActive) {
      this.axeChargeActive = false;
      this.axeChargeGfx?.clear();
    }

    // 菜刀右键蓄力槽（参照短剑样式：增长指示条，只有蓄满 >= 480ms 才飞出，距离 150px，高速旋转回旋）
    if (this.loadout.weapon === 'weapon_cleaver' && !this.weaponHolstered && !this.usingKnife) {
      if (this.flyingCleaver) {
        this.playerWeaponSprite.setVisible(false);
        const fc = this.flyingCleaver;
        fc.sprite.rotation += dt * (fc.returning ? -42 : 42);
        if (!fc.returning) {
          const nx = fc.sprite.x + fc.vx * dt;
          const ny = fc.sprite.y + fc.vy * dt;
          const hitWall = this.bulletBlockers.some((r) => Phaser.Geom.Rectangle.Contains(r, nx, ny));
          const distTraveled = Phaser.Math.Distance.Between(fc.startX, fc.startY, nx, ny);
          if (hitWall || distTraveled >= fc.maxDist) {
            fc.returning = true;
            soundEngine.playKnifeSlash();
          } else {
            fc.sprite.setPosition(nx, ny);
          }
          for (const t of this.targets) {
            if (!fc.hitOut.has(t.label) && Phaser.Math.Distance.Between(fc.sprite.x, fc.sprite.y, t.x, t.y) <= 28) {
              fc.hitOut.add(t.label);
              this.hitRangeTarget(t, fc.damage, 3, time);
            }
          }
        } else {
          const angBack = Phaser.Math.Angle.Between(fc.sprite.x, fc.sprite.y, this.playerRig.x, this.playerRig.y);
          const returnSpd = 500;
          fc.sprite.x += Math.cos(angBack) * returnSpd * dt;
          fc.sprite.y += Math.sin(angBack) * returnSpd * dt;
          for (const t of this.targets) {
            if (!fc.hitBack.has(t.label) && Phaser.Math.Distance.Between(fc.sprite.x, fc.sprite.y, t.x, t.y) <= 28) {
              fc.hitBack.add(t.label);
              this.hitRangeTarget(t, fc.damage, 3, time);
            }
          }
          if (Phaser.Math.Distance.Between(fc.sprite.x, fc.sprite.y, this.playerRig.x, this.playerRig.y) <= 24) {
            fc.sprite.destroy();
            this.flyingCleaver = undefined;
            this.playerWeaponSprite.setVisible(true);
            soundEngine.playHit?.(true);
          }
        }
      } else {
        const rightDown = this.input.activePointer.rightButtonDown();
        if (rightDown && !this.cleaverChargeActive) {
          this.cleaverChargeActive = true;
          this.cleaverChargeStartAt = time;
        } else if (this.cleaverChargeActive && rightDown) {
          const p = Phaser.Math.Clamp((time - this.cleaverChargeStartAt) / 480, 0, 1);
          if (!this.cleaverChargeGfx) this.cleaverChargeGfx = this.add.graphics().setDepth(2);
          this.cleaverChargeGfx.clear();
          drawKnifeLungeIndicator(this.cleaverChargeGfx, this.playerRig.x, this.playerRig.y + 6, this.aimAngle, p, 150, 12);
        } else if (this.cleaverChargeActive && !rightDown) {
          const heldMs = time - this.cleaverChargeStartAt;
          this.cleaverChargeActive = false;
          this.cleaverChargeGfx?.clear();
          // 只有蓄满（>= 480ms）菜刀才会飞出去
          if (heldMs >= 480) {
            const ang = this.aimAngle;
            const spd = 460;
            const maxDist = 150;
            const dmg = 64;
            const sp = this.add
              .image(this.playerRig.x, this.playerRig.y - 4, 'weapon_cleaver')
              .setScale(0.95)
              .setDepth(this.playerRig.y + 12);
            this.flyingCleaver = {
              sprite: sp,
              returning: false,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              startX: this.playerRig.x,
              startY: this.playerRig.y - 4,
              maxDist,
              damage: dmg,
              hitOut: new Set(),
              hitBack: new Set(),
            };
            this.playerWeaponSprite.setVisible(false);
            soundEngine.playKnifeSlash();
          }
        }
      }
    } else {
      if (this.cleaverChargeActive) {
        this.cleaverChargeActive = false;
        this.cleaverChargeGfx?.clear();
      }
      if (this.flyingCleaver) {
        this.flyingCleaver.sprite.destroy();
        this.flyingCleaver = undefined;
      }
    }

    // 持续更新 5 秒碎玻璃区域（多个重叠区域伤害不叠加：同一目标每 0.9s 最多受 1 次持续伤害与减速）
    if (this.bottleZones.length > 0) {
      for (let i = this.bottleZones.length - 1; i >= 0; i--) {
        const z = this.bottleZones[i];
        const leftMs = z.expiresAt - time;
        if (leftMs <= 0) {
          z.gfx.destroy();
          this.bottleZones.splice(i, 1);
          continue;
        }
        if (leftMs < 800) {
          z.gfx.setAlpha(Math.max(0, leftMs / 800));
        }
      }
      if (this.bottleZones.length === 0) {
        this.bottleTargetNextTick.clear();
      } else {
        for (const t of this.targets) {
          const inAnyZone = this.bottleZones.some(
            (z) => Phaser.Math.Distance.Between(z.x, z.y, t.x, t.y) <= z.radius + 10
          );
          if (!inAnyZone) continue;
          const nextAt = this.bottleTargetNextTick.get(t.label) ?? 0;
          if (time >= nextAt) {
            this.bottleTargetNextTick.set(t.label, time + 900);
            this.hitRangeTarget(t, 14, 3, time);
            // 在被减速目标脚下闪一下翠绿减速光环
            const slowRing = this.add.ellipse(t.x, t.y + 10, 34, 16, 0x34d399, 0.25).setDepth(3);
            slowRing.setStrokeStyle(1.6, 0x6ee7b7, 0.9);
            this.tweens.add({
              targets: slowRing,
              alpha: 0,
              scale: 1.25,
              duration: 420,
              onComplete: () => slowRing.destroy(),
            });
          }
        }
      }
    }

    // 碎酒瓶：王者荣耀式地面范围圈抛掷（按住右键显示范围圈并跟随鼠标、超距卡在最远点，松手抛掷碎裂 5 秒）
    if (this.loadout.weapon === 'weapon_bottle' && !this.weaponHolstered && !this.usingKnife) {
      const rightDown = this.input.activePointer.rightButtonDown();
      const maxRange = 190;
      const aoeRadius = 56;
      if (rightDown) {
        this.bottleAimActive = true;
        const ptr = this.input.activePointer;
        ptr.updateWorldPoint(this.cameras.main);
        const px = this.playerRig.x;
        const py = this.playerRig.y;
        const dx = ptr.worldX - px;
        const dy = ptr.worldY - py;
        const dist = Math.hypot(dx, dy);
        if (dist > maxRange && dist > 0.001) {
          this.bottleAimTargetX = px + (dx / dist) * maxRange;
          this.bottleAimTargetY = py + (dy / dist) * maxRange;
        } else {
          this.bottleAimTargetX = ptr.worldX;
          this.bottleAimTargetY = ptr.worldY;
        }
        if (!this.bottleAimGfx) this.bottleAimGfx = this.add.graphics().setDepth(2);
        const bg = this.bottleAimGfx;
        bg.clear();
        // 1) 最远投掷距离外环
        bg.fillStyle(0x10b981, 0.04);
        bg.fillCircle(px, py, maxRange);
        bg.lineStyle(1.5, 0x6ee7b7, 0.36);
        bg.strokeCircle(px, py, maxRange);
        // 2) 人物 → 落点 抛物线虚线（与实际 throwBottleTo 飞行弧线 1:1 一致）
        const tx = this.bottleAimTargetX;
        const ty = this.bottleAimTargetY;
        const aimDist = Phaser.Math.Distance.Between(px, py - 6, tx, ty);
        const peakH = Math.round(Phaser.Math.Clamp(aimDist * 0.28, 28, 56));
        const dashCount = 14;
        bg.lineStyle(2.2, 0xa7f3d0, 0.78);
        for (let s = 0; s < dashCount; s += 2) {
          const t0 = s / dashCount;
          const t1 = Math.min(1, (s + 1.15) / dashCount);
          const sub = 4;
          bg.beginPath();
          for (let k = 0; k <= sub; k++) {
            const t = Phaser.Math.Linear(t0, t1, k / sub);
            const lx = Phaser.Math.Linear(px, tx, t);
            const ly = Phaser.Math.Linear(py - 6, ty, t) - Math.sin(t * Math.PI) * peakH;
            if (k === 0) bg.moveTo(lx, ly);
            else bg.lineTo(lx, ly);
          }
          bg.strokePath();
        }
        // 3) 跟随鼠标的碎玻璃作用范围圈
        bg.fillStyle(0x34d399, 0.2);
        bg.fillCircle(tx, ty, aoeRadius);
        bg.lineStyle(2.2, 0xecfdf5, 0.92);
        bg.strokeCircle(tx, ty, aoeRadius);
        bg.fillStyle(0xecfdf5, 0.9);
        bg.fillCircle(tx, ty, 3);
      } else if (this.bottleAimActive && !rightDown) {
        this.bottleAimActive = false;
        this.bottleAimGfx?.clear();
        if (time >= this.genericHeavyCooldownUntil) {
          this.genericHeavyCooldownUntil = time + 500;
          this.throwBottleTo(this.bottleAimTargetX, this.bottleAimTargetY, time);
        }
      }
    } else if (this.bottleAimActive) {
      this.bottleAimActive = false;
      this.bottleAimGfx?.clear();
    }

    // 木质钉棒：圆圈蓄力跃起砸地（满蓄变红，松手跳向圆圈伤害并击退周围敌人）
    if (this.loadout.weapon === 'weapon_m03' && !this.weaponHolstered && !this.usingKnife && !this.nailLeaping) {
      const rightDown = this.input.activePointer.rightButtonDown();
      const maxRange = 115;
      const aoeRadius = 44;
      const chargeMs = 480;
      if (rightDown) {
        if (!this.nailLeapAimActive) {
          this.nailLeapAimActive = true;
          this.nailLeapStartAt = time;
        }
        const p = Phaser.Math.Clamp((time - this.nailLeapStartAt) / chargeMs, 0, 1);
        const full = p >= 0.98;
        const ptr = this.input.activePointer;
        ptr.updateWorldPoint(this.cameras.main);
        const px = this.playerRig.x;
        const py = this.playerRig.y;
        const dx = ptr.worldX - px;
        const dy = ptr.worldY - py;
        const dist = Math.hypot(dx, dy);
        if (dist > maxRange && dist > 0.001) {
          this.nailLeapTargetX = px + (dx / dist) * maxRange;
          this.nailLeapTargetY = py + (dy / dist) * maxRange;
        } else {
          this.nailLeapTargetX = ptr.worldX;
          this.nailLeapTargetY = ptr.worldY;
        }
        if (!this.nailLeapGfx) this.nailLeapGfx = this.add.graphics().setDepth(2);
        const ng = this.nailLeapGfx;
        ng.clear();
        const tx = this.nailLeapTargetX;
        const ty = this.nailLeapTargetY;
        const mainColor = full ? 0xef4444 : 0xf59e0b;

        // 1) 最远跃击范围外环
        ng.fillStyle(mainColor, 0.03);
        ng.fillCircle(px, py, maxRange);
        ng.lineStyle(1.4, full ? 0xf87171 : 0xfcd34d, 0.34);
        ng.strokeCircle(px, py, maxRange);

        // 2) 起跳弧线虚线
        const aimDist = Phaser.Math.Distance.Between(px, py, tx, ty);
        const peakH = Math.round(Phaser.Math.Clamp(aimDist * 0.25, 16, 36));
        ng.lineStyle(2, full ? 0xfca5a5 : 0xfde68a, 0.72);
        for (let s = 0; s < 10; s += 2) {
          const t0 = s / 10;
          const t1 = Math.min(1, (s + 1.1) / 10);
          ng.beginPath();
          for (let k = 0; k <= 3; k++) {
            const t = Phaser.Math.Linear(t0, t1, k / 3);
            const lx = Phaser.Math.Linear(px, tx, t);
            const ly = Phaser.Math.Linear(py, ty, t) - Math.sin(t * Math.PI) * peakH;
            if (k === 0) ng.moveTo(lx, ly);
            else ng.lineTo(lx, ly);
          }
          ng.strokePath();
        }

        // 3) 落点圆圈 + 醒目的红色由内向外扩散蓄力进度（满蓄整圈亮红）
        const innerR = Math.max(4, aoeRadius * p);
        ng.fillStyle(0xef4444, full ? 0.18 : 0.08);
        ng.fillCircle(tx, ty, aoeRadius);
        ng.fillStyle(0xef4444, full ? 0.56 : 0.34);
        ng.fillCircle(tx, ty, innerR);
        // 扩散前沿高亮环
        ng.lineStyle(full ? 2.4 : 2.0, full ? 0xffffff : 0xfca5a5, full ? 0.95 : 0.85);
        ng.strokeCircle(tx, ty, innerR);
        // 外圈固定边界
        ng.lineStyle(full ? 3.0 : 2.0, full ? 0xef4444 : 0xf87171, full ? 1.0 : 0.82);
        ng.strokeCircle(tx, ty, aoeRadius);
        ng.fillStyle(0xffffff, 0.95);
        ng.fillCircle(tx, ty, 3);
      } else if (this.nailLeapAimActive && !rightDown) {
        const held = time - this.nailLeapStartAt;
        this.nailLeapAimActive = false;
        this.nailLeapGfx?.clear();
        if (held >= chargeMs && time >= this.genericHeavyCooldownUntil) {
          this.genericHeavyCooldownUntil = time + 650;
          this.executeNailLeapSlam(this.nailLeapTargetX, this.nailLeapTargetY);
        }
      }
    } else if (this.nailLeapAimActive) {
      this.nailLeapAimActive = false;
      this.nailLeapGfx?.clear();
    }

    // 木吉他：按住右键持续弹奏，每隔 0.45s 发出音波击退周围敌人并飘散音符，每 2 秒消耗 1 点耐久
    if (this.loadout.weapon === 'weapon_m05' && !this.weaponHolstered && !this.usingKnife) {
      const rightDown = this.input.activePointer.rightButtonDown();
      if (rightDown) {
        if (!this.guitarPlaying) {
          this.guitarPlaying = true;
          this.guitarNextPulseAt = time;
          this.guitarNextWearAt = time + 2000;
        }
        // 每 2 秒扣除 1 点耐久
        if (time >= this.guitarNextWearAt) {
          this.guitarNextWearAt = time + 2000;
          const store = useGameStore();
          if (store.loadout.weapon === 'weapon_m05') {
            const wearRes = store.wearEquippedMeleeWeapon(1, 1);
            if (wearRes.broke) {
              eventBus.emit('hideout:toast', '木吉他耐久耗尽已损坏（需维修）');
            }
          }
        }
        if (time >= this.guitarNextPulseAt) {
          this.guitarNextPulseAt = time + 450;
          const px = this.playerRig.x;
          const py = this.playerRig.y;
          const waveR = 112;
          soundEngine.playKnifeSlash();

          // 扩散金色音波圆环
          const ring = this.add.circle(px, py + 2, 16, 0xfacc15, 0.12).setDepth(py + 6);
          ring.setStrokeStyle(2.8, 0xfef08a, 0.9);
          this.tweens.add({
            targets: ring,
            radius: waveR,
            alpha: 0,
            duration: 420,
            ease: 'Quad.Out',
            onComplete: () => ring.destroy(),
          });

          // 环绕飘散的 ♪ / ♫ 音符
          const noteChars = ['♪', '♫'];
          for (let i = 0; i < 4; i++) {
            const na = (Math.PI * 2 * i) / 4 + Phaser.Math.FloatBetween(-0.35, 0.35) + (time * 0.002);
            const sx = px + Math.cos(na) * 20;
            const sy = py - 2 + Math.sin(na) * 14;
            const note = this.add
              .text(sx, sy, noteChars[i % 2], {
                fontSize: '13px',
                color: i % 2 === 0 ? '#fef08a' : '#f59e0b',
                fontStyle: 'bold',
                stroke: '#451a03',
                strokeThickness: 2,
              })
              .setOrigin(0.5)
              .setDepth(920);
            this.tweens.add({
              targets: note,
              x: px + Math.cos(na) * (waveR * 0.85),
              y: py - 14 + Math.sin(na) * (waveR * 0.65),
              angle: Phaser.Math.Between(-28, 28),
              alpha: 0,
              duration: 520,
              ease: 'Quad.Out',
              onComplete: () => note.destroy(),
            });
          }

          // 伤害并持续击退周围敌人
          const store = useGameStore();
          const isBroken = Boolean(store.loadout.weapon === 'weapon_m05' && store.loadout.weaponDurability && store.loadout.weaponDurability.current <= 0);
          const dmg = isBroken ? 1 : 12;
          for (const t of this.targets) {
            const dist = Phaser.Math.Distance.Between(px, py, t.x, t.y);
            if (dist <= waveR) {
              this.hitRangeTarget(t, dmg, 3, time);
              if (!isBroken) {
                const pushA = Phaser.Math.Angle.Between(px, py, t.x, t.y);
                const ox = t.sprite.x;
                const oy = t.sprite.y;
                this.tweens.add({
                  targets: t.sprite,
                  x: ox + Math.cos(pushA) * 9,
                  y: oy + Math.sin(pushA) * 6,
                  duration: 90,
                  yoyo: true,
                  ease: 'Quad.Out',
                });
              }
            }
          }
        }
      } else {
        this.guitarPlaying = false;
      }
    } else if (this.guitarPlaying) {
      this.guitarPlaying = false;
    }

    // 生锈铁管：按住右键铁管直立在胸前剧烈发抖蓄力，松手向下狠狠砸地
    if (this.loadout.weapon === 'weapon_m06' && !this.weaponHolstered && !this.usingKnife) {
      const rightDown = this.input.activePointer.rightButtonDown();
      const chargeMs = 420;
      const slamRange = 84;
      const fanHalf = 0.72;
      if (rightDown) {
        if (!this.pipeChargeActive) {
          this.pipeChargeActive = true;
          this.pipeChargeStartAt = time;
        }
        const p = Phaser.Math.Clamp((time - this.pipeChargeStartAt) / chargeMs, 0, 1);
        if (!this.pipeChargeGfx) this.pipeChargeGfx = this.add.graphics().setDepth(2);
        this.pipeChargeGfx.clear();
        drawFanChargeIndicator(
          this.pipeChargeGfx,
          this.playerRig.x,
          this.playerRig.y + 4,
          this.aimAngle,
          p,
          slamRange,
          fanHalf,
          0xf97316
        );
      } else if (this.pipeChargeActive && !rightDown) {
        const held = time - this.pipeChargeStartAt;
        this.pipeChargeActive = false;
        this.pipeChargeGfx?.clear();
        if (time >= this.genericHeavyCooldownUntil) {
          this.genericHeavyCooldownUntil = time + 520;
          const power = Phaser.Math.Clamp(held / chargeMs, 0.45, 1);
          const ang = this.aimAngle;
          const dmg = Math.round(32 * (1.1 + power * 0.75)); // 满蓄 59 伤
          // 狠狠往下砸的动画
          this.meleeAnimKind = 'axe_slam';
          this.meleeAnimStart = time;
          this.meleeAnimDuration = 280;
          this.meleeAnimAngle = ang;
          soundEngine.playKnifeSlash();

          this.time.delayedCall(120, () => {
            if (!this.sys?.isActive()) return;
            const px = this.playerRig.x;
            const py = this.playerRig.y;
            const ix = px + Math.cos(ang) * (slamRange * 0.62);
            const iy = py + 8 + Math.sin(ang) * (slamRange * 0.56);
            this.cameras.main.shake(120, 0.0055);
            soundEngine.playHit?.(true);

            // 冲击波 + 铁锈火星 + 地面扬尘
            const ring = this.add.circle(ix, iy, 10, 0xf97316, 0.28).setDepth(iy + 4);
            ring.setStrokeStyle(3, 0xfbbf24, 0.95);
            this.tweens.add({
              targets: ring,
              radius: 42,
              alpha: 0,
              duration: 280,
              ease: 'Quad.Out',
              onComplete: () => ring.destroy(),
            });
            const crack = this.add.graphics().setDepth(2);
            for (let i = 0; i < 5; i++) {
              const ca = ang + Phaser.Math.FloatBetween(-1.1, 1.1);
              const cl = Phaser.Math.FloatBetween(18, 34);
              crack.lineStyle(2.2, 0x3e2c1e, 0.68);
              crack.beginPath();
              crack.moveTo(ix, iy);
              crack.lineTo(ix + Math.cos(ca) * cl, iy + Math.sin(ca) * cl * 0.8);
              crack.strokePath();
            }
            this.tweens.add({
              targets: crack,
              alpha: 0,
              delay: 1000,
              duration: 500,
              onComplete: () => crack.destroy(),
            });
            const dustCols = [0xd6cfc2, 0xc2b299, 0x9a3412];
            for (let i = 0; i < 7; i++) {
              const da = Phaser.Math.FloatBetween(0, Math.PI * 2);
              const dd = Phaser.Math.FloatBetween(14, 34);
              const puff = this.add
                .circle(ix, iy, Phaser.Math.FloatBetween(3, 5.5), dustCols[i % dustCols.length], 0.6)
                .setDepth(2);
              this.tweens.add({
                targets: puff,
                x: ix + Math.cos(da) * dd,
                y: iy + Math.sin(da) * dd * 0.8 - 5,
                scale: 1.8,
                alpha: 0,
                duration: Phaser.Math.Between(240, 380),
                ease: 'Quad.Out',
                onComplete: () => puff.destroy(),
              });
            }
            for (const t of this.targets) {
              const d = Phaser.Math.Distance.Between(px, py, t.x, t.y);
              if (d > slamRange + 14) continue;
              const toT = Phaser.Math.Angle.Between(px, py, t.x, t.y);
              const diff = Math.abs(Phaser.Math.Angle.Wrap(toT - ang));
              if (diff <= fanHalf) {
                this.hitRangeTarget(t, dmg, 4, this.time.now);
              }
            }
          });
        }
      }
    } else if (this.pipeChargeActive) {
      this.pipeChargeActive = false;
      this.pipeChargeGfx?.clear();
    }

    // 其余 43 把近战武器：统一数据驱动右键独特重击执行器（区分特效/距离/动作/瞬发/蓄力）
    const curSpec = getMeleeWeaponSpec(this.loadout.weapon);
    if (
      curSpec &&
      curSpec.id !== 'weapon_fire_axe' &&
      curSpec.id !== 'weapon_cleaver' &&
      curSpec.id !== 'weapon_knife' &&
      curSpec.id !== 'weapon_bottle' &&
      curSpec.id !== 'weapon_m03' &&
      curSpec.id !== 'weapon_m05' &&
      curSpec.id !== 'weapon_m06' &&
      !this.weaponHolstered &&
      !this.usingKnife
    ) {
      const rightDown = this.input.activePointer.rightButtonDown();
      if (curSpec.heavyChargeMs <= 0) {
        // 瞬发重击（无需蓄力，如 #6 生锈铁管、#19 螺丝刀、#4 粗树枝、#35 水果刀、#15 电锯）
        if (rightDown && time >= this.genericHeavyCooldownUntil) {
          this.genericHeavyCooldownUntil = time + (curSpec.heavyKind === 'chainsaw_saw' ? 180 : 620);
          this.executeMeleeHeavy(curSpec, time);
        }
      } else {
        if (rightDown && !this.genericHeavyChargeActive) {
          this.genericHeavyChargeActive = true;
          this.genericHeavyChargeStartAt = time;
        } else if (this.genericHeavyChargeActive && rightDown) {
          const p = Phaser.Math.Clamp((time - this.genericHeavyChargeStartAt) / curSpec.heavyChargeMs, 0, 1);
          if (!this.genericHeavyChargeGfx) this.genericHeavyChargeGfx = this.add.graphics().setDepth(2);
          this.genericHeavyChargeGfx.clear();
          const hk = curSpec.heavyKind;
          if (hk === 'stun_wave') {
            drawAxeSpinIndicator(this.genericHeavyChargeGfx, this.playerRig.x, this.playerRig.y, p, Math.min(180, curSpec.heavyRange));
          } else if (
            hk === 'dash_slash' ||
            hk === 'bullet_throw' ||
            hk === 'throw_drop' ||
            hk === 'throw_stick' ||
            hk === 'bottle_smash'
          ) {
            drawKnifeLungeIndicator(
              this.genericHeavyChargeGfx,
              this.playerRig.x,
              this.playerRig.y + 6,
              this.aimAngle,
              p,
              Math.min(180, curSpec.heavyRange),
              12
            );
          } else {
            const fanHalf = hk === 'sweep_knockback' || hk === 'homerun' ? 1.15 : 0.72;
            drawFanChargeIndicator(
              this.genericHeavyChargeGfx,
              this.playerRig.x,
              this.playerRig.y - 2,
              this.aimAngle,
              p,
              curSpec.heavyRange,
              fanHalf,
              curSpec.heavyColor
            );
            // 长柄类蓄力花棍/花枪光环拖尾
            if (curSpec.id === 'weapon_m01' || curSpec.id === 'weapon_m09' || curSpec.id === 'weapon_m25') {
              const twirlA = ((time - this.genericHeavyChargeStartAt) / 1000) * Math.PI * 6.5;
              const hx = this.playerRig.x + (facingLeft ? -4 : 4);
              const hy = this.playerRig.y - 2;
              this.genericHeavyChargeGfx.lineStyle(2.4, 0xe0f2fe, 0.72);
              this.genericHeavyChargeGfx.beginPath();
              this.genericHeavyChargeGfx.arc(hx, hy, 28, twirlA - 1.1, twirlA + 0.25, false);
              this.genericHeavyChargeGfx.strokePath();
              this.genericHeavyChargeGfx.lineStyle(1.6, curSpec.heavyColor, 0.55);
              this.genericHeavyChargeGfx.beginPath();
              this.genericHeavyChargeGfx.arc(hx, hy, 28, twirlA + Math.PI - 1.1, twirlA + Math.PI + 0.25, false);
              this.genericHeavyChargeGfx.strokePath();
            }
            // 居合刀柄星芒闪光（武士刀/短太刀/金色军刀）
            if (curSpec.id === 'weapon_m47' || curSpec.id === 'weapon_m48' || curSpec.id === 'weapon_m29') {
              const gx = this.playerRig.x + (facingLeft ? 4 : -4);
              const gy = this.playerRig.y + 4;
              const r = 6 + p * 8;
              this.genericHeavyChargeGfx.lineStyle(2, p >= 0.98 ? 0xffffff : curSpec.heavyColor, 0.92);
              this.genericHeavyChargeGfx.beginPath();
              this.genericHeavyChargeGfx.moveTo(gx - r, gy);
              this.genericHeavyChargeGfx.lineTo(gx + r, gy);
              this.genericHeavyChargeGfx.moveTo(gx, gy - r);
              this.genericHeavyChargeGfx.lineTo(gx, gy + r);
              this.genericHeavyChargeGfx.strokePath();
            }
          }
        } else if (this.genericHeavyChargeActive && !rightDown) {
          const held = time - this.genericHeavyChargeStartAt;
          this.genericHeavyChargeActive = false;
          this.genericHeavyChargeGfx?.clear();
          if (held >= curSpec.heavyChargeMs && time >= this.genericHeavyCooldownUntil) {
            this.genericHeavyCooldownUntil = time + 420;
            this.executeMeleeHeavy(curSpec, time);
          }
        }
      }
    } else if (this.genericHeavyChargeActive) {
      this.genericHeavyChargeActive = false;
      this.genericHeavyChargeGfx?.clear();
    }

    // 战术匕首右键满蓄滑步突进穿刺（靶场免体力限制）
    if (this.loadout.weapon === 'weapon_knife' && !this.weaponHolstered && !this.usingKnife) {
      const rightDown = this.input.activePointer.rightButtonDown();
      if (rightDown && !this.knifeChargeActive) {
        this.knifeChargeActive = true;
        this.knifeChargeStartAt = time;
      } else if (this.knifeChargeActive && rightDown) {
        const p = Phaser.Math.Clamp((time - this.knifeChargeStartAt) / 480, 0, 1);
        if (!this.knifeIndicatorGfx) this.knifeIndicatorGfx = this.add.graphics().setDepth(2);
        this.knifeIndicatorGfx.clear();
        drawKnifeLungeIndicator(this.knifeIndicatorGfx, this.playerRig.x, this.playerRig.y + 6, this.aimAngle, p, 99, 12);
      } else if (this.knifeChargeActive && !rightDown) {
        const heldMs = time - this.knifeChargeStartAt;
        this.knifeChargeActive = false;
        this.axeChargeGfx?.clear();
        this.knifeIndicatorGfx?.clear();
        if (heldMs >= 480) {
          const ang = this.aimAngle;
          const lungeSpeed = 68 / 0.14;
          this.meleeLungeVx = Math.cos(ang) * lungeSpeed;
          this.meleeLungeVy = Math.sin(ang) * lungeSpeed;
          this.meleeLungeUntil = time + 140;
          this.meleeAnimKind = 'knife_lunge';
          this.meleeAnimStart = time;
          this.meleeAnimDuration = 200;
          this.meleeAnimAngle = ang;
          soundEngine.playKnifeSlash();
          spawnKnifeLungeVfx(this, this.playerRig.x, this.playerRig.y - 6, ang, 710, 81);
          const lungeDmg = Math.round((getItemDef('weapon_knife').weaponStats?.damage ?? 30) * 1.8);
          for (const t of this.targets) {
            const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, t.x, t.y);
            if (d <= 117) {
              const angToT = Phaser.Math.Angle.Between(this.playerRig.x, this.playerRig.y, t.x, t.y);
              const diff = Math.abs(Phaser.Math.Angle.Wrap(angToT - ang));
              const dot = Math.cos(angToT) * Math.cos(ang) + Math.sin(angToT) * Math.sin(ang);
              if (dot > 0.5 && diff <= 0.36) {
                this.hitRangeTarget(t, lungeDmg, 4, time);
              }
            }
          }
        }
      }
    } else if (this.knifeChargeActive) {
      this.knifeChargeActive = false;
      this.axeChargeGfx?.clear();
      this.knifeIndicatorGfx?.clear();
    }
    this.playerHandGrip.setPosition(wx, wy + 1);
    if (aimingUp) {
      this.playerRig.sendToBack(this.playerWeaponSprite);
      this.playerRig.sendToBack(this.playerHandGrip);
    } else {
      this.playerRig.bringToTop(this.playerWeaponSprite);
      this.playerRig.bringToTop(this.playerHandGrip);
    }
    this.updateAimRangeLine();

    if (Phaser.Input.Keyboard.JustDown(this.keys.X)) {
      this.setWeaponHolstered(!this.weaponHolstered);
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.ONE) && this.loadout.weapon) {
      this.usingKnife = false;
      this.setWeaponHolstered(false);
      this.syncRangeHud();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) {
      this.usingKnife = true;
      this.setWeaponHolstered(false);
      this.syncRangeHud();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.R)) {
      this.startReload();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
      if (this.carriedBall) {
        this.ballChargeStartAt = time;
      } else {
        this.tryInteractNearest();
      }
    }
    if (this.carriedBall && this.ballChargeStartAt > 0 && !this.keys.E.isDown) {
      this.releaseCarriedBall(time);
    }

    // 射击：仅在已拔武器状态下触发（避免在营地随手点击鼠标就自动拔枪/晃镜头）
    const pointerAllowed = time >= this.pointerGuardUntil;
    const pointerDown = pointerAllowed && !this.useTouchAim && this.input.activePointer.leftButtonDown();
    if (!this.weaponHolstered && (pointerDown || (pointerAllowed && this.touchAimState.firing))) {
      this.fireRangeWeapon(time);
    }

    // 靠近交互点提示（支持直拾收藏品 + 提灯拾取/放下 + 篝火点燃/熄灭 + 各营地设施）
    const nearPickup = this.getNearestPickup();
    const nearLantern = !nearPickup && this.isNearLantern();
    const nearCampfire = !nearPickup && !nearLantern && this.isNearCampfire();
    const nearest = this.getNearestStation();
    const nearCat = !nearPickup && !nearLantern && !nearCampfire && !nearest ? this.getNearestCat() : null;
    const nearSeat = this.getNearestSeat();
    const interact = this.carriedBall ? '放下球' : this.resolveInteraction(nearest)?.label ?? '';
    let pickup = '';
    if (nearest?.id === 'trader') pickup = '交易';
    else if (nearPickup) pickup = '拾取';
    else if (this.carriedBall || this.carriedLanternPickup || this.carryingLantern) pickup = '收起';
    else if (nearLantern) pickup = '拾取';
    const promptKey = interact + '|' + pickup;
    if (this.lastPromptKey !== promptKey) {
      this.lastPromptKey = promptKey;
      eventBus.emit('hideout:prompt', { interact, pickup });
    }
    for (const p of this.pickups) {
      p.outline?.setVisible(!p.collected && nearPickup?.id === p.id);
    }
    this.tentLanternOutline?.setVisible(nearLantern);
    if (this.campfireOutline) {
      const showCampOutline = nearCampfire && this.campfireLit;
      this.campfireOutline.setVisible(showCampOutline);
      if (showCampOutline && this.campfireSprite) {
        const frameIdx = Number(this.campfireSprite.frame.name) || 0;
        const oKey = this.campfireOutlineKeys[frameIdx];
        if (oKey && this.campfireOutline.texture.key !== oKey) {
          this.campfireOutline.setTexture(oKey);
        }
      }
    }
    const worldLabels: GameEvents['hideout:world-labels'] = [];
    const cam = this.cameras.main;
    const canvasRect = this.game.canvas.getBoundingClientRect();
    const toScreen = (wx: number, wy: number) => ({
      x: canvasRect.left + (wx - cam.worldView.x) * cam.zoom,
      y: canvasRect.top + (wy - cam.worldView.y) * cam.zoom,
    });

    for (const s of this.stations) {
      const alpha = s.indoors ? 1 - (this.tentRoofImg?.alpha ?? 1) : 1;
      s.title.setVisible(false);
      const active = nearest?.id === s.id && interact === (s.id === 'trader' ? '对话' : s.shortTitle);
      s.outlineImg?.setVisible(active);
      if (alpha > 0.08) {
        const pt = toScreen(s.title.x, s.title.y);
        worldLabels.push({
          id: `station_${s.id}`,
          text: s.shortTitle,
          x: pt.x,
          y: pt.y,
          kind: 'station',
          active,
          alpha,
        });
      }
    }

    // 交互提示改为 DOM 高清矢量渲染（彻底消除 Phaser pixelArt 最近邻采样导致的模糊/锯齿）
    this.interactKeyBadge?.setVisible(false);
    if (nearPickup) {
      const top = nearPickup.sprite.getTopCenter();
      const pt = toScreen(top.x, top.y - 4);
      const isBall = this.isBallPickup(nearPickup);
      const isLantern = this.isLanternPickup(nearPickup);
      worldLabels.push({
        id: 'prompt',
        pickupName: pickup === '拾取' ? nearPickup.name : undefined,
        text: interact === '坐下' || interact === '起身'
          ? `[E] ${interact}  [F] ${nearPickup.name}`
          : isBall
          ? `[E] 拿球  [F] ${nearPickup.name}`
          : isLantern
          ? `[E] 提起  [F] ${nearPickup.name}`
          : `[F] ${nearPickup.name}`,
        x: pt.x,
        y: pt.y,
        kind: 'prompt',
      });
    } else if (nearLantern && this.tentLanternImg) {
      const bob = Math.sin(time * 0.008) * 1.5;
      const pt = toScreen(this.lanternPos.x, this.lanternPos.y - 30 + bob);
      worldLabels.push({ id: 'prompt', text: '[E] 提起  [F] 收起', pickupName: pickup === '拾取' ? '露营提灯' : undefined, x: pt.x, y: pt.y, kind: 'prompt' });
    } else if (nearCampfire && this.campfireSprite && interact !== '坐下') {
      const bob = Math.sin(time * 0.008) * 1.5;
      const pt = toScreen(this.campfirePos.x, this.campfirePos.y - 32 + bob);
      worldLabels.push({
        id: 'prompt',
        text: `[E] ${this.campfireLit ? '熄灭篝火' : '点燃篝火'}`,
        x: pt.x,
        y: pt.y,
        kind: 'prompt',
      });
    } else if (nearCat) {
      const bob = Math.sin(time * 0.008) * 1.5;
      const pt = toScreen(nearCat.sprite.x, nearCat.sprite.y - 24 + bob);
      worldLabels.push({ id: 'prompt', text: `[E] 抚摸 ${nearCat.name}`, x: pt.x, y: pt.y, kind: 'prompt' });
    } else if (nearSeat && interact === '坐下') {
      const bob = Math.sin(time * 0.008) * 1.5;
      const pt = toScreen(nearSeat.x, nearSeat.y - 24 + bob);
      worldLabels.push({ id: 'prompt', text: '[E] 坐下', x: pt.x, y: pt.y, kind: 'prompt' });
    } else if (nearest) {
      const bob = Math.sin(time * 0.008) * 1.5;
      const pt = toScreen(nearest.title.x, nearest.title.y - 16 + bob);
      worldLabels.push({
        id: 'prompt',
        text: nearest.id === 'trader' ? '[E] 对话 · [F] 交易' : `[E] ${nearest.label}`,
        x: pt.x,
        y: pt.y,
        kind: 'prompt',
      });
    }
    eventBus.emit('hideout:world-labels', this.isPausedByUi ? [] : worldLabels);

    if (time - this.lastHudSyncAt > 250) {
      this.lastHudSyncAt = time;
      this.syncRangeHud();
    }
  }

  private updateAimRangeLine(): void {
    if (!this.aimRangeGfx) {
      this.aimRangeGfx = this.add.graphics().setDepth(690);
    }
    const g = this.aimRangeGfx;
    g.clear();
    if (this.weaponHolstered || this.usingKnife || !this.loadout.weapon) return;
    const b = this.getActiveBallistics();
    if (!b) return;

    const pxPerM = RAID_COMBAT_CONFIG.pxPerMeter;
    const falloffPx = Math.max(0, b.falloffStartM * pxPerM);
    const maxRangePx = Math.min(480, Math.max(0, b.maxRangeM * pxPerM));
    if (maxRangePx <= 28) return;

    const w = this.playerWeaponSprite;
    const muzzle = getWeaponMuzzleNorm(this, w.texture.key);
    const rawMuzzleY = w.flipY ? 1 - muzzle.y : muzzle.y;
    const localDx = (muzzle.x - w.originX) * Math.abs(w.displayWidth);
    const localDy = (rawMuzzleY - w.originY) * Math.abs(w.displayHeight);
    const cosR = Math.cos(w.rotation);
    const sinR = Math.sin(w.rotation);
    const ox = this.playerRig.x + w.x + cosR * localDx - sinR * localDy;
    const oy = this.playerRig.y + w.y + sinR * localDx + cosR * localDy;
    const cos = Math.cos(this.aimAngle);
    const sin = Math.sin(this.aimAngle);
    const step = 20;
    for (let d = 3; d < maxRangePx; d += step) {
      const segEnd = Math.min(d + 11, maxRangePx);
      const inEffective = d < falloffPx;
      g.lineStyle(inEffective ? 2.1 : 1.5, inEffective ? 0xfbbf24 : 0x38bdf8, inEffective ? 0.5 : 0.28);
      g.beginPath();
      g.moveTo(ox + cos * d, oy + sin * d);
      g.lineTo(ox + cos * segEnd, oy + sin * segEnd);
      g.strokePath();
    }
  }

  private createTracerBullet(
    x: number,
    y: number,
    angle: number,
    weaponId: string,
    color = 0xfbbf24
  ): Phaser.GameObjects.Container {
    const children: Phaser.GameObjects.GameObject[] = [];
    if (weaponId === 'weapon_shotgun' || weaponId === 'weapon_spas12') {
      // 霰弹枪：圆形钢珠/弹丸 + 短促光晕
      children.push(this.add.circle(0, 0, 5.2, color, 0.34).setBlendMode(Phaser.BlendModes.ADD));
      children.push(this.add.rectangle(-5, 0, 10, 2.6, color, 0.5).setBlendMode(Phaser.BlendModes.ADD));
      children.push(this.add.circle(0, 0, 3.0, color, 1));
      children.push(this.add.circle(0.6, 0, 1.4, 0xffffff, 1));
    } else if (weaponId === 'weapon_m79') {
      // 榴弹发射器：粗大圆头榴弹 + 橙色弹头
      children.push(this.add.circle(0, 0, 7.2, 0xf97316, 0.3).setBlendMode(Phaser.BlendModes.ADD));
      children.push(this.add.rectangle(-6, 0, 12, 4.2, 0xe5e7eb, 0.25));
      children.push(this.add.rectangle(-1, 0, 9, 5.6, 0x4d5d42, 1));
      children.push(this.add.circle(3, 0, 2.8, 0xf97316, 1));
      children.push(this.add.circle(3.6, 0, 1.1, 0xffffff, 0.95));
    } else if (weaponId === 'weapon_smg' || weaponId === 'weapon_rhino' || weaponId === 'weapon_vector') {
      // 冲锋枪：小巧圆润药丸弹（极短尾迹，高射速不糊屏）
      children.push(this.add.rectangle(-4, 0, 10, 4.4, color, 0.35).setBlendMode(Phaser.BlendModes.ADD));
      children.push(this.add.ellipse(0, 0, 6.4, 3.4, color, 1));
      children.push(this.add.ellipse(0.5, 0, 3.4, 1.6, 0xffffff, 1));
    } else if (weaponId === 'weapon_sniper' || weaponId === 'weapon_dmr') {
      // 狙击 / 射手步枪：超长锐利光针
      const len = weaponId === 'weapon_sniper' ? 54 : 38;
      children.push(this.add.rectangle(-len * 0.45, 0, len, 4.2, color, 0.42).setBlendMode(Phaser.BlendModes.ADD));
      children.push(this.add.rectangle(-len * 0.38, 0, len * 0.78, 2.4, color, 0.95).setBlendMode(Phaser.BlendModes.ADD));
      children.push(this.add.rectangle(-len * 0.3, 0, len * 0.62, 1.3, 0xffffff, 1));
    } else if (weaponId === 'weapon_rifle' || weaponId === 'weapon_m4a1' || weaponId === 'weapon_ar' || weaponId === 'weapon_rpk') {
      // 步枪 / 轻机枪：尖头细长曳光弹
      children.push(this.add.rectangle(-11, 0, 26, 5.2, color, 0.36).setBlendMode(Phaser.BlendModes.ADD));
      children.push(this.add.rectangle(-8, 0, 19, 3.0, color, 0.96));
      children.push(this.add.rectangle(-6, 0, 13, 1.4, 0xffffff, 1));
    } else {
      // 手枪：标准圆头胶囊弹
      const isHeavy = weaponId === 'weapon_deagle' || weaponId === 'weapon_revolver';
      const w = isHeavy ? 10 : 8;
      const h = isHeavy ? 4.8 : 3.8;
      children.push(this.add.rectangle(-w * 0.5, 0, w + 6, h + 1.6, color, 0.32).setBlendMode(Phaser.BlendModes.ADD));
      children.push(this.add.ellipse(0, 0, w, h, color, 1));
      children.push(this.add.ellipse(0.8, 0, w * 0.55, h * 0.48, 0xffffff, 1));
    }
    return this.add.container(x, y, children).setRotation(angle).setDepth(706);
  }

  private spawnHitSpark(x: number, y: number, color = 0xfef08a): void {
    const flash = this.add.circle(x, y, 4.2, 0xffffff, 0.95).setBlendMode(Phaser.BlendModes.ADD).setDepth(712);
    this.tweens.add({ targets: flash, scale: 1.6, alpha: 0, duration: 75, onComplete: () => flash.destroy() });
    for (let i = 0; i < 3; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Phaser.Math.Between(6, 14);
      const sp = this.add.rectangle(x, y, 3, 1.8, color, 1).setRotation(ang).setDepth(712);
      this.tweens.add({
        targets: sp,
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist,
        alpha: 0,
        duration: 120,
        ease: 'Quad.Out',
        onComplete: () => sp.destroy(),
      });
    }
  }

  private updateBullets(time: number, dt: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.sprite.x += b.vx * dt;
      b.sprite.y += b.vy * dt;

      let remove = time >= b.expiresAt;
      let hit = false;
      if (!remove) {
        for (const rect of this.bulletBlockers) {
          if (rect.contains(b.sprite.x, b.sprite.y)) {
            remove = true;
            hit = true;
            break;
          }
        }
      }
      if (!remove) {
        for (const t of this.targets) {
          if (
            Math.abs(b.sprite.x - t.x) <= 14 &&
            b.sprite.y >= t.y - 36 &&
            b.sprite.y <= t.y + 8
          ) {
            this.hitRangeTarget(t, b.damage, b.penetrationLevel, time);
            remove = true;
            hit = true;
            break;
          }
        }
      }

      if (remove) {
        if (hit) this.spawnHitSpark(b.sprite.x, b.sprite.y);
        b.sprite.destroy();
        this.bullets.splice(i, 1);
      }
    }
  }

  private hitRangeTarget(t: RangeTarget, damage: number, penetrationLevel: number, time: number): void {
    const res = applyDamageToArmorState(
      t.armorState,
      damage,
      penetrationLevel as GearTier,
      'playerToEnemy'
    );
    t.hp = Math.max(0, t.hp - res.healthDamage);
    t.resetAt = time + 3000;

    t.armFill.width = 32 * (t.armorState.currentDurability / Math.max(1, t.armorState.maxDurability));
    t.hpFill.width = 32 * (t.hp / Math.max(1, t.maxHp));
    t.sprite.setTintFill(0xffffff);
    this.time.delayedCall(60, () => t.sprite.clearTint());

    const msg =
      res.healthDamage > 0
        ? `肉-${Math.round(res.healthDamage)} 甲-${Math.round(res.armorDamage)}`
        : `未穿甲 甲-${Math.round(res.armorDamage)}`;
    this.lastHitText = `${t.label}: ${msg}`;
    this.syncRangeHud();

    const tip = this.add
      .text(t.x + Phaser.Math.Between(-8, 8), t.y - 46, msg, worldTextStyle('10px', res.healthDamage > 0 ? '#f87171' : '#38bdf8', 2.5))
      .setOrigin(0.5)
      .setDepth(900);

    this.tweens.add({
      targets: tip,
      y: tip.y - 16,
      alpha: 0,
      duration: 600,
      onComplete: () => tip.destroy(),
    });

    if (t.hp <= 0) {
      t.hp = t.maxHp;
      t.armorState = createArmorState(t.armorLevel);
      t.armFill.width = 32;
      t.hpFill.width = 32;
    }
  }

  private updateRangeTargets(time: number): void {
    for (const t of this.targets) {
      if (t.resetAt > 0 && time >= t.resetAt) {
        t.resetAt = 0;
        t.hp = t.maxHp;
        t.armorState = createArmorState(t.armorLevel);
        t.armFill.width = 32;
        t.hpFill.width = 32;
      }
    }
  }

  private syncRangeHud(): void {
    const wDef = this.loadout.weapon ? getItemDef(this.loadout.weapon) : null;
    const b = this.getActiveBallistics();
    const isKnife = Boolean(wDef && (wDef.id === 'weapon_knife' || (wDef.weaponStats?.magSize === 0 && !wDef.weaponStats?.ballisticsKey)));
    eventBus.emit('hideout:range-hud', {
      weaponName: wDef ? wDef.shortName : '空手',
      usingKnife: !wDef || isKnife,
      ammoInMag: this.ammoInMag,
      magSize: b?.magSize ?? 0,
      isReloading: this.isReloading,
      lastHitText: this.lastHitText,
    });
  }
}
