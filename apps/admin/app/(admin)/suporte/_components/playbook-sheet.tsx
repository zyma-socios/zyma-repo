"use client";

import { useMemo, useState } from "react";
import { BookOpen, Check, Copy, Lock, Search } from "lucide-react";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@repo/ui/sheet";
import { PLAYBOOK, type SintomaDoPlaybook } from "@/lib/playbook";

/**
 * O PLAYBOOK TÉCNICO, na tela de quem responde (Sprint 15).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE UMA GAVETA, E NÃO UMA PÁGINA
 *
 * O roteiro é consultado **enquanto** se escreve a resposta, não antes. Uma
 * página própria tiraria a pessoa do chamado — ela perderia o texto digitado ou
 * abriria outra aba e voltaria sem o contexto. A gaveta cobre parte da tela e
 * fecha com Esc, deixando a conversa onde estava.
 *
 * ⚠️ E ELA VIVE NOS DOIS LUGARES: na fila (`/suporte`) e no chamado
 * (`/suporte/[id]`). Um componente só, dois call-sites — a fila é onde a pessoa
 * começa o turno, e o chamado é onde ela está quando a dúvida aparece. Pôr só na
 * fila devolveria o problema que este sprint existe para resolver, com outro
 * nome: o roteiro estaria a uma navegação de distância.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * AS TRÊS DECISÕES DE INTERAÇÃO
 *
 * 1. **`<details>` nativo**, e não um acordeão controlado. Ele é operável por
 *    teclado sem escrever nada, tem semântica de divulgação de graça, e
 *    sobrevive a `Ctrl+F` do navegador — que é como as pessoas de fato procuram
 *    num texto longo. Um acordeão em `useState` só acrescentaria estado.
 * 2. **Busca por sintoma, não por palavra-chave nossa.** Filtra o texto que o
 *    CLIENTE escreveria ("não gerou o texto"), porque é ele que chega no
 *    chamado. Há uma trava garantindo que nenhum sintoma esteja escrito no
 *    nosso jargão.
 * 3. **Botão de copiar em cada resposta.** É o gesto real: ler, copiar, adaptar,
 *    enviar. Sem ele a pessoa seleciona um parágrafo com o mouse dentro de uma
 *    gaveta que rola — que é onde a maioria desiste e improvisa.
 */
