# Épico 26 — Metadata e SEO

> Branch: `feat/metadata-seo` (base: `dev`)
> **Skills:** `metadata-seo` (a sua), com `design:ux-copy` para os textos. Confirme quais estão disponíveis e registre no início do relatório. Se a `metadata-seo` não estiver instalada, siga pelas boas práticas abaixo e diga isso no relatório.
> **Rode por último**, depois das páginas novas existirem.

**Onde o SEO importa:** o site institucional (`apps/site`) é a superfície pública. O app (`apps/web`) é autenticado — para ele, "SEO" significa não vazar para índice e ter ícones/preview corretos.

O redesign do site (Épicos 17 e 19) já fez o básico: canonical, sitemap, robots, OG e template de título `%s | Zyma`. Este épico completa, audita e adiciona o que falta.

---

## Bloco 1 — auditar o que já existe

Antes de adicionar, confirme no `apps/site` que sobreviveu aos redesigns: 1 `<title>` único por página, meta description por página, canonical, OG e Twitter card, sitemap e robots atuais. Liste no relatório o estado de cada página. Corrija o que tiver regredido.

---

## Bloco 2 — dados estruturados (JSON-LD)

É o que falta e o que mais rende em busca. Adicione JSON-LD nas páginas do site:

- **Organization** / **SoftwareApplication** na home — nome, logo, descrição, categoria (software de saúde).
- **Product** com **Offer** na página de planos — os preços vindos de `PLANS` (`@repo/contracts`), **nunca** hardcoded, mesmo cuidado que o resto do site. Se o preço muda no contrato, o dado estruturado acompanha.
- **FAQPage** na FAQ — casa com a caixa de busca e rende rich snippet.
- **BreadcrumbList** onde houver trilha.

Valide o JSON-LD (formato correto, sem campo inventado). Não prometa em `schema.org` o que a tabela de planos não promete — o Épico 21 acabou de remover "API e multiunidade"; não deixe ressuscitar no dado estruturado.

---

## Bloco 3 — meta descriptions e social

- **Description por página**, escrita para clique, não para robô — use `design:ux-copy`. Sem duplicar a mesma description em todas as páginas.
- **Imagem OG por página** (ou ao menos home, planos, sobre), no tamanho certo, com o hex fixo que é exceção documentada (renderizador externo não lê CSS var — já registrado nos épicos anteriores).
- **Twitter/X card** coerente com o OG.
- Título e description respeitando limite de caractere (título ~60, description ~155) para não truncar no resultado.

---

## Bloco 4 — ícones, manifest e o app

- **Conjunto completo de favicon e app icon** (não só o `favicon.ico`): tamanhos para aba, iOS, Android, e o apple-touch-icon. Vale para os dois apps.
- **Web app manifest** com nome, cores de tema (dos tokens), ícones — para instalação e para o preview correto no celular.
- **App autenticado: garantir `noindex`.** `apps/web` (dashboard) **não pode** ser indexado — é área logada com PHI atrás. Confirme o robots e o meta `robots` das rotas do grupo `(app)`. Vazar rota de paciente para o Google seria péssimo. Teste isso explicitamente.
- **Domínio:** o site aponta para `zymamed.com.br` e o app para `dashboard.zymamed.com.br` via env. O domínio ainda não foi comprado — deixe tudo configurável por env (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_URL`) e registre no relatório o que precisa ser conferido quando o domínio existir (canonical absoluto, OG absoluto, sitemap com host real).

---

## Bloco 5 — sinais técnicos

- **Sitemap** cobrindo todas as páginas públicas, gerado, não escrito à mão (some com página nova sem manutenção).
- **robots.txt** apontando o sitemap e bloqueando o que não deve ser rastreado.
- **hreflang** só se houver mais de um idioma — hoje é só pt-BR, então declare `pt-BR` e não invente alternates.
- **Core Web Vitals:** o Épico 17 não conseguiu medir LCP/CLS (o browser pane não pinta). Não meça aqui por suposição — registre no relatório que a medição real fica para quando houver deploy com domínio, e liste o que já se sabe: o orçamento de JS não cresceu, motion é de compositor.

---

## Verificação (DoD)

- [ ] Skills disponíveis listadas no início do relatório
- [ ] Estado de metadata de cada página do site auditado; regressões corrigidas
- [ ] JSON-LD válido em home, planos e FAQ, com preço vindo de `PLANS`
- [ ] Description única e escrita para clique em cada página
- [ ] OG e Twitter card por página; ícones e manifest completos nos dois apps
- [ ] **App autenticado com `noindex` comprovado por teste** — nenhuma rota de `(app)` indexável
- [ ] Sitemap e robots gerados e coerentes
- [ ] Tudo por env; checklist do que conferir quando o domínio existir, no relatório
- [ ] Sem afirmação em dado estruturado que a tabela de planos não faça
- [ ] `pnpm lint`, `check-types`, `build` verdes pelo turbo
- [ ] Relatório em `docs/overnight/RELATORIO-METADATA-SEO.md`

---

## Fora do escopo

Conteúdo novo de marketing, blog, medição real de performance (sem domínio/deploy), IA, ICP. Se um ajuste de SEO exigir mudar copy aprovada, proponha e pergunte.
