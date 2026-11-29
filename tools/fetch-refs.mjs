/**
 * Reproducible CC0 1.0 Song Dynasty painting masterplate fetcher.
 *
 * Checks each selected museum record and its open-access flag, fetches the
 * chosen photograph to refs/song/originals/ and records its dimensions and
 * SHA-256 in art/provenance.json. Optional candidate discovery uses a separate
 * cache under refs/song/candidates/ and does not change the production list.
 *
 * Windows metadata requests use Invoke-WebRequest. Original-image transfers
 * use the system curl executable with validated ranges.
 *
 * Usage:
 *   node tools/fetch-refs.mjs              # fetch all 4 schools
 *   node tools/fetch-refs.mjs qinglv jubei # fetch selected schools
 *   node tools/fetch-refs.mjs --force      # re-download selected originals
 *   node tools/fetch-refs.mjs --candidates # refresh the optional discovery cache
 */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CAND_DIR = resolve(ROOT, 'refs/song/candidates')
const PROV_PATH = resolve(CAND_DIR, 'provenance.json')

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const MET_OBJ_API = 'https://collectionapi.metmuseum.org/public/collection/v1/objects'
const CMA_API = 'https://openaccess-api.clevelandart.org/api/artworks/'

const CONCURRENCY = 4
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

/** Curated CC0 1.0 Song Dynasty landscape targets per school. */
const TARGETS = {
  qinglv: [
    {
      source: 'met',
      objectId: 40056,
      expectedAccession: '1989.363.8',
      note: 'Retreats in the Spring Hills (宋·佚名《春山隐居图》卷)',
      maxAdditional: 4,
    },
  ],
  jubei: [
    {
      source: 'met',
      objectId: 39915,
      expectedAccession: '1973.120.1',
      note: 'Summer Mountains (北宋·屈鼎（传）《夏山图》卷)',
      maxAdditional: 4,
    },
    {
      source: 'cma',
      accessionQuery: '1953.126',
      note: 'Streams and Mountains without End (《溪山无尽图》卷)',
      maxAdditional: 3,
    },
  ],
  bianjiao: [
    {
      source: 'met',
      objectId: 39668,
      expectedAccession: '1981.276',
      note: 'Old Trees, Level Distance (北宋·郭熙《树色平远图》卷)',
      maxAdditional: 4,
    },
    {
      source: 'met',
      objectId: 40086,
      expectedAccession: '1973.120.9',
      note: 'Ma Yuan — Scholar Viewing a Waterfall',
      maxAdditional: 2,
    },
    {
      source: 'met',
      objectId: 40087,
      expectedAccession: '1973.121.11',
      note: 'Xia Gui — Windswept Lakeshore',
      maxAdditional: 2,
    },
    {
      source: 'cma',
      accessionQuery: '1952.285',
      note: 'Ma Lin — Landscape with Flying Geese (Cleveland CC0)',
      maxAdditional: 2,
    },
    {
      source: 'cma',
      accessionQuery: '1930.188',
      note: 'Landscape with Ferry Boat, Geese and Full Moon (Cleveland CC0)',
      maxAdditional: 2,
    },
  ],
  xuejing: [
    {
      source: 'met',
      objectId: 40987,
      expectedAccession: '1984.274',
      note: 'Snowy landscape with rustic riverside retreat (南宋·刘松年（传）《溪山雪意图》卷)',
      maxAdditional: 4,
    },
  ],
}

/** Windows PowerShell WinINET-aware download helper (honors system proxy). */
function psDownloadToFile(url, outFile, timeoutSec = 45) {
  return new Promise((ok, fail) => {
    const script =
      '$ProgressPreference="SilentlyContinue"; ' +
      '[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; ' +
      'Invoke-WebRequest -UseBasicParsing -TimeoutSec ' +
      Number(timeoutSec) +
      ' -UserAgent $env:FETCH_UA -Uri $env:FETCH_URL -OutFile $env:FETCH_OUT'
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        env: { ...process.env, FETCH_URL: url, FETCH_OUT: outFile, FETCH_UA: USER_AGENT },
        timeout: (timeoutSec + 10) * 1000,
        windowsHide: true,
      },
      (err, _stdout, stderr) => {
        if (err) fail(new Error((stderr || err.message || 'powershell download failed').trim().slice(0, 260)))
        else ok()
      },
    )
  })
}

