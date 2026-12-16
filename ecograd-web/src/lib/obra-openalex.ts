/**
 * O que o OpenAlex sabe de uma obra declarada à CAPES (ADR 007, etapa 5): citações, acesso aberto, DOI e resumo.
 *
 * É complemento. O bloco chega junto da obra (`producao_openalex`, em indice/producao.sql) e pode não vir:
 * banco de antes da etapa 5, par não achado ou forma inesperada dão `null`, e a obra aparece como foi
 * declarada. O resumo não é guardado no índice; a página o pede ao OpenAlex quando alguém clica.
 */
export interface OpenAlexDaObra {
  id: string;
  /** Como a obra foi achada: pelo DOI declarado ou pelo título, com os autores conferidos. */
  via: 'doi' | 'titulo';
  doi: string | null;
  citacoes: number;
  acesso: string | null;
  url: string | null;
  resumo: boolean;
  retratado: boolean;
  /** Dia da coleta, AAAA-MM-DD: as citações são as desse dia. */
  em: string;
}

const textoOuNulo = (v: unknown) => v === null || typeof v === 'string';

/** O bloco `openalex` da obra, ou `null` se não veio ou não tem a forma esperada. */
export function openAlexDaObra(obra: object): OpenAlexDaObra | null {
  const x = (obra as { openalex?: Partial<OpenAlexDaObra> | null }).openalex;
  if (!x || typeof x.id !== 'string' || !/^W\d+$/.test(x.id) || (x.via !== 'doi' && x.via !== 'titulo')
    || !Number.isSafeInteger(x.citacoes) || Number(x.citacoes) < 0 || !textoOuNulo(x.doi) || !textoOuNulo(x.acesso)
    || !textoOuNulo(x.url) || (x.url && !/^https?:\/\//i.test(x.url)) || typeof x.resumo !== 'boolean'
    || typeof x.retratado !== 'boolean' || typeof x.em !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x.em)) return null;
  return x as OpenAlexDaObra;
}

/** "Segundo o OpenAlex, em 16/12/2026: 12 citações; em acesso aberto. Obra achada pelo título e pelos autores." */
export function descreverOpenAlex(x: OpenAlexDaObra): string {
  const citacoes = x.citacoes === 0 ? 'nenhuma citação' : x.citacoes === 1 ? '1 citação' : `${x.citacoes.toLocaleString('pt-BR')} citações`;
  const acesso = x.acesso === null ? '' : x.acesso === 'closed' ? '; sem versão em acesso aberto conhecida' : '; em acesso aberto';
  return `Segundo o OpenAlex, em ${x.em.split('-').reverse().join('/')}: ${citacoes}${acesso}.${x.via === 'titulo' ? ' Obra achada pelo título e pelos autores.' : ''}`;
}

/** O texto do índice invertido do OpenAlex (`{ palavra: [posições] }`). */
export function textoDoResumo(indice: unknown): string {
  const palavras: string[] = [];
  for (const [palavra, posicoes] of Object.entries((indice ?? {}) as Record<string, unknown>)) {
    if (Array.isArray(posicoes)) for (const p of posicoes) if (Number.isSafeInteger(p) && p >= 0) palavras[p] = palavra;
  }
  return palavras.filter(Boolean).join(' ');
}

/** O resumo, direto do OpenAlex: um trabalho por vez é grátis e não pede chave. Lança se não vier. */
export async function buscarResumo(id: string, signal?: AbortSignal): Promise<string> {
  const tempo = AbortSignal.timeout(10_000);
  const r = await fetch(`https://api.openalex.org/works/${id}?select=abstract_inverted_index`, {
    signal: signal ? AbortSignal.any([signal, tempo]) : tempo, referrerPolicy: 'no-referrer',
  });
  if (!r.ok) throw new Error(`o OpenAlex respondeu ${r.status}`);
  const texto = textoDoResumo((await r.json() as { abstract_inverted_index?: unknown }).abstract_inverted_index);
  if (!texto) throw new Error('o OpenAlex não tem mais o resumo');
  return texto;
}
