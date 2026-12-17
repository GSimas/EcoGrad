import { memo, Suspense, useMemo, type MouseEvent } from 'react';
import { Grafico } from '@/components/ui/Chart';
import { LimiteDeErro } from '@/components/ui/LimiteDeErro';
import { markdownParaHtml } from '@/lib/markdown';
import { semMarcas } from '@/lib/mencoes';
import { preguicoso } from '@/lib/preguicoso';
import { alturaDoGrafico, lerGrafico, opcaoDoGrafico, partesDaResposta } from '@/lib/ufscao-blocos';

// O Mermaid só é baixado por quem recebe um diagrama.
const MERMAID = preguicoso(() => import('./DiagramaMermaid').then((m) => m.DiagramaMermaid));

/** Enquanto escreve, as menções ainda não viram botão: só o texto, sem as marcas. */
const semMencoes = (markdown: string) => markdownParaHtml(semMarcas(markdown));

/**
 * A resposta do UFSCão na tela: texto em Markdown (com tabelas) e, no meio dele,
 * os gráficos e diagramas que o modelo pediu. `paraHtml` é como cada conversa
 * converte o texto corrido (citações e menções clicáveis) e precisa ser estável
 * entre renderizações: é ele que decide se um trecho é refeito.
 */
export function TextoDoUFSCao({ texto, paraHtml = semMencoes, escrevendo = false, aoClicar }: {
  texto: string;
  paraHtml?: (markdown: string) => string;
  escrevendo?: boolean;
  aoClicar?: (e: MouseEvent<HTMLDivElement>) => void;
}) {
  const partes = useMemo(() => {
    const p = partesDaResposta(texto);
    const ultima = p.at(-1);
    if (escrevendo && ultima?.tipo === 'texto') ultima.conteudo += '▌';
    return p;
  }, [texto, escrevendo]);
  // `presentation`: a caixa só recolhe o clique dos botões que nascem no HTML, já operáveis por teclado.
  return <div className="min-w-0 space-y-3" role="presentation" onClick={aoClicar}>
    {partes.map((p, i) => {
      if (p.tipo === 'texto') return <Trecho key={i} markdown={p.conteudo} paraHtml={paraHtml} />;
      if (p.aberta && escrevendo) return <p key={i} className="text-xs text-slate-400">{p.tipo === 'grafico' ? 'Montando o gráfico…' : 'Montando o diagrama…'}</p>;
      return p.tipo === 'grafico' ? <GraficoDoUFSCao key={i} json={p.conteudo} /> : <Diagrama key={i} codigo={p.conteudo} />;
    })}
  </div>;
}

// `memo` nos três: a cada pedaço que chega a conversa renderiza, e só o último trecho mudou.
const Trecho = memo(function Trecho({ markdown, paraHtml }: { markdown: string; paraHtml: (markdown: string) => string }) {
  const html = useMemo(() => paraHtml(markdown), [markdown, paraHtml]);
  // O HTML vem de `markdownParaHtml`, que escapa o texto do modelo antes de marcar.
  return <div className="markdown" dangerouslySetInnerHTML={{ __html: html }} />;
});

const Diagrama = memo(function Diagrama({ codigo }: { codigo: string }) {
  return <LimiteDeErro rotulo="este diagrama" aoTentarDeNovo={MERMAID.renovar}>
    <Suspense fallback={<p role="status" className="text-xs text-slate-400">Desenhando o diagrama…</p>}><MERMAID.Componente codigo={codigo} /></Suspense>
  </LimiteDeErro>;
});

const GraficoDoUFSCao = memo(function GraficoDoUFSCao({ json }: { json: string }) {
  const g = useMemo(() => lerGrafico(json), [json]);
  const option = useMemo(() => g && opcaoDoGrafico(g), [g]);
  if (!g || !option) {
    return <div className="eco-bloco-ufscao">
      <p className="aviso text-xs">O gráfico veio com dados que não fecham e não foi desenhado, para não mostrar um valor no lugar de outro. Peça ao UFSCão para refazer.</p>
      <details className="text-xs"><summary className="cursor-pointer text-slate-300">O que ele enviou</summary><pre><code>{json.trim()}</code></pre></details>
    </div>;
  }
  return <div className="eco-bloco-ufscao">
    <Grafico altura={alturaDoGrafico(g)} option={option} leitura={{
      titulo: g.titulo,
      descricao: `${g.descricao ? `${g.descricao} ` : ''}Gráfico montado pelo UFSCão com os dados da resposta: confira os números antes de usar.`,
      linhas: g.categorias.map((categoria, i) => ({ categoria, ...Object.fromEntries(g.series.map((s, j) => [`s${j}`, s.valores[i]])) })),
      colunas: [{ chave: 'categoria', rotulo: 'Categoria' }, ...g.series.map((s, j) => ({ chave: `s${j}`, rotulo: g.unidade && g.series.length === 1 ? `${s.nome} (${g.unidade})` : s.nome }))],
    }} />
  </div>;
});
