# Relatório — Épico 21b, fatia 3: assentos, downgrade e cancelamento

Branch: `feat/assentos-downgrade` (base `dev` em `4dc54c8`). **Fecha o Bloco 1.3
e, com ele, o Épico 21.**

Feito depois de você confirmar que não há cliente real — era esse risco que
tinha me feito parar duas vezes.

---

## Skills disponíveis (conferido no início)

| Skill | Disponível | Usada |
|---|---|---|
| `conserta-design-ruim` | sim | sim — diálogos com scroll próprio, alvos de toque, sem padrão escuro |
| `design:ux-copy` (plugin) | sim | não invoquei: a copy aqui é de consequência (retenção CFM, trabalho preso), e a régua veio do próprio prompt |

---

## 1.3.5 — Estado de assento, separado do papel

`member.seatState` (`ACTIVE` | `INACTIVE`) + `seatChangedAt` + `seatReason`.

**O papel continua MEDICO** com o assento inativo. Se mudasse, a autoria dos
prontuários e o histórico deixariam de fazer sentido. O que muda é o acesso.

**Fail-closed na porta**, em `requireAppContext` — o guard que toda página e
toda server action do grupo `(app)` atravessa.

`countMedicoSeats` passou a contar **só assentos ativos**: é o que faz o
downgrade realmente reduzir a conta, em vez de só mudar o rótulo do plano.

---

## 1.3.3 e 1.3.4 — O fluxo, e a etapa que importa

`previewPlanChange` calcula o impacto contra os **entitlements do destino** e
devolve um de três desfechos:

| Desfecho | Quando | O que a UI faz |
|---|---|---|
| `fits` | upgrade, ou lateral sem excedente | confirma e aplica |
| `fits_with_extra` | destino aceita adicional e cabe no teto | mostra o preço novo já calculado |
| `requires_choice` | destino sem preço de extra, ou acima do teto | **exige escolher quem permanece** |

### A etapa "quem permanece" não é enfeite

Ao lado de cada profissional aparece o **trabalho clínico pendente**:
rascunhos aguardando a revisão dele e prontuários aguardando a assinatura ICP
dele.

Isso existe porque o Épico 14 travou a aprovação no autor e a assinatura no
aprovador: **desativar alguém com pendência deixa aquele trabalho preso
permanentemente**. Ninguém mais pode revisar nem assinar por ele.

Duas travas, revalidadas no servidor:

- **Nunca deixa a clínica sem gestão** (mesma invariante do Épico 14, Bloco 3).
- **Pendência clínica exige confirmação explícita e reforçada**, com o texto
  dizendo o que fica preso, e o fato entra no `AuditLog`.

> **Decisão que registro em vez de tomar sozinho:** o prompt permitia
> *bloquear* a desativação de quem tem pendência, em vez de só exigir
> confirmação. Escolhi confirmar, não bloquear — bloquear deixaria a clínica
> sem saída quando o profissional já não responde mais (que é justamente
> quando se desativa alguém). Se você preferir bloquear, é uma linha.

---

## 1.3.2 e 1.3.6 — Quando vale, e a ordem que protege

**Upgrade vale na hora. Downgrade vale no fim do ciclo pago.** A clínica já
pagou até o dia X, então usa até lá — e isso dá dias ou semanas para resolver
prontuário pendente antes de alguém perder acesso.

O agendamento usa `subscription_schedules` do Stripe: a fase corrente vai até o
fim do ciclo e a próxima entra com o preço novo. É o único jeito de trocar
preço numa data futura sem cobrar nada agora. **Cancelável** enquanto não
virar.

### A ordem, que é a regra central

```
1. registra a INTENÇÃO com as desativações escolhidas (PENDENTE)
2. chama o Stripe
3. aplica as desativações quando o webhook CONFIRMA
```

Se o Stripe falhar no passo 2, a intenção vira `FALHOU` e **nada mudou na
clínica**. Desativar médico por causa de erro de rede é o pior desfecho
possível deste fluxo — e há teste provando que não acontece.

O passo 3 é o **único ponto do sistema** que escreve `seatState: INACTIVE`, e
ele só roda dentro do handler do webhook, depois do commit da assinatura.

---

## 1.3.1b — Cancelamento na UI

Saiu do portal do Stripe porque cancelar tem consequência dentro do produto: o
gate fecha o app, e o médico precisa entender o que acontece com o prontuário.

- **Vale no fim do ciclo pago**, mesma regra do downgrade.
- **A retenção é explicada ANTES de confirmar**: os prontuários não são
  apagados, a Resolução CFM 1.821/2007 exige guarda por 20 anos, a clínica
  segue controladora, e reativar devolve tudo.
- **O downgrade é oferecido uma vez** como alternativa quando um plano menor
  comporta a equipe — muita gente cancela por preço, não por produto.
- **Motivo opcional**, opções fechadas mais campo livre.
- **Sem padrão escuro**: o CDC exige que cancelar seja tão fácil quanto
  assinar. Uma alternativa, um "não" aceito, dois cliques.

---

## 1.3.7, 1.3.8 e 1.3.9

