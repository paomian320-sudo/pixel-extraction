import Phaser from 'phaser';
import { eventBus } from '@/core/eventBus';
import {
  TIME_OF_DAY_PRESETS,
  getNextTimeOfDay,
  type TimeOfDayId,
} from '@/game/map/timeOfDay';
import type { WeatherId } from '@/game/map/weatherSystem';
import type { RawTiledMap } from '@/game/map/tiledLoader';

export interface WorldLightDef {
  id?: string;
  x: number;
  y: number;
  /** 十六进制颜色值，如 0xffd27d */
  color?: number;
  /** 光照半径（世界像素） */
  radius?: number;
  /** 亮度 0..1 */
  intensity?: number;
  /** 是否模拟火焰/灯笼轻微闪烁 */
  flicker?: boolean;
  /** 是否为室内灯（true 时在揭顶进屋后点亮） */
  indoor?: boolean;
  /** 是否为篝火（上升橙色火星） */
  ember?: boolean;
}

interface ActiveLight {
  id?: string;
  enabled: boolean;
  def: Required<Omit<WorldLightDef, 'id'>>;
  glow: Phaser.GameObjects.Image;
  phase: number;
  moths: { angle: number; speed: number; radius: number; phase: number }[];
}

function parseColorHex(raw: unknown, fallback = 0xffcf78): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const s = raw.trim().replace(/^#/, '');
    // Tiled color properties may be #AARRGGBB or #RRGGBB
    const hex = s.length === 8 ? s.slice(2) : s;
    const n = Number.parseInt(hex, 16);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

/** 从 Tiled 地图可选的 `lights` 对象层解析灯光点位 */
export function extractTiledLights(raw: RawTiledMap): WorldLightDef[] {
  const out: WorldLightDef[] = [];
  for (const layer of raw.layers ?? []) {
    if (layer.type !== 'objectgroup' || layer.visible === false || !Array.isArray(layer.objects)) {
      continue;
    }
    const ln = layer.name.trim().toLowerCase();
    if (ln !== 'lights' && ln !== '灯光' && ln !== '光照') continue;
    for (const o of layer.objects) {
      if (o.visible === false) continue;
      const props = o.properties ?? [];
      const getProp = (name: string) => props.find((p) => p.name.toLowerCase() === name.toLowerCase())?.value;
      const r = getProp('radius');
      const inten = getProp('intensity');
      const fl = getProp('flicker');
      const ind = getProp('indoor');
      out.push({
        id: String(o.id),
        x: o.x + (o.width ? o.width / 2 : 0),
        y: o.y + (o.height ? o.height / 2 : 0),
        color: parseColorHex(getProp('color'), 0xffcf78),
        radius: typeof r === 'number' && Number.isFinite(r) ? r : 115,
        intensity: typeof inten === 'number' && Number.isFinite(inten) ? inten : 0.85,
        flicker: typeof fl === 'boolean' ? fl : false,
        indoor: typeof ind === 'boolean' ? ind : false,
      });
    }
  }
  return out;
}

function ensureGlowTextures(scene: Phaser.Scene): {
  maskKey: string;
  glowKey: string;
  coneKey: string;
} {
  const maskKey = '__light_mask_brush';
  const glowKey = '__light_add_glow';
  const coneKey = '__light_cone_brush';

  if (!scene.textures.exists(maskKey)) {
    const tex = scene.textures.createCanvas(maskKey, 128, 128);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.72)');
      grad.addColorStop(0.8, 'rgba(255,255,255,0.22)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
      tex.refresh();
    }
  }

  if (!scene.textures.exists(glowKey)) {
    const tex = scene.textures.createCanvas(glowKey, 128, 128);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,248,220,0.95)');
      grad.addColorStop(0.32, 'rgba(255,212,130,0.52)');
      grad.addColorStop(0.7, 'rgba(255,176,82,0.16)');
      grad.addColorStop(1, 'rgba(255,160,60,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
      tex.refresh();
    }
  }

  if (!scene.textures.exists(coneKey)) {
    const w = 220;
    const h = 140;
    const tex = scene.textures.createCanvas(coneKey, w, h);
    if (tex) {
      const ctx = tex.getContext();
      ctx.clearRect(0, 0, w, h);
      const grad = ctx.createRadialGradient(8, h / 2, 4, 8, h / 2, w - 12);
      grad.addColorStop(0, 'rgba(255,255,255,0.98)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(4, h / 2);
      ctx.arc(4, h / 2, w - 10, -0.36, 0.36);
      ctx.closePath();
      ctx.fill();
      tex.refresh();
    }
  }

  return { maskKey, glowKey, coneKey };
}

