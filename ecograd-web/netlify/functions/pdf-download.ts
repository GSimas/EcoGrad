/**
 * Baixa o PDF de um trabalho do Repositório Institucional da UFSC como download (pedido do dono, 17/12/2026).
 *
 * O repositório serve os PDFs de até 8 MB para exibir, sem `Content-Disposition: attachment`, e não manda CORS:
 * daqui, o navegador não consegue baixá-los — o atributo `download` vale só para o mesmo domínio. Esta função busca
 * o arquivo no repositório e o repassa em fluxo, sem guardar nada, com o nome original e a ordem de baixar.
 *
 * Só aceita endereço de bitstream do repositório (`/bitstream/handle/N/N/arquivo` e, no máximo, `?sequence=N`):
 * não é um proxy aberto. O acesso continua sendo decidido lá — a função não tem login, então arquivo restrito ou
 * embargado volta como erro, e não como PDF. Resposta que não é PDF (a página de login, por exemplo) também.
 */

const HOST = 'repositorio.ufsc.br';
const CAMINHO = /^\/bitstream\/handle\/\d{1,12}\/\d{1,12}\/[^/]{1,400}$/;
/** O repositório demora em arquivo grande; acima disto, a pessoa ainda tem a "Nova aba". */
const TEMPO_LIMITE = 30_000;

/** O endereço do PDF no repositório, se for um que esta função aceita; senão `null`. */
export function pdfDoRepositorio(bruto: string | null): URL | null {
  if (!bruto || bruto.length > 1000) return null;
  let url: URL;
  try {
    url = new URL(bruto);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== HOST || url.port || url.username || url.password || url.hash) return null;
  if (!CAMINHO.test(url.pathname)) return null;
  const chaves = [...url.searchParams.keys()];
  if (chaves.some((k) => k !== 'sequence') || chaves.length > 1) return null;
  const sequencia = url.searchParams.get('sequence');
  if (sequencia !== null && !/^\d{1,6}$/.test(sequencia)) return null;
  return url;
}

/** O nome do arquivo para o `Content-Disposition`: o do endereço, com a extensão `.pdf` garantida. */
export function nomeDoArquivo(url: URL): string {
  let nome = url.pathname.split('/').pop() ?? '';
  try {
    nome = decodeURIComponent(nome);
  } catch { /* nome com escape inválido: fica como veio */ }
  nome = nome.replace(/[\u0000-\u001f\u007f"\\/]/g, '_').trim() || 'trabalho';
  return /\.pdf$/i.test(nome) ? nome : `${nome}.pdf`;
}

/** `attachment` com o nome em UTF-8 e uma versão ASCII para navegador antigo. */
export function disposicao(nome: string): string {
  const ascii = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`;
}

const texto = (mensagem: string, status: number) => new Response(mensagem, {
  status,
  headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
});

export default async (req: Request, _contexto?: unknown, buscar: typeof fetch = (u, i) => fetch(u, i)): Promise<Response> => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return texto('Use GET.', 405);
  const alvo = pdfDoRepositorio(new URL(req.url).searchParams.get('u'));
  if (!alvo) return texto('Endereço de PDF inválido: só arquivos do Repositório Institucional da UFSC.', 400);

  let resposta: Response;
  try {
    resposta = await buscar(alvo.toString(), { method: req.method, redirect: 'follow', signal: AbortSignal.timeout(TEMPO_LIMITE) });
  } catch (e) {
    console.error('[pdf-download] Falha ao buscar no repositório:', e);
    return texto('O repositório da UFSC não respondeu. Tente de novo, ou abra o PDF pela "Nova aba".', 504);
  }
  const tipo = resposta.headers.get('content-type') ?? '';
  const final = resposta.url ? new URL(resposta.url) : alvo;
  if (!resposta.ok || final.hostname !== HOST || !/^application\/(pdf|octet-stream)\b/i.test(tipo)) {
    await resposta.body?.cancel();
    const motivo = resposta.status === 401 || resposta.status === 403 || (resposta.ok && /html/i.test(tipo))
      ? 'O repositório não liberou este arquivo para download sem login (acesso restrito ou embargo).'
      : `O repositório da UFSC respondeu ${resposta.status} para este arquivo.`;
    return texto(`${motivo} Abra o PDF pela "Nova aba" para ver o que o repositório diz.`, resposta.ok ? 502 : resposta.status === 404 ? 404 : 502);
  }

  const cabecalhos = new Headers({
    'content-type': 'application/pdf',
    'content-disposition': disposicao(nomeDoArquivo(alvo)),
    // O arquivo é o mesmo para todos, mas o acesso é decidido no repositório: nada fica em cache compartilhado.
    'cache-control': 'private, max-age=3600',
    'x-content-type-options': 'nosniff',
  });
  const tamanho = resposta.headers.get('content-length');
  if (tamanho && /^\d+$/.test(tamanho)) cabecalhos.set('content-length', tamanho);
  return new Response(req.method === 'HEAD' ? null : resposta.body, { status: 200, headers: cabecalhos });
};
