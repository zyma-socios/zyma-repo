# SPEC-ICP-CERTILLION — Assinatura ICP-Brasil de verdade

> Espelho de leitura do `SPEC-ICP-CERTILLION.json`. **A fonte canônica é o JSON** — em divergência, o JSON vence.
> Criada e revisada em 20/08/2026. A revisão cruzou a SPEC contra o código real e aplicou 14 correções de fiação.
> Atualizada em **24/08/2026**: bloco `meta`, os 19 acceptance criteria do sprint 1 numerados e taggeados
> `@spec:AC-1.x.y`, e a **Q1 respondida**. O prompt de execução do sprint 1 está em
> `docs/sessoes/prompt-sprint-1-icp-certillion.md`.
>
> ⚠️ **Atualizado em 25/08/2026, ao fim do sprint 2** — e este espelho está
> DEFASADO em relação ao JSON quanto ao sprint 2. O que mudou lá e não aqui:
> as decisões **D61** (teto de teste de 30 s), **D62** (retenção de 12 meses da
> `SignatureSession`) e **D63** (`signatureAdapter` no manifesto de exportação);
> a confirmação da **D58** pelo DONO (não pelo fornecedor — a pergunta ao
> Rodrigo segue aberta); os `gates_executados` das quatro rodadas; e **três
> criteria alterados APÓS a implementação** (`AC-2.2.1`, `AC-2.2.2`,
> `AC-2.3.3`), que o JSON marca como prova mais fraca.
>
> ⚠️ **E o mesmo vale para o SPRINT 3, fechado em 28/08/2026** — este espelho
> **não** carrega o resultado dele. O sprint 3 está em `done` **delimitado**
> (aprovado na 4ª avaliação do `evaluator`, contra o HEAD `2847edf`), e o que
> mora só no JSON é: as decisões **D64–D75** — inclusive a **D75**, que
> **REVERTE a D74** (o PDF órfão FICA no bucket) —, os `gates_executados` das
> **21 rodadas**, o `progress_nota` com o que este `done` **não** afirma
> (nenhum dos seis gates mediu o HEAD), as `dispensas_do_dono` (AC-3.2.3 e
> AC-3.3.2, risco aceito e **não** teste que passou) e os 2 criteria que seguem
> abertos (AC-3.2.6, AC-3.3.6).
>
> ✅ **Atualizado em 28/08/2026 — o SPRINT 4 foi numerado ANTES de começar.** A
> `criar-specs` rodou em **modo Revisar** sobre ele, cumprindo a pré-condição que
> o próprio prompt de execução registrava: os **24 acceptance criteria em prosa
> viraram 28 numerados e taggeados** `@spec:AC-4.x.y` — 6 na 4.1, 9 na 4.2, 13 na
> 4.3. Entraram junto a **superfície de teste** nomeada por feature, o
> `page_structure` da 4.3 e as **Q4 e Q5 respondidas**. ⛔ A pré-condição está
> fechada no JSON e **não se reabre**.
>
> ⛔ **Não reescrevi o espelho inteiro de propósito**: ele tem 300+ linhas e
> reescrevê-lo à mão no fechamento é a maneira mais rápida de introduzir
> divergência nova. Quem precisar dos sprints 2 e 3 exatos **lê o JSON**, que é o
> canônico e está completo. Regenerar este espelho é trabalho do
> `criar-specs` modo Revisar, e está registrado aqui para não se perder.

## Uma pergunta ao dono ainda aberta (era duas)

**✅ Q1 — ordem. RESPONDIDA em 24/08/2026: a implementação ENTRA AGORA.** O
`RASCUNHO-SPEC-ICP-BRASIL.md` registrava decisão do dono de escrever a SPEC de ICP **depois** de
implementar a SPEC-ASSISTENTE-IA (sprints 2–8). Aquela SPEC **fechou inteira em 24/08/2026** — 8
sprints em `done`, o sprint 8 aprovado na 2ª rodada do evaluator. A condição foi cumprida, então o
**sprint 1 está desbloqueado** e nenhum coder precisa esperar. ⛔ Não reabrir: a pergunta não
caducou, foi respondida. A credencial de integração vale 90 dias a partir de 20/08/2026 (≈18/11) e é
prorrogável por e-mail — o relógio corre, não é fatal.

