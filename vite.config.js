import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base relativa: o app funciona em qualquer pasta do GitHub Pages (/Financeiro/, /Financeiro2/…)
export default defineConfig({
  plugins: [react()],
  base: './',
});
