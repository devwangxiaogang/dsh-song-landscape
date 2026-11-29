/**
 * Canonical registry of the 4 Song Dynasty painting schools, 4 atmospheric moods,
 * 2 tones, and Stage B deterministic grading / safe-zone parameters.
 *
 * Shared by:
 *   - tools/gen-masks.mjs     (3-band depth mask synthesis)
 *   - art/song-stage.html     (Canvas2D CPU photometric & atmospheric pipeline)
 *   - tools/bake-song.mjs     (2048x1152 WebP baking + manifest generation)
 *   - preview/plate-lab.html  (visual & safe-zone lab)
 */

export const SCHOOL_ORDER = ['qinglv', 'jubei', 'bianjiao', 'xuejing']
// Crop is [left, top, width, height] in source fractions. Scale uniformly to
// the destination height and align the selected detail to the right edge.
export const PLATE_PREP = {
  qinglv: {
    crop: [0.006, 0.198, 0.797, 0.724], destRight: 1.025, destBottom: 1.035, destHeight: 0.91,
    featherPx: 230, paper: [149, 118, 90], silk: [238, 229, 207], toneLift: 2.8, mineralBoost: 1,
  },
  jubei: {
    crop: [0.012, 0.05, 0.447, 0.895], destRight: 1.023, destBottom: 1.012, destHeight: 0.98,
    featherPx: 185, paper: [130, 113, 86], silk: [236, 227, 206], toneLift: 2.6, flipX: true,
  },
  bianjiao: {
    crop: [0.229, 0.357, 0.55, 0.505], destRight: 1.014, destBottom: 1.025, destHeight: 0.68,
    featherPx: 188, paper: [153, 124, 84], silk: [240, 231, 210], toneLift: 2.7,
  },
  xuejing: {
    crop: [0.008, 0.094, 0.984, 0.814], destRight: 1.015, destBottom: 1.025, destHeight: 0.79,
    featherPx: 280, paper: [166, 135, 95], silk: [235, 231, 218], toneLift: 2.0,
  },
}
export const MOOD_ORDER = ['clear', 'cloud', 'wet', 'snow']
export const TONE_ORDER = ['light', 'dark']

export const ASSET_SPEC = {
  width: 2048,
  height: 1152,
  qualitySteps: [78, 74, 70, 66],
  targetMaxKb: 115,
  hardMaxKb: 120,
}

/** DSH 4-layer --dsw-alias-bg-base composite constants: A4 = 1 - (1 - a)^4. */
export const SHELL_VEIL = {
  light: {
    hex: '#F3ECDC',
    rgb: [243, 236, 220],
    alphaPerLayer: 0.14,
    compositeAlpha: 1 - Math.pow(1 - 0.14, 4), // 0.45299184
  },
  dark: {
    hex: '#10161B',
    rgb: [16, 22, 27],
    alphaPerLayer: 0.2,
    compositeAlpha: 1 - Math.pow(1 - 0.2, 4), // 0.5904
  },
}

/** UI central reading safe-zone bounds (normalized 0..1). */
export const SAFE_ZONE = {
  x0: 0.24,
  x1: 0.76,
  y0: 0.10,
  y1: 0.86,
}

/** Post-4-layer composite luminance & smoothness acceptance bounds. */
export const SAFE_ZONE_TARGETS = {
  lightDefault: { minCompositeL: 88.2, minRawL: 84.5, maxSigmaL: 5.2, maxSigmaY: 13.5 },
  lightSnow: { minCompositeL: 85.4, minRawL: 79.5, maxSigmaL: 5.2, maxSigmaY: 13.5 },
  dark: { maxCompositeL: 11.6, maxRawL: 18.0, maxSigmaL: 4.8, maxSigmaY: 12.5 },
}

export const MOOD_META = {
  clear: { id: 'clear', label: '晴', hint: '晴岚明丽' },
  cloud: { id: 'cloud', label: '云', hint: '烟岚出没' },
  wet: { id: 'wet', label: '雨', hint: '潇湘烟雨' },
  snow: { id: 'snow', label: '雪', hint: '寒山飞雪' },
}

