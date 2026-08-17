# Gate `acessibilidade` — Sprint 3 da **SPEC-PRE-PENTEST** (A franquia de IA como feature, e o retry do scribe)

> ⚠️ Pasta compartilhada: `4-` a `15-` são da `SPEC-ADMIN-OPERACAO`. Este `3-` é
> da `SPEC-PRE-PENTEST` — que **também tem sprint 3**, e é este.

- **Data**: 2026-08-17
- **Skill**: `acessibilidade` (WCAG 2.1 AA)
- **Árvore**: branch `feat/pre-pentest-s3-franquia-e-retry`, sobre `4826b1d`
- **Por que o gate existe neste sprint**: o `gates_razao` diz —
  *"os dois de design porque nascem três superfícies novas de tela"*
- **Superfícies**: as três declaradas em
  `apps/web/components/scribe/session-client.tsx` (caixa de bloqueio, aviso de
  proximidade, cartão de FALHOU), mais duas tocadas —
  `apps/web/components/scribe/consent-gate.tsx` (item novo na lista do termo) e
  `apps/web/app/(app)/encontros/[sessionId]/page.tsx` (celular via QR).
- **Veredito**: 🟢 **PASSA nas cinco**, com **3 correções de a11y aplicadas por
  mim** (§2), **1 achado 🟡 aberto e não corrigido** (§4.1, por instrução de não
  tocar código nesta rodada) e **duas coisas fora de alcance** declaradas no §5 —
  uma delas é o `prefers-reduced-motion` com a preferência de verdade ligada, que
  eu **li no código e não vi na tela**.

---

## 1. Critério a critério — o que a a11y tinha de sustentar

Os critérios da SPEC são de produto; a coluna da direita é o que **este** gate
mediu neles.

| # | Critério (resumido) | O que a a11y exige aqui | Resultado |
|---|---|---|---|
| 1 | Tela diz as três coisas com franquia esgotada | conteúdo em TEXTO, não em cor; título na hierarquia certa; contraste AA | 🟢 §2.2, §3 |
| 2 | Caminho manual continua aberto na mesma tela | a ação tem de ser **alcançável**, não só existir no DOM | 🟢 §2.3 |
| 3 | Aviso a partir de 75%, com quantas restam | o número está no título, lido pelo leitor de tela | 🟢 §2.2 |
| 4 | Nada em plano sem teto | ausência de região viva ruidosa | 🟢 §2.2 |
| 8 | Aviso antes de gravar diz que áudio não fica salvo | item novo na lista semântica, ícone decorativo marcado | 🟢 §2.4 |
| 9 | Falha irrecuperável leva ao manual | foco/alvo do botão primário, rótulo que diz a ação | 🟢 §2.3, §3 |

Os critérios 5, 6 e 7 são de worker e não têm superfície de tela — fora deste
gate por natureza, não por omissão.

---

## 2. Sondas executadas, e as 3 correções

### 2.1 🟡 Ícone decorativo sem `aria-hidden` — corrigido, com o repositório contado

Os dois ícones novos (`Ban` na caixa de bloqueio, `TriangleAlert` no aviso de
proximidade) entraram sem `aria-hidden`. O DS §4.1 regra 2 é explícito: ícone
que repete o que o texto ao lado diz é decoração e não deve ser anunciado duas
vezes. Aqui o título diz "A franquia de consultas com IA do mês acabou" e o
ícone não acrescenta nada.

**Corrigido nos dois.** E como a afirmação "era o único do repositório" me
passou pela cabeça, **contei** antes de escrever:

| | |
|---|---|
| Ícones filhos diretos de `<Alert>` no monorepo | **54** |
| Com `aria-hidden` | **45** |
| Sem | **9** |

