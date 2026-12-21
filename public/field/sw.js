// Scope is /field/ only. Never cache the app, authenticated responses, an
// invitation URL or a request other than one of these fixed same-origin files.
const version = 'grimoire-field-shell-2'
const files = ['index.html', 'desk.js', 'vault.js', 'paper.css'].map(
  (name) => new URL(name, self.registration.scope).href,
)
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      await Promise.all(
        files.map(async (url) => {
          const response = await fetch(url, { cache: 'reload', credentials: 'omit', redirect: 'error' })
          const mime = response.headers.get('content-type') || ''
          if (
            !response.ok ||
            !mime.includes(url.endsWith('.js') ? 'javascript' : url.endsWith('html') ? 'text/html' : 'text/css')
          )
            throw new Error('incomplete')
          await cache.put(url, response)
        }),
      )
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('grimoire-field-shell-') && name !== version) await caches.delete(name)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  url.hash = ''
  if (event.request.method !== 'GET' || !files.includes(url.href)) return
  event.respondWith(
    caches
      .open(version)
      .then((cache) => cache.match(url.href))
      .then((hit) => hit || fetch(event.request)),
  )
})
