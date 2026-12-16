/**
 * Coleta do OpenAlex o que completa a produção declarada à CAPES (ADR 007, etapa 5).
 *
 *   npm run indice:producao        # antes: grava producao_obra.csv, producao_declaracao.csv e producao_autor.csv
 *   npm run openalex:coletar       # ~US$ 0,09 de uso; pede OPENALEX_API_KEY no ambiente ou em .env.local
 *   npm run openalex:coletar -- --sem-baixar   # refaz só a ligação, com o que foi baixado da última vez
 *
 * Grava `openalex/producao.json.gz`, que `indice:producao` lê: por obra, o trabalho do OpenAlex, o DOI, as
 * citações e o acesso aberto. O resumo **não** é guardado: só se diz que existe, e a tela o busca no OpenAlex
 * quando alguém pede.
 *
 * Duas vias, e nenhuma aceita o par sem confirmação (`ligar`):
 * - **doi:** o DOI declarado, se o título bate ou se os autores coincidem. O DOI declarado sozinho não
 *   basta: há DOI de outro trabalho e DOI da revista inteira.
 * - **titulo:** sem DOI, o mesmo título entre os trabalhos da UFSC, ano vizinho, tipo compatível, autores
 *   coincidentes e, no artigo, o ISSN declarado. Com mais de um candidato possível e nada que decida entre eles, fica sem par.
 *
 * O dado é do OpenAlex (CC0) e a tela o mostra como tal, ao lado do que foi declarado à CAPES.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import Papa from 'papaparse';
import { identidadeObra } from './afericao-padroes.mjs';

/** A UFSC no OpenAlex (ROR 041akq887). */
const UFSC = 'I4104125';
const API = 'https://api.openalex.org/works';
const SELECT = 'id,doi,title,publication_year,type,cited_by_count,open_access,is_retracted,abstract_inverted_index,authorships,primary_location';

// ------------------------------------------------------------------ regras

/**
 * Título só com letras e números: marcação, aspas e pontuação mudam de uma fonte para outra. O "RETRACTED:" que a
 * editora põe na frente sai, senão a obra retratada, a que mais precisa do aviso, ficaria sem par.
 */
export const tituloPlano = (t) => identidadeObra(String(t ?? '').replace(/<[^>]+>/g, ' ').replace(/^\s*retracted(\s+(article|chapter|paper))?\s*:\s*/i, '')).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const palavras = (t) => tituloPlano(t).split(' ').filter(Boolean);

/** Parcela das palavras do título mais curto que estão no outro, de 0 a 1. */
export function semelhanca(a, b) {
  const x = new Set(palavras(a).filter((p) => p.length > 2));
  const y = new Set(palavras(b).filter((p) => p.length > 2));
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const p of x) if (y.has(p)) n += 1;
  return n / Math.min(x.size, y.size);
}

/**
 * O mesmo nome nas duas fontes? O último sobrenome do OpenAlex aparece no nome da CAPES, e a inicial do
 * primeiro nome também: "J. M. Silva" e "JOÃO MARCOS DA SILVA" conferem, "Ana Silva" e "JOÃO SILVA" não.
 */
export function mesmoNome(openalex, capes) {
  const a = palavras(openalex);
  const b = palavras(capes);
  if (a.length < 2 || b.length < 2) return false;
  const sobrenome = a.at(-1);
  return sobrenome.length > 2 && b.includes(sobrenome) && b.some((p) => p !== sobrenome && p[0] === a[0][0]);
}

/** Autores em comum suficientes para confirmar a obra: dois, ou todos quando uma das listas só tem um. */
export function autoresConfirmam(openalex, capes) {
  if (!openalex.length || !capes.length) return false;
  const comuns = openalex.filter((a) => capes.some((c) => mesmoNome(a, c))).length;
  return comuns >= Math.min(2, openalex.length, capes.length);
}

