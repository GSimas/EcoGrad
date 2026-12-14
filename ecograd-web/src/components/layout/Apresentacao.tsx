import { useRef, useState } from 'react';
import { ArrowRight, CircleHelp, RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { TutorialModal } from './TutorialModal';
import { Confirmacao } from './Janela';
import { AvisoIA } from './AvisoIA';
import { ConviteDoTour, type useTourGuiado } from './TourGuiado';
import { BuscaGlobal } from './BuscaGlobal';
import { useSabemosStore } from '@/stores/useSabemosStore';
import { navigatePage } from '@/services/navigation';
import { useAparencia } from '@/services/aparencia';

/**
 * `tour`: o do App, montado o tempo todo. A Home sai do trilho quando outra análise
 * é carregada (um passo do próprio tour), e um tour dela morreria junto.
 */
export function Apresentacao({ tour }: { tour: ReturnType<typeof useTourGuiado> }) {
  const logo = useAparencia((s) => s.estilo === 'cristal') ? '/sabemos-logo-cristal.svg' : '/sabemos-logo.svg';
  const carregada = useSabemosStore((s) => s.dadosCarregados);
  const rota = useSabemosStore((s) => s.rota);
  // Enquanto uma coleção é carregada, a tela inteira fica inerte: sair daqui no
  // meio do download deixaria o usuário numa página sem a base que ele pediu.
  const carregando = useSabemosStore((s) => s.carregando);
  const queryClient = useQueryClient();
  const [confirmarNova, setConfirmarNova] = useState(false);
  // Confirmada, o botão que abriu a janela some: sem isto o foco cairia num lugar qualquer.
  const reiniciada = useRef(false);
  const busca = useRef<HTMLDivElement>(null);
  // Muda a cada "Nova análise" para remontar a busca e esquecer o que estava escolhido nela.
  const [geracao, setGeracao] = useState(0);
  const novaAnalise = () => {
    // As sínteses da IA vão no checkpoint da sessão; sem isto voltariam depois de recarregar.
    queryClient.removeQueries({ queryKey: ['sintese'] });
    // Zera base, seleção, recorte, IA e conversa. Trocar a base e a seleção limpa as
    // atividades em segundo plano (`services/calculos`), e o checkpoint vazio é gravado.
    useSabemosStore.getState().novaConsulta();
    setGeracao((g) => g + 1);
    reiniciada.current = true;
  };
  return (
    // Largura total e sem rolagem no desktop: a marca à esquerda e a busca à direita.
    // Empilhado, o conteúdo passa de 1100 px e não cabe numa tela de 768. No celular
    // continua empilhado. O Panorama UFSC fica no cabeçalho das outras abas.
    <div className="apresentacao flex w-full flex-1 flex-col px-4 pb-4 pt-6 sm:px-6 lg:px-8 lg:pt-4">
      <div className="mx-auto grid w-full max-w-6xl flex-1 content-center gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <header className="mt-6 flex flex-col items-center text-center lg:mt-0 lg:items-start lg:self-center lg:text-left">
          <img src={logo} alt="" aria-hidden="true" className="intro-logo h-16 w-16 border border-eco-border bg-eco-panel/60 object-contain p-1.5" />
          {/* Ajuda: botão redondo de vidro no alto, à direita do título. Absoluto, para o
              título continuar centrado no celular. Lá o título cai para 1,25rem
              (`#conteudo-principal h1`, index.css), e o botão encolhe e centra com ele. */}
          <div className="relative mt-8 lg:mt-6">
            <h1 className="text-6xl leading-[.95] lg:text-7xl"><span className="intro-titulo">Sabe<span className="eco-destaque eco-brilho">mos</span></span></h1>
            <TutorialModal aoFazerTour={tour.comecar}>
              <button type="button" data-glass disabled={carregando} aria-label="Ajuda e tutorial" title="Ajuda e tutorial"
                className="absolute left-full top-0 ml-1 flex h-8 w-8 items-center justify-center rounded-full border border-eco-border text-slate-300 transition hover:text-eco-accent disabled:opacity-50 max-sm:top-1/2 max-sm:h-6 max-sm:w-6 max-sm:-translate-y-1/2">
                <CircleHelp size={16} aria-hidden className="max-sm:h-3.5 max-sm:w-3.5" />
              </button>
            </TutorialModal>
          </div>
          {/* Abaixo do título. No celular, sem o traço à esquerda, para o texto ficar centrado. */}
          <p className="eco-sobretitulo mt-4 max-sm:before:hidden">Ecologia do Conhecimento · UFSC</p>
        </header>

        <section aria-label="Começar" className="flex flex-col items-center text-center lg:self-center">
          {/* Só a busca: perguntar ao acervo é com o UFSCão, no botão flutuante. */}
          <div ref={busca} className="w-full"><BuscaGlobal key={geracao} /></div>
          {/* O convite some depois de aceito ou dispensado; volta em Configurações. */}
          <ConviteDoTour aoComecar={tour.comecar} />
          {carregada && <div className="mt-5 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <button type="button" className="btn px-6 py-3 disabled:opacity-60" disabled={carregando} onClick={() => setConfirmarNova(true)}
              aria-label="Nova análise: descarta as coleções e os resultados atuais"><RotateCcw size={16} aria-hidden /> Nova análise</button>
            <button type="button" className="btn btn-primary px-6 py-3 disabled:opacity-60" disabled={carregando} onClick={() => navigatePage(rota)}>Continuar análise atual <ArrowRight size={16} /></button>
          </div>}
          <Confirmacao aberta={confirmarNova} onOpenChange={setConfirmarNova} titulo="Começar uma nova análise?"
            descricao="As coleções carregadas, o recorte, os cálculos, as sínteses da IA e a conversa com o UFSCão serão descartados. Não dá para desfazer."
            rotulo="Descartar e recomeçar" onConfirmar={novaAnalise}
            onCloseAutoFocus={(e) => {
              if (!reiniciada.current) return;
              reiniciada.current = false;
              e.preventDefault();
              busca.current?.querySelector<HTMLInputElement>('input[role="combobox"]')?.focus();
            }} />
        </section>

      </div>

      <footer className="mt-6 flex justify-center border-t border-eco-border pt-4">
        <AvisoIA className="flex items-center gap-1.5 text-center font-mono text-[.7rem] uppercase tracking-[.1em] text-eco-accent underline-offset-4 hover:underline" />
      </footer>
    </div>
  );
}
