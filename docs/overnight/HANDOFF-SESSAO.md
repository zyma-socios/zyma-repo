# Handoff para a próxima sessão (antes dos Épicos 19 e 20)

Escrito em 21/07/2026, ao fim da sessão que executou os Épicos 13 a 18.
Leia isto **antes** de começar: são as coisas que custaram tempo ou que, se
ignoradas, fazem você desfazer decisão já tomada.

---

## 1. Estado do repositório

- Branch atual: `feat/financeiro-erp`. **`dev` e `main` apontam para o mesmo commit** (`7926833`). Tudo dos Épicos 13 a 18 está mergeado.
- O fluxo usado a cada épico: branch própria → commit → fast-forward de `dev` e depois de `main` via `git update-ref` (o checkout costuma falhar por causa da WIP abaixo).
- **Nada foi enviado para o `origin`.** O remote está ~45 commits atrás. Só empurre se o Fabio pedir.

### WIP do usuário na working tree: NÃO COMMITE

Estes arquivos são do Fabio (teste do Stripe) e estão modificados/não rastreados de propósito:

```
 M .env.example              (só o hunk do comentário do STRIPE_SECRET_KEY)
 M scripts/stripe-setup.mjs
 M apps/site/next-env.d.ts   (gerado)
?? docs/mensagens-dudu-jv.md
?? docs/overnight/ROTEIRO-TESTE-STRIPE.md
```

Sempre faça `git add` **explícito por arquivo**. Nunca `git add -A` na raiz. Se precisar mexer no `.env.example`, stage só o seu hunk (`git apply --cached` com um patch).

---

## 2. Armadilhas do ambiente (é aqui que se perde tempo)

**O browser pane não pinta.** `document.visibilityState === "hidden"` e `performance.getEntriesByType('paint')` volta **vazio**. Consequências: screenshots estouram timeout, LCP/CLS/FCP são immensuráveis, `IntersectionObserver` não dispara. O DOM monta normalmente, então dá para validar estrutura. **Verifique por `curl` ou `fetch` no HTML servido**, não por olho. Se um DoD pedir métrica de paint, diga que não deu para medir em vez de inventar número.

**Prisma engine lock.** Qualquer `next dev` rodando trava o `db:generate` no Windows (EPERM no rename da .dll), e aí `pnpm check-types`, `test` e `build` falham pelo turbo. **Pare todo preview antes da verificação completa.** Se `db:generate` falhar, é quase sempre isso, não código.

**Commits multi-linha.** Use a ferramenta Bash com heredoc: `git commit -F - <<'MSG' ... MSG`. O `git commit -m` com aspas quebra no PowerShell 5.1.

**Nunca faça replace de texto por PowerShell em arquivo UTF-8** (vira mojibake). Use a ferramenta Edit, ou Node com `fs`.

**Contas para QA** (senha `SenhaForte123`):
- `secretaria-qa@zyma.dev` — SECRETARIA, org `dq9eVGhBh3SsvjaXpHr9wuH4G4274YB5`, **com Subscription ACTIVE**. É a que funciona.
- `qa-overnight@zyma.dev` **não existe mais** (dá 401).
- Conta real do dono: `fabioyan2@gmail.com`, org `fkQEYTdU7AxPZttb3YrOFNaWpiaCOCo3` ("Clínica Yan").
- **Não há conta ADMIN pura com senha conhecida** — por isso os gates de ADMIN foram provados por teste unitário, não por request.

**O gate de assinatura está LIGADO em dev** (`STRIPE_SECRET_KEY` no `.env.local`). Org sem Subscription ACTIVE redireciona **toda** rota `(app)` para `/ajustes/cobranca`. Se tudo redirecionar, é isso.

**Skills instaladas** em `~/.claude/skills/`: `conserta-design-ruim`, `anima-ai`, `3d-wow`, `copywriting-persuasivo`. As de plugin (`design:ux-copy` etc.) vêm sozinhas. Os prompts 19 e 20 pedem confirmação no **início** do relatório: confira antes de começar.

---

## 3. Decisões travadas (não contrarie sem falar com o Fabio)

**Matriz de permissões** (`packages/contracts/src/permissions.ts`) — decisões do usuário em 21/07:
- `prontuario` tem `read_metadata` **e** `read_content`. ADMIN puro só metadado: entra em `/consultas` (lista) e é **barrado** na sessão, na revisão, no rascunho da ficha e no SSE.
- ADMIN **não tem** `document`. Não baixa atestado nem receita.
- MEDICO **tem** `appointment:delete` (cancela a própria consulta).
- Cobertura entre médicos (plantão/férias) segue **bloqueada**: só o autor mexe no prontuário.

**Financeiro:** projeção é **calculada, nunca persistida**. Consulta marcada não é conta a receber; "A receber" significa "prestei e não recebi" e é a lista de cobrança. Não grave `FinanceTransaction` para consulta futura.

**Imposto** é percentual configurável com padrão **zero**. O produto nunca calcula tributo sozinho. E o resumo **nunca** se chama DRE, balanço ou contabilidade.

