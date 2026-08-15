# Gate `verificar-seguranca:full` — Sprint 14 (Histórico de cobrança do cliente)

- **Data**: 2026-08-15
- **Skill**: `verificar-seguranca`, modo AUDITAR, piso **full**
- **Por que full**: obrigatório pela **regra 2 do AGENTS.md** — o sprint cria
  dado de FATURAMENTO por tenant, a categoria mais sensível que o painel toca.
  Não é opcional por modo de sessão.
- **Árvore**: branch `dev`, `adce04c` + os consertos dos gates (§2)
- **Veredito**: 🟡 **PASSA COM UM 🟡 CORRIGIDO** — nenhum 🔴. Um 🟡 achado e
  fechado neste gate (§2), dois 🔵 registrados sem conserto (§4).

> ⚠️ **Quem rodou**: o mesmo agente que codou o sprint, a pedido do dono. Onde a
> prova é de EXECUÇÃO (sonda de RLS, catálogo de privilégios, muros de escrita),
> a independência importa pouco — o banco responde igual a quem pergunta. Onde a
> prova é de LEITURA (o que ficou fora da varredura), ela vale menos. O
> `security-auditor` continua sendo o par certo antes do `RELEASE`.

---

## 1. As dez áreas, na ordem de probabilidade real

| # | Área | Veredito | Prova |
|---|---|---|---|
| 1 | **Autorização / IDOR** | 🟢 | §1.1 — sonda de RLS no banco real |
| 2 | **Secrets** | 🟢 | nenhum segredo nos arquivos do sprint; nenhuma env nova |
| 3 | **Validação / injeção** | 🟢 | §1.2 |
| 4 | **Auth / sessão** | 🟢 | `requireAdminContext()` fora do `try`, testado |
| 5 | **XSS** | 🟢 | §1.3 |
| 6 | **Dependências** | 🟢 | nenhuma dependência nova |
| 7 | **Rate limiting** | 🔵 | §4.1 |
| 8 | **Headers / CSP** | — | superfície inalterada pelo sprint |
| 9 | **Upload / SSRF** | — | o sprint não sobe nem busca arquivo |
| 10 | **LGPD / exposição** | 🟢 | §1.4 |

### 1.1 Autorização — provado por SONDA, não por leitura de código

`pnpm --filter @repo/db db:sonda-rls-cobranca`, contra o banco de **dev**, como
a role da aplicação (`zyma_app`, NOBYPASSRLS):

```
✓ a escrita com app.current_tenant = A gravou
✓ o tenant A lê a própria linha
✓ o tenant B NÃO vê a linha do tenant A
✓ sem app.current_tenant, a leitura devolve zero (fail-closed)
✓ zyma_app NÃO consegue UPDATE (append-only pelo banco)
✓ zyma_app NÃO consegue DELETE (append-only pelo banco)
```

⚠️ **A terceira sonda pergunta pelo pior caso**: ela consulta explicitamente
`where: { tenantId: A }` estando sob o tenant B — que é o que uma falha de
autorização no `apps/web` produziria. A policy devolve vazio mesmo com o SQL
pedindo o contrário.

E os muros de escrita, lidos do catálogo real (`has_table_privilege`):

```
✓ TenantCharge   SELECT, sem UPDATE/DELETE
```

O `REVOKE` está na **mesma migration** que cria a tabela — não numa seguinte, que
é como o `ALTER DEFAULT PRIVILEGES` de `20260721000001` já mordeu nove vezes.

### 1.2 Validação e injeção

- A action valida a borda com `GetClientDetailSchema` (Zod) antes de tocar a
  trilha ou o banco; identificador malformado devolve `validation` sem gravar
  auditoria. Testado.
- O webhook é autenticado por **HMAC sobre o raw body** — o `tenantId` do
  metadata só é usado depois da verificação. Nada mudou nessa ordem.
