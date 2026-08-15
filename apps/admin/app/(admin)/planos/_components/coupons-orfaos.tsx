"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, ShieldAlert, Trash2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import type { OrphanCouponRow, StripeKeyMode } from "@repo/contracts";
import { listOrphanCoupons } from "@/lib/actions/coupons";
import { formatarDataDoCupom } from "./coupons-format";

/**
 * A RECONCILIAÇÃO DE ÓRFÃOS — a terceira mitigação obrigatória de D51.
 *
 * Órfão = cupom criado POR ESTE PAINEL cujo registro de auditoria não existe.
 * D51 tirou a tabela local, então não há linha nossa para consultar depois: a
 * única forma de saber que um desconto existe sem trilha é cruzar a conta do
 * Stripe com a `AdminAuditLog`, e essa varredura é o que este bloco dispara.
 *
 * ⚠️ ISTO LISTA, NÃO CORRIGE. Reconciliação automática é DIV5, fora do escopo
 * por decisão: apagar sozinho um cupom que "parece" órfão é destruir cobrança
 * com base em heurística. A ação oferecida é investigar — abrir o cupom no
 * dashboard do Stripe, onde dá para ver quem resgatou e decidir com o dado na
 * frente.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELE SAIU DE DENTRO DA SEÇÃO E VIROU CLIENTE
 *
 * Ele morava aninhado em `CouponsSection`, que vive sob
 * `<Suspense key={recorte}>` em `planos/page.tsx`. Consequência medida: cada
 * clique de "Próxima", cada troca de filtro e cada `router.refresh()` depois de
 * criar um cupom remontava a árvore e disparava uma VARREDURA NOVA na conta do
 * Stripe — a mesma cota de rate limit que o checkout dos clientes pagantes usa.
 * Paginar cinco vezes custava cinco varreduras para responder a mesma pergunta.
 *
 * Aqui ele é um componente de CLIENTE montado em `page.tsx`, irmão da fronteira
 * de suspense e fora da `key`. Como a posição na árvore não muda, o React nunca
 * o remonta: a varredura acontece UMA vez por carga de página, e navegar pelo
 * recorte deixa de custar rede.
 *
 * ⚠️ E ele continua APARECENDO sozinho, sem botão de "procurar". A mitigação de
 * D51 é a tela MOSTRAR o órfão — uma busca que só acontece se alguém clicar não
 * mitiga nada, porque órfão é justamente o que ninguém sabe que existe.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * `varreduraCompleta: false` MUDA O SIGNIFICADO DE UMA LISTA VAZIA
 *
 * A varredura tem teto de páginas; quando bate no teto, "zero órfãos" quer dizer
 * "zero entre os que examinei", não "não há". Por isso o bloco APARECE mesmo sem
 * órfão nenhum quando a varredura ficou incompleta — é a única mentira que uma
 * tela de reconciliação não pode contar.
 */

/* ── Os dois tipos de órfão, e a diferença é de GRAVIDADE ─────────────────── */

/**
 * O que cada tipo é, o que ele custa e o que a pessoa faz com ele.
 *
 * Achatar os dois num bloco só (o que esta tela fazia) manda investigar com a
 * mesma urgência duas coisas de gravidade oposta: um desconto que alguém pode
 * estar resgatando AGORA e um resto de criação que ninguém consegue resgatar.
 * Quem trata os dois igual acaba tratando o primeiro como o segundo.
 */
const TIPO_UI = {
  sem_trilha: {
    titulo: "Desconto resgatável sem registro de quem criou",
    explicacao:
      "O Stripe confirmou a criação e a gravação da trilha falhou: é um desconto ATIVO que ninguém registrou, e alguém pode estar resgatando agora. Confira quem já resgatou e decida se fecha a porta.",
    acao: "Investigar no Stripe",
    Icone: ShieldAlert,
  },
  sem_codigo: {
    titulo: "Cupom sem código de resgate (limpeza)",
    explicacao:
      "A criação parou no meio: o cupom nasceu e o código não. Ninguém consegue resgatar — não há o que digitar no checkout —, então não é risco de cobrança. É lixo na conta, e some apagando o cupom no Stripe.",
    acao: "Abrir no Stripe para limpar",
    Icone: Trash2,
  },
} as const;

