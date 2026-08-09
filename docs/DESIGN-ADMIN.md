# Painel administrativo — o que colocar e como deve parecer

> Base: reunião Zyma de 27/07/2026 (Yan, Victor, Eduardo) + inventário do código de `apps/admin` feito em 28/07/2026.
> Responde à pergunta literal do Yan na call: *"eu não sabia o que botar… vocês têm uma coisa em mente aí, o que a gente precisaria ter acesso?"*
> Correções do beta ficam em `docs/TRIAGEM-BETA.md` e `docs/specs/SPEC-CORRECOES-BETA.json`.

---

## 1. O princípio que decide o que entra

O admin não é um dashboard de investidor. É a **mesa de trabalho de três pessoas operando a empresa** — e por enquanto o volume é pequeno o bastante para caber num olhar. Isso muda o critério: entra o que alguém vai **usar numa segunda-feira**, não o que fica bonito num print.

Um segundo princípio, esse arquitetural e não negociável: **o admin não vê dado clínico**. Existe um guard que falha o **lint** — não o build; o próprio script avisa isso — se qualquer arquivo importar `@repo/db`, usar SQL cru, ou tocar um model fora da allowlist (`apps/admin/scripts/check-admin-access.mjs`, rodando via `package.json:10` antes do eslint). O único ponto autorizado a importar `@repo/db` é `lib/business-data-access.ts`; além dele, quatro arquivos têm exceção registrada com motivo: `lib/admin-audit.ts`, `lib/admin-auth.ts`, `app/api/health/route.ts` e o script `create-admin-user.mjs`. Nenhuma tabela de paciente, prontuário, documento ou sessão é acessível — nem conteúdo, nem metadado.

Isso restringe o que "suporte" pode significar aqui, e é bom que restrinja. Quando alguém escrever "não consigo abrir o prontuário da Maria", o operador vai poder ver o ticket, o tenant e a assinatura — nunca a Maria. Qualquer feature nova precisa passar por esse teste antes de ser desenhada.

Terceiro: a prioridade veio explícita do Eduardo na call — *"se for gastar token do Claude, gasta fazendo tema mesmo"*. Métrica de estratégia é menos importante que o painel ficar utilizável e apresentável. A seção 5 leva isso a sério.

---

## 2. O que já existe hoje

Três itens de navegação, quatro telas (o detalhe do cliente não está na nav). Menos do que a conversa sugeria, e mais bem construído do que o Yan deu a entender.

| Rota | O que mostra | O que dá pra fazer |
|---|---|---|
| `/` Início | 4 KPIs (gastos, novos clientes, ganhos, assinaturas ativas), "planos mais usados", "novos clientes por mês" | **Nada.** Tela 100% de leitura |
| `/clientes` | Tabela: cliente, plano, status, próxima cobrança, membros | Filtrar por status, paginar, abrir um cliente |
| `/clientes/[id]` | Organização, assinatura, uso do período, contagem de assentos, custo de API, capacidades com origem, histórico de plano | **Uma coisa só:** editar exceção de entitlement |
| `/planos` | Preço mensal/anual por plano, badge de sincronia com Stripe, capacidades | Editar preço (cria Price novo — irreversível) e capacidade |

**O que já está pronto e o Yan achava que faltava:** paginação existe (`@repo/ui/pagination`, 50 por página, estado na URL) e filtro por status existe (5 status + "Todos"). O que **não** existia era **busca por texto** e **ordenação clicável** — ambas entregues no **sprint 1 da `SPEC-ADMIN-OPERACAO`** (done em 06/08/2026), junto do `table.tsx`. ⚠️ Duas ressalvas vivas sobre elas: a busca é **acento-sensível** e só encontra CNPJ **com pontuação** (**B48**, em `docs/BUGS.md`), e a paginação **com filtro** continua sendo feita **em memória** com `.slice()`. As duas estão agrupadas na dívida **DIV8**, com gatilho de volume — ver **D57**.

**Sobre as métricas mencionadas na call.** Três das quatro existem; uma não:

