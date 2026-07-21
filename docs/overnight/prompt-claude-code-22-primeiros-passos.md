# Épico 22 — Checklist de primeiros passos

> Branch: `feat/primeiros-passos` (base: `dev`, **depois** do Épico 21)
> **Skills:** `conserta-design-ruim`, `design:ux-copy`, `anima-ai`. Confirme quais estão disponíveis e registre no início do relatório.

Quem chega pela primeira vez não sabe usar o app, e a configuração inicial é real: equipe, preço por tipo de consulta, contas e categorias financeiras, regras de repasse, calendário, CRM para emitir documento. Hoje o único apoio é o texto dos estados vazios — que some exatamente quando o usuário começa a ter dúvida de verdade.

Referência mental: o checklist de configuração de conta do Stripe. Persistente, progressivo, não bloqueante.

---

## 1. A decisão de design que define tudo

**Derive o estado do dado real, não de "o usuário clicou em concluído".** Cada passo é uma consulta ao que já existe: há mais de um membro? há preço configurado? há conta financeira? já houve consulta concluída?

É mais trabalhoso e é o que faz o recurso não mentir. Checklist marcado à mão desatualiza no primeiro import, quando outra pessoa da clínica configura, ou quando alguém desfaz algo. Um checklist que mente é pior que nenhum.

Se algum passo for genuinamente impossível de detectar, pode ter marcação manual — trate como exceção e justifique no relatório.

---

## 2. Passos sugeridos

Ordene por dependência, não por importância. Ajuste conforme o que encontrar no código:

1. Completar o próprio perfil (CRM — sem ele não se emite documento). A página nasceu no Épico 20.
2. Definir preço por tipo de consulta (destrava receita e a projeção do financeiro)
3. Convidar a equipe
4. Criar conta financeira e revisar categorias
5. Regras de repasse — **só aparece se houver mais de um profissional**
6. Conectar o calendário
7. Fazer a primeira consulta

O passo 7 é o momento "aha" do produto. Considere destacá-lo em vez de deixá-lo como último item de lista.

---

## 3. Comportamento

- Não bloqueia nada. Dispensável e retomável (deixe entrada permanente, provavelmente na `/ajuda` ou no `/ajustes`).
- Progresso visível, com o próximo passo em destaque.
- Some sozinho quando completo, sem exigir ação.
- Estado dispensado persistido por **usuário**, não por clínica: cada pessoa tem seu momento de aprender.
- Animação pelos tokens do Épico 17, respeitando `prefers-reduced-motion`.
- Mobile de verdade, de 320px a 428px — é onde metade dos médicos vai abrir.

---

## 4. RBAC e entitlements

Cada papel vê só os passos que pode executar. SECRETARIA não vê "definir preço" nem "convidar equipe" sem a permissão; MEDICO puro não vê configuração de clínica. Monte a lista no **servidor** com `can()` — não monte tudo e esconda no cliente, que foi o padrão dos dois achados críticos do Épico 14.

O progresso também não pode vazar: mostrar "5 de 7" para quem enxerga 3 passos entrega que existem coisas que a pessoa não deveria ver.

E respeite os entitlements do Épico 21: passo referente a recurso que o plano da clínica não inclui não deve aparecer como pendência. Sugerir configurar algo que o plano não dá é frustração gratuita.

---

## 5. Relação com a `/ajuda`

Complementa, não substitui. O checklist é "o que fazer agora"; a `/ajuda` é "o que isso significa". Onde um passo envolver conceito que precisa de explicação (repasse, taxa de cartão), aponte para a seção correspondente em vez de repetir o texto.

---

## Verificação (DoD)

- [ ] Skills disponíveis listadas no início do relatório
- [ ] Estado derivado de dado real, com teste provando que reflete a realidade
- [ ] Teste provando que cada papel vê só os passos que pode executar, montados no servidor
- [ ] Progresso não vaza a existência de passos que o papel não vê
- [ ] Passo de recurso fora do plano não aparece
- [ ] Dispensa persistida por usuário; retomável
- [ ] Funciona de 320px a 428px
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo
- [ ] Relatório em `docs/overnight/RELATORIO-PRIMEIROS-PASSOS.md`

---

## Fora do escopo

Admin, API pública, multiunidade, IA, ICP. Se algum passo do checklist esbarrar em funcionalidade que não existe, **anote no relatório** em vez de construir — pode ser exatamente o próximo épico.
