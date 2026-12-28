#!/usr/bin/env node
// After `vite build`: writes static HTML for every public page (dist/<path>/index.html), with its
// own title, description, canonical address, language alternates and schema.org data, plus
// dist/sitemap.xml and dist/robots.txt. The pages are rendered by src/tools/prerender.tsx, built
// here for Node (vite SSR build into node_modules/.prerender, thrown away after).
//
//   node scripts/prerender.mjs          (pnpm build runs it)
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'

const root = path.resolve(import.meta.dirname, '..')
const dist = path.join(root, 'dist')
const out = path.join(root, 'node_modules/.prerender')

await build({
  root,
  logLevel: 'warn',
  build: {
    ssr: 'src/tools/prerender.tsx',
    outDir: out,
    emptyOutDir: true,
    copyPublicDir: false,
    // A string replaces the app's { main, play } inputs.
    rolldownOptions: { input: 'src/tools/prerender.tsx', output: { entryFileNames: 'prerender.mjs' } },
  },
})

const { render, publicPages, SITE, headTags } = await import(pathToFileURL(path.join(out, 'prerender.mjs')).href)
let template = await readFile(path.join(dist, 'index.html'), 'utf8')

const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
// Public verification codes only. No account credentials go in the site.
for (const [name, token] of [['google-site-verification', process.env.GOOGLE_SITE_VERIFICATION], ['msvalidate.01', process.env.BING_SITE_VERIFICATION]]) {
  if (token) template = template.replace('</head>', () => `<meta name="${name}" content="${escape(token)}">\n  </head>`)
}

function replaceOnce(html, pattern, value, what) {
  const found = typeof pattern === 'string' ? html.includes(pattern) : pattern.test(html)
  if (!found) throw new Error(`prerender: ${what} not found in dist/index.html`)
  return html.replace(pattern, () => value)
}

function pageHtml(page, body) {
  const title = `${page.title} · Grimoire`
  const head = headTags(page).map(({ tag, attrs, text }) => {
    const attributes = Object.entries(attrs).map(([k, v]) => `${k}="${escape(v)}"`).join(' ')
    return `<${tag} data-public-head ${attributes}>` + (tag === 'script' ? text + '</script>' : '')
  }).join('\n    ')

  let html = template
  html = replaceOnce(html, /<html lang="[^"]*"/, `<html lang="${page.lang}"`, '<html lang>')
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${escape(title)}</title>`, '<title>')
  html = replaceOnce(html, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${escape(page.description)}" />`, 'meta description')
  html = replaceOnce(html, '</head>', head + '\n  </head>', 'head')
  html = replaceOnce(html, '<div id="root"></div>', `<div id="root">${body}</div>`, '<div id="root">')
  return html
}

// Vercel's catch-all must never serve the indexable homepage for a private URL.
await writeFile(path.join(dist, 'app-shell.html'), template.replace('</head>', '<meta name="robots" content="noindex"></head>'))
const pages = publicPages()
for (const page of pages) {
  const body = await render(page.path)
  if (!body.includes('<h1')) throw new Error(`prerender: ${page.path} rendered no <h1>`)
  const file = path.join(dist, page.path, 'index.html')
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, pageHtml(page, body))
}

const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
  ...pages.map((p) => {
    const links = p.alternate
      ? [p, { lang: p.alternate.lang, path: p.alternate.path }].map((a) => `\n    <xhtml:link rel="alternate" hreflang="${a.lang}" href="${SITE}${a.path}" />`).join('')
      : ''
    return `  <url><loc>${SITE}${p.path}</loc>${links}${links && '\n  '}</url>`
  }),
  '</urlset>',
  '',
].join('\n')
await writeFile(path.join(dist, 'sitemap.xml'), sitemap)

// The app's private screens (a keeper's account, links shared at the table) have nothing to index.
await writeFile(
  path.join(dist, 'robots.txt'),
  [
    'User-agent: *',
    'Allow: /',
    'Disallow: /mcp',
    'Disallow: /admin/',
    'Disallow: /first-game',
    'Disallow: /atelier',
    'Disallow: /marketplace',
    'Disallow: /resources',
    'Disallow: /campaigns',
    'Disallow: /write',
    'Disallow: /prepare',
    'Disallow: /import',
    'Disallow: /games/',
    'Disallow: /t/',
    'Disallow: /screen/',
    'Disallow: /screen-preview',
    'Disallow: /oauth/',
    'Disallow: /characters',
    'Disallow: /settings',
    'Disallow: /stories',
    'Disallow: /login',
    'Disallow: /play.html',
    '',
    `Sitemap: ${SITE}/sitemap.xml`,
    '',
  ].join('\n'),
)

await rm(out, { recursive: true, force: true })
console.log(`prerender: ${pages.length} pages, sitemap.xml, robots.txt`)
