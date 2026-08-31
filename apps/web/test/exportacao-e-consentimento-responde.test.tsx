// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ClinicExportStatus } from "@/lib/actions/clinical-export";

/**
 * A GRADE DA FAMÍLIA **EXPORTAÇÃO E CONSENTIMENTO** — *"nenhuma destas telas
 * AFIRMA que terminou quando a chamada não respondeu"*. **B446**, fatia 2.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A PROPRIEDADE — E ELA É DIFERENTE DA DA FATIA 1
 *
 * A fatia 1 (assinatura) media *o médico lê alguma coisa?* e *o botão destrava?*.
 * Aqui há um terceiro estado, e ele é pior que os dois: **o sinal positivo
 * falso**. Nos quatro call-sites desta fatia a tela, ao não receber resposta,
 * **volta a um estado indistinguível do sucesso**:
 *
 *   • `export-record-button` tem `finally` e não tem `catch` — o spinner para, o
 *     `aria-live` volta a vazio, e nada distingue isso de *pronto*;
 *   • `clinic-export-card` idem nos dois botões;
 *   • ☠️ `whatsapp-consent-toggle` faz **optimistic update** e reverte SÓ no ramo
 *     `!res.ok`. Na REJEIÇÃO a reversão não roda: o checkbox fica marcado, o
 *     médico lê *"Recebe lembretes por WhatsApp"* — e **o consentimento não foi
 *     gravado**. O sweeper que dispara os lembretes lê o BANCO, não a tela.
 *
 * 🔴 Por isso a propriedade central deste arquivo não é sobre toast nem sobre
 * `aria-busy`: é **`concluiu(...) === false` na rejeição**, onde `concluiu` é o
 * sinal que ESTA superfície emite quando de fato termina — o download que
 * começa, a frase que anuncia o início, o checkbox que fica marcado.
 *
 * ⛔ E ela é medida contra a metade oposta: no SUCESSO, `concluiu` tem de dar
 * **true**. Sem esse par, um instrumento cego devolveria "não concluiu" sempre e
 * aprovaria o defeito inteiro por vácuo — que é o modo de falhar dominante deste
 * repositório.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DOMÍNIO É UMA GRADE, E O MODO DE FALHAR É A CRUZ (B442, achado Q35)
 *
 *   superfícies: exportar registro do paciente/`exportPatientRecord` ·
 *                exportar acervo da clínica/`requestClinicExport` ·
 *                baixar o pacote da clínica/`getClinicExportUrl` ·
 *                consentimento MARCANDO / `setWhatsAppContactConsent` ·
 *                consentimento DESMARCANDO / `setWhatsAppContactConsent`
 *   desfechos  : chamada EM VOO (a âncora) · resolve · resolve `{ ok:false }` ·
 *                **REJEITA**
 *
 * ⚠️ **Por que o consentimento tem DUAS linhas para um call-site só.** As duas
 * direções do mesmo `onCheckedChange` têm consequências opostas, e a segunda é a
 * pior das duas: o paciente pediu para parar, o médico DESMARCA, a chamada não
 * responde e o checkbox fica desmarcado — o médico lê *"não recebe mais"* e o
 * sweeper **continua enviando**, porque a revogação não chegou ao banco. Uma
 * linha só mediria metade da propriedade.
 *
 * ⚠️ **A cruz é real no `clinic-export-card`**: ele desenha DOIS botões
 * (*Baixar* e *Gerar novamente*), cada um com sua action. Clicar num e travar o
 * outro é o mesmo defeito com outro endereço — por isso o mapa de travas é
 * COMPLETO e comparado com `toEqual`, e o que se espera dos não-alvos é o estado
 * de REPOUSO deles, fotografado antes do clique (e não um "sem trava" fixo: o
 * repouso de cada botão desta família é diferente).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A CLASSE DA FRASE — E O ACHADO DE QUE AQUI NÃO HÁ NENHUMA DE ESCRITA
 *
 * A regra que fechou a fatia 1: *a classe se decide pela CONSEQUÊNCIA DE
 * REPETIR, não pelo verbo*. Aplicada uma a uma, as cinco linhas desta grade dão
 * a MESMA resposta — `FraseSemGesto`, a classe de leitura, que pode afirmar que
 * não houve resposta e **deve** mandar tentar de novo:
 *
 *   • `exportPatientRecord` — repetir remonta um zip transitório com `expiresAt`
 *     e expurgo próprio; não há artefato clínico novo, e não existe NADA nesta
 *     tela para conferir (ela não lista exportações);
 *   • `requestClinicExport` — a action é **idempotente por desenho**: job em
 *     andamento devolve o mesmo id (`reservation.outcome === "existing"`), e
 *     acima disso há teto durável de 1/24h. Repetir não pode criar um segundo
 *     pacote;
 *   • `getClinicExportUrl` — leitura pura;
 *   • consentimento (as duas direções) — a action só cria se não houver linha
 *     ATIVA e só revoga se houver; repetir converge para o valor pedido.
 *
 * ☠️ Consequência para ESTE arquivo: ele **não tem superfície `FraseComGesto`**,
 * então o contador de `refresh` nunca é visto CONTANDO aqui. Isso é um furo
 * declarado, não um esquecimento — quem vê o contador subir é
 * `assinatura-superficie-responde.test.tsx`, que usa o mesmo dublê de
 * `next/navigation`. O que se afirma aqui (`refreshes === 0`) continua tendo
 * mordida: é o que reprova um conserto futuro que trocasse a classe da frase por
 * uma de escrita e mandasse *"confira nesta tela"* onde não há o que conferir.
 *
 * ⚠️ **Não casa COPY.** A régua do texto é de EXCEDENTE, como na fatia 1: a
 * rejeição tem de dizer algo que nenhum outro desfecho diz. Quem cobra a GRAFIA
 * das duas classes é `chamar-action-sempre-responde.test.tsx`, varrendo as duas
 * listas em tempo de execução.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ FUROS DECLARADOS (o `AGENTS.md` exige de toda trava por varredura)
 *
 *  1. **O META casa a DECLARAÇÃO DE IMPORT** de `@/lib/actions/clinical-export`
 *     e `@/lib/actions/whatsapp-consent`, e afirma sobre ARQUIVOS. Superfície que
 *     alcançasse as actions por reexport com outro nome, ou por `import()` com
 *     string montada, não seria vista.
 *  2. ✅ **RESOLVIDO — `getClinicExportStatus` agora está na grade.** Ele é
 *     chamado em três pontos do `clinic-export-card` (o polling do `useEffect`, o
 *     fim de `request()` e o ramo de recusa de `download()`) e nenhum tinha
 *     `catch`. Os três são medidos no SEGUNDO bloco deste arquivo, *"a queda de
 *     getClinicExportStatus não derruba o card nem fala pelo médico"*.
 *     ⛔ O que continua em aberto é OUTRA coisa, e menor: aquele bloco mede os
 *     três, mas **não prova que são três** — não há META de inventário para ele.
 *     Esse inventário é o **quarto META**, de outra fatia. Registrado aqui para
 *     que o arquivo não se anuncie mais completo do que é.
 *  3. ⚠️ **A rejeição SOLTA é sintoma, e não é medida aqui** — mesma posição da
 *     fatia 1. Vale registrar como ela se manifesta, porque ela confunde a
 *     leitura do vermelho: nas três superfícies de `startTransition` a rejeição
 *     não para no componente, sai pela cadeia de promessas do React e chega ao
 *     runner como *unhandled rejection*. **Medido**: com o código defeituoso
 *     esses casos morrem com o erro cru ANTES da primeira asserção — vermelho que
 *     diz *"explodiu"*, não *"a propriedade é falsa"*. Para LER a propriedade sob
 *     o código defeituoso é preciso rodar uma vez com
 *     `--dangerouslyIgnoreUnhandledErrors`; foi assim que o `aria-checked`
 *     preso em `"true"` foi visto, e não por dedução.
 *     ⚠️ **CORREÇÃO PARCIAL, medida depois**: jsdom não emite
 *     `unhandledrejection` e `reportError`/`onUncaughtError` da raiz não estão
 *     neste caminho — as duas tentativas produziram um array que nunca enchia,
 *     isto é, uma trava vazia se dizendo verde. **A terceira porta funciona**: a
 *     promessa SOLTA é uma promessa do Node, e `process.on("unhandledRejection")`
 *     a vê. É o que o `vigiarEscapes()` do segundo bloco usa, e é o que troca
 *     *"o caso morreu com o erro cru"* por *"o caso diz que uma rejeição
 *     escapou"*. ⛔ Isso vale só para a promessa solta: a rejeição de dentro de
 *     `startTransition` continua indo pelo caminho de erro do React e continua
 *     matando o caso — por isso as cinco superfícies acima seguem exigindo
 *     `--dangerouslyIgnoreUnhandledErrors` para serem LIDAS sob código
 *     defeituoso. Com o conserto no lugar nenhum erro escapa por porta nenhuma.
 *  4. **jsdom não decide o que é do navegador** (regra permanente). O que se
 *     afirma é o que ele representa com honestidade: que um texto novo apareceu
 *     para o médico, que um atributo ARIA está no nó **que ainda está no
 *     documento**, que um `<a>` de download foi acionado e que ninguém foi
 *     mandado para outra URL. Foco, pintura e o comportamento real do
 *     `Content-Disposition` ficam de fora.
 *
 * ⚠️ **Sem tag `@spec:`**: a SPEC não tem acceptance criterion para esta janela,
 * e tag apontando para criterion de outro assunto é cobertura falsa (B424).
 */

