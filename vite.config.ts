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
        // Défaut : le service live (api.uqplatform.com pointe encore vers
        // l'ancien service suspendu, le live est uq-platform-api-jzhh).
        // Pour les tests locaux contre le Rust sur 127.0.0.1:3000 :
        //   UQ_API_PROXY=http://127.0.0.1:3000 npm run dev
        target: process.env.UQ_API_PROXY || 'https://uq-platform-api-jzhh.onrender.com',
        changeOrigin: true,
      },
    },
  },
});
