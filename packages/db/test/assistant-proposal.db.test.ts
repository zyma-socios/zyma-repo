import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "../src/index";
import {
  criarProposta,
  lerProposta,
  rejeitarPropostaPendente,
  tomarPropostaPendente,
} from "../src/assistant-proposal";

/**
 * A PROPOSTA DE ESCRITA, CONTRA O BANCO DE VERDADE (SPEC-ASSISTENTE-IA Sprint 5,
 * feature 5.1 — D104).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTES CASOS NÃO PODEM SER UNITÁRIOS
 *
 * Os três acceptance criteria da 5.1 afirmam coisas que só o Postgres decide:
 *
 *   · `AC-5.1.1` — a POLICY, o ÍNDICE e a FK COMPOSTA existem no catálogo. Um
 *     dublê confirmaria a forma que EU escrevi, e a lição da `ClientePurga`
 *     (sprint 4) é exatamente essa: tinha teste, tinha dublê, e descrevia um
 *     cliente que não compila.
 *   · `AC-5.1.2` — a expiração é lida do RELÓGIO contra a linha gravada.
 *   · `AC-5.1.3` — duas confirmações PARALELAS param em uma. Isso é travamento
 *     de linha real; `Promise.all` sobre um mock prova a ordem do event loop e
 *     mais nada.
 *
 * ☠️ **A FK COMPOSTA É O CORAÇÃO DESTE ARQUIVO.** A checagem de integridade
 * referencial do Postgres NÃO passa pela RLS: com FK simples (`threadId` → `id`)
 * a policy aprova (a linha vai carimbada com o tenant de quem escreve) e a FK
 * aprova (ela enxerga a thread do outro tenant), e a escrita cross-tenant passa
 * pelo MEIO das duas travas legítimas. Foi medido na `AssistantMessage` no
 * sprint 4, contra o banco; nenhuma leitura de código tinha pegado.
 *
 * Roda só com RUN_DB_TESTS=1 — sem a variável é SKIPPED, e skip não prova nada:
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */
const A = randomUUID();
const B = randomUUID();
const USER_A = randomUUID();
const USER_B = randomUUID();

/** Marca destes dados, para o teardown não tocar em nada mais. */
const MARCA = `prop-teste-${randomUUID().slice(0, 8)}`;

/** Relógio fixo dos casos. Nada aqui lê `Date.now()` — ver o docblock do unitário. */
const AGORA = new Date("2026-08-23T14:00:00.000Z");
const DAQUI_A_POUCO = new Date("2026-08-23T14:10:00.000Z");
const JA_VENCEU = new Date("2026-08-23T13:50:00.000Z");

let threadAId = "";
let threadBId = "";

/**
 * Cliente com BYPASSRLS (`DIRECT_URL`), para o teardown e para as guardas
 * anti-vácuo — conferir que a linha que o teste diz estar escondida EXISTE.
 */
const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

async function criarThread(tenantId: string, userId: string): Promise<string> {
  const id = randomUUID();
  await withTenant(tenantId, (tx) => tx.$executeRaw`
    INSERT INTO "AssistantThread" ("id","tenantId","userId","title","updatedAt")
    VALUES (${id}, ${tenantId}, ${userId}, ${MARCA}, now())
  `);
  return id;
}

/** Uma proposta pendente de agendamento, do jeito que o executor da 5.2 vai gravar. */
async function propostaPendente(
  tenantId: string,
  threadId: string,
  userId: string,
  expiraEm: Date = DAQUI_A_POUCO,
): Promise<string> {
  const { id } = await criarProposta(tenantId, {
    threadId,
    userId,
    tool: "agendar_consulta",
    args: { pacienteId: "pac-1", profissionalId: "prof-1", inicio: "2026-08-27T17:00:00.000Z" },
    resumo: `${MARCA} — retorno de Maria com Dr. João, quinta às 14h`,
    expiresAt: expiraEm,
  });
  return id;
}

