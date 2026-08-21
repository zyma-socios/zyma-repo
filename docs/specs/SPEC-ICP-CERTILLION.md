# SPEC-ICP-CERTILLION — Assinatura ICP-Brasil de verdade

> Espelho de leitura do `SPEC-ICP-CERTILLION.json`. **A fonte canônica é o JSON** — em divergência, o JSON vence.
> Criada em 20/08/2026 · Consome o `RASCUNHO-SPEC-ICP-BRASIL.md`, que preservou o antigo sprint 7 da SPEC-WEB-SITE.

## 🔴 Antes de o primeiro coder pegar o sprint 1

O rascunho registra uma decisão do dono, de 20/08/2026: **escrever a SPEC de ICP depois de
implementar a SPEC-ASSISTENTE-IA (sprints 2–8)**. A SPEC foi escrita antes porque as credenciais da
Certillion chegaram e registrar com a informação fresca é barato — mas **implementar tem ordem**.

**Confirmar com o dono:** a implementação entra agora, ou espera a SPEC-ASSISTENTE-IA fechar?

Independente da resposta, o bloqueio de go-live continua: `AGENTS.md` e `CHECKLIST-LANCAMENTO`
listam a assinatura em mock como impeditivo de lançamento. E quando esta SPEC fechar, revisitar o
**sprint 3 da SPEC-WEB-SITE** (migração de acervo em lote), que está em standby condicionado
exatamente a "a assinatura ICP ter validade real".

**Objetivo:** tirar a assinatura do mock e colocar assinatura ICP-Brasil com validade jurídica em
produção, via API Certillion. Fecha o bloqueio de go-live do `AGENTS.md`.

**Referência de UI:** `apps/web` é o padrão-ouro. Painel de assinatura espelha
`components/scribe/signature-panel.tsx`; a rota pública de verificação espelha `/p/[token]`.

---

## O fornecedor

**E-SEC Tecnologia em Segurança de Dados Ltda** · CNPJ 03.242.841/0001-01 · Florianópolis/SC
Contato: **Rodrigo Sodré — rodrigo@esec.com.br**

- **Credenciais** recebidas por e-mail em 20/08/2026. ⚠️ Nunca no repositório — `.env` local e envs da Vercel.
- **Chave de integração:** 90 dias · 200 assinaturas/mês · arquivos até 100 KB · **não cobre produção**.
- **Base URL:** `https://cloud.certillion.com/css/restful/application`
  (`cloud-ws.certillion.com` **só** para `psc=CERTILLION_SIGNER` — servidor trocado devolve 404)
