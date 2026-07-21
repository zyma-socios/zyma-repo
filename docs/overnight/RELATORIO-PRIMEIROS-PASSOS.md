# Relatório — Épico 22: checklist de primeiros passos

Branch: `feat/primeiros-passos` (base `dev` em `9d256b1`).

---

## Skills disponíveis (conferido no início)

| Skill | Disponível | Usada |
|---|---|---|
| `conserta-design-ruim` | sim | sim — mobile e alvos de toque do cartão |
| `design:ux-copy` (plugin) | sim | não invoquei a skill: a copy é microcopy curta e a régua do Épico 9 (2ª pessoa, sem gênero, zero travessão) já decide o formato. Segui a régua. |
| `anima-ai` | sim | sim — motion pelos tokens do Épico 17 |

---

## A decisão que define tudo: estado derivado do dado real

Nenhum passo tem marcação manual. Cada um é uma consulta ao que já existe:

| Passo | Detecção | Quem vê |
|---|---|---|
| Registro no conselho (CRM) | `user.crm` preenchido | `signature:create` |
| Preço por tipo de consulta | `ClinicPricing` > 0 | `financeiro:manage_settings` |
| Convidar a equipe | `member` > 1 | `team:create` **e** o plano comportar alguém |
| Contas e categorias | conta própria além da padrão, **ou** categoria não-`system` | `financeiro:manage_settings` |
| Regras de repasse | `PayoutRule` > 0 | `financeiro:manage_settings` **e** mais de um profissional |
| Conectar o calendário | `CalendarFeed` do usuário | `appointment:read` |
| Primeira consulta | `ConsultationSession` APROVADA | `prontuario:create` |

**Nenhum passo precisou de marcação manual**, então não há exceção a
justificar.

### Uma detecção que quase mentiu

"Criar conta financeira" era o candidato óbvio a `FinanceAccount count > 0`.
Mas `ensureFinanceDefaults` cria a conta "Caixa" e as categorias `system` na
primeira visita ao financeiro — o passo se marcaria sozinho só por alguém ter
**aberto a tela**, sem ter configurado nada.

O critério virou o que a clínica **acrescentou**: uma segunda conta, ou uma
categoria não-`system`. É o que distingue "o sistema semeou" de "a pessoa
configurou".

---

## RBAC montado no servidor

A lista é construída em `apps/web/lib/first-steps.ts` com `can()`. O
componente recebe a lista pronta e **não decide o que mostrar** — montar tudo
e esconder no cliente foi o padrão dos dois achados críticos do Épico 14.

**8 testes** em `packages/contracts/src/first-steps.test.ts`:

```
✓ SECRETARIA não vê definir preço nem convidar equipe (vê só o calendário)
✓ MEDICO puro não vê configuração de clínica
✓ ADMIN puro vê a configuração, mas não CRM nem primeira consulta
✓ ADMIN,MEDICO vê tudo o que se aplica
✓ repasse só aparece com MAIS DE UM profissional
✓ convidar não aparece quando o plano não comporta mais ninguém
✓ o total é o tamanho da lista da própria pessoa
✓ nenhum papel enxerga id de passo fora da sua lista
```

Estão em `@repo/contracts` porque quem decide quem vê o quê é a **matriz de
permissões**, que mora lá e é testável sem banco.

### O progresso não vaza

`done`/`total` contam só os passos visíveis à pessoa. Dizer "3 de 7" para quem
enxerga 3 entregaria que existem quatro coisas que ela não deveria saber que
existem. Há teste cobrindo isso.

### Entitlements respeitados

O passo "convidar a equipe" só aparece se o plano ainda comporta alguém —
profissional **ou** recepção. Sugerir configurar o que o plano não dá é
frustração gratuita (§4 do prompt).

---

## Comportamento

- **Não bloqueia nada.** É um cartão na tela inicial, entre a saudação e as ações.
- **Some sozinho quando completo**, sem exigir ação (`done === total` → oculto).
- **Dispensável e retomável.** "Continuar depois" some na hora; a entrada
  permanente fica na `/ajuda`, e só aparece para quem dispensou — botão que
  não faz nada é ruído (mesma regra do gatilho sem ação do Épico 20).
- **Dispensa por PESSOA, não por clínica.** Nova tabela `UserPreference`
  (migration aplicada no Neon). Não usei `localStorage` porque ele é por
  **navegador**: quem dispensasse no consultório veria o checklist de novo no
  celular, e "cada pessoa tem seu momento de aprender" não deveria depender do
  aparelho. A tabela é genérica — a próxima preferência entra como `key` nova,
  sem migration.
- **Motion pelos tokens** (`--dur-base`, `--dur-fast`, `--ease-out`), com
  `motion-reduce` desligando.
- **Relação com a `/ajuda`:** onde o passo tem conceito que precisa de
  explicação (preço, repasse, taxa de cartão), há um link "O que isso
  significa?" apontando para a seção — o checklist é "o que fazer agora", a
  ajuda é "o que isso significa".

---

## Verificado rodando, com a conta de QA

Autenticado como `secretaria-qa@zyma.dev` (SECRETARIA):

- **O cartão não apareceu — e isso está certo.** Para SECRETARIA o único passo
  visível é "conectar o calendário", e essa conta já tem `CalendarFeed`. Ou
  seja: `done === total` → o checklist sumiu sozinho, que é exatamente o
  comportamento pedido. Confirmei no banco (com contexto de tenant) que o feed
  existe.
- **Dispensa e entrada permanente provadas:** gravei a preferência, a `/ajuda`
  passou a mostrar "Mostrar o checklist de novo"; removi, e o botão sumiu.
  Estado original restaurado.

`pnpm lint` (6/6), `check-types` (7/7), `test` (4/4), `build` (3/3) verdes.

---

## ⚠️ Correção de um erro que cometi no relatório da parte 2 do Épico 21

O `RELATORIO-PLANOS-ENTITLEMENTS-P2.md` afirmava que **"zero assinaturas
existem hoje, conferido"**. Estava errado, e o erro foi meu: consultei
`Subscription` com o cliente Prisma cru, **sem `app.current_tenant` setado**.
Essa tabela tem RLS, então a resposta veio vazia por *fail-closed*, não por
ausência de dados.

Refeito com contexto de tenant: existe uma assinatura **ACTIVE do plano
CLINICA**. A decisão de resolver `plan: null` como capacidade zero continua
correta — o que estava errado era a evidência que dei para ela. O relatório da
parte 2 foi corrigido no lugar.

É uma armadilha que vale lembrar: **`prisma` cru em tabela com RLS devolve
zero linhas, e zero linhas parece "não existe"**.

---

## O que NÃO entrou

**Não vi o cartão renderizado com passo pendente.** Nenhuma conta de QA
disponível tem passo em aberto (a de SECRETARIA tem o único dela concluído, e
não há conta ADMIN com senha conhecida — pendência que vem desde o Épico 14).
A montagem da lista está coberta por 8 testes e o módulo servidor foi
exercitado contra dados reais, mas **a aparência do cartão depende do seu
olho**.

**Fatia 3 do Épico 21b (Bloco 1.3) segue de fora:** estado de assento,
downgrade agendado, cancelamento na UI e reconciliação. É o maior bloco
remanescente e o mais delicado — mexe em acesso de médico.
