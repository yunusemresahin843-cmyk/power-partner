require('dotenv').config();
const path = require('path');
const express = require('express');
const db = require('./db');
const { requireAuth, requireRoles } = require('./auth');

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Temel güvenlik başlıkları
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'same-origin');
  next();
});

app.use('/api', async (req, res, next) => {
  try { await db.ready; next(); } catch (err) { next(err); }
});

app.get('/api/health', (req, res) => res.json({ status: 'ok', app: 'Power Media Panel', time: new Date().toISOString() }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/prospects', requireAuth, requireRoles('pazarlama'), require('./routes/prospects'));
app.use('/api/search', requireAuth, require('./routes/search'));
app.use('/api/perf', requireAuth, require('./routes/perf'));
// Harita verisi (herkese açık OSM verisi, sabit sorgular, sunucuda önbellekli)
app.use('/api/saha-geo', require('./routes/sahaGeo'));
app.use('/api/saha', requireAuth, require('./routes/saha'));
app.use('/api', requireAuth, require('./routes/ops'));

app.use('/api', (req, res) => res.status(404).json({ error: 'API ucu bulunamadı.' }));

// Hata yakalayıcı
app.use((err, req, res, next) => {
  console.error('❌', err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Sunucu hatası oluştu.' });
});

// Derlenmiş arayüzü sun
const dist = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(dist));
app.use((req, res) => {
  res.sendFile(path.join(dist, 'index.html'), (err) => {
    if (err) res.status(200).send('Power Media Panel API çalışıyor. Arayüz için: npm run build (veya geliştirme için npm run dev).');
  });
});

const PORT = process.env.PORT || 5100;
app.listen(PORT, () => console.log(`🚀 Power Media Panel http://localhost:${PORT}`));
