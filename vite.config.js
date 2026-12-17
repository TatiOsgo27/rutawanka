import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // se registra en src/main.js
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'RUTA WANKA',
        short_name: 'Ruta Wanka',
        description: 'Muévete mejor por Huancayo: qué combi tomar, tarifa justa de taxi, rutas alternas, alertas por voz y reportes de tránsito en 3 toques.',
        lang: 'es-PE',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#1c1917',
        theme_color: '#1c1917',
        categories: ['navigation', 'travel', 'utilities'],
        // Mantener presionado el ícono instalado: entrar directo a cada módulo
        shortcuts: [
          { name: 'Pasajero: ¿a dónde vas?', short_name: 'Pasajero', url: '/?modo=pasajero', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'Conductor: tránsito y rutas', short_name: 'Conductor', url: '/?modo=conductor', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
        ],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Teselas del mapa: se guardan las que ya viste para usarlas sin señal
            urlPattern: /^https:\/\/tile\.openstreetmap\.org\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'teselas-osm',
              expiration: { maxEntries: 400, maxAgeSeconds: 7 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
