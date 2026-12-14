# ADR 005 — O recorte por item vem do índice, e a coleção inteira continua na CDN

**Status:** protótipo. Desligado por padrão (`VITE_RECORTE_REMOTO=1` liga), sem efeito em produção até
`indice/recorte.sql` ser aplicado no Supabase e a rotina semanal carregar as tabelas novas.

**Data:** 14/12/2026.

## Contexto

O ADR 002 fez a análise ser do item buscado, mas o download continuou sendo por coleção: para recortar
"Barbi, Ivo" o navegador baixa as coleções inteiras em que ele aparece e filtra em memória. O próprio ADR
registrou o custo ("o recorte economiza memória e cálculo, não banda"), e o teto de 8 coleções por item
criou o caso em que a busca mostra 536 registros e a análise abre com 196. (Em 14/12/2026 o teto passou a ser
um orçamento de 10 MiB de download, que corta bem menos, mas continua cortando: ver `ORCAMENTO_DOWNLOAD_BYTES`.)

Medido no acervo de 14/12/2026:

| Item | Coleções | Download pelas coleções | Pelo índice (JSON sem compressão) |
| --- | --- | --- | --- |
| orientador "Barbi, Ivo" | 14 | 12,1 MB gz (todas) · ~7,5 MiB (8 maiores, incompleto) | 267 KB, 152 registros |
| palavra-chave "educação" | 109 | 45,2 MB gz (todas) · 12,3 MB gz (8 maiores, incompleto) | 4,3 MB, 1.532 registros |

## Decisão

- O banco ganha o **espelho dos fragmentos publicados** (`registro_publicado`: cada registro como está no
  `colecao-*.json.gz`, por catálogo e posição na base) e as **chaves do recorte** (`registro_publicado_chave`).
- As chaves são calculadas por `chavesDoDocumento` (`src/lib/recorte.ts`), o mesmo código com que o navegador
  recorta as coleções; `recortarDocs` passou a usá-lo também. O SQL só compara igualdade. Não há segunda regra
  de normalização para divergir.
- `registros_do_recorte(alvos, teto)` devolve os registros e, **na mesma resposta**, o carimbo de
  `indice_meta`. O worker compara com o `manifest.json` e recusa índice de outra base.
- **Nunca é o único caminho.** Índice ausente, lento, de outra base, resposta incompleta, zero registros ou
  recorte acima do teto (5.000) fazem o worker baixar as coleções como antes, com o motivo no progresso.
- Coleção escolhida inteira continua vindo da CDN, onde o cache é imutável. O banco não responde por coleção.
- O resultado ainda passa por `recortarDocs`: o banco não consegue pôr na análise um documento que o recorte
  local não poria.

## Consequências

**A favor.** Download proporcional ao item, não às coleções. O orçamento de download deixa de cortar a análise.
Paridade verificada com dados reais em PGlite: 8 itens reais (pessoa em 14 coleções, palavra-chave em 109,
título repetido, grafias unificadas, união de itens) devolvem os mesmos documentos, na mesma ordem, que o
caminho das coleções.

**Contra.** ~240 MB de JSON a mais no Postgres (antes da compressão TOAST) e 758 mil linhas de chave; a carga
semanal fica mais longa. O índice passa a ser dependência de desempenho do carregamento, ainda que não de
correção.

## Ficou para depois


## Aplicado no Supabase (14/12/2026)

- `indice/recorte.sql` aplicado no projeto `ecograd-indice` como a migração `adr005_recorte_pelo_indice`:
  tabelas vazias, leitura pública por RLS (escrita bloqueada para `anon`, conferido) e a função, que
  responde como `anon` com o carimbo da base e zero registros. O banco tinha 1.577 MB antes.

## Feito depois do protótipo (14/12/2026)

- Com o recorte remoto ativo, itens não passam pela pergunta "só as maiores ou todas": o worker recebe todas
  as coleções dos itens e, à parte, a **reserva** dentro do orçamento, que só baixa se o índice não servir.
  Ele devolve a origem (`indice` ou `colecoes`) e a seleção que de fato carregou.
- O cartão "Análise ativa" diz "pelo índice" e lista as coleções que o recorte cobre; a origem é salva na sessão.
- `indice-conferir` confere o espelho, as chaves órfãs e chama `registros_do_recorte` com uma chave real,
  comparando o carimbo com `indice_meta`.
- Quando o índice falha e a reserva corta coleções, a análise marca "incompleto" no cartão e diz, no painel
  do recorte, o motivo e quantas coleções ficaram de fora (`recorteIncompleto`, salvo na sessão).
- "Analisar N coleções inteiras" mostra o tamanho e, acima do orçamento de 10 MiB, pede confirmação.
- Carregado em 14/12/2026 pelo workflow do índice no `main` (execução 49290847176, sem embeddings, ~10 min):
  94.288 registros publicados e 757.867 chaves, sem chave órfã; `indice-conferir` passou. Ocupam 193 MB
  (registros) e 83 MB (chaves); o banco foi de 1.577 para 1.852 MB.
- Medido como `anon`, com o teto de 3 s:

  | Item | Registros | No banco | HTTP (gzip) | Na rede |
  |---|---|---|---|---|
  | um autor | 1 | 8 ms | — | — |
  | orientador "Barbi, Ivo" | 152 | 63 ms | 1,0 s | 85 KB |
  | palavra "psicologia" | 1.775 | 227 ms | 1,7 s | 2,2 MB |
  | palavra "educação" | 3.462 | 767 ms | 2,8 s | 3,9 MB |
  | palavra "engenharia de produção" | 4.134 | 506 ms | — | — |
  | as duas palavras juntas (7.492, acima do teto) | 0 | 12 ms | — | — |

- De ponta a ponta, com o app local apontado para o Supabase real: "Barbi, Ivo" abre pelo índice em ~1 s e
  "educação" em ~3,6 s (3.462 documentos de 109 coleções), sem baixar coleção. Antes, "educação" pedia
  ~45 MB ou era cortada em 18 coleções. O carimbo confere com o manifesto e os lotes publicados.
- Ligado no site em 14/12/2026: `VITE_RECORTE_REMOTO=1` no Netlify e deploy disparado no painel. No site
  publicado, numa primeira visita, "Barbi, Ivo" abriu pelo índice em 3,3 s e "educação" em 4,6 s (3.462
  documentos de 109 coleções), sem baixar coleção e sem erro no console.
