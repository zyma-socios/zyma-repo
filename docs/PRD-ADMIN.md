# PRD — Zyma Admin (`apps/admin`)

| Campo | Valor |
|---|---|
| Versão | 0.1 |
| Data | 2026-07-25 |
| Status | rascunho |
| Tipo | novo produto (ferramenta interna) |
| Autor | Sessão Cowork — Zyma |

## 1. Problema

**Dor:** Conforme o número de clínicas-cliente cresce além do que dá pra guardar de cabeça, não existe hoje uma visão consolidada de quem são os clientes (organizações ativas), se estão adimplentes com a Zyma, e quanto cada um custa em API de IA (ASR + LLM). Decisões de negócio — priorizar cobrança de quem está inadimplente, avaliar se vale conceder uma exceção comercial, saber se o preço de um plano cobre o custo real de servir aquele cliente — dependem hoje de cruzar informação manualmente ou não têm resposta nenhuma.

**Status quo:** Prisma Studio para consultar `organization`/`Subscription` direto no banco (sem agregação, sem allowlist, sem auditoria — arriscado por natureza); o dashboard do Stripe para status de assinatura (mas não cruza com uso ou entitlements); nenhuma visão de custo de API por cliente hoje — o `UsageCounter`/`AiUsageEvent` existem e já alimentam a franquia de IA, mas ninguém os lê para fins de custo.

**Evidência:** Escopo definido em reunião de produto (23/07/2026, ver `docs/PLANO-EXECUCAO-ONDA-3.md`) — não é uma hipótese de mercado a validar, é uma decisão interna já tomada de que a Zyma precisa operar como negócio. `confirmada`. Os alvos numéricos dos Goals (§3), porém, ficam `hipótese`/`pendente` até existir baseline de uso do próprio Admin.

**Transformação:** de "decisão de negócio no escuro, via Prisma Studio e Stripe dashboard soltos, sem trava de segurança nem trilha de auditoria" para "um painel único, cross-tenant, seguro por construção e auditado, para operar a Zyma como negócio — sem nunca expor dado clínico de paciente".

## 2. Produto

> Nota de adaptação: o Admin é uma ferramenta **interna** (não um produto de mercado). "Segmento" e "PMF" abaixo são reinterpretados nesse sentido.

**Segmento-alvo:** você, fundador(a) da Zyma, operando o negócio sozinho(a) hoje — sem equipe de operações ainda, mas o desenho não amarra nisso (ver MoSCoW/Could).

**Proposta de valor:** o Admin dá à Zyma visão e controle sobre a carteira de clínicas-cliente — quem são, se pagam, quanto custam — sem nunca tocar em dado clínico de paciente.

**Sinal de "PMF" (adaptado para ferramenta interna):** você passa a abrir o Admin como primeira parada para essas perguntas, em vez de Prisma Studio ou o dashboard do Stripe direto, dentro de 2 semanas do lançamento do épico.

### Jobs to be Done

- **J1** — Quando preciso saber se uma clínica está inadimplente ou perto de cancelar, quero ver isso num lugar só, para agir a tempo (contato, oferta, suspensão) antes de perder o cliente ou acumular custo sem receita.
  - Funcional: ver status de assinatura/pagamento de todas as clínicas de uma vez · Emocional: segurança de não ser pego de surpresa por um cancelamento ou calote · Social: se perceber como operador profissional do próprio negócio, não no improviso.
- **J2** — Quando preciso ajustar a estrutura comercial da Zyma — mudar preço/capacidade de um plano inteiro, ou abrir uma exceção para um cliente específico — quero fazer isso por um caminho próprio e auditado, para não depender de deploy de código nem mexer direto no banco.
  - Funcional: editar o catálogo de planos (preço, capacidades) e conceder/revogar exceção por tenant · Emocional: confiança de que a mudança é rastreável e reversível · Social: operar com disciplina registrada, não com deploy correndo ou query solta em produção.
- **J3** — Quando reviso a saúde financeira da Zyma, quero saber quanto cada cliente custa em API de IA, para saber se o preço do plano dele cobre o custo.
  - Funcional: ver custo estimado de IA por cliente/período · Emocional: tranquilidade de que o preço cobre o custo · Social: decisão de pricing embasada, não no achismo.

### Priorização MoSCoW

