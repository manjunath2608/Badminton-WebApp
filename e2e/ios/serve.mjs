import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const server = await createServer({
  envDir: false,
  envPrefix: 'IOS_TEST_',
  resolve: {
    alias: {
      './components/AuthProvider': fileURLToPath(new URL('./OwnerProvider.jsx', import.meta.url)),
    },
  },
  plugins: [{
    name: 'simulator-schedule',
    enforce: 'pre',
    configureServer(dev) {
      dev.middlewares.use('/api/weekly-sheet', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({}));
      });
    },
  }],
  server: { host: '127.0.0.1', port: 4179, strictPort: true },
});
await server.listen();
