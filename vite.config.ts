import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiPort = process.env.WRITERS_ROOM_PORT ?? '47350';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist/web', emptyOutDir: true },
  server: {
    host: '127.0.0.1',
    port: 5174,
    proxy: { '/api': { target: `http://127.0.0.1:${apiPort}`, changeOrigin: false }, '/session': { target: `http://127.0.0.1:${apiPort}`, changeOrigin: false } },
  },
});
