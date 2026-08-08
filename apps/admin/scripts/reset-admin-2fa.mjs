/**
 * Re-provisionamento do segundo fator (TOTP) de uma conta de Admin existente.
 *
 * Para quando o autenticador se perdeu, ficou ambíguo (duas entradas "Zyma
 * Admin" e ninguém sabe qual é a boa) ou vai mudar de aparelho/conta Google.
 * Gera segredo NOVO, QR novo e backup codes novos — os antigos param de valer
 * na hora.
 *
 * Uso (a partir de apps/admin/):
 *   pnpm admin:reset-2fa --email voce@zyma.com.br
 *   pnpm admin:reset-2fa --email voce@zyma.com.br --diagnostico
 *
 * `--diagnostico` só LÊ e imprime o estado (contas existentes, linhas de 2FA,
 * contador de falhas, lock ativo) e sai sem alterar nada. Rode isso primeiro:
 * na maioria das vezes ele já responde por que o login estava falhando, e aí
 * não precisa torrar o autenticador à toa.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELE FALA COM O ADAPTER E NÃO COM A API
 *
 * O `disableTwoFactor` da lib exige uma sessão ativa (sensitiveSessionMiddleware),
 * e o login de quem tem 2FA ligado NÃO devolve sessão — devolve
 * `{ twoFactorRedirect: true }` e um cookie temporário. Quem perdeu o
 * autenticador nunca fecha esse ciclo. Então a única saída é desligar o flag
 * pelo adapter, entrar normalmente (agora sem desafio) e religar o 2FA.
 *
 * ⚠️ JANELA DE RISCO, e ela é real: entre desligar o flag e o `enableTwoFactor`
 * concluir, a conta fica logável SÓ COM SENHA. Por isso a senha é conferida
 * ANTES de qualquer escrita — é a falha mais provável do caminho, e checá-la
 * antes tira a maior parte do risco. Se ainda assim quebrar no meio, o script
 * grita e diz exatamente o que fazer: rodar de novo.
 *
 * A alternativa (deixar `twoFactorEnabled: true` com a linha apagada) seria
 * PIOR: o login responderia `twoFactorRedirect` com `twoFactorMethods: []` —
 * tranca sem saída, nem senha nem código resolvem.
 *
 * ⚠️ Depende do B47 estar corrigido (migration `20260805000000_admin_2fa_lockout`).
 * Sem as colunas `failedVerificationCount`/`lockedUntil`, o `enableTwoFactor`
 * morre no INSERT. E lembre que `prisma generate` só vale depois de reiniciar
 * quem estiver segurando o client antigo.
 *
 * Guard de acesso a dado: este arquivo NÃO precisa de entrada em EXCECOES —
 * nunca importa @repo/db nem usa o client `prisma`, fala com o banco só pelo
 * contexto do Better Auth, via lib/admin-auth.ts (que já é a exceção registrada).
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
    password: { type: "string" },
    diagnostico: { type: "boolean" },
    help: { type: "boolean", short: "h" },
  },
  allowPositionals: false,
});

if (values.help) {
  out("Uso: pnpm admin:reset-2fa --email <email> [--password <senha>] [--diagnostico]");
  out("");
  out("  --diagnostico   só lê e imprime o estado; não altera nada.");
  out("");
  out("Gera segredo TOTP novo. O autenticador e os backup codes ATUAIS param");
  out("de valer. A senha NÃO é alterada.");
  process.exit(0);
}

// ── 2. Envs ─────────────────────────────────────────────────────────────────
if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(path.resolve(scriptDir, "../.env.local"));
  } catch {
    // Sem .env.local — validado logo abaixo.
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

/** Lê a senha de forma OCULTA (sem eco). */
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
    rl._writeToOutput = () => {};
    process.stdout.write(question);
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

/** Pergunta visível (para confirmação, que não é segredo). */
function promptVisivel(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error("Terminal não interativo — rode num shell interativo."));
      return;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

// ── 3. Contexto e conta ───────────────────────────────────────────────────────
const { adminAuth } = await import("../lib/admin-auth.ts");
const ctx = await adminAuth.$context;

