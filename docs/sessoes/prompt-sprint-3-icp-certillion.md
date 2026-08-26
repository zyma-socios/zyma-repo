# Prompt — Sprint 3 da `SPEC-ICP-CERTILLION`

> Gerado em 26/08/2026, ao fim do sprint 2, a partir do JSON. Cita arquivo e IDs;
> não cola o conteúdo da SPEC — quem executa lê a fonte canônica. **A fonte é
> `docs/specs/SPEC-ICP-CERTILLION.json`**; o `.md` ao lado é espelho de leitura,
> está **defasado quanto ao sprint 2**, e perde em caso de divergência.

---

Sprint 3 — **Documento médico verificável** · risco **ALTO** · depende do 1
· projeto **Zyma — assinatura ICP-Brasil de verdade**

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer código.
   Modo: **full** · Tipo: **SaaS/produto próprio** (dado de saúde + pagamento) ·
   Workflow: **W2 feature**. ⚠️ Full aqui não é escolha de sessão: o sprint abre
   uma **rota pública e anônima** sobre uma tabela com RLS, e a categoria
   `api_endpoint` sozinha já reforçaria o piso.

2. Leia da SPEC o **sprint 3 completo** (3.1, 3.2, 3.3), mais `api_spec.rotas_nossas`
   (a rota `/verificar/[protocolo]` está lá), `data_models`, `file_structure` e o
   `contexto_do_fornecedor`. As decisões que amarram: **D55** (o que a rota pode
   mostrar), **D56** (documento anterior não tem protocolo, e isso não é bug),
   **D57** (o limite de 100 KB, de onde sai o orçamento de 85 KB) e a regra **R8**
   do kit (o QR aponta para NÓS, nunca para a Certillion).

3. Implemente como agente **`fullstack-developer`**. O sprint atravessa migration,
   policy de RLS, helper de banco, gerador de PDF e rota pública.

4. Todo teste que prova um acceptance criterion carrega a tag dele no título do
   `it(`: `@spec:AC-3.<feature>.<n>`. São **17 criteria** taggeados (5+6+6), dos
   quais **quatro** levam `:manual`.
   ⚠️ **Em `describe(` a tag conta ZERO** — o `check-spec-tags` do `pnpm lint`
   reprova, e essa regra já foi violada quatro vezes numa sessão só aqui.
   🔴 **A tag NÃO tem namespace de SPEC (B424), e no sprint 3 é pior**:
   `@spec:AC-3.x.y` desta SPEC colide com a `SPEC-ASSISTENTE-IA`, que também tem
   sprint 3, e os testes das duas vivem em `packages/core` e `apps/web`.
   **CONFIRA POR ARQUIVO** — ver `meta.convencao_de_tag`.

5. Válvula de escape: estourou mais de 5 passos além do previsto, ou apareceu
   dependência que a SPEC não menciona → **PARE**, registre (`Q*` na SPEC — é
   `Q`, não `P`), só então siga.

6. Evidência antes de afirmar:

   | Alegação | Evidência exigida |
   |---|---|
   | "teste passa" | saída fresca do runner com "0 failures" |
   | "bug corrigido" | sintoma reproduzido ANTES + mesmo passo passando DEPOIS |
   | "pronto" | comando de verificação rodado AGORA, com exit code |

7. **Entregável**: uma receita emitida traz QR que um farmacêutico, **sem conta**,
   consegue escanear e conferir.

8. 🔴 **NÃO IMPROVISE O FECHAMENTO — use `/fechar-sprint`.** Ele faz a ordem
   inteira: levanta o prometido → roda os gates pelos donos → **`sincronizar-docs`
   inteiro, incondicional** → `python .claude/verificar_projeto.py` → registra em
   `gates_executados` → só então o `evaluator` → relatório com as três seções
   fixas (**Entreguei · Decisões que tomei sozinho · Preciso que você faça**).

   Gates deste sprint, com relatório em `docs/gates/icp-certillion-3-<gate>.md`:
   `testar-sistema:features` · `testar-sistema:falhas` · `verificar-seguranca:full`
   · `conserta-design-ruim` · `acessibilidade`.
   ⚠️ Acrescente **`testar-sistema:discriminacao`** — o overlay de risco o exige e
   o sprint 2 esqueceu de declarar (achado do `evaluator`).

