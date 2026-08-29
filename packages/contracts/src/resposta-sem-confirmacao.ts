import { EMISSAO_SEM_CONFIRMACAO, FALHA_AO_BAIXAR_DOCUMENTO } from "./signature";

/**
 * A COPY DO CLIQUE QUE NÃO RECEBE RESPOSTA — a família da **B446**.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE
 *
 * A B446 mediu **63 call-sites** em que um handler `async` ligado a
 * `onClick`/`onSubmit` chama server action e **descarta a promessa**: quando a
 * action REJEITA (em vez de devolver `{ ok: false }`), o médico lê **zero**
 * toasts, o botão não muda e sobra um `unhandledrejection`. O conserto é um
 * helper compartilhado (`apps/web/lib/chamar-action.ts`), e helper
 * compartilhado precisa de copy compartilhada — senão os 63 call-sites viram
 * 63 redações da mesma frase, que é exatamente como o achado A14 do sprint 3
 * nasceu (a mesma frase escrita à mão TRÊS vezes, e o componente criado para
 * impedir a divergência virou a quarta cópia).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ AS DUAS CLASSES, E POR QUE ELAS NÃO SÃO INTERCAMBIÁVEIS
 *
 * A pergunta da **B432** — *isto é verdade no instante em que é escrito?* — dá
 * respostas OPOSTAS conforme o que a action fazia, e é essa diferença que as
 * duas uniões de tipo abaixo carregam para o compilador.
 *
 * **`FraseComGesto` (a action ESCREVE).** Quando a promessa rejeita, o cliente
 * sabe UMA coisa: não recebeu resposta. Ele **não sabe** se a escrita
 * aconteceu — `withTenant` é transação INTERATIVA (o COMMIT sai depois do
 * callback) e a resposta pode ter se perdido na volta com a linha já gravada.
 * ⛔ Por isso nenhuma frase desta classe **afirma falha** e nenhuma manda
 * "tentar de novo": repetir é o gesto que duplica o artefato, e em emissão e
 * assinatura o duplicado não tem volta — sem exclusão (invariante 4), sem
 * backfill (D56), sem reescrita do PDF assinado (invariante 6). Elas gastam o
 * espaço na única informação acionável que sobra: **onde conferir ANTES de
 * repetir**. E por isso o tipo delas EXIGE `executarGesto` no helper —
 * instrução de conferir sem recarregar o que se vai conferir é conselho vazio.
 *
 * **`FraseSemGesto` (a action LÊ, e a leitura é idempotente).** Baixar,
 * abrir, carregar: repetir não cria artefato nenhum. Aqui afirmar a falha é
 * verdade útil, e "tente de novo" é a instrução certa. É a classe do
 * `FALHA_AO_BAIXAR_DOCUMENTO`, que já existia.
 *
 * ⚠️ **A união é derivada da LISTA, não escrita ao lado dela.** `FraseComGesto`
 * sai de `FRASES_COM_GESTO[number]`: quem acrescentar uma frase e esquecer a
 * lista não ganha o tipo, e quem acrescentar à lista ganha o tipo de graça. O
 * par lista+tipo escrito à mão envelhece em silêncio — e a lista em tempo de
 * execução é o que deixa a bancada varrer **todo** o domínio em vez de um
 * ponto dele.
 *
 * ⚠️ **Armadilha medida (28/08/2026), e ela é a razão de as frases nascerem
 * como literal ÚNICA**: `EMISSAO_SEM_CONFIRMACAO` era `"…" + "…"`, e o TS
 * infere concatenação como `string`, **não** como literal — dentro de uma
 * união de tipo literal ela apagaria a união inteira (`string` absorve tudo, e
 * o compilador pararia de reprovar frase-de-leitura em call-site de escrita).
 * A concatenação foi desfeita em `signature.ts` com o texto **byte a byte
 * idêntico**; nenhum consumidor mudou (os dois importam do barril).
 */

/**
 * O que o médico lê quando a ASSINATURA não chega a responder.
 *
 * ☠️ É o call-site mais caro dos 63 (`components/scribe/signature-panel.tsx`,
 * `signProntuario` e `signDocument`): hoje `setBusy(null)` roda DEPOIS do
 * `await`, sem `catch`, então a rejeição deixa o botão preso e o médico sem
 * nada na tela. E assinatura muda leva a **assinar de novo** — na Certillion
 * não existe sandbox: toda assinatura é real e cobrada (R2 do kit).
 *
 * ⛔ Não afirma que falhou e não manda repetir, pela razão do bloco de cima.
 * Diz onde conferir, e quem a exibe recarrega a tela junto (`executarGesto`).
 */
export const ASSINATURA_SEM_CONFIRMACAO =
  "Não recebemos a confirmação da assinatura. Antes de assinar de novo, confira o status nesta tela: se já constar como assinado, a assinatura foi concluída.";

/**
 * O que o médico lê quando uma ESCRITA QUALQUER não chega a responder.
 *
 * A frase genérica da classe — aprovar prontuário, adendo, mudar plano,
 * arquivar paciente. Ela não nomeia o objeto de propósito: frase por call-site
 * é como a família A14 nasceu, e o objeto já está na tela que o médico acabou
 * de ver.
 *
 * ⚠️ Emissão e assinatura têm frase PRÓPRIA e não caem aqui — nas duas o custo
 * de repetir é um artefato clínico novo e irreversível, então vale gastar
 * palavras dizendo exatamente onde conferir. Onde repetir é só chato, a frase
 * genérica basta.
 */
