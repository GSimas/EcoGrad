/**
 * Barras de rolagem discretas: somem sozinhas e voltam enquanto o elemento rola
 * ou quando o ponteiro chega perto da borda onde a barra fica. Este módulo só
 * marca o elemento (`data-barra="visivel"` / `"oculta"`); o desenho e o
 * esmaecimento ficam em `src/estilos/barras.css`.
 */
const ESPERA_MS = 1200; // quanto a barra fica depois de parar de rolar ou de o ponteiro se afastar
const PERTO_PX = 40; // distância da borda que conta como "mouse próximo"

const temporizadores = new WeakMap<Element, number>();
let perto: Element | null = null;

function mostrar(el: Element) {
  window.clearTimeout(temporizadores.get(el));
  if (el.getAttribute('data-barra') !== 'visivel') el.setAttribute('data-barra', 'visivel');
}

function esconderDepois(el: Element) {
  window.clearTimeout(temporizadores.get(el));
  temporizadores.set(el, window.setTimeout(() => { if (el !== perto) el.setAttribute('data-barra', 'oculta'); }, ESPERA_MS));
}

function aoRolar(e: Event) {
  const el = e.target === document ? document.documentElement : e.target;
  if (!(el instanceof Element)) return;
  mostrar(el);
  esconderDepois(el);
}

/** O elemento que rola e cuja barra está a até `PERTO_PX` do ponteiro, ou nenhum. */
function rolavelPerto(alvo: EventTarget | null, x: number, y: number): Element | null {
  for (let el = alvo instanceof Element ? alvo : null; el && el !== document.documentElement; el = el.parentElement) {
    const vertical = el.scrollHeight > el.clientHeight;
    const horizontal = el.scrollWidth > el.clientWidth;
    if (!vertical && !horizontal) continue;
    const estilo = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (vertical && /auto|scroll/.test(estilo.overflowY) && x >= r.right - PERTO_PX && x <= r.right) return el;
    if (horizontal && /auto|scroll/.test(estilo.overflowX) && y >= r.bottom - PERTO_PX && y <= r.bottom) return el;
  }
  const raiz = document.documentElement;
  return raiz.scrollHeight > innerHeight && x >= innerWidth - PERTO_PX ? raiz : null;
}

let quadro = 0;
function aoMover(e: PointerEvent) {
  if (quadro) return;
  quadro = requestAnimationFrame(() => {
    quadro = 0;
    trocarPerto(rolavelPerto(e.target, e.clientX, e.clientY));
  });
}

function trocarPerto(el: Element | null) {
  if (el === perto) return;
  const antes = perto;
  perto = el;
  if (antes) esconderDepois(antes);
  if (el) mostrar(el);
}

export function instalarBarrasDeRolagem() {
  document.addEventListener('scroll', aoRolar, { capture: true, passive: true });
  document.addEventListener('pointermove', aoMover, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => trocarPerto(null));
}
