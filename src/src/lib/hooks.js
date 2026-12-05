import { createContext, useContext, useEffect, useRef, useState } from 'react';

export const ToastCtx = createContext(null);
export const ConfirmCtx = createContext(null);
export const useToast = () => useContext(ToastCtx);
export const useConfirm = () => useContext(ConfirmCtx);

// Long-press (toque longo) para celulares, com fallback de clique direito no desktop
export function useLongPress(cb, ms = 480) {
  const timer = useRef(null);
  const moved = useRef(false);
  const start = (e) => {
    moved.current = false;
    const touch = e.touches?.[0];
    const pos = touch ? { x: touch.clientX, y: touch.clientY } : null;
    timer.current = setTimeout(() => { if (!moved.current) { navigator.vibrate?.(15); cb(e, pos); } }, ms);
  };
  const cancel = () => clearTimeout(timer.current);
  return {
    onTouchStart: start,
    onTouchMove: () => { moved.current = true; cancel(); },
    onTouchEnd: cancel,
    onContextMenu: (e) => { e.preventDefault(); cancel(); cb(e); },
  };
}


export function useMediaQuery(q) {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const h = () => setM(mq.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [q]);
  return m;
}
