import { NextResponse, type NextRequest } from "next/server";
import type { SignatureCallbackError } from "@repo/contracts";
import { sanitizarSessoesDeAssinatura, withTenant } from "@repo/db";
import { getSession } from "@/lib/tenant";
import { buildSignature, signatureRedirectUri } from "@/lib/signature";

export const runtime = "nodejs";

/**
 * Callback da autorização do certificado: o PSC redireciona de volta com o
 * `code` e o `state` que geramos. Segurança: rota autenticada (dentro do
 * guard do proxy) + state de uso único com expiração curta + o dono do state
 * precisa ser o usuário logado (anti-CSRF).
 */
export async function GET(req: NextRequest) {
  const auth = await getSession();
  const tenantId = auth?.session.activeOrganizationId;
  if (!auth || !tenantId) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  const state = params.state;
  /*
   * `SignatureCallbackError` e não `string`: o texto que o médico lê é um
   * `Record` indexado por este tipo, então motivo novo sem tradução não
   * compila. Era string solta até o sprint 2, e o resultado foi a SPEC
   * contando cinco motivos, a rota tendo seis e a tela mostrando zero.
   */
  const fail = (reason: SignatureCallbackError) =>
    NextResponse.redirect(new URL(`/encontros?assinatura=erro&motivo=${reason}`, req.url));

  if (!state) return fail("state_ausente");

  const session = await withTenant(tenantId, (tx) =>
    tx.signatureSession.findFirst({ where: { state, status: "PENDENTE" } }),
  );
  if (!session) return fail("state_invalido");
  if (session.userId !== auth.user.id) return fail("usuario_diferente");
  if (session.expiresAt && session.expiresAt < new Date()) {
    await withTenant(tenantId, (tx) =>
      tx.signatureSession.update({
        where: { id: session.id },
        /* O verifier morre junto com o `state`: esta sessão não completa
           mais, e segredo sem uso não fica na linha. */
        data: { status: "EXPIRADA", state: null, codeVerifier: null },
      }),
    );
    return fail("state_expirado");
  }

  const code = params.code;
  if (!code) return fail("code_ausente");

  /*
   * O `code_verifier` do par PKCE, gravado por `startSignatureAuth` junto com
   * o `state`. Sem ele o `/token` responderia `invalid_grant`, e a diferença
   * entre falhar AQUI e falhar LÁ é que aqui a mensagem diz a verdade: o
   * problema é nosso, não do PSC nem do certificado do médico.
   *
   * ⚠️ Falhar ANTES de chamar a API é o ponto (AC-2.1.2). Uma tentativa de
   * troca sem verifier não recupera nada e ainda gasta a autorização.
   */
  const codeVerifier = session.codeVerifier;
  if (!codeVerifier) return fail("verifier_ausente");

  try {
    const { credential } = await buildSignature().completeAuth({
      code,
      codeVerifier,
      pscName: session.provider,
      redirectUri: signatureRedirectUri(),
    });
    /*
     * R6: a janela é a que o PSC CONCEDEU, e ela já vem calculada de
     * `expires_in` no adapter. Não existe mais um teto nosso por cima — o
     * antigo `SIGNATURE_SESSION_LIFETIME_SEC` prometia 8 h fixas e podia
     * anunciar uma sessão maior do que a que o provedor deu.
     */
    const expiresAt = credential.expiresAt;
    /*
     * A duração concedida, em segundos, derivada do mesmo `expiresAt` que o
     * adapter calculou a partir do `expires_in`. É ela que a tela mostra —
     * `lifetimeSec` (o pedido) fica só para diagnóstico.
     *
     * `Math.max(0, …)`: um PSC que devolva janela já vencida grava 0, não um
     * negativo que a interface formataria como se fosse tempo restante.
     */
    const grantedSec = Math.max(
      0,
      Math.round((expiresAt.getTime() - Date.now()) / 1000),
    );
    /*
     * 🔴 JANELA QUE JÁ NASCE MORTA NÃO VIRA SESSÃO ATIVA — achado A16.
     *
     * O gate mediu o callback marcando `ATIVA` e, três linhas depois, o
     * saneamento apagando a credencial que ele mesmo tinha acabado de gravar.
     * O saneamento estava CERTO (credencial de janela vencida não serve para
     * nada); errado era ativar.
     *
     * O efeito para o médico era o pior possível: a tela dizia "conectado",
     * nenhum erro aparecia, e assinar falhava sem explicação. Recusar aqui
     * troca isso por uma frase que diz o que houve e o que fazer.
     *
     * ⚠️ Não é caso de canto inventado: o `expires_in` é do PSC, e a R6 diz
     * que quem manda é ele. Um provedor com relógio adiantado, ou um token
     * emitido no limite, chega aqui.
     */
    if (grantedSec === 0) {
      console.error("[signature] o PSC concedeu janela já vencida:", {
        provider: session.provider,
        expiresAt: expiresAt.toISOString(),
      });
      return fail("janela_vencida");
    }
    await withTenant(tenantId, async (tx) => {
      await tx.signatureSession.update({
        where: { id: session.id },
        data: {
          status: "ATIVA",
          state: null, // uso único
          /* Uso único também, e no MESMO update: o verifier já cumpriu o
             papel dele no `/token` acima. Deixá-lo na linha permitiria uma
             segunda troca com o mesmo par se o `state` voltasse por outro
             caminho. */
          codeVerifier: null,
          credential: JSON.parse(JSON.stringify(credential)),
          expiresAt,
          grantedSec,
        },
      });
      /*
       * 🔴 RECONECTAR ENCERRA A SESSÃO ANTERIOR — achado A13.
       *
       * O predicado do saneamento é honesto ("esta sessão ainda dá para
       * usar?"), e uma sessão SUPERADA com janela aberta ainda daria. Só que
       * as três leituras pegam a mais RECENTE (`orderBy createdAt desc`),
       * então a anterior é inalcançável pelo produto — e ficava até 24 h com
       * access token do PSC e CPF do médico dentro.
       *
       * Encerrar aqui é o que torna "superada" e "morta" a mesma coisa, e é o
       * que faz o saneamento logo abaixo alcançá-la.
       *
       * ⚠️ Não há perda: a sessão anterior só é encerrada quando uma NOVA
       * completou com sucesso. Reconexão abandonada no meio não passa por
       * aqui — ela morre pelo relógio, como qualquer PENDENTE.
       */
      await tx.signatureSession.updateMany({
        where: {
          userId: auth.user.id,
          status: "ATIVA",
          id: { not: session.id },
        },
        data: { status: "EXPIRADA", expiresAt: new Date() },
      });
      /*
       * E o saneamento logo em seguida, no mesmo passo — o caso comum não deve
       * esperar o cron diário para o token sair da linha.
       *
       * 🔴 O escopo é `"medico"` e isso NÃO é opcional: `withTenant` isola a
       * CLÍNICA, não a pessoa. Sem ele, este médico varre as sessões dos
       * colegas — foi a regressão A6-R1, que os dois gates acharam de forma
       * independente contra o Postgres.
       */
      await sanitizarSessoesDeAssinatura(tx, new Date(), {
        escopo: "medico",
        userId: auth.user.id,
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: auth.user.id,
          action: "signature.connected",
          /* Pedido e concedido lado a lado: é o par que responde "por que a
             sessão do médico durou menos do que ele escolheu?". */
          metadata: {
            provider: session.provider,
            expiresAt: expiresAt.toISOString(),
            lifetimeSec: session.lifetimeSec,
            grantedSec,
          },
        },
      });
    });
  } catch (error) {
    console.error("[signature] callback falhou:", error);
    /*
     * O verifier morre aqui também. Ele era deixado de pé de propósito, para
     * o médico poder tentar de novo — mas o `code` do PSC já foi consumido na
     * tentativa que falhou, então a retentativa deste MESMO fluxo não funciona
     * de qualquer forma: reconectar passa por `startSignatureAuth`, que abre
     * um par novo. O que a permanência garantia, na prática, era só um segredo
     * pendurado para sempre no fluxo que ninguém retomou (achado A6).
     *
     * ⚠️ O `state` FICA. Anulá-lo transformaria um segundo callback do mesmo
     * fluxo em `state_invalido` ("comece de novo") em vez de
     * `autorizacao_falhou` ("seu provedor recusou") — trocar a mensagem certa
     * pela genérica é perder o diagnóstico que o médico precisa.
     */
    await withTenant(tenantId, (tx) =>
      tx.signatureSession.update({
        where: { id: session.id },
        data: { codeVerifier: null },
      }),
    ).catch(() => undefined);
    return fail("autorizacao_falhou");
  }

  const back = session.returnTo ?? "/encontros";
  const url = new URL(back, req.url);
  url.searchParams.set("assinatura", "conectada");
  return NextResponse.redirect(url);
}
