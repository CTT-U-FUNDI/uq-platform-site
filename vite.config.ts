import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const securiteHeaders = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self' https://api.uqplatform.com https://*.onrender.com https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com wss://*.googleapis.com; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self)',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

export default defineConfig({
  headers: securiteHeaders,
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    headers: securiteHeaders,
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
