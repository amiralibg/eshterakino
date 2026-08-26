/* اشتراکینو service worker — auto-update:
   network-first for pages (a refresh always gets the new build),
   cache-first for hashed /assets/ (immutable), skipWaiting+claim so the
   new version takes over as soon as it's installed. */
const CACHE = 'eshterakino-v1'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/'])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return

  // API responses are data, not pages: never cache them. Admin analytics in
  // particular must not sit in the browser cache or be served stale offline.
  if (new URL(req.url).pathname.startsWith('/api/')) return

  // hashed build output: immutable, cache forever
  if (req.url.includes('/assets/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ??
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE).then((c) => c.put(req, copy))
            }
            return res
          }),
      ),
    )
    return
  }

  // pages & everything else: network first, cache fallback (offline)
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put(req, copy))
        }
        return res
      })
      .catch(() => caches.match(req).then((hit) => hit ?? caches.match('/'))),
  )
})
