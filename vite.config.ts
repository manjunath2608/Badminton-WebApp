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
      includeAssets: ['favicon.svg', 'shuttle-smashers-logo.jpg'],
      manifest: {
        name: 'Shuttle Smashers Tournament',
        short_name: 'Shuttle Smashers',
        description: 'Smash it. Win it. Own the court! Badminton tournament manager.',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          {
            src: 'shuttle-smashers-logo.jpg',
            sizes: '192x192',
            type: 'image/jpeg',
            purpose: 'any maskable',
          },
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,jpeg,woff,woff2}'],
        // After a deploy: drop the previous SW's precache cache so we don't
        // serve stale chunk hashes that 404, AND have the new SW take
        // control of any open tabs immediately (no second-tab dance).
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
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
        manualChunks: {
          'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/database'],
          'vendor-router': ['react-router-dom'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
})
