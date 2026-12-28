import { expect, it } from 'vitest'
import { discoverySource } from './discovery'

it.each([
  ['https://www.google.fr/search?q=secret', '', 'search', 'google'],
  ['https://gemini.google.com/app/secret', '', 'ai', 'gemini'],
  ['https://copilot.microsoft.com', '', 'ai', 'copilot'],
  ['https://www.perplexity.ai/search/private', '', 'ai', 'perplexity'],
  ['https://claude.ai/chat/private', '', 'ai', 'claude'],
  ['', '?utm_source=chatgpt.com&code=secret', 'ai', 'chatgpt'],
  ['https://www.bing.com/', '?msclkid=secret', 'paid', 'other'],
  ['https://notchatgpt.com/', '', 'referral', 'other'],
  ['https://www.legrimoire.quest/', '', 'internal', 'grimoire'],
  ['', '?utm_source=secret', 'direct_or_unknown', 'other'],
])('classifies %s with %s using fixed values', (referrer, search, channel, provider) => {
  expect(discoverySource(referrer, search)).toEqual({ channel, provider })
})
