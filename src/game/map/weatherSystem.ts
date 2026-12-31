import Phaser from 'phaser';
import { WindSwayPipeline } from '@/game/map/windSwayPipeline';

export type WeatherId = 'clear' | 'rain' | 'storm' | 'fog' | 'snow';

export interface WeatherPreset {
  id: WeatherId;
  label: string;
  tintHex: number;
  tintAlpha: number;
  /** 室内时的色罩倍率（走进帐篷/屋檐下自动弱化） */
  indoorTintScale: number;
  rainCount: number;
  rainSpeedY: number;
  rainSlopeX: number; // vx / vy
  rainLength: number;
  rainColor: number;
  rainAlpha: number;
  splashCount: number;
  snowCount: number;
  fogAlpha: number;
  lightning: boolean;
}

export const WEATHER_ORDER: WeatherId[] = ['clear', 'rain', 'storm', 'fog', 'snow'];

export const WEATHER_PRESETS: Record<WeatherId, WeatherPreset> = {
  clear: {
    id: 'clear',
    label: '晴天 · 视野清晰',
    tintHex: 0x000000,
    tintAlpha: 0,
    indoorTintScale: 0,
    rainCount: 0,
    rainSpeedY: 0,
    rainSlopeX: 0,
    rainLength: 0,
    rainColor: 0xffffff,
    rainAlpha: 0,
    splashCount: 0,
    snowCount: 0,
    fogAlpha: 0,
    lightning: false,
  },
  rain: {
    id: 'rain',
    label: '降雨 · 细雨蒙蒙',
    tintHex: 0x182b40,
    tintAlpha: 0.14,
    indoorTintScale: 0.45,
    rainCount: 115,
    rainSpeedY: 560,
    rainSlopeX: -0.22,
    rainLength: 14,
    rainColor: 0xbfdcf7,
    rainAlpha: 0.56,
    splashCount: 22,
    snowCount: 0,
    fogAlpha: 0.08,
    lightning: false,
  },
  storm: {
    id: 'storm',
    label: '雷暴 · 疾风骤雨',
    tintHex: 0x091424,
    tintAlpha: 0.38,
    indoorTintScale: 0.48,
    rainCount: 270,
    rainSpeedY: 780,
    rainSlopeX: -0.36,
    rainLength: 23,
    rainColor: 0xe3f1ff,
    rainAlpha: 0.82,
    splashCount: 52,
    snowCount: 0,
    fogAlpha: 0.24,
    lightning: true,
  },
  fog: {
    id: 'fog',
    label: '浓雾 · 雾霭弥漫',
    tintHex: 0xc8d7e2,
    tintAlpha: 0.15,
    indoorTintScale: 0.3,
    rainCount: 0,
    rainSpeedY: 0,
    rainSlopeX: 0,
    rainLength: 0,
    rainColor: 0xffffff,
    rainAlpha: 0,
    splashCount: 0,
    snowCount: 0,
    fogAlpha: 0.46,
    lightning: false,
  },
  snow: {
    id: 'snow',
    label: '飘雪 · 银装素裹',
    tintHex: 0xa6c4df,
    tintAlpha: 0.17,
    indoorTintScale: 0.32,
    rainCount: 0,
    rainSpeedY: 0,
    rainSlopeX: 0,
    rainLength: 0,
    rainColor: 0xffffff,
    rainAlpha: 0,
    splashCount: 0,
    snowCount: 190,
    fogAlpha: 0.18,
    lightning: false,
  },
};

export function getNextWeather(current: WeatherId): WeatherId {
  const idx = WEATHER_ORDER.indexOf(current);
  return WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
}

export interface WindConfig {
  /** 树冠最大水平偏移像素（按纹理原像素量化，晴天 1px、雨雪 2px、雷暴 3~4px） */
  maxShiftPx: number;
  /** 主波摆动速度 */
  speed: number;
  /** 阵风叠加像素 */
  gustPx: number;
}