export const ALTERACAO_SEM_CONFIRMACAO =
  "Não recebemos a confirmação. Antes de repetir, confira nesta tela se a alteração já está registrada.";

/**
 * O que o médico lê quando ABRIR um arquivo não chega a responder.
 *
 * O irmão do `FALHA_AO_BAIXAR_DOCUMENTO` para o que não é documento clínico
 * emitido — a exportação do registro do paciente, por exemplo. **Pode** afirmar
 * a falha e **deve** mandar tentar de novo: abrir um arquivo é idempotente, e
 * segurar o médico numa dúvida que não existe é o defeito oposto.
 */
export const FALHA_AO_ABRIR_ARQUIVO =
  "Não foi possível abrir o arquivo agora. Tente de novo; se repetir, fale com o suporte da Zyma.";

/**
 * O que o médico lê quando a tentativa de CONECTAR o certificado não responde.
 *
 * ☠️ Por que não serve a `ALTERACAO_SEM_CONFIRMACAO` aqui, embora conectar seja
 * uma escrita: a frase de escrita manda **conferir nesta tela** antes de repetir
 * — e a conexão com o PSC **não existe até o callback dele voltar**. Não há o
 * que conferir. Mandar conferir algo inconferível não é mentira, é conselho
 * vazio, e conselho vazio custa a mesma hesitação que o silêncio.
 *
 * ✅ E conectar é **idempotente do nosso lado**: uma tentativa que não respondeu
 * não deixou artefato clínico nenhum, não gasta franquia e não assina nada. Por
 * isso ela **pode** afirmar que não houve resposta e **deve** mandar tentar de
 * novo — é da classe LEITURA, apesar de o verbo ser de escrita.
 *
 * ⚠️ A classe se decide pela CONSEQUÊNCIA DE REPETIR, não pelo verbo. Repetir a
 * emissão cria a segunda receita; repetir a conexão não cria nada.
 */
export const CONEXAO_SEM_RESPOSTA =
  "Não recebemos resposta do seu provedor de certificado. Tente de novo.";

/**
 * O que o médico lê quando PEDIR a exportação do acervo não chega a responder.
 *
 * ☠️ Por que não é da classe de escrita, embora pedir uma exportação escreva: a
 * `requestClinicExport` é **idempotente por desenho**. `reserveClinicExportSlot`
 * devolve `existing` (o mesmo `jobId`) para um job já em andamento — o comentário
 * dela chama isso de "o clique duplo" —, e acima disso há um teto durável de
 * 1/24h por clínica. **Repetir não pode criar um segundo pacote**, e é isso que
 * decide a classe: a consequência de repetir, não o verbo.
 *
 * ⚠️ E a frase gasta a segunda metade dizendo exatamente isso. Sem essa
 * informação o médico hesita — "exportar o acervo inteiro" soa caro e definitivo,
 * e a hesitação diante de um botão que não respondeu é o que a família inteira
 * combate. Não há como ele conferir na tela: o card mostra o status que já tinha
 * em mãos, e ele só muda quando alguém pergunta ao servidor de novo.
 */
export const EXPORTACAO_SEM_CONFIRMACAO =
  "Não recebemos a confirmação do pedido de exportação. Tente de novo: pedir duas vezes não gera dois pacotes.";

/**
 * O que o médico lê quando registrar o CONSENTIMENTO não chega a responder.
 *
 * ☠️ Esta é a tela do lote em que a mentira custa mais caro, e o custo é dos DOIS
 * lados: marcar sem gravar faz o médico crer que o lembrete sai; desmarcar sem
 * gravar faz o paciente que pediu para parar continuar recebendo. Quem decide é
 * o banco — o sweeper lê a linha de `Consent`, nunca a tela.
 *
 * ⚠️ **É da classe de LEITURA mesmo sendo uma escrita**, pela mesma regra da
 * `CONEXAO_SEM_RESPOSTA`: a action só cria linha se não houver uma ATIVA e só
 * revoga se houver, então repetir **converge** para o valor pedido em vez de
 * empilhar registro. O retry aqui não é só barato — é o único jeito de sair da
 * dúvida, porque não há nada nesta tela que revele a linha do banco.
 *
 * 🔴 A primeira metade da frase existe por causa do que o médico VÊ acontecer: a
 * marcação volta sozinha para o valor anterior. Sem explicação, isso parece um
 * clique que não pegou — e o médico clica de novo achando que errou a mira, em
 * vez de saber que está tentando de novo de propósito. O valor de repouso é o
 * único para o qual existe evidência, e por isso é ele que fica na tela.
 */
export const CONSENTIMENTO_SEM_CONFIRMACAO =
  "Não recebemos a confirmação e a marcação voltou como estava. Tente de novo: registrar de novo não duplica o consentimento.";

/**
 * O que o médico lê quando CANCELAR o encontro não chega a responder.
 *
 * ☠️ **É da classe de LEITURA mesmo cancelando**, e quem decide isso é
 * `cancellationOutcome` (`packages/core/src/prontuario/lock.ts:123-131`): com
 * `alreadyCanceled`, ela devolve `allowed: false` e a action recusa com *"Este
 * encontro já foi cancelado."*. Repetir, portanto, **CONVERGE** — não existe
 * segundo cancelamento, não nasce segunda linha de `AuditLog`, e o rascunho que
 * já foi descartado não é descartado de novo. A regra é a mesma da
 * `CONEXAO_SEM_RESPOSTA`: a classe se decide pela CONSEQUÊNCIA DE REPETIR, não
 * pelo verbo.
 *
 * 🔴 A segunda metade da frase **promete o que o código entrega**, e é a pergunta
 * da B432 aplicada à copy: *isto é verdade no instante em que é escrito?*. É —
 * a segunda tentativa cai naquele mesmo ramo e o `toast.error(res.error)` do
 * call-site põe a recusa da action na tela. Se um dia o cancelamento passar a
 * ser idempotente em silêncio (devolvendo `ok: true` sobre encontro já
 * cancelado), esta metade vira mentira e a frase tem de mudar junto.
 *
 * ⚠️ Não mandar conferir: o diálogo se fecha no sucesso e a tela vai embora para
 * `/encontros`. Mandar olhar uma tela que está saindo é o conselho vazio que a
 * `CONEXAO_SEM_RESPOSTA` já descreve.
 */
