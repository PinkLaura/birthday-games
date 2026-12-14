import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base relativo: funziona su GitHub Pages sotto /compleanno-giochi/
export default defineConfig({
  base: './',
  plugins: [react()],
  // target largo: anche iPhone/Android non aggiornati devono aprire la pagina
  build: { target: ['es2019', 'safari13', 'chrome80', 'firefox78'] },
})