⛔ **Rode `pnpm build` no fechamento, junto de `lint`, `check-types` e `test`.**
São **quatro**, não três (B423).

---

## 🔴 A LIÇÃO QUE O SPRINT 2 PAGOU MAIS CARO, E ELA É DE PROCESSO

**Gate aprova um COMMIT, não um arquivo.** O `evaluator` devolveu o sprint 2
inteiro por isto: três dos quatro gates tinham veredito contra commits que não
eram o HEAD, porque eu continuei consertando **depois** de eles aprovarem.

Consequência prática para você:

- Quando um gate aprovar, **pare de mexer no código que ele auditou** — ou peça
  um **delta** antes de chamar o `evaluator`. Delta é barato; devolução não.
- Registre o **`commit_auditado`** em cada entrada de `gates_executados`. O campo
  existe desde 26/08 exatamente porque a ausência dele tornava a defasagem
  invisível a quem lê só a SPEC.
- E a armadilha específica: **o conserto de um achado do gate é código que aquele
  gate não auditou.** Foi assim que o sprint 2 abriu uma regressão nova
  consertando um achado — duas vezes.

---

## ☠️ AS SEIS LIÇÕES DO SPRINT 2 QUE VOCÊ VAI PRECISAR

Estão em "Não repetir" do `AGENTS.md`, com lastro. Aqui em uma linha cada, com
onde elas mordem NESTE sprint:

1. **A trava vai onde a DECISÃO é tomada, nunca no consumidor.** Testar a policy
   de RLS e ler "a rota está protegida" é o erro — quem decide é o `where` sob
   GUC, e ele só se prova contra o Postgres.
2. **Casar frase não é casar classe.** A rota devolve 404 genérico para protocolo
   inexistente; se algum comportamento depender disso, dependa de **código**, não
   do texto.
3. **No Prisma há QUATRO sentinelas parecidos e só um apaga** — `Prisma.DbNull`
   (escrita), `{ equals: Prisma.DbNull }` (leitura), `Prisma.JsonNull` (grava
   `'null'`), `undefined` (não toca). O `tsc` aceita os quatro calados.
4. **Predicado por negação, não lista de estados mortos** — e em SQL, `NOT(… AND
   coluna > x)` com a coluna NULL avalia **NULL**, e a linha não entra no `WHERE`.
5. **Filtro opcional falha ABERTO.** Escopo se declara com união discriminada, e o
   `tsc` cobra.
6. **Afirmação sua a um gate é tratada como premissa.** Eu afirmei falso duas
   vezes no sprint 2 e o `qa-tester` me pegou nas duas, conferindo o `git diff`
   em vez de acreditar.

---

## 🔴 O QUE O SPRINT 2 DEIXOU DE PÉ E VOCÊ VAI USAR

- **`signatureAdapter`** em `Document` e `ProntuarioEntry`, gravado no momento da
  assinatura. É ele que a **3.3 item 4** lê para dizer "assinado por mock, sem
  validade jurídica". ⚠️ `null` significa **"não sabemos"**, nunca "certillion" —
  e é o valor de todo o acervo anterior ao sprint 2.
- **`AvisoModoTeste`** (`apps/web/components/assinatura/`) — o componente das
  superfícies de aviso. A rota pública é uma superfície NOVA: reaproveite o TEXTO
  (`AVISO_DOWNLOAD_SEM_VALIDADE` em `@repo/contracts`) em vez de escrever a
  quarta cópia dele. Esse erro já foi cometido três vezes.
- **`withShareToken`** e **`withFeedToken`** (`packages/db/src/tenant.ts`) — os
  DOIS moldes do `withVerificationProtocol` da 3.1. ⛔ **Não invente padrão**: o
  projeto já resolveu isto duas vezes, e a terceira tem de parecer com as outras.
- **A rota `/p/[token]`** (`apps/web/app/(public)/p/`) — o espelho da rota pública
  que você vai escrever. Ela já resolve 2º fator, rate limit e o que NÃO expor.
