<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue';
import ModeSelectModal from '@/components/ModeSelectModal.vue';
import OperatorRecruitModal from '@/components/OperatorRecruitModal.vue';
import SafeBoxUpgradeModal from '@/components/SafeBoxUpgradeModal.vue';
import SquadPanel from '@/components/SquadPanel.vue';
import MerchantMissions from './MerchantMissions.vue';
import RunnerLoadingBar from '@/components/RunnerLoadingBar.vue';
import StashGearModal from '@/components/StashGearModal.vue';
import TraderModal from '@/components/TraderModal.vue';
import WardrobeModal from '@/components/WardrobeModal.vue';
import { SHOW_DEV_TOOLS } from '@/config/featureFlags';
import { useAuthStore } from '@/core/authStore';
import { eventBus } from '@/core/eventBus';
import { isFullscreenActive, toggleGameFullscreen } from '@/core/fullscreen';
import { useGameStore } from '@/core/gameStore';
import { useMultiplayerStore } from '@/core/multiplayerStore';
import { soundEngine } from '@/audio/soundEngine';
import type { MapDocument } from '@/data/mapCatalog';
import { getOperatorDef } from '@/data/operators';
import type { TimeOfDayId } from '@/game/map/timeOfDay';

const ConfigSettingsModal = SHOW_DEV_TOOLS
  ? defineAsyncComponent(() => import('@/components/ConfigSettingsModal.vue'))
  : null;
const AdminPanelModal = defineAsyncComponent(() => import('@/components/AdminPanelModal.vue'));

const emit = defineEmits<{
  'back-title': [];
  'open-editor': [];
  'play-tiled': [doc: MapDocument, timeOfDay: TimeOfDayId];
}>();

const auth = useAuthStore();
const store = useGameStore();
const mp = useMultiplayerStore();
const hideoutOwner = computed(() => {
  const room = mp.currentRoom;
  return room?.status === 'lobby' ? room.members.find((m) => m.userId === room.hostId)?.username : '';
});

type StationModalId =
  | null
  | 'gear'
  | 'stash'
  | 'safebox'
  | 'deploy'
  | 'tradeShop'
  | 'trader'
  | 'squad'
  | 'recruit'
  | 'wardrobe'
  | 'config'
  | 'admin';

const activeModal = ref<StationModalId>(null);
const escMenuOpen = ref(false);
const prompt = ref<{ stationId: string; label: string } | null>(null);
const worldLabels = ref<{
  id: string;
  text: string;
  x: number;
  y: number;
  kind: 'prompt' | 'station';
  active?: boolean;
  alpha?: number;
}[]>([]);
const toastMsg = ref('');
let toastTimer: number | null = null;
const rangeHud = ref({
  weaponName: '战术匕首',
  usingKnife: true,
  ammoInMag: 0,
  magSize: 0,
  isReloading: false,
  lastHitText: null as string | null,
});
const muted = ref(soundEngine.muted);
const fullscreenActive = ref(isFullscreenActive());
const notice = ref('');

const operatorName = computed(() => getOperatorDef(store.selectedOperatorId).name);

function setPaused(paused: boolean): void {
  eventBus.emit('hideout:paused', paused);
}

function openStation(stationId: string): void {
  if (
    stationId === 'lantern_pick' ||
    stationId === 'lantern_drop' ||
    stationId === 'campfire_toggle' ||
    stationId.startsWith('pickup_')
  ) {
    eventBus.emit('touch:action', { type: 'interact' });
    return;
  }
  escMenuOpen.value = false;
  notice.value = '';
  activeModal.value = stationId as StationModalId;
  setPaused(true);
}

function closeAllModals(): void {
  activeModal.value = null;
  escMenuOpen.value = false;
  setPaused(false);
}

function toggleEscMenu(): void {
  if (activeModal.value) {
    activeModal.value = null;
    setPaused(false);
    return;
  }
  escMenuOpen.value = !escMenuOpen.value;
  setPaused(escMenuOpen.value);
}

function onSelectTiled(doc: MapDocument, timeOfDay: TimeOfDayId): void {
  activeModal.value = null;
  setPaused(false);
  mp.isMultiplayerRaid = false;
  emit('play-tiled', doc, timeOfDay);
}

