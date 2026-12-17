// Mede o que o Sabemos gasta com a tela parada: nada sendo tocado, só o que anima sozinho
// (o papel de parede do Cristal, por exemplo). Complementa o `medir-desempenho.mjs`, que
// mede cargas e interações.
//
// Três números por estado, numa janela de alguns segundos:
// - CPU do processo da página (renderer) e do processo de GPU, pelo `SystemInfo.getProcessInfo`
//   do DevTools. O Chrome sem janela desenha por software, então o que num aparelho seria
//   trabalho da placa de vídeo aparece aqui como CPU do processo de GPU;
// - quanto da main thread foi ocupado (tarefas, estilo, layout, pintura), pelo `Performance.getMetrics`;
// - quadros por segundo entregues.
//
// Uso: node scripts/medir-ocioso.mjs [--dist dist] [--segundos 8] [--cpu 1] [--saida perf-report/ocioso.json]
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname, dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opcao = (nome, padrao) => { const i = argv.indexOf(`--${nome}`); return i >= 0 ? argv[i + 1] : padrao; };
const DIST = resolve(raiz, opcao('dist', 'dist'));
const SEGUNDOS = Number(opcao('segundos', '8'));
const CPU = Number(opcao('cpu', '1'));
const SAIDA = resolve(raiz, opcao('saida', 'perf-report/ocioso.json'));
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.gz': 'application/gzip' };

function servir() {
  if (!existsSync(join(DIST, 'index.html'))) throw new Error(`${DIST} sem index.html: rode o build antes.`);
  const servidor = http.createServer((req, res) => {
    const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (caminho.startsWith('/api/') || caminho.startsWith('/.netlify/')) { res.writeHead(404).end('{}'); return; }
    let arquivo = normalize(join(DIST, caminho));
    if (!arquivo.startsWith(DIST) || !existsSync(arquivo) || statSync(arquivo).isDirectory()) arquivo = join(DIST, 'index.html');
    res.writeHead(200, { 'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream' });
    res.end(readFileSync(arquivo));
  });
  return new Promise((ok) => servidor.listen(0, '127.0.0.1', () => ok({ servidor, base: `http://127.0.0.1:${servidor.address().port}` })));
}

const { servidor, base } = await servir();
const navegador = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run', '--disable-extensions'] });
const cdpNavegador = await navegador.target().createCDPSession();

/** CPU acumulada (s) por tipo de processo. */
async function cpuDosProcessos() {
  const { processInfo } = await cdpNavegador.send('SystemInfo.getProcessInfo');
  const soma = {};
  for (const p of processInfo) soma[p.type] = (soma[p.type] ?? 0) + p.cpuTime;
  return soma;
}

async function medir(page, cdp, rotulo) {
  const metricas = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  await new Promise((ok) => setTimeout(ok, 1500)); // deixa a entrada assentar
  await page.evaluate(() => { window.__quadros = 0; const conta = () => { window.__quadros++; window.__raf = requestAnimationFrame(conta); }; conta(); });
  const [m0, p0, t0] = [await metricas(), await cpuDosProcessos(), Date.now()];
  await new Promise((ok) => setTimeout(ok, SEGUNDOS * 1000));
  const [m1, p1, t1] = [await metricas(), await cpuDosProcessos(), Date.now()];
  const quadros = await page.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__quadros; });
  const s = (t1 - t0) / 1000;
  const pct = (a, b) => Math.round(((b - a) / s) * 1000) / 10;
  const r = {
    rotulo, segundos: Math.round(s * 10) / 10,
    cpuPaginaPct: pct(p0.renderer ?? 0, p1.renderer ?? 0),
    cpuGpuPct: pct(p0.GPU ?? 0, p1.GPU ?? 0),
    mainThreadPct: pct(m0.TaskDuration, m1.TaskDuration),
    estiloPct: pct(m0.RecalcStyleDuration, m1.RecalcStyleDuration),
    layoutPct: pct(m0.LayoutDuration, m1.LayoutDuration),
    scriptPct: pct(m0.ScriptDuration, m1.ScriptDuration),
    fps: Math.round((quadros / s) * 10) / 10,
  };
  console.log(`   ${rotulo.padEnd(34)} página ${String(r.cpuPaginaPct).padStart(5)}% · GPU ${String(r.cpuGpuPct).padStart(5)}% · main thread ${String(r.mainThreadPct).padStart(5)}% · ${r.fps} fps`);
  return r;
}

const resultados = [];
for (const [nome, viewport] of [['celular', { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }], ['desktop', { width: 1440, height: 900, deviceScaleFactor: 1 }]]) {
  const page = await navegador.newPage();
  await page.setViewport(viewport);
  const cdp = await page.createCDPSession();
  await cdp.send('Performance.enable');
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  console.log(`\n[${nome} · ${viewport.width}x${viewport.height} @${viewport.deviceScaleFactor}x · CPU ${CPU}x · ${SEGUNDOS}s]`);
  for (const [rotulo, hash] of [['Home', '#/inicio'], ['Dashboard (sem coleção)', '#/dashboard']]) {
    await page.goto(`${base}/${hash}`, { waitUntil: 'networkidle0' });
    resultados.push({ aparelho: nome, ...(await medir(page, cdp, rotulo)) });
  }
  await page.close();
}

await mkdir(dirname(SAIDA), { recursive: true });
await writeFile(SAIDA, JSON.stringify({ dist: DIST, cpu: CPU, resultados }, null, 1));
console.log(`\nGravado em ${SAIDA}`);
await navegador.close();
servidor.close();
