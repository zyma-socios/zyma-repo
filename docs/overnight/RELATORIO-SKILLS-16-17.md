# Relatório - Aplicação das skills que faltavam (Épicos 16 e 17)

Data: 2026-07-21 · Branch: `feat/site-redesign`

Os Épicos 16 e 17 pediam quatro skills; só a `conserta-design-ruim` estava instalada na hora. Com `anima-ai`, `3d-wow` e `copywriting-persuasivo` agora disponíveis, este é o passe que faltava. Cada skill exige um **entregável formal** que eu não tinha produzido, e é isso que está abaixo.

Verificação: `lint` 6/6, `check-types` 7/7, `build` 3/3.

---

## 1. anima-ai — o sistema de motion que faltava

**O que a skill cobra e eu não tinha feito:** definir o sistema *antes* de animar. A frase dela é direta: "duração aleatória por elemento é a marca registrada de motion de IA". Era exatamente o meu caso: `0.55s` no reveal, `duration-200` num lugar, `0.07s` de stagger escolhido no olho em 9 chamadas.

**Tokens criados** (`packages/ui/src/styles/theme.css`, fora do par claro/escuro porque motion não depende de tema):

| Token | Valor | Uso |
|---|---|---|
| `--dur-fast` | 150ms | micro-interação: hover, focus, active |
| `--dur-base` | 250ms | transição de UI: painel, tab, dropdown |
| `--dur-slow` | 500ms | entrada de seção, reveal no scroll |
| `--ease-out` | `cubic-bezier(0,0,0.2,1)` | entra desacelerando |
| `--ease-in` | `cubic-bezier(0.4,0,1,1)` | sai acelerando |
| `--ease-hero` | `cubic-bezier(0.22,1,0.36,1)` | assinatura do projeto |
| `--stagger` | 60ms | atraso entre irmãos |

### Mapa de motion (o entregável que a skill pede)

| Elemento | Efeito | Trigger | Duração / easing | Degrau |
|---|---|---|---|---|
| Seções da home | fade + `translateY(18px)` | IntersectionObserver, 1x | `--dur-slow` / `--ease-hero` | 2 (IO, sem lib) |
| Itens de grade | o mesmo, escalonado | idem | `+ calc(--stagger * i)` | 2 |
| Camadas do hero | paralaxe de ponteiro | `pointermove` + lerp | contínuo, amortecido 8%/frame | 2 |
| Mock do produto | tilt 3D (≤5°) | idem | contínuo, amortecido | 1 (CSS 3D) |
| Ponto de gravação / onda / botão do mock | loop ambiente | autoplay | CSS keyframes | 1 |
| Hover de botão e card | elevação + cor | `:hover` / `:active` | `--dur-fast` | 1 |

**Mudanças concretas:** o reveal passou a usar os tokens; o `delay={0.07}` virou `index={i}` com o atraso vindo de `--stagger` (9 chamadas migradas em 4 arquivos); e o mobile ganhou a redução de ~70% que a skill manda (deslocamento 18px→12px, duração 500ms→350ms).

**Checklist da skill:** reduced-motion ok · só `transform`/`opacity` · tokens em tudo · mobile ajustado · conteúdo visível sem JS (provado: o HTML servido não tem `reveal-armed` nem `opacity:0`).

---

## 2. 3d-wow — eu tinha pulado degraus da escada

**Onde eu errei.** No Épico 17 decidi "sem 3D" com base no orçamento de WebGL. A parte do WebGL continua certa (a home tem 160 KB de JS; uma cena Three.js dobraria isso num site que abre no celular entre consultas). Mas eu tratei "3D" como sinônimo de WebGL e **pulei os dois primeiros degraus da escada**, sobre os quais a skill é explícita: *"CSS 3D resolve mais 3D do que parece"* e *"SVG + GSAP: NÃO pule este degrau, metade dos pedidos de 3D é melhor servida aqui"*.

### Conceito + espec (entregável que a skill pede)

- **Papel do 3D:** herói de fundo (ambiente). Um papel só na página, como manda a skill.
- **Conceito em uma frase:** *as camadas da consulta ganham profundidade conforme você se aproxima* — a rede molecular, a enzima da marca e o prontuário reagem ao ponteiro, sugerindo que há algo vivo por trás do texto.
- **Degrau escolhido:** 2 (SVG em paralaxe) para o fundo + 1 (CSS 3D com perspectiva) para o mock. **Sem WebGL, sem GSAP, sem dependência.**
- **Orçamento:** ~0 KB de JS novo (um `rAF` com lerp, ~60 linhas). Contra os < 300 KB que a skill autoriza para 3D: fica três ordens de grandeza abaixo.
- **Branding:** as camadas já são `currentColor` sobre `--primary`/`--mint`, então a cena é a identidade, não um plugin colorido.

### Os três níveis (obrigatórios pela política da skill)

| Nível | Quando | O que mostra |
|---|---|---|
| **Completo** | ponteiro fino (mouse/trackpad) | paralaxe amortecida nas 3 camadas + tilt de até 5° no mock |
| **Leve** | toque / celular | sem paralaxe (nem sensor, nem jitter); o hero fica estático |
| **Estático** | `prefers-reduced-motion`, ou JS falhando | exatamente o HTML do servidor |

