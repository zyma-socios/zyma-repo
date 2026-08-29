// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * A GRADE DA FAMÍLIA **ASSINATURA** — *"nenhum clique do painel de assinatura
 * deixa o médico sem resposta, e nenhum deixa o botão preso"*. **B446**, fatia 1.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A PROPRIEDADE — E ELA NÃO É A FORMA DO CONSERTO
 *
 * Regra permanente do `AGENTS.md` (*trava escrita em resposta a um achado prova
 * a PROPRIEDADE, nunca a forma do conserto*): nenhum caso aqui pergunta se
 * existe `try`, se existe `finally`, se o handler chama `chamarAction` ou se o
 * arquivo tem tal linha. A pergunta é sempre *o que tem de ser VERDADE sobre a
 * saída?*, e a saída tem TRÊS partes, medidas nesta ordem:
 *
 *   1. **o médico LÊ alguma coisa** — e o que ele lê é para ele, não para dev;
 *   2. **a trava do botão fica no estado que o desfecho exige** — e isso é
 *      medido POR BOTÃO, nunca "algum botão do painel";
 *   3. **ninguém é mandado para lugar nenhum** quando a chamada não respondeu.
 *
 * 🔴 O defeito medido (varredura completa no commit `d147439`): handler `async`
 * ligado a `onClick` chama server action e **descarta a promessa**. Quando ela
 * REJEITA — em vez de devolver `{ ok: false }` —, `setBusy(null)` mora DEPOIS
 * do `await` e nunca roda: zero toasts, botão preso em `aria-busy="true"` para
 * sempre, `unhandledrejection` no console e overlay só em dev.
 *
 * ☠️ **O preço é específico desta família**: sem resposta, o médico conclui que
 * a assinatura não aconteceu e **assina de novo**. Na Certillion não existe
 * sandbox — toda assinatura é real e cobrada (R2 do kit) — e o PDF assinado não
 * se reescreve (invariante 6), não se apaga (invariante 4) e não tem backfill
 * (D56).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DOMÍNIO É UMA GRADE, E O MODO DE FALHAR É A CRUZ
 *
 * A regra irmã (B442, achado Q35: *o espaço de entrada era uma CRUZ e não uma
 * GRADE*): cobrir a superfície A no desfecho 1 e a B no desfecho 2 deixa o par
 * que importa sem ninguém. Então aqui é **{toda superfície} × {todo desfecho}**:
 *
 *   superfícies: conectar/`startSignatureAuth` · conectar/`updateMyCrm` ·
 *                assinar prontuário/`signProntuario` ·
 *                assinar documento/`signDocument`
 *   desfechos  : chamada EM VOO (a âncora) · resolve · resolve `{ ok:false }` ·
 *                **REJEITA**
 *
 * 🔴 **`aria-busy` é aferido POR BOTÃO, e o mapa é COMPLETO** — todo `<button>`
 * do documento, comparado de uma vez com `toEqual`. Um `expect` sobre o botão
 * clicado sozinho não veria a outra metade da cruz: clicar em *Assinar* do
 * documento 1 e travar o do documento 2 é o mesmo defeito com outro endereço, e
 * o painel de assinatura é justamente a tela em que o médico tem uma LISTA de
 * botões iguais na frente.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A SUBCLASSE QUE ESTA GRADE EXISTE PARA NÃO DEIXAR PASSAR
 *
 * `connect()` **navega no caminho feliz** (`window.location.href`), e por isso
 * a trava dele tem propriedades OPOSTAS nos dois lados:
 *
 *   • **sucesso** → a trava **PERMANECE** ligada; destravar ali devolveria um
 *     botão clicável durante o load da página que está indo embora;
 *   • **rejeição** → a trava **CAI**, senão o médico fica sem segunda tentativa
 *     numa tela que não foi a lugar nenhum.
 *
 * São duas propriedades opostas e cada uma tem caso próprio. ⛔ Elas não se
 * resumem numa: um conserto que travasse sempre passa na primeira, e um que
 * destravasse sempre passa na segunda.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ FUROS DECLARADOS (o `AGENTS.md` exige de toda trava por varredura)
 *
 *  1. **A varredura do META casa a DECLARAÇÃO DE IMPORT de
 *     `@/lib/actions/signature`.** Superfície que alcançasse a action por
 *     reexport com outro nome, ou por `import()` com string montada, não seria
 *     vista. Nenhuma existe hoje — conferido no mesmo `grep` que produziu a
 *     tabela.
 *  2. **O META não cobre `updateMyCrm`**, que vem de `@/lib/actions/profile` e é
 *     a PRIMEIRA das duas chamadas do `connect()`. Ela está na grade (superfície
 *     própria), mas não no inventário — quem fechar esse furo é o **quarto META,
 *     de inventário**, que a B446 exige da fatia de migração
 *     (`varredura === COBERTAS ∪ PENDENTES` sobre quem importa QUALQUER action).
 *     ⛔ Ele não é escrito aqui de propósito: inventário parcial que se anuncia
 *     completo é pior que inventário nenhum.
 *  3. **jsdom não decide o que é do navegador** (regra permanente). O que se
 *     afirma aqui é o que ele representa com honestidade — que um toast FOI
 *     emitido, que um atributo ARIA está no nó **que ainda está no documento** e
 *     que ninguém atribuiu a `location.href`. Foco, visibilidade e pintura ficam
 *     de fora; o `unhandledrejection` do navegador é sintoma, e a propriedade é
 *     a resposta ao médico.
 *
 * ⚠️ **Não casa COPY.** A régua do texto é de EXCEDENTE: a frase da rejeição tem
 * de dizer alguma coisa que **nenhum outro desfecho diz**. Casar a frase
 * quebraria no dia em que a copy melhorar (B421/D158) e, pior, passaria a
 * guardar a redação em vez da propriedade.
 *
 * ⚠️ **Sem tag `@spec:`**: a SPEC não tem acceptance criterion para esta janela,
 * e tag apontando para criterion de outro assunto é cobertura falsa (B424).
 */

