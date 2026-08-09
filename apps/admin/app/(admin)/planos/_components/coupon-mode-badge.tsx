import { FlaskConical, TriangleAlert } from "lucide-react";
import { Badge } from "@repo/ui/badge";
import type { StripeKeyMode } from "@repo/contracts";

/**
 * O selo do MODO DA CHAVE do Stripe — o componente mais importante da seção.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELE NÃO É UM CHIP
 *
 * A `page_structure` da 4.2 justifica o componente com uma frase só: "o modo
 * tem que ser impossível de não ver antes de criar cupom". Os dois erros que ele
 * previne não custam igual:
 *
 *   - achar que é TESTE e ser LIVE → desconto real numa conta real, aplicado no
 *     checkout de clientes reais, e sem rollback (D51: não há tabela local; o
 *     Stripe é a verdade). É dinheiro que sai.
 *   - achar que é LIVE e ser TESTE → alguém monta uma promoção que não desconta
 *     nada e descobre pela reclamação do cliente.
 *
 * O primeiro é irreversível, o segundo é constrangedor. Daí a assimetria
 * deliberada do desenho: `live` é ALARME (superfície `--danger` inteira, tinta
 * `--on-danger`, ícone de aviso e o texto dizendo o que acontece), `test` é
 * INFORMAÇÃO destacada (tinta de `info`, ícone de laboratório). Nenhum dos dois
 * é o `neutral` cinza — um chip cinza ao lado de um título é exatamente o que o
 * olho aprende a ignorar depois da terceira visita à tela.
 *
 * Cor + FORMA + TEXTO nos dois ramos (regra do DS): quem não distingue vermelho
 * de azul lê "Modo real"; quem usa leitor de tela ouve a mesma coisa, porque o
 * texto é real e não `aria-label` de ícone.
 *
 * ⚠️ SEM `role="status"`, e a ausência é decisão. O selo é conteúdo PERMANENTE
 * da tela, e região viva só anuncia o que muda DEPOIS de ela existir no DOM —
 * então o `role` não daria anúncio nenhum na carga. Daria, sim, dois efeitos
 * ruins: a seção fica sob um `<Suspense key={recorte}>` que remonta a cada troca
 * de filtro (o selo seria relido a cada clique, treinando a pessoa a ignorá-lo),
 * e o mesmo selo aparece dentro do diálogo — duas regiões vivas idênticas no ar
 * ao mesmo tempo. O anúncio no momento que importa vem do `DialogDescription` do
 * `coupon-editor`, que o Radix associa ao diálogo e o leitor de tela lê na
 * abertura, uma vez.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ O RAMO `live` NÃO TEM CAMINHO DE EXECUÇÃO HOJE
 *
 * `lib/env.ts:52-62` recusa o boot com chave `sk_live_`/`rk_live_` (finding Y1),
 * e relaxar essa recusa é decisão de D8 — checklist de go-live, fora deste
 * sprint. Ou seja: nenhum clique nesta base produz o ramo vermelho hoje.
 *
 * É por isso que este componente é PURO (recebe `modo` por prop, não lê env) e
 * tem teste próprio cobrindo os dois lados — `test/cupons-modo-badge.test.tsx`,
 * na mesma linha do que `test/stripe-modo-da-chave.test.ts` faz com
 * `stripeKeyMode`. Um ramo que só existe em produção e nunca foi renderizado é
 * um ramo que ninguém sabe se funciona, e este é o que avisa sobre dinheiro.
 */
export function CouponModeBadge({ modo }: { modo: StripeKeyMode }) {
  if (modo === "live") {
    return (
      <Badge
        // Superfície cheia, não a variante tingida a 12% do `danger` do Badge —
        // a variante é para status de linha de tabela, e aqui o objetivo é o
        // oposto de discreto. Os dois tokens são do DS e já vêm pareados para
        // contraste nos dois temas (`--danger` / `--on-danger`, DS §7).
        //
        // `whitespace-normal` + `rounded-md` desfazem duas escolhas do Badge que
        // só valem para texto curto: a base dele é `whitespace-nowrap`, e com
        // esta frase inteira isso empurraria a página para fora da tela a 375px
        // (a frase não cabe em nenhuma largura de celular). Um selo que causa
        // scroll horizontal não é "impossível de não ver" — é impossível de ler.
        // O raio cheio vira `md` porque pílula com duas linhas fica torta.
        className="items-start gap-1.5 whitespace-normal rounded-md bg-danger px-3 py-1.5 text-left text-label text-on-danger [&_svg]:mt-0.5"
      >
        <TriangleAlert aria-hidden strokeWidth={2.5} />
        {/*
          Caixa-alta SÓ nas duas palavras que precisam saltar. A frase inteira em
          maiúsculas perde o contorno das palavras e lê mais devagar — o oposto
          do que se quer no único aviso da tela sobre dinheiro. O PESO do alerta
          já vem da superfície `--danger` cheia, não da caixa da fonte.
        */}
        <span>
          <strong className="uppercase tracking-wide">Modo real</strong> — cupom
          desconta dinheiro de verdade
        </span>
      </Badge>
    );
  }

  return (
    <Badge
      variant="info"
      // Mesma quebra de linha do ramo `live`, pelo mesmo motivo: a frase não
      // cabe numa linha a 375px, e o `whitespace-nowrap` do Badge produziria
      // scroll horizontal na página inteira.
      className="items-start gap-1.5 whitespace-normal rounded-md px-3 py-1.5 text-left text-label [&_svg]:mt-0.5"
    >
      <FlaskConical aria-hidden strokeWidth={2} />
      <span>Modo de teste — nenhuma cobrança real é afetada</span>
    </Badge>
  );
}
