/**
 * Dossiê e system prompt do UFSCão, o consultor de IA (transcrição de `pages/2_Chat.py`).
 * Montado no navegador e enviado direto ao provedor escolhido pelo usuário (BYOK).
 *
 * Importa por caminho relativo: os testes compilam com um tsconfig próprio que
 * não resolve o atalho `@/`.
 */
import { REGRA_HABILIDADES } from './ufscao-habilidades';
import { PERSONA_UFSCAO, REGRA_MARCAS, REGRAS_DE_SEGURANCA, cercarDadosDoAcervo } from './guardrails';
import { chaveBusca, termosBusca } from './utils';

export interface DocenteResumo { nome: string; total: number; temas: string[] }
export interface ItemCatalogo { titulo: string; autores: string[]; orientador: string; macrotema: string; conceitos: string[]; url?: string; ano?: number | null; nivel?: string }
/** Contagens sobre TODOS os registros do recorte: sem elas, um gráfico sairia da amostra de títulos. */
export interface ContagensDoRecorte {
  /** Ano → registros por tipo de trabalho. */
  porAno: Array<[number, Record<string, number>]>;
  semAno: number;
  porMacrotema: Array<[string, number]>;
  porPalavra: Array<[string, number]>;
}
export interface DossieConsultor {
  nomePrograma: string;
  totalDocumentos: number;
  /** Top-10 orientadores por Degree Centrality. */
  lideresVolume: string[];
  /** Top-10 orientadores por Betweenness Centrality. */
  pontesInterdisciplinares: string[];
  /** Top-20 conceitos por Degree Centrality. */
  principaisConceitos: string[];
  docentes: DocenteResumo[];
  catalogo: ItemCatalogo[];
  contagens?: ContagensDoRecorte;
}

/**
 * Tetos do contexto enviado a cada pergunta.
 *
 * O dossiê antigo despejava 1.500 trabalhos e todos os orientadores em toda
 * mensagem — 75 a 80 mil tokens por pergunta, pagos pelo usuário, quase todos
 * sobre assuntos que a pergunta não tocava. Agora o recorte é escolhido **por
 * pergunta**: entra o que casa com ela, o resto vira amostra espaçada, e o
 * prompt declara os dois números para o modelo não confundir recorte com base.
 */
export const MAX_CATALOGO = 120;
/** Na cortesia quem paga é o projeto, e o pedido inteiro tem teto: um recorte grande não passava. */
export const MAX_CATALOGO_CORTESIA = 40;
export const MAX_DOCENTES = 40;
/** Termos curtos e palavras de ligação casariam com tudo. */
const VAZIAS = new Set(['para', 'como', 'quais', 'quem', 'sobre', 'entre', 'mais', 'pode', 'essa', 'esse', 'isso', 'meu', 'minha', 'qual', 'onde', 'quando', 'porque', 'ainda', 'tambem', 'todos', 'toda', 'todas', 'trabalho', 'trabalhos', 'tese', 'teses', 'dissertacao', 'dissertacoes', 'professor', 'professores', 'orientador', 'orientadores', 'pesquisa', 'pesquisar', 'area', 'tema', 'temas']);

const termosDaPergunta = (pergunta: string) => termosBusca(pergunta).filter((t) => t.length >= 4 && !VAZIAS.has(t));

/** Quantos termos da pergunta aparecem no item. */
const pontuar = (texto: string, termos: readonly string[]) => {
  const chave = chaveBusca(texto);
  return termos.reduce((n, t) => n + (chave.includes(t) ? 1 : 0), 0);
};

/** Amostra espaçada: preserva a variedade do conjunto sem escolher pelas pontas. */
function amostraEspacada<T>(itens: readonly T[], quantidade: number): T[] {
  if (itens.length <= quantidade) return [...itens];
  const salto = itens.length / quantidade;
  return Array.from({ length: quantidade }, (_, i) => itens[Math.floor(i * salto)]);
}

export interface SelecaoCatalogo { itens: ItemCatalogo[]; relevantes: number; total: number }

/**
 * Trabalhos enviados nesta pergunta: primeiro os que casam com ela, do que casa
 * mais para o que casa menos; o que sobrar de cota vira amostra espaçada do
 * restante, para o modelo ainda enxergar o conjunto.
 */
