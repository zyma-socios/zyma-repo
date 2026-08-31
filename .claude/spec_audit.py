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
(ASM-203), sem big-bang — a severidade vem do MODO, não do tipo do gap
(ver o comentário em `auditar_estrutura`). Quem quer o aperto no modo
normal usa --ci, que escala todo aviso para erro.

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

# ☠️ B13 — FALSO VERDE POR COLISÃO DE ID ENTRE SPECs.
#
# Descoberto num projeto real (agrotech, 19/08/2026) e corrigido lá antes de
# voltar para cá. O formato original era `@spec:AC-<sprint>.<feature>.<n>`, e
# o casamento criterion↔teste usava só esses três números. Só que os IDs são
# numerados POR SPEC: `AC-1.1.2` existe em TODA SPEC que tenha um sprint 1.
# Com duas SPECs vivas, o script creditou criteria de uma com testes da outra
# e reportou VERDE dois criteria que não tinham teste nenhum.
#
# Falso verde é pior que vermelho: vermelho faz alguém olhar. E o risco cresce
# com o projeto — as bases medidas hoje têm 7 e 9 SPECs.
#
# A correção aceita um slug opcional antes do AC — `@spec:<slug>:AC-1.1.2` — e
# passa a chavear por ele. Tag sem slug continua funcionando (SPEC legada não
# quebra), mas volta a colidir; por isso a convenção é SEMPRE usar o slug, e o
# `meta.slug` da SPEC é quem o define.
TAG_RE = re.compile(
    r"@spec:(?:([a-z0-9][a-z0-9-]*):)?AC-(\d+)\.(\d+)\.(\d+)(:manual)?",
    re.IGNORECASE,
)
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
    """-> 'slug:AC-1.2.3' (ou 'AC-1.2.3' sem slug); ignora o sufixo :manual."""
    slug = m.group(1)
    base = f"AC-{int(m.group(2))}.{int(m.group(3))}.{int(m.group(4))}"
    return f"{slug.lower()}:{base}" if slug else base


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


# ---------------------------------------------------------------- schema
#
# Por que existe um schema, e por que ele é validado por 90 linhas de código
# em vez de uma dependência: o contrato da SPEC era PROSA (12.905 bytes de
# `template-spec.md`) que um agente lê ou não lê. O resultado medido em dois
# projetos que usam o MESMO template: um tem 13 campos de sprint e os 13 são
# universais; o outro tem 153, com 99 usados uma única vez.
#
# A régua não estava errada — ela funcionava quando seguida, e nada acontecia
# quando não era. O schema é o "nada acontecia" virando exit code.
#
# O validador cobre só o subconjunto que o schema usa (type, required,
# properties, additionalProperties, items, enum, pattern, $ref local). Não é
# um validador de JSON Schema completo e não tenta ser: o regime do pacote é
# stdlib pura, no mesmo precedente do contrast_check.py.

SCHEMA_CANDIDATOS = (
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "spec.schema.json"),
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                 "spec.schema.json"),
    os.path.expanduser("~/dev/dev-pack/skills/criar-specs/spec.schema.json"),
)


VERDE_PREFIXOS = ("verde", "ok", "passou", "aprovou", "aprovado", "passa", "🟢")


def resultado_verde(valor):
    """O veredito do gate, tolerante à convenção de emoji.

    ⚠️ RÉGUA DUPLICADA — o gêmeo é `_resultado_verde()` no
    `verificar_projeto.py`, e os dois TÊM que concordar. Não dá para
    importar um do outro: os dois são standalone e são copiados
    separadamente para os projetos. A divergência entre eles é o que o
    caso `vocabulario_de_verde_bate_entre_as_ferramentas` (na suíte do
    `verificar_projeto`) existe para pegar.

    Por que a tolerância existe, e por que ela custou caro: os 54
    registros reais de uma base escrevem `🟢 PASSOU na 4ª rodada (contra
    698848e)`, `🟢 APROVOU — 0 achado 🔴, 1 🟡 novo`. Quando o
    `verificar_projeto` aprendeu a convenção e este script NÃO, o
    resultado foi pior que o problema original: **8 gates verdes lidos
    como reprovados** numa SPEC viva, reportados a quem estava
    trabalhando. Instrumento que dá falso vermelho gasta a confiança de
    quem o lê — e quem lê passa a ignorar os vermelhos verdadeiros.

    A regra que fica: o campo COMEÇA pelo veredito. Se abrir com
    narrativa, nenhuma ferramenta sabe se passou, e aí não conta.
    """
    return str(valor or "").strip().lower().startswith(VERDE_PREFIXOS)