export const WEATHER_WIND: Record<WeatherId, WindConfig> = {
  clear: { maxShiftPx: 0.9, speed: 1.5, gustPx: 0.35 },
  fog: { maxShiftPx: 0.3, speed: 0.7, gustPx: 0.1 },
  rain: { maxShiftPx: 1.65, speed: 2.35, gustPx: 0.55 },
  snow: { maxShiftPx: 1.25, speed: 1.65, gustPx: 0.45 },
  storm: { maxShiftPx: 2.9, speed: 3.7, gustPx: 1.1 },
};

export interface FoliageSwayEntry {
  image: Phaser.GameObjects.Image;
  phase: number;
  strength: number;
  baseScaleX: number;
  baseScaleY: number;
}

const FOLIAGE_LAYER_RE = /树林|植被|植物|foliage|tree|flora/i;
const FOLIAGE_NAME_RE = /tree|bush|flower|grass|plant|pine|shrub|树|花|草|灌木/i;

/** 判断 Tiled 物件是否应随风摇摆（显式 wind 属性优先，其次按图层/名称匹配） */
export function isFoliageObject(
  layerName: string,
  name: string,
  properties?: { name: string; value: unknown }[]
): boolean {
  const windProp = properties?.find((p) => p.name.toLowerCase() === 'wind');
  if (typeof windProp?.value === 'boolean') return windProp.value;
  if (FOLIAGE_LAYER_RE.test(layerName)) return true;
  if (name && FOLIAGE_NAME_RE.test(name)) return true;
  return false;
}

/** 读取 Tiled 物件可选的 windStrength 倍率（默认 1） */
export function getWindStrength(properties?: { name: string; value: unknown }[]): number {
  const prop = properties?.find((p) => p.name.toLowerCase() === 'windstrength');
  if (typeof prop?.value === 'number' && Number.isFinite(prop.value)) {
    return Math.max(0, Math.min(3, prop.value));
  }
  return 1;
}

interface DropParticle {
  u: number; // 0..1 归一化视口坐标
  v: number;
  speedMul: number;
  lenMul: number;
  alphaMul: number;
}

interface SplashParticle {
  u: number;
  v: number;
  age: number; // 0..1
  life: number; // seconds
}

interface SnowParticle {
  u: number;
  v: number;
  size: number; // 1..3 px
  speedY: number;
  swayPhase: number;
  swaySpeed: number;
  swayAmp: number;
  alphaMul: number;
}

