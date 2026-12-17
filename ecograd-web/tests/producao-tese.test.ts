import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  anuncioDoFiltro, buscarProducaoDaTese, comoFoiLigada, contarPorTipo, filtrarPorTipo, papelDoAutor, procedencia, producaoConfere,
  producaoValida, resumoPorTipo, rotuloMostrarMais,
} from '../src/lib/producao-tese';
import { shaDosLotes } from '../src/lib/idade-indice';

const config = { url: 'https://indice.exemplo', chave: 'anon' };
const files = { 'base_consolidada_ufsc.json.gz': 'pos', 'base_tcc_ufsc.json.gz': 'tcc', 'coletas/2026-12-01T060000Z.json.gz': 'l1' };
const tese = { programa: '41001010054P2', programa_nome: 'CONTABILIDADE', ano: 2023, confianca: 'exato', conferencia: null };
const obra = {
  id: 'ce0a6e1713e89cbb', tipo: 'artigo', titulo: 'CUSTEIO UEP', doi: '10.1/x', veiculo: '(2179-8834) REUNA', ano: 2023,
  glosada: false, declaracoes: 2, declarada_por: [{ codigo: '41001010054P2', nome: 'CONTABILIDADE', ano: 2023 }],
  autores: [{ nome: 'ANA SILVA', tipo: 'EGRESSO' }],
};

async function comFetch<T>(resposta: () => Response, corpo: (pedidos: Array<{ url: string; body: unknown }>) => Promise<T>) {
  const original = fetch;
  const pedidos: Array<{ url: string; body: unknown }> = [];
  globalThis.fetch = async (url, init) => { pedidos.push({ url: String(url), body: JSON.parse(String(init?.body)) }); return resposta(); };
  try { return await corpo(pedidos); } finally { globalThis.fetch = original; }
}

test('o carimbo da produção confere com a base e os lotes publicados, e só com eles', async () => {
  const lotes = await shaDosLotes(files);
  assert.equal(await producaoConfere({ sha256_pos: 'pos', sha256_lotes: lotes }, files), true);
  assert.equal(await producaoConfere({ sha256_pos: 'velha', sha256_lotes: lotes }, files), false);
  assert.equal(await producaoConfere({ sha256_pos: 'pos', sha256_lotes: 'outros' }, files), false);
  // Ao contrário do índice antigo, a produção nasceu com os lotes: sem eles não confere.
  assert.equal(await producaoConfere({ sha256_pos: 'pos', sha256_lotes: null }, files), false);
});

test('a produção da tese chega quando o carimbo bate', async () => {
  const carimbo = { sha256_pos: 'pos', sha256_lotes: await shaDosLotes(files) };
  await comFetch(() => Response.json({ ...carimbo, teses: [tese], obras: [obra] }), async (pedidos) => {
    const r = await buscarProducaoDaTese(config, 'https://repositorio.ufsc.br/handle/123456789/1', files);
    assert.deepEqual(r, { ok: true, producao: { teses: [tese], obras: [obra] } });
    assert.equal(pedidos[0].url, 'https://indice.exemplo/rest/v1/rpc/producao_da_tese');
    assert.deepEqual(pedidos[0].body, { tese_url: 'https://repositorio.ufsc.br/handle/123456789/1' });
  });
});

