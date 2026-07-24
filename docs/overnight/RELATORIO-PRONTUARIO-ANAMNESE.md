# Épico 30 — Prontuário: anamnese dirigida, adendo e cancelamento

**Branch:** `feat/prontuario-anamnese` (base: `dev`, depois do Épico 29)
**Origem:** reunião de 23/07/2026.

## Skills usadas

- **`conserta-design-ruim`** — auditoria mobile dos três fluxos novos (rolagem interna do
  diálogo de anamnese, teclado numérico, ausência de scroll lateral a 375px).
- **`design:ux-copy`** — o aviso do cancelamento, a explicação da trava e o texto que diz
  que o adendo é permanente. Nestas telas a copy **é** o recurso: as consequências são
  irreversíveis e o usuário decide pelo texto.

## Resumo

O prontuário aprovado ganhou uma janela de 30 minutos para correção direta e, depois dela,
fecha: correção passa a ser por adendo, que preserva o original. A anamnese dirigida entra
como ferramenta de entrada — as respostas escrevem nos campos canônicos que o médico já
revisa. O cancelamento de encontro passou a tratar os dois casos de borda, com o destino do
prontuário explicado **antes** de confirmar.

`lint`, `check-types`, `test`, `build` verdes. Security review rodada: **dois achados,
ambos meus e ambos corrigidos** (§6).

---

## 1. Trava de 30 minutos e adendo

**A janela não existia antes.** Aprovar fechava na hora (`readOnly = !!approved`). Agora:

| Momento | O que a tela oferece |
|---|---|
| Rascunho | Editar e aprovar (como sempre) |
| Aprovado, < 30 min | Editar direto — salva na `ProntuarioEntry` e recalcula o hash |
| Aprovado, ≥ 30 min | **Só adendo** — campos somem, entra o painel de retificação |
| Assinado por ICP | **Só adendo**, na hora, mesmo dentro dos 30 min |

**A borda exata está testada nos dois lados**: aos 29:59,999 edita; aos 30:00,000 em ponto
é adendo. Escolhi o fechado (`>=`) porque "depois de 30 minutos não aceita mais" é uma
promessa sobre prazo, e prazo de registro médico-legal se resolve a favor da trava.

**ICP vence o relógio** porque um PDF assinado digitalmente e um conteúdo que ainda muda são
incompatíveis — a assinatura passaria a atestar um texto que não é o assinado.

**O relógio corre no cliente**, com `setInterval` de 15s, usando **a mesma função pura** que
a action consulta. Sem o tick, o médico veria campos editáveis depois do prazo e só
descobriria no erro do servidor; com duas implementações, tela e servidor discordariam.

**Adendo é imutável por construção**: não existe schema de editar nem de apagar adendo, e a
FK é `ON DELETE RESTRICT` — o banco recusa apagar prontuário que tenha adendo. Corrigir um
adendo é escrever outro, e a tela diz isso antes de registrar.

## 2. Anamnese dirigida

**Não é registro paralelo.** Cada pergunta declara em que campo canônico do prontuário a
resposta aterrissa; preencher compõe texto nos campos que o médico já revisa e aprova.

A alternativa — guardar respostas numa tabela e mostrá-las ao lado — criaria um segundo
lugar onde mora informação clínica: exportação, FHIR e PDF teriam que aprender a ler os
dois, e no dia em que um esquecesse, o registro exportado sairia incompleto. É exatamente o
defeito que o DoD deste épico manda evitar para o adendo.

Quatro tipos de resposta: texto livre, sim/não, escolha entre opções e número (com unidade).
O modelo padrão **Triagem geral** é semeado por clínica (`system: true`, não editável nem
removível) e é curto de propósito: formulário de trinta perguntas não é preenchido durante o
atendimento, e formulário que ninguém preenche é pior que nenhum. A clínica cria os próprios
por cima.

Duas decisões de composição, testadas:

- **acrescenta, nunca sobrescreve** — quem já digitou meia nota e aplica a anamnese não
  perde o que escreveu. O pior caso é repetição visível, não perda silenciosa;
- **resposta em branco não vira linha** — "Tem alergia: " no prontuário é pior que campo
  ausente: parece que foi perguntado e a resposta era nada.

## 3. Cancelamento — política registrada

| Caso | O que acontece |
|---|---|
| **COM** prontuário aprovado | O prontuário é **PRESERVADO**. O encontro fica cancelado, com motivo. Correção de conteúdo, por adendo. |
| **SEM** prontuário aprovado | O rascunho é **descartado** e não entra no histórico. |

**Por quê:** prontuário aprovado é registro clínico do que aconteceu com o paciente, e o CFM
prevê retificação por adendo, não apagamento. Cancelar o encontro registra que o atendimento
não se concretizou — não apaga a história. Rascunho, ao contrário, nunca foi assinado por
ninguém: guardá-lo criaria um acervo de textos não revisados com aparência de prontuário.

O aviso vem **antes** dos campos no diálogo, com fundo de alerta, porque é a informação que
muda a decisão. E sai da mesma função que o servidor usa para decidir — tela e servidor não
podem contar histórias diferentes sobre o destino de um prontuário. Há teste garantindo que
o aviso **nunca promete apagar** prontuário aprovado.

Motivo é obrigatório (`OUTRO` exige descrição) e vai para o `AuditLog` junto com
`prontuarioPreservado` — é o que responde depois "cadê o registro daquele encontro
cancelado?".

## 4. O adendo entra na exportação

Item do DoD que é fácil esquecer, feito nos **dois** formatos:

- **JSON do Épico 23** — `addenda[]` em cada `ClinicalNote`, com texto, data e autor. O
  `content` original segue intocado ao lado: é essa a diferença entre adendo e edição.
- **Bundle FHIR do Épico 27** — cada adendo vira uma **seção da mesma Composition**, depois
  das seções do conteúdo aprovado. Não é recurso separado porque adendo é retificação
  daquela nota e só se lê junto dela.

O autor do adendo entrou no mapa de `Practitioner`. Sem isso viraria referência pendurada —
o defeito que a revisão do Épico 27 consertou.

## 5. Interface

- **Painel de adendo** substitui os campos quando o prontuário fecha, com a explicação certa
  para cada causa (prazo ou ICP) e a lista de adendos já registrados, com data e autor.
- **Contagem regressiva** no cabeçalho durante a janela: "você ainda pode corrigir direto por
  N min". A pessoa precisa saber que há prazo **antes** de ele passar.
- **Diálogo de cancelamento** com o aviso por caso.
- **Anamnese** num diálogo com rolagem interna (40 perguntas não cabem na tela) e o campo
  numérico com `inputmode="decimal"` — teclado certo no celular, que é onde a triagem é
  preenchida.
- O texto do diálogo de aprovação foi corrigido: dizia que o prontuário ficava imutável e
  "não pode ser editado". Agora explica a janela e o adendo.

Uma correção que a mudança expôs: `DocumentsPanel`, assinatura e compartilhamento usavam
`readOnly` como sinônimo de "aprovado". Com a janela, deixaram de ser a mesma coisa — usar
`readOnly` esconderia os documentos justamente nos primeiros 30 minutos, que é quando o
médico costuma emiti-los. Passaram a usar `!!approved`.

## 6. Security review — dois achados, ambos corrigidos

### Medium · `discardSession` era uma segunda porta

`cancelEncounter` implementa a política, mas `discardSession` (o "descartar" da tela de
gravação) continuava marcando o rascunho como `DESCARTADO` **sem olhar se já existia
`ProntuarioEntry`**. Na tela isso não acontece — sessão aprovada redireciona para a revisão
—, mas server action é endpoint HTTP: dava para contornar a política inteira por ali.
Corrigido com trava explícita e mensagem que aponta o caminho certo.

