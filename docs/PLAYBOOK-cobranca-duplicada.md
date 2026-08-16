# Playbook técnico do suporte — ele mora no painel

> **O conteúdo saiu deste arquivo.** Ele vive em `apps/admin/lib/playbook.ts` e
> chega à pessoa pelo botão **Playbook** na fila do suporte (`/suporte`) e no
> chamado (`/suporte/[id]`), numa gaveta lateral.

## Por que mudou de lugar

A primeira versão deste sprint foi um markdown com o roteiro de cobrança
duplicada. O dono devolveu com a frase que decide: *"isso não fica acessível
para quem acessa o admin"*.

Está certo, e o escopo do sprint 15 já dizia — item 3, com todas as letras:
*"onde o roteiro vive para ser achado na hora (não num doc que ninguém abre)"*.
Quem responde o chamado está no painel, não no repositório. Um documento que
exige `git clone` para ser lido é um documento que ninguém abre no meio de um
atendimento.

A segunda correção veio junto: o roteiro deixou de ser só de cobrança. Hoje ele
cobre os sintomas técnicos que chegam pelo suporte — cobrança, bloqueio de
clínica, assento, IA que não gerou o texto, lentidão, lembretes de WhatsApp e
agenda no calendário.

## Como mexer nele

O conteúdo é dado tipado, não texto solto:

```
apps/admin/lib/playbook.ts             o roteiro
apps/admin/app/(admin)/suporte/_components/playbook-sheet.tsx    a gaveta
apps/admin/test/playbook.test.ts       as provas contra o código
apps/admin/test/playbook-na-tela.test.tsx   a ligação com as duas telas
```

Cada sintoma carrega um campo `provas`: afirmações sobre **arquivo e trecho de
código** que o teste executa. Um sintoma sem prova reprova; uma prova que aponta
para o próprio playbook reprova.

⚠️ **Isso não é burocracia — é o conserto de um defeito medido.** A trava da
versão em markdown tinha quatro asserções da forma
`expect(PLAYBOOK).toMatch(/charge\.refunded/)`, que só afirmavam que o texto
continha a própria frase. O `evaluator` mediu: apagar `"charge.refunded"` do
código, tirar a ressalva do início do registro da tela e filtrar as linhas de
falha do histórico deixavam **10 de 10 travas verdes** — as três coisas que o
roteiro mandava conferir podiam sumir do produto sem nada acender.

E a primeira versão de `provas` ainda tinha a mesma fraqueza em outra escala:
buscar `"charge.refunded"` no arquivo inteiro passava mesmo com a entrada
removida da lista de eventos tratados, porque a string aparece mais quatro vezes
lá. Daí o campo `dentroDe`, que recorta o bloco antes de procurar.
