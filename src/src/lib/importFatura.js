// Importar a fatura do cartão (PDF do Nubank e parecidos, ou CSV exportado do app do banco).
// Tudo roda no navegador: o arquivo não é enviado para nenhum servidor.
import { DEFAULT_EXP_CATS } from './expenseCats';

const MES = { JAN: 0, FEV: 1, MAR: 2, ABR: 3, MAI: 4, JUN: 5, JUL: 6, AGO: 7, SET: 8, OUT: 9, NOV: 10, DEZ: 11 };
const pad = (n) => String(n).padStart(2, '0');
const money = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));

// ---------- Leitura do arquivo ----------
export async function linhasDoPdf(file, lib) {
  const pdfjs = lib || (await import('pdfjs-dist'));
  if (!lib) {
    const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjs.GlobalWorkerOptions.workerSrc = worker;
  }
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    const rows = [];
    tc.items.forEach((it) => {
      if (!it.str || !it.str.trim()) return;
      const y = it.transform[5]; const x = it.transform[4];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) { row = { y, parts: [] }; rows.push(row); }
      row.parts.push({ x, s: it.str });
    });
    rows.sort((a, b) => b.y - a.y).forEach((r) => {
      out.push(r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ').replace(/\s+/g, ' ').trim());
    });
  }
  return out;
}

// ---------- Nubank (PDF) ----------
// Linha de transação: "04 DEZ •••• 9643 Amazonmktplc*Rochaedar - Parcela 4/10 R$ 62,71"
const RX_TX = /^(\d{1,2}) (JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ) (?:[•·.*]{2,}\s?\d{4} )?(.+?) ([−–-])?\s?R\$ ?([\d.]+,\d{2})$/i;

export function lerFaturaTexto(linhas) {
  const txt = linhas.join('\n');
  let venc = null;
  const mv = txt.match(/vencimento:?\s*(\d{1,2}) (JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ) (\d{4})/i) || txt.match(/FATURA (\d{1,2}) (JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ) (\d{4})/i);
  if (mv) venc = { d: Number(mv[1]), m: MES[mv[2].toUpperCase()], y: Number(mv[3]) };
  const totais = [...txt.matchAll(/Total a pagar\s*R\$ ?([\d.]+,\d{2})/gi)];
  const totalM = totais[totais.length - 1]; // o do resumo da fatura (o último)
  const comprasM = txt.match(/Total de compras[^\n]*?R\$ ?([\d.]+,\d{2})/i);
  const outrosM = txt.match(/Outros lançamentos\s*R\$ ?([\d.]+,\d{2})/i);
  const banco = /nubank|nu pagamentos/i.test(txt) ? 'Nubank' : '';
  const limM = txt.match(/Limite total do cart[aã]o de cr[eé]dito:?\s*R\$ ?([\d.]+,\d{2})/i);
  const abertoM = txt.match(/Saldo em aberto total\s*R\$ ?([\d.]+,\d{2})/i);

  const itens = [];
  const pagamentos = [];
  const anteriorM = txt.match(/Fatura anterior\s*R\$ ?([\d.]+,\d{2})/i);
  let emPagamentos = false;
  linhas.forEach((l) => {
    if (/^Pagamentos\b/i.test(l)) emPagamentos = true;
    if (/^TRANSAÇÕES/i.test(l)) emPagamentos = false;
    const m = l.match(RX_TX);
    if (!m) return;
    let desc = m[3].trim();
    const mes = MES[m[2].toUpperCase()];
    // ano: meses depois do vencimento são do ano anterior (ex.: DEZ numa fatura de JAN)
    const y = venc ? (mes > venc.m ? venc.y - 1 : venc.y) : new Date().getFullYear();
    if (emPagamentos || /^Pagamento (em|recebido)/i.test(desc)) {
      // pagamentos feitos no período: guardados à parte (não são gastos)
      pagamentos.push({ data: `${y}-${pad(mes + 1)}-${pad(Number(m[1]))}`, valor: money(m[5]) });
      return;
    }
    let parcela = null;
    const pm = desc.match(/\s*-\s*Parcela (\d+)\/(\d+)$/i);
    if (pm) { parcela = { k: Number(pm[1]), n: Number(pm[2]) }; desc = desc.slice(0, pm.index).trim(); }
    const antecipada = /^Antecipada - /i.test(desc);
    desc = desc.replace(/^Antecipada - /i, '');
    const neg = !!m[4];
    itens.push({ data: `${y}-${pad(mes + 1)}-${pad(Number(m[1]))}`, desc, valor: (neg ? -1 : 1) * money(m[5]), parcela, antecipada, estorno: neg });
  });
  // Antecipações: dos pagamentos do período, o que passou do valor da fatura anterior
  // (o primeiro pagamento que bate com a fatura anterior é o pagamento dela)
  const anterior = anteriorM ? money(anteriorM[1]) : 0;
  const pags = [...pagamentos].sort((a, b) => a.data.localeCompare(b.data));
  let falta = anterior;
  const exato = pags.findIndex((p) => Math.abs(p.valor - anterior) < 0.005);
  const antecipados = [];
  pags.forEach((p, i) => {
    if (exato >= 0) { if (i !== exato) antecipados.push(p); return; }
    if (falta > 0.005) { const usa = Math.min(falta, p.valor); falta -= usa; if (p.valor - usa > 0.005) antecipados.push({ ...p, valor: Math.round((p.valor - usa) * 100) / 100 }); return; }
    antecipados.push(p);
  });
  return {
    banco, venc, limite: limM ? money(limM[1]) : null, saldoAbertoTotal: abertoM ? money(abertoM[1]) : null, faturaAnterior: anteriorM ? anterior : null, antecipados,
    fatura: venc ? { y: venc.y, m: venc.m } : null,
    totalPagar: totalM ? money(totalM[1]) : null,
    totalLancado: comprasM || outrosM ? (comprasM ? money(comprasM[1]) : 0) + (outrosM ? money(outrosM[1]) : 0) : null,
    itens,
  };
}