const found = await ctx.internalAdapter.findUserByEmail(email, { includeAccounts: true });
if (!found) {
  errOut(`Não existe Admin com o e-mail ${email}. Nada alterado.`);
  process.exit(1);
}
const credential = (found.accounts ?? []).find((a) => a.providerId === "credential");
if (!credential) {
  errOut(
    `O Admin ${email} não tem conta de credencial (e-mail/senha). Estado ` +
      `inesperado — investigue antes de mexer. Nada alterado.`,
  );
  process.exit(1);
}

// ── 4. Diagnóstico ────────────────────────────────────────────────────────────
// Sempre roda, mesmo no caminho de reset: se algo der errado depois, o estado
// de ANTES fica no terminal. As leituras vão em try/catch porque são um extra —
// falha de diagnóstico não pode impedir o conserto.
out("");
out("── Estado atual ────────────────────────────────────────────");
out(`Conta alvo: ${found.user.name} <${found.user.email}>`);
out(`  id: ${found.user.id}`);
out(`  twoFactorEnabled: ${found.user.twoFactorEnabled ?? false}`);

// Quantas contas de Admin existem? Se forem duas, as duas entradas do
// autenticador podem ser de CONTAS diferentes, não duplicata da mesma — e o
// remédio muda completamente.
try {
  const todos = await ctx.internalAdapter.listUsers();
  const lista = Array.isArray(todos) ? todos : (todos?.users ?? []);
  out("");
  out(`Contas de Admin no banco: ${lista.length}`);
  for (const u of lista) {
    const marca = u.id === found.user.id ? "→" : " ";
    out(`  ${marca} ${u.email}  (2FA: ${u.twoFactorEnabled ?? false})`);
  }
  if (lista.length > 1) {
    out("");
    out("  ⚠️ Mais de uma conta. Se o autenticador tem duas entradas, confira o");
    out("     e-mail no rótulo de cada uma — pode não ser duplicata, e sim a");
    out("     entrada da OUTRA conta.");
  }
} catch (error) {
  out(`  (não deu para listar as contas: ${error instanceof Error ? error.message : String(error)})`);
}

