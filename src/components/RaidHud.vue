<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { soundEngine } from '@/audio/soundEngine';
import {
  eventBus,
  type CombatLogEntry,
  type CrosshairUpdatePayload,
  type OperatorSkillsHudState,
  type TargetEnemyInfo,
} from '@/core/eventBus';
import {
  isFullscreenActive,
  isFullscreenSupported,
  isStandaloneMode,
  onFullscreenChange,
  toggleGameFullscreen,
} from '@/core/fullscreen';
import { useGameStore } from '@/core/gameStore';

const store = useGameStore();
const muted = ref(soundEngine.muted);
// 全屏按钮：不支持的浏览器（iOS Safari）或已从主屏幕独立启动时不显示
const canToggleFullscreen = isFullscreenSupported() && !isStandaloneMode();
const fullscreenActive = ref(isFullscreenActive());
let unbindFullscreen: (() => void) | null = null;
const crosshairCanvas = ref<HTMLCanvasElement | null>(null);

const isTouchOnly =
  typeof window !== 'undefined' &&
  'ontouchstart' in window &&
  navigator.maxTouchPoints > 0 &&
  !window.matchMedia('(pointer: fine)').matches;

let currentSize = 28;
let targetSize = 28;
let crosshairX = -100;
let crosshairY = -100;
let isAiming = false;
let isVisible = false;
let rafId: number | null = null;
let unbindCrosshair: (() => void) | null = null;
let unbindCombatLog: (() => void) | null = null;
let unbindTarget: (() => void) | null = null;
let unbindSkills: (() => void) | null = null;
const operatorSkills = ref<OperatorSkillsHudState | null>(null);

const lockedTarget = ref<TargetEnemyInfo | null>(null);
const targetHpPct = computed(() =>
  lockedTarget.value && lockedTarget.value.maxHp > 0
    ? Math.max(0, Math.min(100, (lockedTarget.value.hp / lockedTarget.value.maxHp) * 100))
    : 0
);
const targetArmorPct = computed(() =>
  lockedTarget.value && lockedTarget.value.maxArmor > 0
    ? Math.max(0, Math.min(100, (lockedTarget.value.armor / lockedTarget.value.maxArmor) * 100))
    : 0
);

const combatLogs = ref<CombatLogEntry[]>([]);
const showCombatLog = ref(!isTouchOnly);
let combatLogSeq = 1;
const MAX_COMBAT_LOGS = 9;

// ── 手机端双摇杆与触控按键状态 ──
const touchControlsEnabled = ref(
  typeof window !== 'undefined' &&
    (isTouchOnly ||
      window.matchMedia('(pointer: coarse)').matches ||
      ('ontouchstart' in window && window.innerWidth <= 1024))
);
const adsActive = ref(false);
const moveKnob = ref({ x: 0, y: 0, baseX: 0, baseY: 0, active: false, sprint: false });
const aimKnob = ref({ x: 0, y: 0, baseX: 0, baseY: 0, active: false, firing: false });
let movePointerId: number | null = null;
let aimPointerId: number | null = null;
let moveCenter = { x: 0, y: 0 };
let aimCenter = { x: 0, y: 0 };
let aimDownAt = 0;
let aimHasDragged = false;
let tapPulseTimer: number | null = null;
const STICK_MAX_R = 44;

function onGlobalPointerTypeCheck(e: PointerEvent): void {
  if (e.pointerType === 'touch' && !touchControlsEnabled.value) {
    touchControlsEnabled.value = true;
    showCombatLog.value = false;
  }
}

function emitTouchAction(
  type: 'reload' | 'interact' | 'weapon' | 'knife' | 'holster' | 'med_ifak' | 'med_bandage' | 'skill_q' | 'skill_x'
): void {
  eventBus.emit('touch:action', { type });
}

function toggleAds(): void {
  adsActive.value = !adsActive.value;
  eventBus.emit('touch:ads', adsActive.value);
}

function resetAllTouchSticks(): void {
  if (movePointerId !== null) {
    movePointerId = null;
    moveKnob.value = { x: 0, y: 0, baseX: 0, baseY: 0, active: false, sprint: false };
    eventBus.emit('touch:move', { x: 0, y: 0, sprint: false });
  }
  if (aimPointerId !== null) {
    aimPointerId = null;
    aimKnob.value = { x: 0, y: 0, baseX: 0, baseY: 0, active: false, firing: false };
    eventBus.emit('touch:aim', { angle: null, active: false, firing: false });
  }
}

function onMoveStickDown(e: PointerEvent): void {
  if (movePointerId !== null && movePointerId !== e.pointerId) return;
  const el = e.currentTarget as HTMLElement;
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // 某些手机 WebView 在多指快速切换时会抛 InvalidStateError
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
  moveKnob.value = { x: 0, y: 0, baseX: 0, baseY: 0, active: false, sprint: false };
  eventBus.emit('touch:move', { x: 0, y: 0, sprint: false });
}

function updateMoveStick(clientX: number, clientY: number): void {
  let dx = clientX - moveCenter.x;
  let dy = clientY - moveCenter.y;
  let dist = Math.hypot(dx, dy);
  if (dist > STICK_MAX_R + 14) {
    const shift = dist - (STICK_MAX_R + 14);
    moveCenter.x += (dx / dist) * shift;
    moveCenter.y += (dy / dist) * shift;
    dx = clientX - moveCenter.x;
    dy = clientY - moveCenter.y;
    dist = Math.hypot(dx, dy);
  }
  const clamped = Math.min(dist, STICK_MAX_R);
  const ratio = clamped / STICK_MAX_R;
  const nx = dist > 0.001 ? (dx / dist) * clamped : 0;
  const ny = dist > 0.001 ? (dy / dist) * clamped : 0;
  const sprint = ratio >= 0.78;
  moveKnob.value = { x: nx, y: ny, baseX: moveCenter.x, baseY: moveCenter.y, active: true, sprint };
  eventBus.emit('touch:move', {
    x: dist > 4 ? dx / Math.max(dist, STICK_MAX_R) : 0,
    y: dist > 4 ? dy / Math.max(dist, STICK_MAX_R) : 0,
    sprint,
  });
}

function onAimStickDown(e: PointerEvent): void {
  if (aimPointerId !== null && aimPointerId !== e.pointerId) return;
  const el = e.currentTarget as HTMLElement;
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // 某些手机 WebView 在多指快速切换时会抛 InvalidStateError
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
  aimKnob.value = { x: 0, y: 0, baseX: 0, baseY: 0, active: false, firing: false };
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
  const ratio = clamped / STICK_MAX_R;
  const nx = dist > 0.001 ? (dx / dist) * clamped : 0;
  const ny = dist > 0.001 ? (dy / dist) * clamped : 0;
  const hasAngle = dist > 8;
  if (hasAngle) aimHasDragged = true;
  const angle = hasAngle ? Math.atan2(dy, dx) : null;
  const firing = ratio >= 0.36;
  aimKnob.value = { x: nx, y: ny, baseX: aimCenter.x, baseY: aimCenter.y, active: true, firing };
  eventBus.emit('touch:aim', { angle, active: hasAngle, firing });
}

