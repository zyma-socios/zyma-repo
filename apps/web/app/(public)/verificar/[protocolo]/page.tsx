import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma, withVerificationProtocol } from "@repo/db";
import { ShieldCheck, ShieldOff, FileText } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { ZymaLogo } from "@repo/ui/brand";
import {
  COPY_VERIFICACAO,
  DOCUMENT_KIND_LABEL,
  situacaoDaVerificacao,
  type DocumentKind,
} from "@repo/contracts";
import { formatClinicDate } from "@/lib/date-format";

/**
 * Rota PÚBLICA e ANÔNIMA de verificação de documento médico.
 * Sprint 3 da SPEC-ICP-CERTILLION, feature 3.3.
 *
 * Quem abre isto é o FARMACÊUTICO, escaneando o QR da receita que o paciente
 * entregou. Ele não tem conta, não tem sessão e não vai criar uma.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 AS TRÊS PEÇAS QUE PRECISAM ESTAR DE PÉ JUNTAS, ou isto falha em silêncio:
 *
 *  1. `verificar/` no negative lookahead do `apps/web/proxy.ts` — sem isso a
 *     rota responde 307 para /login e o QR impresso vira um beco;
 *  2. a policy `public_verification_lookup` em `Document` (migration
 *     20260826150000) — sem ela a consulta anônima casa com política nenhuma e
 *     devolve ZERO linhas, dando 404 em protocolo VÁLIDO;
 *  3. `withVerificationProtocol`, que seta o GUC que a policy lê.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 O QUE ESTA PÁGINA NÃO PODE MOSTRAR (D55), e por que o `select` é campo a
 * campo em vez de pegar a linha:
 *
 * A linha que o protocolo destranca carrega `title`, que hoje é
 * `"Receita de <NOME COMPLETO DO PACIENTE>"`, e `pdfKey`, que é o objeto no
 * storage. Um `select` preguiçoso (ou a ausência dele) manda os dois para o
 * payload RSC — que é texto, e que qualquer um lê com "ver código-fonte".
 * O nome completo e o PDF são exatamente as duas coisas que a D55 proibiu.
 *
 * Por isso: as INICIAIS vêm de `patientInitials` (D66), congeladas na emissão;
 * `title` e `pdfKey` não são selecionados; e o AC-3.3.3 existe para provar que
 * nenhum deles chega ao payload.
 */
export const metadata: Metadata = {
  // ⚠️ SEM "| Zyma" aqui: o layout raiz já aplica o template `"%s | Zyma"`.
  // Medido servindo — com o sufixo, a aba dizia "… | Zyma | Zyma".
  title: COPY_VERIFICACAO.titulo,
  // Nunca indexar: cada URL é um protocolo secreto. Um crawler que as colecione
  // transformaria a entropia de 128 bits em lista pública.
  robots: { index: false, follow: false, noarchive: true, nocache: true },
};

export const dynamic = "force-dynamic";

/*
 * ☠️ ERA `Badge` E VIROU `Alert` — achado 🔴 do gate `conserta-design-ruim`,
 * medido a 375px na folha compilada.
 *
 * O selo de "sem validade jurídica" era **geometricamente IDÊNTICO** ao de
 * "assinatura ICP-Brasil": ambos 343×20px, 12px/600, mesma altura, mesma
 * posição. Só o matiz mudava — e no tema ESCURO o estado que precisa gritar
 * tinha MENOS separação do fundo (1,45:1) que o que aprova (1,70:1). Enquanto
 * isso o `h1` decorativo era 24px/700, o dobro do veredito, e a frase que dá a
 * ordem saía na mesma cor dos rótulos de campo.
 *
 * 🔴 Nada na página era estilizado segundo o quanto importa — e esta é a única
 * tela do produto em que alguém decide aceitar ou recusar um remédio.
 */
const APARENCIA = {
  valido: { variante: "success", Icone: ShieldCheck },
  "sem-validade": { variante: "destructive", Icone: ShieldOff },
  "sem-assinatura": { variante: "default", Icone: FileText },
} as const;

const TEXTO = {
  valido: COPY_VERIFICACAO.valido,
  "sem-validade": COPY_VERIFICACAO.semValidade,
  "sem-assinatura": COPY_VERIFICACAO.semAssinatura,
} as const;

