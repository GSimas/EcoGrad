/**
 * Busca da apresentação servida pelo índice (ADR 006): enquanto o catálogo de
 * busca ainda está chegando, a mesma consulta vai ao Supabase.
 *
 * O banco guarda o espelho do catálogo publicado (`indice/busca.sql`, carregado
 * de `npm run indice:busca`), na mesma numeração e com as chaves calculadas por
 * `chaveBusca`: a lista que volta é a que o catálogo local daria. Os termos já
 * vão normalizados por `termosBusca`, para o banco não ter regra de normalização
 * própria.
 *
 * Roda no `busca.worker`, por isso não lê `import.meta.env`: a página passa a
 * `ConfigIndice` no pedido (`configBuscaRemota`, em config-indice.ts).
 *
 * **Nunca é o único caminho.** Qualquer coisa fora do esperado — índice fora do
 * ar, lento, de outra versão da base, resposta estranha — devolve o motivo, e a
 * busca espera o catálogo local, como antes.
 */
import type { TipoBusca } from '@/types';
import { indiceConfere, type CarimboIndice } from './idade-indice';
import type { ColecaoDoItem, ResultadoBusca } from './busca-global';
import type { ConfigIndice } from './recorte-remoto';

/** O banco corta a consulta em 3 s; um pouco mais cobre a ida e a volta. */
const TEMPO_LIMITE = 4000;

const TIPOS: readonly TipoBusca[] = ['Documento', 'Autor', 'Orientador', 'Co-orientador', 'Palavra-chave', 'Macrotema'];

interface RespostaBusca extends CarimboIndice {
  itens: Array<[nome: string, tipo: string, registros: number, colecoes: number[]]>;
  colecoes: Array<[posicao: number, nome: string, catalogo: string]>;
}

/**
 * O servidor só responde com algum termo de 3 letras ou mais: é o mínimo para o
 * índice de trigramas ajudar. Abaixo disso a consulta varreria a tabela inteira,
 * e a busca espera o catálogo local.
 */
export const servidorResponde = (termos: readonly string[]) => termos.some((t) => t.length >= 3);

export type BuscaRemota = { ok: true; itens: ResultadoBusca[] } | { ok: false; motivo: string };

/**
 * Converte a resposta do banco em resultados, ou `null` se algo não bate: um
 * resultado errado com cara de certo é pior do que esperar o catálogo.
 */
export function resultadosDoServidor(corpo: RespostaBusca, tamanhos: ReadonlyMap<string, number>): ResultadoBusca[] | null {
  if (!Array.isArray(corpo?.itens) || !Array.isArray(corpo.colecoes)) return null;
  const colecoes = new Map<number, ColecaoDoItem>();
  for (const c of corpo.colecoes) {
    if (!Array.isArray(c) || !Number.isSafeInteger(c[0]) || typeof c[1] !== 'string' || (c[2] !== 'ppg' && c[2] !== 'tcc')) return null;
    const bytes = tamanhos.get(`${c[2]}\u0000${c[1]}`);
    colecoes.set(c[0], bytes ? { nome: c[1], catalogo: c[2], bytes } : { nome: c[1], catalogo: c[2] });
  }
  const resultados: ResultadoBusca[] = [];
  for (const item of corpo.itens) {
    if (!Array.isArray(item) || typeof item[0] !== 'string' || !TIPOS.includes(item[1] as TipoBusca)
      || !Number.isSafeInteger(item[2]) || !Array.isArray(item[3])) return null;
    const cols = item[3].map((p) => colecoes.get(p));
    if (cols.some((c) => !c)) return null;
    resultados.push({ nome: item[0], tipo: item[1] as TipoBusca, registros: item[2], colecoes: cols as ColecaoDoItem[] });
  }
  return resultados;
}

/**
 * Os primeiros `limite` itens do acervo para os termos, conferidos contra a base
 * publicada (`files` do manifesto). Nunca lança, a não ser que `signal` aborte.
 */
export async function buscarNoServidor(
  config: ConfigIndice, termos: readonly string[], limite: number,
  files: Record<string, string> | undefined, tamanhos: ReadonlyMap<string, number>, signal?: AbortSignal,
): Promise<BuscaRemota> {
  if (!files) return { ok: false, motivo: 'manifesto sem hashes das bases' };
  try {
    const tempo = AbortSignal.timeout(TEMPO_LIMITE);
    const r = await fetch(`${config.url}/rest/v1/rpc/busca_no_acervo`, {
      method: 'POST',
      headers: { apikey: config.chave, authorization: `Bearer ${config.chave}`, 'content-type': 'application/json' },
      body: JSON.stringify({ termos, limite }),
      signal: signal ? AbortSignal.any([signal, tempo]) : tempo,
    });
    if (!r.ok) return { ok: false, motivo: `índice respondeu ${r.status}` };
    const corpo = await r.json() as RespostaBusca;
    // O carimbo é o do próprio espelho (`busca_meta`), gravado na mesma carga:
    // espelho vazio ou de outra base não passa daqui.
    if (!corpo?.sha256_pos || !await indiceConfere(corpo, files)) return { ok: false, motivo: 'índice de outra versão da base' };
    const itens = resultadosDoServidor(corpo, tamanhos);
    return itens ? { ok: true, itens } : { ok: false, motivo: 'resposta inválida do índice' };
  } catch (erro) {
    signal?.throwIfAborted();
    const fora = erro instanceof DOMException && erro.name === 'TimeoutError';
    return { ok: false, motivo: fora ? 'o índice não respondeu a tempo' : 'não foi possível falar com o índice' };
  }
}
