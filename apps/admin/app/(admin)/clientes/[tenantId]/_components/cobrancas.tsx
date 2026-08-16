import Link from "next/link";
import {
  CircleCheck,
  CircleSlash,
  Info,
  Receipt,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { formatBRL, traduzirRecusa, type Duplicata, type GrupoDeCobranca } from "@repo/contracts";
import type { HistoricoDeCobrancaDoCliente } from "@/lib/business-data-access";

/**
 * O HISTÓRICO DE COBRANÇA DO CLIENTE (Sprint 14).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A PERGUNTA QUE ESTA TELA RESPONDE: "FUI COBRADO DUAS VEZES?"
 *
 * E ela tem DUAS respostas possíveis, com duas palavras e dois tratamentos —
 * essa separação é a decisão de produto mais cara do sprint (D73):
 *
 *   · TENTATIVA RECUSADA — o cartão foi movimentado e o dinheiro NÃO saiu. Fica
 *     uma autorização pendente no extrato, que cai sozinha. Responde-se
 *     EXPLICANDO. Não é alerta, é frase dentro do grupo.
 *   · COBRANÇA DUPLICADA — o dinheiro saiu duas vezes. Responde-se ESTORNANDO.
 *     É alerta, no topo, com palavra própria.
 *
 * ⚠️ FUNDIR AS DUAS SERIA PIOR QUE NÃO ALERTAR. Quem responde não vai ser o
 * dono; um alerta único faria a pessoa do suporte devolver dinheiro que nunca
 * saiu. É a premissa inteira do sprint 15.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ISTO NÃO É UMA LINHA A MAIS NA LINHA DO TEMPO
 *
 * Porque a linha do tempo é cronológica e não sabe AGRUPAR. Quem viu dois
 * lançamentos no cartão precisa achar "houve UMA cobrança e DUAS tentativas"
 * sem contar linhas — e essa frase é uma propriedade da FATURA, não do instante.
 * O agrupamento é a informação.
 *
 * A tradução para português mora aqui, na borda, como na `timeline.tsx`: o banco
 * guarda `card_declined` porque é append-only e prosa gravada ali não se
 * corrige; quem lê a tela precisa de *"o banco do cliente recusou o cartão"*.
 */

/* ── Datas e valores ──────────────────────────────────────────────────────── */

const DIA_HORA = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});
const DIA = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

/* ── O aviso que a lista vazia NÃO pode calar ─────────────────────────────── */

/**
 * ⚠️ RESTRIÇÃO INEGOCIÁVEL Nº 3 DO SPRINT, E ELA VALE MAIS NO CASO VAZIO.
 *
 * A `TenantCharge` não reconstrói o passado: ela vale do dia em que a migration
 * entrou nesta base. Em produção, no PRIMEIRO DIA, o histórico de todo cliente
 * estará vazio por construção — e uma lista vazia calada responde "nunca foi
 * cobrado" a uma pergunta em que isso é falso.
 *
 * ⚠️ A DATA É LIDA, NÃO CRAVADA. O aviso equivalente da linha do tempo (sprint
 * 10) nasceu com a data em que a migration foi ESCRITA, e ela era diferente em
 * cada base — um aviso que existe para impedir leitura falsa não pode ele mesmo
 * ser falso. Aqui ela vem do `finished_at` da migration nesta base. Quando não
 * dá para saber, a frase DIZ que não sabe, em vez de inventar um dia.
 */
function DesdeQuando({ registroDesde }: { registroDesde: Date | null }) {
  return (
    /*
      Mesmo tratamento que o `AvisoDeInicio` da linha do tempo recebeu no B108:
      era 12px na cor mais fraca ocupando a posicao de cabecalho da lista. A
      ressalva que impede a leitura falsa nao pode ter peso de nota de rodape.
    */
    <Alert role="note">
      <Info aria-hidden />
      <AlertDescription>
      {registroDesde ? (
        <>
          O registro de cobrança desta base começou em{" "}
          <strong>{DIA.format(registroDesde)}</strong>. Cobrança anterior a essa
          data não foi guardada — ausência aqui não quer dizer que não houve
          cobrança.
        </>
      ) : (
        <>
          Não foi possível determinar desde quando esta base registra cobrança.
          Ausência aqui <strong>não</strong> quer dizer que não houve cobrança —
          confira no Stripe antes de responder ao cliente.
        </>
      )}
      </AlertDescription>
    </Alert>
  );
}

