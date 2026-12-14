/**
 * A cota da cortesia do UFSCão, guardada num Durable Object.
 *
 * Um objeto só ("cortesia") guarda todas as chaves: a contagem global e a de
 * cada IP (com hash e sal, ver netlify/functions/lib/cota-cortesia.ts). Um
 * Durable Object tem um único dono por vez, então a leitura e a gravação
 * enxergam sempre o último valor, como o `consistency: 'strong'` do Netlify Blobs.
 */
import { DurableObject } from 'cloudflare:workers';
import type { Cota } from '../netlify/functions/lib/cota-cortesia';

export class CotaCortesia extends DurableObject {
  async ler(chave: string): Promise<Cota | null> {
    return (await this.ctx.storage.get<Cota>(chave)) ?? null;
  }

  async gravar(chave: string, valor: Cota): Promise<void> {
    await this.ctx.storage.put(chave, valor);
  }
}
