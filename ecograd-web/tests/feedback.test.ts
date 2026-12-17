/** O rodapé das respostas do UFSCão: o modelo registrado, o refazer, a cópia, a voz e o feedback no banco. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { enviarFeedback, LIMITE_FEEDBACK, PROBLEMAS } from '../src/lib/feedback';
import { configCortesia, requisicaoChat, rotuloDoModelo, type ConfigIA } from '../src/lib/provedores-ia';
import { textoParaCopiar, trechosParaFala } from '../src/lib/texto-falado';
import { enviarMensagem, interromperConversa, refazerResposta } from '../src/services/chat';
import { conversaVazia, useSabemosStore } from '../src/stores/useSabemosStore';

// Sem tipos pela resolução de módulos dos testes (CommonJS): o PGlite só os declara em `exports`.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PGlite } = require('@electric-sql/pglite') as { PGlite: new () => { exec(sql: string): Promise<unknown>; query<T>(sql: string, p?: unknown[]): Promise<{ rows: T[] }>; close(): Promise<void> } };

const cfg: ConfigIA = { provedor: 'openrouter', modelo: 'openrouter/free', baseUrl: 'https://openrouter.ai/api/v1', chave: 'sk-teste' };
const dossie = { nomePrograma: 'A', totalDocumentos: 0, lideresVolume: [], pontesInterdisciplinares: [], principaisConceitos: [], docentes: [], catalogo: [] };
const sse = (texto: string, fim = true) => new Response([{ model: 'meta/llama-real', choices: [{ delta: { content: texto } }] }, ...(fim ? [{ choices: [{ delta: {}, finish_reason: 'stop' }] }] : [])].map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''));
const comFetch = async (falso: typeof fetch, corpo: () => Promise<void>) => { const real = globalThis.fetch; globalThis.fetch = falso; try { await corpo(); } finally { globalThis.fetch = real; } };

test('o rótulo mostra o modelo que o provedor disse ter usado, e diz quando é a cortesia', () => {
  assert.equal(rotuloDoModelo(cfg, 'meta/llama-real'), 'OpenRouter · meta/llama-real');
  assert.equal(rotuloDoModelo(cfg), 'OpenRouter · openrouter/free');
  assert.equal(rotuloDoModelo(configCortesia()), 'DeepSeek · deepseek-flash (cortesia do Sabemos)');
});

test('modelo e voto ficam na tela: ao provedor vão só papel e texto', () => {
  for (const c of [cfg, configCortesia(), { ...cfg, provedor: 'anthropic' }, { ...cfg, provedor: 'google' }]) {
    const corpo = String(requisicaoChat(c, 's', [{ role: 'assistant', content: 'r', modelo: 'segredo', voto: 'ruim' }, { role: 'user', content: 'p' }]).init.body);
    assert.doesNotMatch(corpo, /segredo|voto/);
  }
});

test('refazer troca a resposta no lugar dela, com a conversa até ali, e a falha mantém a anterior', async () => {
  useSabemosStore.setState({ analysisId: 'x', ui: {}, chat: { ...conversaVazia(), entrada: 'p1' } });
  const pedidos: Array<{ messages: Array<{ role: string; content: string }> }> = [];
  const respostas = [() => sse('r1'), () => sse('r2'), () => sse('r1 nova'), () => sse('pela metade', false)];
  await comFetch(async (_u, init) => { pedidos.push(JSON.parse(String(init?.body))); return respostas[pedidos.length - 1](); }, async () => {
    await enviarMensagem(dossie, false, cfg);
    useSabemosStore.getState().setChat({ entrada: 'p2' });
    await enviarMensagem(dossie, false, cfg);
    await refazerResposta(dossie, 1, cfg);
    const textos = () => useSabemosStore.getState().chat.mensagens.map((m) => m.content);
    assert.deepEqual(textos(), ['p1', 'r1 nova', 'p2', 'r2']);
    assert.deepEqual(pedidos[2].messages.slice(1).map((m) => m.content), ['p1']);
    assert.equal(useSabemosStore.getState().chat.mensagens[1].modelo, 'OpenRouter · meta/llama-real');
    await refazerResposta(dossie, 3, cfg);
    assert.deepEqual(textos(), ['p1', 'r1 nova', 'p2', 'r2']);
    const { chat } = useSabemosStore.getState();
    assert.match(chat.erro ?? '', /anterior foi mantida/);
    assert.equal(chat.parcial, ''); assert.equal(chat.refazendo, undefined); assert.equal(chat.streaming, false);
    await refazerResposta(dossie, 2, cfg); // pergunta não se refaz
    assert.equal(pedidos.length, 4);
  });
  interromperConversa();
});

test('a cópia leva as obras citadas, e só elas; a voz lê tudo em trechos curtos, sem os números de citação', () => {
  const fontes = [{ numero: 1, titulo: 'Um', ano: 2020, url: 'https://x/1' }, { numero: 2, titulo: 'Dois' }, { numero: 3, titulo: 'Três' }];
  assert.equal(textoParaCopiar('Veja [[Silva, Ana]] [1, 3].', fontes), 'Veja Silva, Ana [1, 3].\n\nFontes:\n[1] Um (2020). https://x/1\n[3] Três');
  assert.equal(textoParaCopiar('Sem citação', fontes), 'Sem citação');
  const frase = 'Uma frase de tamanho comum, com vírgula. '.repeat(30).trim();
  const trechos = trechosParaFala(`${frase} Fim [2].`);
  assert.ok(trechos.every((t) => t.length <= 220));
  assert.equal(trechos.join(' '), `${frase} Fim .`);
  assert.deepEqual(trechosParaFala(''), []);
});

test('o envio leva o voto, respeita o limite e devolve uma frase que a janela pode mostrar', async () => {
  const config = { url: 'https://banco', chave: 'k' };
  let corpo: Record<string, unknown> = {};
  await comFetch(async (u, init) => { assert.equal(String(u), 'https://banco/rest/v1/rpc/enviar_feedback'); corpo = JSON.parse(String(init?.body)); return new Response(null, { status: 204 }); },
    () => enviarFeedback(config, { voto: 'ruim', tela: 'acervo', comentario: 'x'.repeat(5000) }));
  assert.equal(String(corpo.comentario).length, LIMITE_FEEDBACK);
  assert.ok(!('pergunta' in corpo));
  for (const [status, frase] of [[429, /demais/], [404, /não foi enviado/]] as const) {
    await comFetch(async () => new Response('{}', { status }), () => assert.rejects(enviarFeedback(config, { voto: 'boa', tela: 'analise' }), frase));
  }
});

test('no banco, o feedback entra só pela função, com limites, e a chave pública não lê nem grava a tabela', async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; alter default privileges grant all on tables to anon;');
    const sql = readFileSync(join(process.cwd(), 'indice', 'feedback.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    await db.exec('set role anon');
    for (const p of PROBLEMAS) await db.query('select enviar_feedback(voto => $1, tela => $2, problema => $3, comentario => $4, resposta => $5)', ['ruim', 'analise', p.valor, '  ', 'r'.repeat(30000)]);
    await assert.rejects(db.query('select * from feedback_ufscao'), /permission denied/);
    await assert.rejects(db.query("insert into feedback_ufscao (voto, tela) values ('boa', 'acervo')"), /permission denied/);
    await assert.rejects(db.query("select enviar_feedback('otimo', 'acervo')"), /check/);
    await assert.rejects(db.query("select enviar_feedback('boa', 'acervo', comentario => repeat('x', 4001))"), /check/);
    for (let i = PROBLEMAS.length; i < 100; i++) await db.query("select enviar_feedback('boa', 'acervo')");
    await assert.rejects(db.query("select enviar_feedback('boa', 'acervo')"), /última hora/);
    await db.exec('reset role');
    const { rows } = await db.query<{ n: number; vazios: number; maior: number; sem: number }>("select count(*)::int as n, count(comentario)::int as vazios, max(char_length(resposta)) as maior, count(*) filter (where voto = 'ruim' and problema is null)::int as sem from feedback_ufscao");
    assert.deepEqual(rows[0], { n: 100, vazios: 0, maior: 20000, sem: 1 });
  } finally { await db.close(); }
});
