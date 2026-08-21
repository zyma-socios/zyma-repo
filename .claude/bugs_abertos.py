#!/usr/bin/env python3
"""bugs_abertos.py — rollup do que está ABERTO em docs/BUGS.md.

BUGS.md cresce por acúmulo: cada rodada de gate soma linhas, poucas
somem (o ID nunca é reciclado — é trilha de auditoria, de propósito).
Depois de várias sprints o arquivo passa de mil linhas e "quantos bugs
tem esse projeto" vira uma pergunta que só se responde lendo tudo. Este
script faz a única coisa que muda: separa o que ainda pede alguém do
que já foi resolvido, sem reescrever nem reordenar o BUGS.md original.

Três baldes, não dois — porque "aberto" mistura duas coisas que pedem
ações opostas: o que espera VOCÊ e o que espera um TERCEIRO (aprovação
de loja, CNPJ, template de API, resposta do cliente). Misturados, a
contagem assusta sem informar e o que é seu se perde no meio do que não
depende de você:
  - começa com "corrigido", "fechado", "verificado" ou "resolvido"
    (depois de tirar `**negrito**`) → FECHADO.
  - começa com "bloqueado" → BLOQUEADO (aberto, mas a bola não é sua;
    o resto da célula deve dizer quem destrava).
  - qualquer outra coisa (aberto, reaberto, investigando, texto que
    não bateu em nenhum padrão) → ABERTO, com o status cru ao lado —
    o script não tenta ser mais esperto que o texto.

Vocabulário fora do combinado (`aberto` · `investigando` · `corrigido` ·
`verificado` · `bloqueado`) vira AVISO no rodapé: o projeto inventou um
estado, e estado inventado é o que faz o rollup mentir.

Zero dependência externa (só a stdlib), no precedente do
contrast_check.py / spec_audit.py / gerar-indice.py.

Uso:
  python bugs_abertos.py docs/BUGS.md
  python bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md

Saída: markdown agrupado por severidade (🔴 primeiro), ID mais recente
primeiro dentro do grupo, com contagem no topo. Não falha nunca —
ferramenta informativa, não gate; regenerar é manual (rode de novo
depois de mexer no BUGS.md).
"""
import argparse
import re
import sys
from pathlib import Path

FECHADOS = ("corrigido", "fechado", "verificado", "resolvido")
BLOQUEADOS = ("bloqueado",)
# O combinado do template-bugs.md. Fora disto o rollup avisa — não falha:
# ferramenta informativa não vira gate por conta própria.
VOCABULARIO = ("aberto", "investigando", "corrigido", "verificado", "bloqueado")
SEV_ORDEM = {"🔴": 0, "🟡": 1, "🔵": 2}
# Cabeçalhos que o parser reconhece → chave interna. Tabela sem cabeçalho
# (ou com nomes de outra época) cai no mapeamento posicional histórico.
COLUNAS = {
    "id": "id", "data": "data", "sev": "sev", "severidade": "sev",
    "tipo": "tipo", "módulo": "modulo", "modulo": "modulo",
    "spec/us afetado": "spec", "spec/us": "spec", "spec": "spec",
    "status": "status",
}


_PIPE_ESCAPADO = "\x00"


def _celulas(bruta):
    """Divide uma linha de tabela GFM em células.

    GFM exige `\\|` para um `|` literal dentro de uma célula (comum em
    causa raiz que cita `a || b`, shell pipe etc.) — sem tratar isso o
    split por `|` desalinha as colunas a partir dali. Protege antes,
    restaura depois.
    """
    protegida = bruta.replace("\\|", _PIPE_ESCAPADO)
    return [
        c.strip().replace(_PIPE_ESCAPADO, "|")
        for c in protegida.strip().strip("|").split("|")
    ]


def _mapa_de_cabecalho(bruta):
    """`| ID | Data | Sev | Tipo | ... |` → {chave interna: índice}.

    Ler o cabeçalho em vez de contar posições é o que deixa a coluna
    Tipo entrar sem quebrar as tabelas que já existem sem ela.
    """
    mapa = {}
    for i, nome in enumerate(_celulas(bruta)):
        chave = COLUNAS.get(nome.strip().lower())
        if chave and chave not in mapa:
            mapa[chave] = i
    return mapa if {"id", "status"} <= set(mapa) else None


