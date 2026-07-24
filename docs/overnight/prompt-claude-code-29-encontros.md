# Épico 29 — "Encontros": tipos de atendimento

> Branch: `feat/encontros` (base: `dev`)
> **Skills:** `conserta-design-ruim`, `design:ux-copy`. Confirme e registre no início do relatório.
> Ao final, rode `/security-review` — mexe no fluxo clínico e na geração de documento.
> Origem: reunião de 23/07. É o maior épico da Onda 3 e a base dos épicos 30 e 31.

Regras globais do repo valem. **Atenção especial ao Épico 14:** a autoria do prontuário é travada no médico que conduziu — não afrouxe isso.

---

## O que entregar

**Renomear "Consultas" → "Encontros"** e permitir que o médico escolha o **tipo** de encontro ao criar, cada tipo com campos e documento próprios:

| Tipo | Campos específicos | Documento gerado |
|---|---|---|
| **Consulta** | (o fluxo atual do scribe) | prontuário/receita/atestado como hoje |
| **Procedimento** | próximos passos | atestado |
| **Exame** | resultados | (registro do exame) |
| **Personalizado** | livre | o médico **escolhe** qual documento gerar |

E **remover a aba "alta"** do paciente — o prontuário passa a ser o registro central (decisão da reunião).

---

## Ordem de construção (o passo a passo)

1. **Contrato (`@repo/contracts`)** — comece aqui, é a fundação:
   - `EncounterType` (enum: `CONSULTA | PROCEDIMENTO | EXAME | PERSONALIZADO`).
   - Schemas Zod dos campos por tipo (resultados, próximos passos, seleção de documento).
   - O mapa tipo → documento(s) permitido(s).
2. **Banco (`@repo/db`)** — o modelo de sessão/encontro (`ConsultationSession`) ganha o campo `type` e os campos por tipo. Como há dado por tipo, avalie um campo estruturado (JSON validado por Zod na fronteira, padrão que o repo já usa) em vez de dezenas de colunas. **Migration versionada + RLS** — nunca `db push`. Se o rename exigir mudar enum/rota, planeje a migração de dado (encontros existentes viram `CONSULTA`).
3. **Domínio (`@repo/core`)** — a regra de "que documento cada tipo gera" e qualquer validação de campo por tipo, como função pura testável.
4. **Ação de servidor (`apps/web/lib/actions`)** — criar/editar encontro com tipo e campos; gerar o documento certo por tipo. Mantém `requireAppContext` + RBAC + `withTenant` + AuditLog. **Preserve a trava de autoria do Épico 14.**
5. **Interface (`apps/web`)** — renomear labels e a rota/nav para "Encontros"; seletor de tipo na criação; formulário específico por tipo; para Personalizado, o seletor de documento. Remover a aba "alta".
6. **Verificação** — `lint`/`types`/`test`/`build`; `/security-review`; e conferir que encontro antigo ainda abre (migração de dado).

---

## Cuidados

- **Rename com cuidado:** "Consultas" aparece em rota, nav, título de aba (template `%s | Zyma`), breadcrumb e copy. Troque a **exibição** para "Encontros"; mudar identificador interno (enum, nome de rota) exige migração e mais risco — decida e registre o que mudou de fachada e o que mudou de fato.
- **Não quebre o scribe:** o tipo `CONSULTA` é o fluxo de gravação/IA atual. Os outros tipos podem não usar IA — trate isso (procedimento/exame provavelmente são manuais).
- **Franquia de IA (Épico 21):** só o tipo que usa IA debita franquia. Confirme que procedimento/exame manual não consome.
- Documento gerado segue o padrão de `Document` (imutável, com o disclaimer de "não substitui NFS-e"/receita comum).

## Verificação (DoD)

- [ ] Skills listadas no início do relatório
- [ ] "Consultas" exibido como "Encontros" em toda a UI
- [ ] Quatro tipos criáveis, cada um com seus campos
- [ ] Documento correto por tipo; Personalizado deixa o médico escolher
- [ ] Aba "alta" removida
- [ ] Encontros antigos migrados para `CONSULTA` e ainda abrindo (teste)
- [ ] Autoria do prontuário (Épico 14) intacta
- [ ] Franquia de IA só debita no tipo que usa IA (teste)
- [ ] `lint`/`types`/`test`/`build` verdes; `/security-review` rodado
- [ ] Relatório em `docs/overnight/RELATORIO-ENCONTROS.md`

## Fora do escopo

Anamnese dirigida e adendo (Épico 30), estoque (Épico 31), IA nova, ICP. Se precisar de decisão de produto sobre um tipo, **pare e pergunte**.
