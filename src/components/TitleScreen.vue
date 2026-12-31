<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue';
import { SHOW_DEV_TOOLS } from '@/config/featureFlags';
import { useAuthStore } from '@/core/authStore';
import { useGameStore } from '@/core/gameStore';
import { drawTiledMapToCanvas, loadTiledMap } from '@/game/map/tiledLoader';

const ConfigSettingsModal = SHOW_DEV_TOOLS
  ? defineAsyncComponent(() => import('@/components/ConfigSettingsModal.vue'))
  : null;
const AdminPanelModal = defineAsyncComponent(() => import('@/components/AdminPanelModal.vue'));

const emit = defineEmits<{ enter: []; 'open-editor': [] }>();
const auth = useAuthStore();
const store = useGameStore();

const isDev = import.meta.env.DEV;
const showControls = ref(false);
const showMenu = ref(false);
const confirmReset = ref(false);
const showConfigModal = ref(false);
const showAdminModal = ref(false);
const entering = ref(false);

// Unified login/register form state (replaces double-stacked LoginModal on TitleScreen)
const authMode = ref<'login' | 'register'>('login');
const username = ref('');
const password = ref('');
const confirmPassword = ref('');
const errorMsg = ref('');

// Live forest-outpost.tmj camp backdrop canvas
const bgCanvasRef = ref<HTMLCanvasElement | null>(null);
const mapLoaded = ref(false);
let rafId = 0;
let mapCanvas: HTMLCanvasElement | null = null;
let startTs = 0;

const activeStandSrc = computed(
  () => store.activeOperatorDef.standSrc ?? '/assets/characters/limezu/stand_scout_1.png'
);

async function handleAuthSubmit(): Promise<void> {
  errorMsg.value = '';
  const u = username.value.trim();
  const p = password.value;
  if (!u || !p) {
    errorMsg.value = '请输入账号和密码';
    return;
  }
  if (authMode.value === 'register') {
    if (p !== confirmPassword.value) {
      errorMsg.value = '两次输入的密码不一致';
      return;
    }
    const res = await auth.register(u, p);
    if (!res.ok) errorMsg.value = res.error || '注册失败';
  } else {
    const res = await auth.login(u, p);
    if (!res.ok) errorMsg.value = res.error || '登录失败';
  }
}

async function quickLogin(u: string, p: string): Promise<void> {
  errorMsg.value = '';
  username.value = u;
  password.value = p;
  authMode.value = 'login';
  const res = await auth.login(u, p);
  if (!res.ok) errorMsg.value = res.error || '快捷登录失败';
}

function handleEnterHideout(): void {
  if (entering.value) return;
  entering.value = true;
  window.setTimeout(() => emit('enter'), 220);
}

function handleResetProfile(): void {
  if (!confirmReset.value) {
    confirmReset.value = true;
    return;
  }
  localStorage.removeItem('zero_sector_save_v6');
  window.location.reload();
}

