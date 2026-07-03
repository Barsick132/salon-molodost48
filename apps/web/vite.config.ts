import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@molodost/shared': fileURLToPath(
        new URL('../../packages/shared/src/index.ts', import.meta.url),
      ),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:3000', changeOrigin: true },
      '/media': { target: 'http://127.0.0.1:3000', changeOrigin: true },
    },
  },
  // Mirror the dev proxy to the preview server so `vite preview` can
  // serve the built bundle AND proxy /api → the mock REST in E2E runs.
  preview: {
    port: 4173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:4174', changeOrigin: true },
      '/media': { target: 'http://127.0.0.1:4174', changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-vue': ['vue', 'vue-router', 'pinia'],
          'vendor-utils': ['@vueuse/core'],
        },
      },
    },
  },
});
