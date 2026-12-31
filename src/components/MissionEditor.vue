<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { configKey, enemies, newMission, problem, publications, type Goal, type Mission } from '@/data/missions';
import type { MapDocument } from '@/data/mapCatalog';
import { ITEM_CATALOG } from '@/data/items';
import { pushConfigToCloud } from '@/core/cloudDataSync';
import MerchantDialogue from './MerchantDialogue.vue';
const props = defineProps<{doc: MapDocument}>();
defineEmits<{close:[]}>();
const key = 'pixel_mission_editor_drafts_v1';
function drafts(): Mission[] {
  let local: Mission[] = [];
  try { local = JSON.parse(localStorage.getItem(key) || '[]'); } catch {}
  const combined = new Map(publications.value.map(m => [m.id, JSON.parse(JSON.stringify(m)) as Mission]));
  if (Array.isArray(local)) for (const m of local) if (m?.id && Array.isArray(m.goals)) combined.set(m.id,m);
  return combined.size ? [...combined.values()] : [newMission()];
}
const list = ref(drafts());
const current = ref(0);
const m = computed(()=>list.value[current.value]);
const message = ref('');
const busy = ref(false);
const stage = ref(-1);
const stock = ref(false);
const entry = computed(()=>stage.value < 0 ? undefined : {mission:m.value,step:stage.value,count:0,claimed:stage.value>m.value.goals.length});
watch(list,()=>{try {localStorage.setItem(key,JSON.stringify(list.value));message.value='本机草稿已保存';}catch{message.value='本机草稿保存失败';}}, {deep:true,flush:'sync'});
watch(current,()=>{stage.value=-1;message.value='';});
function add(copy=false) {
  const next=newMission();
  list.value.push(copy ? {...JSON.parse(JSON.stringify(m.value)),id:next.id,title:m.value.title+' 副本'} : next);
  current.value=list.value.length-1;
}
function changeGoal(index:number,kind:Goal['kind']) {
  m.value.goals[index]={kind,target:kind==='give'?Object.keys(ITEM_CATALOG)[0]:kind==='kill'?enemies[0].kind:'',amount:1};
}
function bind(g:Goal,id:string) {
  delete g.object;delete g.map;delete g.label;
  const obj=(g.kind==='inspect'?props.doc.containers:props.doc.spawns).find(o=>o.id===id);
  if(obj){g.object=id;g.map=props.doc.id;g.label=('name' in obj && obj.name ? String(obj.name):g.target)+' ('+obj.x+', '+obj.y+')';}
}
async function publish() {
  const data:Mission=JSON.parse(JSON.stringify(m.value));
  message.value=problem(data);
  if(message.value || busy.value)return;
  busy.value=true;
  try {
    const result=await pushConfigToCloud(configKey(data.id),data);
    if(result.ok) publications.value=[...publications.value.filter(p=>p.id!==data.id),data];
    message.value=result.ok?'已发布到黑市商人':result.error || '发布失败';
  }finally{busy.value=false;}
}
const lines = {offer:'开场白',question:'玩家追问',hint:'商人回答',ongoing:'进行中台词',thanks:'完成台词'} as const;
</script>
<template><section class="mission-editor" role="dialog" aria-label="任务编辑器">
<header><h2>商人任务编辑器</h2><button @click="$emit('close')">返回地图</button></header>
<div class="columns"><aside><button @click="add()">新增委托</button><button @click="add(true)">复制当前</button>
<button v-for="(item,i) in list" :key="item.id" :class="{selected:i===current}" @click="current=i">{{item.title || '未命名'}}</button></aside>
<main><label>任务名称<input v-model="m.title"></label><label>卢布奖励<input type="number" min="0" v-model.number="m.reward"></label>
<h3>按顺序完成的目标</h3>
<fieldset v-for="(g,i) in m.goals" :key="i"><legend>目标 {{i+1}}</legend>
<select :value="g.kind" @change="changeGoal(i,($event.target as HTMLSelectElement).value as Goal['kind'])"><option value="kill">消灭敌人</option><option value="give">上交物品</option><option value="inspect">调查容器</option></select>
<select v-if="g.kind==='kill'" v-model="g.target" @change="bind(g,'')"><option v-for="e in enemies" :value="e.kind">{{e.label}}</option></select>
<select v-if="g.kind==='give'" v-model="g.target"><option v-for="item in ITEM_CATALOG" :value="item.id">{{item.name}}</option></select>
<select v-if="g.kind!=='give'" :value="g.object || ''" @change="bind(g,($event.target as HTMLSelectElement).value)"><option value="">{{g.kind==='kill'?'任意同类敌人':'选择当前地图的容器'}}</option><option v-if="g.object && g.map!==doc.id" :value="g.object">{{g.label}}</option><option v-for="o in (g.kind==='inspect'?doc.containers:doc.spawns.filter(s=>s.kind===g.target))" :value="o.id">{{'name' in o ? o.name : o.kind}} ({{o.x}}, {{o.y}})</option></select>
<label v-if="g.kind!=='inspect'">数量<input type="number" min="1" v-model.number="g.amount"></label>
<button :disabled="i===0" @click="m.goals.splice(i-1,0,...m.goals.splice(i,1))">上移</button><button @click="m.goals.splice(i,1)">删除目标</button></fieldset>
<button @click="m.goals.push({kind:'kill',target:enemies[0].kind,amount:1})">添加目标</button>
<h3>商人对话</h3><label v-for="(label,field) in lines">{{label}}<textarea v-model="m[field]" rows="2"/></label>
</main><aside><h3>玩家视角预览</h3><select v-model.number="stage"><option :value="-1">尚未接取</option><option v-for="(_,i) in m.goals" :value="i">目标 {{i+1}}</option><option :value="m.goals.length">可以领奖</option><option :value="m.goals.length+1">已经结清</option></select>
<label><input type="checkbox" v-model="stock">模拟仓库物品充足</label><MerchantDialogue :mission="m" :entry="entry" :available="stock?(m.goals[stage]?.amount ?? 0):0" @accept="stage=0" @deliver="stage++" @claim="stage++" @back="stage=-1" @trade="message='正式游戏中会打开商店'"/>
<button :disabled="busy" @click="publish">{{busy?'正在发布…':'发布到商人'}}</button><p role="status">{{message}}</p></aside></div></section></template>
<style scoped>
.mission-editor{position:fixed;inset:0;z-index:100;background:#131b21;color:#ecede9;display:flex;flex-direction:column;font:14px system-ui}.mission-editor header{display:flex;align-items:center;justify-content:space-between;padding:0 20px;border-bottom:1px solid #435059}.columns{display:grid;grid-template-columns:minmax(145px,1fr) minmax(270px,3fr) minmax(230px,2fr);min-height:0;flex:1}.columns> *{overflow:auto;padding:18px;border-right:1px solid #39434a}.columns aside>button,.columns label{display:block;margin:8px 0}.mission-editor :is(button,input,textarea,select){background:#27343e;color:#f4f1e7;border:1px solid #53626a;border-radius:4px;padding:7px;max-width:100%}.mission-editor button{cursor:pointer;margin:3px}.mission-editor button:disabled{opacity:.45}.mission-editor .selected{border-color:#d1aa66}.mission-editor main :is(input,textarea){display:block;width:100%;box-sizing:border-box}.mission-editor fieldset{border:1px solid #44535c;margin:10px 0}.mission-editor h3{color:#dfc496}@media(max-width:750px){.columns{display:block;overflow:auto}.columns>*{overflow:visible}}
</style>
