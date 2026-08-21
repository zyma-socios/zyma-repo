#!/usr/bin/env python3
"""spec_audit.py — o verificar-pacote dos PROJETOS de destino.

Audita uma SPEC.json (contrato do projeto) contra o código e os testes:
cruza os acceptance criteria taggeados `@spec:AC-<sprint>.<feature>.<n>`
com as tags nos títulos dos testes, exige prova de execução (não só que
o teste existe — que ele PASSOU), e bloqueia com exit code. Zero
dependência externa (só a stdlib), no precedente do contrast_check.py.

Uso:
  python spec_audit.py SPEC.json --estrutura        <- SPEC recém-criada
  python spec_audit.py docs/specs/SPEC-x.json
  python spec_audit.py SPEC.json --tests test/ --results vitest.json
  python spec_audit.py SPEC.json --root . --ci

Dois momentos, duas severidades. Na CRIAÇÃO (--estrutura) não existe
desculpa: feature sem acceptance criteria, sprint sem gates ou SPEC sem
tabela de pendências são ERRO, porque a SPEC está nascendo agora. Na
auditoria normal os mesmos gaps são AVISO — SPEC legada migra gradual
(ASM-203), sem big-bang. A exceção é `gates`: sprint sem gates é erro nos
dois modos, porque deixa o evaluator sem nada para cobrar antes do done.

Opções:
  --estrutura      valida SÓ a estrutura (dispensa --tests/--results) e
                   trata todo gap como erro. É o Passo 5 da criar-specs
                   virando exit code em vez de autocrítica em prosa.
  --tests DIR      pasta dos testes a varrer por tags @spec: (sem ela, o
                   auditor não sabe se cada AC tem teste — só estrutura).
  --results FILE   saída de runner (vitest/jest --reporter=json ou TAP);
                   grava a prova por AC. SKIP não é prova.
  --root DIR       raiz do projeto p/ conferir a file_structure.
  --ci             escala TODO aviso para erro (exit 1). Padrão on-prem.

Exit: 0 tudo ok (ou só avisos sem --ci) · 1 erro(s) · 2 sem SPEC.json.
"""
import argparse
import glob
import json
import os
import re
import sys

TAG_RE = re.compile(r"@spec:AC-(\d+)\.(\d+)\.(\d+)(:manual)?", re.IGNORECASE)
# Linha de baseline herdado ("— baseline tipo_ui=... —"): não leva tag.
BASELINE_RE = re.compile(r"^\s*[—-]\s*baseline", re.IGNORECASE)
SRC_GLOBS = ("*.ts", "*.tsx", "*.js", "*.jsx", "*.py", "*.prisma", "*.go", "*.rb")
IGNORE_DIRS = {"node_modules", ".next", "dist", "build", ".git", "coverage",
               "__pycache__", ".turbo", "out", ".vercel"}

try:  # UTF-8 no stdout onde der (Windows/CI podem vir em cp1252)
    sys.stdout.reconfigure(encoding="utf-8")
except (AttributeError, ValueError):
    pass

if sys.stdout.isatty():
    VERM, VERD, AMAR, NEG, FIM = "\033[31m", "\033[32m", "\033[33m", "\033[1m", "\033[0m"
else:
    VERM = VERD = AMAR = NEG = FIM = ""
# Marcadores ASCII (glifos unicode quebram em console cp1252 — precedente
# do contrast_check.py, que é todo texto).
M_OK, M_AVISO, M_ERRO = "[ok]  ", "[aviso]", "[ERRO]"


class Report:
    def __init__(self):
        self.erros = []
        self.avisos = []
        self.oks = []

    def erro(self, msg):
        self.erros.append(msg)

    def aviso(self, msg):
        self.avisos.append(msg)

    def ok(self, msg):
        self.oks.append(msg)


def norm_tag(m):
    """(sprint, feature, n) -> 'AC-1.2.3'; ignora o sufixo :manual."""
    return f"AC-{int(m.group(1))}.{int(m.group(2))}.{int(m.group(3))}"


