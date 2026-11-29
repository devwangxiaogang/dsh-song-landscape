/* ------------------------------------------------------------------ *
 * 1. Canonical Song Mineral Palette & 162-Token DSH Map
 * ------------------------------------------------------------------ */

const PALETTE = {
  // 古绢昼卷 · 缃色熟绢 (Light)
  songDay: {
    scheme: 'light',
    silk: '#F3ECDC',
    silkHi: '#FAF5E8',
    silkLo: '#E7DEC9',
    ink: '#201E1B',
    inkSoft: '#48433A',
    inkFaint: '#635A4C',
    inkGhost: '#9A8F7C',
    azurite: '#2B5B6C',
    azuriteHi: '#1F4756',
    indigo: '#294D73',
    malachite: '#366B54',
    ochre: '#9A6623',
    warnLabel: '#7E5018',
    cinnabar: '#A63429',
    cinnabarHi: '#BE4234',
    moss: '#53683B',
    inkOn: '#FAF5E8',
  },
  // 靛墨夜山 · 绀青暗绢 × 泥金 (Dark)
  songNight: {
    scheme: 'dark',
    silk: '#10161B',
    silkHi: '#172027',
    silkLo: '#0B1014',
    ink: '#EDE5D4',
    inkSoft: '#C0B8A6',
    inkFaint: '#989284',
    inkGhost: '#63615A',
    azurite: '#66AABB',
    azuriteHi: '#80C0D0',
    indigo: '#84B3DE',
    malachite: '#6EB090',
    ochre: '#D2AA62',
    warnLabel: '#D2AA62',
    cinnabar: '#DA6A56',
    cinnabarHi: '#E87F6B',
    moss: '#92AA73',
    inkOn: '#0B1014',
  },
}

/** rgba() helper from #RRGGBB + alpha. */
function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/** color-mix() helper in sRGB for silk-tinted surfaces. */
function mix(hex, other, weight) {
  return `color-mix(in srgb, ${hex} ${weight}%, ${other})`
}

/**
 * Build the complete 162 unique `--dsw-*` token map plus 5 `--song-*` shell
 * chrome variables for one canonical Song palette. Zero duplicate keys.
 *
 * Dual-accent routing:
 *   - Brand / CTA / selection / focus / trajectory / onboarding / business /
 *     bubble-highlight -> azurite (石青)
 *   - Error / danger / diff-delete / sidebar active bookmark pin -> cinnabar (朱砂)
 */
