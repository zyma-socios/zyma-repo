// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/**
 * A GRADE DO **NÚCLEO CLÍNICO DO ENCONTRO** — *"nenhum clique que escreve no
 * prontuário deixa o médico sem resposta quando a chamada não volta"*.
 * **B446**, fatia 4b.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE OS SEIS ESTÃO NO MESMO ARQUIVO
 *
 * Não é agenda: é a lição B433/B434/B435 (três defeitos que eram *um* mecanismo
 * lido como três acidentes). Os seis cliques desta fatia tocam o **mesmo**
 * objeto — o registro clínico do encontro — e a pergunta que os separa é uma só,
 * feita seis vezes: **o que acontece se o médico repetir?** Espalhá-los por seis
 * arquivos esconderia que as respostas DIVERGEM, e é a divergência que decide a
 * classe da frase e a decisão de trava.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A PERGUNTA, RESPONDIDA POR MEMBRO — cada uma com o dado que a sustenta
 *
 * ⚠️ Todas foram lidas do CÓDIGO das actions, não da intuição sobre o verbo. A
 * regra permanente é explícita: *a classe se decide pela CONSEQUÊNCIA DE
 * REPETIR, nunca pelo verbo* — e aqui ela vira quatro respostas diferentes para
 * seis cliques que um leitor apressado chamaria todos de "salvar".
 *
 * • **`saveDraftEdits` → CONVERGE.** `prontuarioDraft.update` com o mesmo
 *   payload. Nada é criado, e o segundo salvamento deixa o mesmo estado.
 *
 * • **`editEntryWithinWindow` → CONVERGE.** `prontuarioEntry.update` com o mesmo
 *   `content` e o `contentHash` recalculado pela MESMA fórmula determinística.
 *   ⚠️ E se a janela de 30 min fechar entre as duas tentativas, a segunda é
 *   RECUSADA com frase de gente (*"A janela de edição encerrou. A correção entra
 *   como adendo."*), não com jargão — que é o que autoriza mandar repetir.
 *
 * • **`approveSession` → CONVERGE, mas o desfecho é ILEGÍVEL.** Medido:
 *   `DRAFT_STATE_TRANSITIONS.APROVADO === []` (`packages/contracts/src/enums.ts:67`,
 *   *"estado terminal"*), e `approveDraft` chama `assertTransition` **antes** do
 *   `createEntry` — logo não nasce segunda `ProntuarioEntry`. Só que a recusa que
 *   volta é `InvalidTransitionError`, cujo texto é
 *   **`"Transição inválida: APROVADO → APROVADO"`** (`packages/core/src/errors.ts:17`),
 *   e o call-site a joga na tela com `toast.error(res.error)`.
 *   ☠️ **É por isso que ela NÃO ficou na classe de leitura**: a frase de leitura
 *   promete que *"a resposta vai dizer isso"* — a mesma promessa que a
 *   `CANCELAMENTO_SEM_CONFIRMACAO` só pôde fazer porque `cancelEncounter` devolve
 *   *"Este encontro já foi cancelado."*. Aqui a promessa seria falsa no instante
 *   em que fosse escrita (B432). Sobra a classe de escrita, e ela é **honesta**:
 *   não afirma falha, manda CONFERIR, e nesta tela há mesmo o que conferir.
 *
 * • **`addAddendum` → NÃO converge.** `prontuarioAddendum.create` incondicional +
 *   `auditLog`. Repetir escreve o **segundo adendo** num registro que o próprio
 *   painel anuncia como permanente (*"não pode ser editado nem apagado"*).
 *
 * • **`applyAnamnese` → NÃO converge, e PIORA.** `mergeIntoStructured`
 *   (`packages/core`) deduplica LISTA (*"reaplicar a anamnese não dobra a lista"*)
 *   mas CONCATENA texto: `out[key] = before ? \`${before}\n${value}\` : value`.
 *   Repetir duplica a resposta dentro do campo clínico.
 *
 * • **`getAudioUploadUrl` + `finalizeRecording` → CONVERGEM.** O primeiro só
 *   assina URL. O segundo tem trava explícita —
 *   `if (session.draftId) throw new Error("Esta consulta já tem um rascunho.")` —
 *   **antes** do `enqueueScribeJob`: sem segundo rascunho, sem segundo job, sem
 *   segunda franquia. E a recusa é legível, que é o que autoriza o "tente de novo".
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A MEDIÇÃO QUE DECIDIU DUAS COISAS DE UMA VEZ
 *
 * *`router.refresh()` revela alguma coisa nesta tela?* — medido em 28/08/2026
 * (jsdom, `react@19.2.7`), re-renderizando o `ReviewClient` com props novas, que
 * é exatamente o que o refresh produz (mesma instância, RSC novo):
 *
 *   `initialStructured` novo → o campo leu `'dor de cabeça'` ANTES e DEPOIS
 *   `approved` de null → objeto → a tela passou a dizer
 *                        "Janela de correção aberta" e "Aprovado"
 *
 * ⛔ **Consequência 1 — o gesto não é destrutivo, mas também não é universal.**
 * O `ReviewClient` semeia os campos com `useState(() => …)`, que roda **uma vez**.
 * O texto que o médico está digitando **sobrevive** ao refresh (o medo de "refazer
 * os server components com edição não salva na mão" não se materializa no texto);
 * em compensação o refresh **não revela** conteúdo de campo nenhum.
 *
 * ⛔ **Consequência 2 — `save()` não podia ser da classe de escrita.** A frase de
 * escrita manda *"confira nesta tela"*, e esta tela **não consegue** mostrar se o
 * salvamento pegou: o médico olharia o próprio rascunho local. É a armadilha da
 * `CONEXAO_SEM_RESPOSTA` (*"conselho vazio custa a mesma hesitação que o
 * silêncio"*) — e some, porque repetir converge e a classe certa é a de leitura,
 * que **não aceita gesto**. Os dois lados da decisão saem da mesma medição.
 *
 * ⚠️ **Furo declarado, e ele é da ANAMNESE**: pela mesma medição, o
 * `router.refresh()` do `applyAnamnese` **não** revela a anamnese aplicada — os
 * campos não são re-semeados. A frase de escrita fica com a metade "confira"
 * enfraquecida ali, exatamente como o `ENCONTRO_SEM_CONFIRMACAO` já declara para
 * o dele. ☠️ E a causa é maior que a B446: **o caminho FELIZ da anamnese tem o
 * mesmo furo** — aplica, avisa *"N respostas no prontuário"*, dá refresh, e o
 * médico não vê nada mudar. Está reportado, não consertado aqui: mexer em como o
 * `ReviewClient` semeia estado é outra mudança, com trava própria.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A DECISÃO DE TRAVA QUE VAI CONTRA O PADRÃO DESTA FATIA
 *
 * Cinco dos seis destravam no caminho feliz (ou somem da tela junto com o
 * formulário que os desenhou). **`approve()` PERMANECE travado**, e o dado é a
 * medição do parágrafo acima combinada com a do `assertTransition`:
 *
 *   1. o botão **sobrevive** ao sucesso — `approve()` não navega, só dá refresh,
 *      e enquanto o RSC não volta a barra de ações continua montada e clicável;
 *   2. o segundo clique alcança `approveSession` de novo e devolve
 *      **`"Transição inválida: APROVADO → APROVADO"`** na cara do médico;
 *   3. a trava **não** é armadilha: quando o refresh chega, `approved` deixa de
 *      ser nulo, `editingApproved` vira `true` e o bloco inteiro do botão sai de
 *      cena sozinho;
 *   4. e ela **compra mesmo** o segundo clique — o `Button` de `packages/ui`
 *      neutraliza o handler enquanto carrega
 *      (`onClick={carregando ? undefined : props.onClick}`), não é pintura.
 *      É o que o caso `a trava BARRA o segundo clique` afirma, e sem ele a
 *      decisão seria só um atributo bonito.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DOMÍNIO É UMA GRADE, E O MODO DE FALHAR É A CRUZ
 *
 * Regra irmã (B442, achado Q35). Aqui é **{toda superfície} × {todo desfecho}**:
 *
 *   superfícies: salvar rascunho/`saveDraftEdits` ·
 *                salvar correção na janela/`editEntryWithinWindow` ·
 *                aprovar prontuário/`approveSession` ·
 *                registrar adendo/`addAddendum` ·
 *                aplicar anamnese/`applyAnamnese` ·
 *                encerrar gravação/`getAudioUploadUrl`+`finalizeRecording`
 *   desfechos  : EM VOO (a âncora) · sucesso · resolve `{ ok:false }` ·
 *                **REJEITA**
 *
 * 🔴 **`aria-busy` é aferido POR BOTÃO, e o mapa é COMPLETO** — todo `<button>`
 * do documento comparado de uma vez com `toEqual`. Travar o botão errado é o
 * mesmo defeito com outro endereço.
 *
 * ⚠️ **A superfície da gravação tem DUAS actions no mesmo clique**, e as duas são
 * varridas: `alvo` nomeia qual delas produz o desfecho da rodada. Medir só a
 * segunda deixaria a primeira — a que assina a URL — sem uma única célula.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ FUROS DECLARADOS (o `AGENTS.md` exige de toda trava por varredura)
 *
 *  1. **NÃO há META de família aqui, e é deliberado** — mesma razão do furo nº 1
 *     da grade da fatia 4a: um META chaveado em `@/lib/actions/scribe` cobraria
 *     `session-client`, `share-access` e `share-dialog`, que esta fatia **não
 *     migra**, e inventário parcial que se anuncia completo é pior que inventário
 *     nenhum. Quem responde *"quem mais existe?"* é o quarto META,
 *     `superficie-de-action-tem-dono.test.ts`.
 *  2. **jsdom não decide o que é do navegador** (regra permanente). Afirma-se o
 *     que ele representa com honestidade: que um toast FOI emitido, que um
 *     atributo ARIA está num nó **que ainda está no documento**, e quantas vezes
 *     uma action foi alcançada. Foco, visibilidade e o tempo do RSC ficam de fora.
 *  3. **`router.refresh` é DUBLÊ.** Ele conta em vez de recarregar. O que os
 *     casos medem é *o gesto foi executado*, não o que o Next faz depois — e o
 *     "depois" está na medição de re-render do bloco acima, que é onde ele foi
 *     verificado.
 *  4. **O `MediaRecorder`, o `AudioContext` e o `PUT` da gravação são dublês**
 *     (jsdom não tem nenhum dos três). A célula da gravação mede o que o
 *     `finish()` faz com a RESPOSTA das actions, não a captura de áudio.
 *  5. ☠️ **O SINAL DO FRAMEWORK NÃO É RE-PROVADO AQUI, e isso é uma escolha com
 *     custo.** O defeito real do `recorder.tsx` era um `catch` largo engolindo o
 *     `NEXT_REDIRECT` de `requireAppContext()` — o médico com sessão expirada
 *     lia um toast numa tela morta em vez de ir para o login. Provar isso na
 *     tela exigiria provocar uma rejeição NÃO tratada dentro do runner, e o que
 *     se mediria seria o runner, não o código. A propriedade *"o sinal
 *     atravessa"* está travada onde ela mora, sobre **todo** o domínio de
 *     prefixos e também embrulhada em `cause`:
 *     `apps/web/test/chamar-action-sempre-responde.test.tsx` (fatia 0). O que
 *     este arquivo prova do lado da gravação é o **rastro** — a outra garantia
 *     que o `catch` de antes não dava.
 *
 * ⚠️ **Não casa COPY.** A régua do texto é de EXCEDENTE: a frase da rejeição tem
 * de dizer algo que **nenhum outro desfecho diz**. Casar a frase quebraria no dia
 * em que a copy melhorar (B421/D158) e passaria a guardar a redação em vez da
 * propriedade.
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

/** As actions que um clique desta fatia alcança. */
type NomeDeAcao =
  | "saveDraftEdits"
  | "editEntryWithinWindow"
  | "approveSession"
  | "addAddendum"
  | "applyAnamnese"
  | "getAudioUploadUrl"
  | "finalizeRecording";

interface Registro {
  /** O que o médico leu, por canal. */
  toasts: { canal: string; texto: string }[];
  /** Quantas vezes a tela foi recarregada. */
  refreshes: number;
  /** Quais actions o clique alcançou — a âncora de que ele fez algo. */
  chamadas: NomeDeAcao[];
  /** O que saiu pela porta do ALARME — o rastro que a janela hoje não deixa. */
  reportados: string[];
  /** Solta a chamada que ficou EM VOO. */
  liberar?: () => void;
}

/** O sucesso de cada action, na forma que o call-site espera. */
function sucessoDe(nome: NomeDeAcao): unknown {
  if (nome === "approveSession") return { ok: true, data: { entryId: "ent_1" } };
  if (nome === "addAddendum") return { ok: true, data: { addendumId: "add_1" } };
  if (nome === "applyAnamnese") return { ok: true, data: { answered: 2 } };
  if (nome === "getAudioUploadUrl") {
    return { ok: true, data: { url: "https://bucket.local/put", key: "tmp-audio/t/s/1.webm" } };
  }
  return { ok: true };
}

/**
 * Instala os dublês e devolve o registro do que o médico percebeu.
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
   * **não chegou ao servidor** — rede caiu, deploy trocou no meio, resposta não
   * desserializa. Não há `captureIssue` nenhum lá, e sem isto ela some sem
   * deixar rastro. É a segunda garantia do helper, e ela não é visível na tela:
   * por isso tem caso próprio.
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
    usePathname: () => "/encontros/enc_1/revisao",
    useSearchParams: () => new URLSearchParams(),
  }));

  vi.doMock("@/lib/actions/scribe", () => ({
    saveDraftEdits: dubla("saveDraftEdits"),
    approveSession: dubla("approveSession"),
    getAudioUploadUrl: dubla("getAudioUploadUrl"),
    finalizeRecording: dubla("finalizeRecording"),
  }));

  vi.doMock("@/lib/actions/prontuario", () => ({
    editEntryWithinWindow: dubla("editEntryWithinWindow"),
    addAddendum: dubla("addAddendum"),
    applyAnamnese: dubla("applyAnamnese"),
    cancelEncounter: dubla("cancelEncounter" as NomeDeAcao),
  }));

  return registro;
}

/* ═══════════════ O INSTRUMENTO DA TRAVA, E A ÂNCORA DELE ═══════════════ */

interface Botao {
  /** Índice + rótulo LIDO NA MONTAGEM. Ver o porquê do índice abaixo. */
  chave: string;
  no: HTMLElement;
}

/**
 * Fotografa TODO `<button>` do documento, ANTES do clique.
 *
 * ⚠️ **O rótulo é lido na montagem, e a chave carrega o índice** — o `Button` do
 * DS troca o conteúdo por *"Carregando…"* quando trava, então o nome de depois
 * não identifica o botão de antes, e telas com botões de mesmo rótulo
 * colapsariam num só. (Instrumento herdado da grade da assinatura, fatia 1.)
 *
 * ⚠️ `document.querySelectorAll` e não `getAllByRole`: o diálogo do Radix marca
 * `aria-hidden` no resto da página, e o inventário que interessa é o do
 * DOCUMENTO, não o da consulta por papel.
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
 * *"o botão fica preso"* sobre um botão que não existe mais — é a classe de erro
 * dominante deste repositório (*asserção sobre o objeto errado*). Nesta grade
 * isso não é hipótese: o adendo fecha o formulário, a anamnese fecha o diálogo e
 * a gravação troca a barra inteira por "Enviando".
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

/** Todo botão desenhado por um formulário que se fecha sai junto com ele. */
function saemJuntos(botoes: Botao[], sobrevive: RegExp) {
  return Object.fromEntries(
    botoes.map((b) => [b.chave, sobrevive.test(b.chave) ? "sem trava" : "SAIU DO DOCUMENTO"]),
  );
}

/** O irmão do de cima, quando é mais curto declarar quem SAI. */
function somem(botoes: Botao[], saem: RegExp) {
  return Object.fromEntries(
    botoes.map((b) => [b.chave, saem.test(b.chave) ? "SAIU DO DOCUMENTO" : "sem trava"]),
  );
}

/**
 * O mapa da APROVAÇÃO — o único caso em que quem trava não é quem foi clicado.
 *
 * ☠️ O botão do `AlertDialogAction` some junto com o diálogo no próprio clique;
 * quem carrega `loading={approving}` é o GATILHO, na barra de ações, que fica.
 * Ler a trava do alvo aqui seria medir um cadáver — a classe de erro dominante
 * deste repositório.
 *
 * ⛔ **Declarado, nunca lido do DOM.** O gatilho é achado pela sua identidade na
 * FOTOGRAFIA (o outro botão de mesmo rótulo), não por `document.body.contains`:
 * derivar o esperado do que aconteceu faz a asserção passar por construção.
 */
function travasDaAprovacao(botoes: Botao[], alvo: Botao, noGatilho: string) {
  const gatilho = botoes.find((b) => /Aprovar prontuário$/.test(b.chave) && b !== alvo);
  /* ÂNCORA: sem os DOIS botões de mesmo rótulo o diálogo não abriu, e o mapa
     abaixo estaria afirmando sobre uma tela que não existe. */
  expect(gatilho, "o gatilho da aprovação sumiu da fotografia — o diálogo abriu?").toBeDefined();

  const mapa: Record<string, string> = {};
  for (const b of botoes) {
    mapa[b.chave] =
      b === alvo || /Voltar$/.test(b.chave)
        ? "SAIU DO DOCUMENTO" /* o diálogo fecha no clique */
        : b === gatilho
          ? noGatilho
          : "sem trava";
  }
  return mapa;
}

/* ═══════════════════════ OS MONTADORES DAS TELAS ═══════════════════════ */

const SECOES = [
  { label: "Subjetivo", keys: ["queixaPrincipal", "historiaDoencaAtual"] },
  { label: "Plano", keys: ["conduta"] },
];

const TEMPLATES = [{ id: "tpl_1", name: "SOAP", sections: SECOES, isDefault: true }];

/** Aprovado há 5 min, sem ICP: dentro da janela de 30 min do Épico 30. */
function aprovadoNaJanela() {
  return {
    entryId: "ent_1",
    signedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    icpSignedAt: null,
    contentHash: "abcdef0123456789abcdef0123456789",
    content: { queixaPrincipal: "dor de cabeça" },
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function montarRevisao(approved: unknown): Promise<void> {
  const { ReviewClient } = await import("@/components/scribe/review-client");
  const C = ReviewClient as any;
  render(
    <C
      sessionId="enc_1"
      encounterType="CONSULTA"
      patient={{ id: "pat_1", name: "Maria Silva", hasBirthDate: true }}
      templates={TEMPLATES}
      initialTemplateId="tpl_1"
      initialStructured={{ queixaPrincipal: "dor de cabeça" }}
      initialEditedFields={[]}
      transcript={null}
      approved={approved}
      addenda={[]}
      anamneseTemplates={[]}
      isAuthor
      documents={[]}
      shareLinks={[]}
      canApprove
    />,
  );
}

/**
 * Monta a revisão e ABRE o diálogo de confirmação da aprovação.
 *
 * ☠️ A fotografia dos botões é tirada depois disto de propósito: o botão que
 * chama `approve()` é o do DIÁLOGO, e ele não existe antes de abrir. Fotografar
 * antes deixaria o alvo fora do inventário — e a âncora `o botão clicado tem de
 * estar na fotografia` reprovaria, que é como tem de ser.
 */
async function montarAprovacao(): Promise<void> {
  await montarRevisao(null);
  fireEvent.click(screen.getByRole("button", { name: /aprovar prontuário/i }));
  await screen.findByRole("alertdialog");
}

/** Monta o painel de adendo com o formulário JÁ ABERTO e o texto preenchido. */
async function montarAdendo(): Promise<void> {
  const { AddendumPanel } = await import("@/components/scribe/addendum-panel");
  const { TooltipProvider } = await import("@repo/ui/tooltip");
  const C = AddendumPanel as any;
  /* O `TooltipProvider` vem do `AppShell` na vida real: o `InfoHint` do painel
     (*"Por que o prontuário fechou"*) explode sem ele, e a explosão mataria as
     sete células desta superfície antes da primeira asserção. */
  render(
    <TooltipProvider>
      <C entryId="ent_1" addenda={[]} lockReason="PRAZO_EXPIRADO" canWrite />
    </TooltipProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: /adicionar adendo/i }));
  fireEvent.change(await screen.findByLabelText(/adendo/i), {
    target: { value: "Onde se lê 10mg, leia-se 100mg. Erro de digitação na conferência." },
  });
  /* ÂNCORA DO MONTADOR: com menos de 10 caracteres o botão nasce `disabled` e o
     clique mediria o nada — em verde. */
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /registrar adendo/i }),
      "o texto do adendo não entrou — o botão segue desabilitado",
    ).toBeEnabled(),
  );
}

