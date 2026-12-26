import Phaser from 'phaser';
import { getItemDef } from '@/data/items';
import type { EquipmentLoadout } from '@/data/types';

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
  private baseSheetKey = 'operator_base_sheet';
  private walkAnimKey = 'operator_walk';

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    loadout: EquipmentLoadout,
    baseSheetKey = 'operator_base_sheet',
    walkAnimKey = 'operator_walk'
  ) {
    super(scene, x, y);
    this.baseSheetKey = scene.textures.exists(baseSheetKey) ? baseSheetKey : 'operator_base_sheet';
    this.walkAnimKey = walkAnimKey;

    this.shadow = scene.add.ellipse(0, 38, 42, 14, 0x000000, 0.35);
    this.backpackSprite = scene.add.image(-14, 4, 'gear_bag_tactical').setVisible(false);
    this.baseSprite = scene.add.sprite(0, 0, this.baseSheetKey, 0);
    this.armorSprite = scene.add.image(0, 0, 'gear_armor_kevlar').setVisible(false);
    this.helmetSprite = scene.add.image(0, 0, 'gear_helmet_tactical').setVisible(false);
    this.weaponSprite = scene.add.image(14, 6, 'weapon_pistol').setVisible(false);
    this.handGrip = scene.add
      .rectangle(14, 6, 6, 6, 0xe8b48a, 1)
      .setStrokeStyle(1.5, 0x1e1815, 1);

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
    body.setSize(34, 22);
    body.setOffset(-17, 22);
  }

  private ensureAnimations(scene: Phaser.Scene): void {
    if (!scene.anims.exists('operator_walk')) {
      scene.anims.create({
        key: 'operator_walk',
        frames: scene.anims.generateFrameNumbers('operator_base_sheet', {
          frames: [1, 2, 3, 2],
        }),
        frameRate: 7,
        repeat: -1,
      });
    }
    if (
      this.baseSheetKey !== 'operator_base_sheet' &&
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
    if (loadout.body) {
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

    if (loadout.head) {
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

    if (loadout.backpack) {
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
      this.weaponHandReach = 10;
      this.weaponSprite
        .setTexture('weapon_knife')
        .setScale(0.24)
        .setOrigin(0.25, 0.55)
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
