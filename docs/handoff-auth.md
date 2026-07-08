# Handoff — Autenticação & Onboarding (Zyma)

> Para o Claude Code implementar. Stack: Next.js 16 (App Router) + TS + Tailwind v4 + shadcn/ui + **Better Auth** (organization = clínica; roles `medico`/`secretaria`/`admin`). Tokens: `design-system-app.md` (Clinical Emerald, light+dark). Ajustes de acessibilidade já embutidos.

## Overview
Fluxo de entrada do produto. Telas: **Login**, **Criar conta**, **Recuperar senha**, **Verifique seu e-mail**, **Redefinir senha**, **Criar clínica (onboarding)**. Persona inicial: médico recém-formado (mobile e desktop). Objetivo: baixo atrito no cadastro; onboarding cria o **tenant** (clínica) e define o usuário como `admin`.

## Layout
- **Desktop (≥1024px): split-screen.** Duas colunas 50/50 (ou 55/45).
  - **Esquerda (brand panel):** fundo `primary` (claro) / `surface` escuro com grafismo molecular sutil; logo no topo; headline "Menos tela, mais paciente."; 1 linha de apoio; 2–3 selos de confiança (LGPD, médico é o autor). Estático.
  - **Direita (form card):** área `bg`, card centralizado `max-width 400px`, vertical center.
- **Mobile (<1024px):** só a coluna do form; card ocupa a largura com `padding 24`, logo no topo, sem o brand panel (grafismo vira um detalhe sutil no fundo).
- Container do card: `padding 24`, `radius lg (16)`, `border border`, `background surface`, sombra sutil só no desktop.

