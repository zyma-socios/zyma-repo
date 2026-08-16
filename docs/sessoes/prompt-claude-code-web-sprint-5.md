# Prompt de execução — SPEC-WEB-SITE · Sprint 5 · Pentest (web + site)

> Gerado pela skill `criar-specs` (Passo 7) a partir de
> `docs/specs/SPEC-WEB-SITE.json`. **Não cola conteúdo da SPEC.**
>
> Pré-requisito: sprint 4 · **`done`** (evaluator fechou, 5 gates verdes).
> Confirme antes de colar que a branch `feat/web-s4-suporte` já foi
> mergeada em `dev` — pentestar código que não está em `dev` testa a coisa
> errada.
>
> **Modo OPT-IN.** Este sprint só roda por pedido explícito, contra
> ambiente de preview do próprio time. Nunca contra terceiro.

---

## Antes de colar — o que já se sabe, para não redescobrir

O gate `verificar-seguranca:full` do sprint 4 já fez uma passada FULL sobre o
suporte, com 17 sondagens adversariais contra o Neon real. **Não refaça
isso.** O que ele provou:

- isolamento entre tenants, incluindo a RLS herdada por `EXISTS` no
  `SupportMessage` — padrão novo no projeto
- o oráculo clássico de FK (`23503` vs `42501`) colapsa no mesmo erro
- XSS armazenado limpo nas 4 superfícies de saída
- IDOR indistinguível por valor, número de queries, corpo e headers

E ele deixou **três achados que não eram do sprint 4** e que são
exatamente material deste sprint — comece por eles, já vêm com endereço:

1. **Ausência de CSP e security headers no `apps/web`.**
2. **`next@16.2.0` está nove patches atrás de correções de segurança.**
3. **Rate limit em `Map` não é teto sob a Vercel** — dívida já registrada no
   AGENTS.md, mas ninguém mediu o quanto dá para burlar.

Também já são conhecidos e **não precisam ser redescobertos**: o B36 (foco
devolvido ao `<body>` ao fechar diálogo, 26 telas) e o fato de o
`recordAdminSupportReply` não ter chamador de produção.

---

## Cole isto na sessão de código

