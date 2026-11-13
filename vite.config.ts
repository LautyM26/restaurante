import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Configuración de Vite (build/dev) y de Vitest (tests) en un único archivo.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Dos entradas: la carta (index.html) y el panel del personal (panel.html).
  build: {
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html'), panel: resolve(__dirname, 'panel.html') },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true, // necesario para la limpieza automática de Testing Library
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    css: true, // los tests leen styles/index.css?raw (tokens)
  },
})