/**
 * 动态光影与时段控制器：
 * - 支持早/中/黄昏/夜晚 (F8 实时切换)
 * - 夜晚/雷暴使用 RenderTexture 暗夜遮罩 + 灯光/手电挖洞（擦透暗色）+ 暖色 ADD 光晕
 * - 支持路灯/帐篷灯/室内灯与火焰呼吸闪烁
 */
export class LightingController {
  private readonly scene: Phaser.Scene;
  private readonly worldW: number;
  private readonly worldH: number;
  private readonly maskKey: string;
  private readonly glowKey: string;
  private readonly coneKey: string;

  private timeOfDay: TimeOfDayId = 'noon';
  private lights: ActiveLight[] = [];
  private maskTex: Phaser.GameObjects.RenderTexture;
  private maskBrush: Phaser.GameObjects.Image;
  private coneBrush: Phaser.GameObjects.Image;
  private coneGlow: Phaser.GameObjects.Image;
  private flashlightOn = false;
  private muzzleFlashUntil = 0;
  private muzzleFlashX = 0;
  private muzzleFlashY = 0;
  private muzzleFlashR = 95;
  private timeTintRect: Phaser.GameObjects.Rectangle;
  private toastText?: Phaser.GameObjects.Text;
  private timeSec = 0;
  private lastMaskAlpha = -1;

  // 环境氛围微粒：晴天飘落树叶 + 黄昏/夜晚萤火虫 + 篝火火星
  private ambGfx: Phaser.GameObjects.Graphics;
  private fireflies: { x: number; y: number; vx: number; vy: number; phase: number; r: number }[] = [];
  private leaves: { x: number; y: number; vx: number; vy: number; phase: number; color: number }[] = [];
  private embers: { x: number; y: number; vx: number; vy: number; age: number; life: number }[] = [];

  private readonly onResize = () => this.layoutTint();

  constructor(scene: Phaser.Scene, worldW: number, worldH: number, initial: TimeOfDayId = 'noon') {
    this.scene = scene;
    this.worldW = worldW;
    this.worldH = worldH;

    const keys = ensureGlowTextures(scene);
    this.maskKey = keys.maskKey;
    this.glowKey = keys.glowKey;
    this.coneKey = keys.coneKey;

    this.timeTintRect = scene.add
      .rectangle(0, 0, 100, 100, 0x000000, 0)
      .setScrollFactor(0)
      .setDepth(9965);

    // 夜晚挖洞遮罩层（半分辨率渲染纹理，性能轻、边缘自然柔和）
    this.maskTex = scene.add
      .renderTexture(0, 0, worldW, worldH)
      .setOrigin(0, 0)
      .setDepth(9968)
      .setVisible(false);

    this.maskBrush = scene.make.image({ key: this.maskKey, add: false }).setOrigin(0.5);
    this.coneBrush = scene.make.image({ key: this.coneKey, add: false }).setOrigin(0.03, 0.5);
    this.coneGlow = scene.add
      .image(0, 0, this.coneKey)
      .setOrigin(0.03, 0.5)
      .setTint(0xfff1c9)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(9971)
      .setVisible(false);

    this.ambGfx = scene.add.graphics().setDepth(9972);
    this.seedAmbientParticles();

    this.setTimeOfDay(initial, false);
    this.layoutTint();
    scene.scale.on('resize', this.onResize);
  }

  getTimeOfDay(): TimeOfDayId {
    return this.timeOfDay;
  }

  cycleTimeOfDay(showToast = true): TimeOfDayId {
    const next = getNextTimeOfDay(this.timeOfDay);
    this.setTimeOfDay(next, showToast);
    return next;
  }

  setTimeOfDay(id: TimeOfDayId, showToast = true): void {
    this.timeOfDay = TIME_OF_DAY_PRESETS[id] ? id : 'noon';
    const preset = TIME_OF_DAY_PRESETS[this.timeOfDay];
    this.layoutTint();
    this.timeTintRect.setFillStyle(preset.tintHex, preset.tintAlpha);
    if (showToast) {
      this.showToast(`时段：${preset.label}（F8 切换）`);
    }
  }

  toggleFlashlight(showToast = true): boolean {
    this.flashlightOn = !this.flashlightOn;
    if (showToast) {
      this.showToast(`战术手电：${this.flashlightOn ? '开启' : '关闭'}（L 切换）`);
    }
    return this.flashlightOn;
  }

