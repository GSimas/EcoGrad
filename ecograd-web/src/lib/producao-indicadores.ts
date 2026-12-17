/**
 * Indicadores da produção declarada à CAPES (pedido do dono, 17/12/2026): a aba "Indicadores" do painel.
 *
 * O banco faz as contagens (`producao_indicadores`, em indice/producao.sql) e devolve só agregados: nenhuma contagem
 * por pessoa. Aqui ficam a validação, o agrupamento dos idiomas e as frases, montadas por regra, sem IA.
 */
import { chamarProducao, ROTULO_TIPO, TIPOS_OBRA, type Consulta, type TipoObra } from './producao-tese';
import { MAX_NOMES_PESSOAS } from './producao-programa';
import type { ConfigIndice } from './recorte-remoto';
import { chaveBusca } from './utils';

/** O banco não aceita mais programas numa chamada. */
export const MAX_PROGRAMAS = 100;

/** De quem é a produção: de programas da CAPES ou das pessoas do recorte, pelos nomes do RI. */
export type AlvoDaProducao = { codigos: readonly string[] } | { nomes: readonly string[] };

export type AnoDaProducao = Record<'ano' | TipoObra | 'formacao' | 'externo', number>;
export interface ObraCitada { id: string; titulo: string; tipo: TipoObra; ano: number; doi: string | null; citacoes: number }
export interface IndicadoresDaProducao {
  pessoas: string[];
  total: number;
  glosadas: number;
  com_doi: number;
  /** Média de autores por obra; nula sem autoria. */
  autores: number | null;
  varios_programas: number;
  ligadas_tese: number;
  papeis: Record<'docente' | 'discente' | 'egresso' | 'posdoc' | 'externo', number>;
  anos: AnoDaProducao[];
  idiomas: Record<string, number>;
  periodicos: number;
  periodicos_top: Array<{ nome: string; obras: number }>;
  programas: number;
  programas_top: Array<{ codigo: string; nome: string | null; obras: number }>;
  openalex: { obras: number; em: string | null; citacoes: number; mediana: number | null; retratadas: number; faixas: number[]; acesso: Record<string, number> };
  citadas: ObraCitada[];
}

const inteiro = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const texto = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const numeroOuNulo = (v: unknown): v is number | null => v === null || (typeof v === 'number' && v >= 0);
const contagens = (v: unknown): v is Record<string, number> => Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.values(v as object).every(inteiro);
const PAPEIS = ['docente', 'discente', 'egresso', 'posdoc', 'externo'] as const;
const CAMPOS_DO_ANO = ['ano', ...TIPOS_OBRA, 'formacao', 'externo'] as const;

/** A resposta, ou `null` se algo não tem a forma esperada. Os anos precisam somar o total: gráfico e número vêm juntos. */
export function indicadoresValidos(corpo: unknown): IndicadoresDaProducao | null {
  const c = corpo as Partial<IndicadoresDaProducao> | null;
  if (!c || ![c.total, c.glosadas, c.com_doi, c.varios_programas, c.ligadas_tese, c.periodicos, c.programas].every(inteiro) || !numeroOuNulo(c.autores)) return null;
  if (!Array.isArray(c.pessoas) || !c.pessoas.every(texto) || !contagens(c.papeis) || !PAPEIS.every((p) => inteiro(c.papeis?.[p])) || !contagens(c.idiomas)) return null;
  if (!Array.isArray(c.anos) || !c.anos.every((a) => a && CAMPOS_DO_ANO.every((k) => inteiro(a[k])))) return null;
  if (c.anos.reduce((t, a) => t + totalDoAno(a), 0) !== c.total) return null;
  if (!Array.isArray(c.periodicos_top) || !c.periodicos_top.every((p) => p && texto(p.nome) && inteiro(p.obras))) return null;
  if (!Array.isArray(c.programas_top) || !c.programas_top.every((p) => p && texto(p.codigo) && (p.nome === null || texto(p.nome)) && inteiro(p.obras))) return null;
  const x = c.openalex;
  if (!x || ![x.obras, x.citacoes, x.retratadas].every(inteiro) || !numeroOuNulo(x.mediana) || !(x.em === null || texto(x.em))
    || !Array.isArray(x.faixas) || x.faixas.length !== FAIXAS.length || !x.faixas.every(inteiro) || !contagens(x.acesso)) return null;
  if (!Array.isArray(c.citadas) || !c.citadas.every((o) => o && texto(o.id) && texto(o.titulo) && TIPOS_OBRA.includes(o.tipo) && inteiro(o.ano) && inteiro(o.citacoes) && (o.doi === null || texto(o.doi)))) return null;
  return c as IndicadoresDaProducao;
}

/** Os indicadores dos programas ou das pessoas, cada obra uma vez. Nunca lança, a não ser que `signal` aborte. */
export function buscarIndicadores(
  config: ConfigIndice, alvo: AlvoDaProducao, files: Record<string, string> | undefined, signal?: AbortSignal,
): Promise<Consulta<IndicadoresDaProducao>> {
  const parametros = 'nomes' in alvo ? { nomes: alvo.nomes.slice(0, MAX_NOMES_PESSOAS) } : { codigos: alvo.codigos.slice(0, MAX_PROGRAMAS) };
  return chamarProducao(config, 'producao_indicadores', parametros, files, indicadoresValidos, signal);
}

export const FAIXAS = ['Sem citação', '1 a 4', '5 a 9', '10 a 49', '50 ou mais'] as const;

const totalDoAno = (a: AnoDaProducao) => TIPOS_OBRA.reduce((t, k) => t + a[k], 0);