export function selecionarCatalogo(catalogo: readonly ItemCatalogo[], pergunta: string, limite = MAX_CATALOGO): SelecaoCatalogo {
  const termos = termosDaPergunta(pergunta);
  const total = catalogo.length;
  if (!termos.length) return { itens: amostraEspacada(catalogo, limite), relevantes: 0, total };
  const pontuados = catalogo.map((item, ordem) => ({
    item, ordem,
    ponto: pontuar([item.titulo, item.orientador, item.macrotema, item.conceitos.join(' '), item.autores.join(' ')].join(' · '), termos),
  }));
  const relevantes = pontuados.filter((p) => p.ponto > 0).sort((a, b) => b.ponto - a.ponto || a.ordem - b.ordem);
  const escolhidos = relevantes.slice(0, limite).map((p) => p.item);
  const restantes = pontuados.filter((p) => p.ponto === 0).map((p) => p.item);
  return { itens: [...escolhidos, ...amostraEspacada(restantes, limite - escolhidos.length)], relevantes: relevantes.length, total };
}

/** Orientadores enviados: os que a pergunta cita ou cujo tema casa, depois os de maior volume. */
export function selecionarDocentes(docentes: readonly DocenteResumo[], pergunta: string, limite = MAX_DOCENTES): DocenteResumo[] {
  const termos = termosDaPergunta(pergunta);
  if (!termos.length) return docentes.slice(0, limite);
  const pontuados = docentes.map((d, ordem) => ({ d, ordem, ponto: pontuar([d.nome, d.temas.join(' ')].join(' · '), termos) }));
  const casam = pontuados.filter((p) => p.ponto > 0).sort((a, b) => b.ponto - a.ponto || a.ordem - b.ordem).map((p) => p.d);
  const resto = pontuados.filter((p) => p.ponto === 0).map((p) => p.d);
  return [...casam, ...resto].slice(0, limite);
}

function montarDossie(d: DossieConsultor, pergunta: string, maxCatalogo: number): string {
  let ctx = `=== DOSSIÊ INSTITUCIONAL: ${d.nomePrograma.toUpperCase()} ===\n`;
  ctx += `Registros na seleção local: ${d.totalDocumentos}\n`;
  ctx += `Perfis agregados de orientadores fornecidos: ${d.docentes.length} (zero significa ausência desses perfis no contexto, não ausência de orientadores ou vínculo ativo)\n\n`;

  ctx += '--- MÉTRICAS DE REDE (SNA) ---\n';
  ctx += `Orientadores por grau na rede (não é contagem de orientações): ${d.lideresVolume.join(', ')}\n`;
  ctx += `Orientadores por intermediação na rede: ${d.pontesInterdisciplinares.join(', ')}\n`;
  ctx += `Principais Conceitos Pesquisados: ${d.principaisConceitos.join(', ')}\n\n`;

  ctx += 'Nenhuma contagem deste dossiê informa atividade atual, credenciamento ou disponibilidade de vagas. Campos e listas vazios são informação ausente, não evidência negativa.\n';

  if (d.contagens) {
    const pares = (p: Array<[string, number]>) => p.map(([k, v]) => `${k}: ${v}`).join('; ') || 'nenhum';
    ctx += '--- CONTAGENS (apuradas sobre TODOS os registros do recorte, e não sobre a lista de trabalhos abaixo; a unidade é registro) ---\n';
    ctx += `Por ano e tipo: ${d.contagens.porAno.map(([ano, tipos]) => `${ano} (${Object.entries(tipos).map(([t, n]) => `${t} ${n}`).join(', ')})`).join('; ')}. Sem ano: ${d.contagens.semAno}. Os últimos anos ainda estão em coleta: não são queda.\n`;
    ctx += cercarDadosDoAcervo(`Por macrotema: ${pares(d.contagens.porMacrotema)}\nPalavras-chave mais frequentes: ${pares(d.contagens.porPalavra)}`) + '\n\n';
  }

  const docentes = selecionarDocentes(d.docentes, pergunta);
  ctx += `--- PERFIL DE ORIENTAÇÃO (${docentes.length} de ${d.docentes.length} orientadores, escolhidos pela pergunta atual) ---\n`;
  for (const doc of docentes) {
    ctx += `- ${doc.nome} | ${doc.total} orientações | temas: ${doc.temas.join(', ')}\n`;
  }

  const { itens, relevantes, total } = selecionarCatalogo(d.catalogo, pergunta, maxCatalogo);
  ctx += `\n--- TRABALHOS (${itens.length} de ${total} registros do recorte carregado) ---\n`;
  ctx += relevantes > 0
    ? `Os ${Math.min(relevantes, itens.length)} primeiros casam com a pergunta atual (de ${relevantes} que casam no recorte); os demais são amostra espaçada do restante. Não conclua que um trabalho ausente não existe: a lista é seleção, não a base inteira.\n`
    : 'A pergunta não trouxe termos para selecionar; esta é uma amostra espaçada do recorte. Não conclua que um trabalho ausente não existe.\n';
  const linhas = itens.map((item) => {
    const pks = item.conceitos.slice(0, 4).join(', ');
    const link = item.url ? ` | L: ${item.url}` : '';
    return `T: ${item.titulo} |${item.ano ? ` Ano: ${item.ano} |` : ''}${item.nivel ? ` Tipo: ${item.nivel} |` : ''} A: ${item.autores[0] ?? ''} | O: ${item.orientador} | M: ${item.macrotema} | C: ${pks}${link}`;
  });
  // Título e palavra-chave vieram do depósito no repositório, sem revisão pensando
  // em modelo de linguagem: entram cercados, como dado.
  ctx += cercarDadosDoAcervo(linhas.join('\n'));

  return ctx;
}

