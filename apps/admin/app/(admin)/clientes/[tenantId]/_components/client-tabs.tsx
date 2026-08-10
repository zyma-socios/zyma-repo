"use client";

import { useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/tabs";

/**
 * Navegação interna do detalhe do cliente (sprint 5).
 *
 * A crítica do dono em 06/08 foi estrutural: *"continua ainda bem fraco sendo
 * necessário scrollar para baixo e parecer um mosaico de cards sem sentido.
 * Seria interessante ser similar a própria pagina de paciente especifica"*. As
 * abas são a peça que resolve o "necessário scrollar" — sete cards empilhados
 * viram quatro superfícies, e só uma está na tela por vez.
 *
 * Molde deliberadamente igual ao de `apps/web/.../patient-tabs.tsx`, que é a
 * referência que o próprio dono nomeou: `Tabs` de `@repo/ui`, estado em `?tab=`
 * por `history.replaceState` (troca instantânea, sem round-trip de RSC) e
 * conteúdo server-rendered chegando por prop. O que NÃO se copia da ficha de
 * paciente é o conteúdo: o painel não vê dado clínico (invariante 7).
 *
 * O `?tab=` na URL não é enfeite — é acceptance criterion: a tela precisa ser
 * linkável direto numa seção, e até aqui a URL só carregava o `tenantId`. Uma
 * aba escolhida sobrevive a refresh, a compartilhamento e ao botão voltar.
 *
 * São QUATRO abas, e não as cinco que a SPEC listou como candidatas: "Custos"
 * virou uma métrica na faixa do topo mais o bloco de comparação dentro de
 * "Assinatura e cobrança". Uma aba inteira para um card só é aba magra, e a
 * régua já limita a hierarquia a dois níveis — abas são o segundo.
 */

const PADRAO = "visao-geral";

export function ClientTabs({
  visaoGeral,
  assinatura,
  capacidades,
  historico,
}: {
  visaoGeral: React.ReactNode;
  assinatura: React.ReactNode;
  capacidades: React.ReactNode;
  historico: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const abas = [
    { value: PADRAO, label: "Visão geral", node: visaoGeral },
    { value: "assinatura", label: "Assinatura e cobrança", node: assinatura },
    { value: "capacidades", label: "Capacidades", node: capacidades },
    { value: "historico", label: "Histórico", node: historico },
  ];

  const validos = abas.map((a) => a.value);
  const pedido = searchParams.get("tab") ?? PADRAO;
  // Aba inexistente (link velho, URL na mão) cai no padrão — mesma disciplina
  // dos parâmetros de lista: nunca derruba a página.
  const aba = validos.includes(pedido) ? pedido : PADRAO;

  const onChange = useCallback(
    (value: string) => {
      const qs = new URLSearchParams(searchParams);
      if (value === PADRAO) qs.delete("tab");
      else qs.set("tab", value);
      window.history.replaceState(null, "", `${pathname}${qs.size ? `?${qs}` : ""}`);
    },
    [pathname, searchParams],
  );

  return (
    <Tabs value={aba} onValueChange={onChange}>
      {/*
        Rolagem horizontal AQUI é deliberada e não é o caso do B57: aquilo era a
        navegação PRINCIPAL do painel virando tira rolável sem pista nenhuma;
        isto é um controle secundário de uma tela, com quatro rótulos curtos que
        cabem inteiros a partir de ~380px. O container é focável pelo próprio
        `TabsList` do Radix (setas navegam entre as abas).
      */}
      <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
        {abas.map((a) => (
          <TabsTrigger key={a.value} value={a.value}>
            {a.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {abas.map((a) => (
        <TabsContent key={a.value} value={a.value}>
          {a.node}
        </TabsContent>
      ))}
    </Tabs>
  );
}