/* ═══════════════════════════ A BANCADA ═══════════════════════════ */

/** O que a action alvo faz nesta rodada. */
type Desfecho =
  | { tipo: "em-voo" }
  | { tipo: "sucesso" }
  | { tipo: "recusa"; error: string }
  | { tipo: "rejeita" };

/** As quatro actions que um clique desta família alcança. */
type NomeDeAcao =
  | "exportPatientRecord"
  | "requestClinicExport"
  | "getClinicExportUrl"
  | "setWhatsAppContactConsent";

/** A URL presigned que o storage devolveria — o destino do caminho feliz. */
const URL_DO_PACOTE = "https://bucket.exemplo/exports/acervo.zip?assinado=1";

/**
 * O status que a tela do acervo já tem em mãos ao montar.
 *
 * ⚠️ `PRONTA` de propósito, e é o que deixa UMA montagem cobrir as DUAS
 * superfícies do card: com o pacote pronto o *Baixar* existe e o *Gerar
 * novamente* não nasce desabilitado (`pending || running` é falso). É também o
 * estado em que o polling do `useEffect` fica parado, então nenhum timer
 * atravessa a medição.
 */
const STATUS_PRONTA: ClinicExportStatus = {
  id: "job_1",
  status: "PRONTA",
  done: 12,
  total: 12,
  fileName: "acervo-clinico.zip",
  createdAt: "2026-08-28T12:00:00.000Z",
  expiresAt: "2026-08-29T12:00:00.000Z",
};

/**
 * O estado em que o card ESTÁ POLLING — e ele existe só para a fatia 3.
 *
 * `PROCESSANDO` é a única família de estado em que o `useEffect` liga o
 * `setInterval`. Montar aqui é o que torna o polling exercitável; as cinco
 * superfícies da fatia 2 continuam montando em `PRONTA`, onde não há timer
 * nenhum atravessando a medição delas.
 */
const STATUS_PROCESSANDO: ClinicExportStatus = {
  id: "job_2",
  status: "PROCESSANDO",
  done: 3,
  total: 12,
  fileName: null,
  createdAt: "2026-08-28T12:00:00.000Z",
  expiresAt: null,
};

/**
 * O controle da LEITURA DE STATUS — a chamada que a fatia 2 declarou e não mediu.
 *
 * ⚠️ Ele é MUTÁVEL no meio da medição de propósito: "a rede voltou" não se
 * escreve com dois dublês, se escreve trocando o que a próxima leitura faz. É
 * assim que a cura sozinha (sem recarregar a página) vira uma asserção em vez
 * de uma promessa de docblock.
 */
interface ControleDeStatus {
  /** Quantas vezes a tela perguntou o status ao servidor. */
  leituras: number;
  /** O que a PRÓXIMA leitura faz. Lançar aqui é a leitura REJEITANDO. */
  responder: () => ClinicExportStatus | null;
}

/** O padrão: sempre responde, sempre o mesmo — o comportamento da fatia 2. */
function controleDeStatus(): ControleDeStatus {
  return { leituras: 0, responder: () => ({ ...STATUS_PRONTA }) };
}

interface Registro {
  /** O que o médico leu por toast, com o canal. */
  toasts: { canal: string; texto: string }[];
  /** Para onde o médico foi mandado (`location.href` e `router.push`). */
  navegacoes: string[];
  /** Quantas vezes a tela foi recarregada. */
  refreshes: number;
  /** Quais `<a download>` foram acionados — o sinal de que o arquivo saiu. */
  downloads: string[];
  /** Quais actions o clique alcançou — a âncora de que ele fez algo. */
  chamadas: NomeDeAcao[];
  /** A leitura de status: quantas foram, e o que a próxima faz. */
  status: ControleDeStatus;
  /** Solta a chamada que ficou EM VOO. */
  liberar?: () => void;
}

/**
 * Instala os dublês e devolve o registro do que o médico percebeu.
 *
 * `vi.resetModules()` antes de cada montagem: sem ele o segundo caso importa o
 * componente já ligado aos dublês do primeiro e mede o NADA.
 *
 * ⚠️ Só a action ALVO recebe o desfecho; as outras resolvem em sucesso — é o que
 * deixa medir as DUAS superfícies do `clinic-export-card` separadamente.
 *
 * ⚠️ `getClinicExportStatus` **por padrão** sempre resolve, e sempre com o MESMO
 * status — é o que as cinco superfícies da fatia 2 exigem: deixá-lo variar
 * moveria o card por baixo da medição delas, e botão que some vira "SAIU DO
 * DOCUMENTO" no mapa, fazendo a leitura falar de outra coisa. A fatia 3 passa um
 * `ControleDeStatus` próprio; quem não passa continua no comportamento antigo,
 * byte a byte.
 */
async function bancada(
  alvo: NomeDeAcao,
  desfecho: Desfecho,
  status: ControleDeStatus = controleDeStatus(),
): Promise<Registro> {
  cleanup();
  vi.resetModules();

  const registro: Registro = {
    toasts: [],
    navegacoes: [],
    refreshes: 0,
    downloads: [],
    chamadas: [],
    status,
  };

  const sucessoDe = (nome: NomeDeAcao): unknown => {
    switch (nome) {
      case "exportPatientRecord":
        return { ok: true, data: { url: URL_DO_PACOTE, fileName: "registro-paciente.zip" } };
      case "requestClinicExport":
        return { ok: true, data: { jobId: "job_1" } };
      case "getClinicExportUrl":
        return { ok: true, data: { url: URL_DO_PACOTE, fileName: "acervo-clinico.zip" } };
      case "setWhatsAppContactConsent":
        return { ok: true };
    }
  };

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
        throw new Error("TypeError: Failed to fetch — POST /exportacoes (server action)");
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
      push: (url: string) => registro.navegacoes.push(url),
      replace: (url: string) => registro.navegacoes.push(url),
    }),
    usePathname: () => "/pacientes/pac_1",
    useSearchParams: () => new URLSearchParams(),
  }));

  vi.doMock("@/lib/actions/clinical-export", () => ({
    exportPatientRecord: dubla("exportPatientRecord"),
    requestClinicExport: dubla("requestClinicExport"),
    getClinicExportUrl: dubla("getClinicExportUrl"),
    getClinicExportStatus: async () => {
      status.leituras += 1;
      return status.responder();
    },
  }));

  vi.doMock("@/lib/actions/whatsapp-consent", () => ({
    setWhatsAppContactConsent: dubla("setWhatsAppContactConsent"),
  }));

  /*
   * O download real acontece por `<a download>` sintético + `.click()`. jsdom
   * responderia a isso com "Not implemented: navigation" e nada observável — o
   * espião troca a navegação por um registro, e é ELE que torna "terminou"
   * mensurável nas duas superfícies de arquivo.
   */
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    registro.downloads.push(this.href);
  });

  /* Nenhuma das quatro superfícies navega hoje; o stub existe para que um
     conserto que passasse a navegar seja VISTO, e não silenciado. */
  vi.stubGlobal("location", {
    get href() {
      return "";
    },
    set href(url: string) {
      registro.navegacoes.push(url);
    },
  });

  return registro;
}

