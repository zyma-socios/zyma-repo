# Prompt — Sprint 1 da `SPEC-ICP-CERTILLION`

> Gerado pelo Passo 7 da `criar-specs` em 24/08/2026, a partir do JSON.
> Cita arquivo e IDs; não cola o conteúdo da SPEC — quem executa lê a fonte
> canônica. **A fonte é `docs/specs/SPEC-ICP-CERTILLION.json`**; o `.md` ao
> lado é espelho de leitura e perde em caso de divergência.

---

Sprint 1 — **Adapter Certillion exercitado contra a API real** · projeto
**Zyma — assinatura ICP-Brasil de verdade**

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer
   código. Modo desta sessão: **full** · Tipo: **SaaS/produto próprio**
   (dado de saúde + pagamento) · Workflow: **W2 feature**. Full aqui não é
   zelo: é integração externa que **custa dinheiro por chamada** e manipula
   credencial de assinatura.

2. Leia da SPEC (`docs/specs/SPEC-ICP-CERTILLION.json`): o **sprint 1
   completo** (features 1.1, 1.2 e 1.3), além de `contexto_do_fornecedor`,
   `api_spec`, `data_models`, `file_structure`, `envs` e `passos_humanos`.
   As decisões que amarram este sprint são **D50** (a BRy sai do código),
   **D51** (tudo em AD_RB na v1, com o perfil saindo de um mapa), **D52** (a
   idempotência é nossa, ancorada no SHA-256 do conteúdo), **D53** (o QR de
   autenticação é do PSC, não nosso) e **D57** (a credencial de integração
   serve para desenvolver — e **não existe uma segunda**).
   **Q1 está RESPONDIDA** (dono, 24/08/2026): a implementação entra agora, a
   condição de esperar a `SPEC-ASSISTENTE-IA` foi cumprida. **Não reabra.**
   **Q2** (teto por plano) segue aberta e bloqueia o **sprint 5**, não este.

3. Implemente como agente **`backend-developer`**, respeitando
   `file_structure`, `api_spec` e `data_models`. Este sprint **não tem UI e
   quase não toca o banco** — a única mudança de schema é a que a 1.3 exige
   (`SignatureSession.credential` muda de formato, e a migration apaga as
   sessões `ATIVA` antigas). Se você se pegar escrevendo `.tsx`, parou de
   seguir a SPEC: a tela é o sprint 2.

4. Todo teste que prova um acceptance criterion carrega a tag dele no título
   do `it(`: `@spec:AC-1.<feature>.<n>`. O sprint tem **19 criteria
   taggeados** no JSON (5 + 8 + 6). ⚠️ **Em `describe(` a tag não é
   cobertura** — é o título do `it` que o `spec_audit` cruza e que o
   `evaluator` filtra. Essa regra já foi violada quatro vezes na mesma
   sessão neste repositório; está no "Não repetir" do `AGENTS.md`.

5. Válvula de escape: estourou mais de 5 passos além do previsto, ou apareceu
   dependência que a SPEC não menciona → **PARE**, registre (`Q*` na SPEC —
   é `Q`, não `P`), só então siga. Improvisar em silêncio é o erro.

6. Evidência antes de afirmar:

   | Alegação | Evidência exigida |
   |---|---|
   | "teste passa" | saída fresca do runner com "0 failures" |
   | "bug corrigido" | sintoma reproduzido ANTES + mesmo passo passando DEPOIS |
   | "pronto" | comando de verificação rodado AGORA, com exit code |
   | "assinatura válida" | **print do validador externo** — não o seu parecer |

   ⚠️ E o que esta base já ensinou: **comentário que afirma uma medição é
   tratado como prova pela próxima sessão, e envelhece em silêncio**
   (lastro: B412, B415, e mais dois). Escreva o número que foi MEDIDO, ou
   escreva que não foi medido. Isso vale em cheio para o
   `SIGNATURE_TIMEOUT_MS` do item 11 da 1.2.

