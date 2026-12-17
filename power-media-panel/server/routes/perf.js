const express = require('express');
const db = require('../db');
const { requireManager } = require('../auth');
const { helpers } = require('./ops');

const router = express.Router();
const { todayTR, addDays, toDate, toInt, str } = helpers;

// Sabah toplantısında girilebilen iş türleri
// Aramalar elle girilemez: yalnızca Arama Ekranı'ndaki "Ara" butonu ve girilen sonuçlar sayılır
const WORK_KINDS = {
  ziyaret: 'Ziyaret',
  cekim: 'Çekim'
};
const VISIT_TASKS = ['ziyaret', 'satis'];
const BACK_DAYS = 7; // personel en fazla 7 gün geriye kayıt girebilir

// Görevin yapıldığı gün: elle seçilen gün, yoksa tamamlandığı gün
const TASK_DAY = 'COALESCE(t.work_date, substr(t.completed_at, 1, 10))';

function checkDate(raw, today) {
  const d = toDate(raw) || today;
  if (d > today) return { error: 'İleri tarihe kayıt girilemez.' };
  if (d < addDays(today, -BACK_DAYS)) return { error: `En fazla ${BACK_DAYS} gün geriye kayıt girilebilir.` };
  return { date: d };
}

const emptyDay = () => ({ reels: 0, post: 0, story: 0, calls: 0, callsPanel: 0, callsManual: 0, appts: 0, visits: 0, shoots: 0 });

// Tarih aralığındaki tüm iş sayıları: { userId: { date: {...} } }
async function collect(from, to, userId = null) {
  const uf = userId ? ' AND user_id = ?' : '';
  const ufT = userId ? ' AND t.completed_by = ?' : '';
  const a = (...x) => (userId ? [...x, userId] : x);
  const [content, calls, manual, tasks] = await Promise.all([
    db.all(`SELECT user_id, log_date AS d, content_type AS k, COUNT(*) AS n FROM content_logs
            WHERE log_date BETWEEN ? AND ?${uf} GROUP BY user_id, log_date, content_type`, ...a(from, to)),
    db.all(`SELECT user_id, call_date AS d, SUM(CASE WHEN result = 'randevu' THEN 1 ELSE 0 END) AS appts, COUNT(*) AS n
            FROM call_logs WHERE call_date BETWEEN ? AND ?${uf} GROUP BY user_id, call_date`, ...a(from, to)),
    db.all(`SELECT user_id, log_date AS d, kind AS k, SUM(COALESCE(qty, 1)) AS n FROM work_logs
            WHERE log_date BETWEEN ? AND ? AND kind != 'arama'${uf} GROUP BY user_id, log_date, kind`, ...a(from, to)),
    db.all(`SELECT t.completed_by AS user_id, ${TASK_DAY} AS d, t.type AS k, COUNT(*) AS n FROM tasks t
            WHERE t.status = 'tamamlandi' AND t.type IN ('ziyaret', 'satis', 'cekim')
              AND ${TASK_DAY} BETWEEN ? AND ?${ufT} GROUP BY t.completed_by, d, t.type`, ...a(from, to))
  ]);
  const out = {};
  const cell = (u, d) => {
    if (!u || !d) return null;
    out[u] = out[u] || {};
    return (out[u][d] = out[u][d] || emptyDay());
  };
  for (const r of content) { const c = cell(r.user_id, r.d); if (c && c[r.k] !== undefined) c[r.k] += Number(r.n); }
  for (const r of calls) { const c = cell(r.user_id, r.d); if (c) { c.callsPanel += Number(r.n); c.calls += Number(r.n); c.appts += Number(r.appts); } }
  for (const r of manual) {
    const c = cell(r.user_id, r.d); if (!c) continue;
    const n = Number(r.n);
    if (r.k === 'arama') { c.callsManual += n; c.calls += n; }
    if (r.k === 'ziyaret') c.visits += n;
    if (r.k === 'cekim') c.shoots += n;
  }
  for (const r of tasks) {
    const c = cell(r.user_id, r.d); if (!c) continue;
    if (VISIT_TASKS.includes(r.k)) c.visits += Number(r.n);
    if (r.k === 'cekim') c.shoots += Number(r.n);
  }
  return out;
}

