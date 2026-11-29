#!/usr/bin/env node
/**
 * Automated Quality Assurance & Verification Gate for dsh-song-landscape.
 *
 * Mounts an ephemeral in-process HTTP server (127.0.0.1:0 via ./serve.mjs) and
 * runs one persistent headless Edge/Chrome CDP session (./_cdp.mjs) to verify:
 *   1. Runtime DOM/network/style integrity (0 errors, 0 404s, 1 <style>, 0 filters/canvas, cold webpCount===1)
 *   2. Real-composited pixel-sampled UI Safe-Zone (x:24-76%, y:10-86%) L*, sigma, and WCAG 2.1 contrast
 *   3. 480px Settings -> General layout gate (0 horizontal overflow, collapse on 原皮肤, 实况 subline, 4 chips)
 *   4. Overlay & popover anti-leak gate ([role="dialog"] + [role="menu"] computed & sampled pixels)
 *   5. Zero-residual 原皮肤 reversibility & foreign-skin conflict guard gate
 *
 * Usage:
 *   node tools/probe-qa.mjs --smoke           # Phase 1 fast gate (works on placeholder assets)
 *   node tools/probe-qa.mjs --all             # Full Gate 3 matrix (4 schools × 2 tones + qinglv/xuejing × 4 moods)
 *   node tools/probe-qa.mjs --full            # Exhaustive 32-asset matrix (4 × 4 × 2)
 *   node tools/probe-qa.mjs --all --out report.json
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ASSET_SPEC,
  MOOD_ORDER,
  SAFE_ZONE,
  SCHOOL_ORDER,
  TONE_ORDER,
  allAssetTriples,
  assetFileName,
} from '../art/schools.mjs'
import { sleep, withBrowser } from './_cdp.mjs'
import { startServer } from './serve.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')

const args = process.argv.slice(2)
const isSmoke = args.includes('--smoke')
const isFull = args.includes('--full')
const isAll = args.includes('--all') || (!isSmoke && !isFull)
const outIdx = args.indexOf('--out')
const outFile = outIdx >= 0 ? args[outIdx + 1] : null

const VIEWPORT = { width: 1680, height: 1000 }

/** Build the deduplicated (school, mood, tone) test matrix for the chosen mode. */
function buildSceneMatrix() {
  if (isSmoke) {
    return [
      { school: 'qinglv', mood: 'clear', tone: 'light' },
      { school: 'qinglv', mood: 'clear', tone: 'dark' },
    ]
  }
  if (isFull) return allAssetTriples()

  // --all: 4 schools × 2 tones (clear) + qinglv/xuejing × 4 moods × 2 tones (20 unique cases)
  const seen = new Set()
  const list = []
  const push = (school, mood, tone) => {
    const key = `${school}:${mood}:${tone}`
    if (seen.has(key)) return
    seen.add(key)
    list.push({ school, mood, tone })
  }
  for (const school of SCHOOL_ORDER) {
    for (const tone of TONE_ORDER) push(school, 'clear', tone)
  }
  for (const school of ['qinglv', 'xuejing']) {
    for (const mood of MOOD_ORDER) {
      for (const tone of TONE_ORDER) push(school, mood, tone)
    }
  }
  return list
}

function fmt(n, digits = 2) {
  return typeof n === 'number' && Number.isFinite(n) ? n.toFixed(digits) : 'NaN'
}

/**
 * Sample actual rendered Chromium pixels inside the central UI safe zone
 * (x: 24-76%, y: 10-86%) by temporarily hiding foreground chrome while keeping
 * #dsh-song-scene + 4 nested bg-base layers fully rendered, then decoding the
 * real PNG screenshot on a detached offscreen canvas inside Chromium.
 */
