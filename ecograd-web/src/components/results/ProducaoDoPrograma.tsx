import { useState } from 'react';
import { keepPreviousData, useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Library } from 'lucide-react';
import { Card, Dica } from '@/components/ui/primitives';
import type { ConfigIndice } from '@/lib/recorte-remoto';
import { hashesPublicados, resumoPorTipo, rotuloMostrarMais, type TipoObra } from '@/lib/producao-tese';
import { buscarPaginaDoPrograma, POR_PAGINA, type PaginaDoPrograma, type ProgramaDasColecoes } from '@/lib/producao-programa';
import { FiltroTipo, Obra, TentarNovamente } from './ProducaoDaTese';

const n = (x: number) => x.toLocaleString('pt-BR');

/**
 * Produção declarada à CAPES por um programa, na página das coleções ligadas a ele pelas teses (ADR 007,
 * etapa 4; docs/VINCULOS-CAPES.md). Diz como a ligação foi feita e que ela não é vínculo documentado.
 * Páginas de 20, filtro de tipo no banco. Falha de consulta nunca aparece como "sem produção".
 */
export function ProducaoDoPrograma({ config, programa, recortada }: { config: ConfigIndice; programa: ProgramaDasColecoes; recortada: boolean }) {
  const [tipo, setTipo] = useState<TipoObra | null>(null);
  const queryClient = useQueryClient();
  const consulta = useInfiniteQuery({
    queryKey: ['producao-do-programa', programa.codigo, tipo],
    queryFn: async ({ pageParam, signal }) => {
      const r = await buscarPaginaDoPrograma(config, programa.codigo, tipo, pageParam, await hashesPublicados(signal), signal);
      if (!r.ok) throw new Error(r.motivo);
      return { ...r.valor, tipo };
    },
    initialPageParam: 0,
    getNextPageParam: (ultima, paginas) => (paginas.length * POR_PAGINA < ultima.filtradas ? paginas.length : undefined),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    retry: false,
  });
  const primeira = consulta.data?.pages[0];
  const obras = consulta.data?.pages.flatMap((p) => p.obras) ?? [];
  // Totais e contagem por tipo não dependem do filtro: vindos de qualquer filtro já consultado, deixam o
  // filtro na tela mesmo se a consulta de um tipo falhar, e dá para voltar a "Todas".
  const base = primeira ?? queryClient.getQueriesData<InfiniteData<PaginaDoPrograma>>({ queryKey: ['producao-do-programa', programa.codigo] })
    .map(([, d]) => d?.pages[0]).find((p) => p !== undefined) ?? null;
  const nome = programa.nomeCapes ?? base?.nome ?? 'programa';
  const restantes = primeira ? primeira.filtradas - obras.length : 0;
  const tentar = <TentarNovamente consulta={consulta} />;

  return <Card className="space-y-4">
    <header className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-eco-accent/15 text-eco-accent"><Library size={20} aria-hidden="true" /></span>
      <div className="min-w-0">
        <div className="flex items-center gap-2"><h3 className="text-lg font-semibold">{nome} ({programa.codigo})</h3>
          <Dica rotulo={`Como ler: produção declarada à CAPES por ${nome}`}><p>Artigos, trabalhos em anais, livros e capítulos que o programa declarou à CAPES de 2017 a 2024, como foram declarados. A coleção chega ao programa pelas teses: as dela que estão no catálogo de teses da CAPES foram registradas sob este código. Essa ligação foi conferida, mas não é um vínculo documentado: não traz nota nem ficha do programa. Não é ranking, e a lista não é toda a produção das pessoas do programa.</p></Dica>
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
          <FiltroTipo contagem={base.porTipo} total={base.total} tipo={tipo} onTipo={setTipo} />
          {/* A lista não fala; o filtro anuncia o que ela mostra. Enquanto a nova chega, a antiga fica, esmaecida;
              a `key` é o tipo das obras que chegaram, e não o do botão, para a entrada animar a lista certa. */}
          {primeira ? <div className={`transition-opacity duration-200 ${consulta.isPlaceholderData ? 'opacity-50' : ''}`}>
            <ul key={primeira.tipo} className="eco-step-content space-y-3" aria-live="off">{obras.map((o) => <Obra key={o.id} obra={o} alvo={null} />)}</ul>
          </div>
            : consulta.isError ? <p className="text-sm text-slate-300">Não foi possível trazer estas obras agora ({consulta.error.message}).{tentar}</p>
            : <p className="text-sm text-slate-300">Consultando…</p>}
          {consulta.isError && primeira && <p className="text-sm text-slate-300">Não foi possível trazer mais obras agora ({consulta.error.message}).</p>}
          {restantes > 0 && <button type="button" className="btn min-h-11" disabled={consulta.isFetchingNextPage} onClick={() => void consulta.fetchNextPage()}>
            {consulta.isFetchingNextPage ? 'Trazendo mais obras…' : rotuloMostrarMais(restantes, POR_PAGINA)}
          </button>}
        </div>}
    </div>
  </Card>;
}
