import { getMeleeWeaponSpec } from '@/data/meleeWeapons';
import Phaser from 'phaser';

export type MeleeSlashKind =
  | 'thrust_high'
  | 'thrust_low'
  | 'chop_down'
  | 'knife_lunge'
  | 'axe_slam'
  | 'axe_spin'
  | 'fan_sweep'
  | 'bottle_swing'
  | 'bottle_jab'
  | 'nail_bat_smash'
  | 'guitar_strum'
  | 'guitar_slap'
  | 'guitar_chord'
  | 'pipe_swing'
  | 'blade_arc_fast'
  | 'hook_reap'
  | 'wood_sweep'
  | 'saw_grind'
  | 'heavy_crush'
  | 'katana_flash'
  | 'shock_ping'
  | 'hatchet_cleave'
  | 'slash_forehand'
  | 'slash_backhand'
  | 'thrust'
  | 'jab_left'
  | 'jab_right';

export interface MeleeComboStep {
  kind: MeleeSlashKind;
  label: string;
  damageMult: number;
  rangeBonus: number;
  /** 命中判定半角（弧度），严格限制在正前方锥形内 */
  halfArcRad: number;
  cooldownMs: number;
  lungePx: number;
  knockbackPx: number;
  hitstopMs: number;
  /** 可选：前摇蓄力延迟（毫秒），到期才触发实际判定与砸地特效 */
  impactDelayMs?: number;
  /** 可选：单段多连击次数（如长矛第三段快速四连刺） */
  multiHits?: number;
  /** 可选：多连击每下间隔（毫秒） */
  multiHitIntervalMs?: number;
  coreColor: number;
  trailColor: number;
  accentColor: number;
}

export const MELEE_COMBO_RESET_MS = 820;

