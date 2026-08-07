/**
 * Templates HTML dos e-mails transacionais da Zyma (verificação, boas-vindas,
 * suporte).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE MORAM EM `@repo/core` E NÃO EM `apps/web` (SPEC-ADMIN-OPERACAO, s3)
 *
 * Nasceram em `apps/web/lib/email-templates.ts` e saíram de lá quando o painel
 * admin passou a responder chamado: o e-mail "o suporte respondeu" é disparado
 * pelo módulo compartilhado `@repo/db/support-reply`, chamado pelos DOIS apps.
 * Uma segunda cópia do template divergiria na primeira revisão de copy — e a
 * pessoa receberia um e-mail diferente dependendo de qual app respondeu.
 *
 * O arquivo é PURO: sem Next, sem Prisma, sem provedor. Quem envia é injetado
 * por quem chama (`sendEmail` no web, `lib/email.ts` no admin).
 * `apps/web/lib/email-templates.ts` continua existindo como reexport, para os
 * quatro pontos de chamada do web não mudarem de caminho.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * E-mail não é página web: cada cliente (Gmail, Outlook, Apple Mail) suporta um
 * subset diferente de CSS. Por isso tudo aqui é tabela + estilo inline + cor fixa
 * em hex — variável CSS, classe e `<style>` externo não sobrevivem. O logo é PNG
 * por URL absoluta (`NEXT_PUBLIC_APP_URL`): SVG é removido pelo Gmail e a imagem
 * não existe na caixa de quem recebe. `color-scheme: light` evita a inversão
 * automática que o Apple Mail faz no modo escuro e que quebraria o verde da marca.
 */

// Paleta da marca fixada em hex (ver nota acima sobre variáveis CSS em e-mail).
const GREEN = "#006948";
const PAGE_BG = "#f4f6f5";
const CARD_BG = "#ffffff";
const CARD_BORDER = "#e3e8e5";
const DIVIDER = "#eef1ef";
const HEADING = "#1a1c1a";
const BODY = "#3a453f";
const FALLBACK = "#5c6b63";
// Rodapé sobre o card branco: #8a968f dava 3,07:1 e reprovava WCAG AA (≥4,5:1).
// Reaproveita a tinta do FALLBACK (#5c6b63 → 5,62:1), da mesma paleta.
const FOOTER = "#5c6b63";
const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const BUTTON =
  `display:inline-block;background:${GREEN};color:#ffffff;text-decoration:none;` +
  "font-weight:600;font-size:15px;line-height:1;padding:13px 26px;border-radius:8px;";

/** Conteúdo pronto de um e-mail: casa com o formato aceito por `sendEmail`. */
export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

/** Origem pública do app — base do logo e dos links (mesmo default do convite). */
function appBaseUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

/**
 * Origem do PAINEL ADMIN (porta 3002), que é um app DIFERENTE do web.
 *
 * Env própria, e não `NEXT_PUBLIC_APP_URL`: aquela resolve o dashboard clínico,
 * e um link para a fila de suporte montado com ela levaria o time da Zyma para
 * `app.zyma.com.br/suporte` — a tela do CLIENTE, autenticada por outra
 * instância de auth. O link simplesmente não funcionaria, e o sintoma seria
 * "o e-mail interno está quebrado", não "a env está errada".
 *
 * `ADMIN_BASE_URL` é server-only de propósito (sem `NEXT_PUBLIC_`): ela só é
 * lida ao montar e-mail INTERNO, no servidor. Publicá-la no bundle do cliente
 * seria anunciar o endereço do backoffice para quem abre o app da clínica.
 *
 * Fallback consciente: `http://localhost:3002` é a porta de dev do
 * `apps/admin` (package.json: `next dev --port 3002`). Em produção sem a env, o
 * e-mail interno chega com um link para localhost — visivelmente errado para
 * quem o recebe, que é melhor que um link plausível para a tela errada.
 */
function adminBaseUrl(): string {
  return process.env.ADMIN_BASE_URL ?? "http://localhost:3002";
}

/**
 * Escapa o texto vindo do usuário (nome) antes de interpolar no HTML do e-mail.
 * Script não roda em cliente de e-mail, mas um nome com `<`/`>` quebraria o layout.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Molda o corpo e o rodapé no layout branded compartilhado — header verde com o
 * logo, card branco centralizado e rodapé com divisória.
 */
