import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, ChevronDown, CircleHelp, Download, Info, LayoutDashboard, Microscope, Search, Settings, type LucideIcon } from 'lucide-react';
import { abaDaPagina, PAGE_LABELS, type Page } from '@/lib/navigation';
import { BrasaoUfsc } from './MarcasInstitucionais';
import { navigatePage } from '@/services/navigation';
import { useSessionField } from '@/hooks/useSessionField';
import { useAparencia } from '@/services/aparencia';
import { rotuloAnaliseAtiva, useSabemosStore } from '@/stores/useSabemosStore';
import { cn } from '@/lib/utils';
import { BotaoPanoramaUfsc } from './BotaoPanoramaUfsc';
import { RecorteAtivo } from './RecorteAtivo';
import { Janela } from './Janela';
import { JanelaAdiada } from './JanelaAdiada';
import { preguicoso } from '@/lib/preguicoso';
import type { Rota } from '@/types';

// As quatro janelas do cabeçalho, cada uma num pedaço próprio, baixado no primeiro uso.
const SOBRE = preguicoso(() => import('./Sobre').then((m) => m.ConteudoSobre));
const TUTORIAL = preguicoso(() => import('./TutorialModal').then((m) => m.TutorialModal));
const EXPORTAR = preguicoso(() => import('./ExportarRelatorio').then((m) => m.ExportarRelatorio));
const APARENCIA = preguicoso(() => import('./Aparencia').then((m) => m.Aparencia));

/**
 * Botão quadrado do cabeçalho, só com ícone (o nome no `title` e no leitor de tela);
 * no menu do celular, linha com o nome (`.eco-menu-cabecalho`, navegacao.css).
 * Função que devolve o elemento: o gatilho do Radix (`asChild`) precisa do `<button>` direto.
 */
const botao = (rotulo: string, Icone: LucideIcon) => (
  <button type="button" className="btn h-11 w-11 px-0" aria-label={rotulo} title={rotulo}><Icone size={18} aria-hidden /><span className="eco-menu-rotulo">{rotulo}</span></button>
);

/**
 * A folha-rede do logo, acesa por cima dele no hover (marca.css): mesmas coordenadas de
 * `sabemos-logo*.svg`. Cada traço começa na raiz, que é o sentido em que a luz corre, e
 * `--passo` é a ordem em que ela chega.
 */
const passo = (n: number) => ({ '--passo': n }) as CSSProperties;
const Seiva = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true" className="eco-seiva">
    <g>
      <path pathLength={1} style={passo(0)} d="M7 57L52 12" />
      <path pathLength={1} style={passo(2)} d="M25 39L18.2 29.1" /><path pathLength={1} style={passo(2)} d="M25 39L34.9 45.8" />
      <path pathLength={1} style={passo(3)} d="M33 31L27.6 19.2" /><path pathLength={1} style={passo(3)} d="M33 31L44.8 36.4" />
    </g>
    <g className="eco-seiva-nos">
      <circle style={passo(4)} cx="18.2" cy="29.1" r="3.4" /><circle style={passo(4)} cx="34.9" cy="45.8" r="3.4" />
      <circle style={passo(5)} cx="27.6" cy="19.2" r="3.4" /><circle style={passo(5)} cx="44.8" cy="36.4" r="3.4" />
      <circle style={passo(6)} cx="52" cy="12" r="6" />
    </g>
    <circle className="eco-seiva-onda" cx="52" cy="12" r="6" />
  </svg>
);

/**
 * Topo das abas fora da Home: a marca (volta à Home), o nome da aba e os botões de
 * Panorama UFSC, Sobre, ajuda, exportações e configurações; com coleção carregada, a análise ativa logo abaixo. Um só, acima do
 * trilho (`TrilhoDeAbas`): fica parado enquanto as páginas deslizam por baixo. A análise
 * ativa aparece em toda aba, e não só nas de análise, para o cabeçalho não mudar de
 * altura entre elas.
 */
