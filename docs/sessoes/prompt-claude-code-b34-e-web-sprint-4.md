# Prompt de execução — B34 (correção) + SPEC-WEB-SITE · Sprint 4

> Duas entregas emendadas numa sessão, mas em **branches separadas** e nesta
> ordem: primeiro a correção (defeito em código já mergeado), depois a
> feature. O `boas-praticas-git-codigo` separa `fix/` de `feat/`, e a
> correção deve chegar em `dev` sem esperar o sprint.
>
> Sprint 3 está 🧊 **stand-by** (ver AGENTS.md → Pendências estruturais).
> O sprint 4 tem `pre_requisito: null` — não depende dele.

---

## Parte 1 — B34 · Upload de registro importado não funciona em produção

### Cole isto primeiro

```
Correção B34 · projeto Zyma (apps/web) — use a skill `corrigir-bugs`.

SINTOMA: anexar uma foto de prontuário na ficha do paciente falha em
produção com erro genérico. Vale para QUALQUER foto de celular.

CAUSA RAIZ (confirmada): `uploadImportedRecord` é uma server action, então o
arquivo trafega pela Vercel. `apps/web/next.config.ts` não define
`experimental.serverActions.bodySizeLimit`, então vale o default do Next:
1 MB. Uma foto de celular de página A4 tem 2–5 MB. O contrato declara
`MAX_IMPORTED_FILE_BYTES = 15 MB` (packages/contracts/src/imported-record.ts:49)
e 20 arquivos por chamada — números que a plataforma nunca deixou honrar.

POR QUE PASSOU NOS GATES: não existe runner em `apps/web` e o teste ponta a
ponta foi registrado como "human step" nos sprints 1 e 2. Os gates
verificaram a lógica, que está correta; o que falhou é o transporte.

CLASSIFICAÇÃO (Passo 3 da skill): bug de código COM lacuna de spec por
baixo. A SPEC especificou `server action uploadImportedRecord(FormData)` sem
considerar o limite da plataforma. Registre as duas coisas: corrija o
código E anote no `api_spec` da SPEC que o transporte é presigned.

CORREÇÃO — espelhar o que o scribe já faz com áudio, que resolveu este
mesmo problema:
1. `getAudioUploadUrl` (apps/web/lib/actions/scribe.ts) presigna e o cliente
   dá PUT direto no S3, sem passar pela Vercel. Leia esse fluxo inteiro
   antes de escrever, incluindo `finalizeRecording`.
2. Criar o par equivalente: uma action que presigna N URLs para
   `tmp-imported/{tenantId}/{patientId}/{id}/`, e uma `finalize` que valida,
   move para `imported/` e cria a linha.
3. Prefixo temporário + regra de ciclo de vida no S3, igual ao `tmp-audio/`
   (já existe uma regra de backstop lá — ver docs/CONTEXTO-BETA-DEPLOY.md).
   Sem isso, cliente que abandona o upload deixa objeto órfão para sempre.

TRÊS PROBLEMAS QUE O PRESIGNED CRIA E QUE VOCÊ PRECISA RESOLVER:

a) A validação por MAGIC BYTES hoje roda no servidor, sobre os bytes que
   chegam na action. Com presigned o servidor nunca vê os bytes. Validar só
   no cliente não vale — cliente não é fonte de verdade, e essa validação
   existe justamente contra arquivo que mente o mime. Resolva lendo de volta
   do S3 no finalize, ANTES de criar a linha, e apagando o objeto se
   reprovar. O `StoragePort.readObject(key)` existe mas devolve o objeto
   inteiro (packages/core/src/ports/storage.ts:23) — considere estendê-lo
   com leitura por range, já que magic byte precisa de ~12 bytes e não de
   3 MB.

b) O `pageCount` de PDF é lido com pdf-lib sobre os bytes. Mesmo caminho:
   no finalize, lendo do S3. Aqui o arquivo inteiro é necessário mesmo.

c) `content-length-range` na condição do presign, para o teto de 15 MB ser
   imposto pelo S3 e não só pela sua contagem — senão o cliente sobe o que
   quiser direto no bucket.

NÃO MEXER: a lógica de validação em si (`verifyImportedFile`,
`detectImportedMime`), o modelo, o guard F4, a badge de D41 e o rate limit
por tenant. Tudo isso está correto — muda só o transporte.

REGRESSÃO OBRIGATÓRIA:
- upload de 1 foto de 3 MB conclui (era o caso que falhava)
- upload de 20 fotos numa chamada conclui
- arquivo com header image/png e magic bytes de executável é RECUSADO no
  finalize, e o objeto é apagado do S3
- PDF com mais de 20 páginas é recusado no finalize
- objeto em `tmp-imported/` sem finalize não vira linha no banco
- os testes que já existem continuam verdes

REGISTRE em docs/BUGS.md como B34 (o último é B33), com causa raiz, fix e
teste de regressão, no formato das entradas existentes. Branch
`fix/B34-upload-presigned`, base `dev`.

Mostre o diff e espere aprovação antes de aplicar.
```

