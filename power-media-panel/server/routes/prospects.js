const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../auth');
const { helpers } = require('./ops');

const { nowTR, toDate, toInt, str } = helpers;
const router = express.Router();

// Satış hunisi aşamaları
const STAGES = ['yeni', 'arandi', 'randevu', 'gorusuldu', 'teklif', 'sozlesme', 'olumsuz'];

const FIELDS = {
  name: v => str(v, 200),
  sector: v => str(v, 100),
  district: v => str(v, 100),
  address: v => str(v, 500),
  contact_name: v => str(v, 120),
  phone: v => str(v, 40),
  instagram: v => str(v, 200),
  status: v => (STAGES.includes(v) ? v : undefined),
  appointment_date: toDate,
  appointment_time: v => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : null),
  assigned_user_id: v => toInt(v),
  offer_amount: v => (v === '' || v == null ? null : Number(v) || 0),
  notes: v => str(v, 4000)
};

function pick(body) {
  const out = {};
  for (const [k, fn] of Object.entries(FIELDS)) {
    if (Object.prototype.hasOwnProperty.call(body, k)) {
      const v = fn(body[k]);
      if (v !== undefined) out[k] = v;
    }
  }
  return out;
}

// Randevu tarihi girildiğinde sorumlunun görev listesine "Satış görüşmesi" düşer
async function syncAppointmentTask(prospect, userId) {
  const open = await db.get(`SELECT id FROM tasks WHERE prospect_id = ? AND type = 'satis' AND status = 'bekliyor'`, prospect.id);
  if (!prospect.appointment_date || ['sozlesme', 'olumsuz'].includes(prospect.status)) {
    if (open) await db.run(`UPDATE tasks SET status = 'iptal', completion_note = 'Randevu kaldırıldı', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, open.id);
    return;
  }
  const assignee = prospect.assigned_user_id || userId;
  if (!prospect.assigned_user_id) await db.run('UPDATE prospects SET assigned_user_id = ? WHERE id = ?', assignee, prospect.id);
  if (open) {
    await db.run(`UPDATE tasks SET due_date = ?, due_time = ?, assigned_user_id = ?, location = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      prospect.appointment_date, prospect.appointment_time, assignee, prospect.address || prospect.district, open.id);
  } else {
    await db.run(`INSERT INTO tasks (prospect_id, type, title, description, location, assigned_user_id, due_date, due_time, origin, created_by)
                  VALUES (?, 'satis', ?, ?, ?, ?, ?, ?, 'manuel', ?)`,
      prospect.id, `Satış Görüşmesi — ${prospect.name}`, prospect.notes, prospect.address || prospect.district,
      assignee, prospect.appointment_date, prospect.appointment_time, userId);
  }
}

const SELECT = `
  SELECT p.*, u.name AS assigned_name, cu.name AS caller_name,
         (SELECT COUNT(*) FROM prospect_notes n WHERE n.prospect_id = p.id) AS note_count,
         (SELECT n.text FROM prospect_notes n WHERE n.prospect_id = p.id ORDER BY n.id DESC LIMIT 1) AS last_note
  FROM prospects p LEFT JOIN users u ON u.id = p.assigned_user_id
  LEFT JOIN users cu ON cu.id = COALESCE(p.caller_user_id, p.created_by)`;

router.get('/', async (req, res, next) => {
  try {
    const rows = await db.all(`${SELECT} ORDER BY
      CASE p.status WHEN 'randevu' THEN 0 WHEN 'teklif' THEN 1 WHEN 'gorusuldu' THEN 2 WHEN 'arandi' THEN 3 WHEN 'yeni' THEN 4 WHEN 'sozlesme' THEN 5 ELSE 6 END,
      p.appointment_date IS NULL, p.appointment_date, p.updated_at DESC`);
    res.json({ data: rows });
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const prospect = await db.get(`${SELECT} WHERE p.id = ?`, req.params.id);
    if (!prospect) return res.status(404).json({ error: 'Aday bulunamadı.' });
    const notes = await db.all(`SELECT n.*, u.name AS user_name FROM prospect_notes n LEFT JOIN users u ON u.id = n.user_id
                                WHERE n.prospect_id = ? ORDER BY n.id DESC`, prospect.id);
    res.json({ prospect, notes });
  } catch (err) { next(err); }
});

