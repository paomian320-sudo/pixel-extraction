import { WebSocketServer } from 'ws';

/**
 * PVPVE WebSocket Room Server (Hybrid-Authoritative)
 * - Lobby: list/create/join/leave/ready/start
 * - In-Raid: 20Hz player state relay, shoot events, server-validated PVP damage & kill,
 *   player death boxes, atomic container loot locking, door sync, and host-driven AI relay.
 */
export function attachPvpveWebSocket(server, { db, verifyToken }) {
  const wss = new WebSocketServer({ noServer: true });
  /** @type {Map<string, any>} */
  const rooms = new Map();
  /** @type {Map<number, { ws: import('ws').WebSocket, user: { id: number, username: string, role: string }, roomCode: string | null }>} */
  const clients = new Map();

  function send(ws, type, payload = {}) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ type, ...payload }));
    }
  }

  function broadcastRoom(room, type, payload = {}, excludeUserId = null) {
    for (const m of room.members.values()) {
      if (excludeUserId !== null && m.userId === excludeUserId) continue;
      const client = clients.get(m.userId);
      if (client) send(client.ws, type, payload);
    }
  }

  function serializeRoom(room) {
    return {
      code: room.code,
      name: room.name,
      hostId: room.hostId,
      status: room.status,
      maxPlayers: room.maxPlayers,
      seed: room.seed,
      members: Array.from(room.members.values()).map((m) => ({
        userId: m.userId,
        username: m.username,
        ready: m.ready,
        operatorId: m.operatorId,
        loadout: m.loadout,
        alive: m.alive,
        extracted: m.extracted,
        spawnIndex: m.spawnIndex,
        hideoutPose: room.status === 'lobby' ? m.hideoutPose ?? null : null,
      })),
    };
  }

  function listOnlinePlayers() {
    const out = [];
    for (const c of clients.values()) {
      const room = c.roomCode ? rooms.get(c.roomCode) : null;
      out.push({
        userId: c.user.id,
        username: c.user.username,
        role: c.user.role,
        inSquad: Boolean(c.roomCode),
        inRaid: Boolean(room && room.status === 'playing'),
      });
    }
    return out;
  }

  function broadcastOnlineList() {
    const list = listOnlinePlayers();
    for (const c of clients.values()) {
      send(c.ws, 'online:list_res', { players: list });
    }
  }

  function listPublicRooms() {
    const out = [];
    for (const r of rooms.values()) {
      if (r.status === 'lobby') {
        const host = r.members.get(r.hostId);
        out.push({
          code: r.code,
          name: r.name,
          hostName: host?.username ?? '未知',
          playerCount: r.members.size,
          maxPlayers: r.maxPlayers,
        });
      }
    }
    return out;
  }

  function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
      if (!rooms.has(code)) return code;
    }
    return `${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  function migrateHostIfNeeded(room, leavingUserId) {
    if (room.hostId !== leavingUserId) return;
    let nextHost = null;
    for (const m of room.members.values()) {
      if (m.userId === leavingUserId) continue;
      if (room.status === 'playing') {
        if (m.alive && !m.extracted) {
          nextHost = m;
          break;
        }
      } else {
        nextHost = m;
        break;
      }
    }
    if (!nextHost) {
      for (const m of room.members.values()) {
        if (m.userId !== leavingUserId) {
          nextHost = m;
          break;
        }
      }
    }
    if (nextHost) {
      room.hostId = nextHost.userId;
      nextHost.ready = true;
      if (room.status === 'playing') {
        broadcastRoom(room, 'raid:host_changed', {
          hostId: nextHost.userId,
          hostName: nextHost.username,
        });
        broadcastRoom(room, 'room:updated', { room: serializeRoom(room) });
      }
    }
  }

  function leaveCurrentRoom(userId) {
    const client = clients.get(userId);
    if (!client || !client.roomCode) return;
    const room = rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;

    const wasMember = room.members.get(userId);
    const wasHost = room.hostId === userId;
    room.members.delete(userId);
    if (room.members.size === 0) {
      rooms.delete(room.code);
      broadcastOnlineList();
      return;
    }
    if (wasHost) {
      migrateHostIfNeeded(room, userId);
    }
    if (room.status === 'playing' && wasMember && wasMember.alive) {
      broadcastRoom(room, 'raid:player_left', { userId, username: wasMember.username });
    } else {
      broadcastRoom(room, 'room:updated', { room: serializeRoom(room) });
    }
    broadcastOnlineList();
  }

  server.on('upgrade', (req, socket, head) => {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    if (urlObj.pathname !== '/ws') return;

    const token = urlObj.searchParams.get('token') || '';
    const claims = verifyToken(token);
    if (!claims || typeof claims.sub !== 'number') {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    const user = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(claims.sub);
    if (!user) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, user);
    });
  });

  wss.on('connection', (ws, user) => {
    const prev = clients.get(user.id);
    if (prev && prev.ws !== ws) {
      leaveCurrentRoom(user.id);
      try {
        prev.ws.close();
      } catch {
        // ignore
      }
    }
    clients.set(user.id, { ws, user, roomCode: null });
    send(ws, 'ws:hello', {
      userId: user.id,
      username: user.username,
      rooms: listPublicRooms(),
      players: listOnlinePlayers(),
    });
    broadcastOnlineList();

    ws.on('message', (rawBuf) => {
      let msg;
      try {
        msg = JSON.parse(rawBuf.toString('utf8'));
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'ping') {
        send(ws, 'pong');
        return;
      }
      const client = clients.get(user.id);
      if (!client || client.ws !== ws) return;

      // ── Online & Squad Invite Messages ──
      if (msg.type === 'online:list') {
        send(ws, 'online:list_res', { players: listOnlinePlayers() });
        return;
      }

      if (msg.type === 'squad:invite') {
        const targetId = Number(msg.targetUserId);
        const targetClient = clients.get(targetId);
        if (!targetClient || targetId === user.id) {
          send(ws, 'room:error', { error: '对方当前不在线' });
          return;
        }
        const targetRoom = targetClient.roomCode ? rooms.get(targetClient.roomCode) : null;
        if (targetRoom && targetRoom.status === 'playing') {
          send(ws, 'room:error', { error: '对方正在战局中，无法邀请' });
          return;
        }
        let room = client.roomCode ? rooms.get(client.roomCode) : null;
        if (room && room.status === 'playing') {
          send(ws, 'room:error', { error: '战局进行中无法邀请' });
          return;
        }
        if (!room) {
          const code = generateRoomCode();
          room = {
            code,
            name: `${user.username} 的小队`,
            hostId: user.id,
            status: 'lobby',
            maxPlayers: 4,
            seed: Math.floor(Math.random() * 0x7fffffff),
            members: new Map(),
            containers: new Map(),
            doors: new Map(),
            deathBoxes: new Map(),
          };
          room.members.set(user.id, {
            userId: user.id,
            username: user.username,
            ready: true,
            operatorId: String(msg.operatorId || 'default'),
            loadout: msg.loadout || null,
            alive: true,
            extracted: false,
            spawnIndex: 0,
            x: 0,
            y: 0,
            hp: 100,
            maxHp: 100,
            armor: 0,
            maxArmor: 0,
          });
          rooms.set(code, room);
          client.roomCode = code;
          send(ws, 'room:joined', { room: serializeRoom(room) });
          broadcastOnlineList();
        }
        if (room.members.size >= 4) {
          send(ws, 'room:error', { error: '小队人数已达上限（最多 4 人）' });
          return;
        }
        send(targetClient.ws, 'squad:invited', {
          squadCode: room.code,
          fromUserId: user.id,
          fromUsername: user.username,
        });
        return;
      }

      if (msg.type === 'squad:decline') {
        const fromClient = clients.get(Number(msg.fromUserId));
        if (fromClient) {
          send(fromClient.ws, 'room:error', { error: `${user.username} 拒绝了你的组队邀请` });
        }
        return;
      }

      if (msg.type === 'squad:kick') {
        const room = client.roomCode ? rooms.get(client.roomCode) : null;
        const targetId = Number(msg.targetUserId);
        if (!room || room.hostId !== user.id || targetId === user.id) return;
        const targetClient = clients.get(targetId);
        room.members.delete(targetId);
        if (targetClient && targetClient.roomCode === room.code) {
          targetClient.roomCode = null;
          send(targetClient.ws, 'room:left', { rooms: listPublicRooms() });
          send(targetClient.ws, 'room:error', { error: '你已被队长移出小队' });
        }
        broadcastRoom(room, 'room:updated', { room: serializeRoom(room) });
        broadcastOnlineList();
        return;
      }

      if (msg.type === 'squad:sync_loadout') {
        const room = client.roomCode ? rooms.get(client.roomCode) : null;
        if (!room) return;
        const m = room.members.get(user.id);
        if (!m) return;
        if (msg.operatorId) m.operatorId = String(msg.operatorId);
        if (msg.loadout) m.loadout = msg.loadout;
        broadcastRoom(room, 'room:updated', { room: serializeRoom(room) });
        return;
      }

      // ── Lobby Messages ──
      if (msg.type === 'room:list') {
        send(ws, 'room:list_res', { rooms: listPublicRooms() });
        return;
      }

      if (msg.type === 'room:create') {
        leaveCurrentRoom(user.id);
        const code = generateRoomCode();
        const maxPlayers = Math.max(2, Math.min(8, Number(msg.maxPlayers) || 6));
        const room = {
          code,
          name: String(msg.name || `${user.username} 的战局`).slice(0, 28),
          hostId: user.id,
          status: 'lobby',
          maxPlayers,
          seed: Math.floor(Math.random() * 0x7fffffff),
          members: new Map(),
          containers: new Map(),
          doors: new Map(),
          deathBoxes: new Map(),
        };
        room.members.set(user.id, {
          userId: user.id,
          username: user.username,
          ready: true,
          operatorId: String(msg.operatorId || 'default'),
          loadout: msg.loadout || null,
          alive: true,
          extracted: false,
          spawnIndex: 0,
          x: 0,
          y: 0,
          hp: 100,
          maxHp: 100,
          armor: 0,
          maxArmor: 0,
        });
        rooms.set(code, room);
        client.roomCode = code;
        send(ws, 'room:joined', { room: serializeRoom(room) });
        broadcastOnlineList();
        return;
      }

      if (msg.type === 'room:join') {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          send(ws, 'room:error', { error: `房间 ${code} 不存在` });
          return;
        }
        if (room.status !== 'lobby') {
          send(ws, 'room:error', { error: '该房间已开局，无法中途加入' });
          return;
        }
        if (room.members.size >= room.maxPlayers) {
          send(ws, 'room:error', { error: '房间人数已满' });
          return;
        }
        leaveCurrentRoom(user.id);
        room.members.set(user.id, {
          userId: user.id,
          username: user.username,
          ready: false,
          operatorId: String(msg.operatorId || 'default'),
          loadout: msg.loadout || null,
          alive: true,
          extracted: false,
          spawnIndex: room.members.size,
          x: 0,
          y: 0,
          hp: 100,
          maxHp: 100,
          armor: 0,
          maxArmor: 0,
        });
        client.roomCode = code;
        send(ws, 'room:joined', { room: serializeRoom(room) });
        broadcastRoom(room, 'room:updated', { room: serializeRoom(room) }, user.id);
        broadcastOnlineList();
        return;
      }

      if (msg.type === 'room:leave') {
        leaveCurrentRoom(user.id);
        send(ws, 'room:left', { rooms: listPublicRooms() });
        return;
      }

      const room = client.roomCode ? rooms.get(client.roomCode) : null;
      if (!room) return;

      if (msg.type === 'hideout:pose') {
        if (room.status !== 'lobby' || msg.code !== room.code || msg.hostId !== room.hostId) return;
        const member = room.members.get(user.id);
        if (!member) return;
        const pose = msg.pose;
        if (pose !== null) {
          if (!pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.y) ||
              !Number.isInteger(pose.frame) || pose.frame < 0 || pose.frame > 255) return;
          member.hideoutPose = {
            x: Math.max(0, Math.min(1280, Math.round(pose.x))),
            y: Math.max(0, Math.min(832, Math.round(pose.y))),
            frame: pose.frame,
          };
        } else {
          member.hideoutPose = null;
        }
        broadcastRoom(room, 'hideout:pose', {
          code: room.code, hostId: room.hostId, userId: user.id, pose: member.hideoutPose,
        }, user.id);
        return;
      }

      if (msg.type === 'hideout:shoot') {
        if (room.status !== 'lobby' || msg.code !== room.code || msg.hostId !== room.hostId) return;
        const member = room.members.get(user.id);
        if (!member) return;
        broadcastRoom(room, 'hideout:shoot', {
          code: room.code,
          hostId: room.hostId,
          userId: user.id,
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          angle: Number(msg.angle) || 0,
          speed: Math.max(200, Math.min(1800, Number(msg.speed) || 680)),
          weaponId: msg.weaponId || null,
          durationMs: Math.max(120, Math.min(1200, Number(msg.durationMs) || 650)),
        }, user.id);
        return;
      }

      if (msg.type === 'room:ready') {
        const m = room.members.get(user.id);
        if (!m) return;
        m.ready = Boolean(msg.ready);
        if (msg.operatorId) m.operatorId = String(msg.operatorId);
        if (msg.loadout) m.loadout = msg.loadout;
        broadcastRoom(room, 'room:updated', { room: serializeRoom(room) });
        return;
      }

      if (msg.type === 'room:start') {
        if (room.hostId !== user.id || room.status !== 'lobby') return;
        const membersArr = Array.from(room.members.values());
        if (msg.mapId === 'tideway' && membersArr.length !== 2) {
          send(ws, 'room:error', { error: '双晶潮桥的联机对决需要两名玩家' });
          return;
        }
        const unready = membersArr.find((m) => m.userId !== room.hostId && !m.ready);
        if (unready) {
          send(ws, 'room:error', { error: `还有玩家未准备：${unready.username}` });
          return;
        }
        room.status = 'playing';
        room.seed = Math.floor(Math.random() * 0x7fffffff);
        room.mapId = typeof msg.mapId === 'string' ? msg.mapId : null;
        room.timeOfDay = typeof msg.timeOfDay === 'string' ? msg.timeOfDay : 'evening';
        room.containers.clear();
        room.doors.clear();
        room.deathBoxes.clear();
        membersArr.forEach((m, idx) => {
          m.spawnIndex = idx;
          m.alive = true;
          m.extracted = false;
          m.hp = 100;
          m.maxHp = 100;
        });
        broadcastRoom(room, 'room:started', {
          room: serializeRoom(room),
          mapId: room.mapId,
          timeOfDay: room.timeOfDay,
        });
        broadcastOnlineList();
        return;
      }

      // ── In-Raid Messages ──
      if (room.status !== 'playing') return;
      const selfMember = room.members.get(user.id);
      if (!selfMember) return;

      if (msg.type === 'raid:state') {
        selfMember.x = Number(msg.x) || 0;
        selfMember.y = Number(msg.y) || 0;
        selfMember.hp = Number(msg.hp) ?? selfMember.hp;
        selfMember.maxHp = Number(msg.maxHp) ?? selfMember.maxHp;
        selfMember.armor = Number(msg.armor) ?? selfMember.armor;
        selfMember.maxArmor = Number(msg.maxArmor) ?? selfMember.maxArmor;
        if (msg.loadout) selfMember.loadout = msg.loadout;
        if (msg.operatorId) selfMember.operatorId = String(msg.operatorId);
        broadcastRoom(
          room,
          'raid:player_state',
          {
            userId: user.id,
            username: user.username,
            x: selfMember.x,
            y: selfMember.y,
            aimAngle: Number(msg.aimAngle) || 0,
            moving: Boolean(msg.moving),
            usingKnife: Boolean(msg.usingKnife),
            hp: selfMember.hp,
            maxHp: selfMember.maxHp,
            armor: selfMember.armor,
            maxArmor: selfMember.maxArmor,
            loadout: selfMember.loadout,
            operatorId: selfMember.operatorId,
            alive: selfMember.alive,
          },
          user.id
        );
        return;
      }

      if (msg.type === 'raid:shoot') {
        if (!selfMember.alive) return;
        broadcastRoom(
          room,
          'raid:player_shoot',
          {
            userId: user.id,
            x: Number(msg.x) || selfMember.x,
            y: Number(msg.y) || selfMember.y,
            angle: Number(msg.angle) || 0,
            weaponId: msg.weaponId || null,
            isKnife: Boolean(msg.isKnife),
            ammoLevel: Number(msg.ammoLevel) || 1,
            speed: Number(msg.speed) || 900,
            range: Number(msg.range) || 520,
            bulletScale: Number(msg.bulletScale) || 1,
            hitscan: Boolean(msg.hitscan),
          },
          user.id
        );
        return;
      }

      if (msg.type === 'raid:hit_player') {
        if (!selfMember.alive) return;
        const targetId = Number(msg.targetUserId);
        const target = room.members.get(targetId);
        if (!target || !target.alive || target.extracted || targetId === user.id) return;

        const rawDmg = Math.max(1, Math.min(200, Math.round(Number(msg.damage) || 15)));
        const ammoLevel = Math.max(1, Math.min(6, Number(msg.ammoLevel) || 1));
        const weaponName = String(msg.weaponName || '武器');

        // Server-side armor absorption + HP reduction (aligned with ArmorCombat.ts)
        let armorDmg = 0;
        let hpDmg = rawDmg;
        if (target.armor > 0) {
          const targetArmorTier = Math.max(
            1,
            Math.min(6, Number(msg.targetArmorTier || target.loadout?.bodyArmor?.tier || target.loadout?.headArmor?.tier || 2))
          );
          const diff = ammoLevel - targetArmorTier;
          let wearRatio = 1.0;
          let hpRatio = 0.5;
          if (diff < 0) {
            wearRatio = Math.max(0, 1 + diff * 0.2);
            hpRatio = 0;
          } else if (diff === 1) {
            wearRatio = 1.2;
            hpRatio = 0.7;
          } else if (diff === 2) {
            wearRatio = 1.5;
            hpRatio = 0.9;
          } else if (diff === 3) {
            wearRatio = 2.0;
            hpRatio = 1.0;
          } else if (diff >= 4) {
            wearRatio = 4.0;
            hpRatio = 1.0;
          }
          const rawWear = Math.max(1, Math.round(rawDmg * wearRatio));
          armorDmg = Math.min(target.armor, rawWear);
          target.armor = Math.max(0, target.armor - armorDmg);
          hpDmg = Math.round(rawDmg * hpRatio);
          if (target.armor <= 0) {
            const overflow = Math.max(0, rawWear - armorDmg);
            hpDmg = Math.min(rawDmg, hpDmg + overflow);
          }
        }
        target.hp = Math.max(0, target.hp - hpDmg);

        broadcastRoom(room, 'raid:player_damaged', {
          attackerId: user.id,
          attackerName: user.username,
          targetId,
          targetName: target.username,
          hp: target.hp,
          armor: target.armor,
          hpDmg,
          armorDmg,
          weaponName,
        });

        if (target.hp <= 0) {
          target.alive = false;
          broadcastRoom(room, 'raid:player_killed', {
            killerId: user.id,
            killerName: user.username,
            victimId: targetId,
            victimName: target.username,
            weaponName,
            x: target.x,
            y: target.y,
          });
          migrateHostIfNeeded(room, targetId);
        }
        return;
      }

      if (msg.type === 'raid:player_dead') {
        if (!selfMember.alive) return;
        selfMember.alive = false;
        selfMember.hp = 0;
        broadcastRoom(room, 'raid:player_killed', {
          killerId: 0,
          killerName: '废土危险',
          victimId: user.id,
          victimName: user.username,
          weaponName: '致命伤',
          x: Number(msg.x) || selfMember.x,
          y: Number(msg.y) || selfMember.y,
        });
        migrateHostIfNeeded(room, user.id);
        return;
      }

      if (msg.type === 'raid:drop_death_box') {
        const isGroundDrop = Boolean(msg.isGroundDrop);
        const boxId = isGroundDrop && msg.boxId
          ? String(msg.boxId)
          : `pbox_${user.id}_${Date.now().toString(36)}`;
        const items = Array.isArray(msg.items) ? msg.items : [];
        const box = {
          id: boxId,
          kind: isGroundDrop ? 'trash_bag' : 'military_crate',
          name: isGroundDrop ? String(msg.name || '地面物资') : `${user.username} 的战利品盒`,
          x: Number(msg.x) || selfMember.x,
          y: Number(msg.y) || selfMember.y,
          items,
          searched: true,
          isGroundDrop,
        };
        room.deathBoxes.set(boxId, box);
        broadcastRoom(room, 'raid:death_box_spawned', { box }, isGroundDrop ? user.id : null);
        return;
      }

      if (msg.type === 'raid:container_init') {
        const cid = String(msg.containerId || '');
        if (!cid) return;
        if (!room.containers.has(cid)) {
          room.containers.set(cid, {
            id: cid,
            items: Array.isArray(msg.items) ? msg.items : [],
            searched: true,
          });
          broadcastRoom(
            room,
            'raid:container_updated',
            { containerId: cid, items: room.containers.get(cid).items, searched: true },
            user.id
          );
        } else {
          // Send existing authoritative items back to opener
          const existing = room.containers.get(cid);
          send(ws, 'raid:container_updated', {
            containerId: cid,
            items: existing.items,
            searched: true,
          });
        }
        return;
      }

      if (msg.type === 'raid:container_take') {
        const cid = String(msg.containerId || '');
        const itemUid = String(msg.itemUid || '');
        const container = room.containers.get(cid) || room.deathBoxes.get(cid);
        if (!container) return;
        const idx = container.items.findIndex((i) => i.uid === itemUid);
        if (idx === -1) {
          send(ws, 'raid:container_take_denied', { containerId: cid, itemUid });
          return;
        }
        const [taken] = container.items.splice(idx, 1);
        if (container.items.length === 0 && container.isGroundDrop) {
          room.deathBoxes.delete(cid);
        }
        send(ws, 'raid:container_take_ok', { containerId: cid, item: taken });
        broadcastRoom(room, 'raid:container_updated', {
          containerId: cid,
          items: container.items,
          searched: true,
        });
        return;
      }

      if (msg.type === 'raid:door_toggle') {
        const doorId = String(msg.doorId || '');
        if (!doorId) return;
        const isOpen = Boolean(msg.isOpen);
        room.doors.set(doorId, isOpen);
        broadcastRoom(room, 'raid:door_toggled', { doorId, isOpen }, user.id);
        return;
      }

      if (msg.type === 'raid:enemies_sync') {
        if (room.hostId !== user.id) return;
        broadcastRoom(room, 'raid:enemies_state', { enemies: msg.enemies || [], ...(room.mapId === 'tideway' && { cores: msg.cores }) }, user.id);
        return;
      }

      if (msg.type === 'raid:enemy_hit') {
        const hostClient = clients.get(room.hostId);
        if (hostClient) {
          send(hostClient.ws, 'raid:enemy_hit_relay', {
            fromUserId: user.id,
            enemyIndex: Number(msg.enemyIndex),
            damage: Number(msg.damage) || 10,
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
          });
        }
        return;
      }

      if (msg.type === 'raid:catastrophe_sync') {
        if (room.hostId !== user.id) return;
        broadcastRoom(room, 'raid:catastrophe_state', { state: msg.state || null }, user.id);
        return;
      }

      if (msg.type === 'raid:catastrophe_interact') {
        const hostClient = clients.get(room.hostId);
        if (hostClient) {
          send(hostClient.ws, 'raid:catastrophe_interact_relay', {
            fromUserId: user.id,
            consoleId: String(msg.consoleId || ''),
          });
        }
        return;
      }

      if (msg.type === 'raid:extract') {
        selfMember.extracted = true;
        selfMember.alive = false;
        broadcastRoom(room, 'raid:player_extracted', {
          userId: user.id,
          username: user.username,
        });
        const anyActive = Array.from(room.members.values()).some((m) => m.alive && !m.extracted);
        if (!anyActive) {
          for (const m of room.members.values()) {
            const mc = clients.get(m.userId);
            if (mc && mc.roomCode === room.code) {
              mc.roomCode = null;
            }
          }
          rooms.delete(room.code);
          broadcastOnlineList();
        } else {
          migrateHostIfNeeded(room, user.id);
        }
        return;
      }
    });

    ws.on('error', () => {
      const cur = clients.get(user.id);
      if (cur && cur.ws === ws) {
        leaveCurrentRoom(user.id);
        clients.delete(user.id);
        broadcastOnlineList();
      }
    });

    ws.on('close', () => {
      const cur = clients.get(user.id);
      if (cur && cur.ws === ws) {
        leaveCurrentRoom(user.id);
        clients.delete(user.id);
        broadcastOnlineList();
      }
    });
  });
}
