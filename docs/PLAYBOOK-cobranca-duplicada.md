# Playbook — "fui cobrado duas vezes"

Para quem responde o chamado, **que pode não ser o dono**. Sprint 15 da
`SPEC-ADMIN-OPERACAO`.

O sprint 14 existe para você não precisar abrir o Stripe. Este roteiro é o que
fazer com o que a tela te mostra.

---

## Em uma frase

> Na maioria das vezes **não houve duas cobranças**: houve uma tentativa recusada
> e uma aprovada, e o cliente está vendo a autorização da recusada no extrato.
> O painel sabe distinguir as duas coisas. Confira antes de responder, sempre.

---

## 1. Conferir (2 minutos, sem abrir o Stripe)

1. No chamado, clique em **Abrir o cliente**.
2. Se houver duplicata de verdade, um aviso vermelho aparece **no topo da
   ficha**, antes das abas. Ele já traz o caminho.
3. Abra a aba **Histórico** → bloco **Histórico de cobrança**.
4. Leia a **frase de resumo** de cada fatura. É ela que decide, não a contagem
   de linhas:

| A frase diz | O que aconteceu | Você responde |
|---|---|---|
| *"Houve UMA cobrança e N tentativas no cartão…"* | **Não é duplicata.** Uma ou mais tentativas foram recusadas e uma foi aprovada. A autorização das recusadas cai sozinha do extrato. | Resposta A |
| *"⚠️ Esta fatura foi paga N vezes…"* | **É duplicata.** O cartão foi debitado mais de uma vez pelo mesmo período. | Resposta B + escala |
| *"N tentativas recusadas, e NENHUM valor foi debitado"* | **Nada foi cobrado.** O que ele vê é autorização pendente. | Resposta A |
| *"Houve UMA cobrança, aprovada na primeira tentativa"* | Cobrança única e limpa. | Resposta C |
| *"Só há estorno registrado aqui…"* | A cobrança original é anterior ao início deste registro. | Escala |

> ⚠️ **A armadilha número um.** Duas linhas na tela **não** são duas cobranças.
> Recusa também vira linha, de propósito — é ela que explica a autorização que o
> cliente está vendo. Conte pela frase, nunca pelas linhas.

### A segunda armadilha: o começo do registro

No topo do bloco há uma ressalva dizendo **desde quando esta base registra
cobrança**. Cobrança anterior a essa data **não está aqui**.

- Se a reclamação é sobre um mês **anterior** a essa data: o painel não tem a
  resposta. **Escale.** Ausência na tela não é prova de que não houve cobrança.
- Se a ressalva diz que não foi possível determinar a data: mesma coisa. Escale.

---

## 2. Responder

Sempre **depois** de conferir. Nunca prometa devolução antes do veredito — uma
promessa desfeita custa mais que a demora de duas horas.

### Resposta A — não é duplicata (tentativa recusada + aprovada)

> Conferimos aqui e houve **uma única cobrança** no período. O que aparece a mais
> no seu extrato é a *autorização* de uma tentativa que o banco recusou — o valor
> não foi debitado, e essa autorização é liberada pelo próprio banco em alguns
> dias úteis, sem precisar de nada da nossa parte.
>
> Se em [prazo] ela ainda estiver lá, me avise que eu verifico de novo.

Preencha `[prazo]` com **7 dias úteis**. É o prazo que os emissores brasileiros
costumam praticar; não prometa menos.

### Resposta B — é duplicata

> Você tem razão: identificamos **duas cobranças** para o mesmo período e vamos
> devolver a duplicada. A devolução é feita pela operadora do cartão e costuma
> aparecer na fatura em até 10 dias úteis, dependendo do banco.
>
> Assim que eu processar aqui, te aviso por este mesmo chamado.

⚠️ Não escreva "já processei" antes de a devolução existir. Ver a seção 4.

### Resposta C — cobrança única e correta

