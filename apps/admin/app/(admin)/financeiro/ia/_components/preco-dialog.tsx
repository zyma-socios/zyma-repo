"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Plus, TriangleAlert } from "lucide-react";
import { AI_PROVIDERS } from "@repo/contracts";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { buscarCotacaoAction, criarPrecoAction, type RespostaDaCotacao } from "@/lib/actions/ai";
import type { MotivoDoPtax } from "@/lib/ptax";

/**
 * Acrescentar um preço de modelo (feature 7.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ISTO NÃO É "EDITAR PREÇO". É "PASSAR A VALER A PARTIR DE".
 *
 * A palavra está no título, no botão e na ajuda do campo de data — mesma
 * disciplina do `CustoDialog`, e pela mesma razão: a tabela é versionada, e
 * salvar cria uma linha NOVA. Nada é sobrescrito.
 *
 * ⚠️ E aqui a versão é mais dura que a dos custos: não existe "corrigir". O
 * `AiCallUsage.costMicros` já foi carimbado com o preço vigente no instante de
 * cada chamada (D110), então nem uma correção reescreveria o passado — ela só
 * faria a tabela contar outra história sobre ele. O `zyma_admin` não tem
 * `UPDATE` nem `DELETE` nesta tabela; o banco recusa antes de a tela precisar.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A COTAÇÃO É BUSCADA AO ABRIR, E A BUSCA NUNCA BLOQUEIA O CADASTRO
 *
 * O `AC-7.1.5` é literal. Com o Banco Central fora do ar o formulário continua
 * inteiro: cai para o modo manual, DIZ de onde tirar o número e para qual data,
 * e mostra o último valor conhecido como referência. Timeout de 3s, nenhuma
 * retentativa automática — quem quiser tentar de novo clica.
 *
 * ⚠️ E a busca é disparada na ABERTURA, não na montagem: o diálogo monta junto
 * com a página e ficaria consultando o Banco Central toda vez que alguém abre
 * `/financeiro/ia` para olhar o gasto, que é a razão de a tela existir. Uma
 * consulta por INTENÇÃO de cadastrar, não por visita.
 */

/** O que o operador está digitando: dólar por Mtok, ou real por Mtok. */
type Moeda = "usd" | "brl";

/** Os quatro preços que uma linha carrega, como texto de formulário. */
interface Campos {
  entrada: string;
  saida: string;
  cacheEscrita: string;
  cacheLeitura: string;
}

const VAZIO: Campos = { entrada: "", saida: "", cacheEscrita: "", cacheLeitura: "" };

/**
 * Texto do formulário → número, ou `null` quando não dá para ler.
 *
 * ⚠️ Aceita vírgula E ponto. O teclado brasileiro produz vírgula; a tabela de
 * preços do fornecedor está em ponto, e copiar-colar dela é o caminho mais
 * provável. Recusar um dos dois faria o operador redigitar — e é redigitando
 * que o erro de dígito nasce.
 */