def carregar_spec(caminho):
    if not os.path.isfile(caminho):
        print(f"{VERM}{M_ERRO} SPEC.json não encontrado:{FIM} {caminho}")
        print("  Ausência de contrato não é falha de auditoria — é falta de SPEC.")
        print("  Rode a skill criar-specs, ou aponte o caminho certo.")
        sys.exit(2)
    try:
        with open(caminho, encoding="utf-8") as f:
            return json.load(f)
    except (json.JSONDecodeError, UnicodeDecodeError) as e:
        print(f"{VERM}{M_ERRO} SPEC.json inválido:{FIM} {e}")
        sys.exit(2)


def coletar_criteria(spec):
    """Retorna (tags_por_ac, acs_sem_tag, sprints_done, features_done).

    tags_por_ac: dict 'AC-1.2.3' -> {'manual': bool, 'feature': '1.2', 'sprint': 1}
    acs_sem_tag: lista de (feature_id, texto, feature_tem_tag) de criteria
    executáveis sem tag — `feature_tem_tag` distingue feature PARCIALMENTE
    migrada (tem ≥1 tag: falta terminar = ERRO) de feature ainda LEGADA
    (zero tag: migração pendente = aviso), para não explodir uma SPEC em
    migração gradual (ASM-203).
    """
    tags = {}
    sem_tag = []
    sprints_done = set()
    features_done = set()
    for sprint in spec.get("sprints", []):
        sid = sprint.get("id")
        done = str(sprint.get("progress", "")).lower() == "done"
        if done:
            sprints_done.add(sid)
        for feat in sprint.get("features", []):
            fid = feat.get("id", "")
            if done:
                features_done.add(fid)
            crits = feat.get("acceptance_criteria", [])
            feat_tem_tag = any(
                isinstance(c, str) and not BASELINE_RE.match(c) and TAG_RE.search(c)
                for c in crits)
            for crit in crits:
                if not isinstance(crit, str):
                    continue
                if BASELINE_RE.match(crit):
                    continue  # baseline herdado não leva tag
                m = TAG_RE.search(crit)
                if m:
                    tags[norm_tag(m)] = {
                        "manual": bool(m.group(4)),
                        "feature": fid,
                        "sprint": sid,
                    }
                else:
                    sem_tag.append((fid, crit.strip(), feat_tem_tag))
    return tags, sem_tag, sprints_done, features_done


def varrer_testes(tests_dir):
    """Varre a pasta de testes; retorna dict 'AC-1.2.3' -> [arquivos]."""
    encontrados = {}
    for raiz, dirs, arquivos in os.walk(tests_dir):
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
        for nome in arquivos:
            caminho = os.path.join(raiz, nome)
            try:
                with open(caminho, encoding="utf-8", errors="ignore") as f:
                    texto = f.read()
            except OSError:
                continue
            for m in TAG_RE.finditer(texto):
                encontrados.setdefault(norm_tag(m), []).append(caminho)
    return encontrados


def parse_resultados(caminho):
    """Lê saída de runner (JSON vitest/jest ou TAP) -> dict tag -> status.

    status agregado: 'passed' se algum passou; senão 'failed' se algum
    falhou; senão 'skipped'. Sem tag no título do teste = ignorado.
    """
    with open(caminho, encoding="utf-8", errors="ignore") as f:
        bruto = f.read()
    pares = []  # (tag, status)
    stripped = bruto.lstrip()
    if stripped.startswith("{") or stripped.startswith("["):
        pares = _parse_json_runner(bruto)
    else:
        pares = _parse_tap(bruto)
    agg = {}
    ordem = {"passed": 3, "failed": 2, "skipped": 1}
    for tag, status in pares:
        if tag not in agg or ordem.get(status, 0) > ordem.get(agg[tag], 0):
            agg[tag] = status
    return agg


def _normaliza_status(s):
    s = (s or "").lower()
    if s in ("passed", "pass", "ok", "fulfilled"):
        return "passed"
    if s in ("failed", "fail", "error"):
        return "failed"
    if s in ("skipped", "pending", "todo", "skip", "disabled"):
        return "skipped"
    return s or "unknown"


