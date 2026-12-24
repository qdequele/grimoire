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
    expect(sent?.properties).toMatchObject({ $current_url: 'https://x.test/', $referrer: 'https://x.test/t/…/c/1', n: 3 })
  })
})
