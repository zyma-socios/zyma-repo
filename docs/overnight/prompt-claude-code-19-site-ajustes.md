# Épico 19 — Site: copy, mobile e formulário de contato

> Branch: `feat/site-ajustes` (base: `dev`)
> **Skills:** `copywriting-persuasivo`, `conserta-design-ruim`, `anima-ai`. Confirme quais estão disponíveis e registre no início do relatório.
> Escopo: `apps/site` apenas. O app é o Épico 20.

Feedback do dono do produto depois de revisar o site no celular. O design e as animações foram aprovados — **não redesenhe nada**. São ajustes cirúrgicos.

---

## Bloco 1 — copy: mais curta e mais direta

O veredito foi "as mensagens estão muito longas em todo o site". Isso vale para todas as páginas, não só a home.

Exemplo do problema, no hero atual:

> "A consulta é gravada, transcrita e vira prontuário estruturado, com receita e atestado prontos. Você revisa, edita e aprova. O áudio é descartado depois do processamento."

São três frases fazendo três trabalhos diferentes num parágrafo só, e no celular ocupam cinco linhas antes do botão. O leitor decide em duas linhas se continua.

Diretrizes:

- Corte pela metade como meta, não como regra. Se um bloco não sobreviver ao corte, ele provavelmente não precisava existir.
- Uma ideia por parágrafo. O que sobrar vira bullet, tooltip, ou seção própria.
- Argumentos fortes que hoje estão diluídos no meio de frases longas merecem virar linha própria: "o áudio é descartado", "você revisa e aprova", "sem fidelidade". São os três motivos de um médico confiar, e estão escondidos.
- Não perca precisão para ganhar concisão. Nada de promessa nova, e nada que contradiga o texto legal em revisão.

Use `copywriting-persuasivo` e o módulo de público já produzido no Épico 17 (nível de consciência: comparando soluções). Revise **todas** as páginas: home, planos, sobre, contato, e os textos de rodapé.

---

## Bloco 2 — tipografia um degrau abaixo

A fonte está "um pouco elevada", especialmente no mobile. Isso é ajuste de escala, não de design.

- Reduza um degrau no corpo de texto e nos parágrafos de seção. O h1 do hero pode ficar como está, ou cair pouco.
- Use os tokens de marketing criados no Épico 17 — ajuste **o token**, não cada arquivo, senão a inconsistência volta.
- Revalide a hierarquia depois de mexer: reduzir corpo sem reduzir títulos aumenta o contraste tipográfico, o que pode ser bom ou exagerado. Olhe o conjunto.
- Mínimo de 16px no corpo em qualquer viewport (abaixo disso o iOS dá zoom em campo de formulário e a leitura sofre).

---

## Bloco 3 — mobile não está centralizado

Em telas pequenas o conteúdo não está centralizado e isso prejudica a leitura. Investigue e corrija a causa real, que pode ser mais de uma:

- padding horizontal assimétrico no container (ou um `max-w` sem `mx-auto`)
- algum elemento estourando a largura e criando scroll horizontal, o que desloca tudo
- alinhamento à esquerda herdado onde o mobile pedia centralizado

Decida conscientemente o alinhamento do hero no mobile e aplique de forma consistente em todas as seções — hoje há mistura.

**Os botões do hero também pedem atenção:** estão alinhados à esquerda com largura parcial. No mobile, CTA de largura total (ou os dois com a mesma largura) lê muito melhor. E a linha de selos ("Você é o autor do registro", "O áudio é descartado", "Sem fidelidade") está quebrando 2+1 de forma desequilibrada.

Verifique de 320px a 428px, que é onde a maioria dos médicos vai abrir.

---

## Bloco 4 — o header não tem navegação mobile

Hoje o header tem logo, alternador de tema e "Testar grátis" — **e nenhuma navegação** no mobile. Quem entra pelo celular não tem como chegar em Planos, Sobre ou Contato pelo topo.

Implemente navegação mobile (drawer ou menu) com os mesmos destinos do desktop. Requisitos:

- foco preso dentro do menu aberto, `Esc` fecha, foco volta para o botão que abriu
- `aria-expanded` e `aria-controls` corretos no gatilho
- fecha ao navegar
- alvo de toque ≥44px
- animação pelos tokens de motion do Épico 17, respeitando `prefers-reduced-motion`
- não pode empurrar layout nem causar scroll horizontal quando aberto

`apps/site/components/nav.tsx` e a referência em `C:\Users\fabio\dev\zyma-lista\components\nav.tsx` são os pontos de partida.

---

## Bloco 5 — formulário de contato funcional

A página de contato existe e o formulário não funciona. Faça funcionar com Resend.

**Referência de implementação:** `C:\Users\fabio\dev\zyma-lista\app\api\waitlist\route.ts` é exatamente esse padrão (form + route handler + Resend) e já está resolvido lá. Adapte, não reinvente. O `apps/web/lib/email.ts` mostra a convenção do monorepo, incluindo o stub que loga quando falta a key.

Requisitos:

- validação com Zod em `@repo/contracts` (nome, e-mail, mensagem, e telefone opcional)
- validação no **servidor**, não só no cliente
- anti-spam: honeypot mais rate limit por IP. Não use captcha de terceiro sem necessidade.
- estados de UI completos: enviando, sucesso, erro, com mensagem em pt-BR e sem "Error:"
- sem key configurada, cai no stub que loga — o site não pode quebrar em ambiente sem env
- `RESEND_API_KEY` e o e-mail de destino em `.env.example` e no `turbo.json`

⚠️ **Limitação que precisa estar no relatório:** o domínio ainda não foi comprado. Sem domínio verificado no Resend, o remetente tem que ser `onboarding@resend.dev` e a entrega só funciona para o e-mail da própria conta Resend. Ou seja: dá para testar de ponta a ponta agora, mas **não vai para produção** até o domínio existir e ser verificado. Deixe isso claro no relatório e deixe o `EMAIL_FROM` configurável para a troca ser só de env.

Não envie PHI nem dado sensível por esse formulário, e deixe isso explícito no texto do campo de mensagem — é canal público de contato comercial, não de suporte clínico.

---

## Verificação (DoD)

- [ ] Skills disponíveis listadas no início do relatório
- [ ] Copy revisada em todas as páginas, mais curta, sem promessa nova
- [ ] Escala tipográfica um degrau abaixo, ajustada por token, mínimo 16px no corpo
- [ ] Centralização corrigida; zero scroll horizontal de 320px a 428px
- [ ] CTAs do hero equilibrados no mobile
- [ ] Navegação mobile funcional e acessível (teclado, foco, `aria`)
- [ ] Formulário de contato enviando de verdade, com validação no servidor e anti-spam
- [ ] Limitação do domínio Resend registrada no relatório
- [ ] Regressões do Épico 17 preservadas: cadeia `?plano=`, preços vindos de `PLANS`, canonical, sitemap, OG, 1 h1 por página, banner de rascunho legal
- [ ] `pnpm lint`, `check-types`, `build` verdes pelo turbo
- [ ] Relatório em `docs/overnight/RELATORIO-SITE-AJUSTES.md`

---

## Fora do escopo

`apps/web`, financeiro, IA, ICP. E **não redesenhe** o que já foi aprovado — se algum ajuste exigir mudar layout de seção, pergunte antes.
