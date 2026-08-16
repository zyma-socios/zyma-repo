# Prompt de execução — SPEC-WEB-SITE · Sprint 7 · Assinatura ICP-Brasil (BRy)

> Acrescentado em 31/07/2026, depois que a BRy respondeu (contato do JV).
> Gerado pela skill `criar-specs` (Passo 7).
>
> Pré-requisito: sprint 6 · `done`. Roda **depois do sprint 1 do admin**,
> conforme sua ordem.
>
> ⚠️ **Este sprint destrava o sprint 3.** O standby da migração em lote era
> condicionado a "a assinatura ICP ter validade real". Quando este fechar,
> aquela decisão precisa ser revisitada.

---

## Antes de colar — três coisas que mudam a leitura

**1. Não é greenfield. Quase tudo já existe.**

Investiguei o código antes de escrever, e o `BrySignatureAdapter` está lá:
228 linhas implementando token com cache, `POST /api/service/psc/link`,
`GET /api/service/authentication/info`, o endpoint de assinatura, os hosts de
homologação e produção, e o mapa de erro completo — inclusive **402 → sem
créditos**. Também existem: o `SignaturePort`, o modelo `SignatureSession`
(modo plantão de 8h), as quatro server actions, a rota de callback com
anti-CSRF, a UI inteira, e as quatro envs já declaradas.

O que falta é **credencial, validação contra endpoints que nunca foram
chamados de verdade, e oito lacunas mapeadas**. Isso muda a natureza do
sprint: começa exploratório, não implementando.

**2. Existe um bug que só aparece com a API real.**

Entre renderizar o PDF (`signature.ts:393`) e gravar o `icpSignedAt`
(`:417-420`) há uma chamada de rede. Com mock isso é instantâneo. Com PIN ou
push do certificado, leva minutos — e nesse intervalo o
`editEntryWithinWindow` ainda aceita reescrever `content` e `contentHash`.

**Resultado: assinatura que atesta um texto que já mudou.** Num prontuário.
É a lacuna L1 e é a mais grave do sprint.

**3. São DUAS APIs, para artefatos diferentes — resolvido pela documentação.**

A **API de Assinatura Médica** é para **prescrição**: a página da BRy diz
literalmente "receitas, atestados e requisição de exames", sob a **Portaria
467 do Ministério da Saúde**, com metadados no padrão CFM, CFF, CFO e ITI.
Isso mapeia **exatamente** nos três valores de `DocumentKind` da Zyma.

O **prontuário não é prescrição** — é o registro clínico, governado pela CFM
1.821/2007, que exige assinatura ICP-Brasil mas não o padrão de metadados de
prescrição. Fica no endpoint genérico, em **ADRT com carimbo do tempo**, que
é o que sustenta os 20 anos de retenção.

| Artefato | API | Custo confirmado |
|---|---|---|
| `RECEITA`, `ATESTADO`, `PEDIDO_EXAME` | Assinatura Médica | **1,10 crédito**, metadados inclusos |
| `ProntuarioEntry` | PDF genérico | **1,0** em ADRT · **1,5** em arquivamento — ver P19 |

É a decisão **D48**.

**A pergunta de arquitetura está respondida.** O FAQ Médica, item 4, lista
três formas de acesso ao certificado: arquivo PKCS#12, navegador via
extensão, e **nuvem "através da identificação e autorização do signatário"**.
Nuvem é suportada nas duas APIs → **um único fluxo de autenticação serve as
duas, e o `SignaturePort` não muda.**

**E apareceu uma pergunta nova, que a tabela de preços revelou — P19.**
A tabela é: básica 0,5 · com carimbo (ADRT) 1,0 · **completa/arquivamento
1,5** · verificação 0,5.

O código usa ADRT, e a regra de negócio travou "ADRT para prontuário". Mas
prontuário tem **retenção de 20 anos**, e o problema do ADRT é que, quando o
certificado do médico expira (1 a 3 anos), verificar a assinatura passa a
depender de dados de revogação que podem não existir mais. O perfil de
arquivamento existe exatamente para isso: embute a cadeia de validação
inteira.

Meio crédito a mais por prontuário para garantir que ele continue verificável
em 2046. Confira o que o perfil embute e decida — mas a resposta provável é
sim.

### Limites e itens de FAQ que resolvem lacunas do sprint

- **20 requisições por segundo** por IP de origem, HTTP 429 acima disso. O
  modo plantão assina N documentos em sequência, e o egresso da Vercel pode
  compartilhar IP entre tenants.
- **100 MB** por requisição — folgado, sem problema.
- **FAQ Digital item 8** — *"assinar vários documentos informando a senha/PIN
  somente uma vez"* é literalmente o modo plantão que vocês já implementaram.
  Ler antes de mexer no `SignatureSession`.
