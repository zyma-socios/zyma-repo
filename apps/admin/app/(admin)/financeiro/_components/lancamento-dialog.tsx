"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Plus } from "lucide-react";
import {
  CATEGORIA_E_RECEITA,
  LEDGER_CATEGORY_LABEL,
  LedgerCategorySchema,
  centavosDeTexto,
  type LedgerCategory,
} from "@repo/contracts";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { Checkbox } from "@repo/ui/checkbox";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { criarLancamentoAction } from "@/lib/actions/finance";

/**
 * Lançar um custo (Sprint 9, feature 9.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * SÓ CUSTO — E A AUSÊNCIA DE "RECEITA" NO FORMULÁRIO É O DESENHO
 *
 * `ASSINATURA` é a única categoria de receita, e ela vem das faturas PAGAS do
 * Stripe (9.2). O contrato recusa receita lançada à mão, e a tela não oferece a
 * opção: um campo desabilitado convidaria a perguntar "por que não posso?", e a
 * resposta certa é que a receita não é digitada — ela é medida.
 *
 * Deixar alguém digitar receita faria o relatório divergir do que o Stripe
 * cobrou, que é exatamente o erro que a escolha do dono (D68) existe para não
 * cometer.
 */

/** As categorias de custo, na ordem em que aparecem no seletor. */
const CATEGORIAS_DE_CUSTO = LedgerCategorySchema.options.filter(
  (c) => !CATEGORIA_E_RECEITA[c],
) as LedgerCategory[];

/** Hoje, em `AAAA-MM-DD` no fuso de São Paulo — o padrão dos dois campos. */
function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/** `AAAA-MM-DD` do `<input type="date">` vira ISO em UTC, sem surpresa de fuso. */
const isoDoDia = (dia: string) => `${dia}T00:00:00.000Z`;