| Prioridade | Features |
|---|---|
| Must | Login do Admin separado do web, com 2FA (TOTP) · Lista de clientes (organizações) com status de assinatura/plano/inadimplência · Camada de acesso com allowlist de tabelas de negócio (nunca clínica) · `AdminAuditLog` de toda leitura · Editor de entitlement/exceção por tenant (auditado) · Editor do catálogo de planos — preço e capacidades base, cria novo Price no Stripe e sincroniza automaticamente (não fica só na nossa cópia) |
| Should | Custo estimado de API por cliente/período |
| Could | Alertas automáticos (ex.: cliente inadimplente há N dias) · Visualizador do próprio `AdminAuditLog` na UI · Múltiplos usuários/papéis dentro do Admin |
| Won't (desta versão) | Qualquer tabela clínica (`Patient`, `ProntuarioEntry`, `ProntuarioDraft`, `Document`, `ConsultationSession`) — regra permanente, não só desta versão · Livro-caixa da própria clínica (`FinanceAccount`/`FinanceTransaction`, Épico 18) · Custo de API medido de forma granular (`asr_minutes`/`llm_tokens` via `AiUsageEvent`) · Deploy em domínio público / projeto Vercel |

## 3. Goals

| ID | Goal | Métrica | Alvo | Prazo | Como verificar |
|---|---|---|---|---|---|
| G1 | Admin nunca lê tabela clínica | violações detectadas | 0 | contínuo, a partir do merge | `check-admin-access.mjs` no build/CI falha se alguém consultar Prisma fora do módulo de acesso |
| G2 | Toda leitura de dado de negócio é auditada | % de acessos com `AdminAuditLog` gravado | 100% | no lançamento do épico | teste automatizado cobrindo todas as rotas/actions do admin |
| G3 | Toda mudança comercial (preço de plano, capacidade, exceção por tenant) passa pelo Admin — nunca update direto no banco | nº de writes em `PlanEntitlement`/`TenantEntitlementOverride` fora do caminho do Admin | 0 | contínuo, a partir do lançamento | grants do Postgres restringem escrita a uma role própria do Admin (testável, como já se faz hoje pra `zyma_app`) + 100% dessas escritas aparecem no `AdminAuditLog` |
| G4 | Custo de API estimado disponível por cliente | % de tenants ativos com estimativa calculada | 100% dos tenants com assinatura ativa | no lançamento do épico | tela/consulta retorna valor não-nulo para todo tenant ativo |

## 4. User Stories

### US1 — Login seguro no Admin `Must` `J1`
Como operador(a) da Zyma, quero entrar no Admin com uma conta separada da minha conta de clínica e um segundo fator, para que o acesso cross-tenant nunca dependa da mesma sessão usada no dia a dia como médico/gestor.

**Cenário principal:**
1. Acesso a URL do Admin (local, por ora).
2. Informo e-mail/senha da conta de Admin (tabela própria, não `user`/`member` do web).
3. Informo o código TOTP.
4. Entro no painel.

**Cenários alternativos/erro:**
- Senha ou TOTP incorretos → nega acesso, sem detalhar qual dos dois errou, registra tentativa.
- Sem conta de Admin cadastrada → sem fluxo de self-signup; conta é provisionada manualmente (nesta fase, só você).
- Sessão expirada → pede login de novo, sem vazar estado da tela anterior.

### US2 — Ver lista de clientes com status de assinatura `Must` `J1`
Como operador(a) da Zyma, quero ver todas as clínicas-cliente com plano, status de assinatura e sinal de inadimplência, para identificar rápido quem precisa de atenção.

**Cenário principal:**
1. Abro a tela de clientes.
2. Vejo uma lista: nome da clínica, plano (`SOLO`/`CLINICA`/`PRO`), status (`ACTIVE`/`PAST_DUE`/`CANCELED`/...), próxima data de cobrança.
3. Filtro/ordeno por status (ex.: só `PAST_DUE`).

**Cenários alternativos/erro:**
- Nenhum cliente inadimplente → estado vazio explícito ("nenhum cliente em atraso agora"), não uma tela em branco ambígua.
- Falha ao buscar dado do Stripe/`Subscription` → mostra erro claro, não lista parcial sem aviso.
- Cliente sem `Subscription` (ex.: em onboarding) → aparece com status "sem assinatura", não é omitido nem quebra a lista.

### US3 — Ver detalhe de um cliente `Must` `J1`
Como operador(a) da Zyma, quero abrir o detalhe de uma clínica e ver assinatura, uso (`UsageCounter`) e entitlements resolvidos, para decidir uma ação (contato, exceção, suspensão) com contexto completo.