export const MELEE_COMBOS: Record<string, MeleeComboStep[]> = {
  /** 战术匕首：前刺 → 连刺 → 金橙下劈（无圆圈剑花） */
  weapon_knife: [
    {
      kind: 'thrust_high',
      label: '前刺',
      damageMult: 1.0,
      rangeBonus: 6,
      halfArcRad: 0.42,
      cooldownMs: 240,
      lungePx: 7,
      knockbackPx: 10,
      hitstopMs: 0,
      coreColor: 0xffffff,
      trailColor: 0x67e8f9,
      accentColor: 0xbae6fd,
    },
    {
      kind: 'thrust_low',
      label: '连刺',
      damageMult: 1.05,
      rangeBonus: 10,
      halfArcRad: 0.42,
      cooldownMs: 240,
      lungePx: 9,
      knockbackPx: 12,
      hitstopMs: 0,
      coreColor: 0xffffff,
      trailColor: 0x38bdf8,
      accentColor: 0xe0f2fe,
    },
    {
      kind: 'chop_down',
      label: '下劈',
      damageMult: 1.45,
      rangeBonus: 14,
      halfArcRad: 0.55,
      cooldownMs: 420,
      lungePx: 14,
      knockbackPx: 26,
      hitstopMs: 35,
      coreColor: 0xfffbeb,
      trailColor: 0xf3c64f,
      accentColor: 0xfb923c,
    },
  ],
  /** 消防斧：纯重型四段式往下砸击（无刺击，攻击距离明显远于匕首） */
  weapon_fire_axe: [
    {
      kind: 'axe_slam',
      label: '重砸',
      damageMult: 1.0,
      rangeBonus: 34,
      halfArcRad: 0.65,
      cooldownMs: 740,
      lungePx: 14,
      knockbackPx: 42,
      hitstopMs: 65,
      impactDelayMs: 270,
      coreColor: 0xfff7ed,
      trailColor: 0xdc2626,
      accentColor: 0xf97316,
    },
  ],
  /** 绑刀长矛：前刺 → 再刺 → 快速四连刺（每下 1/3 伤害） */
  weapon_m01: [
    {
      kind: 'thrust_high',
      label: '前刺',
      damageMult: 1.0,
      rangeBonus: 48,
      halfArcRad: 0.46,
      cooldownMs: 340,
      lungePx: 10,
      knockbackPx: 18,
      hitstopMs: 12,
      coreColor: 0xf8fafc,
      trailColor: 0x94a3b8,
      accentColor: 0xcbd5e1,
    },
    {
      kind: 'thrust_low',
      label: '再刺',
      damageMult: 1.0,
      rangeBonus: 48,
      halfArcRad: 0.46,
      cooldownMs: 340,
      lungePx: 10,
      knockbackPx: 18,
      hitstopMs: 12,
      coreColor: 0xe0f2fe,
      trailColor: 0x38bdf8,
      accentColor: 0xbae6fd,
    },
    {
      kind: 'thrust_high',
      label: '四连刺',
      damageMult: 1 / 3,
      rangeBonus: 48,
      halfArcRad: 0.5,
      cooldownMs: 560,
      lungePx: 14,
      knockbackPx: 10,
      hitstopMs: 0,
      multiHits: 4,
      multiHitIntervalMs: 75,
      coreColor: 0xffffff,
      trailColor: 0x38bdf8,
      accentColor: 0xe0f2fe,
    },
  ],
  /** 碎酒瓶：第 1 下反手短弧挥砸泼酒 → 第 2 下贴脸狠捅溅玻璃碴 */
  weapon_bottle: [
    {
      kind: 'bottle_swing',
      label: '挥酒砸',
      damageMult: 0.9,
      rangeBonus: 0,
      halfArcRad: 0.78,
      cooldownMs: 320,
      lungePx: 6,
      knockbackPx: 18,
      hitstopMs: 18,
      coreColor: 0xecfdf5,
      trailColor: 0x34d399,
      accentColor: 0xfbbf24,
    },
    {
      kind: 'bottle_jab',
      label: '碎瓶捅',
      damageMult: 1.15,
      rangeBonus: -4,
      halfArcRad: 0.45,
      cooldownMs: 340,
      lungePx: 9,
      knockbackPx: 12,
      hitstopMs: 24,
      coreColor: 0xffffff,
      trailColor: 0x10b981,
      accentColor: 0x6ee7b7,
    },
  ],
  /** 木质钉棒：重型单段抡砸，带地面扬尘；命中 30% 触发铁钉暴击（1.6×伤害+红白十字闪光+2s流血） */
  weapon_m03: [
    {
      kind: 'nail_bat_smash',
      label: '钉砸',
      damageMult: 1.0,
      rangeBonus: 8,
      halfArcRad: 0.72,
      cooldownMs: 480,
      lungePx: 8,
      knockbackPx: 26,
      hitstopMs: 32,
      coreColor: 0xfff7ed,
      trailColor: 0xd97706,
      accentColor: 0xef4444,
    },
  ],
  /** 木吉他：摇滚三连「扫弦 → 横拍 → 重音砸」 */
  weapon_m05: [
    {
      kind: 'guitar_strum',
      label: '扫弦',
      damageMult: 0.9,
      rangeBonus: 24,
      halfArcRad: 0.72,
      cooldownMs: 360,
      lungePx: 6,
      knockbackPx: 20,
      hitstopMs: 14,
      coreColor: 0xfef9c3,
      trailColor: 0xf59e0b,
      accentColor: 0xfde047,
    },
    {
      kind: 'guitar_slap',
      label: '横拍',
      damageMult: 1.0,
      rangeBonus: 24,
      halfArcRad: 0.82,
      cooldownMs: 340,
      lungePx: 8,
      knockbackPx: 26,
      hitstopMs: 18,
      coreColor: 0xfffbeb,
      trailColor: 0xfbbf24,
      accentColor: 0xf59e0b,
    },
    {
      kind: 'guitar_chord',
      label: '重音和弦',
      damageMult: 1.35,
      rangeBonus: 30,
      halfArcRad: 0.9,
      cooldownMs: 490,
      lungePx: 12,
      knockbackPx: 36,
      hitstopMs: 35,
      coreColor: 0xffffff,
      trailColor: 0xfacc15,
      accentColor: 0xf59e0b,
    },
  ],
  /** 生锈铁管：扭腰横抡（先切朝下蓄力 → 猛转向攻击方向横甩，铁锈火星飞溅） */
  weapon_m06: [
    {
      kind: 'pipe_swing',
      label: '横抡',
      damageMult: 1.0,
      rangeBonus: 12,
      halfArcRad: 0.85,
      cooldownMs: 440,
      lungePx: 10,
      knockbackPx: 26,
      hitstopMs: 28,
      impactDelayMs: 95,
      coreColor: 0xf1f5f9,
      trailColor: 0x9a3412,
      accentColor: 0xc2410c,
    },
  ],
  // ── 批量精制：全部剩余 42 把近战武器的专属连击与材质特效 ──
  /** #4 粗树枝：轻快两连抽打 + 飞木屑 */
  weapon_m04: [
    { kind: 'wood_sweep', label: '左抽', damageMult: 0.9, rangeBonus: 6, halfArcRad: 0.72, cooldownMs: 320, lungePx: 5, knockbackPx: 12, hitstopMs: 0, coreColor: 0xfef3c7, trailColor: 0xa16207, accentColor: 0xd97706 },
    { kind: 'wood_sweep', label: '反抽', damageMult: 1.1, rangeBonus: 8, halfArcRad: 0.78, cooldownMs: 360, lungePx: 7, knockbackPx: 16, hitstopMs: 12, coreColor: 0xfef9c3, trailColor: 0x92400e, accentColor: 0xf59e0b },
  ],
  /** #7 小战斧：利落斜劈两连 */
  weapon_m07: [
    { kind: 'hatchet_cleave', label: '斜劈', damageMult: 1.0, rangeBonus: 8, halfArcRad: 0.7, cooldownMs: 410, lungePx: 8, knockbackPx: 22, hitstopMs: 24, coreColor: 0xf8fafc, trailColor: 0x64748b, accentColor: 0xef4444 },
    { kind: 'hatchet_cleave', label: '反劈', damageMult: 1.15, rangeBonus: 10, halfArcRad: 0.75, cooldownMs: 460, lungePx: 10, knockbackPx: 26, hitstopMs: 28, coreColor: 0xfff1f2, trailColor: 0xdc2626, accentColor: 0x94a3b8 },
  ],
  /** #8 圆锯锤：齿轮重砸溅火花 */
  weapon_m08: [
    { kind: 'saw_grind', label: '锯砸', damageMult: 1.0, rangeBonus: 12, halfArcRad: 0.75, cooldownMs: 480, lungePx: 9, knockbackPx: 26, hitstopMs: 30, coreColor: 0xfff7ed, trailColor: 0xef4444, accentColor: 0xf97316 },
    { kind: 'heavy_crush', label: '重齿轮', damageMult: 1.3, rangeBonus: 14, halfArcRad: 0.8, cooldownMs: 580, lungePx: 12, knockbackPx: 34, hitstopMs: 42, coreColor: 0xfef08a, trailColor: 0xdc2626, accentColor: 0xf97316 },
  ],
  /** #9 长木棍：棍花三连（左拨 → 右挑 → 远戳） */
  weapon_m09: [
    { kind: 'wood_sweep', label: '左拨', damageMult: 0.85, rangeBonus: 28, halfArcRad: 0.82, cooldownMs: 350, lungePx: 7, knockbackPx: 24, hitstopMs: 12, coreColor: 0xfef3c7, trailColor: 0xa16207, accentColor: 0xca8a04 },
    { kind: 'wood_sweep', label: '右挑', damageMult: 0.95, rangeBonus: 28, halfArcRad: 0.82, cooldownMs: 350, lungePx: 8, knockbackPx: 26, hitstopMs: 12, coreColor: 0xfef9c3, trailColor: 0xd97706, accentColor: 0xfbbf24 },
    { kind: 'thrust_high', label: '直点', damageMult: 1.2, rangeBonus: 34, halfArcRad: 0.48, cooldownMs: 460, lungePx: 12, knockbackPx: 34, hitstopMs: 22, coreColor: 0xffffff, trailColor: 0xca8a04, accentColor: 0xfde047 },
  ],
  /** #10 镰刀：弯月勾割二连 */
  weapon_m10: [
    { kind: 'hook_reap', label: '左勾', damageMult: 0.95, rangeBonus: 14, halfArcRad: 0.84, cooldownMs: 380, lungePx: 8, knockbackPx: -12, hitstopMs: 18, coreColor: 0xf8fafc, trailColor: 0x38bdf8, accentColor: 0x94a3b8 },
    { kind: 'hook_reap', label: '回割', damageMult: 1.2, rangeBonus: 18, halfArcRad: 0.9, cooldownMs: 440, lungePx: 10, knockbackPx: -16, hitstopMs: 26, coreColor: 0xe0f2fe, trailColor: 0x0284c7, accentColor: 0x38bdf8 },
  ],
  /** #11 折弯铁管：偏角钩砸二连 */
  weapon_m11: [
    { kind: 'hook_reap', label: '偏钩', damageMult: 0.95, rangeBonus: 10, halfArcRad: 0.78, cooldownMs: 410, lungePx: 7, knockbackPx: 18, hitstopMs: 20, coreColor: 0xe2e8f0, trailColor: 0x64748b, accentColor: 0xf59e0b },
    { kind: 'pipe_swing', label: '反砸', damageMult: 1.15, rangeBonus: 12, halfArcRad: 0.82, cooldownMs: 450, lungePx: 9, knockbackPx: 22, hitstopMs: 26, coreColor: 0xfef3c7, trailColor: 0x475569, accentColor: 0xf59e0b },
  ],
  /** #12 美工刀：极速划切三连 */
  weapon_m12: [
    { kind: 'blade_arc_fast', label: '快划', damageMult: 0.8, rangeBonus: -4, halfArcRad: 0.58, cooldownMs: 210, lungePx: 5, knockbackPx: 4, hitstopMs: 0, coreColor: 0xfef9c3, trailColor: 0xfacc15, accentColor: 0xef4444 },
    { kind: 'blade_arc_fast', label: '回划', damageMult: 0.9, rangeBonus: -2, halfArcRad: 0.6, cooldownMs: 210, lungePx: 6, knockbackPx: 4, hitstopMs: 0, coreColor: 0xffffff, trailColor: 0xfacc15, accentColor: 0xf59e0b },
    { kind: 'thrust_high', label: '推刃刺', damageMult: 1.35, rangeBonus: 4, halfArcRad: 0.42, cooldownMs: 320, lungePx: 9, knockbackPx: 8, hitstopMs: 16, coreColor: 0xfffbeb, trailColor: 0xef4444, accentColor: 0xfacc15 },
  ],
  /** #13 猎刀：斜割 → 放血刺 */
  weapon_m13: [
    { kind: 'blade_arc_fast', label: '斜割', damageMult: 0.95, rangeBonus: 2, halfArcRad: 0.62, cooldownMs: 280, lungePx: 6, knockbackPx: 8, hitstopMs: 12, coreColor: 0xf8fafc, trailColor: 0xef4444, accentColor: 0xf87171 },
    { kind: 'thrust_low', label: '反刺', damageMult: 1.1, rangeBonus: 6, halfArcRad: 0.46, cooldownMs: 310, lungePx: 9, knockbackPx: 12, hitstopMs: 18, coreColor: 0xfff1f2, trailColor: 0xdc2626, accentColor: 0xf87171 },
  ],
  /** #14 手锯：往复拉锯火花 */
  weapon_m14: [
    { kind: 'saw_grind', label: '推锯', damageMult: 0.95, rangeBonus: 6, halfArcRad: 0.56, cooldownMs: 380, lungePx: 6, knockbackPx: 10, hitstopMs: 14, coreColor: 0xfef9c3, trailColor: 0xf97316, accentColor: 0x94a3b8 },
    { kind: 'saw_grind', label: '回锯', damageMult: 1.15, rangeBonus: 6, halfArcRad: 0.58, cooldownMs: 440, lungePx: 7, knockbackPx: 14, hitstopMs: 18, coreColor: 0xfff7ed, trailColor: 0xea580c, accentColor: 0xfbbf24 },
  ],
  /** #15 橙色电锯：连续点锯火星喷溅 */
  weapon_m15: [
    { kind: 'saw_grind', label: '点锯', damageMult: 0.9, rangeBonus: 12, halfArcRad: 0.62, cooldownMs: 240, lungePx: 7, knockbackPx: 14, hitstopMs: 10, coreColor: 0xfff7ed, trailColor: 0xf97316, accentColor: 0xef4444 },
    { kind: 'saw_grind', label: '猛拉', damageMult: 1.05, rangeBonus: 14, halfArcRad: 0.68, cooldownMs: 260, lungePx: 9, knockbackPx: 18, hitstopMs: 14, coreColor: 0xfef08a, trailColor: 0xea580c, accentColor: 0xff5722 },
  ],
  /** #16 十字长剑：骑士三连斩 */
  weapon_m16: [
    { kind: 'katana_flash', label: '左斩', damageMult: 0.95, rangeBonus: 18, halfArcRad: 0.78, cooldownMs: 380, lungePx: 9, knockbackPx: 18, hitstopMs: 20, coreColor: 0xf8fafc, trailColor: 0x60a5fa, accentColor: 0xfbbf24 },
    { kind: 'katana_flash', label: '右斩', damageMult: 1.05, rangeBonus: 18, halfArcRad: 0.78, cooldownMs: 380, lungePx: 10, knockbackPx: 20, hitstopMs: 20, coreColor: 0xeff6ff, trailColor: 0xfbbf24, accentColor: 0x60a5fa },
    { kind: 'thrust_high', label: '圣刺', damageMult: 1.35, rangeBonus: 26, halfArcRad: 0.44, cooldownMs: 490, lungePx: 14, knockbackPx: 30, hitstopMs: 32, coreColor: 0xffffff, trailColor: 0xfacc15, accentColor: 0x93c5fd },
  ],
  /** #17 战术短匕：疾刺二连 + 反割 */
  weapon_m17: [
    { kind: 'thrust_high', label: '疾刺', damageMult: 0.9, rangeBonus: 4, halfArcRad: 0.42, cooldownMs: 240, lungePx: 8, knockbackPx: 8, hitstopMs: 0, coreColor: 0xffffff, trailColor: 0x38bdf8, accentColor: 0xbae6fd },
    { kind: 'blade_arc_fast', label: '反割', damageMult: 1.1, rangeBonus: 6, halfArcRad: 0.62, cooldownMs: 290, lungePx: 9, knockbackPx: 12, hitstopMs: 14, coreColor: 0xe0f2fe, trailColor: 0x0284c7, accentColor: 0x38bdf8 },
  ],
  /** #18 短弯刀：弧斩二连 */
  weapon_m18: [
    { kind: 'blade_arc_fast', label: '外弧', damageMult: 0.95, rangeBonus: 6, halfArcRad: 0.76, cooldownMs: 280, lungePx: 7, knockbackPx: 12, hitstopMs: 14, coreColor: 0xfef9c3, trailColor: 0xf59e0b, accentColor: 0xfb923c },
    { kind: 'blade_arc_fast', label: '内弧', damageMult: 1.15, rangeBonus: 8, halfArcRad: 0.78, cooldownMs: 320, lungePx: 9, knockbackPx: 16, hitstopMs: 18, coreColor: 0xfff7ed, trailColor: 0xea580c, accentColor: 0xfbbf24 },
  ],
  /** #19 螺丝刀：快捅二连戳 */
  weapon_m19: [
    { kind: 'thrust_high', label: '快戳', damageMult: 0.9, rangeBonus: -2, halfArcRad: 0.4, cooldownMs: 230, lungePx: 6, knockbackPx: 6, hitstopMs: 0, coreColor: 0xfef3c7, trailColor: 0xf59e0b, accentColor: 0x64748b },
    { kind: 'thrust_low', label: '钻捅', damageMult: 1.1, rangeBonus: 2, halfArcRad: 0.42, cooldownMs: 280, lungePx: 8, knockbackPx: 10, hitstopMs: 12, coreColor: 0xffffff, trailColor: 0xfbbf24, accentColor: 0x94a3b8 },
  ],
  /** #20 重砍刀：沉重劈砍二连 */
  weapon_m20: [
    { kind: 'heavy_crush', label: '劈砍', damageMult: 1.0, rangeBonus: 16, halfArcRad: 0.78, cooldownMs: 490, lungePx: 10, knockbackPx: 26, hitstopMs: 32, coreColor: 0xf8fafc, trailColor: 0xef4444, accentColor: 0x94a3b8 },
    { kind: 'heavy_crush', label: '断头劈', damageMult: 1.35, rangeBonus: 20, halfArcRad: 0.82, cooldownMs: 600, lungePx: 13, knockbackPx: 34, hitstopMs: 45, coreColor: 0xfff1f2, trailColor: 0xdc2626, accentColor: 0xfbbf24 },
  ],
  /** #21 管钳扳手：重敲震尘 */
  weapon_m21: [
    { kind: 'heavy_crush', label: '重敲', damageMult: 1.0, rangeBonus: 8, halfArcRad: 0.72, cooldownMs: 480, lungePx: 8, knockbackPx: 28, hitstopMs: 30, coreColor: 0xf8fafc, trailColor: 0xdc2626, accentColor: 0x94a3b8 },
  ],
  /** #22 梅花扳手：快甩敲打二连 */
  weapon_m22: [
    { kind: 'pipe_swing', label: '横甩', damageMult: 0.95, rangeBonus: 4, halfArcRad: 0.72, cooldownMs: 360, lungePx: 6, knockbackPx: 16, hitstopMs: 16, coreColor: 0xf1f5f9, trailColor: 0x60a5fa, accentColor: 0x94a3b8 },
    { kind: 'heavy_crush', label: '拆甲敲', damageMult: 1.15, rangeBonus: 6, halfArcRad: 0.72, cooldownMs: 430, lungePx: 8, knockbackPx: 22, hitstopMs: 24, coreColor: 0xe0f2fe, trailColor: 0x38bdf8, accentColor: 0x64748b },
  ],
  /** #23 撬棍：平撬横抡 + 反勾 */
  weapon_m23: [
    { kind: 'pipe_swing', label: '平撬', damageMult: 1.0, rangeBonus: 10, halfArcRad: 0.8, cooldownMs: 430, lungePx: 8, knockbackPx: 24, hitstopMs: 24, coreColor: 0xf8fafc, trailColor: 0xef4444, accentColor: 0x64748b },
    { kind: 'hook_reap', label: '撬勾', damageMult: 1.2, rangeBonus: 12, halfArcRad: 0.82, cooldownMs: 470, lungePx: 10, knockbackPx: 28, hitstopMs: 30, coreColor: 0xfff1f2, trailColor: 0xdc2626, accentColor: 0xf59e0b },
  ],
  /** #24 平底锅：哐当闷拍 + 震星 */
  weapon_m24: [
    { kind: 'heavy_crush', label: '爆头拍', damageMult: 1.0, rangeBonus: 6, halfArcRad: 0.82, cooldownMs: 450, lungePx: 8, knockbackPx: 32, hitstopMs: 32, coreColor: 0xfef9c3, trailColor: 0x94a3b8, accentColor: 0xfacc15 },
  ],
  /** #25 干草叉：三齿快戳二连 + 挑飞 */
  weapon_m25: [
    { kind: 'thrust_high', label: '前戳', damageMult: 0.95, rangeBonus: 32, halfArcRad: 0.5, cooldownMs: 400, lungePx: 10, knockbackPx: 24, hitstopMs: 14, coreColor: 0xf1f5f9, trailColor: 0xa16207, accentColor: 0x94a3b8 },
    { kind: 'thrust_low', label: '再戳', damageMult: 1.0, rangeBonus: 32, halfArcRad: 0.5, cooldownMs: 400, lungePx: 10, knockbackPx: 26, hitstopMs: 14, coreColor: 0xfef3c7, trailColor: 0xd97706, accentColor: 0xcbd5e1 },
    { kind: 'hook_reap', label: '三齿挑', damageMult: 1.25, rangeBonus: 36, halfArcRad: 0.72, cooldownMs: 520, lungePx: 12, knockbackPx: 34, hitstopMs: 26, coreColor: 0xffffff, trailColor: 0xf59e0b, accentColor: 0xfde047 },
  ],
  /** #26 铁铲：拍击扬土 */
  weapon_m26: [
    { kind: 'wood_sweep', label: '平拍', damageMult: 1.0, rangeBonus: 18, halfArcRad: 0.86, cooldownMs: 470, lungePx: 9, knockbackPx: 32, hitstopMs: 24, coreColor: 0xf1f5f9, trailColor: 0x78716c, accentColor: 0xd6b174 },
  ],
  /** #27 军绿工兵铲：双切狠铲 */
  weapon_m27: [
    { kind: 'hatchet_cleave', label: '前切', damageMult: 0.95, rangeBonus: 14, halfArcRad: 0.78, cooldownMs: 410, lungePx: 8, knockbackPx: 26, hitstopMs: 22, coreColor: 0xecfdf5, trailColor: 0x4d7c0f, accentColor: 0x84cc16 },
    { kind: 'wood_sweep', label: '横铲', damageMult: 1.2, rangeBonus: 18, halfArcRad: 0.86, cooldownMs: 480, lungePx: 11, knockbackPx: 34, hitstopMs: 30, coreColor: 0xffffff, trailColor: 0x65a30d, accentColor: 0xa3e635 },
  ],
  /** #28 海盗军刀：弧斩二连 + 戳刺 */
  weapon_m28: [
    { kind: 'katana_flash', label: '弯斩', damageMult: 0.95, rangeBonus: 12, halfArcRad: 0.76, cooldownMs: 330, lungePx: 8, knockbackPx: 16, hitstopMs: 16, coreColor: 0xf8fafc, trailColor: 0x38bdf8, accentColor: 0x94a3b8 },
    { kind: 'katana_flash', label: '反斩', damageMult: 1.1, rangeBonus: 14, halfArcRad: 0.8, cooldownMs: 360, lungePx: 9, knockbackPx: 20, hitstopMs: 20, coreColor: 0xe0f2fe, trailColor: 0x0284c7, accentColor: 0x38bdf8 },
  ],
  /** #29 金色军刀：金闪二连 + 华丽上挑 */
  weapon_m29: [
    { kind: 'katana_flash', label: '金闪', damageMult: 1.0, rangeBonus: 16, halfArcRad: 0.8, cooldownMs: 320, lungePx: 9, knockbackPx: 20, hitstopMs: 18, coreColor: 0xfffbeb, trailColor: 0xfacc15, accentColor: 0xf59e0b },
    { kind: 'katana_flash', label: '曜斩', damageMult: 1.25, rangeBonus: 20, halfArcRad: 0.86, cooldownMs: 380, lungePx: 12, knockbackPx: 28, hitstopMs: 28, coreColor: 0xffffff, trailColor: 0xfbbf24, accentColor: 0xfef08a },
  ],
  /** #30 鹤嘴锄：碎岩重凿 */
  weapon_m30: [
    { kind: 'heavy_crush', label: '凿击', damageMult: 1.0, rangeBonus: 14, halfArcRad: 0.68, cooldownMs: 560, lungePx: 10, knockbackPx: 28, hitstopMs: 40, coreColor: 0xf1f5f9, trailColor: 0x64748b, accentColor: 0x38bdf8 },
  ],
  /** #31 直刃砍刀：斜劈二连 */
  weapon_m31: [
    { kind: 'katana_flash', label: '斜劈', damageMult: 0.95, rangeBonus: 10, halfArcRad: 0.74, cooldownMs: 350, lungePx: 8, knockbackPx: 16, hitstopMs: 16, coreColor: 0xf8fafc, trailColor: 0x22c55e, accentColor: 0x94a3b8 },
    { kind: 'blade_arc_fast', label: '横削', damageMult: 1.15, rangeBonus: 12, halfArcRad: 0.8, cooldownMs: 390, lungePx: 9, knockbackPx: 20, hitstopMs: 20, coreColor: 0xecfdf5, trailColor: 0x16a34a, accentColor: 0x4ade80 },
  ],
  /** #32 厨房长刀：快切三连 */
  weapon_m32: [
    { kind: 'blade_arc_fast', label: '快切', damageMult: 0.85, rangeBonus: 2, halfArcRad: 0.64, cooldownMs: 250, lungePx: 6, knockbackPx: 8, hitstopMs: 0, coreColor: 0xf8fafc, trailColor: 0xcbd5e1, accentColor: 0xf87171 },
    { kind: 'blade_arc_fast', label: '反切', damageMult: 0.95, rangeBonus: 2, halfArcRad: 0.66, cooldownMs: 250, lungePx: 6, knockbackPx: 10, hitstopMs: 0, coreColor: 0xfff1f2, trailColor: 0xf87171, accentColor: 0xe2e8f0 },
    { kind: 'blade_arc_fast', label: '剔骨斩', damageMult: 1.3, rangeBonus: 6, halfArcRad: 0.7, cooldownMs: 350, lungePx: 9, knockbackPx: 16, hitstopMs: 18, coreColor: 0xffffff, trailColor: 0xef4444, accentColor: 0xfca5a5 },
  ],
  /** #33 短刀：轻戳二连 */
  weapon_m33: [
    { kind: 'thrust_high', label: '轻戳', damageMult: 0.9, rangeBonus: -2, halfArcRad: 0.42, cooldownMs: 230, lungePx: 7, knockbackPx: 6, hitstopMs: 0, coreColor: 0xf8fafc, trailColor: 0x4ade80, accentColor: 0x94a3b8 },
    { kind: 'blade_arc_fast', label: '挑割', damageMult: 1.1, rangeBonus: 2, halfArcRad: 0.58, cooldownMs: 270, lungePx: 8, knockbackPx: 10, hitstopMs: 12, coreColor: 0xecfdf5, trailColor: 0x22c55e, accentColor: 0x86efac },
  ],
  /** #35 水果刀：极速三连划刺 */
  weapon_m35: [
    { kind: 'blade_arc_fast', label: '快划', damageMult: 0.85, rangeBonus: -6, halfArcRad: 0.56, cooldownMs: 200, lungePx: 5, knockbackPx: 4, hitstopMs: 0, coreColor: 0xfff1f2, trailColor: 0xf43f5e, accentColor: 0xe11d48 },
    { kind: 'thrust_low', label: '快扎', damageMult: 0.95, rangeBonus: -4, halfArcRad: 0.42, cooldownMs: 200, lungePx: 6, knockbackPx: 6, hitstopMs: 0, coreColor: 0xffffff, trailColor: 0xe11d48, accentColor: 0xfb7185 },
    { kind: 'blade_arc_fast', label: '深割', damageMult: 1.25, rangeBonus: 0, halfArcRad: 0.62, cooldownMs: 290, lungePx: 8, knockbackPx: 10, hitstopMs: 14, coreColor: 0xfff1f2, trailColor: 0xbe123c, accentColor: 0xf43f5e },
  ],
  /** #36 高尔夫球杆：轻推 + 潇洒挥杆 */
  weapon_m36: [
    { kind: 'wood_sweep', label: '推杆', damageMult: 0.9, rangeBonus: 18, halfArcRad: 0.78, cooldownMs: 360, lungePx: 7, knockbackPx: 30, hitstopMs: 14, coreColor: 0xf8fafc, trailColor: 0x94a3b8, accentColor: 0x38bdf8 },
    { kind: 'wood_sweep', label: '挥杆', damageMult: 1.15, rangeBonus: 22, halfArcRad: 0.88, cooldownMs: 420, lungePx: 9, knockbackPx: 38, hitstopMs: 22, coreColor: 0xe0f2fe, trailColor: 0x38bdf8, accentColor: 0xcbd5e1 },
  ],
  /** #37 黑色警棍：电弧快甩二连 */
  weapon_m37: [
    { kind: 'shock_ping', label: '快甩', damageMult: 0.9, rangeBonus: 6, halfArcRad: 0.7, cooldownMs: 290, lungePx: 7, knockbackPx: 20, hitstopMs: 14, coreColor: 0xe0f2fe, trailColor: 0x38bdf8, accentColor: 0x60a5fa },
    { kind: 'shock_ping', label: '电击', damageMult: 1.15, rangeBonus: 8, halfArcRad: 0.76, cooldownMs: 340, lungePx: 9, knockbackPx: 26, hitstopMs: 22, coreColor: 0xffffff, trailColor: 0x0284c7, accentColor: 0x7dd3fc },
  ],
  /** #38 重型大锤：巨力重砸震地 */
  weapon_m38: [
    { kind: 'heavy_crush', label: '重砸', damageMult: 1.0, rangeBonus: 22, halfArcRad: 0.86, cooldownMs: 740, lungePx: 14, knockbackPx: 46, hitstopMs: 55, coreColor: 0xfff7ed, trailColor: 0xdc2626, accentColor: 0xfacc15 },
  ],
  /** #39 羊角小锤：短快敲打二连 */
  weapon_m39: [
    { kind: 'heavy_crush', label: '敲打', damageMult: 0.95, rangeBonus: 2, halfArcRad: 0.68, cooldownMs: 340, lungePx: 6, knockbackPx: 18, hitstopMs: 18, coreColor: 0xf1f5f9, trailColor: 0xa16207, accentColor: 0xef4444 },
    { kind: 'hook_reap', label: '羊角勾', damageMult: 1.15, rangeBonus: 4, halfArcRad: 0.72, cooldownMs: 410, lungePx: 8, knockbackPx: 22, hitstopMs: 24, coreColor: 0xfff1f2, trailColor: 0xdc2626, accentColor: 0xf59e0b },
  ],
  /** #40 三叉短刃：快刺二连 + 反架 */
  weapon_m40: [
    { kind: 'thrust_high', label: '快刺', damageMult: 0.9, rangeBonus: 6, halfArcRad: 0.44, cooldownMs: 260, lungePx: 8, knockbackPx: 12, hitstopMs: 0, coreColor: 0xf8fafc, trailColor: 0x94a3b8, accentColor: 0xfbbf24 },
    { kind: 'thrust_low', label: '反刺', damageMult: 1.0, rangeBonus: 8, halfArcRad: 0.46, cooldownMs: 260, lungePx: 9, knockbackPx: 14, hitstopMs: 12, coreColor: 0xfef9c3, trailColor: 0xfbbf24, accentColor: 0xcbd5e1 },
    { kind: 'blade_arc_fast', label: '叉挑', damageMult: 1.25, rangeBonus: 10, halfArcRad: 0.68, cooldownMs: 360, lungePx: 10, knockbackPx: 20, hitstopMs: 20, coreColor: 0xffffff, trailColor: 0xf59e0b, accentColor: 0xfde047 },
  ],
  /** #41 木质棒球棍：横挥二连 + 击飞 */
  weapon_m41: [
    { kind: 'wood_sweep', label: '正挥', damageMult: 0.95, rangeBonus: 12, halfArcRad: 0.84, cooldownMs: 390, lungePx: 8, knockbackPx: 32, hitstopMs: 20, coreColor: 0xfef3c7, trailColor: 0xd97706, accentColor: 0xfbbf24 },
    { kind: 'wood_sweep', label: '反挥', damageMult: 1.15, rangeBonus: 14, halfArcRad: 0.88, cooldownMs: 440, lungePx: 10, knockbackPx: 38, hitstopMs: 26, coreColor: 0xffffff, trailColor: 0xf59e0b, accentColor: 0xfde047 },
  ],
  /** #42 铁丝网棒球棍：撕裂挥击二连 */
  weapon_m42: [
    { kind: 'wood_sweep', label: '撕裂挥', damageMult: 0.95, rangeBonus: 14, halfArcRad: 0.84, cooldownMs: 410, lungePx: 9, knockbackPx: 34, hitstopMs: 22, coreColor: 0xfff1f2, trailColor: 0xef4444, accentColor: 0xdc2626 },
    { kind: 'heavy_crush', label: '铁刺重扣', damageMult: 1.25, rangeBonus: 16, halfArcRad: 0.88, cooldownMs: 490, lungePx: 12, knockbackPx: 40, hitstopMs: 32, coreColor: 0xffffff, trailColor: 0xdc2626, accentColor: 0xf97316 },
  ],
  /** #43 铝制棒球棍：清脆「叮」音波挥击 */
  weapon_m43: [
    { kind: 'shock_ping', label: '叮击', damageMult: 0.95, rangeBonus: 12, halfArcRad: 0.84, cooldownMs: 360, lungePx: 8, knockbackPx: 36, hitstopMs: 20, coreColor: 0xf8fafc, trailColor: 0x38bdf8, accentColor: 0xcbd5e1 },
    { kind: 'shock_ping', label: '音爆棒', damageMult: 1.15, rangeBonus: 14, halfArcRad: 0.88, cooldownMs: 410, lungePx: 10, knockbackPx: 42, hitstopMs: 26, coreColor: 0xffffff, trailColor: 0x0ea5e9, accentColor: 0x7dd3fc },
  ],
  /** #45 野营手斧：利落劈柴二连 */
  weapon_m45: [
    { kind: 'hatchet_cleave', label: '劈柴', damageMult: 1.0, rangeBonus: 6, halfArcRad: 0.72, cooldownMs: 410, lungePx: 7, knockbackPx: 22, hitstopMs: 22, coreColor: 0xf8fafc, trailColor: 0xd97706, accentColor: 0xef4444 },
    { kind: 'hatchet_cleave', label: '横劈', damageMult: 1.2, rangeBonus: 8, halfArcRad: 0.78, cooldownMs: 460, lungePx: 9, knockbackPx: 28, hitstopMs: 28, coreColor: 0xfff7ed, trailColor: 0xea580c, accentColor: 0xfbbf24 },
  ],
  /** #46 迷你手斧：快速短劈二连 */
  weapon_m46: [
    { kind: 'hatchet_cleave', label: '短劈', damageMult: 0.9, rangeBonus: 0, halfArcRad: 0.68, cooldownMs: 290, lungePx: 6, knockbackPx: 12, hitstopMs: 12, coreColor: 0xf8fafc, trailColor: 0x94a3b8, accentColor: 0x64748b },
    { kind: 'hatchet_cleave', label: '快削', damageMult: 1.1, rangeBonus: 2, halfArcRad: 0.72, cooldownMs: 320, lungePx: 7, knockbackPx: 16, hitstopMs: 16, coreColor: 0xe2e8f0, trailColor: 0x64748b, accentColor: 0xcbd5e1 },
  ],
  /** #47 武士刀：居合疾斩三连（白青月弧） */
  weapon_m47: [
    { kind: 'katana_flash', label: '居合斩', damageMult: 0.95, rangeBonus: 24, halfArcRad: 0.84, cooldownMs: 310, lungePx: 12, knockbackPx: 18, hitstopMs: 16, coreColor: 0xffffff, trailColor: 0x38bdf8, accentColor: 0xfef08a },
    { kind: 'katana_flash', label: '逆袈裟', damageMult: 1.05, rangeBonus: 24, halfArcRad: 0.84, cooldownMs: 310, lungePx: 12, knockbackPx: 20, hitstopMs: 16, coreColor: 0xe0f2fe, trailColor: 0x0ea5e9, accentColor: 0xffffff },
    { kind: 'katana_flash', label: '一文字', damageMult: 1.4, rangeBonus: 32, halfArcRad: 0.9, cooldownMs: 420, lungePx: 16, knockbackPx: 30, hitstopMs: 30, coreColor: 0xffffff, trailColor: 0xfef08a, accentColor: 0x38bdf8 },
  ],
  /** #48 短太刀：影步疾斩三连 */
  weapon_m48: [
    { kind: 'katana_flash', label: '疾斩', damageMult: 0.9, rangeBonus: 10, halfArcRad: 0.74, cooldownMs: 250, lungePx: 9, knockbackPx: 12, hitstopMs: 10, coreColor: 0xffffff, trailColor: 0x818cf8, accentColor: 0xc4b5fd },
    { kind: 'blade_arc_fast', label: '影切', damageMult: 1.0, rangeBonus: 12, halfArcRad: 0.76, cooldownMs: 250, lungePx: 10, knockbackPx: 14, hitstopMs: 12, coreColor: 0xe0e7ff, trailColor: 0x6366f1, accentColor: 0xa5b4fc },
    { kind: 'katana_flash', label: '折返斩', damageMult: 1.3, rangeBonus: 16, halfArcRad: 0.84, cooldownMs: 340, lungePx: 12, knockbackPx: 22, hitstopMs: 22, coreColor: 0xffffff, trailColor: 0xa78bfa, accentColor: 0xc4b5fd },
  ],
  /** #49 宽板木棒：厚重拍扫 */
  weapon_m49: [
    { kind: 'wood_sweep', label: '拍打', damageMult: 1.0, rangeBonus: 12, halfArcRad: 0.88, cooldownMs: 450, lungePx: 8, knockbackPx: 30, hitstopMs: 22, coreColor: 0xfef3c7, trailColor: 0x92400e, accentColor: 0xd97706 },
  ],
  /** #50 曲棍球杆：低位疾扫二连 */
  weapon_m50: [
    { kind: 'wood_sweep', label: '低扫', damageMult: 0.9, rangeBonus: 20, halfArcRad: 0.86, cooldownMs: 320, lungePx: 8, knockbackPx: 28, hitstopMs: 12, coreColor: 0xf8fafc, trailColor: 0xef4444, accentColor: 0xfbbf24 },
    { kind: 'wood_sweep', label: '抽射', damageMult: 1.2, rangeBonus: 24, halfArcRad: 0.9, cooldownMs: 390, lungePx: 11, knockbackPx: 38, hitstopMs: 22, coreColor: 0xfff1f2, trailColor: 0xdc2626, accentColor: 0xfef08a },
  ],
  /** 菜刀：单一利落的往下剁切 */
  weapon_cleaver: [
    {
      kind: 'chop_down',
      label: '剁切',
      damageMult: 1.0,
      rangeBonus: 4,
      halfArcRad: 0.72,
      cooldownMs: 360,
      lungePx: 6,
      knockbackPx: 18,
      hitstopMs: 25,
      coreColor: 0xf8fafc,
      trailColor: 0xe2e8f0,
      accentColor: 0xfacc15,
    },
  ],
  /** 空手：左右直拳两连击 */
  unarmed: [
    {
      kind: 'jab_left',
      label: '左直拳',
      damageMult: 0.75,
      rangeBonus: -14,
      halfArcRad: 0.58,
      cooldownMs: 280,
      lungePx: 5,
      knockbackPx: 8,
      hitstopMs: 0,
      coreColor: 0xf8fafc,
      trailColor: 0x94a3b8,
      accentColor: 0xcbd5e1,
    },
    {
      kind: 'jab_right',
      label: '右勾拳',
      damageMult: 0.9,
      rangeBonus: -10,
      halfArcRad: 0.6,
      cooldownMs: 340,
      lungePx: 8,
      knockbackPx: 14,
      hitstopMs: 0,
      coreColor: 0xfef3c7,
      trailColor: 0xf59e0b,
      accentColor: 0xfde68a,
    },
  ],
};

