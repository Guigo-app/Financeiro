import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import OneSignal from 'react-onesignal';
import { Camera, PanelLeftClose, PanelLeftOpen, Table2, Users, CalendarDays, ChartColumn, Cloud, CloudOff, LoaderCircle, Palette, UserRound, Bell, LogOut, RefreshCw, Check, Plus } from 'lucide-react';
import { supabase, normalizeUserData, emptyUserData, toRow, readCache, writeCache, clearCache } from './lib/supabase';
import { applyTheme, parseTheme, serializeTheme, TEMAS_APP, MODOS } from './lib/theme';
import { AppCtx } from './lib/store';
import { sameUser, todayISO, eventsByDay, dateFromISO, cropSquare } from './lib/utils';
import { FeedbackProvider, Sheet, ActionList, GuigoIcon, Avatar, Field, Segmented } from './components/ui';
import { useToast, useMediaQuery } from './lib/hooks';
import Login from './components/Login';
import Planilha from './tabs/Planilha';
import Contas from './tabs/Contas';
import Eventos from './tabs/Eventos';
const Graficos = lazy(() => import('./tabs/Graficos'));

const TABS = [
  { id: 'planilha', label: 'Lançamentos', icon: Table2, title: 'Lançamentos', sub: 'Rendas, despesas e investimentos' },
  { id: 'contas', label: 'Contas', icon: Users, title: 'Contas divididas', sub: 'Grupos e quem deve a quem' },
  { id: 'eventos', label: 'Eventos', icon: CalendarDays, title: 'Eventos', sub: 'Calendário, agenda e listas' },
  { id: 'graficos', label: 'Gráficos', icon: ChartColumn, title: 'Gráficos', sub: 'Como foi o seu ano' },
];

// Só as colunas que mudaram desde o último salvamento
function changedColumns(payload, saved) {
  const row = toRow(payload);
  const patch = {};
  Object.keys(row).forEach((k) => { if (JSON.stringify(row[k]) !== saved[k]) patch[k] = row[k]; });
  return patch;
}

// Junta os eventos do aparelho com os do servidor (agendas coletivas: outra pessoa pode ter
// criado, editado ou apagado eventos desta agenda desde o último salvamento). Merge de 3 vias por id.
function mergeEventos(base, local, server) {
  const B = new Map((base || []).map((e) => [e.id, JSON.stringify(e)]));
  const L = new Map((local || []).map((e) => [e.id, e]));
  const S = new Map((server || []).map((e) => [e.id, e]));
  const out = [];
  new Set([...L.keys(), ...S.keys()]).forEach((id) => {
    const b = B.get(id); const l = L.get(id); const sv = S.get(id);
    const lj = l && JSON.stringify(l); const sj = sv && JSON.stringify(sv);
    if (l && sv) out.push(lj === b ? sv : l); // mudou só lá → fica a de lá; mudou aqui → fica a daqui
    else if (l) { if (!(b && lj === b)) out.push(l); } // apagado lá e não mexido aqui → sai
    else if (sv) { if (!b || sj !== b) out.push(sv); } // criado (ou editado) lá → entra
  });
  return out;
}