## Design tokens usados
| Token | Papel | Uso |
|---|---|---|
| `--primary` | #006948 / dark #5ee0a4 | botão primário, links, foco |
| `--on-primary` | #fff / #00382a | texto do botão primário |
| `--bg` `--surface` | ver DS | fundo / card |
| `--text` `--text-2` `--muted` | ver DS | título / label / hint(#5b6b63) |
| `--border` | ver DS | divisórias |
| input border | #9cc7b3 / #3f6b57 | borda verde; fundo branco (claro) / transparente (escuro) |
| `--danger` | #ba1a1a / #ffb4ab | erro |
| radius | 8 (controle) / 16 (card) | — |
| type | Inter — h `1.125–1.25rem/700`, label `0.8125/600`, body `1rem/400`, hint `0.75/400` | — |

## Componentes (shadcn)
| Componente | Uso | Notas |
|---|---|---|
| `Card` | container do form | max-w 400 |
| `Form` (rhf + zod) | todos os formulários | erros por campo |
| `Label` + `Input` | campos | altura **44px**; borda verde; label sempre visível |
| `Button` | ação primária | full-width, 44px, variant primary; estado loading com spinner |
| `Button variant=ghost/link` | "esqueci senha", "criar conta", "voltar" | cor `primary` |
| `Checkbox` | "manter conectado" (login, opcional) | — |
| `Alert` | erro global (credenciais inválidas) | variant destructive |
| password toggle | botão dentro do input | `type=button`, `aria-label` "mostrar/ocultar senha", alvo 44px |

## Telas, campos e validação (Zod)

**Login** — `/login`
- Campos: `email`, `password` (+ toggle), checkbox "manter conectado" (opcional). CTA "Entrar". Links: "Esqueci minha senha" → `/forgot-password`; "Criar conta" → `/signup`.
- `z.object({ email: z.string().email(), password: z.string().min(1) })`
- Ação: `authClient.signIn.email`. Erro credencial → `Alert` "E-mail ou senha incorretos." (não dizer qual).

**Criar conta** — `/signup`
- Campos: `name` (min 2), `email`, `password` (min 8) + toggle. **Helper fixo** sob a senha: "Mínimo 8 caracteres." CTA "Criar conta". Link "Já tenho conta → Entrar".
- `z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(8, 'Mínimo 8 caracteres') })`
- Ação: `authClient.signUp.email` → em sucesso, redirect `/onboarding` (sem organização ainda).

**Recuperar senha** — `/forgot-password`
- Campo: `email`. CTA "Enviar link". Link "← Voltar ao login".
- Ação: `authClient.forgetPassword({ email, redirectTo: '/reset-password' })` → navega para **Verifique seu e-mail** (mostrar sempre, mesmo se e-mail não existir — não vazar existência).

**Verifique seu e-mail** — estado pós-envio
- Ícone `mail`, título "Verifique seu e-mail", texto "Enviamos um link para {email}." Botões: "Reenviar" (cooldown 30s) e "← Voltar ao login".

**Redefinir senha** — `/reset-password?token=…`
- Campos: `password` (min 8) + `confirm`. CTA "Redefinir senha".
- `z.object({ password: z.string().min(8), confirm: z.string() }).refine(d => d.password===d.confirm, { path:['confirm'], message:'As senhas não coincidem' })`
- Ação: `authClient.resetPassword({ newPassword, token })` → sucesso → `/login` com toast "Senha alterada."

**Criar clínica (onboarding)** — `/onboarding`
- Só acessível logado **sem** organização. Campos: `name` (nome da clínica, min 2), `specialty` (opcional). Cabeçalho "Passo 2 de 2 · sua clínica". CTA "Criar clínica e entrar".
- `z.object({ name: z.string().min(2), specialty: z.string().optional() })`
- Ação: `authClient.organization.create({ name, ... })` → `setActive` → cria membership `admin` → redirect `/` (dashboard).

## Guard de rota (Better Auth)
- Não logado → `/login` (exceto rotas públicas de auth).
- Logado **sem** organização → forçar `/onboarding`.
- Logado **com** organização → app. `/login` e `/signup` redirecionam pro app se já logado.

## Estados e interações
| Elemento | Estado | Comportamento |
|---|---|---|
| Botão primário | hover | escurece (#004f35) / clareia (#7fe9b8) |
| Botão primário | loading | spinner + `disabled`; largura estável (sem "pulo") |
| Input | focus | borda `primary` + anel 3px 15–18% |
| Input | error | borda `danger` + mensagem sob o campo (ícone + texto) |
| Password toggle | click | alterna `type` password/text + ícone eye/eye-off |
| Form | submit inválido | foca o primeiro campo com erro |
| Reenviar link | após clique | desabilita com contagem "Reenviar em 30s" |

## Responsivo
| Breakpoint | Mudança |
|---|---|
| ≥1024px | split-screen (brand à esquerda, card à direita) |
| 768–1024px | brand panel some; card centralizado, fundo com grafismo sutil |
| <768px | card full-width, `padding 24`; logo no topo; tipografia do título 1.125rem |

## Edge cases
- **E-mail já cadastrado (signup):** erro no campo "Este e-mail já tem conta. Entrar?" com link.
- **Token de reset inválido/expirado:** tela com "Link expirado" + CTA reenviar.
- **Nome de clínica longo:** truncar no header do app depois; aqui aceitar até ~80 chars.
- **Conexão lenta:** botões em loading; desabilitar reenvio; sem duplo submit (idempotente no client).
- **Sem organização + tenta acessar app:** redireciona pro onboarding.
- **i18n:** textos PT-BR; deixar strings centralizadas para futura tradução.

## Animação / motion
| Elemento | Trigger | Animação | Duração | Easing |
|---|---|---|---|---|
| Card | load | fade + translate-y 8px | 250ms | ease-out |
| Troca de tela (login↔signup) | navegação | fade | 150ms | ease-out |
| Botão | press | scale .98 | 120ms | ease-out |
| Grafismo molecular | idle | nós com leve pulso de opacidade | 4s loop | ease-in-out |
| Reduced motion | prefers-reduced-motion | desliga translate/pulso | — | — |

## Acessibilidade (baked in)
- **Alvos ≥44px:** inputs, botões e o toggle de senha.
- **Contraste:** hints em `#5b6b63` (≈4.7:1); nunca informação só no placeholder. `primary` on branco ≈5.9:1 ✅.
- **Labels visíveis** sempre; `htmlFor`/`id` ligados. Erros com `aria-describedby` apontando o texto do erro; `aria-invalid` no campo.
- **Toggle de senha:** `<button type="button" aria-label="Mostrar senha">` (alterna para "Ocultar senha").
- **Ordem de foco:** logo(skip) → campos na ordem visual → links → CTA. `Enter` submete.
- **Landmarks:** `<main>` com `<h1>` por tela (ex.: "Entrar"). Brand panel é `aria-hidden` (decorativo).
- **Foco visível** em tudo (anel `primary`).
- **Autocomplete:** `email`, `current-password` (login), `new-password` (signup/reset), `name`.

## Copy (PT-BR)
- Títulos: "Entrar" · "Criar sua conta" · "Recuperar acesso" · "Verifique seu e-mail" · "Redefinir senha" · "Crie sua clínica".
- Erros: "E-mail ou senha incorretos." · "Informe um e-mail válido." · "Mínimo 8 caracteres." · "As senhas não coincidem." · "Link expirado."
- CTAs: "Entrar" · "Criar conta" · "Enviar link" · "Redefinir senha" · "Criar clínica e entrar".

## Implementação sugerida
`apps/web/app/(auth)/{login,signup,forgot-password,reset-password}/page.tsx` + `app/(onboarding)/onboarding/page.tsx`. Layout `(auth)/layout.tsx` com o split-screen. Componentes de form em `packages/ui` reusando os tokens. Zod schemas compartilhados em `packages/contracts`.
