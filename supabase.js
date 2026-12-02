import { createClient } from '@supabase/supabase-js';

// Pode ser sobrescrito por variáveis de ambiente (.env.local): VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://ufeocwgdamkdswdgxcrn.supabase.co';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVmZW9jd2dkYW1rZHN3ZGd4Y3JuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA2NDY0NDYsImV4cCI6MjA4NjIyMjQ0Nn0.2vihknorsdk7y-nyar3JfLW662XJnk-u2VZBwDOO5Lw';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export const DEFAULT_LISTA = { id: 'default', nome: 'Geral', sharedWith: [], icon: '📁', color: '#3B82F6' };

export const emptyUserData = () => ({
  categorias: { Rendas: [], Gastos: [], Investimentos: [] },
  custom_categories: {},
  valores: {},
  notas: {},
  checks: {},
  item_colors: { Rendas: {}, Gastos: {}, Investimentos: {} },
  item_groups: { Rendas: {}, Gastos: {}, Investimentos: {} },
  theme: 'azul-guigo',
  eventos: [],
  categorias_eventos: [DEFAULT_LISTA],
});

export function normalizeUserData(row) {
  const base = emptyUserData();
  if (!row) return base;
  const out = { ...base };
  Object.keys(base).forEach((k) => {
    if (row[k] !== null && row[k] !== undefined) out[k] = row[k];
  });
  out.categorias = { Rendas: [], Gastos: [], Investimentos: [], ...(row.categorias || {}) };
  // garante que toda categoria customizada tenha lista de itens
  Object.keys(out.custom_categories || {}).forEach((c) => { if (!out.categorias[c]) out.categorias[c] = []; });
  if (!Array.isArray(out.categorias_eventos) || out.categorias_eventos.length === 0) out.categorias_eventos = [DEFAULT_LISTA];
  if (!Array.isArray(out.eventos)) out.eventos = [];
  return out;
}
