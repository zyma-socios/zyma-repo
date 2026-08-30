import { z } from "zod";
import type { DocumentKind } from "./enums";

/**
 * Assinatura digital ICP-Brasil — contratos do fluxo OAuth2 + PKCE da
 * Certillion (e-Sec) com PSCs em nuvem (VIDaaS, SafeID, RemoteID, NeoID,
 * VaultID, Bird ID...) e certificado local via CERTILLION_SIGNER.
 * O adapter real e o mock ficam atrás do mesmo SignaturePort (@repo/core).
 *
 * ⚠️ Nada aqui tem nome de fornecedor: trocar de PSC ou de intermediário não
 * pode mexer nestes tipos. A fonte da verdade da forma de cada payload é o
 * `docs/certillion/certillion-openapi.yaml`.
 */

/**
 * Identificador de PSC. NÃO é enum fechado de propósito (D50/L4): a lista
 * verdadeira vem de `GET /oauth/psc-info` e cresce sem alteração de código —
 * o próprio OpenAPI do fornecedor lista cinco no enum e sete no exemplo da
 * rota. Fechar aqui faria um PSC novo virar erro de validação nosso.
 */
export const PscProviderSchema = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[A-Z0-9_]+$/, "Identificador de PSC usa só maiúsculas, números e _");
export type PscProvider = z.infer<typeof PscProviderSchema>;

/**
 * Lista de emergência, usada SÓ quando `/psc-info` não responde — a tela de
 * conectar certificado não pode ficar vazia por indisponibilidade de terceiro.
 * Não é a lista canônica e envelhece de propósito.
 */
export const KNOWN_PSC_PROVIDERS = [
  "VIDAAS",
  "SAFEID",
  "REMOTEID",
  "NEOID",
  "VAULTID",
  "BIRDID",
  "DSCLOUD",
  "CERTILLION_SIGNER",
] as const;

/** PSC de certificado LOCAL (A1/A3). Exige o servidor `cloud-ws` (regra R16). */
export const LOCAL_CERTIFICATE_PSC = "CERTILLION_SIGNER";

const PSC_LABELS: Record<string, string> = {
  VIDAAS: "VIDaaS (Valid)",
  SAFEID: "SafeID (Safeweb)",
  REMOTEID: "RemoteID (Certisign)",
  NEOID: "NeoID (Soluti)",
  VAULTID: "VaultID",
  BIRDID: "Bird ID (Soluti)",
  DSCLOUD: "DS Cloud",
  [LOCAL_CERTIFICATE_PSC]: "Certificado no seu computador",
};

/**
 * Rótulo do PSC para a interface. É FUNÇÃO, não `Record`, porque o enum é
 * aberto: um `Record<PscProvider, string>` indexado por `string` devolveria
 * `undefined` sem erro de tipo, e o rótulo faltante apareceria na mensagem de
 * erro que o médico lê ("seu certificado no undefined está sem crédito").
 *
 * @param code identificador do PSC
 * @param fallbackFromApi rótulo que o `/psc-info` devolveu, quando devolveu
 */
export function pscLabel(code: string, fallbackFromApi?: string | null): string {
  /*
   * ⚠️ `Object.hasOwn` e não `PSC_LABELS[code]` direto. Achado do `evaluator`:
   * indexar um objeto literal por string vinda de fora alcança a CADEIA DE
   * PROTÓTIPO — `pscLabel("toString")` devolvia uma **função**, e
   * `pscLabel("__proto__")` um objeto. O `: string` declarado era mentira para
   * essas entradas.
   *
   * Hoje isso é inalcançável: só chamamos sobre `KNOWN_PSC_PROVIDERS`, e o
   * regex `^[A-Z0-9_]+$` do `PscProviderSchema` barra as três chaves (medido).
   * ⛔ Vira alcançável na **feature 2.2**, quando a lista passa a vir do
   * `/psc-info` — que é uma resposta de terceiro. Fechar agora é uma linha;
   * depois seria um bug de produção com cara de impossível.
   */
  if (Object.hasOwn(PSC_LABELS, code)) return PSC_LABELS[code]!;
  return fallbackFromApi ?? "seu provedor de certificado";
}

