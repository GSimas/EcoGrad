import { HABILIDADES, type Habilidade } from '@/lib/ufscao-habilidades';

/** Fila de habilidades acima do campo: o clique põe o pedido no campo, e a pessoa completa ou envia. */
export function Habilidades({ pedido, aoEscolher, disabled }: {
  pedido: 'noRecorte' | 'noAcervo';
  aoEscolher: (texto: string) => void;
  disabled?: boolean;
}) {
  return <ul className="eco-habilidades flex gap-2 overflow-x-auto pb-1" aria-label="Habilidades do UFSCão">
    {HABILIDADES.map((h: Habilidade) => <li key={h.id} className="shrink-0">
      <button type="button" className="btn-chip" disabled={disabled} title={h[pedido]} onClick={() => aoEscolher(h[pedido])}>{h.nome}</button>
    </li>)}
  </ul>;
}
