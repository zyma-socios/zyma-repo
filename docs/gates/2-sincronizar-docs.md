# Gate `sincronizar-docs` — Sprint 2 da **SPEC-PRE-PENTEST**

> ⚠️ Pasta compartilhada: `4-` a `15-` são da `SPEC-ADMIN-OPERACAO`. Este `2-` é
> da `SPEC-PRE-PENTEST`.

- **Data**: 2026-08-17
- **Skill**: `sincronizar-docs` (gate universal de fechamento)
- **Árvore**: branch `fix/pre-pentest-s1-corridas-do-suporte`, sobre `7a7357b`
- **Veredito**: 🟢 **PASSA na 2ª rodada** (17/08).
  ⚠️ **A 1ª rodada foi REPROVADA pelo `evaluator`**: eu deixei o **B227** — que é
  a `origem` declarada deste sprint — descrevendo o mundo pré-D77 em TRÊS
  documentos. Conciliado no §6. Ao todo: nove documentos conciliados, **três
  bugs novos** e **uma divergência da SPEC** reportada em vez de resolvida em
  silêncio.

---

## 1. O que foi conciliado

| Documento | O que mudou |
|---|---|
| `docs/BUGS.md` | **B352** e **B54** fechados com evidência e ressalvas; **B119** marcado `NÃO REPRODUZ` com os números; **B353** e **B354** abertos |
| `docs/BUGS-ABERTOS.md` | regenerado **pelo script** (`python .claude/bugs_abertos.py`), não à mão |
| `docs/specs/SPEC-PRE-PENTEST.json` | `sprints[1].progress: todo → review`, mais `gates_resultado`, `divergencias_reportadas` e `mudancas_de_comportamento_nao_pedidas` |
| `docs/specs/SPEC-PRE-PENTEST.md` | o mesmo em prosa, com as quatro coisas que o `evaluator` precisa ler |
| `AGENTS.md` | `Estado atual` reescrito no início da sessão; as duas SPECs sem gates marcadas |
| `apps/admin/.../timeline.tsx` | o comentário separava impedimento técnico de decisão do dono — agora diz que o primeiro caiu e o segundo continua |
| `turbo.json` · `package.json` | `TZ` no `globalEnv`; `check-fuso` no `lint` da raiz |

### 1.1 O `BUGS-ABERTOS.md` voltou a ser gerado, e isso corrige o sprint 1

No sprint 1 eu editei aquele arquivo **à mão**, porque `bugs_abertos.py` não
estava versionado — e deixei um aviso dizendo isso. O script apareceu em
`.claude/` desde então. **Nesta rodada ele foi usado**, e a contagem passou a
sair do `BUGS.md` de verdade em vez da minha aritmética.

⚠️ Isso expôs um erro do meu próprio sprint 1: o arquivo dizia **86 abertas**
contra **28** reais. O aviso manual que escrevi lá era honesto sobre o método e
errado sobre o número — o que é exatamente a diferença entre um snapshot mantido
à mão e um gerado.

### 1.2 O B54 quase ficou aberto depois de consertado

Ele estava na tabela como `**aberto** — dono: fullstack-developer` **depois** de
eu já ter migrado o editor de avisos. Só apareceu porque regenerei o
`BUGS-ABERTOS.md` e li a lista. É a classe do **B336** (32 achados consertados e
marcados como abertos) tentando acontecer de novo, e o gerador foi o que pegou.

---

## 2. ⚠️ Divergência da SPEC, reportada (AGENTS, regra 1)

**O `inventario_do_fuso` está incompleto.** A D77 diz "migra tudo junto" e a
spec converte isso em lista de 7 pontos, com a justificativa explícita de que
*"a palavra 'tudo' vira lista, senão cada leitor decide o próprio escopo"*.

Existe um oitavo: `packages/core/src/time/sao-paulo.ts` + `clinic-date.ts`.
**Achado pela trava do critério 8, não pela leitura da spec** — o que significa
que a D77 foi decidida sem que ele fosse conhecido.

O texto de `inventario_do_fuso` **não foi reescrito**: ele é o que o dono leu e
aprovou. A correção está em `divergencias_reportadas`, no espelho `.md` e no
B353.

---

## 3. Os dois bugs novos

| ID | Sev | O que é | Por que não foi resolvido agora |
|---|---|---|---|
| **B353** | 🔵 dívida | Duas implementações de conversão de fuso, contra a letra do critério 9 | **22 arquivos** no caminho clínico (agenda, WhatsApp), com semântica de hora inexistente diferente. ⚠️ **MEDIDO, e os dois números que publiquei primeiro estavam errados** — ver §7 |
| **B354** | 🔵 teste | `playbook.test.ts` reprova por TEMPO sob carga (1 em 4 rodadas aqui; **1 em 2** na máquina do `evaluator`) | Conserto proposto (subir o import pesado para o topo), mas é arquivo de outro sprint |
| **B355** | 🟡 | `saldo-dialog` gravava `${data}T12:00:00.000Z`: informar o saldo de HOJE entre 00:00 e 09:00 de São Paulo era recusado, nove horas por dia | **corrigido** por decisão do dono. Achado pelo `evaluator`, não pela minha varredura nem pela trava |

