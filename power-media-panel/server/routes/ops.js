const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAdmin } = require('../auth');

// ==========================================
// TARİH YARDIMCILARI (Europe/Istanbul)
// ==========================================
const TZ = 'Europe/Istanbul';

function todayTR() {
  return new Date().toLocaleDateString('en-CA', { timeZone: TZ });
}

function nowTR() {
  const d = new Date();
  const date = d.toLocaleDateString('en-CA', { timeZone: TZ });
  const time = d.toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  return `${date} ${time}`;
}

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Number(n));
  return d.toISOString().slice(0, 10);
}

// 1 = Pazartesi ... 7 = Pazar
function isoWeekday(dateStr) {
  const day = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

function weekStart(dateStr) {
  return addDays(dateStr, 1 - isoWeekday(dateStr));
}

function diffDays(a, b) {
  return Math.round((new Date(`${a}T00:00:00Z`) - new Date(`${b}T00:00:00Z`)) / 86400000);
}

// Pazar gününe denk gelen rutin işi Pazartesiye kaydır
function skipSunday(dateStr) {
  return isoWeekday(dateStr) === 7 ? addDays(dateStr, 1) : dateStr;
}

const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const toDate = (v) => (isDate(v) ? v : (typeof v === 'string' && isDate(v.slice(0, 10)) ? v.slice(0, 10) : null));
const toInt = (v, fallback = null) => {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : fallback;
};
const str = (v, max = 2000) => (v === null || v === undefined ? null : String(v).trim().slice(0, max) || null);

function parseJson(v, fallback) {
  if (!v) return fallback;
  try { return JSON.parse(v); } catch { return fallback; }
}

function parsePostingDays(v) {
  const arr = Array.isArray(v) ? v : parseJson(v, []);
  return [...new Set(arr.map(Number).filter(n => n >= 1 && n <= 7))].sort();
}

const TASK_TYPES = {
  ziyaret: { label: 'Müşteri Ziyareti', userCol: 'pr_user_id', nextCol: 'next_visit_date', intervalCol: 'visit_interval_days' },
  cekim: { label: 'Çekim', userCol: 'shoot_user_id', nextCol: 'next_shoot_date', intervalCol: 'shoot_interval_days' },
  icerik: { label: 'İçerik / Paylaşım', userCol: 'editor_user_id' },
  lojistik: { label: 'Ulaşım / Lojistik' },
  satis: { label: 'Satış Ziyareti' },
  diger: { label: 'Diğer' }
};

const CLIENT_STATUSES = ['aktif', 'kurulum', 'donduruldu', 'ayrildi'];
const GOAL_STATUSES = "('aktif','kurulum','donduruldu')";

// Tüm ajans uçlarından önce tabloların hazır olduğundan emin ol
router.use(async (req, res, next) => {
  try {
    await db.ready;
    next();
  } catch (err) {
    next(err);
  }
});

// ==========================================
// RUTİN GÖREV ÜRETİCİ (14 günlük ziyaret & çekim döngüsü)
// ==========================================
let lastRoutineRun = 0;
const ROUTINE_HORIZON_DAYS = 7;

async function ensureRoutineTasks(force = false) {
  const now = Date.now();
  if (!force && now - lastRoutineRun < 60 * 1000) return;
  lastRoutineRun = now;

  const horizon = addDays(todayTR(), ROUTINE_HORIZON_DAYS);
  const [clients, openRoutine] = await Promise.all([
    db.all(`SELECT * FROM clients WHERE status = 'aktif'`),
    db.all(`SELECT client_id, type FROM tasks WHERE origin = 'rutin' AND status = 'bekliyor'`)
  ]);
  const openSet = new Set(openRoutine.map(t => `${t.client_id}:${t.type}`));

  const inserts = [];
  for (const c of clients) {
    for (const type of ['ziyaret', 'cekim']) {
      const cfg = TASK_TYPES[type];
      const next = c[cfg.nextCol];
      if (!next || next > horizon || openSet.has(`${c.id}:${type}`)) continue;
      inserts.push({
        sql: `INSERT INTO tasks (client_id, type, title, location, assigned_user_id, due_date, status, origin)
              SELECT ?, ?, ?, ?, ?, ?, 'bekliyor', 'rutin'
              WHERE NOT EXISTS (SELECT 1 FROM tasks WHERE client_id = ? AND type = ? AND origin = 'rutin' AND status = 'bekliyor')`,
        args: [c.id, type, `${type === 'ziyaret' ? 'Rutin Ziyaret' : 'Rutin Çekim'} — ${c.name}`, c.address || c.district || null, c[cfg.userCol] || null, next, c.id, type]
      });
    }
  }
  if (inserts.length) await db.batch(inserts);
}

// Yeni müşteri için 14 günlük pencerede en az yoğun günü seç (iş yükü dengeleme)
async function leastBusyDate(type, assignedUserId, start, windowDays) {
  const end = addDays(start, windowDays - 1);
  const [taskRows, clientRows] = await Promise.all([
    db.all(`SELECT due_date, COUNT(*) AS n FROM tasks
            WHERE type = ? AND status = 'bekliyor' AND due_date BETWEEN ? AND ?
              AND (? IS NULL OR assigned_user_id = ?)
            GROUP BY due_date`, type, start, end, assignedUserId, assignedUserId),
    db.all(`SELECT ${TASK_TYPES[type].nextCol} AS d, COUNT(*) AS n FROM clients
            WHERE status = 'aktif' AND ${TASK_TYPES[type].nextCol} BETWEEN ? AND ?
            GROUP BY d`, start, end)
  ]);
  const load = {};
  taskRows.forEach(r => { load[r.due_date] = (load[r.due_date] || 0) + Number(r.n); });
  clientRows.forEach(r => { load[r.d] = Math.max(load[r.d] || 0, Number(r.n)); });

  let best = null;
  for (let i = 0; i < windowDays; i++) {
    const d = addDays(start, i);
    if (isoWeekday(d) === 7) continue;
    const n = load[d] || 0;
    if (best === null || n < best.n) best = { d, n };
  }
  return best ? best.d : skipSunday(start);
}

// ==========================================
// ORTAK SORGULAR
// ==========================================
const TASK_SELECT = `
  SELECT t.*,
         COALESCE(c.name, p.name) AS client_name, COALESCE(c.address, p.address) AS client_address,
         COALESCE(c.district, p.district) AS client_district,
         COALESCE(c.contact_name, p.contact_name) AS client_contact_name, COALESCE(c.contact_phone, p.phone) AS client_contact_phone,
         COALESCE(c.instagram, p.instagram) AS client_instagram, c.drive_link AS client_drive_link,
         p.status AS prospect_status,
         u.name AS assigned_name, u.role AS assigned_role,
         cu.name AS created_by_name, du.name AS completed_by_name
  FROM tasks t
  LEFT JOIN clients c ON c.id = t.client_id
  LEFT JOIN prospects p ON p.id = t.prospect_id
  LEFT JOIN users u ON u.id = t.assigned_user_id
  LEFT JOIN users cu ON cu.id = t.created_by
  LEFT JOIN users du ON du.id = t.completed_by
`;

function hydrateTask(t) {
  if (!t) return t;
  return { ...t, report: parseJson(t.report, null) };
}

function canEditTask(user, task) {
  if (!user || !task) return false;
  if (user.is_admin) return true;
  const uid = Number(user.id);
  return Number(task.assigned_user_id) === uid || Number(task.created_by) === uid || !task.assigned_user_id;
}

async function getSetting(key, fallback) {
  const row = await db.get('SELECT value FROM settings WHERE key = ?', key);
  return row?.value ?? fallback;
}

// ==========================================
// META: Personel listesi, görev türleri, hedef
// ==========================================
router.get('/meta', async (req, res) => {
  try {
    const [staff, target, deadline, goalRow] = await Promise.all([
      db.all('SELECT id, name, username, role, is_admin FROM users WHERE active = 1 ORDER BY name COLLATE NOCASE'),
      getSetting('agency_goal_target', '30'),
      getSetting('agency_goal_deadline', `${todayTR().slice(0, 4)}-12-31`),
      db.get(`SELECT COUNT(*) AS n FROM clients WHERE status IN ${GOAL_STATUSES}`)
    ]);
    res.json({
      staff,
      taskTypes: Object.fromEntries(Object.entries(TASK_TYPES).map(([k, v]) => [k, v.label])),
      goal: { target: Number(target) || 30, deadline, current: Number(goalRow?.n || 0), daysLeft: Math.max(0, diffDays(deadline, todayTR())) },
      today: todayTR(),
      me: req.user
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/goal', requireAdmin, async (req, res) => {
  try {
    const target = toInt(req.body.target);
    const deadline = toDate(req.body.deadline);
    const stmts = [];
    if (target && target > 0) stmts.push({ sql: `INSERT INTO settings (key, value) VALUES ('agency_goal_target', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, args: [String(target)] });
    if (deadline) stmts.push({ sql: `INSERT INTO settings (key, value) VALUES ('agency_goal_deadline', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, args: [deadline] });
    if (stmts.length) await db.batch(stmts);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// MÜŞTERİLER (Sözleşmeli İşletmeler)
// ==========================================
const CLIENT_FIELDS = {
  name: v => str(v, 200),
  sector: v => str(v, 100),
  district: v => str(v, 100),
  address: v => str(v, 500),
  contact_name: v => str(v, 120),
  contact_phone: v => str(v, 40),
  instagram: v => str(v, 200),
  other_socials: v => str(v, 500),
  drive_link: v => str(v, 1000),
  package_name: v => str(v, 120),
  monthly_fee: v => (v === '' || v === null || v === undefined ? null : Number(v) || 0),
  contract_start: toDate,
  contract_end: toDate,
  weekly_posts: v => Math.max(0, toInt(v, 0)),
  weekly_reels: v => Math.max(0, toInt(v, 0)),
  weekly_stories: v => Math.max(0, toInt(v, 0)),
  posting_days: v => JSON.stringify(parsePostingDays(v)),
  visit_interval_days: v => Math.min(90, Math.max(1, toInt(v, 14))),
  shoot_interval_days: v => Math.min(90, Math.max(1, toInt(v, 14))),
  next_visit_date: toDate,
  next_shoot_date: toDate,
  pr_user_id: v => toInt(v),
  shoot_user_id: v => toInt(v),
  editor_user_id: v => toInt(v),
  status: v => (CLIENT_STATUSES.includes(v) ? v : 'aktif'),
  notes: v => str(v, 4000),
  source_prospect_id: v => toInt(v)
};

function pickClientFields(body) {
  const out = {};
  for (const [k, fn] of Object.entries(CLIENT_FIELDS)) {
    if (Object.prototype.hasOwnProperty.call(body, k)) out[k] = fn(body[k]);
  }
  return out;
}

async function clientStats(clientIds) {
  if (!clientIds.length) return {};
  const ws = weekStart(todayTR());
  const placeholders = clientIds.map(() => '?').join(',');
  const [lastDone, openTasks, weekLogs] = await Promise.all([
    db.all(`SELECT client_id, type, MAX(completed_at) AS last FROM tasks
            WHERE status = 'tamamlandi' AND type IN ('ziyaret','cekim') AND client_id IN (${placeholders})
            GROUP BY client_id, type`, ...clientIds),
    db.all(`SELECT client_id, COUNT(*) AS n FROM tasks
            WHERE status = 'bekliyor' AND client_id IN (${placeholders}) GROUP BY client_id`, ...clientIds),
    db.all(`SELECT client_id, content_type, COUNT(*) AS n FROM content_logs
            WHERE log_date >= ? AND client_id IN (${placeholders}) GROUP BY client_id, content_type`, ws, ...clientIds)
  ]);
  const stats = {};
  const s = (id) => (stats[id] = stats[id] || { last_visit: null, last_shoot: null, open_tasks: 0, week: { post: 0, reels: 0, story: 0 } });
  lastDone.forEach(r => { s(r.client_id)[r.type === 'ziyaret' ? 'last_visit' : 'last_shoot'] = r.last; });
  openTasks.forEach(r => { s(r.client_id).open_tasks = Number(r.n); });
  weekLogs.forEach(r => { s(r.client_id).week[r.content_type] = Number(r.n); });
  return stats;
}

router.get('/clients', async (req, res) => {
  try {
    await ensureRoutineTasks();
    const { status } = req.query;
    let sql = `
      SELECT c.*, pu.name AS pr_name, su.name AS shoot_name, eu.name AS editor_name
      FROM clients c
      LEFT JOIN users pu ON pu.id = c.pr_user_id
      LEFT JOIN users su ON su.id = c.shoot_user_id
      LEFT JOIN users eu ON eu.id = c.editor_user_id
    `;
    const args = [];
    if (status && status !== 'hepsi') {
      sql += ' WHERE c.status = ?';
      args.push(status);
    }
    sql += ` ORDER BY CASE c.status WHEN 'kurulum' THEN 0 WHEN 'aktif' THEN 1 WHEN 'donduruldu' THEN 2 ELSE 3 END, c.name COLLATE NOCASE`;
    const clients = await db.all(sql, ...args);
    const stats = await clientStats(clients.map(c => c.id));
    res.json({
      data: clients.map(c => ({
        ...c,
        posting_days: parsePostingDays(c.posting_days),
        ...(stats[c.id] || { last_visit: null, last_shoot: null, open_tasks: 0, week: { post: 0, reels: 0, story: 0 } })
      }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/clients/:id', async (req, res) => {
  try {
    const client = await db.get(`
      SELECT c.*, pu.name AS pr_name, su.name AS shoot_name, eu.name AS editor_name
      FROM clients c
      LEFT JOIN users pu ON pu.id = c.pr_user_id
      LEFT JOIN users su ON su.id = c.shoot_user_id
      LEFT JOIN users eu ON eu.id = c.editor_user_id
      WHERE c.id = ?`, req.params.id);
    if (!client) return res.status(404).json({ error: 'Müşteri bulunamadı.' });

    const [tasks, logs, stats] = await Promise.all([
      db.all(`${TASK_SELECT} WHERE t.client_id = ?
              ORDER BY CASE t.status WHEN 'bekliyor' THEN 0 ELSE 1 END,
                       CASE t.status WHEN 'bekliyor' THEN t.due_date END ASC,
                       COALESCE(t.completed_at, t.due_date) DESC
              LIMIT 150`, client.id),
      db.all(`SELECT l.*, u.name AS user_name FROM content_logs l LEFT JOIN users u ON u.id = l.user_id
              WHERE l.client_id = ? AND l.log_date >= ? ORDER BY l.log_date DESC, l.id DESC`, client.id, addDays(todayTR(), -60)),
      clientStats([client.id])
    ]);

    res.json({
      client: { ...client, posting_days: parsePostingDays(client.posting_days), ...(stats[client.id] || {}) },
      tasks: tasks.map(hydrateTask),
      contentLogs: logs
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function createClientRecord(fields, user) {
  if (!fields.name) throw Object.assign(new Error('İşletme adı zorunludur.'), { status: 400 });
  const today = todayTR();
  const status = fields.status || 'aktif';
  const data = {
    weekly_posts: 3, weekly_reels: 2, weekly_stories: 0, posting_days: '[1,2,3,4,5]',
    visit_interval_days: 14, shoot_interval_days: 14, contract_start: today,
    ...fields,
    status
  };
  if (!data.contract_end && data.contract_start) data.contract_end = addDays(addDays(data.contract_start, 365), -1);

  // İlk ziyaret/çekim tarihi verilmediyse önümüzdeki günlerde en boş güne yerleştir
  if (status === 'aktif') {
    if (!data.next_visit_date) data.next_visit_date = await leastBusyDate('ziyaret', data.pr_user_id || null, addDays(today, 1), Math.min(data.visit_interval_days, 14));
    if (!data.next_shoot_date) data.next_shoot_date = await leastBusyDate('cekim', data.shoot_user_id || null, addDays(today, 1), Math.min(data.shoot_interval_days, 14));
  }

  const cols = Object.keys(data);
  const result = await db.run(
    `INSERT INTO clients (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    ...cols.map(k => data[k])
  );

  // Aday işletmeden geldiyse adayı "sözleşme imzalandı" olarak işaretle
  if (data.source_prospect_id) {
    await db.batch([
      { sql: `UPDATE prospects SET status = 'sozlesme', client_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, args: [result.lastInsertRowid, data.source_prospect_id] },
      { sql: `INSERT INTO prospect_notes (prospect_id, user_id, text, status_change) VALUES (?, ?, ?, 'sozlesme')`, args: [data.source_prospect_id, user?.id || null, 'Yıllık sözleşme imzalandı, müşteri listesine eklendi.'] }
    ]);
  }
  return result.lastInsertRowid;
}

router.post('/clients', requireAdmin, async (req, res) => {
  try {
    const id = await createClientRecord(pickClientFields(req.body), req.user);
    await ensureRoutineTasks(true);
    const client = await db.get('SELECT * FROM clients WHERE id = ?', id);
    res.json({ success: true, data: client, message: `${client.name} müşteri listesine eklendi.` });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// Tüm (veya seçili) aktif müşterilerin paylaşım günlerini tek seferde değiştir
router.put('/content/posting-days', requireAdmin, async (req, res) => {
  try {
    const days = parsePostingDays(req.body.days);
    if (!days.length) return res.status(400).json({ error: 'En az bir gün seçin.' });
    const ids = Array.isArray(req.body.client_ids) ? req.body.client_ids.map(Number).filter(Boolean) : [];
    const r = ids.length
      ? await db.run(`UPDATE clients SET posting_days = ?, updated_at = CURRENT_TIMESTAMP WHERE id IN (${ids.map(() => '?').join(',')})`, JSON.stringify(days), ...ids)
      : await db.run(`UPDATE clients SET posting_days = ?, updated_at = CURRENT_TIMESTAMP WHERE status = 'aktif'`, JSON.stringify(days));
    res.json({ success: true, message: `${r.changes} müşterinin paylaşım günleri güncellendi.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/clients/:id', requireAdmin, async (req, res) => {
  try {
    const existing = await db.get('SELECT * FROM clients WHERE id = ?', req.params.id);
    if (!existing) return res.status(404).json({ error: 'Müşteri bulunamadı.' });
    const fields = pickClientFields(req.body);
    delete fields.source_prospect_id;
    if (fields.name === null) delete fields.name;

    // Kurulumdan aktife geçerken rutin tarihleri planla
    const becomingActive = fields.status === 'aktif' && existing.status !== 'aktif';
    if (becomingActive) {
      const today = todayTR();
      const merged = { ...existing, ...fields };
      if (!merged.next_visit_date || merged.next_visit_date < today) fields.next_visit_date = await leastBusyDate('ziyaret', merged.pr_user_id || null, addDays(today, 1), 14);
      if (!merged.next_shoot_date || merged.next_shoot_date < today) fields.next_shoot_date = await leastBusyDate('cekim', merged.shoot_user_id || null, addDays(today, 1), 14);
    }

    const cols = Object.keys(fields);
    if (cols.length) {
      await db.run(
        `UPDATE clients SET ${cols.map(c => `${c} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        ...cols.map(k => fields[k]), existing.id
      );
    }

    // Açık rutin görevleri yeni sorumlu / tarih ile senkronize et
    const stmts = [];
    for (const type of ['ziyaret', 'cekim']) {
      const cfg = TASK_TYPES[type];
      if (cfg.userCol in fields && fields[cfg.userCol] !== existing[cfg.userCol]) {
        stmts.push({ sql: `UPDATE tasks SET assigned_user_id = ?, updated_at = CURRENT_TIMESTAMP WHERE client_id = ? AND type = ? AND origin = 'rutin' AND status = 'bekliyor'`, args: [fields[cfg.userCol], existing.id, type] });
      }
      if (cfg.nextCol in fields && fields[cfg.nextCol] && fields[cfg.nextCol] !== existing[cfg.nextCol]) {
        stmts.push({ sql: `UPDATE tasks SET due_date = ?, updated_at = CURRENT_TIMESTAMP WHERE client_id = ? AND type = ? AND origin = 'rutin' AND status = 'bekliyor'`, args: [fields[cfg.nextCol], existing.id, type] });
      }
    }
    if ('editor_user_id' in fields && fields.editor_user_id !== existing.editor_user_id) {
      stmts.push({ sql: `UPDATE tasks SET assigned_user_id = ? WHERE client_id = ? AND type = 'icerik' AND status = 'bekliyor' AND (assigned_user_id IS NULL OR assigned_user_id = ?)`, args: [fields.editor_user_id, existing.id, existing.editor_user_id] });
    }
    // Pasife alınan müşterinin açık rutin görevlerini iptal et
    if (fields.status && fields.status !== 'aktif' && existing.status === 'aktif') {
      stmts.push({ sql: `UPDATE tasks SET status = 'iptal', completion_note = 'Müşteri pasife alındı', updated_at = CURRENT_TIMESTAMP WHERE client_id = ? AND origin = 'rutin' AND status = 'bekliyor'`, args: [existing.id] });
    }
    if (stmts.length) await db.batch(stmts);

    await ensureRoutineTasks(true);
    const client = await db.get('SELECT * FROM clients WHERE id = ?', existing.id);
    res.json({ success: true, data: client, message: 'Müşteri bilgileri güncellendi.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/clients/:id', requireAdmin, async (req, res) => {
  try {
    const client = await db.get('SELECT id, name FROM clients WHERE id = ?', req.params.id);
    if (!client) return res.status(404).json({ error: 'Müşteri bulunamadı.' });
    await db.batch([
      { sql: 'DELETE FROM content_logs WHERE client_id = ?', args: [client.id] },
      { sql: 'DELETE FROM tasks WHERE client_id = ?', args: [client.id] },
      { sql: 'DELETE FROM clients WHERE id = ?', args: [client.id] }
    ]);
    res.json({ success: true, message: `${client.name} ve tüm geçmişi silindi.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// GÖREVLER
// ==========================================
router.get('/tasks', async (req, res) => {
  try {
    await ensureRoutineTasks();
    const { scope, user_id, from, to, status, client_id, type } = req.query;
    const where = [];
    const args = [];
    if (scope === 'mine') { where.push('t.assigned_user_id = ?'); args.push(req.user.id); }
    else if (user_id === 'none') { where.push('t.assigned_user_id IS NULL'); }
    else if (user_id) { where.push('t.assigned_user_id = ?'); args.push(toInt(user_id)); }
    if (isDate(from)) { where.push('t.due_date >= ?'); args.push(from); }
    if (isDate(to)) { where.push('t.due_date <= ?'); args.push(to); }
    if (status) { where.push('t.status = ?'); args.push(status); }
    if (client_id) { where.push('t.client_id = ?'); args.push(toInt(client_id)); }
    if (type && TASK_TYPES[type]) { where.push('t.type = ?'); args.push(type); }

    const rows = await db.all(
      `${TASK_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY t.due_date IS NULL, t.due_date ASC, t.due_time IS NULL, t.due_time ASC, t.id ASC
       LIMIT 1000`,
      ...args
    );
    res.json({ data: rows.map(hydrateTask) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Kişinin günü: gecikmiş / bugün / yaklaşan görevler + editör ve saha bilgileri
router.get('/my-day', async (req, res) => {
  try {
    await ensureRoutineTasks();
    const today = todayTR();
    const uid = req.user.id;
    const [open, doneToday, editorCount, unassigned] = await Promise.all([
      db.all(`${TASK_SELECT} WHERE t.assigned_user_id = ? AND t.status = 'bekliyor'
              AND (t.due_date IS NULL OR t.due_date <= ?)
              ORDER BY t.due_date IS NULL, t.due_date ASC, t.due_time IS NULL, t.due_time ASC`, uid, addDays(today, 7)),
      db.all(`${TASK_SELECT} WHERE t.completed_by = ? AND t.status = 'tamamlandi' AND substr(t.completed_at, 1, 10) = ?
              ORDER BY t.completed_at DESC`, uid, today),
      db.get(`SELECT COUNT(*) AS n FROM clients WHERE status = 'aktif' AND editor_user_id = ?`, uid),
      db.get(`SELECT COUNT(*) AS n FROM tasks WHERE status = 'bekliyor' AND assigned_user_id IS NULL`)
    ]);
    const tasks = open.map(hydrateTask);
    const isEditor = Number(editorCount?.n || 0) > 0;
    let contentToday = null;
    if (isEditor) {
      const board = await buildContentBoard(today);
      const mine = board.rows.filter(r => Number(r.editor_user_id) === Number(uid) && r.todayPlanned);
      contentToday = { planned: mine.length, done: mine.filter(r => r.todayDone).length };
    }
    res.json({
      today,
      contentToday,
      overdue: tasks.filter(t => t.due_date && t.due_date < today),
      todayTasks: tasks.filter(t => t.due_date === today),
      upcoming: tasks.filter(t => t.due_date && t.due_date > today),
      undated: tasks.filter(t => !t.due_date),
      doneToday: doneToday.map(hydrateTask),
      isEditor,
      unassignedCount: Number(unassigned?.n || 0)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const TASK_FIELDS = {
  type: v => (TASK_TYPES[v] ? v : 'diger'),
  title: v => str(v, 200),
  description: v => str(v, 4000),
  location: v => str(v, 500),
  client_id: v => toInt(v),
  prospect_id: v => toInt(v),
  assigned_user_id: v => toInt(v),
  due_date: toDate,
  due_time: v => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : null)
};

function pickTaskFields(body) {
  const out = {};
  for (const [k, fn] of Object.entries(TASK_FIELDS)) {
    if (Object.prototype.hasOwnProperty.call(body, k)) out[k] = fn(body[k]);
  }
  return out;
}

router.post('/tasks', async (req, res) => {
  try {
    const f = pickTaskFields(req.body);
    f.type = f.type || 'diger';
    let client = null;
    if (f.client_id) {
      client = await db.get('SELECT * FROM clients WHERE id = ?', f.client_id);
      if (!client) return res.status(400).json({ error: 'Müşteri bulunamadı.' });
    }
    // Sorumlu seçilmediyse müşterinin ilgili personeline ata
    if (!f.assigned_user_id && client && TASK_TYPES[f.type].userCol) {
      f.assigned_user_id = client[TASK_TYPES[f.type].userCol] || null;
    }
    if (!f.title) f.title = `${TASK_TYPES[f.type].label}${client ? ` — ${client.name}` : ''}`;
    if (!f.location && client) f.location = client.address || client.district || null;

    const origin = req.user.is_admin ? 'manuel' : 'talep';
    const cols = [...Object.keys(f), 'origin', 'created_by', 'status'];
    const vals = [...Object.values(f), origin, req.user.id, 'bekliyor'];
    const result = await db.run(
      `INSERT INTO tasks (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...vals
    );
    const task = await db.get(`${TASK_SELECT} WHERE t.id = ?`, result.lastInsertRowid);
    res.json({ success: true, data: hydrateTask(task), message: 'Görev oluşturuldu.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/tasks/:id', async (req, res) => {
  try {
    const task = await db.get('SELECT * FROM tasks WHERE id = ?', req.params.id);
    if (!task) return res.status(404).json({ error: 'Görev bulunamadı.' });
    if (!canEditTask(req.user, task)) return res.status(403).json({ error: 'Bu görevi düzenleme yetkiniz yok.' });

    const f = pickTaskFields(req.body);
    // Personel başkasına devredebilir ama tür ve müşteri yalnızca yöneticide değişir
    if (!req.user.is_admin) { delete f.type; delete f.client_id; }
    if (f.title === null) delete f.title;
    const cols = Object.keys(f);
    if (cols.length) {
      await db.run(
        `UPDATE tasks SET ${cols.map(c => `${c} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        ...cols.map(k => f[k]), task.id
      );
    }
    // Rutin görevin tarihi ertelendiyse müşterinin döngü tarihi de kaysın
    if (task.origin === 'rutin' && f.due_date && task.client_id && TASK_TYPES[task.type]?.nextCol && task.status === 'bekliyor') {
      await db.run(`UPDATE clients SET ${TASK_TYPES[task.type].nextCol} = ? WHERE id = ?`, f.due_date, task.client_id);
    }
    const updated = await db.get(`${TASK_SELECT} WHERE t.id = ?`, task.id);
    res.json({ success: true, data: hydrateTask(updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/tasks/:id/complete', async (req, res) => {
  try {
    const task = await db.get('SELECT * FROM tasks WHERE id = ?', req.params.id);
    if (!task) return res.status(404).json({ error: 'Görev bulunamadı.' });
    if (!canEditTask(req.user, task)) return res.status(403).json({ error: 'Bu görevi tamamlama yetkiniz yok.' });
    if (task.status === 'tamamlandi') return res.status(400).json({ error: 'Görev zaten tamamlanmış.' });

    const today = todayTR();
    const report = (req.body.report && typeof req.body.report === 'object') ? req.body.report : {};
    const cleanReport = {};
    for (const [k, v] of Object.entries(report)) {
      if (v === null || v === undefined || v === '') continue;
      cleanReport[k] = typeof v === 'number' ? v : String(v).slice(0, 2000);
    }
    const driveLink = str(req.body.drive_link, 1000);
    const note = str(req.body.completion_note, 4000);

    const stmts = [{
      sql: `UPDATE tasks SET status = 'tamamlandi', completed_at = ?, completed_by = ?, completion_note = ?,
            drive_link = COALESCE(?, drive_link), report = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      args: [nowTR(), req.user.id, note, driveLink, Object.keys(cleanReport).length ? JSON.stringify(cleanReport) : null, task.id]
    }];
    const created = [];
    const client = task.client_id ? await db.get('SELECT * FROM clients WHERE id = ?', task.client_id) : null;

    if (client) {
      const cfg = TASK_TYPES[task.type];
      // Rutin döngü: bir sonraki ziyaret/çekim = bugün + aralık
      if (task.origin === 'rutin' && cfg?.nextCol) {
        stmts.push({ sql: `UPDATE clients SET ${cfg.nextCol} = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, args: [skipSunday(addDays(today, client[cfg.intervalCol] || 14)), client.id] });
      }

      if (task.type === 'ziyaret') {
        const sat = toInt(cleanReport.satisfaction);
        if (sat >= 1 && sat <= 5) stmts.push({ sql: 'UPDATE clients SET satisfaction = ? WHERE id = ?', args: [sat, client.id] });

        // Müşteri ekstra çekim istedi → kameramana talep görevi
        const shootDate = toDate(cleanReport.extra_shoot_date);
        if (shootDate) {
          stmts.push({
            sql: `INSERT INTO tasks (client_id, type, title, description, location, assigned_user_id, due_date, due_time, origin, created_by)
                  VALUES (?, 'cekim', ?, ?, ?, ?, ?, ?, 'talep', ?)`,
            args: [client.id, `Ekstra Çekim — ${client.name}`, cleanReport.extra_shoot_note || 'Ziyaret sırasında müşteri tarafından talep edildi.',
              client.address || client.district || null, client.shoot_user_id || null, shootDate,
              /^\d{2}:\d{2}$/.test(cleanReport.extra_shoot_time || '') ? cleanReport.extra_shoot_time : null, req.user.id]
          });
          created.push('Kameraman için ekstra çekim görevi');
        }
        // Planlanan kampanya → editöre duyuru görevi
        if (cleanReport.campaign) {
          const campaignDate = toDate(cleanReport.campaign_date);
          stmts.push({
            sql: `INSERT INTO tasks (client_id, type, title, description, assigned_user_id, due_date, origin, created_by)
                  VALUES (?, 'icerik', ?, ?, ?, ?, 'talep', ?)`,
            args: [client.id, `Kampanya Duyurusu — ${client.name}`, cleanReport.campaign, client.editor_user_id || null,
              campaignDate ? (addDays(campaignDate, -1) < today ? today : addDays(campaignDate, -1)) : addDays(today, 2), req.user.id]
          });
          created.push('Editör için kampanya duyuru görevi');
        }
      }

      if (task.type === 'cekim' && driveLink && !client.drive_link) {
        stmts.push({ sql: 'UPDATE clients SET drive_link = ? WHERE id = ?', args: [driveLink, client.id] });
      }
    }

    // Satış görüşmesi → aday işletmenin aşamasını güncelle
    const SALES_STAGE = { olumlu: 'gorusuldu', dusunuyor: 'teklif', olumsuz: 'olumsuz' };
    let prospect = null;
    if (task.type === 'satis' && task.prospect_id) {
      prospect = await db.get('SELECT * FROM prospects WHERE id = ?', task.prospect_id);
      if (prospect && SALES_STAGE[cleanReport.result]) {
        stmts.push({ sql: `UPDATE prospects SET status = ?, last_contact_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, args: [SALES_STAGE[cleanReport.result], nowTR(), prospect.id] });
      }
      if (prospect) {
        stmts.push({ sql: `INSERT INTO prospect_notes (prospect_id, user_id, text, status_change) VALUES (?, ?, ?, ?)`, args: [prospect.id, req.user.id, note || 'Saha görüşmesi yapıldı.', SALES_STAGE[cleanReport.result] || null] });
      }
    }

    await db.batch(stmts);
    if (prospect && cleanReport.result === 'sozlesme' && !prospect.client_id) {
      await createClientRecord({
        name: prospect.name, sector: prospect.sector, district: prospect.district, address: prospect.address,
        contact_name: prospect.contact_name, contact_phone: prospect.phone, instagram: prospect.instagram,
        monthly_fee: prospect.offer_amount, notes: prospect.notes, status: 'kurulum', source_prospect_id: prospect.id
      }, req.user);
      created.push('Yeni müşteri kaydı (kurulum bekliyor)');
    }
    await ensureRoutineTasks(true);
    res.json({ success: true, created, message: created.length ? `Görev tamamlandı. Otomatik oluşturuldu: ${created.join(', ')}.` : 'Görev tamamlandı.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/tasks/:id/reopen', async (req, res) => {
  try {
    const task = await db.get('SELECT * FROM tasks WHERE id = ?', req.params.id);
    if (!task) return res.status(404).json({ error: 'Görev bulunamadı.' });
    if (!canEditTask(req.user, task)) return res.status(403).json({ error: 'Yetkiniz yok.' });
    const stmts = [{ sql: `UPDATE tasks SET status = 'bekliyor', completed_at = NULL, completed_by = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, args: [task.id] }];
    // Rutin görev geri alınırsa sonradan üretilen rutin görevi kaldır, döngüyü eski tarihe çek
    const cfg = TASK_TYPES[task.type];
    if (task.origin === 'rutin' && task.client_id && cfg?.nextCol) {
      stmts.push({ sql: `DELETE FROM tasks WHERE client_id = ? AND type = ? AND origin = 'rutin' AND status = 'bekliyor' AND id != ?`, args: [task.client_id, task.type, task.id] });
      stmts.push({ sql: `UPDATE clients SET ${cfg.nextCol} = ? WHERE id = ?`, args: [task.due_date, task.client_id] });
    }
    await db.batch(stmts);
    res.json({ success: true, message: 'Görev yeniden açıldı.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/tasks/:id/cancel', async (req, res) => {
  try {
    const task = await db.get('SELECT * FROM tasks WHERE id = ?', req.params.id);
    if (!task) return res.status(404).json({ error: 'Görev bulunamadı.' });
    if (!canEditTask(req.user, task)) return res.status(403).json({ error: 'Yetkiniz yok.' });
    const stmts = [{ sql: `UPDATE tasks SET status = 'iptal', completion_note = ?, completed_by = ?, completed_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, args: [str(req.body.reason, 1000) || 'İptal edildi', req.user.id, nowTR(), task.id] }];
    const cfg = TASK_TYPES[task.type];
    if (task.origin === 'rutin' && task.client_id && cfg?.nextCol) {
      const client = await db.get('SELECT * FROM clients WHERE id = ?', task.client_id);
      if (client) stmts.push({ sql: `UPDATE clients SET ${cfg.nextCol} = ? WHERE id = ?`, args: [skipSunday(addDays(todayTR(), client[cfg.intervalCol] || 14)), client.id] });
    }
    await db.batch(stmts);
    await ensureRoutineTasks(true);
    res.json({ success: true, message: 'Görev iptal edildi.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/tasks/:id', async (req, res) => {
  try {
    const task = await db.get('SELECT * FROM tasks WHERE id = ?', req.params.id);
    if (!task) return res.status(404).json({ error: 'Görev bulunamadı.' });
    if (!req.user.is_admin && Number(task.created_by) !== Number(req.user.id)) {
      return res.status(403).json({ error: 'Yalnızca yönetici veya görevi oluşturan silebilir.' });
    }
    await db.run('DELETE FROM tasks WHERE id = ?', task.id);
    res.json({ success: true, message: 'Görev silindi.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// İÇERİK TAKİBİ (Editör günlük tikleri)
// ==========================================
async function buildContentBoard(refDate) {
  const today = todayTR();
  const ws = weekStart(refDate);
  const we = addDays(ws, 6);
  const [clients, logs, lastShoots, openContent] = await Promise.all([
    db.all(`SELECT c.id, c.name, c.instagram, c.drive_link, c.weekly_posts, c.weekly_reels, c.weekly_stories,
                   c.posting_days, c.editor_user_id, c.contract_start, c.created_at, u.name AS editor_name
            FROM clients c LEFT JOIN users u ON u.id = c.editor_user_id
            WHERE c.status = 'aktif' ORDER BY c.name COLLATE NOCASE`),
    db.all(`SELECT l.*, u.name AS user_name FROM content_logs l LEFT JOIN users u ON u.id = l.user_id
            WHERE l.log_date BETWEEN ? AND ? ORDER BY l.id`, ws, we),
    db.all(`SELECT client_id, MAX(completed_at) AS last, drive_link FROM tasks
            WHERE type = 'cekim' AND status = 'tamamlandi' GROUP BY client_id`),
    db.all(`SELECT id, client_id, title, description, due_date FROM tasks
            WHERE type = 'icerik' AND status = 'bekliyor' ORDER BY due_date`)
  ]);
  const shootMap = Object.fromEntries(lastShoots.map(r => [r.client_id, r]));
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));

  const rows = clients.map(c => {
    const postingDays = parsePostingDays(c.posting_days);
    const myLogs = logs.filter(l => l.client_id === c.id);
    const counts = { post: 0, reels: 0, story: 0 };
    myLogs.forEach(l => { counts[l.content_type] = (counts[l.content_type] || 0) + 1; });
    const feedTarget = (c.weekly_posts || 0) + (c.weekly_reels || 0);
    const feedDone = counts.post + counts.reels;

    // Bugüne kadar beklenen akış paylaşımı (planlı günlere göre)
    const plannedDates = days.filter(d => postingDays.includes(isoWeekday(d)));
    const perDay = plannedDates.length ? feedTarget / plannedDates.length : 0;
    // Hafta ortasında başlayan müşteri, başlangıçtan önceki günler için "eksik" sayılmaz
    const startDate = [c.contract_start || '', (c.created_at || '').slice(0, 10)].sort().pop();
    const countable = plannedDates.filter(d => d >= startDate);
    const expectedThroughYesterday = Math.min(feedTarget, Math.floor(countable.filter(d => d < today).length * perDay + 1e-9));
    const expectedThroughToday = Math.min(feedTarget, Math.ceil(countable.filter(d => d <= today).length * perDay - 1e-9));
    const todayPlanned = postingDays.includes(isoWeekday(today)) && today >= ws && today <= we;
    const todayDone = myLogs.some(l => l.log_date === today && (l.content_type === 'post' || l.content_type === 'reels'));
    const deficit = Math.max(0, expectedThroughYesterday - feedDone);

    let state = 'tamam';
    if (feedDone >= feedTarget && feedTarget > 0) state = 'hedef_tamam';
    else if (deficit > 0) state = 'eksik';
    else if (todayPlanned && !todayDone && feedDone < expectedThroughToday) state = 'bugun_bekliyor';

    return {
      id: c.id, name: c.name, instagram: c.instagram, drive_link: c.drive_link,
      editor_user_id: c.editor_user_id, editor_name: c.editor_name,
      posting_days: postingDays,
      counts,
      targets: { post: c.weekly_posts || 0, reels: c.weekly_reels || 0, story: c.weekly_stories || 0 },
      feedTarget, feedDone, deficit, todayPlanned, todayDone, state,
      byDay: Object.fromEntries(days.map(d => [d, myLogs.filter(l => l.log_date === d)])),
      lastShoot: shootMap[c.id] ? { date: shootMap[c.id].last, drive_link: shootMap[c.id].drive_link || c.drive_link } : null,
      openContentTasks: openContent.filter(t => t.client_id === c.id)
    };
  });
  return { weekStart: ws, weekEnd: we, today, days, rows };
}

router.get('/content/board', async (req, res) => {
  try {
    const ref = isDate(req.query.date) ? req.query.date : todayTR();
    res.json(await buildContentBoard(ref));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/content/log', async (req, res) => {
  try {
    const clientId = toInt(req.body.client_id);
    const type = ['post', 'reels', 'story'].includes(req.body.content_type) ? req.body.content_type : null;
    if (!clientId || !type) return res.status(400).json({ error: 'Müşteri ve içerik türü zorunludur.' });
    const today = todayTR();
    let logDate = toDate(req.body.log_date) || today;
    if (logDate > today) return res.status(400).json({ error: 'İleri tarihli paylaşım işaretlenemez.' });
    if (!req.user.is_admin && logDate < addDays(today, -7)) {
      return res.status(400).json({ error: 'En fazla 7 gün geriye işaret koyabilirsiniz.' });
    }
    const client = await db.get('SELECT id FROM clients WHERE id = ?', clientId);
    if (!client) return res.status(404).json({ error: 'Müşteri bulunamadı.' });
    const result = await db.run(
      'INSERT INTO content_logs (client_id, log_date, content_type, user_id, note, link) VALUES (?, ?, ?, ?, ?, ?)',
      clientId, logDate, type, req.user.id, str(req.body.note, 1000), str(req.body.link, 1000)
    );
    res.json({ success: true, id: result.lastInsertRowid });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/content/log/:id', async (req, res) => {
  try {
    const log = await db.get('SELECT * FROM content_logs WHERE id = ?', req.params.id);
    if (!log) return res.status(404).json({ error: 'Kayıt bulunamadı.' });
    if (!req.user.is_admin && Number(log.user_id) !== Number(req.user.id)) {
      return res.status(403).json({ error: 'Yalnızca kendi işaretinizi geri alabilirsiniz.' });
    }
    await db.run('DELETE FROM content_logs WHERE id = ?', log.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// YÖNETİCİ PANELİ (Genel durum, hedef, ekip performansı, riskler)
// ==========================================
router.get('/dashboard', requireAdmin, async (req, res) => {
  try {
    await ensureRoutineTasks();
    const today = todayTR();
    const weekAgo = addDays(today, -6);
    const monthPrefix = today.slice(0, 7);
    const [target, deadline] = await Promise.all([
      getSetting('agency_goal_target', '30'),
      getSetting('agency_goal_deadline', `${today.slice(0, 4)}-12-31`)
    ]);

    const [clients, staff, openTasks, weekDone, completedRecent, contentRecent, board] = await Promise.all([
      db.all(`SELECT * FROM clients`),
      db.all(`SELECT id, name, role, username, is_admin FROM users WHERE active = 1 ORDER BY name COLLATE NOCASE`),
      db.all(`${TASK_SELECT} WHERE t.status = 'bekliyor' AND (t.due_date IS NULL OR t.due_date <= ?) ORDER BY t.due_date`, addDays(today, 7)),
      db.all(`SELECT completed_by, type, COUNT(*) AS n FROM tasks
              WHERE status = 'tamamlandi' AND substr(completed_at, 1, 10) >= ? GROUP BY completed_by, type`, weekAgo),
      db.all(`${TASK_SELECT} WHERE t.status = 'tamamlandi' ORDER BY t.completed_at DESC LIMIT 25`),
      db.all(`SELECT l.*, c.name AS client_name, u.name AS user_name FROM content_logs l
              LEFT JOIN clients c ON c.id = l.client_id LEFT JOIN users u ON u.id = l.user_id
              ORDER BY l.id DESC LIMIT 25`),
      buildContentBoard(today)
    ]);
    const [contentWeek, funnelRows] = await Promise.all([
      db.all(`SELECT user_id, COUNT(*) AS n FROM content_logs WHERE log_date >= ? GROUP BY user_id`, weekAgo),
      db.all(`SELECT status, COUNT(*) AS n FROM prospects GROUP BY status`)
    ]);
    const funnel = Object.fromEntries(funnelRows.map(r => [r.status, Number(r.n)]));

    // Hedef
    const goalCount = clients.filter(c => ['aktif', 'kurulum', 'donduruldu'].includes(c.status)).length;
    const goalTarget = Number(target) || 30;
    const daysLeft = Math.max(0, diffDays(deadline, today));
    const remaining = Math.max(0, goalTarget - goalCount);
    const goal = {
      target: goalTarget,
      deadline,
      current: goalCount,
      active: clients.filter(c => c.status === 'aktif').length,
      setup: clients.filter(c => c.status === 'kurulum').length,
      remaining,
      daysLeft,
      perWeekNeeded: daysLeft > 0 ? Math.round((remaining / (daysLeft / 7)) * 10) / 10 : remaining,
      thisMonth: clients.filter(c => (c.created_at || '').slice(0, 7) === monthPrefix).length,
      thisWeek: clients.filter(c => (c.created_at || '').slice(0, 10) >= weekAgo).length,
      monthlyRevenue: clients.filter(c => c.status === 'aktif').reduce((s, c) => s + (Number(c.monthly_fee) || 0), 0)
    };

    // Ekip
    const tasks = openTasks.map(hydrateTask);
    const team = staff.map(u => {
      const mine = tasks.filter(t => Number(t.assigned_user_id) === Number(u.id));
      const doneRows = weekDone.filter(r => Number(r.completed_by) === Number(u.id));
      return {
        ...u,
        today: mine.filter(t => t.due_date === today).length,
        overdue: mine.filter(t => t.due_date && t.due_date < today).length,
        upcoming: mine.filter(t => t.due_date && t.due_date > today).length,
        doneWeek: doneRows.reduce((s, r) => s + Number(r.n), 0),
        doneByType: Object.fromEntries(doneRows.map(r => [r.type, Number(r.n)])),
        contentWeek: Number(contentWeek.find(r => Number(r.user_id) === Number(u.id))?.n || 0),
        // Editörün bugünkü paylaşım işi (paylaşım günü bugün olan müşteriler)
        contentToday: (() => {
          const mine = board.rows.filter(r => Number(r.editor_user_id) === Number(u.id) && r.todayPlanned);
          return { planned: mine.length, done: mine.filter(r => r.todayDone).length };
        })(),
        clients: {
          pr: clients.filter(c => c.status === 'aktif' && Number(c.pr_user_id) === Number(u.id)).length,
          shoot: clients.filter(c => c.status === 'aktif' && Number(c.shoot_user_id) === Number(u.id)).length,
          editor: clients.filter(c => c.status === 'aktif' && Number(c.editor_user_id) === Number(u.id)).length
        }
      };
    }).filter(u => u.today + u.overdue + u.upcoming + u.doneWeek + u.contentWeek + u.clients.pr + u.clients.shoot + u.clients.editor > 0 || !u.is_admin);

    // Riskler
    const risks = [];
    const activeClients = clients.filter(c => c.status === 'aktif');
    tasks.filter(t => t.due_date && t.due_date < today && (t.type === 'ziyaret' || t.type === 'cekim')).forEach(t => {
      risks.push({ level: diffDays(today, t.due_date) > 3 ? 'yuksek' : 'orta', kind: 'gecikme', client_id: t.client_id, client_name: t.client_name, text: `${t.type === 'ziyaret' ? 'Ziyaret' : 'Çekim'} ${diffDays(today, t.due_date)} gün gecikti (${t.assigned_name || 'atanmamış'})` });
    });
    activeClients.filter(c => c.satisfaction && c.satisfaction <= 2).forEach(c => {
      risks.push({ level: 'yuksek', kind: 'memnuniyet', client_id: c.id, client_name: c.name, text: `Son ziyarette memnuniyet düşük (${c.satisfaction}/5)` });
    });
    activeClients.filter(c => c.contract_end && c.contract_end >= today && diffDays(c.contract_end, today) <= 30).forEach(c => {
      risks.push({ level: 'orta', kind: 'sozlesme', client_id: c.id, client_name: c.name, text: `Sözleşme ${diffDays(c.contract_end, today)} gün içinde bitiyor — yenileme görüşmesi` });
    });
    activeClients.filter(c => c.contract_end && c.contract_end < today).forEach(c => {
      risks.push({ level: 'yuksek', kind: 'sozlesme', client_id: c.id, client_name: c.name, text: `Sözleşme süresi ${c.contract_end} tarihinde doldu` });
    });
    activeClients.filter(c => !c.pr_user_id || !c.shoot_user_id || !c.editor_user_id).forEach(c => {
      risks.push({ level: 'orta', kind: 'atama', client_id: c.id, client_name: c.name, text: 'Ekip ataması eksik (halkla ilişkiler / kameraman / editör)' });
    });
    board.rows.filter(r => r.state === 'eksik').forEach(r => {
      risks.push({ level: r.deficit >= 2 ? 'yuksek' : 'orta', kind: 'icerik', client_id: r.id, client_name: r.name, text: `Bu hafta ${r.deficit} paylaşım eksik (${r.feedDone}/${r.feedTarget})` });
    });
    clients.filter(c => c.status === 'kurulum').forEach(c => {
      risks.push({ level: 'orta', kind: 'kurulum', client_id: c.id, client_name: c.name, text: 'Yeni sözleşme: paket ve ekip ataması bekleniyor' });
    });
    risks.sort((a, b) => (a.level === b.level ? 0 : a.level === 'yuksek' ? -1 : 1));

    // Müşteri geri bildirimleri (son ziyaret raporları)
    const feedback = completedRecent
      .map(hydrateTask)
      .filter(t => t.type === 'ziyaret' && t.report)
      .slice(0, 10);

    // Aktivite akışı
    const activity = [
      ...completedRecent.map(t => ({ at: t.completed_at, kind: 'task', type: t.type, who: t.completed_by_name, client: t.client_name, text: t.title, note: t.completion_note })),
      ...contentRecent.map(l => ({ at: `${l.log_date} ${l.created_at ? new Date(`${l.created_at.replace(' ', 'T')}Z`).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : ''}`.trim(), kind: 'content', type: l.content_type, who: l.user_name, client: l.client_name, text: `${l.content_type === 'reels' ? 'Reels' : l.content_type === 'story' ? 'Story' : 'Post'} paylaşıldı`, note: l.note }))
    ].sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 30);

    res.json({
      today,
      goal,
      team,
      todayTasks: tasks.filter(t => t.due_date === today),
      overdue: tasks.filter(t => t.due_date && t.due_date < today),
      unassigned: tasks.filter(t => !t.assigned_user_id),
      content: {
        planned: board.rows.filter(r => r.todayPlanned).length,
        doneToday: board.rows.filter(r => r.todayPlanned && r.todayDone).length,
        behind: board.rows.filter(r => r.state === 'eksik').length,
        weekDone: board.rows.reduce((s, r) => s + r.feedDone, 0),
        weekTarget: board.rows.reduce((s, r) => s + r.feedTarget, 0)
      },
      risks,
      funnel,
      feedback,
      activity
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Sunucu açıkken her saat rutin görevleri üret (kimse paneli açmasa bile hazır olsun)
setInterval(() => { ensureRoutineTasks(true).catch(e => console.warn('[Ajans] Rutin görev üretimi hatası:', e.message)); }, 60 * 60 * 1000).unref();

module.exports = router;
module.exports.createClientRecord = createClientRecord;
module.exports.helpers = { todayTR, nowTR, addDays, toDate, toInt, str, isDate };