function toggleMute(): void {
  soundEngine.muted = !soundEngine.muted;
  muted.value = soundEngine.muted;
}

async function onToggleFullscreen(): Promise<void> {
  await toggleGameFullscreen();
  fullscreenActive.value = isFullscreenActive();
}

// 触控双摇杆状态（王者荣耀式动态随点随出 + 右半区轻点单发/拖动连射）
const isTouchDevice = ref(
  typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window)
);
const STICK_MAX_R = 44;
const moveKnob = ref<{ active: boolean; baseX: number; baseY: number; x: number; y: number }>({
  active: false,
  baseX: 0,
  baseY: 0,
  x: 0,
  y: 0,
});
const aimKnob = ref<{
  active: boolean;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  firing: boolean;
}>({
  active: false,
  baseX: 0,
  baseY: 0,
  x: 0,
  y: 0,
  firing: false,
});
let movePointerId: number | null = null;
let moveCenter = { x: 0, y: 0 };
let aimPointerId: number | null = null;
let aimCenter = { x: 0, y: 0 };
let aimDownAt = 0;
let aimHasDragged = false;
let tapPulseTimer: number | null = null;

function onMoveStickDown(e: PointerEvent): void {
  if (movePointerId !== null && movePointerId !== e.pointerId) return;
  const el = e.currentTarget as HTMLElement;
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // ignore
  }
  movePointerId = e.pointerId;
  const vw = window.innerWidth || 844;
  const vh = window.innerHeight || 390;
  moveCenter = {
    x: Math.max(54, Math.min(vw * 0.42, e.clientX)),
    y: Math.max(100, Math.min(vh - 58, e.clientY)),
  };
  updateMoveStick(e.clientX, e.clientY);
}
function onMoveStickMove(e: PointerEvent): void {
  if (e.pointerId !== movePointerId) return;
  updateMoveStick(e.clientX, e.clientY);
}
function onMoveStickUp(e: PointerEvent): void {
  if (e.pointerId !== movePointerId) return;
  movePointerId = null;
  moveKnob.value = { active: false, baseX: 0, baseY: 0, x: 0, y: 0 };
  eventBus.emit('touch:move', { x: 0, y: 0, sprint: false });
}
function updateMoveStick(clientX: number, clientY: number): void {
  let dx = clientX - moveCenter.x;
  let dy = clientY - moveCenter.y;
  let dist = Math.hypot(dx, dy);
  // 中心轻微跟随防拖死
  if (dist > STICK_MAX_R + 14) {
    const shift = dist - (STICK_MAX_R + 14);
    moveCenter.x += (dx / dist) * shift;
    moveCenter.y += (dy / dist) * shift;
    dx = clientX - moveCenter.x;
    dy = clientY - moveCenter.y;
    dist = Math.hypot(dx, dy);
  }
  const clamped = Math.min(dist, STICK_MAX_R);
  const ang = Math.atan2(dy, dx);
  const nx = dist > 5 ? (Math.cos(ang) * clamped) / STICK_MAX_R : 0;
  const ny = dist > 5 ? (Math.sin(ang) * clamped) / STICK_MAX_R : 0;
  moveKnob.value = {
    active: true,
    baseX: moveCenter.x,
    baseY: moveCenter.y,
    x: dist > 0.001 ? (dx / dist) * clamped : 0,
    y: dist > 0.001 ? (dy / dist) * clamped : 0,
  };
  eventBus.emit('touch:move', { x: nx, y: ny, sprint: false });
}

