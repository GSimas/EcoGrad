import { Select } from '@/components/ui/Select';
import { useAparencia } from '@/services/aparencia';
import { corDoEstilo } from '@/lib/aparencia-graficos';
import { useSessionField } from '@/hooks/useSessionField';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Grafico } from '@/components/ui/Chart';
import { opcaoOrbitaRadial } from '@/lib/orbita-radial';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Maximize2, Pause, Play, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { Card } from '@/components/ui/primitives';
import { gerarOrbita, type ModoOrbita } from '@/lib/orbit';
import type { Documento, TipoBusca } from '@/types';

const MODOS: { valor: ModoOrbita; rotulo: string }[] = [
  { valor: 'pessoas', rotulo: 'Pessoas' },
  { valor: 'temas', rotulo: 'Temas' },
  { valor: 'trabalhos', rotulo: 'Trabalhos semelhantes' },
];
/** O ponto de partida de cada tipo: o que mais diz sobre ele. */
/** Câmera do ECharts (`roam`): `center` em coordenadas do desenho; `null` volta ao centro do círculo, o foco. */
type Camera = { center?: (number | string)[] | null; zoom?: number };
interface InstanciaOrbita { getOption: () => { series?: Camera[] }; setOption: (o: { series: Camera[] }) => void; getDom: () => HTMLElement }
/** No celular o desenho (560 px) é mais largo que a tela e rola de lado: centraliza a faixa, e o foco fica no meio. */
const centralizarFaixa = (g: InstanciaOrbita) => {
  const faixa = g.getDom().closest<HTMLElement>('.overflow-x-auto');
  if (faixa) faixa.scrollLeft = (faixa.scrollWidth - faixa.clientWidth) / 2;
};
const ZOOM_MIN = 0.3;
const ZOOM_MAX = 8;

const modoInicial = (tipo: TipoBusca): ModoOrbita =>
  tipo === 'Documento' ? 'trabalhos' : tipo === 'Palavra-chave' || tipo === 'Macrotema' ? 'temas' : 'pessoas';

/**
 * Órbita de Relacionamentos: a rede de proximidade do elemento (lib/orbit.ts), com
 * player temporal. Ligações diretas com peso, grupos por cor, resumo em texto acima
 * do desenho e clique para abrir o dossiê do vizinho.
 */
