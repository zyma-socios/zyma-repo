"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Users } from "lucide-react";
import { centavosDeTexto, inicioDoDiaNoFusoDoNegocio } from "@repo/contracts";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { registrarRepasseAction } from "@/lib/actions/finance";

/**
 * Registrar um repasse já feito (Sprint 9, D68).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTE FORMULÁRIO NÃO TEM, E A AUSÊNCIA É A DECISÃO
 *
 * Não há campo "valor sugerido", não há botão "calcular", não há percentual por
 * sócio. Distribuição de lucros e pró-labore têm tratamento fiscal distinto no
 * Brasil, e um número calculado aqui PARECERIA oficial sem ser — num painel
 * que três sócios usam para se acertar.
 *
 * A tela anota o que JÁ FOI repassado: quem, quanto, quando. O cálculo entra
 * quando o contador der a regra, e aí é decisão nova, não feature esquecida.
 */

const hojeEmSaoPaulo = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

type Campo = "socio" | "valor" | "data";

export function RepasseDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [erroCampo, setErroCampo] = useState<Partial<Record<Campo, string>>>({});

  const [socio, setSocio] = useState("");
  const [valor, setValor] = useState("");
  const [data, setData] = useState(hojeEmSaoPaulo);
  const [nota, setNota] = useState("");

  const socioId = useId();
  const valorId = useId();
  const dataId = useId();
  const notaId = useId();
  const alertaRef = useRef<HTMLDivElement>(null);

  const centavos = centavosDeTexto(valor);

  const idDoCampo: Record<Campo, string> = { socio: socioId, valor: valorId, data: dataId };
  /** A ordem VISUAL — e ela decide qual erro leva o foco. */
  const ORDEM: Campo[] = ["socio", "valor", "data"];

  /**
   * O FOCO VAI ATE O ERRO. O `Alert` tem `role="alert"` e o leitor de tela
   * FALA — mas a mensagem entra no topo de um dialogo rolavel, e quem apertou
   * "Registrar" esta no rodape: ve o botao nao fazer nada. Mesma conclusao do
   * `announcement-editor`.
   */
  function focarPrimeiroErro(campos: Partial<Record<Campo, string>>) {
    const primeiro = ORDEM.find((c) => campos[c] !== undefined);
    requestAnimationFrame(() => {
      if (primeiro) document.getElementById(idDoCampo[primeiro])?.focus();
      else alertaRef.current?.focus();
    });
  }

  /** `aria-invalid` + `aria-describedby` juntos — um sem o outro nao serve. */
  function propsErro(campo: Campo) {
    const msg = erroCampo[campo];
    return {
      "aria-invalid": msg ? (true as const) : undefined,
      "aria-describedby": msg ? `${idDoCampo[campo]}-erro` : undefined,
    };
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setErro(null);
      setErroCampo({});
      setSocio("");
      setValor("");
      setNota("");
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Reentrância: o envio deixou de usar `disabled` enquanto a ação corre
    // (ver o rodapé) — a guarda faz o papel que ele fazia, sem levar o foco.
    if (isPending) return;
    setErro(null);
    setErroCampo({});

    /*
     * VALIDA NO ENVIO, EM VEZ DE NASCER DESABILITADO. Botao inerte e o
     * antipadrao n. 2 da `padroes-ui`: quem usa leitor de tela encontra um
     * controle que nao responde e nenhuma explicacao do que falta.
     */
    const problemas: Partial<Record<Campo, string>> = {};
    if (socio.trim().length < 2) problemas.socio = "Diga a quem foi o repasse.";
    if (centavos === null) {
      problemas.valor = valor.trim()
        ? "Nao consegui ler este valor. Use o formato brasileiro, como 1.234,56."
        : "Informe o valor repassado.";
    }
    if (!data) problemas.data = "Escolha a data do repasse.";
    if (Object.keys(problemas).length > 0 || centavos === null) {
      setErroCampo(problemas);
      focarPrimeiroErro(problemas);
      return;
    }

    startTransition(async () => {
      const r = await registrarRepasseAction({
        partner: socio.trim(),
        amountCents: centavos,
        // A data digitada vira o instante da meia-noite dela em São Paulo, e
        // não em UTC (D77) — a mesma virada do `isoDoDia` do lançamento. Os
        // dois diálogos gravavam `T00:00:00.000Z` e a janela do relatório
        // recortava em UTC; as duas metades mudaram no mesmo passo.
        paidAt: inicioDoDiaNoFusoDoNegocio(data).toISOString(),
        note: nota.trim() || undefined,
      });
      if (r.ok) {
        onOpenChange(false);
        router.refresh();
        return;
      }
      setErro(r.error);
      focarPrimeiroErro({});
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {/*
          `h-11` NO CELULAR: `size="md"` sozinho da 40px e o piso de toque do
          projeto e 44. A receita ja existe em `coupon-editor.tsx`; esta tela
          repetia o call-site sem ela.
        */}
        <Button
          type="button"
          variant="secondary"
          size="md"
          className="h-11 w-full sm:h-10 sm:w-auto"
        >
          <Users aria-hidden className="size-4" strokeWidth={1.5} />
          {/*
            ⚠️ "Repasse", e não "Registrar repasse" — medido, não achado.

            Em 375px a grade de ações dá colunas de 167,5px, e "Registrar
            repasse" precisa de 177,0px: transbordava 9,5px, com o
            `whitespace-nowrap` do botão impedindo a quebra. O conserto anterior
            encurtou o rótulo ERRADO (o de "Lançar", que já sobrava 65px) e
            deixou este intacto.

            E o efeito é maior que a própria coluna: entre 640 e 668px a faixa
            de ações inteira empurrava o `<h1>` da página até ele ser desenhado
            POR CIMA do primeiro botão — 667px é o iPhone SE deitado. Encurtar
            aqui derruba a faixa de 451px para ~388px e desfaz a sobreposição
            sem tocar no `PageHeader`, que serve outras seis telas.

            O verbo não se perde: o diálogo que abre se chama "Registrar um
            repasse", e é lá que a ação é confirmada.
          */}
          Repasse
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar um repasse</DialogTitle>
          <DialogDescription>
            Anota o que já foi repassado. Esta tela não calcula quanto cada sócio
            deve receber — essa regra é do contador.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {erro ? (
            <Alert variant="destructive" ref={alertaRef} tabIndex={-1}>
              <CircleAlert aria-hidden />
              <AlertDescription>{erro}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-col gap-1.5">
            {/*
              ⚠️ `required` NOS DOIS LADOS (WCAG 3.3.2) — gate de acessibilidade
              do sprint 9. Sem o `*`, quem enxerga só descobre que o campo é
              obrigatório porque o botão não liga; sem o `aria-required`, quem
              usa leitor de tela não descobre de jeito nenhum.
            */}
            <Label htmlFor={socioId} required>
              Sócio
            </Label>
            <Input
              id={socioId}
              required
              value={socio}
              onChange={(e) => setSocio(e.target.value)}
              maxLength={80}
              {...propsErro("socio")}
            />
            {erroCampo.socio ? (
              <p id={`${socioId}-erro`} className="text-caption text-danger">
                {erroCampo.socio}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={valorId} required>
              Valor repassado
            </Label>
            <Input
              id={valorId}
              required
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="1.234,56"
              inputMode="decimal"
              aria-invalid={erroCampo.valor ? true : undefined}
              aria-describedby={erroCampo.valor ? `${valorId}-erro` : `${valorId}-ajuda`}
            />
            {erroCampo.valor ? (
              <p id={`${valorId}-erro`} className="text-caption text-danger">
                {erroCampo.valor}
              </p>
            ) : (
              <p id={`${valorId}-ajuda`} className="text-caption text-muted">
                {centavos === null
                  ? "Formato brasileiro: 1.234,56"
                  : `Vai registrar ${new Intl.NumberFormat("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    }).format(centavos / 100)}`}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            {/*
              ⚠️ `required` TAMBÉM NAS DATAS, e elas nascem preenchidas.
              
              O gate de acessibilidade deixou os três campos de data de fora com
              o argumento de que campo já preenchido não precisa avisar. Mas ele
              é limpável: o `<input type="date">` tem o próprio botão de apagar,
              o formulário é `noValidate`, e o valor vazio chegava ao servidor —
              que respondia em inglês (B142). A mensagem virou pt-BR e nomeia
              QUAL das duas datas; o `*` e o `aria-required` são a outra metade,
              a que avisa ANTES de a pessoa apagar.
            */}
            <Label htmlFor={dataId} required>
              Data do repasse
            </Label>
            <Input
              id={dataId}
              type="date"
              required
              value={data}
              onChange={(e) => setData(e.target.value)}
              {...propsErro("data")}
            />
            {erroCampo.data ? (
              <p id={`${dataId}-erro`} className="text-caption text-danger">
                {erroCampo.data}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={notaId}>Observação</Label>
            <Input
              id={notaId}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={280}
              placeholder="Pró-labore de agosto, distribuição do 1º semestre…"
            />
          </div>

          <DialogFooter>
            {/*
              ⚠️ `loading`, NUNCA `disabled={isPending}` (Épico 25, WCAG 2.4.3):
              `disabled` num botão focado derruba o foco no `<body>` e o
              "Registrando…" nunca é lido. Ver a nota irmã no
              `lancamento-dialog.tsx`.
            */}
            {/*
              "Cancelar" existe porque o "X" do dialogo e `absolute` DENTRO do
              conteiner de rolagem: em 375px, quem chega ao rodape nao o ve
              mais. Sobrava `Esc` (nao existe em celular) ou tocar no overlay
              (ninguem descobre).
            */}
            <Button
              type="button"
              variant="ghost"
              size="md"
              className="h-11 sm:h-10"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" size="md" className="h-11 sm:h-10" loading={isPending}>
              Registrar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
