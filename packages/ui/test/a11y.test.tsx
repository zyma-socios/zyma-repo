import * as React from "react";
import { render, cleanup } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it } from "vitest";

import { Button } from "../src/button";
import { Input } from "../src/input";
import { Label } from "../src/label";
import { Textarea } from "../src/textarea";
import { Checkbox } from "../src/checkbox";
import { Badge } from "../src/badge";
import { Alert, AlertDescription, AlertTitle } from "../src/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../src/card";
import { Pagination } from "../src/pagination";
import { PasswordInput } from "../src/password-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../src/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "../src/sheet";

/**
 * Trava de acessibilidade (Épico 25, Bloco 3).
 *
 * Acessibilidade conquistada volta a quebrar no próximo componente — não por
 * descuido, porque ninguém lembra de conferir. Isto roda no `pnpm test` do
 * turbo e falha o build numa violação nova.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE OS COMPONENTES BASE, E NÃO AS PÁGINAS
 *
 * Um componente base errado vira dezenas de sintomas espalhados; corrigir na
 * raiz foi o que fez o contraste por token e o alvo de 44px escalarem. Testar
 * aqui pega o problema onde ele nasce, uma vez, em vez de perseguir cada uso.
 *
 * O que este teste NÃO cobre, e é honesto dizer: composição de página, ordem
 * de foco entre componentes, e qualquer coisa que dependa de layout real
 * (jsdom não calcula geometria, então alvo de toque e reflow não são
 * verificáveis aqui). Isso continua sendo auditoria humana.
 */

/** Regras desligadas e o motivo — nunca desligue sem escrever o porquê. */
const REGRAS_DESLIGADAS = {
  /*
   * jsdom não aplica CSS externo, então toda cor computada é transparente e a
   * regra dispara falso positivo em tudo. O contraste deste DS é auditado por
   * token, com número calculado (ver RELATORIO-ACESSIBILIDADE.md).
   */
  "color-contrast": { enabled: false },
};

async function semViolacoes(ui: React.ReactElement) {
  const { container } = render(ui);
  const resultado = await axe.run(container, {
    rules: REGRAS_DESLIGADAS,
    // Só o que a WCAG 2.1 AA exige — o épico é AA, não AAA.
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
  });
  return resultado.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length}x)`);
}

afterEach(cleanup);

describe("componentes base — WCAG 2.1 AA", () => {
  it("Button com texto", async () => {
    expect(await semViolacoes(<Button>Salvar consulta</Button>)).toEqual([]);
  });

  it("Button só com ícone PRECISA de nome acessível", async () => {
    /*
     * Este é o erro mais repetido do repositório: botão de ícone sem rótulo.
     * Para quem usa leitor de tela, ele se anuncia como "botão" — e o médico
     * não faz ideia se aquilo apaga a consulta ou abre o menu.
     */
    const semRotulo = await semViolacoes(
      <Button aria-label="">
        <svg aria-hidden width="16" height="16" />
      </Button>,
    );
    expect(semRotulo.join(" ")).toContain("button-name");

    const comRotulo = await semViolacoes(
      <Button aria-label="Excluir consulta">
        <svg aria-hidden width="16" height="16" />
      </Button>,
    );
    expect(comRotulo).toEqual([]);
  });

  it("Input com Label associado por htmlFor", async () => {
    expect(
      await semViolacoes(
        <div>
          <Label htmlFor="cpf">CPF do paciente</Label>
          <Input id="cpf" />
        </div>,
      ),
    ).toEqual([]);
  });

  it("Input SEM rótulo é pego", async () => {
    const v = await semViolacoes(<Input id="solto" />);
    expect(v.join(" ")).toMatch(/label/);
  });

  it("Input inválido descreve o erro em TEXTO, não só em cor", async () => {
    // WCAG 1.4.1: cor não pode ser o único meio de transmitir informação.
    expect(
      await semViolacoes(
        <div>
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" aria-invalid aria-describedby="email-erro" />
          <p id="email-erro">Informe um e-mail válido.</p>
        </div>,
      ),
    ).toEqual([]);
  });

  it("Textarea com rótulo", async () => {
    expect(
      await semViolacoes(
        <div>
          <Label htmlFor="obs">Observações</Label>
          <Textarea id="obs" />
        </div>,
      ),
    ).toEqual([]);
  });

  it("Checkbox com rótulo", async () => {
    expect(
      await semViolacoes(
        <div>
          <Checkbox id="aceite" />
          <Label htmlFor="aceite">Li e aceito os termos</Label>
        </div>,
      ),
    ).toEqual([]);
  });

  it("PasswordInput — o botão de mostrar/ocultar tem nome", async () => {
    expect(
      await semViolacoes(
        <div>
          <Label htmlFor="senha">Senha</Label>
          <PasswordInput id="senha" />
        </div>,
      ),
    ).toEqual([]);
  });

  it("Alert", async () => {
    expect(
      await semViolacoes(
        <Alert>
          <AlertTitle>Assinatura inativa</AlertTitle>
          <AlertDescription>Regularize para voltar a usar o app.</AlertDescription>
        </Alert>,
      ),
    ).toEqual([]);
  });

  it("Card com hierarquia de título", async () => {
    expect(
      await semViolacoes(
        <Card>
          <CardHeader>
            <CardTitle>Consultas de hoje</CardTitle>
            <CardDescription>3 agendadas</CardDescription>
          </CardHeader>
          <CardContent>conteúdo</CardContent>
        </Card>,
      ),
    ).toEqual([]);
  });

  it("Badge", async () => {
    expect(await semViolacoes(<Badge variant="success">Assinado</Badge>)).toEqual([]);
  });

  it("Dialog aberto — título, descrição e semântica de modal", async () => {
    expect(
      await semViolacoes(
        <Dialog open>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Cancelar assinatura</DialogTitle>
              <DialogDescription>
                Os prontuários não são apagados; a guarda de 20 anos continua.
              </DialogDescription>
            </DialogHeader>
          </DialogContent>
        </Dialog>,
      ),
    ).toEqual([]);
  });

  it("Sheet — painel lateral com título e fechar rotulado", async () => {
    /*
     * O drawer de navegação do painel admin (sprint 5, B50/B57) monta sobre este
     * componente. Radix exige um `Title` no conteúdo: sem ele o diálogo se
     * anuncia sem nome, e quem chega por leitor de tela não sabe o que abriu.
     */
    expect(
      await semViolacoes(
        <Sheet open>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Navegação</SheetTitle>
              <SheetDescription>Telas do painel administrativo.</SheetDescription>
            </SheetHeader>
            <nav aria-label="Navegação principal">
              <a href="/clientes">Clientes</a>
            </nav>
          </SheetContent>
        </Sheet>,
      ),
    ).toEqual([]);
  });

  it("Pagination — navegação rotulada e página atual marcada", async () => {
    expect(
      await semViolacoes(
        <Pagination page={2} totalPages={5} hrefFor={(p) => `/pacientes?page=${p}`} />,
      ),
    ).toEqual([]);
  });
});
