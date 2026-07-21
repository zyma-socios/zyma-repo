# Épico 20 — App: mobile, perfil do usuário, menu vazio e paginação

> Branch: `feat/app-mobile-perfil` (base: `dev`)
> **Skills:** `conserta-design-ruim`, `design:ux-copy`, `anima-ai`. Confirme quais estão disponíveis e registre no início do relatório.
> Escopo: `apps/web`. O site é o Épico 19. O financeiro (Bloco 2 do Épico 18) segue como retomada própria.

Feedback do dono do produto revisando o app. O veredito geral foi "está muito bom" — **não redesenhe**. São quatro frentes específicas.

---

## Bloco 1 (P0) — o menu de 3 pontos vazio é regressão minha

Em `/ajustes/usuarios`, sendo ADMIN e MEDICO, clicar nos 3 pontos da **própria linha** abre um menu sem nenhuma opção.

Causa exata, `apps/web/components/ajustes/team-client.tsx:199-216`: os dois itens do menu são gatilhados por `!self`. "Remover da clínica" já era escondido para si; o Épico 14 mandou esconder também "Trocar papel" (para não oferecer ação que o servidor recusa). Com os dois escondidos, o `DropdownMenuContent` renderiza vazio — mas o gatilho continua lá.

Foi uma instrução minha incompleta: mandei esconder os itens e não disse o que fazer com o botão.

**Duas correções, faça as duas:**

1. **Nunca renderize gatilho sem ação.** Se não há item, o botão não existe. Vale como regra geral do app, não só aqui.
2. **A própria linha deveria ter ação útil.** É o lugar natural para "Editar meu perfil" (Bloco 2). Com isso o menu deixa de ser vazio por ter conteúdo legítimo, que é melhor que sumir.

Registre no relatório se encontrar o mesmo padrão (menu ou área de ações que pode ficar vazia) em outro lugar.

---

## Bloco 2 (P0) — não existe como editar o próprio cadastro

Hoje o usuário **não consegue alterar nome, e-mail nem senha**. Não há página de perfil ou conta em lugar nenhum do app: `/ajustes` tem Usuários, Cobrança e Financeiro, e só. A única edição de dado próprio que existe é o CRM (`apps/web/lib/actions/signature.ts:113`, `updateMyCrm`).

Crie a área de perfil. Requisitos:

- **Nome** — edição direta, reflete no avatar, na sidebar e na equipe.
- **CRM** — traga o `updateMyCrm` existente para cá, em vez de manter num canto do fluxo de assinatura.
- **Senha** — troca com senha atual exigida. Use o que o Better Auth já oferece; não implemente hash à mão.
- **E-mail** — aqui tem armadilha: e-mail é identidade de login e está ligado a verificação e a convites. Troca de e-mail **precisa** de reverificação, e o acesso não pode quebrar no meio. Se o Better Auth tiver fluxo pronto de change-email com verificação, use. Se não tiver, **implemente só o pedido de troca com verificação** e, se ficar arriscado, **pare e pergunte** em vez de improvisar.
- **Preferências**: tema (claro/escuro/sistema) — o `theme-toggle` já existe em `@repo/ui` desde o Épico 17, é só dar um lar permanente.
- Auditoria: mudança de e-mail e de senha entram no `AuditLog`.
- Segurança: todas as actions só podem alterar **o próprio** usuário — nunca aceitar `userId` do cliente. Vale a régua do Épico 14.

Coloque na navegação de forma achável: entrada no menu do avatar (canto inferior da sidebar) e também em `/ajustes`.

---

## Bloco 3 — paginação nas listas

Hoje as listas trazem tudo. Com uso real (centenas de consultas, documentos e lançamentos) isso fica lento e ilegível. Implemente paginação onde há crescimento sem teto:

| Lista | Arquivo |
|---|---|
| Consultas | `app/(app)/consultas/page.tsx` |
| Documentos | `components/documents/documents-list.tsx` |
| Financeiro — A receber, A pagar, ledger | `components/financeiro/ledger-list.tsx` |
| Pacientes | `components/pacientes/board.tsx` (kanban: avalie carregar por coluna) |
| Agenda | avalie — é por janela de data, pode já estar resolvido |

### Como fazer (decisões que quero explícitas)

