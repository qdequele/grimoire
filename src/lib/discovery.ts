// Fixed labels only. Never send the referring URL, search query, arbitrary campaign
// values or a private route as a dimension of a public visit.
const AI = {
  chatgpt: ['chatgpt.com', 'chat.openai.com'],
  perplexity: ['perplexity.ai'],
  claude: ['claude.ai'],
  gemini: ['gemini.google.com'],
  copilot: ['copilot.microsoft.com'],
  mistral: ['chat.mistral.ai'],
  grok: ['grok.com'],
}
const SEARCH = {
  google: ['google.com', 'google.fr', 'google.co.uk', 'google.ca', 'google.be', 'google.ch'],
  bing: ['bing.com'],
  duckduckgo: ['duckduckgo.com'],
  yahoo: ['search.yahoo.com'],
  brave: ['search.brave.com'],
  ecosia: ['ecosia.org'],
  qwant: ['qwant.com'],
}

export function discoverySource(referrer: string, search: string) {
  let host = ''
  try {
    host = new URL(referrer).hostname
  } catch {
    // Referrers can be absent, especially from apps.
  }
  const params = new URLSearchParams(search)
  const source = params.get('utm_source')?.toLowerCase()
  const matches = (domains: string[]) => domains.some((domain) => host === domain || host.endsWith('.' + domain))
  if (matches(['legrimoire.quest'])) return { channel: 'internal', provider: 'grimoire' }
  if (params.has('gclid') || params.has('msclkid') || /^(cpc|ppc|paid|paid_search)$/i.test(params.get('utm_medium') ?? '')) {
    return { channel: 'paid', provider: 'other' }
  }
  for (const [provider, domains] of Object.entries(AI)) {
    if (matches(domains) || source === provider || (source && domains.includes(source))) return { channel: 'ai', provider }
  }
  for (const [provider, domains] of Object.entries(SEARCH)) {
    if (matches(domains)) return { channel: 'search', provider }
  }
  return { channel: host ? 'referral' : 'direct_or_unknown', provider: 'other' }
}
