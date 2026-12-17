import { useEffect, useRef } from 'react';
import { useAparencia } from '@/services/aparencia';

/**
 * Guia de leitura (Configurações › Acessibilidade): faixa na largura da tela que segue
 * o ponteiro na vertical e escurece o resto, para não perder a linha lida. A posição vai
 * direto ao estilo (`--guia-y`), sem render a cada movimento. Some quando o ponteiro
 * sai da janela.
 */
export function GuiaDeLeitura() {
  const ativa = useAparencia((s) => s.guiaLeitura);
  const faixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ativa) return;
    const mover = (e: PointerEvent) => {
      const el = faixa.current;
      if (!el) return;
      el.style.setProperty('--guia-y', `${e.clientY}px`);
      el.setAttribute('data-visivel', '');
    };
    const sair = () => faixa.current?.removeAttribute('data-visivel');
    window.addEventListener('pointermove', mover, { passive: true });
    document.documentElement.addEventListener('pointerleave', sair);
    return () => {
      window.removeEventListener('pointermove', mover);
      document.documentElement.removeEventListener('pointerleave', sair);
    };
  }, [ativa]);
  return ativa ? <div ref={faixa} aria-hidden className="eco-guia-leitura" /> : null;
}

const VLIBRAS_APP = 'https://vlibras.gov.br/app';
const ID_SCRIPT = 'eco-vlibras-script';
/** O que o VLibras põe na página: o botão (num shadow root) e, depois do clique, o avatar. */
const PECAS_VLIBRAS = ['vlibras-access-wrapper', 'vlibras-app-root'];

type JanelaVLibras = Window & { VLibras?: { Widget: new (app: string) => unknown } };

/**
 * Widget VLibras (governo federal), que traduz o texto para Libras com um avatar. Só é
 * baixado quando a pessoa liga o interruptor: até lá nenhum pedido sai para
 * vlibras.gov.br. Desligar esconde o botão e o avatar (o script, já carregado, fica).
 *
 * O carregador atual (7.12) monta o próprio botão quando o documento já carregou, sem a
 * marcação `[vw]` das versões antigas; `new VLibras.Widget(app)` só fixa o endereço.
 */
export function VLibras() {
  const ativo = useAparencia((s) => s.vlibras);
  useEffect(() => {
    for (const id of PECAS_VLIBRAS) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (ativo) el.style.removeProperty('display');
      else el.style.setProperty('display', 'none', 'important');
    }
    if (!ativo || document.getElementById(ID_SCRIPT)) return;
    const script = document.createElement('script');
    script.id = ID_SCRIPT;
    script.src = `${VLIBRAS_APP}/vlibras-plugin.js`;
    script.async = true;
    script.onload = () => {
      const janela = window as JanelaVLibras;
      if (janela.VLibras) new janela.VLibras.Widget(VLIBRAS_APP);
    };
    document.head.appendChild(script);
  }, [ativo]);
  return null;
}
