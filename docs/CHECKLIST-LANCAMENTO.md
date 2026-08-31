# Checklist de lançamento — Zyma

> Escrito em 22/07/2026, ao fim da série de épicos 13–26. É o mapa entre hoje e o primeiro cliente pagante.
> Regra de leitura: **um item bloqueia o lançamento ou não bloqueia.** Bloqueador é o que não pode ter cliente real sem ele. O resto é melhoria que pode entrar depois do primeiro cliente.
> Dono de cada item marcado: **[Fabio]** operacional, **[Dudu]** jurídico, **[Código]** épico ou tarefa de engenharia.
>
> ⚠️ **O recorte do PAINEL tem documento próprio**: `docs/PENDENCIAS-GO-LIVE-ADMIN.md` (16/08/2026). Ele cobre credencial do Stripe, o `grant-admin-write.sql`, as migrations pendentes, o fuso do custo medido e a retenção do áudio. Onde os dois se tocam há ponteiro, não cópia — duas listas com o mesmo item divergem na primeira vez que alguém marca só uma.

---

## A. Bloqueadores de lançamento — nada abre sem isto

### A1. Jurídico [Dudu] — o maior bloqueio, e o que depende de outra pessoa

- [ ] Cláusula de gravação de áudio e uso de IA no documento (hoje **ausente** — é o coração do produto e não está no texto). Ver `docs/overnight/03-validacao-juridica.md`, lacuna 1.
- [ ] Termo curto de consentimento de gravação (artefato **separado** do documento, mostrado no início da consulta; hoje é placeholder no código).
- [ ] Reescrever §7 (consentimento do paciente colhido pelo médico, sem cadastro do paciente).
- [ ] Transferência internacional aos subprocessadores de IA como sistemática (§4.5). **Provedor em uso agora: Claude/Anthropic** (EUA) — o texto legal precisa citar a categoria de subprocessador de IA e a transferência para os EUA. Deepgram (ASR, EUA) entra na mesma lista.
- [ ] Dados da controladora (CNPJ, endereço) e e-mail do DPO no texto.
- [ ] Decidir: transcrição bruta e rascunho da IA entram no export do paciente? (o Épico 23 vai parar e perguntar isto).
- [ ] 🔴 **`P13` — nome de paciente vai para provedor de LLM de terceiro** (assistente de IA). O dono já decidiu que **o titular será avisado**; falta o parecer sobre **contrato** (DPA, retenção zero, sem uso para treino) e **base legal**. Dossiê pronto para enviar em `docs/legal/ANALISE-JURIDICA-ASSISTENTE-IA.md`; a pergunta inteira está em `docs/specs/SPEC-ASSISTENTE-IA.json`. ⚠️ **A minimização de 21/08 NÃO responde**: só o primeiro nome sai nas ferramentas, mas a pergunta do usuário vai inteira e o termo de busca **é** o nome que ele digitou — muda volume, não natureza. **Bloqueia o go-live do assistente, não o merge dele.** ⏳ **O dono decidiu em 22/08/2026 enviar o dossiê ao Dudu quando a `SPEC-ASSISTENTE-IA` INTEIRA fechar**, não agora. ⚠️ Parecer jurídico é **relógio externo** — o piso do go-live passa a ser *(o que falta da SPEC) + (o tempo do Dudu)*, somados e não sobrepostos. O dossiê já está pronto e não depende dos sprints que faltam.
- [ ] **Controlados / RDC ANVISA 1.000/2025:** a Zyma vai atender especialidade que prescreve controlado (psiquiatria, neurologia, clínico com ansiolítico)? Se sim, a integração ao SNCR vira **requisito regulatório de lançamento**, não roadmap — e hoje o sistema emite receita sem distinguir controlado de comum. Isto decide **para quem você pode vender no dia 1**.

> Enquanto isto não volta, `NEXT_PUBLIC_TERMS_DRAFT` fica ligado e não há go-live. Consentimento colhido sobre placeholder não sustenta base legal.

### A2. Stripe [Fabio] — o único bloqueio que é código-adjacente e nunca foi tocado de verdade

- [ ] `stripe-setup.mjs` com chave **live** (o `buildPayment` já falha de propósito em produção sem os objetos criados).
- [ ] Checkout ponta a ponta com `stripe listen`, cartão de teste, webhook preenchendo `STRIPE_WEBHOOK_SECRET`. Roteiro pronto em `docs/overnight/ROTEIRO-TESTE-STRIPE.md`.
- [ ] Exercitar o **downgrade agendado** de verdade — é o caso mais difícil da régua, envolve o relógio do Stripe, e está testado só contra o Neon, não contra o Stripe.
- [ ] Gate reagindo a cancelamento e falha de pagamento (o roteiro cobre; nunca foi rodado ao vivo).
- [ ] **Inscrever o endpoint de produção no evento `charge.refunded`** (sprint 14/D74). O código está implementado e testado — é ele que faz um estorno feito no Stripe virar linha no histórico de cobrança do cliente. Sem a inscrição, o painel **continua dizendo "duplicada"** para uma fatura já devolvida, e o `PLAYBOOK-cobranca-duplicada.md` manda conferir exatamente isso no passo 3 da seção 4. ⚠️ **Falha silenciosa e assimétrica**: o dinheiro volta de qualquer jeito (o Stripe é a fonte da verdade), o que se perde é a nossa escuta — e a reação natural de quem não sabe disso é **estornar de novo**, que é o erro mais caro dos dois. Os outros eventos assinados estão em `HANDLED_EVENTS` (`packages/core/src/adapters/stripe-payment.ts`); confira a lista inteira contra o dashboard na mesma sessão.
- [ ] Customer Portal em **live** reduzido a cartão e faturas (o test já está; o `stripe-setup.mjs` pode fixar isso no código — ver `guia-stripe-customer-portal.md`).
- [ ] Cupom FUNDADOR aplicável no checkout.
- [ ] **Confirmar em test mode que promotion code duplicado devolve `resource_already_exists`.** O `createCoupon` do painel (sprint 4) traduz esse erro do Stripe num **409 em português** e nunca deixa a string crua do SDK atravessar — mas hoje isso está provado **só contra dublê**. O caminho da **pré-checagem** (ler antes de criar) está exercitado; o que **não** está é o caminho da **corrida**: dois submits simultâneos em que a pré-checagem passa nos dois e é o POST que colide. Se o Stripe mudar o `code` desse erro, o 409 vira 502 genérico e a pessoa lê "não foi possível criar" no lugar de "escolha outro código". **Como fechar:** com a chave de teste, criar um cupom pelo painel e tentar criar outro com o **mesmo código** — a mensagem esperada é "Já existe um cupom com o código X. Escolha outro código.", e nenhuma variante em inglês.

