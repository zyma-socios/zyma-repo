# Gate `verificar-seguranca:full` — sprint 1 da `SPEC-ICP-CERTILLION`

> Rodado em 24/08/2026 · branch `feat/icp-s1-adapter-certillion` · modo **full**.
>
> Piso `full` por decisão da SPEC, e a razão é específica: este sprint manipula
> a **credencial de assinatura de um médico**. Não é um token de API qualquer —
> é o que autoriza assinar documento clínico com validade jurídica em nome
> dele. Classe **A+B** do `AGENTS.md`: dado de saúde **e** dinheiro.
>
> As 10 áreas do checklist foram percorridas na ordem. Cada suspeita foi
> confirmada lendo o código; duas foram confirmadas **consultando o banco**.

## Resumo

| # | achado | sev | estado |
|---|---|---|---|
| S1 | `redirect_uri` montado a partir de **duas fontes** diferentes | 🔴 | **corrigido no gate** |
| S2 | nada trava o volume de assinaturas — cada clique é dinheiro | 🟡 | **aberto**, é o sprint 5 |
| S3 | PHI vai a terceiro **sem base legal registrada** na SPEC | 🟡 | **aberto**, precisa do dono |
| S4 | token de assinatura em claro no `jsonb` | 🔵 | aceito, não é regressão |
| S5 | a garantia *fail-closed* do RLS **não vale** para o papel das migrations | 🔵 | documentado aqui |
| — | segredo em código, log ou histórico | 🟢 | nada |
| — | IDOR / escopo de tenant | 🟢 | nada |
| — | PKCE, CSRF do callback | 🟢 | nada |
| — | PHI no que vai ao fornecedor como metadado | 🟢 | nada |
| — | dependência nova | 🟢 | nenhuma neste sprint |

---

## 🔴 S1 — o `redirect_uri` saía de duas fontes, e uma delas era o cliente

**Onde**: `apps/web/lib/actions/signature.ts:185` (era `${appUrl()}/...`, de
`NEXT_PUBLIC_APP_URL`) × `apps/web/app/api/assinatura/callback/route.ts:60`
(era `${req.nextUrl.origin}/...`).

**Prova**: a regra do fornecedor — no `api_spec` da própria SPEC e no
`certillion-openapi.yaml` — é que o `redirect_uri` do `/authorize` e o do
`/token` sejam **idênticos**, byte a byte, inclusive barra final. As duas
expressões acima coincidem em `localhost` e divergem em qualquer deploy com
domínio próprio, preview de PR ou proxy. O `/token` responde `invalid_grant`
**depois** de o médico já ter autenticado no celular: a autorização é queimada,
e a mensagem não diz qual das duas pontas estava errada.

**A metade de segurança, que é a que põe isto em 🔴**: `req.nextUrl.origin`
deriva do cabeçalho `Host`, que é **do cliente**. Um valor que precisa casar
com configuração do servidor não pode ter a requisição como uma de suas fontes
— é a direção errada da confiança, independentemente de a plataforma validar o
`Host` hoje.

**Correção**: `signatureRedirectUri()` em `apps/web/lib/signature.ts`, fonte
única para as duas pontas, com normalização da barra final (a env é digitada à
mão na Vercel). Três casos guardam, e o terceiro é uma **trava de grafia** que
impede `nextUrl.origin` de voltar à rota.

---

## 🟡 S2 — nada limita o volume de assinaturas, e cada uma custa

**Onde**: `apps/web/lib/actions/signature.ts` — `signDocument` e
`signProntuario` não passam por rate limit nenhum.

**Prova**: cada execução bem-sucedida é **uma assinatura cobrada**. Um
duplo-clique, um laço de retentativa na UI, ou uma sessão comprometida consomem
o balde de 200/mês — que, sob a D57, é o **mesmo balde da produção**. O impacto
não é indisponibilidade: é o médico seguinte não conseguir assinar.

