import { deleteConfigFromCloud, pushConfigToCloud } from '@/core/cloudDataSync';
import {
  ACID_SAC_BEAST_CONFIG,
  BURROW_BLACK_BUG_CONFIG,
  BURROW_NEST_CONFIG,
  BURROW_RED_BUG_CONFIG,
  CARRION_CRAWLER_CONFIG,
  ENEMY_AFFIX_CONFIG,
  ENEMY_TIER_MULTIPLIERS,
  HEAVY_GUNNER_CONFIG,
  JUMP_SPIDER_CONFIG,
  LPC_ZOMBIE_CONFIG,
  MILITIA_ENEMY_CONFIG,
  PYRO_ENEMY_CONFIG,
  RAIDER_CHIEF_CONFIG,
  RANGED_ENEMY_CONFIG,
  SHIELD_ENEMY_CONFIG,
  SMUGGLER_ENEMY_CONFIG,
  SNIPER_ENEMY_CONFIG,
  WASTELAND_HOUND_CONFIG,
  WEB_SPIDER_CONFIG,
  ZOMBIE_ENEMY_CONFIG,
} from '@/config/enemyConfig';
import {
  CONTAINER_LOOT_CONFIG,
  ECONOMY_AND_STORAGE_CONFIG,
  RAID_COMBAT_CONFIG,
  RARITY_CONFIG,
  WEAPON_AFFIX_CONFIG,
  WEAPON_BALLISTICS,
} from '@/config/gameConfig';
import { WEAPON_UPGRADE_CONFIGS } from '@/data/weaponUpgrade';
import customConfigJson from '@/config/customConfig.json';
import { ARMOR_TIERS } from '@/data/armor';
import { ITEM_CATALOG } from '@/data/items';
import { SAFEBOX_UPGRADE_TIERS } from '@/data/safeBoxUpgrade';
import type { ItemDefinition } from '@/data/types';

