"use client";

import { useEffect } from "react";
import { Button } from "@repo/ui/button";
import { ZymaLogo } from "@repo/ui/brand";

/**
 * Estado de ERRO das rotas públicas — `(public)/p/[token]` e
 * `(public)/verificar/[protocolo]`.
 *
 * ☠️ NASCEU DE UM ACHADO DO GATE `testar-sistema:falhas` (F2), e o achado não
 * foi "faltou um arquivo": foi que a **D67 AFIRMAVA que este estado já existia**,
 * apontando o `not-found.tsx`. `not-found.tsx` NÃO é error boundary — ele cobre
 * `notFound()`, não exceção. O inventário do gate encontrou `error.tsx` só em
 * `(app)` e `(app)/suporte`, nada cobrindo `(public)`, e nenhum
 * `global-error.tsx`. Cobertura declarada sem existir é pior que cobertura
 * ausente: a próxima sessão lê a decisão e acredita.
 *
 * 🔴 Quem cai aqui não tem conta e não tem para onde ir. O 404 da raiz oferece
 * atalhos do dashboard, que para o farmacêutico terminam em /login — por isso
 * esta tela não oferece navegação, só tentar de novo.
 *
 * ⚠️ E não vaza diagnóstico: `error.message` pode carregar detalhe de banco ou
 * de infraestrutura, e esta é a superfície mais exposta do produto. O `digest`
 * é o identificador opaco que o Next gera para correlacionar com o log do
 * servidor — é o que se mostra, e só ele.
 */
export default function ErroPublico({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // O relato completo vai para o servidor; a tela não o exibe.
    console.error("[public] falha ao renderizar rota pública", error.digest);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 py-10">
      {/*
       * WCAG 2.4.2 (Página Intitulada, nível A) — achado do gate
       * `acessibilidade` do sprint 3.
       *
       * `error.tsx` é Client Component e por definição não pode exportar
       * `metadata`. Sem isto o título servido E o título depois da hidratação
       * eram "Zyma | Menos tela, mais paciente" (medido nos dois momentos) —
       * a frase de marketing do produto sobre uma tela de FALHA. Quem usa
       * leitor de tela ouve isso ao carregar e não fica sabendo que deu erro
       * até chegar no h1.
       *
       * O `<title>` renderizado aqui é içado para o `<head>` pelo React 19.
       * ⚠️ Sufixo "| Zyma" à mão: o `template` do layout raiz não alcança este
       * elemento, só o `metadata` da rota.
       */}
      <title>Não foi possível carregar esta página | Zyma</title>
      {/* `self-start`: ver a razão medida em verificar/[protocolo]/page.tsx.
          Sem ele o SVG estica para 343px e a arte fica centralizada. */}
      <ZymaLogo title="Zyma" className="h-7 w-auto self-start text-primary" />
      <h1 className="text-h2">Não foi possível carregar esta página</h1>
      {/*
        * ☠️ ESTE TEXTO AFIRMAVA O QUE NÃO PODIA SABER — achado G4 do gate
        * `testar-sistema:falhas`, e é a classe do B432 dentro do arquivo criado
        * para fechar outro achado do mesmo gate.
        *
        * Ele dizia "Houve uma falha temporária… o documento e o código de
        * verificação continuam válidos". Esta tela renderiza EXATAMENTE quando a
        * consulta ao banco NÃO aconteceu: não se sabe se o documento existe, se
        * é válido, nem se a falha é temporária.
        *
        * 🔴 E o agravante: o papel agora manda "Confira a situação em: <url>"
        * (D68). Quem obedecer durante uma indisponibilidade recebia daqui uma
        * afirmação MAIS FORTE do que aquela que a D68 acabou de tirar do papel.
        *
        * A redação nova só diz o que esta tela de fato sabe: que ela não
        * conseguiu carregar. Nada sobre o documento.
        */}
      {/*
        * ⚠️ SEGUNDA PASSADA na mesma redação, achado G4/🔵 do gate de segurança.
        * A versão anterior ainda tinha duas pressuposições da mesma família:
        *
        *  · "consultar ESTE documento" — o artigo definido pressupõe que o
        *    documento existe, e esta tela dispara IGUAL para protocolo válido e
        *    para protocolo inventado. (Não é oráculo justamente por disparar
        *    igual nos dois; mas continua afirmando o que não sabe.)
        *  · "impressos no papel" — verdadeiro para /verificar, FALSO para
        *    /p/[token], que este mesmo boundary cobre. Quem abre um link
        *    compartilhado não tem papel nenhum.
        */}
      <p className="text-text-2">
        Não conseguimos fazer esta consulta agora. Tente novamente em alguns
        instantes.
      </p>
      <p className="text-text-2">
        Se o problema continuar, fale com a clínica que enviou o link ou o
        documento.
      </p>
      <div className="mt-2">
        {/*
          ⚠️ `max-w-full whitespace-normal` NÃO é enfeite — é o que segura a
          1.4.4 (Redimensionar Texto) e a 1.4.10 (Reflow) nesta tela. Medido
          pelo gate `acessibilidade` (3ª rodada), servindo, com o texto a 200%
          (raiz 32px), com a falha de pé:

            sem estas classes   botão 360px contra 311px de coluna (375px de
                                tela) → documento vai a scrollWidth 392 e a
                                PÁGINA ganha rolagem horizontal. A 320px é
                                pior: 392 contra 320, e 72px do único controle
                                da tela ficam fora da viewport.
            com elas            botão 311px (375) e 256px (320); scrollWidth
                                volta a 375 e a 320, rolagem some, rótulo
                                inteiro visível.

          A causa é o `whitespace-nowrap` do `Button` (DS §2.1) somado ao
          padding em `rem`: os dois dobram junto com o texto, e "Tentar
          novamente" deixa de caber na coluna que sobra depois do `px-4`.
          ⚠️ Zero mudança visual a 100%: medido 180×44 antes e depois.
          O `tailwind-merge` do `cn()` é quem troca o `nowrap` pelo `normal`;
          escrever a classe direto no DOM não vence a do componente.
        */}
        <Button onClick={reset} className="max-w-full whitespace-normal">
          Tentar novamente
        </Button>
      </div>
      {error.digest ? (
        <p className="text-sm text-text-2">
          Se o problema persistir, informe este código ao suporte da clínica:{" "}
          <code className="font-mono">{error.digest}</code>
        </p>
      ) : null}
    </main>
  );
}
