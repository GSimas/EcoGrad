import { useId, useRef, useState, type FormEvent } from 'react';
import { Janela } from '@/components/layout/Janela';
import { Select } from '@/components/ui/Select';
import { CHAVE_INDICE, URL_INDICE } from '@/lib/config-indice';
import { enviarFeedback, LIMITE_FEEDBACK, PROBLEMAS, type Feedback, type Voto } from '@/lib/feedback';

/** Feedback de uma resposta. Tudo é opcional: enviar em branco conta só o polegar. */
export function JanelaFeedback({ voto, dados, aoFechar, aoEnviar }: {
  voto: Voto;
  dados: Pick<Feedback, 'tela' | 'modelo' | 'pergunta' | 'resposta'>;
  aoFechar: () => void;
  aoEnviar: (voto: Voto) => void;
}) {
  const id = useId();
  const [comentario, setComentario] = useState('');
  const [problema, setProblema] = useState('');
  const [comConversa, setComConversa] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Quem abriu a janela recebe o foco de volta: ela é montada aberta, sem gatilho do Radix.
  const origem = useRef(document.activeElement as HTMLElement | null);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    setEnviando(true);
    setErro(null);
    const { pergunta, resposta, ...resto } = dados;
    try {
      await enviarFeedback({ url: URL_INDICE, chave: CHAVE_INDICE }, {
        ...resto, voto, comentario, ...(voto === 'ruim' ? { problema } : {}), ...(comConversa ? { pergunta, resposta } : {}),
      });
      aoEnviar(voto);
      aoFechar();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'O feedback não foi enviado.');
      setEnviando(false);
    }
  };

  return <Janela aberta onOpenChange={(v) => { if (!v) aoFechar(); }} titulo={voto === 'boa' ? 'O que foi bom nesta resposta?' : 'O que deu errado nesta resposta?'}
    descricao="O feedback vai para quem mantém o Sabemos." onCloseAutoFocus={(e) => { e.preventDefault(); origem.current?.focus(); }}>
    <form className="space-y-4" onSubmit={(e) => void enviar(e)}>
      {voto === 'ruim' && <div className="space-y-1.5">
        <label htmlFor={`${id}-problema`} className="block text-sm text-slate-200">Que tipo de problema você quer comunicar? (opcional)</label>
        <Select id={`${id}-problema`} valor={problema} onChange={setProblema} opcoes={PROBLEMAS} disabled={enviando} className="w-full" />
      </div>}
      <div className="space-y-1.5">
        <label htmlFor={`${id}-texto`} className="block text-sm text-slate-200">Detalhes (opcional)</label>
        <textarea id={`${id}-texto`} value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={LIMITE_FEEDBACK} rows={5} readOnly={enviando}
          placeholder={voto === 'boa' ? 'O que ajudou?' : 'O que você esperava, e o que veio?'} aria-describedby={`${id}-limite`} className="input w-full resize-y" />
        <p id={`${id}-limite`} className="text-xs text-slate-400">{comentario.length.toLocaleString('pt-BR')} de {LIMITE_FEEDBACK.toLocaleString('pt-BR')} caracteres. Não escreva dados pessoais.</p>
      </div>
      <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-300">
        <input type="checkbox" className="mt-1 shrink-0 accent-eco-action" checked={comConversa} onChange={(e) => setComConversa(e.target.checked)} disabled={enviando} />
        <span>Enviar junto a minha pergunta e esta resposta. Sem isso, vão só o voto, o modelo, a tela e o que você escreveu aqui.</span>
      </label>
      {erro && <p role="alert" className="erro text-sm">{erro}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
        <button type="submit" className="btn btn-primary" aria-disabled={enviando || undefined}>{enviando ? 'Enviando…' : 'Enviar'}</button>
      </div>
    </form>
  </Janela>;
}
