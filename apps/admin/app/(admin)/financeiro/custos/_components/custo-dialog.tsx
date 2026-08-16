"use client";

import { useRef, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Pencil, TriangleAlert } from "lucide-react";
import {
  COBRA_POR_FAIXA,
  COMPANY_COST_LABEL,
  COMPANY_COST_UNIDADE,
  centavosDeTexto,
  PeriodoDeVigenciaSchema,
  mesesAfetados,
  regraVigenteEm,
  type CompanyCostKey,
  type Faixa,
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
import { salvarCustoAction } from "@/lib/actions/costs";
import {
  EditorDeFaixas,
  novaLinhaDeFaixa,
  PREFIXO_DO_PRECO,
  type LinhaDeFaixa,
} from "./editor-de-faixas";
import { money, nomeDoMes } from "./formato";

/**
 * Definir um custo a partir de um mês (Sprint 12).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ISTO NÃO É "EDITAR". É "PASSAR A VALER" — OU "CORRIGIR", E SÓ DIZENDO.
 *
 * A palavra importa e está no título, no botão e na ajuda do campo de mês. A
 * regra de custo é versionada: salvar cria uma linha NOVA a partir do mês
 * escolhido. Nada é sobrescrito e nada é apagado.
 *
 * ⚠️ ESTE TEXTO JÁ TERMINOU EM "e o mês anterior fica como está — para
 * sempre" (B298, o quarto dos quatro). Sob a **D70** isso é falso: um mês
 * fechado PODE mudar de valor, por duas vias — uma regra retroativa que
 * alcança meses ainda vazios, e uma correção (`corrigeId`) que revoga a regra
 * de um mês que já valia. O que o modelo garante não é que o passado fique
 * parado; é que ele não se mexe **em silêncio**.
 *
 * É por isso que os dois alertas abaixo não são enfeite: eles são a metade
 * visível da garantia. Antes de salvar, a tela é obrigada a listar QUAIS meses
 * fechados mudam de valor, e a dizer quando o que está acontecendo é uma
 * correção — que deixa a regra revogada na tela, marcada, com autor e data na
 * trilha.
 *
 * Quem lê "editar" espera que o número mude em todo lugar sem cerimônia. O que
 * esta tela ensina, antes de a pessoa salvar, é a cerimônia.
 */

/** O mês corrente em São Paulo — o padrão de "a partir de quando". */
function mesCorrente(): string {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  });
  return f.format(new Date()).slice(0, 7);
}

/** O que a tela precisa saber de cada regra já gravada, para calcular o aviso. */
export interface RegraConhecida {
  id: string;
  validFrom: string;
  corrigeId: string | null;
  faixas: Faixa[];
}

