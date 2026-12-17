import { useMemo, type CSSProperties } from 'react';
import { ScrollText } from 'lucide-react';
import { Card, Dica, Expander } from '@/components/ui/primitives';
import { pageUrl } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { descrever, docsDoItem, emComum, itensDoPanorama, type Trecho } from '@/lib/panorama-recorte';
import type { ItemRecorte } from '@/lib/recorte';
import { useSabemosStore } from '@/stores/useSabemosStore';
import type { Documento } from '@/types';

/** A barra da fileira fica sempre à vista (as do Sabemos somem sozinhas): ela diz que há itens ao lado. */
const BARRA_A_VISTA = { '--barra-cor': 'rgb(var(--eco-accent) / .6)' } as CSSProperties;

/** `largo`: o texto ocupa o cartão inteiro e, na tela larga, corre em duas colunas. */
function Texto({ paragrafos, largo = false }: { paragrafos: readonly Trecho[][]; largo?: boolean }) {
  const navegar = useSabemosStore((s) => s.navegarPara);
  return <div className={cn('text-sm leading-relaxed text-slate-200 [&>p:not(:last-child)]:mb-3', largo && 'gap-x-10 lg:columns-2')}>
    {paragrafos.map((p, i) => <p key={i}>{p.map((t, j) => typeof t === 'string' ? t
      : <a key={j} href={pageUrl('busca')} className="text-eco-accent underline-offset-2 hover:underline focus-visible:underline" onClick={(e) => { e.preventDefault(); navegar(t.tipo, t.nome); }}>{t.rotulo ?? t.nome}</a>)}</p>)}
  </div>;
}

function TextoDoItem({ docs, item, largo }: { docs: readonly Documento[]; item: ItemRecorte; largo?: boolean }) {
  const paragrafos = useMemo(() => descrever(docsDoItem(docs, item), item), [docs, item]);
  return <Texto paragrafos={paragrafos} largo={largo} />;
}

/** O que está carregado, em texto: o conjunto e cada item escolhido (pedido do dono, 17/12/2026). */
export function PanoramaRecorte({ docs, colecoes }: { docs: readonly Documento[]; colecoes: readonly string[] }) {
  const recorte = useSabemosStore((s) => s.recorte);
  const itens = useMemo(() => itensDoPanorama(recorte, colecoes), [recorte, colecoes]);
  const varios = itens.length > 1;
  const grupos = useMemo(() => varios ? itens.map((i) => docsDoItem(docs, i)) : [], [docs, itens, varios]);
  const geral = useMemo(() => varios ? [...descrever(docs, null, grupos), emComum(docs, grupos)] : [], [docs, grupos, varios]);
  if (!itens.length || !docs.length) return null;

  return <section aria-labelledby="panorama-recorte" className="space-y-4">
    <div className="flex items-center gap-2">
      <h2 id="panorama-recorte" className="flex items-center gap-2 text-lg font-semibold"><ScrollText size={18} className="shrink-0" aria-hidden="true" /> Panorama do recorte</h2>
      <Dica rotulo="Como ler: panorama do recorte">
        <p>O texto é montado por contagem dos registros carregados, sem IA: o mesmo recorte dá sempre o mesmo texto. O número entre parênteses é quantos registros têm aquele termo; clique em um nome para abrir o dossiê.</p>
        <p>Os temas são os macrotemas atribuídos pelo processamento da base; as palavras-chave vêm do repositório. Ficam de fora os termos que só repetem o nome da coleção. “Aparecem mais” compara a proporção dos registros dos últimos 5 anos com a dos anteriores: pelo menos 3 registros e o dobro da proporção.</p>
        <p>Frequência descreve o que foi depositado e carregado. Não mede qualidade, e os anos mais recentes podem estar incompletos.</p>
      </Dica>
    </div>
    {!varios ? <Card><TextoDoItem docs={docs} item={itens[0]} largo /></Card> : <>
      <Card className="space-y-3"><h3 className="text-base font-semibold">O conjunto</h3><Texto paragrafos={geral} largo /></Card>
      <h3 className="text-base font-semibold">Cada item</h3>
      {/* Recolhidos e lado a lado (pedido do dono, 17/12/2026): uma seleção pode ter dezenas de itens. */}
      <ul aria-label="Cada item do recorte" className="flex items-start gap-3 overflow-x-auto pb-3" style={BARRA_A_VISTA}>
        {itens.map((i, n) => <li key={`${i.tipo}:${i.nome}`} className="min-w-[min(80vw,24rem)] flex-1">
          <Expander lazy titulo={`${i.nome} · ${i.tipo} · ${grupos[n].length.toLocaleString('pt-BR')} ${grupos[n].length === 1 ? 'registro' : 'registros'}`}><TextoDoItem docs={grupos[n]} item={i} /></Expander>
        </li>)}
      </ul>
    </>}
  </section>;
}