export function CouponsOrfaos({ modo }: { modo: StripeKeyMode }) {
  const [estado, setEstado] = useState<
    | { fase: "carregando" }
    | { fase: "erro"; mensagem: string }
    | { fase: "pronto"; orfaos: OrphanCouponRow[]; varreduraCompleta: boolean }
  >({ fase: "carregando" });

  /*
   * A varredura roda UMA vez por montagem, e a guarda é o que garante isso.
   *
   * Em desenvolvimento o React monta, desmonta e remonta todo efeito
   * (StrictMode) — sem a trava, a primeira coisa que este componente faria seria
   * cobrar duas varreduras do Stripe, que é o defeito que ele veio corrigir.
   */
  const jaBuscou = useRef(false);
  useEffect(() => {
    if (jaBuscou.current) return;
    jaBuscou.current = true;

    let vivo = true;
    void listOrphanCoupons().then((resultado) => {
      if (!vivo) return;
      setEstado(
        resultado.ok
          ? { fase: "pronto", ...resultado.data }
          : { fase: "erro", mensagem: resultado.error },
      );
    });
    return () => {
      vivo = false;
    };
  }, []);

  /*
   * Carregando não desenha NADA — nem skeleton.
   *
   * Na esmagadora maioria das visitas não há órfão, então um esqueleto que
   * aparece e some para dar lugar a nada é pulo de layout anunciando ausência.
   * Era a razão do `fallback={null}` da versão em `<Suspense>`, e continua
   * valendo.
   */
  if (estado.fase === "carregando") return null;

  if (estado.fase === "erro") {
    // Falha aqui NÃO derruba a lista de cupons: é um bloco a mais, com um aviso
    // seu. Silenciar seria pior que a lista vazia — a tela ficaria idêntica ao
    // caso "está tudo em ordem", que é a conclusão oposta.
    return (
      <Alert variant="default" className="border-warning/40">
        <ShieldAlert aria-hidden className="text-warning-strong" />
        <AlertTitle as="h2">Não foi possível conferir os cupons órfãos</AlertTitle>
        <AlertDescription>
          {estado.mensagem} Enquanto isso, esta tela não consegue afirmar que não
          há desconto ativo sem registro.
        </AlertDescription>
      </Alert>
    );
  }

  const { orfaos, varreduraCompleta } = estado;
  if (orfaos.length === 0 && varreduraCompleta) return null;

  const semTrilha = orfaos.filter((o) => o.tipo === "sem_trilha");
  const semCodigo = orfaos.filter((o) => o.tipo === "sem_codigo");

  /*
   * A COR do bloco segue o pior caso presente, e não a existência de órfão.
   *
   * Vermelho é o registro de "há dinheiro solto"; uma conta que só tem restos de
   * criação parcial não está nesse estado, e pintá-la de vermelho gasta o alarme
   * numa tarefa de limpeza. Quem vê vermelho toda semana por causa de faxina
   * para de olhar para o vermelho que importa.
   */
  const grave = semTrilha.length > 0;

  return (
    <section
      aria-labelledby="cupons-orfaos-titulo"
      // `/10` e não `/5`: a 5% o bloco fica quase indistinguível do fundo no
      // tema claro, e este é o bloco que avisa sobre desconto sem trilha.
      className={`flex flex-col gap-4 rounded-lg border p-4 ${
        grave ? "border-danger/40 bg-danger/10" : "border-warning/40 bg-surface-warning"
      }`}
    >
      <h3
        id="cupons-orfaos-titulo"
        className={`flex items-center gap-2 text-label uppercase ${
          grave ? "text-danger" : "text-warning-strong"
        }`}
      >
        <ShieldAlert aria-hidden className="size-4" strokeWidth={2} />
        Cupons sem registro de auditoria
      </h3>

      <p className="max-w-2xl text-small text-text-2">
        Um cupom órfão é um cupom criado por este painel cujo registro de
        auditoria não foi gravado. Não existe correção automática: confira cada um
        no Stripe e decida o que fazer.
      </p>

      {!varreduraCompleta && (
        // `bg-surface-warning` (token OPACO do DS) e não `bg-warning/10`: quando
        // o bloco está vermelho, um segundo fundo com alfa empilhava âmbar sobre
        // vermelho sobre `--bg` e o texto `--warning-strong` caía para 4,37:1 no
        // tema claro (mínimo 4,5). O token opaco dá 5,34:1 no claro e 8,14:1 no
        // escuro, e é o mesmo fundo de aviso das outras três telas.
        <p className="rounded-md border border-warning/40 bg-surface-warning px-3 py-2 text-small text-warning-strong">
          A varredura parou no teto de páginas do Stripe. Existem cupons que NÃO
          foram examinados — o que está listado aqui vale “entre os que deu para
          olhar”, não “no total”.
        </p>
      )}

      {/*
        Dois grupos, e o resgatável vem PRIMEIRO. A ordem é a da urgência: quem
        abre esta tela precisa ver o desconto solto antes da faxina.
      */}
      {semTrilha.length > 0 && (
        <GrupoDeOrfaos tipo="sem_trilha" orfaos={semTrilha} modo={modo} />
      )}
      {semCodigo.length > 0 && (
        <GrupoDeOrfaos tipo="sem_codigo" orfaos={semCodigo} modo={modo} />
      )}
    </section>
  );
}

