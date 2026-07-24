# Guia — reduzir o Customer Portal a cartão e faturas

> Levantado em 21/07/2026. O Dashboard do Stripe muda de lugar com frequência: se um rótulo não bater, procure pela função, não pelo nome exato.
> Objetivo: o portal fica só com **método de pagamento** e **histórico de faturas**. Troca de plano e cancelamento passam a ser da UI da Zyma (Épico 21, Bloco 1.3).

---

## Antes de executar: a ordem importa

Desligar **troca de plano** pode ser feito agora, e deve — é a porta que quebra a reconciliação de assentos, e a UI que a substitui está sendo construída.

Desligar **cancelamento** tem uma condição: enquanto a tela de cancelamento da Zyma não existir, o cliente fica sem nenhum caminho para cancelar. Isso é problema sério pelo CDC, que exige que sair seja tão fácil quanto entrar.

**No seu caso hoje isso é inofensivo, porque não existe cliente pagante.** Então dá para desligar os dois de uma vez. Mas fica a regra: **o cancelamento na UI da Zyma tem que estar no ar antes do primeiro cliente pagante.** Se por algum motivo o Épico 21 atrasar e alguém assinar antes, religue o cancelamento no portal até a tela existir.

---

## Caminho A — Dashboard (rápido, para destravar agora)

Faça **duas vezes**: uma em test, outra em live. São configurações independentes.

1. Dashboard do Stripe → **Settings** (engrenagem) → **Billing** → **Customer portal**.
   Atalho direto: `dashboard.stripe.com/settings/billing/portal` (test mode: `dashboard.stripe.com/test/settings/billing/portal`).
2. Em **Subscriptions**:
   - **Cancel subscriptions** → **OFF**
   - **Update subscriptions** (troca de plano / quantidade) → **OFF**
3. Em **Payment methods**: **Allow customers to update payment methods** → **ON**
4. Em **Invoices**: **Invoice history** → **ON**
5. **Customer information**: decida o que faz sentido expor. Sugestão: manter **endereço** e **CNPJ/tax id** (entram na fatura e o contador vai pedir), e **desligar e-mail** — mudar o e-mail ali altera o cliente no Stripe e não a conta na Zyma, o que gera divergência silenciosa entre os dois sistemas.
6. Salve. Repita no outro modo.

**Verifique de verdade:** entre no app com uma conta assinante de teste, clique em "Gerenciar assinatura" e confirme que só aparecem cartão e faturas. Se ainda aparecer troca de plano, você configurou o modo errado.

---

## Caminho B — configuração fixada no código (o que eu recomendo manter)

O problema do caminho A é que ele vive num painel. Daqui a três meses alguém religa a troca de plano sem saber por que estava desligada, e a reconciliação de assentos volta a ser furada sem nenhum aviso.

A alternativa é criar uma **billing portal configuration** pela API e fixar o id dela na criação da sessão. Aí a restrição é código, versionada, com o motivo ao lado.

**O encaixe natural no seu repo é o `scripts/stripe-setup.mjs`**, que já é idempotente, já faz REST puro por fetch e já roda uma vez por ambiente. Acrescente um passo que garante a configuração do portal, no mesmo espírito do `ensureProduct` e do `ensureCoupon`.

A configuração pretendida, em termos de recursos:

| Recurso | Estado |
|---|---|
| `payment_method_update` | habilitado |
| `invoice_history` | habilitado |
| `subscription_cancel` | **desabilitado** |
| `subscription_update` | **desabilitado** |
| `customer_update` | só endereço e tax id, sem e-mail |

Depois, passe o id dessa configuração no `createPortalSession` (`packages/core/src/adapters/stripe-payment.ts:157`). Guarde o id numa env por ambiente — test e live geram ids diferentes — e trate a ausência da env como erro em produção, nunca como "usa o padrão": cair no padrão silenciosamente é como a porta reabre.

Se o script criar a configuração, ele deve imprimir o id ao final, como já faz com os `lookup_key`.

---

## Depois de configurar

- Confirme nos **dois modos**. É o erro mais comum: ajustar o test, testar tudo certo, lançar, e o live continuar liberado.
- Registre no relatório do Épico 21 Parte 2 que o pré-requisito foi cumprido, com a data — o prompt pede essa confirmação antes de considerar a UI de troca pronta.
- Se optar pelo caminho B, o caminho A vira irrelevante: a configuração fixada vence o padrão do painel.

---

## Fontes

- [Configure the customer portal — Stripe Docs](https://docs.stripe.com/customer-management/configure-portal)
- [Billing customer portal — Stripe Support](https://support.stripe.com/questions/billing-customer-portal)
- [Cancel subscriptions — Stripe Docs](https://docs.stripe.com/billing/subscriptions/cancel)
