# Prompt de execução — SPEC-ADMIN-OPERACAO · Sprint 10 · Resolver acesso sem abrir o banco (onda 2)

> É a **onda 2** que a **D63** destravou: ver membros, reenviar verificação,
> disparar reset de senha, ver convites pendentes. O desenho é o **A2** do
> `DESIGN-ADMIN.md` — essa é a fonte.
>
> **Pré-requisito: a D63 precisa estar implementada** (view estreita + leitura
> auditada com motivo). Ela nasceu no sprint 8; se lá ela ficou como decisão sem
> código, este sprint constrói a view antes de qualquer tela.

---

## O furo que este sprint fecha — e ele não é o óbvio

O ceticismo do Yan estava certo no caso geral: *"já tem um 'esqueci minha
senha'"*. O furo é outro, e a reunião não o notou:

**Quando o e-mail não sai, o "esqueci minha senha" também não sai.** É o mesmo
caminho `sendEmail`. O usuário fica sem nenhuma saída — é literalmente o
cenário do B1 da triagem.

Isso decide o escopo: o sprint existe para dar visibilidade e um empurrão no
mecanismo existente, **não** para criar um segundo caminho de autenticação.

---

## A restrição que vale mais que todas as features

**O admin NUNCA pode ficar de posse de uma senha, nem definir uma.**

Reset de senha aqui significa **disparar o fluxo que já existe** — o usuário
recebe o link e escolhe a senha dele. Não significa o admin gerar uma senha
temporária, nem ver, nem escrever hash.

Por quê, em uma frase: senha temporária que o admin conhece é acesso à conta de
um médico, e conta de médico assina prontuário. Isso não é "risco de
segurança", é o painel ganhando a capacidade de produzir registro clínico
falso.

Pelo mesmo motivo, **impersonação está fora** (`DESIGN-ADMIN.md:80`). Se um dia
for necessário, exige consentimento por chamado, escopo de leitura e trilha
destacada — não é v1.

---

## Cole isto na sessão de código

