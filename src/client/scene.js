/* ------------------------------------------------------------------ *
 * 3. Scene Layer (#dsh-song-scene), Decode-Gated Cross-Fade & Preload
 * ------------------------------------------------------------------ */

function elDiv(className, text) {
  const el = document.createElement('div')
  el.className = className
  if (text !== undefined) el.textContent = text
  return el
}

/**
 * Construct `#dsh-song-scene` mounted on `<html>` (z-index: -1).
 * Contains dual art buffers, dual mist gradients, precipitation layers,
 * vignette, subtle 宣和装裱 frame, and dynamic per-school vertical colophon.
 */
function createSongScene(schoolId) {
  const root = document.createElement('div')
  root.id = SCENE_ID
  root.dataset.skin = MODE_SONG
  root.dataset.school = schoolId
  root.setAttribute('aria-hidden', 'true')

  const wrap = elDiv('song-art-wrap')
  const artFront = elDiv('song-art')
  artFront.dataset.role = 'a'
  artFront.dataset.active = '1'
  const artBack = elDiv('song-art')
  artBack.dataset.role = 'b'
  artBack.dataset.active = '0'
  wrap.append(artFront, artBack)

  const mistFar = elDiv('song-mist song-mist--far')
  const mistNear = elDiv('song-mist song-mist--near')

  const wx = elDiv('song-wx')
  wx.dataset.kind = 'rain'
  const wxFar = elDiv('song-wx__layer')
  wxFar.dataset.depth = 'far'
  const wxNear = elDiv('song-wx__layer')
  wxNear.dataset.depth = 'near'
  wx.append(wxFar, wxNear)

  const vignette = elDiv('song-vignette')
  const mount = elDiv('song-mount')

  const colophon = elDiv('song-colophon')
  const verse = document.createElement('span')
  verse.className = 'song-colophon__verse'
  const seal = document.createElement('span')
  seal.className = 'song-colophon__seal'
  colophon.append(verse, seal)

  root.append(wrap, mistFar, mistNear, wx, vignette, mount, colophon)

  const handle = {
    root,
    art: { front: artFront, back: artBack },
    wx,
    wxLayers: [wxFar, wxNear],
    colophon: { root: colophon, verse, seal },
  }
  updateColophon(handle, schoolId)
  return handle
}

function updateColophon(sceneHandle, schoolId) {
  if (!sceneHandle || !sceneHandle.colophon) return
  const info = SCHOOLS[schoolId] || SCHOOLS[DEFAULT_SCHOOL]
  sceneHandle.root.dataset.school = info.id
  sceneHandle.colophon.verse.textContent = info.colophon
  sceneHandle.colophon.seal.textContent = info.seal
}

/**
 * Decode an image off-thread before cross-fading so transitions never flash.
 * Always resolves (even on error or 4s timeout) so the UI never deadlocks.
 */
function decodeImageUrl(url, timeoutMs = 4000) {
  return new Promise((resolve) => {
    if (typeof Image !== 'function') {
      resolve()
      return
    }
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(done, timeoutMs)
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(done, done)
      } else {
        done()
      }
    }
    img.onerror = done
    img.src = url
    if (img.complete && typeof img.decode === 'function') {
      img.decode().then(done, done)
    }
  })
}

/** Recycled single <link rel="preload" | "prefetch"> manager (zero <head> bloat). */
function createLinkManager() {
  const prefetched = new Set()

  const setLink = (kind, rel, url) => {
    if (!url) return
    const selector = `link[data-plugin="${PLUGIN_ID}"][data-song-link="${kind}"]`
    let link = document.head.querySelector(selector)
    if (link && link.getAttribute('href') === url && link.rel === rel) return
    if (!link) {
      link = document.createElement('link')
      link.dataset.plugin = PLUGIN_ID
      link.dataset.songLink = kind
      document.head.appendChild(link)
    }
    link.rel = rel
    link.as = 'image'
    link.href = url
  }

  return {
    preloadActive(url) {
      if (!url) return
      prefetched.add(url)
      setLink('active', 'preload', url)
    },
    prefetchWarm(url) {
      if (!url || prefetched.has(url)) return
      if (navigator.connection && navigator.connection.saveData === true) return
      prefetched.add(url)
      setLink('warm', 'prefetch', url)
    },
    clearAll() {
      for (const link of document.head.querySelectorAll(`link[data-plugin="${PLUGIN_ID}"]`)) {
        link.remove()
      }
      prefetched.clear()
    },
  }
}