/**
 * O rótulo de um PSC numa LISTA de escolha — que é outro problema.
 *
 * ☠️ POR QUE NÃO DÁ PARA USAR O `pscLabel` AQUI. Ele cai em "seu provedor de
 * certificado" para código desconhecido, o que é a frase certa dentro de uma
 * SENTENÇA e a errada dentro de um `<select>`: dois PSCs novos viram a MESMA
 * opção, indistinguíveis, e o médico não tem como escolher o dele. Medido pelo
 * gate `testar-sistema:features`: `["VIDaaS (Valid)", "seu provedor de
 * certificado", "seu provedor de certificado"]`.
 *
 * Numa lista, o código cru é honesto e, principalmente, **distingue** — e o
 * médico o reconhece, porque é o nome que o provedor dele usa. O enum é aberto
 * de propósito (o OpenAPI da Certillion já lista cinco no enum e sete no
 * exemplo), então isto não é caso de canto: é o caminho de todo PSC que o
 * fornecedor adicionar sem avisar.
 */
export function pscOptionLabel(code: string, fallbackFromApi?: string | null): string {
  if (Object.hasOwn(PSC_LABELS, code)) return PSC_LABELS[code]!;
  return fallbackFromApi?.trim() || code;
}

/**
 * Política de assinatura ICP-Brasil (`SignaturePolicy` do OpenAPI).
 * AD_RB básica · AD_RT com carimbo do tempo · AD_RV validação ·
 * AD_RC completa · AD_RA arquivamento.
 */
export const SignatureProfileSchema = z.enum([
  "AD_RB",
  "AD_RT",
  "AD_RV",
  "AD_RC",
  "AD_RA",
]);
export type SignatureProfile = z.infer<typeof SignatureProfileSchema>;

/**
 * Artefatos que o produto assina. `PRONTUARIO` **não** é membro de
 * `DocumentKind` (o enum tem só RECEITA, ATESTADO e PEDIDO_EXAME) — a chave é
 * a união explícita, senão o mapa não cobre o prontuário.
 */
export type SignableKind = DocumentKind | "PRONTUARIO";

/**
 * O perfil de cada artefato, num mapa único (D51). Na v1 tudo é AD_RB, que é
 * o único perfil precificado; trocar o prontuário para AD_RT quando o preço
 * do carimbo chegar é mudar UMA linha.
 *
 * 🔴 Consequência registrada como gap G1: na v1 o prontuário fica com data de
 * assinatura auto-declarada (relógio do nosso servidor), sem carimbo do tempo.
 */
export const SIGNATURE_PROFILE_BY_KIND: Record<SignableKind, SignatureProfile> = {
  RECEITA: "AD_RB",
  ATESTADO: "AD_RB",
  PEDIDO_EXAME: "AD_RB",
  PRONTUARIO: "AD_RB",
};

/** Estado de assinatura de um Document/ProntuarioEntry. */
export const SignatureStatusSchema = z.enum(["NAO_ASSINADO", "ASSINADO", "ERRO"]);
export type SignatureStatus = z.infer<typeof SignatureStatusSchema>;

/**
 * Credencial da sessão de assinatura: o médico autoriza 1× e assina N vezes
 * pela janela concedida (`scope=signature_session`).
 *
 * ⚠️ `expiresAt` é derivado do `expires_in` que o PSC DEVOLVEU, nunca do
 * lifetime pedido — a regra R6 e o próprio OpenAPI dizem que o PSC decide
 * (o SerproID entrega 15 min; o RemoteID aceita 24 h).
 */
export const SignatureCredentialSchema = z.object({
  /** Token de assinatura do `/oauth/token`. É ele que o `/signature` exige. */
  accessToken: z.string().min(1),
  expiresAt: z.coerce.date(),
  /** Nome no certificado, quando o PSC devolve. */
  subjectName: z.string().nullable().default(null),
  /** `authorized_identification`, disponível só depois do `/token`. */
  cpf: z.string().nullable().default(null),
});
export type SignatureCredential = z.infer<typeof SignatureCredentialSchema>;

/**
 * Durações oferecidas ao médico para a sessão do certificado: 1 h, 4 h e 12 h.
 * É sugestão ao PSC — quem decide a duração real é ele (R6).
 */
export const SIGNATURE_SESSION_OPTIONS = [3600, 14400, 43200] as const;
export type SignatureSessionOption = (typeof SIGNATURE_SESSION_OPTIONS)[number];

