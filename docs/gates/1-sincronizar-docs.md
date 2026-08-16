# Gate `sincronizar-docs` — Sprint 1 da **SPEC-PRE-PENTEST** (As duas corridas do suporte)

> ⚠️ Pasta compartilhada: os arquivos `4-` a `15-` são da `SPEC-ADMIN-OPERACAO`.
> Este `1-` é da `SPEC-PRE-PENTEST`.

- **Data**: 2026-08-17
- **Skill**: `sincronizar-docs` (gate universal de fechamento de sprint)
- **Árvore**: branch `dev`, sobre `550e063`, com as mudanças deste sprint
- **Veredito**: 🟢 **PASSA** — cinco documentos conciliados, **dois achados de
  documentação** abertos no caminho (§3) e uma divergência doc↔código reportada
  em vez de resolvida em silêncio (§2).

> **Por que este gate não é burocracia neste sprint**: o B336 registra que **32
> achados ficaram consertados e marcados como abertos**. Um bug fechado que a
> doc chama de aberto custa a próxima sessão inteira — alguém vai reabrir o
> arquivo, reler o diagnóstico e reproduzir o que já não existe.

---

## 1. O que foi conciliado

| Documento | O que mudou | Por quê |
|---|---|---|
| `docs/BUGS.md` | B64 e B65: coluna **Fix** preenchida e status `**corrigido (17/08)**`, cada um com a evidência e a ressalva que sobrevive ao fechamento | é a fonte da verdade de bug neste projeto |
| `docs/BUGS-ABERTOS.md` | as duas linhas saíram da seção 🟡; contador da seção **39 → 37**; topo **88 → 86 abertas** e **173 → 175 fechadas** | é o snapshot que alguém lê para saber o que sobra |
| `docs/PENDENCIAS-GO-LIVE-ADMIN.md` | a linha "B64 · B65" da seção *"Não bloqueia, mas morde cedo"* virou ✅ com a data e a ressalva do foco | era um dos dois lugares que ainda os chamava de pendentes |
| `docs/specs/SPEC-PRE-PENTEST.json` | `sprints[0].progress: todo → review`, mais `gates_resultado` (os quatro), `divergencias_reportadas` e `o_que_ficou_fora` | o `.json` é o canônico |
| `docs/specs/SPEC-PRE-PENTEST.md` | o mesmo, em prosa: cabeçalho do sprint 1, tabela de gates, contagem de suítes e as duas coisas que o `evaluator` precisa ler antes de fechar | o espelho não pode divergir do canônico |

**`progress` é `review`, não `done`, e isso é regra e não modéstia**: a
`convencao_de_avaliacao` desta spec e a regra 3 do `AGENTS.md` dizem que quem
fecha e marca `done` é o `evaluator`. Coder que marca `done` avalia o próprio
trabalho.

### 1.1 O que NÃO foi tocado, de propósito

Os blocos `gates_resultado` e `avaliacao_do_evaluator` do **sprint 3 da
`SPEC-ADMIN-OPERACAO`** (`:945`, `:1070`, `:1071`) descrevem o B64 e o B65 como
abertos. Ficam como estão: são o **registro histórico daquela avaliação**, e
reescrevê-los transformaria a memória do que se sabia então no que se sabe hoje.
Quem quiser o estado atual de um bug lê o `BUGS.md`, que é a fonte declarada — e
que agora responde certo.

---

## 2. ⚠️ Divergência doc↔código, reportada (AGENTS, regra 1)

**A própria SPEC-PRE-PENTEST descreve os call-sites do B65 com o rótulo
trocado.** Ela diz que `apps/web/lib/actions/support.ts` grava o carimbo em dois
pontos — *"a resposta do usuário e a reabertura"*. As **linhas** citadas (`:156`
e `:396`) estão certas; a leitura delas não:

| Linha (antes do sprint) | O que a spec chamou | O que é |
|---|---|---|
| `:156` | resposta do usuário | **abertura do chamado** (`createSupportTicket`) |
| `:396` | reabertura | resposta **e** reabertura — o mesmo call-site, porque reabrir é responder com `reabrir: true` |

Não muda o escopo: os **três** pontos foram migrados de qualquer forma, e o
terceiro (a abertura) só existia porque a spec o contou como um dos dois. Mas o
rótulo errado é o tipo de coisa que faz a próxima pessoa procurar um call-site
que não existe. Registrado em `sprints[0].divergencias_reportadas` e no espelho
`.md`; o texto original de `o_que_foi_revalidado` **não foi reescrito**, porque
ele é o que o dono leu e aprovou.

---

## 3. Os dois achados de documentação

### 3.1 `bugs_abertos.py` não está versionado

O cabeçalho do `BUGS-ABERTOS.md` manda regenerar o arquivo com
`python bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md`. **O script não
existe na árvore** — conferido em 17/08 com uma varredura da raiz inteira, fora
`node_modules` e `.git`.

Consequência prática: quem lê a instrução, não acha o script e desiste deixa o
snapshot desatualizado — que é exatamente o modo de falha do B336. Enquanto o
script não entrar no repositório, a edição é **à mão**, com as três contas que
precisam bater (linha da seção, contador da seção, três números do topo), e isso
está escrito agora no próprio arquivo, em vez de subentendido.

Não virou linha no `BUGS.md`: é dívida de ferramenta de processo, não defeito de
produto. Fica registrado aqui e no cabeçalho do arquivo afetado.

### 3.2 Um comentário do código que descrevia o mundo errado

`packages/db/src/support-reply.ts` explicava por que `avancarLastMessageAt`
existe, mas descrevia um mundo em que só o painel a usava. Depois deste sprint
ela é a **única** forma de escrever o campo, nos dois lados — e o docblock diz
isso, com a data e o motivo de não haver segunda forma. Sem essa atualização, a
próxima pessoa a ler o arquivo continuaria vendo uma função "do admin" e
poderia, com toda a boa fé, escrever uma versão "da clínica".

---

## 4. Não havia contrato para mudar

Nenhum `api_spec` ou `data_models` mudou: a assinatura das server actions é a
mesma, o schema do Prisma não foi tocado e não há migration. O que mudou foi
**quem compara** dentro de uma transação que já existia, e a forma de uma ação
na tela.

Uma exportação pública saiu: `nextLastMessageAt` de `@repo/contracts`. Não é
contrato de API — é função interna do monorepo, sem consumidor fora dele, e a
varredura confirmou zero usos restantes fora da lápide e dos registros
históricos. `check-types` verde nos quatro pacotes é a prova de que ninguém a
importava.

---

## 5. Para a próxima sessão

- **O que sobra do sprint 1**: a medição de **foco em navegador** do B64. Exige
  sessão no painel com 2FA. É a única coisa que um par com sessão acrescentaria.
- **Não confunda com o B63**, que segue aberto e é do sprint 6 (pentest) por
  decisão do dono: `aria-hidden-focus` do `Select` do Radix é outro defeito, na
  mesma tela.
- **Os sprints 2 e 3 desta spec seguem `todo`.** O sprint 2 é o que tem prazo —
  a janela do fuso fecha no primeiro lançamento real em produção.
