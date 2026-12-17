import { Fragment, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Book, BookOpenText, ExternalLink, Layers, Library, Newspaper, Presentation, type LucideIcon } from 'lucide-react';
import { Card, Dica } from '@/components/ui/primitives';
import type { ConfigIndice } from '@/lib/recorte-remoto';
import {
  anuncioDoFiltro, buscarProducaoDaTese, comoFoiLigada, contarPorTipo, filtrarPorTipo, hashesPublicados, NOTA_AUTORES_NO_SABEMOS, papelDoAutor,
  procedencia, resumoPorTipo, ROTULO_TIPO, type AutorDeclarado, type ObraDaTese, type ProducaoDaTese as Producao, type TipoObra,
} from '@/lib/producao-tese';
import { abrirPessoaPeloNome } from '@/services/abrir-item';
import { detectarIdioma } from '@/lib/idioma';
import { buscarResumo, descreverOpenAlex, openAlexDaObra } from '@/lib/obra-openalex';

/** Quantas obras aparecem antes de "mostrar todas": a tese com mais produção tem 59. */
const INICIAIS = 8;

/**
 * Produção declarada à CAPES ligada a esta tese (ADR 007, etapa 4). O programa
 * declara a obra e diz a que tese ela se liga; a ponte liga a tese da CAPES a
 * este registro do RI. Falha de consulta nunca aparece como "sem produção".
 */
export function ProducaoDaTese({ config, url }: { config: ConfigIndice; url: string }) {
  const consulta = useQuery({
    queryKey: ['producao-da-tese', url],
    // Lança: devolvida como dado, a falha ficaria no cache até recarregar a página.
    queryFn: async ({ signal }) => {
      const r = await buscarProducaoDaTese(config, url, await hashesPublicados(signal), signal);
      if (!r.ok) throw new Error(r.motivo);
      return r.producao;
    },
    staleTime: Infinity,
    retry: false,
  });
  return <Card className="space-y-4">
    <header className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-eco-accent/15 text-eco-accent"><Library size={20} aria-hidden="true" /></span>
      <div className="flex items-center gap-2"><h3 className="text-lg font-semibold">Produção declarada à CAPES</h3>
        <Dica rotulo="Como ler: produção declarada à CAPES"><p>Artigos, trabalhos em anais, livros e capítulos que um programa de pós-graduação declarou à CAPES, de 2017 a 2024, como ligados a esta tese ou dissertação. Vêm dos Dados Abertos da CAPES, como foram declarados: a lista não é toda a produção do autor, e títulos e nomes reproduzem a declaração.</p><p>{NOTA_AUTORES_NO_SABEMOS}</p></Dica>
      </div>
    </header>
    <div aria-live="polite">
      {consulta.isError ? <p className="text-sm text-slate-300">Não foi possível consultar a produção declarada à CAPES agora ({consulta.error.message}). Isso não quer dizer que o trabalho não tenha produção.<TentarNovamente consulta={consulta} /></p>
        : !consulta.data ? <p className="text-sm text-slate-300">Consultando a produção declarada à CAPES…</p>
        : <Conteudo producao={consulta.data} />}
    </div>
  </Card>;
}

/** Repete a consulta que falhou. */
export function TentarNovamente({ consulta }: { consulta: { isFetching: boolean; refetch: () => unknown } }) {
  return <button type="button" className="btn ml-2 min-h-11" disabled={consulta.isFetching} onClick={() => void consulta.refetch()}>Tentar novamente</button>;
}

