// 日照遮蔭 + 曬乾時間計算（瀏覽器與 Node 測試共用）
(function (root) {
  const M = 111320, RAD = Math.PI / 180;

  // 建物座標轉成以觀測點為原點的公尺座標（x 東、y 北）
  function toLocal(buildings, lat, lon) {
    return buildings.map(b => ({ h: b.h, estimated: b.estimated, pts: b.ring.map(([x, y]) => [(x - lon) * M * Math.cos(lat * RAD), (y - lat) * M]) }));
  }
  function contains(pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > 0) !== (yj > 0) && 0 < (xj - xi) * -yi / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  // 沿方位角(北=0、順時針)射線，回傳到多邊形最近距離
  function rayDistance(pts, az) {
    const dx = Math.sin(az * RAD), dy = Math.cos(az * RAD);
    let best = Infinity;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[j], ex = pts[i][0] - ax, ey = pts[i][1] - ay;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (ax * ey - ay * ex) / den, u = (ax * dy - ay * dx) / den;
      if (t > 0.3 && u >= 0 && u <= 1 && t < best) best = t;
    }
    return best;
  }
  function isBlocked(local, az, alt, obsH) {
    const tan = Math.tan(alt * RAD);
    return local.some(b => b.h > obsH && !contains(b.pts) && (b.h - obsH) / rayDistance(b.pts, az) > tan);
  }
  // SunCalc 1.9 的方位角以南為 0、向西為正
  function sunAt(SunCalc, t, lat, lon) {
    const p = SunCalc.getPosition(new Date(t), lat, lon);
    return { az: (p.azimuth / RAD + 540) % 360, alt: p.altitude / RAD };
  }
  // 一天的日照時間軸；facing = null 代表露天
  function dayProfile(SunCalc, o) {
    const step = 10 * 60e3, start = Date.parse(o.date + 'T00:00:00+08:00'), out = [];
    for (let t = start; t < start + 86400e3; t += step) {
      const s = sunAt(SunCalc, t, o.lat, o.lon);
      if (s.alt <= 0) continue;
      const behind = o.facing != null && Math.cos((s.az - o.facing) * RAD) <= 0;
      const blocked = !behind && isBlocked(o.local, s.az, s.alt, o.height);
      out.push({ t, ...s, lit: !behind && !blocked, reason: blocked ? '建築遮擋' : behind ? '背向陽光' : '' });
    }
    return out;
  }
  const ratio = p => p.length ? p.filter(x => x.lit).length / p.length : 0;
  // 下一次由有日照變成沒日照
  function nextShade(profile, now) {
    for (let i = 1; i < profile.length; i++) if (profile[i].t >= now && profile[i - 1].lit && !profile[i].lit) return profile[i];
    return null;
  }
  const isRain = h => (h.pop != null && h.pop >= 50) || /雨/.test(h.wx);
  function weatherAt(hours, t) { let r = null; for (const h of hours) if (h.t <= t) r = h; return r || hours[0]; }
  function rainStart(hours, now) {
    const h = hours.find((x, i) => isRain(x) && (hours[i + 1] ? hours[i + 1].t : x.t + 3 * 3600e3) > now);
    return h ? Math.max(h.t, now) : null;
  }

  // 每平方公尺布面需蒸發水量(kg)，經驗假設值
  const FABRICS = { sport: ['排汗衫', 0.18], tshirt: ['棉 T 恤', 0.35], towel: ['浴巾', 0.9], jeans: ['牛仔褲', 1.3] };
  // 蒸發速率 kg/m²/h：Penman 風力項 + 直射日照加成
  function rate(w, lit, alt) {
    const es = 0.6108 * Math.exp(17.27 * w.temp / (w.temp + 237.3));
    const vpd = es * (1 - Math.min(w.rh, 98) / 100);
    const air = 0.7 * 0.108 * (1 + 0.54 * (w.wind || 0)) * vpd;
    const cloud = /晴/.test(w.wx) ? 1 : /陰|雨/.test(w.wx) ? 0.25 : 0.6;
    return air + (lit ? 0.25 * cloud * Math.sin(alt * RAD) : 0);
  }
  // 由 start 起每 10 分鐘累積蒸發量；後段 30% 水分乾得較慢
  function dryTime(SunCalc, o) {
    const total = FABRICS[o.fabric][1], step = 10 * 60e3, profiles = {};
    let left = total, t = o.start;
    const limit = Math.min(o.start + 48 * 3600e3, o.hours[o.hours.length - 1].t + 3 * 3600e3);
    for (; t < limit && left > 0; t += step) {
      const date = new Date(t + 8 * 3600e3).toISOString().slice(0, 10);
      profiles[date] = profiles[date] || dayProfile(SunCalc, { ...o, date });
      const slot = profiles[date].find(p => Math.abs(p.t - t) <= step / 2);
      const r = rate(weatherAt(o.hours, t), slot && slot.lit, slot ? slot.alt : 0);
      left -= r * (left < total * 0.3 ? 0.5 : 1) / 6 / (o.factor || 1);
    }
    return left <= 0 ? { done: t, hours: (t - o.start) / 3600e3 } : null;
  }
  const api = { toLocal, rayDistance, isBlocked, sunAt, dayProfile, ratio, nextShade, rainStart, isRain, rate, dryTime, FABRICS };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
