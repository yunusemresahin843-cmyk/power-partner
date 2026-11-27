// Paylaşım takvimi: her işletme için günde en az `daily_target` Reels.
// Kurallar:
//  - Paylaşılmamış, onaylı/hazır Reels'ler boş günlere dağıtılır (bugünden itibaren).
//  - Arka arkaya iki gün aynı içerik türü gelmez (mümkünse).
//  - Güçlü (strength) videolar öne alınır, ama aynı çekimden peş peşe yığılmaz.
//  - Stok günü = takvimdeki + takvimsiz hazır video sayısı / günlük hedef.
const db = require('../db');

const SCHEDULABLE = ['hazir', 'onaylandi'];

function isoDate(d) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

function today() {
  return isoDate(new Date());
}

// Sıradaki günler için en uygun videoyu seç (tür ve çekim çeşitliliği)
function pickNext(pool, prev) {
  const sorted = [...pool].sort((a, b) => (b.strength || 0) - (a.strength || 0) || a.id - b.id);
  const better = sorted.find(r => !prev || (r.content_type !== prev.content_type && r.shoot_id !== prev.shoot_id))
    || sorted.find(r => !prev || r.content_type !== prev.content_type)
    || sorted[0];
  return better;
}

async function rebuildSchedule(businessId) {
  const biz = await db.get('SELECT * FROM studio_businesses WHERE id = ?', businessId);
  if (!biz) throw new Error('İşletme bulunamadı');
  const perDay = Math.max(1, Number(biz.daily_target) || 1);
  const start = today();

  // Paylaşılmamış tüm videoların tarihini sıfırla, baştan dağıt
  await db.run(`UPDATE studio_reels SET scheduled_date = NULL
                WHERE business_id = ? AND status IN ('hazir','onaylandi')`, businessId);

  const pool = await db.all(`SELECT id, shoot_id, content_type, strength FROM studio_reels
                             WHERE business_id = ? AND status IN ('hazir','onaylandi')`, businessId);
  const taken = await db.all(`SELECT scheduled_date, COUNT(*) AS n FROM studio_reels
                              WHERE business_id = ? AND scheduled_date >= ? AND status = 'paylasildi'
                              GROUP BY scheduled_date`, businessId, start);
  const used = Object.fromEntries(taken.map(t => [t.scheduled_date, Number(t.n)]));

  const updates = [];
  let day = start;
  let prev = null;
  const remaining = [...pool];
  let guard = 0;
  while (remaining.length && guard++ < 400) {
    const free = perDay - (used[day] || 0);
    for (let k = 0; k < free && remaining.length; k++) {
      const r = pickNext(remaining, prev);
      remaining.splice(remaining.indexOf(r), 1);
      updates.push({ sql: 'UPDATE studio_reels SET scheduled_date = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', args: [day, r.id] });
      prev = r;
    }
    day = addDays(day, 1);
  }
  if (updates.length) await db.batch(updates);
  return { scheduled: updates.length };
}

async function businessStatus(biz) {
  const t = today();
  const [stock, lastShoot, pending, todayPost, revize] = await Promise.all([
    db.get(`SELECT COUNT(*) AS n, MAX(scheduled_date) AS last_day FROM studio_reels
            WHERE business_id = ? AND status IN ('hazir','onaylandi') AND (scheduled_date IS NULL OR scheduled_date >= ?)`,
      biz.id, t),
    db.get('SELECT shoot_date, status FROM studio_shoots WHERE business_id = ? ORDER BY shoot_date DESC LIMIT 1', biz.id),
    db.get(`SELECT COUNT(*) AS n FROM studio_reels WHERE business_id = ? AND status = 'hazir'`, biz.id),
    db.get(`SELECT id, title, status FROM studio_reels WHERE business_id = ? AND scheduled_date = ?
            ORDER BY status = 'paylasildi' DESC LIMIT 1`, biz.id, t),
    db.get(`SELECT COUNT(*) AS n FROM studio_reels WHERE business_id = ? AND status = 'revize'`, biz.id),
  ]);
  const perDay = Math.max(1, Number(biz.daily_target) || 1);
  const stockDays = Math.floor(Number(stock?.n || 0) / perDay);
  let nextShootDue = null;
  if (lastShoot?.shoot_date) nextShootDue = addDays(lastShoot.shoot_date, Number(biz.shoot_interval_days) || 7);
  const daysToNextShoot = nextShootDue
    ? Math.max(0, Math.round((new Date(`${nextShootDue}T12:00:00`) - new Date(`${t}T12:00:00`)) / 86400000))
    : null;

  const warnings = [];
  if (stockDays === 0) warnings.push('Paylaşılacak video kalmadı');
  else if (daysToNextShoot !== null && stockDays < daysToNextShoot) {
    warnings.push(`Stok ${stockDays} gün, sonraki çekime ${daysToNextShoot} gün var`);
  }
  if (!todayPost) warnings.push('Bugün için planlanmış paylaşım yok');
  if (daysToNextShoot === 0) warnings.push('Çekim günü geldi');

  return {
    stock_count: Number(stock?.n || 0),
    stock_days: stockDays,
    last_shoot_date: lastShoot?.shoot_date || null,
    last_shoot_status: lastShoot?.status || null,
    next_shoot_due: nextShootDue,
    days_to_next_shoot: daysToNextShoot,
    pending_approval: Number(pending?.n || 0),
    revision_count: Number(revize?.n || 0),
    today_post: todayPost || null,
    warnings,
  };
}

module.exports = { rebuildSchedule, businessStatus, today, addDays, SCHEDULABLE };
