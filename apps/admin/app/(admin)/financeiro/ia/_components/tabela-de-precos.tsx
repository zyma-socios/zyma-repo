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
import type { PrecoDeIaNaTela } from "@/lib/actions/ai";

/**
 * O histórico de preços por modelo (AC-7.1.3 / AC-7.1.6).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ NÃO EXISTE BOTÃO DE EDITAR NEM DE APAGAR NESTA TABELA, e a ausência é o
 * desenho — não escopo cortado.
 *
 * `AiCallUsage.costMicros` é carimbado na escrita (D110), então mexer numa linha
 * daqui não reescreve o passado. O que ela reescreveria é o que ESTA TELA afirma
 * sobre o passado: o relatório de julho continuaria com o número certo enquanto
 * a régua que o produziu virou outra coisa, e ninguém teria como reconstruir a
 * conta. Preço se ACRESCENTA, com vigência.
 *
 * O banco impõe a mesma coisa por baixo — o `zyma_admin` tem `SELECT, INSERT` e
 * nem `UPDATE` nem `DELETE`. ⚠️ Não escreva "a garantia é do GRANT": ela é das
 * duas coisas, e é por isso que existe um teste para cada lado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A COLUNA "COTAÇÃO" DIZ SE O NÚMERO FOI BUSCADO OU DIGITADO
 *
 * É a lição do B244 aplicada a outro campo. Sem ela, uma cotação vinda do Banco
 * Central e uma digitada por alguém às pressas são a MESMA linha na tela — e a
 * diferença entre as duas é exatamente a auditabilidade do preço que saiu delas.
 *
 * E a DATA aparece junto, sempre: o PTAX só sai em dia útil, então a cotação
 * quase nunca é do dia do cadastro. Mostrar o valor sem o dia é a mesma omissão
 * que o `CompanyCashBalance` já resolveu mostrando a data da observação ao lado
 * do saldo.
 */
const DIA = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * Micros por milhão de tokens → "R$ 15,00 / Mtok".
 *
 * ⚠️ Formatado em REAIS por milhão, e não por token: por token o número tem sete
 * zeros depois da vírgula e ninguém consegue comparar dois modelos de relance —
 * que é a única coisa que se faz nesta tabela.
 */
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
function porMTok(micros: number): string {
  return BRL.format(micros / 1_000_000);
}

export function TabelaDePrecos({ precos }: { precos: PrecoDeIaNaTela[] }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle as="h2" className="text-h3">
          Preços por modelo
        </CardTitle>
        <p className="text-small text-text-2">
          Quanto a Zyma paga por milhão de tokens, e desde quando. Preço se acrescenta — o que já
          valeu continua aqui, porque é ele que explica o custo de um mês fechado.
        </p>
      </CardHeader>
      <CardContent>
        {precos.length === 0 ? (
          <p className="text-small text-text-2">
            Nenhum preço cadastrado ainda. Enquanto não houver, as chamadas continuam sendo medidas
            em tokens e o custo delas fica indisponível — nunca R$ 0,00.
          </p>
        ) : (
          <Table label="Preços de modelo de IA" zebra>
            <TableCaption>
              Preço por milhão de tokens de cada modelo, por vigência, com a cotação usada para
              converter do dólar quando houve. A tabela é append-only: não há como editar nem apagar
              uma linha.
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Modelo</TableHead>
                <TableHead>Vigência</TableHead>
                <TableHead numeric>Entrada</TableHead>
                <TableHead numeric>Saída</TableHead>
                <TableHead numeric from="xl">
                  Cache (escrita / leitura)
                </TableHead>
                <TableHead from="xl">
                  Cotação
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {precos.map((p) => (
                <TableRow key={p.id}>
                  <TableCell mobile="primary">
                    <span className="font-medium text-text">{p.model}</span>
                    <span className="mt-0.5 block text-xs font-normal text-muted">{p.provider}</span>
                  </TableCell>
                  <TableCell label="Vigência">
                    <span className="tabular-nums">desde {DIA.format(p.effectiveFrom)}</span>
                  </TableCell>
                  <TableCell numeric label="Entrada">
                    <span className="tabular-nums">{porMTok(p.inputMicrosPerMTok)}</span>
                  </TableCell>
                  <TableCell numeric label="Saída">
                    <span className="tabular-nums">{porMTok(p.outputMicrosPerMTok)}</span>
                  </TableCell>
                  <TableCell numeric mobile="hidden" from="xl" label="Cache">
                    <span className="tabular-nums">
                      {porMTok(p.cacheWriteMicrosPerMTok)} / {porMTok(p.cacheReadMicrosPerMTok)}
                    </span>
                  </TableCell>
                  <TableCell mobile="hidden" from="xl" label="Cotação">
                    <Cotacao preco={p} />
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
 * A cotação de uma linha — valor, DIA e ORIGEM, ou a ausência dita por extenso.
 *
 * ⚠️ "Preço em real" não é o mesmo que "cotação desconhecida", e por isso a
 * ausência tem texto em vez de um traço. Um traço aqui faria alguém procurar a
 * cotação que faltou; a verdade é que ela não era necessária.
 */
function Cotacao({ preco }: { preco: PrecoDeIaNaTela }) {
  if (preco.usdToBrl === null) {
    return <span className="text-small text-muted">informado em real</span>;
  }

  const buscada = preco.usdToBrlSource === "ptax";
  return (
    <span className="flex flex-col gap-1">
      <span className="tabular-nums">
        US$ 1 = {preco.usdToBrl.toLocaleString("pt-BR", { minimumFractionDigits: 4 })}
      </span>
      <span className="flex flex-wrap items-center gap-1.5">
        {/*
          ⚠️ O MESMO `variant` PARA AS DUAS ORIGENS, e a igualdade é deliberada.

          Digitar a cotação é um caminho PREVISTO e legítimo — o `AC-7.1.5`
          existe justamente para o dia em que o Banco Central não responde. Um
          selo amarelo em "digitada" transformaria o plano B previsto em defeito
          aos olhos de quem lê, e no mês seguinte alguém evitaria cadastrar preço
          num dia de indisponibilidade para não "sujar" a tabela.

          O que precisa ser diferente entre as duas linhas é a PALAVRA, não a
          cor. Quem audita quer saber a origem; não há origem errada.
        */}
        <Badge variant="neutral">{buscada ? "Banco Central" : "digitada"}</Badge>
        {preco.usdToBrlDate ? (
          <span className="text-xs text-muted tabular-nums">
            de {DIA.format(preco.usdToBrlDate)}
          </span>
        ) : null}
      </span>
    </span>
  );
}
