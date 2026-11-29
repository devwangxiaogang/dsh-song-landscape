/* ------------------------------------------------------------------ *
 * 2. Stylesheets (Single <style> while active; 0 skin <style> on default)
 * ------------------------------------------------------------------ */

const BASE_CSS = `
html[data-song-skin="song"] [role="dialog"] {
  background-color: var(--dsw-alias-bg-overlay);
  box-shadow: var(--dsw-shadow-lv2);
  backdrop-filter: none !important;
}
html[data-song-skin="song"] ::-webkit-scrollbar-thumb {
  background-color: var(--dsh-scrollbar-thumb);
  border-radius: 999px;
}
`

const TYPE_CSS_SONG = `
html[data-song-skin="song"] body {
  --dsw-font-family-brand: "LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "STFangsong", "FangSong", "Songti SC", serif;
  --dsh-song-display-font: "LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "STFangsong", "FangSong", "Songti SC", serif;
  --dsw-radius-xs: 2px;
  --dsw-radius-sm: 3px;
  --dsw-radius-md: 5px;
  --dsw-radius-lg: 8px;
  --dsw-radius-xl: 11px;
  --dsw-radius-panel: 14px;
  --dsl-web-radius: 8px;
  --dsl-code-block-border-radius: 6px;
  --dsl-search-radius: 3px;
  --dsl-terminal-radius: 5px;
  --dsw-shadow-lv1: 0 1px 2px 0 rgba(36, 28, 18, 0.06), 0 0 0 0.5px rgba(36, 28, 18, 0.06);
  --dsw-shadow-lv2: 0 2px 10px 0 rgba(36, 28, 18, 0.08), 0 0 0 0.5px rgba(36, 28, 18, 0.06);
  --dsw-shadow-lv3: 0 0 1px 0 rgba(36, 28, 18, 0.14), 0 10px 30px 0 rgba(36, 28, 18, 0.11);
  --dsw-elevation-stroke-color: rgba(36, 28, 18, 0.11);
  --dsh-scrollbar-width: 6px;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l1);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l1);
  --dsw-font-markdown-h1: 500 calc(22px + var(--dsh-content-font-delta, 0px)) / calc(34px + var(--dsh-content-font-delta, 0px)) var(--dsh-song-display-font);
  --dsw-font-markdown-h2: 500 calc(18px + var(--dsh-content-font-delta, 0px)) / calc(29px + var(--dsh-content-font-delta, 0px)) var(--dsh-song-display-font);
  --dsw-font-markdown-h3: 500 calc(16px + var(--dsh-content-font-delta, 0px)) / calc(27px + var(--dsh-content-font-delta, 0px)) var(--dsh-song-display-font);
  --dsw-font-markdown-h4: 500 var(--dsh-content-font-size, 14px) / calc(25px + var(--dsh-content-font-delta, 0px)) var(--dsh-song-display-font);
  font-kerning: normal;
  text-rendering: optimizeLegibility;
}
html[data-song-skin="song"][data-song-serif="on"] body {
  --dsh-font-family-text-default: "Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong", "FZShuSong-Z01", "SimSun", Georgia, ui-serif, serif;
  letter-spacing: 0.012em;
}
html[data-song-skin="song"][data-song-tone="dark"] body {
  --dsw-shadow-lv1: 0 1px 3px 0 rgba(4, 8, 12, 0.44), 0 0 0 0.5px rgba(210, 170, 98, 0.09);
  --dsw-shadow-lv2: 0 3px 14px 0 rgba(4, 8, 12, 0.5), 0 0 0 0.5px rgba(210, 170, 98, 0.09);
  --dsw-shadow-lv3: 0 0 1px 0 rgba(210, 170, 98, 0.16), 0 12px 34px 0 rgba(2, 6, 10, 0.56);
  --dsw-elevation-stroke-color: rgba(210, 170, 98, 0.14);
}
html[data-song-skin="song"] body h1 {
  font-family: var(--dsh-song-display-font);
  font-weight: 500;
  letter-spacing: 0.05em;
}
html[data-song-skin="song"] body h2 {
  font-family: var(--dsh-song-display-font);
  font-weight: 500;
  letter-spacing: 0.04em;
}
html[data-song-skin="song"] body h3,
html[data-song-skin="song"] body h4 {
  letter-spacing: 0.03em;
}
html[data-song-skin="song"] ::selection {
  background: rgba(43, 91, 108, 0.2);
  color: inherit;
}
html[data-song-skin="song"][data-song-tone="dark"] ::selection {
  background: rgba(102, 170, 187, 0.28);
}
`

