# Regras de negócio consolidadas — Zyma (20/07/2026, rev. 2 pós-decisões)

> Fonte única de verdade de produto para os prompts desta pasta. Baseado em: decisões do Zyma (20/07 — overnight + revisão da manhã), decisões travadas de 13/07 (`docs/plano-execucao-mvp.md`), pesquisa de mercado (concorrentes BR, julho/2026) e pesquisa técnica BRy/Bird ID. **Rev. 2**: todas as decisões abertas foram batidas (ver §7); RBAC ganhou perfis de onboarding (§3.0); landing voltou para `apps/site` (§6); parte jurídica validada em `03-validacao-juridica.md`.

---

## 1. Planos e cobrança (Stripe)

### 1.1 Contexto de mercado (pesquisa 07/2026)
- Concorrentes BR cobram por profissional de saúde: iClinic R$ 99–299, Amplimed R$ 89–139, Feegow R$ 129–249 (IA só no VIP 249), Prontmed R$ 139–249, Conclínica R$ 89–169 (+IA R$ 99/mês ilimitada), Shosp R$ 149–229.
- **Secretária/recepção não conta como seat pago em nenhum player relevante** (padrão de mercado: staff ilimitado grátis).
- Scribe IA standalone no BR: R$ 97–249/mês/médico (Voa 249, Noa Notes 199, Escriba 97). Limitação padrão: nº de consultas IA/mês nos tiers de entrada.
- Trial padrão BR: 5–14 dias. Desconto anual: 8–16%.

### 1.2 Modelo de planos — ALVO (substitui o preço único por seat)
O Zyma vende prontuário + IA scribe + assinatura ICP **num preço só**, entre o prontuário puro e a soma das partes:

| | **Solo** | **Clínica** (destaque) | **Pro** |
|---|---|---|---|
| Mensal | **R$ 149** | **R$ 449** | **R$ 899** |
| Anual (2 meses grátis) | R$ 1.490 | R$ 4.490 | R$ 8.990 |
| Médicos inclusos | 1 | até 3 | até 6 |
| Médico extra | — | +R$ 129/mês (até 10) | +R$ 119/mês (10+ → vendas) |
| Secretárias | 1 grátis | ilimitadas | ilimitadas |
| Consultas com IA/mês | 50 | 200 (pool da clínica) | ilimitadas (fair use) |
| Assinatura digital ICP | ilimitada (certificado do médico) | ilimitada | ilimitada |
| Diferenciais | agenda, prontuário IA, documentos assinados, compartilhamento | + multiagenda, equipe, financeiro | + API, multiunidade, prioridade no suporte |

Regras:
- **Trial: 14 dias, COM cartão exigido** ✅ decidido 20/07 (mantém a decisão travada de 13/07).
- **Cupom FUNDADOR (50% por 3 meses) permanece** — foi prometido à lista de espera. Vale para qualquer plano.
- Frânquia de IA = nº de `ConsultationSession` criadas no mês (qualquer método de captura conta; MANUAL não consome IA → **não conta**). Estourou: bloquear nova consulta com IA + oferecer upgrade (sem cobrança automática de excedente na v1 — sem metered billing por ora).
- Downgrade/upgrade via Customer Portal com proration padrão do Stripe.
- Contagem de "médico" = membro com papel contendo MEDICO (piso 1, lógica atual de `countMedicoSeats`). Secretária nunca é cobrada.
- **Adotar os 3 planos** ✅ decidido 20/07 (substitui o R$ 249/seat único; migração de assinantes existentes tratada no prompt 2).
- Perfil do onboarding (§3.0) sugere o plano default na tela de cobrança: CONSULTORIO → Solo em destaque; CLINICA → Clínica em destaque.

### 1.3 Modelagem no Stripe
- 3 Products (`zyma_solo`, `zyma_clinica`, `zyma_pro`) × 2 Prices BRL cada (mensal, anual), identificados por `lookup_key` (ex.: `zyma_clinica_monthly_brl`). Substituem o `STRIPE_PRICE_ID` único.
- Médicos extras: item adicional "Profissional adicional" (Price licensed próprio por plano) com `quantity` = extras — mais simples de exibir que tiered graduated. `syncSeatQuantity` passa a atualizar esse item.
- `Subscription` ganha `plan` (SOLO|CLINICA|PRO) derivado do price; gating e limites leem do plano.
- Webhooks a acrescentar: `customer.subscription.trial_will_end` (e-mail D-3), `invoice.payment_succeeded` (recibo/recuperação), `checkout.session.expired` (limpar `Subscription INCOMPLETE` órfã).
- E-mails transacionais de billing via Resend (`lib/email.ts`): trial acabando, pagamento falhou (PAST_DUE), assinatura cancelada, pagamento recuperado.

