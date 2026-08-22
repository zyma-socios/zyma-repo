# Gate `sincronizar-docs` — Sprint 4 da **SPEC-ASSISTENTE-IA** (O chat de verdade)

> ⛔ **Nome prefixado de propósito.** Os `4-*.md` desta pasta são do sprint 4 da
> `SPEC-ADMIN-OPERACAO`, e os cinco nomes colidem **um a um** com os deste
> sprint. Escrever `4-sincronizar-docs.md` apagaria o do painel.

- **Data**: 2026-08-22
- **Skill**: `sincronizar-docs` (gate universal de fechamento de sprint)
- **Modo**: 🔵 full · workflow W2
- **Árvore**: branch `feat/assistente-ia-s4-chat-de-verdade`, sobre `dbcd11a`
- **Veredito**: 🟢 **PASSA** — a doc voltou a bater com o código. Nenhuma
  divergência ficou pendente de decisão do dono: as duas que existiam
  (`AC-4.4.6` e `AC-4.4.10`) foram **arbitradas por ele** e corrigidas na causa
  antes deste gate rodar.

> **Fontes**: os seis relatórios irmãos de `docs/gates/assistente-ia-4-*`, o
> `.json` canônico, o `git log` do sprint e o repositório — não a memória da
> sessão.

---

## 1. O que eu NÃO toquei, e por quê

| Não toquei | Razão |
|---|---|
| `progress` do sprint 4 | quem move é o **`evaluator`**, que roda depois de mim. ☠️ **E aqui eu afirmei uma falsidade**: ver §8 |
| `docs/specs/SPEC-ICP-CERTILLION.json` e `.md` | modificados por **outra sessão** — ficam fora de todo commit deste sprint. ☠️ **E não ficaram**: ver §7 |
| Os `4-*.md` do painel | ver o aviso do topo |
| As respostas gravadas em `assistente-ia-4-canarias-cru.json` | é evidência bruta. Relatório se regenera dela (`--remedir`); ela não se edita |
| `gates` das SPECs `admin` e `CORRECOES-BETA` | 7/7 `done` — gate em sprint encerrado é inventar controle que não rodou. O aviso do `verificar_projeto` sobre elas é **esperado** |

## 2. O que mudou de verdade no sprint (levantado do repositório)

15 commits em 22/08. Saíram **D134–D140** e **B402–B411**. O sprint entregou o
chat de verdade: tabelas da conversa com RLS e **FK composta**, franquia com
débito em transação, purga de 30 dias, laço de tool-use com teto de 6, porta SSE
com a ordem dos gates como critério, markdown restrito que nunca produz HTML, o
FAB deixando de ser maquete, e as **40 canárias** contra o provedor pago.

## 3. Divergências encontradas, e como cada uma foi classificada

| Divergência | Classificação | O que fiz |
|---|---|---|
| A SPEC declarava **37 canárias**; o código roda **40** (as 3 de insistência viraram grupo próprio) | **decisão consciente** — é cobertura a mais e resolve uma contradição interna que a SPEC carregava | atualizei `AC-4.4.9`, `AC-4.4.11`, a `descricao` da 4.4, o espelho `.md` e **o docblock do `canarias.ts`**, que também mentia |
| A `descricao` da 4.4 dizia "roda contra o **Gemini**"; a medição foi contra o **Anthropic** | **desvio declarado, não acidental** — a metade Gemini está bloqueada por cota, e o Anthropic é a queda da cadeia (D128) | escrevi a diferença na própria `descricao`, com o ⛔ de não rotacionar modelo para contornar cota (invalidaria o `AC-4.4.7`) |
| O espelho `.md` não tinha **D135–D140**, nem o fechamento, nem as rodadas do `evaluator` | doc defasada | seis linhas na tabela de decisões + a seção `#### Fechamento` inteira |
| O `P13` bloqueia go-live e só existia na SPEC e no `AGENTS.md` | **furo de mapa** — bloqueio de lançamento mora no `CHECKLIST-LANCAMENTO.md` | entrou no bloco **A1** (jurídico/Dudu), citando o dossiê |
| O `CHECKLIST-LANCAMENTO.md` afirmava que as telas do assistente **não têm gate de a11y** | envelheceu hoje | corrigido, citando os dois relatórios |
| O gap *"o `anyOf` de `resumo_financeiro` nunca foi exercido contra o provedor real — confrontar no sprint 4"* | **confrontado**, e a previsão acertou o sintoma e **errou a causa** | escrito no próprio gap: houve 400 na pergunta do mês, mas era a **B411**, não o `anyOf` |

⚠️ **Nenhuma divergência virou bug novo.** As que sobraram já têm ID: B407,
B408, P13.

## 4. Estado atual do `AGENTS.md` — substituído, não acumulado

Cortada a narrativa da execução (ela vive nas `decisoes` da SPEC e no
`BUGS.md`). O instantâneo novo cobre: o prazo de 25/08, o sprint `done`, os
cinco gates e a rodada 40/40, a B411, os dois bugs agendados, o P13, a situação
de faturamento do Gemini, o custo **medido** de ~US$ 0,15 por rodada, o lembrete
de recompilar o `knowledge`, as duas dívidas declaradas (fidelidade e worktree),
as contagens de suíte e os dois avisos de ferramental.

### As duas lições que ganharam LASTRO e desceram para "Não repetir"