- *Novos clientes* — existe em duas formas (KPI do mês e série de 12 meses).
- *Ganhos* — existe como MRR, mas **não multiplica por `Subscription.quantity`**: a receita de assentos extras não aparece. E só conta `ACTIVE` — TRIALING, PAST_DUE e CANCELED ficam de fora. Está documentado no código como aproximação consciente.
- *Gastos (custo de API)* — existe como **estimativa**: consultas com IA × uma constante de env. Sem a env, a tela mostra "Indisponível" em vez de inventar número. Isso é uma decisão boa; mantenha.
- *Assinaturas por mês* — **não existe.** Há a contagem instantânea e o corte por plano, mas nenhuma série temporal. O motivo está escrito no código: sem snapshot histórico de preços e assinaturas, a série não é reconstruível de forma barata e precisa. É por isso que o gráfico grande é de *novos clientes* e não de receita.

**Auditoria:** toda ação é registrada em `AdminAuditLog`, de forma imutável e fail-closed — se a auditoria falhar, o dado não é servido. São 9 ações auditadas. **Mas não existe tela para ler isso.** Os dados estão lá e só saem por SQL direto.

**Autenticação:** instância separada do Better Auth, tabelas próprias (`AdminUser`, `AdminSession`…), segredo próprio, cookie com prefixo próprio, **2FA TOTP obrigatório por construção**, sem self-signup — conta só nasce por script. Bem feito. Uma ausência relevante: **`AdminUser` não tem campo `role`**. Todo admin logado tem exatamente os mesmos poderes.

**Design system:** o `globals.css` do admin tem 6 linhas e importa o mesmo `theme.css` do `apps/web`. Dark mode funciona. Usa 15 dos 26 componentes de `packages/ui`. Não tem nenhum componente próprio genérico. Reaproveitamento é praticamente total — **componente novo criado aqui fica disponível para o web e vice-versa.**

---

## 3. O que adicionar, em ordem

### A1 — Suporte e ouvidoria (a prioridade da reunião)

Foi o único item que os três endossaram, e o Eduardo repetiu três vezes: *"tem que ter uma aba de reclamações, sugestões"*, *"ainda mais no começo"*. O Yan traduziu bem: *"é o suporte"*.

**Não existe nada disso no banco.** Zero modelos de ticket, feedback ou conversa. Tem que ser criado do zero.

O desenho mínimo que resolve o problema real — que é *"o cliente reclamou e ninguém sabe se alguém respondeu"*:

- **Entrada pelo app da clínica.** Um item "Fale com a gente" em Ajustes ou no menu do avatar do `apps/web`, com assunto, categoria (problema / sugestão / dúvida / cobrança) e texto. Sem isso, a aba de suporte no admin nasce vazia — não existe canal hoje além do WhatsApp pessoal do Eduardo.
- **Lista no admin** com status (`aberto → em andamento → respondido → fechado`), categoria, clínica, data e quem está cuidando. Ordenação por mais antigo sem resposta, não por mais recente — o que dói é o ticket esquecido.
- **Thread de resposta**, com a resposta chegando ao usuário por e-mail (o caminho `sendEmail` já existe) e visível dentro do app.
- **Sem anexo na v1.** Anexo em sistema de saúde é convite para alguém colar um print com dado de paciente, e aí o admin passa a hospedar PHI — exatamente o que o guard arquitetural impede hoje. Se for necessário depois, precisa de decisão consciente e provavelmente de scrubbing.

Aviso de desenho: coloque no formulário de abertura, visível, "não escreva nome ou dado de paciente aqui". O `apps/site` já faz isso no formulário de contato (`contact-form.tsx:167-170`) — copie o padrão.

**Modelos novos:** `SupportTicket` (id, tenantId, openedByUserId, category, subject, status, assignedAdminId?, createdAt, updatedAt) e `SupportMessage` (id, ticketId, authorType `USER|ADMIN`, authorId, body, createdAt). Ambos precisam entrar na allowlist de `check-admin-access.mjs` — hoje qualquer model fora dela reprova o lint.

### A2 — Resolver problema de acesso sem abrir o banco

Ideia do Victor: *"conseguir resolver alguns problemas que alguns usuários podem ter de forma simples"*. O Yan reagiu com ceticismo — *"já tem um 'esqueci minha senha'"* — e ele tem razão no caso geral. Mas há um furo concreto que a própria reunião não notou: **quando o e-mail não sai, o "esqueci minha senha" também não sai.** É o mesmo caminho `sendEmail`. O usuário fica sem nenhuma saída, e é exatamente o cenário do bug B1 da triagem.