- **Estado na URL** (`searchParams`), não em `useState`. Assim o botão voltar funciona, o link é compartilhável e o RSC revalida certo. Combine com os filtros que já existem.
- **Cursor ou offset:** para lista ordenada por data com muito volume, cursor é mais estável (não pula item quando algo é inserido durante a navegação). Offset é mais simples e permite "ir para a página 7". Escolha por lista e **justifique no relatório**.
- **Custo do `count`:** paginação clássica exige contar o total, e `count` sob RLS em tabela grande é caro. Confira índice para os filtros mais usados, ou adote "carregar mais" sem total.
- **Padrão único.** Um componente de paginação em `@repo/ui`, não um por página. Estados de teclado e `aria` corretos, alvo ≥44px.

### ⚠️ Armadilha que precisa ser tratada explicitamente

**A exportação CSV/XLSX do financeiro tem que exportar o conjunto filtrado inteiro, nunca só a página visível.** Esse é o bug clássico de quem adiciona paginação depois, e no financeiro ele é grave: o cliente exporta achando que levou o mês e levou 20 linhas. Teste isso.

Mesmo raciocínio para qualquer total, soma ou indicador na tela: agregado é sobre o filtro, não sobre a página.

### RBAC

Paginação não pode furar o filtro por papel. MEDICO com `read_own` continua vendo só o dele **em todas as páginas**, e o total precisa refletir isso. O Épico 14 corrigiu vazamento de agregado; não reintroduza pelo `count`.

---

## Bloco 4 — revisão mobile de todas as páginas

Mesmo problema de proporção que apareceu no site: tamanhos elevados demais e layout que não acomoda tela pequena. Revise **todas** as páginas do grupo `(app)` de 320px a 428px.

Pontos já mapeados na auditoria do Épico 16 que podem não ter sido totalmente resolvidos — confirme cada um:

- `/financeiro`: a toolbar era ~7 linhas antes de qualquer conteúdo. Confirme que a reestruturação resolveu de verdade no aparelho, não só na teoria.
- `/agenda`: `agenda-client.tsx` mistura o `PageHeader` (o h1) com 7 controles no mesmo container `flex-wrap justify-center` — abaixo de 400px o h1 fica centralizado e os controles empilham em 4 linhas.
- Repasses: tabela `min-w-[560px]` com scroll horizontal e sem variante de lista para mobile.
- Busca global: `hidden sm:block` — some abaixo de 640px sem substituto no `MobileTabBar`.
- Grids de métrica: confirme que o `MetricCard` foi unificado (era pendência do Épico 18) e que não sobra órfã entre 768 e 1024px.

Cheque também: escala tipográfica um degrau abaixo no mobile onde estiver grande demais (ajuste **o token**, não cada arquivo), zero scroll horizontal em qualquer página, e alvo de toque ≥44px em toda ação.

---

## Bloco 5 — bugs pendentes do financeiro

**5.1** `components/financeiro/finance-settings.tsx:120` mostra `toast.success("Categoria removida.")` sem condição — mas o servidor (`lib/actions/financeiro.ts:689-704`) **arquiva** em vez de excluir quando a categoria tem lançamentos, registrando `archivedInstead` no audit. O usuário lê "removida" e a categoria continua lá. Faça o toast refletir o que de fato aconteceu (a action precisa devolver essa informação).

**5.2** Inconsistência latente: o servidor bloqueia renomear categoria `system` (`financeiro.ts:648`), mas a UI nunca ofereceu renomear categoria nenhuma. Ou exponha renomear (respeitando a trava), ou remova a trava órfã. Decida e registre.

---

## Verificação (DoD)

- [ ] Skills disponíveis listadas no início do relatório
- [ ] Nenhum gatilho de menu renderiza sem ação disponível, no app inteiro
- [ ] Perfil: nome, CRM, senha e tema editáveis; e-mail com verificação ou pergunta registrada
- [ ] Actions de perfil alteram só o próprio usuário; nenhum `userId` aceito do cliente
- [ ] Paginação nas listas indicadas, estado na URL, padrão único em `@repo/ui`
- [ ] **Teste provando que a exportação leva o filtro inteiro, não a página**
- [ ] Teste provando que MEDICO com `read_own` continua isolado em todas as páginas e no total
- [ ] Zero scroll horizontal de 320px a 428px em todas as páginas do `(app)`
- [ ] Toast de categoria dizendo a verdade
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo
- [ ] `/security-review` no diff (mexe em conta de usuário e senha)
- [ ] Relatório em `docs/overnight/RELATORIO-APP-MOBILE-PERFIL.md`

---

## Fora do escopo

Site, IA, ICP, e o Bloco 2 do Épico 18 (despesa recorrente), que tem retomada própria. Se esbarrar, anote.

**Não redesenhe** o que foi aprovado. Ajuste proporção, resolva os buracos funcionais, e pare por aí.
