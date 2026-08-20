# Regra de acesso a dado clínico

> Trava proativa para a classe de bug que o `/security-review` pegou em quase todo épico clínico (14, 29, 30, 31). Escrita antes do Admin, porque o Admin lê **através de clínicas** — onde o mesmo erro deixa de ser "recepção vê queixa do próprio paciente" e vira "clínica A vê dado da clínica B".
> **Aplica-se a:** todo código que lê dado de paciente. Referencie este arquivo em todo prompt de épico que toque prontuário, encontro, documento ou o Admin.

---

## A regra

**Nenhuma consulta ao banco pode retornar conteúdo clínico sem que o servidor tenha confirmado `can(papel, "prontuario", "read_content")`. Metadado (que existe, quando, quantos) usa `read_content` NÃO — usa `read_metadata`. A checagem é sempre no servidor, nunca escondendo campo na tela.**

RLS não resolve isto. O RLS garante que você só vê dado do **seu tenant** — ele não sabe nada sobre **papéis**. Dentro da mesma clínica, o RLS deixa a SECRETARIA ler o prontuário inteiro; quem tem que barrar é a aplicação. É por isso que o erro passa: o RLS dá uma falsa sensação de "está protegido".

---

## Por que isso não para de acontecer

Sempre do mesmo jeito: alguém escreve uma **consulta nova** que carrega um campo clínico e esquece o gate — porque o gate não está no caminho, está na memória de quem escreve. Os casos reais:

- **Épico 14** — a ficha do paciente carregava `draft` + `entry` (transcrição, prontuário estruturado) sem condição, e a SECRETARIA lia tudo pelo payload.
- **Épico 29** — encontro manual criava sessão sem `Consent`; `getAudioUploadUrl` só checava papel e autoria.
- **Épico 30** — `discardSession` como segunda porta; trava de autoria fail-open.
- **Épico 31** — a aba de procedimentos carregava `queixaPrincipal` para qualquer um que abrisse a ficha.

A rede (`/security-review`) pega todos, mas é reativa. Esta regra é para o erro **não nascer**.

---

## Conteúdo vs metadado — a lista

**Conteúdo clínico (exige `read_content`):**
- `ProntuarioEntry` — o texto da nota assinada, em qualquer campo.
- `ProntuarioDraft` — `transcript`, `structured`, e os campos do prontuário (`queixaPrincipal`, história, exame, hipótese, conduta…).
- O que foi feito num procedimento; resultado de exame.
- Corpo de `Document` (receita, atestado — o conteúdo, não a existência).
- Texto de adendo.
- Áudio da consulta e qualquer chave de storage dele.

**Metadado (basta `read_metadata`):**
- Que um encontro/rascunho **existe**, seu tipo, sua data, seu status.
- Contagens (nº de encontros, nº de rascunhos pendentes).
- Que um documento foi emitido, quando, de que tipo — **sem o corpo**.

**Cadastral (é o recurso `patient`, não `prontuario`):**
- Nome e contato do paciente — a recepção precisa para agendar. Não confunda com conteúdo clínico: "quem vem às 14h" é agenda; "qual a queixa dele" é prontuário.

Na dúvida sobre um campo novo, a pergunta é: *isto revela algo sobre a saúde do paciente?* Se sim, é conteúdo.

### ☠️ A terceira categoria, descoberta em 18/08/2026: o campo de METADADO que carrega texto de ORIGEM EXTERNA

**Campo de erro é metadado pela intenção e conteúdo pelo conteúdo.** `ProntuarioDraft.errorMessage` e `ImportedRecord.extractionError` estavam na lista de metadado — corretamente, pela intenção: "este rascunho falhou" é estado, não saúde. Só que quem os preenchia era `error.message`, e a API do Google **ecoa o payload enviado** no corpo do 400. O ditado clínico voltava para dentro de um campo que o `DRAFT_METADATA` **declarava por escrito** livre de saúde do paciente — e que é servido justamente a quem não tem `read_content`, além de publicado no SSE. Ver **B373** e o sprint 4 da `SPEC-PRE-PENTEST`.

A regra que fica, e que a lista acima não cobria:

> **Campo de metadado alimentado por string de origem que você não controla é CONTEÚDO até prova em contrário.** A classificação segue a origem do texto, não o nome da coluna. Origem não controlada = provedor externo, SDK de terceiro, entrada do usuário, qualquer `error.message` que atravesse uma fronteira de rede.

O que fazer, nas **duas** pontas (uma só não basta):

1. **Escrita** — o campo aceita só **constante nossa**, escolhida por classificação do erro. Nunca interpolação de texto externo. Se a distinção entre falhas importa para quem lê, ela vira **catálogo fechado** (uma constante por classe), não texto livre.
2. **Leitura** — **allowlist** no ponto único de leitura: valor fora do catálogo vira a mensagem genérica. É o que cobre a **linha já gravada** antes do conserto — porque consertar quem escreve resolve o futuro, não o passado.

⚠️ **Allowlist, não blocklist, e não regex.** Não existe padrão que reconheça prosa clínica ou nome de paciente — o `scrub.ts` do Sentry admite isso por escrito, e é por isso que o scrubbing **não** é mitigação aqui. Só dá para afirmar sobre o que se conhece.

⚠️ **Allowlist que achata tudo é trava mal feita.** A primeira versão desta no `extractionError` transformava qualquer valor não-nulo na genérica — e comeu duas mensagens legítimas que diziam ao usuário **o que fazer** ("use 'reprocessar'"). Elas viraram constantes e entraram na lista. Trava de segurança que apaga a instrução de quem está do outro lado troca um problema por outro.

