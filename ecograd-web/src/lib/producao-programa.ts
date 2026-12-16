/**
 * Produção declarada à CAPES na página da coleção (ADR 007, etapa 4).
 *
 * A coleção chega ao programa pela **ligação pelas teses** (docs/VINCULOS-CAPES.md): as linhas que
 * quem conferiu marcou `aceitar` na planilha de `npm run capes:programas`, gravadas em
 * `src/data/programas-pelas-teses.json`. Não é o vínculo documentado da ficha e não traz nota.
 *
 * Um programa chega a 4 mil obras: `producao_do_programa` devolve os totais e uma página de 20 por vez,
 * já filtrada pelo tipo.
 */
import ligacoes from '../data/programas-pelas-teses.json';
import { chamarProducao, obraValida, TIPOS_OBRA, type Consulta, type ObraDaTese, type TipoObra } from './producao-tese';
import type { ConfigIndice } from './recorte-remoto';

export const POR_PAGINA = 20;

export interface LigacaoPelasTeses {
  colecao: string;
  codigo: string;
  nomeCapes: string | null;
  /** Teses da coleção ligadas a teses do catálogo da CAPES, e quantas há na coleção. */
  tesesLigadas: number;
  registros: number;
  anos: [number, number] | null;
}

export interface PaginaDoPrograma {
  nome: string | null;
  total: number;
  /** Quantas obras há com o filtro de tipo; sem filtro, igual a `total`. */
  filtradas: number;
  anos: [number, number] | null;
  porTipo: Array<readonly [TipoObra, number]>;
  obras: ObraDaTese[];
}

/** Um programa, as coleções que chegam a ele pelas teses e a evidência de cada uma. */
export interface ProgramaDasColecoes { codigo: string; nomeCapes: string | null; colecoes: LigacaoPelasTeses[] }

/** Os programas das coleções selecionadas: acervo antigo e novo do mesmo programa aparecem uma vez só. */
export function programasDasColecoes(colecoes: readonly string[], todas: readonly LigacaoPelasTeses[] = ligacoes as LigacaoPelasTeses[]): ProgramaDasColecoes[] {
  const porCodigo = new Map<string, ProgramaDasColecoes>();
  for (const l of todas.filter((x) => colecoes.includes(x.colecao))) {
    const p = porCodigo.get(l.codigo) ?? { codigo: l.codigo, nomeCapes: l.nomeCapes, colecoes: [] };
    p.colecoes.push(l);
    porCodigo.set(l.codigo, p);
  }
  return [...porCodigo.values()].sort((a, b) => (a.nomeCapes ?? a.codigo).localeCompare(b.nomeCapes ?? b.codigo));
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
