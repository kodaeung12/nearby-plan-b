import { defineConfig } from 'vite';
export default defineConfig({
  base: process.env.SITE_BASE || '/',
  plugins: [{
    name: 'local-together-index',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = new URL(req.url || '/', 'http://localhost');
        const entry = server.config.base + 'together';
        if (url.pathname === entry || url.pathname === entry + '/') {
          req.url = entry + '/index.html' + url.search;
        }
        next();
      });
    },
  }],
  css: { postcss: { plugins: [] } },
  build: {
    target: 'es2020',
    assetsInlineLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.endsWith('/data/streets.json')) return 'streets';
          if (id.endsWith('/src/neighborCafes.json')) return 'nearby-cafes';
        },
      },
    },
  },
});