export function OrbitaGrafo({ docs, termoFoco, tipoBusca, onSelecionarNo }: {
  docs: readonly Documento[];
  termoFoco: string;
  tipoBusca: TipoBusca;
  onSelecionarNo?: (id: string, tipo: string) => void;
}) {
  const { reduzir, claro, estilo } = useAparencia();
  const idModo = useId();
  const idMinimo = useId();
  // Anos do foco até o fim da base: a rede pode crescer depois do último trabalho dele.
  const { anoMin, anoMax } = useMemo(() => {
    const anos = (d: Documento) => (d.ano !== null && Number.isFinite(d.ano) ? (d.ano as number) : 0);
    const daBase = docs.map(anos).filter((a) => a > 0);
    const doFoco = docs.filter((d) => d.titulo === termoFoco || d.autores.includes(termoFoco) || d.orientador === termoFoco
      || d.co_orientadores.includes(termoFoco) || d.palavras_chave.includes(termoFoco) || d.macrotema === termoFoco).map(anos).filter((a) => a > 0);
    const max = daBase.length ? Math.max(...daBase) : new Date().getFullYear();
    return { anoMin: doFoco.length ? Math.min(...doFoco) : max, anoMax: max };
  }, [docs, termoFoco]);

  const [modo, setModo] = useSessionField<ModoOrbita>(`orbita.modo.${tipoBusca}`, modoInicial(tipoBusca));
  const [minimo, setMinimo] = useSessionField('orbita.minimo', 1);
  const [anoLimite, setAnoLimite] = useSessionField('orbita.ano', anoMax);
  const [tocando, setTocando] = useState(false);
  useEffect(() => {
    setAnoLimite((ano) => Math.min(anoMax, Math.max(anoMin, ano)));
    setTocando(false);
  }, [termoFoco, anoMin, anoMax]);
  useEffect(() => { if (reduzir) setTocando(false); }, [reduzir]);

  // Player temporal: avança um ano a cada 700ms e para no último.
  useEffect(() => {
    if (!tocando || reduzir) return undefined;
    const id = window.setInterval(() => {
      setAnoLimite((atual) => {
        if (atual >= anoMax) { setTocando(false); return anoMax; }
        return atual + 1;
      });
    }, 700);
    return () => window.clearInterval(id);
  }, [tocando, anoMax, reduzir]);

  const rede = useMemo(() => gerarOrbita(docs, termoFoco, { modo, anoLimite, minimo }), [docs, termoFoco, modo, anoLimite, minimo]);
  const option = useMemo(() => opcaoOrbitaRadial(rede, termoFoco), [rede, termoFoco]);
  const tipoDe = useMemo(() => new Map(rede.nodes.map((n) => [n.id, n.tipo])), [rede]);
  const temLinhaDoTempo = anoMax > anoMin;

  // Os botões mudam `zoom`/`center` da série por `setOption`. O `graphRoam` do ECharts não serve:
  // é `update: 'none'`, só altera o modelo e não redesenha. Arrastar, roda e pinça seguem pelo `roam`.
  const grafico = useRef<InstanciaOrbita | null>(null);
  const camera = (mudar: (atual: { center: number[]; zoom: number }) => Camera) => {
    const g = grafico.current;
    const s = g?.getOption().series?.[0];
    if (!g || !s) return;
    const c = s.center;
    const center = c && typeof c[0] === 'number' && typeof c[1] === 'number' ? [c[0], c[1]] : [0, 0];
    g.setOption({ series: [mudar({ center, zoom: s.zoom ?? 1 })] });
  };
  const zoom = (fator: number) => camera(({ zoom: z }) => ({ zoom: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z * fator)) }));
  // Mesmo sentido da RedeInterativa: "à esquerda" leva o olhar para a esquerda. Passo de 40% do raio, na escala atual.
  const mover = (x: number, y: number) => camera(({ center: [cx, cy], zoom: z }) => ({ center: [cx + (x * 40) / z, cy + (y * 40) / z] }));
  const controles = <div className="flex flex-wrap gap-2" role="group" aria-label="Controles da órbita de relacionamentos">
    {([
      { rotulo: 'Ampliar órbita', Icone: ZoomIn, acao: () => zoom(1.3) },
      { rotulo: 'Reduzir órbita', Icone: ZoomOut, acao: () => zoom(1 / 1.3) },
      { rotulo: 'Restaurar visualização: zoom inicial, foco no centro', Icone: Maximize2, acao: () => {
        camera(() => ({ center: null, zoom: 1 }));
        if (grafico.current) centralizarFaixa(grafico.current);
      } },
      { rotulo: 'Mover à esquerda', Icone: ArrowLeft, acao: () => mover(-1, 0) },
      { rotulo: 'Mover à direita', Icone: ArrowRight, acao: () => mover(1, 0) },
      { rotulo: 'Mover acima', Icone: ArrowUp, acao: () => mover(0, -1) },
      { rotulo: 'Mover abaixo', Icone: ArrowDown, acao: () => mover(0, 1) },
    ]).map(({ rotulo, Icone, acao }) => <button key={rotulo} type="button" className="btn h-11 w-11 px-0" onClick={acao} aria-label={rotulo} title={rotulo}>
      <Icone size={17} aria-hidden="true" />
    </button>)}
  </div>;
  const forca = modo === 'trabalhos' && tipoBusca === 'Documento' ? 'traços em comum' : 'trabalhos em comum';

  return (
    <div className="space-y-3">
      <Card className="grid gap-4 sm:flex sm:flex-wrap sm:items-end">
        <label htmlFor={idModo} className="flex flex-col gap-1 text-xs text-slate-400">
          Ver conexões com
          <Select id={idModo} aria-label="Ver conexões com" valor={modo} onChange={(v) => setModo(v as ModoOrbita)} opcoes={MODOS} />
        </label>
        <label htmlFor={idMinimo} className="flex flex-col gap-1 text-xs text-slate-400">
          Ligação mínima
          <Select id={idMinimo} aria-label="Ligação mínima" valor={String(minimo)} onChange={(v) => setMinimo(Number(v))}
            opcoes={[1, 2, 3, 5].map((n) => ({ valor: String(n), rotulo: n === 1 ? `Todas` : `${n} ou mais ${forca}` }))} />
        </label>
        {temLinhaDoTempo ? <>
          <div className="flex items-center gap-2">
            <button type="button" className="btn" disabled={reduzir} title={reduzir ? 'Movimento reduzido: ajuste o ano manualmente' : undefined} onClick={() => setTocando((v) => !v)}>
              {tocando ? <Pause size={14} /> : <Play size={14} />}
              {tocando ? 'Pausar evolução' : 'Reproduzir evolução'}
            </button>
            <button type="button" className="btn" onClick={() => { setTocando(false); setAnoLimite(anoMin); }}>
              <RotateCcw size={14} /> Reiniciar
            </button>
          </div>
          <label className="flex min-w-0 w-full sm:min-w-[220px] sm:flex-1 flex-col gap-1 text-xs text-slate-400">
            Recorte temporal: até <span className="font-semibold text-eco-accent">{anoLimite}</span>
            <input type="range" min={anoMin} max={anoMax} value={anoLimite} className="accent-eco-accent"
              onChange={(e) => { setTocando(false); setAnoLimite(Number(e.target.value)); }} />
          </label>
        </> : <p className="text-xs text-slate-400">
          Recorte temporal indisponível: os trabalhos do foco estão todos em {anoMin}, então não há evolução a percorrer.
        </p>}
      </Card>

      <div className="space-y-2 text-sm text-slate-300">
        {rede.resumo.map((frase) => <p key={frase}>{frase}</p>)}
        {rede.grupos.length > 0 && <ul aria-label="Grupos da rede" className="flex flex-wrap gap-2">
          {rede.grupos.map((g) => <li key={g.rotulo} className="flex items-center gap-1.5 rounded-full border border-eco-border px-2.5 py-1 text-xs">
            <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: corDoEstilo(g.cor, claro, estilo === 'cristal') }} />
            {g.rotulo} ({g.membros})
          </li>)}
        </ul>}
      </div>

      {rede.nodes.length > 1 ? <Card>
        <Grafico mesclar descricaoEmDica altura={640} larguraMinima={560} option={option} rodape={controles}
          onReady={(eci) => { grafico.current = eci as InstanciaOrbita; centralizarFaixa(grafico.current); }}
          onEvents={{ click: (params: unknown) => {
            const p = params as { dataType?: string; data?: { name?: string } };
            const nome = p.data?.name;
            if (p.dataType === 'node' && nome && nome !== termoFoco) onSelecionarNo?.(nome, tipoDe.get(nome) ?? '');
          } }}
          leitura={{
            titulo: 'Órbita de relacionamentos',
            descricao: `Gráfico radial até ${anoLimite}: o foco no centro; os vizinhos num círculo, agrupados por cor e, dentro de cada arco, do mais ao menos ligado. Raios retos: ${forca} com o foco (espessura e tamanho do nó). Curvas por dentro: vizinhos que se ligam entre si. Cor: grupo detectado entre os vizinhos (cinza, sem grupo). Clique num nó para abrir o dossiê dele. Arraste para mover; roda do mouse ou pinça para aproximar; os botões abaixo do desenho fazem o mesmo pelo teclado, e o de restaurar volta ao foco no centro.`,
            linhas: rede.links.map((l) => ({ origem: l.source, destino: l.target, peso: l.peso ?? 1 })).sort((a, b) => b.peso - a.peso),
            colunas: [{ chave: 'origem', rotulo: 'Origem' }, { chave: 'destino', rotulo: 'Destino' }, { chave: 'peso', rotulo: `Força (${forca})` }],
            contexto: { modo, anoLimite, ligacaoMinima: minimo },
          }} />
      </Card> : <p className="text-sm text-slate-400">Nenhuma ligação até {anoLimite} com esse filtro.</p>}
    </div>
  );
}