Hoje a tela de detalhe do cliente mostra a **contagem** de membros e nada mais. Nome, e-mail, papel e status de cada membro não são lidos em lugar nenhum do admin.

O mínimo útil, em ordem de valor por esforço:

1. **Ver os membros da clínica** — nome, e-mail, papel, e-mail verificado ou não, último acesso. Só leitura. É o que responde 80% de "não consigo entrar".
2. **Reenviar verificação de e-mail** e **disparar reset de senha** — duas ações, ambas auditadas, ambas sem expor senha.
3. **Ver convites pendentes** — hoje invisível, e é uma causa comum de "convidei e não chegou".

**O que não fazer:** impersonar usuário. Em sistema com prontuário, entrar como o médico significa poder ver e assinar registro clínico em nome dele. Se um dia for necessário, precisa de consentimento explícito por chamado, escopo de leitura, e trilha destacada — não é feature de v1.

**Ação de billing como caso à parte.** Hoje o admin não escreve em `Subscription` — o único caminho é o webhook do Stripe. Isso é seguro, mas cria o cenário do bug B4: webhook falha, clínica fica presa em `INCOMPLETE`, e ninguém consegue destravar. Vale um botão de **ressincronizar com o Stripe** (relê o estado real da assinatura e atualiza o banco) — isso não inventa estado, só reconcilia. Botão de "ativar manualmente" não; abre espaço para divergência com o que o Stripe cobra.

### A3 — Busca e ordenação em clientes

Barato e o Yan já sabia. Falta:

- **Busca por texto** em nome, slug e CNPJ. Requer estender `ListClientsSchema` e a query.
- **Ordenação clicável** nas colunas (hoje `createdAt desc` fixo).
- **Corrigir a paginação com filtro:** hoje, quando há filtro de status, a paginação é feita **em memória** — busca todas as assinaturas daquele status e faz `.slice()`. Sem filtro usa `skip`/`take` real. Com 30 clientes ninguém nota; com 300 vira o mesmo problema de performance que o `apps/web` está tendo agora.

### A4 — Avisos da plataforma

Sugestão do Victor: *"pode ser algo sobre, talvez notificações ou avisos… quando tiver uma atualização, alguma coisa acontecendo"*.

**Existe `Notification`, e ela não serve.** É escopada a `tenantId` **e** `userId` — um aviso global exigiria uma linha por usuário de cada clínica. É gerada por regras diárias automáticas, não tem autoria, nem janela de validade, nem segmentação, nem estado rascunho/publicado. E está sob RLS por tenant, fora da allowlist do admin.

**Modelo novo:** `Announcement` global (sem `tenantId`), com título, corpo, tipo (`novidade | manutenção | aviso`), janela de exibição, público-alvo (todos / por plano / por status de assinatura), autor e estado. Opcionalmente `AnnouncementRead` por usuário, se quiser saber quem viu.

Do lado do `apps/web`, o aviso aparece onde já existe o sino de notificações — não invente um segundo canal.

Uma ressalva de produto: avisos são a feature que mais facilmente vira spam de release note que ninguém lê. Reserve para o que muda o trabalho da pessoa (manutenção programada, mudança de fluxo), não para toda correção.

### A5 — Cupons

O Yan mencionou; o Victor confirmou que faz sentido ter controle.

Hoje o ciclo inteiro vive no Stripe: o cupom `FUNDADOR` é criado por script (`scripts/stripe-setup.mjs`), o identificador vem de env, e a aplicação acontece na tela de pagamento do Stripe (`allow_promotion_codes: true`). No admin: nada. Criar ou desativar cupom só pelo dashboard do Stripe ou rodando o script.

A decisão aqui é sobre **onde a verdade mora**, e a resposta certa é: continua no Stripe. O que o admin precisa é de uma **tela de leitura e ações simples** — listar os cupons e promotion codes existentes via API do Stripe, ver quantas vezes cada um foi resgatado, e poder desativar. Criar cupom novo pela UI é possível, mas cada campo do Stripe (duração, `duration_in_months`, `max_redemptions`, `redeem_by`) é uma chance de errar sem perceber. Comece só com leitura e desativação; a criação continua no script, que é versionado e revisável.

