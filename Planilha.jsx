import { Fragment, useMemo, useRef, useState } from 'react';
import {
  TrendingUp, TrendingDown, PiggyBank, Plus, MoreHorizontal, ChevronDown, ChevronRight, Check, StickyNote, Pencil, Palette,
  ArrowUp, ArrowDown, Repeat, Trash2, Layers, Ungroup, SquareCheck, FolderPlus, Copy, Download, X, GripVertical, Eraser, Tag,
} from 'lucide-react';
import { useApp } from '../lib/store';
import { MESES, MESES_LONGOS, parseMoney, parseUserMoney, fmtNum, fmtBRL, clone } from '../lib/utils';
import { Sheet, ActionList, Field, Segmented, Stepper, ColorSwatches, Empty } from '../components/ui';
import { useToast, useConfirm, useLongPress } from '../lib/hooks';

const BASE_SECTIONS = [
  { key: 'Rendas', label: 'Rendas', op: 'soma', color: 'var(--inc)', Icon: TrendingUp, falta: 'A receber', feito: 'recebido' },
  { key: 'Gastos', label: 'Despesas', op: 'subtracao', color: 'var(--exp)', Icon: TrendingDown, falta: 'A pagar', feito: 'pago' },
  { key: 'Investimentos', label: 'Investimentos', op: 'subtracao', color: 'var(--inv)', Icon: PiggyBank, falta: 'A investir', feito: 'investido' },
];

