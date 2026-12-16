# Conferência da ponte CAPES → RI

`conferencia-provaveis.csv` traz os casamentos `provavel` (mesmo discente e mesmo ano, ou ano vizinho) que
uma pessoa precisa conferir antes da etapa 3 do [ADR 007](../../ADR-007-PRODUCAO-INTELECTUAL.md). A porta pede
pelo menos 100.

Para cada linha, compare a tese da CAPES com a do RI (`url_ri` abre o registro) e preencha `decisao`:

- `mesma`: é o mesmo trabalho, ainda que o título tenha mudado ou esteja em outro idioma;
- `outra`: são trabalhos diferentes. O par sai da ponte;
- `duvida`: não dá para saber.

`observacao` é livre. As outras colunas são geradas e não precisam ser editadas.

**Pela página de conferência** (mais rápido que a planilha): `npm run capes:conferir` em `ecograd-web/` e abrir
http://127.0.0.1:5180. Ela mostra um par por vez, CAPES e RI lado a lado, marca as palavras que um lado tem e o
outro não, e destaca ano, nível e orientador quando diferem. Atalhos: `1` mesma, `2` outra, `3` dúvida, `0` limpa,
`←` `→` navegam, `R` abre o registro no RI. Cada clique grava direto neste CSV, no mesmo formato. Dá para alternar
com o Excel, desde que a planilha não esteja aberta nele no momento do clique (o Excel trava o arquivo).

O grupo `suspeito` tem todos os casos em que título, nível ou orientador não apoiam o par. O `sorteado` é um
sorteio fixo dos demais e estima o erro dos casos comuns. Os dois não se somam numa taxa só.

Depois, `npm run capes:ponte` em `ecograd-web/` lê as decisões, refaz a ponte e mostra o placar. Rodar de novo
não apaga o que foi preenchido.
