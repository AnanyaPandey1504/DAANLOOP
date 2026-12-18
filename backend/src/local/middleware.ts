import type { IncomingMessage, ServerResponse } from 'node:http';
import { createDonations } from './donations';
import { fail, LocalRequest, reply, replyError } from './http';
import { createOperations } from './operations';
import { LocalDatabase } from './database';
import type { AuditLogEntry } from '../shared/audit';

export function createLocalApi(enableDemoStaff: boolean, databasePath: string) {
  const database = new LocalDatabase(databasePath);
  const recent = new Map<string, { count: number; expiresAt: number }>();
  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/v1/')) return next();
    void (async () => {
      let crossOrigin = req.headers['sec-fetch-site'] === 'cross-site';
      if (!crossOrigin && req.headers.origin) {
        try {
          crossOrigin = new URL(req.headers.origin).host !== req.headers.host;
        } catch {
          crossOrigin = true;
        }
      }
      if (crossOrigin) {
        return fail(403, 'Cross-origin requests are unavailable on the local API.');
      }
      const ctx = new LocalRequest(req, res, url);
      const source = req.socket.remoteAddress ?? 'local';
      const now = Date.now();
      for (const [ip, window] of recent) if (window.expiresAt <= now) recent.delete(ip);
      const window = recent.get(source) ?? { count: 0, expiresAt: now + 60_000 };
      recent.set(source, window);
      if (++window.count > 180) return fail(429, 'Too many requests. Try again in a minute.');
      // Read the bounded request before locking the database so a slow client cannot block other operations.
      if (ctx.method === 'POST' || ctx.method === 'PATCH' || ctx.method === 'PUT') {
        await ctx.read(ctx.method === 'PUT' ? 5 * 1024 * 1024 : 32_768);
      }
      const result = await database.transaction(async () => {
        const audits = database.table<AuditLogEntry>('AuditLogs');
        const donations = createDonations(database, audits, enableDemoStaff);
        if (ctx.method === 'GET' && ctx.parts[0] === 'health') return { status: 'ok', storage: 'sqlite' };
        const existingAuditIds = new Set(audits.keys());
        const data = await donations.handle(ctx);
        if (data !== undefined) {
          const newEntries = [...audits.values()].filter((entry) => !existingAuditIds.has(entry.auditId) && entry.action === 'DONATION_SUBMITTED');
          if (newEntries.length) {
            const operations = createOperations(database, donations, audits);
            for (const entry of newEntries) await operations.processAudit(entry);
          }
          return data;
        }
        const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(source);
        if (enableDemoStaff && loopback) {
          const result = await createOperations(database, donations, audits).handle(ctx);
          if (result !== undefined) return result;
        }
        return fail(404, 'This API route is unavailable.');
      });
      if (ctx.binary) {
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'no-store');
        res.end(ctx.binary);
      } else {
        reply(res, { data: result, ...(ctx.meta ? { meta: ctx.meta } : {}) });
      }
    })().catch((error) => {
      if (!res.writableEnded) replyError(res, error);
    });
  };
  return { middleware, close: () => database.close() };
}