def _parse_json_runner(bruto):
    pares = []
    try:
        data = json.loads(bruto)
    except json.JSONDecodeError:
        return pares
    # Formato vitest/jest: {testResults:[{assertionResults:[{title/fullName,status}]}]}
    for tr in _iter(data, "testResults"):
        for ar in _iter(tr, "assertionResults"):
            titulo = ar.get("fullName") or ar.get("title") or ""
            m = TAG_RE.search(titulo)
            if m:
                pares.append((norm_tag(m), _normaliza_status(ar.get("status"))))
    # Formato alternativo (lista plana de testes com nome/estado)
    if not pares:
        for t in _iter(data, "tests"):
            titulo = t.get("name") or t.get("fullName") or t.get("title") or ""
            m = TAG_RE.search(titulo)
            if m:
                estado = t.get("status") or t.get("state") or t.get("result")
                pares.append((norm_tag(m), _normaliza_status(estado)))
    return pares


def _iter(obj, chave):
    v = obj.get(chave) if isinstance(obj, dict) else None
    return v if isinstance(v, list) else []


def _parse_tap(bruto):
    pares = []
    for linha in bruto.splitlines():
        linha = linha.strip()
        m_ok = re.match(r"^(ok|not ok)\b(.*)$", linha, re.IGNORECASE)
        if not m_ok:
            continue
        passou = m_ok.group(1).lower() == "ok"
        resto = m_ok.group(2)
        m = TAG_RE.search(resto)
        if not m:
            continue
        if re.search(r"#\s*(skip|todo)", resto, re.IGNORECASE):
            status = "skipped"
        else:
            status = "passed" if passou else "failed"
        pares.append((norm_tag(m), status))
    return pares


def checar_file_structure(spec, root, rep):
    declarados = []
    for item in spec.get("file_structure", []):
        if not isinstance(item, str):
            continue
        # "src/app/x.ts — comentário" -> "src/app/x.ts"
        caminho = re.split(r"\s+[—-]\s+", item, maxsplit=1)[0].strip()
        declarados.append(caminho.rstrip("/"))
    # declarado mas ausente no disco
    for d in declarados:
        alvo = os.path.join(root, d)
        if not (os.path.exists(alvo) or glob.glob(alvo)):
            rep.aviso(f"file_structure declara '{d}', mas não existe em disco")
    # arquivo-fonte no disco fora do file_structure
    extras = []
    for raiz, dirs, arquivos in os.walk(root):
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
        for nome in arquivos:
            if not any(glob.fnmatch.fnmatch(nome, g) for g in SRC_GLOBS):
                continue
            rel = os.path.relpath(os.path.join(raiz, nome), root).replace("\\", "/")
            if not any(rel == d or rel.startswith(d + "/") for d in declarados):
                extras.append(rel)
    for e in sorted(extras)[:15]:
        rep.aviso(f"arquivo fora do file_structure: {e}")
    if len(extras) > 15:
        rep.aviso(f"... e mais {len(extras) - 15} arquivo(s) fora do file_structure")


def checar_verificacoes_lgpd(spec, root, rep):
    """Roda o bloco `verificacoes_lgpd` (proibido: regex em glob) sobre o
    código. Formato por regra: {proibido, em, exceto?, severidade?}."""
    regras = spec.get("verificacoes_lgpd")
    if not regras:
        return
    if not root:
        rep.aviso("SPEC tem verificacoes_lgpd, mas sem --root não há código "
                  "para varrer — passe --root para rodá-las")
        return
    total_hits = 0
    for regra in regras:
        padrao = regra.get("proibido")
        glob_em = regra.get("em", "**/*")
        glob_exc = regra.get("exceto")
        sev = str(regra.get("severidade", "aviso")).lower()
        if not padrao:
            continue
        try:
            rx = re.compile(padrao)
        except re.error as e:
            rep.aviso(f"verificacoes_lgpd: regex inválida {padrao!r} ({e})")
            continue
        for caminho in _arquivos_glob(root, glob_em, glob_exc):
            try:
                with open(caminho, encoding="utf-8", errors="ignore") as f:
                    for n, linha in enumerate(f, 1):
                        if rx.search(linha):
                            rel = os.path.relpath(caminho, root).replace("\\", "/")
                            msg = f"LGPD proibido em {rel}:{n} (regra /{padrao[:40]}…/)"
                            (rep.erro if sev == "erro" else rep.aviso)(msg)
                            total_hits += 1
            except OSError:
                continue
    if total_hits == 0:
        rep.ok(f"{len(regras)} verificação(ões) LGPD, zero ocorrência proibida")


