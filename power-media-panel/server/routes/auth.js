const express = require('express');
const db = require('../db');
const {
  hashPassword, verifyPassword, publicUser, createSession, destroySession, destroyUserSessions, forgetUserCache, readToken,
  requireAuth, requireAdmin, loginLocked, PANEL_ROLES, loginFailed, loginSucceeded
} = require('../auth');

const router = express.Router();

const cleanUsername = (v) => String(v || '').trim().toLocaleLowerCase('tr').replace(/\s+/g, '');
const validPassword = (p) => typeof p === 'string' && p.trim().length >= 6;
const PW_RULE = 'Şifre en az 6 karakter olmalıdır.';

// ==========================================
// İLK KURULUM & GİRİŞ (herkese açık)
// ==========================================
router.get('/status', async (req, res, next) => {
  try {
    const row = await db.get('SELECT COUNT(*) AS n FROM users');
    res.json({ needsSetup: Number(row.n) === 0 });
  } catch (err) { next(err); }
});

// Sistemde hiç kullanıcı yokken ilk yönetici hesabını oluşturur
router.post('/setup', async (req, res, next) => {
  try {
    const { name, username, password } = req.body || {};
    const row = await db.get('SELECT COUNT(*) AS n FROM users');
    if (Number(row.n) > 0) return res.status(400).json({ error: 'Kurulum zaten tamamlanmış.' });
    if (!name?.trim() || !cleanUsername(username)) return res.status(400).json({ error: 'Ad ve kullanıcı adı zorunludur.' });
    if (!validPassword(password)) return res.status(400).json({ error: PW_RULE });
    const r = await db.run(
      "INSERT INTO users (username, password, name, role, is_admin, panel_role) VALUES (?, ?, ?, ?, 1, 'yonetici')",
      cleanUsername(username), hashPassword(password.trim()), name.trim(), 'Yönetici'
    );
    const user = await db.get('SELECT * FROM users WHERE id = ?', r.lastInsertRowid);
    res.json({ user: publicUser(user), token: await createSession(user.id) });
  } catch (err) { next(err); }
});

router.post('/login', async (req, res, next) => {
  try {
    const username = cleanUsername(req.body?.username);
    const password = String(req.body?.password || '').trim();
    if (!username || !password) return res.status(400).json({ error: 'Kullanıcı adı ve şifre zorunludur.' });

    const key = `${req.ip}|${username}`;
    const wait = loginLocked(key);
    if (wait) return res.status(429).json({ error: `Çok fazla hatalı deneme. ${wait} dakika sonra tekrar deneyin.` });

    const user = await db.get('SELECT * FROM users WHERE username = ?', username);
    if (!user || !verifyPassword(password, user.password)) {
      loginFailed(key);
      return res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.' });
    }
    if (!user.active) return res.status(403).json({ error: 'Hesabınız pasif durumda. Yöneticinizle görüşün.' });
    loginSucceeded(key);
    res.json({ user: publicUser(user), token: await createSession(user.id) });
  } catch (err) { next(err); }
});

// ==========================================
// OTURUM SAHİBİ
// ==========================================
router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    await destroySession(readToken(req));
    res.json({ success: true });
  } catch (err) { next(err); }
});

router.put('/me/password', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const user = await db.get('SELECT * FROM users WHERE id = ?', req.user.id);
    if (!verifyPassword(String(currentPassword || '').trim(), user.password)) return res.status(400).json({ error: 'Mevcut şifre hatalı.' });
    if (!validPassword(newPassword)) return res.status(400).json({ error: PW_RULE });
    await db.run('UPDATE users SET password = ? WHERE id = ?', hashPassword(newPassword.trim()), user.id);
    await destroyUserSessions(user.id, readToken(req)); // diğer cihazlardan çıkış
    res.json({ success: true, message: 'Şifreniz güncellendi.' });
  } catch (err) { next(err); }
});

// ==========================================
// EKİP YÖNETİMİ (yönetici)
// ==========================================
router.get('/users', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const rows = await db.all('SELECT id, username, name, role, phone, is_admin, panel_role, active, created_at FROM users ORDER BY active DESC, name COLLATE NOCASE');
    res.json({ data: rows.map(u => ({ ...publicUser(u), active: Boolean(u.active), created_at: u.created_at })), roles: PANEL_ROLES });
  } catch (err) { next(err); }
});

