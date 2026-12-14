# ADR 006: a busca da tela inicial responde antes de o catálogo chegar

**Status:** catálogo em duas partes, no ar no próximo deploy. Busca pelo índice: protótipo, desligada por
padrão (`VITE_BUSCA_REMOTA=1` liga). Sem efeito até `indice/busca.sql` ser aplicado no Supabase e a rotina
carregar as tabelas novas.

**Data:** 14/12/2026.

## Contexto

A busca da tela inicial procura num catálogo de nomes do acervo inteiro (`busca-<sha>.json.gz`, 5,5 MB
comprimidos), baixado e preparado no `busca.worker`. Medido no site publicado em 14/12/2026, com CPU 4×
mais lenta, do clique na busca até a primeira sugestão:

| Rede | Tempo |
|---|---|
| Rápida | 2,8 s |
| 4G típico (9 Mbps) | 6,3 s |
| 4G lento (1,6 Mbps, Lighthouse) | 28,8 s |

Depois que o catálogo chega, digitar é fluido (INP de 80 ms). O custo está todo no download. O cache não
resolve, porque o nome do arquivo muda a cada coleta semanal. Os títulos de documento são 60% do catálogo.

## Decisão

1. **O catálogo sai em duas partes** (`partesBusca`, em `scripts/busca-index.mjs`). A primeira,
   `busca-<sha>`, tem pessoas, palavras-chave e macrotemas (2,0 MB). A segunda, `busca-titulos-<sha>`,
   tem os títulos (3,3 MB). O worker busca com a primeira e anexa a segunda quando ela chega. A
   numeração do catálogo inteiro é **nomes, depois títulos**, e é ela que desempata a ordem dos
   resultados. Enquanto só a primeira parte chegou, a resposta diz que é parcial (`completo: false`), a
   tela avisa que os títulos ainda estão chegando, e a consulta é refeita quando eles chegam.
2. **Enquanto o catálogo não está inteiro, a consulta vai ao Supabase** (`busca_no_acervo`, em
   `indice/busca.sql`). O banco guarda o espelho do catálogo publicado (`busca_item`, `busca_colecao`),
   gerado pela mesma função e na mesma numeração (`npm run indice:busca`). As chaves de cada item são
   calculadas pelo código do navegador (`chaveBusca`, `palavrasBusca`, `compactaBusca`). O cliente manda
   os termos já normalizados (`termosBusca`).
3. **A ordem do banco reproduz `nivelBusca`, e um teste garante isso.** `tests/busca-sql.test.ts` roda o
   `busca.sql` num Postgres embutido (PGlite) e compara, consulta a consulta, a lista do banco com a do
   catálogo local. Usa uma amostra do catálogo publicado mais nomes escolhidos para os cantos da regra:
   separadores, espaços Unicode, metacaracteres de `like` e de expressão regular. O teste falha quando a
   regra do SQL muda (conferido trocando níveis e tirando um separador).
4. **O espelho tem carimbo próprio** (`busca_meta`), gravado na mesma carga com os hashes das bases e dos
   lotes de que saiu. O cliente confere contra o `manifest.json` (`indiceConfere`), como no ADR 005. Uma
   carga feita por código que não conhece estas tabelas deixa o espelho e o carimbo antigos juntos, e o
   cliente recusa a resposta.
5. **O servidor nunca é o único caminho.** Na primeira falha (fora do ar, lento, outra versão da base,
   resposta estranha), o worker deixa de perguntar ao servidor naquela visita e espera o catálogo. Com o
   catálogo inteiro, a busca é sempre local.
6. **Só consultas com algum termo de 3 letras ou mais vão ao servidor.** Abaixo disso o índice de
   trigramas não ajuda e a consulta varreria a tabela inteira ("de" levava 2,8 s). O banco recusa essas
   consultas, e o navegador espera o catálogo para elas.

## Consequências

Medido com o build local, o espelho num Postgres embutido (PGlite) e CPU 4× mais lenta, do clique até a
primeira sugestão de "Barbi":

| Rede | Antes | Só o catálogo dividido | Catálogo dividido + servidor |
|---|---|---|---|
| 4G típico | 6,3 s | 2,6 s | 1,2 s |
| 4G lento | 28,8 s | 11,4 s | 2,2 s |

O Supabase real acrescenta 0,25 a 0,4 s por chamada, que é a ida e volta medida daqui. As respostas têm
de 2 a 16 KB.

- **O custo do banco está em comparar texto, não em calcular.** A primeira versão calculava o nível
  linha a linha, com PL/pgSQL e expressões regulares, e um prefixo comum de 3 letras ("pro", que casa
  26 mil itens) levava 2,3 s no PGlite. `translate()` sozinho custava cerca de 20 µs por linha em UTF-8.
  Com as formas da chave gravadas como colunas (`palavras`, `compacta`) e o nível feito só de `like`, o
  pior caso medido caiu para 150 ms no PGlite.
- **O espelho ocupa espaço.** São 260.714 itens. O CSV tem 64 MB: nome, chave e duas formas da chave,
  mais o índice de trigramas sobre a chave.
- **Cada tecla é uma chamada** enquanto o catálogo não chegou. O worker não cancela a chamada de uma
  consulta que ficou velha; a tela só mostra a da consulta atual.
- A divisão do catálogo vale sem o servidor e entra no próximo deploy.

## Para ligar em produção

1. Levar este código ao `main`: o workflow do índice roda a partir dele.
2. Aplicar `indice/busca.sql` no Supabase.
3. Rodar o workflow do índice. Ele deriva (`indice:busca`), carrega e confere (`indice-conferir` checa as
   contagens, o carimbo contra `indice_meta` e uma consulta).
4. Medir `busca_no_acervo` no banco real: os prefixos de 3 letras mais comuns precisam ficar bem abaixo
   do limite de 3 s do papel `anon`.
5. Ligar `VITE_BUSCA_REMOTA=1` no Netlify e disparar o deploy.
