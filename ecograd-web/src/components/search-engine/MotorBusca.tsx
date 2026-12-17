import { useEffect, useMemo } from 'react';
import { Search } from 'lucide-react';
import { Aviso, Dica } from '@/components/ui/primitives';
import { GrupoOpcoes } from '@/components/ui/Tabs';
import { SelectBusca } from '@/components/ui/MultiSelect';
import { Dossie } from './Dossie';
import { JUSTIFICATIVA } from './VisaoEntidade';
import { CarregarDoAcervo } from './CarregarDoAcervo';
import { CoberturaAnalise } from '@/components/results/CoberturaAnalise';
import { useDadosDerivados } from '@/hooks/useDadosDerivados';
import { docsDoTermo } from '@/lib/entities';
import { resolverDocumento } from '@/lib/resultados';
import { useSabemosStore } from '@/stores/useSabemosStore';
import { useSessionField } from '@/hooks/useSessionField';
import { CATEGORIAS, ORIGENS, PAPEIS, TODOS, categoriaDe, categoriaPorId, categoriaTem, etiqueta, idPorRotulo, montarCatalogo, opcoesDoCatalogo, rotuloDe, type Categoria } from '@/lib/busca-categorias';
import { PAPEIS_PESSOA, type TipoBusca } from '@/types';

/** O item que cada aba da busca mostrava; `null` é aba esvaziada de propósito. */
type Lembrado = { tipo: TipoBusca; termo: string; documento?: unknown } | null;
const LEMBRADOS = 'busca.lembrados';
const lembrados = () => (useSabemosStore.getState().ui[LEMBRADOS] ?? {}) as Record<string, Lembrado>;
/** Papel só conta em Pessoas e origem só em Temas: trocar o papel não esquece o item de Tudo. */
const chaveDaAba = (categoria: Categoria, papel: string, origem: string) =>
  categoria === 'pessoas' ? `pessoas:${papel}` : categoria === 'temas' ? `temas:${origem}` : categoria;

