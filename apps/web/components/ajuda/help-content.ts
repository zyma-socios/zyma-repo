/**
 * Conteúdo da página de Ajuda (Épico 16, Bloco 5.2): dados puros, sem JSX,
 * para que a página fique só com a montagem visual. Linguagem de consultório:
 * nada de jargão de software. Regra do repo: nenhum travessão em texto de UI.
 */

export interface HelpStep {
  /** Nome do módulo como aparece no menu lateral. */
  module: string;
  /** Uma frase sobre para que serve o módulo. */
  summary: string;
  /** O que fazer primeiro, na ordem. */
  steps: string[];
}

export const FIRST_STEPS: HelpStep[] = [
  {
    module: "Agenda",
    summary: "O dia da clínica, por profissional.",
    steps: [
      "Abra a agenda e confira o dia de hoje antes de qualquer coisa.",
      "Clique em um horário vazio para marcar: escolha o paciente, o tipo de consulta e o profissional.",
      "Chegou o paciente? Marque a presença. O atendimento sai do papel e vira consulta.",
      "Precisa acompanhar a agenda no celular? Assine o feed de calendário em Ajustes e veja tudo no app que você já usa.",
    ],
  },
  {
    module: "Pacientes",
    summary: "A lista de quem passa pela clínica, organizada em quadro.",
    steps: [
      "Cadastre o paciente com nome, telefone e data de nascimento. O resto pode vir depois.",
      "Arraste o cartão do paciente entre as colunas conforme ele avança (primeiro contato, em acompanhamento, e por aí vai).",
      "As colunas são suas: renomeie, crie novas ou mude a ordem em Ajustes.",
      "Abra o cartão para ver histórico, encontros anteriores e documentos emitidos.",
    ],
  },
  {
    module: "Encontros",
    summary: "Consulta, procedimento, exame ou anotação livre — tudo vai para o prontuário.",
    steps: [
      "Escolha o tipo: consulta grava e a IA rascunha; procedimento, exame e personalizado você digita.",
      "Comece pela agenda ou pela ficha do paciente.",
      "Com o consentimento do paciente, ligue a gravação e atenda normalmente.",
      "Ao terminar, o sistema devolve um rascunho organizado (queixa, história, conduta).",
      "Leia, corrija o que for preciso e aprove. Só depois de aprovado o texto entra no prontuário.",
      "Prefere digitar? O modo manual está sempre disponível, com ou sem franquia de gravação.",
    ],
  },
  {
    module: "Documentos",
    summary: "Atestados, receitas e pedidos de exame emitidos pela clínica.",
    steps: [
      "Emita a partir da consulta: o paciente e a data já vêm preenchidos.",
      "Confira o texto com calma antes de gerar. Documento emitido não se edita.",
      "Baixe o PDF ou envie para o paciente.",
      "Se a clínica tiver certificado ICP, você pode assinar digitalmente na hora de emitir.",
    ],
  },
  {
    module: "Financeiro",
    summary: "Contas a receber, contas a pagar, repasses e recibos.",
    steps: [
      "Antes de lançar qualquer coisa, cadastre suas contas em Ajustes (caixa, banco, maquininha) com o saldo inicial correto.",
      "Confira as categorias de receita e despesa e ajuste ao vocabulário da clínica.",
      "Configure o repasse de cada profissional (percentual ou valor fixo) para o cálculo sair sozinho.",
      "No dia a dia, marque como recebido o que entrou e como pago o que saiu. O resto o painel resolve.",
    ],
  },
];

export interface GlossaryEntry {
  term: string;
  definition: string;
}