/** Que tipos do OpenAlex podem ser a obra declarada. Preprint, tese e conjunto de dados nunca são. */
const TIPOS = {
  artigo: ['article', 'review', 'letter', 'editorial', 'erratum', 'book-review', 'data-paper', 'case-report'],
  anais: ['conference-paper', 'conference-abstract', 'conference-poster'],
  livro: ['book'],
  capitulo: ['book-chapter'],
};
export const tipoCompativel = (tipo, w) => TIPOS[tipo].includes(w.tipo);

const issnDe = (veiculo) => String(veiculo ?? '').match(/\b(\d{4}-\d{3}[\dX])\b/i)?.[1].toUpperCase() ?? null;

/**
 * Liga cada obra a no máximo um trabalho do OpenAlex. `obras`: [{ id, tipo, titulo, doi, veiculo, ano_min,
 * ano_max, autores }]; `porDoi` e `daUfsc`: trabalhos como `enxugar` os devolve.
 */
export function ligar(obras, porDoi, daUfsc) {
  const dois = new Map();
  for (const w of porDoi) if (w.doi && !(dois.get(w.doi)?.citacoes >= w.citacoes)) dois.set(w.doi, w);
  const titulos = new Map();
  for (const w of daUfsc) {
    const k = tituloPlano(w.titulo);
    if (k) (titulos.get(k) ?? titulos.set(k, []).get(k)).push(w);
  }
  const pares = [];
  const conta = { doi: 0, doi_recusado: 0, titulo: 0, titulo_recusado: 0, outra_revista: 0, ambigua: 0 };
  for (const o of obras) {
    if (o.doi) {
      const w = dois.get(o.doi);
      if (!w) continue;
      if (semelhanca(o.titulo, w.titulo) >= 0.6 || autoresConfirmam(w.autores, o.autores)) { pares.push({ obra: o.id, via: 'doi', w }); conta.doi += 1; } else conta.doi_recusado += 1;
      continue;
    }
    const candidatos = (titulos.get(tituloPlano(o.titulo)) ?? []).filter((w) => w.ano >= o.ano_min - 1 && w.ano <= o.ano_max + 1);
    if (!candidatos.length) continue;
    let bons = candidatos.filter((w) => tipoCompativel(o.tipo, w) && autoresConfirmam(w.autores, o.autores));
    if (!bons.length) { conta.titulo_recusado += 1; continue; }
    // O ISSN declarado decide: o mesmo título em outra revista costuma ser outra publicação. Sem ISSN num dos lados, não opina.
    const issn = issnDe(o.veiculo);
    if (issn) {
      const naRevista = bons.filter((w) => w.issn.includes(issn));
      bons = naRevista.length ? naRevista : bons.filter((w) => !w.issn.length);
      if (!bons.length) { conta.outra_revista += 1; continue; }
    }
    // Dois registros do mesmo DOI são o mesmo trabalho; DOIs diferentes são trabalhos diferentes.
    if (new Set(bons.map((w) => w.doi).filter(Boolean)).size > 1) { conta.ambigua += 1; continue; }
    const w = bons.sort((a, b) => Number(Boolean(b.doi)) - Number(Boolean(a.doi)) || b.citacoes - a.citacoes || a.id.localeCompare(b.id))[0];
    pares.push({ obra: o.id, via: 'titulo', w });
    conta.titulo += 1;
  }
  return { pares, conta };
}

/** Só `http(s)`: o endereço vira link na tela. */
export const urlSegura = (u) => {
  try { return /^https?:$/.test(new URL(u).protocol) ? u : null; } catch { return null; }
};

