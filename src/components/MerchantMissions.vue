<script setup lang="ts">
import { computed, ref } from 'vue';
import { useGameStore } from '@/core/gameStore';
import { publications } from '@/data/missions';
import MerchantDialogue from './MerchantDialogue.vue';
const store=useGameStore();
defineEmits<{close:[];trade:[]}>();
const selected=ref('');
const missions=computed(()=>Array.from(new Map([...publications.value,...Object.values(store.missionJournal).map(e=>e.mission)].map(m=>[m.id,m])).values()));
const mission=computed(()=>missions.value.find(m=>m.id===selected.value));
const entry=computed(()=>store.missionJournal[selected.value]);
const goal=computed(()=>entry.value?.mission.goals[entry.value.step]);
const available=computed(()=>store.stash.filter(i=>i.defId===goal.value?.target).reduce((sum,i)=>sum+i.quantity,0));
</script>
<template><div class="shade" @click.self="$emit('close')"><article>
<header><h2>黑市商人</h2><button @click="$emit('close')">离开</button></header>
<MerchantDialogue v-if="mission" :mission="mission" :entry="entry" :available="available" @back="selected=''" @trade="$emit('trade')" @accept="store.acceptMission(selected)" @deliver="store.deliverMission(selected)" @claim="store.claimMission(selected)"/>
<template v-else><button @click="$emit('trade')">交易 · 查看商品</button><button v-for="m in missions" :key="m.id" @click="selected=m.id">{{ m.title }} · {{ store.missionJournal[m.id]?.claimed ? '已完成' : store.missionJournal[m.id] ? '已接取' : '可接取' }}</button></template>
</article></div></template>
<style scoped>.shade{position:fixed;inset:0;display:grid;place-items:center;background:#080d10bc;z-index:80;pointer-events:auto}.shade article{width:min(480px,92vw);max-height:80vh;overflow:auto;background:#182127;color:#eee;padding:22px}.shade header{display:flex;align-items:center;justify-content:space-between}.shade button{padding:8px 14px;margin:4px;cursor:pointer}</style>