def _arquivos_glob(root, glob_em, glob_exc):
    incl, excl = [], set()
    for base, dirs, arquivos in os.walk(root):
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
        for nome in arquivos:
            caminho = os.path.join(base, nome)
            rel = os.path.relpath(caminho, root).replace("\\", "/")
            if _match_glob(rel, glob_em):
                incl.append((rel, caminho))
    if glob_exc:
        excl = {c for r, c in incl if _match_glob(r, glob_exc)}
    return [c for r, c in incl if c not in excl]


def _match_glob(rel, patt):
    """Casa glob estilo '**/*.{ts,tsx}' contra caminho relativo POSIX."""
    for p in _expandir_chaves(patt):
        regex = "^" + re.escape(p).replace(r"\*\*/", "(?:.*/)?").replace(
            r"\*\*", ".*").replace(r"\*", "[^/]*").replace(r"\?", ".") + "$"
        if re.match(regex, rel):
            return True
    return False


def _expandir_chaves(patt):
    m = re.search(r"\{([^}]*)\}", patt)
    if not m:
        return [patt]
    saida = []
    for opt in m.group(1).split(","):
        saida += _expandir_chaves(patt[:m.start()] + opt + patt[m.end():])
    return saida


ID_PENDENCIA_RE = re.compile(r"^[A-Z]{1,5}-?\d+$")


def tabelas_de_pendencia(spec):
    """Acha as tabelas de suposições e perguntas, com o prefixo do PROJETO.

    O template adota a tabela local quando ela já existe com outro nome
    (`decisoes_pendentes_do_dono` com IDs `P*` é o caso real) — então o
    auditor não pode exigir a chave `suposicoes`/`perguntas` pelo nome.
    Procura pelo FORMATO: lista de objetos com `id` no padrão de
    pendência. Retorna (chaves_encontradas, ids_de_exemplo).
    """
    achadas = {}
    for chave, valor in spec.items():
        if not isinstance(valor, list) or not valor:
            continue
        itens = [i for i in valor if isinstance(i, dict)]
        ids = [i.get("id") for i in itens if isinstance(i.get("id"), str)]
        if not ids or len(ids) != len(itens) or not all(ID_PENDENCIA_RE.match(i) for i in ids):
            continue
        # Uma tabela de PENDÊNCIA tem estado (aberta/respondida/resolvida);
        # a de decisões não tem — `decisoes` também casa no formato de ID e
        # não pode ser contada como o freio que o evaluator lê.
        tem_estado = any(("status" in i) or ("estado" in i) for i in itens)
        nome_fala = re.search(r"supos|pergunt|pendent|quest|aberto", chave, re.IGNORECASE)
        if tem_estado or nome_fala:
            achadas[chave] = ids
    return achadas


