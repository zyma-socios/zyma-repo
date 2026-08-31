#!/usr/bin/env python3
"""verificar_projeto.py — o espelho do verificar-pacote, do lado do projeto.

O dev-pack bloqueia o próprio release com um verificador mecânico
(`scripts/verificar-pacote.sh`) e, por anos, não deu nada equivalente aos
projetos que ele governa. Resultado medido num projeto real: `AGENTS.md`
sem a seção que a sessão seguinte lê, 14 de 43 sprints sem `gates`, e um
`BUGS.md` com 12 estados de status inventados. Nada disso era invisível —
só não havia nada que olhasse.

Este script olha. Sete blocos, exit 1 se algum ficar vermelho:

  1. Agentes    `.claude/agents/*.md` conferidos por HASH contra o pacote.
                Responde "é o meu evaluator ou um que a IA inventou?" sem
                carimbar versão em 62 arquivos e sem confiar em memória.
  2. Ferramentas `.claude/*.py` conferidos por HASH contra o pacote, pela
                mesma mecânica do bloco 1 — ver ARTEFATOS.
  3. Harness    AGENTS.md existe, tem Estado atual, tem Composição.
  4. SPECs      JSON válido, sprint com gates, feature com criteria,
                tabela de pendências presente.
  5. BUGS.md    vocabulário de status + corrigido-que-nunca-virou-verificado.
  6. docs/      arquivos órfãos — os que ninguém cita e ninguém mantém.
  7. CI         o gate de prova de execução está ligado (ou a ausência dele
                está registrada como decisão, nunca como esquecimento).

Detectar era metade do trabalho. A lista de divergências crescia a cada
fechamento, alguém lia, e o conserto dependia de lembrar — até virar ruído
que ninguém lê. Duas saídas fecham isso:

  --json     todo achado como registro (bloco, severidade, mensagem e o
             REPARO: automático, com o comando, ou manual, com a ação).
             É o que permite delegar o conserto a um agente em vez de ler.
  --reparar  aplica só a classe segura e idempotente: agente ou ferramenta
             divergente recopiada do pacote, e ferramenta que falta
             instalada. Depois REFAZ a verificação — reparo que não some
             no segundo passe não era reparo.
  --head     exige que os gates dos sprints `done` tenham medido ESTE
             commit. É a checagem do instante do fechamento; a de rotina
             é o invariante permanente (todos os gates de um sprint
             mediram o mesmo commit), que roda sempre.

O que ele NUNCA conserta: nada que exija inventar conteúdo. Estado atual
ausente, sprint sem gates, doc órfã — isso vira `reparo: manual` no JSON,
porque preencher com estimativa é pior que a lacuna. Zero dependência
externa.

Uso:
  python .claude/verificar_projeto.py
  python .claude/verificar_projeto.py --pacote ~/dev/dev-pack
  python .claude/verificar_projeto.py --estrito   (aviso também bloqueia)
  python .claude/verificar_projeto.py --json      (saída para agente)
  python .claude/verificar_projeto.py --reparar   (só o que é seguro)
  python .claude/verificar_projeto.py --forcar    (reparo em repo hóspede)
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

CAMINHOS_DO_PACOTE = (
    "~/dev/dev-pack",
    "~/.claude/plugins/cache/yfd3v/dev-pack",
    "~/.claude/plugins/cache/yfd3v/plugins/dev-pack",
)
VOCAB_BUGS = ("aberto", "investigando", "corrigido", "verificado", "bloqueado")

# As ferramentas que o projeto RODA e de onde cada uma vem no pacote.
#
# O buraco que esta tabela fecha, medido em 29/08/2026 sobre dois projetos
# reais: o pacote conferia por hash os 15 `agents/*.md` — onde a deriva é
# barata — e NENHUM dos `.py`, onde ela custou 430 linhas de `diff` só no
# `verificar_projeto.py`. A trava do `done` (v1.33.0) tinha 10 dias de idade
# e ZERO ocorrências nos dois projetos: sem canal de instalação, toda
# correção nasce órfã no dia em que é commitada.
#
# ⚠️ Sobre MEDIR essa deriva: um `diff` cru acusou 1.379 linhas num arquivo
# que divergia em 71. A diferença era CRLF × LF — o mesmo falso alarme que o
# `_hash` abaixo normaliza, e no qual esta própria auditoria caiu antes de
# normalizar. Compare sempre pelo hash, nunca pelo `diff` cru.
#
# Repare em `spec_audit.py` e `bugs_abertos.py`: eles moram DENTRO das
# skills, não em `portable/templates/`. Chegaram aos projetos por cópia
# manual que ninguém documentou — é por isso que a tabela mapeia origem em
# vez de assumir uma pasta só.
ARTEFATOS = {
    "sessao.py":            "portable/templates/.claude",
    "verificar_projeto.py": "portable/templates/.claude",
    "spec_audit.py":        "skills/criar-specs/scripts",
    "bugs_abertos.py":      "skills/corrigir-bugs/scripts",
    # Não é script: é o CONTRATO de formato da SPEC, que o spec_audit lê.
    # Anda junto porque de nada adianta instalar o auditor sem a régua que
    # ele audita — e porque o `$schema` na SPEC dá autocomplete no editor.
    "spec.schema.json":     "skills/criar-specs",
}

try:
    sys.stdout.reconfigure(encoding="utf-8")
except (AttributeError, ValueError):
    pass

if sys.stdout.isatty():
    VERM, VERD, AMAR, NEG, FIM = "\033[31m", "\033[32m", "\033[33m", "\033[1m", "\033[0m"
else:
    VERM = VERD = AMAR = NEG = FIM = ""
M_OK, M_AVISO, M_ERRO = "[ok]   ", "[aviso]", "[ERRO] "


class Relatorio:
    """Guarda o achado como REGISTRO, não como linha impressa.

    A saída humana continua igual; o que muda é existir a mesma informação
    em forma que um agente reparador consegue consumir (--json). Cada
    achado carrega o `reparo`: `automatico` (o script sabe fazer) ou
    `manual` (a ação é de quem tem contexto).
    """

    def __init__(self, silencioso=False):
        self.erros, self.avisos, self.oks = [], [], []
        self.itens = []
        self.bloco = "?"
        self.silencioso = silencioso

    def _reg(self, sev, m, reparo):
        self.itens.append({"bloco": self.bloco, "severidade": sev,
                           "mensagem": m, "reparo": reparo})

    def erro(self, m, reparo=None):
        self.erros.append(m)
        self._reg("erro", m, reparo)
        if not self.silencioso:
            print(f"  {VERM}{M_ERRO}{FIM} {m}")

    def aviso(self, m, reparo=None):
        self.avisos.append(m)
        self._reg("aviso", m, reparo)
        if not self.silencioso:
            print(f"  {AMAR}{M_AVISO}{FIM} {m}")

    def ok(self, m):
        self.oks.append(m)
        if not self.silencioso:
            print(f"  {VERD}{M_OK}{FIM} {m}")

    def conta(self, severidade, m, reparo=None):
        """Erro ou aviso conforme o REGIME do tipo de projeto."""
        (self.erro if severidade == "erro" else self.aviso)(m, reparo)

    def titulo(self, bloco, texto):
        self.bloco = bloco
        if not self.silencioso:
            print(f"{chr(10)}{NEG}{texto}{FIM}")


def raiz():
    return Path(os.environ.get("CLAUDE_PROJECT_DIR", ".")).resolve()


def achar_pacote(informado):
    if informado:
        p = Path(informado).expanduser()
        return p if (p / "agents").is_dir() else None
    for c in CAMINHOS_DO_PACOTE:
        p = Path(c).expanduser()
        if (p / "agents").is_dir():
            return p
    return None


# ------------------------------------------------------------ tipo do projeto
#
# A linha `Tipo de projeto:` existe em todo AGENTS.md desde sempre, com cinco
# valores e uma régua por tipo em prosa (`contexto-projeto/references/
# tipos-de-projeto.md`). E NENHUM script a lia — medido em 30/08/2026:
# `grep "Tipo de projeto" *.py` → zero. Os verificadores tratavam repo de
# estágio igual a repo pessoal.
#
# Isso importa porque a conformidade não tem o mesmo peso nos dois. No seu
# projeto, ferramenta divergente é ERRO: é a sua casa e a correção é sua.
# Em repo de empresa, o pacote é HÓSPEDE — a mesma divergência é no máximo
# uma pergunta, e escrever no repo sem combinar é atrito garantido no
# primeiro mês. A régua já dizia isso ("restrições que não são suas");
# faltava alguém executá-la.
REGIMES = {
    # tipo normalizado    severidade da conformidade   reparo automático?
    "interno pessoal":   ("erro",  True),
    "saas":              ("erro",  True),
    "produto proprio":   ("erro",  True),
    "cliente":           ("erro",  True),
    "freelance":         ("erro",  True),
    "landing":           ("aviso", True),
    "institucional":     ("aviso", True),
    "corporativo":       ("aviso", False),
}
REGIME_PADRAO = ("aviso", True)


def tipo_de_projeto(r):
    """Lê `Tipo de projeto:` do AGENTS.md. Devolve (rotulo, severidade, repara).

    Casa por SUBSTRING e não por igualdade: a linha real é escrita à mão e
    vem com modificadores e prosa junto ("corporativo 📱 mobile", "cliente /
    freelance — site do Ademar"). Exigir valor exato faria a checagem falhar
    justamente nos projetos que a preencheram com cuidado.
    """
    agents = r / "AGENTS.md"
    if not agents.is_file():
        return None, *REGIME_PADRAO
    m = re.search(r"^\s*[-*]?\s*\**Tipo de projeto\**\s*:\s*(.+)$",
                  agents.read_text(encoding="utf-8", errors="replace"),
                  re.MULTILINE | re.IGNORECASE)
    if not m:
        return None, *REGIME_PADRAO
    bruto = m.group(1).strip()
    achatado = bruto.lower()
    for chave, regime in REGIMES.items():
        if chave in achatado:
            return bruto[:60], *regime
    return bruto[:60], *REGIME_PADRAO


def _hash(caminho):
    """Hash do conteúdo, imune a fim de linha.

    CRLF vs LF é a diferença que faz um `diff` gritar em 15 arquivos
    idênticos — foi exatamente o falso alarme que fez este projeto
    desconfiar dos próprios agentes. Normaliza antes de comparar.
    """
    bruto = caminho.read_bytes().replace(b"\r\n", b"\n").rstrip(b"\n")
    return hashlib.sha256(bruto).hexdigest()


def bloco_agentes(r, pacote, rep, sev="erro"):
    rep.titulo("agentes", "1. Agentes instalados (hash contra o pacote)")
    locais = sorted((r / ".claude" / "agents").glob("*.md")) if (r / ".claude" / "agents").is_dir() else []
    if not locais:
        rep.aviso("projeto sem `.claude/agents/` — os subagents do pacote não "
                  "estão instalados aqui (ok se você não os usa neste projeto)")
        return
    if pacote is None:
        rep.aviso(f"pacote não encontrado (tentei: {', '.join(CAMINHOS_DO_PACOTE)}) "
                  f"— use --pacote para conferir os {len(locais)} agentes por hash")
        return

    iguais, divergentes, desconhecidos = [], [], []
    for arq in locais:
        fonte = pacote / "agents" / arq.name
        if not fonte.is_file():
            desconhecidos.append(arq.name)
        elif _hash(arq) == _hash(fonte):
            iguais.append(arq.name)
        else:
            divergentes.append(arq.name)

    if iguais:
        rep.ok(f"{len(iguais)}/{len(locais)} agente(s) idênticos ao pacote")
    for nome in divergentes:
        rep.conta(sev,
                 f"`{nome}` DIVERGE do pacote — a cópia local foi editada ou "
                 f"ficou para trás. Recopie de {pacote}/agents/{nome}",
                 reparo={"tipo": "automatico", "acao": "copiar-do-pacote",
                         "alvo": str((r / ".claude" / "agents" / nome)),
                         "origem": str(pacote / "agents" / nome),
                         "comando": "python .claude/verificar_projeto.py --reparar"})
    for nome in desconhecidos:
        rep.aviso(f"`{nome}` não existe no pacote — agente próprio do projeto? "
                  f"Se foi a IA que criou, ninguém o mantém")
    faltando = {p.name for p in (pacote / "agents").glob("*.md")} - {p.name for p in locais}
    if faltando:
        rep.aviso(f"{len(faltando)} agente(s) do pacote não instalados aqui: "
                  f"{', '.join(sorted(faltando)[:6])}"
                  + (" …" if len(faltando) > 6 else ""))


def bloco_ferramentas(r, pacote, rep, sev="erro"):
    """Os `.py` do projeto conferidos por hash contra o pacote.

    Gêmeo do `bloco_agentes`, e de propósito: mesma normalização de CRLF,
    mesma severidade (divergir é ERRO, não aviso) e mesmo reparo
    automático. A única diferença é a origem, que varia por arquivo — daí
    a tabela ARTEFATOS.

    ⚠️ Um caso merece cuidado: este arquivo se confere a si mesmo. Quando
    o `--reparar` sobrescreve `verificar_projeto.py`, o processo em curso
    continua rodando o código ANTIGO (o Python já leu o arquivo), então o
    segundo passe mente. O reparo avisa e pede a re-execução.
    """
    rep.titulo("ferramentas", "2. Ferramentas instaladas (hash contra o pacote)")
    d = r / ".claude"
    locais = sorted([p for p in d.iterdir()
                     if p.is_file() and (p.suffix == ".py" or p.name in ARTEFATOS)]
                    ) if d.is_dir() else []
    if pacote is None:
        rep.aviso(f"pacote não encontrado (tentei: {', '.join(CAMINHOS_DO_PACOTE)}) "
                  f"— use --pacote para conferir as {len(locais)} ferramentas por hash")
        return
    # Sem nenhum `.py` local ainda vale seguir: é justamente o caso em que
    # o projeto não tem NADA instalado, e a lista do que falta (com o
    # reparo junto) é a informação mais útil que este bloco pode dar.
    if not locais and not d.is_dir():
        rep.aviso("projeto sem pasta `.claude/` — nada do pacote instalado aqui")
        return

    iguais, divergentes, proprias = [], [], []
    for arq in locais:
        sub = ARTEFATOS.get(arq.name)
        if sub is None:
            proprias.append(arq.name)
            continue
        fonte = pacote / sub / arq.name
        if not fonte.is_file():
            proprias.append(arq.name)
        elif _hash(arq) == _hash(fonte):
            iguais.append(arq.name)
        else:
            divergentes.append((arq.name, fonte))

    if iguais:
        rep.ok(f"{len(iguais)}/{len(ARTEFATOS)} ferramenta(s) idênticas ao pacote: "
               f"{', '.join(sorted(iguais))}")
    for nome, fonte in divergentes:
        rep.conta(sev,
                 f"`{nome}` DIVERGE do pacote — a cópia local foi editada ou "
                 f"ficou para trás. É assim que uma correção do pacote nunca "
                 f"chega: recopie de {fonte}",
                 reparo={"tipo": "automatico", "acao": "copiar-do-pacote",
                         "alvo": str(d / nome), "origem": str(fonte),
                         "comando": "python .claude/verificar_projeto.py --reparar"})
    for nome in proprias:
        rep.aviso(f"`{nome}` não vem do pacote — ferramenta própria do projeto? "
                  f"Se foi a IA que criou, ninguém a mantém e ela não recebe "
                  f"correção nenhuma")
    faltando = set(ARTEFATOS) - {p.name for p in locais}
    if faltando:
        rep.aviso(f"{len(faltando)} ferramenta(s) do pacote não instaladas aqui: "
                  f"{', '.join(sorted(faltando))} — instale com "
                  f"`python .claude/verificar_projeto.py --reparar` "
                  f"(ou copie do pacote)",
                  reparo={"tipo": "automatico", "acao": "instalar-do-pacote",
                          "alvos": [{"alvo": str(d / n),
                                     "origem": str(pacote / ARTEFATOS[n] / n)}
                                    for n in sorted(faltando)],
                          "comando": "python .claude/verificar_projeto.py --reparar"})


def _secao(texto, titulo):
    m = re.search(rf"^##\s+{re.escape(titulo)}.*?$", texto, re.MULTILINE | re.IGNORECASE)
    if not m:
        return None
    resto = texto[m.end():]
    fim = re.search(r"^##\s", resto, re.MULTILINE)
    return (resto[: fim.start()] if fim else resto).strip()


def bloco_harness(r, rep):
    rep.titulo("harness", "3. Harness (AGENTS.md)")
    agents = r / "AGENTS.md"
    if not agents.is_file():
        rep.erro("`AGENTS.md` não existe — sem constituição, todo agente "
                 "re-decide o que já foi decidido. Rode `herdar-projeto` ou "
                 "copie o template do pacote")
        return
    t = agents.read_text(encoding="utf-8", errors="replace")

    estado = _secao(t, "Estado atual")
    if not estado:
        rep.erro("`AGENTS.md` sem a seção **## Estado atual** — é a única "
                 "coisa que a próxima sessão lê para não te reperguntar o que "
                 "você já decidiu. O gate `sincronizar-docs` deveria mantê-la viva",
                 reparo={"tipo": "manual", "acao": "rodar a skill sincronizar-docs",
                         "porque": "o conteúdo é estado real do projeto; "
                                   "preencher por estimativa é pior que a lacuna"})
    elif re.search(r"\[[^\]]{3,}\]", estado) and len(estado) < 400:
        rep.aviso("**Estado atual** ainda tem os placeholders do template — "
                  "nunca foi preenchido de verdade")
    else:
        rep.ok(f"**Estado atual** preenchido ({len(estado.splitlines())} linhas)")

    composicao = _secao(t, "Composição")
    aberta = bool(composicao) and "visibilidade=aberta" in composicao
    if aberta:
        rep.ok("bloco **Composição** presente e declarado `visibilidade=aberta`")
    elif composicao:
        rep.aviso("bloco **Composição** presente mas sem `visibilidade=` "
                  "declarada — declare `aberta` ou `discreta`; é o campo que "
                  "decide se sigla de norma pode aparecer neste repo")
    else:
        rep.aviso("sem bloco **Composição** — legítimo se a visibilidade é "
                  "`discreta` (o bloco mora fora do repo, em "
                  "`~/dev/.devpack-meta/<projeto>/COMPOSICAO.md`). Se NÃO for "
                  "esse o caso, nenhuma NR/ISO está ativa e os `T-*` não "
                  "entram nos gates: rode o seletor da skill `normas`")

    # Vazamento de sigla só é achado quando a composição NÃO se declarou
    # aberta. Com `visibilidade=aberta` registrada, citar NR-02 é o
    # comportamento correto — avisar ali seria ruído que ensina a ignorar
    # o verificador.
    if not aberta:
        for sigla in ("NR-0", "ISO-", "dev-pack"):
            if sigla in t:
                rep.aviso(f"`AGENTS.md` menciona \"{sigla}\" e a composição não "
                          f"está declarada como `aberta` — se este repo é de "
                          f"CLIENTE, isso não deveria estar aqui: os [DEVE] "
                          f"viram frases neutras de engenharia")
                break


VERDE_PREFIXOS = ("verde", "ok", "passou", "aprovou", "aprovado", "passa", "🟢")


def _resultado_verde(valor):
    """O veredito do gate, tolerante à convenção de emoji.

    Medido num projeto real: 54 registros de gate e o campo `resultado`
    escrito como `🟢 PASSOU na 4ª rodada (contra 698848e)`, `🟢 APROVOU —
    0 achado 🔴, 1 🟡 novo`. A convenção é boa (o emoji carrega o veredito
    e a prosa carrega a nuance) e é mais antiga que esta função — quem
    tinha que aprender era a checagem, não o projeto.

    ⚠️ RÉGUA DUPLICADA — o gêmeo é `resultado_verde()` no `spec_audit.py`,
    e os dois TÊM que concordar. Não dá para importar um do outro: são
    standalone e vão para os projetos separadamente. A primeira versão
    disto ensinou a convenção só a ESTE arquivo, e o `spec_audit` seguiu
    com comparação exata — resultado: 8 gates verdes lidos como
    reprovados numa SPEC viva. O caso
    `vocabulario_de_verde_bate_entre_as_ferramentas` existe para que essa
    divergência não volte em silêncio.

    A regra que fica: o campo COMEÇA pelo veredito. Se abrir com narrativa,
    nenhuma ferramenta sabe se passou, e aí não conta como verde.
    """
    return str(valor or "").strip().lower().startswith(VERDE_PREFIXOS)


def gates_sem_prova(spec, head=None):
    """Sprints marcados `done` sem PROVA de que os gates rodaram.

    O furo que isto fecha, observado numa sessão real: o agente rodou a
    suíte de testes, tratou "os testes passaram" como se fosse o gate
    inteiro, escreveu `"progress": "done"` no JSON com a própria mão e
    seguiu para o próximo sprint. O `evaluator` nunca foi invocado, e o
    `verificar-seguranca` que ele pulou era justamente o que teria achado
    o bug. Nada travou: até aqui o pacote conferia se a SPEC DECLARA
    gates, nunca se eles RODARAM.

    O contrato: sprint `done` precisa, para cada gate declarado, de uma
    entrada em `gates_executados` com resultado verde e evidência. Isso
    não impede mentir (o agente pode escrever a entrada sem rodar) — mas
    troca uma OMISSÃO silenciosa por uma AFIRMAÇÃO datada e nomeada, que
    é a mesma linha que o pacote já traça em "evidência antes de afirmar".

    ── O REF CONGELADO (`contra`) ──────────────────────────────────────

    Segundo furo, medido num sprint real: três gates da mesma leva
    (rodadas 19, 20 e 21) mediram `39dbbf8` enquanto o HEAD já era
    `2847edf`. O commit no meio mudou 229 linhas de UI e era justamente o
    conserto do 🔴 que duas delas apontaram. Três veredictos sobre código
    que não existia mais.

    A tentação é checar `contra == HEAD`. Isso está ERRADO como invariante
    permanente: um sprint fechado semana passada tem, com toda razão, um
    `contra` que não é o HEAD de hoje, e a checagem viraria vermelho
    perpétuo — o tipo de ruído que ensina a ignorar verificador.

    O invariante que vale para sempre é outro: **todos os gates do mesmo
    sprint têm que ter medido o MESMO commit**. Isso pega exatamente o bug
    das rodadas 19–21, hoje e daqui a um ano, sem depender de quando a
    checagem roda. A comparação com o HEAD é a camada de cima, e só faz
    sentido no instante do fechamento — daí o parâmetro `head`, que o
    `/fechar-sprint` e o `evaluator` passam e mais ninguém.

    Migração (ASM-203, sem big-bang): `contra` AUSENTE é aviso, porque os
    registros legados não têm como ganhar o campo retroativamente. O que é
    erro é o campo presente e DIVERGENTE — a afirmação inconsistente.
    Quem quiser o aperto usa `--estrito`.

    Devolve lista de (sprint_id, problema, severidade).
    """
    problemas = []
    for s in spec.get("sprints") or []:
        if str(s.get("progress", "")).lower() != "done":
            continue
        sid = str(s.get("id"))
        declarados = [str(g) for g in (s.get("gates") or [])]
        execs = s.get("gates_executados") or []
        por_nome = {str(e.get("gate")): e for e in execs if isinstance(e, dict)}
        for g in declarados:
            e = por_nome.get(g)
            if e is None:
                problemas.append((sid, f"gate `{g}` sem registro em `gates_executados`", "erro"))
            elif not _resultado_verde(e.get("resultado")):
                problemas.append((sid, f"gate `{g}` registrado com resultado "
                                       f"`{str(e.get('resultado'))[:40]}` — só verde fecha", "erro"))
            elif not str(e.get("evidencia", "")).strip():
                problemas.append((sid, f"gate `{g}` sem `evidencia` — registro sem "
                                       f"prova é alegação", "erro"))
        if declarados and not str(s.get("evaluator_relatorio", "")).strip():
            problemas.append((sid, "sem `evaluator_relatorio` — quem escreve `done` "
                                   "é o evaluator, com veredito e evidência", "erro"))

        # --- ref congelado -------------------------------------------------
        refs = {}
        sem_ref = []
        for g in declarados:
            e = por_nome.get(g)
            if not isinstance(e, dict):
                continue
            c = str(e.get("contra", "")).strip()
            if c:
                refs.setdefault(c, []).append(g)
            else:
                sem_ref.append(g)
        if len(refs) > 1:
            detalhe = " · ".join(f"`{c[:8]}` ({', '.join(gs)})"
                                 for c, gs in sorted(refs.items()))
            problemas.append((sid, f"gates do mesmo sprint mediram árvores "
                                   f"DIFERENTES: {detalhe} — pelo menos um "
                                   f"veredito é sobre código que já não existia", "erro"))
        if sem_ref:
            problemas.append((sid, f"gate(s) sem `contra` (o commit medido): "
                                   f"{', '.join(sem_ref)} — sem ref congelado não dá "
                                   f"para saber o que foi verificado", "aviso"))
        if head and refs:
            velhos = [c for c in refs if not (c.startswith(head) or head.startswith(c))]
            if velhos:
                problemas.append((sid, f"gate(s) mediram `{velhos[0][:8]}`, mas o HEAD "
                                       f"é `{head[:8]}` — rode de novo contra a árvore "
                                       f"atual antes de fechar", "erro"))
    return problemas


def bloco_specs(r, rep, head=None):
    rep.titulo("specs", "4. SPECs")
    d = r / "docs" / "specs"
    arquivos = sorted(d.glob("*.json")) if d.is_dir() else []
    if not arquivos:
        rep.aviso("nenhuma SPEC em `docs/specs/` — projeto sem contrato "
                  "executável (ok em landing pequena; suspeito no resto)")
        return

    sem_gates, sem_ac, sem_pendencia = [], [], []
    done_sem_prova, ref_frouxo = [], []
    for p in arquivos:
        try:
            spec = json.loads(p.read_text(encoding="utf-8"))
        except (ValueError, OSError) as e:
            rep.erro(f"`{p.name}` não é JSON válido: {e}")
            continue
        sprints = spec.get("sprints") or []
        for s in sprints:
            if not s.get("gates"):
                sem_gates.append(f"{p.name}#{s.get('id')}")
            for f in s.get("features") or []:
                if not f.get("acceptance_criteria"):
                    sem_ac.append(f"{p.name}#{f.get('id')}")
        for sid, motivo, sev in gates_sem_prova(spec, head=head):
            (done_sem_prova if sev == "erro" else ref_frouxo).append(
                f"{p.name}#{sid}: {motivo}")
        tem_pend = any(
            isinstance(v, list) and v
            and all(isinstance(i, dict) and isinstance(i.get("id"), str) for i in v)
            and any(("status" in i) or ("estado" in i) for i in v)
            for k, v in spec.items())
        if not tem_pend:
            sem_pendencia.append(p.name)

    def lista(xs):
        return ", ".join(xs[:8]) + (f" (+{len(xs) - 8})" if len(xs) > 8 else "")

    for item in done_sem_prova[:12]:
        rep.erro(f"sprint `done` sem prova de gate — {item}",
                 reparo={"tipo": "manual",
                         "acao": "rodar o gate e registrar em `gates_executados`, "
                                 "ou devolver o sprint para `in_progress`",
                         "porque": "declarar gate não é rodar gate; done sem prova "
                                   "é exatamente o furo que esta checagem existe para fechar"})
    if len(done_sem_prova) > 12:
        rep.erro(f"(+{len(done_sem_prova) - 12} sprint(s) `done` sem prova de gate)")

    for item in ref_frouxo[:6]:
        rep.aviso(f"gate sem ref congelado — {item}",
                  reparo={"tipo": "manual",
                          "acao": "registrar `contra` (o commit medido) em cada "
                                  "entrada de `gates_executados`",
                          "porque": "registro legado não ganha o campo "
                                    "retroativamente; daqui para frente a skill "
                                    "de gate grava sozinha"})
    if len(ref_frouxo) > 6:
        rep.aviso(f"(+{len(ref_frouxo) - 6} gate(s) sem `contra`)")

    if sem_gates:
        rep.aviso(f"sprint(s) sem `gates` — o evaluator não tem o que cobrar "
                  f"antes do done: {lista(sem_gates)}")
    if sem_ac:
        rep.aviso(f"feature(s) sem `acceptance_criteria`: {lista(sem_ac)}")
    if sem_pendencia:
        rep.aviso(f"SPEC(s) sem tabela de pendências (ASM/Q, ou o prefixo local): "
                  f"{lista(sem_pendencia)} — sem ela o evaluator perde o freio")
    if not (sem_gates or sem_ac or sem_pendencia or done_sem_prova):
        rep.ok(f"{len(arquivos)} SPEC(s) com gates, criteria e tabela de pendências")
    rep.ok(f"auditoria completa: `python <pacote>/skills/criar-specs/scripts/"
           f"spec_audit.py <spec> --tests test/ --results vitest.json`")


def bloco_bugs(r, rep):
    rep.titulo("bugs", "5. BUGS.md")
    p = r / "docs" / "BUGS.md"
    if not p.is_file():
        rep.aviso("sem `docs/BUGS.md` — ok se nada quebrou ainda")
        return
    estranhos, corrigidos, total = {}, 0, 0
    for linha in p.read_text(encoding="utf-8", errors="replace").splitlines():
        if not re.match(r"^\|\s*B\d+\s*\|", linha):
            continue
        celulas = [c.strip() for c in
                   linha.replace("\\|", "\x00").strip().strip("|").split("|")]
        if len(celulas) < 8:
            continue
        total += 1
        status = re.sub(r"[*`_]", "", celulas[-1]).strip().lower()
        primeira = status.split()[0] if status else "(vazio)"
        if not status.startswith(VOCAB_BUGS):
            estranhos[primeira] = estranhos.get(primeira, 0) + 1
        if status.startswith("corrigido"):
            corrigidos += 1

    rep.ok(f"{total} linha(s) de bug no log")
    if estranhos:
        top = sorted(estranhos.items(), key=lambda kv: -kv[1])[:5]
        rep.aviso("status fora do vocabulário (" + " · ".join(VOCAB_BUGS) + "): "
                  + ", ".join(f"`{k}` ×{v}" for k, v in top)
                  + " — estado inventado faz o rollup mentir")
    if corrigidos:
        rep.aviso(f"{corrigidos} bug(s) em `corrigido` que nunca viraram "
                  f"`verificado` — só fecha de verdade depois do teste de "
                  f"regressão passar")


# Pastas cujo conteúdo é arquivado DE PROPÓSITO — não competem com a SPEC
# pela condição de fonte da verdade, então não são órfãs. O órfão que
# importa é o da RAIZ de docs/: é lá que um handoff solto vira concorrente
# do contrato. Acusar o que já foi arquivado é ruído, e ruído em
# verificador ensina a ignorar verificador.
PASTAS_ARQUIVO = {"specs", "sessoes", "anexos", "reunioes", "gates",
                  "overnight", "legal", "brand", "triagens"}


def bloco_docs(r, rep):
    rep.titulo("docs", "6. docs/ órfãos (na raiz)")
    d = r / "docs"
    if not d.is_dir():
        rep.ok("sem `docs/` — nada a conciliar")
        return
    arquivados = sum(1 for p in d.rglob("*.md")
                     if PASTAS_ARQUIVO & set(p.relative_to(d).parts[:-1]))
    arquivos = [p for p in d.glob("*.md")]
    if arquivados:
        rep.ok(f"{arquivados} doc(s) arquivadas em subpasta — fora do caminho "
               f"de quem procura a verdade")
    if not arquivos:
        rep.ok("raiz de `docs/` sem markdown solto")
        return

    citados = ""
    for fonte in (r / "AGENTS.md", r / "README.md", *d.glob("specs/*.json")):
        if fonte.is_file():
            citados += fonte.read_text(encoding="utf-8", errors="replace")
    conhecidos = {"BUGS.md", "BUGS-ABERTOS.md", "PRD.md", "ARQUITETURA.md",
                  "DESIGN-SYSTEM.md", "CI-CD.md", "ENTREGA.md", "README.md",
                  "ESTRUTURA.md"}
    # Prefixos de doc que se sustenta sozinha (procedimento, relatório,
    # análise): ela não precisa ser citada para ter dono — alguém a executa.
    AUTOSSUFICIENTE = ("RUNBOOK-", "PLAYBOOK-", "guia-", "analise-", "PENTEST-")
    orfaos = [p.name for p in arquivos
              if p.name not in conhecidos
              and not p.name.startswith(AUTOSSUFICIENTE)
              and p.name not in citados]

    if not orfaos:
        rep.ok(f"{len(arquivos)} doc(s) na raiz, todas citadas ou canônicas")
        return
    amostra = ", ".join(sorted(orfaos)[:8]) + (f" (+{len(orfaos) - 8})" if len(orfaos) > 8 else "")
    rep.aviso(f"{len(orfaos)} de {len(arquivos)} doc(s) NA RAIZ de docs/ não são "
              f"citadas em AGENTS.md, README nem SPEC: {amostra}. Doc que ninguém "
              f"cita é doc que ninguém mantém — e na raiz ela compete com a SPEC "
              f"pela condição de fonte da verdade. Arquive numa subpasta "
              f"(`sessoes/`, `reunioes/`, `anexos/`) ou apague")


def bloco_ci(r, rep):
    """O gate de prova de execução está ligado no CI?

    ☠️ A classe que isto fecha custou uma noite inteira num projeto real
    (B458/B425): o `setup.ts` não carregava o dotenv, então 39 casos de
    banco viravam `skipped` — a rodada não ficava vermelha, ficava
    SILENCIOSA. E o CI não ligava a flag que roda as 36 travas de
    idempotência, então elas não rodavam em PR nenhum. "Faltam testes no
    CI" e "na minha máquina passa" eram o mesmo silêncio, e cada um
    justificava não olhar o outro. Mortalidade de mutação medida como o
    CI realmente rodava: 51%, com a suíte aparecendo verde para todos.

    O remédio já existia e ninguém ligou: o `spec_audit --results` trata
    `skipped` como NÃO-prova desde sempre, e a skill `configurar-ci-cd`
    manda rodá-lo no CI. A checagem aqui é sobre a ADOÇÃO — e usa a régua
    que aquela skill já escreveu: quem não adota REGISTRA a escolha em
    `docs/CI-CD.md`, para que a ausência seja deliberada e visível.
    Ausência não registrada é a única que vira achado.
    """
    rep.titulo("ci", "7. Prova de execução no CI")
    specs = sorted((r / "docs" / "specs").glob("*.json")) if (r / "docs" / "specs").is_dir() else []
    if not specs:
        rep.ok("sem SPEC — nada a cobrar do CI")
        return

    # Só cobra de quem já migrou para as tags: sem `@spec:` o auditor não
    # tem o que cruzar, e cobrar aqui seria ruído em SPEC legada (ASM-203).
    tem_tag = False
    for p in specs:
        try:
            if "@spec:" in p.read_text(encoding="utf-8", errors="replace"):
                tem_tag = True
                break
        except OSError:
            continue
    if not tem_tag:
        rep.ok("SPECs ainda sem tag `@spec:` — o gate de prova não se aplica")
        return

    fluxos = []
    for pasta in ((r / ".github" / "workflows"), (r / ".gitlab-ci.yml").parent):
        if pasta.is_dir():
            fluxos += [p for p in pasta.glob("*.y*ml")]
    texto_ci = ""
    for p in fluxos + [r / ".gitlab-ci.yml"]:
        if p.is_file():
            texto_ci += p.read_text(encoding="utf-8", errors="replace")

    baixo = texto_ci.lower()
    if "spec_audit" in baixo or "spec-audit" in baixo:
        rep.ok("o CI roda o `spec_audit` — `skipped` não passa por prova")
        return

    # ⚠️ A distinção que faz esta checagem valer: guard de TAG confere que o
    # teste EXISTE; gate de PROVA confere que ele PASSOU. Num projeto real o
    # CI tinha o guard de tag e mesmo assim 39 casos ficaram `skipped` sem
    # reprovar nada — a tag estava lá, o teste não rodava. Dizer "ok" para
    # quem só tem o guard seria o próprio falso verde que este bloco combate.
    guard_de_tag = "@spec" in texto_ci or "spec-tag" in baixo or "spec_tag" in baixo

    doc = r / "docs" / "CI-CD.md"
    texto_doc = doc.read_text(encoding="utf-8", errors="replace").lower() if doc.is_file() else ""
    # A decisão precisa NOMEAR o gate que está sendo dispensado. Casar por
    # "spec" solto acusava presença onde só havia o nome de um arquivo de
    # SPEC no texto — falso ok medido em 30/08/2026.
    registrado = "spec_audit" in texto_doc or "spec-audit" in texto_doc
    if registrado:
        rep.ok("gate de spec-audit fora do CI, mas a decisão está registrada "
               "em `docs/CI-CD.md` — ausência deliberada, não esquecimento")
        return

    if guard_de_tag:
        rep.aviso("o CI tem guard de TAG `@spec:` mas nenhum gate de PROVA DE "
                  "EXECUÇÃO (`spec_audit --results`). Guard de tag confere que o "
                  "teste EXISTE; ele não confere que o teste PASSOU — e foi por "
                  "essa fresta que 39 casos ficaram `skipped` num projeto real "
                  "sem a rodada ficar vermelha, com a mortalidade de mutação "
                  "real em 51% e a suíte parecendo verde",
                  reparo={"tipo": "manual",
                          "acao": "somar `spec_audit … --results <saída do runner> "
                                  "--ci` ao workflow, DEPOIS do passo de teste",
                          "porque": "`skipped` não é prova, e só o gate que lê a "
                                    "saída do runner sabe disso"})
        return

    rep.aviso("SPEC com tag `@spec:` e NENHUM gate `spec_audit` no CI, sem "
              "decisão registrada em `docs/CI-CD.md`. É a classe do verde "
              "silencioso: teste que não pode medir fica `skipped`, a rodada "
              "não fica vermelha — fica muda. Ligue o gate (receita no Passo 6 "
              "da skill `configurar-ci-cd`) ou registre por que não",
              reparo={"tipo": "manual",
                      "acao": "rodar a skill configurar-ci-cd (Passo 6), ou "
                              "escrever a decisão em docs/CI-CD.md",
                      "porque": "adoção é decisão, não silêncio — a régua é "
                                "da própria skill de CI"})


def conformidade_curta(r, pacote=None):
    """O resumo que a ABERTURA de sessão precisa. Rápido e sem prosa.

    Por que existe: o pacote conferia conformidade no FIM do sprint
    (`verificar_projeto`, 7 blocos) e no começo conferia quatro coisas
    (`sessao.py --contexto`). A abertura não sabia nada sobre ferramentas
    instaladas, schema ou CI — então a sessão que ia EXECUTAR um sprint
    herdava um projeto fora de forma em silêncio e descobria horas depois.
    Foi assim que uma noite inteira rodou com 39 casos `skipped` e a
    mortalidade de mutação real em 51%.

    Devolve (rotulo_do_tipo, [linhas]). Só os BLOQUEADORES entram: parede
    de aviso na abertura é o que ensina a ignorar aviso. Falha ABERTO —
    exceção aqui nunca pode impedir a sessão de abrir.
    """
    linhas = []
    try:
        rotulo, sev, _ = tipo_de_projeto(r)
        rep = Relatorio(silencioso=True)
        pacote = pacote if pacote is not None else achar_pacote(None)
        if pacote is not None:
            bloco_ferramentas(r, pacote, rep, sev)
        bloco_ci(r, rep)
        for i in rep.itens:
            if i["severidade"] in ("erro", "aviso"):
                m = i["mensagem"]
                linhas.append(m if len(m) <= 200 else m[:197] + "…")
        return rotulo, linhas[:4]
    except Exception:
        return None, []


def verifica(r, pacote, silencioso, head=None):
    rep = Relatorio(silencioso=silencioso)
    rotulo, sev, _ = tipo_de_projeto(r)
    if not silencioso and rotulo:
        print(f"  {NEG}Tipo de projeto{FIM}: {rotulo}"
              + (f"  {AMAR}(o pacote é HÓSPEDE aqui — conformidade sai como "
                 f"aviso, e o reparo automático fica desligado){FIM}"
                 if sev != "erro" else ""))
    bloco_agentes(r, pacote, rep, sev)
    bloco_ferramentas(r, pacote, rep, sev)
    bloco_harness(r, rep)
    bloco_specs(r, rep, head=head)
    bloco_bugs(r, rep)
    bloco_docs(r, rep)
    bloco_ci(r, rep)
    return rep


def repara(r, rep, silencioso, forcar=False):
    """Aplica só a classe automática. Devolve o que foi consertado.

    Um reparo entra aqui quando é idempotente E não inventa conteúdo:
    recopiar do pacote satisfaz os dois (o destino já deveria ser aquele
    byte a byte). Preencher Estado atual, deduzir gates ou apagar doc
    órfã não satisfazem nenhum dos dois — ficam como `manual` no JSON.

    A rede é o git: recopiar sobrescreve a cópia local, e o que ela tinha
    volta com `git checkout --`. Fora de repo, o script se recusa.
    """
    feitos, recusados = [], []
    _, _, pode_reparar = tipo_de_projeto(r)
    if not pode_reparar and not forcar:
        # Repo de empresa: o pacote é hóspede. Copiar arquivo para dentro do
        # repositório de outra pessoa sem combinar é atrito garantido — e o
        # `--reparar` instala CINCO arquivos de uma vez. Aqui ele avisa o que
        # FARIA e para; quem decide é o dono do repo, item a item.
        pendentes = [i for i in rep.itens
                     if (i.get("reparo") or {}).get("tipo") == "automatico"]
        if pendentes and not silencioso:
            print(f"  {AMAR}[hóspede]{FIM} reparo automático DESLIGADO neste "
                  f"tipo de projeto — {len(pendentes)} item(ns) que eu "
                  f"aplicaria estão listados acima. Use `--forcar` se o dono "
                  f"do repositório autorizou.")
        return feitos, recusados
    alvos = []
    for i in rep.itens:
        rp = i.get("reparo") or {}
        if rp.get("acao") == "copiar-do-pacote":
            alvos.append({"alvo": rp["alvo"], "origem": rp["origem"]})
        elif rp.get("acao") == "instalar-do-pacote":
            # Um único achado carrega N ferramentas faltando; cada uma é um
            # reparo independente e idempotente.
            alvos.extend(rp.get("alvos") or [])
    if not alvos:
        return feitos, recusados
    # cwd=r de propósito: a rede tem que ser o git DO PROJETO, não o do
    # diretório de onde alguém chamou o script.
    dentro_do_git = subprocess.run(["git", "rev-parse", "--git-dir"], cwd=r,
                                   capture_output=True).returncode == 0
    auto_sobrescrito = False
    for rp in alvos:
        if not dentro_do_git:
            recusados.append((rp["alvo"], "fora de repositório git — sem rede "
                                          "para desfazer; copie à mão se quiser"))
            continue
        try:
            origem = Path(rp["origem"]).read_bytes()
            Path(rp["alvo"]).write_bytes(origem)
            feitos.append(rp["alvo"])
            if Path(rp["alvo"]).name == Path(__file__).name:
                auto_sobrescrito = True
        except OSError as e:
            recusados.append((rp["alvo"], f"falhou: {e}"))
    if not silencioso:
        for f in feitos:
            print(f"  {VERD}[reparado]{FIM} {f} (recopiado do pacote)")
        for alvo, motivo in recusados:
            print(f"  {AMAR}[recusado]{FIM} {alvo} — {motivo}")
        if auto_sobrescrito:
            # O Python já leu este arquivo; o segundo passe roda o código
            # ANTIGO e diria "verde" sobre uma versão que não é mais a que
            # está no disco. Melhor admitir do que mentir baixinho.
            print(f"  {AMAR}[atenção]{FIM} este script se reescreveu — o segundo "
                  f"passe abaixo ainda roda o código antigo. Rode de novo para "
                  f"um veredito da versão nova.")
    return feitos, recusados


def main(argv):
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pacote", help="raiz do dev-pack (para conferir os agentes)")
    ap.add_argument("--estrito", action="store_true",
                    help="aviso também bloqueia (exit 1)")
    ap.add_argument("--json", action="store_true",
                    help="saída como registros, para um agente consumir")
    ap.add_argument("--reparar", action="store_true",
                    help="aplica a classe automática e refaz a verificação")
    ap.add_argument("--forcar", action="store_true",
                    help="permite o reparo automático em tipo de projeto onde "
                         "o pacote é hóspede (corporativo). Use só com "
                         "autorização do dono do repositório")
    ap.add_argument("--head", nargs="?", const="auto", default=None,
                    help="exige que os gates dos sprints `done` tenham medido "
                         "este commit (sem valor: usa o HEAD do git). É a "
                         "checagem do INSTANTE do fechamento — use no "
                         "/fechar-sprint, não na verificação de rotina")
    args = ap.parse_args(argv[1:])

    r = raiz()
    pacote = achar_pacote(args.pacote)
    head = args.head
    if head == "auto":
        try:
            head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=r,
                                  capture_output=True, text=True,
                                  check=True).stdout.strip()
        except (OSError, subprocess.CalledProcessError):
            head = None
            if not args.json:
                print(f"  {AMAR}{M_AVISO}{FIM} --head pedido mas o git não "
                      f"respondeu — seguindo sem a checagem de ref")
    if not args.json:
        print(f"{NEG}verificar_projeto{FIM} — {r}"
              + (f"  {NEG}HEAD{FIM} {head[:8]}" if head else ""))

    rep = verifica(r, pacote, silencioso=args.json, head=head)
    reparados = []
    if args.reparar:
        if not args.json:
            print(f"{chr(10)}{NEG}Reparo (classe automática){FIM}")
        reparados, _ = repara(r, rep, silencioso=args.json, forcar=args.forcar)
        if reparados:
            # Refaz do zero: reparo que não some no segundo passe não era
            # reparo — era escrita que não mudou o que o sensor enxerga.
            if not args.json:
                print(f"{chr(10)}{NEG}Segundo passe (após o reparo){FIM}")
            rep = verifica(r, pacote, silencioso=args.json, head=head)

    if args.json:
        print(json.dumps({
            "raiz": str(r),
            "pacote": str(pacote) if pacote else None,
            "reparados": reparados,
            "resumo": {"erros": len(rep.erros), "avisos": len(rep.avisos),
                       "ok": len(rep.oks)},
            "itens": rep.itens,
        }, ensure_ascii=False, indent=2))
        return 1 if (rep.erros or (args.estrito and rep.avisos)) else 0

    n = len(rep.erros) + (len(rep.avisos) if args.estrito else 0)
    print(f"\n{NEG}Resultado{FIM}")
    if n == 0:
        extra = f" ({len(rep.avisos)} aviso[s])" if rep.avisos else ""
        print(f"  {VERD}{M_OK}{FIM} projeto verde{extra} — "
              f"{len(rep.erros)} erro(s), {len(rep.avisos)} aviso(s).\n")
        return 0
    print(f"  {VERM}{M_ERRO}{FIM} {n} problema(s) bloqueiam — "
          f"{len(rep.erros)} erro(s), {len(rep.avisos)} aviso(s)"
          f"{' (escalados por --estrito)' if args.estrito and rep.avisos else ''}.\n")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