  triggerMuzzleFlash(x: number, y: number, radius = 98): void {
    this.muzzleFlashX = x;
    this.muzzleFlashY = y;
    this.muzzleFlashR = radius;
    this.muzzleFlashUntil = this.timeSec + 0.065;
  }

  /** 动态更新指定 ID 灯光的位置（例如玩家提起/放下露营提灯） */
  updateLightPosition(id: string, x: number, y: number): void {
    for (const l of this.lights) {
      if (l.id === id) {
        l.def.x = x;
        l.def.y = y;
        l.glow.setPosition(x, y);
        break;
      }
    }
  }

  /** 动态开关指定 ID 的灯光与粒子（如点燃/熄灭篝火） */
  setLightEnabled(id: string, enabled: boolean): void {
    for (const l of this.lights) {
      if (l.id === id) {
        l.enabled = enabled;
        if (!enabled) l.glow.setAlpha(0);
        break;
      }
    }
  }

  /** 动态新增一盏光源（例如丢到地面的提灯） */
  addLight(d: WorldLightDef): void {
    if (d.id) this.removeLight(d.id);
    const full: Required<Omit<WorldLightDef, 'id'>> = {
      x: d.x,
      y: d.y,
      color: d.color ?? 0xffc460,
      radius: d.radius ?? 118,
      intensity: d.intensity ?? 0.9,
      flicker: d.flicker ?? true,
      indoor: d.indoor ?? false,
      ember: d.ember ?? false,
    };
    const glow = this.scene.add
      .image(full.x, full.y, this.glowKey)
      .setTint(full.color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(full.radius * 2.05, full.radius * 2.05)
      .setAlpha(0)
      .setDepth(9970);
    this.lights.push({
      id: d.id,
      enabled: true,
      def: full,
      glow,
      phase: full.x * 0.01,
      moths: [],
    });
  }

  /** 动态移除指定 ID 光源（例如收起丢弃的提灯） */
  removeLight(id: string): void {
    const idx = this.lights.findIndex((l) => l.id === id);
    if (idx !== -1) {
      this.lights[idx].glow.destroy();
      this.lights.splice(idx, 1);
    }
  }

  notify(text: string): void {
    this.showToast(text);
  }

  setLights(defs: WorldLightDef[]): void {
    for (const l of this.lights) {
      l.glow.destroy();
    }
    this.lights = defs.map((d, idx) => {
      const full: Required<Omit<WorldLightDef, 'id'>> = {
        x: d.x,
        y: d.y,
        color: d.color ?? 0xffcf78,
        radius: d.radius ?? 120,
        intensity: d.intensity ?? 0.85,
        flicker: d.flicker ?? false,
        indoor: d.indoor ?? false,
        ember: d.ember ?? false,
      };
      const glow = this.scene.add
        .image(full.x, full.y, this.glowKey)
        .setTint(full.color)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(full.radius * 2.05, full.radius * 2.05)
        .setAlpha(0)
        .setDepth(9970);
      const moths =
        !full.indoor && !full.ember
          ? Array.from({ length: 2 + (idx % 2) }, (_, mi) => ({
              angle: Math.random() * Math.PI * 2,
              speed: (mi % 2 === 0 ? 1 : -1) * (1.8 + Math.random() * 1.4),
              radius: 10 + Math.random() * 14,
              phase: Math.random() * Math.PI * 2,
            }))
          : [];
      return {
        id: d.id,
        enabled: true,
        def: full,
        glow,
        phase: idx * 1.37 + full.x * 0.01,
        moths,
      };
    });
  }

  update(
    deltaMs: number,
    playerX: number,
    playerY: number,
    isIndoors: boolean,
    weather: WeatherId,
    aimAngle = 0
  ): void {
    const dt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    this.timeSec += dt;
    this.layoutTint();

    // 计算当前环境黑暗度（夜晚最暗，黄昏微暗，雷暴略暗，中午明亮）
    let darkness = 0;
    let maskColor = 0x0c1628;
    if (this.timeOfDay === 'night') {
      darkness = 0.66;
      maskColor = 0x081224;
    } else if (this.timeOfDay === 'evening') {
      darkness = 0.24;
      maskColor = 0x2a1816;
    } else if (this.timeOfDay === 'morning') {
      darkness = 0.08;
      maskColor = 0x162436;
    }
    if (weather === 'storm') {
      darkness = Math.min(0.76, darkness + 0.14);
    }

    // 灯光整体开启强度（白天关灯，黄昏柔和，夜晚/雷暴全亮）
    const lampPower =
      this.timeOfDay === 'night'
        ? 1.0
        : this.timeOfDay === 'evening'
        ? 0.72
        : weather === 'storm'
        ? 0.68
        : this.timeOfDay === 'morning'
        ? 0.24
        : 0;

    if (darkness > 0.02) {
      this.maskTex.setVisible(true);
      this.maskTex.clear();
      this.maskTex.fill(maskColor, darkness);

      // 玩家主动战术手电（F 键）：仅开启时朝鼠标方向投射锥形光束
      if (this.flashlightOn) {
        this.coneBrush.setRotation(aimAngle).setDisplaySize(215, 138).setAlpha(0.95);
        this.maskTex.erase(this.coneBrush, playerX, playerY - 10);
        this.coneGlow
          .setPosition(playerX, playerY - 10)
          .setRotation(aimAngle)
          .setDisplaySize(215, 138)
          .setAlpha(this.timeOfDay === 'night' ? 0.28 : 0.16)
          .setVisible(true);
      } else {
        this.coneGlow.setVisible(false);
      }

      // 开枪瞬闪照明（0.065s）
      if (this.timeSec < this.muzzleFlashUntil) {
        this.maskBrush.setDisplaySize(this.muzzleFlashR * 2, this.muzzleFlashR * 2).setAlpha(0.96);
        this.maskTex.erase(this.maskBrush, this.muzzleFlashX, this.muzzleFlashY);
      }

      // 场景灯光挖洞 + 暖光 ADD 光晕（不再给玩家套无来源的圆形光环）
      for (const l of this.lights) {
        if (!l.enabled) {
          l.glow.setAlpha(0);
          continue;
        }
        const indoorOk = !l.def.indoor || isIndoors;
        const flick = l.def.flicker
          ? 0.92 + Math.sin(this.timeSec * 6.4 + l.phase) * 0.055 + Math.sin(this.timeSec * 11.7 + l.phase) * 0.025
          : 0.97 + Math.sin(this.timeSec * 1.4 + l.phase) * 0.03;

        if (indoorOk && lampPower > 0.01) {
          const eraseR = l.def.radius * (l.def.flicker ? flick : 1) * 1.05;
          this.maskBrush.setDisplaySize(eraseR * 2, eraseR * 2).setAlpha(0.95);
          this.maskTex.erase(this.maskBrush, l.def.x, l.def.y);

          l.glow
            .setDisplaySize(l.def.radius * 2.1 * flick, l.def.radius * 2.1 * flick)
            .setAlpha(l.def.intensity * lampPower * (this.timeOfDay === 'night' ? 0.56 : 0.34) * flick);
        } else {
          l.glow.setAlpha(0);
        }
      }
      this.lastMaskAlpha = darkness;
    } else {
      if (this.lastMaskAlpha !== 0) {
        this.maskTex.setVisible(false);
        this.lastMaskAlpha = 0;
      }
      this.coneGlow.setVisible(false);
      for (const l of this.lights) {
        // 室内暖灯在白天走进帐篷时也给一丝温馨微光
        const base = l.enabled && l.def.indoor && isIndoors ? 0.22 * l.def.intensity : 0;
        l.glow.setAlpha(base);
      }
    }

    this.updateAmbientParticles(dt, weather, lampPower);
  }

  private updateAmbientParticles(dt: number, weather: WeatherId, lampPower: number): void {
    const g = this.ambGfx;
    g.clear();

    // 0. 路灯 / 提灯旁绕灯小飞蛾（夜晚/黄昏/雷暴灯亮时出现）
    if (lampPower > 0.25) {
      for (const l of this.lights) {
        if (!l.enabled || l.moths.length === 0) continue;
        for (const m of l.moths) {
          m.angle += m.speed * dt;
          const r = m.radius + Math.sin(this.timeSec * 3.1 + m.phase) * 3;
          const mx = l.def.x + Math.cos(m.angle) * r;
          const my = l.def.y + Math.sin(m.angle) * r * 0.65;
          g.fillStyle(0xfff3c4, 0.72 * lampPower);
          g.fillRect(Math.round(mx), Math.round(my), 2, 1);
        }
      }
    }

    // 0.5 篝火上升橙色火星
    for (const l of this.lights) {
      if (!l.enabled || !l.def.ember) continue;
      if (Math.random() < dt * 7) {
        this.embers.push({
          x: l.def.x + (Math.random() - 0.5) * 14,
          y: l.def.y - 2,
          vx: (Math.random() - 0.5) * 14 + (weather === 'storm' ? 22 : 4),
          vy: -(22 + Math.random() * 26),
          age: 0,
          life: 0.7 + Math.random() * 0.6,
        });
      }
    }
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.age += dt / e.life;
      if (e.age >= 1) {
        this.embers.splice(i, 1);
        continue;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      const a = (1 - e.age) * 0.92;
      g.fillStyle(e.age < 0.45 ? 0xfef08a : 0xf97316, a);
      g.fillRect(Math.round(e.x), Math.round(e.y), 2, 2);
    }

    // 1. 黄昏 / 夜晚萤火虫
    if (this.timeOfDay === 'night' || this.timeOfDay === 'evening') {
      const ffAlphaMul = this.timeOfDay === 'night' ? 1 : 0.55;
      for (const f of this.fireflies) {
        f.x += (f.vx + Math.sin(this.timeSec * 0.9 + f.phase) * 8) * dt;
        f.y += (f.vy + Math.cos(this.timeSec * 1.1 + f.phase) * 6) * dt;
        if (f.x < 10) f.x = this.worldW - 10;
        if (f.x > this.worldW - 10) f.x = 10;
        if (f.y < 10) f.y = this.worldH - 10;
        if (f.y > this.worldH - 10) f.y = 10;
        const pulse = (Math.sin(this.timeSec * 2.8 + f.phase) * 0.5 + 0.5) * ffAlphaMul;
        if (pulse < 0.08) continue;
        g.fillStyle(0xfef08a, pulse * 0.28);
        g.fillCircle(f.x, f.y, f.r * 3.1);
        g.fillStyle(0xfef9c3, pulse * 0.92);
        g.fillRect(Math.round(f.x) - 1, Math.round(f.y) - 1, 2, 2);
      }
    }

    // 2. 晴天 / 阴天飘落像素树叶
    if (weather === 'clear' || weather === 'fog') {
      const windSpeed = weather === 'clear' ? 28 : 10;
      for (const lf of this.leaves) {
        lf.x += (lf.vx + windSpeed) * dt;
        lf.y += (lf.vy + Math.sin(this.timeSec * 2.1 + lf.phase) * 6) * dt;
        if (lf.x > this.worldW + 20) lf.x = -20;
        if (lf.y > this.worldH + 20) {
          lf.y = -20;
          lf.x = Math.random() * this.worldW;
        }
        const rx = Math.round(lf.x);
        const ry = Math.round(lf.y);
        g.fillStyle(lf.color, 0.78);
        g.fillRect(rx, ry, 3, 2);
      }
    }
  }

  private seedAmbientParticles(): void {
    this.fireflies = Array.from({ length: 24 }, () => ({
      x: Math.random() * this.worldW,
      y: Math.random() * this.worldH,
      vx: (Math.random() - 0.5) * 10,
      vy: (Math.random() - 0.5) * 8,
      phase: Math.random() * Math.PI * 2,
      r: 1.8 + Math.random() * 1.4,
    }));

    const leafColors = [0x4f8c54, 0x6ca85b, 0x8dbd62, 0xc99c4d];
    this.leaves = Array.from({ length: 16 }, () => ({
      x: Math.random() * this.worldW,
      y: Math.random() * this.worldH,
      vx: 6 + Math.random() * 14,
      vy: 12 + Math.random() * 16,
      phase: Math.random() * Math.PI * 2,
      color: leafColors[Math.floor(Math.random() * leafColors.length)],
    }));
  }

  private layoutTint(): void {
    const vw = Math.max(1, this.scene.scale.width);
    const vh = Math.max(1, this.scene.scale.height);
    const zoom = this.scene.cameras.main.zoom || 1;
    this.timeTintRect.setPosition(vw / 2, vh / 2).setSize(vw / zoom + 8, vh / zoom + 8);
  }

  private showToast(text: string): void {
    // 改走 HTML DOM 清晰矢量轻提示，彻底消除 pixelArt 采样模糊与大黑框
    eventBus.emit('hideout:toast', text);
  }

  destroy(): void {
    this.scene.scale.off('resize', this.onResize);
    for (const l of this.lights) l.glow.destroy();
    this.lights = [];
    this.maskTex.destroy();
    this.maskBrush.destroy();
    this.coneBrush.destroy();
    this.coneGlow.destroy();
    this.timeTintRect.destroy();
    this.ambGfx.destroy();
    if (this.toastText) {
      this.toastText.destroy();
      this.toastText = undefined;
    }
  }
}
