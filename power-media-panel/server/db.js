require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { createClient } = require('@libsql/client');

// Turso tanımlı değilse yerel SQLite dosyası kullanılır
let url = process.env.TURSO_DATABASE_URL;
if (!url) {
  const dir = path.join(__dirname, '..', 'data');
  fs.mkdirSync(dir, { recursive: true });
  url = `file:${path.join(dir, 'panel.db')}`;
  console.log(`ℹ️  TURSO_DATABASE_URL yok, yerel veritabanı kullanılıyor: ${url}`);
}

const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined });

const norm = (params) => {
  const flat = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
  return flat.map(v => (v === undefined ? null : v));
};

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT,
    phone TEXT,
    is_admin INTEGER DEFAULT 0,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,

  // Yıllık sözleşmeli müşteri işletmeler
  `CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sector TEXT,
    district TEXT,
    address TEXT,
    contact_name TEXT,
    contact_phone TEXT,
    instagram TEXT,
    other_socials TEXT,
    drive_link TEXT,
    package_name TEXT,
    monthly_fee REAL,
    contract_start TEXT,
    contract_end TEXT,
    weekly_posts INTEGER DEFAULT 3,
    weekly_reels INTEGER DEFAULT 2,
    weekly_stories INTEGER DEFAULT 0,
    posting_days TEXT DEFAULT '[1,2,3,4,5]',
    visit_interval_days INTEGER DEFAULT 14,
    shoot_interval_days INTEGER DEFAULT 14,
    next_visit_date TEXT,
    next_shoot_date TEXT,
    pr_user_id INTEGER,
    shoot_user_id INTEGER,
    editor_user_id INTEGER,
    status TEXT DEFAULT 'aktif',
    satisfaction INTEGER,
    source_prospect_id INTEGER,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,

  // Ziyaret, çekim, içerik, lojistik, satış ve diğer görevler
  `CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER,
    prospect_id INTEGER,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    location TEXT,
    assigned_user_id INTEGER,
    due_date TEXT,
    due_time TEXT,
    status TEXT DEFAULT 'bekliyor',
    origin TEXT DEFAULT 'manuel',
    report TEXT,
    completion_note TEXT,
    drive_link TEXT,
    completed_at TEXT,
    completed_by INTEGER,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,

  // Editörün günlük paylaşım işaretleri
  `CREATE TABLE IF NOT EXISTS content_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL,
    log_date TEXT NOT NULL,
    content_type TEXT NOT NULL,
    user_id INTEGER,
    note TEXT,
    link TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,

  // Satış: aday işletmeler (yeni sözleşme hedefi için)
  `CREATE TABLE IF NOT EXISTS prospects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sector TEXT,
    district TEXT,
    address TEXT,
    contact_name TEXT,
    phone TEXT,
    instagram TEXT,
    status TEXT DEFAULT 'yeni',
    appointment_date TEXT,
    appointment_time TEXT,
    assigned_user_id INTEGER,
    offer_amount REAL,
    notes TEXT,
    client_id INTEGER,
    last_contact_at TEXT,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS prospect_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    prospect_id INTEGER NOT NULL,
    user_id INTEGER,
    text TEXT,
    status_change TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,

  // Satış araması: her arama denemesi (kim, ne zaman, sonuç)
  `CREATE TABLE IF NOT EXISTS call_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    prospect_id INTEGER NOT NULL,
    user_id INTEGER,
    result TEXT NOT NULL,
    note TEXT,
    call_date TEXT NOT NULL,
    call_time TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,

  // Personelin elle girdiği günlük iş kaydı (sabah toplantısında: arama, ziyaret, çekim)
  `CREATE TABLE IF NOT EXISTS work_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    log_date TEXT NOT NULL,
    qty INTEGER DEFAULT 1,
    client_id INTEGER,
    place TEXT,
    note TEXT,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  'CREATE INDEX IF NOT EXISTS idx_work_logs ON work_logs(log_date, user_id)',
  'CREATE INDEX IF NOT EXISTS idx_call_logs_date ON call_logs(call_date, user_id)',
  'CREATE INDEX IF NOT EXISTS idx_content_logs_date ON content_logs(log_date, user_id)',
  'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)',
  'CREATE INDEX IF NOT EXISTS idx_clients_status ON clients(status)',
  'CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(assigned_user_id, status, due_date)',
  'CREATE INDEX IF NOT EXISTS idx_tasks_client ON tasks(client_id, type, status)',
  'CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date)',
  'CREATE INDEX IF NOT EXISTS idx_tasks_prospect ON tasks(prospect_id)',
  'CREATE INDEX IF NOT EXISTS idx_content_logs_date ON content_logs(log_date, client_id)',
  'CREATE INDEX IF NOT EXISTS idx_prospects_status ON prospects(status)',
  'CREATE INDEX IF NOT EXISTS idx_prospect_notes ON prospect_notes(prospect_id)',
  'CREATE INDEX IF NOT EXISTS idx_call_logs_date ON call_logs(call_date, user_id)',
  'CREATE INDEX IF NOT EXISTS idx_call_logs_prospect ON call_logs(prospect_id)'
];

