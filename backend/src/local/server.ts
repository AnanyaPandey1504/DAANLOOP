import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { createLocalApi } from './middleware';

const local = createLocalApi(
  process.env.DAANLOOP_LOCAL_DEMO === 'true',
  process.env.DAANLOOP_LOCAL_DB ?? resolve(process.cwd(), '.local-data/blanket-run.sqlite'),
);
const server = createServer((req, res) => local.middleware(req, res, () => {
  res.statusCode = 404;
  res.end('Not found');
}));
server.requestTimeout = 30_000;
server.listen(Number(process.env.DAANLOOP_LOCAL_PORT ?? 3001), '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address !== 'string') console.log('Blanket Run API listening at http://127.0.0.1:' + address.port);
});
async function shutdown() {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await local.close();
}
process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });
