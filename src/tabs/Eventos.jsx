import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Images, Paperclip, FileText, Download, Plus, MapPin, Clock, Repeat, Link as LinkIcon, Pencil, Trash2, Copy, Crown, ImagePlus, X, ChevronLeft, ChevronRight, ArrowLeft, Users, Lock, ExternalLink, CalendarDays, LoaderCircle, FolderPlus, Eye, UserRound } from 'lucide-react';
import { useApp } from '../lib/store';
import { attachInfo, fmtSize, openAttachment, downloadAttachment, blobUrlFor, readAsDataURL } from '../lib/attachments';
import {
  MESES_LONGOS, DIAS_SEMANA, todayISO, isoFromDate, dateFromISO, daysInMonth, eventsByDay, fmtDataLonga, relDia, isoToBR,
  descreverRepeticao, compressImage, uid, sameUser, addDays, occurrences,
} from '../lib/utils';
import { Sheet, Field, Segmented, Stepper, ColorSwatches, EmojiPicker, Empty, UserChips, Avatar, AvatarStack, Icone } from '../components/ui';
import { isImagemIcone } from '../lib/emojis';

const icoTxt = (v) => (isImagemIcone(v) ? '' : v || '');
import { useToast, useConfirm } from '../lib/hooks';

const listKey = (owner, nome) => `${owner}::${nome}`.toLowerCase();
const evListKey = (ev) => listKey(ev.owner, ev.categoria || 'Geral');

const emptyEvent = (categoria, date) => ({
  id: '', icon: '📅', color: '#3B82F6', nome: '', anotacao: '', url: '',
  startDate: date || todayISO(), startTime: '', endDate: '', endTime: '',
  repeatType: 'nenhum', repeatDays: [], repeatEndType: 'nenhum', repeatEndDate: '',
  categoria: categoria || 'Geral', isShared: false, sharedWith: [], lugar: '', imagens: [],
});

const weekStart = (iso) => { const d = dateFromISO(iso); return addDays(d, -d.getDay()); };
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const pad2 = (n) => String(n).padStart(2, '0');