> Conferimos e houve **uma única cobrança** de R$ [valor] referente ao período de
> [início] a [fim]. Se o valor no seu extrato for diferente desse, me manda o
> print que eu verifico.

O valor e o período estão na linha da fatura, no mesmo bloco.

---

## 3. Quem faz o quê

O painel **não tem papéis**: quem entra vê tudo. A separação abaixo é
convenção de operação, não trava de software — e é justamente por isso que ela
precisa estar escrita.

| Ação | Suporte | Dono |
|---|---|---|
| Abrir a ficha e ler o histórico | ✅ | ✅ |
| Responder A ou C | ✅ | ✅ |
| Responder B (prometer devolução) | ✅ **só depois de alinhar com o dono** | ✅ |
| **Executar o estorno** | ❌ **não é possível pelo painel** | ✅ no Stripe |
| Suspender / reativar clínica | ❌ | ✅ |
| Lançar ou estornar no livro-caixa | ❌ | ✅ |

> ⚠️ **O painel não estorna, e isso é decisão, não pendência.** Devolver dinheiro
> é irreversível e mora onde o dinheiro está. O que o painel faz é decidir *se* é
> devido — que é a parte demorada e a que o suporte consegue fazer sozinho.

---

## 4. Estornar (só o dono)

1. Conferir o veredito na ficha do cliente — **a mesma tela**, não o Stripe.
2. No Stripe, achar a fatura pelo `in_...` que o bloco mostra (é o identificador
   em fonte monoespaçada, no topo de cada grupo) e emitir o refund.
3. Voltar à ficha do cliente e **conferir que a linha de estorno apareceu**.

O passo 3 não é zelo: é o que fecha o laço. O estorno chega ao painel pelo
webhook `charge.refunded`, e se ele não aparecer em alguns minutos:

- **o dinheiro foi devolvido assim mesmo** — o Stripe é a fonte da verdade;
- o que falhou é a nossa escuta, e o painel vai continuar dizendo "duplicada"
  para essa fatura;
- **não estorne de novo.** Devolver duas vezes é um erro mais caro que o
  primeiro. Registre e avise quem cuida do webhook.

> ⚠️ **Pendência de go-live.** O `charge.refunded` está implementado e testado,
> mas o endpoint em produção precisa estar inscrito nesse evento no dashboard do
> Stripe. Enquanto não estiver, o passo 3 **vai falhar sempre** — e a falha não
> significa refund perdido. Ver o documento de pendências de go-live.

---

## 5. Quando escalar (sem tentar resolver)

Escale para o dono, com o link da ficha do cliente, quando:

- a reclamação é de **período anterior** ao início do registro;
- o veredito é **duplicata** (resposta B);
- o valor que o cliente relata **não bate** com o da linha;
- o cliente diz ter **prova de débito** que o painel não mostra;
- há **estorno registrado** e o cliente diz não ter recebido — isso é conversa
  com a operadora, não com a gente;
- a ficha **não carrega** e a mensagem sugere problema de permissão da chave do
  Stripe (o painel nomeia a permissão que falta — copie a frase inteira).

---

## O que este roteiro NÃO cobre

- **Cobrança contestada no banco (chargeback).** É outro fluxo, com prazo do
  emissor e disputa no Stripe. Sempre do dono.
- **Cancelamento e reembolso proporcional.** É conversa comercial, não erro de
  cobrança.
- **Reclamação de valor do plano** (achou caro, esperava outro preço). Não passa
  por aqui.

---

## Manutenção

Este arquivo envelhece pelo texto da tela: as frases de veredito da seção 1 são
citações de `resumoDoGrupo`, em
`apps/admin/app/(admin)/clientes/[tenantId]/_components/cobrancas.tsx`.

Se elas mudarem lá e não mudarem aqui, a tabela passa a mandar procurar uma frase
que não existe — que é exatamente como um playbook morre sem ninguém notar. A
trava contra isso é `apps/admin/test/playbook-cobranca.test.ts`, que compara as
frases deste arquivo com as que o código produz e **reprova** quando divergem.
