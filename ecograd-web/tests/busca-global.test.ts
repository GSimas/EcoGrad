import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buscarNoAcervo, colecoesDoItem, colecoesDosItens, dentroDoOrcamento, ORCAMENTO_DOWNLOAD_BYTES, itemDoAcervo, itemInteiro, itensDaEntidade, juntarPapeis, pessoaInteira, prepararBusca, termoDoAcervo, type IndiceBusca } from '../src/lib/busca-global';
import { correspondeBusca, filtrarPorRelevancia } from '../src/lib/utils';

const indice: IndiceBusca = {
  schema: 1,
  tipos: ['Documento', 'Autor', 'Orientador', 'Co-orientador', 'Palavra-chave', 'Macrotema'],
  colecoes: [['Mestrado A', 'ppg'], ['TCC B', 'tcc']],
  itens: [
    ['Gestão pública', 4, 3, [0]],
    ['Avaliação da gestão escolar', 0, 1, [1]],
    ['Gestão', 5, 9, [1, 0]],
    ['Congestão urbana', 0, 20, [0]],
    ['Silva, Gestão', 1, 1, [0]],
  ],
};

test('busca no acervo ignora acentos e ordena por nome exato, início, palavra e trecho', () => {
  const busca = prepararBusca(indice);
  assert.deepEqual(
    buscarNoAcervo(busca, 'GESTAO').map((r) => r.nome),
    ['Gestão', 'Gestão pública', 'Avaliação da gestão escolar', 'Silva, Gestão', 'Congestão urbana'],
  );
  assert.deepEqual(buscarNoAcervo(busca, ' g '), []);

  const [gestao] = buscarNoAcervo(busca, 'gestão');
  assert.equal(gestao.tipo, 'Macrotema');
  assert.deepEqual(colecoesDoItem(gestao), { programas: ['Mestrado A'], cursosTcc: ['TCC B'], omitidas: 0 });
  // Com o tamanho do manifesto, um orçamento menor que as duas deixa só a maior.
  const [comTamanho] = buscarNoAcervo(prepararBusca({ ...indice, bytes: [600, 500] }), 'gestão');
  assert.deepEqual(comTamanho.colecoes, [{ nome: 'TCC B', catalogo: 'tcc', bytes: 500 }, { nome: 'Mestrado A', catalogo: 'ppg', bytes: 600 }]);
  assert.deepEqual(colecoesDoItem(comTamanho, 1000), { programas: [], cursosTcc: ['TCC B'], omitidas: 1 });
  assert.deepEqual(colecoesDoItem(comTamanho, 1100), { programas: ['Mestrado A'], cursosTcc: ['TCC B'], omitidas: 0 });
  assert.equal(itemDoAcervo(indice, 'Autor', ' Silva, Gestão ')?.nome, 'Silva, Gestão');
  assert.equal(itemDoAcervo(indice, 'Orientador', 'Silva, Gestão'), null);
});

test('termos em qualquer ordem acham o nome oficial do acervo', () => {
  const busca = prepararBusca({ ...indice, itens: [...indice.itens, ['Souza, Richard Demo', 1, 3, [0]], ['Demolição de estruturas', 0, 1, [0]]] });
  for (const consulta of ['Richard Demo', 'Demo Richard', 'Demo', 'Richard', 'souza, richard']) {
    assert.ok(buscarNoAcervo(busca, consulta).some((r) => r.nome === 'Souza, Richard Demo'), consulta);
  }
  assert.equal(buscarNoAcervo(busca, 'souza richard demo')[0].nome, 'Souza, Richard Demo');
  // Um termo sozinho que é palavra inteira do nome vem antes de nomes que só começam com ele.
  assert.equal(buscarNoAcervo(busca, 'Demo')[0].nome, 'Souza, Richard Demo');
  assert.equal(buscarNoAcervo(busca, 'Richard')[0].nome, 'Souza, Richard Demo');
  assert.deepEqual(filtrarPorRelevancia(['Democracia', 'Richardson, Ana', 'Souza, Richard Demo'], 'demo'), ['Souza, Richard Demo', 'Democracia']);
  assert.deepEqual(filtrarPorRelevancia(['Democracia', 'Richardson, Ana', 'Souza, Richard Demo'], 'richard'), ['Souza, Richard Demo', 'Richardson, Ana']);
  assert.deepEqual(buscarNoAcervo(busca, 'Demo Richard').map((r) => r.nome), ['Souza, Richard Demo']);
  assert.ok(correspondeBusca('Souza, Richard Demo', 'demo SOUZA'));
  assert.equal(correspondeBusca('Souza, Richard Demo', 'richard silva'), false);
});

test('o termo clicado numa nuvem acha a entidade sem saber o tipo dela', () => {
  // A nuvem do acervo entrega os termos normalizados, sem acento e em minúsculas;
  // a do dossiê entrega o que estava no texto. Os dois precisam achar o mesmo item.
  assert.equal(termoDoAcervo(indice, 'gestao')?.nome, 'Gestão');
  assert.equal(termoDoAcervo(indice, 'GESTÃO')?.nome, 'Gestão');
  assert.equal(termoDoAcervo(indice, '  Gestão  ')?.nome, 'Gestão');

  // "Gestão pública" é palavra-chave e "Gestão" é macrotema: nomes diferentes,
  // itens diferentes. A busca é por igualdade, não por trecho.
  assert.equal(termoDoAcervo(indice, 'gestão pública')?.tipo, 'Palavra-chave');
  assert.equal(termoDoAcervo(indice, 'congestão'), null);

  // Termo que só existe dentro de um título não é entidade: o modal precisa
  // disso para dizer que não há o que abrir, em vez de abrir a coisa errada.
  assert.equal(termoDoAcervo(indice, 'escolar'), null);
  assert.equal(termoDoAcervo(indice, ''), null);

  // Homônimo entre tipos: o temático vence o nome de pessoa.
  const comHomonimo: IndiceBusca = { ...indice, itens: [...indice.itens, ['Gestão', 1, 40, [0]]] };
  const achado = termoDoAcervo(comHomonimo, 'gestao');
  assert.equal(achado?.tipo, 'Macrotema');
  assert.equal(achado?.registros, 9);
});