function onAimStickDown(e: PointerEvent): void {
  if (aimPointerId !== null && aimPointerId !== e.pointerId) return;
  const el = e.currentTarget as HTMLElement;
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // ignore
  }
  if (tapPulseTimer !== null) {
    window.clearTimeout(tapPulseTimer);
    tapPulseTimer = null;
  }
  aimPointerId = e.pointerId;
  aimDownAt = performance.now();
  aimHasDragged = false;
  const vw = window.innerWidth || 844;
  const vh = window.innerHeight || 390;
  aimCenter = {
    x: Math.max(vw * 0.56, Math.min(vw - 54, e.clientX)),
    y: Math.max(100, Math.min(vh - 58, e.clientY)),
  };
  updateAimStick(e.clientX, e.clientY);
}
function onAimStickMove(e: PointerEvent): void {
  if (e.pointerId !== aimPointerId) return;
  updateAimStick(e.clientX, e.clientY);
}
function onAimStickUp(e: PointerEvent): void {
  if (e.pointerId !== aimPointerId) return;
  aimPointerId = null;
  const wasQuickTap = !aimHasDragged && performance.now() - aimDownAt < 240;
  aimKnob.value = { active: false, baseX: 0, baseY: 0, x: 0, y: 0, firing: false };
  if (wasQuickTap) {
    eventBus.emit('touch:aim', { angle: null, active: false, firing: true });
    tapPulseTimer = window.setTimeout(() => {
      tapPulseTimer = null;
      eventBus.emit('touch:aim', { angle: null, active: false, firing: false });
    }, 95);
  } else {
    eventBus.emit('touch:aim', { angle: null, active: false, firing: false });
  }
}
function updateAimStick(clientX: number, clientY: number): void {
  const dx = clientX - aimCenter.x;
  const dy = clientY - aimCenter.y;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, STICK_MAX_R);
  const ang = Math.atan2(dy, dx);
  const hasAngle = dist > 8;
  if (hasAngle) aimHasDragged = true;
  const firing = dist >= 16;
  aimKnob.value = {
    active: true,
    baseX: aimCenter.x,
    baseY: aimCenter.y,
    x: dist > 0.001 ? (dx / dist) * clamped : 0,
    y: dist > 0.001 ? (dy / dist) * clamped : 0,
    firing,
  };
  eventBus.emit('touch:aim', { angle: hasAngle ? ang : null, active: hasAngle, firing });
}

function handleKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    toggleEscMenu();
    return;
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    if (activeModal.value === 'gear' || activeModal.value === 'stash') {
      closeAllModals();
    } else if (!activeModal.value && !escMenuOpen.value) {
      openStation('gear');
    }
  }
}

watch(
  () => [store.loadout.head, store.loadout.body, store.loadout.weapon, store.loadout.backpack, store.activeAmmoDef.id, store.selectedOperatorId],
  () => {
    eventBus.emit('hideout:loadout-updated', {
      loadout: { ...store.loadout },
      ammoLevel: store.activeAmmoDef.ammoLevel ?? 1,
      ammoName: store.activeAmmoDef.shortName,
      operatorId: store.selectedOperatorId,
    });
  }
);

const unbindFns: (() => void)[] = [];

// 安全屋进入加载进度遮罩（避免黑屏等待 forest-outpost.tmj 异步加载）
const hideoutLoading = ref(true);
const hideoutFading = ref(false);
const hideoutProgress = ref(18);
let loadTickTimer: number | null = null;
let loadDoneTimer: number | null = null;
let loadFallbackTimer: number | null = null;

function finishHideoutLoading(): void {
  if (!hideoutLoading.value || hideoutFading.value) return;
  if (loadTickTimer !== null) {
    window.clearInterval(loadTickTimer);
    loadTickTimer = null;
  }
  if (loadFallbackTimer !== null) {
    window.clearTimeout(loadFallbackTimer);
    loadFallbackTimer = null;
  }
  hideoutProgress.value = 100;
  hideoutFading.value = true;
  loadDoneTimer = window.setTimeout(() => {
    hideoutLoading.value = false;
  }, 280);
}

const hideoutLoadStatus = computed(() => {
  if (hideoutProgress.value < 40) return '正在加载营地地形与资源...';
  if (hideoutProgress.value < 72) return '正在同步建筑、碰撞框与帐篷顶盖...';
  if (hideoutProgress.value < 99) return '正在准备干员与功能点位...';
  return '前哨安全屋已就绪';
});

