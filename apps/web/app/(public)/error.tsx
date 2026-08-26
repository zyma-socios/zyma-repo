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
      <p className="text-text-2">
        Houve uma falha temporária. Tente novamente em alguns instantes — o
        documento e o código de verificação continuam válidos.
      </p>
      <div className="mt-2">
        <Button onClick={reset}>Tentar novamente</Button>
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
