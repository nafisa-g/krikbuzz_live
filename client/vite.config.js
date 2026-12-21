import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the React dev server runs on its own port and forwards
// API calls and the WebSocket to the Node server on port 4000.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': 'http://127.0.0.1:4000',
      '/ws': { target: 'ws://127.0.0.1:4000', ws: true },
    },
  },
});
