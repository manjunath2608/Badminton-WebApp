import type { IncomingMessage, ServerResponse } from 'node:http';
import readWorkbook from 'read-excel-file/node';
import { readSchedule } from '../src/weekly/readSchedule.js';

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
    const response = await fetch(
      'https://docs.google.com/spreadsheets/d/1Xv_ZSu9E8JVEmGbIudERfU3qJKRVZaogm19-D2VoSVA/export?format=xlsx',
      { signal: AbortSignal.timeout(15000) },
    );
    if (!response.ok) throw Error('Workbook unavailable');
    const sheets = await readWorkbook(
      Buffer.from(await response.arrayBuffer()),
    );
    res
      .writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, s-maxage=30',
      })
      .end(JSON.stringify(readSchedule(sheets)));
  } catch {
    res.writeHead(502).end('Schedule unavailable');
  }
}
