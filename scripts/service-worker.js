// CACHE and URLS are generated from the production build in precache.mjs.
async function fill() {
  const cache = await caches.open(CACHE)
  await cache.addAll(URLS.map((path) => new Request(path, { cache: 'reload' })))
}
self.addEventListener('install', (event) => event.waitUntil(fill()))
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      const existing = await caches.keys()
      await Promise.all(
        existing
          .filter((name) => name.startsWith('knightfall-') && name !== CACHE)
          .map((name) => caches.delete(name)),
      )
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== location.origin || event.request.method !== 'GET') return
  const path = url.pathname
  if (!URLS.includes(path)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const response = await cache.match(path, { ignoreVary: true })
      if (response) return response
      const online = await fetch(path)
      if (online.ok) await cache.put(path, online.clone())
      return online
    })(),
  )
})
self.addEventListener('message', (event) => {
  if (event.data !== 'verify') return
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE)
        const paths = new Set((await cache.keys()).map((r) => new URL(r.url).pathname))
        if (URLS.some((path) => !paths.has(path))) await fill()
        event.ports[0].postMessage(true)
      } catch {
        event.ports[0].postMessage(false)
      }
    })(),
  )
})