/** Subtle per-school atmospheric CSS vars without re-writing DSH tokens. */
const SCHOOL_ATMOSPHERE_CSS = `
html[data-song-skin="song"][data-song-school="qinglv"] {
  --song-shell-rule: rgba(43, 91, 108, 0.22);
  --song-head-accent: rgba(54, 107, 84, 0.28);
  --song-vignette-tint: rgba(188, 174, 146, 0.24);
  --song-veil-c: #F6F0E2;
}
html[data-song-skin="song"][data-song-school="jubei"] {
  --song-shell-rule: rgba(72, 67, 58, 0.2);
  --song-head-accent: rgba(154, 102, 35, 0.26);
  --song-vignette-tint: rgba(180, 168, 146, 0.24);
  --song-veil-c: #F4EDE0;
}
html[data-song-skin="song"][data-song-school="bianjiao"] {
  --song-shell-rule: rgba(41, 77, 115, 0.18);
  --song-head-accent: rgba(154, 102, 35, 0.24);
  --song-vignette-tint: rgba(192, 180, 156, 0.2);
  --song-veil-c: #F7F2E6;
}
html[data-song-skin="song"][data-song-school="xuejing"] {
  --song-shell-rule: rgba(43, 91, 108, 0.19);
  --song-head-accent: rgba(41, 77, 115, 0.26);
  --song-vignette-tint: rgba(166, 174, 178, 0.22);
  --song-veil-c: #EFF1EE;
}
html[data-song-skin="song"][data-song-tone="dark"][data-song-school="qinglv"] {
  --song-shell-rule: rgba(210, 170, 98, 0.22);
  --song-head-accent: rgba(102, 170, 187, 0.3);
  --song-vignette-tint: rgba(5, 9, 13, 0.64);
  --song-veil-c: #5A7B89;
}
html[data-song-skin="song"][data-song-tone="dark"][data-song-school="jubei"] {
  --song-shell-rule: rgba(210, 170, 98, 0.2);
  --song-head-accent: rgba(210, 170, 98, 0.32);
  --song-vignette-tint: rgba(5, 8, 11, 0.68);
  --song-veil-c: #60727E;
}
html[data-song-skin="song"][data-song-tone="dark"][data-song-school="bianjiao"] {
  --song-shell-rule: rgba(210, 170, 98, 0.18);
  --song-head-accent: rgba(132, 179, 222, 0.26);
  --song-vignette-tint: rgba(5, 9, 13, 0.6);
  --song-veil-c: #5C7788;
}
html[data-song-skin="song"][data-song-tone="dark"][data-song-school="xuejing"] {
  --song-shell-rule: rgba(132, 179, 222, 0.22);
  --song-head-accent: rgba(210, 170, 98, 0.28);
  --song-vignette-tint: rgba(4, 8, 12, 0.64);
  --song-veil-c: #768D9B;
}
`

