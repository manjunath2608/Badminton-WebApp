// @vitest-environment node
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import siteVisits from '../../../api/site-visits';
import { visitorAccess } from '../../../server/visitorAccess';
import {
  recordVisitor,
  getVisitBreakdown,
  getVisitCounts,
} from '../../../server/visitCounts';
vi.mock('../../../server/visitorAccess', () => ({ visitorAccess: vi.fn() }));
vi.mock('../../../server/visitCounts', () => ({
  recordVisitor: vi.fn(),
  getVisitBreakdown: vi.fn(),
  getVisitCounts: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});
async function request(
  method: string,
  url: string,
  headers: IncomingMessage['headers'] = {},
) {
  vi.stubEnv('VERCEL_ENV', 'production');
  const res = {
    setHeader: vi.fn(),
    writeHead: vi.fn().mockReturnThis(),
    end: vi.fn(),
  };
  await siteVisits(
    { method, url, headers } as IncomingMessage,
    res as unknown as ServerResponse,
  );
  return res;
}
it('limits visitor totals and details to authorized club organizers', async () => {
  vi.mocked(getVisitCounts).mockResolvedValue({ day: 3, week: 5, month: 12 });
  vi.mocked(visitorAccess).mockResolvedValueOnce(401).mockResolvedValueOnce(403);
  expect((await request('GET', '/api/site-visits')).writeHead).toHaveBeenCalledWith(401);
  expect((await request('GET', '/api/site-visits', { authorization: 'Bearer viewer' })).writeHead).toHaveBeenCalledWith(403);
  expect(getVisitCounts).not.toHaveBeenCalled();
  vi.mocked(visitorAccess).mockResolvedValueOnce(200);
  expect((await request('GET', '/api/site-visits', { authorization: 'Bearer organizer' })).end).toHaveBeenCalledWith(
    '{"day":3,"week":5,"month":12}',
  );
  vi.mocked(visitorAccess)
    .mockResolvedValueOnce(401)
    .mockResolvedValueOnce(403)
    .mockResolvedValueOnce(200);
  expect((await request('GET', '/?period=day')).writeHead).toHaveBeenCalledWith(
    401,
  );
  expect(
    (await request('GET', '/?period=week')).writeHead,
  ).toHaveBeenCalledWith(403);
  expect(getVisitBreakdown).not.toHaveBeenCalled();
  await request('GET', '/?period=month', { authorization: 'Bearer session' });
  expect(visitorAccess).toHaveBeenLastCalledWith('Bearer session');
  expect(getVisitBreakdown).toHaveBeenCalledWith(expect.any(Date), 'month');
  expect(
    (await request('GET', '/?period=invalid')).writeHead,
  ).toHaveBeenCalledWith(400);
});
it('records only the city and country from the location headers and honors opt-outs', async () => {
  vi.stubEnv('VISIT_HASH_SECRET', 'test');
  const headers = {
    origin: 'https://example.test',
    host: 'example.test',
    'user-agent': 'Browser',
    'x-vercel-forwarded-for': '192.0.2.1',
    'x-vercel-ip-city': 'Malm%C3%B6',
    'x-vercel-ip-country': 'SE',
    'x-vercel-ip-latitude': '55.6',
  };
  await request('POST', '/', { ...headers, 'sec-gpc': '1' });
  expect(recordVisitor).not.toHaveBeenCalled();
  await request('POST', '/', headers);
  expect(recordVisitor).toHaveBeenCalledWith(
    expect.any(Date),
    'test',
    '192.0.2.1',
    'Browser',
    { city: 'Malmö', country: 'SE' },
  );
});