async function httpGetBuffer(url, timeoutSec = 45) {
  if (process.platform === 'win32') {
    const tmp = join(
      tmpdir(),
      `dsh-song-dl-${Date.now()}-${process.pid}-${Math.random().toString(36).slice(2, 8)}.bin`,
    )
    try {
      await psDownloadToFile(url, tmp, timeoutSec)
      return readFileSync(tmp)
    } finally {
      try {
        rmSync(tmp, { force: true })
      } catch {
        /* ignore */
      }
    }
  }
  const res = await fetch(url, {
    headers: { 'user-agent': USER_AGENT },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutSec * 1000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} (${res.statusText})`)
  return Buffer.from(await res.arrayBuffer())
}

async function fetchJson(url, retries = 1) {
  let lastErr
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const buf = await httpGetBuffer(url, 25)
      return JSON.parse(buf.toString('utf8'))
    } catch (err) {
      lastErr = err
      if (attempt === retries) break
      await sleep(700 * (attempt + 1))
    }
  }
  throw lastErr
}

async function downloadImage(url, fallbackUrl, retries = 1) {
  let lastErr
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const buffer = await httpGetBuffer(url, 45)
      return { buffer, url, note: '' }
    } catch (err) {
      lastErr = err
      if (fallbackUrl && fallbackUrl !== url) {
        try {
          const buffer = await httpGetBuffer(fallbackUrl, 45)
          return { buffer, url: fallbackUrl, note: 'fallback' }
        } catch (err2) {
          lastErr = err2
        }
      }
      if (attempt === retries) break
      await sleep(700 * (attempt + 1))
    }
  }
  throw lastErr
}

/** Parse pixel width & height from raw JPEG (SOF0/1/2/...) or PNG (IHDR) buffer. */
function parseImageDimensions(buf) {
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47 && buf.toString('ascii', 12, 16) === 'IHDR') {
    return { format: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i += 1
        continue
      }
      while (i < buf.length && buf[i] === 0xff) i += 1
      if (i >= buf.length) break
      const marker = buf[i]
      i += 1
      if (marker === 0xd9 || marker === 0xda) break
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
      if (i + 2 > buf.length) break
      const len = buf.readUInt16BE(i)
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      if (isSof && i + 7 < buf.length) {
        const height = buf.readUInt16BE(i + 3)
        const width = buf.readUInt16BE(i + 5)
        return { format: 'jpg', width, height }
      }
      i += len
    }
  }
  return { format: 'unknown', width: 0, height: 0 }
}

async function resolveMetObject(spec) {
  const obj = await fetchJson(`${MET_OBJ_API}/${spec.objectId}`)
  if (!obj || !obj.objectID) return null
  if (spec.expectedAccession && String(obj.accessionNumber || '').trim() !== spec.expectedAccession) {
    console.warn(
      `  SKIP Met ID ${spec.objectId}: expected accession ${spec.expectedAccession}, got ${obj.accessionNumber} (${obj.title})`,
    )
    return null
  }
  return obj
}

async function resolveCmaArtwork(spec) {
  const res = await fetchJson(`${CMA_API}?q=${encodeURIComponent(spec.accessionQuery)}&cc0=1&has_image=1&limit=10`)
  const items = res.data || []
  const exact = items.find((item) => String(item.accession_number || '').trim() === spec.accessionQuery)
  return exact || items.find((item) => item.share_license_status === 'CC0') || null
}

function extractVerifiedImages(source, rec, spec) {
  if (!rec) return null

  if (source === 'met') {
    if (rec.isPublicDomain !== true) {
      throw new Error(
        `LICENSE GATE REFUSED (Met): objectID=${rec.objectID} accession=${rec.accessionNumber} isPublicDomain=${rec.isPublicDomain}`,
      )
    }
    const imgs = []
    if (rec.primaryImage) {
      imgs.push({
        role: 'primary',
        url: rec.primaryImage,
        fallbackUrl: rec.primaryImageSmall || rec.primaryImage.replace('/original/', '/web-large/'),
      })
    }
    const extras = Array.isArray(rec.additionalImages) ? rec.additionalImages.slice(0, spec.maxAdditional ?? 4) : []
    extras.forEach((url, i) => {
      if (url) {
        imgs.push({
          role: `detail-${i + 1}`,
          url,
          fallbackUrl: url.includes('/original/') ? url.replace('/original/', '/web-large/') : url,
        })
      }
    })
    return {
      museum: 'The Metropolitan Museum of Art',
      objectId: String(rec.objectID),
      accessionNumber: rec.accessionNumber || '',
      title: rec.title || '',
      artist: rec.artistDisplayName || rec.culture || 'Unidentified artist',
      date: rec.objectDate || '',
      medium: rec.medium || '',
      dimensions: rec.dimensions || '',
      objectURL: rec.objectURL || `https://www.metmuseum.org/art/collection/search/${rec.objectID}`,
      license: 'CC0 1.0',
      licenseVerified: true,
      licenseEvidence: 'Met Open Access API isPublicDomain === true',
      images: imgs,
    }
  }

  if (source === 'cma') {
    if (rec.share_license_status !== 'CC0') {
      throw new Error(
        `LICENSE GATE REFUSED (Cleveland): id=${rec.id} accession=${rec.accession_number} share_license_status=${rec.share_license_status}`,
      )
    }
    const imgs = []
    const primaryUrl = rec.images?.print?.url || rec.images?.web?.url
    const fallbackUrl = rec.images?.web?.url || primaryUrl
    if (primaryUrl) imgs.push({ role: 'primary', url: primaryUrl, fallbackUrl })
    const alts = Array.isArray(rec.alternate_images) ? rec.alternate_images.slice(0, spec.maxAdditional ?? 3) : []
    alts.forEach((alt, i) => {
      const u = alt?.print?.url || alt?.web?.url
      const fb = alt?.web?.url || u
      if (u) imgs.push({ role: `detail-${i + 1}`, url: u, fallbackUrl: fb })
    })
    const artist = (rec.creators || []).map((c) => c.description).filter(Boolean).join('; ') || 'Unidentified artist'
    return {
      museum: 'The Cleveland Museum of Art',
      objectId: String(rec.id),
      accessionNumber: rec.accession_number || '',
      title: rec.title || '',
      artist,
      date: rec.creation_date || '',
      medium: rec.technique || '',
      dimensions: rec.measurements || '',
      objectURL: rec.url || `https://www.clevelandart.org/art/${rec.accession_number}`,
      license: 'CC0 1.0',
      licenseVerified: true,
      licenseEvidence: 'Cleveland Open Access API share_license_status === "CC0"',
      images: imgs,
    }
  }

  throw new Error(`Unknown source: ${source}`)
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length)
  let next = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const idx = next
      next += 1
      results[idx] = await worker(items[idx], idx)
    }
  })
  const settled = await Promise.allSettled(runners)
  const failure = settled.find(result => result.status === 'rejected')
  if (failure) throw failure.reason
  return results
}