const SCENE_CSS_SONG = `
#${SCENE_ID} {
  --song-veil-o: 0;
  --song-wx-scale: 1;
  --song-fade-ms: 900ms;
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  overflow: hidden;
  contain: paint;
  opacity: 0;
  transition: opacity 520ms ease-out;
  background: linear-gradient(180deg, #FAF5E8 0%, #F3ECDC 58%, #E7DEC9 100%);
}
html[data-song-skin="song"][data-song-tone="dark"] #${SCENE_ID} {
  background: linear-gradient(180deg, #0B1014 0%, #10161B 56%, #172027 100%);
}
#${SCENE_ID}[data-ready] {
  opacity: 1;
}

/* ---- Dual-buffer art container (shared gentle compositor drift) ---- */
#${SCENE_ID} .song-art-wrap {
  position: absolute;
  inset: 0;
  transform: translate3d(0, 0, 0);
}
#${SCENE_ID} .song-art {
  position: absolute;
  inset: 0;
  background-repeat: no-repeat;
  background-position: 50% 50%;
  background-size: cover;
  opacity: 0;
  transition: opacity var(--song-fade-ms, 900ms) ease-in-out;
  transform: translate3d(0, 0, 0);
}
#${SCENE_ID} .song-art[data-active="1"] {
  opacity: 1;
}
html[data-song-skin="song"] #${SCENE_ID}[data-motion="on"] .song-art-wrap {
  animation: song-drift 76s ease-in-out infinite alternate;
  will-change: transform;
}
@keyframes song-drift {
  from { transform: translate3d(-0.55%, 0, 0) scale(1.022); }
  to { transform: translate3d(0.55%, -0.35%, 0) scale(1.022); }
}

/* ---- Dual mist layers (pure radial gradients, compositor-only) ---- */
#${SCENE_ID} .song-mist {
  position: absolute;
  inset: -12% -8%;
  opacity: var(--song-veil-o, 0);
  transition: opacity 2000ms ease-in-out;
  background-repeat: no-repeat;
  pointer-events: none;
}
#${SCENE_ID} .song-mist--far {
  background-image:
    radial-gradient(56% 36% at 32% 30%, var(--song-veil-c, #F5EFE0) 0, transparent 68%),
    radial-gradient(48% 30% at 72% 24%, var(--song-veil-c, #F5EFE0) 0, transparent 70%);
}
#${SCENE_ID} .song-mist--near {
  background-image:
    radial-gradient(52% 28% at 62% 62%, var(--song-veil-c, #F5EFE0) 0, transparent 66%),
    radial-gradient(44% 24% at 24% 58%, var(--song-veil-c, #F5EFE0) 0, transparent 68%);
}
html[data-song-skin="song"] #${SCENE_ID}[data-motion="on"] .song-mist--far {
  animation: song-mist-far 96s ease-in-out infinite alternate;
  will-change: transform;
}
html[data-song-skin="song"] #${SCENE_ID}[data-motion="on"] .song-mist--near {
  animation: song-mist-near 68s ease-in-out infinite alternate;
  will-change: transform;
}
@keyframes song-mist-far {
  from { transform: translate3d(-2.2%, 0, 0); }
  to { transform: translate3d(2.2%, 0.9%, 0); }
}
@keyframes song-mist-near {
  from { transform: translate3d(1.8%, -0.6%, 0); }
  to { transform: translate3d(-1.8%, 0.8%, 0); }
}

/* ---- Precipitation layer (512px inline SVG tile, compositor scroll) ---- */
#${SCENE_ID} .song-wx {
  position: absolute;
  left: 0;
  right: 0;
  top: -512px;
  height: calc(100% + 512px);
  opacity: 0;
  transition: opacity 900ms ease-out;
  pointer-events: none;
}
#${SCENE_ID}[data-wx="rain"] .song-wx,
#${SCENE_ID}[data-wx="snow"] .song-wx {
  opacity: 1;
}
#${SCENE_ID} .song-wx__layer {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 100%;
  background-repeat: repeat;
  background-size: 512px 512px;
  opacity: 0;
}
#${SCENE_ID}[data-wx="rain"] .song-wx__layer,
#${SCENE_ID}[data-wx="snow"] .song-wx__layer {
  opacity: 1;
}
#${SCENE_ID}[data-wx="rain"] .song-wx__layer[data-depth="far"] {
  opacity: 0.42;
}
#${SCENE_ID}[data-wx="snow"] .song-wx__layer[data-depth="far"] {
  opacity: 0.48;
}
html[data-song-skin="song"] #${SCENE_ID}[data-motion="on"] .song-wx__layer {
  animation: song-wx-fall 1.6s linear infinite;
  will-change: transform;
}
html[data-song-skin="song"] #${SCENE_ID}[data-motion="on"] .song-wx__layer[data-depth="near"] {
  animation-duration: calc(1.6s * var(--song-wx-scale, 1));
}
html[data-song-skin="song"] #${SCENE_ID}[data-motion="on"] .song-wx__layer[data-depth="far"] {
  animation-duration: calc(2.7s * var(--song-wx-scale, 1));
}
html[data-song-skin="song"] #${SCENE_ID}[data-motion="on"][data-wx="snow"] .song-wx__layer[data-depth="near"] {
  animation-duration: calc(7.4s * var(--song-wx-scale, 1));
}
html[data-song-skin="song"] #${SCENE_ID}[data-motion="on"][data-wx="snow"] .song-wx__layer[data-depth="far"] {
  animation-duration: calc(11.6s * var(--song-wx-scale, 1));
}
@keyframes song-wx-fall {
  from { transform: translate3d(0, -512px, 0); }
  to { transform: translate3d(0, 0, 0); }
}

/* ---- Vignette & 宣和装裱 silk frame ---- */
#${SCENE_ID} .song-vignette {
  position: absolute;
  inset: 0;
  background-repeat: no-repeat;
  background-image:
    radial-gradient(118% 96% at 50% 42%, rgba(243, 236, 220, 0) 48%, var(--song-vignette-tint, rgba(188, 174, 146, 0.24)) 100%),
    linear-gradient(180deg, rgba(250, 245, 232, 0.2) 0%, rgba(250, 245, 232, 0) 14%);
}
html[data-song-skin="song"][data-song-tone="dark"] #${SCENE_ID} .song-vignette {
  background-image:
    radial-gradient(118% 96% at 50% 42%, rgba(16, 22, 27, 0) 42%, var(--song-vignette-tint, rgba(5, 9, 13, 0.64)) 100%),
    linear-gradient(180deg, rgba(8, 12, 16, 0.38) 0%, rgba(8, 12, 16, 0) 20%);
}
#${SCENE_ID} .song-mount {
  position: absolute;
  inset: 0;
  pointer-events: none;
  box-shadow:
    inset 0 0 0 1px var(--song-shell-rule, rgba(43, 91, 108, 0.2)),
    inset 0 0 0 5px rgba(231, 222, 201, 0.14);
}
html[data-song-skin="song"][data-song-tone="dark"] #${SCENE_ID} .song-mount {
  box-shadow:
    inset 0 0 0 1px var(--song-shell-rule, rgba(210, 170, 98, 0.2)),
    inset 0 0 0 5px rgba(210, 170, 98, 0.04);
}
#${SCENE_ID}[data-mounting="off"] .song-mount {
  display: none;
}

/* ---- Right-margin vertical 题跋 + miniature hollow 朱文印 ---- */
#${SCENE_ID} .song-colophon {
  position: absolute;
  top: 12vh;
  right: 1.5vw;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  writing-mode: vertical-rl;
  font-family: "LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "Songti SC", serif;
  user-select: none;
}
#${SCENE_ID} .song-colophon__verse {
  font-size: 12.5px;
  letter-spacing: 0.36em;
  color: rgba(32, 30, 27, 0.42);
  text-shadow: 0 0 10px rgba(250, 245, 232, 0.55);
}
#${SCENE_ID} .song-colophon__seal {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  padding: 4px 0;
  border-radius: 2px;
  border: 1px solid rgba(166, 52, 41, 0.72);
  background: transparent;
  font-size: 9px;
  line-height: 1.15;
  letter-spacing: 0.08em;
  color: rgba(166, 52, 41, 0.78);
}
html[data-song-skin="song"][data-song-tone="dark"] #${SCENE_ID} .song-colophon__verse {
  color: rgba(222, 208, 180, 0.38);
  text-shadow: 0 0 12px rgba(6, 10, 14, 0.72);
}
html[data-song-skin="song"][data-song-tone="dark"] #${SCENE_ID} .song-colophon__seal {
  border-color: rgba(218, 106, 86, 0.68);
  color: rgba(218, 106, 86, 0.76);
}
#${SCENE_ID}[data-colophon="off"] .song-colophon {
  display: none;
}

/* ---- Pause, saveData & reduced-motion guards ---- */
#${SCENE_ID}[data-paused="1"] *,
#${SCENE_ID}[data-motion="off"] *,
#${SCENE_ID}[data-lite="1"] .song-art-wrap,
#${SCENE_ID}[data-lite="1"] .song-mist,
#${SCENE_ID}[data-lite="1"] .song-wx__layer {
  animation-play-state: paused !important;
}
#${SCENE_ID}[data-motion="off"] .song-art-wrap,
#${SCENE_ID}[data-motion="off"] .song-mist,
#${SCENE_ID}[data-motion="off"] .song-wx__layer,
#${SCENE_ID}[data-lite="1"] .song-art-wrap,
#${SCENE_ID}[data-lite="1"] .song-mist,
#${SCENE_ID}[data-lite="1"] .song-wx__layer {
  animation: none !important;
}
#${SCENE_ID}[data-lite="1"] .song-wx {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  #${SCENE_ID},
  #${SCENE_ID} * {
    animation: none !important;
    transition: none !important;
  }
}
`