// Linhas de 2FA + o estado de lockout que o B47 escondia.
let linhas2fa = null;
try {
  linhas2fa = await ctx.adapter.findMany({
    model: "twoFactor",
    where: [{ field: "userId", value: found.user.id }],
  });
  out("");
  out(`Linhas de segundo fator: ${linhas2fa.length}`);
  for (const linha of linhas2fa) {
    const lock = linha.lockedUntil ? new Date(linha.lockedUntil) : null;
    const travado = lock && lock.getTime() > Date.now();
    out(`  verified: ${linha.verified}`);
    out(`  falhas acumuladas: ${linha.failedVerificationCount ?? 0}`);
    out(
      `  lockedUntil: ${lock ? lock.toISOString() : "null"}` +
        (travado
          ? `  ⛔ TRAVADO — faltam ${Math.ceil((lock.getTime() - Date.now()) / 60000)} min`
          : ""),
    );
    if (travado) {
      out("");
      out("  ⚠️ A conta está em LOCKOUT agora. Nesta janela o código CERTO também");
      out("     é recusado. Se você não quer trocar o segredo, basta esperar —");
      out("     mas rodar o reset abaixo também limpa o lock (a linha é refeita).");
    }
  }
  if (linhas2fa.length === 0) {
    out("  ⚠️ Nenhuma linha — nenhum autenticador vai funcionar, seja qual for.");
  }

  /*
   * ── O SEGREDO ATUAL AINDA DECIFRA O QUE ESTÁ GRAVADO? ──────────────────
   *
   * Esta checagem existe porque o diagnóstico FALHOU a promessa dele em
   * 08/08/2026: imprimiu `verified: true`, zero falhas e sem lock — tudo verde
   * — enquanto o login morria com `invalid tag` a cada tentativa.
   *
   * `invalid tag` é falha de decifra AES-GCM, não erro de senha nem de código.
   * O Better Auth guarda o segredo do TOTP CIFRADO com o
   * `ADMIN_BETTER_AUTH_SECRET`; se ele mudar, a linha continua íntegra e
   * perfeitamente saudável no banco, e mesmo assim nenhum código do mundo
   * entra. Nada em `lib/env.ts` detecta isso — ele valida tamanho e
   * placeholder, e trocar um segredo válido por outro segredo válido passa.
   *
   * O sintoma engana de propósito: a primeira etapa do login FUNCIONA (a senha
   * é conferida com scrypt, que não usa o segredo), então a pessoa vê o desafio
   * do 2FA aparecer e conclui que o problema é o autenticador.
   */
  const chave = process.env.ADMIN_BETTER_AUTH_SECRET;
  const comSegredo = linhas2fa?.find((l) => l.secret);
  if (chave && comSegredo) {
    out("");
    try {
      const { symmetricDecrypt } = await import("better-auth/crypto");
      await symmetricDecrypt({ key: chave, data: comSegredo.secret });
      out("Segredo: ✓ o ADMIN_BETTER_AUTH_SECRET atual decifra o TOTP gravado.");
    } catch {
      out("Segredo: ⛔ O ADMIN_BETTER_AUTH_SECRET ATUAL **NÃO** DECIFRA O TOTP GRAVADO.");
      out("");
      out("  É esta a causa do `invalid tag` no login, e não o autenticador:");
      out("  o TOTP foi cifrado com OUTRO segredo. A linha acima está saudável");
      out("  (verified, sem lock) e ainda assim nenhum código entra.");
      out("");
      out("  Duas saídas:");
      out("   1. restaurar o ADMIN_BETTER_AUTH_SECRET anterior no .env.local —");
      out("      preserva o autenticador que você já tem no celular;");
      out("   2. rodar este script SEM --diagnostico — regrava o TOTP sob o");
      out("      segredo atual, com QR e backup codes novos.");
      out("");
      out("  ⚠️ Se o segredo mudou por engano, prefira a 1: a 2 invalida o");
      out("     autenticador atual e os backup codes na hora.");
    }
  }
} catch (error) {
  out(`  (não deu para ler o segundo fator: ${error instanceof Error ? error.message : String(error)})`);
  out("  Se a mensagem citar `failedVerificationCount` ou `lockedUntil`, é o B47:");
  out("  rode a migration, `pnpm --filter @repo/db db:generate` e REINICIE o app.");
}
out("────────────────────────────────────────────────────────────");
out("");

if (values.diagnostico) {
  out("Modo --diagnostico: nada foi alterado.");
  process.exit(0);
}

// ── 5. Senha (conferida ANTES de escrever) ────────────────────────────────────
out("O reset vai gerar um segredo TOTP NOVO.");
out("As entradas atuais do autenticador e os backup codes atuais PARAM de valer.");
out("A senha NÃO será alterada.");
out("");

let password = values.password;
if (!password) {
  password = await promptHidden(`Senha ATUAL de ${email}: `);
}
if (!password) {
  errOut("Senha vazia. Nada alterado.");
  process.exit(1);
}

// Conferir aqui é o que encolhe a janela de risco: a senha errada é a causa
// mais provável de o enableTwoFactor falhar DEPOIS do flag já estar desligado.
const senhaOk = await ctx.password.verify({ password, hash: credential.password ?? "" });
if (!senhaOk) {
  errOut(
    "Senha incorreta — nada foi alterado. (Se você também perdeu a senha, " +
      "rode antes `pnpm admin:reset-password`.)",
  );
  process.exit(1);
}

if (!values.password) {
  const confirma = await promptVisivel('Digite "resetar" para confirmar: ');
  if (confirma.toLowerCase() !== "resetar") {
    out("Cancelado. Nada alterado.");
    process.exit(0);
  }
}

// ── 6. Desliga, entra, religa ─────────────────────────────────────────────────
let flagDesligada = false;