- **`sanitizarSessoesDeAssinatura`** e o índice único parcial de
  `SignatureSession`. Não são deste sprint, mas se você mexer na tabela, leia
  antes: o índice **não aparece no `schema.prisma`** (índice parcial não é
  expressável lá) e o model aponta para a migration.

---

## ⚠️ TRÊS ARMADILHAS ESPECÍFICAS DESTE SPRINT

**1. A migration deste sprint é a TERCEIRA pendente em produção.** As duas do
sprint 2 (`20260825120000` e `20260826120000`) **não foram aplicadas em produção**
— o passo é manual e está na seção dos dois bancos Neon do `AGENTS.md`. Quem
migrar produção aplica as três de uma vez (`migrate deploy` aplica tudo que está
pendente, não uma por vez).

**2. `crmUf` NASCE NESTE SPRINT e é nulo para toda a base.** A 3.2 imprime CRM e
UF no documento. Sem UF, imprime só o CRM e **não bloqueia a emissão** — o campo
não existe hoje, então todo médico cadastrado está sem ele.

**3. O orçamento de 85 KB não é margem de conforto — é aritmética.** A franquia da
credencial é 100 KB **de envio E de retorno** (D57), e o PDF **volta maior**: a
assinatura acrescenta bytes. Mirar 100 KB na origem estoura a franquia no
RETORNO, e o erro aparece no passo que **cobra**. ⛔ Se o QR pesar demais, baixe
a correção de erro ou o tamanho do módulo — **não eleve o teto**.

---

## ⛔ B425 VAI MORDER VOCÊ, E É BOM SABER ANTES

Os testes de `packages/db` **não rodam no CI** (`.github/workflows/ci.yml`, job
`Testes (admin, web, core, contracts)`), e dependem de `RUN_DB_TESTS=1` + um
Postgres.

Isso importa MUITO neste sprint: **a policy de RLS da 3.1 e o
`withVerificationProtocol` só se provam contra o Postgres**, e a trava deles vai
cair exatamente no arquivo que nenhum PR executa. A rede fica parcial — o CI pega
quem chama errado, não a policy errada.

⚠️ **Não conserte o CI dentro deste sprint**: montar banco no CI é escopo próprio
e o `infra-developer` é o dono. Mas **diga isso no relatório final**, e não deixe
o `evaluator` descobrir sozinho. E ⛔ **skip verde é pior que ausência** — não
"resolva" rodando o pacote sem banco, porque o job fica verde anunciando
cobertura que não existe.

---

## Os passos humanos deste sprint

1. 📱 **Escanear o QR com um celular real** (`AC-3.2.3:manual`) e confirmar que
   abre a rota certa. jsdom não escaneia QR, e o gate de a11y do sprint 2 já
   registrou que evento de tecla nativo nem chega à página neste ambiente.
2. 🕵️ **Abrir a rota em janela anônima** (`AC-3.3.3:manual`) — a prova de que o
   farmacêutico realmente entra sem conta. O `curl` sem cookie (`AC-3.3.2`) é
   automatizável e não substitui isto.
3. 🙋 **O modelo de documento do Rodrigo Sodré (e-Sec)**, se tiver chegado. Se
   não: use o texto de rodapé da regra **R10** do kit e **valide depois** — a
   SPEC autoriza. ⚠️ Ajustar layout é barato; ter acervo **assinado** com layout
   errado não é, e é por isso que este sprint vem ANTES do 4.

---

## O que este sprint NÃO faz

Sem assinatura orquestrada (é o sprint 4), sem idempotência, sem `SignatureAttempt`,
sem teto por plano (sprint 5).

⚠️ E **não conserte o `assinarPdf`** de `apps/web/lib/signature.ts`. Ele encadeia
os três passos **sem idempotência** e está declarado como dívida da feature
**4.1/4.2** — há um caso que **documenta** o defeito (retentar cobra de novo) e
que **tem de ficar vermelho** quando a 4.1 entrar. Consertar aqui, sem a tabela
`SignatureAttempt`, é meio conserto.