/** Monta a anamnese com o diálogo aberto e UMA resposta preenchida. */
async function montarAnamnese(): Promise<void> {
  const { AnamneseDialog } = await import("@/components/scribe/anamnese-dialog");
  const C = AnamneseDialog as any;

  function Pai() {
    const [aberto, setAberto] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setAberto(true)}>
          reabrir
        </button>
        <C
          sessionId="enc_1"
          templates={[
            {
              id: "tpl_anam",
              name: "Triagem",
              questions: [{ id: "q1", label: "Febre nos últimos dias?", type: "TEXTO" }],
            },
          ]}
          open={aberto}
          onOpenChange={setAberto}
        />
      </>
    );
  }

  render(<Pai />);
  fireEvent.change(await screen.findByLabelText(/febre nos últimos dias/i), {
    target: { value: "Sim, há dois dias, sem calafrios." },
  });
  /* ÂNCORA DO MONTADOR: sem resposta nenhuma o botão nasce `disabled`. */
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /aplicar 1 resposta/i }),
      "a resposta não entrou — o botão segue desabilitado",
    ).toBeEnabled(),
  );
}

/* ── o ambiente de gravação: jsdom não tem nenhuma das três APIs ── */

class MediaRecorderFalso {
  static isTypeSupported() {
    return true;
  }
  state = "recording";
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  start() {}
  pause() {}
  resume() {}
  stop() {
    this.state = "inactive";
    /* Um chunk com conteúdo: `blob.size === 0` tem ramo próprio no recorder. */
    this.ondataavailable?.({ data: new Blob(["audio"], { type: "audio/webm" }) });
    this.onstop?.();
  }
}