// Curated image identities stay stable even if the museum reorders additional views.
const winners = {
  qinglv: { source: 'met', id: 40056, accession: '1989.363.8', image: 'DP144253.jpg', zh: '别苑春山图' },
  jubei: { source: 'met', id: 39915, accession: '1973.120.1', image: 'DP-19401-002.jpg', zh: '夏山图' },
  bianjiao: { source: 'cma', id: 129861, accession: '1952.285', zh: '春郊回雁图' },
  xuejing: { source: 'met', id: 40987, accession: '1984.274', image: 'DP152435.jpg', zh: '溪山雪意图' },
}

const execFileAsync = promisify(execFile)

// Some museum CDNs serve originals slowly over a single connection. Validate
// each HTTP byte range before assembling it, including the remote entity size.
async function fetchOriginal(url) {
  if (process.platform !== 'win32') return httpGetBuffer(url, 600)
  const temp = mkdtempSync(join(tmpdir(), 'dsh-song-ranges-'))
  async function range(first, last, validator) {
    const path = join(temp, String(first) + '-' + last)
    const args = ['-fLsS', '--retry', '1', '--max-time', '240', '-A', USER_AGENT,
      '-H', 'Accept-Encoding: identity', '--range', first + '-' + last, '-D', path + '.headers', '-o', path]
    if (validator) args.push('-H', 'If-Range: ' + validator)
    await execFileAsync('curl.exe', [...args, url], { windowsHide: true })
    const headers = readFileSync(path + '.headers', 'utf8')
    const content = readFileSync(path)
    const match = headers.match(/content-range: *bytes (\d+)-(\d+)\/(\d+)/i)
    if (!match && first === 0 && last === 0 && content.length > 1) return { content }
    if (!match || +match[1] !== first || +match[2] !== last || content.length !== last - first + 1) {
      throw new Error('Incomplete byte range for ' + url)
    }
    return { content, total: +match[3], validator: headers.match(/^etag:\s*(.+)$/im)?.[1].trim() }
  }
  try {
    const first = await range(0, 0)
    if (!first.total) return first.content
    const blockSize = 128 * 1024
    const offsets = Array.from({ length: Math.ceil(first.total / blockSize) }, (_, i) => i * blockSize)
    const parts = await runPool(offsets, 8, async start => {
      const part = await range(start, Math.min(start + blockSize, first.total) - 1, first.validator)
      if (part.total !== first.total) throw new Error('Image changed during download: ' + url)
      return part.content
    })
    return Buffer.concat(parts)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

async function fetchWinner(school) {
  const spec = winners[school]
  const isMet = spec.source === 'met'
  const api = isMet ? MET_OBJ_API + '/' + spec.id : CMA_API + spec.id
  const response = await fetchJson(api)
  const rec = isMet ? response : response.data
  const { images, ...meta } = extractVerifiedImages(spec.source, rec, { maxAdditional: 40 })
  if (meta.objectId !== String(spec.id) || meta.accessionNumber !== spec.accession) {
    throw new Error('Museum identity mismatch for ' + school)
  }
  const asset = isMet ? images.find(item => new URL(item.url).pathname.endsWith('/' + spec.image)) : images[0]
  if (!asset) throw new Error('Selected image missing for ' + school)
  const originalFile = 'refs/song/originals/' + school + '.jpg'
  const path = resolve(ROOT, originalFile)
  const old = lockedProvenance.schools?.[school]
  let buffer
  if (!force && old?.imageUrl === asset.url && existsSync(path)) {
    const local = readFileSync(path)
    if (createHash('sha256').update(local).digest('hex') === old.sha256) buffer = local
  }
  if (!force && !buffer && school === 'jubei') {
    const candidate = join(CAND_DIR, 'jubei-03.jpg')
    if (existsSync(candidate)) {
      const local = readFileSync(candidate)
      if (createHash('sha256').update(local).digest('hex') === '1febe9c8f2fc35a818f42a0b8716ecefe86d94ec7b54c369fd21fc3d30fe5f58') buffer = local
    }
  }
  if (!buffer) buffer = await fetchOriginal(asset.url)
  const dims = parseImageDimensions(buffer)
  if (dims.format !== 'jpg' || dims.width < 1200 || buffer.readUInt16BE(buffer.length - 2) !== 0xffd9) throw new Error('Invalid master photo for ' + school)
  const sha256 = createHash('sha256').update(buffer).digest('hex')
  if (old?.imageUrl === asset.url && old.sha256 !== sha256) throw new Error('Museum image changed for ' + school + '; review the crop before replacing the source')
  writeFileSync(path, buffer)
  console.log(school, dims.width + 'x' + dims.height, sha256.slice(0, 12))
  return { school, ...meta, artist: isMet && rec.artistPrefix ? [rec.artistPrefix.split('|')[0].trim(), meta.artist.split('|')[0].trim()].join(' ') : meta.artist,
    titleZh: spec.zh, api, imageUrl: asset.url, originalFile, ...dims, bytes: buffer.length, sha256 }
}

const cliArgs = process.argv.slice(2)
const force = cliArgs.includes('--force')
const requested = cliArgs.filter((a) => !a.startsWith('--'))
const schools = requested.length ? requested : Object.keys(TARGETS)

for (const s of schools) {
  if (!TARGETS[s]) {
    console.error(`Unknown school: ${s} (expected one of: ${Object.keys(TARGETS).join(', ')})`)
    process.exit(2)
  }
}

const lockedPath = resolve(ROOT, 'art/provenance.json')
const prev = existsSync(lockedPath) ? JSON.parse(readFileSync(lockedPath, 'utf8')) : {}
const lockedProvenance = prev.schemaVersion === 2 ? prev : { schemaVersion: 2, schools: {} }
if (!cliArgs.includes('--candidates')) {
  mkdirSync(resolve(ROOT, 'refs/song/originals'), { recursive: true })
  const records = await Promise.all(schools.map(fetchWinner))
  for (const record of records) lockedProvenance.schools[record.school] = record
  writeFileSync(lockedPath, JSON.stringify(lockedProvenance, null, 2) + '\n')
} else {
  await discoverCandidates()
}

async function discoverCandidates() {
  mkdirSync(CAND_DIR, { recursive: true })
  mkdirSync(dirname(PROV_PATH), { recursive: true })

  let provenance = {
    schemaVersion: 1,
    licensePolicy: 'CC0 1.0 Universal (Public Domain Dedication) — programmatically verified before download',
    fetchedAt: '',
    schools: {},
  }
  if (existsSync(PROV_PATH)) {
    try {
      const prev = JSON.parse(readFileSync(PROV_PATH, 'utf8'))
      if (prev && prev.schools) provenance = prev
    } catch {
      /* overwrite corrupt file */
    }
  }

  const existingByFile = new Map()
  for (const entry of Object.values(provenance.schools)) {
    for (const c of entry?.candidates || []) {
      if (c.candidateFile) existingByFile.set(c.candidateFile, c)
    }
  }

  console.log('=== Step 1: Resolving & CC0-verifying museum records ===')
  const targetSpecs = []
  for (const school of schools) {
    for (const spec of TARGETS[school]) targetSpecs.push({ school, spec })
  }

  const resolved = await runPool(targetSpecs, 4, async ({ school, spec }) => {
    try {
      const rec = spec.source === 'met' ? await resolveMetObject(spec) : await resolveCmaArtwork(spec)
      if (!rec) {
        console.error(`  WARN no matching CC0 record: [${school}] ${spec.source} ${spec.note}`)
        return null
      }
      const meta = extractVerifiedImages(spec.source, rec, spec)
      console.log(
        `  VERIFIED CC0 [${school}] ${meta.museum} ${meta.accessionNumber} (ID ${meta.objectId}) — ${meta.title} (${meta.images.length} images)`,
      )
      return { school, meta }
    } catch (err) {
      console.error(`  WARN lookup failed [${school}] (${spec.source} ${spec.note}): ${err.message}`)
      return null
    }
  })

  const allJobs = []
  const schoolCounters = Object.fromEntries(schools.map((s) => [s, 0]))
  for (const item of resolved) {
    if (!item) continue
    for (const imgSpec of item.meta.images) {
      schoolCounters[item.school] += 1
      const nn = String(schoolCounters[item.school]).padStart(2, '0')
      allJobs.push({
        school: item.school,
        relPath: `refs/song/candidates/${item.school}-${nn}.jpg`,
        meta: item.meta,
        imgSpec,
      })
    }
  }

  console.log(`\n=== Step 2: Downloading ${allJobs.length} CC0 images (concurrency=${CONCURRENCY}) ===`)
  const downloaded = await runPool(allJobs, CONCURRENCY, async (job) => {
    const absPath = resolve(ROOT, job.relPath)
    const cached = existingByFile.get(job.relPath)
    let buf
    let finalUrl = job.imgSpec.url
    let note = ''

    if (
      !force &&
      cached &&
      (cached.imageUrl === job.imgSpec.url || cached.imageUrl === job.imgSpec.fallbackUrl) &&
      existsSync(absPath)
    ) {
      buf = readFileSync(absPath)
      finalUrl = cached.imageUrl
      note = 'cached'
    } else {
      try {
        const dl = await downloadImage(job.imgSpec.url, job.imgSpec.fallbackUrl, 1)
        buf = dl.buffer
        finalUrl = dl.url
        note = dl.note
        writeFileSync(absPath, buf)
      } catch (err) {
        console.error(`  WARN failed ${job.relPath}: ${err.message}`)
        return null
      }
    }

    const dims = parseImageDimensions(buf)
    const sha256 = createHash('sha256').update(buf).digest('hex')
    const aspect = dims.height > 0 ? +(dims.width / dims.height).toFixed(3) : 0

    const record = {
      school: job.school,
      candidateFile: job.relPath,
      museum: job.meta.museum,
      objectId: job.meta.objectId,
      accessionNumber: job.meta.accessionNumber,
      title: job.meta.title,
      artist: job.meta.artist,
      date: job.meta.date,
      medium: job.meta.medium,
      dimensions: job.meta.dimensions,
      objectURL: job.meta.objectURL,
      license: job.meta.license,
      licenseVerified: job.meta.licenseVerified,
      licenseEvidence: job.meta.licenseEvidence,
      imageRole: job.imgSpec.role,
      imageUrl: finalUrl,
      format: dims.format,
      width: dims.width,
      height: dims.height,
      aspect,
      bytes: buf.length,
      kb: +(buf.length / 1024).toFixed(1),
      sha256,
    }
    console.log(
      `  saved ${job.relPath.padEnd(36)} ${String(dims.width + 'x' + dims.height).padEnd(11)} ar=${String(aspect).padEnd(5)} ${String(record.kb + ' KB').padStart(9)}  [${job.imgSpec.role}] ${note}`,
    )
    return record
  })

  for (const school of schools) {
    const list = downloaded.filter((r) => r && r.school === school)
    provenance.schools[school] = {
      school,
      candidateCount: list.length,
      candidates: list,
    }
  }

  provenance.fetchedAt = new Date().toISOString()
  writeFileSync(PROV_PATH, `${JSON.stringify(provenance, null, 2)}\n`, 'utf8')
  console.log(`\nWrote ${PROV_PATH} (${downloaded.filter(Boolean).length}/${allJobs.length} images saved)`)
}