> **Sete verificações do sprint 4 do painel (cupons) esperam a mesma sessão de Stripe ao vivo.** Elas são acceptance criteria `Manual:` e o roteiro passo a passo mora na SPEC — `sprints[3].avaliacao_do_evaluator.nao_executado` em `docs/specs/SPEC-ADMIN-OPERACAO.json`. Não estão copiadas aqui de propósito: **o sprint fica em `review` até serem rodadas**, e duas cópias do roteiro divergiriam. Aproveite a mesma sessão dos itens acima — a chave é a mesma.

### A3. Canais e identidade [Fabio]

> ⚠️ Os quatro itens abaixo foram escritos em 22/07 citando `zymamed.com.br`. Em 07/08 o domínio em uso real é **`zymaclinic.com.br`** — já na Cloudflare (Email Routing ativo), já verificado no Resend (`send.zymaclinic.com.br`), `EMAIL_FROM=naoresponda@zymaclinic.com.br`, `suporte@` e `contato@` roteados. Não risquei os itens porque não confirmei se `zymamed.com.br` ainda importa por outro motivo (redirect, marca reservada) — conferir e apagar o que já não se aplica.

- [ ] Domínio `zymamed.com.br` (~R$40/ano) comprado; `dashboard.zymamed.com.br` apontado. Impacta o envio de e-mail de toda a plataforma.
- [ ] E-mails `privacidade@` e `contato@zymamed.com.br` — já impressos no site e no texto legal. **Não precisa pagar caixa por endereço:** use aliases com encaminhamento para uma caixa só (o **Cloudflare Email Routing é grátis** e faz exatamente isso). Assim os dois endereços dedicados existem e caem numa inbox monitorada — mais barato que a ideia de um `company@` único, e melhor, porque o texto legal referencia `privacidade@` como canal do DPO.
- [ ] Formulário de contato: trocar `EMAIL_FROM` para o domínio verificado no Resend (hoje preso em `onboarding@resend.dev`, que só entrega para a própria conta).
- [ ] `RESEND_API_KEY` de produção configurada.
- [ ] **DMARC de `zymaclinic.com.br` em `p=reject` antes do primeiro cliente** (hoje `p=none` — só monitora, não bloqueia nada). Sem isso, qualquer um pode mandar e-mail se passando por `@zymaclinic.com.br` e o provedor do destinatário entrega do mesmo jeito. ⏳ **EM ANDAMENTO desde 31/08/2026**: cadastro no Postmark DMARC Digests feito, TXT do `rua=` editado na Cloudflare, Postmark verificando o DNS (até 24h). Ainda em `p=none` — o relógio de ~2+2 semanas de relatórios limpos só começa a contar depois da verificação. Rotina:
  - [ ] Trocar `rua=mailto:zymamed@gmail.com` por um analisador de relatório (Postmark DMARC Digests ou URIports, grátis) — os XMLs brutos não são legíveis à mão.
  - [ ] Confirmar nos relatórios que o SPF do **root** `zymaclinic.com.br` (hoje só `include:_spf.mx.cloudflare.net`, não cobre o Resend) não está quebrando o alinhamento do `EMAIL_FROM=naoresponda@zymaclinic.com.br` — se estiver, o DKIM tem que estar cobrindo sozinho, e é isso que os relatórios provam.
  - [ ] Duas semanas de relatórios limpos → subir para `p=quarantine`.
  - [ ] Mais uma rodada limpa → `p=reject`. **Isto é o item que bloqueia o go-live**, não o `p=none` em si.

### A4. Segurança de banco [Fabio, curto]

- [x] Confirmar que a senha do papel `zyma_app` foi criada — ✅ **31/08/2026**: `db:check-grants` rodou contra produção e provou os grants reais nas 18 tabelas do allowlist.
- [x] Rotação do owner do Neon — ✅ **31/08/2026, feita pelo dono** (motivada por um vazamento acidental da senha antiga num comando de diagnóstico; risco fechado).

### A6. 🔴 A assinatura ICP nunca foi vista funcionando [precisa de um MÉDICO]