## 2. Assinatura digital ICP-Brasil (BRy + Bird ID)

### 2.1 Base legal (pesquisa 07/2026)
- Prontuário sem papel: CFM 1.821/2007 + SBIS NGS2 ⇒ exige ICP-Brasil.
- Receita/atestado/laudo eletrônicos: CFM 2.299/2021 ⇒ certificado ICP-Brasil; validação em validar.iti.gov.br (QR code).
- Atestados e controlados: Lei 14.063/2020 art. 5º ⇒ assinatura **qualificada** (ICP) obrigatória.
- Controlados (Portaria 344): RDC Anvisa 1.000/2025 ⇒ receituário eletrônico só via integração **SNCR** (vigência jun/2026). **Fora do escopo v1** — Zyma não emite receita de controlados eletronicamente por ora (deixar aviso na UI ao emitir receita: "medicamentos de controle especial: use receituário físico por enquanto").

### 2.2 Arquitetura decidida
**Caminho principal: Integra BRy + BRy HUB Signer** (1 contrato cobre Bird ID e todos os PSCs — VIDaaS, SafeID, SerproID etc.; PAdES completo; carimbo visual; carimbo do tempo de ACT própria; metadados ITI):
1. Backend autentica na BRy: `POST https://cloud.bry.com.br/token-service/jwt` (OAuth2 client_credentials → JWT Bearer). Homolog: `cloud-hom.bry.com.br`.
2. Médico conecta o certificado: `POST https://integra.bry.com.br/api/service/psc/link` (`pscName`, `redirectUri`, `state`, `scope: signature_session`, `lifetime` de horas — "modo plantão": autoriza 1× no app Bird ID e assina vários documentos) → redirect → callback nosso → `GET /api/service/authentication/info`.
3. Assinar: `POST .../fw/v1/pdf/kms/lote/assinaturas` (multipart: PDF + `dados_assinatura` JSON, header `kms_type: PSC`, `kms_data {uuid_cert, url, token}`, `tipoRetorno: BASE64`), com carimbo visual (`configuracao_imagem`/`configuracao_texto`: nome, CRM, data, QR).
4. Guardar o PDF assinado no S3 (`signed/` prefix) e registrar no Postgres.
- Perfil: **ADRT (com carimbo do tempo)** para prontuário (guarda de 20 anos); ADRB aceitável para receita simples.
- **Plano B documentado** (fluxo idealizado pelo Zyma, sem custo por assinatura BRy): pdf-lib + `@signpdf/placeholder-pdf-lib` + `@signpdf/signpdf` com Signer externo chamando o Bird ID direto (`POST https://api.birdid.com.br/v0/oauth/signature`, `signature_format: CMS`, hash SHA-256 do ByteRange) e injetando o CMS detached. Exige credenciamento na Soluti e implementação própria de carimbo de tempo/metadados ITI. Fica atrás do mesmo `SignaturePort` — trocar adapter, não fluxo.
- **Dev/homolog**: `MockSignatureAdapter` (assina "fake", marca visual "AMBIENTE DE TESTE") como default sem credenciais. Conta dev BRy gratuita dá 10 créditos + certificado de teste em homologação.

### 2.3 Regras de produto
- **O que é assinável**: (a) documentos emitidos (RECEITA, ATESTADO, PEDIDO_EXAME) — prioridade 1; (b) PDF do prontuário aprovado (`ProntuarioEntry`) — prioridade 2 (exige criar `renderProntuarioPdf`).
- Assinar é **pós-aprovação** e **opcional por documento** (médico pode emitir sem assinar — documento sai como hoje, com aviso de "sem assinatura digital").
- Só quem tem papel MEDICO assina, e só documentos **criados por si** (`Document.createdBy`); CRM obrigatório no perfil para assinar.
- Aprovação ≠ assinatura: UI deve parar de usar "assinar" para a aprovação lógica (renomear para "Aprovar prontuário"); "Assinar digitalmente (ICP-Brasil)" é a ação nova.
- Documento assinado é **imutável**: nunca sobrescrever `pdfKey` original; PDF assinado vira `signedPdfKey`.
- Compartilhamento com paciente passa a servir o PDF **assinado** quando existir.
- Estados de erro de 1ª classe: token PSC expirado (reconectar), certificado revogado, sem créditos BRy, PIN negado no app.
- Contratação (ação do Zyma, fora do código): conta BRy Cloud + cotar créditos com comercial@bry.com.br; médico precisa de e-CPF em nuvem (Bird ID ~R$ 150/ano — pode ser pré-requisito documentado no onboarding).