export function getMeleeComboSteps(weaponId: string | null | undefined): MeleeComboStep[] {
  if (!weaponId) return MELEE_COMBOS.unarmed;
  if (MELEE_COMBOS[weaponId]) return MELEE_COMBOS[weaponId];
  const spec = getMeleeWeaponSpec(weaponId);
  if (spec) {
    return [
      {
        kind: spec.attackKind,
        label: spec.attackLabel,
        damageMult: 1.0,
        rangeBonus: Math.max(-10, spec.range - 58),
        halfArcRad: spec.attackKind === 'axe_slam' ? 0.65 : spec.attackKind === 'chop_down' ? 0.72 : 0.48,
        cooldownMs: spec.fireRateMs,
        lungePx: spec.range >= 80 ? 10 : 6,
        knockbackPx: Math.max(0, spec.knockbackPx),
        hitstopMs: spec.attackKind === 'axe_slam' ? 50 : 22,
        coreColor: spec.coreColor,
        trailColor: spec.trailColor,
        accentColor: spec.accentColor,
      },
    ];
  }
  return MELEE_COMBOS.weapon_knife;
}

/**
 * 绘制纤细锐利的直线刺击锋芒（无圆圈）
 */
function spawnThrustVfx(
  scene: Phaser.Scene,
  fx: number,
  fy: number,
  angle: number,
  step: MeleeComboStep,
  depth: number,
  len: number,
  sideOffset: number
): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const px = -sin;
  const py = cos;
  const sx = fx + px * sideOffset;
  const sy = fy + py * sideOffset;

  const g = scene.add.graphics().setPosition(sx, sy).setDepth(depth);
  const baseDist = 2;
  const wideDist = baseDist + len * 0.28;
  const tipX = cos * len;
  const tipY = sin * len;
  const baseX = cos * baseDist;
  const baseY = sin * baseDist;
  const wX = cos * wideDist;
  const wY = sin * wideDist;

  // 外层淡光锋
  g.fillStyle(step.trailColor, 0.34);
  g.beginPath();
  g.moveTo(baseX, baseY);
  g.lineTo(wX + px * 4.2, wY + py * 4.2);
  g.lineTo(tipX + cos * 5, tipY + sin * 5);
  g.lineTo(wX - px * 4.2, wY - py * 4.2);
  g.closePath();
  g.fillPath();

  // 中层冰蓝刃光
  g.fillStyle(step.accentColor, 0.78);
  g.beginPath();
  g.moveTo(baseX, baseY);
  g.lineTo(wX + px * 2.1, wY + py * 2.1);
  g.lineTo(tipX, tipY);
  g.lineTo(wX - px * 2.1, wY - py * 2.1);
  g.closePath();
  g.fillPath();

  // 极细白亮针芯
  g.fillStyle(step.coreColor, 0.96);
  g.beginPath();
  g.moveTo(baseX + cos * 3, baseY + sin * 3);
  g.lineTo(wX + px * 0.85, wY + py * 0.85);
  g.lineTo(tipX - cos * 1, tipY - sin * 1);
  g.lineTo(wX - px * 0.85, wY - py * 0.85);
  g.closePath();
  g.fillPath();

  // 尖端细碎火星
  for (let i = 0; i < 3; i++) {
    const spAng = angle + Phaser.Math.FloatBetween(-0.45, 0.45);
    const spLen = Phaser.Math.FloatBetween(6, 14);
    const spark = scene.add
      .rectangle(sx + tipX, sy + tipY, Phaser.Math.FloatBetween(3, 5.5), 1.1, i === 0 ? step.coreColor : step.trailColor, 0.95)
      .setRotation(spAng)
      .setDepth(depth + 2);
    scene.tweens.add({
      targets: spark,
      x: spark.x + Math.cos(spAng) * spLen,
      y: spark.y + Math.sin(spAng) * spLen,
      alpha: 0,
      scaleX: 0.2,
      duration: Phaser.Math.Between(90, 135),
      ease: 'Quad.Out',
      onComplete: () => spark.destroy(),
    });
  }

  scene.tweens.add({
    targets: g,
    x: sx + cos * 10,
    y: sy + sin * 10,
    alpha: 0,
    duration: 125,
    ease: 'Quad.Out',
    onComplete: () => g.destroy(),
  });
}

