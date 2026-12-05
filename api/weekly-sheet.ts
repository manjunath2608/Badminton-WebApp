import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadWeeklySheet } from '../server/loadWeeklySheet.js';

// Only schedule fields leave the server. The source workbook also contains private balances.
export default async function weeklySheet(
  req: IncomingMessage,
  res: ServerResponse,
) {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' }).end();
    return;
  }
  try {
    const sessions = await loadWeeklySheet();
    res
      .writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, s-maxage=30',
      })
      .end(JSON.stringify(sessions));
  } catch {
    res.writeHead(502).end('Schedule unavailable');
  }
}