export const CANCELAMENTO_SEM_CONFIRMACAO =
  "Não recebemos a confirmação do cancelamento. Tente de novo: se o encontro já tiver sido cancelado, a resposta vai dizer isso.";

/**
 * O que o médico lê quando CRIAR o encontro não chega a responder.
 *
 * ☠️ Classe de ESCRITA, e aqui não há atenuante: as duas actions que a usam
 * criam **incondicionalmente**, sem nenhuma checagem de "já existe".
 *
 *   • `startConsultationWithConsent` — um `ConsultationSession` do tipo
 *     CONSULTA, **uma linha de `Consent`** (o registro de LGPD do consentimento
 *     verbal) e dois `AuditLog`. Repetir cria **um segundo consentimento** para
 *     o mesmo ato, e consentimento em duplicata não é ruído: é evidência
 *     jurídica dizendo que o paciente consentiu duas vezes.
 *   • `createManualEncounter` — um `ConsultationSession` **e** um
 *     `ProntuarioDraft` já com o texto clínico digitado. Repetir cria um segundo
 *     encontro carregando o mesmo conteúdo.
 *
 * ⛔ Por isso ela não afirma falha e não manda repetir. O que sobra de acionável
 * é dizer ONDE a evidência está.
 *
 * ⚠️ **Ela manda conferir em `/encontros`, e NÃO "nesta tela" — de propósito.**
 * A `ALTERACAO_SEM_CONFIRMACAO` não serve aqui exatamente por isso: a tela de
 * criação não lista encontro nenhum, então *"confira nesta tela"* seria falso no
 * instante em que fosse escrito (B432). O encontro possivelmente criado aparece
 * na lista, e é para lá que a frase aponta.
 *
 * ⛔ **Furo declarado, e ele é da frase, não do helper**: o `executarGesto` dos
 * dois call-sites é `router.refresh()`, e o refresh **não revela** o encontro —
 * ele só re-sincroniza o servidor DESTA tela. O gesto que tornaria a frase
 * literalmente executável seria navegar para `/encontros`, e isso foi
 * **recusado**: em `new-encounter.tsx` a navegação descartaria o texto clínico
 * que o médico acabou de digitar nos campos, que é defeito pior que o
 * consertado. `router.refresh()` preserva o estado de cliente e é o gesto mais
 * forte que não custa nada — a caminhada até Encontros fica com o médico.
 */
export const ENCONTRO_SEM_CONFIRMACAO =
  "Não recebemos a confirmação. Antes de começar de novo, confira em Encontros se este já foi criado.";

/**
 * O que o médico lê quando SALVAR o texto clínico não chega a responder.
 *
 * ☠️ **É da classe de LEITURA, e este é o membro em que o verbo mais engana de
 * todos** — salvar é a escrita por excelência. Quem decide, como sempre, é a
 * CONSEQUÊNCIA DE REPETIR, e ela foi lida nas duas actions que o botão alcança
 * (`components/scribe/review-client.tsx`, `save()`):
 *
 *   • `saveDraftEdits` → `prontuarioDraft.update` com o mesmo payload. Não cria
 *     linha nenhuma; o segundo salvamento deixa exatamente o mesmo estado.
 *   • `editEntryWithinWindow` → `prontuarioEntry.update` com o mesmo `content` e
 *     o `contentHash` recalculado pela MESMA fórmula determinística. Converge
 *     também. (Sai uma segunda linha de `AuditLog` — e ela é verdadeira: houve
 *     mesmo uma segunda tentativa de correção. Trilha não é artefato clínico.)
 *
 * ⛔ **E a frase de escrita seria conselho vazio aqui, medido**: ela manda
 * *"confira nesta tela"*, e esta tela **não consegue** mostrar se o salvamento
 * pegou. O `ReviewClient` semeia os campos com `useState(() => …)`, que roda uma
 * vez só — medido em 28/08/2026 (jsdom, `react@19.2.7`): com `initialStructured`
 * novo chegando por prop, o campo leu `'dor de cabeça'` **antes e depois**. O
 * médico olharia o próprio rascunho local e concluiria o que já achava. É a
 * mesma armadilha da `CONEXAO_SEM_RESPOSTA`, por outro caminho.
 *
 * 🔴 A segunda metade promete o que o código entrega, e é a pergunta da B432
 * aplicada à copy: *isto é verdade no instante em que é escrito?*. É — não há
 * versionamento de prontuário: a entry é sobrescrita, o rascunho é sobrescrito,
 * e nenhum dos dois empilha. Se um dia salvar passar a criar versão, esta metade
 * vira mentira e a frase muda junto.
 */
export const SALVAMENTO_SEM_CONFIRMACAO =
  "Não recebemos a confirmação de que o texto foi salvo. Tente de novo: salvar duas vezes não cria uma segunda versão do prontuário.";

