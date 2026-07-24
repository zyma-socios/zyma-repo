# Épico 29 — "Encontros": tipos de atendimento

**Branch:** `feat/encontros` (base: `dev`)
**Origem:** reunião de 23/07/2026. Maior épico da Onda 3 e base dos épicos 30 e 31.

## Skills usadas

- **`conserta-design-ruim`** — auditoria mobile do seletor de tipo (alvos de toque, quebra
  em coluna única, ausência de scroll lateral a 375px).
- **`design:ux-copy`** — nomes e descrições dos quatro tipos, rótulos dos campos, empty
  states e as mensagens que dizem *o que falta* em vez de só desabilitar o botão.

## Decisões de produto confirmadas antes de codar

O prompt manda parar e perguntar. Três pontos não estavam decididos e foram confirmados:

| Pergunta | Decisão |
|---|---|
| Até onde vai o rename? | **Só a superfície clínica, com rota nova.** Agenda e financeiro seguem dizendo "consulta" onde o conceito é agendamento ou receita faturada. |
| O que é a "aba alta"? | Ela **não existe** — é uma **coluna do kanban**. Decisão: remover de **todas** as clínicas, movendo os pacientes. |
| Que documento o Exame gera? | **Nenhum.** Os resultados ficam no prontuário, que a reunião definiu como o registro central. |

## Resumo

Quatro tipos de encontro (consulta, procedimento, exame, personalizado), cada um com seus
campos e seus documentos. A rota virou `/encontros` com redirect do caminho antigo. A
coluna "Alta" saiu do kanban. O banco ganhou **uma** coluna.

`lint`, `check-types`, `test` e `build` verdes pelo turbo. `/security-review` rodado: **um
achado Medium, encontrado e corrigido nesta branch** (§7).

---

## 1. A decisão que encolheu o épico: os campos por tipo já existiam

O prompt sugeria um JSON validado na fronteira para não criar dezenas de colunas. Avaliei e
**não foi preciso nenhum dos dois**: `StructuredProntuarioSchema` já tem exatamente os
campos pedidos.

| Tipo | Campo do prompt | Campo canônico que ele alimenta |
|---|---|---|
| Exame | resultados | `resultados` — *"Exames complementares solicitados ou trazidos e seus resultados"* |
| Procedimento | próximos passos | `conduta` — *"Conduta / plano terapêutico"* |
| Personalizado | livre | `observacoes` |

Escrever nos campos **canônicos** em vez de num blob paralelo entrega de graça tudo o que já
foi construído em cima deles: o prontuário renderizado pelo template da clínica, a
exportação clínica do Épico 23, o Bundle FHIR do Épico 27 e o PDF. Um `details` JSON ao lado
seria um segundo lugar onde mora informação clínica — e informação clínica em dois lugares
diverge.

**Resultado: o banco ganhou uma coluna (`type`) e nenhuma outra.**

## 2. Rename — o que mudou de fachada e o que mudou de fato

| Mudou de FATO | Continua igual |
|---|---|
| Rota `/consultas` → `/encontros` (e `/nova` → `/novo`) | Modelo `ConsultationSession` (renomear tabela é risco alto que não entrega nada) |
| Nav, títulos de aba, breadcrumbs, empty states | `SessionState`, `CaptureMethod`, `DocumentKind` |
| Aba "Consultas" do paciente → "Encontros" | Rota interna `/api/consulta/[id]/stream` |
| Módulo "Consultas" da /ajuda → "Encontros" | Categoria financeira **"Consultas"** ⚠️ |

⚠️ A categoria financeira de sistema chamada `"Consultas"` **não pode ser renomeada**: os
lançamentos automáticos a resolvem **por nome** (`systemCategoryId(tx, tenantId, "RECEITA",
"Consultas")` em `appointments.ts` e `financeiro.ts`). Renomear quebraria a receita
automática de consulta agendada.

Também ficaram como estavam, por serem métricas de **agendamento**: o card "Consultas"/
"Última consulta" da ficha do paciente (conta `Appointment`), o painel "Consultas de hoje" e
"Consulta realizada/registrada" na linha do tempo.

**Links antigos não quebram.** `redirects()` no `next.config.ts` cobre os três formatos,
verificado no servidor:

```
/consultas                 -> 307 /encontros
/consultas/nova            -> 307 /encontros/novo
/consultas/<id>/revisao    -> 307 /encontros/<id>/revisao
```

