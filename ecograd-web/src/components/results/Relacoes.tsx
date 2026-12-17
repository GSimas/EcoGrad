import { useId, useMemo, useState } from 'react';
import { classeDoTipo } from '@/lib/tipos-cor';
import { relacionados } from '@/lib/resultados';
import { useSabemosStore } from '@/stores/useSabemosStore';
import { ChevronRight, FileText, Handshake, Layers3, Tag, UserRound, UsersRound, type LucideIcon } from 'lucide-react';
import { IconeOrientador } from '@/components/ui/IconeOrientador';
import type { Documento, TipoBusca } from '@/types';
const ICONE: Record<TipoBusca, LucideIcon> = {
  Documento: FileText, Pessoa: UsersRound, Autor: UserRound, Orientador: IconeOrientador,
  'Co-orientador': Handshake, 'Palavra-chave': Tag, Macrotema: Layers3,
};

/** Nome curto da coleção na barra do cartão (o nome inteiro fica no `title`). */
const curto = (colecao: string) => colecao.replace(/^Programa de Pós-Graduação em /i, '').replace(/^Curso de Graduação em /i, '');

type Parte = { colecao: string; n: number };

/**
 * Um nome do recorte como cartão que abre o dossiê; com `max`, uma barra mostra o peso
 * relativo. Com `partes` (mais de uma coleção), uma barra por coleção na mesma escala.
 */
function CartaoNome({ tipo, nome, n, max, posicao, partes }: { tipo: TipoBusca; nome: string; n: number; max?: number; posicao?: number; partes?: readonly Parte[] }) {
  const navegar = useSabemosStore((s) => s.navegarPara);
  const Icone = ICONE[tipo];
  return <button type="button" className={`eco-entity-link group flex h-full min-h-14 w-full items-center gap-2.5 rounded-lg border border-eco-border bg-eco-bg/40 px-3 py-2.5 text-left ${classeDoTipo(tipo)}`} onClick={() => navegar(tipo, nome)}>
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-eco-accent/10 font-mono text-[.68rem] tabular-nums text-eco-accent">
      {posicao ? posicao : <Icone size={15} aria-hidden="true" />}
    </span>
    <span className="min-w-0 flex-1">
      <span className="block break-words text-sm font-medium leading-snug text-slate-100 [overflow-wrap:break-word]">{nome}</span>
      <span className="mt-0.5 block font-mono text-[.68rem] uppercase tabular-nums tracking-[.08em] text-slate-400">{n} reg.</span>
      {max ? <span aria-hidden="true" className="mt-1.5 block h-1 overflow-hidden rounded-full bg-eco-border/60"><span className="block h-full rounded-full bg-eco-accent/70" style={{ width: `${Math.max(4, (n / max) * 100)}%` }} /></span> : null}
      {/* Mais de 4 coleções: a lista rola dentro do cartão (pedido do dono), para um
          recorte com muitas coleções não esticar cada cartão. `data-rolagem` deixa o
          clique no trilho da barra de rolagem fora da navegação (ver `onClick`). */}
      {max && partes ? <span data-rolagem={partes.length > 4 || undefined} className={`block ${partes.length > 4 ? 'max-h-[7.6rem] [scrollbar-color:rgb(var(--eco-border))_transparent] [scrollbar-width:thin] overflow-y-auto overscroll-y-contain pr-1.5' : ''}`}>
        {partes.map((p) => <span key={p.colecao} className="mt-1.5 block" title={`${p.colecao}: ${p.n} reg.`}>
          <span className="flex items-baseline justify-between gap-2 text-[.68rem] text-slate-400"><span className="min-w-0 truncate">{curto(p.colecao)}</span><span className="shrink-0 font-mono tabular-nums">{p.n}</span></span>
          <span aria-hidden="true" className="mt-0.5 block h-1 overflow-hidden rounded-full bg-eco-border/60"><span className="block h-full rounded-full bg-eco-accent/40" style={{ width: p.n ? `${Math.max(4, (p.n / max) * 100)}%` : '0%' }} /></span>
        </span>)}
      </span> : null}
    </span>
    <ChevronRight size={16} className="shrink-0 text-slate-500" aria-hidden="true" />
  </button>;
}

