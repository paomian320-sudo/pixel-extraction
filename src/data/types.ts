import type { ArmorState, GearTier } from './armor';

export type ItemCategory = 'weapon' | 'ammo' | 'med' | 'valuable' | 'gear' | 'repair';

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type EquipSlot = 'head' | 'body' | 'weapon' | 'backpack';

export type AmmoCaliber = 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'sniper';

export type UpgradeDimension =
  | 'damage'
  | 'magSize'
  | 'range'
  | 'fireRate'
  | 'moveSpeed';

export type UpgradeDimensionState = 0 | 1 | 2;

export interface WeaponUpgradeState {
  damage: UpgradeDimensionState;
  magSize: UpgradeDimensionState;
  range: UpgradeDimensionState;
  fireRate: UpgradeDimensionState;
  moveSpeed: UpgradeDimensionState;
  special: boolean;
}

export function createDefaultUpgradeState(): WeaponUpgradeState {
  return {
    damage: 0,
    magSize: 0,
    range: 0,
    fireRate: 0,
    moveSpeed: 0,
    special: false,
  };
}

export type AffixTier = 'white' | 'green' | 'blue' | 'purple' | 'gold' | 'orange' | 'red';

export interface WeaponAffixInstance {
  id: string;
  tier: AffixTier;
  /** 百分比小数（如 0.18 表示 18%）或离散等级/数量（如弹丸升级 1~6 级） */
  value: number;
}

export interface MeleeDurabilityState {
  current: number;
  max: number;
  initialMax: number;
}

export interface EquipmentLoadout {
  head: string | null;
  body: string | null;
  weapon: string | null;
  backpack: string | null;
  headArmor?: ArmorState | null;
  bodyArmor?: ArmorState | null;
  /** 当前装备主武器个体的改装升级状态 */
  weaponUpgrade?: WeaponUpgradeState | null;
  /** 当前装备主武器个体的随机词条列表 */
  weaponAffixes?: WeaponAffixInstance[] | null;
  /** 当前装备近战武器耐久状态 */
  weaponDurability?: MeleeDurabilityState | null;
  /** 当前装备头盔个体的随机词条列表 */
  headAffixes?: WeaponAffixInstance[] | null;
  /** 当前装备防弹衣个体的随机词条列表 */
  bodyAffixes?: WeaponAffixInstance[] | null;
}

export interface RigVisualConfig {
  /** Phaser texture key rendered on the CharacterRig layer */
  textureKey: string;
  offsetX?: number;
  offsetY?: number;
  scale?: number;
}

export type WeaponFireMode = 'semi' | 'auto';

export interface WeaponBallisticsDef {
  /** 射击模式：semi 半自动 / auto 全自动 */
  fireMode: WeaponFireMode;
  /** 两次射击最小间隔（毫秒） */
  fireIntervalMs: number;
  /** 弹匣容量（发） */
  magSize: number;
  /** 换弹耗时（毫秒） */
  reloadTimeMs: number;
  /** 单发/单颗弹丸基础伤害 */
  damage: number;
  /** 超出该距离（米）后伤害 × falloffMultiplier */
  falloffStartM: number;
  /** 距离衰减倍率（<1 表示远距离减伤） */
  falloffMultiplier: number;
  /** 最大有效射程（米），超出后无法命中 */
  maxRangeM: number;
  /** 弹速（米/秒） */
  bulletSpeedMps: number;
  /** 腰射散布（弧度，越大越散） */
  hipSpread: number;
  /** 瞄射散布（弧度，越大越散） */
  aimSpread: number;
  /** 持枪移动速度惩罚，0.05 = -5% */
  moveSpeedPenalty: number;
  /** 命中敌人后退距离（米） */
  enemyKnockbackM: number;
  /** 霰弹每发弹丸数 */
  pelletCount?: number;
  /** 霰弹单颗弹丸伤害（未设则使用 damage） */
  pelletDamage?: number;
  /** 贯穿多目标（狙击） */
  piercing?: boolean;
  /** 瞬时弹道白线（狙击） */
  tracer?: boolean;
  /** 无限弹药，无需换弹 */
  infiniteAmmo?: boolean;
}

