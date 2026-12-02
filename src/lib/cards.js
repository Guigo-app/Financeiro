// Cartões de crédito: compras, parcelas e faturas.
// As compras ficam em settings.compras:
//   { id, cartao, data: 'AAAA-MM-DD', valor (total), parcelas, titulo, categoria ('cat' | 'cat::sub' | 'cat::=texto'), obs }
// A planilha recebe só o TOTAL de cada fatura, no item da fatura do cartão (card.item).
import { MESES, MESES_LONGOS, fmtNum, todayISO } from './utils';

const norm = (y, m) => ({ y: y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 });

// Em que fatura (mês de vencimento) cai uma compra feita no dia `iso`
export function faturaDaCompra(card, iso) {
  const [y, mm, d] = (iso || todayISO()).split('-').map(Number);
  const fech = Number(card?.fechamento) || 0;
  const venc = Number(card?.vencimento) || 0;
  let m = mm - 1;
  if (fech && d > fech) m += 1; // comprou depois do fechamento → próxima fatura
  if (fech && venc && venc <= fech) m += 1; // vence no mês seguinte ao fechamento
  return norm(y, m);
}

// Fatura "aberta" hoje (a que recebe uma compra feita hoje)
export const faturaAtual = (card) => faturaDaCompra(card, todayISO());

// Divide a compra em parcelas, uma por fatura (centavos certinhos na última)
export function parcelasDa(card, compra) {
  const n = Math.max(1, Number(compra.parcelas) || 1);
  const totalC = Math.round((Number(compra.valor) || 0) * 100);
  const base = Math.floor(totalC / n);
  // lançamento feito direto na planilha já sabe a fatura (mês) em que entra
  const first = compra.fatura || faturaDaCompra(card, compra.data);
  return Array.from({ length: n }, (_, k) => ({
    ...norm(first.y, first.m + k), k: k + 1, n,
    valor: (k === n - 1 ? totalC - base * (n - 1) : base) / 100,
  }));
}

export const sameFatura = (a, b) => a.y === b.y && a.m === b.m;
export const faturaLabel = (f, longo) => `${(longo ? MESES_LONGOS : MESES)[f.m]} ${f.y}`;
export const stepFatura = (f, d) => norm(f.y, f.m + d);
export const cmpFatura = (a, b) => (a.y - b.y) * 12 + (a.m - b.m);

// Lançamentos (parcelas) de uma fatura
export function itensDaFatura(card, compras, f) {
  const out = [];
  (compras || []).forEach((c) => {
    if (c.cartao !== card.id) return;
    parcelasDa(card, c).forEach((p) => { if (sameFatura(p, f)) out.push({ compra: c, ...p }); });
  });
  return out.sort((a, b) => (b.compra.data || '').localeCompare(a.compra.data || ''));
}

// Período da planilha em que a fatura entra
export function periodoDaFatura(settings, card, m) {
  if (settings?.periodo === 'quinzenal') return `${MESES[m]}.${(Number(card?.vencimento) || 1) <= 15 ? 1 : 2}`;
  return MESES[m];
}

// Totais por fatura de um cartão: { 'ano_2026|Dez': 123.45 }
function totaisDoCartao(settings, card) {
  const out = {};
  (settings.compras || []).forEach((c) => {
    if (c.cartao !== card.id) return;
    parcelasDa(card, c).forEach((p) => {
      const k = `ano_${p.y}|${periodoDaFatura(settings, card, p.m)}`;
      out[k] = (out[k] || 0) + p.valor;
    });
  });
  return out;
}

// Depois de mudar as compras, escreve o total de cada fatura na planilha (item da fatura)
// e limpa as faturas que ficaram sem compras.
export function sincronizarFaturas(prevSettings, nextSettings, valores) {
  const v = { ...valores };
  const ids = new Set([...(prevSettings.cartoes || []), ...(nextSettings.cartoes || [])].map((c) => c.id));
  ids.forEach((id) => {
    const cardPrev = (prevSettings.cartoes || []).find((c) => c.id === id);
    const cardNext = (nextSettings.cartoes || []).find((c) => c.id === id);
    const antes = cardPrev ? totaisDoCartao(prevSettings, cardPrev) : {};
    const depois = cardNext ? totaisDoCartao(nextSettings, cardNext) : {};
    const set = (k, item, val) => {
      const [ak, pk] = k.split('|');
      const y = { ...(v[ak] || {}) };
      const m = { ...(y[pk] || {}) };
      if (val === null) delete m[item]; else m[item] = val;
      y[pk] = m; v[ak] = y;
    };
    if (cardPrev) Object.keys(antes).forEach((k) => { if (!(k in depois) || cardPrev.item !== cardNext?.item) set(k, cardPrev.item, null); });
    if (cardNext) Object.entries(depois).forEach(([k, t]) => { if (antes[k] !== t || cardPrev?.item !== cardNext.item || v[k.split('|')[0]]?.[k.split('|')[1]]?.[cardNext.item] !== fmtNum(t)) set(k, cardNext.item, fmtNum(Math.round(t * 100) / 100)); });
  });
  return v;
}

// Limite comprometido: parcelas da fatura aberta em diante
export function limiteUsado(card, compras) {
  const atual = faturaAtual(card);
  let usado = 0;
  (compras || []).forEach((c) => {
    if (c.cartao !== card.id) return;
    parcelasDa(card, c).forEach((p) => { if (cmpFatura(p, atual) >= 0) usado += p.valor; });
  });
  return usado;
}

// Valor digitado na célula da fatura → vira um lançamento "Outros" naquela fatura.
// O lançamento é o que falta para a fatura dar o valor digitado.
export const ajusteId = (card, f) => `pl-${card.id}-${f.y}-${f.m}`;
export function comprasComValorDaPlanilha(card, compras, f, valor) {
  const id = ajusteId(card, f);
  const resto = (compras || []).filter((c) => c.id !== id);
  const outros = itensDaFatura(card, resto, f).reduce((a, x) => a + x.valor, 0);
  const diff = Math.round((valor - outros) * 100) / 100;
  if (Math.abs(diff) < 0.005) return resto;
  const pad = (n) => String(n).padStart(2, '0');
  return [...resto, { id, cartao: card.id, fatura: { y: f.y, m: f.m }, data: `${f.y}-${pad(f.m + 1)}-01`, valor: diff, parcelas: 1, titulo: 'Lançado na planilha', categoria: 'outros', obs: '' }];
}

export const temCompras = (card, compras) => (compras || []).some((c) => c.cartao === card.id);

// "Grupo" virtual para reaproveitar as categorias/subcategorias das contas
export const catsPessoais = (settings) => ({ id: 'cartoes', nome: 'Meus cartões', icone: '💳', categorias: settings.cartaoCats || [] });
