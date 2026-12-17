import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoresConfirmam, cabeNoFiltro, enxugar, ligar, mesmoNome, urlSegura } from '../scripts/openalex-coletar.mjs';
import { semelhanca } from '../scripts/afericao-padroes.mjs';
import { linhasDoOpenAlex } from '../scripts/indice-producao.mjs';

const obra = (o) => ({ id: 'a', tipo: 'artigo', titulo: 'Redes e água no sul do Brasil', doi: null, veiculo: '(1111-1111) REVISTA', ano_min: 2020, ano_max: 2020, autores: ['ANA MARIA SOUZA', 'JOÃO DA SILVA'], ...o });
const w = (o) => ({ id: 'W1', doi: '10.1/a', titulo: 'Redes e Água no Sul do Brasil.', ano: 2020, tipo: 'article', citacoes: 3, autores: ['Ana M. Souza', 'J. Silva'], issn: ['1111-1111'], ...o });
const ids = (r) => r.pares.map((p) => [p.obra, p.w.id, p.via]);

test('nome: sobrenome e inicial nas duas fontes', () => {
  assert.ok(mesmoNome('J. M. Silva', 'JOÃO MARCOS DA SILVA'));
  assert.ok(mesmoNome('João Silva', 'SILVA, JOAO'));
  assert.ok(!mesmoNome('Ana Silva', 'JOÃO SILVA'));
  assert.ok(!mesmoNome('Silva', 'JOÃO SILVA'));
});

test('autores: dois em comum, ou todos se uma das listas só tem um; sem lista não confirma', () => {
  assert.ok(autoresConfirmam(['Ana Souza', 'J. Silva', 'X Y Zeta'], ['ANA SOUZA', 'JOÃO SILVA']));
  assert.ok(!autoresConfirmam(['Ana Souza', 'B. Lima'], ['ANA SOUZA', 'JOÃO SILVA']));
  assert.ok(autoresConfirmam(['Ana Souza'], ['ANA SOUZA', 'JOÃO SILVA']));
  assert.ok(!autoresConfirmam([], ['ANA SOUZA']));
});

test('pelo DOI: vale com título parecido ou com autores; o DOI sozinho não basta', () => {
  const o = obra({ doi: '10.1/a' });
  assert.deepEqual(ids(ligar([o], [w({ autores: [] })], [])), [['a', 'W1', 'doi']]);
  assert.deepEqual(ids(ligar([o], [w({ titulo: 'Networks and water in southern Brazil' })], [])), [['a', 'W1', 'doi']], 'título traduzido, mesmos autores');
  const r = ligar([o], [w({ titulo: 'Outro trabalho qualquer', autores: ['B. Lima', 'C. Dias'] })], []);
  assert.deepEqual([ids(r), r.conta.doi_recusado], [[], 1]);
});

test('pelo título: exige ano vizinho, tipo compatível e autores', () => {
  assert.deepEqual(ids(ligar([obra()], [], [w({ ano: 2021 })])), [['a', 'W1', 'titulo']]);
  for (const ruim of [{ ano: 2022 }, { tipo: 'preprint' }, { tipo: 'conference-paper' }, { autores: ['B. Lima', 'C. Dias'] }]) {
    assert.deepEqual(ids(ligar([obra()], [], [w(ruim)])), [], JSON.stringify(ruim));
  }
});

test('obra retratada: o prefixo da editora no título não impede a ligação', () => {
  for (const p of ['RETRACTED: ', 'RETRACTED ARTICLE: ', 'Retracted chapter: ']) assert.deepEqual(ids(ligar([obra()], [], [w({ titulo: p + w().titulo, retratado: true })])), [['a', 'W1', 'titulo']], p);
});

test('dois DOIs para o mesmo título: decide o ISSN declarado; sem ele, fica sem par', () => {
  const dois = [w(), w({ id: 'W2', doi: '10.1/b', issn: ['2222-2222'], citacoes: 99 })];
  assert.deepEqual(ids(ligar([obra()], [], dois)), [['a', 'W1', 'titulo']]);
  assert.deepEqual(ids(ligar([obra()], [], [w({ issn: ['2222-2222'] })])), [], 'mesmo título só em outra revista');
  assert.deepEqual(ids(ligar([obra()], [], [w({ issn: [] })])), [['a', 'W1', 'titulo']], 'o OpenAlex não diz a revista');
  const r = ligar([obra({ veiculo: 'REVISTA SEM ISSN' })], [], dois);
  assert.deepEqual([ids(r), r.conta.ambigua], [[], 1]);
});

test('só http(s) vira link, e DOI com separador não entra na lista', () => {
  assert.equal(urlSegura('javascript:alert(1)'), null);
  assert.equal(urlSegura('https://a.br/x.pdf'), 'https://a.br/x.pdf');
  assert.equal(urlSegura(undefined), null);
  assert.ok(cabeNoFiltro('10.1590/s0104-07072017') && !cabeNoFiltro('10.1/a:b') && !cabeNoFiltro('10.1/a,b'));
});

test('enxugar: ids curtos, DOI em minúsculas e resumo só como sim ou não', () => {
  const r = enxugar({ id: 'https://openalex.org/W9', doi: 'https://doi.org/10.1/ABC', title: null, abstract_inverted_index: { Redes: [0] }, is_retracted: true, authorships: [{ raw_author_name: 'Ana' }, {}] });
  assert.deepEqual([r.id, r.doi, r.titulo, r.resumo, r.retratado, r.autores, r.citacoes], ['W9', '10.1/abc', '', true, true, ['Ana'], 0]);
  assert.ok(semelhanca('RETRACTED: Redes e água', 'Redes e <i>água</i>') === 1);
});

test('derivação: só obras que existem, com a data da coleta; sem arquivo, tabela vazia', () => {
  const arquivo = { schema: 1, coletado_em: '2026-12-16T20:00:00Z', colunas: ['obra', 'openalex', 'via', 'doi', 'citacoes', 'acesso', 'url', 'resumo', 'retratado'],
    linhas: [['a', 'W1', 'doi', '10.1/a', 3, 'gold', null, true, false], ['sumiu', 'W2', 'doi', null, 0, null, null, false, false]] };
  assert.deepEqual(linhasDoOpenAlex(arquivo, new Set(['a'])), [['a', 'W1', 'doi', '10.1/a', 3, 'gold', null, true, false, '2026-12-16']]);
  assert.deepEqual(linhasDoOpenAlex(null, new Set(['a'])), []);
  assert.throws(() => linhasDoOpenAlex({ ...arquivo, schema: 2 }, new Set()), /esquema 2/);
});
