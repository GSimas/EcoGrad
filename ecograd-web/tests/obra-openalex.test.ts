import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buscarResumo, descreverOpenAlex, openAlexDaObra, textoDoResumo } from '../src/lib/obra-openalex';
import { obraValida } from '../src/lib/producao-tese';

const x = { id: 'W1', via: 'doi', doi: '10.1/x', citacoes: 1234, acesso: 'gold', url: 'https://a.br/x.pdf', resumo: true, retratado: false, em: '2026-12-16' } as const;

test('bloco do OpenAlex: ausente ou estranho some, e nunca derruba a obra declarada', () => {
  assert.deepEqual(openAlexDaObra({ openalex: x }), x);
  for (const ruim of [undefined, null, { ...x, id: 'A1' }, { ...x, citacoes: -1 }, { ...x, url: 'javascript:alert(1)' }, { ...x, em: 'ontem' }, 'W1']) {
    assert.equal(openAlexDaObra({ openalex: ruim }), null, JSON.stringify(ruim));
  }
  const obra = { id: 'a', tipo: 'artigo', titulo: 'T', doi: null, veiculo: null, ano: 2020, glosada: false, declaracoes: 1, declarada_por: [{ codigo: 'P', nome: null, ano: 2020 }], autores: [] };
  assert.ok(obraValida(obra) && obraValida({ ...obra, openalex: 'lixo' }));
});

test('a frase diz a fonte, o dia e como a obra foi achada', () => {
  assert.equal(descreverOpenAlex(x), 'Segundo o OpenAlex, em 16/12/2026: 1.234 citações; em acesso aberto.');
  assert.equal(descreverOpenAlex({ ...x, citacoes: 0, acesso: 'closed', via: 'titulo' }),
    'Segundo o OpenAlex, em 16/12/2026: nenhuma citação; sem versão em acesso aberto conhecida. Obra achada pelo título e pelos autores.');
  assert.equal(descreverOpenAlex({ ...x, citacoes: 1, acesso: null }), 'Segundo o OpenAlex, em 16/12/2026: 1 citação.');
});

test('resumo: volta à ordem, e falha do OpenAlex lança', async () => {
  assert.equal(textoDoResumo({ água: [1, 3], e: [2], A: [0] }), 'A água e água');
  assert.equal(textoDoResumo(null), '');
  const original = fetch;
  try {
    globalThis.fetch = async () => Response.json({ abstract_inverted_index: { Redes: [0] } });
    assert.equal(await buscarResumo('W1'), 'Redes');
    globalThis.fetch = async () => new Response('{}', { status: 429 });
    await assert.rejects(buscarResumo('W1'), /429/);
  } finally { globalThis.fetch = original; }
});
