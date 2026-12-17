import type { ConfigIA, EtapaIA } from '@/lib/provedores-ia';
import { conversarComIA } from './conversar-ia';

/**
 * Envia a síntese citada ao provedor do usuário (BYOK, decisão D10 do ADR 001):
 * a requisição sai do navegador direto para o provedor, como no UFSCão, e
 * não passa pelos servidores do Sabemos. `onTexto` recebe o texto acumulado.
 *
 * A exceção é a cortesia, que passa pela função do site com a chave do projeto;
 * `etapa` é o que ela confere para só aceitar prompts do UFSCão.
 */
export const escreverSintese = (config: ConfigIA, sistema: string, mensagem: string, onTexto: (acumulado: string) => void, signal: AbortSignal, etapa?: EtapaIA, onModelo?: (rotulo: string) => void): Promise<string> =>
  conversarComIA(config, sistema, [{ role: 'user', content: mensagem }], onTexto, signal, etapa, onModelo);
