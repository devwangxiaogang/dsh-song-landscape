#!/usr/bin/env node
/**
 * Startup, Idle Compositor, Hidden-Tab Pause & Zero-Flash Performance Gate
 * for dsh-song-landscape.
 *
 * Mounts an ephemeral in-process HTTP server (127.0.0.1:0 via ./serve.mjs) and
 * runs one persistent headless Edge/Chrome CDP session (./_cdp.mjs) to enforce:
 *   - Asset size cap: every lib/assets/song-*.webp <= 120 KB
 *   - Cold first paint: webpCount === 1, apply() <= 20ms, sync scene mount, 0 long tasks > 50ms
 *   - Warm boot: scene mount <= 320ms, apply() <= 20ms
 *   - 3s steady-state idle (motion + wet/snow active):
 *       TaskDuration <= 6ms (<= 2ms/s), LayoutCount === 0, RecalcStyleCount <= 4
 *   - Hidden-tab zero-burn: visibilitychange (hidden) -> #dsh-song-scene[data-paused="1"]
 *       & computed animationPlayState === 'paused'; restores on visible
 *   - Cross-fade zero-flash: rapid school & light/dark switches never render a blank frame
 *       and leave only 1 resident decoded buffer after settle
 *
 * Usage:
 *   node tools/perf-gate.mjs
 *   node tools/perf-gate.mjs --skip-assets
 *   node tools/perf-gate.mjs --out .shots/perf-report.json
 */
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ASSET_SPEC } from '../art/schools.mjs'
import { sleep, withBrowser } from './_cdp.mjs'
import { startServer } from './serve.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')

const args = process.argv.slice(2)
const skipAssets = args.includes('--skip-assets')
const outIdx = args.indexOf('--out')
const outFile = outIdx >= 0 ? args[outIdx + 1] : null

const BUDGETS = {
  maxAssetKb: ASSET_SPEC.hardMaxKb, // 120 KB
  maxApplyMs: 20,
  maxWarmMountMs: 320,
  maxColdWebpCount: 1,
  maxIdleTaskMs: 6.0, // <= 2ms/s across 3s window
  maxIdleLayoutCount: 0,
  maxIdleRecalcStyleCount: 4,
  maxLongTaskMs: 50,
}

/** Init script injected before page boot to instrument apply(), scene mount, and longtasks. */
const BOOT_PROBE_SCRIPT = `(() => {
  const perf = { applyMs: null, applyStartMs: null, applyEndMs: null, sceneMountMs: null, syncMount: false, longTasks: [] }
  window.__SONG_PERF__ = perf
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        perf.longTasks.push({ start: Math.round(e.startTime), dur: Math.round(e.duration) })
      }
    }).observe({ entryTypes: ['longtask'] })
  } catch {}

  const watchScene = () => {
    if (perf.sceneMountMs === null && document.getElementById('dsh-song-scene')) {
      perf.sceneMountMs = Math.round(performance.now())
    }
  }
  new MutationObserver(watchScene).observe(document, { childList: true, subtree: true })

  // Intercept __ModuleLoader__.load once preview sets it, wrapping factory().apply()
  let realLoader = window.__ModuleLoader__
  const wrapLoader = (loader) => {
    if (!loader || typeof loader.load !== 'function' || loader.__wrappedByPerfGate) return loader
    const origLoad = loader.load.bind(loader)
    loader.load = (def) => {
      if (def && def.id === 'dsh-song-landscape' && typeof def.factory === 'function') {
        const origFactory = def.factory
        def = {
          ...def,
          factory(req, exp, mod) {
            const out = origFactory(req, exp, mod)
            const target = out || (mod && mod.exports)
            if (target && typeof target.apply === 'function' && !target.__applyWrapped) {
              const origApply = target.apply
              target.apply = function wrappedApply(...a) {
                const t0 = performance.now()
                const hadBefore = !!document.getElementById('dsh-song-scene')
                const r = origApply.apply(this, a)
                const t1 = performance.now()
                perf.applyStartMs = Math.round(t0)
                perf.applyEndMs = Math.round(t1)
                perf.applyMs = +(t1 - t0).toFixed(2)
                if (!hadBefore && document.getElementById('dsh-song-scene')) {
                  perf.syncMount = true
                  if (perf.sceneMountMs === null) perf.sceneMountMs = Math.round(t1)
                }
                return r
              }
              target.__applyWrapped = true
            }
            return out
          },
        }
      }
      return origLoad(def)
    }
    loader.__wrappedByPerfGate = true
    return loader
  }

  Object.defineProperty(window, '__ModuleLoader__', {
    configurable: true,
    get() {
      return realLoader
    },
    set(val) {
      realLoader = wrapLoader(val)
    },
  })
})()`

