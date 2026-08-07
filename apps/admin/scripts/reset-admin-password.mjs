/**
 * Reset de senha de uma conta de Admin já existente.
 *
 * Por que este script existe: o Admin não tem provedor de e-mail (ver
 * `lib/admin-auth.ts`), então o fluxo "esqueci minha senha" do Better Auth não
 * está configurado e não funciona. E o `create-admin-user.mjs` recusa e-mail já
 * cadastrado — ele cria, não reseta. Sem este script, a única saída para uma
 * senha perdida seria apagar o AdminUser, o que o banco BARRA: a FK de
 * AdminAuditLog.adminUserId não tem cascade de propósito (a trilha sobrevive à
 * conta), então o delete falha assim que a conta tiver gravado qualquer ação.
 *
 * Uso (a partir de apps/admin/):
 *   pnpm admin:reset-password --email voce@zyma.com.br
 *   (a senha nova é pedida de forma oculta; ou passe --password, ciente de que
 *    ela fica no histórico do shell)
 *
 * O QUE ELE NÃO FAZ — e isso é o ponto:
 *   - NÃO toca no segundo fator. O TOTP continua o mesmo, o autenticador que
 *     você já tem continua valendo, os backup codes continuam valendo. Perder a
 *     senha e perder o autenticador são problemas diferentes; este script
 *     resolve só o primeiro.
 *   - NÃO cria conta. E-mail desconhecido é erro, não convite a criar.
 *   - NÃO imprime a senha, nem a antiga nem a nova.
 *
 * O que ele faz além de trocar a senha: DERRUBA TODAS AS SESSÕES da conta. Uma
 * sessão aberta sobreviver a um reset de senha anula o motivo de resetar — se a
 * troca foi por suspeita de comprometimento, quem estava dentro continuaria
 * dentro.
 *
 * Roda sob tsx porque importa a config de auth em TypeScript (fonte única de
 * verdade: mesma instância `adminAuth` que o app usa). Carrega apps/admin/
 * .env.local para ter DATABASE_URL / DIRECT_URL / ADMIN_BETTER_AUTH_SECRET.
 *
 * ⚠️ O hash é gerado por `ctx.password.hash()` — scrypt no formato do Better
 * Auth. NÃO dá para escrever um hash bcrypt/argon na coluna à mão: o login
 * verifica com o hasher da lib e não reconheceria o formato.
 *
 * Guard de acesso a dado (check-admin-access.mjs): este arquivo NÃO precisa de
 * entrada em EXCECOES. Ele nunca importa @repo/db nem usa o client `prisma` —
 * fala com o banco só pelo internalAdapter do Better Auth, através de
 * `lib/admin-auth.ts`, que já é a exceção registrada.
 */

import process from "node:process";
import path from "node:path";
import readline from "node:readline";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

const out = (line = "") => process.stdout.write(`${line}\n`);
const errOut = (line = "") => process.stderr.write(`${line}\n`);

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

// ── 1. Argumentos ─────────────────────────────────────────────────────────────
const { values } = parseArgs({
  options: {
    email: { type: "string" },
    password: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
  allowPositionals: false,
});

if (values.help) {
  out("Uso: pnpm admin:reset-password --email <email> [--password <senha nova>]");
  out("A senha é pedida de forma oculta quando --password não é passado.");
  out("O segundo fator (TOTP) NÃO é alterado.");
  process.exit(0);
}

// ── 2. Envs ─────────────────────────────────────────────────────────────────
// Carrega apps/admin/.env.local ANTES de importar a config (o import instancia
// o Prisma e o Better Auth, que leem essas envs). Best-effort: se as envs já
// vierem do ambiente, seguimos sem o arquivo.
if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(path.resolve(scriptDir, "../.env.local"));
  } catch {
    // Sem .env.local — validado logo abaixo pelas envs obrigatórias.
  }
}
if (!process.env.DATABASE_URL || !process.env.ADMIN_BETTER_AUTH_SECRET) {
  errOut(
    "Faltam envs. Preencha apps/admin/.env.local (DATABASE_URL, DIRECT_URL, " +
      "ADMIN_BETTER_AUTH_SECRET) antes de rodar. Nada foi alterado.",
  );
  process.exit(1);
}

const email = (values.email ?? "").trim().toLowerCase();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  errOut("Informe um e-mail válido com --email. Nada foi alterado.");
  process.exit(1);
}

/** Lê a senha de forma OCULTA (sem eco) quando não veio por flag. */
function promptHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error("Terminal não interativo — passe a senha com --password."));
      return;
    }
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    // Engole o eco das teclas: input totalmente oculto.
    rl._writeToOutput = () => {};
    process.stdout.write(question);
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

