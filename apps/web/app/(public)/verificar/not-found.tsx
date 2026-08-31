import { ZymaLogo } from "@repo/ui/brand";

/**
 * 404 da verificação — o estado VAZIO/ERRO do baseline `detalhe` (feature 3.3).
 *
 * Existe em vez de cair no `app/not-found.tsx` da raiz por duas razões:
 *
 *  1. **Quem lê não tem conta.** O 404 da raiz oferece "Ir para o início" e
 *     atalhos do dashboard — botões que, para o farmacêutico, terminam em
 *     /login. Um beco depois do outro.
 *  2. **O texto precisa ser genérico de propósito** (AC-3.3.4). Ele diz a MESMA
 *     coisa para "protocolo nunca existiu", "protocolo digitado errado" e
 *     "documento emitido antes do QR" (D56, e esse caso é esperado, não é bug).
 *     ⛔ Distinguir os três confirmaria de graça quais protocolos são válidos —
 *     e a defesa desta rota contra enumeração é justamente a impossibilidade de
 *     saber isso sem acertar 128 bits.
 */
export default function VerificacaoNaoEncontrada() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 py-10">
      {/*
       * WCAG 2.4.2 (Página Intitulada, nível A) — achado do gate
       * `acessibilidade` do sprint 3.
       *
       * `not-found.tsx` NÃO aceita `export const metadata` (o Next só resolve
       * metadata em `layout` e `page`), então o HTML servido saía com o título
       * PADRÃO DA RAIZ — "Zyma | Menos tela, mais paciente", uma frase de
       * marketing que não diz nem o assunto nem o resultado. É o primeiro texto
       * que um leitor de tela anuncia ao carregar a página, e é o que fica no
       * histórico e na aba. Medido servindo: `<title>Zyma | Menos tela, mais
       * paciente</title>`.
       *
       * O `<title>` renderizado aqui é içado para o `<head>` pelo React 19.
       * ⚠️ O sufixo "| Zyma" é escrito à mão: o `template` do layout raiz só
       * alcança o `metadata` da rota, não este elemento.
       */}
      <title>Documento não encontrado | Zyma</title>
      {/* `self-start`: ver a razão medida em [protocolo]/page.tsx. Sem ele o
          SVG estica para 343px e a arte fica centralizada, desalinhada do h1. */}
      <ZymaLogo title="Zyma" className="h-7 w-auto self-start text-primary" />
      <h1 className="text-h2">Documento não encontrado</h1>
      <p className="text-text-2">
        Não localizamos nenhum documento com este código de verificação. Confira
        se o endereço foi digitado corretamente ou escaneie novamente o QR
        impresso no documento.
      </p>
      <p className="text-text-2">
        Documentos emitidos antes da adoção do código de verificação não
        aparecem aqui — a assinatura digital deles continua podendo ser conferida
        abrindo o próprio arquivo PDF em um validador ICP-Brasil.
      </p>
    </main>
  );
}