**✅ Q2 — teto de assinaturas por plano.** Respondida em 30/08/2026: **SOLO 200 · CLINICA 700 ·
PRO 1.500**/mês (dono). O sprint 5 saiu de `bloqueado` para `pending`. Ver o fim deste documento.

Independente da ordem, o bloqueio de go-live continua: `AGENTS.md` e `CHECKLIST-LANCAMENTO` listam
a assinatura em mock como impeditivo. E quando esta SPEC fechar, revisitar o **sprint 3 da
SPEC-WEB-SITE** (migração de acervo em lote), em standby condicionado a "a assinatura ICP ter
validade real".

---

## O fornecedor

**E-SEC Tecnologia em Segurança de Dados Ltda** · CNPJ 03.242.841/0001-01 · Florianópolis/SC
Contato: **Rodrigo Sodré — rodrigo@esec.com.br**

- **Credenciais** recebidas por e-mail em 20/08/2026. ⚠️ Nunca no repositório.
- **Credencial de desenvolvimento:** 90 dias (até ~18/11/2026, prorrogável) · 200 assinaturas/mês ·
  arquivos até 100 KB (**rígido**). O contrato de produção entra **antes do go-live** (D57) — a
  liberação verbal para usar em produção é rede de segurança, não o plano.
- **As 200/mês são um balde único** — não existe chave separada de teste. Folgadas para
  desenvolver, mas não deixar suíte automatizada chamar a API real, e reaproveitar o mesmo PDF de
  teste sempre que possível.
- **Base URL:** `https://cloud.certillion.com/css/restful/application`
  (`cloud-ws.certillion.com` **só** para `psc=CERTILLION_SIGNER` — trocar dá 404)