function checkAssetBudget() {
  const dir = join(root, 'lib', 'assets')
  if (!existsSync(dir)) {
    return {
      name: 'asset-size-budget',
      pass: skipAssets,
      count: 0,
      maxKb: 0,
      totalMb: 0,
      failures: skipAssets ? [] : ['lib/assets directory missing'],
    }
  }
  const files = readdirSync(dir).filter((f) => /^song-.*\.webp$/i.test(f))
  const oversized = []
  let maxBytes = 0
  let totalBytes = 0
  for (const f of files) {
    const bytes = statSync(join(dir, f)).size
    totalBytes += bytes
    if (bytes > maxBytes) maxBytes = bytes
    if (bytes > BUDGETS.maxAssetKb * 1024) {
      oversized.push(`${f} (${(bytes / 1024).toFixed(1)} KB)`)
    }
  }
  const failures = []
  if (!skipAssets && files.length === 0) failures.push('No song-*.webp assets found in lib/assets/')
  if (oversized.length) failures.push(`Assets over ${BUDGETS.maxAssetKb} KB: ${oversized.join(', ')}`)
  return {
    name: 'asset-size-budget',
    pass: failures.length === 0,
    count: files.length,
    maxKb: +(maxBytes / 1024).toFixed(1),
    totalMb: +(totalBytes / (1024 * 1024)).toFixed(2),
    failures,
  }
}

async function runBootCheck(browser, baseUrl, { label, cold }) {
  await browser.setCacheDisabled(cold)
  await browser.setColorScheme('light')
  const url = `${baseUrl}/preview/index.html?mode=song&school=qinglv&tone=light&mood=clear&motion=on`
  await browser.navigate(url, { waitReady: true, settleMs: 250 })

  const data = await browser.evaluate(`(() => {
    const perf = window.__SONG_PERF__ || {}
    const webps = performance.getEntriesByType('resource').filter((r) => /\\.webp(\\?|$)/i.test(r.name))
    const uniqueWebps = [...new Set(webps.map((r) => r.name.split('/').pop()))]
    const sc = document.getElementById('dsh-song-scene')
    let cssFilters = 0
    if (sc) {
      for (const el of [sc, ...sc.querySelectorAll('*')]) {
        const f = getComputedStyle(el).filter
        if (f && f !== 'none') cssFilters += 1
      }
    }
    return {
      applyMs: perf.applyMs,
      applyStartMs: perf.applyStartMs,
      applyEndMs: perf.applyEndMs,
      sceneMountMs: perf.sceneMountMs,
      syncMount: !!perf.syncMount,
      longTasks: perf.longTasks || [],
      webpCount: uniqueWebps.length,
      webpRequests: webps.length,
      webpFiles: uniqueWebps,
      styleTags: document.querySelectorAll('style[data-plugin="dsh-song-landscape"]').length,
      runtimeFilters: (sc ? sc.querySelectorAll('filter').length : 0) + cssFilters,
      runtimeCanvas: sc ? sc.querySelectorAll('canvas').length : 0,
    }
  })()`)

  const tel = browser.getTelemetry()
  const failures = []
  if (tel.consoleErrors.length) failures.push(`consoleErrors=${JSON.stringify(tel.consoleErrors)}`)
  if (tel.pageErrors.length) failures.push(`pageErrors=${JSON.stringify(tel.pageErrors)}`)
  if (tel.failedRequests.length) failures.push(`failedRequests=${JSON.stringify(tel.failedRequests)}`)
  if (data.applyMs === null || data.applyMs > BUDGETS.maxApplyMs) {
    failures.push(`apply()=${data.applyMs}ms > ${BUDGETS.maxApplyMs}ms`)
  }
  if (!data.syncMount) failures.push('initial #dsh-song-scene mount was not synchronous inside apply()')
  if (!cold && (data.sceneMountMs === null || data.sceneMountMs > BUDGETS.maxWarmMountMs)) {
    failures.push(`warm sceneMount=${data.sceneMountMs}ms > ${BUDGETS.maxWarmMountMs}ms`)
  }
  if (cold && data.webpCount !== BUDGETS.maxColdWebpCount) {
    failures.push(`cold webpCount=${data.webpCount} (${data.webpFiles.join(', ')}) != ${BUDGETS.maxColdWebpCount}`)
  }
  if (data.styleTags !== 1) failures.push(`styleTags=${data.styleTags} != 1`)
  if (data.runtimeFilters !== 0) failures.push(`runtimeFilters=${data.runtimeFilters} != 0`)
  if (data.runtimeCanvas !== 0) failures.push(`runtimeCanvas=${data.runtimeCanvas} != 0`)
  // Enforce 0 long tasks > 50ms on both cold and warm boot once browser DirectWrite
  // font tables are warmed up (mirroring real DSH where shell boots before plugins).
  const badLong = (data.longTasks || []).filter((lt) => lt.dur > BUDGETS.maxLongTaskMs)
  if (badLong.length) failures.push(`plugin longTasks > ${BUDGETS.maxLongTaskMs}ms: ${JSON.stringify(badLong)}`)

  return { name: label, pass: failures.length === 0, data, failures }
}

