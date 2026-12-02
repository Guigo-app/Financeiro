import { useMemo, useRef, useState } from 'react';
import { Plus, MapPin, Clock, Repeat, Link as LinkIcon, Pencil, Trash2, Copy, Crown, ImagePlus, X, ChevronLeft, ChevronRight, ArrowLeft, Users, Lock, ExternalLink, CalendarDays, LoaderCircle } from 'lucide-react';
import { useApp } from '../lib/store';
import { supabase } from '../lib/supabase';
import {
  MESES_LONGOS, DIAS_SEMANA, todayISO, isoFromDate, dateFromISO, daysInMonth, eventsByDay, fmtDataLonga, relDia, isoToBR,
  descreverRepeticao, compressImage, uid, sameUser, addDays,
} from '../lib/utils';
import { Sheet, Field, Segmented, Stepper, ColorSwatches, EmojiPicker, Empty, UserChips, Avatar } from '../components/ui';
import { useToast, useConfirm } from '../lib/hooks';

const listKey = (owner, nome) => `${owner}::${nome}`.toLowerCase();
const evListKey = (ev) => listKey(ev.owner, ev.categoria || 'Geral');

const emptyEvent = (categoria, date) => ({
  id: '', icon: '📅', color: '#3B82F6', nome: '', anotacao: '', url: '',
  startDate: date || todayISO(), startTime: '', endDate: '', endTime: '',
  repeatType: 'nenhum', repeatDays: [], repeatEndType: 'nenhum', repeatEndDate: '',
  categoria: categoria || 'Geral', isShared: false, sharedWith: [], lugar: '', imagens: [],
});