## 3. RBAC e equipe

### 3.0 Perfis de conta no onboarding ✅ decidido 20/07
Nem toda conta é uma "clínica com admin": existe o médico com consultório próprio + secretária, sem gestor dedicado. O onboarding passa a perguntar o perfil e enquadra papéis automaticamente — **a matriz de permissões (§3.1) é a mesma**; o perfil só muda quem recebe qual papel e como a UI se apresenta:

| Pergunta do onboarding | Resposta | Efeito |
|---|---|---|
| "Como você vai usar a Zyma?" | **Consultório próprio** (sou médico/a, atendo sozinho/a ou com secretária) | Criador recebe papel composto **`ADMIN,MEDICO`** (conta como 1 seat — resolve o TODO de `lib/billing.ts:65`); UI de equipe simplificada ("Convide sua secretária"); plano sugerido: Solo |
| | **Clínica com equipe** | Pergunta seguinte |
| "Você também atende como médico(a)?" (só p/ Clínica) | Sim | Criador = `ADMIN,MEDICO` (1 seat) |
| | Não (sou gestor/recepção) | Criador = `ADMIN` puro (0 seat; convida os médicos) |

- Perfil gravado em `organization.metadata` (`{ perfil: "CONSULTORIO" | "CLINICA" }`); pode ser alterado depois em Ajustes (sem efeito retroativo em papéis).
- CRM: obrigatório para quem recebe MEDICO (campo `user.crm` já existe); pedir no onboarding se vazio.
- ADMIN puro segue sem acesso a conteúdo clínico (decisão §7.3 mantida no default: **não**).

### 3.1 Matriz oficial (corrigida — passa a ser a fonte de verdade)
| Recurso | ADMIN | MEDICO | SECRETARIA |
|---|---|---|---|
| patient | create, read, update, delete | **create**, read, update | create, read, update |
| appointment | CRUD | create, read, update | CRUD |
| prontuario | read* | create, read, update, approve | — |
| document (emitir/baixar) | read | create, read | — |
| signature (assinar ICP) | — | create | — |
| share (link paciente) | — | create, revoke | — |
| team (convites/papéis) | CRUD | — | — |
| billing | manage | — | — |
| financeiro | read/manage | read (próprio) | lançar pagamento ✅ (sim — decidido 20/07; sem ver agregados por médico) |

*ADMIN não-médico lê metadados (existe prontuário, quando), não o conteúdo clínico (default mantido: **não abre conteúdo clínico**).
- Mudanças vs matriz atual do código: MEDICO ganha `patient.create` (já era o comportamento real); demais furos corrigem o código, não a matriz.
- Papel composto permitido (ex.: "ADMIN,MEDICO" — fundador médico). Piso de seats = 1.

### 3.2 Regras de equipe (destrava seats e RBAC de verdade)
- Tela `/ajustes/usuarios` (ADMIN): listar membros, convidar por e-mail com papel, reenviar/cancelar convite, trocar papel, remover membro.
- Rota pública de aceite `/accept-invitation/[id]`: logado aceita direto; sem conta → signup pré-preenchido → aceita → `setActive` na clínica.
- Trocar papel/remover dispara `syncSeatQuantity` (hooks já existem). Remover a si mesmo: bloqueado; último ADMIN: bloqueado.
- Convite expira (padrão do plugin); e-mail via Resend já implementado (`sendInvitationEmail`).

## 4. Documentos e dashboard
- Página `/documentos` (MEDICO/ADMIN, já previsto no nav): lista global de `Document` do tenant com filtro por tipo/paciente/período, badge "Assinado" quando houver, download via URL assinada, link para a consulta de origem. Empty state atual morre.
- Ficha do paciente, aba Documentos: lista os `Document` do paciente (mesmo componente-base).
- Download (`getDocumentUrl`) passa a exigir papel MEDICO/ADMIN (SECRETARIA fora, alinhado à emissão).
- Dashboard/QA: tudo o que estiver listado em `01-estado-atual.md` §2 e achados novos entram no prompt de QA.

## 5. Financeiro