> ⬆️ **28/08/2026 — O TÍTULO FICOU MEIO DESATUALIZADO, e a nuance importa (D78).** Foi pedido um
> **certificado de teste ao PRÓPRIO FORNECEDOR** (e-Sec/Certillion), em vez de começar pela busca de um
> médico. ⏳ **Pedido EM VOO** — enviado pelo JV em 28/08, sem resposta.
>
> ☠️ **Isso parte este bloqueio em dois, e só um deles pode cair sem médico:**
> **(a) técnica** — o `/oauth/signature` contra a API real e o tempo real da assinatura (o
> `SIGNATURE_TIMEOUT_MS` de 120s é CHUTE, e o sprint 4 o consome). Um certificado do fornecedor fecha.
> **(b) produto** — *"um médico assinou uma receita de verdade e o PDF valida como ICP-Brasil"*. Se o
> certificado for de homologação, o `validar.iti.gov.br` pode recusá-lo, e esta metade segue precisando
> do médico. A pergunta foi feita no e-mail.
>
> ⛔ **Quando o certificado chegar, marque a metade que ele PROVAR — não o item inteiro.**


> Acrescentado em 24/08/2026, no sprint 1 da `SPEC-ICP-CERTILLION`. Este item
> existe porque um adiamento sem gancho vira nunca — e o que está adiado aqui é
> a única prova de que o produto assina de verdade.

- [ ] **Um médico com certificado ICP assina um documento de teste, ponta a ponta, contra a API real.**
- [ ] **Esse PDF passa em `validar.iti.gov.br`** (ou no Adobe Reader) como assinatura ICP-Brasil **válida** — com **print** anexado ao relatório do gate.
- [ ] **O tempo real da assinatura é medido** e gravado em `SIGNATURE_TIMEOUT_MS` (`packages/core/src/adapters/certillion-signature.ts`), com a data no comentário. Hoje o valor é um **teto de segurança de 120 s, não uma medição** — e o sprint 4 consome essa constante.
- [ ] 🔴 **Contar, EM PRODUÇÃO, quantos documentos já foram assinados** — e decidir o backfill a partir do número.

  > Acrescentado em 25/08/2026, no sprint 2. Vem do achado **A3** do gate
  > `testar-sistema:features`, e está aqui em vez de só no relatório do gate
  > porque o relatório tem 2.175 linhas e ninguém o relê no go-live.

  A consulta (somente leitura, roda com o bloco `#Prod` do `packages/db/.env`
  descomentado — e **comentado de volta na mesma hora**):

  ```sql
  SELECT count(*) FROM "Document"        WHERE "signedPdfKey" IS NOT NULL;
  SELECT count(*) FROM "ProntuarioEntry" WHERE "signedPdfKey" IS NOT NULL;
  ```

  **O critério, decidido de antemão para ninguém interpretar o número depois:**

  - **Soma = 0** → o item MORRE aqui. Não há acervo a marcar, e o
    `signatureAdapter` nulo do sprint 2 não engana ninguém. Em `dev` a
    contagem é **0 de 303** documentos (medido pelo gate em 25/08/2026).
  - **Soma > 0** → **backfill ANTES do go-live**, marcando as linhas assinadas
    existentes como `signatureAdapter = 'mock'`. ☠️ Nenhuma assinatura real
    jamais aconteceu neste produto (a D60 diz por quê: a Zyma não tem
    certificado), então toda assinatura pré-existente É de mock — e sem a
    marca ela passa a **parecer válida** no instante em que a Certillion real
    entrar no ar. Quem descobriria é o farmacêutico.

  ⚠️ **Não faça o backfill "por precaução" sem contar.** Se por algum motivo
  houver assinatura real antiga, carimbá-la de teste inverte o erro para o
  lado pior: um documento válido anunciado como sem validade.


☠️ **POR QUE ISTO É BLOQUEIO E NÃO "seria bom".** O passo `/oauth/signature` —
o único que produz assinatura, e o único que **cobra** — **nunca falou com a API
real**. Todo o resto foi provado com `fetch` injetado, e dublê confirma a forma
que *nós* escrevemos, nunca a que o fornecedor entrega. É, palavra por palavra,
a dívida que a **D50** aponta na BRy: *"228 linhas que nunca foram exercitadas
contra API real"*. Lançar sem fechar isto é repetir o erro com outro fornecedor.

⚠️ **A Zyma não pode fazer isso sozinha, e isso não muda com esforço.** A
credencial que temos (`CLIENT_ID`/`SECRET`) autentica o nosso **servidor**;
certificado identifica a **pessoa** que assina e é emitido por um PSC. Não
existe versão "da empresa" que sirva — seria e-CNPJ, e receita médica assinada
por CNPJ não é receita. Registrado como **D60**.

✅ **O candidato natural é um médico do beta**: ele precisa de certificado para
usar o produto de qualquer jeito. Se for o certificado gratuito do CFM (AC
Valid, produto **VIDaaS**), a mesma rodada responde de quebra a pergunta que
está aberta com o fornecedor — se o PSC cobra por fora (gap **G2**).

⚙️ **Como rodar quando houver médico**: `pnpm --filter @repo/core certillion:smoke -- --confirmo`
(gasta **1 assinatura real**). Sem certificado, o `--ate-upload` já exercita a
credencial, a lista real de PSCs e o multipart, sem gastar nada — e vale rodar
antes, para não descobrir divergência de payload com o médico esperando.

#### A6.1 Primeiros testes do documento verificável — sprint 3 [Fabio, ~15 min]

> Acrescentado em 27/08/2026, no fechamento do sprint 3 da `SPEC-ICP-CERTILLION`.
> O dono **dispensou** os dois criteria abaixo para o evaluator poder fechar o
> sprint, aprovando-os por decisão e diferindo a execução para cá. Registrado em
> `sprints[2].dispensas_do_dono` da SPEC.
>
> ☠️ **Isto não é "o teste passou" — é risco aceito.** A distinção importa porque
> a lição mais cara deste sprint (B432/D68) foi um registro que AFIRMAVA algo não
> verificado: seis gates aprovaram um rodapé dizendo "assinado digitalmente"
> antes de existir assinatura, porque todos conferiram se a frase EXISTIA e
> nenhum se ela era VERDADEIRA.

