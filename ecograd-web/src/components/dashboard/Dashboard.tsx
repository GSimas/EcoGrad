import { Suspense, useMemo } from 'react';
import { BookOpenText, Layers, Library, Trophy } from 'lucide-react';
import { BlocoEmJanela } from '@/components/ui/BlocoEmJanela';
import { Carrossel } from '@/components/ui/Carrossel';
import { Tabs } from '@/components/ui/Tabs';
import { AnalisesOcultas, Kpi, Expander } from '@/components/ui/primitives';
import type { AnaliseOculta } from '@/lib/relevancia';
import { Destaques } from './Destaques';
import { FichaTecnica } from './FichaTecnica';
import { useDadosDerivados } from '@/hooks/useDadosDerivados';
import { rotuloAnaliseAtiva, useSabemosStore } from '@/stores/useSabemosStore';
import { Trabalhos } from '@/components/results/Trabalhos';
import { CoberturaAnalise } from '@/components/results/CoberturaAnalise';
import { CoberturaTemporal } from '@/components/results/CoberturaTemporal';
import { PainelRelacionados } from '@/components/results/Relacoes';
import { relacionados } from '@/lib/resultados';
import { ComparacaoColecoes, TiposFontePorColecao } from './ComparacaoColecoes';
import { resumoRegistros, periodoTexto } from '@/lib/resultados';
import { RecorteAtivo } from '@/components/layout/RecorteAtivo';
import { configProducaoCapes } from '@/lib/config-indice';
import { programasDasColecoes } from '@/lib/programas-capes';
import { pessoasDoRecorte } from '@/lib/recorte';
import { preguicoso } from '@/lib/preguicoso';

// A produção declarada à CAPES (consulta, validação e lista de obras) só é baixada quando a janela abre:
// o Dashboard precisa apenas da lista de programas ligados, para saber se mostra o botão.
const { Componente: ProducaoDoPrograma, precarregar: precarregarProducao } = preguicoso(
  () => import('@/components/results/ProducaoDoPrograma').then((m) => m.ProducaoDoPrograma));
const { Componente: ProducaoDasPessoas } = preguicoso(
  () => import('@/components/results/ProducaoDoPrograma').then((m) => m.ProducaoDasPessoas));

