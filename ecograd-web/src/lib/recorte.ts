/**
 * Recorte da análise: quando a busca da apresentação escolhe itens específicos
 * (um documento, uma pessoa, uma palavra-chave), a base ativa fica restrita aos
 * documentos daquele item. As coleções continuam sendo a unidade de download —
 * elas é que existem como arquivo —, mas apresentar tudo o que veio junto
 * responderia uma pergunta que o usuário não fez.
 */
import type { Documento, TipoBusca } from '@/types';
import { chaveBusca } from './utils';

/** `Coleção` mantém a coleção inteira dentro do recorte; os demais vêm da busca. */
export type TipoRecorte = TipoBusca | 'Coleção';

export interface ItemRecorte {
  tipo: TipoRecorte;
  nome: string;
  /** Grafias equivalentes da mesma pessoa, quando há fusão. Inclui `nome`. */
  grafias?: string[];
}

/** Comparação tolerante a acento, caixa e espaços nas pontas. */
const chave = (nome: string) => chaveBusca(nome.trim());

const TODAS_AS_PESSOAS: readonly TipoRecorte[] = ['Pessoa', 'Autor', 'Orientador', 'Co-orientador'];

/** Uma pessoa escolhida no recorte e os nomes dela no RI: o escolhido e as grafias fundidas, sem repetir. */
export interface PessoaDoRecorte {
  nome: string;
  nomes: string[];
}

/**
 * As pessoas do recorte, em qualquer papel, na ordem em que foram escolhidas; a mesma pessoa em dois papéis
 * conta uma vez. É o que a produção declarada à CAPES usa para mostrar só a dela (pedido do dono, 17/12/2026).
 */
export function pessoasDoRecorte(recorte: readonly ItemRecorte[]): PessoaDoRecorte[] {
  const vistas = new Map<string, PessoaDoRecorte>();
  for (const item of recorte) {
    if (!TODAS_AS_PESSOAS.includes(item.tipo) || !item.nome.trim()) continue;
    const k = chave(item.nome);
    const nomes = [item.nome, ...(item.grafias ?? [])].map((n) => n.trim()).filter(Boolean);
    const ja = vistas.get(k);
    if (ja) ja.nomes = [...new Set([...ja.nomes, ...nomes])];
    else vistas.set(k, { nome: item.nome.trim(), nomes: [...new Set(nomes)] });
  }
  return [...vistas.values()];
}

/**
 * Os campos pelos quais um documento entra no recorte. É a regra inteira do
 * recorte, e ela vale em dois lugares: aqui, sobre as coleções baixadas, e no
 * índice, onde `scripts/indice-recorte.ts` grava as mesmas chaves deste módulo
 * para o banco responder o recorte sem baixar coleção (ADR 005). Uma regra só:
 * duas fariam o recorte remoto e o local devolverem documentos diferentes.
 */
export const CAMPOS_RECORTE = ['titulo', 'autor', 'orientador', 'coorientador', 'palavra', 'macrotema', 'colecao'] as const;
export type CampoRecorte = typeof CAMPOS_RECORTE[number];

export type AlvosRecorte = Record<CampoRecorte, Set<string>>;

/** Um índice por campo: cada documento é testado em O(1) por campo, não por item. */
export function alvosDoRecorte(recorte: readonly ItemRecorte[]): AlvosRecorte {
  const a = Object.fromEntries(CAMPOS_RECORTE.map((c) => [c, new Set<string>()])) as AlvosRecorte;
  for (const item of recorte) {
    // Uma grafia fundida some da base ativa, mas os documentos dela continuam
    // sendo da mesma pessoa: todas as grafias do grupo entram no recorte.
    const nomes = (item.grafias?.length ? [...item.grafias, item.nome] : [item.nome]).map(chave).filter(Boolean);
    if (item.tipo === 'Documento') nomes.forEach((n) => a.titulo.add(n));
    else if (item.tipo === 'Palavra-chave') nomes.forEach((n) => a.palavra.add(n));
    else if (item.tipo === 'Macrotema') nomes.forEach((n) => a.macrotema.add(n));
    else if (item.tipo === 'Coleção') nomes.forEach((n) => a.colecao.add(n));
    else if (TODAS_AS_PESSOAS.includes(item.tipo)) {
      // `Pessoa` atravessa os papéis; um papel específico só vale no seu campo.
      if (item.tipo === 'Pessoa' || item.tipo === 'Autor') nomes.forEach((n) => a.autor.add(n));
      if (item.tipo === 'Pessoa' || item.tipo === 'Orientador') nomes.forEach((n) => a.orientador.add(n));
      if (item.tipo === 'Pessoa' || item.tipo === 'Co-orientador') nomes.forEach((n) => a.coorientador.add(n));
    }
  }
  return a;
}

/**
 * Cada par (campo, chave) pelo qual o documento pode ser alcançado, sem repetir.
 * Recebe o documento já normalizado (`normalizarDocumentos`), porque é sobre ele
 * que o recorte local compara.
 */
export function chavesDoDocumento(d: Documento): Array<[CampoRecorte, string]> {
  const saida = new Map<string, [CampoRecorte, string]>();
  const por = (campo: CampoRecorte, valor: string | null | undefined) => {
    const k = valor ? chave(valor) : '';
    if (k) saida.set(`${campo}\u0000${k}`, [campo, k]);
  };
  por('titulo', d.titulo);
  por('colecao', d.programa_origem);
  por('orientador', d.orientador);
  por('macrotema', d.macrotema);
  d.autores?.forEach((n) => por('autor', n));
  d.co_orientadores?.forEach((n) => por('coorientador', n));
  d.palavras_chave?.forEach((n) => por('palavra', n));
  return [...saida.values()];
}

