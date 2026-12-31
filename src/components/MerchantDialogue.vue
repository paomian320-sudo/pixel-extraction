<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { goalText, type Mission, type JournalEntry } from '@/data/missions';
const p = defineProps<{ mission: Mission; entry?: JournalEntry; available: number }>();
defineEmits<{ accept: []; deliver: []; claim: []; trade: []; back: [] }>();
const asking = ref(false);
watch(() => p.mission.id, () => asking.value = false);
const goal = computed(() => p.entry && p.mission.goals[p.entry.step]);
</script>
<template>
  <section class="dialogue">
    <small>黑市商人</small><h3>{{ mission.title }}</h3>
    <p>{{ asking ? mission.hint : !entry ? mission.offer : entry.claimed || !goal ? mission.thanks || '货款已经备好了。' : mission.ongoing || '事情办得怎么样了？' }}</p>
    <p v-if="goal" class="objective">{{ goalText(goal) }} · {{ goal.kind === 'give' ? available : entry?.count }} / {{ goal.amount }}</p>
    <p v-if="!entry">报酬 {{ mission.reward.toLocaleString() }} 卢布</p>
    <button v-if="asking" @click="asking=false">返回话题</button>
    <template v-else>
      <button v-if="mission.question && !entry?.claimed" @click="asking=true">{{ mission.question }}</button>
      <button v-if="!entry" @click="$emit('accept')">接下委托</button>
      <button v-else-if="goal?.kind==='give'" :disabled="available<goal.amount" @click="$emit('deliver')">上交物品</button>
      <button v-else-if="!goal && !entry.claimed" @click="$emit('claim')">交差 · 领取 {{ mission.reward }} 卢布</button>
      <span v-else-if="entry.claimed">已结清</span>
      <button @click="$emit('trade')">看看商品</button><button @click="$emit('back')">返回</button>
    </template>
  </section>
</template>
<style scoped>
.dialogue{background:#192329;color:#edf0e8;padding:20px;border-left:3px solid #bd9c60}.dialogue small,.objective{color:#ddc187}.dialogue h3{margin:8px 0}.dialogue p{line-height:1.6;white-space:pre-line}.dialogue button{margin:3px;padding:7px 12px;cursor:pointer}.dialogue button:disabled{opacity:.5}
</style>
