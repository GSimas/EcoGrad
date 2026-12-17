import { useEffect, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { ABAS } from '@/lib/navigation';
import { navigatePage } from '@/services/navigation';
import { useSabemosStore } from '@/stores/useSabemosStore';
import { abasFicamCom, abasNoToque, Lance, rolaDeLado, SEM_GESTO, type LadosDasAbas } from '@/lib/gesto-abas';
/** Distância até decidir se o dedo vai de lado (gesto) ou de pé (rolagem da aba). */
const DECISAO_PX = 10;
/** Basta passar desta fração da largura, ou soltar com esta velocidade (px/ms). */
const FRACAO = 0.25;
const VELOCIDADE = 0.5;
/** Duração do deslizamento (`--trilho-tempo`) mais uma folga, como no trilho. */
const VOLTA_MS = 680;

/**
 * Arrastar com o dedo troca de aba, só no celular (até 767 px) e só no trilho. O trilho
 * segue o dedo (`--arrasto`); ao soltar, passa para a vizinha ou volta ao lugar. A rolagem
 * vertical da aba segue com o navegador (`touch-action: pan-y` em navegacao.css).
 */
export function useGestoDoTrilho(trilho: RefObject<HTMLElement>, indice: number) {
  useEffect(() => {
    const el = trilho.current;
    if (!el) return;
    let gesto: { id: number; x: number; y: number; t: number; lado: boolean | null; dx: number; abas?: LadosDasAbas; lance: Lance } | null = null;
    let volta = 0;

    const limpar = () => { el.style.removeProperty('--arrasto'); el.removeAttribute('data-arrastando'); };
    const desistir = () => {
      if (gesto?.lado) {
        limpar();
        // Volta animada: as vizinhas seguem desenhadas até o fim.
        el.setAttribute('data-movendo', '');
        volta = window.setTimeout(() => el.removeAttribute('data-movendo'), VOLTA_MS);
      }
      gesto = null;
    };

    const apertar = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || gesto || !e.isPrimary || !window.matchMedia('(max-width: 767px)').matches) return;
      if (useSabemosStore.getState().carregando) return;
      const alvo = e.target as Element;
      if (alvo.closest(SEM_GESTO) || rolaDeLado(alvo, el)) return;
      // Abas sob o dedo (registradas antes, pois o evento sobe delas até aqui).
      gesto = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, lado: null, dx: 0, abas: abasNoToque.get(e.pointerId), lance: new Lance() };
      gesto.lance.marcar(e.clientX, e.timeStamp);
    };
    const mover = (e: PointerEvent) => {
      if (!gesto || e.pointerId !== gesto.id) return;
      const dx = e.clientX - gesto.x, dy = e.clientY - gesto.y;
      gesto.lance.marcar(e.clientX, e.timeStamp);
      if (gesto.lado === null) {
        if (Math.hypot(dx, dy) < DECISAO_PX) return;
        gesto.lado = Math.abs(dx) > Math.abs(dy);
        // Deslize para um lado em que as abas sob o dedo têm vizinha: o toque é delas.
        if (!gesto.lado || abasFicamCom(gesto.abas, dx)) { gesto = null; return; }
        window.clearTimeout(volta);
        el.setAttribute('data-arrastando', '');
      }
      // Na primeira e na última aba não há para onde ir: o trilho cede pouco (resistência).
      const semVizinha = (dx > 0 && indice === 0) || (dx < 0 && indice === ABAS.length - 1);
      gesto.dx = semVizinha ? dx / 4 : dx;
      el.style.setProperty('--arrasto', `${gesto.dx}px`);
    };
    const soltar = (e: PointerEvent) => {
      if (!gesto || e.pointerId !== gesto.id) return;
      const { dx, lado } = gesto;
      const rapido = gesto.lance.velocidade(e.clientX, e.timeStamp) > VELOCIDADE;
      const destino = indice + (dx < 0 ? 1 : -1);
      if (!lado || !(Math.abs(dx) > el.clientWidth * FRACAO || rapido) || destino < 0 || destino >= ABAS.length) { desistir(); return; }
      gesto = null;
      // A aba nova entra no mesmo quadro em que o arrasto sai: o deslize parte de onde o dedo largou.
      flushSync(() => navigatePage(ABAS[destino]));
      limpar();
    };

    el.addEventListener('pointerdown', apertar);
    el.addEventListener('pointermove', mover);
    el.addEventListener('pointerup', soltar);
    el.addEventListener('pointercancel', desistir);
    return () => {
      el.removeEventListener('pointerdown', apertar);
      el.removeEventListener('pointermove', mover);
      el.removeEventListener('pointerup', soltar);
      el.removeEventListener('pointercancel', desistir);
      window.clearTimeout(volta);
      limpar();
    };
  }, [trilho, indice]);
}