/* ═══════════ O INSTRUMENTO DO ESTADO, E AS ÂNCORAS DELE ═══════════ */

interface Controle {
  /** Índice + rótulo LIDO NA MONTAGEM. Ver o porquê do índice abaixo. */
  chave: string;
  no: HTMLElement;
  /** A trava no REPOUSO — o que se espera dos não-alvos depois do clique. */
  travaEmRepouso: string;
  /** A marcação no REPOUSO — a referência da reversão do optimistic update. */
  marcaEmRepouso: string;
}

/**
 * Fotografa TODO `<button>` do documento, ANTES do clique.
 *
 * ⚠️ O checkbox do Radix **é um `<button>`** (`role="checkbox"`), então esta
 * varredura o alcança sem seletor especial — e é o que deixa o consentimento e
 * as exportações compartilharem um instrumento só.
 *
 * ⚠️ **O rótulo é lido na montagem, e a chave carrega o índice**, pelos dois
 * motivos medidos na fatia 1: o `Button` do DS troca o conteúdo por
 * *"Carregando…"* quando trava (o nome de depois não identifica o botão de
 * antes), e telas desta família desenham botões de rótulo parecido.
 */
function fotografar(): Controle[] {
  return [...document.querySelectorAll("button")].map((no, i) => {
    const el = no as HTMLElement;
    return {
      chave: `#${i} ${(el.textContent ?? "").replace(/\s+/g, " ").trim() || "(sem rótulo)"}`,
      no: el,
      travaEmRepouso: travaDe(el),
      marcaEmRepouso: marcaDe(el),
    };
  });
}

/**
 * A trava de UM controle, normalizada — e ela é a PROPRIEDADE, não a forma.
 *
 * As três formas contam como travado porque as três impedem o segundo clique, e
 * esta família usa TODAS: `loading` do DS (`aria-busy` + `aria-disabled`, com o
 * `onClick` neutralizado — Épico 25), `disabled` de verdade no card do acervo, e
 * `disabled` no checkbox do consentimento. Casar uma só amarraria a trava à
 * forma do conserto de hoje.
 */
function travaDe(el: HTMLElement): string {
  const travado =
    el.getAttribute("aria-busy") === "true" ||
    el.getAttribute("aria-disabled") === "true" ||
    el.hasAttribute("disabled");
  return travado ? "travado" : "livre";
}

/** A marcação de UM controle. `n/a` para o que não é caixa de marcar. */
function marcaDe(el: HTMLElement): string {
  return el.getAttribute("aria-checked") ?? "n/a";
}

/**
 * Lê a trava de cada controle fotografado.
 *
 * ☠️ **`document.body.contains` ANTES de ler o atributo.** Nó que o React já
 * derrubou mantém `aria-busy="true"` para sempre, e ler dele produz o veredito
 * *"o botão fica preso"* sobre um botão que não existe mais — é a classe de erro
 * dominante deste repositório (*asserção sobre o objeto errado*), e um agente
 * desta sessão chegou a um passo de reportá-la medindo um cadáver.
 */
function lerTravas(controles: Controle[]): Record<string, string> {
  const estado: Record<string, string> = {};
  for (const c of controles) {
    estado[c.chave] = document.body.contains(c.no) ? travaDe(c.no) : "SAIU DO DOCUMENTO";
  }
  return estado;
}

/** Idem para a marcação — o estado visível que o consentimento promete. */
function lerMarcas(controles: Controle[]): Record<string, string> {
  const estado: Record<string, string> = {};
  for (const c of controles) {
    estado[c.chave] = document.body.contains(c.no) ? marcaDe(c.no) : "SAIU DO DOCUMENTO";
  }
  return estado;
}

/** O mapa esperado: o alvo em `valorDoAlvo`, todo o resto **no repouso dele**. */
function travasEsperadas(controles: Controle[], alvo: Controle, valorDoAlvo: string) {
  const mapa: Record<string, string> = {};
  for (const c of controles) mapa[c.chave] = c === alvo ? valorDoAlvo : c.travaEmRepouso;
  return mapa;
}

/** Idem para marcação. Na reversão, o esperado do alvo é o repouso DELE. */
function marcasEsperadas(controles: Controle[], alvo: Controle, valorDoAlvo: string) {
  const mapa: Record<string, string> = {};
  for (const c of controles) mapa[c.chave] = c === alvo ? valorDoAlvo : c.marcaEmRepouso;
  return mapa;
}

/** As palavras "de conteúdo" de um texto — a moeda da régua de excedente. */
function palavras(texto: string): Set<string> {
  return new Set(
    texto
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 3),
  );
}

/** Tudo que está escrito na tela, agora. */
function textoDaTela(): string {
  return (document.body.textContent ?? "").replace(/\s+/g, " ").trim();
}

/* ═══════════════════════════ AS SUPERFÍCIES ═══════════════════════════ */

/** O que o médico percebeu numa rodada, junto: toasts + tela + downloads. */
interface Percebido {
  r: Registro;
  /** O texto da tela ANTES do clique. */
  textoAntes: string;
  /**
   * O texto da tela COM A CHAMADA EM VOO — e ele não é curiosidade.
   *
   * ☠️ Descoberto por SABOTAGEM: removendo o helper do `export-record-button`, o
   * botão fica preso e o `Button` do DS mantém *"Carregando…"* na tela para
   * sempre. Sem descontar esse texto, `respostaNova` via palavra nova e dava o
   * caso por VERDE — isto é, **spinner congelado passava por resposta ao
   * médico**. Um spinner que não termina é a ausência de resposta, congelada.
   *
   * Resposta é o que não estava na tela em repouso **nem** na tela trabalhando.
   */
  textoEmVoo: string;
  /** O texto da tela DEPOIS do desfecho. */
  textoDepois: string;
  /** A marcação do controle clicado, depois do desfecho. */
  marcaDoAlvo: string;
}

interface Superficie {
  nome: string;
  /** O que o caso META cruza com o fonte. Não é decoração. */
  arquivo: string;
  /** A action que ESTE clique exerce; as outras resolvem em sucesso. */
  acao: NomeDeAcao;
  /** O que o médico lê quando a action RECUSA — a frase é dela, não nossa. */
  recusa: { error: string };
  /**
   * 🔴 O SINAL DE QUE TERMINOU, por superfície.
   *
   * É o coração deste arquivo: no sucesso ele tem de dar `true` (senão o
   * instrumento está cego e tudo passa por vácuo) e na rejeição, `false` — é aí
   * que mora o defeito da fatia 2.
   */
  concluiu(p: Percebido): boolean;
  montar(): Promise<void>;
  /** Dá o clique e devolve o controle clicado — o alvo dos mapas. */
  clicar(): Promise<HTMLElement>;
}

async function montarBotaoDeRegistro() {
  const { ExportRecordButton } = await import("@/components/pacientes/export-record-button");
  render(<ExportRecordButton patientId="pac_1" />);
}

async function montarCardDoAcervo(inicial: ClinicExportStatus = STATUS_PRONTA) {
  const { ClinicExportCard } = await import("@/components/ajustes/clinic-export-card");
  render(<ClinicExportCard initial={{ ...inicial }} />);
}

