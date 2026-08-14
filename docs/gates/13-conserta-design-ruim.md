# Gate `conserta-design-ruim` — Sprint 13 (Capital de giro)

- **Data**: 2026-08-14
- **Skill**: `conserta-design-ruim`
- **Árvore**: branch `dev`, `230ad2f` + as correções deste lote
- **Escopo**: `CapitalDeGiroCard` e `SaldoDialog`
- **Veredito**: 🟡 **APROVA com ressalva declarada** — nenhum achado de
  fidelidade ao design system; **duas medições ficaram fora do alcance** e estão
  nomeadas em vez de presumidas

---

## 0. ⚠️ O limite desta rodada, primeiro

Este gate mede tela. Nenhum agente autentica no painel (2FA obrigatório), e o
`next build` depende de `db:generate`, que falha com `EPERM` enquanto o dev
server do dono segura o engine do Prisma.

**Consequência honesta:** o que segue é auditoria de **código de interface**, não
de pixels. Contraste medido no DOM e transbordo em 375px — as duas coisas que os
gates dos sprints 9 e 12 encontraram por MEDIÇÃO, não por leitura — ficam para a
conferência do dono. Chamar isto de "aprovado" sem a ressalva seria repetir o
erro que o B278 registrou: o achado daquele gate foi uma sobra de **0,1px**, e
nenhuma leitura de código acha isso.

---

## 1. ✅ Fidelidade ao design system

Varredura nos dois arquivos por cor, espaçamento e fonte escritos à mão:

```
#hex · rgb( · [Npx]  →  ZERO ocorrências
```

Classes de cor usadas, todas tokens:

```
text-text · text-text-2 · text-muted · text-danger · border-border · bg-surface
```

⚠️ **E os rótulos nascem no vocabulário certo, sem precisar do B276.** Os três
`<dt>` do card usam `text-overline uppercase text-text-2` — exatamente o que o
`KpiCard` escreve. No sprint 12 essa mesma linha nasceu como `text-overline
text-muted` e virou achado: `text-overline` carrega `letter-spacing: 0.08em`,
que é tracking desenhado para caixa alta, e sem o `uppercase` junto ele saía
aplicado a caixa baixa. **A lição chegou antes do defeito desta vez** — é o tipo
de coisa que só acontece quando o gate anterior deixou o motivo escrito, e não
só o conserto.

---

## 2. ✅ A decisão de layout que este gate existiria para pegar

O card fica **acima da navegação de mês**, e não abaixo.

Não é preferência: é o único bloco da página que **não pertence ao mês
selecionado**. "Quanto tem no banco" é pergunta de hoje, e navegar para julho não
faz o saldo voltar a julho. Colocado depois do seletor, ele seria lido como parte
do recorte — o mesmo erro de leitura que o `daEnv` do sprint 12 existe para
evitar, chegando por outro caminho.

A defesa em profundidade é a **data da observação em toda leitura derivada**:
mesmo que alguém mova o card, "observado em 02/08" impede que ele seja lido como
"do mês na tela".

---

## 3. ✅ Estados completos, e nenhum deles inventado

A régua da skill é que estado vazio, de erro e de carregamento existam de
verdade. Aqui há **três ausências distintas**, e cada uma diz coisa diferente:

| Ausência | O que a tela mostra |
|---|---|
| Sem saldo informado | traço + *"Informe o saldo para calcular."* — nunca `R$ 0,00` |
| Sem mês fechado com custo | traço + *"Nenhum mês fechado com custo lançado — sem divisor não há folga."* |
| Sem saldo, na leitura de folga | traço + *"Precisa do saldo."* |

⚠️ **As duas últimas são o mesmo campo vazio com causas diferentes, e a
distinção é a decisão de design.** "Digite o saldo" e "lance as despesas" são
ações diferentes; uma frase só para as duas mandaria metade das pessoas para o
lugar errado. É a mesma régua que o sprint 12 aplicou nas três ausências do
"Medido" (B220).

E o **saldo velho** não some — ganha selo e alerta e continua exibido. Sumir com
o número seria pior: a pessoa perderia a única referência que tem.

---

## 4. ✅ Densidade, que é onde o dono já reclamou duas vezes

O dono apontou densidade demais no Financeiro em 14/08, e o commit `fe4cca2`
nasceu disso — um link solto ocupando faixa inteira virou botão inline.

O card novo:

- **não** acrescenta item ao menu principal;
- **não** entra na faixa de ações do `PageHeader`, que já bateu no limite de
  largura uma vez (o `<h1>` era desenhado por cima do primeiro botão entre 640 e
  668px — B278);
- carrega **uma** ação, no próprio cabeçalho do card, com `flex-wrap` para o
  botão descer em vez de espremer o título;
- usa `grid gap-4 sm:grid-cols-3` — as três leituras empilham no celular e vão
  para uma linha do `sm` para cima. Mesmo padrão do card de custos do sprint 12.

⚠️ **Onde o risco de transbordo mora, se existir:** o rótulo da terceira leitura
é dinâmico (`Meta de 12 meses`), e é o mais longo dos três. Em 375px ele divide a
linha com nada — cada `<dt>` ocupa a coluna inteira —, então a hipótese é que
não transborde. **É hipótese, não medição**, e é exatamente o tipo de coisa que o
gate do sprint 12 pegou com régua (a navegação de mês sobrava 0,1px no pior nome
possível). Fica nomeado para a conferência do dono.

---

## 5. Achados

| ID | Sev | O quê | Estado |
|---|---|---|---|
| — | — | Nenhum achado de fidelidade, token, estado ou densidade | — |
| B278(b) | 🔵 | `<input type="date">` degrada para texto livre em Firefox e Safari iOS, herdado da mesma causa do `type="month"` do sprint 12 | **aberto** (não é deste sprint; a superfície nova o herda) |

---

## 6. Definition of done

- [x] Tokens conferidos — zero cor, espaçamento ou fonte à mão
- [x] Vocabulário de rótulo alinhado ao `KpiCard` (a lição do B276, aplicada antes)
- [x] Estados de ausência completos e **distintos por causa**
- [x] Densidade avaliada contra as duas reclamações registradas do dono
- [x] Decisão de posicionamento do card justificada e travada por comentário
- [ ] **Contraste medido e 375px reais** — fora do alcance deste gate (§0), com
      o motivo declarado em vez de presumido

---

## 7. Resumo executivo (para o dono)

1. **Nenhuma cor, tamanho ou espaçamento foi escrito à mão** — tudo vem do
   design system, então o card não vai destoar do resto do painel.
2. **O card fica ACIMA do seletor de mês, de propósito.** Ele é a única coisa da
   página que não muda quando você navega para julho: é quanto tem hoje. Se
   estivesse embaixo, seria lido como "o caixa de julho", que é falso.
3. **Cada número vazio diz por que está vazio**, e diz coisas diferentes: falta
   o saldo, ou faltam despesas lançadas. São ações diferentes de sua parte, e
   uma frase genérica mandaria você para o lugar errado.
4. **⚠️ Duas coisas eu não consegui medir**, e prefiro dizer a fingir: o
   contraste real das cores e se algum texto transborda em tela de celular. Isso
   exige a tela aberta, e nenhum agente entra no painel. **Quando você abrir,
   olhe especialmente o rótulo "Meta de N meses" em celular** — é o mais longo
   dos três, e é onde um transbordo apareceria.
