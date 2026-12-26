// Filled in by build.mjs. One cache holds one complete version, never a mixture.
const VERSION = '__VERSION__'
const FILES = __FILES__
const PREFIX = 'volrc ' + self.registration.scope + ' '
const LANG = new URL(self.location).searchParams.get('lang') || 'en'
const CACHE = PREFIX + VERSION
const LANGUAGES = __LANGUAGES__
const url = (path) => new URL(path, self.registration.scope).href
const HOME = url('./')

async function digest(buffer) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      // Store the language manifest last. It also signals a complete offline set.
      let manifest
      await Promise.all(
        FILES.map(async ([path, hash]) => {
          const code = path.split('.')[0]
          if (LANGUAGES.includes(code) && code !== LANG) return
          // Other languages of this release share already verified engine assets.
          if (await cache.match(url(path))) return
          const response = await fetch(url(path), { cache: 'reload' })
          // The host may add its own tags to the page. Only its version matters.
          const valid =
            response.ok &&
            (hash
              ? (await digest(await response.clone().arrayBuffer())) === hash
              : (await response.clone().text()).includes('name="version" content="' + VERSION + '"'))
          // Files being replaced on the server fail here. The browser retries later.
          if (!valid) throw new Error('Incomplete version ' + path)
          if (path.startsWith(LANG + '.webmanifest?')) manifest = [url(path), response]
          else await cache.put(url(path), response)
        }),
      )
      if (manifest) await cache.put(...manifest)
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name)
      await self.clients.claim()
    })(),
  )
})
// The page asks which version waits, and lets it in when the player wants to reload.
self.addEventListener('message', (event) => {
  if (event.data === 'version') event.ports[0]?.postMessage(VERSION)
  if (event.data !== 'activate') return
  // Another tab may be in flight. It keeps its version and its files.
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((tabs) => {
      if (tabs.filter((tab) => tab.url.startsWith(HOME)).length < 2) return self.skipWaiting()
    }),
  )
})
// Online visits always read the current page, which names the files of its own version.
async function page() {
  const cache = await caches.open(CACHE)
  const stored = await cache.match(HOME)
  let timer
  const network = fetch(HOME, { cache: 'no-cache' }).then((r) => {
    if (r.ok) return r
    throw new Error(r.status)
  })
  const patience = new Promise((_, reject) => {
    timer = setTimeout(reject, 4000)
  })
  try {
    return await Promise.race(stored ? [network, patience] : [network])
  } catch {
    return stored || Response.error()
  } finally {
    clearTimeout(timer)
  }
}
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(HOME)) return
  const path = request.url.slice(HOME.length).split(/[?#]/)[0]
  if (request.mode === 'navigate') {
    if (path === '' || path === 'index.html') event.respondWith(page())
    return
  }
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(request.url))
      .then(stored => stored || fetch(request)),
  )
})