async function sampleSafeZoneFromCompositor(browser, tone) {
  // Capture actual UI text & code block styles before hiding foreground elements.
  const styleProbe = await browser.evaluate(`(() => {
    const cs = getComputedStyle(document.body)
    const pre = document.querySelector('pre')
    const preCs = pre ? getComputedStyle(pre) : null
    const readColor = (prop, fallback) => {
      const v = cs.getPropertyValue(prop).trim()
      if (!v) return fallback
      const probe = document.createElement('span')
      probe.style.color = v
      document.body.appendChild(probe)
      const resolved = getComputedStyle(probe).color
      probe.remove()
      return resolved || fallback
    }
    return {
      primary: readColor('--dsw-alias-label-primary', ${JSON.stringify(tone === 'dark' ? 'rgb(237, 229, 212)' : 'rgb(32, 30, 27)')}),
      secondary: readColor('--dsw-alias-label-secondary', ${JSON.stringify(tone === 'dark' ? 'rgb(192, 184, 166)' : 'rgb(72, 67, 58)')}),
      tertiary: readColor('--dsw-alias-label-tertiary', ${JSON.stringify(tone === 'dark' ? 'rgb(152, 146, 132)' : 'rgb(99, 90, 76)')}),
      codeText: preCs ? preCs.color : readColor('--dsw-alias-label-secondary', ${JSON.stringify(tone === 'dark' ? 'rgb(192, 184, 166)' : 'rgb(72, 67, 58)')}),
      codeBg: preCs ? preCs.backgroundColor : readColor('--dsw-alias-markdown-code-block', 'rgba(0, 0, 0, 0)'),
    }
  })()`)

  // Hide foreground shell content only (preserving body > .frame > .root > .host 4-layer veil + #dsh-song-scene).
  await browser.evaluate(`(async () => {
    const selectors = ['.app', '.switch', '#preview-toolbar', '.dialog-backdrop', '[role="dialog"]', '[role="menu"]', '.preview-controls']
    window.__QA_HIDDEN__ = []
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        window.__QA_HIDDEN__.push([el, el.style.visibility])
        el.style.visibility = 'hidden'
      }
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })()`)

  let pngBase64
  try {
    const buf = await browser.screenshot({ format: 'png' })
    pngBase64 = buf.toString('base64')
  } finally {
    await browser.evaluate(`(() => {
      for (const [el, prev] of window.__QA_HIDDEN__ || []) el.style.visibility = prev
      delete window.__QA_HIDDEN__
    })()`)
  }

  return browser.evaluate(`(async () => {
    const parseRgba = (str) => {
      const m = String(str || '').match(/rgba?\\(([^)]+)\\)/i)
      if (!m) return { r: 0, g: 0, b: 0, a: 1 }
      const p = m[1].split(/[,/\\s]+/).filter(Boolean).map(Number)
      return { r: p[0] || 0, g: p[1] || 0, b: p[2] || 0, a: p.length > 3 ? p[3] : 1 }
    }
    const srgbLin = new Float64Array(256)
    for (let i = 0; i < 256; i += 1) {
      const c = i / 255
      srgbLin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
    }
    const relY = (r, g, b) =>
      0.2126 * srgbLin[Math.max(0, Math.min(255, Math.round(r)))] +
      0.7152 * srgbLin[Math.max(0, Math.min(255, Math.round(g)))] +
      0.0722 * srgbLin[Math.max(0, Math.min(255, Math.round(b)))]
    const yToL = (Y) => (Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y)
    const contrast = (y1, y2) => (Math.max(y1, y2) + 0.05) / (Math.min(y1, y2) + 0.05)

    const img = new Image()
    await new Promise((ok, fail) => {
      img.onload = ok
      img.onerror = () => fail(new Error('Failed to decode screenshot PNG'))
      img.src = 'data:image/png;base64,' + ${JSON.stringify(pngBase64)}
    })

    const w = img.naturalWidth
    const h = img.naturalHeight
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0)

    const x0 = Math.floor(w * ${SAFE_ZONE.x0})
    const x1 = Math.ceil(w * ${SAFE_ZONE.x1})
    const y0 = Math.floor(h * ${SAFE_ZONE.y0})
    const y1 = Math.ceil(h * ${SAFE_ZONE.y1})
    const pixels = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data
    const rw = x1 - x0
    const rh = y1 - y0

    const step = 2
    const lVals = []
    const yVals = []
    const yPrimeVals = []
    const rgbSamples = []
    let sumL = 0
    let sumYPrime = 0

    for (let y = 0; y < rh; y += step) {
      for (let x = 0; x < rw; x += step) {
        const i = (y * rw + x) * 4
        const r = pixels[i]
        const g = pixels[i + 1]
        const b = pixels[i + 2]
        const Y = relY(r, g, b)
        const L = yToL(Y)
        const Yp = 0.2126 * r + 0.7152 * g + 0.0722 * b
        lVals.push(L)
        yVals.push(Y)
        yPrimeVals.push(Yp)
        rgbSamples.push([Y, r, g, b])
        sumL += L
        sumYPrime += Yp
      }
    }

    const n = lVals.length
    const meanL = sumL / n
    const meanYp = sumYPrime / n
    let varL = 0
    let varYp = 0
    for (let i = 0; i < n; i += 1) {
      const dL = lVals[i] - meanL
      const dY = yPrimeVals[i] - meanYp
      varL += dL * dL
      varYp += dY * dY
    }
    const sigmaL = Math.sqrt(varL / n)
    const sigmaY = Math.sqrt(varYp / n)

    lVals.sort((a, b) => a - b)
    rgbSamples.sort((a, b) => a[0] - b[0])
    const p10Idx = Math.floor(n * 0.1)
    const p50Idx = Math.floor(n * 0.5)
    const p90Idx = Math.min(n - 1, Math.floor(n * 0.9))

    const p10L = lVals[p10Idx]
    const p50L = lVals[p50Idx]
    const p90L = lVals[p90Idx]
    const worstSample = ${JSON.stringify(tone === 'dark')} ? rgbSamples[p90Idx] : rgbSamples[p10Idx]
    const worstY = worstSample[0]

    const sp = ${JSON.stringify(styleProbe)}
    const cPrim = parseRgba(sp.primary)
    const cSec = parseRgba(sp.secondary)
    const cTert = parseRgba(sp.tertiary)
    const cCode = parseRgba(sp.codeText)
    const cCodeBg = parseRgba(sp.codeBg)

    const codeSurfR = worstSample[1] * (1 - cCodeBg.a) + cCodeBg.r * cCodeBg.a
    const codeSurfG = worstSample[2] * (1 - cCodeBg.a) + cCodeBg.g * cCodeBg.a
    const codeSurfB = worstSample[3] * (1 - cCodeBg.a) + cCodeBg.b * cCodeBg.a
    const codeSurfY = relY(codeSurfR, codeSurfG, codeSurfB)

    return {
      samples: n,
      meanL: +meanL.toFixed(2),
      p10L: +p10L.toFixed(2),
      p50L: +p50L.toFixed(2),
      p90L: +p90L.toFixed(2),
      sigmaL: +sigmaL.toFixed(2),
      sigmaY: +sigmaY.toFixed(2),
      wcagPrimary: +contrast(relY(cPrim.r, cPrim.g, cPrim.b), worstY).toFixed(2),
      wcagSecondary: +contrast(relY(cSec.r, cSec.g, cSec.b), worstY).toFixed(2),
      wcagTertiary: +contrast(relY(cTert.r, cTert.g, cTert.b), worstY).toFixed(2),
      wcagCode: +contrast(relY(cCode.r, cCode.g, cCode.b), codeSurfY).toFixed(2),
    }
  })()`)
}

