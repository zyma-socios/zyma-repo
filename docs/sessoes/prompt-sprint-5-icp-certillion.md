# Prompt — Sprint 5 da `SPEC-ICP-CERTILLION`

> Gerado em 30/08/2026, ao fim do sprint 4 (`done` delimitado, 26 rodadas de
> gate). Cita arquivo e IDs; não cola o conteúdo da SPEC — quem executa lê a
> fonte canônica. **A fonte é `docs/specs/SPEC-ICP-CERTILLION.json`**; o `.md`
> ao lado é espelho de leitura e perde em caso de divergência.

---

## 🙋 O PRIMEIRO ATO DA SESSÃO É UMA CONVERSA, NÃO UMA EXECUÇÃO

**As três pré-condições abaixo se DISCUTEM com o dono antes de qualquer uma ser
executada.** Ele pediu isso por escrito em 30/08/2026. Na prática:

1. Abra a sessão apresentando as três, cada uma com o que está em jogo e as
   opções reais (use `AskUserQuestion` quando disponível — uma pergunta por
   vez, como manda o protocolo de entrevista da `criar-specs`).
2. **Pré-condição 1 (Q2)**: apresente a sugestão registrada (SOLO 200 ·
   CLINICA 700 · PRO 1.500) COM a conta que a sustenta e as alternativas —
   números diferentes, folga diferente, ou teto por médico em vez de por
   plano. O dono decide; a resposta entra na Q2 como `respondida`, com data.
3. **Pré-condição 2 (numeração + invariantes)**: proponha as invariantes
   candidatas escritas abaixo e pergunte se faltam outras ou se alguma está
   errada — invariante aprovada pelo dono vale mais que invariante deduzida.
   Só então a `criar-specs` roda o modo Revisar.
4. **Pré-condição 3 (gates)**: confirme com ele o acréscimo dos dois gates —
   é ampliação de escopo de verificação, e escopo é dele.

⛔ Discutir não é diluir: enquanto a Q2 não tiver resposta, o sprint segue
`bloqueado` — a conversa é o caminho para destravar, não um atalho por cima.

## 🔴 PRÉ-CONDIÇÃO 1 — O SPRINT ESTÁ `bloqueado`, E O BLOQUEIO É DECISÃO DO DONO

**A Q2 segue sem resposta**: qual o teto de assinaturas mensais de cada plano
(SOLO, CLINICA, PRO)? O `bloqueio` do sprint diz por quê, ao pé da letra: *"sem
o número, o único acceptance criterion possível é 'não é unlimited', que
qualquer chute satisfaz — o evaluator não teria como reprovar."*

⛔ **Nenhuma linha de código antes de o dono responder.** A sugestão registrada
na própria Q2 (SOLO 200 · CLINICA 700 · PRO 1.500, ~15% de folga sobre ~174
assinaturas/médico/mês) existe para ele decidir COM número na mão, não para o
coder adotar por conta.

## 🔴 PRÉ-CONDIÇÃO 2 — OS 14 CRITERIA NÃO ESTÃO NUMERADOS NEM TAGGEADOS

Medido em 30/08: `@spec:AC-5` aparece **zero** vezes na SPEC (5.1 tem 8 linhas,
5.2 tem 6 — nenhuma com tag). É a mesma lacuna que o sprint 4 pagou caro para
resolver. Sem número: nenhum teste carrega tag, o `check-spec-tags` não tem o
que conferir, e o `evaluator` reprova por tudo ou não reprova.

⛔ **Passar pela `criar-specs` em modo Revisar ANTES da primeira linha de
código** — trabalho do `product-manager`, não do coder. E desta vez com DUAS
exigências que o sprint 4 aprendeu no sangue:

1. **Escrever as INVARIANTES do sprint antes dos criteria** — a regra-mãe do
   `AGENTS.md` (*o criterion enuncia a PROPRIEDADE, nunca o mecanismo*) nasceu
   de 4 rodadas de gate que uma frase teria evitado. As candidatas deste
   sprint, em linguagem que um médico entenderia:
   - *nenhuma assinatura é cobrada acima do teto — nem do plano, nem do global;*
   - *o número que o painel mostra é a soma do banco, no instante em que é
     mostrado;*
   - *um lote nunca começa se não cabe inteiro.*
