# Prompt Claude Code — Épico 5: Assinatura digital ICP-Brasil (BRy Integra + Bird ID/PSCs)

> ⛔ **HISTÓRICO — NÃO EXECUTE.** Este prompt é da BRy, que **deixou de ser o
> fornecedor** em 20/08/2026 (D50). O `BrySignatureAdapter` foi removido do
> código em 24/08. O que vale hoje é `docs/specs/SPEC-ICP-CERTILLION.json` e o
> prompt em `docs/sessoes/prompt-sprint-1-icp-certillion.md`. Fica aqui como
> registro de como o problema foi pensado, não como instrução.


> Rode na raiz do repo, em branch `feat/assinatura-icp`, depois dos Épicos 1 e 4 (pode rodar em paralelo com 2–3). Contexto obrigatório: `docs/overnight/02-regras-de-negocio.md` (§2 completo — endpoints, fluxo, base legal), `docs/overnight/01-estado-atual.md` (§4), `docs/analise-icp-esus-rnds.md`.
>
> ⚠️ **Sem credenciais BRy ainda** (contratação em andamento). Construir TUDO atrás do `SignaturePort` com `MockSignatureAdapter` como default; o adapter real (`BrySignatureAdapter`) fica pronto e testável em homolog (`cloud-hom.bry.com.br` / `integra.hom.bry.com.br`) assim que `BRY_CLIENT_ID/SECRET` existirem. O fluxo de UI/DB deve funcionar 100% com o mock.

## Decisões já tomadas (não reabrir)
- Caminho principal = Integra BRy (`kms_type: PSC`, cobre Bird ID/VIDaaS/SafeID/etc.), assinatura PAdES com carimbo visual, `tipoRetorno: BASE64`. Perfil `ADRT` p/ prontuário, `ADRB` p/ documentos. Plano B (@signpdf + Bird ID direto) NÃO é para implementar agora — só não bloquear a porta (interface neutra).
- Escopo assinável v1: `Document` (RECEITA/ATESTADO/PEDIDO_EXAME) — prioridade 1; PDF do prontuário (`ProntuarioEntry`) — prioridade 2 no mesmo épico.
- Assinar é opcional e pós-aprovação; só MEDICO com CRM preenchido; só documentos próprios (`createdBy`). Documento assinado é imutável (`signedPdfKey` novo, nunca sobrescrever `pdfKey`).
- Renomear na UI: aprovação lógica = "Aprovar prontuário"; ação nova = "Assinar digitalmente (ICP-Brasil)".
- Receita de controlados: banner informativo (sem SNCR na v1) — texto em `02-regras-de-negocio.md` §2.1.
- Compartilhamento com paciente serve o PDF assinado quando existir.

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes; vitest passando (incl. novos).
- [ ] Com `SIGNATURE_ADAPTER=mock` (default dev): fluxo completo — conectar certificado (mock) → assinar documento → PDF "assinado" com tarja de teste no S3 → badge "Assinado" na revisão, em `/documentos` e no compartilhamento.
- [ ] `BrySignatureAdapter` implementado contra os endpoints reais (homolog por env), com testes unitários mockando HTTP (token, psc/link, assinatura, erros: token expirado, sem créditos, PIN negado).
- [ ] Schema: `SignatureSession` + campos de assinatura em `Document` e `ProntuarioEntry` + RLS + migration.
- [ ] `renderProntuarioPdf` gera PDF do prontuário aprovado (todas as seções do template, cabeçalho clínica, paciente, hash, autor+CRM).
- [ ] Callback `/api/assinatura/callback` seguro (state anti-CSRF, expiração).
- [ ] Erros de 1ª classe com mensagens pt-BR acionáveis (reconectar certificado, créditos, revogado).
- [ ] Envs novas em `.env.example` + `turbo.json`.

## Passo 1 — Contratos e Port (quebra o `SignaturePort` atual de propósito)
- `packages/contracts/src/signature.ts` (novo, exportar no index): `SignatureProfileSchema` (ADRB|ADRT), `SignDocumentInputSchema`, tipos de sessão PSC (`PscProvider = BIRDID|VIDAAS|SAFEID|SERPROID|OUTRO`), `SignatureStatusSchema` (PENDENTE|ASSINADO|ERRO).
- `packages/core/src/ports/signature.ts` — substituir o port minimalista por:
  ```ts
  interface SignaturePort {
    createAuthLink(req: { pscName?, redirectUri, state, cpfHint?, lifetimeSec }): Promise<{ url }>
    completeAuth(req: { callbackParams }): Promise<{ credential: PscCredential /* uuid_cert, url, token, expiresAt, subjectName, cpf */ }>
    signPdf(req: { pdf: Uint8Array, credential, profile, visual: { page, position, signerName, crm, signedAtLabel }, docType }): Promise<{ signedPdf: Uint8Array, signatureId, signedAt }>
  }
  ```
- Atualizar `NoopSignatureAdapter` → `MockSignatureAdapter` (`packages/core/src/adapters/mock-signature.ts`): auth instantânea, `signPdf` desenha (pdf-lib) tarja "ASSINATURA DE TESTE — SEM VALIDADE" + nome/CRM/data e retorna o PDF.

