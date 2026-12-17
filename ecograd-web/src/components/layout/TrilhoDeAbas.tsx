import { createContext, startTransition, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { ABAS, type Aba } from '@/lib/navigation';
import { useAparencia } from '@/services/aparencia';
import { useGestoDoTrilho } from '@/hooks/useGestoDoTrilho';

/** Se a aba em que o componente mora está na tela. Fora do trilho (barra, UFSCão), sempre sim. */
const AbaAtiva = createContext(true);
export const useAbaAtiva = () => useContext(AbaAtiva);

/** Duração do deslizamento (`--trilho-tempo` em navegacao.css) mais uma folga. */
const DESLIZE_MS = 680;

/**
 * As quatro abas lado a lado, na ordem da barra; o trilho anda só por `transform`.
 * Cada aba rola sozinha e só monta na primeira visita (`montar`, que o App adia
 * enquanto a página pesada monta em fatias); depois fica montada. Em repouso, só a
 * aba da tela fica visível e alcançável: as outras são `inert` e escondidas.
 * Uma geração nova (outra análise carregada) descarta as abas guardadas.
 * No celular, arrastar de lado troca de aba (useGestoDoTrilho).
 */
export function TrilhoDeAbas({ atual, montar, geracao, refAtual, cabecalho, comCabecalho, topo, conteudo }: {
  /** A aba pedida: o trilho começa a andar no clique. */
  atual: Aba;
  /** A aba cuja página já pode montar. */
  montar: Aba;
  geracao: string;
  /** A aba na tela recebe a rolagem e o foco restaurados pelo histórico. */
  refAtual: RefObject<HTMLElement>;
  /** Fica acima do trilho, parado enquanto ele anda; some esmaecendo quando `comCabecalho` é falso (a Home). */
  cabecalho: ReactNode;
  comCabecalho: boolean;
  /** O que abre toda aba (atividades em curso). */
  topo: ReactNode;
  conteudo: (aba: Aba) => ReactNode;
}) {
  const reduzir = useAparencia((s) => s.reduzir);
  const [guardadas, setGuardadas] = useState({ geracao, abas: [montar] as Aba[] });
  if (guardadas.geracao !== geracao) setGuardadas({ geracao, abas: [montar] });
  else if (!guardadas.abas.includes(montar)) setGuardadas({ geracao, abas: [...guardadas.abas, montar] });

  const indice = ABAS.indexOf(atual);
  const trilho = useRef<HTMLDivElement>(null);
  const ultimo = useRef(indice);
  // Enquanto anda, as abas por onde passa ficam desenhadas; em repouso, só a da tela.
  useLayoutEffect(() => {
    const el = trilho.current;
    if (!el || ultimo.current === indice) return;
    const de = ultimo.current;
    ultimo.current = indice;
    if (reduzir) return;
    // Só as páginas entre a origem e o destino aparecem (`data-caminho`): tornar visíveis as
    // quatro, e escondê-las de novo no fim, recalculava duas vezes o estilo de páginas que
    // nem passam pela tela. As marcas de um deslize interrompido ficam até o trilho parar.
    for (let i = Math.min(de, indice); i <= Math.max(de, indice); i++) el.children[i]?.setAttribute('data-caminho', '');
    el.setAttribute('data-movendo', 'caminho');
    const fim = window.setTimeout(() => {
      el.removeAttribute('data-movendo');
      for (const aba of el.children) aba.removeAttribute('data-caminho');
    }, DESLIZE_MS);
    return () => window.clearTimeout(fim);
  }, [indice, reduzir]);
  useGestoDoTrilho(trilho, indice);

  // As vizinhas da aba na tela montam com a página ociosa: no arrasto com o dedo o conteúdo
  // da próxima já está lá, em vez de um vão que só se enche depois de soltar (2026-12-17).
  // Só depois de a aba da tela estar montada (`montar === atual`), para não disputar com ela.
  useEffect(() => {
    if (montar !== atual) return;
    const vizinhas = [ABAS[indice - 1], ABAS[indice + 1]].filter((a): a is Aba => !!a && !guardadas.abas.includes(a));
    if (!vizinhas.length) return;
    const montarVizinhas = () => startTransition(() => setGuardadas((g) => g.geracao !== geracao ? g
      : { geracao, abas: [...g.abas, ...vizinhas.filter((a) => !g.abas.includes(a))] }));
    if (typeof window.requestIdleCallback !== 'function') {
      const t = window.setTimeout(montarVizinhas, 600);
      return () => window.clearTimeout(t);
    }
    const id = window.requestIdleCallback(montarVizinhas, { timeout: 2000 });
    return () => window.cancelIdleCallback(id);
  }, [montar, atual, indice, geracao, guardadas.abas]);

  // O cabeçalho fica por cima do trilho (absoluto), parado enquanto as páginas deslizam; as
  // abas que o têm reservam a altura dele, medida aqui.
  const janela = useRef<HTMLElement>(null);
  const cabecalhoRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const cab = cabecalhoRef.current, main = janela.current;
    if (!cab || !main) return;
    const medir = () => main.style.setProperty('--cabecalho-altura', `${cab.offsetHeight}px`);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(cab);
    return () => ro.disconnect();
  }, []);

  return (
    // `relative`: o véu do fundo (App) é `fixed` e vem antes; sem posição, o cabeçalho
    // ficava por baixo dele, esmaecido e sem receber clique.
    <main ref={janela} id="conteudo-principal" aria-label="Conteúdo principal" className="eco-trilho-janela relative flex h-dvh flex-col">
      <div ref={cabecalhoRef} className="eco-cabecalho" data-recolhido={comCabecalho ? undefined : ''} {...(comCabecalho ? {} : { inert: '' } as Record<string, string>)}>
        {cabecalho}
      </div>
      <div ref={trilho} className="eco-trilho flex min-h-0 flex-1" style={{ '--aba': indice } as CSSProperties}>
        {ABAS.map((aba, i) => {
          const naTela = i === indice;
          // A Home só reserva o cabeçalho quando ele aparece nela (página não encontrada).
          const comEspaco = aba !== 'inicio' || (naTela && comCabecalho);
          return <div key={aba} ref={naTela ? refAtual as RefObject<HTMLDivElement> : undefined} tabIndex={-1} data-aba={aba} data-atual={naTela || undefined}
            data-com-cabecalho={comEspaco || undefined}
            {...(naTela ? {} : { inert: '' } as Record<string, string>)} className="eco-aba focus:outline-none">
            <AbaAtiva.Provider value={naTela}>
              {guardadas.abas.includes(aba) && <>{topo}{conteudo(aba)}</>}
            </AbaAtiva.Provider>
            {/* O fim de toda aba fica livre da barra inferior e do botão do UFSCão. */}
            <div aria-hidden className="eco-espaco-barra shrink-0" />
          </div>;
        })}
      </div>
    </main>
  );
}
