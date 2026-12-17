/**
 * Download do PDF pelo Sabemos: só endereços de bitstream do repositório da UFSC, com o nome original e a ordem de
 * baixar; o que não é PDF (login, embargo) volta como erro dito, e não como arquivo.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import baixar, { disposicao, nomeDoArquivo, pdfDoRepositorio } from '../netlify/functions/pdf-download';

const PDF = 'https://repositorio.ufsc.br/bitstream/handle/123456789/257807/Estrat%C3%A9gias_de_M%C3%ADdia.pdf?sequence=1';
const pedir = (u: string, method = 'GET') => new Request(`https://sabemos.test/api/pdf-download?u=${encodeURIComponent(u)}`, { method });
const repositorio = (corpo: BodyInit | null, init: ResponseInit, url = PDF): typeof fetch => async () => {
  const r = new Response(corpo, init);
  Object.defineProperty(r, 'url', { value: url });
  return r;
};

test('aceita só bitstream do repositório da UFSC', () => {
  assert.ok(pdfDoRepositorio(PDF));
  assert.ok(pdfDoRepositorio('https://repositorio.ufsc.br/bitstream/handle/123456789/1/a.pdf'));
  for (const ruim of [
    null, '', 'nada',
    'http://repositorio.ufsc.br/bitstream/handle/123456789/1/a.pdf',
    'https://outro.site/bitstream/handle/123456789/1/a.pdf',
    'https://repositorio.ufsc.br.evil.com/bitstream/handle/123456789/1/a.pdf',
    'https://user@repositorio.ufsc.br/bitstream/handle/123456789/1/a.pdf',
    'https://repositorio.ufsc.br:8443/bitstream/handle/123456789/1/a.pdf',
    'https://repositorio.ufsc.br/handle/123456789/1',
    'https://repositorio.ufsc.br/bitstream/handle/123456789/1/../../xmlui',
    'https://repositorio.ufsc.br/bitstream/handle/123456789/1/a.pdf?sequence=1&x=2',
    'https://repositorio.ufsc.br/bitstream/handle/123456789/1/a.pdf?sequence=-1',
    'https://repositorio.ufsc.br/bitstream/handle/123456789/1/a.pdf?isAllowed=y',
  ]) assert.equal(pdfDoRepositorio(ruim), null, String(ruim));
});

test('o nome do arquivo vem do endereço, com acento em UTF-8 e versão ASCII', () => {
  const nome = nomeDoArquivo(new URL(PDF));
  assert.equal(nome, 'Estratégias_de_Mídia.pdf');
  assert.equal(disposicao(nome), `attachment; filename="Estrategias_de_Midia.pdf"; filename*=UTF-8''Estrat%C3%A9gias_de_M%C3%ADdia.pdf`);
  assert.equal(nomeDoArquivo(new URL('https://repositorio.ufsc.br/bitstream/handle/1/2/ata')), 'ata.pdf');
  assert.equal(nomeDoArquivo(new URL('https://repositorio.ufsc.br/bitstream/handle/1/2/a%22b.pdf')), 'a_b.pdf');
});

test('repassa o PDF como download, com nome e tamanho', async () => {
  let pedido = '';
  const r = await baixar(pedir(PDF), undefined, async (u) => {
    pedido = String(u);
    return repositorio('%PDF-1.4', { headers: { 'content-type': 'application/pdf;charset=ISO-8859-1', 'content-length': '8' } })(u);
  });
  assert.equal(pedido, PDF);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  assert.match(r.headers.get('content-disposition') ?? '', /^attachment; filename="Estrategias_de_Midia\.pdf"/);
  assert.equal(r.headers.get('content-length'), '8');
  assert.equal(await r.text(), '%PDF-1.4');
});

test('endereço fora do repositório nem chega a ser buscado', async () => {
  let buscou = false;
  const r = await baixar(pedir('https://outro.site/x.pdf'), undefined, async () => { buscou = true; return new Response(''); });
  assert.equal(r.status, 400);
  assert.equal(buscou, false);
  assert.equal((await baixar(pedir(PDF, 'POST'), undefined, repositorio('', {}))).status, 405);
});

test('login, embargo, erro e redirecionamento para fora não viram PDF', async () => {
  const login = await baixar(pedir(PDF), undefined, repositorio('<html>login</html>', { headers: { 'content-type': 'text/html' } }));
  assert.equal(login.status, 502);
  assert.match(await login.text(), /sem login/);
  const proibido = await baixar(pedir(PDF), undefined, repositorio('', { status: 403 }));
  assert.equal(proibido.status, 502);
  assert.match(await proibido.text(), /sem login/);
  assert.equal((await baixar(pedir(PDF), undefined, repositorio('', { status: 404 }))).status, 404);
  const fora = await baixar(pedir(PDF), undefined, repositorio('%PDF', { headers: { 'content-type': 'application/pdf' } }, 'https://outro.site/a.pdf'));
  assert.equal(fora.status, 502);
  const caiu = await baixar(pedir(PDF), undefined, async () => { throw new Error('rede'); });
  assert.equal(caiu.status, 504);
});
