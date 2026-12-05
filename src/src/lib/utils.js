// ---------- Constantes ----------
export const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const MESES_LONGOS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const PALETA_CORES = ['#EF4444', '#F97316', '#F59E0B', '#84CC16', '#10B981', '#06B6D4', '#3B82F6', '#8B5CF6', '#D946EF', '#EC4899'];
export const LISTA_ICONES = ['📁', '📅', '🎉', '✈️', '💼', '🎂', '🛒', '🍔', '🏥', '🎮', '🎓', '🎬', '⚽', '🎸', '🏖️', '🚗', '💰', '❤️', '✨', '🔥', '🎤', '📚', '🏠', '🐶', '🍻', '☕', '🛠️', '🦷', '⛪', '🏃', '🧘', '💡', '📦', '🎁', '🧾'];

// ---------- Dinheiro ----------
// Converte o valor salvo ("1.234,56") em número.
export function parseMoney(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  const n = parseFloat(String(v).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));
  return isNaN(n) ? 0 : n;
}

// Interpreta o que o usuário digitou: "10,5", "10.5", "1.234,56", "1234.56", "R$ 1.234", "-50"
export function parseUserMoney(text) {
  if (text === null || text === undefined) return null;
  let s = String(text).trim().replace(/R\$\s?/i, '').replace(/\s/g, '');
  if (!s) return null;
  const neg = s.startsWith('-');
  s = s.replace(/[^\d.,]/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  let num;
  if (lastComma > -1 && lastDot > -1) {
    // o último separador é o decimal
    if (lastComma > lastDot) num = s.replace(/\./g, '').replace(',', '.');
    else num = s.replace(/,/g, '');
  } else if (lastComma > -1) {
    const parts = s.split(',');
    num = parts.length > 2 ? parts.join('') : s.replace(',', '.');
  } else if (lastDot > -1) {
    const parts = s.split('.');
    const dec = parts[parts.length - 1];
    // "1.234" (3 dígitos após o ponto) = milhar; "10.5" / "10.50" = decimal
    if (parts.length > 2 || dec.length === 3) num = parts.join('');
    else num = s;
  } else num = s;
  const n = parseFloat(num);
  if (isNaN(n)) return null;
  return neg ? -n : n;
}

export const fmtNum = (n) => Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtBRL = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export function fmtBRLCompact(n) {
  const v = Number(n || 0);
  const abs = Math.abs(v);
  if (abs >= 1e6) return `R$ ${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (abs >= 1e3) return `R$ ${(v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
}

// ---------- Datas (sempre no fuso local — evita o bug de UTC após 21h) ----------
const pad = (n) => String(n).padStart(2, '0');
export const isoFromDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dateFromISO = (s) => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const todayISO = () => isoFromDate(new Date());
export const isoToBR = (s) => (s ? s.split('-').reverse().join('/') : '');
export function brToISO(s) {
  if (!s) return '';
  const [d, m, y] = s.split('/');
  if (!y) return '';
  return `${y}-${pad(m)}-${pad(d)}`;
}
export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const DAY_MS = 86400000;
const diffDays = (a, b) => Math.round((b - a) / DAY_MS);

export function fmtDataLonga(iso) {
  const d = dateFromISO(iso);
  if (!d) return '';
  return d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
}
export function fmtDataCurta(iso) {
  const d = dateFromISO(iso);
  if (!d) return '';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
}
export function relDia(iso) {
  const t = todayISO();
  if (iso === t) return 'Hoje';
  if (iso === isoFromDate(addDays(new Date(), 1))) return 'Amanhã';
  if (iso === isoFromDate(addDays(new Date(), -1))) return 'Ontem';
  return null;
}

// ---------- Recorrência de eventos ----------
// Retorna as ocorrências de um evento que tocam o intervalo [from, to] (Datas locais).
export function occurrences(ev, from, to) {
  const start = dateFromISO(ev.startDate);
  if (!start) return [];
  const endRaw = dateFromISO(ev.endDate);
  const dur = endRaw && endRaw > start ? diffDays(start, endRaw) : 0;
  const repEnd = ev.repeatType && ev.repeatType !== 'nenhum' && ev.repeatEndType === 'data' && ev.repeatEndDate ? dateFromISO(ev.repeatEndDate) : null;
  const out = [];
  const push = (s) => {
    const e = addDays(s, dur);
    if (e >= from && s <= to) out.push({ start: s, end: e });
  };
  const type = ev.repeatType || 'nenhum';
  const limit = repEnd && repEnd < to ? repEnd : to;
  if (type === 'nenhum') { push(start); return out; }

  if (type === 'dias') {
    const days = ev.repeatDays || [];
    push(start);
    let d = new Date(Math.max(addDays(start, 1), addDays(from, -dur)));
    let guard = 0;
    while (d <= limit && guard++ < 800) {
      if (days.includes(d.getDay())) push(new Date(d));
      d = addDays(d, 1);
    }
    return out;
  }
  if (type === 'semanal') {
    const firstK = Math.max(0, Math.ceil(diffDays(start, addDays(from, -dur)) / 7));
    for (let k = firstK, g = 0; g < 200; k++, g++) {
      const s = addDays(start, k * 7);
      if (s > limit) break;
      push(s);
    }
    return out;
  }
  if (type === 'mensal') {
    const dia = start.getDate();
    let y = start.getFullYear(), m = start.getMonth();
    // pula direto para perto do intervalo
    const fromAdj = addDays(from, -dur);
    const monthsGap = (fromAdj.getFullYear() - y) * 12 + (fromAdj.getMonth() - m) - 1;
    if (monthsGap > 0) { m += monthsGap; y += Math.floor(m / 12); m %= 12; }
    for (let g = 0; g < 60; g++) {
      const s = new Date(y, m, Math.min(dia, daysInMonth(y, m)));
      if (s > limit) break;
      if (s >= start) push(s);
      m++; if (m > 11) { m = 0; y++; }
    }
    return out;
  }
  if (type === 'anual') {
    for (let y = Math.max(start.getFullYear(), from.getFullYear() - 1); y <= to.getFullYear(); y++) {
      const m = start.getMonth();
      const s = new Date(y, m, Math.min(start.getDate(), daysInMonth(y, m)));
      if (s > limit) break;
      if (s >= start) push(s);
    }
    return out;
  }
  push(start);
  return out;
}

// Mapa "YYYY-MM-DD" -> [{ ev, occStart, occEnd }]
export function eventsByDay(events, from, to) {
  const map = {};
  events.forEach((ev) => {
    occurrences(ev, from, to).forEach(({ start, end }) => {
      let d = new Date(Math.max(start, from));
      const last = end < to ? end : to;
      while (d <= last) {
        const k = isoFromDate(d);
        (map[k] = map[k] || []).push({ ev, occStart: isoFromDate(start), occEnd: isoFromDate(end) });
        d = addDays(d, 1);
      }
    });
  });
  Object.values(map).forEach((arr) => arr.sort((a, b) => (a.ev.startTime || '99').localeCompare(b.ev.startTime || '99')));
  return map;
}

export function descreverRepeticao(ev) {
  switch (ev.repeatType) {
    case 'dias': return `Toda ${(ev.repeatDays || []).sort().map((d) => DIAS_SEMANA[d]).join(', ')}`;
    case 'semanal': return 'Toda semana';
    case 'mensal': return 'Todo mês';
    case 'anual': return 'Todo ano';
    default: return null;
  }
}

// ---------- Imagens (comprime antes de salvar no banco) ----------
export function compressImage(file, maxSize = 1280, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Recorta no centro em quadrado (para foto de perfil)
export function cropSquare(file, size = 256, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const s = Math.min(img.width, img.height);
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// ---------- Diversos ----------
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?';
export function colorFromString(s = '') {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return PALETA_CORES[h % PALETA_CORES.length];
}
export const sameUser = (a = '', b = '') => a.toLowerCase() === b.toLowerCase();
export const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