**Cenário principal:**
1. Clico numa clínica na lista.
2. Vejo: dados da organização, histórico de plano/mudanças (`PlanChangeIntent`), contagem de membros/assentos, `UsageCounter` do período atual, entitlements resolvidos (plano + overrides).
3. A visita fica registrada no `AdminAuditLog`.

**Cenários alternativos/erro:**
- Clínica excluída/anonimizada → mostra que o registro não existe mais, não erro genérico.
- Dado de uso ausente para o período → mostra "sem uso registrado neste período", não zero enganoso.

### US4 — Toda leitura fica auditada `Must` `J2`
Como operador(a) da Zyma, quero que toda vez que eu (ou outro admin no futuro) vejo dado de um cliente fique registrado quem viu o quê e quando, para ter uma trilha caso um cliente questione acesso aos dados dele.

**Cenário principal:**
1. Qualquer leitura de dado de negócio no Admin (lista, detalhe, custo) grava uma linha em `AdminAuditLog` (quem, o quê, de qual cliente, quando).
2. O registro é imutável (sem update/delete pela aplicação).

**Cenários alternativos/erro:**
- Falha ao gravar auditoria → a leitura não é servida (fail-closed: sem auditoria, sem dado).

### US5 — Conceder/revogar exceção de entitlement `Should` `J2`
Como operador(a) da Zyma, quero editar uma exceção de entitlement (`TenantEntitlementOverride`) para um cliente específico, com motivo registrado, para negociar comercialmente sem mexer direto no banco.

**Cenário principal:**
1. No detalhe do cliente, abro "editar entitlement".
2. Escolho a chave (ex.: `ai_consults_per_month`), o novo valor e escrevo o motivo.
3. Confirmo — grava `TenantEntitlementOverride` e uma linha no `AdminAuditLog` com o motivo.

**Cenários alternativos/erro:**
- Valor inválido para o tipo da chave (ex.: texto num campo numérico) → validação Zod recusa antes de gravar.
- Motivo em branco → bloqueia a gravação (motivo é obrigatório, não opcional).
- Duas edições simultâneas do mesmo `[tenantId, key]` → a segunda vence e fica registrada como tal (sem lock otimista neste v1 — só você usa).

### US6 — Ver custo estimado de API por cliente `Should` `J3`
Como operador(a) da Zyma, quero ver uma estimativa de custo de API (ASR + LLM) por cliente e período, para saber se o plano dele cobre o custo de servir.

**Cenário principal:**
1. No detalhe do cliente (ou numa tela dedicada), vejo o custo estimado do período atual e anterior.
2. O valor vem de `UsageCounter.count` (kind `ai_consults`) × um custo médio assumido por consulta (constante configurável, não por tenant).

> **Estimativa de partida (pesquisa de 25/07/2026):** ~R$0,80–R$1,00 por consulta. Cálculo: ASR (Deepgram Nova-3, pay-as-you-go batch, US$0,0043/min) para ~20 min de áudio médio por consulta ≈ US$0,086; LLM (Claude Opus 4.8 — modelo padrão do adapter em `anthropic-llm.ts` — US$5/milhão de tokens de entrada, US$25/milhão de saída) para ~5.000 tokens de entrada (transcrição + prompt de estruturação) e ~1.000 de saída (prontuário estruturado) ≈ US$0,05; total ≈ US$0,136/consulta ≈ R$0,69 no câmbio de hoje (US$1 ≈ R$5,08). Arredondei pra R$0,80–R$1,00 pra cobrir variância de duração e retentativas (`kind: ai_retry`). É uma constante única (não por tenant), editável, e deve ser revisitada com dado real assim que houver volume — ou se a decisão migrar de "estimado" para "medido" (D2).

**Cenários alternativos/erro:**
- Cliente sem uso no período → mostra R$ 0,00 estimado, não omite a linha.
- Constante de custo médio não configurada → a tela avisa explicitamente que a estimativa não está disponível, nunca mostra um número inventado como se fosse real.

### US7 — Editar o catálogo de planos e sincronizar com o Stripe `Must` `J2`
Como operador(a) da Zyma, quero editar o catálogo de planos (preço mensal/anual e capacidades por plano) no Admin e ter isso refletido automaticamente no Stripe — inclusive criando um Price novo — para mudar o preço sem depender de deploy de código nem repetir o trabalho em dois lugares.

