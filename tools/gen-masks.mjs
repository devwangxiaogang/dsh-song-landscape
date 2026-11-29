/**
 * Generate smooth 3-band grayscale depth masks (`art/masks/<school>-depth.png`)
 * from raw Song masterplates (`refs/song/<school>-raw.png`) + school choreography priors.
 *
 * Grayscale encoding:
 *   0   = far sky / open water
 *   128 = mid mountain ridges / misty valleys
 *   255 = near foreground cliffs / pines / boats
 *
 * Usage:
 *   node tools/gen-masks.mjs                  # all 4 schools from refs/song/*-raw.png
 *   node tools/gen-masks.mjs qinglv jubei     # selected schools
 *   node tools/gen-masks.mjs --placeholders   # synthesize prior-only masks (Phase 1)
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { withBrowser } from './_cdp.mjs'
import { startServer } from './serve.mjs'
import { SCHOOLS, SCHOOL_ORDER } from '../art/schools.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MASK_DIR = resolve(ROOT, 'art/masks')
const MASK_W = 512
const MASK_H = 288

const args = process.argv.slice(2)
const placeholders = args.includes('--placeholders')
const requested = args.filter((a) => !a.startsWith('--'))
const targets = requested.length ? requested : SCHOOL_ORDER

for (const id of targets) {
  if (!SCHOOLS[id]) {
    console.error(`unknown school: ${id} (expected one of: ${SCHOOL_ORDER.join(', ')})`)
    process.exit(2)
  }
}

mkdirSync(MASK_DIR, { recursive: true })

/**
 * In-page Canvas2D depth mask generator executed inside headless Edge so any
 * PNG/JPG/WebP raw masterplate decodes natively without extra npm deps.
 */
