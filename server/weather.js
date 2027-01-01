// 中央氣象署 F-D0047-073：臺中市各行政區未來 3 天逐 3 小時預報
const URL_BASE = 'https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-D0047-073';
const pick = (o, ...k) => { for (const x of k) if (o && o[x] !== undefined) return o[x]; };
const num = v => { const n = parseFloat(String(v).replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? n : null; };

function parse(json, lat, lon) {
  const list = pick(pick(json.records, 'Locations', 'locations')[0], 'Location', 'location');
  const dist = l => Math.hypot(num(pick(l, 'Latitude', 'lat')) - lat, (num(pick(l, 'Longitude', 'lon')) - lon) * 0.91);
  const loc = [...list].sort((a, b) => dist(a) - dist(b))[0];
  const series = (name, key) => {
    const el = pick(loc, 'WeatherElement', 'weatherElement').find(e => pick(e, 'ElementName', 'elementName') === name);
    return (el ? pick(el, 'Time', 'time') : []).map(t => ({
      t: Date.parse(pick(t, 'DataTime', 'StartTime')),
      end: t.EndTime ? Date.parse(t.EndTime) : null,
      v: pick(t, 'ElementValue', 'elementValue')[0][key]
    }));
  };
  const temp = series('溫度', 'Temperature');
  const rh = series('相對濕度', 'RelativeHumidity');
  const wind = series('風速', 'WindSpeed');
  const pop = series('3小時降雨機率', 'ProbabilityOfPrecipitation');
  const wx = series('天氣現象', 'Weather');
  const at = (s, t) => { let r = s[0]; for (const p of s) if (p.t <= t) r = p; return r ? r.v : null; };
  const hours = temp.map(p => ({ t: p.t, temp: num(p.v), rh: num(at(rh, p.t)), wind: num(at(wind, p.t)), pop: num(at(pop, p.t)), wx: at(wx, p.t) || '' }));
  if (!hours.length) throw new Error('氣象署資料格式不符或沒有預報');
  return { district: pick(loc, 'LocationName', 'locationName'), demo: false, hours };
}

// 沒有金鑰時的示範資料（畫面會標示，不是真實預報）
function demo() {
  const start = new Date(); start.setMinutes(0, 0, 0);
  const hours = Array.from({ length: 72 }, (_, i) => {
    const t = start.getTime() + i * 3600e3;
    const h = (new Date(t).getUTCHours() + 8) % 24;
    const day = Math.sin((h - 8) / 24 * 2 * Math.PI);
    return { t, temp: Math.round(20 + 5 * day), rh: Math.round(72 - 15 * day), wind: 2, pop: 10, wx: '多雲（示範）' };
  });
  return { district: '示範資料', demo: true, hours };
}

let cache = null;
async function getWeather(lat, lon) {
  const key = process.env.CWA_API_KEY;
  if (!key) return demo();
  if (!cache || Date.now() - cache.at > 30 * 60e3) {
    const res = await fetch(`${URL_BASE}?Authorization=${encodeURIComponent(key)}&format=JSON`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error('氣象署 API 回應 ' + res.status + '（請檢查授權碼）');
    cache = { at: Date.now(), json: await res.json() };
  }
  return parse(cache.json, lat, lon);
}
module.exports = { getWeather, parse };