export default async function VerificarDocumentoPage({
  params,
}: {
  params: Promise<{ protocolo: string }>;
}) {
  const { protocolo } = await params;

  /*
   * ⚠️ `select` explícito e MÍNIMO. Ver o bloco 🔴 acima: acrescentar campo aqui
   * é acrescentar campo ao payload público. `title` e `pdfKey` ficam de fora de
   * propósito, e o AC-3.3.3 reprova se voltarem.
   */
  const documento = await withVerificationProtocol(protocolo, (tx) =>
    tx.document.findFirst({
      where: { verificationProtocol: protocolo },
      select: {
        kind: true,
        patientInitials: true,
        createdBy: true,
        createdAt: true,
        signatureStatus: true,
        signatureAdapter: true,
      },
    }),
  );

  // 404 genérico. ⚠️ A MESMA resposta para "nunca existiu" e "existiu e sumiu" —
  // distinguir os dois entregaria de graça a confirmação de que um protocolo é
  // válido, que é justamente o que a entropia existe para negar.
  if (!documento) notFound();

  /*
   * O médico vem da tabela `user`, que NÃO está sob RLS (é a camada de auth, sem
   * tenantId) — por isso a busca é pelo client base e funciona sem sessão.
   * Selecionamos só o que a D55 permite exibir; nome, CRM e UF são texto NOSSO,
   * não vêm do certificado.
   */
  const medico = await prisma.user.findUnique({
    where: { id: documento.createdBy },
    select: { name: true, crm: true, crmUf: true },
  });

  const situacao = situacaoDaVerificacao({
    signatureStatus: documento.signatureStatus,
    signatureAdapter: documento.signatureAdapter,
  });
  const texto = TEXTO[situacao];
  const aparencia = APARENCIA[situacao];
  const Icone = aparencia.Icone;

  const registro = medico?.crm
    ? `CRM ${medico.crm}${medico.crmUf ? `/${medico.crmUf}` : ""}`
    : null;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-6 px-4 py-10">
      {/*
       * ⚠️ `<div>` e NÃO `<header>` — achado do gate `acessibilidade` do
       * sprint 3, e a razão é que os dois modelos discordam:
       *
       *  · `<header>` só vira `banner` quando está "no escopo do body", e
       *    `<main>` NÃO é sectioning content nem sectioning root — então um
       *    `<header>` dentro de `<main>` CONTINUA sendo `banner`, aninhado
       *    dentro de outro marco. Medido na árvore de acessibilidade REAL do
       *    Chrome: `main > banner > heading "Verificação de documento"`.
       *  · o axe 4.12.1 discorda: ele inclui `main` na lista de ancestrais que
       *    apagam o papel, então a regra `landmark-banner-is-top-level` saiu
       *    **inapplicable** — zero violação sobre um marco que existe.
       *
       * Quem usa leitor de tela é treinado a PULAR o banner (é o cabeçalho do
       * site). Aqui não há cabeçalho de site nenhum: pular levaria junto o
       * `<h1>`, que é 1 dos 4 blocos da página. Sem `<header>` o bloco é
       * conteúdo comum de `main` e o `<h1>` sozinho já o rotula.
       */}
      <div className="flex flex-col gap-3">
        {/* `self-start` NÃO é enfeite: sem ele o SVG é esticado pelo
            `align-items: stretch` do flex-col para os 343px do container, e o
            `preserveAspectRatio` padrão (xMidYMid meet) CENTRALIZA a arte
            dentro dessa caixa. Medido a 375px: a tinta caía em x=155,4 enquanto
            o h1 e a lista começam em x=16 — 139,4px de desalinhamento. Com
            `self-start` a caixa passa a 76,4px e a tinta a x=22,1. */}
        <ZymaLogo title="Zyma" className="h-7 w-auto self-start text-primary" />
        {/* Encolheu de `text-h2`: o veredito é que carrega o peso de título
            agora. O nome da página não é o que o farmacêutico precisa ler
            primeiro — ele já sabe onde está, veio de um QR.
            ⚠️ `text-body` e NÃO `text-base`: a escala NOMEADA do DS §1.2 é que
            vale. O docblock do `theme.css` proíbe pelo nome — "nunca mais
            escolha `text-lg`/`text-sm` para definir um nível de título" —
            porque foi assim que o app juntou <h2> de 14px antes do Épico 16. */}
        <h1 className="text-body font-medium text-text-2">{COPY_VERIFICACAO.titulo}</h1>
      </div>

      <section aria-labelledby="situacao">
        {/*
         * `role="presentation"`: o `Alert` do design system usa `role="alert"`
         * por padrão, que é REGIÃO VIVA — desenhada para mudança dinâmica. Aqui
         * o veredito é o conteúdo estático da página, já rotulado pela `section`
         * e pelo próprio título. Deixar o papel de alerta faria o leitor de tela
         * interromper a leitura para reanunciar o que ele acabou de ler.
         *
         * O `AlertTitle` vira o `h2` VISÍVEL da região (era `sr-only`): a
         * estrutura de títulos continua h1 → h2, e agora o rótulo da região é
         * uma coisa só com o que o olho vê.
         */}
        <Alert variant={aparencia.variante} role="presentation">
          <Icone strokeWidth={1.5} aria-hidden />
          {/* `text-h3` (20px/1.3/600) e NÃO `text-lg font-semibold` (18px):
              mesmo peso, mas o degrau NOMEADO do DS §1.2 — e 2px maiores no
              elemento que a página inteira existe para entregar. O
              `theme.css` proíbe `text-lg` para nível de título com todas as
              letras; este era 1 dos 8 pontos fora da escala em apps/web. */}
          {/* ⚠️ `break-words` NÃO é enfeite — é o que segura a 1.4.4 (Redimensionar
              Texto) a 320px. Medido pelo gate `acessibilidade` (2ª rodada), na
              folha compilada, com o texto a 200% (raiz 32px):

                text-h3 (20px→40px)   h2 scrollWidth 264 > clientWidth 190
                                      → a PÁGINA ganha rolagem horizontal (329 > 320)
                text-lg (18px→36px)   243 > 190, mas a página NÃO rola
                com `break-words`     190 = 190, rolagem some, texto intacto

              A causa é "ICP-Brasil": token sem ponto de quebra, mais largo que a
              coluna que sobra depois do `pl-7` do ícone. Subir o título para o
              degrau nomeado do DS foi o certo — só descobriu a borda. Quem
              devolver o título para `text-lg` pode tirar esta classe; quem
              subir mais precisa dela ainda mais. */}
          <AlertTitle as="h2" id="situacao" className="text-h3 break-words">
            {texto.selo}
          </AlertTitle>
          <AlertDescription className="text-text">{texto.descricao}</AlertDescription>
        </Alert>
      </section>

      <section aria-labelledby="identificacao">
        <h2 id="identificacao" className="sr-only">
          Identificação do documento
        </h2>
        <dl className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <dt className="text-sm text-text-2">{COPY_VERIFICACAO.rotulos.tipo}</dt>
            <dd className="font-medium">
              {DOCUMENT_KIND_LABEL[documento.kind as DocumentKind]}
            </dd>
          </div>
          {documento.patientInitials ? (
            <div className="flex flex-col gap-0.5">
              <dt className="text-sm text-text-2">{COPY_VERIFICACAO.rotulos.paciente}</dt>
              <dd className="font-medium">{documento.patientInitials}</dd>
            </div>
          ) : null}
          <div className="flex flex-col gap-0.5">
            <dt className="text-sm text-text-2">{COPY_VERIFICACAO.rotulos.medico}</dt>
            <dd className="font-medium">
              {medico?.name ?? "—"}
              {registro ? <span className="text-text-2">{` · ${registro}`}</span> : null}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-sm text-text-2">{COPY_VERIFICACAO.rotulos.emissao}</dt>
            {/* Fuso da clínica (invariante 9). A Vercel roda em UTC e formatar
                cru já carimbou hora errada em documento assinado uma vez (B9). */}
            <dd className="font-medium">{formatClinicDate(documento.createdAt)}</dd>
          </div>
        </dl>
      </section>

      <p className="text-sm text-text-2">{COPY_VERIFICACAO.notaDeRodape}</p>
    </main>
  );
}