### 5.1 v1 (ENTREGUE — Épico 6)
Honorário 1:1 com a consulta (`AppointmentPayment`: PENDENTE|PAGO|ISENTO, método), preço default por tipo (`ClinicPricing`), `/financeiro` com cards/filtros/CSV, recibo PDF.

### 5.2 v2 (Onda 2 — prompt 12) — decidido 20/07 com base no benchmark
Norte: competir com o espírito do iClinic (simples, integrado à agenda) entregando o que ele não tem, sem virar o Feegow. Table-stakes do mercado (todos os concorrentes têm): contas a receber com parcelas, contas a pagar com categorias/recorrência, fluxo de caixa previsto vs realizado, repasse por profissional, multi-contas, relatórios.

Modelo: **ledger único** `FinanceTransaction` (RECEITA|DESPESA|TRANSFERENCIA; PREVISTO|REALIZADO; conta, categoria, vencimento, pagamento, parcela x/N via `groupId`, recorrência, vínculo opcional a consulta/profissional) + `FinanceAccount` (Caixa|Banco|Maquininha) + `FinanceCategory` (plano de contas enxuto seed + editável) + `PayoutRule` (repasse % ou fixo por profissional, base bruta/líquida) com fechamento de período gerando a despesa correspondente. `AppointmentPayment` v1 migra para o ledger (consulta segue gerando receita automaticamente — ativo a preservar). Taxas de cartão por forma de pagamento (líquido vs bruto).

RBAC: Gestão (ADMIN) tudo; Profissional (MEDICO) vê as próprias receitas + seu repasse; Recepção (SECRETARIA) lança recebimentos, sem agregados nem despesas.

### 5.3 Integrações (roadmap decidido — NÃO implementar na onda 2)
1. **v2.1 — Importação OFX + tela de conciliação** (custo zero; é o que Feegow/Clínica nas Nuvens usam; entrega 80% do "puxar automaticamente").
2. **v2.1 — NFS-e via Focus NFe** (~R$109/mês por CNPJ, 200 docs; padrão validado pelo Simples Dental; abstrair provedor — NFS-e Nacional vai reordenar o mercado).
3. **v2.2 — Pix/link conciliado via Asaas** (modelo Simples Dental: cada clínica abre a própria conta e cola a API key; Pix R$1,99 fixo/transação; webhook dá baixa automática).
4. **v3 — Open Finance via Pluggy** (piso ~R$2.500/mês — só com escala; nenhum concorrente tem = diferencial guardado). DRE/centro de custo, caixa diário com sangria e TISS/glosas: v3+, sob demanda.

## 5-bis. Navegação do app (Onda 2 — prompt 8)
- **Breadcrumbs** em toda página abaixo do nível 1 (`Ajustes → Usuários`, `Consultas → Revisão`, `Pacientes → {nome}`), via componente `PageHeader` (breadcrumb + título + ações) em `@repo/ui`; itens intermediários clicáveis; o atual é texto.
- **Sidebar com accordion**: itens com subpáginas (hoje só Ajustes: Usuários, Cobrança) viram grupo expansível — expande automático quando a rota está ativa, chevron, estado persistido; RBAC por subitem. Mobile tab bar inalterada (subpáginas acessíveis pela página índice + breadcrumb).
- Toda página deve ter caminho de volta óbvio sem depender da sidebar.

## 6. Site institucional (`apps/site`) — rev. Onda 2
- Landing entregue (Épico 3). **Decisão 20/07 (tarde): o site vira institucional COMPLETO**, não só landing. O web foca 100% na experiência do dashboard.
- **Domínios**: site `zymamed.com.br` · dashboard `dashboard.zymamed.com.br`. Envs: `NEXT_PUBLIC_APP_URL` (dashboard) e nova `NEXT_PUBLIC_SITE_URL` (site) — o web usa a segunda para linkar páginas institucionais/legais.
- **Páginas do site**: Home (landing atual) · `/planos` (página completa: cards + tabela comparativa + FAQ de cobrança) · `/sobre` · `/contato` · `/privacidade` e `/termos` (canônicas aqui) · 404.
- **Fluxo de assinatura**: CTA de plano no site → `dashboard.zymamed.com.br/signup?plano=SOLO|CLINICA|PRO&intervalo=mensal|anual` → o param atravessa signup → onboarding → `/ajustes/cobranca`, que pré-seleciona o plano/intervalo clicado.
- **Conteúdo legal compartilhado**: texto versionado sai de `apps/web/lib/legal-terms.ts` para `packages/contracts/src/legal.ts` (dados puros); site renderiza as canônicas; o web mantém `/privacidade` (o TermsGate e o signup precisam dela logada) renderizando o MESMO conteúdo — zero duplicação de texto.
- Contato v1: e-mail + canais (sem backend de formulário por ora).

