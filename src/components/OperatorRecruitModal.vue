<script setup lang="ts">
import { computed, ref } from 'vue';
import { RAID_COMBAT_CONFIG, RARITY_CONFIG } from '@/config/gameConfig';
import {
  GENZI_OPERATOR_CONFIG,
  getGenziEffectiveStats,
  MAX_OPERATOR_SKILL_LEVEL,
  type OperatorSkillSlot,
} from '@/config/operatorConfig';
import { useGameStore } from '@/core/gameStore';
import { getItemDef } from '@/data/items';
import { OPERATOR_CATALOG, type OperatorDef } from '@/data/operators';

const props = defineProps<{ embedded?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const store = useGameStore();

const previewId = ref<string>(store.selectedOperatorId || 'default');
const previewOp = computed<OperatorDef>(
  () => OPERATOR_CATALOG.find((o) => o.id === previewId.value) ?? OPERATOR_CATALOG[0]
);
const upgradeToast = ref<{ text: string; ok: boolean } | null>(null);
const confirmSkillSlot = ref<OperatorSkillSlot | null>(null);

const genziLevels = computed(() => store.getOperatorSkillLevels('genzi'));
const genziStats = computed(() => getGenziEffectiveStats(genziLevels.value));

function isUnlocked(op: OperatorDef): boolean {
  return Boolean(op.isDefault || store.unlockedOperators.includes(op.id));
}

function isSelected(op: OperatorDef): boolean {
  return store.selectedOperatorId === op.id;
}

function handleAction(op: OperatorDef): void {
  if (!isUnlocked(op)) {
    store.recruitOperator(op.id);
    return;
  }
  store.selectOperator(op.id);
}

function getSkillLevel(slot: OperatorSkillSlot): number {
  return genziLevels.value[slot];
}

function getNextStep(slot: OperatorSkillSlot) {
  const lv = getSkillLevel(slot);
  if (lv >= MAX_OPERATOR_SKILL_LEVEL) return null;
  if (slot === 'passive') return GENZI_OPERATOR_CONFIG.passiveUpgrades[lv] ?? null;
  if (slot === 'tactical') return GENZI_OPERATOR_CONFIG.tacticalUpgrades[lv] ?? null;
  return GENZI_OPERATOR_CONFIG.ultimateUpgrades[lv] ?? null;
}

function getMaterialMeta(defId: string) {
  const def = getItemDef(defId);
  const color = RARITY_CONFIG[def.rarity]?.color ?? '#d8dee6';
  const owned = store.countMaterialInStash(defId);
  return { name: def.shortName, color, owned };
}

function canUpgradeSkill(slot: OperatorSkillSlot): boolean {
  if (!isUnlocked(previewOp.value) || previewOp.value.id !== 'genzi') return false;
  const step = getNextStep(slot);
  if (!step) return false;
  if (store.roubles < step.goldCost) return false;
  return step.materials.every((m) => store.countMaterialInStash(m.defId) >= m.count);
}

function openUpgradeModal(slot: OperatorSkillSlot): void {
  if (previewOp.value.id !== 'genzi' || !getNextStep(slot)) return;
  confirmSkillSlot.value = slot;
}

function confirmUpgradeSkill(): void {
  if (!confirmSkillSlot.value) return;
  const slot = confirmSkillSlot.value;
  const res = store.upgradeOperatorSkill(previewOp.value.id, slot);
  upgradeToast.value = { text: res.msg, ok: res.ok };
  if (res.ok) {
    confirmSkillSlot.value = null;
  }
  setTimeout(() => {
    if (upgradeToast.value?.text === res.msg) upgradeToast.value = null;
  }, 2400);
}

function getSkillName(slot: OperatorSkillSlot): string {
  if (slot === 'passive') return previewOp.value.passive?.name ?? '';
  if (slot === 'tactical') return previewOp.value.tactical?.name ?? '';
  return previewOp.value.ultimate?.name ?? '';
}

function getNextLevelDesc(slot: OperatorSkillSlot): string {
  const step = getNextStep(slot);
  if (!step) return '已达满级';
  if (slot === 'passive') {
    const p = step as (typeof GENZI_OPERATOR_CONFIG.passiveUpgrades)[number];
    return `静止 ${(p.idleDelayMs / 1000).toFixed(1)}s 后，每 ${(p.healIntervalMs / 1000).toFixed(1)}s 回复 ${p.healAmount} HP，上限 ${Math.round(p.hpCapRatio * 100)}%`;
  }
  if (slot === 'tactical') {
    const t = step as (typeof GENZI_OPERATOR_CONFIG.tacticalUpgrades)[number];
    return `移速 +${Math.round(t.speedBonus * 100)}%，持续 ${(t.durationMs / 1000).toFixed(1)}s，CD ${(t.cooldownMs / 1000).toFixed(0)}s`;
  }
  const u = step as (typeof GENZI_OPERATOR_CONFIG.ultimateUpgrades)[number];
  return `持续 ${(u.durationMs / 1000).toFixed(0)}s，CD ${(u.cooldownMs / 1000).toFixed(0)}s，强制 ${u.ammoTier} 级弹`;
}

function getSkillDesc(slot: OperatorSkillSlot): string {
  const s = genziStats.value;
  if (slot === 'passive') {
    return `站立不动 ${(s.passiveIdleDelayMs / 1000).toFixed(1)}s 后，每 ${(s.passiveHealIntervalMs / 1000).toFixed(1)}s 回复 ${s.passiveHealAmount} 点生命，恢复至 ${Math.round(s.passiveHpCapRatio * 100)}% 停下（受击或移动中断）。`;
  }
  if (slot === 'tactical') {
    return `移动速度 +${Math.round(s.tacticalSpeedBonus * 100)}%，持续 ${(s.tacticalDurationMs / 1000).toFixed(1)}s。`;
  }
  return `持续 ${(s.ultimateDurationMs / 1000).toFixed(0)}s：无限射击不消耗弹匣与备弹（强制 ${s.ultimateAmmoTier} 级弹）。`;
}

function getSkillCdLabel(slot: OperatorSkillSlot): string {
  const s = genziStats.value;
  if (slot === 'tactical') return `CD ${(s.tacticalCooldownMs / 1000).toFixed(0)}s`;
  if (slot === 'ultimate') return `CD ${(s.ultimateCooldownMs / 1000).toFixed(0)}s`;
  return '';
}
</script>

<template>
  <div
    :class="props.embedded ? 'recruit-embedded-root' : 'recruit-backdrop'"
    @click.self="!props.embedded && emit('close')"
  >
    <div class="recruit-panel" :class="{ embedded: props.embedded }">
      <header class="recruit-header">
        <div>
          <h2>异世界人物专精 // OTHERWORLD PERSONA</h2>
          <p class="sub">将异世界人物的技能与被动附体在自己身上，切换专精保留你在「换装柜」搭配的外观；不同世界可解锁更多人物。</p>
        </div>
        <div v-if="!props.embedded" class="header-right">
          <span class="gold-pill">{{ store.roubles.toLocaleString() }}</span>
          <button type="button" class="close-btn" @click="emit('close')">关闭</button>
        </div>
      </header>

      <!-- 上排：角色头像选择栏 -->
      <div class="avatar-strip">
        <button
          v-for="op in OPERATOR_CATALOG"
          :key="op.id"
          type="button"
          class="avatar-tab"
          :class="{
            previewing: previewId === op.id,
            active: isSelected(op),
            locked: !isUnlocked(op),
          }"
          @click="previewId = op.id"
        >
          <div class="tab-img-box">
            <img :src="op.avatarSrc" :alt="op.name" class="tab-img pixel-art" />
            <span v-if="isSelected(op)" class="dot-active" title="附体中"></span>
            <span v-else-if="!isUnlocked(op)" class="lock-tag">未解锁</span>
          </div>
          <span class="tab-name">{{ op.name }}</span>
        </button>
      </div>

      <!-- 下方：当前选中干员的状态栏（左：基础属性 | 右：技能介绍与五段升级） -->
      <div class="detail-panel">
        <div class="detail-left">
          <div class="op-hero">
            <div class="hero-avatar-box">
              <img :src="previewOp.avatarSrc" :alt="previewOp.name" class="hero-avatar pixel-art" />
            </div>
            <div class="hero-meta">
              <div class="op-name-row">
                <span class="op-name">{{ previewOp.name }}</span>
                <span v-if="isSelected(previewOp)" class="badge active">附体中</span>
                <span v-else-if="isUnlocked(previewOp)" class="badge owned">已解锁</span>
                <span v-else class="badge cost">{{ previewOp.recruitCost.toLocaleString() }}</span>
              </div>
              <div class="op-title">{{ previewOp.title }}</div>
            </div>
          </div>

          <div class="stat-list">
            <div class="stat-row">
              <span class="st-lbl">默认移动速度</span>
              <span class="st-val">{{ (RAID_COMBAT_CONFIG.walkSpeed / RAID_COMBAT_CONFIG.pxPerMeter).toFixed(2) }} m/s</span>
            </div>
            <div class="stat-row">
              <span class="st-lbl">冲刺移动速度</span>
              <span class="st-val">{{ (RAID_COMBAT_CONFIG.sprintSpeed / RAID_COMBAT_CONFIG.pxPerMeter).toFixed(2) }} m/s</span>
            </div>
            <div class="stat-row">
              <span class="st-lbl">最大血量 (HP)</span>
              <span class="st-val hp">{{ RAID_COMBAT_CONFIG.playerMaxHp }}</span>
            </div>
            <div class="stat-row">
              <span class="st-lbl">最大体力 (STM)</span>
              <span class="st-val stm">{{ RAID_COMBAT_CONFIG.playerMaxStamina }}</span>
            </div>
          </div>

          <button
            type="button"
            class="op-action-btn"
            :class="{
              selected: isSelected(previewOp),
              recruit: !isUnlocked(previewOp),
            }"
            :disabled="isSelected(previewOp) || (!isUnlocked(previewOp) && store.roubles < previewOp.recruitCost)"
            @click="handleAction(previewOp)"
          >
            <template v-if="isSelected(previewOp)">当前附体专精</template>
            <template v-else-if="isUnlocked(previewOp)">切换附体</template>
            <template v-else-if="store.roubles < previewOp.recruitCost">
              金币不足（需要 {{ previewOp.recruitCost.toLocaleString() }}）
            </template>
            <template v-else>
              解锁专精（{{ previewOp.recruitCost.toLocaleString() }}）
            </template>
          </button>
        </div>

        <div class="detail-right">
          <div class="panel-sec-head">
            <span class="panel-sec-title">技能介绍 & 升级 // SKILLS</span>
            <span v-if="upgradeToast" class="up-toast" :class="{ ok: upgradeToast.ok }">
              {{ upgradeToast.text }}
            </span>
          </div>

          <div v-if="previewOp.id === 'genzi'" class="skill-list">
            <div
              v-for="slot in (['passive', 'tactical', 'ultimate'] as const)"
              :key="slot"
              class="skill-item"
            >
              <div class="skill-top-row">
                <span class="s-tag" :class="slot">
                  {{ slot === 'passive' ? '被动' : slot === 'tactical' ? 'F' : 'G' }}
                </span>
                <div class="s-body">
                  <strong>
                    {{ slot === 'passive' ? previewOp.passive?.name : slot === 'tactical' ? previewOp.tactical?.name : previewOp.ultimate?.name }}
                  </strong>
                  <span v-if="getSkillCdLabel(slot)" class="s-cd">{{ getSkillCdLabel(slot) }}</span>
                  <p>{{ getSkillDesc(slot) }}</p>
                </div>
              </div>

              <!-- 技能下方：5 段进度条 + 右侧升级按钮 -->
              <div class="skill-up-row">
                <div class="seg-wrap">
                  <div class="seg-bar">
                    <span
                      v-for="n in MAX_OPERATOR_SKILL_LEVEL"
                      :key="n"
                      class="seg-block"
                      :class="[slot, { filled: n <= getSkillLevel(slot) }]"
                    ></span>
                  </div>
                  <span class="seg-lv">{{ getSkillLevel(slot) }}/{{ MAX_OPERATOR_SKILL_LEVEL }}</span>
                </div>

                <button
                  v-if="getNextStep(slot)"
                  type="button"
                  class="skill-up-btn"
                  @click="openUpgradeModal(slot)"
                >
                  升级
                </button>
                <span v-else class="skill-max-badge">MAX</span>
              </div>
            </div>
          </div>

          <div v-else class="no-skill">
            基础通用干员，无专属技能（免费出战）。
          </div>
        </div>
      </div>
    </div>

    <!-- 点击「升级」后弹出的材料提交弹窗 -->
    <div
      v-if="confirmSkillSlot && getNextStep(confirmSkillSlot)"
      class="up-modal-backdrop"
      @click.self="confirmSkillSlot = null"
    >
      <div class="up-modal">
        <header class="up-modal-head">
          <h3>技能升级 // {{ getSkillName(confirmSkillSlot) }}</h3>
          <span class="up-lv-jump">
            Lv.{{ getSkillLevel(confirmSkillSlot) }} → Lv.{{ getSkillLevel(confirmSkillSlot) + 1 }}
          </span>
        </header>

        <div class="up-preview-box">
          <div class="up-pv-lbl">升级后效果</div>
          <div class="up-pv-val">{{ getNextLevelDesc(confirmSkillSlot) }}</div>
        </div>

        <div class="up-cost-box">
          <div class="up-pv-lbl">需提交金币与素材</div>
          <div class="cost-row modal-costs">
            <span
              class="cost-gold"
              :class="{ short: store.roubles < (getNextStep(confirmSkillSlot)?.goldCost ?? 0) }"
            >
              {{ getNextStep(confirmSkillSlot)?.goldCost.toLocaleString() }}
            </span>
            <span
              v-for="m in getNextStep(confirmSkillSlot)?.materials"
              :key="m.defId"
              class="cost-mat"
              :class="{ short: getMaterialMeta(m.defId).owned < m.count }"
              :style="{
                color: getMaterialMeta(m.defId).color,
                borderColor: getMaterialMeta(m.defId).color,
              }"
            >
              {{ getMaterialMeta(m.defId).name }} {{ getMaterialMeta(m.defId).owned }}/{{ m.count }}
            </span>
          </div>
        </div>

        <div class="up-modal-actions">
          <button type="button" class="close-btn" @click="confirmSkillSlot = null">取消</button>
          <button
            type="button"
            class="skill-up-btn submit"
            :disabled="!canUpgradeSkill(confirmSkillSlot)"
            @click="confirmUpgradeSkill"
          >
            {{ !isUnlocked(previewOp) ? '请先招募干员' : canUpgradeSkill(confirmSkillSlot) ? '确认提交升级' : '金币或素材不足' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.recruit-backdrop {
  position: fixed;
  inset: 0;
  padding: clamp(8px, 1.5vh, 16px);
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(6, 10, 14, 0.78);
  backdrop-filter: blur(4px);
}
.recruit-panel {
  width: min(880px, 96vw);
  max-height: calc(100dvh - 16px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #10161d;
  border: 1px solid rgba(255, 140, 26, 0.45);
  border-radius: 10px;
  padding: 14px 18px;
  color: #e6eef5;
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.6);
}
.recruit-embedded-root {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.recruit-panel.embedded {
  width: 100%;
  height: 100%;
  max-height: none;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border: none;
  border-radius: 0;
  box-shadow: none;
  background: transparent;
  padding: 2px;
}
.recruit-header {
  flex-shrink: 0;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 8px;
}
.recruit-header h2 {
  margin: 0 0 4px;
  font-size: 18px;
  color: #ff9f40;
}
.sub {
  margin: 0;
  font-size: 12px;
  color: #8fa0b2;
}
.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.gold-pill {
  padding: 5px 10px;
  background: rgba(243, 198, 79, 0.14);
  border: 1px solid rgba(243, 198, 79, 0.45);
  border-radius: 6px;
  color: #f3c64f;
  font-family: monospace;
  font-size: 13px;
}
.close-btn {
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.06);
  color: #dce6f0;
  cursor: pointer;
}
.close-btn:hover {
  background: rgba(255, 255, 255, 0.14);
}
.avatar-strip {
  flex-shrink: 0;
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding-bottom: 8px;
  margin-bottom: 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.avatar-tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 6px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: #161e28;
  color: #c8d4e0;
  cursor: pointer;
  min-width: 76px;
}
.avatar-tab.previewing {
  border-color: #ff9f40;
  background: rgba(255, 159, 64, 0.12);
  color: #fff;
}
.avatar-tab.active {
  box-shadow: 0 0 0 1px rgba(46, 204, 113, 0.5);
}
.tab-img-box {
  position: relative;
  width: 50px;
  height: 50px;
  border-radius: 6px;
  overflow: hidden;
  background: #0d1218;
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.tab-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  image-rendering: pixelated;
}
.dot-active {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #2ecc71;
  border: 1px solid #0d1218;
}
.lock-tag {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  text-align: center;
  font-size: 9px;
  background: rgba(0, 0, 0, 0.72);
  color: #f3c64f;
  padding: 1px 0;
}
.tab-name {
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.detail-panel {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 12px;
  overflow: hidden;
}
@media (max-width: 740px) {
  .detail-panel {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }
}
.detail-left,
.detail-right {
  min-height: 0;
  overflow-y: auto;
  background: #161e28;
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.op-hero {
  display: flex;
  align-items: center;
  gap: 12px;
}
.hero-avatar-box {
  width: 68px;
  height: 68px;
  border-radius: 8px;
  overflow: hidden;
  background: #0d1218;
  border: 1px solid rgba(255, 255, 255, 0.14);
  flex-shrink: 0;
}
.hero-avatar {
  width: 100%;
  height: 100%;
  object-fit: cover;
  image-rendering: pixelated;
}
.op-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.op-name {
  font-size: 18px;
  font-weight: 700;
}
.op-title {
  font-size: 12px;
  color: #8fa0b2;
  margin-top: 3px;
}
.badge {
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
}
.badge.active {
  background: rgba(46, 204, 113, 0.18);
  color: #5ef29d;
  border: 1px solid rgba(46, 204, 113, 0.45);
}
.badge.owned {
  background: rgba(56, 189, 248, 0.15);
  color: #7dd3fc;
  border: 1px solid rgba(56, 189, 248, 0.4);
}
.badge.cost {
  background: rgba(243, 198, 79, 0.16);
  color: #f3c64f;
  border: 1px solid rgba(243, 198, 79, 0.45);
}
.stat-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  flex: 1;
}
.stat-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 7px 10px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.22);
  font-size: 12px;
}
.st-lbl { color: #9aaabb; }
.st-val { font-family: monospace; font-weight: 700; color: #e6eef5; }
.st-val.hp { color: #ff8c8e; }
.st-val.stm { color: #5ef29d; }
.panel-sec-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.panel-sec-title {
  font-size: 12px;
  font-weight: 700;
  color: #ff9f40;
  letter-spacing: 0.4px;
}
.up-toast {
  font-size: 11px;
  color: #ff8c8e;
}
.up-toast.ok {
  color: #5ef29d;
}
.skill-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  flex: 1;
}
.skill-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: rgba(0, 0, 0, 0.24);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 6px;
  padding: 7px 10px;
}
.skill-top-row {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}
.s-tag {
  flex-shrink: 0;
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 700;
  font-family: monospace;
}
.s-tag.passive { background: rgba(46, 204, 113, 0.18); color: #5ef29d; }
.s-tag.tactical { background: rgba(56, 189, 248, 0.2); color: #7dd3fc; }
.s-tag.ultimate { background: rgba(255, 107, 107, 0.2); color: #ff9f40; }
.s-body {
  font-size: 12px;
  line-height: 1.42;
}
.s-body strong { color: #f1f5f9; margin-right: 6px; }
.s-cd { font-size: 11px; color: #94a3b8; font-family: monospace; }
.s-body p { margin: 2px 0 0; color: #a9b8c8; }

.skill-up-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.seg-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
}
.seg-bar {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 5px;
  flex: 1;
}
.seg-block {
  height: 9px;
  border-radius: 2px;
  background: #232d3a;
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.seg-block.passive.filled {
  background: #2ecc71;
  border-color: #6df5b2;
  box-shadow: 0 0 6px rgba(46, 204, 113, 0.45);
}
.seg-block.tactical.filled {
  background: #38bdf8;
  border-color: #7dd3fc;
  box-shadow: 0 0 6px rgba(56, 189, 248, 0.45);
}
.seg-block.ultimate.filled {
  background: #ff8c1a;
  border-color: #ffc078;
  box-shadow: 0 0 6px rgba(255, 140, 26, 0.45);
}
.seg-lv {
  font-family: monospace;
  font-size: 11px;
  color: #cbd5e1;
  min-width: 28px;
  text-align: right;
}
.skill-up-btn {
  padding: 4px 12px;
  border-radius: 4px;
  border: 1px solid rgba(243, 198, 79, 0.6);
  background: rgba(243, 198, 79, 0.2);
  color: #f3c64f;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
.skill-up-btn:hover:not(:disabled) {
  background: rgba(243, 198, 79, 0.34);
}
.skill-up-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.skill-max-badge {
  padding: 3px 9px;
  border-radius: 4px;
  background: rgba(46, 204, 113, 0.16);
  border: 1px solid rgba(46, 204, 113, 0.45);
  color: #5ef29d;
  font-size: 11px;
  font-weight: 700;
  font-family: monospace;
}
.cost-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.cost-gold {
  font-size: 11px;
  font-family: monospace;
  color: #f3c64f;
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(243, 198, 79, 0.12);
  border: 1px solid rgba(243, 198, 79, 0.35);
}
.cost-gold.short {
  color: #ff8c8e;
  border-color: rgba(255, 77, 79, 0.45);
  background: rgba(255, 77, 79, 0.1);
}
.cost-mat {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid;
}
.cost-mat.short {
  opacity: 0.72;
}
.no-skill {
  padding: 28px 12px;
  text-align: center;
  font-size: 12px;
  color: #7a8b9d;
  background: rgba(0, 0, 0, 0.16);
  border-radius: 6px;
}
.op-action-btn {
  width: 100%;
  padding: 9px 12px;
  border-radius: 6px;
  border: 1px solid rgba(56, 189, 248, 0.45);
  background: rgba(56, 189, 248, 0.16);
  color: #bae6fd;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.op-action-btn:hover:not(:disabled) {
  background: rgba(56, 189, 248, 0.28);
}
.op-action-btn.recruit {
  border-color: rgba(243, 198, 79, 0.6);
  background: rgba(243, 198, 79, 0.2);
  color: #f3c64f;
}
.op-action-btn.recruit:hover:not(:disabled) {
  background: rgba(243, 198, 79, 0.32);
}
.op-action-btn.selected {
  border-color: rgba(46, 204, 113, 0.45);
  background: rgba(46, 204, 113, 0.14);
  color: #6df5b2;
}
.op-action-btn:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

/* 技能升级确认提交弹窗 */
.up-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(4, 7, 11, 0.72);
  backdrop-filter: blur(2px);
}
.up-modal {
  width: min(440px, 92vw);
  max-height: calc(100dvh - 20px);
  overflow-y: auto;
  background: #121922;
  border: 1px solid rgba(255, 140, 26, 0.55);
  border-radius: 10px;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
}
.up-modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}
.up-modal-head h3 {
  margin: 0;
  font-size: 16px;
  color: #ff9f40;
}
.up-lv-jump {
  font-family: monospace;
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(46, 204, 113, 0.16);
  border: 1px solid rgba(46, 204, 113, 0.45);
  color: #5ef29d;
}
.up-preview-box,
.up-cost-box {
  background: rgba(0, 0, 0, 0.25);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 6px;
  padding: 10px 12px;
}
.up-pv-lbl {
  font-size: 11px;
  color: #8fa0b2;
  margin-bottom: 6px;
}
.up-pv-val {
  font-size: 13px;
  color: #e6eef5;
  line-height: 1.45;
}
.modal-costs {
  gap: 8px;
}
.up-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
.skill-up-btn.submit {
  padding: 6px 16px;
  font-size: 12px;
}
</style>
