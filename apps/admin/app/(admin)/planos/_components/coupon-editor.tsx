"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Plus } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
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
import {
  COUPON_AMOUNT_OFF_MAX_CENTS,
  COUPON_CODE_MAX,
  COUPON_CODE_MIN,
  COUPON_CODE_RE,
  COUPON_DURATION_LABEL,
  COUPON_DURATION_MONTHS_MAX,
  COUPON_TETO_SEM_TRAVA_MSG,
  fimDoDiaNoFusoDoNegocio,
  resumoDoCupom,
  type CouponDiscountView,
  type CouponDuration,
  type CouponDurationView,
  type StripeKeyMode,
} from "@repo/contracts";
import { createCoupon } from "@/lib/actions/coupons";
import type { AdminActionErrorCode } from "@/lib/actions/clients";
import {
  COUPON_ERROR_TITLE,
  formatarCentavosDoCupom,
  formatarDataDoCupom,
  reenvioSeguroDepoisDe,
} from "./coupons-format";
import { CouponModeBadge } from "./coupon-mode-badge";

/**
 * Criar cupom — o diálogo em DUAS ETAPAS que D51 exige.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE DUAS ETAPAS
 *
 * D51 tirou a rede de segurança: não há tabela local de cupom, não há transação,
 * não há constraint. O que sai daqui chega ao Stripe e FICA — e é um desconto
 * aplicável numa cobrança real. As mitigações compensatórias registradas na
 * decisão são três; esta tela implementa duas delas (a terceira é a
 * reconciliação de órfãos, em `coupons-section.tsx`).
 *
 *   Etapa 1 — o FORMULÁRIO. Espelha a validação do Zod para dar erro imediato,
 *   sem ida à rede. Espelhar não é substituir: `CreateCouponSchema` continua
 *   sendo a autoridade e roda de novo no servidor. O espelho existe porque a
 *   alternativa — deixar o Stripe recusar — devolveria mensagem em inglês com
 *   vocabulário de API, e gastaria uma ida à rede no meio de uma escrita que
 *   cobra dinheiro (ver o cabeçalho de `@repo/contracts/coupon`).
 *
 *   Uma das três regras do `superRefine` não é espelhada como ERRO, e sim como
 *   ESTADO: a que exige teto quando o cupom é aberto (D60). Escolher "para
 *   qualquer cliente" torna "Limite de usos" obrigatório na hora — asterisco,
 *   `aria-required` e o motivo escrito abaixo do campo, vindo de
 *   `COUPON_TETO_SEM_TRAVA_MSG`. Guardar isso para o submit seria transformar uma
 *   regra que a pessoa precisa ENTENDER (ela tem duas saídas, e uma delas muda
 *   quem pode resgatar) num tapa na mão depois do fato.
 *
 *   Etapa 2 — a CONFIRMAÇÃO, em português. "repeating, 3, 50" não é conferível
 *   por um humano; "50% de desconto por 3 meses, até 100 usos, válido até
 *   31/12/2026" é. A frase vem de `resumoDoCupom()`, do contrato, e é a MESMA
 *   que a tabela e a confirmação de desativação usam — duas implementações
 *   divergiriam, e a que diverge é sempre a que cobra.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ O CARIMBO `criadoEm` — a parte que quebra em silêncio se for feita errado
 *
 * `criadoEm` é ISO 8601 carimbado NO NAVEGADOR, uma única vez, ao ENTRAR na
 * etapa 2. Ele entra no sha256 que vira a `idempotencyKey` da criação
 * (`buildCouponIdempotencyKey`), e o cliente do Stripe roda com
 * `maxNetworkRetries: 0` — ou seja, a estabilidade da chave é a única coisa que
 * torna um retry seguro.
 *
 * Daí o desenho: ao confirmar a etapa 2, o payload INTEIRO (carimbo incluído) é
 * congelado em `pedido` e é ele que vai para a action. Um retry depois de um 502
 * reenvia `pedido` byte a byte — mesmo corpo, mesma chave, mesmo cupom. Se em
 * vez disso remontássemos o payload a cada tentativa, o relógio teria andado, o
 * corpo mudaria, e o Stripe responderia `idempotency_error` ("mesma chave,
 * parâmetros diferentes") — ou, pior, a chave mudaria junto e nasceria um
 * SEGUNDO desconto ativo.
 *
 * Voltar para a etapa 1 DESCARTA o pedido congelado: editar é uma confirmação
 * nova, e confirmação nova = carimbo novo = cupom novo. É a distinção que a
 * pessoa espera.
 *
 * Fechar o diálogo na etapa 2 NÃO cria nada: a única chamada a `createCoupon`
 * está no clique do botão de confirmar. Não há efeito no fechamento, nem
 * `useEffect` que dispare ao montar a etapa.
 */

type TipoDesconto = "percentual" | "valor";

/** O payload congelado da etapa 2 — o que vai para a action, idêntico em todo retry. */
type PedidoDeCupom = {
  code: string;
  percentOff: number | null;
  amountOffCents: number | null;
  duration: CouponDuration;
  durationInMonths: number | null;
  maxRedemptions: number | null;
  redeemBy: string | null;
  primeiraCompraApenas: boolean;
  criadoEm: string;
};

const TIPO_LABEL: Record<TipoDesconto, string> = {
  percentual: "Percentual (%)",
  valor: "Valor fixo (R$)",
};

const DURACOES: CouponDuration[] = ["once", "repeating", "forever"];

/** O que cada duração significa em dinheiro, dito antes de a pessoa escolher. */
const DURACAO_AJUDA: Record<CouponDuration, string> = {
  once: "O desconto vale só na primeira cobrança.",
  repeating: "O desconto se repete pelo número de meses que você indicar.",
  forever: "O desconto vale em TODAS as cobranças, enquanto a assinatura existir.",
};

/**
 * Fim do dia no fuso da empresa.
 *
 * `<input type="date">` devolve "2026-12-31" sem hora e sem fuso; o schema exige
 * ISO 8601 COM offset. Interpretar essa string como UTC (o que `new Date("...")`
 * faz) encurtaria o cupom em três horas — ele venceria às 21h do dia 30 em São
 * Paulo.
 *
 * E o prazo fecha às 23:59:59 do dia escolhido, não às 00:00: "válido até
 * 31/12" significa o dia 31 inteiro para qualquer pessoa que não escreva
 * software.
 *
 * ⚠️ ATÉ 17/08/2026 O OFFSET ESTAVA ESCRITO DENTRO DA STRING (`-03:00`), com o
 * comentário prometendo: *"se voltar [o horário de verão], este é o ponto único
 * a mudar"*. A promessa não se sustentava — o mesmo offset estava escrito à mão
 * em `saoPauloMonthStartUtc`, e "ponto único" que existe em dois lugares é o
 * ponto que fica para trás. A D77 tirou os dois: quem converte fuso agora
 * importa de `@repo/contracts`, e o banco de fusos do runtime responde.
 */
