<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue';
import { SHOW_DEV_TOOLS } from '@/config/featureFlags';
import { useGameStore } from '@/core/gameStore';

const ConfigSettingsModal = SHOW_DEV_TOOLS
  ? defineAsyncComponent(() => import('@/components/ConfigSettingsModal.vue'))
  : null;

const emit = defineEmits<{ enter: [] }>();
const store = useGameStore();
const showControls = ref(false);
const confirmReset = ref(false);
const showConfigModal = ref(false);

const completedQuests = computed(
  () => store.quests.filter((q) => q.claimed).length
);

function handleResetProfile(): void {
  if (!confirmReset.value) {
    confirmReset.value = true;
    return;
  }
  localStorage.removeItem('zero_sector_save_v6');
  window.location.reload();
}
</script>

<template>
  <div class="title-shell">
    <div class="scanlines"></div>
    <div class="bg-grid"></div>

    <div class="title-card">
      <div class="top-status">
        <span class="status-dot"></span>
        <span>WASTELAND EXTRACTION // SECTOR-00 ONLINE</span>
      </div>

      <div class="hero-row">
        <div class="hero-text">
          <div class="eyebrow">TACTICAL PIXEL EXTRACTION SHOOTER</div>
          <h1 class="game-title">废土余生</h1>
          <p class="game-desc">
            潜入危机四伏的废土工业区，搜刮高价值物资，击退拾荒者与重甲雇佣兵，在撤离倒计时结束前带回你的战利品。
          </p>

          <div class="profile-stats">
            <div class="p-stat">
              <span class="p-lbl">金币余额</span>
              <span class="p-val gold">🪙 {{ store.roubles.toLocaleString() }}</span>
            </div>
            <div class="p-stat">
              <span class="p-lbl">仓库资产</span>
              <span class="p-val">🪙 {{ store.stashValue.toLocaleString() }}</span>
            </div>
            <div class="p-stat">
              <span class="p-lbl">已完成任务</span>
              <span class="p-val">{{ completedQuests }} / {{ store.quests.length }}</span>
            </div>
          </div>
        </div>

        <div class="hero-visual">
          <div class="operator-frame">
            <div class="title-operator pixel-art"></div>
            <div class="frame-caption">SURVIVOR // READY</div>
          </div>
        </div>
      </div>

      <div class="actions-row">
        <button class="enter-btn" @click="emit('enter')">
          进入整备仓库 // ENTER HIDEOUT
        </button>
        <button v-if="SHOW_DEV_TOOLS" class="sec-btn" @click="showConfigModal = true">
          ⚙️ 配置设置
        </button>
        <button class="sec-btn" @click="showControls = !showControls">
          {{ showControls ? '收起操作指南' : '操作指南' }}
        </button>
        <button
          class="sec-btn danger"
          @click="handleResetProfile"
          @mouseleave="confirmReset = false"
        >
          {{ confirmReset ? '再次点击确认重置存档' : '重置存档' }}
        </button>
      </div>

      <div v-if="showControls" class="controls-drawer">
        <div class="ctrl-item"><kbd>WASD</kbd> <span>战术移动</span></div>
        <div class="ctrl-item"><kbd>Shift</kbd> <span>消耗耐力冲刺</span></div>
        <div class="ctrl-item"><kbd>左键</kbd> <span>开火 / 匕首近战</span></div>
        <div class="ctrl-item"><kbd>右键</kbd> <span>精确瞄准（缩散布）</span></div>
        <div class="ctrl-item"><kbd>R</kbd> <span>更换弹匣</span></div>
        <div class="ctrl-item"><kbd>E</kbd> <span>搜刮容器 / 交互</span></div>
        <div class="ctrl-item"><kbd>Tab</kbd> <span>打开随身背包</span></div>
        <div class="ctrl-item"><kbd>4 / 5</kbd> <span>快捷使用医疗品</span></div>
      </div>
    </div>

    <component :is="ConfigSettingsModal" v-if="SHOW_DEV_TOOLS && ConfigSettingsModal && showConfigModal" @close="showConfigModal = false" />
  </div>
</template>

