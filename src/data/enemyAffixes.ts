export type EnemyAffixId =
  | 'E1'  // 战吼（民兵小队长光环）
  | 'E2'  // 狂暴（半血加速加攻速）
  | 'E3'  // 疾步（移速+25%，抗减速）
  | 'E4'  // 重甲（护甲等级+1，护甲耐久+40%，移速-12%）
  | 'E5'  // 强壮（最大生命值+50%）
  | 'E6'  // 急救（半血触发一次读条回血25%）
  | 'E7'  // 碎甲（攻击额外磨损玩家护甲+35%，近战/远程通用）
  | 'E8'  // 压制（弹匣/弹链翻倍，换弹/散热+40%，仅远程）
  | 'E9'  // 震荡（命中减速玩家0.8s，近战/远程通用）
  | 'E10' // 锯齿（近战命中附加2秒流血，仅近战）
  | 'E11' // 铁壁（首领专属：免疫击退，300px外远程减伤25%）
  | 'E12' // 走私客（金色财宝怪：会逃跑，必掉高价值物资/词条武器）
  | 'E13' // 迅击（近战攻击间隔-25%）
  | 'E14' // 重击（近战击退翻倍，额外消耗玩家15点体力）
  | 'E15' // 扑击（180px内每4s向前短距离猛冲）
  | 'E16' // 淬毒（近战命中使玩家下一次用药品耗时+50%，持续5s）
  | 'E17' // 连发（射击30%概率紧接补射一发）
  | 'E18' // 神射（子弹散布减半，弹速+25%）
  | 'E19' // 穿甲（对护甲伤害+20%，仅远程）
  | 'E20' // 曳光（子弹伤害-10%，命中标记玩家3s令友军包抄）
  | 'E21' // 自爆（死亡0.8s延迟后小范围爆炸）
  | 'E22' // 嗜血（对玩家造成生命伤害时回复15%生命，内置CD 3s）
  | 'E23' // 荆棘（受近战伤害反弹25%给玩家）
  | 'E24' // 铁皮（正面减伤20%，背后受击伤害+25%）
  | 'E25'; // 贪财（血量+20%，击杀必额外掉落1件紫+物品）

export type EnemyAffixRole = 'militia_leader' | 'mercenary' | 'boss' | 'smuggler';
export type EnemyAffixAttackScope = 'both' | 'melee' | 'ranged';

export interface EnemyAffixDef {
  id: EnemyAffixId;
  label: string;
  desc: string;
  attackScope: EnemyAffixAttackScope;
  colorHex: string;
  colorInt: number;
  roles: EnemyAffixRole[];
  barks: string[];
}

