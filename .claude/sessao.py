#!/usr/bin/env python3
"""sessao.py — a trava de abertura de sessão do dev-pack.

O problema: o fluxo do pacote (painel → contexto-projeto → trabalho →
gates → sincronizar-docs → evaluator) é 100% texto normativo. Um agente
que não leu, ou que leu há 40 mil tokens, simplesmente não roda. E o
sintoma aparece tarde: sessão inteira de trabalho fora do fluxo, docs
dessincronizadas, gates que ninguém rodou.

Este script é a peça mecânica que falta. Ele não ensina o fluxo (isso é
das skills) — ele **impede que a sessão comece pelo meio**:

  --contexto   (hook SessionStart)  injeta no contexto do agente o estado
               real do projeto + a instrução de abrir pelo painel, e
               TRANCA a sessão (apaga o marcador da sessão anterior).
  --gate       (hook PreToolUse em Write|Edit) nega a edição enquanto a
               sessão estiver trancada, dizendo o que fazer.
  --abrir      destranca. É o que o `painel`/`contexto-projeto` roda ao
               terminar o Passo 0 — e o que VOCÊ roda com --motivo
               quando quiser pular o ritual de propósito.
  --status     leitura humana do estado atual (usado pelo /estado).

Zero dependência externa (só a stdlib), no mesmo regime do
spec_audit.py / bugs_abertos.py / contrast_check.py.

Instalação: copie esta pasta `.claude/` para o projeto e ligue os hooks
em `.claude/settings.json` (modelo em `settings.json.exemplo`, ao lado).
Sem os hooks ligados o script não faz nada sozinho — é opt-in.

Sessões simultâneas na MESMA árvore: a segunda a abrir tranca a primeira,
que precisará rodar o painel de novo. É deliberado — na dúvida, o script
erra para o lado de perguntar.

Sessões em WORKTREES DIFERENTES do mesmo repo NÃO se trancam (ver
`marcador()`). Era o caso que faltava: o repo já tinha três worktrees de
gate vivos e o marcador tinha nome fixo, então abrir uma sessão no
worktree derrubava a sessão da árvore principal no meio do trabalho.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

MARCADOR = ".claude/.sessao-aberta.json"
AGENTS = "AGENTS.md"

try:  # UTF-8 no stdout onde der (Windows/CI podem vir em cp1252)
    sys.stdout.reconfigure(encoding="utf-8")
except (AttributeError, ValueError):
    pass


def raiz():
    """Raiz do projeto: onde o hook foi disparado (cwd do Claude Code)."""
    return Path(os.environ.get("CLAUDE_PROJECT_DIR", ".")).resolve()


def _e_worktree_ligado(r):
    """True se `r` é um worktree LIGADO, não a árvore principal.

    Em worktree ligado, `--git-dir` aponta para
    `<principal>/.git/worktrees/<nome>` e `--git-common-dir` para
    `<principal>/.git`; na árvore principal os dois coincidem. É a
    detecção que o próprio git oferece, sem parsear caminho na unha.
    """
    try:
        g = subprocess.run(["git", "rev-parse", "--git-dir"], cwd=r,
                           capture_output=True, text=True, check=True).stdout.strip()
        c = subprocess.run(["git", "rev-parse", "--git-common-dir"], cwd=r,
                           capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return False
    return bool(g) and bool(c) and Path(g).resolve() != Path(c).resolve()


def marcador(r=None):
    """Onde mora a trava DESTA árvore de trabalho.

    O problema que isto resolve, medido num repo real: o marcador tinha
    nome fixo (`.claude/.sessao-aberta.json`) e o repo tinha três
    worktrees de gate vivos. Duas sessões em árvores diferentes — que são
    trabalhos genuinamente independentes, cada um com seu checkout —
    disputavam o MESMO arquivo, e a segunda a abrir derrubava a primeira
    no meio do trabalho.

    A árvore principal mantém o nome de sempre (nada muda para quem já
    usa). Worktree ligado ganha um sufixo derivado do próprio caminho, e
    aí as travas param de se ver.

    O que NÃO muda: duas sessões na mesma árvore continuam se trancando.
    Ali elas editam os mesmos arquivos, e a trava é justamente o ponto.
    """
    r = r if r is not None else raiz()
    if not _e_worktree_ligado(r):
        return r / MARCADOR
    chave = hashlib.sha256(str(r).encode("utf-8")).hexdigest()[:8]
    return r / ".claude" / f".sessao-aberta-{chave}.json"


def _secao(texto, titulo):
    """Extrai uma seção `## <titulo>` do markdown, até o próximo `## `."""
    padrao = re.compile(rf"^##\s+{re.escape(titulo)}.*?$", re.MULTILINE | re.IGNORECASE)
    m = padrao.search(texto)
    if not m:
        return None
    resto = texto[m.end():]
    fim = re.search(r"^##\s", resto, re.MULTILINE)
    return (resto[: fim.start()] if fim else resto).strip()


def handoff(r):
    """Primeira linha do docs/HANDOFF.md, se houver um aberto.

    Handoff é o bilhete de meio de sprint que atravessa um reset de
    contexto. Quem retoma precisa saber que ele existe ANTES de reabrir a
    SPEC — é o doc mais fresco sobre "onde paramos".
    """
    caminho = r / "docs" / "HANDOFF.md"
    if not caminho.is_file():
        return None
    for linha in caminho.read_text(encoding="utf-8", errors="replace").splitlines():
        if linha.strip() and not linha.lstrip().startswith("<!--"):
            return linha.lstrip("# ").strip()[:110]
    return "(HANDOFF.md vazio)"


def diagnostico():
    """O que o agente precisa saber ANTES de escrever a primeira linha."""
    r = raiz()
    linhas, faltando = [], []

    agents = r / AGENTS
    if not agents.exists():
        faltando.append(
            "`AGENTS.md` NÃO EXISTE — sem constituição, o agente re-decide "
            "tudo. Rode `herdar-projeto` (projeto com código) ou copie "
            "`portable/templates/AGENTS.md` (projeto novo)."
        )
    else:
        t = agents.read_text(encoding="utf-8", errors="replace")
        estado = _secao(t, "Estado atual")
        if estado:
            linhas.append("**Estado atual (do AGENTS.md):**\n" + estado[:1500])
        else:
            faltando.append(
                "`AGENTS.md` não tem a seção **## Estado atual** — é ela que "
                "diz o que a sessão anterior já sabia. Sem ela, esta sessão "
                "vai reperguntar o que já foi decidido. O gate "
                "`sincronizar-docs` deveria mantê-la viva: crie-a no "
                "fechamento de hoje."
            )
        h = handoff(r)
        if h:
            linhas.append("**Handoff aberto (docs/HANDOFF.md):** " + h
                          + "\n  Leia-o ANTES da SPEC: é o mais fresco sobre onde paramos.")
        if not _secao(t, "Composição"):
            faltando.append(
                "`AGENTS.md` não tem o bloco **## Composição** (normas por "
                "superfície). Enquanto ele não existir, nenhuma NR/ISO está "
                "ativa e os `T-*` não entram nos gates. Rode o seletor da "
                "skill `normas`."
            )

    specs = sorted((r / "docs" / "specs").glob("*.json")) if (r / "docs" / "specs").is_dir() else []
    if specs:
        linhas.append(f"**SPECs**: {', '.join(p.name for p in specs)}")
        sem_gates = []
        for p in specs:
            try:
                d = json.loads(p.read_text(encoding="utf-8"))
            except (ValueError, OSError):
                continue
            vazios = [s.get("id") for s in d.get("sprints", []) if not s.get("gates")]
            if vazios:
                sem_gates.append(f"{p.name} (sprints {vazios})")
        if sem_gates:
            faltando.append(
                "SPEC com sprint sem `gates` — o evaluator não tem o que "
                "cobrar antes do `done`: " + " · ".join(sem_gates)
            )
    else:
        linhas.append("**SPECs**: nenhuma em `docs/specs/`.")

    # Conformidade da INSTALAÇÃO e do CI — o que só era conferido no
    # fechamento. Falha ABERTO: qualquer problema aqui vira silêncio, nunca
    # sessão travada. O import é tolerante porque o `verificar_projeto.py`
    # é opcional no projeto.
    try:
        from verificar_projeto import conformidade_curta
        rotulo, achados = conformidade_curta(r)
        if rotulo:
            linhas.append(f"**Tipo de projeto**: {rotulo}")
        if achados:
            faltando += achados
    except Exception:
        pass

    return linhas, faltando


FECHADOS = ("corrigido", "fechado", "verificado", "resolvido")
ORDEM_PROGRESS = {"in_progress": 0, "review": 1, "blocked": 2, "pending": 3, "done": 9}


def _specs(r):
    d = r / "docs" / "specs"
    for p in sorted(d.glob("*.json")) if d.is_dir() else []:
        try:
            yield p, json.loads(p.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            continue


def sprint_ativo(r):
    """O sprint que está sendo trabalhado — (arquivo, spec, sprint) ou None.

    "Ativo" é o menos avançado que ainda não fechou: in_progress antes de
    review, review antes de pending. Sprint `done` nunca é ativo. Sem
    nenhum candidato, a SPEC acabou — e isso também é uma resposta.
    """
    melhor = None
    for p, spec in _specs(r):
        for s in spec.get("sprints") or []:
            prog = str(s.get("progress", "pending")).lower()
            if prog == "done":
                continue
            peso = ORDEM_PROGRESS.get(prog, 5)
            if melhor is None or peso < melhor[0]:
                melhor = (peso, p, spec, s)
    return melhor[1:] if melhor else None


def pendencias_que_afetam(spec, sprint):
    """ASM/Q/P abertas cujo campo `afeta` toca este sprint ou suas features.

    Lê QUALQUER tabela de pendência (o prefixo é do projeto, não do
    pacote): basta ser lista de objetos com `id` e um estado.
    """
    alvos = {str(sprint.get("id"))}
    alvos |= {str(f.get("id")) for f in sprint.get("features") or []}
    abertas = []
    for chave, valor in spec.items():
        if not isinstance(valor, list):
            continue
        for item in valor:
            if not isinstance(item, dict) or not isinstance(item.get("id"), str):
                continue
            estado = str(item.get("status") or item.get("estado") or "").lower()
            if not estado or not estado.startswith(("aberta", "aberto", "pendente")):
                continue
            afeta = {str(a) for a in (item.get("afeta") or [])}
            afeta |= {str(item[k]) for k in ("sprint", "feature") if item.get(k) is not None}
            if afeta & alvos or not afeta:
                texto = item.get("texto") or item.get("pergunta") or ""
                abertas.append((item["id"], texto[:70], chave))
    return abertas


def contar_bugs(r):
    """(por_severidade_aberto, bloqueados, total). Mesma heurística do
    bugs_abertos.py — generosa para o lado aberto, de propósito."""
    caminho = r / "docs" / "BUGS.md"
    if not caminho.is_file():
        return None
    abertos, bloqueados, total = {}, 0, 0
    for linha in caminho.read_text(encoding="utf-8", errors="replace").splitlines():
        if not re.match(r"^\|\s*B\d+\s*\|", linha):
            continue
        # `\|` escapado (comum em causa raiz que cita `a || b`) desalinha o
        # split e troca a última célula — que é justamente o Status. Mesmo
        # tratamento do bugs_abertos.py: os dois TÊM que dar o mesmo número,
        # senão o rollup e o /estado se contradizem na frente do usuário.
        protegida = linha.replace("\\|", "\x00")
        celulas = [c.strip().replace("\x00", "|")
                   for c in protegida.strip().strip("|").split("|")]
        if len(celulas) < 8:
            continue
        total += 1
        status = re.sub(r"[*`_]", "", celulas[-1]).strip().lower()
        if status.startswith(FECHADOS):
            continue
        if status.startswith("bloqueado"):
            bloqueados += 1
            continue
        sev = celulas[2] if celulas[2] in ("🔴", "🟡", "🔵") else "🔵"
        abertos[sev] = abertos.get(sev, 0) + 1
    return abertos, bloqueados, total


def texto_de_abertura():
    linhas, faltando = diagnostico()
    partes = [
        "SESSÃO NOVA — o fluxo do dev-pack ainda não foi aberto neste projeto.",
        "",
        "Antes de escrever ou editar QUALQUER arquivo: rode a skill `painel` "
        "(ou `/painel`). Ela situa a sessão, recomenda o workflow e faz "
        "handoff para o `contexto-projeto` (Passo 0: modo, tipo, workflow). "
        "Ao terminar o Passo 0, rode `python .claude/sessao.py --abrir` — "
        "sem isso as edições ficam bloqueadas.",
        "",
    ]
    partes += linhas
    if faltando:
        partes += ["", "**Pendências de fluxo detectadas agora** (leve para o fechamento):"]
        partes += [f"- {f}" for f in faltando]
    return "\n".join(partes)


def cmd_contexto():
    alvo = marcador()
    alvo.unlink(missing_ok=True)  # sessão nova nasce trancada
    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "SessionStart",
            "additionalContext": texto_de_abertura(),
        }
    }, ensure_ascii=False))
    return 0


def _nega(motivo):
    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": motivo,
        }
    }, ensure_ascii=False))
    return 0


def _resultado_da_escrita(entrada):
    """O conteúdo que o arquivo TERIA depois desta ferramenta.

    Write traz o texto inteiro; Edit traz a troca. Reconstruir o resultado
    é o que permite decidir ANTES de gravar — verificador que roda depois
    depende de alguém lembrar de rodá-lo, e foi assim que um sprint fechou
    sem gate nenhum.
    """
    ti = entrada.get("tool_input") or {}
    caminho = ti.get("file_path", "")
    if not caminho:
        return None, None
    alvo = Path(caminho)
    if "content" in ti:
        return alvo, ti["content"]
    if "old_string" in ti and "new_string" in ti:
        try:
            atual = alvo.read_text(encoding="utf-8")
        except OSError:
            return alvo, None
        return alvo, atual.replace(ti["old_string"], ti["new_string"])
    return alvo, None


def _trava_do_done(entrada):
    """Nega a escrita que marca sprint `done` sem prova de gate.

    Só olha SPEC.json e só se importa com `done` — qualquer outra edição
    passa direto. Falha ABERTO de propósito: se não der para parsear o
    resultado, não bloqueia (trava que chuta vira trava desligada).
    """
    alvo, novo = _resultado_da_escrita(entrada)
    if alvo is None or novo is None:
        return None
    partes = [x.lower() for x in alvo.parts]
    if alvo.suffix != ".json" or "specs" not in partes or '"done"' not in novo:
        return None
    try:
        spec = json.loads(novo)
    except ValueError:
        return None
    try:
        from verificar_projeto import gates_sem_prova
    except ImportError:
        return None
    # ☠️ SÓ O QUE ESTA EDIÇÃO MUDA.
    #
    # A primeira versão desta trava olhava o arquivo INTEIRO: se a SPEC
    # continha qualquer `done` sem prova, toda escrita nela era negada —
    # inclusive uma que não tocasse em `progress`. Medido numa base real:
    # 23 sprints `done` com gates declarados e `gates_executados` vazio, o
    # que tornaria a SPEC literalmente INEDITÁVEL. Trava que impede o
    # trabalho legítimo é trava que alguém desliga, e aí ela não protege
    # mais nada.
    #
    # O contrato certo é sobre a TRANSIÇÃO: só bloqueia o sprint que ESTA
    # edição está levando para `done` (ou cujo registro de prova ela está
    # piorando). Dívida legada continua aparecendo — no `verificar_projeto`
    # e no `spec_audit`, que é onde ela deve ser paga — sem sequestrar o
    # teclado de quem está trabalhando em outra coisa.
    antes = []
    try:
        anterior = json.loads(alvo.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        anterior = None
    if anterior is not None:
        antes = gates_sem_prova(anterior)
    ja_existia = {(sid, m) for sid, m, _ in antes}

    achados = [a for a in gates_sem_prova(spec)
               if (a[0], a[1]) not in ja_existia]

    # Dos que sobraram, só severidade `erro` bloqueia. `contra` AUSENTE é
    # aviso — registro legado não ganha o campo retroativamente. O que
    # bloqueia é a afirmação INCONSISTENTE: gates do mesmo sprint que
    # mediram commits diferentes (o bug real das rodadas 19–21).
    problemas = [(sid, m) for sid, m, sev in achados if sev == "erro"]
    avisos = [(sid, m) for sid, m, sev in achados if sev != "erro"]
    if not problemas:
        return None
    linhas = [
        "Escrita bloqueada: esta edição marca sprint como `done` sem prova de "
        "que os gates rodaram.",
        "",
    ]
    for sid, motivo in problemas[:8]:
        linhas.append(f"- sprint {sid}: {motivo}")
    linhas += [
        "",
        "Declarar gate não é rodar gate. Rode cada gate do sprint e registre "
        "em `gates_executados`:",
        '  {"gate": "testar-sistema:features", "quando": "AAAA-MM-DD", '
        '"resultado": "verde", "evidencia": "npm test → 42 passed, 0 failed", '
        '"contra": "<git rev-parse HEAD>"}',
        "",
        "O `contra` é o commit que o gate MEDIU. Sem ele, três gates da mesma "
        "leva já reprovaram uma árvore que não era mais o HEAD — dois pelo "
        "defeito que o commit seguinte tinha consertado.",
        "",
        "E `done` é veredito do `evaluator`, não seu: rode o agente, guarde o "
        "relatório e cite-o em `evaluator_relatorio`.",
        "",
        "Gate que não se aplica a este sprint sai de `gates` COM o dono junto — "
        "não fica declarado e não rodado.",
    ]
    if avisos:
        linhas += ["", f"(+{len(avisos)} aviso[s] que não bloqueiam: "
                       f"{avisos[0][1]})"]
    return "\n".join(linhas)


def cmd_gate():
    try:
        entrada = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        entrada = {}

    # A trava do `done` vale SEMPRE — inclusive com a sessão já aberta. A
    # outra trava (o ritual de abertura) some depois do --abrir; esta não
    # pode sumir, porque o fechamento indevido acontece justamente no fim,
    # com a sessão aberta há horas.
    motivo_done = _trava_do_done(entrada)
    if motivo_done:
        return _nega(motivo_done)

    return _cmd_gate_ritual(entrada)


def _cmd_gate_ritual(entrada):
    if marcador().exists():
        return 0  # sessão aberta pelo ritual — segue a vida
    caminho = (entrada.get("tool_input") or {}).get("file_path", "")

    _, faltando = diagnostico()
    motivo = [
        "Edição bloqueada: a sessão ainda não foi aberta pelo fluxo do dev-pack.",
        f"(arquivo pretendido: {caminho})" if caminho else "",
        "",
        "Faça nesta ordem, sem pular:",
        "1. Rode a skill `painel` — ela situa a sessão e recomenda o workflow.",
        "2. Rode `contexto-projeto` Passo 0 (modo · tipo · workflow) e entregue o briefing.",
        "3. `python .claude/sessao.py --abrir` — destrava e registra a abertura.",
        "",
        "Se o usuário QUISER pular (correção de uma linha, exploração), quem "
        "pula é ele: `python .claude/sessao.py --abrir --motivo \"...\"`. "
        "Não decida isso por ele.",
    ]
    if faltando:
        motivo += ["", "Já detectado neste projeto:"] + [f"- {f}" for f in faltando]

    return _nega("\n".join(p for p in motivo if p != ""))


def cmd_abrir(args):
    alvo = marcador()
    alvo.parent.mkdir(parents=True, exist_ok=True)
    alvo.write_text(json.dumps({
        "aberta_em": datetime.now().isoformat(timespec="seconds"),
        "modo": args.modo,
        "workflow": args.workflow,
        "motivo": args.motivo,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"sessão aberta ({alvo.relative_to(raiz())}) — edições liberadas.")
    if args.motivo:
        print(f"ritual pulado a pedido do usuário: {args.motivo}")
    return 0


def cmd_status():
    """O 'onde estamos' — o que o /estado consome.

    Cabe numa tela de propósito: quem pergunta "e agora?" quer UMA ação,
    não um relatório. O detalhe de cada item mora no arquivo dele.
    """
    r = raiz()
    alvo = marcador(r)
    if alvo.exists():
        try:
            d = json.loads(alvo.read_text(encoding="utf-8"))
            extra = " · ".join(f"{k}={v}" for k, v in d.items() if v)
        except (ValueError, OSError):
            extra = "(marcador ilegível)"
        print(f"Sessão   🟢 ABERTA — {extra}")
    else:
        print("Sessão   🔴 TRANCADA — rode o `painel` e depois `--abrir`.")

    proxima = None
    h = handoff(r)
    if h:
        print(f"Handoff  📄 {h}")
    ativo = sprint_ativo(r)
    if ativo:
        arq, spec, s = ativo
        prog = str(s.get("progress", "pending"))
        print(f"Sprint   {s.get('id')} · {s.get('nome', '(sem nome)')} · "
              f"{prog} · {arq.name}")
        if s.get("entregavel"):
            print(f"         entregável: {str(s['entregavel'])[:90]}")

        if h and prog == "done":
            print("         ⚠️ handoff aberto com sprint `done` — o "
                  "`sincronizar-docs` não absorveu nem apagou o HANDOFF.md")
            proxima = ("Rodar `sincronizar-docs`: absorver o docs/HANDOFF.md "
                       "(decisão → D*, lição → Não repetir) e apagá-lo.")

        gates = s.get("gates") or []
        if gates:
            print(f"Gates    {' · '.join(map(str, gates))}")
            print("         (o script NÃO sabe se rodaram — quem confere o "
                  "relatório de cada um é o evaluator)")
        else:
            print("Gates    ❌ NENHUM declarado — o evaluator não tem o que "
                  "cobrar antes do done")
            proxima = ("Preencher `gates` do sprint na SPEC a partir das "
                       "categorias das features (autofill-por-categoria.md).")

        abertas = pendencias_que_afetam(spec, s)
        if abertas:
            print(f"Em aberto {len(abertas)} pendência(s) afetando este sprint:")
            for pid, texto, _ in abertas[:5]:
                print(f"         {pid} — {texto}")
            if len(abertas) > 5:
                print(f"         (+{len(abertas) - 5})")
            proxima = proxima or (
                f"Resolver {abertas[0][0]} — o evaluator bloqueia o done com "
                f"pendência aberta que afeta a entrega.")
        else:
            print("Em aberto nenhuma pendência registrada afetando este sprint")
        proxima = proxima or (
            f"Seguir o sprint {s.get('id')} ({prog}); ao terminar, `/fechar-sprint`.")
    else:
        tem_spec = any(True for _ in _specs(r))
        print("Sprint   nenhum sprint em aberto"
              + (" — todos `done`" if tem_spec else " (não há SPEC em docs/specs/)"))
        proxima = ("Rodar `criar-specs` para a próxima feature."
                   if tem_spec else "Rodar `/painel` e escolher o workflow.")

    bugs = contar_bugs(r)
    if bugs is not None:
        por_sev, bloqueados, total = bugs
        n = sum(por_sev.values())
        detalhe = " ".join(f"{s}{q}" for s, q in sorted(por_sev.items())) or "—"
        print(f"Bugs     {n} aberto(s) com você [{detalhe}] · "
              f"{bloqueados} bloqueado(s) esperando terceiro · {total} linhas no log")

    linhas, faltando = diagnostico()
    estado = next((l for l in linhas if l.startswith("**Estado atual")), None)
    if estado:
        print("\n" + estado)

    if faltando:
        print("\n⚠️ Pendências de fluxo:")
        for f in faltando:
            print(f"- {f}")

    print(f"\n➡️  Próximo passo: {proxima}")
    return 0


def main():
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--contexto", action="store_true", help="hook SessionStart")
    g.add_argument("--gate", action="store_true", help="hook PreToolUse (Write|Edit)")
    g.add_argument("--abrir", action="store_true", help="destranca a sessão")
    g.add_argument("--status", action="store_true", help="leitura humana")
    ap.add_argument("--modo", help="🟢 minimalista · 🟡 moderado · 🔴 full")
    ap.add_argument("--workflow", help="W1..W8")
    ap.add_argument("--motivo", help="por que o ritual foi pulado (decisão do usuário)")
    args = ap.parse_args()

    if args.contexto:
        return cmd_contexto()
    if args.gate:
        return cmd_gate()
    if args.abrir:
        return cmd_abrir(args)
    return cmd_status()


if __name__ == "__main__":
    sys.exit(main())
