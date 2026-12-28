import { describe, expect, it } from 'vitest'
import { beforeSend, isPrivatePage, scrubText } from './analytics'

const event = (properties: Record<string, unknown>) => ({ uuid: 'u', event: '$pageview', properties }) as never

describe('analytics', () => {
  it('measures nothing on pages opened with a secret link', () => {
    for (const path of ['/t/abc', '/t/abc/c/1/des', '/screen/abc', '/screen-preview', '/oauth/consent']) {
      expect(isPrivatePage(path), path).toBe(true)
      expect(beforeSend(event({ a: 1 }), path)).toBeNull()
    }
    for (const path of ['/', '/tools', '/terms', '/stories/1']) expect(isPrivatePage(path), path).toBe(false)
  })

  it('drops queries, hashes and link tokens wherever they appear', () => {
    expect(scrubText('https://x.test/#access_token=s3cret&type=signup')).toBe('https://x.test/')
    expect(scrubText('at https://x.test/a?code=s3cret, then')).not.toContain('s3cret')
    const sent = beforeSend(
      event({ $current_url: 'https://x.test/?code=s3cret', $referrer: 'https://x.test/t/s3cret/c/1', $pathname: '/screen/s3cret', deep: [{ url: 'https://x.test/t/s3cret' }], n: 3 }),
      '/',
    )
    expect(JSON.stringify(sent)).not.toContain('s3cret')
    expect(sent?.properties).toMatchObject({ $current_url: 'https://x.test/', n: 3 })
  })
})

it('drops URL attribution fields sent automatically by the analytics SDK', () => {
  const sent = beforeSend(event({ $referrer: 'https://example.com/private', utm_source: 'private', $session_entry_referrer: 'https://x.test/private', $session_entry_utm_term: 'private', $set_once: { $initial_utm_term: 'private' } }), '/en')
  expect(JSON.stringify(sent)).not.toContain('private')
})

it('retains the fixed discovery labels on conversion events', () => {
  const conversion = beforeSend(event({ discovery_channel: 'ai', discovery_provider: 'chatgpt', entry_page: '/en', entry_language: 'en' }), '/login')
  expect(conversion?.properties).toMatchObject({ discovery_channel: 'ai', discovery_provider: 'chatgpt', entry_page: '/en', entry_language: 'en' })
})