/** Motor de busca da coleção carregada (antes "Motor de Busca e Dossiê"; Principal.py:601-1190). */
export function MotorBusca() {
  const { docs, indices } = useDadosDerivados();
  const snaGlobal = useSabemosStore((s) => s.snaGlobal);
  const buscaTipo = useSabemosStore((s) => s.buscaTipo);
  const buscaTermo = useSabemosStore((s) => s.buscaTermo);
  const navegarPara = useSabemosStore((s) => s.navegarPara);
  const colecoes = useSabemosStore((s) => s.programasSelecionados.length + s.cursosTccSelecionados.length);
  // Com um item escolhido (recorte pelo índice), vêm só os registros dele nas coleções em que
  // aparece, e não as coleções inteiras: o título não pode dizer "coleções carregadas".
  const recorteDeItens = useSabemosStore((s) => s.recorte.some((i) => i.tipo !== 'Coleção'));
  const fmt = (n: number) => n.toLocaleString('pt-BR');
  const titulo = recorteDeItens ? 'Motor de busca do recorte'
    : colecoes > 1 ? `Motor de busca das ${fmt(colecoes)} Coleções carregadas` : 'Motor de busca da Coleção';
  const subtitulo = recorteDeItens
    ? `${fmt(docs.length)} ${docs.length === 1 ? 'registro' : 'registros'} de ${fmt(colecoes)} ${colecoes === 1 ? 'coleção' : 'coleções'}, só os do item escolhido`
    : null;

  const referencia = useSabemosStore((s) => s.ui['dossie.documento']);
  const navegarDocumento = useSabemosStore((s) => s.navegarDocumento);
  const candidatos = useMemo(() => buscaTipo === 'Documento' && buscaTermo !== null ? docs.map((doc, indice) => ({ doc, indice })).filter(({ doc }) => doc.titulo === buscaTermo) : [], [docs, buscaTipo, buscaTermo]);

  const [categoriaEscolhida, setCategoria] = useSessionField<Categoria>('busca.categoria', 'tudo');
  const [papel, setPapel] = useSessionField<string>('busca.papel', TODOS);
  const [origem, setOrigem] = useSessionField<string>('busca.origem', TODOS);

  // Chegar num dossiê fora da categoria aberta — por um atalho de papel ou um
  // link antigo — reposiciona a barra em vez de deixá-la mentindo.
  const categoria = buscaTermo !== null && !categoriaTem(categoriaEscolhida, buscaTipo)
    ? categoriaDe(buscaTipo)
    : categoriaEscolhida;

  const catalogo = useMemo(() => montarCatalogo(indices, categoria, papel, origem), [indices, categoria, papel, origem]);
  const opcoes = opcoesDoCatalogo(catalogo);

  const docsAlvo = useMemo(
    () => {
      if (buscaTermo === null) return [];
      if (buscaTipo === 'Documento') { const d = resolverDocumento(docs, buscaTermo, referencia); return d ? [d] : []; }
      return docsDoTermo(indices, buscaTipo, buscaTermo);
    },
    [docs, indices, buscaTipo, buscaTermo, referencia],
  );

  const chave = `${categoria}:${papel}:${origem}`;

  // Cada aba (e cada papel ou origem) lembra o item que mostrava. Vale também para o que
  // chega de fora (um link, a busca do topo): fica guardado na aba em que apareceu.
  const aba = chaveDaAba(categoria, papel, origem);
  useEffect(() => {
    const agora: Lembrado = buscaTermo === null ? null
      : { tipo: buscaTipo, termo: buscaTermo, ...(buscaTipo === 'Documento' && referencia ? { documento: referencia } : {}) };
    const todos = lembrados();
    if (JSON.stringify(todos[aba]) === JSON.stringify(agora)) return;
    useSabemosStore.setState((s) => ({ ui: { ...s.ui, [LEMBRADOS]: { ...todos, [aba]: agora } } }));
  }, [aba, buscaTipo, buscaTermo, referencia]);

  /**
   * Trocar de aba não apaga o dossiê (2026-12-17). Volta o item que a aba mostrava; numa aba
   * ainda não visitada, fica o item atual se ele cabe nela (a palavra-chave de Tudo segue
   * em Temas), senão a aba abre vazia. Item que não existe mais na análise não volta.
   */
  const irPara = (cat: Categoria, pap: string, ori: string) => {
    const existe = (x: { tipo: TipoBusca; termo: string }) => montarCatalogo(indices, cat, pap, ori).has(rotuloDe(x.tipo, x.termo, indices));
    const salvo = lembrados()[chaveDaAba(cat, pap, ori)];
    const atual: Lembrado = buscaTermo === null ? null : { tipo: buscaTipo, termo: buscaTermo, documento: referencia };
    const alvo = salvo !== undefined ? salvo : atual;
    const fica = alvo && existe(alvo) ? alvo : null;
    useSabemosStore.setState((s) => ({ buscaTipo: fica?.tipo ?? s.buscaTipo, buscaTermo: fica?.termo ?? null, ui: { ...s.ui, 'dossie.documento': fica?.documento } }));
  };
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        {/* Como usar a busca: numa dica "i" ao lado do título, e não num aviso que ocupa a página. */}
        <div className="flex items-center gap-2">
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Search size={22} /> {titulo}
          </h1>
          <Dica rotulo="Como usar o Motor de Busca"><p>Escolha uma categoria, digite parte do nome ou título e confirme uma opção do catálogo. Pessoas reúnem autoria, orientação e coorientação num dossiê só. Em Temas, palavras-chave vêm do autor e macrotemas são classificação da base: rótulos iguais podem representar conjuntos diferentes de trabalhos.</p></Dica>
        </div>
        {subtitulo && <p className="text-sm text-slate-400">{subtitulo}</p>}
      </header>

      {/* `div` e não `Card`: o marco de busca precisa de papel e nome, e é o
          alvo do tour para a troca de item. */}
      <div role="search" aria-label="Escolha do item" className="card space-y-4">
        <GrupoOpcoes
          rotulo="Procurar por"
          opcoes={CATEGORIAS.map((c) => c.rotulo)}
          valor={categoriaPorId(categoria).rotulo}
          onChange={(r) => { const nova = idPorRotulo(r); setCategoria(nova); irPara(nova, papel, origem); }}
        />
        {(categoria === 'pessoas' || categoria === 'temas') && (
          // `key`: de Pessoas para Temas o grupo troca de conteúdo e entra de novo (`.eco-filtro-entra`).
          <div key={categoria} className="eco-filtro-entra"><GrupoOpcoes
            rotulo={categoria === 'pessoas' ? 'Papel no recorte' : 'Origem do tema'}
            opcoes={[...(categoria === 'pessoas' ? PAPEIS : ORIGENS)]}
            valor={categoria === 'pessoas' ? papel : origem}
            onChange={(v) => {
              (categoria === 'pessoas' ? setPapel : setOrigem)(v);
              irPara(categoria, categoria === 'pessoas' ? v : papel, categoria === 'temas' ? v : origem);
            }}
          /></div>
        )}
        <SelectBusca
          key={chave}
          sessionKey={chave}
          rotulo={categoria === 'documentos' ? 'Selecione um documento'
            : categoria === 'pessoas' ? 'Selecione uma pessoa'
              : categoria === 'temas' ? 'Selecione um tema' : 'Selecione qualquer item'}
          opcoes={opcoes}
          valor={buscaTermo !== null ? `${buscaTermo} (${etiqueta(buscaTipo, buscaTermo, indices)})` : null}
          onChange={(v) => {
            const item = v ? catalogo.get(v) : undefined;
            // Sem termo a categoria volta à escolhida; se o dossiê veio de um link de outra, o campo seria
            // recriado no meio da digitação. Quem edita o campo fica na categoria que está vendo.
            setCategoria(categoria);
            navegarPara(item?.tipo ?? buscaTipo, item?.nome ?? null);
          }}
        />
      </div>


      {buscaTermo !== null && docsAlvo.length === 0 && candidatos.length <= 1 && <>
        <Aviso tipo="aviso">Nenhum documento associado a &quot;{buscaTermo}&quot; nesta base.</Aviso>
        {/* Pessoa que não está na análise (um autor da produção da CAPES, por exemplo): o acervo pode tê-la. */}
        {(buscaTipo === 'Pessoa' || (PAPEIS_PESSOA as readonly string[]).includes(buscaTipo))
          && <CarregarDoAcervo tipo={buscaTipo} termo={buscaTermo} registrosNaAnalise={0} />}
      </>}

      {candidatos.length > 1 && <section className="space-y-3" aria-label="Escolher registro do título">
        <h2 className="text-lg font-semibold">Este título aparece em {candidatos.length} registros</h2>
        <p className="text-sm text-slate-300">Escolha pela coleção, ano, autoria e fonte. Os registros não foram fundidos.</p>
        <div className="space-y-2">{candidatos.map(({ doc, indice }) => <button type="button" key={indice} className="btn flex w-full flex-col items-start text-left" aria-pressed={docsAlvo[0] === doc} onClick={() => navegarDocumento(indice)}><span>{doc.programa_origem || 'Origem não informada'} · {doc.ano ?? 'Sem ano'}</span><span>{doc.autores.join('; ') || 'Autoria não informada'}</span><span className="break-all text-xs">{doc.url || 'Sem link de fonte'}</span></button>)}</div>
      </section>}
      {buscaTermo !== null && docsAlvo.length > 0 && (
        <div className="space-y-6">
          {/* O que o dossiê reúne e a cobertura do recorte ficam numa dica "i" ao lado do título. */}
          <div className="flex items-start gap-2">
            <h2 className="break-words text-xl font-semibold">{buscaTipo}: {buscaTermo || 'Trabalho sem título'}</h2>
            {buscaTipo !== 'Documento' && <CoberturaAnalise docs={docsAlvo} emDica introducao={JUSTIFICATIVA[buscaTipo]} />}
          </div>

          <Dossie
            termo={buscaTermo}
            tipo={buscaTipo}
            docsAlvo={docsAlvo}
            dadosCompletos={docs}
            snaGlobal={snaGlobal}
          />
        </div>
      )}
    </div>
  );
}
