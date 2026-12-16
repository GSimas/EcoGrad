/**
 * Proposta de ligação coleção do RI → programa da CAPES, pelas teses (ADR 007, etapa 4).
 *
 *   npm run indice:producao     # antes: grava indice-out/ponte_tese_ri.csv e producao_programa.csv
 *   npm run capes:programas     # monta a proposta e atualiza a planilha de decisão
 *   npm run capes:programas -- --medir   # só mostra as contagens, sem gravar
 *
 * Para cada coleção de pós-graduação, conta para que programa da CAPES vão as teses dela que a ponte
 * ligou ao catálogo de teses da CAPES (2017 a 2024). Não usa nome de coleção nem de programa.
 *
 * **É sugestão para a curadoria, não vínculo documentado** (docs/VINCULOS-CAPES.md). Não mexe em
 * `src/data/vinculos-capes.json`, que segue exigindo prova documental e serve à ficha da coleção.
 * A planilha em `docs/evidencias/programa-capes/` guarda a decisão de quem conferiu; rodar de novo não
 * apaga decisão nenhuma. Só as linhas marcadas `aceitar` vão para `src/data/programas-pelas-teses.json`,
 * a "ligação pelas teses" que a página da coleção usa para mostrar a produção declarada do programa.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import Papa from 'papaparse';
import { chave } from './afericao-padroes.mjs';
import { aplicarColetas, lotesDoRepositorio } from './collection-batches.mjs';

export const DECISOES = ['aceitar', 'recusar', 'duvida'];
/** Abaixo disto há teses de menos para sustentar a ligação sozinhas. */
export const MINIMO_PARES = 20;
/** Parcela mínima das teses ligadas que vai para o programa sugerido. */
export const PARCELA_MINIMA = 0.95;
/**
 * Programas da própria UFSC (IES 4362). Outro prefixo é programa em rede, com o código da instituição que
 * coordena: a coleta só guarda as linhas da UFSC, então a produção que entra é a que a UFSC declarou.
 */
const PREFIXO_UFSC = '41001010';

/**
 * Uma linha por coleção: o programa para onde vai a maior parte das teses ligadas, quanto isso pesa, e
 * por que a sugestão é "aceitar", "conferir" ou "sem dados".
 *
 * `pares`: [{ url, programa, ano }] da ponte; `colecoes`: Map coleção → número de registros;
 * `colecaoDe`: Map url → coleção; `nomes`: Map código → nome na CAPES; `documentados`: Map coleção → código.
 */
export function propor({ pares, colecoes, colecaoDe, nomes, documentados = new Map() }) {
  const porColecao = new Map([...colecoes.keys()].map((c) => [c, []]));
  const semColecao = [];
  for (const p of pares) {
    const c = colecaoDe.get(p.url);
    if (c === undefined || !porColecao.has(c)) semColecao.push(p);
    else porColecao.get(c).push(p);
  }

  const linhas = [...porColecao].map(([colecao, ps]) => {
    const contagem = new Map();
    for (const p of ps) contagem.set(p.programa, (contagem.get(p.programa) ?? 0) + 1);
    const ordem = [...contagem].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const [codigo, n] = ordem[0] ?? [null, 0];
    const anos = ps.filter((p) => p.programa === codigo).map((p) => p.ano);
    return {
      colecao, registros: colecoes.get(colecao), pares: ps.length, codigo, nome: codigo ? nomes.get(codigo) ?? null : null,
      parcela: ps.length ? n / ps.length : 0, anos: anos.length ? [Math.min(...anos), Math.max(...anos)] : null,
      outros: ordem.slice(1), documentado: documentados.get(colecao) ?? null,
    };
  });

  // Quantas coleções caem no mesmo programa: costuma ser acervo antigo e novo do mesmo programa.
  const porPrograma = new Map();
  for (const l of linhas) if (l.codigo) porPrograma.set(l.codigo, [...(porPrograma.get(l.codigo) ?? []), l.colecao]);

  for (const l of linhas) {
    l.irmas = l.codigo ? porPrograma.get(l.codigo).filter((c) => c !== l.colecao) : [];
    const motivos = [];
    if (!l.pares) { l.sugestao = 'sem dados'; l.motivo = 'nenhuma tese desta coleção foi ligada ao catálogo da CAPES de 2017 a 2024'; continue; }
    if (l.pares < MINIMO_PARES) motivos.push(`poucas teses ligadas (${l.pares})`);
    if (l.parcela < PARCELA_MINIMA) motivos.push(`só ${Math.round(l.parcela * 100)}% das teses vão para este programa`);
    if (!l.codigo.startsWith(PREFIXO_UFSC)) motivos.push('programa em rede, com código de outra instituição: a UFSC é um dos polos, e só entra o que a UFSC declarou');
    if (!l.nome) motivos.push('programa sem nome na produção da CAPES: sem produção declarada pela UFSC');
    if (l.documentado && l.documentado !== l.codigo) motivos.push(`difere do vínculo documentado (${l.documentado})`);
    l.sugestao = motivos.length ? 'conferir' : 'aceitar';
    l.motivo = motivos.join('; ');
  }
  return { linhas: linhas.sort((a, b) => b.pares - a.pares || a.colecao.localeCompare(b.colecao)), semColecao };
}

