import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const externalBackend = process.env.DAANLOOP_BACKEND_ORIGIN;
  const env = loadEnv(mode, process.cwd(), 'VITE_');

  return {
    plugins: [
      react(),
      {
        name: 'blanket-run-local-api',
        apply: 'serve',
        async configureServer(server) {
          if (externalBackend) {
            server.middlewares.use((req, res, next) => {
              const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
              const staff = pathname.startsWith('/v1/') && !/^\/v1\/(locations|donations|health)(?:\/|$)/.test(pathname);
              if (staff && !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) {
                res.statusCode = 403;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: { message: 'Local staff API is available from this machine.' } }));
                return;
              }
              next();
            });
            return;
          }
          // Dynamically import local SQLite middleware only in dev server mode so production builds
          // do not require node:sqlite or native sharp binaries.
          const { createLocalApi } = await import('../backend/src/local/middleware');
          const local = createLocalApi(
            env.VITE_ENABLE_DEMO_AUTH === 'true',
            process.env.DAANLOOP_LOCAL_DB || new URL('../backend/.local-data/blanket-run.sqlite', import.meta.url).pathname,
          );
          server.middlewares.use(local.middleware);
          server.httpServer?.once('close', () => { void local.close(); });
        },
      },
    ],
    resolve: {
      alias: {
        '@': new URL('./src', import.meta.url).pathname,
      },
    },
    server: { port: 5173, ...(externalBackend ? { proxy: { '/v1': { target: externalBackend } } } : {}) },
  };
});
