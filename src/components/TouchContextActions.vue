<script setup lang="ts">
import { eventBus } from '@/core/eventBus';

const props = defineProps<{ interact: string; pickup: string }>();
const actions = ['interact', 'pickup'] as const;
</script>

<template>
  <div v-if="interact || pickup" class="context-actions">
    <template v-for="action in actions" :key="action">
      <button
        v-if="props[action]"
        type="button"
        :class="action"
        :title="props[action]"
        @click="eventBus.emit('touch:action', { type: action })"
      >
        <span class="caption" :data-label="props[action]">
          <i class="icon" aria-hidden="true"></i>
          <span class="label">{{ props[action] }}</span>
        </span>
      </button>
    </template>
  </div>
</template>

<style scoped>
.context-actions {
  position: fixed;
  right: calc(env(safe-area-inset-right) + 86px);
  bottom: calc(env(safe-area-inset-bottom) + 48px);
  display: grid;
  grid-template-columns: clamp(76px, 14vw, 112px) 56px;
  gap: 6px;
  pointer-events: none;
  z-index: 36;
}
.context-actions button {
  grid-row: 1;
  height: 44px;
  min-width: 0;
  display: grid;
  align-items: center;
  justify-items: end;
  padding: 0;
  border: 0;
  background: transparent;
  color: #fffee8;
  font: 600 11px/1.2 system-ui, sans-serif;
  pointer-events: auto;
  touch-action: manipulation;
}
.interact { grid-column: 1; }
.pickup { grid-column: 2; }
.caption {
  box-sizing: border-box;
  max-width: 100%;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 6px;
  background: rgb(0 0 0 / 50%);
  border: 1px solid rgb(255 254 232 / 20%);
  border-radius: 5px;
  text-shadow: 0 1px 2px #171e16;
}
.label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.icon {
  flex: 0 0 12px;
  height: 12px;
  background: url('./touch-action-icons.png') -60px 0 / 72px 12px no-repeat;
  image-rendering: pixelated;
}
[data-label="抚摸"] .icon { background-position-x: 0; }
[data-label="对话"] .icon { background-position-x: -12px; }
[data-label="交易"] .icon { background-position-x: -24px; }
[data-label="拾取"] .icon, [data-label="收起"] .icon { background-position-x: -36px; }
[data-label$="篝火"] .icon { background-position-x: -48px; }
button:active .caption { border-color: #e5b461; color: #ffd992; }
</style>