Isso não exige modelo novo no banco.

> ⚠️ **Os dois parágrafos acima são o INVENTÁRIO e a RECOMENDAÇÃO de 27/07, não o estado atual.** O dono decidiu o contrário em 29/07 (**D51**): o painel **cria, lista e desativa** cupom pela UI, escrevendo direto na API do Stripe. A parte que se manteve é a principal — **a verdade continua no Stripe, sem tabela local.** O risco que este texto apontou ("cada campo é uma chance de errar sem perceber") virou requisito de desenho, não foi ignorado: diálogo em duas etapas com resumo em português, `metadata { origem, adminUserId, criadoEm }`, tela de reconciliação de órfãos e `primeiraCompraApenas` obrigatório e sem default (**D60**, fechando a 2ª ocorrência do **B42**). Contrato e estado: `docs/specs/SPEC-ADMIN-OPERACAO.json`, sprint 4 — **em `review`**, esperando a passada humana no Stripe.

### A6 — Tela de auditoria

Não foi pedido na reunião, mas é a lacuna mais barata do painel: **os dados já estão sendo gravados e não há como lê-los.** Uma lista filtrável por admin, ação, tenant e período, sobre `AdminAuditLog`, que já tem índices em `targetTenantId` e `createdAt`.

Vale mais do que parece quando forem três pessoas mexendo no mesmo painel sem RBAC — hoje qualquer admin pode alterar preço de plano e conceder entitlement, e ninguém consegue ver quem fez o quê sem abrir o banco.

### A7 — Financeiro (pedido do dono, 07/08/2026)

Uma aba **Financeiro** no painel, para transparência financeira entre os três
sócios: **DRE e/ou DFC**, cadastro de custos, margem, e o lucro que deveria ser
repassado.

**O requisito que decide o modelo de dados.** O dono foi específico: crédito de
IA pode acabar no meio do mês e precisar de nova recarga por alta demanda, e
**cada recarga precisa ser registrada com motivo, valor e data**. Isso não é
detalhe de tela — significa que **custo é um fluxo de eventos, não um valor
mensal**. Modelar como "custo do mês" perde exatamente a informação que ele
pediu: que houve três recargas em agosto e por quê. Qualquer implementação
começa por uma tabela de lançamentos com data, categoria, valor, fornecedor e
motivo — o agregado mensal é uma leitura, nunca a fonte.

**Custos a cadastrar** (os que existem hoje, do `AGENTS.md`): crédito de IA,
crédito de assinatura ICP-Brasil (BRy, 1,10 por documento), infraestrutura, e
qualquer serviço que saia do free tier. Vale já prever custo fixo recorrente e
custo variável por uso, porque os dois se comportam diferente na margem.

**DRE e DFC não são a mesma coisa, e aqui a diferença morde.** DRE é competência
(a despesa pertence ao mês em que o serviço foi consumido), DFC é caixa (ao mês
em que o dinheiro saiu). Como o principal custo é **crédito pré-pago**, uma
recarga feita em agosto e consumida em setembro cai em meses diferentes nos dois
relatórios. Com receita de assinatura mensal e custo pré-pago, o DFC é o que
responde "sobrou dinheiro?" e o DRE é o que responde "o negócio dá lucro?". Para
decidir repasse, os dois juntos — e é por isso que o dono hesitou entre eles.
Provavelmente a resposta é os dois, com o mesmo lançamento alimentando ambos e
duas datas por lançamento (competência e caixa).

**Três coisas que precisam de resposta antes de virar sprint:**

1. **Repasse é assunto contábil, não só de software.** Distribuição de lucros e
   pró-labore têm tratamento fiscal diferente no Brasil. A tela pode calcular o
   valor disponível; quem define a regra do repasse é o contador. Não inventar.
2. **Isto agrava a DIV1 (RBAC).** Hoje qualquer `AdminUser` vê tudo, e o painel
   não tem papéis. Uma aba com margem e repasse entre sócios é o primeiro
   conteúdo do painel que talvez não deva ser visível para todo mundo que um dia
   tenha conta — inclusive a primeira pessoa de suporte. O gatilho da DIV1
   ("primeira pessoa não-sócia com conta") passa a valer também para esta aba.
