import Phaser from 'phaser';
import { eventBus } from '@/core/eventBus';
import type { MapDocument, PlacedSpawn } from '@/data/mapCatalog';
import type { CatastropheDefinition } from '@/data/catastrophe';
import { CatastropheDirector } from './CatastropheDirector';

interface WorldHooks {
  spawn: (spawn: PlacedSpawn) => string | undefined;
  rebuildPaths: () => void;
  victory: () => void;
  hasWeapon: () => boolean;
  addAmmo: (amount: number) => void;
  isMpFollower?: () => boolean;
  sendInteract?: (consoleId: string) => void;
}

export interface CatastropheSyncState {
  stageName: string;
  objective: string;
  remaining: number;
  secondsLeft: number | null;
  gates: Record<string, boolean>;
  shops: string[];
  victory: boolean;
}

/** 将关卡事件接到地图碰撞、交互台和局内积分。 */
export class CatastropheWorld {
  private director: CatastropheDirector;
  private definition: CatastropheDefinition;
  private gates = new Map<string, Phaser.GameObjects.Rectangle>();
  private gateOpenStates = new Map<string, boolean>();
  private shops = new Set<string>();
  private lastSyncedStageName = '';
  private remoteVictoryTriggered = false;
  private consoleLabels = new Map<string, Phaser.GameObjects.Text>();
  private pickups: { x: number; y: number; value: number; image: Phaser.GameObjects.Container }[] = [];
  private points = 200;
  private upgradeLevel = 0;
  private openShopId: string | null = null;
  private elapsedHud = 0;

  constructor(
    private scene: Phaser.Scene,
    doc: MapDocument,
    private player: { x: number; y: number },
    obstacles: Phaser.Physics.Arcade.StaticGroup,
    private hooks: WorldHooks
  ) {
    this.definition = doc.catastrophe!;
    for (const gate of this.definition.gates) {
      const rectangle = scene.add.rectangle(gate.x + gate.w / 2, gate.y + gate.h / 2, gate.w, gate.h, 0xd88735, 0.85)
        .setStrokeStyle(3, 0xffd480).setDepth(gate.y + gate.h);
      rectangle.setData('isAirWall', true);
      scene.physics.add.existing(rectangle, true);
      obstacles.add(rectangle);
      this.gates.set(gate.id, rectangle);
      this.setGate(gate.id, gate.initiallyOpen);
    }
    for (const console of this.definition.consoles) {
      const color = console.shop ? 0x48cbb5 : 0xf4b34b;
      scene.add.rectangle(console.x, console.y, 38, 50, 0x1d2933).setStrokeStyle(3, color).setDepth(console.y);
      scene.add.rectangle(console.x, console.y - 8, 24, 16, color, 0.85).setDepth(console.y + 1);
      const label = scene.add.text(console.x, console.y - 43, console.name, {
        fontFamily: 'sans-serif', fontSize: '14px', color: console.shop ? '#75e4d0' : '#ffd480',
        backgroundColor: '#0b1019dd', padding: { x: 6, y: 4 },
      }).setOrigin(0.5).setDepth(console.y + 2);
      this.consoleLabels.set(console.id, label);
    }
    this.director = new CatastropheDirector(this.definition, {
      spawn: (spawn) => this.hooks.spawn(spawn),
      setGate: (id, open) => this.setGate(id, open),
      setShop: (id, enabled) => {
        if (enabled) this.shops.add(id);
        else this.shops.delete(id);
        const console = this.definition.consoles.find((entry) => entry.id === id);
        this.consoleLabels.get(id)?.setText(`${console?.name ?? id}${enabled ? ' · 可购买' : ' · 未开放'}`);
        if (!enabled && this.openShopId === id) this.openShopId = null;
      },
      setObjective: (stageName, objective) => {
        eventBus.emit('raid:log', { text: `${stageName ? `${stageName} · ` : ''}${objective}`, tone: 'info' });
      },
      victory: () => this.hooks.victory(),
    });
  }

  start(): void {
    this.director.start();
    this.syncHud();
  }

  get shopOpen(): boolean {
    return this.openShopId !== null;
  }

  get damageMultiplier(): number {
    return 1 + this.upgradeLevel * 0.2;
  }

  private setGate(id: string, open: boolean): void {
    const gate = this.gates.get(id);
    if (!gate) return;
    if (this.gateOpenStates.get(id) === open) return;
    this.gateOpenStates.set(id, open);
    gate.setVisible(!open).setActive(!open);
    (gate.body as Phaser.Physics.Arcade.StaticBody).enable = !open;
    this.hooks.rebuildPaths();
  }

  getSyncState(): CatastropheSyncState {
    const snapshot = this.director.getSnapshot();
    const timers = Object.values(snapshot.timers).filter((value) => value > 0);
    const gates: Record<string, boolean> = {};
    for (const [gid, open] of this.gateOpenStates) gates[gid] = open;
    return {
      stageName: snapshot.stageName,
      objective: snapshot.objective,
      remaining: snapshot.remaining,
      secondsLeft: timers.length ? Math.ceil(Math.max(...timers) / 1000) : null,
      gates,
      shops: Array.from(this.shops),
      victory: snapshot.victory,
    };
  }

