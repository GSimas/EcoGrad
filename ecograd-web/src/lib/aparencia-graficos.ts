/*
 * Estilo Cristal: azul, laranja, âmbar e cinza no lugar do limão e dos verdes.
 * Toda cor vem do Scientata Lab (tokens do Minimal: azuis e cinzas-azulados;
 * paleta qualitativa do Simetrics: laranja e cinza; canvas: âmbar e coral).
 * A troca é por cor, então paleta, quadrantes do Radar e tipos da rede mudam juntos.
 */
const CRISTAL_COMUM: Record<string, string> = {
  '#E9A13B': '#F2B35B', '#E56D45': '#E56D45', '#55BADC': '#65B7FB',
  '#53D7D0': '#8F9B95', '#F5BD59': '#FF8A73',
};
const CRISTAL: Record<'claro' | 'escuro', Record<string, string>> = {
  claro: { ...CRISTAL_COMUM, '#B8FF4A': '#2342B8', '#8FCF3E': '#2A4FDA', '#6A7DFF': '#566795',
    '#CBD2CE': '#40558F', '#DEE2DC': '#0B2574', '#4D5954': '#9FB0EE', '#16241F': '#DBE3F8',
    '#0D1C17': '#FFFFFF', '#2C3834': '#CAD5F5', '#FFFFFF': '#0B2574' },
  escuro: { ...CRISTAL_COMUM, '#B8FF4A': '#A9BDFF', '#8FCF3E': '#8BA6FF', '#6A7DFF': '#98A5D1',
    '#CBD2CE': '#B7C2E6', '#DEE2DC': '#E6EBFD', '#4D5954': '#4B5A92', '#16241F': '#232A54',
    '#0D1C17': '#161C38', '#2C3834': '#364273' },
};
const PADRAO_CLARO: Record<string, string> = {
  '#CBD2CE': '#2A3732', '#DEE2DC': '#16241F', '#4D5954': '#6E7B75',
  '#16241F': '#D4D3CB', '#0D1C17': '#F8F7F2', '#2C3834': '#7A827C',
  // O limão some sobre o papel: no claro a marca fala em verde-petróleo.
  '#B8FF4A': '#236E5E', '#FFFFFF': '#2A3732',
};

/** A cor que um traço do Verde Luminoso escuro ganha no tema e estilo atuais. */
export function corDoEstilo(cor: string, claro: boolean, cristal = false): string {
  const tabela = cristal ? CRISTAL[claro ? 'claro' : 'escuro'] : claro ? PADRAO_CLARO : {};
  return tabela[cor.toUpperCase()] ?? cor;
}

/** Adapt drawing styles only. Values, labels, series order, categories and callbacks stay intact. */
export function adaptarGrafico<T>(opcao: T, claro: boolean, reduzir: boolean, cristal = false): T {
  const cor = (v: string) => corDoEstilo(v, claro, cristal);
  const visitar = (v: unknown, chave = ''): unknown => {
    if (typeof v === 'string' && ['color', 'backgroundColor', 'borderColor'].includes(chave)) return v.toUpperCase() === '#FFFFFF' ? v : cor(v);
    if (reduzir && chave === 'animation') return false;
    if (Array.isArray(v)) return v.map(x => visitar(x, chave));
    if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).map(([k,x]) => [k,visitar(x,k)]));
    return v;
  };
  const resultado = visitar(opcao) as Record<string, unknown>;
  if (resultado && Array.isArray(resultado.series)) resultado.series = resultado.series.map((item: Record<string, unknown>) => {
    if (item.type === 'wordCloud') return { ...item, textStyle: { ...(item.textStyle as object), color: cor('#CBD2CE') } };
    if (['scatter', 'bar'].includes(String(item.type))) return { ...item, itemStyle: { borderColor: cor('#CBD2CE'), borderWidth: 1.5, ...(item.itemStyle as object) } };
    return item;
  });
  return resultado as T;
}
