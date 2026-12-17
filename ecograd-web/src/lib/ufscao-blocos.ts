/**
 * Blocos que o UFSCão escreve no meio da resposta e a tela desenha: diagrama
 * (cerca `mermaid`) e gráfico (cerca `grafico`, com um JSON pequeno). Tabela não
 * precisa de bloco: é Markdown, e `markdownParaHtml` já a resolve.
 *
 * Tudo aqui é texto de modelo: o JSON é validado campo a campo e o diagrama perde
 * endereços e estilos antes de chegar ao Mermaid.
 *
 * Importa por caminho relativo: os testes compilam com um tsconfig próprio que
 * não resolve o atalho `@/`.
 */
import type { EChartsOption } from 'echarts';
import { LEGENDA_NO_TOPO, numeroDoEixo, TEMA_GRAFICO } from './tema-grafico';

export interface ParteDaResposta {
  tipo: 'texto' | 'mermaid' | 'grafico';
  conteudo: string;
  /** A cerca ainda não fechou: a resposta está sendo escrita ou foi interrompida ali. */
  aberta?: boolean;
}

const CERCA = /^\s*(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const BLOCOS: Record<string, 'mermaid' | 'grafico'> = { mermaid: 'mermaid', grafico: 'grafico', 'gráfico': 'grafico', chart: 'grafico' };

/** Separa a resposta em texto corrido e blocos desenháveis. Cerca de outra linguagem continua no texto. */
export function partesDaResposta(markdown: string): ParteDaResposta[] {
  const partes: ParteDaResposta[] = [];
  let linhas: string[] = [];
  let cerca: { marca: string; tipo?: 'mermaid' | 'grafico' } | null = null;
  const guardar = (tipo: ParteDaResposta['tipo'], aberta?: boolean) => {
    const conteudo = linhas.join('\n');
    linhas = [];
    if (tipo !== 'texto' || conteudo.trim()) partes.push({ tipo, conteudo, ...(aberta ? { aberta } : {}) });
  };
  for (const linha of markdown.split('\n')) {
    const marca = CERCA.exec(linha);
    if (!cerca) {
      const tipo = marca ? BLOCOS[marca[2].toLowerCase()] : undefined;
      if (marca) cerca = { marca: marca[1], tipo };
      if (tipo) guardar('texto'); else linhas.push(linha);
    } else if (marca && !marca[2] && marca[1].startsWith(cerca.marca)) {
      if (cerca.tipo) guardar(cerca.tipo); else linhas.push(linha);
      cerca = null;
    } else linhas.push(linha);
  }
  guardar(cerca?.tipo ?? 'texto', !!cerca?.tipo);
  return partes;
}

/** Só o texto corrido: um `[12]` dentro do JSON de um gráfico não é citação. */
export const textoSemBlocos = (markdown: string) =>
  partesDaResposta(markdown).filter((p) => p.tipo === 'texto').map((p) => p.conteudo).join('\n');

const TIPOS = ['barras', 'barras_horizontais', 'linha', 'area', 'pizza'] as const;
export interface GraficoDaResposta {
  tipo: typeof TIPOS[number];
  titulo: string;
  descricao?: string;
  unidade?: string;
  empilhado: boolean;
  categorias: string[];
  series: Array<{ nome: string; valores: Array<number | null> }>;
}

const MAX_CATEGORIAS = 500;
const MAX_SERIES = 20;
/** O modelo marca nomes do acervo com `[[ ]]`, que num rótulo não vira botão. */
const rotulo = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\[\[|\]\]/g, '').trim().slice(0, 300) : '');

/**
 * Lê o JSON de um gráfico. Devolve `null` se algo não bate: número que não é
 * número ou série com tamanho diferente do das categorias desenharia um valor no
 * lugar de outro, e um gráfico errado convence mais que nenhum.
 */
export function lerGrafico(json: string): GraficoDaResposta | null {
  let b: Record<string, unknown>;
  try { b = JSON.parse(json.replace(/,\s*([\]}])/g, '$1')); } catch { return null; }
  if (!b || typeof b !== 'object') return null;
  const tipo = TIPOS.find((t) => t === b.tipo);
  const categorias = Array.isArray(b.categorias) ? b.categorias.map(rotulo) : [];
  if (!tipo || !categorias.length || categorias.length > MAX_CATEGORIAS || !Array.isArray(b.series) || !b.series.length || b.series.length > MAX_SERIES) return null;
  const series: GraficoDaResposta['series'] = [];
  for (const [i, s] of (b.series as Array<{ nome?: unknown; valores?: unknown } | null>).entries()) {
    const valores = s?.valores;
    if (!Array.isArray(valores) || valores.length !== categorias.length || !valores.every((v) => v === null || (typeof v === 'number' && Number.isFinite(v)))) return null;
    series.push({ nome: rotulo(s?.nome) || `Série ${i + 1}`, valores: valores as Array<number | null> });
  }
  if (tipo === 'pizza' && (series.length > 1 || series[0].valores.some((v) => (v ?? 0) < 0))) return null;
  return {
    tipo, categorias, series,
    titulo: rotulo(b.titulo) || 'Gráfico do UFSCão',
    descricao: rotulo(b.descricao) || undefined,
    unidade: rotulo(b.unidade) || undefined,
    empilhado: b.empilhado === true,
  };
}

/** Altura do desenho: nas barras deitadas, cada linha precisa do próprio espaço. */
export const alturaDoGrafico = (g: GraficoDaResposta) => (g.tipo === 'barras_horizontais'
  ? Math.max(220, 90 + g.categorias.length * (g.empilhado ? 26 : Math.max(26, 14 * g.series.length)))
  : 320);