export const SignatureSessionOptionSchema = z.union([
  z.literal(3600),
  z.literal(14400),
  z.literal(43200),
]);

/** Rótulo curto da duração, para o seletor e para o resumo da sessão. */
export const SIGNATURE_SESSION_OPTION_LABEL: Record<SignatureSessionOption, string> = {
  3600: "1 hora",
  14400: "4 horas",
  43200: "12 horas",
};

/* ── Os motivos de falha do callback de autorização ───────────────────── */

/**
 * Por que a conexão do certificado não completou. A rota
 * `/api/assinatura/callback` redireciona com `?assinatura=erro&motivo=<este>`
 * e a tela de destino traduz.
 *
 * 🔴 SÃO SETE, e a lista mora AQUI por um motivo: enquanto os motivos eram
 * strings soltas na rota, a SPEC contava cinco, o código tinha seis
 * (`code_ausente` nunca entrou na conta) e a tela não traduzia nenhum. Um
 * motivo sem texto é o médico voltando do PSC para uma tela que não explica
 * nada. Com o `Record` abaixo indexado por este tipo, motivo novo sem texto
 * **não compila** — a exaustividade é do tipo, não de teste.
 *
 * ⚠️ Acrescentou motivo na rota? Ele entra aqui, e o `tsc` cobra o texto.
 */
export const SIGNATURE_CALLBACK_ERRORS = [
  "state_ausente",
  "state_invalido",
  "usuario_diferente",
  "state_expirado",
  "code_ausente",
  "verifier_ausente",
  "janela_vencida",
  "autorizacao_falhou",
] as const;
export type SignatureCallbackError = (typeof SIGNATURE_CALLBACK_ERRORS)[number];

/**
 * O que o médico lê. Regras de escrita, aprendidas na D58 e na 2.3:
 *
 * - Diz o que fazer AGORA. "Tente conectar novamente" é acionável; "erro
 *   interno" faz a pessoa abrir chamado.
 * - Não culpa o certificado nem o provedor quando a falha é nossa —
 *   `verifier_ausente` e `code_ausente` são defeitos deste lado.
 * - Sem jargão de protocolo: nem `state`, nem `PKCE`, nem `code_verifier`.
 *   O médico não tem como agir sobre nenhum dos três.
 */
export const SIGNATURE_CALLBACK_ERROR_MESSAGE: Record<SignatureCallbackError, string> = {
  state_ausente:
    "A resposta do provedor voltou incompleta. Tente conectar o certificado novamente.",
  state_invalido:
    "Esta conexão não é mais válida. Comece de novo pelo botão de conectar certificado.",
  usuario_diferente:
    "A conexão foi iniciada em outra conta. Entre com a conta que começou e tente de novo.",
  state_expirado:
    "A autorização demorou mais que o permitido e expirou. Tente conectar novamente.",
  code_ausente:
    "O provedor não concluiu a autorização. Se você cancelou na tela dele, é só tentar de novo.",
  verifier_ausente:
    "Não foi possível concluir a conexão deste lado. Tente novamente; se repetir, fale com o suporte da Zyma.",
  janela_vencida:
    "Seu provedor devolveu uma sessão que já estava vencida. Tente conectar novamente; se repetir, verifique a data e a hora do seu aparelho.",
  autorizacao_falhou:
    "Seu provedor de certificado recusou a autorização. Confira o acesso na conta dele e tente de novo.",
};

/** `motivo` da query string, quando reconhecido. Nulo desliga a mensagem. */
export function signatureCallbackErrorMessage(motivo: unknown): string | null {
  return typeof motivo === "string" &&
    (SIGNATURE_CALLBACK_ERRORS as readonly string[]).includes(motivo)
    ? SIGNATURE_CALLBACK_ERROR_MESSAGE[motivo as SignatureCallbackError]
    : null;
}

/* ── De quem é o certificado, e de quem é a franquia (D58/D59) ────────── */

