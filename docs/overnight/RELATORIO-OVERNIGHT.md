# Relatório da sessão overnight — 20/07/2026 ☀️

> **ADENDO (manhã de 20/07)**: todas as decisões foram batidas pelo Zyma e os docs atualizados (rev. 2): 3 planos ✅ · trial com cartão ✅ · secretária lança pagamento ✅ · ICP adiado (mock-first) · **RBAC com perfis de onboarding** (consultório vs clínica → papéis automáticos, novo §3.0 das regras) · **landing em `apps/site`** (prompt 3 reescrito; nada muda no apps/web) · documento jurídico recebido, transcrito em `docs/legal/` e validado em `03-validacao-juridica.md` (5 lacunas, checklist p/ Dudu) · novo `prompt-claude-code-7-legal-consent.md` (aceite com evidência + /privacidade real). Status das decisões: `02-regras-de-negocio.md` §7. O texto abaixo é o relatório original da madrugada.

Bom dia. Resumo do que foi produzido esta noite e o que precisa de você.

## O que foi feito

1. **Auditoria completa do codebase** (3 varreduras paralelas de código) → `01-estado-atual.md`. Inclui 8 furos de RBAC/segurança com arquivo:linha, estado exato do billing, pontos de integração para a assinatura ICP e o padrão de código do repo.
2. **Pesquisa técnica BRy/Bird ID** (docs oficiais, endpoints reais, DOC-ICP-17, base legal CFM/Anvisa) e **pesquisa de pricing** (8 concorrentes BR + scribes IA + práticas Stripe) → destiladas em `02-regras-de-negocio.md`.
3. **Regras de negócio consolidadas** → `02-regras-de-negocio.md` (planos, assinatura ICP, matriz RBAC oficial, documentos, financeiro, landing).
4. **6 prompts prontos para o Claude Code** (convenção `prompt-claude-code-*` que o repo já usa), com ordem de execução, DoD e roteiro de verificação cada.
5. **Verificação por subagente**: 72 afirmações dos docs conferidas contra o código real — 0 erros.

**Nenhum código do app foi alterado.** Só a pasta `docs/overnight/` foi criada (9 arquivos).

## Achados mais importantes da auditoria

- O produto está mais pronto do que parece: scribe, agenda, pacientes, billing per-seat e compartilhamento LGPD funcionam. Os gaps reais: **não existe landing**, **não existe UI de equipe/convites** (a rota do e-mail de convite está morta → impossível ter 2+ pessoas numa clínica → seats inertes), página Documentos é stub, assinatura ICP é 0% (só o port), e há furos de RBAC pontuais (SECRETARIA descarta consulta; download de documento sem papel; APIs pagas sem gate de assinatura).
- ⚠️ **P0 de 13/07** (rotação do `neondb_owner` + role `zyma_app`): status desconhecido. Se não foi feito, o isolamento entre clínicas está desligado na prática. Confirmar antes de tudo.
- Textos jurídicos continuam placeholder ("PENDENTE — Dudu") — segue bloqueador de go-live.

## As 5 decisões que só você pode tomar (defaults prontos em `02-regras-de-negocio.md` §7)

1. **3 planos (Solo 149 / Clínica 449 / Pro 899) vs manter R$ 249/seat** — default: 3 planos.
2. **Trial com ou sem cartão** — default: com cartão (decisão travada de 13/07).
3. ADMIN não-médico lê conteúdo clínico? — default: não.
4. SECRETARIA lança pagamentos no financeiro? — default: sim.
5. Contratação BRy (comercial@bry.com.br) + conta dev homolog — ação sua, o código roda com mock até lá.

## Como começar (ordem em `00-LEIA-PRIMEIRO.md`)

```
1º feat/rbac-equipe → 2º feat/billing-planos → 3º feat/landing
                    → 4º feat/documentos-qa → 6º feat/financeiro (opcional)
5º feat/assinatura-icp (paralelo a 2–3, mock-first)
```

Cada prompt: `claude` na raiz → "Leia e execute docs/overnight/prompt-claude-code-1-rbac-equipe.md". Merge só com lint/types/build verdes e o roteiro de verificação do prompt executado.