function numeroDeTexto(texto: string): number | null {
  const limpo = texto.trim().replace(/\s/g, "").replace(",", ".");
  if (limpo === "") return null;
  const n = Number(limpo);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Preço por Mtok (na moeda digitada) → micros de real por Mtok.
 *
 * ⚠️ `Math.round` e não `Math.trunc`: truncar joga fora até um micro por campo,
 * quatro por linha, e o erro é sempre para BAIXO — um viés sistemático que faz o
 * custo medido ficar de fato menor que a fatura, que é a direção em que ninguém
 * repara.
 */
function microsPorMTok(valor: number, moeda: Moeda, cotacao: number | null): number | null {
  if (moeda === "brl") return Math.round(valor * 1_000_000);
  if (cotacao === null || cotacao <= 0) return null;
  return Math.round(valor * cotacao * 1_000_000);
}

/** A frase de cada motivo de o Banco Central não ter respondido. */
const FRASE_DO_MOTIVO: Record<MotivoDoPtax, string> = {
  timeout: "O Banco Central não respondeu em 3 segundos.",
  indisponivel: "O Banco Central não está respondendo agora.",
  sem_publicacao: "O Banco Central não publicou cotação nos últimos dias úteis.",
};

export function PrecoDialog({
  /**
   * A última cotação que ESTA base já gravou — a referência do modo manual.
   *
   * ⚠️ É REFERÊNCIA, não default: ela não preenche o campo. Uma cotação de três
   * semanas atrás preenchida sozinha seria gravada por quem não reparou, e
   * viraria um preço errado com origem "digitada" e cara de conferido. Aparece
   * como texto, para a pessoa comparar e decidir.
   */
  ultimaCotacao,
}: {
  ultimaCotacao: { valor: number; dia: string } | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const [provider, setProvider] = useState<string>("anthropic");
  const [model, setModel] = useState("");
  const [moeda, setMoeda] = useState<Moeda>("usd");
  const [campos, setCampos] = useState<Campos>(VAZIO);
  const [vigencia, setVigencia] = useState(() => hoje());

  /** A cotação em uso: buscada, digitada, ou ainda nenhuma. */
  const [cotacao, setCotacao] = useState("");
  const [diaDaCotacao, setDiaDaCotacao] = useState("");
  const [origem, setOrigem] = useState<"ptax" | "manual">("manual");
  const [buscando, setBuscando] = useState(false);
  const [falhaDaBusca, setFalhaDaBusca] = useState<MotivoDoPtax | null>(null);

  const modelId = useId();
  const cotacaoId = useId();
  const vigenciaId = useId();
  const alertaRef = useRef<HTMLDivElement>(null);

  const cotacaoNum = numeroDeTexto(cotacao);

  /*
   * ⚠️ A BUSCA ROLA NUM EFEITO DISPARADO PELO `open`, e o `cancelado` não é
   * cerimônia: são 3 segundos em que a pessoa pode fechar o diálogo, e um
   * `setState` depois disso escreve num componente que ninguém está vendo — o
   * estado sobreviveria para a PRÓXIMA abertura, preenchendo a cotação de uma
   * busca que a pessoa cancelou.
   */
  useEffect(() => {
    if (!open) return;
    let cancelado = false;
    setBuscando(true);
    setFalhaDaBusca(null);
    void buscarCotacaoAction().then((r) => {
      if (cancelado) return;
      setBuscando(false);
      if (!r.ok) {
        setFalhaDaBusca("indisponivel");
        return;
      }
      aplicaCotacao(r.data);
    });
    return () => {
      cancelado = true;
    };
    /*
     * ⚠️ SÓ `open` NA LISTA, e o eslint concorda — `aplicaCotacao` não entra
     * nela porque só chama setters, que o React garante estáveis. Uma
     * dependência a mais aqui reexecutaria a busca a cada render do diálogo
     * aberto, e cada render viraria uma consulta ao Banco Central.
     */
  }, [open]);

  function aplicaCotacao(resposta: RespostaDaCotacao) {
    if (!resposta.encontrou) {
      setFalhaDaBusca(resposta.motivo);
      return;
    }
    setFalhaDaBusca(null);
    setCotacao(String(resposta.valor));
    setDiaDaCotacao(resposta.dia);
    setOrigem("ptax");
  }

  function tentarDeNovo() {
    setBuscando(true);
    setFalhaDaBusca(null);
    void buscarCotacaoAction().then((r) => {
      setBuscando(false);
      if (!r.ok) {
        setFalhaDaBusca("indisponivel");
        return;
      }
      aplicaCotacao(r.data);
    });
  }

  function onOpenChange(proximo: boolean) {
    setOpen(proximo);
    if (proximo) {
      // Nasce limpo: preço é linha nova, não edição de linha existente, e um
      // formulário pré-preenchido com o preço anterior convidaria a salvar sem
      // reler — que é como um preço velho ganha vigência nova.
      setErro(null);
      setModel("");
      setCampos(VAZIO);
      setVigencia(hoje());
      setCotacao("");
      setDiaDaCotacao("");
      setOrigem("manual");
    }
  }

  function onSubmit(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);

    const entrada = numeroDeTexto(campos.entrada);
    const saida = numeroDeTexto(campos.saida);
    if (entrada === null || saida === null) {
      setErro("Informe o preço de entrada e o de saída por milhão de tokens.");
      return;
    }
    if (moeda === "usd" && (cotacaoNum === null || cotacaoNum <= 0)) {
      setErro(
        "Informe a cotação do dólar — ou troque para preço em real, se o fornecedor cobrar em real.",
      );
      return;
    }

    const converte = (texto: string, padrao = 0): number | null => {
      const n = numeroDeTexto(texto);
      if (n === null) return microsPorMTok(padrao, moeda, cotacaoNum);
      return microsPorMTok(n, moeda, cotacaoNum);
    };

    const payload = {
      provider,
      model,
      inputMicrosPerMTok: microsPorMTok(entrada, moeda, cotacaoNum),
      outputMicrosPerMTok: microsPorMTok(saida, moeda, cotacaoNum),
      cacheWriteMicrosPerMTok: converte(campos.cacheEscrita),
      cacheReadMicrosPerMTok: converte(campos.cacheLeitura),
      effectiveFrom: vigencia,
      /*
       * ⚠️ A cotação só acompanha o preço quando ele FOI convertido de dólar.
       * Preço informado em real não tem cotação a guardar, e gravar a última
       * que passou pela tela criaria uma linha afirmando uma conversão que não
       * aconteceu — auditável e falsa, que é pior que não auditável.
       *
       * ⚠️ O DIA VAI COMO STRING, e o navegador NÃO constrói `Date` nenhum. A
       * primeira versão fazia `new Date(`${dia}T00:00:00Z`)` aqui e o
       * `check-fuso.mjs` da raiz reprovou: meia-noite UTC é 21h do dia ANTERIOR
       * em São Paulo, e a linha de preço passaria a afirmar uma cotação de
       * ontem. Quem converte é o servidor, com a régua do projeto (D77).
       */
      cotacao:
        moeda === "usd" && cotacaoNum !== null
          ? { valor: cotacaoNum, dia: diaDaCotacao || vigencia, origem }
          : null,
    };

    startTransition(async () => {
      const r = await criarPrecoAction(payload);
      if (!r.ok) {
        setErro(r.error);
        alertaRef.current?.focus();
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  const previa = previaEmReais(campos, moeda, cotacaoNum);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus aria-hidden className="size-4" strokeWidth={1.5} />
          Novo preço
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Preço passa a valer a partir de…</DialogTitle>
          <DialogDescription>
            Isto acrescenta uma linha nova. O que já valia continua na tabela — é ele que explica o
            custo dos meses fechados, e nada aqui reescreve o passado.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          {erro ? (
            <Alert
              variant="destructive"
              ref={alertaRef}
              tabIndex={-1}
              aria-live="assertive"
              className="scroll-mt-4"
            >
              <CircleAlert aria-hidden />
              <AlertDescription>{erro}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label>Provedor</Label>
              <Select value={provider} onValueChange={setProvider}>
                <SelectTrigger aria-label="Provedor">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {AI_PROVIDERS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor={modelId}>Modelo</Label>
              <Input
                id={modelId}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="claude-sonnet-4-5-20250929"
                autoComplete="off"
              />
              {/*
                ⚠️ O aviso do id EXATO não é preciosismo de nomenclatura: é ele
                que casa esta linha com `AiCallUsage.model`. Um nome "bonito"
                aqui faz a chamada não achar preço, e o custo dela vira zero —
                em silêncio, com os tokens medidos e a tela dizendo
                "indisponível" sem ninguém entender por quê.
              */}
              <p className="text-xs text-text-2">
                O id exato enviado ao provedor. É ele que casa com as chamadas já medidas.
              </p>
            </div>
          </div>

          <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-3">
            <legend className="px-1 text-small font-medium text-text-2">Como o preço é dado</legend>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-small">
                <input
                  type="radio"
                  name="moeda"
                  checked={moeda === "usd"}
                  onChange={() => setMoeda("usd")}
                  className="size-4"
                />
                Em dólar por milhão de tokens
              </label>
              <label className="flex items-center gap-2 text-small">
                <input
                  type="radio"
                  name="moeda"
                  checked={moeda === "brl"}
                  onChange={() => setMoeda("brl")}
                  className="size-4"
                />
                Em real por milhão de tokens
              </label>
            </div>

            {moeda === "usd" ? (
              <CotacaoDoFormulario
                id={cotacaoId}
                valor={cotacao}
                dia={diaDaCotacao}
                origem={origem}
                buscando={buscando}
                falha={falhaDaBusca}
                ultimaCotacao={ultimaCotacao}
                onValor={(v) => {
                  setCotacao(v);
                  // Digitou por cima: a origem deixa de ser "buscada", e a linha
                  // na tabela vai dizer isso. É a metade do B244 que importa.
                  setOrigem("manual");
                }}
                onDia={setDiaDaCotacao}
                onTentarDeNovo={tentarDeNovo}
              />
            ) : null}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <CampoDePreco
              rotulo="Entrada / Mtok"
              valor={campos.entrada}
              onChange={(v) => setCampos((c) => ({ ...c, entrada: v }))}
            />
            <CampoDePreco
              rotulo="Saída / Mtok"
              valor={campos.saida}
              onChange={(v) => setCampos((c) => ({ ...c, saida: v }))}
            />
            <CampoDePreco
              rotulo="Cache — escrita / Mtok"
              ajuda="Vazio = 0. Provedor sem cache não cobra por ele."
              valor={campos.cacheEscrita}
              onChange={(v) => setCampos((c) => ({ ...c, cacheEscrita: v }))}
            />
            <CampoDePreco
              rotulo="Cache — leitura / Mtok"
              ajuda="Vazio = 0."
              valor={campos.cacheLeitura}
              onChange={(v) => setCampos((c) => ({ ...c, cacheLeitura: v }))}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={vigenciaId}>Passa a valer em</Label>
            <Input
              id={vigenciaId}
              type="date"
              value={vigencia}
              onChange={(e) => setVigencia(e.target.value)}
              className="sm:w-56"
            />
            <p className="text-xs text-text-2">
              Chamadas anteriores a esta data continuam custando o preço que valia nelas.
            </p>
          </div>

          {previa ? (
            <p className="text-small text-text-2">
              Em real: <span className="tabular-nums text-text">{previa}</span>
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Gravando…" : "Acrescentar preço"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** O campo de um preço — texto livre com dica de formato, não `type="number"`. */
function CampoDePreco({
  rotulo,
  ajuda,
  valor,
  onChange,
}: {
  rotulo: string;
  ajuda?: string;
  valor: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      {/*
        ⚠️ `inputMode="decimal"` em vez de `type="number"`, e a razão é medida em
        outras telas deste painel: `type="number"` come o valor quando o
        separador não é o do locale do navegador, some com o conteúdo na roda do
        mouse e recusa colar "15.00" em teclado pt-BR. O que se quer aqui é o
        teclado numérico no celular — que é exatamente o que `inputMode` dá, sem
        nenhum dos três efeitos.
      */}
      <Input
        id={id}
        inputMode="decimal"
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder="0,00"
        autoComplete="off"
      />
      {ajuda ? <p className="text-xs text-text-2">{ajuda}</p> : null}
    </div>
  );
}

/**
 * A cotação: buscada, digitada, ou o caminho manual quando o BC não respondeu.
 *
 * ☠️ O ESTADO DE FALHA MOSTRA **ONDE** BUSCAR E **PARA QUAL DATA** (AC-7.1.5).
 * "Não foi possível buscar a cotação" sozinho deixa a pessoa parada: ela sabe
 * que precisa de um número e não sabe de qual dia nem de qual fonte, e qualquer
 * chute vira um preço gravado com cara de conferido.
 */
function CotacaoDoFormulario({
  id,
  valor,
  dia,
  origem,
  buscando,
  falha,
  ultimaCotacao,
  onValor,
  onDia,
  onTentarDeNovo,
}: {
  id: string;
  valor: string;
  dia: string;
  origem: "ptax" | "manual";
  buscando: boolean;
  falha: MotivoDoPtax | null;
  ultimaCotacao: { valor: number; dia: string } | null;
  onValor: (v: string) => void;
  onDia: (v: string) => void;
  onTentarDeNovo: () => void;
}) {
  const diaId = useId();

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={id}>Cotação do dólar (R$)</Label>
          <Input
            id={id}
            inputMode="decimal"
            value={valor}
            onChange={(e) => onValor(e.target.value)}
            placeholder={buscando ? "buscando no Banco Central…" : "5,1625"}
            aria-busy={buscando}
            autoComplete="off"
          />
          <p className="text-xs text-text-2">
            {buscando
              ? "Buscando no Banco Central…"
              : origem === "ptax"
                ? "Buscada no Banco Central. Digitar por cima marca a linha como digitada."
                : "Digitada. A tabela vai registrar isso."}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={diaId}>De que dia é a cotação</Label>
          <Input
            id={diaId}
            type="date"
            value={dia}
            onChange={(e) => onDia(e.target.value)}
          />
          {/*
            ⚠️ O DIA É CAMPO, NÃO TEXTO FIXO — e ele quase nunca é hoje. O PTAX só
            sai em dia útil: numa segunda-feira a cotação mais recente é de
            sexta. Fixar "hoje" faria a tabela afirmar uma data que a fonte não
            afirma, que é a mesma omissão que o `CompanyCashBalance` resolveu
            mostrando a data da observação ao lado do saldo.
          */}
          <p className="text-xs text-text-2">O PTAX só sai em dia útil.</p>
        </div>
      </div>

      {falha ? (
        <Alert variant="warning" role="note">
          <TriangleAlert aria-hidden />
          <AlertDescription>
            <span className="block">
              {FRASE_DO_MOTIVO[falha]} Digite a cotação à mão — o cadastro continua liberado.
            </span>
            <span className="mt-1 block">
              O número é o <strong className="font-medium">dólar comercial de venda</strong>, em{" "}
              bcb.gov.br → Câmbio → Cotações e boletins, do último dia útil.
            </span>
            {ultimaCotacao ? (
              <span className="mt-1 block">
                A última que esta base gravou foi{" "}
                <span className="tabular-nums">
                  R$ {ultimaCotacao.valor.toLocaleString("pt-BR", { minimumFractionDigits: 4 })}
                </span>{" "}
                , de {ultimaCotacao.dia} — referência, não valor a copiar.
              </span>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-2"
              onClick={onTentarDeNovo}
              disabled={buscando}
            >
              Tentar buscar de novo
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

/** "R$ 15,00 entrada · R$ 75,00 saída" — a conferência antes de gravar. */
function previaEmReais(campos: Campos, moeda: Moeda, cotacao: number | null): string | null {
  const entrada = numeroDeTexto(campos.entrada);
  const saida = numeroDeTexto(campos.saida);
  if (entrada === null || saida === null) return null;
  const e = microsPorMTok(entrada, moeda, cotacao);
  const s = microsPorMTok(saida, moeda, cotacao);
  if (e === null || s === null) return null;
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  return `${brl.format(e / 1_000_000)} entrada · ${brl.format(s / 1_000_000)} saída, por milhão de tokens`;
}

/** Hoje em AAAA-MM-DD no fuso do negócio — o padrão de "passa a valer em". */
function hoje(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
