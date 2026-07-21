# Épico 21 — Planos: promessa, aplicação e entitlements

> Branch: `feat/planos-entitlements` (base: `dev`)
> **Skills:** `conserta-design-ruim`, `design:ux-copy`, `copywriting-persuasivo`. Confirme quais estão disponíveis e registre no início do relatório.
> Ao final, rode `/security-review` — este épico mexe em cobrança e em limite de custo.

**A ideia que organiza o épico:** hoje o que o site promete e o que o código aplica são duas listas independentes, mantidas à mão, e já divergiram nas duas direções. Ao final daqui elas têm que ser **a mesma fonte** — a tabela de planos gerada do mesmo lugar que o servidor consulta para bloquear. Tabela que não pode divergir do gate é tabela que não mente.

E como o próximo passo do produto é um admin que gerencia clientes, cobrança e custo de API, os limites **não podem ficar hardcoded**.

---

## Bloco 1 (P0) — os furos que estão sangrando

Auditoria de 21/07, já verificada. Não reinvestigue, conserte.

### 1.1 A franquia de IA é contornável, e é o furo mais caro do repo

O gate existe em `chooseCapture` (`apps/web/lib/actions/scribe.ts:186`), em `claimPairing` (`:322`) e no token do Deepgram (`app/api/deepgram/token/route.ts:30`). Mas **`finalizeRecording` (`scribe.ts:393`) não checa nada** — só rejeita se já houver draft.

A cadeia `startConsultationWithConsent` → `getAudioUploadUrl` (`:356`, também sem gate) → upload → `finalizeRecording` → `enqueueScribeJob` roda ASR e LLM completos **sem consumir um crédito**. O worker (`app/api/worker/scribe/route.ts`) também não checa. Um Solo de R$ 149 queima custo de infra sem teto, por server action, sem nada sofisticado.

`retryProcessing` (`scribe.ts:452`) reestrutura via LLM sem debitar — decida se reprocessamento consome franquia (sugestão: falha do sistema não deve consumir, retentativa pedida pelo usuário sim) e **registre a regra**.

Conserte fechando o **ponto de consumo**, não cada porta: o crédito deve ser debitado onde o custo é incorrido (o processamento), com as portas anteriores checando por antecipação para dar erro cedo e bom.

### 1.2 O gate não é transacional

Em `chooseCapture` a leitura da quota está na linha 186, fora do `withTenant` que abre na 191. Em `claimPairing` é pior: lê na 322 e usa dentro da transação na 339. O `upsert` com `increment` é atômico por linha, mas não existe condição no banco impedindo passar do teto. **N requisições concorrentes passam N consultas além da franquia.**

Consumo e verificação precisam estar na mesma transação, com a condição no banco (incremento condicionado ao limite), não só em JavaScript.

### 1.3 Downgrade não reconcilia nada — especificação do fluxo novo

Hoje `openCustomerPortal` (`lib/actions/billing.ts:107`) abre o portal sem restrição e o webhook (`app/api/webhooks/stripe/route.ts:91-116`) grava `plan: snapshot.plan` **sem validar contra a contagem atual de médicos**. Clínica com 10 médicos vira Solo e os 10 continuam atendendo, para sempre.

**Decisão tomada pelo Fabio:** a troca de plano sai do Customer Portal e vem para a UI do app. O portal fica só com cartão, faturas e cancelamento. Mudança de plano aqui não é decisão de cobrança, é decisão de equipe — e o portal do Stripe não tem como perguntar quem continua atendendo.

#### 1.3.1 Restringir o portal a ações sem efeito colateral

O princípio: **traz para a UI da Zyma a ação cuja consequência vive dentro do produto; deixa no portal a ação cuja consequência vive inteira no Stripe.**

O portal fica **só com método de pagamento e histórico de faturas**. Troca de plano e cancelamento passam a ser da Zyma.

