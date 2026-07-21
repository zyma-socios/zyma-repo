# Relatório — Épico 19: site (copy, mobile e formulário de contato)

Branch: `feat/site-ajustes` (base `dev` em `d0790a3`). Escopo: `apps/site`,
mais os tokens de marketing em `packages/ui` e um schema novo em
`packages/contracts`.

---

## Skills disponíveis (conferido no início, como o prompt pede)

| Skill | Disponível | Usada aqui |
|---|---|---|
| `copywriting-persuasivo` | sim | sim — Bloco 1 |
| `conserta-design-ruim` | sim | sim — Blocos 2, 3 e 4 |
| `anima-ai` | sim | sim — motion do menu mobile (Bloco 4) |
| `3d-wow` | sim | não (nada de 3D neste épico) |
| `design:ux-copy` (plugin) | sim | não (o prompt do 19 pede a de pt-BR) |

Nenhuma skill faltou.

---

## Resumo

Cinco blocos entregues. Copy encurtada em todas as páginas, escala tipográfica
descida um degrau **pelo token**, alinhamento mobile unificado, menu mobile
acessível funcionando e formulário de contato enviando de verdade (com o
domínio ainda pendente, ver a limitação abaixo).

**Nada foi redesenhado.** Nenhuma seção mudou de estrutura, nenhum card mudou
de forma, nenhuma cor mudou.

---

## Bloco 1 — copy mais curta

**Módulo de público usado** (herdado do Épico 17): médico de consultório solo
ou clínica pequena, lendo no celular entre consultas; nível de consciência
"comparando soluções" (já sabe que existe transcrição por IA, está escolhendo
qual); objeções na ordem — "a IA vai escrever besteira e eu assino", "onde
fica o áudio do meu paciente", preço, "vou ter que mudar meu jeito de
atender"; registro: 2ª pessoa, zero travessão, sem jargão de startup.

Como o público está comparando soluções, o que foi **preservado a todo custo**
foi o diferencial ("quem responde pelo registro é você") e os três motivos de
confiança. O que foi cortado foi ornamento.

O exemplo que o prompt citou:

> **Antes** (35 palavras, 5 linhas no 375px): "A consulta é gravada,
> transcrita e vira prontuário estruturado, com receita e atestado prontos.
> Você revisa, edita e aprova. O áudio é descartado depois do processamento."
>
> **Depois** (13 palavras, 2 linhas): "A consulta vira prontuário estruturado,
> com receita e atestado prontos para entregar."