2. **O baseline `dashboard` da 5.2 é UMA linha com quatro propriedades dentro**
   (*"hierarquia de KPIs, filtro de período afetando os widgets, estados por
   widget"*) — a mesma forma que virou o AC-4.3.x via Q4. Traduzir para o que a
   tela é e numerar; item sem objeto sai COM a razão escrita.

## ⚠️ PRÉ-CONDIÇÃO 3 — A LISTA DE `gates` ESTÁ INCOMPLETA

A SPEC declara `testar-sistema:features · verificar-seguranca:full ·
conserta-design-ruim`. Faltam **dois**, pela mesma régua que o sprint 4 já
aplicou:

- **`acessibilidade`** — a 5.2 é `frontend` (dashboard), e *"frontend injeta as
  DUAS gates de UI"* (é o `gates_razao` do próprio sprint 4);
- **`testar-sistema:discriminacao`** — o overlay de risco o exige em sprint que
  toca dinheiro, e os sprints 2 e 3 esqueceram de declará-lo (achado do
  `evaluator` nos dois; o 4 quase repetiu).

A `criar-specs` do modo Revisar corrige a lista junto com a numeração.

---

Sprint 5 — **Controle de custo** · risco **médio** · depende do **4** (`done`
delimitado em 30/08) · *"fechar o vazamento de margem: a assinatura é vendida
como ilimitada num preço fixo e custa por unidade."*

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer
   código. Modo: **full** · Tipo: **SaaS/produto próprio** · Workflow: **W2**.
   Full não é escolha de sessão: o sprint toca **cobrança e a matriz de
   planos** — dinheiro de novo.

2. Leia da SPEC o **sprint 5 completo** (5.1, 5.2, `teto_global`, `bloqueio`,
   `evaluator`), mais `packages/contracts/src/{billing,entitlements}.ts` e
   `docs/notas-reuniao-certillion.md` §3. As decisões que amarram: **Q2
   respondida** (é o input nº 1) · **D57** (o teto global default 200 é o da
   credencial de integração; sobe por env com o contrato) · **D58** (a franquia
   é do médico e isso se diz na cara dele) · **Q5** (o rate limit de 20/5min é
   ORTOGONAL ao teto — um é anti-abuso por minuto, o outro é franquia por mês;
   não os funda).

3. Implemente como agente **`fullstack-developer`** — o sprint atravessa
   contracts, banco, admin e a tela de consumo.

4. Todo teste que prova um criterion carrega a tag no título do `it(`.
   ⚠️ Em `describe(` conta ZERO. 🔴 **B424**: a tag não tem namespace e a
   `AC-4.2.7` já está publicada por DUAS SPECs — **confira por ARQUIVO**.

5. Válvula de escape: estourou mais de 5 passos além do previsto, ou apareceu
   dependência que a SPEC não menciona → **PARE**, registre (`Q*`), siga.

6. Evidência antes de afirmar: "teste passa" = saída fresca do runner; "pronto"
   = comando rodado AGORA com exit code.

7. **Entregável**: cada plano tem teto de assinaturas, e o dono enxerga o
   consumo antes de a fatura chegar.

8. 🔴 **Fechamento pelo `/fechar-sprint`** (a 1.34 traz os seis blocos, o
   `--pacote --head` e o campo `contra`). ⛔ **QUATRO comandos**: `lint`,
   `check-types`, `test` e `pnpm build` (B423/B448) — `test` ANTES de `build`
   (o esbuild morre na ordem inversa). E o desenho de gates que funcionou:
   HEAD congelado → leitores em paralelo só-leitura → quem muta em worktree
   própria com isolamento provado por execução → UI num agente só.

---

## ☠️ AS LIÇÕES DO SPRINT 4, EM ORDEM DE PROBABILIDADE DE MORDER AQUI

**1. Dez testes tagueados `AC-4.3.10` AFIRMAM O STUB — e vão nascer vermelhos
quando você escrever o corpo real.** `apps/web/test/signature-quota.test.ts`
asserta explicitamente `{ ok: true, restante: null }` para todo tamanho de
lote, porque foi escrito para matar a mutação que derrubava a 4.3 (T2/B457).
Quando a 5.1 implementar o teto, **eles reprovam por desenho — é o conserto
funcionando, não regressão**. Reescreva-os para o contrato real, com as tags
dos criteria novos da 5.1, e explique no commit por que não é afrouxamento.
É a classe da trava invertida que o `AGENTS.md` registra; o sprint 4 viveu
isso duas vezes (os dois casos do AC-4.2.3).

**2. A virada de mês é o habitat natural da bomba-relógio.** O criterion
*"virada de mês respeita o fuso da clínica"* pede exatamente a classe de teste
que explodiu no sprint 4 (B456): fixture com instante absoluto confrontado com
o relógio fica verde até a data passar — e **nenhuma trava pega** (B472a).
Relógio controlado ou instante relativo, sempre. E a lição da B402: **fixture
em UTC concorda com o defeito de fuso** — teste a virada no fuso da clínica com
um caso que REPROVARIA em UTC.

**3. Consumo se conta pelo ATO COBRADO, não pelo status.** A fonte é
`SignatureAttempt`, e o sprint 4 provou da pior forma o que cada campo
significa: **linha com `transactionId` = pagou** (B453/M15 — inclusive com
`status: ERRO`), `BAIXADA` ≠ "guardado" (F5/B465 segue aberto), e `ASSINADA`
pode ser cobrada-e-não-aplicada (a órfã, D84). Se o teto contar por status, ele
diverge da fatura da Certillion. **A invariante: consumo = linhas com
`transactionId` no mês, no fuso da clínica.**

**4. Dublê que é função pura do que se quer provar afirma a conclusão.**
Cinco aparições no sprint 4. Aqui o risco é o dublê do consumo: se a bancada
contar as assinaturas com a mesma função que o produto usa, a mutação que
quebra a contagem vira identidade. A contagem de referência do teste nasce de
**soma direta no banco**, como o `evaluator` do sprint já exige.

**5. O criterion enuncia a PROPRIEDADE.** Regra-mãe, duas aplicações no
sprint 4 (AC-4.2.3 e AC-4.2.4 enunciavam o próprio defeito). Ao numerar os 14,
cada um responde: *se eu trocar a implementação inteira, este criterion
continua cobrando a coisa certa?*

**6. Verde silencioso é pior que vermelho.** `RUN_DB_TESTS=1` com
`DATABASE_URL` do papel **`zyma_app`** (⛔ nunca `neondb_owner` — B443). O
`setup.ts` agora falha alto (B458/D82); não "conserte" isso. ⚠️ O silêncio
irmão CONTINUA em `@repo/db` dentro do `pnpm test` (180 skipped) — não conte
com ele.

**7. Gate vale contra o HEAD, e o CI novo tem ZERO runs.** O Postgres do
runner nunca rodou (depende do primeiro push, não autorizado até 30/08). A
primeira execução real vai estrear também o rollback do AC-4.1.1 — se o push
acontecer durante este sprint, olhe o run antes de confiar nele.

---

## 🔴 O QUE O SPRINT 4 DEIXOU DE PÉ, E VOCÊS SE TOCAM EM DOIS PONTOS

**O ponto de extensão existe e é chamado**: `apps/web/lib/signature-quota.ts`
exporta `podeAssinar(n): Promise<{ ok, restante }>`, chamado ANTES da primeira
assinatura do lote (AC-4.3.10, provado por 10 casos + mutação). **A 5.1
escreve o corpo real NESSE arquivo, sem tocar na 4.3.** O segundo ponto de
contato: a **mensagem de franquia** que o resumo do lote exibe quando o item 3
da 4.3 recusa — é a 5.1 que passa a fornecê-la. São só esses dois; qualquer
terceiro contato é sinal de fatiamento errado.

**As frases novas nascem em `packages/contracts`** com literal única — a classe
se decide pela CONSEQUÊNCIA DE REPETIR (regra do sprint 4). A frase da recusa
por teto manda **fazer upgrade**, não "tentar de novo": repetir não muda o teto.

**O rate limit da 4.2 (20/5min) NÃO é o teto** — ele continua lá, intocado,
com a janela que nunca desliza em teste (AC-4.2.9 🟡, herdado como está).

---

## ⚠️ ARMADILHAS ESPECÍFICAS DESTE SPRINT

**1. O teto global é DISJUNTOR, não regra de negócio.** `SIGNATURE_MONTHLY_
HARD_CAP` (env, default 200) existe porque o limite mensal é da CREDENCIAL:
dois tenants pequenos somados estouram, cada um dentro do próprio plano. O
alerta ao dono dispara ANTES de bater — teste as duas camadas separadas.

**2. "Lote de 4 com 2 vagas é recusado INTEIRO, dizendo que cabem 2."** A
razão está na 4.3: nunca assinar 2 e travar na 3ª, porque o médico já teria
pago pelas 2. O teste varre o DOMÍNIO ({vagas} × {tamanho do lote}), não o
ponto (4,2) — é a regra da grade, lastro B442.

**3. Consulta MANUAL conta para o teto.** O caminho de assinatura que não
passa pelo scribe existe e é fácil de esquecer na contagem — o criterion
existe exatamente por isso.

**4. `pnpm --filter admin lint` exige `SignatureAttempt` na allowlist** do
guard de grants — toda tabela nova nasce gravável pelo `zyma_app`, e o admin
lê pelo `zyma_admin` (memória: grants de tabela nova). ⚠️ E os dois
`.db.test.ts` do admin seguem SEM banco no CI (B470) — o que você escrever lá
não tem rede de PR.

**5. O painel de consumo é a PRIMEIRA tela que lê `SignatureAttempt`.** A
trilha `signature_orphaned` continua sem leitor (B477 aberto) — se o dashboard
da 5.2 mostrar consumo sem distinguir órfãs, o número "assinaturas do mês" e a
fatura do fornecedor vão divergir exatamente nas linhas que mais precisam de
explicação. Decida com o `product-manager` se a 5.2 as exibe ou as anota.

## Os passos humanos deste sprint

- 🙋 **Q2** — os três números, antes de tudo (pré-condição 1).
- 🙋 **375px** na 5.2 (e o que a dispensa do AC-4.3.13 deixou sem medição
  segue sem medição: leitor de tela, toque real).
- ⏳ **D78 continua em voo** — se o certificado chegar durante o sprint, a
  homologação do AC-4.2.1 (sprint 4) tem prioridade sobre qualquer item daqui.

## O que este sprint NÃO faz

- ⛔ Não mexe no rate limit da 4.2 (Q5 decidiu; AC-4.2.9 🟡 fica como está).
- ⛔ Não fecha o bloqueio A6 nem a metade técnica dele (D78).
- ⛔ Não implementa re-carimbo do acervo (G1, SPEC própria).
- ⛔ Não resolve B465/B466/B468/B476/B477 — têm dono registrado; se algum
  cair de graça dentro de um conserto seu, diga, não puxe.