export default function Planilha() {
  const { data, update, updateMany, ano, setAno, isDesktop } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [view, setViewState] = useState(() => localStorage.getItem('fin_planilha_view') || (window.innerWidth >= 1024 ? 'ano' : 'mes'));
  const setView = (v) => { setViewState(v); localStorage.setItem('fin_planilha_view', v); };
  const [mesIdx, setMesIdx] = useState(new Date().getMonth());
  const [collapsed, setCollapsed] = useState({});
  const [showFalta, setShowFalta] = useState({});
  const [showSaldoExtra, setShowSaldoExtra] = useState(false);
  const [selection, setSelection] = useState(null); // { tipo, items: [] }
  const [itemSheet, setItemSheet] = useState(null); // { tipo, item }
  const [cellSheet, setCellSheet] = useState(null); // { tipo, item, mes }
  const [sectionSheet, setSectionSheet] = useState(null); // section key
  const [addItem, setAddItem] = useState(null); // { tipo }
  const [catSheet, setCatSheet] = useState(null); // { edit?: name }
  const [moreOpen, setMoreOpen] = useState(false);
  const dragRef = useRef(null);

  const anoKey = `ano_${ano}`;
  const { categorias, custom_categories: cfgs, valores, notas, checks, item_colors: itemColors, item_groups: itemGroups } = data;

  const sections = useMemo(() => [
    ...BASE_SECTIONS,
    ...Object.keys(cfgs).map((name) => ({
      key: name, label: name, op: cfgs[name].operacao, color: cfgs[name].cor, custom: true,
      Icon: cfgs[name].operacao === 'soma' ? TrendingUp : TrendingDown, falta: 'Pendente', feito: 'confirmado',
    })),
  ], [cfgs]);
  const sectionOf = (key) => sections.find((s) => s.key === key);
  const allItemNames = useMemo(() => Object.values(categorias).flat(), [categorias]);

  // ---------- Leitura ----------
  const val = (mes, item) => parseMoney(valores[anoKey]?.[mes]?.[item]);
  const raw = (mes, item) => valores[anoKey]?.[mes]?.[item] ?? '';
  const isChecked = (mes, item) => !!checks[anoKey]?.[mes]?.[item];
  const nota = (mes, item) => notas[anoKey]?.[mes]?.[item] || '';
  const total = (mes, items = [], filtro = 'todos') => items.reduce((acc, it) => {
    const c = isChecked(mes, it);
    if (filtro === 'validados' && !c) return acc;
    if (filtro === 'pendentes' && c) return acc;
    return acc + val(mes, it);
  }, 0);
  const saldo = (mes, filtro = 'todos') => sections.reduce((acc, s) => {
    const t = total(mes, categorias[s.key], filtro);
    return s.op === 'soma' ? acc + t : acc - t;
  }, 0);
  const saldoAcumulado = (idx) => MESES.slice(0, idx + 1).reduce((a, m) => a + saldo(m), 0);

  // ---------- Escrita ----------
  const setYearMonth = (field, mes, item, value) => update(field, (prev) => {
    const y = { ...(prev[anoKey] || {}) };
    const m = { ...(y[mes] || {}) };
    if (value === undefined || value === '' || value === false) delete m[item]; else m[item] = value;
    y[mes] = m;
    return { ...prev, [anoKey]: y };
  });
  const setRaw = (mes, item, text) => setYearMonth('valores', mes, item, text.replace(/[^\d.,-]/g, ''));
  const commitValor = (mes, item, text) => {
    if (!text || !String(text).trim()) return setYearMonth('valores', mes, item, '');
    const n = parseUserMoney(text);
    if (n === null) return setYearMonth('valores', mes, item, '');
    setYearMonth('valores', mes, item, fmtNum(n));
  };
  const toggleCheck = (mes, item) => setYearMonth('checks', mes, item, !isChecked(mes, item));
  const setNota = (mes, item, text) => setYearMonth('notas', mes, item, text.trim());

  const snapshot = () => clone({ categorias, item_colors: itemColors, item_groups: itemGroups, valores, notas, checks, custom_categories: cfgs });
  const restore = (snap) => updateMany(() => snap);

  const nameTaken = (name, except) => allItemNames.some((n) => n.toLowerCase() === name.toLowerCase() && n !== except);

  const addNewItem = ({ tipo, nome, cor, valor, aplicar }) => {
    updateMany((prev) => {
      const out = { categorias: { ...prev.categorias, [tipo]: [...(prev.categorias[tipo] || []), nome] } };
      if (cor) out.item_colors = { ...prev.item_colors, [tipo]: { ...(prev.item_colors[tipo] || {}), [nome]: cor } };
      const n = parseUserMoney(valor);
      if (n !== null && n !== 0) {
        const y = { ...(prev.valores[anoKey] || {}) };
        const meses = aplicar === 'seguintes' ? MESES.slice(mesIdx) : aplicar === 'todos' ? MESES : [MESES[mesIdx]];
        meses.forEach((m) => { y[m] = { ...(y[m] || {}), [nome]: fmtNum(n) }; });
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
      Object.values(out).forEach((y) => Object.values(y || {}).forEach((m) => {
        if (m && m[oldName] !== undefined) { m[nome] = m[oldName]; delete m[oldName]; }
      }));
      return out;
    };
    const moveMap = (obj) => {
      const out = clone(obj);
      if (out[tipo]?.[oldName] !== undefined) { out[tipo][nome] = out[tipo][oldName]; delete out[tipo][oldName]; }
      return out;
    };
    updateMany((prev) => ({
      categorias: { ...prev.categorias, [tipo]: prev.categorias[tipo].map((i) => (i === oldName ? nome : i)) },
      valores: moveKeys(prev.valores), notas: moveKeys(prev.notas), checks: moveKeys(prev.checks),
      item_colors: moveMap(prev.item_colors), item_groups: moveMap(prev.item_groups),
    }));
    return true;
  };

  const removeItems = (tipo, items, silent) => {
    const snap = snapshot();
    updateMany((prev) => {
      const strip = (obj) => {
        const out = clone(obj);
        Object.values(out).forEach((y) => Object.values(y || {}).forEach((m) => items.forEach((it) => { if (m) delete m[it]; })));
        return out;
      };
      const ic = clone(prev.item_colors); const ig = clone(prev.item_groups);
      items.forEach((it) => { if (ic[tipo]) delete ic[tipo][it]; if (ig[tipo]) delete ig[tipo][it]; });
      return {
        categorias: { ...prev.categorias, [tipo]: prev.categorias[tipo].filter((i) => !items.includes(i)) },
        valores: strip(prev.valores), notas: strip(prev.notas), checks: strip(prev.checks), item_colors: ic, item_groups: ig,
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
    const list = [...prev[tipo]];
    const i = list.indexOf(item);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return prev;
    [list[i], list[j]] = [list[j], list[i]];
    return { ...prev, [tipo]: list };
  });

  const dropItem = (tipo, targetIdx) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || d.tipo !== tipo || d.index === targetIdx) return;
    update('categorias', (prev) => {
      const list = [...prev[tipo]];
      const [m] = list.splice(d.index, 1);
      list.splice(targetIdx, 0, m);
      return { ...prev, [tipo]: list };
    });
  };

  const repeatForward = (item, fromIdx, override) => {
    let v = override !== undefined ? override : raw(MESES[fromIdx], item);
    if (override !== undefined) { const n = parseUserMoney(override); v = n === null ? '' : fmtNum(n); }
    update('valores', (prev) => {
      const y = { ...(prev[anoKey] || {}) };
      MESES.slice(fromIdx + 1).forEach((m) => { y[m] = { ...(y[m] || {}) }; if (v) y[m][item] = v; else delete y[m][item]; });
      return { ...prev, [anoKey]: y };
    });
    toast(`Valor repetido de ${MESES[fromIdx]} até Dez.`);
  };

  const clearYear = (item) => {
    const snap = snapshot();
    ['valores', 'checks', 'notas'].forEach((f) => update(f, (prev) => {
      const y = clone(prev[anoKey] || {});
      Object.values(y).forEach((m) => { delete m[item]; });
      return { ...prev, [anoKey]: y };
    }));
    toast(`Valores de ${ano} limpos.`, { action: { label: 'Desfazer', onClick: () => restore(snap) } });
  };

  const copyPrevMonth = () => {
    const mes = MESES[mesIdx];
    const prevYearKey = mesIdx === 0 ? `ano_${ano - 1}` : anoKey;
    const prevMes = mesIdx === 0 ? 'Dez' : MESES[mesIdx - 1];
    const src = valores[prevYearKey]?.[prevMes] || {};
    const cur = valores[anoKey]?.[mes] || {};
    const toCopy = allItemNames.filter((it) => src[it] && !cur[it]);
    if (!toCopy.length) { toast(`Nada para copiar: ${prevMes} está vazio ou os itens de ${MESES[mesIdx]} já têm valor.`); return; }
    const snap = snapshot();
    update('valores', (prev) => {
      const y = { ...(prev[anoKey] || {}) };
      const m = { ...(y[mes] || {}) };
      toCopy.forEach((it) => { m[it] = src[it]; });
      y[mes] = m;
      return { ...prev, [anoKey]: y };
    });
    toast(`${toCopy.length} valor(es) copiados de ${prevMes}.`, { action: { label: 'Desfazer', onClick: () => restore(snap) } });
  };

  const groupSelected = (tipo, items) => {
    if (items.length < 2) return toast('Selecione pelo menos 2 itens para agrupar.');
    const gid = 'grupo_' + Date.now();
    updateMany((prev) => {
      const list = prev.categorias[tipo];
      const first = list.findIndex((i) => items.includes(i));
      const ordered = list.filter((i) => items.includes(i));
      const rest = list.filter((i) => !items.includes(i));
      rest.splice(Math.min(first, rest.length), 0, ...ordered);
      const ig = clone(prev.item_groups);
      ig[tipo] = ig[tipo] || {};
      items.forEach((it) => { ig[tipo][it] = gid; });
      return { categorias: { ...prev.categorias, [tipo]: rest }, item_groups: ig };
    });
    setSelection(null);
    toast('Itens agrupados.');
  };
  const ungroupSelected = (tipo, items) => {
    update('item_groups', (prev) => {
      const ig = clone(prev); items.forEach((it) => { if (ig[tipo]) delete ig[tipo][it]; }); return ig;
    });
    setSelection(null);
  };

  // ---------- Categorias customizadas ----------
  const saveCategory = ({ nome, op, cor }, editName) => {
    const name = nome.trim();
    if (!name) return 'Digite um nome.';
    const reserved = ['rendas', 'gastos', 'despesas', 'investimentos'];
    const exists = Object.keys(categorias).some((c) => c.toLowerCase() === name.toLowerCase() && c !== editName);
    if (exists || reserved.includes(name.toLowerCase()) && name !== editName) return 'Essa categoria já existe.';
    if (!editName) {
      updateMany((prev) => ({
        custom_categories: { ...prev.custom_categories, [name]: { operacao: op, cor } },
        categorias: { ...prev.categorias, [name]: [] },
      }));
      toast(`Categoria "${name}" criada.`);
      return null;
    }
    updateMany((prev) => {
      const rekey = (obj) => {
        const out = {};
        Object.keys(obj).forEach((k) => { out[k === editName ? name : k] = obj[k]; });
        return out;
      };
      const cc = rekey(prev.custom_categories);
      cc[name] = { operacao: op, cor };
      return { custom_categories: cc, categorias: rekey(prev.categorias), item_colors: rekey(prev.item_colors), item_groups: rekey(prev.item_groups) };
    });
    return null;
  };
  const deleteCategory = async (name) => {
    const n = (categorias[name] || []).length;
    const ok = await confirm({ title: `Excluir "${name}"?`, message: n ? `Os ${n} itens desta categoria e seus valores também serão removidos.` : 'A categoria está vazia.', danger: true, confirmLabel: 'Excluir' });
    if (!ok) return;
    const snap = snapshot();
    const items = categorias[name] || [];
    removeItems(name, items, true);
    updateMany((prev) => {
      const cc = { ...prev.custom_categories }; delete cc[name];
      const cat = { ...prev.categorias }; delete cat[name];
      return { custom_categories: cc, categorias: cat };
    });
    setCatSheet(null);
    setTimeout(() => toast(`Categoria "${name}" excluída.`, { action: { label: 'Desfazer', onClick: () => restore(snap) } }), 50);
  };

  // ---------- Exportar CSV ----------
  const exportCSV = () => {
    const rows = [['Categoria', 'Item', ...MESES, 'Total']];
    sections.forEach((s) => {
      (categorias[s.key] || []).forEach((it) => {
        const vals = MESES.map((m) => val(m, it));
        rows.push([s.label, it, ...vals.map((v) => v.toFixed(2).replace('.', ',')), vals.reduce((a, b) => a + b, 0).toFixed(2).replace('.', ',')]);
      });
    });
    rows.push(['', 'SALDO', ...MESES.map((m) => saldo(m).toFixed(2).replace('.', ',')), MESES.reduce((a, m) => a + saldo(m), 0).toFixed(2).replace('.', ',')]);
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `planilha-${ano}.csv`;
    a.click();
    setMoreOpen(false);
  };

  const totalItems = allItemNames.length;
  const curYear = new Date().getFullYear();
  const curMonth = new Date().getMonth();

  // ---------- Resumo ----------
  const resumo = (meses) => {
    const sum = (key, filtro) => meses.reduce((a, m) => a + total(m, categorias[key], filtro), 0);
    return {
      rendas: sum('Rendas'), rendasOk: sum('Rendas', 'validados'),
      gastos: sum('Gastos'), gastosOk: sum('Gastos', 'validados'),
      invest: sum('Investimentos'), investOk: sum('Investimentos', 'validados'),
      saldo: meses.reduce((a, m) => a + saldo(m), 0),
      saldoOk: meses.reduce((a, m) => a + saldo(m, 'validados'), 0),
    };
  };
  const r = resumo(view === 'mes' ? [MESES[mesIdx]] : MESES);

  const stepMonth = (d) => {
    let m = mesIdx + d;
    if (m < 0) { m = 11; setAno(ano - 1); } else if (m > 11) { m = 0; setAno(ano + 1); }
    setMesIdx(m);
  };
  const goToday = () => { setAno(curYear); setMesIdx(curMonth); };

  return (
    <div className={`page ${view === 'ano' ? 'page-fill' : ''}`}>
      {/* Toolbar */}
      <div className="toolbar">
        <Segmented value={view} onChange={setView} options={[{ value: 'mes', label: 'Mês' }, { value: 'ano', label: 'Ano' }]} />
        {view === 'mes'
          ? <Stepper wide label={`${isDesktop ? MESES_LONGOS[mesIdx] : MESES[mesIdx]} ${ano}`} onPrev={() => stepMonth(-1)} onNext={() => stepMonth(1)} onLabelClick={goToday} />
          : <Stepper label={ano} onPrev={() => setAno(ano - 1)} onNext={() => setAno(ano + 1)} onLabelClick={() => setAno(curYear)} />}
        <div className="toolbar-end">
          <button className="btn btn-ghost hide-sm" onClick={() => setCatSheet({})}><FolderPlus size={16} /> Categoria</button>
          <button className="btn btn-primary hide-sm" onClick={() => setAddItem({ tipo: 'Gastos' })}><Plus size={16} /> Item</button>
          <button className="icon-btn icon-btn-outline" onClick={() => setMoreOpen(true)} aria-label="Mais opções"><MoreHorizontal size={18} /></button>
        </div>
      </div>

      {/* Resumo */}
      <div className="kpis">
        <Kpi label="Rendas" value={r.rendas} done={r.rendasOk} doneLabel="recebido" color="var(--inc)" icon={<TrendingUp size={15} />} />
        <Kpi label="Despesas" value={r.gastos} done={r.gastosOk} doneLabel="pago" color="var(--exp)" icon={<TrendingDown size={15} />} />
        <Kpi label="Investimentos" value={r.invest} done={r.investOk} doneLabel="investido" color="var(--inv)" icon={<PiggyBank size={15} />} />
        <div className={`kpi kpi-saldo ${r.saldo < 0 ? 'neg' : ''}`}>
          <span className="kpi-label">Saldo {view === 'mes' ? 'do mês' : `de ${ano}`}</span>
          <strong className="kpi-value">{fmtBRL(r.saldo)}</strong>
          <span className="kpi-sub">Confirmado: {fmtBRL(r.saldoOk)}</span>
        </div>
      </div>

      {totalItems === 0 ? (
        <Empty icon="🧾" title="Sua planilha está vazia" text="Comece adicionando suas rendas e contas fixas — salário, aluguel, internet… Depois é só marcar o que já foi pago."
          action={<button className="btn btn-primary" onClick={() => setAddItem({ tipo: 'Rendas' })}><Plus size={16} /> Adicionar primeiro item</button>} />
      ) : view === 'mes' ? (
        <MonthView {...{ sections, categorias, itemColors, mesIdx, raw, val, isChecked, nota, total, saldo, setRaw, commitValor, toggleCheck, setCellSheet, setSectionSheet, collapsed, setCollapsed, saldoAcumulado, ano, selection, setSelection }} />
      ) : (
        <div className="sheet-table-wrap">
          <table className="ptable">
            <colgroup>
              <col className="c-item" />
              {MESES.map((m) => <col key={m} className="c-mes" />)}
              <col className="c-total" />
            </colgroup>
            <thead>
              <tr>
                <th className="sticky-col">Item</th>
                {MESES.map((m, i) => <th key={m} className={ano === curYear && i === curMonth ? 'is-now' : ''}>{m}</th>)}
                <th className="col-total">Total</th>
              </tr>
            </thead>
            <tbody>
              {sections.map((s) => {
                const items = categorias[s.key] || [];
                const isCol = collapsed[s.key];
                return (
                  <Fragment key={s.key}>
                    <tr className="sec-row" style={{ '--sec': s.color }}>
                      <td className="sticky-col">
                        <div className="sec-head">
                          <button className="sec-toggle" onClick={() => setCollapsed((c) => ({ ...c, [s.key]: !c[s.key] }))} aria-expanded={!isCol}>
                            {isCol ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                            <s.Icon size={16} />
                            <span>{s.label}</span>
                            <span className="count">{items.length}</span>
                          </button>
                          <button className="icon-btn sm" onClick={() => setSectionSheet(s.key)} aria-label={`Opções de ${s.label}`}><MoreHorizontal size={16} /></button>
                        </div>
                      </td>
                      <td colSpan={13} className="sec-fill" />
                    </tr>
                    {!isCol && items.map((item, idx) => {
                      const color = itemColors[s.key]?.[item];
                      const gid = itemGroups[s.key]?.[item];
                      const prevG = idx > 0 ? itemGroups[s.key]?.[items[idx - 1]] : undefined;
                      const nextG = idx < items.length - 1 ? itemGroups[s.key]?.[items[idx + 1]] : undefined;
                      const selecting = selection?.tipo === s.key;
                      const selected = selecting && selection.items.includes(item);
                      return (
                        <tr key={item} className={`item-row ${gid ? 'grouped' : ''} ${gid && gid !== prevG ? 'g-start' : ''} ${gid && gid !== nextG ? 'g-end' : ''} ${selected ? 'selected' : ''}`}
                          onDragOver={(e) => e.preventDefault()} onDrop={() => dropItem(s.key, idx)}>
                          <td className="sticky-col">
                            <div className="item-cell" style={{ '--ic': color || s.color }}>
                              {isDesktop && !selecting && (
                                <span className="grip" draggable onDragStart={() => { dragRef.current = { tipo: s.key, index: idx }; }} title="Arraste para reordenar"><GripVertical size={14} /></span>
                              )}
                              {selecting ? (
                                <input type="checkbox" className="cbx" checked={selected} onChange={() => setSelection((sel) => ({ ...sel, items: selected ? sel.items.filter((i) => i !== item) : [...sel.items, item] }))} aria-label={`Selecionar ${item}`} />
                              ) : <span className="dot" />}
                              <button className="item-name" onClick={() => (selecting
                                ? setSelection((sel) => ({ ...sel, items: selected ? sel.items.filter((i) => i !== item) : [...sel.items, item] }))
                                : setItemSheet({ tipo: s.key, item }))} title={item}>{item}</button>
                            </div>
                          </td>
                          {MESES.map((m, ci) => (
                            <Cell key={m} col={ci} item={item} mes={m} value={raw(m, item)} checked={isChecked(m, item)} note={nota(m, item)} tint={color}
                              isNow={ano === curYear && ci === curMonth} sec={s}
                              onChange={(t) => setRaw(m, item, t)} onCommit={(t) => commitValor(m, item, t)} onToggle={() => toggleCheck(m, item)}
                              onMenu={() => setCellSheet({ tipo: s.key, item, mes: m })} />
                          ))}
                          <td className="col-total num">{fmtBRL(MESES.reduce((a, m) => a + val(m, item), 0))}</td>
                        </tr>
                      );
                    })}
                    {!isCol && items.length === 0 && (
                      <tr className="item-row empty-row"><td className="sticky-col"><button className="link-add" onClick={() => setAddItem({ tipo: s.key })}><Plus size={14} /> Adicionar item</button></td><td colSpan={13} /></tr>
                    )}
                    {showFalta[s.key] && (
                      <tr className="falta-row" style={{ '--sec': s.color }}>
                        <td className="sticky-col">{s.falta}</td>
                        {MESES.map((m) => <td key={m} className="num">{fmtBRL(total(m, items, 'pendentes'))}</td>)}
                        <td className="col-total num">{fmtBRL(MESES.reduce((a, m) => a + total(m, items, 'pendentes'), 0))}</td>
                      </tr>
                    )}
                    <tr className="total-row" style={{ '--sec': s.color }} onClick={() => setShowFalta((f) => ({ ...f, [s.key]: !f[s.key] }))} title={`Mostrar/ocultar "${s.falta}"`}>
                      <td className="sticky-col"><span className="total-label">Total {s.label} <ChevronDown size={14} className={showFalta[s.key] ? 'rot' : ''} /></span></td>
                      {MESES.map((m) => <td key={m} className="num">{fmtBRL(total(m, items))}</td>)}
                      <td className="col-total num">{fmtBRL(MESES.reduce((a, m) => a + total(m, items), 0))}</td>
                    </tr>
                    <tr className="gap-row"><td className="sticky-col" /><td colSpan={13} /></tr>
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              {showSaldoExtra && (
                <>
                  <tr className="saldo-row saldo-sub" style={{ '--b': '88px' }}>
                    <td className="sticky-col">Saldo confirmado</td>
                    {MESES.map((m) => <SaldoTd key={m} v={saldo(m, 'validados')} />)}
                    <SaldoTd v={MESES.reduce((a, m) => a + saldo(m, 'validados'), 0)} total />
                  </tr>
                  <tr className="saldo-row saldo-sub" style={{ '--b': '44px' }}>
                    <td className="sticky-col">Saldo acumulado</td>
                    {MESES.map((m, i) => <SaldoTd key={m} v={saldoAcumulado(i)} />)}
                    <td className="col-total" />
                  </tr>
                </>
              )}
              <tr className="saldo-row" style={{ '--b': '0px' }} onClick={() => setShowSaldoExtra((x) => !x)} title="Mostrar saldo confirmado e acumulado">
                <td className="sticky-col"><span className="total-label">Saldo do mês <ChevronDown size={14} className={showSaldoExtra ? '' : 'rot'} /></span></td>
                {MESES.map((m) => <SaldoTd key={m} v={saldo(m)} />)}
                <SaldoTd v={MESES.reduce((a, m) => a + saldo(m), 0)} total />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {view === 'ano' && totalItems > 0 && isDesktop && (
        <p className="table-hint">Enter/↓ desce · ↑ sobe · clique direito na célula para anotação · clique no nome para editar o item · clique nos totais para ver o que falta</p>
      )}

      {/* FAB no celular */}
      {view === 'mes' && <button className="fab show-sm" onClick={() => setAddItem({ tipo: 'Gastos' })} aria-label="Adicionar item"><Plus size={26} /></button>}

      {/* Barra de seleção */}
      {selection && (
        <div className="select-bar">
          <span><strong>{selection.items.length}</strong> selecionado(s) em {sectionOf(selection.tipo)?.label}</span>
          <div>
            <button className="btn btn-sm btn-ghost" onClick={() => groupSelected(selection.tipo, selection.items)} disabled={selection.items.length < 2}><Layers size={15} /> Agrupar</button>
            <button className="btn btn-sm btn-ghost" onClick={() => ungroupSelected(selection.tipo, selection.items)} disabled={!selection.items.length}><Ungroup size={15} /> Desagrupar</button>
            <button className="btn btn-sm btn-danger-soft" disabled={!selection.items.length} onClick={async () => {
              if (await confirm({ title: `Excluir ${selection.items.length} item(ns)?`, message: 'Os valores desses itens em todos os anos também serão removidos.', danger: true, confirmLabel: 'Excluir' })) {
                removeItems(selection.tipo, selection.items); setSelection(null);
              }
            }}><Trash2 size={15} /> Excluir</button>
            <button className="icon-btn" onClick={() => setSelection(null)} aria-label="Cancelar seleção"><X size={18} /></button>
          </div>
        </div>
      )}

      {/* Menus e formulários */}
      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Planilha" subtitle={`Ano ${ano}`} size="sm">
        <ActionList actions={[
          { icon: <Plus size={18} />, label: 'Novo item', onClick: () => { setMoreOpen(false); setAddItem({ tipo: 'Gastos' }); } },
          { icon: <FolderPlus size={18} />, label: 'Nova categoria', hint: 'Ex: Viagem, Cartão, Pets', onClick: () => { setMoreOpen(false); setCatSheet({}); } },
          { icon: <Copy size={18} />, label: `Copiar valores para ${MESES_LONGOS[mesIdx]}`, hint: `Preenche só o que está vazio, usando ${mesIdx === 0 ? 'Dez do ano anterior' : MESES[mesIdx - 1]}`, onClick: () => { setMoreOpen(false); copyPrevMonth(); } },
          { icon: <Download size={18} />, label: 'Exportar CSV', hint: 'Abre no Excel / Google Sheets', onClick: exportCSV },
        ]} />
      </Sheet>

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

      {addItem && (
        <AddItemSheet initialTipo={addItem.tipo} sections={sections} mesLabel={MESES_LONGOS[mesIdx]} nameTaken={nameTaken}
          onClose={() => setAddItem(null)} onSave={(v) => { addNewItem(v); setAddItem(null); }} />
      )}

      {catSheet && (
        <CategorySheet edit={catSheet.edit} cfg={catSheet.edit ? cfgs[catSheet.edit] : null} onClose={() => setCatSheet(null)}
          onSave={(v) => saveCategory(v, catSheet.edit)} onDelete={() => deleteCategory(catSheet.edit)} />
      )}

      {itemSheet && (
        <ItemSheet key={itemSheet.item} {...itemSheet} sections={sections} color={itemColors[itemSheet.tipo]?.[itemSheet.item]} list={categorias[itemSheet.tipo] || []}
          mesIdx={mesIdx} ano={ano}
          onClose={() => setItemSheet(null)}
          onRename={(n) => { if (renameItem(itemSheet.tipo, itemSheet.item, n)) setItemSheet((x) => ({ ...x, item: n.trim() || x.item })); }}
          onColor={(c) => setItemColor(itemSheet.tipo, itemSheet.item, c)}
          onMove={(d) => moveItem(itemSheet.tipo, itemSheet.item, d)}
          onRepeat={(i) => { repeatForward(itemSheet.item, i); setItemSheet(null); }}
          onClear={() => { clearYear(itemSheet.item); setItemSheet(null); }}
          onDelete={async () => {
            if (await confirm({ title: `Excluir "${itemSheet.item}"?`, message: 'Os valores e anotações deste item serão removidos de todos os anos.', danger: true, confirmLabel: 'Excluir' })) {
              removeItems(itemSheet.tipo, [itemSheet.item]); setItemSheet(null);
            }
          }} />
      )}

      {cellSheet && (
        <CellSheet key={`${cellSheet.item}-${cellSheet.mes}`} {...cellSheet} ano={ano} sec={sectionOf(cellSheet.tipo)}
          value={raw(cellSheet.mes, cellSheet.item)} checked={isChecked(cellSheet.mes, cellSheet.item)} note={nota(cellSheet.mes, cellSheet.item)}
          onClose={() => setCellSheet(null)}
          onSave={({ value, checked, note }) => {
            commitValor(cellSheet.mes, cellSheet.item, value);
            setYearMonth('checks', cellSheet.mes, cellSheet.item, checked);
            setNota(cellSheet.mes, cellSheet.item, note);
            setCellSheet(null);
          }}
          onRepeat={(v) => { repeatForward(cellSheet.item, MESES.indexOf(cellSheet.mes), v); }}
          onItemOptions={() => { setItemSheet({ tipo: cellSheet.tipo, item: cellSheet.item }); setCellSheet(null); }} />
      )}
    </div>
  );
}

// ---------- Componentes de apoio ----------
function Kpi({ label, value, done, doneLabel, color, icon }) {
  const pct = value > 0 ? Math.min(100, Math.round((done / value) * 100)) : 0;
  return (
    <div className="kpi" style={{ '--k': color }}>
      <span className="kpi-label">{icon} {label}</span>
      <strong className="kpi-value">{fmtBRL(value)}</strong>
      <div className="kpi-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>
      <span className="kpi-sub">{pct}% {doneLabel}</span>
    </div>
  );
}

function SaldoTd({ v, total }) {
  return <td className={`num ${total ? 'col-total' : ''} ${v < 0 ? 'neg' : v > 0 ? 'pos' : 'zero'}`}>{fmtBRL(v)}</td>;
}

function moveFocus(e, dir) {
  const td = e.target.closest('td');
  const col = e.target.dataset.col;
  const table = e.target.closest('table');
  const inputs = Array.from(table.querySelectorAll(`input.cell-input[data-col="${col}"]`));
  const i = inputs.indexOf(e.target);
  const next = inputs[i + dir];
  if (next) { next.focus(); next.select(); } else if (td) e.target.blur();
}

function Cell({ value, checked, note, tint, isNow, sec, col, onChange, onCommit, onToggle, onMenu, item, mes }) {
  const lp = useLongPress(onMenu);
  return (
    <td className={`cell ${checked ? 'is-checked' : ''} ${note ? 'has-note' : ''} ${isNow ? 'is-now' : ''}`} style={tint ? { '--tint': tint } : undefined} {...lp}>
      <button className="cell-check" onClick={onToggle} aria-label={checked ? `Desmarcar ${item} em ${mes}` : `Marcar ${item} em ${mes} como ${sec.feito}`} title={checked ? `Desmarcar` : `Marcar como ${sec.feito}`}>
        {checked && <Check size={11} strokeWidth={3.5} />}
      </button>
      <input className="cell-input" inputMode="decimal" data-col={col} value={value} placeholder="—" style={{ '--sec': sec.color }}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => onCommit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); onCommit(e.target.value); moveFocus(e, e.shiftKey ? -1 : 1); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); onCommit(e.target.value); moveFocus(e, -1); }
          else if (e.key === 'Escape') e.target.blur();
        }}
        title={note || undefined} aria-label={`${item} em ${mes}`} />
      {note && <span className="note-flag" aria-hidden="true" />}
    </td>
  );
}

function MonthView({ sections, categorias, itemColors, mesIdx, raw, isChecked, nota, total, saldo, setRaw, commitValor, toggleCheck, setCellSheet, setSectionSheet, collapsed, setCollapsed, saldoAcumulado, ano }) {
  const mes = MESES[mesIdx];
  const s0 = saldo(mes);
  return (
    <div className="month-view">
      {sections.map((s) => {
        const items = categorias[s.key] || [];
        if (!items.length && s.custom) return null;
        const t = total(mes, items);
        const falta = total(mes, items, 'pendentes');
        const doneCount = items.filter((it) => isChecked(mes, it)).length;
        const isCol = collapsed[s.key];
        return (
          <section key={s.key} className="mcard" style={{ '--sec': s.color }}>
            <header className="mcard-head">
              <button className="mcard-title" onClick={() => setCollapsed((c) => ({ ...c, [s.key]: !c[s.key] }))} aria-expanded={!isCol}>
                <span className="mcard-ico"><s.Icon size={16} /></span>
                <span className="mcard-name">{s.label}<small>{doneCount}/{items.length} {s.feito}{doneCount === 1 ? '' : 's'}</small></span>
              </button>
              <strong className="num">{fmtBRL(t)}</strong>
              <button className="icon-btn sm" onClick={() => setSectionSheet(s.key)} aria-label={`Opções de ${s.label}`}><MoreHorizontal size={16} /></button>
            </header>
            {!isCol && (
              <ul className="mlist">
                {items.map((it) => {
                  const c = isChecked(mes, it);
                  const n = nota(mes, it);
                  return (
                    <li key={it} className={`mrow ${c ? 'done' : ''}`} style={{ '--ic': itemColors[s.key]?.[it] || s.color }}>
                      <button className={`mcheck ${c ? 'on' : ''}`} onClick={() => toggleCheck(mes, it)} aria-label={c ? `Desmarcar ${it}` : `Marcar ${it} como ${s.feito}`}>
                        {c && <Check size={14} strokeWidth={3.5} />}
                      </button>
                      <button className="mname" onClick={() => setCellSheet({ tipo: s.key, item: it, mes })}>
                        <span>{it}</span>
                        {n && <small><StickyNote size={11} /> {n}</small>}
                      </button>
                      <input className="minput num" inputMode="decimal" placeholder="0,00" value={raw(mes, it)}
                        onChange={(e) => setRaw(mes, it, e.target.value)} onFocus={(e) => e.target.select()} onBlur={(e) => commitValor(mes, it, e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} aria-label={`Valor de ${it}`} />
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
      <div className={`saldo-card ${s0 < 0 ? 'neg' : ''}`}>
        <div><span>Saldo de {MESES_LONGOS[mesIdx]}</span><strong className="num">{fmtBRL(s0)}</strong></div>
        <div><span>Confirmado</span><strong className="num">{fmtBRL(saldo(mes, 'validados'))}</strong></div>
        <div><span>Acumulado em {ano}</span><strong className="num">{fmtBRL(saldoAcumulado(mesIdx))}</strong></div>
      </div>
      <p className="table-hint">Toque no círculo para marcar como pago · toque no nome para anotação e opções</p>
    </div>
  );
}

function AddItemSheet({ initialTipo, sections, mesLabel, nameTaken, onClose, onSave }) {
  const [tipo, setTipo] = useState(initialTipo);
  const [nome, setNome] = useState('');
  const [cor, setCor] = useState('');
  const [valor, setValor] = useState('');
  const [aplicar, setAplicar] = useState('seguintes');
  const [error, setError] = useState('');
  const submit = (e) => {
    e?.preventDefault();
    const n = nome.trim();
    if (!n) return setError('Dê um nome ao item.');
    if (nameTaken(n)) return setError('Já existe um item com esse nome. Use um nome diferente (ex: "Internet casa").');
    onSave({ tipo, nome: n, cor, valor, aplicar });
  };
  return (
    <Sheet open onClose={onClose} title="Novo item" subtitle="Planilha"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={submit}>Adicionar</button></>}>
      <form onSubmit={submit} className="form">
        <Field label="Categoria">
          <div className="chip-wrap">
            {sections.map((s) => (
              <button type="button" key={s.key} className={`chip chip-sec ${tipo === s.key ? 'on' : ''}`} style={{ '--sec': s.color }} onClick={() => setTipo(s.key)}>
                <s.Icon size={14} /> {s.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Nome" error={error}>
          <input className="input" placeholder="Ex: Aluguel, Salário, Tesouro…" value={nome} onChange={(e) => { setNome(e.target.value); setError(''); }} />
        </Field>
        <div className="grid-2">
          <Field label="Valor mensal (opcional)">
            <div className="input-affix"><span className="affix">R$</span><input className="input num" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
          </Field>
          <Field label="Aplicar em">
            <select className="input" value={aplicar} onChange={(e) => setAplicar(e.target.value)} disabled={!valor}>
              <option value="mes">Só {mesLabel}</option>
              <option value="seguintes">{mesLabel} em diante</option>
              <option value="todos">Todos os meses</option>
            </select>
          </Field>
        </div>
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
  const submit = (e) => {
    e?.preventDefault();
    const err = onSave({ nome, op, cor });
    if (err) setError(err); else onClose();
  };
  return (
    <Sheet open onClose={onClose} title={edit ? 'Editar categoria' : 'Nova categoria'} subtitle="Planilha"
      footer={<>
        {edit && <button className="btn btn-danger-soft mr-auto" onClick={onDelete}><Trash2 size={16} /> Excluir</button>}
        <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={submit}>{edit ? 'Salvar' : 'Criar'}</button>
      </>}>
      <form onSubmit={submit} className="form">
        <Field label="Nome" error={error}><input className="input" placeholder="Ex: Viagem, Cartão, Pets" value={nome} onChange={(e) => { setNome(e.target.value); setError(''); }} /></Field>
        <Field label="Como entra no saldo?">
          <Segmented full value={op} onChange={setOp} options={[{ value: 'soma', label: 'Entrada (+)' }, { value: 'subtracao', label: 'Saída (−)' }]} />
        </Field>
        <Field label="Cor"><ColorSwatches value={cor} onChange={setCor} /></Field>
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

function ItemSheet({ tipo, item, sections, color, list, mesIdx, ano, onClose, onRename, onColor, onMove, onRepeat, onClear, onDelete }) {
  const [nome, setNome] = useState(item);
  const [showColor, setShowColor] = useState(false);
  const sec = sections.find((s) => s.key === tipo);
  const idx = list.indexOf(item);
  return (
    <Sheet open onClose={onClose} title={item} subtitle={sec?.label} size="sm">
      <form className="rename-row" onSubmit={(e) => { e.preventDefault(); onRename(nome); }}>
        <input className="input" value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Nome do item" />
        <button className="btn btn-primary" disabled={!nome.trim() || nome.trim() === item}>Renomear</button>
      </form>
      {showColor && <div className="pad-y"><ColorSwatches value={color || ''} onChange={(c) => { onColor(c); setShowColor(false); }} allowNone /></div>}
      <ActionList actions={[
        { icon: <Palette size={18} />, label: 'Cor do item', hint: color ? 'Cor personalizada' : 'Usando a cor da categoria', onClick: () => setShowColor((s) => !s) },
        { icon: <ArrowUp size={18} />, label: 'Mover para cima', disabled: idx <= 0, onClick: () => onMove(-1) },
        { icon: <ArrowDown size={18} />, label: 'Mover para baixo', disabled: idx >= list.length - 1, onClick: () => onMove(1) },
        { icon: <Repeat size={18} />, label: `Repetir valor de ${MESES[mesIdx]} até Dez`, hint: `Copia o valor de ${MESES_LONGOS[mesIdx]}/${ano} para os meses seguintes`, onClick: () => onRepeat(mesIdx) },
        { icon: <Eraser size={18} />, label: `Limpar valores de ${ano}`, onClick: onClear },
        { divider: true },
        { icon: <Trash2 size={18} />, label: 'Excluir item', danger: true, onClick: onDelete },
      ]} />
    </Sheet>
  );
}

function CellSheet({ item, mes, ano, sec, value, checked, note, onClose, onSave, onRepeat, onItemOptions }) {
  const [v, setV] = useState(value);
  const [c, setC] = useState(checked);
  const [n, setN] = useState(note);
  const mi = MESES.indexOf(mes);
  return (
    <Sheet open onClose={onClose} title={item} subtitle={`${MESES_LONGOS[mi]} ${ano} · ${sec?.label}`}
      footer={<>
        <button className="btn btn-ghost mr-auto" onClick={onItemOptions}><Tag size={16} /> Opções do item</button>
        <button className="btn btn-primary" onClick={() => onSave({ value: v, checked: c, note: n })}>Salvar</button>
      </>}>
      <div className="form">
        <Field label="Valor">
          <div className="input-affix input-lg"><span className="affix">R$</span><input className="input num" inputMode="decimal" placeholder="0,00" value={v} onChange={(e) => setV(e.target.value)} /></div>
        </Field>
        <button type="button" className={`toggle-row ${c ? 'on' : ''}`} style={{ '--sec': sec?.color }} onClick={() => setC(!c)}>
          <span className="mcheck">{c && <Check size={14} strokeWidth={3.5} />}</span>
          <span>{c ? `Marcado como ${sec?.feito}` : `Marcar como ${sec?.feito}`}</span>
        </button>
        <Field label="Anotação"><textarea className="input" rows={3} placeholder="Ex: pago no cartão, vence dia 10…" value={n} onChange={(e) => setN(e.target.value)} /></Field>
        {mi < 11 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onSave({ value: v, checked: c, note: n }); onRepeat(v); }}><Repeat size={15} /> Salvar e repetir até Dez</button>}
      </div>
    </Sheet>
  );
}