function renderBackdrop(ts: number): void {
  const canvas = bgCanvasRef.value;
  if (!canvas || !mapCanvas) {
    rafId = requestAnimationFrame(renderBackdrop);
    return;
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (canvas.width !== vw || canvas.height !== vh) {
    canvas.width = vw;
    canvas.height = vh;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#18241d';
  ctx.fillRect(0, 0, vw, vh);

  // Scale camp cleanly to cover full viewport (nearest-neighbor crisp pixels)
  const scale = Math.max(vw / mapCanvas.width, vh / mapCanvas.height, 1.05);
  const drawW = mapCanvas.width * scale;
  const drawH = mapCanvas.height * scale;
  const t = (ts - startTs) * 0.00018;
  const slackX = Math.max(0, drawW - vw);
  const slackY = Math.max(0, drawH - vh);
  const ox = -slackX * (0.5 + Math.sin(t) * 0.38);
  const oy = -slackY * (0.48 + Math.cos(t * 0.7) * 0.28);

  ctx.drawImage(mapCanvas, Math.round(ox), Math.round(oy), Math.round(drawW), Math.round(drawH));
  rafId = requestAnimationFrame(renderBackdrop);
}

onMounted(async () => {
  startTs = performance.now();
  try {
    const loaded = await loadTiledMap('/assets/map/tiled/forest-outpost/forest-outpost.tmj');
    const off = document.createElement('canvas');
    off.width = loaded.widthPx;
    off.height = loaded.heightPx;
    const octx = off.getContext('2d');
    if (octx) {
      octx.imageSmoothingEnabled = false;
      drawTiledMapToCanvas(octx, loaded, 'all');
      mapCanvas = off;
      mapLoaded.value = true;
    }
  } catch (err) {
    console.warn('[TitleScreen] 加载实景营地背景失败:', err);
  }
  rafId = requestAnimationFrame(renderBackdrop);
});

onUnmounted(() => {
  if (rafId) cancelAnimationFrame(rafId);
});
</script>

<template>
  <div class="title-shell" :class="{ 'is-entering': entering }">
    <!-- 实时渲染林地前哨营地全屏背景 -->
    <canvas ref="bgCanvasRef" class="camp-bg pixel-art" :class="{ ready: mapLoaded }"></canvas>
    <!-- 柔和黄昏林地滤镜 + 微暗角 -->
    <div class="camp-tint"></div>
    <div class="camp-vignette"></div>

    <!-- 左上角简洁资产胶囊（已登录显示） -->
    <div v-if="auth.isLoggedIn" class="asset-bar">
      <div class="asset-pill">
        <span class="asset-lbl">金币</span>
        <span class="asset-val gold">{{ store.roubles.toLocaleString() }}</span>
      </div>
      <div class="asset-pill">
        <span class="asset-lbl">仓库资产</span>
        <span class="asset-val">{{ store.stashValue.toLocaleString() }}</span>
      </div>
    </div>

    <!-- 右上角低调账号 / 管理菜单（已登录显示） -->
    <div v-if="auth.isLoggedIn" class="corner-bar">
      <button type="button" class="corner-pill" @click="showMenu = !showMenu">
        <span class="status-dot"></span>
        <span>{{ auth.isAdmin ? '管理员' : '干员' }} · {{ auth.user?.username }}</span>
        <span class="caret">▾</span>
      </button>
      <div v-if="showMenu" class="corner-menu" @mouseleave="confirmReset = false">
        <button type="button" @click="showMenu = false; showControls = !showControls">
          操作指南
        </button>
        <button v-if="auth.isAdmin" type="button" @click="showMenu = false; showAdminModal = true">
          管理员后台
        </button>
        <button
          v-if="SHOW_DEV_TOOLS && auth.isAdmin"
          type="button"
          @click="showMenu = false; showConfigModal = true"
        >
          配置设置
        </button>
        <button
          v-if="SHOW_DEV_TOOLS && auth.isAdmin"
          type="button"
          @click="showMenu = false; emit('open-editor')"
        >
          地图编辑器
        </button>
        <button type="button" class="menu-warn" @click="handleResetProfile">
          {{ confirmReset ? '再次点击确认重置' : '重置存档' }}
        </button>
        <button type="button" @click="showMenu = false; auth.logout()">
          切换账号
        </button>
      </div>
    </div>

    <!-- 标题悬浮在动态营地背景上方，下方为紧凑通透的主卡片 -->
    <div class="title-stage">
      <header class="floating-hero">
        <div class="hero-copy">
          <span class="eyebrow">穿越 · 搜刮 · 撤离</span>
          <h1 class="game-title">无限地牢</h1>
        </div>
        <div class="op-portrait">
          <img :src="activeStandSrc" alt="干员" class="op-img pixel-art" />
        </div>
      </header>

      <!-- 状态 C：已登录 -> 无弹窗，直接悬浮「进入安全屋」主按钮 -->
      <div v-if="auth.authChecked && auth.isLoggedIn" class="floating-cta">
        <div v-if="store.miaNotice" class="mia-banner">
          <span>{{ store.miaNotice }}</span>
          <button type="button" class="mia-close" @click="store.dismissMiaNotice()">知道了</button>
        </div>

        <button type="button" class="hero-enter-btn" @click="handleEnterHideout">
          进入安全屋
        </button>
      </div>

      <!-- 状态 A / B：未登录或检测中 -> 保留紧凑登录卡片 -->
      <div v-else class="camp-card" :class="{ 'is-login': !auth.isLoggedIn }">

      <!-- 状态 A：未登录 -> 精简登录/注册表单（不再叠加第二个弹窗） -->
      <template v-if="auth.authChecked && !auth.isLoggedIn">
        <div class="tab-row">
          <button
            type="button"
            class="tab-btn"
            :class="{ active: authMode === 'login' }"
            @click="authMode = 'login'; errorMsg = ''"
          >
            登录
          </button>
          <button
            type="button"
            class="tab-btn"
            :class="{ active: authMode === 'register' }"
            @click="authMode = 'register'; errorMsg = ''"
          >
            注册
          </button>
        </div>

        <form class="auth-form" @submit.prevent="handleAuthSubmit">
          <label class="field">
            <span>账号</span>
            <input
              v-model="username"
              type="text"
              placeholder="输入用户名"
              autocomplete="username"
            />
          </label>
          <label class="field">
            <span>密码</span>
            <input
              v-model="password"
              type="password"
              placeholder="输入密码"
              autocomplete="current-password"
            />
          </label>
          <label v-if="authMode === 'register'" class="field">
            <span>确认密码</span>
            <input
              v-model="confirmPassword"
              type="password"
              placeholder="再次输入密码"
              autocomplete="new-password"
            />
          </label>

          <div v-if="errorMsg" class="err-box">{{ errorMsg }}</div>

          <button type="submit" class="primary-btn" :disabled="auth.authLoading">
            {{ auth.authLoading ? '进入中...' : authMode === 'login' ? '登录并进入营地' : '创建账号并进入' }}
          </button>
        </form>

        <div v-if="isDev" class="quick-bar">
          <span class="q-lbl">调试：</span>
          <button type="button" class="q-btn" :disabled="auth.authLoading" @click="quickLogin('admin', 'admin123')">
            admin
          </button>
          <button type="button" class="q-btn" :disabled="auth.authLoading" @click="quickLogin('player1', '123456')">
            player1
          </button>
        </div>
      </template>

      <!-- 状态 B：正在检测登录态 -->
      <div v-else-if="!auth.authChecked" class="checking-box">
        正在连接前哨营地...
      </div>
      </div>
    </div>

    <!-- 从右上角账号菜单打开的操作指南浮层 -->
    <div v-if="showControls && auth.isLoggedIn" class="controls-modal-backdrop" @click.self="showControls = false">
      <div class="controls-modal">
        <div class="cm-head">
          <h3>操作指南</h3>
          <button type="button" class="cm-close" @click="showControls = false">✕ 关闭</button>
        </div>
        <div class="controls-drawer">
          <div class="ctrl-item"><kbd>WASD</kbd> <span>移动</span></div>
          <div class="ctrl-item"><kbd>Shift</kbd> <span>冲刺</span></div>
          <div class="ctrl-item"><kbd>左键</kbd> <span>开火 / 近战</span></div>
          <div class="ctrl-item"><kbd>右键</kbd> <span>精确瞄准</span></div>
          <div class="ctrl-item"><kbd>R</kbd> <span>换弹</span></div>
          <div class="ctrl-item"><kbd>E</kbd> <span>交互 / 搜刮</span></div>
          <div class="ctrl-item"><kbd>Tab</kbd> <span>随身背包</span></div>
          <div class="ctrl-item"><kbd>F8</kbd> <span>切换时段滤镜</span></div>
        </div>
      </div>
    </div>

    <component
      :is="ConfigSettingsModal"
      v-if="SHOW_DEV_TOOLS && auth.isAdmin && ConfigSettingsModal && showConfigModal"
      @close="showConfigModal = false"
    />
    <component
      :is="AdminPanelModal"
      v-if="auth.isAdmin && showAdminModal"
      @close="showAdminModal = false"
      @open-config="showAdminModal = false; showConfigModal = true"
      @open-editor="showAdminModal = false; emit('open-editor')"
    />
  </div>
</template>

<style scoped>
.title-shell {
  position: relative;
  min-height: 100dvh;
  box-sizing: border-box;
  background: #1a241d;
  color: #edf2eb;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(12px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom));
  overflow-x: hidden;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  transition: opacity 0.22s ease;
}
.title-shell.is-entering {
  opacity: 0;
}

.camp-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  transition: opacity 0.45s ease;
  pointer-events: none;
}
.camp-bg.ready {
  opacity: 1;
}
.pixel-art {
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}

/* 柔和林地黄昏色调 + 边缘暗角 */
.camp-tint {
  position: absolute;
  inset: 0;
  background: linear-gradient(160deg, rgba(24, 34, 28, 0.46) 0%, rgba(16, 22, 19, 0.42) 55%, rgba(42, 30, 20, 0.42) 100%);
  pointer-events: none;
}
.camp-vignette {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at center, transparent 34%, rgba(8, 12, 10, 0.72) 100%);
  pointer-events: none;
}