export default function Eventos() {
  const { allEvents, allLists, data, isDesktop } = useApp();
  const now = new Date();
  const [mode, setModeState] = useState(() => localStorage.getItem('fin_ev_mode') || 'mes');
  const setMode = (m) => { setModeState(m); localStorage.setItem('fin_ev_mode', m); setOpenList(null); };
  const [y, setY] = useState(now.getFullYear());
  const [m, setM] = useState(now.getMonth());
  const [selDay, setSelDay] = useState(todayISO());
  const [hidden, setHiddenState] = useState(() => { try { return JSON.parse(localStorage.getItem('fin_ev_hidden') || '[]'); } catch { return []; } });
  const setHidden = (h) => { setHiddenState(h); localStorage.setItem('fin_ev_hidden', JSON.stringify(h)); };
  const [openList, setOpenList] = useState(null); // listKey | 'all'
  const [form, setForm] = useState(null); // evento sendo editado
  const [viewing, setViewing] = useState(null); // { ev, occStart }
  const [listSheet, setListSheet] = useState(null); // {} | { list }

  const visibleEvents = useMemo(() => allEvents.filter((ev) => !hidden.includes(evListKey(ev))), [allEvents, hidden]);
  const monthStart = new Date(y, m, 1);
  const monthEnd = new Date(y, m, daysInMonth(y, m));
  const scoped = openList && openList !== 'all' ? allEvents.filter((ev) => evListKey(ev) === openList) : (mode === 'listas' ? allEvents : visibleEvents);
  const byDay = useMemo(() => eventsByDay(scoped, monthStart, monthEnd), [scoped, y, m]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = (d) => {
    let nm = m + d, ny = y;
    if (nm < 0) { nm = 11; ny--; } else if (nm > 11) { nm = 0; ny++; }
    setM(nm); setY(ny);
    if (mode === 'mes') setSelDay(isoFromDate(new Date(ny, nm, 1)));
  };
  const goToday = () => { setY(now.getFullYear()); setM(now.getMonth()); setSelDay(todayISO()); };

  const touch = useRef(null);
  const swipe = {
    onTouchStart: (e) => { touch.current = e.touches[0].clientX; },
    onTouchEnd: (e) => {
      if (touch.current === null) return;
      const dx = e.changedTouches[0].clientX - touch.current;
      if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1);
      touch.current = null;
    },
  };

  const defaultList = () => {
    if (openList && openList !== 'all') {
      const l = allLists.find((x) => listKey(x.owner, x.originalName) === openList && x.mine);
      if (l) return l.nome;
    }
    return data.categorias_eventos[0]?.nome || 'Geral';
  };
  const newEvent = (date) => setForm(emptyEvent(defaultList(), date || (mode === 'mes' ? selDay : todayISO())));
  const openEv = (ev, occStart) => setViewing({ ev, occStart });

  const listOfEv = (ev) => allLists.find((l) => listKey(l.owner, l.originalName) === evListKey(ev));
  const myLists = allLists.filter((l) => l.mine);
  const sharedLists = allLists.filter((l) => !l.mine);

  // ---------- Renderizações ----------
  const renderAgenda = (from, to, emptyText) => {
    const days = [];
    for (let d = new Date(from); d <= to; d = addDays(d, 1)) {
      const k = isoFromDate(d);
      if (byDay[k]?.length) days.push(k);
    }
    if (!days.length) return <Empty icon="🗓️" title="Nada por aqui" text={emptyText} action={<button className="btn btn-primary" onClick={() => newEvent()}><Plus size={16} /> Novo evento</button>} />;
    const t = todayISO();
    return (
      <div className="agenda">
        {days.map((k) => (
          <section key={k} className={`ag-day ${k < t ? 'past' : ''} ${k === t ? 'today' : ''}`}>
            <header>
              <span className="ag-num">{dateFromISO(k).getDate()}</span>
              <span className="ag-label"><strong>{relDia(k) || DIAS_SEMANA[dateFromISO(k).getDay()]}</strong><small>{fmtDataLonga(k)}</small></span>
            </header>
            <div className="ag-items">{byDay[k].map(({ ev, occStart, occEnd }) => <EventRow key={ev.id + occStart} ev={ev} occStart={occStart} occEnd={occEnd} day={k} list={listOfEv(ev)} onClick={() => openEv(ev, occStart)} />)}</div>
          </section>
        ))}
      </div>
    );
  };

  const renderMonth = () => {
    const first = monthStart.getDay();
    const total = daysInMonth(y, m);
    const t = todayISO();
    const maxChips = 3;
    return (
      <div className="cal-wrap">
        <div className="cal" {...swipe}>
          {DIAS_SEMANA.map((d) => <div key={d} className="cal-dow">{isDesktop ? d : d[0]}</div>)}
          {Array.from({ length: first }).map((_, i) => <div key={`e${i}`} className="cal-cell blank" />)}
          {Array.from({ length: total }).map((_, i) => {
            const k = isoFromDate(new Date(y, m, i + 1));
            const evs = byDay[k] || [];
            return (
              <button key={k} className={`cal-cell ${k === t ? 'today' : ''} ${k === selDay ? 'sel' : ''} ${k < t ? 'past' : ''}`}
                onClick={() => setSelDay(k)} onDoubleClick={() => newEvent(k)} aria-label={`${fmtDataLonga(k)}, ${evs.length} evento(s)`}>
                <span className="cal-num">{i + 1}</span>
                <span className="cal-evs">
                  {evs.slice(0, maxChips).map(({ ev, occStart }) => (
                    <span key={ev.id + occStart} className={`cal-chip ${occStart !== k ? 'cont' : ''}`} style={{ '--c': ev.color || 'var(--brand)' }}>
                      <span className="cal-chip-ico">{ev.icon}</span><span className="cal-chip-name">{ev.nome}</span>
                    </span>
                  ))}
                  {evs.length > maxChips && <span className="cal-more">+{evs.length - maxChips}</span>}
                </span>
              </button>
            );
          })}
        </div>
        <aside className="day-panel">
          <header>
            <div><strong>{relDia(selDay) || DIAS_SEMANA[dateFromISO(selDay).getDay()]}</strong><span>{fmtDataLonga(selDay)}</span></div>
            <button className="btn btn-primary btn-sm" onClick={() => newEvent(selDay)}><Plus size={15} /> Evento</button>
          </header>
          {(byDay[selDay] || []).length === 0
            ? <p className="muted small day-empty">Nenhum evento neste dia.{isDesktop ? ' Dê dois cliques num dia para criar.' : ''}</p>
            : (byDay[selDay] || []).map(({ ev, occStart, occEnd }) => <EventRow key={ev.id + occStart} ev={ev} occStart={occStart} occEnd={occEnd} day={selDay} list={listOfEv(ev)} onClick={() => openEv(ev, occStart)} />)}
        </aside>
      </div>
    );
  };

  const filterChips = allLists.length > 1 && mode !== 'listas' && (
    <div className="chip-scroll">
      {allLists.map((l) => {
        const k = listKey(l.owner, l.originalName);
        const on = !hidden.includes(k);
        return (
          <button key={k} className={`chip chip-list ${on ? 'on' : 'off'}`} style={{ '--c': l.color || 'var(--brand)' }} onClick={() => setHidden(on ? [...hidden, k] : hidden.filter((x) => x !== k))} title={on ? 'Ocultar esta lista' : 'Mostrar esta lista'}>
            <span>{l.icon || '📁'}</span>{l.nome}{!l.mine && <Users size={12} />}
          </button>
        );
      })}
    </div>
  );

  const currentList = openList && openList !== 'all' ? allLists.find((l) => listKey(l.owner, l.originalName) === openList) : null;

  return (
    <div className="page">
      <div className="toolbar">
        {openList ? (
          <>
            <button className="icon-btn icon-btn-outline" onClick={() => setOpenList(null)} aria-label="Voltar"><ArrowLeft size={18} /></button>
            <div className="toolbar-title">
              <h2><span className="emoji-inline">{currentList?.icon || '🌟'}</span> {currentList?.nome || 'Todos os eventos'}</h2>
              {currentList && !currentList.mine && <span className="muted small">de {currentList.owner}</span>}
            </div>
          </>
        ) : (
          <Segmented value={mode} onChange={setMode} options={[{ value: 'mes', label: 'Mês' }, { value: 'agenda', label: 'Agenda' }, { value: 'listas', label: 'Listas' }]} />
        )}
        {(mode !== 'listas' || openList) && <Stepper wide label={`${MESES_LONGOS[m]} ${y}`} onPrev={() => step(-1)} onNext={() => step(1)} onLabelClick={goToday} />}
        <div className="toolbar-end">
          {currentList?.mine && <button className="icon-btn icon-btn-outline" onClick={() => setListSheet({ list: currentList })} aria-label="Editar lista"><Pencil size={16} /></button>}
          {mode === 'listas' && !openList && <button className="btn btn-ghost" onClick={() => setListSheet({})}><Plus size={16} /> Lista</button>}
          <button className="btn btn-primary hide-sm" onClick={() => newEvent()}><Plus size={16} /> Evento</button>
        </div>
      </div>

      {filterChips}

      {openList ? (
        renderAgenda(monthStart, monthEnd, `Nenhum evento em ${MESES_LONGOS[m].toLowerCase()} nesta lista.`)
      ) : mode === 'mes' ? renderMonth() : mode === 'agenda' ? (
        <div {...swipe}>{renderAgenda(monthStart, monthEnd, `Nenhum evento em ${MESES_LONGOS[m].toLowerCase()}.`)}</div>
      ) : (
        <ListsGrid myLists={myLists} sharedLists={sharedLists} allEvents={allEvents} onOpen={setOpenList} onNew={() => setListSheet({})} />
      )}

      <button className="fab show-sm" onClick={() => newEvent()} aria-label="Novo evento"><Plus size={26} /></button>

      {form && <EventForm initial={form} onClose={() => setForm(null)} />}
      {viewing && <EventView ev={viewing.ev} occStart={viewing.occStart} list={listOfEv(viewing.ev)} onClose={() => setViewing(null)}
        onEdit={() => { setForm(viewing.ev); setViewing(null); }}
        onDuplicate={() => { setForm({ ...viewing.ev, id: '', nome: `${viewing.ev.nome} (cópia)` }); setViewing(null); }} />}
      {listSheet && <ListSheet list={listSheet.list} onClose={() => setListSheet(null)} onDeleted={() => { setListSheet(null); setOpenList(null); }} />}
    </div>
  );
}

