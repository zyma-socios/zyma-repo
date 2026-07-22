# Relatório — Épico 27: exportação FHIR e a ponte para ICP/RNDS

Branch `feat/fhir-export`, base `dev` em `ce76ec5`.

---

## Sinceridade de escopo, primeiro

Este épico produz **recursos FHIR R4 válidos**. **Não é RNDS.** Não há
homologação DATASUS, certificado, consentimento via Conecte SUS nem
terminologia nacional mapeada.

Não esbarrei em nada que exigisse decidir sobre transmissão, certificado ou
homologação — o épico foi executado inteiro dentro do limite que ele mesmo
definiu.

---

## Bloco 1 — FHIR como terceiro formato do mesmo motor

O serializador é **função pura** em `packages/core/src/fhir/bundle.ts`, com
entrada `ClinicalExport` — o registro que o motor do Épico 23 já monta.
**Nenhuma coleta de dado foi duplicada**; o pacote passou a ter três arquivos
saindo da mesma leitura:

```
pacientes/<nome>-<id8>/registro.json       ← formato aberto da Zyma
pacientes/<nome>-<id8>/registro-fhir.json  ← Bundle FHIR R4  (novo)
pacientes/<nome>-<id8>/registro.pdf        ← para ler e imprimir
```

Três formatos porque são três leitores: o JSON é para quem escreve um parser, o
FHIR é para quem já tem um, e o PDF é para a pessoa.

Recursos mapeados: **Organization, Patient, Practitioner, Encounter,
Composition, DocumentReference, Consent**.

**Uma mudança no formato do Épico 23 foi necessária:** o `Practitioner` do FHIR
precisa do registro no conselho, e as notas só carregavam id e nome. O
`ClinicalExport` ganhou `practitioners[]` com `crm`. O CRM é dado profissional
público — consta na receita e no atestado que o sistema já emite.

### Terminologia: o que ficou sem código, e por quê

**Zero códigos de terminologia foram inventados.** Isso é decisão, não
omissão: a Zyma registra a nota em português e **não coleta CID**. Preencher
`coding` com código chutado seria inventar diagnóstico num documento que vai
para outro médico.

`text` sem `coding` é válido em FHIR e é a resposta honesta. Há teste
garantindo que nenhum `coding` aparece no bundle.

O único valor codificado é `Encounter.class = AMB` (ambulatorial), que é
constante do próprio FHIR e não descreve condição de ninguém.

**O que falta para preencher, quando alguém for atrás:**

| Ponto | O que falta | De quem é a decisão |
|---|---|---|
| Diagnóstico (CID-10/11) | Campo de CID na aprovação do prontuário | Produto — hoje não existe na UI |
| Tipo de documento (LOINC) | De-para para ATESTADO / RECEITA / PEDIDO_EXAME | Clínica, não engenharia |
| Seções da nota (LOINC) | Estruturar queixa/história/conduta com código | Produto + clínica |

### Uma extensão, declarada

`urn:zyma:extensao:hash-do-conteudo` no `Composition`: o sha-256 do conteúdo
aprovado. É prova de integridade que existe no banco e não tem lugar no perfil
base do FHIR. É a única extensão do bundle.

Os `system` próprios (`urn:zyma:*`) são declarados como próprios. Inventar um
`system` que se pareça com oficial seria pior que não ter nenhum, porque um
consumidor confiaria nele.

---

## Bloco 2 — nada de promessa que não foi entregue

A UI diz **"FHIR R4, o padrão internacional de troca de dados de saúde"**. Sem
"integrado ao SUS", sem badge RNDS, sem Conecte SUS.

Há teste que falha se as palavras `rnds`, `datasus`, `conecte` ou `sus`
aparecerem no bundle gerado — a promessa não pode vazar nem no dado.

Não invoquei a `design:ux-copy`: a régua aqui era não prometer, e ela veio do
próprio prompt.

---

## Segurança — `/security-review`, nenhum achado

A revisão verificou os sete pontos que eu pedi e passou limpo em todos. Vale
registrar o principal:

**O `prisma.user.findMany` lê a tabela de auth, que NÃO tem RLS** — é o único
ponto do motor fora do escudo. O que garante o isolamento é a **procedência dos
ids**: eles saem de linhas (`ProntuarioEntry`, `Appointment`) já filtradas por
RLS, e `approvedBy` nunca vem de input. Acrescentar `crm` ao `select` alarga as
colunas, não o conjunto de linhas.

Também limpo: o FHIR é **subconjunto** do que o JSON já expunha (na verdade
carrega *menos* — `Encounter.notes` não entra); o escape do Narrative é
completo para contexto de texto; não há zip-slip; e o arquivo novo é
alcançável só pelas mesmas actions guardadas do Épico 23.

Dois testes de banco novos provam o elo do `Practitioner` (31 no total).

---

## Dois bugs REAIS que a revisão encontrou — e um deles era meu, do Épico 23

Nenhum era de segurança. Os dois eram de correção, e os dois estavam
escondidos por testes que passavam à toa.

### 1. O caminho declarado no pacote apontava para arquivo inexistente

O `registro.json` dizia `pacientes/<nome>/documentos/...` enquanto a chave real
no zip era `pacientes/<nome>-<id8>/documentos/...`. O empacotador **reescrevia
a chave do zip e deixava o valor gravado no JSON errado** — e a reescrita era
justamente o que mascarava a divergência.

Passou despercebido no Épico 23 porque ninguém segue caminho de JSON à mão.
Ficou grave agora: o mesmo caminho virou `attachment.url` do FHIR, que um
consumidor **resolve automaticamente**.

> **A causa raiz era a fórmula duplicada em dois arquivos.** Não bastava
> corrigir os dois para o mesmo valor — voltariam a divergir na próxima
> mudança. Extraí `patientFolder()` como fonte única; agora divergir é
> impossível por construção, não por disciplina.

### 2. `Encounter` referenciava um `Practitioner` fora do bundle

`practitioners[]` vinha só de `ProntuarioEntry.approvedBy`, mas o `Encounter`
referencia `appointment.doctorId`. Consulta cancelada, ou médico que não usa o
scribe, gerava **referência pendurada** — o arquivo abre e o link não resolve.

Agora a lista é a união de quem aprovou nota **e** quem atendeu consulta.

### E o meu teste que passava à toa

O teste "toda referência aponta para recurso existente" usava uma fixture com
`doctorId === approvedBy === "usr_1"`. Ou seja, ele verificava uma invariante
que a própria fixture tornava impossível de violar. Corrigido: a fixture agora
usa ids distintos, e o teste só passa se o motor incluir os dois profissionais.

---

## Verificação

**172 testes em `@repo/core`** (16 novos de FHIR) e **31 de banco**.
`lint`, `check-types`, `test` e `build` verdes.

**Verificação de ponta, não só unitária.** Gerei o zip real com o serializador
real e conferi o que sai dentro dele:

```
[ok] recursos: Organization, Patient, Practitioner, Encounter,
     Composition, DocumentReference, Consent
[ok] 11 referências, 0 quebradas
[ok] Narrative: ...PA &lt; 120/80 &amp; sem febre...
[ok] `<` e `&` escapados — o consumidor FHIR não rejeita o recurso
[ok] sem RNDS/DATASUS e sem transcrição/rascunho no bundle
```

O escape do Narrative não é detalhe: "PA < 120" é texto clínico normal, e um
`<` cru quebra o XHTML. Consumidor FHIR não ignora o campo — **rejeita o
recurso inteiro**.

**O que NÃO foi validado:** nenhum validador oficial de FHIR (HL7 Validator,
Inferno) rodou contra o bundle. A conformidade foi verificada por estrutura,
por conferência campo a campo contra o R4 e por teste — mas passar no meu teste
não é o mesmo que passar no validador da HL7. É a primeira coisa a fazer se
alguém for importar isto de verdade.

---

## Bloco 3 — o mapa do que vem depois

### ICP-Brasil — o fast-follow, e é mais valioso que RNDS no curto prazo