/* ═══════════════════════════ A BANCADA ═══════════════════════════ */

/** O que a action faz nesta rodada. */
type Desfecho =
  | { tipo: "em-voo" }
  | { tipo: "sucesso" }
  | { tipo: "recusa"; error: string; code?: string }
  | { tipo: "rejeita" };

/** As quatro actions que um clique deste painel alcança. */
type NomeDeAcao = "startSignatureAuth" | "updateMyCrm" | "signProntuario" | "signDocument";

/** A URL que o PSC devolveria — o destino do caminho feliz do `connect()`. */
const URL_DO_PSC = "https://psc.exemplo/authorize?req=abc";

interface Registro {
  /** O que o médico leu, por canal. */
  toasts: { canal: string; texto: string }[];
  /** Para onde o médico foi mandado (`location.href` e `router.push`). */
  navegacoes: string[];
  /** Quantas vezes a tela foi recarregada. */
  refreshes: number;
  /** Quais actions o clique alcançou — a âncora de que ele fez algo. */
  chamadas: NomeDeAcao[];
  /** Solta a chamada que ficou EM VOO. */
  liberar?: () => void;
}

/**
 * Instala os dublês e devolve o registro do que o médico percebeu.
 *
 * `vi.resetModules()` antes de cada montagem: sem ele o segundo caso importa o
 * componente já ligado aos dublês do primeiro e mede o NADA.
 *
 * ⚠️ Só a action ALVO recebe o desfecho; as outras resolvem em sucesso. É o que
 * deixa medir as DUAS chamadas do `connect()` separadamente — a primeira falhar
 * e a segunda falhar são janelas diferentes, e o defeito estava nas duas.
 */
