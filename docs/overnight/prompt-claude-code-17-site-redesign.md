# Épico 17 — Redesign completo do site institucional

> Branch: `feat/site-redesign` (base: `dev`)
> **Use as skills `conserta-design-ruim`, `anima-ai`, `3d-wow` e `copywriting-persuasivo`.** Cada uma cobre uma dimensão deste épico; use todas.
> Alvo: `apps/site` (zymamed.com.br). O app (`apps/web`) **não é escopo** — é o Épico 16.

---

## Contexto

O `apps/site` de hoje nasceu no Épico 10 sob pressão de prazo: funciona, tem as páginas certas (Planos, Sobre, Contato, Privacidade, Termos, 404, sitemap, robots) e a cadeia de `?plano=` até o checkout está verificada de ponta a ponta. **Não quebre nada disso.** O que falta é tudo o que vende: presença visual, movimento, e texto que convença um médico a assinar.

Este é o único épico da fila que não bloqueia nada — é o que dá para fazer com capricho.

---

## Bloco 1 — a referência visual: `zyma-lista`

Existe uma landing anterior em `C:\Users\fabio\dev\zyma-lista`, que é **a referência de direção visual** deste redesign. Leia antes de desenhar qualquer coisa:

```
app/page.tsx · app/layout.tsx · app/globals.css
components/
  theme-provider.tsx · theme-toggle.tsx · motion-provider.tsx
  hero-backdrop.tsx · product-preview.tsx · reveal.tsx
  logo.tsx · section-heading.tsx · nav.tsx
  sections/  hero · trust · features · why-zyma · how-it-works
             manifesto · faq · waitlist · footer
```

O que extrair de lá: a estrutura narrativa das seções, o tratamento do hero com backdrop, o `product-preview`, a mecânica de `reveal`/`motion-provider`, e o sistema de tema claro/escuro (`theme-provider` + `theme-toggle`).

O que **não** copiar cru: o `zyma-lista` é um projeto separado com seus próprios componentes de UI. O site novo tem que consumir `@repo/ui` e os tokens do monorepo — não duplique um segundo design system. Onde o `zyma-lista` tiver algo que o `@repo/ui` não tem e que valha a pena, **promova para `@repo/ui`** em vez de criar um paralelo.

Reporte no relatório o que você trouxe, o que adaptou e o que descartou, com o motivo.

---

## Bloco 2 — tema claro e escuro

Requisito, não opcional. Hoje o site não tem alternância. Traga o padrão do `zyma-lista` (`theme-provider.tsx` + `theme-toggle.tsx`), alinhado aos tokens de `packages/ui/src/styles/theme.css`.

Cuidados que já morderam o app e vão morder aqui:
- Zero hex hardcoded fora do arquivo de tokens.
- Contraste ≥4,5:1 em texto e ≥3:1 em elemento gráfico, **nos dois temas** (a skill `conserta-design-ruim` tem script de contraste — rode e cole a saída no relatório).
- Imagens OG e o logo do Google são exceção técnica documentada (renderizador externo não lê CSS var) — mantenha hex ali e registre.
- Sem flash de tema errado no primeiro paint.

---

## Bloco 3 — movimento e 3D

**Use `anima-ai` para o movimento e `3d-wow` para a camada interativa.**

Princípios que valem mais que o efeito:
- `prefers-reduced-motion` respeitado em tudo. Não é acessibilidade decorativa: parte do público é médico de 50+ anos abrindo no celular entre consultas.
- Animação a serviço da leitura — entrada de seção, transição de estado, foco de atenção. Nada que atrapalhe quem só quer ver o preço.
- Orçamento de performance explícito: meça LCP e CLS antes e depois, e cole no relatório. Se o 3D custar mais de ~150KB de JS na rota, ele fica atrás de lazy load e só entra no desktop.
- Fallback estático obrigatório: WebGL falha, celular antigo engasga. O site precisa vender igual sem uma linha de JS de animação.

Onde o 3D provavelmente paga: hero e a demonstração do produto. Onde ele quase nunca paga: página de planos e formulários — ali o usuário está decidindo, não admirando.

---

## Bloco 4 — copywriting

**Use `copywriting-persuasivo`.** Reescreva o texto de todas as páginas.

Contexto de produto que o texto precisa carregar (fonte: `docs/overnight/02-regras-de-negocio.md`):
- O que a Zyma faz: grava a consulta, transcreve e estrutura o prontuário com IA, e **o médico revisa e aprova sempre**. O ganho é tempo de digitação e olho no paciente em vez de na tela.
- Diferencial de privacidade real e pouco explorado hoje: **o áudio é descartado após o processamento**. Isso é minimização de dados de verdade e vira argumento forte com médico, que é um público desconfiado com razão.
- Planos: Solo R$ 149, Clínica R$ 449, Pro R$ 899 mensais; anual com 2 meses grátis. Trial de 14 dias com cartão.
- Público: consultório solo e clínica pequena no Brasil. Fala de consultório, não de software.

Regras de linguagem que já valem no repo: pt-BR, **zero travessão** em texto de UI (Épico 9), linguagem neutra de gênero (não presuma "o médico" nem "a secretária"), e nada de promessa que o produto não cumpre — o texto legal está sob revisão do advogado e não pode ser contradito pelo marketing.

**Não invente** número de clientes, depoimento, logo de cliente ou métrica de resultado. Se uma seção pedir prova social e ela não existir, proponha o formato e deixe o conteúdo marcado como pendente no relatório.

---

## Bloco 5 — o que não pode quebrar

Regressões a verificar explicitamente ao final:

- [ ] Cadeia `?plano=SOLO|CLINICA|PRO&intervalo=mensal|anual` do CTA de planos até `/ajustes/cobranca` com plano pré-selecionado (`parsePlanQuery`/`planQueryString` em `@repo/contracts/billing`)
- [ ] Preços vindos de `PLANS` (`@repo/contracts`), **nunca** hardcoded no site
- [ ] Rotas legais canônicas no site; texto vindo de `@repo/contracts/legal`
- [ ] Banner de rascunho enquanto `NEXT_PUBLIC_TERMS_DRAFT` estiver ligado (o jurídico ainda não voltou)
- [ ] `NEXT_PUBLIC_APP_URL` e `NEXT_PUBLIC_SITE_URL` respeitados; nenhum link absoluto hardcoded
- [ ] Canonical, sitemap, robots e OG preservados em todas as páginas
- [ ] 1 `<h1>` por página, título de aba por rota (template `%s | Zyma`)
- [ ] `privacidade@` e `contato@zymamed.com.br` no rodapé

---

## Verificação (DoD)

- [ ] Todas as páginas existentes redesenhadas, nenhuma perdida
- [ ] Tema claro e escuro completos, sem flash, contraste auditado nos dois (saída do script no relatório)
- [ ] `prefers-reduced-motion` respeitado; fallback sem JS verificado
- [ ] LCP e CLS medidos antes e depois, no mobile, com números no relatório
- [ ] Responsivo real de 320px a 1920px
- [ ] Copy reescrita, sem invenção de prova social
- [ ] Regressões do Bloco 5 verificadas uma a uma
- [ ] `pnpm lint`, `check-types`, `build` verdes pelo turbo
- [ ] Relatório em `docs/overnight/RELATORIO-SITE-REDESIGN.md`, com antes/depois e o que veio do `zyma-lista`

---

## Fora do escopo

`apps/web` inteiro. Se algo do redesign sugerir mudança no app (tokens novos, componente promovido para `@repo/ui`), **é permitido mexer em `@repo/ui`** — mas então verifique que o app não regrediu visualmente e diga isso no relatório.