### Por que "consertar direito" custa mais que parece

O caminho barato seria compressão no cliente: foto de 3 MB vira 300 KB e
passa no 1 MB. Meio dia, e a foto única funciona.

O presigned é mais trabalho porque **move a validação para depois do
upload**, e a validação é a parte que protege. Vale o custo por dois
motivos: é o caminho que o lote vai precisar quando descongelar, e o teto de
15 MB passa a ser real em vez de decorativo.

Vale fazer os dois: presigned resolve o transporte, e comprimir no cliente
continua economizando crédito de IA — modelo de visão reduz a imagem de
qualquer jeito. Mas a compressão pode vir depois, sem bloquear.

---

## Parte 2 — Sprint 4 · Canal de suporte

### Cole isto depois que o B34 estiver em `dev`

```
Sprint 4 — Canal de suporte (lado do usuário) · projeto Zyma (apps/web)

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer
   código. Modo desta sessão: PERGUNTE. Tipo: SaaS/produto próprio · 📱
   mobile · 🛒 pagamento · dado de saúde. Workflow: W2 feature.
   Auto-escalação já disparada: `verificar-seguranca` roda em FULL — o
   corpo do ticket pode conter dado de paciente mesmo com o aviso na tela
   (AGENTS.md, regra 2).

2. Leia, nesta ordem:
   - AGENTS.md, incluindo a seção "Pendências estruturais" (o sprint 3 está
     em stand-by; não construa nada assumindo que a migração em lote existe).
   - docs/specs/SPEC-WEB-SITE.json, sprint 4 completo, mais `data_models`
     (SupportTicket, SupportMessage e os três enums), `api_spec`
     (createSupportTicket, replySupportTicket), a decisão D44,
     `invariantes_que_nao_podem_quebrar` e `convencao_de_avaliacao`.
   - apps/web/app/(app)/ajuda/page.tsx e ajustes/cobranca/page.tsx — os dois
     `mailto:` que esta feature substitui.
   - apps/site/components/contact-form.tsx:167-170 — o aviso de dado de
     paciente que a 4.2 espelha.
   - apps/web/lib/email-templates.ts — os templates branded do B1, que a
     4.3 reusa.

3. Implemente como agente `fullstack-developer`. Respeite file_structure,
   api_spec e data_models. A 4.2 é frontend: siga a `ui_referencia` e o
   `page_structure` da feature; o espelho declarado para listagem com
   filtro em searchParams é app/(app)/encontros/page.tsx — LEIA antes.

4. TRÊS COISAS QUE TRAVAM OUTRAS FRENTES SE FOREM ESQUECIDAS:
   a) Adicionar SupportTicket e SupportMessage à allowlist de
      `apps/admin/scripts/check-admin-access.mjs`. Sem isso o lint do admin
      reprova quando o sprint 3 daquela SPEC for consumi-las.
   b) `/suporte` precisa funcionar com ASSINATURA INATIVA — use
      skipBillingGate, como faz ajustes/perfil/page.tsx:19. É exatamente
      quando a pessoa mais precisa falar com alguém, e hoje o gate de
      billing redireciona toda página de (app).
   c) D47 — ANTES da 4.2, ligue o runner de teste em apps/web (vitest +
      Testing Library), espelhando a configuração que packages/ui já usa.
      Com ele, os acceptance criteria de componente da 4.2 são teste de
      verdade, não verificação manual: estado vazio com CTA funcional,
      dirty state, foco e ARIA. Onde a lógica couber no domínio, prefira
      testar em contracts/core — o runner é para o que só existe no
      componente.
   d) D45 — visibilidade por papel. Adicione o recurso `support` na matriz
      de packages/contracts/src/permissions.ts com as ações
      ['create','read_own','read_all']: ADMIN recebe as três, MEDICO e
      SECRETARIA recebem create e read_own. ADMIN,MEDICO herda read_all
      pela UNIÃO de papéis — não crie caso especial, e cubra isso em
      permissions.test.ts. O filtro vai no `where` de listSupportTickets,
      NUNCA em .filter() no componente. E acesso por URL direta a chamado
      que o papel não vê responde 404, idêntico ao de outro tenant — 403
      confirmaria que o recurso existe.

5. Entregável: chamado aberto em /suporte aparece na lista, a resposta do
   admin chega por e-mail e no sino, e chamado de outro tenant não é
   acessível nem por URL direta.

6. Antes de marcar review, os gates deste sprint precisam ter rodado e
   passado — cada um com seu dono (ver `convencao_de_avaliacao`):
   - `testar-sistema:features` → agente `qa-tester`
   - `testar-sistema:falhas` → agente `qa-tester` (provedor de e-mail fora,
     429 do Resend, autor removido da clínica, RESEND_API_KEY ausente)
   - `verificar-seguranca:full` → agente `security-auditor`
     (o alvo principal é isolamento entre tenants e XSS armazenado no corpo)
   - `conserta-design-ruim` → na 4.2, com `design-review`
   - `acessibilidade` → na 4.2 (tem formulário)

7. Feche com o agente `evaluator` — ele EXECUTA os acceptance criteria com
   evidência e COBRA os gates, mas não roda os gates nem conserta. E com
   `boas-praticas-git-codigo`: branch `feat/web-s4-suporte`, base `dev`,
   conventional commits, PR pelo template com briefing.

Gate vermelho → `corrigir-bugs` e o sprint volta a in_progress. Não marque
done com gate pendente.
```