- **SQL cru**: existe exatamente um no caminho do sprint —
  `chargeRegistryStart()`, em `packages/db/src/charge-registry-start.ts`. É
  `$queryRaw` com **tagged template** (parâmetro vinculado) e o único valor
  interpolado é uma **constante do módulo** (o nome da migration). Não há entrada
  de usuário em nenhum ponto, e a função **não tem parâmetro** — não há como
  transformá-la numa porta de leitura genérica.
- `check-admin-access.mjs` continua verde: nenhum `@repo/db` fora do helper,
  nenhum model fora do allowlist, nenhum SQL cru em `apps/admin`.

### 1.3 XSS

O único texto de terceiro que chega à tela é `failureMessage`, vindo do Stripe.
Ele é renderizado como filho de JSX (`<p>{recusa.frase}</p>`) — React escapa. Não
há `dangerouslySetInnerHTML` em nenhum arquivo do sprint, e a URL da fatura não
vira link (é texto em `font-mono`), então não há vetor `javascript:`.

### 1.4 LGPD e exposição de dados

- **Não há PHI.** `TenantCharge` guarda valor, moeda, id de fatura, id de charge,
  período de serviço, código e mensagem de recusa. Não existe campo em que caiba
  dado de paciente, e não há texto livre digitado por usuário — a única string
  não estruturada vem do Stripe.
- **Nada de dinheiro vai para o cliente.** `cobrancas.tsx` e
  `AvisoDeDuplicataNoTopo` são **server components** (nenhum `"use client"`), e o
  que atravessa a fronteira para o `ClientTabs` são nós já renderizados — não o
  objeto `HistoricoDeCobrancaDoCliente`.
- **Logs**: `capturarFalha` leva só `tenantId`. Nenhum valor, fatura ou código de
  recusa vai para observabilidade.
- **Erro ao operador** não vaza host, porta nem stack — medido em
  `cobrancas-falhas.test.ts`.
- **Auditoria fail-closed** (invariante 8): `client.charges_viewed` é gravada
  ANTES da leitura, com literal PRÓPRIA — numa denúncia, "quem abriu o dinheiro
  deste cliente" é pergunta diferente de "quem abriu a ficha". Auditoria falhando
  **não** devolve dado. Testado.
- **A fronteira do `CompanyLedgerEntry`** continua de pé: ele segue sem
  `tenantId`, e há teste que reprova se alguém acrescentar
  (`cobrancas-leitura.test.ts`).

---

## 2. 🟡 O ACHADO — e ele já está fechado na árvore

### `zyma_admin` não podia ler `_prisma_migrations`

**Onde**: `packages/db/prisma/sql/grant-admin-write.sql` (a linha que faltava) ×
`packages/db/src/charge-registry-start.ts:52`.

**Prova**: os privilégios de tabela do `zyma_admin` saem **exclusivamente** deste
arquivo — `provision-admin-role.sql` concede apenas `CONNECT`, e o cabeçalho do
`grant-admin-write.sql` registra que **não há** `ALTER DEFAULT PRIVILEGES` para
essa role, de propósito. `_prisma_migrations` não estava na lista. Em produção, a
primeira leitura real devolveria `permission denied for table
_prisma_migrations`.

**Por que não aparecia em dev** (medido no banco de dev): a tabela pertence a
`neondb_owner`, que é justamente o papel com que o painel roda em dev (D5) — o
dono enxerga tudo. E `zyma_admin` **nem existe** em dev (`0` linhas em
`pg_roles`), então não há como medir a role real localmente. É a mesma assimetria
que o próprio arquivo descreve no cabeçalho e que já derrubou a reativação de
clínica por `permission denied for column`.

**Por que nenhum guard pegaria**: `check-grants-vs-code.mjs` varre `apps/admin`
procurando `prisma.<model>`. Esta leitura é `$queryRaw` dentro de um módulo
estreito de `packages/db` — porque o painel **não pode** rodar SQL cru. A
capacidade some do allowlist que alguém audita. O custo estava registrado em
prosa desde o sprint 3; este sprint mostrou o preço.