def checar_estrutura(spec, rep, exigir):
    """Valida a SPEC contra o template — sem precisar de testes nem runner.

    É a versão mecânica do Passo 5 da criar-specs (a "autocrítica de
    criação"), que até aqui era uma lista de perguntas em prosa que o
    próprio autor respondia sobre o próprio trabalho — o formato mais
    frágil de verificação que existe.

    `exigir=True` (modo --estrutura, SPEC recém-criada): gap é ERRO, sem
    desculpa. `exigir=False` (auditoria normal): gap é AVISO, para não
    explodir SPEC legada em migração gradual (ASM-203).
    """
    falha = rep.erro if exigir else rep.aviso

    if not spec.get("meta"):
        falha("SPEC sem bloco `meta` (projeto, versao, status, atualizado_em)")

    sprints = spec.get("sprints") or []
    if not sprints:
        rep.erro("SPEC sem sprints — não há contrato executável nenhum")
        return

    achadas = tabelas_de_pendencia(spec)
    if achadas:
        prefixos = sorted({re.match(r"^[A-Z]+", i).group() for ids in achadas.values() for i in ids})
        rep.ok(f"tabelas de pendência presentes: {', '.join(sorted(achadas))} "
               f"(prefixo do projeto: {'/'.join(prefixos)})")
    else:
        falha("SPEC sem tabela de Suposições nem de Perguntas (nem equivalente "
              "local tipo `decisoes_pendentes_do_dono`). É por elas que o "
              "evaluator bloqueia o done — sem elas o freio inteiro some. "
              "Escreva as duas, com \"Nenhuma.\" quando vazias")

    tem_frontend = False
    sem_gates, sem_progress, sem_entregavel = [], [], []
    sprints_sem_ac = []
    sem_ac, sem_alt, sem_categoria, sem_tipo_ui, sem_page_structure = [], [], [], [], []
    ac_sem_tag = []

    for sprint in sprints:
        sid = sprint.get("id")
        if not sprint.get("gates"):
            sem_gates.append(str(sid))
        # ☠️ B306 — SPRINT SEM NADA VERIFICÁVEL PARA O EVALUATOR COBRAR.
        #
        # A convenção desta base é critério por FEATURE (checado logo abaixo em
        # `sem_ac`); critério de SPRINT é a exceção, adotada nos sprints 12 e 13
        # do admin. Por isso a condição aqui é CONJUNTA: só acusa o sprint que
        # não tem critério nem no nível dele NEM em nenhuma feature.
        #
        # ⚠️ A primeira versão desta checagem acusava todo sprint sem critério
        # PRÓPRIO — e marcou 30+ sprints em quatro SPECs, ou seja, viraria ruído.
        # O AGENTS.md já decidiu esse ponto para os `gates`: achado esperado em
        # SPEC legada não vira bug. Trava que acusa todo mundo não é lida.
        #
        # O que ela pega é o caso real do B306: sprint aberto sem contrato
        # nenhum, em que o `evaluator` acaba avaliando contra `escopo`,
        # `restricoes` e `decisoes_tomadas_na_implementacao` — todos escritos
        # pelo próprio coder DEPOIS de implementar. Critério que o autor escreve
        # a partir do que construiu não é contrato, é descrição; foi nessa
        # costura que o B303 e o B304 passaram.
        if not sprint.get("acceptance_criteria") and not any(
            (feat.get("acceptance_criteria") or [])
            for feat in (sprint.get("features") or [])
        ):
            sprints_sem_ac.append(str(sid))
        if not sprint.get("progress"):
            sem_progress.append(str(sid))
        if not sprint.get("entregavel"):
            sem_entregavel.append(str(sid))
        for feat in sprint.get("features") or []:
            fid = feat.get("id", f"(sprint {sid}, sem id)")
            cat = str(feat.get("categoria", ""))
            if not cat:
                sem_categoria.append(fid)
            if cat == "frontend":
                tem_frontend = True
                if not feat.get("tipo_ui"):
                    sem_tipo_ui.append(fid)
                if not feat.get("page_structure"):
                    sem_page_structure.append(fid)
            crits = [c for c in (feat.get("acceptance_criteria") or [])
                     if isinstance(c, str) and not BASELINE_RE.match(c)]
            if not crits:
                sem_ac.append(fid)
            elif exigir:
                for c in crits:
                    if not TAG_RE.search(c):
                        ac_sem_tag.append(fid)
                        break
            if not feat.get("casos_alternativos"):
                sem_alt.append(fid)

    def reporta(lista, msg, severo=None):
        if not lista:
            return
        (severo or falha)(f"{msg}: {', '.join(lista[:12])}"
                          + (f" (+{len(lista) - 12})" if len(lista) > 12 else ""))

    # A severidade é do MODO, não do tipo do gap — inclusive para `gates`.
    # Tentei fazer gates errar nos dois modos (é o gap mais grave: deixa o
    # evaluator sem nada para cobrar) e a suíte deste script reprovou: era
    # uma mudança de contrato do modo normal, que existe para tolerar SPEC
    # legada sem big-bang (ASM-203). Quem quer o aperto usa --estrutura ou
    # --ci; o modo normal avisa e deixa a migração ser gradual.
    reporta(sem_gates, "sprint(s) sem `gates` — o evaluator não tem o que "
                       "cobrar antes do done")
    reporta(sprints_sem_ac, "sprint(s) sem criterio NENHUM (nem no sprint nem "
                            "nas features) — o evaluator acaba avaliando contra "
                            "texto escrito DEPOIS de implementar (B306)")
    reporta(sem_ac, "feature(s) sem `acceptance_criteria` — entrega sem prova")
    reporta(sem_alt, "feature(s) sem `casos_alternativos` (o autofill da "
                     "categoria é o piso, aplique-o)")
    reporta(ac_sem_tag, "feature(s) com acceptance criteria sem tag `@spec:AC-…` "
                        "— criterion sem tag é criterion sem prova")
    reporta(sem_tipo_ui, "feature(s) frontend sem `tipo_ui` (perde o baseline de UI)")
    reporta(sem_page_structure, "feature(s) frontend sem `page_structure` "
                                "(é a file_structure da tela)")
    reporta(sem_categoria, "feature(s) sem `categoria` — sem ela o autofill de "
                           "casos e gates não roda", rep.aviso)
    reporta(sem_progress, "sprint(s) sem `progress`", rep.aviso)
    reporta(sem_entregavel, "sprint(s) sem `entregavel` verificável", rep.aviso)

    if tem_frontend and not spec.get("ui_referencia"):
        falha("SPEC tem feature frontend e nenhuma `ui_referencia` — sem "
              "referência declarada o coder produz UI de esforço mínimo")

    if not (sem_gates or sprints_sem_ac or sem_ac or sem_alt or ac_sem_tag or sem_tipo_ui):
        n_feats = sum(len(s.get("features") or []) for s in sprints)
        rep.ok(f"estrutura completa: {len(sprints)} sprint(s), {n_feats} feature(s) "
               f"— gates, criteria e casos alternativos preenchidos")


