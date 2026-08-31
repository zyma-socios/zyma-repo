"use client";

import { useRef } from "react";
import { Sparkles } from "lucide-react";
import { podeVerSuperficie, type SuperficieId } from "@repo/contracts";
import { useAssistente } from "./assistant-provider";

/**
 * O BOTÃO "PEDIR AJUDA COM ISTO" (Sprint 6, feature 6.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ELE MANDA `{id, params}` E MAIS NADA — A D108 INTEIRA MORA NESTA FRASE
 *
 * A tentação, olhando um cartão que JÁ TEM o número na tela, é mandar o número
 * junto "para economizar uma query". Isso inverteria a decisão: o payload viria
 * do navegador, o servidor o repassaria ao modelo como verdade, e daria para
 * fazer a assistente confirmar um faturamento que não existe. Pior, daria para
 * injetar TEXTO no lugar do número e usar a assistente como veículo de prompt
 * injection contra ela mesma.
 *
 * Aqui vai só a REFERÊNCIA do recorte. O servidor rebusca sob o RBAC de quem
 * clicou, e é isso que faz o `AC-6.1.2` ser uma trava e não um estilo. Há teste
 * que inspeciona o corpo do POST e reprova se um número da tela viajar.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O RÓTULO ACESSÍVEL É OBRIGATÓRIO E PRÓPRIO DE CADA CARTÃO (AC-6.1.4)
 *
 * Quatro botões com "Pedir ajuda" é um leitor de tela lendo a mesma coisa
 * quatro vezes, e quem navega por eles não tem como saber qual é qual. Por isso
 * `rotulo` é prop obrigatória em vez de ter um valor padrão: um default seria
 * aceito em silêncio nos quatro lugares, e o defeito nasceria pronto.
 *
 * ⚠️ E O ÍCONE É `aria-hidden`: quem anuncia é o `aria-label` do botão. Sem
 * isso o leitor lê o nome do glifo antes do rótulo.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ DUAS RAZÕES PARA ELE NÃO RENDERIZAR, E AS DUAS SÃO SILENCIOSAS DE PROPÓSITO
 *
 * 1. O assistente está DESLIGADO para a clínica (não há provider) — o mesmo
 *    interruptor da D122 que esconde o painel. Prometer e recusar é pior que
 *    não prometer.
 * 2. O papel NÃO PODE ver a superfície (`AC-6.1.3`). Aqui vale o alerta que o
 *    próprio critério embute: esconder NÃO é proteger. A trava de verdade é o
 *    403 da rota, e o critério exige as DUAS coisas justamente porque provar só
 *    esta metade seria provar que o cliente esconde.
 *
 * ⛔ QUEM RENDERIZA NÃO ESCOLHE O PAR DE PERMISSÃO. O botão recebe o `id` e
 * pergunta ao `podeVerSuperficie`, que lê a MESMA tabela que o registro do
 * servidor. Um `podeVer` calculado por cada página espalharia o par por quatro
 * chamadas e faria esquecer o `can()` virar uma omissão silenciosa.
 */
export function AskAboutButton({
  superficie,
  params = {},
  pergunta,
  rotulo,
}: {
  /** O id da superfície. Fechado pelo tipo: id inventado não compila. */
  superficie: SuperficieId;
  /** O recorte. NUNCA os números do cartão — ver o bloco da D108 acima. */
  params?: Record<string, unknown>;
  /** A pergunta pronta que o cartão faz pela pessoa. */
  pergunta: string;
  /** O rótulo acessível DESTE cartão. Sem default, e é de propósito. */
  rotulo: string;
}) {
  const assistente = useAssistente();
  const botaoRef = useRef<HTMLButtonElement>(null);

  if (!assistente) return null;
  if (!podeVerSuperficie(assistente.memberRole, superficie)) return null;

  return (
    <button
      ref={botaoRef}
      type="button"
      aria-label={rotulo}
      onClick={() =>
        assistente.abrirCom({
          superficie: { id: superficie, params },
          pergunta,
          /* O foco volta para ESTE botão ao fechar, não para o FAB lá embaixo. */
          origem: botaoRef.current,
        })
      }
      /*
       * ⚠️ `size-8` PARA CASAR COM O SLOT DO ÍCONE DO `MetricCard` (AC-6.1.5).
       * O cabeçalho do cartão tem UMA fileira, e o botão ocupa o lugar do ícone
       * decorativo em vez de ganhar linha nova. Trocar por um botão com texto
       * empurraria o número para baixo a 375px, que é o que o critério proíbe.
       *
       * ⚠️ O ALVO DE TOQUE VEM DO `::after`, não do tamanho da caixa: 32px de
       * caixa com área clicável de 44px cumpre o mínimo de toque sem alargar o
       * cabeçalho. Encolher o `-inset-1.5` desfaz isso sem mudar nada visível.
       */
      className="group/ask relative inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors after:absolute after:-inset-1.5 after:content-[''] hover:bg-sec-container hover:text-on-sec-container focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      <Sparkles aria-hidden className="size-4" strokeWidth={1.5} />
    </button>
  );
}
