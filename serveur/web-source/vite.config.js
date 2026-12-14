import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    proxy: {
      '/api': {
        target: process.env.STOPMNT_API || 'https://127.0.0.1',
        changeOrigin: true,
        secure: false,
      }
    }
  }
})
