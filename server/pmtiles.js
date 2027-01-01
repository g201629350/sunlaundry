// 最小 PMTiles v3 + Mapbox Vector Tile 讀取器（只取多邊形），不需額外套件
const fs = require('fs');
const zlib = require('zlib');

function reader(buf) {
  let p = 0;
  const r = {
    get done() { return p >= buf.length; },
    varint() { let v = 0, m = 1, b; do { b = buf[p++]; v += (b & 127) * m; m *= 128; } while (b & 128); return v; },
    bytes() { const n = r.varint(); const s = buf.subarray(p, p + n); p += n; return s; },
    skip(wire) { if (wire === 0) r.varint(); else if (wire === 2) r.bytes(); else if (wire === 5) p += 4; else if (wire === 1) p += 8; else throw new Error('bad protobuf'); },
    float() { const v = buf.readFloatLE(p); p += 4; return v; },
    double() { const v = buf.readDoubleLE(p); p += 8; return v; }
  };
  return r;
}
const unpack = (buf, type) => type === 1 ? buf : type === 2 ? zlib.gunzipSync(buf) : type === 3 ? zlib.brotliDecompressSync(buf) : type === 4 && zlib.zstdDecompressSync ? zlib.zstdDecompressSync(buf) : (() => { throw new Error('不支援的壓縮格式 ' + type); })();

function tileId(z, x, y) {
  let base = 0;
  for (let i = 0; i < z; i++) base += 4 ** i;
  let d = 0;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (!ry) { if (rx) { x = s - 1 - x; y = s - 1 - y; } [x, y] = [y, x]; }
  }
  return base + d;
}

function parseDir(buf) {
  const r = reader(buf), n = r.varint(), e = [];
  let id = 0;
  for (let i = 0; i < n; i++) { id += r.varint(); e.push({ id }); }
  for (const x of e) x.run = r.varint();
  for (const x of e) x.len = r.varint();
  e.forEach((x, i) => { const v = r.varint(); x.off = v === 0 && i ? e[i - 1].off + e[i - 1].len : v - 1; });
  return e;
}

function open(file) {
  const fd = fs.openSync(file, 'r');
  const read = (off, len) => { const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, off); return b; };
  const h = read(0, 127);
  if (h.toString('utf8', 0, 7) !== 'PMTiles' || h[7] !== 3) throw new Error('不是 PMTiles v3：' + file);
  const u = o => Number(h.readBigUInt64LE(o));
  const rootOff = u(8), rootLen = u(16), leafOff = u(40), dataOff = u(56);
  const inner = h[97], tileComp = h[98], maxZoom = h[101];
  const bounds = [102, 106, 110, 114].map(o => h.readInt32LE(o) / 1e7); // west,south,east,north

  function getTile(z, x, y) {
    const id = tileId(z, x, y);
    let off = rootOff, len = rootLen;
    for (let depth = 0; depth < 4; depth++) {
      const dir = parseDir(unpack(read(off, len), inner));
      let lo = 0, hi = dir.length - 1, hit = null;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (dir[m].id <= id) { hit = dir[m]; lo = m + 1; } else hi = m - 1; }
      if (!hit) return null;
      if (hit.run === 0) { off = leafOff + hit.off; len = hit.len; continue; }
      return id < hit.id + hit.run ? unpack(read(dataOff + hit.off, hit.len), tileComp) : null;
    }
    return null;
  }
  return { bounds, maxZoom, getTile };
}

function value(buf) {
  const r = reader(buf);
  while (!r.done) {
    const k = r.varint(), f = k >> 3;
    if (f === 1) return r.bytes().toString('utf8');
    if (f === 2) return r.float();
    if (f === 3) return r.double();
    if (f === 4 || f === 5) return r.varint();
    if (f === 6) { const v = r.varint(); return v % 2 ? -(v + 1) / 2 : v / 2; }
    if (f === 7) return !!r.varint();
    r.skip(k & 7);
  }
}

function rings(geom, toLL) {
  const r = reader(geom), out = [];
  let x = 0, y = 0, ring = null;
  const zz = v => v % 2 ? -(v + 1) / 2 : v / 2;
  while (!r.done) {
    const c = r.varint(), cmd = c & 7, count = c >> 3;
    if (cmd === 7) { if (ring && ring.length > 2) out.push(ring); ring = null; continue; }
    for (let i = 0; i < count; i++) {
      x += zz(r.varint()); y += zz(r.varint());
      if (cmd === 1) ring = [];
      ring.push(toLL(x, y));
    }
  }
  return out;
}

// 解出一張圖磚內所有多邊形
function decode(buf, z, tx, ty) {
  const out = [], top = reader(buf);
  while (!top.done) {
    const k = top.varint();
    if (k >> 3 !== 3) { top.skip(k & 7); continue; }
    const l = reader(top.bytes()), feats = [], keys = [], vals = [];
    let extent = 4096;
    while (!l.done) {
      const t = l.varint(), f = t >> 3;
      if (f === 2) feats.push(l.bytes());
      else if (f === 3) keys.push(l.bytes().toString('utf8'));
      else if (f === 4) vals.push(value(l.bytes()));
      else if (f === 5) extent = l.varint();
      else l.skip(t & 7);
    }
    const n = 2 ** z;
    const toLL = (x, y) => [
      (tx + x / extent) / n * 360 - 180,
      Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + y / extent) / n))) * 180 / Math.PI
    ];
    for (const fb of feats) {
      const r = reader(fb), props = {};
      let type = 0, geom = null;
      while (!r.done) {
        const t = r.varint(), f = t >> 3;
        if (f === 2) { const tg = reader(r.bytes()); while (!tg.done) { const key = keys[tg.varint()]; props[key] = vals[tg.varint()]; } }
        else if (f === 3) type = r.varint();
        else if (f === 4) geom = r.bytes();
        else r.skip(t & 7);
      }
      if (type === 3 && geom) for (const ring of rings(geom, toLL)) out.push({ ring, props });
    }
  }
  return out;
}
module.exports = { open, decode, tileId };
