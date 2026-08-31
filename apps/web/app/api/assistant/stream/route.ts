import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import {
  AssistantStreamRequestSchema,
  podeVerSuperficie,
  superficieExiste,
  usagePeriod,
  type AssistantMessage,
  type AssistantStreamErrorCode,
  type AssistantStreamEvent,
  type PedidoDeContexto,
} from "@repo/contracts";
import { montarEnvelopeDeContexto, montarSystemPrompt } from "@repo/core";
import { lerProposta, withTenant } from "@repo/db";
import { getApiContext } from "@/lib/app-context";
import { consumeAssistantMessage } from "@/lib/ai-quota";
import { formatClinicDateTime } from "@/lib/date-format";
import { captureIssue, log } from "@/lib/observability";
import { rateLimit } from "@/lib/rate-limit";
import { executarLaco } from "@/lib/assistant/loop";
import { avisoDaProposta, detalheDaProposta } from "@/lib/assistant/propostas";
import { buildRegistry } from "@/lib/assistant/registry";
import {
  construirAssistente,
  consumoDaMensagem,
  recusaDaPorta,
} from "@/lib/assistant/service";
import { resolverContexto } from "@/lib/assistant/surfaces";

export const dynamic = "force-dynamic";

/**
 * A PORTA do assistente — SSE (SPEC-ASSISTENTE-IA Sprint 4, feature 4.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A ORDEM DOS GATES É ELA MESMA UM CRITÉRIO (AC-4.2.1)
 *
 *   1. kill-switch ......... `ASSISTANT_DISABLED=1` (D113)
 *   2. teto global ......... gasto da EMPRESA no mês (D113)
 *   3. sessão/suspensão/assento ... `getApiContext()`
 *   4. rate limit .......... por usuário e por clínica
 *   5. franquia ............ `consumeAssistantMessage` (D112)
 *   6. modelo .............. só AQUI o adapter é instanciado
 *
 * A precedência dos dois primeiros nasceu do **B7**: lá o despacho por adapter
 * vinha ANTES da checagem de credencial utilizável, devolvia um cliente sem
 * crédito e derrubava a consulta para FALHOU. A regra que saiu de lá é que o
 * kill-switch tem precedência sobre tudo — inclusive sobre olhar o banco — e que
 * nada se instancia antes de a requisição estar autorizada.
 *
 * ⚠️ DIVERGÊNCIA DECLARADA em relação à letra do AC-4.2.1, decidida pelo dono em
 * 21/08/2026: o critério escreve o rate limit ANTES de sessão/assento/suspensão.
 * Isso é inimplementável como está, porque os baldes do rate limit são POR
 * USUÁRIO e POR CLÍNICA (AC-4.2.4) — não há como chavear por usuário antes de
 * saber quem é o usuário. E quem resolve identidade neste repo é o
 * `getApiContext()`, que resolve e aplica assento/suspensão na mesma chamada,
 * de propósito: o `app-context.ts` documenta o mesmo furo acontecendo DUAS vezes
 * (B79) por alguém ter refeito essas checagens fora da porta.
 *
 * O que se perde é pequeno e está medido: sob enxurrada, paga-se a leitura de
 * `member` e de `TenantSuspension` (duas consultas) antes de recusar. O que se
 * ganha é não reimplementar um guard de segurança no sprint mais perigoso da
 * SPEC.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ NENHUM CORPO DE MENSAGEM SAI DAQUI PARA LOG NEM PARA O SENTRY
 *
 * Invariante 5. O que a pessoa digita pode ser qualquer coisa — inclusive dado
 * clínico que ferramenta nenhuma devolveria. Os logs deste arquivo levam ids,
 * códigos e contagens; nunca `mensagem`, nunca o texto da resposta, nunca o erro
 * cru do provedor.
 */

/** 10 por minuto por PESSOA. A 11ª é recusada (AC-4.2.4). */
const TETO_POR_USUARIO = 10;
/** 40 por minuto por CLÍNICA — a soma de todo mundo dela. */
const TETO_POR_CLINICA = 40;
const JANELA_MS = 60_000;

/**
 * ✅ DÍVIDA FECHADA EM 31/08/2026 (B10, ver D121 em `SPEC-ASSISTENTE-IA`): o
 * rate limit passou a rodar sobre Upstash Redis (`apps/web/lib/rate-limit.ts`)
 * — compartilhado entre TODAS as instâncias, não mais um `Map` por processo.
 * `kind: "write"`/fail-closed: cada turno autorizado aqui dispara uma
 * chamada de modelo que custa dinheiro real — um Upstash fora do ar não pode
 * virar "sem teto de gasto por rajada", mesmo com o teto de gasto GLOBAL
 * (D113, medido no banco) como segunda rede de segurança.
 */
