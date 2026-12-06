import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Dev proxy: all /api calls go to the Fulo.AI backend (default http://localhost:3001).
// In production the built client is served as static files by the backend
// (or from a static host), and VITE_API_URL points at the backend origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:3001',
        changeOrigin: true
      }
    }
  },
  preview: { port: 4173 }
})
