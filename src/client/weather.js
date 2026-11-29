/* ------------------------------------------------------------------ *
 * 4. Atmosphere, Inline SVG Precipitation Tiles & Optional Open-Meteo
 * ------------------------------------------------------------------ */

const WX_ENDPOINT = 'https://api.open-meteo.com/v1/forecast'
const GEO_ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search'
const WX_FIELDS =
  'temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m,is_day,relative_humidity_2m'
const WX_TTL = 12 * 60 * 1000
const WX_RETRY = 90 * 1000
const WX_TIMEOUT = 9000
const WX_CACHE = `${STORE_KEY}:weather:cache`
const GEO_STORE = `${STORE_KEY}:weather:places`

const EMPTY_WEATHER = {
  mood: MOOD_CLEAR,
  code: 0,
  cloud: 0,
  precip: 0,
  wind: 0,
  humidity: 0,
  day: 1,
  at: 0,
  place: '',
}

/** Deterministic atmospheric envelopes used for offline manual mood lock. */
const MOOD_PRESET = {
  [MOOD_CLEAR]: { cloud: 4, precip: 0, wind: 6 },
  [MOOD_CLOUD]: { cloud: 82, precip: 0, wind: 10 },
  [MOOD_WET]: { cloud: 92, precip: 1.5, wind: 18 },
  [MOOD_SNOW]: { cloud: 88, precip: 1.8, wind: 9 },
}

const MOOD_HINT = {
  [MOOD_CLEAR]: '离线晴岚 · 零外网请求',
  [MOOD_CLOUD]: '离线烟岚 · 米家云山意',
  [MOOD_WET]: '离线烟雨 · 潇湘墨雨丝',
  [MOOD_SNOW]: '离线飞雪 · 染天蛤粉雪',
}

