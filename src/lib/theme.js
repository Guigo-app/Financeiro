// Temas de cor (a "marca" do app). O modo claro/escuro é separado e pode ser automático.
export const TEMAS_APP = [
  { id: 'azul-guigo', cor: '#0EA5E9', forte: '#0284C7', nome: 'Azul Guigo' },
  { id: 'azul-favu', cor: '#1E40AF', forte: '#1E3A8A', nome: 'Azul Favu' },
  { id: 'verde-vida', cor: '#059669', forte: '#047857', nome: 'Verde Vida' },
  { id: 'roxo-galaxy', cor: '#7C3AED', forte: '#6D28D9', nome: 'Roxo Galaxy' },
  { id: 'rosa-pop', cor: '#E11D48', forte: '#BE123C', nome: 'Rosa Pop' },
  { id: 'laranja-solar', cor: '#EA580C', forte: '#C2410C', nome: 'Laranja Solar' },
  { id: 'amarelo-mel', cor: '#EAB308', forte: '#A16207', nome: 'Amarelo Mel', tintaEscura: true },
  { id: 'ciano-aqua', cor: '#0891B2', forte: '#0E7490', nome: 'Ciano Aqua' },
  { id: 'grafite-noite', cor: '#475569', forte: '#334155', nome: 'Grafite Noite', corEscuro: '#94A3B8' },
];

export const MODOS = [
  { id: 'light', nome: 'Claro' },
  { id: 'dark', nome: 'Escuro' },
  { id: 'auto', nome: 'Automático' },
];

// Formato salvo no banco: "azul-guigo" | "azul-guigo:dark" | "azul-guigo:auto".
// O valor antigo "dark" vira azul-guigo + escuro.
export function parseTheme(raw) {
  if (!raw) return { brand: 'azul-guigo', mode: 'light' };
  if (raw === 'dark') return { brand: 'azul-guigo', mode: 'dark' };
  const [brand, mode] = raw.split(':');
  return { brand: TEMAS_APP.some((t) => t.id === brand) ? brand : 'azul-guigo', mode: mode || 'light' };
}
export const serializeTheme = ({ brand, mode }) => (mode && mode !== 'light' ? `${brand}:${mode}` : brand);

export function resolveDark(mode) {
  if (mode === 'dark') return true;
  if (mode === 'auto') return window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return false;
}

export function applyTheme(raw) {
  const { brand, mode } = parseTheme(raw);
  const t = TEMAS_APP.find((x) => x.id === brand) || TEMAS_APP[0];
  const dark = resolveDark(mode);
  const cor = dark && t.corEscuro ? t.corEscuro : t.cor; // no escuro, cores muito fechadas clareiam para dar contraste
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  root.style.setProperty('--brand', cor);
  root.style.setProperty('--brand-strong', dark ? cor : t.forte);
  root.style.setProperty('--on-brand', t.tintaEscura || (dark && t.corEscuro) ? '#1C1917' : '#FFFFFF');
  // texto na cor da marca precisa de contraste: no claro usa o tom forte
  root.style.setProperty('--brand-text', dark ? `color-mix(in srgb, ${cor} 70%, white)` : t.forte);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0B1120' : t.cor);
  return { dark, brand: t };
}
