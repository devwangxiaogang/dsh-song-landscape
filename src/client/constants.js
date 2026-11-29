/* ------------------------------------------------------------------ *
 * 0. Constants, Schools Registry & Asset URLs
 * ------------------------------------------------------------------ */

const PLUGIN_ID = 'dsh-song-landscape'
const STORE_KEY = 'dsh-song-landscape'
const SCENE_ID = 'dsh-song-scene'
const SKIN_STYLE_NAME = 'skin'
const SETTINGS_STYLE_NAME = 'settings'

const MODE_DEFAULT = 'default'
const MODE_SONG = 'song'
const TONE_LIGHT = 'light'
const TONE_DARK = 'dark'

const SCHOOL_IDS = ['qinglv', 'jubei', 'bianjiao', 'xuejing']
const DEFAULT_SCHOOL = 'qinglv'

const MOOD_CLEAR = 'clear'
const MOOD_CLOUD = 'cloud'
const MOOD_WET = 'wet'
const MOOD_SNOW = 'snow'
const MOOD_LIST = [MOOD_CLEAR, MOOD_CLOUD, MOOD_WET, MOOD_SNOW]
const MOOD_LABEL = {
  [MOOD_CLEAR]: '晴',
  [MOOD_CLOUD]: '云',
  [MOOD_WET]: '雨',
  [MOOD_SNOW]: '雪',
}

const ART_VERSION = __BUILD_ART_VERSION__
const ASSET_HASHES = __BUILD_ASSET_HASHES__
const SCENE_ART_BASE = '/plugins/dsh-song-landscape/assets'

/**
 * Append per-asset content hash (when present in bake-manifest.json) or
 * package ART_VERSION to defeat DSH's 1-year `immutable` + filename-ETag cache.
 */
function art(file) {
  const tag = (ASSET_HASHES && typeof ASSET_HASHES[file] === 'string' && ASSET_HASHES[file]) || ART_VERSION
  return `${SCENE_ART_BASE}/${file}?v=${tag}`
}

/** Four curated Song Dynasty painting schools. */
const SCHOOLS = {
  qinglv: {
    id: 'qinglv',
    short: '青绿',
    title: '千里青绿',
    en: 'Azure & Malachite Peaks',
    hint: '宋佚名《别苑春山图》 · 大都会艺术博物馆 · CC0',
    colophon: '千里青綠　煙波浩渺',
    seal: '青綠',
    sealChars: ['青', '綠'],
  },
  jubei: {
    id: 'jubei',
    short: '巨碑',
    title: '溪山巨碑',
    en: 'Monumental Ink Peaks',
    hint: '传屈鼎《夏山图》 · 大都会艺术博物馆 · CC0',
    colophon: '溪山行旅　松風萬壑',
    seal: '巨碑',
    sealChars: ['巨', '碑'],
  },
  bianjiao: {
    id: 'bianjiao',
    short: '边角',
    title: '寒江边角',
    en: 'Southern Song One-Corner',
    hint: '马麟《春郊回雁图》 · 克利夫兰艺术博物馆 · CC0',
    colophon: '寒江獨釣　一角煙波',
    seal: '邊角',
    sealChars: ['邊', '角'],
  },
  xuejing: {
    id: 'xuejing',
    short: '雪景',
    title: '雪麓寒林',
    en: 'Winter Snow & Cold Woods',
    hint: '传刘松年《溪山雪意图》 · 大都会艺术博物馆 · CC0',
    colophon: '雪麓寒林　空山清寂',
    seal: '雪霽',
    sealChars: ['雪', '霽'],
  },
}

/** 4 schools × 4 moods × 2 tones = 32 pre-baked WebP URLs. */
const MOOD_ASSETS = {}
for (const schoolId of SCHOOL_IDS) {
  MOOD_ASSETS[schoolId] = {}
  for (const mood of MOOD_LIST) {
    MOOD_ASSETS[schoolId][mood] = {
      [TONE_LIGHT]: art(`song-${schoolId}-${mood}-light.webp`),
      [TONE_DARK]: art(`song-${schoolId}-${mood}-dark.webp`),
    }
  }
}

const BRAND = {
  han: '宋画清供',
  latin: 'SONG LANDSCAPE',
}

const DEFAULT_CHROME = {
  mounting: true,
  colophon: true,
  brandSeal: true,
  bodySerif: true,
}

const DEFAULT_ATMOSPHERE = {
  mode: 'manual',
  mood: MOOD_CLEAR,
  manualMood: MOOD_CLEAR,
  city: '',
}

function assetFor(schoolId, tone, mood) {
  const bySchool = MOOD_ASSETS[schoolId] || MOOD_ASSETS[DEFAULT_SCHOOL]
  if (!bySchool) return null
  const byMood = bySchool[mood] || bySchool[MOOD_CLEAR]
  if (!byMood) return null
  return byMood[tone] || byMood[TONE_LIGHT] || null
}
