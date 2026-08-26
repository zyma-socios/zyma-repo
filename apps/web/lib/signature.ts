import "server-only";
import {
  KNOWN_PSC_PROVIDERS,
  PscProviderSchema,
  SignatureCredentialSchema,
  type SignatureCredential,
  type SignatureProfile,
} from "@repo/contracts";
import type { SignaturePort } from "@repo/core";
import { CertillionSignatureAdapter, MockSignatureAdapter } from "@repo/core/adapters";

/**
 * Composição do SignaturePort (padrão de scribe-services.ts):
 * SIGNATURE_ADAPTER=certillion usa a API Certillion (exige CERTILLION_CLIENT_ID
 * e CERTILLION_CLIENT_SECRET; CERTILLION_ENV=test|production);
 * SIGNATURE_ADAPTER=mock assina com tarja "SEM VALIDADE" e mantém o fluxo
 * 100% funcional em dev.
 *
 * 🔴 Produção sem adapter EXPLÍCITO é ERRO, nunca fallback silencioso — cair
 * no mock em produção significaria emitir receita com tarja de teste, e o
 * médico só descobriria na farmácia.
 */

const isProd = process.env.NODE_ENV === "production";

export const signatureProviders = {
  certillion:
    process.env.SIGNATURE_ADAPTER === "certillion" &&
    !!process.env.CERTILLION_CLIENT_ID &&
    !!process.env.CERTILLION_CLIENT_SECRET,
};

export function buildSignature(): SignaturePort {
  if (process.env.SIGNATURE_ADAPTER === "certillion") {
    if (!process.env.CERTILLION_CLIENT_ID || !process.env.CERTILLION_CLIENT_SECRET) {
      throw new Error(
        "SIGNATURE_ADAPTER=certillion sem CERTILLION_CLIENT_ID/CERTILLION_CLIENT_SECRET configurados.",
      );
    }
    return new CertillionSignatureAdapter({
      clientId: process.env.CERTILLION_CLIENT_ID,
      clientSecret: process.env.CERTILLION_CLIENT_SECRET,
      /* `test` só liga o aviso de limites da credencial de integração (R1).
         Não existe sandbox: o endpoint é o mesmo e a assinatura é real. */
      env: process.env.CERTILLION_ENV === "production" ? "production" : "test",
      baseUrl: process.env.CERTILLION_BASE_URL,
      signerBaseUrl: process.env.CERTILLION_SIGNER_BASE_URL,
    });
  }
  if (isProd && process.env.SIGNATURE_ADAPTER !== "mock") {
    // Produção deve ESCOLHER explicitamente (mock nunca é default silencioso lá).
    throw new Error(
      "Assinatura digital sem adapter configurado em produção (SIGNATURE_ADAPTER=certillion|mock).",
    );
  }
  return new MockSignatureAdapter();
}

/** Durações oferecidas ao médico para a sessão do certificado (1 h, 4 h, 12 h). */
export { SIGNATURE_SESSION_OPTIONS } from "@repo/contracts";

/** O que o seletor de provedor da feature 2.2 recebe. */
export interface PscsDisponiveis {
  /** Códigos de PSC, na ordem em que serão oferecidos. */
  providers: string[];
  /**
   * `true` quando a lista veio do `/psc-info` do fornecedor; `false` quando é
   * a lista de emergência. A tela avisa, discretamente, no segundo caso.
   */
  aoVivo: boolean;
}

/**
 * A lista de PSCs que o médico pode escolher.
 *
 * ⚠️ `listarPscs()` NÃO está no `SignaturePort` — é método só do adapter da
 * Certillion, porque o port descreve o FLUXO de assinatura e isto é consulta
 * de catálogo. Por isso a checagem é por instância e não por interface.
 *
 * Cai na lista de emergência em DOIS casos, e os dois são normais:
 *   1. `SIGNATURE_ADAPTER=mock` — não há catálogo de terceiro para consultar;
 *   2. o `/psc-info` não respondeu — indisponibilidade de terceiro não pode
 *      travar o formulário (caso alternativo da 2.2).
 *
 * 🔴 Nunca lança e nunca devolve lista vazia: um select vazio é uma tela que
 * não deixa o médico conectar o certificado, e a causa (API de terceiro fora
 * do ar) é a que ele menos pode resolver.
 */
