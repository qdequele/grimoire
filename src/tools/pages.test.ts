import { LEGAL_PATHS } from '@/legal/paths'
import { describe, expect, it } from 'vitest'
import { publicPages, TOOL_PATHS } from './pages'
import { render } from './prerender'
import { STORY_METAS } from './scenarios/stories'

// What search engines get from the free tool pages (scripts/prerender.mjs writes them at build time).

describe('public pages', () => {
  const pages = publicPages()

  it('lists each homepage, tool, legal document and story, each at its own address', () => {
    expect(pages.length).toBe(Object.keys(TOOL_PATHS).length * 2 + STORY_METAS.length + 2 + Object.keys(LEGAL_PATHS).length * 2)
    expect(new Set(pages.map((p) => p.path)).size).toBe(pages.length)
  })

  it('gives each page a search-friendly title and description', () => {
    for (const p of pages) {
      expect(p.title.length, p.path).toBeGreaterThan(10)
      expect(`${p.title} · Grimoire`.length, p.path).toBeLessThanOrEqual(100)
      expect(p.description.length, p.path).toBeGreaterThan(50)
    }
  })

  it('pairs each tool page with its translation, both ways', () => {
    for (const p of pages.filter((x) => x.alternate)) {
      const other = pages.find((x) => x.path === p.alternate!.path)
      expect(other?.lang, p.path).toBe(p.alternate!.lang)
      expect(other?.alternate?.path, p.path).toBe(p.path)
    }
  })

  it('renders every page to static HTML with one title, in its language', async () => {
    for (const p of pages) {
      const html = await render(p.path)
      expect(html.match(/<h1[\s>]/g)?.length, p.path).toBe(1)
      expect(html, p.path).toContain(`lang="${p.lang}"`)
    }
  })
})

it('serves localized dashboard text and navigable language links without JavaScript', async () => {
  for (const [path, alternate, copy, asset] of [['/', '/en', 'Créer un compte', 'keeper-fr.webp'], ['/en', '/', 'Create an account', 'keeper-en.webp']]) {
    const html = await render(path)
    expect(html).toContain(copy)
    expect(html).toContain(asset)
    expect(html).toContain('href="' + alternate + '"')
    expect(html).not.toContain('Switch to client rendering')
  }
})