/**
 * A mensagem dos códigos 212 e 218 — a conta do médico no PSC ficou sem
 * franquia de assinatura.
 *
 * 🔴 É A MENSAGEM QUE EVITA O CHAMADO, e por isso ela aponta para o provedor
 * DELE e nunca para o suporte da Zyma. A documentação da Certillion descreve
 * 212/218 como "conta do usuário sem crédito no PSC" e manda escalar para o
 * PSC — não para a Certillion, e muito menos para nós. Um "fale com o
 * suporte" aqui mandaria o médico para a única porta que não pode abrir a
 * conta dele (D58, confirmada pelo dono em 25/08/2026).
 *
 * ⚠️ `pscLabel` é FUNÇÃO e não mapa: um PSC que a Certillion adicione amanhã
 * ganha rótulo legível em vez de `undefined` no meio da frase que o médico lê.
 * E provedor desconhecido vira "seu provedor de certificado" — nomear errado é
 * pior que não nomear.
 */
export function mensagemSemCreditoNoPsc(provider?: string | null): string {
  /*
   * ☠️ `Object.hasOwn` e NÃO `provider && provider.trim()`, e a diferença é o
   * achado A6 do gate — que eu "consertei" pela metade e ele reabriu.
   *
   * O meu primeiro conserto testava se havia STRING. Só que `pscLabel` de um
   * código desconhecido devolve *"seu provedor de certificado"* — a frase
   * genérica — e ela voltava para dentro do molde nomeado, produzindo de novo
   * *"Seu certificado seu provedor de certificado está sem saldo"*. Eu tinha
   * fechado o ramo `null`, que quase não roda, e deixado aberto o ramo que
   * roda toda vez que a Certillion adiciona um PSC.
   *
   * A pergunta certa não é "veio um provedor?" e sim "eu sei o NOME dele?".
   */
  const nome =
    provider && Object.hasOwn(PSC_LABELS, provider) ? PSC_LABELS[provider]! : null;
  /*
   * ☠️ DUAS FRASES, e não uma com interpolação, porque a genérica NÃO é a
   * nomeada com uma variável trocada.
   *
   * A primeira versão montava `Seu certificado ${nome}` com `nome` caindo em
   * "seu provedor de certificado" — e produzia *"Seu certificado seu provedor
   * de certificado está sem saldo"*. O gate `testar-sistema:features` pegou; o
   * MEU teste do AC-2.3.3 passou por cima, porque assertava `toContain("seu
   * provedor de certificado")`, que é verdade na frase quebrada também.
   * Asserção de fragmento não vê gramática.
   */
  if (!nome) {
    return (
      "Seu certificado digital está sem saldo para novas assinaturas. " +
      "A recarga é feita na conta do provedor onde você emitiu o certificado — " +
      "é ele quem controla esse saldo, não a Zyma."
    );
  }
  return (
    `Seu certificado ${nome} está sem saldo para novas assinaturas. ` +
    `A recarga é feita na sua conta do ${nome} — é ele quem controla esse ` +
    `saldo, não a Zyma.`
  );
}

/**
 * O aviso de propriedade, mostrado no diálogo de conexão e no painel (D58).
 *
 * Tom informativo, não defensivo: não é um aviso legal blindando a Zyma, é a
 * informação que o médico precisa ter ANTES de precisar dela. Sem ela, o
 * primeiro 212 vira chamado nosso sobre uma conta que não é nossa.
 *
 * ⛔ NÃO existe passo de certificado no onboarding, e criar um está fora do
 * escopo da 2.3 — o primeiro contato é o diálogo de conexão, e é lá que isto
 * mora.
 */
export const AVISO_PROPRIEDADE_DO_CERTIFICADO =
  "O certificado é seu, emitido no seu nome. Cada assinatura consome o saldo " +
  "contratado com o seu provedor — quando acabar, você recarrega na conta que " +
  "tem com ele.";

/**
 * A nota de preservação de longo prazo (D59).
 *
 * ⛔ NENHUMA sigla de perfil de assinatura (AD-RB, AD-RT, AD-RA). São jargão
 * que o médico não precisa e amarram a copy a uma decisão técnica que vai
 * mudar: trocar o perfil do prontuário depois (D51) não pode exigir reescrever
 * texto de interface. Há um acceptance criterion verificando isto por grep.
 */
export const NOTA_PRESERVACAO_LONGO_PRAZO =
  "Suas assinaturas têm validade jurídica. Continuamos ampliando as garantias " +
  "de longo prazo do prontuário, sem que você precise fazer nada.";