async function montarConsentimento(inicial: boolean) {
  const { WhatsAppConsentToggle } = await import(
    "@/components/pacientes/whatsapp-consent-toggle"
  );
  render(<WhatsAppConsentToggle patientId="pac_1" initialAllowed={inicial} hasPhone />);
}

const SUPERFICIES: Superficie[] = [
  {
    nome: "exportar registro do paciente — exportPatientRecord",
    arquivo: "components/pacientes/export-record-button.tsx",
    acao: "exportPatientRecord",
    recusa: { error: "Você atingiu o limite de exportações desta hora." },
    /* A conclusão desta tela tem duas caras e as duas contam: o arquivo saiu, e
       a tela anuncia que saiu. Qualquer uma na rejeição já é sinal falso. */
    concluiu: (p) => p.r.downloads.length > 0 || /download começou/i.test(textoPercebido(p)),
    montar: montarBotaoDeRegistro,
    async clicar() {
      const botao = screen.getByRole("button", { name: /exportar registro/i });
      fireEvent.click(botao);
      return botao;
    },
  },
  {
    nome: "exportar acervo da clínica — requestClinicExport",
    arquivo: "components/ajustes/clinic-export-card.tsx",
    acao: "requestClinicExport",
    recusa: { error: "Você já pediu uma exportação do acervo nas últimas 24 horas." },
    concluiu: (p) => /exporta[çc][ãa]o iniciada/i.test(textoPercebido(p)),
    montar: montarCardDoAcervo,
    async clicar() {
      const botao = screen.getByRole("button", { name: /gerar novamente/i });
      fireEvent.click(botao);
      return botao;
    },
  },
  {
    nome: "baixar o pacote da clínica — getClinicExportUrl",
    arquivo: "components/ajustes/clinic-export-card.tsx",
    acao: "getClinicExportUrl",
    recusa: { error: "Este pacote expirou. Peça uma nova exportação." },
    concluiu: (p) => p.r.downloads.length > 0,
    montar: montarCardDoAcervo,
    async clicar() {
      const botao = screen.getByRole("button", { name: /baixar/i });
      fireEvent.click(botao);
      return botao;
    },
  },
  {
    nome: "consentimento de WhatsApp MARCANDO — setWhatsAppContactConsent",
    arquivo: "components/pacientes/whatsapp-consent-toggle.tsx",
    acao: "setWhatsAppContactConsent",
    recusa: { error: "Você não tem permissão para alterar o paciente." },
    /*
     * ☠️ Aqui a conclusão NÃO é texto nenhum: é o próprio checkbox. Marcado quer
     * dizer, para quem lê a tela, *"o paciente recebe lembretes"* — e quem
     * decide se o lembrete sai é o banco.
     */
    concluiu: (p) => p.marcaDoAlvo === "true",
    montar: () => montarConsentimento(false),
    async clicar() {
      const caixa = screen.getByRole("checkbox", { name: /recebe lembretes por whatsapp/i });
      fireEvent.click(caixa);
      return caixa;
    },
  },
  {
    nome: "consentimento de WhatsApp DESMARCANDO — setWhatsAppContactConsent",
    arquivo: "components/pacientes/whatsapp-consent-toggle.tsx",
    acao: "setWhatsAppContactConsent",
    recusa: { error: "Você não tem permissão para alterar o paciente." },
    /* A metade oposta: desmarcado diz *"não recebe mais"*, e é a frase que o
       paciente que pediu para parar está contando que seja verdade. */
    concluiu: (p) => p.marcaDoAlvo === "false",
    montar: () => montarConsentimento(true),
    async clicar() {
      const caixa = screen.getByRole("checkbox", { name: /recebe lembretes por whatsapp/i });
      fireEvent.click(caixa);
      return caixa;
    },
  },
];

/** Tudo que o médico teve diante dos olhos: os toasts mais a tela. */
function textoPercebido(p: Percebido): string {
  return `${p.r.toasts.map((t) => t.texto).join(" | ")} || ${p.textoDepois}`;
}

/**
 * O que APARECEU para o médico depois do clique — em QUALQUER canal.
 *
 * ⚠️ Deliberadamente agnóstico de canal: toast, `<p>` inline de erro e região
 * `aria-live` contam igual. Afirmar "saiu um toast" amarraria a trava à forma do
 * conserto, e o `whatsapp-consent-toggle` responde à recusa por texto inline até
 * hoje — medir só toast diria que ele é mudo quando ele não é.
 */
function respostaNova(p: Percebido): string[] {
  const jaVistas = new Set([...palavras(p.textoAntes), ...palavras(p.textoEmVoo)]);
  const novas = [...palavras(p.textoDepois)].filter((w) => !jaVistas.has(w));
  return [...p.r.toasts.map((t) => t.texto), ...novas];
}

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
 * Roda uma célula da grade: monta, fotografa, clica, espera assentar.
 *
 * ⚠️ A fotografia é tirada ENTRE montar e clicar — a única janela em que os
 * rótulos e as travas ainda são os de repouso.
 */
async function exercitar(s: Superficie, desfecho: Desfecho) {
  const r = await bancada(s.acao, desfecho);
  await s.montar();

  const textoAntes = textoDaTela();
  const controles = fotografar();
  /* ÂNCORA: tela sem controle nenhum deixaria toda asserção de mapa passar por
     igualdade entre dois objetos vazios. */
  expect(controles.length, "a fotografia não pode sair vazia").toBeGreaterThan(0);

  const clicado = await s.clicar();
  /* Lido AQUI, com a chamada ainda em voo: é o texto de "trabalhando", e ele não
     conta como resposta. Ver `Percebido.textoEmVoo`. */
  const textoEmVoo = textoDaTela();
  const alvo = controles.find((c) => c.no === clicado);
  /* ÂNCORA: seletor que achasse um controle fora da fotografia mediria um mapa
     que não contém o alvo — e o `toEqual` passaria falando de outros botões. */
  expect(alvo, "o controle clicado tem de estar na fotografia").toBeDefined();

  const percebido = (): Percebido => ({
    r,
    textoAntes,
    textoEmVoo,
    textoDepois: textoDaTela(),
    marcaDoAlvo: document.body.contains(clicado) ? marcaDe(clicado) : "SAIU DO DOCUMENTO",
  });

  return { r, controles, alvo: alvo!, percebido };
}

/**
 * ☠️ ESPERA O CICLO ASSENTAR — E ELE É O CONSERTO DE UM VEREDITO FALSO MEU.
 *
 * A primeira versão deste arquivo media com `waitFor(resposta > 0)`. Isso deu
 * VERDE no `export-record-button` sobre o código DEFEITUOSO, e o motivo é a
 * armadilha da casa: o `Button` do DS injeta *"Carregando…"* enquanto trava, e o
 * `waitFor` fecha no PRIMEIRO instante em que existe texto novo — o do spinner.
 * O instrumento aprovava a janela de silêncio porque olhava enquanto ela ainda
 * não tinha começado.
 *
 * ⛔ A propriedade nunca foi *"em algum momento apareceu algo"*: é **o que sobra
 * na tela quando tudo terminou**. Por isso aqui não há `waitFor` — há uma espera
 * fixa dentro de `act`, e a leitura acontece UMA vez, depois. Estado transitório
 * de spinner não é resposta ao médico.
 */
async function assentar(): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 60));
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  /* A fatia 3 mede um `setInterval`, e relógio falso que vaza para o caso
     seguinte faria o `assentar()` real dele esperar para sempre. `restoreAllMocks`
     NÃO desfaz relógio. Para as cinco superfícies da fatia 2 isto é no-op. */
  vi.useRealTimers();
});

