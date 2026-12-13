const crypto = require('crypto');
const db = require('./db');

// ==========================================
// ŞİFRE (scrypt hash)
// ==========================================
function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt$${salt}$${crypto.scryptSync(String(plain), salt, 64).toString('hex')}`;
}

function verifyPassword(plain, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, salt, hash] = stored.split('$');
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(String(plain), salt, expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

// ==========================================
// OTURUMLAR
// ==========================================
const SESSION_DAYS = 30;
const CACHE_MS = 5 * 60 * 1000;
const cache = new Map();
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

// Panel rolleri: her rol yalnızca kendi ekranlarını görür
const PANEL_ROLES = {
  yonetici: 'Yönetici',
  mudur: 'Müdür',
  editor: 'Editör',
  kameraman: 'Kameraman',
  pazarlama: 'Pazarlama',
  personel: 'Personel'
};
const MANAGER_ROLES = ['yonetici', 'mudur'];

function panelRoleOf(u) {
  if (u.is_admin) return 'yonetici';
  return PANEL_ROLES[u.panel_role] && u.panel_role !== 'yonetici' ? u.panel_role : 'personel';
}

function publicUser(u) {
  const panel_role = panelRoleOf(u);
  return {
    id: Number(u.id), username: u.username, name: u.name, role: u.role, phone: u.phone || null,
    is_admin: Boolean(u.is_admin), panel_role, is_manager: MANAGER_ROLES.includes(panel_role)
  };
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await db.run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', sha256(token), userId, expires);
  return token;
}

async function resolveSession(token) {
  if (!token) return null;
  const key = sha256(token);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.user;
  const row = await db.get(`
    SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?`, key);
  if (!row || !row.active || new Date(row.expires_at) < new Date()) {
    cache.delete(key);
    return null;
  }
  const user = publicUser(row);
  cache.set(key, { user, at: Date.now() });
  return user;
}

async function destroySession(token) {
  if (!token) return;
  const key = sha256(token);
  cache.delete(key);
  await db.run('DELETE FROM sessions WHERE token_hash = ?', key);
}

async function destroyUserSessions(userId, exceptToken = null) {
  const keep = exceptToken ? sha256(exceptToken) : '';
  await db.run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', userId, keep);
  for (const [k, v] of cache) if (v.user.id === Number(userId) && k !== keep) cache.delete(k);
}

// Ad/rol değişince önbelleği temizle (oturum açık kalır)
function forgetUserCache(userId) {
  for (const [k, v] of cache) if (v.user.id === Number(userId)) cache.delete(k);
}

const readToken = (req) => req.get('x-session-token') || '';

async function requireAuth(req, res, next) {
  try {
    const user = await resolveSession(readToken(req));
    if (!user) return res.status(401).json({ error: 'Oturum süresi doldu, lütfen tekrar giriş yapın.', code: 'AUTH_REQUIRED' });
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function requireAdmin(req, res, next) {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'Bu işlem yalnızca yönetici içindir.' });
  next();
}

// Yönetici veya müdür
function requireManager(req, res, next) {
  if (!req.user?.is_manager) return res.status(403).json({ error: 'Bu işlem yalnızca yönetici ve müdür içindir.' });
  next();
}

// Yönetici/müdür her zaman geçer; ek olarak belirtilen roller
const requireRoles = (...roles) => (req, res, next) => {
  if (req.user?.is_manager || roles.includes(req.user?.panel_role)) return next();
  return res.status(403).json({ error: 'Bu ekran sizin rolünüz için açık değil.' });
};

// ==========================================
// GİRİŞ DENEMESİ SINIRI (kaba kuvvet koruması)
// ==========================================
const attempts = new Map(); // key -> { count, until }
const MAX_ATTEMPTS = 5;
const LOCK_MS = 5 * 60 * 1000;

function loginLocked(key) {
  const a = attempts.get(key);
  return a && a.until && a.until > Date.now() ? Math.ceil((a.until - Date.now()) / 60000) : 0;
}

function loginFailed(key) {
  const a = attempts.get(key) || { count: 0, until: 0 };
  a.count += 1;
  if (a.count >= MAX_ATTEMPTS) { a.until = Date.now() + LOCK_MS; a.count = 0; }
  attempts.set(key, a);
}

const loginSucceeded = (key) => attempts.delete(key);

module.exports = {
  hashPassword, verifyPassword, publicUser,
  createSession, resolveSession, destroySession, destroyUserSessions, forgetUserCache, readToken,
  requireAuth, requireAdmin, requireManager, requireRoles, PANEL_ROLES,
  loginLocked, loginFailed, loginSucceeded
};
