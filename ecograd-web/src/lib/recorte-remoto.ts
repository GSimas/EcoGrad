/**
 * Recorte servido pelo índice (ADR 005): os registros de um item escolhido na
 * busca vêm do banco, e não das coleções inteiras em que o item aparece.
 *
 * Roda no worker de ingestão, por isso não lê `import.meta.env`: a página
 * passa `ConfigIndice` no pedido (`configRecorteRemoto`, em indice-remoto.ts).
 *
 * **Nunca é o único caminho.** Qualquer coisa fora do esperado — índice não
 * configurado, fora do ar, lento, de outra versão da base, recorte acima do
 * teto — devolve `null` com o motivo, e o worker baixa as coleções como antes.
 * O recorte remoto só muda quanto se baixa; o que a análise mostra tem de ser
 * o mesmo que o caminho das coleções mostraria (D1 do ADR 001).
 */
import { indiceConfere, type CarimboIndice } from './idade-indice';
import { CAMPOS_RECORTE, alvosDoRecorte, type CampoRecorte, type ItemRecorte } from './recorte';
import type { DataWorkerRequest, RecorteIncompleto, SelecaoCarregada } from '../workers/data.worker';

export interface ConfigIndice { url: string; chave: string }

/**
 * Acima disto o banco não devolve registro nenhum, e o recorte vai pelas
 * coleções. 5 mil registros são cerca de 13 MB de JSON (perto de 4 MB com
 * gzip na rede): mais do que isso já pesa como baixar as coleções.
 */
export const TETO_RECORTE_REMOTO = 5000;
const TEMPO_LIMITE = 15000;

/** Um registro como veio do banco: catálogo, posição na base e o registro publicado. */
export interface RegistroRemoto { c: 'ppg' | 'tcc'; p: number; r: Record<string, unknown> }

interface RespostaRecorte extends CarimboIndice {
  total: number;
  teto: number;
  registros: RegistroRemoto[];
}

export type RecorteRemoto =
  | { ok: true; registros: RegistroRemoto[] }
  | { ok: false; motivo: string };

/** As chaves que o banco compara. A coleção inteira não entra: ela vem da CDN. */
export function alvosParaIndice(itens: readonly ItemRecorte[]): Partial<Record<CampoRecorte, string[]>> {
  const alvos = alvosDoRecorte(itens);
  const saida: Partial<Record<CampoRecorte, string[]>> = {};
  for (const campo of CAMPOS_RECORTE) {
    if (campo === 'colecao' || !alvos[campo].size) continue;
    saida[campo] = [...alvos[campo]];
  }
  return saida;
}

const valido = (r: unknown): r is RegistroRemoto => {
  const x = r as RegistroRemoto | null;
  return !!x && (x.c === 'ppg' || x.c === 'tcc') && Number.isSafeInteger(x.p) && x.p >= 0
    && !!x.r && typeof x.r === 'object' && !Array.isArray(x.r);
};

/**
 * Os registros dos itens, conferidos contra a base publicada (`files` do
 * `manifest.json`). Nunca lança: o motivo volta para o progresso dizer por que
 * o carregamento foi pelas coleções.
 */
export async function registrosDoRecorte(
  config: ConfigIndice, itens: readonly ItemRecorte[], files: Record<string, string> | undefined, signal?: AbortSignal,
): Promise<RecorteRemoto> {
  const alvos = alvosParaIndice(itens);
  if (!Object.keys(alvos).length) return { ok: false, motivo: 'nenhum item para o índice' };
  if (!files) return { ok: false, motivo: 'manifesto sem hashes das bases' };
  try {
    const tempo = AbortSignal.timeout(TEMPO_LIMITE);
    const r = await fetch(`${config.url}/rest/v1/rpc/registros_do_recorte`, {
      method: 'POST',
      headers: { apikey: config.chave, authorization: `Bearer ${config.chave}`, 'content-type': 'application/json' },
      body: JSON.stringify({ alvos, teto: TETO_RECORTE_REMOTO }),
      signal: signal ? AbortSignal.any([signal, tempo]) : tempo,
    });
    if (!r.ok) return { ok: false, motivo: `índice respondeu ${r.status}` };
    const corpo = await r.json() as RespostaRecorte;
    if (!corpo || !Array.isArray(corpo.registros) || !Number.isSafeInteger(corpo.total)) return { ok: false, motivo: 'resposta inválida do índice' };
    // Carga interrompida deixa `indice_meta` vazia de propósito, e um índice de
    // outra base responderia sobre registros que não são os publicados.
    if (!corpo.sha256_pos || !await indiceConfere(corpo, files)) return { ok: false, motivo: 'índice de outra versão da base' };
    if (corpo.total > corpo.teto) return { ok: false, motivo: `recorte com ${corpo.total} registros, acima do teto de ${corpo.teto}` };
    if (corpo.registros.length !== corpo.total || !corpo.registros.every(valido)) return { ok: false, motivo: 'resposta incompleta do índice' };
    return { ok: true, registros: corpo.registros };
  } catch (erro) {
    signal?.throwIfAborted();
    const fora = erro instanceof DOMException && erro.name === 'TimeoutError';
    return { ok: false, motivo: fora ? 'o índice não respondeu a tempo' : 'não foi possível falar com o índice' };
  }
}

/** Quantas coleções pedidas ficaram de fora porque o índice não serviu e a reserva cortou. */
export function recorteIncompleto(pedido: Pick<DataWorkerRequest, 'programas' | 'cursosTcc'>, r: { selecao?: SelecaoCarregada; motivoIndice?: string }): RecorteIncompleto | null {
  if (!r.motivoIndice || !r.selecao) return null;
  const omitidas = pedido.programas.length + pedido.cursosTcc.length - r.selecao.programas.length - r.selecao.cursosTcc.length;
  return omitidas > 0 ? { omitidas, motivo: r.motivoIndice } : null;
}