**Reativação:** quem perdeu o assento aparece em `/ajustes/cobranca` com botão
de reativar — sem convite novo, porque a pessoa nunca saiu da clínica. A
reativação respeita o teto do plano como qualquer convite.

**Quem foi desativado** cai em `/acesso-suspenso`: mensagem clara, sem erro
cru, dizendo que os registros continuam lá e que voltar é imediato. E o hook
`session.create.before` passou a escolher a clínica **ativa** mais antiga —
antes o critério era só `createdAt`, então um médico inativo em A e ativo em B
caía justamente em A, a única onde não podia entrar.

**Reconciliação** (`findSeatOverage`): detecta clínica em excedente por dado
antigo, mudança fora do fluxo ou falha. É a rede; o fluxo é a porta da frente.

---

## Testes

`packages/db/test/seats.plan-change.test.ts` — 7 testes contra o Neon real:

```
✓ desativar NÃO muda o papel nem apaga o vínculo
✓ só assentos ATIVOS contam como seat cobrado
✓ reativar devolve o assento
✓ com um vínculo inativo e um ativo, o ATIVO é o escolhido pela sessão
✓ intenção FALHOU deixa todos os assentos intactos   ← a garantia central
✓ só a intenção PENDENTE do plano CONFIRMADO é aplicada (idempotência)
✓ uma clínica não enxerga a intenção da outra (RLS)
```

Total do turbo: **19 testes de banco**, mais os de unidade. `lint`,
`check-types`, `test`, `build` verdes.

---

## `/security-review` — três achados, os três corrigidos

**1. O gate de assento não existia nas rotas de API (média, 9/10).** O guard
das páginas cobria server actions e páginas, mas `getApiContext` — a porta
paralela das rotas `app/api/*` — não olhava `seatState`. Um médico desativado
continuava passando: cunhava token do Deepgram na conta paga da clínica e lia
o stream das consultas dele, indefinidamente. E nem dependia da sessão antiga
sobreviver.

Corrigido na porta, não em cada rota — repetir handler a handler é como o furo
nasce de novo na próxima rota que alguém criar.

**2. Subcobrança pelo `doctorCount` (baixa, 8/10).** A validação de teto usava
a contagem certa, mas o número mandado ao Stripe era `activeDoctors -
alvos.size`. Como a lista de profissionais traz ativos **e** inativos, bastava
postar os ids de quem já estava inativo junto para inflar a subtração e pagar
por menos assentos. Numa clínica com 3 inativos antigos, ~R$ 387/mês a menos.
A UI nunca faria isso — mas server action é endpoint HTTP, e confiar na UI é
o furo. Agora a contagem é derivada do estado, e id já inativo é recusado.

**3. Laço de redirect infinito (funcional, não de segurança).** Quem tinha
clínica ativa em outro lugar ficava preso: o guard mandava para
`/acesso-suspenso`, a página via a clínica ativa e fazia `redirect("/")`, mas
o `activeOrganizationId` da sessão continuava apontando para a clínica errada
— e recomeçava. Bloqueio total até deslogar. Agora a página **troca a clínica
ativa da sessão** antes de voltar.

O que a revisão checou e passou limpo: IDOR nas actions que recebem `userId`
(revalidadas contra o tenant da sessão, em camada dupla), isolamento de tenant
nas novas queries, RLS do `PlanChangeIntent` idêntica ao padrão, ordem/
idempotência do fluxo, e a exposição de `listProfessionalsWithPending` (só
ADMIN, e só contagens — nunca conteúdo clínico).

---

## O que NÃO foi verificado

**Nada foi exercitado contra o Stripe de verdade.** Os métodos novos
(`changePlan` com schedule, `cancelAtPeriodEnd`, `resumeSubscription`,
`cancelScheduledPlanChange`) estão tipados, compilam e seguem a API — mas
**não rodei um downgrade real em test mode**. Fazer isso mexe na assinatura da
sua conta, e a sequência (agendar → esperar virar o ciclo → conferir o
webhook) não cabe numa sessão. É o teste que eu faria antes de abrir para
cliente, com o `stripe listen` ligado.

**A UI não foi vista em tela.** O painel de preview não pinta (limitação
conhecida). Validei por tipos, lint, build e testes de banco.

**Nenhuma conta de QA tem cenário de downgrade** (a que existe é SECRETARIA e
a clínica é CLINICA com 1 médico), então o diálogo "quem permanece" não foi
exercitado com dados reais — só a lógica que o alimenta, por teste.

---

## Pendências que sobram do Épico 21

1. **Rodar `node scripts/stripe-setup.mjs` com a chave LIVE.** O test já está
   configurado; o live é item de checklist de lançamento. Sem isso,
   `STRIPE_PORTAL_CONFIGURATION_ID` fica vazio em produção — e o
   `buildPayment` agora **falha explicitamente** nesse caso, de propósito.
2. **Exportação de registro clínico não existe** (LGPD art. 18). Fica gritante
   na tela de cancelamento, onde o texto hoje manda pedir pelo contato.
   Registrado no relatório da parte 2, sem construir.
3. **`--input-border` reprova WCAG 1.4.11** — decisão sua, desde o Épico 19.