function prepararAmbienteDeGravacao(): void {
  Object.defineProperty(globalThis.navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => {} }] }) },
  });
  globalThis.MediaRecorder = MediaRecorderFalso as unknown as typeof MediaRecorder;
  globalThis.AudioContext = class {
    state = "running";
    async resume() {}
    async close() {}
    createMediaStreamSource() {
      return { connect: () => {} };
    }
    createAnalyser() {
      return {
        fftSize: 128,
        frequencyBinCount: 64,
        connect: () => {},
        getByteFrequencyData: () => {},
        getByteTimeDomainData: () => {},
      };
    }
  } as unknown as typeof AudioContext;
  /* Sem no-op o `drawWave` reagenda para sempre e o caso roda um laço de
     animação durante as asserções. */
  globalThis.requestAnimationFrame = (() => 0) as unknown as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = (() => {}) as unknown as typeof cancelAnimationFrame;
  globalThis.fetch = (async () => new Response(null, { status: 200 })) as typeof fetch;
  HTMLCanvasElement.prototype.getContext = (() => ({
    fillStyle: "",
    clearRect: () => {},
    beginPath: () => {},
    roundRect: () => {},
    fill: () => {},
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

/** Monta o gravador JÁ GRAVANDO — é o estado em que "Encerrar" existe. */
async function montarGravacao(): Promise<void> {
  prepararAmbienteDeGravacao();
  const { Recorder } = await import("@/components/scribe/recorder");
  const C = Recorder as any;

  /* `onSent` é o aviso ao PAI; nesta bancada não há pai que troque de tela, e é
     de propósito: o que se mede aqui é o que o `finish()` deixa na barra. */
  render(<C sessionId="enc_1" patientName="Maria Silva" onSent={() => {}} />);

  /* A permissão do microfone é pedida num efeito assíncrono. */
  await act(async () => {
    await Promise.resolve();
  });
  const comecar = await screen.findByRole("button", { name: /começar a gravar/i });
  await act(async () => {
    fireEvent.click(comecar);
  });
  /* ÂNCORA DO MONTADOR: sem o MediaRecorder de pé não existe "Encerrar", e todos
     os casos desta superfície mediriam o nada. */
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /encerrar/i }),
      "a gravação não começou — o dublê de MediaRecorder não subiu",
    ).toBeEnabled(),
  );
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
   * CONFERIR` torna observável. Sem este campo, trocar a classe de uma frase não
   * moveria um caso sequer.
   */
  classe: "escrita" | "leitura";
  /**
   * O mapa de trava com a chamada EM VOO — a âncora do instrumento.
   *
   * ⚠️ **Não é `alvo × resto` em todo mundo, e descobrir isso foi medição.** A
   * gravação não trava botão: `finish()` faz `setState("enviando")` e troca a
   * BARRA INTEIRA por um botão "Enviando" que nem existia na fotografia. A
   * aprovação trava o GATILHO, não o botão clicado. Uniformizar os três mediria
   * o objeto errado em dois deles.
   */
  travasEmVoo(botoes: Botao[], alvo: Botao): Record<string, string>;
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
  /** O que o médico lê quando a action RECUSA — a frase é dela, não nossa. */
  recusa: { error: string };
  montar(): Promise<void>;
  /** Dá o clique e devolve o botão clicado — o alvo da trava. */
  clicar(): Promise<HTMLElement>;
  /**
   * Reencontra o botão depois do desfecho, para provar que dá para tentar de
   * novo. Por PAPEL, não por identidade de nó: onde a tela se redesenha (a
   * gravação troca a barra inteira), o nó de antes não é o botão de agora.
   */
  reencontrar(): Promise<HTMLElement>;
  /**
   * O gesto INTEIRO de tentar de novo, quando ele é maior que "clicar no mesmo
   * botão".
   *
   * ⚠️ A aprovação é o caso: o clique da rejeição fecha o `AlertDialog`, então
   * repetir é reabrir o diálogo E confirmar. Um caso que só reclicasse o gatilho
   * mediria a abertura de um diálogo e chamaria isso de "tentou de novo".
   */
  clicarDeNovo?(): Promise<HTMLElement>;
}

const SUPERFICIES: Superficie[] = [
  {
    nome: "salvar rascunho — saveDraftEdits",
    arquivo: "components/scribe/review-client.tsx",
    acao: "saveDraftEdits",
    classe: "leitura",
    travasEmVoo: (botoes, alvo) => travasEsperadas(botoes, alvo, "true"),
    decisaoNoSucesso: "a trava CAI (a tela fica, e salvar de novo é legítimo)",
    travasNoSucesso: (botoes, alvo) => travasEsperadas(botoes, alvo, "sem trava"),
    recusa: { error: "Sessão sem rascunho." },
    montar: () => montarRevisao(null),
    async clicar() {
      const botao = screen.getByRole("button", { name: /salvar rascunho/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /salvar rascunho/i }),
  },
  {
    nome: "salvar correção na janela — editEntryWithinWindow",
    arquivo: "components/scribe/review-client.tsx",
    acao: "editEntryWithinWindow",
    classe: "leitura",
    travasEmVoo: (botoes, alvo) => travasEsperadas(botoes, alvo, "true"),
    decisaoNoSucesso: "a trava CAI (a tela fica)",
    travasNoSucesso: (botoes, alvo) => travasEsperadas(botoes, alvo, "sem trava"),
    recusa: { error: "A janela de edição encerrou. A correção entra como adendo." },
    montar: () => montarRevisao(aprovadoNaJanela()),
    async clicar() {
      const botao = screen.getByRole("button", { name: /salvar correção/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /salvar correção/i }),
  },
  {
    nome: "aprovar prontuário — approveSession",
    arquivo: "components/scribe/review-client.tsx",
    acao: "approveSession",
    classe: "escrita",
    travasEmVoo: (botoes, alvo) => travasDaAprovacao(botoes, alvo, "true"),
    decisaoNoSucesso: 'a trava PERMANECE ("true") no botão da barra',
    /*
     * ☠️ A DECISÃO CONTRA O PADRÃO DESTA FATIA. Ver o bloco do topo: o clique
     * fecha o diálogo mas a BARRA DE AÇÕES sobrevive, o refresh é assíncrono, e
     * o segundo clique devolve "Transição inválida: APROVADO → APROVADO".
     *
     * ⚠️ O alvo (o botão do diálogo) sai do documento junto com o diálogo; quem
     * carrega a trava é o gatilho, que fica. Por isso o mapa NÃO é `alvo × resto`.
     */
    travasNoSucesso: (botoes, alvo) => travasDaAprovacao(botoes, alvo, "true"),
    recusa: { error: "Somente profissionais de saúde aprovam prontuários." },
    montar: montarAprovacao,
    async clicar() {
      const dialogo = screen.getByRole("alertdialog");
      const { getByRole } = within(dialogo);
      const botao = getByRole("button", { name: /aprovar prontuário/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getAllByRole("button", { name: /aprovar prontuário/i })[0]!,
    async clicarDeNovo() {
      fireEvent.click(screen.getAllByRole("button", { name: /aprovar prontuário/i })[0]!);
      await screen.findByRole("alertdialog");
      return await this.clicar();
    },
  },
  {
    nome: "registrar adendo — addAddendum",
    arquivo: "components/scribe/addendum-panel.tsx",
    acao: "addAddendum",
    classe: "escrita",
    travasEmVoo: (botoes, alvo) => travasEsperadas(botoes, alvo, "true"),
    decisaoNoSucesso: "o formulário INTEIRO sai do documento",
    /* O caminho feliz faz `setOpen(false)`: saem o "Registrar adendo" e o
       "Cancelar" do formulário. O gatilho do `InfoHint` (*"Por que o prontuário
       fechou"*, sem rótulo de texto) está FORA do formulário e fica. */
    travasNoSucesso: (botoes) => somem(botoes, /Registrar adendo$|Cancelar$/),
    recusa: {
      error: "O prontuário ainda está na janela de edição: corrija o texto direto, sem adendo.",
    },
    montar: montarAdendo,
    async clicar() {
      const botao = screen.getByRole("button", { name: /registrar adendo/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /registrar adendo/i }),
  },
  {
    nome: "aplicar anamnese — applyAnamnese",
    arquivo: "components/scribe/anamnese-dialog.tsx",
    acao: "applyAnamnese",
    classe: "escrita",
    travasEmVoo: (botoes, alvo) => travasEsperadas(botoes, alvo, "true"),
    decisaoNoSucesso: "o diálogo INTEIRO sai do documento",
    /* `onOpenChange(false)` no caminho feliz: o `DialogContent` desmonta e leva
       "Aplicar" e "Cancelar" junto. Sobra o "reabrir" do pai de teste. */
    travasNoSucesso: (botoes) => saemJuntos(botoes, /reabrir$/),
    recusa: {
      error: "A anamnese só entra em rascunho ainda não aprovado. Use edição ou adendo.",
    },
    montar: montarAnamnese,
    async clicar() {
      const botao = screen.getByRole("button", { name: /aplicar 1 resposta/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => screen.getByRole("button", { name: /aplicar 1 resposta/i }),
  },
  {
    nome: "encerrar gravação, a URL de upload — getAudioUploadUrl",
    arquivo: "components/scribe/recorder.tsx",
    acao: "getAudioUploadUrl",
    classe: "leitura",
    /* Não trava botão: troca a barra inteira por "Enviando". Medido. */
    travasEmVoo: (botoes) => saemJuntos(botoes, /Ver transcrição$/),
    decisaoNoSucesso: 'a barra vira "Enviando" e o botão de antes sai do documento',
    travasNoSucesso: (botoes) => saemJuntos(botoes, /Ver transcrição$/),
    recusa: { error: "Sessão não encontrada." },
    montar: montarGravacao,
    async clicar() {
      const botao = screen.getByRole("button", { name: /encerrar/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => await screen.findByRole("button", { name: /encerrar/i }),
  },
  {
    nome: "encerrar gravação, a finalização — finalizeRecording",
    arquivo: "components/scribe/recorder.tsx",
    acao: "finalizeRecording",
    classe: "leitura",
    /* Não trava botão: troca a barra inteira por "Enviando". Medido. */
    travasEmVoo: (botoes) => saemJuntos(botoes, /Ver transcrição$/),
    decisaoNoSucesso: 'a barra vira "Enviando" e o botão de antes sai do documento',
    travasNoSucesso: (botoes) => saemJuntos(botoes, /Ver transcrição$/),
    recusa: { error: "Esta consulta já tem um rascunho." },
    montar: montarGravacao,
    async clicar() {
      const botao = screen.getByRole("button", { name: /encerrar/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: async () => await screen.findByRole("button", { name: /encerrar/i }),
  },
];

/** Vocabulário que o médico com paciente na frente não pode ler na tela. */
const JARGAO = [
  "TypeError",
  "Failed to fetch",
  "server action",
  "undefined",
  "[object Object]",
  "Error:",
];

/**
 * Roda uma célula da grade: monta, fotografa, clica e devolve tudo junto.
 *
 * ⚠️ A fotografia é tirada ENTRE montar e clicar — é a única janela em que os
 * rótulos ainda são os de repouso.
 */
async function exercitar(s: Superficie, desfecho: Desfecho) {
  const r = await bancada(s.acao, desfecho);
  await s.montar();
  const botoes = fotografarBotoes();
  /* ÂNCORA: tela sem botão nenhum deixaria toda asserção de mapa passar por
     igualdade entre dois objetos vazios. */
  expect(botoes.length, "a fotografia não pode sair vazia").toBeGreaterThan(0);

  const clicado = await s.clicar();
  const alvo = botoes.find((b) => b.no === clicado);
  /* ÂNCORA: seletor que achasse um botão fora da fotografia mediria um mapa que
     não contém o alvo — e o `toEqual` passaria falando de outros botões. */
  expect(alvo, "o botão clicado tem de estar na fotografia").toBeDefined();

  /* ÂNCORA UNIVERSAL DO MONTADOR: se o botão estava `disabled` (texto curto,
     nenhuma resposta, gravação não iniciada), o clique não alcança action
     nenhuma e TODO caso desta superfície mediria o nada — em verde. */
  await waitFor(() =>
    expect(
      r.chamadas,
      "o clique não alcançou a action — o montador deixou o botão inerte?",
    ).toContain(s.acao),
  );

  return { r, botoes, alvo: alvo! };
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
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("todo clique que escreve no PRONTUÁRIO responde ao médico", () => {
  for (const s of SUPERFICIES) {
    /* ═══════════ A ÂNCORA DO INSTRUMENTO, POR SUPERFÍCIE ═══════════ */

    /**
     * ☠️ SEM ESTE CASO, TODO O RESTO DO ARQUIVO PASSA POR VÁCUO.
     *
     * As asserções de "destravou" leem `aria-busy` ausente. Um instrumento
     * quebrado — nó errado, botão que nunca trava, mapa vazio — devolve
     * "destravado" SEMPRE e aprova o defeito inteiro. Este caso obriga o
     * instrumento a ver a trava LIGADA, e ligada **só no botão clicado**.
     */
    it(`ÂNCORA: ${s.nome} — com a chamada EM VOO, a trava liga no lugar certo e SÓ nele`, async () => {
      const { r, botoes, alvo } = await exercitar(s, { tipo: "em-voo" });

      await waitFor(() => expect(lerTravas(botoes)).toEqual(s.travasEmVoo(botoes, alvo)));

      /*
       * ☠️ ÂNCORA DA ÂNCORA. O mapa acima pode ser inteiramente
       * "SAIU DO DOCUMENTO" (é o caso da gravação, que troca a barra por
       * "Enviando" em vez de travar botão) — e aí ele não prova que o
       * instrumento viu trava NENHUMA. Esta linha obriga o documento VIVO a ter
       * pelo menos um botão anunciando que está ocupado.
       */
      expect(
        [...document.querySelectorAll('button[aria-busy="true"]')].length,
        "nenhum botão do documento anuncia trava — o instrumento não viu nada",
      ).toBeGreaterThan(0);

      /* Solta a chamada para o componente não terminar o caso em suspenso. */
      await act(async () => {
        r.liberar?.();
      });
    });

    /* ═══════════════════════ O CAMINHO FELIZ ═══════════════════════ */

    it(`🔴 ${s.nome} — no sucesso, ${s.decisaoNoSucesso}`, async () => {
      const { botoes, alvo } = await exercitar(s, { tipo: "sucesso" });
      await waitFor(() => expect(lerTravas(botoes)).toEqual(s.travasNoSucesso(botoes, alvo)));
    });

    /* ═══════════════════════ A RECUSA DA ACTION ═══════════════════════ */

    it(`${s.nome} — a recusa chega ao médico com o texto DELA`, async () => {
      const { r } = await exercitar(s, { tipo: "recusa", ...s.recusa });

      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      /* A frase é da action: ela tem contexto que a superfície não tem, e
         trocá-la por uma genérica é a perda de informação que a família combate. */
      expect(r.toasts.map((t) => t.texto).join(" | ")).toContain(s.recusa.error);
    });

    /* ═════════════════ 🔴 A REJEIÇÃO — O ACHADO DA B446 ═════════════════ */

    it(`🔴 ${s.nome} — a action REJEITANDO ainda deixa o médico com resposta`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });

      /* 1. O médico LÊ alguma coisa. É a propriedade inteira. */
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      /* 2. E o que ele lê é para ele. */
      const texto = r.toasts.map((t) => t.texto).join(" | ");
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

    it(`🔴 ${s.nome} — a rejeição DESTRAVA: dá para tentar de novo`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      /* A prova de que destravou é o SEGUNDO clique produzir resposta nova —
         atributo ARIA limpo com o `onClick` neutralizado seria trava por outro
         nome. */
      const devolta = await s.reencontrar();
      expect(document.body.contains(devolta), "o botão sumiu da tela").toBe(true);
      expect(devolta.getAttribute("aria-busy")).not.toBe("true");

      const antes = r.toasts.length;
      if (s.clicarDeNovo) await s.clicarDeNovo();
      else fireEvent.click(devolta);
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(antes));
    });

    it(`🔴 ${s.nome} — a janela sem resposta deixa RASTRO no alarme`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });

      /*
       * ☠️ A OUTRA METADE DO PREJUÍZO, E ELA NÃO APARECE NA TELA. Um toast
       * conserta o médico; ninguém conserta o produto se a janela some sem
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
       * o médico consegue DISTINGUIR "não recebemos resposta" de "o servidor
       * respondeu e recusou" — se as duas telas dissessem o mesmo, a instrução
       * de conferir (ou de repetir) se perderia.
       */
      const outros = new Set<string>();
      for (const desfecho of [
        { tipo: "sucesso" } as const,
        { tipo: "recusa", ...s.recusa } as const,
      ]) {
        const { r } = await exercitar(s, desfecho);
        for (const p of palavras(r.toasts.map((t) => t.texto).join(" "))) outros.add(p);
      }

      const { r } = await exercitar(s, { tipo: "rejeita" });
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      const daRejeicao = palavras(r.toasts.map((t) => t.texto).join(" "));

      /* ÂNCORAS: sem texto dos outros desfechos, TODA palavra seria excedente e
         o caso aprovaria qualquer coisa; sem texto na rejeição, o conjunto vazio
         reprovaria por outro motivo que não o que está sendo medido. */
      expect(outros.size, "os outros desfechos não disseram nada?").toBeGreaterThan(0);
      expect(daRejeicao.size, "a rejeição não disse nada?").toBeGreaterThan(0);
      expect([...daRejeicao].filter((p) => !outros.has(p))).not.toHaveLength(0);
    });
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A DECISÃO CONTRA O PADRÃO, MEDIDA PELA PROPRIEDADE E NÃO PELO ATRIBUTO
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("aprovar prontuário — a trava mantida COMPRA o segundo clique", () => {
  /**
   * ☠️ `aria-busy="true"` sozinho não guarda decisão nenhuma: um botão pode
   * anunciar trava e continuar chamando o handler. O que esta trava afirma é a
   * CONSEQUÊNCIA — depois do sucesso, o segundo clique **não alcança**
   * `approveSession` de novo.
   *
   * 🔴 Sem isto, o custo real é conhecido e medido: a segunda aprovação devolve
   * `"Transição inválida: APROVADO → APROVADO"` (`InvalidTransitionError`, porque
   * `DRAFT_STATE_TRANSITIONS.APROVADO === []`) e o call-site a joga na tela com
   * `toast.error(res.error)`. Jargão de máquina, na tela do ato que fecha o
   * prontuário.
   */
  it("🔴 depois do sucesso, o segundo clique NÃO chama a action de novo", async () => {
    const s = SUPERFICIES.find((x) => x.acao === "approveSession")!;
    const { r, botoes, alvo } = await exercitar(s, { tipo: "sucesso" });

    await waitFor(() => expect(r.chamadas.filter((c) => c === "approveSession")).toHaveLength(1));

    /*
     * ☠️ O GATILHO VEM DA FOTOGRAFIA, NÃO DE `getByRole`. Com a trava mantida, o
     * `Button` do DS troca o conteúdo por "Carregando…" — o NOME ACESSÍVEL muda,
     * e procurar por /aprovar prontuário/ não acha mais nada. Foi assim que este
     * caso reprovou na primeira rodada, e a lição é a mesma da chave indexada:
     * o rótulo de depois não identifica o botão de antes.
     */
    const gatilho = botoes.find((b) => /Aprovar prontuário$/.test(b.chave) && b !== alvo)!;
    /* ÂNCORA: se o gatilho tivesse saído do documento, o clique abaixo mediria
       um cadáver e o caso passaria por vácuo. */
    expect(document.body.contains(gatilho.no), "o gatilho saiu da tela").toBe(true);

    /*
     * ☠️ O GESTO TEM DE SER O INTEIRO, E ESTE CASO JÁ ERROU ISSO UMA VEZ.
     *
     * A primeira versão clicava só no gatilho e conferia a contagem — e **passou
     * sob a sabotagem que inverte a decisão**, porque o gatilho nunca aprova: ele
     * abre o diálogo, e quem aprova é o botão de dentro. O caso media a abertura
     * de um diálogo e chamava isso de "tentou de novo". É a classe de erro
     * dominante deste repositório (*asserção sobre o objeto errado*), na versão
     * que engana melhor: um caso verde que não pode reprovar pelo motivo que diz.
     */
    fireEvent.click(gatilho.no);
    await new Promise((resolver) => setTimeout(resolver, 50));

    const dialogo = screen.queryByRole("alertdialog");
    /* Com a trava mantida o `Button` neutraliza o `onClick`, então o diálogo nem
       abre — é o mecanismo, e vale nomeá-lo além de contar as chamadas. */
    expect(dialogo, "o diálogo reabriu: o gatilho travado ainda responde ao clique").toBeNull();
    if (dialogo) {
      fireEvent.click(within(dialogo).getByRole("button", { name: /aprovar prontuário/i }));
      await new Promise((resolver) => setTimeout(resolver, 50));
    }

    expect(
      r.chamadas.filter((c) => c === "approveSession"),
      "o segundo gesto aprovou de novo — a trava é pintura",
    ).toHaveLength(1);
  });
});
