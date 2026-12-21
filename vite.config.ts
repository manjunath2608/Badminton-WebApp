import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import weeklySheet from './api/weekly-sheet'
import { serveWeeklyCalendar } from './api/weekly-calendar/[session]'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    { name: 'weekly-sheet-dev', configureServer(server) {
      server.middlewares.use('/api/weekly-sheet', weeklySheet)
      server.middlewares.use('/api/weekly-calendar', (req, res) => serveWeeklyCalendar(req, res, server.config.env.VITE_FIREBASE_DATABASE_URL))
    }, configurePreviewServer(server) {
      server.middlewares.use('/api/weekly-sheet', weeklySheet)
      server.middlewares.use('/api/weekly-calendar', (req, res) => serveWeeklyCalendar(req, res, server.config.env.VITE_FIREBASE_DATABASE_URL))
    } },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Single manifest source: public/manifest.json (linked in index.html,
      // with the 192/512 icons). The plugin-generated manifest duplicated it
      // with different icons, so it is disabled here.
      manifest: false,
      includeAssets: ['favicon.svg'],
      workbox: {
        // App shell only: large images (logo, favicons, rally photo) are
        // served on demand instead of riding every PWA install/update.
        globPatterns: ['**/*.{js,css,html,svg,woff,woff2}'],
        // After a deploy: drop the previous SW's precache cache so we don't
        // serve stale chunk hashes that 404, AND have the new SW take
        // control of any open tabs immediately (no second-tab dance).
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        // Offline shell: navigations fall back to the precached app so an
        // installed PWA opens courtside without signal (hash routing does
        // the rest; Firebase sync queues writes as before). API routes
        // must never be answered with the shell.
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*firebaseio\.com\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'firebase-cache',
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 },
            },
          },
        ],
      },
    }),
  ],
  base: './',
  build: {
    rollupOptions: {
      output: {
        // Vite 8 (Rolldown) manualChunks is function-only.
        manualChunks(id) {
          if (id.includes('node_modules/@firebase/') || id.includes('node_modules/firebase/')) return 'vendor-firebase'
          if (id.includes('node_modules/react-router')) return 'vendor-router'
          if (id.includes('node_modules/lucide-react/')) return 'vendor-icons'
          return undefined
        },
      },
    },
  },
})
