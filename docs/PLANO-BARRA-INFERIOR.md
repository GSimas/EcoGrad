# Plano · Barra inferior e páginas que deslizam

Data: 2026-12-13. Estado: etapas 1 a 4 concluídas (2026-12-13).
Referência: Scientata Lab, `apps/lab/src/platform/shell/` (`bottom-nav.tsx`, `shell-tabs.tsx`,
`shell-tabs.module.css`, `use-tab-swipe.ts`).

## Objetivo

Trocar a barra lateral por uma barra inferior central, de vidro, com cinco abas. As páginas ficam lado a lado
num trilho que desliza na horizontal ao trocar de aba, para a navegação parecer um espaço contínuo e não uma
sequência de telas que trocam de uma vez.

| Ordem | Aba | Ícone (lucide) | Conteúdo | Endereço |
|---|---|---|---|---|
| 1 | Home | `House` | Apresentação atual: Buscar / Conversar e a escolha de coleções | `#/inicio` |
| 2 | Dashboard | `LayoutDashboard` | Dashboard atual | `#/dashboard` |
| 3 | Motor de Busca | `Search` | Motor de Busca atual | `#/busca` |
| 4 | Análise avançada | `Microscope` | Análise avançada atual, com as suas abas internas | `#/avancada` (e `exploracao`, `foresight`, `memetica`) |
| 5 | Configurações | `Settings` | Três blocos: Sobre, Configurações, Exportações | `#/ajustes` (nova) |

Os endereços atuais continuam valendo: link salvo, histórico e o botão Voltar não mudam de comportamento.

## Decisões propostas

Estas são recomendações; cada uma precisa do seu "sim" antes da etapa que depende dela.

1. **Aba sem coleção escolhida.** Dashboard, Motor de Busca e Análise avançada mostram um convite curto
   ("Escolha coleções para explorar…") com um botão que desliza para a Home. Ícones desabilitados quebrariam a
   continuidade e não dizem o porquê.
2. **Escolha de coleções fica na Home**, onde já está hoje. A rota aposentada `selecao` continua caindo na Home.
3. **Análise ativa** (coleções carregadas, contagem, recorte), que hoje mora no topo da lateral, vira uma faixa
   compacta no topo das abas de análise, com o mesmo `RecorteAtivo`. Recolhida, fica numa linha.
4. **Janelas abertas** (Destaques, Trabalhos para ler etc.) fecham ao trocar de aba. O Scientata faz a janela
   deslizar junto com a aba (`window-motion.ts`, 254 linhas); para o EcoGrad não vale o custo agora.
5. **Gesto de arrastar com o dedo** fica para a etapa 4, e só se ainda fizer falta depois de usar a barra.
   Conflita com carrosséis, tabelas que rolam de lado, zoom dos gráficos, rede e Espaço 3D.
6. **Rótulos.** Só ícone na barra, com `aria-label` e `title`; o nome da aba atual aparece no topo da página.
   Se "Análise avançada" com microscópio confundir nos testes, rótulo curto sob o ícone em telas ≥ 1024 px.

## Como fica a navegação

- **Barra.** Fixa no rodapé, centralizada, `data-glass` (uma peça filtrada), com o destaque da aba atual
  deslizando até ela (medido por `offsetLeft`/`offsetWidth`, como no Scientata). O destaque se move no clique,
  antes de a rota mudar. Some com teclado virtual aberto no celular e em impressão.
- **Trilho.** As cinco abas lado a lado em `display: flex`; o trilho anda só por `transform: translateX`, com
  a curva do Scientata (`620ms cubic-bezier(.32,.72,0,1)`). Cada aba tem a própria rolagem, então voltar a uma
  aba a encontra onde foi deixada. Fora da tela e em repouso, a aba fica `inert` e `visibility: hidden`.
- **Montagem.** Uma aba só monta quando é visitada pela primeira vez e depois fica montada. Diferente do Scientata,
  **não** pré-montar as vizinhas: Dashboard e Análise avançada são pesadas (ECharts, rede, 3D).
