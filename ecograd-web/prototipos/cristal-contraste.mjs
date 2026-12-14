// Contraste das três receitas do Cristal, composto como o navegador compõe:
// tom do papel de parede → (véu de --bg) → saturate → brightness → tinta do vidro
// por cima → (cartão por cima). O desfoque é ignorado: num trecho liso do papel
// ele não muda a cor, e é aí que mora o pior caso. Filtros em sRGB, como o Chrome
// aplica as funções de `filter`/`backdrop-filter`.
// Usado pelo protótipo (cristal.html) e por `node prototipos/cristal-contraste.mjs`.

export const TEMAS = {
  escuro: {
    bg: '#0d1329', text: '#e6ebfd', soft: '#b7c2e6', faint: '#b7c2e6', accent: '#a9bdff',
    parede: { 'wall-0': '#5a2be6', 'wall-1': '#2a5cff', 'wall-2': '#0a1e9e', 'wall-3': '#040a3c' },
    realces: { 'wall-hi': '#a6e4ff', branco: '#ffffff' },
    scrim: 0.55, card: 0.06, denso: { tint: '#0a1240', a: 0.46 },
  },
  claro: {
    bg: '#f6f7fb', text: '#0b2574', soft: '#40558f', faint: '#40558f', accent: '#2342b8',
    parede: { 'wall-0': '#dbe7ff', 'wall-1': '#b4ccff', 'wall-2': '#9dbcff', 'wall-3': '#8fb2ff', 'wall-hi': '#ffffff' },
    realces: { branco: '#ffffff' },
    scrim: 0.15, card: 0.30, denso: { tint: '#ffffff', a: 0.62 },
  },
};

// Tinta do texto dentro do vidro do Fumê: sempre a clara, nos dois temas.
const TINTA_CLARA = { text: '#e6ebfd', soft: '#b7c2e6', faint: '#b7c2e6', accent: '#a9bdff' };

export const RECEITAS = {
  A: {
    nome: 'Fosco',
    escuro: { sat: 1.8, bri: 0.75, tint: '#101846', a: 0.34 },
    claro: { sat: 1.8, bri: 1, tint: '#ffffff', a: 0.55 },
  },
  B: {
    nome: 'Cristalino',
    escuro: { sat: 1.6, bri: 0.84, tint: '#ffffff', a: 0.05 },
    claro: { sat: 1.6, bri: 1.06, tint: '#ffffff', a: 0.14 },
    denso: true,
  },
  C: {
    nome: 'Fumê azul',
    escuro: { sat: 1.6, bri: 0.86, tint: '#0a1268', a: 0.36 },
    claro: { sat: 1.6, bri: 0.8, tint: '#0e289c', a: 0.48 },
    tinta: TINTA_CLARA,
  },
};

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const clamp = (v) => Math.min(255, Math.max(0, v));
const mix = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t); // t = peso de b
function saturar([r, g, b], s) {
  return [
    (0.213 + 0.787 * s) * r + (0.715 - 0.715 * s) * g + (0.072 - 0.072 * s) * b,
    (0.213 - 0.213 * s) * r + (0.715 + 0.285 * s) * g + (0.072 - 0.072 * s) * b,
    (0.213 - 0.213 * s) * r + (0.715 - 0.715 * s) * g + (0.072 + 0.928 * s) * b,
  ].map(clamp);
}
const lum = (c) => {
  const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** Cor final do vidro sobre um tom do papel. */
function vidro(tom, t, m, { veu = false } = {}) {
  let c = rgb(tom);
  if (veu) c = mix(c, rgb(t.bg), t.scrim);
  c = saturar(c, m.sat).map((v) => clamp(v * m.bri));
  return mix(c, rgb(m.tint), m.a);
}

/**
 * Mede uma receita num tema. Para cada superfície devolve, por tinta de texto,
 * o pior contraste e o tom do papel onde ele acontece.
 */
export function medir(id, tema) {
  const R = RECEITAS[id], t = TEMAS[tema], m = R[tema];
  const tinta = R.tinta ?? t;
  const grupos = { base: t.parede, realces: t.realces };
  const sup = {
    'início · vidro': (tom) => vidro(tom, t, m),
    'janela · vidro': (tom) => vidro(tom, t, m, { veu: true }),
    'janela · cartão': (tom) => mix(vidro(tom, t, m, { veu: true }), [255, 255, 255], t.card),
  };
  if (R.denso) {
    // Vidro denso (menu, barra de título): sem brightness, desfoque de 24 px.
    const d = { sat: 1.6, bri: 1, tint: t.denso.tint, a: t.denso.a };
    sup['menu denso'] = (tom) => mix(saturar(rgb(tom), 1.6), rgb(d.tint), d.a);
    sup['barra de título'] = (tom) => mix(saturar(vidro(tom, t, m, { veu: true }), 1.6), rgb(d.tint), d.a);
  }
  const out = {};
  for (const [nome, f] of Object.entries(sup)) {
    out[nome] = {};
    for (const [g, tons] of Object.entries(grupos)) {
      out[nome][g] = {};
      for (const ink of ['text', 'soft', 'faint', 'accent']) {
        let pior = { v: Infinity, tom: '' };
        for (const [tn, hex] of Object.entries(tons)) {
          const v = contraste(rgb(tinta[ink]), f(hex));
          if (v < pior.v) pior = { v, tom: tn };
        }
        out[nome][g][ink] = pior;
      }
    }
  }
  // Texto principal sobre o ponto mais claro, sem véu (o que a escolha pede).
  out.pontoClaro = Object.fromEntries(Object.entries(t.realces).map(([tn, hex]) => [tn, contraste(rgb(tinta.text), vidro(hex, t, m))]));
  // Texto direto sobre o papel (o título da página inicial), por tom.
  out.diretoNoPapel = Math.min(...Object.values(t.parede).map((h) => contraste(rgb(t.text), rgb(h))));
  return out;
}

const f2 = (v) => v.toFixed(2).replace('.', ',');
if (typeof process !== 'undefined' && import.meta.url === `file://${process.argv[1]}`) {
  for (const id of Object.keys(RECEITAS)) for (const tema of Object.keys(TEMAS)) {
    const r = medir(id, tema);
    console.log(`\n${id} · ${RECEITAS[id].nome} · ${tema}`);
    console.log('  texto principal no ponto mais claro:', Object.entries(r.pontoClaro).map(([k, v]) => `${k} ${f2(v)}:1`).join(' · '));
    for (const [s, gs] of Object.entries(r)) {
      if (s === 'pontoClaro' || s === 'diretoNoPapel') continue;
      for (const [g, inks] of Object.entries(gs)) console.log(`  ${(s + ' · ' + g).padEnd(26)}`, Object.entries(inks).map(([k, p]) => `${k} ${f2(p.v)} (${p.tom})`).join(' | '));
    }
  }
  for (const tema of Object.keys(TEMAS)) console.log(`\ntexto direto no papel (tons de base), ${tema}: pior ${f2(medir('B', tema).diretoNoPapel)}:1`);
}
