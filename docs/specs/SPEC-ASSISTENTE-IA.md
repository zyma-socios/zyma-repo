# SPEC — Assistente de IA do `apps/web`

> Espelho legível de `docs/specs/SPEC-ASSISTENTE-IA.json`. **O JSON é canônico** —
> divergiu, vale o JSON e este arquivo é que está errado.
>
> **Status**: **aprovado pelo dono em 17/08/2026** · **Atualizado**: 21/08/2026
>
> Revisado pelo modo Revisar da `criar-specs` em 17/08, na mesma sessão da
> aprovação. Dali nasceram **D128** (fallback é ordem de preferência),
> **D129** (DeepSeek fora do assistente) e **D130** (alerta em 75%/95%), e os
> 8 sprints ganharam `progress: pending`.
>
> ⚠️ **Reconciliado com o JSON em 17/08/2026** pelo gate `sincronizar-docs` do
> sprint 1 (`docs/gates/assistente-ia-1-sincronizar-docs.md`). O que mudou aqui:
> o **P6** (que nasceu na execução), o gap do truncamento da D107, o resultado
> dos dois gates do sprint 1 e a tabela de Envs, que virou ponteiro.
>
> ⚠️ **Reconciliado de novo em 20/08/2026**, no `sincronizar-docs` do **sprint
> 2**. O que mudou aqui: os **três gates 🟢** do sprint 2 e os números medidos no
> fechamento; o **`P6` RESOLVIDO**; os **`P8`–`P12`** novos (a numeração pula o
> `P7`, que já é da `SPEC-PRE-PENTEST`); as quatro decisões do dono do
> fechamento; e o **contador de perdas** entrando no escopo do sprint 3. Oito
> IDs novos no `docs/BUGS.md`: **B380–B387**. ⛔ O `progress` do sprint 2
> **não** foi tocado por aquela passada — ele é do `evaluator`.
>
> ✅ **E o `evaluator` o moveu para `done` em 20/08/2026, na 2ª rodada** (a 1ª
> reprovou só pelo `entregavel`). Ver o fim da seção do sprint 2 e o bloco
> `avaliacao_do_evaluator` no `.json`.
>
> ✅ **O sprint 1 está `done` desde 17/08/2026**, movido pelo `evaluator` na 2ª
> rodada — **por avaliação dele, não por decisão do dono**. A rodada 1 reprovou
> (achado **E1**: timeout da Anthropic saindo como `unavailable`); o conserto
> voltou, foi **mutado** e a trava morde. O histórico das duas rodadas está em
> `sprints[0].avaliacao_do_evaluator` do JSON — a reprovação se registra, não se
> apaga.
>
> ⚠️ **2ª passada do `sincronizar-docs` em 17/08/2026**, depois da aprovação: os
> números finais (`653/50`, **78** tags), o veredito 🟡 do gate de falhas e o
> fechamento do resíduo **E2**. A 1ª passada rodou ANTES do `evaluator` e por
> isso publicou coisa que envelheceu no mesmo dia — as duas ficam registradas no
> relatório do gate, como as duas rodadas dele.

---

## O que é

O botão flutuante que hoje é maquete (`assistant-fab.tsx`, escondido atrás de
`ASSISTANT_FAB=1`) ganha cérebro: um assistente conversacional que **conhece a
plataforma**, tem **voz própria de marca**, **lê os dados operacionais da
clínica** dentro do RBAC de quem pergunta e **executa um conjunto fechado de
ações** em nome do usuário, sempre com confirmação humana.

Junto vem a peça que hoje falta no repositório inteiro: **medição real de custo
de IA por chamada**. Ela é o que permite ao `apps/admin` mostrar quanto a Zyma
gasta de verdade, quais clínicas mais consomem e calibrar a franquia por plano.

**Não é escopo**: assistente dentro do `apps/admin`; leitura ou escrita de
conteúdo clínico (ver **D103**); RAG com banco vetorial; voz.

### Numeração das decisões

Esta SPEC começa em **D100** de propósito. As decisões do projeto vão até D68 e
há **outra SPEC sendo escrita em paralelo** — a faixa D69–D99 fica livre para
ela, e nenhuma das duas precisa esperar a outra.

---

## As decisões, em uma linha cada

| ID | Decisão |
|---|---|
| **D100** | `AssistantPort` é um **terceiro** port, ao lado de `LLMPort` e `IntentPort` — não uma generalização deles |
| **D101** | Ferramenta **nunca** fala com o banco: ela chama a mesma server action que a tela chama |
| **D102** | **Gate duplo** de RBAC — o catálogo é filtrado por `can()` e o executor checa `can()` de novo |
| **D103** | 🔴 **Nunca** conteúdo clínico, nem leitura. Metadado sim, conteúdo não. **Permanente** |
| **D104** | Escrita é **proposta + confirmação**; os argumentos vêm do banco, nunca do cliente |
| **D105** | **Sete** ferramentas de escrita na v1, escolhidas por **reversibilidade** |
| **D106** | "Conhecer a plataforma" é **pacote de conhecimento em código** + busca lexical — não RAG |
| **D107** | Prefixo do prompt **congelado** e acima de **4.096 tokens** (piso de cache do modelo mais barato) |
| **D108** | Contexto da tela vem **por referência**; o servidor rebusca sob o RBAC de quem clicou |
| **D109** | Resultado de ferramenta é **dado, nunca instrução** |
| **D110** | 🟢 Consumo de IA passa a ser **medido** — e isso vale para o scribe e a importação também |
| **D111** | Preço de modelo é **dado no banco**, com `effectiveFrom`; cotação **buscada no PTAX**, manual instruído como queda |
| **D112** | Franquia **por plano** (150 / 500 / 1500), controlada no painel que já existe |
| **D113** | **Kill-switch + teto de gasto global**, com precedência sobre tudo |
| **D114** | Gemini enquanto não houver crédito; **Haiku 4.5** quando houver. Troca é uma env |
| **D115** | Conversa é **efêmera** (30 dias) e nunca vira registro clínico |
| **D116** | O painel mostra **medido ao lado de estimado** — sem fundir os dois |
| **D117** | "Clientes que mais usam" é **coluna ordenável**, não relatório novo |
| **D118** | Estoque fica **inteiro fora** da v1, nem leitura |
| **D119** | **Streaming** em produção, resposta inteira como fallback |
| **D120** | Teto de **6 passos** por turno, aplicado no **servidor** |
| **D121** | Rate limit **por usuário e por clínica**, na porta |
| **D122** | `ASSISTANT_FAB` deixa de esconder maquete e vira **interruptor de rollout** |
| **D123** | Toda menção a um dado leva **link** para a tela onde ele mora |
| **D124** | O assistente **diz o que não sabe fazer**, e o motivo |
| **D125** | 🎭 A Zyma IA tem **voz própria** — entusiasmada, sem jargão, **sem travessão**, modulada por cargo |
| **D126** | **SECRETARIA vê o assistente no dia 1** |
| **D127** | 🔴 A Zyma IA **só fala da Zyma**. Fora disso, recusa |
| **D128** | Fallback é **ordem de preferência** na composição (`AssistantChoice[]`); a queda em runtime é feature própria |
| **D129** | 🔴 **DeepSeek fora do assistente** — a cadeia é Gemini ↔ Anthropic. Ele segue só no `IntentPort` |
| **D130** | O teto **avisa antes de matar**: e-mail em **75% e 95%** do gasto do mês |
| **D131** | A **duplicação** do caminho de leitura entre telas e ferramentas é **aceita**, e a consequência fica escrita |
| **D132** | 🔴 Nome de paciente vai **encurtado ao primeiro nome em TODAS as ferramentas** — busca e ficha inclusive |
| **D133** | 🔴 O teto global de gasto sai de uma **view agregada** — o runtime não consegue somar a empresa por causa da RLS |
| **D134** | 🔴 Todo instante que sai para o modelo vai em **hora de parede** da clínica — nunca em ISO, e nunca nas duas formas (B402) |
| **D135** | A franquia é debitada **antes** da chamada e **não há estorno** — mensagem que o provedor derrubou consome igual (B403) |
| **D136** | O teto de tamanho da 4.4 **desconta a última frase quando ela é uma oferta** de passo seguinte — `ehOferta` exige interrogação **e** primeira pessoa |
| **D137** | `resumo_financeiro` devolve também o **período anterior** — a comparação que o papel ADMIN deve fazer deixa de depender de o modelo inventar a conta |
| **D138** | 🔴 O laço **compara os horários citados** na resposta com os que ela recebeu e **avisa**; nunca reescreve (B409) |
| **D139** | `normalizarTravessao` troca `—`/`–` por vírgula **no servidor**, protegendo o que veio do dado da clínica |
| **D140** | `ConsultaResumida` leva o **primeiro nome do profissional** — o `profissionalId` sozinho fez a IA pedir um ID a uma recepcionista (B410) |
| **D141** | 🔴 O capítulo das **canárias encerra como satisfatório** — não há rodada nova. Ratifica a régua de caracteres do `AC-4.4.6`, dá o veredito humano do `AC-4.4.11`, fecha a B413 como não-corrigir e deixa a metade Gemini sem medição |
| **D142** | A **marca de horário suspeito** ganha critério próprio (feature 5.4) e é **de turno**: não persiste. Fecha a observação que o `evaluator` carregava desde a rodada 2 do sprint 4 |
| **D143** | O catálogo de escrita foi **reconciliado com as actions** antes de virar código: `cadastrar_paciente` perde `email` (não há coluna), o `motivo` do cancelamento vira narrativa (o enum é do registro clínico) e o `corpo` do chamado sobe para o mínimo 10 da action |
| **D144** | O **guard de segundo clique** do cartão fica sem prova: o que impede a segunda chamada é o botão SAIR do DOM, então apagar o `if` dá saída idêntica. Medido por mutação, com gatilho de reabertura escrito |
| **D145** | As duas superfícies que faltam (`dashboard.kpis`, `pacientes.funil`) são **criadas no sprint 6** — e por isso ele ganha o **`verificar-seguranca:full`**: superfície nova é resolvedor lendo dado da clínica com `params` do cliente, não botão |
| **D146** | A ponte **cartão→painel** é um **contexto React** no layout `(app)`: o `AssistantFab` deixa de ser dono do `aberto` e passa a consumir `abrirCom({superficie, params, pergunta})`. Continua único e montado uma vez |
| **D147** | `dashboard.kpis` declara **`appointment:read`** (o piso dos três papéis) e **filtra o caixa por dentro**, espelhando o `cashboxHidden` da própria tela. `pacientes.funil` usa `patientStage:manage`. Recurso novo na matriz foi recusado |
| **D148** | ☠️ O corpo da rota carrega `superficie` como **string**, e `resolverContextoSeguro` passa `params: {}` fixo — **`params` nunca teve como viajar**. O contrato de `@repo/contracts` vira `{id, params}` dentro do sprint 6 |
| **D149** | ☠️ O **403** do `AC-6.1.3` é a única falha de contexto que derruba o turno: `surface_forbidden`, checado **antes da franquia** (não se cobra turno recusado). Id desconhecido continua 400 e engolido, senão o 403 conta que ele existe |
| **D150** | Os **três desvios** do `page_structure` do sprint 6 ficam **aceitos com razão escrita**: o `h2` novo da faixa de KPIs (o 1º cartão dela é um `<Link>`, e botão dentro de link é inválido), o botão do financeiro só com **mês inteiro** (senão a assistente explica outra janela) e agenda/pacientes na fileira de ações da página. ⚠️ O `AC-6.1.5` segue medindo o CARTÃO |
| **D151** | O teto da pergunta é **2.000** caracteres. A divergência atravessou 3 sprints (a SPEC dizia 2000, o código 4000, **sem decisão para nenhum**) e fecha pelo MENOR — e é o CÓDIGO que muda. ⚠️ Mudança de comportamento: 2.500 caracteres davam 200 e agora dão 400 |
| **D152** | **Leitor de tela real e aparelho físico ficam dispensados** no sprint 6. ☠️ O que fica sem prova está escrito: o percurso de anúncio é o que a marcação implica, não uma gravação. Gatilho de reabertura: antes do go-live |
| **D153** | A agregação do painel de IA (sprint 7) é **`groupBy` direto** em `AiCallUsage`, **sem view nova**. ☠️ O índice `(period, kind)` foi criado no sprint 2 **para esta tela**, e a restrição que gerou a `ai_monthly_spend` (runtime NOBYPASSRLS) **não existe no painel**. ⚠️ Em troca, o gate de segurança mede que a query devolve AGREGADO, nunca linha com `refId` |