## Passo 2 — `BrySignatureAdapter` (`packages/core/src/adapters/bry-signature.ts`)
- Config: `BRY_CLIENT_ID`, `BRY_CLIENT_SECRET`, `BRY_ENV` (hom|prod → resolve `cloud[-hom].bry.com.br` e `integra[.hom].bry.com.br`), `SIGNATURE_ADAPTER` (mock|bry).
- Token app: `POST {cloud}/token-service/jwt` (client_credentials, x-www-form-urlencoded) com cache até expirar.
- `createAuthLink`: `POST {integra}/api/service/psc/link` body `{ pscName, redirectUri, state, scope: "signature_session", lifetime, cpf? }` → `{url}`.
- `completeAuth`: `GET {integra}/api/service/authentication/info` (+ `/auth-certificate`) → credencial PSC.
- `signPdf`: `POST {integra}/fw/v1/pdf/kms/lote/assinaturas` multipart — `documento[0]` (PDF), `dados_assinatura` JSON (`perfil`, `algoritmoHash: SHA256`, `tipoRetorno: BASE64`, `configuracao_texto` (nome, CRM, data, `incluirCN`), `configuracao_imagem` (posição: rodapé última página; coordenadas em mm)), header `kms_type: PSC`, `kms_data` da credencial. Decodificar BASE64 → `signedPdf`.
- Mapear erros HTTP → erros tipados (`SignatureAuthExpiredError`, `SignatureNoCreditsError`, `SignatureRejectedError`, genérico) em `packages/core/src/errors.ts`.
- Se algum detalhe de payload divergir da doc na prática (campos exatos do multipart variam por versão), seguir `https://bry-developer.readme.io/reference` e registrar a diferença no relatório — NÃO chutar silenciosamente.

## Passo 3 — Schema
- `SignatureSession { id, tenantId, userId, provider String, credential Json /* cifrado app-level se simples; no mínimo NUNCA logar */, expiresAt, createdAt, @@index([tenantId, userId]) }` + RLS. (Sessão "modo plantão" por médico.)
- `Document`: `+ signedPdfKey String?`, `signatureStatus SignatureStatus @default(NAO_ASSINADO)` (enum NAO_ASSINADO|ASSINADO|ERRO), `signatureId String?`, `signedAt DateTime?`, `signedBy String?`.
- `ProntuarioEntry`: `+ pdfKey String?`, `signedPdfKey String?`, `signatureId String?`, `icpSignedAt DateTime?` (não confundir com o `signedAt` de aprovação existente).
- Migration + adicionar as tabelas novas em `prisma/sql/enable-rls.sql`.

## Passo 4 — Server actions (`apps/web/lib/actions/signature.ts`) + composition root
- `lib/signature.ts` (server-only): `buildSignature(): SignaturePort` por `SIGNATURE_ADAPTER` (default mock em dev; prod sem config → erro, padrão de `scribe-services.ts`).
- Actions (padrão universal: `requireAppContext` → Zod → `withTenant` + AuditLog → revalidate → `ActionResult`):
  - `startSignatureAuth(pscName?)`: MEDICO+CRM (senão erro orientando preencher CRM no perfil); gera `state` aleatório (hash salvo com expiração curta — pode viver em `SignatureSession` com status pendente); retorna URL para redirect.
  - `getSignatureSession()`: sessão válida do médico (para a UI saber se está "conectado").
  - `signDocument(documentId)`: valida autoria+papel; baixa PDF do S3 (`storage` já tem get; adicionar `getObject` ao `StoragePort` se só houver presigned — preferir buscar via URL presigned no server); chama `signPdf`; sobe em `signed/{tenant}/{patient}/{documentId}.pdf`; atualiza Document; AuditLog `document.signed`.
  - `signProntuario(entryId)`: gera PDF se `pdfKey` nulo (`renderProntuarioPdf`), depois idem.
- `app/api/assinatura/callback/route.ts`: valida `state` (existe, não expirado, do usuário logado), `completeAuth`, persiste credencial na `SignatureSession`, redirect de volta (`?assinatura=conectada`) para a página de origem (query `from` embutida no state). Adicionar ao matcher do `proxy.ts` se necessário (é autenticada — manter dentro do guard).

## Passo 5 — PDF do prontuário
- `lib/pdf.ts`: `renderProntuarioPdf({ clinic, patient, entry, template, author })` — pdf-lib, A4, mesmo cabeçalho visual dos documentos; seções do template na ordem (labels de `CANONICAL_FIELDS`), listas como bullets; rodapé: `contentHash` + "Aprovado por {nome} — {CRM} em {data}". Multi-página com quebra correta (helper de fluxo de texto já parcial no arquivo — generalizar).

## Passo 6 — UI
- `review-client.tsx` / `documents-panel.tsx`: renomear aprovação ("Aprovar prontuário"); após aprovado, seção "Assinatura digital": estado desconectado → botão "Conectar certificado digital" (dialog explica Bird ID/PSC, select de provedor, redirect); conectado → "Assinar digitalmente" por documento + "Assinar prontuário"; status por item (badge ASSINADO com data / erro com retry). Banner de controlados na emissão de RECEITA.
- `/documentos` e aba da ficha: badge "Assinado ICP" + download baixa o `signedPdfKey` quando houver (Épico 4 já deixou tolerante).
- `share-access.tsx` (portal paciente): servir `signedPdfKey ?? pdfKey`.
- Perfil/ajustes: garantir que o CRM do usuário é editável em algum lugar (se não houver tela de perfil, incluir campo CRM mínimo em `/ajustes` visível ao próprio médico) — sem CRM não assina.

## Passo 7 — Verificação
- Vitest: adapters (mock HTTP), `can`-cases das actions, render do PDF (snapshot de texto extraído).
- Manual com mock: conectar → assinar receita → baixar PDF com tarja → badge everywhere → compartilhar com paciente serve o assinado → AuditLog completo.
- Com credenciais de homolog (se disponíveis): 1 assinatura real no certificado de teste BRy e validar em validar.iti.gov.br — se não, deixar roteiro pronto no relatório.
- `pnpm build`. Relatório: o que falta para produção (credenciais, créditos, decisão de custo por assinatura), divergências de payload BRy encontradas.