/** Shell chrome hooks: [data-song-sidebar] double hairline & [data-song-header] 天头. */
const SHELL_CSS = `
html[data-song-skin="song"] [data-song-sidebar] {
  background-image: linear-gradient(
    180deg,
    var(--song-shell-wash-top) 0%,
    rgba(0, 0, 0, 0) 20%,
    rgba(0, 0, 0, 0) 76%,
    var(--song-shell-wash-bottom) 100%
  );
  box-shadow:
    inset -0.5px 0 0 var(--song-shell-rule),
    inset -3px 0 0 rgba(32, 30, 27, 0.04);
}
html[data-song-skin="song"][data-song-tone="dark"] [data-song-sidebar] {
  box-shadow:
    inset -0.5px 0 0 var(--song-shell-rule),
    inset -3px 0 0 rgba(210, 170, 98, 0.045);
}
html[data-song-skin="song"] [data-song-header] {
  background-image: radial-gradient(130% 180% at 50% -60%, var(--song-head-glow) 0%, rgba(0, 0, 0, 0) 58%);
  box-shadow:
    inset 0 1px 0 var(--song-head-accent),
    inset 0 -0.5px 0 var(--song-shell-rule);
}
html[data-song-skin="song"] [data-conversation-header-corner] {
  background-image: radial-gradient(120% 200% at 100% -40%, var(--song-head-glow) 0%, rgba(0, 0, 0, 0) 70%);
}
html[data-song-skin="song"][data-song-mounting="off"] [data-song-sidebar] {
  box-shadow: inset -0.5px 0 0 var(--dsw-alias-border-l1);
}
html[data-song-skin="song"][data-song-mounting="off"] [data-song-header] {
  box-shadow: inset 0 -0.5px 0 var(--dsw-alias-border-l1);
}
`

