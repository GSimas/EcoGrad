import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alvosParaIndice, registrosDoRecorte, TETO_RECORTE_REMOTO, recorteIncompleto } from '../src/lib/recorte-remoto';

const config = { url: 'https://indice.exemplo', chave: 'anon' };
const files = { 'base_consolidada_ufsc.json.gz': 'pos', 'base_tcc_ufsc.json.gz': 'tcc' };
const carimbo = { sha256_pos: 'pos', sha256_tcc: 'tcc', sha256_lotes: null };
const registro = { c: 'ppg', p: 3, r: { titulo: 'T', programa_origem: 'A', autores: ['Silva, Ana'] } };

async function comFetch<T>(resposta: () => Response | Promise<Response>, corpo: (pedidos: Array<{ url: string; body: unknown }>) => Promise<T>) {
  const original = fetch;
  const pedidos: Array<{ url: string; body: unknown }> = [];
  globalThis.fetch = async (url, init) => { pedidos.push({ url: String(url), body: JSON.parse(String(init?.body)) }); return resposta(); };
  try { return await corpo(pedidos); } finally { globalThis.fetch = original; }
}

test('o banco recebe as chaves já normalizadas, e a coleção inteira fica de fora', () => {
  assert.deepEqual(alvosParaIndice([
    { tipo: 'Pessoa', nome: 'SILVA, Ána' },
    { tipo: 'Palavra-chave', nome: 'Inovação' },
    { tipo: 'Coleção', nome: 'Administração' },
  ]), { autor: ['silva, ana'], orientador: ['silva, ana'], coorientador: ['silva, ana'], palavra: ['inovacao'] });
});

test('recorte remoto conferido contra a base publicada chega inteiro', async () => {
  await comFetch(() => Response.json({ ...carimbo, total: 1, teto: TETO_RECORTE_REMOTO, registros: [registro] }), async (pedidos) => {
    const r = await registrosDoRecorte(config, [{ tipo: 'Autor', nome: 'Silva, Ana' }], files);
    assert.deepEqual(r, { ok: true, registros: [registro] });
    assert.equal(pedidos[0].url, 'https://indice.exemplo/rest/v1/rpc/registros_do_recorte');
    assert.deepEqual(pedidos[0].body, { alvos: { autor: ['silva, ana'] }, teto: TETO_RECORTE_REMOTO });
  });
});

test('índice de outra base, acima do teto, incompleto ou fora do ar: nunca serve, sempre diz por quê', async () => {
  const casos: Array<[string, () => Response, RegExp]> = [
    ['outra base', () => Response.json({ ...carimbo, sha256_pos: 'velha', total: 1, teto: 5000, registros: [registro] }), /outra versão/],
    ['sem carimbo', () => Response.json({ sha256_pos: null, sha256_tcc: null, sha256_lotes: null, total: 1, teto: 5000, registros: [registro] }), /outra versão/],
    ['acima do teto', () => Response.json({ ...carimbo, total: 9000, teto: 5000, registros: [] }), /acima do teto/],
    ['incompleto', () => Response.json({ ...carimbo, total: 2, teto: 5000, registros: [registro] }), /incompleta/],
    ['registro malformado', () => Response.json({ ...carimbo, total: 1, teto: 5000, registros: [{ c: 'xyz', p: -1, r: [] }] }), /incompleta/],
    ['erro do banco', () => new Response('{}', { status: 500 }), /respondeu 500/],
    ['rede', () => { throw new TypeError('fetch failed'); }, /não foi possível/],
  ];
  for (const [nome, resposta, motivo] of casos) {
    await comFetch(resposta, async () => {
      const r = await registrosDoRecorte(config, [{ tipo: 'Autor', nome: 'Silva, Ana' }], files);
      assert.equal(r.ok, false, nome);
      if (!r.ok) assert.match(r.motivo, motivo, nome);
    });
  }
  // Sem item para o banco, ou sem os hashes publicados, nem pergunta.
  await comFetch(() => { throw new Error('não deveria chamar'); }, async (pedidos) => {
    assert.equal((await registrosDoRecorte(config, [{ tipo: 'Coleção', nome: 'A' }], files)).ok, false);
    assert.equal((await registrosDoRecorte(config, [{ tipo: 'Autor', nome: 'X' }], undefined)).ok, false);
    assert.equal(pedidos.length, 0);
  });
});

test('recorte incompleto: só quando o índice falhou e a reserva deixou coleções de fora', () => {
  const pedido = { programas: ['A', 'B', 'C'], cursosTcc: ['T'] };
  const reserva = { programas: ['A'], cursosTcc: ['T'] };
  assert.deepEqual(recorteIncompleto(pedido, { selecao: reserva, motivoIndice: 'índice respondeu 500' }), { omitidas: 2, motivo: 'índice respondeu 500' });
  // Pelo índice, ou sem índice consultado, nada falta.
  assert.equal(recorteIncompleto(pedido, { selecao: pedido }), null);
  assert.equal(recorteIncompleto(pedido, { selecao: reserva }), null);
  // Índice falhou, mas a reserva coube inteira: nada ficou de fora.
  assert.equal(recorteIncompleto(pedido, { selecao: pedido, motivoIndice: 'x' }), null);
});