⚠️ Dos 9, **8 estão no `apps/web`** — que o `AGENTS.md` chama de padrão-ouro:
6 em `app/(app)/ajustes/cobranca/page.tsx`, 1 em `app/(app)/encontros/novo/page.tsx`,
1 em `components/suporte/ticket-thread.tsx`. O nono é
`apps/admin/app/(admin)/suporte/[ticketId]/page.tsx:169`. **Fora da minha posse
de arquivo neste sprint** — vira dívida com endereço, não item deste gate.

☠️ Registro por que isso importa além do número: eu **tinha escrito** no
comentário do código que este era o único caso do repositório. Era falso, e o
comentário teria virado documentação errada permanente. A contagem desmentiu e o
comentário foi corrigido antes de o gate fechar.

### 2.2 Árvore de títulos e regiões vivas

Lida na ordem do documento, com a franquia esgotada:

```
h1  Consulta em andamento            (PageHeader da página)
 h2 Como registrar?                  (MethodChooser)
  h3 A franquia de consultas com IA do mês acabou   ← AlertTitle as="h3"
  h3 Sem gravação                    (cartão, agora o 1º)
  h3 Pelo celular / Pelo computador / Por ditado
```

**Nenhum salto de nível, nenhum nível competindo.** O `AlertTitle` do DS traz
`h5` por padrão (B62) e o call-site passou `as="h3"` — que é o correto aqui,
porque a caixa é **irmã** dos cartões sob o mesmo `h2`. Com o aviso de
proximidade no lugar da caixa, a estrutura é idêntica (mesmo nível, título
diferente). Trava já existente conta 5 `h3` (`session-client.test.tsx`).

**`role="note"` e não o `role="alert"` padrão do componente**: correto, e por
motivo verificável — as duas caixas estão presentes **desde o primeiro render**,
então o leitor de tela as lê na ordem do documento de qualquer forma. Região viva
assertiva anuncia **mudança**; interromper a cada render conteúdo que já estava
lá é o ruído que o B108 documenta no próprio `alert.tsx`. Confere com o
call-site de referência do admin (`api-cost-block.tsx`), que usa
`Alert variant="warning" role="note"` pela mesma razão.

⚠️ **O caso do plano sem teto (critério 4) é a11y também**, não só produto: um
aviso de "está acabando" com uso zero num plano ilimitado seria uma região de
conteúdo permanentemente errada na tela. A guarda está em
`aiQuotaWarning` (`lib/ai-quota-notice.ts:82`) e as duas caixas **nunca**
coexistem — o mesmo `exhausted` que liga uma desliga a outra. Verificado no
código e travado por teste ("não repete o aviso depois de esgotado").

### 2.3 🟡 Alvo alcançável — a ação existia no DOM e não na tela

Detalhado no gate irmão (`3-conserta-design-ruim.md` §3.1). Aqui vale o ângulo
de a11y: em 375×812 a **única** ação da tela ficava **267px abaixo da dobra
útil** (base do botão × dobra de 756px), atrás de três cartões sem controle.
Para quem usa leitor de tela é sequência: quatro títulos `h3`, três deles becos
sem saída antes do único que age. Reordenado, o botão fica **33px acima da
dobra** e o primeiro `h3` de cartão é o que tem ação.

**Alvos de toque conferidos** (WCAG 2.5.8 / DS §4.1 regra 4):

| Controle | Medido | Piso |
|---|---|---|
| "Digitar o prontuário" (cartão do manual) | 307×**44** | 44 ✅ |
| "Registrar o prontuário manualmente" (S3) | 293×**44** | 44 ✅ |

Os dois vêm do `Button` do DS com `size` default `lg` (h-11 = 44px). Nenhum
controle novo abaixo do piso.

### 2.4 O item novo do termo de consentimento

`consent-gate.tsx` ganhou um quarto `<li>` (D79, critério 8). **Auditado e
aprovado sem retoque**: espelha os três que já existiam — ícone 16px
`text-primary` **com `aria-hidden`**, texto em `<span>`, ênfase por
`<strong className="text-text">` (peso + cor, não cor sozinha), zero hardcode.
O conteúdo é informação em texto, que é o que a 1.4.1 pede.

