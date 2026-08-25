# Gate `acessibilidade` — Sprint 2 da `SPEC-ICP-CERTILLION`

> Rodado em **25/08/2026**, modo **full**, passada completa (WCAG 2.1 AA).
> Branch `feat/icp-s2-sessao-do-certificado`.
> **Commit avaliado: `32d05f7`** — o veredito vale contra ELE, não "contra a árvore".
>
> `git status` no **início**: limpo.
> `git status` no **fim**: 4 arquivos modificados pelos dois gates de UI + 2
> arquivos de bancada + o relatório do gate de segurança, que não é meu.
>
> Escopo: `signature-panel.tsx` (painel + diálogo, com os dois selects do Radix),
> `aviso-modo-teste.tsx`, `documents-list.tsx` (badge) e os dois avisos de
> `app/(app)/encontros/page.tsx`. Norma: **ISO-A11Y v1.0** + `NR-03` (dash).

## Veredito

🟢 **PASSA, com 1 achado 🟡 CORRIGIDO e 3 reportados — e UMA verificação que
este ambiente NÃO consegue fazer, nomeada abaixo.**

- 🟡 **1 corrigido** — quatro textos de apoio do diálogo, incluindo o aviso de
  lista offline e o "obrigatório" do CRM, não eram anunciados por leitor de tela.
- 🔵 **3 reportados** — `aria-modal` ausente no `Dialog` compartilhado; o
  `role="alert"` do callback não cumpre a promessa de interromper; `role="status"`
  aplicado a conteúdo estático.
- ⛔ **1 NÃO VERIFICADO, e registrado como tal**: o **laço do foco no diálogo com
  `Tab` nativo**. Ver "O que este gate não conseguiu provar".

**AC-2.2.5 e AC-2.3.6 ("375px verificado e passada de acessibilidade")**: a
metade de acessibilidade está provada aqui, **com a exceção nomeada acima**; a
metade de 375px está em `icp-certillion-2-conserta-design-ruim.md`.

## Em que ambiente cada coisa rodou — e por que isso é a primeira seção

☠️ *"O jsdom não decide o que é do navegador"* — lastro de **três** ocorrências
no `AGENTS.md`, incluindo **o axe dando ZERO sobre defeito montado (B401/B63)**.
Então cada afirmação abaixo diz onde foi produzida:

| ambiente | o que rodou nele | força da prova |
|---|---|---|
| **Chrome real + app React VIVO** | o `SignaturePanel` de produção, montado numa rota temporária sob `p/` (a única árvore que o `proxy.ts` não manda para `/login`), com o Radix real | **a mais forte** — Radix de verdade, foco de verdade, portal de verdade |
| **Chrome real + marcação de produção estática** | lista de documentos e os dois avisos de `/encontros`, com a folha **compilada** | forte para estrutura, ARIA e cor |
| **jsdom** | **nada deste relatório** | — |

⛔ **A rota temporária foi APAGADA ao fim do gate** (`git status` final não a
lista). Ela existiu só para o navegador poder exercitar o componente vivo.

⚠️ **O `axe` rodou em Chrome real, não em jsdom** — e ainda assim **zero
violação não é o veredito deste gate**. O achado 🟡 que corrigi (descrições não
associadas) **não é uma regra do axe** e passou por ele intacto. Ferramenta
automática cobre o que ela sabe perguntar.

## O que foi MEDIDO

### axe-core 4.12.1 — Chrome real, WCAG 2.0/2.1/2.2 A+AA

| região | violações | incompletos | regras passadas |
|---|---|---|---|
| painel conectado | **0** | 0 | 10 |
| **diálogo aberto** | **0** | `aria-hidden-focus` (3 nós) | **17** |
| lista de documentos | **0** | 0 | 13 |
| avisos da `/encontros` | **0** | 0 | 4 |
| app React vivo, diálogo aberto (documento inteiro) | **0** | `aria-hidden-focus` (3 nós) | 34 |

