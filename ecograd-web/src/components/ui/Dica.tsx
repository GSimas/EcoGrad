import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { Info } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Teclas que rolam o balão enquanto o foco está no "i" (o balão, num portal, não recebe Tab). */
const ROLAGEM: Record<string, (el: HTMLElement) => number> = {
  ArrowDown: () => 40, ArrowUp: () => -40,
  PageDown: (el) => el.clientHeight * 0.9, PageUp: (el) => -el.clientHeight * 0.9,
  End: (el) => el.scrollHeight, Home: (el) => -el.scrollHeight,
};

/**
 * Dica "i": junta as instruções de um bloco num só balão, em vez de linhas de
 * letra miúda espalhadas. Abre ao repousar o mouse, ao focar pelo teclado e ao
 * tocar — o toque alterna, porque o Radix Tooltip sozinho não abre no celular.
 * O balão vai para um portal: dentro de uma janela com rolagem ele não é cortado.
 * A altura máxima é o espaço que o Radix mede entre o gatilho e a borda da tela
 * (e ele inverte para cima quando lá sobra mais): com fonte grande ou zoom alto o
 * texto rola dentro do balão em vez de passar da borda, com a barra sempre à vista
 * (as do resto do app somem sozinhas) para mostrar que há mais texto.
 */
export function Dica({ rotulo, children, className }: { rotulo: string; children: ReactNode; className?: string }) {
  const [aberta, setAberta] = useState(false);
  const refBalao = useRef<HTMLDivElement>(null);
  const rolar = (e: KeyboardEvent) => {
    const balao = refBalao.current;
    const passo = aberta && balao && ROLAGEM[e.key];
    if (!passo) return;
    e.preventDefault();
    balao.scrollBy({ top: passo(balao) });
  };
  return <TooltipPrimitive.Provider delayDuration={150}>
    <TooltipPrimitive.Root open={aberta} onOpenChange={setAberta}>
      <TooltipPrimitive.Trigger asChild>
        {/* `preventDefault` nos dois eventos impede o Radix de fechar o balão no
            clique; quem decide é o `setAberta` do toque. */}
        <button type="button" aria-label={rotulo}
          className={cn('eco-metric-help-trigger inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-eco-border text-slate-400', className)}
          onPointerDown={(e) => e.preventDefault()}
          onClick={(e) => { e.preventDefault(); setAberta((v) => !v); }}
          onKeyDown={rolar}>
          <Info size={15} aria-hidden="true" />
        </button>
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content ref={refBalao} data-glass="denso" side="bottom" align="start" sideOffset={6} collisionPadding={12}
          className="eco-dica z-[70] max-h-[min(34rem,var(--radix-tooltip-content-available-height))] max-w-[min(30rem,var(--radix-tooltip-content-available-width))] space-y-2 overflow-y-auto overscroll-contain [--barra-cor:rgb(var(--eco-accent)/.6)] border border-[rgb(var(--control-border))] bg-eco-bg p-3 text-xs leading-relaxed text-slate-200 shadow-xl">
          {children}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  </TooltipPrimitive.Provider>;
}