⚠️ **A premissa da dispensa estava errada, e é boa notícia: nenhum dos dois
precisa de certificado ICP.** O dono dispensou acreditando que precisaria assinar
um documento primeiro. Não precisa — os dois são fecháveis em minutos, sozinho,
sem depender de médico nem de PSC. O que precisa de certificado é o **A6 acima**
(assinatura real, D60), que é outro bloqueio e continua de pé.

- [ ] **AC-3.2.3 — QR escaneado por celular real abre a rota certa.**
  O QR é impresso na **emissão**: todo documento nasce `NAO_ASSINADO` com o QR já
  na página (medido pelo gate `conserta-design-ruim`). Então: emita uma receita,
  imprima, aponte a câmera.
  ⚠️ **O roteiro MUDOU e a versão antiga não serve**: desde a D68 o QR fica **só
  na ÚLTIMA página** — o evaluator confirmou que um documento de 5 páginas traz
  **1** QR. Use receita de **2–3 páginas** impressa, senão você testa o caso
  fácil e o de continuação fica sem prova.
  ⚠️ O gate de mutação notou que **nada afere legibilidade** do QR: `scale: 1`
  sobrevive à suíte. Este teste humano é a única prova de que ele lê.
- [ ] **AC-3.3.2 — protocolo válido abre a página em janela anônima.**
  Abra a URL do QR numa janela anônima. O equivalente automatizado **já passa**
  (AC-3.3.1: `curl` sem cookie devolvendo 200, medido SERVINDO, com `/dashboard`
  como controle dando 307). O que falta aqui é só o navegador de verdade.

**Seguem abertos e NÃO foram dispensados**: `AC-3.2.6` e `AC-3.3.6` (375px +
passada de acessibilidade).


#### A6.2 A passada humana do painel de assinaturas — sprint 4 [Fabio, ~15 min]

> Acrescentado em 29/08/2026, no fechamento do sprint 4 da `SPEC-ICP-CERTILLION`.
> Registrado em `sprints[3].dispensas_do_dono` da SPEC.
>
> 🙋 **`AC-4.3.13` foi DISPENSADO PELO DONO em 29/08/2026, SEM EXECUÇÃO** —
> aprovado por decisão dele, não por teste que passou.
> ☠️ **Risco aceito, não teste que passou.** Mesma régua da A6.1: quem lê "done"
> daqui a seis meses precisa distinguir o que foi medido do que foi aceito.

✅ **O que os gates JÁ cobriram** (três rodadas de `acessibilidade` em Chrome
real, não em jsdom): `axe` limpo em 6 estados, com defeito plantado e visto —
o instrumento foi aferido · associação `for`/`id` provada por âncora · os três
botões antes idênticos agora distintos, com WCAG 2.5.3 respeitado nos 6 ·
resgate de foco em 4 cenários · 9 paradas de tabulação na ordem do DOM.

🔴 **O que a dispensa deixa DE FORA — ninguém mediu, e nada disso sai de suíte:**

- [ ] **Leitor de tela real** (NVDA no Windows ou VoiceOver no Mac/iPhone). O
  gate declarou que **não afirmaria** como `14:42` é falado sem ter um na mão —
  o desempate do rótulo depende disso ser inteligível em voz.
- [ ] **Dedo em aparelho de verdade, a 375px.** O alvo de 44px foi medido por
  `elementFromPoint`, não por toque. ⚠️ E o `Checkbox` do DS continua a 20px
  fora deste painel (**B463**).
- [ ] **`:focus-visible` com a aba em foco do sistema.** Na bancada
  `document.hasFocus()` é `false`, e o anel de foco é justamente o que muda aí.
- [ ] **`prefers-reduced-motion` ligado de verdade** no sistema operacional.

### A5. Deploy [Código + Fabio]