function EventRow({ ev, occStart, occEnd, day, list, onClick }) {
  const multi = occStart !== occEnd;
  return (
    <button className="ev-row" style={{ '--c': ev.color || 'var(--brand)' }} onClick={onClick}>
      <span className="ev-ico">{ev.icon}</span>
      <span className="ev-text">
        <strong>{ev.nome}</strong>
        <small>
          {ev.startTime && day === occStart ? <><Clock size={12} /> {ev.startTime}{ev.endTime && !multi ? `–${ev.endTime}` : ''}</> : multi ? `Dia ${Math.round((dateFromISO(day) - dateFromISO(occStart)) / 86400000) + 1} de ${Math.round((dateFromISO(occEnd) - dateFromISO(occStart)) / 86400000) + 1}` : 'Dia todo'}
          {ev.lugar && <> · <MapPin size={12} /> {ev.lugar}</>}
        </small>
      </span>
      <span className="ev-meta">
        {ev.repeatType && ev.repeatType !== 'nenhum' && <Repeat size={14} className="muted" />}
        {!ev.mine && <Avatar name={ev.ownerName} username={ev.owner} size={20} />}
        {list && <span className="ev-list">{list.icon}</span>}
      </span>
    </button>
  );
}

function ListsGrid({ myLists, sharedLists, allEvents, onOpen, onNew }) {
  const t = todayISO();
  const count = (k) => {
    const evs = k === 'all' ? allEvents : allEvents.filter((ev) => evListKey(ev) === k);
    const from = dateFromISO(t);
    const map = eventsByDay(evs, from, addDays(from, 30));
    return new Set(Object.values(map).flat().map((x) => x.ev.id + x.occStart)).size;
  };
  const card = (k, l) => {
    const n = count(k);
    return (
      <button key={k} className="list-card" style={{ '--c': l?.color || 'var(--brand)' }} onClick={() => onOpen(k)}>
        <span className="list-emoji">{l?.icon || '🌟'}</span>
        <strong>{l?.nome || 'Todos os eventos'}</strong>
        <small>{n ? `${n} nos próximos 30 dias` : 'Nada nos próximos 30 dias'}</small>
        {l && (l.mine ? (l.sharedWith?.length ? <span className="list-tag"><Users size={12} /> {l.sharedWith.length}</span> : <span className="list-tag"><Lock size={12} /></span>)
          : <span className="list-tag"><Crown size={12} /> {l.owner}</span>)}
      </button>
    );
  };
  return (
    <>
      <div className="list-grid">
        {card('all')}
        {myLists.map((l) => card(listKey(l.owner, l.originalName), l))}
        <button className="list-card list-new" onClick={onNew}><Plus size={22} /><strong>Nova lista</strong><small>Ex: Viagens, Aniversários</small></button>
      </div>
      {sharedLists.length > 0 && (
        <>
          <h3 className="section-h">Compartilhadas com você</h3>
          <div className="list-grid">{sharedLists.map((l) => card(listKey(l.owner, l.originalName), l))}</div>
        </>
      )}
    </>
  );
}