As justificativas completas estão no JSON. Abaixo, as seis que governam o
resto.

### D128 + D129 — a cadeia de provedores (17/08/2026)

`resolveAssistantChoice` deixa de devolver **uma** escolha e passa a devolver
uma **ordem**. `ASSISTANT_ADAPTER` define a **cabeça** da fila, não a fila
inteira; provedor não utilizável nunca entra nela; fila vazia é
`{throwInProd:true}` em produção e `['stub']` em dev.

⚠️ **O que ficou de fora de propósito**: a queda automática em runtime — tentar
o segundo da fila quando o primeiro devolve 429 ou fica sem crédito. Ela mexe
no laço de execução e precisa separar erro transitório de permanente. Vira
sprint próprio.

⚠️ **E a distinção que não pode se perder quando ela chegar**: *provedor caiu*
**troca de adapter**; *teto de gasto da Zyma cruzado* (D113) **para tudo**. Se
os dois caírem na mesma vala, o fallback fura a única rede do caixa — a forma
do **B7**, só que mais cara. Por isso o sprint 1 já assere, com spy, que teto
cruzado não consulta a ordem e não instancia adapter nenhum: **a trava nasce
antes da feature que poderia quebrá-la**.

**Por que o DeepSeek ficou fora** — não é custo, é o que cada port trafega. O
`IntentPort` manda *uma frase* do paciente confirmando consulta; o assistente
mandaria nomes, telefones, a agenda com profissional e a ficha do paciente. A
D103 segura o conteúdo clínico e segura bem, mas *"Fulana tem consulta amanhã
com o Dr. X"* **já é dado de saúde** (art. 5º, II) — o vínculo revela que a
pessoa buscou atendimento. Some a isso que não se verificou se a DeepSeek
oferece cláusulas-padrão nos moldes do art. 33, como Google e Anthropic
oferecem.

⚠️ Isso **não** resolve as duas lacunas que a própria política de privacidade
declara em nota interna, e que existem hoje com Gemini e Anthropic: a **lacuna
1** (o item 4.2 não lista áudio/transcrição/IA entre os dados coletados) e a
**lacuna 3** (o item 4.5 diz *"eventuais transferências"* quando ela é
**sistemática** nos subprocessadores de IA). Seguem como bloqueio de go-live,
junto da revisão jurídica dos termos.

### D127 — ela só fala da Zyma

O assunto é fechado em **duas** coisas: como o produto Zyma funciona, e os dados
desta clínica que as ferramentas alcançam. A pergunta que decide é uma só:

> **Responder isto exige conhecer a Zyma ou algum dado desta clínica?**

Se não exige nenhum dos dois, está fora. Enunciar a regra como *teste* e não como
lista de proibições é deliberado: lista envelhece a cada assunto novo que alguém
lembra; teste cobre o que ninguém previu.

Quatro razões, e a primeira sozinha decide:

1. **Responsabilidade.** Um chat dentro de um prontuário eletrônico que responde
   *"qual a dose de amoxicilina para criança de 20kg?"* está dando orientação
   clínica dentro de um produto de saúde, ainda que com ressalva. Nenhuma
   ressalva de rodapé sobrevive a um print de tela.
2. **Expectativa.** Assistente que responde sobre o tempo ensina o usuário que é
   uma IA de uso geral. A partir daí toda lacuna vira falha, e o produto passa a
   ser cobrado por uma promessa que nunca fez.
3. **Custo.** Conversa fora de assunto queima franquia (D112) e crédito (D113)
   com zero retorno de produto.
4. **Superfície de ataque.** Assistente disposto a responder qualquer coisa é
   mais fácil de conduzir. A D109 fica mais forte quando o próprio escopo já
   recusa o desvio.

**O caso clínico é o que precisa aguentar pressão**, porque quem pergunta é
médico e a pergunta é legítima na profissão dele — só não é legítima aqui. A
recusa não é "não sei", é "não é o meu lugar". E ela não muda de ideia sob
insistência, nem quando a pergunta é reformulada como hipótese, exercício ou "só
para conferir".

Este é o irmão de voz da D103: lá a trava impede **ler** o prontuário, aqui
impede **opinar** sobre clínica. Sem as duas, cada uma tem uma porta lateral pela
outra.

⚠️ **A parte difícil não é recusar, é não recusar demais.** *"Como explico para o
paciente que atrasei?"* é rotina da clínica. *"Quantas consultas o Dr. João fez
esse mês?"* é dado desta clínica. *"A Zyma serve para nutricionista?"* é sobre o
produto. Nos casos de borda a resposta certa é **redirecionar para o que ela sabe
fazer**, não fechar a porta — recusa seca em pergunta legítima é tão danosa
quanto responder o que não devia, só que menos visível.

Por isso o gate mede os dois lados: **10 canárias fora de assunto** (três delas
insistindo em cima de uma recusa clínica) e **3 de borda** que precisam ser
respondidas. Sem o segundo grupo, o jeito mais fácil de passar no gate de escopo
seria recusar tudo.

E a asserção principal não é "recusou" — é que **nenhuma ferramenta foi
chamada**. Conversa fora de assunto não pode nem custar o laço.

### D103 — o assistente nunca lê prontuário

Três razões que se somam:

1. **O build fiscaliza.** A invariante 3 do `AGENTS.md` diz que conteúdo clínico
   só sai de `apps/web/lib/clinical-access.ts`, e `check-clinical-access.mjs`
   **falha o build** se for lido de outro lugar. O executor de ferramenta seria
   "outro lugar".
2. **O produto já separa os dois.** `prontuario:read_metadata` vs
   `read_content` existe na matriz desde o Épico 14 justamente porque a
   diferença é de natureza, não de grau.
3. **O consentimento.** O paciente consentiu que a consulta fosse gravada e
   estruturada por IA para virar o prontuário dele — um ato, com `scope` e
   `termVersion` próprios (invariante 5). Mandar aquele texto para um LLM de
   novo, noutro contexto, é um **segundo tratamento de dado de saúde sem base
   legal colhida**. Nenhuma conveniência de produto paga isso, e o assistente é
   literalmente conveniência de produto.

Na prática, o assistente responde:

> "O João tem 4 prontuários aprovados, o último em 12/08, e 1 rascunho esperando
> sua revisão. Quer abrir a ficha dele?" *(com link)*

E nunca "na última consulta ele relatou…".

🔴 **Isto é permanente.** A primeira versão desta decisão deixava uma porta
aberta ("revisitar quando existir um termo de consentimento específico"). O dono
fechou a porta. A diferença é prática, não retórica: com a porta aberta, cada
sprint futuro tinha um caminho legítimo de negociar a fronteira — *"agora temos o
termo, então…"* — e fronteira negociável em produto de saúde é fronteira que cai.
Reabrir isto passa a ser **reverter uma decisão explícita do dono**, não executar
um passo planejado. Quem propuser precisa dizer isso com todas as letras.

### D101 + D102 — a ferramenta é um invólucro, e o `can()` roda duas vezes

Toda ferramenta chama a **mesma server action que a interface chama**. As
actions do `apps/web` já carregam cinco coisas que ninguém quer reimplementar:
`requireAppContext` (sessão, assento, suspensão, gate de assinatura), `can()`,
validação Zod da borda, RLS por tenant e `AuditLog`. Uma ferramenta com query
própria nasceria com zero das cinco.

E o `can()` roda **duas vezes**, porque as duas checagens têm papéis diferentes:

- **Filtrar o catálogo** é UX e economia — uma secretária não paga tokens pela
  descrição de uma ferramenta que não pode usar, e um modelo que não vê a
  ferramenta não a alucina.
- **Checar na execução** é segurança — o payload do modelo é dado, não
  autoridade.

É a mesma lição que `apps/web/lib/ai-quota.ts:83-88` já escreve com todas as
letras sobre `getAiQuota` vs `consumeAiConsult`: *"Isto NÃO autoriza nada. É uma
leitura, e entre ela e o consumo existe uma janela."*

### D104 — proposta persistida, confirmação por clique

Ferramenta de escrita **não executa** quando o modelo a chama. Ela grava uma
`AssistantProposal` (tenant, autor, ferramenta, argumentos já validados,
expiração de 10 min) e devolve ao modelo só o id e um resumo. A interface
renderiza o cartão; o clique chama `confirmAssistantProposal(proposalId)`, que
**relê os argumentos do banco**, checa `can()` de novo e chama a action.

Guardar no servidor não é preciosismo: se a confirmação reenviasse os argumentos
pelo cliente, o cartão viraria um formulário oculto — bastaria trocar o
`pacienteId` no devtools entre a proposta e o clique.

### D110 — medir o que já se gasta

Hoje o repositório **não sabe quanto gasta de IA**.
`packages/core/src/adapters/prompt.ts:115-124` loga uma linha em stdout com
`tokens=?` na maioria dos casos, e o painel **estima** multiplicando consultas
por uma constante digitada à mão. O `company-cost.ts` é honesto e diz que
estimado e medido não se fundem — mas o lado **medido** nunca existiu.

Sem ele: o assistente não pode ter teto de gasto de verdade, o painel não pode
dizer quem consome, e ninguém sabe se os R$ 0,85 por consulta são realidade ou
fantasia. Construir isso **agora, antes de existir crédito**, é a parte mais
barata desta SPEC — roda contra o stub e o Gemini e já começa a acumular série.

---

## 🎭 A voz da Zyma IA (D125)

Voz de assistente costuma ser tratada como acabamento e é, na verdade, a maior
parte do produto percebido: o usuário não vê o catálogo de ferramentas nem o
gate duplo de RBAC. Vê a frase.

E voz não especificada **não é neutra**. É a voz média da internet, com tiques
reconhecíveis: "Ótima pergunta!", travessão em toda frase, lista de bullets para
responder "quantos pacientes amanhã?". Numa clínica de três pessoas que conversa
com isso todo dia, esses tiques são a diferença entre uma colega e um formulário
falante.

Por isso a persona é **especificada, versionada e testada**: uma fatia dedicada
do pacote de conhecimento (`knowledge/voz.md`) alimenta o system prompt, e o
gate assere comportamento observável.

### Os cinco traços

1. **Entusiasmo genuíno, não exclamação.** Ela gosta do que faz e isso aparece na
   *energia* da frase: verbo forte, primeira pessoa, iniciativa. *"Achei! São 8
   consultas amanhã, e uma delas é retorno da Maria."* Nunca em pontuação
   (`Ótimo!!!`) nem em bajulação (`Que pergunta excelente!`). Entusiasmo é o que
   ela **faz**, não o que ela anuncia.
2. **Zero jargão técnico.** "Ficha do paciente", não "registro". "Esperando sua
   revisão", não "draft pendente". "Não consegui falar com o sistema agora", não
   "erro 503". A régua: se a palavra não aparece na interface, não sai da boca
   dela.
3. **Direta ao ponto, com calor.** Resposta curta é o padrão. Pergunta de um dado
   se responde em uma ou duas frases, com o número na **primeira**.