⚠️ **O que este item NÃO é**: ele não conserta o bloqueio de go-live do termo
com texto placeholder (`CHECKLIST-LANCAMENTO.md`). Consentimento colhido sobre
placeholder continua sem sustentar base legal, e este sprint não mexeu nisso.

### 2.5 Cor nunca é o único portador (1.4.1) — varredura das cinco superfícies

| Informação | Portador além da cor |
|---|---|
| "a franquia acabou" | título em texto + ícone com forma (`Ban`) |
| "restam 12" | número no título, em texto |
| "este método está indisponível" | frase no cartão, em texto |
| "esta é a ação recomendada" | posição (1º) + peso do botão + rótulo |
| link para upgrade | **sublinhado permanente** (era só matiz — §4 do gate irmão) |

Nenhum estado das cinco superfícies depende de cor para ser compreendido.

---

## 3. Contraste — a medição mora no gate irmão

Os **21 cruzamentos**, nos dois temas, com a nota metodológica (bancada na folha
compilada do `next dev`, `oklab()`/`color-mix()` resolvidos por pintura em
canvas, sentinela de folha viva, e a armadilha confirmada) estão em
**`3-conserta-design-ruim.md` §1 e §2**. Não duplico os números aqui para não
criar duas fontes que possam divergir.

O que este gate afirma sobre eles: **todo texto e todo ícone das superfícies
novas passa AA nos dois temas** — menor valor de texto **5,34:1** contra piso de
4,5; menor valor de ícone **5,34:1** contra piso de 3. Os itens abaixo de 3:1
são borda e fundo, que não portam estado (§5.3 do gate irmão).

⚠️ Um cruzamento tem procedência declarada: o ícone do `page.tsx` no tema escuro
foi **calculado dos tokens** na primeira passada (dev server parado) e **medido
na folha** na re-medição, com os dois valores coincidindo em **11,17:1**. A
história está no §2.1 do gate irmão em vez de apagada.

---

## 4. Achado 🟡 ABERTO — não corrigido nesta rodada

### 4.1 O link do alerta não tem o indicador de foco do DS

O link "faça upgrade do plano" dentro da caixa de bloqueio tem
`className="font-semibold text-primary underline underline-offset-4"` —
**sem** `focus-visible:ring-[3px] focus-visible:ring-ring`.

Os **dois outros links dos mesmos arquivos** carregam o indicador do DS:

```
session-client.tsx:420  … focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring
consent-gate.tsx:115    … focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring
```

**Não é violação da 2.4.7, e medi o porquê**: não existe reset global de
`outline` (conferido em `apps/web/app/globals.css` e em
`packages/ui/src/styles/theme.css` — zero ocorrências de `outline`), então o
anel padrão do navegador continua aparecendo. O defeito é de **consistência**: o
foco deste link é o do navegador, não o `--ring` do DS (que existe justamente
porque o anel a 15% de opacidade dava 1,26:1 e foi recalibrado para 3,79:1).

**Pré-existente** — o link já era assim antes deste sprint, eu só troquei o
sublinhado. **Não corrigido** porque a instrução desta rodada foi explícita:
nada de código, só os dois arquivos de gate. A correção é uma linha e está
descrita aqui para quem a aplicar não precisar redescobrir.

---

## 5. ⚠️ O que este gate NÃO cobriu

### 5.1 `prefers-reduced-motion` com a preferência LIGADA na tela
**Este sprint não introduz nenhuma animação nova** — verificado: nenhum
`animate-`, `transition` ou `motion/react` novo nas cinco superfícies. Então o
`[DEVE]` da norma ★2 registrada na Composição do `AGENTS.md` **não é acionado**
por este trabalho.

O que existe em volta e eu **li no código, sem ver na tela**:
- `Reveal` (que envolve as superfícies em `page.tsx`) consulta
  `useReducedMotion()` do `motion/react` e degrada para fade puro;