/* 右上角低调账号 / 管理菜单 */
.corner-bar {
  position: absolute;
  top: 16px;
  right: 18px;
  z-index: 10;
}
.corner-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  background: rgba(20, 28, 23, 0.88);
  border: 2px solid #495d47;
  color: #d7e2d3;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
}
.corner-pill:hover {
  border-color: #d9a441;
}
.status-dot {
  width: 7px;
  height: 7px;
  background: #6ee7b7;
  box-shadow: 0 0 8px rgba(110, 231, 183, 0.8);
}
.caret {
  color: #a3b89f;
  font-size: 10px;
}
.corner-menu {
  position: absolute;
  right: 0;
  margin-top: 6px;
  min-width: 150px;
  background: rgba(18, 25, 20, 0.96);
  border: 2px solid #495d47;
  display: flex;
  flex-direction: column;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.6);
}
.corner-menu button {
  padding: 9px 12px;
  background: transparent;
  border: none;
  border-bottom: 1px solid rgba(73, 93, 71, 0.35);
  color: #dce6d9;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.corner-menu button:last-child {
  border-bottom: none;
}
.corner-menu button:hover {
  background: rgba(217, 164, 65, 0.16);
  color: #fde68a;
}
.corner-menu button.menu-warn {
  color: #fca5a5;
}