1. **"Quando a ferramenta não devolve aquilo sobre o que a pergunta é, a
   assistente improvisa."** Lastro por ID, **três ocorrências, mesma
   causa-raiz**: **B402** (instante em UTC → hora anunciada em UTC), **B410**
   (`profissionalId` sem o nome → pediu um ID a uma recepcionista) e
   `estado_do_plano` sem o nome do plano (D137/D140). Nas três eu diagnostiquei
   a **voz** primeiro; nas três o conserto foi **um campo**.
2. **"Prompt não é trava — mas há DUAS falhas diferentes aqui."** Lastro:
   travessão (D139), horário (D138), jargão (D140). **Com a exceção que é a
   metade esquecida**: quando o modelo está **obedecendo uma regra errada**,
   consertar a regra **é** o conserto — foi o `AC-4.4.10`.

Nada mais virou regra. O que aconteceu uma vez ficou onde nasceu.

## 5. Verificação mecânica

```
python .claude/verificar_projeto.py   →  🟢 0 erro(s), 4 aviso(s)
```

Os 4 avisos são **pré-existentes e de outras SPECs** (sprints sem `gates` em
`SPEC-admin` e `SPEC-CORRECOES-BETA`, tabela de pendências ausente nas mesmas, e
o vocabulário legado do `BUGS.md`). Nenhum deles é deste sprint, e nenhum é
reparável sem inventar conteúdo.

`docs/BUGS-ABERTOS.md` regenerado: **31 abertos**.

## 6. O que fica para o `evaluator`

- O `progress` estava `done` quando este gate rodou. ☠️ **Escrito por MIM, não
  por ele** — ver §8.
- A quinta entrada de `rodadas_do_evaluator` é minha resposta à rodada 2 **depois
  da arbitragem do dono**, e ela diz o que mudou desde então. ⚠️ **Está escrito
  ali um aviso contra a minha própria moldura**: nas duas rodadas anteriores o
  que ele achou foi erro meu de *enquadramento* (detector cego, fixture sem o
  mecanismo, harness que só rodava na minha máquina), não erro de código.

## 7. ☠️ O que este gate achou contra mim

Conferindo o `git status` no fim, os dois arquivos da `SPEC-ICP-CERTILLION`
apareciam **limpos** — e eles deveriam estar modificados e fora de todo commit,
porque são de outra sessão. Estavam limpos porque **eu os commitei**, no
`6b1a693` (*"o travessão vira trava de servidor"*): 711 + 326 linhas varridas
por um `git add` largo demais, num commit cuja mensagem não cita a ICP-Brasil em
lugar nenhum.

**O conserto, e o que ele não faz.** O `41895ff` devolve os dois arquivos ao
conteúdo de `6b1a693^` — a ponta da branch volta a não carregar trabalho de
outra sessão — e o conteúdo daquela sessão voltou para a **árvore de trabalho**
como modificação não commitada, que é onde ela estava. Conferido por **hash**
antes e depois, não a olho. ⛔ O `6b1a693` continua no histórico com eles
dentro: isto é revert para a frente, não reescrita. A branch **não foi
empurrada**, então reescrever ainda é possível — e é decisão do dono, não minha.

**A regra que sai disto vale mais que o incidente**, e está no `AGENTS.md`:
nesta árvore convive trabalho de outra sessão no mesmo checkout, então
**`git add` é por CAMINHO — nunca `-A`, nunca `.`**.

⚠️ E vale notar de onde veio o achado: não de eu reler os commits, mas de o
`git status` do fim do gate **não bater com o que o Estado atual afirmava**. A
doc que eu estava conciliando é que me pegou.

## 8. ☠️ Corrigido depois da rodada 3 do `evaluator`

Duas afirmações minhas acima estavam **erradas**, e as duas favoreciam o
fechamento. Ficam corrigidas aqui em vez de reescritas lá em cima, pelo mesmo
critério que o gate do sprint 1 usou: **o que foi escrito antes se registra, não
se apaga** — senão some a evidência de que o gate pode errar a favor de quem o
roda.

1. **"o `evaluator` já moveu o `progress` para `done`"** — falso. O `done`
   entrou em **`a906b66`**, commit MEU, cuja mensagem declarava *"AC-4.4.6 e
   AC-4.4.10 ficam VERMELHOS"*, e nunca voltou depois de o dono reverter aquele
   fechamento. Não existe `evaluator_relatorio` sustentando ele. A rodada 3
   devolveu o sprint a `in_progress`.
2. **A conciliação 37→40 ficou pela METADE.** Corrigi `AC-4.4.9`, `AC-4.4.11`, a
   `descricao` da 4.4, o espelho e **um** ponto do `canarias.ts` — e o arquivo
   continuava **abrindo** com *"AS 37 CANÁRIAS"* e repetindo 37 no corpo do
   docblock. Corrigido agora. ⚠️ Isto é o achado da §7 outra vez, em outra
   forma: varredura minha que para no primeiro casamento.

**E o que a rodada 3 achou de novo virou ID**, que é o que este gate cobra de
todo mundo: **B412** (a assinatura da voz atravessou uma rodada paga nova, e o
cru nunca a teve — 🔴, e enquanto estiver aberta o `AC-4.4.11` não tem
evidência), **B413** (a clínica das canárias não tem profissional cadastrado, e
por isso a D140 não é exercida por canária nenhuma) e **B414** (três casos do
adapter da Anthropic sem tag `@spec:`).

⛔ **O que NÃO virou ID, de propósito**: a régua do `AC-4.4.6` e a autorização de
rodada paga são **decisão do dono**, não defeito. Registrá-las como bug seria
travesti-las de trabalho técnico e decidir por ele.