export async function listarPscsDisponiveis(): Promise<PscsDisponiveis> {
  const emergencia = { providers: [...KNOWN_PSC_PROVIDERS], aoVivo: false };
  /*
   * ☠️ `buildSignature()` DENTRO do try, e isto é conserto de um defeito que
   * eu introduzi e que a trava do achado A9 pegou.
   *
   * Com `SIGNATURE_ADAPTER=certillion` e as credenciais AUSENTES, ele LANÇA de
   * propósito (nunca cair em mock silencioso é regra da casa). Só que esta
   * função está no caminho de render da revisão do encontro: com a chamada
   * fora do try, uma env mal configurada não degradava o seletor — derrubava a
   * PÁGINA INTEIRA, com 500, para o médico que só queria ler o prontuário.
   *
   * A regra de "produção escolhe explicitamente" continua de pé onde ela
   * importa: quem ASSINA chama `buildSignature()` direto e recebe o erro. Aqui
   * é consulta de catálogo — degradar para a lista de emergência é o
   * comportamento certo, e é o mesmo do `/psc-info` fora do ar.
   */
  try {
    const port = buildSignature();
    if (!(port instanceof CertillionSignatureAdapter)) return emergencia;
    /*
     * 🔴 DEADLINE, e ele existe para um modo de falha específico: a Certillion
     * LENTA, não a Certillion fora do ar.
     *
     * Esta função está no caminho de RENDER da revisão do encontro. Fora do
     * ar, o `fetch` falha e caímos na emergência em milissegundos. Lenta, a
     * página inteira fica pendurada — de todos os médicos, ao mesmo tempo, por
     * quanto tempo o terceiro quiser. O gate de segurança pendurou 3009 ms
     * numa PoC e mediu deadline nenhum.
     *
     * 4 s: o suficiente para uma chamada saudável (o `/psc-info` responde em
     * centenas de ms) e curto o bastante para a tela não parecer travada. Ao
     * estourar, cai na lista de emergência — que é exatamente o comportamento
     * já desenhado para indisponibilidade de terceiro.
     */
    const providers = await Promise.race([
      port.listarPscs(),
      new Promise<never>((_, rejeitar) =>
        setTimeout(() => rejeitar(new Error("psc-info-timeout")), 4000).unref?.(),
      ),
    ]);
    /*
     * ⚠️ A resposta é de TERCEIRO e vira `value` de `<SelectItem>` e, depois,
     * `pscName` no `/authorize`. `PscProviderSchema` tem o regex
     * `^[A-Z0-9_]+$` — o mesmo que hoje impede `__proto__` e `toString` de
     * alcançarem a cadeia de protótipo no `pscLabel`. Sem este filtro, um
     * valor torto do fornecedor entra na tela e é RECUSADO pela nossa própria
     * action depois, com o médico sem entender por quê.
     */
    const validos = providers.filter((p) => PscProviderSchema.safeParse(p).success);
    return validos.length > 0 ? { providers: validos, aoVivo: true } : emergencia;
  } catch (error) {
    /*
     * ☠️ DOIS MOTIVOS DIFERENTES CAEM AQUI, e tratá-los como um só apaga o
     * único sinal de uma produção mal configurada (achado A11 do reteste).
     *
     * `error.name` de um `Error` genérico é a palavra "Error" — e era isso que
     * o log dizia quando o `buildSignature()` estourava por falta de
     * credencial. Uma produção com `SIGNATURE_ADAPTER=certillion` e as envs
     * vazias mostrava ao médico um seletor com cara de saudável (a lista de
     * emergência), sem nada nos logs além de uma palavra.
     *
     * ⚠️ A mensagem do erro de CONFIGURAÇÃO é nossa e não tem segredo dentro
     * (é o texto do `throw` em `buildSignature`), então pode ir para o log. A
     * de terceiro continua reduzida ao envelope (B373/B374) — corpo de
     * provedor nunca entra.
     */
    const ehConfiguracao =
      error instanceof Error && error.message.includes("CERTILLION_CLIENT_ID");
    if (ehConfiguracao) {
      console.error(
        "[signature] 🔴 adapter certillion SEM credencial — o seletor caiu na lista " +
          "de emergência e a assinatura NÃO vai funcionar:",
        error.message,
      );
    } else {
      console.warn(
        "[signature] /psc-info indisponível; usando a lista de emergência:",
        error instanceof Error ? error.name : "erro desconhecido",
      );
    }
    return emergencia;
  }
}

