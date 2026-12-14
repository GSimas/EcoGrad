/**
 * Deriva as duas tabelas do recorte servido pelo índice (ADR 005).
 *
 *   npm run indice:recorte      (junto de indice:derivar, antes da carga)
 *
 * Grava em `indice-out/`:
 * - `registro_publicado.csv`: cada registro **exatamente como está no
 *   fragmento de coleção publicado**, endereçado por (catálogo, posição). A
 *   posição é o índice do registro na base depois dos lotes da coleta, o mesmo
 *   `indices` de `collection-shards.mjs`: é o que deixa o worker ordenar e
 *   deduplicar o que vem do banco junto com o que vem da CDN.
 * - `registro_publicado_chave.csv`: as chaves pelas quais o registro entra num
 *   recorte, calculadas por `chavesDoDocumento` — o **mesmo código** que o
 *   navegador usa para recortar as coleções baixadas, empacotado pelo esbuild.
 *   Normalizar em SQL seria uma segunda regra, e o recorte remoto e o local
 *   passariam a devolver documentos diferentes sem ninguém notar.
 *
 * Diferente de `registro`, estas tabelas não deduplicam nem unificam nada: são
 * o espelho dos fragmentos. Por isso entram também os registros sem título, que
 * `indice-derivar` pula por não terem obra, mas que um recorte por pessoa alcança.
 */
import { gunzipSync } from 'node:zlib';
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { normalizarDocumentos } from '../src/lib/data-loader';
import { chavesDoDocumento } from '../src/lib/recorte';
import { aplicarColetas, lotesDoRepositorio } from './collection-batches.mjs';

const raizApp = resolve(process.cwd());
const raizRepo = resolve(raizApp, '..');
const destino = join(raizApp, 'indice-out');
mkdirSync(destino, { recursive: true });

function ler(nome: string): unknown[] {
  const caminho = [join(raizRepo, nome), join(raizApp, 'public', 'data', nome)].find(existsSync);
  if (!caminho) throw new Error(`Base ausente: ${nome}`);
  return JSON.parse(gunzipSync(readFileSync(caminho)).toString('utf8'));
}

/** CSV do Postgres: aspas dobradas, tudo entre aspas, vazio vira \N (NULL). */
const campo = (v: unknown) => (v === null || v === undefined || v === '' ? '\\N' : `"${String(v).replace(/"/g, '""')}"`);
function escritor(nome: string) {
  const fluxo = createWriteStream(join(destino, nome), { encoding: 'utf8' });
  let total = 0;
  return {
    async escrever(...vs: unknown[]) {
      total += 1;
      if (!fluxo.write(vs.map(campo).join(',') + '\n')) await new Promise((r) => fluxo.once('drain', r));
    },
    get total() { return total; },
    fim: () => new Promise((r) => fluxo.end(r)),
  };
}

// O mesmo acervo de `indice-derivar` e de `sync-data`: bases mais lotes da coleta.
const acervo = aplicarColetas({ ppg: ler('base_consolidada_ufsc.json.gz'), tcc: ler('base_tcc_ufsc.json.gz') }, lotesDoRepositorio(raizRepo));

const fRegistro = escritor('registro_publicado.csv');
const fChave = escritor('registro_publicado_chave.csv');
let maiorDoc = 0;

for (const catalogo of ['ppg', 'tcc'] as const) {
  const registros = acervo[catalogo] as unknown[];
  for (let posicao = 0; posicao < registros.length; posicao++) {
    const bruto = registros[posicao];
    // `collectionShards` pula o que não é objeto, sem renumerar os demais.
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) continue;
    const json = JSON.stringify(bruto);
    maiorDoc = Math.max(maiorDoc, json.length);
    await fRegistro.escrever(catalogo, posicao, json);
    const [doc] = normalizarDocumentos([bruto]);
    for (const [c, k] of chavesDoDocumento(doc)) {
      // A coleção inteira continua vindo da CDN, onde o cache é imutável: o banco
      // só responde pelos itens, e a chave de coleção não precisa existir aqui.
      if (c === 'colecao') continue;
      await fChave.escrever(c, k, catalogo, posicao);
    }
  }
}
await Promise.all([fRegistro.fim(), fChave.fim()]);

console.log(`registros publicados ${fRegistro.total}`);
console.log(`chaves de recorte    ${fChave.total}`);
console.log(`maior registro       ${(maiorDoc / 1024).toFixed(0)} KB`);
console.log(`\nCSV em ${destino}`);