/**
 * O que o médico lê quando ENCERRAR a gravação não chega a responder.
 *
 * ☠️ É o clique mais caro da tela de captura: a consulta inteira já aconteceu
 * com o paciente na sala, e o áudio está só em `chunksRef`. Silêncio aqui faz o
 * médico concluir que perdeu a consulta.
 *
 * ⚠️ **Classe de LEITURA, e as duas actions do clique foram medidas separadas**:
 * `getAudioUploadUrl` só assina uma URL (não escreve nada), e `finalizeRecording`
 * tem trava explícita de idempotência —
 * `if (session.draftId) throw new Error("Esta consulta já tem um rascunho.")`,
 * **antes** do `enqueueScribeJob`. Repetir portanto **não** cria segundo
 * rascunho, **não** enfileira segundo job e **não** gasta franquia de IA de novo.
 *
 * 🔴 A segunda metade promete um desfecho legível, e ela só pôde ser escrita
 * porque a recusa é uma frase de gente — *"Esta consulta já tem um rascunho."* —
 * e o call-site a joga na tela com `toast.error(done.error)`. ⛔ É a mesma
 * conferência que a `CANCELAMENTO_SEM_CONFIRMACAO` exigiu, e ela **reprova** em
 * ação cuja recusa é jargão: `approveSession` repetida devolve
 * *"Transição inválida: APROVADO → APROVADO"*, e por isso ela ficou na classe de
 * escrita, com `ALTERACAO_SEM_CONFIRMACAO`.
 *
 * ⚠️ Não vale para o que NÃO é server action dentro do mesmo `finish()` — o
 * `stop()` do `MediaRecorder` e o `PUT` no storage têm frase própria, porque ali
 * afirmar *"não foi possível enviar"* é verdade conhecida, não suposição.
 */
export const GRAVACAO_SEM_CONFIRMACAO =
  "Não recebemos a confirmação do envio da gravação. Tente de novo: se o áudio já tiver sido enviado, a resposta vai dizer isso.";

/**
 * A GENÉRICA DA CLASSE DE LEITURA — a irmã que faltava da
 * `ALTERACAO_SEM_CONFIRMACAO`.
 *
 * ☠️ **Por que ela nasce agora, e não como a nona frase de um objeto novo.** A
 * fatia 4c chegou com **nove** call-sites de leitura em três telas
 * (`chooseCapture` ×3, `discardSession` ×2, `createPairingToken`,
 * `reopenMethodChoice`, `retryProcessing`, `revokeShareLink`). Dar objeto próprio
 * a cada um produziria nove redações da mesma frase — que é *exatamente* como o
 * achado A14 nasceu, e está escrito no topo deste arquivo. A classe de escrita já
 * tinha a sua genérica desde a fatia 1; a de leitura vinha crescendo só por
 * frases sob medida, e o custo disso venceu aqui.
 *
 * 🔴 **A promessa foi escolhida para ser verdadeira nos NOVE, e cada um foi lido
 * no código da action** (a pergunta da B432: *isto é verdade no instante em que é
 * escrito?*). Nenhum deles cria `ProntuarioDraft`, `ProntuarioEntry`, `Document`
 * nem `Consent` na repetição:
 *
 *   • `chooseCapture` — `consultationSession.update` para o MESMO estado.
 *     `assertRecordable` afere o **tipo** do encontro, não o estado, então a
 *     segunda chamada passa e converge.
 *   • `discardSession` — `update` para `DESCARTADA` e o rascunho para
 *     `DESCARTADO`; a segunda vez reescreve o mesmo valor.
 *   • `createPairingToken` — `update` do hash do token: **rotaciona**, não
 *     acumula. Sempre existe no máximo um pareamento válido.
 *   • `reopenMethodChoice` — guarda explícita
 *     (`s.state !== "CAPTURANDO" || s.draftId`), e a segunda tentativa é
 *     RECUSADA com frase de gente.
 *   • `retryProcessing` — `registerAiRetry` grava `AiUsageEvent` com restrição
 *     de unicidade por rascunho; a segunda cai no `catch` e devolve
 *     `allowed: false` **antes** do `retryDraft`. ⛔ Vale sublinhar porque é
 *     contraintuitivo: **repetir não dispara segunda chamada paga de IA.**
 *   • `revokeShareLink` — `updateMany` com `revokedAt: null` no `where`;
 *     `count === 0` na segunda vez vira recusa legível.
 *
 * ⚠️ **A segunda linha de `AuditLog` que `chooseCapture` e `discardSession`
 * escrevem NÃO desmente a frase**, e a régua já existe neste arquivo (ver
 * `SALVAMENTO_SEM_CONFIRMACAO`): houve mesmo uma segunda tentativa, e **trilha
 * não é artefato clínico**. A frase fala de registro CLÍNICO de propósito.
 *
 * ⛔ **Ela não promete que "a resposta vai dizer isso"** — duas frases desta
 * família prometem (`CANCELAMENTO_SEM_CONFIRMACAO`, `GRAVACAO_SEM_CONFIRMACAO`) e
 * só puderam porque a recusa da action delas é frase de gente. Aqui seria falso
 * em `chooseCapture`, `discardSession` e `createPairingToken`: neles a repetição
 * simplesmente **dá certo de novo, calada**. Generalizar a promessa mais forte era
 * o jeito barato de mentir em três dos nove.
 */
export const ACAO_SEM_CONFIRMACAO =
  "Não recebemos a confirmação. Tente de novo: repetir esta ação não cria um segundo registro clínico.";