- **FAQ Digital item 12** — *"intervalo de tempo máximo para inicializar e
  finalizar uma assinatura PDF"* é o número que **dimensiona a trava da
  corrida do L1** (feature 7.2). Sem ele, a janela de bloqueio é chute.
- **FAQ Digital item 5** — por quanto tempo o PDF assinado fica disponível
  para download. Afeta o retry do L7.
- **Novos clientes têm 2 horas de suporte grátis.** Vale gastar na
  integração, não depois.

O `GET /psc-list` continua não existindo no código: a lista de provedores é
enum Zod hardcoded. Ver **P15**.

---

## Cole isto na sessão de código

```
Sprint 7 — Assinatura ICP-Brasil de verdade (BRy) · projeto Zyma (apps/web)

1. Rode `contexto-projeto` (Passo 0 + briefing). Modo: PERGUNTE. Tipo: SaaS/
   produto próprio · 📱 mobile · 🛒 pagamento · dado de saúde. Workflow: W2.
   Auto-escalação: `verificar-seguranca` em FULL — integração externa que
   custa dinheiro por chamada, credencial de certificado digital, e o
   artefato produzido tem valor jurídico.

2. Leia, nesta ordem:
   - AGENTS.md — as invariantes. As de número 1, 2, 6 e 9 governam este
     sprint. E a seção "Pendências estruturais": a assinatura ICP é uma das
     três, e este sprint a resolve.
   - docs/specs/SPEC-WEB-SITE.json, sprint 7 completo. Comece pelos blocos
     `nao_e_greenfield` e `lacunas_conhecidas` — são 8 lacunas com endereço.
   - docs/overnight/02-regras-de-negocio.md §2.2 e §2.3 — é a FONTE REAL da
     arquitetura de assinatura, mais completa que a análise de ICP. Ela trava
     ADRT para prontuário e ADRB para receita simples.
   - docs/analise-icp-esus-rnds.md
   - O código: packages/core/src/ports/signature.ts, adapters/bry-signature.ts
     (leia INTEIRO — é o que você vai validar), adapters/mock-signature.ts,
     apps/web/lib/signature.ts, lib/actions/signature.ts, e a rota
     app/api/assinatura/callback/route.ts.

3. FEATURE 7.1 PRIMEIRO, e ela é EXPLORATÓRIA, não implementação.
   Os endpoints da BRy nunca foram chamados de verdade — os 5 testes do
   adapter rodam contra fetch falso. O relatório do Épico 5 já previa:
   "divergências práticas de campo do multipart podem aparecer no 1º teste
   real".
   - Configure BRY_CLIENT_ID, BRY_CLIENT_SECRET, BRY_ENV=hom,
     SIGNATURE_ADAPTER=bry. A homologação tem 10 créditos grátis — não
     desperdice.
   - Percorra o fluxo inteiro: conectar, assinar um documento (ADRB) e um
     prontuário (ADRT).
   - VALIDE O PDF EM FERRAMENTA EXTERNA (validar.iti.gov.br ou Adobe
     Reader). API responder 200 não prova assinatura válida.
   - Confirme que o ADRT traz CARIMBO DO TEMPO — é o que sustenta a
     retenção de 20 anos.
   - MEÇA O TEMPO REAL de assinatura com PIN/push. Esse número alimenta a
     7.2.
   - Registre cada divergência entre o que o adapter manda e o que a API
     espera. Corrija o adapter, não a expectativa.

4. FEATURE 7.2 — a lacuna L1, o bug que só existe com latência real.
   Hoje a edição do prontuário continua liberada enquanto a assinatura está
   em curso, produzindo assinatura que atesta texto já alterado. Bloqueie a
   edição QUANDO A ASSINATURA COMEÇA, não quando termina. Registre no
   AuditLog o contentHash efetivamente assinado. E destrave se falhar —
   não deixe a entry presa para sempre.
   Prove com teste usando adapter lento.

5. FEATURE 7.3 — a UI não distingue mock de real (L2) e o acervo mock
   continua parecendo válido (L3).
   Enquanto SIGNATURE_ADAPTER for mock, toda superfície avisa que é teste.
   E marque no banco quais assinaturas vieram do mock, senão depois de
   ligar a BRy os documentos antigos passam a parecer válidos.
   Aproveite para mostrar os 5 motivos de falha do callback, que hoje são
   escritos no query param e descartados em encontros/page.tsx:80.

6. FEATURE 7.4 — endurecer custo e erro (L7). Cada assinatura agora custa
   dinheiro. Retry após ERRO regrava a mesma chave e pode cobrar duas
   vezes; o guard só olha signatureStatus === 'ASSINADO', que não é setado
   no caminho de erro.

7. DUAS APIs, DECISÃO D48 — o adapter passa a rotear por artefato:
   - DocumentKind RECEITA/ATESTADO/PEDIDO_EXAME → API de Assinatura Médica
     (Portaria 467 do MS, metadados CFM/CFF/CFO/ITI, 1,10 crédito com os
     metadados inclusos). Tem verificação de prescrição, que vale expor.
   - ProntuarioEntry → endpoint genérico de PDF, perfil ADRT com carimbo do
     tempo.
   O `signPdf` já recebe `docType`, então a informação para rotear JÁ
   TRAFEGA — muda o roteamento dentro do adapter, não a interface do port.

   JÁ CONFIRMADO na doc: nuvem é forma de acesso suportada (FAQ Médica item
   4), então UM fluxo de auth serve as duas e o SignaturePort não muda.

   LEIA ANTES DE IMPLEMENTAR, porque cada um resolve uma lacuna deste sprint:
   - FAQ Digital item 12 (tempo máximo entre inicializar e finalizar uma
     assinatura PDF) → é o número que DIMENSIONA a trava da feature 7.2.
     Sem ele a janela é chute.
   - FAQ Digital item 8 (assinar vários documentos com o PIN uma vez só) →
     é o modo plantão que já existe; confirme que a implementação bate.
   - FAQ Digital item 5 (por quanto tempo o PDF fica disponível para
     download) → afeta o retry da 7.4.
   - Limite de 20 req/s por IP, com 429 → o modo plantão assinando N
     documentos precisa respeitar, e o egresso da Vercel pode compartilhar
     IP entre tenants. Implemente com espaçamento, não em rajada.

   DECISÃO P19, do dono, antes de fixar o perfil do prontuário: ADRT (1
   crédito) ou completo/arquivamento (1,5)? Retenção de 20 anos com
   certificado que expira em 1-3 anos é o argumento para o segundo. Confira
   o que o perfil de arquivamento embute e leve a conclusão ao dono.

   Exemplos de código em gitlab.com/brytecnologia-team/integracao — a pasta
   React tem "Geração de Assinatura PDF com certificado na nuvem", que é
   exatamente o fluxo de vocês.

8. NÃO FAÇA: tocar produção. Todo este sprint é homologação. Ligar a BRy em
   produção é passo separado, depois de o validador externo aprovar.

9. Gates (ver `convencao_de_avaliacao`):
   - `testar-sistema:features` e `:falhas` → `qa-tester`
   - `verificar-seguranca:full` → `security-auditor`
   - `conserta-design-ruim` e `acessibilidade` → `design-review` (na 7.3)

10. Feche com `evaluator` e `boas-praticas-git-codigo`: branch
    `feat/web-s7-assinatura-icp`, base `dev`.

Gate vermelho → `corrigir-bugs` e o sprint volta a in_progress.
```

