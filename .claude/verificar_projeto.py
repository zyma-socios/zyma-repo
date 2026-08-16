#!/usr/bin/env python3
"""verificar_projeto.py — o espelho do verificar-pacote, do lado do projeto.

O dev-pack bloqueia o próprio release com um verificador mecânico
(`scripts/verificar-pacote.sh`) e, por anos, não deu nada equivalente aos
projetos que ele governa. Resultado medido num projeto real: `AGENTS.md`
sem a seção que a sessão seguinte lê, 14 de 43 sprints sem `gates`, e um
`BUGS.md` com 12 estados de status inventados. Nada disso era invisível —
só não havia nada que olhasse.

Este script olha. Cinco blocos, exit 1 se algum ficar vermelho:

  1. Agentes    `.claude/agents/*.md` conferidos por HASH contra o pacote.
                Responde "é o meu evaluator ou um que a IA inventou?" sem
                carimbar versão em 62 arquivos e sem confiar em memória.
  2. Harness    AGENTS.md existe, tem Estado atual, tem Composição.
  3. SPECs      JSON válido, sprint com gates, feature com criteria,
                tabela de pendências presente.
  4. BUGS.md    vocabulário de status + corrigido-que-nunca-virou-verificado.
  5. docs/      arquivos órfãos — os que ninguém cita e ninguém mantém.

Não conserta nada: relatar é o produto. Zero dependência externa.

Uso:
  python .claude/verificar_projeto.py
  python .claude/verificar_projeto.py --pacote ~/dev/dev-pack
  python .claude/verificar_projeto.py --estrito   (aviso também bloqueia)
"""
import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path

CAMINHOS_DO_PACOTE = (
    "~/dev/dev-pack",
    "~/.claude/plugins/cache/yfd3v/dev-pack",
    "~/.claude/plugins/cache/yfd3v/plugins/dev-pack",
)
VOCAB_BUGS = ("aberto", "investigando", "corrigido", "verificado", "bloqueado")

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
    def __init__(self):
        self.erros, self.avisos, self.oks = [], [], []

    def erro(self, m):
        self.erros.append(m)
        print(f"  {VERM}{M_ERRO}{FIM} {m}")

    def aviso(self, m):
        self.avisos.append(m)
        print(f"  {AMAR}{M_AVISO}{FIM} {m}")

    def ok(self, m):
        self.oks.append(m)
        print(f"  {VERD}{M_OK}{FIM} {m}")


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


def _hash(caminho):
    """Hash do conteúdo, imune a fim de linha.

    CRLF vs LF é a diferença que faz um `diff` gritar em 15 arquivos
    idênticos — foi exatamente o falso alarme que fez este projeto
    desconfiar dos próprios agentes. Normaliza antes de comparar.
    """
    bruto = caminho.read_bytes().replace(b"\r\n", b"\n").rstrip(b"\n")
    return hashlib.sha256(bruto).hexdigest()


def bloco_agentes(r, pacote, rep):
    print(f"\n{NEG}1. Agentes instalados (hash contra o pacote){FIM}")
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
        rep.erro(f"`{nome}` DIVERGE do pacote — a cópia local foi editada ou "
                 f"ficou para trás. Recopie de {pacote}/agents/{nome}")
    for nome in desconhecidos:
        rep.aviso(f"`{nome}` não existe no pacote — agente próprio do projeto? "
                  f"Se foi a IA que criou, ninguém o mantém")
    faltando = {p.name for p in (pacote / "agents").glob("*.md")} - {p.name for p in locais}
    if faltando:
        rep.aviso(f"{len(faltando)} agente(s) do pacote não instalados aqui: "
                  f"{', '.join(sorted(faltando)[:6])}"
                  + (" …" if len(faltando) > 6 else ""))


def _secao(texto, titulo):
    m = re.search(rf"^##\s+{re.escape(titulo)}.*?$", texto, re.MULTILINE | re.IGNORECASE)
    if not m:
        return None
    resto = texto[m.end():]
    fim = re.search(r"^##\s", resto, re.MULTILINE)
    return (resto[: fim.start()] if fim else resto).strip()


def bloco_harness(r, rep):
    print(f"\n{NEG}2. Harness (AGENTS.md){FIM}")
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
                 "você já decidiu. O gate `sincronizar-docs` deveria mantê-la viva")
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


def bloco_specs(r, rep):
    print(f"\n{NEG}3. SPECs{FIM}")
    d = r / "docs" / "specs"
    arquivos = sorted(d.glob("*.json")) if d.is_dir() else []
    if not arquivos:
        rep.aviso("nenhuma SPEC em `docs/specs/` — projeto sem contrato "
                  "executável (ok em landing pequena; suspeito no resto)")
        return

    sem_gates, sem_ac, sem_pendencia = [], [], []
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
        tem_pend = any(
            isinstance(v, list) and v
            and all(isinstance(i, dict) and isinstance(i.get("id"), str) for i in v)
            and any(("status" in i) or ("estado" in i) for i in v)
            for k, v in spec.items())
        if not tem_pend:
            sem_pendencia.append(p.name)

    def lista(xs):
        return ", ".join(xs[:8]) + (f" (+{len(xs) - 8})" if len(xs) > 8 else "")

    if sem_gates:
        rep.aviso(f"sprint(s) sem `gates` — o evaluator não tem o que cobrar "
                  f"antes do done: {lista(sem_gates)}")
    if sem_ac:
        rep.aviso(f"feature(s) sem `acceptance_criteria`: {lista(sem_ac)}")
    if sem_pendencia:
        rep.aviso(f"SPEC(s) sem tabela de pendências (ASM/Q, ou o prefixo local): "
                  f"{lista(sem_pendencia)} — sem ela o evaluator perde o freio")
    if not (sem_gates or sem_ac or sem_pendencia):
        rep.ok(f"{len(arquivos)} SPEC(s) com gates, criteria e tabela de pendências")
    rep.ok(f"auditoria completa: `python <pacote>/skills/criar-specs/scripts/"
           f"spec_audit.py <spec> --tests test/ --results vitest.json`")


def bloco_bugs(r, rep):
    print(f"\n{NEG}4. BUGS.md{FIM}")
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
    print(f"\n{NEG}5. docs/ órfãos (na raiz){FIM}")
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


def main(argv):
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pacote", help="raiz do dev-pack (para conferir os agentes)")
    ap.add_argument("--estrito", action="store_true",
                    help="aviso também bloqueia (exit 1)")
    args = ap.parse_args(argv[1:])

    r = raiz()
    pacote = achar_pacote(args.pacote)
    print(f"{NEG}verificar_projeto{FIM} — {r}")

    rep = Relatorio()
    bloco_agentes(r, pacote, rep)
    bloco_harness(r, rep)
    bloco_specs(r, rep)
    bloco_bugs(r, rep)
    bloco_docs(r, rep)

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
