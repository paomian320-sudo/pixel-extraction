<script setup lang="ts">
defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  close: [];
  select: [modeId: 'wasteland_hunt'];
}>();
</script>

<template>
  <div v-if="open" class="mode-overlay" @click.self="emit('close')">
    <div class="mode-modal">
      <div class="mode-header">
        <div>
          <span class="mode-kicker">OPERATION SELECT // 战区部署</span>
          <h2>选择行动模式</h2>
        </div>
        <button class="close-btn" @click="emit('close')">✕</button>
      </div>

      <div class="mode-list">
        <button class="mode-card" @click="emit('select', 'wasteland_hunt')">
          <div class="mode-badge">唯一开放 // RANDOMIZED RAID</div>
          <div class="mode-title-row">
            <h3>荒野狩猎</h3>
            <span class="mode-tag">全随机生成</span>
          </div>
          <p class="mode-desc">
            深入未知荒野战区。每次部署都会随机生成地形地貌、废墟建筑、物资箱分布、游荡武装与撤离点位置（支持单人或最多4人小队同图出击）。
          </p>
          <div class="mode-meta">
            <span>📦 随机物资箱 (12~16)</span>
            <span>💀 随机敌对武装 + 首领</span>
            <span>🚁 随机撤离点 (2处)</span>
          </div>
          <div class="mode-cta">点击进入荒野狩猎 →</div>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mode-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(6, 8, 12, 0.84);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(8px, 2vh, 20px);
}

.mode-modal {
  width: min(560px, 100%);
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  background: rgba(11, 14, 19, 0.95);
  border: 1px solid rgba(175, 192, 212, 0.24);
  border-top: 2px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
  padding: clamp(14px, 2.5vh, 22px);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.75);
  color: #e8eef5;
}

.mode-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 18px;
}

.mode-kicker {
  display: block;
  font-family: monospace;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: #ff9529;
  margin-bottom: 4px;
}

.mode-header h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
}

.close-btn {
  background: rgba(18, 23, 30, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.24);
  color: #9fb0c0;
  width: 32px;
  height: 32px;
  cursor: pointer;
  font-size: 14px;
}

.close-btn:hover {
  color: #ff9529;
  border-color: #ff7a00;
}

.mode-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mode-card {
  width: 100%;
  text-align: left;
  background: linear-gradient(145deg, rgba(20, 25, 33, 0.95) 0%, rgba(12, 15, 20, 0.95) 100%);
  border: 1px solid rgba(175, 192, 212, 0.24);
  border-left: 3px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%);
  padding: 18px;
  cursor: pointer;
  color: inherit;
  transition: border-color 0.18s ease, transform 0.18s ease, box-shadow 0.18s ease;
}

.mode-card:hover {
  border-color: #ff7a00;
  transform: translateY(-2px);
  box-shadow: 0 10px 28px rgba(255, 122, 0, 0.2);
}

.mode-badge {
  display: inline-block;
  font-family: monospace;
  font-size: 10px;
  font-weight: 800;
  color: #ff9529;
  background: rgba(255, 122, 0, 0.14);
  border: 1px solid rgba(255, 122, 0, 0.45);
  padding: 2px 8px;
  margin-bottom: 10px;
}

.mode-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.mode-title-row h3 {
  margin: 0;
  font-size: 20px;
  color: #ffffff;
}

.mode-tag {
  font-family: monospace;
  font-size: 11px;
  font-weight: 700;
  color: #4cc9f0;
  background: rgba(76, 201, 240, 0.12);
  border: 1px solid rgba(76, 201, 240, 0.42);
  padding: 2px 8px;
}

.mode-desc {
  margin: 0 0 14px;
  font-size: 13px;
  line-height: 1.55;
  color: #9eb0c2;
}

.mode-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12px;
  color: #c8d4e0;
  margin-bottom: 14px;
}

.mode-meta span {
  background: rgba(10, 12, 16, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.18);
  padding: 4px 9px;
}

.mode-cta {
  font-family: monospace;
  font-size: 13px;
  font-weight: 800;
  color: #ff9529;
  text-align: right;
}
</style>