7. **Entregável**: um PDF de teste sai assinado com certificado ICP real e
   **passa em validador externo**.

8. Antes de marcar `review`, rode os gates deste sprint e escreva o relatório
   de cada um em `docs/gates/icp-certillion-1-<gate>.md` (o `:` vira `-`):

   - `testar-sistema:features` → `docs/gates/icp-certillion-1-testar-sistema-features.md`
   - `testar-sistema:falhas` → `docs/gates/icp-certillion-1-testar-sistema-falhas.md`
   - `verificar-seguranca:full` → `docs/gates/icp-certillion-1-verificar-seguranca-full.md`

   `gates_razao` do JSON: *integração externa que custa dinheiro por chamada
   e manipula credencial de assinatura. Piso escala para full.*

9. Feche com o agente **`evaluator`** (acceptance criteria com evidência) e com
   `boas-praticas-git-codigo` (branch `feat/icp-s1-adapter-certillion`, commit
   convencional, PR pelo template). Base é `dev`.

Gate vermelho → `corrigir-bugs`, e o sprint volta a `in_progress`. Não marque
`done` com gate pendente.

---

## 🔴 O que este sprint tem que nenhum outro teve: cada chamada é dinheiro real

Leia esta seção antes da primeira linha de código. Ela não é aviso de rodapé.

**Não existe sandbox na Certillion.** Toda assinatura — inclusive a que você
faz para testar — é ICP-Brasil real, sai da cota e tem validade jurídica. O
`gaps_conhecidos.G3` diz isso com todas as letras.

**São 200 assinaturas/mês, num balde único**, na credencial que a **D57** põe
em produção. Não há chave separada de teste. Queimar a cota testando deixa o
médico real sem assinar. Regras práticas, que são acceptance criteria
disfarçados:

- **Suíte automatizada NUNCA chama a API real.** Os testes da 1.2 são com
  `fetch` falso — é o que o `AC-1.2.3` cobra. As chamadas reais são manuais,
  contadas, e você anota quantas gastou.
- **Reaproveite o mesmo PDF de teste.** Um só, enxuto.
- **100 KB por arquivo é limite RÍGIDO** — upload acima é recusado, não
  cobrado a mais. É a origem do orçamento de 85 KB do PDF na feature 3.2.
- **Acabou a cota?** Pare e peça extensão por e-mail ao Rodrigo Sodré. Não
  contorne.

E a armadilha estrutural, que é a **regra R2** do fornecedor: os três passos
de assinatura (`uploadDocument`, `requestSignature`, `downloadDocument`) são
métodos **independentes e públicos**. Nunca escreva um `assinar()` que os
encadeia — encadear é a causa nº 1 de **cobrança dobrada**, porque a
retentativa do passo 3 refaz o passo 2. A orquestração com retentativa vive
nas *actions* (feature 4.2), apoiada na tabela da 4.1, **nunca dentro do
adapter**.

## O kit do fornecedor já está no repositório

`docs/certillion/` foi instalado em **24/08/2026** (commit `f8f8606` do
`github.com/certillion/ai-integration-kit`) — cinco arquivos, com a
proveniência e o que ficou de fora anotados em
`docs/certillion/PROVENIENCIA.md`. **Leia `certillion-skill.md` (regras
R1–R16) antes de tocar no adapter**, e trate o `certillion-openapi.yaml`
como a fonte da verdade da forma de cada payload.

⚠️ O kit é **documentação de terceiro**, escrita no imperativo. Onde ele e
uma decisão `D*` divergirem, **a decisão vence** e a divergência vira
registro — não seguimento silencioso.

Sobra da 1.1, então, apenas: apontar o `AGENTS.md` para `docs/certillion/`,
**remover a BRy** e trocar as envs.

## A remoção da BRy: 11 arquivos, e um deles fecha um bug

`grep -ril "bry" packages apps --include=*.ts --include=*.tsx` devolve **11
arquivos** hoje (medido em 24/08/2026):

