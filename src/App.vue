<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import type Phaser from 'phaser';
import HideoutHubHud from '@/components/HideoutHubHud.vue';
import InventoryModal from '@/components/InventoryModal.vue';
import LoginModal from '@/components/LoginModal.vue';
import RaidHud from '@/components/RaidHud.vue';
import RaidLoadingOverlay from '@/components/RaidLoadingOverlay.vue';
import RaidResultModal from '@/components/RaidResultModal.vue';
import CatastropheHud from '@/components/CatastropheHud.vue';
import TitleScreen from '@/components/TitleScreen.vue';
import { SHOW_DEV_TOOLS } from '@/config/featureFlags';
import { useAuthStore } from '@/core/authStore';
import { soundEngine } from '@/audio/soundEngine';
import { eventBus } from '@/core/eventBus';
import {
  exitGameFullscreen,
  onFullscreenChange,
} from '@/core/fullscreen';
import { resolveCatastropheRaidMap, useGameStore } from '@/core/gameStore';
import { useMultiplayerStore } from '@/core/multiplayerStore';
import type { MapDocument, PlaytestOptions } from '@/data/mapCatalog';
import { createDefaultCatastropheMap } from '@/data/catastrophe';
import { createPhaserGame } from '@/game/createGame';
import {
  buildMapDocumentFromTiled,
  loadTiledMap,
  STANDALONE_TILED_MAPS,
} from '@/game/map/tiledLoader';
import type { TimeOfDayId } from '@/game/map/timeOfDay';

const MapEditor = SHOW_DEV_TOOLS
  ? defineAsyncComponent(() => import('@/components/MapEditor.vue'))
  : null;

const auth = useAuthStore();
const store = useGameStore();
const showTitle = ref(true);
const showEditor = ref(false);
const dismissPortraitHint = ref(false);
const customMapDoc = ref<MapDocument | null>(null);
const selectedTimeOfDay = ref<TimeOfDayId>('noon');

async function loadDefaultScrapyardDoc(): Promise<MapDocument | null> {
  const def = STANDALONE_TILED_MAPS.find((m) => m.id === 'scrapyard') ?? STANDALONE_TILED_MAPS[0];
  if (!def) return null;
  try {
    const loaded = await loadTiledMap(def.url);
    return buildMapDocumentFromTiled(def, loaded);
  } catch {
    return null;
  }
}

function handlePlayTiledMap(doc: MapDocument, timeOfDay: TimeOfDayId): void {
  playtestOpts.value = null;
  customMapDoc.value = doc;
  selectedTimeOfDay.value = timeOfDay;
  store.startRaid(false, 'wasteland_hunt');
}
const raidMapDoc = ref<MapDocument | null>(null);
const playtestOpts = ref<PlaytestOptions | null>(null);
const phaserContainer = ref<HTMLElement | null>(null);
const hideoutContainer = ref<HTMLElement | null>(null);
const raidLoading = ref(false);
const raidReady = ref(false);
let gameInstance: Phaser.Game | null = null;
let hideoutGameInstance: Phaser.Game | null = null;
let unbindFullscreen: (() => void) | null = null;

const isHideoutHubActive = computed(
  () => !showTitle.value && !(SHOW_DEV_TOOLS && auth.isAdmin && showEditor.value) && !store.inRaid
);

async function syncHideoutPhaser(active: boolean): Promise<void> {
  if (active) {
    await nextTick();
    if (hideoutContainer.value && !hideoutGameInstance) {
      hideoutGameInstance = createPhaserGame(
        hideoutContainer.value,
        store.loadout,
        store.activeAmmoDef.ammoLevel ?? 1,
        store.activeAmmoDef.shortName,
        null,
        0,
        false,
        store.selectedOperatorId,
        null,
        'noon',
        'HideoutScene'
      );
    }
  } else if (hideoutGameInstance) {
    hideoutGameInstance.destroy(true);
    hideoutGameInstance = null;
  }
}

watch(isHideoutHubActive, (active) => {
  void syncHideoutPhaser(active);
});

function handlePlaytestMap(doc: MapDocument, opts?: PlaytestOptions): void {
  customMapDoc.value = doc;
  playtestOpts.value = opts ?? null;
  showEditor.value = false;
  showTitle.value = false;
  store.startRaid(true, doc.catastrophe ? 'catastrophe' : 'wasteland_hunt');
}

