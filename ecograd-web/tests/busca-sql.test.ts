/**
 * A busca servida pelo índice (indice/busca.sql) tem de devolver a lista que o
 * catálogo local devolve, na mesma ordem. O SQL reescreve `nivelBusca`; este
 * teste é o que impede as duas regras de divergirem sem ninguém notar.
 *
 * Roda o `busca.sql` de verdade num Postgres embutido (PGlite, com pg_trgm), sobre
 * uma amostra do catálogo publicado mais nomes escolhidos para os cantos da regra:
 * separadores, espaços Unicode, metacaracteres de expressão regular e de `like`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { buscarNoAcervo, prepararBusca, type IndiceBusca } from '../src/lib/busca-global';
import { resultadosDoServidor, servidorResponde } from '../src/lib/busca-remota';
import { chaveBusca, compactaBusca, palavrasBusca, termosBusca } from '../src/lib/utils';

// Sem tipos pela resolução de módulos dos testes (CommonJS): o PGlite só os declara em `exports`.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PGlite } = require('@electric-sql/pglite') as { PGlite: new (o?: object) => Banco };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { pg_trgm } = require('@electric-sql/pglite/contrib/pg_trgm') as { pg_trgm: unknown };
interface Banco {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
}

const raiz = process.cwd();
const TIPOS: IndiceBusca['tipos'] = ['Documento', 'Autor', 'Orientador', 'Co-orientador', 'Palavra-chave', 'Macrotema'];

/** Uma amostra do catálogo publicado (as duas partes, na numeração do catálogo inteiro). */
function amostraPublicada(passo: number): IndiceBusca['itens'] {
  const dados = join(raiz, 'public', 'data');
  const ler = (padrao: RegExp) => {
    const nome = readdirSync(dados).find((n) => padrao.test(n));
    return nome ? (JSON.parse(gunzipSync(readFileSync(join(dados, nome))).toString('utf8')) as IndiceBusca).itens : [];
  };
  const itens = [...ler(/^busca-[a-f0-9]{64}\.json\.gz$/), ...ler(/^busca-titulos-[a-f0-9]{64}\.json\.gz$/)];
  return itens.filter((_, i) => i % passo === 0).map(([nome, tipo, registros]) => [nome, tipo, registros, [registros % 3]]);
}

const CANTOS: IndiceBusca['itens'] = [
  ['Educação', 5, 40, [0]],
  ['Educação ambiental', 4, 40, [1, 0]],
  ['Gestão  da  educação', 0, 40, [2]],
  ['Silva, Ana (org.)', 1, 3, [0]],
  ['ana silva', 1, 3, [1]],
  ['C. Silva', 2, 3, [2]],
  ['São-Paulo/Brasil', 4, 2, [0]],
  ['são paulo', 4, 2, [1]],
  ['100% orgânico', 0, 1, [0]],
  ['a_b e a.b', 0, 1, [1]],
  ['caminho\\com\\barras', 0, 1, [2]],
  ['nome\u00a0com\u2003espaços\u3000unicode', 1, 1, [0]],
  ['zero\u200blargura', 1, 1, [0]],
  [' espaço nas pontas ', 4, 5, [1]],
  ['[colchetes] {chaves} (parênteses) ^$.|?*+', 0, 1, [2]],
  ['análise; síntese, crítica', 4, 7, [0]],
  [', ;', 4, 1, [0]],
  ['Análise', 5, 7, [1]],
  ['tabulação\taqui', 0, 1, [2]],
];

const CONSULTAS = [
  'educação', 'educacao ambiental', 'ed', 'de', 'silva', 'ana silva', 'silva ana', 'c.', 'c. silva', '(org.)',
  'são-paulo', 'sao paulo', 'paulo/brasil', '100%', '%', 'a_b', '_', 'a.b', '\\', 'barras', 'com\\barras',
  'espaços', 'unicode', 'largura', 'pontas', '[colchetes]', '^$.|?*+', '{chaves}', 'análise', 'análise síntese',
  'síntese crítica', 'aqui', 'ab cd', 'ab c. silva', 'c. silva.', 'de educacao', 'educacao de', 'ambiental educacao', 'gestao educacao', 'organizacional', 'sustentab', 'engenharia de producao', 'ufsc',
];

