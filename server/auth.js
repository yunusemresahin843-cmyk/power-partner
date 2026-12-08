const crypto = require('crypto');
const db = require('./db');

// ==========================================
// ŞİFRE HASH (scrypt) — eski düz metin şifreler ilk girişte otomatik hash'lenir
// ==========================================
const HASH_PREFIX = 'scrypt$';

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `${HASH_PREFIX}${salt}$${hash}`;
}

function isHashed(stored) {
  return typeof stored === 'string' && stored.startsWith(HASH_PREFIX);
}

function verifyPassword(plain, stored) {
  if (!stored) return false;
  if (!isHashed(stored)) {
    // Eski düz metin kayıt
    const a = Buffer.from(String(plain));
    const b = Buffer.from(String(stored));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const [, salt, hash] = stored.split('$');
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(String(plain), salt, expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

// ==========================================
// OTURUM (SESSION) YÖNETİMİ
// ==========================================
const SESSION_DAYS = 30;
const sessionCache = new Map(); // tokenHash -> { user, cachedAt }
const CACHE_MS = 5 * 60 * 1000;

const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await db.run(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
    sha256(token), userId, expires
  );
  return token;
}

async function resolveSession(token) {
  if (!token) return null;
  const key = sha256(token);
  const cached = sessionCache.get(key);
  if (cached && Date.now() - cached.cachedAt < CACHE_MS) return cached.user;

  const row = await db.get(`
    SELECT u.id, u.username, u.name, u.role, u.person, s.expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `, key);
  if (!row || new Date(row.expires_at) < new Date()) {
    sessionCache.delete(key);
    return null;
  }
  const user = { id: row.id, username: row.username, name: row.name, role: row.role, person: row.person };
  sessionCache.set(key, { user, cachedAt: Date.now() });
  return user;
}

async function destroySession(token) {
  if (!token) return;
  const key = sha256(token);
  sessionCache.delete(key);
  await db.run('DELETE FROM sessions WHERE token_hash = ?', key);
}

// Kullanıcı silindiğinde / şifresi değiştiğinde oturumlarını düşür
async function destroyUserSessions(userId) {
  await db.run('DELETE FROM sessions WHERE user_id = ?', userId);
  for (const [k, v] of sessionCache) if (v.user.id === Number(userId)) sessionCache.delete(k);
}

function readToken(req) {
  return req.get('x-session-token') || '';
}

async function requireAuth(req, res, next) {
  try {
    const user = await resolveSession(readToken(req));
    if (!user) return res.status(401).json({ error: 'Oturum süresi doldu, lütfen tekrar giriş yapın.', code: 'AUTH_REQUIRED' });
    req.user = user;
    next();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Bu işlem yalnızca yönetici içindir.' });
  }
  next();
}

module.exports = {
  hashPassword,
  verifyPassword,
  isHashed,
  createSession,
  destroySession,
  destroyUserSessions,
  readToken,
  requireAuth,
  requireAdmin
};
