/**
 * A LISTA DOS MUROS DE ESCRITA DO `zyma_app` — dado puro, sem efeito colateral.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELA MORA NUM ARQUIVO SÓ DELA
 *
 * A lista nasceu dentro de `check-app-write-grants.mts` e foi extraída no
 * fechamento do achado S1 do gate `verificar-seguranca:full` (SPEC-ASSISTENTE-IA
 * sprint 2). O motivo é um só: `check-app-write-grants.mts` FAZ COISAS ao ser
 * carregado — lê `DIRECT_URL`, pode `process.exit(1)`, abre conexão e roda
 * `main()`. Um teste que precise apenas LER a lista não pode importá-lo.
 *
 * E um teste precisa: `test/append-only-tem-muro.test.ts` cobra que toda tabela
 * declarada APPEND-ONLY no `schema.prisma` esteja aqui com UPDATE e DELETE
 * proibidos (AC-2.1.3).
 *
 * ⚠️ A alternativa considerada e RECUSADA foi deixar a lista onde estava e
 * pendurar os efeitos colaterais atrás de um teste de "sou o entrypoint?"
 * (`import.meta.url === argv[1]`). Recusada porque erra para o lado errado: se o
 * teste de entrypoint falhar em algum contexto de execução, o guard vira no-op
 * SILENCIOSO — passa verde sem medir nada. Um arquivo de dado inerte não tem
 * esse modo de falha.
 *
 * ⚠️ ACRESCENTAR TABELA AQUI NÃO FECHA MURO NENHUM. Esta lista é o que se
 * COBRA; quem fecha é o `REVOKE` numa migration nova. As duas coisas andam
 * juntas, e o par "guard reprova antes / passa depois" é a prova de que
 * andaram.
 */

/**
 * As tabelas que o app LÊ e NÃO escreve. Cada uma com o motivo — muro sem motivo
 * é muro que alguém derruba na próxima migration achando que foi engano.
 */
export type TabelaSoLeitura = {
  tabela: string;
  porque: string;
  /**
   * Quais escritas são PROIBIDAS. Ausente = todas (o caso comum). Presente =
   * o app grava alguma coisa aqui legitimamente, e só o resto está fechado.
   */
  proibidos?: readonly ("INSERT" | "UPDATE" | "DELETE")[];
  /**
   * `true` = o app não deve NEM LER. Classe nova, criada no sprint 9.
   *
   * As outras entradas desta lista mantêm SELECT porque o produto depende dele —
   * e o guard REPROVA se ele sumir, para um REVOKE largo demais não derrubar o
   * app em silêncio. Aqui é o contrário: leitura nenhuma é o estado correto, e é
   * a PRESENÇA dela que precisa reprovar.
   */
  semLeitura?: true;
};

export const WRITE_PRIVS = ["INSERT", "UPDATE", "DELETE"] as const;

