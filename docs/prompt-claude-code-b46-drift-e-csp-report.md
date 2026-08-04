# Prompt de execução — B46 (drift de RLS) + relato de CSP

> Duas correções pequenas para rodar **antes do sprint 6**. Ambas nasceram do
> pentest: o B41 revelou o drift, o B39 deixou o CSP medindo sem destino.
>
> Uma branch por item, como na rodada dos sete.
>
> ⚠️ **Contexto que muda a solução do CSP:** o Sentry está chegando no limite
> do plano free. Relatório de CSP é a coisa mais barulhenta que existe —
> extensão de navegador sozinha gera dezenas de violações por página. Mandar
> para o Sentry estouraria a cota e, pior, **derrubaria a captura de erro do
> app**, que vale muito mais.

---

## Parte 1 — B46 · Drift de RLS entre banco e migrations

### Cole isto

```
Correção B46 · projeto Zyma — use a skill `corrigir-bugs`.

CONTEXTO: dev e produção apontam para o MESMO banco Neon (o que muda é o
papel: owner para migrar, app_user restrito para a aplicação). Não há
ninguém usando agora — o dono confirmou. Ainda assim, rode a migration em
momento de baixo uso.

SINTOMA: o banco tem uma policy de RLS `tenant_isolation` na tabela
`ShareAccessLog` que NENHUMA migration do repositório cria. Descoberto no
B41, provado por execução (erro 42501), e contradiz um comentário do repo
que afirma o contrário.

POR QUE IMPORTA: as migrations deixam de ser a descrição completa do banco.
No dia em que produção for separada de dev — obrigatório antes da primeira
clínica real —, o banco novo nasce das migrations SEM essa policy. A
proteção some e nada quebra: o `withTenant` continua funcionando, só que sem
a rede embaixo. Drift a favor é mais perigoso que drift contra, porque não
dá sintoma.

E o Prisma NÃO detecta essa classe de drift: ele modela tabela e coluna, não
policy de RLS. `migrate diff` não acusa. A conferência é manual.

CLASSIFICAÇÃO (Passo 3): não é bug de código — é divergência entre o estado
real e o versionado. Registre como tal no docs/BUGS.md, com a consequência
(perda silenciosa de proteção num banco reconstruído), não como "bug".

O QUE FAZER:

1. AUDITORIA COMPLETA PRIMEIRO, não só o ShareAccessLog. Se existe um drift,
   pode existir mais. Rode contra o banco:

   SELECT tablename, policyname, cmd, qual
   FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename;

   E compare com o que as migrations de RLS do repo criam. Liste TODA
   divergência nos dois sentidos:
   - policy no banco que nenhuma migration cria (drift como o do
     ShareAccessLog)
   - policy que a migration cria e não está no banco (pior: alguém removeu)
   - tabela com RLS habilitada sem policy nenhuma (nega tudo, fail-closed —
     pode ser intencional ou acidente)

2. Escreva UMA migration aditiva que codifique tudo o que a auditoria achou
   como drift-a-favor. Ela precisa ser IDEMPOTENTE, porque a policy já
   existe no banco: `DROP POLICY IF EXISTS` seguido de `CREATE POLICY`.
   Assim ela roda tanto neste banco quanto num banco novo, e os dois ficam
   iguais.

   Postgres roda DDL em transação e o Prisma envolve a migration numa — então
   não existe janela em que a tabela fica com RLS ligada e sem policy. Confirme
   que é isso mesmo antes de aplicar.

3. Corrija o comentário do repo que afirma que o ShareAccessLog não tem RLS.

4. Se a auditoria achar policy que a migration cria e o banco NÃO tem, isso é
   mais grave — significa que uma migration não pegou ou foi revertida na
   mão. Reporte antes de corrigir; não conserte sozinho.

REGRESSÃO: rode a suíte de RLS existente (packages/db/test/*.rls.test.ts) e
prove que o portal público `/p/[token]` continua funcionando ponta a ponta —
é o caminho que o B41 mexeu e o que a policy do ShareAccessLog afeta.

Branch `fix/B46-drift-rls`, base `dev`. Mostre o diff e a saída da auditoria
antes de aplicar a migration.
```

---

## Parte 2 — CSP com destino de relatório (sem Sentry)

### O que mudou, e por quê

