import Phaser from 'phaser';

export const WIND_SWAY_PIPELINE_KEY = 'WindSwayPipeline';
/** 植被独立贴图左右预留的透明留白（防止树冠水平风摆被裁切） */
export const WIND_SWAY_PAD_X = 6;

const WIND_SWAY_FRAG = `
#define SHADER_NAME WIND_SWAY_FS
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform sampler2D uMainSampler;
uniform float uTime;
uniform float uMaxShiftPx;
uniform float uTexW;
uniform float uPhase;
uniform float uObjStrength;

varying vec2 outTexCoord;
varying float outTintEffect;
varying vec4 outTint;

void main ()
{
    vec2 uv = outTexCoord;
    // 底部树根/树干 (uv.y -> 1.0) 绝对锁定为 0；越靠近树冠顶部 (uv.y -> 0.0) 偏移越明显
    float h = clamp(1.0 - uv.y, 0.0, 1.0);
    float topWeight = pow(h, 1.55);

    // 主风波 + 错落细节涟漪（避免整棵树机械平移）
    float wave = sin(uTime + uPhase + h * 2.1)
               + 0.35 * sin(uTime * 1.9 + uPhase * 1.7 + h * 4.4);
    // 量化为整数像素，保持硬朗像素风不发糊
    float shiftPx = floor(wave * uMaxShiftPx * uObjStrength * topWeight + 0.5);
    vec2 shiftedUv = vec2(uv.x - shiftPx / max(1.0, uTexW), uv.y);

    vec4 texture = (shiftedUv.x < 0.0 || shiftedUv.x > 1.0)
        ? vec4(0.0)
        : texture2D(uMainSampler, shiftedUv);

    vec4 texel = vec4(outTint.bgr * outTint.a, outTint.a);
    vec4 color = texture * texel;
    if (outTintEffect == 1.0)
    {
        color.rgb = mix(texture.rgb, outTint.bgr * outTint.a, texture.a);
    }
    else if (outTintEffect == 2.0)
    {
        color = texel;
    }
    gl_FragColor = color;
}
`;

export interface WindSwayGameObject extends Phaser.GameObjects.Image {
  __windPhase?: number;
  __windStrength?: number;
  __windTexW?: number;
}

/**
 * 方案 B：像素风底部锁定 WebGL 水平风摆管线（全局共享单份 Shader）
 * - 树根/树干 100% 钉死在地面不动
 * - 树冠随高度渐进水平偏移，按贴图像素宽度量化取整不发糊
 * - 自动兼容 Canvas 模式（非 WebGL 环境静默跳过）
 */
export class WindSwayPipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
  static phaseTime = 0;
  static maxShiftPx = 1.0;

  private lastPhase = -9999;
  private lastStrength = -1;
  private lastTexW = -1;

  constructor(game: Phaser.Game) {
    super({
      game,
      fragShader: WIND_SWAY_FRAG,
    });
  }

  onBind(gameObject?: Phaser.GameObjects.GameObject): void {
    super.onBind(gameObject);
    this.set1f('uTime', WindSwayPipeline.phaseTime);
    this.set1f('uMaxShiftPx', WindSwayPipeline.maxShiftPx);
    this.applyObjectUniforms(gameObject);
  }

  private applyObjectUniforms(gameObject?: Phaser.GameObjects.GameObject): void {
    const obj = gameObject as WindSwayGameObject | undefined;
    const phase = obj?.__windPhase ?? 0;
    const strength = obj?.__windStrength ?? 1;
    const texW = obj?.__windTexW ?? 140;

    if (
      this.vertexCount > 0 &&
      (phase !== this.lastPhase || strength !== this.lastStrength || texW !== this.lastTexW)
    ) {
      this.flush();
    }

    this.lastPhase = phase;
    this.lastStrength = strength;
    this.lastTexW = texW;
    this.set1f('uPhase', phase);
    this.set1f('uObjStrength', strength);
    this.set1f('uTexW', texW);
  }

  override batchSprite(
    gameObject: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite,
    camera: Phaser.Cameras.Scene2D.Camera,
    parentTransformMatrix?: Phaser.GameObjects.Components.TransformMatrix
  ): void {
    this.set1f('uTime', WindSwayPipeline.phaseTime);
    this.set1f('uMaxShiftPx', WindSwayPipeline.maxShiftPx);
    this.applyObjectUniforms(gameObject);
    super.batchSprite(gameObject, camera, parentTransformMatrix);
  }
}

/** 在 WebGL 渲染器中确保只注册一次共享的 WindSwayPipeline */
export function ensureWindSwayPipeline(scene: Phaser.Scene): boolean {
  const renderer = scene.game.renderer;
  if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) {
    return false;
  }
  const pipelines = renderer.pipelines;
  if (!pipelines.has(WIND_SWAY_PIPELINE_KEY)) {
    pipelines.add(WIND_SWAY_PIPELINE_KEY, new WindSwayPipeline(scene.game));
  }
  return true;
}

/** 生成带左右透明留白的植被贴图 Canvas，避免风摆时树冠边缘被裁切 */
export function padCanvasForWind(src: HTMLCanvasElement, padX = WIND_SWAY_PAD_X): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = src.width + padX * 2;
  out.height = src.height;
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, padX, 0);
  }
  return out;
}
