// Cartões de crédito: detalhe da fatura, lançamento de compras e cadastro do cartão.
import { useState } from 'react';
import { CreditCard, Plus, Pencil, Trash2, Tags, Upload, Check, FileText, LoaderCircle, ChevronLeft, ChevronRight, Search, HandCoins } from 'lucide-react';
import { fmtBRL, fmtNum, parseUserMoney, todayISO, fmtDataCurta, uid } from '../lib/utils';
import { catsOf, catOf, parseCat, encodeCat, labelOf, withCatPatch } from '../lib/expenseCats';
import { situacaoLimite, pagamentosDaFatura, importarItens, sameFatura, dataNaFatura, faturaAtual, faturaDaCompra, itensDaFatura, faturaLabel, stepFatura, cmpFatura, limiteUsado, catsPessoais, parcelasDa, FREQ_LBL } from '../lib/cards';
import { Sheet, Field, Stepper, ColorSwatches, Empty, Icone } from '../components/ui';
import { isImagemIcone } from '../lib/emojis';
import { CategoriesSheet } from './Contas';
import { linhasDoPdf, lerFaturaTexto, lerFaturaCsv, categoriaAuto, chaveDesc } from '../lib/importFatura';

const pad = (n) => String(n).padStart(2, '0');

// ---------- Detalhe do cartão (fatura por mês) ----------
export function CardSheet({ card, settings, cards, inicio, valorPlanilha, onClose, onSaveCompra, onDeleteCompra, onSaveCats, onSaveCard, onDeleteCard, onImport, onPagamento }) {
  const [busca, setBusca] = useState('');
  const atual = faturaAtual(card);
  const [fat, setFat] = useState(inicio || atual);
  const [compraSheet, setCompraSheet] = useState(null); // {} | { compra }
  const [catsOpen, setCatsOpen] = useState(null);
  const [editing, setEditing] = useState(false);
  const [catFilter, setCatFilter] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const pseudo = catsPessoais(settings);
  const compras = settings.compras || [];

  const itens = itensDaFatura(card, compras, fat);
  const pagos = pagamentosDaFatura(card, compras, fat).reduce((a, x) => a + x.valor, 0);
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
  const qb = busca.trim().toLowerCase();
  const shown = itens.filter((x) => (!catFilter || lab(x).key === catFilter) && (!qb || `${x.compra.titulo || ''} ${x.compra.descOriginal || ''} ${lab(x).cat.nome} ${lab(x).subName || ''} ${x.compra.obs || ''}`.toLowerCase().includes(qb)));
  const pagsFat = pagamentosDaFatura(card, compras, fat).sort((a, b) => a.data.localeCompare(b.data));

  return (
    <Sheet open onClose={onClose} title={card.nome} subtitle="Cartão de crédito" size="lg"
      footer={<>
        <button className="icon-btn icon-btn-outline ml-auto" onClick={() => setCatsOpen({})} title="Categorias" aria-label="Categorias"><Tags size={17} /></button>
        <button className={`icon-btn icon-btn-outline ${editing ? 'on' : ''}`} onClick={() => setEditing(!editing)} title="Editar cartão" aria-label="Editar cartão"><Pencil size={17} /></button>
        <button className="icon-btn icon-btn-outline" onClick={() => setImportOpen(true)} title="Importar fatura (PDF ou CSV)" aria-label="Importar fatura"><Upload size={17} /></button>
        <button className="btn btn-primary" onClick={() => setCompraSheet({ fatura: fat })}><Plus size={16} /> {cmpFatura(fat, atual) === 0 ? 'Lançar compra' : `Lançar em ${faturaLabel(fat)}`}</button>
      </>}>
      {editing ? (
        <CardForm card={card} onCancel={() => setEditing(false)} onSave={(c) => { onSaveCard(c); setEditing(false); }} onDelete={() => onDeleteCard(card.id)} />
      ) : (
        <>
          <div className="cc-hero" style={{ '--cc': card.cor || '#8B5CF6' }}>
            <div className="cc-top"><CreditCard size={18} /><strong>{card.nome}</strong>{(card.fechamento || card.vencimento) && <small>fecha dia {card.fechamento || '—'} · vence dia {card.vencimento || '—'}</small>}</div>
            <div className="cc-hero-mid">
              <span className="cc-hero-fat">Fatura de {faturaLabel(fat, true)}<em className={`cc-status cc-status-big st-${status.toLowerCase()}`}>{status}</em></span>
              <strong className="num">{fmtBRL(total)}</strong>
              <small>{venc ? `Vence em ${pad(venc)}/${pad(fat.m + 1)}/${fat.y}` : 'Defina o dia de vencimento no cartão'}{itens.length ? ` · ${itens.length} lançamento(s)` : ''}</small>
              {pagos > 0 && <small className="cc-pagos">💸 Pago antecipado {fmtBRL(pagos)} · no vencimento {fmtBRL(total - pagos)}</small>}
            </div>
            {card.limite > 0 && <>
              <div className="kpi-bar cc-bar"><span style={{ width: `${pct}%` }} /></div>
              <div className="cc-row small"><span>Usado {fmtBRL(usado)} · livre {fmtBRL(card.limite - usado)}</span><span>limite {fmtBRL(card.limite)}</span></div>
            </>}
          </div>

          <div className="cc-nav">
            <Stepper wide label={faturaLabel(fat, true)} onPrev={() => { setFat(stepFatura(fat, -1)); setCatFilter(''); }} onNext={() => { setFat(stepFatura(fat, 1)); setCatFilter(''); }} onLabelClick={() => setFat(atual)} />
            {onPagamento && <button className="btn btn-ghost btn-sm" onClick={() => onPagamento({ card, fatura: fat })}><HandCoins size={15} /> Pagamento antecipado</button>}
          </div>

          {catTotals.length > 0 && (
            <div className="cc-cats">
              <span className="field-label">Por categoria</span>
              <ul>
                {catTotals.map((c) => (
                  <li key={c.key}>
                    <button className={catFilter === c.key ? 'on' : ''} onClick={() => setCatFilter(catFilter === c.key ? '' : c.key)}>
                      <span className="rank-top"><span><Icone v={c.icone} /> {c.nome}</span><span className="num">{fmtBRL(c.total)} <small className="muted">{totalCompras ? Math.round((c.total / totalCompras) * 100) : 0}%</small></span></span>
                      <span className="rank-bar"><span style={{ width: `${(c.total / catMax) * 100}%`, background: c.cor }} /></span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {itens.length === 0 ? (
            <Empty icon="💳" title={`Nenhuma compra na fatura de ${faturaLabel(fat, true).toLowerCase()}`}
              text={total ? 'O valor mostrado vem do que foi digitado na planilha.' : undefined}
              action={<button className="btn btn-primary" onClick={() => setCompraSheet({ fatura: fat })}><Plus size={16} /> Lançar nesta fatura</button>} />
          ) : (
            <>
            <div className="search cc-busca"><Search size={16} /><input placeholder="Buscar nesta fatura…" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
            {shown.length === 0 && <p className="muted small">Nada encontrado nesta fatura.</p>}
            <ul className="exp-list cc-list">
              {shown.map((x) => {
                const { cat: c, subName } = lab(x);
                return (
                  <li key={`${x.compra.id}-${x.k}`} className="exp-row">
                    <button className="exp-main" onClick={() => setCompraSheet({ compra: x.compra })}>
                      <span className="exp-cat" style={{ '--c': c.cor }} title={c.nome}><Icone v={lab(x).icone} /></span>
                      <span className="exp-text">
                        <strong>{x.compra.titulo || c.nome}</strong>
                        {x.compra.descOriginal && x.compra.titulo !== x.compra.descOriginal && <small className="muted">{x.compra.descOriginal}</small>}
                        <small className="exp-catline" style={{ '--c': c.cor }}>{c.nome}{subName ? ` › ${subName}` : ''}</small>
                        <small>{fmtDataCurta(x.compra.data)}{x.recorrente ? ` · 🔁 ${FREQ_LBL[x.freq || 'mensal']}${x.vezes > 1 ? ` (${x.vezes}×)` : ''}` : x.n > 1 ? ` · parcela ${x.k}/${x.n}` : ''}{x.compra.previsao ? ' · prevista' : ''}{x.compra.importado && !x.compra.previsao ? ' · importado' : ''}</small>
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
              {onPagamento && !qb && !catFilter && pagsFat.map((pg) => (
                <li key={pg.id} className="exp-row pay-row">
                  <button className="exp-main" onClick={() => onPagamento({ card, fatura: fat, pagamento: pg })}>
                    <span className="exp-cat" style={{ '--c': '#10B981' }}>💸</span>
                    <span className="exp-text"><strong>Pagamento antecipado</strong><small>{fmtDataCurta(pg.data)} · entra na planilha no mês do pagamento</small></span>
                    <span className="exp-amt"><strong className="num pos">−{fmtBRL(pg.valor)}</strong></span>
                  </button>
                </li>
              ))}
            </ul>
            </>
          )}
          <p className="table-hint">Na planilha entra só o total da fatura, no item “{card.item}”.</p>
        </>
      )}

      {compraSheet && <CompraSheet compra={compraSheet.compra} fatura={compraSheet.fatura} card={card} cards={cards} settings={settings} onClose={() => setCompraSheet(null)}
        onManageCats={(focus) => setCatsOpen({ focus })} onSaveCats={onSaveCats}
        onSave={(c, aprender) => { onSaveCompra(c, aprender); setCompraSheet(null); const f = c.fatura || faturaDaCompra(cards.find((k) => k.id === c.cartao) || card, c.data); if (c.cartao === card.id) setFat(f); }}
        onDelete={(c) => { onDeleteCompra(c); setCompraSheet(null); }} />}
      {catsOpen && <CategoriesSheet grupo={pseudo} focusId={catsOpen.focus} onSave={onSaveCats} onClose={() => setCatsOpen(null)} />}
      {importOpen && <ImportSheet cards={cards} cardId={card.id} settings={settings} onClose={() => setImportOpen(false)}
        onImport={(r) => { onImport(r); setImportOpen(false); setFat(r.fatura); }} />}
    </Sheet>
  );
}

// ---------- Lançar / editar compra no cartão ----------
export function CompraSheet({ compra, fatura, card, cards, settings, onClose, onSave, onDelete, onManageCats, onSaveCats }) {
  // fatura escolhida à mão (ex.: lançar numa fatura de meses anteriores)
  const fatInicial = compra ? compra.fatura || null : fatura && !sameFatura(fatura, faturaAtual(card)) ? fatura : null;
  const [fatSel, setFatSel] = useState(fatInicial);
  const pseudo = catsPessoais(settings);
  const cats = catsOf(pseudo);
  const init = parseCat(compra?.categoria);
  const [cartao, setCartao] = useState(compra?.cartao || card.id);
  const [valor, setValor] = useState(compra ? fmtNum(compra.valor) : '');
  const [parcelas, setParcelas] = useState(compra?.parcelas || 1);
  const [recorrente, setRecorrente] = useState(!!compra?.recorrente);
  const [ate, setAte] = useState(compra?.ate || null); // última fatura da recorrência (null = sem fim)
  const [freq, setFreq] = useState(compra?.freq || 'mensal');
  const [cat, setCat] = useState(init.cat || (compra ? 'outros' : ''));
  const [sub, setSub] = useState(init.sub || (init.text ? '__outro' : ''));
  const [outro, setOutro] = useState(init.text);
  const [guardar, setGuardar] = useState(false);
  const [titulo, setTitulo] = useState(compra?.titulo || '');
  const [obs, setObs] = useState(compra?.obs || '');
  const [data, setDataRaw] = useState(compra?.data || (fatInicial ? dataNaFatura(card, fatInicial) : todayISO()));
  const setData = (iso) => { setDataRaw(iso); setFatSel(null); }; // mudou a data: a fatura volta a ser calculada
  const [error, setError] = useState('');

  const cardSel = cards.find((c) => c.id === cartao) || card;
  const n = parseUserMoney(valor) || 0;
  const catObj = catOf(pseudo, cat);
  const subs = catObj?.subs || [];
  const subObj = subs.find((x) => x.id === sub);
  const isOutros = cat === 'outros';
  const first = fatSel || faturaDaCompra(cardSel, data);
  const lim = situacaoLimite(cardSel, (settings.compras || []).filter((c) => c.id !== compra?.id));
  const prev = n > 0 && !recorrente ? parcelasDa(cardSel, { valor: n, parcelas, data, fatura: first }) : [];
  const last = prev[prev.length - 1];

  const chooseCat = (id) => { setCat(cat === id ? '' : id); setSub(''); setOutro(''); setGuardar(false); setError(''); };

  const save = () => {
    if (!n) return setError('Informe o valor.');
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
    const autoTitulo = titulo.trim() || compra?.descOriginal || subObj?.nome || (sub === '__outro' && outro.trim()) || catObj?.nome || 'Compra';
    const extra = recorrente ? { recorrente: true, freq, ...(ate ? { ate } : {}), parcelas: 1 } : { parcelas: Math.max(1, parcelas) };
    const categoria = encodeCat(cat, subId, text);
    onSave({ ...(compra || {}), id: compra?.id || uid(), cartao, data, ...(fatSel ? { fatura: fatSel } : {}), valor: n, ...extra, titulo: autoTitulo, categoria, obs: obs.trim(), ...(compra?.importado ? { editado: true, previsao: false } : {}) },
      // compra importada: lembrar nome e categoria para a mesma loja nas próximas faturas
      compra?.descOriginal ? { chave: chaveDesc(compra.descOriginal), categoria, nome: titulo.trim() && titulo.trim() !== compra.descOriginal ? titulo.trim() : '' } : null);
  };

  return (
    <Sheet open onClose={onClose} title={compra ? 'Editar compra' : 'Lançar compra'} subtitle={`💳 ${cardSel.nome} · fatura de ${faturaLabel(first, true)}`}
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
        <Field label={recorrente ? 'Nome da assinatura' : 'Nome da compra (opcional)'}
          hint={compra?.descOriginal ? `No extrato: ${compra.descOriginal}` : recorrente ? 'Ex: Netflix, academia, curso…' : 'Ex: Sofá, presente da mãe… Se ficar vazio, usa a categoria.'}>
          <input className="input" placeholder={compra?.descOriginal || 'Ex: Sofá'} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </Field>
        <Field label={parcelas > 1 ? 'Valor total da compra' : 'Valor'}>
          <div className="input-affix input-lg"><span className="affix">R$</span><input className="input num" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => { setValor(e.target.value); setError(''); }} data-autofocus /></div>
        </Field>
        <div className="grid-2">
          <Field label="Frequência">
            <select className="input" value={recorrente ? freq : 'unica'} onChange={(e) => { const v = e.target.value; if (v === 'unica') setRecorrente(false); else { setRecorrente(true); setFreq(v); setParcelas(1); } }}>
              <option value="unica">Compra única</option>
              <option value="semanal">🔁 Toda semana</option>
              <option value="mensal">🔁 Todo mês (assinatura)</option>
              <option value="anual">🔁 Todo ano (anuidade)</option>
            </select>
          </Field>
          {recorrente ? (
            <Field label="Até quando?">
              <select className="input" value={ate ? 'fim' : 'sem'} onChange={(e) => setAte(e.target.value === 'sem' ? null : stepFatura(first, 11))}>
                <option value="sem">Sem data para acabar</option>
                <option value="fim">Até uma fatura…</option>
              </select>
            </Field>
          ) : (
            <Field label="Parcelas">
              <select className="input" value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, i) => i + 1).map((p) => <option key={p} value={p}>{p === 1 ? 'À vista' : `${p}× ${n > 0 ? `de ${fmtBRL(Math.floor(n * 100 / p) / 100)}` : ''}`}</option>)}
              </select>
            </Field>
          )}
        </div>
        {recorrente && ate && (
          <Field label="Última cobrança" hint={`Entra até a fatura de ${faturaLabel(ate, true)}`}>
            <Stepper wide label={faturaLabel(ate, true)} onPrev={() => setAte(stepFatura(ate, -1))} onNext={() => setAte(stepFatura(ate, 1))} />
          </Field>
        )}
        {recorrente && <p className="field-hint">{freq === 'semanal' ? `Cobrança a cada 7 dias a partir da data da compra; cada fatura soma as semanas que caem nela.` : freq === 'anual' ? 'Entra uma vez por ano, sempre na fatura do mesmo mês.' : 'Entra em todas as faturas.'} Ao importar a fatura real, a cobrança prevista é trocada pela real.</p>}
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
        <Field label="Data da compra"><input className="input date-field" type="date" value={data} onChange={(e) => setData(e.target.value || todayISO())} /></Field>
        {cardSel.limite > 0 && (
          <p className={`pay-info lim-info lim-${n > lim.livre ? 'estourado' : lim.nivel}`}>
            {n > lim.livre
              ? <>⚠️ Esta compra passa do limite livre do {cardSel.nome} ({fmtBRL(lim.livre)}).</>
              : <>Limite livre do {cardSel.nome}: <b>{fmtBRL(lim.livre)}</b>{n > 0 ? <> · depois desta compra: <b>{fmtBRL(lim.livre - n)}</b></> : null}</>}
          </p>
        )}
        <Field label="Fatura" hint={last && last.n > 1 ? `Parcelas até ${faturaLabel(last, true)}` : fatSel ? 'Escolhida por você' : 'Calculada pela data e pelo fechamento do cartão'}>
          <Stepper wide label={faturaLabel(first, true)} onPrev={() => setFatSel(stepFatura(first, -1))} onNext={() => setFatSel(stepFatura(first, 1))} onLabelClick={() => setFatSel(null)} />
        </Field>
        {!cardSel.fechamento && <p className="pay-info">Defina o dia de fechamento no cartão para a fatura ser calculada certinho pela data.</p>}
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
    onSave({ id: c.id || uid(), nome: c.nome.trim(), limite: parseUserMoney(c.limiteTxt) || 0, fechamento: c.fechamento, vencimento: c.vencimento, cor: c.cor, item: c.item || `Cartão ${c.nome.trim()}` });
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


// ---------- Importar faturas (vários PDFs/CSVs de uma vez; cada um vai para o seu mês) ----------
export function ImportSheet({ cards, cardId, settings, onClose, onImport }) {
  const [cartao, setCartao] = useState(cardId || cards[0]?.id);
  const [estado, setEstado] = useState('arquivo'); // arquivo | lendo | revisar
  const [erro, setErro] = useState('');
  const [docs, setDocs] = useState([]); // { id, nome, fatura, totalLancado, totalPagar, itens: [...] }
  const [aberto, setAberto] = useState(null); // doc aberto na revisão
  const [prever, setPrever] = useState(true);
  const pseudo = catsPessoais(settings);
  const cats = catsOf(pseudo);
  const regras = settings.cartaoRegras || {};
  const nomesAprendidos = settings.cartaoNomes || {};
  const card = cards.find((c) => c.id === cartao) || cards[0];

  const opcoes = [];
  cats.forEach((c) => { opcoes.push({ v: c.id, l: `${isImagemIcone(c.icone) ? '' : `${c.icone} `}${c.nome}` }); (c.subs || []).forEach((s) => opcoes.push({ v: `${c.id}::${s.id}`, l: `\u00a0\u00a0\u00a0${c.nome} › ${s.nome}` })); });
  const valida = (v) => (opcoes.some((o) => o.v === v) ? v : opcoes.some((o) => o.v === v.split('::')[0]) ? v.split('::')[0] : 'outros');
  const prepara = (list) => list.map((x) => ({ ...x, incluir: true, nome: nomesAprendidos[chaveDesc(x.desc)] || '', categoria: valida(categoriaAuto(x.desc, regras)) }));

  const ler = async (files) => {
    const lista = [...(files || [])];
    if (!lista.length) return;
    setErro(''); setEstado('lendo');
    const novos = []; const falhas = [];
    for (const file of lista) {
      try {
        const isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
        const r = isPdf ? lerFaturaTexto(await linhasDoPdf(file)) : lerFaturaCsv(await file.text());
        if (r.erro) throw new Error(r.erro);
        if (!r.itens.length) throw new Error('nenhum lançamento encontrado');
        if (r.fatura) novos.push({ id: uid(), nome: file.name, fatura: r.fatura, totalLancado: r.totalLancado, totalPagar: r.totalPagar, antecipados: r.antecipados || [], limite: r.limite, saldoAbertoTotal: r.saldoAbertoTotal, itens: prepara(r.itens) });
        else {
          // CSV sem mês da fatura: separa pelos meses, conforme a data de cada compra e o fechamento do cartão
          const grupos = {};
          r.itens.forEach((x) => { const f = faturaDaCompra(card, x.data); const k = `${f.y}-${f.m}`; grupos[k] = grupos[k] || { f, itens: [] }; grupos[k].itens.push(x); });
          Object.values(grupos).forEach((g) => novos.push({ id: uid(), nome: file.name, fatura: g.f, totalLancado: null, totalPagar: null, itens: prepara(g.itens) }));
        }
      } catch (e) {
        falhas.push(`${file.name}: ${e.message || 'não consegui ler'}`);
      }
    }
    // mesma fatura em dois arquivos: fica a última lida
    const todos = [...docs, ...novos].reduce((acc, d) => { const i = acc.findIndex((x) => sameFatura(x.fatura, d.fatura)); if (i >= 0) acc[i] = d; else acc.push(d); return acc; }, [])
      .sort((a, b) => cmpFatura(a.fatura, b.fatura));
    setDocs(todos);
    if (falhas.length) setErro(`Não importei: ${falhas.join(' · ')}`);
    setEstado(todos.length ? 'revisar' : 'arquivo');
    if (todos.length === 1) setAberto(todos[0].id);
  };

  const setItem = (docId, i, patch, mesmaLoja) => setDocs((ds) => ds.map((d) => {
    if (mesmaLoja) {
      // categoria: acompanha a mesma loja em todos os arquivos
      return { ...d, itens: d.itens.map((x) => (chaveDesc(x.desc) === mesmaLoja.chave && x.categoria === mesmaLoja.de ? { ...x, ...patch } : x)) };
    }
    return d.id !== docId ? d : { ...d, itens: d.itens.map((x, j) => (j === i ? { ...x, ...patch } : x)) };
  }));
  const moverDoc = (docId, delta) => setDocs((ds) => ds.map((d) => (d.id === docId ? { ...d, fatura: stepFatura(d.fatura, delta) } : d)));
  const tirarDoc = (docId) => setDocs((ds) => { const n = ds.filter((d) => d.id !== docId); if (!n.length) setEstado('arquivo'); return n; });

  const selecionados = docs.reduce((a, d) => a + d.itens.filter((x) => x.incluir).length, 0);
  const totalSel = docs.reduce((a, d) => a + d.itens.filter((x) => x.incluir).reduce((s, x) => s + x.valor, 0), 0);
  const repetida = docs.some((d, i) => docs.findIndex((x) => sameFatura(x.fatura, d.fatura)) !== i);

  const importar = () => {
    if (repetida) return setErro('Dois arquivos estão no mesmo mês. Ajuste o mês de um deles.');
    const aprendidas = { ...regras };
    const nomes = { ...nomesAprendidos };
    let compras = settings.compras || [];
    docs.forEach((d) => {
      const sel = d.itens.filter((x) => x.incluir);
      sel.forEach((x) => { aprendidas[chaveDesc(x.desc)] = x.categoria; if (x.nome.trim()) nomes[chaveDesc(x.desc)] = x.nome.trim(); });
      compras = importarItens(card, compras, d.fatura, sel.map((x) => ({ ...x, nome: x.nome.trim() })), { prever, pagamentos: d.antecipados || [] });
    });
    const ultimo = [...docs].reverse().find((d) => d.limite);
    onImport({ limiteLido: ultimo ? ultimo.limite : null, cartao: card.id, faturas: docs.map((d) => d.fatura), fatura: docs[docs.length - 1].fatura, compras, regras: aprendidas, nomes, n: selecionados, total: totalSel });
  };

  return (
    <Sheet open onClose={onClose} title="Importar faturas" subtitle={card ? `💳 ${card.nome}` : 'Cartões'} size="lg"
      footer={estado === 'revisar' ? <>
        <label className="btn btn-ghost mr-auto file-btn"><Plus size={16} /> Mais arquivos<input type="file" multiple accept=".pdf,.csv,application/pdf,text/csv" onChange={(e) => { ler(e.target.files); e.target.value = ''; }} /></label>
        <button className="btn btn-primary" onClick={importar} disabled={!selecionados}><Upload size={16} /> Importar {selecionados} em {docs.length} {docs.length === 1 ? 'mês' : 'meses'}</button>
      </> : <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>}>
      <div className="form">
        {cards.length > 1 && (
          <Field label="Cartão">
            <div className="chip-wrap">
              {cards.map((c) => <button type="button" key={c.id} className={`chip chip-list ${cartao === c.id ? 'on' : 'off-soft'}`} style={{ '--c': c.cor || '#8B5CF6' }} onClick={() => setCartao(c.id)}><CreditCard size={13} /> {c.nome}</button>)}
            </div>
          </Field>
        )}
        {estado !== 'revisar' ? (
          <label className={`drop-zone ${estado === 'lendo' ? 'busy' : ''}`}>
            <input type="file" multiple accept=".pdf,.csv,application/pdf,text/csv" onChange={(e) => { ler(e.target.files); e.target.value = ''; }} disabled={estado === 'lendo'} />
            {estado === 'lendo' ? <LoaderCircle size={28} className="spin" /> : <FileText size={28} />}
            <strong>{estado === 'lendo' ? 'Lendo as faturas…' : 'Escolher os arquivos das faturas'}</strong>
            <small>Pode escolher vários de uma vez: cada fatura vai para o seu mês. PDF (Nubank e parecidos) ou CSV do app do banco. Os arquivos são lidos aqui no aparelho, não vão para nenhum servidor.</small>
          </label>
        ) : (
          <>
            {docs.some((d) => d.itens.some((x) => x.parcela && x.parcela.k < x.parcela.n)) && (
              <button type="button" className={`toggle-row ${prever ? 'on' : ''}`} onClick={() => setPrever(!prever)}>
                <span className="mcheck">{prever && <Check size={14} strokeWidth={3.5} />}</span>
                <span>Prever as próximas parcelas nas faturas seguintes <small className="muted">(trocadas pelas reais quando a fatura daquele mês for importada)</small></span>
              </button>
            )}
            <div className="imp-docs">
              {docs.map((d) => {
                const sel = d.itens.filter((x) => x.incluir);
                const soma = d.itens.reduce((a, x) => a + x.valor, 0);
                const confere = d.totalLancado != null && Math.abs(d.totalLancado - soma) < 0.02;
                const open = aberto === d.id;
                const dup = docs.filter((x) => sameFatura(x.fatura, d.fatura)).length > 1;
                return (
                  <section key={d.id} className={`imp-doc ${open ? 'open' : ''} ${dup ? 'dup' : ''}`}>
                    <header>
                      <div className="imp-doc-mes">
                        <button className="icon-btn sm" onClick={() => moverDoc(d.id, -1)} aria-label="Mês anterior"><ChevronLeft size={16} /></button>
                        <strong>{faturaLabel(d.fatura, true)}</strong>
                        <button className="icon-btn sm" onClick={() => moverDoc(d.id, 1)} aria-label="Próximo mês"><ChevronRight size={16} /></button>
                      </div>
                      <span className="imp-doc-info">
                        <small className="muted">{d.nome}</small>
                        <small>{sel.length} de {d.itens.length} · <b className="num">{fmtBRL(sel.reduce((a, x) => a + x.valor, 0))}</b>{d.totalLancado != null && <span className={confere ? 'ok' : 'warn'}>{confere ? ' · ✓ confere' : ` · fatura diz ${fmtBRL(d.totalLancado)}`}</span>}</small>
                        {d.antecipados?.length > 0 && (
                          <small className="imp-pag">💸 Pago antecipado <b className="num">{fmtBRL(d.antecipados.reduce((a, x) => a + x.valor, 0))}</b>{d.totalPagar != null && <> · no vencimento <b className="num">{fmtBRL(d.totalPagar)}</b></>}</small>
                        )}
                        {dup && <small className="warn">Outro arquivo está no mesmo mês</small>}
                      </span>
                      <button className="btn btn-ghost btn-sm" onClick={() => setAberto(open ? null : d.id)}>{open ? 'Fechar' : 'Revisar'}</button>
                      <button className="icon-btn sm" onClick={() => tirarDoc(d.id)} aria-label={`Tirar ${d.nome}`} title="Tirar este arquivo"><Trash2 size={15} /></button>
                    </header>
                    {open && (
                      <ul className="imp-list">
                        {d.itens.map((x, i) => (
                          <li key={i} className={x.incluir ? '' : 'off'}>
                            <input type="checkbox" className="cbx" checked={x.incluir} onChange={() => setItem(d.id, i, { incluir: !x.incluir })} aria-label={`Incluir ${x.desc}`} />
                            <span className="imp-desc">
                              <input className="imp-name" value={x.nome} placeholder={x.desc} onChange={(e) => setItem(d.id, i, { nome: e.target.value })} aria-label={`Nome para ${x.desc}`} title="Dê um nome para esta compra (ex.: Sofá)" />
                              <small>{x.nome ? `${x.desc} · ` : ''}{fmtDataCurta(x.data)}{x.parcela ? ` · parcela ${x.parcela.k}/${x.parcela.n}` : ''}{x.estorno ? ' · estorno/desconto' : ''}</small>
                            </span>
                            <select className="input input-sm imp-sel" value={x.categoria} onChange={(e) => setItem(d.id, i, { categoria: e.target.value }, { chave: chaveDesc(x.desc), de: x.categoria })} aria-label={`Categoria de ${x.desc}`}>
                              {opcoes.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
                            </select>
                            <strong className={`num imp-val ${x.valor < 0 ? 'pos' : ''}`}>{fmtBRL(x.valor)}</strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
            <p className="table-hint">Toque no nome para renomear (ex.: “Sofá”). Ao trocar a categoria de uma loja, as compras da mesma loja acompanham. Nomes e categorias ficam guardados para as próximas faturas e continuam editáveis depois.</p>
          </>
        )}
        {erro && <div className="alert alert-error">{erro}</div>}
      </div>
    </Sheet>
  );
}

// ---------- Pagamento antecipado da fatura (registrado à mão) ----------
export function PagamentoSheet({ card, fatura, pagamento, onClose, onSave, onDelete }) {
  const [valor, setValor] = useState(pagamento ? fmtNum(pagamento.valor) : '');
  const [data, setData] = useState(pagamento?.data || todayISO());
  const [erro, setErro] = useState('');
  const f = pagamento?.fatura || fatura;
  const save = () => {
    const n = parseUserMoney(valor);
    if (!(n > 0)) return setErro('Informe o valor pago.');
    onSave({ ...(pagamento || {}), id: pagamento?.id || uid(), cartao: card.id, tipo: 'pagamento', fatura: f, data, valor: n, titulo: 'Pagamento antecipado' });
  };
  return (
    <Sheet open onClose={onClose} title={pagamento ? 'Editar pagamento' : 'Pagamento antecipado'} subtitle={`💳 ${card.nome} · fatura de ${faturaLabel(f, true)}`}
      footer={<>
        {pagamento && <button className="btn btn-danger-soft mr-auto" onClick={() => onDelete(pagamento)}><Trash2 size={16} /> Excluir</button>}
        <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={save}>Salvar</button>
      </>}>
      <div className="form">
        <p className="pay-info">O que você pagou antes do vencimento entra na planilha no dia do pagamento; no vencimento entra só o que faltar.</p>
        <Field label="Valor pago">
          <div className="input-affix input-lg"><span className="affix">R$</span><input className="input num" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => { setValor(e.target.value); setErro(''); }} data-autofocus /></div>
        </Field>
        <Field label="Data do pagamento"><input className="input" type="date" value={data} onChange={(e) => setData(e.target.value || todayISO())} /></Field>
        {erro && <div className="alert alert-error">{erro}</div>}
      </div>
    </Sheet>
  );
}
