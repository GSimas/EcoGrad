import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agruparIdiomas, buscarIndicadores, indicadoresValidos, lerIndicadores, parte } from '../src/lib/producao-indicadores';
import { shaDosLotes } from '../src/lib/idade-indice';

const ano = (a: number, artigo: number, capitulo: number) => ({ ano: a, artigo, anais: 0, livro: 0, capitulo, formacao: artigo, externo: 1 });
const corpo = {
  pessoas: [], total: 100, glosadas: 0, com_doi: 40, autores: 3.2, varios_programas: 5, ligadas_tese: 12,
  papeis: { docente: 90, discente: 50, egresso: 10, posdoc: 0, externo: 2 },
  anos: [ano(2018, 20, 20), ano(2022, 45, 15)], idiomas: { PORTUGUES: 60, INGLES: 40 },
  periodicos: 30, periodicos_top: [{ nome: 'REVISTA X', obras: 9 }], programas: 1, programas_top: [{ codigo: '41001010011P1', nome: 'DIREITO', obras: 100 }],
  openalex: { obras: 40, em: '2026-12-16', citacoes: 200, mediana: 2.5, retratadas: 0, faixas: [10, 10, 10, 10, 0], acesso: { gold: 10, closed: 30 } },
  citadas: [{ id: 'a', titulo: 'OBRA', tipo: 'artigo', ano: 2018, doi: null, citacoes: 30 }],
};

test('a resposta é validada, e os anos precisam somar o total', () => {
  assert.ok(indicadoresValidos(corpo));
  assert.equal(indicadoresValidos({ ...corpo, total: 101 }), null);
  assert.equal(indicadoresValidos({ ...corpo, papeis: { docente: 1 } }), null);
  assert.equal(indicadoresValidos({ ...corpo, openalex: { ...corpo.openalex, faixas: [1] } }), null);
  assert.equal(indicadoresValidos({ erro: 'x' }), null);
});

test('os idiomas juntam as grafias da CAPES, e os incertos ficam no fim', () => {
  assert.deepEqual(agruparIdiomas({ PORTUGUES: 1, 'PORTUGUÊS': 2, 'IDIOMA NACIONAL': 3, INGLES: 4, 'INGLÊS': 5, 'IDIOMA ESTRANGEIRO': 50, 'PUBLICAÇÃO MULTILINGUE': 2, '-': 9, ESLOVACO: 1 }), [
    ['Inglês', 9], ['Português', 6], ['Mais de um idioma', 2], ['Outros', 1], ['Estrangeiro, sem dizer qual', 50], ['Não informado', 9]]);
});

test('as frases descrevem o que os números mostram, com a cobertura do OpenAlex', () => {
  const t = lerIndicadores(indicadoresValidos(corpo)!).join('\n');
  assert.match(t, /Artigos são o tipo mais declarado, com 65% das obras; depois vêm capítulos, com 35%/);
  assert.match(t, /40 obras em 2017–2020 e 60 em 2021–2024 \(\+50%\); a parte de artigos subiu de 50% para 75%\./);
  assert.match(t, /assinam 65% das obras, e participantes externos, 2%/);
  assert.match(t, /O OpenAlex tem 40 das obras \(40%\)\. Destas, 25% estão em acesso aberto e metade tem até 2 citações\./);
  assert.deepEqual(lerIndicadores({ ...indicadoresValidos(corpo)!, total: 0 }), []);
  assert.equal(parte(1, 1000), 'menos de 1%');
});

test('pede por programas ou por pessoas, e confere o carimbo', async () => {
  const files = { 'base_consolidada_ufsc.json.gz': 'pos' };
  const original = fetch;
  const pedidos: unknown[] = [];
  let pos = 'pos';
  globalThis.fetch = async (url, init) => {
    pedidos.push([String(url), JSON.parse(String(init?.body))]);
    return Response.json({ sha256_pos: pos, sha256_lotes: await shaDosLotes(files), ...corpo });
  };
  try {
    assert.ok((await buscarIndicadores({ url: 'https://i', chave: 'k' }, { codigos: ['C'] }, files)).ok);
    assert.ok((await buscarIndicadores({ url: 'https://i', chave: 'k' }, { nomes: ['Barbi, Ivo'] }, files)).ok);
    assert.deepEqual(pedidos, [['https://i/rest/v1/rpc/producao_indicadores', { codigos: ['C'] }], ['https://i/rest/v1/rpc/producao_indicadores', { nomes: ['Barbi, Ivo'] }]]);
    pos = 'outra';
    assert.deepEqual(await buscarIndicadores({ url: 'https://i', chave: 'k' }, { codigos: ['C'] }, files), { ok: false, motivo: 'índice de outra versão da base' });
  } finally { globalThis.fetch = original; }
});