def carregar_schema():
    """Devolve o schema, ou None se não achar. Falha ABERTO de propósito."""
    for c in SCHEMA_CANDIDATOS:
        if os.path.isfile(c):
            try:
                with open(c, encoding="utf-8") as f:
                    return json.load(f)
            except (json.JSONDecodeError, UnicodeDecodeError, OSError):
                return None
    return None


_TIPOS = {"object": dict, "array": list, "string": str, "boolean": bool,
          "integer": int, "number": (int, float), "null": type(None)}


def _tipo_bate(valor, esperado):
    tipos = esperado if isinstance(esperado, list) else [esperado]
    for t in tipos:
        py = _TIPOS.get(t)
        if py is None:
            continue
        # bool é subclasse de int em Python; "integer" não pode aceitar True.
        if t in ("integer", "number") and isinstance(valor, bool):
            continue
        if isinstance(valor, py):
            return True
    return False


def validar_schema(dado, schema, raiz=None, caminho="$"):
    """Valida `dado` contra o subconjunto de JSON Schema que usamos.

    Devolve lista de strings "caminho: problema". Lista vazia = conforme.
    """
    raiz = raiz if raiz is not None else schema
    problemas = []

    if "$ref" in schema:
        alvo = schema["$ref"]
        if alvo.startswith("#/"):
            no = raiz
            for parte in alvo[2:].split("/"):
                no = (no or {}).get(parte)
            if no is None:
                return problemas  # $ref quebrado não vira falha da SPEC
            return validar_schema(dado, no, raiz, caminho)
        return problemas

    tipo = schema.get("type")
    if tipo is not None and not _tipo_bate(dado, tipo):
        nome = tipo if isinstance(tipo, str) else "/".join(tipo)
        return [f"{caminho}: esperava {nome}, veio "
                f"{type(dado).__name__}"]

    enum = schema.get("enum")
    if enum is not None and dado not in enum:
        problemas.append(f"{caminho}: `{dado}` fora do vocabulário "
                         f"({', '.join(map(str, enum))})")

    padrao = schema.get("pattern")
    if padrao and isinstance(dado, str) and not re.search(padrao, dado):
        problemas.append(f"{caminho}: `{dado}` não casa com o formato esperado "
                         f"({padrao})")

    if isinstance(dado, dict):
        props = schema.get("properties") or {}
        for req in schema.get("required") or []:
            if req not in dado:
                problemas.append(f"{caminho}: falta o campo obrigatório `{req}`")
        if schema.get("additionalProperties") is False:
            for k in dado:
                if k not in props and not k.startswith("_"):
                    # `_` é o prefixo de nota/comentário do formato — o
                    # template usa `_nota` e ele não é campo de contrato.
                    problemas.append(f"{caminho}: campo `{k}` não existe no "
                                     f"contrato (campo inventado é campo que "
                                     f"nenhuma ferramenta lê)")
        for k, sub in props.items():
            if k in dado:
                problemas += validar_schema(dado[k], sub, raiz, f"{caminho}.{k}")

    if isinstance(dado, list) and "items" in schema:
        for i, item in enumerate(dado):
            problemas += validar_schema(item, schema["items"], raiz,
                                        f"{caminho}[{i}]")
    return problemas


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
                        # group(5) desde o fix do B13 — o slug entrou como group(1).
                        "manual": bool(m.group(5)),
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
    tem_modulo = False
    sem_gates, sem_progress, sem_entregavel = [], [], []
    sem_ac, sem_alt, sem_categoria, sem_tipo_ui, sem_page_structure = [], [], [], [], []
    ac_sem_tag = []
    sprints_sem_ac = []

    for sprint in sprints:
        sid = sprint.get("id")
        if not sprint.get("gates"):
            sem_gates.append(str(sid))

        # ☠️ B306 — SPRINT SEM NADA VERIFICÁVEL PARA O EVALUATOR COBRAR.
        # Achado num projeto real (medicine) e trazido de lá para cá.
        #
        # A convenção da base é critério por FEATURE (checado abaixo em
        # `sem_ac`); critério de SPRINT é a exceção. Por isso a condição aqui é
        # CONJUNTA: só acusa o sprint que não tem critério nem no nível dele
        # NEM em nenhuma feature.
        #
        # ⚠️ A primeira versão desta checagem acusava todo sprint sem critério
        # PRÓPRIO — e marcou 30+ sprints em quatro SPECs, ou seja, viraria
        # ruído. Achado esperado em SPEC legada não vira bug: trava que acusa
        # todo mundo não é lida.
        #
        # O que ela pega é o caso real: sprint aberto sem contrato nenhum, em
        # que o `evaluator` acaba avaliando contra `escopo`, `restricoes` e
        # `decisoes_tomadas_na_implementacao` — todos escritos pelo próprio
        # coder DEPOIS de implementar. Critério que o autor escreve a partir do
        # que construiu não é contrato, é descrição.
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
            if feat.get("modulo"):
                tem_modulo = True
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

    # ── INVARIANTES ────────────────────────────────────────────────────
    #
    # ☠️ A doença que isto trata, medida num sprint real de 26 rodadas: os
    # acceptance criteria descreviam MECANISMO — "o unique barra a segunda
    # tentativa", "a entry destrava quando o erro é de download", "a edição
    # expira em 120 s". Três mecanismos, UMA propriedade: *uma assinatura
    # paga nunca atesta um texto que mudou depois dela*. Ela não estava
    # escrita em lugar nenhum.
    #
    # Consequência mecânica: cada conserto acertou o alvo descrito e deixou
    # a propriedade descoberta por OUTRO caminho. Três voltas na mesma
    # invariante, ~4 rodadas de gate que uma frase teria evitado. E dois
    # criteria chegaram a ENUNCIAR O PRÓPRIO DEFEITO — o texto descrevia o
    # comportamento que o gate mediu como bug, e seis rodadas o leram sem
    # questionar.
    #
    # É o irmão mais fundo do B306: aquele pega sprint sem critério nenhum;
    # este pega critério que PARECE contrato e não é.
    inv_sem_bloco, inv_mecanismo, inv_ref_quebrada, inv_sem_cobertura = [], [], [], []

    # Palavras que denunciam mecanismo. Deliberadamente estreita: só o que
    # é SEMPRE código. "pagamento", "sessão", "assinatura" são domínio e
    # não entram — invariante fala do mundo, e o mundo tem substantivos.
    MARCAS_DE_CODIGO = re.compile(
        r"`[^`]+`|\b\w+\(\)|\b\w+\.(ts|tsx|js|py|json|sql|prisma)\b|"
        r"@@\w+|\b(unique|index|schema|endpoint|coluna|tabela|função|funcao|"
        r"variável|variavel|constante|classe|módulo|modulo)\b|\b\d+\s*(s|ms|min|seg)\b",
        re.IGNORECASE)

    for sprint in sprints:
        sid = str(sprint.get("id"))
        invs = sprint.get("invariantes") or []
        feats = sprint.get("features") or []
        criteria_do_sprint = list(sprint.get("acceptance_criteria") or [])
        for f in feats:
            criteria_do_sprint += list(f.get("acceptance_criteria") or [])

        if feats and not invs:
            inv_sem_bloco.append(sid)
            continue

        ids = {str(i.get("id")) for i in invs if isinstance(i, dict)}
        for i in invs:
            if not isinstance(i, dict):
                continue
            texto = str(i.get("texto", ""))
            achado = MARCAS_DE_CODIGO.search(texto)
            if achado:
                inv_mecanismo.append(f"{sid}#{i.get('id')} (\"{achado.group()}\")")
            # Invariante que nenhum criterion referencia é promessa que
            # ninguém amostra — pior que não tê-la, porque parece coberta.
            if not any(str(i.get("id")) in str(c) for c in criteria_do_sprint):
                inv_sem_cobertura.append(f"{sid}#{i.get('id')}")

        for c in criteria_do_sprint:
            for ref in re.findall(r"\[(INV-\d+)\]", str(c)):
                if ref not in ids:
                    inv_ref_quebrada.append(f"{sid}: [{ref}]")

    # Fatiamento entre agentes paralelos: `depende_de` e `contrato`.
    #
    # Medido em 29/08/2026: 0 de 178 features declaravam qualquer forma de
    # dependência. O campo `pre_requisito` existe e está em 100% dos sprints,
    # mas encadeia SPRINTS INTEIROS — que é justamente a granularidade que o
    # fatiamento quer quebrar. Dentro do sprint, as features eram um saco sem
    # ordem, e a dependência entre elas era inexprimível.
    #
    # O `contrato` pesa mais que o `depende_de`, e é por isso que ele é o
    # obrigatório: a ordem só diz QUEM espera QUEM; o contrato diz o que os
    # dois combinaram — assinatura, shape, nome de rota. Sem ele o
    # paralelismo produz duas metades incompatíveis, e a junção é descoberta
    # no gate. Por isso a cobrança é condicional a `fatiado: true`: quem não
    # paraleliza não paga o custo de escrever contrato.
    ids_features = {str(f.get("id")) for s in sprints for f in (s.get("features") or [])}
    dep_quebrada, sem_contrato, dep_ciclo = [], [], []
    for sprint in sprints:
        feats = sprint.get("features") or []
        locais = {str(f.get("id")): [str(d) for d in (f.get("depende_de") or [])]
                  for f in feats}
        for f in feats:
            fid = str(f.get("id"))
            for d in f.get("depende_de") or []:
                if str(d) not in ids_features:
                    dep_quebrada.append(f"{fid}→{d}")
            if sprint.get("fatiado") and not str(f.get("contrato", "")).strip():
                sem_contrato.append(fid)
        # Ciclo dentro do sprint (DFS com marca de cor).
        cor = {}

        def tem_ciclo(n):
            if cor.get(n) == 1:
                return True
            if cor.get(n) == 2:
                return False
            cor[n] = 1
            for viz in locais.get(n, []):
                if viz in locais and tem_ciclo(viz):
                    return True
            cor[n] = 2
            return False

        for n in locais:
            if tem_ciclo(n):
                dep_ciclo.append(f"sprint {sprint.get('id')} (em {n})")
                break

    # Overlay de RISCO → gate de mutação. A regra existia na
    # `autofill-por-categoria.md` desde sempre, em prosa, embaixo da tabela —
    # e não pegou: medido em 29/08/2026, `discriminacao` estava declarado em
    # 3 de 79 sprints (4%) em duas bases cheias de auth e de dinheiro.
    #
    # Só acusa o sprint que tem feature de categoria de RISCO. Fora dela o
    # gate não entra e a SPEC não tem gap — o custo (uma rodada de suíte por
    # mutação) só se paga onde o custo de errar é alto.
    CATEGORIAS_DE_RISCO = {"auth", "pagamento", "regra_negocio"}
    sem_gate_mutacao = []
    for sprint in sprints:
        cats = {str(f.get("categoria", "")).lower()
                for f in (sprint.get("features") or [])}
        if not (cats & CATEGORIAS_DE_RISCO):
            continue
        gates = [str(g) for g in (sprint.get("gates") or [])]
        if not any("discriminacao" in g for g in gates):
            sem_gate_mutacao.append(str(sprint.get("id")))

    # Fronteira de módulo: projeto que declara `modulo` nas features tem mapa
    # (skill modular-arquitetura) e portanto tem um comando de fronteira. O
    # gate vale em TODO sprint, inclusive no que toca um módulo só — é aí
    # que a fronteira costuma vazar (importar modules/x/repository "só para
    # ler um campo"). Projeto sem `modulo` não tem mapa: nada a cobrar.
    sem_gate_fronteira = []
    if tem_modulo:
        for sprint in sprints:
            gates = [str(g) for g in (sprint.get("gates") or [])]
            if not any(g.startswith("arquitetura:fronteiras") for g in gates):
                sem_gate_fronteira.append(str(sprint.get("id")))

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
    reporta(sprints_sem_ac, "sprint(s) sem critério NENHUM (nem no sprint nem "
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
    reporta(inv_sem_bloco,
            "sprint(s) sem bloco `invariantes` — as propriedades que têm de "
            "ser verdade SEMPRE. Sem elas, os criteria descrevem MECANISMO, e "
            "conserto de mecanismo deixa a propriedade descoberta por outro "
            "caminho (custou 3 voltas na mesma invariante num sprint real)")
    reporta(inv_mecanismo,
            "invariante(s) que nomeiam CÓDIGO — isso é mecanismo disfarçado "
            "de propriedade. Invariante fala do domínio e sobrevive a uma "
            "reescrita da implementação: \"uma assinatura paga nunca atesta "
            "um texto que mudou depois dela\", não \"o unique barra a "
            "segunda tentativa\"")
    reporta(inv_ref_quebrada,
            "criterion referencia uma invariante que não existe no sprint")
    reporta(inv_sem_cobertura,
            "invariante(s) que nenhum criterion referencia — promessa que "
            "ninguém amostra é pior que promessa nenhuma, porque parece "
            "coberta", rep.aviso)
    reporta(dep_quebrada,
            "feature(s) com `depende_de` apontando para id que não existe na "
            "SPEC — dependência quebrada é ordem que ninguém consegue seguir")
    reporta(dep_ciclo,
            "ciclo em `depende_de` — nenhum dos dois lados pode começar, e "
            "dois agentes paralelos travariam esperando um ao outro")
    reporta(sem_contrato,
            "feature(s) em sprint `fatiado` sem `contrato` — fatiar sem "
            "contrato acordado ANTES produz duas metades que não se "
            "encontram, e a junção aparece no gate, que é o lugar mais caro")
    reporta(sem_gate_mutacao,
            "sprint(s) com feature de RISCO (auth/pagamento/regra_negocio) sem "
            "o gate `testar-sistema:discriminacao` — sem ele ninguém mede se "
            "os testes REPROVARIAM um código quebrado, e suíte verde e vazia é "
            "o falso verde mais caro que existe. Acrescente "
            "\"testar-sistema:discriminacao\" aos `gates` do sprint")
    reporta(sem_gate_fronteira,
            "sprint(s) sem o gate `arquitetura:fronteiras` numa SPEC que "
            "declara `modulo` — projeto modularizado sem sensor de fronteira "
            "deixa a regra do Passo 3 da modular-arquitetura em prosa. "
            "Acrescente \"arquitetura:fronteiras\" aos `gates` de cada "
            "sprint (o comando sai do Passo 5 daquela skill)")
    reporta(sem_progress, "sprint(s) sem `progress`", rep.aviso)
    reporta(sem_entregavel, "sprint(s) sem `entregavel` verificável", rep.aviso)

    if tem_frontend and not spec.get("ui_referencia"):
        falha("SPEC tem feature frontend e nenhuma `ui_referencia` — sem "
              "referência declarada o coder produz UI de esforço mínimo")

    if not (sem_gates or sprints_sem_ac or sem_ac or sem_alt or ac_sem_tag
            or sem_tipo_ui or sem_gate_fronteira or sem_gate_mutacao):
        n_feats = sum(len(s.get("features") or []) for s in sprints)
        rep.ok(f"estrutura completa: {len(sprints)} sprint(s), {n_feats} feature(s) "
               f"— gates, criteria e casos alternativos preenchidos")


def checar_schema(spec, rep, exigir):
    """Valida a SPEC contra `spec.schema.json`.

    Severidade pelo MODO, como todo o resto deste script: na criação
    (`--estrutura`) e no `--ci` é ERRO, porque a SPEC está nascendo agora e
    não há desculpa; na auditoria de rotina é AVISO, porque SPEC legada
    migra gradual (ASM-203) e uma trava que acusa 153 campos de uma vez vira
    trava desligada.

    Falha ABERTO: sem o arquivo de schema, avisa e segue.
    """
    schema = carregar_schema()
    if schema is None:
        rep.aviso("`spec.schema.json` não encontrado — auditando sem o "
                  "contrato de formato (instale as ferramentas do pacote com "
                  "`python .claude/verificar_projeto.py --reparar`)")
        return
    problemas = validar_schema(spec, schema)
    if not problemas:
        rep.ok("SPEC conforme o `spec.schema.json` — nenhum campo inventado")
        return
    conta = rep.erro if exigir else rep.aviso
    for p in problemas[:15]:
        conta(f"schema — {p}")
    if len(problemas) > 15:
        conta(f"schema — (+{len(problemas) - 15} divergência(s) de formato)")


def auditar(spec, args, rep):
    if args.estrutura:
        checar_schema(spec, rep, exigir=True)
        checar_estrutura(spec, rep, exigir=True)
        if args.root:
            checar_file_structure(spec, args.root, rep)
        return

    checar_schema(spec, rep, exigir=False)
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

    # 1.5 Sprint done sem PROVA de que os gates rodaram = ERRO nos dois modos.
    # Não é gap de estrutura (aquele afina pelo modo, ASM-203): é a mesma
    # classe da ASM aberta embaixo de entrega done — afirmação de pronto sem
    # o que a sustente. Nasceu de um caso real: sprint fechado com a suíte de
    # testes no lugar do gate inteiro e o evaluator nunca invocado.
    for s in spec.get("sprints") or []:
        if str(s.get("progress", "")).lower() != "done":
            continue
        sid = s.get("id")
        declarados = [str(g) for g in (s.get("gates") or [])]
        por_nome = {str(e.get("gate")): e
                    for e in (s.get("gates_executados") or []) if isinstance(e, dict)}
        for g in declarados:
            e = por_nome.get(g)
            if e is None:
                rep.erro(f"sprint {sid} `done` sem registro do gate `{g}` em "
                         f"`gates_executados` — declarar gate não é rodar gate")
            elif not resultado_verde(e.get("resultado")):
                rep.erro(f"sprint {sid}: gate `{g}` registrado como "
                         f"`{str(e.get('resultado'))[:60]}` e o sprint está `done`")
            elif not str(e.get("evidencia", "")).strip():
                rep.erro(f"sprint {sid}: gate `{g}` registrado sem `evidencia`")
        if declarados and not str(s.get("evaluator_relatorio", "")).strip():
            rep.erro(f"sprint {sid} `done` sem `evaluator_relatorio` — o veredito "
                     f"de done é do evaluator, não de quem implementou")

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

            # Fix do B13 (parte 2): tag que carrega o slug de OUTRA SPEC não é
            # órfã — é de outro dono. Sem isto, auditar uma SPEC acusa como
            # erro toda tag da SPEC vizinha, e o relatório vira ruído que
            # ninguém lê (que foi como o falso verde original passou).
            slug_spec = str(spec.get("meta", {}).get("slug", "")).lower()

            def e_de_outra_spec(tag):
                if ":" not in tag:
                    return False  # tag legada, sem slug: pode ser desta SPEC
                return tag.split(":", 1)[0] != slug_spec

            tags_teste = {t: v for t, v in tags_teste.items() if not e_de_outra_spec(t)}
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