Cartão continua no portal de propósito, e isso não é preguiça: coletar cartão na própria UI, mesmo com Elements, tira o projeto de SAQ A e o joga em SAQ A-EP, somando 3D Secure, cartão expirado e recuperação de pagamento falho a um time que já carrega LGPD e CFM. Não vale o clique economizado.

Configure em **test e live** — são configurações separadas, e é fácil ajustar o test, lançar, e descobrir que no live continua tudo liberado. Melhor ainda: crie uma configuração de portal específica e fixe o id dela no `createPortalSession` (`packages/core/src/adapters/stripe-payment.ts:157`), para a restrição viver versionada no código em vez de num painel que alguém religa sem saber por quê.

#### 1.3.1b Cancelamento na UI da Zyma

Cancelar tem consequência dentro do produto — o gate fecha o app e o médico precisa entender o que acontece com o prontuário dos pacientes. Essa conversa o portal do Stripe não tem como ter.

O fluxo, em `/ajustes/cobranca`, restrito a `billing:manage`:

- **Vale no fim do ciclo pago**, mesma regra do downgrade: a clínica pagou até o dia X e usa até lá. Cancelamento imediato com devolução é conversa de suporte, não autoatendimento.
- **Explique a retenção antes de confirmar.** Os prontuários ficam retidos por exigência do CFM (20 anos) e a clínica segue sendo controladora deles. O médico precisa ler isso na tela, não descobrir depois. Diga também como recuperar os dados.
- **Ofereça o downgrade como alternativa** quando um plano menor comportar o uso atual. Muita gente cancela por preço, não por produto.
- **Pergunte o motivo**, opcional, com opções fechadas mais campo livre. É a informação mais valiosa que um SaaS pequeno coleta, e você não terá outra chance de perguntar.
- **Sem padrão escuro.** O CDC exige que cancelar seja tão fácil quanto assinar: poucos cliques, sem telefonema, sem labirinto. Ofereça alternativa uma vez e aceite o "não".
- Reativação já existe (`PlanPicker` mostra "Reativar neste plano" quando o status é CANCELED) — confirme que continua funcionando depois da mudança.

⚠️ **Provável descoberta:** ao escrever a tela de "como recuperar seus dados", você vai constatar que **não existe exportação dos registros clínicos** — o financeiro tem CSV e XLSX, prontuários e documentos não têm nada. Isso é direito de portabilidade sob a LGPD (art. 18) e fica gritante na hora do cancelamento. **Não construa a exportação neste épico**; registre no relatório com o que seria necessário, para virar épico próprio.

#### 1.3.2 Regra de quando o downgrade vale

**Upgrade vale na hora. Downgrade vale no fim do ciclo pago.**

Isso não é detalhe de cobrança, é o que torna o resto humano: a clínica já pagou pelo Pro até o dia X, então continua com capacidade de Pro até lá. Ela escolhe agora quem permanece, e a mudança fica **agendada** — o que dá dias ou semanas para resolver prontuário pendente antes de alguém perder acesso. Também evita proration confusa e devolução.

O downgrade agendado precisa ser **cancelável** enquanto não virar o ciclo.

#### 1.3.3 O fluxo, em `/ajustes/cobranca`

O `PlanPicker` já existe para a primeira assinatura. Estenda para quem já é assinante:

1. Cliente escolhe o plano de destino.
2. O sistema calcula o impacto contra os **entitlements** do destino (Bloco 2): médicos ativos, recepção, franquia de IA.
3. Três desfechos:
   - **Cabe** (upgrade, ou lateral sem excedente): confirma e aplica.
   - **Cabe pagando extra** (destino aceita profissional adicional e está dentro do `maxDoctors`): mostra o preço novo já calculado e confirma. É o caso de Pro → Clínica.
   - **Não cabe** (destino sem preço de extra, ou acima do teto): exige escolha explícita antes de prosseguir. É o caso de Pro → Solo, porque Solo tem `extraDoctor: null` e não absorve ninguém.
4. Só depois de resolvido, chama o Stripe.

