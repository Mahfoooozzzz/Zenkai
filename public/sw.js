// The old ad service worker lived at this URL. This replacement removes it from returning visitors.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.registration.unregister()))
