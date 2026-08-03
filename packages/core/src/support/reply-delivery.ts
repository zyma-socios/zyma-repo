/**
 * ENTREGA DO AVISO DE RESPOSTA DO SUPORTE (SPEC-WEB-SITE sprint 4, feature 4.3).
 *
 * Duas coisas avisam a pessoa de que o suporte respondeu: a `Notification` do
 * sino (in-app) e o e-mail. Elas NÃO têm o mesmo peso, e é isso que este módulo
 * codifica:
 *
 *   - a notificação in-app é gravada na MESMA transação da resposta e nunca
 *     depende de rede externa — é a garantia;
 *   - o e-mail é BEST-EFFORT: pode ser pulado (autor fora da clínica, aviso já
 *     pendente), pode falhar (provedor fora, 429, lentidão) e, em nenhum desses
 *     casos, pode derrubar a resposta do admin ou apagar a notificação.
 *
 * Mora em `@repo/core` — sem Next, sem Prisma, sem Resend — porque é justamente
 * a parte que precisa ser testada sem banco e sem provedor: agrupamento, motivo
 * de pulo, backoff no 429 e timeout do provedor lento. O `apps/web` injeta as
 * dependências reais (`sendEmail`, `captureIssue`, o logger).
 */

/** Por que o e-mail não saiu. Todo caminho de pulo/falha tem um motivo NOMEADO. */
export type MotivoSemEmail =
  /** O autor não é mais membro da clínica (ou não tem e-mail utilizável). */
  | "autor_fora_da_clinica"
  /** Já havia aviso não lido deste chamado — 5 respostas viram 1 e-mail. */
  | "aviso_ja_pendente"
  /** O provedor recusou/estourou o prazo mesmo depois das tentativas. */
  | "falha_no_provedor";

export interface EstadoDoAviso {
  /** O autor do chamado ainda é membro da clínica E tem e-mail. */
  autorAindaNaClinica: boolean;
  /**
   * Já existia notificação NÃO LIDA deste chamado ANTES desta resposta.
   *
   * É o agrupamento: enquanto a pessoa não abriu o aviso anterior, respostas
   * seguidas do admin não geram e-mail novo. Cinco respostas em sequência =
   * um e-mail. Assim que ela lê (o sino marca como lida), o próximo e-mail
   * volta a sair — o que evita o outro extremo, o silêncio permanente.
   */
  avisoNaoLidoPendente: boolean;
}

export type DecisaoDeEmail = { enviar: true } | { enviar: false; motivo: MotivoSemEmail };

/**
 * Decide se ESTE aviso vira e-mail. Pura: é a regra de agrupamento inteira, e
 * ela precisa valer sem provedor, sem banco e sem relógio.
 *
 * A ordem importa: "autor fora da clínica" é checado primeiro porque é uma
 * condição sobre o DESTINATÁRIO — não adianta agrupar e-mail para quem não pode
 * receber e-mail nenhum.
 */
export function decidirEmailDeResposta(estado: EstadoDoAviso): DecisaoDeEmail {
  if (!estado.autorAindaNaClinica) {
    return { enviar: false, motivo: "autor_fora_da_clinica" };
  }
  if (estado.avisoNaoLidoPendente) {
    return { enviar: false, motivo: "aviso_ja_pendente" };
  }
  return { enviar: true };
}

/** Prazo do provedor por tentativa. Provedor lento não segura a fila do admin. */
export const SUPPORT_EMAIL_TIMEOUT_MS = 8_000;
/** Tentativas totais (1 original + 2 reenvios) em falha transitória. */
export const SUPPORT_EMAIL_TENTATIVAS = 3;
/** Base do backoff exponencial. */
export const SUPPORT_EMAIL_BACKOFF_BASE_MS = 500;

/** Estouro do prazo do provedor — erro TIPADO, para o retry distinguir. */
export class SupportEmailTimeoutError extends Error {
  constructor(ms: number) {
    super(`O provedor de e-mail não respondeu em ${ms}ms.`);
    this.name = "SupportEmailTimeoutError";
  }
}

/**
 * Esperas entre tentativas: exponencial (500ms, 1s, 2s...).
 *
 * Um retry imediato depois de um 429 é o mesmo pedido de novo — o provedor
 * recusa igual e a única coisa que muda é o número de recusas no painel dele.
 */
export function backoffDelaysMs(
  tentativas: number,
  baseMs: number = SUPPORT_EMAIL_BACKOFF_BASE_MS,
): number[] {
  const esperas: number[] = [];
  for (let i = 0; i < Math.max(0, tentativas - 1); i += 1) {
    esperas.push(baseMs * 2 ** i);
  }
  return esperas;
}