// ── 3. Localiza a conta ───────────────────────────────────────────────────────
// Import dinâmico DEPOIS das envs (o módulo instancia Prisma/Better Auth no load).
const { adminAuth } = await import("../lib/admin-auth.ts");
const ctx = await adminAuth.$context;

let found;
try {
  // `includeAccounts: true` é OBRIGATÓRIO: sem ele o retorno traz `accounts: []`
  // — array vazio, não `undefined` —, e "não pedi" fica indistinguível de "não
  // tem". Precisamos da conta de credencial de verdade (ver passo 4).
  found = await ctx.internalAdapter.findUserByEmail(email, { includeAccounts: true });
} catch (error) {
  errOut(
    `Erro ao consultar o banco: ${error instanceof Error ? error.message : String(error)}. Nada alterado.`,
  );
  process.exit(1);
}

if (!found) {
  errOut(
    `Não existe Admin com o e-mail ${email}. Este script NÃO cria conta — ` +
      `para provisionar uma nova use \`pnpm admin:create-user\`. Nada alterado.`,
  );
  process.exit(1);
}

// A trava que evita o pior modo de falha deste script. `updatePassword` filtra
// por providerId === "credential" e usa updateMany: se essa conta não existir,
// ele atualiza ZERO linhas e retorna void, sem erro. O script diria "senha
// trocada" e o login continuaria recusando — e a pessoa passaria meia hora
// achando que digitou errado. Checamos ANTES.
const credential = (found.accounts ?? []).find((a) => a.providerId === "credential");
if (!credential) {
  errOut(
    `O Admin ${email} existe, mas não tem conta de credencial (e-mail/senha) — ` +
      `não há senha para resetar. Isso não deveria acontecer numa conta criada ` +
      `pelo create-admin-user.mjs; investigue antes de mexer. Nada alterado.`,
  );
  process.exit(1);
}

// ── 4. Senha nova ─────────────────────────────────────────────────────────────
out("");
out(`Resetando a senha de: ${found.user.name} <${found.user.email}>`);
out("O segundo fator (TOTP) NÃO será alterado — seu autenticador continua valendo.");
out("Todas as sessões abertas desta conta serão encerradas.");
out("");

let password = values.password;
if (!password) {
  password = await promptHidden("Senha NOVA (mín. 12 caracteres): ");
}
if (!password || password.length < 12) {
  errOut("A senha precisa ter ao menos 12 caracteres. Nada alterado.");
  process.exit(1);
}
// Piso do servidor (admin-auth.ts, finding F5). Repetido aqui para falhar antes
// de escrever, não depois.
if (password.length > 128) {
  errOut("A senha excede o máximo de 128 caracteres. Nada alterado.");
  process.exit(1);
}

if (!values.password) {
  const confirma = await promptHidden("Repita a senha nova: ");
  if (confirma !== password) {
    errOut("As senhas não conferem. Nada alterado.");
    process.exit(1);
  }
}

// ── 5. Grava e confere ────────────────────────────────────────────────────────
try {
  // scrypt no formato do Better Auth — o mesmo hasher que o sign-in verifica.
  const hash = await ctx.password.hash(password);
  await ctx.internalAdapter.updatePassword(found.user.id, hash);

  // Verificação de verdade: relê a linha do banco e confere que a senha nova
  // bate contra o hash PERSISTIDO. Sem isto estaríamos confiando num método que
  // retorna void — o mesmo que não retorna nada quando não acha a linha.
  const depois = await ctx.internalAdapter.findAccounts(found.user.id);
  const credDepois = depois.find((a) => a.providerId === "credential");
  const ok =
    credDepois?.password &&
    (await ctx.password.verify({ password, hash: credDepois.password }));
  if (!ok) {
    throw new Error(
      "a senha não confere com o hash gravado — a atualização não teve efeito",
    );
  }

  // Derruba TODAS as sessões (nome certo é deleteUserSessions; `deleteSessions`
  // recebe tokens e ignoraria um userId em silêncio).
  await ctx.internalAdapter.deleteUserSessions(found.user.id);

  out("");
  out(`Senha redefinida para ${found.user.email}.`);
  out("Sessões abertas: encerradas (se você estava logado em outro lugar, caiu).");
  out("No próximo login: senha nova + o TOTP do seu autenticador de sempre.");
  out("");

  process.exit(0);
} catch (error) {
  errOut(
    `Erro ao redefinir a senha: ${error instanceof Error ? error.message : String(error)}.`,
  );
  errOut(
    "Se a mensagem acima disser que a atualização não teve efeito, a senha " +
      "ANTIGA continua valendo — nada foi quebrado, mas nada foi trocado.",
  );
  process.exit(1);
}