As duas frases que saíram não sumiram: elas já eram os selos logo abaixo do
botão ("Você é o autor do registro", "O áudio é descartado", "Sem
fidelidade"), que agora ficaram em coluna e viraram uma lista de garantias
legível — que é a instrução do prompt de dar linha própria a esses três
argumentos.

Cobertura por página:

| Página | O que mudou |
|---|---|
| Home | Hero, manifesto, 6 funcionalidades, 3 passos, 6 diferenciais, 4 pilares de confiança, 6 FAQs e os dois CTAs |
| Planos | Hero, sub do comparativo, 7 FAQs de cobrança |
| Sobre | Hero (1 parágrafo longo → 3 curtos, uma ideia cada), sub e os 4 princípios |
| Contato | Reescrita (ver Bloco 5) |
| Rodapé | Mantido: já era 1 frase |

Redução medida no corpo de texto revisado: **de ~2.180 para ~1.240 caracteres
(-43%)**. A meta era metade; onde o corte passou disso, o texto perdia
precisão, então parei.

**Nenhuma promessa nova, nenhuma contradição com o texto legal.** Onde havia
risco de perder precisão, o dado ficou: "O cartão é pedido no checkout" saiu
do sub do CTA da home mas continua na FAQ e na /planos; "Resolução CFM
2.381/2024" ficou inteira; o disclaimer de escopo (hospital, TISS, estoque)
ficou inteiro.

**Não mexi em `/privacidade` nem `/termos`**: é texto de advogado em revisão
jurídica, e encurtar ali seria alterar o instrumento.

---

## Bloco 2 — tipografia um degrau abaixo

Ajustado **no token**, em `packages/ui/src/styles/theme.css`:

| Token | Antes | Depois | 375px | Desktop |
|---|---|---|---|---|
| `--text-hero` | `clamp(2.5rem, 5vw, 3.5rem)` | `clamp(2.125rem, 4.4vw, 3.25rem)` | 40px → **34px** | 56px → **52px** |
| `--text-section` | `clamp(1.875rem, 3.5vw, 2.25rem)` | `clamp(1.625rem, 3vw, 2rem)` | 30px → **26px** | 36px → **32px** |
| `--text-lead` (**novo**) | — | `clamp(1rem, 0.9rem + 0.45vw, 1.0625rem)` | **16px** | **17px** |

O h1 caiu pouco (40 → 34), como o prompt permitia.

**Por que um token novo em vez de baixar `--text-body-lg`:** o corpo de
marketing era `text-body-lg` (18px fixo), token **compartilhado com o
`apps/web`**. Baixar ele mudaria toda tela de trabalho, que acabou de ser
padronizada no Épico 16. `--text-lead` segue a mesma lógica que criou
`--text-hero`/`--text-section` no Épico 17: régua de marketing separada, de
propósito. Trocado em `SectionHeading` (que serve todos os subtítulos de
seção) e nos 4 heros — ou seja, um lugar por conceito, não arquivo a arquivo.

**Piso de 16px respeitado**: medido no navegador, o parágrafo de abertura da
home dá `16.0875px` em 375px. Também subi `--text-hero--line-height` de 1.05
para 1.1: com o título menor, 1.05 ficava apertado demais no celular.

**Hierarquia revalidada**: o contraste hero/corpo passou de 40/18 (2,2×) para
34/16 (2,1×) no celular — praticamente o mesmo, então o conjunto não
desequilibrou. Os títulos de card (`text-h3`, 20px) não foram tocados: já
estavam a um degrau do corpo.

---

## Bloco 3 — centralização mobile

**A causa real era a terceira da sua lista**, não as duas primeiras. Medi
antes de mexer:

- padding do container: **simétrico** (`px-4 sm:px-6` em todos os wrappers), com
  `mx-auto` presente em todo `max-w`. Não era isso.
- scroll horizontal: **não havia**. `document.body.scrollWidth === innerWidth`
  em 320, 375 e 428px, nas 6 páginas.
- **alinhamento herdado: era isso.** O hero da home era à esquerda; toda seção
  abaixo dele era centralizada; a `/planos` tinha hero centralizado; `/sobre` e
  `/contato` tinham hero à esquerda. No celular (coluna única) essa mistura lê
  como desalinho, porque não há duas colunas que justifiquem a esquerda.

**Decisão consciente aplicada em tudo:** no celular, tudo centralizado. O hero
da home volta a ser à esquerda só a partir de `lg`, que é quando ele vira duas
colunas com o mock do produto ao lado. `/sobre` e `/contato` ficaram
centralizados em qualquer largura, como a `/planos` já era.

**CTAs do hero**: eram `flex-wrap` com largura parcial, alinhados à esquerda.
Agora são coluna de largura total no celular, e voltam a ficar lado a lado a
partir de `sm`. Os dois têm exatamente a mesma largura.

**Selos**: quebravam 2+1. Agora empilham em coluna centralizada no celular
(cada garantia na sua linha) e voltam a ser linha a partir de `sm`.

**Alvos de toque ≥44px** (o que estava abaixo e foi corrigido):

| Onde | Antes | Depois |
|---|---|---|
| Sumário das páginas legais (17 links) | **17px** | 44px |
| Links do rodapé | ~21px | 44px |
| E-mails do rodapé | ~18px | 44px |
| Tabs mensal/anual da `/planos` | 30px | 44px |
| CTA dos cards de plano | 38px | 44px |
| Linha da pergunta do FAQ | ~24px | 44px |
| Logo no header | 32px | 44px |

Sobrou um item abaixo de 44px de propósito: o link "Política de Privacidade"
dentro de um parágrafo corrido da home. WCAG 2.5.8 tem exceção explícita para
link em linha de texto, e engordá-lo quebraria o parágrafo.

**320px também foi resolvido**: "Testar grátis" por extenso somado a logo
(87px) + tema (44px) + gatilho do menu (44px) não cabia em 320px. Abaixo de
`sm` o rótulo encurta para "Testar". Medido: barra ocupa 247px dos 288px
úteis.

---

## Bloco 4 — navegação mobile

Novo componente `apps/site/components/mobile-nav.tsx`. Os mesmos 5 destinos
do desktop **mais "Entrar"**, que também sumia no celular (era `hidden
sm:block` e agora é `md:block`, coberto pelo painel abaixo disso).

Verificado no navegador, com os números:

| Requisito | Resultado |
|---|---|
| `aria-expanded` no gatilho | `false` → `true` → `false` |
| `aria-controls` apontando para o painel | sim (`useId`) |
| Rótulo muda | "Abrir o menu" → "Fechar o menu" |
| Foco entra no painel ao abrir | sim, primeiro item ("O que faz") |
| `Esc` fecha | sim |
| Foco volta ao gatilho | sim |
| Fecha ao navegar | sim (`onClick` em cada link) |
| Alvo de toque | gatilho 44×44; os 6 links, 44px cada |
| Sem scroll horizontal aberto | `documentElement.scrollWidth === innerWidth === 321` |
| Não empurra layout | painel é `absolute`, fora do fluxo; scroll do fundo travado |
| Fora do foco quando fechado | `inert` |

**Decisão técnica que vale registrar:** o painel é `absolute` ancorado no
`<header>`, **não `fixed`**. O header tem `backdrop-blur`, e `backdrop-filter`
cria bloco de contenção — um `fixed` ali dentro deixa de ser relativo à
viewport e o resultado passa a depender do suporte do navegador. Está
comentado no arquivo para ninguém "consertar" isso depois.

**Motion pelos tokens**: `--dur-base` (250ms) e `--ease-out`, só em `opacity` e
`transform`, com `motion-reduce:transition-none`. Nenhuma duração escolhida a
olho.

O `<nav>` do painel tem `aria-label="Menu"` e o do desktop segue "Principal":
os dois ficam no DOM (a troca é por media query) e dois "Principal"
confundiriam o leitor de tela.

---

## Bloco 5 — formulário de contato

Arquivos: `packages/contracts/src/contact.ts` (schema),
`apps/site/app/api/contato/route.ts` (rota), `apps/site/lib/email.ts` (Resend +
stub), `apps/site/lib/rate-limit.ts`, `apps/site/components/contact-form.tsx`.

Adaptado do padrão de `zyma-lista/app/api/waitlist/route.ts` (form + route
handler + envio), com a convenção de e-mail do monorepo (`apps/web/lib/email.ts`:
cliente sob demanda, stub sem key).

**Provado end-to-end contra a rota rodando:**

| Caso | Resposta |
|---|---|
| Nome com 1 caractere | 400 · `field: "name"` · "Informe o seu nome." |
| E-mail inválido | 400 · `field: "email"` · "Informe um e-mail válido." |
| Mensagem com 2 caracteres | 400 · `field: "message"` · "Conte um pouco mais: pelo menos 20 caracteres." |
| Honeypot preenchido | **200 `{ok:true}`** e descarte silencioso (nenhum e-mail no log) |
| 3 envios válidos seguidos | 200, 200, 200 |
| 4º envio no mesmo IP | **429** · "Você já enviou algumas mensagens agora há pouco..." |
| Envio válido pela UI | tela de sucesso renderizada, formulário desmontado, `role="status"` |

O schema é o **mesmo** dos dois lados (`@repo/contracts`): o cliente valida só
para dar erro por campo sem ida ao servidor, e quem decide é a rota. Postar
direto no endpoint passa pela mesma validação.

**Anti-spam sem captcha de terceiro**, como o prompt pediu: honeypot (campo
`website`, posicionado fora da tela e não `display:none`, que muito bot ignora)
mais rate limit em memória de 3 mensagens por IP a cada 10 minutos. O honeypot
é checado **antes** do rate limit de propósito: se fosse depois, um bot
consumiria a cota do IP e travaria uma pessoa real atrás do mesmo NAT.

**Mobile**: `type`/`inputMode`/`autoComplete` corretos em cada campo (medido:
`email`/`email`/`email`, `tel`/`tel`/`tel`, `text`/-/`name`), rótulo sempre
visível, campos de 44px, erro por campo com `aria-invalid` e
`aria-describedby`.

**Sem PHI**: o campo de mensagem traz o aviso explícito de que é canal público
de contato comercial e não de suporte clínico. A rota **nunca loga o corpo** —
só destinatário e assunto. Confirmado no log do servidor.

**Sem key configurada o site não quebra**: cai no stub, que loga e devolve
sucesso. Verificado com `apps/site/.env.local` sem `RESEND_API_KEY`:

```
[email:stub] RESEND_API_KEY não configurada. Mensagem NÃO enviada
  → contato@zymamed.com.br | Contato pelo site — Dra. Ana Ribeiro
```

Env: `RESEND_API_KEY` e `EMAIL_FROM` já estavam no `turbo.json`;
**`CONTACT_INBOX_EMAIL` foi adicionado** ao `turbo.json` e ao `.env.example`
(vazio cai em `CONTACT_EMAIL` de `@repo/contracts`).

### ⚠️ Limitação do domínio (o que impede produção)

**O domínio ainda não foi comprado.** Sem domínio verificado no Resend:

- o remetente **tem** que ser `onboarding@resend.dev`;
- a entrega só funciona para **o e-mail da própria conta Resend**. Uma mensagem
  para `contato@zymamed.com.br` não chega.

Ou seja: **o formulário funciona, mas o e-mail não chega em produção até o
domínio existir e ser verificado.** `EMAIL_FROM` e `CONTACT_INBOX_EMAIL` são
env, então a virada é troca de variável, sem tocar em código.

**Não fiz um envio real.** Existe uma `RESEND_API_KEY` de verdade em
`apps/web/.env.local`, mas mandar um e-mail é ação para fora em seu nome e com
a sua conta — não faço isso sem você pedir. Para testar a entrega você mesmo:
copie a key para `apps/site/.env.local`, ponha
`CONTACT_INBOX_EMAIL="<o e-mail da conta Resend>"`, suba `pnpm --filter site dev`
e envie pelo `/contato`.

---

## Verificação (DoD)

- [x] Skills disponíveis listadas no início
- [x] Copy revisada em todas as páginas, mais curta (-43%), sem promessa nova
- [x] Escala um degrau abaixo, por token, piso de 16px medido (16.09px)
- [x] Centralização corrigida; zero scroll horizontal de 320 a 428px
- [x] CTAs do hero de largura total e iguais no mobile
- [x] Navegação mobile funcional e acessível (teclado, foco, `aria`) — medida
- [x] Formulário enviando, validação no servidor, honeypot + rate limit
- [x] Limitação do domínio Resend registrada (acima)
- [x] Regressões do Épico 17 preservadas: `signupWithPlanUrl` e `PLANS`
      intactos nos 3 pontos de uso; canonical em toda página; `sitemap.xml`,
      `robots.txt` e `opengraph-image` no build; 1 `<h1>` por página (medido
      nas 6); banner de rascunho legal intacto
- [x] `pnpm lint` (6/6), `check-types` (7/7), `build` (3/3) verdes pelo turbo

---

## 🔴 Achado que eu NÃO corrigi (precisa da sua decisão)

**Borda de campo reprova WCAG 1.4.11 (contraste de componente).** Medido:

| Par | Razão | Mínimo | Correção calculada (mesmo matiz) |
|---|---|---|---|
| `--input-border` `#9cc7b3` sobre `#ffffff` (claro) | **1,87:1** | 3:1 | `#5ba180` → 3,06:1 |
| `--input-border` `#3f6b57` sobre `#181d19` (escuro) | **2,81:1** | 3:1 | `#42715c` → 3,05:1 |

No tema claro o fundo do campo é branco sobre superfície branca, então a borda
é a **única** coisa que identifica o campo — é exatamente o caso que a regra
cobre. É defeito antigo do DS, não deste épico; apareceu porque este é o
primeiro formulário do site.

**Por que não apliquei:** `--input-border` é token compartilhado, então mexer
nele muda **todo campo do `apps/web`**, que está aprovado. O tema escuro é um
ajuste imperceptível; o claro é uma borda visivelmente mais verde. A própria
skill `conserta-design-ruim` manda relatar e só aplicar com aprovação. Diga
se quer e eu troco os dois hexes em um commit de uma linha.

Todo o resto passou: `danger` 6,46:1 / 10,07:1 · `muted` 5,63:1 / 7,52:1 ·
`text-2` 8,88:1 / 11,26:1 · `primary` 6,74:1 / 10,32:1 · `on-primary` sobre
`primary` 6,74:1 / 7,93:1.

---

## O que eu não consegui verificar

- **Nada foi visto em tela.** `document.visibilityState` é `"hidden"` no
  painel de preview, então ele não pinta: screenshot estoura timeout e
  transição em curso congela no valor inicial. Validei o menu neutralizando as
  transições e lendo o estado final computado (`opacity: 1`, `pointer-events:
  auto` aberto; `0`/`none` fechado). **A aparência depende do seu olho.**
- **LCP e CLS continuam não medidos** pelo mesmo motivo. Se alguém pedir esse
  número, ele não existe.
- `documentElement.scrollWidth` dentro do painel devolve a largura da janela
  externa (584px) e não a do iframe medido — artefato do ambiente. Usei
  `body.scrollWidth` e uma varredura elemento a elemento ignorando quem está
  sob `overflow` controlado: **zero estouro real** nas 6 páginas × 3 larguras.
- **Não houve envio real de e-mail** (motivo acima).

## O que ficou de fora

- `apps/web` inteiro (é o Épico 20).
- Texto de `/privacidade` e `/termos`: instrumento jurídico em revisão.
- `role="tablist"`/`role="tab"` no seletor mensal/anual da `/planos` sem
  `tabpanel` correspondente: é uso incorreto do papel ARIA, vem do Épico 17 e
  não é regressão deste épico. Trocar por `radiogroup` muda comportamento de
  teclado, então deixei anotado em vez de decidir sozinho.
- Prova social: segue pendente de cliente real com autorização (Épico 17).