async function bancada(alvo: NomeDeAcao, desfecho: Desfecho): Promise<Registro> {
  cleanup();
  vi.resetModules();

  const registro: Registro = { toasts: [], navegacoes: [], refreshes: 0, chamadas: [] };

  const sucessoDe = (nome: NomeDeAcao) =>
    nome === "startSignatureAuth" ? { ok: true, data: { url: URL_DO_PSC } } : { ok: true };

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
        return { ok: false, error: desfecho.error, code: desfecho.code };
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
      push: (url: string) => registro.navegacoes.push(url),
      replace: (url: string) => registro.navegacoes.push(url),
    }),
    usePathname: () => "/encontros/enc_1/revisao",
    useSearchParams: () => new URLSearchParams(),
  }));

  vi.doMock("@/lib/actions/signature", () => ({
    startSignatureAuth: dubla("startSignatureAuth"),
    signProntuario: dubla("signProntuario"),
    signDocument: dubla("signDocument"),
  }));

  vi.doMock("@/lib/actions/profile", () => ({ updateMyCrm: dubla("updateMyCrm") }));

  /* `window.location.href = …` é o caminho feliz do `connect()`. O stub registra
     em vez de navegar — e é o mesmo recurso que `assinatura-painel-conexao`
     já usa nesta suíte. */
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

/* ═══════════════ O INSTRUMENTO DA TRAVA, E A ÂNCORA DELE ═══════════════ */

interface Botao {
  /** Índice + rótulo LIDO NA MONTAGEM. Ver o porquê do índice abaixo. */
  chave: string;
  no: HTMLElement;
}

/**
 * Fotografa TODO `<button>` do documento, ANTES do clique.
 *
 * ⚠️ **O rótulo é lido na montagem, e a chave carrega o índice.** Dois motivos,
 * os dois medidos nesta tela: (1) o `Button` do DS troca o conteúdo por
 * *"Carregando…"* quando trava, então o nome de depois não identifica o botão de
 * antes; (2) o painel desenha **N botões com o mesmo rótulo** ("Assinar", um por
 * documento) — sem o índice eles colapsariam num só e a cruz da B442 passaria
 * inteira por baixo do mapa.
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
 * dominante deste repositório (*asserção sobre o objeto errado*), e ela já
 * chegou a um passo de virar relatório nesta mesma família.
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

/* ═══════════════════════════ AS SUPERFÍCIES ═══════════════════════════ */

interface Superficie {
  nome: string;
  /** O que o caso META cruza com o fonte. Não é decoração. */
  arquivo: string;
  /** A action que ESTE clique exerce; as outras resolvem em sucesso. */
  acao: NomeDeAcao;
  /** 🔴 O caminho feliz sai da página? Decide o lado da trava no sucesso. */
  navegaNoSucesso: boolean;
  /*
   * NA REJEIÇÃO, a tela recarrega? A resposta NÃO é "sempre" nem "nunca": ela é
   * *existe algo que o médico consiga conferir?*
   *
   *   true  — a escrita PODE ter acontecido e aparece nesta tela. Recarregar é
   *           o que torna a instrução do toast executável; sem o gesto a frase
   *           é conselho vazio.
   *   false — não há o que conferir. A conexão com o PSC só existe depois do
   *           callback dele voltar, então recarregar aqui não revelaria nada e
   *           a frase certa é a de LEITURA: pode afirmar e mandar repetir.
   *
   * ☠️ É a diferença que o tipo já cobra do chamador (`FraseComGesto` exige
   * `executarGesto`, `FraseSemGesto` não o aceita) — este campo é o que a torna
   * OBSERVÁVEL. Sem ele, trocar a classe da frase não move um caso sequer.
   */
  recarregaNaRejeicao: boolean;
  /** O que o médico lê quando a action RECUSA — a frase é dela, não nossa. */
  recusa: { error: string; code?: string };
  montar(): Promise<void>;
  /** Dá o clique e devolve o botão clicado — o alvo da trava. */
  clicar(): Promise<HTMLElement>;
}

const DOCUMENTOS = [
  {
    id: "doc_1",
    kind: "RECEITA" as const,
    title: "Receita simples",
    createdAtISO: "2026-08-29T17:42:00.000Z",
    status: "NAO_ASSINADO" as const,
    signedAtISO: null,
  },
  {
    id: "doc_2",
    kind: "ATESTADO" as const,
    title: "Atestado de comparecimento",
    createdAtISO: "2026-08-29T19:15:00.000Z",
    status: "NAO_ASSINADO" as const,
    signedAtISO: null,
  },
];