`permanent: false` (307) de propósito: 308 fica no cache do navegador praticamente para
sempre e não há como desfazer na máquina de quem já acessou.

## 3. Os quatro tipos

| Tipo | Campos | Documentos | IA / consentimento |
|---|---|---|---|
| **Consulta** | (transcrição) | Receita · Atestado · Pedido de exame | **sim** |
| **Procedimento** | Procedimento realizado · Próximos passos (opcional) | Atestado | não |
| **Exame** | Exame · Resultados | **nenhum** | não |
| **Personalizado** | Título do registro · Registro | os três, à escolha | não |

O fluxo do scribe **não foi tocado**: consulta continua passando pelo consentimento, pela
escolha de captura e pelo worker. Os outros três entram por `createManualEncounter`, que
cria a sessão já com o conteúdo e um rascunho em `AGUARDANDO_REVISAO` — o médico ainda revisa
e aprova. Nada entra no prontuário sem aprovação.

### Por que uma action nova em vez de reaproveitar o par existente

`startConsultationWithConsent` grava um `Consent` de versão `v1-gravacao-ambiente`, cujo
texto diz que o paciente concordou com a **gravação** da consulta. Um procedimento digitado à
mão não tem gravação: registrar esse consentimento gravaria na trilha de auditoria da clínica
que o paciente concordou com algo que nunca lhe foi proposto — e essa trilha vai inteira na
exportação clínica. `CreateManualEncounterSchema` recusa `CONSULTA` justamente para não
existir uma segunda porta que chegue ao scribe sem passar pelo gate.

## 4. Franquia de IA — só a consulta debita

O débito é atômico e mora no worker do scribe, que só roda para captura de áudio. Mas a
garantia não pode depender de *"o worker não é chamado"*: basta alguém criar um caminho novo.
`encounterUsesAi()` é a pergunta única que o consentimento, a franquia e a gravação
consultam, com teste fixando que `ENCOUNTER_TYPE_ORDER.filter(encounterUsesAi)` é
exatamente `["CONSULTA"]`.

## 5. Coluna "Alta" removida

`DEFAULT_PATIENT_STAGES` perdeu "Alta" (clínicas novas) e a migration remove das que já
existiam. Três travas, porque isto **move paciente**:

1. só mexe em coluna cujo nome ainda é exatamente `'Alta'` — quem renomeou deu outro
   significado a ela e fica de fora;
2. só remove se sobrar ao menos uma coluna no tenant — kanban com zero colunas não tem para
   onde arrastar ninguém;
3. os pacientes vão para a **última coluna restante** (maior `order`), que é onde "Alta"
   ficava — ninguém volta para o começo do funil.

O `UPDATE` vem antes do `DELETE`: `Patient.stageId` é `ON DELETE SET NULL`, então a ordem
inversa deixaria pacientes órfãos de coluna em vez de movidos.

## 6. Autoria (Épico 14) — intacta e ampliada

`assertSessionAuthor` segue em toda transição de sessão. E a emissão de documento **ganhou**
a trava que faltava: `issueDocument` agora exige que quem emite seja quem conduziu o
encontro, confere o paciente contra o do encontro (o do cliente não é fonte de verdade) e
valida `canIssueDocument(type, kind)` no servidor — esconder botão não é controle de acesso.

## 7. `/security-review` — um achado, corrigido

### Medium · bypass do gate de consentimento de gravação

**Causa raiz — uma invariante que este épico quebrou.** Antes, toda sessão nascia por
`startConsultationWithConsent`, então *"existe sessão"* implicava *"existe consentimento"*.
Com procedimento, exame e personalizado isso deixou de ser verdade. `chooseCapture` e
`getAudioUploadUrl` só verificavam papel e autoria, nunca o tipo.

**Exploração.** Server action é endpoint HTTP — fato que o próprio comentário de
`finalizeRecording` já registrava. Um MEDICO autenticado criava um Exame (sem `Consent`) e
chamava `getAudioUploadUrl({ sessionId })` na mão, recebendo URL assinada para subir áudio do
paciente em `tmp-audio/<tenant>/<sessionId>/`. Áudio de paciente no storage sem o registro de
consentimento que o produto promete na tela.

**Correção.** `assertRecordable()` em `chooseCapture` e `finalizeRecording`, e checagem
equivalente em `getAudioUploadUrl` — todas derivando de `encounterUsesAi(session.type)`, a
mesma pergunta que decide a franquia. Consentimento de gravação e uso de IA acompanham o
mesmo fato, então têm que sair da mesma função.

