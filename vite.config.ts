import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  root: path.resolve(__dirname, 'shop'),
  base: '/shop/',
  publicDir: false,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'shop'),
    },
  },
  build: {
    outDir: path.resolve(__dirname, 'dist/shop'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'shop/index.html'),
        admin: path.resolve(__dirname, 'shop/admin/index.html'),
      },
    },
  },
  server: {
    hmr: false,
  },
});