- [x] **TRÊS projetos na Vercel** (a lista original só previa dois — o admin não existia ainda quando isto foi escrito): site no domínio raiz, `web` em `dashboard.`, e ✅ **31/08/2026: `admin` criado e deployado em `admin.zymaclinic.com.br`**, primeiro login funcionando (2FA/TOTP provisionado).
- [x] Envs de produção nos três — confirmado no ar após o deploy de 31/08.
- [x] Migrations aplicadas em produção via `migrate deploy` — ✅ **31/08/2026**: as quatro pendentes do ICP (sprints 3–5) + o `grant-admin-write.sql` (inclusive o GRANT novo de `SignatureAttempt` para `zyma_admin`) foram aplicadas. `migrate status` conferido antes de aplicar, como o item 🙋 abaixo pedia.

  > 🔴 **BLOQUEIO DE DEPLOY DO ÉPICO ICP — quatro migrations e um GRANT estão em DEV e não em produção, e DUAS delas derrubam TODA assinatura.** Escrito aqui em 29/08/2026, no fechamento do sprint 4 da `SPEC-ICP-CERTILLION`, porque a linha genérica acima nunca nomeou nenhuma — e migration que ninguém nomeia é migration que ninguém confere. **Atualizado em 30/08/2026** no fechamento do sprint 5: entraram a quarta migration e a linha do GRANT.
  >
  > | Migration | Sprint | O que quebra sem ela em produção |
  > |---|---|---|
  > | `20260826150000_document_verification_protocol` | 3 | O documento nasce sem protocolo de verificação; a rota pública `/verificar/[protocolo]` não tem o que ler. |
  > | `20260828120000_signature_attempt_e_trava_da_corrida` | 4 | Não existe a tabela `SignatureAttempt` nem `ProntuarioEntry.signingStartedAt`: **toda chamada de assinatura falha na primeira escrita**, e a trava que impede editar o prontuário durante a assinatura não existe. |
  > | `20260829130000_signature_attempt_trava_do_ato_cobrado` | 4 | Falta `SignatureAttempt.signingStartedAt` — a coluna da **trava do ato cobrado**. Sem ela, ou a assinatura falha na escrita, ou (se o código tolerasse) duas requisições concorrentes no mesmo documento **cobram duas assinaturas ICP-Brasil reais**, medido contra o Postgres: `linhas=1 · ASSINAR=2`. Na Certillion não há sandbox — toda assinatura é real e cobrada. |
  > | `20260830150000_max_signatures_per_month_e_consumo_global` | 5 | Duas coisas, e as duas doem. **(1)** Sem o seed de `max_signatures_per_month` em `PlanEntitlement`, **`podeAssinar` LANÇA e TODA assinatura falha** — o teto ausente é tratado como *fail-closed* de propósito (teto que some não pode virar "ilimitado": assinatura custa por unidade e a margem seria negativa). **(2)** Sem a view `signature_monthly_consumption`, o **disjuntor global** (`SIGNATURE_MONTHLY_HARD_CAP`, D57) não tem o que somar — e a soma feita direto na tabela pelo `zyma_app` devolveria a fatia da própria clínica **ou ZERO sem erro nenhum**, que é um gate sempre aberto. |
  >
  > 🔴 **E NÃO É SÓ MIGRATION: falta um GRANT.** `packages/db/prisma/sql/grant-admin-write.sql` ganhou `GRANT SELECT ON "SignatureAttempt" TO zyma_admin` (sprint 5, feature 5.2). **Sem ele, o painel `/financeiro/assinaturas` mostra ZERO — sem erro, sem aviso, sem log**: é a armadilha do RLS descrita no `AGENTS.md` (papel errado não dá 403, dá vazio). ⚠️ O arquivo é aplicado à parte do `migrate deploy` — quem rodar só as migrations **não leva esta linha**.
  >
  > ⚠️ **As quatro são aditivas** (`ADD COLUMN`/`CREATE TABLE`/`CREATE VIEW`/`INSERT ... ON CONFLICT DO NOTHING`, nenhum DROP, nenhum backfill), então a ordem é a natural do `migrate deploy` e o rollback de cada uma está escrito no cabeçalho do próprio `.sql`. ✅ O seed da quarta usa `ON CONFLICT DO NOTHING`: um teto já editado pelo painel **nunca** é sobrescrito por replay de migration.
  >
  > 🙋 **As migrations do ICP anteriores a estas (`20260824160000`, `20260825120000`, `20260826120000`) não têm registro de aplicação em produção em documento nenhum.** Não estou afirmando que faltam — estou afirmando que **ninguém escreveu que foram**. Antes do deploy, rodar `migrate status` contra produção e decidir pelo que ele responder, nunca pela memória.
  >
  > **Como aplicar** (rotina completa no `AGENTS.md`, seção "Dois bancos Neon"): descomentar o bloco `#Prod` em `packages/db/.env` → `pnpm --filter @repo/db migrate:prod ep-solitary-paper-acgp34ew` → **comentar o bloco de volta na mesma hora**. Um `migrate deploy` aplica TUDO que está pendente de uma vez.

- [ ] Confirmar `dev-storage` ausente do build de produção (Épico 15 provou; reconfirmar no deploy real).

---

## B. Fila de código restante (rodar em ordem, cada uma mergeada antes da próxima)

> ⚠️ **AUDITADA POR CÓDIGO EM 20/08/2026** (`docs-writer`). Esta fila estava mentindo: **cinco dos seis épicos já estavam em `main` desde 21–22/07/2026** e nunca foram marcados. A lista foi escrita em 22/07, no meio da própria série que a executou, e ninguém voltou nela. **Cada `[x]` abaixo tem arquivo citado** — quem duvidar abre o arquivo, não refaz a busca. O único que continua `[ ]` é o 24, e ele está `[ ]` **por medida, não por falta de busca**: o núcleo existe e três peças nomeadas faltam.

