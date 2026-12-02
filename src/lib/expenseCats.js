// Categorias padrão das contas divididas. Cada grupo pode criar as suas (grupos.categorias).
export const DEFAULT_EXP_CATS = [
  { id: 'mercado', nome: 'Mercado', icone: '🛒', cor: '#10B981' },
  { id: 'casa', nome: 'Casa', icone: '🏠', cor: '#0EA5E9' },
  { id: 'contas', nome: 'Luz, água e internet', icone: '💡', cor: '#F59E0B' },
  { id: 'comida', nome: 'Restaurante e delivery', icone: '🍔', cor: '#F97316' },
  { id: 'transporte', nome: 'Transporte', icone: '🚗', cor: '#3B82F6' },
  { id: 'saude', nome: 'Saúde', icone: '💊', cor: '#EF4444' },
  { id: 'lazer', nome: 'Lazer', icone: '🎉', cor: '#D946EF' },
  { id: 'viagem', nome: 'Viagem', icone: '✈️', cor: '#06B6D4' },
  { id: 'pets', nome: 'Pets', icone: '🐶', cor: '#84CC16' },
  { id: 'compras', nome: 'Compras', icone: '🛍️', cor: '#EC4899' },
  { id: 'outros', nome: 'Outros', icone: '📦', cor: '#64748B' },
];

export const catsOf = (grupo) => [...DEFAULT_EXP_CATS, ...((grupo?.categorias || []).filter((c) => c && c.id))];
export const catOf = (grupo, id) => catsOf(grupo).find((c) => c.id === id) || null;
// O banco ainda não tem as colunas de categoria?
export const isMissingColumn = (error) => !!error && (error.code === 'PGRST204' || /categoria/i.test(error.message || ''));

export const CATEGORIAS_SQL = `alter table shared_expenses add column if not exists categoria text;
alter table grupos add column if not exists categorias jsonb default '[]'::jsonb;`;
