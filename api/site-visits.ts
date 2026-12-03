import type { IncomingMessage, ServerResponse } from 'node:http';
import { visitorAccess } from '../server/visitorAccess.js';
import {
  recordVisitor,
  getVisitCounts,
  getVisitBreakdown,
} from '../server/visitCounts.js';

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
      const params = new URL(req.url ?? '/', 'https://localhost').searchParams;
      const period = params.get('period');
      if (
        period !== null &&
        period !== 'day' &&
        period !== 'week' &&
        period !== 'month'
      ) {
        res.writeHead(400).end();
        return;
      }
      if (period) {
        const status = await visitorAccess(req.headers.authorization);
        if (status !== 200) {
          res.writeHead(status).end();
          return;
        }
      }
      const data = period
        ? await getVisitBreakdown(now, period)
        : await getVisitCounts(now);
      res
        .writeHead(200, {
          'Content-Type': 'application/json',
        })
        .end(JSON.stringify(data));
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
    const rawCity = req.headers['x-vercel-ip-city'];
    const country = req.headers['x-vercel-ip-country'];
    let city: string | undefined;
    if (typeof rawCity === 'string') {
      try {
        city = decodeURIComponent(rawCity).trim().slice(0, 100);
      } catch {
        /* Malformed location headers should never prevent counting a visit. */
      }
    }
    await recordVisitor(now, secret, ip, agent, {
      ...(city && { city }),
      ...(typeof country === 'string' &&
        /^[A-Z]{2}$/.test(country) && { country }),
    });
    res.writeHead(204).end();
  } catch {
    res.writeHead(503, { 'Retry-After': '30' }).end();
  }
}