/**
 * 绘制第 3 击：干脆利落的「往下劈砍」刀光（直落短斩线，绝不绕圈）
 */
function spawnChopDownVfx(
  scene: Phaser.Scene,
  fx: number,
  fy: number,
  angle: number,
  step: MeleeComboStep,
  depth: number,
  dist: number
): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // 刀光落在目标前方的垂直劈落带上
  const cx = fx + cos * dist;
  const cy = fy + sin * dist;

  const g = scene.add.graphics().setPosition(cx, cy).setDepth(depth);
  const topY = -24;
  const botY = 18;
  const curveX = cos >= 0 ? 7 : -7;

  // 外层金橙劈芒（用贝塞尔曲线画干脆的一道下劈）
  const drawBlade = (width: number, color: number, alpha: number, xShift: number) => {
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const qx = (t: number) => (1 - t) * (1 - t) * (-curveX * 0.4) + 2 * (1 - t) * t * curveX + t * t * (curveX * 0.2) + xShift;
      const qy = (t: number) => Phaser.Math.Linear(topY, botY, t);
      const mid = (t0 + t1) * 0.5;
      const w = Math.max(0.7, width * Math.sin(mid * Math.PI) * (0.55 + mid * 0.65));
      g.lineStyle(w, color, alpha * Math.pow(Math.sin(mid * Math.PI), 0.6));
      g.beginPath();
      g.moveTo(qx(t0), qy(t0));
      g.lineTo(qx(t1), qy(t1));
      g.strokePath();
    }
  };

  drawBlade(6.0, step.accentColor, 0.42, 0);
  drawBlade(3.2, step.trailColor, 0.82, 0.6);
  drawBlade(1.4, step.coreColor, 0.98, 1.0);

  // 劈落底端迸射火花
  const impactX = cx + curveX * 0.2;
  const impactY = cy + botY - 2;
  for (let i = 0; i < 6; i++) {
    const spAng = -Math.PI * 0.5 + Phaser.Math.FloatBetween(-1.2, 1.2);
    const spLen = Phaser.Math.FloatBetween(8, 18);
    const spark = scene.add
      .rectangle(impactX, impactY, Phaser.Math.FloatBetween(3, 5.5), 1.3, i % 2 === 0 ? step.coreColor : step.trailColor, 0.95)
      .setRotation(spAng)
      .setDepth(depth + 2);
    scene.tweens.add({
      targets: spark,
      x: spark.x + Math.cos(spAng) * spLen,
      y: spark.y + Math.sin(spAng) * spLen,
      alpha: 0,
      scaleX: 0.2,
      duration: Phaser.Math.Between(110, 175),
      ease: 'Quad.Out',
      onComplete: () => spark.destroy(),
    });
  }

  scene.tweens.add({
    targets: g,
    y: cy + 5,
    alpha: 0,
    duration: 165,
    ease: 'Quad.Out',
    onComplete: () => g.destroy(),
  });
}

