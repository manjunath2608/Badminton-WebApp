import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import weeklySheet from './api/weekly-sheet'
import { serveWeeklyCalendar } from './api/weekly-calendar/[session]'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

const appVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string

// Emits /version.json (never precached) so open tabs can notice a new
// deploy even when no service worker controls them yet.
const versionJsonPlugin = {
  name: 'version-json',
  generateBundle() {
    // @ts-expect-error Rollup plugin context emitFile
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: appVersion }) })
  },
}

export default defineConfig({
  plugins: [
    { name: 'weekly-sheet-dev', configureServer(server) {
      server.middlewares.use('/api/weekly-sheet', weeklySheet)
      server.middlewares.use('/api/weekly-calendar', (req, res) => serveWeeklyCalendar(req, res, server.config.env.VITE_FIREBASE_DATABASE_URL))
    }, configurePreviewServer(server) {
      server.middlewares.use('/api/weekly-sheet', weeklySheet)
      server.middlewares.use('/api/weekly-calendar', (req, res) => serveWeeklyCalendar(req, res, server.config.env.VITE_FIREBASE_DATABASE_URL))
    } },
    versionJsonPlugin,
    react(),
    tailwindcss(),
    VitePWA({
      // Prompt mode: a new deploy waits until the user taps Refresh in
      // the in-app update banner (src/components/UpdatePrompt.tsx),
      // instead of silently swapping versions under an open tab.
      registerType: 'prompt',
      injectRegister: false,
      // Single manifest source: public/manifest.json (linked in index.html,
      // with the 192/512 icons). The plugin-generated manifest duplicated it
      // with different icons, so it is disabled here.
      manifest: false,
      includeAssets: ['favicon.svg'],
      workbox: {
        // App shell only: large images (logo, favicons, rally photo) are
        // served on demand instead of riding every PWA install/update.
        globPatterns: ['**/*.{js,css,html,svg,woff,woff2}'],
        // After a deploy: drop the previous SW's precache cache so we
        // don't serve stale chunk hashes that 404. The new SW waits
        // (no skipWaiting) until the user accepts the update prompt;
        // clientsClaim then hands open tabs to it for the one reload.
        cleanupOutdatedCaches: true,
        skipWaiting: false,
        clientsClaim: true,
        // Offline shell: navigations fall back to the precached app so an
        // installed PWA opens courtside without signal (hash routing does
        // the rest; Firebase sync queues writes as before). API routes
        // must never be answered with the shell.
        navigateFallback: 'index.html',
        // A ?refresh= hard reload must reach the network, not the precached
        // shell, once this worker is the active one (older workers still
        // intercept it, which is why Refresh escalates by clearing them).
        navigateFallbackDenylist: [/^\/api\//, /[?&]refresh=/],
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
