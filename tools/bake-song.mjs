/**
 * Stage B Song Painting Asset Baker.
 *
 * Renders `art/song-stage.html` at 2048×1152 inside ONE persistent headless Edge
 * CDP session backed by an in-process ephemeral HTTP server (`127.0.0.1:0`),
 * enforces the <= 120 KB WebP size budget via automatic quality stepping
 * (q=78 → 74 → 70 → 66), writes `art/bake-manifest.json` with SHA-256 hashes,
 * and invokes `tools/build-client.mjs` (if present) to stamp hashes into `lib/client.js`.
 *
 * Usage:
 *   node tools/bake-song.mjs all                  # all 32 WebPs from refs/song/*-raw.png
 *   node tools/bake-song.mjs --placeholders       # all 32 valid Phase-1 placeholder WebPs
 *   node tools/bake-song.mjs qinglv               # 8 WebPs for one school
 *   node tools/bake-song.mjs qinglv:snow:light    # single variant
 *   node tools/bake-song.mjs all --no-build       # skip running build-client.mjs
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { withBrowser } from './_cdp.mjs'
import { startServer } from './serve.mjs'
import {
  ASSET_SPEC,
  MOOD_ORDER,
  SCHOOLS,
  SCHOOL_ORDER,
  TONE_ORDER,
  allAssetTriples,
  assetFileName,
} from '../art/schools.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ASSETS_DIR = resolve(ROOT, 'lib/assets')
const MANIFEST_PATH = resolve(ROOT, 'art/bake-manifest.json')
const BUILD_CLIENT = resolve(ROOT, 'tools/build-client.mjs')

const rawArgs = process.argv.slice(2)
const isPlaceholder = rawArgs.includes('--placeholders')
const noBuild = rawArgs.includes('--no-build')
const positional = rawArgs.filter((a) => !a.startsWith('--'))
const targetArg = positional[0] ?? 'all'

function expandTargets(spec) {
  if (spec === 'all') return allAssetTriples()
  if (SCHOOL_ORDER.includes(spec)) {
    const out = []
    for (const mood of MOOD_ORDER) {
      for (const tone of TONE_ORDER) {
        out.push({ school: spec, mood, tone, file: assetFileName(spec, mood, tone) })
      }
    }
    return out
  }
  if (spec.includes(':')) {
    const [school, mood, tone] = spec.split(':')
    if (!SCHOOL_ORDER.includes(school)) throw new Error(`Unknown school: ${school}`)
    if (!MOOD_ORDER.includes(mood)) throw new Error(`Unknown mood: ${mood}`)
    if (!TONE_ORDER.includes(tone)) throw new Error(`Unknown tone: ${tone}`)
    return [{ school, mood, tone, file: assetFileName(school, mood, tone) }]
  }
  throw new Error(`Unknown bake target: ${spec} (use all | <school> | <school>:<mood>:<tone>)`)
}

const jobs = expandTargets(targetArg)

if (!isPlaceholder) {
  const neededSchools = [...new Set(jobs.map((j) => j.school))]
  const missing = neededSchools.filter((id) => !existsSync(resolve(ROOT, SCHOOLS[id].rawFile)))
  if (missing.length > 0) {
    console.error(
      `Missing raw masterplates for: ${missing.join(', ')}\n` +
        `Expected files under refs/song/<school>-raw.png (or pass --placeholders for Phase 1).`,
    )
    process.exit(1)
  }
}

mkdirSync(ASSETS_DIR, { recursive: true })
mkdirSync(dirname(MANIFEST_PATH), { recursive: true })

// Load existing manifest so single-school / single-variant bakes preserve untouched entries.
let manifest = { version: 1, placeholder: isPlaceholder, generatedAt: '', assets: {} }
if (existsSync(MANIFEST_PATH)) {
  try {
    const prev = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
    if (prev && typeof prev === 'object' && prev.assets) manifest = prev
  } catch {
    /* overwrite corrupt manifest */
  }
}

const started = Date.now()
const srv = await startServer({ rootDir: ROOT, port: 0 })

try {
  await withBrowser({ width: ASSET_SPEC.width, height: ASSET_SPEC.height }, async (browser) => {
    for (const job of jobs) {
      const qs = new URLSearchParams({
        school: job.school,
        mood: job.mood,
        tone: job.tone,
        ...(isPlaceholder ? { placeholder: '1' } : {}),
      })
      const url = `${srv.url}/art/song-stage.html?${qs.toString()}`
      await browser.navigate(url, {
        waitReady: true,
        readyExpr: 'window.__READY__ === true',
        timeoutMs: 25000,
        settleMs: 40,
      })

      const stageMetrics = await browser.evaluate('window.__STAGE_METRICS__')

      // Capture WebP with automatic quality stepping to honor <= 115 KB target / 120 KB hard cap.
      let buf = null
      let chosenQ = ASSET_SPEC.qualitySteps[0]
      for (const q of ASSET_SPEC.qualitySteps) {
        chosenQ = q
        buf = await browser.screenshot({ format: 'webp', quality: q })
        const kb = buf.length / 1024
        if (kb <= ASSET_SPEC.targetMaxKb) break
      }

      const kb = buf.length / 1024
      if (kb > ASSET_SPEC.hardMaxKb) {
        throw new Error(
          `Asset budget exceeded for ${job.file}: ${kb.toFixed(1)} KB > ${ASSET_SPEC.hardMaxKb} KB even at q=${chosenQ}`,
        )
      }

      const outPath = resolve(ASSETS_DIR, job.file)
      writeFileSync(outPath, buf)
      const sha = createHash('sha256').update(buf).digest('hex').slice(0, 8)

      manifest.assets[job.file] = {
        school: job.school,
        mood: job.mood,
        tone: job.tone,
        bytes: buf.length,
        kb: +kb.toFixed(1),
        quality: chosenQ,
        hash: sha,
        placeholder: isPlaceholder,
        metrics: stageMetrics ?? null,
      }

      console.log(
        `baked ${job.file.padEnd(32)} ${kb.toFixed(1).padStart(5)} KB  q=${chosenQ}  #${sha}` +
          (stageMetrics
            ? `  L*=${stageMetrics.meanCompositeL} σ=${stageMetrics.sigmaL} wcag=${stageMetrics.wcagPrimaryWorst}/${stageMetrics.wcagTertiaryWorst} (p=${stageMetrics.convergePasses})`
            : ''),
      )
    }
  })
} finally {
  await srv.close()
}

const totalBytes = Object.values(manifest.assets).reduce((acc, item) => acc + (item.bytes || 0), 0)
manifest.placeholder = Object.values(manifest.assets).some((item) => item.placeholder)
manifest.generatedAt = new Date().toISOString()
manifest.totalBytes = totalBytes
manifest.totalKb = +(totalBytes / 1024).toFixed(1)
writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

console.log(
  `\nBaked ${jobs.length} asset(s) in ${((Date.now() - started) / 1000).toFixed(1)}s` +
    ` — manifest total: ${manifest.totalKb} KB (${Object.keys(manifest.assets).length} files)`,
)

// Trigger build-client.mjs to stamp manifest content hashes into lib/client.js if available.
if (!noBuild && existsSync(BUILD_CLIENT)) {
  console.log('Stamping manifest hashes via tools/build-client.mjs …')
  const res = spawnSync(process.execPath, [BUILD_CLIENT], { cwd: ROOT, stdio: 'inherit' })
  if (res.status !== 0) {
    console.error(`tools/build-client.mjs exited with status ${res.status}`)
    process.exit(res.status ?? 1)
  }
}
