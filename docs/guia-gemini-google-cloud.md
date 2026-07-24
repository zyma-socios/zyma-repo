# Guia — Gemini API, Google Cloud e os US$ 300

> Levantado em 21/07/2026. Google muda console e regra de billing com frequência: confirme os números no seu próprio painel antes de decidir.

---

## Primeiro, a notícia ruim

**Os US$ 300 do trial do Google Cloud não cobrem a Gemini API pelo caminho do AI Studio.** Desde março de 2026 o uso da Gemini API está explicitamente excluído do Free Trial. Se você criar a chave no AI Studio e apontar o adapter para ela, o consumo é cobrado no cartão, com os créditos intactos ao lado sem poder ser usados.

Para gastar os US$ 300 em Gemini você precisa passar pelo **Vertex AI**, que é outro produto: outra URL, outra autenticação, outro esquema de cota. Não é a mesma API com um botão diferente.

Exceção: se sua conta recebeu os créditos **antes** da regra mudar, eles ainda valem para Gemini API e AI Studio até expirarem (90 dias). Confira a data de concessão no painel de billing — vale a pena checar antes de qualquer decisão.

---

## Os dois caminhos

| | AI Studio (`generativelanguage.googleapis.com`) | Vertex AI (`aiplatform.googleapis.com`) |
|---|---|---|
| Autenticação | Chave de API | Conta de serviço / ADC (token OAuth) |
| Créditos de US$ 300 | **Não** | **Sim** |
| Free tier | Sim, com limite de taxa | Não, mas os créditos cobrem |
| Nome do modelo | `gemini-2.5-flash` | caminho completo com projeto e região |
| Compatível com o adapter atual | **Sim** | **Não** — exige adapter novo |

O `GeminiLLMAdapter` do repo (`packages/core/src/adapters/gemini-llm.ts`) fala REST puro com o endpoint do AI Studio e lê chaves de `GEMINI_API_KEYS` em CSV, com round-robin. É o caminho de cima.

**Então a escolha é honesta assim:** usar os US$ 300 custa um adapter novo. Ficar no AI Studio custa dinheiro real desde o primeiro token pago (ou viver dentro do free tier, que tem limite de taxa e não serve para produção).

---

## Uma coisa que vale para os dois caminhos: chaves vinculadas a conta de serviço

É o aviso que apareceu na sua tela. O Google está aposentando chave de API solta: as novas são **auth keys**, vinculadas a uma conta de serviço, e a requisição roda com a identidade dela. As chaves antigas, sem vínculo, param de funcionar antes de setembro de 2026.

Ou seja: mesmo ficando no AI Studio, a chave nova já nasce vinculada. Não é obstáculo, só um passo a mais — e é bom, porque dá para restringir de verdade.

---

## Caminho A — AI Studio (mais simples, sem os créditos)

1. Google Cloud Console → selecione o projeto `zyma`.
2. **APIs e serviços → Biblioteca** → ative **Generative Language API** (você já fez, aparece como ativada no seu print).
3. **IAM e administrador → Contas de serviço → Criar conta de serviço.**
   - Nome: algo como `zyma-gemini`.
   - **Não conceda papel nenhum de projeto.** Para Gemini via chave, a conta serve como identidade, não precisa de permissão ampla. Menor privilégio.
4. **APIs e serviços → Credenciais → Criar credenciais → Chave de API.**
   - Em "Restrições da API", selecione **apenas** Gemini API.
   - Marque a vinculação e selecione a conta de serviço criada.
5. **Restrinja a chave.** Ela vai viver no servidor (Vercel), então restrição por IP é frágil com IP dinâmico. A restrição por API já é a defesa principal; combine com rotação periódica.
6. Copie a chave para `GEMINI_API_KEYS` no `.env.local` — **em linha própria, sem comentário na mesma linha** (o parser do `stripe-setup.mjs` já mordeu você nisso).
7. `LLM_ADAPTER=gemini` para forçar o adapter, senão o `buildLLM()` prefere Anthropic quando há key.

O adapter aceita várias chaves separadas por vírgula e faz round-robin — útil para distribuir limite de taxa entre projetos.

---

## Caminho B — Vertex AI (usa os créditos, exige código)

1. Ative o **billing** no projeto e confirme no painel que os US$ 300 aparecem como crédito disponível.
2. **APIs e serviços → Biblioteca** → ative **Vertex AI API**.
3. **IAM → Contas de serviço → Criar**, com o papel **Usuário da Vertex AI** (`roles/aiplatform.user`). Nada além disso.
4. Gere uma chave JSON da conta de serviço — ou, melhor em produção, use Workload Identity para não ter arquivo de credencial circulando.
5. No código: criar um `VertexLLMAdapter` novo implementando o mesmo `LLMPort`. O que muda em relação ao existente:
   - endpoint regional (`{região}-aiplatform.googleapis.com`), com a região escolhida — vale checar se há região que ajude no argumento de transferência internacional do jurídico
   - token OAuth de conta de serviço em vez de chave na query
   - modelo referenciado por caminho completo com projeto e região
   - o `responseSchema` que o adapter atual usa tem equivalente, então a saída estruturada continua funcionando
6. Registrar em `buildLLM()` (`apps/web/lib/scribe-services.ts`) como novo valor de `LLM_ADAPTER`.

Estimativa honesta: é meio dia de trabalho, não uma tarde. E é código que precisa de teste, porque é o caminho que processa PHI.

---

## O que eu faria

Comece pelo **Caminho A** para destravar o scribe e medir qualidade em português clínico com transcrição real. É o que importa decidir primeiro — se o Gemini serve para o seu caso — e o free tier aguenta essa validação.

Só depois, com a decisão de fornecedor tomada, avalie o Caminho B. Se o volume for baixo no começo (poucas clínicas em soft launch), o custo do AI Studio pode ser menor que meio dia de engenharia, e aí os US$ 300 simplesmente não valem o desvio.

E não decida por preço sozinho. Para a Zyma pesam mais: qualidade em português clínico, e **onde o dado trafega** — a validação jurídica (`docs/overnight/03-validacao-juridica.md`, lacuna 3) trata transferência internacional a subprocessadores de IA como sistemática, e o fornecedor entra na lista de categorias e nas salvaguardas contratuais que o Dudu vai escrever. Escolher provedor antes de o texto legal fechar é criar retrabalho para ele.

---

## Antes de plugar qualquer chave

- `LLM_ADAPTER` e `GEMINI_API_KEYS` **não estavam** no `.env.example` (achado do Épico 13; confirme se entrou).
- O gate de franquia de IA (`getAiQuota`) já existe e é transacional — plugar a key liga o consumo real, e o contador passa a valer dinheiro.
- Sem key, o `PlaceholderLLMAdapter` gera rascunho falso e se autodenuncia no texto. Confirme que ninguém confundiu saída de placeholder com saída real durante os testes.
- O FAB do assistente **não usa** nada disso — continua sendo maquete atrás de flag. Plugar a key liga o **scribe**, não o assistente.

---

## Fontes

- [Using Gemini API keys — Google AI for Developers](https://ai.google.dev/gemini-api/docs/api-key)
- [Billing — Gemini API](https://ai.google.dev/gemini-api/docs/billing)
- [Free Google Cloud features and trial offer](https://docs.cloud.google.com/free/docs/free-cloud-features)
- [Manage API keys — Google Cloud](https://docs.cloud.google.com/docs/authentication/api-keys)