router.post('/users', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { name, username, password, role, phone } = req.body || {};
    const panelRole = PANEL_ROLES[req.body?.panel_role] ? req.body.panel_role : (req.body?.is_admin ? 'yonetici' : 'personel');
    const uname = cleanUsername(username);
    if (!name?.trim() || !uname) return res.status(400).json({ error: 'Ad ve kullanıcı adı zorunludur.' });
    if (!validPassword(password)) return res.status(400).json({ error: PW_RULE });
    if (await db.get('SELECT id FROM users WHERE username = ?', uname)) return res.status(400).json({ error: 'Bu kullanıcı adı kullanılıyor.' });
    const r = await db.run(
      'INSERT INTO users (username, password, name, role, phone, is_admin, panel_role) VALUES (?, ?, ?, ?, ?, ?, ?)',
      uname, hashPassword(password.trim()), name.trim(), (role || '').trim() || PANEL_ROLES[panelRole], (phone || '').trim() || null,
      panelRole === 'yonetici' ? 1 : 0, panelRole
    );
    res.json({ success: true, id: r.lastInsertRowid, message: `${name.trim()} ekibe eklendi. Kullanıcı adı: ${uname}` });
  } catch (err) { next(err); }
});

router.put('/users/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const user = await db.get('SELECT * FROM users WHERE id = ?', req.params.id);
    if (!user) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    const b = { ...(req.body || {}) };
    const isSelf = Number(user.id) === req.user.id;
    // Panel rolü yönetici yetkisini de belirler
    if (b.panel_role !== undefined) {
      if (!PANEL_ROLES[b.panel_role]) return res.status(400).json({ error: 'Geçersiz rol.' });
      b.is_admin = b.panel_role === 'yonetici';
    } else if (b.is_admin !== undefined) {
      b.panel_role = b.is_admin ? 'yonetici' : (user.panel_role === 'yonetici' ? 'personel' : user.panel_role);
    }

    if (isSelf && (b.is_admin === false || b.active === false)) {
      return res.status(400).json({ error: 'Kendi yönetici yetkinizi kaldıramaz veya hesabınızı pasifleştiremezsiniz.' });
    }
    if (user.is_admin && (b.is_admin === false || b.active === false)) {
      const admins = await db.get('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1 AND active = 1');
      if (Number(admins.n) <= 1) return res.status(400).json({ error: 'Sistemde en az bir aktif yönetici kalmalıdır.' });
    }

    const sets = [];
    const args = [];
    if (b.name !== undefined) { sets.push('name = ?'); args.push(String(b.name).trim() || user.name); }
    if (b.role !== undefined) { sets.push('role = ?'); args.push(String(b.role || '').trim() || null); }
    if (b.phone !== undefined) { sets.push('phone = ?'); args.push(String(b.phone || '').trim() || null); }
    if (b.is_admin !== undefined) { sets.push('is_admin = ?'); args.push(b.is_admin ? 1 : 0); }
    if (b.panel_role !== undefined) { sets.push('panel_role = ?'); args.push(b.panel_role); }
    if (b.active !== undefined) { sets.push('active = ?'); args.push(b.active ? 1 : 0); }
    if (b.password) {
      if (!validPassword(b.password)) return res.status(400).json({ error: PW_RULE });
      sets.push('password = ?'); args.push(hashPassword(b.password.trim()));
    }
    if (sets.length) await db.run(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, ...args, user.id);
    // Yetki, şifre veya durum değiştiyse açık oturumları kapat
    const adminChanged = b.is_admin !== undefined && Boolean(b.is_admin) !== Boolean(user.is_admin);
    if (b.password || b.active === false || adminChanged) {
      await destroyUserSessions(user.id, isSelf ? readToken(req) : null);
    } else {
      forgetUserCache(user.id);
    }
    res.json({ success: true, message: 'Personel bilgileri güncellendi.' });
  } catch (err) { next(err); }
});

module.exports = router;