/* ── Um grupo (um tipo de órfão) ──────────────────────────────────────────── */

function GrupoDeOrfaos({
  tipo,
  orfaos,
  modo,
}: {
  tipo: OrphanCouponRow["tipo"];
  orfaos: OrphanCouponRow[];
  modo: StripeKeyMode;
}) {
  const { titulo, explicacao, acao, Icone } = TIPO_UI[tipo];

  return (
    <div className="flex flex-col gap-2">
      <h4 className="flex items-center gap-2 text-small font-semibold text-text">
        <Icone
          aria-hidden
          className={`size-4 shrink-0 ${
            tipo === "sem_trilha" ? "text-danger" : "text-warning-strong"
          }`}
          strokeWidth={2}
        />
        {titulo}
        {/* A contagem no título, não só o comprimento da lista: "3" a mais de um
            tipo e "1" do outro é a informação que decide por onde começar. */}
        <span className="font-normal text-muted">
          ({orfaos.length === 1 ? "1 cupom" : `${orfaos.length} cupons`})
        </span>
      </h4>

      <p className="max-w-2xl text-small text-text-2">{explicacao}</p>

      <ul className="flex flex-col gap-2">
        {orfaos.map((orfao) => (
          <li
            key={orfao.couponId}
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              {/*
                ⚠️ `promotionCode` é anulável, e o `null` NÃO é buraco na tela.

                Um órfão `sem_codigo` não tem código nenhum — é literalmente o
                que o define. Renderizar o campo cru deixava a linha começando
                com um vazio, que se lê como "código em branco" (um cupom
                resgatável com nome vazio) em vez de "não chegou a existir
                código". São conclusões opostas sobre risco.
              */}
              {orfao.promotionCode !== null ? (
                <span className="break-all font-mono text-small font-medium text-text">
                  {orfao.promotionCode}
                </span>
              ) : (
                <span className="text-small font-medium text-muted">
                  Sem código de resgate
                </span>
              )}
              <span className="text-xs text-muted">
                {/* `break-all`: um id do Stripe é um token contíguo de ~28
                    caracteres sem espaço nem hífen — a única classe de texto que
                    estoura o card a 375px (medido no `TableCell`). */}
                <span className="break-all font-mono">{orfao.couponId}</span>
                {orfao.criadoEm
                  ? ` · carimbado em ${formatarDataDoCupom(orfao.criadoEm)}`
                  : " · sem carimbo de origem"}
              </span>
            </div>
            {/* `asChild` em vez de âncora estilizada à mão: desenhar uma variante
                de botão que o DS não tem é como o painel ganha um quinto jeito
                de fazer o mesmo alvo. */}
            <Button asChild variant="secondary" size="lg">
              <a
                href={urlDoCupomNoStripe(orfao.couponId, modo)}
                target="_blank"
                rel="noreferrer noopener"
              >
                {acao}
                <ExternalLink aria-hidden className="size-4" strokeWidth={1.5} />
                {/* Fora do contexto visual da linha, "Investigar no Stripe" ×4
                    é indistinguível numa lista de links de leitor de tela. O
                    identificador é o código quando existe e o id quando não. */}
                <span className="sr-only">
                  {" — "}
                  {orfao.promotionCode ?? `cupom ${orfao.couponId}`}, abre em nova
                  aba
                </span>
              </a>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Endereço do cupom no dashboard do Stripe.
 *
 * O segmento `/test` não é opcional: o dashboard mantém dois espaços separados,
 * e o mesmo id não existe nos dois. Sem ele, quem estiver com chave de teste
 * cairia num 404 do Stripe e concluiria que o órfão não existe — a conclusão
 * exatamente oposta à que este bloco veio dar.
 */
export function urlDoCupomNoStripe(couponId: string, modo: StripeKeyMode): string {
  const prefixo = modo === "test" ? "test/" : "";
  return `https://dashboard.stripe.com/${prefixo}coupons/${encodeURIComponent(couponId)}`;
}
