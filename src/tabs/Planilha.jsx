import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  TrendingUp, TrendingDown, PiggyBank, Plus, MoreHorizontal, ChevronDown, ChevronRight, Check, StickyNote, Pencil, Palette,
  ArrowUp, ArrowDown, Repeat, Trash2, Layers, Ungroup, SquareCheck, FolderPlus, Copy, Download, X, GripVertical, Eraser, Tag,
  CreditCard, SlidersHorizontal, Target, Maximize2, Minimize2, Paintbrush, Bold, PiggyBank as Reserve, Undo2, Split, Minus, Table2, ChartPie, Upload, Search,
} from 'lucide-react';
import { useApp } from '../lib/store';
import { MESES, MESES_LONGOS, parseMoney, parseUserMoney, fmtNum, fmtBRL, clone, fmtDataCurta } from '../lib/utils';
import { labelOf } from '../lib/expenseCats';
import { periodsOf, isOnCard, PAGAMENTOS } from '../lib/periods';

// Cores para pintar células (tons claros, como marca-texto)
const PINTURAS = ['#FEF08A', '#BBF7D0', '#BFDBFE', '#FBCFE8', '#FED7AA', '#DDD6FE', '#FECACA', '#E2E8F0'];
import { Sheet, ActionList, Field, Segmented, Stepper, ColorSwatches, Empty } from '../components/ui';
import { useToast, useConfirm, useLongPress } from '../lib/hooks';
import { PagamentoSheet, CardSheet, CardForm, ImportSheet, CompraSheet } from './Cartoes';
import { CategoriesSheet } from './Contas';
import { periodoDaData, situacaoLimite, totaisDoCartao, pagamentosDaFatura, comprasComValorDaPlanilha, catsPessoais, sincronizarFaturas, faturaAtual, periodoDaFatura, faturaLabel, itensDaFatura, stepFatura } from '../lib/cards';

const BASE_SECTIONS = [
  { key: 'Rendas', label: 'Rendas', op: 'soma', color: 'var(--inc)', Icon: TrendingUp, sym: '↗', falta: 'A receber', feito: 'confirmado' },
  { key: 'Gastos', label: 'Despesas', op: 'subtracao', color: 'var(--exp)', Icon: TrendingDown, sym: '↘', falta: 'A pagar', feito: 'confirmado' },
  { key: 'Investimentos', label: 'Investimentos', op: 'subtracao', color: 'var(--inv)', Icon: PiggyBank, sym: '❖', falta: 'A investir', feito: 'confirmado' },
];

function currentPeriodIndex(settings) {
  const d = new Date();
  return settings?.periodo === 'quinzenal' ? d.getMonth() * 2 + (d.getDate() > 15 ? 1 : 0) : d.getMonth();
}