export default function Eventos() {
  const { allEvents, allLists, data, isDesktop, loggedUser } = useApp();
  const now = new Date();
  // Calendário (Mês | Agenda) e Listas
  const [mode, setModeState] = useState(() => { const s = localStorage.getItem('fin_ev_mode'); return s === 'agenda' || s === 'listas' ? s : 'mes'; });
  const setMode = (m) => { setModeState(m); localStorage.setItem('fin_ev_mode', m); setOpenList(null); setSpecial(null); };
  const [y, setY] = useState(now.getFullYear());
  const [m, setM] = useState(now.getMonth());
  const [selDay, setSelDayRaw] = useState(todayISO());
  const setDay = (iso) => { setSelDayRaw(iso); const d = dateFromISO(iso); setY(d.getFullYear()); setM(d.getMonth()); };
  const [hidden, setHiddenState] = useState(() => { try { return JSON.parse(localStorage.getItem('fin_ev_hidden') || '[]'); } catch { return []; } });
  const setHidden = (h) => { setHiddenState(h); localStorage.setItem('fin_ev_hidden', JSON.stringify(h)); };
  const [openList, setOpenList] = useState(null);
  const [special, setSpecial] = useState(null); // 'busca' | 'fotos'
  const [form, setForm] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [dayPop, setDayPop] = useState(null); // celular: eventos do dia tocado num popup
  const [formBack, setFormBack] = useState(null); // evento aberto antes de editar: volta para ele ao cancelar
  const [listSheet, setListSheet] = useState(null);

  const visibleEvents = useMemo(() => allEvents.filter((ev) => !hidden.includes(evListKey(ev))), [allEvents, hidden]);
  const monthStart = new Date(y, m, 1);
  const monthEnd = new Date(y, m, daysInMonth(y, m));
  const wStart = weekStart(selDay);
  const wEnd = addDays(wStart, 6);
  const isCal = mode === 'mes' || mode === 'agenda';
  const timeMode = !openList && (mode === 'dia' || mode === 'semana');
  const rangeFrom = timeMode ? wStart : monthStart;
  const rangeTo = timeMode ? wEnd : monthEnd;
  const scoped = openList && openList !== 'all' ? allEvents.filter((ev) => evListKey(ev) === openList) : (mode === 'listas' ? allEvents : visibleEvents);
  const fromT = rangeFrom.getTime();
  const toT = rangeTo.getTime();
  const byDay = eventsByDay(scoped, new Date(fromT), new Date(toT));

  const step = (d) => {
    if (timeMode) { setDay(isoFromDate(addDays(dateFromISO(selDay), d * (mode === 'semana' ? 7 : 1)))); return; }
    let nm = m + d, ny = y;
    if (nm < 0) { nm = 11; ny--; } else if (nm > 11) { nm = 0; ny++; }
    setM(nm); setY(ny);
    if (mode === 'mes') setSelDayRaw(isoFromDate(new Date(ny, nm, 1)));
  };
  const goToday = () => setDay(todayISO());

  const touch = useRef(null);
  const swipe = {
    onTouchStart: (e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; },
    onTouchEnd: (e) => {
      if (!touch.current) return;
      const dx = e.changedTouches[0].clientX - touch.current.x;
      const dy = e.changedTouches[0].clientY - touch.current.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
      touch.current = null;
    },
  };

  const defaultList = () => {
    if (openList && openList !== 'all') {
      const l = allLists.find((x) => listKey(x.owner, x.originalName) === openList && x.canEdit);
      if (l) return l;
    }
    const l0 = data.categorias_eventos[0];
    return { owner: loggedUser, originalName: l0?.nome || 'Geral', nome: l0?.nome || 'Geral', color: l0?.color };
  };
  const nextHour = () => `${pad2(Math.min(23, new Date().getHours() + 1))}:00`;
  // novo evento: abre direto o formulário completo
  const quickAdd = (date, time) => {
    setFormBack(null);
    const d = date || (mode === 'agenda' || mode === 'listas' ? todayISO() : selDay);
    const t = time ?? (timeMode ? nextHour() : '');
    const dl = defaultList();
    const color = dl.color || '#3B82F6';
    setForm({ ...emptyEvent(dl.originalName, d), owner: dl.owner, color, startTime: t, endTime: t ? `${pad2(Math.min(23, Number(t.slice(0, 2)) + 1))}:${t.slice(3, 5)}` : '' });
  };
  const openEv = (ev, occStart) => setViewing({ ev, occStart });

  const listOfEv = (ev) => allLists.find((l) => listKey(l.owner, l.originalName) === evListKey(ev));
  const myLists = allLists.filter((l) => l.mine && !l.coletiva);
  const coletivas = allLists.filter((l) => l.coletiva);
  const sharedLists = allLists.filter((l) => !l.mine && !l.coletiva);

  const stepLabel = () => {
    if (openList || mode === 'mes' || mode === 'agenda') return isDesktop ? `${MESES_LONGOS[m]} ${y}` : `${MESES_LONGOS[m].slice(0, 3)}/${String(y).slice(2)}`;
    if (mode === 'dia') {
      const d = dateFromISO(selDay);
      return `${relDia(selDay) ? relDia(selDay) + ', ' : `${DIAS_SEMANA[d.getDay()].toLowerCase()}, `}${d.getDate()} ${MESES_CURTOS[d.getMonth()]}`;
    }
    const a = wStart, b = wEnd;
    return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${MESES_CURTOS[b.getMonth()]} ${b.getFullYear()}` : `${a.getDate()} ${MESES_CURTOS[a.getMonth()]} – ${b.getDate()} ${MESES_CURTOS[b.getMonth()]}`;
  };

  // Calendário no computador: ocupa só a altura da tela (sem rolar), com o dia ao lado
  useEffect(() => {
    if (mode !== 'mes' || openList || special) return;
    const fit = () => {
      const el = document.querySelector('.cal-wrap');
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      el.style.setProperty('--cal-h', `${Math.max(460, window.innerHeight - top - 20)}px`);
    };
    const id = requestAnimationFrame(fit);
    window.addEventListener('resize', fit);
    return () => { cancelAnimationFrame(id); window.removeEventListener('resize', fit); };
  });

  // ---------- Renderizações ----------
  const renderAgenda = (from, to, emptyText) => {
    // evento de vários dias aparece uma vez só (no primeiro dia), com início e fim
    const vistos = new Set();
    const porDia = {};
    const days = [];
    for (let d = new Date(from); d <= to; d = addDays(d, 1)) {
      const k = isoFromDate(d);
      const itens = (byDay[k] || []).filter((x) => { const id = x.ev.id + x.occStart; if (vistos.has(id)) return false; vistos.add(id); return true; });
      if (itens.length) { porDia[k] = itens; days.push(k); }
    }
    if (!days.length) return <Empty icon="🗓️" title="Nada por aqui" text={emptyText} action={<button className="btn btn-primary" onClick={() => quickAdd()}><Plus size={16} /> Novo evento</button>} />;
    const t = todayISO();
    return (
      <div className="agenda">
        {days.map((k) => (
          <section key={k} className={`ag-day ${k < t ? 'past' : ''} ${k === t ? 'today' : ''}`}>
            <header>
              <span className="ag-num">{dateFromISO(k).getDate()}</span>
              <span className="ag-label"><strong>{relDia(k) || DIAS_SEMANA[dateFromISO(k).getDay()]}</strong><small>{fmtDataLonga(k)}</small></span>
            </header>
            <div className="ag-items">{porDia[k].map(({ ev, occStart, occEnd }) => <EventRow key={ev.id + occStart} ev={ev} occStart={occStart} occEnd={occEnd} day={k} list={listOfEv(ev)} periodo onClick={() => openEv(ev, occStart)} />)}</div>
          </section>
        ))}
      </div>
    );
  };

  const renderMonth = () => {
    const first = monthStart.getDay();
    const total = daysInMonth(y, m);
    const t = todayISO();
    return (
      <div className="cal-wrap">
        {isDesktop && <h2 className="cal-title">{['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'][m]} <span>{y}</span></h2>}
        <div className="cal" {...swipe}>
          {DIAS_SEMANA.map((d) => <div key={d} className="cal-dow">{isDesktop ? d : d[0]}</div>)}
          {Array.from({ length: first }).map((_, i) => <div key={`e${i}`} className="cal-cell blank" />)}
          {Array.from({ length: total }).map((_, i) => {
            const k = isoFromDate(new Date(y, m, i + 1));
            const evs = byDay[k] || [];
            return (
              <button key={k} className={`cal-cell ${k === t ? 'today' : ''} ${k === selDay ? 'sel' : ''} ${k < t ? 'past' : ''}`}
                onClick={() => { setSelDayRaw(k); if (!isDesktop) setDayPop(k); }} onDoubleClick={() => quickAdd(k, '')} aria-label={`${fmtDataLonga(k)}, ${evs.length} evento(s)`}>
                <span className="cal-num">{i + 1}</span>
                <span className="cal-evs">
                  {evs.slice(0, isDesktop ? 8 : 3).map(({ ev, occStart }) => (
                    <span key={ev.id + occStart} className={`cal-chip ${occStart !== k ? 'cont' : ''}`} style={{ '--c': ev.color || 'var(--brand)' }}>
                      <span className="cal-chip-ico"><Icone v={ev.icon} /></span><span className="cal-chip-name">{ev.startTime && occStart === k ? `${ev.startTime} ` : ''}{ev.nome}</span>
                    </span>
                  ))}
                  {evs.length > (isDesktop ? 8 : 3) && <span className="cal-more">+{evs.length - (isDesktop ? 8 : 3)}</span>}
                </span>
              </button>
            );
          })}
        </div>
        <aside className="day-panel hide-sm">
          <header>
            <div><strong>{relDia(selDay) || DIAS_SEMANA[dateFromISO(selDay).getDay()]}</strong><span>{fmtDataLonga(selDay)}</span></div>
          </header>
          {(byDay[selDay] || []).length === 0
            ? <p className="muted small day-empty">Nenhum evento neste dia.{isDesktop ? ' Dê dois cliques num dia para criar.' : ''}</p>
            : (byDay[selDay] || []).map(({ ev, occStart, occEnd }) => <EventRow key={ev.id + occStart} ev={ev} occStart={occStart} occEnd={occEnd} day={selDay} list={listOfEv(ev)} onClick={() => openEv(ev, occStart)} />)}
        </aside>
      </div>
    );
  };

  const filterChips = allLists.length > 1 && mode !== 'listas' && !openList && (
    <div className="chip-scroll">
      {allLists.map((l) => {
        const k = listKey(l.owner, l.originalName);
        const on = !hidden.includes(k);
        return (
          <button key={k} className={`chip chip-list ${on ? 'on' : 'off'}`} style={{ '--c': l.color || 'var(--brand)' }} onClick={() => setHidden(on ? [...hidden, k] : hidden.filter((x) => x !== k))} title={on ? 'Ocultar esta lista' : 'Mostrar esta lista'}>
            <span><Icone v={l.icon || '📁'} /></span>{l.nome}{!l.mine && <Users size={12} />}
          </button>
        );
      })}
    </div>
  );

  const currentList = openList && openList !== 'all' ? allLists.find((l) => listKey(l.owner, l.originalName) === openList) : null;
  const weekDays = Array.from({ length: 7 }, (_, i) => isoFromDate(addDays(wStart, i)));

  return (
    <div className="page">
      <div className="toolbar ev-toolbar">
        {special ? (
          <>
            <button className="icon-btn icon-btn-outline" onClick={() => setSpecial(null)} aria-label="Voltar"><ArrowLeft size={18} /></button>
            <div className="toolbar-title"><h2>{special === 'busca' ? 'Buscar eventos' : 'Fotos dos eventos'}</h2></div>
          </>
        ) : openList ? (
          <>
            <button className="icon-btn icon-btn-outline" onClick={() => setOpenList(null)} aria-label="Voltar"><ArrowLeft size={18} /></button>
            <div className="toolbar-title">
              <h2><span className="emoji-inline"><Icone v={currentList?.icon || '🌟'} /></span> {currentList?.nome || 'Todos os eventos'}</h2>
              {currentList && !currentList.mine && <span className="muted small">de {currentList.owner}</span>}
            </div>
          </>
        ) : (
          <Segmented value={isCal ? 'cal' : mode} onChange={(v) => setMode(v === 'cal' ? (localStorage.getItem('fin_ev_cal') === 'agenda' ? 'agenda' : 'mes') : v)} options={[
            { value: 'cal', label: 'Calendário' }, { value: 'listas', label: 'Listas' },
          ]} />
        )}
        {!special && (mode !== 'listas' || openList) && <>
          {isCal && !openList && (
            <Segmented value={mode} onChange={(v) => { localStorage.setItem('fin_ev_cal', v); setMode(v); }} options={[
              { value: 'mes', label: 'Mês' }, { value: 'agenda', label: 'Agenda' },
            ]} />
          )}
          <div className="bar-nav">
            <Stepper wide label={stepLabel()} onPrev={() => step(-1)} onNext={() => step(1)} onLabelClick={goToday} />
            <button className="btn btn-ghost bar-today" onClick={goToday}>Hoje</button>
          </div>
        </>}
        <div className="toolbar-end">
          {!special && <>
            <button className="icon-btn icon-btn-outline" onClick={() => setSpecial('busca')} title="Buscar eventos" aria-label="Buscar eventos"><Search size={17} /></button>
            <button className="icon-btn icon-btn-outline" onClick={() => setSpecial('fotos')} title="Fotos e arquivos dos eventos" aria-label="Mídias dos eventos"><Images size={17} /></button>
          </>}
          {currentList?.mine && <button className="icon-btn icon-btn-outline" onClick={() => setListSheet({ list: currentList })} aria-label="Editar lista" title="Editar lista"><Pencil size={16} /></button>}
          {mode === 'listas' && !openList && <button className="icon-btn icon-btn-outline" onClick={() => setListSheet({})} title="Nova lista" aria-label="Nova lista"><FolderPlus size={17} /></button>}
          <button className="btn btn-primary hide-sm" onClick={() => quickAdd()} title="Novo evento"><Plus size={16} /><span className="bar-lbl">Evento</span></button>
        </div>
      </div>

      {!special && filterChips}

      {special === 'busca' ? (
        <SearchView events={allEvents} listOfEv={listOfEv} onOpen={openEv} />
      ) : special === 'fotos' ? (
        <PhotosView events={allEvents} onOpen={openEv} />
      ) : openList ? (
        renderAgenda(monthStart, monthEnd, `Nenhum evento em ${MESES_LONGOS[m].toLowerCase()} nesta lista.`)
      ) : mode === 'dia' ? (
        <>
          <div className="week-strip">
            {weekDays.map((k) => {
              const d = dateFromISO(k);
              return (
                <button key={k} className={`ws-day ${k === selDay ? 'on' : ''} ${k === todayISO() ? 'today' : ''}`} onClick={() => setDay(k)}>
                  <small>{DIAS_SEMANA[d.getDay()][0]}</small><strong>{d.getDate()}</strong>
                  <span className="ws-dots">{(byDay[k] || []).slice(0, 3).map(({ ev, occStart }) => <i key={ev.id + occStart} style={{ background: ev.color }} />)}</span>
                </button>
              );
            })}
          </div>
          <TimeGrid days={[selDay]} byDay={byDay} onSlot={(d, t) => quickAdd(d, t)} onOpen={openEv} swipe={swipe} />
        </>
      ) : mode === 'semana' ? (
        <TimeGrid days={weekDays} byDay={byDay} onSlot={(d, t) => quickAdd(d, t)} onOpen={openEv} onDayClick={(k) => { setDay(k); setMode('dia'); }} swipe={swipe} />
      ) : mode === 'mes' ? renderMonth() : mode === 'agenda' ? (
        <div {...swipe}>{renderAgenda(monthStart, monthEnd, `Nenhum evento em ${MESES_LONGOS[m].toLowerCase()}.`)}</div>
      ) : (
        <ListsGrid myLists={myLists} coletivas={coletivas} sharedLists={sharedLists} allEvents={allEvents} onOpen={setOpenList} onNew={() => setListSheet({})} />
      )}

      <button className="fab show-sm" onClick={() => quickAdd()} aria-label="Novo evento"><Plus size={26} /></button>

      {dayPop && (
        <Sheet open onClose={() => setDayPop(null)} title={relDia(dayPop) || DIAS_SEMANA[dateFromISO(dayPop).getDay()]} subtitle={fmtDataLonga(dayPop)} size="sm">
          {(byDay[dayPop] || []).length === 0
            ? <p className="muted small day-empty">Nenhum evento neste dia.</p>
            : <div className="ag-items">{(byDay[dayPop] || []).map(({ ev, occStart, occEnd }) => <EventRow key={ev.id + occStart} ev={ev} occStart={occStart} occEnd={occEnd} day={dayPop} list={listOfEv(ev)} onClick={() => { setDayPop(null); openEv(ev, occStart); }} />)}</div>}
        </Sheet>
      )}
      {form && <EventForm initial={form} onClose={(saved) => { setForm(null); if (saved !== true && formBack) setViewing(formBack); setFormBack(null); }} />}
      {viewing && <EventView ev={viewing.ev} occStart={viewing.occStart} list={listOfEv(viewing.ev)} onClose={() => setViewing(null)}
        onEdit={() => { setFormBack(viewing); setForm(viewing.ev); setViewing(null); }}
        onDuplicate={() => { setFormBack(viewing); setForm({ ...viewing.ev, id: '', nome: `${viewing.ev.nome} (cópia)` }); setViewing(null); }} />}
      {listSheet && <ListSheet list={listSheet.list} onClose={() => setListSheet(null)} onDeleted={() => { setListSheet(null); setOpenList(null); }} />}
    </div>
  );
}

// ---------- Grade de horários (Dia / Semana), estilo Google Agenda ----------
const HOUR_PX = 52;
const toMin = (t) => { if (!t) return null; const [h, mm] = t.split(':').map(Number); return h * 60 + (mm || 0); };

function layoutDay(items) {
  // posiciona eventos que se sobrepõem lado a lado
  const evs = items.map((x) => {
    const s = toMin(x.ev.startTime);
    let e = toMin(x.ev.endTime);
    if (e === null || e <= s) e = s + 60;
    return { ...x, s, e: Math.min(e, 24 * 60) };
  }).sort((a, b) => a.s - b.s || b.e - a.e);
  const out = [];
  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = [];
    cluster.forEach((it) => {
      let c = cols.findIndex((end) => end <= it.s);
      if (c === -1) { c = cols.length; cols.push(it.e); } else cols[c] = it.e;
      it.col = c;
    });
    cluster.forEach((it) => out.push({ ...it, cols: cols.length }));
    cluster = [];
  };
  evs.forEach((it) => {
    if (it.s >= clusterEnd && cluster.length) flush();
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.e);
  });
  if (cluster.length) flush();
  return out;
}

function TimeGrid({ days, byDay, onSlot, onOpen, onDayClick, swipe }) {
  const scrollRef = useRef(null);
  const [nowMin, setNowMin] = useState(() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); });
  useEffect(() => {
    const el = scrollRef.current;
    // começa no primeiro evento do dia (ou uma hora e meia antes de agora)
    const starts = days.flatMap((k) => (byDay[k] || []).filter((x) => x.ev.startTime).map((x) => toMin(x.ev.startTime) / 60));
    const target = Math.min(new Date().getHours() - 1.5, ...(starts.length ? [Math.min(...starts) - 0.5] : [7]));
    if (el) el.scrollTop = Math.max(0, Math.min(target, 18)) * HOUR_PX;
    const t = setInterval(() => { const d = new Date(); setNowMin(d.getHours() * 60 + d.getMinutes()); }, 60000);
    return () => clearInterval(t);
  }, [days.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = todayISO();
  const single = days.length === 1;
  const allDay = days.map((k) => (byDay[k] || []).filter((x) => !x.ev.startTime || x.occStart !== x.occEnd));
  const hasAllDay = allDay.some((a) => a.length);

  const slotClick = (e, k) => {
    if (e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const min = Math.max(0, Math.min(23 * 60 + 30, Math.floor(((e.clientY - rect.top) / HOUR_PX) * 2) * 30));
    onSlot(k, `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`);
  };

  return (
    <div className={`tg ${single ? 'tg-single' : ''}`} style={{ '--n': days.length }}>
      {!single && (
        <div className="tg-head">
          <span />
          {days.map((k) => {
            const d = dateFromISO(k);
            return (
              <button key={k} className={`tg-dayhead ${k === t ? 'today' : ''}`} onClick={() => onDayClick?.(k)}>
                <small>{DIAS_SEMANA[d.getDay()]}</small><strong>{d.getDate()}</strong>
              </button>
            );
          })}
        </div>
      )}
      {hasAllDay && (
        <div className="tg-allday">
          <span className="tg-gutter-label">dia todo</span>
          {allDay.map((list, i) => (
            <div key={days[i]} className="tg-allday-col">
              {list.map(({ ev, occStart }) => (
                <button key={ev.id + occStart} className="tg-chip" style={{ '--c': ev.color || 'var(--brand)' }} onClick={() => onOpen(ev, occStart)}><Icone v={ev.icon} /> {ev.nome}</button>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="tg-scroll" ref={scrollRef} {...swipe}>
        <div className="tg-body" style={{ height: HOUR_PX * 24 }}>
          <div className="tg-gutter">
            {Array.from({ length: 24 }, (_, h) => <span key={h} style={{ top: h * HOUR_PX }}>{h === 0 ? '' : `${pad2(h)}:00`}</span>)}
          </div>
          {days.map((k) => {
            const timed = layoutDay((byDay[k] || []).filter((x) => x.ev.startTime && x.occStart === x.occEnd));
            return (
              <div key={k} className={`tg-col ${k === t ? 'today' : ''}`} onClick={(e) => slotClick(e, k)} title="Clique num horário para criar um evento">
                {timed.map((x) => {
                  const h = Math.max(22, ((x.e - x.s) / 60) * HOUR_PX - 2);
                  return (
                    <button key={x.ev.id + x.occStart} className={`tg-ev ${h < 40 ? 'short' : ''}`} style={{ '--c': x.ev.color || 'var(--brand)', top: (x.s / 60) * HOUR_PX, height: h, left: `calc(${(x.col / x.cols) * 100}% + 2px)`, width: `calc(${100 / x.cols}% - 4px)` }}
                      onClick={(e) => { e.stopPropagation(); onOpen(x.ev, x.occStart); }}>
                      <strong><Icone v={x.ev.icon} /> {x.ev.nome}{x.ev.imagens?.length > 0 && <Paperclip size={11} className="tg-cam" />}</strong>
                      <small>{x.ev.startTime}{x.ev.endTime ? `–${x.ev.endTime}` : ''}{x.ev.lugar ? ` · ${x.ev.lugar}` : ''}</small>
                    </button>
                  );
                })}
                {k === t && <span className="tg-now" style={{ top: (nowMin / 60) * HOUR_PX }} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ---------- Criação rápida (título + horário), com "Mais opções" para o formulário completo ----------
function EventRow({ ev, occStart, occEnd, day, list, onClick, showDate, periodo }) {
  const { fullName } = useApp();
  const multi = occStart !== occEnd;
  const curta = (iso) => { const d = dateFromISO(iso); return `${d.getDate()} ${MESES_CURTOS[d.getMonth()].toLowerCase()}`; };
  // quem participa: os marcados no evento, ou quem tem acesso (evento/agenda compartilhados)
  const pessoas = (ev.participantes?.length ? ev.participantes
    : (ev.sharedWith?.length || list?.sharedWith?.length) ? [ev.owner || list?.owner, ...(ev.sharedWith || []), ...(list?.sharedWith || [])] : [])
    .filter((u, i, a) => u && a.findIndex((x) => sameUser(x, u)) === i);
  return (
    <button className="ev-row" style={{ '--c': ev.color || 'var(--brand)' }} onClick={onClick}>
      <span className="ev-ico"><Icone v={ev.icon} /></span>
      <span className="ev-text">
        <strong>{ev.nome}</strong>
        <small>
          {showDate && <>{relDia(day) || fmtDataCurtaEv(day)} · </>}
          {multi && periodo ? <>{curta(occStart)} → {curta(occEnd)}{ev.startTime ? ` · ${ev.startTime}` : ''}</> : ev.startTime && day === occStart ? <><Clock size={12} /> {ev.startTime}{ev.endTime && !multi ? `–${ev.endTime}` : ''}</> : multi ? `Dia ${Math.round((dateFromISO(day) - dateFromISO(occStart)) / 86400000) + 1} de ${Math.round((dateFromISO(occEnd) - dateFromISO(occStart)) / 86400000) + 1}` : 'Dia todo'}
          {ev.lugar && <> · <MapPin size={12} /> {ev.lugar}</>}
        </small>
      </span>
      <span className="ev-meta">
        {ev.repeatType && ev.repeatType !== 'nenhum' && <Repeat size={14} className="muted" />}
        {pessoas.length > 0 ? <AvatarStack users={pessoas.map((u) => ({ username: u, name: fullName(u) }))} size={22} max={3} /> : !ev.mine && <Avatar name={ev.ownerName} username={ev.owner} size={20} />}
        {list && <span className="ev-list"><Icone v={list.icon} /></span>}
        {ev.imagens?.length > 0 && (() => {
          const atts = ev.imagens.map(attachInfo);
          const img = atts.find((a) => a.isImage);
          return <span className="ev-thumb">{img ? <img src={img.src} alt="" loading="lazy" /> : <span className="ev-thumb-file"><FileText size={18} /><small>{atts[0].ext}</small></span>}{atts.length > 1 && <b>+{atts.length - 1}</b>}</span>;
        })()}
      </span>
    </button>
  );
}

function ListsGrid({ myLists, coletivas, sharedLists, allEvents, onOpen, onNew }) {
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
      <button key={k} className={`list-card ${l ? '' : 'list-all'}`} style={{ '--c': l?.color || 'var(--brand)' }} onClick={() => onOpen(k)}>
        <span className="list-emoji"><Icone v={l?.icon || '🌟'} /></span>
        <strong>{l?.nome || 'Todos os eventos'}</strong>
        <small>{n ? `${n} nos próximos 30 dias` : 'Nada nos próximos 30 dias'}</small>
        {l && (l.coletiva ? <span className="list-tag"><Users size={12} /> {(l.sharedWith?.length || 0) + 1}</span>
          : l.mine ? (l.sharedWith?.length ? <span className="list-tag"><Eye size={12} /> {l.sharedWith.length}</span> : <span className="list-tag"><Lock size={12} /></span>)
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
      {coletivas.length > 0 && (
        <>
          <h3 className="section-h">Agendas coletivas <small className="muted">· todos os participantes são donos</small></h3>
          <div className="list-grid">{coletivas.map((l) => card(listKey(l.owner, l.originalName), l))}</div>
        </>
      )}
      {sharedLists.length > 0 && (
        <>
          <h3 className="section-h">Compartilhadas com você <small className="muted">· só quem criou edita</small></h3>
          <div className="list-grid">{sharedLists.map((l) => card(listKey(l.owner, l.originalName), l))}</div>
        </>
      )}
    </>
  );
}

function EventForm({ initial, onClose }) {
  const { appUsers, loggedUser, allLists, updateEventosDe } = useApp();
  const toast = useToast();
  const [ev, setEv] = useState(() => ({ ...emptyEvent(), ...initial }));
  const origOwner = initial.owner || loggedUser;
  const deOutro = !!initial.id && !sameUser(origOwner, loggedUser); // editando evento da agenda de outra pessoa
  // agendas onde dá para pôr o evento: as minhas e as coletivas (no evento de outra pessoa, só as dela)
  const destinos = allLists.filter((l) => (deOutro ? sameUser(l.owner, origOwner) && l.canEdit : l.canEdit));
  if (deOutro && !destinos.some((l) => l.originalName === ev.categoria)) destinos.unshift({ owner: origOwner, originalName: initial.categoria, nome: initial.categoria, icon: '📁' });
  const [dest, setDest] = useState(() => `${origOwner}::${initial.categoria || destinos[0]?.originalName || 'Geral'}`);
  const [destOwner, destNome] = dest.split('::');
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const set = (patch) => { setEv((e) => ({ ...e, ...patch })); setError(''); };
  const list = allLists.find((l) => sameUser(l.owner, destOwner) && l.originalName === destNome);
  const inSharedList = !!list?.sharedWith?.length;
  const others = appUsers.filter((u) => !sameUser(u.username, loggedUser));

  const onFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setUploading(true);
    const added = [];
    for (const f of files) {
      try {
        const viewable = /^image\/(png|jpe?g|gif|webp|bmp|avif)$/i.test(f.type);
        if (viewable) { added.push(await compressImage(f)); continue; }
        if (f.size > 5 * 1024 * 1024) { toast(`"${f.name}" passa de 5 MB e não foi anexado.`, { type: 'error' }); continue; }
        added.push({ name: f.name, type: f.type || 'application/octet-stream', data: await readAsDataURL(f) });
      } catch { toast(`Não consegui ler "${f.name}".`, { type: 'error' }); }
    }
    setEv((x) => ({ ...x, imagens: [...(x.imagens || []), ...added] }));
    setUploading(false);
  };

  const save = async () => {
    if (!ev.nome.trim()) return setError('Dê um nome ao evento.');
    if (!ev.startDate) return setError('Escolha a data de início.');
    if (ev.endDate && ev.endDate < ev.startDate) return setError('A data de fim é antes do início.');
    if (ev.repeatType === 'dias' && !ev.repeatDays.length) return setError('Escolha ao menos um dia da semana para repetir.');
    const out = { ...ev, nome: ev.nome.trim(), id: ev.id || uid(), owner: destOwner, categoria: destNome };
    delete out.mine; delete out.ownerName; delete out.canEdit;
    if (inSharedList) { out.isShared = false; out.sharedWith = []; }
    if (!out.isShared) out.sharedWith = [];
    if (!list?.coletiva || !out.participantes?.length) delete out.participantes;
    let ok = true;
    if (ev.id && !sameUser(origOwner, destOwner)) {
      // mudou de agenda (ex.: da minha para uma coletiva de outra pessoa): sai de uma e entra na outra
      ok = (await updateEventosDe(destOwner, (prev) => [...prev.filter((x) => x.id !== out.id), out])) !== false;
      if (ok) ok = (await updateEventosDe(origOwner, (prev) => prev.filter((x) => x.id !== out.id))) !== false;
    } else {
      ok = (await updateEventosDe(destOwner, (prev) => (prev.some((x) => x.id === out.id) ? prev.map((x) => (x.id === out.id ? out : x)) : [...prev, out]))) !== false;
    }
    if (!ok) return setError('Não consegui salvar na agenda agora. Verifique a conexão e tente de novo.');
    toast(ev.id ? 'Evento atualizado.' : 'Evento criado! 🎉');
    onClose(true);
  };

  return (
    <Sheet open onClose={onClose} title={ev.id ? 'Editar evento' : 'Novo evento'} subtitle="Agenda" size="lg"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save} disabled={uploading}>Salvar</button></>}>
      <div className="form">
        <div className="ident-row">
          <EmojiPicker value={ev.icon} onChange={(icon) => set({ icon })} color={ev.color} allowImage />
          <Field label="Nome" className="grow"><input className="input" placeholder="Ex: Aniversário da Ana" value={ev.nome} onChange={(e) => set({ nome: e.target.value })} /></Field>
        </div>
        <Field label="Cor"><ColorSwatches value={ev.color} onChange={(color) => set({ color })} /></Field>
        <div className="grid-2">
          <Field label="Lista">
            <select className="input" value={dest} onChange={(e) => { setDest(e.target.value); setError(''); }}>
              {destinos.map((c) => <option key={`${c.owner}::${c.originalName}`} value={`${c.owner}::${c.originalName}`}>{icoTxt(c.icon)} {c.nome}{c.coletiva ? ' · coletiva' : c.sharedWith?.length ? ' · compartilhada' : ''}{!c.mine && c.owner ? ` (de ${c.owner})` : ''}</option>)}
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
        {list?.coletiva && (() => {
          // todos da agenda veem o evento; aqui se marca quem vai (pode ser só você)
          const membros = [list.owner, ...(list.sharedWith || []), loggedUser].filter((u, i, a) => a.findIndex((x) => sameUser(x, u)) === i);
          const users = appUsers.filter((u) => membros.some((m) => sameUser(m, u.username))).map((u) => ({ ...u, you: false }));
          const alguns = !!ev.participantes?.length;
          const sel = ev.participantes || [];
          return (
            <Field label="Quem participa" hint={alguns ? 'Todos da agenda veem o evento; só as pessoas marcadas aparecem como participantes.' : 'Todos da agenda participam.'}>
              <div className="chip-wrap">
                <button type="button" className={`chip ${!alguns ? 'on' : ''}`} onClick={() => set({ participantes: [] })}><Users size={14} /> Todos da agenda</button>
                <button type="button" className={`chip ${alguns ? 'on' : ''}`} onClick={() => set({ participantes: [loggedUser] })}><UserRound size={14} /> Só algumas pessoas</button>
              </div>
              {alguns && <div className="mt-8"><UserChips users={users} selected={sel} onToggle={(u) => { const nx = sel.some((x) => sameUser(x, u)) ? sel.filter((x) => !sameUser(x, u)) : [...sel, u]; set({ participantes: nx }); }} /></div>}
            </Field>
          );
        })()}
        {inSharedList ? (
          <p className="info-line"><Users size={15} /> {list.coletiva ? `"${list.nome}" é uma agenda coletiva: todos os participantes veem e podem editar este evento.` : `A lista "${list.nome}" já é compartilhada — quem tem acesso a ela verá este evento.`}</p>
        ) : (
          <Field label="Quem pode ver">
            <div className="chip-wrap">
              <button type="button" className={`chip ${!ev.isShared ? 'on' : ''}`} onClick={() => set({ isShared: false })}><Lock size={14} /> Só eu</button>
              <button type="button" className={`chip ${ev.isShared ? 'on' : ''}`} onClick={() => set({ isShared: true })}><Users size={14} /> Incluir pessoas</button>
            </div>
            {ev.isShared && <span className="field-hint">Quem for incluído passa a ter o evento na própria agenda e também pode editá-lo.</span>}
            {ev.isShared && <div className="mt-8"><UserChips users={others} selected={ev.sharedWith} onToggle={(u) => set({ sharedWith: ev.sharedWith.includes(u) ? ev.sharedWith.filter((x) => x !== u) : [...ev.sharedWith, u] })} /></div>}
          </Field>
        )}
        <Field label="Anotações"><textarea className="input" rows={3} placeholder="Detalhes, o que levar…" value={ev.anotacao} onChange={(e) => set({ anotacao: e.target.value })} /></Field>
        <Field label="Link"><input className="input" type="url" placeholder="https://…" value={ev.url} onChange={(e) => set({ url: e.target.value })} /></Field>
        <Field label="Fotos e arquivos" hint="Imagens, PDF, Word, Excel… (até 5 MB por arquivo)">
          <div className="img-strip">
            {(ev.imagens || []).map((raw, i) => {
              const a = attachInfo(raw, i);
              return (
                <div key={i} className="img-thumb" title={a.name}>
                  {a.isImage ? <img src={a.src} alt="" /> : <span className="file-thumb"><FileText size={22} /><small>{a.ext}</small><em>{a.name}</em></span>}
                  <button type="button" onClick={() => set({ imagens: ev.imagens.filter((_, j) => j !== i) })} aria-label={`Remover ${a.name}`}><X size={14} /></button>
                </div>
              );
            })}
            <label className="img-add">{uploading ? <LoaderCircle size={20} className="spin" /> : <ImagePlus size={20} />}<span>Adicionar</span><input type="file" accept="image/*,.heic,.heif,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip" multiple hidden onChange={onFiles} /></label>
          </div>
        </Field>
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    </Sheet>
  );
}

function EventView({ ev, occStart, list, onClose, onEdit, onDuplicate }) {
  const { loggedUser, eventRsvps, appUsers, fullName, updateEventosDe } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [lightbox, setLightbox] = useState(null);
  const atts = (ev.imagens || []).map(attachInfo);
  const imgs = atts.filter((a) => a.isImage);
  const docs = atts.filter((a) => !a.isImage);
  const mine = sameUser(ev.owner, loggedUser);
  const guests = (ev.participantes?.length ? ev.participantes : Array.from(new Set([...(list?.sharedWith || []), ...(ev.sharedWith || [])]))).filter((g) => !sameUser(g, ev.owner));
  const rep = descreverRepeticao(ev);

  const del = async () => {
    const ok = await confirm({ title: `Excluir "${ev.nome}"?`, message: rep ? 'Todas as repetições deste evento serão excluídas.' : 'Essa ação não pode ser desfeita.', danger: true, confirmLabel: 'Excluir' });
    if (!ok) return;
    let removed;
    const ok2 = await updateEventosDe(ev.owner, (prev) => { removed = prev.find((x) => x.id === ev.id); return prev.filter((x) => x.id !== ev.id); });
    onClose();
    if (ok2 === false) { toast('Não consegui excluir agora. Tente de novo.', { type: 'error' }); return; }
    toast('Evento excluído.', { action: { label: 'Desfazer', onClick: () => removed && updateEventosDe(ev.owner, (prev) => [...prev, removed]) } });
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
    <Sheet open onClose={onClose} title={ev.nome} subtitle={list ? `${icoTxt(list.icon)} ${list.nome}` : 'Evento'} size="md"
      icon={<span className="sheet-emoji" style={{ '--c': ev.color }}><Icone v={ev.icon} /></span>}
      footer={mine || ev.canEdit ? <>
        <button className="btn btn-danger-soft mr-auto" onClick={del}><Trash2 size={16} /> Excluir</button>
        <button className="btn btn-ghost" onClick={onDuplicate}><Copy size={16} /> Duplicar</button>
        <button className="btn btn-primary" onClick={onEdit}><Pencil size={16} /> Editar</button>
      </> : null}>
      <ul className="detail-list">
        <li><CalendarDays size={18} /><span>{fmtWhen()}{rep && <small><Repeat size={12} /> {rep}{ev.repeatEndType === 'data' && ev.repeatEndDate ? ` até ${isoToBR(ev.repeatEndDate)}` : ''}</small>}</span></li>
        {ev.lugar && <li><MapPin size={18} /><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.lugar)}`} target="_blank" rel="noreferrer">{ev.lugar} <ExternalLink size={12} /></a></li>}
        {ev.url && <li><LinkIcon size={18} /><a href={ev.url} target="_blank" rel="noreferrer" className="break">{ev.url}</a></li>}
      </ul>
      {ev.anotacao && <p className="note-box">{ev.anotacao}</p>}
      {atts.length > 0 && (
        <div className="ev-photos">
          {imgs.length > 0 && (
            <button className="ev-cover" onClick={() => setLightbox(atts.indexOf(imgs[0]))} aria-label="Ver fotos"><img src={imgs[0].src} alt={ev.nome} />{imgs.length > 1 && <span><Images size={14} /> {imgs.length} fotos</span>}</button>
          )}
          {imgs.length > 1 && <div className="img-strip">{imgs.slice(1).map((a) => <button key={a.src.slice(-40) + a.name} className="img-thumb" onClick={() => setLightbox(atts.indexOf(a))}><img src={a.src} alt={a.name} loading="lazy" /></button>)}</div>}
          {docs.length > 0 && <FileList files={docs} onPreview={(a) => setLightbox(atts.indexOf(a))} />}
        </div>
      )}
      {(guests.length > 0 || !mine) && (
        <div className="guests">
          <span className="field-label">Participantes</span>
          <ul>
            {(!ev.participantes?.length || ev.participantes.some((u) => sameUser(u, ev.owner))) && <li><Avatar name={fullName(ev.owner)} username={ev.owner} size={28} /><span>{mine ? 'Você' : ev.ownerName || ev.owner}</span><small><Crown size={12} /> organizador</small></li>}
            {guests.map((g) => {
              const st = eventRsvps.find((r) => r.event_id === ev.id && sameUser(r.username, g))?.status;
              const name = sameUser(g, loggedUser) ? 'Você' : appUsers.find((u) => sameUser(u.username, g))?.name || g;
              return <li key={g}><Avatar name={fullName(g)} username={g} size={28} /><span>{name}</span>{st && <small className={st === 'confirmado' ? 'pos' : 'neg'}>{st === 'confirmado' ? 'vai' : 'não vai'}</small>}</li>;
            })}
          </ul>
        </div>
      )}
      {lightbox !== null && <Lightbox items={atts.map((a) => ({ ...a, caption: `${ev.nome} · ${a.name}` }))} index={lightbox} onClose={() => setLightbox(null)} />}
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
  const [tipo, setTipo] = useState(list?.tipo || 'compartilhada');
  const [error, setError] = useState('');
  const others = appUsers.filter((u) => !sameUser(u.username, loggedUser));

  const save = () => {
    const n = nome.trim();
    if (!n) return setError('Dê um nome à lista.');
    if (data.categorias_eventos.some((c) => c.nome.toLowerCase() === n.toLowerCase() && c.id !== list?.id)) return setError('Já existe uma lista com esse nome.');
    updateMany((prev) => {
      if (!list) return { categorias_eventos: [...prev.categorias_eventos, { id: uid(), nome: n, sharedWith: shared, tipo, icon, color }] };
      return {
        categorias_eventos: prev.categorias_eventos.map((c) => (c.id === list.id ? { ...c, nome: n, sharedWith: shared, tipo, icon, color } : c)),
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
          <EmojiPicker value={icon} onChange={setIcon} color={color} allowImage />
          <Field label="Nome" className="grow" error={error}><input className="input" placeholder="Ex: Viagens, Aniversários" value={nome} onChange={(e) => { setNome(e.target.value); setError(''); }} /></Field>
        </div>
        <Field label="Cor"><ColorSwatches value={color} onChange={setColor} /></Field>
        <Field label="Pessoas">
          <UserChips users={others} selected={shared} onToggle={(u) => setShared((s) => (s.includes(u) ? s.filter((x) => x !== u) : [...s, u]))} />
        </Field>
        {shared.length > 0 && (
          <Field label="Tipo de agenda" hint={tipo === 'coletiva' ? 'Coletiva: todos são donos — qualquer participante cria, edita e exclui eventos.' : 'Compartilhada: as pessoas veem os eventos, mas só você cria e edita.'}>
            <Segmented full value={tipo} onChange={setTipo} options={[{ value: 'compartilhada', label: 'Compartilhada' }, { value: 'coletiva', label: 'Coletiva' }]} />
          </Field>
        )}
      </div>
    </Sheet>
  );
}

// ---------- Visualizador de fotos (setas, teclado e deslizar) ----------
function Lightbox({ items, index, onClose, onCaption }) {
  const [i, setI] = useState(index);
  const touch = useRef(null);
  const n = items.length;
  const go = (d) => setI((x) => (x + d + n) % n);
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'ArrowRight') setI((x) => (x + 1) % n);
      else if (e.key === 'ArrowLeft') setI((x) => (x - 1 + n) % n);
      else if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [n, onClose]);
  const it = items[i];
  return (
    <div className="lightbox" onClick={onClose}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (touch.current === null) return; const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); touch.current = null; }}>
      <button className="lb-close" aria-label="Fechar"><X size={22} /></button>
      {n > 1 && <button className="lb-nav l" onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label="Anterior"><ChevronLeft size={26} /></button>}
      {it.isImage === false ? <FileStage it={it} /> : <img src={it.src} alt={it.caption || ''} onClick={(e) => e.stopPropagation()} />}
      {n > 1 && <button className="lb-nav r" onClick={(e) => { e.stopPropagation(); go(1); }} aria-label="Próxima"><ChevronRight size={26} /></button>}
      <div className="lb-caption" onClick={(e) => e.stopPropagation()}>
        {it.caption && (onCaption ? <button onClick={() => onCaption(it)}>{it.caption} <ChevronRight size={14} /></button> : <span>{it.caption}</span>)}
        {n > 1 && <small>{i + 1} / {n}</small>}
      </div>
    </div>
  );
}

