/**
 * provider-http-hint — o status HTTP do provedor vira PRÓXIMO PASSO.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O PROBLEMA QUE ISTO RESOLVE
 *
 * O dono tentou processar uma consulta pelo scribe em dev e recebeu, inteiro:
 *
 *     Gemini HTTP 404.
 *
 * E não conseguiu diagnosticar sozinho um erro TRIVIAL de configuração (o
 * modelo padrão tinha sido aposentado pelo Google). O status sozinho diz que
 * algo falhou e onde ele falhou; não diz **o que fazer em seguida**, e quem
 * está depurando não tem, necessariamente, acesso ao painel do provedor.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ O QUE ISTO **NÃO** É — e por que a distinção é a coisa toda (B373)
 *
 * A mensagem original do Google foi removida de propósito pela **B373**, porque
 * o corpo do erro do provedor carrega o payload enviado — e o payload do scribe
 * é DITADO CLÍNICO. Aquela trava está CERTA, tem lint guardando
 * (`scripts/check-provider-error-body.mjs`) e **não se reverte**.
 *
 * Isto aqui é o oposto de reverter: **nada do que sai deste arquivo vem do
 * provedor**. Todo texto abaixo é NOSSO, escrito à mão, e a única coisa que
 * atravessa a fronteira é um NÚMERO — o status HTTP. Um número de três dígitos
 * não carrega nome de paciente.
 *
 * A consequência de desenho, escrita para quem for editar: as strings daqui são
 * CONSTANTES do módulo. Se alguém um dia interpolar `await res.text()` numa
 * delas para "melhorar o diagnóstico", reabriu a B373 por dentro — passando
 * pela lint, que só olha o `throw`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ONDE ISTO APARECE
 *
 * Na MENSAGEM DA EXCEÇÃO, que é onde o dono estava olhando: o worker do scribe
 * já imprime `console.error("[worker:scribe] pipeline falhou:", error)`.
 *
 * ⚠️ E NÃO NO CAMPO DO BANCO. `ProntuarioDraft.errorMessage` e
 * `ImportedRecord.extractionError` recebem uma CONSTANTE escolhida pela CLASSE
 * do erro (`scribe/failure-message.ts`, B373) — a mensagem da exceção não chega
 * lá, e não é para chegar. O texto daqui é para quem OPERA, não para o médico:
 * o médico não vai conferir `GEMINI_MODEL` nem listar modelos de uma chave.
 */

/** A dica de um status: causas prováveis + o comando que decide entre elas. */
export interface DicaDeStatus {
  readonly causas: readonly string[];
  readonly comoInvestigar: readonly string[];
}

/**
 * Como listar o que uma chave do Gemini realmente enxerga.
 *
 * ☠️ E A ARMADILHA JUNTO, porque ela custou tempo de verdade em 2026-08-20:
 * **`gemini-2.5-flash` APARECE no `ListModels` e mesmo assim devolve 404 no
 * `generateContent`**. A listagem prova que o modelo EXISTE para a chave, e não
 * que a chave pode CHAMÁ-LO. Sem esta frase ao lado do comando, quem investiga
 * vê o modelo na lista, conclui "não é isso" e vai procurar no lugar errado.
 */
const LISTAR_MODELOS_GEMINI =
  "liste o que a chave enxerga: " +
  "GET https://generativelanguage.googleapis.com/v1beta/models?key=… " +
  "⚠️ aparecer na lista NÃO prova que o modelo aceita generateContent " +
  "(gemini-2.5-flash aparecia e dava 404 assim mesmo, medido em 2026-08-20)";

/** Dicas específicas do Gemini, por status. */
const GEMINI: Record<number, DicaDeStatus> = {
  404: {
    causas: [
      "o modelo foi APOSENTADO ou não existe para esta chave (o Google aposenta sem aviso e sem período de graça)",
      "`GEMINI_MODEL` com nome inválido — ele sobrescreve o padrão do código por env, sem deploy e sem revisão",
      "versão de API errada no endpoint (v1 × v1beta)",
    ],
    comoInvestigar: [
      "confira o valor de `GEMINI_MODEL` no ambiente que rodou (`apps/web/.env.local` em dev)",
      LISTAR_MODELOS_GEMINI,
    ],
  },
};

/** Dicas genéricas, válidas para qualquer provedor HTTP. */
const GENERICO: Record<number, DicaDeStatus> = {
  401: {
    causas: [
      "chave de API ausente, expirada ou revogada",
      "chave do ambiente errado (a de dev num deploy de produção, ou o contrário)",
    ],
    comoInvestigar: [
      "confira se a variável de ambiente da chave está PRESENTE e não vazia no ambiente que rodou",
      "confira a chave no painel do provedor: revogada e ausente dão o mesmo status",
    ],
  },
  403: {
    causas: [
      "a chave existe mas não tem permissão para este recurso",
      "a API não está habilitada no projeto do provedor",
      "restrição de origem/IP na chave",
    ],
    comoInvestigar: [
      "confira no painel do provedor se a API está habilitada para o projeto desta chave",
      "confira as restrições da chave (referrer, IP) — um deploy novo muda o IP de saída",
    ],
  },
  404: {
    causas: [
      "o modelo foi aposentado ou não existe para esta chave",
      "a variável de ambiente que define o modelo tem nome inválido",
      "caminho/versão de API errados",
    ],
    comoInvestigar: [
      "confira o id do modelo configurado no ambiente que rodou",
      "liste os modelos que a chave enxerga no painel do provedor",
    ],
  },
  429: {
    causas: [
      "cota ou rate limit estourado na chave",
      "conta sem crédito / faturamento não configurado",
      "pico de concorrência — vários jobs do worker na mesma janela",
    ],
    comoInvestigar: [
      "confira cota e crédito no painel do provedor",
      "confira se houve rajada de reentrega do QStash na mesma janela",
    ],
  },
};

/**
 * A dica de um status 5xx. Faixa, não valor: 500, 502, 503 e 504 têm o mesmo
 * próximo passo, e enumerá-los um a um só criaria buracos (um 507 cairia fora).
 */
const CINCO_XX: DicaDeStatus = {
  causas: [
    "falha do lado do provedor — indisponibilidade ou instabilidade momentânea",
    "sobrecarga do modelo (comum em horário de pico)",
  ],
  comoInvestigar: [
    "confira a página de status do provedor",
    "5xx costuma passar sozinho: se persistir por minutos, é incidente do provedor, não configuração nossa",
  ],
};

/**
 * O status HTTP → uma frase com prováveis causas e como investigar.
 *
 * Devolve string vazia para status sem dica — e string vazia é a resposta certa,
 * não um buraco: inventar causa para um status que não sabemos ler mandaria quem
 * depura para o lugar errado, que é pior do que não dizer nada. O status
 * continua na mensagem de qualquer jeito.
 *
 * @param provider chave para dicas específicas (`"gemini"`). Provedor sem tabela
 *   própria cai no genérico — que já cobre 401/403/404/429/5xx.
 */
export function dicaDeStatusDeProvedor(provider: string, status: number): string {
  const especifico = provider === "gemini" ? GEMINI[status] : undefined;
  const dica = especifico ?? GENERICO[status] ?? (status >= 500 && status < 600 ? CINCO_XX : undefined);
  if (!dica) return "";

  return (
    ` Prováveis causas: ${dica.causas.join("; ")}.` +
    ` Como investigar: ${dica.comoInvestigar.join("; ")}.`
  );
}