export function PlaybookSheet() {
  const [busca, setBusca] = useState("");

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return PLAYBOOK;
    return PLAYBOOK.filter((s) =>
      `${s.oQueOClienteDiz} ${s.resumo}`.toLowerCase().includes(termo),
    );
  }, [busca]);

  return (
    <Sheet>
      <SheetTrigger asChild>
        {/* `h-11` no celular: o piso de toque do painel é 44px nos dois eixos. */}
        <Button type="button" variant="secondary" size="md" className="h-11 sm:h-10">
          <BookOpen aria-hidden className="size-4" strokeWidth={1.5} />
          Playbook
        </Button>
      </SheetTrigger>

      {/*
        ⚠️ A LARGURA PADRÃO DO `Sheet` É 17rem — ela foi calibrada para a
        NAVEGAÇÃO mobile, que é uma lista de seis links. Texto de roteiro em
        272px quebra em duas ou três palavras por linha e vira ilegível.
        `sm:w-[38rem]` dá ~65 caracteres por linha, que é a medida de leitura; no
        celular o `max-w-[85vw]` do primitivo continua mandando.
      */}
      <SheetContent side="right" className="w-[22rem] gap-0 p-0 sm:w-[38rem]">
        <SheetHeader className="border-b border-border px-5 pb-4 pt-5">
          <SheetTitle>Playbook técnico</SheetTitle>
          <SheetDescription>
            O que conferir, o que responder e quando escalar — pelos sintomas que
            chegam no chamado. As respostas são ponto de partida:{" "}
            <strong className="font-medium text-text-2">adapte ao tom da conversa</strong>{" "}
            antes de enviar.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-4 px-5 py-4">
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              strokeWidth={1.5}
            />
            <Input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Procure pelo que o cliente disse"
              aria-label="Procurar sintoma"
              className="pl-9"
            />
          </div>

          {visiveis.length === 0 ? (
            /*
              ⚠️ O VAZIO DIZ O QUE FAZER. "Nenhum resultado" deixaria a pessoa
              parada com o cliente esperando; o roteiro não cobre tudo, e o
              caminho quando não cobre é escalar — que é informação, não desculpa.
            */
            <p className="text-small text-text-2">
              Nenhum sintoma com esse termo. O roteiro não cobre tudo — se o caso
              não estiver aqui, escale em vez de improvisar.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {visiveis.map((s) => (
                <li key={s.id}>
                  <Sintoma sintoma={s} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Sintoma({ sintoma }: { sintoma: SintomaDoPlaybook }) {
  return (
    <details className="group rounded-md border border-border bg-surface-2">
      {/* `min-h-11` porque o resumo é o alvo de toque que abre o bloco. */}
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-md px-3 py-2.5 text-small font-medium text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
        <span>{sintoma.oQueOClienteDiz}</span>
        <span
          aria-hidden
          className="shrink-0 text-caption text-muted transition-transform group-open:rotate-90"
        >
          ▸
        </span>
      </summary>

      <div className="flex flex-col gap-4 border-t border-border px-3 py-3.5">
        <p className="text-small text-text-2">{sintoma.resumo}</p>

        {sintoma.primeiroEngano ? (
          /*
            ⚠️ `role="note"` e não `alert`: isto é conteúdo parentético que está
            na tela desde a abertura do bloco, não um evento. Região viva
            assertiva anunciaria o parágrafo inteiro a cada bloco aberto (B268).
          */
          <div
            role="note"
            className="rounded-md bg-surface-warning px-3 py-2.5 text-caption text-warning-strong"
          >
            <strong className="font-semibold">O engano mais comum: </strong>
            {sintoma.primeiroEngano}
          </div>
        ) : null}

        <Bloco titulo={`Conferir — ${sintoma.onde}`}>
          <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-caption text-text-2">
            {sintoma.conferir.map((passo) => (
              <li key={passo}>{passo}</li>
            ))}
          </ol>
        </Bloco>

        <Bloco titulo="Causas e resposta">
          <ul className="flex flex-col gap-3">
            {sintoma.causas.map((c) => (
              <li key={c.causa} className="rounded-md border border-border bg-surface p-3">
                <p className="text-caption font-semibold text-text">{c.causa}</p>
                <p className="mt-1 text-caption text-muted">{c.sinal}</p>
                <Resposta texto={c.resposta} exigeODono={c.exigeODono} />
              </li>
            ))}
          </ul>
        </Bloco>

        <div className="grid gap-3 sm:grid-cols-2">
          <Bloco titulo="Você resolve">
            <Lista itens={sintoma.suporteFazSozinho} />
          </Bloco>
          <Bloco titulo="Precisa do dono">
            <Lista itens={sintoma.exigeODono} />
          </Bloco>
        </div>

        <Bloco titulo="Escale quando">
          <Lista itens={sintoma.quandoEscalar} />
        </Bloco>
      </div>
    </details>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-overline uppercase text-muted">{titulo}</h3>
      {children}
    </section>
  );
}

function Lista({ itens }: { itens: readonly string[] }) {
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-4 text-caption text-text-2">
      {itens.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </ul>
  );
}

/**
 * O texto pronto, com o gesto que vem depois de lê-lo.
 *
 * ⚠️ O RÓTULO É "COPIAR", E ISSO MUDOU. A primeira versão dizia "Copiar e
 * adaptar", para lembrar que resposta colada crua soa a robô. O dono pediu só
 * "Copiar" — e está certo por um motivo que eu não tinha visto: a ressalva
 * aparecia em DEZESSETE botões, e instrução repetida dezessete vezes deixa de
 * ser lida. Ela subiu uma vez para o topo da gaveta, onde é lida uma vez e vale
 * para todas.
 */
function Resposta({ texto, exigeODono }: { texto: string; exigeODono?: true }) {
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch {
      /*
       * Sem clipboard (permissão negada, contexto inseguro) o texto continua
       * selecionável — o botão falha em silêncio em vez de acusar um erro que
       * a pessoa não pode resolver no meio de um atendimento.
       */
    }
  }

  return (
    <div className="mt-2.5 flex flex-col gap-2">
      <p className="whitespace-pre-line rounded-md bg-surface-2 p-2.5 text-caption text-text">
        {texto}
      </p>

      {exigeODono ? (
        /*
          ☠️ B347 — SEM BOTÃO, E O AVISO NO LUGAR DELE.

          Esta resposta promete devolução e prazo, e o mesmo sintoma diz que
          isso exige o dono. Oferecer o botão de copiar aqui era pedir para a
          pessoa fazer exatamente o que as duas listas mandam não fazer — e
          entre ler duas listas e clicar no botão que a tela oferece, o clique
          ganha sempre.

          ⚠️ O TEXTO FICA VISÍVEL de propósito. Escondê-lo faria a pessoa
          escrever o dela na hora, provavelmente pior; o que ele precisa é de
          uma trava antes do envio, não de censura.
        */
        <p
          role="note"
          className="flex items-start gap-2 rounded-md bg-surface-warning px-2.5 py-2 text-caption text-warning-strong"
        >
          <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} />
          <span>
            <strong className="font-semibold">Alinhe com o dono antes de enviar.</strong> Esta
            resposta compromete devolução e prazo — por isso ela não vem com botão de copiar.
          </span>
        </p>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={copiar}
          className="h-11 self-start sm:h-9"
        >
          {copiado ? (
            <Check aria-hidden className="size-4" strokeWidth={1.75} />
          ) : (
            <Copy aria-hidden className="size-4" strokeWidth={1.5} />
          )}
          {copiado ? "Copiado" : "Copiar"}
        </Button>
      )}
    </div>
  );
}
