/**
 * O PLAYBOOK TÉCNICO DO SUPORTE (Sprint 15).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ISTO É CÓDIGO, E NÃO UM `.md`
 *
 * A primeira entrega deste sprint foi um markdown. O dono devolveu com a frase
 * que decide: *"isso não fica acessível para quem acessa o admin"*. Está certo —
 * quem responde o chamado está no painel, não no repositório, e um documento que
 * exige `git clone` para ser lido é um documento que ninguém abre. O escopo do
 * sprint pedia, com todas as letras, que o roteiro fosse achado **na hora**.
 *
 * Como dado, ele ganha três coisas que o markdown não tinha:
 *
 *   1. **Chega na tela** — o botão "Playbook" na fila do suporte e no chamado
 *      abre a gaveta com isto dentro.
 *   2. **É verificável** — cada sintoma carrega `provas`: afirmações sobre o
 *      CÓDIGO que `playbook.test.ts` executa. Se o redirecionamento mudar de
 *      rota, se o evento sair da lista de tratados, se a chave de capacidade for
 *      renomeada, o teste reprova e o roteiro não fica mentindo em silêncio.
 *   3. **Não duplica** — o markdown virou um ponteiro de três parágrafos.
 *
 * ⚠️ E A LIÇÃO QUE VEM COM ELE. A trava do markdown tinha quatro asserções que
 * comparavam o documento com ELE MESMO (`expect(PLAYBOOK).toMatch(/…/)`) —
 * apagar `charge.refunded` do código deixava tudo verde. `provas` existe para
 * essa forma não voltar: uma afirmação sem prova é uma afirmação que envelhece
 * calada, e o `risco_razao` do próprio sprint diz que esse é o risco do sprint.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ENTRA AQUI
 *
 * Sintoma **técnico** que chega pelo suporte e tem caminho de conferência no
 * painel. Não entra conversa comercial (achou caro, quer desconto), não entra
 * dúvida de uso ("como faço para…"), e não entra nada que dependa de abrir
 * prontuário — a invariante 7 do `AGENTS.md` vale aqui como em toda tela do
 * backoffice.
 */

/** Onde a pessoa começa a conferir. Vira rótulo na gaveta. */
export type OndeConferir =
  | "ficha do cliente"
  | "ficha do cliente › Histórico"
  | "ficha do cliente › Capacidades"
  | "Financeiro"
  | "fora do painel";

export interface CausaProvavel {
  /** O que de fato aconteceu. */
  causa: string;
  /** Como distinguir esta causa das outras, na tela. */
  sinal: string;
  /** O que dizer ao cliente. Texto pronto, para ser adaptado — não colado cru. */
  resposta: string;
}

/**
 * Uma afirmação sobre o código que sustenta o sintoma.
 *
 * ⚠️ É O QUE SEPARA ESTE ARQUIVO DE UM DOCUMENTO. `arquivo` é relativo à raiz do
 * repositório e `contem` é um trecho que precisa existir nele. `playbook.test.ts`
 * lê os dois e reprova na divergência — então renomear a rota de bloqueio, tirar
 * um evento da lista de tratados ou mudar a chave de capacidade quebra o teste
 * ANTES de a pessoa de suporte ler um roteiro errado com o cliente na linha.
 */
export interface ProvaNoCodigo {
  /** O que esta prova garante, em português. */
  descricao: string;
  arquivo: string;
  contem: string;
  /**
   * Limita a busca ao bloco que começa neste marcador.
   *
   * ⚠️ EXISTE POR UMA MUTAÇÃO QUE SOBREVIVEU. A prova de que o estorno volta
   * pelo webhook procurava `"charge.refunded"` no arquivo inteiro — e a string
   * aparece CINCO vezes lá: na lista de eventos tratados, no `if` que trata o
   * evento e em três docblocks. Tirar a entrada da LISTA (que é o que desliga a
   * ingestão) deixava as outras quatro no lugar, e a prova passava enquanto o
   * roteiro mandava conferir uma linha que nunca mais chegaria.
   *
   * Com `dentroDe: "HANDLED_EVENTS"`, a busca acontece só no bloco daquela
   * constante — e a mutação morre.
   */
  dentroDe?: string;
}