**Nunca efetive o downgrade e resolva depois.** Estado inconsistente que alguém precisa reconciliar é exatamente o problema que este bloco existe para matar.

#### 1.3.4 A etapa "quem permanece ativo"

Liste os profissionais e, ao lado de cada um, **o trabalho clínico pendente**: rascunhos aguardando revisão e documentos aguardando assinatura ICP.

Isto não é enfeite. O Épico 14 travou a aprovação de prontuário no autor — só quem conduziu a consulta pode revisar e aprovar, e `signature.ts:322` só deixa o aprovador assinar. **Desativar alguém com pendência deixa aquele trabalho preso permanentemente.** O fluxo tem que mostrar isso antes, com clareza, e não deixar passar em silêncio.

Regras da etapa:
- Não é possível desativar quem deixaria a clínica sem ADMIN (mesma invariante do Épico 14, Bloco 3).
- Quem tem pendência clínica só pode ser desativado com confirmação explícita e reforçada, e o fato entra no `AuditLog`. Se preferir bloquear até resolver, proponha no relatório — é decisão de produto e vale perguntar.
- Vale para recepção também, se `freeSecretaries` passar a ser aplicado (Bloco 3).

#### 1.3.5 Estado de assento do membro

Crie estado de assento **separado do papel e da remoção**. Papel continua MEDICO (senão autoria e histórico deixam de fazer sentido); o que muda é o assento.

- **Ativo:** acesso normal conforme o papel.
- **Inativo:** sem acesso ao workspace daquela clínica. O registro permanece, a autoria dos prontuários fica intacta, continua aparecendo no histórico, e **volta com um clique** se a clínica crescer de novo. É reversível de propósito: o motivo é comercial, não disciplinar.
- **Removido:** continua existindo como hoje, para quem realmente saiu — e mesmo assim os registros que a pessoa assinou permanecem.

Aplique no servidor, em `requireAppContext`, para ser fail-closed na porta. Esconder no cliente não vale.

`countMedicoSeats` (`lib/billing.ts:184`) passa a contar **só assentos ativos** — o que interage com o bug de piso do item 1.5; resolva os dois juntos.

#### 1.3.6 Ordem de aplicação e falha

O webhook é a fonte da verdade do estado da assinatura (é o que o próprio `route.ts` declara). Então:

1. Registre a intenção de troca com as desativações escolhidas, em estado pendente.
2. Chame o Stripe.
3. Aplique as desativações quando o webhook confirmar o plano novo.

Se o Stripe falhar, a intenção é descartada e **nada mudou** na clínica. Nunca desative alguém antes da confirmação — desativar médico por causa de erro de rede é o pior desfecho possível deste fluxo.

#### 1.3.7 Voltar para cima

Upgrade posterior deve **oferecer reativar** quem foi desativado pelo downgrade, em vez de exigir convite novo. A informação de quem saiu por qual mudança está no `AuditLog`.

#### 1.3.8 Quem foi desativado

- Vê mensagem clara explicando o que aconteceu e a quem falar, nunca app quebrado ou erro cru.
- **Se pertencer a outra clínica, tem que cair nela.** Hoje `apps/web/lib/auth.ts:108-119` escolhe a organização mais antiga em toda criação de sessão — um médico inativo na clínica A e ativo na B cairia justamente na A. O hook precisa pular vínculos inativos.

#### 1.3.9 Reconciliação

Mesmo com tudo acima, mantenha uma verificação que detecte clínica em excedente (por dado antigo, mudança fora do fluxo, ou falha) e a sinalize para o futuro admin. O que este bloco corrige é a porta da frente; a reconciliação é a rede.

### 1.4 `syncSeatQuantity` engole erro

`lib/billing.ts:220-222` captura exceção e só loga. Se o Stripe falhar, o médico extra existe, atende e **nunca é cobrado**. Best-effort é correto para não derrubar um convite — mas precisa deixar rastro acionável (estado pendente reconciliável, não só `console.error`).

