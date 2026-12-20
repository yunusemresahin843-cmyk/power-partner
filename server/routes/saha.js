// Saha Planlama: ilçe > mahalle > sokak takibi ve günlük rota planı için
// basit, ekip arasında paylaşılan kayıt deposu.
//
// Kayıt türleri (kind):
//   biz   -> işletme durumu (ziyaret / satış / red ...), id: "osm:node/123" | "crm:45" | "manual:..."
//   area  -> mahalle / ilçe planı (planlanan gün, notlar)
//   plan  -> kaydedilmiş günlük rota planı
//   staff -> personel listesi
// Çakışmada "updated_at" değeri büyük olan kazanır.
const express = require('express');
const router = express.Router();
const db = require('../db');
const crypto = require('crypto');

// Sunucu her başladığında değişen kimlik: istemciler sunucunun sıfırlandığını
// (ör. ücretsiz sunucuda yerel veritabanı silindiğinde) anlayıp kayıtlarını yeniden yükler.
const INSTANCE = crypto.randomUUID();

let tableReady = null;
const ensureTable = () => {
  if (!tableReady) {
    tableReady = (async () => {
      await db.run(`
        CREATE TABLE IF NOT EXISTS saha_records (
          id TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          data TEXT NOT NULL,
          deleted INTEGER DEFAULT 0,
          updated_at INTEGER NOT NULL
        )
      `);
      await db.run('CREATE INDEX IF NOT EXISTS idx_saha_records_updated ON saha_records(updated_at)');
    })().catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  return tableReady;
};

// Değişen kayıtları getir (since = son senkron zamanı, ms)
router.get('/records', async (req, res) => {
  try {
    await ensureTable();
    const since = Number(req.query.since) || 0;
    const rows = await db.all(
      'SELECT id, kind, data, deleted, updated_at FROM saha_records WHERE updated_at > ? ORDER BY updated_at ASC',
      since
    );
    const total = await db.get('SELECT COUNT(*) AS n FROM saha_records');
    res.json({
      now: Date.now(),
      instance: INSTANCE,
      total: Number(total?.n || 0),
      records: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        data: JSON.parse(r.data),
        deleted: Number(r.deleted) === 1,
        updated_at: Number(r.updated_at)
      }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Kayıtları toplu yaz (yalnızca daha yeni olanlar üzerine yazılır)
router.post('/records', async (req, res) => {
  try {
    await ensureTable();
    const records = Array.isArray(req.body?.records) ? req.body.records : [];
    if (records.length > 5000) return res.status(400).json({ error: 'Tek seferde en fazla 5000 kayıt.' });
    const stmts = [];
    for (const r of records) {
      if (!r || typeof r.id !== 'string' || !r.id || typeof r.kind !== 'string') continue;
      const updatedAt = Number(r.updated_at) || Date.now();
      stmts.push({
        sql: `INSERT INTO saha_records (id, kind, data, deleted, updated_at) VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, data = excluded.data,
                deleted = excluded.deleted, updated_at = excluded.updated_at
              WHERE excluded.updated_at > saha_records.updated_at`,
        args: [r.id.slice(0, 200), r.kind.slice(0, 20), JSON.stringify(r.data ?? {}), r.deleted ? 1 : 0, updatedAt]
      });
    }
    for (let i = 0; i < stmts.length; i += 200) {
      await db.batch(stmts.slice(i, i + 200), 'write');
    }
    res.json({ ok: true, written: stmts.length, now: Date.now() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CRM'deki konumlu işletmeler (Google Places'ten aktarılmış lead'ler) haritada gösterilsin
router.get('/crm-leads', async (req, res) => {
  try {
    const rows = await db.all(`
      SELECT id, name, category, district, city, address, phone, rating, user_ratings_total,
             instagram, website, maps_url, lat, lng, status
      FROM leads
      WHERE lat IS NOT NULL AND lng IS NOT NULL
    `);
    res.json({ leads: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