const pct = (x) => `${Math.round(x * 100)}%`;

/** Decisões já gravadas, por coleção e programa: se a sugestão mudar de programa, a decisão antiga não vale. */
export function lerDecisoes(texto) {
  const { data } = Papa.parse(texto.replace(/^﻿/, ''), { header: true, skipEmptyLines: true });
  const decisoes = new Map();
  for (const l of data) {
    const decisao = chave(l.decisao ?? '').trim();
    if (!decisao && !String(l.observacao ?? '').trim()) continue;
    if (decisao && !DECISOES.includes(decisao)) throw new Error(`Decisão inválida em "${l.colecao}": "${l.decisao}". Use ${DECISOES.join(', ')}.`);
    decisoes.set(`${l.colecao}|${l.codigo}`, { decisao, observacao: l.observacao ?? '' });
  }
  return decisoes;
}

export function planilha(linhas, decisoes = new Map()) {
  const saida = linhas.map((l) => {
    const d = decisoes.get(`${l.colecao}|${l.codigo ?? ''}`);
    return {
      decisao: d?.decisao ?? '', observacao: d?.observacao ?? '', sugestao: l.sugestao, motivo: l.motivo,
      colecao: l.colecao, registros: l.registros, teses_ligadas: l.pares, parcela: l.pares ? pct(l.parcela) : '',
      codigo: l.codigo ?? '', nome_capes: l.nome ?? '', anos_base: l.anos ? `${l.anos[0]}–${l.anos[1]}` : '',
      outros_programas: l.outros.map(([c, n]) => `${c} (${n})`).join('; '),
      outras_colecoes_do_programa: l.irmas.join('; '), vinculo_documentado: l.documentado ?? '',
    };
  });
  // BOM e ponto e vírgula: é o que o Excel em português abre direto em colunas.
  return `﻿${Papa.unparse(saida, { delimiter: ';', newline: '\n' })}\n`;
}

/** As ligações aceitas, com a evidência que a tela mostra. Uma coleção, no máximo um programa. */
export function aceitas(linhas, decisoes) {
  return linhas.filter((l) => l.codigo && decisoes.get(`${l.colecao}|${l.codigo}`)?.decisao === 'aceitar')
    .map((l) => ({ colecao: l.colecao, codigo: l.codigo, nomeCapes: l.nome, tesesLigadas: l.pares, registros: l.registros, anos: l.anos }))
    .sort((a, b) => a.colecao.localeCompare(b.colecao));
}

// ------------------------------------------------------------------ programa

const raizApp = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raizRepo = resolve(raizApp, '..');

