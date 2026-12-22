import { useEffect, useState } from 'react';
import { isTauri } from '../lib/isTauri';

/** Mismo corte que la variante `m:` de Tailwind (tailwind.config.js). */
export const MOBILE_QUERY = 'screen and (max-width: 767px)';

function compute(): boolean {
  if (typeof window === 'undefined' || isTauri()) return false;
  return window.matchMedia(MOBILE_QUERY).matches;
}

/**
 * true solo en la WEB con pantalla de celular (< 768px).
 * En Tauri (escritorio) SIEMPRE es false: ahí la UI queda como siempre.
 */
export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(compute);

  useEffect(() => {
    if (isTauri()) return;
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}