**Cenário principal:**
1. Abro a tela de planos no Admin.
2. Vejo os 3 planos (`SOLO`/`CLINICA`/`PRO`) com preço atual, capacidades (`includedDoctors`, `maxDoctors`, `aiConsultsPerMonth`, `extraDoctorCents`, etc.) e o `priceId`/`lookupKey` do Stripe correspondente.
3. Edito um valor (ex.: preço mensal do `CLINICA`).
4. Confirmo — o Admin cria um novo Price no Stripe (Prices são imutáveis; não dá pra editar um existente), grava a nova referência (`priceId`/`lookupKey`) e as capacidades no banco (nova fonte da verdade, D6), e registra tudo no `AdminAuditLog`.
5. Assinaturas já ativas no preço antigo continuam nele — não são migradas automaticamente (evita cobrança surpresa); migrar um cliente específico pro preço novo é uma ação separada, pelo mecanismo de `PlanChangeIntent`/`subscription_schedules` que já existe (Épico 21b), não um caminho novo. Confirmado.

**Cenários alternativos/erro:**
- Falha ao criar o Price no Stripe (rede, chave inválida) → nada é gravado no banco; a operação é tudo-ou-nada (mesmo padrão de intenção→Stripe→confirmação do Épico 21b), nunca Stripe e banco dessincronizados.
- Valor fora de faixa plausível (ex. preço negativo, `maxDoctors` menor que `includedDoctors`) → validação Zod recusa antes de sequer chamar o Stripe.
- Credencial do Stripe usada pelo Admin sem a permissão necessária → erro claro, não falha silenciosa (ver D8).

## 5. Contexto Técnico

**Stack:** mesmo monorepo Turborepo/pnpm da Zyma — novo `apps/admin` em Next.js (App Router, TS strict), reaproveitando `@repo/ui` (tokens do design system), `@repo/contracts` (Zod — ganha um módulo novo, ex. `admin.ts`), `@repo/db` (Prisma, cliente **base**, sem `withTenant`), `@repo/core` se houver lógica pura a extrair. Autenticação: nova instância do Better Auth (e-mail/senha + plugin TOTP), tabelas próprias (não `user`/`session`/`organization`/`member` do web). Sem infra nova de deploy nesta fase (D4).

**Padrões:** segue o padrão em camadas do repo — Contrato (`@repo/contracts`) → Banco (schema + migration versionada) → Domínio (`@repo/core`, se aplicável) → Ação de servidor (equivalente a `requireAppContext`, aqui `requireAdminContext`, seguido de gravação em `AdminAuditLog`) → Interface (`@repo/ui`, tokens do DS, pt-BR) → Verificação (`lint`/`check-types`/`test`/`build` + `/security-review`, obrigatório e recorrente aqui). Branch `feat/apps-admin` (`boas-praticas-git-codigo`). Toda tabela nova com `tenantId` teria RLS por padrão do repo — exceção justificada em D5, já que o Admin roda fora do RLS por natureza.

### Decisões