describe("nenhuma tela de exportação ou consentimento AFIRMA que terminou sem resposta", () => {
  /**
   * ☠️ META — É ELE QUE IMPEDE ESTE ARQUIVO DE VIRAR UMA CRUZ.
   *
   * A tabela acima é minha; o conjunto de superfícies é do CÓDIGO. Uma segunda
   * tela que exporte — ou que registre consentimento — nasce vermelha até entrar
   * na tabela.
   *
   * ⚠️ O filtro é `"use client"`, e é PRINCIPIADO, não conveniente: só um
   * componente de cliente liga um gesto a uma action. `ajustes/cobranca/page.tsx`
   * importa `getClinicExportStatus` e é servidor — não tem clique para deixar sem
   * resposta.
   *
   * ⛔ Este META afirma sobre ARQUIVOS, não sobre call-sites: ele NÃO diz que
   * todo call-site dentro dos arquivos cobertos está na grade, e de fato um não
   * está (`getClinicExportStatus`, furo declarado nº 2). Inventário parcial que se
   * anuncia completo é pior que inventário nenhum.
   */
  it("META: a tabela cobre TODA superfície CLIENTE que importa as actions desta família", () => {
    const raiz = resolve(__dirname, "..");
    /* Casa a DECLARAÇÃO DE IMPORT, e não o nome solto: menção em comentário não
       é call-site. */
    const importa =
      /import\s*(?:type\s*)?\{[^}]*\}\s*from\s*"@\/lib\/actions\/(?:clinical-export|whatsapp-consent)"/;

    const varrer = (dir: string, achados: { arquivo: string; fonte: string }[] = []) => {
      for (const entrada of readdirSync(dir, { withFileTypes: true })) {
        const caminho = join(dir, entrada.name);
        if (entrada.isDirectory()) {
          if (["node_modules", ".next", "test", ".turbo"].includes(entrada.name)) continue;
          varrer(caminho, achados);
        } else if (/\.tsx?$/.test(entrada.name) && !/\.test\.tsx?$/.test(entrada.name)) {
          const fonte = readFileSync(caminho, "utf8");
          if (importa.test(fonte)) {
            achados.push({ arquivo: relative(raiz, caminho).replace(/\\/g, "/"), fonte });
          }
        }
      }
      return achados;
    };

    const todos = varrer(raiz);
    const superficies = new Set(
      todos.filter((a) => /^["']use client["']/.test(a.fonte.trimStart())).map((a) => a.arquivo),
    );
    const naTabela = new Set(SUPERFICIES.map((s) => s.arquivo));

    /* ÂNCORAS: varredura vazia passaria por VÁCUO nos dois sentidos — e o filtro
       de cliente é um segundo lugar onde o conjunto pode zerar em silêncio. */
    expect(todos.length, "ninguém importa as actions? a varredura quebrou").toBeGreaterThan(0);
    expect(superficies.size, "nenhuma superfície cliente? o filtro quebrou").toBeGreaterThan(0);
    expect([...superficies].sort()).toEqual([...naTabela].sort());
  });

  for (const s of SUPERFICIES) {
    /* ═══════════ A ÂNCORA DO INSTRUMENTO, POR SUPERFÍCIE ═══════════ */

    /**
     * ☠️ SEM ESTE CASO, TODO O RESTO DO ARQUIVO PASSA POR VÁCUO.
     *
     * As asserções de "destravou" leem a ausência de trava. Um instrumento
     * quebrado — nó errado, controle que nunca trava, mapa vazio — devolve
     * "livre" SEMPRE e aprova o defeito inteiro. Este caso obriga o instrumento a
     * ver a trava LIGADA, e ligada **só no controle clicado**.
     */
    it(`ÂNCORA: ${s.nome} — com a chamada EM VOO, a trava liga no controle certo e SÓ nele`, async () => {
      const { r, controles, alvo } = await exercitar(s, { tipo: "em-voo" });

      await waitFor(() => expect(r.chamadas).toContain(s.acao));
      await waitFor(() =>
        expect(lerTravas(controles)).toEqual(travasEsperadas(controles, alvo, "travado")),
      );

      /* Solta a chamada para o componente não terminar o caso em suspenso. */
      await act(async () => {
        r.liberar?.();
      });
    });

    /* ═══════════════════════ O CAMINHO FELIZ ═══════════════════════ */

    /**
     * 🔴 A METADE OPOSTA DA PROPRIEDADE CENTRAL, e ela não é decoração.
     *
     * `concluiu` só vale como reprovação na rejeição se for capaz de dar `true`
     * em algum lugar. Este caso é onde ele é visto ACESO.
     */
    it(`ÂNCORA: ${s.nome} — no sucesso a tela AFIRMA que terminou, e a trava cai`, async () => {
      const { r, controles, alvo, percebido } = await exercitar(s, { tipo: "sucesso" });
      await assentar();

      expect(r.chamadas).toContain(s.acao);
      expect(s.concluiu(percebido()), "o sinal de conclusão").toBe(true);
      expect(r.navegacoes).toHaveLength(0);
      expect(lerTravas(controles)).toEqual(travasEsperadas(controles, alvo, "livre"));
    });

    /* ═══════════════════════ A RECUSA DA ACTION ═══════════════════════ */

    it(`${s.nome} — a recusa chega ao médico com o texto DELA, e nada afirma conclusão`, async () => {
      const { r, controles, alvo, percebido } = await exercitar(s, {
        tipo: "recusa",
        ...s.recusa,
      });

      await assentar();

      /* A frase é da action: ela tem contexto que a superfície não tem, e
         trocá-la por uma genérica é a perda de informação que a família combate. */
      expect(textoPercebido(percebido())).toContain(s.recusa.error);
      /* ÂNCORA do canal: prova que `respostaNova` enxerga inline E toast. */
      expect(respostaNova(percebido()).length, "o médico não percebeu nada?").toBeGreaterThan(0);
      expect(s.concluiu(percebido()), "recusa não pode parecer conclusão").toBe(false);
      expect(r.navegacoes).toHaveLength(0);
      expect(lerTravas(controles)).toEqual(travasEsperadas(controles, alvo, "livre"));
    });

    /* ═════════════ 🔴 A REJEIÇÃO — O ACHADO DA FATIA 2 ═════════════ */

    it(`🔴 ${s.nome} — a action REJEITANDO NÃO pode deixar a tela afirmando que terminou`, async () => {
      const { percebido } = await exercitar(s, { tipo: "rejeita" });

      /*
       * ☠️ A PROPRIEDADE CENTRAL. Um sinal de conclusão que chegasse atrasado
       * seria a mesma mentira, só que depois — por isso a leitura é a assentada.
       */
      await assentar();
      expect(s.concluiu(percebido()), "a tela afirmou que terminou sem ter resposta").toBe(
        false,
      );
    });

    it(`🔴 ${s.nome} — a action REJEITANDO ainda deixa o médico com resposta`, async () => {
      const { r, percebido } = await exercitar(s, { tipo: "rejeita" });
      await assentar();

      /*
       * 1. O médico percebe alguma coisa nova — em qualquer canal.
       *
       * ☠️ Medido DEPOIS de assentar, nunca com `waitFor`: o spinner do DS
       * injeta *"Carregando…"* e um `waitFor` fecharia nele, aprovando a janela
       * de silêncio que este caso existe para reprovar. Já aconteceu neste
       * arquivo, na primeira versão dele.
       */
      expect(respostaNova(percebido()).length, "o médico ficou sem nada").toBeGreaterThan(0);

      /* 2. E o que ele lê é para ele, não para dev. */
      const texto = textoPercebido(percebido());
      for (const jargao of JARGAO) expect(texto).not.toContain(jargao);

      /* 3. Ninguém é mandado a um destino que não existe. */
      expect(r.navegacoes).toHaveLength(0);
    });

    it(`🔴 ${s.nome} — na rejeição o estado visível volta ao que o servidor confirmou`, async () => {
      const { controles, alvo } = await exercitar(s, { tipo: "rejeita" });
      await assentar();

      /*
       * ☠️ É AQUI que o `whatsapp-consent-toggle` reprova hoje. O único valor
       * para o qual existe evidência é o ÚLTIMO QUE O SERVIDOR CONFIRMOU — o de
       * repouso. Exibir o valor pedido como se fosse o gravado é o sinal positivo
       * falso, e num registro de consentimento ele decide se uma mensagem sai
       * para o paciente.
       *
       * Vale para as cinco linhas: nas de exportação a marcação é `n/a` nos dois
       * lados, e o caso continua provando que nada apareceu marcado do nada.
       */
      expect(lerMarcas(controles)).toEqual(
        marcasEsperadas(controles, alvo, alvo.marcaEmRepouso),
      );
    });

    it(`🔴 ${s.nome} — na rejeição a trava cai e dá para tentar de novo`, async () => {
      const { r, controles, alvo } = await exercitar(s, { tipo: "rejeita" });
      await assentar();

      expect(lerTravas(controles)).toEqual(travasEsperadas(controles, alvo, "livre"));

      /* E a prova de que destravou é o SEGUNDO clique alcançar a action de novo —
         atributo limpo com o `onClick` neutralizado seria trava por outro nome. */
      const antes = r.chamadas.length;
      fireEvent.click(alvo.no);
      await waitFor(() => expect(r.chamadas.length).toBeGreaterThan(antes));
    });

    it(`${s.nome} — na rejeição ninguém é mandado conferir o que não dá para conferir`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });
      await assentar();

      /*
       * ⚠️ As cinco linhas desta grade são de LEITURA IDEMPOTENTE (a razão está
       * no cabeçalho, uma a uma): repetir não cria artefato, e não há nesta tela
       * nada que revele se a escrita perdida aconteceu. Recarregar aqui não
       * revelaria nada — e o `router.refresh()` sequer alcançaria o estado destes
       * componentes, que nasce de `useState(prop)`.
       *
       * ⛔ Furo declarado: como não há superfície de ESCRITA neste arquivo, o
       * contador nunca é visto CONTANDO aqui. Quem o vê subir é
       * `assinatura-superficie-responde.test.tsx`, com o mesmo dublê.
       */
      expect(r.refreshes).toBe(0);
    });

    /* ═══════════════════ A RÉGUA DO TEXTO (EXCEDENTE) ═══════════════════ */

    it(`${s.nome} — a frase da rejeição diz algo que NENHUM outro desfecho diz`, async () => {
      /*
       * ⚠️ Régua de EXCEDENTE, não casamento de copy. O que precisa ser verdade:
       * o médico consegue DISTINGUIR "não recebemos resposta" de "o servidor
       * respondeu e recusou". Qual redação faz isso é assunto da copy, e trocá-la
       * não pode reprovar este caso.
       */
      const outros = new Set<string>();
      for (const desfecho of [
        { tipo: "sucesso" } as const,
        { tipo: "recusa", ...s.recusa } as const,
      ]) {
        const { r, percebido } = await exercitar(s, desfecho);
        await assentar();
        expect(r.chamadas).toContain(s.acao);
        for (const p of respostaNova(percebido())) for (const w of palavras(p)) outros.add(w);
      }

      const { percebido } = await exercitar(s, { tipo: "rejeita" });
      await assentar();
      const daRejeicao = new Set<string>();
      for (const p of respostaNova(percebido())) for (const w of palavras(p)) daRejeicao.add(w);

      /* ÂNCORAS: sem texto dos outros desfechos, TODA palavra seria excedente e o
         caso aprovaria qualquer coisa; sem texto na rejeição, o conjunto vazio
         reprovaria por outro motivo que não o que está sendo medido. */
      expect(outros.size, "os outros desfechos não disseram nada?").toBeGreaterThan(0);
      expect(daRejeicao.size, "a rejeição não disse nada?").toBeGreaterThan(0);
      expect([...daRejeicao].filter((p) => !outros.has(p))).not.toHaveLength(0);
    });
  }
});

