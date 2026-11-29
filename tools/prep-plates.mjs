import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { SCHOOL_ORDER, SCHOOLS } from '../art/schools.mjs'
import { withBrowser } from './_cdp.mjs'
import { startServer } from './serve.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const schools = process.argv.length > 2 ? process.argv.slice(2) : SCHOOL_ORDER
if (schools.some(id => !SCHOOL_ORDER.includes(id))) throw new Error('Unknown school')
mkdirSync(resolve(root, 'refs/song'), { recursive: true })
const server = await startServer({ rootDir: root })
try {
  await withBrowser({}, async browser => {
    await browser.navigate(server.url + '/art/plate-prep.html', { readyExpr: 'typeof window.preparePlate === "function"', waitReady: true })
    for (const id of schools) {
      const png = await browser.evaluate('window.preparePlate(' + JSON.stringify(id) + ')')
      writeFileSync(resolve(root, SCHOOLS[id].rawFile), Buffer.from(png, 'base64'))
      console.log(id, SCHOOLS[id].rawFile)
    }
  })
} finally {
  await server.close()
}
