// Cartões de crédito: detalhe da fatura, lançamento de compras e cadastro do cartão.
import { useState } from 'react';
import { CreditCard, Plus, Pencil, Trash2, Tags } from 'lucide-react';
import { fmtBRL, fmtNum, parseUserMoney, todayISO, isoFromDate, addDays, fmtDataCurta, uid } from '../lib/utils';
import { catsOf, catOf, parseCat, encodeCat, labelOf, withCatPatch } from '../lib/expenseCats';
import { faturaAtual, faturaDaCompra, itensDaFatura, faturaLabel, stepFatura, cmpFatura, limiteUsado, catsPessoais, parcelasDa } from '../lib/cards';
import { Sheet, Field, Stepper, ColorSwatches, Empty } from '../components/ui';
import { CategoriesSheet } from './Contas';

const pad = (n) => String(n).padStart(2, '0');

// ---------- Detalhe do cartão (fatura por mês) ----------
export function CardSheet({ card, settings, cards, inicio, valorPlanilha, onClose, onSaveCompra, onDeleteCompra, onSaveCats, onSaveCard, onDeleteCard }) {
  const atual = faturaAtual(card);
  const [fat, setFat] = useState(inicio || atual);
  const [compraSheet, setCompraSheet] = useState(null); // {} | { compra }
  const [catsOpen, setCatsOpen] = useState(null);
  const [editing, setEditing] = useState(false);
  const [catFilter, setCatFilter] = useState('');
  const pseudo = catsPessoais(settings);
  const compras = settings.compras || [];

  const itens = itensDaFatura(card, compras, fat);
  const totalCompras = itens.reduce((a, x) => a + x.valor, 0);
  // fatura sem compras lançadas aqui: mostra o valor digitado na planilha
  const total = itens.length ? totalCompras : Math.abs(valorPlanilha(fat) || 0);
  const status = cmpFatura(fat, atual) < 0 ? 'Fechada' : cmpFatura(fat, atual) === 0 ? 'Aberta' : 'Próxima';
  const usado = limiteUsado(card, compras);
  const pct = card.limite ? Math.min(100, Math.round((usado / card.limite) * 100)) : 0;
  const venc = Number(card.vencimento) || 0;

  const lab = (x) => labelOf(pseudo, x.compra.categoria);
  const porCat = {};
  itens.forEach((x) => { const l = lab(x); porCat[l.key] = porCat[l.key] || { ...l.cat, key: l.key, total: 0 }; porCat[l.key].total += x.valor; });
  const catTotals = Object.values(porCat).sort((a, b) => b.total - a.total);
  const catMax = catTotals[0]?.total || 1;
  const shown = catFilter ? itens.filter((x) => lab(x).key === catFilter) : itens;

  return (
    <Sheet open onClose={onClose} title={card.nome} subtitle="Cartão de crédito" size="lg"
      footer={<>
        <button className="btn btn-ghost mr-auto" onClick={() => setCatsOpen({})}><Tags size={16} /><span className="hide-sm">Categorias</span></button>
        <button className="btn btn-ghost" onClick={() => setEditing(!editing)}><Pencil size={16} /><span className="hide-sm">Editar cartão</span></button>
        <button className="btn btn-primary" onClick={() => setCompraSheet({})}><Plus size={16} /> Lançar compra</button>
      </>}>
      {editing ? (
        <CardForm card={card} onCancel={() => setEditing(false)} onSave={(c) => { onSaveCard(c); setEditing(false); }} onDelete={() => onDeleteCard(card.id)} />
      ) : (
        <>
          <div className="cc-hero" style={{ '--cc': card.cor || '#8B5CF6' }}>
            <div className="cc-top"><CreditCard size={18} /><strong>{card.nome}</strong>{(card.fechamento || card.vencimento) && <small>fecha dia {card.fechamento || '—'} · vence dia {card.vencimento || '—'}</small>}</div>
            <div className="cc-hero-mid">
              <span>Fatura de {faturaLabel(fat, true)} <em className={`cc-status st-${status.toLowerCase()}`}>{status}</em></span>
              <strong className="num">{fmtBRL(total)}</strong>
              <small>{venc ? `Vence em ${pad(venc)}/${pad(fat.m + 1)}/${fat.y}` : 'Defina o dia de vencimento no cartão'}{itens.length ? ` · ${itens.length} lançamento(s)` : ''}</small>
            </div>
            {card.limite > 0 && <>
              <div className="kpi-bar cc-bar"><span style={{ width: `${pct}%` }} /></div>
              <div className="cc-row small"><span>Usado {fmtBRL(usado)} · livre {fmtBRL(card.limite - usado)}</span><span>limite {fmtBRL(card.limite)}</span></div>
            </>}
          </div>

          <div className="cc-nav">
            <Stepper wide label={faturaLabel(fat, true)} onPrev={() => { setFat(stepFatura(fat, -1)); setCatFilter(''); }} onNext={() => { setFat(stepFatura(fat, 1)); setCatFilter(''); }} onLabelClick={() => setFat(atual)} />
            {cmpFatura(fat, atual) !== 0 && <button className="btn btn-ghost btn-sm" onClick={() => setFat(atual)}>Fatura aberta</button>}
          </div>

          {catTotals.length > 0 && (
            <div className="cc-cats">
              <span className="field-label">Por categoria</span>
              <ul>
                {catTotals.map((c) => (
                  <li key={c.key}>
                    <button className={catFilter === c.key ? 'on' : ''} onClick={() => setCatFilter(catFilter === c.key ? '' : c.key)}>
                      <span className="rank-top"><span>{c.icone} {c.nome}</span><span className="num">{fmtBRL(c.total)} <small className="muted">{totalCompras ? Math.round((c.total / totalCompras) * 100) : 0}%</small></span></span>
                      <span className="rank-bar"><span style={{ width: `${(c.total / catMax) * 100}%`, background: c.cor }} /></span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {itens.length === 0 ? (
            <Empty icon="💳" title={`Nenhuma compra na fatura de ${faturaLabel(fat, true).toLowerCase()}`}
              text={total ? 'O valor mostrado vem do que foi digitado na planilha.' : undefined} />
          ) : (
            <ul className="exp-list cc-list">
              {shown.map((x) => {
                const { cat: c, subName } = lab(x);
                return (
                  <li key={`${x.compra.id}-${x.k}`} className="exp-row">
                    <button className="exp-main" onClick={() => setCompraSheet({ compra: x.compra })}>
                      <span className="exp-cat" style={{ '--c': c.cor }} title={c.nome}>{c.icone}</span>
                      <span className="exp-text">
                        <strong>{x.compra.titulo || c.nome}</strong>
                        <small className="exp-catline" style={{ '--c': c.cor }}>{c.nome}{subName ? ` › ${subName}` : ''}</small>
                        <small>{fmtDataCurta(x.compra.data)}{x.n > 1 ? ` · parcela ${x.k}/${x.n}` : ''}</small>
                        {x.compra.obs && <small className="exp-desc">{x.compra.obs}</small>}
                      </span>
                      <span className="exp-amt">
                        <strong className="num">{fmtBRL(x.valor)}</strong>
                        {x.n > 1 && <small className="muted">total {fmtBRL(x.compra.valor)}</small>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="table-hint">Na planilha entra só o total da fatura, no item “{card.item}”.</p>
        </>
      )}

      {compraSheet && <CompraSheet compra={compraSheet.compra} card={card} cards={cards} settings={settings} onClose={() => setCompraSheet(null)}
        onManageCats={(focus) => setCatsOpen({ focus })} onSaveCats={onSaveCats}
        onSave={(c) => { onSaveCompra(c); setCompraSheet(null); const f = faturaDaCompra(cards.find((k) => k.id === c.cartao) || card, c.data); if (c.cartao === card.id) setFat(f); }}
        onDelete={(c) => { onDeleteCompra(c); setCompraSheet(null); }} />}
      {catsOpen && <CategoriesSheet grupo={pseudo} focusId={catsOpen.focus} onSave={onSaveCats} onClose={() => setCatsOpen(null)} />}
    </Sheet>
  );
}

// ---------- Lançar / editar compra no cartão ----------
const PARC = [1, 2, 3, 4, 5, 6, 10, 12];
function CompraSheet({ compra, card, cards, settings, onClose, onSave, onDelete, onManageCats, onSaveCats }) {
  const pseudo = catsPessoais(settings);
  const cats = catsOf(pseudo);
  const init = parseCat(compra?.categoria);
  const [cartao, setCartao] = useState(compra?.cartao || card.id);
  const [valor, setValor] = useState(compra ? fmtNum(compra.valor) : '');
  const [parcelas, setParcelas] = useState(compra?.parcelas || 1);
  const [outraParc, setOutraParc] = useState(compra && !PARC.includes(compra.parcelas) ? String(compra.parcelas) : '');
  const [cat, setCat] = useState(init.cat || (compra ? 'outros' : ''));
  const [sub, setSub] = useState(init.sub || (init.text ? '__outro' : ''));
  const [outro, setOutro] = useState(init.text);
  const [guardar, setGuardar] = useState(false);
  const [titulo, setTitulo] = useState(compra?.titulo || '');
  const [obs, setObs] = useState(compra?.obs || '');
  const [data, setData] = useState(compra?.data || todayISO());
  const [error, setError] = useState('');

  const cardSel = cards.find((c) => c.id === cartao) || card;
  const n = parseUserMoney(valor) || 0;
  const catObj = catOf(pseudo, cat);
  const subs = catObj?.subs || [];
  const subObj = subs.find((x) => x.id === sub);
  const isOutros = cat === 'outros';
  const yest = isoFromDate(addDays(new Date(), -1));
  const prev = n > 0 ? parcelasDa(cardSel, { valor: n, parcelas, data }) : [];
  const first = faturaDaCompra(cardSel, data);
  const last = prev[prev.length - 1];

  const chooseCat = (id) => { setCat(cat === id ? '' : id); setSub(''); setOutro(''); setGuardar(false); setError(''); };

  const save = () => {
    if (!(n > 0)) return setError('Informe um valor maior que zero.');
    if (!cat) return setError('Escolha uma categoria.');
    if (sub === '__outro' && !outro.trim()) return setError('Escreva qual é a subcategoria em “Outro”.');
    let subId = sub && sub !== '__outro' ? sub : '';
    let text = sub === '__outro' ? outro.trim() : '';
    if (text && guardar) {
      const exists = subs.find((x) => x.nome.toLowerCase() === text.toLowerCase());
      if (exists) subId = exists.id;
      else { const novo = { id: uid(), nome: text }; onSaveCats(withCatPatch(pseudo, cat, { subs: [...subs, novo] })); subId = novo.id; }
      text = '';
    }
    const autoTitulo = (isOutros && titulo.trim()) || subObj?.nome || (sub === '__outro' && outro.trim()) || catObj?.nome || 'Compra';
    onSave({ id: compra?.id || uid(), cartao, data, valor: n, parcelas: Math.max(1, parcelas), titulo: autoTitulo, categoria: encodeCat(cat, subId, text), obs: obs.trim() });
  };

  return (
    <Sheet open onClose={onClose} title={compra ? 'Editar compra' : 'Lançar compra'} subtitle={`💳 ${cardSel.nome}`}
      footer={<>
        {compra && <button className="btn btn-danger-soft mr-auto" onClick={() => onDelete(compra)}><Trash2 size={16} /> Excluir</button>}
        <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={save}>{compra ? 'Salvar' : 'Lançar'}</button>
      </>}>
      <div className="form">
        {cards.length > 1 && (
          <Field label="Cartão">
            <div className="chip-wrap">
              {cards.map((c) => <button type="button" key={c.id} className={`chip chip-list ${cartao === c.id ? 'on' : 'off-soft'}`} style={{ '--c': c.cor || '#8B5CF6' }} onClick={() => setCartao(c.id)}><CreditCard size={13} /> {c.nome}</button>)}
            </div>
          </Field>
        )}
        <Field label={parcelas > 1 ? 'Valor total da compra' : 'Valor'}>
          <div className="input-affix input-lg"><span className="affix">R$</span><input className="input num" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => { setValor(e.target.value); setError(''); }} data-autofocus /></div>
        </Field>
        <Field label="Parcelas" hint={parcelas > 1 && n > 0 ? `${parcelas}× de ${fmtBRL(prev[0]?.valor || 0)}` : undefined}>
          <div className="chip-wrap">
            {PARC.map((p) => <button type="button" key={p} className={`chip ${parcelas === p && !outraParc ? 'on' : ''}`} onClick={() => { setParcelas(p); setOutraParc(''); }}>{p === 1 ? 'À vista' : `${p}×`}</button>)}
            <input className="input input-sm parcel-input" inputMode="numeric" placeholder="Outro" value={outraParc} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 2); setOutraParc(v); setParcelas(Math.max(1, Number(v) || 1)); }} aria-label="Outro número de parcelas" />
          </div>
        </Field>
        <Field label="Categoria">
          <div className="cat-grid">
            {cats.map((c) => (
              <button type="button" key={c.id} className={`cat-tile ${cat === c.id ? 'on' : ''}`} style={{ '--c': c.cor }} onClick={() => chooseCat(c.id)}>
                <span>{c.icone}</span><small>{c.nome}</small>
              </button>
            ))}
            <button type="button" className="cat-tile cat-new" onClick={() => onManageCats()}><span><Plus size={18} /></span><small>Nova</small></button>
          </div>
        </Field>
        {catObj && subs.length > 0 && (
          <div className="field sub-field" style={{ '--c': catObj.cor }}>
            <span className="field-label sub-label">
              <span>Subcategoria de {catObj.icone} {catObj.nome}</span>
              <button type="button" className="btn-link small" onClick={() => onManageCats(catObj.id)}><Pencil size={12} /> Editar</button>
            </span>
            <div className="chip-wrap">
              {subs.map((x) => <button type="button" key={x.id} className={`chip chip-sub ${sub === x.id ? 'on' : ''}`} onClick={() => { setSub(sub === x.id ? '' : x.id); setError(''); }}>{x.nome}</button>)}
              <button type="button" className={`chip chip-sub ${sub === '__outro' ? 'on' : ''}`} onClick={() => setSub(sub === '__outro' ? '' : '__outro')}>Outro…</button>
            </div>
            {sub === '__outro' && (
              <div className="outro-box">
                <input className="input" placeholder="Ex: Farmácia, Posto…" value={outro} onChange={(e) => { setOutro(e.target.value); setError(''); }} />
                <label className="check-line"><input type="checkbox" className="cbx" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} /> Salvar como subcategoria frequente</label>
              </div>
            )}
          </div>
        )}
        {catObj && !subs.length && !isOutros && (
          <button type="button" className="btn-link small add-sub-link" onClick={() => onManageCats(catObj.id)}><Plus size={12} /> Criar subcategorias para {catObj.nome}</button>
        )}
        <Field label="Observações (opcional)"><textarea className="input" rows={2} placeholder="Detalhes da compra" value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
        {isOutros && (
          <Field label="O que foi? (opcional)" hint="Informação extra para compras em “Outros”.">
            <input className="input" placeholder="Ex: Presente, assinatura, taxa…" value={titulo === 'Outros' ? '' : titulo} onChange={(e) => setTitulo(e.target.value)} />
          </Field>
        )}
        <Field label="Data da compra">
          <div className="chip-wrap">
            <button type="button" className={`chip ${data === todayISO() ? 'on' : ''}`} onClick={() => setData(todayISO())}>Hoje</button>
            <button type="button" className={`chip ${data === yest ? 'on' : ''}`} onClick={() => setData(yest)}>Ontem</button>
            <input className="input input-sm date-chip" type="date" value={data} onChange={(e) => setData(e.target.value || todayISO())} aria-label="Outra data" />
          </div>
        </Field>
        <p className="pay-info">
          Entra na fatura de <strong>{faturaLabel(first, true)}</strong>
          {last && last.n > 1 && <> e vai até <strong>{faturaLabel(last, true)}</strong></>}.
          {!cardSel.fechamento && ' (Defina o dia de fechamento no cartão para calcular a fatura certa.)'}
        </p>
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    </Sheet>
  );
}

// ---------- Cadastro do cartão ----------
export function CardForm({ card, onCancel, onSave, onDelete }) {
  const [c, setC] = useState({ ...card, limiteTxt: card.limite ? fmtNum(card.limite) : '' });
  const [err, setErr] = useState('');
  const save = () => {
    if (!c.nome.trim()) return setErr('Dê um nome ao cartão.');
    onSave({ id: c.id || uid(), nome: c.nome.trim(), limite: parseUserMoney(c.limiteTxt) || 0, fechamento: c.fechamento, vencimento: c.vencimento, cor: c.cor, item: c.item || `${c.nome.trim()} (fatura)` });
  };
  return (
    <div className="card-form">
      <div className="grid-2">
        <Field label="Nome" error={err}><input className="input" placeholder="Ex: Nubank" value={c.nome} onChange={(e) => { setC({ ...c, nome: e.target.value }); setErr(''); }} /></Field>
        <Field label="Limite"><div className="input-affix"><span className="affix">R$</span><input className="input num" inputMode="decimal" value={c.limiteTxt} onChange={(e) => setC({ ...c, limiteTxt: e.target.value })} /></div></Field>
        <Field label="Dia de fechamento" hint="Compras depois deste dia vão para a próxima fatura"><input className="input" inputMode="numeric" placeholder="Ex: 4" value={c.fechamento} onChange={(e) => setC({ ...c, fechamento: e.target.value.replace(/\D/g, '').slice(0, 2) })} /></Field>
        <Field label="Dia de vencimento"><input className="input" inputMode="numeric" placeholder="Ex: 10" value={c.vencimento} onChange={(e) => setC({ ...c, vencimento: e.target.value.replace(/\D/g, '').slice(0, 2) })} /></Field>
      </div>
      <Field label="Cor"><ColorSwatches value={c.cor} onChange={(cor) => setC({ ...c, cor })} /></Field>
      <div className="row-end">
        {onDelete && <button className="btn btn-danger-soft btn-sm mr-auto" onClick={onDelete}><Trash2 size={15} /> Remover cartão</button>}
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>Cancelar</button>
        <button className="btn btn-primary btn-sm" onClick={save}>Salvar cartão</button>
      </div>
    </div>
  );
}

