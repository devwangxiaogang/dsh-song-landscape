/**
 * Unified headless Chromium/Edge CDP driver for baking, previewing, and QA.
 *
 * Design invariants:
 *   - Zero npm dependencies (Node >= 20 built-in fetch + WebSocket).
 *   - Single persistent browser session across multi-shot batches (cuts bake &
 *     QA wall time from ~100s down to ~10-15s).
 *   - Ephemeral free TCP port + os.tmpdir() user-data-dir with extensions/sync
 *     disabled so temporary profiles stay tiny and delete cleanly on Windows.
 *   - Tracks emulated media features (prefers-color-scheme, prefers-reduced-motion)
 *     jointly so updating one never clobbers the other.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { createServer as createNetServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

const BROWSER_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]

/** Discover a local Chromium-family executable. */
export function findBrowser(overridePath) {
  const candidates = [overridePath, process.env.DSH_BROWSER, ...BROWSER_CANDIDATES].filter(Boolean)
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  throw new Error(
    `No headless Chromium/Edge binary found. Set DSH_BROWSER or install Edge/Chrome. Checked: ${candidates.join(', ')}`,
  )
}

/** Allocate an unused local TCP port for --remote-debugging-port. */
function allocatePort() {
  return new Promise((resolve, reject) => {
    const srv = createNetServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close((err) => (err ? reject(err) : resolve(port)))
    })
  })
}

