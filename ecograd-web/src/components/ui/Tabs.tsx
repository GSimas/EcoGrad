import { useSessionField } from '@/hooks/useSessionField';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '@/lib/utils';
import { abasFicamCom, abasNoToque, Lance, rolaDeLado, SEM_GESTO, type LadosDasAbas } from '@/lib/gesto-abas';

export interface AbaDef {
  valor: string;
  rotulo: ReactNode;
  conteudo: ReactNode;
}

/** Abas Radix com o visual do Sabemos (equivalente ao `st.tabs`). */
export function Tabs({
  abas,
  padrao,
  valor,
  onValorChange,
  className,
  chaveSessao,
}: {
  abas: readonly AbaDef[];
  padrao?: string;
  valor?: string;
  onValorChange?: (v: string) => void;
  className?: string;
  /**
   * Identidade estável do grupo de abas. Sem ela a chave vem da lista de
   * valores, e um grupo que oculta abas conforme o recorte trocaria de chave a
   * cada item — perdendo a aba escolhida ao navegar entre dossiês.
   */
  chaveSessao?: string;
}) {
  const [saved, setSaved] = useSessionField('tabs.' + (chaveSessao ?? abas.map((a) => a.valor).join('|')), padrao ?? abas[0]?.valor);
  const atual = valor ?? (abas.some((a) => a.valor === saved) ? saved : abas[0]?.valor);
  const trilho = useTrilhoDeAbas(atual);
  const raiz = useRef<HTMLDivElement>(null);
  // Troca de aba desliza como as páginas: a nova entra do lado da vizinha e a que sai
  // segue montada (`forceMount`) até sair pelo outro lado. `sentido` fica marcado depois
  // (tirá-lo trocaria a animação do painel e o faria subir de novo).
  const [sentido, setSentido] = useState<'proxima' | 'anterior' | null>(null);
  const [saida, setSaida] = useState<{ valor: string; topo: number } | null>(null);
  // Vizinha montada durante o arrasto, colada ao lado do painel e seguindo o dedo.
  const [vizinha, setVizinha] = useState<{ valor: string; lado: 'proxima' | 'anterior' } | null>(null);
  useEffect(() => {
    if (!saida) return;
    const t = window.setTimeout(() => setSaida(null), SAIDA_MS);
    return () => window.clearTimeout(t);
  }, [saida]);
  const mudar = (v: string) => {
    if (v === atual) return;
    const de = abas.findIndex((a) => a.valor === atual);
    const para = abas.findIndex((a) => a.valor === v);
    setSentido(para > de ? 'proxima' : 'anterior');
    const painel = raiz.current && painelAtivo(raiz.current);
    if (atual && painel && raiz.current && document.documentElement.dataset.movimento !== 'reduzido') setSaida({ valor: atual, topo: topoNaRaiz(raiz.current, painel) });
    setVizinha(null);
    setSaved(v);
    onValorChange?.(v);
  };
  useGestoDasAbas(raiz, abas.map((a) => a.valor), atual, mudar, setVizinha);
  return (
    <TabsPrimitive.Root
      ref={raiz}
      defaultValue={padrao ?? abas[0]?.valor}
      value={atual}
      onValueChange={(v) => mudar(v)}
      data-sentido={sentido ?? undefined}
      data-deslizando={saida ? '' : undefined}
      data-vizinha={vizinha?.lado}
      style={saida ? { '--aba-topo': `${saida.topo}px` } as CSSProperties : undefined}
      className={cn('eco-tabs w-full', className)}
    >
      {/* No celular as abas ficam numa linha só, com rolagem lateral: empilhadas,
          cinco abas comiam meia tela antes do conteúdo. A partir de `sm` voltam a quebrar. */}
      <TabsPrimitive.List ref={trilho} className="eco-abas-trilho mb-4 flex gap-1 border-b border-eco-border max-sm:overflow-x-auto max-sm:overscroll-x-contain sm:flex-wrap">
        {abas.map((a) => (
          <TabsPrimitive.Trigger
            key={a.valor}
            value={a.valor}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-t-lg border-b-2 border-transparent px-4 py-2 text-sm font-medium
              text-slate-400 transition hover:text-slate-200 max-sm:min-h-11 max-sm:px-3 sm:-mb-px
              data-[state=active]:border-eco-accent data-[state=active]:text-eco-accent"
          >
            {a.rotulo}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {abas.map((a) => (
        <TabsPrimitive.Content key={a.valor} value={a.valor} forceMount={a.valor === saida?.valor || a.valor === vizinha?.valor ? true : undefined}
          className="eco-tab-content focus:outline-none">
          {a.conteudo}
        </TabsPrimitive.Content>
      ))}
    </TabsPrimitive.Root>
  );
}

/** Duração do deslize (`--trilho-tempo`, navegacao.css) mais uma folga. */
const SAIDA_MS = 680;

/** O painel da aba ativa: filho direto da raiz, para não pegar o de abas aninhadas. */
const painelAtivo = (raiz: HTMLElement) => [...raiz.children].find((c): c is HTMLElement =>
  c instanceof HTMLElement && c.getAttribute('role') === 'tabpanel' && c.dataset.state === 'active');

/**
 * Onde o painel começa, medido da raiz. Não `offsetTop`: a raiz só vira `position:
 * relative` durante o deslize, e antes disso o `offsetTop` vinha de um ancestral (a
 * janela), o que punha a vizinha e o painel que sai mais abaixo que o lugar certo.
 */
const topoNaRaiz = (raiz: HTMLElement, painel: HTMLElement) =>
  painel.getBoundingClientRect().top - raiz.getBoundingClientRect().top - raiz.clientTop;

/** Fração da largura, ou velocidade ao soltar (px/ms), que troca de aba. */
const FRACAO_ABA = 0.2;
const VELOCIDADE_ABA = 0.45;
const DECISAO_ABA_PX = 10;

/**
 * Deslizar o dedo para o lado troca para a aba vizinha, em tempo real como as páginas:
 * assim que o gesto é lateral a vizinha é montada colada ao lado (`data-vizinha`) e as
 * duas seguem o dedo (`--aba-arrasto`, na raiz). Ao soltar, passam para a vizinha
 * partindo de onde o dedo largou, ou voltam ao lugar (`data-voltando` anima a variável,
 * registrada com `@property` no index.css). Sem vizinha naquele lado, o toque fica com quem está por fora: outro grupo de
 * abas ou as páginas do app (`abasNoToque`, em lib/gesto-abas).
 */
function useGestoDasAbas(
  raiz: RefObject<HTMLDivElement>, valores: readonly string[], atual: string | undefined,
  mudar: (v: string) => void, mostrarVizinha: (v: { valor: string; lado: 'proxima' | 'anterior' } | null) => void,
) {
  // Os ouvintes ficam presos uma vez; o estado mais novo chega por ref.
  const vivo = useRef({ valores, atual, mudar, mostrarVizinha });
  vivo.current = { valores, atual, mudar, mostrarVizinha };
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    let gesto: { id: number; x: number; y: number; t: number; lado: boolean | null; dx: number; lados: LadosDasAbas; interno?: LadosDasAbas; vizinha?: string; lance: Lance } | null = null;
    let volta = 0;
    const arrastar = (px: number) => el.style.setProperty('--aba-arrasto', `${px}px`);
    const limpar = () => {
      el.removeAttribute('data-arrastando');
      el.removeAttribute('data-voltando');
      el.style.removeProperty('--aba-arrasto');
    };

    const apertar = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !e.isPrimary || gesto) return;
      const alvo = e.target as Element;
      if (alvo.closest(SEM_GESTO) || rolaDeLado(alvo, el)) return;
      const { valores: vs, atual: a } = vivo.current;
      const i = vs.indexOf(a ?? '');
      if (i < 0 || vs.length < 2) return;
      const lados = { anterior: i > 0, proxima: i < vs.length - 1 };
      // Um grupo de abas dentro deste já se registrou: somamos os lados e cedemos a ele.
      const interno = abasNoToque.get(e.pointerId);
      abasNoToque.set(e.pointerId, { anterior: lados.anterior || !!interno?.anterior, proxima: lados.proxima || !!interno?.proxima });
      gesto = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, lado: null, dx: 0, lados, interno, lance: new Lance() };
      gesto.lance.marcar(e.clientX, e.timeStamp);
    };
    const mover = (e: PointerEvent) => {
      if (!gesto || e.pointerId !== gesto.id) return;
      const dx = e.clientX - gesto.x, dy = e.clientY - gesto.y;
      gesto.lance.marcar(e.clientX, e.timeStamp);
      if (gesto.lado === null) {
        if (Math.hypot(dx, dy) < DECISAO_ABA_PX) return;
        gesto.lado = Math.abs(dx) > Math.abs(dy);
        // De pé é rolagem; de lado para onde não há vizinha (ou onde o grupo de dentro tem) não é nosso.
        if (!gesto.lado || abasFicamCom(gesto.interno, dx) || !abasFicamCom(gesto.lados, dx)) { gesto = null; return; }
        window.clearTimeout(volta);
        limpar();
        const painel = painelAtivo(el);
        if (painel) el.style.setProperty('--aba-topo', `${topoNaRaiz(el, painel)}px`);
        el.setAttribute('data-arrastando', '');
      }
      // A vizinha do lado para onde o dedo vai; sem ela (voltou para o outro lado), resistência.
      const { valores: vs, atual: a, mostrarVizinha } = vivo.current;
      const lado = dx < 0 ? 'proxima' : 'anterior';
      const vizinha = vs[vs.indexOf(a ?? '') + (dx < 0 ? 1 : -1)];
      if (vizinha !== gesto.vizinha) { gesto.vizinha = vizinha; mostrarVizinha(vizinha ? { valor: vizinha, lado } : null); }
      gesto.dx = vizinha ? dx : dx / 4;
      arrastar(gesto.dx);
    };
    const soltar = (e: PointerEvent) => {
      abasNoToque.delete(e.pointerId);
      if (!gesto || e.pointerId !== gesto.id) return;
      const { dx, lado, lance } = gesto;
      gesto = null;
      if (!lado) return;
      const rapido = lance.velocidade(e.clientX, e.timeStamp) > VELOCIDADE_ABA;
      const { valores: vs, atual: a, mudar: m, mostrarVizinha } = vivo.current;
      const destino = vs[vs.indexOf(a ?? '') + (dx < 0 ? 1 : -1)];
      if (destino && (Math.abs(dx) > el.clientWidth * FRACAO_ABA || rapido)) {
        // A vizinha vira a ativa no mesmo quadro: as duas seguem de onde o dedo largou
        // (`--aba-arrasto` fica até o fim do deslize).
        el.removeAttribute('data-arrastando');
        flushSync(() => m(destino));
        volta = window.setTimeout(limpar, SAIDA_MS);
        return;
      }
      // Não chegou: as duas voltam ao lugar, deslizando, e a vizinha é desmontada.
      el.setAttribute('data-voltando', '');
      arrastar(0);
      volta = window.setTimeout(() => { limpar(); mostrarVizinha(null); }, 300);
    };
    const cancelar = (e: PointerEvent) => {
      abasNoToque.delete(e.pointerId);
      if (!gesto || e.pointerId !== gesto.id) return;
      gesto = null;
      limpar();
      vivo.current.mostrarVizinha(null);
    };

    el.addEventListener('pointerdown', apertar);
    el.addEventListener('pointermove', mover);
    el.addEventListener('pointerup', soltar);
    el.addEventListener('pointercancel', cancelar);
    return () => {
      el.removeEventListener('pointerdown', apertar);
      el.removeEventListener('pointermove', mover);
      el.removeEventListener('pointerup', soltar);
      el.removeEventListener('pointercancel', cancelar);
      window.clearTimeout(volta);
    };
  }, [raiz]);
}