**Demais superfícies revisadas e limpas:** mass-assignment nos campos do prontuário
(`pickEncounterFields` descarta chave que o tipo não declara, com teste), SQL da migration
(sem entrada de usuário), `redirects()` (destino relativo, não controla host — não é open
redirect), XSS (React escapa; o PDF é `pdf-lib`, não HTML).

**Anotado, não corrigido (pré-existente):** `appointmentId` chega do cliente sem verificação
de dono dentro do tenant, em `startConsultationWithConsent` e agora também em
`createManualEncounter`. O RLS limita ao tenant e o impacto é intra-clínica. Fica para um
épico de RBAC.

## 8. Verificação

```
pnpm turbo lint check-types test   → 17 tasks, 17 successful
pnpm turbo build                   → 3 tasks, 3 successful  (rotas /encontros no manifesto)
```

- **Testes novos:** 17 em `packages/core/src/encounter/rules.test.ts` — documento por tipo,
  franquia só na consulta, consentimento acompanhando o uso de IA, campos obrigatórios e a
  poda de campo alheio.
- **Migração de dado, conferida no banco:**
  ```
  ConsultationSession.type  NOT NULL  default 'CONSULTA'::"EncounterType"
  enum EncounterType        CONSULTA, PROCEDIMENTO, EXAME, PERSONALIZADO
  linhas sem type ............................. 0
  linhas preexistentes não-CONSULTA ........... 0
  colunas de kanban chamadas 'Alta' restantes . 0
  ```
  O `DEFAULT` numa coluna `NOT NULL` é o que garante o item do DoD: todo encontro que já
  existia virou `CONSULTA` sem precisar de `UPDATE`.
- **Redirects:** os três formatos verificados por request real (§2).
- **Interface:** os quatro tipos verificados trocando de tipo na tela — o formulário troca
  junto (Exame → "Exame" + "Resultados"; Procedimento → "Procedimento realizado" +
  "Próximos passos (opcional)"; Personalizado → "Título do registro" + "Registro"), e o
  bloco de consentimento **some** nos tipos manuais. A 375px: sem scroll lateral, alvos de
  toque de 293×88px.

### Limitação honesta

O banco de dev tem **zero** `ConsultationSession` e zero colunas de kanban, então a migração
de dado rodou como no-op aqui — está correta, mas **não foi exercitada com dado real**.
Verifiquei o que dá para verificar (default da coluna, enum, contagens). O RLS, aliás,
confirmou-se ativo: uma tentativa de inserir sessão fora de `withTenant` foi recusada pela
política.

A única conta de QA é SECRETARIA, que não conduz encontro. A verificação de interface foi
por andaime temporário em `(public)/p/preview-epico29`, **removido antes do commit** — a
lista de rotas do build confirma. **Nada foi testado com dado clínico real:** vale rodar o
fluxo dos quatro tipos numa conta de médico antes do teste interno.

## 9. Fora do escopo

- Anamnese dirigida e adendo (Épico 30), estoque (Épico 31), IA nova e ICP: não tocados.
- **Nenhum tipo novo de documento foi criado.** Laudo/resultado de exame seria documento
  médico-legal e o texto não passou pelo jurídico — por isso Exame não emite documento.
  Se o Dudu aprovar um texto de laudo, isso é um épico próprio: novo `DocumentKind`,
  migration, template de PDF e disclaimer.
- Filtro por tipo na lista de encontros não foi feito (a lista mostra o tipo em cada linha).
  Vale quando houver volume.

## Arquivos alterados

| Camada | Arquivo |
|---|---|
| Contrato | `packages/contracts/src/encounter.ts` (novo), `enums.ts`, `patient.ts`, `index.ts` |
| Banco | `schema.prisma` + `migrations/20260723211710_encounters_and_stages/` |
| Domínio | `packages/core/src/encounter/rules.ts` (+ teste), `index.ts` |
| Servidor | `lib/actions/scribe.ts`, `lib/actions/documents.ts`, `lib/first-steps.ts` |
| Rotas | `app/(app)/consultas/**` → `app/(app)/encontros/**`, `next.config.ts` |
| Interface | `components/scribe/new-encounter.tsx` e `consent-gate.tsx` (novos, substituem `new-consultation.tsx`), `documents-panel.tsx`, `review-client.tsx`, `nav.ts`, `patient-tabs.tsx`, `ajuda/*`, telas de paciente/agenda/início |

Nenhuma variável de ambiente nova.