/**
 * O aviso de "assinado em modo de teste" no momento do DOWNLOAD.
 *
 * ☠️ POR QUE ISTO É UMA CONSTANTE, e não um texto por call-site.
 *
 * O gate `testar-sistema:features` subiu este achado de 🔵 para 🟡 na 2ª
 * rodada, e a razão é o histórico: a mesma frase foi escrita à mão **três
 * vezes** — no `documents-list`, no `documents-panel` e no ramo `"download"`
 * do `AvisoModoTeste`, que ficou morto. Um componente criado para impedir
 * divergência de aviso acabou virando a quarta cópia dela.
 *
 * O download é `toast` e não JSX (é reação a um clique, não região da tela),
 * então o componente não serve ali — mas o TEXTO serve, e é ele que não pode
 * divergir. Superfície que fica para trás é a que entrega o papel sem aviso.
 */
export const AVISO_DOWNLOAD_SEM_VALIDADE = {
  titulo: "Documento sem validade jurídica",
  descricao: "Foi assinado em modo de teste. Não entregue ao paciente nem à farmácia.",
} as const;

/**
 * O que o médico lê quando a CHAMADA do download nem chega a responder.
 *
 * ☠️ Achado 🔴 de dois gates da 3ª rodada do sprint 3 (`conserta-design-ruim`
 * e `acessibilidade` A10): `getDocumentUrl` rejeitava em vez de devolver
 * `{ ok: false }`, e o `onClick={() => download(…)}` **descarta a promessa** —
 * zero toast, botão inalterado, um `unhandledrejection`. O beco importa porque
 * é o caminho que o aviso da emissão PRESCREVE (*"baixe pela lista"*), e o
 * médico sem resposta conclui que não saiu nada e emite a SEGUNDA receita
 * sobre o mesmo ato clínico.
 *
 * ☠️ CONSTANTE pela mesma razão do `AVISO_DOWNLOAD_SEM_VALIDADE` acima, e o
 * histórico é o mesmo arquivo: a frase de download já foi escrita à mão em
 * `documents-list` e `documents-panel` separadamente (achado A14). Superfície
 * que fica para trás é a que devolve o médico ao silêncio.
 *
 * ⚠️ A action **também** trata a falha e devolve frase própria; esta aqui é a
 * outra ponta — a que sobra quando a chamada não chega ao servidor (rede caiu,
 * deploy trocou no meio, resposta não desserializa). Por isso ela não afirma
 * causa nenhuma: no instante em que é escrita, o cliente sabe que não recebeu
 * resposta e **não sabe por quê** (B432).
 */
export const FALHA_AO_BAIXAR_DOCUMENTO =
  "Não foi possível baixar o documento agora. Tente de novo; se repetir, fale com o suporte da Zyma.";

/**
 * O que o médico lê quando a EMISSÃO nem chega a responder.
 *
 * ☠️ O IRMÃO DO `FALHA_AO_BAIXAR_DOCUMENTO` ACIMA, e a terceira instância desta
 * família em dois dias. `issueDocument` fazia a checagem do encontro FORA do
 * `try` e **rejeitava**; `onClick={generate}` descarta a promessa. Medido: zero
 * toasts e o botão "Gerar PDF" preso em `aria-busy="true"` para sempre.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ POR QUE ELA NÃO DIZ "NÃO FOI POSSÍVEL GERAR" — B432, e aqui sai caro
 *
 * Quando a promessa rejeita, o cliente sabe **uma** coisa: não recebeu
 * resposta. Ele NÃO sabe se o documento existe — `withTenant` é transação
 * INTERATIVA (o commit sai depois do callback), e a resposta pode ter se
 * perdido no caminho de volta com a linha já gravada e o QR já respondendo na
 * rota pública anônima.
 *
 * Afirmar falha ali seria a mentira do **R1** por outra porta, e é justamente a
 * mentira que produz o estrago: o médico conclui que não saiu nada e emite a
 * SEGUNDA receita sobre o mesmo ato clínico — sem caminho de exclusão
 * (invariante 4), sem backfill (D56), sem reescrita do PDF assinado
 * (invariante 6).
 *
 * ✅ Por isso a frase afirma só o que é verdade no instante em que é escrita, e
 * gasta o resto do espaço na **única informação acionável que sobra**: onde
 * conferir ANTES de repetir o ato. Quem a exibe é obrigado a recarregar a lista
 * junto — instrução sem o gesto é conselho vazio, e há trava para as duas
 * (`apps/web/test/emissao-superficie-responde.test.tsx`).
 *
 * ⚠️ Não nomeia variável de ambiente, não diz que o suporte foi avisado (o
 * alarme depende de haver DSN) e não manda "tentar de novo": tentar de novo é
 * exatamente o gesto que pode duplicar o documento.
 *
 * ⛔ **LITERAL ÚNICA, e a quebra de linha NÃO pode voltar** — B446, 28/08/2026.
 * Enquanto isto era `"…" + "…"`, o TS inferia **`string`** e não o literal, e
 * `string` dentro da união `FraseComGesto`
 * (`packages/contracts/src/resposta-sem-confirmacao.ts`) **absorveria a união
 * inteira**: o compilador pararia de reprovar frase de leitura em call-site de
 * escrita, que é a única coisa que aquele tipo existe para impedir. O texto
 * aqui é byte a byte o de antes; só a concatenação saiu.
 */
