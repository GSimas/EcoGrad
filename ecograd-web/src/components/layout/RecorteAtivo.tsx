import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Layers, Scissors } from 'lucide-react';
import { ampliarParaColecoesInteiras } from '@/services/abrir-item';
import { useEcoGradStore } from '@/stores/useEcoGradStore';
import { carregarCobertura } from '@/lib/colecoes';
import { ORCAMENTO_DOWNLOAD_BYTES } from '@/lib/busca-global';
import { Confirmacao } from './Janela';

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

/**
 * O que a análise cobre quando a busca escolheu itens específicos. As coleções
 * inteiras foram baixadas para alcançá-los, mas apresentá-las como se fossem o
 * recorte responderia uma pergunta que ninguém fez — daí o aviso e o caminho de
 * volta explícito.
 */
export function RecorteAtivo({ compacto = false }: { compacto?: boolean }) {
  const recorte = useEcoGradStore((s) => s.recorte);
  const docs = useEcoGradStore((s) => s.docs.length);
  const carregando = useEcoGradStore((s) => s.carregando);
  const programas = useEcoGradStore((s) => s.programasSelecionados);
  const cursosTcc = useEcoGradStore((s) => s.cursosTccSelecionados);
  const origem = useEcoGradStore((s) => s.origemRecorte);
  const incompleto = useEcoGradStore((s) => s.recorteIncompleto);
  const colecoes = programas.length + cursosTcc.length;
  const itens = recorte.filter((i) => i.tipo !== 'Coleção');
  // Mesma chave das outras telas: a prévia das coleções vem uma vez por sessão.
  const cobertura = useQuery({ queryKey: ['colecoes-cobertura', 5], queryFn: ({ signal }) => carregarCobertura(signal), enabled: itens.length > 0, staleTime: Infinity, retry: 1 });
  /** Quanto ampliar baixa. Pelo índice, as coleções do recorte podem ser muitas (109 para "educação"). */
  const bytes = useMemo(() => {
    if (!cobertura.data) return null;
    const ppg = new Set(programas);
    const tcc = new Set(cursosTcc);
    const achadas = cobertura.data.colecoes.filter((c) => (c.tipo === 'ppg' ? ppg : tcc).has(c.nome));
    // Sem o tamanho de todas, um total parcial enganaria mais do que ajuda.
    return achadas.length === colecoes ? achadas.reduce((t, c) => t + c.downloadBytes, 0) : null;
  }, [cobertura.data, programas, cursosTcc, colecoes]);
  const [confirmando, setConfirmando] = useState(false);
  if (itens.length === 0) return null;

  const mib = bytes === null ? null : bytes / 1024 / 1024;
  // Acima do orçamento, ampliar pergunta antes: é o mesmo limite que a busca respeita ao abrir o item.
  const pesado = bytes !== null && bytes > ORCAMENTO_DOWNLOAD_BYTES;
  const inteiras = (
    <>
      <button type="button" className="btn text-xs" disabled={carregando} onClick={() => (pesado ? setConfirmando(true) : ampliarParaColecoesInteiras())}
        title="Recarrega as mesmas coleções sem o recorte, para comparar o item com o restante da produção">
        <Layers size={13} className="shrink-0" /> Analisar {plural(colecoes, 'coleção inteira', 'coleções inteiras')}{mib !== null && ` · ~${mib.toFixed(1)} MiB`}
      </button>
      <Confirmacao aberta={confirmando} onOpenChange={setConfirmando} titulo="Baixar as coleções inteiras?"
        rotulo={`Baixar ~${mib?.toFixed(1) ?? ''} MiB`} onConfirmar={ampliarParaColecoesInteiras}
        descricao={`São ${plural(colecoes, 'coleção', 'coleções')}, ~${mib?.toFixed(1) ?? ''} MiB comprimidos: mais que os ${ORCAMENTO_DOWNLOAD_BYTES / 1024 / 1024} MiB que o EcoGrad baixa sem perguntar. Em celulares, o carregamento e a análise podem ficar lentos.`} />
    </>
  );
  // O índice devia ter servido o recorte e não serviu: a análise é menor que a busca, sem que alguém tenha escolhido isso.
  const aviso = incompleto && (
    <p role="note" className="mt-2 text-xs leading-relaxed text-amber-200">
      O índice do acervo não serviu o recorte ({incompleto.motivo}), e {plural(incompleto.omitidas, 'coleção ficou', 'coleções ficaram')} de fora
      para não passar de {ORCAMENTO_DOWNLOAD_BYTES / 1024 / 1024} MiB de download: os números são menores que os da busca. Carregar o item de novo pela busca tenta o índice outra vez.
    </p>
  );

  if (compacto) {
    return (
      <div className="mt-2 border-t border-eco-accent/30 pt-2">
        <p className="flex items-center gap-1.5 text-xs text-slate-300"><Scissors size={12} className="shrink-0" /> Recorte da análise</p>
        <ul className="mt-1 max-h-32 space-y-1 overflow-y-auto overscroll-contain pr-1">
          {itens.map((i) => <li key={`${i.tipo}:${i.nome}`} className="break-words text-xs text-eco-accent">{i.nome} <span className="text-slate-400">· {i.tipo}</span></li>)}
        </ul>
        {aviso}
        <div className="mt-2">{inteiras}</div>
      </div>
    );
  }

  return (
    <section className="card border-eco-accent/40 bg-eco-accent/5" aria-label="Recorte da análise">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100"><Scissors size={14} className="shrink-0" /> Análise recortada</h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-200">
        Tudo nesta página descreve apenas {plural(docs, 'documento', 'documentos')} de {plural(itens.length, 'item escolhido', 'itens escolhidos')} na busca
        {colecoes > 0 && (origem === 'indice'
          ? <> — servidos pelo índice do acervo, das {plural(colecoes, 'coleção', 'coleções')} em que aparecem, sem baixá-las inteiras</>
          : <> — e não {plural(colecoes, 'a coleção inteira', 'as coleções inteiras')} que precisaram ser baixadas para alcançá-los</>)}.
      </p>
      {aviso}
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {itens.map((i) => (
          <li key={`${i.tipo}:${i.nome}`} className="inline-flex max-w-full items-center gap-1 rounded-full border border-eco-accent/40 bg-eco-accent/10 px-2.5 py-1 text-xs text-eco-accent">
            <span className="min-w-0 break-words">{i.nome}</span>
            <span className="shrink-0 text-[.65rem] text-slate-400">{i.tipo}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">
        Indicadores comparativos — rede, tendências, similaridade — comparam o recorte com ele mesmo. Para situar o item no conjunto da produção, carregue as coleções inteiras.
      </p>
      <div className="mt-3">{inteiras}</div>
    </section>
  );
}