/** Check disk assets <= 120 KB (and all 32 present on --all / --full). */
function checkDiskAssets() {
  const triples = allAssetTriples()
  const missing = []
  const oversized = []
  const sizes = []
  for (const t of triples) {
    const abs = join(root, 'lib', 'assets', t.file)
    if (!existsSync(abs)) {
      missing.push(t.file)
      continue
    }
    const bytes = statSync(abs).size
    sizes.push({ file: t.file, bytes, kb: +(bytes / 1024).toFixed(1) })
    if (bytes > ASSET_SPEC.hardMaxKb * 1024) {
      oversized.push({ file: t.file, kb: +(bytes / 1024).toFixed(1) })
    }
  }
  const maxKb = sizes.length ? Math.max(...sizes.map((s) => s.kb)) : 0
  const totalMb = +(sizes.reduce((acc, s) => acc + s.bytes, 0) / (1024 * 1024)).toFixed(2)
  const failures = []
  if (!isSmoke && missing.length > 0) failures.push(`Missing ${missing.length}/32 WebP assets: ${missing.slice(0, 4).join(', ')}`)
  if (oversized.length > 0) {
    failures.push(`Assets exceeding ${ASSET_SPEC.hardMaxKb} KB cap: ${oversized.map((o) => `${o.file}(${o.kb}KB)`).join(', ')}`)
  }
  return {
    name: 'disk-assets',
    pass: failures.length === 0,
    present: sizes.length,
    total: triples.length,
    maxKb,
    totalMb,
    failures,
  }
}

/** Gate 1+3: Runtime integrity + pixel-sampled Safe-Zone & WCAG matrix. */
async function runSceneMatrix(browser, baseUrl) {
  const cases = buildSceneMatrix()
  const results = []

  await browser.setViewport(VIEWPORT.width, VIEWPORT.height, 1)

  for (let i = 0; i < cases.length; i += 1) {
    const { school, mood, tone } = cases[i]
    const isCold = i === 0
    await browser.setCacheDisabled(isCold)
    await browser.setColorScheme(tone)

    const url = `${baseUrl}/preview/index.html?mode=song&school=${school}&tone=${tone}&mood=${mood}&motion=on`
    await browser.navigate(url, { waitReady: true, settleMs: 180 })

    // Wait for active background WebP to decode & scene to reach data-ready.
    await browser.waitFor(
      `(() => {
        const sc = document.getElementById('dsh-song-scene')
        if (!sc || !sc.hasAttribute('data-ready')) return false
        const active = sc.querySelector('.song-art[data-active="1"]') || sc.querySelector('.song-art')
        return active && /url\\(/.test(active.style.backgroundImage || getComputedStyle(active).backgroundImage)
      })()`,
      10000,
    )
    await sleep(140)

    const telemetry = browser.getTelemetry()
    const dom = await browser.evaluate(`(() => {
      const sc = document.getElementById('dsh-song-scene')
      const styleAll = document.querySelectorAll('style[data-plugin="dsh-song-landscape"]').length
      const styleSkin = document.querySelectorAll('style[data-plugin-css="dsh-song-landscape/skin"]').length
      let cssFilters = 0
      if (sc) {
        for (const el of [sc, ...sc.querySelectorAll('*')]) {
          const f = getComputedStyle(el).filter
          if (f && f !== 'none') cssFilters += 1
        }
      }
      const svgFilters = sc ? sc.querySelectorAll('filter').length : 0
      const canvasCount = sc ? sc.querySelectorAll('canvas').length : 0
      const webps = performance.getEntriesByType('resource').filter((r) => /\\.webp(\\?|$)/i.test(r.name))
      const uniqueWebps = [...new Set(webps.map((r) => r.name.split('/').pop()))]
      return {
        hasScene: !!sc,
        skin: document.documentElement.dataset.songSkin || '',
        school: document.documentElement.dataset.songSchool || '',
        tone: document.documentElement.dataset.songTone || '',
        styleAll,
        styleSkin,
        runtimeFilters: svgFilters + cssFilters,
        runtimeCanvas: canvasCount,
        webpCount: uniqueWebps.length,
        webpRequests: webps.length,
        webpUrls: uniqueWebps,
      }
    })()`)

    const sz = await sampleSafeZoneFromCompositor(browser, tone)
    const isSnowLike = mood === 'snow' || school === 'xuejing'

    const failures = []
    if (telemetry.consoleErrors.length) failures.push(`consoleErrors=${JSON.stringify(telemetry.consoleErrors)}`)
    if (telemetry.pageErrors.length) failures.push(`pageErrors=${JSON.stringify(telemetry.pageErrors)}`)
    if (telemetry.failedRequests.length) failures.push(`failedRequests=${JSON.stringify(telemetry.failedRequests)}`)
    if (!dom.hasScene) failures.push('missing #dsh-song-scene')
    if (dom.skin !== 'song') failures.push(`data-song-skin=${dom.skin}`)
    if (dom.school !== school) failures.push(`data-song-school=${dom.school} != ${school}`)
    if (dom.tone !== tone) failures.push(`data-song-tone=${dom.tone} != ${tone}`)
    if (dom.styleAll !== 1 || dom.styleSkin !== 1) failures.push(`styleTags all=${dom.styleAll} skin=${dom.styleSkin} (expected 1)`)
    if (dom.runtimeFilters !== 0) failures.push(`runtimeFilters=${dom.runtimeFilters} (expected 0)`)
    if (dom.runtimeCanvas !== 0) failures.push(`runtimeCanvas=${dom.runtimeCanvas} (expected 0)`)
    if (isCold && dom.webpCount !== 1) failures.push(`cold webpCount=${dom.webpCount} (${dom.webpUrls.join(', ')}) expected 1`)

    // Safe-zone L*, smoothness, and WCAG contrast gates
    if (tone === 'light') {
      const floorMean = isSnowLike ? 85.0 : 88.0
      const floorP10 = floorMean - 2.0
      if (sz.meanL < floorMean) failures.push(`Light safe-zone mean L*=${sz.meanL} < ${floorMean}`)
      if (sz.p10L < floorP10) failures.push(`Light safe-zone p10 L*=${sz.p10L} < ${floorP10}`)
    } else {
      if (sz.meanL > 12.0) failures.push(`Dark safe-zone mean L*=${sz.meanL} > 12.0`)
      if (sz.p90L > 13.5) failures.push(`Dark safe-zone p90 L*=${sz.p90L} > 13.5`)
    }
    if (sz.sigmaL > 5.5) failures.push(`safe-zone sigmaL=${sz.sigmaL} > 5.5`)
    if (sz.sigmaY > 14.0) failures.push(`safe-zone sigmaY=${sz.sigmaY} > 14.0`)
    if (sz.wcagPrimary < 7.0) failures.push(`WCAG primary=${sz.wcagPrimary}:1 < 7.0:1`)
    if (sz.wcagSecondary < 4.5) failures.push(`WCAG secondary=${sz.wcagSecondary}:1 < 4.5:1`)
    if (sz.wcagTertiary < 4.5) failures.push(`WCAG tertiary=${sz.wcagTertiary}:1 < 4.5:1`)
    if (sz.wcagCode < 4.5) failures.push(`WCAG code=${sz.wcagCode}:1 < 4.5:1`)

    results.push({
      caseId: `${school}-${mood}-${tone}`,
      pass: failures.length === 0,
      cold: isCold,
      dom,
      safeZone: sz,
      failures,
    })
  }

  await browser.setCacheDisabled(false)
  return results
}

