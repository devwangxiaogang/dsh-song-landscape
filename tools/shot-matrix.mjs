#!/usr/bin/env node
/**
 * Automated Screenshot Matrix Generator for dsh-song-landscape.
 *
 * Uses one persistent headless Edge/Chrome CDP session + in-process HTTP server
 * (./serve.mjs on 127.0.0.1:0) to capture visual review artifacts into
 * `.shots/matrix/`:
 *   - qinglv-{clear,cloud,wet,snow}-{light,dark}  (8)
 *   - jubei-clear-{light,dark}                    (2)
 *   - bianjiao-clear-{light,dark}                 (2)
 *   - xuejing-{clear,snow}-{light,dark}           (4)
 *   - settings-480-{light,dark}                   (2)
 *   - overlays-{light,dark}                       (2)
 *
 * Usage:
 *   node tools/shot-matrix.mjs --offline
 *   node tools/shot-matrix.mjs --offline --format png
 *   node tools/shot-matrix.mjs --host http://127.0.0.1:18080
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sleep, withBrowser } from './_cdp.mjs'
import { startServer } from './serve.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')

const args = process.argv.slice(2)
const hostIdx = args.indexOf('--host')
const hostUrl = hostIdx >= 0 ? args[hostIdx + 1] : null
const fmtIdx = args.indexOf('--format')
const format = fmtIdx >= 0 && args[fmtIdx + 1] === 'png' ? 'png' : 'webp'
const ext = format === 'png' ? 'png' : 'webp'
const quality = 90

const outDir = resolve(root, '.shots', 'matrix')
mkdirSync(outDir, { recursive: true })

function buildOfflineShots() {
  const shots = []
  for (const mood of ['clear', 'cloud', 'wet', 'snow']) {
    for (const tone of ['light', 'dark']) {
      shots.push({
        id: `qinglv-${mood}-${tone}`,
        path: `/preview/index.html?mode=song&school=qinglv&tone=${tone}&mood=${mood}&motion=off`,
        tone,
        viewport: { width: 1680, height: 1000 },
        kind: 'scene',
      })
    }
  }
  for (const school of ['jubei', 'bianjiao']) {
    for (const tone of ['light', 'dark']) {
      shots.push({
        id: `${school}-clear-${tone}`,
        path: `/preview/index.html?mode=song&school=${school}&tone=${tone}&mood=clear&motion=off`,
        tone,
        viewport: { width: 1680, height: 1000 },
        kind: 'scene',
      })
    }
  }
  for (const mood of ['clear', 'snow']) {
    for (const tone of ['light', 'dark']) {
      shots.push({
        id: `xuejing-${mood}-${tone}`,
        path: `/preview/index.html?mode=song&school=xuejing&tone=${tone}&mood=${mood}&motion=off`,
        tone,
        viewport: { width: 1680, height: 1000 },
        kind: 'scene',
      })
    }
  }
  for (const tone of ['light', 'dark']) {
    shots.push({
      id: `settings-480-${tone}`,
      path: `/preview/settings.html?mode=song&school=qinglv&tone=${tone}&width=480`,
      tone,
      viewport: { width: 640, height: 780 },
      kind: 'settings',
    })
  }
  for (const tone of ['light', 'dark']) {
    shots.push({
      id: `overlays-${tone}`,
      path: `/preview/index.html?mode=song&school=qinglv&tone=${tone}&mood=clear&motion=off&overlay=both`,
      tone,
      viewport: { width: 1680, height: 1000 },
      kind: 'overlays',
    })
  }
  return shots
}

async function captureOffline() {
  const started = Date.now()
  const shots = buildOfflineShots()
  const srv = await startServer({ rootDir: root, port: 0 })
  const manifest = []
  const errors = []

  try {
    await withBrowser({ width: 1680, height: 1000 }, async (browser) => {
      let curW = 1680
      let curH = 1000

      for (const shot of shots) {
        if (shot.viewport.width !== curW || shot.viewport.height !== curH) {
          await browser.setViewport(shot.viewport.width, shot.viewport.height, 1)
          curW = shot.viewport.width
          curH = shot.viewport.height
        }
        await browser.setColorScheme(shot.tone)
        await browser.navigate(`${srv.url}${shot.path}`, { waitReady: true, settleMs: 140 })

        if (shot.kind === 'scene' || shot.kind === 'overlays') {
          await browser.waitFor(
            `(() => {
              const sc = document.getElementById('dsh-song-scene')
              if (!sc || !sc.hasAttribute('data-ready')) return false
              const active = sc.querySelector('.song-art[data-active="1"]') || sc.querySelector('.song-art')
              return active && /url\\(/.test(active.style.backgroundImage || getComputedStyle(active).backgroundImage)
            })()`,
            10000,
          )
        }

        if (shot.kind === 'overlays') {
          await browser.evaluate(`(async () => {
            if (window.__PREVIEW__?.openDialog) window.__PREVIEW__.openDialog(true)
            else document.getElementById('btn-open-dialog')?.click()
            if (window.__PREVIEW__?.openPopover) window.__PREVIEW__.openPopover(true)
            else document.getElementById('btn-open-popover')?.click()
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
          })()`)
        }

        // Wait one extra frame after settling so fonts & layout are crisp.
        await browser.evaluate(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`)
        await sleep(60)

        const buf = await browser.screenshot({ format, quality })
        const file = `${shot.id}.${ext}`
        writeFileSync(join(outDir, file), buf)

        const tel = browser.getTelemetry()
        const hadErrors = tel.consoleErrors.length + tel.pageErrors.length + tel.failedRequests.length
        if (hadErrors > 0) {
          errors.push({ id: shot.id, telemetry: tel })
        }

        const kb = +(buf.length / 1024).toFixed(1)
        manifest.push({
          id: shot.id,
          file,
          width: shot.viewport.width,
          height: shot.viewport.height,
          bytes: buf.length,
          kb,
          errors: hadErrors,
        })
        console.log(`[${hadErrors === 0 ? 'OK ' : 'ERR'}] ${file.padEnd(28)} ${shot.viewport.width}x${shot.viewport.height}  ${String(kb).padStart(6)} KB`)
      }
    })
  } finally {
    await srv.close()
  }

  writeFileSync(
    join(outDir, 'manifest.json'),
    JSON.stringify({ mode: 'offline', format, generatedAt: new Date().toISOString(), shots: manifest }, null, 2),
  )

  const wall = ((Date.now() - started) / 1000).toFixed(2)
  console.log(`\nCaptured ${manifest.length} screenshots into .shots/matrix/ in ${wall}s`)
  if (errors.length > 0) {
    console.error(`Telemetry errors detected on ${errors.length} shot(s):`, JSON.stringify(errors, null, 2))
    process.exit(1)
  }
}

async function captureHost(url) {
  const started = Date.now()
  const manifest = []
  await withBrowser({ width: 1680, height: 1000 }, async (browser) => {
    for (const tone of ['light', 'dark']) {
      await browser.setColorScheme(tone)
      await browser.navigate(url, { waitReady: false, settleMs: 3500 })
      await browser.evaluate(`(() => {
        localStorage.setItem('dsh-song-landscape:mode', 'song')
        localStorage.setItem('dsh-song-landscape:school', 'qinglv')
      })()`)
      await browser.navigate(url, { waitReady: false, settleMs: 4500 })
      const buf = await browser.screenshot({ format, quality })
      const file = `host-qinglv-${tone}.${ext}`
      writeFileSync(join(outDir, file), buf)
      manifest.push({ id: `host-qinglv-${tone}`, file, bytes: buf.length, kb: +(buf.length / 1024).toFixed(1) })
      console.log(`[OK ] ${file.padEnd(28)} ${(buf.length / 1024).toFixed(1)} KB`)
    }
  })
  writeFileSync(
    join(outDir, 'manifest-host.json'),
    JSON.stringify({ mode: 'host', host: url, format, generatedAt: new Date().toISOString(), shots: manifest }, null, 2),
  )
  console.log(`\nCaptured ${manifest.length} host screenshots in ${((Date.now() - started) / 1000).toFixed(2)}s`)
}

if (hostUrl) {
  captureHost(hostUrl).catch((err) => {
    console.error('[shot-matrix] Fatal error:', err)
    process.exit(1)
  })
} else {
  captureOffline().catch((err) => {
    console.error('[shot-matrix] Fatal error:', err)
    process.exit(1)
  })
}
