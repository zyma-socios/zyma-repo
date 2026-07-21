# Relatório — Épico 23: exportação de registro clínico (LGPD art. 18)

Branch `feat/exportacao-clinica`, base `dev` em `c3dfce2`. Commit `b85425a`.

Fecha a pendência nº 2 do relatório do Épico 21b — a que ficava gritante na
tela de cancelamento, onde o texto mandava pedir a exportação pelo contato da
Zyma.

---

## A decisão que você travou, e o que ela mudou

Perguntei o escopo antes de escrever qualquer linha e você respondeu **"só a
nota assinada"**. Foi a decisão mais estruturante do épico:

- **Entra:** cadastro do paciente, consultas, **notas de prontuário
  assinadas**, documentos emitidos (o PDF, preferindo a versão com assinatura
  ICP) e consentimentos com versão e data.
- **Não entra:** transcrição bruta e rascunho da IA.

E o export **declara as próprias omissões**, num campo `omissions` do JSON e
numa seção do PDF. Um export que não diz o que deixou de fora é pior que um
incompleto: quem recebe precisa saber que existiu rascunho, que ele não veio, e
por quê.

---

## Um motor, dois fluxos

O prompt pedia isso explicitamente e é o que sustenta o resto: `buildPatientRecord()`
é escrito **uma vez**, em `apps/web/lib/clinical-export.ts`. A portabilidade do
paciente e a saída da clínica chamam o mesmo código.

O formato é deliberadamente **próximo de recurso FHIR** — `resourceType`, `id`
opaco preservado, datas ISO 8601, `schemaVersion` no topo — para que migrar
para FHIR de verdade depois não seja recomeço. FHIR completo ficou fora: é
grande e liga na RNDS, não cabia aqui.

O pacote sai assim, igual nos dois casos:

```
LEIA-ME.txt
pacientes/<nome>-<id8>/registro.json     ← formato aberto (art. 18)
pacientes/<nome>-<id8>/registro.pdf      ← o mesmo, legível por humano
pacientes/<nome>-<id8>/documentos/*.pdf  ← receitas, atestados, laudos
```

O sufixo `-<id8>` na pasta não é enfeite: dois pacientes homônimos colapsariam
na mesma pasta e um sobrescreveria o outro **silenciosamente**, que é o pior
jeito de perder prontuário.

Exportar só JSON seria cumprir a lei e falhar com a pessoa. Por isso o PDF vai
junto, e ele percorre o conteúdo estruturado de forma genérica — assim uma nota
antiga com campos diferentes não some da folha.

---

## Quem pode exportar — a regra que mais restringe

| Escopo | Exige | Na prática |
|---|---|---|
| Um paciente | `prontuario:read_content` | só MEDICO |
| Clínica inteira | `read_content` **E** `billing:manage` | médico que também administra |

O segundo caso merece explicação. A exportação do acervo aparece no
cancelamento, e quem cancela é ADMIN — liberar para ADMIN seria o natural. E
seria um furo: a matriz do Épico 14 nega conteúdo clínico ao gestor em toda
outra tela, e um zip com o prontuário de **todos** os pacientes não pode ser a
exceção. Numa clínica SOLO o dono é `ADMIN,MEDICO` e nada muda.

**O beco que isso cria, e como fechei:** um ADMIN puro cancela, lê "exporte
nesta página" e não veria card nenhum. Em vez de deixar assim, a página mostra
um bloco explicando **quem** consegue gerar e por quê. Dizer "não" sem dizer o
caminho é a mesma coisa que sumir.

---

## O erro fácil que quase passou

As actions chamam `requireAppContext({ skipBillingGate: true })`. Sem esse
`skip`, o gate de assinatura redireciona para `/ajustes/cobranca` — e a
exportação morreria **exatamente quando é indispensável**: depois que a
assinatura cai. O diálogo de cancelamento manda exportar antes de sair; sem o
skip, seria "leve seus dados" numa tela que bloqueia levar os dados.

Legalmente também não havia escolha: o art. 18 não tem cláusula de
adimplência, e a guarda de 20 anos da Resolução CFM 1.821/2007 sobrevive à
assinatura, então o acesso ao próprio registro tem que sobreviver junto.

Achei isso conferindo o próprio código depois de escrevê-lo, não pela revisão.

---

## O artefato some do bucket

Um zip do acervo é o **pior raio de alcance do sistema num arquivo só**. Então:

- cada pacote ganha linha em `ClinicalExportJob` com `expiresAt` — **inclusive
  o de paciente**, que nem tem tela de acompanhamento. O motivo não é UI: só o
  que tem linha é expurgado depois. Sem ela, cada exportação deixaria um zip
  com prontuário dentro, para sempre;
- `purgeExpiredArtifacts` apaga o objeto **antes** de marcar `EXPIRADA`. Na
  ordem inversa, uma falha de rede deixaria zip órfão sem ninguém para
  reclamá-lo;
