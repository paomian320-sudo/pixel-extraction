<script setup lang="ts">
import { computed } from 'vue';
import { SHOW_DEV_TOOLS } from '@/config/featureFlags';
import { eventBus } from '@/core/eventBus';
import { useGameStore } from '@/core/gameStore';

const store = useGameStore();
const state = computed(() => store.catastropheHud);
const timer = computed(() => {
  const total = Math.max(0, Math.ceil(state.value?.secondsLeft ?? 0));
  return `${Math.floor(total / 60).toString().padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}`;
});

function purchase(action: 'ammo' | 'upgrade' | 'close'): void {
  eventBus.emit('catastrophe:purchase', action);
}
</script>

<template>
  <section v-if="state" class="catastrophe-overlay">
    <div class="mission-panel">
      <div class="mission-header">
        <span class="mission-mode">灾变</span>
        <strong>{{ state.stageName }}</strong>
        <span class="points">{{ state.points.toLocaleString() }} 积分</span>
      </div>
      <p class="objective">{{ state.objective }}</p>
      <div class="mission-details">
        <span v-if="state.remaining > 0">剩余目标 {{ state.remaining }}</span>
        <span v-if="state.secondsLeft !== null" class="timer">{{ timer }}</span>
        <span>枪械强化 {{ state.upgradeLevel }}/5 · 伤害 +{{ state.upgradeLevel * 20 }}%</span>
      </div>
      <p v-if="SHOW_DEV_TOOLS && state.debug" class="mission-debug">{{ state.debug }}</p>
    </div>

    <div v-if="state.shopOpen" class="shop-backdrop" @pointerdown.stop @pointerup.stop @click.stop>
      <section class="supply-shop" role="dialog" aria-modal="true" aria-labelledby="catastrophe-shop-title">
        <header class="shop-header">
          <div>
            <span class="shop-kicker">灾变补给站</span>
            <h2 id="catastrophe-shop-title">售卖机</h2>
          </div>
          <button class="close-button" aria-label="关闭售卖机" @click="purchase('close')">×</button>
        </header>
        <div class="shop-balance">可用积分 <strong>{{ state.points.toLocaleString() }}</strong></div>
        <div class="purchase-list">
          <button class="purchase-card" :disabled="!state.canBuyAmmo" @click="purchase('ammo')">
            <span class="purchase-name">弹药补给</span>
            <span class="purchase-description">当前弹种储备 +120 发</span>
            <span class="purchase-price">{{ state.ammoCost }} 积分</span>
          </button>
          <button class="purchase-card" :disabled="!state.canUpgrade" @click="purchase('upgrade')">
            <span class="purchase-name">枪械强化 · {{ state.upgradeLevel }}/5</span>
            <span class="purchase-description">每级枪械伤害 +20%，最高 +100%</span>
            <span class="purchase-price">{{ state.upgradeLevel >= 5 ? '已达到最高等级' : `${state.upgradeCost} 积分` }}</span>
          </button>
        </div>
        <p class="shop-note">补给期间行动暂停，积分、购买弹药和强化仅在本局有效。</p>
        <button class="continue-button" @click="purchase('close')">继续行动</button>
      </section>
    </div>
  </section>
</template>

<style scoped>
.catastrophe-overlay { position: absolute; inset: 0; pointer-events: none; color: #edf2f6; z-index: 42; }
.mission-panel { position: absolute; left: 16px; top: 188px; width: min(310px, calc(100vw - 32px)); padding: 12px 14px; background: rgba(14, 17, 23, 0.9); border: 1px solid rgba(211, 91, 87, 0.55); border-left: 3px solid #e36b5f; box-shadow: 0 8px 22px #0004; }
.mission-header { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.mission-mode { color: #ff9b8a; font-weight: 800; }
.points { margin-left: auto; color: #ffd58c; white-space: nowrap; font-variant-numeric: tabular-nums; }
.objective { margin: 9px 0; line-height: 1.6; font-size: 13px; color: #e2e8ee; }
.mission-details { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 12px; font-size: 11px; color: #9eafbf; }
.timer { color: #ffba87; font-weight: 800; font-variant-numeric: tabular-nums; }
.mission-debug { margin: 8px 0 0; font-family: monospace; color: #8b9baa; font-size: 10px; overflow-wrap: anywhere; }
.shop-backdrop { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 16px; background: #06090dc9; backdrop-filter: blur(5px); pointer-events: auto; }
.supply-shop { width: min(460px, 100%); max-height: calc(100dvh - 32px); overflow-y: auto; padding: 24px; background: #10161f; border: 1px solid #4a4a50; border-top: 3px solid #e7775f; box-shadow: 0 24px 64px #0009; }
.shop-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; }
.shop-kicker { font-size: 11px; color: #eea28a; letter-spacing: 0.12em; }
.shop-header h2 { margin: 5px 0 20px; font-size: 25px; }
.close-button { width: 32px; height: 32px; background: #1e2936; border: 1px solid #465466; color: #cbd5e1; font-size: 24px; cursor: pointer; }
.shop-balance { display: flex; align-items: center; justify-content: space-between; padding: 10px 0 15px; border-bottom: 1px solid #2a3543; color: #aebac8; font-size: 13px; }
.shop-balance strong { font-size: 26px; color: #ffd58c; font-variant-numeric: tabular-nums; }
.purchase-list { display: grid; gap: 12px; margin: 18px 0; }
.purchase-card { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 16px; border: 1px solid #495365; background: #1a2330; text-align: left; cursor: pointer; color: #e8edf5; }
.purchase-card:hover:enabled { border-color: #e7775f; background: #222c3a; }
.purchase-card:disabled { opacity: 0.5; cursor: default; }
.purchase-name { font-size: 15px; font-weight: 800; }
.purchase-description { color: #a9b7c9; font-size: 12px; }
.purchase-price { align-self: flex-end; color: #ffd58c; font-size: 13px; font-weight: 800; }
.shop-note { margin: 0 0 18px; color: #93a3b6; font-size: 12px; line-height: 1.6; }
.continue-button { width: 100%; padding: 12px; border: 1px solid #ee9878; background: #d96e50; color: #111820; font-size: 14px; font-weight: 800; cursor: pointer; }
@media (max-height: 640px), (max-width: 1080px) {
  .mission-panel { top: 90px; left: auto; right: 8px; width: min(244px, 35vw); padding: 7px 9px; }
  .mission-header, .objective { font-size: 10px; }
  .objective { margin: 5px 0; }
  .mission-details { font-size: 9px; gap: 4px 8px; }
  .mission-debug { display: none; }
  .supply-shop { padding: 16px; width: min(430px, 100%); }
  .shop-header h2 { font-size: 20px; margin-bottom: 8px; }
  .purchase-list { grid-template-columns: 1fr 1fr; margin: 10px 0; }
  .purchase-card { padding: 10px; }
  .purchase-name { font-size: 12px; }
  .purchase-description, .purchase-price, .shop-note { font-size: 10px; }
  .shop-note { margin-bottom: 10px; }
}
</style>