/** Sidebar 24x24 Song mineral cinnabar seal + brand title. */
const BRAND_CSS = `
.song-seal {
  display: grid;
  place-items: center;
  border-radius: 2.5px;
  background-image:
    radial-gradient(circle at 28% 24%, rgba(250, 245, 232, 0.14) 0 12%, transparent 40%),
    radial-gradient(circle at 74% 78%, rgba(42, 10, 6, 0.18) 0 16%, transparent 48%),
    linear-gradient(155deg, #B53B2E 0%, #9E2E23 60%, #8A261D 100%);
  box-shadow:
    inset 0 0 0 1.25px rgba(250, 245, 232, 0.85),
    inset 0 0 0 2.5px rgba(158, 46, 35, 0.45),
    0 1px 2px rgba(48, 16, 10, 0.28);
  color: #FAF5E8;
  font-family: "LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "Songti SC", serif;
  line-height: 1;
  user-select: none;
  overflow: hidden;
  transform: rotate(-0.8deg);
  position: relative;
  flex: none;
}
html[data-song-skin="song"][data-song-tone="dark"] .song-seal {
  background-image:
    radial-gradient(circle at 28% 24%, rgba(250, 245, 232, 0.1) 0 12%, transparent 40%),
    radial-gradient(circle at 74% 78%, rgba(20, 4, 2, 0.24) 0 16%, transparent 48%),
    linear-gradient(155deg, #9B3529 0%, #8C2B21 58%, #7F261D 100%);
  box-shadow:
    inset 0 0 0 1.25px rgba(250, 245, 232, 0.8),
    0 0 0 0.5px rgba(210, 170, 98, 0.35),
    0 1px 3px rgba(0, 0, 0, 0.42);
}
.song-seal__chars {
  display: grid;
  place-items: center;
  font-weight: 500;
  letter-spacing: 0;
  line-height: 1.02;
  text-shadow: 0 0 1px rgba(72, 16, 10, 0.45);
}
.song-brand {
  display: inline-flex;
  align-items: baseline;
  gap: 7px;
  min-width: 0;
}
.song-brand__han {
  font-family: "LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "Songti SC", serif;
  font-size: 15px;
  font-weight: 500;
  letter-spacing: 0.22em;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
}
.song-brand__latin {
  font-family: "Palatino Linotype", "Optima", "Book Antiqua", Georgia, serif;
  font-size: 9px;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: var(--dsw-alias-label-tertiary);
  white-space: nowrap;
}
`

/**
 * 480px overflow-safe Settings row CSS.
 * Included inside SKIN_CSS while Song is active (1 total <style> tag), and
 * installed alone as `dsh-song-landscape/settings` when switched to 原皮肤
 * so `dsh-song-landscape/skin` is cleanly removed (0 tags) while Settings stays styled.
 */
