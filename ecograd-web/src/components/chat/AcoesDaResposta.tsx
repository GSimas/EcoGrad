import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, RefreshCw, Square, ThumbsDown, ThumbsUp, Volume2 } from 'lucide-react';
import type { TelaDaResposta, Voto } from '@/lib/feedback';
import { textoDoMarkdown, textoParaCopiar, type FonteCopiada } from '@/lib/texto-falado';
import { ouvir, podeOuvir } from '@/services/ouvir';
import { JanelaFeedback } from './JanelaFeedback';

/**
 * O rodapé de toda resposta do UFSCão: quem a escreveu e o que fazer com ela (copiar, ouvir, avaliar, refazer).
 * Um lugar só para as conversas do acervo, da análise e das respostas aprofundadas.
 */
export function AcoesDaResposta({ texto, pergunta, tela, modelo, fontes, voto, aoVotar, aoRefazer, dicaRefazer = 'Refazer a resposta', ocupado = false, refazendo = false }: {
  texto: string;
  pergunta: string;
  tela: TelaDaResposta;
  /** Rótulo guardado com a resposta; as de antes desta versão não o têm. */
  modelo?: string;
  /** As obras que os `[n]` do texto citam: vão junto na cópia. */
  fontes?: readonly FonteCopiada[];
  voto?: Voto;
  aoVotar?: (voto: Voto) => void;
  /** Sem ele não há o que refazer desta tela, e o botão não aparece. */
  aoRefazer?: () => void;
  dicaRefazer?: string;
  /** Outra resposta está sendo escrita: só o refazer espera. */
  ocupado?: boolean;
  /** Esta resposta está sendo refeita: nada aqui vale até ela chegar. */
  refazendo?: boolean;
}) {
  const [copiado, setCopiado] = useState(false);
  const [aviso, setAviso] = useState('');
  const [falando, setFalando] = useState(false);
  const [janela, setJanela] = useState<Voto | null>(null);
  const [dado, setDado] = useState(voto);
  const parar = useRef<(() => void) | null>(null);
  useEffect(() => { setDado(voto); }, [voto]);
  // Texto trocado ou conversa fechada: a voz não continua lendo o que saiu da tela.
  useEffect(() => () => { parar.current?.(); parar.current = null; }, [texto]);
  useEffect(() => {
    if (!copiado) return;
    const t = window.setTimeout(() => { setCopiado(false); setAviso(''); }, 2000);
    return () => window.clearTimeout(t);
  }, [copiado]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(textoParaCopiar(texto, fontes));
      setAviso('Resposta copiada.');
      setCopiado(true);
    } catch { setAviso('O navegador não deixou copiar. Selecione o texto e copie.'); }
  };
  const alternarVoz = () => {
    if (falando) { parar.current?.(); return; }
    setFalando(true);
    setAviso('');
    parar.current = ouvir(textoDoMarkdown(texto), (muda) => { setFalando(false); if (muda) setAviso('Este navegador não conseguiu ler em voz alta.'); });
  };
  const semVoz = !podeOuvir();

  return <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
    <div className="flex items-center" role="group" aria-label="Ações desta resposta">
      <Acao rotulo={copiado ? 'Copiado' : 'Copiar resposta'} inativa={refazendo} onClick={() => void copiar()}>{copiado ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}</Acao>
      <Acao rotulo={semVoz ? 'Este navegador não lê em voz alta' : falando ? 'Parar a leitura' : 'Ouvir resposta'} inativa={refazendo || semVoz} acesa={falando} onClick={alternarVoz}>{falando ? <Square size={15} aria-hidden /> : <Volume2 size={17} aria-hidden />}</Acao>
      <Acao rotulo="Boa resposta" inativa={refazendo} pressionada={dado === 'boa'} janela onClick={() => setJanela('boa')}><ThumbsUp size={16} aria-hidden /></Acao>
      <Acao rotulo="Resposta ruim" inativa={refazendo} pressionada={dado === 'ruim'} janela onClick={() => setJanela('ruim')}><ThumbsDown size={16} aria-hidden /></Acao>
      {aoRefazer && <Acao rotulo={refazendo ? 'Refazendo a resposta' : dicaRefazer} inativa={refazendo || ocupado} onClick={aoRefazer}><RefreshCw size={16} className={refazendo ? 'motion-safe:animate-spin' : undefined} aria-hidden /></Acao>}
    </div>
    <p className="min-w-0 break-words text-xs text-slate-400">{refazendo ? 'Refazendo…' : modelo ? `Modelo: ${modelo}` : 'Modelo não registrado'}</p>
    <p role="status" className={copiado || !aviso ? 'sr-only' : 'w-full text-xs text-slate-300'}>{aviso}</p>
    {janela && <JanelaFeedback voto={janela} dados={{ tela, modelo, pergunta, resposta: texto }} aoFechar={() => setJanela(null)}
      aoEnviar={(v) => { setDado(v); aoVotar?.(v); setAviso('Feedback enviado. Obrigado!'); }} />}
  </div>;
}

/** `aria-disabled` em vez de `disabled`: o botão que acabou de ser usado não perde o foco do teclado. */
function Acao({ rotulo, onClick, inativa, pressionada, acesa = pressionada, janela, children }: {
  rotulo: string; onClick: () => void; inativa?: boolean; pressionada?: boolean; acesa?: boolean; janela?: boolean; children: ReactNode;
}) {
  return <button type="button" aria-label={rotulo} title={rotulo} aria-disabled={inativa || undefined} aria-pressed={pressionada} aria-haspopup={janela ? 'dialog' : undefined}
    onClick={() => { if (!inativa) onClick(); }}
    className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors max-sm:h-11 max-sm:w-11 ${inativa ? 'cursor-not-allowed opacity-50' : 'hover:bg-eco-accent/10 hover:text-slate-100'} ${acesa ? 'text-eco-accent [&>svg]:fill-current' : 'text-slate-400'}`}>
    {children}
  </button>;
}