- [Kit de integração](https://github.com/certillion/ai-integration-kit) · [Referência da API](https://certillion.com/certillion-api/api-certillion-assinatura-digital-documentacao/) · [Tutoriais](https://certillion.com/certillion-api/tutoriais/)

**Preço (PAdES AD-RB):** Flex 0–999 R$ 0,33 · Essencial 1.000–4.999 R$ 0,22 · Profissional
5.000–24.999 R$ 0,15 · Empresarial 25.000–49.999 R$ 0,10. Inclui 200 KB de transmissão por
assinatura; cada 1 MB extra equivale a 1 assinatura. Pós-pago, sem franquia mínima.

---

## Decisões

> ⚠️ **Esta tabela é um extrato de D50–D59 e parou aí.** As decisões **D60–D88**
> nasceram durante os sprints 1 a 5 e vivem **só no JSON**, que é o canônico —
> `decisoes` em `SPEC-ICP-CERTILLION.json`. Não copie nenhuma para cá: duas
> listas com o mesmo item divergem na primeira vez que alguém edita só uma.
>
> ⚠️ **A numeração `D*` COLIDE com a `SPEC-ADMIN-OPERACAO`** (que também tem
> D50 em diante, com conteúdos diferentes) e ninguém decidiu ainda qual das duas
> renumera. **Sempre cite a SPEC junto do ID** — "D80 da `SPEC-ICP-CERTILLION`",
> nunca "D80". É a mesma classe da B424 (tag `@spec:` sem namespace).

| ID | Decisão | Razão curta |
|---|---|---|
| **D50** | **Certillion substitui a BRy.** O adapter da BRy é removido | 228 linhas nunca exercitadas contra API real. Bônus: fecha a dívida B373, que a trava do build não pegava |
| **D51** | **v1 assina tudo em AD-RB**, com o perfil saindo de um mapa por tipo de artefato | É o único perfil precificado. Trocar depois é mudar uma constante |
| **D52** | **A idempotência é nossa**, ancorada no SHA-256 do conteúdo | A doc diz que repetir requisição processada gera cobrança, e não há chave de idempotência no OpenAPI |
| **D53** | **O QR de autenticação é do PSC**, não nosso | São dois QRs diferentes. O nosso é o de verificação, impresso no PDF |
| **D54** | **O documento médico sai pronto para a farmácia** — rodapé, protocolo e QR antes do upload | Regra R10: alterar o PDF depois de assinado invalida a assinatura |
| **D55** | **A página pública não serve o PDF e não mostra o nome completo do paciente** | O farmacêutico já tem o PDF em mãos. Servi-lo de novo transformaria o protocolo em chave de acesso ao documento clínico |
| **D56** | **Sem backfill.** Documento anterior ao sprint 3 não ganha QR | Backfill exigiria regerar e re-assinar — nova cobrança por documento, e o PDF assinado é imutável |
| **D57** | **A credencial de integração serve para desenvolver, não para lançar** | Implementar já, enquanto o fornecedor responde o preço do AD-RT e do AD-RA — são essas respostas que definem qual contrato assinar. Ver G3 |
| **D58** | **O certificado é do médico, e a franquia dele também** — e isso se diz na cara dele | Os erros `212`/`218` são "conta do usuário sem crédito no PSC", e o escalonamento é para o PSC. Sem aviso, o primeiro erro vira chamado nosso |
| **D59** | **O painel fala de preservação de longo prazo em linguagem de médico** | Sem jargão. Nenhuma sigla de perfil aparece na interface — assim trocar o perfil depois não exige mexer na copy |

**A consequência da D51 que não pode ser esquecida:** o prontuário fica sem carimbo do tempo na v1.
Aceitável para lançar, **não é estado final** para guarda de 20 anos. Ver o gap G1.

---

## Os 6 passos da API

Base URL + `/oauth/...`. A mecânica exata está no `certillion-openapi.yaml`, instalado pela
feature 1.1 — em divergência de campo ou tipo, **o YAML vence**.

| # | Chamada | Auth | Devolve |
|---|---|---|---|
| 1 | `POST /client_token` | credenciais no corpo | `access_token` do **sistema** |
| 2 | `POST /document` | Bearer token do sistema | `document_hash` |
| 3 | `GET /authorize` | — (abre no navegador do médico) | 302 para o PSC → volta em `redirect_uri?code=&state=` |
| 4 | `POST /token` | credenciais no corpo | `access_token` de **assinatura** + `expires_in` |
| 5 | `POST /signature` | Bearer token de **assinatura** | `signatures[].status.code` + `transaction_id` |
| 6 | `GET /document/{transaction_id}` | Bearer token do sistema | bytes do PDF assinado |
| 7 | `POST /find-psc-accounts` | Bearer token do sistema | em quais PSCs o CPF tem certificado |

**Armadilhas que a documentação já avisa:**

- `manager_id` recebe o valor do `CLIENT_ID`, e `manager_secret` o do `CLIENT_SECRET`. São nomes de parâmetro, não segredos novos. Omitir dá `invalid_client`.
- `redirect_uri` **não** precisa ser pré-cadastrado, mas precisa ser **idêntico** em `/authorize` e `/token`.
- O `/signature` exige o token do passo 4, não o do passo 1. Usar o errado dá `250 INVALID_ACCESS_TOKEN`.
- **HTTP 200 não significa assinatura válida.** Verificar `status.code === 140` por entrada.
- `expires_in` é a verdade da duração. O `lifetime` pedido é sugestão; quem decide é o PSC.
- Documento enviado e não assinado é expurgado em ~48 h.

---

## Sprints

### Sprint 1 — Adapter exercitado contra a API real · risco **alto**

Nenhum endpoint deste fornecedor foi chamado ainda. É exploratório, por isso vem primeiro.
🟢 **Desbloqueado** (Q1, 24/08). Os **19 acceptance criteria** estão numerados e taggeados
`@spec:AC-1.x.y` no JSON — 5 na 1.1, 8 na 1.2, 6 na 1.3. Prompt pronto em
`docs/sessoes/prompt-sprint-1-icp-certillion.md`.

- **1.1 `estrutura`** — instalar o kit em `docs/certillion/` e **remover o adapter da BRy**, que
  ✅ *confirmado: ainda existe*, com os 5 testes de pé. Remover fecha a dívida B373.
  ✅ **O kit já foi instalado em 24/08** (commit `f8f8606`, 5 arquivos + `PROVENIENCIA.md`); sobra
  apontar o `AGENTS.md`, remover a BRy dos **11 arquivos** que o `grep` acha, e trocar as envs.
- **1.2 `integracao`** — o adapter: PKCE, cache do token de sistema, os 6 passos, mapa de erro por
  `status.code`. Os três passos de assinatura são **métodos independentes**, nunca encadeados.
  Sai daqui a constante **`SIGNATURE_TIMEOUT_MS`**, com o tempo real medido — o sprint 4 consome o
  número, não um relatório em prosa.
- **1.3 `estrutura`** — o port e os contratos estão moldados na BRy e precisam ser recompostos:
  - `signPdf` **sai** do port (junto com `SignPdfRequest`): `visual` e `docType` eram conceitos da
    BRy, e a D54 move o carimbo para a geração do PDF.
  - `PscCredentialSchema` (`uuidCert`, `url`, `token`) vira `SignatureCredentialSchema`
    (`accessToken`, `expiresAt`) — a Certillion devolve outra coisa.
  - A tarja do mock migra de `signPdf` para `downloadDocument`, que é onde os bytes voltam.
  - `SIGNATURE_PROFILE_BY_KIND` tem chave `DocumentKind | 'PRONTUARIO'` — ⚠️ `PRONTUARIO` **não** é
    membro do enum `DocumentKind`.

### Sprint 2 — Sessão do certificado · risco **médio** · depende de 1

- **2.1 `database`** — `codeVerifier`, `lifetimeSec` e `grantedSec` em `SignatureSession`, **mais
  `signatureAdapter` em `Document` e `ProntuarioEntry`** (nasce aqui, não no sprint 4, porque é a
  2.2 que precisa ler o campo). O `expiresAt` passa a vir do `expires_in`. Motivo de erro novo:
  `verifier_ausente` — os motivos do callback passam de **5 para 6**.
- **2.2 `frontend` (`formulario`)** — provedor dinâmico, duração 1 h / 4 h / 12 h com 12 h
  pré-selecionada, os **6** motivos de erro visíveis (a correção mora em `app/(app)/encontros/page.tsx`,
  que hoje desestrutura só `{f,p}`), e toda superfície avisando quando é mock.
- **2.3 `frontend` (`detalhe`)** — dizer ao médico, **antes de dar problema**, que o certificado é
  dele e a franquia vem do provedor dele (D58), e que a preservação de longo prazo está evoluindo
  (D59). O item que mais importa: a mensagem de erro `212`/`218` **nomeia o provedor do médico e
  não oferece o suporte da Zyma como caminho** — é ela que evita o chamado.

### Sprint 3 — Documento médico verificável · risco **alto** · depende de 1

> Vem **antes** de assinar de verdade: o PDF assinado não pode ser tocado depois, então o layout
> final precisa existir antes de se produzir acervo.

- **3.1 `database`** — a fiação sem a qual a rota pública simplesmente não funciona:
  - `verificationProtocol` em `Document` e **`crmUf` em `User`** (não existe hoje — só `crm`).
  - 🔴 **Policy de RLS** `public_verification_lookup` + helper **`withVerificationProtocol`** em
    `packages/db/src/tenant.ts`. `Document` está sob RLS: consulta anônima sem GUC devolve **zero
    linhas**, e a página daria 404 em protocolo válido. O projeto já resolveu isto duas vezes —
    `withShareToken` e `withFeedToken` são o molde.
  - 🔴 **`verificar` entra na allowlist do `apps/web/proxy.ts`**, senão a rota redireciona para `/login`.
- **3.2 `frontend` (`detalhe`)** — rodapé ICP-Brasil, protocolo com ≥128 bits, QR apontando para
  **nós** (nunca para a Certillion), CRM e UF como texto nosso. O código novo mora em
  `lib/pdf-medical.ts` e é **importado** por `lib/pdf.ts` — não inchar um arquivo de 331 linhas, e
  deixar o rodapé testável isolado. **Orçamento de 85 KB por PDF**, com teste que falha se estourar.
  O gerador atual usa `StandardFonts.Helvetica` e já produz PDFs bem abaixo disso — o risco novo é
  o PNG do QR, único ativo binário a entrar.
- **3.3 `api_endpoint` (`detalhe`)** — a rota `/verificar/[protocolo]`, dentro do route group
  `(public)`, anônima, exibindo só o que a D55 permite.

**Por que 85 KB e não 100:** a franquia é 100 KB de envio + 100 KB de retorno, e **o PDF volta
maior** — a assinatura acrescenta bytes. Mirar 100 na origem estoura.

**Sobre enumeração de protocolos:** a defesa primária é a **entropia**, não rate limit. A app roda
em serverless e rate limit em memória não vale entre instâncias — é dívida já registrada no
`AGENTS.md`. Se houver Upstash, usar; se não, registrar a decisão com o número de bits declarado.

### Sprint 4 — Assinar de verdade, sem pagar duas vezes · risco **alto** · depende de **2 e 3**

> São dois pré-requisitos: o **3** pelo PDF (o documento precisa nascer com QR antes de virar acervo
> assinado) e o **2** pela sessão do certificado (sem ela não há token de assinatura).

✅ **Os 28 acceptance criteria** estão numerados e taggeados `@spec:AC-4.x.y` no JSON — 6 na 4.1,
9 na 4.2, 13 na 4.3, dos quais **2 são `:manual`** (`AC-4.2.1`, homologação com validador externo,
⏳ travado pela **D78**; e `AC-4.3.13`, 375px + acessibilidade). Cada feature declara a
**superfície** onde os criteria observam. Prompt de execução em
`docs/sessoes/prompt-sprint-4-icp-certillion.md`.

⚠️ **O baseline de UI da 4.3 foi TRADUZIDO, não colado** (Q4). O arquétipo herdado é `formulario`,
mas o painel de assinatura não é um formulário de create/edit: não há campo para validar nem
preenchimento a perder. Dos seis itens do baseline canônico, **cinco viraram `AC-4.3.1` a
`AC-4.3.5`** — com o *dirty state* traduzido para "aviso ao sair com o lote em andamento", porque
aqui o que se perde não é texto, é assinatura paga — e **dois saíram por falta de objeto**, com a
razão escrita em `features[4.3].baseline_ui`. Colá-los produziria criteria que passam por
**vacuidade**, que é a classe da **B432/D68**.

- **4.1 `database`** — `SignatureAttempt`, com unique em `(tenantId, targetKind, targetId, sourceSha256)`,
  **mais `signingStartedAt` em `ProntuarioEntry`** — a coluna que a 4.2 usa como trava.
  Cada ID é gravado **antes** do passo seguinte começar; retentar retoma de onde parou.
  ⛔ **O unique barra a segunda LINHA, nunca a segunda COBRANÇA** — corrigido em 29/08/2026
  depois de o gate medir **1 linha e 2 assinaturas reais** (F2/S1). Quem serializa execuções
  simultâneas é **`SignatureAttempt.signingStartedAt`**, a trava do ato cobrado, tomada dentro
  de `assinarComRetomada` (migration `20260829130000`); o `transactionId` continua sendo o que
  faz a retentativa **sequencial** só baixar. São três peças com papéis diferentes.
- **4.2 `api_endpoint`** — as actions orquestram os 3 passos, `signingStartedAt` trava a edição
  **desde o início** da assinatura, e o `AuditLog` registra o `contentHash` efetivamente assinado.
  ⚠️ `signingStartedAt` **precisa entrar na projeção `CLINICAL_ACCESS_METADATA_ONLY`** — hoje
  reduzida a `signedAt` e `icpSignedAt`, e é por ela que `editEntryWithinWindow` lê a entry. Sem
  isso a trava não enxerga nada. É o arquivo que o build fiscaliza (invariante 3).
- **4.3 `frontend` (`formulario`)** — **"Assinar selecionados"**: checkbox por artefato pendente,
  todos marcados por padrão, um clique, progresso item a item. Os botões individuais permanecem.

#### Por que o lote NÃO usa o lote da API

O endpoint `/signature` aceita vários documentos no array `hashes`, e foi recusado de propósito:

- **Não economiza dinheiro.** O preço é por assinatura, não por chamada — 4 documentos custam
  4 × R$ 0,33 dos dois jeitos. A franquia de 200 KB também é por assinatura.
- **Economiza pouca rede.** Cada documento continua exigindo upload e download próprios; o lote
  pouparia 3 idas em ~12.
- **Cria falha parcial dentro de uma transação**, com retomada de lote parcial — contra o modelo de
  `SignatureAttempt` por alvo que a 4.1 constrói.

Fica reservado para volume alto, tipo o job de re-carimbo do acervo (gap G1).

**A regra de falha parcial: abortar por padrão, com uma exceção.** Qualquer erro que não seja
específico daquele documento **para o lote** — sessão, certificado, transação não autorizada,
timeout do provedor, e principalmente **o médico cancelando na tela do PSC**, que é a falha mais
provável de um lote. Só os erros do documento em si (`711`, `712`, `713`) marcam o item e **seguem
adiante**. Abortar por padrão é a escolha segura: cada tentativa a mais é dinheiro, e retentar é um
clique.

Isso obriga a 1.2 a criar uma classe de erro própria para `711/712/713` — sem ela, o lote não tem
como distinguir "esse documento deu problema" de "pare tudo".

### Sprint 5 — Controle de custo · risco **médio** · 🟢 **pending** (Q2 respondida em 30/08/2026)

🟢 **Desbloqueado** (Q2, 30/08/2026: SOLO 200 · CLINICA 700 · PRO 1.500/mês). Revisado pela
`criar-specs` em modo Revisar no mesmo dia: os **17 acceptance criteria** estão numerados e
taggeados `@spec:icp-certillion:AC-5.x.y` no JSON — 8 na 5.1, 9 na 5.2 (o baseline `dashboard`
virou AC-5.2.1 a 5.2.3; 'gráfico com tooltip' saiu SEM OBJETO — a tela não declara gráfico). UM é
`:manual` (AC-5.2.9, 375px). **Quatro invariantes** aprovadas pelo dono precedem os criteria
(INV-1 a INV-4 no JSON) — a 4ª: consumo é o ato cobrado, linhas de `SignatureAttempt` com
`transactionId` no mês, no fuso da clínica, **nunca contagem por status** (B453/M15). Gates
completados com `acessibilidade` e `testar-sistema:discriminacao`. ✅ **B424 resolvida NESTE
sprint** (dono, 30/08): a SPEC ganhou `meta.slug: icp-certillion` e as tags do sprint 5 levam o
namespace — teste sem o slug NÃO prova criterion daqui; é a referência para sprints/SPECs novos.
Nos sprints 1–4 a tag segue legada sem slug e a B424 continua viva — conferir **por arquivo**.

> Além do teto por plano, um **teto global da instalação** (`SIGNATURE_MONTHLY_HARD_CAP`). É
> **disjuntor, não regra de negócio**: o limite mensal é da *credencial*, então dois tenants
> pequenos somados podem estourar, cada um dentro do próprio teto. Default 200 durante o
> desenvolvimento; sobe com uma env quando o contrato entrar. Barato de construir e evita o pior
> cenário — a assinatura parar para todo mundo ao mesmo tempo, sem aviso.

- **5.1 `auth`** — `max_signatures_per_month` **atravessa três camadas**: `ENTITLEMENT_KEYS` e
  `PLAN_ENTITLEMENT_SEED` em `packages/contracts/src/entitlements.ts`, o catálogo `PLANS` em
  `billing.ts`, a tabela `PlanEntitlement` no banco, e os editores do admin. `apps/web/lib/entitlements.ts`
  **só lê** — não é onde o teto mora.
  ⚠️ O teste *"o seed cobre TODA chave do catálogo, em todo plano"* fica **vermelho** no instante em
  que a chave entrar sem seed nos 3 planos. É o teste funcionando.
  🔴 **Fecha o vazamento:** consulta MANUAL não consome franquia de IA e mesmo assim gera assinatura.
- **5.2 `frontend` (`dashboard`)** — consumo por tenant, faixa de preço atual, distância para a
  próxima, transferência acumulada e custo **estimado**. `SignatureAttempt` entra em
  `MODELS_PERMITIDOS` (`apps/admin/scripts/admin-access-rules.mjs`), senão o lint do admin reprova.

---

## Passos humanos — o agente não executa

1. **Validação do PDF em ferramenta externa** (validar.iti.gov.br ou Adobe Reader), sprints 1 e 4.
   Exige certificado real e olho humano. O evaluator **cobra** a evidência (print anexado ao
   relatório do gate); não a produz.
2. **Teste do fluxo em celular real** (gap G4). jsdom não escaneia QR.
3. **Resposta do dono**: ✅ Q1 (ordem) respondida em 24/08/2026 — entra agora. ✅ Q2 (tetos) respondida em 30/08/2026 — sprint 5 `pending`.
4. **Duas respostas do fornecedor que nenhum código resolve:**
   - **O preço do AD-RT e do AD-RA.** Destravam o contrato de produção e a decisão do perfil do
     prontuário (P19). Sem elas, contratar é contratar no escuro.
   - **Quem paga o PSC, por escrito.** Se for repassado para nós e não para o médico, a D58 é
     reescrita e a copy da 2.3 muda inteira. **Precisa chegar antes do sprint 2 fechar**, porque é
     ele que produz a copy.

---

## O que muda no banco

| Modelo | Mudança |
|---|---|
| `User` | **aditiva** — `crmUf` (não existe hoje) |
| `SignatureSession` | **aditiva** — `codeVerifier`, `lifetimeSec`, `grantedSec` |
| `SignatureAttempt` | **novo** — torna a retentativa segura *e* é a fonte de verdade do consumo |
| `Document` | **aditiva** — `signatureAdapter`, `verificationProtocol` |
| `ProntuarioEntry` | **aditiva** — `signatureAdapter`, `signingStartedAt` |
| **RLS** | **policy nova** — `public_verification_lookup` + helper `withVerificationProtocol` |
| Entitlements | atravessa `packages/contracts` + banco + admin — **não** é só configuração |

`signatureAdapter` existe por um motivo específico: sem ele, documento assinado no beta pelo mock
**passa a parecer válido** depois de ligar o fornecedor. A decisão é **não re-assinar** o acervo de
teste — marcar permanentemente.

---

## Envs

**Entram:** `SIGNATURE_ADAPTER=certillion|mock` · `CERTILLION_CLIENT_ID` · `CERTILLION_CLIENT_SECRET` ·
`CERTILLION_ENV=test|production` · `CERTILLION_BASE_URL` (opcional)

**Saem:** `BRY_CLIENT_ID` · `BRY_CLIENT_SECRET` · `BRY_ENV`

---

## Lacunas herdadas que esta SPEC fecha

| Lacuna | Onde fecha |
|---|---|
| **L1** — corrida entre render do PDF e a gravação da assinatura | 4.2, com `signingStartedAt` gravado **antes** do upload |
| **L2** — a UI não distingue mock de real | 2.2 |
| **L3** — acervo assinado por mock parece válido | 2.2, via `signatureAdapter` |
| **L4** — lista de provedores hardcoded | 1.3, via `/psc-info` |
| **L6** — falha de autorização silenciosa | 2.2, com a correção em `encontros/page.tsx` |
| **L7** — retry pode cobrar duas vezes | 4.1, com `SignatureAttempt` |
| **L5, L8** | caducaram com a troca de fornecedor |

---

## Gaps conhecidos

**G1 — o prontuário da v1 não tem carimbo do tempo.** Consequência aceita em D51. O re-carimbo
periódico **não entra nesta SPEC**: falta o preço do AD-RT, falta saber se AD-RA existe em PAdES, e
com AD_RB não há carimbo inicial para preservar. *Ação: cobrar o preço, e confirmar com o Dudu se
AD_RB sem carimbo é defensável sob CFM 1.821/2007 e SBIS NGS2.*

**G2 — quatro variáveis de custo em aberto.** "Login com certificado" custa 100% de uma assinatura,
e não se sabe se abrir a sessão conta. `find-psc-accounts` pode ser cobrado. AD-RT e AD-RA não estão
precificados.

Sobre **quem paga o PSC**, a leitura hoje é que **é o médico, não nós** — a documentação da
Certillion descreve `212`/`218` como "conta do usuário sem crédito no PSC" e manda escalar para o
PSC, não para eles. Bate com o mercado: o VIDaaS comercial embute **30 mil assinaturas/mês** no
preço do certificado, 170× o uso de um médico. ⚠️ Mas isso se apoia em documentação **técnica**, não
em cláusula de contrato — e a proposta diz que o valor "será repassado na fatura ou negociado direto
com o provedor", o que abre margem para o arranjo oposto. **A franquia do certificado gratuito do
CFM não está publicada.** Confirmar por escrito antes de publicar a copy da 2.3.

**G3 — o contrato de produção depende de respostas que ainda não chegaram.** O plano (D57) é
desenvolver sobre a credencial de integração e assinar o contrato antes do go-live. Só que o
contrato certo depende do preço do AD-RT e do AD-RA — contratar antes disso é contratar no escuro.
A sequência real:

**implementar → receber os preços → decidir o perfil do prontuário → assinar o contrato → lançar**

**O que não é risco:** a validade jurídica durante o desenvolvimento. Não existe sandbox — toda
assinatura da Certillion é ICP-Brasil real. E 200/mês é folgado para desenvolver.

**O único limite que vira requisito permanente** são os 100 KB por arquivo. É limite rígido: upload
acima é **recusado**, não cobrado a mais. É a origem do orçamento de 85 KB do PDF, e ele continua
valendo depois do contrato, porque em produção o excedente de transferência vira custo.

*Se o plano mudar* e a operação começar sobre esta credencial, o teto de 200/mês passa a ser o teto
do sistema — cerca de um médico — e aí o aval por escrito deixa de ser formalidade, porque a
proposta assinada diz que ela não cobre produção.

**G4 — assinatura no mesmo aparelho.** Se o PSC pedir para escanear um QR no mesmo celular, trava.
Exercitar com aparelho real no sprint 2.

**G5 — documentos de três gerações vão circular.** Anteriores ao sprint 3 sem QR; entre o 3 e o 4
com QR e sem assinatura real. Consequência aceita do fatiamento (D56), não erro.

**G6 — não há PRD.** As decisões D50–D56 fazem o papel de rastreabilidade.

---

## Q2 — respondida em 30/08/2026 (destravou o sprint 5)

**Q2 — qual o teto de assinaturas mensais de cada plano?**

**✅ SOLO 200 · CLINICA 700 · PRO 1.500 assinaturas/mês (dono, 30/08/2026).** Aceita a sugestão
registrada abaixo, com a conta na mesa. O sprint 5 saiu de `bloqueado` para `pending` no mesmo dia.

Enquanto estava aberta, o sprint 5 não começava: o coder chutaria e o evaluator não teria como
reprovar, porque o único critério possível ("não é unlimited") qualquer chute satisfaz.

Contexto para decidir: a R$ 0,33 por assinatura, 2 assinaturas por consulta e ~87 consultas por
médico ao mês dão **~174 assinaturas mensais por médico**.
**Sugestão:** SOLO 200/mês · CLINICA 700 · PRO 1.500 — cada um com ~15% de folga sobre o uso esperado.

Estes números são para o **contrato de produção**, que é o cenário real de venda. Durante o
desenvolvimento o disjuntor global fica em 200 e corta antes de qualquer franquia de plano — é o
comportamento esperado, não bug. **A resposta não precisa esperar o contrato:** decidir os números
agora deixa o sprint 5 pronto para quando ele sair.

---

## Respondidas na revisão do sprint 4 (28/08/2026)

**✅ Q4 — a forma do baseline de UI da 4.3.** Era uma linha só, sem número, com as seis
propriedades do arquétipo `formulario` dentro. **Traduzir e numerar** (dono, 28/08): viraram
`AC-4.3.1` a `AC-4.3.5`, com os dois itens sem objeto descartados **com a razão escrita**.
Uma das cinco é o botão preso da **B446** — e a asserção tem de valer **inclusive** quando o botão
é `type="submit"`, porque `packages/ui/src/button.tsx:97` neutraliza o `onClick` no `loading` mas
**não** o submit (13 botões foram achados assim).

**✅ Q5 — o teto do rate limit por médico (`AC-4.2.9`).** O criterion dizia só "rate limit por
médico testado" — sem número, o coder chuta e o evaluator não tem como reprovar, a mesma forma que
deixou o sprint 5 travado na Q2. **20 assinaturas por 5 minutos, por médico, contando o ATO
COBRADO** e não a requisição HTTP (dono, 28/08). Cabem 5 lotes cheios de 4 artefatos antes de
travar, então a retentativa não dispara a própria trava.

Âncoras da decisão: a abertura de sessão já usa `max: 6` em 5 min (`apps/web/lib/actions/signature.ts:280`)
· o PSC limita ~80 chamadas/min por CPF (R7, teto deles) · a Q2 estima ~174 assinaturas/mês por
médico · o disjuntor de desenvolvimento é 200/mês (D57).

---

## Perguntas ao fornecedor

Preço do AD-RT e do AD-RA · AD-RA existe em PAdES? · o PSC (Valid/VIDaaS, do certificado gratuito do
CFM) cobra por fora? · abrir sessão conta como "login com certificado"? · `find-psc-accounts` é
cobrado? · existe modelo do documento médico no padrão que a farmácia aceita? · existe página de
status? · qual o prazo de vigência do contrato?