/**
 * O que o médico lê quando ABRIR O MODO MANUAL não chega a responder.
 *
 * ☠️ **Classe de ESCRITA, e sem atenuante**: `startManualEntry` faz
 * `prontuarioDraft.create` **incondicional** — não há checagem de "já existe" — e
 * em seguida aponta `session.draftId` para a linha nova. Repetir cria um
 * **segundo rascunho** e deixa o anterior órfão.
 *
 * 🔴 **E num dos três call-sites o órfão não é vazio.** No ramo `FALHOU` da
 * `session-client` a sessão já tem rascunho (é o pré-requisito do
 * `retryProcessing`), e é ele que carrega a transcrição que o próprio cartão
 * acabou de prometer preservada. Repetir ali troca o rascunho com transcrição por
 * um `transcript: null`.
 *
 * ⚠️ **Uma frase para os TRÊS call-sites, e a conferência de que o contexto é o
 * mesmo foi feita**: o que difere entre eles é o que existia ANTES do clique
 * (rascunho presente no ramo `FALHOU`, ausente na escolha de método e na tela de
 * franquia esgotada); o que a frase promete depende só do que vem DEPOIS, e isso
 * é idêntico nos três — a action leva a sessão a `PRONTA`.
 *
 * 🔴 **A segunda metade promete o que o código entrega, e o mecanismo NÃO é o
 * `executarGesto`.** Quem revela é o SSE: a `session-client` mantém um
 * `EventSource` de `/api/consulta/{id}/stream` aberto o tempo todo, e o efeito
 * `snap.state === "PRONTA" → router.push(.../revisao)` roda sem gesto nenhum. A
 * tela realmente abre a revisão sozinha.
 *
 * ⛔ **Furo declarado, e é da mesma família do que o `ENCONTRO_SEM_CONFIRMACAO`
 * declara**: o `executarGesto` dos três é `router.refresh()`, e o refresh **não**
 * re-semeia o `snap` — ele é `useState` inicializado uma vez, e prop nova não o
 * reescreve. Ou seja: o gesto obrigatório por tipo é, aqui, redundante com o SSE
 * em vez de ser o que torna a frase executável. Ficou porque custa nada e cobre o
 * caso do stream ter morrido antes; **não** porque tenha sido medido revelando.
 */
export const MODO_MANUAL_SEM_CONFIRMACAO =
  "Não recebemos a confirmação da abertura do modo manual. Antes de repetir, confira nesta tela: se ele tiver sido aberto, a revisão abre sozinha em instantes.";

/**
 * O que o PACIENTE lê quando a verificação do link de acesso não responde.
 *
 * ☠️ **É a única frase desta família cujo leitor não é o médico**, e as três
 * consequências disso estão na redação:
 *
 *  1. **O canal de socorro é a clínica, não a Zyma.** Toda frase de leitura até
 *     aqui manda "fale com o suporte da Zyma" — o paciente não tem contrato com a
 *     Zyma, não sabe o que é a Zyma e não tem canal com ela. A própria página já
 *     diz, no rodapé, *"fale diretamente com seu profissional de saúde"*.
 *  2. **Ela avisa que as tentativas são contadas.** `validateShareAccess` tem
 *     rate limit por `token+IP` (`lib/actions/share.ts:225`, `max: 8` em 15 min),
 *     e a resposta ao estourar é *"Muitas tentativas. Aguarde alguns minutos."*.
 *     Mandar "tente de novo" sem dizer isso empurra o paciente para o teto e o
 *     tranca fora do próprio prontuário por 15 minutos. É o inverso do defeito
 *     que a família combate: aqui o excesso de encorajamento é que custa.
 *  3. **Sem jargão de infraestrutura.** Nada de "servidor", "conexão" ou
 *     "sessão" — quem lê pode estar num celular na fila da farmácia.
 *
 * ✅ **Classe de LEITURA, e o dado é a ação inteira**: ela não cria nada além da
 * linha de `ShareAccessLog` da própria tentativa (que é verdadeira — houve mesmo
 * uma segunda tentativa) e converge: ou o segundo fator confere e o conteúdo
 * abre, ou não confere e a recusa é a mesma.
 */
export const ACESSO_DO_PACIENTE_SEM_RESPOSTA =
  "Não recebemos resposta agora. Tente de novo em alguns instantes; se continuar assim, fale com quem atendeu você. Por segurança, este link aceita um número limitado de tentativas.";

/**
 * O que quem clicou lê quando CADASTRAR paciente não chega a responder.
 *
 * ☠️ **Classe de ESCRITA, e serve aos DOIS call-sites de cadastro** — o
 * `createPatient` do diálogo de paciente novo e o `bulkCreatePatients` do
 * assistente de planilha. Nenhum dos dois converge, e foi lido na action:
 * `patient.create` é **incondicional** (não há dedupe por nome, por CPF nem por
 * telefone — os três foram procurados) e `createMany` roda **sem
 * `skipDuplicates`**. Repetir cria a segunda ficha; repetir a planilha cria a
 * segunda leva inteira.
 *
 * 🔴 **Por que a ficha duplicada é cara o bastante para gastar uma frase.** Ela
 * não é ruído de cadastro: o prontuário do mesmo paciente passa a nascer em dois
 * lugares, e a partir do primeiro registro vinculado a duplicata **não pode mais
 * ser apagada** — `canHardDeletePatient` reprova, e a invariante 4 manda
 * arquivar. O conserto vira convivência.
 *
 * ⚠️ **Ela manda conferir na LISTA DE PACIENTES, e não "nesta tela" — de
 * propósito.** A `ALTERACAO_SEM_CONFIRMACAO` não serve aqui pela razão exata que
 * a `ENCONTRO_SEM_CONFIRMACAO` já registrou: nos dois call-sites o que está na
 * frente de quem clicou é um DIÁLOGO, e o diálogo não lista paciente nenhum.
 * *"Confira nesta tela"* seria falso no instante em que fosse escrito (B432).
 *
 * ⛔ **Furo declarado, o mesmo da `ENCONTRO_SEM_CONFIRMACAO`**: o `executarGesto`
 * dos dois é `router.refresh()`, que re-busca a lista ATRÁS do diálogo mas não o
 * fecha — a caminhada até a lista fica com quem clicou. Fechar o diálogo foi
 * considerado e **recusado**: no cadastro avulso ele leva junto o formulário que
 * a pessoa acabou de preencher, e perder o que foi digitado é defeito pior que o
 * consertado. O gesto é o mais forte que não custa nada.
 */
