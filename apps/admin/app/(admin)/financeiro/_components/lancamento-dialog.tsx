"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Plus } from "lucide-react";
import {
  CATEGORIA_DE_RECEITA_MANUAL,
  CATEGORIA_E_RECEITA,
  LEDGER_CATEGORY_LABEL,
  LedgerCategorySchema,
  centavosDeTexto,
  inicioDoDiaNoFusoDoNegocio,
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
import { GATILHO_PENDENTE } from "./pendente";

/**
 * Lançar um custo — ou uma receita de contrato direto (Sprint 9, feature 9.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A PORTA DA RECEITA ABRIU EM 14/08/2026 — MAS SÓ UMA DELAS
 *
 * Este formulário nasceu recusando receita inteira: ela vinha das faturas pagas
 * do Stripe e ponto. O dono levantou o caso que a regra não previa — contrato
 * fechado por fora, sem passar pelo checkout —, e ele é real: receita que
 * existe e que ficaria fora do relatório. Omissão num painel que decide repasse
 * entre sócios custa o mesmo que número inventado.
 *
 * O que ficou fechado é `ASSINATURA`, e o motivo não é desconfiança de quem
 * digita: aquele número existe para BATER com o que o Stripe cobrou, e só serve
 * de conferência enquanto for medido. O seletor abaixo lista o que o contrato
 * aceita à mão — a `ASSINATURA` simplesmente não está lá, e não como opção
 * desabilitada, que convidaria a perguntar "por que não posso?".
 *
 * ⚠️ A NATUREZA VEM DA CATEGORIA, não de um seletor separado. Pedir "receita ou
 * custo?" e depois "qual categoria?" deixaria a pessoa montar a combinação
 * impossível ("custo de contrato direto") e só descobrir no envio. Aqui a
 * escolha é uma só, e ela não tem como estar errada.
 */

/** O que este formulário oferece: todo custo + as receitas que entram à mão. */
const CATEGORIAS_DA_TELA = LedgerCategorySchema.options.filter(
  (c) => !CATEGORIA_E_RECEITA[c] || CATEGORIA_DE_RECEITA_MANUAL[c],
) as LedgerCategory[];

/** Hoje, em `AAAA-MM-DD` no fuso de São Paulo — o padrão dos dois campos. */
function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/**
 * `AAAA-MM-DD` do `<input type="date">` vira o INSTANTE da meia-noite daquele
 * dia **em São Paulo** (D77).
 *
 * ⚠️ ATÉ 17/08/2026 ERA `${dia}T00:00:00.000Z` — meia-noite em UTC —, e o
 * comentário dizia "sem surpresa de fuso". Não havia surpresa porque a JANELA
 * do relatório também recortava em UTC: as duas metades erradas na mesma
 * direção, fechando por coincidência. A D77 virou as duas no mesmo passo, e é
 * por isso que esta linha não podia mudar sozinha — trocar só a janela faria
 * todo lançamento digitado no dia 1º cair no mês anterior.
 *
 * O que a pessoa digita é o dia que a NOTA FISCAL diz. O que vai para o banco
 * passa a ser a fronteira daquele dia no fuso em que a empresa opera.
 */
const isoDoDia = (dia: string) => inicioDoDiaNoFusoDoNegocio(dia).toISOString();

type Campo = "valor" | "caixa" | "competencia";

export function LancamentoDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [erroCampo, setErroCampo] = useState<Partial<Record<Campo, string>>>({});

  const [categoria, setCategoria] = useState<LedgerCategory>("IA_RECARGA");
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const [contraparte, setContraparte] = useState("");
  const [caixa, setCaixa] = useState(hojeEmSaoPaulo);
  const [competencia, setCompetencia] = useState(hojeEmSaoPaulo);
  /*
   * ⚠️ A MAIORIA DOS LANÇAMENTOS TEM AS DUAS DATAS IGUAIS — infra, domínio,
   * ferramenta: paga e consome no mesmo mês. Obrigar a digitar duas vezes
   * treinaria a pessoa a copiar sem pensar, e aí no dia da RECARGA (ou da
   * anual recebida adiantada) ela copiaria também.
   *
   * A caixa marcada é o padrão; desmarcá-la é o ato consciente de dizer "estas
   * duas datas são diferentes", que é exatamente quando o modelo importa.
   */
  const [mesmaData, setMesmaData] = useState(true);

  const valorId = useId();
  const descId = useId();
  const contraId = useId();
  const caixaId = useId();
  const compId = useId();
  const catId = useId();
  const alertaRef = useRef<HTMLDivElement>(null);

  const centavos = centavosDeTexto(valor);
  const eReceita = CATEGORIA_E_RECEITA[categoria];

  const idDoCampo: Record<Campo, string> = {
    valor: valorId,
    caixa: caixaId,
    competencia: compId,
  };
  /** A ordem VISUAL — é ela que decide qual erro leva o foco. */
  const ORDEM: Campo[] = ["valor", "caixa", "competencia"];

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setErro(null);
      setErroCampo({});
      setValor("");
      setDescricao("");
      setContraparte("");
      setMesmaData(true);
      /*
       * ⚠️ CATEGORIA E DATAS TAMBÉM, e o segundo desfecho é o caro.
       *
       * O reset limpava metade do formulário. Depois de lançar uma receita de
       * contrato direto, o diálogo REABRIA em `CONTRATO_DIRETO` — e a próxima
       * recarga de IA nascia como RECEITA, com os rótulos todos invertidos
       * ("Cliente", "Data do recebimento") esperando que alguém percebesse.
       *
       * Pior: as datas ficavam com o valor do lançamento ANTERIOR, parecendo
       * "hoje" porque é assim que elas nascem. Lançar dois custos no mesmo dia
       * funciona; lançar um hoje e outro semana que vem carimba o segundo com a
       * data do primeiro, e ninguém desconfia de um campo de data preenchido.
       *
       * Achado pelo gate de features (B194).
       */
      setCategoria("IA_RECARGA");
      setCaixa(hojeEmSaoPaulo());
      setCompetencia(hojeEmSaoPaulo());
    }
  }

  /**
   * ⚠️ O FOCO VAI ATÉ O ERRO — num diálogo rolável isso não é refinamento.
   *
   * O `Alert` tem `role="alert"`, então o leitor de tela FALA. O problema é
   * visual e de posição: a mensagem entra no topo de um formulário de seis
   * campos dentro de um `overflow-y-auto`, e quem apertou "Lançar" está no
   * rodapé — vê o botão não fazer nada. É a mesma conclusão do
   * `announcement-editor`, que resolveu isso primeiro.
   *
   * `requestAnimationFrame` porque o React ainda não pintou o `aria-invalid`, e
   * alguns navegadores ignoram `focus()` num elemento em vias de re-renderizar.
   */
  function focarPrimeiroErro(campos: Partial<Record<Campo, string>>) {
    const primeiro = ORDEM.find((c) => campos[c] !== undefined);
    requestAnimationFrame(() => {
      if (primeiro) document.getElementById(idDoCampo[primeiro])?.focus();
      else alertaRef.current?.focus();
    });
  }

  /** `aria-invalid` + `aria-describedby` juntos — um sem o outro não serve. */
  function propsErro(campo: Campo) {
    const msg = erroCampo[campo];
    return {
      "aria-invalid": msg ? (true as const) : undefined,
      "aria-describedby": msg ? `${idDoCampo[campo]}-erro` : `${idDoCampo[campo]}-ajuda`,
    };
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
    setErroCampo({});

    /*
     * ⚠️ VALIDA NO ENVIO, EM VEZ DE NASCER DESABILITADO.
     *
     * O botão inerte era o antipadrão nº 2 da `padroes-ui`: quem usa leitor de
     * tela encontrava um controle que não responde e NENHUMA explicação do que
     * falta. Deixar enviar e dizer o que está errado é mais barato de entender,
     * e é o padrão que o resto do painel já segue.
     */
    const problemas: Partial<Record<Campo, string>> = {};
    if (centavos === null) {
      problemas.valor = valor.trim()
        ? "Não consegui ler este valor. Use o formato brasileiro, como 1.234,56."
        : "Informe o valor.";
    }
    if (!caixa) problemas.caixa = "Escolha a data em que o dinheiro entrou ou saiu.";
    if (!mesmaData && !competencia) {
      problemas.competencia = "Escolha a data do serviço, ou marque que ela é a mesma.";
    }
    if (Object.keys(problemas).length > 0 || centavos === null) {
      setErroCampo(problemas);
      focarPrimeiroErro(problemas);
      return;
    }

    startTransition(async () => {
      const r = await criarLancamentoAction({
        // A natureza vem da CATEGORIA: não há como escolher a combinação errada.
        kind: eReceita ? "RECEITA" : "CUSTO",
        category: categoria,
        amountCents: centavos,
        description: descricao.trim() || undefined,
        supplier: contraparte.trim() || undefined,
        cashDate: isoDoDia(caixa),
        competenceDate: isoDoDia(mesmaData ? caixa : competencia),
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
          ⚠️ `h-11` NO CELULAR. `size="md"` sozinho dá 40px, e o piso de toque
          do projeto é 44 — a receita já existe em `coupon-editor.tsx` e em
          `announcement-actions.tsx`, e esta tela repetia os call-sites sem ela.
          24px é piso de PONTEIRO (SC 2.5.8), outra coisa.
        */}
        <Button type="button" size="md" className="h-11 w-full sm:h-10 sm:w-auto">
          <Plus aria-hidden className="size-4" strokeWidth={1.5} />
          Lançar
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Lançar no livro-caixa</DialogTitle>
          <DialogDescription>
            Custo, ou receita de contrato fechado fora do Stripe. A assinatura vem
            das faturas pagas — ela é medida, não digitada.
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
              `htmlFor`, e não `aria-labelledby`: o nome acessível funcionava dos
              dois jeitos, mas só o `htmlFor` faz o CLIQUE NO RÓTULO abrir o
              seletor — e deixa de sobrar um `<label>` sem controle associado.
            */}
            <Label htmlFor={catId}>Categoria</Label>
            <Select value={categoria} onValueChange={(v) => setCategoria(v as LedgerCategory)}>
              <SelectTrigger id={catId} aria-busy={isPending} className={GATILHO_PENDENTE}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIAS_DA_TELA.map((c) => (
                  <SelectItem key={c} value={c}>
                    {LEDGER_CATEGORY_LABEL[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/*
              A frase muda com a escolha e é o único lugar em que a natureza do
              lançamento aparece ANTES do envio. Sem ela, "Contrato fechado fora
              do Stripe" no meio de uma lista de custos não avisa que o sinal do
              valor vai ser outro.
            */}
            <p className="text-caption text-muted">
              {eReceita ? "Entra como RECEITA no relatório." : "Entra como CUSTO no relatório."}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            {/*
              ⚠️ `required` NOS DOIS LADOS (WCAG 3.3.2). O `*` do
              `<Label required>` avisa quem enxerga; o `required` do campo vira
              `aria-required` e avisa quem não enxerga.
            */}
            <Label htmlFor={valorId} required>
              Valor
            </Label>
            {/*
              ⚠️ SEM `aria-busy` NO CAMPO, e isso é conserto de um conserto.

              A troca de `disabled={isPending}` por `aria-busy` resolveu o que
              importava (o foco parava de cair no `<body>`, e a borda parava de
              ir a 1,50:1 de contraste). Mas a receita `GATILHO_PENDENTE` age em
              `[&>span]`/`[&>svg]` — e um `<input>` NÃO TEM FILHO. O atributo
              ficava no DOM sem pintar um pixel: sinal que não sinaliza.

              O estado "enviando" desta tela é carregado pelo botão, que tem
              `loading` de verdade. E o campo continua editável durante o envio,
              o que é honesto: se a ação falhar, a pessoa já está com o cursor
              onde precisa corrigir.
            */}
            <Input
              id={valorId}
              required
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="1.234,56"
              inputMode="decimal"
              {...propsErro("valor")}
            />
            {erroCampo.valor ? (
              <p id={`${valorId}-erro`} className="text-caption text-danger">
                {erroCampo.valor}
              </p>
            ) : (
              /*
                A prévia é a defesa contra o erro de 100×: quem digita "50" vê
                "R$ 50,00" antes de confirmar, e quem digita "1.234,56" confere
                que não virou R$ 1,23. Ler o número de volta é mais barato que
                descobrir no fechamento do mês.
              */
              <p id={`${valorId}-ajuda`} className="text-caption text-muted">
                {centavos === null
                  ? "Formato brasileiro: 1.234,56"
                  : `Vai lançar ${new Intl.NumberFormat("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    }).format(centavos / 100)}`}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={descId}>Motivo</Label>
            <Input
              id={descId}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder={
                eReceita
                  ? "Contrato anual fechado por fora, pago em boleto"
                  : "Recarga por alta demanda no fim do mês"
              }
              maxLength={280}
              aria-describedby={`${descId}-ajuda`}
            />
            <p id={`${descId}-ajuda`} className="text-caption text-muted">
              {eReceita
                ? "Opcional, mas é o que explica de onde veio um dinheiro que não tem fatura no Stripe."
                : "Opcional, mas é o que responde “por que recarregamos três vezes em agosto?” daqui a seis meses."}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={contraId}>{eReceita ? "Cliente" : "Fornecedor"}</Label>
            <Input
              id={contraId}
              value={contraparte}
              onChange={(e) => setContraparte(e.target.value)}
              placeholder={eReceita ? "Clínica São Lucas" : "Anthropic, Neon, Vercel…"}
              maxLength={80}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            {/*
              ⚠️ `required` TAMBÉM NAS DATAS, e elas nascem preenchidas. O campo
              é limpável pelo próprio controle do navegador, o formulário é
              `noValidate`, e o valor vazio chegava ao servidor — que respondia
              em inglês. O `*` avisa ANTES de a pessoa apagar.
            */}
            <Label htmlFor={caixaId} required>
              {eReceita ? "Data do recebimento (caixa)" : "Data do pagamento (caixa)"}
            </Label>
            <Input
              id={caixaId}
              type="date"
              required
              value={caixa}
              onChange={(e) => setCaixa(e.target.value)}
              {...propsErro("caixa")}
            />
            {erroCampo.caixa ? (
              <p id={`${caixaId}-erro`} className="text-caption text-danger">
                {erroCampo.caixa}
              </p>
            ) : null}
          </div>

          <label className="flex items-start gap-2">
            <Checkbox
              checked={mesmaData}
              onCheckedChange={(v) => setMesmaData(v === true)}
            />
            <span className="text-small text-text-2">
              {eReceita
                ? "O serviço foi prestado no mesmo mês em que o dinheiro entrou"
                : "O serviço foi consumido no mesmo mês em que foi pago"}
            </span>
          </label>

          {!mesmaData ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={compId} required>
                {eReceita ? "Data do serviço (competência)" : "Data do consumo (competência)"}
              </Label>
              <Input
                id={compId}
                type="date"
                required
                value={competencia}
                onChange={(e) => setCompetencia(e.target.value)}
                  {...propsErro("competencia")}
              />
              {erroCampo.competencia ? (
                <p id={`${compId}-erro`} className="text-caption text-danger">
                  {erroCampo.competencia}
                </p>
              ) : (
                <p id={`${compId}-ajuda`} className="text-caption text-muted">
                  {eReceita
                    ? "É o caso da anual fechada por fora: recebida de uma vez, prestada ao longo do ano."
                    : "É o caso da recarga: paga agora, consumida depois. O pagamento entra no caixa deste mês e o custo no resultado do mês do consumo."}
                </p>
              )}
            </div>
          ) : null}

          <DialogFooter>
            {/*
              ⚠️ "Cancelar" EXISTE PORQUE O "X" ROLA PARA FORA DA TELA. O fechar
              do `DialogContent` é `absolute top-3` DENTRO do contêiner de
              rolagem, e elemento absoluto num scroller rola junto: neste
              formulário — seis campos, sete quando a caixa é desmarcada — quem
              chega ao rodapé em 375px não vê mais o X. Sobrava `Esc` (não
              existe em celular) ou tocar no overlay (ninguém descobre).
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
            {/*
              ⚠️ `loading`, NUNCA `disabled={isPending}` (Épico 25, WCAG 2.4.3).
              `disabled` num botão que está com o foco tira o elemento da árvore
              de acessibilidade e o navegador joga o foco no `<body>`: a pessoa
              aperta Enter em "Lançar", perde o lugar, e o "Lançando…" nunca é
              lido. O `loading` anuncia por `aria-busy` + `role="status"` e
              mantém o foco onde estava.
            */}
            <Button type="submit" size="md" className="h-11 sm:h-10" loading={isPending}>
              Lançar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