function tokens(p) {
  const light = p.scheme === 'light'
  const inkOn = p.inkOn

  return {
    // ---------- surfaces (4-layer bg-base composite: 0.14 -> 45.3% L, 0.20 -> 59.0% D) ----------
    '--dsw-alias-bg-base': rgba(p.silk, light ? 0.14 : 0.2),
    '--dsw-alias-bg-layer-1': rgba(p.silkHi, light ? 0.78 : 0.76),
    '--dsw-alias-bg-layer-2': rgba(p.silk, light ? 0.72 : 0.7),
    '--dsw-alias-bg-layer-3': rgba(p.silkLo, light ? 0.64 : 0.62),
    '--dsw-alias-bg-overlay': rgba(p.silkHi, 0.97),
    '--dsw-alias-bg-module-platform': rgba(p.silkLo, light ? 0.58 : 0.56),
    '--dsw-alias-bg-multi-select': rgba(p.silkLo, light ? 0.64 : 0.62),
    '--dsw-alias-bg-skeleton': rgba(p.ink, light ? 0.06 : 0.1),
    '--dsw-alias-bg-document-preview': rgba(p.silkLo, 0.92),
    '--dsw-alias-bg-document-selection': rgba(p.azurite, light ? 0.2 : 0.28),
    '--dsw-alias-bg-mask-1': light ? 'rgba(14, 18, 22, 0.42)' : 'rgba(6, 10, 14, 0.58)',
    '--dsw-alias-bg-mask-2': light ? 'rgba(14, 18, 22, 0.22)' : 'rgba(6, 10, 14, 0.32)',
    '--dsw-alias-bg-mask-3': light ? 'rgba(14, 18, 22, 0.48)' : 'rgba(6, 10, 14, 0.56)',
    '--dsw-alias-bg-mask-photo': rgba('#080c10', 0.88),
    '--dsw-alias-bg-mask-drop': rgba(p.silk, 0.8),

    // ---------- hairlines (装裱绫边) ----------
    '--dsw-alias-border-l1': rgba(p.ink, light ? 0.1 : 0.12),
    '--dsw-alias-border-l2': rgba(p.ink, light ? 0.16 : 0.18),
    '--dsw-alias-border-l2-darkmode-thin': rgba(p.ink, light ? 0.12 : 0.14),
    '--dsw-alias-border-l3': rgba(p.ink, light ? 0.24 : 0.26),
    '--dsw-alias-border-l4': rgba(p.ink, light ? 0.32 : 0.36),
    '--dsw-alias-border-inverted': rgba(p.silkHi, 0.2),
    '--dsw-alias-border-inverted2': rgba(p.silkHi, 0.34),
    '--dsw-alias-border-selected': rgba(p.azurite, light ? 0.62 : 0.64),

    // ---------- type (墨分五色) ----------
    '--dsw-alias-label-primary': p.ink,
    '--dsw-alias-label-secondary': p.inkSoft,
    '--dsw-alias-label-tertiary': p.inkFaint,
    '--dsw-alias-label-caption': p.inkFaint,
    '--dsw-alias-label-dimmed': rgba(p.ink, light ? 0.34 : 0.4),
    '--dsw-alias-label-primary-dimmed': rgba(p.ink, 0.72),
    '--dsw-alias-label-primary-inverted': inkOn,
    '--dsw-alias-label-primary-foreground': inkOn,
    '--dsw-alias-label-primary-bluish': p.ink,
    '--dsw-alias-label-on-color': inkOn,
    '--dsw-alias-label-shimmer': rgba(p.ink, 0.28),
    '--dsw-alias-label-deep-diving': mix(p.azurite, p.ink, 62),
    '--dsw-alias-label-deep-diving-shimmer': mix(p.azurite, p.silk, 28),
    '--dsw-alias-label-document-preview': p.inkSoft,
    '--dsw-alias-menu-icon': p.inkSoft,

    // ---------- brand (石青主交互) ----------
    '--dsw-alias-brand-primary': p.azurite,
    '--dsw-alias-brand-primary-invert': inkOn,
    '--dsw-alias-brand-primary-new-colorprimary-new-color': p.azuriteHi,
    '--dsw-alias-brand-text': p.azurite,
    '--dsw-alias-link': p.indigo,

    // ---------- buttons ----------
    '--dsw-alias-button-primary-fill': p.azurite,
    '--dsw-alias-button-primary-hover': p.azuriteHi,
    '--dsw-alias-button-primary-dimmed': rgba(p.azurite, light ? 0.16 : 0.22),
    '--dsw-alias-button-contrast-fill': p.ink,
    '--dsw-alias-button-elevated-fill': rgba(p.silkHi, 0.96),
    '--dsw-alias-button-floating-fill': rgba(p.silkHi, 0.92),
    '--dsw-alias-button-floating-hover': rgba(p.silkLo, 0.96),
    '--dsw-alias-button-ghost-active-fill': rgba(p.ink, light ? 0.08 : 0.12),
    '--dsw-alias-button-ghost-active-hover': rgba(p.ink, light ? 0.12 : 0.16),
    '--dsw-alias-button-ghost-active-border': rgba(p.ink, 0.28),
    '--dsw-alias-button-info-fill': p.indigo,
    '--dsw-alias-button-info-hover': mix(p.indigo, p.ink, 82),
    '--dsw-alias-button-tool-bar-fill': rgba(p.ink, light ? 0.34 : 0.42),
    '--dsw-alias-button-tool-bar-fill-invisible': rgba(p.ink, 0.08),
    '--dsw-alias-button-tool-bar-hover': rgba(p.ink, 0.5),

    // ---------- interaction ----------
    '--dsw-alias-interactive-bg-hover': rgba(p.ink, light ? 0.05 : 0.08),
    '--dsw-alias-interactive-bg-active': rgba(p.ink, light ? 0.09 : 0.13),
    '--dsw-alias-interactive-bg-hover-accent': rgba(p.azurite, light ? 0.1 : 0.14),
    '--dsw-alias-interactive-bg-hover-danger': rgba(p.cinnabar, light ? 0.12 : 0.16),
    '--dsw-alias-interactive-bg-hover-solid': rgba(p.silkLo, 0.92),

    // ---------- state (石绿成 / 赭石警 / 朱砂误 / 石青务 / 苔绿毕) ----------
    '--dsw-alias-state-success-primary': p.malachite,
    '--dsw-alias-state-success-secondary': mix(p.malachite, p.silk, 62),
    '--dsw-alias-state-success-tertiary': rgba(p.malachite, 0.18),
    '--dsw-alias-state-warn-primary': p.ochre,
    '--dsw-alias-state-warn-secondary': mix(p.ochre, p.silk, 58),
    '--dsw-alias-state-warn-tertiary': rgba(p.ochre, 0.16),
    '--dsw-alias-state-warn-label': p.warnLabel,
    '--dsw-alias-state-error-primary': p.cinnabar,
    '--dsw-alias-state-error-secondary': p.cinnabarHi,
    '--dsw-alias-state-idle-primary': rgba(p.ink, light ? 0.28 : 0.34),
    '--dsw-alias-state-business-primary': p.azurite,
    '--dsw-alias-state-business-tertiary': rgba(p.azurite, 0.18),
    '--dsw-alias-state-done-primary': p.moss,

    // ---------- cards / menu / overlay / sidebar / composer ----------
    '--dsw-alias-card-fill': rgba(p.silkHi, light ? 0.58 : 0.54),
    '--dsw-alias-card-fill-hover': rgba(p.silkHi, light ? 0.86 : 0.78),
    '--dsw-alias-card-tile-fill': rgba(p.silkHi, light ? 0.48 : 0.44),
    '--dsw-alias-menu-group-header-fill': rgba(p.silkLo, light ? 0.9 : 0.92),
    '--dsw-menu-surface-fill': rgba(p.silkHi, light ? 0.88 : 0.92),
    '--dsw-menu-backdrop-filter': 'blur(22px) saturate(1.25)',
    '--dsw-specific-menu': rgba(p.silkHi, light ? 0.95 : 0.96),
    '--dsw-specific-selector': rgba(p.silkLo, 0.82),
    '--dsw-specific-tip': rgba(p.silkLo, light ? 0.96 : 0.95),
    '--dsw-specific-sidebar-fill': rgba(p.silk, light ? 0.38 : 0.42),
    '--dsw-specific-sidebar-tint': rgba(p.silkLo, 0.18),
    '--dsw-specific-sidebar-wash-top': rgba(p.malachite, 0.07),
    '--dsw-specific-sidebar-wash-top-clear': rgba(p.malachite, 0),
    '--dsw-specific-sidebar-wash-bottom': rgba(p.ochre, 0.06),
    '--dsw-specific-sidebar-wash-bottom-clear': rgba(p.ochre, 0),
    '--dsw-specific-sidebar-glass-fill': rgba(p.silkHi, light ? 0.64 : 0.58),
    '--dsw-specific-sidebar-glass-hover': rgba(p.silkHi, light ? 0.8 : 0.7),
    '--dsw-specific-sidebar-glass-collapsed-fill': 'transparent',
    '--dsw-specific-sidebar-glass-collapsed-hover': rgba(p.ink, light ? 0.06 : 0.1),
    '--dsw-specific-sidebar-nav-item-active': rgba(p.ink, light ? 0.07 : 0.12),
    '--dsw-specific-sidebar-nav-item-active-accent': rgba(p.cinnabar, 0.78),
    '--dsw-specific-sidebar-right-flash': rgba(p.azurite, 0.55),
    '--dsw-specific-bubble': rgba(p.silkHi, light ? 0.68 : 0.62),
    '--dsw-specific-bubble-highlight': rgba(p.azurite, light ? 0.14 : 0.18),
    '--dsw-specific-input-major': rgba(p.silkHi, light ? 0.82 : 0.74),
    '--dsw-specific-login-input': rgba(p.silkHi, 0.92),
    '--dsw-specific-file-upload-track': rgba(p.ink, 0.1),
    '--dsw-specific-guide-hero': rgba(p.silkLo, 0.62),

    // ---------- plugin shell mounting vars (overridable per school in CSS) ----------
    '--song-shell-wash-top': rgba(p.silkHi, 0.14),
    '--song-shell-wash-bottom': rgba(p.silkLo, light ? 0.52 : 0.62),
    '--song-shell-rule': light ? rgba(p.azurite, 0.2) : rgba(p.ochre, 0.2),
    '--song-head-glow': rgba(p.silkHi, light ? 0.22 : 0.18),
    '--song-head-accent': light ? rgba(p.ochre, 0.28) : rgba(p.ochre, 0.32),

    // ---------- markdown / code ----------
    '--dsw-alias-markdown-code-block': rgba(p.ink, 0.055),
    '--dsw-alias-markdown-code-block-banner': rgba(p.azurite, light ? 0.08 : 0.09),
    '--dsw-alias-markdown-code-segment-selected': rgba(p.silkHi, 0.96),
    '--dsw-alias-markdown-code-segment-unselected': rgba(p.silkLo, 0.74),
    '--dsw-alias-markdown-inline-code': rgba(p.azurite, light ? 0.09 : 0.13),
    '--dsw-alias-markdown-tag': rgba(p.silkLo, 0.74),
    '--dsw-alias-markdown-citation': rgba(p.silkLo, 0.64),
    '--dsw-alias-markdown-placeholder': p.inkGhost,
    '--dsw-alias-code-diff-added': rgba(p.malachite, light ? 0.15 : 0.19),
    '--dsw-alias-code-diff-deleted': rgba(p.cinnabar, light ? 0.13 : 0.18),
    '--dsw-alias-file-diff-added-bg': rgba(p.malachite, light ? 0.14 : 0.19),
    '--dsw-alias-file-diff-added-gutter': rgba(p.malachite, light ? 0.2 : 0.26),
    '--dsw-alias-file-diff-added-marker': p.malachite,
    '--dsw-alias-file-diff-deleted-bg': rgba(p.cinnabar, light ? 0.13 : 0.18),
    '--dsw-alias-file-diff-deleted-gutter': rgba(p.cinnabar, light ? 0.19 : 0.24),
    '--dsw-alias-file-diff-deleted-marker': p.cinnabar,

    // ---------- scrollbar ----------
    '--dsw-alias-scrollbar-bg-l1': rgba(p.ink, light ? 0.16 : 0.24),
    '--dsw-alias-scrollbar-bg-l2': rgba(p.ink, light ? 0.14 : 0.2),
    '--dsw-alias-scrollbar-hover-l1': rgba(p.ink, light ? 0.3 : 0.36),
    '--dsw-alias-scrollbar-hover-l2': rgba(p.ink, light ? 0.26 : 0.32),

    // ---------- tooltip / toast / hovercard ----------
    '--dsw-alias-tooltip-bg': light ? 'rgba(28, 34, 38, 0.95)' : 'rgba(237, 229, 212, 0.95)',
    '--dsw-alias-tooltip-label': light ? '#FAF5E8' : '#10161B',
    '--dsw-alias-tooltip-key-bg': light ? 'rgba(250, 245, 232, 0.16)' : 'rgba(16, 22, 27, 0.12)',
    '--dsw-alias-toast-bg': light ? 'rgba(28, 34, 38, 0.95)' : 'rgba(237, 229, 212, 0.95)',
    '--dsw-alias-toast-label': light ? '#FAF5E8' : '#10161B',
    '--dsw-alias-toast-action': light ? '#84C2D4' : '#2B5B6C',
    '--dsw-alias-hovercard-bg': light ? 'rgba(28, 34, 38, 0.95)' : 'rgba(237, 229, 212, 0.95)',
    '--dsw-alias-hovercard-label-primary': light ? '#FAF5E8' : '#10161B',
    '--dsw-alias-hovercard-label-secondary': light ? 'rgba(250, 245, 232, 0.78)' : 'rgba(16, 22, 27, 0.72)',
    '--dsw-alias-hovercard-label-tertiary': light ? 'rgba(250, 245, 232, 0.6)' : 'rgba(16, 22, 27, 0.56)',
    '--dsw-alias-hovercard-state-done': p.moss,
    '--dsw-alias-hovercard-state-error': light ? '#E87F6B' : '#A63429',

    // ---------- charts / trajectory / turn ----------
    '--dsw-alias-chart-messages': p.indigo,
    '--dsw-alias-chart-system': p.inkFaint,
    '--dsw-alias-chart-tools': p.moss,
    '--dsw-alias-trajectory-accent': p.azurite,
    '--dsw-alias-turn-trigger-bg': rgba(p.ink, light ? 0.05 : 0.08),
    '--dsw-alias-turn-trigger-bg-hover': rgba(p.ink, light ? 0.09 : 0.13),

    // ---------- settings / onboarding / illustration ----------
    '--dsw-alias-settings-card-fill': rgba(p.silkHi, light ? 0.58 : 0.54),
    '--dsw-alias-settings-card-stroke': rgba(p.ink, light ? 0.14 : 0.18),
    '--dsw-alias-onboarding-accent': p.azurite,
    '--dsw-alias-onboarding-card-fill': rgba(p.silkHi, light ? 0.78 : 0.68),
    '--dsw-alias-onboarding-secondary-fill': rgba(p.silkHi, 0.92),
    '--dsw-alias-onboarding-checkbox-border': rgba(p.ink, 0.28),
    '--dsw-alias-illustration-background': rgba(p.silkLo, 0.58),
    '--dsw-alias-illustration-backing': rgba(p.ink, 0.16),
    '--dsw-alias-illustration-detail': rgba(p.ink, 0.3),
    '--dsw-alias-illustration-inset': rgba(p.silkHi, 0.72),
    '--dsw-alias-illustration-shadow': rgba(p.ink, 0.12),
    '--dsw-alias-illustration-surface': rgba(p.silkHi, 0.86),
    '--dsw-alias-switch-thumb': light ? '#FAF5E8' : '#0B1014',

    // ---------- json tree ----------
    '--dsw-alias-json-tree-hover': rgba(p.ink, 0.05),
    '--dsw-alias-json-tree-icon': p.inkFaint,
    '--dsw-alias-json-tree-keyword': light ? '#294D73' : '#84B3DE',
    '--dsw-alias-json-tree-number': light ? '#8F5A1C' : '#DFB874',
    '--dsw-alias-json-tree-property': light ? '#8C342B' : '#E38A78',
    '--dsw-alias-json-tree-punctuation': p.inkSoft,
    '--dsw-alias-json-tree-string': light ? '#366B54' : '#7EC2A2',
  }
}

/** Combine canonical Light & Dark palettes into DSH's `{ [token]: { light, dark } }` map. */
function tokenPairs() {
  const light = tokens(PALETTE.songDay)
  const dark = tokens(PALETTE.songNight)
  const names = new Set([...Object.keys(light), ...Object.keys(dark)])
  const pairs = {}
  for (const name of names) {
    const l = light[name] ?? dark[name]
    const d = dark[name] ?? light[name]
    if (typeof l === 'string' && typeof d === 'string') pairs[name] = { light: l, dark: d }
  }
  return pairs
}
