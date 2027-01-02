import type { ItemDefinition, ItemRarity } from './types';
import type { MeleeComboStep } from '@/game/systems/meleeVfx';

export type MeleeHeavyKind =
  | 'instant_bash'      // 瞬发重击（无需蓄力，如 #6 生锈铁管）
  | 'sweep_knockback'   // 范围横扫击退（如 #9 长木棍）
  | 'throw_drop'        // 投掷落地可捡回（如 #4 粗树枝）
  | 'throw_stick'       // 飞斧嵌入敌人，死亡掉落（如 #7 小战斧）
  | 'bullet_throw'      // 像子弹一样高速射出（如 #19 螺丝刀）
  | 'shield_bypass'     // 绕盾暗击无视格挡（如 #11 折弯铁管）
  | 'armor_shred'       // 拆甲重敲剥落护甲（如 #22 梅花扳手）
  | 'shield_break'      // 强力撬盾（如 #23 撬棍）
  | 'uppercut_launch'   // 由下往上上挑击飞第1个敌人（如 #29 金色军刀）
  | 'bleed_slash'       // 深划持续流血（如 #35 水果刀）
  | 'crit_snap'         // 推刃爆锋高暴击破轻甲（如 #12 美工刀）
  | 'stun_wave'         // 环形震波/音波震晕（如 #5 木吉他、#38 大锤）
  | 'deflect'           // 举锅弹反子弹（如 #24 平底锅）
  | 'chainsaw_saw'      // 持续锯割/推进（如 #8 圆锯锤、#15 橙色电锯）
  | 'dash_slash'        // 疾步穿刺/居合拔刀斩（如 #47 武士刀、#48 短太刀）
  | 'hook_pull'         // 长矛/镰刀拉回挑飞（如 #1 绑刀长矛、#10 镰刀）
  | 'homerun'           // 远距击飞轰退（如 #36 高尔夫、#41-43 球棍、#50 曲棍球）
  | 'throw_return'      // 已有独立回旋飞刀（#34 菜刀）
  | 'axe_spin'          // 已有独立旋风斩（#44 消防斧）
  | 'bottle_smash'      // 一次性砸瓶（#2 碎酒瓶）
  | 'heavy_slam';       // 通用重砸/斩击

