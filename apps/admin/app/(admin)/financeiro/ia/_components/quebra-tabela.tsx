import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@repo/ui/alert";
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
import { estadoDoCusto, tokensDaQuebra, type QuebraDeConsumo } from "@repo/contracts";
import { numero, reaisDeMicros } from "./formato";

/**
 * Uma quebra do consumo — por tipo de chamada ou por modelo (AC-7.1.1/7.1.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A COLUNA DE CUSTO TEM TRÊS RESPOSTAS, E SÓ UMA DELAS É UM NÚMERO
 *
 * Por linha, e não só no total: um mês pode ter o `scribe` com preço cadastrado
 * e o `assistant` sem, e um cabeçalho dizendo "custo indisponível" sobre a tela
 * inteira mentiria sobre a primeira. A decisão é do `estadoDoCusto`, que é puro
 * e testado — a tela só escolhe a frase.
 *
 *   · `sem_consumo`  → não chega aqui: a linha não existe se não houve chamada.
 *   · `indisponivel` → **"—"** com a explicação embaixo. ⛔ Nunca R$ 0,00: o
 *     custo somado é 0 por falta de régua, não por falta de gasto, e os TOKENS
 *     continuam visíveis porque são a medição que sobreviveu.
 *   · `parcial`      → o número, marcado como PISO, dizendo quantas chamadas
 *     ficaram de fora. Sem isso ele passa por total.
 *   · `ok`           → o número.
 */
export function QuebraTabela({
  titulo,
  descricao,
  rotuloDaChave,
  linhas,
  rotuloDaLinha = (l) => l.chave,
  vazio,
}: {
  titulo: string;
  descricao: string;
  /** O cabeçalho da primeira coluna ("Tipo", "Modelo"). */
  rotuloDaChave: string;
  linhas: QuebraDeConsumo[];
  /** Como a chave crua vira texto — traduz `kind`, passa modelo direto. */
  rotuloDaLinha?: (linha: QuebraDeConsumo) => string;
  /** O que dizer quando não há linha nenhuma. */
  vazio: string;
}) {
  const semPrecoNoTodo = linhas.reduce((n, l) => n + l.chamadasSemPreco, 0);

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
          <p className="text-small text-text-2">{vazio}</p>
        ) : (
          <>
            {/*
              ⚠️ O aviso vem ANTES da tabela, não depois.

              Quem lê um número decide antes de chegar ao rodapé. Um "parte
              destas chamadas não tinha preço" embaixo da tabela chega tarde: a
              pessoa já leu o total e já formou a conta. Mesma razão de os dois
              alertas do `api-cost-block.tsx` ficarem acima das colunas.

              `role="note"` e não o `role="alert"` padrão do primitivo (B268):
              isto vem do servidor e está presente desde o load. Região viva
              anuncia MUDANÇA; conteúdo que já estava lá interromperia a leitura
              da página sem motivo.
            */}
            {semPrecoNoTodo > 0 ? (
              <Alert variant="warning" role="note" className="mb-4">
                <TriangleAlert aria-hidden />
                <AlertDescription>
                  {semPrecoNoTodo === 1
                    ? "1 chamada deste período aconteceu sem preço cadastrado para o modelo dela"
                    : `${numero(semPrecoNoTodo)} chamadas deste período aconteceram sem preço cadastrado para o modelo delas`}
                  {" — os tokens estão medidos, o custo delas não. "}
                  Cadastrar o preço agora <strong className="font-medium">não</strong> recalcula o
                  passado: o custo é carimbado no instante da chamada.
                </AlertDescription>
              </Alert>
            ) : null}

            <Table label={titulo}>
              <TableCaption>{descricao}</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>{rotuloDaChave}</TableHead>
                  <TableHead numeric>Custo</TableHead>
                  <TableHead numeric>Chamadas</TableHead>
                  {/* Fora do card e fora da tabela estreita: é o número de
                      diagnóstico, e quem varre a lista está atrás do custo. */}
                  <TableHead numeric from="xl">
                    Tokens
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {linhas.map((linha) => {
                  const estado = estadoDoCusto(linha);
                  return (
                    <TableRow key={linha.chave}>
                      <TableCell mobile="primary">{rotuloDaLinha(linha)}</TableCell>
                      <TableCell numeric label="Custo">
                        {estado === "indisponivel" ? (
                          <span className="text-muted" title="Sem preço cadastrado no período">
                            —
                          </span>
                        ) : (
                          <>
                            <span className="tabular-nums">{reaisDeMicros(linha.custoMicros)}</span>
                            {estado === "parcial" ? (
                              <span className="block text-xs font-normal text-muted">
                                piso · {numero(linha.chamadasSemPreco)} sem preço
                              </span>
                            ) : null}
                          </>
                        )}
                      </TableCell>
                      <TableCell numeric label="Chamadas">
                        {numero(linha.chamadas)}
                      </TableCell>
                      <TableCell numeric mobile="hidden" from="xl" label="Tokens">
                        {numero(tokensDaQuebra(linha))}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </>
        )}
      </CardContent>
    </Card>
  );
}