function onGlobalPointerTypeCheck(e: PointerEvent): void {
  if (e.pointerType === 'touch' && !isTouchDevice.value) {
    isTouchDevice.value = true;
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('pointerdown', onGlobalPointerTypeCheck, { passive: true });
  loadTickTimer = window.setInterval(() => {
    if (hideoutProgress.value < 92) {
      hideoutProgress.value = Math.min(92, hideoutProgress.value + Math.round(4 + Math.random() * 8));
    }
  }, 110);
  loadFallbackTimer = window.setTimeout(() => finishHideoutLoading(), 6000);

  unbindFns.push(
    eventBus.on('hideout:ready', () => {
      eventBus.emit('hideout:loadout-updated', {
        loadout: { ...store.loadout },
        ammoLevel: store.activeAmmoDef.ammoLevel ?? 1,
        ammoName: store.activeAmmoDef.shortName,
        operatorId: store.selectedOperatorId,
      });
    }),
    eventBus.on('hideout:map-ready', () => {
      finishHideoutLoading();
    }),
    eventBus.on('hideout:prompt', (p) => {
      prompt.value = p;
    }),
    eventBus.on('hideout:world-labels', (labels) => {
      worldLabels.value = labels;
    }),
    eventBus.on('hideout:toast', (msg) => {
      toastMsg.value = msg;
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => {
        toastMsg.value = '';
        toastTimer = null;
      }, 1900);
    }),
    eventBus.on('hideout:open-station', ({ stationId }) => {
      openStation(stationId);
    }),
    eventBus.on('hideout:range-hud', (h) => {
      rangeHud.value = h;
    })
  );
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('pointerdown', onGlobalPointerTypeCheck);
  if (loadTickTimer !== null) window.clearInterval(loadTickTimer);
  if (loadDoneTimer !== null) window.clearTimeout(loadDoneTimer);
  if (loadFallbackTimer !== null) window.clearTimeout(loadFallbackTimer);
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  for (const fn of unbindFns) fn();
});
</script>