### 1.6 Não existe como comprar assento, e o teto é um beco sem saída

Duas faltas na mesma tela, e a primeira é mais séria do que parece.

**1.6.1 Hoje o cliente é cobrado sem ser avisado.** Numa Clínica com 3 médicos inclusos, convidar o 4º dispara `syncSeatQuantity`, que cria o item "Profissional adicional" no Stripe com proration — **R$ 129/mês a mais, sem nenhuma confirmação e sem nenhum aviso**. A pessoa convida um colega e descobre o aumento na fatura.

Isso precisa virar consentimento explícito: antes de concluir o convite que gera custo, mostre quanto passa a custar por mês, o valor proporcional cobrado agora pelo restante do ciclo, e peça confirmação. A verificação de que o convite gera custo é **no servidor**, dentro da própria action — diálogo de UI não é consentimento, é decoração.

E como agora existe promessa explícita de cobrança, a falha silenciosa do item 1.4 fica pior: se o `syncSeatQuantity` engolir o erro, você avisou que ia cobrar, não cobrou, e o médico extra atende de graça. Os dois itens se resolvem juntos.

**1.6.2 Ao bater no teto, o caminho acaba.** `startCheckout` devolve `?erro=limite-medicos` (`lib/actions/billing.ts:52`) e a mensagem em `cobranca/page.tsx:51` diz "escolha um plano maior" — sem link, sem comparação, sem ação. Um Solo que contratou o segundo médico e uma Clínica que chegou ao décimo primeiro ficam parados numa mensagem.

O teto tem que oferecer a saída no mesmo lugar: qual plano comporta o que ele quer, quanto passa a custar, e o botão para mudar — reaproveitando a UI de troca de plano de 1.3.

Caso especial que precisa de texto próprio: **o Solo não aceita assento extra** (`extraDoctor: null`). Para ele não existe "comprar mais um", só mudar de plano. A UI não pode oferecer compra de assento onde ela é impossível.

**1.6.3 Assentos visíveis e gerenciáveis em `/ajustes/cobranca`.** A página já mostra "Profissionais de saúde: N de 3 inclusos" (`cobranca/page.tsx:219-237`), mas não mostra o custo dos extras nem permite agir. Deixe explícito: quantos inclusos, quantos extras, quanto os extras custam por mês, e o que acontece ao remover alguém (o assento cai e o Stripe credita proporcionalmente).

### 1.5 Bug contra o cliente

`countMedicoSeats` tem piso 1 (`lib/billing.ts:190`). Numa clínica Solo cujo fundador é ADMIN sem ser médico, a conta vira `max(1,0)=1` e `1+1 > 1` bloqueia o convite do **primeiro** médico. O cliente paga e não consegue montar a clínica. O piso existe porque o Stripe não aceita `quantity` 0 — resolva sem contaminar a checagem de limite.

---

## Bloco 2 — camada de entitlements (o coração do épico)

Hoje `PLANS` (`packages/contracts/src/billing.ts`) é constante hardcoded. Isso não sobrevive ao admin que vem em seguida: mudar um limite exigiria deploy, e conceder exceção a um cliente específico seria impossível.

### 2.1 A separação que quero

- **Catálogo de capacidades: em código.** Quais capacidades existem, o tipo de cada uma (booleana, numérica, ilimitada) e o significado. Fica tipado, o compilador cobra, e ninguém inventa capacidade nova por engano no banco.
- **Valores por plano: no banco.** Quanto cada plano concede. O admin edita sem deploy.
- **Exceção por cliente: no banco.** Sobrescrita por tenant. Você vai precisar disso na primeira negociação comercial — cliente que pede 500 consultas, design partner com franquia estendida, alguém grandfathered num preço antigo. Sem isso o admin nasce inútil.

Seed a partir dos valores atuais de `PLANS`, para que **nada mude de comportamento no dia 1**. A migração é estrutural, não comercial.

### 2.2 Uma única porta de leitura

