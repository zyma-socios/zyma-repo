import { ImportarReceitaButton } from "./importar-receita-button";
import { LancamentoDialog } from "./lancamento-dialog";
import { RepasseDialog } from "./repasse-dialog";

/**
 * As três ações da aba Financeiro, juntas.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ISTO É UM COMPONENTE, E NÃO JSX SOLTO DENTRO DA PÁGINA
 *
 * A feature 9.2 ficou inteira em código morto porque a busca de receita não
 * tinha chamador, e a suíte não notava: comentar o botão deixava 838 testes
 * verdes. A trava contra isso precisa RENDERIZAR as ações — e a página é um
 * server component `async` que exige sessão, o que a torna intestável em jsdom.
 *
 * Extrair as três para cá é o que dá um alvo renderizável. A página fica com o
 * que é dela (ler o período, chamar a action, montar o cabeçalho), e o teste
 * consegue provar que os três caminhos de escrita existem na tela.
 *
 * ⚠️ Elas moram no slot `actions` do `PageHeader`, e não numa faixa solta ao
 * lado da navegação de mês: navegar e agir são gestos diferentes, e o resto do
 * painel já separa os dois assim.
 */
export function FinanceiroAcoes() {
  return (
    /*
     * Grade de duas colunas no mobile — o mesmo padrão que o detalhe do cliente
     * adotou depois da conferência do dono em 375px. A busca de receita ocupa
     * as duas porque o resultado dela é uma FRASE que nasce embaixo do botão, e
     * não caberia numa meia-coluna.
     */
    <div className="grid w-full grid-cols-2 items-start gap-2 sm:flex sm:w-auto">
      <LancamentoDialog />
      <RepasseDialog />
      <div className="col-span-2 sm:col-auto">
        <ImportarReceitaButton />
      </div>
    </div>
  );
}
