"use client";

import { useId, useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  LEDGER_CATEGORY_LABEL,
  type LedgerCategory,
} from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { Card, CardContent } from "@repo/ui/card";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { Pagination } from "@repo/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/tabs";
import type { LancamentoNaTela } from "@/lib/actions/finance";
import { ListaDeLancamentos } from "./lista-de-lancamentos";
import { ListaDeRepasses, type RepasseNaTela } from "./lista-de-repasses";

/**
 * As movimentações do mês: lançamentos e repasses, em abas (Sprint 9, 9.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ABAS, E NÃO DOIS CARDS EMPILHADOS
 *
 * A primeira versão pôs os dois em cards separados, um embaixo do outro. Em
 * 375px isso vira uma coluna longa em que os repasses ficam abaixo da dobra
 * sempre, e a página inteira precisa ser rolada para comparar duas coisas do
 * MESMO mês. Conferência do dono em 14/08/2026: "a parte de lançamento e
 * repasses pode melhorar".
 *
 * As duas listas respondem à mesma pergunta em recortes diferentes — "o que
 * mexeu no dinheiro este mês?" —, e é exatamente esse o critério do padrão de
 * abas: conteúdo irmão, mesmo nível, raramente comparado lado a lado. O que
 * NÃO virou aba foram os dois relatórios (DFC e DRE): aqueles precisam ser
 * lidos JUNTOS, porque a divergência entre eles é a informação.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ BUSCA E PAGINAÇÃO SÃO CLIENT-SIDE, E ISSO É DELIBERADO
 *
 * O mês inteiro já veio do servidor numa leitura só (`getPainelFinanceiro`).
 * Filtrar por URL obrigaria uma ida ao servidor para reordenar um array que já
 * está na mão — e a página é `force-dynamic`, então cada ida GRAVA uma linha
 * de `finance.viewed` numa tabela append-only que ninguém pode limpar. Paginar
 * por href encheria a trilha de auditoria de ruído a cada clique.
 *
 * A régua, escrita no `Pagination`: se o servidor precisa BUSCAR outra coisa,
 * a navegação é por URL. Se ele só devolveria o mesmo dado noutra ordem, é
 * estado local. O período continua na URL — ele é o recorte compartilhável
 * entre os sócios, e esse é o propósito da aba.
 */

const POR_PAGINA = 8;

type Aba = "lancamentos" | "repasses";
type Natureza = "todas" | "RECEITA" | "CUSTO";

