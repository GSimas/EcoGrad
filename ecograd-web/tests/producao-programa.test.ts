import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buscarPaginaDoPrograma, paginaValida, programasDasColecoes, type LigacaoPelasTeses } from '../src/lib/producao-programa';
import { shaDosLotes } from '../src/lib/idade-indice';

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
