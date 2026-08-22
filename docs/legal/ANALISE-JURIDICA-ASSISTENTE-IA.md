# Análise jurídica — o assistente conversacional (Zyma IA)

> Escrito em 22/08/2026, ao fim do sprint 4 da `SPEC-ASSISTENTE-IA`.
> **Destinatário: análise jurídica (Dudu).** Este documento existe para ser
> enviado — ele descreve o tratamento de dado que já está implementado e faz as
> perguntas que só um parecer responde.
>
> ⚠️ **A engenharia não decide isto.** O que está aqui é a descrição fiel do que
> o software faz; o enquadramento é de quem for habilitado.
>
> Origem: `P13` da `SPEC-ASSISTENTE-IA`. ⛔ **Bloqueia o go-live do assistente**,
> não o fechamento do sprint.

---

## 1. O que o assistente é, em uma frase

Um painel de conversa dentro do sistema, onde a pessoa da clínica (recepção,
profissional de saúde ou gestão) pergunta em português sobre a **operação da
própria clínica** — agenda, pacientes, financeiro, plano — e uma IA responde
consultando o banco de dados da clínica.

## 2. O dado que sai da clínica, exatamente

A resposta da IA é gerada por um **provedor de LLM de terceiro** (hoje Google
Gemini na frente e Anthropic como queda). Para gerar a resposta, o provedor
recebe:

| o que vai | exemplo |
|---|---|
| A pergunta que a pessoa digitou, **inteira** | *"como está a agenda da Maria amanhã?"* |
| **Primeiro nome** de paciente, quando a resposta o exige | `Maria` |
| Identificador interno do paciente (UUID) | `a1b2c3d4-…` |
| Horário, status e tipo de consulta | `22/08/2026 09:00`, `AGENDADO`, `ROTINA` |
| Números do financeiro da clínica | receita, despesa, saldo, contas a vencer |
| Nome da clínica e cargo de quem pergunta | `Clínica X`, `Gestão` |

### O que NUNCA vai, e está provado em teste

- ⛔ **Conteúdo clínico**: transcrição de consulta, prontuário, texto de
  documento, extração estruturada. Há lista negra verificada em tempo de
  execução e uma trava de build que reprova quem tentar ler conteúdo fora do
  módulo autorizado.
- ⛔ **Telefone, CPF e data de nascimento** — nenhuma ferramenta os devolve.
- ⛔ **Sobrenome** — desde 22/08/2026 (decisão D132) **todas** as ferramentas
  devolvem só o primeiro nome.

## 3. As medidas de minimização já implementadas

1. **Só o primeiro nome** (D132), em todas as ferramentas, inclusive busca e
   ficha. A capacidade de distinguir homônimos foi preservada pelo identificador
   interno, que não é dado pessoal legível.
2. **A conversa é efêmera**: mensagens são apagadas após **30 dias** (D115), por
   rotina automática.
3. **O corpo da conversa não vai para monitoramento** — nem log, nem Sentry.
   Verificado por teste que inspeciona o que *seria* enviado.
4. **Nada é escrito pela IA**: no sprint 4 nenhuma ferramenta de escrita existe.
   O assistente só lê.

⚠️ **A minimização muda o VOLUME, não a NATUREZA do dado.** Saber que *"Maria
tem consulta amanhã"* já revela relação de uma pessoa com serviço de saúde.

## 4. As perguntas que precisam de parecer

### 4.1 Contrato com o provedor de IA

O contrato vigente com o provedor cobre este tratamento? Especificamente:

- [ ] Há **DPA** (acordo de tratamento de dados) assinado?
- [ ] O contrato garante **retenção zero** — o provedor não guarda o conteúdo
      enviado?
- [ ] O contrato proíbe **uso para treinamento** de modelo?
- [ ] Há **transferência internacional** de dados? Se sim, qual a salvaguarda
      (cláusulas-padrão, adequação)?

### 4.2 Base legal e aviso ao titular

- [ ] Qual **base legal** cobre a conversa do assistente? A execução do contrato
      com a clínica, o legítimo interesse, ou é preciso consentimento próprio?
- [x] **O titular SERÁ avisado** — decisão do dono em 22/08/2026. Falta definir
      **onde e com que texto**.
- [ ] O aviso entra na **política de privacidade** (`docs/legal/`), no termo de
      consentimento existente, ou nos dois?

⚠️ **Precedente do próprio produto**: o banco já tem consentimento **por
finalidade** (`ConsentScope`), com versão de termo e revogação, usado hoje para
`GRAVACAO` de consulta e `CONTATO_WHATSAPP`. **O formato de resposta já existe
no produto** — o que falta é a decisão sobre qual finalidade cobre a conversa do
assistente.

☠️ E há um argumento contra reaproveitar o consentimento da gravação: ele cobre
*aquela* finalidade (estruturar o prontuário daquele atendimento), e a conversa
do assistente é uma **segunda ida ao provedor com outro propósito** — inclusive
para responder pergunta de outra pessoa que não o titular.

### 4.3 Agravante

Dado pessoal em **contexto de saúde**. Se o enquadramento for de dado sensível
(LGPD art. 11), o rol de bases legais é mais estreito que o do art. 7º.

---

## 5. O que já foi decidido, e por quem

| decisão | quem | quando |
|---|---|---|
| O titular **será avisado** | dono | 22/08/2026 |
| Primeiro nome em todas as ferramentas (D132) | dono | 21/08/2026 |
| Conteúdo clínico nunca sai (D103) | dono | sprint 3 |
| Conversa apagada em 30 dias (D115) | dono | sprint 4 |
| ⛔ **Não** tokenizar o nome | dono | 21/08/2026 |

☠️ **Por que não tokenizar**, para o parecer não repropor: um mapa reversível
`PACIENTE_7 ↔ Maria` é **pseudonimização**, que a LGPD trata como medida de
segurança (art. 13 §4) e **não** como saída do escopo — anonimizado (art. 12) é
o que não se reverte, e um token que a resposta precisa desfazer é reversível
por construção. Além disso o nome entra pela porta da frente de qualquer jeito:
a pergunta que a pessoa digita vai inteira ao provedor.

---

## 6. Onde isto está registrado no código

| assunto | arquivo |
|---|---|
| A pergunta aberta, inteira | `docs/specs/SPEC-ASSISTENTE-IA.json` → `P13` |
| O que cada ferramenta devolve | `apps/web/lib/assistant/data.ts` |
| A minimização de nome | `primeiroNome()`, no mesmo arquivo |
| A purga de 30 dias | `packages/db/src/purge-assistant.ts` |
| O que não vai para log/Sentry | `apps/web/test/assistant-sentry-scrub.test.ts` |
| Política e termos vigentes | `docs/legal/politica-privacidade-termos-v1.0.md` |
