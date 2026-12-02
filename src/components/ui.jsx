import { useCallback, useEffect, useRef, useState } from 'react';
import { ToastCtx, ConfirmCtx } from '../lib/hooks';
import { useApp } from '../lib/store';
import { X, ChevronLeft, ChevronRight, Check, ArrowLeft } from 'lucide-react';
import { PALETA_CORES, LISTA_ICONES, initials, colorFromString } from '../lib/utils';

// ---------- Sheet / Modal ----------
// Bottom-sheet no celular, diálogo centralizado em telas maiores.
export function Sheet({ open, onClose, title, subtitle, children, footer, size = 'md', icon }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // foca o primeiro campo (exceto no celular, para não abrir o teclado sem querer)
    const t = setTimeout(() => {
      if (window.innerWidth < 720) return;
      ref.current?.querySelector('[data-autofocus], input:not([type=checkbox]):not([type=file]), textarea')?.focus();
    }, 60);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; clearTimeout(t); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={`sheet sheet-${size}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="sheet-grip" />
        {(title || subtitle) && (
          <header className="sheet-head">
            <button className="sheet-back" onClick={onClose} aria-label="Fechar"><ArrowLeft size={20} /></button>
            {icon && <div className="sheet-icon">{icon}</div>}
            <div className="sheet-titles">
              <h2>{title}</h2>
              <span className="eyebrow">{subtitle || 'APP GUIGO'}</span>
            </div>
          </header>
        )}
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </div>
  );
}

// Lista de ações (menu) dentro de um Sheet
export function ActionList({ actions }) {
  return (
    <div className="action-list">
      {actions.filter(Boolean).map((a, i) => (
        a.divider ? <hr key={i} /> : (
          <button key={a.label} className={`action-item ${a.danger ? 'danger' : ''}`} onClick={a.onClick} disabled={a.disabled}>
            {a.icon && <span className="action-ico">{a.icon}</span>}
            <span className="action-text">
              <span>{a.label}</span>
              {a.hint && <small>{a.hint}</small>}
            </span>
          </button>
        )
      ))}
    </div>
  );
}


export function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);

  const toast = useCallback((msg, opts = {}) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-2), { id, msg, type: opts.type || 'info', action: opts.action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts.duration || (opts.action ? 6000 : 3200));
  }, []);

  const confirm = useCallback((opts) => new Promise((resolve) => {
    setConfirmState({ ...opts, resolve });
  }), []);

  const close = (val) => { confirmState?.resolve(val); setConfirmState(null); };

  return (
    <ToastCtx.Provider value={toast}>
      <ConfirmCtx.Provider value={confirm}>
        {children}
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast toast-${t.type}`}>
              <span>{t.msg}</span>
              {t.action && (
                <button onClick={() => { t.action.onClick(); setToasts((x) => x.filter((y) => y.id !== t.id)); }}>{t.action.label}</button>
              )}
            </div>
          ))}
        </div>
        <Sheet open={!!confirmState} onClose={() => close(false)} title={confirmState?.title || 'Tem certeza?'} size="sm"
          footer={<>
            <button className="btn btn-ghost" onClick={() => close(false)}>{confirmState?.cancelLabel || 'Cancelar'}</button>
            <button className={`btn ${confirmState?.danger ? 'btn-danger' : 'btn-primary'}`} data-autofocus onClick={() => close(true)}>{confirmState?.confirmLabel || 'Confirmar'}</button>
          </>}>
          <p className="muted">{confirmState?.message}</p>
        </Sheet>
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  );
}

