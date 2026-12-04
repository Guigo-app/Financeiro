import { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { TrendingUp, TrendingDown, PiggyBank, Wallet, Table2, ChartColumn } from 'lucide-react';
import { useApp } from '../lib/store';
import { MESES, MESES_LONGOS, fmtBRL, fmtBRLCompact } from '../lib/utils';
import { monthValue, isOnCard } from '../lib/periods';
import { itensDaFatura, catsPessoais } from '../lib/cards';
import { labelOf } from '../lib/expenseCats';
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
  const [showTable, setShowTable] = useState(false);
  const dark = document.documentElement.dataset.theme === 'dark';
  const C = dark ? MARKS.dark : MARKS.light;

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

  // Onde está o dinheiro: itens da planilha; a fatura do cartão é aberta nas categorias e subcategorias das compras
  // (o valor confirmado do cartão no mês é dividido na proporção do que foi comprado em cada categoria)
  const rankingDe = (breakdown) => {
    const st = data.settings || {};
    const pseudo = catsPessoais(st);
    const acc = {};
    const add = (key, base, valor, sub) => {
      acc[key] = acc[key] || { ...base, v: 0, subs: {} };
      acc[key].v += valor;
      if (sub) acc[key].subs[sub] = (acc[key].subs[sub] || 0) + valor;
    };
    (categorias[breakdown] || []).forEach((it) => {
      const card = (st.cartoes || []).find((c) => c.item === it);
      meses.forEach((mes) => {
        const val = v(mes, it);
        if (!val) return;
        if (card) {
          const lista = itensDaFatura(card, st.compras, { y: ano, m: MESES.indexOf(mes) });
          const soma = lista.reduce((a, x) => a + x.valor, 0);
          if (soma > 0) {
            lista.forEach((x) => {
              const l = labelOf(pseudo, x.compra.categoria);
              add(`n:${l.cat.nome.toLowerCase()}`, { it: l.cat.nome, icone: l.cat.icone, cor: l.cat.cor, cartao: true }, (x.valor / soma) * val, l.subName || x.compra.titulo || '');
            });
            return;
          }
        }
        add(`n:${it.toLowerCase()}`, { it }, val);
      });
    });
    const items = Object.values(acc).filter((x) => x.v > 0.005).sort((a, b) => b.v - a.v)
      .map((x) => ({ ...x, subs: Object.entries(x.subs).filter(([, s]) => s > 0.005).sort((a, b) => b[1] - a[1]) }));
    const top = items.slice(0, 10);
    const rest = items.slice(10).reduce((a, x) => a + x.v, 0);
    if (rest > 0) top.push({ it: `Outros (${items.length - 10})`, v: rest, other: true, subs: [] });
    return top;
  };
  // um quadro para cada: Despesas, Rendas, Investimentos (e categorias próprias)
  const quadros = [
    { key: 'Rendas', titulo: 'Rendas', cor: C.inc },
    { key: 'Gastos', titulo: 'Despesas', cor: C.exp },
    { key: 'Investimentos', titulo: 'Investimentos', cor: C.inv },
    ...customKeys.map((c) => ({ key: c, titulo: c, cor: cfgs[c]?.cor })),
  ].map((q) => { const rk = rankingDe(q.key); return { ...q, rk, tot: rk.reduce((a, x) => a + x.v, 0), max: rk[0]?.v || 1 }; });

  const hasData = monthly.some((d) => d.Rendas || d.Despesas || d.Investimentos);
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
          <div className="kpis gr-kpis gr-kpis-4">
            <Stat label="Rendas" value={fmtBRL(rendas)} icon={<TrendingUp size={15} />} color="var(--inc)" sub="o que entrou" />
            <Stat label="Despesas" value={fmtBRL(gastos)} icon={<TrendingDown size={15} />} color="var(--exp)" sub={rendas > 0 ? `${Math.round((gastos / rendas) * 100)}% das rendas` : null} />
            <Stat label="Investido" value={fmtBRL(invest)} icon={<PiggyBank size={15} />} color="var(--inv)" sub={rendas > 0 ? `${Math.round((invest / rendas) * 100)}% das rendas` : null} />
            <div className={`kpi kpi-saldo ${saldo < 0 ? 'neg' : ''}`}>
              <span className="kpi-label">Saldo · {periodLabel}</span>
              <span className="kpi-ico"><Wallet size={15} /></span>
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


            {quadros.filter((q) => q.rk.length || ['Gastos', 'Rendas', 'Investimentos'].includes(q.key)).map((q) => (
              <section key={q.key} className="chart-card span-2 where-card" style={{ '--qc': q.cor }}>
                <header>
                  <div><h3>{q.titulo}</h3><p className="muted small">{periodLabel} · {fmtBRL(q.tot)}</p></div>
                </header>
                {q.rk.length === 0 ? <p className="muted small pad-y">Nada confirmado em {q.titulo.toLowerCase()} no período.</p> : (
                  <ul className="rank">
                    {q.rk.map((r) => (
                      <li key={r.it}>
                        <div className="rank-top"><span>{r.icone && <span className="rank-ico">{r.icone}</span>}{r.it}{r.cartao && <small className="muted rank-cc"> · cartão</small>}</span><span className="num">{fmtBRL(r.v)} <small className="muted">{Math.round((r.v / q.tot) * 100)}%</small></span></div>
                        <div className="rank-bar"><span style={{ width: `${(r.v / q.max) * 100}%`, background: r.other ? C.axis : r.cor || q.cor }} /></div>
                        {r.subs.length > 0 && (
                          <ul className="rank-subs">
                            {r.subs.slice(0, 8).map(([n, s]) => (
                              <li key={n}>
                                <span className="rs-name">{n}</span>
                                <span className="rs-bar"><b style={{ width: `${(s / r.v) * 100}%`, background: r.cor || q.cor }} /></span>
                                <span className="num">{fmtBRL(s)} <small className="muted">{Math.round((s / r.v) * 100)}%</small></span>
                              </li>
                            ))}
                            {r.subs.length > 8 && <li className="muted small">+ {r.subs.length - 8} outras</li>}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, icon, color, sub }) {
  return (
    <div className="kpi" style={{ '--k': color }}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-ico">{icon}</span>
      <strong className="kpi-value">{value}</strong>
      {sub && <span className="kpi-sub">{sub}</span>}
    </div>
  );
}