1. [x] **Épico 23** — exportação clínica (portabilidade LGPD). **FEITO** (`b85425a`, 21/07, em `main`). Escopo paciente **e** clínica, com job assíncrono e expiração: `packages/db/prisma/schema.prisma:1699` (`model ClinicalExportJob`) · `apps/web/lib/export-package.ts:50,81` (ZIP real via `fflate`; JSON aberto + PDF + FHIR) · `apps/web/app/api/worker/export/route.ts` (QStash assinado) · UI em `apps/web/components/ajustes/clinic-export-card.tsx` e `components/pacientes/export-record-button.tsx`. ⚠️ **Sobra uma pendência REAL e ela não é de código**: o lifecycle do S3 sobre o prefixo `exports/` continua não configurado — está na seção C, não aqui.
2. [x] **Épico 18, Bloco 2** — despesa recorrente. **FEITO** (`f90f623`, 21/07, em `main`). ⚠️ **A justificativa antiga desta linha era FALSA e por isso saiu**: dizia *"sem ela o ponto de equilíbrio mostra zero"* — o ponto de equilíbrio é alimentado exatamente pelas recorrentes, em `apps/web/app/(app)/financeiro/page.tsx:477` (`where: { type: "DESPESA", recurring: true, … }`) → `:486` `fixedCostCents` → `:500` `computeBreakEven`. O modelo é **flag + série no ledger**, não uma tabela `RecurringExpense` (`schema.prisma:1244` `recurring Boolean`, `:1219` `groupId`) — é por isso que procurar pelo nome do modelo não acha. Expansão idempotente em `packages/core/src/finance/recurrence.ts:13`. **Lacuna literal contra o prompt**: não existe recorrência **sem fim** (teto de 24 meses, `packages/contracts/src/financeiro.ts:209`, série materializada na criação). É polimento, não o bloco.
3. [x] **Épico 22** — checklist de primeiros passos. **FEITO** (`4dc54c8`, 21/07, em `main`). `apps/web/lib/first-steps.ts:61` (7 passos **derivados do banco**, não de flag manual, e filtrados por permissão) · dispensa persistida em `UserPreference` (`schema.prisma:1347`) · UI em `components/dashboard/first-steps.tsx` e retomada em `/ajuda`.
4. [ ] **Épico 24** — observabilidade. ⚠️ **PARCIAL — o núcleo está feito e em uso; três peças faltam.** ✅ Sentry nos **três** apps (`apps/{web,admin,site}/instrumentation.ts`), com `onRequestError` capturando Server Actions e Server Components, `tracesSampler` por rota, e Session Replay **deliberadamente desligado** porque a tela tem prontuário · logger estruturado com scrubbing de PHI (`packages/core/src/observability/{logger,scrub}.ts`, com teste) · health check em web e admin (`app/api/health/route.ts`) · adoção real em ~15 arquivos de produção, não só a infra. ❌ **O que falta, medido**: (a) `apps/web/app/(app)/error.tsx:16-18` ainda faz só `console.error` — **o erro de rota não chega ao Sentry**, e o arquivo é anterior ao épico, que passou sem tocá-lo; (b) **nenhum app tem `global-error.tsx`** e o `apps/admin` não tem error boundary nenhum; (c) sem métricas/alertas versionados, e **ninguém chama `/api/health` de forma agendada**.
5. [x] **Épico 25** — acessibilidade. **FEITO** (`5713a7c`, 21/07, em `main`), com as **três** provas: código (`packages/ui/src/styles/theme.css:99,190` anel de foco corrigido · `:481` alvo de toque 44px em 13 call sites · `button.tsx:94` `aria-disabled` em vez de `disabled` · `form.tsx:157` `role="alert"` · skip link nos três apps), **relatório do PRODUTO** (`docs/overnight/RELATORIO-ACESSIBILIDADE.md`, que audita `apps/web` — kanban, agenda, toast) e **trava no CI** (`packages/ui/test/a11y.test.tsx`, `axe-core`, com dois testes negativos que provam que o axe acusa). ⚠️ **Não confunda com os gates numerados de `docs/gates/`**: `4,5,9,12,13,14-acessibilidade.md` são do **`apps/admin`**; gate do painel não prova o épico do produto. ⚠️ **O que o épico NÃO alcançou** (é o que a frase *"audita as telas novas"* quer dizer hoje): telas criadas **depois** de 21/07 — `estoque`, `suporte` e `financeiro` reformulado — **não têm gate de a11y**. Isso é trabalho novo, não este épico. ✅ **As telas do assistente saíram desta lista em 22/08/2026**: o sprint 4 da `SPEC-ASSISTENTE-IA` rodou gate de acessibilidade próprio (`docs/gates/assistente-ia-4-acessibilidade.md`, 🟢) e gate de design (`assistente-ia-4-conserta-design-ruim.md`, 🔴 → 🟢).
6. [x] **Épico 26** — metadata/SEO. **FEITO e CONFIRMADO** (`d7c11f9`, 21/07, em `main`) — a linha mandava "confirmar no relatório" e a confirmação é esta. Dashboard com `noindex` em **duas camadas**: meta em `apps/web/app/layout.tsx:37-45` e `apps/web/app/robots.ts:21` (`disallow: "/"`). ☠️ **O detalhe que prova cuidado real e que ninguém deve desfazer**: `apps/web/proxy.ts:59` exclui `robots.txt|sitemap.xml|manifest.webmanifest` do matcher do middleware — sem isso o `robots.txt` responde 307 para o login e o crawler **nunca lê a regra**. `apps/site` tem sitemap gerado do filesystem, JSON-LD e OG. Relatório: `docs/overnight/RELATORIO-METADATA-SEO.md`. **Única fresta**: `apps/admin` tem o meta `noindex` mas **não tem `robots.ts`** — menor (não é exposto), e é exatamente o cinto que o `web` pôs junto com o suspensório.
7. [ ] Polimento herdado: 7 `InfoHint` restantes, `MetricCard` unificado, resumo mensal por categoria. ⚠️ **Não auditado nesta passada** — continua `[ ]` por falta de verificação, não por prova de ausência.

> ~~A fatia 3 do Épico 21 (downgrade/assentos/cancelamento) **já foi feita** — só a tela de cancelamento depende do Épico 23 para não prometer exportação que não existe.~~
> ✅ **A dependência ACABOU** (conferido em 20/08/2026): `apps/web/components/ajustes/cancel-dialog.tsx:106-109` manda usar *"Exportar o acervo da clínica"* **nesta mesma página**, e o card existe de fato em `app/(app)/ajustes/cobranca/page.tsx:615`. A promessa é verdadeira. Há até o caso pensado do **admin sem papel clínico** — quem cancela e não veria o botão — explicado em `cobranca/page.tsx:626-643`.

---

## C. Não bloqueia, mas trate cedo

