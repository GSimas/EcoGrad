/**
 * Órbita de Relacionamentos: a rede de proximidade de um elemento do dossiê.
 *
 * Em vez da estrela "elemento → trabalhos → atributos" (que só repetia a ficha), os
 * elementos se ligam direto quando aparecem juntos em trabalhos, com o número de
 * trabalhos como peso. Entram os vizinhos mais fortes do foco e as ligações entre eles,
 * de onde saem os grupos (Louvain) e as pontes. No modo "trabalhos", os nós são
 * trabalhos e o peso é o número de traços em comum (pessoas e temas).
 */
import Graph from 'graphology';
import louvain from 'graphology-communities-louvain';
import type { Documento, GraphLink, GraphNode, TipoNo } from '@/types';

export type ModoOrbita = 'pessoas' | 'temas' | 'trabalhos';

export interface GrupoOrbita { cor: string; rotulo: string; membros: number }

export interface RedeProximidade {
  nodes: GraphNode[];
  links: GraphLink[];
  grupos: GrupoOrbita[];
  /** Frases curtas que dizem o que a rede mostra, para ler sem o desenho. */
  resumo: string[];
}

export interface OpcoesOrbita {
  modo: ModoOrbita;
  /** Inclusive; registros sem ano sempre entram. */
  anoLimite?: number;
  /** Ligações mais fracas que isto (trabalhos ou traços em comum) ficam de fora. */
  minimo?: number;
  maxVizinhos?: number;
}

type Membro = { nome: string; tipo: TipoNo };

/** Cores dos grupos (as da paleta de tipos, já adaptadas pelo estilo); o resto fica cinza. */
const PALETA = ['#E56D45', '#55BADC', '#E9A13B', '#8FCF3E', '#6A7DFF'];
const SEM_GRUPO = '#7D8A84';
const COR_FOCO = '#FFFFFF';
/** Orientação vale mais que coautoria ao escolher o papel de uma pessoa. */
const ORDEM_PAPEL: Partial<Record<TipoNo, number>> = { Orientador: 3, 'Co-orientador': 2, Autor: 1 };

const pessoasDe = (d: Documento): Membro[] => [
  ...d.autores.filter(Boolean).map((nome) => ({ nome, tipo: 'Autor' as const })),
  ...(d.orientador ? [{ nome: d.orientador, tipo: 'Orientador' as const }] : []),
  ...d.co_orientadores.filter(Boolean).map((nome) => ({ nome, tipo: 'Co-orientador' as const })),
];
const temasDe = (d: Documento): Membro[] => [
  ...d.palavras_chave.filter(Boolean).map((nome) => ({ nome, tipo: 'Conceito' as const })),
  ...(d.macrotema ? [{ nome: d.macrotema, tipo: 'Macrotema' as const }] : []),
];
const tracosDe = (d: Documento) => new Set([...pessoasDe(d), ...temasDe(d)].map((m) => m.nome));
const contem = (d: Documento, foco: string) => d.titulo === foco || tracosDe(d).has(foco);

function formaDoTipo(tipo: TipoNo, foco: boolean): string {
  if (foco) return 'diamond';
  if (tipo === 'Orientador' || tipo === 'Co-orientador') return 'star';
  if (tipo === 'Documento') return 'square';
  if (tipo === 'Conceito' || tipo === 'Palavra-chave') return 'triangle';
  return 'dot';
}

const periodo = (ini: number, fim: number) => (!ini ? '' : ini === fim ? ` (${ini})` : ` (${ini}–${fim})`);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const espessura = (peso: number) => Math.round((0.6 + Math.log2(1 + peso) * 1.1) * 10) / 10;

interface Ligacao { n: number; ini: number; fim: number }
const somar = (mapa: Map<string, Ligacao>, chave: string, ano: number) => {
  const l = mapa.get(chave) ?? { n: 0, ini: 0, fim: 0 };
  l.n += 1;
  if (ano) { l.ini = l.ini ? Math.min(l.ini, ano) : ano; l.fim = Math.max(l.fim, ano); }
  mapa.set(chave, l);
};
const par = (a: string, b: string) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);