/**
 * Os idiomas como a CAPES os publicou vêm em mais de uma grafia ("INGLES", "INGLÊS") e às vezes sem dizer qual
 * ("IDIOMA NACIONAL", "IDIOMA ESTRANGEIRO"): aqui viram grupos, do maior para o menor, com os incertos no fim.
 */
export function agruparIdiomas(idiomas: Readonly<Record<string, number>>): Array<[string, number]> {
  const grupos = new Map<string, number>();
  for (const [bruto, n] of Object.entries(idiomas)) {
    const t = chaveBusca(bruto);
    const grupo = REGRAS_IDIOMA.find(([regra]) => regra.test(t))?.[1] ?? 'Outros';
    grupos.set(grupo, (grupos.get(grupo) ?? 0) + n);
  }
  const fim = (nome: string) => ['Outros', 'Estrangeiro, sem dizer qual', 'Não informado'].indexOf(nome);
  return [...grupos].sort((a, b) => fim(a[0]) - fim(b[0]) || b[1] - a[1]);
}
const REGRAS_IDIOMA: ReadonlyArray<[RegExp, string]> = [
  [/multil|bilingu|vario/, 'Mais de um idioma'], [/portugu|\bnacional/, 'Português'], [/ingl/, 'Inglês'], [/espanh|castelh/, 'Espanhol'],
  [/franc/, 'Francês'], [/alem/, 'Alemão'], [/italian/, 'Italiano'], [/estrangeir/, 'Estrangeiro, sem dizer qual'], [/^\W*$|nao informad/, 'Não informado'],
];

const n = (x: number) => x.toLocaleString('pt-BR');
/** "44%"; abaixo de 1%, "menos de 1%", para uma parte pequena não virar zero. */
export const parte = (x: number, total: number) => !total || !x ? '0%' : x / total < 0.01 ? 'menos de 1%' : `${Math.round((x / total) * 100)}%`;

const ABERTOS = ['diamond', 'gold', 'hybrid', 'bronze', 'green'];
/** Obras em acesso aberto, entre as achadas no OpenAlex. */
export const abertas = (d: IndicadoresDaProducao) => ABERTOS.reduce((t, k) => t + (d.openalex.acesso[k] ?? 0), 0);

/** Com menos obras que isto em cada quadriênio, a variação entre eles não diz nada. */
const MINIMO_NO_QUADRIENIO = 20;

/** O que os números mostram, em frases. Só descreve: não compara com outros programas nem diz se é muito ou pouco. */
export function lerIndicadores(d: IndicadoresDaProducao): string[] {
  if (!d.total) return [];
  const frases: string[] = [];
  const nome = (t: TipoObra) => ROTULO_TIPO[t][1].toLowerCase();
  const soma = (anos: readonly AnoDaProducao[], k: TipoObra) => anos.reduce((t, a) => t + a[k], 0);
  const tipos = TIPOS_OBRA.map((t) => [t, soma(d.anos, t)] as const).filter(([, x]) => x).sort((a, b) => b[1] - a[1]);
  frases.push(tipos.length === 1 ? `Todas as obras são do mesmo tipo: ${nome(tipos[0][0])}.`
    : `${ROTULO_TIPO[tipos[0][0]][1]} são o tipo mais declarado, com ${parte(tipos[0][1], d.total)} das obras; depois vêm ${nome(tipos[1][0])}, com ${parte(tipos[1][1], d.total)}.`);

  const antes = d.anos.filter((a) => a.ano <= 2020);
  const depois = d.anos.filter((a) => a.ano > 2020);
  const [na, nd] = [antes, depois].map((l) => l.reduce((t, a) => t + totalDoAno(a), 0));
  if (na >= MINIMO_NO_QUADRIENIO && nd >= MINIMO_NO_QUADRIENIO) {
    const variacao = Math.round(((nd - na) / na) * 100);
    let frase = `Foram ${n(na)} obras em 2017–2020 e ${n(nd)} em 2021–2024${variacao ? ` (${variacao > 0 ? '+' : '−'}${Math.abs(variacao)}%)` : ''}`;
    // O tipo que mais mudou de peso, se mudou 5 pontos ou mais.
    const mudou = TIPOS_OBRA.map((t) => [t, soma(depois, t) / nd - soma(antes, t) / na] as const).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
    if (Math.abs(mudou[1]) >= 0.05) frase += `; a parte de ${nome(mudou[0])} ${mudou[1] > 0 ? 'subiu' : 'caiu'} de ${parte(soma(antes, mudou[0]), na)} para ${parte(soma(depois, mudou[0]), nd)}`;
    frases.push(`${frase}.`);
  }

  const formacao = d.anos.reduce((t, a) => t + a.formacao, 0);
  frases.push(`Discentes ou egressos assinam ${parte(formacao, d.total)} das obras, e participantes externos, ${parte(d.papeis.externo, d.total)}.`);
  if (d.ligadas_tese) frases.push(`${n(d.ligadas_tese)} ${d.ligadas_tese === 1 ? 'obra está ligada' : 'obras estão ligadas'} a uma tese ou dissertação do catálogo da CAPES (${parte(d.ligadas_tese, d.total)}).`);
  const top = d.periodicos_top[0];
  if (d.periodicos > 1) frases.push(`Os artigos saíram em ${n(d.periodicos)} periódicos${top.obras > 1 ? `; o mais frequente é ${top.nome}, com ${n(top.obras)}` : ''}.`);
  const x = d.openalex;
  if (x.obras) frases.push(`O OpenAlex tem ${n(x.obras)} das obras (${parte(x.obras, d.total)}). Destas, ${parte(abertas(d), x.obras)} estão em acesso aberto${x.mediana === null ? '' : ` e metade tem até ${n(Math.floor(x.mediana))} ${Math.floor(x.mediana) === 1 ? 'citação' : 'citações'}`}.`);
  return frases;
}
