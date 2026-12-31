<script setup lang="ts">
import { computed } from 'vue';
import { useGameStore } from '@/core/gameStore';

const props = defineProps<{
  progress: number;
  goal?: 'camp' | 'portal';
}>();

const store = useGameStore();
const clamped = computed(() => Math.max(0, Math.min(100, Math.round(props.progress))));
const sheetUrl = computed(
  () => store.activeOperatorDef.sheetSrc || '/assets/characters/limezu/limezu_scout_1_sheet.png'
);
</script>

<template>
  <div class="runner-wrap">
    <div class="runner-lane">
      <div class="runner-pos" :style="{ left: `${clamped}%` }">
        <span class="runner-dust d1"></span>
        <span class="runner-dust d2"></span>
        <div
          class="runner-sprite pixel-art"
          :style="{ backgroundImage: `url('${sheetUrl}')` }"
        ></div>
      </div>

      <div class="runner-goal" :class="goal ?? 'camp'" :title="goal === 'portal' ? '位面裂隙' : '林地营地'">
        <span v-if="goal === 'portal'" class="portal-ring"></span>
        <span v-else class="camp-beacon"></span>
      </div>
    </div>

    <div class="runner-track">
      <div class="runner-fill" :class="goal ?? 'camp'" :style="{ width: `${clamped}%` }"></div>
    </div>
  </div>
</template>

<style scoped>
.runner-wrap {
  display: flex;
  flex-direction: column;
  gap: 0;
  width: 100%;
  margin-top: 4px;
}
.runner-lane {
  position: relative;
  height: 58px;
  margin: 0 18px;
}
.runner-pos {
  position: absolute;
  bottom: -6px;
  transform: translateX(-50%);
  transition: left 0.14s ease-out;
  z-index: 2;
  pointer-events: none;
}
.runner-sprite {
  width: 32px;
  height: 64px;
  background-repeat: no-repeat;
  background-size: 768px 192px;
  background-position: 0 -128px;
  transform: scale(1.02);
  transform-origin: center bottom;
  animation: runFrames 0.56s steps(6) infinite, runBob 0.28s ease-in-out infinite;
}
.pixel-art {
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}
@keyframes runFrames {
  from { background-position: 0 -128px; }
  to { background-position: -192px -128px; }
}
@keyframes runBob {
  0%, 100% { translate: 0 0; }
  50% { translate: 0 -2px; }
}

.runner-dust {
  position: absolute;
  bottom: 8px;
  left: -2px;
  width: 4px;
  height: 4px;
  background: rgba(217, 196, 150, 0.72);
  opacity: 0;
  animation: dustPuff 0.52s ease-out infinite;
}
.runner-dust.d2 {
  width: 3px;
  height: 3px;
  bottom: 11px;
  animation-delay: 0.24s;
}
@keyframes dustPuff {
  0% { transform: translate(0, 0) scale(1); opacity: 0.8; }
  100% { transform: translate(-14px, -7px) scale(0.3); opacity: 0; }
}

.runner-goal {
  position: absolute;
  right: -12px;
  bottom: 4px;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.camp-beacon {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: radial-gradient(circle, #fef08a 0%, #f59e0b 55%, rgba(245, 158, 11, 0) 100%);
  box-shadow: 0 0 12px rgba(245, 158, 11, 0.75);
  animation: pulseGoal 1.1s ease-in-out infinite;
}
.portal-ring {
  width: 16px;
  height: 22px;
  border-radius: 50%;
  border: 2px solid #38bdf8;
  background: radial-gradient(circle, rgba(186, 230, 253, 0.85) 0%, rgba(14, 165, 233, 0.35) 60%, transparent 100%);
  box-shadow: 0 0 14px rgba(56, 189, 248, 0.85);
  animation: pulseGoal 1s ease-in-out infinite;
}
@keyframes pulseGoal {
  0%, 100% { transform: scale(1); opacity: 0.92; }
  50% { transform: scale(1.14); opacity: 1; }
}

.runner-track {
  width: 100%;
  height: 9px;
  background: #0e1411;
  border: 2px solid #40523d;
  overflow: hidden;
  box-shadow: inset 0 1px 0 rgba(0, 0, 0, 0.5);
}
.runner-fill {
  height: 100%;
  transition: width 0.14s ease-out;
}
.runner-fill.camp {
  background: linear-gradient(90deg, #b87c1e 0%, #f6c453 100%);
}
.runner-fill.portal {
  background: linear-gradient(90deg, #0284c7 0%, #38bdf8 65%, #bae6fd 100%);
}
</style>
