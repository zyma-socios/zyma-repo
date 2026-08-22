"use client";

import { useEffect, useRef, useState } from "react";
import { confirmAssistantProposal, rejectAssistantProposal } from "@/lib/actions/assistant";

/**
 * O CARTÃO DE PROPOSTA (Sprint 5, feature 5.3 — D104).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ É A ÚLTIMA TELA EM QUE O ERRO AINDA É BARATO
 *
 * Depois do clique, o mundo mudou: a consulta está na agenda, o recebimento no
 * caixa. Tudo aqui existe para que a pessoa LEIA antes de decidir — o resumo com
 * nome de gente, o prazo visível, e nenhuma tecla que confirme sozinha.
 *
 * ⚠️ NÃO é `role="dialog"`, e a escolha é a lição da B405: quem anuncia um papel
 * assume o contrato dele. Este cartão não é modal, não prende foco e não fecha
 * com Escape — prometer `dialog` seria repetir o bug anterior com o mesmo texto.
 * `group` com nome acessível diz o que ele é: um bloco com ações dentro.
 *
 * ⚠️ Ele nasce DENTRO da região `aria-live` da conversa, na mesma inserção da
 * mensagem que o acompanha (o desenho da B406: uma inserção, um anúncio). Por
 * isso não há `role="status"` aqui — dois anúncios para o mesmo evento é ruído,
 * e ruído ensina a ignorar.
 */

export interface PropostaNaTela {
  readonly propostaId: string;
  readonly tool: string;
  /** O que vai acontecer, em pt-BR, com NOME e não com id (D140). */
  readonly resumo: string;
  /** ISO — a contagem é feita contra o relógio de quem lê. */
  readonly expiraEmISO: string;
  /** O aviso de dado de paciente, quando a ferramenta pede um (AC-5.2.6). */
  readonly aviso: string | null;
  /**
   * ☠️ O que só o CARTÃO vê: nome inteiro e contato de um cadastro. Vem dos
   * `args`, que não viajam ao provedor — quem confirma um cadastro precisa
   * conferir o nome INTEIRO, e erro de digitação em nome é o clássico.
   */
  readonly detalhe?: string | null;
}

type Situacao = "pendente" | "confirmando" | "confirmado" | "rejeitado" | "erro";

/** `600000` → `"10:00"`. Zero-padded, para a largura não dançar a cada segundo. */
function contagem(restanteMs: number): string {
  const total = Math.max(0, Math.floor(restanteMs / 1000));
  const min = Math.floor(total / 60);
  const seg = total % 60;
  return `${String(min).padStart(2, "0")}:${String(seg).padStart(2, "0")}`;
}