O CSP do B39 está em `Content-Security-Policy-Report-Only`, mas **sem
`report-uri` nem `report-to`**. Sem destino, o navegador só escreve no
console de quem estiver com o DevTools aberto. A fase de medição não está
medindo.

Eu ia recomendar o Sentry, que recebe relatório de CSP nativamente. **Com a
cota perto do limite, não dá.** Relatório de CSP é volumoso por natureza:
extensão de navegador injeta script em toda página, e cada injeção vira uma
violação. Um punhado de usuários com adblocker enche a cota — e aí você perde
a captura de erro do app, que num sistema clínico vale muito mais que a
calibragem de uma política.

Duas observações antes do prompt:

**Com zero usuários, um coletor coleta zero.** Vocês não têm tráfego agora.
A informação que a fase de report existe para dar — quais origens legítimas a
política bloquearia — se obtém mais rápido percorrendo os fluxos com o
DevTools aberto do que esperando relatório chegar.

**E vale olhar o que está comendo a cota do Sentry.** Se ele está no limite
sem usuário real, provavelmente é um erro recorrente e barulhento em laço.
Isso é problema maior que o CSP: significa que vocês estão perdendo
visibilidade de erro. Vale um `corrigir-bugs` próprio.

### Cole isto

```
CSP — destino de relatório · projeto Zyma (apps/web)

O CSP do B39 está em report-only e SEM report-uri: ninguém coleta as
violações. Corrigir, mas NÃO pelo Sentry — a cota do plano free está no
limite e relatório de CSP é volumoso o bastante para estourá-la, o que
custaria a captura de erro do app.

FAÇA DUAS COISAS:

1. PERCURSO MANUAL AGORA (é o que dá informação hoje, sem tráfego real).
   Com o DevTools aberto, percorra os fluxos principais e anote toda
   violação de CSP que aparecer no console:
   - login e onboarding
   - dashboard (Início) e ficha do paciente
   - gravação de consulta (é onde entram microfone, S3 e o worker)
   - anexar registro importado e abrir o visualizador (PDF em iframe)
   - /suporte
   - checkout do Stripe (redirect) e retorno
   - qualquer tela com Sentry ativo
   Para cada violação: diretiva, origem bloqueada, e se é legítima ou não.
   Isso vira a lista do que ajustar antes de travar.

2. ENDPOINT PRÓPRIO DE COLETA, para pegar o que o percurso manual não viu
   quando o beta voltar a ter uso:
   - route handler em apps/web recebendo o POST do navegador (content-type
     `application/csp-report`)
   - FILTRE O RUÍDO antes de registrar: violação vinda de `chrome-extension:`,
     `moz-extension:`, `safari-extension:`, `about:` e afins é extensão do
     usuário, não problema seu. É a maior parte do volume.
   - DEDUPE por (diretiva + origem bloqueada) — não registre a mesma
     violação mil vezes
   - registre compacto no log do servidor, NÃO no Sentry
   - a rota é pública por natureza (o navegador posta sem sessão): ponha rate
     limit e teto de tamanho de corpo, senão vira vetor de flood
   - acrescente a diretiva `report-uri` apontando para ela na política

NÃO FAÇA agora: trocar o header para enforcing. Isso é tarefa própria, exige
nonce emitido no proxy.ts para o script-src perder o 'unsafe-inline', e errar
quebra a hidratação — o app fica em branco. Depois de medir.

REGRESSÃO: teste que o endpoint descarta violação de extensão, dedupe
repetição, e recusa corpo grande. O teste de `next-config-headers.test.ts`
que o B39 criou precisa continuar verde com a diretiva nova.

Branch `fix/csp-report-endpoint`, base `dev`.
```

---

## Ordem sugerida

O B46 primeiro — é migration e você quer o banco resolvido antes de qualquer
coisa que mexa em resposta HTTP. Depois o CSP.

Os dois são pequenos e independentes do sprint 6. Nenhum bloqueia o outro.

## Uma coisa que fica registrada, não resolvida

O **enforcement do CSP** continua como tarefa futura, e o obstáculo está
documentado no próprio `next.config.ts`: o `script-src` tem `'unsafe-inline'`
porque o App Router injeta o bootstrap de hidratação sem nonce próprio, e
`'unsafe-inline'` em `script-src` anula boa parte do valor da política.

Enquanto isso não for feito, o CSP não é defesa — é medição. Vale saber, para
não marcar o B39 como "protegido" no checklist de lançamento.