/** O que interessa de um trabalho da API. */
export const enxugar = (w) => ({
  id: String(w.id).replace('https://openalex.org/', ''),
  doi: w.doi ? w.doi.replace(/^https?:\/\/doi\.org\//i, '').toLowerCase() : null,
  titulo: w.title ?? '',
  ano: w.publication_year,
  tipo: w.type,
  citacoes: w.cited_by_count ?? 0,
  acesso: w.open_access?.oa_status ?? null,
  url: urlSegura(w.open_access?.oa_url),
  retratado: w.is_retracted === true,
  resumo: Boolean(w.abstract_inverted_index && Object.keys(w.abstract_inverted_index).length),
  autores: (w.authorships ?? []).map((a) => a.raw_author_name || a.author?.display_name).filter(Boolean),
  issn: (w.primary_location?.source?.issn ?? []).map((s) => s.toUpperCase()),
  fonte: w.primary_location?.source?.type ?? null,
});

/** DOI com estes caracteres quebra a lista `doi:a|b` (o lote inteiro volta com erro 400). */
export const cabeNoFiltro = (doi) => !/[,|:!+\s"<>]/.test(doi);

// ------------------------------------------------------------------ API

function cliente(chave) {
  let custo = 0;
  const cabecalhos = { authorization: `Bearer ${chave}` };
  async function pedir(url) {
    let motivo = '';
    for (let tentativa = 0; tentativa < 8; tentativa += 1) {
      let espera = 2 ** tentativa;
      try {
        const r = await fetch(url, { headers: cabecalhos, signal: AbortSignal.timeout(90_000) });
        if (r.ok) { custo += Number(r.headers.get('x-ratelimit-cost-usd') ?? 0); return await r.json(); }
        if (r.status === 404) return null;
        motivo = `${r.status} ${(await r.text()).slice(0, 200)}`;
        if (r.status !== 429 && r.status < 500) break;
        if (motivo.includes('daily_budget')) break;
        espera = Math.max(espera, Math.min(Number(r.headers.get('retry-after')) || 0, 310));
      } catch (erro) { motivo = erro.message; }
      await new Promise((r) => setTimeout(r, espera * 1000));
    }
    throw new Error(`OpenAlex não respondeu: ${motivo}`);
  }
  return {
    custo: () => custo,
    lista: (params) => pedir(`${API}?${new URLSearchParams({ per_page: '100', select: SELECT, ...params })}`),
    um: (doi) => pedir(`${API}/https://doi.org/${encodeURIComponent(doi)}?select=${SELECT}`),
  };
}

async function baixar(chave, dois, anos) {
  const api = cliente(chave);
  const porDoi = [];
  const emLista = dois.filter(cabeNoFiltro);
  for (let i = 0; i < emLista.length; i += 100) {
    const r = await api.lista({ filter: `doi:${emLista.slice(i, i + 100).join('|')}`, corpus: 'all', include_pulled: 'true' });
    porDoi.push(...r.results.map(enxugar));
  }
  for (const doi of dois.filter((d) => !cabeNoFiltro(d))) {
    const w = await api.um(doi);
    // O endereço aceita o DOI com lixo no fim; o trabalho vale para o DOI como foi declarado.
    if (w) porDoi.push({ ...enxugar(w), doi });
  }
  console.log(`por DOI: ${porDoi.length} trabalhos para ${dois.length} DOIs (US$ ${api.custo().toFixed(4)})`);

  const umAno = async (ano) => {
    const trabalhos = [];
    let cursor = '*';
    let total = 0;
    while (cursor) {
      const r = await api.lista({ filter: `authorships.institutions.id:${UFSC},publication_year:${ano}`, include_pulled: 'true', cursor });
      total = r.meta.count;
      trabalhos.push(...r.results.map(enxugar));
      cursor = r.results.length ? r.meta.next_cursor : null;
    }
    // Lista pela metade pareceria "o OpenAlex não conhece": melhor parar.
    if (trabalhos.length < total) throw new Error(`${ano}: vieram ${trabalhos.length} de ${total} trabalhos.`);
    console.log(`UFSC ${ano}: ${trabalhos.length}`);
    return trabalhos;
  };
  const daUfsc = [];
  for (let i = 0; i < anos.length; i += 4) daUfsc.push(...(await Promise.all(anos.slice(i, i + 4).map(umAno))).flat());
  console.log(`UFSC: ${daUfsc.length} trabalhos (US$ ${api.custo().toFixed(4)} no total)`);
  return { porDoi, daUfsc };
}

// ------------------------------------------------------------------ programa

const raizApp = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raizRepo = resolve(raizApp, '..');

function lerCsv(nome) {
  const caminho = join(raizApp, 'indice-out', nome);
  if (!existsSync(caminho)) throw new Error(`${nome} não existe em indice-out: rode antes npm run indice:producao.`);
  return Papa.parse(readFileSync(caminho, 'utf8'), { skipEmptyLines: true }).data.map((l) => l.map((v) => (v === '\\N' ? null : v)));
}

/** As obras com os autores de todas as declarações; colunas na ordem de indice/producao.sql. */
export function lerObras() {
  const obras = new Map(lerCsv('producao_obra.csv').map(([id, tipo, titulo, doi, , veiculo, min, max]) =>
    [id, { id, tipo, titulo, doi, veiculo, ano_min: Number(min), ano_max: Number(max), autores: new Set() }]));
  const daDeclaracao = new Map(lerCsv('producao_declaracao.csv').map(([id, obra]) => [id, obras.get(obra)]));
  for (const [declaracao, , nome] of lerCsv('producao_autor.csv')) daDeclaracao.get(declaracao)?.autores.add(nome);
  return [...obras.values()].map((o) => ({ ...o, autores: [...o.autores] }));
}

async function principal() {
  const obras = lerObras();
  const bruto = join(raizApp, 'indice-out', 'openalex-bruto.json.gz');
  let coleta;
  if (process.argv.includes('--sem-baixar')) coleta = JSON.parse(gunzipSync(readFileSync(bruto)).toString('utf8'));
  else {
    const chave = process.env.OPENALEX_API_KEY?.trim();
    if (!chave) throw new Error('Defina OPENALEX_API_KEY no ambiente ou em ecograd-web/.env.local (chave gratuita em openalex.org/settings/api-key).');
    const min = Math.min(...obras.map((o) => o.ano_min)) - 1;
    const max = Math.max(...obras.map((o) => o.ano_max)) + 1;
    const anos = Array.from({ length: max - min + 1 }, (_, i) => min + i);
    coleta = { coletado_em: new Date().toISOString(), ...await baixar(chave, [...new Set(obras.map((o) => o.doi).filter(Boolean))].sort(), anos) };
    writeFileSync(bruto, gzipSync(JSON.stringify(coleta)));
  }

  const { pares, conta } = ligar(obras, coleta.porDoi, coleta.daUfsc);
  console.table(conta);
  const porTipo = Object.fromEntries(Object.keys(TIPOS).map((t) => [t, { obras: 0, ligadas: 0 }]));
  const ligadas = new Set(pares.map((p) => p.obra));
  for (const o of obras) { porTipo[o.tipo].obras += 1; if (ligadas.has(o.id)) porTipo[o.tipo].ligadas += 1; }
  console.table(porTipo);

  const colunas = ['obra', 'openalex', 'via', 'doi', 'citacoes', 'acesso', 'url', 'resumo', 'retratado'];
  const linhas = pares.sort((a, b) => a.obra.localeCompare(b.obra))
    .map(({ obra, via, w }) => [obra, w.id, via, w.doi, w.citacoes, w.acesso, w.url, w.resumo, w.retratado]);
  mkdirSync(join(raizRepo, 'openalex'), { recursive: true });
  const saida = gzipSync(JSON.stringify({ schema: 1, coletado_em: coleta.coletado_em, colunas, linhas }), { level: 9 });
  writeFileSync(join(raizRepo, 'openalex', 'producao.json.gz'), saida);
  console.log(`openalex/producao.json.gz: ${linhas.length} obras, ${(saida.length / 1e6).toFixed(1)} MB.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await principal();
