# Trava de acesso a dado clínico — a regra virou código

**Branch:** `feat/trava-dado-clinico` (base: `dev`)
**Origem:** `docs/REGRA-ACESSO-DADO-CLINICO.md`. Alicerce do Admin — feito **antes** dele.

## O que isto é

Hardening, não feature. **Quem já podia ver, continua vendo igual.** O que muda é que o
gate deixou de morar na memória de quem escreve a consulta e passou a morar no caminho.

A regra existe porque a mesma classe de bug apareceu em **quatro épicos seguidos**, sempre
do mesmo jeito — consulta nova que carrega campo clínico e esquece o gate:

| Épico | Como vazou |
|---|---|
| 14 | ficha do paciente carregava `draft` + `entry` sem condição; SECRETARIA lia tudo pelo payload |
| 29 | `getAudioUploadUrl` só checava papel e autoria |
| 30 | trava de autoria fail-open; `discardSession` como segunda porta |
| 31 | aba de procedimentos carregava `queixaPrincipal` para qualquer um |

O `/security-review` pegou todos — mas é rede: pega **depois** de cair.

---

## 1. O ponto único

**`apps/web/lib/clinical-access.ts`** é o único lugar do app que lê `ProntuarioDraft` e
`ProntuarioEntry`. A regra pura (quem pode, e como conteúdo se separa de metadado) vive em
**`packages/core/src/clinical/access.ts`**, para ser testável por papel sem tocar banco —
duas listas de campos clínicos em dois pacotes divergiriam no primeiro campo novo.

**A trava é o TIPO, não a convenção.** O conteúdo não vem solto no objeto: vem dentro de
`content`, que é `null` quando o papel não pode ler.

```ts
type ClinicalDraft = { id, state, updatedAt, … } & { content: DraftContent | null }
```

Quem quiser `structured` é obrigado pelo TypeScript a tratar o `null`. O caminho "esqueci o
gate" deixa de compilar em silêncio — e no código refatorado o `?.` que aparece não é
defensivo, é o tipo cobrando o tratamento.

Três construtores de autorização, e a diferença entre eles importa:

- `clinicalAccessFor(ctx)` — o caminho normal, resolvido pelo papel. Fail-closed.
- `CLINICAL_ACCESS_METADATA_ONLY` — nega sempre, de forma explícita.
- `clinicalAccessGrantedBy(reason)` — para gate próprio já comprovado, **exigindo o motivo
  por escrito**. Um `boolean` solto não deixa rastro de por quê; o `reason` aparece no diff
  e no grep, então conceder acesso sem explicar fica visível na revisão.

## 2. O que foi refatorado

Dez arquivos, todos os sítios conhecidos:

| Superfície | O que mudou |
|---|---|
| Ficha do paciente | `include: { entry: true }` sob um `if` → helper com `access` |
| Aba de procedimentos | `queixaPrincipal` só existe se `content` não for nulo |
| Fluxo de revisão | o `include` de `entry` **deixou de existir** |
| Dashboard ("aguardando revisão") | `readDraftsWithAppointment` com metadata-only |
| Página do encontro, stream SSE | metadata-only explícito |
| `scribe.ts`, `signature.ts`, `plan-change.ts`, `prontuario.ts` | leitores do helper |

**A exportação (Épicos 23/27) continua funcionando** — ela lê conteúdo por desenho, sob o
gate próprio de `prontuario:read_content` que já verificava em `actions/clinical-export.ts`.
Está na lista de exceções do guard **com o motivo escrito**, junto do link do paciente
(`/p/[token]`), que não tem sessão nem papel: quem autoriza lá é o token de uso restrito
mais o segundo fator.

Uma correção que a refatoração expôs: `DocumentsPanel`, assinatura e compartilhamento usavam
`readOnly` como sinônimo de "aprovado" — e o helper tipar `appointment`/`patient` como
anuláveis revelou que o dashboard assumia não-nulo onde o RLS pode devolver nulo (linha
cross-tenant legada). Passou a filtrar em vez de assumir.

## 3. O guard automático

**`scripts/check-clinical-access.mjs`**, preso ao `lint` do `web` (roda antes do ESLint) e
disponível solto como `pnpm lint:clinical`.

Cobra as três formas pelas quais os bugs nasceram:

1. **ler** `ProntuarioDraft`/`ProntuarioEntry` fora do helper;
2. **`include`** de `draft`/`entry` — traz o conteúdo inteiro sem digitar campo clínico
   nenhum (§4 do doc);
3. **campo clínico dentro de bloco `select`/`include`** — pedir o campo ao banco.

Não cobra ESCRITA, de propósito: criar ou atualizar rascunho não vaza nada, e proibir isso
obrigaria a mover metade do `scribe.ts` para o helper sem ganho de segurança.

**Provei que ele reprova**, com uma violação plantada:

```
apps/web/app/(app)/ajustes/page.tsx:30
  lê ProntuarioDraft/ProntuarioEntry direto. Use os leitores de lib/clinical-access.ts.
apps/web/app/(app)/ajustes/page.tsx:30
  pede campo clínico ao banco. Quem monta select de conteúdo é lib/clinical-access.ts.
2 ocorrência(s).                                                       → exit 1
```

Guard que nunca falhou não é guard.

### Duas decisões sobre o guard que valem registro

