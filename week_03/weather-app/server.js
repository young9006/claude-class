// ── Module imports ───────────────────────────
const express = require('express');
const path = require('path');

// 로컬: .env 에서 OPENWEATHER_API_KEY 로드 (Vercel 에서는 대시보드 환경변수 사용)
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* .env 없음 → 환경변수 사용 */ }

// ── App init & config ────────────────────────
const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = (process.env.OPENWEATHER_API_KEY || '').trim();
const OWM = 'https://api.openweathermap.org';
const CACHE_TTL_MS = 10 * 60 * 1000; // 같은 위치는 10분간 캐시 → 무료 호출 한도 보호

// ── In-memory data stores ────────────────────
// 기본 추천 도시 (검색어가 없을 때 보여주는 목록)
const PRESET_CITIES = [
  { name: '서울',   country: '대한민국', lat: 37.5665, lon: 126.9780 },
  { name: '부산',   country: '대한민국', lat: 35.1796, lon: 129.0756 },
  { name: '제주',   country: '대한민국', lat: 33.4996, lon: 126.5312 },
  { name: '강릉',   country: '대한민국', lat: 37.7519, lon: 128.8761 },
  { name: '대구',   country: '대한민국', lat: 35.8714, lon: 128.6014 },
  { name: '인천',   country: '대한민국', lat: 37.4563, lon: 126.7052 },
  { name: '도쿄',   country: '일본',     lat: 35.6762, lon: 139.6503 },
  { name: '뉴욕',   country: '미국',     lat: 40.7128, lon: -74.0060 },
  { name: '시드니', country: '호주',     lat: -33.8688, lon: 151.2093 },
].map(c => ({ ...c, id: cityId(c.lat, c.lon) }));

const weatherCache = new Map(); // key: "lat,lon" → { at, data }
const geoCache = new Map();     // key: query → { at, data }

// ── Helpers ──────────────────────────────────
function cityId(lat, lon) {
  return `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
}

const regionNames = new Intl.DisplayNames(['ko'], { type: 'region' });
const countryName = code => { try { return regionNames.of(code); } catch { return code || ''; } };

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function owmGet(pathAndQuery) {
  if (!API_KEY) throw new ApiError(500, '서버에 OPENWEATHER_API_KEY가 설정되지 않았어요.');
  const sep = pathAndQuery.includes('?') ? '&' : '?';
  const res = await fetch(`${OWM}${pathAndQuery}${sep}appid=${API_KEY}`);
  if (res.status === 401) throw new ApiError(502, 'OpenWeather API 키가 잘못됐거나 아직 활성화되지 않았어요.');
  if (res.status === 404) throw new ApiError(404, '해당 위치의 날씨를 찾을 수 없어요.');
  if (res.status === 429) throw new ApiError(503, '날씨 API 호출 한도를 초과했어요. 잠시 후 다시 시도해 주세요.');
  if (!res.ok) throw new ApiError(502, `날씨 서비스 응답 오류 (${res.status})`);
  return res.json();
}

// OpenWeather 날씨 코드 → 클라이언트 condition 키
function toCondition(id, icon = '') {
  const night = icon.endsWith('n');
  if (id >= 200 && id < 300) return 'storm';
  if (id >= 300 && id < 600) return 'rain';
  if (id >= 600 && id < 700) return 'snow';
  if (id >= 700 && id < 800) return 'fog';
  if (id === 800) return night ? 'night' : 'sunny';
  if (id === 801 || id === 802) return night ? 'night' : 'partly';
  return 'cloudy';
}

const WIND_DIRS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
const windDir = deg => WIND_DIRS[Math.round(((deg || 0) % 360) / 45) % 8];
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

// unix 초 + 도시 timezone(초) → 도시 현지 시각을 담은 Date (UTC getter로 읽는다)
const localDate = (unix, tz) => new Date((unix + tz) * 1000);
const hhmm = d => `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
const dateKey = d => d.toISOString().slice(0, 10);

function buildDaily(forecastList, current, tz) {
  const todayKey = dateKey(localDate(current.dt, tz));
  const groups = new Map();
  for (const item of forecastList) {
    const d = localDate(item.dt, tz);
    const key = dateKey(d);
    if (!groups.has(key)) groups.set(key, { date: d, items: [] });
    groups.get(key).items.push(item);
  }
  // 오늘 그룹에 현재 관측값 포함 (저녁에는 예보가 몇 개 안 남기 때문)
  if (!groups.has(todayKey)) groups.set(todayKey, { date: localDate(current.dt, tz), items: [] });

  const dayIndex = key => Math.round((Date.parse(key) - Date.parse(todayKey)) / 86400000);

  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, { date, items }]) => {
      const temps = items.flatMap(i => [i.main.temp_min, i.main.temp_max]);
      if (key === todayKey) temps.push(current.main.temp);
      // 대표 날씨: 낮 시간(9~18시) 예보 중 가장 많이 나온 상태, 없으면 전체 중
      const daytime = items.filter(i => { const h = localDate(i.dt, tz).getUTCHours(); return h >= 9 && h <= 18; });
      const pool = (daytime.length ? daytime : items).map(i => toCondition(i.weather[0].id, i.weather[0].icon.replace('n', 'd')));
      if (key === todayKey && pool.length === 0) pool.push(toCondition(current.weather[0].id, 'd'));
      const counts = pool.reduce((m, c) => m.set(c, (m.get(c) || 0) + 1), new Map());
      const condition = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const idx = dayIndex(key);
      const avg = arr => (arr.length ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length) : null);
      return {
        label: idx === 0 ? '오늘' : idx === 1 ? '내일' : `${WEEKDAYS[date.getUTCDay()]}요일`,
        short: `${date.getUTCMonth() + 1}/${date.getUTCDate()}`,
        condition,
        low: Math.round(Math.min(...temps)),
        high: Math.round(Math.max(...temps)),
        pop: Math.round(Math.max(0, ...items.map(i => i.pop || 0)) * 100),
        wind: +Math.max(key === todayKey ? current.wind.speed : 0, ...items.map(i => i.wind.speed)).toFixed(1),
        humidity: avg(items.map(i => i.main.humidity)) ?? current.main.humidity,
      };
    })
    .filter(d => Number.isFinite(d.low))
    .slice(0, 6);
}