function buildMaskExpression(school, rawUrl, usePriorOnly) {
  return `(async () => {
    const W = ${MASK_W}, H = ${MASK_H};
    const prior = ${JSON.stringify(school.maskPrior)};
    const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
    const smoothstep = (e0, e1, x) => {
      const t = clamp((x - e0) / (e1 - e0 || 1), 0, 1);
      return t * t * (3 - 2 * t);
    };

    let pixels = null;
    if (${!usePriorOnly}) {
      const img = await new Promise((ok, fail) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => ok(el);
        el.onerror = () => fail(new Error('Failed to load raw plate: ' + ${JSON.stringify(rawUrl)}));
        el.src = ${JSON.stringify(rawUrl)};
      });
      const rc = document.createElement('canvas');
      rc.width = W; rc.height = H;
      const rctx = rc.getContext('2d', { willReadFrequently: true });
      const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const sw = img.naturalWidth * scale, sh = img.naturalHeight * scale;
      rctx.drawImage(img, (W - sw) * 0.5, (H - sh) * 0.5, sw, sh);
      pixels = rctx.getImageData(0, 0, W, H).data;
    }

    const field = new Float32Array(W * H);
    for (let y = 0; y < H; y += 1) {
      const ny = y / (H - 1);
      for (let x = 0; x < W; x += 1) {
        const nx = x / (W - 1);

        // 1) Spatial choreography prior (0=sky/water, 0.5=mid, 1.0=near)
        let nearP = 0;
        for (const h of prior.nearHotspots || []) {
          const d2 = ((nx - h.cx) / h.rx) ** 2 + ((ny - h.cy) / h.ry) ** 2;
          nearP = Math.max(nearP, h.w * Math.exp(-d2 * 1.35));
        }
        let midP = 0;
        for (const h of prior.midHotspots || []) {
          const d2 = ((nx - h.cx) / h.rx) ** 2 + ((ny - h.cy) / h.ry) ** 2;
          midP = Math.max(midP, h.w * Math.exp(-d2 * 1.3));
        }
        let val = Math.max(nearP, midP * 0.56);

        // 2) Fuse actual painting ink-density + mineral chroma cues
        if (pixels) {
          const idx = (y * W + x) * 4;
          const r = pixels[idx] / 255, g = pixels[idx + 1] / 255, b = pixels[idx + 2] / 255;
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
          const chroma = maxC - minC;
          const ink = smoothstep(0.84, 0.24, lum);
          const pigment = smoothstep(0.08, 0.34, chroma);
          const vert = smoothstep(0.10, 0.92, ny);
          const imgDepth = clamp(ink * (prior.inkWeight ?? 0.45) + pigment * (prior.chromaWeight ?? 0.15), 0, 1) * (0.42 + 0.68 * vert);
          val = clamp(val * 0.52 + imgDepth * 0.68 + val * imgDepth * 0.25, 0, 1);
        }

        // Gently calm central reading corridor so distant mist reads cleanly
        const cDx = Math.abs(nx - 0.50) / 0.25;
        const cDy = Math.abs(ny - 0.44) / 0.34;
        const cDist = Math.hypot(cDx, cDy);
        const centerCalm = 1 - smoothstep(0.70, 1.25, cDist);
        val *= (1 - centerCalm * 0.38);

        field[y * W + x] = clamp(val, 0, 1);
      }
    }

    // 3) 2-pass separable box blur (radius 10) for silky-smooth atmospheric transitions
    const blur1D = (src, horizontal, rad) => {
      const dst = new Float32Array(W * H);
      if (horizontal) {
        for (let y = 0; y < H; y += 1) {
          const row = y * W;
          let sum = 0, cnt = 0;
          for (let k = 0; k <= rad && k < W; k += 1) { sum += src[row + k]; cnt += 1; }
          for (let x = 0; x < W; x += 1) {
            dst[row + x] = sum / cnt;
            const add = x + rad + 1;
            const rem = x - rad;
            if (add < W) { sum += src[row + add]; cnt += 1; }
            if (rem >= 0) { sum -= src[row + rem]; cnt -= 1; }
          }
        }
      } else {
        for (let x = 0; x < W; x += 1) {
          let sum = 0, cnt = 0;
          for (let k = 0; k <= rad && k < H; k += 1) { sum += src[k * W + x]; cnt += 1; }
          for (let y = 0; y < H; y += 1) {
            dst[y * W + x] = sum / cnt;
            const add = y + rad + 1;
            const rem = y - rad;
            if (add < H) { sum += src[add * W + x]; cnt += 1; }
            if (rem >= 0) { sum -= src[rem * W + x]; cnt -= 1; }
          }
        }
      }
      return dst;
    };

    let smooth = blur1D(blur1D(field, true, 10), false, 10);
    smooth = blur1D(blur1D(smooth, true, 7), false, 7);

    // Normalize contrast gently into [0..255] preserving 3-band hierarchy
    let maxV = 0.01;
    for (let i = 0; i < smooth.length; i += 1) if (smooth[i] > maxV) maxV = smooth[i];
    const scaleNorm = maxV > 0.45 ? 1 / maxV : 1;

    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    const octx = out.getContext('2d');
    const idata = octx.createImageData(W, H);
    let sum = 0, nearPx = 0, midPx = 0;
    for (let i = 0; i < smooth.length; i += 1) {
      const v = clamp(smooth[i] * scaleNorm, 0, 1);
      const byte = Math.round(v * 255);
      idata.data[i * 4] = byte;
      idata.data[i * 4 + 1] = byte;
      idata.data[i * 4 + 2] = byte;
      idata.data[i * 4 + 3] = 255;
      sum += v;
      if (v >= 0.65) nearPx += 1;
      else if (v >= 0.25) midPx += 1;
    }
    octx.putImageData(idata, 0, 0);
    return {
      dataUrl: out.toDataURL('image/png'),
      mean: +(sum / smooth.length).toFixed(3),
      midPct: +((midPx / smooth.length) * 100).toFixed(1),
      nearPct: +((nearPx / smooth.length) * 100).toFixed(1),
    };
  })()`
}

const srv = await startServer({ rootDir: ROOT, port: 0 })
try {
  await withBrowser({ width: MASK_W, height: MASK_H }, async (browser) => {
    await browser.navigate(`${srv.url}/art/song-stage.html`, { waitReady: false, settleMs: 60 })
    for (const id of targets) {
      const school = SCHOOLS[id]
      const rawAbs = resolve(ROOT, school.rawFile)
      const usePriorOnly = placeholders || !existsSync(rawAbs)
      if (!placeholders && !existsSync(rawAbs)) {
        throw new Error(`Missing raw masterplate: ${school.rawFile} (pass --placeholders to synthesize prior-only masks)`)
      }
      const res = await browser.evaluate(buildMaskExpression(school, `/${school.rawFile}`, usePriorOnly))
      const base64 = res.dataUrl.replace(/^data:image\/png;base64,/, '')
      const outPath = resolve(ROOT, school.maskFile)
      writeFileSync(outPath, Buffer.from(base64, 'base64'))
      console.log(
        `mask ${id.padEnd(8)} → ${school.maskFile} (${usePriorOnly ? 'prior' : 'raw+prior'}, mean=${res.mean}, mid=${res.midPct}%, near=${res.nearPct}%)`,
      )
    }
  })
} finally {
  await srv.close()
}