export const EMISSAO_SEM_CONFIRMACAO =
  "Não recebemos a confirmação da emissão. Antes de gerar de novo, confira a lista de documentos: se o documento já estiver lá, ele foi emitido.";

/**
 * A COPY DA ROTA PÚBLICA DE VERIFICAÇÃO (`/verificar/{protocolo}`).
 * Sprint 3 da SPEC-ICP-CERTILLION, feature 3.3.
 *
 * ☠️ CONSTANTE, e pelo mesmo motivo do `AVISO_DOWNLOAD_SEM_VALIDADE` acima: a
 * frase de "sem validade" já foi escrita à mão três vezes neste projeto, e o
 * componente criado para impedir a divergência virou a quarta cópia. Aqui a
 * pressão é maior — quem lê esta tela é alguém de FORA (o farmacêutico), sem
 * conta, sem contexto e com o papel na mão. É a única superfície onde a Zyma
 * fala com quem não é cliente dela.
 *
 * ⚠️ Quem consome é uma rota ANÔNIMA: nenhum texto daqui pode conter dado do
 * paciente, do documento ou da clínica. São frases fixas — o que varia entra
 * como valor, na tela, e obedece à D55.
 */
export const COPY_VERIFICACAO = {
  titulo: "Verificação de documento",
  /** Estado ✅: assinado por ICP-Brasil de verdade. */
  valido: {
    selo: "Assinatura ICP-Brasil",
    descricao:
      "Este documento foi emitido pela Zyma e assinado digitalmente com certificado ICP-Brasil.",
  },
  /**
   * Estado 🔴: assinado pelo MOCK. O `signatureAdapter` guarda quem assinou, e
   * `null` significa "não sabemos" (documento anterior à migration do sprint 2),
   * NUNCA "certillion" — a D63 fixou essa leitura para o manifesto e ela vale
   * igual aqui. Na dúvida, avisa: é o lado seguro do erro.
   */
  semValidade: {
    selo: "Sem validade jurídica",
    descricao:
      "Este documento foi assinado em MODO DE TESTE e não tem validade jurídica. Não o aceite como receita, atestado ou pedido de exame.",
  },
  /**
   * Estado ⚪: emitido, ainda não assinado DIGITALMENTE.
   *
   * 🔴 NÃO É BORDA — É O CASO PADRÃO. Achado do gate `conserta-design-ruim`, que
   * foi ao código conferir: a emissão cria a linha sem `signatureStatus`, então
   * todo documento nasce `NAO_ASSINADO` **com o QR já impresso**. A maioria das
   * páginas que um farmacêutico abrir vai mostrar este estado.
   *
   * ⚠️ A redação anterior só DESCREVIA o estado e não dizia o que fazer com ele
   * — e num balcão de farmácia, ausência de orientação lê-se como suspeita.
   *
   * O dono decidiu (26/08/2026): este documento PODE ser aceito. Falta a
   * assinatura DIGITAL, não a assinatura — ele pode ter sido assinado à mão no
   * papel, o que é válido. O que a Zyma atesta aqui é a EMISSÃO e a AUTORIA; a
   * conferência da assinatura manuscrita se faz no documento em mãos. Por isso o
   * estado continua `neutral` e não sobe para `warning`: ele não é um alerta.
   */
  semAssinatura: {
    selo: "Sem assinatura digital",
    descricao:
      "A Zyma confirma que este documento foi emitido por este profissional, nesta data. Ele não recebeu assinatura digital — se estiver assinado à mão, confira a assinatura no documento em mãos.",
  },
  /**
   * O que esta página NÃO faz — dito na tela, porque o farmacêutico precisa
   * saber onde conferir o conteúdo (D55: aqui não se serve o PDF).
   */
  notaDeRodape:
    "Esta página confirma a existência e a autoria do documento. A conferência do conteúdo se faz no documento em mãos.",
  rotulos: {
    tipo: "Tipo de documento",
    paciente: "Paciente",
    medico: "Profissional",
    emissao: "Emitido em",
  },
} as const;