<template>
  <div class="hub-hud">
    <!-- 极简左上状态胶囊 -->
    <div v-if="activeModal !== 'gear'" class="hub-top-left">
      <div class="hub-pill">
        <span v-if="hideoutOwner">{{ hideoutOwner }}的安全屋</span>
        <span class="agent-name">{{ operatorName }}</span>
        <span class="sep">|</span>
        <span class="gold tabular-nums">{{ store.roubles.toLocaleString() }} G</span>
        <span class="sep">|</span>
        <span class="weapon-info">
          {{ rangeHud.weaponName }}
          <template v-if="!rangeHud.usingKnife && rangeHud.magSize > 0">
            <span class="ammo tabular-nums">
              {{ rangeHud.isReloading ? '换弹中...' : `${rangeHud.ammoInMag}/${rangeHud.magSize}` }}
            </span>
          </template>
        </span>
      </div>
      <div v-if="rangeHud.lastHitText" class="hit-pill tabular-nums">
        靶场命中：{{ rangeHud.lastHitText }}
      </div>
      <div v-if="notice" class="notice-pill" @click="notice = ''">
        {{ notice }}
      </div>
    </div>

    <!-- 极简右上入口：个人装备快捷键 + ESC 菜单 -->
    <div class="hub-top-right">
      <button type="button" class="hub-btn" @click="eventBus.emit('touch:action', { type: 'holster' })">
        [X] 拔/收枪
      </button>
      <button type="button" class="hub-btn" @click="activeModal === 'gear' || activeModal === 'stash' ? closeAllModals() : openStation('gear')">
        [TAB] 装备
      </button>
      <button type="button" class="hub-btn esc-btn" @click="toggleEscMenu">
        [ESC] 菜单
      </button>
    </div>

    <!-- 底部交互提示已合并到场景目标头顶的悬浮 [E] 标签中 -->

    <!-- 高清 DOM 场景悬浮标签（与底部操作提示同款浏览器矢量字体，无背景色） -->
    <div v-if="!activeModal && !escMenuOpen" class="world-labels-layer">
      <div
        v-for="lbl in worldLabels"
        :key="lbl.id"
        class="world-label"
        :class="[`is-${lbl.kind}`, { 'is-active': lbl.active }]"
        :style="{
          left: `${lbl.x}px`,
          top: `${lbl.y}px`,
          opacity: lbl.alpha ?? 1,
        }"
      >
        {{ lbl.text }}
      </div>
    </div>

    <!-- 顶部高清 DOM 轻提示 Toast -->
    <div v-if="toastMsg" class="hub-toast">{{ toastMsg }}</div>

    <!-- 移动操作提示（极简一行） -->
    <div v-if="!activeModal && !escMenuOpen && !isTouchDevice" class="hub-hint">
      WASD 移动 · E 互动 · F 拾取 · X 拔/收枪 · L 手电 · F8 时段 · F9 天气
    </div>

    <!-- 安全屋加载进度遮罩 -->
    <div v-if="hideoutLoading" class="hub-loading" :class="{ 'is-fading': hideoutFading }">
      <div class="hub-load-card">
        <span class="hub-load-kicker">INFINITE DUNGEON // 安全屋</span>
        <div class="hub-load-title">正在进入林地前哨</div>
        <RunnerLoadingBar :progress="hideoutProgress" goal="camp" />
        <div class="hub-load-meta">
          <span>{{ hideoutLoadStatus }}</span>
          <span>{{ hideoutProgress }}%</span>
        </div>
      </div>
    </div>

    <!-- 移动端动态双摇杆（左半区隐形随点随出 + 右半区淡显靶心/动态出盘） -->
    <template v-if="isTouchDevice && !activeModal && !escMenuOpen">
      <div
        class="touch-zone touch-zone-left"
        @pointerdown.prevent="onMoveStickDown"
        @pointermove.prevent="onMoveStickMove"
        @pointerup.prevent="onMoveStickUp"
        @pointercancel.prevent="onMoveStickUp"
        @lostpointercapture="onMoveStickUp"
      >
        <div
          v-if="moveKnob.active"
          class="touch-stick active"
          :style="{ left: `${moveKnob.baseX}px`, top: `${moveKnob.baseY}px` }"
        >
          <div class="stick-ring"><span class="stick-tag">移动</span></div>
          <div
            class="touch-knob"
            :style="{ transform: `translate(${moveKnob.x}px, ${moveKnob.y}px)` }"
          />
        </div>
      </div>

      <div
        class="touch-zone touch-zone-right"
        @pointerdown.prevent="onAimStickDown"
        @pointermove.prevent="onAimStickMove"
        @pointerup.prevent="onAimStickUp"
        @pointercancel.prevent="onAimStickUp"
        @lostpointercapture="onAimStickUp"
      >
        <div v-if="!aimKnob.active" class="aim-hint-badge">
          <span class="aim-hint-icon">⊕</span>
          <span class="aim-hint-txt">点按/拖动开火</span>
        </div>
        <div
          v-if="aimKnob.active"
          class="touch-stick touch-stick-right active"
          :class="{ firing: aimKnob.firing }"
          :style="{ left: `${aimKnob.baseX}px`, top: `${aimKnob.baseY}px` }"
        >
          <div class="stick-ring">
            <span class="stick-tag">{{ aimKnob.firing ? '开火' : '瞄准' }}</span>
          </div>
          <div
            class="touch-knob aim"
            :style="{ transform: `translate(${aimKnob.x}px, ${aimKnob.y}px)` }"
          />
        </div>
      </div>

      <div class="touch-actions">
        <button
          v-if="prompt"
          type="button"
          class="t-btn interact"
          @click="openStation(prompt.stationId)"
        >
          互动
        </button>
        <button
          type="button"
          class="t-btn"
          @click="eventBus.emit('touch:action', { type: 'holster' })"
        >
          拔/收枪
        </button>
        <button
          v-if="!rangeHud.usingKnife"
          type="button"
          class="t-btn"
          @click="eventBus.emit('touch:action', { type: 'reload' })"
        >
          换弹
        </button>
      </div>
    </template>

    <!-- ESC 系统菜单 -->
    <div v-if="escMenuOpen" class="esc-backdrop" @click.self="closeAllModals">
      <div class="esc-card">
        <div class="esc-header">
          <span>SYSTEM // 安全屋菜单</span>
          <button type="button" class="esc-close" @click="closeAllModals">✕</button>
        </div>
        <div class="esc-list">
          <button type="button" class="esc-item primary" @click="closeAllModals">
            继续行动
          </button>
          <button type="button" class="esc-item" @click="toggleMute">
            音效：{{ muted ? '已静音' : '开启' }}
          </button>
          <button type="button" class="esc-item" @click="onToggleFullscreen">
            {{ fullscreenActive ? '退出全屏' : '全屏显示' }}
          </button>
          <template v-if="SHOW_DEV_TOOLS && auth.isAdmin">
            <div class="esc-divider">开发者工具</div>
            <button type="button" class="esc-item dev" @click="closeAllModals(); emit('open-editor')">
              地图编辑器
            </button>
            <button type="button" class="esc-item dev" @click="escMenuOpen = false; activeModal = 'config'">
              游戏配置设置
            </button>
          </template>
          <button
            v-if="auth.isAdmin"
            type="button"
            class="esc-item dev"
            @click="escMenuOpen = false; activeModal = 'admin'"
          >
            管理员后台
          </button>
          <div class="esc-divider"></div>
          <button type="button" class="esc-item danger" @click="closeAllModals(); emit('back-title')">
            返回标题界面
          </button>
        </div>
      </div>
    </div>

    <!-- 各交互设施弹窗（按 E 触发，独立 pointer-events: auto 层防止穿透到底层 canvas） -->
    <div v-if="activeModal" class="hub-modals">
      <StashGearModal
        v-if="activeModal === 'stash' || activeModal === 'gear'"
        :gear-only="activeModal === 'gear'"
        @close="closeAllModals"
      />
      <MerchantMissions v-if="activeModal === 'trader'" @close="closeAllModals" @trade="activeModal='tradeShop'" />
      <TraderModal v-if="activeModal === 'tradeShop'" @close="closeAllModals" />
      <ModeSelectModal
        v-if="activeModal === 'deploy'"
        :open="activeModal === 'deploy'"
        :in-squad="Boolean(mp.currentRoom)"
        @close="closeAllModals"
        @select-tiled="onSelectTiled"
      />
      <div v-if="activeModal === 'squad'" class="esc-backdrop" @click.self="closeAllModals">
        <div class="squad-modal-shell">
          <div class="esc-header squad-head">
            <span class="squad-title">好友组队</span>
            <button type="button" class="squad-close" @click="closeAllModals">✕ 关闭</button>
          </div>
          <SquadPanel @notice="(m) => (notice = m)" />
        </div>
      </div>
      <OperatorRecruitModal v-if="activeModal === 'recruit'" @close="closeAllModals" />
      <WardrobeModal v-if="activeModal === 'wardrobe'" @close="closeAllModals" />
      <SafeBoxUpgradeModal v-if="activeModal === 'safebox'" @close="closeAllModals" />
      <ConfigSettingsModal v-if="SHOW_DEV_TOOLS && auth.isAdmin && ConfigSettingsModal && activeModal === 'config'" @close="closeAllModals" />
      <AdminPanelModal
        v-if="auth.isAdmin && activeModal === 'admin'"
        @close="closeAllModals"
        @open-config="activeModal = 'config'"
        @open-editor="closeAllModals(); emit('open-editor')"
      />
    </div>
  </div>