**Padrões da skill respeitados:** movimento sempre amortecido (lerp de 8%/frame, nunca posição crua, que é "o que denuncia amadorismo"); pausa por `IntersectionObserver` quando sai da viewport **e** por `visibilitychange` quando a aba esconde; cleanup completo no unmount (rAF, observer, listeners e as CSS vars). Antipadrões evitados: nada de cena atrás do site inteiro (só o hero), nada de pós-processamento, nada no bundle inicial.

**Detalhe de implementação que quase quebrou o layout:** a camada do véu já usava `-translate-x-1/2` para centralizar. Aplicar `transform` nela sobrescreveria a centralização, então a paralaxe foi para um wrapper. As duas camadas SVG, que não tinham transform próprio, receberam direto, com fatores diferentes (22px na rede, 14px na enzima) para dar separação de plano.

---

## 3. copywriting-persuasivo — o módulo de público e o mapa

**O que a skill cobra:** definir o público *antes* de escrever e entregar a copy como um mapa com racional por bloco. Eu tinha escrito a copy direto. O texto em si aguenta a revisão (verifiquei contra as seis regras de ouro), mas o raciocínio nunca foi explicitado. Aqui está.

### Módulo de público-alvo

- **Quem é:** profissional de saúde dono do próprio consultório, ou sócio de clínica pequena (2 a 6 pessoas). Decide sozinho, paga do próprio bolso, não tem TI.
- **Sofisticação técnica:** média-baixa para software, altíssima na própria área. Não impressiona com "IA generativa"; impressiona com "não perco mais 40 minutos por dia digitando".
- **Contexto de leitura:** celular, entre consultas ou à noite depois do consultório. Pouco tempo, atenção fragmentada.
- **Nível de consciência (Schwartz):** *consciente do problema, comparando soluções*. Sabe que a papelada rouba tempo e já ouviu falar de transcrição por IA. Então a copy **não** começa pela dor genérica: começa pelo diferencial.
- **Objeções, na ordem em que aparecem:** (1) "a IA vai errar e a responsabilidade é minha"; (2) "onde fica a gravação do meu paciente?"; (3) "é caro?"; (4) "vou ter que aprender um sistema novo?".
- **Registro:** "você", direto, sem jargão de software. Fala de consultório, não de plataforma.

**Framework escolhido: PAS invertido.** Como o público já é consciente do problema, o site abre pela **solução** (hero) e usa o Manifesto logo em seguida para nomear a dor e criar identificação, em vez de gastar a dobra explicando um problema que a pessoa já vive.

### Mapa de copy (home)

| Bloco | Texto-âncora | Racional persuasivo |
|---|---|---|
| Hero | "Você atende. A Zyma escreve." | Duas orações curtas que dividem o trabalho entre a pessoa e o produto. Marca 2 dos 4 Us (útil + único). Sub carrega as três âncoras, inclusive o áudio descartado. |
| CTA principal | "Testar 14 dias grátis" | Ultra-específico (14 dias) e sem risco. Um CTA dominante; "Ver planos" fica em outline, subordinado. |
| Manifesto | nomeia a disputa entre a tela e o paciente | Identificação emocional logo após a promessa, quando a pessoa já sabe do que se trata. |
| Funcionalidades | "Não é só transcrição." | Mata de frente a objeção de comparação, que é o estágio de consciência deste público. |
| Como funciona | "Três passos, e acabou." | Objeção 4 (curva de aprendizado): reduz o medo de implantação. |
| Por que a Zyma | "Por que a Zyma." | Diferencial competitivo, para quem está comparando. |
| Confiança | "Feita para a responsabilidade de quem cuida." | Objeções 1 e 2 (autoria e áudio) **depois** do desejo construído, não antes. |
| FAQ | "Perguntas que sempre chegam." | Varre objeções residuais em linguagem direta. |
| CTA final | "Volte a olhar nos olhos de quem você atende." | Fecha no benefício emocional, não na feature. Preço ao lado, vindo de `PLANS`. |

**Regras de ouro conferidas:** benefício antes de característica ✓ · um CTA dominante por página ✓ · zero CTA genérico ("Saiba mais", "Enviar": nenhum no site) ✓ · **nenhum número inventado** ✓ · ritmo com frases curtas alternadas ✓.

**Pendência mantida (não é minha para resolver):** prova social. A skill diz "sem dado real, marque `[PREENCHER]`, nunca invente". Preferi não deixar placeholder visível num site que vai ao ar: o formato está pronto num comentário em `app/page.tsx` (grade de 3 cards: citação, autor, contexto), com a regra explícita de só publicar com cliente real e autorização por escrito.

---

## O que continua valendo do relatório anterior

- LCP e CLS seguem **não medidos**: o browser pane não pinta (`visibilityState: hidden`, zero entradas de paint). O que mudou aqui não altera esse quadro, e o custo adicionado é ~0 KB.
- **Não vi o resultado com os próprios olhos.** A paralaxe e o tilt dependem de ponteiro fino, então são justamente o que eu menos consigo verificar sem tela. Vale seu olhar.
