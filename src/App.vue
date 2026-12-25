<script setup lang="ts">
import { defineAsyncComponent, nextTick, onUnmounted, ref, watch } from 'vue';
import type Phaser from 'phaser';
import HideoutScreen from '@/components/HideoutScreen.vue';
import InventoryModal from '@/components/InventoryModal.vue';
import RaidHud from '@/components/RaidHud.vue';
import RaidLoadingOverlay from '@/components/RaidLoadingOverlay.vue';
import RaidResultModal from '@/components/RaidResultModal.vue';
import TitleScreen from '@/components/TitleScreen.vue';
import { SHOW_DEV_TOOLS } from '@/config/featureFlags';
import { eventBus } from '@/core/eventBus';
import { useGameStore } from '@/core/gameStore';
import type { MapDocument, PlaytestOptions } from '@/data/mapCatalog';
import { createPhaserGame } from '@/game/createGame';

const MapEditor = SHOW_DEV_TOOLS
  ? defineAsyncComponent(() => import('@/components/MapEditor.vue'))
  : null;

const store = useGameStore();
const showTitle = ref(true);
const showEditor = ref(false);
const customMapDoc = ref<MapDocument | null>(null);
const playtestOpts = ref<PlaytestOptions | null>(null);
const phaserContainer = ref<HTMLElement | null>(null);
const raidLoading = ref(false);
const raidReady = ref(false);
let gameInstance: Phaser.Game | null = null;

function handlePlaytestMap(doc: MapDocument, opts?: PlaytestOptions): void {
  customMapDoc.value = doc;
  playtestOpts.value = opts ?? null;
  showEditor.value = false;
  showTitle.value = false;
  store.startRaid();
}

const unbindTab = eventBus.on('inventory:toggle', (open) => {
  store.inventoryOpen = open;
  if (!open) {
    store.activeContainer = null;
  }
});

const unbindReady = eventBus.on('raid:ready', () => {
  raidReady.value = true;
});

watch(
  () => store.inRaid,
  async (inRaid) => {
    if (inRaid) {
      raidLoading.value = true;
      raidReady.value = false;
      await nextTick();
      if (phaserContainer.value && !gameInstance) {
        const pt = playtestOpts.value;
        gameInstance = createPhaserGame(
          phaserContainer.value,
          pt ? pt.loadout : store.loadout,
          pt ? pt.ammoLevel : (store.activeAmmoDef.ammoLevel ?? 1),
          pt ? pt.ammoName : store.activeAmmoDef.shortName,
          customMapDoc.value,
          pt ? pt.reserveAmmo : store.realReserveAmmo,
          Boolean(pt?.godMode)
        );
      }
    } else {
      customMapDoc.value = null;
      playtestOpts.value = null;
      raidLoading.value = false;
      raidReady.value = false;
      if (gameInstance) {
        gameInstance.destroy(true);
        gameInstance = null;
      }
    }
  }
);

onUnmounted(() => {
  unbindTab();
  unbindReady();
  if (gameInstance) {
    gameInstance.destroy(true);
    gameInstance = null;
  }
});
</script>

<template>
  <TitleScreen v-if="showTitle && !(SHOW_DEV_TOOLS && showEditor) && !store.inRaid" @enter="showTitle = false" />
  <component
    :is="MapEditor"
    v-else-if="SHOW_DEV_TOOLS && MapEditor && showEditor && !store.inRaid"
    @close="showEditor = false"
    @playtest="handlePlaytestMap"
  />
  <HideoutScreen
    v-else-if="!store.inRaid"
    @back-title="showTitle = true"
    @open-editor="SHOW_DEV_TOOLS && (showEditor = true)"
  />

  <div v-else class="raid-viewport">
    <div ref="phaserContainer" class="phaser-host"></div>
    <RaidHud />
    <InventoryModal v-if="store.inventoryOpen" />
    <RaidResultModal />
    <RaidLoadingOverlay v-if="raidLoading" :ready="raidReady" @done="raidLoading = false" />
  </div>
</template>

<style scoped>
.raid-viewport {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #14181c;
}
.phaser-host {
  width: 100%;
  height: 100%;
}
</style>