test('busca_no_acervo devolve a mesma lista, na mesma ordem, que o catálogo local', async () => {
  const itens = [...amostraPublicada(40), ...CANTOS];
  const indice: IndiceBusca = { schema: 1, tipos: TIPOS, colecoes: [['Mestrado A', 'ppg'], ['TCC B', 'tcc'], ['Doutorado C', 'ppg']], itens };
  const local = prepararBusca(indice);

  const db = new PGlite({ extensions: { pg_trgm } });
  try {
    await db.exec('create extension pg_trgm; create role anon; create role authenticated;');
    await db.exec(readFileSync(join(raiz, 'indice', 'busca.sql'), 'utf8'));
    for (const [i, [nome, catalogo]] of indice.colecoes.entries()) {
      await db.query('insert into busca_colecao values ($1, $2, $3)', [i, nome, catalogo]);
    }
    await db.query(
      `insert into busca_item select posicao, nome, tipo, registros, colecoes::int[], chave, palavras, compacta
         from unnest($1::int[], $2::text[], $3::text[], $4::int[], $5::text[], $6::text[], $7::text[], $8::text[])
           as t(posicao, nome, tipo, registros, colecoes, chave, palavras, compacta)`,
      [
        itens.map((_, i) => i), itens.map(([n]) => n), itens.map(([, t]) => TIPOS[t]), itens.map(([, , r]) => r),
        itens.map(([, , , c]) => `{${c.join(',')}}`), itens.map(([n]) => chaveBusca(n)),
        itens.map(([n]) => palavrasBusca(chaveBusca(n))),
        // Vazia vai como NULL, como a carga por HTTPS a grava.
        itens.map(([n]) => compactaBusca(chaveBusca(n)) || null),
      ],
    );
    await db.exec("insert into busca_meta values (true, 'pos', 'tcc', 'lotes', 0)");

    for (const consulta of CONSULTAS) {
      const termos = termosBusca(consulta);
      if (termos.join('').length < 2) continue;
      // Sem termo de 3 letras, nenhum trigrama ajuda: o servidor recusa e o navegador usa o catálogo.
      if (!servidorResponde(termos)) {
        await assert.rejects(db.query('select busca_no_acervo($1::text[], 50)', [termos]), /termos curtos demais/);
        continue;
      }
      const { rows: [{ r }] } = await db.query<{ r: Parameters<typeof resultadosDoServidor>[0] }>(
        'select busca_no_acervo($1::text[], 50) as r', [termos],
      );
      assert.equal(r.sha256_pos, 'pos');
      const remotos = resultadosDoServidor(r, new Map());
      assert.ok(remotos, `resposta inválida para "${consulta}"`);
      assert.deepEqual(remotos, buscarNoAcervo(local, consulta, 50), `ordem diferente para "${consulta}"`);
    }

    // O carimbo vem do espelho: sem `busca_meta`, nada para conferir.
    await db.exec('delete from busca_meta');
    const { rows: [{ r: semCarimbo }] } = await db.query<{ r: { sha256_pos: string | null } }>("select busca_no_acervo(array['silva'], 5) as r");
    assert.equal(semCarimbo.sha256_pos, null);
    // Termos fora do formato são recusados, não respondidos com lista vazia.
    await assert.rejects(db.query("select busca_no_acervo(array['']::text[], 5)"), /termos inválidos/);
    await assert.rejects(db.query('select busca_no_acervo(array[]::text[], 5)'), /termos inválidos/);
  } finally {
    await db.close();
  }
});