<style scoped>
.title-shell {
  position: relative;
  min-height: 100vh;
  background: radial-gradient(circle at 55% 30%, #1c1610 0%, #0d1015 65%, #07090c 100%);
  color: #e8eef5;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  overflow: hidden;
}
.bg-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255, 122, 0, 0.045) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 122, 0, 0.045) 1px, transparent 1px);
  background-size: 40px 40px;
  pointer-events: none;
}
.scanlines {
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    to bottom,
    transparent 0px,
    transparent 2px,
    rgba(0, 0, 0, 0.18) 3px
  );
  pointer-events: none;
}
.title-card {
  position: relative;
  z-index: 2;
  width: min(840px, 95vw);
  background: rgba(11, 14, 19, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.22);
  border-top: 2px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 16px) 0, 100% 16px, 100% 100%, 0 100%);
  padding: 28px 32px;
  box-shadow: 0 28px 80px rgba(0, 0, 0, 0.8), 0 0 36px rgba(255, 122, 0, 0.08);
  display: flex;
  flex-direction: column;
  gap: 22px;
}
.top-status {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: monospace;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: #ff9529;
}
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ff7a00;
  box-shadow: 0 0 10px #ff7a00;
}
.hero-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 28px;
}
.hero-text {
  flex: 1;
}
.eyebrow {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.18em;
  color: #8296a8;
  margin-bottom: 6px;
}
.game-title {
  margin: 0;
  font-size: clamp(42px, 6vw, 64px);
  font-weight: 900;
  letter-spacing: 0.12em;
  line-height: 1.05;
  background: linear-gradient(180deg, #f7fafc 0%, #c8d6e5 58%, #f3c64f 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  text-shadow: 0 8px 30px rgba(0, 0, 0, 0.45);
}
.game-desc {
  margin: 14px 0 18px;
  font-size: 13px;
  line-height: 1.7;
  color: #9fb0c0;
}
.profile-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.p-stat {
  background: rgba(16, 20, 27, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.18);
  border-left: 2px solid #ff7a00;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.p-lbl {
  font-size: 10px;
  color: #8c9bae;
}
.p-val {
  font-size: 14px;
  font-weight: 700;
  color: #e8eef5;
  font-variant-numeric: tabular-nums;
}
.p-val.gold {
  color: #ff9529;
}
.hero-visual {
  flex-shrink: 0;
}
.operator-frame {
  width: 170px;
  height: 186px;
  background: radial-gradient(circle at center, #261d14 0%, #0d1015 80%);
  border: 1px solid rgba(255, 122, 0, 0.38);
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
}
.title-operator {
  width: 96px;
  height: 96px;
  background-image: url('/assets/sprites/operator_base_sheet.png');
  background-position: 0 0;
  background-size: 384px 96px;
  transform: scale(1.25);
  animation: titleBreath 2s ease-in-out infinite;
}
@keyframes titleBreath {
  0%, 100% { transform: scale(1.25) translateY(0); }
  50% { transform: scale(1.25, 1.28) translateY(-2px); }
}
.frame-caption {
  font-family: monospace;
  font-size: 10px;
  letter-spacing: 0.1em;
  color: #ff9529;
}
.actions-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.enter-btn {
  flex: 1;
  min-width: 240px;
  padding: 13px 22px;
  font-size: 15px;
  font-weight: 900;
  letter-spacing: 0.08em;
  border: 1px solid rgba(255, 154, 46, 0.7);
  clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 0 100%);
  cursor: pointer;
  background: linear-gradient(135deg, #ff7a00 0%, #d95d00 100%);
  color: #0b0d10;
  box-shadow: 0 10px 28px rgba(255, 122, 0, 0.3);
}
.enter-btn:hover {
  filter: brightness(1.08);
}
.sec-btn {
  padding: 13px 16px;
  font-size: 13px;
  font-weight: 700;
  border: 1px solid rgba(175, 192, 212, 0.25);
  background: rgba(18, 23, 30, 0.9);
  color: #cbd5e1;
  cursor: pointer;
}
.sec-btn:hover {
  border-color: #ff7a00;
  color: #ff9529;
}
.sec-btn.danger:hover {
  border-color: #ff3b30;
  color: #ff6b63;
}
.controls-drawer {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  padding: 12px;
  background: rgba(12, 16, 22, 0.92);
  border: 1px solid rgba(175, 192, 212, 0.18);
  border-left: 2px solid #ff7a00;
}
.ctrl-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #b4c2d0;
}
.ctrl-item kbd {
  padding: 2px 6px;
  font-size: 11px;
  font-family: monospace;
  background: #141920;
  border: 1px solid rgba(255, 122, 0, 0.4);
  color: #ff9529;
}
</style>
