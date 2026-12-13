# AGENTS.md

Regras para qualquer agente (Claude Code, Codex, Cursor e afins) que trabalhe neste repositório.

## Aprendizados

- Antes de mexer numa área, leia em `aprendizados.md` as entradas sobre ela: o arquivo guarda erros já cometidos,
  falhas e armadilhas do projeto (coleta, índice, build, deploy, acessibilidade, desempenho, IA).
- **Registre em `aprendizados.md`** todo erro, falha, ponto de atenção ou decisão não óbvia que descobrir, na mesma
  sessão em que descobriu, antes do commit. Vale também para o que não deu certo e ficou em aberto.
- Formato: uma seção `## AAAA-MM-DD · Tema` (data absoluta, nunca "ontem"), com bullets curtos: **o que aconteceu**,
  a causa e como foi resolvido, ou o que ficou em aberto. Quando houver, termine com "Lição:". Mais novas no fim.
- Não duplique: se o assunto já tem entrada, acrescente a ela. Se uma entrada antiga ficou errada, corrija-a e diga
  na nova o que mudou.
- O que vale para sempre sobe para "Pontos de atenção permanentes", no fim do arquivo.

## Relatório de mudanças

Ao terminar uma alteração, diga no relatório final (e no `aprendizados.md`, se for relevante) quais dependências ou
bibliotecas novas, tabelas novas e migrations novas entraram. Quando não houver, escreva "nenhuma" para cada item.

## Outras regras

- Nenhum arquivo de código passa de 1000 linhas; antes de crescer um arquivo, divida-o por responsabilidade.
  (`ecograd-web/src/index.css` já está perto: estilo novo vai em arquivo próprio.)
- Depois de modificar código, rode `graphify update .` para manter o grafo em `graphify-out/` atualizado.
