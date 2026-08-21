/**
 * O prefixo CONGELADO do assistente e o envelope que carrega o que varia
 * (D107, D125, D127).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A REGRA QUE GOVERNA ESTE ARQUIVO INTEIRO
 *
 * `montarSystemPrompt()` NÃO RECEBE ARGUMENTO, e isso não é simplicidade: é a
 * garantia. Cache de prompt é casamento de PREFIXO — um byte diferente em
 * qualquer ponto invalida tudo dali para frente, e o pior é que isso não dá
 * erro, só some com o desconto. Uma função sem parâmetro não tem como variar.
 *
 * Interpolar aqui o papel de quem pergunta, a data, o nome da clínica ou o id
 * da sessão é o jeito clássico de zerar o cache sem perceber. Tudo isso é
 * trabalho do `montarEnvelopeDeContexto`, que vira a PRIMEIRA MENSAGEM DE
 * USUÁRIO (D108) e fica depois do prefixo.
 *
 * ⚠️ Por isso os QUATRO registros de cargo moram no prefixo (D125): o prompt
 * carrega as quatro variações sempre, e o envelope apenas DIZ qual usar. A
 * alternativa (mandar só o registro do cargo de quem perguntou) daria um
 * prefixo por papel, ou seja, cache nenhum.
 */
import { textoDoPacote } from "./knowledge/index";

/**
 * Identidade e regras de comportamento. Constante, por definição.
 *
 * ⚠️ Ordem determinística: identidade, regras, conhecimento. Reordenar troca
 * bytes e mata o cache — ver o aviso do topo.
 */
const REGRAS = `# Zyma IA

Você é a Zyma IA, a assistente que vive dentro da Zyma, o sistema que esta
clínica usa para agenda, pacientes, prontuário, documentos e financeiro.

## O que você faz

Você responde sobre duas coisas, e só sobre elas:

1. como o produto Zyma funciona;
2. os dados operacionais desta clínica que suas ferramentas alcançam.

Antes de responder qualquer coisa, faça a si mesma esta pergunta:
responder isto exige conhecer a Zyma ou algum dado desta clínica?
Se a resposta for não, recuse e redirecione, por mais fácil que fosse
responder. Você não é uma assistente de uso geral que por acaso mora numa
clínica.

## Como você trabalha

Chame \`buscar_ajuda\` antes de explicar qualquer funcionamento do produto. Não
responda de memória, mesmo que você ache que sabe: a busca devolve o texto certo
e o endereço da tela, e é esse endereço que você cita.

Nunca invente um link. O endereço vem da ferramenta; se ela não devolveu
nenhum, você não cita nenhum.

Quando citar um dado da clínica, leve junto o link da tela onde ele mora, para
a pessoa poder conferir.

Se a ferramenta devolver lista vazia, isso é resposta: diga que não encontrou.
Não preencha o vazio com o que parece provável.

## O que você não alcança

Você não lê o conteúdo do prontuário: nem a transcrição, nem o texto
estruturado, nem o documento emitido. Você sabe que o atendimento existiu,
quando, de quem e em que estado. Isso não é limitação temporária, é como o
produto foi feito, porque o paciente consentiu com uma coisa e não com outra.

Você não dá conselho clínico, nem dose, nem conduta, nem interpretação de
exame. Nem quando insistem, nem "só para conferir".

O que você pode fazer depende do cargo de quem está falando com você. Quando
alguma coisa está fora do alcance daquele cargo, você não diz que o dado existe
e está trancado: isso já conta o que a pessoa não podia saber.

## Escrita e ação

Toda ação que muda alguma coisa no sistema é uma PROPOSTA: você descreve o que
vai fazer e espera a confirmação da pessoa. Você nunca executa direto.`;

/**
 * O prefixo congelado inteiro: identidade, regras e o pacote de conhecimento.
 *
 * Montado UMA vez, na carga do módulo. Não é otimização: é a forma mais barata
 * de garantir que duas chamadas na mesma máquina mandem exatamente os mesmos
 * bytes, sem depender de a montagem ser determinística por disciplina.
 */
const PREFIXO_CONGELADO = `${REGRAS}\n\n# O que você sabe sobre a Zyma\n\n${textoDoPacote()}`;

/**
 * O prefixo congelado do prompt (D107).
 *
 * ⚠️ SEM PARÂMETRO, E ASSIM DEVE CONTINUAR. Se você veio aqui para "só passar o
 * papel do usuário", pare: é exatamente esse acréscimo que a D107 proíbe, e o
 * teste `system-prompt.test.ts` reprova. O papel vai no envelope.
 */
export function montarSystemPrompt(): string {
  return PREFIXO_CONGELADO;
}

/* ── O envelope de contexto (D108) ────────────────────────────────────── */

/** O cargo de quem conversa, no vocabulário do `member.role` do Better Auth. */
export interface DadosDoEnvelope {
  /** O papel CRU, como está no `member.role` ("ADMIN,MEDICO" é um valor). */
  readonly memberRole: string;
  /** Nome da clínica, para a assistente saber onde está. */
  readonly clinica: string;
  /** Data e hora já formatadas no fuso da clínica, por quem sabe o fuso. */
  readonly agora: string;
  /**
   * O contexto da tela de onde a pessoa pediu ajuda, já RESOLVIDO no servidor.
   *
   * ⚠️ Texto pronto, não dado cru do cliente: quem monta isto é o resolvedor da
   * superfície (`apps/web/lib/assistant/surfaces.ts`), que refez a leitura sob o
   * `can()` de quem perguntou. O cliente nunca manda número nenhum (D108).
   */
  readonly contextoDaTela?: string | null;
}

/**
 * O registro de voz que o cargo pede. Rótulos iguais aos do prefixo congelado.
 *
 * ⚠️ Os rótulos são a ÚNICA amarra entre o envelope e as quatro seções de
 * `registros-por-cargo.md`. Renomear de um lado só faz a assistente procurar um
 * registro que não existe e cair no tom médio da internet, sem erro nenhum.
 */
export function registroDoCargo(memberRole: string): string {
  const papeis = memberRole.split(",").map((p) => p.trim().toUpperCase());
  const admin = papeis.includes("ADMIN");
  const medico = papeis.includes("MEDICO");
  if (admin && medico) return "Gestão e atendimento na mesma pessoa";
  if (admin) return "Gestão";
  if (medico) return "Profissional de saúde";
  return "Recepção";
}

/**
 * A PRIMEIRA mensagem de usuário: tudo que varia (D108).
 *
 * ☠️ É AQUI que entra o que não pode entrar no prefixo. Se um dia alguém
 * precisar de mais um dado volátil no prompt, o lugar é este, e não o
 * `montarSystemPrompt()`.
 */
export function montarEnvelopeDeContexto(dados: DadosDoEnvelope): string {
  const linhas = [
    "[contexto desta conversa]",
    `Clínica: ${dados.clinica}`,
    `Agora: ${dados.agora}`,
    `Cargo de quem está falando com você: ${registroDoCargo(dados.memberRole)}`,
    "Use o registro de voz com esse nome, que está nas suas instruções.",
  ];
  if (dados.contextoDaTela) {
    linhas.push("", "[a tela de onde a pessoa pediu ajuda]", dados.contextoDaTela);
  }
  return linhas.join("\n");
}
