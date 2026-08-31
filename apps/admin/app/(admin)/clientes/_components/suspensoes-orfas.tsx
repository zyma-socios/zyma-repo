"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ExternalLink, ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import type { StripeKeyMode } from "@repo/contracts";
import {
  listOrphanPausedSubscriptions,
  type SuspensaoOrfaRow,
} from "@/lib/actions/suspension";

/**
 * PAUSADO NO STRIPE SEM SUSPENSÃO REGISTRADA — a metade que faltava da B83.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE BLOCO EXISTE PARA MOSTRAR
 *
 * Suspender uma clínica são duas escritas: pausar a cobrança no Stripe e gravar
 * a suspensão no nosso banco. A metade *"Stripe pausou, banco falhou"* já tinha
 * cobertura (`tenant.suspension_partial`, desde 11/08). **A oposta não tinha
 * nenhuma**: o `subscriptions.update` APLICOU e a resposta se perdeu — timeout,
 * queda —, o `catch` devolveu 502 e o banco ficou intocado.
 *
 * Desfecho: **cobrança pausada no Stripe, nenhum registro nosso**. A clínica usa
 * o produto de graça por tempo indeterminado, e até este bloco existir **nenhuma
 * tela sabia** — não há linha nossa para consultar, porque o que falhou foi
 * justamente escrever a linha.
 *
 * ⚠️ E ele pega um segundo caso que a B83 não nomeia: a **reativação que não
 * chegou ao Stripe**. O cruzamento é contra as suspensões ABERTAS, então uma
 * clínica que voltou e continua pausada lá também aparece aqui.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ISTO LISTA, NÃO CORRIGE — e a decisão é a mesma da reconciliação de cupons
 *
 * Retomar sozinho uma cobrança que "parece" órfã é mexer no dinheiro de um
 * cliente com base em heurística: pode ser uma pausa legítima feita à mão no
 * dashboard, e a diferença entre as duas não está em lugar nenhum que este
 * código consiga ler. A ação oferecida é INVESTIGAR — abrir a assinatura no
 * Stripe, onde dá para ver o histórico e decidir com o dado na frente.
 *
 * ⚠️ **Aparece sozinho, sem botão de "procurar"**, pelo mesmo motivo que o de
 * cupons: uma busca que só acontece se alguém clicar não mitiga nada, porque
 * órfã é justamente a que ninguém sabe que existe.
 *
 * ⚠️ **Varredura incompleta muda o significado de uma lista vazia.** "Não achei
 * nada" e "não olhei tudo" são respostas diferentes, e confundi-las é a única
 * mentira que uma tela de reconciliação não pode contar.
 */
