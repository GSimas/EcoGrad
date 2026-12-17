/**
 * A checagem de idade do índice (D1 do ADR 001), sem rede e sem `import.meta`:
 * a mesma regra serve à conversa (`indice-remoto.ts`, na página) e ao recorte
 * servido pelo índice (`recorte-remoto.ts`, no worker de ingestão).
 */

/** Nomes dos arquivos no manifesto, que são a referência de idade do índice. */
export const BASE_POS = 'base_consolidada_ufsc.json.gz';
export const BASE_TCC = 'base_tcc_ufsc.json.gz';
/** Lotes da coleta semanal no manifesto: `coletas/2026-09-14T060000Z.json.gz`. */
const LOTE = /^coletas\/.+\.json\.gz$/;

/**
 * O mesmo valor que `indice-derivar.mjs` grava em `sha256_lotes`: sha256 dos
 * pares `nome:sha256` de cada lote, na ordem de aplicação (a do nome). Sem lote
 * nenhum, é o sha da string vazia — e não um caso especial, para que um índice
 * antigo e um acervo sem coleta comparem igual.
 *
 * Guardado por objeto: quem reaproveita o mesmo `files` (a produção da CAPES, a
 * cada página) calcula uma vez só.
 */
export function shaDosLotes(files: Record<string, string>): Promise<string> {
  let sha = calculados.get(files);
  if (!sha) { sha = calcularShaDosLotes(files); calculados.set(files, sha); }
  return sha;
}
const calculados = new WeakMap<Record<string, string>, Promise<string>>();

async function calcularShaDosLotes(files: Record<string, string>): Promise<string> {
  const texto = Object.keys(files).filter((n) => LOTE.test(n)).sort()
    .map((n) => `${n.slice('coletas/'.length)}:${files[n]}`).join('\n');
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface CarimboIndice { sha256_pos: string | null; sha256_tcc: string | null; sha256_lotes: string | null }

/**
 * O índice foi gerado das bases e dos lotes que o site publica?
 *
 * Os lotes contam separado porque as bases **nunca são reescritas**: a coleta
 * semanal acrescenta `coletas/<data>.json.gz`, e os hashes das duas bases
 * continuam idênticos. `sha256_lotes` ausente é índice carregado antes de a
 * coluna existir: a comparação cai para as duas bases, como era.
 */
export async function indiceConfere(carimbo: CarimboIndice, files: Record<string, string>): Promise<boolean> {
  if (!files[BASE_POS] || !files[BASE_TCC]) return false;
  const lotesConferem = carimbo.sha256_lotes === null || carimbo.sha256_lotes === undefined
    || carimbo.sha256_lotes === await shaDosLotes(files);
  return files[BASE_POS] === carimbo.sha256_pos && files[BASE_TCC] === carimbo.sha256_tcc && lotesConferem;
}