export const CADASTRO_SEM_CONFIRMACAO =
  "Não recebemos a confirmação. Antes de cadastrar de novo, confira na lista de pacientes se o cadastro já entrou.";

/**
 * O que quem clicou lê quando EXCLUIR o paciente não chega a responder.
 *
 * ☠️ **É da classe de LEITURA, e este é o membro em que a classe mais assusta**:
 * é o hard delete de um paciente, o ato mais destrutivo desta fatia. Quem decide
 * — como sempre — é a CONSEQUÊNCIA DE REPETIR, lida na action: a segunda chamada
 * faz `findUnique`, não acha a linha e devolve `"Paciente não encontrado."`
 * **antes** de qualquer `delete`. Não existe segunda exclusão, não nasce
 * `AuditLog` novo, nada é criado.
 *
 * ⚠️ **CONVERGIR não é ser REVERSÍVEL, e as duas coisas foram medidas
 * separadas.** A exclusão que aconteceu **não volta** — `patient.delete`, sem
 * soft delete no caminho. O que a classe da frase pergunta é só a primeira, e é
 * por isso que mandar tentar de novo aqui é seguro: a segunda tentativa não
 * destrói nada que a primeira não tenha destruído.
 *
 * 🔴 **Por que não a `ACAO_SEM_CONFIRMACAO`.** A genérica promete *"repetir não
 * cria um segundo registro clínico"* — verdade, e completamente ao lado do que
 * quem acabou de mandar excluir precisa saber. Ele não teme criar: teme ter
 * destruído sem saber. A informação acionável é a outra, e ela é a mesma da
 * `CANCELAMENTO_SEM_CONFIRMACAO`: **a segunda resposta conta o que aconteceu**.
 *
 * 🔴 E essa promessa foi conferida, como as outras duas que a fazem: a recusa da
 * repetição é frase de gente (*"Paciente não encontrado."*), e o call-site a joga
 * na tela com `toast.error(res.error)`. ⛔ Se um dia a exclusão passar a
 * responder `ok: true` calada sobre paciente inexistente, esta metade vira
 * mentira e a frase muda junto.
 */
export const EXCLUSAO_SEM_CONFIRMACAO =
  "Não recebemos a confirmação da exclusão. Tente de novo: se o paciente já tiver sido excluído, a resposta vai dizer isso.";

