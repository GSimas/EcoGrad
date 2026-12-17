import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Abre a conversa na mensagem mais recente e a mantém ali enquanto o conteúdo ainda cresce: diagramas e
 * gráficos chegam depois do texto e empurrariam o fim para baixo. O primeiro gesto do leitor na conversa solta.
 * O conteúdo precisa ser o primeiro filho do elemento que rola.
 */
export function useAbrirNoFim(rolo: RefObject<HTMLElement>, visivel: boolean, temConversa: boolean) {
  // Só o que havia ao abrir conta: a conversa vazia começa no topo, com os avisos à vista.
  const havia = useRef(temConversa);
  havia.current = temConversa;
  useLayoutEffect(() => {
    const el = rolo.current;
    if (!visivel || !havia.current || !el?.firstElementChild) return;
    const aoFim = () => { el.scrollTop = el.scrollHeight; };
    const observador = new ResizeObserver(aoFim);
    const gestos = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    const soltar = () => { observador.disconnect(); gestos.forEach((g) => el.removeEventListener(g, soltar)); };
    aoFim();
    observador.observe(el.firstElementChild);
    gestos.forEach((g) => el.addEventListener(g, soltar, { passive: true }));
    return soltar;
  }, [rolo, visivel]);
}
