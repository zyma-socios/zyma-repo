# Gate `sincronizar-docs` — Sprint 2 da **SPEC-PRE-PENTEST**

> ⚠️ Pasta compartilhada: `4-` a `15-` são da `SPEC-ADMIN-OPERACAO`. Este `2-` é
> da `SPEC-PRE-PENTEST`.

- **Data**: 2026-08-17
- **Skill**: `sincronizar-docs` (gate universal de fechamento)
- **Árvore**: branch `fix/pre-pentest-s1-corridas-do-suporte`, sobre `7a7357b`
- **Veredito**: 🟢 **PASSA** — sete documentos conciliados, **dois bugs novos
  abertos** e **uma divergência da SPEC** reportada em vez de resolvida em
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
| **B353** | 🔵 dívida | Duas implementações de conversão de fuso no repo, contra a letra do critério 9 | 140 call-sites em 16 arquivos, no caminho clínico (agenda, WhatsApp), com semântica de hora inexistente diferente. É sprint próprio — **pergunta explícita ao dono** |
| **B354** | 🔵 teste | `playbook.test.ts` reprova por TEMPO sob carga (1 em 4 rodadas) | Conserto proposto (subir o import pesado para o topo), mas é arquivo de outro sprint e o gate não conserta o que não é dele |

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
- ⚠️ **Nada foi mergeado.** A branch tem 5 commits à frente de `dev` e continua
  sem PR.