/* 标题悬浮 + 通透主卡片垂直编组 */
.title-stage {
  position: relative;
  z-index: 5;
  width: min(440px, 94vw);
  margin: auto 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}
.floating-hero {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 2px 4px;
}
.hero-copy {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  text-align: center;
}

/* 居中像素风主卡片（更通透，留出营地篝火画面） */
.camp-card {
  position: relative;
  width: 100%;
  box-sizing: border-box;
  background: rgba(16, 22, 18, 0.72);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgba(134, 162, 128, 0.42);
  border-top: 2px solid #d9a441;
  box-shadow: 0 20px 52px rgba(0, 0, 0, 0.62), inset 0 1px 0 rgba(246, 211, 123, 0.22);
  padding: 18px 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 13px;
}
.camp-card.is-login {
  width: min(376px, 100%);
}

.asset-bar {
  position: fixed;
  top: 16px;
  left: 16px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 8px;
}
.asset-pill {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 6px 12px;
  background: rgba(18, 23, 30, 0.78);
  backdrop-filter: blur(6px);
  border: 1px solid #354352;
  border-radius: 8px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
}
.asset-lbl {
  font-size: 11px;
  color: #8b98a6;
}
.asset-val {
  font-size: 14px;
  font-weight: 800;
  color: #e6edf5;
  font-variant-numeric: tabular-nums;
}
.asset-val.gold {
  color: #f3c64f;
}

