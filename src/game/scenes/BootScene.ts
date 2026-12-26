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
    this.load.spritesheet('operator_genzi_sheet', '/assets/sprites/operator_genzi_sheet.png', {
      frameWidth: 96,
      frameHeight: 96,
    });
    this.load.image('operator_genzi_avatar', '/assets/sprites/operator_genzi_avatar.png');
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
    // Elite brute enemy: 大壮 (128x128, 4 frames each)
    this.load.spritesheet('dazhuang_idle', '/assets/sprites/dazhuang_idle.png', {
      frameWidth: 128,
      frameHeight: 128,
    });
    this.load.spritesheet('dazhuang_walk', '/assets/sprites/dazhuang_walk.png', {
      frameWidth: 128,
      frameHeight: 128,
    });
    this.load.spritesheet('dazhuang_charge', '/assets/sprites/dazhuang_charge.png', {
      frameWidth: 128,
      frameHeight: 128,
    });
    this.load.spritesheet('dazhuang_punch', '/assets/sprites/dazhuang_punch.png', {
      frameWidth: 128,
      frameHeight: 128,
    });
    // Heavy Gunner elite spritesheets (160x128 x 4 frames)
    this.load.spritesheet('heavy_gunner_idle', '/assets/sprites/heavy_gunner_idle.png', {
      frameWidth: 160,
      frameHeight: 128,
    });
    this.load.spritesheet('heavy_gunner_walk', '/assets/sprites/heavy_gunner_walk.png', {
      frameWidth: 160,
      frameHeight: 128,
    });
    this.load.spritesheet('heavy_gunner_fire', '/assets/sprites/heavy_gunner_fire.png', {
      frameWidth: 160,
      frameHeight: 128,
    });
    // Sniper / Shield / Raider Chief spritesheets (160x144 x 4 frames)
    const newEnemySheets = [
      'enemy_sniper_idle',
      'enemy_sniper_walk',
      'enemy_sniper_shoot',
      'enemy_sniper_hurt',
      'enemy_sniper_death',
      'enemy_shield_idle',
      'enemy_shield_walk',
      'enemy_shield_melee',
      'enemy_shield_block',
      'enemy_shield_death',
      'raider_chief_idle',
      'raider_chief_walk',
      'raider_chief_shoot',
      'raider_chief_cleave',
      'raider_chief_hurt',
      'raider_chief_death',
    ];
    for (const key of newEnemySheets) {
      this.load.spritesheet(key, `/assets/sprites/${key}.png`, {
        frameWidth: 160,
        frameHeight: 144,
      });
    }
    this.load.image('enemy_sniper', '/assets/sprites/enemy_sniper.png');
    this.load.image('enemy_shield', '/assets/sprites/enemy_shield.png');
    this.load.image('raider_chief', '/assets/sprites/raider_chief.png');

    // Mutants: 荒原猎犬 / 酸液囊兽 / 腐肉爬行者 (128x112, 4 frames)
    const mutantSheets = [
      'wasteland_hound_idle',
      'wasteland_hound_walk',
      'wasteland_hound_run',
      'wasteland_hound_bite',
      'wasteland_hound_hurt',
      'wasteland_hound_death',
      'acid_sac_beast_idle',
      'acid_sac_beast_crawl',
      'acid_sac_beast_windup',
      'acid_sac_beast_spit',
      'acid_sac_beast_hurt',
      'acid_sac_beast_death',
      'carrion_crawler_dormant',
      'carrion_crawler_awaken',
      'carrion_crawler_crawl',
      'carrion_crawler_pounce',
      'carrion_crawler_hurt',
      'carrion_crawler_death',
    ];
    for (const key of mutantSheets) {
      this.load.spritesheet(key, `/assets/sprites/${key}.png`, { frameWidth: 128, frameHeight: 112 });
    }
    const acidVfxSheets = ['acid_projectile', 'acid_impact', 'acid_puddle'];
    for (const key of acidVfxSheets) {
      this.load.spritesheet(key, `/assets/sprites/${key}.png`, { frameWidth: 64, frameHeight: 64 });
    }

    // Burrow Nest & Bugs + Explosion VFX
    const nestSheets = ['burrow_nest_idle', 'burrow_nest_spawn', 'burrow_nest_destroy'];
    for (const key of nestSheets) {
      this.load.spritesheet(key, `/assets/sprites/${key}.png`, { frameWidth: 128, frameHeight: 112 });
    }
    const bugSheets = [
      'burrow_black_bug_idle',
      'burrow_black_bug_walk',
      'burrow_black_bug_rush',
      'burrow_black_bug_bite',
      'burrow_black_bug_hurt',
      'burrow_black_bug_death',
      'burrow_red_bug_idle',
      'burrow_red_bug_walk',
      'burrow_red_bug_rush',
      'burrow_red_bug_warning',
      'burrow_red_bug_detonate',
      'burrow_red_bug_death',
    ];
    for (const key of bugSheets) {
      this.load.spritesheet(key, `/assets/sprites/${key}.png`, { frameWidth: 64, frameHeight: 64 });
    }
    this.load.spritesheet('burrow_explosion_blast', '/assets/sprites/burrow_explosion_blast.png', { frameWidth: 96, frameHeight: 96 });
    this.load.spritesheet('burrow_explosion_smoke', '/assets/sprites/burrow_explosion_smoke.png', { frameWidth: 96, frameHeight: 96 });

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
      'prop_truck_military_front',
      'prop_truck_military_side',
      'prop_sandbag_h',
      'prop_sandbag_h_front',
      'prop_sandbag_h_side',
      'prop_sandbag_corner',
      'prop_sandbag_corner_front',
      'prop_sandbag_corner_side',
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
      'prop_forklift',
      'prop_forklift_h',
      'prop_forklift_v',
      'prop_conveyor_h',
      'prop_conveyor_v',
      'prop_pipe_bundle_h',
      'prop_pipe_bundle_v',
      'prop_warehouse_shelf_h',
      'prop_warehouse_shelf_v',
      'prop_warehouse_shelf_front',
      'prop_warehouse_shelf_side',
      'prop_barrier_striped_h',
      'prop_barrier_striped_v',
      'prop_tire_stack_h',
      'prop_tire_stack_v',
      'prop_conveyor',
      'prop_generator',
      'prop_pipe_bundle',
      'prop_electrical_cabinet',
      'prop_electrical_cabinet_front',
      'prop_electrical_cabinet_side',
      'prop_warehouse_shelf',
      'prop_machinery_rubble',
      'prop_concrete_rubble',
      'prop_barrel_cluster',
      'prop_sandbag_stack',
      'prop_barrier_striped',
      'prop_tire_stack',
    ];
    for (const key of mapProps) {
      this.load.image(key, `/assets/map/props/${key}.png`);
    }

    // Lootable Containers & Enemy Loot Bag
    const mapContainers = [
      'container_trash_bag',
      'container_parcel_box',
      'container_parcel_box_front',
      'container_parcel_box_side',
      'container_locker_cabinet',
      'container_locker_cabinet_front',
      'container_locker_cabinet_side',
      'container_military_crate',
      'container_military_crate_front',
      'container_military_crate_side',
      'container_high_tier_safe',
      'container_high_tier_safe_front',
      'container_high_tier_safe_side',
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

    // Elite brute: 大壮
    if (!this.anims.exists('dazhuang_idle')) {
      this.anims.create({
        key: 'dazhuang_idle',
        frames: this.anims.generateFrameNumbers('dazhuang_idle', { start: 0, end: 3 }),
        frameRate: 5,
        repeat: -1,
      });
    }
    if (!this.anims.exists('dazhuang_walk')) {
      this.anims.create({
        key: 'dazhuang_walk',
        frames: this.anims.generateFrameNumbers('dazhuang_walk', { start: 0, end: 3 }),
        frameRate: 8,
        repeat: -1,
      });
    }
    if (!this.anims.exists('dazhuang_charge_windup')) {
      this.anims.create({
        key: 'dazhuang_charge_windup',
        frames: this.anims.generateFrameNumbers('dazhuang_charge', { start: 0, end: 1 }),
        frameRate: 8,
        repeat: 0,
      });
    }
    if (!this.anims.exists('dazhuang_charge_run')) {
      this.anims.create({
        key: 'dazhuang_charge_run',
        frames: this.anims.generateFrameNumbers('dazhuang_charge', { start: 2, end: 3 }),
        frameRate: 12,
        repeat: -1,
      });
    }
    if (!this.anims.exists('dazhuang_punch')) {
      this.anims.create({
        key: 'dazhuang_punch',
        frames: this.anims.generateFrameNumbers('dazhuang_punch', { start: 0, end: 3 }),
        frameRate: 10,
        repeat: 0,
      });
    }
    if (!this.anims.exists('heavy_gunner_idle')) {
      this.anims.create({
        key: 'heavy_gunner_idle',
        frames: this.anims.generateFrameNumbers('heavy_gunner_idle', { start: 0, end: 3 }),
        frameRate: 5,
        repeat: -1,
      });
    }

    // Mutants & Acid VFX animations (matching *.animations.json)
    const mutantAnims: { key: string; rate: number; repeat: number }[] = [
      { key: 'wasteland_hound_idle', rate: 5, repeat: -1 },
      { key: 'wasteland_hound_walk', rate: 5, repeat: -1 },
      { key: 'wasteland_hound_run', rate: 8, repeat: -1 },
      { key: 'wasteland_hound_bite', rate: 8, repeat: 0 },
      { key: 'wasteland_hound_hurt', rate: 8, repeat: 0 },
      { key: 'wasteland_hound_death', rate: 8, repeat: 0 },
      { key: 'acid_sac_beast_idle', rate: 5, repeat: -1 },
      { key: 'acid_sac_beast_crawl', rate: 8, repeat: -1 },
      { key: 'acid_sac_beast_windup', rate: 5, repeat: 0 },
      { key: 'acid_sac_beast_spit', rate: 8, repeat: 0 },
      { key: 'acid_sac_beast_hurt', rate: 8, repeat: 0 },
      { key: 'acid_sac_beast_death', rate: 8, repeat: 0 },
      { key: 'carrion_crawler_dormant', rate: 5, repeat: -1 },
      { key: 'carrion_crawler_awaken', rate: 5, repeat: 0 },
      { key: 'carrion_crawler_crawl', rate: 8, repeat: -1 },
      { key: 'carrion_crawler_pounce', rate: 8, repeat: 0 },
      { key: 'carrion_crawler_hurt', rate: 8, repeat: 0 },
      { key: 'carrion_crawler_death', rate: 8, repeat: 0 },
      { key: 'acid_projectile', rate: 10, repeat: -1 },
      { key: 'acid_impact', rate: 10, repeat: 0 },
      { key: 'acid_puddle', rate: 10, repeat: -1 },
      { key: 'burrow_nest_idle', rate: 5, repeat: -1 },
      { key: 'burrow_nest_spawn', rate: 8, repeat: 0 },
      { key: 'burrow_nest_destroy', rate: 8, repeat: 0 },
      { key: 'burrow_black_bug_idle', rate: 5, repeat: -1 },
      { key: 'burrow_black_bug_walk', rate: 8, repeat: -1 },
      { key: 'burrow_black_bug_rush', rate: 8, repeat: -1 },
      { key: 'burrow_black_bug_bite', rate: 8, repeat: 0 },
      { key: 'burrow_black_bug_hurt', rate: 8, repeat: 0 },
      { key: 'burrow_black_bug_death', rate: 8, repeat: 0 },
      { key: 'burrow_red_bug_idle', rate: 5, repeat: -1 },
      { key: 'burrow_red_bug_walk', rate: 8, repeat: -1 },
      { key: 'burrow_red_bug_rush', rate: 8, repeat: -1 },
      { key: 'burrow_red_bug_warning', rate: 5, repeat: 0 },
      { key: 'burrow_red_bug_detonate', rate: 8, repeat: 0 },
      { key: 'burrow_red_bug_death', rate: 8, repeat: 0 },
      { key: 'burrow_explosion_blast', rate: 8, repeat: 0 },
      { key: 'burrow_explosion_smoke', rate: 8, repeat: 0 },
      { key: 'enemy_sniper_idle', rate: 5, repeat: -1 },
      { key: 'enemy_sniper_walk', rate: 5, repeat: -1 },
      { key: 'enemy_sniper_shoot', rate: 8, repeat: 0 },
      { key: 'enemy_sniper_hurt', rate: 8, repeat: 0 },
      { key: 'enemy_sniper_death', rate: 8, repeat: 0 },
      { key: 'enemy_shield_idle', rate: 5, repeat: -1 },
      { key: 'enemy_shield_walk', rate: 5, repeat: -1 },
      { key: 'enemy_shield_melee', rate: 8, repeat: 0 },
      { key: 'enemy_shield_block', rate: 8, repeat: 0 },
      { key: 'enemy_shield_death', rate: 8, repeat: 0 },
      { key: 'raider_chief_idle', rate: 5, repeat: -1 },
      { key: 'raider_chief_walk', rate: 5, repeat: -1 },
      { key: 'raider_chief_shoot', rate: 8, repeat: 0 },
      { key: 'raider_chief_cleave', rate: 8, repeat: 0 },
      { key: 'raider_chief_hurt', rate: 8, repeat: 0 },
      { key: 'raider_chief_death', rate: 8, repeat: 0 },
    ];
    for (const a of mutantAnims) {
      if (!this.anims.exists(a.key)) {
        this.anims.create({
          key: a.key,
          frames: this.anims.generateFrameNumbers(a.key, { start: 0, end: 3 }),
          frameRate: a.rate,
          repeat: a.repeat,
        });
      }
    }
    if (!this.anims.exists('heavy_gunner_walk')) {
      this.anims.create({
        key: 'heavy_gunner_walk',
        frames: this.anims.generateFrameNumbers('heavy_gunner_walk', { start: 0, end: 3 }),
        frameRate: 4,
        repeat: -1,
      });
    }
    if (!this.anims.exists('heavy_gunner_fire')) {
      this.anims.create({
        key: 'heavy_gunner_fire',
        frames: this.anims.generateFrameNumbers('heavy_gunner_fire', { start: 0, end: 3 }),
        frameRate: 10,
        repeat: -1,
      });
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
