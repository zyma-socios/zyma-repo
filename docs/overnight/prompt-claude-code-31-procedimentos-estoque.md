# Épico 31 — Procedimentos e estoque integrado ao financeiro

> Branch: `feat/procedimentos-estoque` (base: `dev`, **depois** dos Épicos 29 e 30)
> **Skills:** `conserta-design-ruim`, `design:ux-copy`. Confirme e registre no início do relatório.
> Ao final, rode `/security-review`.
> Origem: reunião de 23/07.

---

## O que entregar — em duas fases, de propósito

O estoque com baixa automática é maior do que parece (o próprio grupo hesitou na reunião). **Não faça tudo de uma vez.** Fatie:

**Fase 1 — Estoque + procedimentos, baixa manual.**
- Aba de **procedimentos no paciente** (localizar e acompanhar o que já foi feito).
- Cadastro de **insumo** (nome, unidade, saldo, custo).
- **Baixa manual** de insumo, que reflete no financeiro (o consumo vira despesa/custo).

**Fase 2 — Baixa automática (só depois da Fase 1 mergeada e testada).**
- Ligar cada **tipo de procedimento** aos insumos que consome.
- Ao registrar o procedimento (Épico 29), dar **baixa automática** no estoque e lançar o custo no financeiro.

Se a Fase 1 já ocupar o épico, entregue a Fase 1 inteira e correta e **pare** — a Fase 2 vira épico próprio. É melhor uma fase sólida que duas pela metade.

---

## Ordem de construção (o passo a passo)

1. **Contrato (`@repo/contracts`)**:
   - `Insumo` (nome, unidade, custo).
   - `MovimentoEstoque` (entrada/saída, quantidade, motivo, vínculo).
   - (Fase 2) mapa procedimento → insumos consumidos.
2. **Banco (`@repo/db`)**:
   - Modelos `Insumo` e `MovimentoEstoque`. **Saldo é derivado** dos movimentos (mesmo princípio do saldo de conta no financeiro — não guarde saldo como campo mutável).
   - **Migration versionada + RLS** (as duas tabelas têm `tenantId`). Nunca `db push`.
3. **Domínio (`@repo/core`)**:
   - Cálculo de **saldo** a partir dos movimentos.
   - Regra da **baixa** e como ela vira custo no financeiro.
   - Função pura, com teste (saldo, baixa que zera, baixa negativa bloqueada).
4. **Ação de servidor (`apps/web/lib/actions`)**:
   - CRUD de insumo, baixa manual, (Fase 2) baixa automática no fechamento do procedimento.
   - RBAC: quem mexe em estoque (provavelmente ADMIN e quem tem gestão financeira); AuditLog em toda movimentação.
   - Integração com o financeiro pelo caminho que já existe (categoria de despesa — reuse "medicamento"/"equipamento" do Épico 28).
5. **Interface (`apps/web`)**:
   - Tela de estoque (lista de insumo, saldo, baixa).
   - **Aba de procedimentos no paciente**.
   - Indicador de estoque baixo.
6. **Verificação** — `lint`/`types`/`test`/`build`; `/security-review`; teste de isolamento por tenant (estoque de uma clínica nunca aparece em outra).

---

## Cuidados

- **Saldo derivado, nunca mutável** — igual ao financeiro. Guardar saldo como número que você incrementa é a origem clássica de estoque que "desbate".
- **RBAC:** estoque e custo são informação de gestão. Aplique no servidor, não escondendo na UI (padrão dos achados do Épico 14).
- **Não force o estoque em quem não quer** — é opcional. Uma clínica que não usa insumo não deve ser obrigada a cadastrar nada.
- A integração com o financeiro reusa o ledger v2 (Épico 12) e as categorias do Épico 28 — não crie um segundo sistema financeiro paralelo.

## Verificação (DoD)

- [ ] Skills listadas no início do relatório
- [ ] Aba de procedimentos no paciente
- [ ] Cadastro de insumo com saldo derivado dos movimentos (teste)
- [ ] Baixa manual refletindo no financeiro
- [ ] (Se Fase 2) baixa automática ao registrar procedimento
- [ ] Isolamento por tenant testado
- [ ] RBAC no servidor; AuditLog em toda movimentação
- [ ] `lint`/`types`/`test`/`build` verdes; `/security-review` rodado
- [ ] Relatório em `docs/overnight/RELATORIO-PROCEDIMENTOS-ESTOQUE.md`, dizendo qual fase entrou

## Fora do escopo

Odontograma (adiado na reunião até a base odonto crescer), IA, ICP, DeepSeek. Se a Fase 2 crescer demais, vira épico próprio.
