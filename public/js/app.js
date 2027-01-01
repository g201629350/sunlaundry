import { createScene } from './scene.js';
const { createApp, nextTick } = window.Vue;
const E = window.Engine;
const taipei = t => new Date(t + 8 * 3600e3).toISOString();

createApp({
  data() {
    const now = taipei(Date.now());
    return {
      pages: { home: '首頁', analyze: '日照分析', records: '紀錄', about: '參考資源' }, page: 'home',
      dirs: { 0: '北', 45: '東北', 90: '東', 135: '東南', 180: '南', 225: '西南', 270: '西', 315: '西北' },
      fabrics: E.FABRICS,
      lat: 24.1638, lon: 120.6467, // 臺中市政府附近
      date: now.slice(0, 10), time: now.slice(11, 16), floor: 3, facing: '180', fabric: 'tshirt',
      loading: false, error: '', source: '', count: 0, estimated: 0,
      weather: null, result: null, records: [], form: { place: '', actual: null }, reminder: ''
    };
  },
  computed: {
    // 最近 10 筆「實際/原始預估」平均，限制在 0.5~2 倍
    factor() {
      const r = this.records.slice(0, 10);
      if (!r.length) return 1;
      return Math.min(2, Math.max(0.5, r.reduce((s, x) => s + x.actual / x.predicted, 0) / r.length));
    }
  },
  watch: {
    date: 'compute', time: 'compute', floor: 'compute', facing: 'compute', fabric: 'compute', factor: 'compute'
  },
  async mounted() {
    window.addEventListener('hashchange', this.route);
    this.parallax();
    this.route();
    try { this.records = await this.api('/api/records'); } catch (e) { this.error = e.message; }
  },
  methods: {
    async api(url, opt) {
      const res = await fetch(url, opt);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || '伺服器錯誤');
      return j;
    },
    fmt(t) { const s = taipei(t); return s.slice(5, 10).replace('-', '/') + ' ' + s.slice(11, 16); },
    async route() {
      const key = location.hash.slice(1);
      this.page = this.pages[key] ? key : 'home';
      await nextTick();
      window.scrollTo(0, 0);
      if (this.page === 'analyze') this.initMap();
      window.ScrollTrigger?.refresh();
    },
    parallax() {
      const { gsap, ScrollTrigger } = window;
      if (!gsap || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      gsap.registerPlugin(ScrollTrigger);
      document.querySelectorAll('.layer').forEach(el => gsap.to(el, {
        yPercent: 100 * el.dataset.speed, ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true }
      }));
      document.querySelectorAll('.reveal').forEach(el => gsap.from(el, {
        y: 60, opacity: 0, duration: 0.8, scrollTrigger: { trigger: el, start: 'top 85%' }
      }));
    },
    initMap() {
      if (this.map) { this.map.invalidateSize(); return; }
      const L = window.L;
      this.map = L.map('map').setView([this.lat, this.lon], 17);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap 貢獻者' }).addTo(this.map);
      this.marker = L.circleMarker([this.lat, this.lon], { radius: 9, color: '#e0005a' }).addTo(this.map);
      this.layer = L.layerGroup().addTo(this.map);
      this.map.on('click', e => this.pick(e.latlng.lat, e.latlng.lng));
      try { this.scene = createScene(document.getElementById('scene')); }
      catch { document.getElementById('scene').textContent = '此裝置不支援 WebGL，無法顯示 3D。'; }
      this.load();
    },
    pick(lat, lon) {
      this.lat = lat; this.lon = lon;
      this.marker.setLatLng([lat, lon]);
      this.load();
    },
    locate() {
      navigator.geolocation?.getCurrentPosition(
        p => { this.map.setView([p.coords.latitude, p.coords.longitude], 17); this.pick(p.coords.latitude, p.coords.longitude); },
        () => { this.error = '無法取得位置，請直接點地圖。'; });
    },
    async load() {
      const id = this.requestId = (this.requestId || 0) + 1;
      this.loading = true; this.error = ''; this.result = null; this.source = '';
      const q = `?lat=${this.lat}&lon=${this.lon}`;
      try {
        const [b, w] = await Promise.all([this.api('/api/buildings' + q), this.api('/api/weather' + q)]);
        if (id !== this.requestId) return; // 使用者已點了別處
        this.local = E.toLocal(b.buildings, this.lat, this.lon);
        this.source = b.source; this.count = b.buildings.length;
        this.estimated = b.buildings.filter(x => x.estimated).length;
        this.weather = w;
        this.layer.clearLayers();
        b.buildings.forEach(x => window.L.polygon(x.ring.map(([lo, la]) => [la, lo]), { weight: 1, color: '#00534f' })
          .bindTooltip(`約 ${Math.round(x.h)} m${x.estimated ? '（推估）' : ''}`).addTo(this.layer));
        this.compute();
      } catch (e) { if (id === this.requestId) this.error = e.message; }
      if (id === this.requestId) this.loading = false;
    },
    compute() {
      this.clearReminders();
      if (!this.weather || !this.local || !this.date || !this.time) return;
      const hours = this.weather.hours;
      const start = Date.parse(`${this.date}T${this.time}:00+08:00`);
      const end = hours[hours.length - 1].t + 3 * 3600e3;
      const o = {
        lat: this.lat, lon: this.lon, local: this.local, date: this.date,
        height: Math.max(0, (this.floor || 1) - 1) * 3.2 + 1.5,
        facing: this.facing === 'open' ? null : Number(this.facing)
      };
      const profile = E.dayProfile(window.SunCalc, o);
      this.scene?.update(this.local, profile, o.height, start);
      if (start < hours[0].t - 3 * 3600e3 || start >= end) {
        this.result = null; this.error = '所選時間超出 3 天預報範圍，請改選現在之後的時間。'; return;
      }
      this.error = '';
      const raw = E.dryTime(window.SunCalc, { ...o, start, hours, fabric: this.fabric });
      const dry = E.dryTime(window.SunCalc, { ...o, start, hours, fabric: this.fabric, factor: this.factor });
      this.result = {
        profile, raw, dry,
        ratio: Math.round(E.ratio(profile) * 100),
        litHours: (profile.filter(p => p.lit).length / 6).toFixed(1),
        shade: E.nextShade(profile, start),
        litNow: profile.some(p => p.lit && Math.abs(p.t - start) <= 5 * 60e3),
        rain: E.rainStart(hours, start),
        now: hours.filter(h => h.t <= start).pop() || hours[0]
      };
    },
    clearReminders() { (this.timers || []).forEach(clearTimeout); this.timers = []; this.reminder = ''; },
    async remind() {
      if (!('Notification' in window) || await Notification.requestPermission() !== 'granted') { this.reminder = '瀏覽器未允許通知'; return; }
      this.clearReminders();
      const add = (t, text) => {
        const wait = t - 15 * 60e3 - Date.now();
        if (wait > 0) this.timers.push(setTimeout(() => new Notification('曬得乾嗎', { body: text }), wait));
      };
      if (this.result.shade) add(this.result.shade.t, `${this.fmt(this.result.shade.t)} 起陽台沒有直射陽光`);
      if (this.result.rain) add(this.result.rain, `${this.fmt(this.result.rain)} 起可能下雨，記得收衣服`);
      this.reminder = `已設定 ${this.timers.length} 個提醒（提前 15 分鐘）`;
    },
    async save() {
      try {
        await this.api('/api/records', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          // 存未校正的原始預估，避免校正係數重複累乘
          body: JSON.stringify({ place: this.form.place, fabric: this.fabric, predicted: this.result.raw.hours, actual: this.form.actual })
        });
        this.form.actual = null;
        this.records = await this.api('/api/records');
      } catch (e) { this.error = e.message; }
    }
  }
}).mount('#app');
