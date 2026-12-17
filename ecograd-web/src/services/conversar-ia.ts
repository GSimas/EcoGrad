/**
 * Uma fala do modelo, do pedido ao texto completo: as duas conversas do UFSCão
 * passam por aqui. Sem tempo limite no navegador (quem espera pode interromper)
 * e, quando o provedor para no teto de saída dele, o pedido continua sozinho de
 * onde parou.
 *
 * Importa por caminho relativo: os testes compilam com um tsconfig próprio que
 * não resolve o atalho `@/`.
 */
import { ehCortesia, lerStreamChat, provedorPorId, requisicaoChat, RespostaCortada, rotuloDoModelo, type ConfigIA, type EtapaIA } from '../lib/provedores-ia';
import { partesDaResposta } from '../lib/ufscao-blocos';
import type { ChatMessage } from '../types';

/** Só contra saída descontrolada: são cerca de 250 mil tokens, umas 400 páginas. */
export const LIMITE_RESPOSTA = 1_000_000;
/** Continuações automáticas por resposta: cada uma é uma chamada a mais na conta de quem pergunta. */
const MAX_CONTINUACOES = 10;
const CONTINUAR = 'Sua resposta foi cortada pelo limite de tamanho do provedor. Continue exatamente do caractere em que parou, sem repetir nada, sem comentar o corte e sem reabrir bloco que já estava aberto.';

/** `onTexto` recebe o texto acumulado; `onModelo`, o rótulo de quem está escrevendo, assim que o provedor diz. */
export async function conversarComIA(config: ConfigIA, sistema: string, mensagens: readonly ChatMessage[], onTexto: (acumulado: string) => void, signal: AbortSignal, etapa?: EtapaIA, onModelo?: (rotulo: string) => void): Promise<string> {
  const provedor = provedorPorId(config.provedor);
  let acumulado = '';
  onModelo?.(rotuloDoModelo(config));
  for (let rodada = 0; ; rodada++) {
    const antes = acumulado.length;
    const envio = rodada ? [...mensagens, { role: 'assistant' as const, content: acumulado }, { role: 'user' as const, content: CONTINUAR }] : mensagens;
    const { url, init } = requisicaoChat(config, sistema, envio, etapa);
    if (new TextEncoder().encode(String(init.body)).length > 1_500_000) throw new Error('Contexto excede 1,5 MB. Reduza a seleção de coleções antes de consultar.');
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal });
    } catch (e) {
      if (signal.aborted) throw e;
      throw new Error(`Não foi possível conectar a ${provedor.nome}. Verifique a URL, a rede ou se o provedor aceita chamadas diretas do navegador (CORS).`);
    }
    if (!response.ok || !response.body) {
      const corpo = await response.json().catch(() => null);
      const detalhe = Array.isArray(corpo) ? corpo[0] : corpo;
      // A cortesia devolve `{error: "texto"}`, e a frase dela já é a que o usuário
      // precisa ler ("suas 10 perguntas acabaram"): não vale embrulhar em jargão.
      if (typeof detalhe?.error === 'string') throw new Error(detalhe.error);
      throw new Error(`${provedor.nome}: ${detalhe?.error?.message || `resposta indisponível (HTTP ${response.status})`}`);
    }
    try {
      await lerStreamChat(response.body, provedor.formato, (texto) => {
        acumulado += texto;
        onTexto(acumulado);
        if (acumulado.length > LIMITE_RESPOSTA) throw new Error('A resposta passou de 1 milhão de caracteres e foi interrompida.');
      }, signal, (real) => onModelo?.(rotuloDoModelo(config, real)));
      break;
    } catch (e) {
      if (!(e instanceof RespostaCortada) || !acumulado.trim()) throw e;
      // Na cortesia, continuar gastaria outra das perguntas contadas: a resposta fica como está, e diz isso.
      if (!ehCortesia(config) && rodada < MAX_CONTINUACOES && acumulado.length > antes) continue;
      if (partesDaResposta(acumulado).at(-1)?.aberta) acumulado += '\n```';
      acumulado += `\n\n*A resposta parou aqui, no limite de tamanho ${ehCortesia(config) ? 'da cortesia. Com a sua chave de API, ela continua até o fim.' : 'do provedor. Peça para continuar.'}*`;
      onTexto(acumulado);
      break;
    }
  }
  if (!acumulado.trim()) throw new Error('A IA encerrou sem retornar texto.');
  return acumulado;
}
