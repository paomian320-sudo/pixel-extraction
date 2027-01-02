import type {
  EquipmentLoadout,
  HudSnapshot,
  InventoryItem,
  LootContainerData,
  RaidSummary,
} from '@/data/types';
import type { WardrobeSelection } from '@/data/wardrobe';

export interface CrosshairUpdatePayload {
  visible: boolean;
  screenX: number;
  screenY: number;
  isAiming: boolean;
  targetSize?: number;
}

export interface CombatLogEntry {
  id: number;
  side: 'player' | 'enemy' | 'env';
  actor: string;
  weapon?: string;
  bulletTier?: number; // 1..6 用于品质色高亮
  target: string;
  penetrated?: boolean;
  armorDamage?: number;
  healthDamage?: number;
  tags?: string[]; // 如 ['弹丸升级', '双发扳机', '流血', '破甲', '击杀', '油桶']
}

export interface TargetEnemyInfo {
  name: string;
  level: number;
  avatarSrc: string;
  isSheet?: boolean;
  tint?: string;
  affixes: { label: string; color: string }[];
  armorLevel: number;
  armor: number;
  maxArmor: number;
  hp: number;
  maxHp: number;
}

export interface OperatorSkillsHudState {
  operatorId: string;
  operatorName: string;
  avatarSrc: string;
  passiveActive: boolean;
  passiveLabel: string;
  tacticalKey?: string;
  tacticalName?: string;
  tacticalCdLeftMs: number;
  tacticalCdTotalMs: number;
  tacticalActiveLeftMs: number;
  ultimateKey?: string;
  ultimateName?: string;
  ultimateCdLeftMs: number;
  ultimateCdTotalMs: number;
  ultimateActiveLeftMs: number;
}

export interface CatastropheHudState {
  stageName: string;
  objective: string;
  points: number;
  remaining: number;
  secondsLeft: number | null;
  shopOpen: boolean;
  upgradeLevel: number;
  upgradeCost: number;
  ammoCost: number;
  canUpgrade: boolean;
  canBuyAmmo: boolean;
  debug?: string;
}

export interface GameEvents {
  'hud:update': HudSnapshot;
  'catastrophe:update': CatastropheHudState | null;
  'catastrophe:purchase': 'ammo' | 'upgrade' | 'close';
  'crosshair:update': CrosshairUpdatePayload;
  'loot:open': LootContainerData;
  'loot:close': undefined;
  'inventory:toggle': boolean;
  'player:use-med': { uid: string; healAmount: number };
  'player:drop-item': { item: InventoryItem };
  'player:loadout-change': EquipmentLoadout;
  'player:ammo-change': { ammoLevel: number; ammoName: string; reserveAmmo: number };
  'player:quick-med': { defId: string };
  'player:consume-ammo': { amount: number; callback: (loaded: number) => void };
  'player:armor-sync': { headCurrent: number; bodyCurrent: number };
  'raid:end': RaidSummary;
  'raid:log': { text: string; tone?: 'info' | 'warn' | 'loot' | 'danger' };
  'combat:log': Omit<CombatLogEntry, 'id'>;
  'target:update': TargetEnemyInfo | null;
  'operator:skills-update': OperatorSkillsHudState | null;
  'raid:ready': undefined;
  'touch:move': { x: number; y: number; sprint: boolean };
  'touch:aim': { angle: number | null; active: boolean; firing: boolean };
  'touch:ads': boolean;
  'touch:action': {
    type: 'reload' | 'pickup' | 'interact' | 'weapon' | 'knife' | 'holster' | 'med_ifak' | 'med_bandage' | 'skill_q' | 'skill_x';
  };
  'mp:raid-start': undefined;
  'mp:container-take': { containerId: string; itemUid: string };
  'hideout:ready': undefined;
  'hideout:map-ready': undefined;
  'hideout:prompt': { interact: string; pickup: string };
  'hideout:open-station': { stationId: string };
  'hideout:paused': boolean;
  'hideout:loadout-updated': {
    loadout: EquipmentLoadout;
    ammoLevel: number;
    ammoName: string;
    operatorId: string;
  };
  'hideout:wardrobe-updated': WardrobeSelection;
  'hideout:world-labels': {
    id: string;
    text: string;
    pickupName?: string;
    x: number;
    y: number;
    kind: 'prompt' | 'station';
    active?: boolean;
    alpha?: number;
  }[];
  'raid:world-labels': {
    id: string;
    text: string;
    pickupName?: string;
    x: number;
    y: number;
    color: string;
    kind: 'enemy' | 'prompt';
  }[];
  'hideout:shoot': {
    code: string;
    hostId: number;
    userId: number;
    x: number;
    y: number;
    angle: number;
    speed: number;
    weaponId: string | null;
    durationMs: number;
  };
  'hideout:toast': string;
  'hideout:melee-test': boolean;
  'hideout:melee-test-step': number;
  'hideout:range-hud': {
    weaponName: string;
    usingKnife: boolean;
    ammoInMag: number;
    magSize: number;
    isReloading: boolean;
    lastHitText: string | null;
  };
  'mp:container-take-ok': { containerId: string; item: InventoryItem };
  'mp:container-take-denied': { containerId: string; itemUid: string };
  'mp:exit-raid': undefined;
}

type Handler<T> = (payload: T) => void;

class TypedEventBus {
  private listeners = new Map<keyof GameEvents, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(event: K, handler: Handler<GameEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as Handler<never>);
    return () => this.off(event, handler);
  }

  off<K extends keyof GameEvents>(event: K, handler: Handler<GameEvents[K]>): void {
    this.listeners.get(event)?.delete(handler as Handler<never>);
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    this.listeners.get(event)?.forEach((fn) => (fn as Handler<GameEvents[K]>)(payload));
  }
}

export const eventBus = new TypedEventBus();
