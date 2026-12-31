import Phaser from 'phaser';
import { getItemDef } from '@/data/items';
import type { EquipmentLoadout } from '@/data/types';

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
    return { x: 0.34, y: 0.54 };
  }
  if (textureKey === 'weapon_knife') {
    return { x: 0.34, y: 0.52 };
  }
  return { x: 0.32, y: 0.56 };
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
        const scale = def.rigVisual.scale ?? 0.36;
        const isCompact = scale <= 0.3;
        this.weaponHandReach = isCompact ? 10 : 5;
        this.weaponSprite
          .setTexture(def.rigVisual.textureKey)
          .setScale(scale)
          .setOrigin(isCompact ? 0.26 : 0.42, 0.56)
          .setVisible(true);
      }
    } else {
      // Bare-handed fallback: Tactical Knife
      this.weaponHandReach = 7;
      this.weaponSprite
        .setTexture('weapon_knife')
        .setScale(this.isLimezu ? 0.28 : 0.26)
        .setOrigin(0.28, 0.52)
        .setVisible(true);
    }
  }

  triggerRecoil(): void {
    this.recoilOffset = 5;
  }

  triggerMeleeSlash(): void {
    this.slashOffset = 10;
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
      const isKnifeNow = this.weaponSprite.texture.key === 'weapon_knife';
      const grip = getWeaponGripOrigin(this.weaponSprite.texture.key);
      const sideX = this.facingLeft ? -10 : 10;
      const reach = (isKnifeNow ? 3 : Math.max(2, this.weaponHandReach - 5)) + this.slashOffset - this.recoilOffset;
      // 握把锚定在 LimeZu 真实腰际手部高度，按握把点旋转并对 flipY 做对称补偿
      const wx = sideX + ax * reach;
      const wy = -6 + ay * (isKnifeNow ? reach * 0.45 : reach * 0.7);

      this.weaponSprite.setOrigin(grip.x, this.facingLeft ? 1 - grip.y : grip.y);
      this.weaponSprite.setPosition(wx, wy);
      this.weaponSprite.setFlipY(this.facingLeft);
      if (isKnifeNow) {
        const idleTilt = this.facingLeft ? Math.PI - 0.55 : 0.55;
        const rot = this.slashOffset > 0.8 ? aimAngleRad + (this.facingLeft ? -0.35 : 0.35) : idleTilt;
        this.weaponSprite.setRotation(rot);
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
