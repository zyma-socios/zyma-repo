# Contexto para a sessão — construir o `apps/admin`

> Briefing para começar a sessão do painel administrativo da Zyma. Leia inteiro antes de codar. Escrito em 24/07/2026, ao fim da preparação do beta.

---

## 1. O que é a Zyma (para quem chega agora)

SaaS médico para consultórios e clínicas privadas. Monorepo **Turborepo** (Next.js + Prisma + **Neon** Postgres com RLS multi-tenant + **Better Auth**). O diferencial é o *scribe*: grava o áudio da consulta, transcreve e estrutura o prontuário com IA, **o médico revisa e aprova sempre**, e o áudio é descartado depois. Dois apps em produção: **`web`** (dashboard, `dashboard.zymaclinic.com.br`) e **`site`** (`zymaclinic.com.br`). Está em preparação do **beta interno** (JV e Dudu testando).

Estrutura do monorepo:
- `apps/web` — o dashboard da clínica.
- `apps/site` — o institucional.
- `packages/contracts` — schemas Zod, matriz de permissões (`can()`), **catálogo de entitlements**.
- `packages/db` — Prisma, migrations versionadas, RLS.
- `packages/core` — domínio puro (testável) + adapters (Stripe, S3, Deepgram, LLM…).
- `packages/ui` — componentes, tokens do design system.

---

## 2. O que o Admin é — e o que ele NÃO é

**É:** um app **separado** (`apps/admin`), para **você/a Zyma** operar o negócio — não para as clínicas. Pela reunião de 23/07, ele gerencia: **todos os clientes** (organizações), **controle financeiro** (assinaturas, receita, inadimplência) e **custo de API por cliente**. Ele lê dados que **já existem** — por isso não depende da reestrutura clínica e pode ser construído agora.

**Não é:** uma tela dentro do `web`. É outro app, outro deploy, outro domínio (ex.: `admin.zymaclinic.com.br`), com autenticação própria.

---

## 3. A RESTRIÇÃO que define o Admin (leia isto duas vezes)

O Admin lê **através de todos os tenants**. Isso muda tudo em relação ao `web`:

- O `web` roda **dentro** do RLS (cada query escopada a um tenant via `withTenant`). O Admin roda **fora** do RLS, com o **cliente Prisma base** — **não há rede de segurança embaixo**. Cada query do Admin é 100% responsável pelo que retorna.

- **Regra dura (documento `docs/REGRA-ACESSO-DADO-CLINICO.md`, seção "O caso do Admin"):** o Admin opera no **plano de negócio**, nunca no **plano clínico**. Pode ler: `organization`, `subscription`, `UsageCounter`, entitlements, contagem de membros, agregados financeiros. **Nunca toca:** `Patient`, `ProntuarioEntry`, `ProntuarioDraft`, `Document`, `ConsultationSession` — nem conteúdo, nem metadado clínico de paciente.

- Se uma tela do Admin precisar de uma tabela clínica, isso é **sinal vermelho** — pare e justifique, não é acesso de rotina.
- Custo de IA por cliente vem do `UsageCounter` (contador agregado, extensível por `kind`), **nunca** de varrer os encontros da clínica.
- Toda leitura do Admin entra num **AuditLog do Admin** (quem viu o quê, de qual cliente).

**Por que isso é o item nº 1:** o bug recorrente do projeto inteiro foi "conteúdo clínico vazando para quem só deveria ver metadado" — aconteceu em 5 épicos e o `/security-review` pegou todos. Num app single-tenant isso é "recepção vê queixa do próprio paciente". No Admin cross-tenant, o mesmo erro é "clínica A vê dado da clínica B". Por isso o Admin **tem que nascer** com a disciplina, não recebê-la depois.

**Pré-requisito já no lugar:** o helper de acesso a dado clínico existe (`apps/web/lib/clinical-access.ts`, do `REGRA-ACESSO-DADO-CLINICO.md`). O DoD do Admin inclui um **teste provando que nenhuma query do Admin lê tabela clínica**.

---

## 4. Decisões de arquitetura a tomar na sessão (com `arquitetura-software` + `modular-arquitetura`)

1. **Autenticação do Admin — a decisão mais importante.** Um admin **não é** um membro de clínica. Precisa de identidade separada. Opções a avaliar: auth totalmente separado (mais isolado, recomendável para ferramenta cross-tenant com PHI adjacente), com 2FA. **Não** reusar a sessão do `web` nem um flag num usuário de clínica.
2. **Camada de acesso a dado** — read-only sobre as tabelas de negócio, cliente base, auditada, com allowlist explícita de tabelas. Nada clínico.
3. **Deploy** — terceiro projeto Vercel, domínio próprio, **`noindex`** obrigatório (o `web` já resolveu isso no Épico 26 — replique), acesso restrito.
4. **Escopo do custo de API** — decidir se o custo por cliente é **medido de verdade** (exige o registro de consumo por `kind`: minutos de ASR, tokens de LLM — a observabilidade do Épico 24 e o `UsageCounter` já dão a base) ou **estimado**. Isso define o tamanho do épico.

---

## 5. Como tudo é construído (o padrão em camadas)

Toda feature sobe na mesma ordem, da fundação à tela:

