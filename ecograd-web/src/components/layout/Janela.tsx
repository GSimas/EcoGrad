import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X, type LucideIcon } from 'lucide-react';
import { useAbaAtiva } from './TrilhoDeAbas';
import { CabecalhoDaJanela } from '@/components/ui/contexto-janela';

/**
 * Confirmação de ação destrutiva na estética do Sabemos.
 *
 * Existe para que nenhuma decisão do app dependa de `window.confirm`: o diálogo
 * nativo ignora o tema, a tipografia e o foco da aplicação, muda de aparência a
 * cada navegador e, em alguns, chega a travar a aba enquanto está aberto.
 */
export function Confirmacao({ aberta, onOpenChange, titulo, descricao, rotulo = 'Confirmar', onConfirmar, onCloseAutoFocus, children }: {
  aberta: boolean; onOpenChange: (value: boolean) => void;
  titulo: string; descricao: string;
  /** Texto do botão que executa a ação; diga o que ela faz, não “OK”. */
  rotulo?: string;
  onConfirmar: () => void;
  /** Para onde vai o foco ao fechar, quando a ação some com o botão que abriu a confirmação. */
  onCloseAutoFocus?: (e: Event) => void;
  children?: ReactNode;
}) {
  return <Janela aberta={aberta} onOpenChange={onOpenChange} titulo={titulo} descricao={descricao} onCloseAutoFocus={onCloseAutoFocus}>
    <div className="space-y-4">
      {children}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn" onClick={() => onOpenChange(false)}>Cancelar</button>
        <button type="button" className="btn btn-primary" onClick={() => { onOpenChange(false); onConfirmar(); }}>{rotulo}</button>
      </div>
    </div>
  </Janela>;
}

export function Janela({ titulo, destaque, descricao, children, trigger, aberta, onOpenChange, larga = false, onCloseAutoFocus, abertaDeInicio = false }: {
  titulo: string; /** O item a que a janela se refere, em itálico depois do título. */ destaque?: string; descricao?: string; children: ReactNode; trigger?: ReactNode;
  aberta?: boolean; onOpenChange?: (value: boolean) => void; larga?: boolean; onCloseAutoFocus?: (e: Event) => void;
  /** Monta já aberta: a janela baixada no primeiro clique (`JanelaAdiada`). */ abertaDeInicio?: boolean;
}) {
  // Sempre controlada por dentro, para fechar quando a aba em que mora sai da tela:
  // a aba continua montada no trilho, e a janela ficaria por cima da aba nova.
  const [interna, setInterna] = useState(abertaDeInicio);
  const aberto = aberta ?? interna;
  const mudar = (valor: boolean) => { if (aberta === undefined) setInterna(valor); onOpenChange?.(valor); };
  const abaAtiva = useAbaAtiva();
  const [acoes, setAcoes] = useState<HTMLDivElement | null>(null);
  const fechar = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!abaAtiva && aberto) mudar(false); }, [abaAtiva]);
  return <Dialog.Root open={aberto} onOpenChange={mudar}>
    {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
    <Dialog.Portal>
      <Dialog.Overlay data-veu={larga ? 'janela' : 'dialogo'} className="eco-dialog-overlay fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" />
      {/* Sem descrição, `aria-describedby` indefinido diz ao Radix que a ausência é proposital. */}
      {/* Cristal: a larga é vidro de janela, a pequena é diálogo (vidro denso); o vidro vai na camada ::before. */}
      {/* O foco inicial fica no "X", como antes: na dica "i" do cabeçalho ele abriria o balão. */}
      <Dialog.Content onOpenAutoFocus={(e) => { e.preventDefault(); fechar.current?.focus(); }} onCloseAutoFocus={onCloseAutoFocus} aria-modal="true" data-glass={larga ? 'janela' : 'denso'} data-app-window {...(descricao ? {} : { 'aria-describedby': undefined })} className={`eco-dialog-content fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[calc(100%-1rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-eco-border bg-eco-bg shadow-xl ${larga ? 'h-[92dvh] max-w-6xl' : 'max-w-lg'}`}>
        <header data-glass className="flex shrink-0 items-start gap-3 border-b border-eco-border p-4">
          <div className="min-w-0 flex-1">
            <Dialog.Title className="text-lg font-semibold text-slate-100">{titulo}{destaque && <> <em>{destaque}</em></>}</Dialog.Title>
            {descricao && <Dialog.Description className="mt-1 text-sm text-slate-400">{descricao}</Dialog.Description>}
          </div>
          {/* Ações do bloco (a dica "i" de `CabecalhoBloco`) entram aqui por portal, ao lado do "X". */}
          <div ref={setAcoes} className="flex shrink-0 items-center gap-2 empty:hidden" />
          <Dialog.Close ref={fechar} className="btn h-11 w-11 shrink-0 px-0" aria-label={`Fechar ${titulo}${destaque ? ` ${destaque}` : ''}`}><X size={20} /></Dialog.Close>
        </header>
        {/* Larga com altura fixa e rolagem com a calha reservada: trocar de aba não mexe no tamanho da janela. */}
        <div data-sobre-vidro className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 [scrollbar-gutter:stable] sm:p-5"><CabecalhoDaJanela.Provider value={acoes}>{children}</CabecalhoDaJanela.Provider></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

/**
 * Título de seção das janelas de texto (Sobre, uso de IA): o ícone dá a cada
 * bloco um marco visual para quem percorre a janela sem ler tudo.
 */
export function TituloSecao({ icone: Icone, children }: { icone: LucideIcon; children: ReactNode }) {
  return <h3 className="flex items-center gap-2 text-base font-semibold text-slate-100">
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-eco-accent/15 text-eco-accent"><Icone size={15} aria-hidden /></span>
    {children}
  </h3>;
}