- link presigned de 15 minutos, chave sempre sob `exports/<tenantId>/`;
- `AuditLog` em toda exportação **e em todo download**.

Isso veio da revisão de segurança: eu tinha escrito no schema que o artefato
"deve ser apagado do bucket" e não tinha implementado nada que apagasse.

---

## `/security-review`

Rodei sobre os arquivos do épico. **Nenhum achado de controle de acesso.** O
que a revisão verificou e passou limpo:

- isolamento na varredura, incluindo o caminho `ProntuarioDraft → appointment →
  patientId` (que é por onde um `where` esquecido vazaria) e o `prisma.user`
  sem RLS para nome do autor, cujos ids vêm de linhas já escopadas;
- RBAC nas quatro actions, uma a uma, incluindo o caso do `ADMIN,MEDICO`
  rebaixado para `ADMIN` — `getClinicExportUrl` revalida os dois papéis a cada
  chamada, não só ao pedir;
- zip-slip: `sanitizeFileName` colapsa tudo fora de `[a-zA-Z0-9._-]`, e nenhum
  segmento pode virar `..` porque todos levam sufixo de id;
- injeção de chave de storage: todo `pdfKey` do sistema é construído no
  servidor com prefixo de tenant — conferi os quatro pontos de escrita;
- autenticação do worker: assinatura QStash amarrada à URL correta, então uma
  mensagem assinada para `/api/worker/scribe` não vale aqui;
- IDOR no `jobId`: `findFirst` dentro de `withTenant`, id de outra clínica
  devolve `null`.

O único achado (baixo) foi o do artefato que nunca era apagado — corrigido
acima, com o escopo novo na tabela e teste cobrindo.

---

## Testes

`packages/db/test/clinical-export.test.ts` — 10 testes contra o Neon, com
**duas clínicas espelhadas**. Tenant único esconde `where` esquecido; duas
clínicas com dados iguais não escondem.

```
✓ listar pacientes devolve só os do tenant
✓ pedir o paciente da OUTRA clínica pelo id não devolve nada
✓ as notas assinadas do outro tenant são invisíveis
✓ os rascunhos do outro tenant não entram pelo caminho do relacionamento
✓ os documentos do outro tenant são invisíveis
✓ uma clínica não enxerga o job da outra
✓ não dá para criar job carimbado com o tenant alheio (WITH CHECK)
✓ o pacote de PACIENTE não aparece como o último job da clínica
✓ vencido é achável para expurgo, e o não-vencido fica de fora
✓ o job nasce PENDENTE e só um claim condicional o move
```

Total: **29 testes de banco**. `lint`, `check-types`, `test` e `build` verdes.

### Verificação de verdade do artefato

Não me contentei com "compila". Rodei um harness com o renderizador e o zip
reais, contra um registro com acento, apóstrofo, cirílico e emoji — que é
exatamente onde a fonte WinAnsi do `pdf-lib` estoura:

```
[ok] PDF: 2322 bytes, magic = "%PDF-", com %%EOF
[ok] zip: 3642 bytes, 3 entradas
[ok] round-trip preserva "José Antônio Gonçalves d'Ávila"
[ok] as omissões viajam declaradas no JSON
[ok] o PDF sai do zip byte a byte igual
```

---

## O que NÃO foi feito, e o que precisa de você

**A UI não foi vista em tela.** O painel de preview não pinta (limitação
conhecida desde o Épico 16). Validei por tipos, lint, build, testes de banco e
o harness acima.

**O fluxo assíncrono não rodou ponta a ponta.** O worker está tipado, compila e
copia a autenticação do worker do scribe, mas **não disparei um export de
clínica real** — precisaria de uma clínica com volume e do QStash ligado. O
caminho síncrono (por paciente) é o que está exercitado.

**Regra de ciclo de vida no bucket — item para você.** O expurgo pela aplicação
cobre o caso normal, mas ele roda de carona nas leituras de status: se ninguém
abrir a tela, o objeto vencido espera. Uma regra de lifecycle no S3 sobre o
prefixo `exports/` (1 dia) é a rede de baixo, e não custa nada. Vale considerar
**bucket separado** para `exports/`, com política mais apertada que a do áudio.

**`readObject` novo no `StoragePort`.** O adapter de dev já tinha; o do S3
ganhou agora, com `NoSuchKey` tratado como "arquivo ausente" em vez de erro —
documento cujo PDF sumiu entra no JSON com `file: null` em vez de derrubar o
export inteiro.

**Nada foi enviado ao `origin`.**

---

## Pendências herdadas que continuam abertas

1. Rodar `node scripts/stripe-setup.mjs` com a chave **live**.
2. Nada exercitado contra o Stripe real no fluxo de downgrade.
3. `--input-border` reprova WCAG 1.4.11 — endereçado no Épico 25.
