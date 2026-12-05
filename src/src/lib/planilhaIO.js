// Importar e exportar a planilha (Excel .xlsx ou CSV).
//
// Exportação: um arquivo .xlsx com
//   - "Planilha AAAA": a tabela de cada ano, do jeito que aparece no app (para ver e editar no Excel)
//   - "Dados": uma linha por célula, com previsto, confirmado, valor real e anotação (é o que traz tudo de volta)
// Importação: lê a aba "Dados" quando existe; senão lê as tabelas "Planilha AAAA" (ou um CSV no mesmo formato).
import { MESES, parseMoney } from './utils';

const SEM_ACENTO = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const low = (s) => SEM_ACENTO(s).toLowerCase();
const MES3 = MESES.map((m) => low(m));

const loadExcel = async () => {
  const mod = await import('exceljs/dist/exceljs.min.js');
  return mod.default || mod;
};

// Chaves de período no modo atual (mensal: Jan… ; quinzenal: Jan.1, Jan.2…)
export const chavesDoModo = (quinzenal) => (quinzenal ? MESES.flatMap((m) => [`${m}.1`, `${m}.2`]) : [...MESES]);
const rotulo = (pk) => (pk.includes('.') ? `${pk.split('.')[0]} ${pk.split('.')[1]}ª` : pk);

// "Jan", "Jan 1ª", "Jan.2", "Janeiro", "JAN 2" → { m: 0, q: null | 1 | 2 }
export function lerPeriodo(txt) {
  const t = low(txt).replace(/\s+/g, ' ');
  const m = MES3.findIndex((x) => t.startsWith(x));
  if (m < 0) return null;
  const resto = t.slice(3).replace(/^[a-z]*/, '');
  const q = (resto.match(/([12])/) || [])[1];
  return { m, q: q ? Number(q) : null };
}