```
Sprint 5 — Pentest do apps/web e do apps/site · projeto Zyma

MODO OPT-IN: estou pedindo explicitamente. Rode as skills `pentest` e
`verificar-seguranca`, contra o preview do nosso próprio time. Nunca contra
sistema de terceiro.

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer
   coisa. Modo desta sessão: PERGUNTE. Tipo: SaaS/produto próprio · 📱
   mobile · 🛒 pagamento · dado de saúde. Workflow: W4 auditoria de
   segurança.

2. Leia, nesta ordem:
   - AGENTS.md, com atenção à seção "Invariantes clínicas e legais" — são
     10, e várias são fiscalizadas por script de build. Quebrar qualquer
     uma é achado 🔴 por definição.
   - docs/specs/SPEC-WEB-SITE.json, sprint 5 completo (features 5.1 e 5.2 —
     são 16 alvos nomeados, com endereço).
   - docs/BUGS.md — B1 a B36. Os follow-ups NÃO feitos estão registrados lá
     e são pista, não ruído.
   - docs/REGRA-ACESSO-DADO-CLINICO.md.

3. NÃO REFAÇA o que o gate do sprint 4 já provou: isolamento entre tenants
   no suporte, XSS nas superfícies de saída do suporte, e o IDOR de 404
   idêntico. Isso está fechado com evidência. Referencie e siga adiante.

4. COMECE pelos três achados que o gate do sprint 4 empurrou para cá,
   porque já vêm com endereço:
   a) ausência de CSP e security headers no apps/web
   b) next@16.2.0 nove patches atrás de correções de segurança
   c) rate limit em Map não é teto sob a Vercel — MEÇA o quanto dá para
      burlar nos limites que importam (export de acervo clínico 5/h e
      1/24h, abertura de chamado 5/h)

5. DEPOIS, a superfície que nasceu no B34 e que a SPEC não previu porque foi
   escrita antes: o upload presignado.
   - o recordId é token de capacidade (gerado no servidor, charset
     restrito): dá para adivinhar, replayar ou finalizar o upload de outro?
   - o ContentLength assinado: dá para subir corpo de outro tamanho?
   - dá para chamar finalize apontando para tmp de outro paciente do mesmo
     tenant?
   - o objeto em tmp-imported/ é acessível por URL direta antes do finalize?
   - a validação por magic bytes roda DEPOIS do upload: existe janela em que
     um arquivo malicioso fica no bucket?

6. Depois os 16 alvos das features 5.1 e 5.2 da SPEC. Os de maior valor,
   pela minha leitura:
   - PROMPT INJECTION POR IMAGEM (5.1). É o vetor novo do produto e o menos
     óbvio: foto de prontuário com texto instruindo o modelo. Existe teste
     permanente desde o sprint 2 — tente derrotá-lo, não só rodá-lo.
   - PatientShareLink: é a ÚNICA tabela com tenantId FORA da migration de
     RLS (o aviso está no próprio schema.prisma). Alvo prioritário.
   - O guard de clinical-access falha o BUILD, e o de admin falha só o LINT.
     Dá para contornar por import indireto? O CI garante o lint antes do
     deploy?
   - Trava de 30 min do prontuário: editar entry travada por anamnese,
     adendo ou action direta.
   - apps/site: formulário de contato — honeypot, rate limit, injeção de
     header no e-mail.

7. Entregável: relatório com UM VERDICTO POR ALVO — não explorável |
   explorável com PoC | inconclusivo. "Inconclusivo com o que foi tentado"
   é resposta legítima; "seguro" sem prova não é.
   Todo achado 🔴/🟡 vira linha em docs/BUGS.md com reprodução.
   Priorize por impacto em DADO CLÍNICO, não por CVSS genérico — vazar um
   prontuário aqui vale mais que um XSS refletido numa tela de marketing.

8. Regras do teste: dois tenants de teste criados por você, nunca dado real
   de paciente como fixture, nunca credencial real. PoC mínimo — provar que
   dá, sem exfiltrar.

9. Gates deste sprint (ver `convencao_de_avaliacao`):
   - `testar-sistema:features` → agente `qa-tester`
   - `verificar-seguranca:auth` → agente `security-auditor`
   O `pentest` NÃO é gate: é o trabalho deste sprint.

10. Feche com o agente `evaluator` e com `boas-praticas-git-codigo`: branch
    `chore/web-s5-pentest`, base `dev`. Se não houver correção de código, o
    entregável é o relatório e as linhas no BUGS.md.

Achado 🔴 → `corrigir-bugs` imediatamente, não no fim do relatório.
```

---

## O que eu esperaria que aparecesse

Não é previsão, é onde eu olharia primeiro se fosse atacar:

**O upload presignado é a superfície mais nova e a menos testada.** Ele
nasceu de uma correção, não de um sprint com gates completos — o B34 teve
teste de storage falso e smoke manual, não passada de segurança dedicada.

**A janela entre PUT e finalize.** Por alguns segundos existe um objeto no
bucket que ninguém validou. Se ele for alcançável por URL, é upload
arbitrário para dentro da sua infra.

**O guard do admin rodar no lint e não no build** é a diferença entre
garantia estrutural e disciplina. Um deploy que pule o lint derruba a
fronteira de dado clínico inteira, e ninguém percebe.

## Depois deste

Sprint 6 — revisão de UI. O prompt está em
`docs/prompt-claude-code-web-sprint-6.md`. Ele é `release: true`, então
carrega o bloco de fechamento em full.

Se este pentest achar 🔴, o sprint 6 espera: não faz sentido polir tela com
buraco de segurança aberto embaixo.