### P12 foi resolvida — virou D45

Visibilidade **por papel**: MEDICO e SECRETARIA veem só o que abriram;
ADMIN e ADMIN,MEDICO veem todos do tenant. Está na SPEC como decisão D45,
com os testes de isolamento por papel nos acceptance criteria da 4.2.

Duas coisas que a decisão traz junto, e que já estão registradas:

**Um chamado sobre a gestão não pode ser privado da gestão.** "Não consigo
virar profissional de saúde" e "removeram meu acesso" — literalmente os
casos B3 e B11 — estão entre os mais comuns em suporte, e quem abre sabe
que o gestor lê. Numa clínica de três pessoas isso não pesa, e o admin da
Zyma vê tudo de qualquer forma. Mas o canal não serve para escalar *sobre*
quem administra a clínica.

**Duplicata é o custo do outro lado.** Duas secretárias com o mesmo
problema abrem dois chamados, porque nenhuma vê o da outra. Esse custo é da
Zyma — sobra para vocês responderem duas vezes —, não da clínica.

### O que costuma dar errado neste sprint

**O corpo do ticket é texto livre renderizado depois** — é o vetor de XSS
armazenado da feature, e o security gate vai atrás dele. Escapar na
renderização, não sanitizar na entrada (sanitizar na entrada corrompe o que
a pessoa escreveu e ainda deixa passar o que você não previu).

**O e-mail não deve carregar o corpo da resposta.** Leva aviso e link. É
coerente com o produto nunca logar corpo de mensagem, e evita PHI trafegando
por e-mail sem necessidade.

**Falha de e-mail não pode perder a resposta.** O `sendEmail` do
`apps/site` já ensinou essa lição do jeito ruim: o stub retorna `true` sem
enviar. Aqui, se o provedor cair, a notificação in-app continua valendo e a
falha vai para o Sentry — o ticket não some.

**Estado vazio com CTA que funciona.** O B12 foi exatamente isso: botão de
empty state que era `Link` para a própria rota e não fazia nada.

---

## Depois destes dois

O **sprint 1 de `SPEC-ADMIN-OPERACAO`** (`packages/ui/src/table.tsx`) segue
livre e sem pré-requisito — e bloqueia o sprint 6 do web e os sprints 2 a 4
do admin. Vale soltar em paralelo a qualquer momento.

Com o sprint 4 em `done`, o **sprint 3 do admin** (controle do suporte)
destrava.

E continua pendente o commit de documentação: `AGENTS.md`, as SPECs e estes
prompts seguem untracked, com `progress` de dois sprints gravado em arquivo
fora do git.
