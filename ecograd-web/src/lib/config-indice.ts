/**
 * Endereço e chave pública do índice, lidos uma vez do ambiente de build.
 * Módulo mínimo de propósito: a página o importa para configurar o worker de
 * ingestão sem trazer junto o cliente da conversa (`indice-remoto.ts`).
 */
import type { ConfigIndice } from './recorte-remoto';

export const URL_INDICE = String(import.meta.env.VITE_INDICE_URL ?? '').replace(/\/+$/, '');
export const CHAVE_INDICE = String(import.meta.env.VITE_INDICE_CHAVE ?? '');

export const indiceConfigurado = () => Boolean(URL_INDICE && CHAVE_INDICE);

/**
 * Configuração do recorte servido pelo índice (ADR 005), para o worker de
 * ingestão, que não lê `import.meta.env`. Desligado por padrão: só com
 * `VITE_RECORTE_REMOTO=1` e o índice configurado. Desligado, o carregamento é
 * o de sempre, pelas coleções.
 */
export const configRecorteRemoto = (): ConfigIndice | undefined =>
  import.meta.env.VITE_RECORTE_REMOTO === '1' && indiceConfigurado() ? { url: URL_INDICE, chave: CHAVE_INDICE } : undefined;

/**
 * Configuração da busca servida pelo índice (ADR 006), para o worker de busca.
 * Desligada por padrão: só com `VITE_BUSCA_REMOTA=1`. Desligada, a busca espera
 * o catálogo, como sempre.
 */
export const configBuscaRemota = (): ConfigIndice | undefined =>
  import.meta.env.VITE_BUSCA_REMOTA === '1' && indiceConfigurado() ? { url: URL_INDICE, chave: CHAVE_INDICE } : undefined;