export const FINANCE_GLOSSARY: GlossaryEntry[] = [
  {
    term: "Previsto",
    definition:
      "O que está combinado mas ainda não entrou nem saiu do caixa: a consulta agendada que será cobrada, o aluguel que vence semana que vem. Serve para enxergar o mês antes de ele acontecer.",
  },
  {
    term: "Realizado",
    definition:
      "O dinheiro que efetivamente mudou de mãos, com data de pagamento registrada. Um lançamento previsto vira realizado no momento em que você marca como recebido ou pago.",
  },
  {
    term: "Saldo consolidado",
    definition:
      "A soma de todas as contas que não estão arquivadas: saldo inicial de cada conta mais tudo o que foi realizado nela. É o quanto a clínica tem hoje, não o quanto vai ter.",
  },
  {
    term: "Recebido no período",
    definition:
      "Só o que foi realizado dentro das datas que você escolheu no filtro. Muda conforme o período selecionado.",
  },
  {
    term: "A receber",
    definition:
      "O que está previsto e ainda não foi recebido. Inclui o que já venceu (em atraso) e o que ainda vai vencer. Não entra no saldo consolidado, porque ainda não é dinheiro em caixa.",
  },
  {
    term: "Repasse",
    definition:
      "A parte do profissional em cada atendimento. Pode ser um percentual (por exemplo, 60% da consulta) ou um valor fixo por consulta. O cálculo é automático a cada recebimento.",
  },
  {
    term: "Base bruta e base líquida do repasse",
    definition:
      "Bruta: o percentual incide sobre o valor cheio da consulta. Líquida: incide sobre o valor já descontada a taxa de cartão da conta que recebeu. Na base líquida a taxa é dividida entre clínica e profissional; na bruta ela fica toda com a clínica.",
  },
  {
    term: "Taxa de cartão em bps",
    definition:
      "A taxa da maquininha é cadastrada em pontos-base (bps) para não perder centavos no arredondamento. Cem bps equivalem a 1%. Então 349 bps são 3,49% e 250 bps são 2,5%.",
  },
  {
    term: "Líquido",
    definition:
      "O valor do lançamento menos a taxa de cartão da conta que recebeu. É o que de fato pinga na conta da clínica. Em contas sem taxa cadastrada, líquido e bruto são iguais.",
  },
  {
    term: "Excluir e estornar",
    definition:
      "Excluir só vale para lançamento previsto que ainda não aconteceu: some da lista, sem deixar rastro financeiro. Estornar é para o que já foi realizado: cria o movimento contrário, zera o efeito no saldo e mantém a trilha das duas operações. Dinheiro que já entrou ou saiu se estorna, não se apaga.",
  },
  {
    term: 'Categoria "system"',
    definition:
      "Categoria criada pelo próprio sistema para amarrar rotinas internas (repasses, taxas, estornos). Você pode renomear para o vocabulário da casa, mas não pode remover: sem ela os lançamentos automáticos ficariam órfãos.",
  },
  {
    term: "Arquivar e excluir conta",
    definition:
      "Arquivar tira a conta da lista do dia a dia e do saldo consolidado, mas preserva todo o histórico dela nos relatórios. Excluir só é possível enquanto a conta nunca teve lançamento. Na dúvida, arquive.",
  },
  {
    term: "Transferência entre contas",
    definition:
      "Mover dinheiro do caixa para o banco, ou da maquininha para a conta corrente, não é receita nem despesa: é o mesmo dinheiro trocando de lugar dentro da clínica. Por isso transferências não aparecem no fluxo de caixa e não mexem no saldo consolidado.",
  },
];

export interface FaqItem {
  question: string;
  /** Cada item vira um parágrafo. */
  answer: string[];
}

export const FAQ: FaqItem[] = [
  {
    question: "O recibo do sistema substitui a nota fiscal?",
    answer: [
      "Não. O recibo comprova o pagamento entre a clínica e o paciente, e serve para a organização interna e para o paciente guardar.",
      "A NFS-e continua sendo emitida no portal da sua prefeitura, conforme a obrigação fiscal da clínica. Um não substitui o outro.",
    ],
  },
  {
    question: "Emiti um atestado com erro. Como corrijo?",
    answer: [
      "Documento emitido é imutável: não dá para editar nem apagar, porque a trilha do que foi entregue ao paciente precisa ficar íntegra.",
      "Para corrigir, emita um novo documento com a informação certa e entregue esse ao paciente. Os dois ficam no histórico, com data e hora, e fica claro qual veio depois.",
    ],
  },
  {
    question: "Quem enxerga o quê dentro do sistema?",
    answer: [
      "Profissional de saúde: agenda, pacientes, consultas, prontuário e documentos dos seus atendimentos.",
      "Recepção: agenda, cadastro de pacientes e a parte financeira do atendimento. Não abre prontuário nem conteúdo clínico.",
      "Gestão: usuários, cobrança, financeiro e os números da clínica. Vê que a consulta aconteceu e quanto ela custou, mas não lê o que foi registrado na consulta.",
      "Essa separação é aplicada no servidor, não só escondendo botões na tela.",
    ],
  },
  {
    question: "Acabou minha franquia de consultas com inteligência artificial. E agora?",
    answer: [
      "A franquia de gravações do plano zera no primeiro dia de cada mês, sem precisar pedir nada.",
      "Enquanto ela não renova, você continua atendendo normalmente pelo modo manual: o prontuário é digitado e vale exatamente igual.",
      "Se a franquia acaba todo mês antes do tempo, o caminho é mudar de plano em Ajustes, na área de cobrança.",
    ],
  },
  {
    question: "Como funciona o link do feed de calendário?",
    answer: [
      "O feed permite ver a agenda da clínica no Google Agenda, no Apple Calendário ou em qualquer app que aceite assinatura de calendário.",
      "O endereço é um link secreto: quem tiver o link vê os compromissos, sem precisar de senha. Trate como se fosse uma chave.",
      "Se o link vazar, ou alguém sair da equipe, gere um novo em Ajustes. O antigo para de funcionar na hora e basta reassinar nos aparelhos.",
    ],
  },
  {
    question: "Posso mudar as colunas do quadro de pacientes?",
    answer: [
      "Pode. Os estágios do quadro são configuráveis: crie, renomeie, reordene ou desative conforme o fluxo da sua clínica.",
      "No dia a dia, é só arrastar o cartão do paciente de uma coluna para a outra. A mudança fica registrada no histórico dele.",
    ],
  },
  {
    question: "Perdi a gravação no meio da consulta. O que acontece?",
    answer: [
      "O que já foi gravado até ali é aproveitado e vira rascunho normalmente.",
      "Complete o que faltou direto no rascunho antes de aprovar. Nada entra no prontuário sem a sua revisão.",
    ],
  },
];
