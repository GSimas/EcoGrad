import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { House, LayoutDashboard, Microscope, Search, type LucideIcon } from 'lucide-react';
import { abaDaPagina, type Aba } from '@/lib/navigation';
import { navigatePage, useNavigation } from '@/services/navigation';
import { useSabemosStore } from '@/stores/useSabemosStore';
import { cn } from '@/lib/utils';

/** Os itens da barra, na ordem de `ABAS` (lib/navigation), que é a do trilho. */
const ITENS: readonly { aba: Aba; rotulo: string; icone: LucideIcon }[] = [
  { aba: 'inicio', rotulo: 'Home', icone: House },
  { aba: 'dashboard', rotulo: 'Dashboard', icone: LayoutDashboard },
  { aba: 'busca', rotulo: 'Motor de Busca', icone: Search },
  { aba: 'avancada', rotulo: 'Análise avançada', icone: Microscope },
];

/**
 * Navegação principal: barra de vidro no rodapé, centralizada. Só ícones; o nome
 * vai no `title` e no leitor de tela. O destaque desliza até a aba no clique, no
 * tempo do trilho. Inerte enquanto uma coleção baixa, como a apresentação: sair no
 * meio do download deixaria a análise sem a base pedida.
 */
export function BarraInferior() {
  const atual = abaDaPagina(useNavigation((s) => s.page));
  const carregando = useSabemosStore((s) => s.carregando);
  const barra = useRef<HTMLElement>(null);
  // Círculo perfeito: diâmetro do menor lado do item, centrado nele. O item é mais
  // largo que alto a partir de `sm` (3,5 × 3rem) e mais alto que largo abaixo de 420 px.
  // Os quatro itens são medidos de uma vez, e de novo só quando a barra muda de tamanho
  // (largura da tela, fonte). Medir o item da vez a cada navegação lia `offsetWidth` logo
  // depois de o React trocar a página: o navegador era obrigado a recalcular ali, dentro do
  // clique, o estilo e o layout da página inteira (200 ms de 340 a CPU 4×, 2026-12-17).
  const [medidas, setMedidas] = useState<{ itens: Partial<Record<Aba, { x: number; y: number; diametro: number }>>; pronto: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = barra.current;
    if (!el) return;
    const medir = () => {
      const itens: Partial<Record<Aba, { x: number; y: number; diametro: number }>> = {};
      for (const item of el.querySelectorAll<HTMLElement>('[data-aba]')) {
        const diametro = Math.min(item.offsetWidth, item.offsetHeight);
        itens[item.dataset.aba as Aba] = {
          x: item.offsetLeft + (item.offsetWidth - diametro) / 2,
          y: item.offsetTop + (item.offsetHeight - diametro) / 2,
          diametro,
        };
      }
      setMedidas((antes) => ({ itens, pronto: antes !== null }));
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, []);
  const destaque = medidas?.itens[atual];
  return (
    <nav ref={barra} aria-label="Navegação principal" data-glass
      className="eco-barra-inferior fixed left-1/2 z-30 flex -translate-x-1/2 gap-1 rounded-full border border-eco-border bg-eco-panel/95 p-1.5 shadow-xl print:hidden">
      {destaque && <span aria-hidden className="eco-barra-destaque" data-pronto={medidas?.pronto || undefined}
        style={{ '--destaque-x': `${destaque.x}px`, '--destaque-y': `${destaque.y}px`, '--destaque-diametro': `${destaque.diametro}px` } as CSSProperties} />}
      {ITENS.map(({ aba, rotulo, icone: Icone }) => (
        <button key={aba} type="button" data-aba={aba} disabled={carregando} aria-label={rotulo} title={rotulo}
          aria-current={atual === aba ? 'page' : undefined}
          onClick={() => { if (atual !== aba) navigatePage(aba); }}
          className={cn('eco-barra-item relative flex h-12 w-12 items-center justify-center rounded-full text-slate-300 disabled:opacity-50 sm:w-14',
            atual === aba && 'text-eco-accent')}>
          <Icone size={22} aria-hidden />
        </button>
      ))}
    </nav>
  );
}
