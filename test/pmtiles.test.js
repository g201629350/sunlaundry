const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const pm = require('../server/pmtiles');

const vi = n => { const a = []; do { a.push((n % 128) | (n >= 128 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return Buffer.from(a); };
const field = (f, b) => Buffer.concat([vi(f * 8 + 2), vi(b.length), b]);
const num = (f, n) => Buffer.concat([vi(f * 8), vi(n)]);
const zz = n => n >= 0 ? n * 2 : -n * 2 - 1;

test('讀得出 PMTiles 內的建物多邊形與高度', () => {
  const geom = Buffer.concat([9, zz(100), zz(100), 26, zz(50), zz(0), zz(0), zz(50), zz(-50), zz(0), 15].map(vi));
  const feature = Buffer.concat([field(2, Buffer.concat([vi(0), vi(0)])), num(3, 3), field(4, geom)]);
  const layer = Buffer.concat([field(1, Buffer.from('building')), field(2, feature), field(3, Buffer.from('h')), field(4, num(5, 45)), num(5, 4096)]);
  const tile = zlib.gzipSync(field(3, layer));
  const z = 14, x = 13681, y = 7050;
  const dir = zlib.gzipSync(Buffer.concat([1, pm.tileId(z, x, y), 1, tile.length, 1].map(vi)));
  const h = Buffer.alloc(127); h.write('PMTiles'); h[7] = 3;
  const u = (o, v) => h.writeBigUInt64LE(BigInt(v), o);
  u(8, 127); u(16, dir.length); u(56, 127 + dir.length); u(64, tile.length);
  h[97] = 2; h[98] = 2; h[99] = 1; h[100] = 14; h[101] = 14;
  const file = path.join(os.tmpdir(), 't.pmtiles');
  fs.writeFileSync(file, Buffer.concat([h, dir, tile]));
  const a = pm.open(file);
  const out = pm.decode(a.getTile(z, x, y), z, x, y);
  assert.equal(out.length, 1);
  assert.equal(out[0].props.h, 45);
  assert.equal(out[0].ring.length, 4);
  assert.equal(a.getTile(z, x + 1, y), null);
});
