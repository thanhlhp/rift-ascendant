import { defineConfig } from 'vite';

// base './' để chạy được dưới đường dẫn con của GitHub Pages (/rift-ascendant/)
export default defineConfig({
  base: './',
  build: { outDir: 'dist', chunkSizeWarningLimit: 2000 },
});