export function CustoDialog({
  chave,
  faixasAtuais,
  regras = [],
}: {
  chave: CompanyCostKey;
  /** As faixas vigentes, para o formulário nascer no que já vale. */
  faixasAtuais: { minQty: number; unitCents: number }[];
  /**
   * Todas as regras JÁ GRAVADAS desta chave — a base do aviso da D70.
   *
   * Default vazio porque "nenhuma regra ainda" é um estado real (a primeira
   * configuração), e não uma omissão de quem chama: sem histórico, todo mês
   * que a nova regra alcança está sendo PREENCHIDO, nunca substituído.
   */
  regras?: RegraConhecida[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  /**
   * As linhas cujo PREÇO foi recusado no envio (B263).
   *
   * ⚠️ POR `id` DE LINHA, e não por índice: apagar uma faixa do meio renumera os
   * índices e a marca migraria para outra linha — a classe do B264.
   */
  const [errosDePreco, setErrosDePreco] = useState<ReadonlySet<string>>(new Set());
  const [validFrom, setValidFrom] = useState(mesCorrente);
  const [nota, setNota] = useState("");
  const [linhas, setLinhas] = useState<LinhaDeFaixa[]>([novaLinhaDeFaixa({ minQty: "1", preco: "" })]);
  const mesId = useId();
  const notaId = useId();
  const alertaRef = useRef<HTMLDivElement>(null);

  const porFaixa = COBRA_POR_FAIXA[chave];

  /*
   * ═══════════════════════════════════════════════════════════════════════
   * ⚠️ O AVISO DA D70 — o que separa "preencher vazio" de "substituir"
   *
   * A régua que o dono formulou: preencher vazio é livre; substituir o que já
   * valia exige dizer o quê. Esta conta é o "dizer o quê", e ela se refaz a
   * cada mudança do mês escolhido — antes de salvar, não depois.
   *
   * Sem ela, o caso que o gate de segurança provou acontece exatamente como
   * acontecia: com regras em março e agosto, escolher maio reescreve meses
   * fechados em silêncio, e alguém só descobre comparando um relatório com o
   * que lembrava dele (B242).
   *
   * O cálculo é REFEITO no servidor antes de gravar — cliente não é guarda, e
   * entre ler o aviso e clicar em salvar outro admin pode ter mexido.
   */
  /*
   * ⚠️ SEM MÊS VÁLIDO, NÃO HÁ AVISO — e nem um aviso vazio (B302).
   *
   * Enquanto a pessoa digita (ou depois de esvaziar o campo), `validFrom` é
   * `""`, `"2026-"` ou lixo. `mesesAfetados` é aritmética pura: com `""` ela
   * devolvia DOIS meses sem sentido, e a tela anunciava que eles mudavam de
   * valor. Um aviso errado é pior que aviso nenhum justamente aqui, porque
   * este bloco existe para ser a prova de que ninguém foi pego de surpresa.
   *
   * O `safeParse` é o MESMO schema da borda — não uma segunda régua que possa
   * divergir dela.
   */
  const mesValido = PeriodoDeVigenciaSchema.safeParse(validFrom).success;
  const afetados = mesValido ? mesesAfetados(regras, validFrom, mesCorrente()) : [];
  /*
   * ⚠️ A SEPARAÇÃO É POR `tinhaRegra`, NUNCA POR `antesCents` (B296).
   *
   * `antesCents` é `null` tanto para "não havia regra" quanto para "havia, mas
   * com faixas" — e usá-lo aqui mandava o segundo caso para o texto tranquilo
   * ("nenhum relatório muda de valor") sobre meses que mudam.
   */
  const substituindo = afetados.filter((m) => m.tinhaRegra);
  const preenchendo = afetados.filter((m) => !m.tinhaRegra);
  /*
   * ⚠️ B310 — O MÊS CORRENTE NÃO ESTÁ FECHADO, E ELE É O PADRÃO DO CAMPO.
   *
   * `mesesAfetados` varre `cursor <= mesCorrente`, então o mês de hoje ENTRA na
   * lista — e o texto chamava todos de "já fechado(s)". Como o campo nasce
   * preenchido com o mês corrente, o caso mais comum de todos (definir o custo
   * de agora) exibia um aviso grave sobre um mês que ninguém fechou.
   *
   * Alarme que dispara sem incidente é como a tela de alarme deixa de ser lida
   * — a mesma lição da DIV9. O corrente sai da contagem de fechados e é citado
   * à parte, com a palavra certa.
   */
  const fechados = substituindo.filter((m) => m.periodo < mesCorrente());
  const correnteSubstituido = substituindo.some((m) => m.periodo === mesCorrente());

  /*
   * A regra ORIGINAL daquele mês, se existir: é ela que uma correção corrige.
   * `regraVigenteEm` devolve a ponta da cadeia, que é o alvo certo — corrigir
   * a correção anterior, e não a errada original.
   */
  const jaExisteNoMes = regras.some((r) => r.validFrom === validFrom);
  const aCorrigir = jaExisteNoMes ? regraVigenteEm(regras, validFrom) : null;

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      /*
       * Ao ABRIR, o formulário nasce no que JÁ VALE. Começar em branco faria a
       * pessoa redigitar a tabela inteira para mudar um preço — e redigitar é
       * onde o erro de digitação nasce. Sem regra ainda, uma linha vazia.
       */
      setLinhas(
        faixasAtuais.length > 0
          ? faixasAtuais.map((f) =>
              novaLinhaDeFaixa({
                minQty: String(f.minQty),
                preco: (f.unitCents / 100).toFixed(2).replace(".", ","),
              }),
            )
          : [novaLinhaDeFaixa({ minQty: "1", preco: "" })],
      );
      setValidFrom(mesCorrente());
      setNota("");
      setErro(null);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isPending) return;
    setErro(null);
    setErrosDePreco(new Set());

    const faixas = linhas.map((l, i) => ({
      minQty: i === 0 ? 1 : Number(l.minQty),
      /*
       * O "até" de cada faixa é derivado da seguinte — o editor não pede os
       * dois lados justamente para buraco e sobreposição não terem como
       * existir. A última é sempre aberta.
       */
      maxQty: linhas[i + 1] ? Number(linhas[i + 1]!.minQty) - 1 : null,
      unitCents: centavosDeTexto(l.preco) ?? 0,
    }));

    /*
     * ☠️ B263 — O ERRO PRECISA DIZER QUAL FAIXA, E LEVAR A PESSOA ATÉ ELA.
     *
     * A mensagem era *"Informe o preço de todas as faixas"* e o foco ia para o
     * alerta no topo. Com cinco faixas num diálogo que rola 864px (B270), isso
     * é a pessoa lendo uma instrução e depois procurando o campo — e o alerta
     * fica exatamente onde ela não está quando volta.
     *
     * Agora as linhas culpadas ficam `aria-invalid` com texto próprio, e o foco
     * vai para a PRIMEIRA delas. O alerta continua existindo (ele é o resumo
     * para quem chega pelo `role="alert"`), mas deixou de ser o destino.
     */
    const semPreco = linhas.filter((_, i) => faixas[i]!.unitCents === 0);
    if (semPreco.length > 0) {
      setErrosDePreco(new Set(semPreco.map((l) => l.id)));
      setErro(
        semPreco.length === linhas.length
          ? "Informe o preço de todas as faixas, no formato brasileiro (0,33)."
          : `Falta o preço de ${semPreco.length} faixa${semPreco.length > 1 ? "s" : ""} — as marcadas abaixo.`,
      );
      requestAnimationFrame(() => {
        const campo = document.getElementById(`${PREFIXO_DO_PRECO}${semPreco[0]!.id}`);
        (campo ?? alertaRef.current)?.focus();
      });
      return;
    }

    startTransition(async () => {
      const r = await salvarCustoAction({
        key: chave,
        validFrom,
        faixas,
        note: nota.trim() || undefined,
        /*
         * Mês que já tem regra: isto é CORREÇÃO, e a errada continua no banco
         * marcada. Sem o `corrigeId`, o índice único parcial recusaria — que é
         * exatamente o que impede duas ORIGINAIS para o mesmo mês.
         */
        corrigeId: aCorrigir?.id,
      });
      if (r.ok) {
        onOpenChange(false);
        router.refresh();
        return;
      }
      setErro(r.error);
      requestAnimationFrame(() => alertaRef.current?.focus());
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="secondary" size="md" className="h-11 sm:h-10">
          <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
          Definir
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{COMPANY_COST_LABEL[chave]}: a partir de quando</DialogTitle>
          {/*
            ⚠️ A DESCRIÇÃO ENSINA O MODELO ANTES DO ERRO ACONTECER. Sem ela, a
            pessoa espera que salvar mude o número em todo lugar — e descobre
            que não muda depois de ter decidido um repasse com o relatório
            antigo.
          */}
          {/*
            ⚠️ A FRASE MUDOU PORQUE ELA MENTIA A TRÊS LINHAS DE DISTÂNCIA.

            Ela dizia "isto não altera o que já passou" — e logo abaixo o alerta
            da D70 lista os meses já fechados que MUDAM de valor. Duas
            afirmações opostas no mesmo diálogo, e a de cima é a que a pessoa lê
            primeiro (B298).

            O que é verdade: meses fechados não mudam SOZINHOS. Mudá-los é
            possível, é um ato datado, e a tela diz quais antes de salvar. A
            diferença entre "não acontece" e "não acontece sem você saber" é o
            sprint inteiro.
          */}
          <DialogDescription>
            A regra vale <strong>a partir</strong> do mês escolhido. Se ela
            alcançar meses já fechados, a tela diz quais antes de você salvar —
            nada muda em silêncio.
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
            <Label htmlFor={mesId} required>
              Vale a partir de
            </Label>
            <Input
              id={mesId}
              type="month"
              required
              value={validFrom}
              onChange={(e) => setValidFrom(e.target.value)}
              aria-describedby={`${mesId}-ajuda`}
            />
            <p id={`${mesId}-ajuda`} className="text-caption text-muted">
              {aCorrigir
                ? "Já existe regra neste mês: salvar vai CORRIGI-LA."
                : "A regra passa a valer deste mês em diante."}
            </p>
          </div>

          {/*
            ⚠️ ESTE BLOCO É A METADE VISÍVEL DA D70.

            Ele existe porque o gate provou que escrever para trás reescrevia
            meses fechados em silêncio. Agora a tela DIZ o quê, antes de salvar
            — e diz separando os dois casos, porque eles não pedem a mesma
            atenção: preencher um mês vazio não muda relatório nenhum;
            substituir muda um número que alguém já leu.
          */}
          {/*
            ⚠️ B317 — UMA REGIÃO VIVA POLIDA, E NÃO TRÊS ALERTAS ASSERTIVOS.
            
            O `Alert` de `packages/ui` traz `role="alert"` = `aria-live`
            ASSERTIVO e atômico. Aqui havia até TRÊS deles no mesmo diálogo, e
            dois eram REFEITOS a cada tecla do campo de mês: quem usa leitor de
            tela era interrompido em rajada enquanto digitava, e o texto do campo
            que estava sendo editado ficava por baixo do anúncio.
            
            ⚠️ Mas tirar o `role` sozinho trocaria "gritar" por "não contar": a
            pessoa mudaria o mês e nada diria que apareceu consequência. Por isso
            o contêiner tem `aria-live="polite"` — ele espera a pausa da
            digitação e então lê o que MUDOU, uma vez.
            
            `role="alert"` fica reservado ao erro do formulário, acima, onde ele
            é exatamente o certo: aquilo é resposta a um envio e precisa
            interromper.
          */}
          <div aria-live="polite" className="flex flex-col gap-4 empty:hidden">
          {aCorrigir ? (
            /*
              ⚠️ B314 — O BLOCO QUE A D70 EXISTE PARA TORNAR IMPOSSÍVEL DE IGNORAR
              ERA DESENHADO COMO PARÁGRAFO.

              Sem `variant`, o `Alert` cai no `default` (`bg-surface-2`,
              `border-border`, texto na cor do corpo): medido contra o
              `DialogContent`, fundo **1,10:1** no claro. Ou seja, a caixa que
              avisa que um número já lido vai mudar tinha a mesma presença de um
              bloco informativo qualquer.

              A variante `warning` nasceu no B61 e é o consumidor certo. ⚠️ E ela
              resolve de quebra o ponto que o registro do B314 previa como
              reprovação: o ícone em `--warning` daria **2,94:1** sobre o fundo
              tingido (abaixo da 1.4.11); a variante usa `--warning-strong`, que
              é a mesma aritmética do B122.
            */
            <Alert variant="warning" role="note">
              <TriangleAlert aria-hidden />
              <AlertDescription>
                <strong>Isto é uma correção.</strong> A regra atual de{" "}
                {nomeDoMes(aCorrigir.validFrom)} continua registrada, marcada como
                corrigida — o engano não some, porque é ele que explica um
                relatório antigo.
              </AlertDescription>
            </Alert>
          ) : null}

          {substituindo.length > 0 ? (
            <Alert variant="warning" role="note">
              <TriangleAlert aria-hidden />
              <AlertDescription>
                <strong>
                  {fechados.length > 0
                    ? `${fechados.length} mês(es) já fechado(s) mudam de valor:`
                    : "O mês corrente muda de valor:"}
                </strong>{" "}
                {/*
                  ⚠️ O PARÊNTESE SÓ APARECE QUANDO EXISTE UM PREÇO A CITAR.
                  Regra de mais de uma faixa não tem "o preço do mês" — ele
                  dependeu do volume. Citar a primeira faixa afirmava um número
                  que só valia se o volume tivesse caído nela (B296), e a chave
                  modelada com faixas é justamente a da assinatura digital.
                */}
                {(fechados.length > 0 ? fechados : substituindo)
                  .map((m) =>
                    m.antesCents === null
                      ? nomeDoMes(m.periodo)
                      : `${nomeDoMes(m.periodo)} (era ${money(m.antesCents)})`,
                  )
                  .join(", ")}
                .
                {fechados.length > 0 && correnteSubstituido ? (
                  <>
                    {" "}
                    O mês corrente também muda — ele ainda está aberto, então
                    nenhum relatório fechado depende dele.
                  </>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}

          {preenchendo.length > 0 ? (
            <p className="text-caption text-muted">
              {preenchendo.length} mês(es) sem regra passam a ter uma:{" "}
              {preenchendo.map((m) => nomeDoMes(m.periodo)).join(", ")}. Nenhum
              relatório muda de valor — eles passam a ter um.
            </p>
          ) : null}

          {/*
            ⚠️ B311 — A AUSÊNCIA DO BLOCO QUERIA DIZER CINCO COISAS, E SÓ UMA ERA
            "nada muda".

            O B302 calou o bloco quando o mês não passa no
            `PeriodoDeVigenciaSchema` — o que consertou a mentira do campo
            parcial e criou um silêncio ambíguo: mês vazio, mês pela metade, mês
            inválido e mês sem consequência ficavam todos iguais.

            Mês por preencher é um ESTADO, não um vazio. A frase o distingue.
          */}
          {!mesValido ? (
            <p className="text-caption text-muted">
              Escolha um mês para ver o que muda.
            </p>
          ) : null}
          </div>

          <EditorDeFaixas
            linhas={linhas}
            onChange={setLinhas}
            porFaixa={porFaixa}
            unidade={COMPANY_COST_UNIDADE[chave]}
            disabled={isPending}
            errosDePreco={errosDePreco}
          />

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={notaId}>Por que mudou</Label>
            <Input
              id={notaId}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={280}
              placeholder="A Anthropic subiu o preço do modelo"
              aria-describedby={`${notaId}-ajuda`}
            />
            <p id={`${notaId}-ajuda`} className="text-caption text-muted">
              Opcional, mas é o que responde “por que o custo subiu 40%?” daqui a
              um ano — quando ninguém mais lembrar.
            </p>
          </div>

          <DialogFooter>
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
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