// Sonradan eklenen sütunlar (mevcut veritabanlarına güvenli ekleme)
const COLUMNS = {
  users: { panel_role: 'TEXT' },
  clients: { shoot_time: 'TEXT' },
  tasks: { work_date: 'TEXT' },
  prospects: {
    place_id: 'TEXT', category: 'TEXT', rating: 'REAL', rating_count: 'INTEGER', website: 'TEXT', maps_url: 'TEXT',
    source: "TEXT DEFAULT 'manuel'", call_count: 'INTEGER DEFAULT 0', last_call_at: 'TEXT', last_call_result: 'TEXT',
    next_call_date: 'TEXT', caller_user_id: 'INTEGER', appointment_ok: 'INTEGER DEFAULT 0'
  }
};

const POST_INDEXES = [
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_prospects_place ON prospects(place_id)',
  'CREATE INDEX IF NOT EXISTS idx_prospects_district ON prospects(district, category, status)'
];

// Rol alanı boş olan eski hesaplar için görev tanımından panel rolü tahmini
function inferPanelRole(u) {
  if (u.is_admin) return 'yonetici';
  const r = String(u.role || '').toLocaleLowerCase('tr');
  if (/edit/.test(r)) return 'editor';
  if (/kamera|çekim|cekim|foto/.test(r)) return 'kameraman';
  if (/satış|satis|pazarlama|saha|lojistik/.test(r)) return 'pazarlama';
  if (/müdür|mudur|halkla|pr\b|ilişki/.test(r)) return 'mudur';
  return 'personel';
}

const db = {
  client,
  async all(sql, ...p) { return (await client.execute({ sql, args: norm(p) })).rows; },
  async get(sql, ...p) { return (await client.execute({ sql, args: norm(p) })).rows[0] || null; },
  async run(sql, ...p) {
    const r = await client.execute({ sql, args: norm(p) });
    return { lastInsertRowid: r.lastInsertRowid != null ? Number(r.lastInsertRowid) : null, changes: r.rowsAffected || 0 };
  },
  async batch(stmts) {
    return client.batch(stmts.map(s => (typeof s === 'string' ? s : { sql: s.sql, args: norm(s.args || []) })), 'write');
  }
};

db.ready = (async () => {
  for (const sql of SCHEMA) await client.execute(sql);
  for (const [table, cols] of Object.entries(COLUMNS)) {
    const existing = new Set((await client.execute(`PRAGMA table_info(${table})`)).rows.map(r => r.name));
    for (const [col, type] of Object.entries(cols)) {
      if (!existing.has(col)) await client.execute(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
    }
  }
  for (const sql of POST_INDEXES) await client.execute(sql);
  const unset = (await client.execute('SELECT id, role, is_admin FROM users WHERE panel_role IS NULL')).rows;
  for (const u of unset) await client.execute({ sql: 'UPDATE users SET panel_role = ? WHERE id = ?', args: [inferPanelRole(u), u.id] });
  console.log('✅ Veritabanı hazır.');
})();

module.exports = db;