/**
 * 蓄力阶段地面克制落点提示（让玩家预判消防斧砸击距离）
 */
export function spawnAxeTelegraph(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  angle: number,
  dist: number,
  depth: number,
  durationMs = 260
): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tx = originX + cos * dist;
  const ty = originY + sin * dist + 8;

  const g = scene.add.graphics().setPosition(tx, ty).setDepth(Math.min(depth, 2));
  g.fillStyle(0xf97316, 0.22);
  g.fillEllipse(0, 0, 42, 18);
  g.lineStyle(2.0, 0xfb923c, 0.72);
  g.strokeEllipse(0, 0, 42, 18);
  scene.tweens.add({
    targets: g,
    alpha: 0.75,
    scaleX: 0.72,
    scaleY: 0.72,
    duration: durationMs,
    ease: 'Quad.In',
    onComplete: () => g.destroy(),
  });
}

/**
 * 重型消防斧砸地特效：厚重楔形劈斩带 + 地面裂纹 + 弹飞碎石 + 扁平扬尘圈
 */
export function spawnAxeImpactVfx(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  angle: number,
  step: MeleeComboStep,
  depth: number,
  impactDist: number
): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const ix = originX + cos * impactDist;
  const iy = originY + sin * impactDist + 8;
  const dirX = cos >= 0 ? 1 : -1;

  // 1) 厚重楔形劈斩带（高举点 -> 砸地点）
  const slash = scene.add.graphics().setPosition(ix, iy).setDepth(depth + 4);
  const drawWedge = (w: number, color: number, alpha: number, xOff: number) => {
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const px = (t: number) => Phaser.Math.Linear(-dirX * 18, 0, t) + Math.sin(t * Math.PI) * dirX * 12 + xOff;
      const py = (t: number) => Phaser.Math.Linear(-44, 0, t * t);
      const mid = (t0 + t1) * 0.5;
      const thick = Math.max(1, w * (0.28 + Math.sin(mid * Math.PI) * 0.92));
      slash.lineStyle(thick, color, alpha * (0.4 + mid * 0.6));
      slash.beginPath();
      slash.moveTo(px(t0), py(t0));
      slash.lineTo(px(t1), py(t1));
      slash.strokePath();
    }
  };
  drawWedge(10, step.trailColor, 0.45, -dirX * 1.5);
  drawWedge(5.5, step.accentColor, 0.82, 0);
  drawWedge(2.2, step.coreColor, 0.98, dirX * 0.8);
  scene.tweens.add({
    targets: slash,
    alpha: 0,
    duration: 185,
    ease: 'Quad.Out',
    onComplete: () => slash.destroy(),
  });

  // 2) 地面重砸凹坑与放射状像素裂纹（与地面同层级，绝不遮挡人物与建模）
  const crack = scene.add.graphics().setPosition(ix, iy).setDepth(1);
  crack.fillStyle(0x1f1914, 0.52);
  crack.fillEllipse(0, 0, 26, 12);
  crack.fillStyle(0x0b0f14, 0.65);
  crack.fillEllipse(0, 0, 12, 5.5);
  const crackCount = 5;
  for (let i = 0; i < crackCount; i++) {
    const baseA = (i / crackCount) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.3, 0.3);
    const len = Phaser.Math.FloatBetween(18, 30);
    const midX = Math.cos(baseA) * len * 0.5 + Phaser.Math.FloatBetween(-3, 3);
    const midY = Math.sin(baseA) * len * 0.28 + Phaser.Math.FloatBetween(-2, 2);
    const endX = Math.cos(baseA) * len;
    const endY = Math.sin(baseA) * len * 0.5;
    crack.lineStyle(3.0, 0x2a231c, 0.85);
    crack.beginPath();
    crack.moveTo(0, 0);
    crack.lineTo(midX, midY);
    crack.lineTo(endX, endY);
    crack.strokePath();
    crack.lineStyle(1.4, 0x090d11, 0.96);
    crack.beginPath();
    crack.moveTo(0, 0);
    crack.lineTo(midX, midY);
    crack.strokePath();
  }
  scene.tweens.add({
    targets: crack,
    alpha: 0,
    delay: 680,
    duration: 420,
    onComplete: () => crack.destroy(),
  });

  // 3) 贴地扁平扬尘冲击环（与地面同层级，不遮挡人物）
  const ring = scene.add
    .ellipse(ix, iy, 18, 8)
    .setStrokeStyle(3.2, 0xf1dec2, 0.9)
    .setDepth(2);
  scene.tweens.add({
    targets: ring,
    width: 68,
    height: 26,
    alpha: 0,
    duration: 280,
    ease: 'Quad.Out',
    onComplete: () => ring.destroy(),
  });

  // 4) 弹飞的像素碎石/土屑 + 橘红火星
  for (let i = 0; i < 6; i++) {
    const dx = Phaser.Math.FloatBetween(-22, 22);
    const dy = Phaser.Math.FloatBetween(-22, -10);
    const size = Phaser.Math.FloatBetween(2.5, 4.2);
    const rock = scene.add
      .rectangle(ix + Phaser.Math.FloatBetween(-4, 4), iy, size, size, i % 3 === 0 ? 0xf97316 : i % 2 === 0 ? 0x9ca3af : 0x6b7280, 0.95)
      .setDepth(depth + 3);
    scene.tweens.add({
      targets: rock,
      x: rock.x + dx,
      y: rock.y + dy,
      duration: 120,
      ease: 'Quad.Out',
      onComplete: () => {
        scene.tweens.add({
          targets: rock,
          y: iy + Phaser.Math.FloatBetween(-2, 4),
          alpha: 0,
          duration: 180,
          ease: 'Quad.In',
          onComplete: () => rock.destroy(),
        });
      },
    });
  }
}

