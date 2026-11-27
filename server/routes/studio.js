// Video Stüdyosu API'si: işletmeler, çekimler, Reels kuyruğu, paylaşım takvimi
// ve render makinesinin (worker) kullandığı token korumalı uçlar.
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const db = require('../db');
const { rebuildSchedule, businessStatus, today, addDays } = require('../services/studioScheduler');

const REEL_STATUSES = ['hazir', 'onaylandi', 'revize', 'paylasildi', 'reddedildi'];

function slugify(s) {
  return String(s || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'isletme';
}

function workerOnly(req, res, next) {
  const expected = process.env.STUDIO_WORKER_TOKEN;
  if (!expected) return res.status(503).json({ error: 'STUDIO_WORKER_TOKEN tanımlı değil.' });
  const auth = req.get('authorization') || '';
  const got = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const a = Buffer.from(expected);
  const b = Buffer.from(got);
  if (!got || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Yetkisiz' });
  }
  next();
}

const wrap = fn => (req, res) => fn(req, res).catch(err => {
  console.error('[studio]', err);
  res.status(500).json({ error: err.message });
});

// ---------------- Genel bakış ----------------
router.get('/overview', wrap(async (req, res) => {
  const businesses = await db.all('SELECT * FROM studio_businesses WHERE active = 1 ORDER BY name');
  const statuses = await Promise.all(businesses.map(businessStatus));
  const worker = await db.get(`SELECT value FROM settings WHERE key = 'studio_worker_heartbeat'`);
  const queue = await db.get(`SELECT COUNT(*) AS n FROM studio_jobs WHERE status IN ('bekliyor','calisiyor')`);
  res.json({
    today: today(),
    worker_heartbeat: worker?.value || null,
    queue: Number(queue?.n || 0),
    businesses: businesses.map((b, i) => ({ ...b, ...statuses[i] })),
  });
}));

// ---------------- İşletmeler ----------------
router.get('/businesses', wrap(async (req, res) => {
  res.json({ data: await db.all('SELECT * FROM studio_businesses ORDER BY active DESC, name') });
}));

router.post('/businesses', wrap(async (req, res) => {
  const { name, drive_folder_id, instagram, daily_target = 1, posting_time = '19:00', notes } = req.body || {};
  if (!name) return res.status(400).json({ error: 'İşletme adı gerekli' });
  let slug = slugify(name);
  if (await db.get('SELECT id FROM studio_businesses WHERE slug = ?', slug)) slug = `${slug}_${Date.now() % 10000}`;
  const r = await db.run(`INSERT INTO studio_businesses (name, slug, drive_folder_id, instagram, daily_target, posting_time, notes)
                          VALUES (?, ?, ?, ?, ?, ?, ?)`, name, slug, drive_folder_id || null, instagram || null,
    Number(daily_target) || 1, posting_time, notes || null);
  res.json({ id: r.lastInsertRowid, slug });
}));

router.put('/businesses/:id', wrap(async (req, res) => {
  const allowed = ['name', 'drive_folder_id', 'instagram', 'daily_target', 'posting_time', 'shoot_interval_days',
    'reels_per_shoot', 'assigned_member_id', 'notes', 'active'];
  const sets = [];
  const args = [];
  for (const k of allowed) {
    if (k in (req.body || {})) { sets.push(`${k} = ?`); args.push(req.body[k]); }
  }
  if (!sets.length) return res.status(400).json({ error: 'Güncellenecek alan yok' });
  await db.run(`UPDATE studio_businesses SET ${sets.join(', ')} WHERE id = ?`, ...args, req.params.id);
  if ('daily_target' in req.body) await rebuildSchedule(req.params.id);
  res.json({ ok: true });
}));

// ---------------- Çekimler ----------------
router.get('/shoots', wrap(async (req, res) => {
  const { business_id } = req.query;
  const rows = await db.all(`
    SELECT s.*, b.name AS business_name,
      (SELECT COUNT(*) FROM studio_reels r WHERE r.shoot_id = s.id) AS reel_count,
      (SELECT COUNT(*) FROM studio_reels r WHERE r.shoot_id = s.id AND r.status = 'paylasildi') AS posted_count
    FROM studio_shoots s JOIN studio_businesses b ON b.id = s.business_id
    ${business_id ? 'WHERE s.business_id = ?' : ''}
    ORDER BY s.shoot_date DESC LIMIT 200`, ...(business_id ? [business_id] : []));
  res.json({ data: rows });
}));

router.post('/shoots/:id/process', wrap(async (req, res) => {
  const shoot = await db.get('SELECT * FROM studio_shoots WHERE id = ?', req.params.id);
  if (!shoot) return res.status(404).json({ error: 'Çekim bulunamadı' });
  await db.run(`INSERT INTO studio_jobs (type, payload) VALUES ('process_shoot', ?)`,
    JSON.stringify({ shoot_id: shoot.id, extra: Number(req.body?.extra) || 0 }));
  await db.run(`UPDATE studio_shoots SET status = 'sirada', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, shoot.id);
  res.json({ ok: true });
}));

// ---------------- Reels ----------------
router.get('/reels', wrap(async (req, res) => {
  const { business_id, status, from, to } = req.query;
  const where = [];
  const args = [];
  if (business_id) { where.push('r.business_id = ?'); args.push(business_id); }
  if (status) { where.push(`r.status IN (${status.split(',').map(() => '?').join(',')})`); args.push(...status.split(',')); }
  if (from) { where.push('r.scheduled_date >= ?'); args.push(from); }
  if (to) { where.push('r.scheduled_date <= ?'); args.push(to); }
  const rows = await db.all(`
    SELECT r.id, r.business_id, r.shoot_id, r.plan_id, r.title, r.content_type, r.hook_text, r.post_caption,
           r.hashtags, r.duration, r.strength, r.status, r.scheduled_date, r.posted_at, r.video_url, r.thumb_url,
           r.revision_note, r.updated_at, b.name AS business_name, s.shoot_date
    FROM studio_reels r
    JOIN studio_businesses b ON b.id = r.business_id
    LEFT JOIN studio_shoots s ON s.id = r.shoot_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY COALESCE(r.scheduled_date, '9999') ASC, r.strength DESC, r.id DESC
    LIMIT 500`, ...args);
  res.json({ data: rows });
}));

router.put('/reels/:id', wrap(async (req, res) => {
  const reel = await db.get('SELECT * FROM studio_reels WHERE id = ?', req.params.id);
  if (!reel) return res.status(404).json({ error: 'Video bulunamadı' });
  const { status, scheduled_date, revision_note, title, post_caption } = req.body || {};
  if (status && !REEL_STATUSES.includes(status)) return res.status(400).json({ error: 'Geçersiz durum' });
  const sets = ['updated_at = CURRENT_TIMESTAMP'];
  const args = [];
  if (status) { sets.push('status = ?'); args.push(status); }
  if (status === 'paylasildi') {
    sets.push('posted_at = ?'); args.push(new Date().toISOString());
    if (!reel.scheduled_date && !scheduled_date) { sets.push('scheduled_date = ?'); args.push(today()); }
  }
  if (scheduled_date !== undefined) { sets.push('scheduled_date = ?'); args.push(scheduled_date || null); }
  if (revision_note !== undefined) { sets.push('revision_note = ?'); args.push(revision_note); }
  if (title !== undefined) { sets.push('title = ?'); args.push(title); }
  if (post_caption !== undefined) { sets.push('post_caption = ?'); args.push(post_caption); }
  await db.run(`UPDATE studio_reels SET ${sets.join(', ')} WHERE id = ?`, ...args, reel.id);
  if (status === 'revize') {
    await db.run(`INSERT INTO studio_jobs (type, payload) VALUES ('revise_reel', ?)`,
      JSON.stringify({ reel_id: reel.id, note: revision_note || '' }));
  }
  // Durum veya tarih değiştiyse takvimi yeniden dağıt (elle tarih verilmediyse)
  if (status && scheduled_date === undefined && status !== 'paylasildi') await rebuildSchedule(reel.business_id);
  res.json({ ok: true });
}));

router.post('/schedule/rebuild', wrap(async (req, res) => {
  const ids = req.body?.business_id
    ? [req.body.business_id]
    : (await db.all('SELECT id FROM studio_businesses WHERE active = 1')).map(r => r.id);
  let scheduled = 0;
  for (const id of ids) scheduled += (await rebuildSchedule(id)).scheduled;
  res.json({ ok: true, scheduled });
}));

router.get('/calendar', wrap(async (req, res) => {
  const from = req.query.from || today();
  const to = req.query.to || addDays(from, 13);
  const rows = await db.all(`
    SELECT r.id, r.business_id, r.title, r.status, r.content_type, r.scheduled_date, r.video_url, b.name AS business_name
    FROM studio_reels r JOIN studio_businesses b ON b.id = r.business_id
    WHERE r.scheduled_date BETWEEN ? AND ? AND r.status != 'reddedildi'
    ORDER BY r.scheduled_date, b.name`, from, to);
  res.json({ from, to, data: rows });
}));

// ---------------- Worker (render makinesi) ----------------
router.post('/worker/heartbeat', workerOnly, wrap(async (req, res) => {
  const value = JSON.stringify({ at: new Date().toISOString(), host: req.body?.host || null, note: req.body?.note || null });
  await db.run(`INSERT INTO settings (key, value) VALUES ('studio_worker_heartbeat', ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value`, value);
  res.json({ ok: true });
}));

router.get('/worker/businesses', workerOnly, wrap(async (req, res) => {
  res.json({ data: await db.all('SELECT * FROM studio_businesses WHERE active = 1') });
}));

// Drive'da bulunan işletme klasörlerini kaydet (yoksa ekle)
router.post('/worker/businesses/sync', workerOnly, wrap(async (req, res) => {
  const folders = req.body?.folders || [];
  let added = 0;
  for (const f of folders) {
    const exists = await db.get('SELECT id FROM studio_businesses WHERE drive_folder_id = ?', f.id);
    if (exists) continue;
    let slug = slugify(f.name);
    if (await db.get('SELECT id FROM studio_businesses WHERE slug = ?', slug)) slug = `${slug}_${f.id.slice(-4)}`;
    await db.run('INSERT INTO studio_businesses (name, slug, drive_folder_id) VALUES (?, ?, ?)', f.name.trim(), slug, f.id);
    added++;
  }
  res.json({ ok: true, added });
}));

// Çekim günü + klipleri kaydet; yeni çekimse işleme kuyruğuna al
router.post('/worker/shoots', workerOnly, wrap(async (req, res) => {
  const { business_id, shoot_date, clips = [], enqueue = true } = req.body || {};
  if (!business_id || !shoot_date) return res.status(400).json({ error: 'business_id ve shoot_date gerekli' });
  let shoot = await db.get('SELECT * FROM studio_shoots WHERE business_id = ? AND shoot_date = ?', business_id, shoot_date);
  let isNew = false;
  if (!shoot) {
    const r = await db.run('INSERT INTO studio_shoots (business_id, shoot_date) VALUES (?, ?)', business_id, shoot_date);
    shoot = { id: r.lastInsertRowid, status: 'yeni' };
    isNew = true;
  }
  let newClips = 0;
  for (const c of clips) {
    const r = await db.run(`INSERT OR IGNORE INTO studio_clips (shoot_id, drive_file_id, name, recorded_at, duration, size_bytes)
                            VALUES (?, ?, ?, ?, ?, ?)`, shoot.id, c.drive_file_id, c.name, c.recorded_at || null,
      c.duration || null, c.size_bytes || null);
    newClips += r.changes;
  }
  await db.run(`UPDATE studio_shoots SET
                  clip_count = (SELECT COUNT(*) FROM studio_clips WHERE shoot_id = ?),
                  total_seconds = (SELECT COALESCE(SUM(duration), 0) FROM studio_clips WHERE shoot_id = ?),
                  updated_at = CURRENT_TIMESTAMP WHERE id = ?`, shoot.id, shoot.id, shoot.id);
  if (enqueue && newClips > 0) {
    await db.run(`INSERT INTO studio_jobs (type, payload) VALUES ('process_shoot', ?)`, JSON.stringify({ shoot_id: shoot.id }));
    await db.run(`UPDATE studio_shoots SET status = 'sirada' WHERE id = ?`, shoot.id);
  }
  res.json({ ok: true, shoot_id: shoot.id, new_clips: newClips });
}));

router.get('/worker/shoots/:id', workerOnly, wrap(async (req, res) => {
  const shoot = await db.get(`SELECT s.*, b.slug, b.name AS business_name, b.drive_folder_id, b.reels_per_shoot
                              FROM studio_shoots s JOIN studio_businesses b ON b.id = s.business_id WHERE s.id = ?`, req.params.id);
  if (!shoot) return res.status(404).json({ error: 'Çekim yok' });
  const clips = await db.all('SELECT * FROM studio_clips WHERE shoot_id = ? ORDER BY recorded_at, name', shoot.id);
  const previous = await db.all(`SELECT title FROM studio_reels WHERE business_id = ? ORDER BY id DESC LIMIT 60`, shoot.business_id);
  res.json({ shoot, clips, previous_titles: previous.map(p => p.title) });
}));

router.put('/worker/shoots/:id', workerOnly, wrap(async (req, res) => {
  const { status, status_note } = req.body || {};
  await db.run('UPDATE studio_shoots SET status = ?, status_note = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    status, status_note || null, req.params.id);
  res.json({ ok: true });
}));

// Render edilen videoyu kaydet (plan_id ile tekrar gönderilirse günceller)
router.post('/worker/reels', workerOnly, wrap(async (req, res) => {
  const r = req.body || {};
  if (!r.plan_id || !r.business_id || !r.title) return res.status(400).json({ error: 'plan_id, business_id, title gerekli' });
  const existing = await db.get('SELECT id, status FROM studio_reels WHERE plan_id = ?', r.plan_id);
  const fields = {
    business_id: r.business_id, shoot_id: r.shoot_id || null, title: r.title, content_type: r.content_type || null,
    hook_text: Array.isArray(r.hook_text) ? r.hook_text.join(' / ') : (r.hook_text || null),
    post_caption: r.post_caption || null,
    hashtags: Array.isArray(r.hashtags) ? r.hashtags.join(' ') : (r.hashtags || null),
    duration: r.duration || null, strength: r.strength || 5, drive_file_id: r.drive_file_id || null,
    video_url: r.video_url || null, thumb_url: r.thumb_url || null,
    plan_json: r.plan ? JSON.stringify(r.plan) : null,
  };
  if (existing) {
    const keys = Object.keys(fields);
    await db.run(`UPDATE studio_reels SET ${keys.map(k => `${k} = ?`).join(', ')},
                  status = CASE WHEN status = 'revize' THEN 'hazir' ELSE status END, updated_at = CURRENT_TIMESTAMP
                  WHERE id = ?`, ...keys.map(k => fields[k]), existing.id);
  } else {
    const keys = ['plan_id', ...Object.keys(fields)];
    await db.run(`INSERT INTO studio_reels (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
      r.plan_id, ...Object.values(fields));
  }
  await rebuildSchedule(r.business_id);
  res.json({ ok: true });
}));

// Kuyruktan iş al (atomik)
router.post('/worker/jobs/claim', workerOnly, wrap(async (req, res) => {
  const job = await db.get(`SELECT * FROM studio_jobs WHERE status = 'bekliyor' ORDER BY id LIMIT 1`);
  if (!job) return res.json({ job: null });
  const r = await db.run(`UPDATE studio_jobs SET status = 'calisiyor', attempts = attempts + 1, updated_at = CURRENT_TIMESTAMP
                          WHERE id = ? AND status = 'bekliyor'`, job.id);
  if (!r.changes) return res.json({ job: null });
  res.json({ job: { ...job, payload: job.payload ? JSON.parse(job.payload) : {} } });
}));

router.put('/worker/jobs/:id', workerOnly, wrap(async (req, res) => {
  const { status, log } = req.body || {};
  await db.run('UPDATE studio_jobs SET status = ?, log = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    status, log ? String(log).slice(-8000) : null, req.params.id);
  res.json({ ok: true });
}));

router.get('/worker/reels/:id', workerOnly, wrap(async (req, res) => {
  const reel = await db.get('SELECT * FROM studio_reels WHERE id = ?', req.params.id);
  if (!reel) return res.status(404).json({ error: 'Video yok' });
  res.json({ ...reel, plan: reel.plan_json ? JSON.parse(reel.plan_json) : null });
}));

module.exports = router;
