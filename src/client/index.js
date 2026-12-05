/* ------------------------------------------------------------------ *
 * 6. Persistence, Conflict Guard, Mutual-Exclusion Bus & Plugin Body
 * ------------------------------------------------------------------ */

const BUS_EVENT = 'dsh-skin:activate'

function readModeRaw() {
  try {
    const saved = window.localStorage.getItem(`${STORE_KEY}:mode`)
    if (saved === MODE_SONG || saved === MODE_DEFAULT) return saved
    return null
  } catch {
    return null
  }
}

function writeMode(mode) {
  try {
    window.localStorage.setItem(`${STORE_KEY}:mode`, mode)
  } catch {
    /* ignore */
  }
}

function readSchool() {
  try {
    const saved = window.localStorage.getItem(`${STORE_KEY}:school`)
    return SCHOOL_IDS.indexOf(saved) >= 0 ? saved : DEFAULT_SCHOOL
  } catch {
    return DEFAULT_SCHOOL
  }
}

function writeSchool(schoolId) {
  try {
    window.localStorage.setItem(`${STORE_KEY}:school`, schoolId)
  } catch {
    /* ignore */
  }
}

function readMotion() {
  try {
    return window.localStorage.getItem(`${STORE_KEY}:motion`) !== 'off'
  } catch {
    return true
  }
}

function writeMotion(on) {
  try {
    window.localStorage.setItem(`${STORE_KEY}:motion`, on ? 'on' : 'off')
  } catch {
    /* ignore */
  }
}

function readChrome() {
  try {
    const raw = window.localStorage.getItem(`${STORE_KEY}:chrome`)
    if (!raw) return { ...DEFAULT_CHROME }
    const parsed = JSON.parse(raw)
    return {
      mounting: parsed?.mounting !== false,
      colophon: parsed?.colophon !== false,
      brandSeal: parsed?.brandSeal !== false,
      bodySerif: parsed?.bodySerif !== false,
    }
  } catch {
    return { ...DEFAULT_CHROME }
  }
}

function writeChrome(chrome) {
  try {
    window.localStorage.setItem(`${STORE_KEY}:chrome`, JSON.stringify(chrome))
  } catch {
    /* ignore */
  }
}

function readAtmosphere() {
  try {
    const raw = window.localStorage.getItem(`${STORE_KEY}:atmosphere`)
    if (!raw) return { ...DEFAULT_ATMOSPHERE }
    const parsed = JSON.parse(raw)
    const mode = parsed?.mode === 'live' ? 'live' : 'manual'
    const mood = MOOD_LIST.indexOf(parsed?.mood) >= 0 ? parsed.mood : MOOD_CLEAR
    const manualMood = MOOD_LIST.indexOf(parsed?.manualMood) >= 0 ? parsed.manualMood : mood
    const city = typeof parsed?.city === 'string' ? parsed.city : ''
    return { mode, mood, manualMood, city }
  } catch {
    return { ...DEFAULT_ATMOSPHERE }
  }
}

function writeAtmosphere(atmo) {
  try {
    window.localStorage.setItem(
      `${STORE_KEY}:atmosphere`,
      JSON.stringify({
        mode: atmo.mode === 'live' ? 'live' : 'manual',
        mood: MOOD_LIST.indexOf(atmo.mood) >= 0 ? atmo.mood : MOOD_CLEAR,
        manualMood: MOOD_LIST.indexOf(atmo.manualMood) >= 0 ? atmo.manualMood : MOOD_CLEAR,
        city: atmo.city || '',
      }),
    )
  } catch {
    /* ignore */
  }
}