def parse_linhas(texto):
    """Extrai as linhas `| B<n> | ... |` da(s) tabela(s) de bugs.

    Mapeia colunas pelo CABEÇALHO quando ele existe (permite a coluna
    Tipo, e sobrevive a reordenação); sem cabeçalho reconhecível, cai no
    mapeamento posicional histórico — `Status` é sempre a última célula,
    e as colunas do meio (causa raiz, fix) não entram no rollup.
    """
    linhas = []
    mapa = None
    for bruta in texto.splitlines():
        if re.match(r"^\|\s*ID\s*\|", bruta, re.IGNORECASE):
            mapa = _mapa_de_cabecalho(bruta)
            continue
        if not re.match(r"^\|\s*B\d+\s*\|", bruta):
            continue
        celulas = _celulas(bruta)
        if len(celulas) < 8:
            continue
        n_celulas = len(celulas)

        def pega(chave, padrao_posicional, default=""):
            if mapa and chave in mapa and mapa[chave] < len(celulas):
                return celulas[mapa[chave]]
            return celulas[padrao_posicional] if padrao_posicional is not None else default

        id_ = pega("id", 0)
        sev = pega("sev", 2)
        # Status é SEMPRE a última célula, nunca o índice do cabeçalho: uma
        # linha com pipe solto ganha célula extra e o índice passa a apontar
        # para Fix. Foi assim que este script e o /estado divergiram em 2
        # linhas — e duas ferramentas da casa dando números diferentes para
        # a mesma pergunta é pior que qualquer imprecisão das duas.
        status = celulas[-1]
        linhas.append(
            {
                "id": id_,
                "num": int(re.sub(r"\D", "", id_) or 0),
                "data": pega("data", 1),
                "sev": sev if sev in SEV_ORDEM else "🔵",
                "tipo": pega("tipo", None),
                "modulo": pega("modulo", 3),
                "spec": pega("spec", 4),
                "status": status,
                # Quantas células a linha REALMENTE tem — ver `desalinhadas`.
                "n_celulas": n_celulas,
            }
        )
    return linhas


def desalinhadas(linhas, esperado=9):
    """Linhas cuja contagem de células foge do cabeçalho — e por que isso mata.

    ☠️ B400. GFM exige `\\|` para um `|` literal dentro de uma célula.
    `_celulas` já respeita o escape; o que faltava era alguém reparar quando ele
    NÃO foi escrito. Sem escape, a linha ganha células e o texto do Status é
    partido ao meio.

    A mitigação antiga — *"Status é SEMPRE a última célula"* — cobre o caso em
    que o pipe solto está ANTES do Status (a última célula continua sendo ele).
    Ela FALHA quando o pipe solto está DENTRO do Status: aí a última célula é um
    PEDAÇO do status, e a classificação vira sorte.

    ⚠️ Medido em 21/08/2026 sobre 325 linhas: **14 desalinhadas**, e **duas
    classificadas errado** — a B294 (`/correção|corrigi/`, um regex) e a B210,
    ambas FECHADAS e contadas como ABERTAS. O rollup dizia 40 abertas onde havia
    38. Este arquivo é gerado e tratado como autoritativo pelo AGENTS.md; um erro
    silencioso aqui é pior que não ter o arquivo.

    ⚠️ ISTO NÃO CONSERTA A LINHA — só a torna VISÍVEL. Trava que corrige sozinha
    esconde o problema; o conserto é escrever `\\|` na fonte.
    """
    return [l for l in linhas if l.get("n_celulas") not in (None, esperado)]


def _normaliza(status_cru):
    """Tira a ênfase markdown antes de comparar.

    Na prática o status vem escrito `**corrigido** — explicação`, e um
    `.strip("*")` só come as pontas: a primeira palavra sairia como
    `corrigido**` e poluiria o aviso de vocabulário. Some com `*`, `` ` ``
    e `_` de uma vez — só o começo da célula é usado para classificar.
    """
    return re.sub(r"[*`_]", "", status_cru).strip().lower()


def classificar(status_cru):
    """→ 'fechado' | 'bloqueado' | 'aberto'."""
    limpo = _normaliza(status_cru)
    if limpo.startswith(FECHADOS):
        return "fechado"
    if limpo.startswith(BLOQUEADOS):
        return "bloqueado"
    return "aberto"


def fora_do_vocabulario(linhas):
    """Estados inventados pelo projeto → (quantas linhas, onde caíram).

    Reportar o balde junto é o que torna o aviso acionável: um `resolvido`
    contado como fechado é cosmético; um `pausado` contado como aberto
    infla a dívida aparente.
    """
    contagem = {}
    for l in linhas:
        limpo = _normaliza(l["status"])
        if limpo.startswith(VOCABULARIO):
            continue
        # só a primeira palavra: o resto da célula costuma ser a
        # explicação ("bloqueado (Meta — aprovar templates)").
        chave = limpo.split()[0] if limpo else "(vazio)"
        n, _ = contagem.get(chave, (0, None))
        contagem[chave] = (n + 1, classificar(l["status"]))
    return contagem