- [ ] **Integrar o lembrete por WhatsApp do JV** [Código, com o JV]. Está **pronto e testado por ele** — lembrete antes e depois da consulta, com interatividade para remarcar. Nas branches `feature/whatsapp-lembretes` e `feature/whatsapp-embedded-signup`, **não mergeado de propósito**. ⚠️ As branches adicionam colunas (`Appointment.updatedAt`, `Consent.scope`/`revokedAt`) via **SQL cru + `db:rls`**, não por migration — os dois arquivos estão em `packages/db/prisma/sql/`. Mergear como está **reintroduz o drift banco↔repo que o Épico 15 eliminou**. Ao integrar: converter os dois SQLs em migrations versionadas, e reconciliar as branches (que saíram de um estado anterior) com tudo dos Épicos 13–27. A integração é a parte cara, não o feature.
- [x] **Rate limit em memória → Upstash Redis** [Fabio decidiu antecipar]. ✅ **FEITO em 31/08/2026** (B10), nos DOIS apps (`admin` e `web`), não só no painel de cupons — 42 call-sites no total, cada um com `kind: "read"|"write"` (fail-closed em dinheiro/segurança, fail-open com aviso em leitura degradável). O teto agora vale entre instâncias de verdade. Duas rotas (`share.ts` do link público, `signature.ts:auth` do handshake com o PSC) viraram fail-open por decisão explícita do dono, ciente da consequência registrada em cada comentário do código. Mesma raiz do **B38** e do **B45**.
- [ ] **Aprovação da API da Meta** [JV, prazo externo]. Teste com mensagem real depende de aprovar o texto do lembrete e ter um número dedicado na Meta — leva dias. Mesmo relógio externo da BRy. Lembrete é pós-MVP e não bloqueia o lançamento, mas o relógio já corre.
- [ ] **Arquitetura do WhatsApp** [decisão, reunião]. Número próprio da Zyma vs. por clínica, e como fica o token. O JV tem as opções documentadas — decidir na reunião.
- [x] **`CRON_SECRET` na Vercel — o agendador da purga** [Fabio]. ✅ **Criada pelo dono em 22/08/2026**, declarado por ele na sessão. 🙋 **AINDA marcado por declaração, não por medição** — o primeiro deploy real de produção aconteceu em 31/08/2026 (o mesmo que subiu o rate-limit/Upstash), então a prova abaixo já é RODÁVEL agora — ninguém rodou ainda:
  ```bash
  curl -H "Authorization: Bearer $CRON_SECRET" "$URL/api/worker/purge-assistant?ensaio=1"
  ```
  Resposta `200` com `{"ensaio":true, ...}` = a fiação está de pé e nada foi apagado. `401` = a env não chegou na função. O agendador **existe** desde 22/08/2026 (B415): Vercel Cron diário às 06:00 UTC (**03:00 em Brasília**) chamando `/api/worker/purge-assistant`, que itera as clínicas e purga sob `withTenant`. ☠️ **A rota falha FECHADA**: sem `CRON_SECRET` ela responde 401 e não purga nada — e isso é **silêncio do ponto de vista do produto**, porque nada quebra e nada avisa; a conversa simplesmente passa dos 30 dias que a tela promete. ⚠️ O cron só passa a existir num deploy de **produção**, porque ele vive no `vercel.json`. Conferir depois de setar: `curl -H "Authorization: Bearer $CRON_SECRET" "$URL/api/worker/purge-assistant?ensaio=1"` — o `ensaio` conta sem apagar.
- [ ] **Prontuário órfão de médico desativado** [Código]. A trava de autoria do Épico 14 significa que rascunho pendente de quem foi desativado fica preso para sempre. Uma hora a gestão precisa reatribuir ou arquivar. Consequência real da decisão, não bug.
- [ ] **Campo `notes` do agendamento** [Código + Dudu]. É texto livre que na prática carrega queixa/motivo (dado clínico), e a recepção lê e escreve. Separar "motivo do agendamento" (curto, não clínico) do que é prontuário.
- [ ] **Migração financeiro v1→v2 em produção** com `--apply` [Código]. Sem dado real ainda; caminho seguro existe desde o Épico 15.
- [ ] **Lifecycle no S3 sobre `exports/`** [Fabio]. O expurgo pela aplicação depende de alguém abrir a tela de status.
- [x] **Lifecycle no S3 sobre `tmp-audio/` — ✅ ATIVA, confirmada no console pelo dono em 17/08/2026** [Fabio]. Bucket **`zyma-prod-storage`**, regra **`audio-cycle`**, habilitada, prefixo `tmp-audio/`, **expira em 1 dia** (multipart incompleto também). ⚠️ **Este item não estava sendo rastreado aqui** — só `exports/` estava, e ela é o **único** freio de retenção de áudio quando a invocação do worker morre por estouro de `maxDuration` (medido no gate `3-testar-sistema-falhas.md`). O prefixo bate com o que produção escreve (`apps/web/lib/actions/scribe.ts:563`), conferido. ✅ **As duas perguntas de PHI que sobravam FECHARAM no mesmo dia**, com resposta do dono: o `zyma-prod-storage` **não tem versionamento** (logo a regra apaga de verdade, sem *delete marker* a sobreviver — B365 fechada) e **existe bucket de dev com as mesmas configurações** (a cobertura vale nos dois ambientes — B366 fechada). ⚠️ **Habilitar versionamento neste bucket no futuro reabre o furo** e obriga acrescentar expiração de versões desatualizadas à regra.
- [ ] **Anel de foco reforçado** [Fabio decide]. Mudança visível de design aprovado; uma linha por tema se achar demais.
- [ ] **Prova social do site** [Fabio]. Formato pronto no código, conteúdo pendente de cliente com autorização.
- [ ] ~~**BRy / ICP**~~ ⛔ **CADUCOU (D50, 20/08/2026): o fornecedor é a Certillion, não a BRy** — e o adapter da BRy saiu do código em 24/08. As credenciais de integração **já chegaram** (20/08). O que continua pendente com o fornecedor são **dois e-mails**, e nenhum deles é o de contratação inicial: (1) o **aval por escrito** para usar a credencial de integração em produção — a proposta assinada diz o contrário, e acordo verbal não sustenta operação com dado de saúde (**D57**, gap **G3**); (2) **quem paga a franquia do PSC** — o médico, na conta dele, ou nós, repassado na fatura? A doc técnica diz que é do médico (base da **D58**), a proposta comercial abre as duas portas, e a resposta muda a copy da feature 2.3. ⚠️ O bloqueio de *código* virou o **A6** acima, que precisa de um médico.