Crie algo como `entitlements(tenantId)` que devolve, resolvido, o que aquela clínica pode: limites numéricos e chaves de recurso, já aplicando exceção sobre plano. **Todo** gate passa a ler daí — nada de página consultando `subscription.plan` direto.

Isso resolve de raiz o que a auditoria achou: hoje `subscription.plan` é lido em 4 lugares, três deles só para exibir.

### 2.3 Segurança — inegociável

Entitlement é fronteira de cobrança, então:

- A tabela de entitlements **não é escrita pelo tenant**. Nenhuma server action do app pode alterá-la. Só o futuro admin, por caminho separado e auditado.
- Se ficar em tabela com `tenantId`, cuidado com RLS: leitura pelo tenant é ok, escrita não. Se o RLS de `tenantId` conceder escrita, um furo de IDOR vira upgrade grátis.
- Toda alteração de entitlement entra no `AuditLog`, com quem alterou e por quê.
- Falha ao resolver entitlement é **fail-closed** (aplica o plano, nunca o ilimitado). Hoje há dois caminhos que devolvem ilimitado por omissão: sem Stripe (`lib/billing.ts:112`) e com `plan` null (`:115`). O primeiro é aceitável em dev; o segundo, com assinatura legada per-seat, precisa de decisão explícita.

---

## Bloco 3 — aplicar recurso por plano (e decidir o que é verdade)

Hoje **nenhuma tela é bloqueada por plano**. A tabela do site diz que "Multiagenda, equipe e papéis" é exclusivo de Clínica e Pro, e o código entrega para todos.

**Decisão tomada pelo Fabio: corrigir a tabela.** O Solo mantém equipe e papéis, e a diferenciação entre planos passa a ser **só capacidade** — número de profissionais, número de recepcionistas e franquia de IA.

É a saída coerente com o produto: o Solo sempre teve `freeSecretaries: 1` na própria definição, ou seja, sempre previu recepção; e com `maxDoctors: 1` "multiagenda" é discussão vazia, porque não existem duas agendas com um profissional. A tabela é que estava errada.

Consequências a aplicar:

- Nenhum gate de **funcionalidade** por plano. Não crie feature flag comercial que não existe.
- A linha "Multiagenda, equipe e papéis" sai da tabela comparativa como diferencial, ou é reescrita como capacidade ("1 profissional" vs "até 10" vs "sem limite").
- A diferenciação vira, em todos os planos: profissionais, recepção, franquia de IA. Use `copywriting-persuasivo` para isso vender bem — capacidade real vende melhor que recurso inventado, e é verificável.

E aplique `freeSecretaries`, que hoje é número decorativo: `inviteMember` (`team.ts:115`) só olha `MEDICO`. Se o Solo vende 1 recepcionista, o código precisa contar.

---

## Bloco 4 — a tabela de planos passa a ser gerada

Duas coisas, nesta ordem.

**4.1** Remova **"API e multiunidade"** da tabela comparativa (`apps/site/app/planos/page.tsx:68-69` e onde mais aparecer). Nenhuma das duas existe: não há conceito de unidade no schema, e não há API para cliente. Está prestes a entrar num funil de pagamento, e propaganda vincula o fornecedor (CDC art. 30).

**Não construa nenhuma das duas.** Multiunidade é rearquitetura da dimensão de isolamento; API pública sobre PHI é superfície de autorização nova.

**4.2** Passe a **gerar** a tabela a partir do catálogo de entitlements. É o ponto do épico: se a tabela sai da mesma fonte que o servidor consulta para bloquear, ela não tem como mentir de novo. Recurso que não está no catálogo não aparece na tabela.

**4.3** Revise todas as demais afirmações de marketing contra o que o produto faz, e **liste a verificação item a item no relatório**, com o código que sustenta cada uma. Se "API e multiunidade" e a linha do Solo passaram, é provável que não estejam sozinhas.