/** Indicadores e temas à vista; destaques, trabalhos e fontes abrem em janelas a partir de três botões. */
export function Dashboard() {
  const { docs, conjuntos, contagens, niveis } = useDadosDerivados();
  const snaGlobal = useSabemosStore((s) => s.snaGlobal);
  const statusSNA = useSabemosStore((s) => s.statusSNA);
  const rotulo = useSabemosStore(rotuloAnaliseAtiva);

  const recortada = useSabemosStore((s) => s.recorte.some((i) => i.tipo !== 'Coleção'));
  const ppg = useSabemosStore((s) => s.programasSelecionados);
  const tcc = useSabemosStore((s) => s.cursosTccSelecionados);
  const nomes = useMemo(() => [...new Set([...ppg, ...tcc, ...docs.map((d) => d.programa_origem)])].sort(), [docs, ppg, tcc]);
  const cobertura = useMemo(() => resumoRegistros(docs), [docs]);
  const docsPpg = useMemo(() => docs.filter((d) => ppg.includes(d.programa_origem) && !tcc.includes(d.programa_origem)), [docs, ppg, tcc]);
  // Produção declarada à CAPES dos programas ligados pelas teses às coleções de pós selecionadas.
  const producaoCapes = configProducaoCapes();
  const programasCapes = useMemo(() => (producaoCapes ? programasDasColecoes(ppg.filter((n) => !tcc.includes(n))) : []), [producaoCapes, ppg, tcc]);
  // Com pessoas escolhidas no recorte, a produção é só a delas, e não a do programa inteiro (pedido do dono).
  const recorte = useSabemosStore((s) => s.recorte);
  const pessoasCapes = useMemo(() => (producaoCapes ? pessoasDoRecorte(recorte) : []), [producaoCapes, recorte]);

  /**
   * Colunas que o mapa de cobertura teria. Com uma só, o heatmap vira uma
   * tira e o gráfico de volume, uma barra: os números já estão na cobertura
   * em texto, logo acima. Um único ano não permite intervalo contínuo, então
   * `resumoRegistros` basta para decidir sem refazer o cálculo do mapa.
   */
  const colunasCobertura = cobertura.anos + (cobertura.semAno > 0 ? 1 : 0);
  const ocultas: AnaliseOculta[] = [
    ...(colunasCobertura > 1 ? [] : [{
      nome: 'Cobertura de metadados por ano',
      motivo: colunasCobertura === 0 ? 'não há registros a mapear' : 'os registros cabem em uma única coluna do mapa',
    }]),
    ...(nomes.length > 1 ? [] : [{
      nome: 'Comparar coleções',
      motivo: 'há uma só coleção no recorte, sem par a comparar',
    }]),
  ];

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">{recortada ? 'Explore o recorte selecionado' : 'Explore a produção das coleções'}</h1>
        <p className="text-sm text-slate-400">Base: {rotulo}</p>
      </header>

      <RecorteAtivo />

      {/* Indicadores num carrossel lateral; a cobertura do recorte vira a dica "i" do cabeçalho. */}
      <Carrossel rotulo="Indicadores do recorte" cabecalho={<CoberturaAnalise docs={docs} emDica />}>
        <Kpi vidro rotulo="Registros carregados" valor={docs.length} detalhe="Não necessariamente trabalhos únicos" />
        <Kpi vidro
          rotulo="Trabalhos únicos"
          valor={cobertura.trabalhosUnicos}
          detalhe={`${cobertura.comFonte - cobertura.fontesDistintas} registros repetem um link`}
          ajuda="Links distintos do repositório somados aos registros sem link, que não são deduplicáveis e contam um cada. Nada é fundido por semelhança de título; não é deduplicação científica."
        />
        <Kpi vidro rotulo={recortada ? 'Coleções de origem' : 'Coleções selecionadas'} valor={nomes.length}
          detalhe={recortada ? 'Baixadas para alcançar o recorte' : undefined} />
        <Kpi vidro rotulo="Período observado" valor={periodoTexto(cobertura)} detalhe={`${cobertura.semAno} registros sem ano`} />
        <Kpi vidro rotulo="Resumos disponíveis" valor={`${cobertura.comResumo}/${docs.length}`} />
        <Kpi vidro
          rotulo="Autores"
          valor={conjuntos.autores.size}
          detalhe="Nomes distintos na autoria"
          ajuda="Contagem de nomes, não de pessoas: homônimos colapsam num nome só e grafias diferentes da mesma pessoa contam separado."
        />
        <Kpi vidro
          rotulo="Orientadores"
          valor={conjuntos.orientadores.size}
          detalhe="Nomes distintos na orientação"
          ajuda="Contagem de nomes, não de pessoas. Quem também coorienta aparece nos dois blocos."
        />
        <Kpi vidro
          rotulo="Coorientadores"
          valor={conjuntos.coorientadores.size}
          detalhe="Nomes distintos na coorientação"
          ajuda="Contagem de nomes, não de pessoas. Quem também orienta aparece nos dois blocos."
        />
        <Kpi vidro
          rotulo="Palavras-chave"
          valor={conjuntos.keywords.size}
          detalhe="Termos distintos declarados"
          ajuda="Termos como vieram da base, sem unificação de sinônimos, plural ou grafia."
        />
        <Kpi vidro
          rotulo="Macrotemas"
          valor={contagens.macrotemas.size}
          detalhe="Classes atribuídas pelo pipeline"
          ajuda="Macrotemas são atribuídos por `pipeline_ufsc.py` (NMF + Gemini), não declarados pelos autores."
        />
      </Carrossel>

      {/* Os blocos longos viram botões: a página mostra o essencial e cada
          leitura detalhada abre numa janela, sem empurrar o resto para baixo. */}
      <div role="group" aria-label="Aprofundar a análise" className="grid gap-3 md:grid-cols-3">
        <BlocoEmJanela titulo="Destaques do Ecossistema" elemento={rotulo} icone={<Trophy size={20} aria-hidden="true" />}
          descricao="Rankings por volume, genealogia acadêmica, intermediação e diagrama radial.">
          <Destaques
            docs={docs}
            snaGlobal={snaGlobal}
            contagens={contagens}
            conjuntos={conjuntos}
            niveis={niveis}
            statusSNA={statusSNA}
            semCabecalho
          />
        </BlocoEmJanela>
        {/* Uma janela, três abas (pedido do dono): a lista de trabalhos, os temas e os orientadores. */}
        <BlocoEmJanela titulo="Trabalhos, temas e orientadores" elemento={rotulo} icone={<BookOpenText size={20} aria-hidden="true" />}
          descricao={`${docs.length.toLocaleString('pt-BR')} registros para ler, ${relacionados(docs, 'Palavra-chave').length.toLocaleString('pt-BR')} temas e ${relacionados(docs, 'Orientador').length.toLocaleString('pt-BR')} orientadores do recorte.`}>
          <Tabs chaveSessao="dashboard.leituras" abas={[
            { valor: 'trabalhos', rotulo: 'Trabalhos', conteudo: <Trabalhos docs={docs} sessionKey="dashboard.trabalhos" mostrarResumo={false} semCabecalho /> },
            { valor: 'temas', rotulo: 'Temas', conteudo: <PainelRelacionados docs={docs} tipo="Palavra-chave" titulo="Temas do recorte" porColecao /> },
            { valor: 'orientadores', rotulo: 'Orientadores', conteudo: <PainelRelacionados docs={docs} tipo="Orientador" titulo="Orientadores do recorte" porColecao /> },
          ]} />
        </BlocoEmJanela>
        {producaoCapes && pessoasCapes.length > 0 ? <BlocoEmJanela titulo="Produção declarada à CAPES" elemento={rotulo} icone={<Library size={20} aria-hidden="true" />} precarregar={precarregarProducao}
          descricao={`Artigos, anais, livros e capítulos declarados à CAPES de 2017 a 2024 com ${pessoasCapes.length === 1 ? pessoasCapes[0].nome : `alguma das ${pessoasCapes.length} pessoas do recorte`} na autoria.`}>
          <Suspense fallback={<p className="text-sm text-slate-300">Abrindo a produção declarada à CAPES…</p>}>
            <ProducaoDasPessoas config={producaoCapes} pessoas={pessoasCapes} />
          </Suspense>
        </BlocoEmJanela>
        : producaoCapes && programasCapes.length > 0 && <BlocoEmJanela titulo="Produção declarada à CAPES" elemento={rotulo} icone={<Library size={20} aria-hidden="true" />} precarregar={precarregarProducao}
          descricao={`Artigos, anais, livros e capítulos que ${programasCapes.length === 1 ? `${programasCapes[0].nomeCapes ?? 'o programa'} declarou` : `os ${programasCapes.length} programas declararam`} à CAPES de 2017 a 2024, pela ligação das teses.`}>
          <Suspense fallback={<p className="text-sm text-slate-300">Abrindo a produção declarada à CAPES…</p>}>
            <div className="space-y-6">{programasCapes.map((p) => <ProducaoDoPrograma key={p.codigo} config={producaoCapes} programa={p} recortada={recortada} />)}</div>
          </Suspense>
        </BlocoEmJanela>}
        <BlocoEmJanela titulo="Fontes, cobertura e comparação das coleções" elemento={rotulo} icone={<Layers size={20} aria-hidden="true" />}
          descricao="Contexto institucional, tipos de fonte, cobertura de metadados por ano e comparação entre coleções.">
          <div className="space-y-6">
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Fontes e contexto institucional</h2>
              {tcc.length > 0 && <p className="text-sm text-slate-300">O catálogo de TCCs inclui graduação ou especialização; há {tcc.length} {tcc.length === 1 ? 'coleção selecionada' : 'coleções selecionadas'}. Essas coleções não recebem nota de programa CAPES. Tipos inconsistentes ou “Outros” são mantidos como registrados na base.</p>}
              {ppg.length > 0 ? <section aria-labelledby="fontes-capes" className="space-y-2"><h3 id="fontes-capes" className="text-base font-semibold">Vínculos CAPES e síntese por IA</h3><FichaTecnica docs={docsPpg} programas={ppg.filter((n) => !tcc.includes(n))} /></section> : <p className="text-sm text-slate-300">Não há coleção de pós-graduação selecionada para a ficha institucional. O Panorama UFSC completo continua disponível no menu.</p>}
            </section>
            {/* Abertos, sem recolher (pedido do dono): a janela já é o lugar do detalhe. */}
            <section aria-labelledby="fontes-tipos" className="space-y-2">
              <h3 id="fontes-tipos" className="text-base font-semibold">Tipos e repetições de fonte por coleção</h3>
              <TiposFontePorColecao docs={docs} nomes={nomes} />
            </section>
            {colunasCobertura > 1 && <section aria-labelledby="fontes-cobertura" className="space-y-2">
              <h3 id="fontes-cobertura" className="text-base font-semibold">Cobertura de metadados por ano</h3>
              <CoberturaTemporal docs={docs} />
            </section>}
            <div className="space-y-2">
              {nomes.length > 1 && <Expander titulo="Comparar coleções" lazy>
                <ComparacaoColecoes docs={docs} nomes={nomes} tcc={tcc} ppg={ppg} />
              </Expander>}
            </div>
            <AnalisesOcultas itens={ocultas} />
          </div>
        </BlocoEmJanela>
      </div>
    </div>
  );
}