test('entidade do dossiê acha o item do índice sem diferenciar acento e caixa, e a pessoa em todos os papéis', () => {
  const idx: IndiceBusca = {
    ...indice,
    itens: [['ostras', 4, 5, [0]], ['Ostras', 5, 2, [1]], ['Bainy, Afonso', 1, 1, [1]], ['Bainy, Afonso ', 2, 7, [0, 1]], ['Bainy, Afonsa', 2, 1, [0]]],
  };
  assert.deepEqual(itensDaEntidade(idx, 'Palavra-chave', ' OSTRAS ').map((i) => [i.nome, i.tipo]), [['ostras', 'Palavra-chave']]);
  assert.deepEqual(itensDaEntidade(idx, 'Pessoa', 'Bainy, Afonso').map((i) => i.tipo), ['Autor', 'Orientador']);
  assert.deepEqual(itensDaEntidade(idx, 'Orientador', 'Bainy, Afonso')[0].colecoes.map((c) => c.nome), ['Mestrado A', 'TCC B']);
  assert.deepEqual(itensDaEntidade(idx, 'Macrotema', 'Inexistente'), []);
});

const MiB = 1024 * 1024;
const col = (nome: string, mib?: number) => (mib === undefined ? { nome, catalogo: 'ppg' as const } : { nome, catalogo: 'ppg' as const, bytes: mib * MiB });

test('o orçamento de download conta bytes, não coleções', () => {
  // Muitas coleções pequenas cabem; o antigo teto de 8 cortaria as 12.
  const pequenas = Array.from({ length: 12 }, (_, i) => col(`P${i}`, 0.5));
  assert.equal(dentroDoOrcamento(pequenas).omitidas, 0);
  // A maior entra sempre, mesmo sozinha passando do orçamento: sem ela o item nem abre.
  assert.deepEqual(dentroDoOrcamento([col('Enorme', 12), col('Pequena', 1)]).escolhidas.map((c) => c.nome), ['Enorme']);
  // Uma grande que não cabe não impede as menores depois dela.
  const r = dentroDoOrcamento([col('A', 6), col('B', 5), col('C', 3), col('D', 1)]);
  assert.deepEqual([r.escolhidas.map((c) => c.nome), r.omitidas, r.bytes / MiB], [['A', 'C', 'D'], 1, 10]);
  // Sem tamanho conhecido, cada coleção vale 1/8 do orçamento: volta a regra antiga de 8.
  const semTamanho = Array.from({ length: 11 }, (_, i) => col(`S${i}`));
  assert.equal(dentroDoOrcamento(semTamanho).escolhidas.length, 8);
  assert.equal(dentroDoOrcamento(semTamanho, Infinity).omitidas, 0);
});

test('vários itens dividem um orçamento só, e a maior coleção de cada um entra', () => {
  const item = (nome: string, colecoes: ReturnType<typeof col>[]) => ({ nome, tipo: 'Palavra-chave' as const, registros: 1, colecoes });
  const a = item('a', [col('A1', 6), col('A2', 3), col('Comum', 1)]);
  const b = item('b', [col('B1', 7), col('Comum', 1)]);
  // A1 e B1 são obrigatórias (13 MiB, já acima do orçamento); o resto fica de fora.
  assert.deepEqual(colecoesDosItens([a, b]), { programas: ['A1', 'B1'], cursosTcc: [], omitidas: 2 });
  // Com folga, alterna por posição e não repete a coleção comum.
  assert.deepEqual(colecoesDosItens([a, b], 20 * MiB).programas, ['A1', 'B1', 'A2', 'Comum']);
  assert.equal(ORCAMENTO_DOWNLOAD_BYTES, 10 * MiB);
});

test('a pessoa escolhida traz todos os papéis e todas as coleções, uma linha só', () => {
  const base: IndiceBusca = { ...indice, itens: [
    ['Barbi, Ivo', 2, 108, [0]], ['Barbi, Ivo', 1, 2, [1]], ['Barbi, Ivone', 1, 1, [0]], ['Barbi, Ivo', 3, 5, [0, 1]], ['barbi', 4, 1, [0]],
  ] };
  const achados = buscarNoAcervo(prepararBusca(base), 'barbi');
  const juntos = juntarPapeis(achados);
  assert.deepEqual(juntos.filter((i) => i.tipo === 'Pessoa').map((i) => [i.nome, i.registros]), [['Barbi, Ivo', 115], ['Barbi, Ivone', 1]]);
  assert.ok(juntos.some((i) => i.tipo === 'Palavra-chave'), 'o que não é pessoa fica');
  const inteira = itemInteiro(base, itemDoAcervo(base, 'Orientador', 'Barbi, Ivo')!);
  assert.deepEqual(inteira.papeis, [['Autor', 2], ['Orientador', 108], ['Co-orientador', 5]]);
  assert.deepEqual(colecoesDoItem(inteira), { programas: ['Mestrado A'], cursosTcc: ['TCC B'], omitidas: 0 });
  // Grafias unificadas entram juntas, sob o primeiro nome; quem não está entre elas, não.
  assert.equal(pessoaInteira(achados, ['Barbi, Ivo', 'Barbi, Ivone'])?.registros, 116);
  assert.equal(pessoaInteira(achados, ['Silva']), null);
});
