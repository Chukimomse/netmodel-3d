import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build` genera dist/index.html autocontenido (un solo archivo).
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  base: './',
})