| ID | Decisão | Porquê | Alternativa rejeitada |
|---|---|---|---|
| D1 | Autenticação do Admin em instância separada do Better Auth, com 2FA (TOTP) obrigatório | Admin não é membro de clínica; precisa de identidade própria isolada — cross-tenant + PHI adjacente exige isolamento forte | Reusar sessão do `web` ou um flag de admin num usuário de clínica — risco de escalonamento de privilégio |
| D2 | Custo de API **estimado** (não medido granularmente) no v1 | Entrega mais rápido; reusa dado que já existe (`UsageCounter.count` de `ai_consults`) sem instrumentar novos pontos de consumo | Registrar consumo granular por natureza (`asr_minutes`, `llm_tokens`) via `AiUsageEvent` — mais fiel, mas aumenta o épico |
| D3 | "Financeiro" do Admin cobre só a receita Zyma↔clínica (assinatura/Stripe/MRR/inadimplência) | A Zyma não é parte da relação clínica↔paciente (`politica-privacidade-termos-v1.0.md` §8.1); dado de negócio da clínica é responsabilidade dela | Incluir agregados do livro-caixa da clínica (Épico 18) como "sinal de saúde do cliente" — substituído por sinal de uso (`UsageCounter`, contagem de membros) |
| D4 | Deploy fica só local (dev) nesta fase, sem projeto Vercel/domínio ainda | Foco em fechar o épico funcional antes de comprometer infra/domínio público | Provisionar o 3º projeto Vercel + domínio (`admin.zymaclinic.com.br`) já nesta sessão |
| D5 | Camada de acesso a dado espelha `apps/web/lib/clinical-access.ts`: módulo único (`business-data-access.ts`) com allowlist explícito + script `check-admin-access.mjs` | Reaproveita um padrão já testado no repo em vez de inventar mecanismo novo de proteção | Confiar em revisão manual/code review sem trava automatizada |
| D6 | Admin ganha role própria no Postgres com grant de escrita em `PlanEntitlement`/`TenantEntitlementOverride` (hoje `REVOKE` para `zyma_app`, só `SELECT`); tudo o resto continua leitura via allowlist | A escrita comercial precisa existir em algum lugar auditável, sem reabrir a tabela pro `web` | Reabrir escrita pra `zyma_app` — anularia a proteção que o Épico 21 construiu de propósito |
| D7 | Editar preço no Admin cria um novo Price no Stripe automaticamente (Prices são imutáveis) e atualiza nossa cópia (banco) com o novo `priceId`/`lookupKey`; migração de assinatura ativa reusa o mecanismo de `PlanChangeIntent`/`subscription_schedules` já construído no Épico 21b — não é um caminho novo | Reaproveita um fluxo intenção→Stripe→confirmação já testado em produção, em vez de inventar um novo mecanismo de escrita em billing | Sincronização manual (proposta inicial desta sessão, revertida a pedido) |
| D8 | Admin usa uma Stripe **restricted key** (permissão só de `Prices`/`Products`/`Subscription Schedules`), não a `STRIPE_SECRET_KEY` completa do `web` | Admin ganhando escrita em billing ao vivo é uma expansão real de risco — mesmo princípio de least-privilege do resto do Admin | Reusar a mesma secret key do `web` — funciona, mas dá ao Admin o mesmo poder total sobre billing que o webhook tem |
| D9 | ✅ **FEITO (26/07/2026, branch `feat/d9-plan-pricing-db`).** Migrar `apps/web`/`apps/site` pra ler preço do banco (`PlanPricing`) em vez da constante hardcoded — frente separada, depois do Admin pronto. A edição de preço no Admin agora é LIVE (não mais encenada). Ver `docs/overnight/RELATORIO-d9.md`. | Prioriza fechar o épico do Admin em si primeiro | Fazer as duas migrações no mesmo épico — atrasaria o Admin |

**Restrições:** o Admin tem acesso cross-tenant — mesmo sem ler PHI diretamente, qualquer bug na allowlist tem raio de impacto alto; tratar como dado sensível (LGPD) desde o design. A escrita em Stripe (US7) é o ponto de maior risco financeiro do épico — merece `verificar-seguranca` dedicado antes de produção, não só ao final do épico inteiro. Sem orçamento de infra novo nesta fase (D4). Trabalho começa nesta sessão, em paralelo à Onda 3B (`docs/PLANO-EXECUCAO-ONDA-3.md`), branches separadas.

## 6. Pendências

- [x] ~~Editor de entitlement Must vs Should~~ — resolvido: `Must`, junto com o editor do catálogo de planos (US7).
- [x] ~~G3 fraco em verificabilidade~~ — substituído por métrica objetiva (grants de banco + cobertura de `AdminAuditLog`).
- [x] ~~Constante de custo médio por consulta~~ — estimada com pesquisa (ver nota em US6); revisar com dado real ou se migrar para "medido" (D2).
- [x] ~~Multi-admin~~ — confirmado: só você por enquanto (Yan). Talvez Dudu/JV no futuro — a arquitetura (Better Auth em instância própria, D1) não bloqueia isso; não é trabalho deste épico.
- [x] ~~Sincronizar preço do Admin com o Stripe~~ — resolvido: sim, automático, com criação de Price novo (D7).
- [ ] **⚠️ Bloqueia considerar o Admin 100% completo** (não é "Won't", é "depois"): `apps/web` e `apps/site` hoje leem `PLANS` (preço/capacidades) como constante hardcoded em código — pra um preço editado no Admin valer pra elas sem deploy, os dois apps precisam trocar a leitura pra vir do banco (D9). Confirmado: fica pra uma sessão separada, **depois** do Admin pronto — mas o épico do Admin não fecha como "completo" sem isso feito ou pelo menos agendado. **Lembrete registrado aqui de propósito — reler esta linha antes de declarar o Admin pronto.**
- [x] ~~Migração de assinatura ativa no preço novo~~ — resolvido: grandfathering (mantém quem já paga; migração é ação deliberada via `PlanChangeIntent`).
- [x] ~~Credencial do Stripe pro Admin~~ — resolvido: restricted key só de `Prices`/`Products`/`Subscription Schedules` (D8).
- [ ] `docs/ENVS-POR-APP.md` lista o Admin como "App 3" mas ainda sem lista de envs fechada — fica para a SPEC (agora inclui também a nova credencial Stripe restricted key do Admin, D8).