/** Gate: 480px Settings -> General layout, overflow, live subline, 4 chips, collapse on 原皮肤. */
async function runSettingsGate(browser, baseUrl) {
  const results = []
  await browser.setViewport(1280, 900, 1)

  for (const tone of TONE_ORDER) {
    await browser.setColorScheme(tone)
    const url = `${baseUrl}/preview/settings.html?mode=song&school=qinglv&tone=${tone}&width=480`
    await browser.navigate(url, { waitReady: true, settleMs: 140 })

    const report = await browser.evaluate(`(async () => {
      const pause = (ms) => new Promise((r) => setTimeout(r, ms))
      const panel = document.getElementById('settings-panel')
      const host = document.getElementById('song-row-host')
      if (!panel || !host) return { error: 'Missing #settings-panel or #song-row-host' }

      const checkOverflow = () => {
        const panelRect = panel.getBoundingClientRect()
        const bad = []
        if (panel.scrollWidth > panel.clientWidth + 1) {
          bad.push(\`#settings-panel scrollWidth(\${panel.scrollWidth}) > clientWidth(\${panel.clientWidth})\`)
        }
        for (const el of host.querySelectorAll('.song-stack, .song-row, .song-subline')) {
          const r = el.getBoundingClientRect()
          if (r.width === 0 && r.height === 0) continue
          if (el.scrollWidth > el.clientWidth + 1) {
            bad.push(\`.\${el.className} scrollWidth(\${el.scrollWidth}) > clientWidth(\${el.clientWidth})\`)
          }
          if (r.right > panelRect.right + 1.5) {
            bad.push(\`.\${el.className} right(\${Math.round(r.right)}) > panel.right(\${Math.round(panelRect.right)})\`)
          }
        }
        return { width: Math.round(panelRect.width), overflows: bad }
      }

      const visibleRows = () =>
        [...host.querySelectorAll('.song-row')].filter((el) => {
          const cs = getComputedStyle(el)
          const r = el.getBoundingClientRect()
          return cs.display !== 'none' && cs.visibility !== 'hidden' && r.height > 0
        }).length

      const findBtn = (label) =>
        [...host.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === label)

      const initialRows = visibleRows()
      const initialBox = checkOverflow()

      // Click 实况 -> verify wrapped city input sub-line appears with 0 overflow
      const liveBtn = findBtn('实况')
      let liveSublineVisible = false
      let liveOverflow = { width: initialBox.width, overflows: ['missing 实况 button'] }
      if (liveBtn) {
        liveBtn.click()
        await pause(80)
        const field = host.querySelector('.song-field, input[type="text"]')
        liveSublineVisible = !!(field && field.getBoundingClientRect().height > 0)
        liveOverflow = checkOverflow()
        if (field) {
          field.focus()
          field.value = '杭州'
          field.dispatchEvent(new Event('input', { bubbles: true }))
          field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
          field.blur()
          await pause(60)
        }
        // Return to 晴 so we do not trigger background network fetches
        const clearBtn = findBtn('晴')
        if (clearBtn) {
          clearBtn.click()
          await pause(50)
        }
      }

      // Toggle all 4 chips [绫边][题跋][宋印][宋体] (re-query after each click since host re-renders)
      const chipNames = ['绫边', '题跋', '宋印', '宋体']
      const chipResults = []
      for (const name of chipNames) {
        const chip1 = findBtn(name)
        if (!chip1) {
          chipResults.push({ name, ok: false, reason: 'missing' })
          continue
        }
        const before = chip1.getAttribute('aria-pressed')
        chip1.click()
        await pause(50)
        const chip2 = findBtn(name)
        const mid = chip2 ? chip2.getAttribute('aria-pressed') : null
        if (chip2) chip2.click()
        await pause(50)
        const chip3 = findBtn(name)
        const after = chip3 ? chip3.getAttribute('aria-pressed') : null
        chipResults.push({ name, ok: before !== mid && after === before, before, mid, after })
      }

      // Collapse Rows 2-4 when switching to 原皮肤, then restore 宋画
      const defaultBtn = findBtn('原皮肤')
      const songBtn = findBtn('宋画')
      let defaultRows = -1
      let restoredRows = -1
      if (defaultBtn) {
        defaultBtn.click()
        await pause(80)
        defaultRows = visibleRows()
      }
      if (songBtn) {
        songBtn.click()
        await pause(80)
        restoredRows = visibleRows()
      }

      return {
        panelWidth: initialBox.width,
        initialRows,
        initialOverflows: initialBox.overflows,
        liveSublineVisible,
        liveOverflows: liveOverflow.overflows,
        chipResults,
        defaultRows,
        restoredRows,
      }
    })()`)

    const telemetry = browser.getTelemetry()
    const failures = []
    if (report.error) failures.push(report.error)
    if (telemetry.consoleErrors.length) failures.push(`consoleErrors=${JSON.stringify(telemetry.consoleErrors)}`)
    if (telemetry.pageErrors.length) failures.push(`pageErrors=${JSON.stringify(telemetry.pageErrors)}`)
    if (report.panelWidth > 482) failures.push(`panelWidth=${report.panelWidth} > 480`)
    if (report.initialRows !== 4) failures.push(`initialRows=${report.initialRows} (expected 4)`)
    if (report.initialOverflows?.length) failures.push(`initial overflow: ${report.initialOverflows.join('; ')}`)
    if (!report.liveSublineVisible) failures.push('实况 city input sub-line did not appear')
    if (report.liveOverflows?.length) failures.push(`实况 overflow: ${report.liveOverflows.join('; ')}`)
    for (const c of report.chipResults || []) {
      if (!c.ok) failures.push(`chip [${c.name}] toggle failed (${JSON.stringify(c)})`)
    }
    if (report.defaultRows !== 1) failures.push(`原皮肤 collapse failed: visibleRows=${report.defaultRows} (expected 1)`)
    if (report.restoredRows !== 4) failures.push(`宋画 restore failed: visibleRows=${report.restoredRows} (expected 4)`)

    results.push({
      name: `settings-480-${tone}`,
      pass: failures.length === 0,
      report,
      failures,
    })
  }
  return results
}

