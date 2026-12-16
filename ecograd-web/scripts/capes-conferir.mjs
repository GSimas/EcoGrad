/**
 * Página local para conferir os casamentos `provavel` da ponte CAPES x RI (ADR 007, etapa 2).
 *
 *   npm run capes:conferir                 # abre em http://127.0.0.1:5180
 *   npm run capes:conferir -- --porta 5181
 *
 * A planilha `docs/evidencias/ponte-capes/conferencia-provaveis.csv` continua sendo a fonte: a página só lê e
 * grava `decisao` e `observacao` nela, linha a linha, no mesmo formato que o `capes:ponte` escreve. Cada gravação
 * relê o arquivo antes, então uma edição feita no Excel entre dois cliques não se perde. O servidor só escuta em
 * 127.0.0.1 e só aceita JSON da própria origem.
 */
import { createServer } from 'node:http';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Papa from 'papaparse';
import { DECISOES, MINIMO_CONFERIDO } from './capes-ponte.mjs';

const raizApp = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CAMINHO_PLANILHA = join(raizApp, '..', 'docs', 'evidencias', 'ponte-capes', 'conferencia-provaveis.csv');
const PAGINA = join(raizApp, 'scripts', 'capes-conferir.html');
const LIMITE_OBSERVACAO = 1000;

// ------------------------------------------------------------------ planilha

export const chaveDoCaso = (l) => `${l.id_capes}|${l.url_ri}`;

export function lerPlanilha(texto) {
  const { data, meta, errors } = Papa.parse(texto.replace(/^﻿/, ''), { header: true, skipEmptyLines: true, delimiter: ';' });
  if (errors.length) throw new Error(`Planilha ilegível: ${errors[0].message} (linha ${errors[0].row + 2})`);
  for (const c of ['decisao', 'observacao', 'id_capes', 'url_ri']) {
    if (!meta.fields.includes(c)) throw new Error(`A planilha não tem a coluna ${c}.`);
  }
  return { colunas: meta.fields, linhas: data };
}

/** O mesmo formato do `planilha()` do capes-ponte: BOM, ponto e vírgula, `\n` e quebra no fim. */
export function escreverPlanilha({ colunas, linhas }) {
  return `﻿${Papa.unparse({ fields: colunas, data: linhas.map((l) => colunas.map((c) => l[c] ?? '')) }, { delimiter: ';', newline: '\n' })}\n`;
}

/** Aplica uma decisão ao caso; decisão vazia volta o caso para pendente. Devolve a linha alterada. */
export function aplicarDecisao(planilha, { id_capes, url_ri, decisao = '', observacao = '' }) {
  const d = String(decisao).trim();
  if (d && !DECISOES.includes(d)) throw new ErroDoPedido(400, `Decisão inválida: "${d}". Use ${DECISOES.join(', ')} ou vazio.`);
  const obs = String(observacao).replace(/\r?\n/g, ' ').trim();
  if (obs.length > LIMITE_OBSERVACAO) throw new ErroDoPedido(400, `A observação passa de ${LIMITE_OBSERVACAO} caracteres.`);
  const linha = planilha.linhas.find((l) => chaveDoCaso(l) === `${id_capes}|${url_ri}`);
  // Acontece quando o capes:ponte refaz a planilha com a página aberta.
  if (!linha) throw new ErroDoPedido(409, 'Este par não está mais na planilha. Recarregue a página.');
  linha.decisao = d;
  linha.observacao = obs;
  return linha;
}

export function resumo(linhas) {
  const porGrupo = {};
  for (const l of linhas) {
    const g = (porGrupo[l.grupo || 'sem grupo'] ??= { total: 0, pendente: 0, mesma: 0, outra: 0, duvida: 0 });
    g.total += 1;
    g[DECISOES.includes(l.decisao) ? l.decisao : 'pendente'] += 1;
  }
  const conferidos = linhas.filter((l) => DECISOES.includes(l.decisao)).length;
  return { total: linhas.length, conferidos, minimo: MINIMO_CONFERIDO, porGrupo };
}

export class ErroDoPedido extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status; }
}

// -------------------------------------------------------------------- servidor

function gravarComSeguranca(caminho, texto) {
  const temporario = `${caminho}.parcial`;
  writeFileSync(temporario, texto);
  renameSync(temporario, caminho);
}

async function corpoJson(req) {
  // Exigir JSON força o preflight do CORS, que este servidor nunca libera: outra página não consegue gravar.
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw new ErroDoPedido(415, 'Envie JSON.');
  let texto = '';
  for await (const pedaco of req) {
    texto += pedaco;
    if (texto.length > 16_384) throw new ErroDoPedido(413, 'Pedido grande demais.');
  }
  try { return JSON.parse(texto); } catch { throw new ErroDoPedido(400, 'JSON inválido.'); }
}

export function criarServidor({ caminho = CAMINHO_PLANILHA, porta } = {}) {
  const responder = (res, status, corpo, tipo = 'application/json; charset=utf-8') => {
    res.writeHead(status, { 'Content-Type': tipo, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(tipo.startsWith('application/json') ? JSON.stringify(corpo) : corpo);
  };
  return createServer(async (req, res) => {
    try {
      // Só a própria página: um nome de host qualquer apontado para 127.0.0.1 não fala com o servidor.
      const host = String(req.headers.host ?? '');
      if (!new Set([`127.0.0.1:${porta}`, `localhost:${porta}`]).has(host)) throw new ErroDoPedido(403, 'Host não permitido.');
      const origem = req.headers.origin;
      if (origem && origem !== `http://${host}`) throw new ErroDoPedido(403, 'Origem não permitida.');

      const url = new URL(req.url, `http://${host}`);
      if (req.method === 'GET' && url.pathname === '/') return responder(res, 200, readFileSync(PAGINA, 'utf8'), 'text/html; charset=utf-8');
      if (req.method === 'GET' && url.pathname === '/api/casos') {
        const planilha = lerPlanilha(readFileSync(caminho, 'utf8'));
        return responder(res, 200, { ...planilha, resumo: resumo(planilha.linhas) });
      }
      if (req.method === 'POST' && url.pathname === '/api/decisao') {
        const pedido = await corpoJson(req);
        const planilha = lerPlanilha(readFileSync(caminho, 'utf8'));
        const linha = aplicarDecisao(planilha, pedido);
        gravarComSeguranca(caminho, escreverPlanilha(planilha));
        return responder(res, 200, { linha, resumo: resumo(planilha.linhas) });
      }
      throw new ErroDoPedido(404, 'Não encontrado.');
    } catch (e) {
      const status = e instanceof ErroDoPedido ? e.status : 500;
      if (status === 500) console.error(e);
      responder(res, status, { erro: e.message });
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--porta');
  const porta = i > 0 ? Number(process.argv[i + 1]) : 5180;
  // Lê antes de abrir a porta: planilha ausente ou ilegível para aqui, com a mensagem certa.
  const r = resumo(lerPlanilha(readFileSync(CAMINHO_PLANILHA, 'utf8')).linhas);
  criarServidor({ porta }).listen(porta, '127.0.0.1', () => {
    console.log(`Conferência da ponte CAPES x RI em http://127.0.0.1:${porta}`);
    console.log(`${r.conferidos} de ${r.total} casos conferidos; a porta da etapa 2 pede ${r.minimo}. Ctrl+C encerra.`);
  });
}
