// Categorias das contas divididas.
// As padrão ficam no código; cada grupo guarda em grupos.categorias as suas personalizações:
//  - categorias novas: { id, nome, icone, cor, subs: [] }
//  - ajustes nas padrão (ex.: subcategorias): { id: 'transporte', subs: [...] }
export const DEFAULT_EXP_CATS = [
  { id: 'mercado', nome: 'Mercado', icone: '🛒', cor: '#10B981', subs: [] },
  { id: 'casa', nome: 'Casa', icone: '🏠', cor: '#0EA5E9', subs: [{ id: 'aluguel', nome: 'Aluguel' }, { id: 'condominio', nome: 'Condomínio' }] },
  { id: 'contas', nome: 'Luz, água e internet', icone: '💡', cor: '#F59E0B', subs: [{ id: 'luz', nome: 'Luz' }, { id: 'agua', nome: 'Água' }, { id: 'internet', nome: 'Internet' }, { id: 'gas', nome: 'Gás' }] },
  { id: 'comida', nome: 'Restaurante e delivery', icone: '🍔', cor: '#F97316', subs: [{ id: 'ifood', nome: 'iFood' }] },
  { id: 'transporte', nome: 'Transporte', icone: '🚗', cor: '#3B82F6', subs: [{ id: 'uber', nome: 'Uber' }, { id: '99pop', nome: '99 Pop' }] },
  { id: 'saude', nome: 'Saúde', icone: '💊', cor: '#EF4444', subs: [{ id: 'farmacia', nome: 'Farmácia' }, { id: 'consulta', nome: 'Consulta' }] },
  { id: 'lazer', nome: 'Lazer', icone: '🎉', cor: '#D946EF', subs: [] },
  { id: 'viagem', nome: 'Viagem', icone: '✈️', cor: '#06B6D4', subs: [] },
  { id: 'pets', nome: 'Pets', icone: '🐶', cor: '#84CC16', subs: [] },
  { id: 'compras', nome: 'Compras', icone: '🛍️', cor: '#EC4899', subs: [] },
  { id: 'outros', nome: 'Outros', icone: '📦', cor: '#64748B', subs: [] },
];
const DEFAULT_IDS = new Set(DEFAULT_EXP_CATS.map((c) => c.id));
export const isDefaultCat = (id) => DEFAULT_IDS.has(id);

export function catsOf(grupo) {
  const over = (grupo?.categorias || []).filter((c) => c && c.id);
  const byId = Object.fromEntries(over.map((c) => [c.id, c]));
  const defaults = DEFAULT_EXP_CATS.map((d) => ({ ...d, ...(byId[d.id] || {}), subs: byId[d.id]?.subs ?? d.subs }));
  const custom = over.filter((c) => !DEFAULT_IDS.has(c.id) && c.nome).map((c) => ({ subs: [], ...c }));
  // ordem alfabética (categorias e subcategorias); "Outros" sempre por último
  const az = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
  return [...defaults, ...custom]
    .filter((c) => !c.hidden)
    .map((c) => ({ ...c, subs: [...(c.subs || [])].sort(az) }))
    .sort((a, b) => (a.id === 'outros') - (b.id === 'outros') || az(a, b));
}
export const catOf = (grupo, id) => catsOf(grupo).find((c) => c.id === id) || (id === 'outros' ? DEFAULT_EXP_CATS.find((c) => c.id === 'outros') : null);

// Valor salvo em shared_expenses.categoria:
//   "transporte"            só a categoria
//   "transporte::uber"      categoria + subcategoria salva
//   "transporte::=Táxi"     categoria + "Outro" digitado na hora
export function parseCat(value) {
  const v = value || '';
  const [cat, rest] = v.split('::');
  if (!rest) return { cat: cat || '', sub: '', text: '' };
  if (rest.startsWith('=')) return { cat, sub: '', text: rest.slice(1) };
  return { cat, sub: rest, text: '' };
}
export function encodeCat(cat, sub, text) {
  if (!cat) return null;
  if (sub) return `${cat}::${sub}`;
  if (text && text.trim()) return `${cat}::=${text.trim()}`;
  return cat;
}
export function labelOf(grupo, value) {
  const p = parseCat(value);
  const c = catOf(grupo, p.cat) || catOf(grupo, 'outros');
  const subObj = p.sub ? c.subs?.find((s) => s.id === p.sub) : null;
  const subName = p.sub ? subObj?.nome || '' : p.text;
  return { cat: c, subName, subIcone: subObj?.icone || '', icone: subObj?.icone || c.icone, key: p.cat || 'outros', subKey: p.sub || (p.text ? `=${p.text.toLowerCase()}` : '') };
}

// Atualiza (ou cria) a personalização de uma categoria no grupo
export function withCatPatch(grupo, id, patch) {
  const list = [...(grupo?.categorias || [])];
  const i = list.findIndex((c) => c.id === id);
  if (i >= 0) list[i] = { ...list[i], ...patch };
  else list.push({ id, ...patch });
  return list;
}

// O banco ainda não tem as colunas de categoria?
export const isMissingColumn = (error) => !!error && (error.code === 'PGRST204' || /categoria/i.test(error.message || ''));

export const CATEGORIAS_SQL = `alter table shared_expenses add column if not exists categoria text;
alter table grupos add column if not exists categorias jsonb default '[]'::jsonb;
alter table shared_expenses add column if not exists criado_por text;`;
