/**
 * Regras comuns aos gestos de deslizar com o dedo: o das páginas do app
 * (`useGestoDoTrilho`) e o das abas (`Tabs`). Os dois ouvem o mesmo toque, porque
 * as abas moram dentro das páginas; o registro abaixo decide quem fica com ele.
 */

/** Distância até decidir se o dedo vai de lado (gesto) ou de pé (rolagem). */
export const DECISAO_PX = 10;
/**
 * Troca quem passa desta fração da largura, ou solta com esta velocidade (px/ms). Os mesmos
 * números para páginas e abas: com limites diferentes (0,25 e 0,5 nas páginas), o mesmo
 * gesto trocava de aba e não trocava de página.
 */
export const FRACAO = 0.2;
export const VELOCIDADE = 0.45;

/** Onde o gesto não começa: quem já arrasta ou rola de lado por conta própria. */
export const SEM_GESTO = '[data-sem-gesto], canvas, input, textarea, select, [role="slider"], [contenteditable="true"]';

/**
 * Velocidade do dedo na hora de soltar (px/ms), pelos últimos 100 ms e não pelo gesto
 * inteiro: quem começa devagar e solta num lance rápido quer trocar, e a média do gesto
 * todo saía baixa demais.
 */
export class Lance {
  private pontos: { x: number; t: number }[] = [];
  marcar(x: number, t: number) {
    this.pontos.push({ x, t });
    while (this.pontos.length > 2 && t - this.pontos[0].t > 100) this.pontos.shift();
  }
  velocidade(x: number, t: number) {
    const p = this.pontos[0];
    return p ? Math.abs(x - p.x) / Math.max(1, t - p.t) : 0;
  }
}

/** Algum elemento entre o alvo e o limite rola de lado: o dedo é dele. */
export function rolaDeLado(alvo: Element, limite: Element) {
  for (let el: Element | null = alvo; el && el !== limite; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/**
 * Para que lados as abas sob o dedo têm vizinha, por toque (`pointerId`). O grupo de
 * abas mais interno ouve o toque primeiro (o evento sobe do alvo) e se registra; os de
 * fora somam os seus lados e cedem ao de dentro; as páginas cedem a todos. Assim, na
 * primeira aba, deslizar para a direita ainda volta de página.
 */
export interface LadosDasAbas { anterior: boolean; proxima: boolean }
export const abasNoToque = new Map<number, LadosDasAbas>();

/** Se o deslize `dx` (negativo: para a esquerda, rumo à próxima) é de alguém registrado. */
export function abasFicamCom(lados: LadosDasAbas | undefined, dx: number) {
  return !!lados && (dx < 0 ? lados.proxima : lados.anterior);
}
