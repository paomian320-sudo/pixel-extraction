import { ref } from 'vue';
import { ITEM_CATALOG } from './items';
import { MAP_SPAWN_PALETTE } from './mapCatalog';

export interface Goal {
  kind: 'kill' | 'give' | 'inspect';
  target: string;
  amount: number;
  map?: string;
  object?: string;
  label?: string;
}
export interface Mission {
  id: string;
  title: string;
  offer: string;
  question: string;
  hint: string;
  ongoing: string;
  thanks: string;
  reward: number;
  goals: Goal[];
}
export interface JournalEntry {
  mission: Mission;
  step: number;
  count: number;
  claimed: boolean;
}
export type Journal = Record<string, JournalEntry>;
export const enemies = MAP_SPAWN_PALETTE.filter(e => e.kind !== 'player_spawn');
export const salvageAid: Mission = {
  id: 'salvage_first_aid',
  title: '废车场的急件',
  offer: '车场那边有个司机伤了腿。先赶走一个拾荒者，再从仓库拿两卷军用止血绷带给我。',
  question: '绷带一定要从车场找吗？',
  hint: '哪儿找到的都行。回来把绷带放进自己的仓库，我在这儿收。',
  ongoing: '司机还在等。路清了，就把绷带交给我。',
  thanks: '两卷，正好。我去给他包扎，你收钱。',
  reward: 1200,
  goals: [
    { kind: 'kill', target: 'scavenger', amount: 1 },
    { kind: 'give', target: 'med_bandage', amount: 2 },
  ],
};
export const scrapyardZombieSweep: Mission = {
  id: 'scrapyard_zombie_sweep',
  title: '清理废车场丧尸',
  offer: '废车处理厂那边最近腐尸扎堆，我派去的脚夫根本进不去。\n你去帮我清掉五只丧尸，把路疏通了，回来找我领赏。',
  question: '那边的丧尸有什么要小心的？',
  hint: '动作不算快，但皮厚扎堆容易被围。尽量拉扯着打，别钻死角；清完五只直接回安全屋找我结账。',
  ongoing: '废车场的五只丧尸还没清完？记得注意走位，办完事再来找我。',
  thanks: '干得利索！那边的路终于能走人了，这是说好的报酬，拿稳。',
  reward: 2500,
  goals: [
    { kind: 'kill', target: 'lpc_zombie', amount: 5 },
  ],
};
export const publications = ref<Mission[]>([salvageAid, scrapyardZombieSweep]);
export const configKey = (id: string) => 'mission_' + id;
export function newMission(): Mission {
  return { id: globalThis.crypto?.randomUUID?.() ?? ('m' + Date.now().toString(36) + Math.random().toString(36).slice(2)), title: '新委托', offer: '', question: '', hint: '', ongoing: '', thanks: '', reward: 1000,
    goals: [{ kind: 'kill', target: 'scavenger', amount: 1 }] };
}
export function problem(m: Mission): string {
  if (!m.title.trim() || !m.offer.trim()) return '请填写委托名称和商人的开场白。';
  if (Boolean(m.question.trim()) !== Boolean(m.hint.trim())) return '追问和回答需要成对填写。';
  if (!Number.isSafeInteger(m.reward) || m.reward < 0) return '奖励必须是非负整数。';
  if (!m.goals.length) return '至少需要一个目标。';
  for (const g of m.goals) {
    if (!['kill', 'give', 'inspect'].includes(g.kind)) return '请选择有效的目标类型。';
    if (!Number.isSafeInteger(g.amount) || g.amount < 1) return '目标数量必须是正整数。';
    if (g.kind === 'give' && !ITEM_CATALOG[g.target]) return '请选择上交物品。';
    if (g.kind === 'kill' && !enemies.some(e => e.kind === g.target)) return '请选择敌人种类。';
    if (g.kind === 'inspect' && (!g.map || !g.object || g.amount !== 1)) return '请在地图上选取要调查的容器。';
  }
  return '';
}
export function goalText(g: Goal) {
  if (g.kind === 'inspect') return '调查 ' + g.label;
  if (g.kind === 'give') return '从仓库上交 ' + (ITEM_CATALOG[g.target]?.name ?? g.target) + ' × ' + g.amount;
  return '击败 ' + (g.label || enemies.find(e => e.kind === g.target)?.label || g.target) + ' × ' + g.amount;
}
export function recordGoal(journal: Journal, kind: 'kill' | 'inspect', target: string, map?: string, object?: string) {
  let changed = false;
  for (const entry of Object.values(journal)) {
    const g = entry.mission.goals[entry.step];
    if (entry.claimed || !g || g.kind !== kind || (kind === 'kill' && g.target !== target)) continue;
    if (g.object && (g.object !== object || g.map !== map)) continue;
    if (++entry.count >= g.amount) { entry.step++; entry.count = 0; }
    changed = true;
  }
  return changed;
}