**Por que script e não regra de ESLint.** A restrição é de arquitetura ("este modelo só é
lido num arquivo"), não de sintaxe. Um plugin próprio no monorepo custaria mais para manter
do que estas quarenta linhas.

**A primeira versão da regra 3 era barulho, e eu a troquei.** Ela procurava o nome do campo
em qualquer lugar de uma página — e acusava `draft.content?.structured`, que é justamente a
leitura **já gateada**. Guard que grita à toa treina todo mundo a ignorá-lo: custo negativo.
Agora ele varre blocos `select`/`include` com contagem de chaves e só acusa quem pede o
campo ao banco.

Também corrigi a numeração de linha: eu removia comentários mas contava linhas no texto já
encolhido, então o guard apontava a linha errada — pior que não avisar, porque queima a
confiança na ferramenta.

## 4. Testes por superfície

11 testes em `packages/core/src/clinical/access.test.ts`:

| Papel | Resultado |
|---|---|
| MEDICO | recebe o conteúdo |
| ADMIN,MEDICO | recebe (quem acumula os papéis atende) |
| SECRETARIA | **negado** — é o vazamento do Épico 14 |
| ADMIN puro | **negado** — gestor não lê prontuário (decisão de 21/07) |
| vazio, desconhecido, `"medico"` minúsculo | **negado** (fail-closed) |

O teste que importa não confere só a flag: ele **varre o payload inteiro, incluindo
aninhados**, afirmando que nenhum campo clínico sobrou. Não basta a tela esconder — se o
campo veio no payload, vazou, e o DevTools mostra. Há um teste do próprio varredor
(`clinicalFieldsPresent`) porque, se ele só olhasse o primeiro nível, o teste principal
passaria à toa.

## 5. Security review — um achado, meu

### Médio · concessão de conteúdo antes da checagem de autoria

`loadEntryContext` (usada por `addAddendum` e `editEntryWithinWindow`) concedia acesso ao
conteúdo com o motivo *"a autoria é revalidada em seguida"*. **"Em seguida" é fail-open
disfarçado**: a nota inteira já estaria em memória antes da checagem, e bastaria um terceiro
chamador devolvê-la para vazar.

Olhando o que as ações **realmente** usam — só `signedAt` e `icpSignedAt`, para calcular a
trava dos 30 minutos — o conteúdo nunca foi necessário. A concessão existia por hábito.
Passou a `CLINICAL_ACCESS_METADATA_ONLY`.

Depois disso sobra **uma única concessão em todo o app**: `applyAnamnese`, que precisa de
`structured` para acrescentar sem sobrescrever, e onde a autoria é verificada **antes** da
leitura. Essa ordem é a diferença entre as duas.

**Limpo no resto:** nenhuma leitura clínica fora do helper (verificado pelo guard); as duas
exceções têm gate próprio documentado; o RLS continua como camada de baixo e o helper como a
de cima — o doc é explícito em que RLS não sabe nada sobre papéis, e é isso que dá a falsa
sensação de proteção.

## 6. Verificação

```
pnpm turbo lint check-types test   → 17 tasks, 17 successful  (guard incluso no lint do web)
pnpm turbo build                   → 3 tasks, 3 successful
node scripts/check-clinical-access.mjs → ✓ nenhuma leitura fora do ponto único
```

### Limitação honesta

**Não exercitei as telas com uma conta SECRETARIA.** A prova de que o payload sai sem
conteúdo é por teste unitário sobre a função que monta o payload, mais o guard sobre quem
consulta o banco — não por request real com sessão de recepção. O seed de desenvolvimento
cria uma conta ADMIN,MEDICO; criar uma SECRETARIA na mesma clínica e abrir a ficha de um
paciente com prontuário é o roteiro que fecharia isso de ponta a ponta, e é rápido agora.

## 7. Para o Admin (o próximo)

O doc é duro na seção "O caso do Admin", e a trava construída aqui **não o cobre**: o Admin
lê através de tenants, então usa o cliente base, **sem RLS** — não há rede embaixo. O que
este épico entrega para ele:

- o vocabulário (`CLINICAL_CONTENT_FIELDS`) e a separação conteúdo × metadado já existem;
- o guard já reprova leitura clínica fora do ponto único, e vale para qualquer arquivo novo
  em `apps/web/app` e `apps/web/lib`;
- **falta** a regra específica do Admin: *não toca tabela clínica nenhuma*. Isso pede um
  teste próprio provando que nenhuma query do Admin lê `Patient`, `ProntuarioEntry`,
  `ProntuarioDraft`, `Document` ou `ConsultationSession` — e o guard atual não o faz, porque
  hoje ele proíbe **ler conteúdo fora do helper**, não **tocar a tabela**.

Sugestão para o prompt do Admin: uma quarta regra no mesmo script, restrita a
`apps/web/app/admin/**`, proibindo o nome desses modelos por completo.

## Arquivos

| Camada | Arquivo |
|---|---|
| Regra pura | `packages/core/src/clinical/access.ts` (+ teste), `index.ts` |
| Ponto único | `apps/web/lib/clinical-access.ts` (novo) |
| Guard | `scripts/check-clinical-access.mjs` (novo), `package.json` (raiz e web) |
| Refatorados | ficha do paciente, revisão, encontro, dashboard, stream SSE, `scribe.ts`, `signature.ts`, `prontuario.ts`, `plan-change.ts` |

Sem migration. Sem variável de ambiente nova. Sem mudança de comportamento para quem já
tinha permissão.