async function waitForPageTarget(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  let eaccesCount = 0
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`)
      if (res.ok) {
        const list = await res.json()
        const target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
        if (target) return target.webSocketDebuggerUrl
      }
    } catch (err) {
      if (err?.cause?.code === 'EACCES') {
        eaccesCount += 1
        if (eaccesCount >= 3) {
          throw new Error(`Loopback TCP connect EACCES on 127.0.0.1:${port} (sandbox blocks local CDP port binding)`)
        }
      }
      /* browser still booting */
    }
    await sleep(120)
  }
  throw new Error(`CDP endpoint on 127.0.0.1:${port} did not become ready within ${timeoutMs}ms`)
}

/**
 * Launch one persistent headless browser session over CDP.
 *
 * @param {{
 *   width?: number,
 *   height?: number,
 *   deviceScaleFactor?: number,
 *   browserPath?: string,
 *   extraArgs?: string[],
 *   timeoutMs?: number,
 * }} [opts]
 */
export async function launchBrowser(opts = {}) {
  const {
    width = 1680,
    height = 1000,
    deviceScaleFactor = 1,
    browserPath,
    extraArgs = [],
    timeoutMs = 20000,
  } = opts

  const exe = findBrowser(browserPath)
  const port = await allocatePort()
  const profileDir = join(
    tmpdir(),
    `dsh-song-cdp-${Date.now()}-${process.pid}-${Math.random().toString(36).slice(2, 7)}`,
  )
  mkdirSync(profileDir, { recursive: true })

  const args = [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-component-extensions-with-background-pages',
    '--disable-sync',
    '--disable-background-networking',
    '--disable-default-apps',
    '--metrics-recording-only',
    '--mute-audio',
    `--force-device-scale-factor=${deviceScaleFactor}`,
    `--window-size=${width},${height}`,
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${port}`,
    ...extraArgs,
    'about:blank',
  ]

  const proc = spawn(exe, args, { stdio: 'ignore' })
  let procExited = false
  proc.once('exit', () => {
    procExited = true
  })

  let ws
  let closed = false

  const cleanupProfile = async () => {
    for (let i = 0; i < 16; i += 1) {
      try {
        rmSync(profileDir, { recursive: true, force: true })
        return
      } catch {
        await sleep(200)
      }
    }
  }

  try {
    const wsUrl = await waitForPageTarget(port, timeoutMs)
    ws = new WebSocket(wsUrl)
    await new Promise((ok, fail) => {
      ws.addEventListener('open', ok, { once: true })
      ws.addEventListener('error', (ev) => fail(new Error(`CDP WebSocket error: ${ev.message || 'unknown'}`)), {
        once: true,
      })
    })
  } catch (err) {
    try {
      proc.kill()
    } catch {
      /* ignore */
    }
    await sleep(300)
    await cleanupProfile()
    throw err
  }

  let seq = 0
  const pending = new Map()
  const listeners = new Map()
  const requestUrls = new Map()

  const telemetry = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    logs: [],
  }

  const emit = (method, params) => {
    const set = listeners.get(method)
    if (!set) return
    for (const fn of [...set]) {
      try {
        fn(params)
      } catch {
        /* listener errors must not break dispatch */
      }
    }
  }

  ws.addEventListener('message', (event) => {
    let msg
    try {
      msg = JSON.parse(event.data)
    } catch {
      return
    }
    if (msg.id && pending.has(msg.id)) {
      const { ok, fail } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) fail(new Error(`CDP ${msg.error.code}: ${msg.error.message}`))
      else ok(msg.result ?? {})
      return
    }
    if (!msg.method) return

    // Built-in telemetry capture
    if (msg.method === 'Runtime.consoleAPICalled') {
      const text = (msg.params?.args ?? [])
        .map((a) => (a.value !== undefined ? String(a.value) : (a.description ?? a.type)))
        .join(' ')
      const entry = `[console.${msg.params?.type}] ${text}`
      telemetry.logs.push(entry)
      if (msg.params?.type === 'error') telemetry.consoleErrors.push(text)
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params?.exceptionDetails
      const text = `${d?.text ?? 'exception'} ${d?.exception?.description ?? ''}`.trim()
      telemetry.pageErrors.push(text)
      telemetry.logs.push(`[exception] ${text}`)
    } else if (msg.method === 'Log.entryAdded') {
      const e = msg.params?.entry
      if (e) {
        telemetry.logs.push(`[log.${e.level}] ${e.text}`)
        if (e.level === 'error' && e.source !== 'network') {
          telemetry.consoleErrors.push(e.text)
        }
      }
    } else if (msg.method === 'Network.requestWillBeSent') {
      if (msg.params?.requestId && msg.params?.request?.url) {
        requestUrls.set(msg.params.requestId, msg.params.request.url)
      }
    } else if (msg.method === 'Network.responseReceived') {
      const resp = msg.params?.response
      if (resp && resp.status >= 400) {
        telemetry.failedRequests.push({ url: resp.url, status: resp.status, reason: resp.statusText || '' })
      }
    } else if (msg.method === 'Network.loadingFailed') {
      if (!msg.params?.canceled) {
        telemetry.failedRequests.push({
          url: requestUrls.get(msg.params?.requestId) ?? '(unknown)',
          status: 0,
          reason: msg.params?.errorText || 'loadingFailed',
        })
      }
    }

    emit(msg.method, msg.params ?? {})
  })

  const send = (method, params = {}) =>
    new Promise((ok, fail) => {
      if (closed) {
        fail(new Error(`CDP session already closed (${method})`))
        return
      }
      const id = ++seq
      pending.set(id, { ok, fail })
      ws.send(JSON.stringify({ id, method, params }))
    })

  const on = (method, handler) => {
    let set = listeners.get(method)
    if (!set) {
      set = new Set()
      listeners.set(method, set)
    }
    set.add(handler)
    return () => set.delete(handler)
  }

  const off = (method, handler) => {
    listeners.get(method)?.delete(handler)
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Log.enable')
  await send('Performance.enable')

  const mediaFeatures = new Map()
  const syncMedia = async () => {
    const features = [...mediaFeatures.entries()].map(([name, value]) => ({ name, value }))
    await send('Emulation.setEmulatedMedia', { features })
  }

  const setViewport = async (w, h, scale = 1) => {
    await send('Emulation.setDeviceMetricsOverride', {
      width: w,
      height: h,
      deviceScaleFactor: scale,
      mobile: false,
    })
  }

  await setViewport(width, height, deviceScaleFactor)

  const setColorScheme = async (scheme) => {
    if (scheme === 'light' || scheme === 'dark') mediaFeatures.set('prefers-color-scheme', scheme)
    else mediaFeatures.delete('prefers-color-scheme')
    await syncMedia()
  }

  const setReducedMotion = async (reduce) => {
    if (reduce === true) mediaFeatures.set('prefers-reduced-motion', 'reduce')
    else if (reduce === false) mediaFeatures.set('prefers-reduced-motion', 'no-preference')
    else mediaFeatures.delete('prefers-reduced-motion')
    await syncMedia()
  }

  const setCacheDisabled = async (disabled) => {
    await send('Network.setCacheDisabled', { cacheDisabled: Boolean(disabled) })
  }

  const addInitScript = async (source) => {
    const res = await send('Page.addScriptToEvaluateOnNewDocument', { source })
    return res.identifier
  }

  const removeInitScript = async (identifier) => {
    if (identifier) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier })
  }

  const resetTelemetry = () => {
    telemetry.consoleErrors.length = 0
    telemetry.pageErrors.length = 0
    telemetry.failedRequests.length = 0
    telemetry.logs.length = 0
    requestUrls.clear()
  }

  const getTelemetry = () => ({
    consoleErrors: [...telemetry.consoleErrors],
    pageErrors: [...telemetry.pageErrors],
    failedRequests: [...telemetry.failedRequests],
    logs: [...telemetry.logs],
  })

  const evaluate = async (expression, { awaitPromise = true } = {}) => {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
    })
    if (res.exceptionDetails) {
      const detail = res.exceptionDetails.exception?.description ?? res.exceptionDetails.text ?? 'evaluate failed'
      throw new Error(`Page evaluate exception: ${detail}`)
    }
    return res.result?.value
  }

  const waitFor = async (expression, waitTimeoutMs = 15000, pollMs = 50) => {
    const deadline = Date.now() + waitTimeoutMs
    while (Date.now() < deadline) {
      const val = await evaluate(expression)
      if (val) return val
      await sleep(pollMs)
    }
    const diag = getTelemetry()
    throw new Error(
      `Timed out after ${waitTimeoutMs}ms waiting for: ${expression}\n` +
        `pageErrors=${JSON.stringify(diag.pageErrors)} consoleErrors=${JSON.stringify(diag.consoleErrors)}`,
    )
  }

  const navigate = async (url, navOpts = {}) => {
    const {
      waitReady = false,
      readyExpr = 'window.__READY__ === true',
      errorExpr = 'window.__STAGE_ERROR__ || ""',
      timeoutMs: navTimeout = 15000,
      settleMs = 80,
      reset = true,
    } = navOpts

    if (reset) resetTelemetry()

    let loadResolved = false
    const loadPromise = new Promise((ok) => {
      const dispose = on('Page.loadEventFired', () => {
        loadResolved = true
        dispose()
        ok()
      })
      setTimeout(() => {
        if (!loadResolved) {
          dispose()
          ok()
        }
      }, navTimeout)
    })

    const nav = await send('Page.navigate', { url })
    if (nav.errorText) throw new Error(`Navigation failed (${url}): ${nav.errorText}`)
    await loadPromise

    if (waitReady) {
      const deadline = Date.now() + navTimeout
      while (Date.now() < deadline) {
        const err = await evaluate(errorExpr)
        if (err) throw new Error(`Page reported error (${url}): ${err}`)
        const ready = await evaluate(readyExpr)
        if (ready) break
        await sleep(50)
      }
      const ready = await evaluate(readyExpr)
      if (!ready) {
        const diag = getTelemetry()
        throw new Error(
          `Timed out waiting for ${readyExpr} on ${url}\n` +
            `pageErrors=${JSON.stringify(diag.pageErrors)} consoleErrors=${JSON.stringify(diag.consoleErrors)} failed=${JSON.stringify(diag.failedRequests)}`,
        )
      }
    }

    if (settleMs > 0) await sleep(settleMs)
  }

  const screenshot = async (shotOpts = {}) => {
    const { format = 'png', quality = 80, omitBackground = false, clip, captureBeyondViewport = false } = shotOpts
    if (omitBackground) {
      await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
    }
    const params = { format, captureBeyondViewport }
    if (format === 'webp' || format === 'jpeg') params.quality = quality
    if (omitBackground) params.omitBackground = true
    if (clip) params.clip = clip
    const res = await send('Page.captureScreenshot', params)
    if (omitBackground) {
      await send('Emulation.setDefaultBackgroundColorOverride')
    }
    if (!res.data) throw new Error('Page.captureScreenshot returned empty data')
    return Buffer.from(res.data, 'base64')
  }

  const getMetrics = async () => {
    const res = await send('Performance.getMetrics')
    const out = {}
    for (const m of res.metrics ?? []) out[m.name] = m.value
    return out
  }

  const close = async () => {
    if (closed) return
    closed = true
    try {
      ws.send(JSON.stringify({ id: ++seq, method: 'Browser.close', params: {} }))
    } catch {
      /* ignore */
    }
    try {
      ws.close()
    } catch {
      /* ignore */
    }
    for (const { fail } of pending.values()) fail(new Error('CDP session closed'))
    pending.clear()
    await sleep(250)
    if (!procExited) {
      try {
        proc.kill()
      } catch {
        /* ignore */
      }
      await sleep(350)
    }
    await cleanupProfile()
  }

  return {
    exe,
    port,
    profileDir,
    send,
    on,
    off,
    setViewport,
    setColorScheme,
    setReducedMotion,
    setCacheDisabled,
    addInitScript,
    removeInitScript,
    resetTelemetry,
    getTelemetry,
    navigate,
    waitFor,
    evaluate,
    screenshot,
    getMetrics,
    close,
  }
}

/** Run an async callback with an auto-cleaned persistent browser session. */
export async function withBrowser(opts, fn) {
  if (typeof opts === 'function') {
    fn = opts
    opts = {}
  }
  const browser = await launchBrowser(opts)
  try {
    return await fn(browser)
  } finally {
    await browser.close()
  }
}
