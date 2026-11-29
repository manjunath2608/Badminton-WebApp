import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const roster = Array.from({ length: 16 }, (_, i) => 'Roster ' + String(i + 1).padStart(2, '0'));
const game = { venue: 'Frescati', courts: '6,7,8,9', duration: '2hrs', notes: '', cancelled: false, revision: 1 };
const sessions = Object.fromEntries(Array.from({ length: 10 }, (_, i) => {
  const day = new Date(Date.UTC(2024, 0, 5 + 7*i)).toISOString().slice(0,10);
  return ['past-' + i, { ...game, startsAt: day + 'T18:00', venue: i%2 ? 'Sollentuna' : 'Frescati',
    players: roster.slice(0, 6 + i).join(', '), waitlist: i%3 ? '' : 'Waitlisted player' }];
}));
sessions.next = { ...game, startsAt: '2099-01-04T10:00', players: roster.join(', ') };

const server = await createServer({
  envDir: false,
  envPrefix: 'IOS_TEST_',
  resolve: {
    alias: {
      '../weekly/useWeeklyMoney': fileURLToPath(new URL('./simulatorMoney.js', import.meta.url)),
      '../weekly/useWeeklySchedule': fileURLToPath(new URL('./simulatorSchedule.js', import.meta.url)),
      './components/AuthProvider': fileURLToPath(new URL('./OwnerProvider.jsx', import.meta.url)),
    },
  },
  plugins: [{
    name: 'simulator-schedule',
    enforce: 'pre',
    configureServer(dev) {
      dev.middlewares.use('/api/site-visits', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ day: 3, week: 11, month: 23 }));
      });
      dev.middlewares.use('/api/weekly-sheet', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(sessions));
      });
    },
  }],
  server: { host: '127.0.0.1', port: 4179, strictPort: true },
});
await server.listen();