async function getWeather({ lat, lon, name, country }) {
  const key = cityId(lat, lon);
  const cached = weatherCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return { ...cached.data, cached: true };

  const q = `lat=${lat}&lon=${lon}`;
  const [current, forecast, air] = await Promise.all([
    owmGet(`/data/2.5/weather?${q}&units=metric&lang=kr`),
    owmGet(`/data/2.5/forecast?${q}&units=metric&lang=kr`),
    owmGet(`/data/2.5/air_pollution?${q}`).catch(() => null), // 대기질은 실패해도 나머지는 보여준다
  ]);

  const tz = current.timezone;
  const nowLocal = localDate(Math.floor(Date.now() / 1000), tz);
  const w = current.weather[0];

  const hourly = [
    { label: '지금', temp: Math.round(current.main.temp), condition: toCondition(w.id, w.icon), pop: 0 },
    ...forecast.list.slice(0, 8).map(i => ({
      label: `${localDate(i.dt, tz).getUTCHours()}시`,
      temp: Math.round(i.main.temp),
      condition: toCondition(i.weather[0].id, i.weather[0].icon),
      pop: Math.round((i.pop || 0) * 100),
    })),
  ];
  hourly[0].pop = hourly[1]?.pop ?? 0;

  const data = {
    city: {
      id: key,
      name: name || current.name,
      country: country || countryName(current.sys.country),
      lat: Number(lat), lon: Number(lon),
    },
    localTime: hhmm(nowLocal),
    updatedAt: hhmm(localDate(current.dt, tz)),
    current: {
      temp: Math.round(current.main.temp),
      feelsLike: Math.round(current.main.feels_like),
      condition: toCondition(w.id, w.icon),
      description: w.description,
      humidity: current.main.humidity,
      wind: +current.wind.speed.toFixed(1),
      windDir: windDir(current.wind.deg),
      visibility: current.visibility != null ? +(current.visibility / 1000).toFixed(1) : null,
      pressure: current.main.pressure,
      clouds: current.clouds?.all ?? null,
      sunrise: hhmm(localDate(current.sys.sunrise, tz)),
      sunset: hhmm(localDate(current.sys.sunset, tz)),
      pm25: air ? Math.round(air.list[0].components.pm2_5) : null,
      pm10: air ? Math.round(air.list[0].components.pm10) : null,
    },
    hourly,
    daily: buildDaily(forecast.list, current, tz),
  };

  weatherCache.set(key, { at: Date.now(), data });
  return data;
}

function parseCoord(value, limit) {
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

// ── Middleware ───────────────────────────────
app.use(express.json());
// 정적 서빙은 index.html 하나만 한다 (폴더 통째로 열면 server.js·.env 가 노출될 수 있음)

// ── API routes ───────────────────────────────
app.get('/api/cities', (_req, res) => {
  res.json({ success: true, data: PRESET_CITIES });
});

app.get('/api/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ success: true, data: PRESET_CITIES });
    if (q.length > 60) return res.status(400).json({ success: false, message: '검색어가 너무 길어요.' });

    const cached = geoCache.get(q);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS * 6) return res.json({ success: true, data: cached.data });

    const results = await owmGet(`/geo/1.0/direct?q=${encodeURIComponent(q)}&limit=5`);
    const seen = new Set();
    const data = results
      .map(r => ({
        id: cityId(r.lat, r.lon),
        name: r.local_names?.ko || r.name,
        country: [countryName(r.country), r.state].filter(Boolean).join(' · '),
        lat: r.lat, lon: r.lon,
      }))
      .filter(c => (seen.has(c.id) ? false : seen.add(c.id)));
    geoCache.set(q, { at: Date.now(), data });
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

app.get('/api/weather', async (req, res, next) => {
  try {
    const lat = parseCoord(req.query.lat, 90);
    const lon = parseCoord(req.query.lon, 180);
    if (lat === null || lon === null) {
      return res.status(400).json({ success: false, message: 'lat(-90~90)과 lon(-180~180)이 필요해요.' });
    }
    const name = req.query.name ? String(req.query.name).slice(0, 60) : undefined;
    const country = req.query.country ? String(req.query.country).slice(0, 60) : undefined;
    const data = await getWeather({ lat, lon, name, country });
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ success: false, message: 'API endpoint not found' });
});

// ── SPA fallback (Express 5 문법) ─────────────
app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ── Error handler ────────────────────────────
app.use((err, _req, res, _next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ success: false, message: err.message });
  }
  console.error(err);
  res.status(500).json({ success: false, message: '서버 오류가 발생했어요.' });
});

// ── Startup & export ─────────────────────────
// Local: 서버 시작 / Vercel: app export
if (require.main === module) {
  if (!API_KEY) console.warn('⚠️  OPENWEATHER_API_KEY 가 없어요. .env 파일을 확인하세요.');
  app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
}
module.exports = app;
