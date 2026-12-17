import { useLayoutEffect, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Library } from 'lucide-react';
import { Card, Dica } from '@/components/ui/primitives';
import type { ConfigIndice } from '@/lib/recorte-remoto';
import { hashesPublicados, NOTA_AUTORES_NO_SABEMOS, resumoPorTipo, type TipoObra } from '@/lib/producao-tese';
import { buscarPaginaDoPrograma, faixaDaPagina, paginasDe, type PaginaDoPrograma, type ProgramaDasColecoes } from '@/lib/producao-programa';
import { FiltroTipo, Obra, TentarNovamente } from './ProducaoDaTese';

const n = (x: number) => x.toLocaleString('pt-BR');

/** O elemento que rola em volta de `el`: o corpo da janela, ou a página fora dela. */
function roladorDe(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement as HTMLElement | null;
}

/**
 * Produção declarada à CAPES por um programa, na página das coleções ligadas a ele pelas teses (ADR 007,
 * etapa 4; docs/VINCULOS-CAPES.md). Diz como a ligação foi feita e que ela não é vínculo documentado.
 * Uma página de 20 por vez, com setas de anterior e próxima, e filtro de tipo no banco: a lista nunca
 * passa de 20 obras na tela (com "mostrar mais" ela só crescia). Falha de consulta nunca aparece como
 * "sem produção".
 */
export function ProducaoDoPrograma({ config, programa, recortada }: { config: ConfigIndice; programa: ProgramaDasColecoes; recortada: boolean }) {
  const [tipo, setTipo] = useState<TipoObra | null>(null);
  const [pagina, setPagina] = useState(0);
  // O que mudou por último: a página troca só com esmaecimento, sem rolar nem deslizar; o tipo, como antes.
  const [mudanca, setMudanca] = useState<'tipo' | 'pagina'>('tipo');
  // Na troca de página a rolagem fica presa ao fundo: guarda a distância até o fim do rolador no clique e a
  // devolve quando a página nova chega, para as setas não saírem do lugar com uma página mais longa ou curta.
  const setas = useRef<HTMLDivElement>(null);
  const ancora = useRef<{ rolador: HTMLElement; ateOFim: number } | null>(null);
  const queryClient = useQueryClient();
  const consulta = useQuery({
    queryKey: ['producao-do-programa', programa.codigo, tipo, pagina],
    queryFn: async ({ signal }) => {
      const r = await buscarPaginaDoPrograma(config, programa.codigo, tipo, pagina, await hashesPublicados(signal), signal);
      if (!r.ok) throw new Error(r.motivo);
      return { ...r.valor, tipo, pagina };
    },
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    retry: false,
  });
  const atual = consulta.data;
  useLayoutEffect(() => {
    if (!ancora.current || !atual || consulta.isPlaceholderData) return;
    const { rolador, ateOFim } = ancora.current;
    rolador.scrollTop = rolador.scrollHeight - ateOFim;
    ancora.current = null;
  }, [atual, consulta.isPlaceholderData]);
  // Totais e contagem por tipo não dependem do filtro nem da página: vindos de qualquer consulta já feita,
  // deixam o filtro na tela mesmo se a de um tipo falhar, e dá para voltar a "Todas".
  const base = atual ?? queryClient.getQueriesData<PaginaDoPrograma>({ queryKey: ['producao-do-programa', programa.codigo] })
    .map(([, d]) => d).find((p) => p !== undefined) ?? null;
  const nome = programa.nomeCapes ?? base?.nome ?? 'programa';
  const tentar = <TentarNovamente consulta={consulta} />;

  // Quantas obras o filtro tem, mesmo se a página pedida falhou: com a falha, as setas ficam, e dá para voltar.
  const filtradas = atual?.filtradas ?? queryClient.getQueriesData<PaginaDoPrograma>({ queryKey: ['producao-do-programa', programa.codigo, tipo] })
    .map(([, d]) => d?.filtradas).find((f) => f !== undefined);
  const total = filtradas === undefined ? 1 : paginasDe(filtradas);
  const irPara = (destino: number) => {
    if (destino < 0 || destino >= total || destino === pagina) return;
    const rolador = roladorDe(setas.current);
    ancora.current = rolador ? { rolador, ateOFim: rolador.scrollHeight - rolador.scrollTop } : null;
    setPagina(destino);
    setMudanca('pagina');
  };
  const mudarTipo = (t: TipoObra | null) => { ancora.current = null; setTipo(t); setPagina(0); setMudanca('tipo'); };
  const porPagina = mudanca === 'pagina';

  return <Card className="space-y-4">
    <header className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-eco-accent/15 text-eco-accent"><Library size={20} aria-hidden="true" /></span>
      <div className="min-w-0">
        <div className="flex items-center gap-2"><h3 className="text-lg font-semibold">{nome} ({programa.codigo})</h3>
          <Dica rotulo={`Como ler: produção declarada à CAPES por ${nome}`}><p>Artigos, trabalhos em anais, livros e capítulos que o programa declarou à CAPES de 2017 a 2024, como foram declarados. A coleção chega ao programa pelas teses: as dela que estão no catálogo de teses da CAPES foram registradas sob este código. Essa ligação foi conferida, mas não é um vínculo documentado: não traz nota nem ficha do programa. Não é ranking, e a lista não é toda a produção das pessoas do programa.</p><p>{NOTA_AUTORES_NO_SABEMOS}</p></Dica>
        </div>
        <p className="text-sm text-slate-400">Produção declarada à CAPES pelo programa</p>
      </div>
    </header>
    <ul className="space-y-1 text-sm text-slate-300">{programa.colecoes.map((c) => <li key={c.colecao}>
      Ligada pelas teses: {n(c.tesesLigadas)} dos {n(c.registros)} registros de <span className="text-slate-200">{c.colecao}</span> são
      teses do catálogo da CAPES{c.anos ? ` (anos-base ${c.anos[0]} a ${c.anos[1]})` : ''} registradas sob este programa.
    </li>)}</ul>
    {recortada && <p className="text-sm text-slate-300">É a produção do programa inteiro, não só a do recorte da análise.</p>}
    <div aria-live="polite" aria-busy={consulta.isFetching}>
      {consulta.isError && !base ? <p className="text-sm text-slate-300">Não foi possível consultar a produção declarada à CAPES agora ({consulta.error.message}). Isso não quer dizer que o programa não tenha produção.{tentar}</p>
        : !base ? <p className="text-sm text-slate-300">Consultando a produção declarada à CAPES…</p>
        : !base.total ? <p className="text-sm text-slate-300">Nenhuma produção declarada à CAPES por este programa de 2017 a 2024.</p>
        : <div className="space-y-4">
          <p className="text-sm text-slate-200">{n(base.total)} {base.total === 1 ? 'obra declarada' : 'obras declaradas'}
            {base.anos && base.anos[0] !== base.anos[1] ? ` de ${base.anos[0]} a ${base.anos[1]}` : base.anos ? ` em ${base.anos[0]}` : ''}: {resumoPorTipo(base.porTipo)}.</p>
          <FiltroTipo contagem={base.porTipo} total={base.total} tipo={tipo} onTipo={mudarTipo} />
          {/* A lista não fala; o filtro e a paginação anunciam o que ela mostra. Enquanto a nova chega, a antiga
              fica: esmaecida na troca de tipo, apagada na troca de página (fade out), e a nova entra por
              `eco-fade-in`, com a rolagem presa ao fundo (pedido do dono). A `key` é o tipo e a página das obras que
              chegaram, e não as dos botões, para a entrada animar a lista certa. */}
          <div>
            {atual ? <div className={`transition-opacity duration-200 ${consulta.isPlaceholderData ? (porPagina ? 'opacity-0' : 'opacity-50') : ''}`}>
              <ul key={`${atual.tipo}:${atual.pagina}`} className={`${porPagina ? 'animate-[eco-fade-in_var(--motion-base)_var(--ease-standard)_both]' : 'eco-step-content'} space-y-3`} aria-live="off">{atual.obras.map((o) => <Obra key={o.id} obra={o} alvo={null} />)}</ul>
            </div>
              : consulta.isError ? <p className="text-sm text-slate-300">Não foi possível trazer estas obras agora ({consulta.error.message}).{tentar}</p>
              : <p className="text-sm text-slate-300">Consultando…</p>}
          </div>
          {filtradas !== undefined && total > 1 && <div ref={setas}><Paginacao pagina={pagina} total={total} faixa={faixaDaPagina(pagina, filtradas)}
            carregando={consulta.isPlaceholderData} onIr={irPara} /></div>}
        </div>}
    </div>
  </Card>;
}

