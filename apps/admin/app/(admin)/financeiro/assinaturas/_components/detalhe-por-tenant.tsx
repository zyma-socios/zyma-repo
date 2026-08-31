import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@repo/ui/table";
import { PLANS, cruzouLimiarDeAlertaGlobal } from "@repo/contracts";
import { RetryButton } from "../../../clientes/_components/retry-button";
import type { AdminActionResult } from "@/lib/actions/clients";
import type { ConsumoDeAssinaturasDoTenant } from "@/lib/actions/signatures";
import { numero } from "./formato";

/**
 * O detalhe por tenant do consumo de assinaturas (AC-5.2.1/5.2.3/5.2.7) —
 * widget SÍNCRONO e autocontido, irmão do `KpisDeConsumo`: recebe o resultado
 * da própria leitura e resolve os próprios estados. A falha dele não derruba
 * os KPIs, e vice-versa (AC-5.2.3).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O ALERTA POR TENANT (AC-5.2.7), E O QUE O SEPARA DO GLOBAL
 *
 * O selo desta tabela responde "ESTA clínica está perto do PRÓPRIO teto?" —
 * gesto que resolve: ampliar o plano dela (ou override, D46). O banner global
 * dos KPIs responde outra pergunta ("a CREDENCIAL da instalação aguenta?"),
 * com outro gesto (subir o hard cap com o contrato). O limiar dos dois é a
 * MESMA função de 80% (`cruzouLimiarDeAlertaGlobal` — aritmética inteira,
 * `usado*5 >= teto*4`): um segundo `>= 0.8` escrito aqui teria a mesma cara e
 * não a mesma regra.
 *
 * ⚠️ SELO SÓ NO PERÍODO CORRENTE — a lição do tempo verbal (`ditoDoTeto`): o
 * teto exibido é a configuração DE HOJE (não há histórico de teto), então
 * "perto do teto" sobre julho compararia o consumo de julho com o teto de
 * agora e afirmaria um risco que não existe mais. Em período passado a coluna
 * mostra "—" e a descrição da tabela diz o porquê.
 */
export function DetalhePorTenant({
  resultado,
  periodoLabel,
  ehPeriodoCorrente,
}: {
  resultado: AdminActionResult<ConsumoDeAssinaturasDoTenant[]>;
  periodoLabel: string;
  ehPeriodoCorrente: boolean;
}) {
  if (!resultado.ok) {
    return (
      <Alert variant="destructive">
        <CircleAlert aria-hidden />
        <AlertTitle as="h2">Não foi possível carregar o consumo por cliente</AlertTitle>
        <AlertDescription>{resultado.error}</AlertDescription>
        <div className="mt-3">
          <RetryButton />
        </div>
      </Alert>
    );
  }

  const linhas = resultado.data;
  const titulo = "Consumo por cliente";
  const descricao = ehPeriodoCorrente
    ? "Atos cobrados de cada clínica no mês, contra o teto vigente do plano (ou da exceção)."
    : "Atos cobrados de cada clínica no período. O teto exibido é a configuração de hoje — não há histórico de teto, então a comparação de alerta só vale no mês corrente.";

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle as="h2" className="text-h3">
          {titulo}
        </CardTitle>
        <p className="text-small text-text-2">{descricao}</p>
      </CardHeader>
      <CardContent>
        {linhas.length === 0 ? (
          /* Estado vazio com texto PRÓPRIO (AC-5.2.3) — nunca uma tabela de zeros. */
          <p className="text-small text-text-2">
            Nenhuma clínica teve assinatura cobrada em {periodoLabel}.
          </p>
        ) : (
          <Table label={titulo}>
            <TableCaption>{descricao}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Cliente</TableHead>
                <TableHead from="sm">Plano</TableHead>
                <TableHead numeric>Assinaturas</TableHead>
                <TableHead numeric>Teto vigente</TableHead>
                <TableHead>Situação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {linhas.map((linha) => (
                <TableRow key={linha.tenantId}>
                  <TableCell mobile="primary">{linha.nome}</TableCell>
                  {/* Fora do card do mobile (B56): o plano é meta de contexto,
                      e o card precisa caber em consumo + teto + situação. */}
                  <TableCell mobile="hidden" from="sm" label="Plano">
                    {linha.plano ? (PLANS[linha.plano]?.name ?? linha.plano) : "—"}
                  </TableCell>
                  <TableCell numeric label="Assinaturas">
                    {numero(linha.assinaturas)}
                  </TableCell>
                  <TableCell numeric label="Teto vigente">
                    {linha.teto === null ? (
                      <span className="text-muted" title="Entitlement 'unlimited' — sem teto numérico">
                        sem teto
                      </span>
                    ) : (
                      <>
                        {numero(linha.teto)}
                        {linha.porExcecao ? (
                          /* A origem do número importa: exceção por tenant (D46)
                             prevalece sobre o plano, e quem audita precisa ver. */
                          <span className="ml-1 text-xs text-muted">· exceção</span>
                        ) : null}
                      </>
                    )}
                  </TableCell>
                  <TableCell label="Situação">
                    <SituacaoDoTenant linha={linha} ehPeriodoCorrente={ehPeriodoCorrente} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * O selo de aproximação do próprio teto (AC-5.2.7).
 *
 * Três estados com selo e um sem: `no teto` (consumo ≥ teto — a próxima
 * assinatura desta clínica será recusada), `perto do teto` (≥ 80%), `sem teto
 * resolvido` (teto 0 = fail-closed do resolvedor: clínica sem assinatura
 * ativa consumindo — o gate recusaria, então consumo aqui merece olhar). Fora
 * disso, "—": selo permanente em toda linha viraria papel de parede e o alerta
 * deixaria de alertar.
 */
function SituacaoDoTenant({
  linha,
  ehPeriodoCorrente,
}: {
  linha: ConsumoDeAssinaturasDoTenant;
  ehPeriodoCorrente: boolean;
}) {
  if (!ehPeriodoCorrente) {
    return (
      <span className="text-muted" title="O teto é a configuração de hoje; o alerta só vale no mês corrente">
        —
      </span>
    );
  }
  if (linha.teto === null) return <span className="text-muted">—</span>;
  if (linha.teto === 0) {
    return <Badge variant="warning">sem teto resolvido</Badge>;
  }
  if (linha.assinaturas >= linha.teto) {
    return <Badge variant="danger">no teto</Badge>;
  }
  if (cruzouLimiarDeAlertaGlobal(linha.assinaturas, linha.teto)) {
    return <Badge variant="warning">perto do teto</Badge>;
  }
  return <span className="text-muted">—</span>;
}
