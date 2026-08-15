import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { classificarCobrancas, type CobrancaLinha } from "@repo/contracts";
import {
  AvisoDeDuplicataNoTopo,
  HistoricoDeCobrancaBloco,
} from "@/app/(admin)/clientes/[tenantId]/_components/cobrancas";
import type { HistoricoDeCobrancaDoCliente } from "@/lib/business-data-access";

/**
 * 🔧 BANCADA DOS GATES DE DESIGN E ACESSIBILIDADE (Sprint 14).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ISTO EXISTE, E POR QUE NÃO É UM TESTE
 *
 * O acceptance criterion 14 do sprint diz, com todas as letras: *"sem executor
 * automatizado (exige sessão autenticada): 375px, tema escuro e a lista AGRUPADA
 * no leitor de tela"*. A ficha do cliente vive atrás de login com 2FA TOTP, e
 * jsdom não faz layout — nem contraste, nem quebra de linha, nem alvo de toque.
 *
 * O que ISTO faz: renderiza os componentes REAIS com dados REAIS e despeja a
 * marcação num arquivo. A marcação é então casada com a folha de estilo COMPILADA
 * do próprio `apps/admin` (baixada do dev server), e o resultado é aberto no
 * navegador — em 375px, nos dois temas. As medidas viram `getComputedStyle` no
 * navegador de verdade, não alegação de comentário.
 *
 * ⚠️ NÃO É PROVA DA TELA INTEIRA. A bancada isola o bloco: não há grade da
 * ficha, não há abas, não há `PageHeader`. Ela responde "este bloco está legível
 * e acessível", e não "a ficha inteira está". A segunda continua exigindo sessão.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ELE RODA NA SUÍTE PADRÃO, E O DOCBLOCK JÁ AFIRMOU O CONTRÁRIO
 *
 * A primeira versão dizia "roda sob demanda, fora do padrão do `vitest run`".
 * Era **falso**: o `include` do `vitest.config.ts` do admin é
 * `test/**\/*.test.tsx`, e `cobrancas-bancada.gate.test.tsx` casa — ele rodou nas
 * 1080 desde o primeiro dia. Pior, escrevia num caminho ABSOLUTO com o id da
 * sessão que o escreveu: em outra máquina a suíte inteira do admin quebrava com
 * `ENOENT`. Achado do `evaluator` (15/08/2026).
 *
 * Duas correções, e a segunda é a que importa:
 *   · a saída vai para `os.tmpdir()`, que existe em qualquer máquina;
 *   · ele passou a AFIRMAR alguma coisa. Um "teste" cujo corpo só tem efeito
 *     colateral não pode reprovar — ficaria verde com a bancada vazia, que é o
 *     mesmo formato de defeito que este sprint perseguiu a sessão inteira.
 *
 * O caminho da saída é impresso na execução, para o gate saber onde ler.
 */

afterEach(cleanup);

const T = (iso: string) => new Date(iso);
/** `os.tmpdir()`: existe em qualquer máquina, e não polui o repositório. */
const SAIDA = join(tmpdir(), "zyma-bancada-cobrancas.html");

let seq = 0;
function linha(over: Partial<CobrancaLinha> = {}): CobrancaLinha {
  seq += 1;
  return {
    id: `tc_${seq}`,
    kind: "SUCESSO",
    amountCents: 24_900,
    currency: "brl",
    stripeInvoiceId: "in_1PfXyZ2eZvKYlo2C0aBcDeFg",
    stripeChargeId: null,
    periodStart: T("2026-08-01T00:00:00Z"),
    periodEnd: T("2026-09-01T00:00:00Z"),
    failureCode: null,
    failureMessage: null,
    ocorridoEm: T("2026-08-01T13:00:00Z"),
    ...over,
  };
}

const historico = (linhas: CobrancaLinha[]): HistoricoDeCobrancaDoCliente => ({
  ...classificarCobrancas(linhas),
  total: linhas.length,
  truncado: false,
  registroDesde: T("2026-08-15T03:00:00Z"),
});

/** Os quatro estados que a tela precisa cobrir, cada um com o pior caso dentro. */
const CENARIOS: { id: string; titulo: string; no: () => React.ReactElement }[] = [
  {
    id: "duplicata",
    titulo: "Duplicata pendente — o alerta do topo e o do bloco",
    no: () => {
      const h = historico([
        linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:00:00Z") }),
        linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:02:00Z") }),
      ]);
      return (
        <>
          <AvisoDeDuplicataNoTopo historico={h} />
          <HistoricoDeCobrancaBloco historico={h} />
        </>
      );
    },
  },
  {
    id: "tentativa-recusada",
    titulo: "Uma cobrança e três tentativas — a leitura que EXPLICA",
    no: () => (
      <HistoricoDeCobrancaBloco
        historico={historico([
          linha({ kind: "FALHA", failureCode: "insufficient_funds", ocorridoEm: T("2026-08-01T13:00:00Z") }),
          linha({ kind: "FALHA", failureCode: "codigo_sem_traducao_do_futuro", ocorridoEm: T("2026-08-01T13:05:00Z") }),
          linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:10:00Z") }),
        ])}
      />
    ),
  },
  {
    id: "estornada",
    titulo: "Duplicata já estornada — a palavra muda (D74)",
    no: () => (
      <HistoricoDeCobrancaBloco
        historico={historico([
          linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:00:00Z") }),
          linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:02:00Z") }),
          linha({ kind: "ESTORNO", ocorridoEm: T("2026-08-03T13:00:00Z") }),
        ])}
      />
    ),
  },
  {
    id: "vazio",
    titulo: "Cliente sem cobrança — a frase que impede a leitura falsa",
    no: () => <HistoricoDeCobrancaBloco historico={historico([])} />,
  },
];

describe("bancada dos gates de UI", () => {
  it("despeja a marcação real dos quatro cenários — e ela não pode sair vazia", () => {
    const partes: string[] = [];
    for (const c of CENARIOS) {
      const { container } = render(<div className="flex flex-col gap-4">{c.no()}</div>);
      partes.push(
        `<section class="cenario" data-cenario="${c.id}">` +
          `<h2 class="rotulo">${c.titulo}</h2>${container.innerHTML}</section>`,
      );
      cleanup();
    }
    const html = partes.join("\n");
    writeFileSync(SAIDA, html, "utf8");

    /*
      ⚠️ AS AFIRMAÇÕES SÃO O QUE FAZ DISTO UM TESTE.

      Sem elas a bancada ficaria verde despejando marcação vazia — e os gates de
      design e acessibilidade teriam medido contraste de uma página em branco,
      relatando aprovação sobre nada. É a mesma forma do defeito que este sprint
      perseguiu a sessão inteira: o artefato existe, ninguém confere que ele tem
      conteúdo.
    */
    for (const c of CENARIOS) expect(html, c.id).toContain(`data-cenario="${c.id}"`);
    expect(html).toContain("Paga");
    expect(html).toContain("Recusada");
    expect(html).toContain("Estornada");
    expect(html).toMatch(/Houve UMA cobrança e 3 tentativas/);
    // Três: os dois da cena "duplicata" (topo + bloco) e o da "estornada".
    expect(html.match(/role="alert"/g) ?? []).toHaveLength(3);

    console.log(`[bancada] marcação em ${SAIDA}`);
  });
});