test('outra versão, resposta estranha ou índice fora do ar: nunca mostra, sempre diz por quê', async () => {
  const lotes = await shaDosLotes(files);
  const casos: Array<[string, () => Response, RegExp]> = [
    ['outra base', () => Response.json({ sha256_pos: 'velha', sha256_lotes: lotes, teses: [], obras: [] }), /outra versão/],
    ['sem carimbo', () => Response.json({ sha256_pos: null, sha256_lotes: null, teses: [], obras: [] }), /outra versão/],
    ['tipo desconhecido', () => Response.json({ sha256_pos: 'pos', sha256_lotes: lotes, teses: [tese], obras: [{ ...obra, tipo: 'patente' }] }), /inválida/],
    ['sem procedência', () => Response.json({ sha256_pos: 'pos', sha256_lotes: lotes, teses: [tese], obras: [{ ...obra, declarada_por: [] }] }), /inválida/],
    ['erro do banco', () => new Response('{}', { status: 500 }), /respondeu 500/],
  ];
  for (const [nome, resposta, motivo] of casos) {
    await comFetch(resposta, async () => {
      const r = await buscarProducaoDaTese(config, 'u', files);
      assert.equal(r.ok, false, nome);
      assert.match(r.ok ? '' : r.motivo, motivo, nome);
    });
  }
  assert.deepEqual(await buscarProducaoDaTese(config, 'u', undefined), { ok: false, motivo: 'manifesto sem hashes das bases' });
  await comFetch(() => { throw new TypeError('rede'); }, async () => {
    assert.deepEqual(await buscarProducaoDaTese(config, 'u', files), { ok: false, motivo: 'não foi possível falar com o índice' });
  });
});

test('autor com nome no Sabemos: texto ou nulo; banco de antes da ponte das pessoas não manda o campo', () => {
  const com = (autores: unknown[]) => producaoValida({ teses: [tese], obras: [{ ...obra, autores }] });
  assert.ok(com([{ nome: 'ANA SILVA', tipo: 'EGRESSO', sabemos: 'Silva, Ana' }, { nome: 'JOAO', tipo: 'DOCENTE', sabemos: null }, { nome: 'RUI', tipo: '-' }]));
  for (const errado of ['', '  ', 7, ['Silva, Ana'], {}]) assert.equal(com([{ nome: 'ANA SILVA', tipo: 'EGRESSO', sabemos: errado }]), null, String(errado));
});

test('tese sem par na ponte é uma resposta válida e vazia', () => {
  assert.deepEqual(producaoValida({ teses: [], obras: [] }), { teses: [], obras: [] });
  assert.equal(producaoValida({ teses: [{ ...tese, conferencia: 'outra' }], obras: [] }), null);
});

test('procedência, papel do autor e a ligação aparecem em palavras', () => {
  assert.equal(procedencia({ codigo: '41001010054P2', nome: 'CONTABILIDADE', ano: 2023 }), 'CONTABILIDADE (41001010054P2), ano-base 2023');
  assert.equal(procedencia({ codigo: 'X', nome: null, ano: 2021 }), 'programa (X), ano-base 2021');
  assert.equal(papelDoAutor('PARTICIPANTE EXTERNO'), 'participante externo');
  assert.equal(papelDoAutor('-'), null);
  assert.match(comoFoiLigada({ ...tese, confianca: 'provavel', conferencia: 'duvida' } as never), /com dúvida/);
  assert.equal(comoFoiLigada(tese as never), 'Ligado pelo mesmo título.');
});

test('filtro por tipo: contagem na ordem dos tipos, resumo em palavras e anúncio', () => {
  const obras = [{ tipo: 'anais' as const }, { tipo: 'artigo' as const }, { tipo: 'anais' as const }];
  assert.deepEqual(contarPorTipo(obras), [['artigo', 1], ['anais', 2]]);
  assert.equal(resumoPorTipo(contarPorTipo(obras)), '1 artigo em periódico, 2 anais');
  assert.equal(filtrarPorTipo(obras, 'anais').length, 2);
  assert.equal(filtrarPorTipo(obras, null).length, 3);
  assert.equal(anuncioDoFiltro('artigo', 1, 3), 'Filtro: 1 artigo em periódico de 3 obras.');
  assert.equal(anuncioDoFiltro(null, 3, 3), 'Sem filtro: 3 obras.');
  assert.equal(rotuloMostrarMais(255, 20), 'Mostrar mais 20 das 255 obras restantes');
  assert.equal(rotuloMostrarMais(11, 20), 'Mostrar as 11 obras restantes');
  assert.equal(rotuloMostrarMais(1, 20), 'Mostrar a obra restante');
});