async function runIdleBudgetCheck(browser, baseUrl, mood) {
  await browser.setCacheDisabled(false)
  await browser.setColorScheme('dark')
  const url = `${baseUrl}/preview/index.html?mode=song&school=qinglv&tone=dark&mood=${mood}&motion=on`
  await browser.navigate(url, { waitReady: true, settleMs: 250 })

  // Let the 4s idle opposite-tone prefetch finish BEFORE opening the 3s steady-state idle window.
  await sleep(4600)

  const m1 = await browser.getMetrics()
  await sleep(3000)
  const m2 = await browser.getMetrics()

  const taskMs = +(((m2.TaskDuration ?? 0) - (m1.TaskDuration ?? 0)) * 1000).toFixed(2)
  const scriptMs = +(((m2.ScriptDuration ?? 0) - (m1.ScriptDuration ?? 0)) * 1000).toFixed(2)
  const layoutCount = Math.round((m2.LayoutCount ?? 0) - (m1.LayoutCount ?? 0))
  const recalcCount = Math.round((m2.RecalcStyleCount ?? 0) - (m1.RecalcStyleCount ?? 0))

  const failures = []
  if (taskMs > BUDGETS.maxIdleTaskMs) {
    failures.push(`3s idle TaskDuration=${taskMs}ms > ${BUDGETS.maxIdleTaskMs}ms (${(taskMs / 3).toFixed(2)}ms/s)`)
  }
  if (layoutCount > BUDGETS.maxIdleLayoutCount) {
    failures.push(`3s idle LayoutCount=${layoutCount} > ${BUDGETS.maxIdleLayoutCount}`)
  }
  if (recalcCount > BUDGETS.maxIdleRecalcStyleCount) {
    failures.push(`3s idle RecalcStyleCount=${recalcCount} > ${BUDGETS.maxIdleRecalcStyleCount}`)
  }

  return {
    name: `idle-3s-${mood}`,
    pass: failures.length === 0,
    data: { taskMs, taskMsPerSec: +(taskMs / 3).toFixed(2), scriptMs, layoutCount, recalcCount },
    failures,
  }
}

