import { useEffect, useRef, useState } from 'react';
import mermaid from 'mermaid';
import { BaixarImagem } from '@/components/ui/BaixarImagem';
import { baixarCanvas, type FormatoImagem } from '@/lib/exportar-imagem';
import { limparMermaid } from '@/lib/ufscao-blocos';
import { useAparencia } from '@/services/aparencia';

let sequencia = 0;

/** Cor viva do tema: as variáveis guardam os canais separados por espaço ("22 27 34"). */
const canais = (variavel: string) => getComputedStyle(document.documentElement).getPropertyValue(variavel).trim().split(/\s+/).map(Number);
const cor = (variavel: string) => `rgb(${canais(variavel).join(', ')})`;
/** O destaque do tema diluído no fundo do painel: aparece como linha e ainda deixa ler o texto por cima. */
const tom = (parte: number) => {
  const [painel, destaque] = [canais('--eco-panel'), canais('--eco-accent')];
  return `rgb(${painel.map((c, i) => Math.round(c + (destaque[i] - c) * parte)).join(', ')})`;
};

function configurar(claro: boolean) {
  const [painel, fundo, texto, linha, destaque] = ['--eco-panel', '--eco-bg', '--slate-100', '--slate-400', '--eco-accent'].map(cor);
  mermaid.initialize({
    startOnLoad: false, suppressErrorRendering: true,
    // O texto é de um modelo: sem HTML, sem clique, e tudo passa pelo DOMPurify do Mermaid.
    securityLevel: 'strict',
    // Rótulo em SVG puro: com HTML dentro do SVG, o navegador não deixa exportar a imagem.
    htmlLabels: false,
    fontFamily: 'system-ui, sans-serif',
    theme: 'base',
    themeVariables: {
      darkMode: !claro, fontSize: '14px', background: painel, mainBkg: painel,
      primaryColor: painel, primaryTextColor: texto, primaryBorderColor: destaque,
      secondaryColor: fundo, secondaryTextColor: texto, tertiaryColor: fundo, tertiaryTextColor: texto,
      lineColor: linha, textColor: texto, titleColor: texto, edgeLabelBackground: painel,
      git0: tom(0.45), gitBranchLabel0: texto, // o centro do mapa mental
      // Mapa mental e linha do tempo têm uma escala própria de doze cores, que também pinta as ligações.
      ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [[`cScale${i}`, tom(i % 2 ? 0.45 : 0.3)], [`cScaleLabel${i}`, texto], [`cScalePeer${i}`, destaque], [`cScaleInv${i}`, linha]]).flat()),
    },
  });
}

/** Diagrama de uma resposta do UFSCão. Código que o Mermaid não entende aparece como código, com o aviso. */
export function DiagramaMermaid({ codigo }: { codigo: string }) {
  const { claro, estilo } = useAparencia();
  const [svg, setSvg] = useState<string | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const falhou = falha !== null;
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vivo = true;
    configurar(claro);
    mermaid.render(`ufscao-diagrama-${++sequencia}`, limparMermaid(codigo))
      .then((r) => { if (vivo) { setSvg(r.svg); setFalha(null); } }, (e) => { if (vivo) setFalha(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [codigo, claro, estilo]);

  const baixar = (formato: FormatoImagem) => {
    const desenho = caixa.current?.querySelector('svg');
    if (!desenho) return;
    const { width, height } = desenho.getBoundingClientRect();
    const copia = desenho.cloneNode(true) as SVGSVGElement;
    copia.setAttribute('width', String(width));
    copia.setAttribute('height', String(height));
    const imagem = new Image();
    imagem.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width * 2;
      canvas.height = height * 2;
      canvas.getContext('2d')?.drawImage(imagem, 0, 0, canvas.width, canvas.height);
      baixarCanvas(canvas, 'Diagrama do UFSCão', formato);
    };
    imagem.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copia))}`;
  };

  // Tamanho natural, com rolagem: encolhido à largura da conversa, o texto ficaria ilegível.
  const largura = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(svg ?? '')?.[1];
  return <figure className="eco-bloco-ufscao" aria-label="Diagrama do UFSCão">
    {falhou && <p className="aviso text-xs">O diagrama veio com um erro de escrita e não pôde ser desenhado. O código e o erro estão abaixo: cole o erro na conversa e peça ao UFSCão para corrigir.</p>}
    {!falhou && svg && <>
      <div className="flex justify-end"><BaixarImagem titulo="Diagrama do UFSCão" onBaixar={baixar} /></div>
      <div ref={caixa} className="overflow-x-auto" tabIndex={0} role="region" aria-label="Desenho do diagrama; o código, abaixo, traz o mesmo conteúdo em texto">
        {/* SVG gerado e sanitizado pelo Mermaid (`securityLevel: 'strict'`). */}
        <div style={{ width: largura ? `${Math.ceil(Number(largura))}px` : undefined }} className="mx-auto" dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
    </>}
    {!falhou && !svg && <p role="status" className="text-xs text-slate-400">Desenhando o diagrama…</p>}
    <details className="text-xs" open={falhou || undefined}>
      <summary className="cursor-pointer text-slate-300">Código do diagrama (Mermaid)</summary>
      <pre><code>{codigo.trim()}</code></pre>
      {falha && <><p className="mt-2 text-slate-300">Erro do Mermaid</p><pre><code>{falha.slice(0, 600)}</code></pre></>}
    </details>
  </figure>;
}