export function CabecalhoDaPagina({ page, aoFazerTour }: { page: Page; aoFazerTour: () => void }) {
  const logo = useAparencia((s) => s.estilo === 'cristal') ? '/sabemos-logo-cristal.svg' : '/sabemos-logo.svg';
  const dadosCarregados = useSabemosStore((s) => s.dadosCarregados);
  const aba = abaDaPagina(page);
  // Celular: os cinco botões não cabem ao lado da marca (o nome quebrava letra a letra)
  // e vão para um menu. Sempre montados, só escondidos: cada um é dono da própria
  // janela, que fecharia junto se o menu os desmontasse.
  const [menu, setMenu] = useState(false);
  // Enquanto o painel sai (transição em navegacao.css), o cabeçalho não pode cortá-lo:
  // `data-fechando` mantém o `overflow: visible` até a saída terminar.
  const [fechando, setFechando] = useState(false);
  const aberto = useRef(false);
  // Antes da pintura: com `useEffect`, o primeiro quadro da saída podia sair sem
  // `data-fechando` e com o painel cortado.
  useLayoutEffect(() => {
    const saindo = aberto.current && !menu;
    aberto.current = menu;
    setFechando(saindo);
    if (!saindo) return;
    const t = window.setTimeout(() => setFechando(false), 400);
    return () => window.clearTimeout(t);
  }, [menu]);
  const idMenu = useId();
  const cabecalho = useRef<HTMLElement>(null);
  const gatilhoMenu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menu) return;
    // A janela aberta por um item (e o véu dela) não fecha o menu: ao fechar, ela
    // devolve o foco ao item, que precisa estar visível para recebê-lo.
    const naJanela = (alvo: EventTarget | null) => alvo instanceof Element && !!alvo.closest('[role="dialog"], .eco-dialog-overlay');
    const fora = (e: PointerEvent) => { if (!cabecalho.current?.contains(e.target as Node) && !naJanela(e.target)) setMenu(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !naJanela(e.target)) { setMenu(false); gatilhoMenu.current?.focus(); } };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', tecla); };
  }, [menu]);
  return <div className="mb-4 space-y-3 lg:mb-6">
    <header ref={cabecalho} className="relative flex items-center gap-3">
      <button type="button" onClick={() => navigatePage('inicio')} aria-label="Voltar à apresentação do Sabemos" title="Voltar à apresentação do Sabemos"
        className="eco-brand-home flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-1 text-left">
        <span className="eco-marca-logo relative h-9 w-9 shrink-0">
          <img src={logo} alt="" aria-hidden="true" className="h-full w-full object-contain" />
          <Seiva />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="eco-marca-nome block font-semibold tracking-tight text-slate-100">Sabemos</span>
          {/* A universidade acompanha o nome da página, com o mini-brasão (opção 3). */}
          <span className="flex min-w-0 items-center gap-1 text-xs text-slate-400">
            <BrasaoUfsc className="h-3.5 w-auto" />
            <span className="truncate">UFSC · {PAGE_LABELS[aba]}</span>
          </span>
        </span>
      </button>
      <button ref={gatilhoMenu} type="button" onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-controls={idMenu}
        aria-label={menu ? 'Fechar o menu' : 'Abrir o menu'} title="Menu" className="btn ml-auto h-11 w-11 shrink-0 px-0 sm:hidden">
        {/* Três traços que viram um X (`.eco-hamburguer`, navegacao.css). */}
        <span aria-hidden className="eco-hamburguer"><span /><span /><span /></span>
      </button>
      {/* Na ordem pedida: Panorama, Sobre, ajuda, exportações e configurações. */}
      <div id={idMenu} data-aberto={menu || undefined} data-fechando={fechando || undefined}
        className="eco-menu-cabecalho ml-auto flex shrink-0 gap-1 sm:gap-2">
        <BotaoPanoramaUfsc compacto />
        <JanelaAdiada gatilho={botao('Sobre o Sabemos', Info)} carregar={SOBRE.carregar}>
          {(g) => <Janela larga abertaDeInicio titulo="Sobre o Sabemos" trigger={g}><SOBRE.Componente /></Janela>}
        </JanelaAdiada>
        <JanelaAdiada gatilho={botao('Ajuda e tutorial', CircleHelp)} carregar={TUTORIAL.carregar}>
          {(g) => <TUTORIAL.Componente abertaDeInicio aoFazerTour={aoFazerTour}>{g}</TUTORIAL.Componente>}
        </JanelaAdiada>
        {dadosCarregados
          ? <JanelaAdiada gatilho={botao('Exportações', Download)} carregar={EXPORTAR.carregar}>
            {(g) => <EXPORTAR.Componente abertaDeInicio gatilho={g} />}
          </JanelaAdiada>
          : <Janela titulo="Exportações" trigger={botao('Exportações', Download)}>
            <p className="info">Escolha coleções na Home para exportar o relatório da análise.</p>
          </Janela>}
        <JanelaAdiada gatilho={botao('Configurações', Settings)} carregar={APARENCIA.carregar}>
          {(g) => <Janela abertaDeInicio titulo="Configurações" trigger={g}><APARENCIA.Componente /></Janela>}
        </JanelaAdiada>
      </div>
    </header>
    {dadosCarregados && <AnaliseAtiva />}
  </div>;
}