async function runHiddenTabPauseCheck(browser) {
  const res = await browser.evaluate(`(async () => {
    const sc = document.getElementById('dsh-song-scene')
    if (!sc) return { error: 'missing #dsh-song-scene' }

    const readPlayStates = () => {
      const els = sc.querySelectorAll('.song-art-wrap, .song-mist, .song-wx__layer')
      return [...els].map((el) => ({ cls: el.className, state: getComputedStyle(el).animationPlayState }))
    }

    const beforePausedAttr = sc.dataset.paused || null
    const beforeStates = readPlayStates()

    // Emulate tab hidden via visibilityState + visibilitychange
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

    const hiddenPausedAttr = sc.dataset.paused || null
    const hiddenStates = readPlayStates()

    // Emulate tab visible again
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

    const resumedPausedAttr = sc.dataset.paused || null
    const resumedStates = readPlayStates()

    return { beforePausedAttr, hiddenPausedAttr, resumedPausedAttr, beforeStates, hiddenStates, resumedStates }
  })()`)

  const failures = []
  if (res.error) failures.push(res.error)
  if (res.hiddenPausedAttr !== '1') failures.push(`hidden data-paused="${res.hiddenPausedAttr}" (expected "1")`)
  const notPaused = (res.hiddenStates || []).filter((s) => s.state !== 'paused')
  if (notPaused.length) failures.push(`animations not paused when hidden: ${JSON.stringify(notPaused)}`)
  if (res.resumedPausedAttr === '1') failures.push('data-paused remained "1" after tab became visible')
  const stillPaused = (res.resumedStates || []).filter((s) => s.state === 'paused')
  if (stillPaused.length) failures.push(`animations stayed paused after resume: ${JSON.stringify(stillPaused)}`)

  return { name: 'hidden-tab-pause', pass: failures.length === 0, data: res, failures }
}

async function runCrossFadeFlashCheck(browser, baseUrl) {
  await browser.setCacheDisabled(false)
  await browser.setColorScheme('light')
  await browser.navigate(`${baseUrl}/preview/index.html?mode=song&school=qinglv&tone=light&mood=clear&motion=on`, {
    waitReady: true,
    settleMs: 250,
  })

  // Sample every animation frame across school & tone switches to ensure 0 blank frames & 1 resident buffer.
  const res = await browser.evaluate(`(async () => {
    const pause = (ms) => new Promise((r) => setTimeout(r, ms))
    const sc = document.getElementById('dsh-song-scene')
    if (!sc) return { error: 'missing #dsh-song-scene' }

    const transitions = []

    const measureTransition = async (label, trigger, settleMs) => {
      let running = true
      let frames = 0
      let blankFrames = 0
      let minCombinedOpacity = 2

      const sample = () => {
        if (!running) return
        frames += 1
        const arts = [...sc.querySelectorAll('.song-art')]
        let visibleSum = 0
        for (const el of arts) {
          const cs = getComputedStyle(el)
          const hasImg = /url\\(/.test(el.style.backgroundImage || cs.backgroundImage || '')
          if (hasImg) visibleSum += parseFloat(cs.opacity || '0')
        }
        if (visibleSum < minCombinedOpacity) minCombinedOpacity = visibleSum
        if (visibleSum < 0.85) blankFrames += 1
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)

      await trigger()
      await pause(settleMs)
      running = false
      await pause(40)

      const artsAfter = [...sc.querySelectorAll('.song-art')].map((el) => ({
        role: el.dataset.role,
        active: el.dataset.active,
        opacity: +parseFloat(getComputedStyle(el).opacity || '0').toFixed(2),
        hasBg: /url\\(/.test(el.style.backgroundImage || ''),
      }))
      const residentBitmaps = artsAfter.filter((a) => a.hasBg).length

      transitions.push({
        label,
        frames,
        blankFrames,
        minCombinedOpacity: +minCombinedOpacity.toFixed(2),
        residentBitmaps,
        artsAfter,
      })
    }

    const skin = window.__PREVIEW__?.getSkin?.()
    if (!skin) return { error: 'window.__PREVIEW__.getSkin() unavailable' }

    await measureTransition('school:qinglv->jubei', () => skin.setSchool('jubei'), 1200)
    await measureTransition('school:jubei->bianjiao', () => skin.setSchool('bianjiao'), 1200)
    await measureTransition('tone:light->dark', () => window.__PREVIEW__.setTone('dark'), 750)
    await measureTransition('tone:dark->light', () => window.__PREVIEW__.setTone('light'), 750)

    return { transitions }
  })()`)

  const failures = []
  if (res.error) failures.push(res.error)
  for (const t of res.transitions || []) {
    if (t.blankFrames > 0) failures.push(`${t.label}: ${t.blankFrames} blank frame(s) (minOpacity=${t.minCombinedOpacity})`)
    if (t.residentBitmaps !== 1) failures.push(`${t.label}: residentBitmaps=${t.residentBitmaps} after settle (expected 1)`)
  }

  return { name: 'crossfade-zero-flash', pass: failures.length === 0, data: res, failures }
}