⚠️ O B353 **nasceu de uma pergunta do dono** ("esse módulo de São Paulo não dá
para reutilizar?"), não de uma varredura minha. A resposta honesta era "dá, mas
não daqui" — e transformá-la em ID foi melhor que deixá-la enterrada num
comentário de allowlist, que é onde ela estava indo parar.

---

## 4. Contratos: um mudou, e está declarado

`intervaloDoPeriodo` passou a **lançar** em período fora de faixa. É mudança de
contrato de uma função exportada de `@repo/contracts`. Registrada em
`mudancas_de_comportamento_nao_pedidas` na SPEC e no docblock da própria função;
os dois call-sites reais validam antes, então nenhum caminho de produção muda.

Exportações novas em `@repo/contracts`: `FUSO_DO_NEGOCIO`, `mesNoFusoDoNegocio`,
`diaNoFusoDoNegocio`, `inicioDoDiaNoFusoDoNegocio`, `fimDoDiaNoFusoDoNegocio`,
`inicioDoMesNoFusoDoNegocio`, `paraCampoDataHora`, `deCampoDataHora`.

⚠️ **A fronteira do pacote mudou**: `@repo/contracts` dependia só de `zod` e
agora depende de `date-fns-tz` + `date-fns`. A D77 declara e aceita isso; o
`fuso.ts` repete o porquê no topo, para quem chegar pelo arquivo.

---

## 5. Para a próxima sessão

- **Decisão pendente do dono**: o B353 vale um sprint próprio?
- **O `max-h` da linha do tempo pode voltar** — o impedimento técnico caiu
  (B119 medido). A volta é decisão de produto, não consequência da medição.
- **O B54 deixou uma ponta**: o campo do editor de avisos não ganhou rótulo de
  fuso. O registro do bug pedia ("rotular o campo com ela"); é copy, e copy é
  decisão de produto.
- **Sprint 3 desta spec segue `todo`** — franquia de IA como feature + retry do
  scribe.
- ⚠️ **Nada foi mergeado.** A branch está 10 commits à frente de `dev`, sem PR.

---

## 7. A equivalência das duas implementações, MEDIDA (B353)

O dono fez a pergunta que resolve: *"são arquivos diferentes mas resultam no
mesmo horário?"*. Medi em vez de argumentar — todos os dias de 6 anos varridos e a lista de divergências **fechada em 2** —, e a trava fica em
`packages/core/src/time/equivalencia-com-contracts.test.ts` (8 casos). Ela mora
no `core` porque `core → contracts` é permitido e a inversa seria ciclo.

☠️ As duas divergências são as **meia-noites de 15/10/2017 e 04/11/2018**, os dias em que o horário de verão começou: o módulo à mão devolve `null` (faz
round-trip e percebe); o meu, com `date-fns-tz`, devolve `02:00Z` e inventa. **O
código antigo é o mais cuidadoso dos dois.**

Isso muda a natureza da dívida: não são duas réguas que podem divergir em
silêncio — são duas implementações provadamente equivalentes, com uma diferença
nomeada e travada.


---

## 6. ⚠️ O B227, que a 1ª rodada deixou passar

O `evaluator` reprovou este gate por um motivo simples e certo: **o B227 é a
`origem` declarada do sprint**, e continuava descrevendo o comportamento antigo
em três lugares. Doc desatualizada no ponto exato de uma divisão de dinheiro é o
que a regra 1 do AGENTS.md manda reportar — e eu era quem devia ter reportado.

| Onde | O que dizia | Agora |
|---|---|---|
| `apps/admin/lib/actions/costs.ts` (docblock de `getPainelDeCustos`) | "o numerador… é **UTC por decisão registrada**"; "manda o denominador"; "alinhar os dois é decisão do dono" | reescrito: os dois lados são São Paulo, não há régua que "manda" |
| `docs/BUGS.md`, linha B227 | "decidido e declarado — manda o denominador" | **RESOLVIDO (17/08)** pela D77 |
| `docs/PENDENCIAS-GO-LIVE-ADMIN.md §2.1` | listado como **decisão do dono em aberto** | ✅ decidido e feito; o cabeçalho da seção passou de "duas em aberto" para "uma" |

⚠️ **E a conciliação corrigiu o diagnóstico original do B227**: ele dizia que o
denominador era São Paulo. Não era — era o **B352**, hora local do processo. O
descasamento nunca foi numerador × denominador; era o denominador brigando
consigo mesmo. Isso só apareceu ao migrar.

Na mesma passada, a tabela §3 do `PENDENCIAS` deixou de listar **B119** e **B54**
como abertos — os dois fecharam neste sprint e continuavam lá.