const BULLET_TIER_COLORS: Record<number, string> = {
  1: '#d8dee6',
  2: '#2ecc71',
  3: '#3498db',
  4: '#b469ff',
  5: '#f3c64f',
  6: '#ff4d4f',
};

function getBulletTierHex(tier?: number): string {
  if (!tier) return '#d8dee6';
  return BULLET_TIER_COLORS[Math.max(1, Math.min(6, Math.round(tier)))] ?? '#d8dee6';
}

function clearCombatLogs(): void {
  combatLogs.value = [];
}

const hpRatio = computed(() =>
  store.hud.maxHp > 0 ? Math.max(0, Math.min(1, store.hud.hp / store.hud.maxHp)) : 0
);
const isLowHp = computed(() => hpRatio.value <= 0.33);
const armorRatio = computed(() =>
  store.hud.maxArmor > 0 ? Math.max(0, Math.min(1, store.hud.armor / store.hud.maxArmor)) : 0
);

/** 生成 3 段式生命条每段填充百分比（0~100） */
function segmentFill(ratio: number, segIndex: number, totalSegs: number): number {
  const segSpan = 1 / totalSegs;
  const start = segIndex * segSpan;
  if (ratio <= start) return 0;
  if (ratio >= start + segSpan) return 100;
  return Math.round(((ratio - start) / segSpan) * 100);
}