/**
 * A SITUAÇÃO que a rota pública anuncia, decidida em UM lugar só.
 *
 * ☠️ Esta função É a decisão — não um formatador. A regra permanente do
 * AGENTS.md diz que a trava vai onde a decisão é tomada, e o teste que importa é
 * o que reprova quando esta linha some, não quando ela inverte.
 *
 * 🔴 `adapter === null` significa "NÃO SABEMOS" (documento anterior à migration
 * do sprint 2), NUNCA "certillion" — é a leitura que a D63 fixou para o
 * manifesto de exportação e ela vale igual aqui. Por isso a comparação é
 * POSITIVA (`=== "certillion"`) e tudo que não for cai no aviso: na dúvida,
 * avisa. O lado seguro do erro é dizer "sem validade" sobre um documento válido,
 * nunca o contrário — quem lê isto pode dispensar um remédio.
 */
export type SituacaoDeVerificacao = "valido" | "sem-validade" | "sem-assinatura";

export function situacaoDaVerificacao(input: {
  signatureStatus: string;
  signatureAdapter: string | null;
}): SituacaoDeVerificacao {
  if (input.signatureStatus !== "ASSINADO") return "sem-assinatura";
  return input.signatureAdapter === "certillion" ? "valido" : "sem-validade";
}

/* ── Entradas das actions ─────────────────────────────────────────────── */

export const StartSignatureAuthSchema = z.object({
  pscName: PscProviderSchema.default("VIDAAS"),
  /** Path interno de retorno pós-conexão (ex.: a revisão de origem). */
  from: z.string().min(1).max(300).optional(),
  /**
   * Duração PEDIDA para a sessão, em segundos. 12 h é o padrão porque é o
   * caso real (um dia de consultas), mas a escolha fica com o médico: quem
   * atende meio período não deve carregar uma sessão de 12 h à toa.
   *
   * ⚠️ É um PEDIDO. O PSC pode conceder menos e quem manda é ele (R6) — o
   * que a tela mostra depois é o `grantedSec`, nunca este valor.
   */
  lifetimeSec: SignatureSessionOptionSchema.default(43200),
});
export type StartSignatureAuthInput = z.infer<typeof StartSignatureAuthSchema>;

export const SignDocumentSchema = z.object({
  documentId: z.string().min(1),
});
export type SignDocumentInput = z.infer<typeof SignDocumentSchema>;

export const SignProntuarioSchema = z.object({
  entryId: z.string().min(1),
});
export type SignProntuarioInput = z.infer<typeof SignProntuarioSchema>;

/**
 * O alvo assinável, do jeito que a tela endereça um artefato da consulta.
 *
 * `PRONTUARIO` tem `id` de `ProntuarioEntry`; `DOCUMENT`, de `Document`. É o
 * mesmo par `(targetKind, targetId)` da tabela `SignatureAttempt` — e ele é
 * polimórfico de propósito, sem FK (ver o docblock do model).
 */
export const SignatureTargetSchema = z.object({
  kind: z.enum(["DOCUMENT", "PRONTUARIO"]),
  id: z.string().min(1),
});
export type SignatureTarget = z.infer<typeof SignatureTargetSchema>;

/**
 * O que a tela pergunta ao servidor no FIM do lote (feature 4.3).
 *
 * 🔴 O teto de 8 alvos não é decoração: uma consulta produz no máximo 4
 * artefatos assináveis (prontuário + 3 tipos de documento), e o dobro disso já
 * é folga. Sem teto, esta rota vira uma varredura de `SignatureAttempt` do
 * tamanho que o cliente pedir.
 */
export const ResumoDoLoteSchema = z.object({
  alvos: z.array(SignatureTargetSchema).min(1).max(8),
});
export type ResumoDoLoteInput = z.infer<typeof ResumoDoLoteSchema>;
