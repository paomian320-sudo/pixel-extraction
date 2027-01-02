import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { useAuthStore } from '@/core/authStore';
import { eventBus } from '@/core/eventBus';
import { useGameStore } from '@/core/gameStore';
import type { EquipmentLoadout } from '@/data/types';

export interface PublicRoomSummary {
  code: string;
  name: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
}

export interface OnlinePlayerInfo {
  userId: number;
  username: string;
  role: 'player' | 'admin';
  inSquad: boolean;
  inRaid: boolean;
}

export interface SquadInvite {
  squadCode: string;
  fromUserId: number;
  fromUsername: string;
}

export interface HideoutPose {
  x: number;
  y: number;
  frame: number;
}

export interface RoomMemberInfo {
  hideoutPose?: HideoutPose | null;
  userId: number;
  username: string;
  ready: boolean;
  operatorId: string;
  loadout: EquipmentLoadout | null;
  alive: boolean;
  extracted: boolean;
  spawnIndex: number;
}

export interface ActiveRoomState {
  code: string;
  name: string;
  hostId: number;
  status: 'lobby' | 'playing';
  maxPlayers: number;
  seed: number;
  members: RoomMemberInfo[];
}

export const useMultiplayerStore = defineStore('multiplayer', () => {
  const auth = useAuthStore();
  const gameStore = useGameStore();
  const connected = ref(false);
  const connecting = ref(false);
  const publicRooms = ref<PublicRoomSummary[]>([]);
  const onlinePlayers = ref<OnlinePlayerInfo[]>([]);
  const incomingInvites = ref<SquadInvite[]>([]);
  const currentRoom = ref<ActiveRoomState | null>(null);
  const errorMsg = ref('');
  const isMultiplayerRaid = ref(false);
  const pendingRaidMapId = ref<string | null>(null);
  const pendingRaidTimeOfDay = ref<string>('evening');

  let ws: WebSocket | null = null;
  let pendingConnect: Promise<boolean> | null = null;
  let manualDisconnect = false;
  let reconnectTimer: number | null = null;
  let reconnectAttempts = 0;
  let heartbeatTimer: number | null = null;
  let errorClearTimer: number | null = null;
  const raidListeners = new Set<(msg: Record<string, unknown>) => void>();

  function setErrorMsg(msg: string): void {
    errorMsg.value = msg;
    if (errorClearTimer !== null) {
      window.clearTimeout(errorClearTimer);
      errorClearTimer = null;
    }
    if (msg) {
      errorClearTimer = window.setTimeout(() => {
        if (errorMsg.value === msg) errorMsg.value = '';
        errorClearTimer = null;
      }, 4500);
    }
  }

  function stopHeartbeat(): void {
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function startHeartbeat(): void {
    stopHeartbeat();
    heartbeatTimer = window.setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25000);
  }

  function clearReconnectTimer(): void {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function scheduleReconnect(): void {
    if (manualDisconnect || !auth.isLoggedIn || !auth.token) return;
    if (reconnectTimer !== null) return;
    const delay = Math.min(15000, Math.round(1500 * Math.pow(1.6, reconnectAttempts)));
    reconnectAttempts += 1;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      if (!manualDisconnect && auth.isLoggedIn && auth.token) {
        void connect();
      }
    }, delay);
  }

  const isHost = computed(
    () => Boolean(currentRoom.value && auth.user && currentRoom.value.hostId === auth.user.id)
  );

  const selfMember = computed(
    () => currentRoom.value?.members.find((m) => m.userId === auth.user?.id) ?? null
  );

  const otherOnlinePlayers = computed(() =>
    onlinePlayers.value.filter((p) => p.userId !== auth.user?.id)
  );

  function onRaidMessage(fn: (msg: Record<string, unknown>) => void): () => void {
    raidListeners.add(fn);
    return () => raidListeners.delete(fn);
  }

  function sendWs(type: string, payload: Record<string, unknown> = {}): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, ...payload }));
    }
  }

  function connect(): Promise<boolean> {
    if (ws && ws.readyState === WebSocket.OPEN) return Promise.resolve(true);
    if (pendingConnect) return pendingConnect;
    if (!auth.token) return Promise.resolve(false);
    manualDisconnect = false;
    clearReconnectTimer();
    connecting.value = true;
    setErrorMsg('');

    pendingConnect = new Promise((resolve) => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(
        `${proto}//${window.location.host}/ws?token=${encodeURIComponent(auth.token)}`
      );
      ws = socket;

      socket.onopen = () => {
        if (ws !== socket) {
          resolve(false);
          return;
        }
        connected.value = true;
        connecting.value = false;
        reconnectAttempts = 0;
        pendingConnect = null;
        startHeartbeat();
        resolve(true);
      };

      socket.onerror = () => {
        if (ws !== socket) return;
        connecting.value = false;
        pendingConnect = null;
        setErrorMsg('无法连接联机服务器，正在尝试重连...');
        resolve(false);
      };

      socket.onclose = () => {
        if (ws !== socket) return;
        stopHeartbeat();
        pendingConnect = null;
        currentRoom.value = null;
        onlinePlayers.value = [];
        isMultiplayerRaid.value = false;
        connected.value = false;
        connecting.value = false;
        ws = null;
        scheduleReconnect();
      };

      socket.onmessage = (ev) => {
        if (ws !== socket) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(ev.data as string) as Record<string, unknown>;
        } catch {
          return;
        }
        const t = String(msg.type || '');
        if (t === 'pong') return;
        if (t === 'ws:hello' || t === 'room:list_res' || t === 'room:left') {
          if (Array.isArray(msg.rooms)) {
            publicRooms.value = msg.rooms as PublicRoomSummary[];
          }
          if (Array.isArray(msg.players)) {
            onlinePlayers.value = msg.players as OnlinePlayerInfo[];
          }
          if (t === 'room:left') {
            currentRoom.value = null;
            isMultiplayerRaid.value = false;
          }
          return;
        }
        if (t === 'online:list_res') {
          if (Array.isArray(msg.players)) {
            onlinePlayers.value = msg.players as OnlinePlayerInfo[];
          }
          return;
        }
        if (t === 'squad:invited') {
          const inv: SquadInvite = {
            squadCode: String(msg.squadCode || ''),
            fromUserId: Number(msg.fromUserId),
            fromUsername: String(msg.fromUsername || '玩家'),
          };
          if (!incomingInvites.value.some((i) => i.squadCode === inv.squadCode)) {
            incomingInvites.value.push(inv);
          }
          return;
        }
        if (t === 'room:joined' || t === 'room:updated') {
          setErrorMsg('');
          currentRoom.value = msg.room as ActiveRoomState;
          return;
        }
        if (t === 'hideout:pose') {
          const room = currentRoom.value;
          if (room?.status !== 'lobby' || room.code !== msg.code || room.hostId !== msg.hostId) return;
          const member = room.members.find((m) => m.userId === msg.userId);
          if (member) member.hideoutPose = msg.pose as HideoutPose | null;
          return;
        }
        if (t === 'hideout:shoot') {
          const room = currentRoom.value;
          if (room?.status !== 'lobby' || room.code !== msg.code || room.hostId !== msg.hostId) return;
          eventBus.emit('hideout:shoot', {
            code: String(msg.code),
            hostId: Number(msg.hostId),
            userId: Number(msg.userId),
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            angle: Number(msg.angle) || 0,
            speed: Number(msg.speed) || 680,
            weaponId: msg.weaponId ? String(msg.weaponId) : null,
            durationMs: Number(msg.durationMs) || 650,
          });
          return;
        }
        if (t === 'room:error') {
          setErrorMsg(String(msg.error || '操作失败'));
          return;
        }
        if (t === 'room:started') {
          currentRoom.value = msg.room as ActiveRoomState;
          isMultiplayerRaid.value = true;
          pendingRaidMapId.value = typeof msg.mapId === 'string' ? msg.mapId : null;
          pendingRaidTimeOfDay.value = typeof msg.timeOfDay === 'string' ? msg.timeOfDay : 'evening';
          eventBus.emit('mp:raid-start', undefined);
          gameStore.startRaid(false);
          return;
        }
        if (t.startsWith('raid:')) {
          if (t === 'raid:host_changed' && currentRoom.value) {
            currentRoom.value.hostId = Number(msg.hostId);
          }
          if (t === 'raid:container_take_ok') {
            eventBus.emit('mp:container-take-ok', {
              containerId: String(msg.containerId || ''),
              item: msg.item as NonNullable<import('@/data/types').InventoryItem>,
            });
          } else if (t === 'raid:container_take_denied') {
            eventBus.emit('mp:container-take-denied', {
              containerId: String(msg.containerId || ''),
              itemUid: String(msg.itemUid || ''),
            });
          }
          raidListeners.forEach((fn) => fn(msg));
        }
      };
    });
    return pendingConnect;
  }

  function disconnect(): void {
    manualDisconnect = true;
    clearReconnectTimer();
    stopHeartbeat();
    pendingConnect = null;
    if (ws) {
      try {
        ws.close();
      } catch {
        // ignore
      }
      ws = null;
    }
    connected.value = false;
    connecting.value = false;
    onlinePlayers.value = [];
    incomingInvites.value = [];
    currentRoom.value = null;
    isMultiplayerRaid.value = false;
  }

  function refreshOnlinePlayers(): void {
    sendWs('online:list');
  }

  function refreshRooms(): void {
    sendWs('room:list');
  }

  function invitePlayer(targetUserId: number): void {
    errorMsg.value = '';
    sendWs('squad:invite', {
      targetUserId,
      operatorId: gameStore.selectedOperatorId,
      loadout: gameStore.loadout,
    });
  }

  function acceptInvite(squadCode: string): void {
    incomingInvites.value = incomingInvites.value.filter((i) => i.squadCode !== squadCode);
    errorMsg.value = '';
    sendWs('room:join', {
      code: squadCode,
      operatorId: gameStore.selectedOperatorId,
      loadout: gameStore.loadout,
    });
  }

  function declineInvite(squadCode: string, fromUserId: number): void {
    incomingInvites.value = incomingInvites.value.filter((i) => i.squadCode !== squadCode);
    sendWs('squad:decline', { squadCode, fromUserId });
  }

  function kickMember(targetUserId: number): void {
    sendWs('squad:kick', { targetUserId });
  }

  function syncSquadLoadout(): void {
    if (!currentRoom.value) return;
    sendWs('squad:sync_loadout', {
      operatorId: gameStore.selectedOperatorId,
      loadout: gameStore.loadout,
    });
  }

  function createRoom(name: string, maxPlayers = 4): void {
    errorMsg.value = '';
    sendWs('room:create', {
      name,
      maxPlayers,
      operatorId: gameStore.selectedOperatorId,
      loadout: gameStore.loadout,
    });
  }

  function joinRoom(code: string): void {
    errorMsg.value = '';
    sendWs('room:join', {
      code: code.trim().toUpperCase(),
      operatorId: gameStore.selectedOperatorId,
      loadout: gameStore.loadout,
    });
  }

  function leaveRoom(): void {
    sendWs('room:leave');
    currentRoom.value = null;
    isMultiplayerRaid.value = false;
  }

  function toggleReady(): void {
    if (!selfMember.value) return;
    sendWs('room:ready', {
      ready: !selfMember.value.ready,
      operatorId: gameStore.selectedOperatorId,
      loadout: gameStore.loadout,
    });
  }

  function startRoom(opts?: { mapId?: string; timeOfDay?: string }): void {
    errorMsg.value = '';
    sendWs('room:start', opts ?? {});
  }

  // Auto-connect WS when logged in, disconnect on logout
  watch(
    () => auth.isLoggedIn,
    (loggedIn) => {
      if (loggedIn) {
        void connect();
      } else {
        disconnect();
      }
    },
    { immediate: true }
  );

  // Sync gear & operator changes to squadmates in real time
  watch(
    [() => gameStore.loadout, () => gameStore.selectedOperatorId],
    () => {
      if (currentRoom.value && currentRoom.value.status === 'lobby') {
        syncSquadLoadout();
      }
    },
    { deep: true }
  );

  eventBus.on('mp:exit-raid', () => {
    if (isMultiplayerRaid.value || currentRoom.value) {
      leaveRoom();
    }
  });

  eventBus.on('mp:container-take', ({ containerId, itemUid }) => {
    if (isMultiplayerRaid.value) {
      sendWs('raid:container_take', { containerId, itemUid });
    }
  });

  return {
    connected,
    connecting,
    publicRooms,
    onlinePlayers,
    otherOnlinePlayers,
    incomingInvites,
    currentRoom,
    errorMsg,
    isMultiplayerRaid,
    pendingRaidMapId,
    pendingRaidTimeOfDay,
    isHost,
    selfMember,
    connect,
    disconnect,
    sendWs,
    onRaidMessage,
    refreshRooms,
    refreshOnlinePlayers,
    invitePlayer,
    acceptInvite,
    declineInvite,
    kickMember,
    syncSquadLoadout,
    createRoom,
    joinRoom,
    leaveRoom,
    toggleReady,
    startRoom,
  };
});
