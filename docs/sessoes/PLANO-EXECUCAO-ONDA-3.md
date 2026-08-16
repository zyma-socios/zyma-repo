# Plano de execução — Onda 3 (pós-reunião de 23/07)

> Consolidado das suas anotações + a ata da reunião. Objetivo desta onda: **implementar tudo** e só então liberar o link para o JV e o Dudu testarem (pagamento, consulta, troca de plano) → feedback → validação real.
>
> **Decisão do Fabio (23/07): testar só depois de consertar tudo.** Não haverá beta parcial — o link sai com a Onda 3 completa. O custo é feedback mais tarde; o ganho é o testador ver o produto real, não um meio-do-caminho. As ondas abaixo continuam valendo como **ordem de construção**, não como marcos de release.
> Convenção: **[Código]** épico para o Claude Code · **[Fabio]** operacional · **[Dudu]/[JV]** terceiros · **[Decisão]** precisa de você antes de codar.

---

## 1. Três decisões que têm consequência — resolva antes de codar o que depende delas

### 1.1 DeepSeek no lugar do Claude — cuidado com a jurisdição [Decisão + Dudu]

Custo e desempenho justificam, e o adapter é simples (a API do DeepSeek é compatível com OpenAI). **Mas há um risco que não existia com Claude nem Gemini:** DeepSeek processa o dado sob **jurisdição chinesa**. Isso é uma transferência internacional de **dado de saúde** materialmente mais difícil de sustentar sob a LGPD (art. 33) do que EUA — os provedores americanos oferecem DPA e cláusulas contratuais padrão consolidadas; o mesmo com a China é uma incógnita.

Antes de trocar, confirme três coisas:
- O DeepSeek oferece **DPA** (acordo de operador) assinável sob lei brasileira?
- Há opção de **residência de dado** ou de rodar o modelo fora da China (via provedor de infra que hospeda o modelo)?
- O **Dudu precisa avaliar a transferência para a China especificamente** — não é a mesma cláusula do EUA.

Se a resposta a DPA/residência for não, vale reconsiderar: o barato pode sair caro num app médico se a base legal da transferência não se sustentar. Registre a decisão com o motivo.

### 1.2 Como "bloquear controlados" — a resposta é não construir, não gatear [decidido: fast-follow]

Você perguntou como bloquear controlados. A resposta é mais simples do que parece, porque o sistema **não emite receita controlada hoje**: o `DocumentKind` é `RECEITA | ATESTADO | PEDIDO_EXAME`, e `RECEITA` é uma receita comum, texto livre. Receita controlada é outro artefato regulatório (Notificação de Receita A/B/B2, com registro no SNCR) que **não existe no código**.

Ou seja: não há uma feature de "controlado" para gatear — há uma feature que não construímos. O "bloqueio" é escopo + rótulo, não trava técnica:

- **Rotular a receita** como comum, no documento e na tela: "Receita de medicamento comum. Medicamentos de controle especial exigem receituário próprio, não emitido pela Zyma."
- **Deixar nos termos** que a ferramenta não serve para controlado (é o disclaimer que virou pergunta 3 do advogado).
- O único risco residual é o médico **digitar** um controlado numa receita comum — isso é uso indevido que o texto livre não impede; o que nos protege é o disclaimer, e é por isso que ele é item jurídico.

Quando quiser de fato atender controlado, aí sim vira o épico do SNCR (integração externa pesada: API DATASUS/Anvisa, homologação). **Fica como fast-follow** — não segura o lançamento. A decisão de escopo, então, é: **lançamos com receita comum + disclaimer; SNCR depois.**

### 1.3 Preços novos [Fabio → Código]

Você vai recalcular com custo de infra (~R$300/mês) + margem (~70%), com terminação psicológica (7/9). **Traga os números**; a mudança em si é pequena — o Épico 21 já transformou plano em catálogo, então é atualizar os valores em `PLANS` e recriar os prices no Stripe (`stripe-setup.mjs`). Não codo isto sem os números fechados.

