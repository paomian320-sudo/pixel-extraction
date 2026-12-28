<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { RaidMode } from '@/core/gameStore';

const props = defineProps<{
  ready: boolean;
  mode?: RaidMode;
  mapName?: string;
}>();

const emit = defineEmits<{
  done: [];
}>();

const progress = ref(8);
const fading = ref(false);
const minElapsed = ref(false);

const statusText = computed(() => {
  if (props.mode === 'catastrophe') {
    if (progress.value < 32) return '正在加载灾变关卡地形与区域...';
    if (progress.value < 62) return '正在配置阶段目标、触发事件与闸门...';
    if (progress.value < 90) return '正在部署感染者刷怪组、交互终端与售卖机...';
    return '灾变行动准备就绪，正在进入关卡...';
  }
  if (progress.value < 32) return '正在生成随机荒野地形与道路...';
  if (progress.value < 62) return '正在随机投放物资箱与战利品...';
  if (progress.value < 90) return '正在部署敌对武装与撤离点...';
  return '空降准备就绪，正在进入战区...';
});

let tickTimer: number | null = null;
let minTimer: number | null = null;
let doneTimer: number | null = null;

function tryFinish(): void {
  if (minElapsed.value && props.ready && !fading.value) {
    progress.value = 100;
    fading.value = true;
    doneTimer = window.setTimeout(() => {
      emit('done');
    }, 340);
  }
}

onMounted(() => {
  minTimer = window.setTimeout(() => {
    minElapsed.value = true;
    tryFinish();
  }, 1500);

  tickTimer = window.setInterval(() => {
    if (progress.value < 92) {
      const step = progress.value < 60 ? 7 : 4;
      progress.value = Math.min(92, progress.value + step);
    }
    tryFinish();
  }, 90);
});

onUnmounted(() => {
  if (tickTimer !== null) clearInterval(tickTimer);
  if (minTimer !== null) clearTimeout(minTimer);
  if (doneTimer !== null) clearTimeout(doneTimer);
});
</script>

<template>
  <div class="loading-overlay" :class="{ 'is-fading': fading }">
    <div class="loading-card">
      <div class="radar-ring">
        <div class="radar-sweep"></div>
        <div class="radar-dot"></div>
      </div>

      <div class="loading-kicker">DEPLOYING // {{ mode === 'catastrophe' ? '灾变' : '荒野狩猎' }}</div>
      <h2 class="loading-title">{{ mapName ? `正在部署至${mapName}` : '正在空降随机荒野战区' }}</h2>
      <p class="loading-status">{{ statusText }}</p>

      <div class="progress-track">
        <div class="progress-fill" :style="{ width: `${progress}%` }"></div>
      </div>
      <div class="progress-meta">
        <span>{{ mode === 'catastrophe' ? '灾变关卡部署' : '荒野战区部署' }}</span>
        <span>{{ progress }}%</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.loading-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background:
    repeating-linear-gradient(
      to bottom,
      transparent 0px,
      transparent 2px,
      rgba(0, 0, 0, 0.2) 3px
    ),
    radial-gradient(circle at center, #18130e 0%, #090b0f 75%);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 0.34s ease;
}

.loading-overlay.is-fading {
  opacity: 0;
  pointer-events: none;
}

.loading-card {
  width: min(440px, 90vw);
  text-align: center;
  color: #e8eef5;
  padding: 28px 24px;
  border: 1px solid rgba(255, 140, 26, 0.42);
  border-left: 3px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
  background: rgba(10, 13, 18, 0.92);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72), 0 0 28px rgba(255, 122, 0, 0.12);
}

.radar-ring {
  position: relative;
  width: 88px;
  height: 88px;
  margin: 0 auto 18px;
  border-radius: 50%;
  border: 2px solid rgba(255, 122, 0, 0.42);
  box-shadow: 0 0 18px rgba(255, 122, 0, 0.18), inset 0 0 14px rgba(255, 122, 0, 0.12);
  background: radial-gradient(circle, rgba(255, 122, 0, 0.1) 0%, transparent 70%);
  overflow: hidden;
}

.radar-sweep {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(from 0deg, rgba(255, 140, 26, 0.56) 0deg, transparent 85deg);
  animation: spin 1.1s linear infinite;
}

.radar-dot {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 9px;
  height: 9px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: #ff8c1a;
  box-shadow: 0 0 12px #ff7a00;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.loading-kicker {
  font-family: monospace;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.16em;
  color: #ff9529;
  margin-bottom: 6px;
}

.loading-title {
  margin: 0 0 8px;
  font-size: 20px;
  font-weight: 800;
  letter-spacing: 0.04em;
}

.loading-status {
  margin: 0 0 18px;
  font-size: 13px;
  color: #9cb0c2;
  min-height: 20px;
}

.progress-track {
  width: 100%;
  height: 8px;
  background: #0b0e12;
  border: 1px solid rgba(175, 192, 212, 0.22);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #ff7a00, #ffaa44);
  box-shadow: 0 0 10px rgba(255, 122, 0, 0.6);
  transition: width 0.12s ease-out;
}

.progress-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 8px;
  font-family: monospace;
  font-size: 11px;
  color: #8496a8;
  font-variant-numeric: tabular-nums;
}
</style>
