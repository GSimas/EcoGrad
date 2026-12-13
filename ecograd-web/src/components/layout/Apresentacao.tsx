import { ArrowRight, CircleHelp } from 'lucide-react';
import { TutorialModal } from './TutorialModal';
import { AvisoIA } from './AvisoIA';
import { ConviteDoTour, type useTourGuiado } from './TourGuiado';
import { BuscaGlobal } from './BuscaGlobal';
import { useEcoGradStore } from '@/stores/useEcoGradStore';
import { navigatePage } from '@/services/navigation';
import { useAparencia } from '@/services/aparencia';

/**
 * `tour`: o do App, montado o tempo todo. A Home sai do trilho quando outra análise
 * é carregada (um passo do próprio tour), e um tour dela morreria junto.
 */
export function Apresentacao({ tour }: { tour: ReturnType<typeof useTourGuiado> }) {
  const logo = useAparencia((s) => s.estilo === 'cristal') ? '/ecograd-logo-cristal.svg' : '/ecograd-logo.svg';
  const carregada = useEcoGradStore((s) => s.dadosCarregados);
  const rota = useEcoGradStore((s) => s.rota);
  // Enquanto uma coleção é carregada, a tela inteira fica inerte: sair daqui no
  // meio do download deixaria o usuário numa página sem a base que ele pediu.
  const carregando = useEcoGradStore((s) => s.carregando);
  return (
    // Largura total e sem rolagem no desktop: a marca à esquerda e a busca à direita.
    // Empilhado, o conteúdo passa de 1100 px e não cabe numa tela de 768. No celular
    // continua empilhado. O Panorama UFSC fica no cabeçalho das outras abas.
    <div className="apresentacao flex w-full flex-1 flex-col px-4 pb-4 pt-6 sm:px-6 lg:px-8 lg:pt-4">
      <div className="mx-auto grid w-full max-w-6xl flex-1 content-center gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <header className="mt-6 flex flex-col items-center text-center lg:mt-0 lg:items-start lg:self-center lg:text-left">
          <img src={logo} alt="" aria-hidden="true" className="intro-logo h-16 w-16 border border-eco-border bg-eco-panel/60 object-contain p-1.5" />
          <p className="eco-sobretitulo mt-8 lg:mt-6">Ecologia do Conhecimento · UFSC</p>
          {/* Ajuda: botão redondo de vidro no alto, à direita do título. Absoluto, para o
              título continuar centrado no celular. */}
          <div className="relative mt-4">
            <h1 className="text-6xl leading-[.95] lg:text-7xl"><span className="intro-titulo">Eco<span className="eco-destaque eco-brilho">Grad</span></span></h1>
            <TutorialModal aoFazerTour={tour.comecar}>
              <button type="button" data-glass disabled={carregando} aria-label="Ajuda e tutorial" title="Ajuda e tutorial"
                className="absolute left-full top-0 ml-1 flex h-8 w-8 items-center justify-center rounded-full border border-eco-border text-slate-300 transition hover:text-eco-accent disabled:opacity-50">
                <CircleHelp size={16} aria-hidden />
              </button>
            </TutorialModal>
          </div>
        </header>

        <section aria-label="Começar" className="flex flex-col items-center text-center lg:self-center">
          {/* Só a busca: perguntar ao acervo é com o UFSCão, no botão flutuante. */}
          <div className="w-full"><BuscaGlobal /></div>
          {/* O convite some depois de aceito ou dispensado; volta em Configurações. */}
          <ConviteDoTour aoComecar={tour.comecar} />
          {carregada && <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <button type="button" className="btn btn-primary px-6 py-3 disabled:opacity-60" disabled={carregando} onClick={() => navigatePage(rota)}>Continuar análise atual <ArrowRight size={16} /></button>
          </div>}
        </section>

      </div>

      <footer className="mt-6 flex justify-center border-t border-eco-border pt-4">
        <AvisoIA className="flex items-center gap-1.5 text-center font-mono text-[.7rem] uppercase tracking-[.1em] text-eco-accent underline-offset-4 hover:underline" />
      </footer>
    </div>
  );
}
