"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Landmark } from "lucide-react";
import {
  META_MESES_PADRAO,
  centavosDeTexto,
  inicioDoDiaNoFusoDoNegocio,
} from "@repo/contracts";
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
import { informarSaldoAction } from "@/lib/actions/finance";

/**
 * Informar o saldo em caixa (Sprint 13).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ "INFORMAR", E NUNCA "ATUALIZAR"
 *
 * A palavra está no botão, no título e na trilha (`cash_balance_reported`).
 * Cada envio cria uma OBSERVAÇÃO nova; a anterior fica. É a série que responde
 * a pergunta por trás de "quanto tenho" — se o caixa cresce ou mingua —, e o
 * GRANT do `zyma_admin` não tem `UPDATE` nem `DELETE` para garantir isso.
 *
 * ⚠️ A DATA PADRÃO É HOJE, MAS ELA É EDITÁVEL, e a diferença é o ponto inteiro
 * do campo: conferir o extrato de sexta na segunda-feira produz um saldo de
 * SEXTA. Se a data fosse carimbada no envio, toda leitura derivada pareceria
 * mais fresca do que é — e é justamente contra isso que o card mostra a data.
 */

const hojeEmSaoPaulo = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

type Campo = "valor" | "data" | "meta";

export function SaldoDialog({ metaAtual }: { metaAtual?: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [erroCampo, setErroCampo] = useState<Partial<Record<Campo, string>>>({});

  const [valor, setValor] = useState("");
  const [data, setData] = useState(hojeEmSaoPaulo);
  /* Nasce na meta que já vale — redigitar é onde o erro de digitação nasce. */
  const [meta, setMeta] = useState(String(metaAtual ?? META_MESES_PADRAO));
  const [nota, setNota] = useState("");

  const valorId = useId();
  const dataId = useId();
  const metaId = useId();
  const notaId = useId();
  const alertaRef = useRef<HTMLDivElement>(null);

  const centavos = centavosDeTexto(valor);
  const idDoCampo: Record<Campo, string> = { valor: valorId, data: dataId, meta: metaId };
  /** A ordem VISUAL — e ela decide qual erro leva o foco. */
  const ORDEM: Campo[] = ["valor", "data", "meta"];

  /**
   * O FOCO VAI ATÉ O ERRO. O `Alert` tem `role="alert"` e o leitor de tela
   * fala — mas a mensagem entra no topo de um diálogo rolável, e quem apertou
   * "Informar" está no rodapé: vê o botão não fazer nada.
   */
  function focarPrimeiroErro(campos: Partial<Record<Campo, string>>) {
    const primeiro = ORDEM.find((c) => campos[c] !== undefined);
    requestAnimationFrame(() => {
      if (primeiro) document.getElementById(idDoCampo[primeiro])?.focus();
      else alertaRef.current?.focus();
    });
  }

  /**
   * `aria-invalid` + `aria-describedby` juntos — um sem o outro não serve.
   *
   * ⚠️ E O `aria-describedby` APONTA PARA A AJUDA QUANDO NÃO HÁ ERRO.
   *
   * A primeira versão só o definia no caso de erro, e a ajuda ficava num `<p>`
   * solto: visível para quem enxerga, mudo para leitor de tela. O texto que se
   * perdia era justamente o que carrega a decisão do campo — *"o dia a que o
   * saldo se refere, não o dia em que você está digitando"* —, que é a
   * distinção sobre a qual a tela inteira é construída. Medido pelo gate de
   * acessibilidade, não deduzido.
   */
  function propsErro(campo: Campo) {
    const msg = erroCampo[campo];
    const base = idDoCampo[campo];
    return {
      "aria-invalid": msg ? (true as const) : undefined,
      "aria-describedby": msg ? `${base}-erro` : `${base}-ajuda`,
    };
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setErro(null);
      setErroCampo({});
      setValor("");
      setData(hojeEmSaoPaulo());
      setMeta(String(metaAtual ?? META_MESES_PADRAO));
      setNota("");
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    /* Reentrância sem `disabled` no submit — a guarda faz o papel dele sem
       levar o foco embora (B161). */
    if (isPending) return;
    setErro(null);
    setErroCampo({});

    /*
     * VALIDA NO ENVIO, em vez de nascer desabilitado: botão inerte é o
     * antipadrão nº 2 da `padroes-ui` — quem usa leitor de tela encontra um
     * controle que não responde e nenhuma explicação do que falta.
     */
    const problemas: Partial<Record<Campo, string>> = {};
    if (centavos === null) {
      problemas.valor = valor.trim()
        ? "Não consegui ler este valor. Use o formato brasileiro, como 40.000,00."
        : "Informe quanto há em caixa.";
    }
    if (!data) problemas.data = "Escolha o dia a que o extrato se refere.";

    const metaNum = Number(meta);
    if (!Number.isInteger(metaNum) || metaNum < 1 || metaNum > 36) {
      problemas.meta = "A meta é em meses inteiros, de 1 a 36.";
    }

    /*
     * ⚠️ O FUTURO É BARRADO AQUI TAMBÉM, e a repetição é deliberada. O servidor
     * recusa (é ele que tem o relógio que vale), mas deixar a viagem acontecer
     * para o erro voltar de lá é pior experiência num campo em que o engano é
     * banal — trocar o mês ao digitar. A guarda do servidor continua sendo a
     * que garante; esta é a que evita a ida.
     */
    if (data && data > hojeEmSaoPaulo()) {
      problemas.data = "A data do extrato não pode ser depois de hoje.";
    }

    if (Object.keys(problemas).length > 0 || centavos === null) {
      setErroCampo(problemas);
      focarPrimeiroErro(problemas);
      return;
    }

    startTransition(async () => {
      const r = await informarSaldoAction({
        amountCents: centavos,
        /*
         * ☠️ ERA `${data}T12:00:00.000Z`, E ISSO ERA O B355 — nove horas por dia
         * em que este formulário recusava o próprio valor padrão.
         *
         * O campo nasce preenchido com `hojeEmSaoPaulo()`. A gravação carimbava
         * MEIO-DIA EM UTC — um número escolhido à mão, sem relação com o fuso.
         * E `informarSaldoAction` recusa `observedAt > Date.now()`, porque
         * extrato datado no futuro vira "o mais recente" para sempre (não há
         * `DELETE` no GRANT).
         *
         * As duas coisas juntas: às 06h de São Paulo (09:00Z), o campo trazia
         * hoje, a gravação virava 12:00Z, e `12:00Z > 09:00Z` → *"A data do
         * saldo está no futuro"*. Das 00:00 às 09:00, todo dia, informar o saldo
         * de HOJE era impossível — com a mensagem culpando quem digitou.
         *
         * Agora é a fronteira do dia em São Paulo, a mesma régua do
         * `lancamento-dialog` e do `repasse-dialog` (D77). Meia-noite de hoje
         * nunca é maior que agora.
         *
         * ⚠️ Achado pelo `evaluator` do sprint 2 — não pela varredura do
         * inventário e não pela trava `check-fuso.mjs`, que não vê esta forma
         * (sem offset literal, sem `Date.UTC`, sem `getTimezoneOffset`).
         */
        observedAt: inicioDoDiaNoFusoDoNegocio(data).toISOString(),
        metaMeses: metaNum,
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
        {/* `h-11` no celular: `size="md"` sozinho dá 40px e o piso de toque do
            projeto é 44. */}
        <Button
          type="button"
          variant="secondary"
          size="md"
          className="h-11 w-full sm:h-10 sm:w-auto"
        >
          <Landmark aria-hidden className="size-4" strokeWidth={1.5} />
          Informar saldo
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Informar o saldo em caixa</DialogTitle>
          <DialogDescription>
            Isto <strong>não substitui</strong> a informação anterior: cada envio
            registra uma observação nova, e a série de todas elas é o que mostra
            se o caixa cresce ou mingua.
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
            <Label htmlFor={valorId}>Quanto há em caixa</Label>
            <Input
              id={valorId}
              inputMode="decimal"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="40.000,00"
              {...propsErro("valor")}
            />
            {/* ⚠️ A AJUDA EXISTE MESMO SEM ERRO — e não é enfeite: o
                `aria-describedby` do campo aponta para ela, e uma referência
                pendente (id que não existe no DOM) é pior que ausente, porque
                o leitor de tela anuncia o campo como descrito e não lê nada. */}
            {erroCampo.valor ? (
              <p id={`${valorId}-erro`} className="text-caption text-danger">
                {erroCampo.valor}
              </p>
            ) : (
              <p id={`${valorId}-ajuda`} className="text-caption text-muted">
                O total disponível na conta, no formato brasileiro — 40.000,00.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={dataId}>Data do extrato</Label>
            <Input
              id={dataId}
              type="date"
              max={hojeEmSaoPaulo()}
              value={data}
              onChange={(e) => setData(e.target.value)}
              {...propsErro("data")}
            />
            {erroCampo.data ? (
              <p id={`${dataId}-erro`} className="text-caption text-danger">
                {erroCampo.data}
              </p>
            ) : (
              <p id={`${dataId}-ajuda`} className="text-caption text-muted">
                O dia a que o saldo se refere — não o dia em que você está
                digitando.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={metaId}>Meta de folga, em meses</Label>
            <Input
              id={metaId}
              inputMode="numeric"
              value={meta}
              onChange={(e) => setMeta(e.target.value)}
              {...propsErro("meta")}
            />
            {erroCampo.meta ? (
              <p id={`${metaId}-erro`} className="text-caption text-danger">
                {erroCampo.meta}
              </p>
            ) : (
              <p id={`${metaId}-ajuda`} className="text-caption text-muted">
                Quantos meses de custo você quer deixar parados no caixa. Ela
                viaja junto com esta observação.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={notaId}>Observação</Label>
            <Input
              id={notaId}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={280}
              placeholder="Conferido no extrato do Inter"
              aria-describedby={`${notaId}-ajuda`}
            />
            <p id={`${notaId}-ajuda`} className="text-caption text-muted">
              Opcional. Daqui a seis meses, é o que explica um salto na série.
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            {/* `loading`, e não `disabled`: desabilitar o submit em voo tira o
                foco do controle que a pessoa acabou de acionar (B161). */}
            <Button type="submit" loading={isPending}>
              Informar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