export interface RuntimeConfigBundle {
  economy: typeof ECONOMY_AND_STORAGE_CONFIG;
  player: {
    playerMaxHp: number;
    playerMaxStamina: number;
    walkSpeed: number;
    sprintSpeed: number;
    extractDurationMs: number;
    bulletSpeedScale: number;
    penetratedDamageRatio: typeof RAID_COMBAT_CONFIG.penetratedDamageRatio;
    blockedDamageRatio: typeof RAID_COMBAT_CONFIG.blockedDamageRatio;
  };
  rangedEnemy: typeof RANGED_ENEMY_CONFIG;
  militiaEnemy: typeof MILITIA_ENEMY_CONFIG;
  smugglerEnemy: typeof SMUGGLER_ENEMY_CONFIG;
  heavyGunner: typeof HEAVY_GUNNER_CONFIG;
  sniperEnemy: typeof SNIPER_ENEMY_CONFIG;
  shieldEnemy: typeof SHIELD_ENEMY_CONFIG;
  raiderChief: typeof RAIDER_CHIEF_CONFIG;
  zombieEnemy: typeof ZOMBIE_ENEMY_CONFIG;
  lpcZombie: typeof LPC_ZOMBIE_CONFIG;
  pyroEnemy: typeof PYRO_ENEMY_CONFIG;
  webSpider: typeof WEB_SPIDER_CONFIG;
  jumpSpider: typeof JUMP_SPIDER_CONFIG;
  dazhuang: typeof RAID_COMBAT_CONFIG.dazhuang;
  wastelandHound: typeof WASTELAND_HOUND_CONFIG;
  acidSacBeast: typeof ACID_SAC_BEAST_CONFIG;
  carrionCrawler: typeof CARRION_CRAWLER_CONFIG;
  burrowNest: typeof BURROW_NEST_CONFIG;
  burrowBlackBug: typeof BURROW_BLACK_BUG_CONFIG;
  burrowRedBug: typeof BURROW_RED_BUG_CONFIG;
  enemyTierMultipliers: typeof ENEMY_TIER_MULTIPLIERS;
  enemyAffix: typeof ENEMY_AFFIX_CONFIG;
  weaponBallistics: typeof WEAPON_BALLISTICS;
  weaponAffix: typeof WEAPON_AFFIX_CONFIG;
  weaponUpgrade: typeof WEAPON_UPGRADE_CONFIGS;
  rarity: typeof RARITY_CONFIG;
  containerLoot: typeof CONTAINER_LOOT_CONFIG;
  collectibles: Record<string, ItemDefinition>;
  safeBoxUpgrade: typeof SAFEBOX_UPGRADE_TIERS;
  armorTiers: typeof ARMOR_TIERS;
  gearItems: Record<string, ItemDefinition>;
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function patchInPlace(target: Record<string, unknown>, source: unknown): void {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return;
  const srcObj = source as Record<string, unknown>;
  for (const key of Object.keys(srcObj)) {
    const srcVal = srcObj[key];
    const tgtVal = target[key];
    if (Array.isArray(srcVal)) {
      target[key] = deepClone(srcVal);
    } else if (
      srcVal &&
      typeof srcVal === 'object' &&
      tgtVal &&
      typeof tgtVal === 'object' &&
      !Array.isArray(tgtVal)
    ) {
      patchInPlace(tgtVal as Record<string, unknown>, srcVal);
    } else if (srcVal !== undefined) {
      target[key] = srcVal;
    }
  }
}

export function snapshotLiveConfig(): RuntimeConfigBundle {
  const collectibles: Record<string, ItemDefinition> = {};
  const gearItems: Record<string, ItemDefinition> = {};
  for (const [id, def] of Object.entries(ITEM_CATALOG)) {
    if (def.category === 'valuable') {
      collectibles[id] = deepClone(def);
    } else if (def.equipSlot === 'head' || def.equipSlot === 'body') {
      gearItems[id] = deepClone(def);
    }
  }
  return deepClone({
    economy: ECONOMY_AND_STORAGE_CONFIG,
    player: {
      playerMaxHp: RAID_COMBAT_CONFIG.playerMaxHp,
      playerMaxStamina: RAID_COMBAT_CONFIG.playerMaxStamina,
      walkSpeed: RAID_COMBAT_CONFIG.walkSpeed,
      sprintSpeed: RAID_COMBAT_CONFIG.sprintSpeed,
      extractDurationMs: RAID_COMBAT_CONFIG.extractDurationMs,
      bulletSpeedScale: RAID_COMBAT_CONFIG.bulletSpeedScale,
      penetratedDamageRatio: RAID_COMBAT_CONFIG.penetratedDamageRatio,
      blockedDamageRatio: RAID_COMBAT_CONFIG.blockedDamageRatio,
    },
    rangedEnemy: RANGED_ENEMY_CONFIG,
    militiaEnemy: MILITIA_ENEMY_CONFIG,
    smugglerEnemy: SMUGGLER_ENEMY_CONFIG,
    heavyGunner: HEAVY_GUNNER_CONFIG,
    sniperEnemy: SNIPER_ENEMY_CONFIG,
    shieldEnemy: SHIELD_ENEMY_CONFIG,
    raiderChief: RAIDER_CHIEF_CONFIG,
    zombieEnemy: ZOMBIE_ENEMY_CONFIG,
    lpcZombie: LPC_ZOMBIE_CONFIG,
    pyroEnemy: PYRO_ENEMY_CONFIG,
    webSpider: WEB_SPIDER_CONFIG,
    jumpSpider: JUMP_SPIDER_CONFIG,
    dazhuang: RAID_COMBAT_CONFIG.dazhuang,
    wastelandHound: WASTELAND_HOUND_CONFIG,
    acidSacBeast: ACID_SAC_BEAST_CONFIG,
    carrionCrawler: CARRION_CRAWLER_CONFIG,
    burrowNest: BURROW_NEST_CONFIG,
    burrowBlackBug: BURROW_BLACK_BUG_CONFIG,
    burrowRedBug: BURROW_RED_BUG_CONFIG,
    enemyTierMultipliers: ENEMY_TIER_MULTIPLIERS,
    enemyAffix: ENEMY_AFFIX_CONFIG,
    weaponBallistics: WEAPON_BALLISTICS,
    weaponAffix: WEAPON_AFFIX_CONFIG,
    weaponUpgrade: WEAPON_UPGRADE_CONFIGS,
    rarity: RARITY_CONFIG,
    containerLoot: CONTAINER_LOOT_CONFIG,
    collectibles,
    safeBoxUpgrade: SAFEBOX_UPGRADE_TIERS,
    armorTiers: ARMOR_TIERS,
    gearItems,
  });
}

/** 首次加载模块时保存一份出厂默认配置快照，用于“恢复默认” */
const FACTORY_DEFAULT_SNAPSHOT: RuntimeConfigBundle = snapshotLiveConfig();

export function applyRuntimeConfigBundle(bundle: Partial<RuntimeConfigBundle>): void {
  if (bundle.economy) patchInPlace(ECONOMY_AND_STORAGE_CONFIG as unknown as Record<string, unknown>, bundle.economy);
  if (bundle.player) {
    if (typeof bundle.player.playerMaxHp === 'number') RAID_COMBAT_CONFIG.playerMaxHp = bundle.player.playerMaxHp;
    if (typeof bundle.player.playerMaxStamina === 'number') RAID_COMBAT_CONFIG.playerMaxStamina = bundle.player.playerMaxStamina;
    if (typeof bundle.player.walkSpeed === 'number') RAID_COMBAT_CONFIG.walkSpeed = bundle.player.walkSpeed;
    if (typeof bundle.player.sprintSpeed === 'number') RAID_COMBAT_CONFIG.sprintSpeed = bundle.player.sprintSpeed;
    if (typeof bundle.player.extractDurationMs === 'number') RAID_COMBAT_CONFIG.extractDurationMs = bundle.player.extractDurationMs;
    if (typeof bundle.player.bulletSpeedScale === 'number') RAID_COMBAT_CONFIG.bulletSpeedScale = bundle.player.bulletSpeedScale;
    if (bundle.player.penetratedDamageRatio) {
      patchInPlace(RAID_COMBAT_CONFIG.penetratedDamageRatio as unknown as Record<string, unknown>, bundle.player.penetratedDamageRatio);
    }
    if (bundle.player.blockedDamageRatio) {
      patchInPlace(RAID_COMBAT_CONFIG.blockedDamageRatio as unknown as Record<string, unknown>, bundle.player.blockedDamageRatio);
    }
  }
  if (bundle.rangedEnemy) patchInPlace(RANGED_ENEMY_CONFIG as unknown as Record<string, unknown>, bundle.rangedEnemy);
  if (bundle.militiaEnemy) patchInPlace(MILITIA_ENEMY_CONFIG as unknown as Record<string, unknown>, bundle.militiaEnemy);
  if (bundle.smugglerEnemy) patchInPlace(SMUGGLER_ENEMY_CONFIG as unknown as Record<string, unknown>, bundle.smugglerEnemy);
  if (bundle.heavyGunner) patchInPlace(HEAVY_GUNNER_CONFIG as unknown as Record<string, unknown>, bundle.heavyGunner);
  if (bundle.sniperEnemy) patchInPlace(SNIPER_ENEMY_CONFIG as unknown as Record<string, unknown>, bundle.sniperEnemy);
  if (bundle.shieldEnemy) patchInPlace(SHIELD_ENEMY_CONFIG as unknown as Record<string, unknown>, bundle.shieldEnemy);
  if (bundle.raiderChief) patchInPlace(RAIDER_CHIEF_CONFIG as unknown as Record<string, unknown>, bundle.raiderChief);
  if (bundle.zombieEnemy) patchInPlace(ZOMBIE_ENEMY_CONFIG as unknown as Record<string, unknown>, bundle.zombieEnemy);
  if (bundle.lpcZombie) patchInPlace(LPC_ZOMBIE_CONFIG as unknown as Record<string, unknown>, bundle.lpcZombie);
  if (bundle.pyroEnemy) patchInPlace(PYRO_ENEMY_CONFIG as unknown as Record<string, unknown>, bundle.pyroEnemy);
  if (bundle.webSpider) patchInPlace(WEB_SPIDER_CONFIG as unknown as Record<string, unknown>, bundle.webSpider);
  if (bundle.jumpSpider) patchInPlace(JUMP_SPIDER_CONFIG as unknown as Record<string, unknown>, bundle.jumpSpider);
  if (bundle.dazhuang) patchInPlace(RAID_COMBAT_CONFIG.dazhuang as unknown as Record<string, unknown>, bundle.dazhuang);
  if (bundle.wastelandHound) patchInPlace(WASTELAND_HOUND_CONFIG as unknown as Record<string, unknown>, bundle.wastelandHound);
  if (bundle.acidSacBeast) patchInPlace(ACID_SAC_BEAST_CONFIG as unknown as Record<string, unknown>, bundle.acidSacBeast);
  if (bundle.carrionCrawler) patchInPlace(CARRION_CRAWLER_CONFIG as unknown as Record<string, unknown>, bundle.carrionCrawler);
  if (bundle.burrowNest) patchInPlace(BURROW_NEST_CONFIG as unknown as Record<string, unknown>, bundle.burrowNest);
  if (bundle.burrowBlackBug) patchInPlace(BURROW_BLACK_BUG_CONFIG as unknown as Record<string, unknown>, bundle.burrowBlackBug);
  if (bundle.burrowRedBug) patchInPlace(BURROW_RED_BUG_CONFIG as unknown as Record<string, unknown>, bundle.burrowRedBug);
  if (bundle.enemyTierMultipliers) patchInPlace(ENEMY_TIER_MULTIPLIERS as unknown as Record<string, unknown>, bundle.enemyTierMultipliers);
  if (bundle.enemyAffix) patchInPlace(ENEMY_AFFIX_CONFIG as unknown as Record<string, unknown>, bundle.enemyAffix);
  if (bundle.weaponBallistics) patchInPlace(WEAPON_BALLISTICS as unknown as Record<string, unknown>, bundle.weaponBallistics);
  if (bundle.weaponAffix) patchInPlace(WEAPON_AFFIX_CONFIG as unknown as Record<string, unknown>, bundle.weaponAffix);
  if (bundle.weaponUpgrade) patchInPlace(WEAPON_UPGRADE_CONFIGS as unknown as Record<string, unknown>, bundle.weaponUpgrade);
  if (bundle.rarity) patchInPlace(RARITY_CONFIG as unknown as Record<string, unknown>, bundle.rarity);
  if (bundle.containerLoot) patchInPlace(CONTAINER_LOOT_CONFIG as unknown as Record<string, unknown>, bundle.containerLoot);
  if (bundle.collectibles) {
    // 先移除已删除的收藏品，再写入新增/修改后的收藏品
    for (const id of Object.keys(ITEM_CATALOG)) {
      if (
        ITEM_CATALOG[id].category === 'valuable' &&
        !id.startsWith('collectible_') &&
        !id.startsWith('prop_') &&
        !(id in bundle.collectibles)
      ) {
        delete ITEM_CATALOG[id];
      }
    }
    for (const [id, def] of Object.entries(bundle.collectibles)) {
      ITEM_CATALOG[id] = deepClone({ ...def, id, category: 'valuable' });
    }
  }
  if (bundle.safeBoxUpgrade) {
    patchInPlace(SAFEBOX_UPGRADE_TIERS as unknown as Record<string, unknown>, bundle.safeBoxUpgrade);
  }
  if (Array.isArray(bundle.armorTiers)) {
    bundle.armorTiers.forEach((tierDef, idx) => {
      if (ARMOR_TIERS[idx] && tierDef && typeof tierDef === 'object') {
        Object.assign(ARMOR_TIERS[idx], deepClone(tierDef));
      }
    });
  }
  if (bundle.gearItems) {
    for (const [id, def] of Object.entries(bundle.gearItems)) {
      if (ITEM_CATALOG[id]) {
        ITEM_CATALOG[id] = deepClone({ ...ITEM_CATALOG[id], ...def, id });
      }
    }
  }
}

export function loadAndApplyRuntimeConfig(): void {
  try {
    // JSON 导入会把固定长度元组推断为数组，在配置读取边界转换为运行时配置类型。
    const parsed = customConfigJson as unknown as Partial<RuntimeConfigBundle>;
    if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
      applyRuntimeConfigBundle(parsed);
    }
  } catch {
    // ignore corrupted config
  }
}

