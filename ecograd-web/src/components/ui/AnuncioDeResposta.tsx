import { useEffect, useRef, useState } from 'react';
import { textoDoMarkdown } from '@/lib/texto-falado';

/**
 * Anuncia a leitores de tela a resposta do UFSCão quando ela termina de chegar,
 * uma vez e inteira.
 *
 * O texto em streaming não fica numa região viva: a cada trecho o conteúdo é
 * trocado, e o leitor releria o parágrafo inteiro — ou anunciaria pedaços de
 * palavra. Quem enxerga acompanha a escrita; quem ouve recebe a resposta pronta,
 * e continua podendo relê-la na conversa. Invisível e fora do fluxo (`sr-only`):
 * não ocupa espaço nem desloca nada na tela.
 */
export function AnuncioDeResposta({ total, ultima }: {
  /** Quantas respostas a conversa tem: o anúncio acontece quando cresce ou quando a última é refeita. */
  total: number;
  /** A resposta mais recente, em markdown. */
  ultima?: string;
}) {
  const [texto, setTexto] = useState('');
  const anterior = useRef({ total, ultima });
  useEffect(() => {
    const de = anterior.current;
    // Cresceu, ou a última resposta foi refeita no lugar.
    if (ultima && (total > de.total || (total === de.total && !!de.ultima && ultima !== de.ultima))) setTexto(`Resposta do UFSCão: ${textoDoMarkdown(ultima)}`);
    anterior.current = { total, ultima };
  }, [total, ultima]);
  return <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{texto}</div>;
}