/**
 * 消防斧右键满蓄 360° 旋风斩：写实透视椭圆破风拖尾（不再是僵硬正圆）
 */
export function spawnAxeSpinVfx(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  _fullCharge: boolean,
  depth: number,
  radius = 66
): void {
  const rx = radius;
  const ry = Math.round(radius * 0.56); // 2.5D 俯视角透视压扁，避免正圆贴纸感

  const state = { ang: 0 };
  const g = scene.add.graphics().setPosition(originX, originY + 4).setDepth(depth);

  // 贴地轻尘环（与地面同层级，绝不挡人）
  const dust = scene.add
    .ellipse(originX, originY + 13, rx * 1.15, ry * 0.95)
    .setStrokeStyle(2.0, 0xd9cbb4, 0.5)
    .setDepth(2);
  scene.tweens.add({
    targets: dust,
    width: rx * 2.15,
    height: ry * 1.85,
    alpha: 0,
    duration: 300,
    ease: 'Quad.Out',
    onComplete: () => dust.destroy(),
  });

  const drawRibbon = (
    head: number,
    tailLen: number,
    rScaleX: number,
    rScaleY: number,
    maxW: number,
    color: number,
    baseAlpha: number
  ) => {
    const segs = 16;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const a0 = head - tailLen * (1 - t0);
      const a1 = head - tailLen * (1 - t1);
      const p = t1;
      g.lineStyle(Math.max(0.7, maxW * p), color, baseAlpha * p * p);
      g.beginPath();
      g.moveTo(Math.cos(a0) * rx * rScaleX, Math.sin(a0) * ry * rScaleY);
      g.lineTo(Math.cos(a1) * rx * rScaleX, Math.sin(a1) * ry * rScaleY);
      g.strokePath();
    }
  };

  scene.tweens.add({
    targets: state,
    ang: Math.PI * 2.1,
    duration: 310,
    ease: 'Cubic.Out',
    onUpdate: () => {
      if (!g.active) return;
      g.clear();
      const progress = Math.min(1, state.ang / (Math.PI * 2.1));
      const fade = progress > 0.7 ? (1 - progress) / 0.3 : 1;
      // 三道错开半径的细锐写实破风痕（冷钢灰白 + 极淡风压）
      drawRibbon(state.ang, Math.PI * 1.05, 0.86, 0.84, 2.2, 0x94a3b8, 0.28 * fade);
      drawRibbon(state.ang, Math.PI * 0.88, 1.0, 1.0, 3.6, 0xcbd5e1, 0.56 * fade);
      drawRibbon(state.ang + 0.04, Math.PI * 0.65, 1.06, 1.04, 1.8, 0xf8fafc, 0.88 * fade);
      // 极克制的一丝锋刃寒芒/金属摩擦火星
      if (progress < 0.82 && Math.random() < 0.45) {
        const sx = originX + Math.cos(state.ang) * rx;
        const sy = originY + 4 + Math.sin(state.ang) * ry;
        const puff = scene.add
          .rectangle(sx, sy, 3, 2, Math.random() < 0.25 ? 0xfbbf24 : 0xd6cfc2, 0.62)
          .setDepth(2);
        scene.tweens.add({
          targets: puff,
          x: sx + Math.cos(state.ang + 1.2) * 8,
          y: sy + Math.sin(state.ang + 1.2) * 5 - 3,
          alpha: 0,
          duration: 180,
          onComplete: () => puff.destroy(),
        });
      }
    },
    onComplete: () => {
      g.destroy();
    },
  });
}

/**
 * 《王者荣耀》风格：匕首蓄力一体化指示器（箭头轮廓预判距离，内部蓝光从脚下缓慢推进成型，贴地 depth = 2）
 */
export function drawKnifeLungeIndicator(
  g: Phaser.GameObjects.Graphics,
  originX: number,
  originY: number,
  angle: number,
  progress = 1,
  len = 78,
  halfWidth = 11
): void {
  const p = Phaser.Math.Clamp(progress, 0, 1);
  const full = p >= 0.98;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const px = -sin;
  const py = cos;
  const start = 14;
  const bodyEnd = len - 14;

  const bx0 = originX + cos * start;
  const by0 = originY + sin * start;
  const bx1 = originX + cos * bodyEnd;
  const by1 = originY + sin * bodyEnd;
  const tipX = originX + cos * len;
  const tipY = originY + sin * len;

  // 1) 完整箭头外轮廓（蓄力起手即可预判最大突刺距离）
  g.fillStyle(0x0c4a6e, full ? 0.14 : 0.08);
  g.beginPath();
  g.moveTo(bx0 + px * halfWidth, by0 + py * halfWidth);
  g.lineTo(bx1 + px * halfWidth, by1 + py * halfWidth);
  g.lineTo(bx1 + px * (halfWidth + 5), by1 + py * (halfWidth + 5));
  g.lineTo(tipX, tipY);
  g.lineTo(bx1 - px * (halfWidth + 5), by1 - py * (halfWidth + 5));
  g.lineTo(bx1 - px * halfWidth, by1 - py * halfWidth);
  g.lineTo(bx0 - px * halfWidth, by0 - py * halfWidth);
  g.closePath();
  g.fillPath();
  g.lineStyle(full ? 2.0 : 1.3, full ? 0xe0f2fe : 0x7dd3fc, full ? 0.95 : 0.55);
  g.strokePath();

  // 2) 缓慢推进成型的内部蓝光填充（从脚下向尖端推进）
  const curLen = start + (len - start) * p;
  if (curLen > start + 2) {
    const curBodyEnd = Math.min(bodyEnd, Math.max(start + 1, curLen - (curLen > bodyEnd ? curLen - bodyEnd : 0)));
    const headBase = Math.max(start, Math.min(bodyEnd, curLen));
    const inHead = curLen > bodyEnd;
    const headT = inHead ? (curLen - bodyEnd) / Math.max(1, len - bodyEnd) : 0;
    const tipNowX = originX + cos * curLen;
    const tipNowY = originY + sin * curLen;
    const hbx = originX + cos * headBase;
    const hby = originY + sin * headBase;

    g.fillStyle(full ? 0x38bdf8 : 0x0ea5e9, full ? 0.36 : 0.28);
    g.beginPath();
    g.moveTo(bx0 + px * halfWidth, by0 + py * halfWidth);
    g.lineTo(hbx + px * halfWidth, hby + py * halfWidth);
    if (inHead) {
      const wing = halfWidth + 5 * headT;
      g.lineTo(originX + cos * curBodyEnd + px * wing, originY + sin * curBodyEnd + py * wing);
      g.lineTo(tipNowX, tipNowY);
      g.lineTo(originX + cos * curBodyEnd - px * wing, originY + sin * curBodyEnd - py * wing);
    }
    g.lineTo(hbx - px * halfWidth, hby - py * halfWidth);
    g.lineTo(bx0 - px * halfWidth, by0 - py * halfWidth);
    g.closePath();
    g.fillPath();
  }

  // 3) 满蓄瞬间亮起内部指向双折线
  if (full) {
    const midX = originX + cos * (start + (bodyEnd - start) * 0.55);
    const midY = originY + sin * (start + (bodyEnd - start) * 0.55);
    g.lineStyle(2.0, 0xf8fafc, 0.92);
    g.beginPath();
    g.moveTo(midX - cos * 6 + px * 6, midY - sin * 6 + py * 6);
    g.lineTo(midX + cos * 3, midY + sin * 3);
    g.lineTo(midX - cos * 6 - px * 6, midY - sin * 6 - py * 6);
    g.strokePath();
  }
}

/**
 * 近战扇形蓄力一体化指示器（与右键扇形判定 1:1 对齐，扇面由内向外推进填满，贴地 depth = 2）
 */
export function drawFanChargeIndicator(
  g: Phaser.GameObjects.Graphics,
  originX: number,
  originY: number,
  angle: number,
  progress: number,
  radius: number,
  halfRad: number,
  color = 0x38bdf8
): void {
  const p = Phaser.Math.Clamp(progress, 0, 1);
  const full = p >= 0.98;
  const startR = 14;
  const a0 = angle - halfRad;
  const a1 = angle + halfRad;

  // 1) 完整扇形外轮廓（起手即可预判最大攻击距离与角度）
  g.fillStyle(color, full ? 0.14 : 0.08);
  g.beginPath();
  g.slice(originX, originY, radius, a0, a1, false);
  g.closePath();
  g.fillPath();

  g.lineStyle(full ? 2.2 : 1.3, full ? 0xf8fafc : color, full ? 0.94 : 0.58);
  g.beginPath();
  g.slice(originX, originY, radius, a0, a1, false);
  g.closePath();
  g.strokePath();

  // 2) 由内向外推进成型的扇形蓄力填充
  const curR = startR + (radius - startR) * p;
  if (curR > startR + 2) {
    g.fillStyle(color, full ? 0.36 : 0.25);
    g.beginPath();
    g.slice(originX, originY, curR, a0, a1, false);
    g.closePath();
    g.fillPath();

    // 推进前缘高亮弧线
    g.lineStyle(full ? 2.0 : 1.5, full ? 0xe0f2fe : color, full ? 0.95 : 0.78);
    g.beginPath();
    g.arc(originX, originY, curR, a0, a1, false);
    g.strokePath();
  }

  // 3) 满蓄时高亮中心指向线，提醒可释放
  if (full) {
    const midStart = radius * 0.28;
    const midEnd = radius * 0.78;
    g.lineStyle(2.0, 0xf8fafc, 0.9);
    g.beginPath();
    g.moveTo(originX + Math.cos(angle) * midStart, originY + Math.sin(angle) * midStart);
    g.lineTo(originX + Math.cos(angle) * midEnd, originY + Math.sin(angle) * midEnd);
    g.strokePath();
  }
}

/**
 * 消防斧右键蓄力一体化透视椭圆指示器（与旋风斩范围 1:1 对齐，从内往外填满，贴地 depth = 2）
 */
export function drawAxeSpinIndicator(
  g: Phaser.GameObjects.Graphics,
  originX: number,
  originY: number,
  progress: number,
  radius = 68
): void {
  const p = Phaser.Math.Clamp(progress, 0, 1);
  const full = p >= 0.98;
  const rx = radius;
  const ry = Math.round(radius * 0.56);
  const cy = originY + 8;

  // 外轮廓（预判最大旋风范围）
  g.fillStyle(0x1f2937, 0.14);
  g.fillEllipse(originX, cy, rx * 2, ry * 2);
  g.lineStyle(full ? 2.0 : 1.3, full ? 0xf8fafc : 0xcbd5e1, full ? 0.92 : 0.48);
  g.strokeEllipse(originX, cy, rx * 2, ry * 2);

  // 由内向外膨胀填充的蓄力面
  const irx = Math.max(4, rx * p);
  const iry = Math.max(2, ry * p);
  g.fillStyle(full ? 0xe2e8f0 : 0x94a3b8, full ? 0.24 : 0.18);
  g.fillEllipse(originX, cy, irx * 2, iry * 2);
  g.lineStyle(1.4, full ? 0xfde68a : 0xe2e8f0, full ? 0.85 : 0.5);
  g.strokeEllipse(originX, cy, irx * 2, iry * 2);
}