**O único incompleto, aberto:** os 3 nós são
`<span data-radix-focus-guard tabindex="0" aria-hidden="true">` (×2) e o
`<main aria-hidden="true">`. Ou seja: **as sentinelas do próprio focus trap do
Radix** mais o fundo marcado como oculto. É a arquitetura do padrão modal, não um
defeito — e a presença das sentinelas é evidência de que o laço **está cabeado**.
O que continua sem prova é se ele **fecha** com `Tab` nativo (seção final).

⚠️ Uma violação apareceu e **foi descartada como artefato de bancada**:
`page-has-heading-one` na rota temporária, que não tinha `<h1>`. A página real
tem `<h1>` pelo `PageHeader`. Não é achado.

### Nome, papel e valor — medido no DOM real

| controle | rótulo associado | como |
|---|---|---|
| select de provedor | "Provedor do certificado" | `<Label htmlFor="psc-select">` |
| select de duração | "Duração da sessão" | `<Label htmlFor="duracao-select">` |
| input de CRM | "Seu CRM" | `<Label htmlFor="crm-input">` |
| diálogo | "Conectar certificado digital" | `aria-labelledby` → resolve |
| descrição do diálogo | "Você será direcionado(a)…" | `aria-describedby` → resolve |
| botão "Fechar" | "Fechar" | `aria-label` |

Os dois selects expõem `role="combobox"` e `aria-expanded="false"` fechados. ✅

### Ícones decorativos

**3 `<svg>` no painel** (FileSignature, TriangleAlert, Link2) — **os 3 com
`aria-hidden="true"`**. Zero ícones sem marcação. ✅ Regra 2 do DS §4.1 cumprida.

### A lista de definição do bloco conectado

Medida no DOM real:

| `dt` | `dd` |
|---|---|
| Certificado | Bird ID (Soluti) |
| Conectado até | 18:30 |
| Franquia | Do seu provedor |

Estrutura: `<dl>` → 3 × `<div>` → `<dt>` + `<dd>`. **Válida.** O `<div>` entre
`<dl>` e os pares é permitido desde a HTML 5.2 exatamente para este caso
(agrupar par para estilizar), o axe não reclama, e o leitor de tela anuncia
"lista de 3 itens" com os pares corretos. ✅

⚠️ E `<dl>` é a escolha **certa** aqui, não decorativa: são três fatos
independentes que o médico consulta separadamente, e o par rótulo→valor é
justamente o que o leitor de tela precisa para dizer *"Conectado até: 18:30"* em
vez de ler dois textos soltos.

### Foco e devolução de foco — Chrome real, app vivo

| pergunta | resultado |
|---|---|
| abrir o diálogo põe o foco dentro dele? | **sim** — vai para o select de provedor |
| `Escape` fecha? | **sim** |
| o foco volta para quem abriu? | **sim** — volta para "Reconectar certificado" |

Isto exercita a garantia do **B36** (`use-restore-focus`) para o **gatilho novo**
deste sprint. ⚠️ O `Escape` foi disparado como **keydown sintético**: são os
handlers **reais** do Radix, num navegador **real** — bem mais forte que jsdom,
mas **não é a tecla nativa**. A razão está na última seção.

### Contraste — medido, com conversão de espaço de cor

⚠️ **`border-warning/40` computa para `oklab(...)`**, e o `canvas.fillStyle`
**devolve `oklab` sem converter** — o truque usual de conversão falha aqui. A
medição usa **leitura de pixel** (pinta sobre fundo conhecido, lê bytes sRGB).
⚠️ Transições e animações mortas antes de ler, e `getAnimations().length === 0`
conferido — lastro **B420**.

Todos os textos e ícones das 4 superfícies passam **nos dois temas**; a tabela
completa está no relatório `conserta-design-ruim`. Os piores casos:

| alvo | claro | escuro | piso |
|---|---|---|---|
| aviso de propriedade / nota de preservação (`text-muted`, 12px) | **5,63** | **7,52** | 4,5 |
| ícone do aviso de teste (`text-warning-strong`) | **5,34** | **8,14** | 3 |
| ícone de erro do callback | **5,86** | **8,86** | 3 |

**Zero reprovação de contraste.** ✅

