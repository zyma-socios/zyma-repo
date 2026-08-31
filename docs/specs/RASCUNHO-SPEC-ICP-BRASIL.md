# Rascunho para a SPEC própria — Assinatura ICP-Brasil de verdade (BRy)

> # ⚠️ CONSUMIDO — não use como insumo de novo
>
> **A SPEC existe: `docs/specs/SPEC-ICP-CERTILLION.json`** (20/08/2026).
> O fornecedor mudou de **BRy para Certillion** (decisão D50) — este rascunho ficou
> **historicamente correto e operacionalmente obsoleto**. Vá para a SPEC.
>
> Rastreabilidade do que virou o quê:
>
> | Aqui | Na SPEC nova |
> |---|---|
> | L1 corrida do `icpSignedAt` | feature **4.2**, com `signingStartedAt` gravado antes do upload |
> | L2 UI não distingue mock | feature **2.2** |
> | L3 acervo assinado por mock | feature **2.2**, via `signatureAdapter` no banco |
> | L4 lista de provedores hardcoded | feature **1.3**, via `GET /psc-info` |
> | L5 API de Assinatura Médica | **caducou** — era produto específico da BRy. O equivalente virou pergunta aberta ao fornecedor sobre metadados CFM/CFF (gap G2) |
> | L6 falha de autorização silenciosa | feature **2.2** |
> | L7 retry pode cobrar duas vezes | feature **4.1**, com o modelo `SignatureAttempt` |
> | L8 pontos cegos de teste no adapter BRy | **caducou** com o adapter. O equivalente está nos acceptance criteria da **1.2** |
> | Esboços 7.1–7.4 | reescritos nos sprints **1 a 5** |
>
> O que **não** foi para a SPEC nova, de propósito: tudo que era específico da BRy —
> endpoints, custo em créditos, perfis ADRB/ADRT no vocabulário deles, e a decisão D48.
>
> ---

> **Origem**: este conteúdo era o sprint 7 da `SPEC-WEB-SITE.json`, removido de
> lá em 20/08/2026 por decisão do dono — a assinatura ICP vira **SPEC própria**,
> escrita **depois** de implementar a `SPEC-ASSISTENTE-IA` (sprints 2-8). Este
> arquivo preserva o levantamento já feito para não perder o trabalho — use
> como insumo quando for rodar a skill `criar-specs` para a nova SPEC, não
> como a SPEC em si (não tem o formato/campos que `criar-specs` exige).
>
> O sprint 3 da `SPEC-WEB-SITE` (migração em lote) continua em `standby`,
> condicionado a "a assinatura ICP ter validade real" — quando a SPEC nova
> fechar, revisitar aquele standby.

## Contexto de origem

A BRy respondeu em 31/07/2026 (contato do JV). Modelo escolhido:
pay-as-you-go (~R$2 por assinatura), com migração para assinatura (a partir
de R$600/mês) se o volume justificar. Conta criada em cloud.bry.com.br.
Ambiente de homologação tem 10 créditos grátis.

## Não é greenfield — o que já existe

- `SignaturePort` com 3 métodos (`packages/core/src/ports/signature.ts:54-58`):
  `createAuthLink`, `completeAuth`, `signPdf`.
- `BrySignatureAdapter` COMPLETO (`packages/core/src/adapters/bry-signature.ts`,
  228 linhas): token com cache, `POST /api/service/psc/link`,
  `GET /api/service/authentication/info`,
  `POST /fw/v1/pdf/kms/lote/assinaturas`, hosts hom e prod, mapa de erro
  401/403→`AuthExpired`, 402→`NoCredits`, 422→`Rejected`.
- `MockSignatureAdapter` com a tarja "SEM VALIDADE JURÍDICA"
  (`mock-signature.ts:62-68`).
- `buildSignature()` com fail-closed em produção (`apps/web/lib/signature.ts:22-42`).
- Modelo `SignatureSession` — modo plantão, 8h, credencial PSC em Json, state
  anti-CSRF (`schema.prisma:533-553`).