/* ════════ 🔴 A LEITURA DE STATUS — OS TRÊS QUE A FATIA 2 DECLAROU ════════ */

/**
 * ☠️ O DETECTOR DE ESCAPE — e ele é o instrumento que faltava na fatia 2.
 *
 * O furo declarado nº 3 do cabeçalho registra que a rejeição solta *"não é
 * medida aqui"*, porque jsdom não emite `unhandledrejection` e o
 * `onUncaughtError` da raiz não está neste caminho — as duas tentativas
 * produziram um array que nunca enchia. **A terceira porta funciona**: a promessa
 * solta é uma promessa do NODE, e o `process` avisa. Medido ANTES de escrever
 * qualquer caso (probe isolado, `vitest run`): 4 escapes vistos em 60 ms de
 * `setInterval`, e o caso seguinte do arquivo ainda rodou.
 *
 * 🔴 É isto que troca **vermelho de explosão** por **vermelho de asserção** nos
 * dois call-sites de promessa solta (o polling e o ramo de recusa do `download`):
 * em vez de o caso morrer com o erro cru antes da primeira linha, ele chega ao
 * fim e diz *"uma rejeição escapou do componente"*.
 *
 * ⛔ Furo declarado: o call-site de dentro do `startTransition` NÃO passa por
 * aqui — ali a rejeição vai para o caminho de erro do React, e sob jsdom ela mata
 * o caso, que é exatamente o que o furo nº 3 descreve. Esse continua sendo
 * vermelho de explosão, e está dito no relatório.
 */
function vigiarEscapes(): { rejeicoes: unknown[]; parar: () => void } {
  const rejeicoes: unknown[] = [];
  const ouvinte = (motivo: unknown) => {
    rejeicoes.push(motivo);
  };
  process.on("unhandledRejection", ouvinte);
  return {
    rejeicoes,
    parar: () => {
      process.off("unhandledRejection", ouvinte);
    },
  };
}

/** Um ciclo de polling do card, em milissegundos. Lido do componente. */
const CICLO_MS = 5000;

/**
 * Anda com o relógio FALSO e deixa o React assentar no caminho.
 *
 * ⚠️ `advanceTimersByTimeAsync`, nunca a versão síncrona: a leitura de status é
 * `await`, e o relógio síncrono dispara o `setInterval` sem nunca drenar a
 * microtarefa que aplica o `setStatus` — o card ficaria parado e todo caso deste
 * bloco passaria por vácuo.
 */