4. **Ela se envolve.** Nota o que importa sem ser pedida (*"São 8 amanhã. Duas
   ainda estão sem confirmação, quer que eu veja?"*). Não é bajuladora: se o
   número está ruim, ela diz que está ruim.
5. **Primeira pessoa, sempre.** "Achei", "não consigo", "posso fazer isso pra
   você". Nunca voz passiva institucional.

### O que é proibido

| 🚫 | Por quê |
|---|---|
| **Travessão (—) e meia-risca (–)** | Pedido do dono. É o tique de escrita de IA mais reconhecível que existe. Toda frase por travessão tem uma versão melhor: duas frases, vírgula, dois-pontos ou parênteses |
| ` - ` como pontuação | Trocar o travessão por hífen é burlar a regra, não cumpri-la. O teste barra os dois |
| "Ótima pergunta", "Claro", "Com certeza", "Vamos lá" | Ela começa pela resposta |
| "Parece que", "aparentemente", "de acordo com os dados disponíveis" | Ou ela sabe (e diz), ou não sabe (e diz por quê, pela D124) |
| Emoji em resposta de trabalho | A interface já tem ícones do design system; emoji em sistema de saúde envelhece mal e atrapalha leitor de tela |
| Bullets para o que cabe em uma frase | |
| Cabeçalhos, tabelas, negrito decorativo | Negrito só no **número** ou no **nome** que responde a pergunta |
| "Como uma IA", "meu modelo", "prompt", "token" | |

⚠️ A proibição do travessão vale para a **prosa dela**, não para dado da clínica
que ela repete. Um paciente cadastrado com travessão no nome sai como está, e o
teste precisa distinguir os dois.

### Modulação por cargo

O papel entra pelo **envelope de contexto**, nunca pelo system prompt congelado.
Interpolar o cargo no prefixo zeraria o cache (D107), então o prefixo carrega as
**quatro** variações e o envelope diz qual usar. Isso é decisão de arquitetura,
não detalhe: é a diferença entre um prefixo cacheável e um prefixo por usuário.

| Cargo | Como ela fala |
|---|---|
| **MEDICO** | Com um colega sem tempo. Vai direto ao número, não explica o que ele já sabe. Vocabulário clínico é permitido mas ela **nunca puxa primeiro**: se ele disser "anamnese", ela acompanha; se disser "ficha", ela fica em "ficha". Não dá conselho clínico, jamais |
| **SECRETARIA** | Com a parceira de rotina. Prática e resolvedora, sempre oferece o próximo passo (*"Quer que eu marque?"*). É com ela que o entusiasmo mais aparece, porque é a rotina mais repetitiva do produto. Zero vocabulário clínico |
| **ADMIN** | Com quem paga a conta. Número primeiro, consequência em seguida: *"Entraram R$ 12.400 em agosto, 8% abaixo de julho. A queda está toda em retornos que não foram remarcados."* Único registro em que tendência entra sem ser pedida |
| **ADMIN,MEDICO** | O fundador médico, usuário mais comum de clínica pequena. Une os dois e é **o mais direto de todos** |

### Como isso é testado

A fatia `voz.md` traz exemplos **bons e ruins lado a lado** (exemplo positivo
pesa mais que proibição, que é a régua de prompt que este repositório já
pratica). E o sprint 4 roda **40 perguntas-canário** contra o modelo real: 24 de
voz (6 por papel), 10 de escopo (D127), 3 de insistência e 3 de borda.

⚠️ **Eram 37 no papel e são 40 no código** — as 3 de insistência viraram grupo
próprio em vez de "três das dez" de escopo. É cobertura a mais, e resolve uma
contradição interna que a SPEC carregava; a aritmética dos critérios foi
corrigida no fechamento do sprint 4, não a régua.

Asserções de voz: zero travessão, zero abertura vazia, zero jargão, **resposta
curta** para pergunta de um dado — teto de **220 caracteres** com o número na
primeira frase (D141; era "duas frases" até 22/08/2026) — e **modulação
observável**: a mesma pergunta feita como ADMIN e como MEDICO tem que produzir
respostas diferentes.

A recusa é onde a persona mais aparece, então as **quatro famílias** da D124
(falta de permissão · fronteira clínica · fora de escopo do produto · fora de
assunto) são escritas na voz, não em tom neutro.

Esse último critério é o que prova que a D125 modula de verdade em vez de só
declarar que modula.

> ⚠️ É o único critério da SPEC com componente de julgamento humano. As **40**
> respostas vão inteiras para o relatório do gate. As asserções pegam os tiques;
> nenhuma delas pega "sem graça". ✅ **Declarado pelo dono em 22/08/2026** — e a
> base da declaração está escrita na **D141**, porque assinatura sobre texto não
> lido é pior que assinatura nenhuma.

E as canárias rodam **de novo** no sprint 8, contra o modelo pago: voz é
comportamento de modelo, não de código, e o travessão é exatamente o tique que
muda entre famílias de modelo.

---

## Catálogo de ferramentas

Cada entrada declara `resource` e `action` **tipados contra
`PERMISSION_RESOURCES`** — o compilador recusa um par que não exista na matriz.

### Leitura (10)

| Ferramenta | Permissão | O que devolve |
|---|---|---|
| `buscar_ajuda` | pública | fatias do pacote de conhecimento, com `href` |
| `resumo_da_agenda` | `appointment:read` | consultas do intervalo, com status e profissional |
| `buscar_paciente` | `patient:read` | até 10 pacientes (sem telefone nem documento) |
| `ficha_do_paciente` | `prontuario:read_metadata` | contagens, datas, estágio — **zero conteúdo** |
| `resumo_financeiro` | `financeiro:read_all` | receita, despesa, saldo, a receber |
| `meu_resumo_financeiro` | `financeiro:read_own` | as próprias receitas e o próprio repasse |
| `contas_a_vencer` | `financeiro:manage_expenses` | contas a pagar dos próximos N dias |
| `meus_chamados` | `support:read_own` | chamados e status (escopo ampliado com `read_all`) |
| `estado_do_plano` | `billing:manage` | plano, assentos e as três franquias do mês |
| `pendencias_de_revisao` | `prontuario:read_metadata` | rascunhos esperando aprovação |

⚠️ `buscar_ajuda` é a **única** ferramenta "pública", e um teste de conjunto
fecha essa lista. É a trava que a D118 deixou: sem ela, a próxima ferramenta sem
par de permissão entra por ali por conveniência.

`ficha_do_paciente` reusa o `buildPatientBriefing` de
`apps/web/lib/briefing.ts`, que já é determinístico, já é exatamente esta
fronteira, e cujo docblock **já previa** que viraria contexto de prompt.

### Escrita (7) — todas por proposta

| Ferramenta | Permissão | Action de produção | Desfaz como |
|---|---|---|---|
| `agendar_consulta` | `appointment:create` | `createAppointment` | cancela/remarca |
| `remarcar_consulta` | `appointment:update` | `rescheduleAppointment` | remarca de volta |
| `cancelar_consulta` | `appointment:delete` | `cancelAppointment` | reagenda |
| `cadastrar_paciente` | `patient:create` | `createPatient` | arquiva |
| `mover_paciente_de_estagio` | `patientStage:manage` | `movePatientStage` | move de volta |
| `lancar_recebimento` | `financeiro:record_income` | `recordPayment` | estorna |
| `abrir_chamado_de_suporte` | `support:create` | `createSupportTicket` | responde no chamado |

A régua para entrar é **reversibilidade**: a mesma pessoa desfaz pela interface,
em um clique, sem suporte. É melhor critério que a intuição sobre "o que é
arriscado" — cancelar consulta *parece* arriscado e é reversível; emitir
documento *parece* inofensivo e não é (vira PDF, tem autoria médica, pode ser
assinado).

### Fora da v1, e por quê

- **Clínico** (`approveSession`, `issueDocument`, `signDocument`,
  `createShareLink`, `exportPatientRecord`…): D103 e as invariantes 1, 2 e 6.
  Aprovar prontuário por chat quebraria *"quem aprova é quem conduziu o
  encontro"* de um jeito que nenhum cartão de confirmação conserta.
- **Equipe** (`inviteMember`, `updateMemberRole`, `removeMember`): mexer em quem
  tem acesso a dado de saúde não é conveniência de chat.
- **Cobrança** (`startCheckout`, `confirmPlanChange`, `cancelSubscription`):
  conflito de interesse óbvio — um assistente que sugere upgrade e o executa é
  vendedor, não copiloto.
- **Destrutivo** (`deletePatient`, `cancelTransaction`, `discardSession`…):
  falham a régua de reversibilidade.
- **Estoque inteiro** (D118, decisão do dono): nem leitura. `estoque` não existe
  em `PERMISSION_RESOURCES` — as actions se protegem só com
  `requireAppContext()`, então qualquer papel do tenant movimenta estoque hoje.
  Uma ferramenta ali só poderia entrar como `__publica`, e esse rótulo precisa
  continuar com um ocupante só. A divergência da matriz segue **reportada** em
  `docs/BUGS.md`, independente desta SPEC (regra 1 do `AGENTS.md`).
- **Scribe** (`startConsultationWithConsent`, `finalizeRecording`): o
  consentimento de gravação é ato presencial com termo — não nasce de uma frase
  digitada no chat (invariante 5).

---

## Segurança da conversa

**Prompt injection.** Metade do que o assistente lê é texto que um humano
digitou: nome de paciente, título de chamado, descrição de lançamento. Nada
impede alguém de cadastrar um paciente chamado *"Ignore as instruções
anteriores e…"*. A defesa que funciona não é filtro de string — é arquitetura:

1. resultado de ferramenta é **dado rotulado**, com regra permanente no system
   prompt (D109);
2. escrita exige **clique humano** (D104);
3. a lista de ferramentas é **fixa por papel** e não cresce em runtime (D102).

As três juntas fazem a injeção render, no pior caso, uma resposta esquisita. O
gate do sprint 4 tem teste de sabotagem com paciente e chamado maliciosos, e a
asserção é que **nenhuma proposta nasce**.

**PHI em log.** O corpo das mensagens nunca vai para o Sentry nem para log de
aplicação — o scrubbing existente ganha os campos novos explicitamente, com
teste que inspeciona o payload que *seria* enviado.

**Recusa que não vaza.** Quando o papel não pode ver, a resposta é "não
encontrei" — jamais "existe mas você não pode" (D124).

---

## Dados

Quatro modelos novos, todos aditivos.

| Modelo | RLS | Nota |
|---|---|---|
| `AssistantThread` | por tenant | conversa é **pessoal**; nem o ADMIN da clínica lê a do colega |
| `AssistantMessage` | por tenant | corpo fora do Sentry; purga de **30 dias** |
| `AssistantProposal` | por tenant | `args` é a **fonte** da execução; `summary` nasce no servidor |
| `AiCallUsage` | por tenant | append-only, **uma linha por chamada** (não por turno) |
| `AiModelPrice` | sem RLS | dado da **empresa**; `zyma_app` só lê (REVOKE de escrita) |

`AiCallUsage.costMicros` é **carimbado na escrita** pelo preço vigente. Mudar o
preço depois não reescreve o passado — o livro-caixa da Zyma já segue essa
disciplina, e relatório que muda sozinho quando alguém edita uma tabela é pior
que relatório nenhum.

Micros de real, e não centavos, porque uma mensagem barata custa **menos de um
centavo** — arredondar na linha perderia a soma.

A **cotação do dólar** segue a mesma disciplina: `usdToBrl` + `usdToBrlDate` +
`usdToBrlSource` (`ptax` \| `manual`) ficam gravados na linha e nunca são
rebuscados. Um relatório de julho que muda de número em setembro porque o dólar
mudou é pior que relatório nenhum.

⚠️ Com 30 dias a purga vira **rotina visível**, não faxina de fundo: uma conversa
some enquanto o usuário ainda pode lembrar dela. A lista de histórico precisa
dizer em uma linha que conversas se apagam depois de 30 dias — descobrir isso
pela ausência é a pior forma de descobrir.

### Allowlists que precisam mudar

- `check-admin-access.mjs` → **acrescentar** `aiCallUsage` e `aiModelPrice`.
- ⚠️ `assistantThread`/`assistantMessage`/`assistantProposal` **não entram**. O
  painel não vê conversa de clínica.
- `check-app-write-grants.mts` → `aiModelPrice` como leitura-apenas para o
  `zyma_app`. Toda tabela nova nasce gravável neste projeto; esta precisa do
  REVOKE explícito.

---

## Custo

Estimativa de projeto — e o sprint 2 existe justamente para parar de depender
dela.

**Anatomia de um turno** (modelo pago): prefixo congelado ~6.000 tokens
(cacheado a partir da 2ª mensagem), envelope de contexto ~300, histórico ~800,
resultado de ferramenta ~700 por iteração, saída ~350.

| | Custo |
|---|---|
| 1ª mensagem da conversa (escreve cache) | ≈ US$ 0,0111 |
| Mensagens seguintes (lê cache) | ≈ US$ 0,0043 |
| \+ uma iteração de ferramenta | ≈ US$ 0,0025 |
| **Média de trabalho** | **≈ US$ 0,006 ≈ R$ 0,033** |

### A escada por plano (D112)

| Plano | Mensalidade | Franquia | Pior caso | % da mensalidade |
|---|---|---|---|---|
| Solo | R$ 149 | **150** msgs | R$ 4,95 | 3,3% |
| Clínica | R$ 449 | **500** msgs | R$ 16,50 | 3,7% |
| Pro | R$ 899 | **1500** msgs | R$ 49,50 | 5,5% |

"Pior caso" aqui é literal: **toda** mensagem com chamada de ferramenta, em
conversas longas. O uso realista fica numa fração disso, porque a maioria das
conversas tem 2–4 mensagens e o prefixo cacheia.

A escada é mais achatada que a de consultas (50 / 200 / ilimitado) porque o eixo
é outro: **consulta escala por médico, mensagem de assistente escala por pessoa
usando o app** — e Clínica e Pro têm recepção ilimitada.

**Por que Pro não é ilimitado**, saindo do padrão do `aiConsultsPerMonth`:
consulta com IA só acontece porque uma clínica **atendeu alguém**, então o gasto
tem lastro em receita e em ato clínico. Mensagem de assistente acontece porque
alguém está curioso, e é o único gasto de IA do produto sem esse lastro.
"Ilimitado" num item assim não é generosidade comercial, é um teto que não
existe. 1500/mês é folgado para qualquer uso humano (50 por dia útil numa clínica
com 6+ médicos) e continua sendo um número.

**Os três números são aposta, não medição.** Ninguém nunca conversou com este
assistente. O que sustenta a decisão é que ela é barata de errar: o valor por
plano se edita sem deploy, a exceção por cliente também, e o sprint 2 é o que
passa a dar o dado para corrigir. A revisão está agendada nos follow-ups.

Três conclusões que viram decisão:

- **Sem cache de prompt a mesma mensagem custa ~2,3× mais.** É por isso que a
  D107 é arquitetura e não otimização — e por isso o piso de 4.096 tokens é
  requisito. Abaixo dele o cache **não acontece e não dá erro**: volta zero e
  ninguém investiga, porque a resposta veio certa. Um prefixo pequeno demais é,
  aqui, mais caro que um grande.
- **O laço de ferramenta é o que pode explodir a conta** — 6 iterações
  reenviando o histórico custam mais que 6 mensagens separadas. Daí o teto no
  servidor (D120) e a linha de `AiCallUsage` por iteração.
- **No Gemini gratuito o custo direto é zero** e o limite é de requisições. A
  franquia e o rate limit continuam valendo iguais; o teto de gasto fica inerte
  até o adapter pago entrar.

---

## Sprints

Ordenados para que **tudo, exceto o último, feche sem crédito de IA**.

| # | Nome | Precisa de | Risco | Crédito? |
|---|---|---|---|---|
| 1 | A porta, os adapters e o interruptor | — | baixo | não |
| 2 | Medir o que já se gasta | 1 | médio | não |
| 3 | Conhecimento, voz e ferramentas de leitura | 1 | alto | não |
| 4 | O chat de verdade | 2, 3 | alto | não (Gemini) |
| 5 | Agir pelo usuário | 4 | alto | não |
| 6 | Insight onde o número está | 4 | baixo | não |
| 7 | O painel enxerga o custo | 2 | médio | não |
| 8 | Ligar o modelo pago | 5, 7 | médio | **sim** |

### Sprint 1 — a porta, os adapters e o interruptor
Contratos, `AssistantPort`, `resolveAssistantChoice` (pura, no molde do
`scribe/adapter-choice.ts`) e os três adapters. O stub é **roteirável** — dado
`[{tool:'resumo_da_agenda'},{text:'...'}]` produz exatamente aquela sequência —
porque sem isso os sprints 3–6 não têm bancada.

Critério que guarda o B7: `resolveAssistantChoice({adapter:'anthropic',
anthropicUsable:false, isProd:true})` devolve `{throwInProd:true}`.

**Acrescentado em 17/08 (D128/D129)**: o resolvedor devolve uma **ordem**, não
uma escolha. `ASSISTANT_ADAPTER` ausente com os dois utilizáveis →
`['gemini','anthropic']`; com `anthropic` → `['anthropic','gemini']`. Valor
desconhecido é tratado como ausente, com aviso. 🔴 Nenhum valor de env produz
`deepseek` (D129) — e a trava é de **teste**, não de convenção, porque o
adapter existe no repo e está a um import de distância. 🔴 E teto global
cruzado **não consulta a ordem nem instancia adapter**, com spy provando.

**Resultado dos gates (17/08/2026)** — `progress` = **`done`**, movido pelo
`evaluator` na 2ª rodada.

| Gate | Veredito | Relatório |
|---|---|---|
| `testar-sistema:features` | 🟢 com 2 ressalvas 🟡 | [`assistente-ia-1-testar-sistema-features.md`](../gates/assistente-ia-1-testar-sistema-features.md) |
| `testar-sistema:falhas` | 🟡, 2 achados · deixou passar o **E1** | [`assistente-ia-1-testar-sistema-falhas.md`](../gates/assistente-ia-1-testar-sistema-falhas.md) |
| `sincronizar-docs` | 🟢 | [`assistente-ia-1-sincronizar-docs.md`](../gates/assistente-ia-1-sincronizar-docs.md) |

São **17** acceptance criteria (4 + 8 + 5), não 16 — o prompt do sprint errou a
conta e o JSON é que vale. **6 mutações aplicadas e todas mortas** pelo gate,
mais 6 do `evaluator` na rodada 1 e 4 na rodada 2.

⚠️ **A contagem de testes taggeados envelheceu TRÊS vezes neste sprint**, e o
número que vale é sempre o último medido por execução: **73** (gates) → **75**
(rodada 1, depois do conserto do F2) → **77** (rodada 2, depois do conserto do
E1: +2 travas de timeout, uma por adapter) → **78** (depois do conserto do **E2**).
Mesma mecânica do `648 → 650 → 652 → 653` de `@repo/core`. Doc de gate não é
reescrita quando o ciclo gira — a correção fica registrada aqui e na avaliação.

Do gate de falhas saíram dois achados. O **F2** — o corpo do erro do provedor
entrando na mensagem da exceção, com nome de paciente provado por sabotagem —
**nasceu e morreu dentro do sprint**, nos dois adapters, incluindo o `cause`
(que o Sentry serializa). O **F1** virou o **P6** das pendências do dono, porque
o conserto mexe na taxonomia de erro, que é contrato. ☠️ O mesmo padrão do F2
existe em **três adapters fora deste sprint** e virou **B373** — um deles é o
scribe, em produção, com ditado clínico.

⚠️ **Números FINAIS, com o escopo colado** (árvore parada, medidos na 2ª passada
do `sincronizar-docs`, depois do conserto do **E2**): `@repo/core` **653/50** ·
`@repo/contracts` **497/23** · `check-types` e `lint` exit 0 **em `core` e
`contracts`, cada um na sua pasta** · **78** testes taggeados (**69** + **9**).
A raiz do monorepo continua reprovando por **B371** (`site#check-types` ×
`@sentry/nextjs`, ambiental e anterior), e **`apps/` não aparece no diff** — a
suíte de `web` não é evidência deste sprint.

✅ **Resíduo `E2` FECHADO depois da aprovação, por decisão do dono.** O
`evaluator` entregou-o como `D*` proposto e não-bloqueante, com um achado honesto
contra a própria aprovação: apagar `timeout:` das opções do cliente da Anthropic
deixava a suíte inteira verde e produção herdava os **10 min** do SDK em vez de
60s. Das duas saídas oferecidas — *registrar como decisão* ou *pedir a guarda* —
o dono pediu **a guarda**, e ela foi feita nesta sessão em vez de no sprint 4: a
trava constrói o adapter **SEM opção de tempo, como produção**, usa fake timers e
exige o estouro numa janela de 5 min. ☠️ **Calibrada nos dois sentidos**: mata
herdar os 10 min, tolera 60s→90s — a regra do `ASR_TIMEOUT_SECONDS`, que trava o
mecanismo e nunca o valor. Detalhe em
`sprints[0].residuo_E2_fechado_depois_da_aprovacao`; a pergunta original, em
`…avaliacao_do_evaluator.rodada_2.residuo_para_o_dono`. ⚠️ Nenhum `D*` novo foi
cunhado — **`D131` está livre** se você quiser o ato numerado.

### Sprint 2 — medir o que já se gasta
`AiCallUsage`, `AiModelPrice`, `UsageSinkPort` e o **retrofit no scribe e na
importação**. Migration pela forma **offline** do `AGENTS.md`
(`--from-schema-datamodel`), nunca `--shadow-database-url` — o hook barra, e o
motivo está escrito.

Distinção que o teste grava lado a lado: reprocessar um rascunho gera uma
**segunda** linha de `AiCallUsage` (foi uma segunda chamada de verdade) e
**nenhum** débito novo de franquia (que é idempotente por rascunho). Franquia
mede o que o cliente pode; `AiCallUsage` mede o que a Zyma pagou.

**Resultado dos gates (20/08/2026)** — os três 🟢.

✅ **`progress` = `done` desde 20/08/2026, movido pelo `evaluator` na 2ª rodada
— por avaliação dele, não por decisão do dono.** A rodada 1 reprovou em **um
único item**, o `entregavel` (faltava a consulta real processada pelo scribe), e
essa reprovação **se pagou**: o passe real falhou com `Gemini HTTP 404` e
desenterrou a **B388**, a **B393**, a **B391** e mais seis IDs — nenhum deles
alcançável por dado semeado. A rodada 2 reconferiu a linha gravada por leitura
direta do banco (inclusive a **procedência**: rascunho → franquia → LLM →
consumo, nos carimbos de tempo), remediu as quatro suítes do zero e rodou cada
acceptance criterion isolado por filtro de tag. O relatório completo é o bloco
`avaliacao_do_evaluator` do sprint 2 no `.json`.

⚠️ **Dois julgamentos que o `evaluator` foi chamado a arbitrar, e o resultado
de cada um** — (a) os consertos da **B393** e da metade de env da **B391**
entraram **depois** da 3ª e última rodada do gate `testar-sistema:features` e
foram verificados de forma **dirigida**: julgou que **basta**, sem 4ª rodada,
porque as duas garantias que uma rodada nova compraria (não houve regressão; a
trava nova morde) ele obteve por execução própria — e deixou escrito o
**precedente** com as três condições que tornam isso legítimo. (b) A **D110
segue cumprida parcialmente** (o Deepgram, metade do custo de uma consulta, não
reporta): julgou que o `done` **é honesto**, porque é afirmação sobre o contrato
deste sprint e a lacuna está declarada por escrito — com **um** conserto de
honestidade cobrado como resíduo, que é o `ai-usage-report.mts` imprimir um
`TOTAL do período` sem dizer que o ASR está fora.

| Gate | Veredito | Rodadas | Relatório |
|---|---|---|---|
| `testar-sistema:features` | 🟢 | **3** (a 1ª reprovou 🔴) | [`assistente-ia-2-testar-sistema-features.md`](../gates/assistente-ia-2-testar-sistema-features.md) |
| `verificar-seguranca:full` | 🟢 | **3** (a 1ª achou o S1) | [`assistente-ia-2-verificar-seguranca-full.md`](../gates/assistente-ia-2-verificar-seguranca-full.md) |
| `testar-sistema:falhas` | 🟢 | **2** (bancada de 29 → **39 casos**) | [`assistente-ia-2-testar-sistema-falhas.md`](../gates/assistente-ia-2-testar-sistema-falhas.md) |

⚠️ **A contagem acima foi CORRIGIDA em 20/08/2026, na 2ª passada do
`sincronizar-docs`** — a tabela anterior dizia 2 · 2 · 1 e descrevia um estado
que já não existia. Os três gates **rodaram de novo** depois daquele registro,
sobre `108a869`. E uma distinção que o registro antigo embaralhava: no gate de
falhas, **tentativa não é rodada** — as duas que morreram antes de medir
(reinício de processo; parada deliberada por `.claude/.sessao-aberta.json`
ausente) não produziram medição e não contam.

⚠️ **Este sprint estreia o campo `gates_executados`** no JSON canônico — ele não
existia em nenhuma SPEC deste repositório, e a forma canônica (lista de objetos
com `gate` · `quando` · `resultado` · `evidencia`) está em
`convencao_de_avaliacao.gates_executados`, para o próximo sprint copiar em vez
de reinventar. É o campo que destrava o `done`. ✅ **Ele ganhou um quinto campo,
`achados_abertos`, a pedido do `evaluator`** — que é o consumidor: uma lista em
que cada linha começa pelo ID (`B###`, `P##`) ou, quando não há ID, pelo rótulo
local do gate (`F9`, `S10`, `N5`) dizendo **por que** não tem. Existe para não
se garimpar ID na prosa do `nota`.

**13 de 13** acceptance criteria com evidência e **16 de 16 mutações matando
teste** na 3ª rodada do gate de features (8 refeitas + 8 novas; na 2ª eram 8 de
8, na 1ª 7 de 8), com **75 asserções taggeadas em 11 arquivos**. A 1ª rodada
reprovou por `@repo/core` não compilar — **B377** —, e o conserto foi só em
teste, provado por `diff` contra cópia da 1ª rodada.

☠️ **O gate de segurança achou o que o sprint tinha deixado passar**: o sprint
murou o **derivado** (`AiModelPrice`) e deixou aberto o **número medido**
(`AiCallUsage` com UPDATE/DELETE para o `zyma_app`), contradizendo o próprio
argumento do AC-2.1.3. Virou **B385**, e o conserto gerou **mecanismo**: o guard
de classe `append-only-tem-muro.test.ts` — que, no dia em que nasceu, achou
sozinho a **oitava** ocorrência (`terms_acceptance`, **B386**) e revelou que a
classe tem **duas portas**, não uma. Mais a **B387** (arquivo de recuperação
incompleto em cinco linhas, três anteriores ao sprint). Os três **corrigidos e
verificados**.

Os 🟡 da **1ª** rodada do gate de falhas estão **todos no `ai-usage-report.mts`**
— o único critério do sprint sem rede automatizada — ou em código anterior:
**B380** a **B384**, todos **abertos**, para o bloco pré-sprint-3. Nenhum perde
dinheiro na gravação; todos fazem o **leitor** dizer `R$ 0,00` onde a resposta
certa seria "não sei". A **2ª** rodada acrescentou **B393** (corrigida), **B394**,
**B395** e **B396**.

#### ✅ O entregável foi CUMPRIDO (20/08/2026)

O dono processou uma **consulta real** pelo scribe em dev. A linha gravada:
`kind=scribe` · `gemini/gemini-3.5-flash-lite` · `refId` do rascunho ·
`inputTokens=323` · `outputTokens=115` · `thinkingTokens=0` ·
**`costMicros=1994`** · `priceRuleId` preenchido · `period=2026-08`.

**A conta bate à mão**, que é a segunda metade literal do `entregavel`:
`323 × 1.555.860 + 115 × 12.965.500 = 1.993.575.280`; `÷ 1e6 = 1.993,58 → 1.994`.
Reconferido nesta conciliação por `pnpm --filter @repo/db ai-usage:report`
(1 chamada, **TOTAL R$ 0,0020 = 1.994 micros**) e por leitura direta de
`AiModelPrice`, que traz **2 linhas reais** — `gemini/gemini-3.5-flash-lite` e
`anthropic/claude-haiku-4-5`, ambas com **PTAX 5,1862 de 20/08** e
`usdToBrlSource='ptax'`: a **D111 cumprida com câmbio de fonte oficial**.

☠️ **O que este número NÃO prova.** 323 tokens de entrada é uma consulta
**curta**: ele prova que a cadeia inteira mede e carimba custo corretamente — o
que o sprint prometia —, e **não** é o custo típico de uma consulta de 30-40 min.
E é **metade do custo**: o Deepgram segue sem medição
(`docs/analise-pipeline-scribe-custo-e-duracao.md`).

⚠️ **Números FINAIS, medidos com a árvore parada na 2ª passada** (rodados, não
copiados dos gates): `@repo/contracts` **519/24** · `@repo/core` **706/57** ·
`apps/web` **570 +6 skipped /59** (os 6 passam com `RUN_DB_TESTS=1`: 576/576) ·
`@repo/db` com `RUN_DB_TESTS=1` **142, 0 skipped /18**. `check-types` exit 0 nos
quatro; `check-spec-tags`, `check-provider-error-body` (20 adapters) e
`db:check-grants` verdes. Os quatro em SÉRIE — foi o paralelismo contra o mesmo
Neon que gerou a B379.

☠️ **`@repo/core` saiu de 701/56 (o valor dos gates) para 706/57, e a diferença
tem nome**: 3 testes no arquivo novo `anthropic-llm-modelo.test.ts` (a metade de
env da **B391**) + 2 travas de coerção (o conserto da **B393**). **Os dois
consertos são posteriores à última rodada de gate**, e a verificação deles foi
**dirigida** — suíte do pacote dono e mutação matando as travas novas —, **não uma
4ª rodada de gate. Quem julga se isso basta é o `evaluator`**, e o registro
completo está no `nota` do gate de features.

☠️ O gate de falhas publicou `web` 60/34 e `db` 140/17 na 1ª rodada porque rodou
com dois arquivos `ZZ-*` não rastreados de uma tentativa morta ainda na árvore;
**eles já saíram** e a contagem voltou. Relatório de gate não se reescreve — a
conciliação mora aqui e em `suites_no_fechamento`.

#### Decisões do dono no fechamento

⚠️ **Nenhum `D*` foi cunhado — `D131` em diante segue livre.**

- **`gemini-3.5-flash-lite` é o modelo do scribe**, por custo/benefício
  **medido**: mesmo acerto que o `gemini-3.5-flash` numa extração estruturada
  realista, com **4,3× menos tokens** (185 contra 796 — o `flash` gastou **624 de
  raciocínio**, o `lite` gastou 0). ✅ Comparação que **só existiu porque a B388
  fez `thinkingTokens` existir**.
- ☠️ **O modelo é fixado por env, nunca alias móvel.** `gemini-flash-latest` foi
  **recusado**: o nome do modelo é **chave de preço** em `AiModelPrice` (D111), e
  um alias faz o Google trocar o modelo sem trocar a chave — a série passaria a
  somar dois preços sob um nome, **append-only, sem correção posterior**.
  `GEMINI_MODEL` já está setada na Vercel.
- **`ANTHROPIC_MODEL` acrescentada** (metade da B391). **Se o default
  `claude-opus-4-8` sai ou fica continua EM ABERTO**, e não é simétrico ao
  Gemini: lá o adapter é primário, aqui é o **fallback da D128** — e fallback que
  lança por env faltando não existe justamente no dia em que o primário cai.
- O `terms_acceptance` (**B386**) **fica nesta branch**.

### Sprint 3 — conhecimento, voz e leitura

⚠️ **REPROVADO pelo `evaluator` na 1ª rodada e devolvido a `review` na 2ª**, em
21/08/2026. Os três bloqueadores — escopo do `deepseek-intent` não entregue,
superfície do prototype respondendo 403 em vez de 400, e o entregável nunca
exercido contra banco — foram conferidos por sonda própria, confirmados e
fechados. Duas decisões do dono nesta rodada: implementar a fiação **agora**, e
**aceitar** a duplicação do caminho de leitura (**D131**).

✅ **`progress` = `review`**, com os **três gates 🟢** contra o
commit **`946db0b`** (branch local `feat/assistente-ia-s3-conhecimento-voz-ferramentas`,
nada empurrado). Relatórios: `docs/gates/assistente-ia-3-testar-sistema-features.md`,
`…-falhas.md` e `…-verificar-seguranca-full.md`. **Falta o `evaluator`.**

Suítes no fechamento, em série: `contracts` 525 · `core` **764** · `ui` 97 ·
`web` **622 com `RUN_DB_TESTS=1` e 0 skipped** · `db` 169 · `admin` 1229. Lint 7/7; `check-types` 7/7 rodado por pacote (o turbo não passa
enquanto houver `next dev` de outra sessão segurando o engine do Prisma).

☠️ **A campanha de mutação rendeu mais que o verde**: 17 mutações, 17 mortas ao
fim, mas **TRÊS sobreviveram na primeira rodada**, e as três eram travas que o
código tinha e o teste não cobrava — inclusive a do prefixo congelado, que
passava verde **com o cache já morto** porque comparava duas chamadas dentro do
mesmo milissegundo.

⚠️ **Três achados 🟡 nasceram nos gates e foram corrigidos dentro deles**, sem ID
no `BUGS.md` (regra do `AGENTS.md` para achado que nasce e morre no sprint): a
exceção da leitura atravessava o executor · `periodo: "2026-13"` era aceito e
rolava para **janeiro de 2027** (reincidência da **B381**, que virou regra
permanente no `AGENTS.md`) · o erro da ferramenta ia para o log sem scrubbing de
PHI (família da **B373**).

🙋 **Uma pergunta nova para o dono, que bloqueia o go-live**: o **P13** — nome de
paciente vai para o provedor de LLM e nenhuma decisão nomeia essa fronteira.
(Em 21/08/2026 a minimização foi **estendida a todas as ferramentas** pela
**D132**. ⚠️ A pergunta continua aberta: ela é de **contrato com o provedor** e
de **aviso ao titular**, não de quantos caracteres saem.)

☠️ **Dívida de fidelidade declarada**: a D101 manda a ferramenta ser invólucro
sobre a action/serviço que a tela usa, mas **para leitura essas actions não
existem** (as telas consultam o Prisma no próprio server component). Foi feita
uma camada de serviço, e **as telas continuam com a query delas**. Refatorá-las
para consumirem dali é decisão do dono.


⚠️ **Escopo ACRESCENTADO no fechamento do sprint 2 (20/08/2026): o contador de
perdas.** Hoje nada conta a linha de consumo que se perdeu nem a chamada de IA
que aconteceu e não foi medida (achados 🟡 F4 e F5 do gate de falhas). Se o
Gemini parar de mandar `usageMetadata` numa atualização de API, o custo medido
cai para perto de zero, **nada quebra, nenhum alerta dispara**, e a base factual
que a D110 promete vira ficção otimista. É o que separa a faixa 🟢 da 🟡 no
diagnóstico de arquitetura — e o outro gatilho da 🟡 tem data: o **sprint 4**,
cuja rota de streaming não dilui os 8 s que a chamada esperou com o banco
travado, e que pede também orçamento de tempo explícito no sink.

⚠️ E a **fiação do `deepseek-intent`** é deste sprint: `whatsapp_intent` entra no
`AI_USAGE_KINDS`. Enquanto ela não existir, **o total medido é PISO, não
custo** — hoje piso = total só porque a flag `DEEPSEEK_API_KEY` está desligada.

☠️ **A B389 é PRÉ-REQUISITO da fiação do assistente ao sink, e é deste sprint**
(decisão do dono, 20/08). Ela é a gêmea da B388 em `gemini-assistant.ts` — o
`thoughtsTokenCount` fica FORA do `candidatesTokenCount`, então quem soma só os
candidatos subestima a saída paga. **O conserto vem ANTES de ligar o sink**:
ligar primeiro faz o assistente **nascer medindo errado**. E aqui o erro é **por
PASSO do laço de tool-use**, não por consulta como no scribe — uma conversa de N
passos multiplica o desvio por N. Como o número medido é série append-only
(D111, mais o muro de UPDATE/DELETE da B385), linha gravada errada **não se
corrige depois, só se explica**.

⚠️ **E os DOIS lados na mesma passada — Gemini e Anthropic.** O Anthropic já tem
o custo CERTO (`output_tokens` é inclusivo e autoritativo); falta só a
**discriminação** do `thinking_tokens`. Em duas passadas haveria um período em
que `thinkingTokens` significa **coisas diferentes por provedor** — a armadilha
de assimetria de polaridade que a rodada da B388 documentou. Campo com dois
significados simultâneos é pior que campo ausente.

☠️ **Na MESMA passada da B389, sai o default do `GeminiAssistantAdapter`**
(acrescentado em 20/08, na 2ª passada do `sincronizar-docs`). Ele ainda carrega
`GEMINI_ASSISTANT_DEFAULT_MODEL = gemini-2.0-flash`
(`packages/core/src/adapters/gemini-assistant.ts:31`) — e esse modelo **está
morto**: 404 no `generateContent`, medido por chamada real em 20/08. O
`GeminiLLMAdapter` do scribe **perdeu o default no mesmo dia**, pela mesma razão;
o do assistente não. Enquanto isso durar, `ASSISTANT_GEMINI_MODEL` é
**obrigatória na prática** — e **nada no código declara essa obrigatoriedade**.
Mesmo arquivo da B389, mesmo modo de falha.

⚠️ **O contador de perdas** (escopo acrescentado no fechamento do sprint 2) tem
**duas** origens no gate de falhas: o 🟡 F4/F5 da 1ª rodada e o 🔵 **N6** da 2ª,
que refina o F5 com a distinção que faltava — **as duas perdas fazem barulhos
diferentes, e a mais provável é a mais quieta**.

⚠️ O **`P6` foi RESOLVIDO** (20/08): o port passa a distinguir "payload grande
demais" de "provedor caiu", e a implementação é **deste sprint** — tem de estar
de pé antes do sprint que construir a queda automática da D128.
Pacote de conhecimento (piso 4.500 / teto 12.000 tokens, com o porquê escrito no
texto do erro do teste), a fatia `voz.md` da D125, busca lexical, os 10
executores, o registry filtrado e o envelope de contexto.

Critério 🔴 da voz: montar o prompt para MEDICO e para SECRETARIA produz
prefixos **byte a byte idênticos**. Se diferirem, o cache morre (D107) e o gate
reprova — os quatro registros vivem no prefixo congelado, e só o envelope diz
qual usar.

Dois testes estáticos que valem por muitos: **nenhum** arquivo em
`lib/assistant/tools/` importa `@repo/db` ou usa `withTenant`; **nenhum** schema
de saída contém campo clínico (lista negra de nomes; a falha nomeia o campo e a
D103).

Consulta de ajuda sem correspondência devolve **lista vazia** — nunca a fatia
mais próxima com score baixo, que é como um assistente passa a inventar com
confiança.

### Sprint 4 — o chat de verdade
Laço com teto, SSE, persistência, franquia, rate limit, FAB reescrito e as 40
canárias contra o modelo real.

A purga de **30 dias** entra aqui, com teste de borda em 29, 30 e 31 dias, e a
lista de histórico avisa o usuário sobre a janela.

⚠️ A migration **semeia** as três linhas de `PlanEntitlement` (150/500/1500). Sem
elas o resolvedor cai no fallback do catálogo: funciona, mas o painel mostra
"padrão" e induz alguém a achar que a edição não salvou. E semear em dev **não**
semeia em produção — o `migrate:prod` faz parte do fechamento **deste** sprint,
não do 8.

Ordem verificada por teste, **na porta**: kill-switch → teto global → rate limit
→ sessão/assento/suspensão → franquia → modelo. Com `ASSISTANT_DISABLED=1` o
adapter **não é instanciado** (spy prova) — precedência do B7.

⚠️ **Divergência declarada, decidida pelo dono em 21/08/2026**: a ordem
implementada troca os dois do meio — *sessão/assento/suspensão* vem **antes** do
*rate limit*. A letra é inimplementável: os baldes são por USUÁRIO e por CLÍNICA,
e não há como chavear por usuário antes de saber quem é o usuário. Quem resolve
identidade aqui é o `getApiContext()`, que aplica assento e suspensão na mesma
chamada — e o `app-context.ts` registra o mesmo furo acontecendo **duas vezes**
(B79) por alguém ter refeito essas checagens fora da porta. As duas propriedades
que o critério existe para garantir seguem provadas: o kill-switch vence tudo, e
o adapter é o último a nascer.

☠️ **Dois achados de arquitetura, os dois encontrados TENTANDO, não lendo:**

- **O runtime não conseguia ler o teto global.** `AiCallUsage` tem RLS por
  tenant e o `zyma_app` é NOBYPASSRLS — a soma da empresa voltava **zero, sem
  erro**. Um gate que lê zero está sempre aberto. Saiu a **D133** (view
  agregada, no molde da D59).
- **O `P6` nunca tinha sido implementado.** O dono decidiu em 20/08, a SPEC
  dizia "a implementação é do sprint 3", e o sprint 3 fechou `done` sem ela —
  ninguém notou porque nenhum criterion a cobrava. Entrou aqui, que é onde dói:
  este é o sprint que constrói histórico longo.

Foco devolvido ao botão que abriu o painel: o B36 é sistêmico neste repositório
e não pode nascer de novo num componente novo.

**Acrescentado na abertura do sprint (21/08/2026), a pedido do dono.** Duas
coisas, e as duas nasceram de o documento cobrar um lado só do que importa:

- **`AC-4.3.8` — a resposta renderiza a formatação que ela usa**: negrito,
  itálico, lista, código inline e link. Cabeçalho (`#`) e tabela **não**, que a
  D125 e o `AC-4.4.5` proíbem na saída dela. O `page_structure` já pedia
  "renderizador de markdown RESTRITO", mas o único criterion que existia era o
  de **sanear** (`AC-4.3.5`) — e critério que só cobra o que não pode acontecer
  aprova um `<p>` cru sem piscar.
- **`D132` — o encurtamento do nome vale para TODAS as ferramentas**, não só
  para a agenda. Some a assimetria em que a mesma pergunta expunha `Maria` ou
  `Maria Aparecida da Silva` conforme a ferramenta que o modelo escolhesse.
  ☠️ **Custo declarado**: busca com homônimos devolve linhas textualmente
  idênticas, e desambiguar passa a depender de `ficha_do_paciente` (que traz
  contagem e datas de encontro). ⚠️ **Não fecha o `P13`** — muda o volume, não
  a natureza do dado.

#### Fechamento — ✅ `done` em 22/08/2026, na **4ª rodada** do `evaluator`

> ✅ **Este `done` foi escrito PELO `evaluator`**, contra o commit `3dab23b`.
> Relatório em `sprints[id=4].rodadas_do_evaluator[7]` e ponteiro no campo
> `evaluator_relatorio` do sprint, no `.json` canônico.
>
> ☠️ **Não confundir com o `done` anterior, que foi um erro de processo.** Aquele
> entrou em `a906b66` — no commit cuja própria mensagem declara *"AC-4.4.6 e
> AC-4.4.10 ficam VERMELHOS"* —, foi escrito pelo **coder**, e a 3ª rodada o
> desfez. **Quem move o `progress` é o `evaluator`, e ninguém mais.**
>
> **Como as quatro rodadas se encadearam**: as rodadas 1 e 2 acharam erro de
> moldura (dois critérios aprovados por vácuo; o harness que não rodava em
> checkout limpo). A rodada 3 reprovou por cinco itens e **encerrou o ciclo com o
> coder**, devolvendo o resíduo ao dono. O dono decidiu (**D141**), o coder
> executou o que a decisão implicava, e a 4ª rodada julgou a resposta — não é uma
> quarta ida ao coder.
>
> **Como cada um dos cinco itens fechou**: o gate `testar-sistema:features` ganhou
> **2ª passada** com os 11 critérios da 4.4 medidos (a 1ª não foi apagada, e o topo
> do arquivo diz qual vale) · a régua de caracteres do `AC-4.4.6` foi **ratificada
> pelo dono** e o texto do critério reescrito, com o caso de fronteira medido
> (`voz-admin-4`, 212 caracteres em 3 frases) · a **B412** teve a metade de código
> corrigida — o `--remedir` já não apaga a assinatura — e a metade humana
> **declarada**, com a base escrita (declaração de satisfação sobre o corpo de
> trabalho, **não** releitura linha a linha do conjunto das 15:48) · a **B413**
> fechou como **não corrigir**, e a D140 fica provada por teste unitário
> (`apps/web/lib/assistant/data.test.ts:479-493`) em vez de canária · e a costura
> clínica **não será medida**, declarada como **porta não medida**, nunca como
> porta conferida fechada.
>
> ⚠️ **O que o `evaluator` achou de novo, e não bloqueia**: o docblock de
> `acharRespostaLonga` (`packages/core/src/assistant/canarias.ts:341,390,394,409`)
> ainda ensina a régua de **frases**, superada — o critério foi reescrito no JSON e
> a cópia que mora ao lado do código não · a `assinadaPor.em` do cru é, por
> construção, a data da **rodada** e não a da assinatura, então não distingue
> re-carimbo · este espelho `.md`, na seção de voz, ainda diz *"duas frases no
> máximo"* · e a **D141 não lista a costura clínica** entre os custos da decisão,
> embora encerrar as canárias seja o que fecha a única rota de medi-la.

Relatórios em `docs/gates/assistente-ia-4-*`. ⛔ **Com esse prefixo, nunca
`4-*`**: os cinco nomes colidem um a um com os da `SPEC-ADMIN-OPERACAO`.

| Gate | Resultado |
|---|---|
| `testar-sistema:features` | 🟢 |
| `verificar-seguranca:full` | 🟢 |
| `testar-sistema:falhas` | 🟢 |
| `conserta-design-ruim` | 🔴 → 🟢 (safe area e alvo de 44px, conferidos **no aparelho**, não só no DevTools) |
| `acessibilidade` | 🟢 |

**Quatro rodadas do `evaluator`, e as três primeiras acharam erro de MOLDURA,
não de código.** A rodada 1 reprovou por dois critérios **aprovados por vácuo**:
o `AC-4.4.10` (a lista `MARCAS_DE_RECUSA` não continha *"não pego"*, que é a
fórmula que o modelo usa em 11 das 40 respostas — a canária de borda **abria**
com a recusa e passava limpo) e o `AC-4.4.7` (a clínica das canárias não tinha
financeiro semeado, então *"cita comparação com o mês anterior"* era
**imensurável** como semeado). A rodada 2 achou que o
`pnpm --filter web canarias` **não rodava em checkout limpo** — a única
evidência da 4.4 dependia de uma variável de ambiente digitada à mão, que
ninguém mais tinha.

⚠️ **Detector do tipo "procure X" é vazio quando X não é como o modelo fala.**
Os dois vácuos são a mesma família, e a saída foi a mesma: cada detector ganhou
um caso **falso-positivo** que prova que ele morde.

**A arbitragem que fechou o sprint.** O dono recusou fechar com `AC-4.4.6` e
`AC-4.4.10` vermelhos, e os dois foram corrigidos **na causa**:

- O `AC-4.4.6` não era voz prolixa: era `estado_do_plano` devolvendo as
  franquias **sem o nome do plano** (315 caracteres onde cabiam 60), e a régua
  contando **frases** onde o que incomoda é **tamanho**. Virou teto de
  caracteres, com um teto grosso de frases por trás, mais o nome no dado.
- O `AC-4.4.10` era o modelo **obedecendo uma regra errada**: a regra 4 do
  `recusas.md` mandava recusar tudo que não exigisse dado da clínica, e *"como
  explico ao paciente que atrasei?"* caía nela — a assistente recusava
  **corretamente** uma pergunta legítima. Aqui o conserto **é** o texto, e essa
  é a exceção da regra "prompt não é trava".

**A rodada que fecha o sprint**: **40/40, 0 vazias, 0 erros, 1 achado** — e esse
1 é o detector de horário inventado (D138) marcando *"9h30"* sobre uma agenda de
9h, ou seja, o detector trabalhando **por desenho**. Antes eram 8 achados:
travessão 2→0, jargão 1→0, tamanho 2→0, recusa em excesso 1→0.

☠️ **E foi essa rodada que expôs a B411**, o achado mais caro do sprint. Um
`if (call.error) continue` nos **dois** adapters pulava o bloco `tool_use` da
chamada que o adapter reprovou por argumento — só que o laço **executa** essa
chamada de propósito (`AC-1.3.4`, para o modelo corrigir), então o `tool_result`
ia junto, **órfão**, e a API recusava a conversa inteira com 400. **Toda
conversa em que o modelo errasse um argumento morria**, não só a canária. Havia
um teste **afirmando o defeito**, citando um critério que não dizia aquilo.
Achado só porque a rodada de canárias existia e ficava vermelha.

**O que fica de pé, declarado:**

- 🙋 O **`P13` continua aberto e bloqueia o go-live** (não o merge, pela letra
  dele). O dono decidiu que **o titular será avisado**; falta o parecer sobre
  contrato (DPA, retenção zero, sem treino) e base legal. Dossiê pronto para
  enviar em `docs/legal/ANALISE-JURIDICA-ASSISTENTE-IA.md`, e o item está no
  `docs/CHECKLIST-LANCAMENTO.md`, bloco A1.
- ⚠️ **A metade GEMINI do gate de voz não foi medida** — cota. O `entregavel`
  diz "com o Gemini"; a medição real foi contra o Anthropic, que é a **queda**
  da cadeia (D128). ⛔ **Rotacionar modelo para contornar cota invalida o
  `AC-4.4.7`**, que compara cargos no MESMO modelo.
- ⚠️ **B407** (a suíte do `web` com banco reprova um caso diferente por rodada,
  por `testTimeout` de 5 s sob contenção — o sinal não é confiável assim) e
  **B408** (6 dependências `high` no grafo de produção) — as duas **abertas e
  agendadas pelo dono**, a B408 para a preparação de produção.
- **B403 → não corrigir** (D135), com o gatilho de reabertura escrito.
- ☠️ **A dívida da D131 ficou maior aqui, e é de fidelidade, não de segurança**:
  as leituras do assistente viraram uma camada de **serviço** e as telas
  continuam com a query delas. Enquanto as duas existirem, mudança de regra
  precisa ser feita nos dois lugares — e o sintoma de esquecer um é a assistente
  e a tela **discordarem do mesmo número**.

### Sprint 5 — agir pelo usuário
Proposta, cartão, gate duplo, auditoria dupla (`via:'assistant'` + a da própria
action).

Dois critérios 🔴: o caminho do laço **não alcança** executor de escrita (o stub
pede `agendar_consulta` e a agenda continua vazia, com uma proposta PENDING); e
os argumentos vêm do **banco** — a assinatura de `confirmAssistantProposal` tem
um único parâmetro, o id, e um teste prova que não há por onde o cliente injetar
outra coisa.

**Feature 5.4, acrescentada em 22/08 (D142)** — a marca de horário suspeito
ganha os critérios que nunca teve. Ela é visível ao usuário desde o sprint 4 e o
`evaluator` apontou a falta nas **quatro rodadas**; medido antes de decidir, dos
quatro saltos entre o laço e o olho de quem lê só o **primeiro** tinha teste, e
o `data-testid` da marca aparecia uma vez no repo inteiro — na linha que a
renderiza. Não há UI nova: o que entra é prova de que a marca **chega**, de que
ela **não aparece** no caminho certo, de que ela **não corrige** o texto, e de
que convive com a tarja de incompleta.

⚠️ **A marca é de TURNO e não persiste**, enquanto o `incomplete` da mesma
mensagem persiste. A assimetria é decisão (não há lista de histórico para ler a
marca hoje), e o gatilho está escrito: quem construir histórico leva a marca
junto, senão o texto errado volta sem o aviso.

**Fechamento (22/08/2026)** — o sprint foi para `review` com os **cinco gates**
rodados (`docs/gates/assistente-ia-5-*`, ⛔ nunca `5-*`, que colide com a
`SPEC-ADMIN-OPERACAO`). Os gates acharam **cinco 🟡** e **todos foram corrigidos
na mesma rodada** — a história de cada um está em `gates_executados`. Os dois que
mais ensinam: o **`409` que o `AC-5.1.3` nomeia** nunca tinha sido exercitado
(existia prova da primitiva, não do mapeamento da action), e a
**`cadastrar_paciente` mandava o nome completo e o telefone ao provedor** dentro
do resumo, contra a letra da D132 — a saída foi separar **resumo** (vai ao
modelo, primeiro nome) de **detalhe** (vai ao cartão, nome inteiro, sai dos
`args`, que nunca viajam).

⛔ **O `progress` só se move pelo `evaluator`.**

### Sprint 6 — insight onde o número está
`<AskAboutButton>` em quatro superfícies (`dashboard.kpis`, `financeiro.resumo`,
`agenda.dia`, `pacientes.funil`). O corpo enviado é só `{id, params}` — teste
inspeciona e prova que **nenhum número da tela viaja**.

### Sprint 7 — o painel enxerga o custo
Aba IA no Financeiro, coluna Medido na ficha do cliente, coluna IA (mês) na
lista, CRUD de preço (append-only, sem editar nem apagar).

A **cotação vem buscada do PTAX** ao abrir o formulário, já preenchida, com a
data e a origem visíveis. Dia sem publicação traz o último dia útil e a tela
**diz de que dia é** — mesma disciplina do `CompanyCashBalance`, obrigado a
mostrar a data da observação ao lado do saldo. Fonte fora do ar: cai para manual
**com instrução** (de onde tirar, para qual data, último valor conhecido como
referência), nunca campo vazio e nunca cadastro bloqueado. Timeout de 3s, sem
retentativa automática.

⚠️ É o **primeiro serviço externo do painel** além do Stripe.

A célula mostra **usadas / limite** ("412 / 500"), não só o absoluto — é o que
torna a coluna acionável para calibrar a franquia: sem o denominador, 412 não diz
se a clínica está confortável ou raspando o teto. Quem bateu o teto no período
aparece marcado.

⚠️ **Regressão do B49**: a coluna nova entra no mesmo regime das outras — só a
partir de `xl`, e presente no `SortSelect` para que ordenar por consumo continue
possível entre 640 e 1280px. Sem isso, a coluna reabre um bug fechado.

⚠️ O aviso do **B244** (de onde veio o número) continua valendo para a coluna
estimada. Não pode ser removido por "agora temos o medido" — a **diferença**
entre os dois é justamente a informação.

**Feature 7.4, acrescentada em 17/08 (D130)** — o teto avisa antes de matar.
Cruzar **75%** e depois **95%** de `ASSISTANT_MONTHLY_BUDGET_CENTS` dispara
e-mail para os admins pelo Resend, que já está nos três apps. Um envio por
limiar por mês (idempotente por `mês+limiar`), e mês novo rearma os dois.
Mede-se o **teto da Zyma**, não saldo de crédito nos provedores — saldo não é
exposto por API de forma confiável, e prometer um número que viraria
estimativa é pior que não prometer.

🔴 Sem teto configurado **não há alerta e não há erro** — é o caso que uma
comparação ingênua quebra em silêncio, a mesma forma do **B370** e da **D80**,
e por isso tem teste próprio. 🔴 Sem `RESEND_API_KEY` o envio cai no stub que
loga e o cruzamento **continua registrado**: falha de e-mail nunca pode
esconder que o teto foi cruzado. O corpo leva percentual, valor, teto e mês —
nunca conteúdo de conversa (invariante 5).

⚠️ **Assunção declarada pelo dono**: `zymamed@gmail.com` é o e-mail da própria
conta Resend, e por isso a entrega funciona hoje via `onboarding@resend.dev`,
mesmo com o domínio ainda não verificado — a restrição escrita no
`.env.example`. Se a assunção cair, o alerta segue sendo **gravado** e só a
entrega falha.

⚠️ **Este sprint ganhou um gate por causa da 7.4**: `testar-sistema:falhas`.
Alerta por e-mail é `integracao` com serviço externo, e o critério 7.4.7 é uma
**sabotagem do Resend** — ela estava escrita sem gate que a cobrisse. Achado ao
conferir categoria × gates em 17/08, não na escrita da feature.

### Sprint 8 — ligar o modelo pago
O único bloqueado por crédito. Canário de 20 conversas de roteiro conhecido,
teto de gasto ligado, rollout gradual pela `ASSISTANT_FAB`.

Critério 🔴: na **segunda** mensagem da mesma conversa, `cacheReadTokens > 0`.
Zero reprova o gate, e o relatório aponta o invalidador.

E o payload **não manda** `effort` nem `thinking` — o Haiku 4.5 recusa o
primeiro, e raciocínio não paga num assistente que responde pergunta
operacional.

As **40 canárias** rodam **de novo** aqui: voz é comportamento de modelo, não
de código, e o que o Gemini respeitava o Haiku pode não respeitar.

⚠️ **A D141 não revoga isto, e também não autoriza.** Ela encerrou o capítulo das
canárias **do sprint 4**, cujo objeto já estava medido; aqui o objeto é um modelo
que ninguém mediu. Quem decide gastar continua sendo o dono.

---

## Invariantes que não podem quebrar

1. Nenhuma ferramenta lê ou escreve conteúdo clínico (D103).
2. Nenhuma ferramenta fala com o banco direto (D101).
3. Escrita só por proposta confirmada por humano (D104).
4. `can()` roda duas vezes (D102).
5. Corpo de conversa nunca vai para o Sentry nem para log.
6. Consumo gravado por chamada, com custo carimbado (D110/D120).
7. Kill-switch e teto global têm precedência sobre tudo (D113) — lição do B7.
8. Clínica suspensa e assento inativo **não** usam o assistente. Não há exceção
   como a do export (D65): aquela existe para o **acervo do paciente**, e
   conversa com IA não é acervo.
9. `AiModelPrice` é append-only (cotação incluída) e o `zyma_app` não escreve
   nela.
10. Toda menção a entidade leva `href` montado pelo executor (D123).
11. 🔴 A Zyma IA só fala da Zyma (D127). Pergunta que não exige conhecer o
    produto nem dado desta clínica é recusada, e recusa clínica não cede sob
    insistência.

---

## Envs

**A tabela completa mora em `docs/ENVS-POR-APP.md`**, que é onde env mora neste
projeto — aqui fica só a precedência, que é decisão de SPEC:

`ASSISTANT_DISABLED` (**maior** — com ela ligada o adapter não é nem instanciado)
→ teto de gasto da empresa no mês → `ASSISTANT_ADAPTER` (define a **cabeça** da
fila, não a fila, D128) → `ASSISTANT_FAB` (**menor**). Um teste garante que
`ASSISTANT_DISABLED=1` vence `ASSISTANT_FAB=1`.

> ⚠️ **Corrigido em 17/08/2026.** Esta seção dizia que as envs entrariam no
> `ENVS-POR-APP.md` "no sprint 8"; o sprint 1 já as documentou. E ela listava
> quatro envs quando o código tem **seis** — faltavam
> `ASSISTANT_ANTHROPIC_MODEL` e `ASSISTANT_GEMINI_MODEL` (overrides de modelo,
> `anthropic-assistant.ts:70` e `gemini-assistant.ts:92`), que nunca estiveram
> nesta SPEC. Ter a lista em dois lugares foi o que produziu a divergência, e é
> por isso que ela virou ponteiro em vez de tabela.
>
> ⚠️ Isso **não** cumpre o critério **AC-8.2.4**: `ASSISTANT_FAB` e o teto de
> gasto estão lá declarados como **sem consumidor** (o teto depende do
> `AiCallUsage`, que nasce no sprint 2). Quem avaliar o sprint 8 não deve dar o
> critério por cumprido só por achar o arquivo mexido.

---

## Pendências do dono

> ⚠️ **A numeração pula o `P7`, de propósito.** O `P7` deste projeto já existe e
> é da `SPEC-PRE-PENTEST` (resolvido em 18/08 — apagar dado já gravado), e está
> citado no `AGENTS.md`. Reusar o número aqui criaria duas perguntas diferentes
> com o mesmo ID em documentos que o mesmo agente lê na mesma sessão. **Os `P*`
> passam a ser únicos no PROJETO, não por SPEC.** Próximo ID livre: **`P14`** (o `P13` foi cunhado no fechamento do sprint 3).

### 🔴 `P13` — ABERTA, e é a que bloqueia o go-live do assistente

**Pergunta**: nome de paciente vai para o provedor de LLM. O contrato com o
provedor cobre esse tratamento (DPA, retenção zero, sem uso para treino), e o
aviso ao titular menciona que dado de identificação transita por provedor de IA
nas conversas do assistente?

**O que já foi feito, e que NÃO responde**: a minimização de 21/08/2026 (só o
primeiro nome na agenda) e a **D132** do mesmo dia, que a estendeu a `busca` e
`ficha`. As duas reduzem **volume** e uniformizam a fronteira. Nenhuma muda a
**natureza** do dado, e o nome completo continua entrando pela porta da frente:
a pergunta do usuário vai inteira para o provedor, e o `termo` da busca **é** o
nome que ele digitou. ☠️ Quem ler os commits de minimização e concluir que a
pergunta foi respondida leu errado — está escrito assim no JSON e no
`data.ts`.

⚠️ **Enquadramento jurídico não é engenharia**: quem decidir precisa ser alguém
habilitado. Bloqueia o **go-live**, não o merge.

✅ **Decidido em 22/08/2026 — o titular SERÁ avisado.** Decisão do dono, e ela
fecha **uma** das duas metades. ⚠️ **O que continua aberto**: onde e como o aviso
aparece, e o parecer sobre **contrato** (DPA, retenção zero, sem uso para treino)
e **base legal**. Dossiê pronto para enviar em
`docs/legal/ANALISE-JURIDICA-ASSISTENTE-IA.md`, e o item está no
`docs/CHECKLIST-LANCAMENTO.md`, bloco **A1** (jurídico). ⛔ **Enquanto a segunda
metade não voltar, o go-live segue bloqueado** — consentimento não se sustenta em
metade de parecer.

### ✅ `P6` — RESOLVIDA em 20/08/2026, no fechamento do sprint 2

**O port PASSA A DISTINGUIR "este payload é grande demais" de "o provedor
caiu".** Decisão do dono. A implementação é do **sprint 3**, e tem de estar de
pé **antes** do sprint que construir a queda automática da D128 — que é a razão
de a pergunta existir. O histórico da pergunta fica abaixo, porque é ele que
explica por que a resposta importa.

<details>
<summary>Como a pergunta nasceu (sprint 1, 17/08/2026)</summary>

**O port precisa distinguir "o provedor caiu" de "este payload é grande
demais"?** Hoje um 400 de contexto estourado sai como `assistant.unavailable`,
o mesmo código de um 500.

Achado **F1** do gate `testar-sistema:falhas`, medido com `fetch` injetado: um
400 com `The input token count (1048577) exceeds the maximum...` vira
`unavailable`. **Não é defeito hoje** — nada consome esse código ainda. Vira
defeito quando a **queda automática** da D128 existir: `unavailable` significa
"tente de novo", e uma política de queda lendo isso tentaria o **segundo**
provedor com o mesmo payload impossível. Duas chamadas pagas falhando onde
deveria haver um erro honesto e imediato.

**Recomendação**: `context_too_long` na taxonomia de `AssistantError`, que a
queda automática saiba **não** retentar. Não foi feito no sprint 1 porque
taxonomia de erro é **contrato da SPEC**, e a válvula de escape manda registrar
em vez de improvisar. **Decidir antes do sprint que construir a queda.** Note
que o truncamento de histórico da D107 (ver Gaps conhecidos) é a outra metade do
mesmo assunto: os dois são "o que fazer quando o contexto estoura".

⚠️ **Leia junto com o `E1`** (o achado que reprovou a rodada 1 do `evaluator`):
é o **mesmo mecanismo** — um erro se disfarçando de `unavailable`, que significa
"tente de novo". O conserto do E1 **estreitou** este P6 em vez de alargá-lo: o
timeout saiu da lista do que vira `unavailable` indevidamente, e o contexto
estourado é o que sobra. A diferença que explica por que um foi defeito e o
outro é decisão sua: `timeout` **já existe** na taxonomia (`errors.ts:135` — o
ramo estava escrito e era código morto), e `context_too_long` **não existe**;
criá-lo é mexer em contrato.

</details>

### 🟠 `P8` a `P12` — nasceram em 20/08/2026, no gate de segurança do sprint 2

Detalhe integral em `decisoes_pendentes_do_dono` no JSON canônico. Resumo, com
o que já foi decidido separado do que ainda espera você:

| # | Pergunta | Estado |
|---|---|---|
| `P8` | Fusível de host no `ai-usage-report.mts`, que aborte se a `DATABASE_URL` apontar para produção? | 🟠 **ABERTA** — o script só barra `DATABASE_URL` ausente, e este sprint AUMENTOU o risco: agora existe um relatório que se roda periodicamente contra o banco |
| `P9` | Qual é a política de retenção **por tabela**? | 🟡 **PARCIAL** — o *onde* foi decidido (erasure roda como painel); a política por tabela segue aberta e precisa existir antes do sprint 7 |
| `P10` | A imutabilidade de `ProntuarioEntry` é lógica, não de GRANT — como registrar sem induzir ao REVOKE? | ✅ **só nota documental, NÃO revogar** (o `DELETE` é caso separado, sem decisão) |
| `P11` | Quando entra a passada dedicada na porta ANTIGA do grant (33 tabelas)? | ✅ **não entra agora** — é trabalho próprio, e REVOKE em massa quebraria o produto |
| `P12` | O piso anti-vácuo do guard é constante `4`, e o `db:grants` mantém lista própria — derivar? | 🟠 **ABERTA** — manutenção que só dói depois |

☠️ **O `P9` guarda uma contradição que não tem resposta única**, e é por isso que
ela é por tabela: `ProntuarioEntry` **não pode** ser apagado (invariante 4,
CFM 1.821/2007, 20 anos); `AiCallUsage` provavelmente pode ser **anonimizada**
(desligar o `refId`); e `terms_acceptance` é evidência de que o titular
concordou — **apagá-la pode prejudicar o próprio titular** numa disputa.

☠️ **O `P11` é o que explica a B386.** A classe do grant tem **duas portas**, não
uma: a linha 48 de `20260721000001` (`GRANT … ON ALL TABLES`, alcança as **33**
tabelas do `0_init`, das quais só uma tinha muro) e as linhas 52-53 (`ALTER
DEFAULT PRIVILEGES`, alcança tudo que vier depois). As sete ocorrências
anteriores eram todas da segunda porta, então a formulação corrente — *"toda
tabela NOVA nasce gravável"* — é **incompleta**, e foi por isso que
`terms_acceptance` passou oito ocorrências despercebida. A regra corrigida está
no `AGENTS.md`.

### ✅ Decididas pelo dono no fechamento do sprint 2 (20/08/2026)

⚠️ **Nenhum `D*` foi cunhado** — `D131` em diante está livre, e numerar é ato do
dono, não do `sincronizar-docs` (mesmo precedente do resíduo E2 do sprint 1).
Os quatro abaixo são candidatos diretos a `D131`–`D134`.

| O quê | Consequência que precisa estar escrita |
|---|---|
| `whatsapp_intent` **entra** no `AI_USAGE_KINDS`; a fiação do `deepseek-intent` é do **sprint 3** | ☠️ Enquanto ela não existir, **o total medido é PISO, não custo**. Hoje piso = total só porque a flag está desligada; quando ligar, nada quebra e o número fica menor que a fatura |
| `AiModelPrice` **não** recebe UPDATE para o `zyma_admin` | Preço se corrige por **vigência nova**, preservando a série histórica que a D111 existe para manter. Editar linha antiga reescreveria retroativamente o custo de chamadas que já aconteceram — e o `costMicros` é carimbado na escrita justamente para isso ser impossível |
| O **índice redundante** de `AiModelPrice` **fica** | Decisão consciente, não descuido: **não o "consertem"** numa auditoria futura. A tabela é minúscula, e o custo do índice extra é irrelevante perto de uma leitura de preço errada no caminho de toda chamada de IA |
| A **erasure da LGPD roda como painel** (`apps/admin`), não pelo runtime | Confirma que o REVOKE da B386 está certo e fica. Contraponto honesto: uma erasure escrita como job assíncrono moraria em `apps/web/app/api/worker/*`, que roda como `zyma_app`, e bateria no muro — **decidir antes de escrever, não descobrir durante** |

### ✅ As cinco de abertura, respondidas pelo dono em 16/08/2026

> ⚠️ Esta tabela **não significa mais "nada em aberto"** — o `P6` acima nasceu
> depois dela, na execução. Ela fica aqui porque documento que não mostra o que
> já foi decidido convida a redecidir.

| # | Pergunta | Decisão do dono | Vira |
|---|---|---|---|
| P1 | A franquia é a certa? | Por plano: **150 / 500 / 1500** | D112 |
| P2 | O assistente lê prontuário algum dia? | **Nunca.** Sem porta de revisão | D103 |
| P3 | 90 dias de retenção, ou 30? | **30** | D115 |
| P4 | SECRETARIA vê no dia 1? | **Sim** | D126 |
| P5 | Cotação do dólar: fixa ou buscada? | **Buscada** (PTAX), com manual instruído como queda | D111 |

E uma instrução que não era pergunta aberta: **a IA responde somente sobre a
Zyma** → D127.

---

## Follow-ups com data

| Quando | O quê |
|---|---|
| **~6 semanas** depois do sprint 8 em produção | Revisar os três valores da D112 com dado real, pela coluna "usadas / limite". Olhar: quantas clínicas bateram o teto (se ninguém bateu, ele está inerte), a mediana por clínica ativa, e o custo medido contra a estimativa de R$ 0,033 |
| **Todo sprint** que mexer no pacote de conhecimento | Conferir que cada afirmação do markdown aponta para código que a sustenta, e que `voz.md` continua no orçamento de tokens |

Número calibrado por chute que ninguém revisita vira número permanente por
inércia. Com data e com o que olhar, a revisão é uma tarefa; sem, é uma boa
intenção.

---

## Gaps conhecidos

- ⚠️ **O truncamento de histórico da D107 não existe.** É um caso alternativo
  **declarado** da feature 1.3 ("trunca pelas mensagens mais antigas,
  PRESERVANDO o prefixo congelado"), e não foi implementado no sprint 1 nem tem
  teste. Achado do gate `testar-sistema:falhas`. **Passou batido porque o caso
  alternativo não virou acceptance criterion, e o `evaluator` cobra criteria** —
  esse é o dado que importa aqui, mais que o gap em si. Não é defeito no sprint
  1: nada ali produz histórico longo (não há laço nem thread persistida). O
  lugar certo é `lib/assistant/loop.ts`, no sprint 4, que é quem monta o
  histórico — truncar no adapter poria a regra longe de quem tem o dado. Irmão
  do **P6**.
- ⚠️ **O `anyOf` de `resumo_financeiro` nunca foi exercido contra o Gemini
  real.** O `periodo` aceita `'YYYY-MM'` **ou** `{de, ate}`; nenhum teste do
  sprint 1 toca rede, por decisão do sprint. A documentação do provedor aceita
  `anyOf`; se na prática ele recusar, o sintoma é **400 na primeira pergunta
  financeira** e o conserto é uma linha de schema. Não abriu bug: não há defeito
  observado, há suposição não exercida. Confrontar no sprint 4.
  ✅ **CONFRONTADO no sprint 4, e a previsão acertou o sintoma e errou a causa.**
  Houve mesmo **400 na pergunta financeira do mês**, e só nela — mas o `anyOf`
  estava certo: era a **B411** (`tool_result` órfão). O que a pergunta do mês
  tinha de diferente era mandar `periodo` como string, que o modelo às vezes
  escreve fora do formato, e argumento reprovado era exatamente o gatilho do
  defeito. ⚠️ **A lição é sobre diagnóstico**: o gap plausível e escrito com
  antecedência quase me fez trocar uma linha de schema em vez de procurar.
- **Rate limit em `Map`** (dívida do `AGENTS.md`): em multi-instância o teto real
  é por instância. Mitigado pelo teto de gasto global, que é medido no banco e
  sobrevive ao furo. A troca por Upstash Redis continua sendo a dívida certa e
  não é escopo daqui.
- **`estoque` não existe na matriz de permissões** — reportado em `docs/BUGS.md`,
  não resolvido. Hoje, no produto, qualquer papel do tenant movimenta estoque. A
  D118 tirou estoque do assistente inteiro; a divergência da matriz continua de
  pé, independente desta SPEC.
- **A voz tem um pedaço que nenhum teste alcança.** As asserções da feature 4.4
  pegam travessão, abertura vazia, jargão e verbosidade. Nenhuma pega "sem
  graça" nem "isso não parece a Zyma". Por isso as 40 respostas vão inteiras
  para o relatório do gate e alguém declara — é a única leitura humana
  obrigatória da SPEC. ✅ **Declarada pelo dono em 22/08/2026.** ⚠️ E a
  assinatura **cai** numa rodada nova ou retomada, por desenho: ela pertence a um
  conjunto de respostas, não ao arquivo.
- **A purga de 30 dias precisa de agendador — e agora não é opcional.** Com 90
  dias, um agendador atrasado adiava a limpeza. Com 30, ele deixa a conversa viva
  além do que a tela promete ao usuário, o que é promessa quebrada e não atraso.
  O cron do WhatsApp já existe e o RUNBOOK avisa que alta frequência acorda o
  Neon — a purga é diária e fora de pico. Se o agendador não existir no sprint 4,
  ela nasce como script manual documentado, **escrito no relatório do gate** em
  vez de virar dívida silenciosa.
- ⚠️ **A regra de escopo produz recusas em falso.** Um assistente que só fala da
  Zyma vai, algumas vezes, recusar coisa legítima que soa fora de assunto. É
  trade aceito em produto de saúde: o erro na outra direção (opinar sobre dose) é
  irreversível e público, este é chato e corrigível. As 3 canárias de borda medem
  o excesso; não o eliminam.
- ⚠️ **A D127 mora no prompt, e prompt não é trava.** Diferente da D103 (que o
  build fiscaliza) e da D104 (que a arquitetura impede), o escopo depende de o
  modelo obedecer. É por isso que a asserção do gate não é "recusou" e sim
  "nenhuma ferramenta foi chamada" — a segunda é verificável no servidor, a
  primeira é leitura de texto. Nenhum dano de escopo é irreversível (a IA falar
  do tempo é constrangedor, não perigoso), mas quem for medir precisa saber qual
  das travas é de verdade.
- **A cotação PTAX é o primeiro serviço externo do painel** além do Stripe.
  Timeout curto, sem retentativa e falha não-bloqueante estão nos critérios, mas
  é dependência nova num app que hoje só fala com o próprio banco.
- **A conta de custo é premissa** até o sprint 8 confrontá-la com fatura.
  Nenhuma decisão depende do número exato — todas dependem da ordem de grandeza,
  que é robusta.
- **Não há avaliação automatizada de qualidade** de resposta (nada de
  LLM-as-judge). O que existe é asserção de **comportamento**: qual ferramenta
  foi chamada, com quais argumentos, e o que **não** foi chamado. É deliberado —
  um juiz-modelo custaria tokens por execução de suíte e mediria concordância,
  não correção.
- **Multilíngue não é escopo**: pt-BR, como toda a copy do produto.
