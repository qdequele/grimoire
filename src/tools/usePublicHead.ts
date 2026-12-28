import { useLang } from '@/settings/lang'
import { publicView } from '@/lib/analytics'
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { HOME, publicPage, SITE, type PublicPage } from './pages'

type Tag = { tag: 'link' | 'meta' | 'script'; attrs: Record<string, string>; text?: string }

// One source for build-time HTML and client navigation between public pages.
export function headTags(page: PublicPage): Tag[] {
  const url = SITE + page.path
  const alternate = page.alternate
  const tags: Tag[] = [{ tag: 'link', attrs: { rel: 'canonical', href: url } }]
  if (alternate) {
    for (const [lang, path] of [[page.lang, page.path], [alternate.lang, alternate.path], ['x-default', page.lang === 'fr' ? page.path : alternate.path]]) {
      tags.push({ tag: 'link', attrs: { rel: 'alternate', hreflang: lang, href: SITE + path } })
    }
  }
  const home = page.path === HOME[page.lang]
  const og: Record<string, string> = {
    type: 'website', url, site_name: 'Grimoire', locale: page.lang === 'fr' ? 'fr_FR' : 'en_GB',
    title: page.title + ' · Grimoire', description: page.description,
  }
  if (home) {
    og.image = SITE + '/landing/keeper-' + page.lang + '.webp'
    og['image:width'] = '1440'
    og['image:height'] = '820'
    og['image:alt'] = page.lang === 'fr' ? 'Écran du gardien de Grimoire' : 'Grimoire Keeper screen'
  }
  for (const [key, content] of Object.entries(og)) tags.push({ tag: 'meta', attrs: { property: 'og:' + key, content } })
  tags.push({ tag: 'meta', attrs: { name: 'twitter:card', content: home ? 'summary_large_image' : 'summary' } })
  if (page.jsonLd) tags.push({ tag: 'script', attrs: { type: 'application/ld+json' }, text: JSON.stringify(page.jsonLd).replaceAll('<', '\\u003c') })
  return tags
}

export function usePublicHead() {
  const last = useRef<string | null>(null)
  const { pathname } = useLocation()
  useEffect(() => {
    const page = publicPage(pathname)
    if (!page) return
    if (last.current !== page.path) {
      publicView(page.path, page.lang)
      last.current = page.path
    }
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    const noindex = document.head.querySelector('meta[name="robots"][content="noindex"]')
    noindex?.remove()
    document.documentElement.lang = page.lang
    document.title = page.title + ' · Grimoire'
    if (meta) meta.content = page.description
    const nodes = headTags(page).map(({ tag, attrs, text }) => {
      const node = document.createElement(tag)
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
      if (text) node.textContent = text
      document.head.append(node)
      return node
    })
    return () => {
      if (noindex) document.head.append(noindex)
      nodes.forEach((node) => node.remove())
      document.documentElement.lang = useLang.getState().lang
      document.title = 'Grimoire'
      if (meta) meta.content = ''
    }
  }, [pathname])
}
