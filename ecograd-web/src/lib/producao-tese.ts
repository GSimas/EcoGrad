/**
 * Produção declarada à CAPES ligada a uma tese do RI (ADR 007, etapa 4).
 *
 * Uma chamada a `producao_da_tese` (indice/producao.sql) traz a tese do catálogo
 * da CAPES ligada a este registro e as obras ligadas a ela. O carimbo da resposta
 * (`producao_meta`) precisa bater com a base e os lotes que o site publica: a
 * ponte foi feita com essa base, e uma ponte de outra versão poderia ligar a tese
 * à produção de outro trabalho.
 *
 * **Nunca é o único caminho, e falha não é ausência.** Índice fora do ar, de outra
 * versão ou com resposta estranha devolve o motivo; a página então diz que não
 * conseguiu consultar, e não que a tese não tem produção.
 */
import { BASE_POS, shaDosLotes } from './idade-indice';
import type { ConfigIndice } from './recorte-remoto';

/** O banco corta a consulta em 3 s; um pouco mais cobre a ida e a volta. */
const TEMPO_LIMITE = 4000;

export const TIPOS_OBRA = ['artigo', 'anais', 'livro', 'capitulo'] as const;
export type TipoObra = typeof TIPOS_OBRA[number];

export interface ProgramaDeclarante { codigo: string; nome: string | null; ano: number }
export interface AutorDeclarado { nome: string; tipo: string }
export interface ObraDaTese {
  id: string;
  tipo: TipoObra;
  titulo: string;
  doi: string | null;
  veiculo: string | null;
  ano: number;
  /** Todas as declarações ligadas a esta tese foram desconsideradas pela CAPES na avaliação. */
  glosada: boolean;
  /** Quantas vezes a obra foi declarada à CAPES, por qualquer programa. */
  declaracoes: number;
  declarada_por: ProgramaDeclarante[];
  autores: AutorDeclarado[];
}
export interface TeseCapes {
  programa: string;
  programa_nome: string | null;
  ano: number;
  confianca: 'exato' | 'provavel';
  conferencia: 'mesma' | 'duvida' | null;
}
export interface ProducaoDaTese { teses: TeseCapes[]; obras: ObraDaTese[] }
export interface CarimboProducao { sha256_pos: string | null; sha256_lotes: string | null }

export type RespostaProducao = { ok: true; producao: ProducaoDaTese } | { ok: false; motivo: string };

/** A produção foi derivada da base e dos lotes que o site publica? */
export async function producaoConfere(carimbo: CarimboProducao, files: Record<string, string>): Promise<boolean> {
  if (!carimbo.sha256_pos || !carimbo.sha256_lotes || !files[BASE_POS]) return false;
  return carimbo.sha256_pos === files[BASE_POS] && carimbo.sha256_lotes === await shaDosLotes(files);
}

const texto = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const textoOuNulo = (v: unknown): v is string | null => v === null || typeof v === 'string';
const ano = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 1900 && Number(v) <= 2100;

/** A resposta convertida, ou `null` se algo não tem a forma esperada: resultado errado com cara de certo é pior. */
export function producaoValida(corpo: unknown): ProducaoDaTese | null {
  const c = corpo as Partial<ProducaoDaTese> | null;
  if (!c || !Array.isArray(c.teses) || !Array.isArray(c.obras)) return null;
  for (const t of c.teses) {
    if (!t || !texto(t.programa) || !textoOuNulo(t.programa_nome) || !ano(t.ano)
      || (t.confianca !== 'exato' && t.confianca !== 'provavel')
      || (t.conferencia !== null && t.conferencia !== 'mesma' && t.conferencia !== 'duvida')) return null;
  }
  for (const o of c.obras) {
    if (!o || !texto(o.id) || !TIPOS_OBRA.includes(o.tipo) || !texto(o.titulo) || !textoOuNulo(o.doi) || !textoOuNulo(o.veiculo)
      || !ano(o.ano) || typeof o.glosada !== 'boolean' || !Number.isSafeInteger(o.declaracoes) || o.declaracoes < 1
      || !Array.isArray(o.declarada_por) || !o.declarada_por.length || !Array.isArray(o.autores)) return null;
    if (o.declarada_por.some((p) => !p || !texto(p.codigo) || !textoOuNulo(p.nome) || !ano(p.ano))) return null;
    if (o.autores.some((a) => !a || !texto(a.nome) || typeof a.tipo !== 'string')) return null;
  }
  return { teses: c.teses, obras: c.obras };
}