export async function saveAndApplyRuntimeConfig(
  bundle: RuntimeConfigBundle
): Promise<{ ok: boolean; error?: string }> {
  applyRuntimeConfigBundle(bundle);
  const cloudRes = await pushConfigToCloud('runtime_config', bundle);
  try {
    const res = await fetch('/__dev/save-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bundle),
    });
    if (res.ok || cloudRes.ok) {
      return { ok: true };
    }
    return { ok: false, error: cloudRes.error || (await res.text()) || `HTTP ${res.status}` };
  } catch (err) {
    if (cloudRes.ok) return { ok: true };
    return { ok: false, error: cloudRes.error || String(err) };
  }
}

export async function resetRuntimeConfigToDefaults(): Promise<{
  ok: boolean;
  bundle: RuntimeConfigBundle;
  error?: string;
}> {
  const fresh = deepClone(FACTORY_DEFAULT_SNAPSHOT);
  applyRuntimeConfigBundle(fresh);
  const cloudRes = await deleteConfigFromCloud('runtime_config');
  try {
    const res = await fetch('/__dev/reset-config', { method: 'POST' });
    if (res.ok || cloudRes.ok) {
      return { ok: true, bundle: fresh };
    }
    return { ok: false, bundle: fresh, error: cloudRes.error || (await res.text()) || `HTTP ${res.status}` };
  } catch (err) {
    if (cloudRes.ok) return { ok: true, bundle: fresh };
    return { ok: false, bundle: fresh, error: cloudRes.error || String(err) };
  }
}