// ---------- Pequenos componentes ----------
export function Field({ label, hint, children, error, className = '' }) {
  return (
    <label className={`field ${className}`}>
      {label && <span className="field-label">{label}</span>}
      {children}
      {error ? <span className="field-error">{error}</span> : hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Segmented({ value, onChange, options, size = 'md', full }) {
  return (
    <div className={`segmented seg-${size} ${full ? 'seg-full' : ''}`} role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)} title={o.title}>
          {o.icon}{o.label && <span>{o.label}</span>}
          {o.badge ? <span className="seg-badge">{o.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ label, onPrev, onNext, onLabelClick, wide }) {
  return (
    <div className={`stepper ${wide ? 'stepper-wide' : ''}`}>
      <button className="icon-btn" onClick={onPrev} aria-label="Anterior"><ChevronLeft size={18} /></button>
      <button className="stepper-label" onClick={onLabelClick} disabled={!onLabelClick}>{label}</button>
      <button className="icon-btn" onClick={onNext} aria-label="Próximo"><ChevronRight size={18} /></button>
    </div>
  );
}

export function ColorSwatches({ value, onChange, allowNone }) {
  return (
    <div className="swatches">
      {allowNone && (
        <button type="button" className={`swatch swatch-none ${!value ? 'on' : ''}`} onClick={() => onChange('')} aria-label="Sem cor"><X size={14} /></button>
      )}
      {PALETA_CORES.map((c) => (
        <button type="button" key={c} className={`swatch ${value === c ? 'on' : ''}`} style={{ '--sw': c }} onClick={() => onChange(c)} aria-label={`Cor ${c}`}>
          {value === c && <Check size={14} strokeWidth={3} />}
        </button>
      ))}
    </div>
  );
}

export function EmojiPicker({ value, onChange, color }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="emoji-picker">
      <button type="button" className="emoji-current" style={{ '--tint': color || 'var(--brand)' }} onClick={() => setOpen((o) => !o)} aria-label="Escolher ícone">{value}</button>
      {open && (
        <div className="emoji-grid">
          {LISTA_ICONES.map((ic) => (
            <button type="button" key={ic} className={value === ic ? 'on' : ''} onClick={() => { onChange(ic); setOpen(false); }}>{ic}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Avatar({ name, username, size = 32, ring, src }) {
  const app = useApp();
  const c = colorFromString(username || name);
  const photo = src || (username && app?.avatars?.[username.toLowerCase()]);
  return (
    <span className={`avatar ${ring ? 'avatar-ring' : ''}`} style={{ '--av': c, width: size, height: size, fontSize: size * 0.4 }} title={name}>
      {photo ? <img src={photo} alt={name || username} /> : initials(name || username)}
    </span>
  );
}

export function AvatarStack({ users, max = 4, size = 26 }) {
  const shown = users.slice(0, max);
  return (
    <span className="avatar-stack">
      {shown.map((u) => <Avatar key={u.username} name={u.name} username={u.username} size={size} ring />)}
      {users.length > max && <span className="avatar avatar-more" style={{ width: size, height: size, fontSize: size * 0.38 }}>+{users.length - max}</span>}
    </span>
  );
}

export function Empty({ icon, title, text, action }) {
  return (
    <div className="empty">
      {icon && <div className="empty-ico">{icon}</div>}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function UserChips({ users, selected, onToggle, emptyText = 'Nenhum outro usuário cadastrado.' }) {
  if (!users.length) return <p className="muted small">{emptyText}</p>;
  return (
    <div className="chip-wrap">
      {users.map((u) => {
        const on = selected.includes(u.key ?? u.username);
        return (
          <button type="button" key={u.key ?? u.username} className={`chip chip-user ${on ? 'on' : ''}`} onClick={() => onToggle(u.key ?? u.username)}>
            <Avatar name={u.name} username={u.username} size={22} />
            <span>{u.name}{u.you ? ' (você)' : ''}</span>
            {on && <Check size={14} strokeWidth={3} />}
          </button>
        );
      })}
    </div>
  );
}

// Mascote do app
export function GuigoIcon({ size = '100%' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="100" cy="100" r="95" fill="#F0F9FF" />
      <circle cx="100" cy="100" r="90" stroke="#0EA5E9" strokeWidth="4" strokeDasharray="8 6" />
      <circle cx="100" cy="95" r="50" fill="#4B2C20" />
      <circle cx="65" cy="100" r="30" fill="#4B2C20" />
      <circle cx="135" cy="100" r="30" fill="#4B2C20" />
      <circle cx="100" cy="60" r="35" fill="#4B2C20" />
      <circle cx="70" cy="70" r="28" fill="#4B2C20" />
      <circle cx="130" cy="70" r="28" fill="#4B2C20" />
      <path d="M100 165C130 165 150 140 150 105C150 75 130 55 100 55C70 55 50 75 50 105C50 140 70 165 100 165Z" fill="#FFDFC4" />
      <circle cx="100" cy="58" r="15" fill="#4B2C20" />
      <circle cx="80" cy="65" r="12" fill="#4B2C20" />
      <circle cx="120" cy="65" r="12" fill="#4B2C20" />
      <circle cx="75" cy="110" r="18" stroke="#0EA5E9" strokeWidth="4" fill="rgba(255,255,255,0.3)" />
      <circle cx="125" cy="110" r="18" stroke="#0EA5E9" strokeWidth="4" fill="rgba(255,255,255,0.3)" />
      <line x1="93" y1="110" x2="107" y2="110" stroke="#0EA5E9" strokeWidth="4" />
      <line x1="57" y1="110" x2="45" y2="105" stroke="#0EA5E9" strokeWidth="3" />
      <line x1="143" y1="110" x2="155" y2="105" stroke="#0EA5E9" strokeWidth="3" />
      <circle cx="75" cy="110" r="3" fill="#1E293B" />
      <circle cx="125" cy="110" r="3" fill="#1E293B" />
      <path d="M85 140C90 145 110 145 115 140" stroke="#9A3412" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
