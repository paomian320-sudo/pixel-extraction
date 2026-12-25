<script setup lang="ts">
import { nextTick, onUnmounted, ref, watch } from 'vue';
import type Phaser from 'phaser';
import HideoutScreen from '@/components/HideoutScreen.vue';
import InventoryModal from '@/components/InventoryModal.vue';
import MapEditor from '@/components/MapEditor.vue';
import RaidHud from '@/components/RaidHud.vue';
import RaidLoadingOverlay from '@/components/RaidLoadingOverlay.vue';
import RaidResultModal from '@/components/RaidResultModal.vue';
import TitleScreen from '@/components/TitleScreen.vue';
import { eventBus } from '@/core/eventBus';
import { useGameStore } from '@/core/gameStore';
import type { MapDocument, PlaytestOptions } from '@/data/mapCatalog';
import { createPhaserGame } from '@/game/createGame';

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
  <TitleScreen v-if="showTitle && !showEditor && !store.inRaid" @enter="showTitle = false" />
  <MapEditor
    v-else-if="showEditor && !store.inRaid"
    @close="showEditor = false"
    @playtest="handlePlaytestMap"
  />
  <HideoutScreen
    v-else-if="!store.inRaid"
    @back-title="showTitle = true"
    @open-editor="showEditor = true"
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
