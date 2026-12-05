import { useMemo, useState } from 'react';
import { ArrowLeft, Plus, Pencil, Search, Check, HandCoins, ArrowRight, Trash2, LogOut, LoaderCircle, CircleCheck, Tags, X, Copy, ChevronDown } from 'lucide-react';
import { useApp } from '../lib/store';
import { supabase } from '../lib/supabase';
import { fmtBRL, parseUserMoney, todayISO, isoToBR, brToISO, MESES_LONGOS, sameUser, fmtDataCurta, fmtNum, uid } from '../lib/utils';
import { catsOf, catOf, isMissingColumn, CATEGORIAS_SQL, parseCat, encodeCat, labelOf, withCatPatch, isDefaultCat } from '../lib/expenseCats';
import { participantes, calcBalances, simplify } from '../lib/split';
import { Sheet, Field, Segmented, ColorSwatches, EmojiPicker, Avatar, AvatarStack, Empty, UserChips, Icone } from '../components/ui';
import { isImagemIcone } from '../lib/emojis';
import { useToast, useConfirm } from '../lib/hooks';

const myNet = (net, me) => Object.entries(net).find(([k]) => sameUser(k, me))?.[1] || 0;
const expDateISO = (e) => brToISO(e.date) || todayISO();

export default function Contas() {
  const { grupos, grupoMembros, sharedExpenses, appUsers, loggedUser } = useApp();
  const [openId, setOpenId] = useState(null);
  const [groupSheet, setGroupSheet] = useState(null); // {} novo | { grupo }

  const membersOf = (gid) => (grupoMembros[gid] || []).map((uid) => appUsers.find((u) => u.id === uid)).filter(Boolean);
  const grupo = grupos.find((g) => g.id === openId);

  if (grupo) return <GroupDetail grupo={grupo} members={membersOf(grupo.id)} onBack={() => setOpenId(null)} onEdit={() => setGroupSheet({ grupo })} groupSheet={groupSheet} setGroupSheet={setGroupSheet} />;

  return (
    <div className="page">
      <div className="toolbar">
        <div className="toolbar-title"><h2 className="page-title-brand">Meus grupos de contas</h2><span className="muted small">{grupos.length} grupo(s)</span></div>
        <div className="toolbar-end"><button className="btn btn-primary hide-sm" onClick={() => setGroupSheet({})}><Plus size={16} /> Novo grupo</button></div>
      </div>
      {grupos.length === 0 ? (
        <Empty icon="🤝" title="Nenhum grupo ainda" text="Crie um grupo para dividir contas da casa, viagens ou aquele churrasco — o app calcula quem deve a quem."
          action={<button className="btn btn-primary" onClick={() => setGroupSheet({})}><Plus size={16} /> Criar grupo</button>} />
      ) : (
        <div className="group-grid">
          {grupos.map((g) => {
            const members = membersOf(g.id);
            const exps = sharedExpenses.filter((e) => e.grupo_id === g.id);
            const bal = myNet(calcBalances(exps, members.map((m) => m.username)), loggedUser);
            return (
              <button key={g.id} className="group-card" style={{ '--g': g.cor || 'var(--brand)' }} onClick={() => setOpenId(g.id)}>
                <span className="group-emoji"><Icone v={g.icone} /></span>
                <span className="group-info">
                  <strong>{g.nome}</strong>
                  <AvatarStack users={members} size={22} />
                </span>
                <span className={`group-bal ${bal > 0.005 ? 'pos' : bal < -0.005 ? 'neg' : 'zero'}`}>
                  <small>{bal > 0.005 ? 'Te devem' : bal < -0.005 ? 'Você deve' : 'Tudo certo'}</small>
                  {Math.abs(bal) > 0.005 && <strong className="num">{fmtBRL(Math.abs(bal))}</strong>}
                  <small className="muted">{exps.filter((e) => expDateISO(e).slice(0, 7) === todayISO().slice(0, 7) && !(e.categoria === '__pagamento' || (e.title || '').startsWith('💸'))).length} lançamento(s) no mês</small>
                </span>
              </button>
            );
          })}
        </div>
      )}
      <button className="fab show-sm" onClick={() => setGroupSheet({})} aria-label="Novo grupo"><Plus size={26} /></button>
      {groupSheet && <GroupSheet grupo={groupSheet.grupo} members={groupSheet.grupo ? membersOf(groupSheet.grupo.id) : null} onClose={() => setGroupSheet(null)} onDeleted={() => { setGroupSheet(null); setOpenId(null); }} />}
    </div>
  );
}

// Pagamentos entre pessoas ficam guardados como lançamentos especiais (histórico / extrato)
const PAY_CAT = '__pagamento';
const isPayment = (e) => e.categoria === PAY_CAT || (e.title || '').startsWith('💸');
const payTo = (e) => (e.split_mode || '').startsWith('100_') ? e.split_mode.slice(4) : '';

