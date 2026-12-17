import { useRef, useState } from 'react';
import { ArrowRight, CircleHelp, RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { JanelaAdiada } from './JanelaAdiada';
import { preguicoso } from '@/lib/preguicoso';
import { Confirmacao } from './Janela';
import { AvisoIA } from './AvisoIA';
import { ConviteDoTour, type useTourGuiado } from './TourGuiado';
import { BuscaGlobal } from './BuscaGlobal';
import { AssinaturaInstitucional } from './MarcasInstitucionais';
import { useSabemosStore } from '@/stores/useSabemosStore';
import { navigatePage } from '@/services/navigation';

const TUTORIAL = preguicoso(() => import('./TutorialModal').then((m) => m.TutorialModal));

/**
 * `tour`: o do App, montado o tempo todo. A Home sai do trilho quando outra análise
 * é carregada (um passo do próprio tour), e um tour dela morreria junto.
 */
export function Apresentacao({ tour }: { tour: ReturnType<typeof useTourGuiado> }) {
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
        {/* O logo é marca d'água: só a folha-rede, sem o ladrilho, grande e quase
            transparente atrás do bloco, na cor do texto (acompanha tema claro e escuro).
            `-z-10` dentro do cabeçalho `isolate` pinta antes do texto e não desce abaixo
            do fundo da página. Empilhado, a folha fica centrada, e o `py` do cabeçalho
            reserva a altura dela: sem isso ela invadiria o cartão da busca, que pinta
            antes do cabeçalho posicionado. Com a marca à esquerda (1024 px), ela cresce
            e encosta na margem esquerda. */}
        <header className="relative isolate max-sm:w-full max-sm:[container-type:inline-size] flex flex-col items-center py-14 text-center lg:items-start lg:self-center lg:py-0 lg:text-left">
          <svg viewBox="0 0 64 64" aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-44 w-44 -translate-x-1/2 -translate-y-1/2 opacity-[.14] lg:-left-6 lg:h-80 lg:w-80 lg:translate-x-0"
            fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 52C12 28 28 12 52 12C52 36 36 52 12 52Z" strokeWidth="2.6" />
            <path d="M7 57L52 12M25 39L18.2 29.1M25 39L34.9 45.8M33 31L27.6 19.2M33 31L44.8 36.4M18.2 29.1L33 31M34.9 45.8L33 31" strokeWidth="2.2" />
            <g fill="currentColor" stroke="none">
              <circle cx="18.2" cy="29.1" r="2.8" /><circle cx="34.9" cy="45.8" r="2.8" /><circle cx="27.6" cy="19.2" r="2.8" />
              <circle cx="44.8" cy="36.4" r="2.8" /><circle cx="25" cy="39" r="2.4" /><circle cx="33" cy="31" r="2.4" />
              <circle cx="42" cy="22" r="2.4" /><circle cx="52" cy="12" r="5" />
            </g>
          </svg>
          {/* Ajuda: botão redondo de vidro no alto, à direita do título. Absoluto, para o
              título continuar centrado no celular, onde o botão encolhe. Lá o título precisa
              do `!` para vencer o 1,25rem de `#conteudo-principal h1` (index.css): 4,8rem o
              deixa mais largo que o sobretítulo. O outro limite é o espaço livre (o cabeçalho
              menos 1,75rem do "?") dividido pela largura do nome, 3,7em: sem ele o nome quebra
              em duas linhas em 320 px ou com a fonte grande. `cqw` e não `vw`, que conta a barra
              de rolagem como espaço livre.
              No celular o bloco reserva o espaço do botão (`pr-7`, botão de 1,5rem mais
              .25rem de folga) e o põe dentro dele: quem fica centrado sobre a folha é o
              conjunto título + "?", que é o que o olho compara, e não só o título. */}
          <div className="relative max-sm:pr-7">
            <h1 className="text-6xl leading-[.95] max-sm:!text-[length:min(4.8rem,calc((100cqw-1.75rem)/3.75))] lg:text-7xl"><span className="intro-titulo">Sabe<span className="eco-destaque eco-brilho">mos</span></span></h1>
            <JanelaAdiada carregar={TUTORIAL.carregar} gatilho={
              <button type="button" data-glass disabled={carregando} aria-label="Ajuda e tutorial" title="Ajuda e tutorial"
                className="absolute left-full top-0 ml-1 flex h-8 w-8 items-center justify-center rounded-full border border-eco-border text-slate-300 transition hover:text-eco-accent disabled:opacity-50 enabled:hover:shadow-[0_0_18px_rgb(var(--eco-accent)/.55)] enabled:focus-visible:shadow-[0_0_18px_rgb(var(--eco-accent)/.55)] max-sm:left-auto max-sm:right-0 max-sm:top-1/2 max-sm:ml-0 max-sm:h-6 max-sm:w-6 max-sm:-translate-y-1/2">
                <CircleHelp size={16} aria-hidden className="max-sm:h-3.5 max-sm:w-3.5" />
              </button>}>
              {(g) => <TUTORIAL.Componente abertaDeInicio aoFazerTour={tour.comecar}>{g}</TUTORIAL.Componente>}
            </JanelaAdiada>
          </div>
          {/* Abaixo do título. No celular, sem o traço à esquerda, para o texto ficar centrado. */}
          <p className="eco-sobretitulo mt-4 max-sm:before:hidden">Ecologia do Conhecimento</p>
          {/* A UFSC e o EGC assinam logo abaixo, no lugar do antigo "· UFSC" do sobretítulo. */}
          <AssinaturaInstitucional className="mt-3" />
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
        {/* Numa pílula com o fundo do painel: solto sobre o fundo do Cristal, o texto em
            cor de destaque sumia quando passava por cima do brilho claro. */}
        <AvisoIA className="flex items-center gap-1.5 rounded-full border border-eco-border bg-eco-panel/85 px-3.5 py-1.5 text-center font-mono text-[.7rem] uppercase tracking-[.1em] text-slate-100 shadow-lg backdrop-blur-md underline-offset-4 transition hover:border-eco-accent/60 hover:underline [&>svg]:text-eco-accent" />
      </footer>
    </div>
  );
}
