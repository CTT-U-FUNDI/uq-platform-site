import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    proxy: {
      '/api': {
        // api.uqplatform.com pointe encore vers l'ancien service suspendu ;
        // le service live est uq-platform-api-jzhh.onrender.com.
        target: 'https://uq-platform-api-jzhh.onrender.com',
        changeOrigin: true,
      },
    },
  },
});