const MESES_C = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function fmtDataCurtaEv(iso) { const d = dateFromISO(iso); return `${d.getDate()} ${MESES_C[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`; }

// Data relevante de um evento: a próxima ocorrência (se repete) ou a data de início
function refDate(ev) {
  if (ev.repeatType && ev.repeatType !== 'nenhum') {
    const t = dateFromISO(todayISO());
    const occ = occurrences(ev, t, addDays(t, 400));
    if (occ.length) return isoFromDate(occ[0].start);
  }
  return ev.startDate;
}
const norm = (s) => (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function SearchView({ events, listOfEv, onOpen }) {
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const inputRef = useRef(null);
  useEffect(() => { if (window.innerWidth >= 720) inputRef.current?.focus(); }, []);
  const t = todayISO();
  const terms = norm(q).split(/\s+/).filter(Boolean);
  const results = events
    .map((ev) => ({ ev, date: refDate(ev), list: listOfEv(ev) }))
    .filter(({ ev, list }) => {
      if (filtro === 'fotos' && !ev.imagens?.length) return false;
      const hay = norm([ev.nome, ev.lugar, ev.anotacao, ev.categoria, list?.nome, ev.ownerName].join(' '));
      return terms.every((w) => hay.includes(w));
    });
  const futuros = results.filter((r) => (r.ev.endDate || r.date) >= t).sort((a, b) => a.date.localeCompare(b.date));
  const passados = results.filter((r) => (r.ev.endDate || r.date) < t).sort((a, b) => b.date.localeCompare(a.date));
  const show = filtro === 'proximos' ? { futuros, passados: [] } : filtro === 'passados' ? { futuros: [], passados } : { futuros, passados };
  const row = ({ ev, date, list }) => <EventRow key={ev.id + ev.owner} ev={ev} occStart={date} occEnd={date} day={date} list={list} showDate onClick={() => onOpen(ev, date)} />;
  return (
    <div className="search-view">
      <div className="search search-lg"><Search size={18} /><input ref={inputRef} placeholder="Nome, local, anotação ou lista…" value={q} onChange={(e) => setQ(e.target.value)} />{q && <button className="icon-btn sm" onClick={() => setQ('')} aria-label="Limpar"><X size={16} /></button>}</div>
      <div className="chip-wrap">
        {[['todos', 'Todos'], ['proximos', 'Próximos'], ['passados', 'Passados'], ['fotos', '📎 Com anexos']].map(([v, l]) => (
          <button key={v} className={`chip ${filtro === v ? 'on' : ''}`} onClick={() => setFiltro(v)}>{l}</button>
        ))}
      </div>
      {!show.futuros.length && !show.passados.length ? (
        <Empty icon="🔎" title="Nenhum evento encontrado" text={q ? `Nada com “${q}”. Tente outra palavra.` : 'Você ainda não tem eventos aqui.'} />
      ) : (
        <>
          {show.futuros.length > 0 && <><h3 className="section-h">Próximos · {show.futuros.length}</h3><div className="ag-items">{show.futuros.map(row)}</div></>}
          {show.passados.length > 0 && <><h3 className="section-h">Anteriores · {show.passados.length}</h3><div className="ag-items past-list">{show.passados.map(row)}</div></>}
        </>
      )}
    </div>
  );
}

function PhotosView({ events, onOpen }) {
  const [lb, setLb] = useState(null);
  const groups = events.filter((ev) => ev.imagens?.length).map((ev) => ({ ev, date: ev.startDate, atts: ev.imagens.map(attachInfo) })).sort((a, b) => b.date.localeCompare(a.date));
  const flat = groups.flatMap(({ ev, date, atts }) => atts.map((a) => ({ ...a, ev, date, caption: `${icoTxt(ev.icon)} ${ev.nome} · ${a.isImage ? fmtDataCurtaEv(date) : a.name}` })));
  if (!flat.length) return <Empty icon="🖼️" title="Nenhuma foto ou arquivo ainda" text="Adicione imagens ou documentos ao criar ou editar um evento — eles aparecem aqui reunidos." />;
  const nImg = flat.filter((a) => a.isImage).length;
  return (
    <div className="photos-view">
      <p className="muted small">{nImg} foto(s) · {flat.length - nImg} arquivo(s) · {groups.length} evento(s)</p>
      {groups.map(({ ev, date, atts }) => (
        <section key={ev.id + ev.owner} className="photo-group">
          <button className="photo-head" onClick={() => onOpen(ev, date)} style={{ '--c': ev.color || 'var(--brand)' }}>
            <span className="ev-ico"><Icone v={ev.icon} /></span>
            <span className="ev-text"><strong>{ev.nome}</strong><small>{fmtDataCurtaEv(date)}{ev.lugar ? ` · ${ev.lugar}` : ''}</small></span>
            <ChevronRight size={16} className="muted" />
          </button>
          {atts.some((a) => a.isImage) && (
            <div className="photo-grid">
              {atts.filter((a) => a.isImage).map((a) => {
                const my = flat.findIndex((x) => x.ev === ev && x.src === a.src);
                return <button key={my} className="photo-tile" onClick={() => setLb(my)}><img src={a.src} alt={ev.nome} loading="lazy" /></button>;
              })}
            </div>
          )}
          {atts.some((a) => !a.isImage) && <FileList files={atts.filter((a) => !a.isImage)} onPreview={(a) => setLb(flat.findIndex((x) => x.ev === ev && x.src === a.src))} />}
        </section>
      ))}
      {lb !== null && <Lightbox items={flat} index={lb} onClose={() => setLb(null)} onCaption={(it) => { setLb(null); onOpen(it.ev, it.date); }} />}
    </div>
  );
}

// Lista de documentos com Abrir / Baixar
function FileList({ files, onPreview }) {
  return (
    <ul className="file-list">
      {files.map((a, i) => (
        <li key={i}>
          <button className="file-main" onClick={() => (a.isPdf && window.innerWidth >= 720 ? onPreview(a) : openAttachment(a))}>
            <span className="file-ico"><FileText size={20} /><small>{a.ext}</small></span>
            <span className="file-text"><strong>{a.name}</strong><small>{[a.ext, fmtSize(a.size)].filter(Boolean).join(' · ')}</small></span>
          </button>
          <button className="icon-btn sm" onClick={() => openAttachment(a)} title="Abrir em nova aba" aria-label={`Abrir ${a.name}`}><ExternalLink size={16} /></button>
          <button className="icon-btn sm" onClick={() => downloadAttachment(a)} title="Baixar" aria-label={`Baixar ${a.name}`}><Download size={16} /></button>
        </li>
      ))}
    </ul>
  );
}

// Documento dentro do visualizador: PDF com prévia (desktop), demais com Abrir/Baixar
function FileStage({ it }) {
  const [url] = useState(() => (it.isPdf && window.innerWidth >= 720 ? blobUrlFor(it) : null));
  useEffect(() => () => { if (url && url.startsWith('blob:')) URL.revokeObjectURL(url); }, [url]);
  return (
    <div className="file-stage" onClick={(e) => e.stopPropagation()}>
      {url ? <iframe src={url} title={it.name} /> : (
        <div className="file-card">
          <FileText size={44} />
          <strong>{it.name}</strong>
          <small>{[it.ext, fmtSize(it.size)].filter(Boolean).join(' · ')}{it.mime.startsWith('image/') ? ' · formato que o navegador não mostra' : ''}</small>
        </div>
      )}
      <div className="file-actions">
        <button className="btn btn-on-brand" onClick={() => openAttachment(it)}><ExternalLink size={16} /> Abrir</button>
        <button className="btn btn-on-brand" onClick={() => downloadAttachment(it)}><Download size={16} /> Baixar</button>
      </div>
    </div>
  );
}