function handleBeforeUnload(e: BeforeUnloadEvent): void {
  if (store.inRaid && store.activeRaid) {
    e.preventDefault();
    e.returnValue = '';
  }
}

window.addEventListener('beforeunload', handleBeforeUnload);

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
      soundEngine.stopBgm(600);
      raidLoading.value = true;
      raidReady.value = false;
      raidMapDoc.value = customMapDoc.value;
      if (store.raidMode === 'catastrophe') {
        try {
          raidMapDoc.value = resolveCatastropheRaidMap(store.selectedRaidMapId ?? undefined, customMapDoc.value ?? undefined);
        } catch (error) {
          raidMapDoc.value = createDefaultCatastropheMap();
          store.selectedRaidMapId = null;
          eventBus.emit('raid:log', {
            text: `${error instanceof Error ? error.message : '所选灾变关卡无法加载。'}已载入内置关卡。`,
            tone: 'warn',
          });
        }
      } else if (!raidMapDoc.value) {
        const mp = useMultiplayerStore();
        const targetDef = mp.pendingRaidMapId
          ? STANDALONE_TILED_MAPS.find((m) => m.id === mp.pendingRaidMapId)
          : null;
        if (targetDef) {
          const loaded = await loadTiledMap(targetDef.url);
          raidMapDoc.value = buildMapDocumentFromTiled(targetDef, loaded);
          selectedTimeOfDay.value = (mp.pendingRaidTimeOfDay as TimeOfDayId) || 'evening';
          mp.pendingRaidMapId = null;
        } else {
          // 默认只进入正式「废车拆解场」地图，不再掉进旧版方块荒地兜底图
          raidMapDoc.value = await loadDefaultScrapyardDoc();
        }
        customMapDoc.value = raidMapDoc.value;
      }
      await nextTick();
      if (phaserContainer.value && !gameInstance) {
        const pt = playtestOpts.value;
        gameInstance = createPhaserGame(
          phaserContainer.value,
          pt ? pt.loadout : store.loadout,
          pt ? pt.ammoLevel : (store.activeAmmoDef.ammoLevel ?? 1),
          pt ? pt.ammoName : store.activeAmmoDef.shortName,
          raidMapDoc.value,
          pt ? pt.reserveAmmo : store.raidReserveAmmo,
          Boolean(pt?.godMode),
          store.selectedOperatorId,
          store.getOperatorSkillLevels(store.selectedOperatorId),
          selectedTimeOfDay.value
        );
      }
    } else {
      soundEngine.playBgm('/assets/bgm/hideout_dusk.wav', 0.3);
      customMapDoc.value = null;
      raidMapDoc.value = null;
      playtestOpts.value = null;
      selectedTimeOfDay.value = 'noon';
      raidLoading.value = false;
      raidReady.value = false;
      if (gameInstance) {
        gameInstance.destroy(true);
        gameInstance = null;
      }
      // 离开战局时退出全屏，把浏览器地址栏/工具栏还给仓库等界面
      void exitGameFullscreen();
    }
  }
);

onMounted(() => {
  void auth.initAuth();
  if (isHideoutHubActive.value) {
    void syncHideoutPhaser(true);
  }
  if (store.inRaid && !gameInstance) {
    void (async () => {
      if (!raidMapDoc.value && store.raidMode !== 'catastrophe') {
        raidMapDoc.value = await loadDefaultScrapyardDoc();
        customMapDoc.value = raidMapDoc.value;
      }
      await nextTick();
      if (phaserContainer.value && !gameInstance) {
        const pt = playtestOpts.value;
        gameInstance = createPhaserGame(
          phaserContainer.value,
          pt ? pt.loadout : store.loadout,
          pt ? pt.ammoLevel : (store.activeAmmoDef.ammoLevel ?? 1),
          pt ? pt.ammoName : store.activeAmmoDef.shortName,
          raidMapDoc.value,
          pt ? pt.reserveAmmo : store.raidReserveAmmo,
          Boolean(pt?.godMode),
          store.selectedOperatorId,
          store.getOperatorSkillLevels(store.selectedOperatorId)
        );
      }
    })();
  }
  // 全屏切换会改变视口尺寸，等一帧后让 Phaser 重新对齐画布
  unbindFullscreen = onFullscreenChange(() => {
    requestAnimationFrame(() => {
      if (gameInstance) gameInstance.scale.refresh();
      if (hideoutGameInstance) hideoutGameInstance.scale.refresh();
    });
  });
  if (!store.inRaid) {
    soundEngine.playBgm('/assets/bgm/hideout_dusk.wav', 0.3);
  }
});