---

## D. Coisas que ninguém verificou — precisam de um par de olhos humano

Atravessam vários épicos. Não são bugs conhecidos; são pontos cegos do ambiente desta série.

- [ ] **Nada foi visto em tela.** Todo o design dos Épicos 16–26 foi validado por tipos, testes, lint, build, HTML servido e contraste calculado — nunca por olho. Site e app precisam de uma passada visual real, nos dois temas, no celular.
- [ ] **LCP e CLS nunca foram medidos** (o browser pane não pinta). Medir em produção com domínio.
- [ ] **Gates de ADMIN puro** provados por teste unitário, não por request (não há conta ADMIN pura com senha conhecida). Criar uma e passar o olho.
- [ ] **Stripe nunca exercitado ao vivo** (ver A2). Tudo na cobrança está testado contra o Neon, não contra o Stripe.
- [ ] **Bundle FHIR nunca validado no HL7 Inferno** (validador oficial). Passa no teste próprio; passar no teste próprio não é passar no Inferno. Rodar antes de dizer "FHIR" para qualquer cliente.

> Padrão dos quatro itens acima: **código que passa no teste próprio e nunca encostou na ferramenta oficial** — tela real, Lighthouse, `stripe listen`, Inferno. Não é descuido do agente, é limite do ambiente desta série. Cada um exige um par de olhos ou uma ferramenta externa que só roda fora daqui.

### D6. Auditoria de UI/UX e acessibilidade do `apps/web` — SPEC-WEB-SITE sprint 6 (fechada 2026-08-04)

> LBI/acessibilidade é exposição regulatória num produto de saúde; por isso o resultado da auditoria fica registrado aqui, não só na SPEC.

**Fechado pelo evaluator como DONE (release) com ressalvas registradas.** O que a auditoria **cobriu e resolveu** (verificado em código + teste, não só relatório):

- **Acessibilidade estrutural**: B36 (diálogos devolviam foco ao `<body>` ao fechar — 26+ telas) corrigido no **primitivo** (`packages/ui/src/use-restore-focus.ts` em `dialog` + `alert-dialog`), com teste de regressão e sabotagem. Combobox conforme APG (um só `role`), headings corrigidos (MethodChooser `<p>`→`<h3>`), alvos de toque 44px, anel de foco `ring-[3px]` (fecha o item de "anel de foco reforçado" da seção C).
- **Contraste WCAG AA**: rodapé dos e-mails transacionais passou de `#8a968f` (3,07:1, reprovava) para `#5c6b63` (**5,62:1**, passa AA). Tokens no lugar de hardcode de cor.
- **Gates verdes com relatório**: `conserta-design-ruim`, `acessibilidade`, `testar-sistema:features` e `verificar-seguranca:full` (0🔴/0🟡 — o KPI de caixa do Início é gateado no servidor por papel, não vaza agregado).

**O que PERMANECE como par-de-olhos humano** (não fechado pela auditoria, some do escopo do agente):

- [ ] **Render REAL dos 3 e-mails branded no Gmail e no Outlook.** A cor foi corrigida e passa AA no código, mas a renderização cross-client (Outlook é metade da base) exige **envio real** — o agente não acessa cliente de e-mail. É o item que mais aproxima a "passada visual" (D1) de fechar para os e-mails.
- [ ] **Passada visual em 375px ao vivo** nas superfícies revisadas (visualizador de registro importado, `/suporte`, Início com os 2 KPIs novos). O `jsdom` não mede viewport (lacuna conhecida de D47); o contraste e a estrutura foram validados, o pixel real não.
- [ ] **CI antes do deploy ainda ausente** (não existe `.github/workflows`; guard do `apps/admin` só no lint — o do `apps/web` já entrou no build pelo B37). **Deferido pelo dono** (`docs/BUGS.md` follow-up #4). Não bloqueou o sprint 6 (revisão de UI, nada que dependa de CI), mas segue como item de infraestrutura pré-go-live.

---

## E. Ordem que eu seguiria

1. **Hoje:** e-mail ao Dudu (A1) e ao **Rodrigo Sodré, da e-Sec/Certillion** — os dois têm outra pessoa no caminho, então começam a andar sozinhos. ⛔ **NÃO é mais o comercial da BRy**: o fornecedor mudou na **D50** e a contratação inicial já aconteceu (credenciais recebidas em 20/08). Ao Rodrigo vão **duas perguntas**, não uma cotação — o aval **por escrito** para usar a credencial de integração em produção (**D57**/**G3**) e **quem paga a franquia do PSC** (**D58**, que decide a copy da feature 2.3). ✅ E vale perguntar uma terceira, que destrava o **A6**: *a e-Sec tem certificado de demonstração para integrador testar?*
2. **Esta semana:** Stripe ao vivo (A2) e as caixas de e-mail (A3). São seus, são curtos, e o Stripe é o bloqueio técnico mais antigo.
3. **Em paralelo, deixando rodar:** a fila de código (B), na ordem.
4. **Antes de abrir:** a passada visual e os gates de ADMIN (D), o deploy (A5), e o retorno do Dudu.
5. **Primeiro cliente** só depois de A completo.

O risco hoje não é falta de código — é perder um item de A no meio da lista. Este arquivo existe para isso não acontecer.