function shell(contentHtml: string, footerHtml: string): string {
  const logo = `${appBaseUrl()}/brand/zyma-logo-dark.png`;
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
</head>
<body style="margin:0;padding:0;background:${PAGE_BG};-webkit-text-size-adjust:100%;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAGE_BG};">
<tr><td align="center" style="padding:24px 16px;">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="width:480px;max-width:100%;background:${CARD_BG};border:1px solid ${CARD_BORDER};border-radius:12px;overflow:hidden;font-family:${FONT};">
<tr><td style="background:${GREEN};padding:18px 28px;">
<img src="${logo}" alt="Zyma" width="76" height="28" style="display:block;border:0;height:28px;width:auto;">
</td></tr>
<tr><td style="padding:28px;">
${contentHtml}
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid ${DIVIDER};">
${footerHtml}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/**
 * Monta o e-mail de verificação de conta — CTA único de confirmação, com o link
 * repetido em texto como plano B (cliente que não renderiza o botão) e aviso de
 * "se não foi você".
 */
export function verificationEmail(url: string): EmailContent {
  const content =
    `<h1 style="margin:0 0 12px;font-size:19px;font-weight:600;color:${HEADING};">Confirme seu e-mail</h1>` +
    `<p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:${BODY};">Falta um passo para ativar sua conta na Zyma. Confirme que este endereço é seu para começar a usar.</p>` +
    `<a href="${url}" style="${BUTTON}">Confirmar e-mail</a>` +
    `<p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:${FALLBACK};">Se o botão não funcionar, copie e cole este link no navegador:<br><a href="${url}" style="color:${GREEN};word-break:break-all;">${url}</a></p>`;
  const footer =
    `<p style="margin:0;font-size:12px;line-height:1.6;color:${FOOTER};">Você recebeu este e-mail porque criaram uma conta na Zyma com este endereço. Se não foi você, ignore esta mensagem.</p>`;
  return {
    subject: "Confirme seu e-mail na Zyma",
    text:
      `Falta um passo para ativar sua conta na Zyma. Confirme seu e-mail neste link:\n${url}\n\n` +
      "Se não foi você, ignore esta mensagem.",
    html: shell(content, footer),
  };
}

/** Rótulo em pt-BR da categoria do chamado (o enum é em inglês só no banco). */
const CATEGORIA_LABEL: Record<string, string> = {
  PROBLEMA: "problema",
  SUGESTAO: "sugestão",
  DUVIDA: "dúvida",
  COBRANCA: "cobrança",
};

/**
 * E-mail de "o suporte respondeu" (SPEC-WEB-SITE 4.3).
 *
 * ⚠️ O QUE ESTE E-MAIL NÃO CARREGA — e por quê.
 *
 * Nem o corpo da resposta, nem o assunto que a pessoa escreveu. O produto avisa
 * na tela para não escrever dado de paciente no chamado, mas aviso não é
 * garantia: o texto pode ter PHI. E-mail atravessa provedores, fica em caixa de
 * entrada no celular e é o canal menos controlado que existe — então ele leva
 * só o ATO ("respondemos") e o LINK. Quem quiser ler, lê autenticado.
 *
 * A categoria entra porque é um enum fechado, escolhido numa lista: não tem como
 * conter texto do usuário. É o suficiente para reconhecer o chamado quando há
 * mais de um aberto.
 */
export function supportReplyEmail(input: {
  ticketId: string;
  category: string;
  clinicName?: string | null;
}): EmailContent {
  const url = `${appBaseUrl()}/suporte/${encodeURIComponent(input.ticketId)}`;
  const categoria = CATEGORIA_LABEL[input.category] ?? "chamado";
  const clinica = input.clinicName?.trim();
  const contexto = clinica ? ` da clínica ${escapeHtml(clinica)}` : "";
  const content =
    `<h1 style="margin:0 0 12px;font-size:19px;font-weight:600;color:${HEADING};">O suporte respondeu você</h1>` +
    `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:${BODY};">Respondemos o seu chamado de ${categoria}${contexto}. A conversa continua dentro da Zyma.</p>` +
    `<p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:${BODY};">Por segurança, a resposta não vai por e-mail: ela fica no app, onde só quem tem acesso à clínica lê.</p>` +
    `<a href="${url}" style="${BUTTON}">Ler a resposta</a>` +
    `<p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:${FALLBACK};">Se o botão não funcionar, copie e cole este link no navegador:<br><a href="${url}" style="color:${GREEN};word-break:break-all;">${url}</a></p>`;
  const footer =
    `<p style="margin:0;font-size:12px;line-height:1.6;color:${FOOTER};">Você recebeu este e-mail porque abriu um chamado no suporte da Zyma.</p>`;
  return {
    subject: "O suporte da Zyma respondeu seu chamado",
    text:
      `Respondemos o seu chamado de ${categoria}${clinica ? ` da clínica ${clinica}` : ""}.\n\n` +
      "Por segurança, a resposta não vai por e-mail: ela fica no app.\n\n" +
      `Leia em: ${url}`,
    html: shell(content, footer),
  };
}

/**
 * E-mail INTERNO: "uma clínica abriu um chamado".
 *
 * ⚠️ NÃO É PARA O CLIENTE. Vai para a caixa da Zyma (`SUPPORT_INBOX_EMAIL`).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O LINK (SPEC-ADMIN-OPERACAO sprint 3)
 *
 * Este e-mail nasceu SEM link, e não por esquecimento: a fila do admin não
 * existia, então o botão apontaria para o nada. Ela existe desde o sprint 3 —
 * `/suporte/[ticketId]` no painel —, e o botão entrou.
 *
 * O destino é o PAINEL (porta 3002, `ADMIN_BASE_URL`), não o app da clínica.
 * Montá-lo com `appBaseUrl()` levaria o time para a tela do cliente, com outra
 * instância de auth — ver `adminBaseUrl()`.
 *
 * ⚠️ O QUE ELE NÃO CARREGA — mesma razão do `supportReplyEmail`, com um
 * agravante.
 *
 * Nem o assunto, nem o corpo. O produto avisa na tela para não escrever dado de
 * paciente no chamado, mas aviso não é garantia, e a trilha de auditoria da
 * abertura já registra essa decisão por escrito ("sem assunto e sem corpo: os
 * dois são texto livre do usuário", `actions/support.ts`). O agravante é o
 * destino: este e-mail sai da fronteira do produto para uma caixa de entrada
 * comum — é onde um PHI digitado apesar do aviso viajaria mais longe.
 *
 * O link NÃO afrouxa isso: ele leva a uma tela autenticada com 2FA obrigatório,
 * e o `ticketId` é um cuid opaco — o mesmo id que já estava no corpo do e-mail
 * em texto antes de haver botão.
 *
 * A assinatura é a garantia, não o texto: ela aceita só categoria (enum
 * fechado), nome da clínica e id. Não há por onde um campo livre entrar sem
 * alguém mudar o tipo de propósito.
 */
export function supportTicketOpenedEmail(input: {
  ticketId: string;
  category: string;
  clinicName?: string | null;
}): EmailContent {
  const categoria = CATEGORIA_LABEL[input.category] ?? "chamado";
  const clinica = input.clinicName?.trim();
  const deQuem = clinica ? escapeHtml(clinica) : "Uma clínica";
  const url = `${adminBaseUrl()}/suporte/${encodeURIComponent(input.ticketId)}`;
  const content =
    `<h1 style="margin:0 0 12px;font-size:19px;font-weight:600;color:${HEADING};">Novo chamado de suporte</h1>` +
    `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:${BODY};"><strong>${deQuem}</strong> abriu um chamado de <strong>${categoria}</strong>.</p>` +
    `<p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:${BODY};">O assunto e a mensagem não vão por e-mail: ficam no produto, onde a leitura é autenticada. Abra o painel para responder.</p>` +
    `<a href="${url}" style="${BUTTON}">Abrir no painel</a>` +
    `<p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:${FALLBACK};">Se o botão não funcionar, copie e cole este link no navegador:<br><a href="${url}" style="color:${GREEN};word-break:break-all;">${url}</a></p>` +
    `<p style="margin:12px 0 0;font-size:13px;line-height:1.6;color:${FALLBACK};">Chamado <code style="font-family:ui-monospace,monospace;">${escapeHtml(input.ticketId)}</code></p>`;
  const footer =
    `<p style="margin:0;font-size:12px;line-height:1.6;color:${FOOTER};">Aviso interno da Zyma. Você recebe este e-mail porque esta caixa está configurada como destino do suporte.</p>`;
  return {
    subject: `Novo chamado de ${categoria}${clinica ? ` — ${clinica}` : ""}`,
    text:
      `${deQuem} abriu um chamado de ${categoria}.\n\n` +
      "O assunto e a mensagem não vão por e-mail: ficam no produto, com leitura autenticada.\n\n" +
      `Responda no painel: ${url}\n\n` +
      `Chamado: ${input.ticketId}`,
    html: shell(content, footer),
  };
}

/**
 * Monta o e-mail de boas-vindas — disparado depois da verificação, saúda pelo
 * primeiro nome (quando houver) e leva de volta ao app com o mote da marca.
 */
export function welcomeEmail(name?: string | null): EmailContent {
  const first = name?.trim().split(/\s+/)[0];
  const heading = first ? `Tudo pronto, ${escapeHtml(first)}.` : "Tudo pronto.";
  const appUrl = appBaseUrl();
  const content =
    `<h1 style="margin:0 0 12px;font-size:19px;font-weight:600;color:${HEADING};">${heading}</h1>` +
    `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:${BODY};">Sua conta está ativa. Na Zyma, o prontuário se escreve durante a consulta. Você revisa e aprova.</p>` +
    `<p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:${BODY};">Menos tela, mais paciente.</p>` +
    `<a href="${appUrl}" style="${BUTTON}">Entrar na Zyma</a>`;
  const footer =
    `<p style="margin:0;font-size:12px;line-height:1.6;color:${FOOTER};">Você está recebendo este e-mail porque ativou sua conta na Zyma.</p>`;
  return {
    subject: "Bem-vindo à Zyma",
    text:
      `${first ? `Tudo pronto, ${first}.` : "Tudo pronto."}\n\n` +
      "Sua conta na Zyma está ativa. O prontuário se escreve durante a consulta. Você revisa e aprova.\n\n" +
      `Entre em: ${appUrl}\n\n` +
      "Menos tela, mais paciente.",
    html: shell(content, footer),
  };
}