try {
  // 6a. Apaga a(s) linha(s) e DESLIGA o flag. O flag é o que o middleware de
  // sign-in consulta — sem desligar, o login continua respondendo
  // twoFactorRedirect e nunca entrega a sessão que o enable precisa.
  const apagadas = await ctx.adapter.deleteMany({
    model: "twoFactor",
    where: [{ field: "userId", value: found.user.id }],
  });
  await ctx.internalAdapter.updateUser(found.user.id, { twoFactorEnabled: false });
  flagDesligada = true;
  out(`Segundo fator removido (${apagadas ?? 0} linha(s)). A conta está SEM 2FA neste instante.`);

  // 6b. Login limpo, agora sem desafio.
  const signInRes = await adminAuth.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  if (!signInRes.ok) {
    throw new Error(`sign-in recusado (HTTP ${signInRes.status}).`);
  }
  const cookies = signInRes.headers.getSetCookie();
  const cookieHeader = cookies.map((c) => c.split(";")[0]).join("; ");
  // Cuidado: quando o 2FA ainda está ligado a resposta é 200 COM
  // `{ twoFactorRedirect: true }` e SEM cookie de sessão — `res.ok` não pega.
  // Se caímos aqui, o desligamento acima não pegou e seguir adiante só
  // produziria um erro obscuro no enable.
  if (!cookieHeader || cookieHeader.length === 0) {
    throw new Error(
      "o sign-in não devolveu cookie de sessão (provável twoFactorRedirect) — " +
        "o desligamento do segundo fator não teve efeito.",
    );
  }

  // 6c. Religa com segredo novo. Com skipVerificationOnEnable a linha nasce
  // verified:true e o flag do usuário volta a true automaticamente.
  const { totpURI, backupCodes } = await adminAuth.api.enableTwoFactor({
    body: { password },
    headers: { cookie: cookieHeader },
  });
  flagDesligada = false;

  // 6d. Encerra TODA sessão. Não dá para usar signOut com o cookie de cima: o
  // enable ROTACIONA a sessão, então aquele token já não existe e o signOut
  // apagaria o token errado, deixando viva a sessão nova — que nasceu sem
  // passar por 2FA nenhum.
  await ctx.internalAdapter.deleteUserSessions(found.user.id);

  // ── 7. Saída ────────────────────────────────────────────────────────────────
  const qr = await QRCode.toString(totpURI, { type: "terminal", small: true });
  out("");
  out(`Segundo fator reprovisionado para ${found.user.email}.`);
  out("");
  out("APAGUE as entradas antigas de 'Zyma Admin' no autenticador — elas não");
  out("valem mais. Escaneie esta, já no aparelho/conta que você quer usar:");
  out("");
  out(qr);
  out("Se preferir digitar manualmente, use o otpauth URI abaixo:");
  out(totpURI);
  out("");
  out("Backup codes NOVOS (guarde em local seguro — cada um serve UMA vez):");
  for (const codeLine of backupCodes) out(`  ${codeLine}`);
  out("");
  out("Os backup codes antigos foram invalidados. Sessões encerradas.");
  out("");

  process.exit(0);
} catch (error) {
  const msg = error instanceof Error ? error.message : String(error);
  errOut("");
  errOut(`Erro ao reprovisionar o segundo fator: ${msg}`);

  if (/failedVerificationCount|lockedUntil|Unknown argument/i.test(msg)) {
    errOut("");
    errOut("  Isso é o B47: o schema do AdminTwoFactor está atrás do plugin.");
    errOut("  Aplique a migration `20260805000000_admin_2fa_lockout`, rode");
    errOut("  `pnpm --filter @repo/db db:generate` e REINICIE quem estiver");
    errOut("  segurando o client antigo (o `pnpm dev` do admin, inclusive).");
  }

  if (flagDesligada) {
    errOut("");
    errOut("  ⛔ ATENÇÃO — A CONTA ESTÁ SEM SEGUNDO FATOR AGORA.");
    errOut(`     ${email} loga só com senha até isto ser refeito.`);
    errOut("     Rode este script de novo assim que resolver a causa acima.");
    errOut("     Não deixe assim: é um painel com acesso cross-tenant.");
    try {
      await ctx.internalAdapter.deleteUserSessions(found.user.id);
      errOut("     (as sessões abertas foram encerradas por precaução)");
    } catch {
      errOut("     (não foi possível encerrar as sessões — verifique manualmente)");
    }
  } else {
    errOut("  Nada foi alterado: o segundo fator antigo continua valendo.");
  }
  process.exit(1);
}
