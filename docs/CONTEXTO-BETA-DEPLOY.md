# Contexto — deploy e período de teste (beta interno)

> Estado do deploy, o que o JV e o Dudu foram testar, e o que já voltou de feedback. Base para triar as respostas deles e virar correções. Escrito em 24/07/2026.

---

## 1. O que está no ar

Dois apps na Vercel, **em modo de teste** (não é produção real ainda):

| App | Domínio | Modo |
|---|---|---|
| `web` (dashboard) | `dashboard.zymaclinic.com.br` | produção Vercel, **Stripe em test mode** |
| `site` (institucional) | `zymaclinic.com.br` | produção Vercel |

Infra configurada para o beta:
- **Domínio** `zymaclinic.com.br` comprado e verificado no Resend (São Paulo, sa-east-1); e-mail via Cloudflare Email Routing.
- **AWS S3** — bucket privado, IAM de menor privilégio, CORS para upload do navegador, e regras de ciclo de vida: `tmp-audio/` como backstop, `exports/` como limpeza real, e **`tmp-imported/` como backstop** (B34 — o upload de prontuário importado sobe presignado a este prefixo; o `finalize` move para `imported/`, mas um upload ABANDONADO — cliente fecha a aba antes do finalize — deixaria objeto órfão sem uma regra de expiração de ~1 dia neste prefixo). O CORS precisa liberar `PUT` do navegador para `tmp-imported/` também.
- **Sentry** — org `zymaclinic`, projetos `zyma-clinic` (web) e `zyma-site`. Scrubbing de PHI ligado (Épico 24).
- **QStash** (fila do scribe) — credenciais do JV.
- **Stripe** — test mode: produtos/preços/cupom/portal criados pelo `stripe-setup.mjs`; webhook em `dashboard.zymaclinic.com.br/api/webhooks/stripe`.

Estado deliberado (esperado, não é bug):
- **IA:** recomendação foi `LLM_ADAPTER=gemini` (chave grátis) para o scribe funcionar de verdade no beta. Anthropic está sem crédito; DeepSeek adiado (jurisdição, espera o advogado). *Confirmar qual ficou ativo no deploy.*
- **ICP:** mock — documentos saem com tarja "SEM VALIDADE".
- **Jurídico:** `NEXT_PUBLIC_TERMS_DRAFT=1` — banner "versão preliminar" na privacidade/termos.
- **Google OAuth:** consent screen precisa de test users (JV, Dudu) ou app publicado.

---

## 2. O que eles foram testar

Roteiro em `docs/ROTEIRO-TESTE-DUDU-JV.md`. Resumo:

- **Roteiro comum (os dois):** criar conta → onboarding → escolher plano e pagar (cartão de teste `4242…`) → cadastrar paciente → criar encontro dos 4 tipos → preencher/aprovar prontuário → trava dos 30 min e adendo → anamnese → gerar documento → financeiro (gráfico, filtro, lançamento) → estoque (insumo, baixa) → compartilhar → cancelar encontro → trocar/cancelar plano → exportar dados.
- **Foco do Dudu (jurídico):** termo de consentimento de gravação, `/privacidade` e `/termos`, documentos e a tarja de validade, texto de retenção no cancelamento, disclaimer de receita comum, linguagem.
- **Foco do JV (técnico):** papéis (recepção vs médico — o que cada um vê), equipe, edge cases de pagamento, mobile, integrações, erros crus.

Avisos que demos (para não reportarem como bug): cartão de teste, IA possivelmente em placeholder, tarja "sem validade", banner de rascunho, foco no desktop.

---

## 3. Feedback já recebido e diagnosticado (durante o beta)

Dois itens já apareceram nesta conversa, com causa raiz confirmada:

### 3.1 — JV: fundador vira "gestão" e não consegue virar gestão + profissional de saúde
- **Causa (confirmada):** bug de lógica no popover da equipe (`team-client.tsx`, `MemberActions`). A linha do próprio usuário só oferece "Editar meu perfil", nunca "Trocar papel", por uma premissa errada de que toda troca do próprio papel é auto-rebaixamento. O **servidor permite** `ADMIN → ADMIN,MEDICO` (`team.ts:300`) — só bloqueia remover a própria gestão. É a UI que esconde a opção.
- **Correção:** oferecer "Trocar papel" na própria linha com o toggle de gestão travado ligado. Prompt de correção já escrito.
- **Status:** ⏳ pendente de implementação.

### 3.2 — E-mail de verificação não chega
- **Causa (confirmada):** o endpoint respondeu 200 sem chamar o Resend (log da Vercel: "No outgoing requests"). O código só faz isso quando `RESEND_API_KEY` está falsy no runtime (`email.ts:40`). O e-mail passa por `sendEmail` (`auth.ts:89`), então é env, não código: **`RESEND_API_KEY` provavelmente com escopo Preview e não Production, ou o deploy não foi refeito após adicionar.**
- **Correção:** marcar Production no env + redeploy. Todos os e-mails do web (reset, convite) compartilham o mesmo caminho — se um falha, todos falham.
- **Status:** ⏳ pendente de confirmação sua.

---

## 4. O resto do feedback — a ser triado (COLE AQUI)

Você disse que o Dudu e o JV já trouxeram as respostas, mas o conteúdo não veio ainda. **Cole o feedback bruto dos dois** (mensagens, lista, o que for) que eu triо cada item assim:

| # | Quem | Área | O que relataram | Classificação | Severidade | Correção | Status |
|---|---|---|---|---|---|---|---|
| — | — | auth/billing/clínico/financeiro/UI/legal | (o relato) | bug de código / lacuna de spec / expectativa desalinhada | P0/P1/P2 | (o que fazer) | ⏳ |

A classificação segue o padrão da skill `corrigir-bugs`: cada achado vira **bug de código**, **lacuna de spec** ou **expectativa desalinhada** — porque nem todo "não funciona" é bug; às vezes é o produto fazendo o certo e o testador esperando outra coisa (foi o caso do NEXT_REDIRECT lá na Onda 2).

---

## 5. Como transformar o feedback em correção

1. Você cola o feedback bruto → eu triо na tabela da seção 4, separando o que é bug real do que é decisão de produto ou expectativa.
2. Os bugs viram prompts para o Claude Code (ou entram numa leva única, na ordem de severidade), usando a skill `corrigir-bugs`: correção **com teste de regressão** e registro em `docs/BUGS.md` vinculado ao achado.
3. Os itens de **produto/decisão** (ex.: "queria que o financeiro mostrasse X") viram entrada de backlog, não correção — decisão sua.
4. Os itens **jurídicos** do Dudu que não forem bug entram no fluxo com o advogado, não no código.

---

## 6. Enquanto isso, dois itens já podem andar

Os dois da seção 3 não dependem do resto do feedback e são baratos:
- **3.2 (e-mail)** é **bloqueador do beta** — sem verificação de e-mail, ninguém novo entra. Resolve primeiro (é só env + redeploy).
- **3.1 (papel do JV)** destrava o próprio JV para testar como médico. Segundo.

Me manda o feedback completo do Dudu e do JV que eu monto a fila inteira.
