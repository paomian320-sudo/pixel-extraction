<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue';
import HideoutScreen from '@/components/HideoutScreen.vue';
import ModeSelectModal from '@/components/ModeSelectModal.vue';
import OperatorRecruitModal from '@/components/OperatorRecruitModal.vue';
import QuestShowcaseModal from '@/components/QuestShowcaseModal.vue';
import SafeBoxUpgradeModal from '@/components/SafeBoxUpgradeModal.vue';
import SquadPanel from '@/components/SquadPanel.vue';
import TraderModal from '@/components/TraderModal.vue';
import WeaponUpgradeModal from '@/components/WeaponUpgradeModal.vue';
import { SHOW_DEV_TOOLS } from '@/config/featureFlags';
import { useAuthStore } from '@/core/authStore';
import { eventBus } from '@/core/eventBus';
import { isFullscreenActive, toggleGameFullscreen } from '@/core/fullscreen';
import { type RaidMode, useGameStore } from '@/core/gameStore';
import { useMultiplayerStore } from '@/core/multiplayerStore';
import { soundEngine } from '@/audio/soundEngine';
import { getItemDef } from '@/data/items';
import type { MapDocument } from '@/data/mapCatalog';
import { getOperatorDef } from '@/data/operators';
import { getUpgradeConfig } from '@/data/weaponUpgrade';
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

type StationModalId =
  | null
  | 'stash'
  | 'safebox'
  | 'upgrade'
  | 'deploy'
  | 'trader'
  | 'squad'
  | 'recruit'
  | 'trophy'
  | 'config'
  | 'admin';

const activeModal = ref<StationModalId>(null);
const escMenuOpen = ref(false);
const prompt = ref<{ stationId: string; label: string } | null>(null);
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

const upgradeTarget = computed<{ location: 'equipped' | 'stash' | 'pocket' | 'backpack'; uid: string } | null>(() => {
  if (store.loadout.weapon) {
    const def = getItemDef(store.loadout.weapon);
    if (getUpgradeConfig(def.weaponStats?.ballisticsKey)) {
      return { location: 'equipped', uid: store.loadout.weapon };
    }
  }
  for (const item of store.stashItems) {
    const def = getItemDef(item.defId);
    if (def.category === 'weapon' && getUpgradeConfig(def.weaponStats?.ballisticsKey)) {
      return { location: 'stash', uid: item.uid };
    }
  }
  return null;
});

function setPaused(paused: boolean): void {
  eventBus.emit('hideout:paused', paused);
}

function openStation(stationId: string): void {
  escMenuOpen.value = false;
  notice.value = '';
  if (stationId === 'upgrade' && !upgradeTarget.value) {
    notice.value = '当前无可用于改装的枪械，已为你打开特勤仓库。';
    activeModal.value = 'stash';
    setPaused(true);
    return;
  }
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

function onSelectMode(modeId: RaidMode, mapId?: string): void {
  activeModal.value = null;
  setPaused(false);
  if (mp.currentRoom) {
    if (modeId === 'catastrophe') {
      notice.value = '灾变模式当前支持单人行动，请退出小队房间后部署。';
      return;
    }
    if (!mp.isHost) {
      notice.value = '你是队员，请等待队长选择模式并点击出发！';
      return;
    }
    mp.startRoom();
    return;
  }
  mp.isMultiplayerRaid = false;
  try {
    store.startRaid(false, modeId, mapId);
  } catch (error) {
    notice.value = error instanceof Error ? error.message : '关卡加载失败，请检查灾变地图配置。';
  }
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

// 触控摇杆状态（移动端兼容）
const isTouchDevice = ref(
  typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window)
);
const movePad = ref<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
let moveTouchId: number | null = null;
let moveOrigin = { x: 0, y: 0 };

function onMoveStart(e: TouchEvent): void {
  if (moveTouchId !== null || e.changedTouches.length === 0) return;
  const t = e.changedTouches[0];
  moveTouchId = t.identifier;
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  moveOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  updateMoveTouch(t);
}
function onMoveMove(e: TouchEvent): void {
  for (let i = 0; i < e.changedTouches.length; i++) {
    if (e.changedTouches[i].identifier === moveTouchId) {
      updateMoveTouch(e.changedTouches[i]);
    }
  }
}
function onMoveEnd(e: TouchEvent): void {
  for (let i = 0; i < e.changedTouches.length; i++) {
    if (e.changedTouches[i].identifier === moveTouchId) {
      moveTouchId = null;
      movePad.value = { active: false, x: 0, y: 0 };
      eventBus.emit('touch:move', { x: 0, y: 0, sprint: false });
    }
  }
}
function updateMoveTouch(t: Touch): void {
  const dx = t.clientX - moveOrigin.x;
  const dy = t.clientY - moveOrigin.y;
  const maxR = 38;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, maxR);
  const ang = Math.atan2(dy, dx);
  const nx = dist > 4 ? (Math.cos(ang) * clamped) / maxR : 0;
  const ny = dist > 4 ? (Math.sin(ang) * clamped) / maxR : 0;
  movePad.value = { active: true, x: nx * 26, y: ny * 26 };
  eventBus.emit('touch:move', { x: nx, y: ny, sprint: false });
}

function onTouchFire(firing: boolean): void {
  eventBus.emit('touch:aim', { angle: 0, active: firing, firing });
}

function handleKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    toggleEscMenu();
    return;
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    if (activeModal.value === 'stash') {
      closeAllModals();
    } else if (!activeModal.value && !escMenuOpen.value) {
      openStation('stash');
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

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown);
  unbindFns.push(
    eventBus.on('hideout:prompt', (p) => {
      prompt.value = p;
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
  for (const fn of unbindFns) fn();
});
</script>

<template>
  <div class="hub-hud">
    <!-- 极简左上状态胶囊 -->
    <div class="hub-top-left">
      <div class="hub-pill">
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

    <!-- 极简右上入口：仅仓库快捷键 + ESC 菜单 -->
    <div class="hub-top-right">
      <button type="button" class="hub-btn" @click="activeModal === 'stash' ? closeAllModals() : openStation('stash')">
        [TAB] 仓库
      </button>
      <button type="button" class="hub-btn esc-btn" @click="toggleEscMenu">
        [ESC] 菜单
      </button>
    </div>

    <!-- 底部交互提示（仅靠近安全屋设施时显示） -->
    <div v-if="prompt && !activeModal && !escMenuOpen" class="hub-prompt-wrap">
      <button type="button" class="hub-prompt" @click="openStation(prompt.stationId)">
        <span class="key-badge">E</span>
        <span>{{ prompt.label }}</span>
      </button>
    </div>

    <!-- 移动操作提示（极简一行） -->
    <div v-if="!activeModal && !escMenuOpen && !isTouchDevice" class="hub-hint">
      WASD 移动 · 靠近设施按 E 互动 · 右侧靶场可左键实弹试枪
    </div>

    <!-- 移动端虚拟摇杆与按钮 -->
    <template v-if="isTouchDevice && !activeModal && !escMenuOpen">
      <div
        class="touch-stick"
        @touchstart.prevent="onMoveStart"
        @touchmove.prevent="onMoveMove"
        @touchend.prevent="onMoveEnd"
        @touchcancel.prevent="onMoveEnd"
      >
        <div
          class="touch-knob"
          :style="{ transform: `translate(${movePad.x}px, ${movePad.y}px)` }"
        />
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
          @click="eventBus.emit('touch:action', { type: 'reload' })"
        >
          换弹
        </button>
        <button
          type="button"
          class="t-btn fire"
          @touchstart.prevent="onTouchFire(true)"
          @touchend.prevent="onTouchFire(false)"
          @touchcancel.prevent="onTouchFire(false)"
        >
          开火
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
      <HideoutScreen
        v-if="activeModal === 'stash'"
        modal-mode
        @close-modal="closeAllModals"
        @back-title="closeAllModals(); emit('back-title')"
        @open-editor="closeAllModals(); emit('open-editor')"
        @play-tiled="onSelectTiled"
      />
      <TraderModal v-if="activeModal === 'trader'" @close="closeAllModals" />
      <WeaponUpgradeModal
        v-if="activeModal === 'upgrade' && upgradeTarget"
        :target="upgradeTarget"
        @close="closeAllModals"
      />
      <ModeSelectModal
        v-if="activeModal === 'deploy'"
        :open="activeModal === 'deploy'"
        :in-squad="Boolean(mp.currentRoom)"
        @close="closeAllModals"
        @select="onSelectMode"
        @select-tiled="onSelectTiled"
      />
      <div v-if="activeModal === 'squad'" class="esc-backdrop" @click.self="closeAllModals">
        <div class="squad-modal-shell">
          <div class="esc-header">
            <span>SQUAD // 好友组队</span>
            <button type="button" class="esc-close" @click="closeAllModals">✕</button>
          </div>
          <SquadPanel @notice="(m) => (notice = m)" />
        </div>
      </div>
      <OperatorRecruitModal v-if="activeModal === 'recruit'" @close="closeAllModals" />
      <QuestShowcaseModal v-if="activeModal === 'trophy'" @close="closeAllModals" />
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
  top: 12px;
  left: 12px;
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
  top: 12px;
  right: 12px;
  display: flex;
  gap: 8px;
  pointer-events: auto;
}
.hub-btn {
  cursor: pointer;
  background: rgba(12, 16, 24, 0.86);
  border: 1px solid rgba(148, 163, 184, 0.32);
  color: #e2e8f0;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 700;
}
.hub-btn:hover { border-color: #fbbf24; color: #fbbf24; }
.esc-btn { border-color: rgba(251, 191, 36, 0.45); }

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
  gap: 8px;
  background: rgba(12, 16, 24, 0.92);
  border: 2px solid #fbbf24;
  color: #fff;
  padding: 7px 14px;
  font-size: 13px;
  font-weight: 800;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.55);
}
.key-badge {
  background: #fbbf24;
  color: #111827;
  padding: 1px 6px;
  font-size: 12px;
  font-weight: 900;
}
.hub-hint {
  position: fixed;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  font-size: 11px;
  color: rgba(203, 213, 225, 0.65);
  background: rgba(10, 14, 20, 0.6);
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
  width: min(760px, 94vw);
  max-height: 88vh;
  overflow: auto;
  background: #131922;
  border: 2px solid #334155;
  padding-bottom: 12px;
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

.touch-stick {
  position: fixed;
  left: 24px;
  bottom: 24px;
  width: 92px;
  height: 92px;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.55);
  border: 2px solid rgba(148, 163, 184, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  touch-action: none;
}
.touch-knob {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(251, 191, 36, 0.85);
}
.touch-actions {
  position: fixed;
  right: 20px;
  bottom: 24px;
  display: flex;
  gap: 10px;
  pointer-events: auto;
}
.t-btn {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.78);
  border: 2px solid rgba(148, 163, 184, 0.45);
  color: #f8fafc;
  font-size: 12px;
  font-weight: 800;
}
.t-btn.interact { border-color: #fbbf24; color: #fbbf24; }
.t-btn.fire { border-color: #ef4444; background: rgba(153, 27, 27, 0.65); }
</style>
