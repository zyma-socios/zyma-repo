// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/**
 * A GRADE DA **SESSÃO DE CONSULTA E DO COMPARTILHAMENTO** — *"nenhum clique
 * destas três telas deixa quem clicou sem resposta quando a chamada não volta"*.
 * **B446**, fatia 4c. Ela FECHA a fatia 4.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O PROMPT DESTA FATIA LISTOU SETE HANDLERS. SÃO QUATORZE.
 *
 * A regra permanente é explícita: *lista de endereços num prompt é PISTA, nunca
 * INVENTÁRIO — ela FECHA a busca sem avisar; a pergunta certa é "QUEM MAIS
 * PRODUZ ISTO?", e ela é um `grep`*. A varredura por nome de action nos três
 * arquivos devolveu **14 call-sites** alcançando **9 actions**. Os sete
 * apontados eram todos reais; os outros sete estavam calados pelo mesmo motivo
 * pelo qual a varredura original da B446 não via arrow inline — **a forma**:
 *
 *   • **DOIS descartavam a promessa INTEIRA** (`onClick={() => discardSession(…)}`,
 *     sem `async` e sem `await`). É a forma mais grave da família e a que menos
 *     parece defeito: além da rejeição derrubar a raiz, a RECUSA também sumia —
 *     inclusive *"Este encontro já tem prontuário aprovado e não pode ser
 *     descartado. Use Cancelar encontro."*, que é uma instrução, não um erro.
 *   • **QUATRO eram arrow `async` numa PROP** (`onComputer`, `onCelular`,
 *     `onDitar`, `onManual` do `MethodChooser`), a um passo do `onClick`.
 *   • **UM era `useCallback` nomeado com DOIS chamadores** — o `generateQr`, que
 *     roda no efeito de montagem (`void generateQr()`) **e** no botão do QR
 *     expirado. Pelo efeito, a rejeição não prendia botão nenhum: derrubava a
 *     RAIZ, com a tela do encontro em branco.
 *
 * ⚠️ E o `startManualEntry` tem **três** call-sites, não dois. A conferência que
 * o prompt pediu (*"confira se o contexto é o mesmo"*) foi feita e a resposta é:
 * o que existe ANTES do clique difere (rascunho presente no ramo `FALHOU`,
 * ausente na escolha de método e na tela de franquia esgotada), o que acontece
 * DEPOIS é idêntico nos três. Por isso **um** handler e **uma** frase — e três
 * células nesta grade, porque a decisão de trava se afirma por BOTÃO.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A PERGUNTA, RESPONDIDA POR ACTION — lida no CÓDIGO, nunca no verbo
 *
 * *O que acontece se quem clicou repetir?* — regra permanente (*a classe da
 * frase se decide pela CONSEQUÊNCIA DE REPETIR, nunca pelo verbo*). Aqui ela dá
 * **duas** respostas para nove actions que um leitor apressado separaria pelo
 * verbo em outro lugar: *descartar* e *revogar* soam destrutivos e são leitura;
 * *escolher o método* soa inócuo e também é; e o único que soa inócuo e **não
 * é** chama-se *"Digitar o prontuário"*.
 *
 * • **`startManualEntry` → NÃO CONVERGE. É o único de ESCRITA das nove.**
 *   `prontuarioDraft.create` **incondicional**, seguido de `session.draftId`
 *   apontando para a linha nova. Repetir cria o segundo rascunho e deixa o
 *   anterior órfão — e no ramo `FALHOU` o órfão é o que carrega a transcrição
 *   que o próprio cartão acabou de prometer preservada.
 *
 * • **`createShareLink` → NÃO CONVERGE, e é o mais caro dos 14.**
 *   `patientShareLink.create` incondicional: **sem dedupe** (nem por paciente,
 *   nem por escopo, nem por `entryId`) e **sem teto** (nem por clínica, nem por
 *   janela) — as duas coisas foram procuradas na action antes de escrever esta
 *   linha. Cada chamada gera token de 128 bits novo, código de 6 dígitos novo e
 *   `AuditLog` novo. Repetir abre uma **segunda porta viva para dado clínico**,
 *   com um código que o médico nunca viu (a tela que o mostraria é justamente a
 *   que não apareceu). ✅ **Reversível**, e é isso que o mantém na frase genérica
 *   de escrita em vez de ganhar uma sob medida: a lista de links ativos fica no
 *   mesmo cartão, com botão de revogar em cada linha.
 *
 * • **`retryProcessing` → CONVERGE, e a medição contraria a intuição.**
 *   Reprocessar custa chamada PAGA de IA, mas **repetir não a dispara duas
 *   vezes**: `registerAiRetry` grava `AiUsageEvent` com restrição de unicidade
 *   por rascunho e devolve `allowed: false` **antes** do `retryDraft`. A recusa
 *   é frase de gente (*"Este rascunho já foi reprocessado uma vez…"*).
 *
 * • **`reopenMethodChoice` → CONVERGE.** Guarda explícita
 *   (`s.state !== "CAPTURANDO" || s.draftId`) e recusa legível.
 * • **`revokeShareLink` → CONVERGE.** `updateMany` com `revokedAt: null` no
 *   `where`; `count === 0` na segunda vez vira *"Link não encontrado ou já
 *   revogado."*, e o `AuditLog` vem DEPOIS da checagem.
 * • **`chooseCapture` → CONVERGE.** ⚠️ E o caminho é o que engana:
 *   `assertRecordable` afere o **tipo** do encontro, não o estado — a segunda
 *   chamada passa e reescreve o mesmo `captureMethod`.
 * • **`discardSession` → CONVERGE.** Reescreve `DESCARTADA` sobre `DESCARTADA`.
 * • **`createPairingToken` → CONVERGE.** **Rotaciona** o hash do token em vez de
 *   acumular: existe sempre no máximo um pareamento válido.
 * • **`validateShareAccess` → CONVERGE**, e é a única cujo leitor é o PACIENTE.
 *
 * ⚠️ **As segundas linhas de `AuditLog` de `chooseCapture` e `discardSession`
 * não desmentem a classe**: houve mesmo uma segunda tentativa, e a régua já
 * existe na família (*trilha não é artefato clínico*, no
 * `SALVAMENTO_SEM_CONFIRMACAO`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A DECISÃO DE TRAVA — E ELA TAMBÉM NÃO É UNIFORME
 *
 * O prompt avisou que a subclasse *"caminho feliz NAVEGA"* podia ter membro
 * aqui, e tem **dois**, com respostas OPOSTAS. `startManualEntry` e
 * `discardSession` terminam em `redirect()` do servidor — os dois navegam.
 *
 * • **`startManualEntry` GANHA trava, e ela PERMANECE no sucesso.** Ela não
 *   existia: este é o único botão da fatia que sai daqui com trava nova. O dado
 *   é a assimetria, a mesma que a fatia 4a usou em `consent-gate`/`new-encounter`
 *   — a medição dela no `next@16.2.12` (a transição **não desmonta** a UI antiga,
 *   e o Next cai em navegação de navegador se o RSC não vier) diz que destravar
 *   devolve um botão clicável durante a ida, e do outro lado há `create`
 *   incondicional. Perder a primeira aposta é rascunho duplicado com a
 *   transcrição órfã; perder a segunda é um "Carregando…" numa página que sai.
 *
 * • **`discardSession` NÃO ganha trava.** Mesma navegação, decisão oposta, e o
 *   dado é a convergência: não há segundo artefato para a trava comprar. É a
 *   mesma conclusão que a 4a tirou do `cancel-encounter-dialog`, por caminho
 *   independente. ⛔ Uniformizar os dois "porque os dois navegam" seria a
 *   simetria que a 4a já mediu quebrar.
 *
 * ⚠️ **A trava permanecer é o que o CÓDIGO faz, não um efeito de bancada**: não
 * há `setAbrindoManual(false)` no ramo do sucesso. Isso importa porque aqui o
 * dublê **resolve** `{ ok: true }` onde a produção **lança** o sinal do
 * framework: soltar a trava no caminho feliz faria bancada e produção
 * divergirem, com a bancada afirmando um destravamento que produção nenhuma
 * produz.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ COMO A DECISÃO DE TRAVA VIRA PROPRIEDADE, E NÃO ATRIBUTO
 *
 * `aria-busy="true"` sozinho não guarda decisão nenhuma — a lição do
 * `approveSession` na fatia 4b (*"um botão pode anunciar trava e continuar
 * chamando o handler"*). Aqui a decisão é afirmada pela CONSEQUÊNCIA, para
 * **todas as 14** e nos dois sentidos, no caso `a decisão de trava, medida pelo
 * SEGUNDO gesto`: com a chamada em voo, quem trava **não** alcança a action de
 * novo e quem não trava **alcança**. Inverter a decisão de um membro reprova.
 *
 * ⚠️ **E o segundo gesto é o INTEIRO**, nunca só um clique no gatilho: foi assim
 * que a 4b passou sob a sabotagem que invertia a decisão — o gatilho da aprovação
 * abre um diálogo, e o caso media a abertura do diálogo chamando isso de "tentou
 * de novo". Aqui o `create` do share tem o mesmo formato e por isso tem
 * `clicarDeNovo` próprio.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DOMÍNIO É UMA GRADE, E O MODO DE FALHAR É A CRUZ
 *
 * Regra irmã (B442, achado Q35). Aqui é **{todo call-site} × {todo desfecho}**,
 * e o eixo das superfícies é de CALL-SITE e não de ACTION de propósito: os três
 * `startManualEntry` moram em telas diferentes, com vizinhos diferentes, e a
 * decisão de trava se afirma por BOTÃO.
 *
 *   call-sites: 11 na `session-client` · 2 na `share-dialog` · 1 na `share-access`
 *   desfechos : EM VOO (a âncora) · sucesso · resolve `{ ok:false }` · **REJEITA**
 *
 * 🔴 **`aria-busy` é aferido POR BOTÃO, e o mapa é COMPLETO** — todo `<button>`
 * do documento comparado de uma vez com `toEqual`. Travar o botão errado é o
 * mesmo defeito com outro endereço.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ FUROS DECLARADOS (o `AGENTS.md` exige de toda trava por varredura)
 *
 *  1. **NÃO há META de família aqui, e é deliberado** — mesma razão das grades
 *     4a e 4b: um META chaveado em `@/lib/actions/scribe` ou `@/lib/actions/share`
 *     cobraria superfícies de OUTRAS fatias que esta não migra, e inventário
 *     parcial que se anuncia completo é pior que inventário nenhum. Quem responde
 *     *"quem mais existe?"* é o quarto META,
 *     `apps/web/test/superficie-de-action-tem-dono.test.ts` — e com esta fatia a
 *     fatia 4 **zera** lá.
 *  2. **jsdom não decide o que é do navegador** (regra permanente). Afirma-se o
 *     que ele representa com honestidade: que um toast FOI emitido, que um
 *     atributo ARIA está num nó **que ainda está no documento**, e quantas vezes
 *     uma action foi alcançada. Foco, visibilidade e o tempo do RSC ficam fora.
 *  3. **`router.refresh`/`push` são DUBLÊS.** Eles contam em vez de navegar. O
 *     que os casos medem é *o gesto foi executado*; o que o Next faz depois foi
 *     verificado onde tinha de ser — nas duas medições do pacote instalado que a
 *     grade da fatia 4a registra.
 *  4. ☠️ **O SINAL DO FRAMEWORK NÃO É RE-PROVADO AQUI**, pela mesma escolha da
 *     fatia 4b: provocar uma rejeição NÃO tratada dentro do runner mediria o
 *     runner. ⚠️ E aqui isso pesa mais que lá, porque **dois** call-sites desta
 *     fatia têm o sinal no CAMINHO FELIZ (`startManualEntry` e `discardSession`
 *     terminam em `redirect()`). A propriedade *"o sinal atravessa"* está travada
 *     onde mora, sobre TODO o domínio de prefixos e também embrulhada em `cause`:
 *     `apps/web/test/chamar-action-sempre-responde.test.tsx` (fatia 0).
 *  5. **A célula do `createPairingToken` exercita a MONTAGEM, não o botão.** O
 *     botão *"QR expirou. Gerar novo"* chama o **mesmo** `generateQr`, e só
 *     aparece depois de um `setTimeout` de 10 minutos: alcançá-lo custaria
 *     avançar relógio dentro de um caso assíncrono e o que se mediria a mais
 *     seria o `setTimeout`. O caminho medido é o que derrubava a raiz.
 *  6. **O `Recorder` é DUBLÊ.** Ele entra em cena quando `chooseCapture` dá
 *     certo, e o que interessa nessas células é que a escolha do método **tira**
 *     os botões da tela — não a captura de áudio, que tem grade própria (4b).
 *
 * ⚠️ **Não casa COPY.** A régua do texto é de EXCEDENTE: a frase da rejeição tem
 * de dizer algo que **nenhum outro desfecho diz**. Casar a frase quebraria no dia
 * em que a copy melhorar (B421/D158) e guardaria a redação em vez da propriedade.
 *
 * ⚠️ **Sem tag `@spec:`**: a SPEC não tem acceptance criterion para esta janela, e
 * tag apontando para criterion de outro assunto é cobertura falsa (**B424**).
 */

/* ═══════════════════════════ A BANCADA ═══════════════════════════ */

/** O que a action faz nesta rodada. */
type Desfecho =
  | { tipo: "em-voo" }
  | { tipo: "sucesso" }
  | { tipo: "recusa"; error: string }
  | { tipo: "rejeita" };

/** As nove actions que um gesto desta fatia alcança. */
type NomeDeAcao =
  | "retryProcessing"
  | "startManualEntry"
  | "reopenMethodChoice"
  | "discardSession"
  | "chooseCapture"
  | "createPairingToken"
  | "createShareLink"
  | "revokeShareLink"
  | "validateShareAccess";

interface Registro {
  /** O que quem clicou leu, por canal. */
  toasts: { canal: string; texto: string }[];
  /** Quantas vezes a tela foi recarregada. */
  refreshes: number;
  /** Quais actions o gesto alcançou — a âncora de que ele fez algo. */
  chamadas: NomeDeAcao[];
  /** O que saiu pela porta do ALARME — o rastro que a janela hoje não deixa. */
  reportados: string[];
  /** Solta a chamada que ficou EM VOO. */
  liberar?: () => void;
  /** O último `EventSource` construído — é por ele que o SSE entrega estado. */
  stream?: { emitir(snapshot: unknown): void };
}

/** O sucesso de cada action, na forma que o call-site espera. */
function sucessoDe(nome: NomeDeAcao): unknown {
  if (nome === "createPairingToken") {
    return {
      ok: true,
      data: { token: "tok_qr", expiresAt: new Date(Date.now() + 600_000).toISOString() },
    };
  }
  if (nome === "createShareLink") {
    return {
      ok: true,
      data: {
        url: "https://app.local/p/tok_share",
        code: "123456",
        linkId: "lnk_2",
        temDocumentoSemValidade: false,
      },
    };
  }
  if (nome === "validateShareAccess") {
    return {
      ok: true,
      data: {
        patientName: "Maria Silva",
        clinicName: "Clínica Exemplo",
        scope: "DOCUMENTOS",
        expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        documents: [],
        orientacoes: null,
        prontuario: null,
      },
    };
  }
  return { ok: true };
}

/**
 * Instala os dublês e devolve o registro do que quem clicou percebeu.
 *
 * `vi.resetModules()` antes de cada montagem: sem ele o segundo caso importa o
 * componente já ligado aos dublês do primeiro e mede o NADA.
 */
async function bancada(alvo: NomeDeAcao, desfecho: Desfecho): Promise<Registro> {
  cleanup();
  vi.resetModules();

  const registro: Registro = { toasts: [], refreshes: 0, chamadas: [], reportados: [] };

  /*
   * ☠️ O ALARME. A janela sem resposta é, em boa parte das vezes, a chamada que
   * **não chegou ao servidor**. Não há `captureIssue` nenhum lá, e sem isto ela
   * some sem deixar rastro. É a segunda garantia do helper, invisível na tela.
   */
  vi.doMock("@sentry/nextjs", () => ({
    captureException: (erro: unknown) => {
      registro.reportados.push(erro instanceof Error ? erro.message : String(erro));
    },
  }));
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://chave@exemplo.ingest/1");

  const dubla = (nome: NomeDeAcao) => async (): Promise<unknown> => {
    registro.chamadas.push(nome);
    if (nome !== alvo) return sucessoDe(nome);

    switch (desfecho.tipo) {
      case "em-voo":
        return new Promise((resolver) => {
          registro.liberar = () => resolver(sucessoDe(nome));
        });
      case "sucesso":
        return sucessoDe(nome);
      case "recusa":
        return { ok: false, error: desfecho.error };
      case "rejeita":
        /* ☠️ A mensagem carrega vocabulário de dev DE PROPÓSITO: se a superfície
           a jogar na tela, a asserção de jargão reprova. */
        throw new Error("TypeError: Failed to fetch — POST /encontros (server action)");
    }
  };

  vi.doMock("sonner", () => ({
    toast: {
      success: (texto: string) => registro.toasts.push({ canal: "success", texto }),
      error: (texto: string) => registro.toasts.push({ canal: "error", texto }),
      warning: (texto: string) => registro.toasts.push({ canal: "warning", texto }),
      info: (texto: string) => registro.toasts.push({ canal: "info", texto }),
    },
  }));

  vi.doMock("next/navigation", () => ({
    useRouter: () => ({
      refresh: () => {
        registro.refreshes += 1;
      },
      push: () => {},
      replace: () => {},
      prefetch: () => {},
    }),
    usePathname: () => "/encontros/enc_1",
    useSearchParams: () => new URLSearchParams(),
  }));

  /* O QR usa canvas, que o jsdom não tem — e a célula não é sobre desenhar QR. */
  vi.doMock("qrcode", () => ({
    default: { toDataURL: async () => "data:image/png;base64,QUJD" },
  }));

  /* Furo declarado nº 6: a captura de áudio tem grade própria (fatia 4b). */
  vi.doMock("@/components/scribe/recorder", () => ({
    Recorder: () => <div data-testid="gravador-dublado" />,
  }));

  vi.doMock("@/lib/actions/scribe", () => ({
    retryProcessing: dubla("retryProcessing"),
    startManualEntry: dubla("startManualEntry"),
    reopenMethodChoice: dubla("reopenMethodChoice"),
    discardSession: dubla("discardSession"),
    chooseCapture: dubla("chooseCapture"),
    createPairingToken: dubla("createPairingToken"),
  }));

  vi.doMock("@/lib/actions/share", () => ({
    createShareLink: dubla("createShareLink"),
    revokeShareLink: dubla("revokeShareLink"),
    validateShareAccess: dubla("validateShareAccess"),
  }));

  /*
   * O SSE da sessão. jsdom não tem `EventSource`, e ele não é decoração: é o
   * ÚNICO caminho para a tela de franquia esgotada vinda do worker — o
   * `aiQuotaBlocked` nasce `false` no `useState` e só o stream o vira.
   */
  class EventSourceFalso {
    onmessage: ((e: { data: string }) => void) | null = null;
    constructor(public url: string) {
      registro.stream = {
        emitir: (snapshot: unknown) => {
          this.onmessage?.({ data: JSON.stringify(snapshot) });
        },
      };
    }
    close() {}
  }
  vi.stubGlobal("EventSource", EventSourceFalso);

  return registro;
}

/** `MethodChooser` pergunta a largura na montagem. */
function larguraDeTela(mobile: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (media: string) => ({
      matches: mobile,
      media,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

/* ═══════════════ O INSTRUMENTO DA TRAVA, E A ÂNCORA DELE ═══════════════ */

interface Botao {
  /** Índice + rótulo LIDO NA MONTAGEM. Ver o porquê do índice abaixo. */
  chave: string;
  no: HTMLElement;
}

/**
 * Fotografa TODO `<button>` do documento, ANTES do gesto.
 *
 * ⚠️ **O rótulo é lido na montagem, e a chave carrega o índice** — o `Button` do
 * DS troca o conteúdo por *"Carregando…"* quando trava, então o nome de depois
 * não identifica o botão de antes, e telas com botões de mesmo rótulo
 * colapsariam num só. (Instrumento herdado das grades das fatias 1, 4a e 4b.)
 */
function fotografarBotoes(): Botao[] {
  return [...document.querySelectorAll("button")].map((no, i) => ({
    chave: `#${i} ${(no.textContent ?? "").replace(/\s+/g, " ").trim() || "(sem rótulo)"}`,
    no: no as HTMLElement,
  }));
}

/**
 * Lê a trava de cada botão fotografado.
 *
 * ☠️ **`document.body.contains` ANTES de ler o atributo.** Nó que o React já
 * derrubou mantém `aria-busy="true"` para sempre, e ler dele produz o veredito
 * *"o botão fica preso"* sobre um botão que não existe mais — a classe de erro
 * dominante deste repositório. Nesta grade não é hipótese: `chooseCapture` troca
 * a tela inteira pelo gravador, o `create` do share troca o corpo do diálogo, e
 * a validação do paciente troca o formulário pelo conteúdo.
 */
function lerTravas(botoes: Botao[]): Record<string, string> {
  const estado: Record<string, string> = {};
  for (const b of botoes) {
    estado[b.chave] = document.body.contains(b.no)
      ? (b.no.getAttribute("aria-busy") ?? "sem trava")
      : "SAIU DO DOCUMENTO";
  }
  return estado;
}

/** O mapa que se espera: o alvo em `valorDoAlvo`, todo o resto destravado. */
function travasEsperadas(botoes: Botao[], alvo: Botao, valorDoAlvo: string) {
  const mapa: Record<string, string> = {};
  for (const b of botoes) mapa[b.chave] = b === alvo ? valorDoAlvo : "sem trava";
  return mapa;
}

/** Ninguém trava — o mapa das telas cujo gesto não bloqueia botão nenhum. */
function nenhumaTrava(botoes: Botao[]) {
  return Object.fromEntries(botoes.map((b) => [b.chave, "sem trava"]));
}

/**
 * Todo botão desenhado por um bloco que se fecha sai junto com ele — declarado
 * por quem FICA.
 *
 * ⚠️ **A versão irmã, que declarava quem SAI, foi tentada primeiro e ERROU** na
 * única superfície que a usava: o `setResult` do share troca o corpo inteiro do
 * diálogo, e listar os que saem esqueceu os TRÊS gatilhos de `Select` (que são
 * `<button>` e entram na fotografia). Declarar quem fica é mais curto aqui e não
 * depende de rótulo de `Select`, que muda com a opção escolhida.
 */
function saemJuntos(botoes: Botao[], sobrevive: RegExp) {
  return Object.fromEntries(
    botoes.map((b) => [b.chave, sobrevive.test(b.chave) ? "sem trava" : "SAIU DO DOCUMENTO"]),
  );
}

/** A tela inteira foi substituída — nenhum botão da fotografia sobreviveu. */
function todosSaem(botoes: Botao[]) {
  return Object.fromEntries(botoes.map((b) => [b.chave, "SAIU DO DOCUMENTO"]));
}

/* ═══════════════════════ OS MONTADORES DAS TELAS ═══════════════════════ */

const FRANQUIA_LIVRE = { used: 3, limit: 50, exhausted: false };

/* eslint-disable @typescript-eslint/no-explicit-any */
async function montarSessao(
  props: Record<string, unknown>,
): Promise<{ SessionClient: any }> {
  const mod = await import("@/components/scribe/session-client");
  const C = mod.SessionClient as any;
  render(
    <C
      sessionId="enc_1"
      patientName="Maria Silva"
      initialState="CONSENTIDA"
      captureMethod={null}
      isPairedDevice={false}
      canStart
      aiQuota={FRANQUIA_LIVRE}
      isAdmin={false}
      {...props}
    />,
  );
  return { SessionClient: C };
}

/** A tela do processamento que FALHOU: "Tentar novamente" + "Continuar no manual". */
async function montarFalhaDePipeline(): Promise<void> {
  larguraDeTela(true);
  await montarSessao({ initialState: "FALHOU" });
  /* ÂNCORA DO MONTADOR: sem os dois botões o ramo renderizado é outro, e as
     células desta tela mediriam o nada — em verde. */
  await screen.findByRole("button", { name: /tentar novamente/i });
  await screen.findByRole("button", { name: /continuar no modo manual/i });
}

/**
 * A tela de ESPERA (`CAPTURANDO` com o celular gravando): "Voltar a escolher o
 * método" + "Descartar consulta".
 *
 * `paired: true` de propósito — sem ele o `WaitingCard` desenha o `PairingQr`, e
 * a chamada de `createPairingToken` da montagem entraria em toda célula desta
 * tela sem que nenhuma delas seja sobre ela.
 */
async function montarEsperandoCelular(): Promise<void> {
  larguraDeTela(false);
  const r = await montarSessaoComStream({
    initialState: "CAPTURANDO",
    captureMethod: "CELULAR",
  });
  r.stream!.emitir({
    state: "CAPTURANDO",
    paired: true,
    captureMethod: "CELULAR",
    draftState: null,
    error: null,
    aiQuotaBlocked: false,
  });
  await screen.findByRole("button", { name: /voltar a escolher o método/i });
}

/** A escolha de método no CELULAR — é onde os quatro botões da grade existem. */
async function montarEscolhaDeMetodo(): Promise<void> {
  larguraDeTela(true);
  await montarSessao({ initialState: "CONSENTIDA" });
  await screen.findByRole("button", { name: /gravar neste aparelho/i });
}

/** A escolha de método no DESKTOP — é onde o `PairingQr` monta e gera o token. */
async function montarEscolhaNoDesktop(): Promise<void> {
  larguraDeTela(false);
  await montarSessao({ initialState: "CONSENTIDA" });
  await screen.findByRole("button", { name: /usar o microfone do pc/i });
}

/**
 * A tela de FRANQUIA ESGOTADA vinda do worker.
 *
 * ☠️ Ela **não é alcançável por prop**: `aiQuotaBlocked` nasce `false` no
 * `useState` e só o SSE o vira. Montar por prop mediria outra tela.
 */
async function montarFranquiaEsgotada(): Promise<void> {
  larguraDeTela(true);
  const r = await montarSessaoComStream({ initialState: "PROCESSANDO" });
  r.stream!.emitir({
    state: "FALHOU",
    paired: false,
    captureMethod: "CELULAR",
    draftState: null,
    error: "Este áudio não foi processado porque a franquia acabou.",
    aiQuotaBlocked: true,
  });
  /* ÂNCORA DO MONTADOR: sem este botão o stream não chegou e a tela é outra. */
  await screen.findByRole("button", { name: /registrar o prontuário manualmente/i });
}

/**
 * O elo entre o montador e o registro da bancada — o `stream` só existe depois
 * que o componente constrói o `EventSource`, o que acontece no efeito.
 */
let registroAtual: Registro | null = null;
async function montarSessaoComStream(props: Record<string, unknown>): Promise<Registro> {
  await montarSessao(props);
  const r = registroAtual!;
  await waitFor(() =>
    expect(r.stream, "o componente não abriu o EventSource — o stub não subiu").toBeDefined(),
  );
  await act(async () => {
    await Promise.resolve();
  });
  return r;
}

const LINK_EXISTENTE = [
  {
    id: "lnk_1",
    scope: "DOCUMENTOS" as const,
    expiresAtISO: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  },
];

async function montarShareDialog(): Promise<void> {
  const mod = await import("@/components/scribe/share-dialog");
  const C = mod.ShareDialog as any;
  render(
    <C
      patientId="pat_1"
      patientHasBirthDate
      entryId="ent_1"
      existing={LINK_EXISTENTE}
      enabled
    />,
  );
}

/** O share com o DIÁLOGO já aberto — é lá que mora o "Gerar link". */
async function montarCriacaoDeLink(): Promise<void> {
  await montarShareDialog();
  fireEvent.click(screen.getByRole("button", { name: /gerar link seguro/i }));
  await screen.findByRole("dialog");
  /* ÂNCORA DO MONTADOR: sem este botão o diálogo não abriu. */
  await screen.findByRole("button", { name: /^gerar link$/i });
}

/** O share fechado — é lá que mora o botão de revogar da lista. */
async function montarRevogacao(): Promise<void> {
  await montarShareDialog();
  await screen.findByRole("button", { name: /revogar este link/i });
}

/** A página do PACIENTE, com o segundo fator já digitado. */
async function montarAcessoDoPaciente(): Promise<void> {
  const mod = await import("@/components/scribe/share-access");
  const C = mod.ShareAccess as any;
  render(<C token="tok_do_paciente" />);
  fireEvent.change(screen.getByLabelText(/código de acesso ou data de nascimento/i), {
    target: { value: "123456" },
  });
  await screen.findByRole("button", { name: /ver minhas informações/i });
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/* ═══════════════════════════ AS SUPERFÍCIES ═══════════════════════════ */

interface Superficie {
  nome: string;
  /** O que o quarto META cruza com o fonte. Não é decoração. */
  arquivo: string;
  /** A action cujo desfecho esta célula controla. */
  acao: NomeDeAcao;
  /**
   * 🔴 A CLASSE DA FRASE, decidida pela CONSEQUÊNCIA DE REPETIR. É ela que
   * define se existe gesto — e é o que o caso `só recarrega quando há o que
   * CONFERIR` torna observável. Sem este campo, trocar a classe de uma frase
   * não moveria um caso sequer.
   */
  classe: "escrita" | "leitura";
  /**
   * 🔴 A DECISÃO DE TRAVA, na forma que se pode INVERTER.
   *
   * `true` = este botão bloqueia o segundo gesto enquanto a chamada está em voo.
   * O caso `a decisão de trava, medida pelo SEGUNDO gesto` afirma a
   * CONSEQUÊNCIA nos dois sentidos — não o atributo, que pode ser pintura.
   */
  trava: boolean;
  /** Rótulo curto da decisão de trava no sucesso — entra no nome do caso. */
  decisaoNoSucesso: string;
  /**
   * 🔴 A DECISÃO DE TRAVA NO CAMINHO FELIZ, **botão a botão**.
   *
   * ⛔ O mapa é DECLARADO, nunca lido do DOM: derivar o esperado do que aconteceu
   * é escrever a fixture a partir da crença do código, e aí a asserção passa por
   * construção (regra permanente).
   */
  travasNoSucesso(botoes: Botao[], alvo: Botao): Record<string, string>;
  /** O que quem clicou lê quando a action RECUSA — a frase é dela, não nossa. */
  recusa: { error: string };
  montar(): Promise<void>;
  /**
   * ⚠️ O gesto desta superfície é a MONTAGEM, não um clique (furo declarado
   * nº 5). Quem declara isto troca os dois casos de "segundo gesto" pelo que
   * cabe a um caminho sem botão — ver `a rejeição na montagem não derruba a
   * tela`.
   */
  gestoEhMontagem?: true;
  /**
   * Dá o gesto e devolve o botão alvo da trava — ou `null` quando o gesto É a
   * montagem (furo declarado nº 5).
   */
  clicar(): Promise<HTMLElement | null>;
  /** Reencontra o ponto de partida do segundo gesto, por PAPEL e não por nó. */
  reencontrar(): Promise<HTMLElement>;
  /**
   * O gesto INTEIRO de tentar de novo, quando ele é maior que "clicar no mesmo
   * botão". ⚠️ A criação de link é o caso: o gesto da frase FECHA o diálogo,
   * então repetir é reabrir E confirmar.
   */
  clicarDeNovo?(): Promise<HTMLElement | null>;
}

const SUPERFICIES: Superficie[] = [
  /* ───────────────────── session-client · tela FALHOU ───────────────────── */
  {
    nome: "reprocessar o rascunho — retryProcessing",
    arquivo: "components/scribe/session-client.tsx",
    acao: "retryProcessing",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "nada trava (repetir não dispara segunda chamada paga)",
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: {
      error: "Este rascunho já foi reprocessado uma vez. Use o modo manual ou grave novamente.",
    },
    montar: montarFalhaDePipeline,
    async clicar() {
      const botao = screen.getByRole("button", { name: /tentar novamente/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /tentar novamente/i }),
  },
  {
    nome: "abrir o modo manual pela falha — startManualEntry",
    arquivo: "components/scribe/session-client.tsx",
    acao: "startManualEntry",
    classe: "escrita",
    trava: true,
    decisaoNoSucesso: 'a trava PERMANECE ("true") — o caminho feliz NAVEGA',
    travasNoSucesso: (botoes, alvo) => travasEsperadas(botoes, alvo, "true"),
    recusa: { error: "Sessão não encontrada." },
    montar: montarFalhaDePipeline,
    async clicar() {
      const botao = screen.getByRole("button", { name: /continuar no modo manual/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /continuar no modo manual/i }),
  },

  /* ─────────────── session-client · tela de espera do celular ─────────────── */
  {
    nome: "voltar a escolher o método — reopenMethodChoice",
    arquivo: "components/scribe/session-client.tsx",
    acao: "reopenMethodChoice",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "a tela troca para a escolha de método e os botões saem",
    travasNoSucesso: (botoes) => todosSaem(botoes),
    recusa: { error: "Esta consulta não está mais na etapa de captura." },
    montar: montarEsperandoCelular,
    async clicar() {
      const botao = screen.getByRole("button", { name: /voltar a escolher o método/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /voltar a escolher o método/i }),
  },
  {
    nome: "descartar da tela de espera — discardSession",
    arquivo: "components/scribe/session-client.tsx",
    acao: "discardSession",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "nada trava (o caminho feliz navega, e repetir converge)",
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: {
      error:
        "Este encontro já tem prontuário aprovado e não pode ser descartado. Use Cancelar encontro.",
    },
    montar: montarEsperandoCelular,
    async clicar() {
      const botao = screen.getByRole("button", { name: /descartar consulta/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /descartar consulta/i }),
  },

  /* ────────────── session-client · escolha de método (celular) ────────────── */
  {
    nome: "gravar neste aparelho — chooseCapture(CELULAR)",
    arquivo: "components/scribe/session-client.tsx",
    acao: "chooseCapture",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "a escolha troca a tela pelo gravador e os botões saem",
    travasNoSucesso: (botoes) => todosSaem(botoes),
    recusa: { error: "Sessão não encontrada." },
    montar: montarEscolhaDeMetodo,
    async clicar() {
      const botao = screen.getByRole("button", { name: /gravar neste aparelho/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /gravar neste aparelho/i }),
  },
  {
    nome: "usar o microfone do PC — chooseCapture(COMPUTADOR)",
    arquivo: "components/scribe/session-client.tsx",
    acao: "chooseCapture",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "a escolha troca a tela pelo gravador e os botões saem",
    travasNoSucesso: (botoes) => todosSaem(botoes),
    recusa: { error: "Sessão não encontrada." },
    montar: montarEscolhaDeMetodo,
    async clicar() {
      const botao = screen.getByRole("button", { name: /usar o microfone do pc/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /usar o microfone do pc/i }),
  },
  {
    nome: "ditar pelo microfone — chooseCapture(DITADO)",
    arquivo: "components/scribe/session-client.tsx",
    acao: "chooseCapture",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "a escolha troca a tela pelo gravador e os botões saem",
    travasNoSucesso: (botoes) => todosSaem(botoes),
    recusa: { error: "Sessão não encontrada." },
    montar: montarEscolhaDeMetodo,
    async clicar() {
      const botao = screen.getByRole("button", { name: /ditar pelo microfone/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /ditar pelo microfone/i }),
  },
  {
    nome: "digitar o prontuário — startManualEntry",
    arquivo: "components/scribe/session-client.tsx",
    acao: "startManualEntry",
    classe: "escrita",
    trava: true,
    decisaoNoSucesso: 'a trava PERMANECE ("true") — o caminho feliz NAVEGA',
    travasNoSucesso: (botoes, alvo) => travasEsperadas(botoes, alvo, "true"),
    recusa: { error: "Sessão não encontrada." },
    montar: montarEscolhaDeMetodo,
    async clicar() {
      const botao = screen.getByRole("button", { name: /digitar o prontuário/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /digitar o prontuário/i }),
  },
  {
    nome: "descartar da escolha de método — discardSession",
    arquivo: "components/scribe/session-client.tsx",
    acao: "discardSession",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "nada trava (o caminho feliz navega, e repetir converge)",
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: {
      error:
        "Este encontro já tem prontuário aprovado e não pode ser descartado. Use Cancelar encontro.",
    },
    montar: montarEscolhaDeMetodo,
    async clicar() {
      const botao = screen.getByRole("button", { name: /descartar consulta/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /descartar consulta/i }),
  },

  /* ──────── session-client · o QR de pareamento, alcançado pela MONTAGEM ──────── */
  {
    nome: "gerar o pareamento por QR (na montagem) — createPairingToken",
    arquivo: "components/scribe/session-client.tsx",
    acao: "createPairingToken",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "nada trava (não há botão no caminho da montagem)",
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Sessão não encontrada." },
    montar: montarEscolhaNoDesktop,
    /* Furo declarado nº 5: o gesto É a montagem. */
    gestoEhMontagem: true,
    clicar: async () => null,
    reencontrar: async () => screen.getByRole("button", { name: /usar o microfone do pc/i }),
  },

  /* ─────────── session-client · franquia esgotada (chega pelo SSE) ─────────── */
  {
    nome: "registrar manualmente com a franquia esgotada — startManualEntry",
    arquivo: "components/scribe/session-client.tsx",
    acao: "startManualEntry",
    classe: "escrita",
    trava: true,
    decisaoNoSucesso: 'a trava PERMANECE ("true") — o caminho feliz NAVEGA',
    travasNoSucesso: (botoes, alvo) => travasEsperadas(botoes, alvo, "true"),
    recusa: { error: "Sessão não encontrada." },
    montar: montarFranquiaEsgotada,
    async clicar() {
      const botao = screen.getByRole("button", {
        name: /registrar o prontuário manualmente/i,
      });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () =>
      screen.getByRole("button", { name: /registrar o prontuário manualmente/i }),
  },

  /* ───────────────────────────── share-dialog ───────────────────────────── */
  {
    nome: "gerar o link do paciente — createShareLink",
    arquivo: "components/scribe/share-dialog.tsx",
    acao: "createShareLink",
    classe: "escrita",
    trava: true,
    decisaoNoSucesso: "a trava CAI e o corpo do diálogo vira o painel do resultado",
    /*
     * ⚠️ **Declarado por quem FICA, e a primeira versão errou por listar quem
     * sai.** O `setResult` troca o corpo INTEIRO do diálogo: saem o "Gerar link",
     * o "Cancelar" e os TRÊS gatilhos de `Select` (que são `<button>` e entram na
     * fotografia). Ficam o cartão — "Gerar link seguro" e o botão de revogar da
     * lista — e o "Fechar" do próprio `DialogContent`, que não é filho do bloco
     * trocado. Os dois últimos são ícone puro e fotografam como "(sem rótulo)":
     * é para isso que a chave carrega o índice, senão colapsariam num só.
     */
    travasNoSucesso: (botoes) => saemJuntos(botoes, /Gerar link seguro$|\(sem rótulo\)$/),
    recusa: { error: "Paciente sem data de nascimento cadastrada. Use o código de 6 dígitos." },
    montar: montarCriacaoDeLink,
    async clicar() {
      const dialogo = screen.getByRole("dialog");
      const botao = within(dialogo).getByRole("button", { name: /^gerar link$/i });
      fireEvent.click(botao);
      return botao;
    },
    /* O gesto da frase FECHA o diálogo: o ponto de partida volta a ser o gatilho. */
    reencontrar: async () => screen.getByRole("button", { name: /gerar link seguro/i }),
    async clicarDeNovo() {
      fireEvent.click(screen.getByRole("button", { name: /gerar link seguro/i }));
      await screen.findByRole("dialog");
      return await this.clicar();
    },
  },
  {
    nome: "revogar um link ativo — revokeShareLink",
    arquivo: "components/scribe/share-dialog.tsx",
    acao: "revokeShareLink",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "nada trava (a lista vem do servidor e só muda no refresh)",
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Link não encontrado ou já revogado." },
    montar: montarRevogacao,
    async clicar() {
      const botao = screen.getByRole("button", { name: /revogar este link/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /revogar este link/i }),
  },

  /* ───────────────────── share-access · a tela do PACIENTE ───────────────────── */
  {
    nome: "validar o acesso do paciente — validateShareAccess",
    arquivo: "components/scribe/share-access.tsx",
    acao: "validateShareAccess",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: "o formulário INTEIRO sai e entra o conteúdo compartilhado",
    travasNoSucesso: (botoes) => todosSaem(botoes),
    recusa: { error: "Verificação incorreta. Confira e tente de novo." },
    montar: montarAcessoDoPaciente,
    async clicar() {
      const botao = screen.getByRole("button", { name: /ver minhas informações/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /ver minhas informações/i }),
  },
];

/** Vocabulário que quem está com o paciente na frente não pode ler na tela. */
const JARGAO = [
  "TypeError",
  "Failed to fetch",
  "server action",
  "undefined",
  "[object Object]",
  "Error:",
];

/**
 * TUDO que a tela disse — o toast E o `role="alert"` que fica.
 *
 * ☠️ **Ler só o toast mediria o objeto errado numa das 14.** A página do paciente
 * devolve a RECUSA da action pelo `<p role="alert">`, não por toast: um caso que
 * lesse só toasts diria *"a recusa não chegou"* sobre uma recusa que está na
 * tela, em vermelho, desde antes de ele olhar.
 */
function mensagens(r: Registro): string {
  const alertas = [...document.querySelectorAll('[role="alert"]')].map(
    (n) => n.textContent ?? "",
  );
  return [...r.toasts.map((t) => t.texto), ...alertas].join(" | ");
}

/**
 * Roda uma célula da grade: monta, fotografa, dá o gesto e devolve tudo junto.
 *
 * ⚠️ A fotografia é tirada ENTRE montar e clicar — é a única janela em que os
 * rótulos ainda são os de repouso.
 */
async function exercitar(s: Superficie, desfecho: Desfecho) {
  const r = await bancada(s.acao, desfecho);
  registroAtual = r;
  await s.montar();
  const botoes = fotografarBotoes();
  /* ÂNCORA: tela sem botão nenhum deixaria toda asserção de mapa passar por
     igualdade entre dois objetos vazios. */
  expect(botoes.length, "a fotografia não pode sair vazia").toBeGreaterThan(0);

  const clicado = await s.clicar();
  const alvo = clicado ? botoes.find((b) => b.no === clicado) : null;
  if (clicado) {
    /* ÂNCORA: seletor que achasse um botão fora da fotografia mediria um mapa
       que não contém o alvo — e o `toEqual` passaria falando de outros botões. */
    expect(alvo, "o botão clicado tem de estar na fotografia").toBeDefined();
  }

  /* ÂNCORA UNIVERSAL DO MONTADOR: se o botão estava inerte (`disabled`, ou o
     montador parou numa tela que não é esta), o gesto não alcança action
     nenhuma e TODO caso desta superfície mediria o nada — em verde. */
  await waitFor(() =>
    expect(
      r.chamadas,
      "o gesto não alcançou a action — o montador deixou o botão inerte?",
    ).toContain(s.acao),
  );

  return { r, botoes, alvo: alvo ?? botoes[0]! };
}

/** As palavras "de conteúdo" de um texto, para a régua de excedente. */
function palavras(texto: string): Set<string> {
  return new Set(
    texto
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 3),
  );
}

afterEach(() => {
  cleanup();
  registroAtual = null;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/* ═══════════════ A ÂNCORA DO INSTRUMENTO, ANTES DE TUDO ═══════════════ */

describe("o instrumento desta grade", () => {
  /**
   * ☠️ SEM ESTE CASO, METADE DOS MAPAS DE TRAVA PASSA POR VÁCUO.
   *
   * Nove das 14 superfícies declaram `trava: false`, e para elas o mapa esperado
   * é "sem trava" em todo botão — igualdade que um instrumento **cego** também
   * satisfaz. O que impede o vácuo é existir superfície que trava e o instrumento
   * a ver ligada. Se alguém apagar a última, esta linha reprova antes de o resto
   * do arquivo virar decoração.
   */
  it("🔴 ÂNCORA: alguma superfície TRAVA, senão `lerTravas` nunca é exercido com valor", () => {
    expect(
      SUPERFICIES.filter((s) => s.trava).map((s) => s.nome),
      "nenhuma superfície trava: o instrumento nunca vê `aria-busy` e todo mapa vira vácuo",
    ).not.toHaveLength(0);
  });

  it("🔴 ÂNCORA: o instrumento VÊ a trava ligada num botão real", async () => {
    const s = SUPERFICIES.find((x) => x.trava)!;
    const { r, botoes, alvo } = await exercitar(s, { tipo: "em-voo" });

    await waitFor(() =>
      expect(
        lerTravas(botoes)[alvo.chave],
        "o instrumento não leu a trava do botão que a tem",
      ).toBe("true"),
    );
    expect(
      [...document.querySelectorAll('button[aria-busy="true"]')].length,
      "nenhum botão do documento anuncia trava — o instrumento não viu nada",
    ).toBeGreaterThan(0);

    await act(async () => {
      r.liberar?.();
    });
  });

  /**
   * ⚠️ A grade cobre os 14 call-sites, e a contagem é afirmada para que
   * **apagar uma célula** seja um ato visível em vez de uma linha a menos.
   * O número sai da varredura por nome de action nos três arquivos.
   */
  it("ÂNCORA: os três arquivos entram com os 14 call-sites medidos", () => {
    const porArquivo = SUPERFICIES.reduce<Record<string, number>>((acc, s) => {
      acc[s.arquivo] = (acc[s.arquivo] ?? 0) + 1;
      return acc;
    }, {});
    expect(porArquivo).toEqual({
      "components/scribe/session-client.tsx": 11,
      "components/scribe/share-dialog.tsx": 2,
      "components/scribe/share-access.tsx": 1,
    });
  });
});

/* ═══════════════════════════════ A GRADE ═══════════════════════════════ */

describe("todo clique da sessão e do compartilhamento responde a quem clicou", () => {
  for (const s of SUPERFICIES) {
    /* ══════════ A DECISÃO DE TRAVA, PELA CONSEQUÊNCIA ══════════ */

    /**
     * 🔴 O CASO QUE TORNA A DECISÃO DE TRAVA INVERTÍVEL.
     *
     * ☠️ Ele não lê atributo: lê **quantas vezes a action foi alcançada**. Um
     * `aria-busy` bonito com o handler vivo passaria numa asserção de atributo e
     * reprova aqui — foi a lição do `approveSession` na fatia 4b. E o caso vale
     * nos DOIS sentidos: quem declara `trava: false` tem de deixar o segundo
     * gesto passar, senão a decisão declarada não é a que o código toma.
     *
     * ⚠️ Superfície cujo gesto é a MONTAGEM não tem segundo gesto para dar, e é
     * declarado (furo nº 5) em vez de silenciado.
     */
    if (!s.gestoEhMontagem) {
      it(`🔴 ${s.nome} — a decisão de trava, medida pelo SEGUNDO gesto (trava: ${s.trava})`, async () => {
        const { r, alvo } = await exercitar(s, { tipo: "em-voo" });

        /*
         * ☠️ O SEGUNDO CLIQUE VAI NO NÓ DA FOTOGRAFIA, NUNCA POR `getByRole`.
         *
         * Com a trava ligada, o `Button` do DS troca o conteúdo por
         * *"Carregando…"*: o NOME ACESSÍVEL muda e procurar pelo rótulo de antes
         * não acha mais nada. A lição é da fatia 4b — e este caso a repetiu na
         * primeira rodada, reprovando com *"Unable to find an accessible
         * element"* em cinco das seis superfícies que travam.
         *
         * ⚠️ E aqui o gesto INTEIRO é mesmo um clique só, inclusive na criação de
         * link: o `executarGesto` que fecha o diálogo só roda na REJEIÇÃO, e com
         * a chamada em voo o diálogo continua aberto com o botão no lugar.
         */
        expect(
          document.body.contains(alvo.no),
          "o alvo saiu do documento com a chamada em voo — o clique abaixo mediria um cadáver",
        ).toBe(true);

        const antes = r.chamadas.filter((c) => c === s.acao).length;
        fireEvent.click(alvo.no);
        await new Promise((resolver) => setTimeout(resolver, 50));

        const depois = r.chamadas.filter((c) => c === s.acao).length;
        expect(
          depois - antes,
          s.trava
            ? "o segundo gesto alcançou a action com a chamada em voo — a trava é pintura"
            : "o segundo gesto NÃO alcançou a action — travou um botão que a decisão diz não travar",
        ).toBe(s.trava ? 0 : 1);

        await act(async () => {
          r.liberar?.();
        });
      });
    }

    /* ═══════════════════════ O CAMINHO FELIZ ═══════════════════════ */

    it(`🔴 ${s.nome} — no sucesso, ${s.decisaoNoSucesso}`, async () => {
      const { botoes, alvo } = await exercitar(s, { tipo: "sucesso" });
      await waitFor(() => expect(lerTravas(botoes)).toEqual(s.travasNoSucesso(botoes, alvo)));
    });

    /* ═══════════════════════ A RECUSA DA ACTION ═══════════════════════ */

    it(`${s.nome} — a recusa chega a quem clicou com o texto DELA`, async () => {
      const { r } = await exercitar(s, { tipo: "recusa", ...s.recusa });

      /* A frase é da action: ela tem contexto que a superfície não tem, e
         trocá-la por uma genérica é a perda de informação que a família combate. */
      await waitFor(() => expect(mensagens(r)).toContain(s.recusa.error));
    });

    /* ═════════════════ 🔴 A REJEIÇÃO — O ACHADO DA B446 ═════════════════ */

    it(`🔴 ${s.nome} — a action REJEITANDO ainda deixa resposta na tela`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });

      /* 1. O toast é a garantia UNIFORME do helper, e vale para as 14 — inclusive
            para a tela do paciente, que tem canal próprio além dele. */
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      /* 2. E o que se lê é para gente. */
      const texto = mensagens(r);
      expect(texto.trim().length).toBeGreaterThan(0);
      for (const jargao of JARGAO) expect(texto).not.toContain(jargao);
    });

    it(`🔴 ${s.nome} — na rejeição a tela só recarrega quando há o que CONFERIR`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      /*
       * ☠️ A propriedade não é "recarregar é bom". É: **o gesto existe quando, e
       * só quando, a frase manda conferir** — e é a classe da frase que decide.
       * `FraseComGesto` EXIGE gesto por tipo; `FraseSemGesto` não o aceita.
       * Sem este caso, trocar a classe de uma frase não moveria nada.
       */
      if (s.classe === "escrita") {
        await waitFor(() => expect(r.refreshes).toBeGreaterThan(0));
      } else {
        /* Espera ativa curta: um refresh atrasado ainda contaria como violação. */
        await new Promise((r2) => setTimeout(r2, 50));
        expect(r.refreshes).toBe(0);
      }
    });

    if (!s.gestoEhMontagem) {
      it(`🔴 ${s.nome} — a rejeição DESTRAVA: dá para tentar de novo`, async () => {
        const { r } = await exercitar(s, { tipo: "rejeita" });
        await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

        /* A prova de que destravou é o SEGUNDO gesto produzir chamada nova —
           atributo ARIA limpo com o `onClick` neutralizado seria trava por outro
           nome. ⚠️ E aqui o gesto é o INTEIRO: na criação de link o
           `executarGesto` da rejeição FECHOU o diálogo, então repetir é reabrir E
           confirmar. Clicar só no gatilho mediria a abertura de um diálogo e
           chamaria isso de "tentou de novo" — foi assim que a fatia 4b passou sob
           a sabotagem que invertia a decisão. */
        const devolta = await s.reencontrar();
        expect(document.body.contains(devolta), "o ponto de partida sumiu da tela").toBe(true);
        expect(devolta.getAttribute("aria-busy")).not.toBe("true");

        const antes = r.chamadas.filter((c) => c === s.acao).length;
        if (s.clicarDeNovo) await s.clicarDeNovo();
        else fireEvent.click(devolta);
        await waitFor(() =>
          expect(r.chamadas.filter((c) => c === s.acao).length).toBeGreaterThan(antes),
        );
      });
    } else {
      /**
       * 🔴 O QUE SUBSTITUI O "DESTRAVA" ONDE NÃO HÁ BOTÃO — e é a propriedade
       * que mais importava neste call-site.
       *
       * ☠️ O `generateQr` roda num `useEffect` (`void generateQr()`). A rejeição
       * ali não prendia botão nenhum: **derrubava a RAIZ** — rejeição não tratada
       * em componente de cliente não substitui o componente, apaga a árvore
       * inteira, e a tela do encontro ficava em branco. O `<body>` medido nesta
       * casa foi de 63 para 11 caracteres.
       *
       * Então o que se afirma é que a tela **continua de pé e usável**: os botões
       * da escolha de método seguem no documento depois da rejeição.
       */
      it(`🔴 ${s.nome} — a rejeição na montagem NÃO derruba a tela`, async () => {
        const { r } = await exercitar(s, { tipo: "rejeita" });
        await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

        const sobrevivente = screen.getByRole("button", { name: /usar o microfone do pc/i });
        expect(
          document.body.contains(sobrevivente),
          "a tela do encontro caiu junto com o QR",
        ).toBe(true);
        /* ÂNCORA: um `<body>` esvaziado também "não contém" o botão sem que o
           `getByRole` acima chegue a rodar — este piso separa os dois. */
        expect(
          (document.body.textContent ?? "").length,
          "o corpo do documento encolheu: é o sintoma da raiz derrubada",
        ).toBeGreaterThan(200);
      });
    }

    it(`🔴 ${s.nome} — a janela sem resposta deixa RASTRO no alarme`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });

      /*
       * ☠️ A OUTRA METADE DO PREJUÍZO, E ELA NÃO APARECE NA TELA. Um toast
       * conserta quem clicou; ninguém conserta o produto se a janela some sem
       * registro. ⚠️ E o que sai é erro SINTETIZADO, só com o rótulo: a resposta
       * que não desserializa pode carregar o prontuário que foi enviado, e o
       * Sentry serializa a cadeia de `cause`.
       */
      await waitFor(() =>
        expect(r.reportados, "a janela sem resposta sumiu sem deixar rastro").toHaveLength(1),
      );
      for (const jargao of JARGAO) expect(r.reportados[0]).not.toContain(jargao);
    });

    /* ═══════════════════ A RÉGUA DO TEXTO (EXCEDENTE) ═══════════════════ */

    it(`${s.nome} — a frase da rejeição diz algo que NENHUM outro desfecho diz`, async () => {
      /*
       * ⚠️ Régua de EXCEDENTE, não casamento de copy. O que precisa ser verdade:
       * quem clicou consegue DISTINGUIR "não recebemos resposta" de "o servidor
       * respondeu e recusou" — se as duas telas dissessem o mesmo, a instrução de
       * conferir (ou de repetir) se perderia.
       */
      const outros = new Set<string>();
      for (const desfecho of [
        { tipo: "sucesso" } as const,
        { tipo: "recusa", ...s.recusa } as const,
      ]) {
        const { r } = await exercitar(s, desfecho);
        await waitFor(() => expect(r.chamadas).toContain(s.acao));
        for (const p of palavras(mensagens(r))) outros.add(p);
      }

      const { r } = await exercitar(s, { tipo: "rejeita" });
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      const daRejeicao = palavras(mensagens(r));

      /* ÂNCORAS: sem texto dos outros desfechos, TODA palavra seria excedente e o
         caso aprovaria qualquer coisa; sem texto na rejeição, o conjunto vazio
         reprovaria por outro motivo que não o que está sendo medido. */
      expect(outros.size, "os outros desfechos não disseram nada?").toBeGreaterThan(0);
      expect(daRejeicao.size, "a rejeição não disse nada?").toBeGreaterThan(0);
      expect([...daRejeicao].filter((p) => !outros.has(p))).not.toHaveLength(0);
    });
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 🔴 AS DUAS PROPRIEDADES QUE SÓ EXISTEM NUMA SUPERFÍCIE CADA
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a tela do PACIENTE tem o canal que FICA", () => {
  /**
   * ☠️ É a única superfície da família cujo leitor não é o médico, e a única em
   * que um toast sozinho não é canal: quem lê é um paciente num celular,
   * possivelmente idoso, que talvez precise reler antes de digitar de novo. O
   * `<p role="alert">` desta página já existia e é como ela fala.
   *
   * ⚠️ A propriedade é de PERMANÊNCIA, não de redação: o que se afirma é que a
   * região persistente **não fica vazia** e que ela diz algo que a recusa da
   * action não diz. Casar a frase guardaria a copy.
   */
  it("🔴 na rejeição o paciente também fica com a mensagem na região que PERSISTE", async () => {
    const s = SUPERFICIES.find((x) => x.acao === "validateShareAccess")!;
    const { r } = await exercitar(s, { tipo: "rejeita" });
    await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

    const alerta = await screen.findByRole("alert");
    expect(document.body.contains(alerta), "o alerta saiu do documento").toBe(true);
    expect(
      (alerta.textContent ?? "").trim().length,
      "a região que fica está vazia — o paciente ficou só com o toast",
    ).toBeGreaterThan(0);
    for (const jargao of JARGAO) expect(alerta.textContent).not.toContain(jargao);
  });
});

describe("gerar o link do paciente — o gesto ABRE o que a frase manda conferir", () => {
  /**
   * ☠️ A frase de escrita manda *"confira nesta tela"*, e a lista de links ativos
   * fica no cartão — **atrás do diálogo modal**. Mandar conferir o que está
   * coberto por um overlay é o conselho vazio que a `CONEXAO_SEM_RESPOSTA`
   * descreve, e custaria a mesma hesitação que o silêncio.
   *
   * ⚠️ A propriedade é *o diálogo sai de cena junto com o recarregamento*, e não
   * "o `setOpen(false)` foi chamado": o que interessa é o que quem clicou
   * consegue ver.
   */
  it("🔴 na rejeição o diálogo FECHA e a tela recarrega — a lista fica alcançável", async () => {
    const s = SUPERFICIES.find((x) => x.acao === "createShareLink")!;
    const { r } = await exercitar(s, { tipo: "rejeita" });
    await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog"),
        "o diálogo continua por cima da lista que a frase manda conferir",
      ).toBeNull(),
    );
    expect(r.refreshes, "a lista não foi recarregada: conferir mostraria o estado velho").toBe(
      1,
    );
    /* ÂNCORA: a lista tem de existir mesmo, senão "alcançável" não quer dizer nada. */
    expect(
      screen.getByRole("button", { name: /revogar este link/i }),
      "a lista de links sumiu — não há o que conferir",
    ).toBeTruthy();
  });
});