### Tamanho de fonte

Piso medido nas superfícies novas: **12px** (`text-xs`). É o piso que o próprio
tema declara (`--text-caption`, *"12px É O PISO, e ele não desce"*). Nenhum texto
abaixo disso. ✅

### Alvo de toque — os controles NOVOS

| controle novo | 375px | 320px |
|---|---|---|
| select de provedor | **293×44** | **238×44** |
| select de duração | **293×44** | **238×44** |
| "Cancelar" / "Continuar no provedor" | **293×44** | — |
| "Fechar" do diálogo | **44×44** | — |
| "Reconectar certificado" | **40** (era 32; corrigido neste gate) | — |

Alvos **pré-existentes** abaixo de 44px (painel e lista) estão reportados em
`conserta-design-ruim` R3, com o `InfoHint` de **16×16px** como o pior.

### Movimento reduzido

O corte global de `theme.css` (`prefers-reduced-motion`) zera duração de
transição e animação. Os dois avisos novos de `/encontros` entram por `<Reveal>`,
que consulta `useReducedMotion()` e **descarta o translate**, mantendo só o fade.

⚠️ **Isto é leitura de código, não medição** — não consegui montar a
`/encontros` real neste ambiente. O que digo com segurança é o que está escrito
nos arquivos; a conferência com `prefers-reduced-motion` ligado de verdade fica
para o navegador de um humano.

---

## 🟡 Achado 1 — quatro textos de apoio do diálogo não eram anunciados (CORRIGIDO)

**Onde**: `signature-panel.tsx`, o diálogo de conexão. **Código NOVO.**

**O que**: os três campos tinham `<Label htmlFor>` correto, mas **nenhum**
`aria-describedby`. Medido no DOM real, antes:

| campo | `aria-describedby` | texto que existia na tela e não era anunciado |
|---|---|---|
| `psc-select` | **null** | "Lista offline. Se o seu provedor não estiver aqui, tente de novo em alguns minutos." |
| `duracao-select` | **null** | "Seu provedor pode conceder menos. Ao conectar, mostramos o horário real de expiração." |
| `crm-input` | **null** | "Obrigatório para assinar: sai no carimbo da assinatura." |

E os quatro parágrafos de apoio do diálogo **não tinham `id` nenhum**.

**Por que isso importa mais do que a categoria sugere** — os três textos perdidos
são exatamente os três que o sprint escreveu para evitar chamado:

- o **aviso de lista offline** é o caso alternativo da feature 2.2. Quem não o
  ouve conclui que o provedor sumiu.
- o **"seu provedor pode conceder menos"** é a regra **R6** em linguagem de
  médico — é o que transforma uma sessão que morre cedo de surpresa em aviso.
- o **"obrigatório"** do CRM é a única explicação de por que o botão
  "Continuar no provedor" está desabilitado (medido: `disabled = true` com CRM
  vazio). Botão `disabled` **sai da ordem de tabulação**: quem navega por teclado
  nunca o encontra e nunca descobre o que falta.

WCAG **1.3.1** (Info e Relações) e **3.3.2** (Rótulos ou Instruções).

**Corrigido** — ARIA puro, zero mudança de comportamento e zero mudança visual:
`id` nos três parágrafos, `aria-describedby` nos três controles, `aria-required`
no CRM.

**Medido depois, no DOM real:**

| campo | `aria-describedby` | descrição resolvida | `aria-required` |
|---|---|---|---|
| `psc-select` | `psc-ajuda` | "Lista offline. Se o seu provedor não estiver aqui, tente de novo em alguns minutos." | — |
| `duracao-select` | `duracao-ajuda` | "Seu provedor pode conceder menos. Ao conectar, mostramos o horário real de expiração." | — |
| `crm-input` | `crm-ajuda` | "Obrigatório para assinar: sai no carimbo da assinatura." | **true** |

⚠️ **O `psc-ajuda` é condicional, e isso foi medido nos DOIS ramos** — o aviso de
lista offline só existe quando `!pscs.aoVivo`. Apontar `aria-describedby` para um
`id` ausente faz o leitor anunciar o campo **sem descrição nenhuma**, que é pior
que não apontar:

| cenário | aviso no DOM | `aria-describedby` | referência pendurada |
|---|---|---|---|
| `aoVivo: false` | sim | `psc-ajuda` | **não** |
| `aoVivo: true` | não | **null** | **não** |

⚠️ **`aria-required` e não `required`**: o `required` do HTML dispara a bolha
nativa do navegador, que não é do design system e não é traduzida. A validação
real é a do servidor (`updateMyCrm`). O que faltava ao leitor de tela era a
**informação**, e é ela que o atributo dá.

## 🔵 Achado 2 — `aria-modal` ausente no `Dialog` de `packages/ui`

Medido no diálogo real: `role="dialog"` ✅, `aria-labelledby` ✅,
`aria-describedby` ✅, **`aria-modal` = `null`**.

O efeito prático está coberto: o Radix marca o fundo com `aria-hidden="true"`
(medido em `<main>`), então o leitor de tela não escapa para trás do diálogo. Por
isso é 🔵 e não 🟡.

**Não corrigi**: é `packages/ui/src/dialog.tsx`, afeta **todo** diálogo dos três
apps e não é deste sprint. **Dono: `frontend-developer`**, numa passada de
`packages/ui`.

## 🔵 Achado 3 — o `role="alert"` do callback não cumpre a promessa de interromper

**Onde**: `app/(app)/encontros/page.tsx:191`. O comentário ao lado diz
*"`role="alert"` no erro (é consequência de uma ação, e ele precisa
interromper)"*.

**A intenção está certa; o mecanismo não entrega nesta rota.** Região viva
anuncia quando o conteúdo **muda depois** de a região estar registrada. Aqui o
aviso vem **no HTML inicial**: o médico volta do PSC por uma navegação de página
inteira, e `EncontrosPage` é server component que já renderiza o `<div
role="alert">` no primeiro byte. Conteúdo presente no carregamento normalmente
**não é anunciado** por NVDA/JAWS/VoiceOver.

**Impacto real: baixo.** O aviso fica **antes** dos filtros e da lista, então
quem lê o documento em ordem o encontra logo. Não há perda de informação — há
uma promessa no comentário que o mecanismo não cumpre, e é exatamente o tipo de
comentário que a próxima sessão vai tratar como prova.

**Não corrigi**, e a razão é que as duas saídas são decisão de produto, não
polish: (a) manter `role="alert"` e corrigir o **comentário**, ou (b) mover o
foco para o aviso na montagem — que muda comportamento e é chamada do dono do
código. **Dono: `frontend-developer`.**

## 🔵 Achado 4 — `role="status"` em conteúdo estático

**Sobre a pergunta do prompt — `status` vs `alert`, está certo?**

**Sim, a escolha de `status` para o aviso de modo teste está certa**, e a razão
escrita no componente (*"`alert` interromperia o leitor de tela a cada render"*)
procede: `alert` é assertivo e o aviso é uma condição permanente do ambiente.

A ressalva é menor e vai como 🔵: o aviso de modo teste **nunca muda em tempo de
execução** — `modoTeste` é derivado no servidor e é constante na vida da página.
Uma região viva existe para anunciar **mudança**; conteúdo estático é lido na
ordem do documento sem precisar de `role` nenhum. Marcar como `role="status"`
não causa dano (medido: `aria-live` implícito, o axe não reclama, e no diálogo o
conteúdo é lido junto com a descrição), mas é uma região viva que nunca vai
disparar.

**Resumo da resposta:** `status` no aviso de modo teste — **correto**, no pior
caso inofensivamente redundante. `alert` no erro de callback — **intenção
correta, entrega parcial**, pelo motivo do achado 3. O par não está invertido.

---

## O que este gate NÃO conseguiu provar — e é obrigação dizer

### ⛔ O laço do foco no diálogo com `Tab` NATIVO

**Nenhum evento de tecla nativo chega à página neste ambiente.** Não é suposição
— testei:

