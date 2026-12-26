import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { attachPvpveWebSocket } from './pvpveRooms.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.API_PORT || 3001);
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'game.db');
const TOKEN_SECRET = process.env.TOKEN_SECRET || 'pixel-extraction-dev-secret-change-in-prod';
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'player',
    created_at TEXT NOT NULL,
    last_login_at TEXT
  );
  CREATE TABLE IF NOT EXISTS saves (
    user_id INTEGER PRIMARY KEY,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, expectedHex] = String(storedHash).split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signToken(payload) {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + TOKEN_TTL_MS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

// Seed default admin and demo player on first boot
const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
if ((userCount?.cnt ?? 0) === 0) {
  const now = new Date().toISOString();
  const insertUser = db.prepare(
    'INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)'
  );
  insertUser.run('admin', hashPassword('admin123'), 'admin', now);
  insertUser.run('player1', hashPassword('123456'), 'player', now);
  console.log('[api] Seeded default accounts: admin / admin123 (admin), player1 / 123456 (player)');
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req, maxBytes = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function getAuthUser(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const claims = verifyToken(token);
  if (!claims || typeof claims.sub !== 'number') return null;
  const user = db
    .prepare('SELECT id, username, role, created_at, last_login_at FROM users WHERE id = ?')
    .get(claims.sub);
  return user || null;
}

function summarizeSave(rawJson) {
  if (!rawJson) {
    return { roubles: 0, stashCount: 0, safeBoxLevel: 1, questClaimed: 0 };
  }
  try {
    const parsed = JSON.parse(rawJson);
    const quests = Array.isArray(parsed.quests) ? parsed.quests : [];
    return {
      roubles: typeof parsed.roubles === 'number' ? parsed.roubles : 0,
      stashCount: Array.isArray(parsed.stash) ? parsed.stash.length : 0,
      safeBoxLevel: typeof parsed.safeBoxLevel === 'number' ? parsed.safeBoxLevel : 1,
      questClaimed: quests.filter((q) => q && q.claimed).length,
    };
  } catch {
    return { roubles: 0, stashCount: 0, safeBoxLevel: 1, questClaimed: 0 };
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 204, {});
  }

  const urlObj = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = urlObj.pathname;

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, db: path.basename(DB_PATH) });
    }

    if (req.method === 'POST' && pathname === '/api/auth/register') {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]{2,20}$/.test(username)) {
        return sendJson(res, 400, { error: '用户名需为 2~20 位字母、数字、下划线或中文' });
      }
      if (password.length < 4 || password.length > 64) {
        return sendJson(res, 400, { error: '密码长度需为 4~64 位' });
      }
      const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
      if (existing) {
        return sendJson(res, 409, { error: '该用户名已被注册' });
      }
      const now = new Date().toISOString();
      const info = db
        .prepare(
          'INSERT INTO users (username, password_hash, role, created_at, last_login_at) VALUES (?, ?, ?, ?, ?)'
        )
        .run(username, hashPassword(password), 'player', now, now);
      const userId = Number(info.lastInsertRowid);
      const user = { id: userId, username, role: 'player' };
      const token = signToken({ sub: userId, role: 'player' });
      return sendJson(res, 201, { token, user });
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const row = db
        .prepare('SELECT id, username, password_hash, role FROM users WHERE username = ?')
        .get(username);
      if (!row || !verifyPassword(password, row.password_hash)) {
        return sendJson(res, 401, { error: '账号或密码错误' });
      }
      const now = new Date().toISOString();
      db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, row.id);
      const user = { id: row.id, username: row.username, role: row.role };
      const token = signToken({ sub: row.id, role: row.role });
      return sendJson(res, 200, { token, user });
    }

    if (req.method === 'GET' && pathname === '/api/auth/me') {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { error: '未登录或登录已过期' });
      return sendJson(res, 200, {
        user: { id: user.id, username: user.username, role: user.role },
      });
    }

    if (pathname === '/api/save') {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { error: '未登录' });

      if (req.method === 'GET') {
        const row = db.prepare('SELECT data, updated_at FROM saves WHERE user_id = ?').get(user.id);
        if (!row) return sendJson(res, 200, { save: null, updatedAt: null });
        return sendJson(res, 200, { save: JSON.parse(row.data), updatedAt: row.updated_at });
      }

      if (req.method === 'PUT') {
        const body = await readJsonBody(req);
        if (!body.save || typeof body.save !== 'object') {
          return sendJson(res, 400, { error: '存档格式无效' });
        }
        const now = new Date().toISOString();
        const serialized = JSON.stringify(body.save);
        db.prepare(
          `INSERT INTO saves (user_id, data, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
        ).run(user.id, serialized, now);
        return sendJson(res, 200, { ok: true, updatedAt: now });
      }
    }

    // ── Admin-only routes ──
    if (pathname.startsWith('/api/admin/')) {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { error: '未登录' });
      if (user.role !== 'admin') return sendJson(res, 403, { error: '需要管理员权限' });

      if (req.method === 'GET' && pathname === '/api/admin/users') {
        const rows = db
          .prepare(
            `SELECT u.id, u.username, u.role, u.created_at, u.last_login_at, s.data AS save_data, s.updated_at
             FROM users u
             LEFT JOIN saves s ON s.user_id = u.id
             ORDER BY u.id ASC`
          )
          .all();
        const users = rows.map((r) => ({
          id: r.id,
          username: r.username,
          role: r.role,
          createdAt: r.created_at,
          lastLoginAt: r.last_login_at,
          updatedAt: r.updated_at,
          hasSave: Boolean(r.save_data),
          summary: summarizeSave(r.save_data),
        }));
        return sendJson(res, 200, { users });
      }

      const saveMatch = pathname.match(/^\/api\/admin\/saves\/(\d+)$/);
      if (saveMatch) {
        const targetId = Number(saveMatch[1]);
        const targetUser = db
          .prepare('SELECT id, username, role, created_at, last_login_at FROM users WHERE id = ?')
          .get(targetId);
        if (!targetUser) return sendJson(res, 404, { error: '玩家不存在' });

        if (req.method === 'GET') {
          const row = db
            .prepare('SELECT data, updated_at FROM saves WHERE user_id = ?')
            .get(targetId);
          return sendJson(res, 200, {
            user: targetUser,
            save: row ? JSON.parse(row.data) : null,
            updatedAt: row?.updated_at ?? null,
          });
        }

        if (req.method === 'PUT') {
          const body = await readJsonBody(req);
          if (!body.save || typeof body.save !== 'object') {
            return sendJson(res, 400, { error: '存档数据无效' });
          }
          const now = new Date().toISOString();
          db.prepare(
            `INSERT INTO saves (user_id, data, updated_at) VALUES (?, ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
          ).run(targetId, JSON.stringify(body.save), now);
          return sendJson(res, 200, { ok: true, updatedAt: now });
        }
      }

      const delMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
      if (delMatch && req.method === 'DELETE') {
        const targetId = Number(delMatch[1]);
        const targetUser = db.prepare('SELECT id, role FROM users WHERE id = ?').get(targetId);
        if (!targetUser) return sendJson(res, 404, { error: '用户不存在' });
        if (targetUser.role === 'admin') {
          return sendJson(res, 400, { error: '不能删除管理员账号' });
        }
        db.prepare('DELETE FROM saves WHERE user_id = ?').run(targetId);
        db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
        return sendJson(res, 200, { ok: true });
      }
    }

    return sendJson(res, 404, { error: 'Not Found' });
  } catch (err) {
    console.error('[api] error:', err);
    return sendJson(res, 500, { error: err instanceof Error ? err.message : 'Server Error' });
  }
});

attachPvpveWebSocket(server, { db, verifyToken });

server.listen(PORT, () => {
  console.log(`[api] Pixel Extraction backend listening on http://localhost:${PORT} (db: ${DB_PATH})`);
});