/** Gate: Overlay [role="dialog"] & popover [role="menu"] anti-leak check (DOM + sampled PNG pixels). */
async function runOverlayLeakGate(browser, baseUrl) {
  const results = []
  await browser.setViewport(VIEWPORT.width, VIEWPORT.height, 1)

  for (const tone of TONE_ORDER) {
    await browser.setColorScheme(tone)
    const url = `${baseUrl}/preview/index.html?mode=song&school=qinglv&tone=${tone}&overlay=both`
    await browser.navigate(url, { waitReady: true, settleMs: 180 })

    // Ensure both dialog and popover are open via preview triggers/API if query didn't open them.
    await browser.evaluate(`(async () => {
      if (window.__PREVIEW__?.openDialog) window.__PREVIEW__.openDialog(true)
      else document.getElementById('btn-open-dialog')?.click()
      if (window.__PREVIEW__?.openPopover) window.__PREVIEW__.openPopover(true)
      else document.getElementById('btn-open-popover')?.click()
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })()`)
    await sleep(120)

    const pngBase64 = (await browser.screenshot({ format: 'png' })).toString('base64')

    const audit = await browser.evaluate(`(async () => {
      const parseRgba = (str) => {
        const m = String(str || '').match(/rgba?\\(([^)]+)\\)/i)
        if (!m) return null
        const p = m[1].split(/[,/\\s]+/).filter(Boolean).map(Number)
        return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }
      }
      const luma = (c) => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b
      const isStarkWhite = (c) => c.r === 255 && c.g === 255 && c.b === 255

      const dialog = document.querySelector('#preview-dialog, [role="dialog"]')
      const popover = document.querySelector('#preview-popover, [role="menu"]')
      const inspectEl = (el) => {
        if (!el) return null
        const r = el.getBoundingClientRect()
        const cs = getComputedStyle(el)
        const bg = parseRgba(cs.backgroundColor)
        return {
          visible: r.width > 20 && r.height > 20 && cs.display !== 'none' && cs.visibility !== 'hidden',
          rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
          bgStr: cs.backgroundColor,
          bg,
          lum: bg ? +luma(bg).toFixed(1) : null,
          starkWhite: bg ? isStarkWhite(bg) : false,
          backdropFilter: cs.backdropFilter,
        }
      }

      const dInfo = inspectEl(dialog)
      const pInfo = inspectEl(popover)

      // Full DOM leak scan across visible large containers
      const darkLeaks = []
      const starkWhiteLeaks = []
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect()
        if (r.width * r.height < 3000) continue
        if (r.bottom < 0 || r.top > innerHeight) continue
        const cs = getComputedStyle(el)
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue
        const bg = parseRgba(cs.backgroundColor)
        if (!bg || bg.a < 0.15) continue
        const lum = luma(bg)
        // Effective composited luminance over dark base (~20) prevents false positives on
        // subtle translucent diff/selection tints (e.g. rgba(110,176,144,0.19) -> eff 45)
        // while catching genuine DSH popover/card white leaks (rgba(252,253,254,0.7) -> eff 183).
        const effDarkLum = bg.a * lum + (1 - bg.a) * 20
        if (${JSON.stringify(tone === 'dark')} && effDarkLum > 120) {
          darkLeaks.push({ tag: el.tagName, id: el.id, role: el.getAttribute('role') || '', bg: cs.backgroundColor, lum: +lum.toFixed(1), effLum: +effDarkLum.toFixed(1) })
        }
        if (${JSON.stringify(tone === 'light')} && isStarkWhite(bg)) {
          starkWhiteLeaks.push({ tag: el.tagName, id: el.id, role: el.getAttribute('role') || '', bg: cs.backgroundColor })
        }
      }

      // Decode real screenshot pixels inside dialog & popover rects
      const img = new Image()
      await new Promise((ok, fail) => {
        img.onload = ok
        img.onerror = () => fail(new Error('overlay screenshot decode failed'))
        img.src = 'data:image/png;base64,' + ${JSON.stringify(pngBase64)}
      })
      const c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const ctx = c.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(img, 0, 0)

      const sampleBox = (info) => {
        if (!info || !info.visible) return null
        const pad = 8
        const x = Math.max(0, info.rect.x + pad)
        const y = Math.max(0, info.rect.y + pad)
        const w = Math.max(1, Math.min(c.width - x, info.rect.w - pad * 2))
        const h = Math.max(1, Math.min(c.height - y, info.rect.h - pad * 2))
        const data = ctx.getImageData(x, y, w, h).data
        const lums = []
        let whitePx = 0
        let total = 0
        for (let i = 0; i < data.length; i += 16) {
          const r = data[i], g = data[i + 1], b = data[i + 2]
          lums.push(0.299 * r + 0.587 * g + 0.114 * b)
          if (r === 255 && g === 255 && b === 255) whitePx += 1
          total += 1
        }
        lums.sort((a, b) => a - b)
        const mean = lums.reduce((a, b) => a + b, 0) / lums.length
        const p90 = lums[Math.min(lums.length - 1, Math.floor(lums.length * 0.9))]
        return { meanLum: +mean.toFixed(1), p90Lum: +p90.toFixed(1), starkWhiteRatio: +(whitePx / total).toFixed(4) }
      }

      return {
        dialog: dInfo,
        popover: pInfo,
        dialogPixels: sampleBox(dInfo),
        popoverPixels: sampleBox(pInfo),
        darkLeaks,
        starkWhiteLeaks,
      }
    })()`)

    const telemetry = browser.getTelemetry()
    const failures = []
    if (telemetry.consoleErrors.length) failures.push(`consoleErrors=${JSON.stringify(telemetry.consoleErrors)}`)
    if (telemetry.pageErrors.length) failures.push(`pageErrors=${JSON.stringify(telemetry.pageErrors)}`)
    if (!audit.dialog?.visible) failures.push('dialog [role="dialog"] not visible')
    else {
      if ((audit.dialog.bg?.a ?? 0) < 0.9) failures.push(`dialog bg alpha ${audit.dialog.bg?.a} < 0.90`)
      if (audit.dialog.backdropFilter && audit.dialog.backdropFilter !== 'none') {
        failures.push(`dialog backdropFilter=${audit.dialog.backdropFilter} (expected none)`)
      }
    }
    if (!audit.popover?.visible) failures.push('popover [role="menu"] not visible')
    else {
      if ((audit.popover.bg?.a ?? 0) < 0.7) failures.push(`popover bg alpha ${audit.popover.bg?.a} < 0.70`)
      if (!String(audit.popover.backdropFilter || '').includes('blur(')) {
        failures.push(`popover missing blur backdropFilter (${audit.popover.backdropFilter})`)
      }
    }
    if (tone === 'dark') {
      if (audit.darkLeaks.length) failures.push(`dark-mode white DOM leaks: ${JSON.stringify(audit.darkLeaks)}`)
      if (audit.dialogPixels && audit.dialogPixels.meanLum > 150) {
        failures.push(`dialog sampled meanLum=${audit.dialogPixels.meanLum} > 150`)
      }
      if (audit.popoverPixels && audit.popoverPixels.meanLum > 150) {
        failures.push(`popover sampled meanLum=${audit.popoverPixels.meanLum} > 150`)
      }
    } else {
      if (audit.starkWhiteLeaks.length) failures.push(`light-mode stark #fff DOM leaks: ${JSON.stringify(audit.starkWhiteLeaks)}`)
      if (audit.dialogPixels && audit.dialogPixels.starkWhiteRatio > 0.05) {
        failures.push(`dialog has stark #fff pixels (${(audit.dialogPixels.starkWhiteRatio * 100).toFixed(1)}%)`)
      }
      if (audit.popoverPixels && audit.popoverPixels.starkWhiteRatio > 0.05) {
        failures.push(`popover has stark #fff pixels (${(audit.popoverPixels.starkWhiteRatio * 100).toFixed(1)}%)`)
      }
    }

    results.push({
      name: `overlay-leak-${tone}`,
      pass: failures.length === 0,
      audit,
      failures,
    })
  }
  return results
}