router.post('/', async (req, res, next) => {
  try {
    const f = pick(req.body || {});
    if (!f.name) return res.status(400).json({ error: 'İşletme adı zorunludur.' });
    if (!f.status) f.status = f.appointment_date ? 'randevu' : 'yeni';
    if (f.appointment_date) { f.caller_user_id = req.user.id; f.appointment_ok = req.user.is_manager ? 1 : 0; }
    const cols = [...Object.keys(f), 'created_by'];
    const r = await db.run(`INSERT INTO prospects (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...Object.values(f), req.user.id);
    await db.run(`INSERT INTO prospect_notes (prospect_id, user_id, text, status_change) VALUES (?, ?, ?, ?)`, r.lastInsertRowid, req.user.id, 'Aday listeye eklendi.', f.status);
    const prospect = await db.get('SELECT * FROM prospects WHERE id = ?', r.lastInsertRowid);
    await syncAppointmentTask(prospect, req.user.id);
    res.json({ success: true, id: prospect.id, message: `${prospect.name} aday listesine eklendi.` });
  } catch (err) { next(err); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const existing = await db.get('SELECT * FROM prospects WHERE id = ?', req.params.id);
    if (!existing) return res.status(404).json({ error: 'Aday bulunamadı.' });
    const f = pick(req.body || {});
    if (f.name === null) delete f.name;
    // Randevu verildiyse aşamayı otomatik "randevu" yap
    if (f.appointment_date && f.appointment_date !== existing.appointment_date && !f.status && ['yeni', 'arandi'].includes(existing.status)) f.status = 'randevu';
    // Yönetici/müdür randevuyu düzenlediyse "planlandı" sayılır
    if (req.user.is_manager && ('appointment_date' in f || 'assigned_user_id' in f || req.body.appointment_ok)) f.appointment_ok = 1;
    if (!req.user.is_manager) delete f.appointment_ok;
    if (f.appointment_date && !existing.caller_user_id && !req.user.is_manager) f.caller_user_id = req.user.id;
    if (f.status === 'sozlesme' && !existing.client_id) {
      return res.status(400).json({ error: 'Sözleşme aşaması "Müşteriye Dönüştür" ile işaretlenir.' });
    }
    const cols = Object.keys(f);
    if (cols.length) {
      await db.run(`UPDATE prospects SET ${cols.map(c => `${c} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, ...Object.values(f), existing.id);
    }
    if (f.status && f.status !== existing.status) {
      await db.run(`INSERT INTO prospect_notes (prospect_id, user_id, text, status_change) VALUES (?, ?, ?, ?)`, existing.id, req.user.id, str(req.body.note, 2000), f.status);
    }
    const prospect = await db.get('SELECT * FROM prospects WHERE id = ?', existing.id);
    await syncAppointmentTask(prospect, req.user.id);
    res.json({ success: true, message: 'Aday güncellendi.' });
  } catch (err) { next(err); }
});

// Görüşme notu ekle (isteğe bağlı aşama değişikliği ile)
router.post('/:id/notes', async (req, res, next) => {
  try {
    const p = await db.get('SELECT * FROM prospects WHERE id = ?', req.params.id);
    if (!p) return res.status(404).json({ error: 'Aday bulunamadı.' });
    const text = str(req.body.text, 2000);
    const status = STAGES.includes(req.body.status) && req.body.status !== 'sozlesme' ? req.body.status : null;
    if (!text && !status) return res.status(400).json({ error: 'Not veya aşama girin.' });
    await db.run(`INSERT INTO prospect_notes (prospect_id, user_id, text, status_change) VALUES (?, ?, ?, ?)`, p.id, req.user.id, text, status && status !== p.status ? status : null);
    await db.run(`UPDATE prospects SET last_contact_at = ?, status = COALESCE(?, status), updated_at = CURRENT_TIMESTAMP WHERE id = ?`, nowTR(), status, p.id);
    if (status) await syncAppointmentTask({ ...p, status }, req.user.id);
    res.json({ success: true });
  } catch (err) { next(err); }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const p = await db.get('SELECT id, name FROM prospects WHERE id = ?', req.params.id);
    if (!p) return res.status(404).json({ error: 'Aday bulunamadı.' });
    await db.batch([
      { sql: 'DELETE FROM prospect_notes WHERE prospect_id = ?', args: [p.id] },
      { sql: `DELETE FROM tasks WHERE prospect_id = ? AND status = 'bekliyor'`, args: [p.id] },
      { sql: 'DELETE FROM prospects WHERE id = ?', args: [p.id] }
    ]);
    res.json({ success: true, message: `${p.name} silindi.` });
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.STAGES = STAGES;
module.exports.syncAppointmentTask = syncAppointmentTask;