def _tabela(partes, grupo, com_tipo):
    cab = "| ID | Data | " + ("Tipo | " if com_tipo else "") + "Módulo | SPEC/US | Status |"
    sep = "|----|------|" + ("------|" if com_tipo else "") + "--------|---------|--------|"
    partes.append(cab)
    partes.append(sep)
    for l in sorted(grupo, key=lambda l: -l["num"]):
        tipo = f" {l['tipo']} |" if com_tipo else ""
        partes.append(
            f"| {l['id']} | {l['data']} |{tipo} {l['modulo']} | {l['spec']} | {l['status']} |"
        )


def montar_relatorio(linhas, fonte):
    baldes = {"aberto": [], "bloqueado": [], "fechado": []}
    for l in linhas:
        baldes[classificar(l["status"])].append(l)
    abertos, bloqueados = baldes["aberto"], baldes["bloqueado"]
    com_tipo = any(l.get("tipo") for l in linhas)

    partes = [f"# Bugs abertos — gerado de `{fonte}`\n"]
    partes.append(
        f"{len(linhas)} linhas no total · **{len(abertos)} abertas (com você)** · "
        f"**{len(bloqueados)} bloqueadas (esperando terceiro)** · "
        f"{len(baldes['fechado'])} fechadas.\n"
    )
    partes.append(
        "Snapshot manual — não acompanha o BUGS.md ao vivo. Regenere com "
        "`python bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md` "
        "depois de qualquer rodada de gate ou triagem.\n"
    )

    if not abertos and not bloqueados:
        partes.append("Nada aberto — todas as linhas fecharam.\n")
    else:
        por_sev = {}
        for l in abertos:
            por_sev.setdefault(l["sev"], []).append(l)
        for sev in sorted(por_sev, key=lambda s: SEV_ORDEM.get(s, 9)):
            partes.append(f"\n## {sev} ({len(por_sev[sev])})\n")
            _tabela(partes, por_sev[sev], com_tipo)

        if bloqueados:
            partes.append(f"\n## ⏸️ Bloqueados — a bola não é sua ({len(bloqueados)})\n")
            partes.append(
                "Código pronto ou diagnóstico fechado, esperando alguém de fora "
                "(aprovação, credencial, resposta). Não conta como dívida de "
                "código — cobre o dono da vez.\n"
            )
            _tabela(partes, bloqueados, com_tipo)

    tortas = desalinhadas(linhas)
    if tortas:
        partes.append("\n## ⚠️ Linhas com colunas DESALINHADAS (B400)\n")
        partes.append(
            "Um `|` literal dentro de uma célula sem o escape `\\\\|` parte a linha em "
            "células a mais. Quando o pipe solto cai DENTRO do Status, a última "
            "célula vira um PEDAÇO do status e a classificação abaixo é sorte — "
            "foi assim que duas linhas FECHADAS apareceram como abertas.\n\n"
            "⚠️ O conserto é na FONTE (`docs/BUGS.md`), escrevendo `\\\\|`. Este "
            "aviso não conserta nada — ele só impede que o erro seja silencioso:\n"
        )
        for l in sorted(tortas, key=lambda x: x["num"]):
            partes.append(
                f"- **{l['id']}** — {l['n_celulas']} células (esperado 9) · "
                f"lido como **{classificar(l['status'])}**"
            )
        partes.append("")

    estranhos = fora_do_vocabulario(linhas)
    if estranhos:
        partes.append("\n## ⚠️ Status fora do vocabulário\n")
        partes.append(
            "O combinado é `aberto` · `investigando` · `corrigido` · "
            "`verificado` · `bloqueado` (template-bugs.md). Estes não batem; "
            "cada um está contado no balde indicado — confira se é onde ele "
            "deveria estar:\n"
        )
        for estado, (n, balde) in sorted(estranhos.items(), key=lambda kv: -kv[1][0]):
            partes.append(f"- `{estado}` — {n} linha(s), contadas como **{balde}**")
        partes.append("")

    return "\n".join(partes) + "\n"


def main():
    for fluxo in (sys.stdout, sys.stderr):
        if hasattr(fluxo, "reconfigure"):
            fluxo.reconfigure(encoding="utf-8")

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("bugs_md", help="caminho para docs/BUGS.md")
    ap.add_argument("-o", "--out", help="arquivo de saída (padrão: stdout)")
    args = ap.parse_args()

    caminho = Path(args.bugs_md)
    if not caminho.exists():
        print(f"erro: {caminho} não existe", file=sys.stderr)
        return 2

    linhas = parse_linhas(caminho.read_text(encoding="utf-8"))
    if not linhas:
        print(f"erro: nenhuma linha de tabela `| B<n> | ... |` encontrada em {caminho}", file=sys.stderr)
        return 2

    relatorio = montar_relatorio(linhas, caminho.as_posix())

    if args.out:
        Path(args.out).write_text(relatorio, encoding="utf-8")
        print(f"escrito: {args.out}")
    else:
        print(relatorio)
    return 0


if __name__ == "__main__":
    sys.exit(main())