// ---------- OneSignal (uma única inicialização) ----------
let oneSignalReady = null;
function initOneSignal() {
  if (oneSignalReady) return oneSignalReady;
  // pasta real onde o app está publicado (ex.: /Financeiro2/)
  const base = window.location.pathname.replace(/[^/]*$/, '');
  oneSignalReady = OneSignal.init({
    appId: '3f3ffd82-dba1-4316-ba8e-792f9e0c83b6',
    safari_web_id: 'web.onesignal.auto.3e92607c-8739-4c7c-a9d2-0fad99546ed2',
    notifyButton: { enable: false },
    // O app roda em /Financeiro/ no GitHub Pages: o service worker precisa estar no mesmo escopo
    serviceWorkerPath: `${base}OneSignalSDKWorker.js`.replace(/^\//, ''),
    serviceWorkerParam: { scope: base },
    allowLocalhostAsSecureOrigin: true,
  }).then(() => true).catch((err) => { console.warn('OneSignal indisponível:', err); return false; });
  return oneSignalReady;
}

export default function App() {
  return (
    <FeedbackProvider>
      <Root />
    </FeedbackProvider>
  );
}

function Root() {
  const [session, setSession] = useState(() => (
    localStorage.getItem('fin_auth') === 'true' && localStorage.getItem('fin_user')
      ? { username: localStorage.getItem('fin_user'), name: localStorage.getItem('fin_name') || localStorage.getItem('fin_user') }
      : null
  ));

  // tema também na tela de login (usa o último tema salvo neste aparelho)
  useEffect(() => { if (!session) applyTheme(localStorage.getItem('fin_theme') || 'azul-guigo'); }, [session]);

  const login = (username, name) => {
    localStorage.setItem('fin_auth', 'true');
    localStorage.setItem('fin_user', username);
    localStorage.setItem('fin_name', name);
    setSession({ username, name });
  };
  const logout = () => {
    clearCache(localStorage.getItem('fin_user'));
    ['fin_auth', 'fin_user', 'fin_name'].forEach((k) => localStorage.removeItem(k));
    initOneSignal().then((ok) => ok && OneSignal.logout().catch(() => {}));
    setSession(null);
  };

  if (!session) return <Login onLogin={login} />;
  return <Shell key={session.username} session={session} setSession={(s) => { login(s.username, s.name); }} onLogout={logout} />;
}

function Shell({ session, setSession, onLogout }) {
  const toast = useToast();
  const loggedUser = session.username;
  const isDesktop = useMediaQuery('(min-width: 720px)');

  // ---------- Dados ----------
  // Abre na hora com o cache local; o servidor confirma em segundo plano.
  const [data, setData] = useState(() => readCache(loggedUser) || emptyUserData());
  const [loadState, setLoadState] = useState(() => (readCache(loggedUser) ? 'cached' : 'loading')); // loading | cached | ready | error
  const [saveState, setSaveState] = useState('saved'); // saving | saved | error | dirty
  const lastSaved = useRef({}); // coluna -> JSON salvo (para enviar só o que mudou)
  const cachedJson = useRef(null);
  const lastRefresh = useRef(0);

  const [appUsers, setAppUsers] = useState([]);
  const [allUsersData, setAllUsersData] = useState([]);
  const [eventRsvps, setEventRsvps] = useState([]);
  const [grupos, setGrupos] = useState([]);
  const [grupoMembros, setGrupoMembros] = useState({}); // grupo_id -> [usuario_id]
  const [sharedExpenses, setSharedExpenses] = useState([]);

  const [tab, setTabState] = useState(() => localStorage.getItem('fin_tab') || 'planilha');
  const setTab = (t) => { setTabState(t); localStorage.setItem('fin_tab', t); };
  const [ano, setAno] = useState(new Date().getFullYear());
  const [profileOpen, setProfileOpen] = useState(false);
  const [sideHidden, setSideHidden] = useState(() => localStorage.getItem('fin_side_hidden') !== '0');
  const toggleSide = () => setSideHidden((h) => { localStorage.setItem('fin_side_hidden', h ? '0' : '1'); return !h; });
  const [themeOpen, setThemeOpen] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);

  const update = useCallback((key, fn) => {
    setData((prev) => ({ ...prev, [key]: typeof fn === 'function' ? fn(prev[key]) : fn }));
  }, []);
  const updateMany = useCallback((fn) => setData((prev) => ({ ...prev, ...fn(prev) })), []);

  const rememberSaved = (row) => {
    const m = {};
    Object.keys(row).forEach((k) => { m[k] = JSON.stringify(row[k]); });
    lastSaved.current = m;
  };

  const loadUserData = useCallback(async () => {
    const cached = readCache(loggedUser);
    cachedJson.current = cached ? JSON.stringify(toRow(cached)) : null;
    setLoadState(cached ? 'cached' : 'loading');
    const { data: row, error } = await supabase.from('user_data').select('*').eq('username', loggedUser).maybeSingle();
    if (error) { setLoadState(cached ? 'cached-error' : 'error'); return; }
    let normalized;
    if (!row) {
      normalized = emptyUserData();
      const { error: insErr } = await supabase.from('user_data').insert([{ username: loggedUser, ...toRow(normalized) }]);
      if (insErr) { setLoadState('error'); return; }
    } else normalized = normalizeUserData(row);
    rememberSaved(toRow(normalized));
    setData((current) => {
      // se a pessoa mexeu enquanto o cache estava na tela, avisamos (o servidor é a fonte da verdade)
      if (cachedJson.current && JSON.stringify(toRow(current)) !== cachedJson.current) {
        setTimeout(() => toast('Seus dados foram atualizados do servidor. Confira a última alteração.'), 0);
      }
      return normalized;
    });
    writeCache(loggedUser, normalized);
    localStorage.setItem('fin_theme', normalized.theme);
    setLoadState('ready');
  }, [loggedUser, toast]);

  const loadSocial = useCallback(async () => {
    const [{ data: users }, { data: all }, { data: rsvps }] = await Promise.all([
      supabase.from('app_users').select('id, username, name'),
      supabase.from('user_data').select('username, eventos, categorias_eventos, item_groups').neq('username', loggedUser),
      supabase.from('app_rsvps').select('*'),
    ]);
    if (users) setAppUsers(users);
    if (all) setAllUsersData(all);
    if (rsvps) setEventRsvps(rsvps);
    return users || [];
  }, [loggedUser]);

  const loadGroups = useCallback(async (usersList) => {
    const users = usersList || appUsers;
    const me = users.find((u) => sameUser(u.username, loggedUser));
    if (!me) return;
    const { data: gData } = await supabase.from('grupo_usuarios').select('grupos ( * )').eq('usuario_id', me.id);
    const gs = (gData || []).map((d) => d.grupos).filter(Boolean);
    setGrupos(gs);
    const ids = gs.map((g) => g.id);
    if (!ids.length) { setGrupoMembros({}); setSharedExpenses([]); return; }
    const [{ data: mem }, { data: exps }] = await Promise.all([
      supabase.from('grupo_usuarios').select('grupo_id, usuario_id').in('grupo_id', ids),
      supabase.from('shared_expenses').select('*').in('grupo_id', ids).order('id', { ascending: false }),
    ]);
    const map = {};
    (mem || []).forEach((m) => { (map[m.grupo_id] = map[m.grupo_id] || []).push(m.usuario_id); });
    setGrupoMembros(map);
    if (exps) setSharedExpenses(exps);
  }, [appUsers, loggedUser]);

  const refreshAll = useCallback(async () => {
    lastRefresh.current = Date.now();
    const users = await loadSocial();
    await loadGroups(users);
  }, [loadSocial, loadGroups]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadUserData();
    refreshAll();
    initOneSignal().then((ok) => ok && OneSignal.login(loggedUser).catch(() => {}));
  }, [loggedUser]); // eslint-disable-line react-hooks/exhaustive-deps

  // Atualiza dados compartilhados ao voltar para o app (no máximo 1x por minuto)
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefresh.current > 60000) refreshAll();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [refreshAll]);

  // ---------- Auto-save: só depois de confirmar com o servidor, e só as colunas que mudaram ----------
  const saveNow = useCallback(async (payload) => {
    const patch = changedColumns(payload, lastSaved.current);
    if (!Object.keys(patch).length) { setSaveState('saved'); return; }
    setSaveState('saving');
    if (patch.eventos) {
      const { data: srv } = await supabase.from('user_data').select('eventos').eq('username', loggedUser).maybeSingle();
      if (srv && Array.isArray(srv.eventos)) {
        const base = JSON.parse(lastSaved.current.eventos || '[]');
        const merged = mergeEventos(base, patch.eventos, srv.eventos);
        if (JSON.stringify(merged) !== JSON.stringify(patch.eventos)) setData((d) => ({ ...d, eventos: merged }));
        patch.eventos = merged;
      }
    }
    const { error } = await supabase.from('user_data').update(patch).eq('username', loggedUser);
    if (error) { setSaveState('error'); return; }
    Object.keys(patch).forEach((k) => { lastSaved.current[k] = JSON.stringify(patch[k]); });
    writeCache(loggedUser, payload);
    setSaveState('saved');
  }, [loggedUser]);

  const dataRef = useRef(data);
  useEffect(() => { dataRef.current = data; }, [data]);
  useEffect(() => {
    if (loadState !== 'ready') return;
    if (!Object.keys(changedColumns(data, lastSaved.current)).length) return;
    setSaveState('dirty');
    const t = setTimeout(() => saveNow(data), 800);
    return () => clearTimeout(t);
  }, [data, loadState, saveNow]);

  useEffect(() => {
    const flush = () => { if (document.visibilityState === 'hidden' && loadState === 'ready') saveNow(dataRef.current); };
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, [loadState, saveNow]);

  // ---------- Tema ----------
  useEffect(() => {
    applyTheme(data.theme);
    localStorage.setItem('fin_theme', data.theme);
    if (parseTheme(data.theme).mode !== 'auto') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const h = () => applyTheme(data.theme);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [data.theme]);

  // ---------- Eventos visíveis (meus + compartilhados comigo) ----------
  const allLists = useMemo(() => {
    const mine = data.categorias_eventos.map((l) => ({ ...l, owner: loggedUser, originalName: l.nome, mine: true, coletiva: l.tipo === 'coletiva' && !!l.sharedWith?.length, canEdit: true }));
    const shared = [];
    allUsersData.filter((u) => !sameUser(u.username, loggedUser)).forEach((row) => {
      (row.categorias_eventos || []).forEach((l) => {
        // compartilhada: só o dono edita · coletiva: todos os participantes são donos
        if (l.sharedWith?.some((u) => sameUser(u, loggedUser))) shared.push({ ...l, originalName: l.nome, owner: row.username, mine: false, coletiva: l.tipo === 'coletiva', canEdit: l.tipo === 'coletiva' });
      });
    });
    return [...mine, ...shared];
  }, [data.categorias_eventos, allUsersData, loggedUser]);

  const allEvents = useMemo(() => {
    // evento de agenda coletiva só para algumas pessoas: quem não participa não vê
    const participa = (e) => !(e.participantes?.length) || e.participantes.some((u) => sameUser(u, loggedUser));
    const evs = data.eventos.filter(participa).map((e) => ({ ...e, owner: loggedUser, mine: true, canEdit: true }));
    allUsersData.filter((u) => !sameUser(u.username, loggedUser)).forEach((row) => {
      const lists = row.categorias_eventos || [];
      (row.eventos || []).forEach((ev) => {
        const explicit = ev.sharedWith?.some((u) => sameUser(u, loggedUser));
        const lista = lists.find((l) => l.nome === ev.categoria);
        const viaList = lista?.sharedWith?.some((u) => sameUser(u, loggedUser));
        if ((explicit || viaList) && participa(ev)) {
          const ownerName = appUsers.find((au) => sameUser(au.username, row.username))?.name || row.username;
          // incluído no evento ou numa agenda coletiva: o evento é da agenda dele também (pode editar)
          evs.push({ ...ev, owner: row.username, ownerName, mine: false, canEdit: explicit || (viaList && lista?.tipo === 'coletiva') });
        }
      });
    });
    return evs;
  }, [data.eventos, allUsersData, loggedUser, appUsers]);

  // Grava eventos na agenda de quem é dono do evento (o próprio usuário ou outra pessoa)
  const updateEventosDe = useCallback(async (owner, fn) => {
    if (!owner || sameUser(owner, loggedUser)) { update('eventos', fn); return true; }
    const { data: row, error } = await supabase.from('user_data').select('eventos').eq('username', owner).maybeSingle();
    if (error || !row) return false;
    const next = fn(row.eventos || []);
    const { error: e2 } = await supabase.from('user_data').update({ eventos: next }).eq('username', owner);
    if (e2) return false;
    setAllUsersData((prev) => prev.map((r) => (sameUser(r.username, owner) ? { ...r, eventos: next } : r)));
    return true;
  }, [loggedUser, update]);

  const todayCount = useMemo(() => {
    const t = dateFromISO(todayISO());
    return (eventsByDay(allEvents, t, t)[todayISO()] || []).length;
  }, [allEvents]);

  const me = appUsers.find((u) => sameUser(u.username, loggedUser));
  const avatars = useMemo(() => {
    const m = {};
    allUsersData.forEach((r) => { const av = r.item_groups?.__settings?.avatar; if (av) m[r.username.toLowerCase()] = av; });
    if (data.settings?.avatar) m[loggedUser.toLowerCase()] = data.settings.avatar;
    return m;
  }, [allUsersData, data.settings, loggedUser]);
  const fullName = (username) => appUsers.find((u) => sameUser(u.username, username))?.name || username;
  const userName = (username) => (sameUser(username, loggedUser) ? 'Você' : appUsers.find((u) => sameUser(u.username, username))?.name || username);

  const ctx = {
    loggedUser, loggedName: session.name, me, data, update, updateMany, ano, setAno,
    appUsers, allUsersData, eventRsvps, setEventRsvps, grupos, setGrupos, grupoMembros, setGrupoMembros,
    sharedExpenses, setSharedExpenses, loadGroups, refreshAll, allLists, allEvents, updateEventosDe, userName, fullName, isDesktop, avatars,
  };

  const current = TABS.find((t) => t.id === tab) || TABS[0];

  const askNotifications = async () => {
    setProfileOpen(false);
    const ok = await initOneSignal();
    if (!ok) return toast('Notificações não estão disponíveis neste navegador.', { type: 'error' });
    try {
      if (OneSignal.Notifications.permission) return toast('As notificações já estão ativadas. 🔔');
      await OneSignal.Notifications.requestPermission();
      toast(OneSignal.Notifications.permission ? 'Notificações ativadas! 🔔' : 'Permissão não concedida. Você pode liberar nas configurações do navegador.');
    } catch { toast('Não foi possível pedir permissão agora.', { type: 'error' }); }
  };

  const syncPill = () => {
    if (loadState === 'loading') return <span className="sync sync-saving"><LoaderCircle size={14} className="spin" /> Carregando</span>;
    if (loadState === 'cached') return null;
    if (loadState === 'cached-error') return <button className="sync sync-error" onClick={() => loadUserData()}><CloudOff size={14} /> Offline · tentar</button>;
    if (saveState === 'error') return <button className="sync sync-error" onClick={() => saveNow(data)}><CloudOff size={14} /> Não salvo · tentar</button>;
    if (saveState === 'saving') return <span className="sync sync-saving" title="Salvando"><LoaderCircle size={14} className="spin" /></span>;
    return null; // salvo: não precisa mostrar nada
  };

  return (
    <AppCtx.Provider value={ctx}>
      <div className={`app ${sideHidden ? 'side-hidden' : ''}`}>
        {/* Sidebar (tablet/desktop) */}
        <aside className="sidebar">
          <div className="brand">
            <span className="brand-mascot"><GuigoIcon /></span>
            <span className="brand-name">App Guigo</span>
          </div>
          <nav className="side-nav">
            {TABS.map((t) => (
              <button key={t.id} className={`side-link ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)} title={t.label}>
                <t.icon size={20} />
                <span>{t.label}</span>
                {t.id === 'eventos' && todayCount > 0 && <span className="nav-badge">{todayCount}</span>}
              </button>
            ))}
          </nav>
          <button className="side-user" onClick={() => setProfileOpen(true)}>
            <Avatar name={session.name} username={loggedUser} size={34} />
            <span className="side-user-text"><strong>{session.name}</strong><small>@{loggedUser}</small></span>
          </button>
        </aside>

        <div className="main-col">
          <header className="topbar">
            <button className="icon-btn side-toggle" onClick={toggleSide} aria-label={sideHidden ? 'Mostrar menu lateral' : 'Ocultar menu lateral'} title={sideHidden ? 'Mostrar menu lateral' : 'Ocultar menu lateral'}>
              {sideHidden ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            </button>
            <button className="topbar-avatar" onClick={() => setProfileOpen(true)} aria-label="Perfil">
              {data.settings?.avatar ? <img src={data.settings.avatar} alt="Seu perfil" /> : <GuigoIcon />}
            </button>
            <div className="topbar-titles">
              <h1>{current.title}</h1>
              <span className="app-tag">APP GUIGO</span>
            </div>
            {sideHidden && (
              <nav className="top-tabs" aria-label="Abas">
                {TABS.map((t) => (
                  <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)} title={t.label}>
                    <t.icon size={18} /><span>{t.label}</span>
                  </button>
                ))}
              </nav>
            )}
            {syncPill()}
            {/* celular: o "+" de cada tela fica aqui em cima, sem cobrir o conteúdo */}
            {tab !== 'graficos' && (
              <button className="topbar-add show-sm" onClick={() => document.querySelector('#main .fab')?.click()} aria-label="Adicionar" title="Adicionar">
                <Plus size={22} strokeWidth={2.6} />
              </button>
            )}
          </header>

          <main className="main" id="main">
            {loadState === 'error' ? (
              <div className="load-error">
                <CloudOff size={40} />
                <h2>Não consegui carregar seus dados</h2>
                <p className="muted">Nada foi alterado. Verifique a conexão e tente de novo.</p>
                <button className="btn btn-primary" onClick={() => { loadUserData(); refreshAll(); }}><RefreshCw size={16} /> Tentar novamente</button>
              </div>
            ) : loadState === 'loading' ? (
              <div className="skeleton-page">
                <div className="sk sk-bar" /><div className="sk-row"><div className="sk sk-card" /><div className="sk sk-card" /><div className="sk sk-card" /></div><div className="sk sk-big" />
              </div>
            ) : (
              <>
                {tab === 'planilha' && <Planilha />}
                {tab === 'contas' && <Contas />}
                {tab === 'eventos' && <Eventos />}
                {tab === 'graficos' && <Suspense fallback={<div className="skeleton-page"><div className="sk sk-big" /></div>}><Graficos /></Suspense>}
              </>
            )}
          </main>
        </div>

        {/* Navegação inferior (celular) */}
        <nav className="bottom-nav">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
              <span className="bn-ico"><t.icon size={22} />{t.id === 'eventos' && todayCount > 0 && <span className="nav-dot" />}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* Menu do perfil */}
      <Sheet open={profileOpen} onClose={() => setProfileOpen(false)} title={`Olá, ${session.name.split(' ')[0]}!`} subtitle={`@${loggedUser}`} size="sm"
        icon={<Avatar name={session.name} username={loggedUser} size={44} />}>
        <ActionList actions={[
          { icon: <Palette size={18} />, label: 'Aparência', hint: `${TEMAS_APP.find((t) => t.id === parseTheme(data.theme).brand)?.nome} · ${MODOS.find((m) => m.id === parseTheme(data.theme).mode)?.nome}`, onClick: () => { setProfileOpen(false); setThemeOpen(true); } },
          { icon: <UserRound size={18} />, label: 'Editar perfil', hint: 'Nome, usuário e senha', onClick: () => { setProfileOpen(false); setEditProfileOpen(true); } },
          { icon: <Bell size={18} />, label: 'Notificações', hint: 'Receber avisos no aparelho', onClick: askNotifications },
          { icon: <RefreshCw size={18} />, label: 'Sincronizar agora', onClick: () => { setProfileOpen(false); saveNow(data); refreshAll(); toast('Dados atualizados.'); } },
          { divider: true },
          { icon: <LogOut size={18} />, label: 'Sair', danger: true, onClick: () => { setProfileOpen(false); saveNow(data).finally(onLogout); } },
        ]} />
      </Sheet>

      <ThemeSheet open={themeOpen} onClose={() => { setThemeOpen(false); setProfileOpen(true); }} value={data.theme} onChange={(v) => update('theme', v)} />
      {editProfileOpen && (
        <EditProfile session={session} avatar={data.settings?.avatar} onAvatar={(v) => update('settings', (s) => ({ ...s, avatar: v || undefined }))}
          onClose={() => { setEditProfileOpen(false); setProfileOpen(true); }} onSaved={(s) => { setSession(s); refreshAll(); }} />
      )}
    </AppCtx.Provider>
  );
}

function ThemeSheet({ open, onClose, value, onChange }) {
  const t = parseTheme(value);
  return (
    <Sheet open={open} onClose={onClose} title="Aparência" subtitle="Deixe com a sua cara" size="sm">
      <Field label="Modo">
        <Segmented full value={t.mode} onChange={(mode) => onChange(serializeTheme({ ...t, mode }))} options={MODOS.map((m) => ({ value: m.id, label: m.nome }))} />
      </Field>
      <Field label="Cor do app">
        <div className="theme-grid">
          {TEMAS_APP.map((tema) => (
            <button key={tema.id} className={`theme-opt ${t.brand === tema.id ? 'on' : ''}`} onClick={() => onChange(serializeTheme({ ...t, brand: tema.id }))}>
              <span className="theme-dot" style={{ background: tema.cor }}>{t.brand === tema.id && <Check size={16} color={tema.tintaEscura ? '#1C1917' : '#fff'} strokeWidth={3} />}</span>
              <span>{tema.nome}</span>
            </button>
          ))}
        </div>
      </Field>
    </Sheet>
  );
}

function EditProfile({ session, avatar, onAvatar, onClose, onSaved }) {
  const toast = useToast();
  const [name, setName] = useState(session.name);
  const [user, setUser] = useState(session.username);
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const newName = name.trim();
    const newUser = user.trim().toLowerCase().replace(/^@/, '').replace(/\s+/g, '');
    if (!newName || !newUser) return setError('Nome e usuário são obrigatórios.');
    if (!/^[a-z0-9._-]{3,}$/.test(newUser)) return setError('Usuário: 3+ caracteres (letras, números, ponto, hífen ou _).');
    setSaving(true); setError('');
    try {
      if (newUser !== session.username) {
        const { data: exists } = await supabase.from('app_users').select('username').eq('username', newUser).maybeSingle();
        if (exists) { setError(`@${newUser} já está em uso.`); return; }
      }
      const patch = { name: newName, username: newUser };
      if (pass.trim()) patch.password = pass;
      const { error: err } = await supabase.from('app_users').update(patch).eq('username', session.username);
      if (err) { setError('Erro ao salvar no servidor.'); return; }
      if (newUser !== session.username) {
        await Promise.all([
          supabase.from('user_data').update({ username: newUser }).eq('username', session.username),
          supabase.from('shared_expenses').update({ paid_by: newUser }).eq('paid_by', session.username),
          supabase.from('app_rsvps').update({ username: newUser }).eq('username', session.username),
        ]);
      }
      toast('Perfil atualizado!');
      onSaved({ username: newUser, name: newName });
      onClose();
    } finally { setSaving(false); }
  };

  return (
    <Sheet open onClose={onClose} title="Editar perfil" subtitle="Sua conta" size="sm"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <LoaderCircle size={16} className="spin" />}Salvar</button></>}>
      <div className="profile-photo">
        <Avatar name={name} username={session.username} size={88} src={avatar} />
        <div className="profile-photo-actions">
          <label className="btn btn-ghost btn-sm"><Camera size={15} /> {avatar ? 'Trocar foto' : 'Adicionar foto'}
            <input type="file" accept="image/*" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = '';
              if (!f) return;
              try { onAvatar(await cropSquare(f)); toast('Foto atualizada!'); } catch { toast('Não consegui ler essa imagem. Tente JPG ou PNG.', { type: 'error' }); }
            }} />
          </label>
          {avatar && <button className="btn btn-link btn-sm" onClick={() => onAvatar(null)}>Remover foto</button>}
          <small className="muted">Aparece para você e para quem divide grupos e eventos com você.</small>
        </div>
      </div>
      <Field label="Nome de exibição"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Usuário" hint="É o que você usa para entrar."><div className="input-affix"><span className="affix">@</span><input className="input" autoCapitalize="none" value={user} onChange={(e) => setUser(e.target.value)} /></div></Field>
      <Field label="Nova senha" hint="Deixe em branco para manter a atual."><input className="input" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
      {error && <div className="alert alert-error">{error}</div>}
    </Sheet>
  );
}
