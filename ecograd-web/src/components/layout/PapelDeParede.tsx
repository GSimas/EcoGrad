import type { CSSProperties } from 'react';

/** Deriva de uma peça: amplitude (x, y), períodos (sway, bob, em s) e giro (graus). */
const deriva = (x: number, y: number, sway: number, bob: number, turn = 0) =>
  ({ '--x': `${x}px`, '--y': `${y}px`, '--sway': `${sway}s`, '--bob': `${bob}s`, '--turn': `${turn}deg` }) as CSSProperties;

/**
 * Papel de parede do estilo Cristal: céu em degradê, uma vela clara, duas dobras,
 * quatro esferas e um anel, com as cores dos tokens `--glass-wall-*`. Sem forma
 * atrás não há vidro: brilho difuso parece igual com ou sem desfoque.
 *
 * Leva junto o filtro `#glass-ripple`, que o material usa no `backdrop-filter`
 * (só no Chromium, a partir de 768 px). É montado só no Cristal e some no alto
 * contraste e na impressão (src/estilos/cristal.css). `repouso`: a página escreve
 * direto no fundo, e o papel esmaece para `--glass-wall-rest`.
 *
 * As dobras e a vela passam 60 unidades de cada borda, para a deriva de até 50
 * nunca mostrar a ponta; vela e esferas ficam fora do miolo, onde está o título.
 * A esfera pequena do Lab (900, 225) caía sobre o sobretítulo da apresentação e
 * desceu para o canto esquerdo (170, 610).
 */
export function PapelDeParede({ repouso }: { repouso: boolean }) {
  return <div className="cristal-papel" aria-hidden="true" data-repouso={repouso || undefined}>
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <filter id="glass-ripple" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.006 0.011" numOctaves={2} seed={11} result="noise" />
        <feGaussianBlur in="noise" stdDeviation={3} result="soft" />
        <feDisplacementMap in="SourceGraphic" in2="soft" scale={70} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
    <svg className="wallpaper" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="glass-wall-sky" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--glass-wall-0)' }} /><stop offset="1" style={{ stopColor: 'var(--glass-wall-1)' }} />
        </linearGradient>
        <linearGradient id="glass-wall-sail" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: 'var(--glass-wall-1)' }} /><stop offset="0.5" style={{ stopColor: 'var(--glass-wall-hi)' }} />
          <stop offset="1" style={{ stopColor: 'var(--glass-wall-1)' }} />
        </linearGradient>
        <linearGradient id="glass-wall-fold" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--glass-wall-2)' }} /><stop offset="1" style={{ stopColor: 'var(--glass-wall-3)' }} />
        </linearGradient>
        <radialGradient id="glass-wall-ball" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="white" /><stop offset="0.35" style={{ stopColor: 'var(--glass-wall-hi)' }} />
          <stop offset="1" style={{ stopColor: 'var(--glass-wall-2)' }} />
        </radialGradient>
        <filter id="glass-wall-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={46} /></filter>
      </defs>
      <rect width="1600" height="900" fill="url(#glass-wall-sky)" />
      <ellipse cx="300" cy="150" rx="420" ry="170" className="wall-glow" filter="url(#glass-wall-soft)" />
      <g className="wall-drift" style={deriva(44, 18, 29, 19)}>
        <path d="M-60,430 C240,330 520,560 830,420 C1110,300 1330,190 1660,90 L1660,960 L-60,960 Z" className="wall-back" />
      </g>
      <g className="wall-drift" style={deriva(24, 14, 31, 23, 1)}>
        <path d="M420,960 C760,800 1100,520 1660,250 L1660,520 C1250,680 1000,850 800,960 Z" fill="url(#glass-wall-sail)" />
        <path d="M420,960 C760,800 1100,520 1660,250" className="wall-edge" />
      </g>
      <g className="wall-drift" style={deriva(-46, 16, 25, 17)}>
        <path d="M-60,640 C300,540 620,850 1000,720 C1300,620 1480,660 1660,580 L1660,960 L-60,960 Z" fill="url(#glass-wall-fold)" />
        <path d="M-60,640 C300,540 620,850 1000,720 C1300,620 1480,660 1660,580" className="wall-ridge" />
      </g>
      <circle cx="300" cy="290" r="110" fill="url(#glass-wall-ball)" className="wall-drift" style={deriva(26, 36, 17, 11)} />
      <circle cx="1345" cy="330" r="92" fill="url(#glass-wall-ball)" className="wall-drift" style={deriva(-22, 32, 19, 13)} />
      <circle cx="1090" cy="805" r="66" fill="url(#glass-wall-ball)" className="wall-drift" style={deriva(28, -26, 13, 9)} />
      <circle cx="170" cy="610" r="38" fill="url(#glass-wall-ball)" className="wall-drift" style={deriva(-30, 24, 15, 10)} />
      <g className="wall-drift" style={deriva(20, -20, 23, 29, 8)}>
        <circle cx="1230" cy="650" r="150" className="wall-ring" />
      </g>
    </svg>
  </div>;
}