// ---------- CSV (app do Nubank: date,title,amount; e variações com ; e vírgula decimal) ----------
export function lerFaturaCsv(texto) {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim());
  if (!linhas.length) return { itens: [] };
  const sep = (linhas[0].match(/;/g) || []).length > (linhas[0].match(/,/g) || []).length ? ';' : ',';
  const split = (l) => { const out = []; let cur = ''; let q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map((s) => s.trim()); };
  const head = split(linhas[0]).map((h) => h.toLowerCase());
  const iData = head.findIndex((h) => /data|date/.test(h));
  const iDesc = head.findIndex((h) => /t[ií]tulo|title|descri|estabelecimento|lan[cç]amento/.test(h));
  const iVal = head.findIndex((h) => /valor|amount|quantia/.test(h));
  if (iData < 0 || iDesc < 0 || iVal < 0) return { itens: [], erro: 'Não reconheci as colunas do CSV (preciso de data, descrição e valor).' };
  const itens = [];
  linhas.slice(1).forEach((l) => {
    const c = split(l);
    let d = c[iData] || '';
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(d)) { const [dd, mm, yy] = d.split('/'); d = `${yy}-${mm}-${dd}`; }
    if (!/^\d{4}-\d{2}-\d{2}/.test(d)) return;
    let v = c[iVal] || '';
    v = /,\d{1,2}$/.test(v) ? money(v.replace(/[^\d.,-]/g, '')) : Number(v.replace(/[^\d.-]/g, ''));
    if (!v || isNaN(v)) return;
    let desc = c[iDesc];
    if (/^Pagamento (recebido|em)/i.test(desc)) return;
    let parcela = null;
    const pm = desc.match(/\s*-\s*Parcela (\d+)\/(\d+)$/i);
    if (pm) { parcela = { k: Number(pm[1]), n: Number(pm[2]) }; desc = desc.slice(0, pm.index).trim(); }
    itens.push({ data: d.slice(0, 10), desc, valor: v, parcela, estorno: v < 0 });
  });
  return { itens, fatura: null };
}

// ---------- Categoria automática ----------
// Regras aprendidas (o que você corrigiu antes) têm prioridade; depois, palavras conhecidas.
const REGRAS = [
  [/\buber\b/i, 'transporte::uber'], [/\b99\b|99 ?ride|99 ?pop|dl\*99/i, 'transporte::99pop'],
  [/posto|combust|shell|ipiranga|petrobras|estaciona|sem parar|veloe/i, 'transporte'],
  [/ifood/i, 'comida::ifood'], [/rappi|restaurante|lanchonete|burger|pizza|bar\b|cafe|café|padaria|bacurau|sushi|aliment/i, 'comida'],
  [/supermerc|mercado|atacad|assai|carrefour|hortifruti|p[aã]o de a[cç]ucar/i, 'mercado'],
  [/drogaria|farm[aá]cia|raia|drogasil|pague menos|droga/i, 'saude::farmacia'], [/cl[ií]nica|hospital|laborat|m[eé]dic|odonto|consulta/i, 'saude'],
  [/petlove|petz|cobasi|pet\b|veterin/i, 'pets'],
  [/shopee|amazon|mercado ?livre|magalu|magazine|americanas|lasa|renner|riachuelo|c&a|shein|aliexpress|ferreira ?costa|lojas?/i, 'compras'],
  [/hotel|pousada|airbnb|booking|latam|gol\b|azul\b|decolar|passag/i, 'viagem'],
  [/netflix|spotify|disney|prime video|hbo|max\b|youtube|deezer|globoplay|cinema|ingresso|steam|playstation|xbox/i, 'lazer'],
  [/recarga|claro|vivo|tim\b|oi\b|internet|net\b|enel|energia|cagece|[aá]gua|g[aá]s/i, 'contas'],
  [/aluguel|condom/i, 'casa'],
];
const limpa = (desc) => desc.replace(/^Estorno de\s*/i, '').replace(/^Desconto Antecipa[cç][aã]o\s*/i, '').replace(/^"|"$/g, '');
export const chaveDesc = (d) => limpa(d).toLowerCase().replace(/[^a-z0-9à-ú ]/gi, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
export function categoriaAuto(descOriginal, aprendidas = {}) {
  const desc = limpa(descOriginal);
  const k = chaveDesc(desc);
  if (aprendidas[k]) return aprendidas[k];
  const r = REGRAS.find(([rx]) => rx.test(desc));
  return r ? r[1] : 'outros';
}
export const catPadraoExiste = (id) => DEFAULT_EXP_CATS.some((c) => c.id === id);