export default function Planilha() {
  const { data, update, updateMany, ano, setAno, isDesktop } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const settings = data.settings;
  const periods = periodsOf(settings);
  const P = periods.length;
  const quinz = settings.periodo === 'quinzenal';

  const [view, setViewState] = useState(() => { const v = settings.visao || localStorage.getItem('fin_planilha_view') || (window.innerWidth >= 1024 ? 'ano' : 'mes'); return v === 'tri' ? 'sem' : v; });
  const nowM = new Date().getMonth();
  const [triIdx, setTriIdx] = useState(Math.floor(nowM / 3));
  const [semIdx, setSemIdx] = useState(Math.floor(nowM / 6));
  const setView = (v) => { setViewState(v); localStorage.setItem('fin_planilha_view', v); };
  const [pIdxRaw, setPIdx] = useState(() => currentPeriodIndex(settings));
  const pIdx = Math.min(pIdxRaw, P - 1);
  const [collapsed, setCollapsed] = useState({});
  const [mobView, setMobViewState] = useState(() => localStorage.getItem('fin_pl_mob') || 'mes');
  const setMobView = (v) => { setMobViewState(v); try { localStorage.setItem('fin_pl_mob', v); } catch { /* */ } };
  const [openMes, setOpenMes] = useState(null); // índice do mês aberto em "Por mês"
  const [openItem, setOpenItem] = useState(null); // item aberto em "Por item"
  // No celular as seções começam fechadas (abre só a que tocar); no computador começam abertas
  const isCollapsed = (k) => collapsed[k] ?? !isDesktop;
  const toggleCollapsed = (k) => setCollapsed((c) => ({ ...c, [k]: !(c[k] ?? !isDesktop) }));
  const [showFalta, setShowFalta] = useState({});
  const [showSaldoExtra, setShowSaldoExtra] = useState(false);
  const [selection, setSelection] = useState(null);
  const [itemSheet, setItemSheet] = useState(null);
  const [cellSheet, setCellSheet] = useState(null);
  const [sectionSheet, setSectionSheet] = useState(null);
  const [addItem, setAddItem] = useState(null);
  const [catSheet, setCatSheet] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [focus, setFocus] = useState(false);
  const [cardOpen, setCardOpen] = useState(null); // { id, inicio? }
  const [newCard, setNewCard] = useState(false);
  const [aba, setAbaState] = useState(() => { const a = localStorage.getItem('fin_pl_aba'); return a === 'resumo' || a === 'cartoes' ? a : 'planilha'; }); // 'planilha' (Lançamentos) | 'cartoes' | 'resumo'
  const [cardsOpen, setCardsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [pagEdit, setPagEdit] = useState(null); // { card, fatura, pagamento? }
  // aba Cartões: filtros e edição direta de compras
  const [ccMes, setCcMes] = useState(null); // fatura (mês) escolhida; null = a aberta
  const [ccCard, setCcCard] = useState('');
  const [ccCat, setCcCat] = useState('');
  const [ccQ, setCcQ] = useState('');
  const [compraEdit, setCompraEdit] = useState(null); // { compra?, card, fatura? }
  const [ccCatsOpen, setCcCatsOpen] = useState(null);
  const [resTab, setResTab] = useState('geral'); // aba do Resumo: 'geral' ou a chave da categoria // lista de cartões (botão 💳 em Despesas)
  const setAba = (a) => { setAbaState(a); try { localStorage.setItem('fin_pl_aba', a); } catch { /* */ } };
  const [tool, setTool] = useState(null); // null | 'pintar'
  // Tela cheia: reduz a tabela inteira (como o zoom do Excel) até todas as colunas caberem
  const wrapRef = useRef(null);
  const tableRef = useRef(null);
  const [fitZoom, setFitZoom] = useState(1);
  // 'fit' = ajusta à largura da tela; número = zoom escolhido pela pessoa (não é refeito sozinho)
  const [zoomPref, setZoomPrefState] = useState(() => { const z = Number(localStorage.getItem('fin_pl_zoom')); return z > 0 ? z : 'fit'; });
  const setZoomPref = (z) => { setZoomPrefState(z); try { if (z === 'fit') localStorage.removeItem('fin_pl_zoom'); else localStorage.setItem('fin_pl_zoom', String(z)); } catch { /* */ } };
  const [brush, setBrush] = useState({ bg: PINTURAS[0], b: false, erase: false });
  const painting = useRef(false);
  useEffect(() => {
    const up = () => { painting.current = false; };
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, []);

  // Tela cheia: só a tabela do ano. Usa a tela cheia do navegador quando disponível.
  const enterFocus = () => {
    setFocus(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
  };
  const exitFocus = () => {
    setFocus(false);
    setTool(null);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  };
  useEffect(() => {
    if (!focus) return;
    const onFs = () => { if (!document.fullscreenElement) setFocus(false); };
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.sheet-overlay')) setFocus(false); };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('keydown', onKey); };
  }, [focus]);
  const dragRef = useRef(null);

  const anoKey = `ano_${ano}`;
  const { categorias, custom_categories: cfgs, valores, notas, checks, item_colors: itemColors, item_groups: itemGroups } = data;

  const sections = useMemo(() => [
    ...BASE_SECTIONS,
    ...Object.keys(cfgs).map((name) => ({
      key: name, label: name, op: cfgs[name].operacao, color: cfgs[name].cor, custom: true,
      Icon: cfgs[name].operacao === 'soma' ? TrendingUp : TrendingDown, sym: cfgs[name].operacao === 'soma' ? '↗' : '↘', falta: 'Pendente', feito: 'confirmado',
    })),
  ], [cfgs]);
  const sectionOf = (key) => sections.find((s) => s.key === key);
  const allItemNames = useMemo(() => Object.values(categorias).flat(), [categorias]);
  const cardOfItem = (item) => settings.cartoes.find((c) => `cartao:${c.id}` === settings.itens?.[item]?.pagamento);
  const cardByInvoice = (item) => settings.cartoes.find((c) => c.item === item);
  // fatura com compras lançadas no cartão: o valor é calculado, a célula só abre o detalhe
  const lockedInvoice = () => false; // a fatura aceita digitação (vira lançamento "Outros" no cartão)

  // ---------- Leitura ----------
  const valIn = (ak, pk, item) => parseMoney(valores[ak]?.[pk]?.[item]);
  const checkedIn = (ak, pk, item) => !!checks[ak]?.[pk]?.[item];
  // Previsto (teto) fica em "valores"; ao confirmar, o check guarda true (= previsto) ou o valor real (texto)
  const realIn = (ak, pk, item) => { const c = checks[ak]?.[pk]?.[item]; return typeof c === 'string' ? parseMoney(c) : valIn(ak, pk, item); };
  const realRaw = (pk, item) => { const c = checks[anoKey]?.[pk]?.[item]; return typeof c === 'string' ? c : raw(pk, item); };
  const temReal = (pk, item) => typeof checks[anoKey]?.[pk]?.[item] === 'string';
  const val = (pk, item) => valIn(anoKey, pk, item);
  const raw = (pk, item) => valores[anoKey]?.[pk]?.[item] ?? '';
  const isChecked = (pk, item) => checkedIn(anoKey, pk, item);
  const nota = (pk, item) => notas[anoKey]?.[pk]?.[item] || '';
  const fmtOf = (pk, item) => settings.formatos?.[anoKey]?.[pk]?.[item];
  // Formatação da célula (cor de fundo e negrito), como numa planilha
  const setFormat = (pk, item, f) => update('settings', (st) => {
    const fm = clone(st.formatos || {});
    fm[anoKey] = fm[anoKey] || {}; fm[anoKey][pk] = fm[anoKey][pk] || {};
    if (!f || (!f.bg && !f.b)) delete fm[anoKey][pk][item]; else fm[anoKey][pk][item] = f;
    return { ...st, formatos: fm };
  });
  const paintCell = (pk, item) => {
    if (brush.erase) return setFormat(pk, item, null);
    const cur = fmtOf(pk, item) || {};
    setFormat(pk, item, { ...cur, ...(brush.bg ? { bg: brush.bg } : {}), b: brush.b || undefined });
  };

  // filtros: 'todos' = real do que foi confirmado + previsto do resto · 'validados' = só o real confirmado
  //          'pendentes' = previsto do que falta confirmar · 'previsto' = teto de tudo
  const totalIn = (ak, pk, items = [], filtro = 'todos') => items.reduce((acc, it) => {
    if (isOnCard(settings, it)) return acc;
    const c = checkedIn(ak, pk, it);
    if (filtro === 'validados' && !c) return acc;
    if (filtro === 'pendentes' && c) return acc;
    if (filtro === 'previsto' || !c) return acc + valIn(ak, pk, it);
    return acc + realIn(ak, pk, it);
  }, 0);
  const total = (pk, items, filtro) => totalIn(anoKey, pk, items, filtro);
  const ownSaldoIn = (ak, pk, filtro = 'todos') => sections.reduce((acc, s) => {
    const t = totalIn(ak, pk, categorias[s.key], filtro);
    return s.op === 'soma' ? acc + t : acc - t;
  }, 0);

  // Saldo remanescente: o confirmado acumulado de todos os períodos anteriores entra no período seguinte
  const carry = useMemo(() => {
    const out = Array(P).fill(0);
    if (!settings.remanescente) return out;
    const years = Object.keys(valores).map((k) => Number(k.replace('ano_', ''))).filter((y) => !isNaN(y) && y < ano);
    let acc = 0;
    for (let y = Math.min(ano, ...years); y < ano; y++) periods.forEach((p) => { acc += ownSaldoIn(`ano_${y}`, p.key, 'validados'); });
    periods.forEach((p, i) => { out[i] = acc; acc += ownSaldoIn(anoKey, p.key, 'validados'); });
    return out;
  }, [data, ano, settings.periodo, settings.remanescente]); // eslint-disable-line react-hooks/exhaustive-deps

  const saldo = (i, filtro = 'todos') => ownSaldoIn(anoKey, periods[i].key, filtro) + carry[i];
  const saldoAcumulado = (i) => periods.slice(0, i + 1).reduce((a, p) => a + ownSaldoIn(anoKey, p.key), 0) + (settings.remanescente ? carry[0] : 0);

  // período seguinte (atravessa o ano)
  const nextPeriod = (i) => (i + 1 < P ? { ak: anoKey, pk: periods[i + 1].key } : { ak: `ano_${ano + 1}`, pk: periods[0].key });
  const reservaPara = (i) => {
    const { ak, pk } = nextPeriod(i);
    return allItemNames.filter((it) => settings.itens?.[it]?.reserva).reduce((a, it) => a + valIn(ak, pk, it), 0);
  };
  const metaInfo = (item) => {
    const meta = settings.itens?.[item]?.meta;
    if (!meta) return null;
    let acc = 0;
    Object.keys(valores).forEach((ak) => Object.keys(valores[ak] || {}).forEach((pk) => { if (checkedIn(ak, pk, item)) acc += Math.abs(valIn(ak, pk, item)); }));
    return { meta, acc, pct: Math.min(100, Math.round((acc / meta) * 100)) };
  };

  // ---------- Escrita ----------
  const setCell = (field, ak, pk, item, value) => update(field, (prev) => {
    const y = { ...(prev[ak] || {}) };
    const m = { ...(y[pk] || {}) };
    if (value === undefined || value === '' || value === false) delete m[item]; else m[item] = value;
    y[pk] = m;
    return { ...prev, [ak]: y };
  });
  const setYearMonth = (field, pk, item, value) => setCell(field, anoKey, pk, item, value);
  const setRaw = (pk, item, text) => setYearMonth('valores', pk, item, text.replace(/[^\d.,-]/g, ''));
  const fmtInput = (text) => { const n = parseUserMoney(text); return n === null ? '' : fmtNum(n); };
  const commitValor = (pk, item, text) => {
    const card = cardByInvoice(item);
    if (card) return commitFatura(card, pk, item, text);
    setYearMonth('valores', pk, item, text && String(text).trim() ? fmtInput(text) : '');
  };
  // Valor digitado na fatura do cartão: entra como lançamento "Outros" na fatura daquele mês
  function commitFatura(card, pk, item, text) {
    const mes = periods.find((x) => x.key === pk)?.mes ?? 0;
    const f = { y: ano, m: mes };
    const n = parseUserMoney(text) || 0;
    const alvoPk = periodoDaFatura(settings, card, mes);
    updateMany((prev) => {
      const atual = totaisDoCartao(prev.settings, card)[`${anoKey}|${alvoPk}`] || 0; // o que a célula mostrava antes de digitar
      const next = { ...prev.settings, compras: comprasComValorDaPlanilha(card, prev.settings.compras, f, n, atual) };
      const v = sincronizarFaturas(prev.settings, next, prev.valores);
      const y = { ...(v[anoKey] || {}) };
      const tp = { ...(y[alvoPk] || {}) };
      if (n) tp[item] = fmtNum(n); else delete tp[item];
      y[alvoPk] = tp;
      if (pk !== alvoPk && y[pk]) { const o = { ...y[pk] }; delete o[item]; y[pk] = o; } // quinzena "errada": o valor vai para a da fatura
      return { settings: next, valores: { ...v, [anoKey]: y } };
    });
  }
  const toggleCheck = (pk, item) => setYearMonth('checks', pk, item, !isChecked(pk, item));
  // Valor real digitado numa célula confirmada (o previsto/teto continua guardado)
  const commitReal = (pk, item, text) => {
    const n = parseUserMoney(text);
    if (n === null || Math.abs(n - val(pk, item)) < 0.005) return setYearMonth('checks', pk, item, true);
    setYearMonth('checks', pk, item, fmtNum(n));
  };
  const setNota = (pk, item, text) => setYearMonth('notas', pk, item, text.trim());
  const setItemCfg = (item, patch) => update('settings', (s) => {
    const cur = { ...(s.itens?.[item] || {}), ...patch };
    Object.keys(cur).forEach((k) => { if (cur[k] === '' || cur[k] === false || cur[k] === null || cur[k] === undefined) delete cur[k]; });
    const itens = { ...(s.itens || {}) };
    if (Object.keys(cur).length) itens[item] = cur; else delete itens[item];
    return { ...s, itens };
  });

  const snapshot = () => clone({ categorias, item_colors: itemColors, item_groups: itemGroups, valores, notas, checks, custom_categories: cfgs, settings });
  const restore = (snap) => updateMany(() => snap);
  const nameTaken = (name, except) => allItemNames.some((n) => n.toLowerCase() === name.toLowerCase() && n !== except);

  const addNewItem = ({ tipo, nome, cor, valor, aplicar, pagamento }) => {
    updateMany((prev) => {
      const out = { categorias: { ...prev.categorias, [tipo]: [...(prev.categorias[tipo] || []), nome] } };
      if (cor) out.item_colors = { ...prev.item_colors, [tipo]: { ...(prev.item_colors[tipo] || {}), [nome]: cor } };
      if (pagamento) out.settings = { ...prev.settings, itens: { ...prev.settings.itens, [nome]: { pagamento } } };
      const n = parseUserMoney(valor);
      if (n !== null && n !== 0) {
        const y = { ...(prev.valores[anoKey] || {}) };
        const ps = aplicar === 'seguintes' ? periods.slice(pIdx) : aplicar === 'todos' ? periods : [periods[pIdx]];
        ps.forEach((p) => { y[p.key] = { ...(y[p.key] || {}), [nome]: fmtNum(n) }; });
        out.valores = { ...prev.valores, [anoKey]: y };
      }
      return out;
    });
    toast(`"${nome}" adicionado em ${sectionOf(tipo)?.label}.`);
  };

  const renameItem = (tipo, oldName, newName) => {
    const nome = newName.trim();
    if (!nome || nome === oldName) return true;
    if (nameTaken(nome, oldName)) { toast('Já existe um item com esse nome (em alguma categoria).', { type: 'error' }); return false; }
    const moveKeys = (obj) => {
      const out = clone(obj);
      Object.values(out).forEach((y) => Object.values(y || {}).forEach((m) => { if (m && m[oldName] !== undefined) { m[nome] = m[oldName]; delete m[oldName]; } }));
      return out;
    };
    const moveMap = (obj) => { const out = clone(obj); if (out[tipo]?.[oldName] !== undefined) { out[tipo][nome] = out[tipo][oldName]; delete out[tipo][oldName]; } return out; };
    updateMany((prev) => {
      const s = clone(prev.settings);
      if (s.itens?.[oldName]) { s.itens[nome] = s.itens[oldName]; delete s.itens[oldName]; }
      s.cartoes = s.cartoes.map((c) => (c.item === oldName ? { ...c, item: nome } : c));
      if (s.formatos) s.formatos = moveKeys(s.formatos);
      return {
        categorias: { ...prev.categorias, [tipo]: prev.categorias[tipo].map((i) => (i === oldName ? nome : i)) },
        valores: moveKeys(prev.valores), notas: moveKeys(prev.notas), checks: moveKeys(prev.checks),
        item_colors: moveMap(prev.item_colors), item_groups: moveMap(prev.item_groups), settings: s,
      };
    });
    return true;
  };

  const removeItems = (tipo, items, silent) => {
    const snap = snapshot();
    updateMany((prev) => {
      const strip = (obj) => { const out = clone(obj); Object.values(out).forEach((y) => Object.values(y || {}).forEach((m) => items.forEach((it) => { if (m) delete m[it]; }))); return out; };
      const ic = clone(prev.item_colors); const ig = clone(prev.item_groups); const s = clone(prev.settings);
      items.forEach((it) => { if (ic[tipo]) delete ic[tipo][it]; if (ig[tipo]) delete ig[tipo][it]; delete s.itens[it]; });
      if (s.formatos) s.formatos = strip(s.formatos);
      s.cartoes = s.cartoes.filter((c) => !items.includes(c.item));
      return {
        categorias: { ...prev.categorias, [tipo]: prev.categorias[tipo].filter((i) => !items.includes(i)) },
        valores: strip(prev.valores), notas: strip(prev.notas), checks: strip(prev.checks), item_colors: ic, item_groups: ig, settings: s,
      };
    });
    if (!silent) toast(items.length === 1 ? `"${items[0]}" excluído.` : `${items.length} itens excluídos.`, { action: { label: 'Desfazer', onClick: () => restore(snap) } });
  };

  const setItemColor = (tipo, item, cor) => update('item_colors', (prev) => {
    const out = { ...prev, [tipo]: { ...(prev[tipo] || {}) } };
    if (cor) out[tipo][item] = cor; else delete out[tipo][item];
    return out;
  });
  const moveItem = (tipo, item, dir) => update('categorias', (prev) => {
    const list = [...prev[tipo]]; const i = list.indexOf(item); const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return prev;
    [list[i], list[j]] = [list[j], list[i]];
    return { ...prev, [tipo]: list };
  });
  const dropItem = (tipo, targetIdx) => {
    const d = dragRef.current; dragRef.current = null;
    if (!d || d.tipo !== tipo || d.index === targetIdx) return;
    update('categorias', (prev) => { const list = [...prev[tipo]]; const [m] = list.splice(d.index, 1); list.splice(targetIdx, 0, m); return { ...prev, [tipo]: list }; });
  };

  const repeatForward = (item, fromIdx, override) => {
    const v = override !== undefined ? fmtInput(override) : raw(periods[fromIdx].key, item);
    update('valores', (prev) => {
      const y = { ...(prev[anoKey] || {}) };
      periods.slice(fromIdx + 1).forEach((p) => { y[p.key] = { ...(y[p.key] || {}) }; if (v) y[p.key][item] = v; else delete y[p.key][item]; });
      return { ...prev, [anoKey]: y };
    });
    toast(`Valor repetido até ${periods[P - 1].short}.`);
  };

  // Parcelamento: divide o total em N meses a partir deste período (pode atravessar o ano)
  const parcelar = (item, fromIdx, totalText, n) => {
    const tot = parseUserMoney(totalText);
    if (!tot || n < 2) return;
    const parcela = Math.round((tot / n) * 100) / 100;
    const step = quinz ? 2 : 1;
    const snap = snapshot();
    updateMany((prev) => {
      const v = clone(prev.valores); const no = clone(prev.notas);
      for (let k = 0; k < n; k++) {
        const abs = fromIdx + k * step;
        const ak = `ano_${ano + Math.floor(abs / P)}`;
        const pk = periods[abs % P].key;
        v[ak] = v[ak] || {}; v[ak][pk] = { ...(v[ak][pk] || {}), [item]: fmtNum(parcela) };
        no[ak] = no[ak] || {}; no[ak][pk] = { ...(no[ak][pk] || {}), [item]: `Parcela ${k + 1}/${n}` };
      }
      return { valores: v, notas: no };
    });
    toast(`${n}x de ${fmtBRL(parcela)} lançadas.`, { action: { label: 'Desfazer', onClick: () => restore(snap) } });
  };

  const clearYear = (item) => {
    const snap = snapshot();
    ['valores', 'checks', 'notas'].forEach((f) => update(f, (prev) => {
      const y = clone(prev[anoKey] || {}); Object.values(y).forEach((m) => { delete m[item]; }); return { ...prev, [anoKey]: y };
    }));
    toast(`Valores de ${ano} limpos.`, { action: { label: 'Desfazer', onClick: () => restore(snap) } });
  };

  const copyPrev = () => {
    const cur = periods[pIdx];
    const prevAk = pIdx === 0 ? `ano_${ano - 1}` : anoKey;
    const prevP = pIdx === 0 ? periods[P - 1] : periods[pIdx - 1];
    const src = valores[prevAk]?.[prevP.key] || {};
    const dst = valores[anoKey]?.[cur.key] || {};
    const toCopy = allItemNames.filter((it) => src[it] && !dst[it]);
    if (!toCopy.length) { toast(`Nada para copiar: ${prevP.short} está vazio ou os itens já têm valor.`); return; }
    const snap = snapshot();
    update('valores', (prev) => {
      const y = { ...(prev[anoKey] || {}) }; const m = { ...(y[cur.key] || {}) };
      toCopy.forEach((it) => { m[it] = src[it]; }); y[cur.key] = m;
      return { ...prev, [anoKey]: y };
    });
    toast(`${toCopy.length} valor(es) copiados de ${prevP.short}.`, { action: { label: 'Desfazer', onClick: () => restore(snap) } });
  };

  const groupSelected = (tipo, items) => {
    if (items.length < 2) return toast('Selecione pelo menos 2 itens para agrupar.');
    const gid = 'grupo_' + Date.now();
    updateMany((prev) => {
      const list = prev.categorias[tipo]; const first = list.findIndex((i) => items.includes(i));
      const ordered = list.filter((i) => items.includes(i)); const rest = list.filter((i) => !items.includes(i));
      rest.splice(Math.min(first, rest.length), 0, ...ordered);
      const ig = clone(prev.item_groups); ig[tipo] = ig[tipo] || {}; items.forEach((it) => { ig[tipo][it] = gid; });
      return { categorias: { ...prev.categorias, [tipo]: rest }, item_groups: ig };
    });
    setSelection(null); toast('Itens agrupados.');
  };
  const ungroupSelected = (tipo, items) => {
    update('item_groups', (prev) => { const ig = clone(prev); items.forEach((it) => { if (ig[tipo]) delete ig[tipo][it]; }); return ig; });
    setSelection(null);
  };

  // ---------- Categorias customizadas ----------
  const saveCategory = ({ nome, op, cor }, editName) => {
    const name = nome.trim();
    if (!name) return 'Digite um nome.';
    const reserved = ['rendas', 'gastos', 'despesas', 'investimentos'];
    const exists = Object.keys(categorias).some((c) => c.toLowerCase() === name.toLowerCase() && c !== editName);
    if (exists || (reserved.includes(name.toLowerCase()) && name !== editName)) return 'Essa categoria já existe.';
    if (!editName) {
      updateMany((prev) => ({ custom_categories: { ...prev.custom_categories, [name]: { operacao: op, cor } }, categorias: { ...prev.categorias, [name]: [] } }));
      toast(`Categoria "${name}" criada.`);
      return null;
    }
    updateMany((prev) => {
      const rekey = (obj) => { const out = {}; Object.keys(obj).forEach((k) => { out[k === editName ? name : k] = obj[k]; }); return out; };
      const cc = rekey(prev.custom_categories); cc[name] = { operacao: op, cor };
      return { custom_categories: cc, categorias: rekey(prev.categorias), item_colors: rekey(prev.item_colors), item_groups: rekey(prev.item_groups) };
    });
    return null;
  };
  const deleteCategory = async (name) => {
    const n = (categorias[name] || []).length;
    const ok = await confirm({ title: `Excluir "${name}"?`, message: n ? `Os ${n} itens desta categoria e seus valores também serão removidos.` : 'A categoria está vazia.', danger: true, confirmLabel: 'Excluir' });
    if (!ok) return;
    const snap = snapshot();
    removeItems(name, categorias[name] || [], true);
    updateMany((prev) => {
      const cc = { ...prev.custom_categories }; delete cc[name];
      const cat = { ...prev.categorias }; delete cat[name];
      return { custom_categories: cc, categorias: cat };
    });
    setCatSheet(null);
    setTimeout(() => toast(`Categoria "${name}" excluída.`, { action: { label: 'Desfazer', onClick: () => restore(snap) } }), 50);
  };

  // ---------- Personalização: troca mensal <-> quinzenal convertendo os valores ----------
  const switchPeriodo = async (novo) => {
    if (novo === settings.periodo) return;
    const toQ = novo === 'quinzenal';
    const ok = await confirm({
      title: toQ ? 'Dividir em quinzenas?' : 'Voltar para mensal?',
      message: toQ ? 'Os valores mensais que já existem vão para a 1ª quinzena de cada mês. Dá para desfazer em seguida.' : 'Os valores das duas quinzenas serão somados em um valor por mês. Um mês só fica marcado como pago se as duas quinzenas estavam marcadas.',
      confirmLabel: toQ ? 'Dividir' : 'Juntar',
    });
    if (!ok) return;
    const snap = snapshot();
    updateMany((prev) => {
      // tira os totais das faturas calculadas antes de converter; recoloca no formato novo depois
      const semCompras = { ...prev.settings, compras: [] };
      const v = clone(sincronizarFaturas(prev.settings, semCompras, prev.valores)); const c = clone(prev.checks); const n = clone(prev.notas);
      Object.keys(v).concat(Object.keys(c), Object.keys(n)).filter((x, i, arr) => arr.indexOf(x) === i).forEach((ak) => {
        MESES.forEach((m) => {
          if (toQ) {
            [v, c, n].forEach((obj) => { if (obj[ak]?.[m]) { obj[ak][`${m}.1`] = { ...obj[ak][m], ...(obj[ak][`${m}.1`] || {}) }; delete obj[ak][m]; } });
          } else {
            const items = new Set([...Object.keys(v[ak]?.[`${m}.1`] || {}), ...Object.keys(v[ak]?.[`${m}.2`] || {}), ...Object.keys(n[ak]?.[`${m}.1`] || {}), ...Object.keys(n[ak]?.[`${m}.2`] || {})]);
            if (!items.size) return;
            v[ak] = v[ak] || {}; c[ak] = c[ak] || {}; n[ak] = n[ak] || {};
            const mv = { ...(v[ak][m] || {}) }; const mc = { ...(c[ak][m] || {}) }; const mn = { ...(n[ak][m] || {}) };
            items.forEach((it) => {
              const a = parseMoney(v[ak][`${m}.1`]?.[it]); const b = parseMoney(v[ak][`${m}.2`]?.[it]);
              if (a || b) mv[it] = fmtNum(a + b);
              const has1 = v[ak][`${m}.1`]?.[it] !== undefined; const has2 = v[ak][`${m}.2`]?.[it] !== undefined;
              if ((!has1 || c[ak][`${m}.1`]?.[it]) && (!has2 || c[ak][`${m}.2`]?.[it]) && (has1 || has2)) mc[it] = true;
              const notes = [n[ak][`${m}.1`]?.[it], n[ak][`${m}.2`]?.[it]].filter(Boolean);
              if (notes.length) mn[it] = notes.join(' · ');
            });
            v[ak][m] = mv; c[ak][m] = mc; n[ak][m] = mn;
            [v, c, n].forEach((obj) => { delete obj[ak][`${m}.1`]; delete obj[ak][`${m}.2`]; });
          }
        });
      });
      const novoS = { ...prev.settings, periodo: novo };
      return { valores: sincronizarFaturas({ ...novoS, compras: [] }, novoS, v), checks: c, notas: n, settings: novoS };
    });
    setPIdx(currentPeriodIndex({ periodo: novo }));
    toast(toQ ? 'Planilha agora é quinzenal.' : 'Planilha agora é mensal.', { action: { label: 'Desfazer', onClick: () => { restore(snap); setPIdx(currentPeriodIndex(settings)); } } });
  };

  const saveCard = (card) => {
    updateMany((prev) => {
      const exists = prev.settings.cartoes.some((c) => c.id === card.id);
      const cartoes = exists ? prev.settings.cartoes.map((c) => (c.id === card.id ? card : c)) : [...prev.settings.cartoes, card];
      const out = { settings: { ...prev.settings, cartoes } };
      out.valores = sincronizarFaturas(prev.settings, out.settings, prev.valores);
      const all = Object.values(prev.categorias).flat();
      if (card.item && !all.includes(card.item)) {
        out.categorias = { ...prev.categorias, Gastos: [card.item, ...(prev.categorias.Gastos || [])] };
        out.item_colors = { ...prev.item_colors, Gastos: { ...(prev.item_colors.Gastos || {}), [card.item]: card.cor } };
      }
      return out;
    });
  };
  const deleteCard = (id) => updateMany((prev) => {
    const s = prev.settings;
    const next = {
      ...s, cartoes: s.cartoes.filter((c) => c.id !== id), compras: (s.compras || []).filter((c) => c.cartao !== id),
      itens: Object.fromEntries(Object.entries(s.itens || {}).map(([k, v]) => [k, v.pagamento === `cartao:${id}` ? { ...v, pagamento: '' } : v])),
    };
    return { settings: next, valores: sincronizarFaturas(s, next, prev.valores) };
  });
  // Compras no cartão: a planilha recebe só o total de cada fatura
  const setCompras = (fn) => updateMany((prev) => {
    const next = { ...prev.settings, compras: fn(prev.settings.compras || []) };
    return { settings: next, valores: sincronizarFaturas(prev.settings, next, prev.valores) };
  });
  const saveCompra = (c, aprender) => {
    const isNew = !(settings.compras || []).some((x) => x.id === c.id);
    setCompras((list) => (isNew ? [...list, c] : list.map((x) => (x.id === c.id ? c : x))));
    if (aprender) update('settings', (s) => ({
      ...s, cartaoRegras: { ...(s.cartaoRegras || {}), [aprender.chave]: aprender.categoria },
      cartaoNomes: aprender.nome ? { ...(s.cartaoNomes || {}), [aprender.chave]: aprender.nome } : s.cartaoNomes,
    }));
    toast(isNew ? `Compra de ${fmtBRL(c.valor)} lançada${c.parcelas > 1 ? ` em ${c.parcelas}×` : ''}.` : 'Compra atualizada.');
  };
  const deleteCompra = (c) => {
    const snap = settings.compras || [];
    setCompras((list) => list.filter((x) => x.id !== c.id));
    toast('Compra excluída.', { action: { label: 'Desfazer', onClick: () => setCompras(() => snap) } });
  };
  const importarFatura = (r) => {
    updateMany((prev) => {
      // limite lido do PDF atualiza o cartão
      const cartoes = r.limiteLido ? prev.settings.cartoes.map((c) => (c.id === r.cartao ? { ...c, limite: r.limiteLido } : c)) : prev.settings.cartoes;
      const next = { ...prev.settings, cartoes, compras: r.compras, cartaoRegras: r.regras, cartaoNomes: r.nomes };
      // fatura importada = valor real: a célula da fatura (e dos pagamentos antecipados) já entra com check
      const card = next.cartoes.find((c) => c.id === r.cartao);
      const ch = clone(prev.checks || {});
      const marca = (ak, pk) => { ch[ak] = ch[ak] || {}; ch[ak][pk] = ch[ak][pk] || {}; ch[ak][pk][card.item] = true; };
      if (card) {
        r.faturas.forEach((f) => marca(`ano_${f.y}`, periodoDaFatura(next, card, f.m)));
        (r.compras || []).forEach((c) => { if (c.tipo === 'pagamento' && c.cartao === card.id && c.fatura && r.faturas.some((f) => f.y === c.fatura.y && f.m === c.fatura.m)) marca(`ano_${c.data.slice(0, 4)}`, periodoDaData(next, c.data)); });
      }
      return { settings: next, valores: sincronizarFaturas(prev.settings, next, prev.valores), checks: ch };
    });
    toast(`${r.n} lançamento(s) importado(s) em ${r.faturas.length === 1 ? `${faturaLabel(r.fatura, true)}` : `${r.faturas.length} faturas`} · ${fmtBRL(r.total)}.`);
  };
  const saveCartaoCats = (list) => update('settings', (s) => ({ ...s, cartaoCats: list }));
  const faturaNaPlanilha = (card, f) => valIn(`ano_${f.y}`, periodoDaFatura(settings, card, f.m), card.item);
  // fatura que cai num período da planilha (para abrir o detalhe a partir da célula)
  const abrirFatura = (card, p) => setCardOpen({ id: card.id, inicio: { y: ano, m: p.mes } });

  // ---------- Exportar CSV ----------
  const exportCSV = () => {
    const f = (n) => n.toFixed(2).replace('.', ',');
    const rows = [['Categoria', 'Item', ...periods.map((p) => p.short), 'Total']];
    sections.forEach((s) => (categorias[s.key] || []).forEach((it) => {
      const vals = periods.map((p) => val(p.key, it));
      rows.push([s.label, it, ...vals.map(f), f(vals.reduce((a, b) => a + b, 0))]);
    }));
    rows.push(['', 'SALDO', ...periods.map((_, i) => f(saldo(i))), '']);
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `planilha-${ano}.csv`; a.click(); setMoreOpen(false);
  };

  const totalItems = allItemNames.length;
  const curYear = new Date().getFullYear();
  const curP = currentPeriodIndex(settings);

  // ---------- Resumo ----------
  const resumo = (idxs) => {
    const sum = (key, filtro) => idxs.reduce((a, i) => a + total(periods[i].key, categorias[key], filtro), 0);
    return {
      rendas: sum('Rendas'), rendasOk: sum('Rendas', 'validados'),
      gastos: sum('Gastos'), gastosOk: sum('Gastos', 'validados'),
      invest: sum('Investimentos'), investOk: sum('Investimentos', 'validados'),
      saldo: view === 'mes' ? saldo(pIdx) : idxs.reduce((a, i) => a + ownSaldoIn(anoKey, periods[i].key), 0) + carry[idxs[0] || 0],
      saldoOk: view === 'mes' ? saldo(pIdx, 'validados') : idxs.reduce((a, i) => a + ownSaldoIn(anoKey, periods[i].key, 'validados'), 0) + carry[idxs[0] || 0],
    };
  };
  // Colunas visíveis: trimestre, semestre ou ano inteiro
  const curMes = periods[pIdx].mes;
  const blockLen = view === 'mes' ? 1 : view === 'tri' ? 3 : view === 'sem' ? 6 : 12;
  const blockStart = view === 'mes' ? curMes : view === 'tri' ? triIdx * 3 : view === 'sem' ? semIdx * 6 : 0;
  const shown = periods.map((p, i) => ({ p, i })).filter(({ p }) => p.mes >= blockStart && p.mes < blockStart + blockLen);
  const shownMonths = MESES.slice(blockStart, blockStart + blockLen);
  const NC = shown.length;
  // No computador/tablet tudo é tabela (inclusive o mês); no celular o mês vira lista de cartões
  // Celular em Trimestre/Semestre/Ano: leitura vertical (Por mês / Por item) em vez da grade
  const mobileBlock = !isDesktop && view !== 'mes' && !focus;
  const isTable = (view !== 'mes' || isDesktop || focus) && !mobileBlock;
  const single = view === 'mes' && !quinz; // mês mensal: uma coluna só, sem coluna "Total" repetida
  const blockLabel = view === 'mes' ? `${isDesktop ? MESES_LONGOS[curMes] : MESES[curMes]} ${ano}` : view === 'tri' ? `${triIdx + 1}º tri ${ano}` : view === 'sem' ? `${semIdx + 1}º sem ${ano}` : `${ano}`;
  const stepBlock = (d) => {
    if (view === 'tri') { let t = triIdx + d; if (t < 0) { t = 3; setAno(ano - 1); } else if (t > 3) { t = 0; setAno(ano + 1); } setTriIdx(t); }
    else if (view === 'sem') { let t = semIdx + d; if (t < 0) { t = 1; setAno(ano - 1); } else if (t > 1) { t = 0; setAno(ano + 1); } setSemIdx(t); }
    else if (view === 'mes') stepMonth(d);
    else setAno(ano + d);
  };
  const blockToday = () => { setAno(curYear); setTriIdx(Math.floor(nowM / 3)); setSemIdx(Math.floor(nowM / 6)); };
  const r = resumo(view === 'mes' && !isDesktop ? [pIdx] : shown.map((x) => x.i));
  // Ajuste automático à largura: só quando a tabela muda ou a janela muda de tamanho.
  // Zoom do navegador (Ctrl +/−, pinça) muda o devicePixelRatio e NÃO dispara novo ajuste.
  const fitOn = isTable && isDesktop;
  useEffect(() => {
    if (!fitOn) return;
    let dpr = window.devicePixelRatio;
    const fitNow = () => {
      const w = wrapRef.current; const t = tableRef.current;
      if (!w || !t) return;
      const prev = t.style.zoom;
      t.style.zoom = 1;
      const natural = t.scrollWidth;
      const avail = w.clientWidth - 2;
      t.style.zoom = prev;
      setFitZoom(natural <= avail + 4 ? 1 : Math.max(0.5, avail / natural));
    };
    const onResize = () => { if (window.devicePixelRatio !== dpr) { dpr = window.devicePixelRatio; return; } fitNow(); };
    const id = requestAnimationFrame(fitNow);
    window.addEventListener('resize', onResize);
    return () => { cancelAnimationFrame(id); window.removeEventListener('resize', onResize); };
  }, [fitOn, focus, NC, ano, view, settings.periodo, totalItems]);
  const zoom = !fitOn ? 1 : zoomPref === 'fit' ? fitZoom : zoomPref;
  // A caixa da tabela vai até o fim da tela: rola por dentro nos dois sentidos, com o Saldo sempre visível
  useEffect(() => {
    if (!fitOn || focus) return;
    const el = wrapRef.current;
    const size = () => {
      const w = el; if (!w) return;
      const main = w.closest('.main');
      const top = w.getBoundingClientRect().top + (main ? main.scrollTop - main.getBoundingClientRect().top : 0);
      const avail = (main ? main.clientHeight : window.innerHeight) - top - 16;
      w.style.maxHeight = `${Math.max(320, avail)}px`;
    };
    const id = requestAnimationFrame(size);
    window.addEventListener('resize', size);
    return () => { cancelAnimationFrame(id); window.removeEventListener('resize', size); if (el) el.style.maxHeight = ''; };
  }, [fitOn, focus, view, totalItems, settings.cartoes.length]);
  const zoomStep = (d) => setZoomPref(Math.round(Math.max(0.5, Math.min(1.6, zoom + d)) * 10) / 10);
  const zoomCtl = fitOn && view !== 'mes' && totalItems > 0 && (
    <div className="zoom-ctl" role="group" aria-label="Zoom da tabela">
      <button onClick={() => zoomStep(-0.1)} aria-label="Diminuir" title="Diminuir"><Minus size={14} /></button>
      <span className="num">{Math.round(zoom * 100)}%</span>
      <button onClick={() => zoomStep(0.1)} aria-label="Ampliar" title="Ampliar para ler melhor"><Plus size={14} /></button>
      <button className={`zoom-fit ${zoomPref === 'fit' ? 'on' : ''}`} onClick={() => setZoomPref('fit')} title="Ajustar a tabela à largura da tela">Ajustar</button>
    </div>
  );

  const goToday = () => { setAno(curYear); setPIdx(curP); };
  // Navegação por mês (mantém a quinzena escolhida no celular)
  function stepMonth(d) {
    const q = periods[pIdx].q || 1;
    let m = periods[pIdx].mes + d; let y = ano;
    if (m < 0) { m = 11; y -= 1; } else if (m > 11) { m = 0; y += 1; }
    if (y !== ano) setAno(y);
    setPIdx(quinz ? m * 2 + (q - 1) : m);
  }
  const cur = periods[pIdx];

  const cellProps = (s, item, p, i) => ({
    value: isChecked(p.key, item) ? realRaw(p.key, item) : raw(p.key, item), checked: isChecked(p.key, item),
    // confirmado: em cima o valor real, embaixo (cinza) o previsto
    teto: isChecked(p.key, item) && (temReal(p.key, item) || raw(p.key, item)) ? raw(p.key, item) || '0,00' : '', onCommitReal: (t) => commitReal(p.key, item, t), note: nota(p.key, item), tint: itemColors[s.key]?.[item],
    isNow: ano === curYear && i === curP, sec: s, onCard: !!cardOfItem(item), col: i, item, mes: p.short,
    onChange: (t) => setRaw(p.key, item, t), onCommit: (t) => commitValor(p.key, item, t), onToggle: () => toggleCheck(p.key, item),
    onMenu: () => setCellSheet({ tipo: s.key, item, pIdx: i }),
    fmt: fmtOf(p.key, item), tool,
    locked: lockedInvoice(item), onOpenCard: () => abrirFatura(cardByInvoice(item), p),
    onToolDown: () => { if (tool === 'pintar') { painting.current = true; paintCell(p.key, item); } },
    onToolEnter: () => { if (tool === 'pintar' && painting.current) paintCell(p.key, item); },
  });
  const compact = focus || (fitOn && NC > 6); // muitas colunas: números sem "R$" para caber mais
  const fm = compact ? fmtNum : fmtBRL;

  // Campo de valor do celular: antes de confirmar edita o previsto; depois, o valor real
  const moneyInput = (pk, it, cls, aria) => {
    if (isChecked(pk, it)) {
      const v = realRaw(pk, it);
      return (
        <span className="real-wrap">
          <input key={v} className={cls} inputMode="decimal" placeholder="0,00" defaultValue={v} aria-label={`${aria} (valor real)`}
            onFocus={(e) => e.target.select()} onBlur={(e) => { if (e.target.value !== v) commitReal(pk, it, e.target.value); }} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />
          {(temReal(pk, it) || raw(pk, it)) && <small className="teto-mini">prev. {raw(pk, it) || '0,00'}</small>}
        </span>
      );
    }
    return <input className={cls} inputMode="decimal" placeholder="0,00" value={raw(pk, it)} onChange={(e) => setRaw(pk, it, e.target.value)}
      onFocus={(e) => e.target.select()} onBlur={(e) => commitValor(pk, it, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} aria-label={aria} />;
  };
  // ---------- Celular: valores de um item em um mês (1 ou 2 quinzenas) ----------
  const renderMiniCells = (s, it, pis) => (
    <span className="mq-cells">
      {pis.map(({ p, i }) => {
        const c = isChecked(p.key, it);
        const inv = cardByInvoice(it);
        return (
          <span key={p.key} className={`mq-cell ${c ? 'on' : ''} ${ano === curYear && i === curP ? 'now' : ''}`} style={{ '--sec': s.color }}>
            <button className="mq-check" onClick={() => toggleCheck(p.key, it)} aria-label={c ? `Desmarcar ${it} em ${p.short}` : `Confirmar ${it} em ${p.short}`}>{c && <Check size={11} strokeWidth={3.5} />}</button>
            {inv && lockedInvoice(it)
              ? <button className="mq-input cell-locked" onClick={() => abrirFatura(inv, p)}>{raw(p.key, it) || '0,00'}</button>
              : moneyInput(p.key, it, 'mq-input num', `${it} em ${p.long}`)}
            {quinz && <small>{p.q}ª</small>}
          </span>
        );
      })}
    </span>
  );
  const monthsOfBlock = shownMonths.map((nome, k) => {
    const mi = blockStart + k;
    const pis = shown.filter(({ p }) => p.mes === mi);
    const secs = sections.map((s) => ({ ...s, t: pis.reduce((a, { p }) => a + total(p.key, categorias[s.key] || []), 0) })).filter((s) => (categorias[s.key] || []).length);
    const own = pis.reduce((a, { p }) => a + ownSaldoIn(anoKey, p.key), 0) + (settings.remanescente ? carry[pis[0]?.i || 0] : 0);
    let done = 0; let all = 0;
    pis.forEach(({ p }) => allItemNames.forEach((it) => { if (val(p.key, it)) { all += 1; if (isChecked(p.key, it)) done += 1; } }));
    return { mi, nome, pis, secs, saldo: own, done, all };
  });
  const renderMobileBlock = () => (
    <div className={`mob-block ${quinz ? 'quinz-mob' : ''}`}>
      <div className="mob-sum">
        <div><small>Rendas</small><strong className="num inc">{fmtBRL(r.rendas)}</strong></div>
        <div><small>Despesas</small><strong className="num exp">{fmtBRL(r.gastos)}</strong></div>
        <div><small>Saldo</small><strong className={`num ${r.saldo < 0 ? 'neg' : 'pos'}`}>{fmtBRL(r.saldo)}</strong></div>
      </div>
      <Segmented value={mobView} onChange={setMobView} options={[{ value: 'mes', label: 'Por mês' }, { value: 'item', label: 'Por item' }]} />

      {mobView === 'mes' ? monthsOfBlock.map((m) => {
        const open = openMes === m.mi;
        const isNowM = ano === curYear && m.mi === nowM;
        return (
          <section key={m.mi} className={`mob-month ${open ? 'open' : ''} ${isNowM ? 'now' : ''}`}>
            <button className="mob-month-head" onClick={() => setOpenMes(open ? null : m.mi)} aria-expanded={open}>
              <span className="mm-title"><strong>{MESES_LONGOS[m.mi]}</strong>{isNowM && <em>atual</em>}<small>{m.all ? `${m.done}/${m.all} confirmados` : 'sem valores'}</small></span>
              <span className={`mm-saldo num ${m.saldo < 0 ? 'neg' : 'pos'}`}>{fmtBRL(m.saldo)}</span>
              <ChevronDown size={18} className={open ? 'rot' : ''} />
            </button>
            <div className="mm-secs">
              {m.secs.map((s) => <span key={s.key} style={{ '--sec': s.color }}><i>{s.sym || '•'}</i>{s.label}<b className="num">{fmtNum(s.t)}</b></span>)}
            </div>
            {m.all > 0 && <div className="mm-bar"><span style={{ width: `${Math.round((m.done / m.all) * 100)}%` }} /></div>}
            {open && (
              <div className="mm-body">
                {sections.map((s) => {
                  const items = categorias[s.key] || [];
                  if (!items.length) return null;
                  return (
                    <div key={s.key} className="mm-sec" style={{ '--sec': s.color }}>
                      <span className="mm-sec-title"><span className="sec-sym">{s.sym}</span>{s.label}</span>
                      {items.map((it) => (
                        <div key={it} className="mq-row" style={{ '--ic': itemColors[s.key]?.[it] || s.color }}>
                          <button className="mq-name" onClick={() => setCellSheet({ tipo: s.key, item: it, pIdx: m.pis[0].i })}><span className="dot" />{it}</button>
                          {renderMiniCells(s, it, m.pis)}
                        </div>
                      ))}
                    </div>
                  );
                })}
                <button className="btn btn-ghost btn-sm" onClick={() => { setPIdx(m.pis[0].i); setView('mes'); }}>Abrir {MESES_LONGOS[m.mi]} na visão Mês</button>
              </div>
            )}
          </section>
        );
      }) : sections.map((s) => {
        const items = categorias[s.key] || [];
        if (!items.length) return null;
        const isCol = isCollapsed(s.key);
        return (
          <section key={s.key} className="mcard" style={{ '--sec': s.color }}>
            <header className="mcard-head">
              <button className="mcard-title" onClick={() => toggleCollapsed(s.key)} aria-expanded={!isCol}>
                <span className="mcard-ico sec-sym">{s.sym}</span>
                <span className="mcard-name">{s.label}<small>{items.length} item(ns)</small></span>
              </button>
              <strong className="num">{fmtBRL(shown.reduce((a, { p }) => a + total(p.key, items), 0))}</strong>
            </header>
            {!isCol && (
              <ul className="mlist">
                {items.map((it) => {
                  const porMes = monthsOfBlock.map((m) => ({ ...m, v: m.pis.reduce((a, { p }) => a + val(p.key, it), 0) }));
                  const tot = porMes.reduce((a, m) => a + m.v, 0);
                  const max = Math.max(...porMes.map((m) => Math.abs(m.v)), 1);
                  const key = `${s.key}|${it}`;
                  const open = openItem === key;
                  return (
                    <li key={it} className={`mi-row ${open ? 'open' : ''}`} style={{ '--ic': itemColors[s.key]?.[it] || s.color }}>
                      <button className="mi-head" onClick={() => setOpenItem(open ? null : key)} aria-expanded={open}>
                        <span className="mi-name"><span className="dot" />{it}</span>
                        <span className="mi-spark" aria-hidden="true">{porMes.map((m) => <i key={m.mi} style={{ height: `${Math.max(6, (Math.abs(m.v) / max) * 100)}%`, opacity: m.v ? 1 : 0.25 }} />)}</span>
                        <strong className="num">{fmtNum(tot)}</strong>
                      </button>
                      {open && (
                        <div className="mi-body">
                          {porMes.map((m) => (
                            <div key={m.mi} className="mq-row">
                              <span className="mq-name static">{MESES_LONGOS[m.mi]}</span>
                              {renderMiniCells(s, it, m.pis)}
                            </div>
                          ))}
                          <button className="btn btn-ghost btn-sm" onClick={() => setItemSheet({ tipo: s.key, item: it })}>Opções do item</button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
      <p className="table-hint">Toque no mês ou no item para ver e editar os valores · a bolinha marca como confirmado</p>
    </div>
  );

  // ---------- Aba Cartões ----------
  const cardSheets = () => (
    <>
      {cardsOpen && (
        <Sheet open onClose={() => setCardsOpen(false)} title="Cartões de crédito" subtitle="Despesas" size="lg">
          {renderCartoes()}
        </Sheet>
      )}
      {newCard && (
        <Sheet open onClose={() => setNewCard(false)} title="Novo cartão de crédito" subtitle="Planilha" size="md">
          <CardForm card={{ nome: '', limite: 0, fechamento: '', vencimento: '', cor: '#8B5CF6' }} onCancel={() => setNewCard(false)}
            onSave={(c) => { saveCard(c); setNewCard(false); toast(`Cartão ${c.nome} criado. Toque nele para lançar as compras.`); }} />
        </Sheet>
      )}
      {compraEdit && compraEdit.card && (
        <CompraSheet compra={compraEdit.compra} fatura={compraEdit.fatura} card={compraEdit.card} cards={settings.cartoes} settings={settings}
          onClose={() => setCompraEdit(null)} onManageCats={(focus) => setCcCatsOpen({ focus })} onSaveCats={saveCartaoCats}
          onSave={(c, aprender) => { saveCompra(c, aprender); setCompraEdit(null); }}
          onDelete={(c) => { deleteCompra(c); setCompraEdit(null); }} />
      )}
      {pagEdit && (
        <PagamentoSheet card={pagEdit.card} fatura={pagEdit.fatura} pagamento={pagEdit.pagamento} onClose={() => setPagEdit(null)}
          onSave={(pg) => { const isNew = !(settings.compras || []).some((x) => x.id === pg.id); setCompras((l) => (isNew ? [...l, pg] : l.map((x) => (x.id === pg.id ? pg : x)))); setPagEdit(null); toast('Pagamento registrado.'); }}
          onDelete={(pg) => { setCompras((l) => l.filter((x) => x.id !== pg.id)); setPagEdit(null); toast('Pagamento excluído.'); }} />
      )}
      {ccCatsOpen && <CategoriesSheet grupo={catsPessoais(settings)} focusId={ccCatsOpen.focus} onSave={saveCartaoCats} onClose={() => setCcCatsOpen(null)} />}
      {importOpen && settings.cartoes.length > 0 && (
        <ImportSheet cards={settings.cartoes} cardId={settings.cartoes[0].id} settings={settings} onClose={() => setImportOpen(false)} onImport={(r) => { importarFatura(r); setImportOpen(false); setCcMes(r.fatura); setCcCard(r.cartao); setCcCat(''); }} />
      )}
      {cardOpen && settings.cartoes.some((c) => c.id === cardOpen.id) && (
        <CardSheet key={cardOpen.id} card={settings.cartoes.find((c) => c.id === cardOpen.id)} cards={settings.cartoes} settings={settings} inicio={cardOpen.inicio}
          valorPlanilha={(f) => faturaNaPlanilha(settings.cartoes.find((c) => c.id === cardOpen.id), f)}
          onClose={() => setCardOpen(null)} onSaveCompra={saveCompra} onDeleteCompra={deleteCompra} onSaveCats={saveCartaoCats}
          onImport={importarFatura} onSaveCard={saveCard} onDeleteCard={async (id) => {
            if (!(await confirm({ title: 'Remover este cartão?', message: 'As compras lançadas nele também serão apagadas.', danger: true, confirmLabel: 'Remover' }))) return;
            deleteCard(id); setCardOpen(null);
          }} />
      )}
    </>
  );
  const abaTabs = !focus && (
    <div className="pl-tabs" role="tablist">
      <button role="tab" aria-selected={aba === 'planilha'} className={aba === 'planilha' ? 'on' : ''} onClick={() => setAba('planilha')}><Table2 size={16} /> Lançamentos</button>
      <button role="tab" aria-selected={aba === 'cartoes'} className={aba === 'cartoes' ? 'on' : ''} onClick={() => setAba('cartoes')}><CreditCard size={16} /> Cartões</button>
      <button role="tab" aria-selected={aba === 'resumo'} className={aba === 'resumo' ? 'on' : ''} onClick={() => setAba('resumo')}><ChartPie size={16} /> Resumo</button>
    </div>
  );
  const renderCartoes = () => {
    const compras = settings.compras || [];
    const pseudo = catsPessoais(settings);
    const fatMes = ccMes || (settings.cartoes[0] ? faturaAtual(settings.cartoes[0]) : { y: curYear, m: nowM });
    const cardsSel = settings.cartoes.filter((c) => !ccCard || c.id === ccCard);
    // tudo o que entrou nas faturas do mês escolhido (compras, parcelas, assinaturas, importados)
    const lanc = [];
    cardsSel.forEach((c) => itensDaFatura(c, compras, fatMes).forEach((x) => lanc.push({ ...x, card: c, l: labelOf(pseudo, x.compra.categoria) })));
    const totalMes = lanc.reduce((a, x) => a + x.valor, 0);
    const porCat = {};
    lanc.forEach((x) => { porCat[x.l.key] = porCat[x.l.key] || { ...x.l.cat, key: x.l.key, total: 0 }; porCat[x.l.key].total += x.valor; });
    const cats = Object.values(porCat).sort((a, b) => b.total - a.total);
    const q = ccQ.trim().toLowerCase();
    const lista = lanc.filter((x) => (!ccCat || x.l.key === ccCat) && (!q || `${x.compra.titulo} ${x.compra.descOriginal || ''} ${x.l.cat.nome} ${x.l.subName} ${x.compra.obs || ''}`.toLowerCase().includes(q)))
      .sort((a, b) => (b.compra.data || '').localeCompare(a.compra.data || ''));
    const totalLista = lista.reduce((a, x) => a + x.valor, 0);
    const recorrentes = compras.filter((c) => c.recorrente && settings.cartoes.some((k) => k.id === c.cartao));
    const totalCard = (c) => itensDaFatura(c, compras, fatMes).reduce((s, x) => s + x.valor, 0);
    // Fatura do mês: compras, estornos, o que foi pago antes e o que fica para o vencimento
    const brutas = lanc.filter((x) => x.valor > 0).reduce((a, x) => a + x.valor, 0);
    const estornos = lanc.filter((x) => x.valor < 0).reduce((a, x) => a + x.valor, 0);
    const pags = [];
    cardsSel.forEach((c) => pagamentosDaFatura(c, compras, fatMes).forEach((pg) => pags.push({ ...pg, card: c })));
    pags.sort((a, b) => a.data.localeCompare(b.data));
    const antecipado = pags.reduce((a, x) => a + x.valor, 0);
    const noVenc = totalMes - antecipado;
    return (
      <div className="cards-page">
        {settings.cartoes.length === 0 ? (
          <Empty icon="💳" title="Nenhum cartão cadastrado" text="Cadastre seus cartões para lançar as compras com categoria e parcelas. Na planilha entra só o total de cada fatura."
            action={<button className="btn btn-primary" onClick={() => setNewCard(true)}><Plus size={16} /> Novo cartão</button>} />
        ) : (
          <>
            <div className="cc-toolbar">
              <Stepper wide label={`Fatura de ${faturaLabel(fatMes, true)}`} onPrev={() => setCcMes(stepFatura(fatMes, -1))} onNext={() => setCcMes(stepFatura(fatMes, 1))} onLabelClick={() => setCcMes(null)} />
              <span className="cards-sum-actions">
                <button className="btn btn-ghost" onClick={() => setNewCard(true)}><Plus size={16} /> Cartão</button>
                <button className="btn btn-ghost" onClick={() => setImportOpen(true)}><Upload size={16} /> Importar fatura</button>
                <button className="btn btn-primary" onClick={() => setCompraEdit({ card: settings.cartoes.find((c) => c.id === ccCard) || settings.cartoes[0], fatura: fatMes })}><Plus size={16} /> Lançar compra</button>
              </span>
            </div>

            <div className="cc-chips">
              {settings.cartoes.length > 1 && (
                <button className={`cc-pick cc-pick-all ${!ccCard ? 'on' : ''}`} style={{ '--cc': 'var(--brand)' }} onClick={() => setCcCard('')}>
                  <span>Todos os cartões</span><strong className="num">{fmtBRL(settings.cartoes.reduce((a, c) => a + totalCard(c), 0))}</strong>
                </button>
              )}
              {settings.cartoes.map((c) => {
                const lim = situacaoLimite(c, compras);
                return (
                <span key={c.id} className={`cc-pick ${ccCard === c.id || settings.cartoes.length === 1 ? 'on' : ''}`} style={{ '--cc': c.cor || '#8B5CF6' }}>
                  <button className="cc-pick-main" onClick={() => setCcCard(ccCard === c.id ? '' : c.id)}>
                    <span><CreditCard size={14} /> {c.nome}</span><strong className="num">{fmtBRL(totalCard(c))}</strong>
                    {lim.limite > 0 ? (
                      <span className={`cc-lim lim-${lim.nivel}`} title={`Usado ${fmtBRL(lim.usado)} de ${fmtBRL(lim.limite)}`}>
                        <i><b style={{ width: `${Math.min(100, lim.pct)}%` }} /></i>
                        <em>{lim.nivel === 'estourado' ? 'Limite estourado' : `Livre ${fmtBRL(lim.livre)}`} · {lim.pct}%</em>
                      </span>
                    ) : <span className="cc-lim"><em>Defina o limite no ✎</em></span>}
                  </button>
                  <button className="cc-pick-gear" onClick={() => setCardOpen({ id: c.id, inicio: fatMes })} title={`Abrir ${c.nome}: fatura, limite e dados do cartão`} aria-label={`Abrir ${c.nome}`}><Pencil size={13} /></button>
                </span>
                );
              })}
            </div>

            {(() => {
              const ls = settings.cartoes.map((c) => ({ c, ...situacaoLimite(c, compras) })).filter((x) => x.limite > 0);
              if (!ls.length) return null;
              const tot = ls.reduce((a, x) => a + x.limite, 0); const us = ls.reduce((a, x) => a + x.usado, 0);
              const alertas = ls.filter((x) => x.nivel === 'alto' || x.nivel === 'estourado');
              return (
                <div className={`cc-limites ${alertas.length ? 'alerta' : ''}`}>
                  <div className="cc-limites-top">
                    <span><small>Limite usado</small><strong className="num">{fmtBRL(us)}</strong></span>
                    <span><small>Livre</small><strong className="num">{fmtBRL(tot - us)}</strong></span>
                    <span><small>Limite total</small><strong className="num">{fmtBRL(tot)}</strong></span>
                  </div>
                  <i className="cc-limbar"><b style={{ width: `${Math.min(100, Math.round((us / tot) * 100))}%` }} /></i>
                  {alertas.map((x) => <small key={x.c.id} className="cc-alerta">⚠️ {x.c.nome}: {x.nivel === 'estourado' ? `limite estourado (${fmtBRL(x.usado)} de ${fmtBRL(x.limite)})` : `${x.pct}% do limite usado · livre ${fmtBRL(x.livre)}`}</small>)}
                  <small className="muted">Conta a fatura fechada que ainda não venceu, a aberta e as parcelas futuras, menos o que já foi pago.</small>
                </div>
              );
            })()}

            {(lanc.length > 0 || pags.length > 0) && (
              <div className="cc-fatura">
                <div><small>Compras</small><strong className="num">{fmtBRL(brutas)}</strong></div>
                {estornos < 0 && <div><small>Estornos</small><strong className="num pos">{fmtBRL(estornos)}</strong></div>}
                <div><small>Total da fatura</small><strong className="num">{fmtBRL(totalMes)}</strong></div>
                <div><small>Pago antecipado</small><strong className="num pos">{antecipado ? `−${fmtBRL(antecipado)}` : fmtBRL(0)}</strong></div>
                <div className="cc-fatura-final"><small>No vencimento</small><strong className="num">{fmtBRL(noVenc)}</strong></div>
                <button className="btn btn-ghost btn-sm cc-pag-add" onClick={() => setPagEdit({ card: settings.cartoes.find((c) => c.id === ccCard) || settings.cartoes[0], fatura: fatMes })}><Plus size={14} /> Pagamento antecipado</button>
                {pags.length > 0 && (
                  <ul className="cc-pags">
                    {pags.map((pg) => (
                      <li key={pg.id}><button onClick={() => setPagEdit({ card: pg.card, fatura: fatMes, pagamento: pg })}>
                        <span>💸 {fmtDataCurta(pg.data)}{settings.cartoes.length > 1 ? ` · ${pg.card.nome}` : ''}</span><b className="num">{fmtBRL(pg.valor)}</b>
                      </button></li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {cats.length > 0 && (
              <div className="chip-scroll">
                <button className={`chip chip-list ${!ccCat ? 'on' : 'off-soft'}`} style={{ '--c': 'var(--brand)' }} onClick={() => setCcCat('')}>Todas · {fmtBRL(totalMes)}</button>
                {cats.map((c) => <button key={c.key} className={`chip chip-list ${ccCat === c.key ? 'on' : 'off-soft'}`} style={{ '--c': c.cor }} onClick={() => setCcCat(ccCat === c.key ? '' : c.key)}><span>{c.icone}</span>{c.nome} · {fmtBRL(c.total)}</button>)}
              </div>
            )}

            <section className="exp-month">
              <header className="cc-list-head">
                <span>{lista.length} lançamento(s){ccCat || q ? ' (filtrado)' : ''} · <b className="num">{fmtBRL(totalLista)}</b></span>
                <div className="search cc-search"><Search size={15} /><input placeholder="Buscar compra…" value={ccQ} onChange={(e) => setCcQ(e.target.value)} /></div>
              </header>
              {lista.length === 0 ? (
                <p className="muted small pad-y">{lanc.length ? 'Nada com esse filtro.' : `Nenhuma compra na fatura de ${faturaLabel(fatMes, true).toLowerCase()}. Importe a fatura ou lance uma compra.`}</p>
              ) : (
                <ul className="exp-list">
                  {lista.map((x) => (
                    <li key={`${x.compra.id}-${x.k}`} className="exp-row">
                      <button className="exp-main" onClick={() => setCompraEdit({ compra: x.compra, card: x.card })}>
                        <span className="exp-cat" style={{ '--c': x.l.cat.cor }}>{x.l.cat.icone}</span>
                        <span className="exp-text">
                          <strong>{x.compra.titulo || x.l.cat.nome}</strong>
                          <small className="exp-catline" style={{ '--c': x.l.cat.cor }}>{x.l.cat.nome}{x.l.subName ? ` › ${x.l.subName}` : ''}</small>
                          <small>{settings.cartoes.length > 1 && <span className="cc-chip" style={{ '--cc': x.card.cor || '#8B5CF6' }}>{x.card.nome}</span>} {fmtDataCurta(x.compra.data)}{x.recorrente ? ' · 🔁 mensal' : x.n > 1 ? ` · parcela ${x.k}/${x.n}` : ''}{x.compra.obs ? ` · ${x.compra.obs}` : ''}{x.compra.descOriginal && x.compra.titulo !== x.compra.descOriginal ? ` · ${x.compra.descOriginal}` : ''}</small>
                        </span>
                        <span className="exp-amt"><strong className={`num ${x.valor < 0 ? 'pos' : ''}`}>{fmtBRL(x.valor)}</strong>{x.n > 1 && <small className="muted">total {fmtBRL(x.compra.valor)}</small>}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {recorrentes.length > 0 && (
              <section className="exp-month">
                <header><span>🔁 Assinaturas e mensalidades</span><span className="num muted">{fmtBRL(recorrentes.reduce((a, x) => a + Number(x.valor), 0))} por mês</span></header>
                <ul className="exp-list">
                  {recorrentes.map((x) => {
                    const card = settings.cartoes.find((k) => k.id === x.cartao);
                    const l = labelOf(pseudo, x.categoria);
                    return (
                      <li key={x.id} className="exp-row">
                        <button className="exp-main" onClick={() => setCompraEdit({ compra: x, card })}>
                          <span className="exp-cat" style={{ '--c': l.cat.cor }}>{l.cat.icone}</span>
                          <span className="exp-text">
                            <strong>{x.titulo || l.cat.nome}</strong>
                            <small className="exp-catline" style={{ '--c': l.cat.cor }}>{l.cat.nome}{l.subName ? ` › ${l.subName}` : ''}</small>
                            <small><span className="cc-chip" style={{ '--cc': card.cor || '#8B5CF6' }}>{card.nome}</span> {x.ate ? `até ${faturaLabel(x.ate)}` : 'sem data para acabar'}</small>
                          </span>
                          <span className="exp-amt"><strong className="num">{fmtBRL(x.valor)}</strong><small className="muted">por mês</small></span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    );
  };

  // ---------- Aba Resumo: totais do período por categoria ----------
  const renderResumo = () => {
    const idxs = shown.map((x) => x.i);
    const rr = resumo(idxs);
    const somaItem = (it, filtro) => shown.reduce((a, { p }) => {
      if (isOnCard(settings, it)) return a;
      const c = isChecked(p.key, it);
      if (filtro === 'ok' && !c) return a;
      return a + (c ? realIn(anoKey, p.key, it) : val(p.key, it));
    }, 0);
    // Fatura do cartão aberta por categoria: o que foi comprado entra na categoria certa (ex.: condomínio → Casa)
    const pseudoR = catsPessoais(settings);
    const mesesR = [...new Set(shown.map(({ p }) => p.mes))];
    const abrirCartao = (card, v, ok) => {
      const cats = {};
      mesesR.forEach((m) => itensDaFatura(card, settings.compras, { y: ano, m }).forEach((x) => {
        const l = labelOf(pseudoR, x.compra.categoria);
        const k = `n:${l.cat.nome.toLowerCase()}`; // mesmo nome de item da planilha (ex.: Mercado) soma junto
        cats[k] = cats[k] || { it: l.cat.nome, icone: l.cat.icone, key: k, v: 0, cor: l.cat.cor, cartoes: new Set(), subs: {} };
        cats[k].v += x.valor;
        cats[k].cartoes.add(card.nome);
        const nomeSub = l.subName || '';
        if (nomeSub) cats[k].subs[nomeSub] = (cats[k].subs[nomeSub] || 0) + x.valor;
      }));
      const lista = Object.values(cats);
      const soma = lista.reduce((a, x) => a + x.v, 0);
      const frac = v ? ok / v : 0;
      lista.forEach((x) => { x.ok = x.v * frac; });
      return { lista, resto: v - soma };
    };
    const secs = sections.map((s) => {
      const brutos = [];
      (categorias[s.key] || []).forEach((it) => {
        const v = somaItem(it); const ok = somaItem(it, 'ok');
        const card = cardByInvoice(it);
        if (card && s.op !== 'soma') {
          const { lista, resto } = abrirCartao(card, v, ok);
          if (lista.length) {
            lista.forEach((x) => brutos.push(x));
            if (Math.abs(resto) > 0.005) brutos.push({ it: `${it} (sem detalhe)`, key: it, v: resto, ok: v ? ok * (resto / v) : 0, cor: itemColors[s.key]?.[it] || s.color, cartao: true });
            return;
          }
        }
        brutos.push({ it, key: `n:${it.toLowerCase()}`, v, ok, cor: itemColors[s.key]?.[it] || s.color });
      });
      // junta a mesma categoria vinda de cartões diferentes
      const porKey = {};
      brutos.forEach((x) => {
        const a = porKey[x.key];
        if (!a) { porKey[x.key] = { ...x, cartoes: x.cartoes ? new Set(x.cartoes) : null, subs: { ...(x.subs || {}) } }; return; }
        a.v += x.v; a.ok += x.ok;
        if (x.icone && !a.icone) { a.icone = x.icone; }
        if (x.cartoes && !a.cartoes) a.cartoes = new Set();
        if (x.cartoes) x.cartoes.forEach((n) => a.cartoes.add(n));
        Object.entries(x.subs || {}).forEach(([n, v]) => { a.subs[n] = (a.subs[n] || 0) + v; });
      });
      const items = Object.values(porKey).filter((x) => Math.abs(x.v) > 0.005).sort((a, b) => b.v - a.v);
      const t = items.reduce((a, x) => a + x.v, 0);
      const ok = items.reduce((a, x) => a + x.ok, 0);
      return { ...s, items, t, ok, max: items[0]?.v || 1 };
    }).filter((s) => (categorias[s.key] || []).length);
    const saidas = secs.filter((s) => s.op !== 'soma').reduce((a, s) => a + s.t, 0);
    const ativa = secs.find((s) => s.key === resTab);
    const tab = ativa ? resTab : 'geral';
    const cartoesNoPeriodo = settings.cartoes.map((c) => {
      const ms = [...new Set(shown.map(({ p }) => p.mes))];
      return { c, v: ms.reduce((a, m) => a + Math.abs(faturaNaPlanilha(c, { y: ano, m })), 0) };
    }).filter((x) => x.v);
    return (
      <div className="resumo-page">
        <div className="folder-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'geral'} className={tab === 'geral' ? 'on' : ''} style={{ '--sec': 'var(--brand)' }} onClick={() => setResTab('geral')}>Visão geral</button>
          {secs.map((s) => (
            <button key={s.key} role="tab" aria-selected={tab === s.key} className={tab === s.key ? 'on' : ''} style={{ '--sec': s.color }} onClick={() => setResTab(s.key)}>
              <span className="sec-sym">{s.sym}</span>{s.label}
            </button>
          ))}
        </div>
        <div className="folder-panel" style={{ '--sec': ativa ? ativa.color : 'var(--brand)' }}>
          {tab === 'geral' ? (
            <>
              <div className="kpis">
                <div className="kpi" style={{ '--k': 'var(--inc)' }}><span className="kpi-label"><TrendingUp size={15} /> Rendas</span><strong className="kpi-value num">{fmtBRL(rr.rendas)}</strong><span className="kpi-sub">confirmado {fmtBRL(rr.rendasOk)}</span></div>
                <div className="kpi" style={{ '--k': 'var(--exp)' }}><span className="kpi-label"><TrendingDown size={15} /> Despesas</span><strong className="kpi-value num">{fmtBRL(rr.gastos)}</strong><span className="kpi-sub">confirmado {fmtBRL(rr.gastosOk)}</span></div>
                <div className="kpi" style={{ '--k': 'var(--inv)' }}><span className="kpi-label"><PiggyBank size={15} /> Investimentos</span><strong className="kpi-value num">{fmtBRL(rr.invest)}</strong><span className="kpi-sub">confirmado {fmtBRL(rr.investOk)}</span></div>
                <div className={`kpi kpi-saldo ${rr.saldo < 0 ? 'neg' : ''}`}><span className="kpi-label">Saldo · {blockLabel}</span><strong className="kpi-value num">{fmtBRL(rr.saldo)}</strong><span className="kpi-sub">confirmado {fmtBRL(rr.saldoOk)}</span></div>
              </div>
              {rr.rendas > 0 && (
                <div className="res-split" title="Para onde foi o que entrou">
                  {secs.filter((s) => s.op !== 'soma' && s.t > 0).map((s) => <span key={s.key} style={{ width: `${Math.min(100, (s.t / Math.max(rr.rendas, saidas)) * 100)}%`, background: s.color }} title={`${s.label}: ${fmtBRL(s.t)}`} />)}
                </div>
              )}
              <ul className="res-lines">
                {secs.map((s) => (
                  <li key={s.key} style={{ '--sec': s.color }}>
                    <button onClick={() => setResTab(s.key)}>
                      <span className="sec-sym">{s.sym}</span>
                      <span className="res-title"><strong>{s.label}</strong><small>confirmado {fmtBRL(s.ok)}{s.op === 'soma' ? '' : rr.rendas ? ` · ${Math.round((s.t / rr.rendas) * 100)}% das rendas` : ''}</small></span>
                      <strong className="num res-total">{fmtBRL(s.t)}</strong>
                      <ChevronRight size={16} className="muted" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <header className="res-head">
                <span className="mcard-ico sec-sym">{ativa.sym}</span>
                <span className="res-title"><strong>{ativa.label} · {blockLabel}</strong><small>{ativa.items.length} item(ns) com valor · confirmado {fmtBRL(ativa.ok)} · falta {fmtBRL(ativa.t - ativa.ok)}</small></span>
                <strong className="num res-total">{fmtBRL(ativa.t)}</strong>
                {ativa.key === 'Gastos' && <button className="icon-btn icon-btn-outline sec-card-btn" onClick={() => setCardsOpen(true)} title="Cartões de crédito" aria-label="Cartões de crédito"><CreditCard size={18} /></button>}
              </header>
              {ativa.t > 0 && <div className="res-okbar"><span style={{ width: `${Math.round((ativa.ok / ativa.t) * 100)}%` }} /></div>}
              {ativa.items.length === 0 ? <p className="muted small pad-y">Nada lançado neste período.</p> : (
                <ul className="rank res-rank">
                  {ativa.items.map((x) => (
                    <li key={x.key}>
                      <div className="rank-top"><span>{x.icone ? <span className="res-ico">{x.icone}</span> : <span className="dot" style={{ background: x.cor }} />}{x.it}{(x.cartoes || x.cartao) && <span className="res-cc" title={x.cartoes ? `No cartão: ${[...x.cartoes].join(', ')}` : 'Fatura do cartão'}><CreditCard size={12} /></span>}</span><span className="num">{fmtBRL(x.v)} <small className="muted">{ativa.t ? Math.round((x.v / ativa.t) * 100) : 0}%</small></span></div>
                      <div className="rank-bar"><span style={{ width: `${(Math.max(0, x.v) / ativa.max) * 100}%`, background: x.cor }} /></div>
                      {x.subs && Object.keys(x.subs).length > 0 && <small className="res-subs">{Object.entries(x.subs).sort((a, b) => b[1] - a[1]).map(([n, v]) => `${n} ${fmtBRL(v)}`).join(' · ')}</small>}
                    </li>
                  ))}
                </ul>
              )}
              {ativa.key === 'Gastos' && cartoesNoPeriodo.length > 0 && (
                <div className="res-cards">
                  <span className="field-label">Faturas dos cartões no período</span>
                  {cartoesNoPeriodo.map(({ c, v }) => (
                    <button key={c.id} className="res-card-line" style={{ '--cc': c.cor || '#8B5CF6' }} onClick={() => setCardOpen({ id: c.id, inicio: { y: ano, m: shown[0].p.mes } })}>
                      <CreditCard size={15} /><span>{c.nome}</span><strong className="num">{fmtBRL(v)}</strong>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  if (aba === 'cartoes' && !focus) {
    return (
      <div className="page">
        {abaTabs}
        <div className="folder-panel cards-panel">{renderCartoes()}</div>
        {cardSheets()}
      </div>
    );
  }

  if (aba === 'resumo' && !focus) {
    return (
      <div className="page">
        {abaTabs}
        <div className="toolbar">
          <Segmented value={view} onChange={setView} options={[{ value: 'mes', label: 'Mês' }, { value: 'sem', label: 'Semestre' }, { value: 'ano', label: 'Ano' }]} />
          <Stepper wide={view !== 'ano'} label={blockLabel} onPrev={() => stepBlock(-1)} onNext={() => stepBlock(1)} onLabelClick={view === 'mes' ? goToday : blockToday} />
        </div>
        {renderResumo()}
        {cardSheets()}
      </div>
    );
  }

  return (
    <div className={`page ${isTable ? 'page-fill' : ''} ${fitOn && !focus ? 'flow' : ''} ${view === 'mes' ? 'view-mes' : ''} ${focus ? 'focus-mode' : ''}`}>
      {abaTabs}
      {focus && (
        <div className="focus-bar">
          <Stepper wide={view !== 'ano'} label={blockLabel} onPrev={() => stepBlock(-1)} onNext={() => stepBlock(1)} onLabelClick={view === 'mes' ? goToday : blockToday} />
          <span className={`focus-saldo ${r.saldo < 0 ? 'neg' : 'pos'}`}>Saldo: <strong className="num">{fmtBRL(r.saldo)}</strong></span>
          {zoomCtl}
          <div className="toolbar-end">
            <button className="btn btn-ghost btn-sm hide-sm" onClick={() => setAddItem({ tipo: 'Gastos' })}><Plus size={15} /> Item</button>
            <button className="btn btn-primary btn-sm" onClick={exitFocus}><Minimize2 size={15} /> Sair da tela cheia</button>
          </div>
        </div>
      )}
      <div className="toolbar">
        <Segmented value={view} onChange={setView} options={[{ value: 'mes', label: 'Mês' }, { value: 'sem', label: 'Semestre' }, { value: 'ano', label: 'Ano' }]} />
        <Stepper wide={view !== 'ano'} label={blockLabel} onPrev={() => stepBlock(-1)} onNext={() => stepBlock(1)} onLabelClick={view === 'mes' ? goToday : blockToday} />
        <div className="toolbar-end">
          {zoomCtl}
          <button className="btn btn-ghost" onClick={enterFocus} title="Mostrar só a tabela, ocupando a tela inteira"><Maximize2 size={16} /><span className="hide-sm">Tela cheia</span></button>
          <button className="btn btn-ghost hide-sm" onClick={() => setConfigOpen(true)}><SlidersHorizontal size={16} /> Personalizar</button>
          <button className="btn btn-primary hide-sm" onClick={() => setAddItem({ tipo: 'Gastos' })}><Plus size={16} /> Item</button>
          <button className="icon-btn icon-btn-outline" onClick={() => setMoreOpen(true)} aria-label="Mais opções"><MoreHorizontal size={18} /></button>
        </div>
      </div>

      {isTable && totalItems > 0 && (
        <div className="sheet-tools">
          <button className={`tool-btn ${tool === 'pintar' ? 'on' : ''}`} onClick={() => setTool(tool === 'pintar' ? null : 'pintar')} title="Pintar células (clique ou arraste)"><Paintbrush size={16} /><span>Pintar</span></button>
          {tool === 'pintar' && (
            <div className="paint-palette">
              {PINTURAS.map((c) => (
                <button key={c} className={`paint-sw ${!brush.erase && brush.bg === c ? 'on' : ''}`} style={{ '--fill': c }} onClick={() => setBrush({ ...brush, bg: c, erase: false })} aria-label={`Cor ${c}`} />
              ))}
              <button className={`paint-sw none ${!brush.erase && !brush.bg ? 'on' : ''}`} onClick={() => setBrush({ ...brush, bg: null, erase: false })} title="Sem cor (só negrito)" aria-label="Sem cor"><X size={12} /></button>
              <button className={`tool-btn sm ${brush.b && !brush.erase ? 'on' : ''}`} onClick={() => setBrush({ ...brush, b: !brush.b, erase: false })} title="Negrito"><Bold size={15} /></button>
              <button className={`tool-btn sm ${brush.erase ? 'on' : ''}`} onClick={() => setBrush({ ...brush, erase: !brush.erase })} title="Borracha: limpa cor e negrito"><Eraser size={15} /><span>Borracha</span></button>
            </div>
          )}
          {tool ? <span className="tool-hint">{brush.erase ? 'Clique ou arraste para limpar' : 'Clique ou arraste sobre as células'} · <button className="btn-link" onClick={() => setTool(null)}>Concluir</button></span>
            : isDesktop && <span className="tool-legend">
              <span><i className="lg-check" /> confirmado</span>
              <span><i className="lg-note" /> tem anotação</span>
              <span><i className="lg-now" /> período atual</span>
              <span className="muted">Clique para digitar · botão direito: anotação, cor e parcelar</span>
            </span>}
        </div>
      )}

      {totalItems === 0 ? (
        <Empty icon="🧾" title="Sua planilha está vazia" text="Comece adicionando suas rendas e contas fixas — salário, aluguel, internet… Depois é só marcar o que já foi pago."
          action={<button className="btn btn-primary" onClick={() => setAddItem({ tipo: 'Rendas' })}><Plus size={16} /> Adicionar primeiro item</button>} />
      ) : mobileBlock ? renderMobileBlock() : !isTable ? (
        <div className="month-view">
          {quinz && (
            <Segmented value={String(periods[pIdx].q)} onChange={(q) => setPIdx(curMes * 2 + Number(q) - 1)} options={[{ value: '1', label: '1ª quinzena' }, { value: '2', label: '2ª quinzena' }]} />
          )}
          {sections.map((s) => {
            const items = categorias[s.key] || [];
            if (!items.length && s.custom) return null;
            const t = total(cur.key, items);
            const falta = total(cur.key, items, 'pendentes');
            const doneCount = items.filter((it) => isChecked(cur.key, it)).length;
            const isCol = isCollapsed(s.key);
            return (
              <section key={s.key} className="mcard" style={{ '--sec': s.color }}>
                <header className="mcard-head">
                  <button className="mcard-title" onClick={() => toggleCollapsed(s.key)} aria-expanded={!isCol}>
                    <span className="mcard-ico sec-sym">{s.sym}</span>
                    <span className="mcard-name">{s.label}<small>{doneCount}/{items.length} {s.feito}{doneCount === 1 ? '' : 's'}</small></span>
                  </button>
                  <strong className="num">{fmtBRL(t + (s.key === 'Rendas' && settings.remanescente ? carry[pIdx] : 0))}</strong>
                  {s.key === 'Gastos' && <button className="icon-btn sm sec-card-btn" onClick={() => setCardsOpen(true)} title="Cartões de crédito" aria-label="Cartões de crédito"><CreditCard size={16} /></button>}
                  <button className="icon-btn sm" onClick={() => setSectionSheet(s.key)} aria-label={`Opções de ${s.label}`}><MoreHorizontal size={16} /></button>
                </header>
                {!isCol && (
                  <ul className="mlist">
                    {s.key === 'Rendas' && settings.remanescente && (
                      <li className="mrow carry-row"><span className="mcheck on"><Undo2 size={13} /></span><span className="mname"><span>Saldo anterior</span><small>Confirmado dos períodos anteriores</small></span><strong className="num minput-static">{fmtBRL(carry[pIdx])}</strong></li>
                    )}
                    {items.map((it) => {
                      const c = isChecked(cur.key, it);
                      const n = nota(cur.key, it);
                      const card = cardOfItem(it);
                      const invoiceOf = cardByInvoice(it);
                      const mi = metaInfo(it);
                      return (
                        <li key={it} className={`mrow ${c ? 'done' : ''} ${card ? 'on-card' : ''}`} style={{ '--ic': itemColors[s.key]?.[it] || s.color }}>
                          <button className={`mcheck ${c ? 'on' : ''}`} onClick={() => toggleCheck(cur.key, it)} aria-label={c ? `Desmarcar ${it}` : `Marcar ${it} como ${s.feito}`}>{c && <Check size={14} strokeWidth={3.5} />}</button>
                          <button className="mname" onClick={() => setCellSheet({ tipo: s.key, item: it, pIdx })}>
                            <span>{it}</span>
                            {(n || card || invoiceOf || settings.itens?.[it]?.reserva) && (
                              <small>
                                {invoiceOf && <span className="tag"><CreditCard size={11} /> fatura</span>}
                                {card && <span className="tag"><CreditCard size={11} /> {card.nome}</span>}
                                {settings.itens?.[it]?.reserva && <span className="tag"><Reserve size={11} /> reserva</span>}
                                {n && <><StickyNote size={11} /> {n}</>}
                              </small>
                            )}
                            {mi && <span className="meta-line"><span className="meta-bar"><span style={{ width: `${mi.pct}%` }} /></span>{mi.pct}% de {fmtBRL(mi.meta)}</span>}
                          </button>
                          {invoiceOf && lockedInvoice(it) ? <button className="minput num cell-locked" onClick={() => abrirFatura(invoiceOf, cur)}>{raw(cur.key, it) || '0,00'}</button> : moneyInput(cur.key, it, 'minput num', `Valor de ${it}`)}
                        </li>
                      );
                    })}
                    {items.length === 0 && <li className="mrow-empty">Nenhum item em {s.label.toLowerCase()}.</li>}
                  </ul>
                )}
                {items.length > 0 && falta > 0 && <footer className="mcard-foot"><span>{s.falta}</span><strong className="num">{fmtBRL(falta)}</strong></footer>}
              </section>
            );
          })}
          <div className={`saldo-card ${saldo(pIdx) < 0 ? 'neg' : ''}`}>
            <div><span>Saldo {quinz ? 'da quinzena' : `de ${cur.long}`}</span><strong className="num">{fmtBRL(saldo(pIdx))}</strong></div>
            <div><span>Confirmado</span><strong className="num">{fmtBRL(saldo(pIdx, 'validados'))}</strong></div>
            {reservaPara(pIdx) > 0
              ? <div><span>Reservar p/ {(pIdx + 1 < P ? periods[pIdx + 1] : periods[0]).short}</span><strong className="num">{fmtBRL(reservaPara(pIdx))}</strong></div>
              : <div><span>Acumulado {ano}</span><strong className="num">{fmtBRL(saldoAcumulado(pIdx))}</strong></div>}
          </div>
          <p className="table-hint">Toque no círculo para marcar como pago · toque no nome para anotação, parcelar e opções</p>
        </div>
      ) : (
        <div className="sheet-table-wrap" ref={wrapRef}>
          <table ref={tableRef} style={zoom !== 1 ? { zoom } : undefined} className={`ptable ${quinz ? 'quinz' : ''} ${single ? 'single' : ''} ${compact ? 'compact' : ''} ${view === 'mes' ? 'ptable-mes' : ''} ${tool ? `tooling tooling-${tool}` : ''}`}>
            <colgroup>
              <col className="c-item" />
              {shown.map(({ p }) => <col key={p.key} className="c-mes" />)}
              {!single && <col className="c-total" />}
            </colgroup>
            <thead>
              {quinz && (
                <tr className="head-months">
                  <th className="sticky-col" rowSpan={2}>Categorias</th>
                  {shownMonths.map((m, k) => <th key={m} colSpan={2} className={ano === curYear && Math.floor(curP / 2) === blockStart + k ? 'is-now' : ''}>{view === 'mes' ? `${MESES_LONGOS[blockStart + k]} ${ano}` : m}</th>)}
                  <th className="col-total" rowSpan={2}>Total</th>
                </tr>
              )}
              <tr className={quinz ? 'head-sub' : ''}>
                {!quinz && <th className="sticky-col">Categorias</th>}
                {shown.map(({ p, i }) => <th key={p.key} className={ano === curYear && i === curP ? 'is-now' : ''}>{quinz ? (view === 'mes' ? `${p.q}ª quinzena` : `${p.q}ª`) : view === 'mes' ? `${MESES_LONGOS[p.mes]} ${ano}` : p.short}</th>)}
                {!quinz && <th className="col-total">Total</th>}
              </tr>
            </thead>
            <tbody>
              {sections.map((s) => {
                const items = categorias[s.key] || [];
                const isCol = isCollapsed(s.key);
                return (
                  <Fragment key={s.key}>
                    <tr className="sec-row" style={{ '--sec': s.color }}>
                      <td className="sticky-col">
                        <div className="sec-head">
                          <button className="sec-toggle" onClick={() => toggleCollapsed(s.key)} aria-expanded={!isCol}>
                            {isCol ? <ChevronRight size={16} /> : <ChevronDown size={16} />}<span className="sec-sym">{s.sym}</span><span>{s.label}</span><span className="count">{items.length}</span>
                          </button>
                          {s.key === 'Gastos' && <button className="icon-btn sm sec-card-btn" onClick={() => setCardsOpen(true)} title="Cartões de crédito" aria-label="Cartões de crédito"><CreditCard size={16} /></button>}
                          <button className="icon-btn sm" onClick={() => setSectionSheet(s.key)} aria-label={`Opções de ${s.label}`}><MoreHorizontal size={16} /></button>
                        </div>
                      </td>
                      <td colSpan={NC + (single ? 0 : 1)} className="sec-fill">
                        <div className="sec-fill-inner">
                          {selection?.tipo === s.key
                            ? <button className="sel-btn on" onClick={() => setSelection(null)}>Cancelar seleção</button>
                            : <button className="sel-btn" onClick={() => setSelection({ tipo: s.key, items: [] })} disabled={!items.length}>Selecionar</button>}
                        </div>
                      </td>
                    </tr>
                    {!isCol && s.key === 'Rendas' && settings.remanescente && (
                      <tr className="item-row carry">
                        <td className="sticky-col"><div className="item-cell"><Undo2 size={14} className="muted" /><span className="item-name static">Saldo anterior</span></div></td>
                        {shown.map(({ p, i }) => <td key={p.key} className={`num ${carry[i] < 0 ? 'neg' : ''}`}>{fm(carry[i])}</td>)}
                        <td className="col-total" />
                      </tr>
                    )}
                    {!isCol && items.map((item, idx) => {
                      const color = itemColors[s.key]?.[item];
                      const gid = itemGroups[s.key]?.[item];
                      const prevG = idx > 0 ? itemGroups[s.key]?.[items[idx - 1]] : undefined;
                      const nextG = idx < items.length - 1 ? itemGroups[s.key]?.[items[idx + 1]] : undefined;
                      const selecting = selection?.tipo === s.key;
                      const selected = selecting && selection.items.includes(item);
                      const card = cardOfItem(item);
                      const invoiceOf = cardByInvoice(item);
                      const mi = metaInfo(item);
                      const toggleSel = () => setSelection((sel) => ({ ...sel, items: selected ? sel.items.filter((i) => i !== item) : [...sel.items, item] }));
                      return (
                        <tr key={item} className={`item-row ${gid ? 'grouped' : ''} ${gid && gid !== prevG ? 'g-start' : ''} ${gid && gid !== nextG ? 'g-end' : ''} ${selected ? 'selected' : ''} ${card ? 'on-card' : ''}`}
                          onDragOver={(e) => e.preventDefault()} onDrop={() => dropItem(s.key, idx)}>
                          <td className="sticky-col">
                            <div className="item-cell" style={{ '--ic': color || s.color }}>
                              {isDesktop && !selecting && <span className="grip" draggable onDragStart={() => { dragRef.current = { tipo: s.key, index: idx }; }} title="Arraste para reordenar"><GripVertical size={14} /></span>}
                              {selecting ? <input type="checkbox" className="cbx" checked={selected} onChange={toggleSel} aria-label={`Selecionar ${item}`} /> : <span className="dot" />}
                              <button className="item-name" onClick={() => (selecting ? toggleSel() : setItemSheet({ tipo: s.key, item }))} title={card ? `${item} — pago no ${card.nome} (não entra no saldo)` : item}>
                                {item}
                              </button>
                              {invoiceOf ? <button className="icon-btn xs" onClick={() => setCardOpen({ id: invoiceOf.id })} title={`Abrir fatura do ${invoiceOf.nome}`} aria-label={`Abrir fatura do ${invoiceOf.nome}`}><CreditCard size={13} /></button>
                                : card && <CreditCard size={13} className="muted" aria-label={`No cartão ${card.nome}`} />}
                              {mi && <span className="meta-chip" title={`${fm(mi.acc)} de ${fm(mi.meta)}`}>{mi.pct}%</span>}
                            </div>
                          </td>
                          {shown.map(({ p, i }) => <Cell key={p.key} {...cellProps(s, item, p, i)} />)}
                          <td className="col-total num">{fm(shown.reduce((a, { p }) => a + val(p.key, item), 0))}</td>
                        </tr>
                      );
                    })}
                    {!isCol && items.length === 0 && (
                      <tr className="item-row empty-row"><td className="sticky-col"><button className="link-add" onClick={() => setAddItem({ tipo: s.key })}><Plus size={14} /> Adicionar item</button></td><td colSpan={NC + (single ? 0 : 1)} /></tr>
                    )}
                    <tr className="total-row" style={{ '--sec': s.color }} onClick={() => setShowFalta((f) => ({ ...f, [s.key]: !f[s.key] }))} title="Mostrar/ocultar quanto já foi confirmado e quanto falta">
                      <td className="sticky-col"><span className="total-label">Total {s.label}{quinz ? ' na quinzena' : ''} <ChevronDown size={14} className={showFalta[s.key] ? 'rot' : ''} /></span></td>
                      {shown.map(({ p }) => <td key={p.key} className="num">{fm(total(p.key, items))}</td>)}
                      <td className="col-total num">{fm(shown.reduce((a, { p }) => a + total(p.key, items), 0))}</td>
                    </tr>
                    {quinz && NC > 2 && (
                      <tr className="total-row month-row" style={{ '--sec': s.color }}>
                        <td className="sticky-col"><span className="total-label">Total {s.label} no mês</span></td>
                        {shownMonths.map((m, k) => {
                          const pks = shown.filter(({ p }) => p.mes === blockStart + k).map(({ p }) => p.key);
                          return <td key={m} colSpan={2} className="num month-cell">{fm(pks.reduce((a, pk) => a + total(pk, items), 0))}</td>;
                        })}
                        <td className="col-total num">{fm(shown.reduce((a, { p }) => a + total(p.key, items), 0))}</td>
                      </tr>
                    )}
                    {showFalta[s.key] && (
                      <>
                        <tr className="falta-row ok-row" style={{ '--sec': s.color }}>
                          <td className="sticky-col">Já confirmado</td>
                          {shown.map(({ p }) => <td key={p.key} className="num">{fm(total(p.key, items, 'validados'))}</td>)}
                          <td className="col-total num">{fm(shown.reduce((a, { p }) => a + total(p.key, items, 'validados'), 0))}</td>
                        </tr>
                        <tr className="falta-row" style={{ '--sec': s.color }}>
                          <td className="sticky-col">Falta confirmar</td>
                          {shown.map(({ p }) => <td key={p.key} className="num">{fm(total(p.key, items, 'pendentes'))}</td>)}
                          <td className="col-total num">{fm(shown.reduce((a, { p }) => a + total(p.key, items, 'pendentes'), 0))}</td>
                        </tr>
                      </>
                    )}
                    <tr className="gap-row"><td className="sticky-col" /><td colSpan={NC + (single ? 0 : 1)} /></tr>
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              {showSaldoExtra && (
                <>
                  <tr className="saldo-row saldo-sub" style={{ '--b': '88px' }}>
                    <td className="sticky-col">Saldo confirmado</td>
                    {shown.map(({ p, i }) => <SaldoTd fm={fm} key={p.key} v={saldo(i, 'validados')} />)}
                    <td className="col-total" />
                  </tr>
                  <tr className="saldo-row saldo-sub" style={{ '--b': '44px' }}>
                    <td className="sticky-col">{allItemNames.some((it) => settings.itens?.[it]?.reserva) ? 'Reservar p/ próximo' : 'Saldo acumulado'}</td>
                    {shown.map(({ p, i }) => (allItemNames.some((it) => settings.itens?.[it]?.reserva) ? <td key={p.key} className="num">{fm(reservaPara(i))}</td> : <SaldoTd fm={fm} key={p.key} v={saldoAcumulado(i)} />))}
                    <td className="col-total" />
                  </tr>
                </>
              )}
              <tr className="saldo-row" style={{ '--b': '0px' }} onClick={() => setShowSaldoExtra((x) => !x)} title="Mostrar saldo confirmado e acumulado">
                <td className="sticky-col"><span className="total-label">Saldo {view === 'mes' ? (quinz ? 'por quinzena' : '') : quinz ? 'da quinzena' : 'do mês'} <ChevronDown size={14} className={showSaldoExtra ? '' : 'rot'} /></span></td>
                {shown.map(({ p, i }) => <SaldoTd fm={fm} key={p.key} v={saldo(i)} />)}
                <SaldoTd fm={fm} v={shown.reduce((a, { p }) => a + ownSaldoIn(anoKey, p.key), 0)} total />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {isTable && totalItems > 0 && isDesktop && (
        <p className="table-hint">Enter/↓ desce · ↑ sobe · botão direito na célula: anotação, cor e parcelamento · clique no nome para editar o item · clique nos totais para ver o que falta</p>
      )}

      {view === 'mes' && <button className="fab show-sm" onClick={() => setAddItem({ tipo: 'Gastos' })} aria-label="Adicionar item"><Plus size={26} /></button>}

      {selection && (
        <div className="select-bar">
          <span><strong>{selection.items.length}</strong> selecionado(s) em {sectionOf(selection.tipo)?.label}</span>
          <div>
            <button className="btn btn-sm btn-ghost" onClick={() => groupSelected(selection.tipo, selection.items)} disabled={selection.items.length < 2}><Layers size={15} /> Agrupar</button>
            <button className="btn btn-sm btn-ghost" onClick={() => ungroupSelected(selection.tipo, selection.items)} disabled={!selection.items.length}><Ungroup size={15} /> Desagrupar</button>
            <button className="btn btn-sm btn-danger-soft" disabled={!selection.items.length} onClick={async () => {
              if (await confirm({ title: `Excluir ${selection.items.length} item(ns)?`, message: 'Os valores desses itens em todos os anos também serão removidos.', danger: true, confirmLabel: 'Excluir' })) { removeItems(selection.tipo, selection.items); setSelection(null); }
            }}><Trash2 size={15} /> Excluir</button>
            <button className="icon-btn" onClick={() => setSelection(null)} aria-label="Cancelar seleção"><X size={18} /></button>
          </div>
        </div>
      )}

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Planilha" subtitle={`Ano ${ano}`} size="sm">
        <ActionList actions={[
          { icon: <Plus size={18} />, label: 'Novo item', onClick: () => { setMoreOpen(false); setAddItem({ tipo: 'Gastos' }); } },
          { icon: <CreditCard size={18} />, label: 'Novo cartão de crédito', hint: 'Lance as compras e a fatura entra na planilha', onClick: () => { setMoreOpen(false); setNewCard(true); } },
          { icon: <FolderPlus size={18} />, label: 'Nova categoria', hint: 'Ex: Viagem, Pets, Carro', onClick: () => { setMoreOpen(false); setCatSheet({}); } },
          { icon: <SlidersHorizontal size={18} />, label: 'Personalizar planilha', hint: 'Quinzenas, saldo anterior, cartões', onClick: () => { setMoreOpen(false); setConfigOpen(true); } },
          { icon: <Copy size={18} />, label: `Copiar valores para ${cur.long}`, hint: `Preenche só o que está vazio, usando ${pIdx === 0 ? 'o fim do ano anterior' : periods[pIdx - 1].short}`, onClick: () => { setMoreOpen(false); copyPrev(); } },
          { icon: <Download size={18} />, label: 'Exportar CSV', hint: 'Abre no Excel / Google Sheets', onClick: exportCSV },
        ]} />
      </Sheet>

      {configOpen && <ConfigSheet settings={settings} onClose={() => setConfigOpen(false)} onPeriodo={switchPeriodo}
        onVisao={(v) => { update('settings', (st) => ({ ...st, visao: v })); setView(v); }}
        onRemanescente={(v) => update('settings', (s) => ({ ...s, remanescente: v }))} onSaveCard={saveCard} onDeleteCard={deleteCard} />}

      {sectionSheet && (() => {
        const s = sectionOf(sectionSheet);
        if (!s) return null;
        return (
          <Sheet open onClose={() => setSectionSheet(null)} title={s.label} subtitle="Categoria" size="sm">
            <ActionList actions={[
              { icon: <Plus size={18} />, label: 'Adicionar item aqui', onClick: () => { setSectionSheet(null); setAddItem({ tipo: s.key }); } },
              { icon: <SquareCheck size={18} />, label: 'Selecionar itens', hint: 'Para agrupar, desagrupar ou excluir vários', disabled: !(categorias[s.key] || []).length, onClick: () => { setSectionSheet(null); setSelection({ tipo: s.key, items: [] }); if (view === 'mes') setView('ano'); } },
              s.custom && { icon: <Pencil size={18} />, label: 'Editar categoria', hint: 'Nome, cor e tipo', onClick: () => { setSectionSheet(null); setCatSheet({ edit: s.key }); } },
              s.custom && { icon: <Trash2 size={18} />, label: 'Excluir categoria', danger: true, onClick: () => { setSectionSheet(null); deleteCategory(s.key); } },
            ]} />
          </Sheet>
        );
      })()}

      {cardSheets()}
      {addItem && <AddItemSheet initialTipo={addItem.tipo} sections={sections} periodLabel={cur.short} nameTaken={nameTaken} cartoes={settings.cartoes}
        onClose={() => setAddItem(null)} onSave={(v) => { addNewItem(v); setAddItem(null); }} />}

      {catSheet && <CategorySheet edit={catSheet.edit} cfg={catSheet.edit ? cfgs[catSheet.edit] : null} onClose={() => setCatSheet(null)}
        onSave={(v) => saveCategory(v, catSheet.edit)} onDelete={() => deleteCategory(catSheet.edit)} />}

      {itemSheet && (
        <ItemSheet key={itemSheet.item} {...itemSheet} sections={sections} color={itemColors[itemSheet.tipo]?.[itemSheet.item]} list={categorias[itemSheet.tipo] || []}
          period={cur} pIdx={pIdx} ano={ano} lastLabel={periods[P - 1].short} cfg={settings.itens?.[itemSheet.item] || {}} cartoes={settings.cartoes.filter((c) => c.item !== itemSheet.item)}
          isInvoice={!!cardByInvoice(itemSheet.item)}
          onClose={() => setItemSheet(null)}
          onRename={(n) => { if (renameItem(itemSheet.tipo, itemSheet.item, n)) setItemSheet((x) => ({ ...x, item: n.trim() || x.item })); }}
          onColor={(c) => setItemColor(itemSheet.tipo, itemSheet.item, c)}
          onCfg={(patch) => setItemCfg(itemSheet.item, patch)}
          onMove={(d) => moveItem(itemSheet.tipo, itemSheet.item, d)}
          onRepeat={() => { repeatForward(itemSheet.item, pIdx); setItemSheet(null); }}
          onClear={() => { clearYear(itemSheet.item); setItemSheet(null); }}
          onDelete={async () => {
            if (await confirm({ title: `Excluir "${itemSheet.item}"?`, message: 'Os valores e anotações deste item serão removidos de todos os anos.', danger: true, confirmLabel: 'Excluir' })) { removeItems(itemSheet.tipo, [itemSheet.item]); setItemSheet(null); }
          }} />
      )}

      {cellSheet && (() => {
        const p = periods[cellSheet.pIdx];
        return (
          <CellSheet key={`${cellSheet.item}-${p.key}`} {...cellSheet} period={p} ano={ano} sec={sectionOf(cellSheet.tipo)} isLast={cellSheet.pIdx === P - 1} lastLabel={periods[P - 1].short}
            value={raw(p.key, cellSheet.item)} real={temReal(p.key, cellSheet.item) ? realRaw(p.key, cellSheet.item) : ''} checked={isChecked(p.key, cellSheet.item)} note={nota(p.key, cellSheet.item)}
            fmt={fmtOf(p.key, cellSheet.item)} onFormat={(f) => setFormat(p.key, cellSheet.item, f)} card={cardOfItem(cellSheet.item)} quinz={quinz}
            onClose={() => setCellSheet(null)}
            onSave={({ value, checked, note, real }) => {
              commitValor(p.key, cellSheet.item, value);
              const nr = parseUserMoney(real);
              const prevN = parseUserMoney(value) || 0;
              setYearMonth('checks', p.key, cellSheet.item, !checked ? false : nr !== null && Math.abs(nr - prevN) >= 0.005 ? fmtNum(nr) : true);
              setNota(p.key, cellSheet.item, note);
              setCellSheet(null);
            }}
            onRepeat={(v) => repeatForward(cellSheet.item, cellSheet.pIdx, v)}
            onParcelar={(v, n) => { parcelar(cellSheet.item, cellSheet.pIdx, v, n); setCellSheet(null); }}
            onItemOptions={() => { setItemSheet({ tipo: cellSheet.tipo, item: cellSheet.item }); setCellSheet(null); }} />
        );
      })()}
    </div>
  );
}

// ---------- Componentes de apoio ----------
function SaldoTd({ v, total, fm = fmtBRL }) {
  return <td className={`num ${total ? 'col-total' : ''} ${v < 0 ? 'neg' : v > 0 ? 'pos' : 'zero'}`}>{fm(v)}</td>;
}

function moveFocus(e, dir) {
  const col = e.target.dataset.col;
  const table = e.target.closest('table');
  const inputs = Array.from(table.querySelectorAll(`input.cell-input[data-col="${col}"]`));
  const next = inputs[inputs.indexOf(e.target) + dir];
  if (next) { next.focus(); next.select(); } else e.target.blur();
}

function Cell({ value, checked, note, tint, isNow, sec, col, onCard, onChange, onCommit, onToggle, onMenu, item, mes, fmt, tool, onToolDown, onToolEnter, locked, onOpenCard, teto, onCommitReal }) {
  const lp = useLongPress(onMenu);
  const style = {};
  if (tint) style['--tint'] = tint;
  if (fmt?.bg) style['--fill'] = fmt.bg;
  return (
    <td className={`cell ${teto ? 'has-prev' : ''} ${checked ? 'is-checked' : ''} ${note ? 'has-note' : ''} ${isNow ? 'is-now' : ''} ${fmt?.bg ? 'filled' : ''} ${fmt?.b ? 'bold' : ''}`} style={style} {...lp}>
      {tool && <button className={`cell-tool tool-${tool}`} onMouseDown={(e) => { e.preventDefault(); onToolDown(); }} onMouseEnter={onToolEnter}
        onTouchStart={(e) => { e.preventDefault(); onToolDown(); }} aria-label={tool === 'pintar' ? `Pintar ${item} em ${mes}` : `Anotar em ${item}, ${mes}`} title={note || undefined} />}
      <button className="cell-check" onClick={onToggle} aria-label={checked ? `Desmarcar ${item} em ${mes}` : `Marcar ${item} em ${mes} como ${sec.feito}`} title={checked ? 'Desmarcar' : `Marcar como ${sec.feito}`}>
        {checked && <Check size={11} strokeWidth={3.5} />}
      </button>
      {locked ? <button className="cell-input cell-locked" data-col={col} onClick={onOpenCard} title="Total das compras do cartão. Clique para ver a fatura detalhada.">{value || '0,00'}</button> : checked ? (
        // confirmado: o que se digita aqui é o valor REAL (o previsto/teto fica guardado)
        <input key={value} className="cell-input" inputMode="decimal" data-col={col} defaultValue={value} placeholder="0,00" style={{ '--sec': sec.color }}
          onFocus={(e) => e.target.select()} onBlur={(e) => { if (e.target.value !== value) onCommitReal(e.target.value); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); e.target.blur(); moveFocus(e, e.shiftKey ? -1 : 1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); e.target.blur(); moveFocus(e, -1); }
            else if (e.key === 'Escape') { e.target.value = value; e.target.blur(); }
          }}
          title={[teto ? `Valor real · previsto (teto): ${teto}` : 'Confirmado · digite aqui o valor real, se for diferente', note].filter(Boolean).join(' · ')} aria-label={`${item} em ${mes} (valor real)`} />
      ) : <input className="cell-input" inputMode="decimal" data-col={col} value={value} placeholder="0,00" style={{ '--sec': sec.color }}
        onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.target.select()} onBlur={(e) => onCommit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); onCommit(e.target.value); moveFocus(e, e.shiftKey ? -1 : 1); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); onCommit(e.target.value); moveFocus(e, -1); }
          else if (e.key === 'Escape') e.target.blur();
        }}
        title={[note, onCard && 'Já incluso na fatura do cartão — não entra no saldo'].filter(Boolean).join(' · ') || undefined} aria-label={`${item} em ${mes}`} />}
      {note && <span className="note-flag" aria-hidden="true" />}
      {teto && <span className="teto-flag" title={`Previsto (teto): ${teto}`}>prev. {teto}</span>}
    </td>
  );
}

function AddItemSheet({ initialTipo, sections, periodLabel, nameTaken, cartoes, onClose, onSave }) {
  const [tipo, setTipo] = useState(initialTipo);
  const [nome, setNome] = useState('');
  const [cor, setCor] = useState('');
  const [valor, setValor] = useState('');
  const [aplicar, setAplicar] = useState('seguintes');
  const [pagamento, setPagamento] = useState('');
  const [error, setError] = useState('');
  const submit = (e) => {
    e?.preventDefault();
    const n = nome.trim();
    if (!n) return setError('Dê um nome ao item.');
    if (nameTaken(n)) return setError('Já existe um item com esse nome. Use um nome diferente (ex: "Internet casa").');
    onSave({ tipo, nome: n, cor, valor, aplicar, pagamento });
  };
  return (
    <Sheet open onClose={onClose} title="Novo item" subtitle="Planilha"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={submit}>Adicionar</button></>}>
      <form onSubmit={submit} className="form">
        <Field label="Categoria">
          <div className="chip-wrap">
            {sections.map((s) => (
              <button type="button" key={s.key} className={`chip chip-sec ${tipo === s.key ? 'on' : ''}`} style={{ '--sec': s.color }} onClick={() => setTipo(s.key)}><s.Icon size={14} /> {s.label}</button>
            ))}
          </div>
        </Field>
        <Field label="Nome" error={error}><input className="input" placeholder="Ex: Aluguel, Salário, Tesouro…" value={nome} onChange={(e) => { setNome(e.target.value); setError(''); }} /></Field>
        <div className="grid-2">
          <Field label="Valor (opcional)">
            <div className="input-affix"><span className="affix">R$</span><input className="input num" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
          </Field>
          <Field label="Aplicar em">
            <select className="input" value={aplicar} onChange={(e) => setAplicar(e.target.value)} disabled={!valor}>
              <option value="mes">Só {periodLabel}</option>
              <option value="seguintes">{periodLabel} em diante</option>
              <option value="todos">O ano todo</option>
            </select>
          </Field>
        </div>
        {tipo !== 'Rendas' && (
          <Field label="Forma de pagamento" hint={pagamento.startsWith('cartao:') ? 'Itens no cartão não descontam do saldo: o valor já está na fatura.' : undefined}>
            <select className="input" value={pagamento} onChange={(e) => setPagamento(e.target.value)}>
              {PAGAMENTOS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              {cartoes.map((c) => <option key={c.id} value={`cartao:${c.id}`}>Cartão {c.nome}</option>)}
            </select>
          </Field>
        )}
        <Field label="Cor (opcional)"><ColorSwatches value={cor} onChange={setCor} allowNone /></Field>
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

function CategorySheet({ edit, cfg, onClose, onSave, onDelete }) {
  const [nome, setNome] = useState(edit || '');
  const [op, setOp] = useState(cfg?.operacao || 'subtracao');
  const [cor, setCor] = useState(cfg?.cor || '#8B5CF6');
  const [error, setError] = useState('');
  const submit = (e) => { e?.preventDefault(); const err = onSave({ nome, op, cor }); if (err) setError(err); else onClose(); };
  return (
    <Sheet open onClose={onClose} title={edit ? 'Editar categoria' : 'Nova categoria'} subtitle="Planilha"
      footer={<>
        {edit && <button className="btn btn-danger-soft mr-auto" onClick={onDelete}><Trash2 size={16} /> Excluir</button>}
        <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={submit}>{edit ? 'Salvar' : 'Criar'}</button>
      </>}>
      <form onSubmit={submit} className="form">
        <Field label="Nome" error={error}><input className="input" placeholder="Ex: Viagem, Pets, Carro" value={nome} onChange={(e) => { setNome(e.target.value); setError(''); }} /></Field>
        <Field label="Como entra no saldo?"><Segmented full value={op} onChange={setOp} options={[{ value: 'soma', label: 'Entrada (+)' }, { value: 'subtracao', label: 'Saída (−)' }]} /></Field>
        <Field label="Cor"><ColorSwatches value={cor} onChange={setCor} /></Field>
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

function ItemSheet({ tipo, item, sections, color, list, period, ano, lastLabel, cfg, cartoes, isInvoice, onClose, onRename, onColor, onCfg, onMove, onRepeat, onClear, onDelete }) {
  const [nome, setNome] = useState(item);
  const [showColor, setShowColor] = useState(false);
  const [meta, setMeta] = useState(cfg.meta ? fmtNum(cfg.meta) : '');
  const sec = sections.find((s) => s.key === tipo);
  const idx = list.indexOf(item);
  return (
    <Sheet open onClose={onClose} title={item} subtitle={sec?.label} size="sm">
      <form className="rename-row" onSubmit={(e) => { e.preventDefault(); onRename(nome); }}>
        <input className="input" value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Nome do item" />
        <button className="btn btn-primary" disabled={!nome.trim() || nome.trim() === item}>Renomear</button>
      </form>
      {showColor && <div className="pad-y"><ColorSwatches value={color || ''} onChange={(c) => { onColor(c); setShowColor(false); }} allowNone /></div>}

      <div className="item-extra">
        {tipo !== 'Rendas' && !isInvoice && (
          <Field label="Forma de pagamento" hint={cfg.pagamento?.startsWith('cartao:') ? 'No cartão: aparece na planilha, mas não desconta do saldo (já está na fatura).' : undefined}>
            <select className="input" value={cfg.pagamento || ''} onChange={(e) => onCfg({ pagamento: e.target.value })}>
              {PAGAMENTOS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              {cartoes.map((c) => <option key={c.id} value={`cartao:${c.id}`}>Cartão {c.nome}</option>)}
            </select>
          </Field>
        )}
        {isInvoice && <p className="info-line"><CreditCard size={15} /> Este item é a fatura de um cartão. Edite o cartão em Personalizar.</p>}
        <div className="grid-2">
          <Field label="Meta (opcional)" hint="Soma tudo que foi confirmado, de todos os anos">
            <div className="input-affix"><span className="affix"><Target size={14} /></span><input className="input num" inputMode="decimal" placeholder="Ex: 10.000" value={meta} onChange={(e) => setMeta(e.target.value)} onBlur={() => onCfg({ meta: parseUserMoney(meta) || '' })} /></div>
          </Field>
          <Field label="Reserva">
            <button type="button" className={`toggle-row compact ${cfg.reserva ? 'on' : ''}`} style={{ '--sec': 'var(--brand)' }} onClick={() => onCfg({ reserva: !cfg.reserva })}>
              <span className="mcheck">{cfg.reserva && <Check size={14} strokeWidth={3.5} />}</span>
              <span>Separar no período anterior</span>
            </button>
          </Field>
        </div>
      </div>

      <ActionList actions={[
        { icon: <Palette size={18} />, label: 'Cor do item', hint: color ? 'Cor personalizada' : 'Usando a cor da categoria', onClick: () => setShowColor((s) => !s) },
        { icon: <ArrowUp size={18} />, label: 'Mover para cima', disabled: idx <= 0, onClick: () => onMove(-1) },
        { icon: <ArrowDown size={18} />, label: 'Mover para baixo', disabled: idx >= list.length - 1, onClick: () => onMove(1) },
        { icon: <Repeat size={18} />, label: `Repetir valor de ${period.short} até ${lastLabel}`, hint: `Copia o valor de ${period.long}/${ano} para os períodos seguintes`, onClick: onRepeat },
        { icon: <Eraser size={18} />, label: `Limpar valores de ${ano}`, onClick: onClear },
        { divider: true },
        { icon: <Trash2 size={18} />, label: 'Excluir item', danger: true, onClick: onDelete },
      ]} />
    </Sheet>
  );
}

function CellSheet({ item, period, ano, sec, value, real, checked, note, fmt, onFormat, card, isLast, lastLabel, quinz, onClose, onSave, onRepeat, onParcelar, onItemOptions }) {
  const [v, setV] = useState(value);
  const [rv, setRv] = useState(real || '');
  const [c, setC] = useState(checked);
  const [n, setN] = useState(note);
  const [parcelas, setParcelas] = useState(0);
  const per = parcelas > 1 ? (parseUserMoney(v) || 0) / parcelas : 0;
  return (
    <Sheet open onClose={onClose} title={item} subtitle={`${period.long} ${ano} · ${sec?.label}`}
      footer={<>
        <button className="btn btn-ghost mr-auto" onClick={onItemOptions}><Tag size={16} /> Opções do item</button>
        {parcelas > 1
          ? <button className="btn btn-primary" disabled={!per} onClick={() => onParcelar(v, parcelas)}><Split size={16} /> Lançar {parcelas}x</button>
          : <button className="btn btn-primary" onClick={() => onSave({ value: v, checked: c, note: n, real: rv })}>Salvar</button>}
      </>}>
      <div className="form">
        <Field label={parcelas > 1 ? 'Valor total da compra' : 'Valor previsto (teto)'} hint={parcelas > 1 ? undefined : 'O quanto você planeja. Entra no previsto; o saldo real só conta depois de confirmar.'}>
          <div className="input-affix input-lg"><span className="affix">R$</span><input className="input num" inputMode="decimal" placeholder="0,00" value={v} onChange={(e) => setV(e.target.value)} /></div>
        </Field>
        {card && <p className="info-line"><CreditCard size={15} /> Pago no cartão {card.nome}: este valor não desconta do saldo.</p>}
        <Field label="Parcelar" hint={parcelas > 1 ? `${parcelas}x de ${fmtBRL(per)} · ${quinz ? 'na mesma quinzena dos próximos meses' : 'nos próximos meses'}, com anotação "Parcela 1/${parcelas}"…` : 'Divide o total em parcelas mensais a partir daqui'}>
          <div className="chip-wrap">
            {[0, 2, 3, 4, 6, 10, 12].map((k) => <button type="button" key={k} className={`chip ${parcelas === k ? 'on' : ''}`} onClick={() => setParcelas(k)}>{k ? `${k}x` : 'À vista'}</button>)}
            <input className="input input-sm parcel-input" type="number" min={2} max={48} placeholder="Outro" value={parcelas > 1 && ![2, 3, 4, 6, 10, 12].includes(parcelas) ? parcelas : ''} onChange={(e) => setParcelas(Math.min(48, Number(e.target.value) || 0))} aria-label="Número de parcelas" />
          </div>
        </Field>
        {parcelas <= 1 && <>
          <button type="button" className={`toggle-row ${c ? 'on' : ''}`} style={{ '--sec': sec?.color }} onClick={() => setC(!c)}>
            <span className="mcheck">{c && <Check size={14} strokeWidth={3.5} />}</span>
            <span>{c ? `Marcado como ${sec?.feito}` : `Marcar como ${sec?.feito}`}</span>
          </button>
          {c && (
            <Field label="Valor real" hint="Deixe vazio se foi exatamente o previsto.">
              <div className="input-affix"><span className="affix">R$</span><input className="input num" inputMode="decimal" placeholder={v || '0,00'} value={rv} onChange={(e) => setRv(e.target.value)} /></div>
            </Field>
          )}
          <Field label="Anotação"><textarea className="input" rows={3} placeholder="Ex: pago no cartão, crédito em Out, vence dia 10…" value={n} onChange={(e) => setN(e.target.value)} /></Field>
          <Field label="Cor da célula">
            <div className="paint-palette">
              {PINTURAS.map((c) => <button type="button" key={c} className={`paint-sw ${fmt?.bg === c ? 'on' : ''}`} style={{ '--fill': c }} onClick={() => onFormat({ ...(fmt || {}), bg: fmt?.bg === c ? undefined : c })} aria-label={`Cor ${c}`} />)}
              <button type="button" className={`tool-btn sm ${fmt?.b ? 'on' : ''}`} onClick={() => onFormat({ ...(fmt || {}), b: !fmt?.b || undefined })} title="Negrito"><Bold size={15} /></button>
              {(fmt?.bg || fmt?.b) && <button type="button" className="tool-btn sm" onClick={() => onFormat(null)}><Eraser size={15} /><span>Limpar</span></button>}
            </div>
          </Field>
          {!isLast && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onSave({ value: v, checked: c, note: n }); onRepeat(v); }}><Repeat size={15} /> Salvar e repetir até {lastLabel}</button>}
        </>}
      </div>
    </Sheet>
  );
}

function ConfigSheet({ settings, onClose, onPeriodo, onVisao, onRemanescente, onSaveCard, onDeleteCard }) {
  const [editCard, setEditCard] = useState(null);
  return (
    <Sheet open onClose={onClose} title="Personalizar planilha" subtitle="Só para você" size="md">
      <div className="form">
        <Field label="Visualização" hint="Como a planilha abre: um mês por vez, ou a tabela do trimestre, semestre ou ano. Dá para trocar a qualquer hora no topo da planilha.">
          <Segmented full value={settings.visao || 'ano'} onChange={onVisao} options={[{ value: 'mes', label: 'Mês' }, { value: 'sem', label: 'Semestre' }, { value: 'ano', label: 'Ano' }]} />
        </Field>
        <Field label="Lançamentos" hint="Quinzenal: cada mês tem 1ª e 2ª quinzena, cada uma com seu “confirmado”.">
          <Segmented full value={settings.periodo} onChange={onPeriodo} options={[{ value: 'mensal', label: 'Mensais' }, { value: 'quinzenal', label: 'Quinzenais' }]} />
        </Field>
        <button type="button" className={`toggle-row ${settings.remanescente ? 'on' : ''}`} style={{ '--sec': 'var(--brand)' }} onClick={() => onRemanescente(!settings.remanescente)}>
          <span className="mcheck">{settings.remanescente && <Check size={14} strokeWidth={3.5} />}</span>
          <span className="toggle-text"><strong>Levar o saldo para o próximo período</strong><small>O saldo confirmado entra como “Saldo anterior” nas rendas do período seguinte (como o seu “Remanescente”).</small></span>
        </button>
        <div className="field">
          <span className="field-label">Cartões de crédito</span>
          <span className="field-hint">Cada cartão vira um item de fatura em Despesas. Contas marcadas como “pagas no cartão” aparecem na planilha, mas não descontam duas vezes do saldo.</span>
          <ul className="card-list">
            {settings.cartoes.map((c) => (
              <li key={c.id} style={{ '--cc': c.cor }}>
                <CreditCard size={18} />
                <span className="grow"><strong>{c.nome}</strong><small>{c.limite ? `Limite ${fmtBRL(c.limite)}` : 'Sem limite definido'}{c.fechamento ? ` · fecha ${c.fechamento}` : ''}{c.vencimento ? ` · vence ${c.vencimento}` : ''}</small></span>
                <button className="icon-btn sm" onClick={() => setEditCard(c)} aria-label={`Editar ${c.nome}`}><Pencil size={15} /></button>
              </li>
            ))}
          </ul>
          {editCard ? (
            <CardForm card={editCard} onCancel={() => setEditCard(null)} onSave={(c) => { onSaveCard(c); setEditCard(null); }} onDelete={editCard.id && settings.cartoes.some((x) => x.id === editCard.id) ? () => { onDeleteCard(editCard.id); setEditCard(null); } : null} />
          ) : (
            <button className="btn btn-ghost" onClick={() => setEditCard({ id: '', nome: '', limite: 0, fechamento: '', vencimento: '', cor: '#8B5CF6' })}><Plus size={16} /> Adicionar cartão</button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

