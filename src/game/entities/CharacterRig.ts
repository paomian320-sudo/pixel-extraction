import Phaser from 'phaser';
import { getItemDef } from '@/data/items';
import type { EquipmentLoadout } from '@/data/types';
import type { MeleeSlashKind } from '@/game/systems/meleeVfx';

const muzzleNormCache = new Map<string, { x: number; y: number }>();

/** 自动扫描武器贴图最右侧非透明像素的垂直中心，返回归一化枪口坐标 (0..1) */
export function getWeaponMuzzleNorm(
  scene: Phaser.Scene,
  textureKey: string
): { x: number; y: number } {
  const cached = muzzleNormCache.get(textureKey);
  if (cached) return cached;

  const fallback = { x: 0.92, y: 0.44 };
  if (!scene.textures.exists(textureKey)) return fallback;
  const img = scene.textures.get(textureKey).getSourceImage() as
    | HTMLImageElement
    | HTMLCanvasElement
    | undefined;
  if (!img || !img.width || !img.height) return fallback;

  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return fallback;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, img.width, img.height).data;

  let maxX = -1;
  for (let x = img.width - 1; x >= 0; x--) {
    for (let y = 0; y < img.height; y++) {
      if (data[(y * img.width + x) * 4 + 3] > 20) {
        maxX = x;
        break;
      }
    }
    if (maxX >= 0) break;
  }
  if (maxX < 0) return fallback;

  let minY = img.height;
  let maxY = -1;
  for (let x = Math.max(0, maxX - 3); x <= maxX; x++) {
    for (let y = 0; y < img.height; y++) {
      if (data[(y * img.width + x) * 4 + 3] > 20) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const res = {
    x: (maxX + 1) / img.width,
    y: maxY >= minY ? ((minY + maxY) / 2 + 0.5) / img.height : 0.44,
  };
  muzzleNormCache.set(textureKey, res);
  return res;
}

/** 按武器贴图类型返回握把锚点（让旋转与手掌精确对齐扳机/握把，而非画布正中心） */
export function getWeaponGripOrigin(textureKey: string): { x: number; y: number } {
  if (
    textureKey === 'weapon_pistol' ||
    textureKey === 'weapon_glock' ||
    textureKey === 'weapon_deagle' ||
    textureKey === 'weapon_revolver'
  ) {
    return { x: 0.30, y: 0.62 };
  }
  if (
    textureKey === 'weapon_rhino' ||
    textureKey === 'weapon_smg' ||
    textureKey === 'weapon_vector'
  ) {
    return { x: 0.40, y: 0.54 };
  }
  if (textureKey === 'weapon_knife') {
    return { x: 0.34, y: 0.52 };
  }
  if (textureKey === 'weapon_fire_axe') {
    return { x: 0.25, y: 0.50 };
  }
  if (textureKey === 'weapon_m06') {
    return { x: 0.30, y: 0.52 };
  }
  const meleeGripMap: Record<string, { x: number; y: number }> = {
    weapon_m03: { x: 0.39, y: 0.51 },
    weapon_m04: { x: 0.39, y: 0.50 },
    weapon_m07: { x: 0.44, y: 0.50 },
    weapon_m08: { x: 0.38, y: 0.51 },
    weapon_m09: { x: 0.27, y: 0.53 },
    weapon_m10: { x: 0.43, y: 0.51 },
    weapon_m11: { x: 0.44, y: 0.49 },
    weapon_m12: { x: 0.43, y: 0.49 },
    weapon_m13: { x: 0.43, y: 0.50 },
    weapon_m14: { x: 0.40, y: 0.50 },
    weapon_m15: { x: 0.33, y: 0.52 },
    weapon_m16: { x: 0.34, y: 0.49 },
    weapon_m17: { x: 0.43, y: 0.50 },
    weapon_m18: { x: 0.43, y: 0.51 },
    weapon_m19: { x: 0.45, y: 0.49 },
    weapon_m20: { x: 0.35, y: 0.51 },
    weapon_m21: { x: 0.41, y: 0.48 },
    weapon_m22: { x: 0.40, y: 0.49 },
    weapon_m23: { x: 0.39, y: 0.51 },
    weapon_m24: { x: 0.41, y: 0.51 },
    weapon_m25: { x: 0.27, y: 0.51 },
    weapon_m26: { x: 0.26, y: 0.51 },
    weapon_m27: { x: 0.38, y: 0.49 },
    weapon_m28: { x: 0.32, y: 0.51 },
    weapon_m29: { x: 0.32, y: 0.52 },
    weapon_m30: { x: 0.43, y: 0.50 },
    weapon_m31: { x: 0.35, y: 0.50 },
    weapon_m32: { x: 0.43, y: 0.50 },
    weapon_m33: { x: 0.45, y: 0.49 },
    weapon_m35: { x: 0.41, y: 0.49 },
    weapon_m36: { x: 0.35, y: 0.52 },
    weapon_m37: { x: 0.36, y: 0.51 },
    weapon_m38: { x: 0.35, y: 0.50 },
    weapon_m39: { x: 0.46, y: 0.50 },
    weapon_m40: { x: 0.43, y: 0.49 },
    weapon_m41: { x: 0.34, y: 0.49 },
    weapon_m42: { x: 0.33, y: 0.49 },
    weapon_m43: { x: 0.34, y: 0.49 },
    weapon_m45: { x: 0.40, y: 0.46 },
    weapon_m46: { x: 0.44, y: 0.46 },
    weapon_m47: { x: 0.30, y: 0.51 },
    weapon_m48: { x: 0.34, y: 0.51 },
    weapon_m49: { x: 0.33, y: 0.49 },
    weapon_m50: { x: 0.31, y: 0.56 },
  };
  if (meleeGripMap[textureKey]) {
    return meleeGripMap[textureKey];
  }
  // 步枪 / 机枪 / 霰弹 / 狙击：锚点靠近弹匣与护木重心，让枪托抵肩贴身
  return { x: 0.42, y: 0.56 };
}

export class CharacterRig extends Phaser.GameObjects.Container {
  private shadow: Phaser.GameObjects.Ellipse;
  private backpackSprite: Phaser.GameObjects.Image;
  private baseSprite: Phaser.GameObjects.Sprite;
  private armorSprite: Phaser.GameObjects.Image;
  private helmetSprite: Phaser.GameObjects.Image;
  private weaponSprite: Phaser.GameObjects.Image;
  private handGrip: Phaser.GameObjects.Rectangle;

  private armorBaseScale = 1;
  private weaponHandReach = 8;
  private isMoving = false;
  private facingLeft = false;
  private recoilOffset = 0;
  private slashOffset = 0;
  private meleeKind: MeleeSlashKind = 'slash_forehand';
  private meleeAnimStart = -1;
  private meleeAnimDuration = 0;
  private meleeAnimPending = false;
  private meleeAnimAngle = 0;
  private reloadProgress = -1;
  private baseSheetKey = 'limezu_scout_1';
  private walkAnimKey = 'operator_walk';
  private isLimezu = false;
  private lastDir: 'right' | 'up' | 'left' | 'down' = 'down';
  private currentAnimKey = '';

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    loadout: EquipmentLoadout,
    baseSheetKey = 'limezu_scout_1',
    walkAnimKey = 'limezu_scout_1_walk_down'
  ) {
    super(scene, x, y);
    this.baseSheetKey = scene.textures.exists(baseSheetKey) ? baseSheetKey : 'limezu_scout_1';
    this.walkAnimKey = walkAnimKey;
    this.isLimezu = this.baseSheetKey.startsWith('limezu_');

    this.shadow = scene.add.ellipse(0, this.isLimezu ? 12 : 38, this.isLimezu ? 28 : 42, this.isLimezu ? 10 : 14, 0x000000, 0.35);
    this.backpackSprite = scene.add.image(-14, 4, 'gear_bag_tactical').setVisible(false);
    this.baseSprite = scene.add.sprite(0, this.isLimezu ? 6 : 0, this.baseSheetKey, this.isLimezu ? 3 : 0);
    if (this.isLimezu) {
      this.baseSprite.setOrigin(0.5, 0.92).setScale(1.32);
    }
    this.armorSprite = scene.add.image(0, 0, 'gear_armor_kevlar').setVisible(false);
    this.helmetSprite = scene.add.image(0, 0, 'gear_helmet_tactical').setVisible(false);
    this.weaponSprite = scene.add.image(14, 6, 'weapon_pistol').setVisible(false);
    this.handGrip = scene.add
      .rectangle(14, 6, this.isLimezu ? 5 : 6, this.isLimezu ? 5 : 6, 0xf2c6a0, 1)
      .setStrokeStyle(1, 0x2c2430, 1);

    this.add([
      this.shadow,
      this.backpackSprite,
      this.baseSprite,
      this.armorSprite,
      this.helmetSprite,
      this.weaponSprite,
      this.handGrip,
    ]);

    this.ensureAnimations(scene);
    this.setLoadout(loadout);

    scene.add.existing(this);
    scene.physics.add.existing(this);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setCollideWorldBounds(true);
    if (this.isLimezu) {
      body.setSize(24, 16);
      body.setOffset(-12, -8);
    } else {
      body.setSize(34, 22);
      body.setOffset(-17, 22);
    }
  }

  private ensureAnimations(scene: Phaser.Scene): void {
    if (this.isLimezu) {
      const dirs: { name: 'right' | 'up' | 'left' | 'down'; idleStart: number; walkStart: number }[] = [
        { name: 'right', idleStart: 24, walkStart: 48 },
        { name: 'up', idleStart: 30, walkStart: 54 },
        { name: 'left', idleStart: 36, walkStart: 60 },
        { name: 'down', idleStart: 42, walkStart: 66 },
      ];
      for (const d of dirs) {
        const idleKey = `${this.baseSheetKey}_idle_${d.name}`;
        const walkKey = `${this.baseSheetKey}_walk_${d.name}`;
        if (!scene.anims.exists(idleKey)) {
          scene.anims.create({
            key: idleKey,
            frames: scene.anims.generateFrameNumbers(this.baseSheetKey, {
              start: d.idleStart,
              end: d.idleStart + 5,
            }),
            frameRate: 6,
            repeat: -1,
          });
        }
        if (!scene.anims.exists(walkKey)) {
          scene.anims.create({
            key: walkKey,
            frames: scene.anims.generateFrameNumbers(this.baseSheetKey, {
              start: d.walkStart,
              end: d.walkStart + 5,
            }),
            frameRate: 10,
            repeat: -1,
          });
        }
      }
      return;
    }
    if (
      scene.textures.exists(this.baseSheetKey) &&
      !scene.anims.exists(this.walkAnimKey)
    ) {
      scene.anims.create({
        key: this.walkAnimKey,
        frames: scene.anims.generateFrameNumbers(this.baseSheetKey, {
          frames: [1, 2, 3, 2],
        }),
        frameRate: 7,
        repeat: -1,
      });
    }
  }

  setLoadout(loadout: EquipmentLoadout): void {
    if (this.isLimezu) {
      // LimeZu 角色自带帽子/服装/背包，隐藏旧版叠加贴图以免穿帮
      this.armorSprite.setVisible(false);
      this.helmetSprite.setVisible(false);
      this.backpackSprite.setVisible(false);
    } else if (loadout.body) {
      const def = getItemDef(loadout.body);
      if (def.rigVisual) {
        this.armorBaseScale = def.rigVisual.scale ?? 1;
        this.armorSprite
          .setTexture(def.rigVisual.textureKey)
          .setScale(this.armorBaseScale)
          .setVisible(true);
      }
    } else {
      this.armorSprite.setVisible(false);
    }

    if (!this.isLimezu && loadout.head) {
      const def = getItemDef(loadout.head);
      if (def.rigVisual) {
        this.helmetSprite
          .setTexture(def.rigVisual.textureKey)
          .setScale((def.rigVisual.scale ?? 1) * 0.72)
          .setPosition(0, -10)
          .setVisible(true);
      }
    } else {
      this.helmetSprite.setVisible(false);
    }

    if (!this.isLimezu && loadout.backpack) {
      const def = getItemDef(loadout.backpack);
      if (def.rigVisual) {
        this.backpackSprite
          .setTexture(def.rigVisual.textureKey)
          .setScale(def.rigVisual.scale ?? 0.42)
          .setVisible(true);
      }
    } else {
      this.backpackSprite.setVisible(false);
    }

    if (loadout.weapon) {
      const def = getItemDef(loadout.weapon);
      if (def.rigVisual) {
        const baseScale = def.rigVisual.scale ?? 0.36;
        const isAxe = def.id === 'weapon_fire_axe';
        const scale = isAxe ? baseScale * 1.12 : baseScale * 1.32;
        const isCompact = baseScale <= 0.3;
        this.weaponHandReach = isCompact ? 10 : 5;
        this.weaponSprite
          .setTexture(def.rigVisual.textureKey)
          .setScale(scale)
          .setOrigin(isCompact ? 0.26 : 0.42, 0.56)
          .setVisible(true);
      }
    } else {
      // Bare-handed: no phantom weapon rendered
      this.weaponHandReach = 4;
      this.weaponSprite.setVisible(false);
    }
  }

  triggerRecoil(): void {
    this.recoilOffset = 5;
  }

  triggerMeleeSlash(kind: MeleeSlashKind = 'slash_forehand', angleRad?: number): void {
    this.meleeKind = kind;
    this.meleeAnimPending = true;
    this.meleeAnimStart = -1;
    this.meleeAnimDuration =
      kind === 'axe_spin'
        ? 320
        : kind === 'axe_slam'
          ? 520
          : kind === 'knife_lunge'
            ? 200
            : kind === 'chop_down'
              ? 190
              : 155;
    if (angleRad !== undefined) this.meleeAnimAngle = angleRad;
    this.slashOffset = kind === 'axe_slam' ? 14 : kind === 'chop_down' ? 12 : 18;
  }

  getWeaponGripWorldPosition(): { x: number; y: number } {
    if (!this.weaponSprite || !this.weaponSprite.visible) {
      return { x: this.x, y: this.y - 6 };
    }
    return {
      x: this.x + this.weaponSprite.x,
      y: this.y + this.weaponSprite.y,
    };
  }

  getMuzzleWorldPosition(aimAngleRad: number): { x: number; y: number } {
    const w = this.weaponSprite;
    if (!w || !w.visible) {
      return {
        x: this.x + Math.cos(aimAngleRad) * 14,
        y: this.y - 6 + Math.sin(aimAngleRad) * 14,
      };
    }
    const muzzle = getWeaponMuzzleNorm(this.scene, w.texture.key);
    const rawMuzzleY = w.flipY ? 1 - muzzle.y : muzzle.y;
    const localDx = (muzzle.x - w.originX) * Math.abs(w.displayWidth);
    const localDy = (rawMuzzleY - w.originY) * Math.abs(w.displayHeight);
    const rot = w.rotation;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    return {
      x: this.x + w.x + cos * localDx - sin * localDy,
      y: this.y + w.y + sin * localDx + cos * localDy,
    };
  }

  /** 传入 0..1 同步换弹枪械动作；传入 < 0 表示未换弹 */
  setReloadProgress(progress: number): void {
    this.reloadProgress = progress;
  }

  flashHit(): void {
    this.baseSprite.setTint(0xff4d4d);
    this.armorSprite.setTint(0xff4d4d);
    this.helmetSprite.setTint(0xff4d4d);
    this.scene.time.delayedCall(90, () => {
      if (!this.scene) return;
      this.baseSprite.clearTint();
      this.armorSprite.clearTint();
      this.helmetSprite.clearTint();
    });
  }

  updateRig(time: number, moving: boolean, aimAngleRad: number): void {
    if (this.isLimezu) {
      this.setDepth(this.y);
      const ax = Math.cos(aimAngleRad);
      const ay = Math.sin(aimAngleRad);
      let dir: 'right' | 'up' | 'left' | 'down' = this.lastDir;
      if (Math.abs(ax) > Math.abs(ay)) {
        dir = ax >= 0 ? 'right' : 'left';
      } else {
        dir = ay >= 0 ? 'down' : 'up';
      }
      this.lastDir = dir;
      this.facingLeft = ax < 0;

      const desiredAnim = `${this.baseSheetKey}_${moving ? 'walk' : 'idle'}_${dir}`;
      if (this.currentAnimKey !== desiredAnim && this.scene.anims.exists(desiredAnim)) {
        this.currentAnimKey = desiredAnim;
        this.baseSprite.play(desiredAnim, true);
      }
      this.baseSprite.setFlipX(false);

      this.recoilOffset = Phaser.Math.Linear(this.recoilOffset, 0, 0.28);
      this.slashOffset = Phaser.Math.Linear(this.slashOffset, 0, 0.24);
      if (this.meleeAnimPending) {
        this.meleeAnimPending = false;
        this.meleeAnimStart = time;
      }
      const isKnifeNow = this.weaponSprite.texture.key === 'weapon_knife';
      const isAxeNow = this.weaponSprite.texture.key === 'weapon_fire_axe';
      const isPistolNow =
        this.weaponSprite.texture.key === 'weapon_pistol' ||
        this.weaponSprite.texture.key === 'weapon_glock' ||
        this.weaponSprite.texture.key === 'weapon_deagle' ||
        this.weaponSprite.texture.key === 'weapon_revolver';
      const isLongGun = !isKnifeNow && !isAxeNow && !isPistolNow;
      const grip = getWeaponGripOrigin(this.weaponSprite.texture.key);
      const sideX = this.facingLeft
        ? (isLongGun ? -2 : isAxeNow ? -7 : -10)
        : (isLongGun ? 2 : isAxeNow ? 7 : 10);
      const meleeElapsed = this.meleeAnimStart >= 0 ? time - this.meleeAnimStart : this.meleeAnimDuration;
      const inMelee = this.meleeAnimStart >= 0 && meleeElapsed >= 0 && meleeElapsed < this.meleeAnimDuration;
      const meleeP = inMelee ? Math.min(1, meleeElapsed / Math.max(1, this.meleeAnimDuration)) : 1;
      let meleeReachBoost = 0;
      let meleeRotOffset = 0;
      let bodyLungeX = 0;
      let bodyLungeY = 0;
      if (inMelee) {
        const swingAng = this.meleeAnimAngle || aimAngleRad;
        if (this.meleeKind === 'axe_spin') {
          // 消防斧右键旋风斩：人物按 4 方向贴图依次转身（右→下→左→上），斧头水平绕身转 360°
          const spinA = meleeP * Math.PI * 2;
          meleeRotOffset = spinA;
          meleeReachBoost = 4;
          bodyLungeX = Math.cos(spinA) * 2.0;
          bodyLungeY = Math.sin(spinA) * 1.4;
          this.baseSprite.setRotation(0);
          const dirIdx = Math.floor(((spinA % (Math.PI * 2)) / (Math.PI * 2)) * 4) % 4;
          const spinDirs: ('right' | 'down' | 'left' | 'up')[] = ['right', 'down', 'left', 'up'];
          const spinDir = spinDirs[dirIdx];
          const idleAnimKey = `${this.baseSheetKey}_idle_${spinDir}`;
          if (this.currentAnimKey !== idleAnimKey && this.scene.anims.exists(idleAnimKey)) {
            this.currentAnimKey = idleAnimKey;
            this.baseSprite.play(idleAnimKey, true);
          }
        } else if (this.meleeKind === 'axe_slam') {
          // 消防斧四段式笨重砸击：慢举蓄力 -> 最高点停顿 -> 加速猛砸 -> 砸地停驻 -> 缓慢拔斧收招
          const idleA = this.facingLeft ? 0.78 : -0.78;
          const raiseA = this.facingLeft ? 1.82 : -1.82;
          const slamA = this.facingLeft ? -1.04 : 1.04;
          if (meleeP < 0.34) {
            // ① 高举蓄力（沉重抬过头顶，身体微后仰）
            const p0 = meleeP / 0.34;
            const e0 = 1 - Math.pow(1 - p0, 2);
            meleeRotOffset = Phaser.Math.Linear(idleA, raiseA, e0);
            meleeReachBoost = -1 * e0;
            bodyLungeX = -Math.cos(swingAng) * e0 * 2.5;
            bodyLungeY = -e0 * 2.8;
          } else if (meleeP < 0.42) {
            // 最高点停顿（Apex pause，体现重量）
            meleeRotOffset = raiseA;
            meleeReachBoost = -1;
            bodyLungeX = -Math.cos(swingAng) * 2.5;
            bodyLungeY = -2.8;
          } else if (meleeP < 0.56) {
            // ② 重力加速猛砸（手柄紧贴手里不脱手）
            const p1 = (meleeP - 0.42) / 0.14;
            const eIn = p1 * p1 * p1;
            meleeRotOffset = Phaser.Math.Linear(raiseA, slamA, eIn);
            meleeReachBoost = Phaser.Math.Linear(-1, 4, eIn);
            bodyLungeX = Phaser.Math.Linear(-2.5, 6.0, eIn) * Math.cos(swingAng);
            bodyLungeY = Phaser.Math.Linear(-2.8, 3.6, eIn) + Math.sin(swingAng) * p1 * 2.6;
          } else if (meleeP < 0.75) {
            // ③ 砸地死死定住
            meleeRotOffset = slamA;
            meleeReachBoost = 4;
            bodyLungeX = Math.cos(swingAng) * 6.0;
            bodyLungeY = 3.6 + Math.sin(swingAng) * 2.6;
          } else if (this.meleeKind === 'knife_lunge') {
          // 匕首满蓄突进穿刺：利落直刺后干脆收回（不脱手）
          const k = Math.sin(meleeP * Math.PI);
          meleeReachBoost = k * 11;
          meleeRotOffset = 0;
          bodyLungeX = Math.cos(swingAng) * k * 6.5;
          bodyLungeY = Math.sin(swingAng) * k * 5.0;
        } else {
            // ④ 费力拔斧回收到腰侧
            const p3 = (meleeP - 0.75) / 0.25;
            const e3 = 1 - Math.pow(1 - p3, 2);
            meleeRotOffset = Phaser.Math.Linear(slamA, idleA, e3);
            meleeReachBoost = Phaser.Math.Linear(4, 0, e3);
            bodyLungeX = Math.cos(swingAng) * 6.0 * (1 - e3);
            bodyLungeY = (3.6 + Math.sin(swingAng) * 2.6) * (1 - e3);
          }
        } else if (this.meleeKind === 'chop_down') {
          // 第 3 击：抬起后干脆往下劈一刀
          const easeOut = 1 - Math.pow(1 - meleeP, 2);
          const k = Math.sin(meleeP * Math.PI);
          meleeReachBoost = k * 12;
          const upAng = this.facingLeft ? 1.15 : -1.15;
          const downAng = this.facingLeft ? -0.95 : 0.95;
          meleeRotOffset = Phaser.Math.Linear(upAng, downAng, easeOut);
          bodyLungeX = Math.cos(swingAng) * k * 4.5;
          bodyLungeY = Math.sin(swingAng) * k * 3 + k * 2.5;
        } else if (this.meleeKind === 'knife_lunge') {
          // 匕首满蓄突进穿刺：利落直刺后干脆收回（不脱手）
          const k = Math.sin(meleeP * Math.PI);
          meleeReachBoost = k * 11;
          meleeRotOffset = 0;
          bodyLungeX = Math.cos(swingAng) * k * 6.5;
          bodyLungeY = Math.sin(swingAng) * k * 5.0;
        } else {
          // 第 1 / 第 2 击：直线向前刺（不旋转绕圈！）
          const k = Math.sin(meleeP * Math.PI);
          const lane = this.meleeKind === 'thrust_high' ? -3 : this.meleeKind === 'thrust_low' ? 3 : 0;
          meleeReachBoost = k * 9;
          meleeRotOffset = 0;
          bodyLungeX = Math.cos(swingAng) * k * 4.5 - Math.sin(swingAng) * (lane * 0.4 * k);
          bodyLungeY = Math.sin(swingAng) * k * 4.5 + Math.cos(swingAng) * (lane * 0.4 * k);
        }
      } else {
        this.meleeAnimStart = -1;
        this.baseSprite.setRotation(0);
      }
      this.baseSprite.setPosition(bodyLungeX, 6 + bodyLungeY);
      const reach = (isAxeNow ? 1 : isKnifeNow ? 4 : Math.max(2, this.weaponHandReach - 5)) + (inMelee ? meleeReachBoost : (isAxeNow ? 0 : this.slashOffset)) - this.recoilOffset;
      // 握把锚定在 LimeZu 真实腰际手部高度（消防斧再下移到腰侧握柄）
      const isThrustNow = inMelee && this.meleeKind !== 'chop_down' && this.meleeKind !== 'axe_slam';
      const baseWy = isAxeNow ? 1 : isLongGun ? 1 : -6;
      const wx = sideX + ax * reach + bodyLungeX * 0.6;
      const wy = baseWy + ay * (isAxeNow ? 0.25 * reach : isKnifeNow ? (isThrustNow ? reach * 0.95 : reach * 0.65) : reach * 0.7) + bodyLungeY * 0.6;

      this.weaponSprite.setOrigin(grip.x, this.facingLeft ? 1 - grip.y : grip.y);
      this.weaponSprite.setPosition(wx, wy);
      this.weaponSprite.setFlipY(this.facingLeft);
      if (isAxeNow) {
        const idleTilt = this.facingLeft ? Math.PI + 0.78 : -0.78;
        const rot = inMelee
          ? this.meleeKind === 'axe_spin'
            ? meleeRotOffset
            : (this.facingLeft ? Math.PI : 0) + meleeRotOffset
          : idleTilt;
        this.weaponSprite.setRotation(rot);
        if (inMelee && this.meleeKind === 'axe_spin') {
          this.weaponSprite.setPosition(Math.cos(meleeRotOffset) * 10, Math.sin(meleeRotOffset) * 8);
        }
      } else if (isKnifeNow) {
        const idleTilt = this.facingLeft ? Math.PI + 0.55 : -0.55;
        const rot = inMelee ? aimAngleRad + meleeRotOffset : idleTilt;
        this.weaponSprite.setRotation(rot);
      } else if (this.reloadProgress >= 0) {
        const rp = this.reloadProgress;
        let reloadTilt = 0;
        let reloadDropY = 0;
        if (rp < 0.25) {
          const t = rp / 0.25;
          reloadTilt = (this.facingLeft ? -0.62 : 0.62) * t;
          reloadDropY = 4 * t;
        } else if (rp < 0.75) {
          const t = (rp - 0.25) / 0.5;
          reloadTilt = (this.facingLeft ? -0.62 : 0.62) + Math.sin(t * Math.PI * 2) * 0.14;
          reloadDropY = 4 + Math.sin(t * Math.PI) * 1.5;
        } else {
          const t = (rp - 0.75) / 0.25;
          reloadTilt = (this.facingLeft ? -0.62 : 0.62) * (1 - t);
          reloadDropY = 4 * (1 - t);
        }
        this.weaponSprite.setPosition(wx, wy + reloadDropY);
        this.weaponSprite.setRotation(aimAngleRad + reloadTilt);
      } else {
        this.weaponSprite.setRotation(aimAngleRad + (this.slashOffset > 1 ? 0.45 : 0));
      }
      this.handGrip.setPosition(wx, wy + 1);
      return;
    }

    this.setDepth(this.y + 40);

    // Walk vs Idle animation
    if (moving && !this.isMoving) {
      this.isMoving = true;
      this.baseSprite.play(
        this.scene.anims.exists(this.walkAnimKey) ? this.walkAnimKey : 'operator_walk'
      );
    } else if (!moving && this.isMoving) {
      this.isMoving = false;
      this.baseSprite.stop();
      this.baseSprite.setFrame(0);
    }

    // Idle breathing or walk frame vertical bob
    let bobY = 0;
    let breathScaleY = 1;
    if (this.isMoving) {
      const frameIndex = Number(this.baseSprite.frame.name);
      bobY = frameIndex === 2 ? -3 : 0;
    } else {
      const breath = Math.sin(time * 0.0045);
      bobY = breath * 1.3;
      breathScaleY = 1 + breath * 0.022;
    }

    this.baseSprite.setY(bobY);
    this.baseSprite.setScale(1, breathScaleY);
    this.armorSprite.setY(bobY);
    this.armorSprite.setScale(this.armorBaseScale, this.armorBaseScale * breathScaleY);
    this.helmetSprite.setY(-10 + bobY);

    // Facing & weapon aim rotation
    this.facingLeft = Math.cos(aimAngleRad) < 0;
    this.baseSprite.setFlipX(this.facingLeft);
    this.armorSprite.setFlipX(this.facingLeft);
    this.helmetSprite.setFlipX(this.facingLeft);
    this.backpackSprite.setPosition(this.facingLeft ? 15 : -15, 4 + bobY);
    this.backpackSprite.setFlipX(this.facingLeft);

    this.recoilOffset = Phaser.Math.Linear(this.recoilOffset, 0, 0.28);
    this.slashOffset = Phaser.Math.Linear(this.slashOffset, 0, 0.24);
    const sideX = this.facingLeft ? -8 : 8;
    const reach = this.weaponHandReach + this.slashOffset - this.recoilOffset;
    const wx = sideX + Math.cos(aimAngleRad) * reach;
    const wy = 5 + bobY + Math.sin(aimAngleRad) * reach;

    this.weaponSprite.setPosition(wx, wy);
    this.weaponSprite.setFlipY(this.facingLeft);
    this.weaponSprite.setRotation(aimAngleRad + (this.slashOffset > 1 ? 0.45 : 0));
    this.handGrip.setPosition(wx, wy + 1);
  }
}
