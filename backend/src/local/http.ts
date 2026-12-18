import type { IncomingMessage, ServerResponse } from 'node:http';
import { ZodError } from 'zod';

class LocalError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function fail(status: number, message: string): never {
  throw new LocalError(status, message);
}

export class LocalRequest {
  readonly method: string;
  readonly parts: string[];

  constructor(public req: IncomingMessage, public res: ServerResponse, public url: URL) {
    this.method = req.method ?? 'GET';
    this.parts = url.pathname.split('/').slice(2).filter(Boolean).map(decodeURIComponent);
  }

  async read(limit: number) {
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
    return Buffer.concat(chunks);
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
  res.statusCode = error instanceof LocalError ? error.status : error instanceof ZodError || error instanceof URIError ? 400 : 500;
  const message = error instanceof LocalError ? error.message :
    error instanceof ZodError ? error.issues[0]?.message :
    res.statusCode === 400 ? 'The request is invalid.' : 'The local API could not complete this request.';
  reply(res, { error: { code: 'LOCAL_' + res.statusCode, message } });
}