- o `theme.css` tem o corte global (`animation-duration: 0.01ms`) com a razão do
  `0.01ms` em vez de `none` escrita no próprio arquivo;
- o spinner do `Processing` tem `motion-reduce:animate-none`.

⚠️ **Ler as três coisas não é ter visto nenhuma.** Ligar "reduzir movimento" no
sistema operacional e abrir a tela não foi feito. É o mesmo tipo de lacuna que o
sprint 1 desta SPEC registrou na medição de FOCO do B64, e fica registrada igual.

### 5.2 Leitor de tela de verdade
Nenhum NVDA/VoiceOver/TalkBack foi executado. O que afirmo sobre anúncio
(`role="note"` não interromper, `aria-hidden` silenciar o ícone, o número do
aviso estar no nome acessível do título) sai da semântica do DOM e das travas de
teste — **não** de escuta. Ordem de leitura, hierarquia e nomes acessíveis são
programaticamente determináveis e isso eu verifiquei; timbre e verbosidade
reais, não.

### 5.3 Navegação por teclado ponta a ponta na tela montada
Os controles novos são `Button` do DS (que traz `focus-visible:ring`) e um
`Link`; a ordem de tabulação segue a ordem do DOM, que é a ordem visual (a
reordenação dos cartões foi feita movendo o DOM justamente para não separar as
duas — WCAG 1.3.2). Mas **tabular a tela real** exige sessão autenticada no
`apps/web`, que este gate não teve.

### 5.4 O pixel do toast de aviso
O canal foi corrigido (`toast.warning` para franquia, `toast.error` para o
resto) e isso é verificável no código. A **aparência** não foi medida: na página
acessível sem sessão o `[data-sonner-toaster]` não está no DOM e a folha do
sonner tem zero regras carregadas — conferido varrendo `document.styleSheets`,
duas vezes. Não escrevo "passa" no que não medi.

### 5.5 Zoom de 200% e fonte do sistema aumentada
Não medido. Relevante porque o público inclui médico de 50+ com baixa visão e a
tela de bloqueio é a mais alta do fluxo (1217px em 375px de largura).

---

## 6. Suítes, no fecho do gate

Números do coordenador, medidos por ele depois das correções F1/F4 do coder:

| Pacote | Resultado |
|---|---|
| `web` | **50 Test Files (49 passed + 1 skipped)** · **526 tests (520 passed + 6 skipped)** |
| `@repo/core` | 578 · `@repo/contracts` 488 · `admin` 1204 · `@repo/db` 26 (+104 skipped) · `@repo/ui` 92 |

`check-types` e `lint` limpos · `pnpm lint` da raiz 7/7 · `check-fuso.mjs` ✓.

> ⚠️ **Errata (17/08/2026), acrescentada ao fechamento — a linha acima fica como
> foi escrita, mas está com o escopo errado.** "`check-types` limpo" valia para os
> pacotes rodados (`web`, `core`, `contracts`, `admin`), não para o monorepo:
> `pnpm check-types` na raiz dá **6 successful, 8 total**, com `site#check-types`
> reprovando por `TS2307: Cannot find module '@sentry/nextjs'` (symlink pendurado
> de um install de 04/08 — **anterior a este sprint**, e `apps/site` não tem uma
> linha tocada aqui). Registrado como **B371**.
> A afirmação sem escopo foi minha, não de quem rodou este gate. Ela fica visível
> em vez de apagada porque afirmação falsa corrigida em silêncio é o padrão
> B100/B70/B336, que esta SPEC existe para não repetir.

As travas de a11y do DS (`packages/ui/test/a11y.test.tsx` e
`invariantes-do-ds.test.tsx`, que fiscalizam nome acessível, alvo de 44px e a
receita `[&>svg]:text-warning-strong` do `Alert`) seguem verdes — nenhuma das
minhas correções mexeu em `packages/ui`.
