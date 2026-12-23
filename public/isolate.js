// The xiangqi engine needs shared memory, which browsers allow only on pages sent with these
// headers. GitHub Pages cannot set them, so this worker adds them. It stores nothing.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const { request } = e
  if (new URL(request.url).origin !== self.location.origin) return
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return
  e.respondWith(fetch(request).then((r) => {
    if (r.status === 0 || r.status === 304) return r
    const headers = new Headers(r.headers)
    headers.set('Cross-Origin-Opener-Policy', 'same-origin')
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp')
    headers.set('Cross-Origin-Resource-Policy', 'same-origin')
    return new Response([101, 204, 205].includes(r.status) ? null : r.body, { status: r.status, statusText: r.statusText, headers })
  }))
})
