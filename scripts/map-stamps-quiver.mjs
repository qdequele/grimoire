// Node 23+ · GATEWAY_KEY=<Meilisearch Gateway virtual key> node scripts/map-stamps-quiver.mjs tree church
// One billed trace per new PNG. Keep these review files outside the app until checked at map scale.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { sanitizeSvg } from '../supabase/functions/_shared/svg-safe.ts'

const key = process.env.GATEWAY_KEY
const ids = [...new Set(process.argv.slice(2))]
if (!key || !ids.length || ids.some(id => !/^[a-z][a-z0-9-]*$/.test(id))) {
  throw new Error('Set GATEWAY_KEY and pass stamp names from decor-review/map-stamps (without .png)')
}
async function trace(id) {
  const base = 'decor-review/map-stamps/' + id
  if (existsSync(base + '.svg')) return console.log(id, 'already traced')
  const png = readFileSync(base + '.png').toString('base64')
  const response = await fetch('https://ai-gateway.meilisearch.com/v1/images/edits', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'quiver/arrow-2.5', images: [{ image_url: 'data:image/png;base64,' + png }] }),
    signal: AbortSignal.timeout(240000),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(response.status + ' ' + result.error?.message?.slice(0, 160))
  const image = result.data?.[0]
  if (!image?.b64_json) throw new Error('Unexpected image fields: ' + Object.keys(image ?? {}))
  const raw = Buffer.from(image.b64_json, 'base64').toString('utf8')
  let svg
  try {
    svg = sanitizeSvg(raw).svg
  } catch (error) {
    // Preserve rejected output as inert text for review without paying to trace it again.
    writeFileSync(base + '.rejected.txt', raw, { flag: 'wx' })
    throw error
  }
  writeFileSync(base + '.svg', svg, { flag: 'wx' })
  console.log(id, Buffer.byteLength(svg), 'bytes')
}
async function worker() {
  while (ids.length) {
    const id = ids.shift()
    try { await trace(id) } catch (e) {
      console.error(id, e.message)
      process.exitCode = 1
    }
  }
}
await Promise.all([worker(), worker()])
