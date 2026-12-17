import { useSyncExternalStore } from 'react';

/** Mesmo corte do `max-sm:` do Tailwind (abaixo de 640 px). */
const CONSULTA = '(max-width: 639.98px)';

const midia = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(CONSULTA) : null);

function assinar(aviso: () => void) {
  const m = midia();
  m?.addEventListener('change', aviso);
  return () => m?.removeEventListener('change', aviso);
}

/**
 * Tela estreita de celular, atualizada ao girar o aparelho ou redimensionar.
 * Para o que o CSS não alcança: opções do ECharts, que desenham em canvas.
 */
export function useCelular(): boolean {
  return useSyncExternalStore(assinar, () => midia()?.matches ?? false, () => false);
}
