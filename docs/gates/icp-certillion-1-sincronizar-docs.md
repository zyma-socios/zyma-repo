# Gate `sincronizar-docs` — sprint 1 da `SPEC-ICP-CERTILLION`

> Rodado em 24/08/2026 · `dev` · modo **full**.
>
> ☠️ **ELE RODOU ATRASADO, e esse é o achado principal deste relatório** — não
> uma nota de rodapé. Rodou **depois** do `done` do `evaluator`, **depois** do
> merge (`7297c47`) e **depois** do push. A ordem certa é *gates do sprint →
> `sincronizar-docs` → `evaluator`*, e está escrita no roteiro do `painel` e na
> skill `/fechar-sprint`.
>
> **Quem percebeu foi o dono**, perguntando *"rodou sincronizar docs?"*. Não foi
> o fluxo.

## 🔴 Por que o fluxo não pegou — e o conserto

O `evaluator` tem no mandato: *"confere que todos os gates do sprint rodaram e
passaram; gate vermelho ou ausente bloqueia o `done`"*. Ele fez isso. A lista
que ele conferiu era:

```
["testar-sistema:features", "testar-sistema:falhas", "verificar-seguranca:full"]
```

Os três rodaram. **A lista estava completa.** O problema é que
`sincronizar-docs` é gate **universal** — a skill diz que roda *"ao fim de todo
sprint, independentemente do modo de trabalho"* — mas ele **não estava no array
`gates`** de nenhum sprint desta SPEC. Gate que não está declarado é gate que o
`evaluator` não tem como cobrar.

**Medido**: de todos os sprints de todas as SPECs deste repositório, só **seis**
declaravam `sincronizar-docs` (`SPEC-PRE-PENTEST` 1–4 e `SPEC-ADMIN-OPERACAO`
14–15). Os outros dependem de alguém lembrar. E há **nove** relatórios de
`sincronizar-docs` em `docs/gates/` — ou seja, ele *normalmente* roda; o que
falta é a rede que pega quando não roda.

✅ **Conserto aplicado**: `sincronizar-docs` entrou no array `gates` dos **cinco
sprints** da `SPEC-ICP-CERTILLION`. Do sprint 2 em diante, o `evaluator` vai
cobrá-lo sozinho.

⚠️ **O que este conserto NÃO faz**: não conserta as outras SPECs, e não impede
que uma SPEC nova nasça sem ele. A trava de verdade seria o `criar-specs`
injetar o gate universal em todo sprint, ou o `spec_audit` acusar a ausência.
**Fica declarado como aberto**, e é da mesma família da **B423** (o `pnpm build`
fora da lista do fechamento): *verde no que se mediu, vermelho no que não se
mediu.*

## O que foi conciliado

| Arquivo | O que mudou |
|---|---|
| `docs/BUGS.md` | **B373** e **B374** → `verificado` · **B423** → `verificado` com ressalva |
| `docs/BUGS-ABERTOS.md` | regenerado — a 🔴 B374 saiu, a 🟡 B424 entrou |
| `AGENTS.md` | **Estado atual** substituído · **três regras novas** em "Não repetir" |
| `docs/arquitetura-mvp.md` | o `SignaturePort` deixou de ser "só interface" |
| `docs/CHECKLIST-LANCAMENTO.md` | seção **A6** + duas linhas da BRy corrigidas |
| `docs/specs/SPEC-ICP-CERTILLION.json` | `gates` dos 5 sprints · `gates_executados` |
| `docs/overnight/*` | três arquivos com instrução caduca da BRy, marcados |

**Não existe** `CHANGELOG.md` neste projeto, e **não existe** `docs/HANDOFF.md`
— o Passo 2.5 não se aplica. O `README.md` não menciona assinatura: nada a
conciliar.

## As duas mortes que este gate registra

**B373 e B374 fecharam, e a segunda fechou do jeito que tinha sido decidido.**

A **B374** dizia, desde 18/08: *"o caminho aprovado é REMOVER o adapter, não
consertar"*. Foi o que aconteceu — `bry-signature.ts` não existe mais. E com ele
saiu a entrada do `EXCECOES` da trava `check-provider-error-body.mjs`, que dizia
literalmente *"a exceção MORRE junto com o arquivo"*.

A **B373** esperava só o merge (*"nada está commitado nem mergeado, e é o merge
que falta para esta linha fechar"*). **Medido, não suposto**: em `dev`,
`node scripts/check-provider-error-body.mjs` devolve *"20 adapter(s) sem o
padrão da B373"*, e o `EXCECOES` está **vazio** — o estado saudável.

⚠️ **O que NÃO se pode concluir daí**: que a trava melhorou. Os furos dela
seguem todos declarados no topo do script. O que mudou é que o único caso
conhecido que ela não pegava deixou de existir.

## As três regras novas em "Não repetir" — e o lastro de cada uma

A skill exige **sinal concreto** para uma lição virar regra. As três têm:

1. **Título de teste que promete o que o corpo não prova** (a tarja do mock:
   apagar o texto deixava 914/914 verde) e **número escrito antes da última
   medição** (duas rodadas do `evaluator`, nas duas ele pegou o número velho).
   Entraram **ampliando** a regra que já existia sobre comentário que afirma
   medição — mesma causa-raiz: *algo que parece prova e não é*. Regra mora num
   lugar só.
2. **"Eu li o código e está certo" não é prova** — lastro de **dois criteria**
   (`AC-1.3.4` e `AC-1.3.6`) marcados como provados sem um caso sequer, no mesmo
   sprint, mesma causa-raiz.
3. **Trava que não casa o que foi escrita para casar** — `/\bbry\b/i` não casava
   `BrySignatureOptions`. **Quarta ocorrência** da família B37 → B375 → B390.

⚠️ **O que NÃO virou regra**: a lacuna do gate universal. Ela é real e está
registrada acima, mas tem **uma** ocorrência — pela régua da skill, isso é
*observação*, não lei. Regra sem lastro é superstição documentada.

## O Estado atual encolheu de 161 para 63 linhas

A seção é **instantâneo, não histórico**, e tinha virado log. Saiu a narrativa
do sprint 8 da `SPEC-ASSISTENTE-IA` (que vive nas `decisoes` daquela SPEC e nos
relatórios dos gates dela) e entrou o que a próxima sessão precisa para não
reperguntar — com destaque para a distinção que mais pode custar caro:

> ⚠️ **O `done` do sprint 1 é DELIMITADO.** O `/oauth/signature` nunca falou com
> a API real. `done` aqui **não** quer dizer "a assinatura funciona".

## Veredito

🟢 **VERDE** — a documentação está conciliada com o que ficou no código, e
nenhuma divergência ficou pendente de decisão do usuário.

⚠️ **Com uma ressalva que não é sobre conteúdo, é sobre ordem**: este gate
deveria ter rodado **antes** do `evaluator`. Rodando depois, ele não teve como
segurar nada — se tivesse encontrado uma divergência que exigisse decisão do
dono, o sprint já estaria `done`, mergeado e empurrado com a SPEC mentindo. Deu
certo desta vez; a rede que impede a próxima é o gate declarado nos `gates`.
