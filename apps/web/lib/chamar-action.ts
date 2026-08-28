"use client";

import { toast } from "sonner";
import type { FraseComGesto, FraseSemGesto } from "@repo/contracts";
import { scrubText } from "@repo/core/observability";

/**
 * O CLIQUE QUE SEMPRE RESPONDE — o conserto de CLASSE da **B446**.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DEFEITO, E POR QUE ELE NÃO SE CONSERTA POR INSTÂNCIA
 *
 * Handler `async` ligado a `onClick`/`onSubmit` chama server action e
 * **descarta a promessa**. Quando a action REJEITA — em vez de devolver
 * `{ ok: false }` — o médico lê **zero** toasts, o botão não muda, sobra um
 * `unhandledrejection` no console e o overlay de erro só aparece em dev.
 * Varredura completa (commit `d147439`): **63 call-sites abertos, 44 deles
 * também deixando o botão PRESO**.
 *
 * 🔴 O preço é o que o sprint 3 do ICP inteiro combateu: sem resposta, o médico
 * conclui que a ação não aconteceu e **repete o gesto** — e em emissão e
 * assinatura repetir cria artefato novo, sem exclusão (invariante 4), sem
 * backfill (D56) e sem reescrita do PDF assinado (invariante 6).
 *
 * ⛔ E consertar os 63 um a um repete o padrão que gerou o bug — é a regra
 * permanente do `AGENTS.md`: *consertar a instância não é consertar a classe*.
 * Daí este helper. Os três consertos-modelo que já existem
 * (`components/scribe/documents-panel.tsx` `generate`/`download` e
 * `components/documents/documents-list.tsx` `download`) são a fonte do padrão;
 * o que está aqui é o padrão deles, generalizado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ O QUE ESTE HELPER **NÃO** FAZ, E É DE PROPÓSITO
 *
 * **Não destrava nada.** Não há `destravar`, não há `finally`, não existe
 * parâmetro para isso. A razão é a garantia que ele dá: `chamarAction` **nunca
 * rejeita** (a única exceção que sai daqui é o sinal do framework, abaixo).
 * Como ele sempre resolve, o código DEPOIS do `await` no call-site roda
 * sempre — então `setBusy(null)` na linha de baixo é tão seguro quanto um
 * `finally`, e o diff por call-site fica em duas linhas. Acrescentar um
 * `destravar` aqui trocaria isso por um callback a mais em 63 lugares sem
 * comprar garantia nenhuma.
 *
 * **Não decide o que fazer com a resposta.** Devolve `T` no sucesso e `null` na
 * janela sem resposta. `{ ok: false }` é assunto do call-site: a frase de
 * recusa é da action, tem contexto que só ela tem, e engoli-la aqui seria a
 * mesma perda de informação que o helper existe para impedir.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ELE REPORTA — e por que os três modelos NÃO reportam
 *
 * O docblock dos três diz que *"o servidor já registrou por `captureIssue`"*.
 * Isso é **falso justamente no caso para o qual o `catch` existe**: a chamada
 * que rejeita é, em boa parte das vezes, a que **não chegou ao servidor** (rede
 * caiu, deploy trocou no meio, resposta não desserializa). Não há
 * `captureIssue` nenhum lá, e a janela some sem deixar rastro. Aqui ela deixa.
 */

/** A chamada foi de LEITURA idempotente: repetir não cria nada. */
export interface OpcoesSemGesto {
  /** A frase que o médico lê. Pode afirmar a falha e mandar tentar de novo. */
  semResposta: FraseSemGesto;
  /** Rótulo ESTÁTICO da operação, para o alarme. Ver `reportar`. */
  rotulo: string;
}

/** A chamada foi de ESCRITA: o cliente não sabe se ela aconteceu. */
export interface OpcoesComGesto {
  /** A frase que o médico lê. Não afirma falha; manda CONFERIR. */
  semResposta: FraseComGesto;
  /** Rótulo ESTÁTICO da operação, para o alarme. Ver `reportar`. */
  rotulo: string;
  /**
   * O gesto que torna a frase EXECUTÁVEL — quase sempre `router.refresh()`.
   *
   * ⛔ Obrigatório por TIPO, não por convenção: mandar conferir a lista sem
   * recarregá-la é conselho vazio, e foi assim que o modelo da emissão nasceu.
   * Roda ANTES do toast, para que o médico já leia a instrução com a tela
   * indo buscar o estado novo.
   */
  executarGesto: () => void;
}

/**
 * Chama uma server action e garante que o clique responde ao médico.
 *
 * @param executar Thunk que faz a chamada. **Thunk, e não a action**: o import
 *   da action fica na superfície, nunca aqui — este módulo não conhece action
 *   nenhuma, e é isso que o mantém a um passo de qualquer tela.
 * @param opts A frase e o rótulo. A união escolhe o contrato: frase de escrita
 *   **exige** `executarGesto`; frase de leitura **não aceita**.
 * @returns O que a action resolveu, intacto — ou `null` quando ela não
 *   respondeu. `null` quer dizer *"o médico já foi avisado"*, e não *"falhou"*.
 */
export async function chamarAction<T extends { ok: boolean }>(
  executar: () => Promise<T>,
  opts: OpcoesSemGesto | OpcoesComGesto,
): Promise<T | null> {
  try {
    return await executar();
  } catch (erro) {
    /* 🔴 A PRIMEIRA linha do `catch`, e a mais cara do desenho inteiro. */
    if (ehSinalDoFramework(erro)) throw erro;

    reportar(opts.rotulo);
    if ("executarGesto" in opts) opts.executarGesto();
    toast.error(opts.semResposta);
    return null;
  }
}

