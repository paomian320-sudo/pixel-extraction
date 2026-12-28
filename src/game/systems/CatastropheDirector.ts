import {
  validateCatastropheDefinition,
  type CatastropheCondition,
  type CatastropheDefinition,
  type CatastropheEffect,
  type CatastropheSpawnEntry,
  type CatastropheSpawnWaveEffect,
  type CatastropheTriggerItem,
} from '@/data/catastrophe';
import type { PlacedSpawn } from '@/data/mapCatalog';

export interface CatastropheCallbacks {
  spawn(spawn: PlacedSpawn, triggerId: string): string | undefined;
  setGate(gateId: string, open: boolean): void;
  setShop(consoleId: string, enabled: boolean): void;
  setObjective(stageName: string | undefined, objective: string): void;
  victory(): void;
}

export interface CatastropheSnapshot {
  stageName: string;
  objective: string;
  timers: Record<string, number>;
  remaining: number;
  victory: boolean;
  debug: string;
}

interface WaveState {
  effect: CatastropheSpawnWaveEffect;
  triggerId: string;
  active: boolean;
  spawned: number;
  alive: Set<string>;
  nextSpawnAt: number;
  rrIndex: number;
}

interface TriggerRuntime {
  def: CatastropheTriggerItem;
  enabled: boolean;
  firedOnce: boolean;
  activatedAtMs: number;
  justActivated: boolean;
  hasSpawnedWave: boolean;
  wavesCleared: boolean;
}

/** AoE2 风格纯数据触发器运行器（支持条件组合、权重刷怪池、循环与激活/禁用）。 */
export class CatastropheDirector {
  private readonly triggers = new Map<string, TriggerRuntime>();
  private readonly waves: WaveState[] = [];
  private readonly enemyToWave = new Map<string, WaveState>();
  private readonly timers = new Map<string, number>();
  private readonly pendingConsoleIds = new Set<string>();
  private stageName: string;
  private objective: string;
  private elapsedMs = 0;
  private started = false;
  private won = false;

  constructor(private readonly definition: CatastropheDefinition, private readonly callbacks: CatastropheCallbacks) {
    validateCatastropheDefinition(definition);
    this.stageName = definition.initialStageName;
    this.objective = definition.initialObjective;
    for (const def of definition.triggers) {
      this.triggers.set(def.id, {
        def,
        enabled: def.enabled,
        firedOnce: false,
        activatedAtMs: 0,
        justActivated: def.enabled,
        hasSpawnedWave: false,
        wavesCleared: false,
      });
    }
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    for (const gate of this.definition.gates) {
      this.callbacks.setGate(gate.id, gate.initiallyOpen);
    }
    for (const c of this.definition.consoles) {
      if (c.shop) this.callbacks.setShop(c.id, false);
    }
    this.callbacks.setObjective(this.stageName, this.objective);
    this.evaluateTriggers();
  }

  interact(consoleId: string): void {
    if (!this.started || this.won) return;
    if (!this.definition.consoles.some((c) => c.id === consoleId)) return;
    this.pendingConsoleIds.add(consoleId);
    this.evaluateTriggers();
    this.pendingConsoleIds.delete(consoleId);
  }

  enemyDefeated(token: string): void {
    const wave = this.enemyToWave.get(token);
    if (!wave) return;
    this.enemyToWave.delete(token);
    wave.alive.delete(token);
    this.updateWaveClearFlags();
    if (!this.won) this.evaluateTriggers();
  }

  update(deltaMs: number, player?: { x: number; y: number }): void {
    if (!this.started || this.won || !Number.isFinite(deltaMs) || deltaMs < 0) return;
    this.elapsedMs += deltaMs;

    // 1. 先检查计时器到期
    const finishedTimers = new Set<string>();
    for (const [timerId, deadline] of this.timers) {
      if (deadline <= this.elapsedMs) {
        this.timers.delete(timerId);
        finishedTimers.add(timerId);
      }
    }

    // 2. 评估触发器（包含刚到期计时器与玩家所在区域）
    this.evaluateTriggers(player, finishedTimers);

    // 3. 推进活跃刷怪波次
    for (const wave of this.waves) {
      if (this.won || !wave.active) continue;
      const ef = wave.effect;
      if (wave.nextSpawnAt > this.elapsedMs || wave.alive.size >= ef.maxAlive) continue;
      const pool = this.resolvePool(ef);
      if (pool.length === 0 || ef.points.length === 0) {
        wave.active = false;
        continue;
      }
      const chosen = this.pickWeighted(pool);
      const pt =
        ef.pickMode === 'random'
          ? ef.points[Math.floor(Math.random() * ef.points.length)]
          : ef.points[wave.rrIndex % ef.points.length];
      wave.rrIndex += 1;

      const spawnData: PlacedSpawn = {
        id: `${wave.triggerId}_${wave.spawned}`,
        kind: chosen.kind,
        x: pt.x,
        y: pt.y,
        level: chosen.level,
        hpOverride: chosen.hpOverride,
        armorDurabilityOverride: chosen.armorOverride,
        damageOverride: chosen.damageOverride,
        scaleOverride: chosen.scaleOverride,
        affixes: chosen.affixes ?? [],
      };
      const token = this.callbacks.spawn(spawnData, wave.triggerId);
      wave.nextSpawnAt = this.elapsedMs + ef.intervalMs;
      if (token === undefined) continue;
      wave.spawned += 1;
      wave.alive.add(token);
      this.enemyToWave.set(token, wave);
      if (ef.count > 0 && wave.spawned >= ef.count) {
        wave.active = false;
      }
    }

    this.updateWaveClearFlags();
  }