---

## Decisões já tomadas — não reabra

**P17 — acervo do mock: NÃO re-assinar.** Os documentos assinados no beta
ficam marcados como assinatura de teste, de forma permanente e visível, e o
histórico é preservado. Nenhum crédito gasto com acervo de beta. A feature
7.3 só precisa garantir que a marca sobreviva à troca do adapter.

**P18 — orçamento: crédito com recarga automática**, mesmo padrão do crédito
de IA. Sem teto rígido: se está sendo consumido, é porque há receita
entrando. Já registrado no AGENTS.md como exceção consciente ao free tier
(decisão D49).

Mesmo sem teto, vale acompanhar o consumo desde o primeiro mês — é por isso
que a feature 7.4 expõe a contagem. A conta: um médico com 20 consultas
semanais e dois documentos por consulta gera ~240 assinaturas mensais. O
ponto em que a assinatura de R$600/mês passa a compensar o pay-as-you-go
chega mais rápido do que parece.

**Contradição documental: o mock BLOQUEIA go-live.** O `AGENTS.md` estava
certo, o `docs/CHECKLIST-LANCAMENTO.md:78` estava errado ao pôr o ICP em "não
bloqueia". Documento assinado por mock é juridicamente nulo. Corrija o
CHECKLIST movendo o item para a seção de bloqueadores.

## Depois deste

O sprint 3 (migração em lote) volta à mesa: o standby dele era condicionado
exatamente a isto. As três coisas a revisitar antes de descongelar continuam
registradas na SPEC — o teto de `ai_imports`, a estratégia de storage, e o
A-1 da chave estrangeira composta.

E a fase do admin retoma do sprint 2.
