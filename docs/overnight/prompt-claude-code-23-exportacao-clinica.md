# Épico 23 — Exportação de registro clínico (portabilidade LGPD)

> Branch: `feat/exportacao-clinica` (base: `dev`)
> **Skills:** `conserta-design-ruim`, `design:ux-copy`. Confirme e registre no início do relatório.
> Ao final, rode `/security-review` — este épico move PHI para fora do sistema.

**Por que existe:** hoje o financeiro exporta CSV e XLSX, mas prontuário e documento **não têm nenhuma saída**. Isso é obrigação de portabilidade da LGPD (art. 18) e de acesso (art. 15), e é dependência da tela de cancelamento do Épico 21b — não dá para dizer "recupere seus dados" apontando para o nada. Faça isto **antes** da fatia 3 do 21b.

---

## Duas necessidades distintas — atenda as duas

**A. Portabilidade por paciente** (a obrigação permanente). O paciente pede os dados dele, a clínica exporta o registro daquele paciente. É o caso do dia a dia.

**B. Exportação da clínica inteira** (a saída na hora do cancelamento). A clínica que vai embora leva tudo. Volume grande, com PDFs vindos do S3 — provavelmente assíncrono.

São fluxos diferentes com o mesmo motor de serialização por baixo. Construa o motor uma vez.

---

## Bloco 1 — o que entra no export

Levante no schema o que compõe o registro clínico e monte a lista no relatório antes de codar. O núcleo:

- **Paciente**: dados cadastrais (`Patient`).
- **Prontuário**: as notas assinadas (`ProntuarioEntry`), não os rascunhos intermediários nem a transcrição bruta — decida e justifique. A nota assinada é o registro; o rascunho e o áudio são meio de produção (o áudio, aliás, já é descartado).
- **Documentos**: atestados, receitas etc. (`Document`) — os PDFs, buscados do storage.
- **Consultas**: histórico (`Appointment`).
- **Consentimentos**: `Consent`, com versão e data — é prova de base legal, tem que viajar junto.

**Decisão a registrar:** transcrição bruta e rascunho da IA entram? Argumento para **não**: o registro médico-legal é a nota revisada e assinada pelo médico; o rascunho é material de trabalho. Mas o titular pode ter direito ao dado bruto sob o art. 15. Proponha e **pergunte se tiver dúvida** — é fronteira jurídica, não técnica.

---

## Bloco 2 — formatos

**Dois formatos, propósitos diferentes:**

- **PDF legível por humano** — é o que se entrega ao paciente ou ao próximo médico. Reaproveite o gerador de PDF que já existe para documentos. Cabeçalho da clínica, dados do paciente, notas em ordem cronológica, documentos anexados.
- **Estruturado legível por máquina (JSON)** — é o que atende portabilidade de verdade (art. 18 fala em formato interoperável). Um JSON versionado e documentado já cumpre; **FHIR fica fora deste épico** (é grande, e liga em RNDS — ver `docs/analise-icp-esus-rnds.md`), mas modele o JSON de forma que migrar para FHIR depois não seja recomeço.

O caso B (clínica inteira) empacota tudo num zip: um PDF e um JSON por paciente, mais os PDFs de documentos.

---

## Bloco 3 — segurança (o épico inteiro gira em torno disto)

Export é PHI saindo do sistema. Trate com o mesmo rigor do resto:

**3.1 RBAC.** Quem exporta o quê. Decisão a registrar, com um padrão sugerido:
- Export por paciente: o médico que atende aquele paciente, e a gestão. Recepção **não**.
- Export da clínica inteira: só ADMIN, e provavelmente só no contexto de cancelamento/portabilidade.
- Aplique no **servidor**, via `entitlements()`/`can()` — nunca escondendo no cliente. Foi o padrão dos dois achados críticos do Épico 14.

**3.2 Auditoria.** Todo export entra no `AuditLog`: quem, quando, qual paciente ou clínica, qual formato. O Épico 14 já apontou download de PHI sem trilha como achado — não repita.

**3.3 O artefato gerado também é PHI.** O zip/PDF fica em storage temporário com:
- expiração curta (o link morre em horas, não fica eterno);
- acesso autenticado e escopado ao tenant — nunca URL pública adivinhável (o `dev-storage` do Épico 15 é a lição);
- registro de quando foi baixado.

**3.4 Sem vazamento cross-tenant.** O caso B varre muitos pacientes — garanta que a varredura roda sob `withTenant` e não escapa do tenant em nenhum ponto. Teste com dois tenants.

**3.5 Rate limit.** Export é caro e é vetor de exfiltração. Limite a frequência, especialmente o caso B.

---

## Bloco 4 — a ponte com o cancelamento

O Épico 21b (fatia 3) vai construir a tela de cancelamento e precisa dizer "seus dados estão disponíveis para exportar". Deixe pronto o ponto de entrada que aquela tela vai chamar, e registre no relatório a interface que o 21b deve usar, para as duas metades encaixarem sem retrabalho.

Não construa a tela de cancelamento aqui — só o export e seu ponto de entrada.

---

## Verificação (DoD)

- [ ] Skills disponíveis listadas no início do relatório
- [ ] Lista do que compõe o registro clínico, com a decisão sobre transcrição/rascunho justificada
- [ ] Export por paciente: PDF e JSON, com teste
- [ ] Export da clínica inteira: assíncrono, empacotado, com teste
- [ ] Todo export no `AuditLog`
- [ ] Artefato em storage temporário, com expiração, acesso escopado ao tenant e sem URL pública
- [ ] Teste de isolamento: export de um tenant nunca contém dado de outro
- [ ] RBAC no servidor; recepção não exporta prontuário
- [ ] Rate limit
- [ ] Ponto de entrada para o cancelamento documentado para o Épico 21b
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo
- [ ] `/security-review` no diff
- [ ] Relatório em `docs/overnight/RELATORIO-EXPORTACAO-CLINICA.md`

---

## Fora do escopo

FHIR/RNDS, a tela de cancelamento (é do 21b), exportação de dado financeiro (já existe), IA, admin. Se esbarrar, anote.

**Uma decisão exige o Fabio:** transcrição bruta e rascunho da IA entram no export (Bloco 1)? Pare e pergunte.
