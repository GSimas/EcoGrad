import { useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Logotipos da UFSC e do EGC (Home, opção B; cabeçalho, opção 3).
 *
 * Os arquivos ficam em `public/logos/`: `ufsc-brasao` (só o brasão) e `egc` (o logotipo
 * com o nome), em .svg ou .png. Enquanto não existirem, nada quebra: o brasão some e o
 * EGC vira texto. Assim o leiaute já vale antes de os arquivos chegarem.
 */
const FONTES = {
  ufsc: ['/logos/ufsc-brasao.svg', '/logos/ufsc-brasao.png'],
  egc: ['/logos/egc.svg', '/logos/egc.png'],
} as const;

/**
 * Tenta cada arquivo na ordem; sem nenhum, mostra a reserva (ou nada). `reflexo`: no
 * passar do mouse, uma faixa clara atravessa o logo, como no "mos" do título; a faixa é
 * recortada pelo próprio desenho (máscara com a mesma imagem), e não pela caixa.
 */
function Logo({ fontes, alt, className, reserva = null, reflexo = false }: { fontes: readonly string[]; alt: string; className?: string; reserva?: ReactNode; reflexo?: boolean }) {
  const [i, setI] = useState(0);
  if (i >= fontes.length) return <>{reserva}</>;
  const img = <img src={fontes[i]} alt={alt} className={className} decoding="async" onError={() => setI((n) => n + 1)} />;
  return reflexo ? <span className="eco-logo-reflexo" style={{ '--logo': `url("${fontes[i]}")` } as CSSProperties}>{img}</span> : img;
}

const UFSC = 'Universidade Federal de Santa Catarina';
const EGC = 'Programa de Pós-Graduação em Engenharia, Gestão e Mídia do Conhecimento';

export function BrasaoUfsc({ className }: { className?: string }) {
  // Decorativo: o "UFSC" vem sempre escrito ao lado.
  return <Logo fontes={FONTES.ufsc} alt="" className={cn('shrink-0 object-contain', className)} />;
}

/** Home: a assinatura institucional logo abaixo do título (opção B). */
export function AssinaturaInstitucional({ className }: { className?: string }) {
  return <p className={cn('eco-assinatura', className)}>
    {/* Só o brasão, sem o "UFSC" escrito (2026-12-17): o nome fica no texto alternativo,
        e volta escrito apenas se a imagem faltar. */}
    {/* Cada logo leva ao site da instituição, em nova aba. O nome do link vem do texto
        alternativo da imagem (ou do texto de reserva) mais o aviso da nova aba. */}
    <a href="https://ufsc.br/" target="_blank" rel="noopener noreferrer" title={`${UFSC} (abre em nova aba)`} className="eco-assinatura-item eco-assinatura-link">
      <Logo reflexo fontes={FONTES.ufsc} alt={`UFSC · ${UFSC}`} className="h-12 w-auto shrink-0 object-contain"
        reserva={<abbr title={UFSC} className="no-underline">UFSC</abbr>} />
      <span className="sr-only"> (abre em nova aba)</span>
    </a>
    <span aria-hidden className="eco-assinatura-divisor" />
    <a href="https://ppgegc.paginas.ufsc.br/" target="_blank" rel="noopener noreferrer" title={`${EGC} (abre em nova aba)`} className="eco-assinatura-item eco-assinatura-link">
      <Logo reflexo fontes={FONTES.egc} alt={`EGC · ${EGC}`} className="h-7 w-auto object-contain"
        reserva={<abbr title={EGC} className="no-underline">EGC</abbr>} />
      <span className="sr-only"> (abre em nova aba)</span>
    </a>
  </p>;
}