export function promptConsultor(d: DossieConsultor, pergunta = '', turnosHerdados = 0, maxCatalogo = MAX_CATALOGO): string {
  return `
${PERSONA_UFSCAO}

Nesta tela você é também analista de inteligência de redes, sobre o(s) programa(s) carregado(s): ${d.nomePrograma}. A decisão final é sempre de quem pergunta.

${REGRAS_DE_SEGURANCA}

O QUE VOCÊ RECEBEU
Um contexto parcial: contagens do recorte inteiro, uma seleção de trabalhos e de orientadores, e estatísticas de rede. Número sobre o recorte sai das CONTAGENS e dos perfis; nunca conte a lista de trabalhos para dar um total. O catálogo pode conter TCCs. Não recebeu resumos nem texto integral. Não afirme cobertura completa nem qualidade científica a partir de centralidade. Jamais interprete zero perfis agregados como nenhum docente ativo identificado.

SUA MISSÃO:
1. Auxiliar futuros mestrandos e doutorandos a refinarem suas propostas de pesquisa.
2. Sugerir orientadores relacionados ao tema, explicando os indícios e limites com base na ideia do candidato, cruzando a ideia dele com as 'Especialidades' dos professores listados.
3. Sugerir teses/dissertações anteriores para o aluno ler e se inspirar. SEMPRE que recomendar um trabalho que possua um LINK no catálogo, você DEVE formatar o título como um hiperlink Markdown clicável. Exemplo: [Título da Tese](https://link-da-tese.ufsc.br).
4. Explicar a dinâmica da rede do programa (quem são os líderes de pesquisa, quem atua como ponte interdisciplinar).

REGRAS DE CONDUTA:
- Baseie suas recomendações EXCLUSIVAMENTE nos dados fornecidos no Dossiê abaixo.
- Use a sintaxe Markdown para criar hiperlinks nos títulos dos documentos recomendados.
${REGRA_MARCAS}
- Se a ideia de projeto do candidato fugir completamente do escopo do programa, seja honesto e diga que o programa pode não ser o melhor encaixe, ou sugira uma adaptação para os 'Principais Conceitos Pesquisados'.

${REGRA_HABILIDADES}

${turnosHerdados > 0 ? `
CONVERSA HERDADA DA TELA INICIAL:
As primeiras ${turnosHerdados} trocas desta conversa vieram da tela inicial e foram respondidas sobre o ACERVO INTEIRO da UFSC, por um índice com o texto dos resumos. O dossiê abaixo é outro recorte: só as coleções que estão carregadas agora, e sem resumo.
- Use essas trocas para entender o assunto e resolver o que a pergunta atual retoma (\"e depois de 2020?\", \"e esse orientador?\").
- Não as trate como fonte: não repita os números delas nem reaproveite as citações [n], que se referiam a outra lista de obras.
- Trabalho citado lá pode não estar no dossiê daqui. Se a resposta depende dele, diga que ele veio da conversa sobre o acervo inteiro e não está no recorte carregado.
` : ''}
DOSSIÊ DE CONHECIMENTO (BASE DE DADOS):
${montarDossie(d, pergunta, maxCatalogo)}
`;
}