/** Gate: Zero-residual 原皮肤 reversibility + foreign-skin conflict guard. */
async function runReversibilityAndConflictGate(browser, baseUrl) {
  const results = []
  await browser.setViewport(VIEWPORT.width, VIEWPORT.height, 1)
  await browser.setColorScheme('light')

  // 1) Reversibility on preview/index.html
  await browser.navigate(`${baseUrl}/preview/index.html?mode=song&school=qinglv&tone=light`, {
    waitReady: true,
    settleMs: 160,
  })
  const rev = await browser.evaluate(`(async () => {
    const before = {
      scene: !!document.getElementById('dsh-song-scene'),
      skinAttr: document.documentElement.dataset.songSkin || null,
      sidebarTagged: document.querySelectorAll('[data-song-sidebar]').length,
      headerTagged: document.querySelectorAll('[data-song-header]').length,
      skinStyles: document.querySelectorAll('style[data-plugin-css="dsh-song-landscape/skin"]').length,
    }
    if (window.__PREVIEW__?.getSkin) window.__PREVIEW__.getSkin().setMode('default')
    else if (window.__PREVIEW__?.setState) window.__PREVIEW__.setState({ mode: 'default' })
    await new Promise((r) => setTimeout(r, 240))

    const rootSongAttrs = Object.keys(document.documentElement.dataset).filter((k) => k.startsWith('song'))
    const residualSongTokens = []
    for (let i = 0; i < document.body.style.length; i += 1) {
      const k = document.body.style[i]
      if (k.startsWith('--song-')) residualSongTokens.push(k)
    }
    const brandAfter = document.body.style.getPropertyValue('--dsw-alias-brand-primary').trim()
    const bgBaseAfter = document.body.style.getPropertyValue('--dsw-alias-bg-base').trim()
    const brandMarkRestored = !!document.querySelector('#brand-mark .brand__default-mark')
    const after = {
      scene: !!document.getElementById('dsh-song-scene'),
      rootSongAttrs,
      sidebarTagged: document.querySelectorAll('[data-song-sidebar]').length,
      headerTagged: document.querySelectorAll('[data-song-header]').length,
      skinStyles: document.querySelectorAll('style[data-plugin-css="dsh-song-landscape/skin"]').length,
      orphanLinks: document.querySelectorAll('link[data-plugin="dsh-song-landscape"]').length,
      residualSongTokens: residualSongTokens.length,
      brandAfter,
      bgBaseAfter,
      brandMarkRestored,
    }
    return { before, after }
  })()`)

  const revFailures = []
  if (!rev.before.scene || rev.before.skinAttr !== 'song') revFailures.push(`song skin did not activate before revert: ${JSON.stringify(rev.before)}`)
  if (rev.after.scene) revFailures.push('#dsh-song-scene still mounted after 原皮肤')
  if (rev.after.rootSongAttrs.length) revFailures.push(`residual html[data-song-*]: ${rev.after.rootSongAttrs.join(', ')}`)
  if (rev.after.sidebarTagged !== 0 || rev.after.headerTagged !== 0) {
    revFailures.push(`residual shell tags sidebar=${rev.after.sidebarTagged} header=${rev.after.headerTagged}`)
  }
  if (rev.after.skinStyles !== 0) revFailures.push(`residual skin <style> count=${rev.after.skinStyles}`)
  if (rev.after.orphanLinks !== 0) revFailures.push(`residual preload/prefetch <link> count=${rev.after.orphanLinks}`)
  if (rev.after.residualSongTokens !== 0) revFailures.push(`residual --song-* tokens=${rev.after.residualSongTokens}`)
  if (rev.after.brandAfter.toLowerCase() === '#2b5b6c') revFailures.push('--dsw-alias-brand-primary still holds Song azurite after 原皮肤')
  if (/rgba\(\s*243\s*,\s*236\s*,\s*220/i.test(rev.after.bgBaseAfter)) revFailures.push('--dsw-alias-bg-base still holds Song silk alpha after 原皮肤')
  if (!rev.after.brandMarkRestored) revFailures.push('sidebar brand slot did not revert to default DSH mark')

  results.push({ name: 'reversibility-default', pass: revFailures.length === 0, detail: rev, failures: revFailures })

  // 2) Conflict Guard: pre-existing html[data-ink-skin="ink"] + #dsh-ink-scene with empty localStorage
  const clearScriptId = await browser.addInitScript(`try { localStorage.clear() } catch {}`)
  try {
    await browser.navigate(`${baseUrl}/preview/settings.html?conflict=ink&width=480`, {
      waitReady: true,
      settleMs: 160,
    })
    const conflictSettings = await browser.evaluate(`(() => {
      const warn = document.querySelector('.song-warn, [role="alert"]')
      const api = window.__SETTINGS_PREVIEW__ || window.__PREVIEW__
      return {
        foreignInkAttr: document.documentElement.dataset.inkSkin || null,
        foreignInkScene: !!document.getElementById('dsh-ink-scene'),
        songScene: !!document.getElementById('dsh-song-scene'),
        songSkinAttr: document.documentElement.dataset.songSkin || null,
        mode: api?.getSkin?.().state?.().mode ?? null,
        warnVisible: !!(warn && warn.getBoundingClientRect().height > 0),
        warnText: warn ? (warn.textContent || '').trim() : '',
      }
    })()`)

    await browser.navigate(`${baseUrl}/preview/index.html?conflict=ink`, {
      waitReady: true,
      settleMs: 160,
    })
    const conflictShell = await browser.evaluate(`(() => ({
      foreignInkAttr: document.documentElement.dataset.inkSkin || null,
      foreignInkScene: !!document.getElementById('dsh-ink-scene'),
      songScene: !!document.getElementById('dsh-song-scene'),
      songSkinAttr: document.documentElement.dataset.songSkin || null,
      mode: window.__PREVIEW__?.getSkin?.().state?.().mode ?? null,
    }))()`)

    const conflictFailures = []
    if (conflictSettings.foreignInkAttr !== 'ink' || !conflictSettings.foreignInkScene) {
      conflictFailures.push(`conflict fixture missing on settings.html: ${JSON.stringify(conflictSettings)}`)
    }
    if (conflictSettings.songScene || conflictSettings.songSkinAttr) {
      conflictFailures.push(`settings.html did not boot dormant on conflict: ${JSON.stringify(conflictSettings)}`)
    }
    if (!conflictSettings.warnVisible) {
      conflictFailures.push('conflict warning banner (.song-warn / [role="alert"]) not visible in Settings')
    }
    if (conflictShell.songScene || conflictShell.songSkinAttr || conflictShell.mode !== 'default') {
      conflictFailures.push(`index.html did not boot dormant on conflict: ${JSON.stringify(conflictShell)}`)
    }

    results.push({
      name: 'conflict-guard-ink',
      pass: conflictFailures.length === 0,
      detail: { conflictSettings, conflictShell },
      failures: conflictFailures,
    })
  } finally {
    await browser.removeInitScript(clearScriptId)
  }

  return results
}

async function main() {
  const started = Date.now()
  const modeLabel = isSmoke ? 'smoke' : isFull ? 'full (32)' : 'all (20)'
  console.log(`\n=== dsh-song-landscape QA Probe [${modeLabel}] ===`)

  const diskAssets = checkDiskAssets()
  console.log(
    `[${diskAssets.pass ? 'PASS' : 'FAIL'}] disk-assets: ${diskAssets.present}/${diskAssets.total} WebPs, max=${diskAssets.maxKb} KB, total=${diskAssets.totalMb} MB`,
  )
  for (const f of diskAssets.failures) console.log(`   x ${f}`)

  const srv = await startServer({ rootDir: root, port: 0 })
  let report
  try {
    report = await withBrowser({ width: VIEWPORT.width, height: VIEWPORT.height }, async (browser) => {
      const scenes = await runSceneMatrix(browser, srv.url)
      const settings = await runSettingsGate(browser, srv.url)
      const overlays = await runOverlayLeakGate(browser, srv.url)
      const lifecycle = await runReversibilityAndConflictGate(browser, srv.url)
      return { diskAssets, scenes, settings, overlays, lifecycle }
    })
  } finally {
    await srv.close()
  }

  console.log('\n--- Scene Integrity & Safe-Zone WCAG Matrix ---')
  for (const r of report.scenes) {
    const s = r.safeZone
    const tag = r.pass ? 'PASS' : 'FAIL'
    console.log(
      `[${tag}] ${r.caseId.padEnd(20)} L*=${fmt(s.meanL, 1)} (p10=${fmt(s.p10L, 1)} p90=${fmt(s.p90L, 1)}) ` +
        `σL=${fmt(s.sigmaL, 2)} σY=${fmt(s.sigmaY, 1)} WCAG(1/2/3/code)=${fmt(s.wcagPrimary, 1)}/${fmt(s.wcagSecondary, 1)}/${fmt(s.wcagTertiary, 1)}/${fmt(s.wcagCode, 1)}`,
    )
    for (const f of r.failures) console.log(`   x ${f}`)
  }

  console.log('\n--- Settings (480px), Overlays & Lifecycle Gates ---')
  for (const group of [report.settings, report.overlays, report.lifecycle]) {
    for (const r of group) {
      console.log(`[${r.pass ? 'PASS' : 'FAIL'}] ${r.name}`)
      for (const f of r.failures) console.log(`   x ${f}`)
    }
  }

  const allChecks = [report.diskAssets, ...report.scenes, ...report.settings, ...report.overlays, ...report.lifecycle]
  const failed = allChecks.filter((c) => !c.pass)
  const wallMs = Date.now() - started

  const summary = {
    mode: modeLabel,
    passed: allChecks.length - failed.length,
    total: allChecks.length,
    failedCount: failed.length,
    wallMs,
    ...report,
  }

  if (outFile) {
    const absOut = resolve(root, outFile)
    mkdirSync(dirname(absOut), { recursive: true })
    writeFileSync(absOut, JSON.stringify(summary, null, 2))
    console.log(`\nReport written to ${absOut}`)
  }

  console.log(`\nSummary: ${summary.passed}/${summary.total} checks passed in ${(wallMs / 1000).toFixed(2)}s`)
  if (failed.length > 0) {
    console.error(`QA GATE FAILED (${failed.length} failing check(s))`)
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('[probe-qa] Fatal error:', err)
  process.exit(1)
})
