import { defineConfig } from 'vite';

// Frontend is a Vite SPA. In `npm run dev`, API calls are proxied to `wrangler pages dev`
// (run `npm run dev:api` in another terminal), so you get Vite HMR + real Functions/D1.
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8788',
      '/sitemap.xml': 'http://127.0.0.1:8788',
      '/rss.xml': 'http://127.0.0.1:8788',
      '/robots.txt': 'http://127.0.0.1:8788',
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 700,
  },
});
