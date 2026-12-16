import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import {
  CAMINHO_PLANILHA, aplicarDecisao, criarServidor, escreverPlanilha, lerPlanilha, resumo,
} from '../scripts/capes-conferir.mjs';
import { lerDecisoes } from '../scripts/capes-ponte.mjs';

const COLUNAS = ['decisao', 'observacao', 'grupo', 'titulo_capes', 'titulo_ri', 'url_ri', 'id_capes'];
const linha = (o) => ({ decisao: '', observacao: '', grupo: 'suspeito', titulo_capes: 'TÍTULO; COM "ASPAS"', titulo_ri: 'Título', url_ri: 'https://ri/1', id_capes: '1', ...o });
const exemplo = () => escreverPlanilha({ colunas: COLUNAS, linhas: [linha(), linha({ id_capes: '2', url_ri: 'https://ri/2', grupo: 'sorteado' })] });

test('ler e escrever a planilha real não muda nenhum byte', () => {
  const original = readFileSync(CAMINHO_PLANILHA, 'utf8');
  assert.equal(escreverPlanilha(lerPlanilha(original)), original);
});

test('a decisão gravada é lida pelo capes:ponte', () => {
  const p = lerPlanilha(exemplo());
  aplicarDecisao(p, { id_capes: '2', url_ri: 'https://ri/2', decisao: 'outra', observacao: 'outro\nprograma' });
  const texto = escreverPlanilha(p);
  assert.ok(texto.startsWith('﻿') && texto.endsWith('\n'));
  assert.deepEqual(lerDecisoes(texto).get('2|https://ri/2'), { decisao: 'outra', observacao: 'outro programa' });
  assert.equal(lerPlanilha(texto).linhas[0].titulo_capes, 'TÍTULO; COM "ASPAS"');
});

test('decisão inválida, observação longa e par que sumiu são recusados', () => {
  const p = lerPlanilha(exemplo());
  assert.throws(() => aplicarDecisao(p, { id_capes: '1', url_ri: 'https://ri/1', decisao: 'talvez' }), { status: 400 });
  assert.throws(() => aplicarDecisao(p, { id_capes: '1', url_ri: 'https://ri/1', observacao: 'x'.repeat(1001) }), { status: 400 });
  assert.throws(() => aplicarDecisao(p, { id_capes: '9', url_ri: 'https://ri/9', decisao: 'mesma' }), { status: 409 });
});

test('decisão vazia volta o caso para pendente, e o resumo conta por grupo', () => {
  const p = lerPlanilha(exemplo());
  aplicarDecisao(p, { id_capes: '1', url_ri: 'https://ri/1', decisao: 'mesma' });
  assert.equal(resumo(p.linhas).conferidos, 1);
  assert.deepEqual(resumo(p.linhas).porGrupo.suspeito, { total: 1, pendente: 0, mesma: 1, outra: 0, duvida: 0 });
  aplicarDecisao(p, { id_capes: '1', url_ri: 'https://ri/1', decisao: '' });
  assert.equal(resumo(p.linhas).conferidos, 0);
});

// ------------------------------------------------------------------ servidor

const pasta = mkdtempSync(join(tmpdir(), 'conferir-'));
const caminho = join(pasta, 'planilha.csv');
writeFileSync(caminho, exemplo());
const porta = 5199;
const servidor = criarServidor({ caminho, porta });
await new Promise((ok) => servidor.listen(porta, '127.0.0.1', ok));
after(() => { servidor.close(); rmSync(pasta, { recursive: true, force: true }); });

const base = `http://127.0.0.1:${porta}`;
const postar = (corpo, cabecalhos = {}) => fetch(`${base}/api/decisao`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...cabecalhos }, body: JSON.stringify(corpo),
});

test('servidor: lista os casos e grava a decisão no arquivo', async () => {
  const casos = await (await fetch(`${base}/api/casos`)).json();
  assert.equal(casos.linhas.length, 2);
  const r = await postar({ id_capes: '1', url_ri: 'https://ri/1', decisao: 'duvida' });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).resumo.conferidos, 1);
  assert.equal(lerDecisoes(readFileSync(caminho, 'utf8')).get('1|https://ri/1').decisao, 'duvida');
});

test('servidor: relê o arquivo antes de gravar, sem perder edição de fora', async () => {
  const p = lerPlanilha(readFileSync(caminho, 'utf8'));
  p.linhas[1].observacao = 'escrito no Excel';
  writeFileSync(caminho, escreverPlanilha(p));
  await postar({ id_capes: '1', url_ri: 'https://ri/1', decisao: 'mesma' });
  assert.equal(lerPlanilha(readFileSync(caminho, 'utf8')).linhas[1].observacao, 'escrito no Excel');
});

test('servidor: recusa outra origem, outro host e corpo que não é JSON', async () => {
  assert.equal((await postar({ id_capes: '1', url_ri: 'https://ri/1', decisao: 'outra' }, { Origin: 'https://exemplo.com' })).status, 403);
  const semJson = await fetch(`${base}/api/decisao`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(semJson.status, 415);
  const { request } = await import('node:http');
  const status = await new Promise((ok, falha) => {
    request({ host: '127.0.0.1', port: porta, path: '/api/casos', headers: { Host: `malicioso.test:${porta}` } }, (r) => { r.resume(); ok(r.statusCode); })
      .on('error', falha).end();
  });
  assert.equal(status, 403);
  assert.equal(lerDecisoes(readFileSync(caminho, 'utf8')).get('1|https://ri/1').decisao, 'mesma');
});