async function main() {
  const started = Date.now()
  console.log('\n=== dsh-song-landscape Performance Gate ===')

  const assetCheck = checkAssetBudget()
  console.log(
    `[${assetCheck.pass ? 'PASS' : 'FAIL'}] ${assetCheck.name}: ${assetCheck.count} files, max=${assetCheck.maxKb} KB (cap ${BUDGETS.maxAssetKb} KB), total=${assetCheck.totalMb} MB`,
  )
  for (const f of assetCheck.failures) console.log(`   x ${f}`)

  const srv = await startServer({ rootDir: root, port: 0 })
  let checks
  try {
    checks = await withBrowser({ width: 1680, height: 1000 }, async (browser) => {
      // Warm up the site-isolated origin renderer process on mode=default (原皮肤) first,
      // mirroring real DSH where the shell renderer is already initialized before plugins run.
      await browser.navigate(`${srv.url}/preview/index.html?mode=default&tone=light`, {
        waitReady: true,
        settleMs: 120,
      })

      const initId = await browser.addInitScript(BOOT_PROBE_SCRIPT)
      const coldBoot = await runBootCheck(browser, srv.url, { label: 'cold-boot', cold: true })
      const warmBoot = await runBootCheck(browser, srv.url, { label: 'warm-boot', cold: false })
      await browser.removeInitScript(initId)

      const idleWet = await runIdleBudgetCheck(browser, srv.url, 'wet')
      const hiddenPause = await runHiddenTabPauseCheck(browser)
      const idleSnow = await runIdleBudgetCheck(browser, srv.url, 'snow')
      const crossFade = await runCrossFadeFlashCheck(browser, srv.url)

      return [assetCheck, coldBoot, warmBoot, idleWet, idleSnow, hiddenPause, crossFade]
    })
  } finally {
    await srv.close()
  }

  for (const c of checks.slice(1)) {
    console.log(`[${c.pass ? 'PASS' : 'FAIL'}] ${c.name}: ${JSON.stringify(c.data)}`)
    for (const f of c.failures) console.log(`   x ${f}`)
  }

  const failed = checks.filter((c) => !c.pass)
  const wallMs = Date.now() - started
  const report = {
    budgets: BUDGETS,
    passed: checks.length - failed.length,
    total: checks.length,
    failedCount: failed.length,
    wallMs,
    checks,
  }

  if (outFile) {
    const absOut = resolve(root, outFile)
    mkdirSync(dirname(absOut), { recursive: true })
    writeFileSync(absOut, JSON.stringify(report, null, 2))
    console.log(`\nReport written to ${absOut}`)
  }

  console.log(`\nPerf Summary: ${report.passed}/${report.total} checks passed in ${(wallMs / 1000).toFixed(2)}s`)
  if (failed.length > 0) {
    console.error(`PERF GATE FAILED (${failed.length} failing check(s))`)
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('[perf-gate] Fatal error:', err)
  process.exit(1)
})