⚠️ **Comentário não é trava.** O docblock que diz "nada aqui revela saúde do paciente" já foi falso uma vez, dentro de um arquivo que o build usa como régua. O que sustenta a afirmação é o teste (`apps/web/test/clinical-access-metadata.test.ts`), não a frase.

---

## Como aplicar no servidor

**1. Gate antes de selecionar conteúdo.** A consulta que traz campo clínico só roda depois do `can(..., "prontuario", "read_content")`. Se o papel não tem, ou a consulta nem acontece, ou ela seleciona só os campos de metadado.

**2. Centralize, para não depender de memória.** Em vez de cada tela montar seu próprio `select`, tenha um ponto único. Padrão sugerido (o agente adapta ao repo):

```ts
// Um só lugar decide o que é "conteúdo clínico".
export const CLINICAL_CONTENT_FIELDS = [
  "queixaPrincipal", "historia", "exame", "hipotese", "conduta",
  "transcript", "structured", /* … */
] as const;

// A consulta de prontuário passa por aqui, sempre.
export function prontuarioSelect(ctx: AppContext) {
  const base = { id: true, createdAt: true, state: true /* metadado */ };
  if (!can(ctx.memberRole, "prontuario", "read_content")) return base;
  return { ...base, ...selectAll(CLINICAL_CONTENT_FIELDS) };
}
```

A regra de ouro: **nenhuma query fora desse helper seleciona campo de `CLINICAL_CONTENT_FIELDS` diretamente.** Isso vira algo que a revisão (e até um lint/grep) consegue cobrar — procurar `queixaPrincipal` no código e conferir que só aparece no helper.

**3. Nunca só na UI.** Esconder a aba ou o botão é UX. Se o dado veio no payload, vazou — o DevTools mostra. A decisão é no servidor.

**4. `include` é uma armadilha.** `include: { draft: { include: { entry: true } } }` traz conteúdo inteiro sem você digitar o nome de um campo clínico sequer. Todo `include` de `draft`/`entry` precisa do mesmo gate.

---

## O caso do Admin — a regra mais forte

O Admin lê **através de todos os tenants**, então ele não roda dentro do `withTenant` — usa o cliente base, **sem RLS**. Isso significa que **cada consulta do Admin é 100% responsável pelo que retorna**: não há rede embaixo.

Por isso o Admin tem uma regra própria, e ela é dura:

**O Admin opera no plano de negócio, nunca no plano clínico.** Ele pode ler: organizações, assinaturas, status, `UsageCounter`, entitlements, contagem de membros, agregados financeiros. Ele **não toca**: `Patient`, `ProntuarioEntry`, `ProntuarioDraft`, `Document`, `ConsultationSession`, nada que seja PHI — **nem conteúdo, nem metadado clínico de paciente identificado.**

Consequências práticas:
- Se uma tela do Admin precisar de uma dessas tabelas clínicas, isso é um **sinal vermelho** — pare e justifique, não é acesso de rotina.
- Métrica de uso ("quantas consultas com IA a clínica X fez") vem do `UsageCounter` (um contador agregado), **nunca** de varrer os encontros da clínica.
- Custo de API por cliente vem do consumo registrado (natureza, quantidade, tenant), **nunca** do conteúdo processado.
- Toda leitura do Admin entra no `AuditLog` do Admin — quem viu o quê, de qual cliente.
- O acesso do Admin é ele próprio um papel/entitlement à parte, resolvido no servidor, e a tabela de entitlements não é escrita por ninguém do app (regra do Épico 21).

Em uma frase: **o Admin enxerga a clínica como cliente pagante, não como prontuário.**

---

## Checklist de revisão (todo diff que lê dado de paciente)

- [ ] A consulta seleciona algum campo de `CLINICAL_CONTENT_FIELDS` (direto ou por `include`)?
- [ ] Se sim, passou por `can(..., "prontuario", "read_content")` **no servidor** antes de rodar?
- [ ] O que só precisa de existência/data/contagem está usando `read_metadata`, não `read_content`?
- [ ] Nome/contato do paciente está tratado como recurso `patient`, não como conteúdo?
- [ ] A checagem está no servidor, e não apenas escondendo elemento na UI?
- [ ] É código do Admin? Então não toca tabela clínica nenhuma — confirmado?
- [ ] Caminho novo que cria/lê um objeto que um caminho antigo também criava (segunda porta)? Herdou as mesmas travas?
- [ ] A trava é fail-closed (`if (!pode) barra`), não fail-open (`if (existe && pode)`)?
- [ ] Algum campo do lado **metadado** recebe string de **origem que não controlamos** (`error.message` de provedor, SDK, entrada do usuário)? Se sim: constante na escrita **e** allowlist na leitura — ver a seção da B373 acima.

---

## Onde isso vale

1. **Todo prompt de épico** que toque prontuário, encontro, documento, exportação ou Admin passa a citar este arquivo na seção de regras.
2. **O prompt do Admin** referencia a seção "O caso do Admin" como restrição dura de DoD, com teste provando que nenhuma query do Admin lê tabela clínica.
3. **A revisão** (humana e `/security-review`) usa o checklist acima.
4. Idealmente, um **lint/grep** que falha se um campo de `CLINICAL_CONTENT_FIELDS` aparece fora do helper — a trava que não depende de ninguém lembrar.