**Migrations** (`packages/db/`): `db push` acabou. Há 3 migrations baselinadas. **Nunca edite uma migration já aplicada** — quebra o checksum (eu fiz isso e tive que reverter). `PatientShareLink` é a única tabela com `tenantId` fora do RLS, de propósito.

**Design:** o app usa `text-h1/h2/h3`; o site usa `text-hero`/`text-section` (escalas **separadas** de propósito). Motion sai dos tokens `--dur-fast/base/slow`, `--ease-hero`, `--stagger` — nunca escolha duração por elemento. Botão `lg` = 44px (contradição do DS resolvida). Sem WebGL no site: profundidade é SVG em paralaxe + CSS 3D.

---

## 4. O que importa para os Épicos 19 e 20

### Épico 20, Bloco 1 — o menu de 3 pontos vazio **é regressão minha, e o prompt está certo**

Em `apps/web/components/ajustes/team-client.tsx`, o `DropdownMenuContent` tem só dois itens e **ambos** estão sob `{!self && ...}`. Na própria linha o menu abre vazio. Veio do Épico 14, Bloco 3: escondi "Trocar papel" para a própria pessoa (o servidor bloqueia auto-rebaixamento) e "Remover" já era escondido. Ninguém conferiu o caso em que sobram zero itens. A correção provavelmente é não renderizar o gatilho quando não há ação, ou dar uma ação de "Editar meu perfil" — que casa com o Bloco 2 do mesmo épico.

### Épico 20, Bloco 5 — pendências do financeiro que eu deixei

Do Épico 18 (ver `RELATORIO-FINANCEIRO-ERP.md`), o que **não** ficou pronto:
1. **Fluxo de cadastro de despesa recorrente** (o mais importante): o modelo suporta, a UI expõe mal. Sem ele o **ponto de equilíbrio fica zerado** para quem não cadastrou nada na mão, e ele é o indicador mais útil do épico.
2. Resumo mensal por categoria exportável.
3. `MetricCard` **não unificado** (pendência que vem do Épico 16): três tratamentos, e o do financeiro é `grid-cols-2 lg:grid-cols-5`, que deixa órfã entre 768 e 1024px. O Bloco 4 do Épico 20 (revisão mobile) esbarra nisso.
4. Migração v1→v2 e auditoria de dupla contagem **nas telas** (a da projeção está testada).
5. `/security-review` não rodado no diff do 18.

### Épico 19 — site

O site foi redesenhado no 17 e as skills aplicadas depois. Antes de mexer, leia `RELATORIO-SITE-REDESIGN.md` e `RELATORIO-SKILLS-16-17.md`: a estrutura da home, o contrato do `Reveal` (conteúdo nasce visível, o JS só *arma* a animação) e a decisão de não usar WebGL já estão explicados. **Não quebre** a cadeia `?plano=...&intervalo=...` até `/ajustes/cobranca`, nem os preços vindos de `PLANS`.

---

## 5. Onde está a documentação

Um relatório por épico em `docs/overnight/`:

| Épico | Relatório |
|---|---|
| 13 (QA da Onda 2) | `RELATORIO-ONDA-2-CORRECOES.md` |
| 14 (RBAC/segurança) | `RELATORIO-RBAC-SEGURANCA.md` |
| 15 (banco/superfícies) | `RELATORIO-BANCO-SUPERFICIES.md` |
| 16 (design do app) | `RELATORIO-DESIGN-APP.md` |
| 17 (site) | `RELATORIO-SITE-REDESIGN.md` |
| skills 16/17 | `RELATORIO-SKILLS-16-17.md` |
| 18 (financeiro gestão) | `RELATORIO-FINANCEIRO-ERP.md` |

Cada um tem uma seção do que **não** foi feito. Confie nela.

---

## 6. Pendências operacionais (do Fabio, não do código)

- **`api/dev-storage` esteve compilada em produção** até o Épico 15 (o guard era só runtime, e em produção ela sempre devolveu 404). A janela real era staging com `NODE_ENV != production`. **Falta o Fabio confirmar** se existiu staging com paciente real; se não, não há dever de notificação LGPD.
- Migração financeiro v1→v2 em produção com `--apply`: aberta.
- Teste do Stripe em test-mode com webhook: aberto (é a WIP dele).
- `provision-app-role.sql` provisiona `zyma_app`, mas criar o papel com senha continua sendo passo manual.
- Prova social do site: formato pronto no código, conteúdo pendente de cliente real com autorização.

---

## 7. Coisas que eu não consegui verificar

Diga isso de novo se o Fabio perguntar, porque atravessa vários épicos:

- **Nada foi visto em tela.** Todo o design dos Épicos 16, 17 e 18 foi validado por tipos, testes, lint, build, HTML servido e contraste calculado. A aparência depende do olho dele.
- **LCP e CLS nunca foram medidos** (pane não pinta).
- Os gates de **ADMIN puro** foram provados por teste unitário sobre o `can()`, não por request real (não há conta ADMIN com senha conhecida).