/** Deterministic PRNG for seamless toroidal precipitation tiles. */
function wxRand(seed) {
  let t = seed >>> 0
  return () => {
    t = (t + 0x6d2b79f5) >>> 0
    let x = Math.imul(t ^ (t >>> 15), 1 | t)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

const WX_TILE_CACHE = new Map()

/**
 * 512x512 seamless inline SVG tile for rain (墨雨丝) or snow (蛤粉雪点).
 * Zero network bytes, zero runtime filter/canvas, GPU-scrolled via translate3d.
 * Never generates petals or fireflies (preserves Song stillness in clear mode).
 */
function wxTile(kind, tone, level) {
  const key = `${kind}:${tone}:${level}`
  const hit = WX_TILE_CACHE.get(key)
  if (hit) return hit
  const size = 512
  const rand = wxRand(kind === MOOD_SNOW ? 0x5091 : 0x5a17)
  const dark = tone === TONE_DARK
  const parts = []

  if (kind === MOOD_SNOW) {
    // 蛤粉雪点: ink-shadowed pale flecks in Light, warm clam-white in Dark
    const fill = dark ? '#EFEAE0' : '#7A8B94'
    const base = dark ? 0.26 : 0.2
    const count = level === 2 ? 140 : level === 1 ? 104 : 76
    for (let i = 0; i < count; i += 1) {
      const x = rand() * size
      const y = rand() * size
      const near = rand() < 0.14
      const r = (near ? 2.4 + rand() * 1.6 : 0.85 + rand() * 1.85).toFixed(2)
      const o = (near ? base * 0.62 + rand() * 0.12 : base + rand() * 0.28).toFixed(2)
      for (const dy of [-size, 0, size]) {
        for (const dx of [-size, 0, size]) {
          parts.push(
            `<circle cx="${(x + dx).toFixed(1)}" cy="${(y + dy).toFixed(1)}" r="${r}" fill="${fill}" opacity="${o}"/>`,
          )
        }
      }
    }
  } else {
    // 墨雨丝: mineral-indigo fine diagonal ink strokes
    const stroke = dark ? '#A9C4D2' : '#3D555E'
    const base = dark ? 0.08 : 0.09
    const span = dark ? 0.11 : 0.13
    const count = level === 2 ? 128 : level === 1 ? 92 : 62
    for (let i = 0; i < count; i += 1) {
      const x = rand() * size
      const y = rand() * size
      const len = size * (0.034 + rand() * 0.052)
      const dxLen = len * (0.17 + rand() * 0.11)
      const w = (0.55 + rand() * 0.8).toFixed(2)
      const o = (base + rand() * span).toFixed(2)
      for (const dy of [-size, 0, size]) {
        for (const dx of [-size, 0, size]) {
          parts.push(
            `<line x1="${(x + dx).toFixed(1)}" y1="${(y + dy).toFixed(1)}" x2="${(x + dx - dxLen).toFixed(1)}" y2="${(y + dy + len).toFixed(1)}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" opacity="${o}"/>`,
          )
        }
      }
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${parts.join('')}</svg>`
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
  WX_TILE_CACHE.set(key, url)
  return url
}

function moodOfWeather(code, cloudCover) {
  if (code === undefined || code === null) return MOOD_CLEAR
  const n = Number(code)
  if ((n >= 71 && n <= 77) || n === 85 || n === 86) return MOOD_SNOW
  if (n >= 95 || n >= 51) return MOOD_WET
  if (n === 45 || n === 48 || n >= 2) return MOOD_CLOUD
  return Number(cloudCover) >= 55 ? MOOD_CLOUD : MOOD_CLEAR
}

const TZ_PLACES = {
  'Asia/Shanghai': { name: '上海', lat: 31.22, lon: 121.46 },
  'Asia/Urumqi': { name: '乌鲁木齐', lat: 43.83, lon: 87.62 },
  'Asia/Hong_Kong': { name: '香港', lat: 22.32, lon: 114.17 },
  'Asia/Macau': { name: '澳门', lat: 22.2, lon: 113.54 },
  'Asia/Taipei': { name: '台北', lat: 25.03, lon: 121.57 },
  'Asia/Tokyo': { name: '东京', lat: 35.68, lon: 139.69 },
  'Asia/Seoul': { name: '首尔', lat: 37.57, lon: 126.98 },
  'Asia/Singapore': { name: '新加坡', lat: 1.35, lon: 103.82 },
  'Asia/Bangkok': { name: '曼谷', lat: 13.76, lon: 100.5 },
  'Asia/Dubai': { name: '迪拜', lat: 25.2, lon: 55.27 },
  'Asia/Kolkata': { name: '加尔各答', lat: 22.57, lon: 88.36 },
  'Europe/London': { name: '伦敦', lat: 51.51, lon: -0.13 },
  'Europe/Paris': { name: '巴黎', lat: 48.86, lon: 2.35 },
  'Europe/Berlin': { name: '柏林', lat: 52.52, lon: 13.4 },
  'Europe/Moscow': { name: '莫斯科', lat: 55.76, lon: 37.62 },
  'America/New_York': { name: '纽约', lat: 40.71, lon: -74.01 },
  'America/Chicago': { name: '芝加哥', lat: 41.88, lon: -87.63 },
  'America/Denver': { name: '丹佛', lat: 39.74, lon: -104.99 },
  'America/Los_Angeles': { name: '洛杉矶', lat: 34.05, lon: -118.24 },
  'America/Sao_Paulo': { name: '圣保罗', lat: -23.55, lon: -46.63 },
  'Australia/Sydney': { name: '悉尼', lat: -33.87, lon: 151.21 },
  'Pacific/Auckland': { name: '奥克兰', lat: -36.85, lon: 174.76 },
}

function defaultPlace() {
  let tz = ''
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    tz = ''
  }
  return TZ_PLACES[tz] || TZ_PLACES['Asia/Shanghai']
}

function readWeatherCache() {
  try {
    const raw = window.localStorage.getItem(WX_CACHE)
    if (!raw) return null
    const snap = JSON.parse(raw)
    if (!snap || typeof snap.at !== 'number' || MOOD_LIST.indexOf(snap.mood) < 0) return null
    return { ...EMPTY_WEATHER, ...snap }
  } catch {
    return null
  }
}

function writeWeatherCache(snap) {
  try {
    window.localStorage.setItem(WX_CACHE, JSON.stringify(snap))
  } catch {
    /* ignore restricted storage */
  }
}

function readPlaces() {
  try {
    const raw = window.localStorage.getItem(GEO_STORE)
    if (!raw) return {}
    const book = JSON.parse(raw)
    return book && typeof book === 'object' ? book : {}
  } catch {
    return {}
  }
}

function writePlace(key, place) {
  try {
    const book = readPlaces()
    book[key] = place
    const keys = Object.keys(book)
    for (const stale of keys.slice(0, Math.max(0, keys.length - 8))) delete book[stale]
    window.localStorage.setItem(GEO_STORE, JSON.stringify(book))
  } catch {
    /* ignore restricted storage */
  }
}
