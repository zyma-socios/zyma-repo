# Registro de segurança — épico `apps/admin`

> Achados das auditorias de segurança por sprint (agente `security-auditor` +
> skill `verificar-seguranca`). Rastreia o que foi corrigido e o que fica como
> **condição de produção** (o Admin roda só local nesta fase — D4). Reler este
> arquivo antes de expor o Admin a qualquer domínio público.

## Sprint 2 — Autenticação do Admin (auditado 2026-07-25)

Veredito da auditoria: **nada 🔴 bloqueia o fechamento local (D4)**. Isolamento
D1 real, CSRF/origin ativos, anti-enumeração e session-fixation OK.

| # | Sev | Achado | Status |
|---|-----|--------|--------|
| **F1** | 🟡→🔴 prod | Provisionamento não-atômico deixava conta **sem 2FA** se `enableTwoFactor` falhasse, e a trava de duplicidade impedia reconsertar. Além disso **nada no servidor reexige `twoFactorEnabled`** na sessão — uma conta sem 2FA logaria com senha só. | **Parcial.** Rollback no script `create-admin-user.mjs` **APLICADO** (Sprint 2). **Gate faltando** → ver "Condição para Sprint 3". |
| **F2** | 🟡→🔴 prod | `ADMIN_BETTER_AUTH_SECRET` só validado `min(1)`; better-auth 1.6.20 tem `DEFAULT_SECRET = "better-auth-secret-12345678901234567890"` de fallback silencioso; placeholder de 47 chars passava. | **CORRIGIDO** (Sprint 2): `env.ts` exige `min(32)` + rejeita o placeholder do `.env.example` e o DEFAULT_SECRET. |
| **F3** | 🟡→🔴 prod | Sem headers de segurança no `next.config.ts` — form de senha+TOTP embutível em iframe (clickjacking), sem HSTS/nosniff. `apps/web` tem a mesma lacuna. | **DIFERIDO** → condição de produção. Correção pronta no relatório da auditoria (`headers()` com `X-Frame-Options: DENY`, `CSP frame-ancestors 'none'`, `nosniff`, HSTS em prod). |
| **F4** | 🔵 | `/two-factor/disable` exposto pelo catch-all: Admin autenticado (ou sessão sequestrada + senha) remove o próprio 2FA. | **DIFERIDO** — coberto pelo gate do F1 (reexigir 2FA) no Sprint 3; considerar não expor `disable`. |
| **F5** | 🔵 | `minPasswordLength` não setado (default 8 do better-auth); os 12 chars só valiam no script, não em `/change-password` etc. | **CORRIGIDO** (Sprint 2): `admin-auth.ts` com `minPasswordLength: 12`, `maxPasswordLength: 128`. |
| **F6** | 🔵→🟡 se multi-instância | Lockout em memória, por IP+path, não por-conta: zera no restart, dilui atacante multi-IP, pode travar Admins atrás de NAT. | **DIFERIDO** → produção: `rateLimit.storage: "database"` + regra apertando `/two-factor/verify-totp`. |

### Condição para o Sprint 3 (gate de acesso)
`requireAdminContext()` **deve** rejeitar sessão cujo usuário não tenha
`twoFactorEnabled === true` — senão o caminho "conta sem 2FA" (F1/F4) vira
bypass real do segundo fator. Registrar como critério de DoD do Sprint 3.

### Condições para produção (antes de expor o Admin — reler antes de D4→deploy)
- **F1-gate** (acima) aplicado.
- **F3** — headers de segurança no `apps/admin` (e idealmente no `apps/web`).
- **F6** — rate limit em store compartilhado/persistente.
- Revisar endpoints do catch-all do better-auth que ficam abertos por padrão
  e não são usados pelo Admin (`/two-factor/disable`, listagem de sessões etc.).