/* ── O alerta de duplicata ────────────────────────────────────────────────── */

const MOTIVO: Record<Duplicata["motivo"], string> = {
  MESMA_FATURA: "duas cobranças bem-sucedidas na MESMA fatura",
  PERIODO_SOBREPOSTO: "duas faturas pagas cobrindo o MESMO período de serviço",
};

/**
 * ⚠️ O TEXTO MUDA COM O SALDO (D74), E ESSE É O PONTO.
 *
 * Uma duplicata JÁ ESTORNADA não pode continuar dizendo "estorne" — senão o
 * suporte devolve duas vezes, que é um erro mais caro que o primeiro. O saldo é
 * sucessos MENOS estornos, e é ele que decide se a tela pede ação ou só informa.
 *
 * E NÃO existe aqui um "valor a estornar": numa duplicata de valores diferentes
 * (proporcional, cupom vencido, assento a mais) não há regra que diga qual das
 * duas cobranças é a sobrando. A tela dá os dois fatos — quanto saiu e quanto
 * voltou — e quem decide o valor é quem abre o Stripe com a fatura na frente.
 */
function AlertaDeDuplicata({ duplicata }: { duplicata: Duplicata }) {
  const faturas = duplicata.faturas.filter((f): f is string => f !== null);

  if (!duplicata.exigeEstorno) {
    return (
      <Alert>
        <RotateCcw aria-hidden />
        {/* h3: o bloco vive dentro da `Section`, cujo título é h2 (B62). */}
        <AlertTitle as="h3">Cobrança duplicada já estornada</AlertTitle>
        <AlertDescription>
          <span className="block">
            Houve {MOTIVO[duplicata.motivo]}, e o estorno já foi registrado:{" "}
            {formatBRL(duplicata.debitadoCents)} debitados,{" "}
            {formatBRL(duplicata.devolvidoCents)} devolvidos.{" "}
            <strong>Não estorne de novo.</strong>
          </span>
          {faturas.length > 0 ? <Faturas ids={faturas} /> : null}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Alert variant="destructive">
      <TriangleAlert aria-hidden />
      <AlertTitle as="h3">Cobrança duplicada — o cliente foi debitado mais de uma vez</AlertTitle>
      <AlertDescription>
        <span className="block">
          Foram {MOTIVO[duplicata.motivo]}: {duplicata.sucessos} cobranças
          bem-sucedidas, {formatBRL(duplicata.debitadoCents)} no total
          {duplicata.estornos > 0
            ? `, com ${formatBRL(duplicata.devolvidoCents)} já devolvidos`
            : ""}
          . Confira as faturas no Stripe e estorne o excedente.
        </span>
        {faturas.length > 0 ? <Faturas ids={faturas} /> : null}
      </AlertDescription>
    </Alert>
  );
}

function Faturas({ ids }: { ids: string[] }) {
  return (
    <span className="mt-1 block break-all font-mono text-xs">
      {ids.join(" · ")}
    </span>
  );
}

/**
 * O MESMO alerta, resumido, para o topo da ficha — em qualquer aba.
 *
 * ⚠️ Não é duplicação de informação, é duplicação de ALCANCE, e ela responde ao
 * escopo: *"cobrança duplicada precisa SALTAR, não precisar ser garimpada"*.
 * Um alerta que só existe dentro de uma aba que não é a padrão precisa ser
 * garimpado — quem abre a ficha para investigar uma reclamação começa na visão
 * geral. Aqui vai o AVISO e o caminho; os números ficam no bloco.
 */
export function AvisoDeDuplicataNoTopo({
  historico,
}: {
  historico: HistoricoDeCobrancaDoCliente | null;
}) {
  const pendentes = historico?.duplicatas.filter((d) => d.exigeEstorno) ?? [];
  if (pendentes.length === 0) return null;

  return (
    <Alert variant="destructive">
      <TriangleAlert aria-hidden />
      {/* h2: o aviso do topo vem logo depois do `<h1>` do `PageHeader`, fora
          das abas — com o `<h5>` fixo antigo a ordem pulava h1 → h5 (B62). */}
      <AlertTitle as="h2">
        {pendentes.length === 1
          ? "Este cliente tem uma cobrança duplicada"
          : `Este cliente tem ${pendentes.length} cobranças duplicadas`}
      </AlertTitle>
      <AlertDescription>
        O cartão foi debitado mais de uma vez e o valor ainda não foi devolvido.{" "}
        {/*
          ⚠️ SPRINT 15 — O PRÓXIMO PASSO MORA AQUI, e não só no playbook.

          O escopo do sprint diz, com todas as letras, que o roteiro precisa ser
          achado "na hora (não num doc que ninguém abre)". Este aviso é a hora:
          é o que a pessoa está olhando com o cliente na linha.

          A frase que entra é a ÚNICA que ela não consegue deduzir da tela — que
          o painel NÃO estorna. Sem ela, a reação natural é procurar um botão que
          não existe, e depois prometer devolução antes de alguém ter devolvido
          coisa nenhuma. O resto do roteiro (como conferir, como responder)
          continua no documento, porque é longo e não cabe num alerta.
        */}
        <strong>Quem devolve é o dono, pelo Stripe</strong> — o painel não estorna.
        Confirme antes de prometer prazo ao cliente.{" "}
        {/*
          B333 — `inline-flex min-h-11` para o alvo chegar aos 44px da regua do
          painel. A 41,8px ele passava a WCAG 2.5.8 (piso de 24) e caia na
          excecao de link em linha — mas `LinkDePagina`, na linha do tempo, ja
          registra que *"passar por excecao nao e o mesmo que estar certo"*. E
          este e o link que leva da visao geral ao historico durante uma
          reclamacao de cobranca, com o cliente na linha.
        */}
        <Link
          href="?tab=historico"
          className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
        >
          Ver o histórico de cobrança
        </Link>
      </AlertDescription>
    </Alert>
  );
}

/* ── O bloco ──────────────────────────────────────────────────────────────── */

export function HistoricoDeCobrancaBloco({
  historico,
}: {
  historico: HistoricoDeCobrancaDoCliente | null;
}) {
  if (!historico) {
    // Falha HONESTA e local: dizer que não carregou, nunca mostrar lista vazia —
    // que aqui seria lida como "nunca foi cobrado".
    return (
      <p className="text-small text-danger">
        Não foi possível carregar o histórico de cobrança desta clínica.
        Recarregue a página; se continuar, o erro está no Sentry.
      </p>
    );
  }

  const { grupos, duplicatas, registroDesde, truncado, total } = historico;

  return (
    <div className="flex flex-col gap-4">
      {duplicatas.map((d, i) => (
        <AlertaDeDuplicata key={`${d.motivo}-${d.faturas.join("|")}-${i}`} duplicata={d} />
      ))}

      <DesdeQuando registroDesde={registroDesde} />

      {grupos.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-12 text-center">
          <Receipt aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
          <p className="text-small text-text-2">
            Nenhuma cobrança registrada para esta clínica.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {grupos.map((g) => (
            <GrupoDeFatura key={g.chave} grupo={g} />
          ))}
        </ul>
      )}

      {/*
        ⚠️ O TETO FALA. A DIV9 registra o custo de teto silencioso, e aqui ele
        seria pior que em qualquer outra lista: uma cobrança antiga cortada é uma
        duplicata que o classificador deixa de enxergar.
      */}
      {truncado ? (
        <p className="text-xs text-warning-strong">
          Mostrando as {grupos.reduce((n, g) => n + g.linhas.length, 0)} movimentações mais
          recentes de {total}. Há cobrança mais antiga fora desta tela — e a
          detecção de duplicata só enxerga o que está aqui.
        </p>
      ) : null}
    </div>
  );
}