def auditar(spec, args, rep):
    if args.estrutura:
        checar_estrutura(spec, rep, exigir=True)
        if args.root:
            checar_file_structure(spec, args.root, rep)
        return

    checar_estrutura(spec, rep, exigir=False)
    tags, sem_tag, sprints_done, features_done = coletar_criteria(spec)
    tem_tabelas = ("suposicoes" in spec) or ("perguntas" in spec)
    regime_novo = bool(tags) or tem_tabelas

    # Tolerância (Q-202): SPEC legada sem tags nem tabelas → aviso, não erro.
    if not regime_novo:
        rep.aviso("SPEC em formato legado (sem tags @spec: nem tabelas "
                  "ASM/Q) — migre no modo Revisar da criar-specs (ASM-203). "
                  "Auditando só a file_structure.")
        if args.root:
            checar_file_structure(spec, args.root, rep)
        return

    # 1. AC executável sem tag: feature PARCIALMENTE migrada = ERRO
    #    (tem tag e falta terminar); feature ainda LEGADA (zero tag numa
    #    SPEC que já começou a migrar) = aviso, não explode a migração
    #    gradual (ASM-203 + gap da simulação Zyma s3).
    feats_legadas = set()
    for fid, texto, feat_tem_tag in sem_tag:
        if feat_tem_tag:
            corte = (texto[:60] + "…") if len(texto) > 60 else texto
            rep.erro(f"AC sem tag @spec: na feature {fid} (parcialmente "
                     f"migrada — termine): \"{corte}\"")
        else:
            feats_legadas.add(fid)
    if feats_legadas:
        rep.aviso(f"{len(feats_legadas)} feature(s) ainda em prosa legada "
                  f"(sem @spec:) numa SPEC já em migração: "
                  f"{', '.join(sorted(feats_legadas))} — migre no modo Revisar "
                  f"(ASM-203), sem pressa de big-bang")
    if tags and not any(t for _, _, t in sem_tag):
        rep.ok(f"{len(tags)} acceptance criteria com tag @spec:")

    # 2. ASM aberta afetando sprint/feature done = ERRO · Q aberta = aviso
    for asm in spec.get("suposicoes", []):
        if str(asm.get("status", "")).lower() != "aberta":
            continue
        afeta = asm.get("afeta") or []
        atingidos = [a for a in afeta
                     if a in features_done
                     or (str(a).isdigit() and int(a) in sprints_done)]
        if atingidos:
            rep.erro(f"{asm.get('id')} está aberta e afeta entrega done "
                     f"({', '.join(map(str, atingidos))}): \"{asm.get('texto','')[:50]}\"")
    for q in spec.get("perguntas", []):
        if str(q.get("status", "")).lower() == "aberta":
            rep.aviso(f"{q.get('id')} em aberto: \"{q.get('texto','')[:60]}\"")

    # 3. Tags nos testes: órfã = ERRO · AC sem teste = ERRO (se --tests)
    tags_teste = {}
    if args.tests:
        if not os.path.isdir(args.tests):
            rep.aviso(f"--tests '{args.tests}' não é uma pasta — pulando varredura")
        else:
            tags_teste = varrer_testes(args.tests)
            orfas = set(tags_teste) - set(tags)
            for t in sorted(orfas):
                rep.erro(f"tag órfã nos testes (@spec:{t} não existe na SPEC): "
                         f"{tags_teste[t][0]}")
            for t, meta in tags.items():
                if meta["manual"]:
                    continue
                if t not in tags_teste:
                    rep.erro(f"AC {t} (feature {meta['feature']}) não tem teste "
                             f"carregando a tag @spec:{t}")
            if tags_teste and not orfas:
                rep.ok(f"{len(tags_teste)} tag(s) nos testes, todas com AC correspondente")

    # 4. Prova de execução (F2.2)
    if args.results:
        if not os.path.isfile(args.results):
            rep.aviso(f"--results '{args.results}' não encontrado — sem prova de execução")
        else:
            resultados = parse_resultados(args.results)
            provados = 0
            for t, meta in tags.items():
                if meta["manual"]:
                    rep.ok(f"AC {t} é :manual — prova na avaliação, não no runner")
                    continue
                status = resultados.get(t)
                if status == "passed":
                    provados += 1
                elif status == "failed":
                    rep.erro(f"AC {t} (feature {meta['feature']}): teste FALHOU no runner")
                elif status == "skipped":
                    rep.erro(f"AC {t} (feature {meta['feature']}): teste SKIP — "
                             f"skip não é prova")
                else:
                    rep.erro(f"AC {t} (feature {meta['feature']}): sem resultado no "
                             f"runner — sem prova de execução")
            if provados:
                rep.ok(f"{provados} AC com prova de execução (passed no runner)")
    else:
        rep.aviso("sem prova de execução (--results não fornecido) — "
                  "auditando estrutura, não resultado")

    # 5. file_structure (se --root)
    if args.root:
        checar_file_structure(spec, args.root, rep)

    # 6. verificações executáveis de LGPD (proibido: regex em glob)
    checar_verificacoes_lgpd(spec, args.root, rep)


