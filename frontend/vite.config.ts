import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // three.js lives in the lazily loaded tour chunk; it is large by nature.
  build: { chunkSizeWarningLimit: 1600 },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8000' },
  },
})
