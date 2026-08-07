#!/usr/bin/env node
/**
 * GUARD DE COMANDO DESTRUTIVO DE BANCO (hook `PreToolUse` de `Bash`).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELE EXISTE
 *
 * Em 06/08/2026, às 21:40, o banco do projeto foi APAGADO por este comando:
 *
 *   prisma migrate diff --from-migrations ./prisma/migrations \
 *     --to-schema-datamodel ./prisma/schema.prisma \
 *     --shadow-database-url "<DIRECT_URL>" --script
 *
 * `--shadow-database-url` diz ao Prisma "este banco é descartável, pode
 * resetar". Apontado para o banco real, ele dropou tudo, reaplicou as
 * migrations do zero e devolveu o diff. Sobraram só as linhas que as próprias
 * migrations semeiam. O Neon não tinha ponto de restauração antes do dano.
 *
 * A receita CERTA já estava documentada no projeto — `--from-schema-datamodel`
 * contra `--to-schema-datamodel`, offline, SEM shadow DB. Documentação não
 * impediu nada. Um exit code impede.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ELE BARRA, E O QUE NÃO
 *
 * Barra três formas de destruir o banco em um comando só. NÃO barra
 * `migrate dev`, `migrate deploy` nem `migrate diff` sem shadow — esses são o
 * fluxo normal do projeto e bloqueá-los só ensinaria a contornar o guard.
 *
 * Ele é um piso, não uma parede: quem quiser ainda consegue rodar o SQL
 * equivalente à mão. O objetivo é que ninguém faça isso POR ENGANO, no meio de
 * outra tarefa, achando que está só gerando um diff.
 *
 * Contrato do hook: lê o JSON da chamada em stdin e, para negar, escreve em
 * stdout `permissionDecision: "deny"` com o motivo. Silêncio = liberado.
 */

/** Cada regra: o que casar, e a frase que explica por que não passa. */
const REGRAS = [
  {
    padrao: /--shadow-database-url/i,
    motivo:
      "`--shadow-database-url` autoriza o Prisma a RESETAR o banco apontado — " +
      "ele dropa tudo e reaplica as migrations. Foi assim que o banco deste " +
      "projeto foi apagado em 06/08/2026, sem ponto de restauração.\n\n" +
      "Para gerar o SQL de uma migration, use a forma OFFLINE, que não conecta " +
      "em banco nenhum:\n" +
      "  prisma migrate diff --from-schema-datamodel <antigo>.prisma " +
      "--to-schema-datamodel <novo>.prisma --script\n\n" +
      "Se você REALMENTE precisa de um shadow database, crie um branch " +
      "descartável no Neon primeiro e aponte para ele — nunca para o DIRECT_URL.",
  },
  {
    padrao: /prisma\s+migrate\s+reset/i,
    motivo:
      "`prisma migrate reset` DROPA o banco inteiro e reaplica as migrations. " +
      "Dev e produção do Zyma são o MESMO banco Neon (o que muda é o papel: " +
      "`zyma_app` no runtime, `neondb_owner` nas migrations), então não existe " +
      "\"resetar só o de dev\".",
  },
  {
    padrao: /prisma\s+db\s+push/i,
    motivo:
      "`prisma db push` sincroniza o schema SEM migration e pode dropar coluna " +
      "ou tabela para fazer o banco casar com o `schema.prisma`. O projeto " +
      "abandonou o `db push` de propósito: schema é versionado em " +
      "`packages/db/prisma/migrations/` (AGENTS.md e a memória do projeto).",
  },
];

/**
 * Tira do comando o que é TEXTO e não invocação: corpo de heredoc e string
 * citada. Sem isto o guard barra a si mesmo — o primeiro commit que tentou
 * registrá-lo foi negado porque a mensagem citava `--shadow-database-url`.
 *
 * Mesma técnica dos guards do projeto (`check-admin-access.mjs` neutraliza
 * strings antes de casar padrão). Não é análise de shell de verdade, e não
 * precisa ser: o comando PERIGOSO tem a flag solta na linha de comando, nunca
 * dentro de aspas. Errar para o lado de liberar texto é o certo aqui — o custo
 * de um falso positivo é o operador contornando o guard.
 */
function semTexto(comando) {
  let s = comando;

  // Heredoc: <<EOF, <<'EOF', <<-"EOF" … até a linha que fecha o marcador.
  s = s.replace(
    /<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1[\s\S]*?^\s*\2\s*$/gm,
    "<<HEREDOC",
  );
  // Heredoc sem marcador de fechamento (comando truncado): corta o resto.
  s = s.replace(/<<-?\s*(['"]?)[A-Za-z_][A-Za-z0-9_]*\1[\s\S]*$/, "<<HEREDOC");

  // Strings citadas.
  s = s.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/'(?:[^'\\]|\\.)*'/g, "''");

  return s;
}

let entrada = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (pedaco) => {
  entrada += pedaco;
});
process.stdin.on("end", () => {
  let comando = "";
  try {
    comando = JSON.parse(entrada || "{}")?.tool_input?.command ?? "";
  } catch {
    // JSON ilegível: não é papel deste guard adivinhar. Libera — negar por
    // falha de parse transformaria um bug do guard em app travado.
    process.exit(0);
  }

  const achada = REGRAS.find((r) => r.padrao.test(semTexto(comando)));
  if (!achada) process.exit(0);

  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: achada.motivo,
      },
    }),
  );
  process.exit(0);
});
