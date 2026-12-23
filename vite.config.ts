import { defineConfig } from 'vite';
export default defineConfig({
  base: process.env.SITE_BASE || '/',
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
