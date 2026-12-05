// Cartões de crédito: compras, parcelas e faturas.
// As compras ficam em settings.compras:
//   { id, cartao, data: 'AAAA-MM-DD', valor (total), parcelas, titulo, categoria ('cat' | 'cat::sub' | 'cat::=texto'), obs }
// A planilha recebe só o TOTAL de cada fatura, no item da fatura do cartão (card.item).
import { MESES, MESES_LONGOS, fmtNum, todayISO } from './utils';

export const FREQ_LBL = { semanal: 'semanal', mensal: 'mensal', anual: 'anual' };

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
// Recorrente (assinatura/mensalidade): entra em toda fatura, de onde começou até "ate" (ou até o fim do ano que vem)
export function parcelasDa(card, compra) {
  if (compra.recorrente) {
    const ini = compra.fatura || faturaDaCompra(card, compra.data);
    const hoje = new Date();
    const lim = compra.ate || { y: hoje.getFullYear() + 1, m: 11 };
    const out = [];
    const pular = compra.pular || []; // faturas importadas: a cobrança real já veio no arquivo
    const pula = (f) => pular.some((x) => x.y === f.y && x.m === f.m);
    const valor = Number(compra.valor) || 0;
    const freq = compra.freq || 'mensal';
    if (freq === 'semanal') {
      // uma cobrança a cada 7 dias a partir da data; soma as cobranças que caem em cada fatura
      const d0 = new Date(`${compra.data || todayISO()}T12:00:00`);
      const desloc = compra.fatura ? cmpFatura(compra.fatura, faturaDaCompra(card, compra.data)) : 0;
      const porFat = new Map();
      for (let i = 0; i < 600; i++) {
        const d = new Date(d0); d.setDate(d.getDate() + i * 7);
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const f0 = faturaDaCompra(card, iso); const f = norm(f0.y, f0.m + desloc);
        if (cmpFatura(f, lim) > 0) break;
        const key = `${f.y}-${f.m}`;
        porFat.set(key, { ...f, q: (porFat.get(key)?.q || 0) + 1 });
      }
      let k = 0;
      porFat.forEach((f) => { k++; if (!pula(f)) out.push({ y: f.y, m: f.m, k, n: 0, valor: Math.round(valor * f.q * 100) / 100, vezes: f.q, recorrente: true, freq }); });
      return out;
    }
    const passo = freq === 'anual' ? 12 : 1;
    for (let f = ini, k = 1; cmpFatura(f, lim) <= 0 && k <= 120; f = norm(f.y, f.m + passo), k++) {
      if (!pula(f)) out.push({ ...f, k, n: 0, valor, recorrente: true, freq });
    }
    return out;
  }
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
export const isPagamento = (c) => c.tipo === 'pagamento';
export function itensDaFatura(card, compras, f) {
  const out = [];
  (compras || []).forEach((c) => {
    if (c.cartao !== card.id || isPagamento(c)) return;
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
// Pagamentos antecipados de uma fatura (pagos antes do vencimento, em geral no mês anterior)
export const pagamentosDaFatura = (card, compras, f) => (compras || []).filter((c) => c.cartao === card.id && isPagamento(c) && c.fatura && sameFatura(c.fatura, f));
export const periodoDaData = (settings, iso) => {
  const [, m, d] = iso.split('-').map(Number);
  return settings?.periodo === 'quinzenal' ? `${MESES[m - 1]}.${d <= 15 ? 1 : 2}` : MESES[m - 1];
};
// Na planilha, por padrão entra o que você PAGA em cada mês:
//   antecipações no mês em que foram pagas + o restante da fatura no vencimento.
export function totaisDoCartao(settings, card) {
  const out = {};
  const add = (k, v) => { out[k] = (out[k] || 0) + v; };
  (settings.compras || []).forEach((c) => {
    if (c.cartao !== card.id) return;
    if (isPagamento(c)) {
      add(`ano_${c.fatura.y}|${periodoDaFatura(settings, card, c.fatura.m)}`, -c.valor);
      add(`ano_${c.data.slice(0, 4)}|${periodoDaData(settings, c.data)}`, c.valor);
      return;
    }
    parcelasDa(card, c).forEach((p) => add(`ano_${p.y}|${periodoDaFatura(settings, card, p.m)}`, p.valor));
  });
  Object.keys(out).forEach((k) => { if (Math.abs(out[k]) < 0.005) out[k] = 0; });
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

// Limite comprometido: tudo o que ainda não venceu (fatura fechada a pagar, fatura aberta e parcelas futuras),
// menos o que já foi pago antes. Assinaturas contam só a cobrança da fatura aberta.
export function vencimentoDa(card, f) {
  const d = Math.min(28, Number(card?.vencimento) || 28);
  return `${f.y}-${String(f.m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
export function limiteUsado(card, compras, hoje = todayISO()) {
  const atual = faturaAtual(card);
  const emAberto = (f) => vencimentoDa(card, f) >= hoje || cmpFatura(f, atual) >= 0;
  let usado = 0;
  (compras || []).forEach((c) => {
    if (c.cartao !== card.id) return;
    if (isPagamento(c)) { if (c.fatura && emAberto(c.fatura)) usado -= Number(c.valor) || 0; return; }
    parcelasDa(card, c).forEach((p) => { if (emAberto(p) && !(p.recorrente && cmpFatura(p, atual) > 0)) usado += p.valor; });
  });
  return Math.max(0, Math.round(usado * 100) / 100);
}
export function situacaoLimite(card, compras) {
  const usado = limiteUsado(card, compras);
  const limite = Number(card.limite) || 0;
  const pct = limite ? Math.round((usado / limite) * 100) : 0;
  return { usado, limite, livre: limite - usado, pct, nivel: !limite ? '' : pct >= 100 ? 'estourado' : pct >= 80 ? 'alto' : pct >= 60 ? 'medio' : 'ok' };
}

// Valor digitado na célula da fatura → vira um lançamento "Outros" naquela fatura.
// O lançamento é o que falta para a fatura dar o valor digitado.
export const ajusteId = (card, f) => `pl-${card.id}-${f.y}-${f.m}`;
// "atual" = o que a célula mostra hoje: o ajuste soma só a diferença (funciona também com pagamentos antecipados)
// A fatura daquele mês já veio de um arquivo importado (ou tem pagamento antecipado registrado)?
// Nesse caso ela manda na célula do cartão: digitação ou planilha importada não mudam o valor.
export const faturaImportada = (card, compras, f) => (compras || []).some((c) => c.cartao === card.id && c.fatura && sameFatura(c.fatura, f)
  && ((isPagamento(c)) || (c.importado && !c.previsao)));

export function comprasComValorDaPlanilha(card, compras, f, valor, atual) {
  const id = ajusteId(card, f);
  const resto = (compras || []).filter((c) => c.id !== id);
  const velho = (compras || []).find((c) => c.id === id);
  const outros = itensDaFatura(card, resto, f).reduce((a, x) => a + x.valor, 0);
  const diff = atual === undefined ? Math.round((valor - outros) * 100) / 100 : Math.round(((velho ? Number(velho.valor) : 0) + valor - atual) * 100) / 100;
  if (Math.abs(diff) < 0.005) return resto;
  const pad = (n) => String(n).padStart(2, '0');
  return [...resto, { id, cartao: card.id, fatura: { y: f.y, m: f.m }, data: `${f.y}-${pad(f.m + 1)}-01`, valor: diff, parcelas: 1, titulo: 'Lançado na planilha', categoria: 'outros', obs: '' }];
}

// Uma data de compra que cai na fatura f (para lançar em faturas passadas ou futuras)
export function dataNaFatura(card, f) {
  const pad = (n) => String(n).padStart(2, '0');
  const fech = Math.min(28, Number(card?.fechamento) || 1);
  const cands = [];
  for (let dm = -1; dm <= 0; dm++) {
    const t = norm(f.y, f.m + dm);
    [fech, 1, 15, 28].forEach((d) => cands.push(`${t.y}-${pad(t.m + 1)}-${pad(d)}`));
  }
  return cands.find((iso) => sameFatura(faturaDaCompra(card, iso), f)) || `${f.y}-${pad(f.m + 1)}-01`;
}

// ---------- Importação de fatura ----------
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
// Junta os lançamentos lidos da fatura às compras do cartão.
// - Mesma fatura importada de novo não duplica (ids estáveis).
// - Parcelas: cada fatura traz a sua; "prever" cria as próximas como previsão, trocadas quando a fatura real chegar.
// - O "Lançado na planilha" daquela fatura sai, porque agora há os dados reais.
export function importarItens(card, compras, f, itens, { prever = false, pagamentos = [] } = {}) {
  const novos = [];
  pagamentos.forEach((pg, i) => novos.push({ id: `pag-${card.id}-${f.y}-${f.m}-${pg.data}-${Math.round(pg.valor * 100)}-${i}`, cartao: card.id, tipo: 'pagamento', fatura: f, data: pg.data, valor: pg.valor, titulo: 'Pagamento antecipado', importado: true }));
  const vistos = {};
  itens.forEach((x) => {
    const base = `${slug(x.desc)}-${Math.round(Math.abs(x.valor) * 100)}`;
    if (x.parcela) {
      const id = `parc-${card.id}-${slug(x.desc)}-${x.parcela.n}-${x.parcela.k}`;
      novos.push({ id, cartao: card.id, fatura: f, data: x.data, valor: x.valor, parcelas: 1, titulo: x.nome || x.desc, descOriginal: x.desc, categoria: x.categoria, obs: `Parcela ${x.parcela.k}/${x.parcela.n}`, importado: true });
      if (prever) {
        for (let k = x.parcela.k + 1; k <= x.parcela.n; k++) {
          novos.push({ id: `parc-${card.id}-${slug(x.desc)}-${x.parcela.n}-${k}`, cartao: card.id, fatura: norm(f.y, f.m + (k - x.parcela.k)), data: x.data, valor: x.valor, parcelas: 1, titulo: x.nome || x.desc, descOriginal: x.desc, categoria: x.categoria, obs: `Parcela ${k}/${x.parcela.n} · prevista`, importado: true, previsao: true });
        }
      }
      return;
    }
    vistos[base] = (vistos[base] || 0) + 1;
    novos.push({ id: `imp-${card.id}-${f.y}-${f.m}-${x.data}-${base}-${vistos[base]}`, cartao: card.id, fatura: f, data: x.data, valor: x.valor, parcelas: 1, titulo: x.nome || x.desc, descOriginal: x.desc, categoria: x.categoria, obs: x.estorno ? 'Estorno/desconto' : '', importado: true });
  });
  const ajuste = ajusteId(card, f);
  // previsões não sobrescrevem um lançamento real que já exista
  const reais = new Set((compras || []).filter((c) => !c.previsao).map((c) => c.id));
  const finais = novos.filter((n) => !(n.previsao && reais.has(n.id)));
  const idsFinais = new Set(finais.map((n) => n.id));
  // reimportando: o que você já editou (nome, categoria, observação) é mantido
  const antes = Object.fromEntries((compras || []).map((c) => [c.id, c]));
  const mesclados = finais.map((n) => { const a = antes[n.id]; return a && a.editado ? { ...n, titulo: a.titulo, categoria: a.categoria, obs: a.obs } : n; });
  // pagamentos antecipados da fatura: os lidos agora substituem os anteriores
  const tirarPag = (c) => isPagamento(c) && c.cartao === card.id && c.fatura && sameFatura(c.fatura, f) && pagamentos.length;
  // a fatura real substitui, naquele mês: previsões de parcela e assinaturas lançadas à mão (evita duplicidade)
  const previsaoVelha = (c) => c.previsao && c.cartao === card.id && c.fatura && sameFatura(c.fatura, f);
  const resto = (compras || []).filter((c) => !idsFinais.has(c.id) && c.id !== ajuste && !tirarPag(c) && !previsaoVelha(c))
    .map((c) => (c.recorrente && c.cartao === card.id && !(c.pular || []).some((x) => sameFatura(x, f)) ? { ...c, pular: [...(c.pular || []), { y: f.y, m: f.m }] } : c));
  return [...resto, ...mesclados];
}

export const temCompras = (card, compras) => (compras || []).some((c) => c.cartao === card.id);

// "Grupo" virtual para reaproveitar as categorias/subcategorias das contas
export const catsPessoais = (settings) => ({ id: 'cartoes', nome: 'Meus cartões', icone: '💳', categorias: settings.cartaoCats || [] });