1. **Contrato** (`@repo/contracts`) — schemas Zod, tipos, permissões.
2. **Banco** (`@repo/db`) — schema + **migration versionada** + RLS quando aplicável. **`db push` acabou. Nunca editar migration já aplicada** (quebra checksum).
3. **Domínio** (`@repo/core`) — lógica pura, testável, sem I/O.
4. **Ação de servidor** — `requireAppContext` (ou o equivalente do Admin) → `can()` no servidor → grava → **AuditLog**.
5. **Interface** — componentes de `@repo/ui`, tokens do DS (nunca hex), pt-BR.
6. **Verificação** — `lint`/`check-types`/`test`/`build` verdes pelo turbo + `/security-review`.

O Admin segue isto **com a diferença** do item 3 acima: cliente base, auth próprio, allowlist de tabelas.

---

## 6. Sequência de skills sugerida para esta sessão

1. **`contexto-projeto`** — carrega a documentação existente na ordem certa antes de codar (este arquivo, os `RELATORIO-*`, `REGRA-ACESSO-DADO-CLINICO`, os schemas).
2. **`arquitetura-software`** + **`modular-arquitetura`** — decide auth do admin, camada de dados, deploy, fronteiras.
3. **`criar-prd`** — o Admin é produto complexo: problema, o que gerencia, quem usa, requisitos de segurança.
4. **`criar-specs`** — quebra o PRD em sprints/features com acceptance criteria.
5. **`verificar-seguranca`** — **obrigatório e recorrente** aqui: cross-tenant + PHI adjacente. Rode no design e no diff.
6. **`boas-praticas-git-codigo`** — branch `feat/apps-admin`, commits pequenos, merge na `dev` (o repo já está no `origin` — combine se empurra).
7. **UI:** **`conserta-design-ruim`** + **`acessibilidade`** + **`anima-ai`** (os tokens de motion e a escala de tipografia já existem — reuse, não reinvente).
8. **`documentar-codigo`** — nos arquivos de peso arquitetural.

---

## 7. Armadilhas do ambiente (custaram tempo real)

- **O browser pane não pinta** nesta ferramenta: `visibilityState=hidden`, sem entradas de paint. Valide por **HTML servido / build / teste**, não por olho. Se um DoD pedir métrica de tela, diga que não deu para medir.
- **Prisma engine lock (Windows):** qualquer `next dev` rodando trava o `db:generate` e derruba a bateria. **Pare os dev servers antes de verificar.**
- **RLS dá falsa sensação de segurança** — protege tenant, não papel nem campo. E o Admin roda **fora** do RLS: aqui isso é ainda mais crítico.
- **Padrão "segunda porta":** todo caminho novo que cria ou lê algo tem que **herdar as travas** do caminho antigo. Foi o bug recorrente do projeto. No Admin, o risco equivalente é vazamento cross-tenant.
- **Segredos:** nunca em git; env por projeto na Vercel (escopo **Production** marcado!); `.env.local` só local. A verificação de e-mail quebrou no beta por env de escopo errado — não repita.

---

## 8. Decisões travadas do produto (não contrariar sem falar com o Fabio)

- **Entitlements:** catálogo de capacidades **em código**, valores por plano **no banco**, exceção por tenant. Resolvido por `entitlements(tenantId)`, **fail-closed**. A tabela **não é escrita por nenhuma action do app** (REVOKE no banco). → O Admin **é** o lugar legítimo para editar entitlements e conceder exceção a um cliente, por caminho próprio e auditado.
- **`UsageCounter`** é extensível por `kind` (`ai_consults` hoje) — a base para o custo de API por cliente no Admin.
- **Troca de plano / assentos:** vive na UI da Zyma, não no portal Stripe. Estado de assento separado do papel.
- **Provedor de IA:** Anthropic/Gemini hoje; **DeepSeek decidido mas ADIADO** (jurisdição China → espera o advogado).
- **Preço:** diferenciação por **capacidade**, não por feature. Nada hardcoded.

---

## 9. Pendente/adiado — NÃO é do Admin (só para você saber que existe)

DeepSeek, ICP real (BRy), controlados/SNCR, WhatsApp (branches do JV a mergear como migration), Fase 2 do estoque (decisão: saldo negativo com alerta), e o **jurídico** (Dudu, prazo de 1 semana — bloqueador do lançamento real, não do Admin). Nenhum trava o Admin.

---

## 10. Onde está a documentação (leia sob demanda)

- **`docs/REGRA-ACESSO-DADO-CLINICO.md`** — a trava que o Admin tem que respeitar. **Leitura obrigatória.**
- `docs/CHECKLIST-LANCAMENTO.md` — o que falta para o lançamento real, por dono.
- `docs/PLANO-EXECUCAO-ONDA-3.md` — as ondas de feature e o Admin como frente paralela.
- `docs/ENVS-POR-APP.md` — env por app (o Admin será a "App 3", subconjunto do web, sem nada clínico).
- `docs/overnight/RELATORIO-*.md` — um relatório por épico, com a seção do que **não** foi feito.
- `packages/db/prisma/schema.prisma` — a fonte da verdade dos dados (é onde você vê o que o Admin pode e não pode ler).

---

## Em uma frase

Construa o Admin como um app separado que enxerga a clínica **como cliente pagante, nunca como prontuário** — auth próprio, cliente base fora do RLS, allowlist de tabelas de negócio, tudo auditado, com teste provando que não toca dado clínico. Use as skills para decidir a arquitetura e a segurança **antes** de codar.
