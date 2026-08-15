# Handoff — Zyma / admin · fim de 14/08/2026

Escrito ao fim da sessão que fechou os sprints 9, 10 e 12–13 parciais, e abriu o
sprint 14. Cole isto numa sessão nova.

## Estado

Tudo em `dev`, nada no `origin`. HEAD `a54e0d9`, árvore limpa.
**admin 1013 · web 419 (+6 skipped) · contracts 448 · core 535 · ui 77.** Lint e
tipos limpos.

**Sprints 9 e 10: `done`**, carimbados pelo `evaluator` — que não confiou nos
relatórios e rodou cinco mutações próprias, as cinco mortas. **12 e 13:
`in_progress`.** **14: `todo`, aberto e sem pendência de decisão.** 6 (pentest,
`RELEASE`) segue `pending`.

## Por onde continuar

**O sprint 14 está pronto para codar e não tem pergunta em aberto.** Escopo,
14 acceptance criteria e o desenho do modelo estão na
`SPEC-ADMIN-OPERACAO.json`, sprint 14. Ordem sugerida: modelo `TenantCharge` +
migration com RLS → ingestão pelo webhook (D72) → a linha do tempo → a detecção
da duplicata (D73).

⚠️ **Antes de escrever a tabela, leia a D73 inteira.** Ela corrige a
recomendação do `product-manager` num ponto estreito e caro: a duplicata é de
DINHEIRO, não de fatura. O classificador conta cobranças BEM-SUCEDIDAS — dois
sucessos são duplicata, na mesma fatura ou não. Classificar por fatura deixava
escapar exatamente o cenário que o dono descreveu (assinatura que "deu erro",
usuário tentou de novo, cartão debitado duas vezes), e o suporte responderia
explicando um dinheiro que saiu. O agrupamento por `stripeInvoiceId` continua,
mas como mecanismo de EXPLICAÇÃO.

E a D74 (estorno entra) tem efeito de volta: duplicata já estornada não pode
continuar dizendo "estorne". O alerta olha o saldo — sucessos menos estornos.

## O que só o dono executa

Nada bloqueia o 14. Mas continuam pendurados: **sete migrations** pelo caminho
manual (`20260813000000` → `20260814050000`), o `grant-admin-write.sql`
reaplicado junto (as linhas do `zyma_admin` não viajam pela migration), e a
chave restrita do Stripe precisando de `Invoices: Read` + `Subscriptions:
Write` — que espera o cadastro de CNPJ. ⚠️ **Isso NÃO bloqueia o sprint 14**: o
webhook é entrega autenticada por assinatura, não leitura por API, então o
sprint é construível e testável em dev ponta a ponta.

Depois de qualquer `migrate:prod`, rodar `pnpm --filter @repo/db db:check-grants`.

## A lição que dominou a sessão

**Feature só está entregue quando existe uma mutação que a APAGA da tela e
reprova.** Apareceu QUATRO vezes: B141 (a busca de receita), B190 (a faixa de
ações), B303 (o card do capital de giro) e B320 (a aba da linha do tempo inteira
em branco, com 972 testes verdes). Cobertura das partes não substitui, e "o gate
citou a lição" menos ainda — o gate do sprint 13 abriu citando exatamente isso e
então cobriu as duas pontas sem tocar o fio.

**B329 é a última instância aberta dessa classe**: remover
`actions={<FinanceiroAcoes />}` de `financeiro/page.tsx` deixa 1013 verdes. Vale
fechar junto do **B330** (o B200 fechou por folga de 32,2px, sustentado só por um
comentário — a quarta ação reabre a sobreposição e nada acende). A saída barata
para as duas é a mesma: travar a CONTAGEM de ações do cabeçalho.

Irmã dela: **trava textual não é trava.** O B321 provou que o defeito central do
sprint 10 era guardado por `expect(ler("lib/billing.ts")).toContain(...)` — a
string fica, o evento nunca é gravado, 412 verdes.

## Armadilhas de ambiente

⚠️ **`db:grants` NÃO confere grants — ele executa `GRANT … ON ALL TABLES`** e
derruba os `REVOKE` de dez migrations. Rodei por engano nesta sessão. Agora ele
recusa sem `--sim-eu-quero-reabrir` e existe `db:check-grants` com o nome certo.
**O irmão `db:rls` tem a mesma forma e continua sem trava** — abra o
`package.json` antes de rodar qualquer script `db:*`.

⚠️ **Não rode dois agentes em paralelo no mesmo checkout.** Fiz isso e
contaminei duas medições: um gate viu mutação alheia no meio da auditoria, e
outro descartou uma bateria inteira porque os totais oscilaram entre 972, 974 e
976. É o B212/B213/B326, e a correção registrada é `git worktree` isolado.

O dev server segura o engine do Prisma: `db:generate` falha com `EPERM`, e por
isso `pnpm check-types` na RAIZ falha — rode por pacote. Um worktree velho de
30/07 foi removido nesta sessão (B328); ele fazia `find` bater na versão errada
de componentes compartilhados.

## O que ficou aberto e importa

**79 linhas abertas no `BUGS.md`** (eram 94; 33 foram fechadas nesta sessão por
estarem defasadas, várias declarando "CORRIGIDO" na própria linha).

Do sprint 13, o `product-manager` achou três que a árvore não satisfaz: **a data
da observação não está ao lado de cada leitura** (restrição inegociável nº 1, e
dois textos afirmam que está — classe do B298), o diálogo promete uma série
histórica que nenhuma tela lê, e saldo zero é inexprimível pelo schema. E o
`verificar-seguranca:piso` foi arbitrado para dentro dos gates do 13.

Do sprint 12 sobra o **B306**, agora resolvido em regra: o `AGENTS.md` regra 3
passou a BLOQUEAR — nenhum sprint entra em `review` sem `acceptance_criteria`.

## Uma nota honesta sobre esta sessão

Foi longa demais e teve seis erros meus: rodei uma escrita achando que era
leitura (`db:grants`), escrevi um gate que citava uma lição e não a aplicava
(B303), acrescentei um card e não atualizei o esqueleto (B203), travei o
comportamento errado num teste meu (B309), rodei agentes em paralelo depois de
documentar o risco, e passei um hash de commit inexistente para um agente. Três
deles só apareceram porque outro agente foi conferir.

Na próxima, o padrão que teria evitado a maioria: **abrir o arquivo antes de
rodar o comando, e parar em limites menores** em vez de encadear sprint inteiro.