/** Os hashes que o site publica (`files` do manifesto), a referência de idade do índice; `undefined` se não vierem. */
export async function hashesPublicados(signal?: AbortSignal): Promise<Record<string, string> | undefined> {
  try {
    const r = await fetch('/data/manifest.json', { cache: 'no-store', signal });
    if (!r.ok) return undefined;
    const { files } = await r.json() as { files?: Record<string, string> };
    return files && typeof files === 'object' ? files : undefined;
  } catch {
    signal?.throwIfAborted();
    return undefined;
  }
}

/** A produção ligada à tese com esta URL do RI. Nunca lança, a não ser que `signal` aborte. */
export async function buscarProducaoDaTese(
  config: ConfigIndice, url: string, files: Record<string, string> | undefined, signal?: AbortSignal,
): Promise<RespostaProducao> {
  if (!files) return { ok: false, motivo: 'manifesto sem hashes das bases' };
  try {
    const tempo = AbortSignal.timeout(TEMPO_LIMITE);
    const r = await fetch(`${config.url}/rest/v1/rpc/producao_da_tese`, {
      method: 'POST',
      headers: { apikey: config.chave, authorization: `Bearer ${config.chave}`, 'content-type': 'application/json' },
      body: JSON.stringify({ tese_url: url }),
      signal: signal ? AbortSignal.any([signal, tempo]) : tempo,
    });
    if (!r.ok) return { ok: false, motivo: `índice respondeu ${r.status}` };
    const corpo = await r.json() as CarimboProducao & ProducaoDaTese;
    if (!corpo || !await producaoConfere(corpo, files)) return { ok: false, motivo: 'índice de outra versão da base' };
    const producao = producaoValida(corpo);
    return producao ? { ok: true, producao } : { ok: false, motivo: 'resposta inválida do índice' };
  } catch (erro) {
    signal?.throwIfAborted();
    const fora = erro instanceof DOMException && erro.name === 'TimeoutError';
    return { ok: false, motivo: fora ? 'o índice não respondeu a tempo' : 'não foi possível falar com o índice' };
  }
}

const PAPEL: Record<string, string> = {
  DOCENTE: 'docente', DISCENTE: 'discente', EGRESSO: 'egresso', 'PARTICIPANTE EXTERNO': 'participante externo', 'PÓS-DOC': 'pós-doc',
};
/** Papel do autor na declaração, como a CAPES publica, em minúsculas; '-' e desconhecido ficam sem papel. */
export const papelDoAutor = (tipo: string) => PAPEL[tipo.trim()] ?? null;

export const ROTULO_TIPO: Record<TipoObra, [singular: string, plural: string]> = {
  artigo: ['Artigo em periódico', 'Artigos'],
  anais: ['Trabalho em anais', 'Anais'],
  livro: ['Livro', 'Livros'],
  capitulo: ['Capítulo de livro', 'Capítulos'],
};

/** "CONTABILIDADE (41001010054P2), ano-base 2023": a procedência que toda obra mostra (ADR 007, decisão 7). */
export const procedencia = (p: ProgramaDeclarante) => `${p.nome ?? 'programa'} (${p.codigo}), ano-base ${p.ano}`;

/** Como a tese do RI foi ligada à da CAPES, em palavras. */
export function comoFoiLigada(t: TeseCapes): string {
  const regra = t.confianca === 'exato' ? 'pelo mesmo título' : 'pelo nome do discente e pelo ano (o mesmo ou o vizinho), com título diferente';
  if (t.conferencia === 'mesma') return `Ligada ${regra}; conferida à mão.`;
  if (t.conferencia === 'duvida') return `Ligada ${regra}; conferida à mão, com dúvida.`;
  return `Ligada ${regra}.`;
}