/**
 * 战术匕首右键满蓄滑步突进穿刺：写实克制的细锐破风线 + 贴地滑步轻尘
 */
export function spawnKnifeLungeVfx(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  angle: number,
  depth: number,
  len = 56
): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const px = -sin;
  const py = cos;
  const sx = originX + cos * 10;
  const sy = originY + sin * 10;

  // 贴地滑步扬尘（与地面同层级，绝不挡人）
  for (let i = 0; i < 3; i++) {
    const t = i * 0.35;
    const dust = scene.add
      .rectangle(originX + cos * (6 + i * 10) + px * Phaser.Math.FloatBetween(-4, 4), originY + 12 + sin * (6 + i * 8), 4, 2.5, 0xd6cfc2, 0.52 - t * 0.2)
      .setDepth(2);
    scene.tweens.add({
      targets: dust,
      y: dust.y - 3,
      scaleX: 1.7,
      alpha: 0,
      duration: 210,
      delay: i * 25,
      onComplete: () => dust.destroy(),
    });
  }

  // 两道克制冷白锐利破风贯穿线
  const g = scene.add.graphics().setPosition(sx, sy).setDepth(depth + 2);
  g.lineStyle(3.2, 0x94a3b8, 0.42);
  g.beginPath();
  g.moveTo(-cos * 14, -sin * 14);
  g.lineTo(cos * len, sin * len);
  g.strokePath();

  g.lineStyle(1.4, 0xf8fafc, 0.96);
  g.beginPath();
  g.moveTo(-cos * 4, -sin * 4);
  g.lineTo(cos * (len + 6), sin * (len + 6));
  g.strokePath();

  // 极细两侧破空丝线
  g.lineStyle(0.9, 0xe0f2fe, 0.65);
  g.beginPath();
  g.moveTo(px * 4 + cos * 4, py * 4 + sin * 4);
  g.lineTo(px * 2 + cos * (len * 0.8), py * 2 + sin * (len * 0.8));
  g.moveTo(-px * 4 + cos * 4, -py * 4 + sin * 4);
  g.lineTo(-px * 2 + cos * (len * 0.8), -py * 2 + sin * (len * 0.8));
  g.strokePath();

  scene.tweens.add({
    targets: g,
    x: sx + cos * 14,
    y: sy + sin * 14,
    alpha: 0,
    duration: 155,
    ease: 'Quad.Out',
    onComplete: () => g.destroy(),
  });
}

/**
 * 统一播放近战连击 VFX
 */