**O que o mock já cobre** (`packages/core/src/adapters/mock-signature.ts`,
Épico 5): o fluxo inteiro de ponta a ponta — `SignaturePort` definido, adapter
selecionável por `SIGNATURE_ADAPTER`, o PDF sai com tarja "SEM VALIDADE",
`ProntuarioEntry.signatureId` / `icpSignedAt` gravados, e a UI de assinar já
existe (`signature-panel.tsx`). O adapter BRy (`bry-signature.ts`) está escrito
contra a API real e compila.

**O que falta para o real:**

| Falta | De quem depende |
|---|---|
| `BRY_CLIENT_ID` / `BRY_CLIENT_SECRET` de homologação | **Fabio** — contratação com `comercial@bry.com.br`; conta dev tem 10 créditos grátis |
| Exercitar o adapter contra a API de homologação | Engenharia, depois da credencial |
| Assinatura em nuvem A3 (VIDaaS / BirdID) no "Aprovar e assinar" | Engenharia + escolha de BSP |
| Aceitar certificado próprio do médico | Produto (decidir se suporta) |
| PAdES no PDF e guarda do assinado | Já previsto no port; falta o real |
| Contrato/DPA com o BSP | **Dudu** |

O caminho crítico é **uma credencial**, não código. É por isso que ele é
fast-follow: o resto já está de pé.

### RNDS/FHIR — roadmap

Com os recursos do Bloco 1 prontos, o que **resta** para transmitir:

1. **Homologação no DATASUS** (Portal de Serviços) — prazo externo, não
   estimável por engenharia.
2. **Certificado** para autenticar na API.
3. **Consentimento do paciente via Conecte SUS** — fluxo novo de produto, não
   só técnico: é preciso pedir, registrar e revogar.
4. **Terminologias** — a tabela de "o que ficou sem código", acima. É o item
   que mais depende de decisão clínica, não de engenharia.
5. **Guias de implementação da RNDS** — os perfis nacionais são mais restritos
   que o R4 base; alguns campos que hoje deixamos como `text` passam a ser
   obrigatórios com código.

**Dimensionamento honesto:** os itens 1–3 são dependência externa e jurídica,
sem prazo que eu possa afirmar. O item 4 é decisão de produto. O item 5 é o
único que é trabalho de engenharia puro, e o Bloco 1 já reduziu ele a
mapeamento — não a recomeço, que era exatamente o objetivo.

---

## ⚠️ Pergunta para o Fabio e o Dudu — não é decisão de engenharia

A **RDC ANVISA 1.000/2025** está em vigor desde fevereiro de 2026 e exige
**integração ao SNCR via API** para Notificação de Receita de controlados
(A/B/B2), especiais e de retenção.

**A pergunta:** a Zyma vai atender especialidade que prescreve controlado —
psiquiatria, neurologia, clínica geral com ansiolítico?

- **Se sim**, isso deixa de ser roadmap e vira **requisito regulatório**, com
  módulo próprio de registro no SNCR, e precisa entrar no planejamento antes de
  vender para essas especialidades.
- **Se não**, é preciso que o produto **diga isso** — a UI de receita não pode
  deixar o médico emitir uma notificação de controlado achando que está
  regular.

Hoje o sistema emite receita sem distinguir controlado de comum. Registro como
risco, não como bug: a decisão é comercial e jurídica.

---

## Pendências

1. **Validador oficial de FHIR** não rodou (acima).
2. **`schemaVersion` continua `zyma-clinical-export/1`** embora `practitioners`
   tenha entrado como campo obrigatório. Não quebra nada hoje — a revisão
   confirmou que nada no repositório faz `parse` do formato e que os artefatos
   guardados são zips opacos e expirados. Mas se você publicar o formato para
   um parceiro, aí a versão precisa subir.
3. **O bundle é por paciente**, não da clínica inteira num arquivo só. É o
   comportamento certo (um Bundle com 800 pacientes não é consumível), mas vale
   dizer que não existe "um FHIR da clínica".

`lint`, `check-types`, `test` e `build` verdes. Nada enviado ao `origin`.
