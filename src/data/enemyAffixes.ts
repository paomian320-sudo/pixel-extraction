export type EnemyAffixId =
  | 'E1'  // 战吼（民兵小队长光环）
  | 'E2'  // 狂暴（半血加速加攻速）
  | 'E3'  // 疾步（移速+25%，抗减速）
  | 'E4'  // 重甲（护甲等级+1，护甲耐久+40%，移速-12%）
  | 'E5'  // 强壮（最大生命值+50%）
  | 'E6'  // 急救（半血触发一次读条回血25%）
  | 'E7'  // 碎甲（子弹额外磨损玩家护甲+35%）
  | 'E8'  // 压制（弹匣翻倍，换弹+40%）
  | 'E9'  // 震荡（命中减速玩家0.8s）
  | 'E10' // 锯齿（近战命中附加2秒流血）
  | 'E11' // 铁壁（首领专属：免疫击退，300px外远程减伤25%）
  | 'E12'; // 走私客（金色财宝怪：会逃跑，必掉高价值物资/词条武器）

export type EnemyAffixRole = 'militia_leader' | 'mercenary' | 'boss' | 'smuggler';

export interface EnemyAffixDef {
  id: EnemyAffixId;
  label: string;
  colorHex: string;
  colorInt: number;
  roles: EnemyAffixRole[];
  barks: string[];
}

export const ENEMY_AFFIX_DEFS: Record<EnemyAffixId, EnemyAffixDef> = {
  E1: {
    id: 'E1',
    label: '战吼',
    colorHex: '#ff8c1a',
    colorInt: 0xff8c1a,
    roles: ['militia_leader'],
    barks: ['小的们，给我撕碎他！', '都别怂，一起冲！'],
  },
  E2: {
    id: 'E2',
    label: '狂暴',
    colorHex: '#ff4d4f',
    colorInt: 0xff4d4f,
    roles: ['militia_leader', 'boss'],
    barks: ['休想活命！', '老子跟你拼了！'],
  },
  E3: {
    id: 'E3',
    label: '疾步',
    colorHex: '#2ecc71',
    colorInt: 0x2ecc71,
    roles: ['militia_leader', 'mercenary'],
    barks: ['你瞄得准我吗？', '太慢了！'],
  },
  E4: {
    id: 'E4',
    label: '重甲',
    colorHex: '#3498db',
    colorInt: 0x3498db,
    roles: ['mercenary', 'boss'],
    barks: ['打不动我的！', '全身防弹插板，来试试！'],
  },
  E5: {
    id: 'E5',
    label: '强壮',
    colorHex: '#2ecc71',
    colorInt: 0x2ecc71,
    roles: ['militia_leader', 'mercenary', 'boss'],
    barks: ['这点刮痧也想放倒我？', '皮糙肉厚了解一下！'],
  },
  E6: {
    id: 'E6',
    label: '急救',
    colorHex: '#2ecc71',
    colorInt: 0x2ecc71,
    roles: ['mercenary', 'boss'],
    barks: ['撑住…快缠上绷带！', '还没完呢！'],
  },
  E7: {
    id: 'E7',
    label: '碎甲',
    colorHex: '#b469ff',
    colorInt: 0xb469ff,
    roles: ['mercenary', 'boss'],
    barks: ['专打你的防弹衣！', '听听甲片碎裂的声音吧！'],
  },
  E8: {
    id: 'E8',
    label: '压制',
    colorHex: '#ff8c1a',
    colorInt: 0xff8c1a,
    roles: ['mercenary', 'boss'],
    barks: ['火力压制！别想露头！', '弹鼓管够！'],
  },
  E9: {
    id: 'E9',
    label: '震荡',
    colorHex: '#3498db',
    colorInt: 0x3498db,
    roles: ['mercenary', 'boss'],
    barks: ['站稳了别晃！', '吃我一发震荡弹！'],
  },
  E10: {
    id: 'E10',
    label: '锯齿',
    colorHex: '#ff4d4f',
    colorInt: 0xff4d4f,
    roles: ['militia_leader'],
    barks: ['尝尝生锈倒钩的滋味！', '流血吧！'],
  },
  E11: {
    id: 'E11',
    label: '铁壁',
    colorHex: '#ff4d4f',
    colorInt: 0xff4d4f,
    roles: ['boss'],
    barks: ['远处的跳蚤，靠近点打！', '铁砧阵地，寸步不让！'],
  },
  E12: {
    id: 'E12',
    label: '走私客',
    colorHex: '#f3c64f',
    colorInt: 0xf3c64f,
    roles: ['smuggler'],
    barks: ['别抢我的货！', '救命啊，有劫匪！', '这批军火是我先摸到的！'],
  },
};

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
