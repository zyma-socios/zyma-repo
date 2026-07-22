# Relatório — Épico 26: metadata e SEO

Branch `feat/metadata-seo`, base `dev` em `d330999`. **Último dos épicos da série.**

---

## Skills disponíveis (conferido no início)

| Skill | Disponível | Usada |
|---|---|---|
| `metadata-seo` (a sua) | **não** — não está instalada | — |
| `design:ux-copy` (plugin) | sim | não invoquei: a única copy reescrita foi uma description que estourava o limite, e a régua era o próprio limite de caractere |

Segui as boas práticas do prompt, como ele instrui na ausência da sua.

---

## O achado que importa: o dashboard estava indexável

**`apps/web` não tinha `robots.ts` nem `noindex`.** O app autenticado — onde
mora prontuário, nome de paciente e documento clínico — estava sem nenhuma
instrução para buscador. Não é preciso falha de autenticação para isso doer:
basta um crawler descobrir uma URL por um link colado num grupo, num e-mail
encaminhado ou num referer.

Corrigido em **duas camadas**, de propósito:

1. `app/robots.ts` com `Disallow: /` sem exceção.
2. `robots: { index: false, follow: false, noarchive, nosnippet, nocache }` no
   metadata do layout raiz.

A segunda existe porque a primeira não basta: `robots.txt` é convenção que
crawler educado respeita, e **não impede** a indexação de uma URL descoberta
por link externo. O meta é o que o buscador obedece de verdade.

### E aí apareceu o segundo bug — só servindo

Com o `robots.ts` no lugar, pedi `/robots.txt` e recebi **`/login`**. O
`matcher` do `proxy.ts` capturava a rota e o guard de sessão redirecionava.

Um robots.txt que responde 307 para a tela de login **nunca é lido por crawler
nenhum** — ou seja, o arquivo que existe justamente para dizer "não indexe
nada disto" não chegava a ser entregue. O mesmo valia para o manifest.

É a segunda vez nesta série que o `matcher` engole uma rota de infraestrutura
(no Épico 24 foi o `/api/health`). Lendo o código, os dois pareciam certos.

### Comprovado servindo, não lendo

```
/robots.txt          → User-Agent: *  /  Disallow: /
/                    → <meta name="robots" content="noindex, nofollow, noarchive, nosnippet, nocache">
/login               → idem
/pacientes           → idem
/ajustes/cobranca    → idem
```

---

## Bloco 1 — auditoria do que já existia

O site sobreviveu bem aos redesigns. Estado de cada página, medido no HTML
servido:

| Página | title | description | canonical |
|---|---|---|---|
| `/` | 35 ✓ | **175 ✗** → reescrita para 133 | ✓ |
| `/planos` | 23 ✓ | 143 ✓ | ✓ |
| `/sobre` | 19 ✓ | 151 ✓ | ✓ |
| `/contato` | 14 ✓ | 106 ✓ | ✓ |
| `/privacidade` | 31 ✓ | 130 ✓ | ✓ |
| `/termos` | 36 ✓ | 143 ✓ | ✓ |

Nenhuma description duplicada. O único desvio era a home com 175 caracteres —
truncava no resultado **justamente na parte que mais convence**: "o áudio é
descartado" é a objeção nº 1 de quem grava consulta, e sumia atrás das
reticências. Reescrita para 133.

**Corrigido também:** os títulos usavam string completa com `| Zyma` escrito à
mão em cada página, enquanto o layout tinha só um título fixo. Agora o layout
tem `template: "%s | Zyma"` e cada página passa só o próprio nome — a próxima
página não precisa lembrar do sufixo, e não há duas convenções convivendo.

---

## Bloco 2 — dados estruturados

`apps/site/components/json-ld.tsx`, quatro geradores. Validados parseando o
JSON do HTML servido:

```
home    → Organization, WebSite, SoftwareApplication  (preço a partir de 149.00 BRL)
home    → FAQPage (6 perguntas)
planos  → ItemList: Zyma Solo 149.00 · Zyma Clínica 449.00 · Zyma Pro 899.00
```

**Os preços vêm de `PLANS` (`@repo/contracts`)** — a mesma fonte da tabela e do
checkout. Se o preço mudar no contrato, o rich snippet acompanha. Preço errado
num resultado de busca não é problema de marketing: o art. 30 do CDC diz que a
publicidade vincula o fornecedor.

**A regra que respeitei com cuidado:** não prometer no `schema.org` o que a
tabela não promete. O Épico 21 removeu "API e multiunidade" da página porque o
produto não entrega — deixar isso ressuscitar num `featureList` seria pior que
na tabela, porque ninguém revisa dado estruturado e o Google mostra. Conferi no
JSON servido: nenhuma ocorrência de "api" ou "multiunidade".