function EventForm({ initial, onClose }) {
  const { data, update, appUsers, loggedUser } = useApp();
  const toast = useToast();
  const [ev, setEv] = useState(() => ({ ...emptyEvent(), ...initial }));
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const set = (patch) => { setEv((e) => ({ ...e, ...patch })); setError(''); };
  const list = data.categorias_eventos.find((c) => c.nome === ev.categoria);
  const inSharedList = !!list?.sharedWith?.length;
  const others = appUsers.filter((u) => !sameUser(u.username, loggedUser));

  const onFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setUploading(true);
    try {
      const imgs = await Promise.all(files.map((f) => compressImage(f)));
      setEv((x) => ({ ...x, imagens: [...(x.imagens || []), ...imgs] }));
    } catch { toast('Não consegui ler uma das imagens.', { type: 'error' }); }
    setUploading(false);
  };

  const save = () => {
    if (!ev.nome.trim()) return setError('Dê um nome ao evento.');
    if (!ev.startDate) return setError('Escolha a data de início.');
    if (ev.endDate && ev.endDate < ev.startDate) return setError('A data de fim é antes do início.');
    if (ev.repeatType === 'dias' && !ev.repeatDays.length) return setError('Escolha ao menos um dia da semana para repetir.');
    const out = { ...ev, nome: ev.nome.trim(), id: ev.id || uid(), owner: loggedUser };
    delete out.mine; delete out.ownerName;
    if (inSharedList) { out.isShared = false; out.sharedWith = []; }
    if (!out.isShared) out.sharedWith = [];
    update('eventos', (prev) => (ev.id ? prev.map((x) => (x.id === ev.id ? out : x)) : [...prev, out]));
    toast(ev.id ? 'Evento atualizado.' : 'Evento criado! 🎉');
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={ev.id ? 'Editar evento' : 'Novo evento'} subtitle="Agenda" size="lg"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save} disabled={uploading}>Salvar</button></>}>
      <div className="form">
        <div className="ident-row">
          <EmojiPicker value={ev.icon} onChange={(icon) => set({ icon })} color={ev.color} />
          <Field label="Nome" className="grow"><input className="input" placeholder="Ex: Aniversário da Ana" value={ev.nome} onChange={(e) => set({ nome: e.target.value })} /></Field>
        </div>
        <Field label="Cor"><ColorSwatches value={ev.color} onChange={(color) => set({ color })} /></Field>
        <div className="grid-2">
          <Field label="Lista">
            <select className="input" value={ev.categoria} onChange={(e) => set({ categoria: e.target.value })}>
              {data.categorias_eventos.map((c) => <option key={c.id} value={c.nome}>{c.icon} {c.nome}{c.sharedWith?.length ? ' · compartilhada' : ''}</option>)}
            </select>
          </Field>
          <Field label="Local (opcional)"><input className="input" placeholder="Endereço ou nome do lugar" value={ev.lugar} onChange={(e) => set({ lugar: e.target.value })} /></Field>
        </div>
        <div className="grid-2">
          <Field label="Início"><input className="input" type="date" value={ev.startDate} onChange={(e) => set({ startDate: e.target.value })} /></Field>
          <Field label="Horário (opcional)"><input className="input" type="time" value={ev.startTime} onChange={(e) => set({ startTime: e.target.value })} /></Field>
          <Field label="Fim (opcional)"><input className="input" type="date" min={ev.startDate} value={ev.endDate} onChange={(e) => set({ endDate: e.target.value })} /></Field>
          <Field label="Até (opcional)"><input className="input" type="time" value={ev.endTime} onChange={(e) => set({ endTime: e.target.value })} /></Field>
        </div>
        <Field label="Repetir">
          <div className="chip-wrap">
            {[['nenhum', 'Não repete'], ['semanal', 'Semanal'], ['dias', 'Dias da semana'], ['mensal', 'Mensal'], ['anual', 'Anual']].map(([v, l]) => (
              <button type="button" key={v} className={`chip ${ev.repeatType === v ? 'on' : ''}`} onClick={() => set({ repeatType: v })}>{l}</button>
            ))}
          </div>
        </Field>
        {ev.repeatType === 'dias' && (
          <div className="weekdays">
            {DIAS_SEMANA.map((d, i) => (
              <button type="button" key={d} className={ev.repeatDays.includes(i) ? 'on' : ''} onClick={() => set({ repeatDays: ev.repeatDays.includes(i) ? ev.repeatDays.filter((x) => x !== i) : [...ev.repeatDays, i] })}>{d}</button>
            ))}
          </div>
        )}
        {ev.repeatType !== 'nenhum' && (
          <div className="grid-2">
            <Field label="Termina">
              <select className="input" value={ev.repeatEndType} onChange={(e) => set({ repeatEndType: e.target.value })}>
                <option value="nenhum">Nunca</option><option value="data">Em uma data</option>
              </select>
            </Field>
            {ev.repeatEndType === 'data' && <Field label="Data final"><input className="input" type="date" min={ev.startDate} value={ev.repeatEndDate} onChange={(e) => set({ repeatEndDate: e.target.value })} /></Field>}
          </div>
        )}
        {inSharedList ? (
          <p className="info-line"><Users size={15} /> A lista "{list.nome}" já é compartilhada — quem tem acesso a ela verá este evento.</p>
        ) : (
          <Field label="Quem pode ver">
            <div className="chip-wrap">
              <button type="button" className={`chip ${!ev.isShared ? 'on' : ''}`} onClick={() => set({ isShared: false })}><Lock size={14} /> Só eu</button>
              <button type="button" className={`chip ${ev.isShared ? 'on' : ''}`} onClick={() => set({ isShared: true })}><Users size={14} /> Convidar pessoas</button>
            </div>
            {ev.isShared && <div className="mt-8"><UserChips users={others} selected={ev.sharedWith} onToggle={(u) => set({ sharedWith: ev.sharedWith.includes(u) ? ev.sharedWith.filter((x) => x !== u) : [...ev.sharedWith, u] })} /></div>}
          </Field>
        )}
        <Field label="Anotações"><textarea className="input" rows={3} placeholder="Detalhes, o que levar…" value={ev.anotacao} onChange={(e) => set({ anotacao: e.target.value })} /></Field>
        <Field label="Link"><input className="input" type="url" placeholder="https://…" value={ev.url} onChange={(e) => set({ url: e.target.value })} /></Field>
        <Field label="Imagens">
          <div className="img-strip">
            {(ev.imagens || []).map((img, i) => (
              <div key={i} className="img-thumb"><img src={img} alt="" /><button type="button" onClick={() => set({ imagens: ev.imagens.filter((_, j) => j !== i) })} aria-label="Remover imagem"><X size={14} /></button></div>
            ))}
            <label className="img-add">{uploading ? <LoaderCircle size={20} className="spin" /> : <ImagePlus size={20} />}<span>Adicionar</span><input type="file" accept="image/*" multiple hidden onChange={onFiles} /></label>
          </div>
        </Field>
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    </Sheet>
  );
}