/** Monta o painel CONECTADO, com prontuário por assinar e dois documentos. */
async function montarPainelConectado() {
  const { SignaturePanel } = await import("@/components/scribe/signature-panel");
  render(
    <SignaturePanel
      sessionId="enc_1"
      entry={{ id: "entry_1", icpSignedAtISO: null }}
      documents={DOCUMENTOS}
      connected
      provider="BIRDID"
      expiresAtISO="2026-08-28T23:00:00.000Z"
      hasCrm
      pscs={{ providers: ["BIRDID", "VIDAAS"], aoVivo: true }}
      modoTeste={false}
    />,
  );
}

/**
 * Monta o painel DESCONECTADO e abre o diálogo de conexão.
 *
 * ⚠️ `fireEvent.click` basta porque o gatilho é um `onClick` de React comum
 * (`setConnectOpen(true)`) e não um `Dialog.Trigger` do Radix — este abriria no
 * `pointerdown`, que o `click` sozinho não dispara.
 */
async function montarDialogoDeConexao(hasCrm: boolean) {
  const { SignaturePanel } = await import("@/components/scribe/signature-panel");
  render(
    <SignaturePanel
      sessionId="enc_1"
      entry={null}
      documents={[]}
      connected={false}
      provider={null}
      expiresAtISO={null}
      hasCrm={hasCrm}
      pscs={{ providers: ["BIRDID", "VIDAAS"], aoVivo: true }}
      modoTeste={false}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /conectar certificado/i }));
  await waitFor(() => screen.getByRole("dialog"));
}

