import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aceitas, lerDecisoes, planilha, propor } from '../scripts/capes-programas.mjs';

const montar = (definicao, documentados) => {
  const colecoes = new Map(); const colecaoDe = new Map(); const pares = [];
  for (const [colecao, registros, porPrograma] of definicao) {
    colecoes.set(colecao, registros);
    for (const [programa, n] of Object.entries(porPrograma)) for (let i = 0; i < n; i++) {
      const url = `${colecao}/${programa}/${i}`; colecaoDe.set(url, colecao); pares.push({ url, programa, ano: 2018 + (i % 5) });
    }
  }
  pares.push({ url: 'fora/1', programa: '41001010001P6', ano: 2020 });
  const nomes = new Map([['41001010015P7', 'EDUCAÇÃO'], ['41001010011P1', 'DIREITO'], ['41001010158P2', 'DIREITO'], ['31075010001P2', 'MATEMÁTICA EM REDE NACIONAL'], ['41001010062P5', 'URBANISMO']]);
  return propor({ pares, colecoes, colecaoDe, nomes, documentados });
};

test('sugere o programa da maioria das teses e diz por que conferir', () => {
  const { linhas, semColecao } = montar([
    ['Educação', 100, { '41001010015P7': 40 }],
    ['Direito', 90, { '41001010011P1': 30, '41001010158P2': 1 }],
    ['Direito (MP)', 50, { '41001010158P2': 25 }],
    ['Matemática (MP)', 60, { '31075010001P2': 30 }],
    ['Urbanismo', 80, { '41001010062P5': 5 }],
    ['Mista', 70, { '41001010015P7': 18, '41001010011P1': 12 }],
    ['Antiga', 300, {}],
  ]);
  const de = Object.fromEntries(linhas.map((l) => [l.colecao, l]));
  assert.equal(semColecao.length, 1, 'par sem coleção no RI é contado à parte');
  assert.deepEqual([de['Educação'].sugestao, de['Educação'].codigo, de['Educação'].anos], ['aceitar', '41001010015P7', [2018, 2022]]);
  assert.equal(de['Direito'].sugestao, 'aceitar', '30 de 31 é 97%');
  assert.deepEqual(de['Direito'].outros, [['41001010158P2', 1]]);
  assert.equal(de['Direito (MP)'].codigo, '41001010158P2', 'mesmo nome na CAPES, programa decidido pelas teses');
  assert.match(de['Matemática (MP)'].motivo, /programa em rede/);
  assert.match(de['Urbanismo'].motivo, /poucas teses ligadas \(5\)/);
  assert.match(de['Mista'].motivo, /só 60%/);
  assert.equal(de['Antiga'].sugestao, 'sem dados');
  assert.deepEqual(de['Antiga'].irmas, []);
  assert.deepEqual(de['Educação'].irmas, ['Mista'], 'outra coleção que cai no mesmo programa');
});

test('vínculo documentado diferente da sugestão manda conferir', () => {
  const { linhas } = montar([['Educação', 100, { '41001010015P7': 40 }]], new Map([['Educação', '41001010011P1']]));
  assert.equal(linhas[0].sugestao, 'conferir');
  assert.match(linhas[0].motivo, /difere do vínculo documentado/);
});

test('a planilha guarda as decisões, que valem para a coleção e o programa', () => {
  const { linhas } = montar([['Educação', 100, { '41001010015P7': 40 }], ['Antiga', 300, {}]]);
  const texto = planilha(linhas, new Map([['Educação|41001010015P7', { decisao: 'aceitar', observacao: 'conferido' }]]));
  assert.ok(texto.startsWith('﻿decisao;observacao;sugestao'));
  const decisoes = lerDecisoes(texto);
  assert.deepEqual(decisoes.get('Educação|41001010015P7'), { decisao: 'aceitar', observacao: 'conferido' });
  assert.equal(decisoes.size, 1);
  assert.throws(() => lerDecisoes('decisao;colecao;codigo\ntalvez;X;Y\n'), /Decisão inválida/);
});

test('só a linha aceita vira ligação pelas teses, com a evidência', () => {
  const { linhas } = montar([['Educação', 100, { '41001010015P7': 40 }], ['Direito', 90, { '41001010011P1': 30 }], ['Antiga', 300, {}]]);
  const decisoes = new Map([['Educação|41001010015P7', { decisao: 'aceitar' }], ['Direito|41001010011P1', { decisao: 'duvida' }]]);
  assert.deepEqual(aceitas(linhas, decisoes), [{ colecao: 'Educação', codigo: '41001010015P7', nomeCapes: 'EDUCAÇÃO', tesesLigadas: 40, registros: 100, anos: [2018, 2022] }]);
});
