import { FilterX } from 'lucide-react';
import { Select } from '@/components/ui/Select';
import { TextoDoAcervo } from '@/components/ui/primitives';
import { useId, useMemo } from 'react';
import { useSessionField } from '@/hooks/useSessionField';
import { fonteSegura, filtrarTrabalhos, type FiltroTrabalhos } from '@/lib/resultados';
import { VerPdf } from '@/components/results/VisualizadorPdf';
import { useSabemosStore } from '@/stores/useSabemosStore';
import type { Documento } from '@/types';
/**
 * Os dois caminhos para o documento: o PDF, quando o repositório o serve aberto,
 * e a página do registro, que sempre vale — é lá que estão os metadados
 * completos, e é para lá que se vai quando o texto é restrito.
 */
export function FonteTrabalho({ doc }: { doc: Documento }) {
  const url = fonteSegura(doc.url);
  return <><VerPdf doc={doc} />{url ? <a className="btn min-h-11 text-eco-accent" href={url} target="_blank" rel="noopener noreferrer">Abrir fonte original ↗<span className="sr-only">: {doc.titulo} (nova aba)</span></a> : <p className="text-xs text-slate-400">Link de fonte não disponível neste registro.</p>}</>;
}
/**
 * `mostrarResumo`: o Dashboard lista só a ficha; o resumo fica a um clique, em "Ler resumo e detalhes".
 * `semCabecalho`: dentro de uma janela, o título dela já nomeia a lista.
 */
export function Trabalhos({ docs, sessionKey, titulo = 'Trabalhos para ler', mostrarResumo = true, semCabecalho = false }: { docs: readonly Documento[]; sessionKey: string; titulo?: string; mostrarResumo?: boolean; semCabecalho?: boolean }) {
  const id = useId();
  const [filtro, setFiltro] = useSessionField<FiltroTrabalhos>(sessionKey + '.filtro', { busca: '', colecao: '', comResumo: false });
  const [pagina, setPagina] = useSessionField(sessionKey + '.pagina', 0);
  const result = useMemo(() => filtrarTrabalhos(docs, filtro), [docs, filtro]);
  const nomes = useMemo(() => [...new Set(docs.map((d) => d.programa_origem))].sort(), [docs]);
  const paginaAtual = Math.max(0, Math.min(Number.isInteger(pagina) ? pagina : 0, Math.ceil(result.length / 6) - 1));
  const alterar = (v: Partial<FiltroTrabalhos>) => { setFiltro({ ...filtro, ...v }); setPagina(0); };
  const abrir = (d: Documento) => { const s = useSabemosStore.getState(); s.navegarDocumento(s.docs.indexOf(d)); };
  return <section className="space-y-4" aria-label={titulo}>
    {!semCabecalho && <h2 className="text-xl font-semibold">{titulo}</h2>}
    <div role="group" aria-label="Filtros dos trabalhos" className="space-y-4">
    <div className="grid gap-3 md:grid-cols-2">
      <label htmlFor={id} className="space-y-1 text-sm"><span>Buscar nestes trabalhos</span><input id={id} type="search" className="input" value={filtro.busca} onChange={(e) => alterar({ busca: e.target.value })} placeholder="Título, pessoa, palavra-chave ou resumo" /></label>
      <div className="space-y-1 text-sm"><label htmlFor={id + '-colecao'}>Coleção dos trabalhos</label><Select id={id + '-colecao'} valor={filtro.colecao} onChange={(v) => alterar({ colecao: v })} opcoes={[{ valor: '', rotulo: 'Todas as coleções deste conjunto' }, ...(filtro.colecao && !nomes.includes(filtro.colecao) ? [{ valor: filtro.colecao, rotulo: `${filtro.colecao} (fora deste conjunto)` }] : []), ...nomes.filter(Boolean).map((n) => ({ valor: n, rotulo: n }))]} /></div>
    </div>
    <div className="flex flex-wrap items-center gap-3"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={filtro.comResumo} onChange={(e) => alterar({ comResumo: e.target.checked })} /> Somente com resumo</label><button type="button" className="btn" onClick={() => alterar({ busca: '', colecao: '', comResumo: false })}><FilterX size={14} className="shrink-0" aria-hidden /> Limpar filtros dos trabalhos</button></div>
    </div>
    <p className="text-xs text-slate-400" role="status">{result.length} de {docs.length} registros · anos mais recentes primeiro; sem ano ao final. Os filtros desta lista não alteram os cálculos.</p>
    {!result.length ? <p className="rounded-lg border border-eco-border p-4 text-sm">Nenhum trabalho neste filtro. Limpe os filtros para voltar ao conjunto disponível.</p> : <ol className="grid gap-3 md:grid-cols-2 lg:grid-cols-3" start={paginaAtual * 6 + 1}>{result.slice(paginaAtual * 6, paginaAtual * 6 + 6).map((d, i) => <li key={paginaAtual * 6 + i} className="card flex h-full flex-col gap-2">
      <button type="button" className="line-clamp-3 min-h-11 text-left text-sm font-semibold leading-snug text-eco-accent underline-offset-4 hover:underline" onClick={() => abrir(d)}>{d.titulo || 'Trabalho sem título'}</button>
      <p className="text-[11px] leading-relaxed text-slate-300">{d.ano ?? 'Ano não informado'} · {d.nivel_academico || 'Tipo não informado'} · {d.programa_origem || 'Origem não informada'}</p>
      <p className="line-clamp-2 text-xs text-slate-300">{d.autores.join('; ') || 'Autoria não informada'}</p>
      {mostrarResumo && <TextoDoAcervo texto={d.resumo} className="line-clamp-4 text-xs leading-relaxed text-slate-400" vazio="Resumo não disponível no recorte local." />}
      <div className="mt-auto flex flex-wrap gap-2 pt-1"><button type="button" className="btn" onClick={() => abrir(d)} aria-label={`Ler resumo e detalhes: ${d.titulo}`}>Ler resumo e detalhes</button><FonteTrabalho doc={d} /></div>
    </li>)}</ol>}
    {result.length > 6 && <nav className="flex flex-wrap items-center gap-3" aria-label={`Páginas de ${titulo}`}><button className="btn" type="button" disabled={paginaAtual === 0} onClick={() => setPagina(paginaAtual - 1)}>Trabalhos anteriores</button><span className="text-sm">Página {paginaAtual + 1} de {Math.ceil(result.length / 6)}</span><button className="btn" type="button" disabled={(paginaAtual + 1) * 6 >= result.length} onClick={() => setPagina(paginaAtual + 1)}>Próximos trabalhos</button></nav>}
  </section>;
}