const SUPERFICIES: Superficie[] = [
  {
    nome: "conectar certificado — startSignatureAuth (CRM já no perfil)",
    arquivo: "components/scribe/signature-panel.tsx",
    acao: "startSignatureAuth",
    recarregaNaRejeicao: false,
    navegaNoSucesso: true,
    recusa: { error: "Seu provedor está indisponível no momento." },
    montar: () => montarDialogoDeConexao(true),
    async clicar() {
      const botao = screen.getByRole("button", { name: /continuar no provedor/i });
      fireEvent.click(botao);
      return botao;
    },
  },
  {
    nome: "conectar certificado — updateMyCrm (CRM ainda em branco)",
    arquivo: "components/scribe/signature-panel.tsx",
    acao: "updateMyCrm",
    recarregaNaRejeicao: true,
    navegaNoSucesso: true,
    recusa: { error: "Somente profissionais de saúde têm registro no conselho." },
    montar: () => montarDialogoDeConexao(false),
    async clicar() {
      /* Sem CRM digitado o botão nasce `disabled` — é regra do produto, e clicar
         num botão desabilitado mediria o nada. */
      fireEvent.change(screen.getByLabelText(/seu crm/i), {
        target: { value: "CRM/SP 123456" },
      });
      const botao = await screen.findByRole("button", { name: /continuar no provedor/i });
      fireEvent.click(botao);
      return botao;
    },
  },
  {
    nome: "assinar prontuário — signProntuario",
    arquivo: "components/scribe/signature-panel.tsx",
    acao: "signProntuario",
    recarregaNaRejeicao: true,
    navegaNoSucesso: false,
    /* A frase do caso alternativo da 2.2, com o `code` que manda recarregar. */
    recusa: { error: "Conecte seu certificado digital antes de assinar.", code: "sessao_morta" },
    montar: montarPainelConectado,
    async clicar() {
      const botao = screen.getByRole("button", { name: /assinar prontuário/i });
      fireEvent.click(botao);
      return botao;
    },
  },
  {
    nome: "assinar documento — signDocument (2 documentos na lista)",
    arquivo: "components/scribe/signature-panel.tsx",
    acao: "signDocument",
    recarregaNaRejeicao: true,
    navegaNoSucesso: false,
    recusa: { error: "O provedor recusou a assinatura deste documento (712)." },
    montar: montarPainelConectado,
    async clicar() {
      /* O PRIMEIRO dos dois botões de assinar DOCUMENTO — o segundo é a outra
         metade da cruz e tem de continuar destravado no mapa.
         ⚠️ O nome acessível deixou de ser só `"Assinar"`: desde 29/08/2026 ele
         carrega o rótulo do artefato, porque três botões chamados "Assinar" na
         mesma lista são indistinguíveis por voz e cada um é uma assinatura
         cobrada. O filtro exclui o botão do PRONTUÁRIO e o do LOTE, que é o que
         ele sempre quis dizer. */
      const botao = screen
        .getAllByRole("button", { name: /^assinar /i })
        .filter((b) => !/prontuário|selecionados/i.test(b.getAttribute("aria-label") ?? b.textContent ?? ""))[0]!;
      fireEvent.click(botao);
      return botao;
    },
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
  /* ÂNCORA: painel sem botão nenhum deixaria toda asserção de mapa passar por
     igualdade entre dois objetos vazios. */
  expect(botoes.length, "a fotografia não pode sair vazia").toBeGreaterThan(0);

  const clicado = await s.clicar();
  const alvo = botoes.find((b) => b.no === clicado);
  /* ÂNCORA: seletor que achasse um botão fora da fotografia mediria um mapa que
     não contém o alvo — e o `toEqual` passaria falando de outros botões. */
  expect(alvo, "o botão clicado tem de estar na fotografia").toBeDefined();

  return { r, botoes, alvo: alvo! };
}

/** As palavras "de conteúdo" de um texto, para a régua de excedente. */
function palavras(texto: string): Set<string> {
  return new Set(
    texto
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 3),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("todo clique do painel de assinatura responde ao médico", () => {
  /**
   * ☠️ META — É ELE QUE IMPEDE ESTE ARQUIVO DE VIRAR UMA CRUZ.
   *
   * A tabela acima é minha; o conjunto de superfícies é do CÓDIGO. Uma segunda
   * tela que assine — ou que conecte o certificado — nasce vermelha até entrar
   * na tabela. Sem isto, a próxima nasce descoberta e ninguém é avisado, que é
   * exatamente como esta nasceu.
   *
   * ⚠️ O filtro é `"use client"`, e é PRINCIPIADO, não conveniente: só um
   * componente de cliente liga um gesto a uma action. `revisao/page.tsx` importa
   * `getSignatureState` e é servidor — ela não tem botão para deixar preso.
   */
  it("META: a tabela cobre TODA superfície CLIENTE que importa de @/lib/actions/signature", () => {
    const raiz = resolve(__dirname, "..");
    /* Casa a DECLARAÇÃO DE IMPORT, e não o nome solto: menção em comentário não
       é call-site (dois arquivos deste repo citam a action em docblock). */
    const importa = /import\s*(?:type\s*)?\{[^}]*\}\s*from\s*"@\/lib\/actions\/signature"/;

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
    expect(todos.length, "ninguém importa a action? a varredura quebrou").toBeGreaterThan(0);
    expect(superficies.size, "nenhuma superfície cliente? o filtro quebrou").toBeGreaterThan(0);
    expect([...superficies].sort()).toEqual([...naTabela].sort());
  });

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
    it(`ÂNCORA: ${s.nome} — com a chamada EM VOO, a trava liga no botão certo e SÓ nele`, async () => {
      const { r, botoes, alvo } = await exercitar(s, { tipo: "em-voo" });

      await waitFor(() => expect(r.chamadas).toContain(s.acao));
      expect(lerTravas(botoes)).toEqual(travasEsperadas(botoes, alvo, "true"));

      /* Solta a chamada para o componente não terminar o caso em suspenso. */
      await act(async () => {
        r.liberar?.();
      });
    });

    /* ═══════════════════════ O CAMINHO FELIZ ═══════════════════════ */

    if (s.navegaNoSucesso) {
      it(`🔴 ${s.nome} — no sucesso o médico VAI ao provedor, e a trava PERMANECE`, async () => {
        const { r, botoes, alvo } = await exercitar(s, { tipo: "sucesso" });

        await waitFor(() => expect(r.navegacoes).toEqual([URL_DO_PSC]));

        /*
         * ☠️ A METADE OPOSTA DA SUBCLASSE. A página está indo embora: destravar
         * aqui devolveria ao médico um botão clicável durante o load, e o
         * segundo clique começaria uma segunda autorização no PSC — que tem
         * rate limit POR CPF (R7), e é o CPF dele, não o nosso.
         */
        expect(lerTravas(botoes)).toEqual(travasEsperadas(botoes, alvo, "true"));
      });
    } else {
      it(`ÂNCORA: ${s.nome} — no sucesso o médico lê, a tela recarrega e a trava CAI`, async () => {
        const { r, botoes, alvo } = await exercitar(s, { tipo: "sucesso" });

        await waitFor(() => expect(r.toasts).toHaveLength(1));
        expect(r.toasts[0]!.canal).toBe("success");
        expect(r.refreshes).toBeGreaterThan(0);
        expect(r.navegacoes).toHaveLength(0);
        await waitFor(() =>
          expect(lerTravas(botoes)).toEqual(travasEsperadas(botoes, alvo, "sem trava")),
        );
      });
    }

    /* ═══════════════════════ A RECUSA DA ACTION ═══════════════════════ */

    it(`${s.nome} — a recusa chega ao médico com o texto DELA, e a trava cai`, async () => {
      const { r, botoes, alvo } = await exercitar(s, { tipo: "recusa", ...s.recusa });

      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      /* A frase é da action: ela tem contexto que a superfície não tem, e
         trocá-la por uma genérica é a perda de informação que a família combate. */
      expect(r.toasts.map((t) => t.texto).join(" | ")).toContain(s.recusa.error);
      expect(r.navegacoes).toHaveLength(0);
      await waitFor(() =>
        expect(lerTravas(botoes)).toEqual(travasEsperadas(botoes, alvo, "sem trava")),
      );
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

      /* 3. Ninguém é mandado a um destino que não existe. */
      expect(r.navegacoes).toHaveLength(0);
    });

    it(`🔴 ${s.nome} — na rejeição a tela só recarrega quando há o que CONFERIR`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      /*
       * ☠️ A propriedade não é "recarregar é bom". É: **o gesto existe quando, e
       * só quando, há algo que o médico consiga olhar.**
       *
       * Escrita que pode ter acontecido (CRM no perfil, prontuário, documento) →
       * a frase manda conferir NESTA tela, e mandar conferir sem recarregar é
       * conselho vazio. Conexão com o PSC → não existe até o callback voltar;
       * recarregar não revelaria nada, e a frase certa afirma e manda repetir.
       *
       * ⚠️ Este caso é o que torna OBSERVÁVEL a escolha da classe da frase. O
       * tipo já a cobra do chamador; sem este caso, trocar `FraseComGesto` por
       * `FraseSemGesto` não moveria um teste sequer.
       */
      if (s.recarregaNaRejeicao) {
        await waitFor(() => expect(r.refreshes).toBeGreaterThan(0));
      } else {
        /* Espera ativa curta: um refresh atrasado ainda contaria como violação. */
        await new Promise((r2) => setTimeout(r2, 50));
        expect(r.refreshes).toBe(0);
      }
    });

    it(`🔴 ${s.nome} — a rejeição DESTRAVA o botão: dá para tentar de novo`, async () => {
      const { r, botoes, alvo } = await exercitar(s, { tipo: "rejeita" });

      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      await waitFor(() =>
        expect(lerTravas(botoes)).toEqual(travasEsperadas(botoes, alvo, "sem trava")),
      );

      /* E a prova de que destravou é o SEGUNDO clique produzir resposta nova —
         atributo ARIA limpo com o `onClick` neutralizado seria trava por outro
         nome. */
      const antes = r.toasts.length;
      fireEvent.click(alvo.no);
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(antes));
    });

    /* ═══════════════════ A RÉGUA DO TEXTO (EXCEDENTE) ═══════════════════ */

    it(`${s.nome} — a frase da rejeição diz algo que NENHUM outro desfecho diz`, async () => {
      /*
       * ⚠️ Régua de EXCEDENTE, não casamento de copy. O que precisa ser verdade:
       * o médico consegue DISTINGUIR "não recebemos resposta" de "o servidor
       * respondeu e recusou" — se as duas telas dissessem o mesmo, a instrução
       * de conferir antes de repetir se perderia. Qual redação faz isso é
       * assunto da copy, e trocá-la não pode reprovar este caso.
       */
      const outros = new Set<string>();
      for (const desfecho of [{ tipo: "sucesso" } as const, { tipo: "recusa", ...s.recusa } as const]) {
        const { r } = await exercitar(s, desfecho);
        await waitFor(() => expect(r.chamadas).toContain(s.acao));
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