export function spawnMeleeComboVfx(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  angle: number,
  step: MeleeComboStep,
  depth: number,
  radiusBase = 34
): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const startOffset = step.rangeBonus > 14 ? 28 : 12;
  const fx = originX + cos * startOffset;
  const fy = originY + sin * startOffset;

  if (step.kind === 'bottle_swing') {
    const g = scene.add.graphics().setDepth(depth);
    const arcR = 38;
    g.lineStyle(5, step.trailColor, 0.45);
    g.beginPath();
    g.arc(originX, originY, arcR, angle - 0.85, angle + 0.85, false);
    g.strokePath();
    g.lineStyle(2.2, step.coreColor, 0.92);
    g.beginPath();
    g.arc(originX, originY, arcR - 2, angle - 0.75, angle + 0.75, false);
    g.strokePath();
    scene.tweens.add({
      targets: g,
      alpha: 0,
      duration: 190,
      ease: 'Quad.Out',
      onComplete: () => g.destroy(),
    });
    // 挥砸泼出的翠绿/琥珀色酒液飞沫
    const dropColors = [0x34d399, 0xfbbf24, 0xecfdf5, 0x10b981];
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const da = Phaser.Math.Linear(angle - 0.78, angle + 0.78, t) + Phaser.Math.FloatBetween(-0.1, 0.1);
      const sx = originX + Math.cos(da) * (arcR - 6);
      const sy = originY + Math.sin(da) * (arcR - 6);
      const dist = Phaser.Math.FloatBetween(12, 26);
      const drop = scene.add
        .circle(sx, sy, Phaser.Math.FloatBetween(1.6, 2.8), dropColors[i % dropColors.length], 0.9)
        .setDepth(depth + 1);
      scene.tweens.add({
        targets: drop,
        x: sx + Math.cos(da) * dist,
        y: sy + Math.sin(da) * dist + Phaser.Math.FloatBetween(3, 10),
        alpha: 0,
        scale: 0.4,
        duration: Phaser.Math.Between(190, 290),
        delay: Math.round(t * 50),
        ease: 'Quad.Out',
        onComplete: () => drop.destroy(),
      });
    }
    return;
  }
  if (step.kind === 'bottle_jab') {
    // 极短白绿碎瓶锋芒 + 碎玻璃碴迸溅
    spawnThrustVfx(scene, fx, fy, angle, step, depth, 28, 0);
    const tx = fx + cos * 28;
    const ty = fy + sin * 28;
    const shardColors = [0xecfdf5, 0x6ee7b7, 0x10b981];
    for (let i = 0; i < 6; i++) {
      const sa = angle + Phaser.Math.FloatBetween(-0.9, 0.9);
      const sd = Phaser.Math.FloatBetween(10, 24);
      const shard = scene.add
        .rectangle(tx, ty, Phaser.Math.FloatBetween(3.2, 5.5), Phaser.Math.FloatBetween(1.5, 2.4), shardColors[i % shardColors.length], 0.95)
        .setRotation(sa)
        .setDepth(depth + 2);
      scene.tweens.add({
        targets: shard,
        x: tx + Math.cos(sa) * sd,
        y: ty + Math.sin(sa) * sd + Phaser.Math.FloatBetween(-2, 6),
        angle: shard.angle + Phaser.Math.Between(-150, 150),
        alpha: 0,
        duration: Phaser.Math.Between(160, 260),
        ease: 'Quad.Out',
        onComplete: () => shard.destroy(),
      });
    }
    return;
  }
  if (step.kind === 'nail_bat_smash') {
    // 沉重木棕+橙红下砸弧光 + 少量地面扬尘
    spawnChopDownVfx(scene, fx, fy, angle, step, depth, Math.max(30, radiusBase + 2));
    const impactX = originX + cos * 38;
    const impactY = originY + 12 + sin * 34;
    const dustColors = [0xd6cfc2, 0xc2b299, 0xa89b84];
    for (let i = 0; i < 4; i++) {
      const da = angle + Phaser.Math.FloatBetween(-0.85, 0.85);
      const dist = Phaser.Math.FloatBetween(8, 18);
      const puff = scene.add
        .circle(impactX, impactY, Phaser.Math.FloatBetween(3, 5), dustColors[i % dustColors.length], 0.55)
        .setDepth(2);
      scene.tweens.add({
        targets: puff,
        x: impactX + Math.cos(da) * dist,
        y: impactY + Math.sin(da) * dist * 0.7 - 4,
        scale: 1.7,
        alpha: 0,
        duration: Phaser.Math.Between(220, 340),
        ease: 'Quad.Out',
        onComplete: () => puff.destroy(),
      });
    }
    return;
  }
  if (step.kind === 'guitar_strum' || step.kind === 'guitar_slap' || step.kind === 'guitar_chord') {
    const isChord = step.kind === 'guitar_chord';
    const isSlap = step.kind === 'guitar_slap';
    const g = scene.add.graphics().setDepth(depth);
    const arcR = isChord ? 58 : 48;
    const half = isChord ? 0.95 : 0.78;
    g.lineStyle(isChord ? 5.5 : 4, step.trailColor, isChord ? 0.55 : 0.44);
    g.beginPath();
    g.arc(originX, originY, arcR, angle - half, angle + half, false);
    g.strokePath();
    g.lineStyle(2.0, step.coreColor, 0.92);
    g.beginPath();
    g.arc(originX, originY, arcR - 3, angle - half * 0.85, angle + half * 0.85, false);
    g.strokePath();
    scene.tweens.add({
      targets: g,
      alpha: 0,
      duration: isChord ? 250 : 190,
      ease: 'Quad.Out',
      onComplete: () => g.destroy(),
    });

    // 重音和弦额外爆出一圈金色音波震环
    if (isChord) {
      const ix = originX + cos * 30;
      const iy = originY + sin * 28;
      const ring = scene.add.circle(ix, iy, 12, 0xfacc15, 0.2).setDepth(depth + 1);
      ring.setStrokeStyle(2.8, 0xfef08a, 0.95);
      scene.tweens.add({
        targets: ring,
        radius: 54,
        alpha: 0,
        duration: 300,
        ease: 'Quad.Out',
        onComplete: () => ring.destroy(),
      });
    }

    // 飘出 ♪ / ♫ 音符粒子
    const noteChars = ['♪', '♫'];
    const noteCount = isChord ? 6 : isSlap ? 3 : 4;
    for (let i = 0; i < noteCount; i++) {
      const na = isChord
        ? (Math.PI * 2 * i) / noteCount + Phaser.Math.FloatBetween(-0.2, 0.2)
        : Phaser.Math.Linear(angle - 0.65, angle + 0.65, i / (noteCount - 1));
      const sx = originX + Math.cos(na) * (isChord ? 24 : arcR - 8);
      const sy = originY + Math.sin(na) * (isChord ? 20 : arcR - 8);
      const note = scene.add
        .text(sx, sy, noteChars[i % 2], {
          fontSize: isChord ? '14px' : '12px',
          color: i % 2 === 0 ? '#fef08a' : '#f59e0b',
          fontStyle: 'bold',
          stroke: '#451a03',
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setDepth(depth + 3);
      scene.tweens.add({
        targets: note,
        x: sx + Math.cos(na) * Phaser.Math.FloatBetween(18, isChord ? 38 : 28),
        y: sy + Math.sin(na) * Phaser.Math.FloatBetween(12, isChord ? 28 : 20) - Phaser.Math.FloatBetween(10, 20),
        angle: Phaser.Math.Between(-24, 24),
        alpha: 0,
        duration: Phaser.Math.Between(360, 520),
        ease: 'Quad.Out',
        onComplete: () => note.destroy(),
      });
    }
    return;
  }
  if (step.kind === 'pipe_swing') {
    const g = scene.add.graphics().setDepth(depth);
    const arcR = 46;
    const half = 0.92;
    g.lineStyle(6, step.trailColor, 0.48);
    g.beginPath();
    g.arc(originX, originY, arcR, angle - half, angle + half, false);
    g.strokePath();
    g.lineStyle(3, 0x94a3b8, 0.65);
    g.beginPath();
    g.arc(originX, originY, arcR - 2, angle - half * 0.9, angle + half * 0.9, false);
    g.strokePath();
    g.lineStyle(1.8, step.coreColor, 0.95);
    g.beginPath();
    g.arc(originX, originY, arcR - 4, angle - half * 0.78, angle + half * 0.78, false);
    g.strokePath();
    scene.tweens.add({
      targets: g,
      alpha: 0,
      duration: 210,
      ease: 'Quad.Out',
      onComplete: () => g.destroy(),
    });
    // 甩出的铁锈碎屑与火星
    const rustCols = [0xc2410c, 0x9a3412, 0xfbbf24, 0x64748b];
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const ra = Phaser.Math.Linear(angle - 0.85, angle + 0.85, t) + Phaser.Math.FloatBetween(-0.1, 0.1);
      const sx = originX + Math.cos(ra) * (arcR - 4);
      const sy = originY + Math.sin(ra) * (arcR - 4);
      const sp = scene.add
        .rectangle(sx, sy, Phaser.Math.FloatBetween(3, 5.5), Phaser.Math.FloatBetween(1.6, 2.6), rustCols[i % rustCols.length], 0.92)
        .setRotation(ra)
        .setDepth(depth + 2);
      scene.tweens.add({
        targets: sp,
        x: sx + Math.cos(ra) * Phaser.Math.FloatBetween(12, 24),
        y: sy + Math.sin(ra) * Phaser.Math.FloatBetween(8, 18) + Phaser.Math.FloatBetween(2, 8),
        alpha: 0,
        duration: Phaser.Math.Between(180, 290),
        delay: Math.round(t * 45),
        ease: 'Quad.Out',
        onComplete: () => sp.destroy(),
      });
    }
    return;
  }
  if (step.kind === 'blade_arc_fast' || step.kind === 'katana_flash') {
    const isKatana = step.kind === 'katana_flash';
    const arcR = isKatana ? Math.max(46, radiusBase + 16) : 34;
    const half = isKatana ? 0.96 : 0.72;
    const g = scene.add.graphics().setDepth(depth + 1);
    g.lineStyle(isKatana ? 6 : 3.5, step.trailColor, isKatana ? 0.52 : 0.42);
    g.beginPath();
    g.arc(originX, originY, arcR, angle - half, angle + half, false);
    g.strokePath();
    g.lineStyle(isKatana ? 2.6 : 1.6, step.coreColor, 0.98);
    g.beginPath();
    g.arc(originX, originY, arcR - 2, angle - half * 0.9, angle + half * 0.9, false);
    g.strokePath();
    if (isKatana) {
      g.lineStyle(1.2, step.accentColor, 0.9);
      g.beginPath();
      g.moveTo(originX - cos * 6, originY - sin * 6);
      g.lineTo(originX + cos * (arcR + 12), originY + sin * (arcR + 12));
      g.strokePath();
    }
    scene.tweens.add({ targets: g, alpha: 0, duration: isKatana ? 200 : 140, ease: 'Quad.Out', onComplete: () => g.destroy() });
    for (let i = 0; i < (isKatana ? 6 : 4); i++) {
      const sa = Phaser.Math.Linear(angle - half * 0.85, angle + half * 0.85, i / (isKatana ? 5 : 3));
      const sx = originX + Math.cos(sa) * arcR;
      const sy = originY + Math.sin(sa) * arcR;
      const sp = scene.add.rectangle(sx, sy, isKatana ? 6 : 4, 1.5, i % 2 === 0 ? step.coreColor : step.accentColor, 0.95).setRotation(sa).setDepth(depth + 2);
      scene.tweens.add({ targets: sp, x: sx + Math.cos(sa) * 18, y: sy + Math.sin(sa) * 14, alpha: 0, duration: 170, ease: 'Quad.Out', onComplete: () => sp.destroy() });
    }
    return;
  }
  if (step.kind === 'hook_reap') {
    const arcR = Math.max(40, radiusBase + 10);
    const g = scene.add.graphics().setDepth(depth);
    g.lineStyle(5, step.trailColor, 0.5);
    g.beginPath();
    g.arc(originX, originY, arcR, angle + 1.05, angle - 0.85, true);
    g.strokePath();
    g.lineStyle(2.2, step.coreColor, 0.95);
    g.beginPath();
    g.arc(originX, originY, arcR - 3, angle + 0.95, angle - 0.78, true);
    g.strokePath();
    scene.tweens.add({ targets: g, alpha: 0, duration: 220, ease: 'Quad.Out', onComplete: () => g.destroy() });
    return;
  }
  if (step.kind === 'wood_sweep') {
    const arcR = Math.max(42, radiusBase + 12);
    const half = 0.95;
    const g = scene.add.graphics().setDepth(depth);
    g.lineStyle(6.5, step.trailColor, 0.36);
    g.beginPath();
    g.arc(originX, originY, arcR, angle - half, angle + half, false);
    g.strokePath();
    g.lineStyle(2.0, step.coreColor, 0.86);
    g.beginPath();
    g.arc(originX, originY, arcR - 2, angle - half * 0.85, angle + half * 0.85, false);
    g.strokePath();
    scene.tweens.add({ targets: g, alpha: 0, duration: 200, ease: 'Quad.Out', onComplete: () => g.destroy() });
    for (let i = 0; i < 5; i++) {
      const wa = Phaser.Math.Linear(angle - half * 0.8, angle + half * 0.8, i / 4);
      const wx = originX + Math.cos(wa) * (arcR - 4);
      const wy = originY + Math.sin(wa) * (arcR - 4);
      const chip = scene.add.rectangle(wx, wy, Phaser.Math.FloatBetween(3.5, 5.5), 2.2, i % 2 === 0 ? step.accentColor : 0xd6cfc2, 0.85).setRotation(wa + 0.4).setDepth(depth + 1);
      scene.tweens.add({ targets: chip, x: wx + Math.cos(wa) * 18, y: wy + Math.sin(wa) * 12 + 6, angle: chip.angle + 90, alpha: 0, duration: 260, ease: 'Quad.Out', onComplete: () => chip.destroy() });
    }
    return;
  }
  if (step.kind === 'saw_grind') {
    const cx = originX + cos * 34;
    const cy = originY + sin * 30;
    const buzz = scene.add.circle(cx, cy, 16, step.trailColor, 0.25).setDepth(depth + 1);
    buzz.setStrokeStyle(2.4, step.coreColor, 0.9);
    scene.tweens.add({ targets: buzz, scale: 1.45, alpha: 0, duration: 150, onComplete: () => buzz.destroy() });
    for (let i = 0; i < 7; i++) {
      const sa = angle + Phaser.Math.FloatBetween(-1.1, 1.1);
      const sp = scene.add.rectangle(cx, cy, Phaser.Math.FloatBetween(4, 7), 1.6, i % 2 === 0 ? 0xfef08a : step.accentColor, 0.98).setRotation(sa).setDepth(depth + 2);
      scene.tweens.add({ targets: sp, x: cx + Math.cos(sa) * Phaser.Math.FloatBetween(14, 30), y: cy + Math.sin(sa) * Phaser.Math.FloatBetween(12, 24), alpha: 0, duration: Phaser.Math.Between(120, 210), onComplete: () => sp.destroy() });
    }
    return;
  }
  if (step.kind === 'heavy_crush') {
    spawnChopDownVfx(scene, fx, fy, angle, step, depth, Math.max(36, radiusBase + 8));
    const ix = originX + cos * 42;
    const iy = originY + 10 + sin * 38;
    const ring = scene.add.circle(ix, iy, 10, step.trailColor, 0.22).setDepth(2);
    ring.setStrokeStyle(2.6, step.accentColor, 0.85);
    scene.tweens.add({ targets: ring, radius: 38, alpha: 0, duration: 240, ease: 'Quad.Out', onComplete: () => ring.destroy() });
    for (let i = 0; i < 5; i++) {
      const da = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const puff = scene.add.circle(ix, iy, Phaser.Math.FloatBetween(3.5, 5.5), 0xd6cfc2, 0.56).setDepth(2);
      scene.tweens.add({ targets: puff, x: ix + Math.cos(da) * 18, y: iy + Math.sin(da) * 12 - 5, scale: 1.7, alpha: 0, duration: 260, onComplete: () => puff.destroy() });
    }
    return;
  }
  if (step.kind === 'shock_ping') {
    const arcR = 42;
    const ping = scene.add.circle(originX + cos * 16, originY + sin * 14, 12, step.trailColor, 0.16).setDepth(depth + 1);
    ping.setStrokeStyle(2.8, step.coreColor, 0.95);
    scene.tweens.add({ targets: ping, radius: arcR, alpha: 0, duration: 220, ease: 'Quad.Out', onComplete: () => ping.destroy() });
    const g = scene.add.graphics().setDepth(depth + 2);
    g.lineStyle(2.2, 0x7dd3fc, 0.95);
    for (let i = 0; i < 3; i++) {
      const ba = angle + Phaser.Math.FloatBetween(-0.7, 0.7);
      const mx = originX + Math.cos(ba) * 22 + Phaser.Math.FloatBetween(-5, 5);
      const my = originY + Math.sin(ba) * 20 + Phaser.Math.FloatBetween(-5, 5);
      g.beginPath();
      g.moveTo(originX + cos * 10, originY + sin * 10);
      g.lineTo(mx, my);
      g.lineTo(originX + Math.cos(ba) * 40, originY + Math.sin(ba) * 36);
      g.strokePath();
    }
    scene.tweens.add({ targets: g, alpha: 0, duration: 150, onComplete: () => g.destroy() });
    return;
  }
  if (step.kind === 'hatchet_cleave') {
    spawnChopDownVfx(scene, fx, fy, angle, step, depth, 30);
    for (let i = 0; i < 4; i++) {
      const ca = angle + Phaser.Math.FloatBetween(-0.6, 0.6);
      const cx = originX + cos * 26;
      const cy = originY + sin * 24;
      const chip = scene.add.rectangle(cx, cy, 4, 2, i % 2 === 0 ? step.coreColor : step.accentColor, 0.9).setRotation(ca).setDepth(depth + 2);
      scene.tweens.add({ targets: chip, x: cx + Math.cos(ca) * 18, y: cy + Math.sin(ca) * 14 + 4, alpha: 0, duration: 190, onComplete: () => chip.destroy() });
    }
    return;
  }
  if (step.kind === 'thrust_high') {
    spawnThrustVfx(scene, fx, fy, angle, step, depth, radiusBase + 8, -3);
    return;
  }
  if (step.kind === 'thrust_low') {
    spawnThrustVfx(scene, fx, fy, angle, step, depth, radiusBase + 13, 3);
    return;
  }
  if (step.kind === 'chop_down') {
    spawnChopDownVfx(scene, fx, fy, angle, step, depth, radiusBase - 4);
    return;
  }
  if (step.kind === 'axe_slam') {
    spawnAxeImpactVfx(scene, originX, originY, angle, step, depth, 52);
    return;
  }
  if (step.kind === 'thrust') {
    spawnThrustVfx(scene, fx, fy, angle, step, depth, radiusBase + 18, 0);
    return;
  }
  if (step.kind === 'jab_left' || step.kind === 'jab_right') {
    const side = step.kind === 'jab_left' ? -1 : 1;
    spawnThrustVfx(scene, fx, fy, angle, step, depth, Math.max(20, radiusBase - 12), side * 4);
    return;
  }
}
