/**
 * Programas da CAPES ligados às coleções pelas teses (ADR 007, etapa 4; docs/VINCULOS-CAPES.md): as linhas que
 * quem conferiu marcou `aceitar` na planilha de `npm run capes:programas`, gravadas em
 * `src/data/programas-pelas-teses.json`. Não é o vínculo documentado da ficha e não traz nota.
 *
 * Módulo à parte de `producao-programa.ts` de propósito: o Dashboard só precisa disto para saber se mostra a
 * janela da produção; o código que consulta e mostra as obras é baixado quando a janela abre.
 */
import ligacoes from '../data/programas-pelas-teses.json';

export interface LigacaoPelasTeses {
  colecao: string;
  codigo: string;
  nomeCapes: string | null;
  /** Teses da coleção ligadas a teses do catálogo da CAPES, e quantas há na coleção. */
  tesesLigadas: number;
  registros: number;
  anos: [number, number] | null;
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