3. **Entrada manual × automática.** Crédito de IA e de assinatura já deixam
   rastro no sistema (`AiUsageEvent`, e o sprint 7 do web vai gerar o
   equivalente para a BRy). Dá para derivar consumo automaticamente e pedir só a
   recarga ao humano. Infra e serviços não têm rastro e são digitados. Definir
   quais custos são medidos e quais são declarados muda a tela inteira.

**Não é conflito com "métricas de estratégia" da §4.** Aquilo é métrica derivada
sobre poucos clientes, que vira ruído. Isto é contabilidade de fato consumado:
quanto entrou, quanto saiu, quanto sobrou. Vale com qualquer volume — inclusive
com zero clientes, porque o custo existe antes da receita.

**Posição no roadmap:** depois do A1 (suporte), que é a prioridade acordada em
reunião. Não tem pré-requisito técnico além da tabela de lançamentos.

---

## 4. O que deixar de fora, e por quê

**Métricas de estratégia.** O Yan quis colocar; o Eduardo classificou como menos prioritário na hora. Concordo, e por um motivo além da prioridade: com poucos clientes, quase toda métrica derivada é ruído estatístico. Churn calculado sobre 12 clínicas oscila 8% quando uma cancela. Espere ter volume que sustente a leitura.

**Série histórica de receita.** O código já explica: sem snapshot de preços e assinaturas ao longo do tempo, não é reconstruível de forma barata e precisa. Se a série importar depois, o caminho é começar a **gravar o snapshot agora** (um job mensal escrevendo MRR e contagem por plano numa tabela) e ter a série daqui a seis meses. Tentar reconstruir do histórico do Stripe é caro e impreciso.

**RBAC no admin.** Só faz sentido quando houver alguém que deva ver suporte sem poder mexer em preço de plano. Com três sócios, não há. Mas registre como dívida — o dia em que entrar a primeira pessoa de suporte, isso vira urgente.

**Anexo em ticket.** Ver A1.

---

## 5. Design — o que fazer com o "tema"

O Eduardo pediu explicitamente para gastar esforço aqui. O admin não está feio; está **inacabado** — e a diferença importa para saber o que fazer.

O que já está certo e não deve ser mexido: os tokens vêm do mesmo `theme.css` do `apps/web`, dark mode funciona, o shell tem sidebar de 290px no desktop e barra colapsada no mobile, e as telas tratam os quatro estados (dado, vazio, erro com retry, carregando com skeleton). Essa base é melhor que a de muitos painéis internos.

O que falta, em ordem de impacto visual por esforço:

**Densidade e hierarquia na tabela de clientes.** É o coração do painel e hoje é uma `<table>` nativa reescrita à mão, porque `packages/ui` não tem `table.tsx`. Criar esse componente é o item de maior alavancagem do documento inteiro: resolve o admin **e** fica disponível para o `apps/web`, que também vai precisar. Cabeçalho fixo, zebra sutil, alinhamento numérico à direita, célula de status como badge, linha inteira clicável com estado de foco visível.

**Os gráficos.** ✅ **Decidido e feito.** Eram `<div>` com `width`/`height` calculados em React; a pergunta era se o painel ia querer tooltip, eixo, série múltipla e comparação de período. A resposta foi **sim**: a **D55** (31/07/2026) trouxe biblioteca de gráfico, o wrapper vive em `packages/ui`, as variáveis de série estão no `theme.css` (light e dark), e o **sprint 1 da `SPEC-ADMIN-OPERACAO`** (done em 06/08) já migrou os dois gráficos do Início. O que resta valendo é a regra: **cor de série vem de token, nunca literal**, e ninguém instala uma segunda lib — visualização nova usa o wrapper existente.

**Cards de KPI.** Os quatro do topo são o primeiro contato com o painel. Falta variação: o número sozinho não diz se está bom. Comparação com o período anterior (que já está calculada para o custo de API) e uma seta de direção resolvem quase tudo. Cuidado com uma armadilha de produto: seta verde em "Gastos" é ambígua — gasto subindo pode ser bom (mais uso) ou ruim (custo fora de controle). Rotule a direção, não a cor.