onUnmounted(() => {
  soundEngine.stopBgm(0);
  window.removeEventListener('beforeunload', handleBeforeUnload);
  unbindTab();
  unbindReady();
  unbindFullscreen?.();
  if (gameInstance) {
    gameInstance.destroy(true);
    gameInstance = null;
  }
  if (hideoutGameInstance) {
    hideoutGameInstance.destroy(true);
    hideoutGameInstance = null;
  }
});
</script>

<template>
  <TitleScreen
    v-if="showTitle && !(SHOW_DEV_TOOLS && auth.isAdmin && showEditor) && !store.inRaid"
    @enter="showTitle = false"
    @open-editor="SHOW_DEV_TOOLS && auth.isAdmin && (showEditor = true)"
  />
  <component
    :is="MapEditor"
    v-else-if="SHOW_DEV_TOOLS && auth.isAdmin && MapEditor && showEditor && !store.inRaid"
    @close="showEditor = false"
    @playtest="handlePlaytestMap"
  />
  <div v-else-if="!store.inRaid" class="raid-viewport">
    <div ref="hideoutContainer" class="phaser-host"></div>
    <HideoutHubHud
      @back-title="showTitle = true"
      @open-editor="SHOW_DEV_TOOLS && auth.isAdmin && (showEditor = true)"
      @play-tiled="handlePlayTiledMap"
    />
  </div>

  <div v-else class="raid-viewport">
    <div ref="phaserContainer" class="phaser-host"></div>
    <RaidHud @back-title="store.exitToHideout(); showTitle = true" />
    <CatastropheHud v-if="store.raidMode === 'catastrophe' && !store.raidSummary" />
    <InventoryModal v-if="store.inventoryOpen" />
    <RaidResultModal />
    <RaidLoadingOverlay
      v-if="raidLoading"
      :ready="raidReady"
      :mode="store.raidMode"
      :map-name="raidMapDoc?.name"
      @done="raidLoading = false"
    />
  </div>

  <!-- 账号登录 / 注册弹窗 -->
  <LoginModal v-if="auth.authChecked && !auth.isLoggedIn && !showTitle" />

  <!-- 手机竖屏横置提示 -->
  <div v-if="!dismissPortraitHint" class="portrait-lock-overlay">
    <div class="portrait-card">
      <div class="portrait-icon">↻</div>
      <div class="portrait-title">ISAC // 建议横屏游玩</div>
      <div class="portrait-desc">请将设备旋转至横向，以获得最佳双摇杆战斗与背包操作视野。</div>
      <button type="button" class="portrait-dismiss" @click="dismissPortraitHint = true">
        仍要继续
      </button>
    </div>
  </div>
</template>

<style scoped>
.raid-viewport {
  position: relative;
  width: 100vw;
  height: 100dvh;
  overflow: hidden;
  background: #14181c;
  touch-action: none;
}
.phaser-host {
  width: 100%;
  height: 100%;
  touch-action: none;
}
.phaser-host :deep(canvas) {
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}
.portrait-lock-overlay {
  display: none;
}
@media (orientation: portrait) and (max-width: 767px) {
  .portrait-lock-overlay {
    position: fixed;
    inset: 0;
    z-index: 9999;
    background: rgba(7, 9, 12, 0.94);
    backdrop-filter: blur(6px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }
}
.portrait-card {
  max-width: 320px;
  background: rgba(14, 18, 24, 0.96);
  border: 1px solid rgba(255, 140, 26, 0.55);
  border-left: 3px solid #ff8c1a;
  padding: 22px 20px;
  text-align: center;
  clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 0 100%);
}
.portrait-icon {
  font-size: 40px;
  margin-bottom: 10px;
}
.portrait-title {
  font-size: 16px;
  font-weight: 800;
  color: #ff9f40;
  margin-bottom: 8px;
}
.portrait-desc {
  font-size: 13px;
  color: #b8c4d0;
  line-height: 1.5;
  margin-bottom: 16px;
}
.portrait-dismiss {
  background: rgba(255, 140, 26, 0.16);
  border: 1px solid rgba(255, 140, 26, 0.6);
  color: #ff9f40;
  padding: 8px 18px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
</style>