/**
 * Setas de página anterior e próxima, com a faixa no meio. Nas pontas a seta fica `aria-disabled`, e não
 * `disabled`: quem chegou à última página pelo teclado não perde o foco do botão.
 */
function Paginacao({ pagina, total, faixa, carregando, onIr }: {
  pagina: number; total: number; faixa: string; carregando: boolean; onIr: (destino: number) => void;
}) {
  const seta = 'btn min-h-11 min-w-11 shrink-0 gap-1 aria-disabled:cursor-not-allowed aria-disabled:opacity-40';
  const primeira = pagina === 0;
  const ultima = pagina >= total - 1;
  return <nav aria-label="Páginas da produção declarada" className="flex items-center gap-2">
    <button type="button" className={seta} aria-label="Página anterior" aria-disabled={primeira} onClick={() => onIr(pagina - 1)}>
      <ChevronLeft size={18} aria-hidden="true" /><span className="hidden sm:inline">Anterior</span>
    </button>
    <p className="min-w-0 flex-1 text-center text-sm text-slate-300">{carregando ? `Trazendo a página ${n(pagina + 1)}…` : faixa}</p>
    <button type="button" className={seta} aria-label="Próxima página" aria-disabled={ultima} onClick={() => onIr(pagina + 1)}>
      <span className="hidden sm:inline">Próxima</span><ChevronRight size={18} aria-hidden="true" />
    </button>
  </nav>;
}
