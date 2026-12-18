import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { createLocalApi } from '../backend/src/local/middleware';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');

  return {
    plugins: [
      react(),
      {
        name: 'blanket-run-local-api',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use(createLocalApi(env.VITE_ENABLE_DEMO_AUTH === 'true'));
        },
      },
    ],
    resolve: {
      alias: {
        '@': new URL('./src', import.meta.url).pathname,
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('/node_modules/gsap/')) return 'gsap';
            if (id.includes('/node_modules/animejs/')) return 'anime';
          },
        },
      },
    },
    server: { port: 5173 },
  };
});