export interface MeleeWeaponSpec {
  libId: number;
  id: string;
  name: string;
  rarity: ItemRarity;
  price: number;
  weightKg: number;
  gridW: number;
  gridH: number;
  damage: number;
  fireRateMs: number;
  range: number;
  knockbackPx: number;
  attackKind: MeleeComboStep['kind'];
  attackLabel: string;
  coreColor: number;
  trailColor: number;
  accentColor: number;
  maxDurability?: number;
  disposable?: boolean;
  maxStack?: number;
  heavyKind: MeleeHeavyKind;
  heavyName: string;
  heavyChargeMs: number; // 0 = 瞬发无需蓄力
  heavyDamageMult: number;
  heavyRange: number;
  heavyColor: number;
  heavyDesc: string;
  bleedSec?: number;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export const MELEE_WEAPON_SPECS: MeleeWeaponSpec[] = [
  { libId: 1, id: 'weapon_m01', name: '绑刀长矛', rarity: 'uncommon', price: 420, weightKg: 1.8, gridW: 2, gridH: 1, damage: 34, fireRateMs: 460, range: 106, knockbackPx: 22, attackKind: 'thrust_high', attackLabel: '远刺', coreColor: 0xf8fafc, trailColor: 0x94a3b8, accentColor: 0xcbd5e1, maxDurability: 70, heavyKind: 'hook_pull', heavyName: '穿刺挑回', heavyChargeMs: 450, heavyDamageMult: 1.65, heavyRange: 128, heavyColor: 0x38bdf8, heavyDesc: '猛刺穿透并将远处敌人拉近' },
  { libId: 2, id: 'weapon_bottle', name: '碎酒瓶', rarity: 'common', price: 60, weightKg: 0.35, gridW: 1, gridH: 1, damage: 52, fireRateMs: 320, range: 54, knockbackPx: 14, attackKind: 'thrust_high', attackLabel: '碎捅', coreColor: 0xecfdf5, trailColor: 0x34d399, accentColor: 0x10b981, disposable: true, maxStack: 10, heavyKind: 'bottle_smash', heavyName: '抛掷碎瓶', heavyChargeMs: 0, heavyDamageMult: 1.0, heavyRange: 190, heavyColor: 0x34d399, heavyDesc: '按住右键瞄准范围圈，松手抛掷生成 5 秒碎玻璃减速伤害区', bleedSec: 5 },
  { libId: 3, id: 'weapon_m03', name: '木质钉棒', rarity: 'uncommon', price: 320, weightKg: 1.6, gridW: 2, gridH: 1, damage: 36, fireRateMs: 480, range: 66, knockbackPx: 26, attackKind: 'chop_down', attackLabel: '钉击', coreColor: 0xfff7ed, trailColor: 0xd97706, accentColor: 0xef4444, maxDurability: 65, heavyKind: 'heavy_slam', heavyName: '跃起钉砸', heavyChargeMs: 480, heavyDamageMult: 1.7, heavyRange: 115, heavyColor: 0xef4444, heavyDesc: '按住右键移动落点圈，满蓄变红后松手跃起砸地击退并流血', bleedSec: 3 },
  { libId: 4, id: 'weapon_m04', name: '粗树枝', rarity: 'common', price: 30, weightKg: 0.8, gridW: 2, gridH: 1, damage: 18, fireRateMs: 340, range: 60, knockbackPx: 12, attackKind: 'chop_down', attackLabel: '乱抽', coreColor: 0xfef3c7, trailColor: 0xa16207, accentColor: 0xd97706, disposable: true, maxStack: 5, heavyKind: 'throw_drop', heavyName: '投掷树枝', heavyChargeMs: 0, heavyDamageMult: 1.5, heavyRange: 210, heavyColor: 0xd97706, heavyDesc: '扔出砸中敌人后落到地面，可走近再捡起' },
  { libId: 5, id: 'weapon_m05', name: '木吉他', rarity: 'rare', price: 520, weightKg: 2.0, gridW: 2, gridH: 1, damage: 30, fireRateMs: 470, range: 82, knockbackPx: 28, attackKind: 'chop_down', attackLabel: '横拍', coreColor: 0xfef9c3, trailColor: 0xf59e0b, accentColor: 0xfde047, maxDurability: 45, heavyKind: 'stun_wave', heavyName: '摇滚弹奏', heavyChargeMs: 0, heavyDamageMult: 0.4, heavyRange: 112, heavyColor: 0xfacc15, heavyDesc: '按住右键持续弹吉他，音波不断击退周围敌人并飘散音符（每 2 秒消耗 1 点耐久）' },
  { libId: 6, id: 'weapon_m06', name: '生锈铁管', rarity: 'common', price: 180, weightKg: 1.7, gridW: 2, gridH: 1, damage: 32, fireRateMs: 460, range: 68, knockbackPx: 24, attackKind: 'chop_down', attackLabel: '直抡', coreColor: 0xf1f5f9, trailColor: 0x9a3412, accentColor: 0xc2410c, maxDurability: 90, heavyKind: 'heavy_slam', heavyName: '蓄力重砸', heavyChargeMs: 420, heavyDamageMult: 1.85, heavyRange: 84, heavyColor: 0xf97316, heavyDesc: '按住右键铁管直立胸前蓄力发抖，松手向下狠狠砸地' },
  { libId: 7, id: 'weapon_m07', name: '小战斧', rarity: 'uncommon', price: 460, weightKg: 1.3, gridW: 1, gridH: 1, damage: 38, fireRateMs: 440, range: 62, knockbackPx: 22, attackKind: 'chop_down', attackLabel: '斜劈', coreColor: 0xf8fafc, trailColor: 0x64748b, accentColor: 0xef4444, maxDurability: 95, heavyKind: 'throw_stick', heavyName: '飞斧嵌入', heavyChargeMs: 420, heavyDamageMult: 2.0, heavyRange: 230, heavyColor: 0xef4444, heavyDesc: '掷出短斧嵌入敌人身上，死亡后掉落地面拾回' },
  { libId: 8, id: 'weapon_m08', name: '圆锯锤', rarity: 'epic', price: 1180, weightKg: 2.6, gridW: 2, gridH: 1, damage: 46, fireRateMs: 560, range: 68, knockbackPx: 26, attackKind: 'axe_slam', attackLabel: '齿轮砸', coreColor: 0xf8fafc, trailColor: 0xef4444, accentColor: 0xf97316, maxDurability: 105, heavyKind: 'chainsaw_saw', heavyName: '过载锯割', heavyChargeMs: 0, heavyDamageMult: 0.75, heavyRange: 74, heavyColor: 0xf97316, heavyDesc: '锯盘前伸高速旋转，持续绞杀贴脸敌人', bleedSec: 3 },
  { libId: 9, id: 'weapon_m09', name: '长木棍', rarity: 'common', price: 140, weightKg: 1.2, gridW: 2, gridH: 1, damage: 22, fireRateMs: 390, range: 86, knockbackPx: 30, attackKind: 'thrust_high', attackLabel: '拨打', coreColor: 0xfef3c7, trailColor: 0xa16207, accentColor: 0xca8a04, maxDurability: 75, heavyKind: 'sweep_knockback', heavyName: '范围横扫', heavyChargeMs: 360, heavyDamageMult: 1.35, heavyRange: 98, heavyColor: 0xfbbf24, heavyDesc: '大扇形挥扫将面前所有敌人击退回去' },
  { libId: 10, id: 'weapon_m10', name: '镰刀', rarity: 'uncommon', price: 390, weightKg: 1.1, gridW: 1, gridH: 1, damage: 34, fireRateMs: 410, range: 70, knockbackPx: -12, attackKind: 'chop_down', attackLabel: '勾割', coreColor: 0xf8fafc, trailColor: 0x94a3b8, accentColor: 0x38bdf8, maxDurability: 80, heavyKind: 'hook_pull', heavyName: '收割半月', heavyChargeMs: 460, heavyDamageMult: 1.8, heavyRange: 88, heavyColor: 0x38bdf8, heavyDesc: '大圈勾斩拉近并斩杀残血目标' },
  { libId: 11, id: 'weapon_m11', name: '折弯铁管', rarity: 'uncommon', price: 290, weightKg: 1.5, gridW: 2, gridH: 1, damage: 30, fireRateMs: 430, range: 64, knockbackPx: 18, attackKind: 'chop_down', attackLabel: '钩击', coreColor: 0xe2e8f0, trailColor: 0x64748b, accentColor: 0xf59e0b, maxDurability: 85, heavyKind: 'shield_bypass', heavyName: '绕盾暗击', heavyChargeMs: 320, heavyDamageMult: 1.75, heavyRange: 72, heavyColor: 0xf59e0b, heavyDesc: '绕过敌方正面盾牌直接击打弱点并打断蓄力' },
  { libId: 12, id: 'weapon_m12', name: '美工刀', rarity: 'common', price: 160, weightKg: 0.25, gridW: 1, gridH: 1, damage: 20, fireRateMs: 240, range: 48, knockbackPx: 6, attackKind: 'thrust_high', attackLabel: '划切', coreColor: 0xfef9c3, trailColor: 0xfacc15, accentColor: 0xef4444, maxDurability: 55, heavyKind: 'crit_snap', heavyName: '推刃爆锋', heavyChargeMs: 350, heavyDamageMult: 2.4, heavyRange: 58, heavyColor: 0xfacc15, heavyDesc: '推出新刀片，暴击流血飙升并破轻甲', bleedSec: 3 },
  { libId: 13, id: 'weapon_m13', name: '猎刀', rarity: 'uncommon', price: 420, weightKg: 0.6, gridW: 1, gridH: 1, damage: 32, fireRateMs: 310, range: 54, knockbackPx: 10, attackKind: 'thrust_high', attackLabel: '斜割', coreColor: 0xf8fafc, trailColor: 0xef4444, accentColor: 0xf87171, maxDurability: 90, heavyKind: 'bleed_slash', heavyName: '放血刺入', heavyChargeMs: 420, heavyDamageMult: 1.65, heavyRange: 64, heavyColor: 0xdc2626, heavyDesc: '扎入弱点施加持续 5 秒重度流血', bleedSec: 5 },
  { libId: 14, id: 'weapon_m14', name: '手锯', rarity: 'uncommon', price: 340, weightKg: 0.9, gridW: 2, gridH: 1, damage: 28, fireRateMs: 460, range: 58, knockbackPx: 10, attackKind: 'thrust_low', attackLabel: '锯拉', coreColor: 0xfef9c3, trailColor: 0xf97316, accentColor: 0x94a3b8, maxDurability: 85, heavyKind: 'armor_shred', heavyName: '锯断护盾', heavyChargeMs: 420, heavyDamageMult: 1.5, heavyRange: 66, heavyColor: 0xf97316, heavyDesc: '对持盾/高甲敌人造成额外破甲' },
  { libId: 15, id: 'weapon_m15', name: '橙色电锯', rarity: 'legendary', price: 2200, weightKg: 4.5, gridW: 2, gridH: 1, damage: 42, fireRateMs: 260, range: 66, knockbackPx: 14, attackKind: 'thrust_high', attackLabel: '点锯', coreColor: 0xfff7ed, trailColor: 0xf97316, accentColor: 0xef4444, maxDurability: 150, heavyKind: 'chainsaw_saw', heavyName: '狂暴推土机', heavyChargeMs: 0, heavyDamageMult: 0.85, heavyRange: 72, heavyColor: 0xff5722, heavyDesc: '按住持续发动电锯缓慢推进绞碎敌人', bleedSec: 2 },
  { libId: 16, id: 'weapon_m16', name: '十字长剑', rarity: 'rare', price: 920, weightKg: 1.9, gridW: 2, gridH: 1, damage: 42, fireRateMs: 420, range: 76, knockbackPx: 20, attackKind: 'chop_down', attackLabel: '剑舞', coreColor: 0xf8fafc, trailColor: 0xfbbf24, accentColor: 0x60a5fa, maxDurability: 110, heavyKind: 'deflect', heavyName: '骑士架势', heavyChargeMs: 420, heavyDamageMult: 1.7, heavyRange: 88, heavyColor: 0x60a5fa, heavyDesc: '蓄力格挡并向前挥出剑气' },
  { libId: 17, id: 'weapon_m17', name: '战术短匕', rarity: 'uncommon', price: 380, weightKg: 0.45, gridW: 1, gridH: 1, damage: 28, fireRateMs: 270, range: 52, knockbackPx: 10, attackKind: 'thrust_high', attackLabel: '疾刺', coreColor: 0xf8fafc, trailColor: 0x38bdf8, accentColor: 0x94a3b8, maxDurability: 100, heavyKind: 'dash_slash', heavyName: '滑步突刺', heavyChargeMs: 420, heavyDamageMult: 1.8, heavyRange: 108, heavyColor: 0x38bdf8, heavyDesc: '蓄力后高速突进穿刺' },
  { libId: 18, id: 'weapon_m18', name: '短弯刀', rarity: 'uncommon', price: 460, weightKg: 0.85, gridW: 1, gridH: 1, damage: 30, fireRateMs: 300, range: 58, knockbackPx: 12, attackKind: 'chop_down', attackLabel: '弧斩', coreColor: 0xfef9c3, trailColor: 0xf59e0b, accentColor: 0xfb923c, maxDurability: 85, heavyKind: 'bleed_slash', heavyName: '回旋二连', heavyChargeMs: 400, heavyDamageMult: 1.7, heavyRange: 66, heavyColor: 0xfb923c, heavyDesc: '交叉挥出 X 形刀光附带流血', bleedSec: 3 },
  { libId: 19, id: 'weapon_m19', name: '螺丝刀', rarity: 'common', price: 55, weightKg: 0.2, gridW: 1, gridH: 1, damage: 26, fireRateMs: 260, range: 48, knockbackPx: 8, attackKind: 'thrust_high', attackLabel: '快捅', coreColor: 0xfef3c7, trailColor: 0xf59e0b, accentColor: 0x64748b, disposable: true, maxStack: 8, heavyKind: 'bullet_throw', heavyName: '高速射出', heavyChargeMs: 0, heavyDamageMult: 1.9, heavyRange: 300, heavyColor: 0xfbbf24, heavyDesc: '像子弹一样笔直高速射出，穿透轻甲打断施法' },
  { libId: 20, id: 'weapon_m20', name: '重砍刀', rarity: 'rare', price: 780, weightKg: 1.8, gridW: 2, gridH: 1, damage: 48, fireRateMs: 520, range: 74, knockbackPx: 26, attackKind: 'axe_slam', attackLabel: '重劈', coreColor: 0xf8fafc, trailColor: 0xef4444, accentColor: 0x94a3b8, maxDurability: 105, heavyKind: 'heavy_slam', heavyName: '蓄力断头劈', heavyChargeMs: 560, heavyDamageMult: 2.1, heavyRange: 84, heavyColor: 0xdc2626, heavyDesc: '高举劈落，对轻甲生物伤害翻倍' },
  { libId: 21, id: 'weapon_m21', name: '管钳扳手', rarity: 'uncommon', price: 420, weightKg: 2.1, gridW: 2, gridH: 1, damage: 38, fireRateMs: 510, range: 64, knockbackPx: 28, attackKind: 'chop_down', attackLabel: '重敲', coreColor: 0xf8fafc, trailColor: 0xdc2626, accentColor: 0x94a3b8, maxDurability: 120, heavyKind: 'armor_shred', heavyName: '钳制缴械', heavyChargeMs: 460, heavyDamageMult: 1.6, heavyRange: 72, heavyColor: 0xdc2626, heavyDesc: '夹甩敌方武器令其 2 秒无法攻击' },
  { libId: 22, id: 'weapon_m22', name: '梅花扳手', rarity: 'uncommon', price: 360, weightKg: 1.4, gridW: 1, gridH: 1, damage: 30, fireRateMs: 390, range: 58, knockbackPx: 18, attackKind: 'chop_down', attackLabel: '甩击', coreColor: 0xf1f5f9, trailColor: 0x60a5fa, accentColor: 0x94a3b8, maxDurability: 115, heavyKind: 'armor_shred', heavyName: '拆甲重敲', heavyChargeMs: 440, heavyDamageMult: 1.55, heavyRange: 66, heavyColor: 0x38bdf8, heavyDesc: '狠拧装甲连接处剥落一段护甲并附加 4 秒易伤' },
  { libId: 23, id: 'weapon_m23', name: '撬棍', rarity: 'rare', price: 540, weightKg: 1.9, gridW: 2, gridH: 1, damage: 38, fireRateMs: 450, range: 66, knockbackPx: 26, attackKind: 'chop_down', attackLabel: '平撬', coreColor: 0xf8fafc, trailColor: 0xef4444, accentColor: 0x64748b, maxDurability: 130, heavyKind: 'shield_break', heavyName: '强力撬盾', heavyChargeMs: 460, heavyDamageMult: 1.75, heavyRange: 74, heavyColor: 0xef4444, heavyDesc: '重砸直接击碎或大幅削减敌人护盾值' },
  { libId: 24, id: 'weapon_m24', name: '平底锅', rarity: 'rare', price: 660, weightKg: 2.0, gridW: 1, gridH: 1, damage: 36, fireRateMs: 470, range: 58, knockbackPx: 32, attackKind: 'chop_down', attackLabel: '爆头', coreColor: 0xfef9c3, trailColor: 0x94a3b8, accentColor: 0xfacc15, maxDurability: 110, heavyKind: 'deflect', heavyName: '绝对防御弹反', heavyChargeMs: 400, heavyDamageMult: 1.4, heavyRange: 68, heavyColor: 0xfacc15, heavyDesc: '举锅蓄力反弹正面飞来的子弹' },
  { libId: 25, id: 'weapon_m25', name: '干草叉', rarity: 'uncommon', price: 310, weightKg: 1.7, gridW: 2, gridH: 1, damage: 32, fireRateMs: 450, range: 90, knockbackPx: 26, attackKind: 'thrust_high', attackLabel: '三齿戳', coreColor: 0xf1f5f9, trailColor: 0xa16207, accentColor: 0x94a3b8, maxDurability: 75, heavyKind: 'hook_pull', heavyName: '串烧挑飞', heavyChargeMs: 480, heavyDamageMult: 1.7, heavyRange: 102, heavyColor: 0xf59e0b, heavyDesc: '挑起前方敌人并向后甩飞' },
  { libId: 26, id: 'weapon_m26', name: '铁铲', rarity: 'uncommon', price: 390, weightKg: 2.1, gridW: 2, gridH: 1, damage: 36, fireRateMs: 500, range: 76, knockbackPx: 34, attackKind: 'chop_down', attackLabel: '拍击', coreColor: 0xf1f5f9, trailColor: 0x78716c, accentColor: 0xd6d3d1, maxDurability: 125, heavyKind: 'sweep_knockback', heavyName: '扬土致盲', heavyChargeMs: 460, heavyDamageMult: 1.45, heavyRange: 96, heavyColor: 0xd6b174, heavyDesc: '扬出泥沙扇面致盲并减速敌人 2 秒' },
  { libId: 27, id: 'weapon_m27', name: '军绿工兵铲', rarity: 'rare', price: 680, weightKg: 1.8, gridW: 2, gridH: 1, damage: 42, fireRateMs: 460, range: 72, knockbackPx: 30, attackKind: 'chop_down', attackLabel: '双切', coreColor: 0xecfdf5, trailColor: 0x4d7c0f, accentColor: 0x84cc16, maxDurability: 140, heavyKind: 'throw_drop', heavyName: '战术掷铲', heavyChargeMs: 460, heavyDamageMult: 1.9, heavyRange: 200, heavyColor: 0x84cc16, heavyDesc: '重掷工兵铲破甲击退，落地可拾回' },
  { libId: 28, id: 'weapon_m28', name: '海盗军刀', rarity: 'rare', price: 760, weightKg: 1.3, gridW: 2, gridH: 1, damage: 38, fireRateMs: 360, range: 70, knockbackPx: 18, attackKind: 'chop_down', attackLabel: '弧斩', coreColor: 0xf8fafc, trailColor: 0x38bdf8, accentColor: 0x94a3b8, maxDurability: 95, heavyKind: 'dash_slash', heavyName: '跳帮突进', heavyChargeMs: 440, heavyDamageMult: 1.75, heavyRange: 96, heavyColor: 0x38bdf8, heavyDesc: '斜向上挑并跨步贴近目标' },
  { libId: 29, id: 'weapon_m29', name: '金色军刀', rarity: 'epic', price: 1680, weightKg: 1.4, gridW: 2, gridH: 1, damage: 44, fireRateMs: 340, range: 74, knockbackPx: 22, attackKind: 'chop_down', attackLabel: '金闪', coreColor: 0xfffbeb, trailColor: 0xfacc15, accentColor: 0xf59e0b, maxDurability: 120, heavyKind: 'uppercut_launch', heavyName: '黄金上挑斩', heavyChargeMs: 420, heavyDamageMult: 2.0, heavyRange: 84, heavyColor: 0xfacc15, heavyDesc: '由下往上的华丽上挑斩击，击飞面前第 1 个敌人' },
  { libId: 30, id: 'weapon_m30', name: '鹤嘴锄', rarity: 'rare', price: 720, weightKg: 2.6, gridW: 2, gridH: 1, damage: 48, fireRateMs: 620, range: 70, knockbackPx: 28, attackKind: 'axe_slam', attackLabel: '凿击', coreColor: 0xf1f5f9, trailColor: 0x64748b, accentColor: 0x38bdf8, maxDurability: 135, heavyKind: 'armor_shred', heavyName: '碎岩重镐', heavyChargeMs: 560, heavyDamageMult: 2.1, heavyRange: 80, heavyColor: 0x38bdf8, heavyDesc: '垂直砸落无视 50% 护甲并震出碎石 AOE' },
  { libId: 31, id: 'weapon_m31', name: '直刃砍刀', rarity: 'uncommon', price: 480, weightKg: 1.2, gridW: 2, gridH: 1, damage: 36, fireRateMs: 380, range: 68, knockbackPx: 18, attackKind: 'chop_down', attackLabel: '斜劈', coreColor: 0xf8fafc, trailColor: 0x22c55e, accentColor: 0x94a3b8, maxDurability: 95, heavyKind: 'dash_slash', heavyName: '疾步斩草', heavyChargeMs: 400, heavyDamageMult: 1.7, heavyRange: 92, heavyColor: 0x22c55e, heavyDesc: '旋转向前冲刺一格清空低血小怪' },
  { libId: 32, id: 'weapon_m32', name: '厨房长刀', rarity: 'common', price: 210, weightKg: 0.65, gridW: 1, gridH: 1, damage: 26, fireRateMs: 280, range: 54, knockbackPx: 10, attackKind: 'chop_down', attackLabel: '快切', coreColor: 0xf8fafc, trailColor: 0xcbd5e1, accentColor: 0xf87171, maxDurability: 70, heavyKind: 'bleed_slash', heavyName: '精准剔骨', heavyChargeMs: 380, heavyDamageMult: 1.9, heavyRange: 62, heavyColor: 0xef4444, heavyDesc: '高暴击剔骨重划，背身伤害翻倍', bleedSec: 4 },
  { libId: 33, id: 'weapon_m33', name: '短刀', rarity: 'common', price: 190, weightKg: 0.4, gridW: 1, gridH: 1, damage: 24, fireRateMs: 250, range: 48, knockbackPx: 8, attackKind: 'thrust_high', attackLabel: '轻戳', coreColor: 0xf8fafc, trailColor: 0x4ade80, accentColor: 0x94a3b8, maxDurability: 65, heavyKind: 'bullet_throw', heavyName: '袖箭飞刀', heavyChargeMs: 280, heavyDamageMult: 1.6, heavyRange: 200, heavyColor: 0x4ade80, heavyDesc: '短距疾速甩出飞刀' },
  { libId: 34, id: 'weapon_cleaver', name: '菜刀', rarity: 'rare', price: 680, weightKg: 0.9, gridW: 1, gridH: 1, damage: 34, fireRateMs: 360, range: 62, knockbackPx: 18, attackKind: 'chop_down', attackLabel: '剁切', coreColor: 0xf8fafc, trailColor: 0xe2e8f0, accentColor: 0xfacc15, maxDurability: 80, heavyKind: 'throw_return', heavyName: '回旋飞刀', heavyChargeMs: 480, heavyDamageMult: 1.9, heavyRange: 150, heavyColor: 0xfacc15, heavyDesc: '蓄满高速旋转扔出 150px 再飞回（已实装）' },
  { libId: 35, id: 'weapon_m35', name: '水果刀', rarity: 'common', price: 45, weightKg: 0.15, gridW: 1, gridH: 1, damage: 22, fireRateMs: 220, range: 44, knockbackPx: 6, attackKind: 'thrust_high', attackLabel: '快扎', coreColor: 0xfff1f2, trailColor: 0xf43f5e, accentColor: 0xe11d48, disposable: true, maxStack: 6, heavyKind: 'bleed_slash', heavyName: '深划流血', heavyChargeMs: 0, heavyDamageMult: 1.3, heavyRange: 54, heavyColor: 0xe11d48, heavyDesc: '造成持续 5 秒流血效果', bleedSec: 5 },
  { libId: 36, id: 'weapon_m36', name: '高尔夫球杆', rarity: 'uncommon', price: 340, weightKg: 1.1, gridW: 2, gridH: 1, damage: 28, fireRateMs: 400, range: 76, knockbackPx: 36, attackKind: 'chop_down', attackLabel: '推杆', coreColor: 0xf8fafc, trailColor: 0x94a3b8, accentColor: 0x38bdf8, maxDurability: 65, heavyKind: 'homerun', heavyName: '一杆进洞', heavyChargeMs: 480, heavyDamageMult: 1.65, heavyRange: 88, heavyColor: 0x38bdf8, heavyDesc: '大挥杆把低血怪或道具高速轰飞' },
  { libId: 37, id: 'weapon_m37', name: '黑色警棍', rarity: 'rare', price: 620, weightKg: 1.0, gridW: 1, gridH: 1, damage: 30, fireRateMs: 310, range: 58, knockbackPx: 22, attackKind: 'chop_down', attackLabel: '快甩', coreColor: 0xe0f2fe, trailColor: 0x38bdf8, accentColor: 0x60a5fa, maxDurability: 105, heavyKind: 'stun_wave', heavyName: '防暴电击', heavyChargeMs: 420, heavyDamageMult: 1.6, heavyRange: 68, heavyColor: 0x38bdf8, heavyDesc: '棍头蓝白电弧麻痹定身 1.2 秒' },
  { libId: 38, id: 'weapon_m38', name: '重型大锤', rarity: 'epic', price: 1380, weightKg: 4.2, gridW: 2, gridH: 1, damage: 68, fireRateMs: 820, range: 78, knockbackPx: 46, attackKind: 'axe_slam', attackLabel: '重砸', coreColor: 0xfff7ed, trailColor: 0xdc2626, accentColor: 0xfacc15, maxDurability: 160, heavyKind: 'stun_wave', heavyName: '地裂震波', heavyChargeMs: 700, heavyDamageMult: 2.1, heavyRange: 110, heavyColor: 0xf97316, heavyDesc: '重锤砸地激起圆形冲击波震飞四周' },
  { libId: 39, id: 'weapon_m39', name: '羊角小锤', rarity: 'common', price: 220, weightKg: 1.1, gridW: 1, gridH: 1, damage: 28, fireRateMs: 380, range: 52, knockbackPx: 20, attackKind: 'chop_down', attackLabel: '敲打', coreColor: 0xf1f5f9, trailColor: 0xa16207, accentColor: 0xef4444, maxDurability: 90, heavyKind: 'bleed_slash', heavyName: '羊角勾拔', heavyChargeMs: 400, heavyDamageMult: 1.6, heavyRange: 60, heavyColor: 0xef4444, heavyDesc: '重勾造成流血并减速目标', bleedSec: 3 },
  { libId: 40, id: 'weapon_m40', name: '三叉短刃', rarity: 'rare', price: 780, weightKg: 0.9, gridW: 1, gridH: 1, damage: 34, fireRateMs: 290, range: 56, knockbackPx: 14, attackKind: 'thrust_high', attackLabel: '快刺', coreColor: 0xf8fafc, trailColor: 0x94a3b8, accentColor: 0xfbbf24, maxDurability: 95, heavyKind: 'deflect', heavyName: '架刀反震', heavyChargeMs: 380, heavyDamageMult: 1.5, heavyRange: 64, heavyColor: 0xfbbf24, heavyDesc: '进入格挡架势震退并反伤近战攻击' },
  { libId: 41, id: 'weapon_m41', name: '木质棒球棍', rarity: 'uncommon', price: 310, weightKg: 1.3, gridW: 2, gridH: 1, damage: 32, fireRateMs: 440, range: 68, knockbackPx: 34, attackKind: 'chop_down', attackLabel: '挥棒', coreColor: 0xfef3c7, trailColor: 0xd97706, accentColor: 0xfbbf24, maxDurability: 75, heavyKind: 'homerun', heavyName: '全垒打', heavyChargeMs: 520, heavyDamageMult: 1.9, heavyRange: 80, heavyColor: 0xfbbf24, heavyDesc: '重击轰飞敌人撞倒沿途同类' },
  { libId: 42, id: 'weapon_m42', name: '铁丝网棒球棍', rarity: 'rare', price: 690, weightKg: 1.6, gridW: 2, gridH: 1, damage: 40, fireRateMs: 460, range: 70, knockbackPx: 36, attackKind: 'chop_down', attackLabel: '撕裂挥', coreColor: 0xfff1f2, trailColor: 0xef4444, accentColor: 0xdc2626, maxDurability: 95, heavyKind: 'homerun', heavyName: '嗜血本垒打', heavyChargeMs: 520, heavyDamageMult: 2.0, heavyRange: 82, heavyColor: 0xdc2626, heavyDesc: '轰飞敌人并施加 4 秒重度流血', bleedSec: 4 },
  { libId: 43, id: 'weapon_m43', name: '铝制棒球棍', rarity: 'rare', price: 580, weightKg: 1.2, gridW: 2, gridH: 1, damage: 34, fireRateMs: 390, range: 68, knockbackPx: 38, attackKind: 'chop_down', attackLabel: '叮击', coreColor: 0xf8fafc, trailColor: 0x38bdf8, accentColor: 0xcbd5e1, maxDurability: 120, heavyKind: 'stun_wave', heavyName: '音爆强打', heavyChargeMs: 460, heavyDamageMult: 1.7, heavyRange: 86, heavyColor: 0x38bdf8, heavyDesc: '发出高频金属震鸣击退并僵直四周' },
  { libId: 44, id: 'weapon_fire_axe', name: '消防斧', rarity: 'rare', price: 880, weightKg: 2.2, gridW: 2, gridH: 1, damage: 58, fireRateMs: 650, range: 72, knockbackPx: 42, attackKind: 'axe_slam', attackLabel: '重砸', coreColor: 0xfff7ed, trailColor: 0xdc2626, accentColor: 0xf97316, maxDurability: 120, heavyKind: 'axe_spin', heavyName: '蓄力旋风斩', heavyChargeMs: 800, heavyDamageMult: 2.0, heavyRange: 70, heavyColor: 0xf97316, heavyDesc: '满蓄 360° 狂暴横扫击飞四周（已实装）' },
  { libId: 45, id: 'weapon_m45', name: '野营手斧', rarity: 'uncommon', price: 420, weightKg: 1.2, gridW: 1, gridH: 1, damage: 38, fireRateMs: 450, range: 60, knockbackPx: 24, attackKind: 'chop_down', attackLabel: '劈柴', coreColor: 0xf8fafc, trailColor: 0xd97706, accentColor: 0xef4444, maxDurability: 90, heavyKind: 'heavy_slam', heavyName: '回旋劈斩', heavyChargeMs: 460, heavyDamageMult: 1.85, heavyRange: 70, heavyColor: 0xef4444, heavyDesc: '迈步小跳劈出重击' },
  { libId: 46, id: 'weapon_m46', name: '迷你手斧', rarity: 'common', price: 260, weightKg: 0.7, gridW: 1, gridH: 1, damage: 28, fireRateMs: 320, range: 52, knockbackPx: 14, attackKind: 'chop_down', attackLabel: '短劈', coreColor: 0xf8fafc, trailColor: 0x94a3b8, accentColor: 0x64748b, maxDurability: 75, heavyKind: 'bullet_throw', heavyName: '连掷飞斧', heavyChargeMs: 320, heavyDamageMult: 1.8, heavyRange: 210, heavyColor: 0x94a3b8, heavyDesc: '快速短距飞掷暴击' },
  { libId: 47, id: 'weapon_m47', name: '武士刀', rarity: 'legendary', price: 1980, weightKg: 1.3, gridW: 2, gridH: 1, damage: 46, fireRateMs: 340, range: 82, knockbackPx: 20, attackKind: 'chop_down', attackLabel: '居合斩', coreColor: 0xffffff, trailColor: 0x38bdf8, accentColor: 0xfef08a, maxDurability: 100, heavyKind: 'dash_slash', heavyName: '居合拔刀斩', heavyChargeMs: 580, heavyDamageMult: 2.3, heavyRange: 132, heavyColor: 0xffffff, heavyDesc: '蓄力收刀闪身穿过敌人拉出延迟剑线', bleedSec: 3 },
  { libId: 48, id: 'weapon_m48', name: '短太刀', rarity: 'epic', price: 1120, weightKg: 0.9, gridW: 1, gridH: 1, damage: 38, fireRateMs: 280, range: 64, knockbackPx: 14, attackKind: 'chop_down', attackLabel: '疾斩', coreColor: 0xffffff, trailColor: 0x818cf8, accentColor: 0xc4b5fd, maxDurability: 85, heavyKind: 'dash_slash', heavyName: '影步折返', heavyChargeMs: 420, heavyDamageMult: 1.9, heavyRange: 100, heavyColor: 0x818cf8, heavyDesc: '突进砍击后敏捷折返风筝' },
  { libId: 49, id: 'weapon_m49', name: '宽板木棒', rarity: 'common', price: 120, weightKg: 1.5, gridW: 2, gridH: 1, damage: 26, fireRateMs: 480, range: 66, knockbackPx: 30, attackKind: 'chop_down', attackLabel: '拍打', coreColor: 0xfef3c7, trailColor: 0x92400e, accentColor: 0xd97706, maxDurability: 60, heavyKind: 'sweep_knockback', heavyName: '顺劈横扫', heavyChargeMs: 460, heavyDamageMult: 1.5, heavyRange: 88, heavyColor: 0xd97706, heavyDesc: '推开一大群贴脸丧尸' },
  { libId: 50, id: 'weapon_m50', name: '曲棍球杆', rarity: 'uncommon', price: 320, weightKg: 1.0, gridW: 2, gridH: 1, damage: 26, fireRateMs: 360, range: 78, knockbackPx: 32, attackKind: 'chop_down', attackLabel: '低位扫', coreColor: 0xf8fafc, trailColor: 0xef4444, accentColor: 0xfbbf24, maxDurability: 70, heavyKind: 'homerun', heavyName: '冰球抽射', heavyChargeMs: 420, heavyDamageMult: 1.75, heavyRange: 86, heavyColor: 0xef4444, heavyDesc: '将前方敌人高速抽飞' },
];

export const MELEE_WEAPON_SPEC_MAP: Record<string, MeleeWeaponSpec> = MELEE_WEAPON_SPECS.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<string, MeleeWeaponSpec>
);

