import Phaser from 'phaser';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    this.load.spritesheet('operator_base_sheet', '/assets/sprites/operator_base_sheet.png', {
      frameWidth: 96,
      frameHeight: 96,
    });
    this.load.image('enemy', '/assets/sprites/enemy.png');
    this.load.spritesheet('enemy_walk_sheet', '/assets/sprites/enemy_walk_sheet.png', {
      frameWidth: 96,
      frameHeight: 96,
    });
    this.load.spritesheet('militia_pipe_walk', '/assets/sprites/militia_pipe_walk.png', {
      frameWidth: 96,
      frameHeight: 96,
    });
    this.load.spritesheet('militia_pipe_attack', '/assets/sprites/militia_pipe_attack.png', {
      frameWidth: 96,
      frameHeight: 96,
    });
    this.load.spritesheet('militia_bat_walk', '/assets/sprites/militia_bat_walk.png', {
      frameWidth: 96,
      frameHeight: 96,
    });
    this.load.spritesheet('militia_bat_attack', '/assets/sprites/militia_bat_attack.png', {
      frameWidth: 96,
      frameHeight: 96,
    });

    // Gear overlays (Lv1-6 helmets & armors + backpacks)
    for (let lv = 1; lv <= 6; lv++) {
      this.load.image(`rig_helmet_lv${lv}`, `/assets/gear/rig_helmet_lv${lv}.png`);
      this.load.image(`rig_armor_lv${lv}`, `/assets/gear/rig_armor_lv${lv}.png`);
    }
    this.load.image('gear_bag_tactical', '/assets/gear/bag_tactical.png');
    this.load.image('gear_bag_heavy', '/assets/gear/bag_heavy.png');

    // Weapons (all 10 + knife)
    this.load.image('weapon_slingshot', '/assets/weapons/weapon_slingshot.png');
    this.load.image('weapon_pistol', '/assets/weapons/weapon_pistol.png');
    this.load.image('weapon_smg', '/assets/weapons/weapon_smg.png');
    this.load.image('weapon_rhino', '/assets/weapons/weapon_rhino.png');
    this.load.image('weapon_ak74', '/assets/weapons/weapon_ak74.png');
    this.load.image('weapon_ar', '/assets/weapons/weapon_ar.png');
    this.load.image('weapon_rpk', '/assets/weapons/weapon_rpk.png');
    this.load.image('weapon_shotgun', '/assets/weapons/weapon_shotgun.png');
    this.load.image('weapon_sks', '/assets/weapons/weapon_sks.png');
    this.load.image('weapon_m24', '/assets/weapons/weapon_m24.png');
    this.load.image('weapon_knife', '/assets/weapons/weapon_knife.png');

    // Wasteland Map Tiles
    const mapTiles = [
      'tile_concrete_cracked',
      'tile_asphalt',
      'tile_asphalt_line_v',
      'tile_asphalt_line_h',
      'tile_asphalt_crosswalk',
      'tile_sidewalk_curb',
      'tile_dirt_gravel',
      'tile_dirt_concrete_edge',
      'tile_wasteland_grass',
      'tile_warehouse_floor',
      'tile_warehouse_hazard',
      'tile_office_floor',
      'tile_metal_grate',
      'tile_decal_oil',
      'tile_decal_puddle',
      'tile_decal_manhole',
      'tile_decal_rubble',
      'tile_wasteland_dirt',
      'tile_wasteland_dirt_dry',
      'tile_concrete_dark',
      'tile_concrete_weathered',
      'tile_dirt_grass',
      'tile_puddle_dirt',
      'tile_curb_dirt',
    ];
    for (const key of mapTiles) {
      this.load.image(key, `/assets/map/tiles/${key}.png`);
    }

    // Wasteland Map Props
    const mapProps = [
      'prop_car_sedan_h',
      'prop_car_sedan_v',
      'prop_truck_military',
      'prop_sandbag_h',
      'prop_sandbag_corner',
      'prop_barrier_concrete',
      'prop_barrel_red',
      'prop_barrel_green',
      'prop_barrel_tipped',
      'prop_pallet_crates',
      'prop_barbed_wire',
      'prop_hedgehog',
      'prop_barrel_rust_blue',
      'prop_barrel_rust_green',
      'prop_rubble_bricks',
      'prop_tire',
      'prop_planks',
      'prop_rubble_gravel',
      'prop_barrier_cloth',
      'prop_barrier_hazard',
      'prop_tarp_roll',
      'prop_rubble_mixed',
      'prop_bush_dead',
      'prop_grass_dry_a',
      'prop_grass_dry_b',
      'prop_branches',
      'prop_planter',
      'prop_reeds',
    ];
    for (const key of mapProps) {
      this.load.image(key, `/assets/map/props/${key}.png`);
    }

    // Lootable Containers & Enemy Loot Bag
    const mapContainers = [
      'container_trash_bag',
      'container_parcel_box',
      'container_locker_cabinet',
      'container_military_crate',
      'container_high_tier_safe',
      'loot_bag',
    ];
    for (const key of mapContainers) {
      this.load.image(key, `/assets/map/containers/${key}.png`);
    }
  }

  create(): void {
    this.createProceduralTextures();
    this.registerMilitiaAnims();
    this.scene.start('RaidScene');
  }

  private registerMilitiaAnims(): void {
    const variants = ['pipe', 'bat'] as const;
    for (const v of variants) {
      const walkKey = `militia_${v}_walk`;
      if (!this.anims.exists(walkKey)) {
        this.anims.create({
          key: walkKey,
          frames: this.anims.generateFrameNumbers(walkKey, { start: 0, end: 3 }),
          frameRate: 8,
          repeat: -1,
        });
      }
      const atkKey = `militia_${v}_attack`;
      if (!this.anims.exists(atkKey)) {
        this.anims.create({
          key: atkKey,
          frames: this.anims.generateFrameNumbers(atkKey, { start: 0, end: 3 }),
          frameRate: 11,
          repeat: 0,
        });
      }
    }
  }

  private createProceduralTextures(): void {
    const g = this.add.graphics();

    // 1. Concrete wasteland tile (64x64)
    g.fillStyle(0x262b30, 1);
    g.fillRect(0, 0, 64, 64);
    g.lineStyle(1, 0x1e2226, 1);
    g.strokeRect(0, 0, 64, 64);
    g.fillStyle(0x2f353b, 0.7);
    g.fillRect(10, 14, 4, 4);
    g.fillRect(46, 38, 3, 3);
    g.fillRect(24, 50, 4, 2);
    g.generateTexture('tile_concrete', 64, 64);
    g.clear();

    // 1b. Indoor office/bunker tile (64x64)
    g.fillStyle(0x313840, 1);
    g.fillRect(0, 0, 64, 64);
    g.lineStyle(1, 0x262c33, 1);
    g.strokeRect(0, 0, 64, 64);
    g.strokeRect(0, 32, 64, 1);
    g.strokeRect(32, 0, 1, 64);
    g.generateTexture('tile_indoor', 64, 64);
    g.clear();

    // 1c. Seamless 3/4 Oblique Brick Building Walls (Horizontal, Vertical, Corner Pillar)
    // Horizontal wall (64x56): no left/right outer seams so segments fuse continuously
    g.fillStyle(0x4b413b, 1);
    g.fillRect(0, 16, 64, 40);
    g.fillStyle(0x6c625a, 1);
    g.fillRect(0, 0, 64, 16);
    g.fillStyle(0x7c7168, 1);
    g.fillRect(0, 1, 64, 3);
    // Top & bottom continuous borders only
    g.fillStyle(0x231d19, 1);
    g.fillRect(0, 0, 64, 2);
    g.fillRect(0, 15, 64, 2);
    g.fillRect(0, 54, 64, 2);
    // Subtle staggered brick mortar courses
    g.fillStyle(0x3a312c, 0.85);
    g.fillRect(0, 27, 64, 2);
    g.fillRect(0, 40, 64, 2);
    g.fillRect(16, 17, 2, 10);
    g.fillRect(48, 17, 2, 10);
    g.fillRect(0, 29, 2, 11);
    g.fillRect(32, 29, 2, 11);
    g.fillRect(16, 42, 2, 12);
    g.fillRect(48, 42, 2, 12);
    g.generateTexture('wall_brick_h', 64, 56);
    g.clear();

    // Keep legacy key alias if needed
    g.fillStyle(0x4b413b, 1);
    g.fillRect(0, 16, 64, 40);
    g.fillStyle(0x6c625a, 1);
    g.fillRect(0, 0, 64, 16);
    g.generateTexture('wall_brick', 64, 56);
    g.clear();

    // Vertical side wall (28x64): no top/bottom outer seams so vertical segments fuse seamlessly
    g.fillStyle(0x6c625a, 1);
    g.fillRect(0, 0, 28, 64);
    g.fillStyle(0x584f48, 1);
    g.fillRect(4, 0, 20, 64);
    g.fillStyle(0x231d19, 1);
    g.fillRect(0, 0, 2, 64);
    g.fillRect(26, 0, 2, 64);
    g.fillStyle(0x463d37, 0.8);
    g.fillRect(4, 15, 20, 2);
    g.fillRect(4, 47, 20, 2);
    g.generateTexture('wall_brick_v', 28, 64);
    g.clear();

    // Corner / Doorframe Pillar (32x56)
    g.fillStyle(0x4e4640, 1);
    g.fillRect(0, 16, 32, 40);
    g.fillStyle(0x756b62, 1);
    g.fillRect(0, 0, 32, 16);
    g.lineStyle(2, 0x231d19, 1);
    g.strokeRect(0, 0, 32, 56);
    g.generateTexture('wall_pillar', 32, 56);
    g.clear();

    // 2. 3/4 Oblique Cover Crate (48x52)
    g.fillStyle(0x3b3024, 1);
    g.fillRect(0, 14, 48, 38);
    g.fillStyle(0x5c4936, 1);
    g.fillRect(0, 0, 48, 18);
    g.lineStyle(2, 0x1b1611, 1);
    g.strokeRect(0, 0, 48, 52);
    g.lineStyle(2, 0x453628, 1);
    g.strokeRect(4, 20, 40, 26);
    g.generateTexture('cover_crate', 48, 52);
    g.clear();

    // 3. 3/4 Concrete Barrier (96x44)
    g.fillStyle(0x4b525a, 1);
    g.fillRect(0, 12, 96, 32);
    g.fillStyle(0x6b747f, 1);
    g.fillRect(0, 0, 96, 14);
    g.fillStyle(0xd99b26, 1);
    g.fillRect(6, 16, 14, 6);
    g.fillRect(76, 16, 14, 6);
    g.lineStyle(2, 0x1c2024, 1);
    g.strokeRect(0, 0, 96, 44);
    g.generateTexture('cover_barrier', 96, 44);
    g.clear();

    // 6. Bullets（白色底图，战局中按子弹 1~6 级染色）
    g.fillStyle(0xffffff, 1);
    g.fillRect(0, 0, 10, 4);
    g.generateTexture('bullet_player', 10, 4);
    g.clear();

    g.fillStyle(0xff595e, 1);
    g.fillRect(0, 0, 8, 4);
    g.generateTexture('bullet_enemy', 8, 4);
    g.clear();

    // 7. Shell Casings & Muzzle Flash
    g.fillStyle(0xe6b84c, 1);
    g.fillRect(0, 0, 4, 2);
    g.generateTexture('casing_brass', 4, 2);
    g.clear();

    g.fillStyle(0xd9a73b, 1);
    g.fillRect(0, 0, 6, 2);
    g.generateTexture('casing_rifle', 6, 2);
    g.clear();

    g.fillStyle(0xc0392b, 1);
    g.fillRect(0, 0, 3, 3);
    g.fillStyle(0xe6b84c, 1);
    g.fillRect(3, 0, 2, 3);
    g.generateTexture('casing_shotgun', 5, 3);
    g.clear();

    g.fillStyle(0xfff3b0, 1);
    g.fillTriangle(0, 6, 14, 1, 14, 11);
    g.fillStyle(0xffa62b, 0.9);
    g.fillTriangle(2, 6, 16, 3, 16, 9);
    g.generateTexture('muzzle_flash', 16, 12);
    g.clear();

    // 8. Combat Ground Decals (Blood Splatter & Explosion Scorch)
    g.fillStyle(0x6e1419, 0.88);
    g.fillEllipse(14, 10, 18, 12);
    g.fillCircle(5, 8, 3);
    g.fillCircle(23, 13, 3);
    g.fillCircle(12, 17, 2);
    g.generateTexture('decal_blood', 28, 20);
    g.clear();

    g.fillStyle(0x111316, 0.78);
    g.fillEllipse(36, 26, 62, 42);
    g.fillStyle(0x1e1916, 0.55);
    g.fillEllipse(36, 26, 40, 26);
    g.generateTexture('decal_scorch', 72, 52);
    g.clear();

    // 9. Rich Interactive Doors (Wood & Iron, 1-tile single & 2-tile double leaves + threshold plates)
    const drawDoorLeaf = (
      key: string,
      kind: 'wood' | 'iron',
      orient: 'h' | 'v',
      handleAtEnd: boolean
    ) => {
      const w = orient === 'h' ? 64 : 28;
      const h = orient === 'h' ? 28 : 64;
      const base = kind === 'wood' ? 0x7c502d : 0x52606e;
      const mid = kind === 'wood' ? 0x8f5e36 : 0x617080;
      const dark = kind === 'wood' ? 0x3f2614 : 0x262f38;
      const light = kind === 'wood' ? 0xb47e4f : 0x8e9fae;
      const trim = kind === 'wood' ? 0x5a371e : 0x36414d;
      const metal = kind === 'wood' ? 0xd8a83e : 0xcbd5e1;

      // Outer beveled frame
      g.fillStyle(dark, 1);
      g.fillRect(0, 0, w, h);
      g.fillStyle(base, 1);
      g.fillRect(2, 2, w - 4, h - 4);
      g.fillStyle(mid, 1);
      g.fillRect(3, 3, w - 6, h - 8);

      // Top / left bevel highlight
      g.fillStyle(light, 0.85);
      if (orient === 'h') {
        g.fillRect(2, 2, w - 4, 3);
      } else {
        g.fillRect(2, 2, 3, h - 4);
      }

      if (kind === 'wood') {
        // Wood planks + cross reinforcement + iron hinges
        g.fillStyle(dark, 0.72);
        if (orient === 'h') {
          g.fillRect(16, 3, 2, h - 6);
          g.fillRect(32, 3, 2, h - 6);
          g.fillRect(48, 3, 2, h - 6);
          g.fillStyle(trim, 0.9);
          g.fillRect(3, 12, w - 6, 4);
          // Hinges on opposite edge from handle
          const hx = handleAtEnd ? 4 : w - 10;
          g.fillStyle(0x2e343c, 1);
          g.fillRect(hx, 6, 6, 4);
          g.fillRect(hx, h - 10, 6, 4);
          // Brass doorknob
          const kx = handleAtEnd ? w - 10 : 5;
          g.fillStyle(metal, 1);
          g.fillRect(kx, h / 2 - 3, 5, 6);
        } else {
          g.fillRect(3, 16, w - 6, 2);
          g.fillRect(3, 32, w - 6, 2);
          g.fillRect(3, 48, w - 6, 2);
          g.fillStyle(trim, 0.9);
          g.fillRect(12, 3, 4, h - 6);
          const hy = handleAtEnd ? 4 : h - 10;
          g.fillStyle(0x2e343c, 1);
          g.fillRect(6, hy, 4, 6);
          g.fillRect(w - 10, hy, 4, 6);
          const ky = handleAtEnd ? h - 10 : 5;
          g.fillStyle(metal, 1);
          g.fillRect(w / 2 - 3, ky, 6, 5);
        }
      } else {
        // Iron bulkhead door: recessed steel plate + rivets + hazard stripe + latch
        g.fillStyle(trim, 1);
        if (orient === 'h') {
          g.fillRect(6, 7, w - 12, h - 14);
          // Hazard caution stripe along bottom edge
          g.fillStyle(0xd99b26, 0.9);
          for (let sx = 6; sx < w - 10; sx += 10) {
            g.fillRect(sx, h - 6, 5, 3);
          }
          // Corner rivets
          g.fillStyle(light, 0.95);
          g.fillRect(5, 5, 2, 2);
          g.fillRect(w - 7, 5, 2, 2);
          g.fillRect(5, h - 7, 2, 2);
          g.fillRect(w - 7, h - 7, 2, 2);
          // Steel latch handle
          const kx = handleAtEnd ? w - 11 : 5;
          g.fillStyle(metal, 1);
          g.fillRect(kx, h / 2 - 3, 6, 6);
          g.fillStyle(0xef4444, 0.9);
          g.fillRect(handleAtEnd ? w - 15 : 13, 4, 3, 3);
        } else {
          g.fillRect(7, 6, w - 14, h - 12);
          g.fillStyle(0xd99b26, 0.9);
          for (let sy = 6; sy < h - 10; sy += 10) {
            g.fillRect(w - 6, sy, 3, 5);
          }
          g.fillStyle(light, 0.95);
          g.fillRect(5, 5, 2, 2);
          g.fillRect(w - 7, 5, 2, 2);
          g.fillRect(5, h - 7, 2, 2);
          g.fillRect(w - 7, h - 7, 2, 2);
          const ky = handleAtEnd ? h - 11 : 5;
          g.fillStyle(metal, 1);
          g.fillRect(w / 2 - 3, ky, 6, 6);
          g.fillStyle(0xef4444, 0.9);
          g.fillRect(4, handleAtEnd ? h - 15 : 13, 3, 3);
        }
      }

      g.generateTexture(key, w, h);
      g.clear();
    };

    const drawThreshold = (key: string, orient: 'h' | 'v', tiles: 1 | 2) => {
      const len = tiles * 64;
      const w = orient === 'h' ? len : 34;
      const h = orient === 'h' ? 34 : len;
      g.fillStyle(0x1f242b, 0.72);
      g.fillRect(0, 0, w, h);
      g.fillStyle(0x3a424d, 0.85);
      if (orient === 'h') {
        g.fillRect(0, 4, w, h - 8);
        g.fillStyle(0x272d35, 0.9);
        g.fillRect(2, h / 2 - 2, w - 4, 4);
      } else {
        g.fillRect(4, 0, w - 8, h);
        g.fillStyle(0x272d35, 0.9);
        g.fillRect(w / 2 - 2, 2, 4, h - 4);
      }
      g.generateTexture(key, w, h);
      g.clear();
    };

    for (const kind of ['wood', 'iron'] as const) {
      for (const orient of ['h', 'v'] as const) {
        drawDoorLeaf(`door_${kind}_${orient}_a`, kind, orient, true);
        drawDoorLeaf(`door_${kind}_${orient}_b`, kind, orient, false);
      }
    }
    for (const orient of ['h', 'v'] as const) {
      for (const tiles of [1, 2] as const) {
        drawThreshold(`door_threshold_${orient}_${tiles}`, orient, tiles);
      }
    }

    g.destroy();
  }
}