function lerCsv(caminho) {
  if (!existsSync(caminho)) throw new Error(`${caminho} não existe: rode antes npm run indice:producao.`);
  return Papa.parse(readFileSync(caminho, 'utf8'), { skipEmptyLines: true }).data;
}

function principal() {
  const ppg = aplicarColetas({ ppg: JSON.parse(gunzipSync(readFileSync(join(raizRepo, 'base_consolidada_ufsc.json.gz')))), tcc: [] },
    lotesDoRepositorio(raizRepo)).ppg;
  const colecoes = new Map();
  const colecaoDe = new Map();
  for (const d of ppg) {
    colecoes.set(d.programa_origem, (colecoes.get(d.programa_origem) ?? 0) + 1);
    if (d.url) colecaoDe.set(d.url, d.programa_origem);
  }
  // Colunas de ponte_tese_ri.csv, na ordem de indice/producao.sql.
  const pares = lerCsv(join(raizApp, 'indice-out', 'ponte_tese_ri.csv')).map((c) => ({ url: c[1], programa: c[5], ano: Number(c[6]) }));
  const nomes = new Map(lerCsv(join(raizApp, 'indice-out', 'producao_programa.csv')).map(([codigo, nome]) => [codigo, nome]));
  const documentados = new Map(JSON.parse(readFileSync(join(raizApp, 'src', 'data', 'vinculos-capes.json'), 'utf8')).map((v) => [v.nomeColecao, v.codigo]));

  const { linhas, semColecao } = propor({ pares, colecoes, colecaoDe, nomes, documentados });
  const conta = (s) => linhas.filter((l) => l.sugestao === s).length;
  console.log(`${linhas.length} coleções: ${conta('aceitar')} aceitar, ${conta('conferir')} conferir, ${conta('sem dados')} sem dados.`);
  console.log(`${pares.length} pares da ponte; ${semColecao.length} sem coleção no RI.`);
  const ligados = new Set(linhas.map((l) => l.codigo).filter(Boolean));
  const sobra = [...nomes].filter(([c]) => !ligados.has(c));
  console.log(`${nomes.size} programas com produção; ${sobra.length} sem coleção sugerida: ${sobra.map(([c, n]) => `${n} (${c})`).join('; ') || 'nenhum'}`);
  for (const l of linhas.filter((x) => x.sugestao === 'conferir')) console.log(`  conferir: ${l.colecao} → ${l.codigo} ${l.nome ?? ''}: ${l.motivo}`);
  if (process.argv.includes('--medir')) return;

  const pasta = join(raizRepo, 'docs', 'evidencias', 'programa-capes');
  const caminho = join(pasta, 'proposta-colecao-programa.csv');
  const decisoes = existsSync(caminho) ? lerDecisoes(readFileSync(caminho, 'utf8')) : new Map();
  const atuais = new Set(linhas.map((l) => `${l.colecao}|${l.codigo ?? ''}`));
  // Sobrescrever a planilha apagaria estas decisões: melhor parar e mostrar quais são.
  const perdidas = [...decisoes.keys()].filter((k) => !atuais.has(k));
  if (perdidas.length) throw new Error(`${perdidas.length} decisão(ões) sobre sugestões que mudaram; nada foi gravado:\n${perdidas.join('\n')}`);
  mkdirSync(pasta, { recursive: true });
  writeFileSync(caminho, planilha(linhas, decisoes));
  const ligacoes = aceitas(linhas, decisoes);
  writeFileSync(join(raizApp, 'src', 'data', 'programas-pelas-teses.json'), `${JSON.stringify(ligacoes, null, 2)}\n`);
  console.log(`${ligacoes.length} ligação(ões) aceita(s) em src/data/programas-pelas-teses.json.`);
  console.log(`\nPlanilha em docs/evidencias/programa-capes/proposta-colecao-programa.csv (${decisoes.size} decisão(ões) mantida(s)).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) principal();
