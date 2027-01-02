import { BESTIARY_ENEMIES, BESTIARY_FRAME_H, BESTIARY_FRAME_W } from '@/data/bestiaryEnemies';
import { getMeleeTexturePath, MELEE_WEAPON_SPECS } from '@/data/meleeWeapons';
import { MODERN_EXTERIORS_GROUND_TILES } from '@/data/modernExteriors';
import Phaser from 'phaser';
import { ITEM_CATALOG } from '@/data/items';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    // LimeZu 官方 32x64 四方向角色精灵表（24列x3行 = 768x192）
    this.load.spritesheet('limezu_scout_1', '/assets/characters/limezu/limezu_scout_1_sheet.png', { frameWidth: 32, frameHeight: 64 });
    this.load.spritesheet('limezu_soldier_1', '/assets/characters/limezu/custom_soldier_01.png', { frameWidth: 32, frameHeight: 64 });
    this.load.spritesheet('limezu_scout_sniper', '/assets/characters/limezu/custom_scout_sniper.png', { frameWidth: 32, frameHeight: 64 });
    this.load.spritesheet('limezu_zombie_1', '/assets/characters/limezu/limezu_zombie_1.png', { frameWidth: 32, frameHeight: 64 });
    this.load.spritesheet('limezu_npc_trader', '/assets/characters/limezu/npc_trader.png', { frameWidth: 32, frameHeight: 64 });
    this.load.image('camp_lantern_off', '/assets/map/modern_exteriors/11_Camping_Singles_32x32/ME_Singles_Camping_32x32_Lantern_3.png');
    this.load.image('camp_lantern_on', '/assets/map/modern_exteriors/11_Camping_Singles_32x32/ME_Singles_Camping_32x32_Lantern_4.png');
    this.load.image('camp_lantern_red_on', '/assets/map/modern_exteriors/11_Camping_Singles_32x32/ME_Singles_Camping_32x32_Lantern_2.png');
    this.load.image('collectible_basketball', '/assets/map/modern_exteriors/13_School_Singles_32x32/ME_Singles_School_32x32_Basketball_Ball_1.png');
    this.load.image('collectible_binoculars', '/assets/map/modern_exteriors/11_Camping_Singles_32x32/ME_Singles_Camping_32x32_Binoculars_1.png');
    // 同步注册为 item_icon:*，确保在副本里丢在地上也直接显示原图（不兜底成 loot_bag）
    for (const def of Object.values(ITEM_CATALOG)) {
      if (def.id.startsWith('collectible_') && def.icon) {
        this.load.image(`item_icon:${def.icon}`, def.icon);
      }
    }
    this.load.spritesheet('camp_fire', '/assets/map/modern_exteriors/animated/sheets/Campfire_32x32.png', {
      frameWidth: 32,
      frameHeight: 64,
    });
    // 营地小猫（3 种毛色，352x1696 = 11列 x 53行 @ 32x32）
    this.load.spritesheet('camp_cat_1', '/assets/animals/cats/cat_1.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('camp_cat_2', '/assets/animals/cats/cat_2.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('camp_cat_3', '/assets/animals/cats/cat_3.png', { frameWidth: 32, frameHeight: 32 });
    // [LPC] Zombie 四方向基础身体 + 5 套透明战损叠加层 (832x1344, 13x21 @ 64x64)
    const lpcZombieLayers = ['body', 'eye', 'arm', 'mouth', 'brain', 'ribs'];
    for (const layer of lpcZombieLayers) {
      this.load.spritesheet(`lpc_zombie_${layer}`, `/assets/sprites/lpc_zombie_${layer}.png`, {
        frameWidth: 64,
        frameHeight: 64,
      });
    }
    // Crowware Dark Fantasy Bestiary Vol. 1（10 种敌人 + 2 个 Boss，80×64，8列×5行）
    for (const m of BESTIARY_ENEMIES) {
      this.load.spritesheet(m.textureKey, `/assets/sprites/bestiary/${m.fileName}`, {
        frameWidth: BESTIARY_FRAME_W,
        frameHeight: BESTIARY_FRAME_H,
      });
    }

    // Gear overlays (Lv1-6 helmets & armors + backpacks)
    for (let lv = 1; lv <= 6; lv++) {
      this.load.image(`rig_helmet_lv${lv}`, `/assets/gear/rig_helmet_lv${lv}.png`);
      this.load.image(`rig_armor_lv${lv}`, `/assets/gear/rig_armor_lv${lv}.png`);
    }
    this.load.image('gear_bag_tactical', '/assets/gear/bag_tactical.png');
    this.load.image('gear_bag_heavy', '/assets/gear/bag_heavy.png');

    // Weapons (all 10 + knife)
    this.load.image('weapon_pistol', '/assets/weapons/weapon_pistol.png');
    this.load.image('weapon_smg', '/assets/weapons/weapon_smg.png');
    this.load.image('weapon_rhino', '/assets/weapons/weapon_rhino.png');
    this.load.image('weapon_ak74', '/assets/weapons/weapon_ak74.png');
    this.load.image('weapon_ar', '/assets/weapons/weapon_ar.png');
    this.load.image('weapon_rpk', '/assets/weapons/weapon_rpk.png');
    this.load.image('weapon_shotgun', '/assets/weapons/weapon_shotgun.png');
    this.load.image('weapon_sks', '/assets/weapons/weapon_sks.png');
    this.load.image('weapon_m24', '/assets/weapons/weapon_m24.png');
    this.load.image('weapon_glock', '/assets/weapons/weapon_glock.png');
    this.load.image('weapon_deagle', '/assets/weapons/weapon_deagle.png');
    this.load.image('weapon_revolver', '/assets/weapons/weapon_revolver.png');
    this.load.image('weapon_vector', '/assets/weapons/weapon_vector.png');
    this.load.image('weapon_spas12', '/assets/weapons/weapon_spas12.png');
    this.load.image('weapon_m79', '/assets/weapons/weapon_m79.png');
    this.load.image('weapon_knife', '/assets/weapons/weapon_knife.png');
    this.load.image('weapon_fire_axe', '/assets/weapons/weapon_fire_axe.png');
    this.load.image('weapon_cleaver', '/assets/weapons/weapon_cleaver.png');
    this.load.image('weapon_bottle', '/assets/weapons/weapon_bottle.png');
    for (const spec of MELEE_WEAPON_SPECS) {
      if (spec.id === 'weapon_bottle' || spec.id === 'weapon_cleaver' || spec.id === 'weapon_fire_axe') continue;
      this.load.image(spec.id, getMeleeTexturePath(spec));
    }

    // Modern Exteriors base ground tiles (old tiles removed)
    for (const tile of MODERN_EXTERIORS_GROUND_TILES) {
      this.load.image(tile.key, tile.src);
    }

    // Old wasteland props removed (replaced by lazy-loaded Modern Exteriors assets).

    // Old container sprites removed; keep loot_bag for enemy death drops.
    this.load.image('loot_bag', '/assets/map/containers/loot_bag.png');
    const containerKinds = ['trash_bag', 'parcel_box', 'locker_cabinet', 'military_crate', 'high_tier_safe'];
    for (const kind of containerKinds) {
      this.load.image(`container_${kind}`, `/assets/map/containers/container_${kind}.png`);
      this.load.image(`container_${kind}_open`, `/assets/map/containers/container_${kind}_open.png`);
    }

    // 安全屋室内图集（LimeZu Modern Interiors）
    this.load.spritesheet('hideout_floors', '/assets/map/tilesets_interiors/Room_Builder_Floors_32x32.png', {
      frameWidth: 32,
      frameHeight: 32,
    });
    this.load.spritesheet('hideout_walls', '/assets/map/tilesets_interiors/Room_Builder_Walls_32x32.png', {
      frameWidth: 32,
      frameHeight: 32,
    });
    this.load.image('hideout_range', '/assets/map/tilesets_interiors/25_Shooting_Range_32x32.png');
    this.load.image('hideout_office', '/assets/map/tilesets_interiors/Room_Builder_Office_32x32.png');

    // 预加载所有物品图标，用于局内地面直接展示对应物品贴图
    const loadedItemIcons = new Set<string>();
    for (const def of Object.values(ITEM_CATALOG)) {
      if (!def.icon || loadedItemIcons.has(def.icon)) continue;
      loadedItemIcons.add(def.icon);
      this.load.image(`item_icon:${def.icon}`, def.icon);
    }
  }

  create(): void {
    this.createProceduralTextures();
    this.registerMilitiaAnims();
    const targetScene =
      this.registry.get('initialScene') === 'HideoutScene' ? 'HideoutScene' : 'RaidScene';
    this.scene.start(targetScene);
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
      { key: 'enemy_pyro_idle', rate: 5, repeat: -1 },
      { key: 'enemy_pyro_walk', rate: 5, repeat: -1 },
      { key: 'enemy_pyro_throw', rate: 8, repeat: 0 },
      { key: 'enemy_pyro_hurt', rate: 8, repeat: 0 },
      { key: 'enemy_pyro_death', rate: 8, repeat: 0 },
      { key: 'enemy_pyro_ignite', rate: 8, repeat: 0 },
      { key: 'enemy_pyro_panic', rate: 8, repeat: -1 },
      { key: 'pyro_fuel_explosion_blast', rate: 10, repeat: 0 },
      { key: 'pyro_fuel_explosion_smoke', rate: 8, repeat: 0 },
      { key: 'enemy_shield_break', rate: 8, repeat: 0 },
      { key: 'enemy_shield_broken_idle', rate: 5, repeat: -1 },
      { key: 'enemy_shield_broken_walk', rate: 8, repeat: -1 },
      { key: 'enemy_shield_broken_melee', rate: 8, repeat: 0 },
      { key: 'shield_break_debris', rate: 10, repeat: 0 },
      { key: 'heavy_gunner_overheat', rate: 8, repeat: 0 },
      { key: 'heavy_gunner_cooling', rate: 5, repeat: -1 },
      { key: 'web_spider_idle', rate: 5, repeat: -1 },
      { key: 'web_spider_walk', rate: 8, repeat: -1 },
      { key: 'web_spider_spit', rate: 8, repeat: 0 },
      { key: 'web_spider_hurt', rate: 8, repeat: 0 },
      { key: 'web_spider_death', rate: 8, repeat: 0 },
      { key: 'jump_spider_idle', rate: 5, repeat: -1 },
      { key: 'jump_spider_walk', rate: 8, repeat: -1 },
      { key: 'jump_spider_leap', rate: 10, repeat: 0 },
      { key: 'jump_spider_hurt', rate: 8, repeat: 0 },
      { key: 'jump_spider_death', rate: 8, repeat: 0 },
      // 丧尸三阶段动画
      { key: 'zombie_normal_idle', rate: 5, repeat: -1 },
      { key: 'zombie_normal_walk', rate: 6, repeat: -1 },
      { key: 'zombie_normal_attack', rate: 9, repeat: 0 },
      { key: 'zombie_normal_hurt', rate: 9, repeat: 0 },
      { key: 'zombie_normal_death', rate: 7, repeat: 0 },
      { key: 'zombie_one_arm_sever', rate: 9, repeat: 0 },
      { key: 'zombie_one_arm_walk', rate: 6, repeat: -1 },
      { key: 'zombie_one_arm_attack', rate: 9, repeat: 0 },
      { key: 'zombie_one_arm_hurt', rate: 9, repeat: 0 },
      { key: 'zombie_one_arm_death', rate: 7, repeat: 0 },
      { key: 'zombie_crawler_collapse', rate: 8, repeat: 0 },
      { key: 'zombie_crawler_crawl', rate: 5, repeat: -1 },
      { key: 'zombie_crawler_bite', rate: 9, repeat: 0 },
      { key: 'zombie_crawler_hurt', rate: 9, repeat: 0 },
      { key: 'zombie_crawler_death', rate: 7, repeat: 0 },
      { key: 'zombie_sever_effect', rate: 12, repeat: 0 },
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

    // [LPC] Zombie 四方向动画（基础身体 + 5 套战损叠加层保持完全相同帧序号）
    const lpcZombieLayers = ['body', 'eye', 'arm', 'mouth', 'brain', 'ribs'];
    const lpcCols = 13;
    const lpcDirs: Array<{ dir: 'up' | 'left' | 'down' | 'right'; walkRow: number; attackRow: number }> = [
      { dir: 'up', walkRow: 8, attackRow: 12 },
      { dir: 'left', walkRow: 9, attackRow: 13 },
      { dir: 'down', walkRow: 10, attackRow: 14 },
      { dir: 'right', walkRow: 11, attackRow: 15 },
    ];
    for (const layer of lpcZombieLayers) {
      const texKey = `lpc_zombie_${layer}`;
      for (const { dir, walkRow, attackRow } of lpcCols ? lpcDirs : []) {
        const idleKey = `${texKey}_idle_${dir}`;
        if (!this.anims.exists(idleKey)) {
          const f = walkRow * lpcCols;
          this.anims.create({
            key: idleKey,
            frames: this.anims.generateFrameNumbers(texKey, { start: f, end: f }),
            frameRate: 1,
            repeat: -1,
          });
        }
        const walkKey = `${texKey}_walk_${dir}`;
        if (!this.anims.exists(walkKey)) {
          const s = walkRow * lpcCols;
          this.anims.create({
            key: walkKey,
            frames: this.anims.generateFrameNumbers(texKey, { start: s, end: s + 8 }),
            frameRate: 9,
            repeat: -1,
          });
        }
        const attackKey = `${texKey}_attack_${dir}`;
        if (!this.anims.exists(attackKey)) {
          const s = attackRow * lpcCols;
          this.anims.create({
            key: attackKey,
            frames: this.anims.generateFrameNumbers(texKey, { start: s, end: s + 5 }),
            frameRate: 11,
            repeat: 0,
          });
        }
      }
      const deathKey = `${texKey}_death`;
      if (!this.anims.exists(deathKey)) {
        const s = 20 * lpcCols;
        this.anims.create({
          key: deathKey,
          frames: this.anims.generateFrameNumbers(texKey, { start: s, end: s + 5 }),
          frameRate: 8,
          repeat: 0,
        });
      }
    }

    // Bestiary Vol. 1 怪物动画（每行 8 帧：0 Idle, 1 Move, 2 Attack, 3 Hurt, 4 Death）
    const bestiaryRows: Array<{ name: string; row: number; frameRate: number; repeat: number }> = [
      { name: 'idle', row: 0, frameRate: 7, repeat: -1 },
      { name: 'move', row: 1, frameRate: 10, repeat: -1 },
      { name: 'attack', row: 2, frameRate: 10, repeat: 0 },
      { name: 'hurt', row: 3, frameRate: 10, repeat: 0 },
      { name: 'death', row: 4, frameRate: 8, repeat: 0 },
    ];
    for (const m of BESTIARY_ENEMIES) {
      for (const br of bestiaryRows) {
        const aKey = `${m.textureKey}_${br.name}`;
        if (!this.anims.exists(aKey)) {
          const s = br.row * 8;
          this.anims.create({
            key: aKey,
            frames: this.anims.generateFrameNumbers(m.textureKey, { start: s, end: s + 7 }),
            frameRate: br.frameRate,
            repeat: br.repeat,
          });
        }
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
      const outline = 0x17130f;

      // Ground contact drop shadow baked slightly on outer rim
      g.fillStyle(outline, 1);
      g.fillRect(0, 0, w, h);

      if (kind === 'wood') {
        const frameDark = 0x2c1b0e;
        const plankColors = [0x6e4727, 0x7e532e, 0x623e21, 0x764c29];
        const grainColor = 0x4b2f17;
        const batten = 0x462c16;
        const battenHi = 0x8f6239;
        const iron = 0x2b3036;
        const ironHi = 0x5c646d;
        const brass = 0xdba93f;
        const brassDark = 0x8c631c;

        // Heavy timber outer frame
        g.fillStyle(frameDark, 1);
        g.fillRect(1, 1, w - 2, h - 2);

        if (orient === 'h') {
          // 4 distinct weathered planks
          const pw = 14;
          for (let i = 0; i < 4; i++) {
            const px = 2 + i * (pw + 1);
            const col = plankColors[i % plankColors.length];
            g.fillStyle(col, 1);
            g.fillRect(px, 2, pw, h - 4);
            // Plank top bevel
            g.fillStyle(0xa8764a, 0.55);
            g.fillRect(px, 2, pw, 2);
            // Plank bottom grime
            g.fillStyle(0x2a180b, 0.45);
            g.fillRect(px, h - 5, pw, 3);
            // Subtle wood grain streaks
            g.fillStyle(grainColor, 0.45);
            g.fillRect(px + 2, 6 + (i % 2) * 3, 9, 1);
            g.fillRect(px + 4, 15 - (i % 2) * 2, 7, 1);
            // Dark seam between planks
            if (i < 3) {
              g.fillStyle(frameDark, 0.9);
              g.fillRect(px + pw, 2, 1, h - 4);
            }
          }
          // Horizontal reinforcement cross-batten
          g.fillStyle(batten, 0.95);
          g.fillRect(2, 11, w - 4, 5);
          g.fillStyle(battenHi, 0.45);
          g.fillRect(2, 11, w - 4, 1);
          // Iron strap hinges on opposite edge from handle
          const hx = handleAtEnd ? 2 : w - 16;
          g.fillStyle(iron, 1);
          g.fillRect(hx, 4, 14, 4);
          g.fillRect(hx, h - 8, 14, 4);
          g.fillStyle(ironHi, 0.75);
          g.fillRect(hx + 2, 5, 2, 2);
          g.fillRect(hx + 10, 5, 2, 2);
          g.fillRect(hx + 2, h - 7, 2, 2);
          g.fillRect(hx + 10, h - 7, 2, 2);
          // Brass escutcheon plate + lever handle
          const kx = handleAtEnd ? w - 12 : 5;
          g.fillStyle(brassDark, 1);
          g.fillRect(kx, 9, 7, 10);
          g.fillStyle(brass, 1);
          g.fillRect(kx + 1, 10, 5, 8);
          g.fillStyle(outline, 0.8);
          g.fillRect(kx + 3, 15, 1, 2);
          g.fillStyle(0xf5d77f, 0.95);
          g.fillRect(handleAtEnd ? kx - 2 : kx + 3, 11, 5, 2);
        } else {
          // Vertical wood door: 4 horizontal planks stacked
          const ph = 14;
          for (let i = 0; i < 4; i++) {
            const py = 2 + i * (ph + 1);
            const col = plankColors[i % plankColors.length];
            g.fillStyle(col, 1);
            g.fillRect(2, py, w - 4, ph);
            g.fillStyle(0xa8764a, 0.55);
            g.fillRect(2, py, 2, ph);
            g.fillStyle(0x2a180b, 0.45);
            g.fillRect(w - 5, py, 3, ph);
            g.fillStyle(grainColor, 0.45);
            g.fillRect(6 + (i % 2) * 3, py + 2, 1, 9);
            g.fillRect(15 - (i % 2) * 2, py + 4, 1, 7);
            if (i < 3) {
              g.fillStyle(frameDark, 0.9);
              g.fillRect(2, py + ph, w - 4, 1);
            }
          }
          g.fillStyle(batten, 0.95);
          g.fillRect(11, 2, 5, h - 4);
          g.fillStyle(battenHi, 0.45);
          g.fillRect(11, 2, 1, h - 4);
          const hy = handleAtEnd ? 2 : h - 16;
          g.fillStyle(iron, 1);
          g.fillRect(4, hy, 4, 14);
          g.fillRect(w - 8, hy, 4, 14);
          g.fillStyle(ironHi, 0.75);
          g.fillRect(5, hy + 2, 2, 2);
          g.fillRect(5, hy + 10, 2, 2);
          g.fillRect(w - 7, hy + 2, 2, 2);
          g.fillRect(w - 7, hy + 10, 2, 2);
          const ky = handleAtEnd ? h - 12 : 5;
          g.fillStyle(brassDark, 1);
          g.fillRect(9, ky, 10, 7);
          g.fillStyle(brass, 1);
          g.fillRect(10, ky + 1, 8, 5);
          g.fillStyle(outline, 0.8);
          g.fillRect(15, ky + 3, 2, 1);
          g.fillStyle(0xf5d77f, 0.95);
          g.fillRect(11, handleAtEnd ? ky - 2 : ky + 3, 2, 5);
        }
      } else {
        // Iron bulkhead door: riveted steel plate + armored grated window + rust + hazard stripe + LED
        const frame = 0x222a33;
        const plate = 0x4b5967;
        const plateDark = 0x35404b;
        const plateHi = 0x7c8e9e;
        const rust = 0x6e3a20;
        const hazard = 0xd99b26;
        const steel = 0xcbd5e1;

        g.fillStyle(frame, 1);
        g.fillRect(1, 1, w - 2, h - 2);
        g.fillStyle(plate, 1);
        g.fillRect(2, 2, w - 4, h - 4);

        if (orient === 'h') {
          // Top bevel rim
          g.fillStyle(plateHi, 0.7);
          g.fillRect(2, 2, w - 4, 2);
          // Recessed inner steel panel
          g.fillStyle(plateDark, 1);
          g.fillRect(5, 6, w - 10, h - 13);
          g.fillStyle(0x556473, 0.9);
          g.fillRect(6, 7, w - 12, h - 15);
          // Subtle vertical steel ribs
          g.fillStyle(plateDark, 0.55);
          for (let rx = 14; rx < w - 14; rx += 10) {
            g.fillRect(rx, 7, 2, h - 15);
          }
          // Subtle rust patches near bottom seam
          g.fillStyle(rust, 0.55);
          g.fillRect(8, h - 8, 9, 2);
          g.fillRect(w - 26, h - 7, 7, 2);
          // Armored grated observation window
          const winX = handleAtEnd ? 18 : 28;
          g.fillStyle(outline, 1);
          g.fillRect(winX, 8, 16, 8);
          g.fillStyle(0x1f3640, 1);
          g.fillRect(winX + 1, 9, 14, 6);
          g.fillStyle(0x64b5c9, 0.35);
          g.fillRect(winX + 2, 10, 4, 2);
          g.fillStyle(0x3a4652, 1);
          g.fillRect(winX + 5, 9, 2, 6);
          g.fillRect(winX + 10, 9, 2, 6);
          // Hazard caution stripe along bottom edge
          g.fillStyle(0x1c1917, 0.95);
          g.fillRect(4, h - 6, w - 8, 4);
          g.fillStyle(hazard, 0.95);
          for (let sx = 5; sx < w - 9; sx += 9) {
            g.fillRect(sx, h - 5, 5, 2);
          }
          // Corner & seam rivets
          g.fillStyle(plateHi, 0.95);
          g.fillRect(3, 4, 2, 2);
          g.fillRect(w - 5, 4, 2, 2);
          g.fillRect(3, h - 8, 2, 2);
          g.fillRect(w - 5, h - 8, 2, 2);
          g.fillRect(w / 2 - 1, 4, 2, 2);
          // Heavy latch bar + lock LED
          const kx = handleAtEnd ? w - 12 : 5;
          g.fillStyle(frame, 1);
          g.fillRect(kx - 1, 9, 8, 9);
          g.fillStyle(steel, 1);
          g.fillRect(kx, 10, 6, 7);
          g.fillStyle(0xef4444, 0.95);
          g.fillRect(handleAtEnd ? w - 16 : 13, 3, 3, 3);
        } else {
          g.fillStyle(plateHi, 0.7);
          g.fillRect(2, 2, 2, h - 4);
          g.fillStyle(plateDark, 1);
          g.fillRect(6, 5, w - 13, h - 10);
          g.fillStyle(0x556473, 0.9);
          g.fillRect(7, 6, w - 15, h - 12);
          g.fillStyle(plateDark, 0.55);
          for (let ry = 14; ry < h - 14; ry += 10) {
            g.fillRect(7, ry, w - 15, 2);
          }
          g.fillStyle(rust, 0.55);
          g.fillRect(w - 8, 8, 2, 9);
          g.fillRect(w - 7, h - 26, 2, 7);
          const winY = handleAtEnd ? 18 : 28;
          g.fillStyle(outline, 1);
          g.fillRect(8, winY, 8, 16);
          g.fillStyle(0x1f3640, 1);
          g.fillRect(9, winY + 1, 6, 14);
          g.fillStyle(0x64b5c9, 0.35);
          g.fillRect(10, winY + 2, 2, 4);
          g.fillStyle(0x3a4652, 1);
          g.fillRect(9, winY + 5, 6, 2);
          g.fillRect(9, winY + 10, 6, 2);
          g.fillStyle(0x1c1917, 0.95);
          g.fillRect(w - 6, 4, 4, h - 8);
          g.fillStyle(hazard, 0.95);
          for (let sy = 5; sy < h - 9; sy += 9) {
            g.fillRect(w - 5, sy, 2, 5);
          }
          g.fillStyle(plateHi, 0.95);
          g.fillRect(4, 3, 2, 2);
          g.fillRect(4, h - 5, 2, 2);
          g.fillRect(w - 8, 3, 2, 2);
          g.fillRect(w - 8, h - 5, 2, 2);
          g.fillRect(4, h / 2 - 1, 2, 2);
          const ky = handleAtEnd ? h - 12 : 5;
          g.fillStyle(frame, 1);
          g.fillRect(9, ky - 1, 9, 8);
          g.fillStyle(steel, 1);
          g.fillRect(10, ky, 7, 6);
          g.fillStyle(0xef4444, 0.95);
          g.fillRect(3, handleAtEnd ? h - 16 : 13, 3, 3);
        }
      }

      g.generateTexture(key, w, h);
      g.clear();
    };

    const drawThreshold = (key: string, orient: 'h' | 'v', tiles: 1 | 2) => {
      const len = tiles * 64;
      const w = orient === 'h' ? len : 38;
      const h = orient === 'h' ? 38 : len;
      // Soft ground contact shadow
      g.fillStyle(0x0b0d10, 0.38);
      g.fillRect(0, 0, w, h);
      // Recessed weathered steel/concrete sill
      g.fillStyle(0x2d333b, 0.92);
      if (orient === 'h') {
        g.fillRect(0, 3, w, h - 8);
        g.fillStyle(0x464f5a, 0.9);
        g.fillRect(0, 4, w, 2);
        // Dark sliding track groove
        g.fillStyle(0x161a1f, 0.95);
        g.fillRect(2, h / 2 - 2, w - 4, 4);
        // Subtle seam ticks
        g.fillStyle(0x1c2128, 0.6);
        for (let sx = 32; sx < w - 16; sx += 32) {
          g.fillRect(sx, 4, 2, h - 10);
        }
      } else {
        g.fillRect(3, 0, w - 8, h);
        g.fillStyle(0x464f5a, 0.9);
        g.fillRect(4, 0, 2, h);
        g.fillStyle(0x161a1f, 0.95);
        g.fillRect(w / 2 - 2, 2, 4, h - 4);
        g.fillStyle(0x1c2128, 0.6);
        for (let sy = 32; sy < h - 16; sy += 32) {
          g.fillRect(4, sy, w - 10, 2);
        }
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