/** Detect an active foreign DSH skin plugin in the DOM / bus. */
function detectForeignSkin() {
  const html = document.documentElement
  if (html && html.hasAttribute('data-ink-skin')) {
    return { detected: true, other: 'dsh-ink-landscape' }
  }
  const foreignScene = document.querySelector(`[id^="dsh-"][id$="-scene"]:not(#${SCENE_ID})`)
  if (foreignScene) {
    const otherName = foreignScene.id === 'dsh-ink-scene' ? 'dsh-ink-landscape' : foreignScene.id
    return { detected: true, other: otherName }
  }
  const bus = window.__DSH_ACTIVE_SKIN__
  if (bus && bus.pluginId && bus.pluginId !== PLUGIN_ID) {
    return { detected: true, other: String(bus.pluginId) }
  }
  return { detected: false, other: '' }
}

const inject = ['theme', 'slots']

function apply(ctx) {
  const theme = ctx.theme
  const listeners = new Set()
  const notify = () => {
    for (const fn of listeners) {
      try {
        fn()
      } catch {
        /* isolate subscriber errors */
      }
    }
  }

  const toneNow = () => (theme.getTheme().active.colorScheme === 'dark' ? TONE_DARK : TONE_LIGHT)
  const lite = () => Boolean(navigator.connection && navigator.connection.saveData === true)
  const reducedMotion = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  // Check for foreign active skin on cold boot before choosing initial mode
  const initialConflict = detectForeignSkin()
  const savedMode = readModeRaw()
  let mode = savedMode !== null ? savedMode : initialConflict.detected ? MODE_DEFAULT : MODE_SONG
  let school = readSchool()
  let motion = readMotion()
  let chrome = readChrome()
  let atmosphere = readAtmosphere()

  let liveWeather = readWeatherCache() || { ...EMPTY_WEATHER }
  let wxStatus = atmosphere.mode === 'live' ? (liveWeather.at ? 'stale' : 'idle') : 'manual'
  let forcedMood = null

  let wxTimer = 0
  let wxBootTimer = 0
  let warmTimer = 0
  let artTimer = 0
  let wxJob
  let disposed = false
  let artFade = 0
  let wxTileNow = ''
  let shellTimers = []
  let mountedOnce = false
  let pending = 0
  let scene
  let releaseTokens
  let brandDisposers = []

  const links = createLinkManager()
  const canonicalTokenPairs = tokenPairs()

  // ---- styles (1 <style> when active; 0 skin <style> when 原皮肤) ----
  const syncStyles = (active) => {
    if (active) {
      removeStyleTag(SETTINGS_STYLE_NAME)
      mountStyleTag(SKIN_STYLE_NAME, SKIN_CSS)
    } else {
      removeStyleTag(SKIN_STYLE_NAME)
      mountStyleTag(SETTINGS_STYLE_NAME, SETTINGS_CSS)
    }
  }

  // ---- tokens (mounted ONCE per activation; never re-mounted on school switch) ----
  const detachTokens = () => {
    if (releaseTokens === undefined) return
    releaseTokens()
    releaseTokens = undefined
  }
  const attachTokens = () => {
    if (releaseTokens !== undefined) return
    releaseTokens = theme.overrideTokens(PLUGIN_ID, canonicalTokenPairs)
  }

  // ---- shell tagging (tracked timers, cleaned on untag & teardown) ----
  const clearShellTimers = () => {
    for (const id of shellTimers) clearTimeout(id)
    shellTimers = []
  }
  const tagShell = () => {
    if (mode !== MODE_SONG) return
    const port = document.querySelector('[data-sidebar-scrollport]')
    const column = port ? port.parentElement : null
    if (column && column.dataset.songSidebar === undefined) column.dataset.songSidebar = ''
    for (const el of document.querySelectorAll('[data-window-drag="true"]')) {
      if (el.dataset.songHeader === undefined) el.dataset.songHeader = ''
    }
  }
  const untagShell = () => {
    clearShellTimers()
    for (const el of document.querySelectorAll('[data-song-sidebar], [data-song-header]')) {
      delete el.dataset.songSidebar
      delete el.dataset.songHeader
    }
  }
  const tagShellSoon = () => {
    clearShellTimers()
    tagShell()
    for (const delay of [180, 600, 1400]) {
      shellTimers.push(setTimeout(tagShell, delay))
    }
  }

  // ---- effective mood & atmospheric telemetry ----
  const effectiveMood = () => {
    if (forcedMood !== null) return forcedMood
    if (atmosphere.mode === 'live') {
      return MOOD_LIST.indexOf(liveWeather.mood) >= 0 ? liveWeather.mood : MOOD_CLEAR
    }
    return MOOD_LIST.indexOf(atmosphere.mood) >= 0 ? atmosphere.mood : MOOD_CLEAR
  }

  const effectiveMetrics = (mood) => {
    if (forcedMood !== null || atmosphere.mode !== 'live') {
      return MOOD_PRESET[mood] || MOOD_PRESET[MOOD_CLEAR]
    }
    return {
      cloud: Number(liveWeather.cloud) || 0,
      precip: Number(liveWeather.precip) || 0,
      wind: Number(liveWeather.wind) || 0,
    }
  }

  // ---- decode-gated dual-buffer cross-fade ----
  const paintArt = (fadeMs) => {
    if (!scene || !scene.art) return
    const url = assetFor(school, toneNow(), effectiveMood())
    if (!url) return
    const css = `url("${url}")`
    const front = scene.art.front
    const back = scene.art.back
    if (front.style.backgroundImage === css && front.dataset.active === '1') return

    const raf =
      typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16)

    if (!fadeMs || fadeMs <= 0 || reducedMotion()) {
      artFade += 1
      clearTimeout(artTimer)
      front.style.transition = 'none'
      front.style.backgroundImage = css
      front.dataset.active = '1'
      back.style.transition = 'none'
      back.dataset.active = '0'
      back.style.backgroundImage = ''
      raf(() => {
        if (!scene) return
        front.style.transition = ''
        back.style.transition = ''
      })
      return
    }

    const token = ++artFade
    decodeImageUrl(url, 4000).then(() => {
      if (token !== artFade || !scene || mode !== MODE_SONG) return
      const curFront = scene.art.front
      const curBack = scene.art.back
      scene.root.style.setProperty('--song-fade-ms', `${fadeMs}ms`)
      curFront.style.zIndex = '0'
      curBack.style.zIndex = '1'
      curBack.style.backgroundImage = css
      raf(() => {
        if (token !== artFade || !scene) return
        curBack.dataset.active = '1'
      })
      clearTimeout(artTimer)
      artTimer = setTimeout(() => {
        if (token !== artFade || !scene) return
        curFront.style.transition = 'none'
        curFront.dataset.active = '0'
        curFront.style.backgroundImage = ''
        curFront.style.zIndex = '0'
        curBack.style.zIndex = '0'
        scene.art.front = curBack
        scene.art.back = curFront
        raf(() => {
          if (scene) curFront.style.transition = ''
        })
      }, fadeMs + 80)
    })
  }

  const applyChromeAttrs = () => {
    const html = document.documentElement
    if (mode === MODE_SONG) {
      html.dataset.songSerif = chrome.bodySerif ? 'on' : 'off'
      html.dataset.songMounting = chrome.mounting ? 'on' : 'off'
    }
    if (scene) {
      scene.root.dataset.motion = motion ? 'on' : 'off'
      scene.root.dataset.mounting = chrome.mounting ? 'on' : 'off'
      scene.root.dataset.colophon = chrome.colophon ? 'on' : 'off'
      scene.root.dataset.paused = document.hidden ? '1' : '0'
    }
  }

  const applyAtmosphere = (fadeMs) => {
    if (!scene) return
    const mood = effectiveMood()
    const tone = toneNow()
    const metrics = effectiveMetrics(mood)
    const root = scene.root

    root.dataset.mood = mood
    root.dataset.wx = mood === MOOD_WET ? 'rain' : mood === MOOD_SNOW ? 'snow' : ''
    const kind = mood === MOOD_SNOW ? MOOD_SNOW : 'rain'
    if (scene.wx) scene.wx.dataset.kind = kind

    if (mood === MOOD_WET || mood === MOOD_SNOW) {
      const level = metrics.precip >= 2.5 ? 2 : metrics.precip >= 0.5 ? 1 : 0
      const tile = wxTile(kind, tone, level)
      if (tile !== wxTileNow) {
        wxTileNow = tile
        for (const layer of scene.wxLayers) layer.style.backgroundImage = tile
      }
    }

    if (lite()) root.dataset.lite = '1'
    else delete root.dataset.lite

    // Atmospheric mist opacity modulated by mood & cloud cover
    const cover = Math.min(100, Math.max(0, metrics.cloud)) / 100
    const base =
      mood === MOOD_CLEAR ? 0 : mood === MOOD_CLOUD ? 0.28 : mood === MOOD_WET ? 0.36 : 0.42
    const raw = mood === MOOD_CLEAR ? cover * 0.14 : Math.min(0.62, base * 0.48 + cover * 0.24)
    const veil = tone === TONE_DARK ? raw * 0.42 : raw
    root.style.setProperty('--song-veil-o', veil.toFixed(2))

    const heavy = Math.min(1, metrics.precip / 4)
    const wind = Math.min(1, metrics.wind / 50)
    root.style.setProperty('--song-wx-scale', (1 - heavy * 0.35 - wind * 0.15).toFixed(2))

    paintArt(fadeMs)
  }

  // ---- live Open-Meteo weather (ONLY active when atmosphere.mode === 'live') ----
  const weatherEnabled = () => !disposed && forcedMood === null && mode === MODE_SONG && atmosphere.mode === 'live'
  const ownsWeather = (job) => wxJob === job && weatherEnabled()

  const cancelWeatherJob = () => {
    const job = wxJob
    if (!job) return
    wxJob = undefined
    clearTimeout(job.timer)
    job.controller?.abort()
  }

  const stopWeather = () => {
    clearTimeout(wxTimer)
    clearTimeout(wxBootTimer)
    wxTimer = 0
    wxBootTimer = 0
    cancelWeatherJob()
  }

  const resolvePlace = async (job) => {
    const city = (atmosphere.city || '').trim()
    if (city === '') return defaultPlace()
    const key = `city:${city.toLowerCase()}`
    const cache = readPlaces()[key]
    if (cache && Date.now() - cache.at < 30 * 86400000) return cache
    const res = await fetch(
      `${GEO_ENDPOINT}?name=${encodeURIComponent(city)}&count=1&language=zh&format=json`,
      { credentials: 'omit', signal: job.controller?.signal },
    )
    if (!ownsWeather(job)) return
    if (!res.ok) throw new Error(`geo http ${res.status}`)
    const body = await res.json()
    if (!ownsWeather(job)) return
    const first = body && body.results && body.results[0]
    if (!first) throw new Error('city not found')
    const place = { name: first.name, lat: first.latitude, lon: first.longitude, at: Date.now() }
    writePlace(key, place)
    return place
  }

  const scheduleWx = () => {
    clearTimeout(wxTimer)
    if (!weatherEnabled()) return
    wxTimer = setTimeout(() => {
      wxTimer = 0
      refreshWeather(false)
    }, wxStatus === 'live' ? WX_TTL : WX_RETRY)
  }

  const refreshWeather = async (force) => {
    if (!weatherEnabled()) return
    if (lite()) {
      if (wxStatus !== 'lite') {
        wxStatus = 'lite'
        applyAtmosphere(0)
        notify()
      }
      return
    }
    if (force !== true && liveWeather.at !== 0 && Date.now() - liveWeather.at < WX_TTL) {
      applyAtmosphere(0)
      scheduleWx()
      return
    }
    if (wxJob && force !== true) return
    stopWeather()
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined
    const job = { controller, timer: 0 }
    wxJob = job
    job.timer = setTimeout(() => {
      if (!ownsWeather(job)) return
      cancelWeatherJob()
      wxStatus = liveWeather.at ? 'stale' : 'error'
      notify()
      scheduleWx()
    }, WX_TIMEOUT)

    try {
      const place = await resolvePlace(job)
      if (!ownsWeather(job)) return
      const query =
        `${WX_ENDPOINT}?latitude=${place.lat.toFixed(2)}&longitude=${place.lon.toFixed(2)}` +
        `&current=${WX_FIELDS}&timezone=auto`
      const res = await fetch(query, {
        signal: job.controller?.signal,
        headers: { accept: 'application/json' },
        credentials: 'omit',
        cache: 'no-store',
      })
      if (!ownsWeather(job)) return
      if (!res.ok) throw new Error(`weather http ${res.status}`)
      const body = await res.json()
      if (!ownsWeather(job)) return
      const cur = body && body.current
      if (!cur || typeof cur.weather_code !== 'number') throw new Error('weather payload')
      liveWeather = {
        mood: moodOfWeather(cur.weather_code, cur.cloud_cover),
        code: cur.weather_code,
        cloud: Number(cur.cloud_cover) || 0,
        precip: Number(cur.precipitation) || 0,
        wind: Number(cur.wind_speed_10m) || 0,
        humidity: Number(cur.relative_humidity_2m) || 0,
        day: cur.is_day === 1 ? 1 : 0,
        at: Date.now(),
        place: place.name,
      }
      wxStatus = 'live'
      writeWeatherCache(liveWeather)
      applyAtmosphere(1500)
    } catch {
      if (ownsWeather(job)) wxStatus = liveWeather.at ? 'stale' : 'error'
    } finally {
      if (ownsWeather(job)) {
        clearTimeout(job.timer)
        wxJob = undefined
        notify()
        scheduleWx()
      }
    }
  }

  // ---- brand slot lifecycle ----
  const unmountBrand = () => {
    for (const dispose of brandDisposers) {
      try {
        dispose()
      } catch {
        /* slot already gone */
      }
    }
    brandDisposers = []
  }

  const syncBrand = () => {
    const shouldMount = mode === MODE_SONG && chrome.brandSeal
    if (!shouldMount) {
      unmountBrand()
      return
    }
    announceBrandSchool(school)
    if (brandDisposers.length > 0) return
    ctx.slots.inject('sidebar.brand.mark', () =>
      brandDisposers.push(ctx.slots.register({ name: 'sidebar.brand.mark', priority: -100 }, SealMark)),
    )
    ctx.slots.inject('sidebar.brand.name', () =>
      brandDisposers.push(ctx.slots.register({ name: 'sidebar.brand.name', priority: -100 }, BrandName)),
    )
  }

  // ---- scene lifecycle ----
  const clearScene = () => {
    clearTimeout(artTimer)
    artTimer = 0
    artFade += 1
    wxTileNow = ''
    if (!scene) return
    scene.root.remove()
    scene = undefined
  }

  const clearHtmlAttrs = () => {
    const html = document.documentElement
    delete html.dataset.songSkin
    delete html.dataset.songTone
    delete html.dataset.songSchool
    delete html.dataset.songSerif
    delete html.dataset.songMounting
  }

  const unmountScene = () => {
    clearScene()
    clearHtmlAttrs()
  }

  const buildScene = () => {
    if (mode !== MODE_SONG) return
    clearScene()
    for (const stray of document.querySelectorAll(`#${SCENE_ID}`)) stray.remove()
    scene = createSongScene(school)
    document.documentElement.appendChild(scene.root)
    applyChromeAttrs()
    applyAtmosphere(0)
    const raf =
      typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16)
    raf(() => {
      if (scene && mode === MODE_SONG) scene.root.setAttribute('data-ready', '')
    })
  }

  const scheduleScene = () => {
    const token = ++pending
    if (mountedOnce !== true) {
      mountedOnce = true
      if (mode === MODE_SONG) buildScene()
      return
    }
    const raf =
      typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16)
    raf(() => {
      if (token !== pending || mode !== MODE_SONG) return
      const run = () => {
        if (token === pending && mode === MODE_SONG) buildScene()
      }
      if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 200 })
      else setTimeout(run, 120)
    })
  }

  // ---- mutual-exclusion bus ----
  const releaseActiveBus = () => {
    if (window.__DSH_ACTIVE_SKIN__ && window.__DSH_ACTIVE_SKIN__.pluginId === PLUGIN_ID) {
      try {
        delete window.__DSH_ACTIVE_SKIN__
      } catch {
        window.__DSH_ACTIVE_SKIN__ = undefined
      }
    }
  }

  const announceActiveBus = () => {
    const prev = window.__DSH_ACTIVE_SKIN__
    if (prev && prev.pluginId && prev.pluginId !== PLUGIN_ID && typeof prev.deactivate === 'function') {
      try {
        prev.deactivate()
      } catch {
        /* ignore foreign teardown error */
      }
    }
    window.__DSH_ACTIVE_SKIN__ = {
      pluginId: PLUGIN_ID,
      deactivate: () => skin.setMode(MODE_DEFAULT),
    }
    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent(BUS_EVENT, { detail: { pluginId: PLUGIN_ID } }))
    }
  }

  const onBusActivate = (event) => {
    const other = event && event.detail && event.detail.pluginId
    if (other && other !== PLUGIN_ID && mode === MODE_SONG) {
      skin.setMode(MODE_DEFAULT)
    }
  }
  window.addEventListener(BUS_EVENT, onBusActivate)

  // ---- master selection sync ----
  const applySelection = () => {
    if (mode !== MODE_SONG) {
      pending += 1
      stopWeather()
      clearTimeout(warmTimer)
      warmTimer = 0
      detachTokens()
      unmountBrand()
      untagShell()
      unmountScene()
      links.clearAll()
      syncStyles(false)
      releaseActiveBus()
      notify()
      return
    }

    announceActiveBus()
    syncStyles(true)
    attachTokens()
    syncBrand()

    const html = document.documentElement
    html.dataset.songSkin = MODE_SONG
    html.dataset.songTone = toneNow()
    html.dataset.songSchool = school
    html.dataset.songSerif = chrome.bodySerif ? 'on' : 'off'
    html.dataset.songMounting = chrome.mounting ? 'on' : 'off'

    links.preloadActive(assetFor(school, toneNow(), effectiveMood()))
    tagShellSoon()

    if (!scene) {
      scheduleScene()
    } else {
      updateColophon(scene, school)
      applyChromeAttrs()
      applyAtmosphere(0)
    }

    notify()
  }

  // ---- listeners (theme/change + visibilitychange) ----
  ctx.on('theme/change', () => {
    if (mode !== MODE_SONG) return
    document.documentElement.dataset.songTone = toneNow()
    links.preloadActive(assetFor(school, toneNow(), effectiveMood()))
    applyAtmosphere(450)
    notify()
  })

  const onVisibilityChange = () => {
    if (scene) scene.root.dataset.paused = document.hidden ? '1' : '0'
    if (document.hidden !== true && mode === MODE_SONG && atmosphere.mode === 'live') {
      refreshWeather(false)
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange)

  // ---- public skin facade ----
  const skin = {
    state() {
      const mood = effectiveMood()
      return {
        mode,
        school,
        tone: toneNow(),
        motion,
        chrome: { ...chrome },
        atmosphere: {
          mode: atmosphere.mode,
          mood,
          manualMood: atmosphere.manualMood,
          moodLabel: MOOD_LABEL[mood] || MOOD_LABEL[MOOD_CLEAR],
          city: atmosphere.city || '',
          place: liveWeather.place || defaultPlace().name,
          status: atmosphere.mode === 'live' ? wxStatus : 'manual',
          at: liveWeather.at,
        },
        conflict: detectForeignSkin(),
      }
    },
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    setMode(next) {
      if (next !== MODE_SONG && next !== MODE_DEFAULT) return
      if (next === mode) return
      mode = next
      writeMode(mode)
      applySelection()
      if (mode === MODE_SONG && atmosphere.mode === 'live') {
        refreshWeather(false)
      }
    },
    setSchool(nextId) {
      if (SCHOOL_IDS.indexOf(nextId) < 0 || nextId === school) return
      school = nextId
      writeSchool(school)
      announceBrandSchool(school)
      if (mode === MODE_SONG) {
        document.documentElement.dataset.songSchool = school
        if (scene) updateColophon(scene, school)
        links.preloadActive(assetFor(school, toneNow(), effectiveMood()))
        applyAtmosphere(900)
      }
      notify()
    },
    setMotion(on) {
      motion = Boolean(on)
      writeMotion(motion)
      applyChromeAttrs()
      notify()
    },
    setChrome(keyOrPatch, on) {
      if (keyOrPatch && typeof keyOrPatch === 'object') {
        let changed = false
        let brandChanged = false
        const nextChrome = { ...chrome }
        for (const k of Object.keys(DEFAULT_CHROME)) {
          if (k in keyOrPatch) {
            const val = Boolean(keyOrPatch[k])
            if (nextChrome[k] !== val) {
              nextChrome[k] = val
              changed = true
              if (k === 'brandSeal') brandChanged = true
            }
          }
        }
        if (!changed) return
        chrome = nextChrome
        writeChrome(chrome)
        applyChromeAttrs()
        if (brandChanged) syncBrand()
        notify()
        return
      }
      if (!Object.prototype.hasOwnProperty.call(DEFAULT_CHROME, keyOrPatch)) return
      const next = Boolean(on)
      if (chrome[keyOrPatch] === next) return
      chrome = { ...chrome, [keyOrPatch]: next }
      writeChrome(chrome)
      applyChromeAttrs()
      if (keyOrPatch === 'brandSeal') syncBrand()
      notify()
    },
    setAtmosphere(patch) {
      if (!patch || typeof patch !== 'object') return
      if (typeof patch.city === 'string') skin.setCity(patch.city)
      if (patch.mode === 'live') {
        skin.setAtmosphereMode('live')
      } else if (patch.mood && MOOD_LIST.indexOf(patch.mood) >= 0) {
        skin.setManualMood(patch.mood)
      } else if (patch.mode === 'manual') {
        skin.setAtmosphereMode('manual')
      }
    },
    setAtmosphereMode(nextMode) {
      const normalized = nextMode === 'live' ? 'live' : 'manual'
      if (atmosphere.mode === normalized) return
      atmosphere = {
        ...atmosphere,
        mode: normalized,
        mood: normalized === 'manual' ? atmosphere.manualMood : liveWeather.mood,
      }
      writeAtmosphere(atmosphere)
      if (normalized === 'live') {
        wxStatus = liveWeather.at ? 'stale' : 'idle'
        if (mode === MODE_SONG) {
          applyAtmosphere(1500)
          refreshWeather(true)
        }
      } else {
        stopWeather()
        wxStatus = 'manual'
        if (mode === MODE_SONG) {
          links.preloadActive(assetFor(school, toneNow(), effectiveMood()))
          applyAtmosphere(1500)
        }
      }
      notify()
    },
    setManualMood(mood) {
      if (MOOD_LIST.indexOf(mood) < 0) return
      stopWeather()
      wxStatus = 'manual'
      atmosphere = { ...atmosphere, mode: 'manual', mood, manualMood: mood }
      writeAtmosphere(atmosphere)
      if (mode === MODE_SONG) {
        links.preloadActive(assetFor(school, toneNow(), mood))
        applyAtmosphere(1500)
      }
      notify()
    },
    setCity(city) {
      const next = typeof city === 'string' ? city.trim() : ''
      atmosphere = { ...atmosphere, city: next }
      writeAtmosphere(atmosphere)
      if (mode === MODE_SONG && atmosphere.mode === 'live') {
        refreshWeather(true)
      }
      notify()
    },
    refreshWeather() {
      if (mode === MODE_SONG && atmosphere.mode === 'live') refreshWeather(true)
    },
    prefetchSchool(targetSchool) {
      if (mode !== MODE_SONG || SCHOOL_IDS.indexOf(targetSchool) < 0 || targetSchool === school) return
      links.prefetchWarm(assetFor(targetSchool, toneNow(), effectiveMood()))
    },
  }

  // Register permanent settings row in 设置 → 通用
  ctx.slots.inject('settings.general.item', () =>
    ctx.slots.register(
      { name: 'settings.general.item', id: 'song-landscape', order: 6, label: '宋画皮肤' },
      (props) => React.createElement(SongSettingsRow, { ...props, skin }),
    ),
  )

  // Initial synchronous activation (or clean dormant state)
  applySelection()

  // Deferred 4s idle opposite-tone prefetch (skipped on saveData or dormant)
  warmTimer = setTimeout(() => {
    const runWarm = () => {
      if (mode !== MODE_SONG || lite()) return
      const otherTone = toneNow() === TONE_DARK ? TONE_LIGHT : TONE_DARK
      links.prefetchWarm(assetFor(school, otherTone, effectiveMood()))
    }
    if (typeof requestIdleCallback === 'function') requestIdleCallback(runWarm, { timeout: 4000 })
    else runWarm()
  }, 4000)

  // Deferred 1.5s live weather fetch ONLY when mode === 'song' && atmosphere.mode === 'live'
  if (mode === MODE_SONG && atmosphere.mode === 'live') {
    wxBootTimer = setTimeout(() => {
      wxBootTimer = 0
      refreshWeather(false)
    }, 1500)
  }

  // Preview/QA helpers attached on module.exports.__art
  const setMood = (mood) => {
    if (mood === null || mood === undefined) {
      const wasForced = forcedMood !== null
      forcedMood = null
      if (mode === MODE_SONG) applyAtmosphere(0)
      if (wasForced && weatherEnabled()) refreshWeather(false)
      notify()
      return
    }
    if (MOOD_LIST.indexOf(mood) < 0) return
    forcedMood = mood
    stopWeather()
    if (mode === MODE_SONG) {
      links.preloadActive(assetFor(school, toneNow(), mood))
      applyAtmosphere(0)
    }
    notify()
  }

  if (module.exports.__art) {
    module.exports.__art.skin = skin
    module.exports.__art.setMood = setMood
  }

  // Full zero-residual teardown on fiber unload
  ctx.effect(() => () => {
    disposed = true
    pending += 1
    stopWeather()
    clearTimeout(warmTimer)
    clearTimeout(artTimer)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener(BUS_EVENT, onBusActivate)
    releaseActiveBus()
    unmountBrand()
    untagShell()
    unmountScene()
    detachTokens()
    links.clearAll()
    removeStyleTag(SKIN_STYLE_NAME)
    removeStyleTag(SETTINGS_STYLE_NAME)
    listeners.clear()
    brandListeners.clear()
  }, `${PLUGIN_ID}: teardown`)
}

module.exports.apply = apply
module.exports.inject = inject
module.exports.__art = {
  PALETTE,
  tokens,
  tokenPairs,
  SCHOOLS,
  SCHOOL_IDS,
  MOOD_ASSETS,
  MOOD_LIST,
  MODE_SONG,
  MODE_DEFAULT,
  ART_VERSION,
  ASSET_HASHES,
  art,
}