**Impacto real**: não é queda — desde o gate `testar-sistema:falhas` a leitura
degrada para "não sei desde quando" em vez de derrubar o histórico. O impacto é
que o **acceptance criterion 12** (a tela DIZ a data em que o registro começou)
**nunca seria satisfeito em produção**, e nada ficaria vermelho. Numa denúncia de
cobrança, a diferença entre "não registramos antes de 15/08" e "não sei desde
quando registramos" é a diferença entre responder e não responder.

**Correção aplicada**: `GRANT SELECT ON "_prisma_migrations" TO zyma_admin;`, com
o porquê ao lado. Expõe nome, checksum e data das migrations desta base —
metadado da própria infraestrutura do painel. Escrita continua fora de questão.

**Trava contra a próxima ocorrência**:
`apps/admin/test/grants-dos-modulos-estreitos.test.ts` — cruza as tabelas que os
módulos estreitos de `@repo/db` tocam em nome do painel com os `GRANT` do
arquivo, e confere que `_prisma_migrations` é lido de **um lugar só**. Verificado
por sabotagem: comentando o grant, a trava reprova.

> ⚠️ Este teste lê um ARQUIVO, e isso normalmente é fraco (B321). Aqui não é: o
> `grant-admin-write.sql` não é executável por teste nenhum, porque `zyma_admin`
> não existe em dev. O arquivo **é** a fonte de verdade dos privilégios de
> produção — não há catálogo melhor a consultar.

---

## 3. A pendência estrutural que este gate NÃO resolve

O `grant-admin-write.sql` **nunca foi aplicado**. Ele é pré-condição do primeiro
deploy do painel, e agora carrega **duas** linhas do sprint 14 (`TenantCharge` e
`_prisma_migrations`). Aplicar é passo manual do dono, junto com as **oito**
migrations pendentes.

Depois de qualquer `migrate:prod`: `pnpm --filter @repo/db db:check-grants`.

E a espera do Stripe continua igual: o sprint 14 é **construível e testável em
dev ponta a ponta** porque webhook é entrega autenticada por assinatura, não
leitura por API. O que espera o CNPJ é a ATIVAÇÃO — configurar o endpoint e os
eventos na conta live. ⚠️ E agora `charge.refunded` também precisa estar marcado
lá, senão a D74 entra pela metade e o painel volta a mandar estornar o que já foi
devolvido.

---

## 4. 🔵 Endurecimentos registrados, sem conserto neste sprint

### 4.1 Nenhuma leitura do painel tem rate limit

`getTenantCharges` não tem — e **nenhuma** outra leitura do painel tem
(`getClientDetail`, `getClientTimeline`, `listClients`…). É consistente, não uma
regressão do sprint. A superfície é pequena: exige sessão de `AdminUser` com 2FA
TOTP, e hoje há uma conta. Vira relevante junto do RBAC (DIV1), quando houver
pessoa de suporte que não seja sócia. **Não corrigido aqui de propósito**:
introduzir limite em uma action só cria a ilusão de cobertura.

### 4.2 `failureMessage` entra sem teto de tamanho

O texto vem do Stripe, é curto na prática e é escapado por JSX — não há vetor de
injeção. Mas é texto de TERCEIRO renderizado no painel sem limite, e a linha do
tempo já teve de criar um `TETO_DE_PROSA` de 300 caracteres para o único campo
livre que ela mostra. Registrado; o gatilho é a primeira mensagem que quebrar o
layout.

---

## 5. Nota de método — um quase-erro meu neste gate

Ao sabotar o `grant-admin-write.sql` para provar que a trava nova reprova, usei
`git checkout --` para restaurar — e o arquivo tinha a correção do §2 **ainda não
commitada**. O checkout apagou a correção junto com a sabotagem. Percebi porque
reconferi o conteúdo depois, não porque algo ficou vermelho.

Fica a régua: **sabotar arquivo com trabalho não commitado exige backup próprio**
— `git checkout` restaura para o ÚLTIMO COMMIT, não para o estado de antes da
sabotagem. É o mesmo formato do quase-erro registrado no gate de features (uma
mutação que casou como sufixo de outra linha): a prova que se parece com a
verdadeira é a mais perigosa.
