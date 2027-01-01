const fs = require('fs');
const path = require('path');
const pm = require('./pmtiles');
const DIR = path.join(__dirname, '..', 'data', 'buildings');

const M = 111320; // 每緯度公尺
const near = (ring, lat, lon, radius) => ring.some(([x, y]) => Math.hypot((x - lon) * M * Math.cos(lat * Math.PI / 180), (y - lat) * M) <= radius);

function heightOf(p) {
  for (const k of ['h', 'height', 'BUILD_H']) { const v = parseFloat(p[k]); if (v > 0) return { h: v, estimated: p.q === 'estimated' }; }
  for (const k of ['floors', 'building:levels', 'levels', 'BUILD_NO', 'fl']) { const v = parseFloat(p[k]); if (v > 0) return { h: v * 3.2, estimated: true }; }
  return { h: 9.6, estimated: true }; // 無任何資料時假設 3 層樓
}
const make = (ring, p) => ({ ring, ...heightOf(p) });

let archives, geo;
function load() {
  if (archives) return;
  const files = fs.existsSync(DIR) ? fs.readdirSync(DIR) : [];
  archives = files.filter(f => f.endsWith('.pmtiles')).map(f => pm.open(path.join(DIR, f)));
  geo = [];
  for (const f of files.filter(f => f.endsWith('.geojson'))) {
    const j = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
    for (const ft of j.features || []) {
      const g = ft.geometry;
      if (!g) continue;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const poly of polys) geo.push(make(poly[0], ft.properties || {}));
    }
  }
}

function fromPmtiles(lat, lon, radius) {
  const out = [];
  const dLat = radius / M, dLon = radius / (M * Math.cos(lat * Math.PI / 180));
  for (const a of archives) {
    const [w, s, e, n] = a.bounds;
    if (lon + dLon < w || lon - dLon > e || lat + dLat < s || lat - dLat > n) continue;
    const z = a.maxZoom, k = 2 ** z;
    const tx = lo => Math.floor((lo + 180) / 360 * k);
    const ty = la => Math.floor((1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2 * k);
    for (let x = tx(lon - dLon); x <= tx(lon + dLon); x++)
      for (let y = ty(lat + dLat); y <= ty(lat - dLat); y++) {
        const t = a.getTile(z, x, y);
        if (t) for (const b of pm.decode(t, z, x, y)) if (near(b.ring, lat, lon, radius)) out.push(make(b.ring, b.props));
      }
  }
  return out;
}

async function fromOSM(lat, lon, radius) {
  const q = `[out:json][timeout:25];way["building"](around:${radius},${lat},${lon});out geom;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'taichung-sun-laundry/1.0 (student project)' },
    body: 'data=' + encodeURIComponent(q),
    signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw new Error('OpenStreetMap 回應 ' + res.status);
  const j = await res.json();
  return j.elements.filter(e => e.geometry).map(e => make(e.geometry.map(p => [p.lon, p.lat]), e.tags || {}));
}

const cache = new Map();
async function getBuildings(lat, lon, radius) {
  load();
  let list = fromPmtiles(lat, lon, radius), source = '國土測繪中心三維建物（PMTiles 轉檔）';
  if (!list.length) { list = geo.filter(b => near(b.ring, lat, lon, radius)); source = '本機 GeoJSON'; }
  if (!list.length) {
    const key = `${lat.toFixed(4)},${lon.toFixed(4)},${radius}`;
    if (!cache.has(key)) { cache.set(key, await fromOSM(lat, lon, radius)); if (cache.size > 100) cache.delete(cache.keys().next().value); }
    list = cache.get(key); source = 'OpenStreetMap（備援，高度多為推估）';
  }
  return { source, buildings: list };
}
module.exports = { getBuildings, heightOf };