- **Material:** [kit de integração](https://github.com/certillion/ai-integration-kit) · [referência da API](https://certillion.com/certillion-api/api-certillion-assinatura-digital-documentacao/) · [tutoriais](https://certillion.com/certillion-api/tutoriais/) · collection do Postman por e-mail

**Preço (PAdES AD-RB):** Flex 0–999 R$ 0,33 · Essencial 1.000–4.999 R$ 0,22 · Profissional
5.000–24.999 R$ 0,15 · Empresarial 25.000–49.999 R$ 0,10. Inclui 200 KB de transmissão por
assinatura; cada 1 MB extra equivale a 1 assinatura. Pós-pago, sem franquia mínima.

---

## Decisões

| ID | Decisão | Razão curta |
|---|---|---|
| **D50** | **Certillion substitui a BRy.** O adapter da BRy é removido | Proposta melhor e verificada. 228 linhas nunca exercitadas contra API real são dívida, não ativo |
| **D51** | **v1 assina tudo em AD-RB**; o perfil sai de um mapa por tipo de documento | É o único perfil precificado. Trocar depois é mudar uma constante — bloquear o go-live esperando o preço do carimbo custa mais |
| **D52** | **A idempotência é nossa**, ancorada no SHA-256 do conteúdo | A doc da Certillion diz que repetir requisição já processada gera cobrança adicional, e não há chave de idempotência nem webhook no OpenAPI |
| **D53** | **O QR de autenticação é do PSC, não nosso** | São dois QRs diferentes: o do PSC (o médico escaneia para liberar o certificado) e o nosso (impresso no PDF, o farmacêutico escaneia para conferir) |
| **D54** | **O documento médico sai pronto para a farmácia** — rodapé, protocolo e QR antes do upload | Regra R10: rodapé e QR são do integrador, e alterar o PDF depois de assinado invalida a assinatura |

**Consequência da D51 que não pode ser esquecida:** o prontuário fica sem carimbo do tempo na v1.
A data da assinatura passa a ser o relógio do nosso servidor. Aceitável para lançar, **não é estado
final** para guarda de 20 anos. Ver o gap G1.

---

## Os 6 passos da API

Base URL + `/oauth/...`. A mecânica exata está no `certillion-openapi.yaml` do kit — em divergência de campo ou tipo, **o YAML vence**.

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
- `expires_in` é a verdade da duração da sessão. O `lifetime` pedido é sugestão; quem decide é o PSC.
- Documento enviado e não assinado é expurgado em ~48 h.

**Códigos que viram mensagem para o médico:** 249/250 sessão expirada · 212/218 sem crédito no PSC ·
223/400 assinatura negada ou cancelada · 600/604/605/620 problema no certificado · 301 provedor demorou.
Preservar sempre o JSON bruto no log **antes** de traduzir.

---

## Sprints

### Sprint 1 — Adapter Certillion exercitado contra a API real · risco **alto**

Nenhum endpoint deste fornecedor foi chamado ainda. É trabalho exploratório, por isso vem primeiro.

- **1.1 `estrutura`** — instalar o kit em `docs/certillion/`, apontar do `AGENTS.md`, e **verificar se o adapter da BRy já foi removido** (foi pedido em outra sessão). Envs novas em `.env.example` e `ENVS-POR-APP.md`.
- **1.2 `integracao`** — o adapter: PKCE, cache do token de sistema, os 6 passos, mapa de erro por `status.code`. Os três passos de assinatura são **métodos independentes**, nunca um `assinar()` que os encadeia.
- **1.3 `estrutura`** — perfis viram `AD_RB…AD_RA`, `SIGNATURE_PROFILE_BY_KIND`, lista de PSCs dinâmica, duração vira `[1h, 4h, 12h]`.

**Entregável:** um PDF de teste sai assinado e **passa em validador externo** (validar.iti.gov.br ou Adobe Reader).
**Sai daqui um número que o sprint 4 precisa:** quanto tempo demora uma assinatura com PIN/push, medido.

### Sprint 2 — Sessão do certificado · risco **médio** · depende de 1

- **2.1 `database`** — `codeVerifier`, `lifetimeSec` e `grantedSec` na `SignatureSession`. O `expiresAt` passa a vir do `expires_in`, não do pedido.
- **2.2 `frontend` (`formulario`)** — provedor dinâmico, escolha de duração com 12 h em destaque, os 5 motivos de erro do callback finalmente visíveis, e **toda superfície avisando quando é mock**.

**Entregável:** o médico escolhe provedor e duração, escaneia o QR na página do PSC, e volta com o certificado conectado.

### Sprint 3 — Documento médico verificável · risco **médio** · depende de 1

Vem **antes** de assinar de verdade: o PDF assinado não pode ser tocado depois, então o layout final precisa existir antes de produzir acervo.

- **3.1 `frontend` (`detalhe`)** — rodapé ICP-Brasil, protocolo não sequencial, QR apontando para **nós** (nunca para a Certillion), CRM e UF como texto nosso. **Orçamento de 85 KB por PDF**, com teste que falha se estourar.
- **3.2 `api_endpoint` (`detalhe`)** — rota pública `/verificar/[protocolo]`, anônima, **só metadado**, com rate limit contra enumeração.

**Por que 85 KB e não 100:** a franquia é 100 KB de envio + 100 KB de retorno, e **o PDF volta maior** — a assinatura acrescenta bytes. Mirar 100 na origem estoura.

### Sprint 4 — Assinar de verdade, sem pagar duas vezes · risco **alto** · depende de 3

- **4.1 `database`** — `SignatureAttempt`, com unique em `(tenantId, targetKind, targetId, sourceSha256)`. Cada ID é gravado **antes** do passo seguinte começar; retentar retoma de onde parou.
- **4.2 `api_endpoint`** — as actions orquestram os 3 passos, `signingStartedAt` trava a edição do prontuário **desde o início** da assinatura, e o `AuditLog` registra o `contentHash` efetivamente assinado.

**Entregável:** prontuário e receita assinados com certificado real, e nenhuma falha de rede cobrando duas vezes.

### Sprint 5 — Controle de custo · risco **baixo** · depende de 4

- **5.1 `auth`** — `max_signatures_per_month` por plano, número e nunca `unlimited`. **Fecha o vazamento:** consulta MANUAL não consome franquia de IA e mesmo assim gera assinatura.
- **5.2 `frontend` (`dashboard`)** — consumo por tenant, faixa de preço atual, distância para a próxima, transferência acumulada e custo **estimado** (rotulado como estimativa).

---

## O que muda no banco

| Modelo | Mudança |
|---|---|
| `SignatureSession` | **aditiva** — `codeVerifier`, `lifetimeSec`, `grantedSec` |
| `SignatureAttempt` | **novo** — a tabela que torna a retentativa segura *e* é a fonte de verdade do consumo |
| `Document` | **aditiva** — `signatureAdapter`, `verificationProtocol` |
| `ProntuarioEntry` | **aditiva** — `signatureAdapter`, `signingStartedAt` |
| `entitlements` | configuração — `max_signatures_per_month` por plano |

`signatureAdapter` existe por um motivo específico: sem ele, documento assinado no beta pelo mock
**passa a parecer válido** depois de ligar o fornecedor. A decisão registrada (P17) é **não
re-assinar** o acervo de teste — marcar permanentemente.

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
| **L6** — falha de autorização silenciosa | 2.2, os 5 motivos chegam ao médico |
| **L7** — retry pode cobrar duas vezes | 4.1, com `SignatureAttempt` |
| **P15** — lista de provedores hardcoded | 1.3, via `/psc-info` |
| **P17** — destino do acervo mock | resolvida: marcar, não re-assinar |

---

## Gaps conhecidos

**G1 — o prontuário da v1 não tem carimbo do tempo.** Consequência aceita em D51. O re-carimbo
periódico do acervo **não entra nesta SPEC** porque a premissa não está respondida: falta o preço do
AD-RT, falta saber se AD-RA existe em PAdES, e com AD_RB não há carimbo inicial para preservar.
Vira SPEC própria quando o Rodrigo responder. *Ação: cobrar o preço, e confirmar com o Dudu se AD_RB
sem carimbo é defensável para prontuário sob CFM 1.821/2007 e SBIS NGS2.*

**G2 — três variáveis de custo em aberto.** O PSC pode cobrar por fora. "Login com certificado"
custa 100% de uma assinatura, e não se sabe se abrir a sessão conta como login. AD-RT e AD-RA não
estão precificados. Qualquer uma muda a conta de margem.

**G3 — a chave de integração não cobre produção.** Beta com clínica real **já é produção**. Fechar
contrato antes.

**G4 — assinatura no mesmo aparelho.** O médico grava pelo celular. Se o PSC pedir para escanear um
QR mostrado nesse mesmo celular, o fluxo trava. Exercitar com aparelho real no sprint 2.

**G5 — não há PRD.** As decisões D50–D54 fazem o papel de rastreabilidade.

---

## Decisões pendentes do dono

| ID | Sprint | Pergunta | Impacto |
|---|---|---|---|
| **Q1** | 3 | A rota pública mostra o nome completo do paciente, ou só as iniciais? | médio — nome completo em página anônima é exposição; iniciais podem não bastar para o farmacêutico conferir |
| **Q2** | 5 | Qual o teto de assinaturas de cada plano? | **alto** — sem número a 5.1 não fecha. Sugestão: Solo 200/mês, Clínica 700, Pro 1.500 |
| **Q3** | 2 | Duração da sessão é escolha do médico, ou fixamos 12 h? | baixo — fixo é mais simples; escolha atende melhor quem faz meio período |
