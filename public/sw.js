// Service worker приложения: кэширует только оболочку (HTML/CSS/JS/иконки).
// Данные (/api/*) всегда идут из локального Node-сервера, без офлайн-подмены.

const CACHE = 'avm-shell-1.2.0'
const SHELL = [
  '/', '/style.css', '/app.js', '/about.js', '/state.js', '/lib.js', '/projects.js', '/dashboard.js', '/draft.js',
  '/reference-modal.js',
  '/project-session.js', '/project-view.js', '/project-actions.js', '/services.js', '/shot-card.js', '/shot-preview.js',
  '/shot-picker.js', '/idea-help.js', '/fit.js', '/target.js', '/qa.js', '/agent-task.js',
  '/command.js', '/activity.js', '/assets-panel.js', '/generations.js', '/reviews.js', '/export-modal.js',
  '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/icon.svg',
]

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).catch((error) => console.warn('[AI Video Maker] оболочка не закэширована:', error)))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch((error) => console.warn('[AI Video Maker] кэш не обновлён:', error))
        }
        return response
      })
      .catch(() => caches.match(event.request)),
  )
})