/**
 * A GENÉRICA DA CLASSE DE LEITURA **PARA CONTA, PLANO E EQUIPE** — a irmã da
 * `ACAO_SEM_CONFIRMACAO` para as telas onde não existe registro clínico.
 *
 * ☠️ **Por que a `ACAO_SEM_CONFIRMACAO` não serve aqui, e a razão é a mesma que
 * a `EXCLUSAO_SEM_CONFIRMACAO` já registrou.** A genérica de leitura promete
 * *"repetir esta ação não cria um segundo registro clínico"* — o que, nas telas
 * de conta e cobrança, é **verdade vazia**: não há registro clínico nenhum por
 * perto para se criar. Ela responde uma pergunta que ninguém fez, e deixa em
 * branco a única que essa tela produz — *"vou ser cobrado de novo?"*, *"vai
 * nascer um segundo convite, um segundo assento?"*. A informação acionável é a
 * outra, e é ela que esta frase carrega.
 *
 * 🔴 **A promessa foi escolhida para ser verdadeira nos DEZESSEIS, e cada um foi
 * lido na action** (a pergunta da B432: *isto é verdade no instante em que é
 * escrito?*). Nenhum deles gera cobrança nova nem empilha registro na conta:
 *
 *   • `cancelSubscription` — `cancel_at_period_end: true` no Stripe. A segunda
 *     chamada escreve o mesmo valor. ⛔ Vale sublinhar porque assusta: **agendar
 *     cancelamento não emite fatura**, nem a primeira vez nem a segunda.
 *   • `resumeSubscription` — o espelho: `cancel_at_period_end: false`. Retomar
 *     limpa uma flag; não cobra, não fatura, não antecipa ciclo.
 *   • `cancelScheduledPlanChange` — guarda explícita **antes** do Stripe
 *     (`findFirst({ status: "PENDENTE" })`); sem intenção pendente a action
 *     recusa com *"Não há troca agendada."*.
 *   • `reactivateSeat` — `if (member.seatState === "ACTIVE") return { ok: true }`
 *     **antes** do `syncSeatQuantity`. Não nasce segundo assento e a quantity do
 *     Stripe não é tocada de novo.
 *   • `inviteMember` — o plugin de organização recusa e-mail já convidado
 *     (`USER_IS_ALREADY_INVITED`), traduzido para *"Já existe um convite
 *     pendente para esse e-mail. Use Reenviar."*. ⚠️ Conferido que a opção
 *     `cancelPendingInvitationsOnReInvite` **não** está ligada em `lib/auth.ts`
 *     — com ela o plugin cancelaria o pendente e criaria outro, e esta linha
 *     viraria mentira. E convite **não consome assento**: o assento entra no
 *     ACEITE (`afterAcceptInvitation → syncSeats`).
 *   • `resendInvitation` — `resend: true` reaproveita o convite pendente
 *     (renova expiração e reenvia); nenhuma linha nova.
 *   • `cancelInvitation`, `acceptInvitation` — o plugin exige
 *     `status === "pending"`; a segunda vez é recusada com frase de gente.
 *   • `removeMember` — `findUnique` não acha e a action recusa **antes** do
 *     `removeMember` do plugin.
 *   • `updateMemberRole` — `if (member.role === role) return { ok: true }`.
 *   • `updateMyName` — mesma guarda por igualdade. `updateMyCrm` — `update` com
 *     o mesmo valor.
 *   • `setClinicPricing` — `upsert`/`deleteMany` idempotentes por
 *     `(tenantId, apptType)`.
 *   • `setDefaultNoteTemplate` — `updateMany` + `update` para o MESMO id.
 *   • `deleteNoteTemplate`, `deleteAnamneseTemplate` — `findUnique` vazio vira
 *     *"Modelo não encontrado."* **antes** do `delete`.
 *   • `planChangePreview` — leitura pura: não escreve linha nenhuma.
 *
 * ⚠️ **A segunda linha de `AuditLog` que vários deles escrevem NÃO desmente a
 * frase**, e a régua já existe neste arquivo (ver `SALVAMENTO_SEM_CONFIRMACAO`):
 * houve mesmo uma segunda tentativa, e **trilha não é registro da conta**. A
 * frase fala do que a pessoa paga e do que ela vê na lista, de propósito.
 *
 * ⛔ **Ela não promete que "a resposta vai dizer isso"**, embora em nove dos
 * dezesseis a recusa seja frase de gente. Nos outros sete a repetição
 * simplesmente **dá certo de novo, calada** (`ok: true` silencioso em
 * `reactivateSeat`, `updateMemberRole`, `updateMyName`; sucesso repetido em
 * `cancelSubscription`, `resumeSubscription`, `setClinicPricing`,
 * `setDefaultNoteTemplate`). Generalizar a promessa mais forte era o jeito
 * barato de mentir em sete.
 */
export const CONTA_SEM_CONFIRMACAO =
  "Não recebemos a confirmação. Tente de novo: repetir não gera uma cobrança nova nem um segundo registro na sua conta.";

/**
 * O que a pessoa lê quando TROCAR A SENHA não chega a responder.
 *
 * ☠️ **Classe de LEITURA — `auth.api.changePassword` não empilha nada** —, mas a
 * genérica de conta seria imprudente aqui, e por duas medições:
 *
 *  1. **As tentativas são contadas, e o teto é baixo.** `rateLimit("senha:…",
 *     { max: 5, windowMs: 15 min })` roda **antes** do Better Auth. Mandar
 *     "tente de novo" sem dizer isso empurra quem está assustado — trocar senha
 *     é a reação a *"acho que alguém entrou na minha conta"* — para o teto, e o
 *     tranca por quinze minutos justamente no momento em que ele quer agir. É a
 *     lição da `ACESSO_DO_PACIENTE_SEM_RESPOSTA`: aqui o excesso de
 *     encorajamento é que custa.
 *  2. **Se a troca aconteceu, a segunda tentativa responde uma coisa
 *     desconcertante**: a senha atual digitada já não é a atual, e a action
 *     devolve *"A senha atual está incorreta."*. Sem aviso isso lê como defeito
 *     — a pessoa conclui que digitou errado e tenta mais vezes, queimando o teto
 *     do item 1. Com o aviso, a mesma resposta vira **a evidência de que deu
 *     certo**.
 *
 * 🔴 A promessa do meio foi conferida como as outras três que a fazem: a recusa
 * é frase de gente (`authErrorMessage`, ramo `"invalid password"`) e o call-site
 * a põe na tela com `setError(res.error)`, num Alert que FICA — não num toast
 * que passa. ⛔ Se um dia essa tradução sumir e a mensagem crua do Better Auth
 * vazar, esta metade vira mentira e a frase muda junto.
 */
export const SENHA_SEM_CONFIRMACAO =
  "Não recebemos a confirmação da troca de senha. Tente de novo: se ela já tiver sido trocada, a resposta vai dizer que a senha atual está incorreta. Por segurança, são poucas tentativas por vez.";

/**
 * O que a pessoa lê quando PEDIR A TROCA DO E-MAIL não chega a responder.
 *
 * ✅ **Classe de LEITURA, e o dado é o desenho do fluxo**: esta action não troca
 * e-mail nenhum. Ela pede ao Better Auth que envie um link de confirmação para o
 * endereço **atual** — a troca só acontece no clique daquele link. Repetir
 * manda um segundo e-mail e nada mais.
 *
 * ☠️ **Por que não a `CONTA_SEM_CONFIRMACAO`, embora a promessa dela seja
 * verdadeira aqui.** A genérica diria *"não gera cobrança nem segundo
 * registro"*, e quem acabou de pedir a troca não teme cobrança: teme ter mudado
 * o próprio login sem saber. A informação acionável é **que ainda não mudou
 * nada, e onde está o passo que falta** — e ela também explica por que não
 * adianta procurar o e-mail novo na caixa de entrada dele.
 *
 * ⚠️ E a última metade existe pela mesma razão da `SENHA_SEM_CONFIRMACAO`:
 * `rateLimit("email:…", { max: 3, windowMs: 1 h })`. Três pedidos por hora é
 * pouco o bastante para que "tente de novo" sem aviso vire uma parede.
 *
 * 🔴 *"Para o endereço atual"* é verdade porque a action **trava** que seja: ela
 * recusa quem não tem o e-mail atual verificado, exatamente para não cair no
 * caminho do Better Auth que manda o link para o endereço NOVO. O porquê inteiro
 * está no docblock de `requestEmailChange`. Se aquela trava cair, esta frase
 * passa a mentir.
 */