/**
 * A falha vale uma nova tentativa?
 *
 * Só transitória: 429 (rate limit do Resend), timeout e erro de rede. Um 422 de
 * destinatário inválido, por exemplo, seria reenviado três vezes para dar o
 * mesmo erro — gasta prazo e polui o Sentry com o mesmo caso três vezes.
 *
 * O casamento é por TEXTO porque é isso que sobra: o `sendEmail` do app embrulha
 * o erro do Resend numa `Error` com nome e mensagem dentro. Frágil por natureza,
 * então erra para o lado seguro — o que não casar é tratado como definitivo e
 * vira captureIssue na hora, em vez de ficar reenviando às cegas.
 */
export function ehFalhaTransitoria(erro: unknown): boolean {
  if (erro instanceof SupportEmailTimeoutError) return true;
  const texto = `${erro instanceof Error ? `${erro.name} ${erro.message}` : String(erro)}`;
  return /\b(429|502|503|504)\b|rate.?limit|too.?many.?requests|timeout|timed.?out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|fetch failed/i.test(
    texto,
  );
}

/**
 * Roda `fn` com prazo. O relógio é o `setTimeout` real; nos testes o vitest
 * troca por temporizador falso, então nada aqui precisa de dependência injetada.
 *
 * O timer é SEMPRE limpo no `finally`: sem isso, um envio rápido deixaria o
 * processo acordado até o prazo vencer — em serverless, isso é tempo faturado.
 */
export async function comPrazo<T>(fn: () => Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new SupportEmailTimeoutError(ms)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface EntregaDeps {
  /** Envio real (o `apps/web` passa o `sendEmail` já com o template montado). */
  enviar: () => Promise<void>;
  /** Espera do backoff — injetada para o teste não dormir de verdade. */
  esperar: (ms: number) => Promise<void>;
  /** Registra por que o e-mail não saiu (a SPEC exige o motivo no log). */
  aoPular: (motivo: MotivoSemEmail) => void;
  /** Escala a falha definitiva (captureIssue no Sentry, no `apps/web`). */
  aoFalhar: (erro: unknown, contexto: { tentativas: number }) => Promise<void> | void;
}

export interface OpcoesDeEntrega {
  tentativas?: number;
  prazoMs?: number;
  baseBackoffMs?: number;
}

export interface ResultadoEntrega {
  emailEnviado: boolean;
  /** Quantas chamadas ao provedor aconteceram (0 quando foi pulado). */
  tentativas: number;
  motivo?: MotivoSemEmail;
}

/**
 * Entrega o aviso por e-mail respeitando agrupamento, backoff e prazo.
 *
 * **Nunca lança.** É contrato, não descuido: quem chama já gravou a resposta e a
 * notificação no banco, e uma exceção aqui só teria como efeito transformar uma
 * entrega falha num erro para o admin — perdendo a única coisa que já tinha dado
 * certo. Falha definitiva vira `aoFalhar` (Sentry) + `emailEnviado: false`.
 */
export async function entregarAvisoDeResposta(
  estado: EstadoDoAviso,
  deps: EntregaDeps,
  opcoes: OpcoesDeEntrega = {},
): Promise<ResultadoEntrega> {
  const decisao = decidirEmailDeResposta(estado);
  if (!decisao.enviar) {
    deps.aoPular(decisao.motivo);
    return { emailEnviado: false, tentativas: 0, motivo: decisao.motivo };
  }

  const totalTentativas = opcoes.tentativas ?? SUPPORT_EMAIL_TENTATIVAS;
  const prazoMs = opcoes.prazoMs ?? SUPPORT_EMAIL_TIMEOUT_MS;
  const esperas = backoffDelaysMs(totalTentativas, opcoes.baseBackoffMs);

  let ultimoErro: unknown;
  for (let tentativa = 1; tentativa <= totalTentativas; tentativa += 1) {
    try {
      await comPrazo(deps.enviar, prazoMs);
      return { emailEnviado: true, tentativas: tentativa };
    } catch (erro) {
      ultimoErro = erro;
      const ehUltima = tentativa === totalTentativas;
      if (ehUltima || !ehFalhaTransitoria(erro)) {
        await deps.aoFalhar(erro, { tentativas: tentativa });
        return {
          emailEnviado: false,
          tentativas: tentativa,
          motivo: "falha_no_provedor",
        };
      }
      const espera = esperas[tentativa - 1];
      if (espera) await deps.esperar(espera);
    }
  }

  // Inalcançável (o laço sempre retorna), mas o TS não sabe disso e um
  // `throw` aqui contradiria o "nunca lança" do contrato.
  await deps.aoFalhar(ultimoErro, { tentativas: totalTentativas });
  return { emailEnviado: false, tentativas: totalTentativas, motivo: "falha_no_provedor" };
}