/** O documento pertence a pelo menos um dos itens do recorte. */
const pertence = (d: Documento, a: AlvosRecorte): boolean =>
  chavesDoDocumento(d).some(([campo, k]) => a[campo].has(k));

/**
 * Restringe a base aos documentos do recorte. Recorte vazio devolve o mesmo
 * array — sem recorte, a análise é das coleções inteiras.
 */
export function recortarDocs(docs: readonly Documento[], recorte: readonly ItemRecorte[]): Documento[] {
  if (!recorte.length) return docs as Documento[];
  const alvos = alvosDoRecorte(recorte);
  return (docs as Documento[]).filter((d) => pertence(d, alvos));
}

export const mesmoRecorte = (a: readonly ItemRecorte[], b: readonly ItemRecorte[]): boolean =>
  a.length === b.length && a.every((x) => b.some((y) => y.tipo === x.tipo && chave(y.nome) === chave(x.nome)));

export interface AnaliseCarregada {
  programas: string[];
  cursosTcc: string[];
  recorte: ItemRecorte[];
}

const uniao = (a: readonly string[], b: readonly string[]) => [...new Set([...a, ...b])];

/**
 * A análise ativa com mais um item somado a ela: as coleções do item se juntam
 * às carregadas, e o item entra no recorte ao lado do que já estava.
 *
 * Uma análise sem recorte é de coleções inteiras. Somar um item a ela não pode
 * recortá-la até o item — as coleções que já estavam continuam inteiras, como
 * itens `Coleção` do recorte.
 *
 * `mudou` é falso quando nada viria de novo: as coleções do item já estão
 * carregadas e o recorte já o cobre (ou não há recorte).
 */
/**
 * Se o item `y` do recorte já traz tudo de `item`: mesmo nome (ou uma das grafias
 * fundidas), sem diferenciar acentos e maiúsculas, e mesmo tipo. Um papel já está
 * dentro de uma `Pessoa` de mesmo nome; o contrário não.
 */
export function itemCobre(y: ItemRecorte, item: ItemRecorte) {
  const alvo = chave(item.nome);
  const mesmoNome = chave(y.nome) === alvo || !!y.grafias?.some((g) => chave(g) === alvo);
  return mesmoNome && (y.tipo === item.tipo || (y.tipo === 'Pessoa' && TODAS_AS_PESSOAS.includes(item.tipo)));
}

export function somarAoRecorte(atual: AnaliseCarregada, item: ItemRecorte, colecoes: { programas: readonly string[]; cursosTcc: readonly string[] }): AnaliseCarregada & { mudou: boolean } {
  const programas = uniao(atual.programas, colecoes.programas);
  const cursosTcc = uniao(atual.cursosTcc, colecoes.cursosTcc);
  const novas = programas.length + cursosTcc.length - atual.programas.length - atual.cursosTcc.length;
  const base: ItemRecorte[] = atual.recorte.length
    ? [...atual.recorte]
    : [...atual.programas, ...atual.cursosTcc].map((nome) => ({ tipo: 'Coleção' as const, nome }));
  // Sem recorte, as coleções carregadas já trazem o item inteiro.
  if (!atual.recorte.length && base.length && novas === 0) return { ...atual, recorte: [...atual.recorte], mudou: false };
  const jaEsta = base.some((y) => itemCobre(y, item));
  return { programas, cursosTcc, recorte: jaEsta ? base : [...base, item], mudou: novas > 0 || !jaEsta };
}

/** Rótulo curto do recorte, para cabeçalhos e status. */
export function resumoRecorte(recorte: readonly ItemRecorte[]): string {
  const itens = recorte.filter((i) => i.tipo !== 'Coleção');
  if (!itens.length) return '';
  if (itens.length === 1) return `${itens[0].tipo.toLowerCase()} “${itens[0].nome}”`;
  return `${itens.length} itens selecionados`;
}

const TIPOS: readonly TipoRecorte[] = ['Documento', 'Pessoa', 'Autor', 'Orientador', 'Co-orientador', 'Palavra-chave', 'Macrotema', 'Coleção'];
/** Teto defensivo: o recorte volta do armazenamento do navegador a cada carga. */
const MAX_ITENS = 200;
const MAX_GRAFIAS = 50;

/** Aceita só o que está bem formado; valores gravados por outra versão não derrubam a sessão. */
export function validarRecorte(valor: unknown): ItemRecorte[] {
  if (!Array.isArray(valor)) return [];
  const saida: ItemRecorte[] = [];
  for (const bruto of valor.slice(0, MAX_ITENS)) {
    if (!bruto || typeof bruto !== 'object') continue;
    const { tipo, nome, grafias } = bruto as ItemRecorte;
    if (typeof nome !== 'string' || !nome.trim() || !TIPOS.includes(tipo)) continue;
    const validas = Array.isArray(grafias)
      ? [...new Set(grafias.filter((g): g is string => typeof g === 'string' && !!g.trim()))].slice(0, MAX_GRAFIAS)
      : undefined;
    saida.push(validas?.length ? { tipo, nome, grafias: validas } : { tipo, nome });
  }
  return saida;
}