  private resolvePool(ef: CatastropheSpawnWaveEffect): CatastropheSpawnEntry[] {
    if (ef.presetId) {
      const preset = this.definition.spawnPresets.find((p) => p.id === ef.presetId);
      if (preset && preset.pool.length > 0) return preset.pool;
    }
    return ef.pool;
  }

  private pickWeighted(pool: CatastropheSpawnEntry[]): CatastropheSpawnEntry {
    const total = pool.reduce((sum, entry) => sum + Math.max(0, Number(entry.weight) || 0), 0);
    if (total <= 0) return pool[0];
    let roll = Math.random() * total;
    for (const entry of pool) {
      roll -= Math.max(0, Number(entry.weight) || 0);
      if (roll <= 0) return entry;
    }
    return pool[pool.length - 1];
  }

  private updateWaveClearFlags(): void {
    for (const [tid, rt] of this.triggers) {
      if (!rt.hasSpawnedWave || rt.wavesCleared) continue;
      const myWaves = this.waves.filter((w) => w.triggerId === tid);
      if (myWaves.length > 0 && myWaves.every((w) => !w.active && w.alive.size === 0)) {
        rt.wavesCleared = true;
      }
    }
  }

  private evaluateTriggers(player?: { x: number; y: number }, finishedTimers?: Set<string>): void {
    for (const rt of this.triggers.values()) {
      if (this.won || !rt.enabled) continue;
      if (!rt.def.loop && rt.firedOnce) continue;
      const conds = rt.def.conditions;
      if (conds.length === 0) continue;

      const matched =
        rt.def.matchMode === 'any'
          ? conds.some((c) => this.checkCondition(rt, c, player, finishedTimers))
          : conds.every((c) => this.checkCondition(rt, c, player, finishedTimers));

      rt.justActivated = false;
      if (!matched) continue;

      rt.firedOnce = true;
      rt.activatedAtMs = this.elapsedMs;
      if (!rt.def.loop) {
        rt.enabled = false;
      }
      for (const effect of rt.def.effects) {
        this.executeEffect(rt, effect);
        if (this.won) break;
      }
    }
  }

  private checkCondition(
    rt: TriggerRuntime,
    cond: CatastropheCondition,
    player?: { x: number; y: number },
    finishedTimers?: Set<string>
  ): boolean {
    switch (cond.type) {
      case 'on_activate':
        return rt.justActivated;
      case 'region_enter':
        if (!player) return false;
        return (
          player.x >= cond.rect.x &&
          player.x <= cond.rect.x + cond.rect.w &&
          player.y >= cond.rect.y &&
          player.y <= cond.rect.y + cond.rect.h
        );
      case 'console_interact':
        return this.pendingConsoleIds.has(cond.consoleId);
      case 'wave_cleared': {
        const target = this.triggers.get(cond.triggerId);
        return Boolean(target && target.hasSpawnedWave && target.wavesCleared);
      }
      case 'timer_done':
        return Boolean(finishedTimers?.has(cond.timerId));
      case 'elapsed_sec':
        return this.elapsedMs - rt.activatedAtMs >= Math.max(0, cond.seconds) * 1000;
      default:
        return false;
    }
  }

  private executeEffect(rt: TriggerRuntime, ef: CatastropheEffect): void {
    switch (ef.type) {
      case 'spawn_wave':
        rt.hasSpawnedWave = true;
        rt.wavesCleared = false;
        this.waves.push({
          effect: ef,
          triggerId: rt.def.id,
          active: true,
          spawned: 0,
          alive: new Set(),
          nextSpawnAt: this.elapsedMs,
          rrIndex: 0,
        });
        break;
      case 'stop_wave':
        for (const wave of this.waves) {
          if (!ef.triggerId || wave.triggerId === ef.triggerId) {
            wave.active = false;
          }
        }
        this.updateWaveClearFlags();
        break;
      case 'open_gate':
        this.callbacks.setGate(ef.gateId, true);
        break;
      case 'close_gate':
        this.callbacks.setGate(ef.gateId, false);
        break;
      case 'enable_shop':
        this.callbacks.setShop(ef.consoleId, ef.enabled);
        break;
      case 'activate_trigger': {
        const target = this.triggers.get(ef.triggerId);
        if (target) {
          target.enabled = true;
          target.firedOnce = false;
          target.activatedAtMs = this.elapsedMs;
          target.justActivated = true;
        }
        break;
      }
      case 'deactivate_trigger': {
        const target = this.triggers.get(ef.triggerId);
        if (target) target.enabled = false;
        break;
      }
      case 'start_timer':
        this.timers.set(ef.timerId, this.elapsedMs + ef.durationMs);
        break;
      case 'set_objective':
        if (ef.stageName) this.stageName = ef.stageName;
        this.objective = ef.objective;
        this.callbacks.setObjective(ef.stageName, ef.objective);
        break;
      case 'victory':
        this.won = true;
        this.timers.clear();
        for (const wave of this.waves) wave.active = false;
        this.callbacks.victory();
        break;
    }
  }

  getSnapshot(): CatastropheSnapshot {
    const remaining = this.waves
      .filter((w) => w.active || w.alive.size > 0)
      .reduce((sum, w) => sum + w.alive.size + (w.active && w.effect.count > 0 ? Math.max(0, w.effect.count - w.spawned) : 0), 0);
    const activeCount = Array.from(this.triggers.values()).filter((t) => t.enabled).length;
    return {
      stageName: this.stageName,
      objective: this.objective,
      timers: Object.fromEntries(Array.from(this.timers, ([id, deadline]) => [id, Math.max(0, deadline - this.elapsedMs)])),
      remaining,
      victory: this.won,
      debug: `触发器启用 ${activeCount} / 活跃波次 ${this.waves.filter((w) => w.active).length}`,
    };
  }
}