.floating-cta {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  margin-top: 6px;
}
.hero-enter-btn {
  min-width: 210px;
  padding: 13px 34px;
  background: #f3c64f;
  color: #12171e;
  border: 1px solid #fde68a;
  border-radius: 8px;
  font-size: 16px;
  font-weight: 900;
  letter-spacing: 0.12em;
  cursor: pointer;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(243, 198, 79, 0.35);
  transition: transform 0.14s ease, background 0.14s ease, box-shadow 0.14s ease;
}
.hero-enter-btn:hover {
  background: #ffd66b;
  transform: translateY(-2px);
  box-shadow: 0 16px 38px rgba(0, 0, 0, 0.65), 0 0 18px rgba(243, 198, 79, 0.35);
}
.hero-enter-btn:active {
  transform: translateY(0);
}

.controls-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 70;
  background: rgba(6, 9, 13, 0.72);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.controls-modal {
  width: min(440px, 92vw);
  background: #12171e;
  border: 1px solid #354352;
  border-radius: 10px;
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.7);
  color: #e6edf5;
}
.cm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid #242e39;
  padding-bottom: 8px;
}
.cm-head h3 {
  margin: 0;
  font-size: 15px;
  color: #f3c64f;
}
.cm-close {
  padding: 4px 10px;
  border-radius: 5px;
  border: 1px solid #384656;
  background: #1e2630;
  color: #d6e0ea;
  font-size: 12px;
  cursor: pointer;
}
.cm-close:hover {
  border-color: #f3c64f;
  color: #f3c64f;
}

.mia-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  background: rgba(120, 42, 34, 0.35);
  border: 1px solid rgba(248, 113, 113, 0.5);
  color: #fecaca;
  font-size: 12px;
}
.mia-close {
  background: rgba(248, 113, 113, 0.2);
  border: 1px solid rgba(248, 113, 113, 0.5);
  color: #fee2e2;
  font-size: 11px;
  padding: 2px 8px;
  cursor: pointer;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 12px;
  border-bottom: 2px solid rgba(89, 111, 85, 0.45);
}
.title-block {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.eyebrow {
  font-family: monospace;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.16em;
  color: #f6c453;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
}
.game-title {
  margin: 0;
  font-size: 38px;
  line-height: 1.08;
  font-weight: 900;
  letter-spacing: 0.08em;
  color: #f8faf6;
  text-shadow:
    0 3px 0 #101612,
    0 6px 20px rgba(0, 0, 0, 0.78);
}
.op-portrait {
  width: 60px;
  height: 60px;
  background: rgba(16, 22, 18, 0.62);
  backdrop-filter: blur(4px);
  border: 1.5px solid rgba(217, 164, 65, 0.55);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.op-img {
  width: 58px;
  height: 58px;
  object-fit: contain;
  animation: bob 2.2s ease-in-out infinite;
}
@keyframes bob {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-2px); }
}

.tab-row {
  display: flex;
  gap: 18px;
  border-bottom: 1px solid rgba(134, 162, 128, 0.28);
  padding: 0 2px;
}
.tab-btn {
  position: relative;
  padding: 4px 2px 7px;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  color: #9eb09a;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease;
}
.tab-btn:hover {
  color: #e2ede0;
}
.tab-btn.active {
  background: transparent;
  border-bottom-color: #f6c453;
  color: #fef3c7;
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: #b7c8b2;
}
.field input {
  padding: 9px 11px;
  background: #0f1512;
  border: 2px solid #3d4f3b;
  color: #f0f5ee;
  font-size: 13px;
  outline: none;
}
.field input:focus {
  border-color: #d9a441;
}
.err-box {
  padding: 7px 10px;
  background: rgba(153, 27, 27, 0.35);
  border: 1px solid #ef4444;
  color: #fecaca;
  font-size: 12px;
}

