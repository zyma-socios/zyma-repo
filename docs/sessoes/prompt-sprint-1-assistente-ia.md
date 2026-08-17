# Prompt — Sprint 1 da `SPEC-ASSISTENTE-IA`

> Gerado pelo Passo 7 da `criar-specs` em 17/08/2026, a partir do JSON.
> Cita arquivo e IDs; não cola o conteúdo da SPEC — quem executa lê a fonte
> canônica.

---

Sprint 1 — **A porta, os adapters e o interruptor** · projeto **Zyma —
assistente de IA do `apps/web`**

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer
   código. Modo desta sessão: **moderado** · Tipo: **SaaS/produto próprio** ·
   Workflow: **W2 feature**.

2. Leia da SPEC (`docs/specs/SPEC-ASSISTENTE-IA.json`): o **sprint 1
   completo**, além de `catalogo_de_ferramentas`, `file_structure`,
   `invariantes_que_nao_podem_quebrar` e as decisões **D100** (é um terceiro
   port), **D105** (as 7 de escrita), **D107** (prefixo congelado), **D109**
   (resultado é dado, nunca instrução), **D113** (kill-switch e teto com
   precedência), **D114** + **D128** (a ordem de preferência) e **D129**
   (DeepSeek fora).
   A tabela `decisoes_pendentes_do_dono` está **vazia de propósito** — as cinco
   perguntas foram respondidas em 16/08 e o mapa está em
   `decisoes_do_dono_ja_resolvidas`. Nada em aberto bloqueia este sprint.

3. Implemente como agente **`ai-developer`**, respeitando `file_structure`,
   `api_spec` e `data_models` da SPEC. Este sprint **não tem UI e não toca o
   banco** — se você se pegar escrevendo `.tsx` ou migration, parou de seguir
   a SPEC.

4. Todo teste que prova um acceptance criterion carrega a tag dele no título:
   `@spec:AC-1.<feature>.<n>`. Os 3 features do sprint têm **16 criteria
   taggeados** no JSON. ⚠️ Esta SPEC é a **primeira do projeto a usar a
   convenção** — nenhum teste do repo a tem hoje, e o `AGENTS.md` pede
   explicitamente para **não** taggear as SPECs antigas em mutirão.

5. Válvula de escape: estourou mais de 5 passos além do previsto, ou apareceu
   dependência que a SPEC não menciona → **PARE**, registre (`P*` na SPEC, ou
   re-spec da feature com o dono), só então siga. Improvisar em silêncio é o
   erro.

6. Evidência antes de afirmar:

   | Alegação | Evidência exigida |
   |---|---|
   | "teste passa" | saída fresca do runner com "0 failures" |
   | "bug corrigido" | sintoma reproduzido ANTES + mesmo passo passando DEPOIS |
   | "pronto" | comando de verificação rodado AGORA, com exit code |

   ⚠️ E o que esta base já ensinou três vezes: **número medido enquanto outro
   agente edita a árvore não é número** (árvore estável por `md5` antes de
   medir), e **"limpo" sem dizer EM QUÊ é afirmação de escopo** — todo número
   de trava sai com o escopo colado nele. `pnpm lint` vindo do cache não é
   medição; use `--force`.

7. **Entregável**: `buildAssistant()` devolve um adapter utilizável em
   qualquer máquina; com `ASSISTANT_ADAPTER=stub` uma conversa de 3 turnos com
   1 chamada de ferramenta roda end-to-end **em teste, sem rede**.

8. Antes de marcar `review`, rode os gates deste sprint e escreva o relatório
   de cada um em `docs/gates/1-<gate>.md` (o `:` vira `-`):

   - `testar-sistema:features` → `docs/gates/1-testar-sistema-features.md`
   - `testar-sistema:falhas` → `docs/gates/1-testar-sistema-falhas.md`

   `gates_razao` do JSON: *integração (provedor externo) injeta
   `testar-sistema:falhas`. Sem UI e sem dado pessoal ainda — segurança entra
   no sprint 4.*

9. Feche com o agente **`evaluator`** (acceptance criteria com evidência) e com
   `boas-praticas-git-codigo` (branch `feat/assistente-ia-s1-porta-e-adapters`,
   commit convencional, PR pelo template). Base é `dev`.

Gate vermelho → `corrigir-bugs`, e o sprint volta a `in_progress`. Não marque
`done` com gate pendente.

---

## O que este sprint NÃO faz

Sem UI, sem banco, sem gastar um centavo. O chat de verdade é o sprint 4; a
medição de custo é o sprint 2; o modelo pago é o sprint 8, e é o único que
precisa de crédito.

## A armadilha específica deste sprint

O `resolveAssistantChoice` é uma função pura de **cinco linhas** — e é onde
mora a regressão do **B7**. Dois criteria existem só para travá-la:

- teto global cruzado **não consulta a ordem** e **não instancia adapter**
  (spy prova);
- **nenhum** valor de env produz `deepseek` (D129).

O segundo parece paranoia até você lembrar que `deepseek-intent.ts` existe no
repo e está a um import de distância.
