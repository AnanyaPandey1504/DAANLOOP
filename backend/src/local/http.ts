import type { IncomingMessage, ServerResponse } from 'node:http';
import { ZodError } from 'zod';
import { AppError } from '../shared/errors';

class LocalError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function fail(status: number, message: string): never {
  throw new LocalError(status, message);
}

export class LocalRequest {
  readonly method: string;
  readonly parts: string[];
  private body?: Buffer;
  binary?: Buffer;
  meta?: Record<string, unknown>;

  constructor(public req: IncomingMessage, public res: ServerResponse, public url: URL) {
    this.method = req.method ?? 'GET';
    this.parts = url.pathname.split('/').slice(2).filter(Boolean).map(decodeURIComponent);
  }

  async read(limit: number) {
    if (this.body) {
      if (this.body.length > limit) return fail(413, 'The request is too large.');
      return this.body;
    }
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of this.req.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length;
      if (bytes > limit) {
        this.req.resume();
        return fail(413, 'The request is too large.');
      }
      chunks.push(chunk);
    }
    this.body = Buffer.concat(chunks);
    return this.body;
  }

  async jsonOrEmpty(fallback: unknown = {}): Promise<unknown> {
    const body = await this.read(32_768);
    return body.length === 0 ? fallback : this.json();
  }

  async json(): Promise<unknown> {
    const body = await this.read(32_768);
    try {
      return JSON.parse(body.toString('utf8'));
    } catch {
      return fail(400, 'Send a valid JSON body.');
    }
  }
}

export function reply(res: ServerResponse, data: unknown) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

export function replyError(res: ServerResponse, error: unknown) {
  res.statusCode = error instanceof LocalError ? error.status : error instanceof AppError ? error.statusCode : error instanceof ZodError || error instanceof URIError ? 400 : 500;
  const message = error instanceof LocalError || error instanceof AppError ? error.message :
    error instanceof ZodError ? error.issues[0]?.message :
    res.statusCode === 400 ? 'The request is invalid.' : 'The local API could not complete this request.';
  reply(res, { error: { code: 'LOCAL_' + res.statusCode, message } });
}
