<script setup lang="ts">
import { computed } from 'vue';
import { useAuthStore } from '@/core/authStore';
import { useMultiplayerStore } from '@/core/multiplayerStore';
import { getItemDef } from '@/data/items';
import { getOperatorDef } from '@/data/operators';
import type { EquipmentLoadout } from '@/data/types';

const auth = useAuthStore();
const mp = useMultiplayerStore();

const GEAR_OVERLAY_SRC: Record<string, string> = {
  rig_helmet_lv1: '/assets/gear/rig_helmet_lv1.png',
  rig_helmet_lv2: '/assets/gear/rig_helmet_lv2.png',
  rig_helmet_lv3: '/assets/gear/rig_helmet_lv3.png',
  rig_helmet_lv4: '/assets/gear/rig_helmet_lv4.png',
  rig_helmet_lv5: '/assets/gear/rig_helmet_lv5.png',
  rig_helmet_lv6: '/assets/gear/rig_helmet_lv6.png',
  rig_armor_lv1: '/assets/gear/rig_armor_lv1.png',
  rig_armor_lv2: '/assets/gear/rig_armor_lv2.png',
  rig_armor_lv3: '/assets/gear/rig_armor_lv3.png',
  rig_armor_lv4: '/assets/gear/rig_armor_lv4.png',
  rig_armor_lv5: '/assets/gear/rig_armor_lv5.png',
  rig_armor_lv6: '/assets/gear/rig_armor_lv6.png',
  gear_bag_tactical: '/assets/gear/bag_tactical.png',
  gear_bag_heavy: '/assets/gear/bag_heavy.png',
};

function getEquipDef(id: string | null | undefined) {
  return id ? getItemDef(id) : null;
}

function getWeaponStyle(loadout: EquipmentLoadout | null) {
  const def = getEquipDef(loadout?.weapon);
  if (!def?.rigVisual) return {};
  const scale = def.rigVisual.scale ?? 0.42;
  const size = Math.round(96 * scale);
  const isCompact = scale <= 0.3;
  const offsetX = isCompact ? 20 : 6;
  const offsetY = isCompact ? 2 : 5;
  return {
    left: `${Math.round(48 - size / 2 + offsetX)}px`,
    top: `${Math.round(48 - size / 2 + offsetY)}px`,
    width: `${size}px`,
    height: `${size}px`,
  };
}

const squadMembers = computed(() => mp.currentRoom?.members ?? []);
</script>