## 6-bis. Copy e linguagem (Onda 2 — prompt 9)
### Tom
Sóbrio-humano, direto, sem tiques de IA: **zero travessão (—) em texto de UI** (reescrever com vírgula, dois-pontos ou frases separadas; ~150 ocorrências no web, 26 no site — mapa no prompt), sem hype ("revolucione", "desbloqueie" — já ausentes, manter assim), botões começam com verbo, mensagens de erro dizem o que fazer.
### Linguagem neutra de gênero ✅ decidido 20/07
Tratar papéis por FUNÇÃO, nunca por gênero. **Enums internos não mudam** (MEDICO/SECRETARIA/ADMIN são códigos de banco); muda TUDO que é visível:
| Código | Label antigo | **Label novo (oficial)** |
|---|---|---|
| MEDICO | "Médico(a)" | **Profissional de saúde** |
| SECRETARIA | "Secretária(o)" | **Recepção** |
| ADMIN | "Administrador(a)" | **Gestão** |
| ADMIN,MEDICO | "Administrador(a) + Médico(a)" | **Gestão + Profissional de saúde** |
- Fonte única: `TEAM_ROLE_LABEL` em `packages/contracts/src/team.ts` (propaga para badges, selects, aceite de convite).
- Copy derivada: "Secretárias ilimitadas, não pagam" → "**Equipe de recepção ilimitada, sem custo**" · "Até 3 médicos inclusos" → "**Até 3 profissionais de saúde**" · "Médico extra" → "**Profissional adicional**" · "Médicos na clínica" → "**Profissionais de saúde**" · "Convidar secretária" → "**Convidar para a recepção**" · "Sou médico(a) e atendo sozinho(a) ou com secretária" → "**Atendo em consultório próprio, com ou sem apoio de recepção**" · placeholders "Dr(a). Fulano" → nomes sem título ("Consultório Silva", "Ana Souza").
- Tagline "O médico é o autor" → "**A autoria é sempre do profissional**" (site/app). Exceção: `legal-terms.ts` (texto jurídico) NÃO se mexe — entra no checklist do Dudu (`03-validacao-juridica.md`).
- Cobrança por seat continua contando papel MEDICO; a copy fala "por profissional de saúde" (alinhado ao mercado, iClinic cobra assim).
- Objetivo: funil self-service → CTA "Testar grátis por 14 dias" → `/signup`. Secundário: "Ver preços", "Entrar".
- Seções: Hero (slogan "Menos tela, mais paciente" + subheadline do scribe + CTA + mock do app) · Como funciona (3 passos: atenda falando → revise e aprove → documentos assinados) · Features (agenda, pacientes, prontuário IA, documentos ICP, compartilhamento LGPD) · Confiança (LGPD, CFM 2.381/2024, criptografia, áudio descartado após transcrição, "o médico é o autor") · **Planos** (matriz do §1.2 + cupom FUNDADOR + trial) · FAQ (certificado digital, LGPD, cancelamento, migração) · Footer (privacidade, contato).
- Copy pt-BR, tom sóbrio-humano (sem hype de IA); design system Clinical Emerald existente; mobile-first; dark mode ok; sem tracking de terceiros na v1.
- SEO: metadata + OG; página estática (sem `force-dynamic`).
- Preços exibidos devem vir de constante única compartilhada com o app (`packages/contracts/src/billing.ts`) — nunca hard-coded na página.

## 7. Decisões — TODAS BATIDAS em 20/07 (manhã)
1. §1.2 — **3 planos** ✅
2. §1.2 — **trial com cartão** ✅
3. §3.1 — ADMIN não-médico **não** lê conteúdo clínico (default mantido) ✅
4. §3.1/§5 — SECRETARIA **lança pagamento** no financeiro ✅
5. §2 — **ICP adiado**: contratação BRy fica para depois; o Épico 5 roda mock-first quando chegar a vez (sem bloquear os demais).
6. §3.0 — **perfis de onboarding** (consultório vs clínica) definem papéis ✅ (novo, 20/07)
7. §6 — **landing em `apps/site`** ✅ (reverte a decisão da madrugada, confirma P4)
8. Jurídico — documento v1.0 recebido e validado em `03-validacao-juridica.md`; **publicação depende das correções do checklist** (Dudu). Mecânica de aceite = prompt 7.
