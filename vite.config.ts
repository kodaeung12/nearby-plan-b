import {defineConfig} from 'vite';
export default defineConfig({
  base:process.env.SITE_BASE || '/',
  build:{target:'es2020',assetsInlineLimit:1500},
});
