/**
 * Lê UMA linha de `GRANT ... TO zyma_admin` e devolve o que ela concede.
 *
 * Vive num módulo próprio, e não dentro de `check-grants-vs-code.mjs`, por um
 * motivo prático: aquele arquivo é um CLI que roda no import e termina em
 * `process.exit()`. Sem esta separação, testar o parser exigiria executar o
 * guard inteiro — e foi a falta desse teste que deixou o B86 passar.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * B86 — POR QUE O REGEX ANTIGO NÃO ENXERGAVA METADE DAS CONCESSÕES
 *
 * Ele era `GRANT\s+([A-Z,\s]+?)\s+ON\s+...`, que aceita só nomes de privilégio
 * separados por vírgula. O Postgres permite restringir o privilégio a COLUNAS:
 *
 *     GRANT UPDATE ("reactivatedAt", "reactivatedByAdminId") ON "TenantSuspension" TO zyma_admin;
 *
 * A lista entre parênteses não casa com `[A-Z,\s]+?`, então a linha inteira era
 * ignorada em silêncio — e o guard acusava falta de um privilégio que estava lá.
 *
 * A ironia é o ponto, e é por isso que este comentário existe: o acceptance
 * criterion 8.1 EXIGE que o GRANT de `TenantSuspension` seja por coluna, e era
 * exatamente essa sintaxe que o guard não lia. O dano não é o falso positivo —
 * é o `lint` vermelho num sprint correto, e o hábito de "ignora, é conhecido"
 * que ele cria. É assim que o próximo GRANT genuinamente ausente passa batido.
 */

/**
 * @param {string} linha
 * @returns {{ alvo: string, privilegios: string[], colunas: string[] | null } | null}
 *   `null` quando a linha não é um GRANT para `zyma_admin`.
 *   `colunas` é `null` no GRANT de tabela inteira e a lista quando é por coluna.
 */
export function parseGrantLine(linha) {
  // Linha comentada é intenção, não concessão — e o arquivo tem várias,
  // inclusive exemplos de GRANT dentro de comentário.
  if (linha.trim().startsWith("--")) return null;

  /*
   * O alvo pode vir CITADO (`"SupportTicket"`, o padrão do arquivo, porque os
   * models do Prisma são PascalCase e o Postgres dobraria para minúsculas) ou
   * CRU (uma view em snake_case não precisa de aspas). Aceitar só a forma
   * citada fazia o guard ignorar a linha em silêncio — ele se pegou assim na
   * primeira rodada da view.
   *
   * `(?:\s*\(([^)]*)\))?` é o B86: a lista de colunas é OPCIONAL e capturada,
   * em vez de fazer a linha inteira não casar.
   */
  const m = linha.match(
    /GRANT\s+([A-Z,\s]+?)(?:\s*\(([^)]*)\))?\s+ON\s+(?:"([^"]+)"|([a-z_][a-z0-9_]*))\s+TO\s+zyma_admin/i,
  );
  if (!m) return null;

  const privilegios = m[1]
    .split(",")
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean);

  const colunas = m[2]
    ? m[2]
        .split(",")
        .map((c) => c.trim().replace(/^"|"$/g, ""))
        .filter(Boolean)
    : null;

  return { alvo: m[3] ?? m[4], privilegios, colunas };
}
