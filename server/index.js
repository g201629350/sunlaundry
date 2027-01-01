const path = require('path');
const fs = require('fs');
// 讀取 .env（本機用；Render 直接設環境變數）
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*(\w+)\s*=\s*(.*?)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const express = require('express');
const Datastore = require('@seald-io/nedb');
const { getBuildings } = require('./buildings');
const { getWeather } = require('./weather');

const app = express();
const db = new Datastore({ filename: path.join(__dirname, '..', 'data', 'records.db'), autoload: true });
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// 僅接受台中範圍
function coords(req, res) {
  const lat = Number(req.query.lat), lon = Number(req.query.lon);
  if (!(lat > 23.99 && lat < 24.45 && lon > 120.45 && lon < 121.46)) { res.status(400).json({ error: '目前只支援台中市範圍' }); return null; }
  return { lat, lon };
}
const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error(e.message); res.status(502).json({ error: e.message }); });

app.get('/api/buildings', wrap(async (req, res) => {
  const c = coords(req, res); if (c) res.json(await getBuildings(c.lat, c.lon, 350));
}));
app.get('/api/weather', wrap(async (req, res) => {
  const c = coords(req, res); if (c) res.json(await getWeather(c.lat, c.lon));
}));
app.get('/api/records', wrap(async (req, res) => {
  res.json(await db.findAsync({}).sort({ createdAt: -1 }).limit(20));
}));
app.post('/api/records', wrap(async (req, res) => {
  const { place, fabric, predicted, actual } = req.body || {};
  if (!(predicted > 0 && actual > 0 && actual < 72)) return res.status(400).json({ error: '請輸入合理的實際時數' });
  res.status(201).json(await db.insertAsync({ place: String(place || '').slice(0, 30), fabric: String(fabric || '').slice(0, 20), predicted: Number(predicted), actual: Number(actual), createdAt: Date.now() }));
}));

const port = process.env.PORT || 3000;
if (require.main === module) app.listen(port, () => console.log(`http://localhost:${port}`));
module.exports = app;