/**
 * Mantém a aba ativa à vista no trilho rolável e marca as pontas em que ainda há
 * abas escondidas (`data-mais-inicio`, `data-mais-fim`), que o CSS esmaece para
 * sugerir a rolagem.
 */
function useTrilhoDeAbas(ativa: string | undefined, seletorAtivo = '[role="tab"][data-state="active"]') {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const marcar = () => {
      const sobra = el.scrollWidth - el.clientWidth;
      el.toggleAttribute('data-mais-inicio', sobra > 1 && el.scrollLeft > 1);
      el.toggleAttribute('data-mais-fim', sobra > 1 && el.scrollLeft < sobra - 1);
    };
    marcar();
    el.addEventListener('scroll', marcar, { passive: true });
    const ro = new ResizeObserver(marcar);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', marcar); ro.disconnect(); };
  }, []);
  useEffect(() => {
    const el = ref.current;
    const aba = el?.querySelector<HTMLElement>(seletorAtivo);
    if (!el || !aba || el.scrollWidth <= el.clientWidth) return;
    // Só o trilho rola: `scrollIntoView` arrastaria a página (ou o diálogo) junto.
    const alvo = aba.offsetLeft - (el.clientWidth - aba.offsetWidth) / 2;
    el.scrollTo({ left: Math.max(0, alvo), behavior: 'smooth' });
  }, [ativa, seletorAtivo]);
  return ref;
}