const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'object' && v.result !== undefined) return num(v.result); // fórmula do Excel
  const n = parseMoney(String(v).replace(/[R$\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};
const texto = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return String(v.text ?? v.result ?? (v.richText ? v.richText.map((r) => r.text).join('') : ''));
  return String(v);
};
const sim = (v) => { const t = low(texto(v)); if (!t) return null; return ['sim', 's', 'x', 'true', '1', 'ok', '✓', 'confirmado'].includes(t); };

// ---------- Exportar ----------
export async function exportarPlanilha({ sections, categorias, valores, checks, notas, quinzenal, nomeArquivo = 'planilha-app-guigo.xlsx' }) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'App Guigo';
  const pks = chavesDoModo(quinzenal);
  const anos = Object.keys(valores || {}).filter((k) => /^ano_\d{4}$/.test(k)).sort();
  const val = (ak, pk, it) => parseMoney(valores[ak]?.[pk]?.[it]);

  anos.forEach((ak) => {
    const ws = wb.addWorksheet(`Planilha ${ak.slice(4)}`, { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
    ws.addRow(['Categoria', 'Item', ...pks.map(rotulo), 'Total']);
    ws.getRow(1).font = { bold: true };
    sections.forEach((s) => (categorias[s.key] || []).forEach((it) => {
      const vs = pks.map((pk) => { const v = val(ak, pk, it); return v || null; });
      ws.addRow([s.label, it, ...vs, vs.reduce((a, v) => a + (v || 0), 0)]);
    }));
    ws.columns.forEach((c, i) => { c.width = i === 0 ? 16 : i === 1 ? 26 : 12; if (i > 1) c.numFmt = '#,##0.00'; });
  });

  const wd = wb.addWorksheet('Dados', { views: [{ state: 'frozen', ySplit: 1 }] });
  wd.addRow(['Ano', 'Período', 'Categoria', 'Item', 'Previsto', 'Confirmado', 'Valor real', 'Anotação']);
  wd.getRow(1).font = { bold: true };
  anos.forEach((ak) => Object.keys(valores[ak] || {}).concat(Object.keys(checks[ak] || {}), Object.keys(notas[ak] || {}))
    .filter((pk, i, arr) => arr.indexOf(pk) === i)
    .forEach((pk) => sections.forEach((s) => (categorias[s.key] || []).forEach((it) => {
      const v = valores[ak]?.[pk]?.[it];
      const c = checks[ak]?.[pk]?.[it];
      const n = notas[ak]?.[pk]?.[it];
      if (!v && !c && !n) return;
      wd.addRow([Number(ak.slice(4)), rotulo(pk), s.label, it, parseMoney(v) || 0, c ? 'Sim' : 'Não', typeof c === 'string' ? parseMoney(c) : null, n || null]);
    }))));
  wd.columns.forEach((c, i) => { c.width = [8, 10, 16, 26, 12, 12, 12, 40][i]; if (i === 4 || i === 6) c.numFmt = '#,##0.00'; });

  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = nomeArquivo;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ---------- Importar ----------
// Resultado: { linhas: [{ ano, m, q, categoria, item, previsto, confirmado, real, nota }], fonte }
//   previsto/real: número ou null (null = não mexe) · confirmado: true/false/null · nota: texto ou null
function lerTabelaLonga(rows) {
  const head = rows[0].map(low);
  const ix = (...nomes) => head.findIndex((h) => nomes.some((n) => h.startsWith(n)));
  const c = { ano: ix('ano'), per: ix('periodo'), cat: ix('categoria'), item: ix('item'), prev: ix('previsto', 'valor previsto'), conf: ix('confirmado'), real: ix('valor real', 'real'), nota: ix('anotacao', 'nota') };
  const out = [];
  rows.slice(1).forEach((r) => {
    const item = texto(r[c.item]).trim();
    const per = lerPeriodo(texto(r[c.per]));
    const ano = Number(texto(r[c.ano]).slice(0, 4));
    if (!item || !per || !ano) return;
    out.push({ ano, ...per, categoria: texto(r[c.cat]).trim(), item, previsto: c.prev >= 0 ? num(r[c.prev]) : null,
      confirmado: c.conf >= 0 ? sim(r[c.conf]) : null, real: c.real >= 0 ? num(r[c.real]) : null, nota: c.nota >= 0 ? texto(r[c.nota]).trim() : null });
  });
  return out;
}

function lerTabelaLarga(rows, anoPadrao) {
  const hi = rows.findIndex((r) => r.some((x) => low(texto(x)) === 'item'));
  if (hi < 0) return [];
  const head = rows[hi].map((x) => texto(x));
  const cItem = head.findIndex((h) => low(h) === 'item');
  const cCat = head.findIndex((h) => low(h).startsWith('categoria'));
  const cols = head.map((h, i) => ({ i, p: i !== cItem && i !== cCat ? lerPeriodo(h) : null })).filter((x) => x.p);
  const out = [];
  rows.slice(hi + 1).forEach((r) => {
    const item = texto(r[cItem]).trim();
    if (!item || /^(saldo|total)/i.test(SEM_ACENTO(item))) return;
    cols.forEach(({ i, p }) => {
      const v = num(r[i]);
      if (v === null) return;
      out.push({ ano: anoPadrao, ...p, categoria: cCat >= 0 ? texto(r[cCat]).trim() : '', item, previsto: v, confirmado: null, real: null, nota: null });
    });
  });
  return out;
}

function lerCSV(text) {
  const linhas = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const sep = (linhas[0].match(/;/g) || []).length >= (linhas[0].match(/,/g) || []).length ? ';' : ',';
  return linhas.map((l) => {
    const out = []; let cur = ''; let q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out;
  });
}

export async function lerPlanilha(file, anoPadrao) {
  const nome = (file.name || '').toLowerCase();
  const anoDoNome = (s) => Number((String(s).match(/(20\d{2})/) || [])[1]) || anoPadrao;
  if (nome.endsWith('.csv') || file.type === 'text/csv') {
    const rows = lerCSV(await file.text());
    if (!rows.length) return { linhas: [], fonte: 'CSV' };
    const longa = rows[0].map(low).includes('periodo') || rows[0].map(low).includes('período');
    return { linhas: longa ? lerTabelaLonga(rows) : lerTabelaLarga(rows, anoDoNome(file.name)), fonte: 'CSV' };
  }
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const paraLinhas = (ws) => { const rows = []; ws.eachRow({ includeEmpty: false }, (row) => { const v = row.values; rows.push(Array.isArray(v) ? v.slice(1) : []); }); return rows; };
  const dados = wb.worksheets.find((ws) => low(ws.name) === 'dados');
  if (dados) {
    const rows = paraLinhas(dados);
    if (rows.length > 1) return { linhas: lerTabelaLonga(rows), fonte: 'aba "Dados"' };
  }
  const linhas = [];
  wb.worksheets.forEach((ws) => { const rows = paraLinhas(ws); if (rows.length) linhas.push(...lerTabelaLarga(rows, anoDoNome(ws.name))); });
  return { linhas, fonte: 'tabela' };
}