export function getMeleeWeaponSpec(weaponId: string | null | undefined): MeleeWeaponSpec | undefined {
  return weaponId ? MELEE_WEAPON_SPEC_MAP[weaponId] : undefined;
}

export function getMeleeTexturePath(spec: MeleeWeaponSpec): string {
  if (spec.id === 'weapon_bottle' || spec.id === 'weapon_cleaver' || spec.id === 'weapon_fire_axe') {
    return `/assets/weapons/${spec.id}.png`;
  }
  return `/assets/weapons/weapon_m${pad2(spec.libId)}.png`;
}

/** 生成给 ITEM_CATALOG 合并的 47 把新近战武器定义（跳过已手写的 bottle/cleaver/fire_axe） */
export const EXTRA_MELEE_ITEM_DEFS: Record<string, ItemDefinition> = MELEE_WEAPON_SPECS.filter(
  (s) => s.id !== 'weapon_bottle' && s.id !== 'weapon_cleaver' && s.id !== 'weapon_fire_axe'
).reduce((acc, s) => {
  const icon = getMeleeTexturePath(s);
  acc[s.id] = {
    id: s.id,
    name: s.name,
    shortName: s.name,
    category: 'weapon',
    rarity: s.rarity,
    gridW: s.gridW,
    gridH: s.gridH,
    weightKg: s.weightKg,
    baseValue: s.price,
    maxStack: s.disposable ? (s.maxStack ?? 5) : 1,
    icon,
    equipSlot: 'weapon',
    rigVisual: { textureKey: s.id, offsetX: 8, offsetY: 7, scale: 0.98 },
    description: `${s.attackLabel}（${s.damage}伤/${s.range}距） · 右键【${s.heavyName}】：${s.heavyDesc}`,
    weaponStats: {
      damage: s.damage,
      fireRateMs: s.fireRateMs,
      magSize: 0,
      reloadMs: 0,
      spreadDeg: 0,
      bulletSpeed: 0,
      range: s.range,
      ballisticsKey: '',
      meleeMaxDurability: s.disposable ? undefined : s.maxDurability,
      disposable: s.disposable,
    },
  };
  return acc;
}, {} as Record<string, ItemDefinition>);

/** 投掷物/一次性消耗近战武器禁止维修（碎了就彻底报废） */
export function isUnrepairableThrowable(weaponId?: string | null): boolean {
  if (!weaponId) return false;
  const spec = getMeleeWeaponSpec(weaponId);
  if (!spec) return false;
  return Boolean(
    spec.disposable ||
      spec.heavyKind === 'bottle_smash' ||
      spec.heavyKind === 'bullet_throw' ||
      spec.heavyKind === 'throw_drop' ||
      spec.heavyKind === 'throw_stick'
  );
}
