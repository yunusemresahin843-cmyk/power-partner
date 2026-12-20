import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  define: { __SAHA_BUILD__: JSON.stringify(new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })) },
  server: {
    port: 5174,
    proxy: { '/api': { target: 'http://localhost:5100', changeOrigin: true } }
  }
});