export interface SintomaDoPlaybook {
  id: string;
  /** O que o cliente escreve, nas palavras dele. É por aqui que se procura. */
  oQueOClienteDiz: string;
  /** Uma linha: o que é isto, na nossa língua. */
  resumo: string;
  onde: OndeConferir;
  /**
   * ⚠️ O ENGANO MAIS COMUM DESTE SINTOMA, quando existe. Vem antes de tudo
   * porque responder ao engano é mais rápido — e mais frequente — que responder
   * ao problema.
   */
  primeiroEngano?: string;
  /** Os passos de conferência, na ordem. */
  conferir: string[];
  causas: CausaProvavel[];
  /** O que quem responde resolve sem chamar ninguém. */
  suporteFazSozinho: string[];
  /** O que exige o dono — e o motivo, sempre. */
  exigeODono: string[];
  /** Sinais de que a conversa saiu do roteiro. */
  quandoEscalar: string[];
  provas: ProvaNoCodigo[];
}

/* ══════════════════════════════════════════════════════════════════════════
 * OS SINTOMAS
 * ══════════════════════════════════════════════════════════════════════════ */

export const PLAYBOOK: readonly SintomaDoPlaybook[] = [
  {
    id: "cobranca-duplicada",
    oQueOClienteDiz: "Fui cobrado duas vezes",
    resumo: "Quase sempre não houve duas cobranças — houve uma recusada e uma aprovada.",
    onde: "ficha do cliente › Histórico",
    primeiroEngano:
      "O cliente está vendo, no extrato, a AUTORIZAÇÃO de uma tentativa que o banco recusou. Ela não é débito e cai sozinha em alguns dias úteis. Duas linhas na tela também não são duas cobranças: recusa vira linha de propósito, porque é ela que explica o que ele está vendo.",
    conferir: [
      "No chamado, clique em «Abrir o cliente».",
      "Se houver duplicata de verdade, um aviso vermelho aparece no topo da ficha, antes das abas.",
      "Abra a aba «Histórico» → bloco «Histórico de cobrança».",
      "Decida pela FRASE DE RESUMO de cada fatura — nunca pela contagem de linhas.",
      "Confira a ressalva do topo: cobrança anterior ao início do registro não está aqui.",
    ],
    causas: [
      {
        causa: "Tentativa recusada + tentativa aprovada",
        sinal: 'A frase diz "Houve UMA cobrança e N tentativas no cartão…".',
        resposta:
          "Conferimos aqui e houve uma única cobrança no período. O que aparece a mais no seu extrato é a autorização de uma tentativa que o banco recusou — o valor não foi debitado, e essa autorização é liberada pelo próprio banco em até 7 dias úteis. Se depois disso ela continuar lá, me avise que eu verifico de novo.",
      },
      {
        causa: "Duplicata de verdade",
        sinal: 'A frase começa com "⚠️ Esta fatura foi paga N vezes…".',
        resposta:
          "Você tem razão: identificamos duas cobranças para o mesmo período e vamos devolver a duplicada. A devolução é feita pela operadora do cartão e costuma aparecer na fatura em até 10 dias úteis, dependendo do banco. Assim que for processada, te aviso por este mesmo chamado.",
      },
      {
        causa: "Só recusas — nada foi debitado",
        sinal: 'A frase diz "N tentativas recusadas, e NENHUM valor foi debitado".',
        resposta:
          "Conferimos e nenhum valor foi debitado: as tentativas foram recusadas pelo banco. A autorização pendente que aparece no extrato é liberada em alguns dias úteis. Vale conferir com o banco se há algum bloqueio no cartão, porque enquanto as tentativas falharem a assinatura fica em risco de bloqueio.",
      },
    ],
    suporteFazSozinho: [
      "Conferir o histórico e responder quando NÃO é duplicata (é a maioria).",
      "Explicar o que é autorização pendente e o prazo de liberação.",
    ],
    exigeODono: [
      "Executar o estorno — o painel não estorna, e isso é decisão: devolver dinheiro é irreversível e mora onde o dinheiro está (Stripe).",
      "Prometer prazo de devolução ao cliente. Alinhe antes; promessa desfeita custa mais que duas horas de espera.",
    ],
    quandoEscalar: [
      "A reclamação é de período anterior ao início do registro.",
      "O veredito é duplicata.",
      "O valor que o cliente relata não bate com o da linha.",
      "Há estorno registrado e o cliente diz não ter recebido — isso é conversa com a operadora.",
      "O cliente contestou no banco (chargeback): é outro fluxo, sempre do dono.",
    ],
    provas: [
      {
        descricao: "O estorno feito no Stripe volta para o painel pelo webhook.",
        arquivo: "packages/core/src/adapters/stripe-payment.ts",
        contem: '"charge.refunded"',
        dentroDe: "HANDLED_EVENTS",
      },
      {
        descricao: "A tela distingue recusa de cobrança, em palavras.",
        arquivo: "apps/admin/app/(admin)/clientes/[tenantId]/_components/cobrancas.tsx",
        contem: "Houve UMA cobrança e ",
      },
      {
        descricao: "A ressalva do início do registro existe e é permanente.",
        arquivo: "apps/admin/app/(admin)/clientes/[tenantId]/_components/cobrancas.tsx",
        contem: "O registro de cobrança desta base começou em",
      },
    ],
  },

  {
    id: "clinica-bloqueada",
    oQueOClienteDiz: "A clínica inteira parou / não consigo entrar no sistema",
    resumo: "Duas causas diferentes com telas diferentes: assinatura inativa ou suspensão.",
    onde: "ficha do cliente",
    primeiroEngano:
      "Bloqueio por ASSINATURA e SUSPENSÃO são coisas distintas e levam a lugares distintos. A pessoa costuma dizer só «não entro»; o que decide é para onde o sistema a mandou.",
    conferir: [
      "Abra a ficha do cliente e leia o selo de status da assinatura no topo.",
      "Se houver suspensão aberta, a ficha diz — e a ação do topo passa a ser «Reativar», não «Suspender».",
      "Pergunte ao cliente qual tela apareceu: cobrança, «acesso suspenso» ou «clínica suspensa».",
    ],
    causas: [
      {
        causa: "Assinatura fora de ATIVA/EM TESTE",
        sinal: "O selo mostra vencida/cancelada, e o cliente cai na tela de cobrança.",
        resposta:
          "O acesso está bloqueado porque a assinatura está com pagamento pendente. Assim que o pagamento for confirmado, o acesso volta automaticamente — não precisa fazer nada além de regularizar o cartão.",
      },
      {
        causa: "Clínica suspensa por nós",
        sinal: "Há suspensão aberta na ficha, com motivo registrado.",
        resposta:
          "(Não responda sozinho — a suspensão é decisão registrada, e o motivo define o que pode ser dito.)",
      },
      {
        causa: "Só uma pessoa da equipe não entra",
        sinal: "Ninguém mais reclamou e a assinatura está ativa — é assento, não clínica.",
        resposta: "(Ver o sintoma «um médico da equipe perdeu o acesso».)",
      },
    ],
    suporteFazSozinho: [
      "Identificar qual dos três bloqueios é, pela tela que o cliente descreve.",
      "Responder o caso de pagamento pendente.",
    ],
    exigeODono: [
      "Reativar clínica suspensa — a suspensão tem motivo registrado e reverter é decisão dele.",
      "Qualquer resposta sobre o MOTIVO da suspensão.",
    ],
    quandoEscalar: [
      "A ficha não mostra suspensão e a assinatura está ativa, mas o cliente continua barrado.",
      "O motivo da suspensão é violação, fraude ou ordem de autoridade.",
    ],
    provas: [
      {
        /*
         * ⚠️ `billing.ts`, e NÃO `app-context.ts`. A primeira versão desta prova
         * apontava para o `app-context.ts`, onde a string `/ajustes/cobranca`
         * existe UMA vez — dentro de um docblock. Ela estava provando prosa: o
         * `redirect` de verdade mora aqui, e apagá-lo não acendia nada.
         */
        descricao: "Assinatura fora de ATIVA/EM TESTE manda para a tela de cobrança.",
        arquivo: "apps/web/lib/billing.ts",
        contem: 'redirect("/ajustes/cobranca")',
      },
      {
        descricao: "Clínica suspensa tem tela própria.",
        arquivo: "apps/web/lib/app-context.ts",
        contem: 'redirect("/clinica-suspensa")',
      },
    ],
  },

  {
    id: "assento-inativo",
    oQueOClienteDiz: "Um médico da equipe perdeu o acesso",
    resumo: "Assento inativo: a clínica está bem, a pessoa é que está fora.",
    onde: "ficha do cliente › Capacidades",
    conferir: [
      "Confirme que só uma pessoa foi afetada — se for a clínica toda, é o outro sintoma.",
      "Na ficha, veja quantos assentos o plano inclui e quantos estão em uso.",
      "Assento inativo manda a pessoa para a tela «acesso suspenso», não para a de cobrança.",
    ],
    causas: [
      {
        causa: "A clínica passou do número de assentos do plano",
        sinal: "Assentos em uso acima do incluído, e a desativação foi automática.",
        resposta:
          "O plano atual inclui N profissionais e a clínica está com N+1. Para reativar o acesso, dá para subir de plano ou desativar outro profissional — me diga qual prefere que eu oriento o caminho.",
      },
      {
        causa: "Alguém da própria clínica desativou o assento",
        sinal: "O número de assentos está dentro do plano.",
        resposta:
          "O assento desse profissional está desativado nas configurações da clínica. Quem tem perfil de gestão pode reativar em Equipe — se preferir, eu explico o passo a passo.",
      },
    ],
    suporteFazSozinho: [
      "Explicar a diferença entre assento inativo e clínica bloqueada.",
      "Orientar a reativação pela própria clínica, quando há assento livre.",
    ],
    exigeODono: [
      "Conceder exceção de capacidade (mais profissionais que o plano inclui) — é preço, não configuração.",
    ],
    quandoEscalar: [
      "A clínica diz que não mexeu em nada e os números não explicam a desativação.",
      "A clínica quer exceção em vez de trocar de plano.",
    ],
    provas: [
      {
        descricao: "Assento inativo tem tela própria, diferente da de cobrança.",
        arquivo: "apps/web/lib/app-context.ts",
        contem: 'redirect("/acesso-suspenso")',
      },
      {
        descricao: "Assentos são uma capacidade do plano, editável por exceção.",
        arquivo: "packages/contracts/src/entitlements.ts",
        contem: "included_doctors",
      },
    ],
  },

  {
    id: "ia-nao-gerou",
    oQueOClienteDiz: "Gravei a consulta e a IA não gerou o texto",
    resumo: "O rascunho terminou em FALHOU. Duas famílias de causa, com respostas opostas.",
    onde: "fora do painel",
    primeiroEngano:
      "Franquia esgotada e falha de processamento produzem a MESMA tela para o cliente. A diferença muda tudo: uma se resolve com plano ou exceção, a outra é gravar de novo.",
    conferir: [
      "Pergunte a data e o horário aproximado da consulta.",
      "Na ficha do cliente, veja o consumo de IA do mês contra a franquia do plano.",
      "Consumo no teto = franquia. Consumo abaixo do teto = falha de processamento.",
    ],
    causas: [
      {
        causa: "Franquia de consultas com IA esgotada",
        sinal: "O consumo do mês bateu o limite do plano.",
        resposta:
          "A franquia de consultas com IA do plano se esgotou neste mês. O áudio dessa consulta não foi processado e foi descartado — a franquia volta na virada do mês, e dá para ampliar antes disso trocando de plano. Quer que eu veja as opções?",
      },
      {
        causa: "Falha no processamento (ASR ou LLM)",
        sinal: "Há franquia sobrando e ainda assim o rascunho falhou.",
        resposta:
          "Houve uma falha no processamento dessa gravação e ela não gerou o texto. Sinto muito — nesse caso o caminho é registrar a consulta manualmente. Estou reportando para o time técnico para entender a causa.",
      },
      {
        causa: "Áudio curto, mudo ou interrompido",
        sinal: "A gravação durou muito pouco, ou o celular saiu do ar no meio.",
        resposta:
          "A gravação parece ter sido interrompida antes de completar. Pode conferir se o aplicativo ficou aberto durante toda a consulta? Em gravação pelo celular, a tela precisa continuar ativa.",
      },
    ],
    suporteFazSozinho: [
      "Distinguir franquia de falha, pelo consumo na ficha.",
      "Responder o caso de franquia esgotada e oferecer a conversa de plano.",
    ],
    exigeODono: [
      "Conceder exceção de franquia — mexe no custo direto da Zyma, e a aba de Custos mostra quanto cada consulta custa.",
      "Investigar falha de processamento: o motivo fica na trilha da clínica, fora do painel.",
    ],
    quandoEscalar: [
      "Há franquia sobrando e a falha se repete na mesma clínica.",
      "Mais de uma clínica relata falha no mesmo dia — aí não é caso, é incidente.",
      "O cliente pede o áudio de volta: ele é descartado quando a franquia recusa o processamento.",
    ],
    provas: [
      {
        descricao: "A franquia é debitada no ponto de consumo, e a recusa é definitiva no mês.",
        arquivo: "apps/web/app/api/worker/scribe/route.ts",
        contem: "scribe.blocked_by_quota",
      },
      {
        descricao: "O áudio é descartado quando a franquia recusa — não há como reprocessar.",
        arquivo: "apps/web/app/api/worker/scribe/route.ts",
        contem: "deleteObject(audioKey)",
      },
      {
        descricao: "A franquia mensal é uma capacidade do plano.",
        arquivo: "packages/contracts/src/entitlements.ts",
        contem: "ai_consults_per_month",
      },
    ],
  },

  {
    id: "sistema-lento",
    oQueOClienteDiz: "O sistema está lento / demorou para abrir",
    resumo:
      "Quase sempre é a primeira requisição depois de um tempo parado — o banco hiberna e precisa acordar.",
    onde: "fora do painel",
    primeiroEngano:
      "«Lento» quase nunca é lentidão contínua. Pergunte se foi UMA tela demorada ou se está devagar o tempo todo: são problemas diferentes, e o primeiro se explica sozinho.",
    conferir: [
      "Pergunte: demorou uma vez só, ou continua devagar?",
      "Pergunte o horário — começo do dia e depois do almoço são os campeões.",
      "Pergunte se outras pessoas da clínica sentiram o mesmo no mesmo momento.",
    ],
    causas: [
      {
        causa: "Banco hibernado (a primeira requisição depois de ociosidade)",
        sinal: "Demorou uma vez, no primeiro acesso do período, e depois normalizou.",
        resposta:
          "Isso costuma acontecer no primeiro acesso depois de um período sem uso: o banco de dados hiberna para economizar e leva alguns segundos para acordar. Os acessos seguintes voltam ao normal. Se estiver devagar o tempo todo, me avise que eu reporto.",
      },
      {
        causa: "Lentidão contínua, sentida por várias pessoas",
        sinal: "Mais de uma pessoa, mais de uma tela, por um período.",
        resposta:
          "(Não trate como caso isolado — ver «quando escalar».)",
      },
      {
        causa: "Processamento de IA em andamento",
        sinal: "A demora é só na tela da consulta, logo depois de gravar.",
        resposta:
          "O texto da consulta é gerado depois que a gravação termina, e leva alguns minutos. A tela avisa quando fica pronto — não precisa ficar esperando com ela aberta.",
      },
    ],
    suporteFazSozinho: [
      "Separar demora pontual de lentidão contínua com três perguntas.",
      "Responder o caso da primeira requisição.",
    ],
    exigeODono: ["Qualquer investigação de infraestrutura."],
    quandoEscalar: [
      "Mais de uma clínica no mesmo dia — isso é incidente, não chamado.",
      "Lentidão contínua confirmada por mais de uma pessoa da mesma clínica.",
      "Erro 500 ou tela em branco, que não é lentidão e sim falha.",
    ],
    provas: [
      {
        descricao: "A hibernação do banco é característica conhecida e documentada.",
        arquivo: "docs/RUNBOOK-lembretes-whatsapp.md",
        contem: "dorme após",
      },
    ],
  },

  {
    id: "lembrete-whatsapp",
    oQueOClienteDiz: "Os lembretes de consulta por WhatsApp não estão chegando",
    resumo: "Hoje eles não saem para ninguém: a funcionalidade está desligada.",
    onde: "fora do painel",
    conferir: [
      "Nada a conferir na ficha — o desligamento é global, não por clínica.",
      "Confirme se o cliente está falando de WhatsApp mesmo, e não do e-mail de confirmação.",
    ],
    causas: [
      {
        causa: "A funcionalidade ainda não foi ligada",
        sinal: "Vale para todas as clínicas, sem exceção.",
        resposta:
          "Os lembretes por WhatsApp ainda não estão ativos — é uma funcionalidade que depende de aprovação da Meta e está em preparação. Assim que estiver disponível, avisamos. Enquanto isso, a confirmação por e-mail continua funcionando normalmente.",
      },
    ],
    suporteFazSozinho: ["Responder — a resposta é a mesma para todo mundo."],
    exigeODono: ["Ligar a funcionalidade: depende de templates aprovados pela Meta."],
    quandoEscalar: [
      "O cliente diz que JÁ recebeu lembretes antes — aí a premissa mudou e vale conferir.",
    ],
    provas: [
      {
        descricao: "O envio é governado por uma variável de ambiente desligada por padrão.",
        arquivo: "apps/web/lib/whatsapp.ts",
        contem: "NEXT_PUBLIC_FEATURE_WHATSAPP_REMINDERS",
      },
    ],
  },

  {
    id: "agenda-no-calendario",
    oQueOClienteDiz: "A agenda parou de aparecer no meu Google Calendar",
    resumo: "O feed é por link secreto e continua servindo mesmo com a clínica suspensa.",
    onde: "fora do painel",
    primeiroEngano:
      "O Google atualiza calendário assinado no ritmo dele — pode levar horas. «Sumiu» quase sempre é «ainda não atualizou».",
    conferir: [
      "Pergunte quando foi a última vez que apareceu e o que mudou desde então.",
      "Confirme se o link foi regerado nas configurações da clínica — regerar invalida o antigo.",
    ],
    causas: [
      {
        causa: "O calendário ainda não sincronizou",
        sinal: "O evento novo é recente, de horas.",
        resposta:
          "Calendários assinados são atualizados pelo Google no ritmo dele, e isso pode levar algumas horas. O link continua válido — se amanhã ainda não tiver aparecido, me avise.",
      },
      {
        causa: "O link foi regerado",
        sinal: "Alguém da clínica gerou um link novo.",
        resposta:
          "Quando um link novo de agenda é gerado, o anterior deixa de funcionar — é assim de propósito, para que um link vazado possa ser revogado. Basta assinar de novo com o link atual.",
      },
    ],
    suporteFazSozinho: ["Responder os dois casos acima."],
    exigeODono: ["Nada específico — este sintoma não escala por regra."],
    quandoEscalar: [
      "O link atual não funciona para ninguém da clínica.",
      "⚠️ O cliente diz que o link caiu nas mãos de terceiro: isso é incidente de segurança, e a orientação é regerar imediatamente.",
    ],
    provas: [
      {
        descricao: "O feed autentica por token no caminho, sem sessão.",
        arquivo: "apps/web/app/api/calendar/[token]/route.ts",
        contem: "withFeedToken",
      },
      {
        descricao:
          "Clínica suspensa continua servindo o feed — decisão declarada, com o motivo, na tabela de bloqueios.",
        arquivo: "apps/web/test/app-guard-cobertura.test.ts",
        contem: "feed ICS",
      },
    ],
  },
] as const;

/** Índice por id, para a gaveta abrir direto num sintoma quando fizer sentido. */
export const SINTOMAS_POR_ID = new Map(PLAYBOOK.map((s) => [s.id, s]));
