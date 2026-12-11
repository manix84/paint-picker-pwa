import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const publicAssets = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'maskable-512.png'];

export default defineConfig({
  build: { assetsInlineLimit: 0 },
  plugins: [{
    name: 'offline-app-shell',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = ['./', ...Object.keys(bundle), ...publicAssets];
      const hash = createHash('sha256').update(JSON.stringify(bundle)).update(readFileSync('index.html'));
      publicAssets.forEach(asset => hash.update(readFileSync(`public/${asset}`)));
      const version = hash.digest('hex').slice(0, 16);
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: `
const base = self.registration.scope;
const key = 'paint-picker:' + base + ':${version}';
const assets = ${JSON.stringify(assets)}.map(path => new URL(path, base).href);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(key).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(old => old.startsWith('paint-picker:' + base + ':') && old !== key)
    .map(old => caches.delete(old)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const navigation = event.request.mode === 'navigate' &&
    (url.origin + url.pathname === base || url.origin + url.pathname === base + 'index.html');
  if (!navigation && !assets.includes(url.href)) return;
  event.respondWith(caches.open(key).then(cache => cache.match(navigation ? base : url.href))
    .then(response => response || fetch(event.request)));
});
`,
      });
    },
  }],
});