function Conteudo({ producao }: { producao: Producao }) {
  const [todas, setTodas] = useState(false);
  const [tipo, setTipo] = useState<TipoObra | null>(null);
  const { teses, obras } = producao;
  if (!teses.length) return <p className="text-sm text-slate-300">Este registro não foi ligado a nenhuma tese ou dissertação do catálogo da CAPES de 2017 a 2024. Sem essa ligação, a produção declarada não pode ser associada a ele.</p>;
  const filtradas = filtrarPorTipo(obras, tipo);
  const visiveis = todas ? filtradas : filtradas.slice(0, INICIAIS);
  const contagem = contarPorTipo(obras);
  return <div className="space-y-4">
    <ul className="space-y-1 text-sm text-slate-300">{teses.map((t) => <li key={`${t.programa}:${t.ano}`}>
      Na CAPES: trabalho de {t.programa_nome ?? 'programa'} ({t.programa}), ano-base {t.ano}. {comoFoiLigada(t)}
    </li>)}</ul>
    {teses.some((t) => t.conferencia === 'duvida') && <p className="info flex items-start gap-2 text-sm">
      <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>A ligação entre este registro e o trabalho da CAPES foi conferida à mão e ficou em dúvida. Confira a produção abaixo antes de atribuí-la a este trabalho.</span>
    </p>}
    {!obras.length ? <p className="text-sm text-slate-300">Nenhuma produção declarada à CAPES está ligada a este trabalho.</p> : <>
      <p className="text-sm text-slate-200">{obras.length.toLocaleString('pt-BR')} {obras.length === 1 ? 'obra ligada' : 'obras ligadas'} a este trabalho: {resumoPorTipo(contagem)}.</p>
      <FiltroTipo contagem={contagem} total={obras.length} tipo={tipo} onTipo={(t) => { setTipo(t); setTodas(false); }} />
      <ul key={tipo} className="eco-step-content space-y-3" aria-live="off">{visiveis.map((o) => <Obra key={o.id} obra={o} />)}</ul>
      {filtradas.length > INICIAIS && <button type="button" className="btn min-h-11" aria-expanded={todas} onClick={() => setTodas((v) => !v)}>
        {todas ? 'Mostrar só as primeiras' : `Mostrar todas as ${filtradas.length} obras`}
      </button>}
    </>}
  </div>;
}

/** Ícone de cada tipo no filtro: periódico, evento, livro e capítulo (livro aberto). */
const ICONE_TIPO: Record<TipoObra, LucideIcon> = { artigo: Newspaper, anais: Presentation, livro: Book, capitulo: BookOpenText };

/**
 * Botões para ver só um tipo de obra; só aparecem com dois tipos ou mais. Um botão
 * apertado por vez (`aria-pressed`): "Todas" desfaz o filtro.
 */
export function FiltroTipo({ contagem, total, tipo, onTipo }: {
  contagem: ReturnType<typeof contarPorTipo>; total: number; tipo: TipoObra | null; onTipo: (t: TipoObra | null) => void;
}) {
  if (contagem.length < 2) return null;
  return <div role="group" aria-label="Filtrar por tipo de obra" className="flex flex-wrap gap-2">
    <p className="sr-only">{anuncioDoFiltro(tipo, tipo ? contagem.find(([t]) => t === tipo)?.[1] ?? 0 : total, total)}</p>
    <button type="button" className="btn min-h-11 gap-2" aria-pressed={tipo === null} onClick={() => onTipo(null)}>
      <Layers size={16} aria-hidden="true" className="shrink-0" />Todas ({total.toLocaleString('pt-BR')})
    </button>
    {contagem.map(([t, n]) => { const Icone = ICONE_TIPO[t]; return <button key={t} type="button" className="btn min-h-11 gap-2" aria-pressed={tipo === t} onClick={() => onTipo(t)}>
      <Icone size={16} aria-hidden="true" className="shrink-0" />{ROTULO_TIPO[t][1]} ({n.toLocaleString('pt-BR')})
    </button>; })}
  </div>;
}

/**
 * Uma obra declarada, com a procedência da decisão 7. `alvo` diz a que a obra está
 * ligada nesta página ("este trabalho", "esta pessoa"); na página do programa, `null`.
 */
