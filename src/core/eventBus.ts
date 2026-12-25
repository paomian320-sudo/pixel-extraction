import type {
  EquipmentLoadout,
  HudSnapshot,
  LootContainerData,
  RaidSummary,
} from '@/data/types';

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

export interface GameEvents {
  'hud:update': HudSnapshot;
  'crosshair:update': CrosshairUpdatePayload;
  'loot:open': LootContainerData;
  'loot:close': undefined;
  'inventory:toggle': boolean;
  'player:use-med': { uid: string; healAmount: number };
  'player:loadout-change': EquipmentLoadout;
  'player:ammo-change': { ammoLevel: number; ammoName: string; reserveAmmo: number };
  'player:quick-med': { defId: string };
  'player:consume-ammo': { amount: number; callback: (loaded: number) => void };
  'player:armor-sync': { headCurrent: number; bodyCurrent: number };
  'raid:end': RaidSummary;
  'raid:log': { text: string; tone?: 'info' | 'warn' | 'loot' | 'danger' };
  'combat:log': Omit<CombatLogEntry, 'id'>;
  'target:update': TargetEnemyInfo | null;
  'raid:ready': undefined;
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
