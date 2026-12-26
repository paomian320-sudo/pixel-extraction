<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useAuthStore } from '@/core/authStore';
import { useMultiplayerStore } from '@/core/multiplayerStore';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const auth = useAuthStore();
const mp = useMultiplayerStore();
const roomName = ref(`${auth.user?.username ?? '特勤'}的PVPVE战局`);
const maxPlayers = ref(6);
const joinCode = ref('');

onMounted(async () => {
  if (props.open) {
    await mp.connect();
    mp.refreshRooms();
  }
});

async function ensureConnected(): Promise<void> {
  if (!mp.connected) {
    await mp.connect();
  }
}

async function handleCreate(): Promise<void> {
  await ensureConnected();
  mp.createRoom(roomName.value, maxPlayers.value);
}

async function handleJoin(code?: string): Promise<void> {
  await ensureConnected();
  mp.joinRoom(code ?? joinCode.value);
}
</script>

<template>
  <div v-if="open" class="mp-backdrop" @mousedown.stop @click.self="emit('close')">
    <div class="mp-modal">
      <header class="mp-head">
        <div>
          <span class="kicker">SHD MULTIPLAYER // 荒野同图 PVPVE</span>
          <h2>多人战局大厅</h2>
        </div>
        <button type="button" class="close-btn" @click="emit('close')">✕</button>
      </header>

      <div v-if="mp.errorMsg" class="err-banner">{{ mp.errorMsg }}</div>

      <!-- Not in room: Create / Join / Browse -->
      <div v-if="!mp.currentRoom" class="lobby-body">
        <div class="create-box">
          <h3>创建 PVPVE 房间</h3>
          <div class="row">
            <input v-model="roomName" type="text" class="in-txt flex-1" placeholder="房间名称" />
            <select v-model.number="maxPlayers" class="in-sel">
              <option :value="2">2 人</option>
              <option :value="4">4 人</option>
              <option :value="6">6 人</option>
              <option :value="8">8 人</option>
            </select>
            <button type="button" class="btn primary" @click="handleCreate">创建房间</button>
          </div>
        </div>

        <div class="join-box">
          <h3>输入房间码加入</h3>
          <div class="row">
            <input
              v-model="joinCode"
              type="text"
              maxlength="6"
              class="in-txt code-in"
              placeholder="例如 A3F9"
            />
            <button type="button" class="btn" :disabled="!joinCode.trim()" @click="handleJoin()">
              加入房间
            </button>
            <button type="button" class="btn ml-auto" @click="ensureConnected().then(() => mp.refreshRooms())">
              ↻ 刷新列表
            </button>
          </div>
        </div>

        <div class="rooms-list">
          <div v-if="mp.publicRooms.length === 0" class="empty">
            暂无等待中的公开房间，点击上方“创建房间”立即开局！
          </div>
          <div v-for="r in mp.publicRooms" :key="r.code" class="room-row">
            <div>
              <div class="r-name">[{{ r.code }}] {{ r.name }}</div>
              <div class="r-meta">房主：{{ r.hostName }} · 人数：{{ r.playerCount }} / {{ r.maxPlayers }}</div>
            </div>
            <button type="button" class="btn primary" @click="handleJoin(r.code)">加入</button>
          </div>
        </div>
      </div>

      <!-- In room: Waiting & Ready -->
      <div v-else class="room-body">
        <div class="room-banner">
          <div>
            <div class="r-code">房间码：<span>{{ mp.currentRoom.code }}</span></div>
            <div class="r-title">{{ mp.currentRoom.name }}（{{ mp.currentRoom.members.length }} / {{ mp.currentRoom.maxPlayers }}）</div>
          </div>
          <button type="button" class="btn danger" @click="mp.leaveRoom()">离开房间</button>
        </div>

        <div class="members-list">
          <div v-for="m in mp.currentRoom.members" :key="m.userId" class="member-row">
            <span class="m-name">
              {{ m.userId === mp.currentRoom.hostId ? '👑 ' : '👤 ' }}{{ m.username }}
              <em v-if="m.userId === auth.user?.id" class="me-tag">(我)</em>
            </span>
            <span class="m-status" :class="{ ready: m.ready || m.userId === mp.currentRoom.hostId }">
              {{ m.userId === mp.currentRoom.hostId ? '房主' : m.ready ? '已准备' : '未准备' }}
            </span>
          </div>
        </div>

        <div class="room-footer">
          <span class="tip">所有玩家将空降同一张随机荒野地图，可互相交火、舔包、抢夺物资箱并各自撤离。</span>
          <div class="f-actions">
            <button
              v-if="!mp.isHost"
              type="button"
              class="btn"
              :class="{ primary: !mp.selfMember?.ready }"
              @click="mp.toggleReady()"
            >
              {{ mp.selfMember?.ready ? '取消准备' : '准备就绪' }}
            </button>
            <button
              v-if="mp.isHost"
              type="button"
              class="btn start-btn"
              @click="mp.startRoom()"
            >
              🚀 开始 PVPVE 部署
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mp-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1250;
  background: rgba(6, 8, 12, 0.86);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
}
.mp-modal {
  width: min(640px, 96vw);
  max-height: 94dvh;
  overflow-y: auto;
  background: rgba(11, 15, 20, 0.96);
  border: 1px solid rgba(255, 140, 26, 0.45);
  border-top: 2px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: #e8eef5;
}
.mp-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}
.kicker {
  font-family: monospace;
  font-size: 10px;
  font-weight: 800;
  color: #ff9529;
  letter-spacing: 0.1em;
}
.mp-head h2 {
  margin: 2px 0 0;
  font-size: 18px;
}
.close-btn {
  width: 30px;
  height: 30px;
  background: #141a22;
  border: 1px solid #303d4c;
  color: #9bb0c4;
  cursor: pointer;
}
.err-banner {
  padding: 7px 10px;
  background: rgba(255, 59, 48, 0.16);
  border: 1px solid rgba(255, 59, 48, 0.55);
  color: #ff8e88;
  font-size: 12px;
}
.lobby-body,
.room-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.create-box,
.join-box,
.room-banner {
  background: rgba(16, 21, 28, 0.9);
  border: 1px solid #273240;
  padding: 10px 12px;
}
.create-box h3,
.join-box h3 {
  margin: 0 0 8px;
  font-size: 12px;
  color: #ff9f40;
}
.row {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}
.in-txt,
.in-sel {
  padding: 7px 9px;
  background: #0a0d12;
  border: 1px solid #2c3846;
  color: #e8eef5;
  font-size: 12px;
}
.code-in {
  width: 110px;
  text-transform: uppercase;
  font-family: monospace;
  font-weight: 800;
}
.flex-1 { flex: 1; min-width: 140px; }
.ml-auto { margin-left: auto; }
.btn {
  padding: 7px 12px;
  background: #1a232e;
  border: 1px solid #36475a;
  color: #dce4ee;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.btn.primary {
  background: rgba(255, 122, 0, 0.22);
  border-color: #ff8c1a;
  color: #ffb266;
}
.btn.danger {
  border-color: rgba(255, 59, 48, 0.55);
  color: #ff8a84;
}
.btn.start-btn {
  background: linear-gradient(135deg, #ff7a00 0%, #d95d00 100%);
  border-color: #ff9f40;
  color: #0b0d10;
  font-weight: 900;
}
.rooms-list,
.members-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 220px;
  overflow-y: auto;
}
.empty {
  padding: 18px;
  text-align: center;
  font-size: 12px;
  color: #7c8d9e;
  background: rgba(12, 16, 22, 0.7);
}
.room-row,
.member-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 10px;
  background: rgba(16, 22, 29, 0.92);
  border: 1px solid #283442;
}
.r-name,
.m-name {
  font-size: 13px;
  font-weight: 700;
}
.r-meta {
  font-size: 11px;
  color: #8c9bae;
}
.r-code {
  font-size: 12px;
  color: #9bb0c4;
}
.r-code span {
  font-family: monospace;
  font-size: 16px;
  font-weight: 900;
  color: #f3c64f;
}
.r-title {
  font-size: 14px;
  font-weight: 800;
}
.me-tag {
  font-style: normal;
  font-size: 11px;
  color: #4cc9f0;
  margin-left: 4px;
}
.m-status {
  font-size: 11px;
  padding: 2px 8px;
  background: rgba(148, 163, 184, 0.16);
  color: #94a3b8;
}
.m-status.ready {
  background: rgba(46, 204, 113, 0.18);
  color: #5ef29d;
}
.room-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px solid #222c37;
}
.tip {
  font-size: 11px;
  color: #8c9bae;
  flex: 1;
}
.f-actions {
  display: flex;
  gap: 8px;
}
</style>