/**
 * O `redirect_uri` do fluxo OAuth — FONTE ÚNICA para as duas pontas.
 *
 * 🔴 POR QUE ISTO É UMA FUNÇÃO E NÃO DUAS STRINGS. A regra do fornecedor é que
 * o `redirect_uri` do `/authorize` e o do `/token` sejam **idênticos** — byte a
 * byte, inclusive barra final. Divergir devolve `invalid_grant`, e devolve
 * DEPOIS de o médico já ter autenticado no celular: a autorização é queimada e
 * a mensagem não diz qual das duas pontas estava errada.
 *
 * ☠️ Era exatamente o que estava acontecendo: a action montava a URL a partir
 * de `NEXT_PUBLIC_APP_URL` e o callback a partir de `req.nextUrl.origin`. As
 * duas coincidem em `localhost` e divergem em qualquer deploy com domínio
 * próprio, preview ou proxy — o ambiente em que ninguém testa antes.
 *
 * ⚠️ E há a metade de segurança: `req.nextUrl.origin` sai do cabeçalho `Host`,
 * que é do CLIENTE. Um valor que precisa casar com um segredo de configuração
 * do servidor não pode ter a requisição como uma de suas fontes.
 */
export function signatureRedirectUri(): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${base.replace(/\/+$/, "")}/api/assinatura/callback`;
}

/**
 * Lê a credencial gravada em `SignatureSession.credential`, devolvendo `null`
 * quando ela não serve — em vez de lançar.
 *
 * ☠️ POR QUE ISTO NÃO É `parse()`. A forma da credencial MUDOU neste sprint
 * (a da BRy tinha `uuidCert`/`url`/`token`; a de agora tem `accessToken`), e a
 * migration que invalida as linhas antigas roda **manualmente em produção**
 * neste projeto. Existe, portanto, uma janela em que o código novo está no ar
 * e o banco ainda tem sessão `ATIVA` no formato velho — e ela abre exatamente
 * quando o médico clica em "assinar".
 *
 * Com `parse()` o ZodError subia de um ponto FORA do `try` das actions e
 * escapava como erro não tratado de server action: o médico via uma falha
 * genérica, sem saber que bastava reconectar o certificado. Devolvendo `null`,
 * quem chama responde a frase certa.
 *
 * ⚠️ Vale para qualquer divergência futura de formato, não só para a da BRy —
 * é por isso que o retorno é `null` e não uma checagem do campo `uuidCert`.
 */
export function lerCredencialDaSessao(bruto: unknown): SignatureCredential | null {
  const lido = SignatureCredentialSchema.safeParse(bruto);
  return lido.success ? lido.data : null;
}

/**
 * Encadeia os três passos de assinatura de UM documento.
 *
 * 🔴 ISTO É PROVISÓRIO, E A DÍVIDA TEM NOME. A orquestração definitiva é a
 * feature 4.2, apoiada na tabela `SignatureAttempt` da 4.1 — que ainda não
 * existe. Sem ela não há idempotência: se o **download** falhar, quem
 * retentar do começo paga a assinatura DE NOVO, porque nada persiste o
 * `transactionId` entre as tentativas.
 *
 * ⚠️ Por que mesmo assim é aceitável agora: o comportamento é o MESMO que o
 * `signPdf` do adapter removido já tinha (uma chamada, retentativa = nova
 * cobrança). Isto não é uma regressão nova — é a dívida antiga, agora com
 * nome, lugar e data para morrer.
 *
 * A mitigação possível hoje é o log: o `transactionId` sai no console antes
 * do download, então uma falha ali é recuperável à mão sem re-assinar.
 */
export async function assinarPdf(input: {
  port: SignaturePort;
  pdf: Uint8Array;
  credential: SignatureCredential;
  profile: SignatureProfile;
  alias?: string;
}): Promise<{ signedPdf: Uint8Array; signatureId: string; signedAt: Date }> {
  const { documentHash } = await input.port.uploadDocument({
    pdf: input.pdf,
    alias: input.alias,
  });
  const { transactionId, signedAt } = await input.port.requestSignature({
    credential: input.credential,
    documentHash,
    profile: input.profile,
    alias: input.alias,
  });
  /* A partir daqui a assinatura JÁ FOI COBRADA. O id vai para o log antes do
     download justamente para que uma falha no passo 3 não obrigue a pagar de
     novo — a 4.1 troca este console por uma linha em SignatureAttempt. */
  console.info("[signature] assinatura cobrada", { transactionId });

  const { signedPdf } = await input.port.downloadDocument({ transactionId });
  return { signedPdf, signatureId: transactionId, signedAt };
}