export const ENEMY_AFFIX_DEFS: Record<EnemyAffixId, EnemyAffixDef> = {
  E1: {
    id: 'E1',
    label: '战吼',
    desc: '周围180px友军移速+20%、攻速+15%（仅近战）',
    attackScope: 'melee',
    colorHex: '#ff8c1a',
    colorInt: 0xff8c1a,
    roles: ['militia_leader'],
    barks: ['小的们，给我撕碎他！', '都别怂，一起冲！'],
  },
  E2: {
    id: 'E2',
    label: '狂暴',
    desc: '半血以下加速并提高攻速',
    attackScope: 'both',
    colorHex: '#ff4d4f',
    colorInt: 0xff4d4f,
    roles: ['militia_leader', 'boss'],
    barks: ['休想活命！', '老子跟你拼了！'],
  },
  E3: {
    id: 'E3',
    label: '疾步',
    desc: '移速+25%，抗减速30%',
    attackScope: 'both',
    colorHex: '#2ecc71',
    colorInt: 0x2ecc71,
    roles: ['militia_leader', 'mercenary'],
    barks: ['你瞄得准我吗？', '太慢了！'],
  },
  E4: {
    id: 'E4',
    label: '重甲',
    desc: '护甲等级+1，耐久+40%，移速-12%',
    attackScope: 'both',
    colorHex: '#3498db',
    colorInt: 0x3498db,
    roles: ['mercenary', 'boss'],
    barks: ['打不动我的！', '全身防弹插板，来试试！'],
  },
  E5: {
    id: 'E5',
    label: '强壮',
    desc: '最大生命值+50%',
    attackScope: 'both',
    colorHex: '#2ecc71',
    colorInt: 0x2ecc71,
    roles: ['militia_leader', 'mercenary', 'boss'],
    barks: ['这点刮痧也想放倒我？', '皮糙肉厚了解一下！'],
  },
  E6: {
    id: 'E6',
    label: '急救',
    desc: '半血触发一次读条回复25%生命',
    attackScope: 'both',
    colorHex: '#2ecc71',
    colorInt: 0x2ecc71,
    roles: ['mercenary', 'boss'],
    barks: ['撑住…快缠上绷带！', '还没完呢！'],
  },
  E7: {
    id: 'E7',
    label: '碎甲',
    desc: '攻击额外磨损玩家护甲+35%（通用）',
    attackScope: 'both',
    colorHex: '#b469ff',
    colorInt: 0xb469ff,
    roles: ['mercenary', 'boss'],
    barks: ['专打你的防弹衣！', '听听甲片碎裂的声音吧！'],
  },
  E8: {
    id: 'E8',
    label: '压制',
    desc: '弹匣/弹链翻倍，换弹/散热+40%（仅远程）',
    attackScope: 'ranged',
    colorHex: '#ff8c1a',
    colorInt: 0xff8c1a,
    roles: ['mercenary', 'boss'],
    barks: ['火力压制！别想露头！', '弹鼓管够！'],
  },
  E9: {
    id: 'E9',
    label: '震荡',
    desc: '命中减速玩家0.8s（通用）',
    attackScope: 'both',
    colorHex: '#3498db',
    colorInt: 0x3498db,
    roles: ['mercenary', 'boss'],
    barks: ['站稳了别晃！', '吃我一发震荡攻击！'],
  },
  E10: {
    id: 'E10',
    label: '锯齿',
    desc: '近战命中附加2秒流血（仅近战）',
    attackScope: 'melee',
    colorHex: '#ff4d4f',
    colorInt: 0xff4d4f,
    roles: ['militia_leader'],
    barks: ['尝尝生锈倒钩的滋味！', '流血吧！'],
  },
  E11: {
    id: 'E11',
    label: '铁壁',
    desc: '免疫击退，300px外远程减伤25%',
    attackScope: 'both',
    colorHex: '#ff4d4f',
    colorInt: 0xff4d4f,
    roles: ['boss'],
    barks: ['远处的跳蚤，靠近点打！', '铁砧阵地，寸步不让！'],
  },
  E12: {
    id: 'E12',
    label: '走私客',
    desc: '发现玩家后逃跑，必掉高价值物资',
    attackScope: 'both',
    colorHex: '#f3c64f',
    colorInt: 0xf3c64f,
    roles: ['smuggler'],
    barks: ['别抢我的货！', '救命啊，有劫匪！', '这批军火是我先摸到的！'],
  },
  E13: {
    id: 'E13',
    label: '迅击',
    desc: '近战攻击间隔-25%（仅近战）',
    attackScope: 'melee',
    colorHex: '#fb923c',
    colorInt: 0xfb923c,
    roles: ['militia_leader'],
    barks: ['看好了，连环砸！', '你躲不开的！'],
  },
  E14: {
    id: 'E14',
    label: '重击',
    desc: '近战击退翻倍，额外消耗玩家15体力（仅近战）',
    attackScope: 'melee',
    colorHex: '#f97316',
    colorInt: 0xf97316,
    roles: ['militia_leader'],
    barks: ['给你打飞出去！', '喘不过气了吧！'],
  },
  E15: {
    id: 'E15',
    label: '扑击',
    desc: '180px内每4s短距离猛冲（仅近战）',
    attackScope: 'melee',
    colorHex: '#ef4444',
    colorInt: 0xef4444,
    roles: ['militia_leader'],
    barks: ['想跑？扑死你！', '贴脸了！'],
  },
  E16: {
    id: 'E16',
    label: '淬毒',
    desc: '近战命中使玩家5s内下次用药疗效延迟（仅近战）',
    attackScope: 'melee',
    colorHex: '#84cc16',
    colorInt: 0x84cc16,
    roles: ['militia_leader'],
    barks: ['带毒的家伙，慢慢熬吧！', '药？没那么好用！'],
  },
  E17: {
    id: 'E17',
    label: '连发',
    desc: '射击30%概率补射一发二连射（仅远程）',
    attackScope: 'ranged',
    colorHex: '#facc15',
    colorInt: 0xfacc15,
    roles: ['mercenary', 'boss'],
    barks: ['双连发！', '再补你一枪！'],
  },
  E18: {
    id: 'E18',
    label: '神射',
    desc: '子弹散布减半，弹速+25%（仅远程）',
    attackScope: 'ranged',
    colorHex: '#38bdf8',
    colorInt: 0x38bdf8,
    roles: ['mercenary', 'boss'],
    barks: ['瞄准脑袋了！', '别想靠走位躲！'],
  },
  E19: {
    id: 'E19',
    label: '穿甲',
    desc: '对护甲伤害+20%（仅远程）',
    attackScope: 'ranged',
    colorHex: '#c084fc',
    colorInt: 0xc084fc,
    roles: ['mercenary', 'boss'],
    barks: ['你的防弹板挡不住！', '破甲弹伺候！'],
  },
  E20: {
    id: 'E20',
    label: '曳光',
    desc: '伤害-10%，命中标记玩家3s令友军包抄（仅远程）',
    attackScope: 'ranged',
    colorHex: '#fde047',
    colorInt: 0xfde047,
    roles: ['mercenary', 'boss'],
    barks: ['标记目标！全员包抄！', '锁定位置了！'],
  },
  E21: {
    id: 'E21',
    label: '自爆',
    desc: '死亡0.8s延迟后小范围红圈爆炸（通用）',
    attackScope: 'both',
    colorHex: '#ff4d4f',
    colorInt: 0xff4d4f,
    roles: ['militia_leader', 'mercenary'],
    barks: ['一起上天吧！', '别过来，我炸了！'],
  },
  E22: {
    id: 'E22',
    label: '嗜血',
    desc: '造成生命伤害时回复15%生命，3s CD（通用）',
    attackScope: 'both',
    colorHex: '#dc2626',
    colorInt: 0xdc2626,
    roles: ['militia_leader', 'mercenary', 'boss'],
    barks: ['鲜血的味道真香！', '越打越精神！'],
  },
  E23: {
    id: 'E23',
    label: '荆棘',
    desc: '受近战伤害反弹25%给玩家（通用）',
    attackScope: 'both',
    colorHex: '#a3e635',
    colorInt: 0xa3e635,
    roles: ['militia_leader', 'mercenary', 'boss'],
    barks: ['敢近身砍我？扎手吧！', '浑身是刺！'],
  },
  E24: {
    id: 'E24',
    label: '铁皮',
    desc: '正面减伤20%，背后受击+25%（通用）',
    attackScope: 'both',
    colorHex: '#94a3b8',
    colorInt: 0x94a3b8,
    roles: ['militia_leader', 'mercenary', 'boss'],
    barks: ['正面别想打穿！', '有本事绕我后面！'],
  },
  E25: {
    id: 'E25',
    label: '贪财',
    desc: '血量+20%，击杀必额外掉落1件紫+物品（通用）',
    attackScope: 'both',
    colorHex: '#fbbf24',
    colorInt: 0xfbbf24,
    roles: ['militia_leader', 'mercenary'],
    barks: ['包里的宝贝别想抢！', '敢碰我的私房钱！'],
  },
};

export function isAffixCompatibleWithAttackType(
  affixId: EnemyAffixId,
  attackType: 'melee' | 'ranged',
): boolean {
  const scope = ENEMY_AFFIX_DEFS[affixId]?.attackScope ?? 'both';
  return scope === 'both' || scope === attackType;
}

export function rollAffixesForRole(role: EnemyAffixRole, count: number): EnemyAffixId[] {
  if (role === 'smuggler') return ['E12'];
  const pool = Object.values(ENEMY_AFFIX_DEFS)
    .filter((d) => d.roles.includes(role))
    .map((d) => d.id);
  const picked: EnemyAffixId[] = [];
  const avail = [...pool];
  while (picked.length < count && avail.length > 0) {
    const idx = Math.floor(Math.random() * avail.length);
    picked.push(avail[idx]);
    avail.splice(idx, 1);
  }
  return picked;
}