describe.skipIf(!process.env.RUN_DB_TESTS)("AssistantProposal (Sprint 5, feature 5.1)", () => {
  beforeAll(async () => {
    await prisma.organization.createMany({
      data: [
        { id: A, name: "Clínica A", slug: `pr-a-${A.slice(0, 8)}` },
        { id: B, name: "Clínica B", slug: `pr-b-${B.slice(0, 8)}` },
      ],
    });
    threadAId = await criarThread(A, USER_A);
    threadBId = await criarThread(B, USER_B);
  });

  afterAll(async () => {
    // As propostas caem por cascade junto com as threads (FK composta).
    await owner.$executeRaw`DELETE FROM "AssistantThread" WHERE "title" = ${MARCA}`;
    await prisma.organization.deleteMany({ where: { id: { in: [A, B] } } });
    await owner.$disconnect();
    await prisma.$disconnect();
  });

  /* ══ AC-5.1.1 — a migration cumpriu o que promete ═══════════════════════ */

  it("a tabela tem RLS habilitada, FORÇADA e a policy de tenant @spec:AC-5.1.1", async () => {
    /*
     * FORCE é obrigatório e não é detalhe: o owner ignora RLS por padrão, e as
     * migrations rodam como owner. Sem FORCE a policy existe e não vale para
     * quem mais importa nos scripts de manutenção.
     */
    const [flags] = await owner.$queryRaw<{ rls: boolean; forcada: boolean }[]>`
      SELECT relrowsecurity AS rls, relforcerowsecurity AS forcada
        FROM pg_class WHERE relname = 'AssistantProposal'
    `;
    expect(flags).toEqual({ rls: true, forcada: true });

    const policies = await owner.$queryRaw<{ policyname: string }[]>`
      SELECT policyname FROM pg_policies WHERE tablename = 'AssistantProposal'
    `;
    expect(policies.map((p) => p.policyname)).toContain("tenant_isolation");
  });

  it("☠️ o índice (state, expiresAt) está NO BANCO, não num TODO @spec:AC-5.1.1", async () => {
    /*
     * O caso alternativo da 5.1 diz o porquê: sem ele a varredura de expiradas
     * vira scan de tabela conforme a base cresce. Índice prometido em comentário
     * é índice que não existe — quem responde é o catálogo.
     */
    const indices = await owner.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes WHERE tablename = 'AssistantProposal'
    `;
    const daVarredura = indices.filter(
      (i) => /\("?state"?[^)]*"?expiresAt"?/i.test(i.indexdef),
    );
    expect(daVarredura.length).toBeGreaterThan(0);
  });

  it("a tabela nasce GRAVÁVEL pelo zyma_app, e isso é decisão @spec:AC-5.1.1", async () => {
    /*
     * ⚠️ Aqui o grant de escrita é o CERTO — quem grava a proposta é o runtime
     * da clínica, a cada proposta. Compare com `AiModelPrice`, que nasceu
     * gravável e teve o muro levantado na migration seguinte. O caso existe para
     * o grant ser DECISÃO e não acidente do `ALTER DEFAULT PRIVILEGES`.
     */
    const [privs] = await owner.$queryRaw<{ ins: boolean; upd: boolean }[]>`
      SELECT has_table_privilege('zyma_app', '"AssistantProposal"', 'INSERT') AS ins,
             has_table_privilege('zyma_app', '"AssistantProposal"', 'UPDATE') AS upd
    `;
    expect(privs).toEqual({ ins: true, upd: true });
  });

  it("☠️ FK COMPOSTA: A não grava proposta dentro da thread de B @spec:AC-5.1.1", async () => {
    /*
     * ☠️ O FURO QUE A FK SIMPLES DEIXAVA. A linha vai carimbada como tenant A
     * (a policy aprova) apontando para a thread de B (a FK simples aprovaria,
     * porque integridade referencial não passa por RLS). Com o par
     * (threadId, tenantId) o banco procura `(thread-de-B, tenant-A)` e não acha.
     *
     * ⚠️ A asserção é sobre RECUSA DO BANCO, não sobre a camada: por isso o
     * INSERT é cru. Ir pelo repositório testaria a minha validação, que é
     * justamente a que não se pode confiar aqui.
     */
    const inserir = (threadId: string) =>
      withTenant(A, (tx) => tx.$executeRaw`
        INSERT INTO "AssistantProposal"
          ("id","tenantId","threadId","userId","tool","args","resumo","state","expiresAt")
        VALUES (${randomUUID()}, ${A}, ${threadId}, ${USER_A}, 'agendar_consulta',
                '{}'::jsonb, ${MARCA}, 'PENDING'::"AssistantProposalState", ${DAQUI_A_POUCO})
      `);

    /*
     * ☠️ A RECUSA É NOMEADA, e não um `toThrow()` pelado. Um `toThrow()` vazio
     * passa com QUALQUER erro — inclusive um erro de sintaxe meu no próprio
     * INSERT —, e aí o caso anunciaria "a FK barrou" enquanto mediria a minha
     * digitação. `23503` é violação de chave estrangeira no Postgres.
     */
    await expect(inserir(threadBId)).rejects.toThrow(
      /23503|foreign key constraint|AssistantProposal_threadId_tenantId_fkey/i,
    );

    /*
     * CONTROLE POSITIVO — a metade que faz o caso acima significar alguma coisa.
     * O MESMO comando, mudando só a thread para a de A, PASSA. Sem isto, um
     * INSERT malformado daria o mesmo vermelho e ninguém saberia.
     */
    await expect(inserir(threadAId)).resolves.toBe(1);

    // Guarda anti-vácuo: a thread de B existe mesmo — a recusa é da FK, não de
    // um id inventado que não casaria com nada de qualquer jeito.
    const [existe] = await owner.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM "AssistantThread" WHERE "id" = ${threadBId}
    `;
    expect(Number(existe?.n)).toBe(1);
  });

  it("A não enxerga a proposta de B nem pedindo pelo id @spec:AC-5.1.1", async () => {
    const daB = await propostaPendente(B, threadBId, USER_B);

    // Anti-vácuo primeiro: a linha existe no banco.
    const [gravada] = await owner.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM "AssistantProposal" WHERE "id" = ${daB}
    `;
    expect(Number(gravada?.n)).toBe(1);

    // E some para A — vazio, não erro: "sem permissão" confirmaria que existe.
    expect(await lerProposta(A, daB, AGORA)).toBeNull();
  });

  /* ══ AC-5.1.2 — a expiração é do relógio ════════════════════════════════ */

  it("☠️ proposta vencida é EXPIRED na LEITURA, sem varredura nenhuma @spec:AC-5.1.2", async () => {
    const id = await propostaPendente(A, threadAId, USER_A, JA_VENCEU);

    // O estado GRAVADO continua PENDING — ninguém passou por lá.
    const [linha] = await owner.$queryRaw<{ state: string }[]>`
      SELECT "state"::text AS state FROM "AssistantProposal" WHERE "id" = ${id}
    `;
    expect(linha?.state).toBe("PENDING");

    const lida = await lerProposta(A, id, AGORA);
    expect(lida?.estado).toBe("EXPIRED");
  });

  it("proposta vencida NÃO é tomada, e o estado gravado não muda @spec:AC-5.1.2", async () => {
    const id = await propostaPendente(A, threadAId, USER_A, JA_VENCEU);

    const r = await tomarPropostaPendente(A, id, AGORA);
    expect(r).toEqual({ ok: false, motivo: "expirada" });

    /*
     * ☠️ A SEGUNDA METADE DO CASO, e é ela que separa isto de um teste que só
     * olha "respondeu?". A B415 apagou zero linhas devolvendo 200; aqui o
     * análogo seria recusar a tomada e ainda assim carimbar a linha.
     */
    const [depois] = await owner.$queryRaw<{ state: string; confirmedAt: Date | null }[]>`
      SELECT "state"::text AS state, "confirmedAt" FROM "AssistantProposal" WHERE "id" = ${id}
    `;
    expect(depois?.state).toBe("PENDING");
    expect(depois?.confirmedAt).toBeNull();
  });

  it("☠️ a leitura devolve a LINHA INTEIRA, não meia proposta @spec:AC-5.1.2", async () => {
    /*
     * ☠️ ESTE CASO NASCEU DE UMA MUTAÇÃO QUE SOBREVIVEU. O sensor de
     * discriminação virou `select: { resumo: true }` em `false` — e a suíte
     * deste pacote continuou verde, seis vezes seguidas, uma por campo.
     *
     * O que uma projeção mutilada produz não é erro: é `undefined` no lugar de
     * um campo, e o sintoma aparece longe — o cartão renderiza o resumo VAZIO e
     * a pessoa confirma uma ação que ela não conseguiu ler. Falha silenciosa em
     * superfície de decisão é o pior desfecho deste sprint inteiro.
     *
     * ⚠️ Os valores esperados vêm do que foi GRAVADO logo acima, não de uma
     * constante escrita à parte: é o dado voltando, não a minha crença sobre ele.
     */
    const id = await propostaPendente(A, threadAId, USER_A);
    const lida = await lerProposta(A, id, AGORA);

    expect(lida).toMatchObject({
      id,
      threadId: threadAId,
      userId: USER_A,
      tool: "agendar_consulta",
      estado: "PENDING",
      resultRef: null,
      motivo: null,
    });
    expect(lida?.resumo).toContain(MARCA);
    expect(lida?.args).toMatchObject({ pacienteId: "pac-1", profissionalId: "prof-1" });
    expect(lida?.expiresAt.toISOString()).toBe(DAQUI_A_POUCO.toISOString());
  });

  /* ══ AC-5.1.3 — a transição é condicional NO UPDATE ═════════════════════ */

  it("☠️ duas tomadas PARALELAS: exatamente uma passa @spec:AC-5.1.3", async () => {
    const id = await propostaPendente(A, threadAId, USER_A);

    const [r1, r2] = await Promise.all([
      tomarPropostaPendente(A, id, AGORA),
      tomarPropostaPendente(A, id, AGORA),
    ]);

    const passaram = [r1, r2].filter((r) => r.ok);
    const recusadas = [r1, r2].filter((r) => !r.ok);
    expect(passaram.length).toBe(1);
    expect(recusadas.length).toBe(1);
    expect(recusadas[0]).toEqual({ ok: false, motivo: "ja_decidida" });

    /*
     * ⚠️ E o que a segunda recebe de volta é a razão de a 5.2 poder devolver
     * 409 sem consultar nada: `ja_decidida` já é a resposta. O mapeamento para
     * o código HTTP mora na action (AC-5.2.*), não aqui.
     */
    const [depois] = await owner.$queryRaw<{ state: string; confirmedAt: Date | null }[]>`
      SELECT "state"::text AS state, "confirmedAt" FROM "AssistantProposal" WHERE "id" = ${id}
    `;
    expect(depois?.state).toBe("CONFIRMED");
    expect(depois?.confirmedAt).not.toBeNull();
  });

  it("a tomada devolve os ARGUMENTOS DO BANCO, e é ela que a action executa @spec:AC-5.1.3", async () => {
    /*
     * ⚠️ Este caso existe aqui, na 5.1, porque é a primitiva que sustenta o
     * `AC-5.2.3`: quem confirma não RECEBE argumentos, ele os LÊ. Se a tomada
     * devolvesse só um booleano, a action precisaria de outra fonte — e a única
     * outra fonte possível é o cliente.
     */
    const id = await propostaPendente(A, threadAId, USER_A);
    const r = await tomarPropostaPendente(A, id, AGORA);

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    /* O id volta junto: é por ele que o chamador amarra o resultado à linha. */
    expect(r.proposta.id).toBe(id);
    expect(r.proposta.tool).toBe("agendar_consulta");
    expect(r.proposta.args).toMatchObject({ pacienteId: "pac-1", profissionalId: "prof-1" });
  });

  it("tomada sequencial: a segunda vez é `ja_decidida` e não reexecuta @spec:AC-5.1.3", async () => {
    const id = await propostaPendente(A, threadAId, USER_A);

    const primeira = await tomarPropostaPendente(A, id, AGORA);
    const segunda = await tomarPropostaPendente(A, id, AGORA);

    expect(primeira.ok).toBe(true);
    expect(segunda).toEqual({ ok: false, motivo: "ja_decidida" });
  });

  /* ══ A REJEIÇÃO PELA PESSOA (o outro botão do cartão, AC-5.3.3) ═══════ */

  it("☠️ rejeitar fecha a proposta, e a SEGUNDA rejeição não passa @spec:AC-5.1.3", async () => {
    /*
     * ☠️ ESTE BLOCO INTEIRO NASCEU DE UMA MUTAÇÃO QUE SOBREVIVEU: o sensor
     * virou `r.count === 1` em `!==` e a suíte não percebeu, porque a rejeição
     * nunca tinha sido exercitada contra o banco — só contra o dublê do cartão.
     *
     * ⚠️ E o que a mutação faria na vida real é o pior dos dois lados: a
     * rejeição que FUNCIONOU responderia "não deu", e a que não funcionou
     * responderia "pronto". A pessoa aperta "rejeitar", lê que não deu certo, e
     * a proposta está fechada — ou o contrário, que é ainda pior.
     */
    const id = await propostaPendente(A, threadAId, USER_A);

    const primeira = await rejeitarPropostaPendente(A, id, "Você rejeitou.", AGORA);
    expect(primeira).toEqual({ ok: true });

    const [depois] = await owner.$queryRaw<{ state: string; motivo: string | null }[]>`
      SELECT "state"::text AS state, "motivo" FROM "AssistantProposal" WHERE "id" = ${id}
    `;
    expect(depois?.state).toBe("REJECTED");
    expect(depois?.motivo).toBe("Você rejeitou.");

    /* Duas abas, dois cliques: a segunda não acha mais nada PENDING. */
    const segunda = await rejeitarPropostaPendente(A, id, "Você rejeitou.", AGORA);
    expect(segunda).toEqual({ ok: false });
  });

  it("proposta VENCIDA não é rejeitável — o relógio já decidiu @spec:AC-5.1.2", async () => {
    /*
     * Rejeitar uma proposta vencida gravaria uma decisão sobre algo que já
     * estava decidido, e o `motivo` passaria a mentir sobre o que aconteceu.
     */
    const id = await propostaPendente(A, threadAId, USER_A, JA_VENCEU);
    expect(await rejeitarPropostaPendente(A, id, "Você rejeitou.", AGORA)).toEqual({ ok: false });

    const [linha] = await owner.$queryRaw<{ state: string }[]>`
      SELECT "state"::text AS state FROM "AssistantProposal" WHERE "id" = ${id}
    `;
    expect(linha?.state).toBe("PENDING");
  });

  it("confirmada não pode ser rejeitada depois @spec:AC-5.1.3", async () => {
    /* A ordem importa: o que já virou consulta na agenda não desaparece porque
       alguém apertou "rejeitar" na aba que ficou aberta. */
    const id = await propostaPendente(A, threadAId, USER_A);
    expect((await tomarPropostaPendente(A, id, AGORA)).ok).toBe(true);
    expect(await rejeitarPropostaPendente(A, id, "Você rejeitou.", AGORA)).toEqual({ ok: false });
  });

  it("☠️ B não rejeita a proposta de A: a RLS barra antes @spec:AC-5.1.3", async () => {
    const daA = await propostaPendente(A, threadAId, USER_A);
    expect(await rejeitarPropostaPendente(B, daA, "Você rejeitou.", AGORA)).toEqual({ ok: false });

    const [linha] = await owner.$queryRaw<{ state: string }[]>`
      SELECT "state"::text AS state FROM "AssistantProposal" WHERE "id" = ${daA}
    `;
    expect(linha?.state).toBe("PENDING");
  });

  it("☠️ B não toma a proposta de A: a RLS barra antes de qualquer lógica @spec:AC-5.1.3", async () => {
    const daA = await propostaPendente(A, threadAId, USER_A);

    const r = await tomarPropostaPendente(B, daA, AGORA);
    expect(r).toEqual({ ok: false, motivo: "nao_encontrada" });

    /*
     * ☠️ `nao_encontrada` e não `sem_permissao`, de propósito: a segunda
     * CONFIRMA que a proposta existe, e é isso que não se pode revelar. Mesmo
     * desenho do `null` da `ficha_do_paciente` (AC-3.2.7).
     *
     * E a guarda que impede este caso de passar por vácuo: pelo owner, a linha
     * está lá e continua PENDING.
     */
    const [depois] = await owner.$queryRaw<{ state: string }[]>`
      SELECT "state"::text AS state FROM "AssistantProposal" WHERE "id" = ${daA}
    `;
    expect(depois?.state).toBe("PENDING");
  });
});
