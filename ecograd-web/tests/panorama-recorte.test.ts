import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comAcentos, descrever, docsDoItem, emComum, itensDoPanorama, mudancaRecente, type Trecho } from '../src/lib/panorama-recorte';
import type { Documento } from '../src/types';

const doc = (p: Partial<Documento>): Documento => ({
  titulo: 'T', nivel_academico: 'TCC (Graduação)', autores: ['Ana'], orientador: 'Barbi, Ivo', co_orientadores: [], palavras_chave: [],
  macrotema: 'Saúde Mental', resumo: '', programa_origem: 'TCC Enfermagem', url: '', ano: 2010, ...p,
});
const texto = (p: readonly Trecho[][]) => p.map((l) => l.map((t) => (typeof t === 'string' ? t : t.rotulo ?? t.nome)).join('')).join('\n');

test('o texto da coleção traz volume, período e temas, sem repetir o nome da área', () => {
  const docs = [
    doc({ palavras_chave: ['enfermagem', 'atencao primaria a saude'], resumo: 'Sobre a Atenção Primária à Saúde.', ano: 2001 }),
    doc({ palavras_chave: ['enfermagem', 'atencao primaria a saude'], ano: 2020, titulo: 'Novo' }),
    doc({ macrotema: 'TCC Enfermagem', ano: 2005 }),
  ];
  const t = texto(descrever(docs, { tipo: 'Coleção', nome: 'TCC Enfermagem' }));
  assert.match(t, /TCC Enfermagem reúne 3 registros de 2001 a 2020: 3 TCCs\./);
  assert.match(t, /concentram em Saúde Mental \(2\)\./);
  assert.match(t, /mais usadas são atenção primária à saúde \(2\)\./);
  assert.match(t, /Novo \(2020\)/);
  assert.equal(comAcentos('tcc', docs), 'tcc');
});

test('temas que só repetem a instituição ficam de fora', () => {
  const t = texto(descrever([doc({ macrotema: 'Pós-Graduação Santa Catarina', palavras_chave: ['dor', 'Teses', 'Brasil'] })], { tipo: 'Coleção', nome: 'TCC Enfermagem' }));
  assert.doesNotMatch(t, /Santa Catarina|teses \(|brasil/i);
  assert.match(t, /dor \(1\)/);
});

test('a pessoa é descrita pelos papéis, e o trabalho pelo próprio resumo', () => {
  const docs = [doc({}), doc({ orientador: 'X', co_orientadores: ['Barbi, Ivo'] }), doc({ orientador: 'X', autores: ['Outra'] })];
  const item = { tipo: 'Pessoa', nome: 'Barbi, Ivo' } as const;
  assert.match(texto(descrever(docsDoItem(docs, item), item)), /Barbi, Ivo aparece em 2 registros de 2010: na orientação de 1 e na coorientação de 1\./);
  const d = doc({ titulo: 'Um', resumo: `${'palavra '.repeat(100)}` });
  const t = texto(descrever([d], { tipo: 'Documento', nome: 'Um' }));
  assert.match(t, /Autoria: Ana\. Orientação: Barbi, Ivo\./);
  assert.match(t, /palavra…”/);
  assert.equal(texto(descrever([], item)), 'Nenhum registro carregado para este item.');
});

test('a mudança recente exige volume nos dois períodos e compara proporções', () => {
  const antes = Array.from({ length: 20 }, () => doc({ ano: 2005, palavras_chave: ['penicilina'] }));
  const depois = Array.from({ length: 20 }, (_, i) => doc({ ano: 2020, palavras_chave: i < 5 ? ['covid-19'] : [] }));
  assert.deepEqual(mudancaRecente([...antes, ...depois]), { desde: 2016, subiram: ['covid-19'], cairam: ['penicilina'] });
  assert.equal(mudancaRecente([...antes, ...depois.slice(0, 5)]), null);
});

test('vários itens: cada um por si e o que têm em comum', () => {
  assert.deepEqual(itensDoPanorama([], ['A', 'A', 'B']).map((i) => i.nome), ['A', 'B']);
  const a = doc({ palavras_chave: ['sono', 'dor'] }); const b = doc({ palavras_chave: ['sono'] }); const c = doc({ palavras_chave: ['dor', 'sono'] });
  const t = texto([emComum([a, b, c], [[a, b], [b, c]])]);
  assert.match(t, /^1 registro pertence a mais de um item\. Palavras-chave em comum: sono \(em 2 itens\) e dor \(em 2 itens\)\.$/);
  assert.deepEqual(emComum([a], [[a]]), []);
  // O item pequeno também aparece nos temas do conjunto.
  const grande = Array.from({ length: 9 }, (_, i) => doc({ macrotema: `Tema ${i % 3}` })); const pequeno = [doc({ macrotema: 'Raro' })];
  assert.match(texto(descrever([...grande, ...pequeno], null, [grande, pequeno])), /de cada item são Tema 0 \(3\), Tema 1 \(3\) e Raro \(1\)\./);
});