.primary-btn {
  position: relative;
  width: 100%;
  padding: 11px 16px;
  background: linear-gradient(180deg, #ecc058 0%, #c98c24 100%);
  border: 1px solid #fae094;
  color: #16140d;
  font-size: 14.5px;
  font-weight: 900;
  letter-spacing: 0.08em;
  cursor: pointer;
  box-shadow: 0 3px 0 #5b3f10, 0 8px 22px rgba(217, 164, 65, 0.28);
  transition: transform 0.1s ease, filter 0.15s ease, box-shadow 0.1s ease;
}
.primary-btn::after {
  content: '';
  position: absolute;
  inset: 1px;
  border: 1px solid rgba(255, 255, 255, 0.26);
  pointer-events: none;
}
.primary-btn:hover:not(:disabled) {
  filter: brightness(1.06);
}
.primary-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #5b3f10;
}
.primary-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.quick-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px dashed rgba(89, 111, 85, 0.45);
  font-size: 11px;
  color: #8fa38c;
}
.q-btn {
  padding: 3px 10px;
  background: #141c17;
  border: 1px solid #495d47;
  color: #d7e2d3;
  font-size: 11px;
  cursor: pointer;
}
.q-btn:hover {
  border-color: #d9a441;
  color: #fde68a;
}

.checking-box {
  padding: 20px 0;
  text-align: center;
  color: #a8baa4;
  font-size: 13px;
}

.profile-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.p-stat {
  padding: 9px 10px;
  background: rgba(13, 19, 15, 0.78);
  border: 1px solid #40523d;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.p-lbl {
  font-size: 11px;
  color: #93a68f;
}
.p-val {
  font-family: monospace;
  font-size: 16px;
  font-weight: 800;
  color: #edf2eb;
}
.p-val.gold {
  color: #f6c453;
}

.actions-row {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px;
}
.sec-btn {
  padding: 0 14px;
  background: #18221c;
  border: 2px solid #495d47;
  color: #d4e0d0;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
.sec-btn:hover {
  border-color: #d9a441;
  color: #fef3c7;
}

.controls-drawer {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 7px 12px;
  padding: 10px 12px;
  background: rgba(12, 17, 14, 0.85);
  border: 1px solid #3f513d;
  font-size: 12px;
  color: #cad7c6;
}
.ctrl-item {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ctrl-item kbd {
  padding: 2px 6px;
  background: #232f27;
  border: 1px solid #596f55;
  color: #fde68a;
  font-family: monospace;
  font-size: 11px;
  font-weight: 700;
}

/* 手机横屏 / 矮屏 / 软键盘弹出适配：压缩头部与间距并允许滚动，保证注册提交按钮始终可见可点 */
@media (max-height: 560px), (max-width: 480px) {
  .title-shell {
    padding: max(8px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom));
    align-items: flex-start;
  }
  .title-stage {
    gap: 8px;
  }
  .floating-hero {
    gap: 10px;
  }
  .camp-card {
    padding: 12px 14px;
    gap: 9px;
  }
  .game-title {
    font-size: 26px;
  }
  .eyebrow {
    font-size: 9px;
  }
  .op-portrait {
    width: 44px;
    height: 44px;
  }
  .op-img {
    width: 36px;
    height: 36px;
  }
  .tab-btn {
    padding: 3px 2px 5px;
    font-size: 12px;
  }
  .auth-form {
    gap: 7px;
  }
  .field {
    gap: 2px;
    font-size: 11px;
  }
  .field input {
    padding: 7px 9px;
    font-size: 16px;
  }
  .primary-btn {
    padding: 9px 12px;
    font-size: 14px;
  }
  .quick-bar {
    padding-top: 6px;
  }
}
</style>
