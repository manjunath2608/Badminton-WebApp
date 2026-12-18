import type { IncomingMessage, ServerResponse } from 'node:http';
import { sanitizeClientErrorReport } from '../shared/errorRedaction.js';

/**
 * Redacted client error sink. Validates same-origin, caps the body, re-redacts
 * every field server-side, and writes one structured line to the function log
 * (visible in Vercel logs) — no storage, no player contact data, and error
 * responses stay empty so nothing about the deployment leaks back.
 */

const MAX_BODY_BYTES = 16 * 1024;

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(null));
  });
}

export default async function clientError(
  req: IncomingMessage,
  res: ServerResponse,
) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' }).end();
    return;
  }
  if (req.headers.origin !== 'https://' + req.headers.host) {
    res.writeHead(403).end();
    return;
  }
  try {
    const raw = await readBody(req);
    if (raw === null) {
      res.writeHead(413).end();
      return;
    }
    const report = sanitizeClientErrorReport(JSON.parse(raw));
    if (!report) {
      res.writeHead(400).end();
      return;
    }
    console.error(JSON.stringify({ kind: 'client-error', ...report }));
    res.writeHead(204).end();
  } catch {
    res.writeHead(400).end();
  }
}