export function SuspensoesOrfas({ modo }: { modo: StripeKeyMode }) {
  const [estado, setEstado] = useState<
    | { fase: "carregando" }
    | { fase: "erro"; mensagem: string }
    | { fase: "pronto"; orfas: SuspensaoOrfaRow[]; varreduraCompleta: boolean; examinadas: number }
  >({ fase: "carregando" });

  /*
   * A varredura roda UMA vez por montagem, e a guarda é o que garante isso: em
   * desenvolvimento o React monta, desmonta e remonta todo efeito (StrictMode),
   * e sem a trava a primeira coisa que este bloco faria seria cobrar duas
   * varreduras da conta do Stripe — a mesma cota que o checkout dos clientes
   * pagantes divide com o painel.
   */
  const jaBuscou = useRef(false);
  useEffect(() => {
    if (jaBuscou.current) return;
    jaBuscou.current = true;

    let vivo = true;
    void listOrphanPausedSubscriptions().then((resultado) => {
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
   * Carregando não desenha NADA — nem esqueleto. Na esmagadora maioria das
   * visitas não há órfã, e um esqueleto que aparece e some para dar lugar a nada
   * é pulo de layout anunciando ausência.
   */
  if (estado.fase === "carregando") return null;

  if (estado.fase === "erro") {
    /*
     * Falha aqui NÃO derruba a lista de clientes: é um bloco a mais, com aviso
     * próprio. Silenciar seria pior que a lista vazia — a tela ficaria idêntica
     * ao caso "está tudo em ordem", que é a conclusão oposta.
     */
    return (
      <Alert variant="default" className="border-warning/40">
        <ShieldAlert aria-hidden className="text-warning-strong" />
        <AlertTitle as="h2">Não foi possível conferir as suspensões</AlertTitle>
        <AlertDescription>
          {estado.mensagem} Enquanto isso, esta tela não consegue afirmar que não
          há clínica com a cobrança pausada sem registro.
        </AlertDescription>
      </Alert>
    );
  }

  const { orfas, varreduraCompleta, examinadas } = estado;
  if (orfas.length === 0 && varreduraCompleta) return null;

  return (
    <section
      aria-labelledby="suspensoes-orfas-titulo"
      /*
       * Vermelho, e não âmbar: cada linha aqui é uma clínica **usando o produto
       * sem ser cobrada**. Diferente do bloco de cupons — que tem um caso grave e
       * um de faxina —, aqui não há versão leve do achado.
       */
      className="flex flex-col gap-4 rounded-lg border border-danger/40 bg-danger/10 p-4"
    >
      <h3
        id="suspensoes-orfas-titulo"
        className="flex items-center gap-2 text-label uppercase text-danger"
      >
        <ShieldAlert aria-hidden className="size-4" strokeWidth={2} />
        Cobrança pausada sem suspensão registrada
      </h3>

      <p className="max-w-2xl text-small text-text-2">
        Estas assinaturas estão com a cobrança pausada no Stripe e não têm
        suspensão aberta no nosso banco — a clínica está usando o produto sem ser
        cobrada. Também aparece aqui a clínica que foi reativada e cuja cobrança
        não voltou. Não existe correção automática: confira cada uma no Stripe.
      </p>

      {!varreduraCompleta && (
        /*
         * `bg-surface-warning` (token OPACO do DS) e não `bg-warning/10`: sobre o
         * fundo vermelho deste bloco, um segundo fundo com alfa empilha âmbar
         * sobre vermelho sobre `--bg` e derruba o contraste do texto abaixo do
         * mínimo. É a mesma correção que o bloco de cupons já carrega.
         */
        <p className="rounded-md border border-warning/40 bg-surface-warning px-3 py-2 text-small text-warning-strong">
          A varredura parou no teto de páginas do Stripe, depois de examinar{" "}
          {examinadas} assinatura(s). Existem assinaturas que <strong>não</strong>{" "}
          foram examinadas — o que está listado vale “entre as que deu para
          olhar”, não “no total”.
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {orfas.map((orfa) => (
          <li
            key={orfa.stripeSubId}
            className="flex flex-col gap-2 rounded-md border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-small font-semibold text-text">
                {orfa.nome ?? "Cliente do Stripe sem clínica correspondente"}
              </p>
              {/*
                ⚠️ O caso sem nome é ACHADO, não ruído: uma assinatura pausada
                cujo cliente não casa com nenhuma organização nossa é ainda mais
                estranha que a órfã comum, e escondê-la por não ter rótulo seria
                perder justamente o caso mais grave.
              */}
              <p className="text-xs tabular-nums text-muted">
                {orfa.stripeSubId} · status {orfa.status}
                {orfa.comportamento ? ` · faturas: ${orfa.comportamento}` : ""}
                {orfa.retomaEmISO
                  ? ` · retoma em ${new Date(orfa.retomaEmISO).toLocaleDateString("pt-BR")}`
                  : ""}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {orfa.tenantId && (
                <Button asChild variant="tonal" size="sm">
                  <Link href={`/clientes/${orfa.tenantId}`}>Abrir a ficha</Link>
                </Button>
              )}
              <Button asChild variant="ghost" size="sm">
                <a
                  href={urlDaAssinaturaNoStripe(orfa.stripeSubId, modo)}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  Investigar no Stripe
                  <ExternalLink aria-hidden className="size-4" strokeWidth={1.5} />
                </a>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Endereço da assinatura no dashboard do Stripe.
 *
 * O segmento `/test` não é opcional: o dashboard mantém dois espaços separados e
 * o mesmo id não existe nos dois. Sem ele, quem estiver com chave de teste cairia
 * num 404 e concluiria que a órfã não existe — a conclusão exatamente oposta à
 * que este bloco veio dar. Mesma razão de `urlDoCupomNoStripe`.
 */
export function urlDaAssinaturaNoStripe(stripeSubId: string, modo: StripeKeyMode): string {
  const prefixo = modo === "test" ? "test/" : "";
  return `https://dashboard.stripe.com/${prefixo}subscriptions/${encodeURIComponent(stripeSubId)}`;
}
