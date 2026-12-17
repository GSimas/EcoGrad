import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buscarPaginaDoPrograma, faixaDaPagina, paginasDe, paginaValida, programasDasColecoes, type LigacaoPelasTeses } from '../src/lib/producao-programa';
import { shaDosLotes } from '../src/lib/idade-indice';
import { hashesPublicados } from '../src/lib/producao-tese';

const obra = {
  id: 'ce0a6e1713e89cbb', tipo: 'livro', titulo: 'COLETÂNEA', doi: null, veiculo: null, ano: 2023, glosada: false,
  declaracoes: 2, declarada_por: [{ codigo: '41001010011P1', nome: 'DIREITO', ano: 2023 }], autores: [],
};
const corpo = { nome: 'DIREITO', total: 4128, filtradas: 360, anos: [2017, 2024], por_tipo: { livro: 360, artigo: 1296, capitulo: 1834, anais: 638 }, obras: [obra] };

test('a página do programa é validada, e os tipos vêm na ordem de TIPOS_OBRA', () => {
  const p = paginaValida(corpo);
  assert.deepEqual(p?.porTipo, [['artigo', 1296], ['anais', 638], ['livro', 360], ['capitulo', 1834]]);
  assert.deepEqual(p?.anos, [2017, 2024]);
  assert.deepEqual(paginaValida({ ...corpo, total: 0, filtradas: 0, anos: [null, null], por_tipo: {}, obras: [] })?.anos, null, 'programa sem produção');
  assert.equal(paginaValida({ ...corpo, filtradas: 5000 }), null, 'mais filtradas que o total');
  assert.equal(paginaValida({ ...corpo, por_tipo: { patente: 3 } }), null);
  assert.equal(paginaValida({ ...corpo, obras: Array(21).fill(obra) }), null, 'página maior que 20');
  assert.equal(paginaValida({ ...corpo, anos: [2017] }), null);
});

test('coleções do mesmo programa aparecem uma vez, e só as aceitas contam', () => {
  const ligacoes: LigacaoPelasTeses[] = [
    { colecao: 'Eng. Civil', codigo: 'C', nomeCapes: 'ENGENHARIA CIVIL', tesesLigadas: 199, registros: 1214, anos: [2017, 2024] },
    { colecao: 'Eng. Civil (ID: 75892)', codigo: 'C', nomeCapes: 'ENGENHARIA CIVIL', tesesLigadas: 114, registros: 957, anos: [2017, 2020] },
    { colecao: 'Direito', codigo: 'D', nomeCapes: 'DIREITO', tesesLigadas: 502, registros: 1749, anos: [2017, 2024] },
  ];
  const r = programasDasColecoes(['Eng. Civil', 'Eng. Civil (ID: 75892)', 'Direito', 'Sem ligação'], ligacoes);
  assert.deepEqual(r.map((p) => [p.codigo, p.colecoes.length]), [['D', 1], ['C', 2]]);
  assert.deepEqual(programasDasColecoes(['Sem ligação'], ligacoes), []);
});

test('pede a função do programa com código, tipo e página, e confere o carimbo', async () => {
  const files = { 'base_consolidada_ufsc.json.gz': 'pos', 'base_tcc_ufsc.json.gz': 'tcc' };
  const original = fetch;
  const pedidos: unknown[] = [];
  globalThis.fetch = async (url, init) => {
    pedidos.push([String(url), JSON.parse(String(init?.body))]);
    return Response.json({ sha256_pos: 'pos', sha256_lotes: await shaDosLotes(files), ...corpo });
  };
  try {
    const r = await buscarPaginaDoPrograma({ url: 'https://i', chave: 'k' }, '41001010011P1', 'livro', 3, files);
    assert.equal(r.ok && r.valor.filtradas, 360);
    assert.deepEqual(pedidos, [['https://i/rest/v1/rpc/producao_do_programa', { codigo: '41001010011P1', tipo: 'livro', pagina: 3 }]]);
    assert.deepEqual(await buscarPaginaDoPrograma({ url: 'https://i', chave: 'k' }, 'X', null, 0, undefined), { ok: false, motivo: 'manifesto sem hashes das bases' });
  } finally { globalThis.fetch = original; }
});

test('a faixa da página diz que obras estão na lista e em que página', () => {
  assert.equal(faixaDaPagina(0, 3645), 'Obras 1 a 20 de 3.645 · página 1 de 183');
  assert.equal(faixaDaPagina(182, 3645), 'Obras 3.641 a 3.645 de 3.645 · página 183 de 183');
  assert.equal(faixaDaPagina(1, 21), 'Obra 21 de 21 · página 2 de 2');
  assert.equal(paginasDe(20), 1);
  assert.equal(paginasDe(0), 1);
});

test('o hash dos lotes é calculado uma vez por objeto', async () => {
  const files = { 'coletas/a.json.gz': '1' };
  assert.equal(shaDosLotes(files), shaDosLotes(files));
  assert.equal(await shaDosLotes(files), await shaDosLotes({ 'coletas/a.json.gz': '1' }));
});

test('o manifesto é pedido uma vez para várias páginas, e a falha não fica guardada', async () => {
  const original = fetch;
  let pedidos = 0;
  let responder = (): Response => new Response('', { status: 500 });
  globalThis.fetch = async () => { pedidos++; return responder(); };
  try {
    assert.equal(await hashesPublicados(), undefined);
    responder = () => Response.json({ files: { x: '1' } });
    const [a, b] = await Promise.all([hashesPublicados(), hashesPublicados()]);
    assert.deepEqual(a, { x: '1' });
    assert.equal(a, b, 'o mesmo objeto, para o hash dos lotes também ser reaproveitado');
    assert.equal(await hashesPublicados(), a);
    assert.equal(pedidos, 2, 'um pedido que falhou e um que serviu a três páginas');
    const parar = new AbortController();
    parar.abort();
    await assert.rejects(hashesPublicados(parar.signal));
  } finally { globalThis.fetch = original; }
});
