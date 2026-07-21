# Relatório - Redesign do site institucional (Épico 17)

Data: 2026-07-21 · Branch: `feat/site-redesign` (base: `dev`)

Verificação pelo turbo: `lint` 6/6, `check-types` 7/7, `test` 4/4, `build` 3/3.

## Skills

O prompt pedia quatro. **Só a `conserta-design-ruim` está instalada** em `~/.claude/skills/`; `anima-ai`, `3d-wow` e `copywriting-persuasivo` não existem nesta máquina. Apliquei a que tenho (contraste, espaçamento, mobile, branding) e os princípios escritos no próprio prompt para as outras três. Onde isso muda o resultado está dito abaixo, sem disfarce.

---

## Bloco 1 — O que veio do `zyma-lista`

| | Item | Motivo |
|---|---|---|
| **Trazido** | `hero-backdrop.tsx` | SVG inline + véu radial, ~2 kB, zero JS, tudo em `currentColor`. É a coisa mais barata da referência. Só renomeei `--line` para `--border`. |
| **Trazido** | `section-heading.tsx` (eyebrow + h2 + sub) | Elimina a inconsistência em que cada `<h2>` reinventava o tamanho na mão. |
| **Trazido** | Espinha narrativa: Manifesto e Por que a Zyma | Eram os dois blocos que faltavam, e são justamente o emocional e o competitivo. |
| **Adaptado** | `product-preview.tsx` | A ideia (mock do prontuário se preenchendo) é o principal diferencial visual do hero. Mas os ~250 linhas de `@keyframes pv-*` da referência são superfície demais: ficaram **3 animações** (ponto de gravação, onda, pulso do botão), isoladas em `app/product-preview.css`, não no globals. |
| **Adaptado** | Tokens | Renomeados na cópia (`--line`→`--border`, `--primary-dark`→`--primary-hover`, `--secondary-container`→`--sec-container`) para não perpetuar dois vocabulários. |
| **Descartado** | Dependência `motion` (Framer) + `LazyMotion` + `MotionProvider` | Era a única dependência real da referência. O `Reveal` virou `IntersectionObserver` nativo de ~25 linhas, com o mesmo efeito visual. **Zero KB adicionados.** |
| **Descartado** | `components/ui/*` da referência (button, input, select...) | Duplicata do `@repo/ui`. Um segundo design system era exatamente o que o prompt proibia. |
| **Descartado** | `cva` + `clsx` + `tailwind-merge` como deps novas | `@repo/ui/cn` já resolve. |
| **Descartado** | `--accent` (#914441) | Não existe no DS do destino; onde a referência usava, foi `--danger`/`--mint`. |
| **Descartado** | Seções de waitlist e roadmap | O produto já vende; lista de espera não faz sentido. |

**Promovido para `@repo/ui`** (em vez de duplicado): `ThemeProvider` e `ThemeToggle`, agora em `packages/ui/src/theme.tsx`. O `apps/web` virou re-export, então nenhum import do app mudou. Tokens novos no `theme.css`: `--text-hero`, `--text-section`, `--shadow-soft`, `--shadow-lift`, `--surface-warning`.

**Regressão no app verificada** (o prompt exige, já que mexi em `@repo/ui`): `apps/web` compila e builda limpo, os tokens `--text-h1/h2/h3` do Épico 16 seguem intactos, e o re-export do tema resolve.

---

## Bloco 2 — Tema claro e escuro

Antes o site **só seguia** o sistema, por um script inline, sem deixar escolher. Agora tem alternância real, com o mesmo componente do app.

- Sem flash no primeiro paint: o `next-themes` injeta script síncrono que aplica a classe `dark` antes de pintar, lendo `localStorage` e caindo em `prefers-color-scheme`.
- O toggle renderiza placeholder estável até hidratar, para não divergir do SSR.
- Custo: `next-themes`, ~2 kB gz. É a **única** dependência adicionada no épico.

**Contraste auditado, os dois temas** (calculado; mínimo 4,5:1 para texto):

| Par | Claro | Escuro |
|---|---|---|
| texto sobre fundo | 16,22:1 | 15,44:1 |
| texto sobre superfície | 17,08:1 | 13,78:1 |
| apoio (`--text-2`) sobre fundo | 8,88:1 | 11,26:1 |
| `--muted` sobre fundo | 5,35:1 | 8,43:1 |
| link/marca sobre fundo | 6,41:1 | 11,56:1 |
| CTA (tinta sobre `--primary`) | 6,74:1 | 7,93:1 |

Todos passam com folga. Zero hex fora do `theme.css`; a exceção documentada é `opengraph-image.tsx` (renderizador externo não lê CSS var), que não foi tocado.

---

## Bloco 3 — Movimento e 3D

**Decisão: sem 3D. Sem WebGL, sem canvas, sem lib de animação.**

Não é preguiça, é orçamento. O prompt define a régua: "se o 3D custar mais de ~150KB de JS na rota, ele fica atrás de lazy load e só entra no desktop". O payload da home inteira em produção é **160 KB de JS**; uma camada WebGL dobraria isso sozinha, num site cujo público é profissional de saúde abrindo no celular entre consultas. O ganho de "wow" não paga o custo para quem só quer ver o preço. A skill `3d-wow` também não está instalada, então não teria a orientação dela para calibrar.

O movimento que entrou é todo CSS, no compositor (`opacity`/`transform`):

- **Reveal por `IntersectionObserver` nativo** com um contrato de robustez que vale registrar: **o conteúdo nasce visível**; o JS é quem *arma* a animação (classe `.reveal-armed`) e só então observa. Se o JS não carregar, se `IntersectionObserver` não existir ou se a pessoa pedir menos movimento, o bloco fica no estado final. A classe só anima, **nunca esconde permanentemente**.
- **Provado, não presumido:** o HTML servido em produção não contém `reveal-armed` nem `opacity:0` (grep = 0). Sem JS, a página é inteira e legível.
- `prefers-reduced-motion` presente no CSS do preview e no caminho do Reveal.

### Performance

| Métrica | Valor (produção, home, 375px) |
|---|---|
| JS transferido | **160 KB** |
| CSS | 9 KB |
| HTML | 21 KB |
| Dependência de animação/3D adicionada | **nenhuma** |

**LCP e CLS eu não consegui medir, e não vou inventar número.** O browser pane desta sessão nunca pinta: `document.visibilityState === "hidden"`, `document.hidden === true` e `performance.getEntriesByType('paint')` volta **vazio** — as APIs de LCP e layout-shift são suportadas, mas nunca disparam porque não há paint. O DOM monta corretamente (h1 certo, 8 seções, 11 mil px de documento), então é limitação de instrumentação, não do site. A baseline "antes" também ficou comprometida pelo mesmo motivo.

O que dá para afirmar com honestidade: **o orçamento de JS não cresceu** por causa do redesign (a única dep nova é o `next-themes` de ~2 kB), e as animações são todas de compositor, que é o que mais afeta CLS/TBT. Medir LCP/CLS de verdade precisa de um navegador real, e é o item que eu deixaria no topo da sua lista de conferência.

---

## Bloco 4 — Copywriting

Toda a copy foi reescrita. H1 da home: **"Você atende. A Zyma escreve."**

Três âncoras repetidas ao longo do site: *você é sempre o autor*, *o áudio é descartado depois do processamento*, *não é só transcrição*. A do áudio é o diferencial de privacidade mais forte e estava subexplorado.

Regras respeitadas: pt-BR, **zero travessão** em string de UI (grep = 0, inclusive em comentários), linguagem neutra de gênero (nada de "o médico"/"a secretária" como padrão), preços sempre de `PLANS`.

**Nenhuma prova social foi inventada.** Não há número de clientes, depoimento, logo nem métrica de resultado em nenhuma página. Ficou um comentário em bloco no fim da seção de Confiança (`app/page.tsx`) com o formato pronto (grade de 3 cards: citação, autor, contexto) e a regra explícita de não publicar nada disso antes de existir cliente real com autorização por escrito. **Pendência sua**, não minha.

---

## Bloco 5 — O que não podia quebrar (verificado um a um)

| Item | Resultado |
|---|---|
| Nenhuma página perdida | `/` `/planos` `/sobre` `/contato` `/privacidade` `/termos` = 200; rota inexistente = 404 |
| 1 `<h1>` por página | 6/6 páginas com exatamente 1 |
| Título de aba por rota | 6/6 com título próprio (template `%s \| Zyma`) |
| Cadeia `?plano=` | CTAs geram `signup?plano=SOLO\|CLINICA\|PRO&intervalo=mensal`; o toggle de `/planos` continua passando `interval` para `signupWithPlanUrl`, então a metade anual segue viva |
| Preços de `PLANS` | 0 preços hardcoded no fonte do site |
| Legal de `@repo/contracts` | `/privacidade` e `/termos` seguem via `legal-document.tsx`, com o banner de rascunho sob `NEXT_PUBLIC_TERMS_DRAFT` |
| Sem link absoluto hardcoded | Os 2 achados do grep são os **fallbacks de env** no `layout.tsx` (`?? "http://localhost:3000"`), não links |
| Canonical / sitemap / robots | canonical na home; `sitemap.xml` e `robots.txt` = 200 |
| E-mails no rodapé | `contato@` e `privacidade@zymamed.com.br` |
| Travessão em UI | 0 |

---

## O que eu não consegui verificar

**Não vi o site com os próprios olhos.** O pane não pinta (evidência acima), então validei estrutura, payload, contraste calculado, HTML servido e CSS compilado, mas **não a aparência**. Especificamente, dependem do seu olhar:

1. Se o redesign de fato ficou bonito, que é o objetivo do épico.
2. A animação do reveal rodando em tela (a regra CSS está correta no bundle e o contrato de robustez está provado, mas não vi animar).
3. O responsivo real de 320 a 1920px. O CSS está escrito e o build passa, mas confirmação visual é sua.
4. A ausência de flash de tema na troca claro/escuro.

## Fora do escopo, anotado

- Prova social: formato pronto, conteúdo pendente de cliente real.
- `--text-h2` do DS continua em 1,5rem para o app; o site usa `--text-section` (maior) porque a régua de landing é outra. São tokens separados de propósito, para não mexer no app recém-padronizado.
