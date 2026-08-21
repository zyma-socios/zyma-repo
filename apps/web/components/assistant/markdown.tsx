import { Fragment } from "react";
import { parseBlocos, type Bloco, type NoInline } from "./markdown-restrito";

/**
 * Desenha o markdown restrito (Sprint 4, feature 4.3 — AC-4.3.5 / AC-4.3.8).
 *
 * ☠️ NÃO EXISTE `dangerouslySetInnerHTML` AQUI, e acrescentar um seria desfazer
 * a garantia inteira. Cada nó vira um elemento React; texto vira texto. É por
 * isso que `<script>alert(1)</script>` e `<img onerror=…>` aparecem na tela como
 * os caracteres que são — não porque uma lista de limpeza os pegou, mas porque
 * não existe caminho neste arquivo que transforme string em marcação.
 */

function Inline({ nos }: { nos: readonly NoInline[] }) {
  return (
    <>
      {nos.map((no, i) => {
        switch (no.tipo) {
          case "texto":
            return <Fragment key={i}>{no.valor}</Fragment>;
          case "negrito":
            return (
              <strong key={i} className="font-bold">
                <Inline nos={no.filhos} />
              </strong>
            );
          case "italico":
            return (
              <em key={i} className="italic">
                <Inline nos={no.filhos} />
              </em>
            );
          case "codigo":
            return (
              <code
                key={i}
                className="rounded-xs bg-surface-2 px-1 py-0.5 font-mono text-[0.9em]"
              >
                {no.valor}
              </code>
            );
          case "link":
            /*
             * `rel="noopener noreferrer"` mesmo com destino já filtrado pela
             * allowlist: o link externo abre na mesma aba (sem `target`), então
             * `noopener` é cinto sobre suspensório — e `noreferrer` evita
             * mandar a URL da tela da clínica para um terceiro no Referer.
             */
            return (
              <a
                key={i}
                href={no.href}
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <Inline nos={no.filhos} />
              </a>
            );
        }
      })}
    </>
  );
}

function BlocoView({ bloco }: { bloco: Bloco }) {
  if (bloco.tipo === "lista") {
    return (
      <ul className="ml-4 list-disc space-y-0.5">
        {bloco.itens.map((item, i) => (
          <li key={i}>
            <Inline nos={item} />
          </li>
        ))}
      </ul>
    );
  }
  /* `whitespace-pre-wrap`: a quebra de linha simples que a assistente usa
     dentro de um parágrafo é intencional, e colapsá-la juntaria frases que ela
     separou. */
  return (
    <p className="whitespace-pre-wrap">
      <Inline nos={bloco.filhos} />
    </p>
  );
}

export function MarkdownRestrito({ texto }: { texto: string }) {
  const blocos = parseBlocos(texto);
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {blocos.map((bloco, i) => (
        <BlocoView key={i} bloco={bloco} />
      ))}
    </div>
  );
}