export interface WeaponStats {
  damage: number;
  fireRateMs: number;
  magSize: number;
  reloadMs: number;
  spreadDeg: number;
  bulletSpeed: number;
  pellets?: number;
  range: number;
  ballisticsKey?: string;
  /** 近战常规耐久上限（不填则视为无耐久） */
  meleeMaxDurability?: number;
  /** 是否为一次性可堆叠近战武器（如碎酒瓶） */
  disposable?: boolean;
}

export interface ItemDefinition {
  id: string;
  name: string;
  shortName: string;
  category: ItemCategory;
  rarity: ItemRarity;
  /** Grid footprint in Tarkov-style inventory */
  gridW: number;
  gridH: number;
  weightKg: number;
  baseValue: number;
  maxStack: number;
  icon?: string;
  description: string;
  equipSlot?: EquipSlot;
  rigVisual?: RigVisualConfig;
  armorBonus?: number;
  armorLevel?: GearTier; // 1..6
  ammoLevel?: GearTier;  // 1..6
  ammoCaliber?: AmmoCaliber;
  repairTier?: GearTier; // 1..6
  repairStock?: number;
  bagCols?: number;
  bagRows?: number;
  weaponStats?: WeaponStats;
  healAmount?: number;
}

export type ContainerKind =
  | 'trash_bag'
  | 'parcel_box'
  | 'locker_cabinet'
  | 'military_crate'
  | 'high_tier_safe';

export interface InventoryItem {
  uid: string;
  defId: string;
  quantity: number;
  currentAmmo?: number;
  /** Runtime durability for helmets/body armors */
  durability?: number;
  maxDurability?: number;
  /** 武器个体独立改装升级状态（仅武器实例有效，随武器带入战局或阵亡掉落） */
  weaponUpgrade?: WeaponUpgradeState;
  /** 武器个体随机词条列表（随武器带入战局、撤离带出或阵亡掉落） */
  weaponAffixes?: WeaponAffixInstance[];
  /** 头盔/防弹衣个体随机词条列表（随护甲带入战局、撤离带出或阵亡掉落） */
  armorAffixes?: WeaponAffixInstance[];
  /** Position in stash, safeBox, backpack, or 6x6 container grid */
  gridX?: number;
  gridY?: number;
  /** Whether item is rotated 90 degrees (swaps gridW & gridH) */
  rotated?: boolean;
  /** Progressive Delta-Force style container reveal state */
  revealed?: boolean;
}

export interface LootContainerData {
  id: string;
  kind: ContainerKind;
  name: string;
  searched: boolean;
  items: InventoryItem[];
}

export interface MinimapPing {
  x: number;
  y: number;
  kind: 'player' | 'extract' | 'shot' | 'boss';
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  armorLevel: number;
  ammoLevel: number;
  ammoName: string;
  stamina: number;
  maxStamina: number;
  weaponName: string;
  usingKnife: boolean;
  weaponHolstered?: boolean;
  ammoInMag: number;
  magSize: number;
  reserveAmmo: number;
  isReloading: boolean;
  portalAction?: string;
  interactPrompt: string | null;
  extractProgress: number;
  isExtracting: boolean;
  extractSecondsLeft: number;
  playerX: number;
  playerY: number;
  worldW: number;
  worldH: number;
  extractZones: { x: number; y: number; label: string }[];
  shotPings: { x: number; y: number }[];
  buildings?: { x: number; y: number; w: number; h: number }[];
  /** 全境封锁威胁雷达：附近交火/逼近敌人的方向角（弧度） */
  threatAngles?: number[];
  /** 当前处于警戒/追击状态的附近敌人数量 */
  alertEnemyCount?: number;
}

export interface RaidSummary {
  status: 'extracted' | 'kia';
  durationSec: number;
  kills: number;
  lootCount: number;
  totalValue: number;
  rareLootCount: number;
}