### Medium · trava de autoria fail-**open**

A primeira versão que escrevi era `if (session && session.professionalId !== ctx.userId)`.
Prontuário cujo rascunho não tivesse sessão ficaria editável por **qualquer** profissional da
clínica. Hoje todo rascunho nasce com sessão, e é justamente por isso que o buraco passaria
despercebido — até alguém criar um caminho que gere rascunho sem sessão. Trocado por
`denyIfNotAuthor`, fail-closed: sem sessão não há como provar quem conduziu, e a resposta
para "não sei de quem é" é não.

**Limpo nos demais pontos:** RLS das tabelas novas (verificada no banco: `enable=true
force=true policies=1`, e leitura sem tenant devolve 0 linhas); `applyAnamnese` revalida com
Zod o JSON vindo da coluna (JSON de coluna é promessa, não tipo) e só aceita rascunho não
aprovado; modelo `system` protegido contra edição e remoção; XSS coberto (React escapa, e o
FHIR usa o mesmo helper de XHTML das outras seções).

## 7. Verificação

```
pnpm turbo lint check-types test   → 17 tasks, 17 successful
pnpm turbo build                   → 3 tasks, 3 successful
```

- **24 testes novos**: 13 da trava e do cancelamento (com a borda exata), 11 da composição da
  anamnese, mais um no Bundle FHIR provando que o adendo chega lá com data e autor.
- **Banco**: migration versionada com RLS na mesma migration; verificado depois de aplicar.
- **Interface**: os três fluxos conferidos por andaime temporário (removido antes do commit).
  Painel de adendo nos dois motivos de trava e nos dois papéis; os dois avisos de
  cancelamento; os quatro tipos de resposta da anamnese, incluindo `inputmode=decimal`. Sem
  scroll lateral a 375px.

### Limitação honesta

A única conta de QA é SECRETARIA, que não conduz encontro, e o banco de dev tem zero
`ConsultationSession`. **Nada foi exercitado ponta a ponta com dado real**: não aprovei um
prontuário, não esperei os 30 minutos passarem, não registrei um adendo de verdade nem
exportei um pacote com adendo dentro. A regra de tempo está coberta por teste unitário nos
dois lados da borda, e a composição e o Bundle idem — mas o caminho completo numa conta de
médico continua por fazer, e é o que eu rodaria antes do teste interno.

## 8. Fora do escopo

- **Editor de modelos de anamnese**: as actions existem (`saveAnamneseTemplate`,
  `deleteAnamneseTemplate`, com o `system` protegido), mas **a tela de CRUD não foi feita**.
  Hoje a clínica usa o modelo padrão; criar os próprios exige a tela. É o que falta para
  fechar o item "o médico cria os próprios modelos" do DoD.
- Estoque (Épico 31), ICP real e IA nova: não tocados.
- Assinatura ICP do adendo fica para quando o ICP entrar, como o prompt define.
- O **prazo** de 30 min vive num único lugar (`PRONTUARIO_EDIT_WINDOW_MIN`) porque o advogado
  ainda vai confirmá-lo.

## Arquivos

| Camada | Arquivo |
|---|---|
| Contrato | `contracts/src/anamnese.ts` (novo), `clinical-export.ts` |
| Banco | `schema.prisma` + `migrations/20260724011701_anamnese_addendum_cancel/` |
| Domínio | `core/src/prontuario/lock.ts`, `anamnese.ts` (+ testes), `fhir/bundle.ts` |
| Servidor | `lib/actions/prontuario.ts` (novo), `actions/scribe.ts`, `lib/anamnese.ts`, `lib/clinical-export.ts` |
| Interface | `scribe/addendum-panel.tsx`, `anamnese-dialog.tsx`, `cancel-encounter-dialog.tsx` (novos), `review-client.tsx`, página de revisão |

Nenhuma variável de ambiente nova.