---

## 2. As ondas de trabalho, em ordem

### Onda 3A — Destravar o beta interno (rápido, alto valor visível)

O beta com JV e Dudu não precisa da reestrutura clínica pronta — precisa de pagamento, onboarding e finanças testáveis e apresentáveis. Faça isto primeiro para o link sair logo.

| # | Épico [tipo] | O que é |
|---|---|---|
| 28 | Financeiro — visualização [Código] | Gráfico no topo, barras mais grossas, menos cara de planilha, **formas de visualização** (alternar receita/despesa/fluxo), **filtro por categoria**, **categorias de despesa detalhadas** (medicamento, equipamento), **ponto de equilíbrio menos aparente** (foco no fluxo de caixa — pedido do Victor). Inclui o **fundo do tooltip ilegível** (correção rápida do `InfoHint`). |
| 33 | Preços [Código, gated 1.3] | Atualizar `PLANS` + `stripe-setup.mjs` com os valores novos. |
| — | Domínio [feito no código] | Domínio é `zymaclinic.com.br`. **Já propaguei** as referências de `zymamed.com.br` no código (`.env.example`, `legal.ts`, `app-url.ts`, `layout.tsx` do site) — a marca segue "Zyma", só o endereço mudou. Falta você **comprar** o domínio e configurar o Cloudflare Email Routing (`privacidade@` e `contato@zymaclinic.com.br` → uma inbox). |
| — | Stripe live [Fabio] | Teste ponta a ponta + downgrade real (roteiro pronto). Pré-requisito para o teste de pagamento. |

### Onda 3B — A reestrutura clínica (o maior bloco)

É o coração da onda e onde o feedback do beta entra. Sequência importa: um depende do outro.

| # | Épico [tipo] | O que é | Depende de |
|---|---|---|---|
| 29 | **Encontros** [Código] | Renomear "Consultas" → "Encontros". Tipos: **Consulta, Procedimento, Exame, Personalizado**, cada um com campos próprios e modelo de documento (Exame → resultados; Procedimento → próximos passos + atestado; Personalizado → médico escolhe o documento). Remover a aba **"alta"**. | — |
| 30 | **Prontuário** [Código] | **Anamnese dirigida** (perguntas padrão + modelo do próprio médico). **Imutável após 30 min, com correção por adendo assinado** (decidido — não trancar o campo e esquecer; ver 4.1). Revisar **cancelamento de encontro** com prontuário preenchido e não preenchido (casos de borda). | 29 |
| 31 | **Procedimentos + Estoque** [Código] | **Aba de procedimentos no paciente** (localizar e acompanhar). **Estoque integrado ao financeiro**: registrar procedimento dá **baixa automática** no insumo. | 29, 30 |

### Onda 3C — Integrações (paralelas, relógio externo)

Não bloqueiam o beta. Começam já porque a espera é longa.

- **WhatsApp** [JV + Código]: mergear as branches do JV **como migration** (elas mudam o schema por SQL cru — reintroduziria o drift que o Épico 15 matou). Número + conta Meta + templates (lembrete, remarcar, pós-consulta) → aprovação da Meta leva dias.
- **ICP/BRy** [JV + Fabio]: cotar com a BRy, ligar a assinatura em nuvem ao "aprovar e assinar". Fast-follow.
- **SNCR** [Dudu + Código, condicional]: só entra se a decisão 1.2 for (b), ou como fast-follow se (a).

---

## 3. Onde entra o Admin

Você disse que começa o Admin na próxima sessão de Cowork. Ele é **workstream próprio e paralelo** à Onda 3B — lê dados que já existem, não depende da reestrutura clínica.

O terreno já está preparado: o Épico 21 deixou o catálogo de entitlements com sobrescrita por tenant (para você conceder exceção a um cliente), e o `UsageCounter` é extensível por `kind` (para contar minutos de ASR, tokens de LLM). O que o Admin precisa e ainda não existe está no relatório do Épico 21b.