function fimDoDiaEmSaoPaulo(yyyyMmDd: string): string | null {
  try {
    return fimDoDiaNoFusoDoNegocio(yyyyMmDd).toISOString();
  } catch {
    // A função lança em data fora do calendário; aqui o contrato é `null`,
    // porque quem chama trata "não deu para ler" mostrando erro no campo.
    return null;
  }
}

/** Inteiro estrito a partir de texto de campo: "3.5", "3px" e "" são recusados. */
function inteiroDe(texto: string): number | null {
  const limpo = texto.trim();
  if (limpo === "") return null;
  const n = Number(limpo);
  return Number.isInteger(n) ? n : null;
}

/**
 * Reais digitados → centavos. Aceita "49,90" e "49.90".
 *
 * `Math.round` sobre a multiplicação, e não `parseInt` do texto: `49.90 * 100`
 * dá 4989.999... em ponto flutuante, e truncar cobraria um centavo a menos para
 * sempre.
 */
function centavosDe(texto: string): number | null {
  const limpo = texto.trim().replace(/\./g, "").replace(",", ".");
  if (limpo === "") return null;
  const n = Number(limpo);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

export function CouponEditor({ modo }: { modo: StripeKeyMode }) {
  const router = useRouter();
  const codigoId = useId();
  const tipoId = useId();
  const percentualId = useId();
  const valorId = useId();
  const duracaoId = useId();
  const mesesId = useId();
  const usosId = useId();
  const primeiraId = useId();
  const validadeId = useId();

  /**
   * Os dois rádios precisam de id PRÓPRIO (o grupo não é focável).
   *
   * `primeiraId` nomeia o grupo e ancora ajuda e erro; o foco de uma tentativa
   * recusada vai para o PRIMEIRO rádio, que é o que o leitor de tela consegue
   * anunciar junto do `aria-describedby` do grupo.
   *
   * ⚠️ O "Sim/Não" dos NOMES é o valor de `primeiraCompraApenas`; o "Sim/Não" dos
   * RÓTULOS responde outra pergunta ("Quem já assinou pode usar?"). Por isso
   * `primeiraSimId` (a trava ligada) é o rótulo que começa com "Não", e é
   * `primeiraNaoId` que renderiza primeiro. Quem for mexer na ordem dos rádios
   * precisa mexer junto no `idsEmOrdem`, que aponta para o primeiro RENDERIZADO.
   */
  const primeiraSimId = `${primeiraId}-so-novos`;
  const primeiraNaoId = `${primeiraId}-qualquer`;

  const [open, setOpen] = useState(false);
  const [etapa, setEtapa] = useState<1 | 2>(1);
  const [isPending, startTransition] = useTransition();

  const [codigo, setCodigo] = useState("");
  const [tipo, setTipo] = useState<TipoDesconto>("percentual");
  const [percentual, setPercentual] = useState("");
  const [valor, setValor] = useState("");
  const [duracao, setDuracao] = useState<CouponDuration>("once");
  const [meses, setMeses] = useState("");
  const [usos, setUsos] = useState("");
  /**
   * A trava do B42 — `null` é "ninguém escolheu ainda", e é ESTADO VÁLIDO.
   *
   * `boolean | null` e não `boolean`: `CreateCouponSchema` tirou o `.default`
   * de propósito (ver o docblock do campo no contrato), porque um default faria
   * o silêncio de quem não pensou no assunto virar "cupom aberto para todo
   * mundo" numa restrição que o Stripe não deixa mudar depois. A tela espelha
   * essa decisão do único jeito honesto: sem valor inicial, e a etapa 2 fica
   * inalcançável enquanto a pergunta não for respondida.
   */
  const [primeiraCompra, setPrimeiraCompra] = useState<boolean | null>(null);
  const [validade, setValidade] = useState("");

  const [erros, setErros] = useState<Record<string, string>>({});
  const [erroServidor, setErroServidor] = useState<{
    code: AdminActionErrorCode;
    mensagem: string;
  } | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);

  /** O payload CONGELADO da etapa 2. `null` na etapa 1 — ver o docblock. */
  const [pedido, setPedido] = useState<PedidoDeCupom | null>(null);

  /**
   * Foco entre as etapas — explícito nas DUAS direções, e não por sorte.
   *
   * Trocar de etapa DESMONTA o elemento focado ("Revisar antes de criar" some
   * junto com o `<form>`; "Voltar e editar" some junto com o resumo). Sem nada
   * aqui, o foco cai no `<body>` e só volta porque o `FocusScope` do Radix
   * observa mutações e refoca o CONTAINER do diálogo: o comportamento certo, mas
   * por acidente — nada neste arquivo pede por ele, e um upgrade do Radix o
   * levaria embora sem quebrar teste nenhum.
   *
   * Ida (1 → 2): o foco vai para o resumo, então o anúncio é o CONTEÚDO que a
   * etapa existe para fazer ler ("LANCAMENTO20, 20% de desconto na primeira
   * cobrança, para qualquer cliente").
   *
   * Volta (2 → 1): o foco vai para o PRIMEIRO campo do formulário ("Código").
   * Não existe "o campo que a pessoa foi editar" para acertar — "Voltar e
   * editar" é um botão só, e nada na etapa 2 diz qual campo motivou a volta.
   * Uma versão anterior deste comentário prometia esse acerto e a medição
   * mostrou o foco caindo no container do diálogo, que é justamente o "por
   * acidente" descrito acima. Começar pelo topo do formulário é o que dá para
   * cumprir de verdade, e é o começo natural de uma revisão.
   *
   * O contador (e não um booleano) é o que faz o efeito rodar de novo quando a
   * pessoa vai e volta mais de uma vez.
   */
  const resumoRef = useRef<HTMLDivElement>(null);
  const erroServidorRef = useRef<HTMLDivElement>(null);
  const [voltas, setVoltas] = useState(0);

  useEffect(() => {
    if (open && etapa === 2) resumoRef.current?.focus();
  }, [etapa, open]);

  useEffect(() => {
    // `voltas === 0` é a ABERTURA do diálogo, e ali o foco inicial é do Radix —
    // roubá-lo daqui brigaria com o `FocusScope` no mesmo commit.
    if (open && etapa === 1 && voltas > 0) document.getElementById(codigoId)?.focus();
  }, [codigoId, etapa, open, voltas]);

  /**
   * Quando repetir NÃO é seguro, o foco vai para a explicação.
   *
   * O botão que estava focado ("Criar cupom") é substituído por "Fechar e
   * conferir a lista" na MESMA posição — o React reaproveita o nó, então o foco
   * fica onde estava e o botão troca de significado em silêncio. Um Enter
   * reflexo depois do erro faria a coisa oposta da esperada (WCAG 3.2.2). Levar
   * o foco ao alerta resolve as duas metades: tira o dedo do gatilho trocado e
   * lê o texto que explica por que ele sumiu.
   */
  const focoNoErro =
    erroServidor !== null && !reenvioSeguroDepoisDe(erroServidor.code);
  useEffect(() => {
    if (focoNoErro) erroServidorRef.current?.focus();
  }, [focoNoErro]);

  /**
   * Campo que deve receber o foco depois de uma tentativa recusada.
   *
   * Passa por estado (e não por um `focus()` no handler) porque o `setErros`
   * ainda não pintou o `aria-invalid` nem criou o `<p id="...-erro">` no
   * instante do clique: focar antes do commit faria o leitor de tela anunciar o
   * campo SEM a mensagem — que é metade do problema que este foco existe para
   * resolver. O contador força o efeito a rodar de novo quando a pessoa insiste
   * no mesmo campo.
   */
  const [focoNoCampo, setFocoNoCampo] = useState<{ id: string; n: number } | null>(null);
  useEffect(() => {
    if (focoNoCampo) document.getElementById(focoNoCampo.id)?.focus();
  }, [focoNoCampo]);

  /** Ordem VISUAL dos campos — é a ordem em que a pessoa procura o erro. */
  const idsEmOrdem: Array<[chave: string, id: string]> = [
    ["codigo", codigoId],
    ["percentual", percentualId],
    ["valor", valorId],
    ["meses", mesesId],
    // ⚠️ `primeiraNaoId` porque ele é o rádio que RENDERIZA PRIMEIRO ("Sim —
    // para qualquer cliente"), e não porque seja a resposta preferida — não há
    // resposta preferida. Com nenhuma opção marcada, o primeiro rádio é o ponto
    // de entrada do grupo (é onde o Tab cai), e é dele que o leitor de tela lê o
    // rótulo do grupo e o `aria-describedby` com a mensagem. Apontar para o
    // segundo faria a leitura da pergunta começar pelo meio.
    ["primeiraCompra", primeiraNaoId],
    // "Limite de usos" desceu para DEPOIS dos rádios quando ele virou
    // condicionalmente obrigatório — ver o comentário no `<fieldset>`. Esta lista
    // é a ordem VISUAL, então ela desce junto: um foco de erro que pulasse para
    // cima mandaria a pessoa procurar o problema no sentido contrário da leitura.
    ["usos", usosId],
    ["validade", validadeId],
  ];

  function limpar() {
    setEtapa(1);
    setCodigo("");
    setTipo("percentual");
    setPercentual("");
    setValor("");
    setDuracao("once");
    setMeses("");
    setUsos("");
    // Volta para "não escolhido", nunca para `false`: reabrir o diálogo não é
    // uma resposta. Ver o docblock do estado.
    setPrimeiraCompra(null);
    setValidade("");
    setErros({});
    setErroServidor(null);
    setPedido(null);
    setFocoNoCampo(null);
    setVoltas(0);
  }

  function onOpenChange(next: boolean) {
    // Abrir SEMPRE do zero. Reaproveitar o estado do diálogo anterior traria de
    // volta um carimbo velho — e um carimbo velho é uma chave de idempotência
    // que o Stripe já esqueceu (a janela é de 24h, `COUPON_CARIMBO_JANELA_MS`).
    if (next) {
      limpar();
      // A confirmação da criação ANTERIOR também sai: ela fala de um cupom que
      // não é mais o assunto, e um `role="alert"` obsoleto na tela é pior que
      // nenhum. Sem isto ela ficava até um reload.
      setSucesso(null);
    }
    setOpen(next);
  }

  /**
   * O ESPELHO do Zod. Devolve o payload SEM carimbo quando tudo passa.
   *
   * As duas exclusões mútuas de `CreateCouponSchema` aparecem aqui de formas
   * diferentes, de propósito:
   *
   *   - percentual XOR valor vira ESTRUTURA: o seletor de tipo mostra um campo
   *     só, então "os dois preenchidos" e "nenhum preenchido" não têm como
   *     acontecer pela tela. É a validação que se elimina em vez de se checar.
   *   - duração × meses continua sendo checagem, porque o campo de meses é
   *     condicional e o valor pode ficar preenchido ao trocar a duração — por
   *     isso ele é ZERADO na troca (`onDuracaoChange`), e a checagem aqui é a
   *     segunda trava.
   */
  function validar(): {
    dados: Omit<PedidoDeCupom, "criadoEm"> | null;
    erros: Record<string, string>;
  } {
    const proximos: Record<string, string> = {};

    const code = codigo.trim().toUpperCase();
    if (code.length < COUPON_CODE_MIN) {
      proximos.codigo = `O código precisa de pelo menos ${COUPON_CODE_MIN} caracteres.`;
    } else if (code.length > COUPON_CODE_MAX) {
      proximos.codigo = `O código pode ter até ${COUPON_CODE_MAX} caracteres.`;
    } else if (!COUPON_CODE_RE.test(code)) {
      proximos.codigo = "O código aceita apenas letras de A a Z e números de 0 a 9.";
    }

    let percentOff: number | null = null;
    let amountOffCents: number | null = null;
    if (tipo === "percentual") {
      percentOff = inteiroDe(percentual);
      if (percentOff === null) {
        proximos.percentual = "Informe o percentual em número inteiro.";
      } else if (percentOff < 1) {
        proximos.percentual = "O percentual precisa ser de pelo menos 1%.";
      } else if (percentOff > 100) {
        proximos.percentual = "O percentual não pode passar de 100%.";
      }
    } else {
      amountOffCents = centavosDe(valor);
      if (amountOffCents === null) {
        proximos.valor = "Informe o valor do desconto.";
      } else if (amountOffCents < 1) {
        proximos.valor = "O valor do desconto precisa ser maior que zero.";
      } else if (amountOffCents > COUPON_AMOUNT_OFF_MAX_CENTS) {
        proximos.valor = `O valor do desconto não pode passar de ${formatarCentavosDoCupom(COUPON_AMOUNT_OFF_MAX_CENTS)}.`;
      }
    }

    let durationInMonths: number | null = null;
    if (duracao === "repeating") {
      durationInMonths = inteiroDe(meses);
      if (durationInMonths === null) {
        proximos.meses = "Diga por quantos meses o desconto vale.";
      } else if (durationInMonths < 1) {
        proximos.meses = "A quantidade de meses precisa ser de pelo menos 1.";
      } else if (durationInMonths > COUPON_DURATION_MONTHS_MAX) {
        proximos.meses = `A quantidade de meses não pode passar de ${COUPON_DURATION_MONTHS_MAX}.`;
      }
    }

    let maxRedemptions: number | null = null;
    if (usos.trim() !== "") {
      maxRedemptions = inteiroDe(usos);
      if (maxRedemptions === null) {
        proximos.usos = "O limite de usos precisa ser um número inteiro.";
      } else if (maxRedemptions < 1) {
        proximos.usos = "O limite de usos precisa ser de pelo menos 1.";
      }
    } else if (primeiraCompra === false) {
      /*
       * Espelho da regra 3 do `superRefine` (D60): cupom ABERTO exige teto.
       *
       * A mensagem CURTA é de propósito. O POR QUÊ — as duas frases de
       * `COUPON_TETO_SEM_TRAVA_MSG` — já está na tela desde o instante em que a
       * pessoa escolheu "para qualquer cliente", como ajuda deste campo; repeti-lo
       * aqui imprimiria o mesmo parágrafo duas vezes, um embaixo do outro. O erro
       * diz o que FAZER, a ajuda logo abaixo continua dizendo por quê e oferece a
       * outra saída (restringir o cupom). O leitor de tela ouve os dois, nessa
       * ordem, pelo `aria-describedby`.
       *
       * ⚠️ `primeiraCompra === false`, e não `!primeiraCompra`: com `null`
       * (ninguém respondeu) a regra ainda não existe, e o erro do grupo de rádios
       * é que precisa aparecer sozinho — marcar dois campos de vermelho por uma
       * pergunta não respondida faria a pessoa procurar dois problemas onde há um.
       */
      proximos.usos = "Informe o limite de usos.";
    }

    /*
     * A ÚNICA validação desta tela que não é espelho de faixa: é espelho de uma
     * AUSÊNCIA. `primeiraCompraApenas` é `z.boolean()` sem `.default` no
     * contrato, então um payload sem o campo é 400 — e a tela precisa fazer a
     * pergunta antes, porque descobrir isso pela rede seria descobrir tarde numa
     * escrita que cobra dinheiro.
     *
     * `null` é o estado de quem não respondeu, e é justamente o que não pode
     * virar `false` em silêncio: a trava é imutável depois de criada.
     */
    if (primeiraCompra === null) {
      proximos.primeiraCompra =
        "Escolha quem pode resgatar. Não há opção padrão: a trava é permanente.";
    }

    let redeemBy: string | null = null;
    if (validade.trim() !== "") {
      redeemBy = fimDoDiaEmSaoPaulo(validade);
      if (redeemBy === null) {
        proximos.validade = "Data inválida.";
      } else if (new Date(redeemBy).getTime() < Date.now()) {
        // Espelho do 422 da action (`redeemByNoPassado`), não do 400: o formato
        // está certo e o VALOR é que não serve. Avisar aqui evita uma ida à rede
        // para descobrir o óbvio.
        proximos.validade =
          "A data de validade já passou. Escolha uma data futura ou deixe sem prazo.";
      }
    }

    setErros(proximos);
    if (Object.keys(proximos).length > 0) return { dados: null, erros: proximos };

    return {
      dados: {
        code,
        percentOff,
        amountOffCents,
        duration: duracao,
        durationInMonths,
        maxRedemptions,
        redeemBy,
        // O `null` já foi barrado acima; o `?? false` existe só para o
        // estreitamento de tipo, e nunca é o valor que sai daqui.
        primeiraCompraApenas: primeiraCompra ?? false,
      },
      erros: proximos,
    };
  }

  /**
   * Etapa 1 → 2. É AQUI que o carimbo nasce, e uma vez só.
   *
   * A partir daqui o payload não muda mais: a etapa 2 não tem campo editável, e
   * o retry reenvia este mesmo objeto. Ver o docblock do arquivo.
   */
  function irParaConfirmacao(event: React.FormEvent) {
    event.preventDefault();
    setErroServidor(null);
    const { dados, erros: recusados } = validar();
    if (!dados) {
      /*
       * O `<form>` é `noValidate`, então não há bolha nativa: sem isto, clicar
       * em "Revisar" com o código vazio pinta os campos, marca `aria-invalid` —
       * e não diz NADA a quem usa leitor de tela, porque o foco continua no
       * botão e `aria-invalid`/`aria-describedby` só são lidos ao focar o campo.
       * A tela simplesmente não responderia (WCAG 3.3.1 / 4.1.3).
       *
       * O foco vai para o PRIMEIRO campo inválido na ordem VISUAL — e é ele que
       * anuncia rótulo, "inválido" e a mensagem do `aria-describedby`, os três
       * de uma vez.
       */
      const alvo = idsEmOrdem.find(([chave]) => recusados[chave]);
      if (alvo) setFocoNoCampo({ id: alvo[1], n: Date.now() });
      return;
    }

    setPedido({ ...dados, criadoEm: new Date().toISOString() });
    setEtapa(2);
  }

  /** Etapa 2 → 1. Editar é confirmação NOVA: o carimbo velho é descartado. */
  function voltarParaOFormulario() {
    setPedido(null);
    setErroServidor(null);
    setEtapa(1);
    setVoltas((n) => n + 1);
  }

  function confirmar() {
    if (!pedido) return;
    setErroServidor(null);

    startTransition(async () => {
      // `pedido` inteiro, sem remontar nada — inclusive `criadoEm`.
      const resultado = await createCoupon(pedido);

      if (resultado.ok) {
        setOpen(false);
        setSucesso(
          `Cupom ${resultado.data.promotionCode} criado: ${resumoDoCupom(
            previaDoPedido(pedido),
            formatarDataDoCupom,
          )}`,
        );
        router.refresh();
        return;
      }

      setErroServidor({ code: resultado.code, mensagem: resultado.error });
    });
  }

  const podeRepetir = erroServidor === null || reenvioSeguroDepoisDe(erroServidor.code);

  /**
   * O teto deixa de ser opcional no instante em que o cupom vira ABERTO.
   *
   * É a regra 3 do `superRefine` (D60) dita pela INTERFACE, antes do submit: a
   * combinação `primeiraCompraApenas: false` + `maxRedemptions: null` é 400 na
   * borda, e descobrir isso pela rede seria descobrir tarde — numa escrita que
   * cobra dinheiro e cujo teto, como a trava, o Stripe só aceita na criação.
   *
   * `=== false` e não `!primeiraCompra`: `null` é "ninguém respondeu ainda", e
   * ali a regra ainda não vale. Marcar o campo como obrigatório antes da resposta
   * exigiria um teto de quem talvez vá restringir o cupom no próximo clique.
   */
  const tetoObrigatorio = primeiraCompra === false;

  /**
   * Responder "quem pode resgatar" — e limpar os DOIS erros que a resposta apaga.
   *
   * Restringir o cupom é a segunda saída que `COUPON_TETO_SEM_TRAVA_MSG` oferece,
   * e é a que a mensagem coloca por último de propósito: costuma ser o que a
   * pessoa realmente queria. Se escolhê-la deixasse o teto vermelho na tela, a
   * interface estaria cobrando um campo que a própria regra acabou de dispensar —
   * a porta ficaria visível no texto e fechada no comportamento.
   *
   * O erro do teto só sai quando o campo está VAZIO: um "0" digitado continua
   * inválido por faixa, e apagar esse vermelho esconderia um problema que a
   * escolha do rádio não resolveu.
   */
  function responder(valor: boolean) {
    setPrimeiraCompra(valor);
    setErros((e) => ({
      ...e,
      primeiraCompra: "",
      // `?? ""` por causa do `noUncheckedIndexedAccess`: um `Record` indexado
      // devolve `string | undefined`, e o estado é de strings.
      usos: valor && usos.trim() === "" ? "" : (e.usos ?? ""),
    }));
  }

  return (
    <div className="flex w-full flex-col items-start gap-3 sm:w-auto">
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger asChild>
          {/* `h-11` no celular: `size="md"` sozinho dá 40px, e este é o ponto de
              entrada da operação mais cara do painel — o alvo mais apertado da
              seção não pode ser justamente ele (DS §4.1). Mesma receita já usada
              nos botões de confirmar deste arquivo e no gatilho de desativar. */}
          <Button type="button" size="md" className="h-11 w-full sm:h-10 sm:w-auto">
            <Plus aria-hidden className="size-4" strokeWidth={2} />
            Novo cupom
          </Button>
        </DialogTrigger>

        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {etapa === 1 ? "Novo cupom" : "Confirme o cupom"}
            </DialogTitle>
            {/*
              O MODO entra na descrição, e não só no selo abaixo.

              O `DialogDescription` é o que o Radix liga ao diálogo por
              `aria-describedby` — ou seja, é a frase que o leitor de tela lê na
              ABERTURA, uma vez, sem depender de região viva. Sem ela, o selo
              visual avisaria quem enxerga e ninguém mais, no exato momento da
              decisão que custa dinheiro.
            */}
            <DialogDescription>
              Etapa {etapa} de 2 ·{" "}
              {modo === "live"
                ? "MODO REAL: este cupom desconta dinheiro de verdade. "
                : "Modo de teste: nenhuma cobrança real é afetada. "}
              {etapa === 1
                ? "Preencha o desconto e as regras."
                : "Leia o que este cupom vai fazer antes de criar."}
            </DialogDescription>
          </DialogHeader>

          {/*
            O selo VISUAL aparece dentro do diálogo também, e não só no cabeçalho
            da seção: o diálogo é modal e cobre a página, então no instante da
            decisão o selo do cabeçalho não está na tela. Repetir aqui é o que faz
            "impossível de não ver" valer no momento que importa.
          */}
          <CouponModeBadge modo={modo} />

          {etapa === 1 ? (
            <form onSubmit={irParaConfirmacao} noValidate className="flex flex-col gap-4">
              <Campo
                id={codigoId}
                rotulo="Código"
                obrigatorio
                erro={erros.codigo}
                ajuda="Só letras de A a Z e números. É o que o cliente digita no checkout — vira maiúsculas sozinho."
              >
                <Input
                  id={codigoId}
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                  placeholder="Ex.: LANCAMENTO20"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={COUPON_CODE_MAX}
                  className="font-mono uppercase"
                  aria-required
                  aria-invalid={erros.codigo ? true : undefined}
                  aria-describedby={descrever(codigoId, erros.codigo)}
                />
              </Campo>

              <div className="flex flex-col gap-1.5">
                {/* `htmlFor` ALÉM do `aria-labelledby`: o nome acessível já vinha
                    do `aria-labelledby` (que vence na precedência), mas sem o
                    `htmlFor` o rótulo era só texto — clicar nele não fazia nada,
                    e o alvo de 44px que a palavra "Tipo de desconto" parece
                    oferecer não existia. O `<button>` do gatilho é elemento
                    rotulável, então a associação nativa funciona. */}
                <Label id={`${tipoId}-label`} htmlFor={tipoId}>
                  Tipo de desconto
                </Label>
                <Select
                  value={tipo}
                  onValueChange={(v) => {
                    // Trocar de tipo LIMPA o outro campo: é o que torna o
                    // "percentual XOR valor" impossível pela tela, em vez de
                    // apenas checado.
                    setTipo(v as TipoDesconto);
                    setPercentual("");
                    setValor("");
                    setErros((e) => ({ ...e, percentual: "", valor: "" }));
                  }}
                >
                  <SelectTrigger id={tipoId} aria-labelledby={`${tipoId}-label`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(TIPO_LABEL) as TipoDesconto[]).map((t) => (
                      <SelectItem key={t} value={t}>
                        {TIPO_LABEL[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {tipo === "percentual" ? (
                <Campo
                  id={percentualId}
                  rotulo="Percentual de desconto"
                  obrigatorio
                  erro={erros.percentual}
                  ajuda="Número inteiro de 1 a 100."
                >
                  <Input
                    id={percentualId}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={100}
                    step={1}
                    value={percentual}
                    onChange={(e) => setPercentual(e.target.value)}
                    placeholder="Ex.: 20"
                    aria-required
                    aria-invalid={erros.percentual ? true : undefined}
                    aria-describedby={descrever(percentualId, erros.percentual)}
                  />
                </Campo>
              ) : (
                <Campo
                  id={valorId}
                  rotulo="Valor do desconto (R$)"
                  obrigatorio
                  erro={erros.valor}
                  ajuda="Abatimento fixo em reais, por cobrança."
                >
                  <Input
                    id={valorId}
                    inputMode="decimal"
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    placeholder="Ex.: 49,90"
                    aria-required
                    aria-invalid={erros.valor ? true : undefined}
                    aria-describedby={descrever(valorId, erros.valor)}
                  />
                </Campo>
              )}

              <div className="flex flex-col gap-1.5">
                {/* `htmlFor` pelo mesmo motivo do rótulo de "Tipo de desconto". */}
                <Label id={`${duracaoId}-label`} htmlFor={duracaoId}>
                  Duração
                </Label>
                <Select
                  value={duracao}
                  onValueChange={(v) => {
                    const proxima = v as CouponDuration;
                    setDuracao(proxima);
                    // Meses só existe em `repeating`. Deixar o valor para trás
                    // faria o servidor recusar a request inteira (o Stripe
                    // rejeita `duration_in_months` com `once`), e a pessoa veria
                    // uma falha de rede em vez de um erro de campo.
                    if (proxima !== "repeating") setMeses("");
                    setErros((e) => ({ ...e, meses: "" }));
                  }}
                >
                  <SelectTrigger
                    id={duracaoId}
                    aria-labelledby={`${duracaoId}-label`}
                    // Sem isto, quem foca "Duração" ouve só "Duração, caixa de
                    // combinação" e nunca "vale em TODAS as cobranças, enquanto
                    // a assinatura existir" — que é a frase que separa um
                    // desconto de um mês de um desconto vitalício. Os campos que
                    // passam por `Campo` já ganham isto; os dois `<Select>` são
                    // montados à mão e precisam declarar.
                    aria-describedby={`${duracaoId}-ajuda`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DURACOES.map((d) => (
                      <SelectItem key={d} value={d}>
                        {COUPON_DURATION_LABEL[d]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p id={`${duracaoId}-ajuda`} className="text-xs text-text-2">
                  {DURACAO_AJUDA[duracao]}
                </p>
              </div>

              {duracao === "repeating" && (
                <Campo
                  id={mesesId}
                  rotulo="Por quantos meses"
                  obrigatorio
                  erro={erros.meses}
                  ajuda={`De 1 a ${COUPON_DURATION_MONTHS_MAX} meses. Para desconto permanente, use "para sempre".`}
                >
                  <Input
                    id={mesesId}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={COUPON_DURATION_MONTHS_MAX}
                    step={1}
                    value={meses}
                    onChange={(e) => setMeses(e.target.value)}
                    placeholder="Ex.: 3"
                    aria-required
                    aria-invalid={erros.meses ? true : undefined}
                    aria-describedby={descrever(mesesId, erros.meses)}
                  />
                </Campo>
              )}

              {/*
                As duas restrições de QUEM/QUANTO resgata moram juntas, e
                "Válido até" (que é QUANDO) fica de fora.

                O agrupamento não é decoração: a etapa 1 já rolava a 375px
                (970px de conteúdo numa caixa de 729) antes deste campo existir,
                e uma lista plana de sete campos soltos só piora. O `<fieldset>`
                dá ao leitor de tela o mesmo agrupamento que a borda dá a quem
                enxerga — de graça, sem `aria-*` inventado.

                Desde a D60 o agrupamento também é FUNCIONAL: os dois campos daqui
                não são só vizinhos temáticos, eles se validam um contra o outro
                (`primeiraCompraApenas: false` EXIGE `maxRedemptions`). Separá-los
                colocaria a pergunta e a consequência dela em caixas diferentes.
              */}
              <fieldset className="flex flex-col gap-4 rounded-md border border-border p-3">
                <legend className="px-1 text-label text-text-2">
                  Quem pode resgatar
                </legend>

                {/*
                  ⚠️ DOIS RÁDIOS, E NÃO UMA CAIXA DE SELEÇÃO — a escolha é o
                  ponto do campo.

                  O dono decidiu que este campo não tem padrão: o contrato tirou
                  o `.default(false)` para que o silêncio de quem não pensou no
                  assunto não vire "cupom aberto para todo mundo" numa trava que
                  o Stripe NÃO deixa mudar depois. Uma caixa de seleção não
                  consegue expressar isso: desmarcada, ela já É a resposta
                  "aberto", e a pessoa teria que marcar e desmarcar para
                  "escolher" o `false` — uma escolha indistinguível do descuido,
                  que é exatamente o que se quis evitar. Um `<Select>` também
                  não: o DS não tem seletor de dois valores e o controle certo
                  para "uma de duas" é o rádio.

                  Com rádios, `null` é um estado que a interface consegue
                  mostrar (nenhum marcado), o leitor de tela anuncia "1 de 2, não
                  marcado", e as DUAS respostas são texto afirmativo.

                  O piso de toque vem do `min-h-11` no `<label>` (o quadrado do
                  rádio tem 16px): o alvo é a linha inteira, não o controle.
                */}
                <div
                  role="radiogroup"
                  aria-labelledby={`${primeiraId}-label`}
                  aria-describedby={descrever(primeiraId, erros.primeiraCompra)}
                  aria-required
                  aria-invalid={erros.primeiraCompra ? true : undefined}
                  className="flex flex-col gap-1.5"
                >
                  <span id={`${primeiraId}-label`} className="text-label text-text-2">
                    Quem já assinou pode usar?
                  </span>

                  <div className="flex flex-col">
                    <OpcaoDeResgate
                      id={primeiraNaoId}
                      name={primeiraId}
                      checked={primeiraCompra === false}
                      onChange={() => responder(false)}
                      rotulo="Sim — para qualquer cliente"
                    />
                    <OpcaoDeResgate
                      id={primeiraSimId}
                      name={primeiraId}
                      checked={primeiraCompra === true}
                      onChange={() => responder(true)}
                      rotulo="Não — só para quem nunca assinou"
                    />
                  </div>

                  {erros.primeiraCompra ? (
                    // Mesma marca do erro de `Campo` (ícone + `text-danger`): os
                    // dois erros deste `<fieldset>` são irmãos e não podem ter
                    // aparências diferentes. Ver o docblock de `Campo`.
                    <p
                      id={`${primeiraId}-erro`}
                      className="flex items-start gap-1.5 text-small text-danger"
                    >
                      <CircleAlert
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0"
                        strokeWidth={2}
                      />
                      {erros.primeiraCompra}
                    </p>
                  ) : null}
                  {/*
                    A frase que a pessoa precisa ler ANTES de decidir. É o mesmo
                    fato que o estado vazio da seção já ensina sobre o FUNDADOR
                    (B42): a restrição entra no POST de criação do Stripe e não
                    aceita `update` depois.
                  */}
                  <p id={`${primeiraId}-ajuda`} className="text-xs text-text-2">
                    Não dá para mudar depois: o Stripe só aceita esta trava na
                    criação. Para corrigir, seria preciso desativar o cupom e
                    criar outro com código diferente.
                  </p>
                </div>

                {/*
                  O TETO, e ele muda de natureza conforme a resposta acima.

                  ⚠️ ELE FICA DEPOIS DOS RÁDIOS, E ISSO NÃO É ARRUMAÇÃO

                  Escolher "para qualquer cliente" REVELA o campo como obrigatório
                  e escreve o motivo ao lado. Uma revelação acima do controle que a
                  disparou empurraria os próprios rádios para baixo no mesmo
                  instante do toque — a 375px, com duas frases entrando, o segundo
                  toque cairia num alvo que se moveu. Abaixo, o que se move é só o
                  que vem depois, e a leitura fica na ordem em que a decisão
                  acontece: quem pode resgatar → e quantas vezes, no total.

                  O rótulo ganha o asterisco (`obrigatorio`), o campo ganha
                  `aria-required`, e a ajuda vira a MENSAGEM DO CONTRATO. Nada
                  disso espera o submit: a regra aparece no clique do rádio.
                */}
                <Campo
                  id={usosId}
                  rotulo="Limite de usos"
                  obrigatorio={tetoObrigatorio}
                  erro={erros.usos}
                  /*
                   * A frase VEM DO CONTRATO (`COUPON_TETO_SEM_TRAVA_MSG`), não é
                   * escrita aqui: é a mesma string que o `superRefine` devolve no
                   * 400, e um espelho copiado à mão divergiria no primeiro ajuste
                   * de redação — a tela passaria a prometer uma regra e o servidor
                   * a aplicar outra.
                   */
                  ajuda={
                    tetoObrigatorio
                      ? COUPON_TETO_SEM_TRAVA_MSG
                      : "Teto TOTAL, somando todos os clientes. Em branco = sem teto."
                  }
                  // A regra sai da letra miúda: ela BARRA a criação, e no tamanho
                  // de dica de campo seria lida como boilerplate — exatamente o
                  // que faz alguém preencher "1" só para o formulário parar de
                  // reclamar, em vez de ler a saída que ela oferece.
                  ajudaEmDestaque={tetoObrigatorio}
                >
                  <Input
                    id={usosId}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    value={usos}
                    onChange={(e) => setUsos(e.target.value)}
                    // "Sem limite" viraria mentira no estado obrigatório: é
                    // justamente o que a regra acabou de proibir.
                    placeholder={tetoObrigatorio ? "Ex.: 100" : "Sem limite"}
                    aria-required={tetoObrigatorio ? true : undefined}
                    aria-invalid={erros.usos ? true : undefined}
                    aria-describedby={descrever(usosId, erros.usos)}
                  />
                </Campo>
              </fieldset>

              <Campo
                id={validadeId}
                rotulo="Válido até"
                erro={erros.validade}
                ajuda="Último dia em que o código pode ser resgatado, no fuso de São Paulo. Em branco = sem prazo."
              >
                <Input
                  id={validadeId}
                  type="date"
                  value={validade}
                  onChange={(e) => setValidade(e.target.value)}
                  aria-invalid={erros.validade ? true : undefined}
                  aria-describedby={descrever(validadeId, erros.validade)}
                />
              </Campo>

              <DialogFooter>
                {/* `h-11 sm:h-10` para casar com o irmão: no celular o
                    `DialogFooter` empilha (`flex-col-reverse`), e 40px ao lado de
                    44px fica torto além de furar o piso de toque — a mesma razão
                    que o `AlertDialogCancel` de `coupon-deactivate` já registra. */}
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  className="h-11 sm:h-10"
                  onClick={() => setOpen(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" size="md" className="h-11 sm:h-10">
                  Revisar antes de criar
                </Button>
              </DialogFooter>
            </form>
          ) : (
            pedido && (
              <div className="flex flex-col gap-4">
                <div
                  // Alvo do foco ao entrar na etapa 2 (ver o efeito lá em cima):
                  // o anúncio passa a ser o CONTEÚDO que a etapa existe para
                  // fazer ler, em vez do silêncio de um foco caído no `<body>`.
                  // `tabIndex={-1}` o torna focável por código sem entrar na
                  // ordem de Tab, e o anel de foco fica de fora porque ele não é
                  // um controle.
                  ref={resumoRef}
                  tabIndex={-1}
                  className="flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-4 focus:outline-none"
                >
                  <p className="text-label text-muted">O cupom que será criado</p>
                  {/* `break-all`: o código pode ter 40 caracteres
                      (`COUPON_CODE_MAX`) e é fonte mono sem espaço nenhum — o
                      único texto desta tela capaz de estourar o diálogo a 375px.
                      Justamente o texto que a etapa 2 existe para a pessoa ler. */}
                  <p className="break-all font-mono text-h3 text-text">{pedido.code}</p>
                  {/*
                    A frase em PORTUGUÊS — a razão de a etapa 2 existir. Vem de
                    `resumoDoCupom` (contrato), a mesma função que a tabela e a
                    confirmação de desativação usam.
                  */}
                  <p className="text-body text-text">
                    {resumoDoCupom(previaDoPedido(pedido), formatarDataDoCupom)}
                  </p>
                  <p className="text-small text-text-2">
                    Criar escreve direto na conta do Stripe e não tem desfazer.
                    Depois de criado, o cupom só pode ser DESATIVADO — e quem já
                    tiver resgatado mantém o desconto.
                  </p>
                </div>

                {erroServidor && (
                  // O `<div>` existe só para segurar o foco: o `Alert` do DS não
                  // encaminha `ref`, e envolvê-lo é mais barato — e menos
                  // invasivo — que dar `forwardRef` a um componente que serve o
                  // painel inteiro.
                  <div ref={erroServidorRef} tabIndex={-1} className="focus:outline-none">
                    <Alert variant="destructive">
                      <CircleAlert aria-hidden />
                      <AlertTitle>{COUPON_ERROR_TITLE[erroServidor.code]}</AlertTitle>
                      <AlertDescription>{erroServidor.mensagem}</AlertDescription>
                    </Alert>
                  </div>
                )}

                <DialogFooter>
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    className="h-11 sm:h-10"
                    disabled={isPending}
                    onClick={voltarParaOFormulario}
                  >
                    Voltar e editar
                  </Button>
                  {/*
                    O botão de confirmar SOME quando repetir não é seguro
                    (`internal` = o órfão do passo 5 de `createCoupon`: o cupom
                    PODE ter sido criado). A mensagem do servidor manda não
                    repetir e conferir a lista; deixar o botão ali convidaria
                    exatamente a criar um segundo desconto ativo.
                  */}
                  {podeRepetir ? (
                    <Button
                      type="button"
                      size="md"
                      // 44px no celular (piso de toque do DS §4.1): é a ação que
                      // escreve numa conta de cobrança, e ela não pode ser o
                      // alvo mais apertado da tela.
                      className="h-11 sm:h-10"
                      loading={isPending}
                      onClick={confirmar}
                    >
                      {erroServidor ? "Tentar de novo" : "Criar cupom"}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      className="h-11 sm:h-10"
                      onClick={() => setOpen(false)}
                    >
                      Fechar e conferir a lista
                    </Button>
                  )}
                </DialogFooter>
              </div>
            )
          )}
        </DialogContent>
      </Dialog>

      {sucesso && (
        <Alert
          variant="default"
          // `sm:max-w-md` porque este bloco é item de um `justify-between` no
          // cabeçalho da seção: sem teto, o `max-content` da frase inteira
          // (~90 caracteres) disputa largura com a descrição da seção e a
          // comprime. A receita de cor é a mesma do `entitlement-editor` — o
          // `color-mix` de `--mint` sobre `--surface`, que o DS ainda não
          // nomeou (ver o relatório: candidato a `--surface-success`).
          className="w-full border-primary/30 bg-[color-mix(in_srgb,var(--mint)_18%,var(--surface))] text-primary sm:max-w-md"
        >
          <CircleCheck aria-hidden />
          <AlertDescription className="text-primary">{sucesso}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

/** O pedido no formato que `resumoDoCupom` entende. */
function previaDoPedido(pedido: PedidoDeCupom): {
  desconto: CouponDiscountView;
  duracao: CouponDurationView;
  maxResgates: number | null;
  validoAte: string | null;
  primeiraCompraApenas: boolean;
} {
  const desconto: CouponDiscountView =
    pedido.percentOff !== null
      ? { tipo: "percentual", percentOff: pedido.percentOff }
      : { tipo: "valor", amountOffCents: pedido.amountOffCents ?? 0, moeda: "brl" };

  const duracao: CouponDurationView =
    pedido.duration === "repeating"
      ? { tipo: "repeating", meses: pedido.durationInMonths ?? 0 }
      : { tipo: pedido.duration };

  return {
    desconto,
    duracao,
    maxResgates: pedido.maxRedemptions,
    validoAte: pedido.redeemBy,
    // A cláusula final da frase da etapa 2 ("…, só para quem nunca assinou.").
    // É a restrição PERMANENTE do cupom: omiti-la da confirmação desmontaria a
    // razão de a etapa 2 existir.
    primeiraCompraApenas: pedido.primeiraCompraApenas,
  };
}

/**
 * Uma das duas respostas de "quem pode resgatar".
 *
 * `<input type="radio">` nativo com `accent-[var(--primary)]`, e não um
 * primitivo do Radix: `packages/ui` não tem `RadioGroup` no inventário, e
 * inventar um aqui seria criar uma variante de componente base dentro de um
 * sprint de cupom. O nativo é a mesma receita que `avisos/announcement-editor`
 * já usa para as caixas de audiência — teclado, `radiogroup` e a marca de foco
 * do navegador vêm prontos.
 *
 * `min-h-11` no `<label>` e não no `<input>`: o piso de toque do DS (§4.1) é
 * sobre o ALVO, e o alvo aqui é a linha inteira — o quadrado de 16px continua
 * sendo só o desenho.
 */
function OpcaoDeResgate({
  id,
  name,
  checked,
  onChange,
  rotulo,
}: {
  id: string;
  name: string;
  checked: boolean;
  onChange: () => void;
  rotulo: string;
}) {
  return (
    <label
      htmlFor={id}
      className="flex min-h-11 items-center gap-2.5 rounded-sm text-small text-text has-[:focus-visible]:outline-none has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring"
    >
      <input
        id={id}
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="size-4 shrink-0 accent-[var(--primary)]"
      />
      {rotulo}
    </label>
  );
}

/** `aria-describedby` com erro e ajuda — nessa ordem, o erro é lido primeiro. */
function descrever(id: string, erro?: string): string {
  return [erro ? `${id}-erro` : null, `${id}-ajuda`].filter(Boolean).join(" ");
}

/**
 * Um campo do formulário: rótulo, controle, erro e ajuda ligados por id.
 *
 * Existe para que nenhum dos campos esqueça o par `aria-describedby` ↔ `id` — a
 * forma de esquecer é escrever a mesma estrutura seis vezes à mão. É o único
 * componente "novo" do formulário; todo o resto vem de `packages/ui`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O ÍCONE NO ERRO — por que ele não é enfeite
 *
 * O `Input` do DS declara `aria-invalid:border-danger`, e a borda vermelha é a
 * única marca do estado que não é texto. Uma revisão de design reportou que ela
 * não aparecia (🟡 do sprint 4) — a folha compilada mostra a regra aplicável e
 * vencendo o empate com `focus-visible:border-primary`, mas o campo NÃO PODE
 * depender disso: `packages/ui` é sprint 5, e a marca que sobra aqui precisa ser
 * nossa. O ícone dá ao erro uma marca que não é cor nem borda (WCAG 1.4.1) e que
 * sobrevive a qualquer conserto — ou não-conserto — do componente base.
 *
 * `aria-hidden` porque o estado já é anunciado pelo `aria-invalid` do controle e
 * a mensagem já vem pelo `aria-describedby`: ouvir "imagem" no meio seria ruído.
 */
function Campo({
  id,
  rotulo,
  ajuda,
  ajudaEmDestaque = false,
  erro,
  obrigatorio = false,
  children,
}: {
  id: string;
  rotulo: string;
  ajuda: string;
  /**
   * A ajuda é uma REGRA, e não uma dica — sobe para o corpo do texto.
   *
   * Existe por causa do teto condicional: no estado obrigatório a ajuda deixa de
   * ser "em branco = sem teto" e passa a ser a frase que explica por que o campo
   * está barrando a criação. No tamanho de dica ela seria lida como boilerplate.
   */
  ajudaEmDestaque?: boolean;
  erro?: string;
  obrigatorio?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} required={obrigatorio}>
        {rotulo}
      </Label>
      {children}
      {erro ? (
        <p id={`${id}-erro`} className="flex items-start gap-1.5 text-small text-danger">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
          {erro}
        </p>
      ) : null}
      <p
        id={`${id}-ajuda`}
        className={
          ajudaEmDestaque ? "text-small text-text-2" : "text-xs text-text-2"
        }
      >
        {ajuda}
      </p>
    </div>
  );
}