⚠️ **A env que deveria frear já existe e não é lida por ninguém.** Medido:
`SIGNATURE_MONTHLY_HARD_CAP` aparece **só** no `turbo.json` e na documentação —
nenhum `.ts` a consome. Ela foi declarada neste sprint junto das outras, e é
fácil alguém ler o `.env.example` e concluir que o freio existe.

**Correção**: é a feature **5.1/5.2** (teto global + monitoramento de consumo),
e depende da **Q2**, que continua aberta. **Não corrigido aqui de propósito** —
implementar teto sem os números do dono seria chute, e o `evaluator` não teria
como reprovar. O que este gate faz é registrar que, até o sprint 5, **o freio
não existe** — nem parcialmente.

---

## 🟡 S3 — o documento clínico vai a um terceiro, e a SPEC não registra a base legal

**Prova por busca na SPEC**: `LGPD` → 0 ocorrências. `operador` → 0. `DPA` → 0.
`base legal` → 0. `retenção` → 16, todas **técnicas** (as 24–48 h em que o
fornecedor guarda o arquivo).

O que sai daqui para a Certillion é o **PDF inteiro** — receita com nome do
paciente e medicamento, atestado com CID quando houver. Isso é dado pessoal
sensível de saúde indo para um operador, e o arquivo fica retido de 24 a 48 h
do lado deles.

☠️ **É o mesmo formato da `P13`** — que bloqueia o go-live por nome de paciente
ir a provedor de LLM de terceiro. A diferença é que a P13 foi **vista e está
registrada**, e esta não estava em lugar nenhum.

⚠️ **O que este gate NÃO afirma**: que não exista contrato. A proposta comercial
da e-Sec pode já conter cláusula de tratamento de dados — ninguém neste gate
leu o contrato, e afirmar qualquer coisa sobre ele seria inventar. O achado é
que **a SPEC não registra**, e por isso a próxima sessão não tem como saber.

**Correção**: registrar na SPEC como pendência do dono, no mesmo formato da
P13, e verificar com o Dudu junto do que já está na mesa. **Não bloqueia o
merge; entra na fila do go-live.**

---

## 🔵 S4 — o token de assinatura fica em claro na coluna

**Onde**: `SignatureSession.credential`, `jsonb`, agora com `{ accessToken, … }`.

**Confirmado no banco**: a tabela está na lista do
`20260721000000_security_rls` com `ENABLE` **e** `FORCE ROW LEVEL SECURITY`, e a
policy é `tenantId = current_setting('app.current_tenant')`. Medido com o papel
do app: `SELECT count(*)` sem contexto de tenant devolve **0**.

**Por que fica em 🔵 e não sobe**: (a) não é regressão — a credencial da BRy
morava no mesmo lugar, do mesmo jeito; (b) o papel do app é `zyma_app`, medido
`rolsuper=false`, `rolbypassrls=false`; (c) a janela é curta por natureza (1 h,
4 h ou 12 h, e o PSC pode conceder menos).

**Endurecimento possível, para quando houver sprint**: cifrar o campo com chave
de aplicação, de modo que um dump do banco não entregue tokens vivos. Custo:
uma chave a gerenciar e rotacionar. **Não entra agora** — sem sprint próprio,
seria criptografia caseira no meio de uma integração.

---

## 🔵 S5 — a garantia *fail-closed* do RLS não vale para quem roda migrations

Este item nasceu de uma dúvida sobre a **minha própria migration**: se
`SignatureSession` tem `FORCE ROW LEVEL SECURITY` e a policy é *fail-closed*,
um `UPDATE` de migration sem `app.current_tenant` casaria **zero linhas** — e a
invalidação das credenciais antigas seria um **no-op silencioso**.

**Medido no banco de dev**, não deduzido:

| papel | `rolsuper` | `rolbypassrls` | usado em |
|---|---|---|---|
| `zyma_app` | `false` | `false` | `DATABASE_URL` (o app) |
| `neondb_owner` | `false` | **`true`** | `DIRECT_URL` (as migrations) |

