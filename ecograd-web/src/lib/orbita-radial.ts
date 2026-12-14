/**
 * Desenho radial da órbita (ECharts): o foco no centro, os vizinhos num círculo,
 * agrupados em arcos por grupo (cor) e, dentro do arco, do mais ao menos ligado.
 * Raios retos levam do foco a cada vizinho; curvas por dentro ligam vizinhos entre si.
 * Posições fixas, calculadas aqui: nada se mexe sozinho, e o mesmo foco desenha igual.
 */
import type { EChartsOption } from 'echarts';
import { TEMA_GRAFICO } from '@/lib/tema-grafico';
import type { RedeProximidade } from '@/lib/orbit';

const RAIO = 100;
const SIMBOLO: Record<string, string> = {
  diamond: 'diamond',
  square: 'rect',
  triangle: 'triangle',
  dot: 'circle',
  star: 'path://M50 0L61 35H98L68 57L79 91L50 70L21 91L32 57L2 35H39Z',
};
// O ECharts enquadra a caixa dos nós, e não o círculo. Com um vizinho só (ou dois do mesmo grupo,
// em cima e embaixo), a caixa tinha largura ~6e-15 (cos(-π/2)·100) e a escala x ia a 1e17 ou 324:
// os nós são compensados por 1/escalaX e sumiam. Pior: na troca seguinte de ano, a animação de 1e17
// até ~3 termina em 0 (ponto flutuante) e o gráfico fica só com os rótulos até remontar.
// Duas âncoras invisíveis nos cantos fixam a caixa no círculo inteiro: a escala é a mesma em todo ano.
const ANCORAS = [-RAIO, RAIO].map((v, i) => ({
  id: `\u0000ancora${i}`, name: '', x: v, y: v, symbolSize: 0, label: { show: false }, tooltip: { show: false },
}));
const curto = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

export function opcaoOrbitaRadial(rede: RedeProximidade, foco: string): EChartsOption {
  const pesoComFoco = new Map<string, number>();
  for (const l of rede.links) if (l.source === foco) pesoComFoco.set(l.target, l.peso ?? 1);
  const ordemGrupo = new Map(rede.grupos.map((g, i) => [g.cor, i]));
  const vizinhos = rede.nodes.filter((n) => n.id !== foco).sort((a, b) =>
    (ordemGrupo.get(a.color) ?? 99) - (ordemGrupo.get(b.color) ?? 99)
    || (pesoComFoco.get(b.id) ?? 0) - (pesoComFoco.get(a.id) ?? 0)
    || a.id.localeCompare(b.id, 'pt-BR'));
  // Uma vaga vazia entre grupos separa os arcos.
  const vagas: (string | null)[] = [];
  vizinhos.forEach((n, i) => {
    if (i > 0 && n.color !== vizinhos[i - 1].color && rede.grupos.length) vagas.push(null);
    vagas.push(n.id);
  });
  const angulo = new Map<string, number>();
  vagas.forEach((id, i) => { if (id) angulo.set(id, -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, vagas.length)); });
  const maiorPeso = Math.max(1, ...rede.links.map((l) => l.peso ?? 1));

  const focoNo = rede.nodes.find((n) => n.id === foco);
  const data = [
    ...(focoNo ? [{
      id: foco, name: foco, x: 0, y: 0, tipo: focoNo.tipo, titulo: focoNo.title,
      symbol: SIMBOLO.diamond, symbolSize: 30, itemStyle: { color: '#DEE2DC' }, // o texto mais forte do tema; adaptarGrafico troca no claro
      label: { show: true, position: 'bottom' as const, fontWeight: 'bold' as const, fontSize: 12, formatter: curto(foco, 44) },
    }] : []),
    ...vizinhos.map((n) => {
      const a = angulo.get(n.id) ?? 0;
      const esquerda = Math.cos(a) < 0;
      // Texto ao longo do raio, saindo do círculo; à esquerda, virado para não ficar de cabeça para baixo.
      const graus = (-a * 180) / Math.PI;
      return {
        id: n.id, name: n.id, x: RAIO * Math.cos(a), y: RAIO * Math.sin(a), tipo: n.tipo, titulo: n.title,
        symbol: SIMBOLO[n.shape] ?? 'circle', symbolSize: 8 + 14 * ((pesoComFoco.get(n.id) ?? 1) / maiorPeso),
        itemStyle: { color: n.color },
        label: { show: true, position: esquerda ? 'left' as const : 'right' as const, rotate: esquerda ? graus + 180 : graus, formatter: curto(n.id, 30) },
      };
    }),
    ...ANCORAS,
  ];
  const links = rede.links.map((l) => {
    const raio = l.source === foco || l.target === foco;
    const peso = l.peso ?? 1;
    // O ECharts curva para o mesmo lado da direção origem→destino: orientar toda corda no
    // sentido horário (menos de meia volta) deixa o centro sempre do mesmo lado, e a curva por dentro.
    const volta = (((angulo.get(l.target) ?? 0) - (angulo.get(l.source) ?? 0)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    const [source, target] = raio || volta < Math.PI ? [l.source, l.target] : [l.target, l.source];
    return {
      source, target, value: peso, rotulo: l.rotulo,
      lineStyle: raio
        ? { width: 0.8 + 4 * (peso / maiorPeso), curveness: 0, opacity: 0.45 }
        : { width: 0.6 + 2.5 * (peso / maiorPeso), curveness: -0.3, opacity: 0.3 },
    };
  });

  return {
    tooltip: {
      formatter: (params: unknown) => {
        const p = params as { dataType?: string; data?: Record<string, unknown> };
        if (p.dataType === 'edge') {
          const d = p.data as { source: string; target: string; rotulo?: string };
          return `${d.source}\n${d.target}\n${d.rotulo ?? ''}`;
        }
        return String((p.data as { titulo?: string })?.titulo ?? '');
      },
    },
    legend: { show: false },
    series: [{
      type: 'graph',
      layout: 'none',
      // Margens largas: os nomes saem do círculo para fora.
      left: '22%', right: '22%', top: 90, bottom: 90,
      data, links,
      roam: true,
      scaleLimit: { min: 0.3, max: 8 }, // os mesmos limites dos botões (OrbitaGrafo)
      label: { color: TEMA_GRAFICO.texto, fontSize: 11 },
      lineStyle: { color: TEMA_GRAFICO.eixo },
      emphasis: { focus: 'adjacency', label: { show: true, fontSize: 12 }, lineStyle: { opacity: 0.9 } },
    }],
  };
}