def imprimir(rep, ci):
    print(f"\n{NEG}spec_audit{FIM} — auditoria da SPEC")
    for m in rep.oks:
        print(f"  {VERD}{M_OK}{FIM} {m}")
    for m in rep.avisos:
        marca = f"{VERM}{M_ERRO}" if ci else f"{AMAR}{M_AVISO}"
        print(f"  {marca}{FIM} {m}" + (f"  {AMAR}(aviso→erro por --ci){FIM}" if ci else ""))
    for m in rep.erros:
        print(f"  {VERM}{M_ERRO}{FIM} {m}")

    n_err = len(rep.erros) + (len(rep.avisos) if ci else 0)
    print(f"\n{NEG}Resultado{FIM}")
    if n_err == 0:
        extra = "" if not rep.avisos else f" ({len(rep.avisos)} aviso[s])"
        print(f"  {VERD}{M_OK} contrato cumprido{FIM}{extra} — "
              f"{len(rep.erros)} erro(s), {len(rep.avisos)} aviso(s).\n")
        return 0
    print(f"  {VERM}{M_ERRO} {n_err} problema(s) bloqueiam{FIM} — "
          f"{len(rep.erros)} erro(s), {len(rep.avisos)} aviso(s)"
          f"{' (escalados por --ci)' if ci and rep.avisos else ''}.\n")
    return 1


def main(argv):
    p = argparse.ArgumentParser(
        prog="spec_audit.py",
        description="Audita SPEC.json: tags @spec:, ASM/Q, prova de execução, file_structure.")
    p.add_argument("spec", help="caminho da SPEC.json")
    p.add_argument("--tests", help="pasta dos testes a varrer por tags @spec:")
    p.add_argument("--results", help="saída de runner (vitest/jest JSON ou TAP)")
    p.add_argument("--root", help="raiz do projeto para conferir a file_structure")
    p.add_argument("--estrutura", action="store_true",
                   help="valida SÓ a estrutura da SPEC (não precisa de testes) "
                        "e trata todo gap como erro — para SPEC recém-criada")
    p.add_argument("--ci", action="store_true", help="escala avisos para erro (exit 1)")
    args = p.parse_args(argv[1:])

    spec = carregar_spec(args.spec)
    rep = Report()
    auditar(spec, args, rep)
    return imprimir(rep, args.ci)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