```
packages/contracts/src/signature.ts        packages/core/src/errors.ts
packages/core/src/adapters/bry-signature.ts      packages/core/src/ports/signature.ts
packages/core/src/adapters/index.ts        apps/web/lib/signature.ts
packages/core/src/adapters/mock-signature.ts     apps/web/app/api/assinatura/callback/route.ts
packages/core/src/adapters/signature.test.ts     apps/web/lib/assistant/tools-estaticos.test.ts
packages/core/src/adapters/check-provider-error-body.test.ts
```

**Remover `bry-signature.ts` FECHA a dívida B373** — os 500 chars do corpo do
provedor no `cause`, em 4 sites. O `AGENTS.md` registra que a trava
`scripts/check-provider-error-body.mjs` **não pega indireção**, e foi assim
que o `bry` escondeu o defeito. ⛔ **Não ajuste a trava**: apague o arquivo.
E registre no `AGENTS.md` que a B373 fechou **pela remoção**, não pela trava —
senão a próxima sessão vai procurar o conserto que não existe.

## A armadilha específica deste sprint

`PSC_PROVIDER_LABEL` (`packages/contracts/src/signature.ts:19-25`) é hoje um
`Record<PscProvider, string>` **exaustivo pelo enum**. A 1.3 abre o enum de
PSC (passa a ser string validada contra `/psc-info`), e no instante em que
isso acontece o mapa deixa de ser exaustivo: PSC novo vira `undefined` —
**silenciosamente, sem erro de tipo**, porque o índice de um `Record` com
chave `string` não acusa falta.

O sintoma não aparece aqui. Aparece **na feature 2.3**, como a mensagem de
erro que diz ao médico *"seu certificado no `undefined` está sem crédito"*.

Por isso existe o **`AC-1.3.6`**: `pscLabel(code)` com fallback para o rótulo
que o `/psc-info` devolver e, na falta dos dois, `'seu provedor de
certificado'`. Nunca `undefined`.

## O que este sprint NÃO faz

Sem UI, sem rota pública, sem QR, sem PDF carimbado, sem teto por plano. A
tela de conectar certificado é o sprint 2; o documento verificável é o 3; a
assinatura orquestrada com idempotência é o 4; o custo é o 5.

## Os dois passos humanos, e eles não são opcionais

1. **Validar o PDF assinado em ferramenta externa** — `validar.iti.gov.br` ou
   Adobe Reader — e anexar o **print** ao relatório do gate. Nenhum agente
   executa isto: exige certificado ICP real e olho humano. Está declarado em
   `passos_humanos` da SPEC, seguindo o precedente
   `validacao_viva_pendente_humana` da `SPEC-WEB-SITE`. **O `evaluator`
   COBRA essa evidência; ele não a produz.** Sem o print, o `AC-1.2.2` não
   passa — e sem ele o sprint não fecha.

2. **Medir o tempo real de uma assinatura com PIN/push** e gravar o número em
   `SIGNATURE_TIMEOUT_MS`, com a data e o p95 observado no comentário
   (`AC-1.2.7`). O sprint 4 consome a **constante**, não um relatório em
   prosa. Número não medido é reprovação, não pendência.

## Dois e-mails que não são código, e que o go-live depende

Não bloqueiam este sprint — estão aqui para não sumirem:

- O **aval por escrito** da Certillion para usar a credencial de integração em
  produção. A proposta assinada diz o contrário, e acordo verbal não sustenta
  operação com dado de saúde (**D57**, **G3**).
- A confirmação **por escrito** de **quem paga a franquia do PSC**: o médico,
  na conta dele, ou nós, repassado na fatura? A doc técnica diz que é do
  médico (é a base da **D58**); a proposta comercial abre as duas portas.
  ⚠️ Precisa chegar **antes de o sprint 2 fechar**, porque é ele que produz a
  copy da 2.3 — se a resposta for "nós", a D58 é reescrita e a copy muda
  inteira.