export function opcaoDoGrafico(g: GraficoDaResposta): EChartsOption {
  const texto = { color: TEMA_GRAFICO.texto, fontSize: 11 };
  if (g.tipo === 'pizza') {
    return {
      tooltip: { trigger: 'item' },
      legend: { ...LEGENDA_NO_TOPO, type: 'scroll' },
      series: [{
        name: g.series[0].nome, type: 'pie', radius: ['35%', '62%'], center: ['50%', '58%'],
        label: { ...texto, formatter: '{d}%' },
        data: g.categorias.map((name, i) => ({ name, value: g.series[0].valores[i] ?? 0 })),
      }],
    };
  }
  const deitado = g.tipo === 'barras_horizontais';
  const barras = deitado || g.tipo === 'barras';
  const categoria = {
    type: 'category' as const, data: g.categorias, inverse: deitado, boundaryGap: barras,
    axisLine: { lineStyle: { color: TEMA_GRAFICO.eixo } },
    axisLabel: { ...texto, hideOverlap: true, ...(deitado ? { width: 130, overflow: 'truncate' as const } : {}) },
  };
  // O nome do eixo fica fora da área que o ECharts reserva aos números: a folga acompanha o maior deles.
  const maior = Math.max(...g.categorias.map((_, i) => (g.empilhado ? g.series.reduce((t, s) => t + (s.valores[i] ?? 0), 0) : Math.max(...g.series.map((s) => s.valores[i] ?? 0)))));
  const folga = 16 + 6 * numeroDoEixo(Math.round(maior)).length;
  const valor = {
    type: 'value' as const, ...(deitado ? { splitNumber: 3 } : {}), name: g.unidade, nameLocation: 'middle' as const, nameGap: deitado ? 26 : folga, nameTextStyle: texto,
    axisLabel: { ...texto, hideOverlap: true, formatter: numeroDoEixo },
    splitLine: { lineStyle: { color: TEMA_GRAFICO.grade } },
  };
  const varias = g.series.length > 1;
  return {
    grid: { left: !deitado && g.unidade ? 24 : 8, right: 20, top: varias ? 52 : 16, bottom: deitado && g.unidade ? 28 : 8, containLabel: true },
    tooltip: { trigger: 'axis', axisPointer: { type: barras ? 'shadow' : 'line' } },
    legend: varias ? { ...LEGENDA_NO_TOPO, type: 'scroll' } : { show: false },
    xAxis: deitado ? valor : categoria,
    yAxis: deitado ? categoria : valor,
    series: g.series.map((s) => ({
      name: s.nome, data: s.valores,
      ...(g.empilhado ? { stack: 'total' } : {}),
      ...(barras ? { type: 'bar' as const, barMaxWidth: 36 }
        : { type: 'line' as const, showSymbol: g.categorias.length <= 12, lineStyle: { width: 2.5 }, ...(g.tipo === 'area' ? { areaStyle: { opacity: 0.18 } } : {}) }),
    })),
  };
}

/**
 * Conserta os deslizes de escrita que o modelo repete e que o Mermaid recusa:
 * - linha do tempo: dois-pontos no nome da `section` derruba o desenho inteiro, e "Temas: x" dentro de um
 *   acontecimento o partiria em dois;
 * - fluxograma: rótulo com parênteses fora de aspas.
 */
function consertarMermaid(codigo: string): string {
  const tipo = /^\s*(timeline|flowchart|graph)\b/.exec(codigo)?.[1];
  if (tipo === 'timeline') {
    return codigo.split('\n').map((linha) => {
      if (/^\s*(?:timeline|title|accTitle|accDescr)\b/.test(linha)) return linha;
      if (/^\s*section\s/.test(linha)) return linha.replace(/\s*:\s*/g, ' – ').replace(/ – $/, '');
      const fimDoPeriodo = linha.indexOf(':') + 1;
      return linha.slice(0, fimDoPeriodo) + linha.slice(fimDoPeriodo).replace(/(\S):[ \t]+/g, '$1 – ');
    }).join('\n');
  }
  if (!tipo) return codigo;
  // Só o que está fora de aspas: dentro delas, colchete e barra são texto.
  return codigo.split(/("[^"\n]*")/).map((parte, i) => (i % 2 ? parte : parte
    .replace(/([\w-])\[([^[\]"\n(/\\][^[\]"\n]*)\]/g, '$1["$2"]')
    .replace(/([\w-])\{([^{}"\n]+)\}/g, '$1{"$2"}')
    .replace(/\|([^|"\n]+)\|/g, '|"$1"|'))).join('');
}

/**
 * Código do diagrama pronto para o Mermaid. Saem:
 * - configuração (`%%{…}%%` e o cabeçalho `---`) e cores: quem manda no tema é o
 *   aplicativo, e a cor do modelo fica ilegível no outro tema;
 * - endereços: um nó de imagem ou um `url()` faria o navegador chamar um site
 *   escolhido pelo texto da resposta, que pode ter vindo de um resumo do acervo.
 */
export const limparMermaid = (codigo: string) => consertarMermaid(codigo
  .replace(/^\s*---\n[\s\S]*?\n---\s*\n/, '')
  .replace(/%%\{[\s\S]*?\}%%/g, '')
  .replace(/^[ \t]*(?:style|classDef|linkStyle|click)[ \t].*$/gm, '')
  .replace(/(?:https?:)?\/\/[^\s"'<>)}\]]+/gi, '')
  .replace(/"\[\[([^"]*?)\]\]"/g, '"$1"')
  .trim());