/**
 * Todos os nomes de um tipo no recorte, em cartões ranqueados com busca: é o conteúdo
 * das abas do Dashboard e da janela de associados do dossiê (pedido do dono: tabela era
 * pouco atraente). Abrir um nome navega para o dossiê, e a troca de página fecha a janela.
 */
const LOTE = 60;
export function PainelRelacionados({ docs, tipo, titulo, excluir, porColecao = false }: { docs: readonly Documento[]; tipo: TipoBusca; titulo: string; excluir?: string; porColecao?: boolean }) {
  const id = useId();
  // Com mais de uma coleção no recorte, cada cartão mostra também a contagem de cada uma
  // (pedido do dono). Em cada cartão, a coleção com mais registros daquele nome fica no
  // alto; no empate vale a ordem daqui (`sort` é estável), da maior coleção do recorte
  // para a menor.
  const colecoes = useMemo(() => {
    if (!porColecao) return null;
    const grupos = new Map<string, Documento[]>();
    for (const d of docs) if (d.programa_origem) (grupos.get(d.programa_origem) ?? grupos.set(d.programa_origem, []).get(d.programa_origem)!).push(d);
    if (grupos.size < 2) return null;
    return [...grupos].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'pt-BR'))
      .map(([colecao, ds]) => ({ colecao, contagem: new Map(relacionados(ds, tipo)) }));
  }, [docs, tipo, porColecao]);
  // `excluir`: no dossiê, o próprio item não aparece entre os seus associados.
  const itens = useMemo(() => relacionados(docs, tipo).filter(([nome]) => nome !== excluir), [docs, tipo, excluir]);
  const [busca, setBusca] = useState('');
  const [mostrar, setMostrar] = useState(LOTE);
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  // Posição no ranking completo, para a busca não renumerar.
  const filtrados = useMemo(() => itens.map((it, i) => [...it, i + 1] as const).filter(([nome]) => !termo || nome.toLocaleLowerCase('pt-BR').includes(termo)), [itens, termo]);
  const max = itens[0]?.[1] ?? 0;
  if (!itens.length) return <p className="rounded-lg border border-dashed border-eco-border p-4 text-sm text-slate-300">Nenhum nome preenchido neste conjunto.</p>;
  return <section className="space-y-3" aria-label={titulo}>
    <div className="flex flex-wrap items-end gap-3">
      <label htmlFor={id} className="min-w-[14rem] flex-1 space-y-1 text-sm"><span>Buscar em {titulo.toLocaleLowerCase('pt-BR')}</span>
        <input id={id} type="search" className="input" value={busca} onChange={(e) => { setBusca(e.target.value); setMostrar(LOTE); }} /></label>
      <p className="pb-2 text-xs text-slate-400" aria-live="polite">{filtrados.length.toLocaleString('pt-BR')} de {itens.length.toLocaleString('pt-BR')}</p>
    </div>
    <p className="text-xs text-slate-400">Do mais frequente ao menos. Registros: trabalhos do recorte em que o nome aparece, uma vez por trabalho. A frequência descreve o recorte; não mede qualidade nem disponibilidade para orientar.{colecoes && ' A barra de cima é o total; as de baixo, cada coleção, na mesma escala, da que tem mais registros do nome para a que tem menos.'}</p>
    {filtrados.length ? <ol className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))]">
      {filtrados.slice(0, mostrar).map(([nome, n, pos]) => <li key={nome} className="min-w-0"><CartaoNome tipo={tipo} nome={nome} n={n} max={max} posicao={pos} partes={colecoes?.map((c) => ({ colecao: c.colecao, n: c.contagem.get(nome) ?? 0 })).sort((a, b) => b.n - a.n)} /></li>)}
    </ol> : <p className="rounded-lg border border-eco-border p-4 text-sm">Nenhum nome com “{busca}”.</p>}
    {filtrados.length > mostrar && <button type="button" className="btn w-full" onClick={() => setMostrar((m) => m + LOTE)}>
      Mostrar mais {Math.min(LOTE, filtrados.length - mostrar)} de {(filtrados.length - mostrar).toLocaleString('pt-BR')} restantes</button>}
  </section>;
}