/** Normaliza para busca: sem acento, minúsculo. "São" acha "sao". */
function chave(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export function Movimentacoes({
  lancamentos,
  repasses,
}: {
  lancamentos: LancamentoNaTela[];
  repasses: RepasseNaTela[];
}) {
  const [aba, setAba] = useState<Aba>("lancamentos");
  const [busca, setBusca] = useState("");
  const [natureza, setNatureza] = useState<Natureza>("todas");
  const [pagina, setPagina] = useState(1);
  const buscaId = useId();
  const natId = useId();

  const termo = chave(busca.trim());

  /*
   * A busca varre o que a pessoa VÊ na linha: o rótulo da categoria (não o
   * código do enum), o motivo, o fornecedor/cliente e o valor formatado.
   * Buscar em campo invisível produz resultado que ninguém consegue explicar.
   */
  const lancFiltrados = useMemo(() => {
    return lancamentos.filter((l) => {
      if (natureza !== "todas" && l.kind !== natureza) return false;
      if (!termo) return true;
      const alvo = chave(
        [
          LEDGER_CATEGORY_LABEL[l.category as LedgerCategory] ?? l.category,
          l.description ?? "",
          l.supplier ?? "",
          (l.amountCents / 100).toFixed(2).replace(".", ","),
        ].join(" "),
      );
      return alvo.includes(termo);
    });
  }, [lancamentos, natureza, termo]);

  const repFiltrados = useMemo(() => {
    if (!termo) return repasses;
    return repasses.filter((r) =>
      chave(
        [r.partner, r.note ?? "", (r.amountCents / 100).toFixed(2).replace(".", ",")].join(" "),
      ).includes(termo),
    );
  }, [repasses, termo]);

  const filtrados = aba === "lancamentos" ? lancFiltrados : repFiltrados;
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  /*
   * ⚠️ A PÁGINA É CORRIGIDA NA RENDERIZAÇÃO, e não num efeito.
   *
   * Digitar na busca encolhe a lista, e a página 3 pode deixar de existir entre
   * duas teclas. Corrigir isso num `useEffect` mostraria uma tela vazia por um
   * quadro antes de voltar — e "sumiu tudo" é justamente a leitura errada que
   * uma busca não pode provocar. Derivar aqui não tem esse intervalo.
   */
  const paginaAtual = Math.min(pagina, totalPaginas);
  const inicio = (paginaAtual - 1) * POR_PAGINA;
  /*
   * ⚠️ CADA LISTA FATIA O SEU PRÓPRIO ARRAY, e não um `daPagina` compartilhado
   * com `as`. A primeira versão passava a mesma fatia para as duas e convertia
   * o tipo no call-site: quando a aba de repasses estava aberta, a lista de
   * lançamentos recebia repasses e explodia em `cashDate.getTime()`. O `as`
   * calou o compilador exatamente onde ele estava certo.
   */
  const lancDaPagina = lancFiltrados.slice(inicio, inicio + POR_PAGINA);
  const repDaPagina = repFiltrados.slice(inicio, inicio + POR_PAGINA);

  function trocarAba(v: string) {
    setAba(v as Aba);
    // A página não sobrevive à troca: página 3 de lançamentos não quer dizer
    // nada na lista de repasses, e herdar o número mostraria uma aba vazia.
    setPagina(1);
  }

  const filtrando = termo.length > 0 || natureza !== "todas";

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-6">
        {/*
          ⚠️ O TÍTULO NÃO PODE SUMIR SÓ PORQUE O CONTEÚDO VIROU ABA.

          Os dois cards tinham `<h2>` cada um; ao virarem abas, os dois títulos
          foram embora com eles e a MAIOR seção da página ficou sem cabeçalho
          nenhum — quem navega por headings passava direto por ela. `sr-only`
          porque a `TabsList` logo abaixo já diz visualmente do que se trata:
          repetir "Movimentações do mês" em cima das abas seria redundância
          para quem enxerga, e a ausência era silêncio para quem não enxerga.
        */}
        <h2 className="sr-only">Movimentações do mês</h2>
        <Tabs value={aba} onValueChange={trocarAba}>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/*
              ⚠️ B208 — A BARRA ESTOURAVA O CARD NO CELULAR, E O SELO ERA O QUE
              CRESCIA.

              Medido a 375px: card de 343px com `p-6` → **295px úteis**. Com
              contagem `3` sobravam +7,7px; com `128` faltavam −4,9; com `1.284`,
              −16,7. Ou seja, a tela quebrava conforme o negócio crescia — o pior
              tipo de defeito de layout, porque ele não aparece em base de teste.

              `w-full` + `flex-1 min-w-0` faz os dois gatilhos dividirem a linha
              em vez de somarem larguras naturais. ⚠️ E o `min-w-0` sozinho só
              trocaria transbordo por texto cortado: por isso os SELOS somem
              abaixo do `sm`. A contagem é um apoio à decisão de clicar, não a
              informação da aba — e no celular ela custa a largura que o rótulo
              precisa para existir inteiro.
            */}
            <TabsList className="w-full sm:w-auto">
              {/*
                A contagem fica NO gatilho: em abas, o número é metade da
                decisão de clicar — sem ele a pessoa abre "Repasses" só para
                descobrir que está vazio. É contagem da BASE, não do filtro,
                porque ela precisa fazer sentido antes de a aba abrir.
              */}
              <TabsTrigger value="lancamentos" className="min-w-0 flex-1 gap-2 sm:flex-none">
                <span className="truncate">Lançamentos</span>
                <Badge variant="neutral" className="hidden sm:inline-flex">
                  {lancamentos.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="repasses" className="min-w-0 flex-1 gap-2 sm:flex-none">
                <span className="truncate">Repasses</span>
                <Badge variant="neutral" className="hidden sm:inline-flex">
                  {repasses.length}
                </Badge>
              </TabsTrigger>
            </TabsList>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative">
                {/* O rótulo existe para o leitor de tela; quem enxerga tem o
                    ícone e o placeholder. Campo de busca sem rótulo nenhum é o
                    caso clássico de "input misterioso" no leitor. */}
                <Label htmlFor={buscaId} className="sr-only">
                  Buscar {aba === "lancamentos" ? "lançamentos" : "repasses"} do mês
                </Label>
                <Search
                  aria-hidden
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
                  strokeWidth={1.5}
                />
                <Input
                  id={buscaId}
                  type="search"
                  value={busca}
                  onChange={(e) => {
                    setBusca(e.target.value);
                    setPagina(1);
                  }}
                  placeholder={
                    aba === "lancamentos" ? "Buscar por motivo, categoria…" : "Buscar por sócio…"
                  }
                  className="h-11 w-full pl-9 sm:w-64"
                />
              </div>

              {/* O filtro de natureza só faz sentido em lançamentos: repasse é
                  sempre saída, e um seletor de uma opção só é ruído. */}
              {aba === "lancamentos" ? (
                <div className="flex items-center gap-2">
                  <Label htmlFor={natId} className="sr-only">
                    Filtrar por natureza
                  </Label>
                  <Select
                    value={natureza}
                    onValueChange={(v) => {
                      setNatureza(v as Natureza);
                      setPagina(1);
                    }}
                  >
                    <SelectTrigger id={natId} className="h-11 w-full sm:w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todas">Entradas e saídas</SelectItem>
                      <SelectItem value="RECEITA">Só entradas</SelectItem>
                      <SelectItem value="CUSTO">Só saídas</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
          </div>

          <TabsContent value="lancamentos" className="flex flex-col gap-4">
            <p className="text-small text-text-2">
              Um a um, com motivo e data. Três recargas no mesmo mês são três linhas
              — nunca uma só.
            </p>
            <ListaDeLancamentos
              lancamentos={lancDaPagina}
              vazio={
                filtrando
                  ? "Nenhum lançamento com esse filtro."
                  : "Nenhum lançamento neste mês."
              }
            />
          </TabsContent>

          <TabsContent value="repasses" className="flex flex-col gap-4">
            <p className="text-small text-text-2">
              O que já foi repassado a cada sócio. Esta tela <strong>registra</strong>, não
              calcula — a regra do repasse é do contador.
            </p>
            <ListaDeRepasses
              repasses={repDaPagina}
              vazio={
                filtrando
                  ? "Nenhum repasse com esse filtro."
                  : "Nenhum repasse registrado neste mês."
              }
            />
          </TabsContent>
        </Tabs>

        {/*
          ⚠️ MODO CALLBACK do `Pagination`, e a justificativa é a do topo deste
          arquivo: o dado já está no cliente, e paginar por URL gravaria uma
          linha de auditoria por clique.
        */}
        <Pagination
          page={paginaAtual}
          totalPages={totalPaginas}
          onPageChange={setPagina}
          label={aba === "lancamentos" ? "lançamentos" : "repasses"}
          total={filtrados.length}
          filtered={filtrando}
        />
      </CardContent>
    </Card>
  );
}