/** Rede de proximidade do foco no recorte até `anoLimite`. */
export function gerarOrbita(docs: readonly Documento[], foco: string, opcoes: OpcoesOrbita): RedeProximidade {
  const { modo, anoLimite = Infinity, minimo = 1 } = opcoes;
  const vazio: RedeProximidade = { nodes: [], links: [], grupos: [], resumo: [] };
  const ano = (d: Documento) => (d.ano !== null && Number.isFinite(d.ano) ? (d.ano as number) : 0);
  const base = docs.filter((d) => !!d.titulo && ano(d) <= anoLimite);
  const doFoco = base.filter((d) => contem(d, foco));
  if (!foco || doFoco.length === 0) return vazio;

  const focoEhTrabalho = doFoco.some((d) => d.titulo === foco);
  const tipoFoco: TipoNo = focoEhTrabalho ? 'Documento'
    : [...pessoasDe(doFoco[0]), ...temasDe(doFoco[0])].find((m) => m.nome === foco)?.tipo ?? 'Desconhecido';

  // 1. Vizinhos do foco e o peso de cada ligação com ele.
  const comFoco = new Map<string, Ligacao>();
  const tipos = new Map<string, TipoNo>();
  const tracosPorTrabalho = new Map<string, Set<string>>();
  const anoPorTrabalho = new Map<string, number>();
  if (modo === 'trabalhos') {
    for (const d of base) { tracosPorTrabalho.set(d.titulo, tracosDe(d)); anoPorTrabalho.set(d.titulo, ano(d)); }
    if (focoEhTrabalho) {
      // Os trabalhos mais parecidos com o foco, pelo número de traços em comum.
      const meus = tracosPorTrabalho.get(foco) ?? new Set<string>();
      for (const [titulo, tracos] of tracosPorTrabalho) {
        if (titulo === foco) continue;
        let n = 0;
        for (const t of tracos) if (meus.has(t)) n += 1;
        if (n) comFoco.set(titulo, { n, ini: anoPorTrabalho.get(titulo) ?? 0, fim: anoPorTrabalho.get(titulo) ?? 0 });
      }
    } else {
      // Os trabalhos do próprio foco; o que os liga é o resto dos traços (sem o foco).
      for (const d of doFoco) comFoco.set(d.titulo, { n: 1, ini: ano(d), fim: ano(d) });
      for (const t of tracosPorTrabalho.values()) t.delete(foco);
    }
    for (const t of comFoco.keys()) tipos.set(t, 'Documento');
  } else {
    const membrosDe = modo === 'pessoas' ? pessoasDe : temasDe;
    for (const d of doFoco) {
      const vistos = new Set<string>();
      for (const m of membrosDe(d)) {
        if (m.nome === foco || vistos.has(m.nome)) continue;
        vistos.add(m.nome);
        somar(comFoco, m.nome, ano(d));
        if ((ORDEM_PAPEL[m.tipo] ?? 0) >= (ORDEM_PAPEL[tipos.get(m.nome) ?? 'Desconhecido'] ?? 0)) tipos.set(m.nome, m.tipo);
      }
    }
  }
  const limite = opcoes.maxVizinhos ?? (modo === 'trabalhos' ? 24 : 30);
  const vizinhos = [...comFoco].filter(([, l]) => l.n >= minimo)
    // No modo trabalhos de uma pessoa ou tema, os mais recentes primeiro.
    .sort(([a, x], [b, y]) => y.n - x.n || y.fim - x.fim || a.localeCompare(b, 'pt-BR'))
    .slice(0, limite).map(([nome]) => nome);
  const naRede = new Set(vizinhos);

  // 2. Ligações entre os vizinhos (fora do foco também) e o total de trabalhos de cada um.
  const entre = new Map<string, Ligacao>();
  const total = new Map<string, number>();
  if (modo === 'trabalhos') {
    // Entre trabalhos parecidos quase todo par divide algum traço: pede ao menos dois.
    const minimoEntre = Math.max(minimo, 2);
    for (let i = 0; i < vizinhos.length; i += 1) {
      const a = tracosPorTrabalho.get(vizinhos[i]) ?? new Set<string>();
      for (let j = i + 1; j < vizinhos.length; j += 1) {
        let n = 0;
        for (const t of tracosPorTrabalho.get(vizinhos[j]) ?? []) if (a.has(t)) n += 1;
        if (n >= minimoEntre) entre.set(par(vizinhos[i], vizinhos[j]), { n, ini: 0, fim: 0 });
      }
    }
  } else {
    const membrosDe = modo === 'pessoas' ? pessoasDe : temasDe;
    for (const d of base) {
      const aqui = [...new Set(membrosDe(d).map((m) => m.nome))].filter((n) => naRede.has(n));
      for (const n of aqui) total.set(n, (total.get(n) ?? 0) + 1);
      for (let i = 0; i < aqui.length; i += 1) for (let j = i + 1; j < aqui.length; j += 1) somar(entre, par(aqui[i], aqui[j]), ano(d));
    }
    for (const [k, l] of entre) if (l.n < minimo) entre.delete(k);
  }

  // 3. Grupos (Louvain sem o foco, que liga a todos e juntaria tudo num grupo só).
  const g = new Graph({ type: 'undirected' });
  for (const v of vizinhos) g.addNode(v);
  for (const [k, l] of entre) { const [a, b] = k.split('\u0000'); g.addEdge(a, b, { weight: l.n }); }
  const comunidade: Record<string, number> = g.size ? louvain(g, { rng: rngFixo(42) }) as Record<string, number> : {};
  const membros = new Map<number, string[]>();
  for (const v of vizinhos) if (v in comunidade && g.degree(v) > 0) membros.set(comunidade[v], [...(membros.get(comunidade[v]) ?? []), v]);
  // Grupo é a partir de três: uma dupla é só uma ligação (nos TCCs, os dois autores de um
  // trabalho). Só os cinco maiores ganham cor; o resto fica cinza, como sem grupo.
  const todos = [...membros.values()].filter((m) => m.length >= 3).sort((a, b) => b.length - a.length);
  const grandes = todos.slice(0, PALETA.length);
  const corDe = new Map<string, string>();
  const grupos: GrupoOrbita[] = grandes.map((m, i) => {
    const cor = PALETA[i];
    for (const v of m) corDe.set(v, cor);
    // O grupo leva o nome do membro mais ligado ao foco (os vizinhos já vêm nessa ordem).
    return { cor, rotulo: `grupo de ${m[0].length > 42 ? `${m[0].slice(0, 40)}…` : m[0]}`, membros: m.length };
  });
  const grupoDe = (v: string) => grandes.findIndex((m) => m.includes(v));

  // 4. Nós e ligações estilizados.
  const unidade = modo === 'trabalhos' && focoEhTrabalho ? ['traço em comum', 'traços em comum'] : ['trabalho em comum', 'trabalhos em comum'];
  const maiorTotal = Math.max(1, ...vizinhos.map((v) => total.get(v) ?? 1));
  const nodes: GraphNode[] = [{
    id: foco, label: foco, tipo: tipoFoco, size: 45, color: COR_FOCO, shape: formaDoTipo(tipoFoco, true),
    title: `${foco} · ${tipoFoco}\nFoco: ${plural(doFoco.length, 'trabalho', 'trabalhos')} no recorte`,
  }];
  for (const v of vizinhos) {
    const tipo = tipos.get(v) ?? 'Desconhecido';
    const l = comFoco.get(v)!;
    const t = total.get(v);
    nodes.push({
      id: v, label: v, tipo, color: corDe.get(v) ?? SEM_GRUPO, shape: formaDoTipo(tipo, false),
      size: modo === 'trabalhos' ? 16 + Math.min(14, l.n * 2) : 14 + 22 * Math.sqrt((t ?? 1) / maiorTotal),
      title: [`${v} · ${tipo}`, modo === 'trabalhos' && !focoEhTrabalho ? `Trabalho do foco${periodo(l.ini, l.fim)}`
        : `${plural(l.n, unidade[0], unidade[1])} com o foco${periodo(l.ini, l.fim)}`,
      t ? `${plural(t, 'trabalho', 'trabalhos')} no recorte` : ''].filter(Boolean).join('\n'),
    });
  }
  const links: GraphLink[] = vizinhos.map((v) => {
    const l = comFoco.get(v)!;
    return { source: foco, target: v, color: SEM_GRUPO, width: espessura(l.n), peso: l.n, rotulo: `${plural(l.n, unidade[0], unidade[1])}${periodo(l.ini, l.fim)}` };
  });
  const entreUnidade = modo === 'trabalhos' ? ['traço em comum', 'traços em comum'] : unidade;
  for (const [k, l] of entre) {
    const [a, b] = k.split('\u0000');
    links.push({ source: a, target: b, color: SEM_GRUPO, width: espessura(l.n), peso: l.n, rotulo: `${plural(l.n, entreUnidade[0], entreUnidade[1])}${periodo(l.ini, l.fim)}` });
  }

  // 5. Resumo em texto.
  const resumo: string[] = [];
  const nomeModo = modo === 'pessoas' ? ['pessoa', 'pessoas'] : modo === 'temas' ? ['tema', 'temas'] : focoEhTrabalho ? ['trabalho semelhante', 'trabalhos semelhantes'] : ['trabalho', 'trabalhos'];
  if (!vizinhos.length) {
    resumo.push(`Nenhum vizinho com ligação de força ${minimo} ou mais neste recorte.`);
    return { nodes, links, grupos, resumo };
  }
  const criterio = modo === 'trabalhos' && !focoEhTrabalho ? 'mais recentes' : 'mais fortes';
  const corte = comFoco.size > vizinhos.length ? ` (os ${vizinhos.length} ${criterio} de ${comFoco.size})` : '';
  resumo.push(`${plural(vizinhos.length, nomeModo[0], nomeModo[1])}${corte}${focoEhTrabalho ? '' : `, a partir de ${plural(doFoco.length, 'trabalho', 'trabalhos')} do foco`}.`);
  if (!(modo === 'trabalhos' && !focoEhTrabalho)) {
    const forte = comFoco.get(vizinhos[0])!;
    resumo.push(`Mais próximo: ${vizinhos[0]} (${plural(forte.n, unidade[0], unidade[1])}).`);
  }
  const extras = todos.length - grandes.length;
  resumo.push(grupos.length
    ? `${plural(todos.length, 'grupo', 'grupos')} de três ou mais entre os vizinhos${extras ? ` (os ${grandes.length} maiores em cor)` : ''}; cada cor na legenda abaixo.`
    : entre.size ? 'Os vizinhos se ligam só aos pares fora do foco: não formam grupos.' : 'Os vizinhos não se ligam entre si fora do foco: não há grupos.');
  // Ponte: vizinho com ligações para mais de um grupo.
  let ponte: { nome: string; grupos: Set<number> } | null = null;
  for (const v of vizinhos) {
    const gs = new Set<number>();
    if (g.hasNode(v)) for (const w of g.neighbors(v)) { const i = grupoDe(w); if (i >= 0) gs.add(i); }
    const proprio = grupoDe(v);
    if (proprio >= 0) gs.add(proprio);
    if (gs.size >= 2 && (!ponte || gs.size > ponte.grupos.size)) ponte = { nome: v, grupos: gs };
  }
  if (ponte) resumo.push(`Ponte: ${ponte.nome} liga ${new Intl.ListFormat('pt-BR').format([...ponte.grupos].map((i) => grupos[i].rotulo))}.`.replace(/…\.$/, '…'));
  return { nodes, links, grupos, resumo };
}

/** RNG determinístico (o mesmo da rede global): os grupos não mudam a cada desenho. */
function rngFixo(semente: number): () => number {
  let estado = semente >>> 0 || 1;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 4294967296;
  };
}
