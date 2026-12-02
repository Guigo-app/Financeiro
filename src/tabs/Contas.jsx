import { useMemo, useState } from 'react';
import { ArrowLeft, Plus, Pencil, Search, Check, HandCoins, ArrowRight, Trash2, LogOut, LoaderCircle, CircleCheck, Tags, X, Copy } from 'lucide-react';
import { useApp } from '../lib/store';
import { supabase } from '../lib/supabase';
import { fmtBRL, parseUserMoney, todayISO, isoToBR, brToISO, MESES_LONGOS, sameUser, fmtDataCurta, fmtNum, isoFromDate, addDays, uid } from '../lib/utils';
import { DEFAULT_EXP_CATS, catsOf, catOf, isMissingColumn, CATEGORIAS_SQL } from '../lib/expenseCats';
import { participantes, calcBalances, simplify } from '../lib/split';
import { Sheet, Field, Segmented, ColorSwatches, EmojiPicker, Avatar, AvatarStack, Empty, UserChips } from '../components/ui';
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
        <div className="toolbar-title"><h2>Seus grupos</h2><span className="muted small">{grupos.length} grupo(s)</span></div>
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
            const pend = exps.filter((e) => !e.is_settled);
            const bal = myNet(calcBalances(exps, members.map((m) => m.username)), loggedUser);
            return (
              <button key={g.id} className="group-card" style={{ '--g': g.cor || 'var(--brand)' }} onClick={() => setOpenId(g.id)}>
                <span className="group-emoji">{g.icone}</span>
                <span className="group-info">
                  <strong>{g.nome}</strong>
                  <AvatarStack users={members} size={22} />
                </span>
                <span className={`group-bal ${bal > 0.005 ? 'pos' : bal < -0.005 ? 'neg' : 'zero'}`}>
                  <small>{bal > 0.005 ? 'Te devem' : bal < -0.005 ? 'Você deve' : pend.length ? 'Equilibrado' : 'Tudo quitado'}</small>
                  {Math.abs(bal) > 0.005 && <strong className="num">{fmtBRL(Math.abs(bal))}</strong>}
                  <small className="muted">{pend.length} pendente(s)</small>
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

function GroupDetail({ grupo, members, onBack, onEdit, groupSheet, setGroupSheet }) {
  const { sharedExpenses, setSharedExpenses, loggedUser, userName, fullName } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [filter, setFilter] = useState('pendentes');
  const [catFilter, setCatFilter] = useState('');
  const [q, setQ] = useState('');
  const [expSheet, setExpSheet] = useState(null); // {} | { exp }
  const [settleOpen, setSettleOpen] = useState(false);
  const [catsOpen, setCatsOpen] = useState(false);

  const cats = catsOf(grupo);
  const usernames = members.map((m) => m.username);
  const exps = useMemo(() => sharedExpenses.filter((e) => e.grupo_id === grupo.id)
    .sort((a, b) => expDateISO(b).localeCompare(expDateISO(a)) || b.id - a.id), [sharedExpenses, grupo.id]);
  const pend = exps.filter((e) => !e.is_settled);
  const net = calcBalances(exps, usernames);
  const bal = myNet(net, loggedUser);
  const transfers = simplify(net);
  const totalPend = pend.reduce((a, e) => a + Number(e.amount), 0);

  const byStatus = exps.filter((e) => (filter === 'todas' || (filter === 'pendentes' ? !e.is_settled : e.is_settled))
    && (!q || `${e.title} ${e.description || ''}`.toLowerCase().includes(q.toLowerCase())));
  const shown = byStatus.filter((e) => !catFilter || (e.categoria || 'outros') === catFilter);
  const usedCats = cats.filter((c) => byStatus.some((e) => (e.categoria || 'outros') === c.id));
  const catTotals = usedCats.map((c) => ({ ...c, total: byStatus.filter((e) => (e.categoria || 'outros') === c.id).reduce((a, e) => a + Number(e.amount), 0) })).sort((a, b) => b.total - a.total);
  const catMax = catTotals[0]?.total || 1;

  const byMonth = [];
  shown.forEach((e) => {
    const iso = expDateISO(e);
    const key = iso.slice(0, 7);
    let g = byMonth.find((x) => x.key === key);
    if (!g) { g = { key, label: `${MESES_LONGOS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`, items: [], total: 0 }; byMonth.push(g); }
    g.items.push(e); g.total += Number(e.amount);
  });

  const persist = async (id, patch) => {
    setSharedExpenses((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    const { error } = await supabase.from('shared_expenses').update(patch).eq('id', id);
    if (error) toast('Não consegui salvar no servidor. Tente de novo.', { type: 'error' });
  };
  const toggleSettled = (e) => {
    persist(e.id, { is_settled: !e.is_settled });
    toast(e.is_settled ? `"${e.title}" voltou para pendentes.` : `"${e.title}" quitada.`, { action: { label: 'Desfazer', onClick: () => persist(e.id, { is_settled: e.is_settled }) } });
  };
  const splitLabel = (e) => {
    const m = e.split_mode || '50_50';
    if (m === '100') return 'só os outros';
    if (m.startsWith('100_')) return `só ${userName(m.slice(4)).toLowerCase() === 'você' ? 'você' : userName(m.slice(4))}`;
    return `÷ ${usernames.length || 1}`;
  };
  const myShare = (e) => {
    const parts = participantes(e, usernames);
    return parts.some((p) => sameUser(p, loggedUser)) ? Number(e.amount) / parts.length : 0;
  };

  return (
    <div className="page">
      <div className="toolbar">
        <button className="icon-btn icon-btn-outline" onClick={onBack} aria-label="Voltar"><ArrowLeft size={18} /></button>
        <div className="toolbar-title">
          <h2><span className="emoji-inline">{grupo.icone}</span> {grupo.nome}</h2>
          <span className="muted small">{members.length} participante(s)</span>
        </div>
        <div className="toolbar-end">
          <span className="hide-sm"><AvatarStack users={members} size={28} /></span>
          <button className="icon-btn icon-btn-outline" onClick={() => setCatsOpen(true)} aria-label="Categorias" title="Categorias do grupo"><Tags size={16} /></button>
          <button className="icon-btn icon-btn-outline" onClick={onEdit} aria-label="Editar grupo"><Pencil size={16} /></button>
          <button className="btn btn-primary hide-sm" onClick={() => setExpSheet({})}><Plus size={16} /> Lançar gasto</button>
        </div>
      </div>

      <div className={`balance-hero ${bal > 0.005 ? 'state-pos' : bal < -0.005 ? 'state-neg' : ''}`} style={{ '--g': grupo.cor || 'var(--brand)' }}>
        <div className="bh-main">
          <span>{bal > 0.005 ? 'Você tem a receber' : bal < -0.005 ? 'Você deve' : 'Seu saldo'}</span>
          <strong className="num">{Math.abs(bal) > 0.005 ? fmtBRL(Math.abs(bal)) : 'Tudo certo 🎉'}</strong>
          <small>{pend.length} pendente(s) · {fmtBRL(totalPend)} em aberto no grupo</small>
        </div>
        {transfers.length > 0 && (
          <ul className="transfers">
            {transfers.map((t, i) => (
              <li key={i}>
                <Avatar name={fullName(t.from)} username={t.from} size={24} />
                <span className="tr-text"><strong>{userName(t.from)}</strong> paga <strong>{userName(t.to)}</strong></span>
                <ArrowRight size={14} className="muted" />
                <strong className="num">{fmtBRL(t.amount)}</strong>
              </li>
            ))}
          </ul>
        )}
        {pend.length > 0 && <button className="btn btn-on-brand" onClick={() => setSettleOpen(true)}><HandCoins size={16} /> Acertar contas</button>}
      </div>

      {grupo.categorias === undefined && <SqlHelp compact />}

      <div className="filters">
        <Segmented value={filter} onChange={setFilter} options={[
          { value: 'pendentes', label: 'Em aberto', badge: pend.length || null },
          { value: 'quitadas', label: 'Quitadas' },
          { value: 'todas', label: 'Todas' },
        ]} />
        <div className="search"><Search size={16} /><input placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>

      {usedCats.length > 1 && (
        <div className="chip-scroll">
          <button className={`chip chip-list ${!catFilter ? 'on' : 'off-soft'}`} style={{ '--c': 'var(--brand)' }} onClick={() => setCatFilter('')}>Todas</button>
          {usedCats.map((c) => (
            <button key={c.id} className={`chip chip-list ${catFilter === c.id ? 'on' : 'off-soft'}`} style={{ '--c': c.cor }} onClick={() => setCatFilter(catFilter === c.id ? '' : c.id)}>
              <span>{c.icone}</span>{c.nome}
            </button>
          ))}
        </div>
      )}

      <div className="contas-layout">
        <div className="contas-main">
          {shown.length === 0 ? (
            <Empty icon={filter === 'pendentes' && !q ? '✨' : '🔎'} title={q || catFilter ? 'Nada encontrado' : filter === 'pendentes' ? 'Nada em aberto' : 'Nenhum gasto aqui'}
              text={filter === 'pendentes' && !q ? 'Lance o próximo gasto do grupo quando ele aparecer.' : undefined}
              action={!q && filter === 'pendentes' && <button className="btn btn-primary" onClick={() => setExpSheet({})}><Plus size={16} /> Lançar gasto</button>} />
          ) : byMonth.map((g) => (
            <section key={g.key} className="exp-month">
              <header><span>{g.label}</span><span className="num muted">{fmtBRL(g.total)}</span></header>
              <ul className="exp-list">
                {g.items.map((e) => {
                  const share = myShare(e);
                  const iPaid = sameUser(e.paid_by, loggedUser);
                  const c = catOf(grupo, e.categoria) || catOf(grupo, 'outros');
                  return (
                    <li key={e.id} className={`exp-row ${e.is_settled ? 'settled' : ''}`}>
                      <button className="exp-main" onClick={() => setExpSheet({ exp: e })}>
                        <span className="exp-cat" style={{ '--c': c.cor }} title={c.nome}>{c.icone}</span>
                        <span className="exp-text">
                          <strong>{e.title}</strong>
                          <small>{iPaid ? 'Você pagou' : `${userName(e.paid_by)} pagou`} · {fmtDataCurta(expDateISO(e))} · {splitLabel(e)}</small>
                          {(e.description || e.desc) && <small className="exp-desc">{e.description || e.desc}</small>}
                        </span>
                        <span className="exp-amt">
                          <strong className="num">{fmtBRL(e.amount)}</strong>
                          {e.is_settled ? <small className="status-pill ok">quitada</small>
                            : iPaid ? <small className="pos">recebe {fmtBRL(Number(e.amount) - share)}</small>
                              : share > 0 ? <small className="neg">sua parte {fmtBRL(share)}</small> : <small className="muted">não participa</small>}
                        </span>
                      </button>
                      <button className={`settle-btn ${e.is_settled ? 'on' : ''}`} onClick={() => toggleSettled(e)} aria-label={e.is_settled ? 'Marcar como em aberto' : 'Marcar como quitada'} title={e.is_settled ? 'Quitada — toque para reabrir' : 'Marcar como quitada'}>
                        {e.is_settled ? <CircleCheck size={22} /> : <Check size={18} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        {catTotals.length > 0 && (
          <aside className="cat-summary">
            <h3>Por categoria</h3>
            <p className="muted small">{filter === 'pendentes' ? 'Em aberto' : filter === 'quitadas' ? 'Quitadas' : 'Todos os gastos'}</p>
            <ul>
              {catTotals.map((c) => (
                <li key={c.id}>
                  <button className={catFilter === c.id ? 'on' : ''} onClick={() => setCatFilter(catFilter === c.id ? '' : c.id)}>
                    <span className="rank-top"><span>{c.icone} {c.nome}</span><span className="num">{fmtBRL(c.total)}</span></span>
                    <span className="rank-bar"><span style={{ width: `${(c.total / catMax) * 100}%`, background: c.cor }} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>

      <button className="fab show-sm" onClick={() => setExpSheet({})} aria-label="Lançar gasto"><Plus size={26} /></button>

      {expSheet && <ExpenseSheet exp={expSheet.exp} grupo={grupo} members={members} onClose={() => setExpSheet(null)} onManageCats={() => setCatsOpen(true)}
        onDelete={async (e) => {
          if (!(await confirm({ title: `Excluir "${e.title}"?`, message: 'Esse gasto será removido para todos do grupo.', danger: true, confirmLabel: 'Excluir' }))) return;
          setSharedExpenses((prev) => prev.filter((x) => x.id !== e.id));
          setExpSheet(null);
          const { error } = await supabase.from('shared_expenses').delete().eq('id', e.id);
          if (error) toast('Erro ao excluir no servidor.', { type: 'error' }); else toast('Gasto excluído.');
        }} />}
      {settleOpen && <SettleSheet pend={pend} transfers={transfers} onClose={() => setSettleOpen(false)} userName={userName} />}
      {catsOpen && <CategoriesSheet grupo={grupo} onClose={() => setCatsOpen(false)} />}
      {groupSheet && <GroupSheet grupo={groupSheet.grupo} members={members} onClose={() => setGroupSheet(null)} onDeleted={() => { setGroupSheet(null); onBack(); }} />}
    </div>
  );
}

function ExpenseSheet({ exp, grupo, members, onClose, onDelete, onManageCats }) {
  const { loggedUser, setSharedExpenses } = useApp();
  const toast = useToast();
  const cats = catsOf(grupo);
  const meIn = members.find((m) => sameUser(m.username, loggedUser));
  const [cat, setCat] = useState(exp?.categoria || '');
  const [title, setTitle] = useState(exp?.title || '');
  const [amount, setAmount] = useState(exp ? fmtNum(exp.amount) : '');
  const [date, setDate] = useState(exp ? expDateISO(exp) : todayISO());
  const [desc, setDesc] = useState(exp?.description || exp?.desc || '');
  const [paidBy, setPaidBy] = useState(exp?.paid_by || meIn?.username || members[0]?.username || loggedUser);
  const [split, setSplit] = useState(exp?.split_mode || '50_50');
  const [settled, setSettled] = useState(!!exp?.is_settled);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const n = parseUserMoney(amount) || 0;
  const usernames = members.map((m) => m.username);
  const parts = participantes({ split_mode: split, paid_by: paidBy }, usernames);
  const per = parts.length ? n / parts.length : 0;
  const catObj = catOf(grupo, cat);
  const yest = isoFromDate(addDays(new Date(), -1));

  const save = async () => {
    if (!(n > 0)) return setError('Informe um valor maior que zero.');
    const finalTitle = title.trim() || catObj?.nome;
    if (!finalTitle) return setError('Escolha uma categoria ou escreva o que foi.');
    setSaving(true);
    const row = { date: isoToBR(date), title: finalTitle, description: desc.trim(), amount: n, paid_by: paidBy, split_mode: split, is_settled: settled, grupo_id: grupo.id, categoria: cat || null };
    const write = (r) => (exp ? supabase.from('shared_expenses').update(r).eq('id', exp.id) : supabase.from('shared_expenses').insert([r]));
    const full = exp ? row : { id: Date.now(), ...row };
    setSharedExpenses((prev) => (exp ? prev.map((e) => (e.id === exp.id ? { ...e, ...row } : e)) : [full, ...prev]));
    let { error: err } = await write(full);
    if (isMissingColumn(err)) {
      // banco sem a coluna de categoria: salva sem ela e avisa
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
    { value: '100', label: 'Só os outros' },
    ...members.map((m) => ({ value: `100_${m.username}`, label: `Só ${sameUser(m.username, loggedUser) ? 'eu' : m.name.split(' ')[0]}` })),
  ];

  return (
    <Sheet open onClose={onClose} title={exp ? 'Editar gasto' : 'Lançar gasto'} subtitle={`${grupo.icone} ${grupo.nome}`}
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
              <button type="button" key={c.id} className={`cat-tile ${cat === c.id ? 'on' : ''}`} style={{ '--c': c.cor }} onClick={() => { setCat(cat === c.id ? '' : c.id); setError(''); }}>
                <span>{c.icone}</span><small>{c.nome}</small>
              </button>
            ))}
            <button type="button" className="cat-tile cat-new" onClick={onManageCats}><span><Plus size={18} /></span><small>Nova</small></button>
          </div>
        </Field>
        <Field label="Descrição" hint={!title && catObj ? `Se ficar vazio, usa “${catObj.nome}”.` : undefined}>
          <input className="input" placeholder={catObj ? catObj.nome : 'Ex: Feira do mês, conta de luz…'} value={title} onChange={(e) => { setTitle(e.target.value); setError(''); }} />
        </Field>
        <Field label="Data">
          <div className="chip-wrap">
            <button type="button" className={`chip ${date === todayISO() ? 'on' : ''}`} onClick={() => setDate(todayISO())}>Hoje</button>
            <button type="button" className={`chip ${date === yest ? 'on' : ''}`} onClick={() => setDate(yest)}>Ontem</button>
            <input className="input input-sm date-chip" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Outra data" />
          </div>
        </Field>
        <Field label="Quem pagou?">
          <UserChips users={members.map((m) => ({ ...m, you: sameUser(m.username, loggedUser) }))} selected={[paidBy]} onToggle={setPaidBy} emptyText="Adicione participantes ao grupo." />
        </Field>
        <Field label="Dividir" hint={n > 0 ? `${parts.length} pessoa(s) · ${fmtBRL(per)} cada` : undefined}>
          <div className="chip-wrap">
            {splitOptions.map((o) => <button type="button" key={o.value} className={`chip ${split === o.value ? 'on' : ''}`} onClick={() => setSplit(o.value)}>{o.label}</button>)}
          </div>
        </Field>
        <Field label="Observação (opcional)"><input className="input" placeholder="Detalhes" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <button type="button" className={`toggle-row ${settled ? 'on' : ''}`} style={{ '--sec': 'var(--inc)' }} onClick={() => setSettled(!settled)}>
          <span className="mcheck">{settled && <Check size={14} strokeWidth={3.5} />}</span>
          <span className="toggle-text"><strong>{settled ? 'Já acertado' : 'Ainda em aberto'}</strong><small>{settled ? 'Não entra no saldo do grupo' : 'Toque se o acerto já foi feito'}</small></span>
        </button>
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    </Sheet>
  );
}

function CategoriesSheet({ grupo, onClose }) {
  const { setGrupos } = useApp();
  const toast = useToast();
  const custom = grupo.categorias || [];
  const [nome, setNome] = useState('');
  const [icone, setIcone] = useState('🏷️');
  const [cor, setCor] = useState('#8B5CF6');
  const [saving, setSaving] = useState(false);
  const missing = grupo.categorias === undefined;

  const persist = async (list) => {
    setSaving(true);
    const { error } = await supabase.from('grupos').update({ categorias: list }).eq('id', grupo.id);
    setSaving(false);
    if (error) { toast(isMissingColumn(error) ? 'Falta atualizar o banco para salvar categorias — siga o passo acima.' : 'Erro ao salvar.', { type: 'error', duration: 7000 }); return false; }
    setGrupos((gs) => gs.map((g) => (g.id === grupo.id ? { ...g, categorias: list } : g)));
    return true;
  };
  const add = async () => {
    const n = nome.trim();
    if (!n) return;
    if (catsOf(grupo).some((c) => c.nome.toLowerCase() === n.toLowerCase())) { toast('Essa categoria já existe.'); return; }
    if (await persist([...custom, { id: uid(), nome: n, icone, cor }])) { setNome(''); toast(`Categoria "${n}" criada.`); }
  };

  return (
    <Sheet open onClose={onClose} title="Categorias" subtitle={`${grupo.icone} ${grupo.nome}`} size="sm">
      {missing && <SqlHelp />}
      <div className="cat-manage">
        {DEFAULT_EXP_CATS.map((c) => <span key={c.id} className="cat-pill" style={{ '--c': c.cor }}>{c.icone} {c.nome}</span>)}
        {custom.map((c) => (
          <span key={c.id} className="cat-pill custom" style={{ '--c': c.cor }}>{c.icone} {c.nome}
            <button onClick={() => persist(custom.filter((x) => x.id !== c.id))} aria-label={`Remover ${c.nome}`}><X size={13} /></button>
          </span>
        ))}
      </div>
      <div className="card-form">
        <div className="ident-row">
          <EmojiPicker value={icone} onChange={setIcone} color={cor} />
          <Field label="Nova categoria" className="grow"><input className="input" placeholder="Ex: Feira, Gás, Faxina" value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} /></Field>
        </div>
        <ColorSwatches value={cor} onChange={setCor} />
        <div className="row-end"><button className="btn btn-primary btn-sm" onClick={add} disabled={!nome.trim() || saving}><Plus size={15} /> Criar categoria</button></div>
      </div>
    </Sheet>
  );
}

function SettleSheet({ pend, transfers, onClose, userName }) {
  const { setSharedExpenses } = useApp();
  const toast = useToast();
  const [sel, setSel] = useState(pend.map((e) => e.id));
  const all = sel.length === pend.length;
  const apply = async () => {
    const ids = [...sel];
    setSharedExpenses((prev) => prev.map((e) => (ids.includes(e.id) ? { ...e, is_settled: true } : e)));
    onClose();
    const { error } = await supabase.from('shared_expenses').update({ is_settled: true }).in('id', ids);
    if (error) { toast('Erro ao salvar no servidor.', { type: 'error' }); return; }
    toast(`${ids.length} conta(s) quitada(s). 🎉`, {
      action: {
        label: 'Desfazer', onClick: async () => {
          setSharedExpenses((prev) => prev.map((e) => (ids.includes(e.id) ? { ...e, is_settled: false } : e)));
          await supabase.from('shared_expenses').update({ is_settled: false }).in('id', ids);
        },
      },
    });
  };
  return (
    <Sheet open onClose={onClose} title="Acertar contas" subtitle="Depois de pagar, marque como quitadas"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" disabled={!sel.length} onClick={apply}><Check size={16} /> Quitar {sel.length}</button></>}>
      {transfers.length > 0 && (
        <div className="settle-summary">
          <span className="field-label">Para zerar tudo</span>
          {transfers.map((t, i) => (
            <div key={i} className="settle-line"><span><strong>{userName(t.from)}</strong> → <strong>{userName(t.to)}</strong></span><strong className="num">{fmtBRL(t.amount)}</strong></div>
          ))}
        </div>
      )}
      <div className="settle-head">
        <span className="field-label">Contas que serão quitadas</span>
        <button className="btn btn-link btn-sm" onClick={() => setSel(all ? [] : pend.map((e) => e.id))}>{all ? 'Desmarcar todas' : 'Marcar todas'}</button>
      </div>
      <ul className="settle-list">
        {pend.map((e) => {
          const on = sel.includes(e.id);
          return (
            <li key={e.id}>
              <label className={on ? 'on' : ''}>
                <input type="checkbox" className="cbx" checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== e.id) : [...sel, e.id])} />
                <span className="exp-text"><strong>{e.title}</strong><small>{userName(e.paid_by)} pagou · {e.date}</small></span>
                <strong className="num">{fmtBRL(e.amount)}</strong>
              </label>
            </li>
          );
        })}
      </ul>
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
          <EmojiPicker value={icone} onChange={setIcone} color={cor} />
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
