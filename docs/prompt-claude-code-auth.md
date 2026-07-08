# Prompt Claude Code — Implementar Auth & Onboarding (Zyma)

> Rode no Claude Code, **na raiz do repo do app** (onde já estão o monorepo, Neon/Prisma, Better Auth e a fundação). Referências neste repo: `design-system-app.md` (design system) e `handoff-auth.md` (spec das telas). Use a skill **ui-ux-pro-max** para polimento e checklist de qualidade.

## Objetivo
Implementar a área de autenticação/onboarding: **Login, Criar conta, Recuperar senha, Verifique seu e-mail, Redefinir senha, Criar clínica (onboarding)** — com **split-screen no desktop** e **card centralizado no mobile**, temas **claro/escuro**, e acessibilidade AA. Fiel ao `handoff-auth.md`.

## Definition of Done (todos precisam passar)
- [ ] `npm run dev` sem erro/hydration warning; `npm run build` limpo.
- [ ] As 6 telas implementadas conforme `handoff-auth.md`.
- [ ] Layout split-screen ≥1024px; card centralizado <1024px; testado em 375/768/1024/1440.
- [ ] Tema claro e escuro (next-themes) — input branco (claro)/transparente (escuro) com borda verde; nenhum texto invisível.
- [ ] Validação com Zod + react-hook-form; erros por campo com `aria-describedby` e `aria-invalid`.
- [ ] Fluxos Better Auth funcionando: signup → onboarding (cria organização/clínica, role admin) → app; login; forgot → e-mail → reset → login.
- [ ] Guard: logado sem organização → força `/onboarding`; logado com organização → app; `/login` e `/signup` redirecionam se já logado.
- [ ] Acessibilidade: alvos ≥44px, foco visível, labels ligadas, toggle de senha com `aria-label`, autocomplete correto, ordem de foco lógica, `prefers-reduced-motion`.
- [ ] Sem valores de cor hardcoded — só tokens/CSS vars do design system.

## Passo 0 — Tokens e componentes
1. Garanta os tokens do `design-system-app.md` (§1.1 papéis + §7 tokens por tema) no `globals.css` via `@theme` do Tailwind v4, com `.dark`. Botão/input/badge seguindo a tabela "Tokens por tema".
2. Instale os componentes shadcn necessários e re-tematize pelas vars (não hardcode):
   `npx shadcn@latest add card input label button checkbox alert form sonner`
3. Confirme `next-themes` com toggle (respeita `prefers-color-scheme`, persiste). Fonte **Inter** via `next/font/google`. Ícones **lucide-react**.
4. Confirme que o **plugin organization** do Better Auth está habilitado (server + client) e que `authClient` expõe `signIn/signUp/forgetPassword/resetPassword/organization`.

## Passo 1 — Layout de auth (split-screen)
- `app/(auth)/layout.tsx`: grid 2 colunas ≥1024px.
  - **Esquerda (brand, `aria-hidden`):** fundo `--primary` (claro)/`--surface` (escuro) + SVG de rede molecular sutil (reaproveite o grafismo da landing); logo (enzima) no topo; headline "Menos tela, mais paciente."; 1 linha de apoio; selos "LGPD" e "O médico é o autor".
  - **Direita:** `<main>` com o card (`max-w-[400px]`, centralizado vertical).
- <1024px: renderiza só a coluna direita; grafismo vira detalhe leve no fundo.
- `app/(onboarding)/onboarding/` pode reusar o mesmo layout (sem link "criar conta").

## Passo 2 — Telas (seguir §"Telas, campos e validação" do handoff)
Para cada uma: `react-hook-form` + `zodResolver`, `Label`+`Input` (44px), helper/erro, `Button` full-width com estado loading, links de navegação. Schemas Zod em `packages/contracts`, reusados aqui.

1. **/login** — email, password (+toggle), "manter conectado" (opcional). `authClient.signIn.email`. Erro → `Alert` "E-mail ou senha incorretos.". Links: forgot, signup.
2. **/signup** — name, email, password (helper fixo "Mínimo 8 caracteres"). `authClient.signUp.email` → redirect `/onboarding`.
3. **/forgot-password** — email. `authClient.forgetPassword({ email, redirectTo:'/reset-password' })` → estado **Verifique seu e-mail** (mostrar sempre; reenviar com cooldown 30s; não vazar existência do e-mail).
4. **/reset-password?token=** — password + confirm (refine "não coincidem"). `authClient.resetPassword({ newPassword, token })` → `/login` + toast "Senha alterada.". Token inválido/expirado → tela "Link expirado" + reenviar.
5. **/onboarding** — só logado sem organização: name da clínica + specialty (opcional). Header "Passo 2 de 2 · sua clínica". `authClient.organization.create(...)` → `setActive` → membership `admin` → redirect `/`.

## Passo 3 — Guard de rota
- Middleware/checagem de sessão: não logado → `/login` (exceto rotas de auth públicas). Logado sem organização → `/onboarding`. Logado com organização acessando `/login`|`/signup` → app.

## Passo 4 — Estados, motion e a11y
- Estados de todo controle: default/hover/focus/disabled/loading/error (ver DS). Botão loading sem "pulo" de largura; evita duplo submit.
- Motion (lib `motion/react`): card entra com fade+translate-y 8px/250ms; press scale .98; grafismo com pulso 4s. `prefers-reduced-motion` desliga.
- A11y (do handoff): 44px, autocomplete (`email`/`current-password`/`new-password`/`name`), `aria-invalid`+`aria-describedby`, toggle `type=button` com `aria-label`, `<h1>` por tela, brand panel decorativo `aria-hidden`.

## Passo 5 — Verificação
- Rode `npm run build`; navegue os 4 breakpoints e os 2 temas.
- Teste os fluxos: criar conta → onboarding → app; login/logout; esqueci senha → (link no e-mail/logs em dev) → redefinir → login.
- Navegação só por teclado (Tab/Enter/Esc); confira foco visível e contraste.
- Rode o checklist de pré-entrega da ui-ux-pro-max e corrija anti-padrões.

## Estrutura sugerida
```
apps/web/app/(auth)/layout.tsx
apps/web/app/(auth)/login/page.tsx
apps/web/app/(auth)/signup/page.tsx
apps/web/app/(auth)/forgot-password/page.tsx
apps/web/app/(auth)/reset-password/page.tsx
apps/web/app/(onboarding)/onboarding/page.tsx
packages/ui/…            (campos/form reutilizáveis já tematizados)
packages/contracts/auth.ts (schemas Zod)
```

Comece pelo Passo 0, mostre um plano curto, implemente tela por tela na ordem acima e rode a verificação ao final. Peça-me só se algo do Better Auth (nomes de métodos/plugins) divergir do configurado no repo.