| tentativa | resultado medido |
|---|---|
| `Tab` (1×) com foco em botão conhecido | `activeElement` **não mudou** |
| `Tab` (2×) | `activeElement` **não mudou** |
| `Escape` nativo com o diálogo aberto | diálogo **continuou aberto** |
| `Escape` **sintético** (mesmo estado) | diálogo **fechou e devolveu o foco** |

A última linha é a prova de que o problema é o **transporte da tecla**, não o
componente: o mesmo estado responde ao handler e ignora a tecla nativa. O painel
do navegador não tem foco de teclado do sistema operacional (é o mesmo motivo do
`Screenshot timed out … not compositing`).

**Consequência, dita sem maquiagem:** eu **não provei** que `Tab` no último
elemento do diálogo volta para o primeiro, nem que `Shift+Tab` no primeiro vai
para o último, nem que o foco não escapa para o `<main aria-hidden="true">` — que
é precisamente o que o axe marcou como **incompleto**.

**O que sei, e é menos do que isso:**
- as sentinelas `data-radix-focus-guard` **existem no DOM** (medido) — o laço
  está cabeado;
- o fundo está `aria-hidden="true"` (medido);
- os 8 elementos focáveis fora do diálogo **não têm `inert`** (medido) — o laço é
  JS, não HTML, e portanto depende do handler que eu não consegui disparar.

⚠️ **Registro como NÃO VERIFICADO e mando para conferência no navegador**, que é
o que o `AGENTS.md` manda fazer nesse caso — e foi o que o gate de acessibilidade
do sprint 4 fez. **Um humano precisa abrir o diálogo, segurar `Tab` e confirmar
que o foco dá a volta sem sair para a página de trás.** É um teste de 20
segundos.

### Outras coisas que não foram medidas

| não medido | por quê | como fechar |
|---|---|---|
| **Leitor de tela real** (NVDA/VoiceOver) | não há leitor de tela neste ambiente; tudo aqui é a **árvore de acessibilidade**, não a locução | passada manual — vale especialmente para o `<dl>` e para a ordem de leitura do diálogo |
| **`prefers-reduced-motion` ligado de verdade** | a `/encontros` real não monta aqui | ligar a preferência no SO e abrir a página |
| **A `/encontros` renderizada de verdade** | server component com banco; rota autenticada não renderiza neste ambiente (`loading.tsx`) | a marcação dos avisos foi copiada do fonte e a bancada **exige por `expect`** que cada `className` exista literalmente em `page.tsx` — cópia que divergir reprova |
| **Navegação por teclado nos itens abertos do select** | depende de abrir o dropdown do Radix, que exige tecla/ponteiro nativos | mesma conferência manual do laço de foco |

## O que foi corrigido neste gate

| arquivo | mudança |
|---|---|
| `components/scribe/signature-panel.tsx` | `id` em 3 parágrafos de apoio; `aria-describedby` nos 3 controles (o do provedor **condicional**, para não pendurar referência); `aria-required` no CRM |

Mais os 4 consertos de layout/alvo descritos em
`icp-certillion-2-conserta-design-ruim.md`, feitos na mesma passada.

**Zero mudança de comportamento**: nenhuma linha de lógica de assinatura, estado,
ação de servidor ou fluxo. Nenhuma mudança visual.

**Verificado depois, nesta ordem** (medição por ÚLTIMO — lastro: *"número escrito
antes da última medição"*):

- `tsc --noEmit` no `apps/web` → **exit 0**
- `eslint --max-warnings 0` nos 5 arquivos tocados → **exit 0**
- `aria-describedby` reconferido no DOM real, nos **dois** ramos de `aoVivo`
- `axe` reexecutado: **0 violações** nas 4 regiões

⚠️ **Ver também** a seção final do relatório `conserta-design-ruim`: a suíte do
`apps/web` é **não determinística** hoje (falhas por timeout que mudam de arquivo
a cada execução, reproduzidas na **base limpa** — pré-existentes, não deste
gate). Isso não afeta este veredito de acessibilidade, mas afeta a leitura de
verde/vermelho de quem for fechar o sprint.
