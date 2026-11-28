import type { IncomingMessage, ServerResponse } from 'node:http';
import { recordVisitor, getVisitCounts } from '../server/visitCounts.js';

export default async function siteVisits(
  req: IncomingMessage,
  res: ServerResponse,
) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET, POST' }).end();
    return;
  }
  if (process.env.VERCEL_ENV !== 'production') {
    res.writeHead(404).end();
    return;
  }
  const now = new Date();
  try {
    if (req.method === 'GET') {
      const counts = await getVisitCounts(now);
      res
        .writeHead(200, {
          'Content-Type': 'application/json',
          'Vercel-CDN-Cache-Control': 'public, max-age=30',
        })
        .end(JSON.stringify(counts));
      return;
    }
    if (req.headers.origin !== 'https://' + req.headers.host) {
      res.writeHead(403).end();
      return;
    }
    const agent = req.headers['user-agent'];
    const forwarded =
      req.headers['x-vercel-forwarded-for'] ?? req.headers['x-forwarded-for'];
    const ip = typeof forwarded === 'string' && forwarded.split(',')[0].trim();
    if (
      req.headers.dnt === '1' ||
      req.headers['sec-gpc'] === '1' ||
      !agent ||
      !ip ||
      /bot\b|crawler|spider|headless|lighthouse|whatsapp/i.test(agent)
    ) {
      res.writeHead(204).end();
      return;
    }
    const secret = process.env.VISIT_HASH_SECRET;
    if (!secret) throw new Error('Missing visit counter configuration');
    await recordVisitor(now, secret, ip, agent);
    res.writeHead(204).end();
  } catch {
    res.writeHead(503, { 'Retry-After': '30' }).end();
  }
}
