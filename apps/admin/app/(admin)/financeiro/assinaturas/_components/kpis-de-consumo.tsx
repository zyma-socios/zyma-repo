import { ArrowRightLeft, CircleAlert, FileSignature, Layers, Wallet } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import {
  DATA_DA_PROPOSTA_CERTILLION,
  assinaturasEquivalentes,
  assinaturasExtrasPorTransferencia,
  cruzouLimiarDeAlertaGlobal,
  custoEstimadoCentavos,
  faixaDoVolume,
  formatBRL,
  proximaFaixa,
} from "@repo/contracts";
import { KpiCard, KpiGrid } from "../../../_components/kpi-card";
import { RetryButton } from "../../../clientes/_components/retry-button";
import type { AdminActionResult } from "@/lib/actions/clients";
import type { KpisDeAssinaturas } from "@/lib/actions/signatures";
import { numero, transferencia } from "./formato";

/**
 * Os KPIs do consumo de assinaturas (AC-5.2.1/5.2.3/5.2.5/5.2.6) — widget
 * SÍNCRONO e autocontido: recebe o RESULTADO da leitura (sucesso, vazio ou
 * erro) e resolve os próprios estados. A falha dele fica dentro dele — o
 * detalhe por tenant nem fica sabendo (AC-5.2.3).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ TODO NÚMERO DE DINHEIRO DESTA FAIXA É ESTIMATIVA, E A TELA DIZ SEMPRE
 *
 * A contagem é fato (soma do banco, INV-2). O CUSTO não é: sai da tabela da
 * proposta (`@repo/contracts/certillion-preco`, constante única), com
 * interpretações declaradas lá — e a fatura real da Certillion pode divergir.
 * A régua do admin proíbe número que parece exato e não é, então o rótulo
 * "estimativa" e a data da proposta acompanham o valor (AC-5.2.6), como o
 * "medido POR CHAMADA" acompanha o painel de IA.
 *
 * ⚠️ FAIXA E CUSTO SE DECIDEM PELO VOLUME **EQUIVALENTE** (assinaturas + o
 * excedente de transferência convertido) — é o volume que a fatura enxerga
 * (caso positivo item 4). Quando os dois números diferem, a tela mostra a
 * conversão em vez de esconder.
 */