**O estado "Indisponível".** Quando a env de custo não está configurada, o KPI mostra "Indisponível" — comportamento correto e honesto, que deve ser preservado no redesign. Só melhore a apresentação: hoje parece erro, deveria parecer configuração pendente, com um caminho para resolver.

**Mobile.** O shell já colapsa, mas a tabela de clientes em 375px é o teste real. Cliente + status em duas linhas, o resto atrás de um toque. Rode a skill `conserta-design-ruim` antes de considerar qualquer tela pronta — ela existe para isso.

Sobre a ordem: **faça o `table.tsx` primeiro.** Ele desbloqueia a tela de clientes, a de suporte e a de auditoria de uma vez, e é o tipo de investimento que se paga em três telas.

---

## 6. Roadmap sugerido

| Onda | Itens | Por quê nesta ordem |
|---|---|---|
| **0** ✅ | `packages/ui/src/table.tsx` · ~~decisão sobre biblioteca de gráfico~~ → **D55, lib dentro** | Desbloqueiam três telas. Decidir a lib depois de construir gráficos improvisados é retrabalho. **Entregue no sprint 1 da `SPEC-ADMIN-OPERACAO`, done em 06/08/2026** |
| **1** | A1 — suporte e ouvidoria (modelo + entrada no `apps/web` + lista e thread no admin) | Prioridade explícita dos três. Sem o canal no `apps/web`, a aba nasce vazia |
| **2** | A2 — membros da clínica, reenviar verificação, reset de senha, convites pendentes, ressincronizar Stripe | Resolve o cenário real de "não consigo entrar", que hoje não tem saída quando o e-mail falha |
| **3** | A3 — busca, ordenação e correção da paginação com filtro · A6 — tela de auditoria | Baratos, e a auditoria só existe pela metade hoje |
| **4** | Redesign visual: KPIs com comparação, densidade da tabela, mobile | O "tema" que o Eduardo pediu, já apoiado no `table.tsx` da Onda 0 |
| **5** | A4 — avisos · A5 — cupons (leitura e desativação) | Úteis, mas nenhum dos dois trava alguém hoje |

**Dívidas registradas, sem data:** RBAC no admin · snapshot mensal para a série histórica de receita · MRR contando assentos extras · lock otimista nas escritas concorrentes (hoje duas edições da mesma chave: a segunda vence) · reconciliação automática de Price órfão no Stripe (hoje só é logado para tratamento manual) · `planos/loading.tsx` ausente enquanto Início, Clientes e detalhe do cliente têm skeleton · o guard de acesso roda no `lint` e não no `build`, então um deploy que pule o lint não é protegido por ele.

---

## 7. Decisões que dependem de você

1. ~~**Biblioteca de gráfico agora ou nunca?**~~ ✅ **Respondida em 31/07/2026 → D55: entra.** Wrapper em `packages/ui`, cores de série por token, e o trabalho foi feito no **sprint 1** da `SPEC-ADMIN-OPERACAO` (done em 06/08) em vez de esperar a revisão de design. Ver §5.
2. **Canal de suporte: dentro do app ou WhatsApp?** Hoje o canal real é o WhatsApp do Eduardo. Um sistema de ticket que ninguém usa é pior que nada. Se a decisão for manter o WhatsApp, A1 vira "registrar manualmente no admin o que chegou por fora" — desenho bem diferente e mais barato.
3. ~~**Cupom: leitura só, ou criar pela UI também?**~~ ✅ **Respondida em 29/07/2026 → D51: CRUD completo pela UI**, escrevendo direto na API do Stripe e **sem tabela local**. O dono decidiu contra a recomendação desta seção, e o preço foi pago no desenho, não ignorado: confirmação em duas etapas com resumo em português, `metadata` de origem, tela de reconciliação de órfãos e a trava permanente da **D60**. Ver §A5.
4. **Ressincronizar assinatura com o Stripe entra na Onda 2?** É o que destrava o cenário do bug B4 sem esperar o webhook funcionar.
5. **Notificação de aviso reusa o sino do `apps/web` ou vira canal próprio?** Recomendo reusar — dois canais de notificação é como as pessoas param de ler os dois.
