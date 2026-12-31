import Phaser from 'phaser';
import { worldTextStyle } from '@/game/utils/worldText';
import { useMultiplayerStore, type HideoutPose } from '@/core/multiplayerStore';
import { useGameStore } from '@/core/gameStore';
import { RAID_COMBAT_CONFIG, WEAPON_BALLISTICS } from '@/config/gameConfig';
import { eventBus } from '@/core/eventBus';
import { soundEngine } from '@/audio/soundEngine';
import { createArmorState, type ArmorState, type GearTier } from '@/data/armor';
import { applyDamageToArmorState } from '@/systems/ArmorCombat';
import { getItemDef } from '@/data/items';
import { getOperatorDef } from '@/data/operators';
import type { EquipmentLoadout, WeaponBallisticsDef } from '@/data/types';
import { getWeaponGripOrigin } from '@/game/entities/CharacterRig';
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
  sprite: Phaser.GameObjects.Arc;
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
  private seats: { x: number; y: number; facing: 'down' | 'up' | 'left' | 'right'; label: string }[] = [];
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
  private lastFireAt = 0;
  private lastHitText: string | null = null;
  private aimAngle = 0;
  private weaponRecoil = 0;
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
      this.worldColliders.push({
        body: box,
        rect: new Phaser.Geom.Rectangle(rect.x, rect.y, rect.w, rect.h),
      });
      if (rect.blockBullets) {
        this.bulletBlockers.push(new Phaser.Geom.Rectangle(rect.x, rect.y, rect.w, rect.h));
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
        const cx = p.x + p.width / 2;
        const cy = p.bottomY - p.height * 0.35;
        const d = Math.hypot(cx - st.x, cy - st.y);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      if (!best) continue;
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
        .setDepth(554)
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
            .setDepth(554.05)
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
      { id: 'campfire', x: 447, y: 540, color: 0xff9d4a, radius: 136, intensity: 0.92, flicker: true, ember: true },
      { x: 467, y: 556, color: 0xffb85c, radius: 74, intensity: 0.72, flicker: true },
    ];
    this.lighting?.setLights(tiledLights.length > 0 ? tiledLights : defaultCampLights);

    this.seats = [
      { x: 403, y: 492, facing: 'down', label: '木头长凳' },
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
      { id: 'wardrobe', label: '打开营地换装柜', shortTitle: '换装柜', x: 387, y: 315, accent: 0x34d399, icon: 'LOOK' },
      { id: 'squad', label: '好友组队联机', shortTitle: '组队电台', x: 547, y: 269, accent: 0x60a5fa, icon: 'SQUAD' },
      { id: 'safebox', label: '安全箱扩容', shortTitle: '安全箱', x: 406, y: 377, accent: 0xf59e0b, icon: 'SAFE' },
      { id: 'trader', label: '黑市商人', shortTitle: '黑市商人', x: 227, y: 660, accent: 0xfacc15, icon: 'SHOP' },
      { id: 'deploy', label: '选择战区出发', shortTitle: '战区出发', x: 633, y: 712, accent: 0x22c55e, icon: 'DEPLOY' },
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
      const isKnife = wDef.id === 'weapon_knife';
      this.playerWeaponSprite
        .setTexture(wDef.rigVisual.textureKey)
        .setScale(isKnife ? 0.34 : (wDef.rigVisual.scale ?? 0.4) * 0.68);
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
      if (this.getNearestStation()?.id === 'trader') {
        soundEngine.playHit?.(true);
        eventBus.emit('hideout:open-station', { stationId: 'tradeShop' });
        return;
      }
      this.tryPickupNearest();
    });
    kb.on('keydown-L', () => {
      if (this.isPausedByUi || !this.sys?.isActive()) return;
      this.lighting?.toggleFlashlight(true);
    });
  }

  private bindEvents(): void {
    this.unbindFns.push(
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
          if (this.getNearestPickup()) {
            this.tryPickupNearest();
          } else {
            this.tryInteractNearest();
          }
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
          const visMax = Math.max(maxX - minX + 1, maxY - minY + 1);
          const idKey = `${defId} ${texKey}`.toLowerCase();
          const targetPx = idKey.includes('weapon_')
            ? 28
            : idKey.includes('helmet_')
            ? 18
            : idKey.includes('armor_') || idKey.includes('bag_')
            ? 24
            : 22;
          scale = Math.min(1, targetPx / Math.max(1, visMax));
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
    const shadow = this.add.ellipse(x, y + 1, 18, 6, 0x000000, 0.32).setDepth(y - 1);
    const sprite = this.add
      .image(x, y + bottomPad * scale, texKey)
      .setOrigin(0.5, 1)
      .setScale(scale)
      .setDepth(y);
    this.pickups.push({
      id,
      defId,
      name,
      x,
      y,
      sprite,
      shadow,
      outline,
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
    const x = Math.round(this.playerRig.x + Phaser.Math.Between(-18, 18));
    const y = Math.round(this.playerRig.y + Phaser.Math.Between(12, 22));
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
    pickup.collected = true;
    pickup.outline?.setVisible(false);
    pickup.shadow?.setVisible(false);
    this.lighting?.removeLight(`pickup_lantern_${pickup.id}`);
    if (pickup.footprint) {
      let removedAny = false;
      this.worldColliders = this.worldColliders.filter((c) => {
        if (Phaser.Geom.Intersects.RectangleToRectangle(pickup.footprint!, c.rect)) {
          this.wallGroup.remove(c.body, true, true);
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
    eventBus.emit('hideout:prompt', null);
    this.lastPromptKey = '';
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

  private tryInteractNearest(): void {
    // 0) 正在椅子上坐着 → 按 E 起身
    if (this.isSitting) {
      this.standUp();
      return;
    }

    // 1) 未提灯且靠近提灯 → 优先提起提灯
    if (!this.carryingLantern && this.isNearLantern()) {
      this.carryingLantern = true;
      this.tentLanternShadow?.setVisible(false);
      this.tentLanternOutline?.setVisible(false);
      soundEngine.playHit?.(true);
      eventBus.emit('hideout:prompt', { stationId: 'lantern_drop', label: '放下露营提灯' });
      return;
    }

    // 2) 靠近篝火 → 按 E 切换燃烧/熄灭（下雨/雷暴无法点燃）
    if (this.isNearCampfire()) {
      const wId = this.weather?.getWeather() ?? 'clear';
      if (!this.campfireLit && (wId === 'rain' || wId === 'storm')) {
        soundEngine.playHit?.(false);
        this.lighting?.notify('下雨天潮湿，无法点燃篝火');
        return;
      }
      const nextLit = !this.campfireLit;
      this.setCampfireLit(nextLit, !nextLit);
      soundEngine.playHit?.(nextLit);
      eventBus.emit('hideout:prompt', {
        stationId: 'campfire_toggle',
        label: nextLit ? '熄灭篝火' : '点燃篝火',
      });
      return;
    }

    // 2.4) 手里正提着丢弃/拾取的提灯 → 按 E 放在脚边地面
    if (this.carriedLanternPickup && !this.getNearestStation()) {
      const lp = this.carriedLanternPickup;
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
      return;
    }

    // 2.45) 靠近地面上的任意提灯 → 按 E 提在手上照明
    const nearLanternP = this.getNearestLanternPickup();
    if (nearLanternP && !this.getNearestStation()) {
      this.carriedLanternPickup = nearLanternP;
      nearLanternP.outline?.setVisible(false);
      nearLanternP.shadow?.setVisible(false);
      soundEngine.playHit?.(true);
      return;
    }

    // 2.5) 靠近地面球类物件 → 按 E 拿在手上
    const nearBall = this.getNearestBall();
    if (nearBall && !this.getNearestStation()) {
      this.carriedBall = nearBall;
      this.flyingBalls = this.flyingBalls.filter((fb) => fb.pickup !== nearBall);
      nearBall.outline?.setVisible(false);
      nearBall.shadow?.setVisible(false);
      soundEngine.playHit?.(true);
      return;
    }

    // 2.5) 靠近小猫 → 按 E 抚摸互动
    const nearCat = this.getNearestCat();
    if (nearCat && !this.getNearestStation()) {
      this.petCat(nearCat);
      return;
    }

    // 2.6) 靠近椅子/长凳 → 按 E 坐下休息
    const nearSeat = this.getNearestSeat();
    if (nearSeat && !this.getNearestStation()) {
      this.sitOnSeat(nearSeat);
      return;
    }

    // 2) 优先交互靠近的设施
    const nearest = this.getNearestStation();
    if (nearest) {
      soundEngine.playHit?.(true);
      eventBus.emit('hideout:open-station', { stationId: nearest.id });
      return;
    }

    // 3) 手里提着灯且不在设施旁 → 按 E 把提灯放到地面
    if (this.carryingLantern && this.tentLanternImg) {
      const body = this.playerRig.body as Phaser.Physics.Arcade.Body;
      const side = this.lastFacingDir === 'left' ? -1 : this.lastFacingDir === 'right' ? 1 : 0;
      const dx = side !== 0 ? side * 14 : 0;
      const dy = side === 0 ? (this.lastFacingDir === 'up' ? -10 : 12) : 4;
      this.lanternPos.x = Math.round(body.center.x + dx);
      this.lanternPos.y = Math.round(body.bottom + dy);
      this.carryingLantern = false;
      this.tentLanternImg.setPosition(this.lanternPos.x, this.lanternPos.y).setDepth(this.lanternPos.y);
      this.tentLanternShadow?.setPosition(this.lanternPos.x, this.lanternPos.y + 1).setDepth(this.lanternPos.y - 1).setVisible(true);
      this.tentLanternOutline?.setPosition(this.lanternPos.x, this.lanternPos.y + 1).setDepth(this.lanternPos.y + 0.05);
      this.lighting?.updateLightPosition('tent_lantern', this.lanternPos.x, this.lanternPos.y - 12);
      soundEngine.playHit?.(false);
    }
  }

  private startReload(): void {
    const b = this.getActiveBallistics();
    if (!b || b.infiniteAmmo || this.isReloading || this.ammoInMag >= b.magSize) return;
    this.isReloading = true;
    soundEngine.playReload?.();
    this.syncRangeHud();
    this.reloadTimer = this.time.delayedCall(Math.min(900, b.reloadTimeMs), () => {
      this.isReloading = false;
      this.ammoInMag = b.magSize;
      this.syncRangeHud();
    });
  }

  private playMeleeSlashVisual(): void {
    const startAngle = this.aimAngle - 0.85;
    const endAngle = this.aimAngle + 0.85;
    const slash = this.add.graphics().setDepth(710);
    const ox = this.playerRig.x;
    const oy = this.playerRig.y - 6;
    slash.lineStyle(5, 0xffffff, 0.92);
    slash.beginPath();
    slash.arc(ox, oy, 30, startAngle, endAngle, false);
    slash.strokePath();
    slash.lineStyle(2, 0x94a3b8, 0.65);
    slash.beginPath();
    slash.arc(ox, oy, 22, startAngle + 0.15, endAngle - 0.1, false);
    slash.strokePath();
    this.tweens.add({
      targets: slash,
      alpha: 0,
      scale: 1.12,
      duration: 160,
      ease: 'Quad.Out',
      onComplete: () => slash.destroy(),
    });
    if (this.playerWeaponSprite?.visible) {
      const baseRot = this.playerWeaponSprite.rotation;
      this.playerWeaponSprite.setRotation(baseRot - 0.85);
      this.tweens.add({
        targets: this.playerWeaponSprite,
        rotation: baseRot + 0.85,
        duration: 120,
        ease: 'Quad.Out',
        onComplete: () => {
          this.playerWeaponSprite?.setRotation(baseRot);
        },
      });
    }
  }

  private fireRangeWeapon(time: number): void {
    if (!this.loadout.weapon) return;
    const b = this.getActiveBallistics();
    if (!b) {
      // 战术匕首近战挥砍（带可见挥刀动作与刀光弧线）
      if (time - this.lastFireAt < 420) return;
      this.lastFireAt = time;
      soundEngine.playHit?.(false);
      this.playMeleeSlashVisual();
      for (const t of this.targets) {
        if (Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, t.x, t.y) <= 58) {
          this.hitRangeTarget(t, 30, 3, time);
        }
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

    const muzzleX = this.playerRig.x + this.playerWeaponSprite.x + Math.cos(this.aimAngle) * 12;
    const muzzleY = this.playerRig.y + this.playerWeaponSprite.y + Math.sin(this.aimAngle) * 12;
    this.lighting?.triggerMuzzleFlash(muzzleX, muzzleY, 108);
    const flash = this.add.circle(muzzleX, muzzleY, 3.8, 0xfef08a, 0.92).setDepth(710);
    this.tweens.add({
      targets: flash,
      scale: 1.6,
      alpha: 0,
      duration: 55,
      onComplete: () => flash.destroy(),
    });

    const count = b.pelletCount ?? 1;
    const dmg = b.pelletDamage ?? b.damage;
    const speed = Math.max(420, b.bulletSpeedMps * 12);
    const spread = b.hipSpread ?? 0.05;

    for (let i = 0; i < count; i++) {
      const ang = this.aimAngle + Phaser.Math.FloatBetween(-spread, spread);
      const bx = muzzleX;
      const by = muzzleY;
      const bullet = this.add.circle(bx, by, 2.2, 0xfbbf24).setDepth(700);
      this.bullets.push({
        sprite: bullet,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        damage: dmg,
        penetrationLevel: this.ammoLevel,
        expiresAt: time + 900,
      });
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

    if (mag > 0.05) {
      body.setVelocity((vx / mag) * speed, (vy / mag) * speed);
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
    const grip = getWeaponGripOrigin(this.playerWeaponSprite.texture.key);
    const reach = Math.max(1, 4 - this.weaponRecoil);
    const wx = (facingLeft ? -8 : 8) + Math.cos(this.aimAngle) * reach;
    const wy = -2 + Math.sin(this.aimAngle) * reach * 0.7;
    this.playerWeaponSprite
      .setOrigin(grip.x, facingLeft ? 1 - grip.y : grip.y)
      .setPosition(wx, wy)
      .setRotation(this.aimAngle)
      .setFlipY(facingLeft);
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
    const nearSeat = !nearPickup && !nearLantern && !nearCampfire && !nearest && !nearCat ? this.getNearestSeat() : null;
    const promptKey = nearPickup
      ? `pickup_${nearPickup.id}`
      : nearLantern
      ? 'lantern_pick'
      : nearCampfire
      ? `campfire_${this.campfireLit ? 'off' : 'on'}`
      : nearest
      ? nearest.id
      : this.carryingLantern
      ? 'lantern_drop'
      : '';
    if (promptKey !== this.lastPromptKey) {
      this.lastPromptKey = promptKey;
      if (nearPickup) {
        eventBus.emit('hideout:prompt', {
          stationId: `pickup_${nearPickup.id}`,
          label: `拾取 ${nearPickup.name}`,
        });
      } else if (nearLantern) {
        eventBus.emit('hideout:prompt', { stationId: 'lantern_pick', label: '提起露营提灯' });
      } else if (nearCampfire) {
        eventBus.emit('hideout:prompt', {
          stationId: 'campfire_toggle',
          label: this.campfireLit ? '熄灭篝火' : '点燃篝火',
        });
      } else if (nearCat) {
        eventBus.emit('hideout:prompt', { stationId: `cat_${nearCat.texKey}`, label: `抚摸 ${nearCat.name}` });
      } else if (nearest) {
        eventBus.emit('hideout:prompt', { stationId: nearest.id, label: nearest.label });
      } else if (this.carryingLantern) {
        eventBus.emit('hideout:prompt', { stationId: 'lantern_drop', label: '放下露营提灯' });
      } else {
        eventBus.emit('hideout:prompt', null);
      }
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
    const worldLabels: {
      id: string;
      text: string;
      x: number;
      y: number;
      kind: 'prompt' | 'station';
      active?: boolean;
      alpha?: number;
    }[] = [];
    const cam = this.cameras.main;
    const canvasRect = this.game.canvas.getBoundingClientRect();
    const toScreen = (wx: number, wy: number) => ({
      x: canvasRect.left + (wx - cam.worldView.x) * cam.zoom,
      y: canvasRect.top + (wy - cam.worldView.y) * cam.zoom,
    });

    for (const s of this.stations) {
      const alpha = s.indoors ? 1 - (this.tentRoofImg?.alpha ?? 1) : 1;
      s.title.setVisible(false);
      const active = !nearPickup && !nearLantern && !nearCampfire && !nearCat && nearest?.id === s.id;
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
        text: isBall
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
      worldLabels.push({ id: 'prompt', text: '[E] 提起  [F] 收起', x: pt.x, y: pt.y, kind: 'prompt' });
    } else if (nearCampfire && this.campfireSprite) {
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
    } else if (nearSeat) {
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

    const ox = this.playerRig.x + this.playerWeaponSprite.x;
    const oy = this.playerRig.y + this.playerWeaponSprite.y;
    const cos = Math.cos(this.aimAngle);
    const sin = Math.sin(this.aimAngle);
    const step = 20;
    for (let d = 18; d < maxRangePx; d += step) {
      const segEnd = Math.min(d + 11, maxRangePx);
      const inEffective = d < falloffPx;
      g.lineStyle(inEffective ? 2.1 : 1.5, inEffective ? 0xfbbf24 : 0x38bdf8, inEffective ? 0.5 : 0.28);
      g.beginPath();
      g.moveTo(ox + cos * d, oy + sin * d);
      g.lineTo(ox + cos * segEnd, oy + sin * segEnd);
      g.strokePath();
    }
  }

  private updateBullets(time: number, dt: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.sprite.x += b.vx * dt;
      b.sprite.y += b.vy * dt;

      let remove = time >= b.expiresAt;
      if (!remove) {
        for (const rect of this.bulletBlockers) {
          if (rect.contains(b.sprite.x, b.sprite.y)) {
            remove = true;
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
            break;
          }
        }
      }

      if (remove) {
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
    const isKnife = Boolean(wDef && wDef.id === 'weapon_knife');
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