/**
 * UMA fatura e tudo o que aconteceu nela.
 *
 * ⚠️ O AGRUPAMENTO É A INFORMAÇÃO, E ELE NÃO PODE SER SÓ VISUAL. A frase de
 * resumo (`resumoDoGrupo`) diz em PALAVRAS o que a caixa diz em pixels — é ela
 * que chega a quem usa leitor de tela, e é ela que o critério cobra. Uma versão
 * anterior deste bloco tinha só a borda e as linhas: quem enxerga contava, quem
 * não enxerga não tinha como.
 */
function GrupoDeFatura({ grupo }: { grupo: GrupoDeCobranca }) {
  return (
    /*
      O FUNDO DO GRUPO — e uma medição que NÃO sustenta o que eu ia escrever.
      Achado do gate `conserta-design-ruim` (15/08/2026).

      A caixa era só `border border-border`. Medido no navegador, a 375px, com a
      folha COMPILADA do painel: a borda dá **1,18:1 no claro** e **1,32:1 no
      escuro** contra o `--surface` do card. É um sussurro — a linha existe no
      CSS e quase não existe no olho.

      `bg-surface-2` é o degrau que o próprio design system usa para superfície
      aninhada (o `Alert` default faz igual), e resolve sem tocar TOKEN nenhum —
      a lição do B66 é que mexer em token do DS afeta as seis telas e os dois
      temas de uma vez, e isso é decisão de design system, não de polish de
      sprint.

      ⚠️ MAS O GANHO MEDIDO É PEQUENO, E EU IA ESCREVER O CONTRÁRIO. A primeira
      versão deste comentário dizia que "preenchimento fraco lê muito melhor que
      fio fraco". Medi depois de escrever: grupo × card dá **1,10:1 no claro** e
      **1,14:1 no escuro** — MENOS que a borda. O que muda é a ÁREA em que a
      diferença se aplica (um bloco inteiro, não um fio de 1px), e isso é
      alegação de PERCEPÇÃO que esta bancada não mede. É exatamente o erro que o
      B123 registra na linha do tempo, e ele não se repete aqui: a frase fica com
      o número ao lado.

      O que de fato carrega o agrupamento é o TEXTO (`resumoDoGrupo`) — é ele que
      satisfaz o critério e é ele que chega ao leitor de tela. O fundo é um
      segundo canal FRACO, que soma. A separação de verdade é decisão do DS e
      está registrada como bug.
    */
    <li className="rounded-lg border border-border bg-surface-2 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="break-all font-mono text-xs text-text-2">
          {grupo.stripeInvoiceId ?? "cobrança sem fatura"}
        </p>
        {grupo.periodStart && grupo.periodEnd ? (
          <p className="text-xs text-muted">
            Serviço de {DIA.format(grupo.periodStart)} a {DIA.format(grupo.periodEnd)}
          </p>
        ) : null}
      </div>

      <p className="mt-1 text-small text-text">{resumoDoGrupo(grupo)}</p>

      <ul className="mt-2 flex flex-col divide-y divide-border">
        {grupo.linhas.map((l) => {
          const { rotulo, variante, Icone } = APARENCIA[l.kind];
          const recusa = l.kind === "FALHA" ? traduzirRecusa(l.failureCode, l.failureMessage) : null;

          return (
            <li key={l.id} className="flex items-start gap-3 py-2">
              <Icone aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" strokeWidth={1.5} />
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="flex flex-wrap items-center gap-2">
                  <Badge variant={variante}>{rotulo}</Badge>
                  <span className="text-small font-medium tabular-nums text-text">
                    {formatBRL(l.amountCents)}
                  </span>
                  {/*
                    ⚠️ A DATA FICA AO LADO DE CADA LEITURA, e não só no topo do
                    grupo. É a restrição que o sprint 13 não satisfez (a data da
                    observação ficou longe do número), e aqui ela é o que o
                    cliente compara com o extrato dele.
                  */}
                  <span className="text-xs tabular-nums text-muted">
                    {DIA_HORA.format(l.ocorridoEm)}
                  </span>
                </p>
                {recusa ? (
                  <p className="text-xs text-text-2">
                    {recusa.frase}
                    {recusa.codigo ? (
                      <>
                        {" "}
                        {/*
                          O código CRU continua à vista — é o que se leva ao
                          Stripe para escalar. Ele é a saída, não a resposta:
                          por isso vem depois da frase e em `text-muted`.
                        */}
                        <code className="break-all font-mono text-muted">
                          {recusa.codigo}
                        </code>
                        {!recusa.temTraducao ? (
                          <span className="text-warning-strong">
                            {" "}
                            (sem tradução — acrescente em `@repo/contracts`)
                          </span>
                        ) : null}
                      </>
                    ) : null}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

const APARENCIA: Record<
  GrupoDeCobranca["linhas"][number]["kind"],
  { rotulo: string; variante: "success" | "warning" | "neutral"; Icone: typeof CircleCheck }
> = {
  SUCESSO: { rotulo: "Paga", variante: "success", Icone: CircleCheck },
  /*
   * ⚠️ `warning`, NUNCA `danger`. O vermelho é do alerta de DUPLICATA, e a
   * distinção visual entre as duas leituras é acceptance criterion: uma
   * tentativa recusada pintada de vermelho, ao lado de um alerta vermelho, faz
   * a pessoa do suporte ler as duas como o mesmo problema — e o desfecho disso é
   * estornar dinheiro que nunca saiu.
   */
  FALHA: { rotulo: "Recusada", variante: "warning", Icone: CircleSlash },
  ESTORNO: { rotulo: "Estornada", variante: "neutral", Icone: RotateCcw },
};

/**
 * A frase que faz o agrupamento existir para quem lê em vez de contar.
 *
 * ⚠️ SEM `default` QUE INVENTE FRASE — mesma disciplina da linha do tempo. Cada
 * ramo aqui corresponde a uma combinação que o classificador produz, e a ordem
 * importa: o caso de DUPLICATA vem primeiro, porque é o único em que a frase
 * precisa contradizer a leitura tranquilizadora de "uma cobrança e N tentativas".
 */
/**
 * ⚠️ EXPORTADA PARA O PLAYBOOK (sprint 15), e não para a tela.
 *
 * O sintoma `cobranca-duplicada` de `apps/admin/lib/playbook.ts` manda a pessoa
 * de suporte decidir pela FRASE que esta função produz — e cita trechos dela nos
 * `sinal` de cada causa. Se elas mudarem aqui e não lá, o roteiro passa a mandar
 * procurar um texto que não existe, que é como um playbook morre sem ninguém
 * notar. `playbook.test.ts` chama esta função e compara as duas pontas.
 *
 * ☠️ ESTE DOCBLOCK JÁ MENTIU, E MENTIU SOBRE ISSO. Ele dizia que o `.md` "CITA
 * estas frases numa tabela" (o `.md` virou ponteiro de três parágrafos, sem
 * tabela) e mandava ver `playbook-cobranca.test.ts` — **apagado no mesmo commit
 * que escreveu a frase**. A tese do sprint violada dentro da entrega dele, e o
 * meu próprio gate declarou isso conciliado. Achado do `evaluator` (B348).
 */
export function resumoDoGrupo(g: GrupoDeCobranca): string {
  const estorno =
    g.estornos > 0
      ? ` ${g.estornos === 1 ? "Um estorno foi registrado" : `${g.estornos} estornos foram registrados`}.`
      : "";

  if (g.sucessos >= 2) {
    return (
      `⚠️ Esta fatura foi paga ${g.sucessos} vezes — o cartão do cliente foi ` +
      `debitado ${g.sucessos} vezes pelo mesmo período.${estorno}`
    );
  }
  if (g.sucessos === 1 && g.falhas > 0) {
    const tentativas = g.falhas + 1;
    return (
      `Houve UMA cobrança e ${tentativas} tentativas no cartão: ` +
      `${g.falhas} ${g.falhas === 1 ? "foi recusada" : "foram recusadas"} e a última foi aprovada. ` +
      `A autorização das recusadas cai sozinha do extrato do cliente.${estorno}`
    );
  }
  if (g.sucessos === 1) {
    return `Houve UMA cobrança, aprovada na primeira tentativa.${estorno}`;
  }
  if (g.falhas > 0) {
    return (
      `${g.falhas} ${g.falhas === 1 ? "tentativa recusada" : "tentativas recusadas"}, ` +
      `e NENHUM valor foi debitado. A autorização pendente cai sozinha do extrato ` +
      `do cliente em alguns dias úteis.${estorno}`
    );
  }
  // Só estorno no grupo: o pagamento é anterior ao início do registro nesta base.
  return `Só há estorno registrado aqui — a cobrança original é anterior ao início deste registro.${estorno}`;
}
