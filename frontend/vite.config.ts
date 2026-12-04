import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  optimizeDeps: {
    esbuildOptions: {
      tsconfigRaw: JSON.stringify({
        compilerOptions: {
          skipLibCheck: true,
          skipDefaultLibCheck: true
        }
      })
    }
  },
  plugins: [react()],
  // The desktop app loads files from disk and needs relative asset paths.
  base: process.env.ELECTRON_BUILD === 'true' ? './' : '/',
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});