/** 计算全境封锁威胁雷达的红色扇形路径 */
function threatWedgePath(cx: number, cy: number, angleRad: number, radius = 30): string {
  const halfSpread = 0.36; // ~41° 扇形警告区
  const a1 = angleRad - halfSpread;
  const a2 = angleRad + halfSpread;
  const x1 = cx + Math.cos(a1) * radius;
  const y1 = cy + Math.sin(a1) * radius;
  const x2 = cx + Math.cos(a2) * radius;
  const y2 = cy + Math.sin(a2) * radius;
  return `M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${radius} ${radius} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
}

function drawCrosshairFrame(): void {
  const canvas = crosshairCanvas.value;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!isVisible || isTouchOnly) {
    rafId = null;
    return;
  }

  currentSize += (targetSize - currentSize) * 0.2;
  const gap = currentSize * 0.35;
  const len = currentSize * 0.5;
  const color = isAiming ? '#10b981' : '#f59e0b';

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(crosshairX, crosshairY - gap);
  ctx.lineTo(crosshairX, crosshairY - gap - len);
  ctx.moveTo(crosshairX, crosshairY + gap);
  ctx.lineTo(crosshairX, crosshairY + gap + len);
  ctx.moveTo(crosshairX - gap, crosshairY);
  ctx.lineTo(crosshairX - gap - len, crosshairY);
  ctx.moveTo(crosshairX + gap, crosshairY);
  ctx.lineTo(crosshairX + gap + len, crosshairY);
  ctx.stroke();

  ctx.globalAlpha = 0.8;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(crosshairX, crosshairY, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (Math.abs(targetSize - currentSize) >= 0.05) {
    rafId = requestAnimationFrame(drawCrosshairFrame);
  } else {
    currentSize = targetSize;
    rafId = null;
  }
}

function scheduleDraw(): void {
  if (rafId === null) {
    rafId = requestAnimationFrame(drawCrosshairFrame);
  }
}

function handleCrosshairEvent(payload: CrosshairUpdatePayload): void {
  if (isTouchOnly) return;
  isVisible = payload.visible;
  document.body.style.cursor = isVisible ? 'none' : '';

  if (!payload.visible) {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    const canvas = crosshairCanvas.value;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }

  crosshairX = payload.screenX;
  crosshairY = payload.screenY;
  isAiming = payload.isAiming;
  targetSize = payload.targetSize ?? (payload.isAiming ? 14 : 28);
  scheduleDraw();
}

onMounted(() => {
  window.addEventListener('pointerdown', onGlobalPointerTypeCheck, { passive: true });
  window.addEventListener('blur', resetAllTouchSticks);
  document.addEventListener('visibilitychange', resetAllTouchSticks);
  unbindCrosshair = eventBus.on('crosshair:update', handleCrosshairEvent);
  unbindCombatLog = eventBus.on('combat:log', (entry) => {
    combatLogs.value.push({ ...entry, id: combatLogSeq++ });
    if (combatLogs.value.length > MAX_COMBAT_LOGS) {
      combatLogs.value.splice(0, combatLogs.value.length - MAX_COMBAT_LOGS);
    }
  });
  unbindTarget = eventBus.on('target:update', (info) => {
    lockedTarget.value = info;
  });
  unbindSkills = eventBus.on('operator:skills-update', (info) => {
    operatorSkills.value = info;
  });
  unbindFullscreen = onFullscreenChange((active) => {
    fullscreenActive.value = active;
  });
});

onUnmounted(() => {
  window.removeEventListener('pointerdown', onGlobalPointerTypeCheck);
  window.removeEventListener('blur', resetAllTouchSticks);
  document.removeEventListener('visibilitychange', resetAllTouchSticks);
  unbindCrosshair?.();
  unbindCombatLog?.();
  unbindTarget?.();
  unbindSkills?.();
  unbindFullscreen?.();
  if (rafId !== null) cancelAnimationFrame(rafId);
  document.body.style.cursor = '';
});

function openBag(): void {
  store.inventoryOpen = true;
  eventBus.emit('inventory:toggle', true);
}

function toggleMute(): void {
  soundEngine.muted = !soundEngine.muted;
  muted.value = soundEngine.muted;
}

async function onToggleFullscreen(): Promise<void> {
  fullscreenActive.value = await toggleGameFullscreen();
}
</script>

<template>
  <div class="hud-overlay">
    <!-- 零希沃特式：氛围暗角与微弱废土暖灰调色层（零性能开销，不遮挡操作） -->
    <div class="zs-atmosphere"></div>
    <div v-if="isLowHp" class="low-hp-vignette"></div>
    <canvas ref="crosshairCanvas" class="crosshair-canvas"></canvas>

    <!-- 左上：全境封锁风 ISAC 威胁雷达 -->
    <div class="radar-panel">
      <div class="radar-head">
        <span class="isac-dot"></span>
        <span>ISAC 威胁雷达</span>
        <span v-if="(store.hud.alertEnemyCount ?? 0) > 0" class="threat-count">
          敌情 {{ store.hud.alertEnemyCount }}
        </span>
      </div>
      <div class="radar-wrap">
        <svg class="mm-svg" viewBox="0 0 240 160">
          <rect x="0" y="0" width="240" height="160" fill="#090d11" />
          <!-- 雷达网格 -->
          <line x1="120" y1="0" x2="120" y2="160" stroke="#16202a" stroke-width="1" />
          <line x1="0" y1="80" x2="240" y2="80" stroke="#16202a" stroke-width="1" />
          <!-- 建筑物 -->
          <rect
            v-for="(b, idx) in store.hud.buildings || []"
            :key="`b_${idx}`"
            :x="(b.x / store.hud.worldW) * 240"
            :y="(b.y / store.hud.worldH) * 160"
            :width="Math.max(4, (b.w / store.hud.worldW) * 240)"
            :height="Math.max(4, (b.h / store.hud.worldH) * 160)"
            fill="#1e2730"
            stroke="#33414f"
          />
          <!-- 红色威胁扇区（全境封锁经典 Threat Wedge） -->
          <path
            v-for="(ang, idx) in store.hud.threatAngles || []"
            :key="`tw_${idx}`"
            :d="
              threatWedgePath(
                (store.hud.playerX / store.hud.worldW) * 240,
                (store.hud.playerY / store.hud.worldH) * 160,
                ang,
                28
              )
            "
            fill="rgba(255, 59, 48, 0.34)"
            stroke="rgba(255, 82, 72, 0.7)"
            stroke-width="1"
          />
          <!-- 撤离信标 -->
          <circle
            v-for="(ez, idx) in store.hud.extractZones"
            :key="idx"
            :cx="(ez.x / store.hud.worldW) * 240"
            :cy="(ez.y / store.hud.worldH) * 160"
            r="7"
            fill="rgba(46, 204, 113, 0.3)"
            stroke="#2ecc71"
            stroke-width="1.5"
          />
          <!-- 枪声红点 -->
          <circle
            v-for="(p, idx) in store.hud.shotPings"
            :key="`p_${idx}`"
            :cx="(p.x / store.hud.worldW) * 240"
            :cy="(p.y / store.hud.worldH) * 160"
            r="3.2"
            fill="#ff595e"
          />
          <!-- 玩家全境橙坐标点 -->
          <circle
            :cx="(store.hud.playerX / store.hud.worldW) * 240"
            :cy="(store.hud.playerY / store.hud.worldH) * 160"
            r="4.2"
            fill="#ff8c1a"
            stroke="#fff"
            stroke-width="1.2"
          />
        </svg>
      </div>
    </div>

    <!-- 中上：撤离连接进度（已移除 ISAC 提醒播报条） -->
    <div v-if="store.hud.isExtracting" class="top-center-stack">
      <div class="extract-banner">
        <div class="ex-row">
          <span class="isac-ring"></span>
          <span class="ex-title">ISAC // 正在连接撤离信标</span>
          <span class="ex-timer">{{ store.hud.extractSecondsLeft }}s</span>
        </div>
        <div class="ex-track">
          <div class="ex-fill" :style="{ width: `${store.hud.extractProgress * 100}%` }"></div>
        </div>
      </div>
    </div>

    <!-- 右上：背包 / 音效按钮 -->
    <div class="top-right">
      <div class="top-btns">
        <button v-if="canToggleFullscreen" class="mute-btn" @click="onToggleFullscreen">
          {{ fullscreenActive ? '退出全屏' : '全屏' }}
        </button>
        <button class="mute-btn" @click="toggleMute">
          {{ muted ? '静音' : '音效' }}
        </button>
        <button class="bag-btn" @click="openBag">
          <span class="bag-key">[TAB] </span>随身物资 ({{ store.carriedItems.length }}件) · 
          {{ store.backpackValue.toLocaleString() }}
        </button>
      </div>
    </div>

    <!-- 交互提示：全境橙斜角框 -->
    <div v-if="store.hud.interactPrompt && !store.inventoryOpen" class="interact-prompt">
      {{ store.hud.interactPrompt }}
    </div>

    <!-- 中下：全境封锁1经典 分段护甲 + 三段生命条 + 耐力 + 斜角快捷栏 -->
    <div class="bottom-center-hud">
      <div class="div-vitals">
        <!-- 5段冰蓝护甲条 -->
        <div class="vital-line">
          <span class="v-tag arm">{{ store.hud.armorLevel > 0 ? `LV${store.hud.armorLevel}` : 'ARM' }}</span>
          <div class="seg-row">
            <div v-for="idx in 5" :key="`a_${idx}`" class="seg-cell">
              <div
                class="seg-fill arm"
                :style="{ width: `${segmentFill(armorRatio, idx - 1, 5)}%` }"
              ></div>
            </div>
          </div>
          <span class="v-num">{{ store.hud.armor }}</span>
        </div>

        <!-- 3段生命条（全境封锁标志性3格） -->
        <div class="vital-line">
          <span class="v-tag hp" :class="{ critical: isLowHp }">HP</span>
          <div class="seg-row">
            <div v-for="idx in 3" :key="`h_${idx}`" class="seg-cell hp-cell">
              <div
                class="seg-fill hp"
                :class="{ critical: isLowHp }"
                :style="{ width: `${segmentFill(hpRatio, idx - 1, 3)}%` }"
              ></div>
            </div>
          </div>
          <span class="v-num" :class="{ critical: isLowHp }">{{ store.hud.hp }}</span>
        </div>

        <!-- 耐力细条 -->
        <div class="vital-line stm-line">
          <span class="v-tag stm">STM</span>
          <div class="stm-track">
            <div
              class="stm-fill"
              :style="{ width: `${(store.hud.stamina / store.hud.maxStamina) * 100}%` }"
            ></div>
          </div>
          <span class="v-num">{{ store.hud.stamina }}</span>
        </div>
      </div>

      <div class="quickbar">
        <button
          type="button"
          class="q-slot weapon-slot weapon-main"
          :class="{ active: !store.hud.usingKnife && store.loadout.weapon }"
          @click="emitTouchAction('weapon')"
        >
          <span class="q-key">1</span>
          <span class="q-lbl">主武器</span>
        </button>
        <button
          type="button"
          class="q-slot weapon-slot weapon-knife"
          :class="{ active: store.hud.usingKnife }"
          @click="emitTouchAction('knife')"
        >
          <span class="q-key">2</span>
          <span class="q-lbl">匕首</span>
        </button>
        <button
          type="button"
          class="q-slot med-slot"
          :class="{ empty: store.medIfakCount === 0 }"
          @click="emitTouchAction('med_ifak')"
        >
          <span class="q-key">4</span>
          <span class="q-lbl">IFAK</span>
          <span class="q-count">×{{ store.medIfakCount }}</span>
        </button>
        <button
          type="button"
          class="q-slot med-slot"
          :class="{ empty: store.medBandageCount === 0 }"
          @click="emitTouchAction('med_bandage')"
        >
          <span class="q-key">5</span>
          <span class="q-lbl">绷带</span>
          <span class="q-count">×{{ store.medBandageCount }}</span>
        </button>
        <button
          type="button"
          class="q-slot"
          :class="{ active: Boolean(store.hud.weaponHolstered) }"
          @click="emitTouchAction('holster')"
        >
          <span class="q-key">X</span>
          <span class="q-lbl">{{ store.hud.weaponHolstered ? '拔枪' : '收枪' }}</span>
        </button>
        <template v-if="operatorSkills && operatorSkills.tacticalKey">
          <button
            type="button"
            class="q-slot skill-slot"
            :class="{
              'skill-active': operatorSkills.tacticalActiveLeftMs > 0,
              'skill-cd': operatorSkills.tacticalCdLeftMs > 0 && operatorSkills.tacticalActiveLeftMs <= 0,
            }"
            @click="emitTouchAction('skill_q')"
          >
            <span class="q-key">{{ operatorSkills.tacticalKey }}</span>
            <span class="q-lbl">{{ operatorSkills.tacticalName }}</span>
            <span v-if="operatorSkills.tacticalActiveLeftMs > 0" class="q-count active-t">
              {{ (operatorSkills.tacticalActiveLeftMs / 1000).toFixed(1) }}s
            </span>
            <span v-else-if="operatorSkills.tacticalCdLeftMs > 0" class="q-count cd-t">
              {{ Math.ceil(operatorSkills.tacticalCdLeftMs / 1000) }}s
            </span>
            <span v-else class="q-count ready-t">就绪</span>
          </button>
        </template>
        <template v-if="operatorSkills && operatorSkills.ultimateKey">
          <button
            type="button"
            class="q-slot skill-slot ult-slot"
            :class="{
              'ult-active': operatorSkills.ultimateActiveLeftMs > 0,
              'skill-cd': operatorSkills.ultimateCdLeftMs > 0 && operatorSkills.ultimateActiveLeftMs <= 0,
            }"
            @click="emitTouchAction('skill_x')"
          >
            <span class="q-key">{{ operatorSkills.ultimateKey }}</span>
            <span class="q-lbl">{{ operatorSkills.ultimateName }}</span>
            <span v-if="operatorSkills.ultimateActiveLeftMs > 0" class="q-count active-u">
              {{ (operatorSkills.ultimateActiveLeftMs / 1000).toFixed(1) }}s
            </span>
            <span v-else-if="operatorSkills.ultimateCdLeftMs > 0" class="q-count cd-t">
              {{ Math.ceil(operatorSkills.ultimateCdLeftMs / 1000) }}s
            </span>
            <span v-else class="q-count ready-u">就绪</span>
          </button>
        </template>
      </div>
    </div>

    <!-- 手机端：技能圆形按钮（悬于右侧瞄准摇杆正上方） -->
    <div
      v-if="touchControlsEnabled && !store.inventoryOpen && operatorSkills"
      class="skill-cluster"
    >
      <button
        v-if="operatorSkills.ultimateKey"
        type="button"
        class="skill-circle ult-circle"
        :class="{
          'skill-active': operatorSkills.ultimateActiveLeftMs > 0,
          'skill-cd': operatorSkills.ultimateCdLeftMs > 0 && operatorSkills.ultimateActiveLeftMs <= 0,
        }"
        @click="emitTouchAction('skill_x')"
      >
        <span class="sc-name">{{ operatorSkills.ultimateName }}</span>
        <span v-if="operatorSkills.ultimateActiveLeftMs > 0" class="q-count active-u">
          {{ (operatorSkills.ultimateActiveLeftMs / 1000).toFixed(1) }}s
        </span>
        <span v-else-if="operatorSkills.ultimateCdLeftMs > 0" class="q-count cd-t">
          {{ Math.ceil(operatorSkills.ultimateCdLeftMs / 1000) }}s
        </span>
        <span v-else class="q-count ready-u">就绪</span>
      </button>
      <button
        v-if="operatorSkills.tacticalKey"
        type="button"
        class="skill-circle tactical-circle"
        :class="{
          'skill-active': operatorSkills.tacticalActiveLeftMs > 0,
          'skill-cd': operatorSkills.tacticalCdLeftMs > 0 && operatorSkills.tacticalActiveLeftMs <= 0,
        }"
        @click="emitTouchAction('skill_q')"
      >
        <span class="sc-name">{{ operatorSkills.tacticalName }}</span>
        <span v-if="operatorSkills.tacticalActiveLeftMs > 0" class="q-count active-t">
          {{ (operatorSkills.tacticalActiveLeftMs / 1000).toFixed(1) }}s
        </span>
        <span v-else-if="operatorSkills.tacticalCdLeftMs > 0" class="q-count cd-t">
          {{ Math.ceil(operatorSkills.tacticalCdLeftMs / 1000) }}s
        </span>
        <span v-else class="q-count ready-t">就绪</span>
      </button>
    </div>

    <!-- 顶部居中：右键瞄准锁定敌人信息卡（参考图二布局） -->
    <div v-if="lockedTarget" class="target-card">
      <div class="tc-avatar-wrap">
        <span class="tc-role-lv">Lv.{{ lockedTarget.level }}</span>
        <div
          class="tc-avatar pixel-art"
          :style="{
            backgroundImage: `url(${lockedTarget.avatarSrc})`,
            backgroundSize: lockedTarget.isSheet ? '400% 100%' : 'contain',
          }"
        ></div>
      </div>

      <div class="tc-info">
        <div class="tc-row-top">
          <div v-if="lockedTarget.affixes.length > 0" class="tc-affixes">
            <span
              v-for="(af, idx) in lockedTarget.affixes"
              :key="idx"
              class="tc-af-tag"
              :style="{ borderColor: af.color, color: af.color }"
            >
              {{ af.label }}
            </span>
          </div>
          <span v-else class="tc-af-tag plain">普通</span>
          <span class="tc-name">{{ lockedTarget.name }}</span>
        </div>

        <div class="tc-row-mid">
          <span
            class="tc-arm-lv"
            :style="{
              borderColor: getBulletTierHex(lockedTarget.armorLevel),
              color: getBulletTierHex(lockedTarget.armorLevel),
            }"
          >
            {{ lockedTarget.armorLevel }}级甲
          </span>
          <div class="tc-bar-wrap armor">
            <div class="tc-bar-fill armor" :style="{ width: `${targetArmorPct}%` }"></div>
            <span class="tc-bar-txt">护甲 {{ lockedTarget.armor }} / {{ lockedTarget.maxArmor }}</span>
          </div>
        </div>

        <div class="tc-bar-wrap hp">
          <div class="tc-bar-fill hp" :style="{ width: `${targetHpPct}%` }"></div>
          <span class="tc-bar-txt">血量 {{ lockedTarget.hp }} / {{ lockedTarget.maxHp }}</span>
        </div>
      </div>
    </div>

    <!-- 左下：全境封锁风战术战斗伤害日志 -->
    <div class="combat-log-panel">
      <div class="cl-head">
        <span class="cl-title">● 战斗日志</span>
        <div class="cl-btns">
          <button v-if="showCombatLog && combatLogs.length > 0" class="cl-mini" @click="clearCombatLogs">清空</button>
          <button class="cl-mini" @click="showCombatLog = !showCombatLog">
            {{ showCombatLog ? '隐藏' : `展开(${combatLogs.length})` }}
          </button>
        </div>
      </div>
      <div v-if="showCombatLog" class="cl-body">
        <div v-if="combatLogs.length === 0" class="cl-empty">等待交火数据...</div>
        <div
          v-for="row in combatLogs"
          :key="row.id"
          class="cl-line"
          :class="`side-${row.side}`"
        >
          <span class="cl-actor">{{ row.actor }}</span>
          <template v-if="row.weapon">
            <span class="cl-dim"> 使用 </span>
            <span class="cl-weapon">{{ row.weapon }}</span>
          </template>
          <span
            v-if="row.bulletTier"
            class="cl-tier"
            :style="{ color: getBulletTierHex(row.bulletTier) }"
          >
            [{{ row.bulletTier }}级弹]
          </span>
          <span class="cl-dim"> 击中 </span>
          <span class="cl-target">{{ row.target }}</span>
          <span
            v-if="row.penetrated !== undefined"
            class="cl-pen"
            :class="row.penetrated ? 'pen-yes' : 'pen-no'"
          >
            {{ row.penetrated ? ' 穿透护甲' : ' 未穿透护甲' }}
          </span>
          <span v-if="row.armorDamage && row.armorDamage > 0" class="cl-dmg-arm">
            {{ row.armorDamage }}甲伤
          </span>
          <span v-if="row.healthDamage && row.healthDamage > 0" class="cl-dmg-hp">
            {{ row.healthDamage }}肉伤
          </span>
          <span v-for="(tag, tIdx) in row.tags" :key="`${row.id}_${tIdx}`" class="cl-tag">
            {{ tag }}
          </span>
        </div>
      </div>
    </div>

    <!-- 右下：全境封锁风武器弹药模块 -->
    <div class="ammo-box">
      <div class="w-name">
        {{ store.hud.weaponName }}
        <span v-if="store.hud.magSize > 0" class="ammo-lv">{{ store.hud.ammoName }}</span>
      </div>
      <div class="ammo-count">
        <span v-if="store.hud.usingKnife" class="melee">近战 // 无限</span>
        <span v-else-if="store.hud.magSize === 0" class="melee">无限弹药</span>
        <span v-else-if="store.hud.isReloading" class="reloading">RELOADING...</span>
        <template v-else>
          <span
            class="mag"
            :class="{ low: store.hud.ammoInMag === 0 }"
            :style="store.hud.ammoInMag > 0 ? { color: getBulletTierHex(store.hud.ammoLevel) } : undefined"
          >{{ store.hud.ammoInMag }}</span>
          <span class="sep">/</span>
          <span class="res">{{ store.hud.reserveAmmo }}</span>
        </template>
      </div>
    </div>

    <!-- 手机横屏动态双摇杆（左半区隐形随点随出 + 右半区淡显靶心/点按单发+拖动连射） -->
    <template v-if="touchControlsEnabled && !store.inventoryOpen">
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
          :class="{ sprint: moveKnob.sprint }"
          :style="{ left: `${moveKnob.baseX}px`, top: `${moveKnob.baseY}px` }"
        >
          <div class="stick-ring">
            <span v-if="moveKnob.sprint" class="stick-tag">冲刺</span>
            <span v-else class="stick-tag">移动</span>
          </div>
          <div
            class="stick-knob"
            :style="{ transform: `translate(${moveKnob.x}px, ${moveKnob.y}px)` }"
          ></div>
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
            class="stick-knob aim"
            :style="{ transform: `translate(${aimKnob.x}px, ${aimKnob.y}px)` }"
          >⊕</div>
        </div>
      </div>

      <!-- 右侧高频触控按键：精确瞄准 / 换弹 / 交互 -->
      <div class="touch-action-cluster">
        <button
          v-if="store.hud.interactPrompt"
          type="button"
          class="touch-btn interact"
          @click="emitTouchAction('interact')"
        >
          交互
        </button>
        <button
          type="button"
          class="touch-btn ads"
          :class="{ active: adsActive }"
          @click="toggleAds"
        >
          瞄准
        </button>
        <button
          type="button"
          class="touch-btn"
          @click="emitTouchAction('holster')"
        >
          {{ store.hud.weaponHolstered ? '拔枪' : '收枪' }}
        </button>
        <button
          type="button"
          class="touch-btn reload"
          @click="emitTouchAction('reload')"
        >
          ↻ 换弹
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.hud-overlay {
  position: fixed;
  inset: 0;
  pointer-events: none;
  padding: 16px;
  font-family: 'Segoe UI', system-ui, sans-serif;
}
.zs-atmosphere {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 2;
  background:
    radial-gradient(ellipse at center, rgba(0, 0, 0, 0) 48%, rgba(6, 9, 12, 0.42) 100%),
    linear-gradient(180deg, rgba(16, 20, 18, 0.08) 0%, rgba(12, 10, 8, 0.14) 100%);
}
.low-hp-vignette {
  position: fixed;
  inset: 0;
  pointer-events: none;
  box-shadow: inset 0 0 95px rgba(255, 45, 45, 0.55);
  animation: hpPulse 1.1s ease-in-out infinite;
  z-index: 20;
}
@keyframes hpPulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.92; }
}
.crosshair-canvas {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 25;
}

/* 左上：ISAC 威胁雷达 */
.radar-panel {
  position: absolute;
  top: 16px;
  left: 16px;
  background: rgba(10, 14, 18, 0.84);
  border: 1px solid rgba(255, 140, 26, 0.45);
  border-left: 3px solid #ff8c1a;
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%);
  padding: 6px 8px 8px;
}
.radar-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: #ff9f40;
  margin-bottom: 5px;
}
.isac-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #ff8c1a;
  box-shadow: 0 0 8px #ff8c1a;
}
.threat-count {
  margin-left: auto;
  padding: 1px 5px;
  background: rgba(255, 59, 48, 0.25);
  border: 1px solid rgba(255, 59, 48, 0.65);
  color: #ff6b6b;
  border-radius: 2px;
}
.radar-wrap {
  border: 1px solid #24303c;
}
.mm-svg {
  width: 192px;
  height: 128px;
  display: block;
}

/* 中上：ISAC 播报条 */
.top-center-stack {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.isac-ticker {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  background: rgba(11, 15, 20, 0.84);
  border: 1px solid rgba(255, 140, 26, 0.4);
  border-left: 3px solid #ff8c1a;
  clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 0 100%);
  font-size: 12px;
  color: #dce4ee;
  max-width: min(400px, calc(100vw - 560px));
}
.isac-msg {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.isac-ticker.danger {
  border-color: rgba(255, 59, 48, 0.7);
  border-left-color: #ff3b30;
  color: #ffb3ae;
}
.isac-ticker.loot {
  border-color: rgba(94, 242, 157, 0.55);
  border-left-color: #5ef29d;
  color: #b9f7d2;
}
.isac-ring {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid #ff8c1a;
  box-shadow: 0 0 8px rgba(255, 140, 26, 0.7);
  flex-shrink: 0;
}
.isac-prefix {
  font-family: monospace;
  font-weight: 800;
  color: #ff8c1a;
  letter-spacing: 0.06em;
}
.extract-banner {
  width: 300px;
  background: rgba(10, 22, 16, 0.92);
  border: 1px solid #ff8c1a;
  border-left: 3px solid #2ecc71;
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%);
  padding: 8px 14px;
}
.ex-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.ex-title {
  font-size: 12px;
  font-weight: 800;
  color: #5ef29d;
}
.ex-timer {
  margin-left: auto;
  font-size: 18px;
  font-weight: 900;
  color: #fff;
}
.ex-track {
  height: 5px;
  background: #173323;
  overflow: hidden;
}
.ex-fill {
  height: 100%;
  background: linear-gradient(90deg, #ff8c1a, #5ef29d);
}

/* 右上 */
.top-right {
  position: absolute;
  top: 16px;
  right: 16px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}
.top-btns { display: flex; gap: 8px; }
.mute-btn,
.bag-btn {
  pointer-events: auto;
  background: rgba(12, 16, 21, 0.88);
  border: 1px solid rgba(255, 140, 26, 0.4);
  color: #dce4ee;
  padding: 7px 11px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  clip-path: polygon(0 0, calc(100% - 7px) 0, 100% 7px, 100% 100%, 0 100%);
}
.bag-btn {
  color: #ff9f40;
}
.log-feed { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
.log-item {
  background: rgba(10, 14, 18, 0.78);
  border-right: 2px solid #3c4856;
  padding: 3px 8px;
  font-size: 11px;
  color: #b7c3d0;
}
.log-item.loot { color: #5ef29d; border-right-color: #5ef29d; }
.log-item.warn { color: #ff9f40; border-right-color: #ff8c1a; }
.log-item.danger { color: #ff6b6b; border-right-color: #ff3b30; }

.interact-prompt {
  position: absolute;
  bottom: 148px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(12, 16, 20, 0.92);
  border: 1px solid #ff8c1a;
  border-left: 3px solid #ff8c1a;
  color: #ff9f40;
  padding: 6px 16px;
  clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 0 100%);
  font-size: 13px;
  font-weight: 800;
}

/* 中下：分段血甲条 + 快捷栏 */
.bottom-center-hud {
  position: absolute;
  bottom: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  z-index: 36;
}
.div-vitals {
  width: 310px;
  background: rgba(10, 14, 18, 0.84);
  border: 1px solid rgba(255, 140, 26, 0.38);
  border-left: 3px solid #ff8c1a;
  padding: 7px 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%);
}
.vital-line {
  display: flex;
  align-items: center;
  gap: 8px;
}
.v-tag {
  width: 28px;
  font-family: monospace;
  font-size: 10px;
  font-weight: 800;
  color: #9bb0c4;
}
.v-tag.arm { color: #38bdf8; }
.v-tag.hp { color: #ff9f40; }
.v-tag.hp.critical,
.v-num.critical {
  color: #ff4d4f;
}
.seg-row {
  flex: 1;
  display: flex;
  gap: 3px;
}
.seg-cell {
  flex: 1;
  height: 7px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}
.seg-cell.hp-cell {
  height: 10px;
}
.seg-fill {
  height: 100%;
  transition: width 0.1s linear;
}
.seg-fill.arm {
  background: #38bdf8;
  box-shadow: 0 0 6px rgba(56, 189, 248, 0.5);
}
.seg-fill.hp {
  background: linear-gradient(90deg, #f3f6fa, #ff9f40);
}
.seg-fill.hp.critical {
  background: #ff3b30;
  box-shadow: 0 0 8px rgba(255, 59, 48, 0.75);
}
.stm-track {
  flex: 1;
  height: 4px;
  background: rgba(255, 255, 255, 0.08);
}
.stm-fill {
  height: 100%;
  background: #5ef29d;
  transition: width 0.1s linear;
}
.v-num {
  width: 30px;
  text-align: right;
  font-family: monospace;
  font-size: 11px;
  font-weight: 800;
  color: #e4ebf2;
}

.quickbar {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
  justify-content: center;
}
.skill-slot {
  min-width: 74px;
  border-color: rgba(56, 189, 248, 0.45);
}
.skill-slot.skill-active {
  border-color: #2ecc71;
  background: rgba(46, 204, 113, 0.2);
  box-shadow: 0 0 10px rgba(46, 204, 113, 0.4);
}
.skill-slot.ult-slot {
  border-color: rgba(255, 140, 26, 0.55);
}
.skill-slot.ult-active {
  border-color: #ff4d4f;
  background: rgba(255, 77, 79, 0.24);
  box-shadow: 0 0 14px rgba(255, 77, 79, 0.55);
}
.skill-slot.skill-cd {
  opacity: 0.6;
}
.q-count.ready-t { color: #7dd3fc; }
.q-count.active-t { color: #5ef29d; }
.q-count.ready-u { color: #ff9f40; }
.q-count.active-u { color: #ff8c8e; }
.q-count.cd-t { color: #94a3b8; }
.q-slot {
  position: relative;
  display: flex;
  align-items: center;
  gap: 5px;
  background: rgba(11, 15, 20, 0.86);
  border: 1px solid #2b3642;
  padding: 6px 10px;
  font-size: 11px;
  color: #aeb8c4;
  clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 0 100%);
}
.q-slot.active {
  border-color: #ff8c1a;
  border-bottom: 3px solid #ff8c1a;
  color: #fff;
  font-weight: 700;
  box-shadow: 0 0 12px rgba(255, 140, 26, 0.28);
}
.q-slot.empty {
  opacity: 0.45;
}
.q-key {
  background: #1f2833;
  border: 1px solid #354454;
  padding: 1px 5px;
  font-family: monospace;
  font-size: 10px;
  color: #ff9f40;
}
.q-count {
  font-family: monospace;
  font-size: 10px;
  font-weight: 800;
  color: #5ef29d;
}

/* 右下：武器弹药模块 */
.ammo-box {
  position: absolute;
  bottom: 16px;
  right: 16px;
  background: rgba(10, 14, 18, 0.86);
  border: 1px solid rgba(255, 140, 26, 0.45);
  border-right: 3px solid #ff8c1a;
  clip-path: polygon(10px 0, 100% 0, 100% 100%, 0 100%, 0 10px);
  padding: 10px 18px;
  text-align: right;
}
.w-name { font-size: 12px; color: #9ba5b4; font-weight: 700; }
.ammo-count { font-size: 26px; font-weight: 900; color: #f3f6fa; font-family: monospace; }
.ammo-count .mag.low { color: #ff4d4f; }
.ammo-count .sep { color: #5f6b7a; margin: 0 3px; }
.ammo-count .res { font-size: 16px; color: #9ba5b4; }
.reloading { font-size: 14px; color: #ff8c1a; letter-spacing: 0.08em; }
.melee { font-size: 14px; color: #5ef29d; }
.ammo-lv {
  margin-left: 6px;
  padding: 1px 6px;
  background: rgba(255, 140, 26, 0.16);
  border: 1px solid rgba(255, 140, 26, 0.45);
  color: #ff9f40;
  font-size: 11px;
}
.combat-log-panel {
  position: fixed;
  left: 16px;
  bottom: 16px;
  width: min(340px, 28vw);
  background: rgba(10, 14, 18, 0.72);
  border: 1px solid rgba(255, 140, 26, 0.32);
  border-left: 3px solid #ff8c1a;
  border-radius: 4px;
  padding: 6px 8px;
  pointer-events: none;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.cl-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 3px;
}
.cl-title {
  font-size: 10px;
  font-weight: 800;
  color: #ff9f40;
  letter-spacing: 0.06em;
}
.cl-btns {
  display: flex;
  gap: 4px;
  pointer-events: auto;
}
.cl-mini {
  padding: 1px 6px;
  font-size: 10px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: #cbd5e1;
  border-radius: 3px;
  cursor: pointer;
}
.cl-mini:hover {
  background: rgba(255, 140, 26, 0.25);
  color: #fff;
}
.cl-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 158px;
  overflow: hidden;
}
.cl-empty {
  font-size: 10px;
  color: #6f7d8c;
  font-style: italic;
}
.cl-line {
  font-size: 10.5px;
  line-height: 1.35;
  color: #dbe4ee;
  padding: 1px 4px;
  border-left: 2px solid transparent;
  background: rgba(0, 0, 0, 0.22);
  border-radius: 2px;
  word-break: break-all;
}
.cl-line.side-player {
  border-left-color: #2ecc71;
}
.cl-line.side-enemy {
  border-left-color: #ff4d4f;
  background: rgba(255, 77, 79, 0.09);
}
.cl-line.side-env {
  border-left-color: #f3c64f;
  background: rgba(243, 198, 79, 0.08);
}
.cl-actor {
  font-weight: 700;
  color: #f8fafc;
}
.cl-dim {
  color: #8b98a6;
}
.cl-weapon {
  color: #e2e8f0;
  font-weight: 600;
}
.cl-tier {
  margin-left: 3px;
  font-weight: 800;
}
.cl-target {
  color: #fde68a;
  font-weight: 600;
}
.cl-pen {
  font-weight: 700;
}
.cl-pen.pen-yes {
  color: #5ef29d;
}
.cl-pen.pen-no {
  color: #60a5fa;
}
.cl-dmg-arm {
  margin-left: 4px;
  color: #7dd3fc;
  font-weight: 700;
}
.cl-dmg-hp {
  margin-left: 4px;
  color: #fb923c;
  font-weight: 700;
}
.cl-tag {
  margin-left: 4px;
  padding: 0 3px;
  font-size: 9px;
  border-radius: 2px;
  background: rgba(243, 198, 79, 0.16);
  border: 1px solid rgba(243, 198, 79, 0.45);
  color: #f3c64f;
}
.target-card {
  position: fixed;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  width: min(390px, 46vw);
  display: flex;
  align-items: stretch;
  gap: 10px;
  padding: 8px 10px;
  background: rgba(10, 14, 18, 0.88);
  border: 1px solid rgba(255, 140, 26, 0.5);
  border-top: 2px solid #ff8c1a;
  border-radius: 4px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
  pointer-events: none;
  z-index: 25;
}
.tc-avatar-wrap {
  position: relative;
  width: 60px;
  height: 60px;
  flex-shrink: 0;
  background: #141a22;
  border: 1px solid #394859;
  border-radius: 4px;
  overflow: hidden;
}
.tc-role-lv {
  position: absolute;
  left: 2px;
  top: 2px;
  z-index: 2;
  padding: 0 4px;
  font-size: 9px;
  font-weight: 800;
  color: #f3c64f;
  background: rgba(8, 11, 15, 0.88);
  border: 1px solid rgba(243, 198, 79, 0.5);
  border-radius: 2px;
}
.tc-avatar {
  width: 100%;
  height: 100%;
  background-position: 0 0;
  background-repeat: no-repeat;
}
.tc-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 4px;
  min-width: 0;
}
.tc-row-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.tc-affixes {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}
.tc-af-tag {
  padding: 1px 5px;
  font-size: 10px;
  font-weight: 800;
  border: 1px solid #475569;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.4);
  white-space: nowrap;
}
.tc-af-tag.plain {
  color: #94a3b8;
  border-color: #334155;
}
.tc-name {
  font-size: 13px;
  font-weight: 800;
  color: #f8fafc;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tc-row-mid {
  display: flex;
  align-items: center;
  gap: 6px;
}
.tc-arm-lv {
  padding: 0 5px;
  font-size: 10px;
  font-weight: 800;
  border: 1px solid #60a5fa;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.4);
  white-space: nowrap;
  flex-shrink: 0;
}
.tc-bar-wrap {
  position: relative;
  flex: 1;
  height: 14px;
  background: #1b222c;
  border: 1px solid #2e3b4a;
  border-radius: 2px;
  overflow: hidden;
}
.tc-bar-wrap.hp {
  height: 16px;
}
.tc-bar-fill {
  height: 100%;
  transition: width 0.12s ease;
}
.tc-bar-fill.armor {
  background: linear-gradient(90deg, #3b82f6, #60a5fa);
}
.tc-bar-fill.hp {
  background: linear-gradient(90deg, #dc2626, #f97316);
}
.tc-bar-txt {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 800;
  color: #ffffff;
  text-shadow: 0 1px 2px #000;
  font-family: monospace;
}

.q-slot {
  pointer-events: auto;
  cursor: pointer;
}

/* ── 手机横屏动态虚拟摇杆与触控按键 ── */
.touch-zone {
  position: fixed;
  top: 56px;
  bottom: 0;
  pointer-events: auto;
  touch-action: none;
  z-index: 15;
}
.touch-zone-left {
  left: 0;
  width: 44vw;
}
.touch-zone-right {
  right: 0;
  width: 46vw;
}
.touch-stick {
  position: fixed;
  width: 112px;
  height: 112px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 35;
}
.aim-hint-badge {
  position: fixed;
  right: max(46px, env(safe-area-inset-right));
  bottom: max(36px, env(safe-area-inset-bottom));
  width: 68px;
  height: 68px;
  border-radius: 50%;
  border: 1.5px dashed rgba(255, 77, 79, 0.48);
  background: rgba(10, 14, 18, 0.28);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  pointer-events: none;
}
.aim-hint-icon {
  font-size: 20px;
  color: rgba(255, 110, 112, 0.72);
  line-height: 1;
}
.aim-hint-txt {
  font-size: 9px;
  font-weight: 700;
  color: rgba(226, 232, 240, 0.6);
}
.stick-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: rgba(10, 14, 18, 0.48);
  border: 2px solid rgba(175, 192, 212, 0.28);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-bottom: 8px;
  transition: border-color 0.12s, box-shadow 0.12s;
}
.touch-stick.active .stick-ring {
  border-color: rgba(255, 140, 26, 0.72);
}
.touch-stick.sprint .stick-ring {
  border-color: #5ef29d;
  box-shadow: 0 0 16px rgba(94, 242, 157, 0.45);
}
.touch-stick.firing .stick-ring {
  border-color: #ff4d4f;
  box-shadow: 0 0 18px rgba(255, 77, 79, 0.55);
}
.stick-tag {
  font-size: 10px;
  font-weight: 800;
  color: rgba(220, 228, 238, 0.65);
  letter-spacing: 0.06em;
}
.stick-knob {
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: rgba(255, 140, 26, 0.32);
  border: 2px solid #ff9f40;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 18px;
  font-weight: 800;
  pointer-events: none;
}
.touch-stick.firing .stick-knob.aim {
  background: rgba(255, 77, 79, 0.45);
  border-color: #ff6b6b;
}

.touch-action-cluster {
  position: fixed;
  right: max(152px, calc(env(safe-area-inset-right) + 146px));
  bottom: max(22px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: auto;
  z-index: 36;
}
.touch-btn {
  min-width: 72px;
  padding: 9px 12px;
  background: rgba(11, 15, 20, 0.82);
  border: 1px solid rgba(255, 140, 26, 0.48);
  color: #e8eef5;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
  clip-path: polygon(0 0, calc(100% - 7px) 0, 100% 7px, 100% 100%, 0 100%);
  touch-action: manipulation;
}
.touch-btn.ads.active {
  background: rgba(16, 185, 129, 0.28);
  border-color: #39e5b6;
  color: #5ef29d;
}
.touch-btn.interact {
  background: rgba(255, 122, 0, 0.28);
  border-color: #ff9f40;
  color: #ffd089;
  animation: hpPulse 1.1s ease-in-out infinite;
}

/* ── 手机横屏矮屏紧凑适配 ── */
@media (max-height: 640px), (max-width: 1080px), (pointer: coarse) {
  .hud-overlay {
    padding: max(6px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right))
      max(6px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
  }
  /* 左上：ISAC 威胁雷达（手机端再缩一档） */
  .radar-panel {
    top: max(6px, env(safe-area-inset-top));
    left: max(8px, env(safe-area-inset-left));
    padding: 2px 4px 3px;
    border-left-width: 2px;
  }
  .radar-head {
    gap: 4px;
    font-size: 8px;
    letter-spacing: 0.04em;
    margin-bottom: 2px;
  }
  .isac-dot {
    width: 4px;
    height: 4px;
  }
  .threat-count {
    padding: 0 3px;
    font-size: 8px;
  }
  .mm-svg {
    width: 90px;
    height: 60px;
  }
  /* 右上：全屏 / 音效 / 随身物资 */
  .top-right {
    top: max(6px, env(safe-area-inset-top));
    right: max(8px, env(safe-area-inset-right));
  }
  .top-btns {
    gap: 4px;
  }
  .mute-btn,
  .bag-btn {
    padding: 3px 6px;
    font-size: 9px;
    clip-path: polygon(0 0, calc(100% - 5px) 0, 100% 5px, 100% 100%, 0 100%);
  }
  .bag-key {
    display: none;
  }
  /* 中下：血甲耐力 + 武器/技能快捷栏 */
  .bottom-center-hud {
    bottom: max(4px, env(safe-area-inset-bottom));
    gap: 2px;
  }
  .div-vitals {
    width: 158px;
    padding: 3px 5px;
    gap: 2px;
    border-left-width: 2px;
  }
  .vital-line {
    gap: 4px;
  }
  .v-tag {
    width: 22px;
    font-size: 8px;
  }
  .v-num {
    width: 24px;
    font-size: 8px;
  }
  .seg-row {
    gap: 2px;
  }
  .seg-cell {
    height: 5px;
  }
  .seg-cell.hp-cell {
    height: 7px;
  }
  .stm-track {
    height: 3px;
  }
  .quickbar {
    gap: 4px;
  }
  .q-slot {
    gap: 3px;
    padding: 2px 5px;
    font-size: 8px;
  }
  .q-count {
    font-size: 8px;
  }
  .q-key {
    display: none;
  }
  .skill-slot {
    min-width: 52px;
  }
  .ammo-box {
    right: max(10px, env(safe-area-inset-right));
    bottom: max(124px, calc(env(safe-area-inset-bottom) + 116px));
    padding: 4px 8px;
  }
  .w-name,
  .ammo-lv {
    font-size: 10px;
  }
  .ammo-count {
    font-size: 16px;
  }
  .ammo-count .res {
    font-size: 12px;
  }
  .touch-stick {
    width: 98px;
    height: 98px;
  }
  .stick-knob {
    width: 38px;
    height: 38px;
    font-size: 15px;
  }
  .touch-action-cluster {
    right: max(18px, env(safe-area-inset-right));
    bottom: max(118px, calc(env(safe-area-inset-bottom) + 112px));
    display: grid;
    grid-template-columns: repeat(2, auto);
    gap: 6px;
  }
  .touch-btn {
    min-width: 60px;
    padding: 6px 9px;
    font-size: 10px;
  }
  /* 左侧：战斗日志（紧贴缩小后的雷达下方） */
  .combat-log-panel {
    left: max(8px, env(safe-area-inset-left));
    bottom: auto;
    top: max(96px, calc(env(safe-area-inset-top) + 90px));
    width: 126px;
    gap: 2px;
    padding: 3px 5px;
    border-left-width: 2px;
  }
  .cl-head {
    padding-bottom: 2px;
  }
  .cl-title,
  .cl-mini,
  .cl-empty,
  .cl-line {
    font-size: 8px;
  }
  .cl-mini {
    padding: 0 4px;
  }
  .cl-body {
    max-height: 110px;
  }
  .interact-prompt {
    bottom: auto;
    top: max(56px, calc(env(safe-area-inset-top) + 48px));
    font-size: 10px;
    padding: 3px 8px;
  }
  .target-card {
    top: 6px;
    width: min(260px, 42vw);
    padding: 4px 6px;
  }
  .tc-avatar-wrap {
    width: 38px;
    height: 38px;
  }
  .tc-name {
    font-size: 11px;
  }
  .tc-bar-txt {
    font-size: 9px;
  }
}

/* ── 触屏手机 HUD 重排：武器竖排贴状态框右侧 / 子弹居中人物脚下 / 技能圆钮悬于右摇杆上方 ── */
@media (pointer: coarse) {
  /* 快捷栏及武器/技能按钮需接收触摸事件（hud-overlay 默认 pointer-events: none） */
  .q-slot {
    pointer-events: auto;
  }
  /* 快捷栏只保留医疗品，技能移到摇杆上方圆钮 */
  .quickbar .skill-slot {
    display: none;
  }
  /* 药品按钮去掉：改为打开背包后点击使用/装备 */
  .quickbar .med-slot {
    display: none;
  }
  /* 主武器（上）/ 近战（下）竖排在状态框右侧 */
  .weapon-slot {
    position: absolute;
    left: calc(100% + 5px);
    white-space: nowrap;
  }
  .weapon-main {
    top: 0;
  }
  .weapon-knife {
    top: 24px;
  }
  /* 移动端隐藏屏幕中央固定的重复弹药文字，统一使用跟随角色脚下的世界坐标弹药数 */
  .ammo-box {
    display: none;
  }
  .ammo-box .w-name,
  .ammo-box .ammo-lv {
    display: none;
  }
  .ammo-count {
    font-size: 14px;
    font-weight: 800;
  }
  .ammo-count .res {
    font-size: 11px;
  }
  .melee,
  .reloading {
    font-size: 12px;
  }
  /* 技能圆钮：右侧瞄准摇杆正上方 */
  .skill-cluster {
    position: fixed;
    right: calc(max(20px, env(safe-area-inset-right)) + 26px);
    bottom: calc(max(18px, env(safe-area-inset-bottom)) + 106px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    pointer-events: auto;
    z-index: 36;
  }
  .skill-circle {
    width: 46px;
    height: 46px;
    padding: 0;
    border-radius: 50%;
    background: rgba(11, 15, 20, 0.82);
    border: 1.5px solid rgba(56, 189, 248, 0.55);
    color: #dce4ee;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0;
    font-family: inherit;
    cursor: pointer;
    touch-action: manipulation;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
  }
  .skill-circle .sc-name {
    font-size: 7px;
    font-weight: 800;
    line-height: 1.15;
    letter-spacing: -0.02em;
    white-space: nowrap;
  }
  .skill-circle .q-count {
    font-size: 7px;
    line-height: 1.15;
  }
  .ult-circle {
    border-color: rgba(255, 140, 26, 0.6);
  }
  .skill-circle.skill-active {
    border-color: #2ecc71;
    background: rgba(46, 204, 113, 0.2);
    box-shadow: 0 0 12px rgba(46, 204, 113, 0.45);
  }
  .skill-circle.ult-active {
    border-color: #ff4d4f;
    background: rgba(255, 77, 79, 0.24);
    box-shadow: 0 0 14px rgba(255, 77, 79, 0.55);
  }
  .skill-circle.skill-cd {
    opacity: 0.6;
  }
}
</style>