</template>

<style scoped>
.hub-loading {
  position: fixed;
  inset: 0;
  z-index: 2000;
  background: radial-gradient(circle at center, rgba(24, 34, 28, 0.96) 0%, rgba(11, 16, 13, 0.99) 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  transition: opacity 0.28s ease;
  pointer-events: auto;
}
.hub-loading.is-fading {
  opacity: 0;
  pointer-events: none;
}
.hub-load-card {
  width: min(380px, 90vw);
  padding: 20px 22px;
  background: rgba(20, 27, 23, 0.96);
  border: 2px solid #596f55;
  outline: 2px solid #101612;
  box-shadow: 0 20px 52px rgba(0, 0, 0, 0.72);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.hub-load-kicker {
  font-family: monospace;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: #d9a441;
}
.hub-load-title {
  font-size: 18px;
  font-weight: 900;
  color: #f4f7f1;
}
.hub-load-track {
  width: 100%;
  height: 10px;
  background: #0e1411;
  border: 2px solid #40523d;
  overflow: hidden;
}
.hub-load-fill {
  height: 100%;
  background: linear-gradient(90deg, #c08624 0%, #f6c453 100%);
  transition: width 0.14s ease-out;
}
.hub-load-meta {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: #b7c8b2;
  font-variant-numeric: tabular-nums;
}
.hub-hud {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 30;
}
.hub-modals {
  position: fixed;
  inset: 0;
  pointer-events: auto;
  z-index: 70;
}
.hub-top-left {
  position: fixed;
  top: max(10px, env(safe-area-inset-top));
  left: max(12px, env(safe-area-inset-left));
  display: flex;
  flex-direction: column;
  gap: 6px;
  pointer-events: auto;
}
.hub-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(12, 16, 24, 0.84);
  border: 1px solid rgba(148, 163, 184, 0.28);
  padding: 6px 12px;
  font-size: 12px;
  color: #e2e8f0;
  backdrop-filter: blur(4px);
}
.agent-name { font-weight: 700; color: #f8fafc; }
.sep { color: rgba(148, 163, 184, 0.35); }
.gold { font-weight: 800; color: #fbbf24; }
.weapon-info { color: #cbd5e1; }
.ammo { color: #38bdf8; font-weight: 700; margin-left: 4px; }
.hit-pill, .notice-pill {
  background: rgba(15, 23, 42, 0.88);
  border-left: 3px solid #f59e0b;
  padding: 4px 10px;
  font-size: 11px;
  color: #fde68a;
  width: fit-content;
}
.hub-top-right {
  position: fixed;
  top: max(10px, env(safe-area-inset-top));
  right: max(12px, env(safe-area-inset-right));
  display: flex;
  gap: 8px;
  pointer-events: auto;
}
.hub-btn {
  cursor: pointer;
  background: rgba(20, 27, 23, 0.9);
  border: 2px solid #495d47;
  color: #e4ede0;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 700;
  box-shadow: 0 3px 0 rgba(10, 15, 12, 0.8);
}
.hub-btn:hover { border-color: #d9a441; color: #fde68a; }
.esc-btn { border-color: #7d6b3b; color: #fde68a; }

.hub-prompt-wrap {
  position: fixed;
  left: 50%;
  bottom: 52px;
  transform: translateX(-50%);
  pointer-events: auto;
}
.hub-prompt {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  border: none;
  outline: none;
  color: #ffffff;
  padding: 2px 6px;
  font-family: "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif;
  font-size: 14px;
  font-weight: 800;
  box-shadow: none;
  text-shadow:
    -1px -1px 0 #0b0f14,
     1px -1px 0 #0b0f14,
    -1px  1px 0 #0b0f14,
     1px  1px 0 #0b0f14,
     0   -1px 0 #0b0f14,
     0    1px 0 #0b0f14,
    -1px  0   0 #0b0f14,
     1px  0   0 #0b0f14,
     0    2px 3px rgba(0, 0, 0, 0.55);
}
.key-badge {
  background: transparent;
  color: #ffffff;
  padding: 0;
  font-size: 14px;
  font-weight: 900;
}
.world-labels-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 25;
}
.world-label {
  position: fixed;
  transform: translate(-50%, -100%);
  white-space: nowrap;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.2;
  color: rgba(248, 250, 252, 0.96);
  background: transparent;
  text-shadow:
    0 1px 2px rgba(0, 0, 0, 0.92),
    0 0 3px rgba(0, 0, 0, 0.72);
  letter-spacing: 0.01em;
}
.world-label.is-station.is-active {
  color: #fef08a;
}
.world-label.is-prompt {
  font-size: 12px;
  font-weight: 600;
  color: #ffffff;
  text-shadow:
    0 1px 3px rgba(0, 0, 0, 0.96),
    0 0 4px rgba(0, 0, 0, 0.85);
}
.hub-toast {
  position: fixed;
  top: 52px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 90;
  pointer-events: none;
  padding: 5px 12px;
  font-size: 12px;
  font-weight: 500;
  color: #f8fafc;
  background: rgba(15, 20, 26, 0.86);
  border: 1px solid rgba(148, 163, 184, 0.35);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
  white-space: nowrap;
}
.hub-hint {
  position: fixed;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  font-size: 11px;
  color: rgba(212, 224, 208, 0.78);
  background: rgba(16, 22, 18, 0.76);
  border: 1px solid rgba(73, 93, 71, 0.55);
  padding: 3px 10px;
}

.esc-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(6, 9, 14, 0.76);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  z-index: 80;
}
.esc-card {
  width: 310px;
  background: #131922;
  border: 2px solid #334155;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.65);
}
.squad-modal-shell {
  width: min(740px, 95vw);
  height: min(560px, calc(100dvh - 28px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #12171e;
  border: 1px solid #354352;
  border-radius: 10px;
  padding: 12px 16px;
  gap: 10px;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.7);
}
.squad-head {
  background: transparent;
  border-bottom: 1px solid #242e39;
  padding: 0 0 10px;
  flex-shrink: 0;
}
.squad-title {
  font-size: 16px;
  font-weight: 800;
  color: #f3c64f;
}
.squad-close {
  padding: 5px 11px;
  border-radius: 5px;
  border: 1px solid #384656;
  background: #1e2630;
  color: #d6e0ea;
  font-size: 12px;
  cursor: pointer;
}
.squad-close:hover {
  border-color: #f3c64f;
  color: #f3c64f;
}
.esc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  background: #1e293b;
  border-bottom: 1px solid #334155;
  font-size: 13px;
  font-weight: 800;
  color: #f8fafc;
}
.esc-close {
  cursor: pointer;
  background: transparent;
  border: none;
  color: #94a3b8;
  font-size: 14px;
}
.esc-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
}
.esc-item {
  cursor: pointer;
  background: #1c2433;
  border: 1px solid #334155;
  color: #e2e8f0;
  padding: 9px 12px;
  font-size: 13px;
  font-weight: 700;
  text-align: center;
}
.esc-item:hover { border-color: #60a5fa; color: #fff; }
.esc-item.primary { background: #1e3a5f; border-color: #38bdf8; color: #e0f2fe; }
.esc-item.dev { border-color: rgba(251, 191, 36, 0.45); color: #fde68a; }
.esc-item.danger { border-color: rgba(239, 68, 68, 0.45); color: #fca5a5; }
.esc-divider {
  font-size: 10px;
  color: #64748b;
  text-align: center;
  margin: 2px 0;
  letter-spacing: 1px;
}

.touch-zone {
  position: fixed;
  top: 56px;
  bottom: 0;
  pointer-events: auto;
  touch-action: none;
  z-index: 15;
}
.touch-zone-left { left: 0; width: 44vw; }
.touch-zone-right { right: 0; width: 46vw; }
.touch-stick {
  position: fixed;
  width: 104px;
  height: 104px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.56);
  border: 2px solid rgba(56, 189, 248, 0.8);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.touch-stick-right { border-color: rgba(248, 113, 113, 0.75); }
.touch-stick-right.firing { border-color: #ef4444; box-shadow: 0 0 16px rgba(239, 68, 68, 0.5); }
.aim-hint-badge {
  position: fixed;
  right: max(46px, env(safe-area-inset-right));
  bottom: max(36px, env(safe-area-inset-bottom));
  width: 68px;
  height: 68px;
  border-radius: 50%;
  border: 1.5px dashed rgba(248, 113, 113, 0.45);
  background: rgba(15, 23, 42, 0.28);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  pointer-events: none;
}
.aim-hint-icon { font-size: 20px; color: rgba(248, 113, 113, 0.65); line-height: 1; }
.aim-hint-txt { font-size: 9px; color: rgba(226, 232, 240, 0.58); font-weight: 700; }
.stick-ring {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-bottom: 6px;
  pointer-events: none;
}
.stick-tag {
  font-size: 10px;
  font-weight: 800;
  color: rgba(226, 232, 240, 0.78);
}
.touch-knob {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: rgba(251, 191, 36, 0.88);
  pointer-events: none;
}
.touch-knob.aim {
  background: rgba(239, 68, 68, 0.88);
}
.touch-actions {
  position: fixed;
  right: max(136px, calc(env(safe-area-inset-right) + 124px));
  bottom: max(30px, env(safe-area-inset-bottom));
  display: flex;
  gap: 10px;
  pointer-events: auto;
  z-index: 35;
}
.t-btn {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.78);
  border: 2px solid rgba(148, 163, 184, 0.45);
  color: #f8fafc;
  font-size: 12px;
  font-weight: 800;
}
.t-btn.interact { border-color: #fbbf24; color: #fbbf24; }
</style>
