# Prompt de correção — B67 · laço infinito no diálogo de troca de plano

> Achado na verificação humana do sprint 4, mas **não é do sprint 4** — é do
> épico 21. Corrigir em branch própria, fora da `feat/admin-s4-cupons`.

---

## Cole isto na sessão de código

```
Correção do B67 · projeto Zyma (apps/web)

1. Rode `contexto-projeto` (Passo 0). Modo: PERGUNTE. Depois leia:
   - docs/BUGS.md — a entrada do B67, que tem a causa e a evidência.
   - apps/web/components/ajustes/plan-change-dialog.tsx inteiro.

2. O DEFEITO, em uma frase: as linhas 53-63 chamam `startTransition` DURANTE
   A RENDERIZAÇÃO.

   O bloco usa o padrão legítimo do React de ajustar estado na renderização
   (`lastTarget` como guarda de reentrada, mais os três reset de estado).
   Esse padrão vale para ESTADO DERIVADO. O que está pendurado nele é um
   EFEITO — a chamada de `planChangePreview`. A guarda não segura, e a tela
   entra em laço: uma chamada de server action a cada ~460ms enquanto o
   diálogo estiver aberto, sem parar sozinha. O dono só escapou navegando
   para outra página.

   O React avisa isso em texto: "Cannot call startTransition while rendering".

3. A CORREÇÃO:
   - mover a carga do preview para `useEffect` com `[target]` nas dependências;
   - REMOVER o estado `lastTarget` por completo. Ele existe só para simular o
     que a lista de dependências faz de graça. Se ele sobreviver ao conserto,
     o conserto está pela metade — vão existir duas guardas dizendo a mesma
     coisa e uma delas vai divergir.
   - guardar contra resposta fora de ordem: uma flag de cancelamento no
     cleanup do efeito. Sem ela, trocar de destino rápido (PRO → CLINICA →
     PRO) deixa a resposta do destino ANTIGO chegar depois e sobrescrever o
     preview certo. O usuário veria o preço de um plano com o nome de outro,
     numa tela de cobrança.
   - `if (!target) return;` no topo do efeito — o diálogo existe com
     `target: null`.

4. O TESTE DE REGRESSÃO — e o critério dele é o ponto:

   Um teste que afirme `expect(planChangePreview).toHaveBeenCalled()` PASSA
   num laço infinito. Ele não prova nada. Este projeto já se queimou com essa
   forma duas vezes nesta fase (o `if (false && …)` do sprint 4, e o
   `cupons-editor.test.tsx:570` que afirmava um payload inválido contra uma
   action stub).

   O teste precisa afirmar **exatamente uma** chamada:
     - renderizar com `target="PRO"` → `toHaveBeenCalledTimes(1)` depois do
       flush, e continuar 1 depois de um segundo flush;
     - trocar para `target="CLINICA"` → 2, com o argumento certo;
     - `target={null}` → não chama.
   Um teste de resposta fora de ordem também: resolver a promessa do destino
   antigo DEPOIS da do novo e afirmar que o preview exibido é o do novo.

5. VARREDURA — o padrão é copiável, procure irmãos:
   - `startTransition` chamado fora de handler de evento ou de `useEffect`
     em qualquer lugar de apps/web e apps/admin;
   - a forma "carrega quando a prop muda" com guarda de estado em vez de
     dependência de efeito — mesmo quando não chama `startTransition`, ela
     dispara efeito na renderização.
   RELATE o que achar. Não conserte irmão nenhum nesta branch sem me dizer
   antes: cada um é um diálogo diferente, com seu próprio risco.

6. Uma pergunta a responder, não a resolver por conta própria: o
   `check-sabotagem.mjs` (criado agora) NÃO pega esta classe, e nenhum lint
   do repo pegou — o defeito só apareceu quando um humano clicou. Avalie se
   existe regra de ESLint que pegue efeito na renderização nesta stack
   (React 19 / Next 16) e RELATE a conclusão, com o nome da regra se existir.
   Se não existir, diga isso claramente em vez de inventar um guard novo:
   guard caseiro para regra de framework costuma dar falso positivo e acabar
   desligado.

7. VERIFICAÇÃO antes de fechar:
   - abrir /ajustes/cobranca com uma conta sem assinatura, clicar em mudar de
     plano, e confirmar NO LOG DO SERVIDOR que `planChangePreview` aparece
     UMA vez por clique. O sintoma era visível no terminal — a prova também é.
   - `pnpm lint`, `pnpm check-types` e a suíte inteira verdes.

8. TAREFA SEPARADA, no mesmo commit de docs: o sprint 4 passou na verificação
   humana de 09/08 e precisa sair de `review`.
   - `docs/specs/SPEC-ADMIN-OPERACAO.json`, sprint 4: `progress` de `review`
     para `done`, e o campo `nao_executado` vira o registro do que FOI
     executado, com a data.
   - O que o dono exerceu e passou: Badge TEST; criação pela UI com as duas
     etapas e os rádios sem preseleção; a regra nova da D60 recusando teto em
     branco com `primeiraCompraApenas: false`; `metadata.origem=admin` no
     Stripe; desconto aplicado num checkout real de teste; desativação
     refletida na lista; tela de reconciliação listando o órfão plantado e
     NÃO listando o cupom legítimo; `coupon.created` e `announcement.created`
     na trilha, com payload completo.
   - Registre também o que NÃO foi exercido por caminho real, para ninguém
     achar que foi: o estado vazio da lista (o FUNDADOR sempre existe no
     Stripe test) e o ramo `live` do Badge (a env recusa chave live) —
     os dois seguem provados só por teste.
   - E o achado colateral: a verificação humana encontrou o B67, que é de
     outro épico.
   ⚠️ O .json usa objetos compactos de uma linha. Edite por TEXTO, nunca por
   json.dump/reserialização — o sprint 4 já produziu um diff de 612 linhas
   onde deviam ser ~93 por causa disso.

9. Feche com `boas-praticas-git-codigo`: branch `fix/B67-plan-change-loop`,
   base `dev`. NÃO mergeie, não empurre para o origin.
```

---

## Por que isso vale uma branch própria

O B67 não tem relação com cupom: mora no épico 21, e a única coisa que ele tem
em comum com o sprint 4 é ter sido descoberto no mesmo dia. Misturar um fix de
`apps/web` numa branch chamada `feat/admin-s4-cupons` torna o histórico mentiroso
— e é o histórico que responde "quando isso entrou?" daqui a seis meses.

A conciliação do sprint 4 (item 8) é exceção consciente: é doc, e o registro
precisa existir antes que a memória do teste esfrie.
