const test = require('node:test');
const assert = require('node:assert');
const E = require('../public/js/engine.js');
const pm = require('../server/pmtiles');
const { parse } = require('../server/weather');

// 南邊 20~30 公尺處一棟 30 公尺高的樓
const south = [{ h: 30, pts: [[-10, -20], [10, -20], [10, -30], [-10, -30]] }];

test('低角度太陽被南側大樓擋住，高角度不會', () => {
  assert.equal(E.isBlocked(south, 180, 30, 1.5), true);
  assert.equal(E.isBlocked(south, 180, 70, 1.5), false);
  assert.equal(E.isBlocked(south, 0, 30, 1.5), false);
  assert.equal(E.isBlocked(south, 180, 30, 33), false);
});
test('濕度越高、蒸發越慢；有日照較快', () => {
  const w = { temp: 25, rh: 60, wind: 2, wx: '晴' };
  assert.ok(E.rate(w, false, 0) > E.rate({ ...w, rh: 90 }, false, 0));
  assert.ok(E.rate(w, true, 50) > E.rate(w, false, 50));
});
test('降雨開始時間', () => {
  const hours = [{ t: 0, pop: 10, wx: '晴' }, { t: 3 * 3600e3, pop: 70, wx: '陰' }];
  assert.equal(E.rainStart(hours, 0), 3 * 3600e3);
});
test('PMTiles tile id 符合規格', () => {
  assert.deepEqual([pm.tileId(0, 0, 0), pm.tileId(1, 0, 0), pm.tileId(1, 0, 1), pm.tileId(1, 1, 1), pm.tileId(1, 1, 0), pm.tileId(2, 0, 0)], [0, 1, 2, 3, 4, 5]);
});
test('解析氣象署格式並挑最近行政區', () => {
  const t = (key, v) => ({ DataTime: '2026-12-30T15:00:00+08:00', ElementValue: [{ [key]: v }] });
  const loc = (name, lat) => ({ LocationName: name, Latitude: String(lat), Longitude: '120.65', WeatherElement: [
    { ElementName: '溫度', Time: [t('Temperature', '22')] },
    { ElementName: '相對濕度', Time: [t('RelativeHumidity', '70')] },
    { ElementName: '風速', Time: [t('WindSpeed', '<= 1')] }] });
  const out = parse({ records: { Locations: [{ Location: [loc('遠區', 24.4), loc('西屯區', 24.17)] }] } }, 24.16, 120.65);
  assert.equal(out.district, '西屯區');
  assert.deepEqual([out.hours[0].temp, out.hours[0].rh, out.hours[0].wind], [22, 70, 1]);
});
