#!/usr/bin/env node
/**
 * Static contract & integration verifier for `dsh-song-landscape`.
 *
 *   node tools/verify.mjs                # full static + asset + profile-link check
 *   node tools/verify.mjs --skip-assets  # Phase 1 mode: warn cleanly if WebPs not yet baked
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import vm from 'node:vm'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const skipAssets = process.argv.includes('--skip-assets')

const SCHOOLS = ['qinglv', 'jubei', 'bianjiao', 'xuejing']
const MOODS = ['clear', 'cloud', 'wet', 'snow']
const TONES = ['light', 'dark']
const MAX_WEBP_BYTES = 120 * 1024

let failures = 0
let warnings = 0

function pass(msg) {
  console.log(`  PASS  ${msg}`)
}
function warn(msg) {
  warnings += 1
  console.warn(`  WARN  ${msg}`)
}
function fail(msg) {
  failures += 1
  console.error(`  FAIL  ${msg}`)
}
function assert(cond, msg) {
  if (cond) pass(msg)
  else fail(msg)
}

console.log('=== dsh-song-landscape static & contract verification ===')

// 1. package.json contract
const pkgPath = join(root, 'package.json')
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
assert(pkg.name === 'dsh-song-landscape', 'package.json name === "dsh-song-landscape"')
assert(pkg.type === 'module' && pkg.main === 'lib/index.js', 'package.json type=module, main=lib/index.js')
assert(!pkg.dependencies || Object.keys(pkg.dependencies).length === 0, 'package.json has zero runtime dependencies')
assert(!pkg.scripts?.postinstall, 'package.json has no postinstall script (allowBuilds-safe)')
assert(Boolean(pkg.engines?.node) && !('dsh' in (pkg.engines || {})), 'package.json defines engines.node and omits engines.dsh')
assert(
  pkg.exports?.['.'] === './lib/index.js' &&
    pkg.exports?.['./client'] === './lib/client.js' &&
    pkg.exports?.['./cordis.patch.yml'] === './cordis.patch.yml' &&
    pkg.exports?.['./package.json'] === './package.json' &&
    pkg.exports?.['./assets/*'] === './lib/assets/*',
  'package.json exports match DSH web plugin contract',
)
assert(
  pkg.dsh?.bundle?.patch === './cordis.patch.yml' &&
    pkg.dsh?.client?.platform === 'web' &&
    pkg.dsh?.client?.immediately === true,
  'package.json dsh.bundle.patch & dsh.client.{platform,immediately} set',
)

// 2. cordis.patch.yml contract
const patchSrc = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
const patchNoComments = patchSrc
  .replace(/\r\n/g, '\n')
  .split('\n')
  .map((line) => line.replace(/#.*$/, ''))
  .join('\n')
assert(!patchNoComments.includes('!!js'), 'cordis.patch.yml contains zero !!js expressions')
assert(
  /-\s*insert:\s*\n\s*-\s*id:\s*dsh-song-landscape\s*\n\s*name:\s*dsh-song-landscape/.test(patchNoComments),
  'cordis.patch.yml inserts single dsh-song-landscape row',
)

// 3. lib/index.js zero-import Cordis stub
const hostSrc = readFileSync(join(root, 'lib', 'index.js'), 'utf8')
assert(!/^\s*import\s+/m.test(hostSrc), 'lib/index.js has zero imports (host-decoupled)')
const hostMod = await import(pathToFileURL(join(root, 'lib', 'index.js')).href)
assert(
  hostMod.name === 'dsh-song-landscape' &&
    Array.isArray(hostMod.inject) &&
    hostMod.inject.length === 0 &&
    typeof hostMod.apply === 'function',
  'lib/index.js exports valid Cordis stub { name, inject: [], apply }',
)

// 4. build-client.mjs --check
try {
  execFileSync(process.execPath, [join(root, 'tools', 'build-client.mjs'), '--check'], {
    stdio: 'pipe',
    encoding: 'utf8',
  })
  pass('build-client.mjs --check passed (lib/client.js matches src/client/*)')
} catch (err) {
  fail(`build-client.mjs --check failed: ${(err.stderr || err.message || '').trim()}`)
}

// 5. Static duplicate token key check in src/client/palettes.js
const palettesSrc = readFileSync(join(root, 'src', 'client', 'palettes.js'), 'utf8')
const tokensFnMatch = palettesSrc.match(/function tokens\(p\) \{([\s\S]*?)\n\}/)
if (!tokensFnMatch) {
  fail('Could not locate function tokens(p) in src/client/palettes.js')
} else {
  const seenKeys = new Set()
  const dupKeys = []
  for (const line of tokensFnMatch[1].split('\n')) {
    const m = line.match(/'(--[^']+)'\s*:/)
    if (!m) continue
    if (seenKeys.has(m[1])) dupKeys.push(m[1])
    seenKeys.add(m[1])
  }
  assert(dupKeys.length === 0, `src/client/palettes.js has 0 duplicate token keys (found ${dupKeys.length})`)
  const dswKeys = [...seenKeys].filter((k) => k.startsWith('--dsw-'))
  const songKeys = [...seenKeys].filter((k) => k.startsWith('--song-'))
  assert(dswKeys.length === 162, `src/client/palettes.js defines exactly 162 unique --dsw-* tokens (found ${dswKeys.length})`)
  assert(songKeys.length === 5, `src/client/palettes.js defines 5 --song-* shell vars (found ${songKeys.length})`)
}

// 6. Runtime evaluation of lib/client.js via mock __ModuleLoader__
const clientSrc = readFileSync(join(root, 'lib', 'client.js'), 'utf8')
let loadedDef = null
const sandbox = {
  window: {
    __ModuleLoader__: {
      load(def) {
        loadedDef = def
      },
    },
  },
  console,
}
vm.runInNewContext(clientSrc, sandbox, { filename: 'lib/client.js' })
assert(loadedDef && loadedDef.id === 'dsh-song-landscape', 'lib/client.js registers id="dsh-song-landscape" on __ModuleLoader__')

if (loadedDef && typeof loadedDef.factory === 'function') {
  const mockReact = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    useEffect: () => {},
  }
  const mod = loadedDef.factory((dep) => {
    if (dep === 'react') return mockReact
    throw new Error(`unexpected require: ${dep}`)
  })
  assert(typeof mod.apply === 'function', 'client bundle exports apply()')
  assert(
    Array.isArray(mod.inject) && mod.inject.length === 2 && mod.inject[0] === 'theme' && mod.inject[1] === 'slots',
    'client bundle exports inject: ["theme", "slots"]',
  )
  const artMeta = mod.__art
  assert(Boolean(artMeta), 'client bundle exports __art inspection handle')
  assert(artMeta.ART_VERSION === pkg.version, `ART_VERSION (${artMeta.ART_VERSION}) === package.json version (${pkg.version})`)

  const dayTokens = artMeta.tokens(artMeta.PALETTE.songDay)
  const nightTokens = artMeta.tokens(artMeta.PALETTE.songNight)
  const pairs = artMeta.tokenPairs()
  const dayDsw = Object.keys(dayTokens).filter((k) => k.startsWith('--dsw-'))
  const nightDsw = Object.keys(nightTokens).filter((k) => k.startsWith('--dsw-'))
  const pairDsw = Object.keys(pairs).filter((k) => k.startsWith('--dsw-'))
  assert(
    dayDsw.length === 162 && nightDsw.length === 162 && pairDsw.length === 162,
    `runtime tokens() & tokenPairs() expose 162 unique --dsw-* tokens (day=${dayDsw.length}, night=${nightDsw.length}, pairs=${pairDsw.length})`,
  )

  // Verify critical required tokens & dual-accent split
  const critical = [
    '--dsw-alias-brand-primary-new-colorprimary-new-color',
    '--dsw-menu-surface-fill',
    '--dsw-menu-backdrop-filter',
    '--dsw-specific-menu',
    '--dsw-alias-menu-group-header-fill',
    '--dsw-specific-sidebar-nav-item-active-accent',
  ]
  const missingCritical = critical.filter((k) => !(k in pairs))
  assert(missingCritical.length === 0, `all critical DSH anti-leak/typo tokens present (${critical.length}/${critical.length})`)
  assert(
    dayTokens['--dsw-alias-brand-primary'] === '#2B5B6C' &&
      nightTokens['--dsw-alias-brand-primary'] === '#66AABB' &&
      dayTokens['--dsw-alias-state-error-primary'] === '#A63429' &&
      nightTokens['--dsw-alias-state-error-primary'] === '#DA6A56',
    'dual-accent split verified (azurite brand / cinnabar error)',
  )

  // Verify all 32 MOOD_ASSETS URLs carry ?v= cache-buster
  let urlOk = 0
  for (const s of SCHOOLS) {
    for (const m of MOODS) {
      for (const t of TONES) {
        const u = artMeta.MOOD_ASSETS?.[s]?.[m]?.[t]
        if (typeof u === 'string' && u.startsWith('/plugins/dsh-song-landscape/assets/song-') && u.includes('?v=')) {
          urlOk += 1
        }
      }
    }
  }
  assert(urlOk === 32, `MOOD_ASSETS exposes 32 cache-busted asset URLs (${urlOk}/32)`)
}

// 7. 32 WebP assets check
const assetsDir = join(root, 'lib', 'assets')
const manifestPath = join(root, 'art', 'bake-manifest.json')
const bakeManifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null
const staleAssets = []
const missingAssets = []
const oversizedAssets = []
const invalidWebp = []
let presentAssets = 0

for (const s of SCHOOLS) {
  for (const m of MOODS) {
    for (const t of TONES) {
      const file = `song-${s}-${m}-${t}.webp`
      const full = join(assetsDir, file)
      if (!existsSync(full)) {
        missingAssets.push(file)
        continue
      }
      presentAssets += 1
      const size = statSync(full).size
      if (size === 0 || size > MAX_WEBP_BYTES) {
        oversizedAssets.push(`${file} (${(size / 1024).toFixed(1)} KB)`)
      }
      const bytes = readFileSync(full)
      const entry = bakeManifest?.assets?.[file]
      if (!skipAssets && (entry?.placeholder !== false || entry?.metrics?.placeholder !== false ||
          entry?.hash !== createHash('sha256').update(bytes).digest('hex').slice(0, 8))) {
        staleAssets.push(file)
      }
      const head = bytes.subarray(0, 12)
      const isWebp =
        head.length >= 12 &&
        head.subarray(0, 4).toString('ascii') === 'RIFF' &&
        head.subarray(8, 12).toString('ascii') === 'WEBP'
      if (!isWebp) invalidWebp.push(file)
    }
  }
}

if (missingAssets.length === 0) {
  pass('all 32 lib/assets/song-*.webp files exist')
} else if (skipAssets) {
  warn(`${missingAssets.length}/32 lib/assets/song-*.webp missing (--skip-assets active for Phase 1)`)
} else {
  fail(`${missingAssets.length}/32 lib/assets/song-*.webp missing (first: ${missingAssets.slice(0, 4).join(', ')})`)
}
if (presentAssets > 0) {
  if (!skipAssets) assert(staleAssets.length === 0, `production assets match non-placeholder bake records (${staleAssets.join(', ') || 'all ok'})`)
  assert(oversizedAssets.length === 0, `present WebPs within <= 120 KB budget (${oversizedAssets.join(', ') || 'all ok'})`)
  assert(invalidWebp.length === 0, `present WebPs have valid RIFF/WEBP headers (${invalidWebp.join(', ') || 'all ok'})`)
}

// 8. Temp-dir profile-link.mjs install / status / uninstall roundtrip test
const tempProfile = mkdtempSync(join(tmpdir(), 'dsh-song-profile-test-'))
try {
  const tempManifest = join(tempProfile, 'package.json')
  const initialManifest = {
    name: 'dsh-profile-test',
    private: true,
    dependencies: { 'dsh-ink-landscape': 'link:D:/fake/dsh-ink-landscape' },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'dsh-ink-landscape'] } },
  }
  writeFileSync(tempManifest, `${JSON.stringify(initialManifest, null, 2)}\n`, 'utf8')
  const linkScript = join(root, 'tools', 'profile-link.mjs')

  // Dry-run install must not touch manifest or create junction
  const dryOut = execFileSync(
    process.execPath,
    [linkScript, 'install', '--profile-dir', tempProfile, '--dry-run'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  )
  const afterDry = JSON.parse(readFileSync(tempManifest, 'utf8'))
  assert(
    dryOut.includes('[dry-run]') && !afterDry.dependencies['dsh-song-landscape'],
    'profile-link.mjs install --dry-run leaves temp profile untouched',
  )

  // Real install into temp dir (detects dsh-ink-landscape conflict).
  // Windows sandbox blocks NTFS junction creation (EPERM / Access is denied);
  // fall back to --no-link manifest roundtrip with a clear warning if so.
  let junctionBlocked = false
  try {
    execFileSync(process.execPath, [linkScript, 'install', '--profile-dir', tempProfile], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (err) {
    const out = `${err.stdout || ''}\n${err.stderr || ''}\n${err.message || ''}`
    if (/Access is denied|EPERM|NewItemCreateIOError/i.test(out)) {
      junctionBlocked = true
      warn('Windows sandbox blocks NTFS junction creation (EPERM); verifying profile-link manifest roundtrip with --no-link')
      writeFileSync(tempManifest, `${JSON.stringify(initialManifest, null, 2)}\n`, 'utf8')
      execFileSync(process.execPath, [linkScript, 'install', '--profile-dir', tempProfile, '--no-link'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } else {
      throw err
    }
  }
  const extraLinkFlags = junctionBlocked ? ['--no-link'] : []
  const afterInstall = JSON.parse(readFileSync(tempManifest, 'utf8'))
  const linkedPkg = join(tempProfile, 'node_modules', 'dsh-song-landscape', 'package.json')
  assert(
    Boolean(afterInstall.dependencies['dsh-song-landscape']) &&
      afterInstall.dsh.profile.bundles.includes('dsh-song-landscape') &&
      (junctionBlocked || existsSync(linkedPkg)),
    junctionBlocked
      ? 'profile-link.mjs install wires dependency and bundle in temp profile (--no-link)'
      : 'profile-link.mjs install wires dependency, bundle, and junction in temp profile',
  )

  // Status reports listed + coexistence warning (+ linked when junctions allowed)
  const statusOut = execFileSync(
    process.execPath,
    [linkScript, 'status', '--profile-dir', tempProfile],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  )
  assert(
    statusOut.includes('listed') && (junctionBlocked || statusOut.includes('linked')) && statusOut.includes('WARNING'),
    'profile-link.mjs status reports listed + dsh-ink-landscape coexistence warning',
  )

  // Exclusive install removes dsh-ink-landscape from bundles
  execFileSync(process.execPath, [linkScript, 'install', '--profile-dir', tempProfile, '--exclusive', ...extraLinkFlags], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const afterExclusive = JSON.parse(readFileSync(tempManifest, 'utf8'))
  assert(
    afterExclusive.dsh.profile.bundles.includes('dsh-song-landscape') &&
      !afterExclusive.dsh.profile.bundles.includes('dsh-ink-landscape'),
    'profile-link.mjs install --exclusive removes competing skin from bundles',
  )

  // Uninstall reverses all changes cleanly
  execFileSync(process.execPath, [linkScript, 'uninstall', '--profile-dir', tempProfile, ...extraLinkFlags], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const afterUninstall = JSON.parse(readFileSync(tempManifest, 'utf8'))
  assert(
    !afterUninstall.dependencies['dsh-song-landscape'] &&
      !afterUninstall.dsh.profile.bundles.includes('dsh-song-landscape') &&
      !existsSync(join(tempProfile, 'node_modules', 'dsh-song-landscape')),
    'profile-link.mjs uninstall cleanly removes dependency, bundle, and junction',
  )
} catch (err) {
  fail(`profile-link.mjs temp roundtrip failed: ${err.message}`)
} finally {
  try {
    rmSync(tempProfile, { recursive: true, force: true })
  } catch {
    /* best effort cleanup */
  }
}

console.log(`\nSummary: ${failures} failure(s), ${warnings} warning(s)`)
process.exit(failures > 0 ? 1 : 0)