```
Sprint 10 — Resolver acesso sem abrir o banco · projeto Zyma (admin)

1. `contexto-projeto` (Passo 0 + briefing). Modo: PERGUNTE. Tipo: SaaS/
   produto próprio · 📱 mobile · 🛒 pagamento · dado de saúde. Workflow: W2.

2. Leia:
   - AGENTS.md — regra 6 e as invariantes. O painel NÃO vê dado clínico.
   - docs/DESIGN-ADMIN.md §A2 — é a FONTE deste sprint, inclusive o que
     NÃO fazer.
   - docs/specs/SPEC-ADMIN-OPERACAO.json — D59 (por que o GRANT amplo foi
     recusado), D63 (a forma mínima que a substitui) e DIV1.
   - apps/admin/lib/business-data-access.ts, lib/admin-audit.ts.
   - apps/admin/scripts/check-admin-access.mjs — MODELS_PERMITIDOS.
   - packages/db/prisma/sql/grant-admin-write.sql.
   - apps/web/lib/auth.ts — a instância Better Auth do WEB (outra, separada
     da do admin) e os hooks. É onde o fluxo de reset e o de verificação
     vivem.
   - apps/web/lib/actions/team.ts — convites.

3. A RESTRIÇÃO CENTRAL, antes de qualquer feature:

   O admin NUNCA define, vê ou gera senha. "Disparar reset" = acionar o
   fluxo EXISTENTE do apps/web, que manda o link para o próprio usuário.
   Se em algum momento o desenho exigir que o admin conheça uma credencial,
   PARE e me diga — não implemente.
   Razão: senha que o admin conhece é acesso à conta de um médico, e conta
   de médico assina prontuário.

   Impersonar usuário está FORA (DESIGN-ADMIN.md:80). Não implemente nem
   como flag desligada.

4. FEATURE 10.1 — a view estreita (database), materializando a D63:
   - view dedicada expondo SOMENTE: nome, e-mail, papel, e-mail verificado,
     último acesso — por organizationId.
   - NÃO existe `GRANT SELECT ON "user"`. A D59 recusou isso de propósito, e
     a D63 não a reabre: ela respeita a intenção por outro caminho.
   - GRANT de SELECT na VIEW para zyma_admin, em grant-admin-write.sql, a
     dedo e com comentário do motivo.
   - a view entra no MODELS_PERMITIDOS do check-admin-access.mjs.
   - ⚠️ Nada de `SELECT *` sobre a view no código. As colunas são citadas
     uma a uma — a view é a parede, e `SELECT *` é como parede vira decoração
     no dia em que alguém acrescentar coluna a ela.

5. FEATURE 10.2 — leitura auditada com MOTIVO (api_endpoint):
   - ler membros de uma clínica EXIGE motivo. Sem motivo, a leitura não
     acontece — fail-closed, como o resto do painel.
   - recordAdminAudit ANTES da query, com o motivo, seguindo o padrão de
     business-data-access.ts.
   - o motivo é CÓDIGO FECHADO, pelo mesmo raciocínio da D62: a
     AdminAuditLog é append-only, e prosa gravada ali não se corrige depois.
     Proponha 3 a 5 códigos e me mostre antes.
   - ⚠️ ESTE É O PONTO FRÁGIL DO SPRINT, e está escrito na D63: aqui a
     parede deixa de ser de BANCO e vira de PROCEDIMENTO. Procedimento
     afrouxa com o tempo; banco não. Então a exigência de motivo precisa de
     teste que reprove a leitura SEM motivo — não basta a UI pedir.

6. FEATURE 10.3 — as duas ações (api_endpoint):
   - REENVIAR VERIFICAÇÃO de e-mail.
   - DISPARAR RESET DE SENHA — o fluxo existente, link para o usuário.
   - as duas auditadas, as duas sem expor senha, as duas idempotentes o
     bastante para clique duplo não gerar dois e-mails.
   - rate limit por admin e por usuário-alvo: reenviar em laço é vetor de
     assédio por e-mail e queima reputação de domínio (o DMARC ainda está
     em p=none — CHECKLIST-LANCAMENTO).
   - ⚠️ Se o provedor de e-mail estiver fora, a ação precisa DIZER isso. O
     sprint existe justamente para o caso "o e-mail não sai" — uma ação que
     falha em silêncio aqui reproduz o bug que ela conserta.

7. FEATURE 10.4 — convites pendentes (frontend + leitura):
   - listar convites pendentes da clínica: para quem, papel, quando, expira
     quando. Hoje isso é invisível e é causa comum de "convidei e não
     chegou".
   - reenviar convite entra; CANCELAR convite é decisão de produto — se
     achar que cabe, proponha, não implemente direto.

8. FEATURE 10.5 — a tela, dentro do detalhe do cliente (frontend):
   - a seção de membros vive em /clientes/[tenantId], que já existe. NÃO
     crie rota nova.
   - o motivo da leitura é pedido ANTES de a lista aparecer, não depois.
   - as duas ações do 10.3 com confirmação — não são destrutivas, mas
     disparam e-mail para um terceiro.
   - herança obrigatória do sprint 5: o redesenho do painel definiu
     densidade, cards no mobile e drawer. Esta seção nasce dentro daquele
     desenho, não ao lado dele.

9. FORA DESTE SPRINT, e não é omissão:
   - impersonar usuário (DESIGN-ADMIN.md:80)
   - o admin definir/ver senha (item 3)
   - "ativar assinatura manualmente" — abre divergência com o que o Stripe
     cobra. O botão legítimo dessa família é RESSINCRONIZAR com o Stripe
     (relê o estado real e atualiza o banco, sem inventar estado), e ele é
     de outro sprint: DESIGN-ADMIN.md:82.
   - RBAC (DIV1).

10. Gates:
    - testar-sistema:features → qa-tester
    - verificar-seguranca:full → security-auditor. O piso ESCALA: o painel
      passa a ler dado pessoal de todo profissional de todas as clínicas, e
      a dispara ação sobre a conta deles. Alvos obrigatórios: que não existe
      caminho de leitura sem motivo; que nenhuma resposta vaza coluna fora
      das cinco; que nenhuma ação devolve, grava ou loga credencial.
    - conserta-design-ruim e acessibilidade → design-review
    Relatório de cada gate em docs/gates/10-<gate>.md.

11. Feche com evaluator e boas-praticas-git-codigo: branch
    feat/admin-s10-acesso, base dev. NÃO mergeie.
```

---

## O que o evaluator vai cobrar

- Leitura de membros **sem motivo** → recusada. Provado por teste, não pela UI.
- A resposta traz **só as cinco colunas**. Nenhuma consulta faz `SELECT *` na
  view.
- `GRANT SELECT ON "user"` **não existe** — confirmado no
  `grant-admin-write.sql`.
- Reset de senha **não devolve, não grava e não loga** credencial nenhuma. O
  usuário recebe link; o admin recebe confirmação de envio.
- Provedor de e-mail fora → a ação **diz** que falhou.
- Clique duplo em reenviar não manda dois e-mails.
- Toda leitura e toda ação na `AdminAuditLog`, com o código do motivo.

## O que eu vigiaria

**A tentação da senha temporária.** É a solução "óbvia" para "o e-mail não
sai", e é justamente o que não pode existir. Se o e-mail não sai, o conserto é
no e-mail — não é dar ao painel um segundo caminho de autenticação.

**`SELECT *` sobre a view.** A view é a parede. No dia em que alguém
acrescentar uma coluna a ela, o `SELECT *` passa a trazer o que ninguém
autorizou, e nenhum teste vai reclamar. Colunas citadas uma a uma.

**A D63 é parede de procedimento, e ela mesma admite isso.** Banco não afrouxa;
procedimento sim. A única coisa que segura é o teste que reprova leitura sem
motivo — e ele é a peça mais fácil de "simplificar" numa refatoração futura.
Vale um comentário no teste dizendo por que ele existe.