function EventView({ ev, occStart, list, onClose, onEdit, onDuplicate }) {
  const { update, loggedUser, eventRsvps, setEventRsvps, appUsers, fullName } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [lightbox, setLightbox] = useState(null);
  const mine = sameUser(ev.owner, loggedUser);
  const myRsvp = eventRsvps.find((r) => r.event_id === ev.id && sameUser(r.username, loggedUser))?.status;
  const guests = Array.from(new Set([...(list?.sharedWith || []), ...(ev.sharedWith || [])])).filter((g) => !sameUser(g, ev.owner));
  const rep = descreverRepeticao(ev);

  const rsvp = async (status) => {
    const row = { event_id: ev.id, username: loggedUser, status };
    setEventRsvps((prev) => [...prev.filter((r) => !(r.event_id === ev.id && sameUser(r.username, loggedUser))), row]);
    const { error } = await supabase.from('app_rsvps').upsert(row, { onConflict: 'event_id, username' });
    if (error) toast('Não consegui salvar sua resposta.', { type: 'error' });
  };
  const del = async () => {
    const ok = await confirm({ title: `Excluir "${ev.nome}"?`, message: rep ? 'Todas as repetições deste evento serão excluídas.' : 'Essa ação não pode ser desfeita.', danger: true, confirmLabel: 'Excluir' });
    if (!ok) return;
    let removed;
    update('eventos', (prev) => { removed = prev.find((x) => x.id === ev.id); return prev.filter((x) => x.id !== ev.id); });
    onClose();
    toast('Evento excluído.', { action: { label: 'Desfazer', onClick: () => removed && update('eventos', (prev) => [...prev, removed]) } });
  };
  const fmtWhen = () => {
    const d = occStart || ev.startDate;
    let s = fmtDataLonga(d);
    if (ev.startTime) s += ` · ${ev.startTime}`;
    if (ev.endDate && ev.endDate !== ev.startDate) {
      const span = Math.round((dateFromISO(ev.endDate) - dateFromISO(ev.startDate)) / 86400000);
      s += ` até ${fmtDataLonga(isoFromDate(addDays(dateFromISO(d), span)))}`;
    }
    if (ev.endTime) s += ` ${ev.endDate && ev.endDate !== ev.startDate ? '' : 'até '}${ev.endTime}`;
    return s;
  };

  return (
    <Sheet open onClose={onClose} title={ev.nome} subtitle={list ? `${list.icon} ${list.nome}` : 'Evento'} size="md"
      icon={<span className="sheet-emoji" style={{ '--c': ev.color }}>{ev.icon}</span>}
      footer={mine ? <>
        <button className="btn btn-danger-soft mr-auto" onClick={del}><Trash2 size={16} /> Excluir</button>
        <button className="btn btn-ghost" onClick={onDuplicate}><Copy size={16} /> Duplicar</button>
        <button className="btn btn-primary" onClick={onEdit}><Pencil size={16} /> Editar</button>
      </> : null}>
      {!mine && <div className="invite-banner"><Crown size={15} /> Convite de <strong>{ev.ownerName || ev.owner}</strong></div>}
      <ul className="detail-list">
        <li><CalendarDays size={18} /><span>{fmtWhen()}{rep && <small><Repeat size={12} /> {rep}{ev.repeatEndType === 'data' && ev.repeatEndDate ? ` até ${isoToBR(ev.repeatEndDate)}` : ''}</small>}</span></li>
        {ev.lugar && <li><MapPin size={18} /><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.lugar)}`} target="_blank" rel="noreferrer">{ev.lugar} <ExternalLink size={12} /></a></li>}
        {ev.url && <li><LinkIcon size={18} /><a href={ev.url} target="_blank" rel="noreferrer" className="break">{ev.url}</a></li>}
      </ul>
      {ev.anotacao && <p className="note-box">{ev.anotacao}</p>}
      {ev.imagens?.length > 0 && (
        <div className="img-strip">{ev.imagens.map((img, i) => <button key={i} className="img-thumb" onClick={() => setLightbox(i)}><img src={img} alt={`Imagem ${i + 1}`} /></button>)}</div>
      )}
      {!mine && (
        <div className="rsvp">
          <span className="field-label">Você vai?</span>
          <div className="rsvp-btns">
            <button className={`btn ${myRsvp === 'confirmado' ? 'btn-yes' : 'btn-ghost'}`} onClick={() => rsvp('confirmado')}>✅ Vou</button>
            <button className={`btn ${myRsvp === 'negado' ? 'btn-no' : 'btn-ghost'}`} onClick={() => rsvp('negado')}>❌ Não vou</button>
          </div>
        </div>
      )}
      {(guests.length > 0 || !mine) && (
        <div className="guests">
          <span className="field-label">Participantes</span>
          <ul>
            <li><Avatar name={fullName(ev.owner)} username={ev.owner} size={28} /><span>{mine ? 'Você' : ev.ownerName || ev.owner}</span><small><Crown size={12} /> organizador</small></li>
            {guests.map((g) => {
              const st = eventRsvps.find((r) => r.event_id === ev.id && sameUser(r.username, g))?.status;
              const name = sameUser(g, loggedUser) ? 'Você' : appUsers.find((u) => sameUser(u.username, g))?.name || g;
              return <li key={g}><Avatar name={fullName(g)} username={g} size={28} /><span>{name}</span><small className={st === 'confirmado' ? 'pos' : st === 'negado' ? 'neg' : 'muted'}>{st === 'confirmado' ? 'vai' : st === 'negado' ? 'não vai' : 'aguardando'}</small></li>;
            })}
          </ul>
        </div>
      )}
      {lightbox !== null && (
        <div className="lightbox" onClick={() => setLightbox(null)}>
          <button className="lb-close" aria-label="Fechar"><X size={22} /></button>
          {ev.imagens.length > 1 && <button className="lb-nav l" onClick={(e) => { e.stopPropagation(); setLightbox((lightbox - 1 + ev.imagens.length) % ev.imagens.length); }} aria-label="Anterior"><ChevronLeft size={26} /></button>}
          <img src={ev.imagens[lightbox]} alt="" onClick={(e) => e.stopPropagation()} />
          {ev.imagens.length > 1 && <button className="lb-nav r" onClick={(e) => { e.stopPropagation(); setLightbox((lightbox + 1) % ev.imagens.length); }} aria-label="Próxima"><ChevronRight size={26} /></button>}
          {ev.imagens.length > 1 && <span className="lb-count">{lightbox + 1} / {ev.imagens.length}</span>}
        </div>
      )}
    </Sheet>
  );
}

function ListSheet({ list, onClose, onDeleted }) {
  const { data, updateMany, appUsers, loggedUser } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [nome, setNome] = useState(list?.nome || '');
  const [icon, setIcon] = useState(list?.icon || '📁');
  const [color, setColor] = useState(list?.color || '#3B82F6');
  const [shared, setShared] = useState(list?.sharedWith || []);
  const [error, setError] = useState('');
  const others = appUsers.filter((u) => !sameUser(u.username, loggedUser));

  const save = () => {
    const n = nome.trim();
    if (!n) return setError('Dê um nome à lista.');
    if (data.categorias_eventos.some((c) => c.nome.toLowerCase() === n.toLowerCase() && c.id !== list?.id)) return setError('Já existe uma lista com esse nome.');
    updateMany((prev) => {
      if (!list) return { categorias_eventos: [...prev.categorias_eventos, { id: uid(), nome: n, sharedWith: shared, icon, color }] };
      return {
        categorias_eventos: prev.categorias_eventos.map((c) => (c.id === list.id ? { ...c, nome: n, sharedWith: shared, icon, color } : c)),
        eventos: list.nome !== n ? prev.eventos.map((ev) => (ev.categoria === list.nome ? { ...ev, categoria: n } : ev)) : prev.eventos,
      };
    });
    toast(list ? 'Lista atualizada.' : `Lista "${n}" criada.`);
    onClose();
  };
  const del = async () => {
    const fallback = data.categorias_eventos.find((c) => c.id !== list.id)?.nome || 'Geral';
    if (!(await confirm({ title: `Excluir "${list.nome}"?`, message: `Os eventos desta lista vão para "${fallback}".`, danger: true, confirmLabel: 'Excluir' }))) return;
    updateMany((prev) => {
      const rest = prev.categorias_eventos.filter((c) => c.id !== list.id);
      return {
        categorias_eventos: rest.length ? rest : [{ id: 'default', nome: 'Geral', sharedWith: [], icon: '📁', color: '#3B82F6' }],
        eventos: prev.eventos.map((ev) => (ev.categoria === list.nome ? { ...ev, categoria: fallback } : ev)),
      };
    });
    toast('Lista excluída.');
    onDeleted();
  };

  return (
    <Sheet open onClose={onClose} title={list ? 'Editar lista' : 'Nova lista'} subtitle="Agenda"
      footer={<>
        {list && data.categorias_eventos.length > 1 && <button className="btn btn-danger-soft mr-auto" onClick={del}><Trash2 size={16} /> Excluir</button>}
        <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={save}>Salvar</button>
      </>}>
      <div className="form">
        <div className="ident-row">
          <EmojiPicker value={icon} onChange={setIcon} color={color} />
          <Field label="Nome" className="grow" error={error}><input className="input" placeholder="Ex: Viagens, Aniversários" value={nome} onChange={(e) => { setNome(e.target.value); setError(''); }} /></Field>
        </div>
        <Field label="Cor"><ColorSwatches value={color} onChange={setColor} /></Field>
        <Field label="Compartilhar com" hint="Essas pessoas verão todos os eventos desta lista.">
          <UserChips users={others} selected={shared} onToggle={(u) => setShared((s) => (s.includes(u) ? s.filter((x) => x !== u) : [...s, u]))} />
        </Field>
      </div>
    </Sheet>
  );
}