**4.4** "Prioridade no suporte" é promessa operacional, não recurso — e não existe canal de suporte além do formulário recém-criado. Defina ou remova, e registre.

---

## Bloco 5 — preparar o terreno do admin

O próximo passo é um admin com visão de todos os clientes, cobrança e **custo de API**. Não construa o admin aqui, mas não feche a porta:

- `UsageCounter` já existe com `kind` genérico (hoje só `ai_consults`). Garanta que registrar outras naturezas — minutos de ASR, tokens de LLM, armazenamento — seja acrescentar `kind`, não mudar o modelo.
- Onde houver chamada a serviço pago (Deepgram, LLM), registre o que permite atribuir custo depois: natureza, quantidade e tenant. Sem valor em dinheiro, que muda com contrato e não deve ficar cravado no dado.
- Deixe no relatório o que o admin vai precisar e ainda não existe. Isso vira o briefing do épico dele.

---

## Verificação (DoD)

- [ ] Skills disponíveis listadas no início do relatório
- [ ] **Teste provando que não existe caminho que roda ASR ou LLM sem debitar franquia** — inclusive chamando `finalizeRecording` direto
- [ ] Teste de concorrência provando que N requisições paralelas não estouram o limite
- [ ] Customer Portal reduzido a cartão e faturas (test e live), de preferência por configuração fixada no código
- [ ] Cancelamento na UI da Zyma: fim do ciclo, retenção CFM explicada antes de confirmar, downgrade oferecido, motivo perguntado, sem padrão escuro
- [ ] Ausência de exportação de registro clínico registrada no relatório (não construir)
- [ ] Downgrade agendado para o fim do ciclo e cancelável; upgrade imediato
- [ ] Pro → Solo exige escolha de quem permanece antes de chamar o Stripe
- [ ] Pendência clínica de cada profissional visível na etapa de escolha
- [ ] Estado de assento aplicado em `requireAppContext`; `countMedicoSeats` conta só ativos
- [ ] Falha no Stripe não desativa ninguém (teste provando)
- [ ] Sessão de membro inativo não cai na clínica onde ele perdeu o assento
- [ ] Reconciliação detectando clínica em excedente
- [ ] Falha do `syncSeatQuantity` deixa rastro acionável
- [ ] Clínica Solo com gestor não-médico consegue convidar o primeiro médico
- [ ] Catálogo de capacidades em código, valores por plano no banco, exceção por tenant
- [ ] Seed reproduz exatamente os limites atuais (nenhuma mudança de comportamento no dia 1)
- [ ] **Teste provando que nenhuma server action do app altera entitlement**
- [ ] Resolução de entitlement é fail-closed
- [ ] Todo gate lê de `entitlements()`; nenhuma tela lê `subscription.plan` direto
- [ ] `freeSecretaries` aplicado
- [ ] Convite que gera custo exige confirmação explícita, com o preço novo e o proporcional, verificada no servidor
- [ ] Teto de plano oferece o caminho de upgrade na própria tela, com preço; Solo não oferece compra de assento (não existe)
- [ ] `/ajustes/cobranca` mostra inclusos, extras, custo dos extras e o efeito de remover alguém
- [ ] Nenhum gate de funcionalidade por plano; diferenciação só por capacidade
- [ ] Tabela do site gerada do catálogo; "API e multiunidade" removida
- [ ] Verificação item a item das afirmações de marketing no relatório
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo
- [ ] `/security-review` no diff
- [ ] Relatório em `docs/overnight/RELATORIO-PLANOS-ENTITLEMENTS.md`

---

## Fora do escopo

Construir o admin, a API pública ou multiunidade. Checklist de primeiros passos (Épico 22). Bloco 2 do Épico 18. IA e ICP.

As duas decisões de produto que estavam abertas já foram tomadas e estão escritas: política de downgrade em 1.3, e diferenciação só por capacidade no Bloco 3. **Siga o que está especificado.** Se aparecer uma terceira decisão comercial durante o trabalho, pare e pergunte em vez de escolher.