// ------------------------------------------
// Personel: kendi günlük raporu
// ------------------------------------------
router.get('/my', async (req, res, next) => {
  try {
    const today = todayTR();
    const chk = checkDate(req.query.date, today);
    if (chk.error) return res.status(400).json({ error: chk.error });
    const date = chk.date;
    const uid = req.user.id;
    const [counts, entries, tasks, clients] = await Promise.all([
      collect(date, date, uid),
      db.all(`SELECT w.*, c.name AS client_name FROM work_logs w LEFT JOIN clients c ON c.id = w.client_id
              WHERE w.user_id = ? AND w.log_date = ? AND w.kind != 'arama' ORDER BY w.id DESC`, uid, date),
      // O günün planlı görevleri + o gün yapıldı diye işaretlenenler
      db.all(`SELECT t.id, t.type, t.title, t.status, t.due_date, t.due_time, t.location, ${TASK_DAY} AS done_day,
                     c.name AS client_name, p.name AS prospect_name
              FROM tasks t LEFT JOIN clients c ON c.id = t.client_id LEFT JOIN prospects p ON p.id = t.prospect_id
              WHERE t.type IN ('ziyaret', 'satis', 'cekim')
                AND ((t.assigned_user_id = ? AND t.status = 'bekliyor' AND t.due_date <= ?)
                  OR (t.completed_by = ? AND t.status = 'tamamlandi' AND ${TASK_DAY} = ?))
              ORDER BY t.status DESC, t.due_date, t.due_time`, uid, date, uid, date),
      db.all(`SELECT id, name FROM clients WHERE status != 'ayrildi' ORDER BY name COLLATE NOCASE`)
    ]);
    res.json({
      date, today, minDate: addDays(today, -BACK_DAYS),
      counts: counts[uid]?.[date] || emptyDay(),
      entries, tasks, clients, kinds: WORK_KINDS
    });
  } catch (err) { next(err); }
});

router.post('/log', async (req, res, next) => {
  try {
    const today = todayTR();
    const chk = checkDate(req.body.date, today);
    if (chk.error) return res.status(400).json({ error: chk.error });
    const kind = WORK_KINDS[req.body.kind] ? req.body.kind : null;
    if (!kind) return res.status(400).json({ error: req.body.kind === 'arama' ? 'Aramalar elle girilemez; sadece Arama Ekranı\'ndan yapılan aramalar sayılır.' : 'Geçersiz kayıt türü.' });
    const clientId = toInt(req.body.client_id);
    const place = str(req.body.place, 200);
    if (!clientId && !place) return res.status(400).json({ error: 'Hangi işletme olduğunu seçin ya da yazın.' });
    await db.run(`INSERT INTO work_logs (user_id, kind, log_date, qty, client_id, place, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      req.user.id, kind, chk.date, 1, clientId, place, str(req.body.note, 1000), req.user.id);
    res.json({ success: true, message: `${WORK_KINDS[kind]} kaydedildi.` });
  } catch (err) { next(err); }
});

router.delete('/log/:id', async (req, res, next) => {
  try {
    const row = await db.get('SELECT * FROM work_logs WHERE id = ?', req.params.id);
    if (!row) return res.status(404).json({ error: 'Kayıt bulunamadı.' });
    if (!req.user.is_manager && Number(row.user_id) !== Number(req.user.id)) return res.status(403).json({ error: 'Yetkiniz yok.' });
    await db.run('DELETE FROM work_logs WHERE id = ?', row.id);
    res.json({ success: true, message: 'Kayıt silindi.' });
  } catch (err) { next(err); }
});

// ------------------------------------------
// Yönetici: personel performansı
// ------------------------------------------
const FOCUS = { editor: 'icerik', pazarlama: 'saha', mudur: 'saha', kameraman: 'cekim' };

router.get('/report', requireManager, async (req, res, next) => {
  try {
    const days = Math.min(90, Math.max(1, toInt(req.query.days) || 7));
    const today = todayTR();
    const from = addDays(today, -(days - 1));
    const [data, users] = await Promise.all([
      collect(from, today),
      db.all('SELECT id, name, panel_role, active FROM users ORDER BY name COLLATE NOCASE')
    ]);
    const dates = Array.from({ length: days }, (_, i) => addDays(today, -i));
    const people = users
      .filter(u => (u.active && FOCUS[u.panel_role]) || data[u.id])
      .map(u => {
        const byDay = data[u.id] || {};
        const total = emptyDay();
        for (const d of Object.values(byDay)) for (const k of Object.keys(total)) total[k] += d[k];
        return {
          id: u.id, name: u.name, panel_role: u.panel_role,
          focus: FOCUS[u.panel_role] || 'genel',
          total, days: byDay,
          today: byDay[today] || emptyDay(),
          yesterday: byDay[addDays(today, -1)] || emptyDay(),
          activeDays: Object.keys(byDay).length
        };
      });
    const order = { icerik: 0, saha: 1, cekim: 2, genel: 3 };
    people.sort((a, b) => order[a.focus] - order[b.focus] || a.name.localeCompare(b.name, 'tr'));
    res.json({ today, from, dates, people });
  } catch (err) { next(err); }
});

module.exports = router;
