<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { eventBus } from '@/core/eventBus';

const aimRadius = 48;
const fireRadius = aimRadius * 2;
const releaseRadius = aimRadius * 1.8;
const center = ref<{ x: number; y: number } | null>(null);
const knob = ref({ x: 0, y: 0, angle: 0, showRange: false, firing: false });
const hintKey = 'touch-aim-fire-hint-seen';
let hintSeen = false;
const showFireHint = ref(false);
let hintTimer: number | undefined;
let pointerId: number | null = null;

function update(e: PointerEvent): void {
  if (!center.value || e.pointerId !== pointerId) return;
  const dx = e.clientX - center.value.x;
  const dy = e.clientY - center.value.y;
  const distance = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const scale = distance > fireRadius ? fireRadius / distance : 1;
  const firing = knob.value.firing ? distance > releaseRadius : distance >= fireRadius;
  knob.value = { x: dx * scale, y: dy * scale, angle, showRange: distance >= aimRadius, firing };
  const aiming = distance > 8;
  eventBus.emit('touch:aim', { active: aiming, angle: aiming ? angle : null, firing });
}

function start(e: PointerEvent): void {
  if (pointerId !== null || e.button !== 0) return;
  pointerId = e.pointerId;
  if (!hintSeen) {
    hintSeen = true;
    showFireHint.value = true;
    try { localStorage.setItem(hintKey, '1'); } catch {}
    hintTimer = window.setTimeout(() => { showFireHint.value = false; }, 2400);
  }
  center.value = { x: e.clientX, y: e.clientY };
  // Window listeners also track the gesture if pointer capture is unavailable.
  try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
  update(e);
}

function reset(): void {
  if (pointerId === null) return;
  pointerId = null;
  center.value = null;
  knob.value.firing = false;
  eventBus.emit('touch:aim', { angle: null, active: false, firing: false });
}

function end(e: PointerEvent): void {
  if (e.pointerId === pointerId) reset();
}

onMounted(() => {
  try { hintSeen = localStorage.getItem(hintKey) === '1'; } catch {}
  window.addEventListener('pointermove', update);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('blur', reset);
  document.addEventListener('visibilitychange', reset);
});
onBeforeUnmount(() => {
  window.clearTimeout(hintTimer);
  reset();
  window.removeEventListener('pointermove', update);
  window.removeEventListener('pointerup', end);
  window.removeEventListener('pointercancel', end);
  window.removeEventListener('blur', reset);
  document.removeEventListener('visibilitychange', reset);
});
</script>

<template>
  <div class="touch-zone touch-zone-right" @pointerdown.prevent="start" @lostpointercapture="end">
    <div v-if="showFireHint" class="fire-hint" role="status">拖至外圈开火</div>
    <div v-if="!center" class="aim-hint" aria-label="瞄准"><b>⊕</b></div>
    <div v-else class="aim-stick" :class="{ firing: knob.firing }" :style="{
      left: center.x + 'px', top: center.y + 'px',
      '--radius': aimRadius + 'px', '--angle': knob.angle + 'rad',
    }">
      <div v-if="knob.showRange" class="fire-range"></div>
      <div class="aim-disc"></div>
      <div class="aim-knob" :style="{ transform: `translate(${knob.x}px, ${knob.y}px)` }"></div>
    </div>
  </div>
</template>

<style scoped>
.aim-hint {
  position: fixed;
  right: calc(env(safe-area-inset-right) + 18px);
  bottom: calc(env(safe-area-inset-bottom) + 42px);
  box-sizing: border-box;
  width: 56px;
  height: 56px;
  border: 1px dashed rgba(246, 246, 220, .52);
  border-radius: 50%;
  background: #23332930;
  color: #d5dbe2;
  font: 700 10px/1.2 sans-serif;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 2px;
  pointer-events: none;
}
.aim-hint b { color: #e3e9df; font-size: 23px; line-height: 1; }
.fire-hint {
  position: fixed;
  right: calc(env(safe-area-inset-right) + 18px);
  bottom: calc(env(safe-area-inset-bottom) + 14px);
  color: white;
  font: 600 12px system-ui, sans-serif;
  text-shadow: 0 1px 3px #111;
  pointer-events: none;
}
.aim-stick {
  position: fixed;
  width: calc(2 * var(--radius));
  height: calc(2 * var(--radius));
  transform: translate(-50%, -50%);
  display: grid;
  place-items: center;
  pointer-events: none;
}
.aim-disc, .fire-range, .aim-knob { border-radius: 50%; box-sizing: border-box; }
.aim-disc {
  position: absolute;
  inset: 0;
  border: 1px solid rgba(232, 213, 195, .65);
  background: rgba(15, 23, 42, .42);
  display: grid;
  align-items: end;
  justify-items: center;
  padding-bottom: 6px;
  color: #e3e7eb;
  font-size: 11px;
}
.fire-range {
  position: absolute;
  inset: -50%;
  border: 1px solid rgba(255, 151, 127, .42);
  background: radial-gradient(circle closest-side, transparent 49%, rgba(245, 126, 101, .06) 51%, rgba(245, 126, 101, .13) 100%);
}
.firing .fire-range::after {
  content: '';
  position: absolute;
  inset: -1px;
  border: 2px solid #ffa084;
  border-radius: inherit;
  mask-image: conic-gradient(from 72deg, black 0deg 36deg, transparent 36deg);
  transform: rotate(var(--angle));
}
.aim-knob {
  width: 36px;
  height: 36px;
  border: 1px solid #c6b8ac;
  background: rgba(87, 77, 73, .72);
}
.firing .aim-knob { border-color: #ff9e88; background: rgba(175, 71, 58, .72); }
</style>