/** Coleções carregadas, contagem e recorte; recolhida, cabe numa linha. */
function AnaliseAtiva() {
  const programas = useSabemosStore((s) => s.programasSelecionados);
  const cursosTcc = useSabemosStore((s) => s.cursosTccSelecionados);
  const totalDocs = useSabemosStore((s) => s.docs.length);
  const rotulo = useSabemosStore(rotuloAnaliseAtiva);
  // Pelo índice, as coleções listadas são as que o recorte cobre, não arquivos baixados.
  const peloIndice = useSabemosStore((s) => s.origemRecorte === 'indice' && s.recorte.length > 0);
  const incompleto = useSabemosStore((s) => !!s.recorteIncompleto);
  const colecoes = useMemo(() => [...programas, ...cursosTcc], [programas, cursosTcc]);
  const [aberta, setAberta] = useSessionField('cabecalho.analiseAtiva.aberta', false);
  const id = useId();
  return <div className="eco-analise-ativa rounded-lg border border-eco-accent/40 bg-eco-accent/10 px-3 py-1 text-sm">
    <button type="button" onClick={() => setAberta((v) => !v)} aria-expanded={aberta} aria-controls={id}
      className="flex min-h-11 w-full items-center gap-2 text-left hover:text-eco-accent"
      title={aberta ? 'Recolher a análise ativa' : 'Expandir a análise ativa'}>
      <span className="shrink-0 font-mono text-[.68rem] uppercase tracking-[.12em] text-slate-300">Análise ativa</span>
      <span className="min-w-0 flex-1 truncate text-xs text-slate-400">
        {peloIndice && <>pelo índice · </>}
        {incompleto && <span className="text-amber-200">incompleto · </span>}
        {colecoes.length > 0 && <>{colecoes.length.toLocaleString('pt-BR')} {colecoes.length === 1 ? 'coleção' : 'coleções'} · </>}
        {totalDocs.toLocaleString('pt-BR')} documentos
      </span>
      <ChevronDown size={16} aria-hidden className={cn('shrink-0 text-slate-400 transition-transform', !aberta && '-rotate-90')} />
    </button>
    {/* Sempre montado, para abrir e fechar com transição (`.eco-recolhivel`); fechado, inerte. */}
    <div id={id} className="eco-recolhivel" data-aberta={aberta || undefined} {...(aberta ? {} : { inert: '' } as Record<string, string>)}>
      <div className="min-h-0 overflow-hidden"><div className="pb-2">
        {colecoes.length === 0
          ? <p className="break-words text-eco-accent">{rotulo}</p>
          : <ul className="max-h-48 space-y-1 overflow-y-auto overscroll-contain pr-1">
            {colecoes.map((nome) => <li key={nome} className="break-words text-eco-accent">{nome}</li>)}
          </ul>}
        {peloIndice && <p className="mt-1 text-xs text-slate-400">Registros servidos pelo índice do acervo: só os deste recorte, de cada coleção acima, sem baixá-las inteiras.</p>}
        <RecorteAtivo compacto />
      </div></div>
    </div>
  </div>;
}

const ICONES: Record<Rota, LucideIcon> = { dashboard: LayoutDashboard, busca: Search, avancada: Microscope };

/** Aba de análise sem coleção carregada: o convite para escolher na Home. */
export function ConviteColecao({ rota }: { rota: Rota }) {
  const carregando = useSabemosStore((s) => s.carregando);
  const Icone = ICONES[rota];
  // Há um convite por aba de análise no trilho: o id não pode se repetir.
  const id = useId();
  return <section aria-labelledby={id} className="card mx-auto mt-6 max-w-xl space-y-4 p-6 text-center sm:mt-12">
    <Icone size={28} aria-hidden className="mx-auto text-eco-accent" />
    <h1 id={id} className="text-2xl font-semibold tracking-tight">{PAGE_LABELS[rota]}</h1>
    {carregando
      ? <p role="status" className="text-sm text-slate-300">Carregando as coleções escolhidas…</p>
      : <>
        <p className="text-sm leading-relaxed text-slate-300">Escolha coleções na Home para explorar trabalhos, pessoas e temas aqui.</p>
        <button type="button" className="btn btn-primary mx-auto" onClick={() => navigatePage('inicio')}>Escolher coleções <ArrowRight size={16} aria-hidden /></button>
      </>}
  </section>;
}