export const TABELAS_SO_LEITURA: TabelaSoLeitura[] = [
  {
    tabela: "PlanEntitlement",
    porque: "Catálogo de capacidade por plano. Escrita é ato comercial do Admin (D6).",
  },
  {
    tabela: "TenantEntitlementOverride",
    porque: "Exceção negociada por cliente. Escrita é ato comercial do Admin (D6).",
  },
  {
    tabela: "PlanPricing",
    porque:
      "Fronteira de COBRANÇA desde D9.2 — o web resolve a base de preço por aqui. Escrita indevida = preço errado cobrado.",
  },
  {
    tabela: "AiModelPrice",
    porque:
      "Preço que a ZYMA paga ao provedor de IA (SPEC-ASSISTENTE-IA, D111). É a fonte do `costMicros` carimbado em cada linha de `AiCallUsage` — com escrita, o mesmo runtime que CONSOME a IA poderia reescrever o preço do que consumiu, e o número que decide repasse entre sócios passaria a ser editável por quem está sendo medido. Leitura o app PRECISA: é ela que resolve o preço vigente na hora de gravar o consumo.",
  },
  {
    tabela: "AiCallUsage",
    // A DÉCIMA PRIMEIRA, e a terceira da forma "INSERT sim, o resto não" —
    // depois de `SubscriptionEvent` e `TenantCharge`.
    //
    // ⚠️ ESTA ENTRADA CORRIGE UMA EXCLUSÃO QUE ESTAVA ESCRITA AQUI. Até o
    // achado S1 do gate `verificar-seguranca:full` deste sprint, o `porque` do
    // `AiModelPrice` acima terminava com:
    //
    //     ⚠️ `AiCallUsage` NÃO entra nesta lista de propósito — o runtime
    //     GRAVA o próprio consumo, e ali quem isola é a RLS por tenant.
    //
    // A primeira metade é verdadeira e a segunda não sustenta a conclusão. A
    // RLS isola o tenant A do tenant B; ela NÃO impede o tenant A de reescrever
    // ou apagar as PRÓPRIAS linhas — a policy é `USING ("tenantId" =
    // current_setting(...))` com o mesmo predicado no `WITH CHECK`, e tanto o
    // UPDATE quanto o DELETE sobre a própria linha satisfazem os dois. O que o
    // runtime precisa é INSERT, e só.
    //
    // O sprint levantou o muro no DERIVADO (`AiModelPrice`, o preço) e deixou
    // aberto o do DADO (`AiCallUsage`, o consumo) — fechou o caminho longo e
    // deixou o curto. `costMicros` é justamente o número que decide repasse.
    //
    // Medido, não presumido: como `zyma_app`, dentro de uma transação com
    // `app.current_tenant` setado (o que `withTenant` faz), UPDATE e DELETE da
    // própria linha PASSARAM. Fechado por `20260820130200`.
    proibidos: ["UPDATE", "DELETE"],
    porque:
      "Consumo MEDIDO de IA, append-only por declaração do schema (D110/D120: `nasce, nunca é editada nem apagada`). O runtime INSERE a própria linha em caminho de request — isso é esperado, e barrar INSERT quebraria a medição inteira. UPDATE/DELETE não: é a RLS que isola tenant de tenant, e ela não impede a clínica medida de zerar o próprio `costMicros` e apagar a evidência. É o número que dois sócios usam para decidir repasse, e ele vale por não poder ser reescrito por quem está sendo medido. Leitura o app PRECISA: é ela que alimenta o teto de gasto da D113 (sprint 5).",
  },
  {
    tabela: "AiSpendAlert",
    // A DÉCIMA SEGUNDA, e a QUARTA da forma "INSERT sim, o resto não" — depois
    // de `SubscriptionEvent`, `TenantCharge` e `AiCallUsage`.
    //
    // ⚠️ ESTA ENTRADA NASCEU JUNTO COM A TABELA, não por auditoria depois. É a
    // segunda vez que isso acontece neste repositório (a primeira foi
    // `AiModelPrice`), e as duas são do mesmo sprint de SPEC — o que sugere que
    // o que mudou foi o mecanismo, não a disciplina: o
    // `test/append-only-tem-muro.test.ts` COBRA a entrada a partir da palavra
    // "APPEND-ONLY" escrita no `schema.prisma`.
    proibidos: ["UPDATE", "DELETE"],
    porque:
      "O registro de que o teto de gasto de IA foi cruzado num mês (D130/D154), append-only por declaração do schema. O runtime INSERE a linha em caminho de request — é ele que soma o gasto e descobre a travessia —, e barrar INSERT quebraria a feature inteira; o SELECT responde 'este limiar já disparou este mês?'. UPDATE e DELETE abririam o oposto do que a tabela existe para dar: quem pudesse APAGAR a linha de 'já avisei' mandaria o e-mail de novo a cada chamada de IA, e quem pudesse EDITÁ-LA marcaria `emailSent = true` sobre um aviso que nunca saiu. Idempotência que se pode desfazer não é idempotência.",
  },
  {
    tabela: "terms_acceptance",
    // A DÉCIMA SEGUNDA — e a PRIMEIRA que não foi achada por auditoria humana.
    // Quem a achou foi `test/append-only-tem-muro.test.ts`, na primeira vez que
    // rodou, no mesmo dia em que nasceu.
    //
    // ⚠️ A ORIGEM DO GRANT AQUI É OUTRA. Esta tabela vem do `0_init`, ANTES de
    // `20260721000001_app_role_grants` — ela não herdou do `ALTER DEFAULT
    // PRIVILEGES` (que só alcança tabela nova) e sim do `GRANT … ON ALL TABLES
    // IN SCHEMA public` do corpo daquela migration. Mesmo efeito, porta
    // diferente: as onze entradas acima são todas de tabelas nascidas DEPOIS, e
    // por isso a classe parecia ser só sobre tabela nova. Não é.
    //
    // Sem `tenantId` e sem RLS (camada AUTH — o aceite pode preceder a
    // clínica), então o GRANT é a ÚNICA parede: não havia nem a proteção
    // parcial que `AiCallUsage` tinha. Fechada por `20260820130300`.
    proibidos: ["UPDATE", "DELETE"],
    porque:
      "Evidência JURÍDICA de aceite dos Termos/Política (Épico 7, §3.3), com IP e user-agent — e o schema promete: `nova versão publicada ⇒ novo registro (nunca update): a trilha é append-only`. O app INSERE (hook de signup e TermsGate) e LÊ (decide se mostra o gate) — os dois são caminho de request. UPDATE/DELETE não: registro de consentimento vale por não poder ter sido alterado depois pelo runtime que se beneficia dele, mesma régua do TenantCharge numa disputa. Sem tenantId e sem RLS, o GRANT é a única parede.",
  },
  {
    tabela: "Announcement",
    porque:
      "O corpo é renderizado no app de TODA a base (D56). Escrita pelo runtime publicaria para todo mundo sem passar pelo Zod, pela action nem pelo AdminAuditLog — e a trilha é a mitigação declarada do DIV1.",
  },
  {
    tabela: "support_reply_recipient",
    porque:
      "A QUARTA ocorrência, e a primeira que não é tabela: é VIEW, e o ALTER DEFAULT PRIVILEGES alcança view igual. Esta é AUTO-ATUALIZÁVEL pelo Postgres (um FROM, sem agregação), então escrita aqui reescreveria `user.email` — a coluna de LOGIN — por uma porta que não passa por auth, validação nem auditoria. Leitura o app PRECISA: ele chama a mesma recordAdminSupportReply do painel.",
  },
  {
    tabela: "TenantSuspension",
    porque:
      "A QUINTA, e a mais irônica: a RLS isola por tenant, mas a linha de suspensão É do tenant — então RLS não salva. Com escrita, o runtime da clínica SUSPENSA poderia apagar a própria suspensão e voltar a usar o app. Quem impede é a ausência de INSERT/UPDATE/DELETE, não a policy. Leitura o app PRECISA: é ela que alimenta o gate de suspensão (D66) e a exceção do export (D65).",
  },
  {
    tabela: "AdminAuditLog",
    semLeitura: true,
    porque:
      "Trilha de auditoria do que um ADMIN fez (invariante 8 do AGENTS.md: fail-closed, sem recordAdminAudit não há dado). Sem tenantId, sem RLS — o GRANT é o único freio. O runtime da clínica (zyma_app) não lê nem escreve aqui: quem grava e lê é só o painel (owner em dev, zyma_admin em produção, allowlist própria em grant-admin-write.sql). Achado B376, pentest do sprint 6 de SPEC-ADMIN-OPERACAO.",
  },
  {
    tabela: "CompanyCashBalance",
    semLeitura: true,
    porque:
      "Saldo em caixa da Zyma (Sprint 13). Mesma classe do CompanyLedgerEntry: quanto a empresa tem no banco não é assunto do runtime da clínica. A NONA vez que o ALTER DEFAULT PRIVILEGES morde, e a quarta em que nem SELECT pode ficar.",
  },
  {
    tabela: "CompanyCostRule",
    semLeitura: true,
    porque:
      "Custos variáveis da Zyma (Sprint 12). Mesma classe do CompanyLedgerEntry: quanto a empresa paga por consulta não é assunto do runtime da clínica. A OITAVA vez que o ALTER DEFAULT PRIVILEGES morde, e a terceira em que nem SELECT pode ficar.",
  },
  {
    tabela: "CompanyCostTier",
    semLeitura: true,
    porque:
      "As faixas de volume da regra de custo. Sem a regra elas não dizem nada, mas o preço unitário sozinho já é margem exposta — e o app nunca precisou de nenhum dos dois.",
  },
  {
    tabela: "CompanyLedgerEntry",
    semLeitura: true,
    porque:
      "Financeiro DA ZYMA (Sprint 9). A SÉTIMA vez que o ALTER DEFAULT PRIVILEGES morde — e a primeira em que nem SELECT pode ficar. O runtime da clínica não tem nada que ver com a contabilidade da empresa: uma falha de autorização no apps/web que hoje vazaria dado de outra clínica passaria a poder vazar margem, custo e repasse entre sócios. Porta que nunca precisou existir.",
  },
  {
    tabela: "PartnerPayout",
    semLeitura: true,
    porque:
      "Repasse entre sócios. Mesmo raciocínio do CompanyLedgerEntry, e aqui o dado é ainda mais claramente de fora do produto.",
  },
  {
    tabela: "SubscriptionEvent",
    // A SEXTA, e a primeira que NÃO é só-leitura: o webhook do `apps/web` grava
    // aqui, então INSERT é legítimo e barrá-lo quebraria o produto.
    //
    // O que precisa ficar fechado é o par UPDATE/DELETE, e por isso esta entrada
    // existe: sem ela, a tabela não seria verificada por nada, e a promessa de
    // append-only viveria só no texto da migration.
    //
    // Evento que se edita depois não responde "o que aconteceu com esta
    // clínica", que é a única razão de a tabela existir — e ela vai ser lida
    // numa denúncia, onde "o registro pode ter sido alterado" derruba o valor
    // dele inteiro.
    proibidos: ["UPDATE", "DELETE"],
    porque:
      "Registro append-only do que a assinatura fez (Sprint 10). O webhook INSERE — isso é esperado. UPDATE/DELETE não: evento que muda de opinião depois não serve para responder o que aconteceu com a clínica, que é a única razão de a tabela existir.",
  },
  {
    tabela: "TenantCharge",
    // A DÉCIMA, e a segunda da forma "INSERT sim, o resto não": o webhook do
    // `apps/web` grava cada movimentação do cartão, então barrar INSERT quebraria
    // o produto.
    //
    // UPDATE é o privilégio perigoso AQUI, e não por simetria com a tabela de
    // cima. Uma tentativa que falhou continua tendo falhado depois de a fatura
    // ser paga — é esse par que explica ao cliente os dois lançamentos no cartão.
    // Com UPDATE, o runtime da própria clínica poderia reescrever `kind` e virar
    // uma FALHA em SUCESSO (ou o contrário), que é mexer no registro de uma
    // disputa de dinheiro pelo lado de quem está na disputa.
    proibidos: ["UPDATE", "DELETE"],
    porque:
      "Histórico de cobrança por cliente, append-only (Sprint 14). O webhook INSERE — esperado. UPDATE/DELETE não: é o registro que o painel lê numa denúncia de cobrança duplicada, e ele vale por não poder ser reescrito por quem está sendo questionado.",
  },
];