export function CartaoDeProposta({
  proposta,
  agora,
}: {
  readonly proposta: PropostaNaTela;
  /**
   * Relógio injetado — só os testes o passam.
   *
   * ☠️ Sem ele, o caso da contagem regressiva leria o MESMO `Date.now()` que o
   * componente e passaria por construção. É a fixture-a-partir-da-crença de
   * novo (B388/B351/B402), e aqui ela esconderia justamente o campo que diz à
   * pessoa quanto tempo ela ainda tem.
   */
  readonly agora?: Date;
}) {
  const cartaoRef = useRef<HTMLDivElement>(null);
  const [situacao, setSituacao] = useState<Situacao>("pendente");
  const [erro, setErro] = useState<string | null>(null);
  const [href, setHref] = useState<string | null>(null);
  const [relogio, setRelogio] = useState<Date>(() => agora ?? new Date());

  /*
   * ☠️ O FOCO VAI PARA O CARTÃO AO APARECER (AC-5.3.1). Proposta que aparece sem
   * avisar é proposta que se confirma sem ler — e quem navega por teclado teria
   * de caçá-la no fim de uma conversa que continua crescendo.
   */
  useEffect(() => {
    cartaoRef.current?.focus();
  }, []);

  /*
   * ☠️ O FOCO VOLTA PARA O CARTÃO QUANDO A DECISÃO SAI — achado do gate
   * `acessibilidade`, e é a B36 outra vez, num componente novo.
   *
   * O foco está NO BOTÃO quando a pessoa clica, e o botão SAI DO DOM no mesmo
   * commit (é o desenho do AC-5.3.2). Sem esta linha o foco cai no `<body>`:
   * quem navega por teclado volta ao topo do documento e quem usa leitor de tela
   * perde o lugar bem no instante em que precisa ouvir o que aconteceu.
   */
  useEffect(() => {
    if (situacao !== "pendente") cartaoRef.current?.focus();
  }, [situacao]);

  /*
   * A contagem anda de segundo em segundo. ⚠️ Com `agora` injetado o intervalo
   * NÃO existe: teste com relógio fixo e timer solto brigam, e o que sobra é
   * suíte que alterna de resultado.
   *
   * ⚠️ Este efeito só mexe em estado LOCAL. Um efeito que chamasse server action
   * aqui é a B67: laço infinito que nenhum ESLint pega e que, sob jsdom, passa
   * no teste de contagem exata.
   */
  useEffect(() => {
    if (agora) return;
    const timer = setInterval(() => setRelogio(new Date()), 1000);
    return () => clearInterval(timer);
  }, [agora]);

  /*
   * ⚠️ CONGELADO NA MONTAGEM, de propósito: se o texto anunciado mudasse junto
   * com a contagem, ele voltaria a ser uma mutação por segundo na região viva —
   * o defeito que o `aria-hidden` acima acabou de fechar.
   */
  const [restanteNoInicio] = useState(
    () => new Date(proposta.expiraEmISO).getTime() - (agora ?? new Date()).getTime(),
  );

  const referencia = agora ?? relogio;
  const restante = new Date(proposta.expiraEmISO).getTime() - referencia.getTime();
  /* Borda estrita, igual à do servidor: prazo IGUAL a agora já venceu. */
  const vencida = restante <= 0;

  async function decidir(acao: "confirmar" | "rejeitar") {
    /*
     * ☠️ O SEGUNDO CLIQUE NÃO PASSA. A pessoa clica, a tela demora um segundo,
     * ela clica de novo — e o servidor devolveria 409 na segunda (a tomada é
     * condicional no UPDATE). Mas gastar a chamada e mostrar um erro a quem não
     * fez nada errado é defeito de interface, não do servidor.
     */
    if (situacao !== "pendente") return;
    setSituacao("confirmando");
    setErro(null);

    /*
     * ☠️ O `catch` É A METADE DE INTERFACE DO MESMO ACHADO DO GATE DE FALHAS: se
     * a chamada estourar (rede caiu, servidor devolveu 500), sem ele o cartão
     * fica em "Confirmando…" PARA SEMPRE e a pessoa não sabe se a consulta
     * existe. Estado que não termina é pior que erro — erro ela consegue
     * conferir na agenda.
     */
    let r: Awaited<ReturnType<typeof confirmAssistantProposal>>;
    try {
      r =
        acao === "confirmar"
          ? await confirmAssistantProposal(proposta.propostaId)
          : await rejectAssistantProposal(proposta.propostaId);
    } catch {
      setErro("Não consegui falar com o servidor. Confira na tela antes de tentar de novo.");
      setSituacao("erro");
      return;
    }

    if (!r.ok) {
      /* O motivo é o DA ACTION, com as palavras dela (AC-5.2.7/AC-5.3.3). */
      setErro(r.error);
      setSituacao("erro");
      return;
    }
    setHref(r.href);
    setSituacao(acao === "confirmar" ? "confirmado" : "rejeitado");
  }

  return (
    <div
      ref={cartaoRef}
      tabIndex={-1}
      role="group"
      aria-label="Confirmação pendente da assistente"
      data-testid="cartao-proposta"
      /*
       * ☠️ A BORDA É A PRIMÁRIA, e isso é achado do gate `conserta-design-ruim`.
       *
       * MEDIDO: com `border-border`, a fronteira do cartão contra o balão da
       * mensagem dava **1.07:1** no claro e **1.16:1** no escuro. Ele se
       * dissolvia na conversa — e este é o único bloco do painel em que clicar
       * MUDA O MUNDO. Um cartão que parece mais texto de chat é um cartão que se
       * confirma sem ler, que é exatamente o que a D104 existe para impedir.
       *
       * Com a primária: **6.12:1** contra o balão no claro e **9.08:1** no
       * escuro — muito acima do piso de 3:1 da WCAG 1.4.11 para elemento de
       * interface. ⚠️ "Alto demais" aqui é a leitura errada: chamar atenção é a
       * função dele.
       */
      className="mt-2 flex flex-col gap-2 rounded-lg border-2 border-primary bg-surface p-3 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      <p className="text-sm leading-relaxed">{proposta.resumo}</p>

      {proposta.detalhe && (
        <p data-testid="proposta-detalhe" className="text-sm text-text-2">
          {proposta.detalhe}
        </p>
      )}

      {proposta.aviso && <p className="text-xs text-text-2">{proposta.aviso}</p>}

      {situacao === "pendente" && !vencida && (
        <>
          {/*
            * ☠️ `aria-hidden` NA CONTAGEM — achado do gate `acessibilidade`, e é
            * a mesma armadilha que a B406 deixou documentada uma camada acima.
            *
            * O cartão vive DENTRO da região `aria-live="polite"` da conversa,
            * com `aria-atomic="false"`. Um texto que muda a cada segundo ali
            * dentro é anunciado A CADA SEGUNDO: *"você tem nove e cinquenta e
            * nove… você tem nove e cinquenta e oito…"*, por dez minutos, por
            * cima de qualquer outra coisa que a pessoa esteja tentando ouvir.
            * Um relógio que grita não informa: ele impede de usar.
            *
            * A contagem fica VISUAL, e quem usa leitor recebe a informação uma
            * vez, na inserção do cartão, na linha `sr-only` abaixo — que não
            * muda e por isso não reanuncia.
            */}
          <p
            aria-hidden="true"
            data-testid="contagem-regressiva"
            className="text-xs tabular-nums text-text-2"
          >
            Você tem {contagem(restante)} para confirmar.
          </p>
          <span className="sr-only" data-testid="prazo-anunciado">
            Você tem cerca de {Math.max(1, Math.round(restanteNoInicio / 60_000))} minutos para
            confirmar ou rejeitar.
          </span>
          {/*
            * ⚠️ EMPILHADO por padrão, lado a lado só a partir de `sm:` — a 375px
            * dois botões na mesma linha encolhem abaixo do alvo de toque, e o
            * painel tem `w-[calc(100vw-2rem)]`.
            */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              data-testid="confirmar-proposta"
              onClick={() => void decidir("confirmar")}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-sm bg-primary px-3 text-sm font-medium text-on-primary transition-[background-color] hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Confirmar
            </button>
            <button
              type="button"
              data-testid="rejeitar-proposta"
              onClick={() => void decidir("rejeitar")}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-sm border border-border px-3 text-sm font-medium transition-[background-color] hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Rejeitar
            </button>
          </div>
        </>
      )}

      {/*
        * ☠️ VENCIDA: O BOTÃO SAI DO DOM, não fica `disabled` (AC-5.3.2).
        * `disabled` diria "ainda dá, só não agora" — e não dá: a confirmação
        * vencida é recusada no servidor de qualquer jeito, porque lá a expiração
        * também é do relógio. Botão cinza é convite a clicar de novo e a achar
        * que o produto travou.
        */}
      {situacao === "pendente" && vencida && (
        <p data-testid="proposta-expirada" className="text-xs text-text-2">
          O prazo acabou e nada foi feito. Peça de novo à assistente.
        </p>
      )}

      {situacao === "confirmando" && (
        <p data-testid="proposta-confirmando" className="text-xs text-text-2">
          Confirmando…
        </p>
      )}

      {situacao === "confirmado" && (
        <p className="text-xs text-text-2">
          Feito.{" "}
          {href && (
            /*
              * D123: toda menção a um dado leva à tela onde ele mora. Aqui vale
              * dobrado — quem confirmou quer CONFERIR que saiu como esperava.
              */
            <a
              data-testid="proposta-resultado"
              href={href}
              className="underline underline-offset-2 hover:text-text"
            >
              Ver o resultado
            </a>
          )}
        </p>
      )}

      {situacao === "rejeitado" && (
        <p data-testid="proposta-rejeitada" className="text-xs text-text-2">
          Você rejeitou. Nada foi feito.
        </p>
      )}

      {situacao === "erro" && erro && (
        /* `role="alert"`: o erro chega DEPOIS do clique, e quem usa leitor de
           tela precisa ouvi-lo sem procurar. */
        <p data-testid="proposta-erro" role="alert" className="text-xs text-warning-strong">
          {erro}
        </p>
      )}
    </div>
  );
}