- **Fora da tela, parado.** A rede interativa e o Espaço 3D pausam a animação quando a aba deles não está na tela.
- **Movimento reduzido.** Sem deslizamento: a aba troca na hora (mesma regra de `data-movimento="reduzido"`).
- **Voltar/avançar do navegador.** O trilho desliza para o lado da aba de destino, pela ordem da barra.
- **Foco.** Ao chegar a uma aba, o foco vai para o título dela (leitor de tela anuncia a página), como já faz
  `useNavigationPosition`.

## O que muda no código

| Peça | Mudança |
|---|---|
| `src/App.tsx` | Sai a divisão "apresentação × páginas de análise" com lateral; entra o trilho com as cinco abas. A Home deixa de ser uma tela à parte. O papel de parede e o véu ficam fora do trilho, parados. |
| `src/components/layout/Sidebar.tsx` | Removido. Cabeçalho do celular e gaveta saem junto. |
| `src/components/layout/BarraInferior.tsx` | Novo: a barra e o destaque. |
| `src/components/layout/TrilhoDeAbas.tsx` | Novo: o trilho, a montagem sob demanda e o estado de "em movimento". |
| `src/components/layout/Ajustes.tsx` | Novo: aba Configurações com Sobre (o conteúdo do "Sobre" de hoje), Configurações (`Aparencia`, provedor de IA, tutorial e tour) e Exportações (`ExportarRelatorio`, que pede coleção escolhida). |
| `src/lib/navigation.ts` | Página `ajustes` nova; ordem das abas para saber o lado do deslizamento. |
| `src/components/layout/AtalhosEcoGrad.tsx` | Os atalhos do rodapé da Home que viram aba (Configurações, Sobre) saem; o que sobra fica na Home. |
| `BotaoPanoramaUfsc` | Continua como bloco no Dashboard e na Home; sai da lateral. |
| Botão flutuante do UFSCão (`ConsultorIA`) | Sobe para não colidir com a barra (ou vira item dentro do Motor de Busca; a decidir na etapa 1). |
| Fim das páginas | `pb-24` vira um espaço do tamanho da barra (variável CSS, como `--shell-nav-space` do Scientata). |
| `src/lib/tour.ts` e `tests/tour.test.ts` | Os passos que apontam para a lateral passam a apontar para a barra, sempre por `aria-label`. |
| `src/estilos/cristal.css` e `tests/cristal.test.ts` | A barra entra na lista de peças de vidro aprovadas; a lateral sai. |

Nenhuma dependência nova. Nenhum arquivo passa de 1000 linhas (`index.css` está em 941: estilos novos vão para
`src/estilos/navegacao.css`).

## Etapas

Cada etapa termina com testes, `tsc`, verificação no navegador (desktop e 375 px, claro e escuro, Cristal e
Verde Luminoso, alto contraste, movimento reduzido) e uma entrada em `aprendizados.md`.

### Etapa 1 · Barra inferior, troca sem animação

- Barra inferior com as cinco abas; lateral, gaveta e cabeçalho do celular removidos.
- Aba Configurações com os três blocos.
- Convite nas abas de análise sem coleção; faixa de análise ativa no topo delas.
- Botão do UFSCão reposicionado; tour refeito.
- Cada aba ainda troca de uma vez (é a base para medir a etapa 2).

### Etapa 2 · Trilho deslizante

- Trilho, destaque que desliza, rolagem própria por aba, montagem sob demanda, pausa da rede e do 3D fora da tela.
- Voltar/avançar deslizam para o lado certo; movimento reduzido troca na hora.
- Janelas abertas fecham ao trocar de aba.

### Etapa 3 · Medição

Com `scripts/medir-desempenho.mjs`, três rodadas intercaladas, CPU 4×, comparando com a etapa 1:

- INP de trocar de aba, nas quatro direções que envolvem Dashboard e Análise avançada.
- TBT da carga e memória depois de visitar as quatro abas.
- Quadros perdidos durante o deslizamento com o Cristal (vidro passando pela tela).

Limite: o mesmo +10% da especificação do Cristal. Se passar, as saídas são, nesta ordem:
desmontar a aba mais pesada quando ela sai da tela, tirar o vidro dos blocos durante o deslizamento,
encurtar o deslizamento. A decisão sobre aceitar fica com o dono, como foi com a ondulação.

