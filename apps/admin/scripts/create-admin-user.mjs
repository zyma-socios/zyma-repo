/**
 * Provisionamento manual de uma conta de Admin (Feature 2.3 / US1).
 *
 * Não existe self-signup no Admin (D1): toda conta nasce aqui, rodado à mão pelo
 * operador. O script cria o AdminUser + a conta de credencial (e-mail/senha) e
 * já LIGA o segundo fator (TOTP), imprimindo no terminal o QR code, o otpauth
 * URI e os backup codes para você escanear no autenticador.
 *
 * Uso (a partir de apps/admin/):
 *   pnpm admin:create-user --email voce@zyma.com.br --name "Seu Nome"
 *   (a senha é pedida de forma oculta; ou passe --password, ciente de que ela
 *    fica no histórico do shell)
 *
 * Roda sob tsx porque importa a config de auth em TypeScript (fonte única de
 * verdade: mesma instância `adminAuth` que o app usa). Carrega apps/admin/
 * .env.local para ter DATABASE_URL / DIRECT_URL / ADMIN_BETTER_AUTH_SECRET.
 *
 * Regras: NUNCA imprime a senha. O otpauth URI e os backup codes SÃO impressos
 * de propósito — é o material que você precisa registrar no autenticador; trate
 * a saída como segredo e não a deixe em logs.
 */

import process from "node:process";
import path from "node:path";
import readline from "node:readline";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";

const out = (line = "") => process.stdout.write(`${line}\n`);
const errOut = (line = "") => process.stderr.write(`${line}\n`);

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

// ── 1. Argumentos ─────────────────────────────────────────────────────────────
const { values } = parseArgs({
  options: {
    email: { type: "string" },
    name: { type: "string" },
    password: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
  allowPositionals: false,
});

if (values.help) {
  out("Uso: pnpm admin:create-user --email <email> [--name <nome>] [--password <senha>]");
  out("A senha é pedida de forma oculta quando --password não é passado.");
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
      "ADMIN_BETTER_AUTH_SECRET) antes de rodar. Nada foi criado.",
  );
  process.exit(1);
}

const email = (values.email ?? "").trim().toLowerCase();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  errOut("Informe um e-mail válido com --email. Nada foi criado.");
  process.exit(1);
}
const name = (values.name ?? "").trim() || email.split("@")[0];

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

let password = values.password;
if (!password) {
  password = await promptHidden("Senha do novo Admin (mín. 12 caracteres): ");
}
if (!password || password.length < 12) {
  errOut("A senha precisa ter ao menos 12 caracteres. Nada foi criado.");
  process.exit(1);
}

// ── 3. Cria a conta + liga o TOTP ─────────────────────────────────────────────
// Import dinâmico DEPOIS das envs (o módulo instancia Prisma/Better Auth no load).
const { adminAuth } = await import("../lib/admin-auth.ts");

// Guarda para o rollback (finding F1): se a conta nascer mas o 2FA não ficar
// pronto, apagamos tudo. Uma conta de Admin SEM segundo fator é justamente o
// que a trava de duplicidade impediria de reconsertar num segundo run.
let createdUserId = null;
const ctx = await adminAuth.$context;

try {
  // Duplicidade: rodar 2x para o mesmo e-mail não cria conta duplicada.
  const existing = await ctx.internalAdapter.findUserByEmail(email);
  if (existing) {
    errOut(`Já existe um Admin com o e-mail ${email}. Nada foi criado.`);
    process.exit(1);
  }

  // Cria o usuário (já verificado — não há fluxo de e-mail no Admin) e a conta
  // de credencial, no mesmo padrão do sign-up do Better Auth (providerId
  // "credential", accountId = user.id, senha com hash da própria lib).
  const user = await ctx.internalAdapter.createUser({
    email,
    name,
    emailVerified: true,
  });
  createdUserId = user.id;
  const hash = await ctx.password.hash(password);
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: hash,
  });

  // Habilitar o TOTP exige uma sessão. Fazemos login (ainda sem 2FA) só para
  // obter o cookie, ligamos o segundo fator e em seguida revogamos essa sessão
  // de provisionamento — ela nasceu sem passar pelo 2FA e não deve sobreviver.
  const signInRes = await adminAuth.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  if (!signInRes.ok) {
    throw new Error("Falha ao autenticar a conta recém-criada para habilitar o TOTP.");
  }
  const cookieHeader = signInRes.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

  const { totpURI, backupCodes } = await adminAuth.api.enableTwoFactor({
    body: { password },
    headers: { cookie: cookieHeader },
  });

  try {
    await adminAuth.api.signOut({ headers: { cookie: cookieHeader } });
  } catch {
    // Não crítico: a sessão expira sozinha; a conta já exige TOTP no próximo login.
  }

  // ── 4. Saída ────────────────────────────────────────────────────────────────
  const qr = await QRCode.toString(totpURI, { type: "terminal", small: true });
  out("");
  out(`Admin criado: ${name} <${email}>`);
  out("");
  out("Escaneie este QR no seu app autenticador (Google Authenticator, 1Password, etc.):");
  out("");
  out(qr);
  out("Se preferir digitar manualmente, use o otpauth URI abaixo:");
  out(totpURI);
  out("");
  out("Backup codes (guarde em local seguro — cada um serve UMA vez):");
  for (const codeLine of backupCodes) out(`  ${codeLine}`);
  out("");
  out("A senha NÃO é exibida. No próximo login o TOTP será exigido.");

  process.exit(0);
} catch (error) {
  // Rollback (F1): se a conta chegou a ser criada mas o fluxo não terminou de
  // ligar o 2FA, desfaz — nunca deixar um Admin logável sem segundo fator.
  if (createdUserId) {
    try {
      await ctx.internalAdapter.deleteUser(createdUserId);
    } catch {
      errOut(
        `ATENÇÃO: a conta ${email} pode ter ficado meio-criada e o rollback ` +
          `falhou. Verifique/remova manualmente antes de re-rodar.`,
      );
    }
  }
  errOut(
    `Erro ao provisionar o Admin: ${error instanceof Error ? error.message : String(error)}. Nada persistido.`,
  );
  process.exit(1);
}
