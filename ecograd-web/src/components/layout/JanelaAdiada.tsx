import { cloneElement, useState, type ButtonHTMLAttributes, type ReactElement, type ReactNode } from 'react';

/**
 * Janela cujo código só é baixado quando o botão dela é usado.
 *
 * Tutorial, Sobre, exportações e configurações iam inteiros no JavaScript inicial, embora
 * a maioria das visitas não abra nenhum. Até o primeiro uso, o que existe é só o botão;
 * passar o ponteiro ou o foco por ele já busca o pedaço, e o clique monta a janela aberta
 * (`abertaDeInicio`). Daí em diante ela fica montada e o botão é o gatilho dela, como antes.
 * Se a rede falhar, o botão volta ao estado inicial e o próximo clique tenta de novo.
 */
export function JanelaAdiada({ gatilho, carregar, children }: {
  gatilho: ReactElement<ButtonHTMLAttributes<HTMLButtonElement>>;
  carregar: () => Promise<unknown>;
  /** Recebe o botão e devolve a janela, já aberta, com ele como gatilho. */
  children: (gatilho: ReactNode) => ReactNode;
}) {
  const [estado, setEstado] = useState<'espera' | 'baixando' | 'pronta'>('espera');
  if (estado === 'pronta') return <>{children(gatilho)}</>;
  const aquecer = () => { void carregar().catch(() => { /* o clique tenta de novo */ }); };
  const abrir = () => {
    setEstado('baixando');
    carregar().then(() => setEstado('pronta'), () => setEstado('espera'));
  };
  return cloneElement(gatilho, { onPointerEnter: aquecer, onFocus: aquecer, onClick: abrir, 'aria-busy': estado === 'baixando' || undefined });
}
