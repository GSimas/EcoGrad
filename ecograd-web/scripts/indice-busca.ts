/**
 * Deriva o espelho do catálogo de busca para o índice (ADR 006).
 *
 *   npm run indice:busca      (junto de indice:derivar, antes da carga)
 *
 * Grava em `indice-out/`:
 * - `busca_colecao.csv` e `busca_item.csv`: o catálogo que `sync-data` publica,
 *   saído da **mesma função** (`partesBusca`), na numeração do catálogo inteiro
 *   — nomes, depois títulos — e com a chave de cada item calculada por
 *   `chaveBusca` (e as formas `palavrasBusca` e `compactaBusca` dela), o código do
 *   navegador, empacotado pelo esbuild.
 * - `busca_meta.csv`: o carimbo do espelho, com os hashes das bases e dos lotes
 *   lidos aqui — os mesmos que o `manifest.json` publica para esses arquivos.
 */
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chaveBusca, compactaBusca, palavrasBusca } from '../src/lib/utils';
import { partesBusca } from './busca-index.mjs';
import { aplicarColetas, BATCH_FILE } from './collection-batches.mjs';

const raizApp = resolve(process.cwd());
const raizRepo = resolve(raizApp, '..');
const destino = join(raizApp, 'indice-out');
mkdirSync(destino, { recursive: true });

const sha256 = (dados: Buffer | string) => createHash('sha256').update(dados).digest('hex');

function lerBase(nome: string) {
  const caminho = [join(raizRepo, nome), join(raizApp, 'public', 'data', nome)].find(existsSync);
  if (!caminho) throw new Error(`Base ausente: ${nome}`);
  const bruto = readFileSync(caminho);
  return { docs: JSON.parse(gunzipSync(bruto).toString('utf8')) as unknown[], sha256: sha256(bruto) };
}

/**
 * CSV do Postgres: tudo entre aspas, aspas dobradas. Texto vazio sai como `""`
 * (texto vazio), e não como NULL — as colunas daqui são todas `not null`.
 */
const campo = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
function escritor(nome: string) {
  const fluxo = createWriteStream(join(destino, nome), { encoding: 'utf8' });
  return {
    async escrever(...vs: unknown[]) {
      if (!fluxo.write(vs.map(campo).join(',') + '\n')) await new Promise((r) => fluxo.once('drain', r));
    },
    fim: () => new Promise((r) => fluxo.end(r)),
  };
}

const pos = lerBase('base_consolidada_ufsc.json.gz');
const tcc = lerBase('base_tcc_ufsc.json.gz');
// Os mesmos lotes, na mesma ordem, que `sync-data` aplica e publica no manifesto.
const pastaColetas = join(raizRepo, 'coletas');
const nomesLotes = existsSync(pastaColetas) ? readdirSync(pastaColetas).filter((n) => BATCH_FILE.test(n)).sort() : [];
const lotes = nomesLotes.map((n) => ({ nome: n, bruto: readFileSync(join(pastaColetas, n)) }));
const bases = aplicarColetas({ ppg: pos.docs, tcc: tcc.docs }, lotes.map((l) => JSON.parse(gunzipSync(l.bruto).toString('utf8'))));

const { nomes, titulos } = partesBusca(bases);
const itens = [...nomes.itens, ...titulos.itens];

// O Postgres não guarda o caractere NUL em texto; melhor parar aqui, com o nome
// do item, do que no meio do COPY.
const comNul = [...nomes.colecoes.map(([n]) => n), ...itens.map(([n]) => n)].find((n) => n.includes('\u0000'));
if (comNul !== undefined) throw new Error(`Nome com caractere NUL no catálogo: ${JSON.stringify(comNul.slice(0, 80))}`);

const fColecao = escritor('busca_colecao.csv');
for (const [posicao, [nome, catalogo]] of nomes.colecoes.entries()) await fColecao.escrever(posicao, nome, catalogo);
await fColecao.fim();

const fItem = escritor('busca_item.csv');
for (const [posicao, [nome, tipo, registros, colecoes]] of itens.entries()) {
  const chave = chaveBusca(nome);
  await fItem.escrever(posicao, nome, nomes.tipos[tipo], registros, `{${colecoes.join(',')}}`, chave, palavrasBusca(chave), compactaBusca(chave));
}
await fItem.fim();

// O mesmo valor que `indice-derivar` grava em `indice_meta.sha256_lotes` e que o
// navegador recalcula do manifesto (`shaDosLotes`).
const shaLotes = sha256(lotes.map((l) => `${l.nome}:${sha256(l.bruto)}`).join('\n'));
const fMeta = escritor('busca_meta.csv');
await fMeta.escrever('t', pos.sha256, tcc.sha256, shaLotes, itens.length);
await fMeta.fim();

console.log(`lotes aplicados   ${nomesLotes.length}`);
console.log(`coleções          ${nomes.colecoes.length}`);
console.log(`itens             ${itens.length} (${nomes.itens.length} nomes, ${titulos.itens.length} títulos)`);
console.log(`\nCSV em ${destino}`);
