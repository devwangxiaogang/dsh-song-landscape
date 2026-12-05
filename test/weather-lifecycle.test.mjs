import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const client = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
const store = 'dsh-song-landscape'
const key = store + ':weather'
const cityResult = (name) => ({ results: [{ name, latitude: 1, longitude: 2 }] })
const weatherResult = { current: { weather_code: 0 } }
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve() }

function fixture(mode = "live") {
  const values = new Map([[store + ':atmosphere', JSON.stringify({ mode, city: 'Test City' })]])
  const localStorage = { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) }
  const element = () => ({
    dataset: {}, hasAttribute: () => false, style: { setProperty() {} }, append() {}, appendChild() {},
    querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {},
  })
  const document = {
    ...element(), head: element(), documentElement: element(), createElement: element,
    addEventListener() {}, removeEventListener() {},
  }
  const timers = new Map()
  let now = 0
  let id = 0
  function advance(ms) {
    const end = now + ms
    while (true) {
      const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
      if (!next) break
      timers.delete(next[0])
      now = next[1].at
      next[1].fn()
    }
    now = end
  }
  const requests = []
  // Deliberately ignore abort here so post-await ownership checks are tested too.
  const fetch = (url, opts) => new Promise((resolve) => {
    requests.push({
      url: new URL(url), signal: opts.signal,
      respond: (body) => resolve({ ok: true, json: async () => body }),
    })
  })
  let plugin
  const window = { addEventListener() {}, removeEventListener() {}, localStorage, __ModuleLoader__: { load({ factory }) { plugin = factory(() => ({})) } } }
  vm.runInNewContext(client, {
    window, localStorage, document, navigator: {}, AbortController, fetch,
    setTimeout(fn, delay) { const n = ++id; timers.set(n, { at: now + delay, fn }); return n },
    clearTimeout(n) { timers.delete(n) },
  })
  const effects = []
  plugin.apply({
    theme: { getTheme: () => ({ active: { colorScheme: 'light' } }), overrideTokens: () => () => {} },
    slots: { inject: (_, fn) => fn(), register: () => () => {} },
    effect: (fn) => effects.push(fn()), on() {},
  })
  return {
    skin: plugin.__art.skin, requests, advance, values,
    unload: () => { for (const fn of effects.reverse()) fn() },
  }
}

test('switching off during city lookup aborts it and never starts a forecast or caches the city', async () => {
  const f = fixture()
  f.advance(1500)
  assert.equal(f.requests.length, 1)
  const city = f.requests[0]
  assert.equal(city.url.hostname, 'geocoding-api.open-meteo.com')
  f.skin.setAtmosphereMode('manual')
  city.respond(cityResult('Late City'))
  await flush()
  assert.equal(f.requests.length, 1)
  assert.equal(city.signal?.aborted, true)
  assert.equal(f.values.has(key + ':places'), false)
  assert.equal(f.skin.state().atmosphere.status, 'manual')
  f.advance(800000)
  assert.equal(f.requests.length, 1)
})

test('switching off during forecast ignores a late response; reopening uses a fresh request', async () => {
  const f = fixture()
  f.advance(1500)
  f.requests[0].respond(cityResult('Test City'))
  await flush()
  assert.equal(f.requests[1].signal, f.requests[0].signal)
  assert.equal(f.requests[1].url.hostname, 'api.open-meteo.com')
  f.skin.setAtmosphereMode('manual')
  assert.equal(f.requests[1].signal?.aborted, true)
  f.skin.setAtmosphereMode('live')
  await flush()
  assert.equal(f.requests.length, 3)
  f.requests[1].respond(weatherResult)
  await flush()
  assert.equal(f.values.has(key + ':cache'), false)
  f.requests[2].respond(weatherResult)
  await flush()
  assert.equal(f.skin.state().atmosphere.status, 'live')
  assert.equal(JSON.parse(f.values.get(key + ':cache')).place, 'Test City')
})

test('timed-out city lookup cannot start a forecast and a retry can start', async () => {
  const f = fixture()
  f.advance(1500)
  const old = f.requests[0]
  f.advance(9000)
  assert.equal(old.signal?.aborted, true)
  assert.equal(f.skin.state().atmosphere.status, 'error')
  old.respond(cityResult('Late City'))
  await flush()
  assert.equal(f.requests.length, 1)
  assert.equal(f.values.has(key + ':places'), false)
  f.advance(90000)
  assert.equal(f.requests.length, 2)
})

test('unloading before delayed startup never contacts weather', () => {
  const f = fixture()
  f.unload()
  f.advance(800000)
  assert.equal(f.requests.length, 0)
})

for (const trigger of ['unload', 'switch skin', 'change city']) {
  test(trigger + ' invalidates an outstanding lookup', async () => {
    const f = fixture()
    f.advance(1500)
    const old = f.requests[0]
    if (trigger === 'unload') f.unload()
    if (trigger === 'switch skin') f.skin.setMode('default')
    if (trigger === 'change city') f.skin.setCity('New City')
    assert.equal(old.signal?.aborted, true)
    old.respond(cityResult('Late City'))
    await flush()
    assert.equal(f.values.has(key + ':places'), false)
    f.advance(90000)
    assert.equal(f.requests.length, trigger === 'change city' ? 2 : 1)
    assert.ok(f.requests.every(({ url }) => url.hostname === 'geocoding-api.open-meteo.com'))
  })
}

test('turning weather off while the city response body is pending ignores that body', async () => {
  const f = fixture()
  f.advance(1500)
  const city = f.requests[0]
  let finishBody
  const body = new Promise((resolve) => { finishBody = resolve })
  city.respond(body)
  await flush()
  f.skin.setAtmosphereMode('manual')
  finishBody(cityResult('Late City'))
  await flush()
  assert.equal(city.signal?.aborted, true)
  assert.equal(f.values.has(key + ':places'), false)
  assert.equal(f.requests.length, 1)
})


test('default manual mode never requests weather', () => {
  const f = fixture('manual')
  f.advance(800000)
  assert.equal(f.requests.length, 0)
})