async function excedeuORitmo(
  tenantId: string,
  userId: string,
): Promise<AssistantStreamErrorCode | null> {
  /*
   * ⚠️ O DO USUÁRIO PRIMEIRO, e a ordem importa para o TEXTO que a pessoa vê:
   * quem estourou o próprio teto precisa ouvir "você", não "a clínica". Um 429
   * que culpa a clínica quando o problema é individual manda a pessoa procurar
   * o colega errado.
   */
  if (
    !(await rateLimit(`assistant:u:${userId}`, {
      max: TETO_POR_USUARIO,
      windowMs: JANELA_MS,
      kind: "write",
    }))
  ) {
    return "rate_limited_user";
  }
  if (
    !(await rateLimit(`assistant:t:${tenantId}`, {
      max: TETO_POR_CLINICA,
      windowMs: JANELA_MS,
      kind: "write",
    }))
  ) {
    return "rate_limited_tenant";
  }
  return null;
}

/** Erro antes de o stream abrir: JSON, com o código que a interface lê. */
function recusa(codigo: AssistantStreamErrorCode, status: number): Response {
  return Response.json({ error: codigo }, { status });
}

export async function POST(req: NextRequest): Promise<Response> {
  const periodo = usagePeriod();

  /* ── 1 e 2. Kill-switch e teto global — sem instanciar nada ──────────── */
  const porta = await recusaDaPorta(periodo);
  if (porta) return recusa(porta, 503);

  /* ── 3. Sessão, suspensão e assento (invariante 8) ───────────────────── */
  const auth = await getApiContext();
  if (!auth.ok) return auth.response;
  const { tenantId, userId, memberRole } = auth.ctx;

  /* ── 4. Rate limit ───────────────────────────────────────────────────── */
  const ritmo = await excedeuORitmo(tenantId, userId);
  if (ritmo) return recusa(ritmo, 429);

  const cru: unknown = await req.json().catch(() => null);
  const parsed = AssistantStreamRequestSchema.safeParse(cru);
  if (!parsed.success) return recusa("internal", 400);
  const { threadId: threadPedida, mensagem, superficie } = parsed.data;

  /*
   * ── 4b. A superfície, quando vem, precisa ser VISÍVEL para este papel ──
   *
   * ☠️ AQUI EM CIMA DE PROPÓSITO: ANTES DA FRANQUIA (passo 5). Debitar a
   * mensagem e só então recusar cobraria do usuário um turno que nunca
   * aconteceu, e a franquia é idempotente por `messageId`, não estornável.
   *
   * ☠️ E É A ÚNICA FALHA DE CONTEXTO QUE DERRUBA O TURNO. Todo o resto
   * (`id` inventado, `params` fora do schema, resolvedor que lança) continua
   * caindo para `null` mais abaixo, porque contexto é enfeite útil e superfície
   * com bug não pode tirar o assistente do ar. Autorização não é bug: é
   * resposta. O `AC-6.1.3` pede as duas metades — o botão não renderiza E a
   * rota chamada direto devolve 403 —, e provar só a primeira seria provar que
   * o cliente esconde. Cliente não é trava.
   *
   * ⚠️ `superficieExiste` PRIMEIRO, e a ordem é a mesma do registro: id
   * desconhecido NÃO vira 403, senão o 403 conta que ele existe para alguém.
   * Ele segue adiante e morre como 400 engolido.
   *
   * ⚠️ A tabela consultada aqui é a MESMA que o `<AskAboutButton>` usa para
   * decidir se aparece. É isso que impede as duas respostas de divergirem.
   */
  if (
    superficie &&
    superficieExiste(superficie.id) &&
    !podeVerSuperficie(memberRole, superficie.id)
  ) {
    return recusa("surface_forbidden", 403);
  }

  /*
   * ☠️ O `messageId` É GERADO NO SERVIDOR, e isso é uma trava de dinheiro.
   *
   * Ele é a chave de idempotência da franquia (`consumeAssistantMessage`), e
   * idempotência quer dizer: o mesmo id não debita duas vezes. Se o CLIENTE
   * escolhesse esse id, mandar sempre o mesmo valor daria mensagens de graça
   * para sempre — a primeira debita, todas as outras respondem
   * `already_counted` e passam. O gate viraria decoração, e o sintoma seria uma
   * clínica com consumo alto e franquia intacta.
   *
   * ⚠️ A contrapartida está declarada: a idempotência protege retentativa do
   * SERVIDOR, não do cliente. Uma aba recarregada no meio do stream manda uma
   * mensagem nova e debita de novo. Fechar isso exigiria uma chave de
   * idempotência do cliente que NÃO fosse o `refId` — e isso é feature, não
   * detalhe deste sprint.
   */
  const messageId = randomUUID();

  /* ── 5. Franquia (D112) ──────────────────────────────────────────────── */
  const debito = await consumeAssistantMessage(tenantId, messageId);
  if (!debito.ok) {
    return recusa(
      debito.reason === "no_entitlement" ? "no_entitlement" : "quota_exhausted",
      debito.reason === "no_entitlement" ? 403 : 429,
    );
  }

  /* ── 6. Modelo — e SÓ AQUI o adapter é instanciado ───────────────────── */
  const build = construirAssistente({ budgetExceeded: false });
  if (!build.ok) {
    /*
     * Chegar aqui significa que a porta e este passo discordaram — o que só
     * acontece se a env mudou no meio da requisição, ou se `no_provider_in_prod`.
     * Nos três casos o certo é 503 com o código honesto.
     */
    return recusa(build.reason === "disabled" ? "disabled" : "internal", 503);
  }

  /* ── A conversa ──────────────────────────────────────────────────────── */
  const historico = await abrirConversa({
    tenantId,
    userId,
    threadId: threadPedida,
    mensagem,
    messageId,
  });

  const contextoDaTela = superficie
    ? await resolverContextoSeguro({ tenantId, userId, memberRole, superficie })
    : null;

  const envelope = montarEnvelopeDeContexto({
    memberRole,
    clinica: historico.clinica,
    agora: formatClinicDateTime(new Date()),
    contextoDaTela,
  });

  /*
   * ⚠️ O ENVELOPE VAI COMO PRIMEIRA MENSAGEM DE USUÁRIO, nunca no `system`
   * (D107/D108). Ele carrega data, nome da clínica e cargo — tudo volátil. Um
   * byte volátil no prefixo invalida o cache de prompt de TODA conversa, e o
   * sintoma é o desconto sumir sem nenhum erro aparecer.
   */
  const mensagens: AssistantMessage[] = [
    { role: "user", content: envelope },
    ...historico.mensagens,
  ];

  const encoder = new TextEncoder();
  let abortado = false;
  req.signal.addEventListener("abort", () => {
    abortado = true;
  });

  const stream = new ReadableStream({
    async start(controller) {
      const enviar = (evento: AssistantStreamEvent) => {
        if (abortado) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(evento)}\n\n`));
      };

      enviar({ t: "inicio", threadId: historico.threadId, messageId });

      const resultado = await executarLaco({
        adapter: build.adapter,
        system: montarSystemPrompt(),
        historico: mensagens,
        tools: buildRegistry(memberRole),
        /* ⚠️ `threadId` vem DAQUI, do servidor, e nunca dos argumentos do
         modelo (Sprint 5): é ele que amarra a proposta à conversa certa. */
        ctxFerramenta: { tenantId, userId, memberRole, threadId: historico.threadId },
        consumo: consumoDaMensagem(tenantId, messageId),
        onEvento: (evento) => {
          if (evento.tipo === "ferramenta") {
            enviar({ t: "passo", passo: evento.passo, ferramenta: evento.nome });
          } else if (evento.tipo === "texto") {
            enviar({ t: "texto", texto: evento.texto });
          } else if (evento.tipo === "erro") {
            enviar({ t: "erro", codigo: codigoDoErro(evento.reason) });
          }
        },
      });

      /*
       * ☠️ A RESPOSTA É PERSISTIDA MESMO INCOMPLETA (AC-4.2.6).
       *
       * O provedor caiu no meio, o usuário já leu meia resposta na tela, e essa
       * meia resposta NÃO pode sumir quando ele recarregar: sumir é pior que o
       * erro, porque ele fica sem saber se o que leu valia. Vai para o banco com
       * `incomplete: true`, e a interface mostra a tarja.
       *
       * ⚠️ A gravação vem DEPOIS do evento de erro de propósito: o usuário vê o
       * erro na hora, e a persistência (que pode demorar) não atrasa isso.
       */
      /*
       * ═══════════════════════════════════════════════════════════════════════
       * ☠️ SE A GRAVAÇÃO FALHAR, A RESPOSTA NA TELA SOBREVIVE — B404
       *
       * Sem este `try/catch` a exceção escapava do `start()` do
       * `ReadableStream`: `controller.close()` nunca rodava, o evento `fim`
       * nunca chegava, e no cliente o `catch` de `use-conversa.ts` fazia
       * `parcial: null` — **o texto que a pessoa acabou de ler desaparecia da
       * tela**, virando um erro genérico. Nada persistia, a franquia já tinha
       * sido debitada, e a exceção acontecia ANTES do `captureIssue`: a falha
       * era invisível nas duas pontas.
       *
       * ⚠️ É exatamente o dano que o **AC-4.2.6** existe para impedir, com
       * outra causa. O critério cobre o PROVEDOR caindo; o BANCO caindo no
       * mesmo ponto produzia o mesmo estrago e não era coberto por critério
       * nem por teste. O comentário logo acima já dizia por quê: *"sumir é pior
       * que o erro, porque ele fica sem saber se o que leu valia"*.
       *
       * O `fim` sai com `guardada: false`, e é a interface que conta à pessoa
       * que aquela resposta não vai estar lá quando ela voltar.
       * ═══════════════════════════════════════════════════════════════════════
       */
      let idDaResposta: string | null = null;
      let falhaAoGravar: unknown = null;
      try {
        idDaResposta = await gravarResposta({
          tenantId,
          threadId: historico.threadId,
          texto: resultado.texto,
          incompleta: resultado.incompleta,
          passos: resultado.passos,
        });
      } catch (erro) {
        falhaAoGravar = erro;
      }

      /*
       * ☠️ OS CARTÕES SÃO MONTADOS DO BANCO, não do que passou pela conversa
       * (Sprint 5, D104). O laço devolve só os IDs; a linha é a fonte do resumo
       * e do prazo — a mesma disciplina do `AC-5.2.3`, onde os argumentos que a
       * confirmação executa também vêm da linha e não do cliente.
       *
       * ⚠️ Uma leitura por proposta, e propostas são raras (a maioria das
       * perguntas só lê). Falha aqui NÃO derruba o turno: a resposta que a
       * pessoa já leu vale mais que o cartão, e a proposta continua no banco.
       */
      const propostas = (
        await Promise.all(
          resultado.propostasCriadas.map(async (id) => {
            try {
              const p = await lerProposta(tenantId, id, new Date());
              if (!p || p.estado !== "PENDING") return null;
              return {
                propostaId: p.id,
                tool: p.tool,
                resumo: p.resumo,
                expiraEmISO: p.expiresAt.toISOString(),
                aviso: avisoDaProposta(p.tool),
                /* ☠️ Do BANCO para a TELA, sem passar pelo modelo: nome inteiro
                   e contato de um cadastro. O `resumo`, que o modelo vê, leva só
                   o primeiro nome (D132). */
                detalhe: detalheDaProposta(p.tool, p.args),
              };
            } catch (erro) {
              log.assistant.warn("proposta não pôde ser lida para o cartão", {
                tenantId,
                erro: erro instanceof Error ? erro.name : "desconhecido",
              });
              return null;
            }
          }),
        )
      ).filter((p) => p !== null);

      enviar({
        t: "fim",
        messageId: idDaResposta,
        incompleta: resultado.incompleta,
        passos: resultado.passos,
        /* ⚠️ Só aparece quando é FALSO. Um campo sempre presente convidaria a
           interface a mostrar "guardada ✓" no caminho feliz, que é ruído. */
        ...(falhaAoGravar ? { guardada: false as const } : {}),
        /* B409 — só quando há o que avisar; campo sempre presente vira ruído. */
        ...(resultado.horariosSuspeitos.length > 0
          ? { horariosSuspeitos: [...resultado.horariosSuspeitos] }
          : {}),
        /* Só quando há o que confirmar; campo sempre presente vira ruído. */
        ...(propostas.length > 0 ? { propostas } : {}),
      });

      /*
       * ☠️ E A OPERAÇÃO ENXERGA. Sem isto a única pessoa que sabia da falha era
       * quem estava olhando a tela — e essa pessoa não abre chamado sobre uma
       * resposta que ela leu inteira.
       */
      if (falhaAoGravar) {
        void captureIssue(
          log.assistant,
          "assistente: a resposta foi entregue e NÃO foi gravada",
          new Error("assistant.persistencia_falhou"),
          { tenantId, threadId: historico.threadId, passos: resultado.passos },
        );
      }

      /*
       * ⚠️ SÓ IDS, CÓDIGOS E CONTAGENS. Nada de `mensagem`, nada do texto da
       * resposta, nada do erro cru do provedor — invariante 5, e este é o ponto
       * do produto onde o corpo da conversa está mais à mão.
       */
      /*
       * ⚠️ O CAMPO CHAMA `reason` E NÃO `erro`, e a escolha é do scrubbing.
       *
       * A allowlist de `scrubContext` deixa passar `reason`; `erro` não está
       * nela, e o primeiro exercício ponta a ponta imprimiu literalmente
       * `erro=[removido]` — um log operacional que não responde a própria
       * pergunta.
       *
       * ☠️ E a saída NÃO foi acrescentar `erro` à allowlist: é um nome genérico
       * demais. Allowlistado, ele convida a próxima pessoa a escrever
       * `erro: excecao` ali — e aí a mensagem inteira do provedor, que pode
       * carregar nome de paciente, passa pelo filtro com autorização.
       * `reason` já está na lista, significa exatamente isto (a CLASSE da
       * falha), e foi vetado quando entrou.
       */
      log.assistant.info("turno do assistente", {
        tenantId,
        threadId: historico.threadId,
        passos: resultado.passos,
        incompleta: resultado.incompleta,
        reason: resultado.erro,
      });

      /*
       * ☠️ FALHA DE PROVEDOR ESCALA PARA O SENTRY — e é justamente por escalar
       * que ela é perigosa (AC-4.2.7, invariante 5).
       *
       * O turno que falhou é o que mais convida a "mandar o contexto junto para
       * facilitar a depuração": a pergunta, o histórico, a resposta parcial. É o
       * ponto do produto onde o corpo da conversa está mais à mão — e o Sentry é
       * um terceiro.
       *
       * O que vai é: um `Error` de mensagem NOSSA, com a CLASSE da falha, mais
       * ids e contagens. Nada do que a pessoa digitou, nada do que a assistente
       * respondeu, nada do erro cru do provedor — que os adapters já se recusam
       * a propagar, inclusive pelo `cause`, que o Sentry serializa.
       *
       * ⚠️ `assistant-sentry-scrub.test.ts` inspeciona o que SERIA enviado, com
       * o transporte dublado. Não é conferência de olho.
       */
      if (resultado.erro) {
        void captureIssue(
          log.assistant,
          `assistente: turno falhou (${resultado.erro})`,
          new Error(`assistant.${resultado.erro}`),
          {
            tenantId,
            threadId: historico.threadId,
            passos: resultado.passos,
            incompleta: resultado.incompleta,
          },
        );
      }

      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      /* Sem buffering do proxy: SSE que chega em bloco não é streaming. */
      "X-Accel-Buffering": "no",
    },
  });
}

/** `AssistantFailure` do laço → o código que a interface lê. */
function codigoDoErro(reason: string): AssistantStreamErrorCode {
  if (reason === "context_too_long") return "context_too_long";
  /*
   * ☠️ NÃO cai no `provider` de baixo, e a diferença é o produto inteiro (D158):
   * `provider` diz "tente de novo", e este é o caso em que tentar de novo falha
   * idêntico. Deixá-lo no balde grosso manteria o defeito que a B421 revelou —
   * a pessoa insistindo para sempre — mesmo com a classificação já consertada
   * no adapter.
   */
  if (reason === "pedido_invalido") return "pedido_invalido";
  /*
   * Todo o resto vira `provider`. ⚠️ Deliberadamente GROSSO: `rate_limited` do
   * PROVEDOR, `timeout` e `unavailable` são a mesma coisa para quem está do
   * outro lado da tela — "não deu, tente de novo". Distinguir aqui só serviria
   * para vazar detalhe de operação para o navegador.
   */
  return reason === "unconfigured" ? "internal" : "provider";
}

/**
 * Abre (ou continua) a conversa e grava a pergunta.
 *
 * ⚠️ A thread pedida é conferida CONTRA O TENANT antes de ser usada. O RLS já
 * impediria a leitura de outra clínica, mas um `threadId` de outra clínica
 * precisa virar "conversa nova" e não erro — e é aqui que isso é decidido, em
 * vez de o `findFirst` devolver `null` e alguém tratar como falha.
 */
async function abrirConversa(params: {
  tenantId: string;
  userId: string;
  threadId: string | null;
  mensagem: string;
  messageId: string;
}): Promise<{ threadId: string; clinica: string; mensagens: AssistantMessage[] }> {
  const { tenantId, userId, threadId, mensagem, messageId } = params;

  return withTenant(tenantId, async (tx) => {
    const clinica =
      (await tx.organization.findUnique({ where: { id: tenantId }, select: { name: true } }))
        ?.name ?? "sua clínica";

    const existente = threadId
      ? await tx.assistantThread.findFirst({
          where: { id: threadId, tenantId, userId },
          select: { id: true },
        })
      : null;

    const thread =
      existente ??
      (await tx.assistantThread.create({
        data: {
          tenantId,
          userId,
          /* O título é a pergunta encurtada — a lista de histórico o mostra. */
          title: mensagem.slice(0, 80),
        },
        select: { id: true },
      }));

    const anteriores = existente
      ? await tx.assistantMessage.findMany({
          where: { tenantId, threadId: thread.id },
          orderBy: { createdAt: "asc" },
          select: { role: true, content: true },
        })
      : [];

    await tx.assistantMessage.create({
      data: { id: messageId, tenantId, threadId: thread.id, role: "user", content: mensagem },
      select: { id: true },
    });

    /*
     * ⚠️ Só `user` e `assistant` voltam ao provedor. As linhas de ferramenta não
     * são persistidas (o histórico guarda a CONVERSA, não o rascunho dela), e
     * mandar um `tool` sem o `assistant` que o pediu seria um 400 — a mesma
     * borda que o truncamento do laço conserta.
     */
    const mensagens: AssistantMessage[] = [
      ...anteriores.map((m) =>
        m.role === "assistant"
          ? ({ role: "assistant", content: m.content } as const)
          : ({ role: "user", content: m.content } as const),
      ),
      { role: "user", content: mensagem },
    ];

    return { threadId: thread.id, clinica, mensagens };
  });
}

/** Grava a resposta e devolve o id dela. */
async function gravarResposta(params: {
  tenantId: string;
  threadId: string;
  texto: string;
  incompleta: boolean;
  passos: number;
}): Promise<string> {
  const { tenantId, threadId, texto, incompleta, passos } = params;
  return withTenant(tenantId, async (tx) => {
    const linha = await tx.assistantMessage.create({
      data: {
        tenantId,
        threadId,
        role: "assistant",
        content: texto,
        incomplete: incompleta,
        toolSteps: passos,
      },
      select: { id: true },
    });
    /* A lista de histórico ordena por `updatedAt` — sem isto a conversa que
       acabou de receber resposta afundaria na lista. */
    await tx.assistantThread.update({
      where: { id: threadId },
      data: { updatedAt: new Date() },
    });
    return linha.id;
  });
}

/**
 * Resolve o contexto da tela, e NUNCA deixa isso derrubar a conversa.
 *
 * O contexto é um enfeite útil (D108): sem ele a assistente responde igual, só
 * sem saber de onde a pessoa perguntou. Com ele derrubando a rota, uma
 * superfície com bug tiraria o assistente do ar inteiro.
 */
async function resolverContextoSeguro(entrada: {
  tenantId: string;
  userId: string;
  memberRole: string;
  superficie: PedidoDeContexto;
}): Promise<string | null> {
  try {
    /*
     * ☠️ O PEDIDO INTEIRO VAI ADIANTE, `params` INCLUSO (D148). Esta linha já
     * passou `params: {}` literal, e o estrago era invisível: o `.strict()` de
     * `financeiro.resumo` exige `periodo`, o `safeParse` reprovava, o `catch`
     * de baixo nem era acionado (o resolvedor devolve `ok:false`, não lança) e
     * a conversa seguia SEM contexto, com tudo verde. Quem for "simplificar"
     * isto de novo, saiba o que está apagando.
     */
    const r = await resolverContexto(
      { tenantId: entrada.tenantId, userId: entrada.userId, memberRole: entrada.memberRole },
      entrada.superficie,
    );
    return r.ok ? r.texto : null;
  } catch {
    log.assistant.warn("contexto de tela não resolveu — a conversa segue sem ele", {
      tenantId: entrada.tenantId,
      superficie: entrada.superficie.id,
    });
    return null;
  }
}
