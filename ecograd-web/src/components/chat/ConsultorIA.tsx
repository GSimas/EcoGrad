import { useQuery } from '@tanstack/react-query';
import { AberturaEmCurso, ConversaHerdada } from '@/components/chat/RespostaDoAcervo';
import { carregarIndiceBusca } from '@/services/indice-busca';
import { historicoEnviado, LIMITE_MENSAGEM } from '@/lib/ia-contexto';
import { CHAVE_CONVERSA_ACERVO, turnosHerdados } from '@/lib/ufscao-acervo';
import { baixarArquivo } from '@/lib/utils';
import { enviarMensagem, interromperConversa, limparConversa } from '@/services/chat';
import { memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { preguicoso } from '@/lib/preguicoso';
import { LimiteDeErro } from '@/components/ui/LimiteDeErro';
import { Eraser, Maximize2, Minimize2, Send, Settings, Square, User, X } from 'lucide-react';
import { Confirmacao } from '@/components/layout/Janela';
import { MAX_CATALOGO, MAX_DOCENTES } from '@/lib/consultor-prompt';
import { Aviso, Expander } from '@/components/ui/primitives';
import { AnuncioDeResposta } from '@/components/ui/AnuncioDeResposta';
import { markdownParaHtml } from '@/lib/markdown';
import { dicionarioDoAcervo, realcarMencoes, type DicionarioMencoes } from '@/lib/mencoes';
import { abrirRegistro, buscarNaApresentacao } from '@/services/abrir-item';
import type { Documento, TipoBusca } from '@/types';
import { useSessionField } from '@/hooks/useSessionField';
import { useDadosDerivados } from '@/hooks/useDadosDerivados';
import { ehCortesia, lerConfigIA, provedorPorId, validarConfigIA } from '@/lib/provedores-ia';
import type { DossieConsultor } from '@/lib/consultor-prompt';
import { rotuloAnaliseAtiva, useSabemosStore } from '@/stores/useSabemosStore';
import { useAparencia } from '@/services/aparencia';
import type { SnaGlobal } from '@/types';
import { JanelaRetratoUFSCao, RetratoUFSCao } from './RetratoUFSCao';
import { OfertaDeCortesia } from './OfertaDeCortesia';
import { ConfiguracaoIA } from './ConfiguracaoIA';

// Quem já importava estas peças daqui continua funcionando.
export { ConfiguracaoIA, JanelaRetratoUFSCao, OfertaDeCortesia, RetratoUFSCao };

/** Top-N nós de um tipo, ordenados por uma métrica do SNA global. */
function topPorMetrica(
  sna: SnaGlobal | null,
  tipo: string,
  metrica: 'Degree Centrality' | 'Betweenness',
  n: number,
): string[] {
  if (!sna) return [];
  return Object.entries(sna)
    .filter(([, m]) => m.Tipo === tipo)
    .sort((a, b) => (b[1][metrica] ?? 0) - (a[1][metrica] ?? 0))
    .slice(0, n)
    .map(([nome]) => nome);
}

/**
 * UFSCão, o consultor de IA: botão flutuante sobre as páginas da análise, com a
 * chave do próprio usuário (BYOK). O nome é dos cães que circulam pelos campi da
 * UFSC, os UFSCães — a companhia é afetuosa, o conteúdo continua sendo saída de
 * um modelo de linguagem, e a tela diz isso em toda conversa.
 */
// A conversa sobre o acervo inteiro, usada antes de haver coleção carregada.
const ACERVO = preguicoso(() => import('@/components/chat/UFSCaoAcervo').then((m) => m.UFSCaoAcervo));

/**
 * `acervo`: sem coleção carregada, o painel conversa sobre o acervo inteiro da UFSC
 * (`UFSCaoAcervo`); com coleção, é o consultor da análise, que herda essa conversa.
 */
export function ConsultorFlutuante({ acervo = false }: { acervo?: boolean }) {
  const [aberto, setAberto] = useSessionField('consultor.aberto', false);
  const { reduzir } = useAparencia();
  const [painelMontado, setPainelMontado] = useState(aberto);
  const [cheia, setCheia] = useState(false);
  // Tela cheia anima a geometria de verdade (posição, tamanho, raio), e não um `scale`, que
  // esticaria o texto: mede antes da troca, mede depois e anima de um para o outro (FLIP).
  const painelRef = useRef<HTMLElement>(null);
  const antes = useRef<{ caixa: DOMRect; raio: string } | null>(null);
  const animacao = useRef<Animation | null>(null);
  const mudarCheia = (v: boolean) => {
    const el = painelRef.current;
    if (el && !reduzir) antes.current = { caixa: el.getBoundingClientRect(), raio: getComputedStyle(el).borderRadius };
    setCheia(v);
  };
  const alternarCheia = () => mudarCheia(!cheia);
  useLayoutEffect(() => {
    const el = painelRef.current, de = antes.current;
    antes.current = null;
    if (!el || !de) return;
    animacao.current?.cancel(); // antes de medir: a animação em curso falsearia o destino
    const raiz = getComputedStyle(document.documentElement);
    const quadro = ({ top, left, width, height }: DOMRect, borderRadius: string) =>
      ({ top: `${top}px`, left: `${left}px`, width: `${width}px`, height: `${height}px`, borderRadius });
    animacao.current = el.animate([quadro(de.caixa, de.raio), quadro(el.getBoundingClientRect(), getComputedStyle(el).borderRadius)], {
      duration: parseFloat(raiz.getPropertyValue('--motion-slow')) || 420,
      easing: raiz.getPropertyValue('--ease-emphasized').trim() || 'ease-out',
    });
  }, [cheia]);
  // Aberto por quem está usando, e não restaurado da sessão: só aí o foco entra no painel.
  const [abertoAgora, setAbertoAgora] = useState(false);
  const streaming = useSabemosStore((s) => s.chat.streaming);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const timerFechamento = useRef<number | null>(null);
  useEffect(() => () => { if (timerFechamento.current !== null) window.clearTimeout(timerFechamento.current); }, []);
  const abrir = () => {
    if (timerFechamento.current !== null) window.clearTimeout(timerFechamento.current);
    timerFechamento.current = null;
    setAbertoAgora(true);
    setPainelMontado(true);
    setAberto(true);
  };
  const fechar = () => {
    setAberto(false);
    if (timerFechamento.current !== null) window.clearTimeout(timerFechamento.current);
    timerFechamento.current = window.setTimeout(() => {
      timerFechamento.current = null;
      setPainelMontado(false);
      requestAnimationFrame(() => botaoRef.current?.focus());
    }, reduzir ? 0 : 220);
  };
  return <>
    {!painelMontado && <button ref={botaoRef} type="button" onClick={abrir} aria-label="Abrir o UFSCão, consultor de IA" title="UFSCão · Consultor de IA"
      data-glass data-fab className="eco-consultor-launch fixed bottom-4 right-4 z-40 flex min-h-12 items-center gap-2 bg-eco-action px-4 text-sm font-bold text-eco-on-action shadow-xl transition hover:shadow-[0_0_28px_rgb(var(--eco-action)/.45)] sm:bottom-6 sm:right-6">
      <RetratoUFSCao tamanho={24} /><span className="hidden sm:inline">UFSCão</span>
      {streaming && <span className="h-2 w-2 rounded-full bg-current motion-safe:animate-pulse" aria-label="Resposta em andamento" />}
    </button>}
    {/* Escape fecha o diálogo, como pede o padrão de diálogo do ARIA APG (em tela cheia,
        primeiro só restaura o tamanho); a exceção do plugin para isso só reconhece o <dialog> nativo. */}
    {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
    {painelMontado && <section ref={painelRef} role="dialog" aria-label="UFSCão · Consultor de IA" data-state={aberto ? 'open' : 'closed'} data-glass="denso" data-sobre-vidro onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { if (cheia) mudarCheia(false); else fechar(); } }}
      className={`eco-consultor-panel fixed z-40 flex flex-col overflow-hidden border border-eco-border bg-eco-bg shadow-2xl ${cheia ? 'inset-0' : 'inset-2 rounded-xl sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[min(46rem,calc(100dvh-3rem))] sm:w-[30rem]'}`}>
      {acervo ? <PainelAcervo onFechar={fechar} focarAoMontar={abertoAgora} cheia={cheia} aoAlternarCheia={alternarCheia} />
        : <PainelConsultor onFechar={fechar} focarAoMontar={abertoAgora} cheia={cheia} aoAlternarCheia={alternarCheia} />}
    </section>}
  </>;
}

