import { describe, expect, it } from "vitest";
import {
  conferirHost,
  hostDaUrl,
  mensagemDoFusivel,
  primeiroArgumentoPosicional,
  valorDaFlag,
} from "../src/fusivel-de-host";

/**
 * O FUSÍVEL DE HOST — a `P8`, e as duas lições que produziram este arquivo.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO EXISTE PORQUE A PRIMEIRA VERSÃO DO FUSÍVEL NÃO TINHA UM.
 *
 * Ele nasceu copiado **verbatim em três scripts `.mts`** — e `scripts/` está
 * fora do `include` do tsconfig (que é `**\/*.ts` e **não casa `.mts`**), então
 * as três cópias ficaram fora do typecheck E fora das suítes. *"check-types 8/8,
 * testes verdes"* não dizia nada sobre elas, e a consequência apareceu em
 * minutos: o fusível obrigatório quebrou o mês default do `ai-usage-report`, um
 * caminho que a B380 tinha construído de propósito.
 *
 * ⚠️ Achado do `evaluator` na rodada 2 do sprint 8, junto com a observação que
 * mais dói: o docblock daquele mesmo arquivo **já proibia** pôr lógica na casca,
 * com a razão datada.
 */

const DEV = "postgresql://neondb_owner:senha@ep-falling-mouse-ac8j4kxb.sa-east-1.aws.neon.tech/neondb";
const PROD = "postgresql://neondb_owner:senha@ep-solitary-paper-acgp34ew.sa-east-1.aws.neon.tech/neondb";

describe("hostDaUrl — o host, sem credencial e sem caminho", () => {
  it("🔴 a SENHA não sobrevive — ela iria para a tela", () => {
    expect(hostDaUrl(DEV)).toBe("ep-falling-mouse-ac8j4kxb");
    expect(hostDaUrl(DEV)).not.toContain("senha");
    expect(hostDaUrl(DEV)).not.toContain("@");
  });

  it("o domínio da Neon é cortado, e o caminho também", () => {
    expect(hostDaUrl("postgresql://u:p@host-x/banco")).toBe("host-x");
    expect(hostDaUrl("postgresql://u:p@host-y.dominio.com/b?sslmode=require")).toBe("host-y");
  });

  /**
   * ⚠️ `-pooler` é host DIFERENTE por esta régua, e é o certo: cada script
   * confere a URL que ELE abre. ⛔ Mas os dois apontam para o MESMO banco — o
   * que o fusível separa é dev de produção, não pooler de direto.
   */
  it("⚠️ `-pooler` e direto são hosts diferentes — cada script confere o SEU", () => {
    expect(hostDaUrl("postgresql://u:p@ep-a-pooler.neon.tech/b")).toBe("ep-a-pooler");
    expect(hostDaUrl("postgresql://u:p@ep-a.neon.tech/b")).toBe("ep-a");
  });

  it("URL vazia não vira string vazia — vira `?`, que é legível na mensagem", () => {
    expect(hostDaUrl("")).toBe("?");
  });
});

describe("conferirHost — a P8", () => {
  it("sem `--aplicar-em` o fusível queima, e diz qual host o .env resolveu", () => {
    const v = conferirHost(DEV, undefined);
    expect(v.ok).toBe(false);
    expect(v.ok === false && v.motivo).toBe("nao_nomeado");
    expect(v.host).toBe("ep-falling-mouse-ac8j4kxb");
  });

  /**
   * 🔴 O CASO QUE A `P8` EXISTE PARA IMPEDIR: apontar para produção sem querer.
   */
  it("🔴 nomear o host de DEV com o .env em PRODUÇÃO queima o fusível", () => {
    const v = conferirHost(PROD, "ep-falling-mouse-ac8j4kxb");
    expect(v.ok).toBe(false);
    expect(v.ok === false && v.motivo).toBe("divergente");
    expect(v.host).toBe("ep-solitary-paper-acgp34ew");
  });

  it("☠️ e o contrário também — o .env em dev com produção nomeada", () => {
    expect(conferirHost(DEV, "ep-solitary-paper-acgp34ew").ok).toBe(false);
  });

  /**
   * ☠️ A GUARDA ANTI-VÁCUO: um fusível que recusasse SEMPRE passaria nos casos
   * acima sem proteger nada — e ninguém notaria, porque o sintoma seria "o
   * script parou de funcionar", que se resolve removendo o fusível.
   */
  it("☠️ com o host certo ele PASSA — senão os casos acima não provam nada", () => {
    const v = conferirHost(DEV, "ep-falling-mouse-ac8j4kxb");
    expect(v.ok).toBe(true);
    expect(v.ok === true && v.host).toBe("ep-falling-mouse-ac8j4kxb");
  });

  it("string vazia é 'não nomeado', não um nome vazio que casaria com nada", () => {
    const v = conferirHost(DEV, "");
    expect(v.ok).toBe(false);
    expect(v.ok === false && v.motivo).toBe("nao_nomeado");
  });
});