**Resultado (2026-12-13).** Build do `main` (barra lateral) contra o trilho, mesmos dados, CPU 4×, Chrome headless,
três rodadas intercaladas, medianas:

| Métrica | Antes | Depois | Δ |
|---|---|---|---|
| FCP da carga | 1332 ms | 1388 ms | +4% |
| TBT da carga | 0 ms | 0 ms | = |
| Coleção até o Dashboard | 761 ms | 700 ms | −8% |
| TBT do carregamento da coleção | 151 ms | 152 ms | +1% |
| Heap depois de visitar as abas | 43 MB | 43 MB | = |
| Página + workers após 5 ciclos do 3D | 101,1 MB | 100,7 MB | = |
| Quadros >50 ms nas trocas (média por rodada) | 0 | 0,3 | um quadro em três rodadas |
| INP ao trocar de aba (barra) | 16–32 ms | 48–64 ms | +100% a +200% |

- Tudo dentro do limite, menos o INP das trocas. Ele triplica, mas segue bem abaixo de 200 ms (o limite de "bom").
  O atraso não é JavaScript: processamento ~0 ms. É a apresentação do primeiro quadro do deslize, quando as abas
  escondidas ficam visíveis e o trilho vira camada. Headless desenha sem GPU, então o número real tende a ser menor.
- O JS da carga subiu 21% (152 → 184 KB). Não é o trilho: é o UFSCão na Home, que agora baixa o chat na abertura.
- **Aceito pelo dono (2026-12-13).** As saídas ficam guardadas para o caso de o atraso aparecer no uso real.

### Etapa 4 · Gesto de arrastar (opcional)

Só no celular, só no trilho, com `data-sem-gesto` em tudo que rola de lado ou arrasta (carrossel, tabelas,
gráficos com zoom, rede, 3D). Baseado em `use-tab-swipe.ts` (99 linhas).

**Feito (2026-12-13)** em `hooks/useGestoDoTrilho.ts`, ligado no `TrilhoDeAbas`:

- Só com toque e até 767 px. O trilho segue o dedo (`--arrasto`, sem transição). Ao soltar, troca de aba se passou de
  25% da largura ou foi rápido (>0,5 px/ms); senão volta animado. A primeira e a última aba resistem (¼ do arrasto).
- Decide a direção nos primeiros 10 px: na vertical, desiste e deixa a aba rolar (`touch-action: pan-y pinch-zoom`).
- Não começa em `[data-sem-gesto]` (carrossel), `canvas` (gráficos, rede, 3D), campos, nem dentro de algo que de
  fato rola de lado (detectado sozinho, então as tabelas largas dispensam marca). Nem enquanto uma coleção baixa.
- A troca usa `navigatePage` (entra no histórico, como a barra), com `flushSync` para o deslize partir de onde o dedo
  largou.

## Riscos e pontos de atenção

- **Desempenho.** O Cristal já passa de +10% por causa da ondulação e dos blocos de vidro. Cinco abas montadas e
  vidro em movimento podem pesar mais; por isso a etapa 3 existe antes do gesto.
- **Vidro em movimento.** O deslizamento é só `transform`, então o vidro não desliga no meio do caminho (ver o
  aprendizado sobre opacidade em ancestral). Mas cada peça de vidro que passa pela tela é redesenhada a cada
  quadro; durante o movimento, o limite de 5 peças filtradas por tela é ultrapassado.
- **Teclado.** A barra é navegação (`nav` com links e `aria-current`), não `tablist`: `Tab` percorre os itens e as
  setas continuam com as páginas. Atalhos existentes (`atalhos.ts`) continuam valendo.
- **Celular.** Barra no rodapé disputa espaço com a barra do navegador e com o teclado virtual; usar
  `env(safe-area-inset-bottom)`.
- **Textos sr-only absolutos** dentro de cada aba precisam de um contêiner `relative` por aba (o mesmo problema
  já resolvido no `main` de hoje).

## Fora deste plano

- Janelas que deslizam junto com a aba (Scientata `window-motion.ts`).
- Logotipo que voa entre a Home e o canto (Scientata `shell-brand.tsx`).
- Busca global como camada sobre qualquer aba (Scientata `search-layer.tsx`): a busca continua na Home e no
  Motor de Busca.