  applySyncState(state: CatastropheSyncState): void {
    for (const [gid, open] of Object.entries(state.gates || {})) {
      this.setGate(gid, Boolean(open));
    }
    const nextShops = new Set(Array.isArray(state.shops) ? state.shops : []);
    for (const c of this.definition.consoles) {
      if (!c.shop) continue;
      const enabled = nextShops.has(c.id);
      if (enabled) this.shops.add(c.id);
      else this.shops.delete(c.id);
      this.consoleLabels.get(c.id)?.setText(`${c.name}${enabled ? ' · 可购买' : ' · 未开放'}`);
      if (!enabled && this.openShopId === c.id) this.openShopId = null;
    }
    if (state.stageName && state.stageName !== this.lastSyncedStageName) {
      this.lastSyncedStageName = state.stageName;
      eventBus.emit('raid:log', { text: `${state.stageName} · ${state.objective}`, tone: 'info' });
    }
    const upgradeCost = 300 * (this.upgradeLevel + 1);
    const hasWeapon = this.hooks.hasWeapon();
    eventBus.emit('catastrophe:update', {
      stageName: state.stageName,
      objective: state.objective,
      points: this.points,
      remaining: state.remaining,
      secondsLeft: state.secondsLeft,
      shopOpen: this.shopOpen,
      upgradeLevel: this.upgradeLevel,
      upgradeCost,
      ammoCost: 100,
      canUpgrade: hasWeapon && this.upgradeLevel < 5 && this.points >= upgradeCost,
      canBuyAmmo: hasWeapon && this.points >= 100,
      debug: 'MP SYNC',
    });
    if (state.victory && !this.remoteVictoryTriggered) {
      this.remoteVictoryTriggered = true;
      this.hooks.victory();
    }
  }

  interactById(consoleId: string): void {
    this.director.interact(consoleId);
    this.syncHud();
  }

  private nearestConsole() {
    return this.definition.consoles
      .filter((console) => Math.hypot(console.x - this.player.x, console.y - this.player.y) <= console.radius)
      .sort((a, b) => Math.hypot(a.x - this.player.x, a.y - this.player.y) - Math.hypot(b.x - this.player.x, b.y - this.player.y))[0];
  }

  get prompt(): string | null {
    const console = this.nearestConsole();
    if (!console) return null;
    if (console.shop) return this.shops.has(console.id) ? `[E] ${console.name}` : `${console.name} · 完成阶段后开放`;
    return `[E] ${console.name}`;
  }

  interact(): boolean {
    const console = this.nearestConsole();
    if (!console) return false;
    if (this.hooks.isMpFollower?.()) {
      this.hooks.sendInteract?.(console.id);
    } else {
      this.director.interact(console.id);
    }
    if (console.shop) {
      if (this.shops.has(console.id)) this.openShopId = console.id;
    }
    this.syncHud();
    return true;
  }

  purchase(action: 'ammo' | 'upgrade' | 'close'): void {
    if (action === 'close') {
      this.openShopId = null;
      this.syncHud();
      return;
    }
    const console = this.definition.consoles.find((entry) => entry.id === this.openShopId);
    if (!console || !this.shops.has(console.id) || Math.hypot(console.x - this.player.x, console.y - this.player.y) > console.radius) return;
    if (!this.hooks.hasWeapon()) return;
    const cost = action === 'ammo' ? 100 : 300 * (this.upgradeLevel + 1);
    if (this.points < cost || (action === 'upgrade' && this.upgradeLevel >= 5)) return;
    if (action === 'ammo') this.hooks.addAmmo(120);
    else this.upgradeLevel += 1;
    this.points -= cost;
    this.syncHud();
  }

  enemyRemoved(token: string | undefined, x: number, y: number, value = 0): void {
    if (token) this.director.enemyDefeated(token);
    if (value <= 0) return;
    const diamond = this.scene.add.rectangle(0, 0, 13, 13, 0xf2c557).setRotation(Math.PI / 4);
    const label = this.scene.add.text(0, -20, `+${value}`, { fontSize: '12px', color: '#ffe298', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5);
    const image = this.scene.add.container(x, y, [diamond, label]).setDepth(y + 4);
    this.pickups.push({ x, y, value, image });
  }

  update(delta: number): void {
    const isFollower = Boolean(this.hooks.isMpFollower?.());
    if (!isFollower) {
      this.director.update(delta, this.player);
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pickup = this.pickups[i];
      if (Math.hypot(this.player.x - pickup.x, this.player.y - pickup.y) > 105) continue;
      this.points += pickup.value;
      pickup.image.destroy();
      this.pickups.splice(i, 1);
    }
    if (!isFollower) {
      this.elapsedHud += delta;
      if (this.elapsedHud >= 100) {
        this.elapsedHud = 0;
        this.syncHud();
      }
    }
  }

  private syncHud(): void {
    const snapshot = this.director.getSnapshot();
    const timers = Object.values(snapshot.timers).filter((value) => value > 0);
    const upgradeCost = 300 * (this.upgradeLevel + 1);
    const hasWeapon = this.hooks.hasWeapon();
    eventBus.emit('catastrophe:update', {
      stageName: snapshot.stageName, objective: snapshot.objective, points: this.points,
      remaining: snapshot.remaining,
      secondsLeft: timers.length ? Math.ceil(Math.max(...timers) / 1000) : null,
      shopOpen: this.shopOpen, upgradeLevel: this.upgradeLevel, upgradeCost, ammoCost: 100,
      canUpgrade: hasWeapon && this.upgradeLevel < 5 && this.points >= upgradeCost,
      canBuyAmmo: hasWeapon && this.points >= 100,
      debug: snapshot.debug,
    });
  }
}