export function KpisDeConsumo({
  resultado,
  periodoLabel,
  ehPeriodoCorrente,
  hardCap,
}: {
  resultado: AdminActionResult<KpisDeAssinaturas>;
  /** "agosto de 2026" — o rótulo do período exibido. */
  periodoLabel: string;
  ehPeriodoCorrente: boolean;
  /** O hard cap global lido da env (D57) — alimenta só o banner de 80%. */
  hardCap: number;
}) {
  if (!resultado.ok) {
    /*
     * O erro DESTE widget, no lugar dele — a página continua de pé e o detalhe
     * por tenant renderiza por conta própria (AC-5.2.3). Nenhum número é
     * inventado no lugar: erro é erro, não zero.
     */
    return (
      <Alert variant="destructive">
        <CircleAlert aria-hidden />
        <AlertTitle as="h2">Não foi possível carregar os indicadores</AlertTitle>
        <AlertDescription>{resultado.error}</AlertDescription>
        <div className="mt-3">
          <RetryButton />
        </div>
      </Alert>
    );
  }

  const { assinaturas, bytesTransferidos, linhasSemMedicao } = resultado.data;
  const vazio = assinaturas === 0;

  const equivalentes = assinaturasEquivalentes(assinaturas, bytesTransferidos);
  const extras = assinaturasExtrasPorTransferencia(assinaturas, bytesTransferidos);
  const faixa = faixaDoVolume(equivalentes);
  const proxima = proximaFaixa(equivalentes);

  /*
   * ⚠️ O banner do disjuntor SÓ NO PERÍODO CORRENTE, e o tempo verbal é a razão
   * (a lição do `ditoDoTeto` da aba de IA): num mês passado o cruzamento é
   * história, e um banner vermelho afirmando risco AGORA seria o defeito com o
   * tempo invertido. `role="note"`, não `alert` (B268): vem do servidor, está
   * presente desde o load — região viva anuncia MUDANÇA, e não haverá uma.
   *
   * O limiar é a MESMA função que arma o alerta ao dono no `podeAssinar`
   * (`cruzouLimiarDeAlertaGlobal`, AC-5.1.5) — um segundo `>= 0.8` escrito aqui
   * teria a mesma cara e não a mesma regra.
   */
  const globalEmRisco = ehPeriodoCorrente && cruzouLimiarDeAlertaGlobal(assinaturas, hardCap);

  return (
    <div className="flex flex-col gap-6">
      {globalEmRisco && (
        <Alert variant="destructive" role="note">
          <CircleAlert aria-hidden />
          <AlertTitle as="h2">O consumo global está perto do teto da credencial</AlertTitle>
          <AlertDescription>
            {numero(assinaturas)} de {numero(hardCap)} assinaturas do mês — 80% ou mais do
            disjuntor da instalação (<code>SIGNATURE_MONTHLY_HARD_CAP</code>, D57). No teto,{" "}
            <strong className="font-medium">novas assinaturas são recusadas para todas as
            clínicas</strong>, mesmo com franquia de plano sobrando. Ampliar plano não resolve —
            o limite é da credencial.
          </AlertDescription>
        </Alert>
      )}

      <section aria-label={`Indicadores de ${periodoLabel}`}>
        <KpiGrid columns={4}>
          <KpiCard
            label="Assinaturas no período"
            icon={FileSignature}
            value={vazio ? "Sem consumo" : numero(assinaturas)}
            valueMuted={vazio}
            /*
             * O que se conta está escrito no card porque é a INV-4 inteira:
             * quem comparar este número com uma contagem por status vai achar
             * diferença, e a diferença é o número certo.
             */
            hint={
              vazio
                ? `Nenhuma assinatura ICP-Brasil cobrada em ${periodoLabel}.`
                : "Atos cobrados — inclui tentativa com erro que já foi paga e a órfã (D84). Mês no fuso da clínica."
            }
            semComparacao="Soma direta do banco no instante da exibição."
          />

          <KpiCard
            label="Custo estimado"
            icon={Wallet}
            value={vazio ? "—" : formatBRL(custoEstimadoCentavos(equivalentes))}
            valueMuted={vazio}
            hint={
              vazio
                ? "Sem assinaturas no período — não há custo a estimar."
                : `Estimativa (${DATA_DA_PROPOSTA_CERTILLION}): ${numero(equivalentes)} equivalentes × ${formatBRL(faixa.precoCentavos)} na faixa ${faixa.nome}. A fatura real pode divergir.`
            }
          />

          <KpiCard
            label="Faixa de preço"
            icon={Layers}
            value={vazio ? "—" : `${faixa.nome} · ${formatBRL(faixa.precoCentavos)}`}
            valueMuted={vazio}
            hint={
              vazio
                ? "A faixa se decide pelo volume do mês — sem consumo, sem faixa."
                : proxima
                  ? `Faltam ${numero(proxima.faltam)} para a faixa ${proxima.faixa.nome} (${formatBRL(proxima.faixa.precoCentavos)}/assinatura).`
                  : "Última faixa da tabela da proposta — não há próxima a anunciar."
            }
            semComparacao={vazio ? undefined : `Pelo volume equivalente de ${periodoLabel}.`}
          />

          <KpiCard
            label="Transferência"
            icon={ArrowRightLeft}
            value={vazio ? "—" : transferencia(bytesTransferidos)}
            valueMuted={vazio}
            /*
             * ⚠️ PISO quando há linha cobrada sem medição: linha sem bytes soma
             * zero, e zero somado é indistinguível de "não transferiu" — mesma
             * classe do custo sem preço da aba de IA. A tela diz, em vez de
             * fingir total.
             */
            hint={
              vazio
                ? `Nenhuma transferência — não houve assinatura em ${periodoLabel}.`
                : linhasSemMedicao > 0
                  ? `Piso — ${numero(linhasSemMedicao)} de ${numero(assinaturas)} cobradas sem medição de transferência.`
                  : extras > 0
                    ? `Excedeu a franquia de 200 KB/assinatura: +${numero(extras)} ${extras === 1 ? "assinatura equivalente" : "assinaturas equivalentes"} na estimativa.`
                    : `Dentro da franquia de 200 KB por assinatura (${transferencia(assinaturas * 200 * 1024)} inclusos).`
            }
          />
        </KpiGrid>
      </section>
    </div>
  );
}
