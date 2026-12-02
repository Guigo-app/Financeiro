import { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, AreaChart, Area, ReferenceLine } from 'recharts';
import { TrendingUp, TrendingDown, PiggyBank, Wallet, Percent, Table2, ChartColumn } from 'lucide-react';
import { useApp } from '../lib/store';
import { MESES, MESES_LONGOS, fmtBRL, fmtBRLCompact } from '../lib/utils';
import { monthValue, isOnCard } from '../lib/periods';
import { Segmented, Stepper, Empty } from '../components/ui';

// Cores da identidade do app: verde = rendas, vermelho = despesas, azul = investimentos
const MARKS = {
  light: { inc: '#10B981', exp: '#EF4444', inv: '#3B82F6', grid: '#E2E8F0', axis: '#64748B', surface: '#FFFFFF' },
  dark: { inc: '#34D399', exp: '#F87171', inv: '#60A5FA', grid: '#1E293B', axis: '#94A3B8', surface: '#111827' },
};

export default function Graficos() {
  const { data, ano, setAno, isDesktop } = useApp();
  const modo = 'realizado'; // só o que foi confirmado na planilha
  const [periodo, setPeriodo] = useState('ano'); // 'ano' | 's1' | 's2' | índice do mês
  const [breakdown, setBreakdown] = useState('Gastos');
  const [showTable, setShowTable] = useState(false);
  const dark = document.documentElement.dataset.theme === 'dark';
  const C = dark ? MARKS.dark : MARKS.light;
  const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || '#0EA5E9';

  const anoKey = `ano_${ano}`;
  const { categorias, custom_categories: cfgs, valores, checks } = data;

  // soma mensal + quinzenas; itens pagos no cartão não contam (já estão na fatura)
  const v = (mes, item) => (isOnCard(data.settings, item) ? 0 : monthValue({ valores, checks }, anoKey, MESES.indexOf(mes), item, modo === 'realizado'));
  const tot = (mes, key) => (categorias[key] || []).reduce((a, it) => a + v(mes, it), 0);
  const customKeys = Object.keys(cfgs);
  const saldoMes = (mes) => {
    let s = tot(mes, 'Rendas') - tot(mes, 'Gastos') - tot(mes, 'Investimentos');
    customKeys.forEach((c) => { s += cfgs[c].operacao === 'soma' ? tot(mes, c) : -tot(mes, c); });
    return s;
  };

  // meses do período filtrado (ano, semestre ou um mês)
  const meses = periodo === 'ano' ? MESES : periodo === 's1' ? MESES.slice(0, 6) : periodo === 's2' ? MESES.slice(6) : [MESES[periodo]];
  const monthly = useMemo(() => {
    const saldos = meses.map((mes) => saldoMes(mes));
    return meses.map((mes, i) => ({
      mes: meses.length === 1 ? MESES_LONGOS[MESES.indexOf(mes)] : mes, Rendas: tot(mes, 'Rendas'), Despesas: tot(mes, 'Gastos'), Investimentos: tot(mes, 'Investimentos'),
      Saldo: saldos[i], Acumulado: saldos.slice(0, i + 1).reduce((x, y) => x + y, 0),
    }));
  }, [data, ano, periodo]); // eslint-disable-line react-hooks/exhaustive-deps

  const sum = (key) => meses.reduce((a, m) => a + tot(m, key), 0);
  const rendas = sum('Rendas'), gastos = sum('Gastos'), invest = sum('Investimentos');
  const saldo = meses.reduce((a, m) => a + saldoMes(m), 0);
  const taxa = rendas > 0 ? Math.round((invest / rendas) * 100) : 0;

  const ranking = useMemo(() => {
    const items = (categorias[breakdown] || []).map((it) => ({ it, v: meses.reduce((a, m) => a + v(m, it), 0) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
    const top = items.slice(0, 8);
    const rest = items.slice(8).reduce((a, x) => a + x.v, 0);
    if (rest > 0) top.push({ it: `Outros (${items.length - 8})`, v: rest, other: true });
    return top;
  }, [categorias, breakdown, periodo, data, ano, modo]); // eslint-disable-line react-hooks/exhaustive-deps
  const rankTotal = ranking.reduce((a, x) => a + x.v, 0);
  const rankMax = ranking[0]?.v || 1;

  const hasData = monthly.some((d) => d.Rendas || d.Despesas || d.Investimentos);
  const breakColor = breakdown === 'Rendas' ? C.inc : breakdown === 'Gastos' ? C.exp : breakdown === 'Investimentos' ? C.inv : cfgs[breakdown]?.cor;
  const periodLabel = periodo === 'ano' ? `${ano}` : periodo === 's1' ? `1º semestre ${ano}` : periodo === 's2' ? `2º semestre ${ano}` : `${MESES_LONGOS[periodo]} ${ano}`;
  const umMes = meses.length === 1;

  const tooltipStyle = { background: C.surface, border: `1px solid ${C.grid}`, borderRadius: 12, boxShadow: '0 8px 24px rgba(0,0,0,.12)', fontSize: 13 };

  return (
    <div className="page">
      <div className="toolbar">
        <Stepper label={ano} onPrev={() => setAno(ano - 1)} onNext={() => setAno(ano + 1)} onLabelClick={() => setAno(new Date().getFullYear())} />
        <select className="input input-auto" value={periodo} onChange={(e) => setPeriodo(['ano', 's1', 's2'].includes(e.target.value) ? e.target.value : Number(e.target.value))} aria-label="Período">
          <option value="ano">Ano inteiro</option>
          <option value="s1">1º semestre</option>
          <option value="s2">2º semestre</option>
          {MESES_LONGOS.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>
      </div>

      {!hasData ? (
        <Empty icon="📊" title={`Nada confirmado em ${periodLabel.toLowerCase()}`} text="Os gráficos mostram só o que foi marcado como confirmado na Planilha." />
      ) : (
        <>
          <div className="kpis kpis-5">
            <Stat label="Rendas" value={fmtBRL(rendas)} icon={<TrendingUp size={15} />} color="var(--inc)" />
            <Stat label="Despesas" value={fmtBRL(gastos)} icon={<TrendingDown size={15} />} color="var(--exp)" sub={rendas > 0 ? `${Math.round((gastos / rendas) * 100)}% das rendas` : null} />
            <Stat label="Investido" value={fmtBRL(invest)} icon={<PiggyBank size={15} />} color="var(--inv)" />
            <Stat label="Taxa de investimento" value={`${taxa}%`} Icon={Percent} color="var(--brand-text)" sub="do que entrou" />
            <div className={`kpi kpi-saldo ${saldo < 0 ? 'neg' : ''}`}>
              <span className="kpi-label"><Wallet size={15} /> Saldo · {periodLabel}</span>
              <strong className="kpi-value">{fmtBRL(saldo)}</strong>
              <span className="kpi-sub">só valores confirmados</span>
            </div>
          </div>

          <div className="chart-grid">
            <section className="chart-card span-2">
              <header>
                <div><h3>{umMes ? 'Entradas e saídas do mês' : 'Entradas e saídas por mês'}</h3><p className="muted small">Valores confirmados · {periodLabel}</p></div>
                <Segmented size="sm" value={showTable ? 't' : 'c'} onChange={(x) => setShowTable(x === 't')} options={[{ value: 'c', icon: <ChartColumn size={15} />, title: 'Gráfico' }, { value: 't', icon: <Table2 size={15} />, title: 'Tabela' }]} />
              </header>
              {showTable ? (
                <div className="mini-table-wrap">
                  <table className="mini-table">
                    <thead><tr><th>Mês</th><th>Rendas</th><th>Despesas</th><th>Investimentos</th><th>Saldo</th></tr></thead>
                    <tbody>{monthly.map((d) => <tr key={d.mes}><td>{d.mes}</td><td className="num">{fmtBRL(d.Rendas)}</td><td className="num">{fmtBRL(d.Despesas)}</td><td className="num">{fmtBRL(d.Investimentos)}</td><td className={`num ${d.Saldo < 0 ? 'neg' : 'pos'}`}>{fmtBRL(d.Saldo)}</td></tr>)}</tbody>
                  </table>
                </div>
              ) : (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthly} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%">
                      <CartesianGrid vertical={false} stroke={C.grid} />
                      <XAxis dataKey="mes" axisLine={false} tickLine={false} interval={0} tick={{ fontSize: isDesktop ? 12 : 10, fill: C.axis }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: C.axis }} tickFormatter={isDesktop ? fmtBRLCompact : (v) => fmtBRLCompact(v).replace(/R\$\s?/, '')} width={isDesktop ? 68 : 44} />
                      <Tooltip formatter={(val) => fmtBRL(val)} contentStyle={tooltipStyle} cursor={{ fill: dark ? 'rgba(255,255,255,.04)' : 'rgba(15,23,42,.04)' }} />
                      <Legend iconType="circle" itemSorter={null} wrapperStyle={{ fontSize: 13, paddingTop: 8 }} />
                      <Bar dataKey="Rendas" fill={C.inc} radius={[4, 4, 0, 0]} maxBarSize={22} />
                      <Bar dataKey="Despesas" fill={C.exp} radius={[4, 4, 0, 0]} maxBarSize={22} />
                      <Bar dataKey="Investimentos" fill={C.inv} radius={[4, 4, 0, 0]} maxBarSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            {!umMes && <section className="chart-card">
              <header><div><h3>Saldo acumulado</h3><p className="muted small">Quanto sobra somando mês a mês · {periodLabel}</p></div></header>
              <div className="chart-box chart-box-sm">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={monthly} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="accFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={brand} stopOpacity={0.25} />
                        <stop offset="100%" stopColor={brand} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={C.grid} />
                    <XAxis dataKey="mes" axisLine={false} tickLine={false} interval={0} tick={{ fontSize: isDesktop ? 12 : 10, fill: C.axis }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: C.axis }} tickFormatter={isDesktop ? fmtBRLCompact : (v) => fmtBRLCompact(v).replace(/R\$\s?/, '')} width={isDesktop ? 68 : 44} />
                    <ReferenceLine y={0} stroke={C.axis} strokeDasharray="4 4" />
                    <Tooltip formatter={(val) => fmtBRL(val)} contentStyle={tooltipStyle} />
                    <Area type="monotone" dataKey="Acumulado" stroke={brand} strokeWidth={2} fill="url(#accFill)" dot={{ r: 4, strokeWidth: 2, fill: C.surface }} activeDot={{ r: 6 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>}

            <section className={`chart-card ${umMes ? 'span-2' : ''}`}>
              <header>
                <div><h3>Onde está o dinheiro</h3><p className="muted small">{periodLabel}</p></div>
                <select className="input input-auto input-sm" value={breakdown} onChange={(e) => setBreakdown(e.target.value)} aria-label="Categoria">
                  <option value="Gastos">Despesas</option><option value="Rendas">Rendas</option><option value="Investimentos">Investimentos</option>
                  {customKeys.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </header>
              {ranking.length === 0 ? <p className="muted small pad-y">Nada lançado nesta categoria no período.</p> : (
                <ul className="rank">
                  {ranking.map((r) => (
                    <li key={r.it}>
                      <div className="rank-top"><span>{r.it}</span><span className="num">{fmtBRL(r.v)} <small className="muted">{Math.round((r.v / rankTotal) * 100)}%</small></span></div>
                      <div className="rank-bar"><span style={{ width: `${(r.v / rankMax) * 100}%`, background: r.other ? C.axis : breakColor }} /></div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, icon, color, sub }) {
  return (
    <div className="kpi" style={{ '--k': color }}>
      <span className="kpi-label">{icon} {label}</span>
      <strong className="kpi-value">{value}</strong>
      {sub && <span className="kpi-sub">{sub}</span>}
    </div>
  );
}