export function Obra({ obra, alvo = 'este trabalho' }: { obra: ObraDaTese; /** `null`: todas as declarações estão listadas, nada a explicar. */ alvo?: string | null }) {
  const openalex = openAlexDaObra(obra);
  const doi = obra.doi ?? openalex?.doi;
  return <li className="space-y-1.5 rounded-lg border border-eco-border bg-eco-bg/35 p-3">
    <p className="text-[.68rem] font-semibold uppercase tracking-wide text-slate-400">{ROTULO_TIPO[obra.tipo][0]} · {obra.ano}</p>
    <p className="break-words text-sm font-medium text-slate-100">{obra.titulo}</p>
    {obra.veiculo && <p className="break-words text-xs text-slate-300">{obra.tipo === 'capitulo' ? 'No livro: ' : obra.tipo === 'anais' ? 'Evento: ' : obra.tipo === 'livro' ? 'Editora: ' : 'Periódico: '}{obra.veiculo}</p>}
    {obra.autores.length > 0 && <p className="break-words text-xs leading-6 text-slate-300">Autoria declarada: {obra.autores.map((a, i) => <Fragment key={i}>{i > 0 && '; '}<NomeDoAutor autor={a} /></Fragment>)}</p>}
    <p className="text-xs text-slate-400">Declarado à CAPES por {obra.declarada_por.map(procedencia).join('; ')}.
      {alvo && obra.declaracoes > obra.declarada_por.length && ` A CAPES recebeu ${obra.declaracoes} declarações desta obra; ${obra.declarada_por.length === 1 ? 'só a citada aqui a liga' : 'só as citadas aqui a ligam'} a ${alvo}.`}
      {obra.glosada && ' A CAPES desconsiderou esta declaração na avaliação (glosa).'}</p>
    {openalex?.retratado && <p className="info flex items-start gap-2 text-xs"><AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /><span>O OpenAlex marca esta obra como retratada.</span></p>}
    {openalex && <p className="text-xs text-slate-300">{descreverOpenAlex(openalex)}</p>}
    <div className="flex flex-wrap items-center gap-x-4">
      {doi && <LinkExterno href={`https://doi.org/${doi}`}>DOI {doi}{!obra.doi && ' (do OpenAlex)'}</LinkExterno>}
      {openalex?.url && <LinkExterno href={openalex.url}>Ler em acesso aberto</LinkExterno>}
      {openalex && <LinkExterno href={`https://openalex.org/${openalex.id}`}>Ver no OpenAlex</LinkExterno>}
    </div>
    {openalex?.resumo && <ResumoDoOpenAlex id={openalex.id} />}
  </li>;
}

/**
 * Um autor como foi declarado. Com par no Sabemos (`sabemos`), o nome abre a pessoa; o papel fica fora do link.
 * Botão em linha, no meio da frase (a exceção de alvo em linha da WCAG 2.5.8); a altura da linha dá 24 px.
 */
function NomeDoAutor({ autor }: { autor: AutorDeclarado }) {
  const papel = papelDoAutor(autor.tipo);
  const sabemos = autor.sabemos;
  return <>{sabemos
    ? <button type="button" title={`Abrir “${sabemos}” no Sabemos`} onClick={() => abrirPessoaPeloNome(sabemos)}
      className="inline break-words text-left text-eco-accent underline decoration-dotted underline-offset-2 hover:decoration-solid">{autor.nome}</button>
    : autor.nome}{papel && ` (${papel})`}</>;
}

function LinkExterno({ href, children }: { href: string; children: ReactNode }) {
  return <a className="inline-flex min-h-11 min-w-0 items-center gap-1 text-xs text-eco-accent underline-offset-2 hover:underline" href={href} target="_blank" rel="noopener noreferrer">
    <span className="min-w-0 break-words">{children}</span><ExternalLink size={13} className="shrink-0" aria-hidden="true" /><span className="sr-only"> (nova aba)</span>
  </a>;
}

/** O resumo só é pedido ao OpenAlex quando alguém abre: ele não fica guardado no índice. */
function ResumoDoOpenAlex({ id }: { id: string }) {
  const [aberto, setAberto] = useState(false);
  const consulta = useQuery({ queryKey: ['resumo-openalex', id], queryFn: ({ signal }) => buscarResumo(id, signal), enabled: aberto, staleTime: Infinity, retry: false });
  return <div>
    <button type="button" className="btn min-h-11 text-xs" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>{aberto ? 'Ocultar resumo' : 'Mostrar resumo'}</button>
    <div aria-live="polite">{aberto && <div className="mt-2 text-xs leading-relaxed text-slate-300">
      {consulta.isError ? <p>Não foi possível buscar o resumo agora ({consulta.error.message}).<TentarNovamente consulta={consulta} /></p>
        : !consulta.data ? <p>Buscando o resumo no OpenAlex…</p>
        : <p className="break-words"><span lang={detectarIdioma(consulta.data) ?? undefined}>{consulta.data}</span> <span className="text-slate-400">(Resumo: OpenAlex.)</span></p>}
    </div>}</div>
  </div>;
}
