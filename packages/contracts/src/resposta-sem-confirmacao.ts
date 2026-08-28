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
 * Toda frase da classe ESCRITA. O helper exige `executarGesto` junto de
 * qualquer uma delas.
 */
export const FRASES_COM_GESTO = [
  EMISSAO_SEM_CONFIRMACAO,
  ASSINATURA_SEM_CONFIRMACAO,
  ALTERACAO_SEM_CONFIRMACAO,
] as const;

/** Toda frase da classe LEITURA IDEMPOTENTE. O helper não aceita gesto nelas. */
export const FRASES_SEM_GESTO = [
  FALHA_AO_BAIXAR_DOCUMENTO,
  FALHA_AO_ABRIR_ARQUIVO,
  CONEXAO_SEM_RESPOSTA,
  EXPORTACAO_SEM_CONFIRMACAO,
  CONSENTIMENTO_SEM_CONFIRMACAO,
] as const;

/** Frase de escrita: não afirma falha, não manda repetir, manda CONFERIR. */
export type FraseComGesto = (typeof FRASES_COM_GESTO)[number];

/** Frase de leitura idempotente: pode afirmar a falha e mandar tentar de novo. */
export type FraseSemGesto = (typeof FRASES_SEM_GESTO)[number];