- Quatro actions (`lib/actions/signature.ts`): `getSignatureState`,
  `startSignatureAuth`, `signDocument` (ADRB), `signProntuario` (ADRT).
- Rota de callback com validação de state, dono e expiração
  (`app/api/assinatura/callback/route.ts`).
- UI completa (`components/scribe/signature-panel.tsx`) com select de
  provedor e modo plantão.
- Envs já declaradas: `SIGNATURE_ADAPTER`, `BRY_CLIENT_ID`,
  `BRY_CLIENT_SECRET`, `BRY_ENV`.
- 8 testes (`adapters/signature.test.ts`), 5 deles do adapter da BRy contra
  fetch falso.

**O que falta**: credencial real, validação contra endpoints que NUNCA foram
exercitados de verdade, e as oito lacunas mapeadas abaixo.

## Lacunas conhecidas (L1-L8)

| ID | Gravidade | Item | Detalhe |
|---|---|---|---|
| L1 | alta | Corrida entre render do PDF e `icpSignedAt` | `signature.ts:393` grava o PDF com o `content` daquele instante; `:417-420` grava `icpSignedAt`, que fecha a trava de 30 min. Entre os dois há uma chamada de rede. Com mock é instantâneo; com PIN/push real leva minutos, e nesse intervalo `editEntryWithinWindow` (`actions/prontuario.ts:229-233`) ainda aceita reescrever `content` e `contentHash`. Resultado: assinatura que atesta texto que já mudou. **É o bug mais grave do sprint e SÓ se manifesta com o adapter real.** |
| L2 | alta | A UI não distingue mock de real | A tarja só existe DENTRO dos bytes do PDF. O médico vê badge "Assinado ICP" e toast idênticos nos dois adapters. `signatureProviders` (`lib/signature.ts:15`) exporia isso e é código morto, nunca importado. |
| L3 | alta | O acervo já assinado pelo mock carrega a tarja para sempre | Não há rotina de invalidação nem de re-assinatura. Trocar o adapter só afeta assinaturas NOVAS. Documento "assinado" no beta é juridicamente nulo e parece válido na tela. |
| L4 | média | `GET /psc-list` não existe no código | A lista de provedores é enum Zod hardcoded (`contracts/signature.ts:10-16`) renderizado direto no select. O JV citou `/psc-list` na conversa com a BRy. Adotá-lo substitui o enum como fonte de verdade — decisão nova (era P15 na SPEC antiga). |
| L5 | média | "API de Assinatura Médica" (CFM/CFF) ≠ o endpoint implementado | O adapter usa o endpoint GENÉRICO de PDF da Integra. A BRy tem um produto específico no padrão CFM/CFF, com repo de exemplo em `gitlab.com/brytecnologia-team/integracao/api-assinatura`. Para prontuário, sob CFM 2.381/2024, o produto específico é a posição mais segura (era P16 na SPEC antiga). |
| L6 | média | Falha de autorização é silenciosa | O callback escreve `?assinatura=erro&motivo=…` (`route.ts:24,79`) com 5 motivos possíveis, e `encontros/page.tsx:80` desestrutura só `{f,p}` e descarta. O usuário nunca sabe por que não conectou. |
| L7 | média | Retry após ERRO regrava a mesma chave e pode cobrar duas vezes | A chave `signed/` é determinística por `doc.id` (`signature.ts:244`) e o guard de re-assinatura só olha `signatureStatus === 'ASSINADO'`, que não é setado no caminho de erro. Com crédito cobrado por assinatura, isso é dinheiro. |
| L8 | baixa | Pontos cegos de teste no adapter da BRy | Nunca são asseridos: a URL do endpoint de assinatura, os headers `kms_type`/`kms_data`/`Authorization` (o parâmetro `init` é declarado e jamais lido), todo o payload `dados_assinatura`, o multipart, a conversão de `lifetime` 8h→8, os hosts de produção, e o cache do app token. |

## Esboço de features (para revisar/reescrever com `criar-specs`)

### 7.1 — Exercitar o adapter contra a homologação da BRy