✅ **A migration roda de verdade** — o papel dela ignora RLS por
`BYPASSRLS`. O mesmo vale para o precedente do `UPDATE "Patient"` na migration
`20260723211710`, que sem isso também seria um no-op.

⚠️ **Mas a frase que está escrita no repo pode induzir ao contrário.** O
cabeçalho do `20260721000000_security_rls` diz: *"uma query sem contexto de
tenant casa ZERO linhas (em vez de vazar tudo)"*. Isso é **verdade para
`zyma_app` e falso para `neondb_owner`**, e a distinção não está escrita em
lugar nenhum. Quem escrever uma migration de dados assumindo o fail-closed vai
errar para o lado seguro (achar que não funciona); quem assumir o contrário sem
medir pode escrever um `UPDATE` amplo achando que a policy o contém. **Não é
vulnerabilidade — é uma nota que faltava**, e fica registrada aqui.

---

## O que passou, e o que foi olhado para dizer isso

**Segredos** 🟢 — `CERTILLION_CLIENT_SECRET` aparece só como leitura de
`process.env`; zero literais no código e nenhum no histórico. E o adapter manda
as credenciais no **corpo** `form-urlencoded`, nunca em query string — o que
mantém segredo fora de log de acesso e de `Referer`.

**Erro do provedor** 🟢 — o log leva só `{http, code, name, detail,
corpoNaoEraJson, rota}`. Um caso planta `access_token` e conteúdo de documento
na resposta de erro e assere que **nenhum dos dois** aparece. É a disciplina da
**B373** — que nasceu, ironicamente, do `bry-signature.ts`, o arquivo que este
sprint removeu. Com a remoção, o `EXCECOES` da trava ficou **vazio**.

**PKCE** 🟢 — `randomBytes(32)` → base64url; challenge = base64url(SHA-256).
O caso recalcula com `node:crypto` **independente** em vez de comparar contra a
mesma expressão, e outro assere que o par é novo a cada chamada.

**CSRF do callback** 🟢 — inalterado e continua correto: rota autenticada, state
de uso único com expiração curta, e o dono do state precisa ser o usuário
logado. O `code` novo não é logado em lugar nenhum.

**IDOR** 🟢 — as duas actions checam autoria (`doc.createdBy === ctx.userId`,
`entry.approvedBy === ctx.userId`) e toda leitura passa por `withTenant`.

**PHI no metadado que vai ao fornecedor** 🟢 — o `alias` é o tipo do documento
(`receita`, `atestado`, `pedido_exame`, `prontuario`) e o nome do arquivo é
`${alias}.pdf`. Nenhum nome de paciente. ⚠️ Vale um alerta para o futuro: o
exemplo do próprio kit usa `"receita_amoxicilina"` como alias — se alguém
copiar esse padrão, passa a mandar o medicamento como metadado.

**SSRF** 🟢 — as URLs base vêm de env, nunca do usuário. O PDF é buscado por URL
presigned do nosso storage.

**Dependências** 🟢 — nenhuma dependência nova neste sprint (`git diff dev` nos
`package.json` e no lockfile: vazio). O `qrcode` é do sprint 3.

**Injeção** 🟢 — nenhum SQL cru novo com entrada de usuário. A migration é SQL
estático.

## Veredito

🟡 **PASSA COM RESSALVA.** O 🔴 foi corrigido dentro do gate. Ficam **dois 🟡
abertos e declarados**, nenhum deles bloqueando o merge:

- **S2** só fecha no sprint 5, e depende da **Q2** (teto por plano), que é
  pergunta ao dono;
- **S3** precisa de uma decisão do dono e entra na fila do go-live, ao lado da
  P13 — não do merge.

⛔ E vale repetir o limite de escopo: **nada aqui testou o comportamento real da
Certillion.** Toda a auditoria é sobre o nosso lado do fio.
