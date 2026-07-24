# Épico 30 — Prontuário: anamnese dirigida, adendo e cancelamento

> Branch: `feat/prontuario-anamnese` (base: `dev`, **depois** do Épico 29)
> **Skills:** `conserta-design-ruim`, `design:ux-copy`. Confirme e registre no início do relatório.
> Ao final, rode `/security-review`.
> Origem: reunião de 23/07.

---

## O que entregar

**1. Anamnese dirigida.** Um botão no prontuário que abre um formulário de perguntas padronizadas, para o médico preencher a triagem rápido. Além do modelo padrão, o médico **cria os próprios modelos**.

**2. Imutabilidade por adendo.** Depois de 30 minutos (ou após a assinatura), o prontuário **não aceita mais edição direta**. Correção posterior entra como **adendo assinado**, preservando o texto original. Decisão já tomada — o CFM prevê retificação por adendo, não apagamento.

**3. Cancelamento de encontro.** Tratar os casos de borda: cancelar um encontro **com** prontuário preenchido e **sem** prontuário preenchido. Hoje o comportamento não está claro.

---

## Ordem de construção (o passo a passo)

1. **Contrato (`@repo/contracts`)**:
   - Schema do **modelo de anamnese** (perguntas, tipo de resposta) — padrão do sistema + modelos da clínica.
   - Schema do **adendo** (texto, autor, data, vínculo com o registro original).
   - Schema/enum dos **motivos e estados de cancelamento**.
2. **Banco (`@repo/db`)**:
   - Modelo `AnamneseTemplate` (por clínica + seed do padrão).
   - Modelo de **adendo** ligado ao `ProntuarioEntry`.
   - Campo/estado de **bloqueio** do prontuário (quando travou).
   - **Migration versionada + RLS.** Nunca `db push`.
3. **Domínio (`@repo/core`)**:
   - Regra dos **30 minutos** → depois disso, edição vira adendo. Função pura, com teste (inclusive a borda exata dos 30 min).
   - Máquina de estados do **cancelamento** (com/sem prontuário).
4. **Ação de servidor (`apps/web/lib/actions`)**:
   - CRUD de modelo de anamnese (RBAC: quem cria modelo).
   - Adicionar adendo (só o autor do prontuário — trava do Épico 14).
   - Cancelar encontro tratando os dois casos, com AuditLog.
5. **Interface (`apps/web`)**:
   - Botão de anamnese dirigida + formulário + editor de modelo.
   - Fluxo de adendo (quando o prontuário está travado, a UI oferece "adicionar adendo", não "editar").
   - Diálogo de cancelamento que explica o que acontece com o prontuário em cada caso.
6. **Verificação** — `lint`/`types`/`test`/`build`; `/security-review`; e conferir que **o adendo entra na exportação** (Épico 23) — senão o registro exportado fica incompleto.

---

## Cuidados jurídicos (já decididos, não reabra)

- **Adendo, não edição.** O original nunca é sobrescrito nem apagado. O advogado vai confirmar só o **prazo/regra** da retificação — o desenho está fechado.
- **Autoria (Épico 14):** só quem conduziu o encontro adiciona adendo ao próprio prontuário.
- **Cancelamento com prontuário preenchido:** decida a política e **registre** — o prontuário de um encontro cancelado provavelmente deve ser **preservado** (é registro clínico), não apagado. Se tiver dúvida, pare e pergunte.

## Verificação (DoD)

- [ ] Skills listadas no início do relatório
- [ ] Anamnese dirigida com modelo padrão + modelos do médico
- [ ] Prontuário trava após 30 min; correção só por adendo assinado (teste da borda)
- [ ] Adendo preserva o original e entra na exportação (teste)
- [ ] Cancelamento tratado nos dois casos, com política registrada
- [ ] Autoria (Épico 14) intacta
- [ ] `lint`/`types`/`test`/`build` verdes; `/security-review` rodado
- [ ] Relatório em `docs/overnight/RELATORIO-PRONTUARIO-ANAMNESE.md`

## Fora do escopo

Estoque (Épico 31), ICP real, IA nova. Assinatura ICP do adendo fica para quando o ICP entrar — por ora o adendo é assinado no modelo atual.
