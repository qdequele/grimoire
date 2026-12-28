// Run after the build, or pass --live after deploying. No browser or JS execution.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const live = process.argv.includes('--live')
const site = 'https://www.legrimoire.quest'
const agents = ['Googlebot', 'bingbot', 'OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot']

async function read(path, agent = agents[0]) {
  if (!live) return readFile('dist' + (path.includes('.') ? path : path === '/' ? '/index.html' : path + '/index.html'), 'utf8')
  const response = await fetch(site + path, { headers: { 'User-Agent': agent }, signal: AbortSignal.timeout(15000) })
  assert.equal(response.status, 200, agent + ' ' + path)
  assert.doesNotMatch(response.headers.get('x-robots-tag') ?? '', /noindex/i)
  return response.text()
}

const robots = await read('/robots.txt')
// Grimoire publishes one shared group. A bot-specific group would override the exclusions.
assert.deepEqual(robots.match(/^User-agent:.*/gmi), ['User-agent: *'])
assert.ok(robots.includes('Sitemap: ' + site + '/sitemap.xml'))
const blocked = [...robots.matchAll(/^Disallow: (.+)$/gm)].map((m) => m[1])
const excluded = (path) => blocked.some((prefix) => path.startsWith(prefix))
for (const path of ['/t/token', '/screen/token', '/games/id', '/login', '/characters', '/resources/maps', '/oauth/consent']) {
  assert.ok(excluded(path), 'Missing exclusion for ' + path)
}
const sitemap = await read('/sitemap.xml')
const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => {
  const { pathname } = new URL(url)
  assert.equal(url, site + pathname)
  assert.ok(!excluded(pathname), 'Blocked sitemap URL ' + url)
  return pathname
})
assert.equal(new Set(paths).size, paths.length)
for (const path of ['/', '/en', '/outils', '/tools', '/free-scenarios', '/scenarios']) assert.ok(paths.includes(path), path)

function check(path, html) {
  assert.ok(html.includes('rel="canonical" href="' + site + path + '"'), 'Canonical missing for ' + path)
  assert.equal(html.match(/<h1[ >]/g)?.length, 1, path)
  assert.doesNotMatch(html, /name="robots"[^>]+noindex/i)
  assert.match(html, /<title>[^<]+ · Grimoire<\/title>/)
  assert.match(html, /name="description" content="[^"]{50,}"/)
  if (path !== '/' && path !== '/en') return
  const lang = path === '/' ? 'fr' : 'en'
  assert.ok(html.includes('<html lang="' + lang + '"'))
  assert.ok(html.includes('hreflang="fr" href="' + site + '/"'))
  assert.ok(html.includes('hreflang="en" href="' + site + '/en"'))
  assert.ok(html.includes('hreflang="x-default" href="' + site + '/"'))
  assert.ok(html.includes('property="og:image" content="' + site + '/landing/keeper-' + lang + '.webp"'))
  const graph = JSON.parse(html.match(/<script[^>]+type="application\/ld\+json">([^<]+)<\/script>/)?.[1] ?? '{}')['@graph']
  for (const type of ['Organization', 'WebSite', 'SoftwareApplication']) assert.ok(graph?.some((node) => node['@type'] === type), type)
}

for (const path of paths) check(path, await read(path))
if (live) {
  for (const agent of agents.slice(1)) {
    for (const path of ['/', '/en']) check(path, await read(path, agent))
  }
} else {
  const shell = await read('/app-shell.html')
  assert.match(shell, /name="robots" content="noindex"/)
  assert.doesNotMatch(shell, /rel="canonical"|application\/ld\+json|<h1/)
}
console.log('Discovery checks passed for', paths.length, live ? 'live pages and ' + agents.length + ' user agents' : 'static pages and the private shell')