type TelaCheia = { cheia: boolean; aoAlternarCheia: () => void };

function PainelAcervo({ onFechar, focarAoMontar, cheia, aoAlternarCheia }: { onFechar: () => void; focarAoMontar: boolean } & TelaCheia) {
  // O cabeçalho é o da própria conversa (retrato, limpar, provedor), com o Fechar junto.
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focarAoMontar) caixa.current?.focus(); }, [focarAoMontar]);
  return <div ref={caixa} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 [&>*:first-child]:mt-4 focus:outline-none">
    <LimiteDeErro rotulo="a conversa com o UFSCão" aoTentarDeNovo={ACERVO.renovar}>
      <Suspense fallback={<p role="status" className="mt-6 text-sm text-slate-400">Preparando a conversa…</p>}><ACERVO.Componente aoFechar={onFechar} cheia={cheia} aoAlternarCheia={aoAlternarCheia} /></Suspense>
    </LimiteDeErro>
  </div>;
}

function PainelConsultor({ onFechar, focarAoMontar, cheia, aoAlternarCheia }: { onFechar: () => void; focarAoMontar: boolean } & TelaCheia) {
  const { docs } = useDadosDerivados();
  const snaGlobal = useSabemosStore((s) => s.snaGlobal);
  const nomePrograma = useSabemosStore(rotuloAnaliseAtiva);
  const { mensagens, entrada, streaming, parcial, erro, contexto, tentativa, parciaisAnteriores } = useSabemosStore((s) => s.chat);
  const analysisId = useSabemosStore((s) => s.analysisId);
  const contextoAnterior = !!contexto && contexto !== analysisId;
  const setEntrada = (entrada: string) => useSabemosStore.getState().setChat({ entrada });
  const [config, setConfig] = useState(lerConfigIA);
  const configurado = !!config && !validarConfigIA(config);
  const [configurando, setConfigurando] = useState(!configurado);
  const [limpando, setLimpando] = useState(false);
  const [retrato, setRetrato] = useState(false);
  const abrirRetrato = useCallback(() => setRetrato(true), []);
  const listaRef = useRef<HTMLDivElement>(null);
  const entradaRef = useRef<HTMLTextAreaElement>(null);
  const configuracaoRef = useRef<HTMLDivElement>(null);
  // O foco entra no painel quando ele é aberto — na caixa de mensagem ou, sem
  // provedor configurado, no primeiro controle da configuração — e volta à
  // caixa de mensagem quando a configuração fecha. Como o antigo `autoFocus`,
  // mas sem tirar o foco da página quando a sessão é restaurada com o painel
  // aberto, e sem deixá-lo fora do diálogo quando ele abre na configuração.
  const configurandoAntes = useRef<boolean | null>(null);
  useEffect(() => {
    const anterior = configurandoAntes.current;
    configurandoAntes.current = configurando;
    if (anterior === null && !focarAoMontar) return;
    if (configurando) {
      if (anterior === null) configuracaoRef.current?.querySelector<HTMLElement>('button, [href], input, select, textarea')?.focus();
      return;
    }
    if (anterior === null || anterior) entradaRef.current?.focus();
  }, [configurando, focarAoMontar]);
  // O catálogo global resolve as citações da conversa herdada da tela inicial,
  // que apontam para obras do acervo inteiro e não para os `docs` carregados.
  const catalogo = useQuery({ queryKey: ['indice-busca'], queryFn: ({ signal }) => carregarIndiceBusca(signal), staleTime: Infinity, gcTime: Infinity, retry: 1 });
  // Quantos turnos da tela inicial vão junto: o painel promete o que envia, e
  // a conversa herdada mudou essa conta.
  const herdados = turnosHerdados((useSabemosStore.getState().ui[CHAVE_CONVERSA_ACERVO] as Array<{ pergunta: string; texto: string }> | undefined) ?? []).length;

  // Acompanha a resposta só quando o leitor já está perto do fim da conversa.
  useEffect(() => {
    const el = listaRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [mensagens, parcial, streaming]);

  const dossie = useMemo<DossieConsultor>(() => {
    // Perfil dos orientadores: volume + macrotemas de especialidade
    const perfilOri = new Map<string, { total: number; temas: Set<string> }>();
    for (const d of docs) {
      if (!d.orientador) continue;
      let p = perfilOri.get(d.orientador);
      if (!p) {
        p = { total: 0, temas: new Set() };
        perfilOri.set(d.orientador, p);
      }
      p.total += 1;
      if (d.macrotema) p.temas.add(d.macrotema);
    }
    return {
      nomePrograma,
      totalDocumentos: docs.length,
      lideresVolume: topPorMetrica(snaGlobal, 'Orientador', 'Degree Centrality', 10),
      pontesInterdisciplinares: topPorMetrica(snaGlobal, 'Orientador', 'Betweenness', 10),
      principaisConceitos: topPorMetrica(snaGlobal, 'Palavra-chave', 'Degree Centrality', 20),
      docentes: [...perfilOri.entries()]
        .sort((a, b) => b[1].total - a[1].total)
        .map(([nome, info]) => ({ nome, total: info.total, temas: [...info.temas] })),
      // Vai o recorte inteiro: quem escolhe o que cabe na mensagem é a seleção
      // por pergunta, em `promptConsultor`, e não a ordem de carregamento.
      catalogo: docs.map((d) => ({
        titulo: d.titulo,
        autores: d.autores,
        orientador: d.orientador,
        macrotema: d.macrotema,
        conceitos: d.palavras_chave.slice(0, 4),
        url: d.url || undefined,
      })),
    };
  }, [docs, snaGlobal, nomePrograma]);

  // Itens do acervo que o texto da resposta pode citar, e que viram botão nela.
  const mencoes = useMemo(() => dicionarioDoAcervo(docs), [docs]);
  const temConversa = mensagens.length > 0 || !!parcial;
  const provedor = config ? provedorPorId(config.provedor).nome : 'o provedor escolhido';
  const enviar = () => enviarMensagem(dossie);

  return <>
    <header className="flex shrink-0 items-center gap-2 border-b border-eco-border px-4 py-2">
      <button type="button" className="eco-retrato shrink-0 rounded-full" aria-label="Ver o retrato do UFSCão" title="Ver o retrato do UFSCão" onClick={() => setRetrato(true)}>
        <RetratoUFSCao tamanho={32} className="text-eco-accent" />
      </button>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold">UFSCão <span className="font-normal text-slate-400">· Consultor de IA</span></h2>
        <p className="truncate text-xs text-slate-400">{!configurado ? 'Configure seu provedor para começar' : ehCortesia(config) ? 'Cortesia do Sabemos' : `${provedor} · ${config.modelo}`}</p>
      </div>
      {temConversa && !configurando && <button type="button" className="btn h-11 w-11 shrink-0 px-0" aria-label="Limpar conversa" title="Limpar conversa" onClick={() => setLimpando(true)}><Eraser size={18} /></button>}
      {configurado && <button type="button" className="btn h-11 w-11 shrink-0 px-0" aria-pressed={configurando} aria-label="Provedor e chave de API" title="Provedor e chave de API" onClick={() => setConfigurando((v) => !v)}><Settings size={18} /></button>}
      <button type="button" className="btn h-11 w-11 shrink-0 px-0" aria-label={cheia ? 'Restaurar o tamanho do UFSCão' : 'Expandir o UFSCão para a tela cheia'} title={cheia ? 'Restaurar tamanho (Esc)' : 'Tela cheia'} onClick={aoAlternarCheia}>{cheia ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>
      <button type="button" className="btn h-11 w-11 shrink-0 px-0" aria-label="Fechar o UFSCão" title="Fechar" onClick={onFechar}><X size={18} /></button>
    </header>
    <AnuncioDeResposta total={mensagens.length} ultima={mensagens.at(-1)?.role === 'assistant' ? mensagens.at(-1)?.content : undefined} />

    {configurando ? (
      <div ref={configuracaoRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <ConfiguracaoIA inicial={ehCortesia(config) ? null : config} onSalvo={(c) => { setConfig(c); setConfigurando(false); }} onEsquecer={() => setConfig(lerConfigIA())}>
          {!configurado && <OfertaDeCortesia onAceitar={(c) => { setConfig(c); setConfigurando(false); }} />}
        </ConfiguracaoIA>
      </div>
    ) : <>
      <div ref={listaRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <p className="text-xs text-slate-400">Análise de {nomePrograma}. Sugestões baseadas em um recorte de metadados; confirme títulos, fontes e relações antes de usá-las.</p>
        {/* Transparência de uso de IA (ISO/IEC 42001): quem conversa precisa saber que
            conversa com um modelo, o que ele pode errar e que a decisão continua humana. */}
        <Aviso tipo="aviso">
          <p><strong>O UFSCão é uma inteligência artificial</strong> — não é uma pessoa, nem uma fonte oficial da UFSC. Quem escreve as respostas é o modelo de linguagem do provedor que você configurou.</p>
          <p className="mt-2">Como toda IA generativa, <strong>ele pode errar</strong>: inventar trabalhos e nomes, atribuir orientação a quem não orientou, errar contas e afirmar com segurança o que não está nos dados. Ele enxerga um recorte parcial de metadados, sem resumo nem texto integral.</p>
          <p className="mt-2">Trate as respostas como pistas de leitura, nunca como decisão sobre orientação, ingresso ou mérito acadêmico: a última palavra é sua, depois de conferir cada título, pessoa e número nas fontes.</p>
        </Aviso>
        <Expander titulo="Contexto enviado ao UFSCão">
          <div className="space-y-2 text-sm text-slate-300">
            <p>Ao enviar, {provedor} recebe até 20 mensagens recentes, incluindo sua pergunta atual, limitadas a 24.000 caracteres. Mensagens mais antigas continuam nesta sessão, mas podem ficar fora da solicitação. A mensagem atual admite até {LIMITE_MENSAGEM} caracteres.</p>
            {herdados > 0 && <p>Vão também {herdados === 1 ? 'a última troca' : `as ${herdados} últimas trocas`} da conversa da tela inicial, que respondeu sobre o acervo inteiro — é o que faz a pergunta de seguimento ser entendida aqui. O prompt declara ao modelo que aquelas respostas cobrem outro recorte e que os números e as citações delas não valem para esta.</p>}
            <p>Catálogo: até {MAX_CATALOGO} trabalhos por pergunta, e não os {docs.length.toLocaleString('pt-BR')} registros carregados. Entram primeiro os que casam com a sua pergunta; o que sobra da cota vira amostra espaçada do restante, para o modelo ainda enxergar o conjunto. De cada um vão título, primeiro autor, orientador, macrotema, até quatro palavras-chave e URL — nunca resumo ou texto integral, notas CAPES, arquivos importados nem rascunhos não enviados.</p>
            <p>Inclui também perfis de até {MAX_DOCENTES} orientadores, escolhidos pela mesma pergunta entre os {dossie.docentes.length.toLocaleString('pt-BR')} da seleção, mais 10 nomes por grau, 10 por intermediação e 20 conceitos por grau. Centralidade não mede qualidade nem confirma vínculo docente atual. O catálogo pode conter TCCs e registros sobrepostos.</p>
            <p>Próxima solicitação: até {historicoEnviado([...mensagens, ...(parcial ? [{ role: 'assistant' as const, content: `[Resposta parcial interrompida] ${parcial}` }] : []), ...(entrada.trim() ? [{ role: 'user' as const, content: entrada.trim() }] : [])]).length} mensagens. A seleção do catálogo não é aleatória ou representativa.</p>
            <p>A conversa vai direto do navegador para {provedor}, com a sua chave; o Sabemos não recebe nem armazena a solicitação. Repetir não duplica a pergunta e conserva o parcial anterior. Interromper encerra a leitura; o provedor pode concluir uma solicitação já recebida.</p>
          </div>
        </Expander>
        <ConversaHerdada indice={catalogo.data} />
        <AberturaEmCurso />
        {contextoAnterior && <Aviso tipo="aviso">Esta conversa pertence a uma análise anterior e foi mantida para consulta. Copie os trechos que desejar antes de iniciar outra conversa.</Aviso>}
        {mensagens.length === 0 && !parcial && (
          <Aviso>O UFSCão farejou o acervo e está pronto: descreva sua ideia de projeto, pergunte sobre o perfil dos professores ou peça indicações de teses alinhadas com seu interesse de pesquisa.</Aviso>
        )}
        {temConversa && !streaming && <div className="flex flex-wrap gap-2">
          <button type="button" className="btn text-xs" onClick={() => baixarArquivo(JSON.stringify({ mensagens, parcial, parciaisAnteriores, contexto }, null, 2), 'sabemos-conversa.json')}>Exportar conversa</button>
        </div>}
        {!!parciaisAnteriores?.length && <Expander titulo="Textos parciais de tentativas anteriores">{parciaisAnteriores.map((texto, i) => <Balao key={i} papel="assistant" conteudo={texto} dic={mencoes} docs={docs} aoAbrirRetrato={abrirRetrato} />)}</Expander>}
        {mensagens.map((m, i) => <Balao key={i} papel={m.role} conteudo={m.content} dic={m.role === 'assistant' ? mencoes : undefined} docs={docs} aoAbrirRetrato={abrirRetrato} />)}
        {parcial && <Balao papel="assistant" conteudo={streaming ? `${parcial}▌` : `[Resposta parcial interrompida] ${parcial}`} dic={mencoes} docs={docs} aoAbrirRetrato={abrirRetrato} />}
        {/* O `role="status"` fica no texto, e não no parágrafo inteiro: dentro da
            região viva, o rótulo do botão do retrato seria lido junto da etapa a
            cada troca. O botão continua no fluxo de foco, fora do anúncio. */}
        {streaming && !parcial && <p className="eco-farejando text-sm text-slate-400">
          <button type="button" className="eco-retrato shrink-0 rounded-full" aria-label="Ver o retrato do UFSCão" title="Ver o retrato do UFSCão" onClick={() => setRetrato(true)}>
            <RetratoUFSCao tamanho={22} />
          </button>
          <span role="status">O UFSCão está farejando o dossiê</span>
          <span aria-hidden className="flex items-center gap-1"><span className="ponto" /><span className="ponto" /><span className="ponto" /></span>
        </p>}
        {erro && <Aviso tipo="erro"><p role="status">{erro}</p></Aviso>}
        {tentativa && !streaming && !contextoAnterior && <button type="button" className="btn" onClick={() => void enviarMensagem(dossie, true)}>Repetir última pergunta com o contexto atual</button>}
      </div>

      <div className="shrink-0 space-y-1 border-t border-eco-border p-3">
        <div className="flex items-end gap-2">
          <textarea
            value={entrada}
            onChange={(e) => setEntrada(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void enviar();
              }
            }}
            rows={2}
            maxLength={LIMITE_MENSAGEM}
            placeholder="Ex: Quero pesquisar governança de dados na saúde. Quem poderia orientar?"
            aria-label="Mensagem para o consultor"
            className="input min-h-[56px] min-w-0 flex-1 resize-none"
            disabled={streaming || contextoAnterior}
            ref={entradaRef}
          />
          {streaming
            ? <button type="button" className="btn h-11 w-11 shrink-0 px-0" onClick={interromperConversa} aria-label="Interromper resposta" title="Interromper resposta"><Square size={16} /></button>
            : <button type="button" className="btn btn-primary h-11 w-11 shrink-0 px-0" onClick={enviar} aria-label="Enviar" title="Enviar" disabled={contextoAnterior || !entrada.trim() || entrada.length > LIMITE_MENSAGEM}><Send size={16} /></button>}
        </div>
        <p className="text-xs text-slate-400">{entrada.length}/{LIMITE_MENSAGEM} · Enter envia; Shift+Enter cria nova linha.</p>
      </div>
      <Confirmacao aberta={limpando} onOpenChange={setLimpando} rotulo="Limpar conversa" onConfirmar={limparConversa}
        titulo="Limpar esta conversa?" descricao="A conversa e os textos parciais desta sessão serão apagados. Não há como desfazer." >
        <p className="text-sm text-slate-300">Se quiser conservar uma cópia, cancele e use <strong>Exportar conversa</strong> antes.</p>
      </Confirmacao>
    </>}
    {/* Fora do ramo acima: o retrato fica no cabeçalho, que aparece também
        enquanto o formulário de chave está aberto. */}
    <JanelaRetratoUFSCao aberta={retrato} onOpenChange={setRetrato} />
  </>;
}

/**
 * Uma fala da conversa. Na resposta do consultor, cada item do acervo citado no
 * texto — pessoa, título, palavra-chave ou macrotema — vira botão para o perfil
 * no Motor de Busca; o clique é ouvido no contêiner porque os botões nascem do
 * HTML já sanitizado, e não de JSX.
 */
// `memo`: durante o streaming o painel renderiza a cada trecho, e as falas
// anteriores não mudam — só a última precisa ser refeita.
const Balao = memo(function Balao({ papel, conteudo, dic, docs, aoAbrirRetrato }: { papel: 'user' | 'assistant'; conteudo: string; dic?: DicionarioMencoes; docs?: readonly Documento[]; aoAbrirRetrato?: () => void }) {
  const ehUsuario = papel === 'user';
  const html = useMemo(() => {
    const base = markdownParaHtml(conteudo);
    // Fala do usuário fica como foi escrita; na do UFSCão, `[[ ]]` vira botão mesmo sem dicionário.
    return ehUsuario ? base : realcarMencoes(base, dic ?? new Map());
  }, [conteudo, dic, ehUsuario]);
  const abrirMencao = (e: MouseEvent<HTMLDivElement>) => {
    const alvo = (e.target as HTMLElement).closest<HTMLElement>('[data-mencao]');
    if (!alvo) return;
    const { mencao, nome, indice } = alvo.dataset;
    if (mencao === 'Documento' && indice !== undefined && docs) abrirRegistro(docs, Number(indice));
    // `Termo` não está nas coleções carregadas: a busca da apresentação procura no acervo inteiro.
    else if (mencao === 'Termo' && nome) buscarNaApresentacao(nome);
    else if (nome) useSabemosStore.getState().navegarPara(mencao as TipoBusca, nome);
  };
  return (
    <div className={`flex gap-2 ${ehUsuario ? 'flex-row-reverse' : ''}`}>
      {ehUsuario
        ? <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-eco-action text-eco-on-action"><User size={14} /></span>
        : <button type="button" className="eco-retrato flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-eco-border text-eco-accent"
          aria-label="Ver o retrato do UFSCão" title="Ver o retrato do UFSCão" onClick={aoAbrirRetrato}>
          <RetratoUFSCao tamanho={28} />
        </button>}
      <div
        className={`markdown min-w-0 flex-1 break-words rounded-xl border border-eco-border px-3 py-2 text-sm ${
          ehUsuario ? 'bg-eco-accent/10' : 'bg-eco-panel/70'
        }`}
        // Só recolhe o clique dos botões de menção, que nascem no HTML e já são
        // operáveis por teclado; `presentation` diz isso às tecnologias assistivas.
        role="presentation"
        onClick={abrirMencao}
        // O HTML vem de `markdownParaHtml`, que escapa a resposta do modelo antes
        // de aplicar as marcações — nenhum HTML do modelo é interpretado.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
});