export function LancamentoDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const [categoria, setCategoria] = useState<LedgerCategory>("IA_RECARGA");
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const [fornecedor, setFornecedor] = useState("");
  const [caixa, setCaixa] = useState(hojeEmSaoPaulo);
  const [competencia, setCompetencia] = useState(hojeEmSaoPaulo);
  /*
   * ⚠️ A MAIORIA DOS CUSTOS TEM AS DUAS DATAS IGUAIS — infra, domínio,
   * ferramenta: paga e consome no mesmo mês. Obrigar a digitar duas vezes
   * treinaria a pessoa a copiar sem pensar, e aí no dia da RECARGA (o único
   * caso em que elas diferem de verdade) ela copiaria também.
   *
   * A caixa marcada é o padrão; desmarcá-la é o ato consciente de dizer "estas
   * duas datas são diferentes", que é exatamente quando o modelo importa.
   */
  const [mesmaData, setMesmaData] = useState(true);

  const valorId = useId();
  const descId = useId();
  const fornId = useId();
  const caixaId = useId();
  const compId = useId();
  const catId = useId();

  const centavos = centavosDeTexto(valor);

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setErro(null);
      setValor("");
      setDescricao("");
      setFornecedor("");
      setMesmaData(true);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    /*
     * Reentrância: o botão de envio deixou de usar `disabled` enquanto a ação
     * corre (ver o rodapé), então ele continua clicável — e clicável significa
     * que este handler pode ser chamado duas vezes. A guarda substitui o
     * `disabled` no único papel que ele tinha aqui, sem levar o foco junto.
     */
    if (isPending) return;
    setErro(null);

    if (centavos === null) {
      setErro("Valor inválido. Use o formato brasileiro, como 1.234,56.");
      return;
    }

    startTransition(async () => {
      const r = await criarLancamentoAction({
        kind: "CUSTO",
        category: categoria,
        amountCents: centavos,
        description: descricao.trim() || undefined,
        supplier: fornecedor.trim() || undefined,
        cashDate: isoDoDia(caixa),
        competenceDate: isoDoDia(mesmaData ? caixa : competencia),
      });
      if (r.ok) {
        onOpenChange(false);
        router.refresh();
        return;
      }
      setErro(r.error);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" size="md" className="w-full sm:w-auto">
          <Plus aria-hidden className="size-4" strokeWidth={1.5} />
          Lançar custo
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Lançar um custo</DialogTitle>
          <DialogDescription>
            Receita não se lança aqui — ela vem das faturas pagas do Stripe.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {erro ? (
            <Alert variant="destructive">
              <CircleAlert aria-hidden />
              <AlertDescription>{erro}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-col gap-1.5">
            {/*
              `htmlFor`, e não `aria-labelledby`: o nome acessível funcionava
              dos dois jeitos, mas só o `htmlFor` faz o CLIQUE NO RÓTULO abrir o
              seletor — e deixa de sobrar um `<label>` sem controle associado no
              HTML. É a forma que o `suspension-dialog.tsx` já usa (B168).
            */}
            <Label htmlFor={catId}>Categoria</Label>
            <Select
              value={categoria}
              onValueChange={(v) => setCategoria(v as LedgerCategory)}
              disabled={isPending}
            >
              <SelectTrigger id={catId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIAS_DE_CUSTO.map((c) => (
                  <SelectItem key={c} value={c}>
                    {LEDGER_CATEGORY_LABEL[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            {/*
              ⚠️ `required` NOS DOIS LADOS (WCAG 3.3.2) — gate de acessibilidade
              do sprint 9. O `*` do `<Label required>` avisa quem enxerga; o
              `required` do campo vira `aria-required` e avisa quem não enxerga.
              O envio já ficava inerte sem valor, mas "controle desabilitado"
              não é a mesma informação que "campo obrigatório" — é a mesma
              conclusão que o `suspension-dialog.tsx` registrou.
            */}
            <Label htmlFor={valorId} required>
              Valor
            </Label>
            <Input
              id={valorId}
              required
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="1.234,56"
              inputMode="decimal"
              disabled={isPending}
              aria-describedby={`${valorId}-ajuda`}
            />
            {/*
              A prévia é a defesa contra o erro de 100×: quem digita "50" vê
              "R$ 50,00" antes de confirmar, e quem digita "1.234,56" confere que
              não virou R$ 1,23. Ler o número de volta é mais barato que
              descobrir no fechamento do mês.
            */}
            <p id={`${valorId}-ajuda`} className="text-xs text-muted">
              {centavos === null
                ? "Formato brasileiro: 1.234,56"
                : `Vai lançar ${new Intl.NumberFormat("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                  }).format(centavos / 100)}`}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={descId}>Motivo</Label>
            <Input
              id={descId}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Recarga por alta demanda no fim do mês"
              maxLength={280}
              disabled={isPending}
              aria-describedby={`${descId}-ajuda`}
            />
            <p id={`${descId}-ajuda`} className="text-xs text-muted">
              Opcional, mas é o que responde “por que recarregamos três vezes em
              agosto?” daqui a seis meses.
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={fornId}>Fornecedor</Label>
            <Input
              id={fornId}
              value={fornecedor}
              onChange={(e) => setFornecedor(e.target.value)}
              placeholder="Anthropic, BRy, Neon…"
              maxLength={80}
              disabled={isPending}
            />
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
            <Label htmlFor={caixaId} required>
              Data do pagamento (caixa)
            </Label>
            <Input
              id={caixaId}
              type="date"
              required
              value={caixa}
              onChange={(e) => setCaixa(e.target.value)}
              disabled={isPending}
            />
          </div>

          <label className="flex items-start gap-2">
            <Checkbox
              checked={mesmaData}
              onCheckedChange={(v) => setMesmaData(v === true)}
              disabled={isPending}
            />
            <span className="text-small text-text-2">
              O serviço foi consumido no mesmo mês em que foi pago
            </span>
          </label>

          {!mesmaData ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={compId} required>
                Data do consumo (competência)
              </Label>
              <Input
                id={compId}
                type="date"
                required
                value={competencia}
                onChange={(e) => setCompetencia(e.target.value)}
                disabled={isPending}
                aria-describedby={`${compId}-ajuda`}
              />
              <p id={`${compId}-ajuda`} className="text-xs text-muted">
                É o caso da recarga: paga agora, consumida depois. O pagamento
                entra no caixa deste mês e o custo no resultado do mês do consumo.
              </p>
            </div>
          ) : null}

          <DialogFooter>
            {/*
              ⚠️ `loading`, NUNCA `disabled={isPending}` (Épico 25, WCAG 2.4.3).
              `disabled` num botão que está com o foco tira o elemento da árvore
              de acessibilidade e o navegador joga o foco no `<body>`: a pessoa
              aperta Enter em "Lançar", perde o lugar, e o "Lançando…" nunca é
              lido. O `loading` do design system anuncia o estado por
              `aria-busy` + `role="status"` e mantém o foco onde estava — é o
              padrão que todo o resto do painel já segue.
            */}
            <Button type="submit" size="md" loading={isPending} disabled={centavos === null}>
              Lançar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
