import Phaser from 'phaser';
import { WEAPON_BALLISTICS, type WeaponBallisticsDef } from '@/config/gameConfig';
import { eventBus } from '@/core/eventBus';
import { soundEngine } from '@/audio/soundEngine';
import { createArmorState, type ArmorState, type GearTier } from '@/data/armor';
import { applyDamageToArmorState } from '@/systems/ArmorCombat';
import { getItemDef } from '@/data/items';
import { getOperatorDef } from '@/data/operators';
import type { EquipmentLoadout } from '@/data/types';
import { drawTiledMapToCanvas, loadTiledMap, type LoadedTiledMap } from '@/game/map/tiledLoader';

interface HideoutStation {
  id: string;
  label: string;
  shortTitle: string;
  x: number;
  y: number;
  accent: number;
  ring: Phaser.GameObjects.Arc;
  pad: Phaser.GameObjects.Rectangle;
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
  private playerHeadOverlay!: Phaser.GameObjects.Image;
  private playerBodyOverlay!: Phaser.GameObjects.Image;
  private playerBagOverlay!: Phaser.GameObjects.Image;
  private playerWeaponSprite!: Phaser.GameObjects.Image;
  private keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    R: Phaser.Input.Keyboard.Key;
    ONE: Phaser.Input.Keyboard.Key;
    TWO: Phaser.Input.Keyboard.Key;
    UP: Phaser.Input.Keyboard.Key;
    DOWN: Phaser.Input.Keyboard.Key;
    LEFT: Phaser.Input.Keyboard.Key;
    RIGHT: Phaser.Input.Keyboard.Key;
  };
  private wallGroup!: Phaser.Physics.Arcade.StaticGroup;
  private bulletBlockers: Phaser.Geom.Rectangle[] = [];
  private stations: HideoutStation[] = [];
  private targets: RangeTarget[] = [];
  private bullets: RangeBullet[] = [];
  private tentRoofImg?: Phaser.GameObjects.Image;
  private tentRevealRect?: Phaser.Geom.Rectangle;
  private forestOutpostReady = false;

  private loadout: EquipmentLoadout = {
    head: null,
    body: null,
    weapon: 'weapon_slingshot',
    backpack: null,
  };
  private operatorId = 'default';
  private ammoLevel = 1;
  private usingKnife = false;
  private ammoInMag = 0;
  private isReloading = false;
  private reloadTimer: Phaser.Time.TimerEvent | null = null;
  private lastFireAt = 0;
  private lastHitText: string | null = null;
  private aimAngle = 0;
  private isPausedByUi = false;
  private lastPromptKey = '';
  private lastHudSyncAt = 0;
  private walkAnimPhase = 0;
  private lastFacingDir: 'down' | 'up' | 'left' | 'right' = 'down';

  private touchMoveVec = { x: 0, y: 0, sprint: false };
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
    this.buildShootingRangeTargets();
    this.buildPlayer();
    this.bindInputs();
    this.bindEvents();

    this.cameras.main.startFollow(this.playerRig, true, 0.14, 0.14);
    this.syncRangeHud();
    eventBus.emit('hideout:ready', undefined);
  }

  private updateCameraZoom(): void {
    // 1280x832 林地前哨安全屋：严格使用整数 1x（锐利像素、整片营地视野宽敞）
    const w = this.scale.width || 1280;
    const h = this.scale.height || 800;
    this.cameras.main.setZoom(w >= 1600 && h >= 920 ? 2 : 1);
  }

  private buildHideoutMap(): void {
    this.wallGroup = this.physics.add.staticGroup();
    this.bulletBlockers = [];
    this.tentRoofImg = undefined;
    this.tentRevealRect = undefined;

    // 临时深林底色，异步载入 forest-outpost.tmj 后立即覆盖渲染
    this.add.rectangle(WORLD_W / 2, WORLD_H / 2, WORLD_W, WORLD_H, 0x1c2b22, 1).setDepth(-20);

    void loadTiledMap(FOREST_OUTPOST_TMJ)
      .then((loaded) => {
        if (!this.scene?.isActive()) return;
        this.applyForestOutpostLayers(loaded);
      })
      .catch((err) => {
        console.warn('[HideoutScene] 加载林地前哨安全屋失败:', err);
      });
  }

  private applyForestOutpostLayers(loaded: LoadedTiledMap): void {
    const baseKey = '__hideout_forest_base';
    const roofKey = '__hideout_tent_roof';
    if (this.textures.exists(baseKey)) this.textures.remove(baseKey);
    if (this.textures.exists(roofKey)) this.textures.remove(roofKey);

    const roofLayerNames = new Set(['帐篷顶盖', 'roof', 'roofs']);
    const baseRaw = {
      ...loaded.raw,
      layers: loaded.raw.layers.filter((l) => !roofLayerNames.has(l.name)),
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

    const roofTex = this.textures.createCanvas(roofKey, loaded.widthPx, loaded.heightPx);
    if (roofTex) {
      drawTiledMapToCanvas(roofTex.getContext(), { ...loaded, raw: roofRaw }, 'all');
      roofTex.refresh();
      this.tentRoofImg = this.add
        .image(loaded.widthPx / 2, loaded.heightPx / 2, roofKey)
        .setDisplaySize(loaded.widthPx, loaded.heightPx)
        .setDepth(1500);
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

    // 同步读取 Tiled「功能点位」层（8 个功能点的精确坐标）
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
          st.pad.setPosition(obj.x, obj.y).setDepth(obj.y - 2);
          st.ring.setPosition(obj.x, obj.y).setDepth(obj.y - 3);
        }
      }
    }

    this.forestOutpostReady = true;
  }

  private buildStations(): void {
    // 坐标严格对齐 forest-outpost.tmj「功能点位」层（8 个功能点）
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
      { id: 'recruit', label: '干员招募与切换', shortTitle: '干员档案', x: 331, y: 355, accent: 0xa78bfa, icon: 'AGENT' },
      { id: 'squad', label: '好友组队联机', shortTitle: '组队电台', x: 547, y: 269, accent: 0x60a5fa, icon: 'SQUAD' },
      { id: 'safebox', label: '安全箱扩容', shortTitle: '安全箱', x: 714, y: 280, accent: 0xf59e0b, icon: 'SAFE' },
      { id: 'upgrade', label: '武器改装与升级', shortTitle: '改枪工作台', x: 875, y: 274, accent: 0xf97316, icon: 'BENCH' },
      { id: 'trader', label: '黑市军火交易', shortTitle: '黑市商人', x: 227, y: 660, accent: 0xfacc15, icon: 'SHOP' },
      { id: 'trophy', label: '查看战利品收藏室', shortTitle: '收藏展柜', x: 919, y: 650, accent: 0xf472b6, icon: 'TROPHY' },
      { id: 'deploy', label: '选择战区出发', shortTitle: '战区出发', x: 633, y: 712, accent: 0x22c55e, icon: 'DEPLOY' },
    ];

    this.stations = defs.map((d) => {
      const { x, y } = d;
      const isTent = d.id === 'stash' || d.id === 'recruit';
      const pad = this.add
        .rectangle(x, y, 40, 26, d.accent, 0.12)
        .setStrokeStyle(1.5, d.accent, 0.72)
        .setDepth(y - 2);
      const ring = this.add
        .circle(x, y, 24, d.accent, 0.06)
        .setStrokeStyle(1.5, d.accent, 0.45)
        .setDepth(y - 3);
      // 帐内文字层级低于帐篷顶盖（1500），进帐掀顶后清晰显示
      this.add
        .text(x, y - 22, d.shortTitle, {
          fontFamily: 'sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#f8fafc',
          backgroundColor: '#0f172acc',
          padding: { x: 5, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(isTent ? 1400 : 1600);

      return { id: d.id, label: d.label, shortTitle: d.shortTitle, x, y, accent: d.accent, ring, pad };
    });
  }

  private buildShootingRangeTargets(): void {
    // 靶场位于林地前哨东侧
    const configs: {
      id: string;
      label: string;
      armorLevel: GearTier;
      x: number;
      y: number;
      cropX: number;
    }[] = [
      { id: 't1', label: 'Lv1 轻甲靶', armorLevel: 1, x: 1120, y: 310, cropX: 224 },
      { id: 't3', label: 'Lv3 战术靶', armorLevel: 3, x: 1120, y: 385, cropX: 256 },
      { id: 't5', label: 'Lv5 重甲靶', armorLevel: 5, x: 1120, y: 460, cropX: 288 },
    ];

    this.targets = configs.map((c) => {
      const { x, y } = c;
      // 使用 25_Shooting_Range_32x32.png 中的靶子立绘 (32x64)
      const sprite = this.add
        .image(x, y, 'hideout_range')
        .setOrigin(0.5, 0.72)
        .setCrop(c.cropX, 24, 32, 56)
        .setDepth(y);
      this.add.ellipse(x, y + 8, 22, 8, 0x000000, 0.4).setDepth(y - 1);

      this.add
        .text(x, y - 42, c.label, {
          fontFamily: 'sans-serif',
          fontSize: '8px',
          fontStyle: 'bold',
          color: '#e2e8f0',
          backgroundColor: '#0f172acc',
          padding: { x: 3, y: 1 },
        })
        .setOrigin(0.5)
        .setDepth(650);

      // 护甲条 + 血条
      this.add.rectangle(x - 16, y - 31, 32, 3, 0x0f172a).setOrigin(0, 0.5).setDepth(650);
      const armFill = this.add.rectangle(x - 16, y - 31, 32, 3, 0x38bdf8).setOrigin(0, 0.5).setDepth(651);
      this.add.rectangle(x - 16, y - 27, 32, 3, 0x0f172a).setOrigin(0, 0.5).setDepth(650);
      const hpFill = this.add.rectangle(x - 16, y - 27, 32, 3, 0xef4444).setOrigin(0, 0.5).setDepth(651);

      return {
        id: c.id,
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
    const sheetKey = this.textures.exists(opDef.sheetKey) ? opDef.sheetKey : 'operator_base_sheet';
    const isLmz = sheetKey.startsWith('limezu_');
    this.playerBody = this.add.sprite(0, isLmz ? 4 : 0, sheetKey, isLmz ? 3 : 0);
    if (isLmz) {
      this.playerBody.setOrigin(0.5, 0.85).setScale(1.0);
    } else {
      this.playerBody.setScale(0.55);
    }
    this.playerHeadOverlay = this.add.image(0, -10, 'rig_helmet_lv1').setScale(0.55).setVisible(false);
    this.playerBodyOverlay = this.add.image(0, 1, 'rig_armor_lv1').setScale(0.55).setVisible(false);
    this.playerBagOverlay = this.add.image(-5, 2, 'gear_bag_tactical').setScale(0.45).setVisible(false);
    this.playerWeaponSprite = this.add.image(8, 2, 'weapon_knife').setScale(0.32);

    this.playerRig.add([
      this.playerBagOverlay,
      this.playerBody,
      this.playerBodyOverlay,
      this.playerHeadOverlay,
      this.playerWeaponSprite,
    ]);
    this.refreshLoadoutVisuals();

    this.physics.add.collider(this.playerRig, this.wallGroup);
  }

  private refreshLoadoutVisuals(): void {
    const opDef = getOperatorDef(this.operatorId);
    const sheetKey = this.textures.exists(opDef.sheetKey) ? opDef.sheetKey : 'operator_base_sheet';
    const isLmz = sheetKey.startsWith('limezu_');
    if (this.playerBody && this.playerBody.texture.key !== sheetKey) {
      this.playerBody.setTexture(sheetKey, isLmz ? 3 : 0);
      if (isLmz) {
        this.playerBody.setOrigin(0.5, 0.85).setPosition(0, 4).setScale(1.0);
      } else {
        this.playerBody.setOrigin(0.5, 0.5).setPosition(0, 0).setScale(0.55);
      }
    }
    if (isLmz) {
      this.playerHeadOverlay.setVisible(false);
      this.playerBodyOverlay.setVisible(false);
      this.playerBagOverlay.setVisible(false);
    } else {
      if (this.loadout.head) {
        const hDef = getItemDef(this.loadout.head);
        const lv = hDef.armorLevel ?? 1;
        this.playerHeadOverlay.setTexture(`rig_helmet_lv${lv}`).setVisible(true);
      } else {
        this.playerHeadOverlay.setVisible(false);
      }
      if (this.loadout.body) {
        const bDef = getItemDef(this.loadout.body);
        const lv = bDef.armorLevel ?? 1;
        this.playerBodyOverlay.setTexture(`rig_armor_lv${lv}`).setVisible(true);
      } else {
        this.playerBodyOverlay.setVisible(false);
      }
      if (this.loadout.backpack) {
        const bagKey = this.loadout.backpack === 'gear_bag_heavy' ? 'gear_bag_heavy' : 'gear_bag_tactical';
        this.playerBagOverlay.setTexture(bagKey).setVisible(true);
      } else {
        this.playerBagOverlay.setVisible(false);
      }
    }
    const wDef = !this.usingKnife && this.loadout.weapon ? getItemDef(this.loadout.weapon) : null;
    if (wDef?.rigVisual) {
      this.playerWeaponSprite.setTexture(wDef.rigVisual.texture).setScale((wDef.rigVisual.scale ?? 0.4) * 0.68);
    } else {
      this.playerWeaponSprite.setTexture('weapon_knife').setScale(0.28);
    }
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
      ONE: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE),
      TWO: kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO),
      UP: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      DOWN: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      LEFT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      RIGHT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
    };
  }

  private bindEvents(): void {
    this.unbindFns.push(
      eventBus.on('hideout:paused', (paused) => {
        this.isPausedByUi = paused;
        if (paused && this.playerRig?.body) {
          (this.playerRig.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
        }
      }),
      eventBus.on('hideout:loadout-updated', ({ loadout, ammoLevel, operatorId }) => {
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
      eventBus.on('touch:move', (vec) => {
        this.touchMoveVec = vec;
      }),
      eventBus.on('touch:aim', (aim) => {
        this.touchAimState = aim;
      }),
      eventBus.on('touch:action', ({ type }) => {
        if (this.isPausedByUi || !this.sys?.isActive()) return;
        if (type === 'interact') {
          this.tryInteractNearest();
        } else if (type === 'reload') {
          this.startReload();
        } else if (type === 'weapon') {
          if (this.loadout.weapon) {
            this.usingKnife = false;
            this.refreshLoadoutVisuals();
            this.syncRangeHud();
          }
        } else if (type === 'knife') {
          this.usingKnife = true;
          this.refreshLoadoutVisuals();
          this.syncRangeHud();
        }
      })
    );

    this.events.once('shutdown', () => {
      for (const fn of this.unbindFns) fn();
      this.unbindFns = [];
    });
  }

  private getNearestStation(): HideoutStation | null {
    let best: HideoutStation | null = null;
    let bestDist = 58;
    for (const s of this.stations) {
      const d = Phaser.Math.Distance.Between(this.playerRig.x, this.playerRig.y, s.x, s.y);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  private tryInteractNearest(): void {
    const nearest = this.getNearestStation();
    if (!nearest) return;
    soundEngine.playHit?.(true);
    eventBus.emit('hideout:open-station', { stationId: nearest.id });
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

  private fireRangeWeapon(time: number): void {
    const b = this.getActiveBallistics();
    if (!b) {
      // 战术匕首近战挥砍试刀
      if (time - this.lastFireAt < 420) return;
      this.lastFireAt = time;
      soundEngine.playHit?.(false);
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

    soundEngine.playGunshot?.(this.loadout.weapon || 'weapon_pistol');

    const count = b.pelletCount ?? 1;
    const dmg = b.pelletDamage ?? b.damage;
    const speed = Math.max(420, b.bulletSpeedMps * 12);
    const spread = b.hipSpread ?? 0.05;

    for (let i = 0; i < count; i++) {
      const ang = this.aimAngle + Phaser.Math.FloatBetween(-spread, spread);
      const bx = this.playerRig.x + Math.cos(ang) * 14;
      const by = this.playerRig.y + Math.sin(ang) * 14;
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

  update(time: number, delta: number): void {
    const dt = delta / 1000;
    this.updateRangeTargets(time);
    this.updateBullets(time, dt);

    if (this.isPausedByUi) return;

    // 移动
    let vx = this.touchMoveVec.x;
    let vy = this.touchMoveVec.y;
    if (this.keys.A.isDown || this.keys.LEFT.isDown) vx -= 1;
    if (this.keys.D.isDown || this.keys.RIGHT.isDown) vx += 1;
    if (this.keys.W.isDown || this.keys.UP.isDown) vy -= 1;
    if (this.keys.S.isDown || this.keys.DOWN.isDown) vy += 1;

    const mag = Math.hypot(vx, vy);
    const speed = 175;
    const body = this.playerRig.body as Phaser.Physics.Arcade.Body;
    if (mag > 0.05) {
      body.setVelocity((vx / mag) * speed, (vy / mag) * speed);
      this.walkAnimPhase += dt * 10;
      if (Math.abs(vx) >= Math.abs(vy)) {
        this.lastFacingDir = vx < 0 ? 'left' : 'right';
      } else {
        this.lastFacingDir = vy < 0 ? 'up' : 'down';
      }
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

    this.playerRig.setDepth(this.playerRig.y);

    // 走进左侧大帐篷（帐内透视区域）平滑揭开「帐篷顶盖」，走出平滑盖回
    if (this.tentRoofImg && this.tentRevealRect) {
      const inside = this.tentRevealRect.contains(this.playerRig.x, this.playerRig.y);
      const targetAlpha = inside ? 0 : 1;
      const cur = this.tentRoofImg.alpha;
      const lerp = Math.min(1, delta * 0.014);
      if (Math.abs(targetAlpha - cur) > 0.01) {
        this.tentRoofImg.setAlpha(cur + (targetAlpha - cur) * lerp);
      } else if (cur !== targetAlpha) {
        this.tentRoofImg.setAlpha(targetAlpha);
      }
    }

    // 瞄准角
    if (this.touchAimState.active && this.touchAimState.angle !== null) {
      this.aimAngle = this.touchAimState.angle;
    } else {
      const ptr = this.input.activePointer;
      const wp = this.cameras.main.getWorldPoint(ptr.x, ptr.y);
      this.aimAngle = Phaser.Math.Angle.Between(this.playerRig.x, this.playerRig.y, wp.x, wp.y);
    }

    this.playerWeaponSprite.setPosition(
      Math.cos(this.aimAngle) * 10,
      Math.sin(this.aimAngle) * 8 + 1
    );
    this.playerWeaponSprite.setRotation(this.aimAngle);
    this.playerWeaponSprite.setFlipY(Math.cos(this.aimAngle) < 0);

    // 切换主武器 / 匕首 / 换弹 / 交互
    if (Phaser.Input.Keyboard.JustDown(this.keys.ONE) && this.loadout.weapon) {
      this.usingKnife = false;
      this.refreshLoadoutVisuals();
      this.syncRangeHud();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) {
      this.usingKnife = true;
      this.refreshLoadoutVisuals();
      this.syncRangeHud();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.R)) {
      this.startReload();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
      this.tryInteractNearest();
    }

    // 射击（鼠标左键或触控开火）
    const pointerDown = this.input.activePointer.leftButtonDown();
    if (pointerDown || this.touchAimState.firing) {
      this.fireRangeWeapon(time);
    }

    // 靠近交互点提示
    const nearest = this.getNearestStation();
    const promptKey = nearest ? nearest.id : '';
    if (promptKey !== this.lastPromptKey) {
      this.lastPromptKey = promptKey;
      eventBus.emit(
        'hideout:prompt',
        nearest ? { stationId: nearest.id, label: nearest.label } : null
      );
    }
    for (const s of this.stations) {
      const active = nearest?.id === s.id;
      s.ring.setFillStyle(s.accent, active ? 0.24 : 0.08);
      s.ring.setScale(active ? 1.12 : 1);
    }

    if (time - this.lastHudSyncAt > 250) {
      this.lastHudSyncAt = time;
      this.syncRangeHud();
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
      .text(t.x + Phaser.Math.Between(-8, 8), t.y - 46, msg, {
        fontFamily: 'monospace',
        fontSize: '9px',
        fontStyle: 'bold',
        color: res.healthDamage > 0 ? '#f87171' : '#38bdf8',
        stroke: '#000000',
        strokeThickness: 2,
      })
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
    const wDef = !this.usingKnife && this.loadout.weapon ? getItemDef(this.loadout.weapon) : null;
    const b = this.getActiveBallistics();
    eventBus.emit('hideout:range-hud', {
      weaponName: wDef ? wDef.shortName : '战术匕首',
      usingKnife: !wDef,
      ammoInMag: this.ammoInMag,
      magSize: b?.magSize ?? 0,
      isReloading: this.isReloading,
      lastHitText: this.lastHitText,
    });
  }
}