describe("mensagemDoFusivel — ela nomeia os DOIS lados", () => {
  /**
   * ⚠️ Uma mensagem que só dissesse "host errado" mandaria a pessoa conferir o
   * argumento que ela mesma digitou — a metade que ela já conhece. O que ela não
   * sabe é para onde o `.env` aponta.
   */
  it("na divergência, diz o que o .env resolveu E o que foi digitado", () => {
    const v = conferirHost(PROD, "ep-falling-mouse-ac8j4kxb");
    const msg = mensagemDoFusivel(v as Extract<typeof v, { ok: false }>);
    expect(msg).toContain("ep-solitary-paper-acgp34ew");
    expect(msg).toContain("ep-falling-mouse-ac8j4kxb");
  });

  it("⛔ e a senha não vaza para a mensagem", () => {
    const v = conferirHost(PROD, "outro");
    const msg = mensagemDoFusivel(v as Extract<typeof v, { ok: false }>);
    expect(msg).not.toContain("senha");
    expect(msg).not.toContain("@");
  });
});

describe("primeiroArgumentoPosicional — a regressão do mês default", () => {
  /**
   * 🔴 A REGRESSÃO, na forma exata em que ela aconteceu.
   *
   * `ai-usage-report.mts` lia o mês de `argv[2]` direto. Com o fusível
   * obrigatório, `--aplicar-em <host>` sem mês passou a ser lido como PERÍODO e
   * o script morria com *"Período inválido"* — enquanto o docblock prometia
   * *"sem argumento ele usa o mês corrente"*.
   *
   * ⚠️ E o default não é conveniência: existe para o recorte do relatório ser o
   * MESMO da gravação, senão os dois discordam na virada do mês (a B352).
   */
  it("🔴 `--aplicar-em <host>` sozinho NÃO é período — é flag e valor", () => {
    expect(primeiroArgumentoPosicional(["--aplicar-em", "ep-x"])).toBeUndefined();
  });

  it("o mês antes da flag é encontrado", () => {
    expect(primeiroArgumentoPosicional(["2026-08", "--aplicar-em", "ep-x"])).toBe("2026-08");
  });

  it("o mês DEPOIS da flag também — a ordem não é do usuário", () => {
    expect(primeiroArgumentoPosicional(["--aplicar-em", "ep-x", "2026-08"])).toBe("2026-08");
  });

  /**
   * ⚠️ `--flag=valor` NÃO consome o próximo argumento. Ler errado aqui devolveria
   * o valor de uma flag como se fosse posicional — a mesma classe do defeito
   * acima, com o sinal trocado.
   */
  it("⚠️ `--flag=valor` não engole o argumento seguinte", () => {
    expect(primeiroArgumentoPosicional(["--aplicar-em=ep-x", "2026-08"])).toBe("2026-08");
  });

  it("sem nada devolve undefined — que é o que aciona o mês corrente", () => {
    expect(primeiroArgumentoPosicional([])).toBeUndefined();
  });
});

describe("valorDaFlag", () => {
  it("lê o valor que vem depois da flag", () => {
    expect(valorDaFlag(["--aplicar-em", "ep-x"], "aplicar-em")).toBe("ep-x");
  });

  it("flag ausente é undefined", () => {
    expect(valorDaFlag(["2026-08"], "aplicar-em")).toBeUndefined();
  });
});