Trabalho exploratório, não implementação — os endpoints NUNCA foram chamados
de verdade.

1. Gerar a chave de API na Bry Cloud e configurar `BRY_CLIENT_ID`,
   `BRY_CLIENT_SECRET`, `BRY_ENV=hom`, `SIGNATURE_ADAPTER=bry` no ambiente
   local.
2. Percorrer o fluxo inteiro com um certificado em nuvem de teste: conectar
   (`createAuthLink` → callback → `completeAuth`), assinar um documento
   (ADRB) e um prontuário (ADRT).
3. Para CADA divergência entre o que o adapter manda e o que a API espera,
   registrar: o que foi enviado, o que voltou, o que a doc diz.
4. Validar o PDF assinado em validador EXTERNO (validar.iti.gov.br ou Adobe
   Reader) — não basta a API responder 200.
5. Confirmar que o ADRT traz carimbo do tempo, que é o que sustenta a
   retenção de 20 anos.
6. Fechar as lacunas de teste L8.

Casos alternativos: multipart divergente (corrigir o adapter, não a
expectativa) · campo com nome diferente na resposta (o adapter já normaliza
snake_case→camelCase em `completeAuth`) · créditos de homologação acabarem
(pedir mais à BRy, NUNCA testar em produção para economizar crédito) ·
certificado de teste expira no meio (erro tem que ser
`SignatureAuthExpiredError`) · API mais lenta que o timeout do runtime
(medir o tempo real, alimenta a 7.2) · 402 sem créditos (mensagem em pt-BR
tem que chegar ao médico).

### 7.2 — Fechar a corrida entre render do PDF e `icpSignedAt` (L1)

1. Bloquear a edição ASSIM QUE a assinatura começa, não quando termina.
   Opções a avaliar: um estado intermediário (`ASSINANDO`) no
   `ProntuarioEntry`, ou o `prontuarioLock` passar a considerar assinatura
   em curso.
2. Registrar no `AuditLog` o `contentHash` que foi efetivamente assinado.
3. Se a assinatura falhar, destravar — não deixar a entry presa em
   `ASSINANDO` para sempre.
4. Teste que SIMULA latência (adapter falso que demora) e prova que a
   edição é recusada durante a janela.

### 7.3 — A interface distingue teste de válido, e o acervo mock é tratado (L2, L3, L6)

1. Expor o modo na UI: `signatureProviders` (`lib/signature.ts:15`) existe
   para isso e é código morto.
2. Enquanto `SIGNATURE_ADAPTER` for mock, TODA superfície que mostra
   assinatura avisa que é teste: o painel, o badge da lista de documentos
   (`documents-list.tsx:286`) e o download.
3. Marcar no banco quais assinaturas vieram do mock, para o aviso sobreviver
   à troca do adapter.
4. Decidir e implementar o destino do acervo mock: re-assinar, marcar como
   inválido, ou apagar.
5. Mostrar o erro de autorização do callback (L6).

### 7.4 — Endurecer o caminho de erro e de custo (L7)

1. Registrar tentativa de assinatura, não só sucesso.
2. Idempotência: usar chave de idempotência da BRy se existir; senão,
   guardar o `signatureId` antes de gravar o PDF.
3. Expor o consumo (quantas assinaturas no período) no painel admin.
4. Rate limit por médico, mesmo raciocínio do B44.

## Gates sugeridos (herdados da SPEC antiga)

`testar-sistema:features` · `testar-sistema:falhas` ·
`verificar-seguranca:full` · `conserta-design-ruim` · `acessibilidade` —
razão: integração com provedor externo que custa dinheiro por chamada eleva
o piso para full + `testar-sistema:falhas`; auth (credencial PSC, sessão de
8h, callback com state) reforça o full; frontend na sinalização de estado
injeta as duas de UI.

## Evaluator sugerido

Assinatura real em homologação, verificada com validador externo (o do ITI
ou o Adobe Reader) provando que o PDF tem assinatura ICP válida e o carimbo
do tempo em ADRT; testes de regressão dos 8 existentes verdes; L1 provado
por teste que simula latência.