/**
 * 🔴 O QUE ESTE `catch` NÃO PODE ENGOLIR.
 *
 * `requireAppContext()` manda quem não tem sessão para o login, e o `redirect()`
 * do Next sinaliza **por exceção**. Engoli-la trocaria a ida ao login por um
 * toast numa **tela morta** — o beco de volta, por outra porta. Num helper
 * usado em 63 lugares isso seria **pior que os 63 defeitos**, porque criaria um
 * defeito novo em 63 lugares de uma vez.
 *
 * ⚠️ **Os digests abaixo foram LIDOS do pacote instalado** (`next@16.2.12`,
 * 28/08/2026), não escritos de memória — fixture escrita a partir da crença
 * concorda com o defeito (regra permanente):
 *
 *   • `dist/client/components/redirect-error.js` → `NEXT_REDIRECT`
 *   • `dist/client/components/http-access-fallback/http-access-fallback.js`
 *     → `NEXT_HTTP_ERROR_FALLBACK` (é o digest de `notFound()`, `forbidden()` e
 *     `unauthorized()` neste Next — **`NEXT_NOT_FOUND` é o nome ANTIGO**, e
 *     dublês do repo ainda o usam, então ele fica na lista de propósito)
 *   • `dist/shared/lib/lazy-dynamic/bailout-to-csr.js`
 *     → `BAILOUT_TO_CLIENT_SIDE_RENDERING`
 *
 * ⚠️ **Casa o PREFIXO, e é deliberadamente mais largo que o `isRedirectError`
 * do próprio Next** (que exige `push|replace` e um status válido). A assimetria
 * é escolhida: errar para o lado de **relançar demais** custa um toast a menos
 * num erro exótico que traga `digest`; errar para o lado de engolir custa uma
 * sessão morta com o médico preso na tela. Só o segundo é irreversível para
 * quem está com o paciente na frente.
 *
 * ⚠️ **Anda pelo `cause`**, como o `unstable_rethrow` do Next faz — quem
 * embrulha o sinal num erro próprio continua sinalizando. Com teto de
 * profundidade, porque `cause` circular existe e travaria a tela.
 *
 * ⛔ **Furo declarado**: sinal que o Next passe a emitir com prefixo novo não é
 * visto até esta lista crescer. Não há como fechá-lo sem importar
 * `next/navigation` aqui — o que amarraria os 63 call-sites a mockar
 * `unstable_rethrow` em toda bancada. A troca está registrada, não esquecida.
 */
const PREFIXOS_DE_SINAL = [
  "NEXT_REDIRECT",
  "NEXT_HTTP_ERROR_FALLBACK",
  "NEXT_NOT_FOUND",
  "BAILOUT_TO_CLIENT_SIDE_RENDERING",
] as const;

function ehSinalDoFramework(erro: unknown, profundidade = 0): boolean {
  if (profundidade > 4) return false;

  const digest = (erro as { digest?: unknown } | null | undefined)?.digest;
  if (
    typeof digest === "string" &&
    PREFIXOS_DE_SINAL.some((p) => digest === p || digest.startsWith(`${p};`))
  ) {
    return true;
  }

  const causa = (erro as { cause?: unknown } | null | undefined)?.cause;
  return causa === undefined || causa === null
    ? false
    : ehSinalDoFramework(causa, profundidade + 1);
}

/**
 * Deixa rastro da janela sem resposta — o alarme que hoje não existe.
 *
 * ⛔ **ERRO SINTETIZADO, NUNCA O ORIGINAL.** É a regra permanente do
 * `AGENTS.md` (*nunca embutir o corpo do erro do provedor na mensagem NEM no
 * `cause`*) aplicada à outra ponta: a resposta que não desserializa pode
 * carregar o payload que foi enviado — prontuário, fala do paciente, nome —, e
 * o Sentry serializa a cadeia de `cause`. O que sai daqui é uma `Error` nova,
 * construída só com o rótulo. O erro original **não é tocado**.
 *
 * ⚠️ `rotulo` é um rótulo **estático de desenvolvedor** (`"assinar-prontuario"`),
 * nunca texto montado com dado da tela. O `scrubText` cobre CPF, telefone,
 * e-mail e token, mas **não tem padrão para nome de pessoa** — está declarado
 * no `scrub.ts`, e foi por essa porta que a B441 passou. A varredura é uma
 * rede, não uma licença.
 *
 * ⚠️ Import DINÂMICO e tudo dentro de `try {}`/`catch {}`, como
 * `lib/observability.ts:104` e `:120`: falha ao reportar não pode derrubar o
 * fluxo que estava reportando — e aqui o fluxo é o toast que o médico precisa
 * ler. Sem `await` no caminho do toast, pelo mesmo motivo: o alarme não faz o
 * médico esperar pelo grafo de módulos do Sentry.
 */
function reportar(rotulo: string): void {
  try {
    const seguro = scrubText(rotulo).slice(0, 60);
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;

    void import("@sentry/nextjs")
      .then((Sentry) => {
        Sentry.captureException(new Error(`action sem resposta: ${seguro}`), {
          level: "error",
          tags: { subsistema: "acao-sem-resposta" },
        });
      })
      .catch(() => {
        /* Falha ao reportar não pode derrubar o fluxo que estava reportando. */
      });
  } catch {
    /* Idem — inclusive se a própria varredura ou o `process.env` explodirem. */
  }
}
