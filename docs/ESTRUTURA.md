# Estrutura de `docs/` — o que mora onde

> Leia isto antes de criar arquivo aqui. Reorganizado em 17/08/2026: a raiz
> tinha 73 arquivos, dos quais 53 ninguém citava. Doc que ninguém cita é doc
> que ninguém mantém — e ela compete com a SPEC pela condição de fonte da
> verdade, além de encher o contexto de qualquer agente que abra a pasta.

## A raiz é só o que está VIVO

Documento que alguém consulta para trabalhar hoje. Se ele descreve um estado
permanente do projeto (contrato, regra, guia de operação, log), fica aqui.

| Arquivo | O que é |
|---|---|
| `BUGS.md` · `BUGS-ABERTOS.md` | log de bugs e o rollup gerado. **O rollup nunca se edita à mão** — `python .claude/bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md` |
| `PRD-ADMIN.md` | o quê e por quê do painel |
| `arquitetura-mvp.md` · `design-system-app.md` | organização do código e tokens |
| `REGRA-ACESSO-DADO-CLINICO.md` | a regra que o build fiscaliza |
| `ENVS-POR-APP.md` · `CHECKLIST-LANCAMENTO.md` · `PENDENCIAS-GO-LIVE-ADMIN.md` | operação e bloqueios de go-live |
| `RUNBOOK-*.md` · `PLAYBOOK-*.md` · `guia-*.md` | procedimentos que alguém executa |
| `PENTEST-ADMIN.md` · `analise-*.md` | relatórios e análises com conclusão própria |
| `backlog-produto.md` · `plano-execucao-*.md` | planejamento vigente |

## As pastas

| Pasta | O que vai | Regra |
|---|---|---|
| `specs/` | `SPEC-*.json` (canônico) + `.md` espelho | **fonte da verdade do que construir**. JSON manda; o `.md` pode estar defasado |
| `gates/` | relatórios de gate por sprint (`<sprint>-<skill>.md`, ou `<spec>-<sprint>-<skill>.md` quando duas SPECs têm o mesmo número de sprint) | trilha de auditoria — **não apague**, é a prova de que o gate rodou. ⚠️ **A pasta atende mais de uma SPEC**: confira antes de escolher o nome, ou você sobrescreve o gate de outra. A regra do desempate mora no `gates/README.md`; ela pegou pela primeira vez em 17/08/2026 |
| `sessoes/` | prompt de execução, handoff, contexto de sessão | **efêmero por design**. O prompt de sprint é texto para colar, não fonte da verdade — ele CITA a SPEC, nunca a substitui |
| `reunioes/` | pauta, notas, recap, mensagens | registro do que foi combinado com sócios/parceiros |
| `anexos/` | `.html`, `.pdf`, binários | **nada de markdown aqui**. Serve para o agente não tentar ler um PDF como se fosse doc de trabalho |
| `legal/` · `brand/` · `overnight/` | jurídico, marca, execuções noturnas | como já era |

## As três regras que mantêm isso limpo

1. **Não crie arquivo novo de contexto no fechamento.** Se você sentiu vontade
   de criar um `ESTADO-ATUAL-2.md` ou um `CONTEXTO-SESSAO-<data>.md`, o que
   faltou foi rodar `sincronizar-docs` e escrever no **Estado atual** do
   `AGENTS.md`. Arquivo novo a cada sessão foi exatamente como a raiz chegou
   a 73.
2. **Prompt de execução nasce em `sessoes/`.** Ele é gerado a partir da SPEC e
   morre com o sprint. Um prompt na raiz vira concorrente da SPEC.
3. **Documento que ninguém cita não deveria existir.** Antes de criar,
   pergunte de qual arquivo alguém vai chegar até ele. Sem resposta, o lugar
   é `sessoes/` — ou lugar nenhum.

`python .claude/verificar_projeto.py` lista os órfãos a qualquer momento.
