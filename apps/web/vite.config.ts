import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react({
      // Disable Fast Refresh to avoid "Multiple exports with the same name 'default'" errors
      fastRefresh: false,
    }),
  ],
  server: {
    port: 5173,
    // Disable HMR entirely to prevent React Fast Refresh issues
    hmr: false,
    proxy: {
      '/api': {
        target: 'http://localhost:5001',
        changeOrigin: true,
      },
      '/scraping': {
        target: 'http://localhost:5001',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:5001',
        changeOrigin: true,
      },
    },
  },
  esbuild: {
    jsx: 'automatic',
  },
});
