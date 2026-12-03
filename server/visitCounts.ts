import { createHmac } from 'node:crypto';
import { BlobPreconditionFailedError, get, put } from '@vercel/blob';
import {
  visitPeriods,
  type VisitPeriod,
  type VisitDetail,
  type VisitBreakdown,
} from '../src/utils/visitPeriods.js';

const path = 'site-visitors/current.json';
const periods: VisitPeriod[] = ['day', 'week', 'month'];
interface VisitWindow {
  start: string;
  visitors: string[];
  details?: Record<string, VisitDetail>;
}
type Windows = Partial<Record<VisitPeriod, VisitWindow>>;

async function readWindows(): Promise<{ windows: Windows; etag?: string }> {
  const file = await get(path, {
    access: 'private',
    useCache: false,
    // Compressed reads return a weak ETag that Blob rejects for conditional writes.
    headers: { 'Accept-Encoding': 'identity' },
  });
  if (!file) return { windows: {} };
  if (file.statusCode !== 200)
    throw new Error('Could not read current visitors');
  return {
    windows: await new Response(file.stream).json(),
    etag: file.blob.etag,
  };
}

export async function recordVisitor(
  now: Date,
  secret: string,
  ip: string,
  agent: string,
  location: Omit<VisitDetail, 'at'> = {},
) {
  const starts = visitPeriods(now);
  const detail: VisitDetail = { ...location, at: now.toISOString() };
  for (let attempt = 0; attempt < 4; attempt++) {
    const { windows, etag } = await readWindows();
    let changed = false;
    for (const period of periods) {
      const start = starts[period];
      const previous = windows[period];
      // A delayed request crossing midnight must never turn back a newer window.
      if (previous && previous.start > start) continue;
      const window: VisitWindow =
        previous?.start === start ? previous : { start, visitors: [] };
      const id = createHmac('sha256', secret)
        .update(JSON.stringify([period, start, ip, agent]))
        .digest('hex')
        .slice(0, 32);
      if (!window.visitors.includes(id)) {
        window.visitors.push(id);
        windows[period] = window;
        changed = true;
      }
      const latest = window.details?.[id];
      if (!latest || latest.at < detail.at) {
        (window.details ??= {})[id] = detail;
        changed = true;
      }
    }
    if (!changed) return;
    try {
      await put(path, JSON.stringify(windows), {
        access: 'private',
        contentType: 'application/json',
        addRandomSuffix: false,
        allowOverwrite: !!etag,
        ifMatch: etag,
      });
      return;
    } catch (error) {
      // Two visitors may both be first, or may have read the same version.
      if (
        attempt === 3 ||
        (etag && !(error instanceof BlobPreconditionFailedError))
      )
        throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, 30 * (attempt + 1) + Math.random() * 50),
      );
    }
  }
}

export async function getVisitCounts(now: Date) {
  const { windows } = await readWindows();
  const starts = visitPeriods(now);
  const counts = { day: 0, week: 0, month: 0 };
  for (const period of periods) {
    const window = windows[period];
    if (window?.start === starts[period])
      counts[period] = window.visitors.length;
  }
  return counts;
}

export async function getVisitBreakdown(
  now: Date,
  period: VisitPeriod,
): Promise<VisitBreakdown> {
  const { windows } = await readWindows();
  const start = visitPeriods(now)[period];
  const window = windows[period];
  if (!window || window.start !== start)
    return { period, start, total: 0, visitors: [] };
  const visitors = Object.values(window.details ?? {}).sort((a, b) =>
    b.at.localeCompare(a.at),
  );
  return { period, start, total: window.visitors.length, visitors };
}