export const SCHOOLS = {
  qinglv: {
    id: 'qinglv',
    label: '青绿',
    title: '千里青绿',
    era: '宋代青绿设色',
    hint: '石青石绿 · 烟波江岸，金碧明润',
    seal: '青綠',
    verse: '千里青綠　煙波浩渺',
    rawFile: 'refs/song/qinglv-raw.png',
    maskFile: 'art/masks/qinglv-depth.png',
    seed: 0x50a1,
    /** Fallback placeholder silk & accent tint (only used by --placeholders). */
    placeholder: {
      lightSilk: [243, 236, 220],
      lightAccent: [52, 108, 114],
      darkSilk: [16, 23, 28],
      darkAccent: [68, 128, 138],
    },
    /** Spatial depth prior weights for gen-masks.mjs (right mountain + lower flanks, calm center). */
    maskPrior: {
      nearHotspots: [
        { cx: 0.88, cy: 0.78, rx: 0.24, ry: 0.34, w: 1.0 },
        { cx: 0.08, cy: 0.84, rx: 0.16, ry: 0.22, w: 0.72 },
      ],
      midHotspots: [
        { cx: 0.86, cy: 0.46, rx: 0.26, ry: 0.30, w: 0.88 },
        { cx: 0.12, cy: 0.56, rx: 0.20, ry: 0.26, w: 0.62 },
        { cx: 0.52, cy: 0.88, rx: 0.28, ry: 0.14, w: 0.42 },
      ],
      inkWeight: 0.42,
      chromaWeight: 0.25,
    },
    /** Stage B Canvas2D photometric parameters. */
    grade: {
      silkLight: [244, 237, 222],
      silkDark: [15, 22, 27],
      mistLight: [247, 241, 229],
      mistDark: [30, 44, 53],
      weaveStrength: 0.007,
      lightSaturation: 1.06,
      lightContrast: 1.03,
      darkMineralBoost: 1.32,
      darkRimTint: [78, 116, 128],
      darkRimStrength: 0.20,
      veilBaseLight: 0.52,
      veilBaseDark: 0.56,
      snowLightDefault: false,
      ranTianSky: false,
    },
  },

  jubei: {
    id: 'jubei',
    label: '巨碑',
    title: '溪山巨碑',
    era: '北宋全景水墨',
    hint: '《夏山图》局部 · 主峰居右，云锁山腰',
    seal: '巨碑',
    verse: '溪山行旅　松風萬壑',
    rawFile: 'refs/song/jubei-raw.png',
    maskFile: 'art/masks/jubei-depth.png',
    seed: 0x50b2,
    placeholder: {
      lightSilk: [241, 234, 218],
      lightAccent: [68, 66, 58],
      darkSilk: [16, 21, 25],
      darkAccent: [74, 88, 96],
    },
    maskPrior: {
      nearHotspots: [
        { cx: 0.86, cy: 0.74, rx: 0.26, ry: 0.38, w: 1.0 },
        { cx: 0.08, cy: 0.78, rx: 0.17, ry: 0.28, w: 0.75 },
      ],
      midHotspots: [
        { cx: 0.84, cy: 0.34, rx: 0.24, ry: 0.34, w: 0.94 },
        { cx: 0.14, cy: 0.48, rx: 0.20, ry: 0.28, w: 0.65 },
      ],
      inkWeight: 0.50,
      chromaWeight: 0.10,
    },
    grade: {
      silkLight: [242, 235, 220],
      silkDark: [15, 21, 26],
      mistLight: [246, 240, 227],
      mistDark: [32, 43, 52],
      weaveStrength: 0.008,
      lightSaturation: 0.96,
      lightContrast: 1.06,
      darkMineralBoost: 1.15,
      darkRimTint: [84, 106, 120],
      darkRimStrength: 0.24,
      veilBaseLight: 0.56,
      veilBaseDark: 0.60,
      snowLightDefault: false,
      ranTianSky: false,
    },
  },

  bianjiao: {
    id: 'bianjiao',
    label: '边角',
    title: '寒江边角',
    era: '南宋马麟',
    hint: '《春郊回雁图》局部 · 人行江岸，水天相接',
    seal: '邊角',
    verse: '寒江獨釣　一角煙波',
    rawFile: 'refs/song/bianjiao-raw.png',
    maskFile: 'art/masks/bianjiao-depth.png',
    seed: 0x50c3,
    placeholder: {
      lightSilk: [245, 239, 226],
      lightAccent: [58, 72, 76],
      darkSilk: [15, 21, 26],
      darkAccent: [72, 102, 114],
    },
    maskPrior: {
      nearHotspots: [
        { cx: 0.88, cy: 0.82, rx: 0.25, ry: 0.30, w: 1.0 },
      ],
      midHotspots: [
        { cx: 0.80, cy: 0.62, rx: 0.20, ry: 0.22, w: 0.68 },
        { cx: 0.10, cy: 0.72, rx: 0.16, ry: 0.18, w: 0.48 },
      ],
      inkWeight: 0.48,
      chromaWeight: 0.12,
    },
    grade: {
      silkLight: [245, 239, 226],
      silkDark: [15, 21, 26],
      mistLight: [248, 243, 232],
      mistDark: [30, 42, 51],
      weaveStrength: 0.006,
      lightSaturation: 0.94,
      lightContrast: 1.05,
      darkMineralBoost: 1.12,
      darkRimTint: [78, 104, 118],
      darkRimStrength: 0.22,
      veilBaseLight: 0.40,
      veilBaseDark: 0.48,
      snowLightDefault: false,
      ranTianSky: false,
    },
  },

  xuejing: {
    id: 'xuejing',
    label: '雪景',
    title: '雪麓寒林',
    era: '宋院寒林雪霁',
    hint: '染天留白 · 寒林素雪，空山清寂',
    seal: '雪霽',
    verse: '雪麓寒林　空山清寂',
    rawFile: 'refs/song/xuejing-raw.png',
    maskFile: 'art/masks/xuejing-depth.png',
    seed: 0x50d4,
    placeholder: {
      lightSilk: [236, 234, 226],
      lightAccent: [72, 86, 94],
      darkSilk: [15, 22, 28],
      darkAccent: [112, 134, 146],
    },
    maskPrior: {
      nearHotspots: [
        { cx: 0.86, cy: 0.76, rx: 0.26, ry: 0.34, w: 1.0 },
        { cx: 0.10, cy: 0.82, rx: 0.18, ry: 0.24, w: 0.74 },
      ],
      midHotspots: [
        { cx: 0.84, cy: 0.42, rx: 0.26, ry: 0.32, w: 0.86 },
        { cx: 0.15, cy: 0.50, rx: 0.20, ry: 0.26, w: 0.62 },
      ],
      inkWeight: 0.45,
      chromaWeight: 0.08,
    },
    grade: {
      silkLight: [238, 236, 228],
      silkDark: [15, 22, 28],
      mistLight: [244, 243, 238],
      mistDark: [36, 48, 58],
      weaveStrength: 0.006,
      lightSaturation: 0.85,
      lightContrast: 1.05,
      darkMineralBoost: 1.08,
      darkRimTint: [102, 126, 140],
      darkRimStrength: 0.26,
      veilBaseLight: 0.48,
      veilBaseDark: 0.56,
      snowLightDefault: true,
      ranTianSky: true,
    },
  },
}

export function assetFileName(school, mood, tone) {
  return `song-${school}-${mood}-${tone}.webp`
}

export function allAssetTriples() {
  const list = []
  for (const school of SCHOOL_ORDER) {
    for (const mood of MOOD_ORDER) {
      for (const tone of TONE_ORDER) {
        list.push({ school, mood, tone, file: assetFileName(school, mood, tone) })
      }
    }
  }
  return list
}