**Também não inventei `aggregateRating` nem `review`.** Não há avaliação real, e
estrela falsa é a fraude mais comum de rich snippet — além de render penalidade
quando o Google descobre.

O FAQ do JSON-LD lê o **mesmo array** que a página renderiza, então o que o
Google indexa não pode divergir do que a pessoa vê.

`BreadcrumbList` está pronto e **não foi usado**: não há trilha de navegação
visível em nenhuma página do site hoje, e declarar breadcrumb que a tela não
tem é justamente o tipo de dado inventado que o prompt manda evitar.

---

## Bloco 3 — social

OG e Twitter conferidos no HTML servido: `og:title`, `og:description`,
`og:site_name`, `og:locale`, `og:image` (1200×630 do `opengraph-image.tsx`),
`twitter:card=summary_large_image` coerente com o OG.

**Imagem OG por página não foi feita** — existe uma só, da home, servindo todas.
Ver pendências.

---

## Bloco 4 — ícones, manifest e o app

- **Manifest nos dois apps.** O do app com `display: standalone` para instalar
  na tela inicial; o do site com `display: browser`, porque ninguém instala
  landing page — ali ele serve ao preview no celular.
- **Ícones completos:** SVG + PNG 64 para aba, `apple-touch-icon` nos dois, e
  no app os ícones 512/1024 com `purpose: maskable` para o Android não recortar
  errado.
- **Cores do manifest em hex à mão.** É exceção consciente, igual à da imagem
  OG: manifest é lido pelo **sistema operacional**, que não interpreta CSS var.
  Espelham `--bg` e `--primary` do tema claro; se mudarem no `theme.css`, estes
  dois mudam junto — está comentado no arquivo.
- **`display: standalone` e não `fullscreen`** no app: esconder a barra de
  status tira a hora do médico, que é informação de trabalho.

---

## Bloco 5 — sinais técnicos

**Sitemap agora é GERADO**, varrendo `app/` por `page.tsx` e ignorando grupos de
rota, segmentos dinâmicos e `api/`. Antes era lista à mão com seis entradas — e
o problema não é o trabalho de manter: é que uma página nova simplesmente não
entra, sem erro, sem teste falhando, e nunca aparece na busca. Mesma classe da
tabela de planos escrita à mão que o Épico 21 removeu.

Conferi que o gerador acha exatamente as seis rotas que a lista tinha.

**robots.txt do site** aponta o sitemap e permite tudo — correto, é a superfície
pública.

**hreflang: não declarado**, de propósito. Só existe pt-BR; `alternates` de
idioma inventado é sinal errado para o buscador. O `lang="pt-BR"` está no
`<html>` dos dois apps e o `inLanguage` no JSON-LD.

**Core Web Vitals: não medido, e não vou fingir.** O painel de preview não pinta
(limitação conhecida desde o Épico 16), então LCP e CLS reais dependem de deploy
com domínio. O que dá para afirmar sem medir: o orçamento de JS não cresceu
neste épico (JSON-LD é texto no HTML, sem runtime) e o motion do site é de
compositor.

---

## Checklist para quando o domínio existir

Tudo é resolvido por env (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_URL`), então
não há hex nem host escrito no código. Ao comprar `zymamed.com.br`:

1. **Preencher as duas envs** em produção. Sem elas, o site cai no default
   `https://zymamed.com.br` e o app em `http://localhost:3000` — o do app é o
   perigoso, porque `metadataBase` errado gera OG e canonical quebrados.
2. **Conferir que canonical e OG saíram absolutos** com o host real (em dev
   aparecem como `http://localhost:3001`, o que é o comportamento certo).
3. **Conferir o sitemap** com o host real e submeter no Search Console.
4. **Confirmar o `Disallow: /` do app em produção** — é o teste que eu faria
   antes de qualquer divulgação.
5. **Medir Core Web Vitals** de verdade, no domínio.
6. Se um dia houver subdomínio de blog ou docs, revisar o robots do site.

---

## Pendências

1. **Imagem OG por página.** Existe uma só (a da home) servindo todas. Planos e
   Sobre mereciam a própria — é `opengraph-image.tsx` por rota, mecânico, mas
   preferi não inventar arte sem você ver.
2. **`BreadcrumbList` sem uso** até haver trilha visível na tela.
3. **Nenhuma validação no validador oficial do Google** (Rich Results Test):
   ele exige URL pública. O JSON-LD foi validado por parse e por conferência de
   campo contra o vocabulário — mas passar no parser não é o mesmo que passar
   no Google, e essa checagem fica para quando houver domínio.

`lint`, `check-types`, `test` (213 testes) e `build` verdes. Nada enviado ao
`origin`.
