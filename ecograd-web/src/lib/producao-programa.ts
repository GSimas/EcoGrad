/**
 * Produção declarada à CAPES na página da coleção (ADR 007, etapa 4).
 *
 * A coleção chega ao programa pela **ligação pelas teses** (`programas-capes.ts`).
 *
 * Um programa chega a 4 mil obras: `producao_do_programa` devolve os totais e uma página de 20 por vez,
 * já filtrada pelo tipo.
 */
import { chamarProducao, obraValida, TIPOS_OBRA, type Consulta, type ObraDaTese, type TipoObra } from './producao-tese';
import type { ConfigIndice } from './recorte-remoto';

export { programasDasColecoes, type LigacaoPelasTeses, type ProgramaDasColecoes } from './programas-capes';

export const POR_PAGINA = 20;

export interface PaginaDoPrograma {
  nome: string | null;
  total: number;
  /** Quantas obras há com o filtro de tipo; sem filtro, igual a `total`. */
  filtradas: number;
  anos: [number, number] | null;
  porTipo: Array<readonly [TipoObra, number]>;
  obras: ObraDaTese[];
}

const inteiro = (v: unknown, minimo = 0): v is number => Number.isSafeInteger(v) && Number(v) >= minimo;

export function paginaValida(corpo: unknown): PaginaDoPrograma | null {
  const c = corpo as { nome?: unknown; total?: unknown; filtradas?: unknown; anos?: unknown; por_tipo?: unknown; obras?: unknown } | null;
  if (!c || !(c.nome === null || typeof c.nome === 'string') || !inteiro(c.total) || !inteiro(c.filtradas) || Number(c.filtradas) > Number(c.total)) return null;
  if (!Array.isArray(c.anos) || c.anos.length !== 2) return null;
  const anos = c.anos[0] === null && c.anos[1] === null ? null : inteiro(c.anos[0], 1900) && inteiro(c.anos[1], 1900) ? [c.anos[0], c.anos[1]] as [number, number] : undefined;
  if (anos === undefined || !c.por_tipo || typeof c.por_tipo !== 'object' || Array.isArray(c.por_tipo)) return null;
  const tipos = c.por_tipo as Record<string, unknown>;
  if (Object.entries(tipos).some(([t, n]) => !TIPOS_OBRA.includes(t as TipoObra) || !inteiro(n, 1))) return null;
  if (!Array.isArray(c.obras) || c.obras.length > POR_PAGINA || !c.obras.every(obraValida)) return null;
  const porTipo = TIPOS_OBRA.filter((t) => tipos[t]).map((t) => [t, Number(tipos[t])] as const);
  return { nome: c.nome, total: Number(c.total), filtradas: Number(c.filtradas), anos, porTipo, obras: c.obras };
}

/** Uma página da produção do programa. Nunca lança, a não ser que `signal` aborte. */
export function buscarPaginaDoPrograma(
  config: ConfigIndice, codigo: string, tipo: TipoObra | null, pagina: number, files: Record<string, string> | undefined, signal?: AbortSignal,
): Promise<Consulta<PaginaDoPrograma>> {
  return chamarProducao(config, 'producao_do_programa', { codigo, tipo, pagina }, files, paginaValida, signal);
}

/** Produção das pessoas do recorte: a mesma página, e os nomes do RI que a ponte das pessoas achou. */
export interface PaginaDasPessoas extends PaginaDoPrograma {
  pessoas: string[];
}

export function paginaDasPessoasValida(corpo: unknown): PaginaDasPessoas | null {
  const base = paginaValida(corpo);
  const pessoas = (corpo as { pessoas?: unknown } | null)?.pessoas;
  if (!base || !Array.isArray(pessoas) || !pessoas.every((p) => typeof p === 'string' && p.trim())) return null;
  return { ...base, pessoas: pessoas as string[] };
}

/** Até 50 nomes do RI, com as grafias fundidas: o banco não aceita mais. */
export const MAX_NOMES_PESSOAS = 50;

/** Uma página da produção em que alguma das pessoas é autora. Nunca lança, a não ser que `signal` aborte. */
export function buscarPaginaDasPessoas(
  config: ConfigIndice, nomes: readonly string[], tipo: TipoObra | null, pagina: number, files: Record<string, string> | undefined, signal?: AbortSignal,
): Promise<Consulta<PaginaDasPessoas>> {
  return chamarProducao(config, 'producao_das_pessoas', { nomes: nomes.slice(0, MAX_NOMES_PESSOAS), tipo, pagina }, files, paginaDasPessoasValida, signal);
}

/** Quantas páginas de `POR_PAGINA` cabem `filtradas` obras; ao menos uma. */
export const paginasDe = (filtradas: number) => Math.max(1, Math.ceil(filtradas / POR_PAGINA));

/** "Obras 21 a 40 de 3.645 · página 2 de 183": onde a lista está, para os olhos e para o leitor de tela. */
export function faixaDaPagina(pagina: number, filtradas: number): string {
  const n = (x: number) => x.toLocaleString('pt-BR');
  const primeira = pagina * POR_PAGINA + 1;
  const ultima = Math.min(filtradas, (pagina + 1) * POR_PAGINA);
  const obras = primeira === ultima ? `Obra ${n(primeira)}` : `Obras ${n(primeira)} a ${n(ultima)}`;
  return `${obras} de ${n(filtradas)} · página ${n(pagina + 1)} de ${n(paginasDe(filtradas))}`;
}