/** Grupo de opções horizontais (equivalente ao `st.radio(horizontal=True)`). */
export function GrupoOpcoes<T extends string>({
  opcoes,
  valor,
  onChange,
  rotulo,
  aoApontar,
}: {
  opcoes: readonly T[];
  valor: T;
  onChange: (v: T) => void;
  rotulo?: string;
  /** Mouse sobre a opção ou foco nela — por exemplo, para adiantar o que ela vai abrir. */
  aoApontar?: (v: T) => void;
}) {
  const trilho = useTrilhoDeAbas(valor, '[aria-pressed="true"]');
  return (
    <div className="space-y-1.5">
      {rotulo && <p className="text-xs uppercase tracking-wide text-slate-400">{rotulo}</p>}
      {/* No celular, uma linha com rolagem lateral, como as abas: quebrando, a última
          opção ficava sozinha numa segunda linha ("Temas" no Motor de Busca). */}
      <div ref={trilho} role="group" aria-label={rotulo}
        className="eco-abas-trilho flex gap-1 rounded-lg border border-eco-border bg-eco-panel/60 p-1 max-sm:overflow-x-auto max-sm:overscroll-x-contain sm:flex-wrap">
        {opcoes.map((o) => (
          <button
            key={o}
            type="button"
            onClick={() => onChange(o)}
            onPointerEnter={aoApontar && (() => aoApontar(o))}
            onFocus={aoApontar && (() => aoApontar(o))}
            aria-pressed={o === valor}
            className={cn(
              'shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition max-sm:min-h-11',
              o === valor
                ? 'bg-eco-action text-eco-on-action'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200',
            )}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}
