import type { IncomingMessage, ServerResponse } from 'node:http';
import { createDonations } from './donations';
import { fail, LocalRequest, reply, replyError } from './http';
import { createOperations } from './operations';

export function createLocalApi(enableDemoStaff: boolean) {
  const donations = createDonations();
  const operations = createOperations(donations);
  const recent = new Map<string, { count: number; expiresAt: number }>();
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/v1/')) return next();
    void (async () => {
      if (req.headers['sec-fetch-site'] === 'cross-site' ||
        (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)) {
        return fail(403, 'Cross-origin requests are unavailable on the local API.');
      }
      const ctx = new LocalRequest(req, res, url);
      const source = req.socket.remoteAddress ?? 'local';
      const now = Date.now();
      for (const [ip, window] of recent) if (window.expiresAt <= now) recent.delete(ip);
      const window = recent.get(source) ?? { count: 0, expiresAt: now + 60_000 };
      recent.set(source, window);
      if (++window.count > 180) return fail(429, 'Too many requests. Try again in a minute.');
      const result = await donations.handle(ctx);
      if (result !== undefined) return reply(res, { data: result });
      const isLoopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(source);
      if (enableDemoStaff && isLoopback) {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        const staffData = await operations(ctx);
        if (res.writableEnded) return;
        if (staffData !== undefined) return reply(res, { data: staffData });
      }
      return fail(404, 'This API route is unavailable.');
    })().catch((error) => {
      if (!res.writableEnded) replyError(res, error);
    });
  };
}