export const EMAIL_SEM_CONFIRMACAO =
  "Não recebemos a confirmação do pedido. Tente de novo: o e-mail só muda quando você abrir o link que enviamos para o endereço atual. Por segurança, são poucos pedidos por hora.";

/**
 * O que a pessoa lê quando ACEITAR OS TERMOS não chega a responder.
 *
 * ☠️ **É o call-site mais preso desta fatia, e o defeito não era só o silêncio.**
 * O `TermsGate` é um diálogo BLOQUEANTE de propósito — `onEscapeKeyDown`,
 * `onPointerDownOutside` e `onInteractOutside` todos com `preventDefault()`, e o
 * botão de fechar escondido por CSS. Com a promessa rejeitando, o
 * `setLoading(false)` da linha seguinte nunca rodava: o botão ficava em
 * `loading` para sempre, o `Button` do design system neutraliza o `onClick`
 * enquanto `loading`, e **não havia mais nenhuma saída da tela**. Silêncio nas
 * outras superfícies custa hesitação; aqui custava o app inteiro até recarregar.
 *
 * ✅ **Classe de LEITURA, e a action é idempotente por DESENHO, não por acaso**:
 * `recordTermsAcceptance` faz `findFirst({ userId, version })` e só cria a linha
 * de `TermsAcceptance` se não houver — o comentário dela chama isso de
 * *"re-cliques não duplicam a evidência"*. O `AuditLog` também fica sob o mesmo
 * `!existing`. Aceitar de novo não produz um segundo aceite.
 *
 * 🔴 **Por que a segunda metade da frase, e por que ela é a informação que a
 * `CONTA_SEM_CONFIRMACAO` não carrega.** O aceite de termos é o que sustenta a
 * base legal (evidência LGPD: usuário, versão, data, hora, IP), e a tela promete
 * isso em voz alta — *"O aceite fica registrado com data, hora e versão"*. O
 * risco caro aqui não é o registro duplicado: é a pessoa **acreditar que
 * aceitou** e seguir usando o produto sobre um aceite que nunca existiu. A frase
 * gasta a segunda metade matando essa crença.
 *
 * 🔴 E ela promete o que o código entrega: quem decide mostrar o gate é o
 * SERVIDOR, em `app/(app)/layout.tsx` — `const accepted = await
 * hasAcceptedCurrentTerms(ctx.userId)` e `{!accepted && <TermsGate …/>}`. Não há
 * estado de cliente que faça o aviso sumir. ⛔ Se um dia o gate passar a se
 * fechar por estado local otimista, esta metade vira mentira e a frase muda
 * junto.
 */
export const ACEITE_SEM_CONFIRMACAO =
  "Não recebemos a confirmação do aceite. Tente de novo: aceitar duas vezes não duplica o registro, e enquanto ele não for gravado este aviso continua aparecendo.";

/**
 * Toda frase da classe ESCRITA. O helper exige `executarGesto` junto de
 * qualquer uma delas.
 */
export const FRASES_COM_GESTO = [
  EMISSAO_SEM_CONFIRMACAO,
  ASSINATURA_SEM_CONFIRMACAO,
  ALTERACAO_SEM_CONFIRMACAO,
  ENCONTRO_SEM_CONFIRMACAO,
  MODO_MANUAL_SEM_CONFIRMACAO,
  CADASTRO_SEM_CONFIRMACAO,
] as const;

/** Toda frase da classe LEITURA IDEMPOTENTE. O helper não aceita gesto nelas. */
export const FRASES_SEM_GESTO = [
  FALHA_AO_BAIXAR_DOCUMENTO,
  FALHA_AO_ABRIR_ARQUIVO,
  CONEXAO_SEM_RESPOSTA,
  EXPORTACAO_SEM_CONFIRMACAO,
  CONSENTIMENTO_SEM_CONFIRMACAO,
  CANCELAMENTO_SEM_CONFIRMACAO,
  SALVAMENTO_SEM_CONFIRMACAO,
  GRAVACAO_SEM_CONFIRMACAO,
  ACAO_SEM_CONFIRMACAO,
  ACESSO_DO_PACIENTE_SEM_RESPOSTA,
  EXCLUSAO_SEM_CONFIRMACAO,
  CONTA_SEM_CONFIRMACAO,
  SENHA_SEM_CONFIRMACAO,
  EMAIL_SEM_CONFIRMACAO,
  ACEITE_SEM_CONFIRMACAO,
] as const;

/** Frase de escrita: não afirma falha, não manda repetir, manda CONFERIR. */
export type FraseComGesto = (typeof FRASES_COM_GESTO)[number];

/** Frase de leitura idempotente: pode afirmar a falha e mandar tentar de novo. */
export type FraseSemGesto = (typeof FRASES_SEM_GESTO)[number];