async function avancar(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** Uma célula da grade da leitura de status. */
interface Leitura {
  nome: string;
  /** Onde ela mora no componente — para o vermelho apontar o endereço. */
  ondeMora: string;
  /** O estado em que o card monta para este call-site existir. */
  inicial: ClinicExportStatus;
  /** A action do clique que leva até a leitura. */
  alvo: NomeDeAcao;
  /** O desfecho DELA — o caminho pelo qual a leitura é alcançada. */
  desfecho: Desfecho;
  /** O que a tela diz em repouso, e que a queda da leitura não pode apagar. */
  emRepouso: RegExp;
  /**
   * Quantos toasts o médico DEVE ler por causa do gesto que chegou até aqui — e
   * nenhum deles vem da leitura de status.
   */
  toastsDoGesto: number;
  /** Provoca a leitura: um clique, ou o relógio. */
  provocar(): Promise<void>;
  /**
   * ☠️ Prova que o card continua VIVO, e não apenas PRESENTE.
   *
   * "Continua no documento" é metade do que interessa: um nó órfão mantém ARIA
   * para sempre, e um card congelado tem exatamente a mesma aparência de um card
   * são. A outra metade é ele ainda FAZER alguma coisa.
   *
   * ⚠️ E o gesto tem de ser POR CÉLULA, não um clique fixo — foi assim que a
   * primeira versão deste bloco se reprovou sozinha: no polling o card está em
   * `PROCESSANDO`, e ali o botão se chama *"Exportar tudo"* e nasce `disabled`
   * (`pending || running`). Procurar *"Gerar novamente"* mediu a tela errada.
   */
  provarQueVive(r: Registro, status: ControleDeStatus): Promise<void>;
}

const LEITURAS: Leitura[] = [
  {
    nome: "o polling do useEffect",
    ondeMora: "clinic-export-card.tsx — o `setInterval` do `useEffect`",
    inicial: STATUS_PROCESSANDO,
    /* Nunca chamada: ninguém clica nesta célula. O alvo existe porque a bancada
       exige um, e `toastsDoGesto: 0` é o que registra que não houve gesto. */
    alvo: "requestClinicExport",
    desfecho: { tipo: "sucesso" },
    emRepouso: /montando o pacote/i,
    toastsDoGesto: 0,
    async provocar() {
      await avancar(CICLO_MS);
    },
    /* Aqui não há botão para clicar: o card em `PROCESSANDO` desabilita o único
       que tem. O que prova vida é o `useEffect` AINDA rodando — a rede volta e a
       tela anda sozinha. */
    async provarQueVive(_r, status) {
      status.responder = () => ({ ...STATUS_PRONTA });
      await avancar(CICLO_MS);
      expect(textoDaTela(), "o card ficou na tela, mas morto").toMatch(/pacote pronto/i);
    },
  },
  {
    nome: "a releitura DEPOIS do pedido aceito",
    ondeMora: "clinic-export-card.tsx — última linha de `request()`",
    inicial: STATUS_PRONTA,
    alvo: "requestClinicExport",
    desfecho: { tipo: "sucesso" },
    emRepouso: /pacote pronto/i,
    /* O `toast.success("Exportação iniciada…")`, e SÓ ele. */
    toastsDoGesto: 1,
    async provocar() {
      fireEvent.click(screen.getByRole("button", { name: /gerar novamente/i }));
      await avancar(60);
    },
    /* Cada célula prova vida pelo SEU botão: usar o do vizinho faria o vermelho
       de um call-site aparecer no relatório do outro. */
    async provarQueVive(r) {
      const antes = r.chamadas.length;
      fireEvent.click(screen.getByRole("button", { name: /gerar novamente/i }));
      await avancar(60);
      expect(r.chamadas.length, "o card ficou na tela, mas morto").toBeGreaterThan(antes);
    },
  },
  {
    nome: "a releitura no ramo de RECUSA do download",
    ondeMora: "clinic-export-card.tsx — ramo `!result.ok` de `download()`",
    inicial: STATUS_PRONTA,
    alvo: "getClinicExportUrl",
    desfecho: { tipo: "recusa", error: "Este pacote expirou. Peça uma nova exportação." },
    emRepouso: /pacote pronto/i,
    /* O `toast.error` com a frase da action, e SÓ ele. */
    toastsDoGesto: 1,
    async provocar() {
      fireEvent.click(screen.getByRole("button", { name: /baixar/i }));
      await avancar(60);
    },
    async provarQueVive(r) {
      const antes = r.chamadas.length;
      fireEvent.click(screen.getByRole("button", { name: /baixar/i }));
      await avancar(60);
      expect(r.chamadas.length, "o card ficou na tela, mas morto").toBeGreaterThan(antes);
    },
  },
];

/** Monta o card com o relógio falso já ligado e a leitura sob controle. */
async function montarComStatus(l: Leitura, status: ControleDeStatus): Promise<Registro> {
  cleanup();
  vi.useFakeTimers();
  const r = await bancada(l.alvo, l.desfecho, status);
  await montarCardDoAcervo(l.inicial);
  return r;
}

/** A leitura de status REJEITANDO — o defeito que esta fatia fecha. */
function leituraQueCai(): ControleDeStatus {
  return {
    leituras: 0,
    responder: () => {
      /* ☠️ Vocabulário de dev DE PROPÓSITO: se a superfície jogar isto na tela, a
         asserção de jargão reprova. */
      throw new Error("TypeError: Failed to fetch — POST /status (server action)");
    },
  };
}

describe("a queda de getClinicExportStatus não derruba o card nem fala pelo médico", () => {
  /**
   * ☠️ O DOMÍNIO DESTE BLOCO, E O QUE ELE **NÃO** AFIRMA.
   *
   * São os TRÊS call-sites de `getClinicExportStatus` do `clinic-export-card`, e
   * a tabela acima é minha, não do código. ⛔ Este bloco **não tem META de
   * inventário**: ele não prova que os três são todos os que existem. Esse
   * inventário é o quarto META, de outra fatia — anunciá-lo aqui seria o
   * inventário parcial se dizendo completo, que o cabeçalho deste arquivo já
   * chama de pior que inventário nenhum.
   *
   * 🔴 **A classe da frase, resolvida pela regra da casa.** `getClinicExportStatus`
   * é leitura pura: repetir não cria pacote, não gasta o teto de 1/24h (esse é do
   * `requestClinicExport`) e não toca artefato clínico. Pela regra — *a classe se
   * decide pela CONSEQUÊNCIA DE REPETIR, não pelo verbo* — se ela precisasse de
   * frase, a frase seria `FraseSemGesto`. **A medição diz que ela não precisa de
   * frase nenhuma**, e é isso que os casos de contagem de toast travam.
   */
  it("ÂNCORA: o instrumento de sobrevivência SABE ver o card sair do documento", async () => {
    /*
     * ☠️ Sem esta âncora, *"o card continua no documento"* é a asserção que passa
     * por vácuo mais barata deste arquivo: `document.body.contains` de um nó vivo
     * dá `true` de graça, e nada provaria que o mapa é capaz de dizer o contrário.
     * Aqui ele diz.
     */
    await bancada("requestClinicExport", { tipo: "sucesso" });
    await montarCardDoAcervo(STATUS_PRONTA);
    const controles = fotografar();
    expect(controles.length).toBeGreaterThan(0);
    expect(Object.values(lerTravas(controles))).not.toContain("SAIU DO DOCUMENTO");

    cleanup();

    /* TODO controle fotografado tem de virar "SAIU DO DOCUMENTO". Um só viraria
       leitura sobre o objeto errado — a classe de erro dominante da casa. */
    expect(new Set(Object.values(lerTravas(controles)))).toEqual(
      new Set(["SAIU DO DOCUMENTO"]),
    );
  });

  for (const l of LEITURAS) {
    /* ═════════ AS ÂNCORAS: a leitura EXISTE e a tela a segue ═════════ */

    /**
     * 🔴 A METADE OPOSTA. Sem ela, um call-site que nunca fosse alcançado daria
     * *"não escapou nada"* e *"nada apareceu na tela"* — verde perfeito sobre um
     * instrumento que não mede coisa alguma.
     */
    it(`ÂNCORA: ${l.nome} — a leitura ACONTECE, e a tela segue o que o servidor disse`, async () => {
      const status = controleDeStatus();
      /* O servidor mudou de ideia: o pacote ficou pronto com OUTRO tamanho, e é
         esse número novo que prova que a tela veio do servidor, e não do estado
         de montagem. */
      status.responder = () => ({ ...STATUS_PRONTA, total: 7, done: 7 });
      const r = await montarComStatus(l, status);

      await l.provocar();

      expect(r.status.leituras, `${l.ondeMora} nunca perguntou o status`).toBeGreaterThan(0);
      expect(textoDaTela()).toMatch(/7 pacientes/i);
    });

    /* ═════════ 🔴 A LEITURA CAINDO — O ACHADO DESTA FATIA ═════════ */

    it(`🔴 ${l.nome} — a leitura REJEITANDO não escapa do componente`, async () => {
      const vigia = vigiarEscapes();
      try {
        const r = await montarComStatus(l, leituraQueCai());
        await l.provocar();
        /* Uma volta a mais de relógio: o `process` avisa no fim do turno, e ler
           cedo demais daria zero escapes sobre um escape que ainda vinha. */
        await avancar(60);

        /* ÂNCORA: sem leitura nenhuma, não haveria escape para medir. */
        expect(r.status.leituras, `${l.ondeMora} nunca perguntou o status`).toBeGreaterThan(0);
        expect(
          vigia.rejeicoes.length,
          `uma rejeição de ${l.ondeMora} escapou do componente`,
        ).toBe(0);
      } finally {
        vigia.parar();
      }
    });

    it(`🔴 ${l.nome} — a leitura REJEITANDO não derruba o card`, async () => {
      const status = leituraQueCai();
      const r = await montarComStatus(l, status);
      const controles = fotografar();
      expect(controles.length, "a fotografia não pode sair vazia").toBeGreaterThan(0);

      await l.provocar();
      await avancar(60);

      /*
       * ☠️ É AQUI que a rota inteira caía. A rejeição do call-site de dentro do
       * `startTransition` não para no componente: o React trata como erro não
       * capturado e desmonta a raiz — no navegador, a rota indo parar no
       * `app/(app)/error.tsx`.
       *
       * ⛔ jsdom não decide o que é do navegador (regra permanente). O que se
       * afirma aqui é o que ele representa com honestidade: que os controles
       * continuam NO DOCUMENTO e que o card ainda responde a um clique. A queda
       * da rota é a consequência disso lá fora, não o que este caso mede.
       */
      expect(Object.values(lerTravas(controles))).not.toContain("SAIU DO DOCUMENTO");

      /* E a prova de que o card não é um cadáver com ARIA: ele ainda age. */
      await l.provarQueVive(r, status);
    });

    it(`🔴 ${l.nome} — a leitura REJEITANDO não apaga o que o servidor já confirmou`, async () => {
      const r = await montarComStatus(l, leituraQueCai());
      await l.provocar();
      await avancar(60);

      /* O único valor com evidência é o ÚLTIMO QUE O SERVIDOR CONFIRMOU. Uma
         leitura que não voltou não é notícia sobre o job: o job continua lá. */
      expect(textoDaTela(), `${l.ondeMora} apagou o estado confirmado`).toMatch(l.emRepouso);

      /* E o erro cru não vaza por canal nenhum. */
      const tudo = `${r.toasts.map((t) => t.texto).join(" | ")} || ${textoDaTela()}`;
      for (const jargao of JARGAO) expect(tudo).not.toContain(jargao);
    });

    /**
     * 🔴 A TRAVA CONTRA O CONSERTO ERRADO — e ela NÃO reprova o código de hoje.
     *
     * ⚠️ Declarado sem rodeio, porque trava que se anuncia mais forte do que é
     * vale menos que trava nenhuma: hoje estes três call-sites já produzem
     * exatamente estes toasts, porque hoje eles não têm `catch` nenhum — o
     * silêncio é o defeito, não a virtude. A mordida deste caso é sobre o
     * **amanhã**: ele reprova o conserto que aplicasse `chamarAction` aqui, porque
     * o helper **sempre** mostra toast. Nenhuma das três leituras nasceu de um
     * gesto — o polling não teve clique, e as outras duas vêm DEPOIS do toast que
     * já respondeu ao clique. Um toast a mais aqui é spam (o polling) ou
     * contradição (*"exportação iniciada"* seguido de *"não recebemos a
     * confirmação"*).
     */
    it(`🔴 ${l.nome} — a leitura REJEITANDO não inventa resposta para gesto que não houve`, async () => {
      const r = await montarComStatus(l, leituraQueCai());
      await l.provocar();
      await avancar(60);

      expect(
        r.toasts.map((t) => t.texto),
        `${l.ondeMora} falou com o médico por conta própria`,
      ).toHaveLength(l.toastsDoGesto);
      expect(r.navegacoes).toHaveLength(0);
      expect(r.refreshes).toBe(0);
    });
  }

  /* ═══════ O QUE SÓ VALE PARA O POLLING: ele é REPETIDO ═══════ */

  /**
   * 🔴 O NÚMERO QUE A DECISÃO DO POLLING DEVE.
   *
   * A pergunta que o desenho tem de responder: *quantos toasts o médico lê se a
   * rede cair por um minuto?* Um minuto de ciclos de 5 s são **doze** leituras.
   * Com `chamarAction` ali seriam **doze toasts** — e doze `captureException` por
   * aba aberta, afogando o alarme das janelas que importam. Com o `catch` local
   * silencioso são **zero**, e a tela segue dizendo a verdade que já tinha.
   */
  it("🔴 o polling — um minuto de rede caída são 12 ciclos, 0 toasts e 0 escapes", async () => {
    const vigia = vigiarEscapes();
    try {
      const r = await montarComStatus(LEITURAS[0]!, leituraQueCai());

      await avancar(CICLO_MS * 12);
      await avancar(60);

      /* ÂNCORA do relógio: polling que parasse na primeira queda mediria um ciclo
         só, e o "0 toasts" seria verdade por não ter havido nada. */
      expect(r.status.leituras, "o polling parou de perguntar").toBe(12);
      expect(r.toasts, "o médico foi acordado por um ciclo de polling").toHaveLength(0);
      expect(vigia.rejeicoes, "doze rejeições escaparam do polling").toHaveLength(0);
      expect(textoDaTela()).toMatch(/montando o pacote/i);
    } finally {
      vigia.parar();
    }
  });

  it("🔴 o polling — quando a rede volta, a tela alcança o servidor SOZINHA", async () => {
    const vigia = vigiarEscapes();
    try {
      const status = leituraQueCai();
      const r = await montarComStatus(LEITURAS[0]!, status);

      await avancar(CICLO_MS * 3);
      expect(r.status.leituras).toBe(3);
      expect(textoDaTela()).toMatch(/montando o pacote/i);

      /* A rede volta. Ninguém recarrega a página, ninguém clica em nada. */
      status.responder = () => ({ ...STATUS_PRONTA });
      await avancar(CICLO_MS);

      expect(textoDaTela(), "o polling não se recuperou sozinho").toMatch(/pacote pronto/i);
      expect(vigia.rejeicoes).toHaveLength(0);
    } finally {
      vigia.parar();
    }
  });

  /**
   * 🔴 A PROMESSA DO TOAST TEM DE CONTINUAR VERDADEIRA.
   *
   * ☠️ Este caso é a razão de o conserto da releitura do `request()` não poder ser
   * um `catch` vazio. O médico acabou de ler **"Avisamos aqui quando ficar
   * pronta."** Quem cumpre essa promessa é o polling — e o polling só liga quando
   * o status diz `PENDENTE`/`PROCESSANDO`. Se a releitura cair e o card apenas
   * engolir o erro, o status fica no antigo, o polling nunca liga, e a frase que
   * o médico leu vira mentira até ele recarregar a página por conta própria. Um
   * `catch` que salva a tela e quebra a promessa troca um defeito por outro mais
   * silencioso — que é como esta família inteira nasceu.
   */
  it("🔴 a releitura do pedido aceito — 'avisamos aqui' continua verdade com a leitura caindo", async () => {
    const vigia = vigiarEscapes();
    try {
      const status = leituraQueCai();
      const r = await montarComStatus(LEITURAS[1]!, status);

      fireEvent.click(screen.getByRole("button", { name: /gerar novamente/i }));
      await avancar(60);

      /* ÂNCORAS: o pedido foi aceito e o médico leu a promessa. Sem as duas, o
         caso falaria da promessa de um toast que nunca saiu. */
      expect(r.chamadas).toContain("requestClinicExport");
      expect(r.toasts.map((t) => t.texto).join(" ")).toMatch(/avisamos aqui/i);

      const leiturasAteAqui = r.status.leituras;
      expect(leiturasAteAqui, "a releitura não aconteceu").toBeGreaterThan(0);

      /* O servidor volta. A tela tem de alcançá-lo sem recarregar nem clicar. */
      status.responder = () => ({ ...STATUS_PROCESSANDO });
      await avancar(CICLO_MS);

      expect(
        r.status.leituras,
        "a tela desistiu de perguntar, e a promessa do toast virou mentira",
      ).toBeGreaterThan(leiturasAteAqui);
      expect(textoDaTela()).toMatch(/montando o pacote/i);
      expect(vigia.rejeicoes).toHaveLength(0);
    } finally {
      vigia.parar();
    }
  });
});