const SETTINGS_CSS = `
.song-stack,
.song-stack * {
  box-sizing: border-box;
}
.song-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}
.song-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 2px 0;
  min-width: 0;
  max-width: 100%;
}
.song-row__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
}
.song-row__title {
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
  letter-spacing: 0.03em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.song-row--sub .song-row__title {
  font-size: 12px;
}
.song-row__hint {
  font-size: 11.5px;
  line-height: 17px;
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
}
.song-row__controls {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex: 0 0 auto;
  max-width: 100%;
}
.song-seg {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  gap: 2px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 5px);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 70%, transparent);
  max-width: 100%;
}
.song-seg__btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  padding: 3px 7px;
  border-radius: var(--dsw-radius-sm, 3px);
  cursor: pointer;
  transition: background-color 120ms ease-out, color 120ms ease-out;
  white-space: nowrap;
}
.song-seg__btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
}
.song-seg__btn[aria-pressed="true"] {
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 0.5px var(--dsw-alias-border-l3), 0 1px 2px rgba(36, 28, 18, 0.08);
}
.song-seg__btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.song-toggle {
  appearance: none;
  border: 0;
  padding: 0;
  width: 34px;
  height: 20px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 32%, transparent);
  position: relative;
  cursor: pointer;
  transition: background-color 160ms ease-out;
  flex: none;
}
.song-toggle::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--dsw-alias-switch-thumb, #FAF5E8);
  box-shadow: 0 1px 2px rgba(20, 16, 12, 0.28);
  transition: transform 160ms ease-out;
}
.song-toggle[aria-pressed="true"] {
  background: var(--dsw-alias-brand-primary);
}
.song-toggle[aria-pressed="true"]::after {
  transform: translateX(14px);
}
.song-toggle:disabled {
  opacity: 0.35;
  cursor: default;
}
.song-chips {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  flex-wrap: wrap;
  max-width: 100%;
}
.song-chip {
  appearance: none;
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 64%, transparent);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11.5px;
  line-height: 17px;
  padding: 3px 8px;
  border-radius: var(--dsw-radius-sm, 3px);
  cursor: pointer;
  transition: background-color 120ms ease-out, border-color 120ms ease-out, color 120ms ease-out;
  white-space: nowrap;
}
.song-chip:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
}
.song-chip[aria-pressed="true"] {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, var(--dsw-alias-bg-overlay));
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 48%, transparent);
  color: var(--dsw-alias-brand-primary);
}
.song-chip:disabled {
  opacity: 0.4;
  cursor: default;
}
.song-subline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--dsw-radius-md, 5px);
  border: 0.5px solid var(--dsw-alias-border-l1);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 55%, transparent);
  min-width: 0;
  max-width: 100%;
  flex-wrap: wrap;
}
.song-field {
  flex: 0 1 168px;
  width: 168px;
  max-width: 100%;
  min-width: 112px;
  padding: 4px 8px;
  border-radius: var(--dsw-radius-sm, 3px);
  border: 0.5px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  outline: none;
}
.song-field:focus {
  border-color: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent);
}
.song-field::placeholder {
  color: var(--dsw-alias-label-tertiary);
  opacity: 0.85;
}
.song-field:disabled {
  opacity: 0.4;
}
.song-status {
  flex: 1 1 140px;
  min-width: 0;
  font-size: 11.5px;
  line-height: 17px;
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.song-warn {
  padding: 6px 9px;
  border-radius: var(--dsw-radius-md, 5px);
  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary, #9A6623) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #9A6623) 10%, transparent);
  color: var(--dsw-alias-state-warn-label, #7E5018);
  font-size: 11.5px;
  line-height: 17px;
  word-break: break-word;
}
`

const SKIN_CSS = [
  BASE_CSS,
  TYPE_CSS_SONG,
  SCHOOL_ATMOSPHERE_CSS,
  SCENE_CSS_SONG,
  SHELL_CSS,
  BRAND_CSS,
  SETTINGS_CSS,
].join('\n')

function removeStyleTag(name) {
  for (const stale of document.querySelectorAll(`style[data-plugin-css="${PLUGIN_ID}/${name}"]`)) {
    stale.remove()
  }
}

function mountStyleTag(name, css) {
  const existing = document.querySelectorAll(`style[data-plugin-css="${PLUGIN_ID}/${name}"]`)
  if (existing.length === 1 && existing[0].textContent === css) return existing[0]
  for (const stale of existing) stale.remove()
  const tag = document.createElement('style')
  tag.dataset.plugin = PLUGIN_ID
  tag.dataset.pluginCss = `${PLUGIN_ID}/${name}`
  tag.textContent = css
  document.head.appendChild(tag)
  return tag
}