function createFogTexture(scene: Phaser.Scene, key: string): void {
  if (scene.textures.exists(key)) return;
  const w = 320;
  const h = 180;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, w, h);
  // 用多层柔和椭圆叠加生成可横向无缝循环的像素风雾带（加厚层次，静帧也能清晰看出浓雾感）
  const puffs = [
    { x: 40, y: 46, rx: 84, ry: 42, a: 0.54 },
    { x: 150, y: 36, rx: 98, ry: 46, a: 0.46 },
    { x: 265, y: 62, rx: 90, ry: 44, a: 0.52 },
    { x: 95, y: 124, rx: 108, ry: 50, a: 0.56 },
    { x: 225, y: 132, rx: 96, ry: 46, a: 0.5 },
    { x: 315, y: 116, rx: 78, ry: 38, a: 0.44 },
    { x: 185, y: 88, rx: 88, ry: 36, a: 0.34 },
  ];
  for (const p of puffs) {
    for (const ox of [0, -w, w]) {
      const grad = ctx.createRadialGradient(p.x + ox, p.y, 4, p.x + ox, p.y, p.rx);
      grad.addColorStop(0, `rgba(226, 236, 244, ${p.a})`);
      grad.addColorStop(0.58, `rgba(206, 222, 234, ${p.a * 0.58})`);
      grad.addColorStop(1, 'rgba(206, 222, 234, 0)');
      ctx.save();
      ctx.translate(p.x + ox, p.y);
      ctx.scale(1, p.ry / p.rx);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, p.rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  tex.refresh();
}

/**
 * 纯视觉天气系统：晴 / 降雨 / 雷暴 / 浓雾 / 飘雪
 * - 完全基于 screen-space (scrollFactor=0)，自动适配整数/小数 zoom 与窗口尺寸变化
 * - 走进帐篷或屋顶下时平滑弱化（outdoorFactor 1.0 → 0.16）
 */
export class WeatherController {
  private readonly scene: Phaser.Scene;
  private weatherId: WeatherId = 'clear';
  private outdoorFactor = 1; // 1 = 户外, 0.16 = 室内弱化
  private readonly tintRect: Phaser.GameObjects.Rectangle;
  private readonly flashRect: Phaser.GameObjects.Rectangle;
  private readonly fogLayerA: Phaser.GameObjects.TileSprite;
  private readonly fogLayerB: Phaser.GameObjects.TileSprite;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private toastText?: Phaser.GameObjects.Text;

  private drops: DropParticle[] = [];
  private splashes: SplashParticle[] = [];
  private flakes: SnowParticle[] = [];

  private timeSec = 0;
  private windMaxShiftPx = WEATHER_WIND.clear.maxShiftPx;
  private windSpeed = WEATHER_WIND.clear.speed;
  private windGustPx = WEATHER_WIND.clear.gustPx;
  private windPhaseSec = 0;
  private lightningTimer = 5.2;
  private flashAlpha = 0;
  private flashDecay = 2.8;
  private secondaryFlashAt = -1;

  // 环境雨声 / 雷声（Web Audio 合成，进帐篷自动低通滤波变闷）
  private audioCtx: AudioContext | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainStarted = false;
  private readonly unlockAudio = () => this.ensureAudio();

  private readonly onResize = () => this.layout();

  constructor(scene: Phaser.Scene, initial: WeatherId = 'clear') {
    this.scene = scene;
    const fogKey = '__weather_fog_tile';
    createFogTexture(scene, fogKey);

    this.tintRect = scene.add
      .rectangle(0, 0, 100, 100, 0x000000, 0)
      .setScrollFactor(0)
      .setDepth(9980);

    this.fogLayerA = scene.add
      .tileSprite(0, 0, 100, 100, fogKey)
      .setScrollFactor(0)
      .setAlpha(0)
      .setDepth(9981);

    this.fogLayerB = scene.add
      .tileSprite(0, 0, 100, 100, fogKey)
      .setScrollFactor(0)
      .setAlpha(0)
      .setDepth(9982);

    this.gfx = scene.add.graphics().setScrollFactor(0).setDepth(9983);

    this.flashRect = scene.add
      .rectangle(0, 0, 100, 100, 0xdcecff, 0)
      .setScrollFactor(0)
      .setDepth(9984);

    this.seedParticles();
    this.setWeather(initial, false);
    this.layout();

    scene.scale.on('resize', this.onResize);
    scene.input.once('pointerdown', this.unlockAudio);
    scene.input.keyboard?.once('keydown', this.unlockAudio);
  }

  getWeather(): WeatherId {
    return this.weatherId;
  }

  setFoliageTargets(_targets: FoliageSwayEntry[]): void {
    // 方案 B 已由共享 WebGL WindSwayPipeline 自动驱动，保留此方法兼容调用方
  }

  cycleWeather(showToast = true): WeatherId {
    const next = getNextWeather(this.weatherId);
    this.setWeather(next, showToast);
    return next;
  }

  setWeather(id: WeatherId, showToast = true): void {
    this.weatherId = WEATHER_PRESETS[id] ? id : 'clear';
    const preset = WEATHER_PRESETS[this.weatherId];
    this.tintRect.setFillStyle(preset.tintHex, preset.tintAlpha * this.outdoorFactor);
    if (!preset.lightning) {
      this.flashAlpha = 0;
      this.secondaryFlashAt = -1;
      this.flashRect.setAlpha(0);
    } else {
      // 刚切到雷暴时尽快闪一次，方便玩家立刻感受到氛围
      this.lightningTimer = 1.6;
    }

    if (this.weatherId === 'clear') {
      this.gfx.clear();
      this.fogLayerA.setAlpha(0);
      this.fogLayerB.setAlpha(0);
      this.tintRect.setAlpha(0);
    }

    if (showToast) {
      this.showToast(`天气：${preset.label}（F9 切换）`);
    }
  }

  /** 每帧调用，传入玩家是否位于室内（如帐篷内、屋顶下） */
  update(deltaMs: number, isIndoors: boolean): void {
    const dt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    this.timeSec += dt;

    // 进屋/出屋平滑过渡
    const targetOutdoor = isIndoors ? 0.16 : 1;
    const lerp = Math.min(1, dt * 6);
    this.outdoorFactor += (targetOutdoor - this.outdoorFactor) * lerp;

    // 风速参数随天气平滑过渡，驱动全局 WindSwayPipeline（方案 B：树根死锁 + 树冠水平像素风摆）
    const targetWind = WEATHER_WIND[this.weatherId];
    const wLerp = Math.min(1, dt * 2.5);
    this.windMaxShiftPx += (targetWind.maxShiftPx - this.windMaxShiftPx) * wLerp;
    this.windSpeed += (targetWind.speed - this.windSpeed) * wLerp;
    this.windGustPx += (targetWind.gustPx - this.windGustPx) * wLerp;
    this.windPhaseSec += dt * this.windSpeed;

    const gustWave = Math.sin(this.timeSec * 0.55) * 0.5 + 0.5;
    WindSwayPipeline.phaseTime = this.windPhaseSec;
    WindSwayPipeline.maxShiftPx = this.windMaxShiftPx + this.windGustPx * gustWave;

    const preset = WEATHER_PRESETS[this.weatherId];
    this.layout();

    if (this.weatherId === 'clear') {
      this.gfx.clear();
      this.fogLayerA.setAlpha(0);
      this.fogLayerB.setAlpha(0);
      this.tintRect.setAlpha(0);
      this.flashRect.setAlpha(0);
      return;
    }

    const cam = this.scene.cameras.main;
    const zoom = cam.zoom || 1;
    const vw = Math.max(1, this.scene.scale.width);
    const vh = Math.max(1, this.scene.scale.height);
    const dw = vw / zoom + 8;
    const dh = vh / zoom + 8;
    const left = vw / 2 - dw / 2;
    const top = vh / 2 - dh / 2;

    // 环境色调：户外 100%，室内按 preset.indoorTintScale 柔化
    const tintScale = THREE_STEP_MIX(preset.indoorTintScale, 1, (this.outdoorFactor - 0.16) / 0.84);
    this.tintRect.setFillStyle(preset.tintHex, preset.tintAlpha * tintScale);

    // 雾带缓慢滚动
    if (preset.fogAlpha > 0) {
      const fogA = preset.fogAlpha * this.outdoorFactor;
      this.fogLayerA.setAlpha(fogA);
      this.fogLayerB.setAlpha(fogA * 0.72);
      this.fogLayerA.tilePositionX += dt * (this.weatherId === 'fog' ? 18 : 28);
      this.fogLayerB.tilePositionX -= dt * (this.weatherId === 'fog' ? 11 : 18);
      this.fogLayerB.tilePositionY = Math.sin(this.timeSec * 0.35) * 6;
    } else {
      this.fogLayerA.setAlpha(0);
      this.fogLayerB.setAlpha(0);
    }

    // 雷暴闪电
    if (preset.lightning) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.flashAlpha = 0.44 * (0.45 + 0.55 * this.outdoorFactor);
        this.flashDecay = 2.6;
        this.secondaryFlashAt = this.timeSec + 0.14;
        this.lightningTimer = 4.2 + Math.random() * 4.5;
        this.playThunder(isIndoors);
      }
      if (this.secondaryFlashAt > 0 && this.timeSec >= this.secondaryFlashAt) {
        this.flashAlpha = Math.max(this.flashAlpha, 0.28 * (0.45 + 0.55 * this.outdoorFactor));
        this.flashDecay = 3.6;
        this.secondaryFlashAt = -1;
      }
      if (this.flashAlpha > 0.005) {
        this.flashAlpha = Math.max(0, this.flashAlpha - dt * this.flashDecay);
        this.flashRect.setAlpha(this.flashAlpha);
      } else {
        this.flashRect.setAlpha(0);
      }
    } else {
      this.flashRect.setAlpha(0);
    }

    this.updateRainAudio(isIndoors);

    // 绘制雨丝 / 地面水花 / 飘雪
    const g = this.gfx;
    g.clear();

    if (preset.rainCount > 0) {
      const activeDrops = Math.max(
        10,
        Math.round(preset.rainCount * (0.18 + 0.82 * this.outdoorFactor))
      );
      const dropAlphaBase = preset.rainAlpha * (0.28 + 0.72 * this.outdoorFactor);
      const slopeX = preset.rainSlopeX;
      for (let i = 0; i < preset.rainCount; i++) {
        const d = this.drops[i];
        const vy = (preset.rainSpeedY * d.speedMul) / Math.max(120, vh);
        const vx = vy * slopeX * (vh / Math.max(120, vw));
        d.v += vy * dt;
        d.u += vx * dt;
        if (d.v > 1.06) {
          d.v = -0.06;
          d.u = Math.random() * 1.25 - 0.1;
        }
        if (d.u < -0.12) d.u += 1.24;
        if (i >= activeDrops) continue;

        const x1 = left + d.u * dw;
        const y1 = top + d.v * dh;
        const len = (preset.rainLength * d.lenMul) / zoom;
        const x2 = x1 + len * slopeX;
        const y2 = y1 + len;
        g.lineStyle(Math.max(1, 1.35 / zoom), preset.rainColor, dropAlphaBase * d.alphaMul);
        g.lineBetween(x1, y1, x2, y2);
      }
    }

    if (preset.splashCount > 0) {
      const activeSplashes = Math.round(preset.splashCount * this.outdoorFactor);
      for (let i = 0; i < preset.splashCount; i++) {
        const s = this.splashes[i];
        s.age += dt / s.life;
        if (s.age >= 1) {
          s.age = 0;
          s.u = Math.random();
          s.v = Math.random();
          s.life = 0.24 + Math.random() * 0.22;
        }
        if (i >= activeSplashes) continue;
        const sx = left + s.u * dw;
        const sy = top + s.v * dh;
        const r = (1.5 + s.age * 5.2) / zoom;
        const alpha = (1 - s.age) * 0.42 * this.outdoorFactor;
        g.lineStyle(Math.max(0.8, 1 / zoom), 0xdbeeff, alpha);
        g.strokeEllipse(sx, sy, r * 2.1, r * 0.9);
      }
    }

    if (preset.snowCount > 0) {
      const activeFlakes = Math.max(
        14,
        Math.round(preset.snowCount * (0.18 + 0.82 * this.outdoorFactor))
      );
      const alphaBase = 0.94 * (0.28 + 0.72 * this.outdoorFactor);
      for (let i = 0; i < preset.snowCount; i++) {
        const f = this.flakes[i];
        f.v += (f.speedY / Math.max(120, vh)) * dt;
        f.u += (Math.sin(this.timeSec * f.swaySpeed + f.swayPhase) * f.swayAmp) * dt;
        if (f.v > 1.04) {
          f.v = -0.04;
          f.u = Math.random();
        }
        if (f.u < -0.04) f.u += 1.08;
        if (f.u > 1.04) f.u -= 1.08;
        if (i >= activeFlakes) continue;

        const fx = left + f.u * dw;
        const fy = top + f.v * dh;
        const px = Math.max(1.2, (f.size * 1.1) / zoom);
        g.fillStyle(0xf1f7ff, alphaBase * f.alphaMul);
        g.fillRect(fx, fy, px, px);
      }
    }
  }

  private layout(): void {
    const vw = Math.max(1, this.scene.scale.width);
    const vh = Math.max(1, this.scene.scale.height);
    const zoom = this.scene.cameras.main.zoom || 1;
    const dw = vw / zoom + 8;
    const dh = vh / zoom + 8;
    const cx = vw / 2;
    const cy = vh / 2;

    this.tintRect.setPosition(cx, cy).setSize(dw, dh);
    this.flashRect.setPosition(cx, cy).setSize(dw, dh);
    this.fogLayerA.setPosition(cx, cy).setSize(dw, dh).setTileScale(dw / 320, dh / 180);
    this.fogLayerB.setPosition(cx, cy).setSize(dw, dh).setTileScale(dw / 260, dh / 150);
  }

  private seedParticles(): void {
    this.drops = Array.from({ length: 280 }, () => ({
      u: Math.random() * 1.2 - 0.1,
      v: Math.random(),
      speedMul: 0.78 + Math.random() * 0.45,
      lenMul: 0.72 + Math.random() * 0.58,
      alphaMul: 0.5 + Math.random() * 0.5,
    }));

    this.splashes = Array.from({ length: 56 }, () => ({
      u: Math.random(),
      v: Math.random(),
      age: Math.random(),
      life: 0.24 + Math.random() * 0.22,
    }));

    this.flakes = Array.from({ length: 200 }, () => ({
      u: Math.random(),
      v: Math.random(),
      size: Math.random() < 0.45 ? 2.6 : Math.random() < 0.82 ? 3.8 : 5,
      speedY: 30 + Math.random() * 48,
      swayPhase: Math.random() * Math.PI * 2,
      swaySpeed: 0.8 + Math.random() * 1.4,
      swayAmp: 0.012 + Math.random() * 0.022,
      alphaMul: 0.52 + Math.random() * 0.48,
    }));
  }

  private showToast(text: string): void {
    if (this.toastText) {
      this.toastText.destroy();
      this.toastText = undefined;
    }
    const vw = Math.max(1, this.scene.scale.width);
    const vh = Math.max(1, this.scene.scale.height);
    const zoom = this.scene.cameras.main.zoom || 1;
    const cx = vw / 2;
    const cy = vh / 2 - (vh / zoom) * 0.38;

    this.toastText = this.scene.add
      .text(cx, cy, text, {
        fontFamily: 'monospace',
        fontSize: `${Math.round(13 / Math.max(0.75, Math.min(1.25, zoom * 0.7)))}px`,
        color: '#f5f1e6',
        backgroundColor: '#141b17e6',
        padding: { x: 10, y: 5 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(9996);

    const ref = this.toastText;
    this.scene.tweens.add({
      targets: ref,
      alpha: 0,
      delay: 1400,
      duration: 420,
      onComplete: () => {
        ref.destroy();
        if (this.toastText === ref) this.toastText = undefined;
      },
    });
  }

  private ensureAudio(): void {
    if (this.rainStarted || typeof window === 'undefined') return;
    const AudioCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    try {
      const ctx = new AudioCtor();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.08 * white) / 1.08;
        lastOut = data[i];
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1800;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      this.audioCtx = ctx;
      this.rainFilter = filter;
      this.rainGain = gain;
      this.rainStarted = true;
    } catch {
      // 忽略不支持 Web Audio 的环境
    }
  }

  private updateRainAudio(isIndoors: boolean): void {
    if (!this.audioCtx || !this.rainGain || !this.rainFilter) return;
    const targetGain =
      this.weatherId === 'storm'
        ? isIndoors
          ? 0.05
          : 0.12
        : this.weatherId === 'rain'
        ? isIndoors
          ? 0.032
          : 0.075
        : 0;
    const targetFreq = isIndoors ? 520 : this.weatherId === 'storm' ? 2100 : 1550;
    const t = this.audioCtx.currentTime;
    this.rainGain.gain.setTargetAtTime(targetGain, t, 0.25);
    this.rainFilter.frequency.setTargetAtTime(targetFreq, t, 0.25);
  }

  private playThunder(isIndoors: boolean): void {
    if (!this.audioCtx || this.audioCtx.state !== 'running') return;
    const ctx = this.audioCtx;
    const delay = 0.28 + Math.random() * 0.45;
    const startAt = ctx.currentTime + delay;
    const dur = 1.6;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.04 * w) / 1.04;
      d[i] = last * 3.0;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = isIndoors ? 180 : 320;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, startAt);
    gain.gain.exponentialRampToValueAtTime(isIndoors ? 0.09 : 0.18, startAt + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startAt);
    src.stop(startAt + dur + 0.05);
  }

  destroy(): void {
    this.scene.scale.off('resize', this.onResize);
    this.scene.input.off('pointerdown', this.unlockAudio);
    this.scene.input.keyboard?.off('keydown', this.unlockAudio);
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.rainGain = null;
      this.rainFilter = null;
      this.rainStarted = false;
    }
    this.tintRect.destroy();
    this.flashRect.destroy();
    this.fogLayerA.destroy();
    this.fogLayerB.destroy();
    this.gfx.destroy();
    if (this.toastText) {
      this.toastText.destroy();
      this.toastText = undefined;
    }
  }
}

function THREE_STEP_MIX(a: number, b: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return a + (b - a) * clamped;
}