<template>
  <div class="squad-panel">
    <div v-if="mp.errorMsg" class="err-bar">{{ mp.errorMsg }}</div>

    <!-- Incoming Invites -->
    <div v-if="mp.incomingInvites.length > 0" class="invites-box">
      <div v-for="inv in mp.incomingInvites" :key="inv.squadCode" class="invite-row">
        <span><strong>{{ inv.fromUsername }}</strong> 邀请你加入小队 [{{ inv.squadCode }}]</span>
        <div class="inv-btns">
          <button type="button" class="btn accept" @click="mp.acceptInvite(inv.squadCode)">接受</button>
          <button type="button" class="btn danger" @click="mp.declineInvite(inv.squadCode, inv.fromUserId)">拒绝</button>
        </div>
      </div>
    </div>

    <!-- Top Module: Online Players -->
    <section class="sq-section online-sec">
      <div class="sec-head">
        <h3>在线特勤（{{ mp.otherOnlinePlayers.length }} 人在线）</h3>
        <button type="button" class="mini-btn" @click="mp.refreshOnlinePlayers()">↻ 刷新</button>
      </div>

      <div class="online-list">
        <div v-if="mp.otherOnlinePlayers.length === 0" class="empty-tip">
          当前暂无其他在线玩家（可再开一个窗口登录其他账号测试组队）
        </div>
        <div v-for="p in mp.otherOnlinePlayers" :key="p.userId" class="online-row">
          <div class="p-info">
            <span class="p-dot" :class="{ busy: p.inRaid }"></span>
            <span class="p-name">{{ p.username }}</span>
            <span class="p-state">
              {{ p.inRaid ? '战局中' : p.inSquad ? '已组队' : '大厅空闲' }}
            </span>
          </div>
          <button
            type="button"
            class="btn invite-btn"
            :disabled="p.inRaid || (mp.currentRoom?.members.some((m) => m.userId === p.userId) ?? false)"
            @click="mp.invitePlayer(p.userId)"
          >
            {{ mp.currentRoom?.members.some((m) => m.userId === p.userId) ? '已在队中' : '+ 邀请组队' }}
          </button>
        </div>
      </div>
    </section>

    <!-- Bottom Module: Current Squad (Up to 4 players with live loadout) -->
    <section class="sq-section squad-sec">
      <div class="sec-head">
        <h3>
          当前小队（{{ squadMembers.length }} / 4）
          <span v-if="mp.currentRoom" class="code-tag">队号 {{ mp.currentRoom.code }}</span>
        </h3>
        <div class="head-btns">
          <button
            v-if="mp.currentRoom && !mp.isHost"
            type="button"
            class="btn"
            :class="{ accept: !mp.selfMember?.ready }"
            @click="mp.toggleReady()"
          >
            {{ mp.selfMember?.ready ? '取消准备' : '✓ 准备就绪' }}
          </button>
          <button
            v-if="mp.currentRoom"
            type="button"
            class="btn danger"
            @click="mp.leaveRoom()"
          >
            离开小队
          </button>
        </div>
      </div>

      <div v-if="!mp.currentRoom" class="empty-tip squad-empty">
        暂未组队：点击上方在线玩家的「邀请组队」，或等待好友邀请。未组队时点击左侧「DEPLOY」将直接单人出击。
      </div>

      <div v-else class="squad-grid">
        <div
          v-for="m in squadMembers"
          :key="m.userId"
          class="mate-card"
          :class="{ me: m.userId === auth.user?.id }"
        >
          <div class="mc-head">
            <span class="mc-name">
              {{ m.userId === mp.currentRoom.hostId ? '' : '' }}{{ m.username }}
            </span>
            <span class="mc-badge" :class="{ ready: m.ready || m.userId === mp.currentRoom.hostId }">
              {{ m.userId === mp.currentRoom.hostId ? '队长' : m.ready ? '已准备' : '未准备' }}
            </span>
            <button
              v-if="mp.isHost && m.userId !== auth.user?.id"
              type="button"
              class="kick-btn"
              title="移出小队"
              @click="mp.kickMember(m.userId)"
            >
              ✕
            </button>
          </div>

          <div class="mc-body">
            <!-- Mini Paper Doll -->
            <div class="mc-doll-box">
              <div class="paper-doll">
                <img
                  v-if="getEquipDef(m.loadout?.backpack)?.rigVisual"
                  :src="GEAR_OVERLAY_SRC[getEquipDef(m.loadout?.backpack)!.rigVisual!.textureKey]"
                  class="doll-bag pixel-art"
                />
                <div
                  class="doll-base pixel-art"
                  :style="{
                    backgroundImage: `url(${getOperatorDef(m.operatorId).standSrc ?? getOperatorDef(m.operatorId).sheetSrc})`,
                    backgroundSize: getOperatorDef(m.operatorId).standSrc ? 'contain' : '384px 96px',
                    backgroundRepeat: 'no-repeat',
                    backgroundPosition: 'center center',
                  }"
                ></div>
                <img
                  v-if="getEquipDef(m.loadout?.body)?.rigVisual"
                  :src="GEAR_OVERLAY_SRC[getEquipDef(m.loadout?.body)!.rigVisual!.textureKey]"
                  class="doll-layer pixel-art"
                />
                <img
                  v-if="getEquipDef(m.loadout?.head)?.rigVisual"
                  :src="GEAR_OVERLAY_SRC[getEquipDef(m.loadout?.head)!.rigVisual!.textureKey]"
                  class="doll-layer doll-head pixel-art"
                />
                <img
                  :src="getEquipDef(m.loadout?.weapon)?.icon ?? '/assets/weapons/weapon_knife.png'"
                  class="doll-weapon pixel-art"
                  :class="{ 'is-knife': !m.loadout?.weapon }"
                  :style="m.loadout?.weapon ? getWeaponStyle(m.loadout) : undefined"
                />
              </div>
              <span class="mc-op">{{ getOperatorDef(m.operatorId).name }}</span>
            </div>

            <!-- 4 Equip Slots -->
            <div class="mc-slots">
              <div class="ms-row">
                <span class="ms-lbl">头盔</span>
                <span class="ms-val">{{ getEquipDef(m.loadout?.head)?.shortName ?? '无' }}</span>
              </div>
              <div class="ms-row">
                <span class="ms-lbl">护甲</span>
                <span class="ms-val">{{ getEquipDef(m.loadout?.body)?.shortName ?? '无' }}</span>
              </div>
              <div class="ms-row">
                <span class="ms-lbl">背包</span>
                <span class="ms-val">{{ getEquipDef(m.loadout?.backpack)?.shortName ?? '无' }}</span>
              </div>
              <div class="ms-row">
                <span class="ms-lbl">武器</span>
                <span class="ms-val">{{ getEquipDef(m.loadout?.weapon)?.shortName ?? '战术匕首' }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.squad-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.err-bar {
  padding: 5px 8px;
  background: rgba(255, 59, 48, 0.16);
  border: 1px solid rgba(255, 59, 48, 0.5);
  color: #ff8e88;
  font-size: 11px;
}
.invites-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.invite-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  background: rgba(255, 140, 26, 0.16);
  border: 1px solid #ff8c1a;
  font-size: 12px;
}
.inv-btns,
.head-btns {
  display: flex;
  gap: 6px;
}
.sq-section {
  background: rgba(9, 12, 16, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.18);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
}
.online-sec {
  flex: 0 0 auto;
  max-height: 36%;
}
.squad-sec {
  flex: 1;
  min-height: 0;
}
.sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.sec-head h3 {
  margin: 0;
  font-size: 13px;
  color: #ff9f40;
  display: flex;
  align-items: center;
  gap: 8px;
}
.code-tag {
  font-family: monospace;
  font-size: 11px;
  padding: 1px 6px;
  background: rgba(243, 198, 79, 0.15);
  border: 1px solid rgba(243, 198, 79, 0.45);
  color: #f3c64f;
}
.online-list {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.online-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 8px;
  background: rgba(16, 22, 29, 0.92);
  border: 1px solid #263240;
}
.p-info {
  display: flex;
  align-items: center;
  gap: 7px;
}
.p-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #2ecc71;
}
.p-dot.busy {
  background: #f59e0b;
}
.p-name {
  font-size: 12px;
  font-weight: 700;
}
.p-state {
  font-size: 10px;
  color: #8c9bae;
}
.empty-tip {
  padding: 12px;
  text-align: center;
  font-size: 12px;
  color: #7c8d9e;
}
.squad-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}
.squad-grid {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  align-content: start;
}
.mate-card {
  background: rgba(15, 20, 27, 0.94);
  border: 1px solid #2a3645;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.mate-card.me {
  border-color: rgba(76, 201, 240, 0.55);
}
.mc-head {
  display: flex;
  align-items: center;
  gap: 6px;
  border-bottom: 1px solid #202934;
  padding-bottom: 4px;
}
.mc-name {
  font-size: 12px;
  font-weight: 800;
  color: #e8eef5;
}
.mc-badge {
  margin-left: auto;
  font-size: 10px;
  padding: 1px 6px;
  background: rgba(148, 163, 184, 0.16);
  color: #94a3b8;
}
.mc-badge.ready {
  background: rgba(46, 204, 113, 0.18);
  color: #5ef29d;
}
.kick-btn {
  background: none;
  border: 1px solid rgba(255, 59, 48, 0.45);
  color: #ff7e77;
  font-size: 10px;
  padding: 0 4px;
  cursor: pointer;
}
.mc-body {
  display: flex;
  gap: 8px;
  align-items: center;
}
.mc-doll-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  width: 84px;
  flex-shrink: 0;
  background: radial-gradient(circle, #1f1b17 0%, #0d1014 82%);
  border: 1px solid rgba(255, 122, 0, 0.25);
  padding: 4px;
}
.paper-doll {
  position: relative;
  width: 96px;
  height: 96px;
  transform: scale(0.72);
  margin: -12px 0;
  pointer-events: none;
}
.doll-bag { position: absolute; left: 12px; top: 28px; width: 42px; height: 42px; }
.doll-base {
  position: absolute;
  inset: 0;
  background-position: 0 0;
  background-size: 384px 96px;
}
.doll-layer { position: absolute; inset: 0; width: 96px; height: 96px; }
.doll-head { transform: scale(0.68, 0.72); transform-origin: 50% 14%; }
.doll-weapon { position: absolute; left: 28px; top: 28px; width: 48px; height: 48px; transform: rotate(8deg); }
.doll-weapon.is-knife { left: 48px; top: 40px; width: 24px; height: 24px; transform: rotate(-18deg); }
.mc-op {
  font-size: 10px;
  color: #ff9f40;
  font-weight: 700;
}
.mc-slots {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.ms-row {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  padding: 2px 6px;
  background: rgba(10, 14, 19, 0.9);
  border: 1px solid #222c38;
  font-size: 10px;
}
.ms-lbl { color: #7f8f9f; }
.ms-val {
  color: #dce4ee;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.btn,
.mini-btn {
  padding: 4px 9px;
  background: #1a232e;
  border: 1px solid #36475a;
  color: #dce4ee;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.btn.invite-btn {
  border-color: rgba(255, 140, 26, 0.55);
  color: #ff9f40;
}
.btn.accept {
  border-color: #2ecc71;
  background: rgba(46, 204, 113, 0.18);
  color: #5ef29d;
}
.btn.danger {
  border-color: rgba(255, 59, 48, 0.55);
  color: #ff8a84;
}
.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