function GroupDetail({ grupo, members, onBack, onEdit, groupSheet, setGroupSheet }) {
  const { sharedExpenses, setSharedExpenses, loggedUser, userName, fullName } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [period, setPeriod] = useState('atual'); // atual | anteriores | tudo
  const [catFilter, setCatFilter] = useState('');
  const [subFilter, setSubFilter] = useState('');
  const pickCat = (id) => { setCatFilter(catFilter === id ? '' : id); setSubFilter(''); };
  const [q, setQ] = useState('');
  const [expSheet, setExpSheet] = useState(null); // {} | { exp }
  const [paySheet, setPaySheet] = useState(null); // {} | { pay }
  const [catsOpen, setCatsOpen] = useState(null);

  const cats = catsOf(grupo);
  const usernames = members.map((m) => m.username);
  const exps = useMemo(() => sharedExpenses.filter((e) => e.grupo_id === grupo.id)
    .sort((a, b) => expDateISO(b).localeCompare(expDateISO(a)) || b.id - a.id), [sharedExpenses, grupo.id]);
  const net = calcBalances(exps, usernames);
  const bal = myNet(net, loggedUser);
  const transfers = simplify(net);

  const thisMonth = todayISO().slice(0, 7);
  const inPeriod = (e) => {
    const m = expDateISO(e).slice(0, 7);
    return period === 'tudo' || (period === 'atual' ? m === thisMonth : m < thisMonth);
  };
  const lab = (e) => labelOf(grupo, e.categoria);
  const matchQ = (e) => !q || `${e.title} ${e.description || ''} ${lab(e).cat.nome} ${lab(e).subName}`.toLowerCase().includes(q.toLowerCase());
  const periodItems = exps.filter((e) => inPeriod(e) && matchQ(e));
  const periodExps = periodItems.filter((e) => !isPayment(e));
  const shown = periodItems.filter((e) => (!catFilter || (!isPayment(e) && lab(e).key === catFilter)) && (!subFilter || lab(e).subKey === subFilter));

  const usedCats = cats.filter((c) => periodExps.some((e) => lab(e).key === c.id));
  const catTotals = usedCats.map((c) => {
    const inCat = periodExps.filter((e) => lab(e).key === c.id);
    const subs = {};
    inCat.forEach((e) => { const l = lab(e); if (!l.subName) return; subs[l.subKey] = subs[l.subKey] || { key: l.subKey, nome: l.subName, total: 0 }; subs[l.subKey].total += Number(e.amount); });
    return { ...c, total: inCat.reduce((a, e) => a + Number(e.amount), 0), subTotals: Object.values(subs).sort((a, b) => b.total - a.total) };
  }).sort((a, b) => b.total - a.total);
  const activeCat = catTotals.find((c) => c.id === catFilter);
  const catMax = catTotals[0]?.total || 1;
  const totalGeral = periodExps.reduce((a, e) => a + Number(e.amount), 0);
  const myShare = (e) => {
    const parts = participantes(e, usernames);
    return parts.some((p) => sameUser(p, loggedUser)) ? Number(e.amount) / parts.length : 0;
  };
  const minhaParte = periodExps.reduce((a, e) => a + myShare(e), 0);

  const byMonth = [];
  shown.forEach((e) => {
    const iso = expDateISO(e);
    const key = iso.slice(0, 7);
    let g = byMonth.find((x) => x.key === key);
    if (!g) { g = { key, label: `${MESES_LONGOS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`, items: [], total: 0 }; byMonth.push(g); }
    g.items.push(e); if (!isPayment(e)) g.total += Number(e.amount);
  });

  // quem pagou → quem divide o gasto (carinhas)
  const fluxo = (e, cls) => {
    const parts = participantes(e, usernames);
    return (
      <span className={cls} title={`${userName(e.paid_by)} pagou · dividido com ${parts.map((u) => userName(u)).join(' e ')}`}>
        <Avatar name={fullName(e.paid_by)} username={e.paid_by} size={26} />
        <ArrowRight size={14} className="exp-flow-arrow" />
        <AvatarStack users={parts.map((u) => ({ username: u, name: fullName(u) }))} size={26} />
      </span>
    );
  };
  const splitLabel = (e) => {
    const m = e.split_mode || '50_50';
    if (m === '100') return 'só os outros';
    if (m.startsWith('100_')) return `só ${userName(m.slice(4)).toLowerCase() === 'você' ? 'você' : userName(m.slice(4))}`;
    return `÷ ${usernames.length || 1}`;
  };

  // quem deve para quem (para sugerir no pagamento)
  const myDebt = transfers.find((t) => sameUser(t.from, loggedUser));
  const owedToMe = transfers.find((t) => sameUser(t.to, loggedUser));
  const periodLabel = period === 'atual' ? MESES_LONGOS[Number(thisMonth.slice(5, 7)) - 1] : period === 'anteriores' ? 'Meses anteriores' : 'Todo o período';

  return (
    <div className="page">
      <div className="toolbar">
        <button className="icon-btn icon-btn-outline" onClick={onBack} aria-label="Voltar"><ArrowLeft size={18} /></button>
        <div className="toolbar-title">
          <h2><span className="emoji-inline"><Icone v={grupo.icone} /></span> {grupo.nome}</h2>
          <span className="muted small">{members.length} participante(s)</span>
        </div>
        <div className="toolbar-end">
          <span className="hide-sm"><AvatarStack users={members} size={28} /></span>
          <button className="icon-btn icon-btn-outline" onClick={() => setCatsOpen({})} aria-label="Categorias" title="Categorias do grupo"><Tags size={16} /></button>
          <button className="icon-btn icon-btn-outline" onClick={onEdit} aria-label="Editar grupo"><Pencil size={16} /></button>
          <button className="btn btn-primary hide-sm" onClick={() => setExpSheet({})}><Plus size={16} /> Lançar gasto</button>
        </div>
      </div>

      <div className={`balance-hero ${bal > 0.005 ? 'state-pos' : bal < -0.005 ? 'state-neg' : ''}`} style={{ '--g': grupo.cor || 'var(--brand)' }}>
        <div className="bh-main">
          <span>{bal > 0.005 ? (members.length === 2 ? `${userName(owedToMe?.from || '')} te deve` : 'Você tem a receber') : bal < -0.005 ? (members.length === 2 ? `Você deve a ${userName(myDebt?.to || '')}` : 'Você deve') : 'Seu saldo'}</span>
          <strong className="num">{Math.abs(bal) > 0.005 ? fmtBRL(Math.abs(bal)) : 'Tudo certo 🎉'}</strong>
        </div>
        {members.length > 2 && transfers.length > 0 && (
          <ul className="transfers">
            {transfers.map((t, i) => (
              <li key={i}>
                <Avatar name={fullName(t.from)} username={t.from} size={24} />
                <span className="tr-text"><strong>{userName(t.from)}</strong> → <strong>{userName(t.to)}</strong></span>
                <strong className="num">{fmtBRL(t.amount)}</strong>
              </li>
            ))}
          </ul>
        )}
        {transfers.length > 0 && <button className="btn btn-on-brand" onClick={() => setPaySheet({})}><HandCoins size={16} /> Registrar pagamento</button>}
      </div>

      <div className="filters">
        <Segmented value={period} onChange={(v) => { setPeriod(v); setCatFilter(''); setSubFilter(''); }} options={[
          { value: 'atual', label: 'Este mês' }, { value: 'anteriores', label: 'Anteriores' }, { value: 'tudo', label: 'Tudo' },
        ]} />
        <div className="search"><Search size={16} /><input placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />{q && <button className="icon-btn sm" onClick={() => setQ('')} aria-label="Limpar busca"><X size={15} /></button>}</div>
        {(q.trim() || catFilter || subFilter || period !== 'atual') && (
          <button className="btn btn-ghost btn-sm limpar-filtros" onClick={() => { setQ(''); setCatFilter(''); setSubFilter(''); setPeriod('atual'); }}><X size={15} /> Limpar filtros</button>
        )}
      </div>

      {usedCats.length > 1 && (
        <div className="chip-scroll">
          <button className={`chip chip-list ${!catFilter ? 'on' : 'off-soft'}`} style={{ '--c': 'var(--brand)' }} onClick={() => pickCat('')}>Todas</button>
          {usedCats.map((c) => (
            <button key={c.id} className={`chip chip-list ${catFilter === c.id ? 'on' : 'off-soft'}`} style={{ '--c': c.cor }} onClick={() => pickCat(c.id)}>
              <span><Icone v={c.icone} /></span>{c.nome}
            </button>
          ))}
        </div>
      )}
      {activeCat?.subTotals.length > 0 && (
        <div className="chip-scroll sub-chips">
          <span className="muted small"><Icone v={activeCat.icone} /> {activeCat.nome}:</span>
          <button className={`chip chip-list ${!subFilter ? 'on' : 'off-soft'}`} style={{ '--c': activeCat.cor }} onClick={() => setSubFilter('')}>Todas</button>
          {activeCat.subTotals.map((sb) => <button key={sb.key} className={`chip chip-list ${subFilter === sb.key ? 'on' : 'off-soft'}`} style={{ '--c': activeCat.cor }} onClick={() => setSubFilter(subFilter === sb.key ? '' : sb.key)}>{sb.nome}</button>)}
        </div>
      )}

      <div className={`contas-layout ${q.trim() || catFilter ? 'so-lista' : ''}`}>
        {!(q.trim() || catFilter) && <aside className="cat-summary">
          <h3>Resumo · {periodLabel}</h3>
          <div className="sum-grid">
            <div><small>Total de gastos</small><strong className="num">{fmtBRL(totalGeral)}</strong></div>
            <div><small>Sua parte</small><strong className="num">{fmtBRL(minhaParte)}</strong></div>
          </div>
          {catTotals.length > 0 && <span className="field-label sum-sub">Por categoria</span>}
          <ul>
            {catTotals.map((c) => (
              <li key={c.id}>
                <button className={catFilter === c.id && !subFilter ? 'on' : ''} onClick={() => pickCat(c.id)}>
                  <span className="rank-top"><span><Icone v={c.icone} /> {c.nome}</span><span className="num">{fmtBRL(c.total)} <small className="muted">{totalGeral ? Math.round((c.total / totalGeral) * 100) : 0}%</small></span></span>
                  <span className="rank-bar"><span style={{ width: `${(c.total / catMax) * 100}%`, background: c.cor }} /></span>
                </button>
                {c.subTotals.length > 0 && (
                  <ul className="sub-totals">
                    {c.subTotals.map((sb) => (
                      <li key={sb.key}><button className={subFilter === sb.key ? 'on' : ''} onClick={() => { setCatFilter(c.id); setSubFilter(subFilter === sb.key ? '' : sb.key); }}><span>{sb.nome}</span><span className="num">{fmtBRL(sb.total)}</span></button></li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </aside>}

        <div className="contas-main">
          {shown.length === 0 ? (
            <Empty icon={q || catFilter ? '🔎' : '🧾'} title={q || catFilter ? 'Nada encontrado' : period === 'atual' ? 'Nenhum lançamento este mês' : 'Nenhum lançamento aqui'}
/>
          ) : byMonth.map((g) => (
            <section key={g.key} className="exp-month">
              <header><span>{g.label}</span><span className="num muted">{fmtBRL(g.total)} em gastos</span></header>
              <ul className="exp-list">
                {g.items.map((e) => {
                  if (isPayment(e)) {
                    const to = payTo(e);
                    return (
                      <li key={e.id} className="exp-row pay-row">
                        <button className="exp-main" onClick={() => setPaySheet({ pay: e })}>
                          <span className="exp-cat pay-ico">💸</span>
                          <span className="exp-text">
                            <strong>{sameUser(e.paid_by, loggedUser) ? 'Você' : userName(e.paid_by)} pagou {sameUser(to, loggedUser) ? 'a você' : userName(to)}</strong>
                            <small className="exp-catline pay-line">Pagamento · {fmtDataCurta(expDateISO(e))}</small>
                            {e.description && <small className="exp-desc">{e.description}</small>}
                          </span>
                          <span className="exp-amt"><strong className="num pay-amt">{fmtBRL(e.amount)}</strong><small className="muted">abatido do saldo</small></span>
                        </button>
                      </li>
                    );
                  }
                  const share = myShare(e);
                  const iPaid = sameUser(e.paid_by, loggedUser);
                  const { cat: c, subName } = lab(e);
                  return (
                    <li key={e.id} className={`exp-row ${e.is_settled ? 'settled' : ''}`}>
                      <button className="exp-main" onClick={() => setExpSheet({ exp: e })}>
                        <span className="exp-cat" style={{ '--c': c.cor }} title={c.nome}><Icone v={lab(e).icone} /></span>
                        <span className="exp-text">
                          <strong>{e.title}</strong>
                          <small className="exp-catline" style={{ '--c': c.cor }}>{c.nome}{subName ? ` › ${subName}` : ''}</small>
                          <small>{iPaid ? 'Você pagou' : `${userName(e.paid_by)} pagou`} · {fmtDataCurta(expDateISO(e))} · {splitLabel(e)}{e.criado_por && !sameUser(e.criado_por, e.paid_by) ? ` · lançado por ${userName(e.criado_por).toLowerCase() === 'você' ? 'você' : userName(e.criado_por)}` : ''}</small>
                          {(e.description || e.desc) && <small className="exp-desc">{e.description || e.desc}</small>}
                        </span>
                        {fluxo(e, 'exp-flow hide-sm')}
                        <span className="exp-amt">
                          <strong className="num">{fmtBRL(e.amount)}</strong>
                          {fluxo(e, 'exp-flow exp-flow-sm show-sm')}
                          {e.is_settled ? <small className="status-pill ok">quitada</small>
                            : iPaid ? <small className="pos">a receber {fmtBRL(Number(e.amount) - share)}</small>
                              : share > 0 ? <small className="neg">sua parte {fmtBRL(share)}</small> : <small className="muted">não participa</small>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>

      <button className="fab show-sm" onClick={() => setExpSheet({})} aria-label="Lançar gasto"><Plus size={26} /></button>

      {expSheet && <ExpenseSheet exp={expSheet.exp} grupo={grupo} members={members} onClose={() => setExpSheet(null)} onManageCats={(focusId) => setCatsOpen({ focus: focusId })}
        onDelete={async (e) => {
          if (!(await confirm({ title: `Excluir "${e.title}"?`, message: 'Esse gasto será removido para todos do grupo.', danger: true, confirmLabel: 'Excluir' }))) return;
          setSharedExpenses((prev) => prev.filter((x) => x.id !== e.id));
          setExpSheet(null);
          const { error } = await supabase.from('shared_expenses').delete().eq('id', e.id);
          if (error) toast('Erro ao excluir no servidor.', { type: 'error' }); else toast('Gasto excluído.');
        }} />}
      {paySheet && <PaymentSheet pay={paySheet.pay} grupo={grupo} members={members} transfers={transfers} onClose={() => setPaySheet(null)} />}
      {catsOpen && <CategoriesSheet grupo={grupo} focusId={catsOpen.focus} onClose={() => setCatsOpen(null)} />}
      {groupSheet && <GroupSheet grupo={groupSheet.grupo} members={members} onClose={() => setGroupSheet(null)} onDeleted={() => { setGroupSheet(null); onBack(); }} />}
    </div>
  );
}

// Registrar pagamento (total ou parcial): vira um lançamento no histórico e abate do saldo
function PaymentSheet({ pay, grupo, members, transfers, onClose }) {
  const { loggedUser, setSharedExpenses, userName } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const sugestao = transfers.find((t) => sameUser(t.from, loggedUser)) || transfers.find((t) => sameUser(t.to, loggedUser)) || transfers[0];
  const [from, setFrom] = useState(pay?.paid_by || sugestao?.from || loggedUser);
  const [to, setTo] = useState(pay ? payTo(pay) : sugestao?.to || members.find((m) => !sameUser(m.username, loggedUser))?.username || '');
  const devido = transfers.find((t) => sameUser(t.from, from) && sameUser(t.to, to))?.amount || 0;
  const [valor, setValor] = useState(pay ? fmtNum(pay.amount) : sugestao ? fmtNum(sugestao.amount) : '');
  const [date, setDate] = useState(pay ? expDateISO(pay) : todayISO());
  const [nota, setNota] = useState(pay?.description || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const n = parseUserMoney(valor) || 0;
  // o campo já vem com o total pendente entre as duas pessoas; se o usuário editar, vale o que ele digitou
  const trocaPessoas = (f, t) => {
    if (pay) return;
    const d = transfers.find((x) => sameUser(x.from, f) && sameUser(x.to, t))?.amount || 0;
    setValor(d ? fmtNum(d) : '');
  };
  const who = (u) => (sameUser(u, loggedUser) ? 'você' : userName(u));
  const restante = Math.max(0, devido + (pay && sameUser(pay.paid_by, from) && sameUser(payTo(pay), to) ? Number(pay.amount) : 0) - n);

  const save = async () => {
    if (!from || !to || sameUser(from, to)) return setError('Escolha quem paga e quem recebe (pessoas diferentes).');
    if (!(n > 0)) return setError('Informe um valor maior que zero.');
    setSaving(true);
    const row = { date: isoToBR(date), title: '💸 Pagamento', description: nota.trim(), amount: n, paid_by: from, split_mode: `100_${to}`, is_settled: false, grupo_id: grupo.id, categoria: PAY_CAT };
    const write = (r) => (pay ? supabase.from('shared_expenses').update(r).eq('id', pay.id) : supabase.from('shared_expenses').insert([r]));
    const full = pay ? row : { id: Date.now(), ...row, criado_por: loggedUser };
    setSharedExpenses((prev) => (pay ? prev.map((e) => (e.id === pay.id ? { ...e, ...row } : e)) : [full, ...prev]));
    let { error: err } = await write(full);
    // banco sem a coluna criado_por: salva sem ela (a carinha usa quem pagou)
    if (err && /criado_por/i.test(err.message || '')) { const r2 = { ...full }; delete r2.criado_por; ({ error: err } = await write(r2)); }
    if (isMissingColumn(err)) { const rest = { ...full }; delete rest.categoria; ({ error: err } = await write(rest)); }
    setSaving(false);
    if (err) { toast('Erro ao salvar o pagamento.', { type: 'error' }); if (!pay) setSharedExpenses((prev) => prev.filter((e) => e.id !== full.id)); return; }
    toast(pay ? 'Pagamento atualizado.' : `Pagamento de ${fmtBRL(n)} registrado.`);
    onClose();
  };
  const del = async () => {
    if (!(await confirm({ title: 'Excluir este pagamento?', message: 'O valor volta a contar no saldo.', danger: true, confirmLabel: 'Excluir' }))) return;
    setSharedExpenses((prev) => prev.filter((x) => x.id !== pay.id));
    await supabase.from('shared_expenses').delete().eq('id', pay.id);
    toast('Pagamento excluído.');
    onClose();
  };
  const people = members;
  return (
    <Sheet open onClose={onClose} title={pay ? 'Editar pagamento' : 'Registrar pagamento'} subtitle={isImagemIcone(grupo.icone) ? grupo.nome : `${grupo.icone} ${grupo.nome}`}
      footer={<>
        {pay && <button className="btn btn-danger-soft mr-auto" onClick={del}><Trash2 size={16} /> Excluir</button>}
        <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <LoaderCircle size={16} className="spin" />}{pay ? 'Salvar' : 'Registrar'}</button>
      </>}>
      <div className="form">
        <Field label="Quem pagou?"><UserChips users={people} selected={[from]} onToggle={(u) => { const t = sameUser(u, to) ? members.find((m) => !sameUser(m.username, u))?.username || '' : to; setFrom(u); setTo(t); trocaPessoas(u, t); setError(''); }} /></Field>
        <Field label="Para quem?"><UserChips users={people.filter((p) => !sameUser(p.username, from))} selected={[to]} onToggle={(u) => { setTo(u); trocaPessoas(from, u); setError(''); }} /></Field>
        <Field label="Quanto?" hint={devido > 0 ? `${who(from)} deve ${fmtBRL(devido)} a ${who(to)} hoje.` : `${who(from)} não deve nada a ${who(to)} agora.`}>
          <div className="input-affix input-lg"><span className="affix">R$</span><input className="input num" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => { setValor(e.target.value); setError(''); }} data-autofocus /></div>
        </Field>
        {n > 0 && restante > 0.005 && <p className="pay-info">Depois deste pagamento ainda ficam <strong>{fmtBRL(restante)}</strong> em aberto.</p>}
        <Field label="Data"><input className="input date-field" type="date" value={date} onChange={(e) => setDate(e.target.value || todayISO())} /></Field>
        <Field label="Observação (opcional)"><input className="input" placeholder="Ex: Pix, dinheiro…" value={nota} onChange={(e) => setNota(e.target.value)} /></Field>
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    </Sheet>
  );
}

// Salva as categorias personalizadas do grupo (precisa da coluna grupos.categorias)
function useSaveCats(grupo) {
  const { setGrupos } = useApp();
  const toast = useToast();
  return async (list) => {
    const { error } = await supabase.from('grupos').update({ categorias: list }).eq('id', grupo.id);
    if (error) { toast(isMissingColumn(error) ? 'Falta atualizar o banco para salvar categorias — veja o aviso no topo do grupo.' : 'Erro ao salvar.', { type: 'error', duration: 7000 }); return false; }
    setGrupos((gs) => gs.map((g) => (g.id === grupo.id ? { ...g, categorias: list } : g)));
    return true;
  };
}

function ExpenseSheet({ exp, grupo, members, onClose, onDelete, onManageCats }) {
  const { loggedUser, setSharedExpenses } = useApp();
  const toast = useToast();
  const saveCats = useSaveCats(grupo);
  const cats = catsOf(grupo);
  const meIn = members.find((m) => sameUser(m.username, loggedUser));
  const init = parseCat(exp?.categoria);
  const [cat, setCat] = useState(init.cat || (exp ? 'outros' : ''));
  const [sub, setSub] = useState(init.sub || (init.text ? '__outro' : ''));
  const [outro, setOutro] = useState(init.text);
  const [guardar, setGuardar] = useState(false);
  const [title, setTitle] = useState(exp?.title || '');
  const [amount, setAmount] = useState(exp ? fmtNum(exp.amount) : '');
  const [date, setDate] = useState(exp ? expDateISO(exp) : todayISO());
  const [desc, setDesc] = useState(exp?.description || exp?.desc || '');
  const [paidBy, setPaidBy] = useState(exp?.paid_by || meIn?.username || members[0]?.username || loggedUser);
  const [split, setSplit] = useState(exp?.split_mode || '50_50');
  const settled = !!exp?.is_settled;
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const n = parseUserMoney(amount) || 0;
  const usernames = members.map((m) => m.username);
  const parts = participantes({ split_mode: split, paid_by: paidBy }, usernames);
  const per = parts.length ? n / parts.length : 0;
  const catObj = catOf(grupo, cat);
  const subs = catObj?.subs || [];
  const subObj = subs.find((x) => x.id === sub);
  const autoTitle = subObj?.nome || (sub === '__outro' && outro.trim()) || catObj?.nome || '';
  const isOutros = cat === 'outros';

  const chooseCat = (id) => { setCat(cat === id ? '' : id); setSub(''); setOutro(''); setGuardar(false); setError(''); };

  const save = async () => {
    if (!(n > 0)) return setError('Informe um valor maior que zero.');
    if (!cat) return setError('Escolha uma categoria.');
    // Nome só é usado em "Outros"; nas demais categorias o nome vem da subcategoria/categoria
    // ao editar sem mudar categoria/sub, mantém o nome que o gasto já tinha
    const keepOld = exp?.title && !isOutros && init.cat === cat && (init.sub || '') === (sub === '__outro' ? '' : sub) && sub !== '__outro';
    const finalTitle = (isOutros && title.trim()) || (keepOld ? exp.title : autoTitle);
    if (sub === '__outro' && !outro.trim()) return setError('Escreva qual é a subcategoria em “Outro”.');
    setSaving(true);
    let subId = sub && sub !== '__outro' ? sub : '';
    let text = sub === '__outro' ? outro.trim() : '';
    // "Outro" que vai virar subcategoria frequente
    if (text && guardar) {
      const exists = subs.find((x) => x.nome.toLowerCase() === text.toLowerCase());
      if (exists) subId = exists.id;
      else {
        const novo = { id: uid(), nome: text };
        if (await saveCats(withCatPatch(grupo, cat, { subs: [...subs, novo] }))) subId = novo.id;
      }
      if (subId) text = '';
    }
    const row = { date: isoToBR(date), title: finalTitle, description: desc.trim(), amount: n, paid_by: paidBy, split_mode: split, is_settled: settled, grupo_id: grupo.id, categoria: encodeCat(cat, subId, text) };
    const write = (r) => (exp ? supabase.from('shared_expenses').update(r).eq('id', exp.id) : supabase.from('shared_expenses').insert([r]));
    const full = exp ? row : { id: Date.now(), ...row, criado_por: loggedUser };
    setSharedExpenses((prev) => (exp ? prev.map((e) => (e.id === exp.id ? { ...e, ...row } : e)) : [full, ...prev]));
    let { error: err } = await write(full);
    // banco sem a coluna criado_por: salva sem ela (a carinha usa quem pagou)
    if (err && /criado_por/i.test(err.message || '')) { const r2 = { ...full }; delete r2.criado_por; ({ error: err } = await write(r2)); }
    if (isMissingColumn(err)) {
      const rest = { ...full }; delete rest.categoria;
      ({ error: err } = await write(rest));
      if (!err) toast('Gasto salvo, mas sem a categoria: falta atualizar o banco (veja o aviso no topo do grupo).', { duration: 7000 });
    } else if (!err) toast(exp ? 'Gasto atualizado.' : 'Gasto lançado.');
    if (err) {
      toast('Erro ao salvar no servidor.', { type: 'error' });
      if (!exp) setSharedExpenses((prev) => prev.filter((e) => e.id !== full.id));
    }
    setSaving(false);
    onClose();
  };

  const splitOptions = [
    { value: '50_50', label: 'Igual entre todos' },
    ...(members.length > 2 ? [{ value: '100', label: 'Só os outros' }] : []),
    ...members.map((m) => ({ value: `100_${m.username}`, label: `Só ${sameUser(m.username, loggedUser) ? 'eu' : m.name.split(' ')[0]}` })),
  ];

  return (
    <Sheet open onClose={onClose} title={exp ? 'Editar gasto' : 'Lançar gasto'} subtitle={isImagemIcone(grupo.icone) ? grupo.nome : `${grupo.icone} ${grupo.nome}`}
      footer={<>
        {exp && <button className="btn btn-danger-soft mr-auto" onClick={() => onDelete(exp)}><Trash2 size={16} /> Excluir</button>}
        <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <LoaderCircle size={16} className="spin" />}{exp ? 'Salvar' : 'Lançar'}</button>
      </>}>
      <div className="form">
        <Field label="Valor">
          <div className="input-affix input-lg"><span className="affix">R$</span><input className="input num" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => { setAmount(e.target.value); setError(''); }} data-autofocus /></div>
        </Field>
        <Field label="Categoria">
          <div className="cat-grid">
            {cats.map((c) => (
              <button type="button" key={c.id} className={`cat-tile ${cat === c.id ? 'on' : ''}`} style={{ '--c': c.cor }} onClick={() => chooseCat(c.id)}>
                <span><Icone v={c.icone} /></span><small>{c.nome}</small>
              </button>
            ))}
            <button type="button" className="cat-tile cat-new" onClick={() => onManageCats()}><span><Plus size={18} /></span><small>Nova</small></button>
          </div>
          <button type="button" className="btn-link small edit-cats-link" onClick={() => onManageCats(cat || undefined)}><Pencil size={12} /> Editar categorias, subcategorias e logos</button>
        </Field>
        {catObj && subs.length > 0 && (
          <div className="field sub-field" style={{ '--c': catObj.cor }}>
            <span className="field-label sub-label">
              <span>Subcategoria de <Icone v={catObj.icone} /> {catObj.nome}</span>
              <button type="button" className="btn-link small" onClick={() => onManageCats(catObj.id)}><Pencil size={12} /> Editar</button>
            </span>
            <div className="chip-wrap">
              {subs.map((x) => <button type="button" key={x.id} className={`chip chip-sub ${sub === x.id ? 'on' : ''}`} onClick={() => { setSub(sub === x.id ? '' : x.id); setError(''); }}>{x.icone && <Icone v={x.icone} />}{x.nome}</button>)}
              <button type="button" className={`chip chip-sub ${sub === '__outro' ? 'on' : ''}`} onClick={() => setSub(sub === '__outro' ? '' : '__outro')}>Outro…</button>
            </div>
            {sub === '__outro' && (
              <div className="outro-box">
                <input className="input" placeholder="Ex: Táxi, Ônibus…" value={outro} onChange={(e) => { setOutro(e.target.value); setError(''); }} />
                <label className="check-line"><input type="checkbox" className="cbx" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} /> Salvar como subcategoria frequente</label>
              </div>
            )}
          </div>
        )}
        {catObj && !subs.length && cat !== 'outros' && (
          <button type="button" className="btn-link small add-sub-link" onClick={() => onManageCats(catObj.id)}><Plus size={12} /> Criar subcategorias para {catObj.nome}</button>
        )}
        <Field label="Observações (opcional)"><textarea className="input" rows={2} placeholder="Detalhes do gasto" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        {isOutros && (
          <Field label="O que foi? (opcional)" hint="Informação extra para gastos em “Outros”.">
            <input className="input" placeholder="Ex: Presente, conserto, taxa…" value={title === 'Outros' ? '' : title} onChange={(e) => { setTitle(e.target.value); setError(''); }} />
          </Field>
        )}
        <Field label="Data"><input className="input date-field" type="date" value={date} onChange={(e) => setDate(e.target.value || todayISO())} /></Field>
        <Field label="Quem pagou?">
          <UserChips users={members} selected={[paidBy]} onToggle={setPaidBy} emptyText="Adicione participantes ao grupo." />
        </Field>
        <Field label="Dividir" hint={n > 0 ? `${parts.length} pessoa(s) · ${fmtBRL(per)} cada` : undefined}>
          <div className="chip-wrap">
            {splitOptions.map((o) => <button type="button" key={o.value} className={`chip ${split === o.value ? 'on' : ''}`} onClick={() => setSplit(o.value)}>{o.label}</button>)}
          </div>
        </Field>
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    </Sheet>
  );
}

// onSave (opcional): grava as categorias em outro lugar (ex.: categorias pessoais dos cartões)
export function CategoriesSheet({ grupo, focusId, onClose, onSave }) {
  const toast = useToast();
  const confirm = useConfirm();
  const saveGroupCats = useSaveCats(grupo);
  const saveCats = onSave ? async (list) => { onSave(list); return true; } : saveGroupCats;
  const cats = catsOf(grupo);
  const [open, setOpen] = useState(focusId || null);
  const [newSub, setNewSub] = useState('');
  const [editCat, setEditCat] = useState(null); // { id?, nome, icone, cor }
  const [saving, setSaving] = useState(false);
  const missing = !onSave && grupo.categorias === undefined;

  const persist = async (list) => { setSaving(true); const ok = await saveCats(list); setSaving(false); return ok; };
  const setSubs = (c, subs) => persist(withCatPatch(grupo, c.id, { subs }));

  const addSub = async (c) => {
    const nome = newSub.trim();
    if (!nome) return;
    if (c.subs.some((x) => x.nome.toLowerCase() === nome.toLowerCase())) { toast('Essa subcategoria já existe.'); return; }
    if (await setSubs(c, [...c.subs, { id: uid(), nome }])) setNewSub('');
  };
  const renameSub = (c, id, nome) => {
    const n = nome.trim();
    const old = c.subs.find((x) => x.id === id);
    if (!n || !old || old.nome === n) return;
    setSubs(c, c.subs.map((x) => (x.id === id ? { ...x, nome: n } : x)));
    toast(`Renomeada para “${n}”. Os gastos já lançados mudam junto.`);
  };
  const removeSub = async (c, x) => {
    if (!(await confirm({ title: `Remover “${x.nome}”?`, message: 'Os gastos já lançados com ela ficam só com a categoria.', confirmLabel: 'Remover', danger: true }))) return;
    setSubs(c, c.subs.filter((y) => y.id !== x.id));
  };
  const saveCatForm = async () => {
    const nome = editCat.nome.trim();
    if (!nome) return;
    if (cats.some((c) => c.nome.toLowerCase() === nome.toLowerCase() && c.id !== editCat.id)) { toast('Essa categoria já existe.'); return; }
    const id = editCat.id || uid();
    const existing = cats.find((c) => c.id === id);
    if (await persist(withCatPatch(grupo, id, { nome, icone: editCat.icone, cor: editCat.cor, subs: existing?.subs || [] }))) {
      toast(editCat.id ? 'Categoria atualizada.' : `Categoria “${nome}” criada.`);
      setEditCat(null); setOpen(id);
    }
  };
  const removeCat = async (c) => {
    if (!(await confirm({ title: `Excluir “${c.nome}”?`, message: 'Os gastos já lançados com ela passam a aparecer em “Outros”.', confirmLabel: 'Excluir', danger: true }))) return;
    // as categorias padrão ficam ocultas (dá para restaurar); as criadas pelo grupo são apagadas
    if (isDefaultCat(c.id)) persist(withCatPatch(grupo, c.id, { hidden: true }));
    else persist((grupo.categorias || []).filter((x) => x.id !== c.id));
  };

  return (
    <Sheet open onClose={onClose} title="Categorias e subcategorias" subtitle={isImagemIcone(grupo.icone) ? grupo.nome : `${grupo.icone} ${grupo.nome}`} size="md">
      {missing && <SqlHelp />}
      <ul className="cat-admin">
        {cats.map((c) => (
          <li key={c.id} className={open === c.id ? 'open' : ''} style={{ '--c': c.cor }}>
            <div className="cat-admin-head">
              <button className="cat-admin-toggle" onClick={() => { setOpen(open === c.id ? null : c.id); setNewSub(''); }}>
                <span className="exp-cat"><Icone v={c.icone} /></span>
                <span className="grow"><strong>{c.nome}</strong><small>{c.subs.length ? c.subs.map((x) => x.nome).join(', ') : 'Sem subcategorias'}</small></span>
                <ChevronDown size={16} className={open === c.id ? 'rot' : ''} />
              </button>
              <button className="icon-btn sm" onClick={() => setEditCat({ id: c.id, nome: c.nome, icone: c.icone, cor: c.cor })} aria-label={`Editar ${c.nome}`}><Pencil size={14} /></button>
              <button className="icon-btn sm" onClick={() => removeCat(c)} aria-label={`Excluir ${c.nome}`}><Trash2 size={14} /></button>
            </div>
            {open === c.id && (
              <div className="cat-admin-body">
                {c.subs.map((x) => (
                  <div key={x.id} className="sub-row">
                    <EmojiPicker small value={x.icone || c.icone} onChange={(icone) => setSubs(c, c.subs.map((y) => (y.id === x.id ? { ...y, icone } : y)))} color={c.cor} allowImage />
                    <input className="input input-sm" defaultValue={x.nome} onBlur={(e) => renameSub(c, x.id, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} aria-label={`Nome da subcategoria ${x.nome}`} />
                    <button className="icon-btn sm" onClick={() => removeSub(c, x)} aria-label={`Remover ${x.nome}`}><X size={14} /></button>
                  </div>
                ))}
                <div className="sub-row">
                  <input className="input input-sm" placeholder="Nova subcategoria (ex: Uber, 99 Pop)" value={newSub} onChange={(e) => setNewSub(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addSub(c); }} />
                  <button className="btn btn-primary btn-sm" onClick={() => addSub(c)} disabled={!newSub.trim() || saving}><Plus size={14} /> Adicionar</button>
                </div>
                <small className="muted">Toque no ícone para pôr um emoji ou a logo (ex.: Uber, 99 Pop) e no nome para editar. “Outro…” sempre aparece no lançamento para casos isolados.</small>
              </div>
            )}
          </li>
        ))}
      </ul>
      {editCat ? (
        <div className="card-form">
          <div className="ident-row">
            <EmojiPicker value={editCat.icone} onChange={(icone) => setEditCat({ ...editCat, icone })} color={editCat.cor} allowImage />
            <Field label={editCat.id ? 'Nome da categoria' : 'Nova categoria'} className="grow"><input className="input" placeholder="Ex: Feira, Faxina" value={editCat.nome} onChange={(e) => setEditCat({ ...editCat, nome: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') saveCatForm(); }} /></Field>
          </div>
          <ColorSwatches value={editCat.cor} onChange={(cor) => setEditCat({ ...editCat, cor })} />
          <div className="row-end">
            <button className="btn btn-ghost btn-sm" onClick={() => setEditCat(null)}>Cancelar</button>
            <button className="btn btn-primary btn-sm" onClick={saveCatForm} disabled={!editCat.nome.trim() || saving}>Salvar</button>
          </div>
        </div>
      ) : (
        <button className="btn btn-ghost" onClick={() => setEditCat({ nome: '', icone: '🏷️', cor: '#8B5CF6' })}><Plus size={16} /> Nova categoria</button>
      )}
    </Sheet>
  );
}

function GroupSheet({ grupo, members, onClose, onDeleted }) {
  const { appUsers, loggedUser, me, setGrupos, loadGroups, sharedExpenses } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [nome, setNome] = useState(grupo?.nome || '');
  const [icone, setIcone] = useState(grupo?.icone || '🏠');
  const [cor, setCor] = useState(grupo?.cor || '#0EA5E9');
  const [sel, setSel] = useState(() => (grupo ? (members || []).map((m) => m.id) : me ? [me.id] : []));
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const users = appUsers
    .filter((u) => !q || `${u.name} ${u.username}`.toLowerCase().includes(q.toLowerCase()))
    .map((u) => ({ ...u, key: u.id, you: sameUser(u.username, loggedUser) }));

  const save = async () => {
    if (!nome.trim()) return setError('Dê um nome ao grupo.');
    if (!sel.length) return setError('Escolha pelo menos um participante.');
    setSaving(true);
    try {
      if (grupo) {
        const { error: e1 } = await supabase.from('grupos').update({ nome: nome.trim(), icone, cor }).eq('id', grupo.id);
        if (e1) throw e1;
        const current = (members || []).map((m) => m.id);
        const toAdd = sel.filter((id) => !current.includes(id));
        const toRemove = current.filter((id) => !sel.includes(id));
        if (toRemove.length) await supabase.from('grupo_usuarios').delete().eq('grupo_id', grupo.id).in('usuario_id', toRemove);
        if (toAdd.length) await supabase.from('grupo_usuarios').insert(toAdd.map((uid) => ({ grupo_id: grupo.id, usuario_id: uid })));
        setGrupos((gs) => gs.map((g) => (g.id === grupo.id ? { ...g, nome: nome.trim(), icone, cor } : g)));
        toast('Grupo atualizado.');
      } else {
        const { data: novo, error: e1 } = await supabase.from('grupos').insert([{ nome: nome.trim(), icone, cor }]).select().single();
        if (e1 || !novo) throw e1;
        await supabase.from('grupo_usuarios').insert(sel.map((uid) => ({ grupo_id: novo.id, usuario_id: uid })));
        toast(`Grupo "${nome.trim()}" criado!`);
      }
      await loadGroups();
      onClose();
    } catch (err) {
      console.error(err);
      setError('Não consegui salvar no servidor. Tente de novo.');
    } finally { setSaving(false); }
  };

  const leave = async () => {
    if (!me || !(await confirm({ title: 'Sair do grupo?', message: 'Você deixa de ver este grupo. As contas continuam para os outros participantes.', confirmLabel: 'Sair', danger: true }))) return;
    await supabase.from('grupo_usuarios').delete().eq('grupo_id', grupo.id).eq('usuario_id', me.id);
    await loadGroups();
    toast('Você saiu do grupo.');
    onDeleted();
  };
  const remove = async () => {
    const n = sharedExpenses.filter((e) => e.grupo_id === grupo.id).length;
    if (!(await confirm({ title: `Excluir "${grupo.nome}"?`, message: `O grupo e ${n} conta(s) serão apagados para todos os participantes. Isso não pode ser desfeito.`, confirmLabel: 'Excluir grupo', danger: true }))) return;
    await supabase.from('shared_expenses').delete().eq('grupo_id', grupo.id);
    await supabase.from('grupo_usuarios').delete().eq('grupo_id', grupo.id);
    const { error: err } = await supabase.from('grupos').delete().eq('id', grupo.id);
    if (err) toast('Erro ao excluir o grupo.', { type: 'error' }); else toast('Grupo excluído.');
    await loadGroups();
    onDeleted();
  };

  return (
    <Sheet open onClose={onClose} title={grupo ? 'Editar grupo' : 'Novo grupo'} subtitle="Contas divididas"
      footer={<>
        <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <LoaderCircle size={16} className="spin" />}Salvar</button>
      </>}>
      <div className="form">
        <div className="ident-row">
          <EmojiPicker value={icone} onChange={setIcone} color={cor} allowImage />
          <Field label="Nome do grupo" className="grow"><input className="input" placeholder="Ex: Casa, Viagem Natal" value={nome} onChange={(e) => { setNome(e.target.value); setError(''); }} /></Field>
        </div>
        <Field label="Cor"><ColorSwatches value={cor} onChange={setCor} /></Field>
        <Field label={`Participantes (${sel.length})`}>
          {appUsers.length > 6 && <div className="search mb-8"><Search size={16} /><input placeholder="Buscar pessoa…" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
          <UserChips users={users} selected={sel} onToggle={(id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))} />
        </Field>
        {error && <div className="alert alert-error">{error}</div>}
        {grupo && (
          <div className="danger-zone">
            <button className="btn btn-ghost btn-sm" onClick={leave}><LogOut size={15} /> Sair do grupo</button>
            <button className="btn btn-danger-soft btn-sm" onClick={remove}><Trash2 size={15} /> Excluir grupo</button>
          </div>
        )}
      </div>
    </Sheet>
  );
}


// Ajuda para atualizar o banco (categorias): copia o SQL e explica onde colar
function SqlHelp({ compact }) {
  const toast = useToast();
  const [open, setOpen] = useState(!compact);
  const copy = async () => {
    try { await navigator.clipboard.writeText(CATEGORIAS_SQL); toast('SQL copiado! Agora cole no Supabase.'); }
    catch { toast('Não consegui copiar. Selecione o texto e copie manualmente.'); }
  };
  return (
    <div className="sql-help">
      <div className="sql-help-top">
        <span>🛠️ <strong>Falta 1 passo para salvar as categorias</strong> — atualizar o banco (uma vez só).</span>
        {compact && <button className="btn btn-link btn-sm" onClick={() => setOpen(!open)}>{open ? 'Ocultar' : 'Como fazer'}</button>}
      </div>
      {open && (
        <>
          <ol>
            <li>Abra o projeto no <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Supabase</a> → menu <strong>SQL Editor</strong> → <strong>New query</strong>.</li>
            <li>Cole o código abaixo e clique em <strong>Run</strong>.</li>
            <li>Volte aqui e recarregue a página.</li>
          </ol>
          <pre>{CATEGORIAS_SQL}</pre>
          <button className="btn btn-primary btn-sm" onClick={copy}><Copy size={15} /> Copiar SQL</button>
        </>
      )}
    </div>
  );
}