Escopo do Admin, pela reunião: **todos os clientes, controle financeiro, custo de API por cliente.** Quando abrirmos a sessão, a primeira coisa é definir se o custo de API é medido de verdade (exige o registro de consumo que a observabilidade do Épico 24 traria) ou estimado — isso decide o tamanho do épico.

**Recomendação de sequência:** Admin e Onda 3B correm em paralelo, em branches separadas. São as duas frentes grandes; não deixe uma esperar a outra, mas mergeie sequencialmente para não colidir (o próprio grupo levantou o risco de conflito de código na reunião).

---

## 4. Riscos e pontos que vão precisar de decisão no meio do caminho

**4.1 "Imutável após 30 min" = correção por adendo (decidido).** Depois de 30 min o prontuário não aceita mais edição direta; correção vira **adendo assinado**, preservando o original — que é o que o CFM prevê (retificação, não apagamento). O épico 30 implementa assim. Interage com a assinatura ICP e com a exportação já feita, então o adendo também precisa entrar no export. Confirme com o advogado só o **prazo/regra** da retificação (item 5 da lista jurídica), mas o desenho está fechado.

**4.2 Estoque é maior do que parece.** Baixa automática no procedimento exige modelar insumo, saldo, movimento, e ligar cada tipo de procedimento aos insumos que consome. O próprio grupo hesitou na reunião. Sugiro fatiar: primeiro um cadastro de insumo com baixa manual, depois a baixa automática amarrada ao procedimento. Não tente tudo num épico.

**4.3 Compartilhamento seguro de documento** já existe no código (link com token), mas a reunião pediu **verificar as normas legais** de expor dado sensível. Item para o Dudu, não código.

**4.4 Troca de provedor de IA no meio de tudo.** Se a decisão 1.1 for DeepSeek, o adapter é rápido, mas o gate de franquia, o custo por cliente (Admin) e a cláusula legal dependem do provedor. Feche 1.1 antes de o Admin medir custo de API.

---

## 5. Pendências que não são suas [terceiros]

- **Dudu:** validação jurídica (prazo de 1 semana) · especialista em direito médico para controlados · confirmar termo de transcrição · verificar normas de compartilhamento · cobrar a lista de espera.
- **JV:** número + conta Meta + templates · BRy/ICP · integração do WhatsApp (com você, como migration).
- **Grupo:** reunião presencial em agosto/setembro para fechar estratégia e modelo de negócio.

---

## 6. Ordem que eu seguiria

Como você decidiu testar só com tudo pronto, a ordem é de **construção**, e o link sai no fim.

1. **Esta semana:** Onda 3A (financeiro + preços). Em paralelo (seu, fora do código): comprar o domínio + Cloudflare, Stripe live, e disparar os relógios externos — mensagem do advogado (já pronta), Meta (número/conta) e BRy. A decisão do DeepSeek fica **pendente do advogado** antes de eu trocar o adapter.
2. **Próxima sessão de Cowork:** começa o Admin comigo, enquanto o Claude Code roda a Onda 3B (Encontros → Prontuário → Procedimentos/Estoque).
3. **Quando a 3B e o Admin fecharem:** aí sim o link para JV e Dudu testarem tudo.
4. **Fast-follow, sem segurar o lançamento:** ICP e SNCR (quando for atender controlado).
5. **Validação real** depois do teste interno fechado e do retorno do advogado.

Dois riscos a vigiar: não fazer Encontros e Admin na mesma branch (o próprio grupo levantou o medo de conflito — sequencial no merge, paralelo no trabalho); e não trocar para o DeepSeek antes do parecer do advogado sobre a China (é o que pode nos fazer voltar atrás no provedor).

---

Quando quiser, escrevo os prompts dos épicos 28 a 31 para o Claude Code — só diga por qual começar. O 28 é o de retorno mais rápido e o que deixa o beta apresentável.
