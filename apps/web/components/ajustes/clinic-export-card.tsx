"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Download, FileArchive, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { EXPORTACAO_SEM_CONFIRMACAO, FALHA_AO_ABRIR_ARQUIVO } from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import {
  getClinicExportStatus,
  getClinicExportUrl,
  requestClinicExport,
  type ClinicExportStatus,
} from "@/lib/actions/clinical-export";
import { chamarAction } from "@/lib/chamar-action";

/**
 * Exportação do acervo da clínica (Épico 23) — a saída pela porta da frente.
 *
 * O pedido é assíncrono, então esta tela existe para dizer a verdade enquanto
 * roda. Um botão que fica "carregando" por dez minutos é indistinguível de um
 * botão quebrado — e este aparece justamente quando a pessoa está cancelando
 * a assinatura, o pior momento para parecer que o produto travou.
 */
export function ClinicExportCard({ initial }: { initial: ClinicExportStatus | null }) {
  const [status, setStatus] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [downloading, setDownloading] = useState(false);
  /**
   * "O servidor confirmou um job, e ainda não consegui ler o status dele."
   *
   * Existe só para o caso em que a releitura do `request()` cai — ver o docblock
   * de `atualizarStatus`. Some na primeira leitura que voltar; daí em diante quem
   * decide o polling é o próprio status, como sempre foi.
   */
  const [aguardandoStatus, setAguardandoStatus] = useState(false);

  const running = status?.status === "PENDENTE" || status?.status === "PROCESSANDO";
  const acompanhando = running || aguardandoStatus;

  /**
   * ☠️ A LEITURA DE STATUS QUE NÃO DERRUBA A TELA — e por que ela é MUDA.
   *
   * Os três pontos em que esta tela pergunta o status ao servidor (o polling
   * abaixo, o fim de `request()` e o ramo de recusa de `download()`) passavam a
   * promessa adiante sem `catch`. O estrago era diferente em cada um, e um deles
   * é do tamanho da rota:
   *
   *   • no `request()` a chamada mora DENTRO de `startTransition`, e ali a
   *     rejeição não para no componente: o React trata como erro não capturado e
   *     **desmonta a raiz** — a rota inteira cai no `app/(app)/error.tsx`,
   *     logo depois de o médico ler que a exportação começou;
   *   • no polling e no `download()` a promessa é solta e vira
   *     `unhandledrejection`, sem nada na tela.
   *
   * 🔴 **POR QUE AQUI NÃO ENTRA O `chamarAction`, e a decisão é sobre o POLLING.**
   * O helper existe para que *o clique sempre responda*, e por isso ele **sempre**
   * mostra um toast. Nenhuma destas três leituras é um clique:
   *
   *   • o polling **não teve gesto nenhum**. Ninguém está esperando resposta. A
   *     resposta à pergunta que o desenho deve: um ciclo é de 5 s, então um minuto
   *     de rede caída são **12 leituras** — com o helper, **12 toasts** empilhados
   *     e 12 `captureException` por aba aberta, afogando o alarme das janelas que
   *     de fato deixam o médico sem resposta;
   *   • as outras duas rodam **depois** do toast que já respondeu ao clique
   *     (*"Exportação iniciada…"* e a frase de recusa da action). Um segundo toast
   *     ali não informa: contradiz o primeiro.
   *
   * ⚠️ E não existe frase para elas. Pela regra da casa — *a classe se decide pela
   * CONSEQUÊNCIA DE REPETIR* —, `getClinicExportStatus` é leitura pura e cairia em
   * `FraseSemGesto`, cuja copy **manda tentar de novo** (a trava varre a lista e
   * cobra a substring). Mandar tentar de novo uma leitura que o médico não pediu e
   * não pode repetir seria conselho vazio, que custa a mesma hesitação que o
   * silêncio. A leitura que falha não é notícia sobre o job: o job continua lá, e
   * a tela continua mostrando o último estado que o servidor confirmou — o único
   * para o qual existe evidência.
   *
   * ⛔ **FURO DECLARADO, e ele é o preço desta escolha.** Este `catch` é MAIS LARGO
   * que o do `chamarAction`: ele engole também o sinal de framework (o
   * `redirect("/login")` que `requireAppContext` dispara por exceção). Não dá para
   * reusar o `ehSinalDoFramework` sem exportá-lo do `chamar-action.ts`, que esta
   * fatia não pode tocar — e copiar aqui a lista de prefixos criaria uma segunda
   * cópia de um predicado de segurança, que envelhece em silêncio. Repetir o
   * `digest` "puro" não serve: **todo** erro de server action em produção carrega
   * `digest`, e rejeitar por ele reabriria o defeito inteiro. O custo real é
   * limitado: sessão morta engolida aqui é recuperada pelo clique seguinte, que
   * passa pelo helper e relança. É a mesma forma dos três consertos-modelo
   * (`documents-list`, `documents-panel`).
   *
   * ✅ **DECIDIDO EM 28/08/2026, NA FATIA DO INVENTÁRIO — NÃO UNIFICAR.** Esta
   * linha antes mandava unificar "na próxima fatia"; a próxima fatia veio,
   * mediu, e recusou. Os três caminhos que chegam aqui foram medidos: o do
   * `setInterval` e o do `onClick` **não navegam** — relançar ali produz um
   * `unhandledrejection` inerte, que é o próprio sintoma que a B446 combate,
   * acrescentado de graça. Só o de dentro do `startTransition` alcançaria
   * fronteira, e ele roda **depois** de o `chamarAction` já ter relançado.
   * Do outro lado: `ehSinalDoFramework` é predicado de SEGURANÇA e a bancada o
   * exercita apenas ATRAVÉS do `chamarAction` — exportá-lo criaria superfície
   * pública sem cobertura isolada, por um ganho confinado a uma janela de
   * milissegundos em 1 de 3 caminhos.
   * ⚠️ **Condição de virada**: no dia em que existir um segundo consumidor cujo
   * relance alcance fronteira de verdade, exportar — mas **primeiro** escrever
   * os casos do predicado isolado na bancada, depois exportar.
   *
   * ⛔ Segundo furo: a releitura **não desiste**. Servidor fora do ar deixa a aba
   * perguntando a cada 5 s para sempre. É o preço de se curar sozinha quando a
   * rede volta — parar de perguntar congelaria *"Montando o pacote…"* na tela sem
   * nunca mais sair de lá, que é a ausência de resposta com outra roupa.
   */
  const atualizarStatus = useCallback(async (): Promise<void> => {
    try {
      setStatus(await getClinicExportStatus());
      setAguardandoStatus(false);
    } catch {
      /* Muda de propósito. Ver o docblock: quem não pediu nada não é avisado, e a
         tela segue no último estado que o servidor confirmou. */
    }
  }, []);

  // Enquanto roda, pergunta a cada 5s. Para assim que termina — polling eterno
  // numa aba esquecida é carga de banco de graça.
  useEffect(() => {
    if (!acompanhando) return;
    const timer = setInterval(() => {
      void atualizarStatus();
    }, 5000);
    return () => clearInterval(timer);
  }, [acompanhando, atualizarStatus]);

  /**
   * ☠️ A rejeição aqui não deixava o botão preso: **derrubava a tela** — B446.
   *
   * Medido nesta bancada com o código anterior: callback `async` que REJEITA
   * dentro de `startTransition` não vira `{ok:false}` nem para no componente.
   * React trata como erro não capturado e **desmonta a raiz** (aqui a rota inteira
   * cai no `app/(app)/error.tsx`). O médico não lê recusa nenhuma: a tela some.
   * ⚠️ `isPending` nunca ficou preso — com `chamarAction`, que nunca rejeita, a
   * callback também nunca rejeita e o ciclo fecha sozinho. Por isso NÃO existe
   * estado de ocupado próprio aqui.
   *
   * 🔴 **`EXPORTACAO_SEM_CONFIRMACAO`, da classe de LEITURA**, pela consequência
   * de repetir: `reserveClinicExportSlot` devolve `existing` com o MESMO `jobId`
   * para um job em andamento e há teto durável de 1/24h por clínica — pedir duas
   * vezes não gera dois pacotes. A frase diz isso em voz alta porque é o que tira
   * a hesitação diante de um botão que exporta o acervo inteiro.
   *
   * ⚠️ O toast do sucesso subiu para ANTES da releitura de status. A action já
   * respondeu `ok` nesse ponto; deixar o aviso depois de uma segunda chamada de
   * rede fazia a confirmação depender dela. A releitura agora passa pelo
   * `atualizarStatus`, que nunca rejeita — ver o docblock dele para a razão de
   * ela ser MUDA e para o que ela liga antes de acontecer.
   */
  function request() {
    startTransition(async () => {
      const result = await chamarAction(() => requestClinicExport(), {
        semResposta: EXPORTACAO_SEM_CONFIRMACAO,
        rotulo: "exportar-acervo-da-clinica",
      });
      /* `null` quer dizer *"o médico já foi avisado"*, e não *"falhou"*. */
      if (!result) return;
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Exportação iniciada. Avisamos aqui quando ficar pronta.");
      /*
       * 🔴 LIGA O ACOMPANHAMENTO **ANTES** DE LER, e essa ordem é a frase acima.
       *
       * *"Avisamos aqui quando ficar pronta"* só é verdade se alguém continuar
       * perguntando, e quem pergunta é o `useEffect` — que hoje só liga quando o
       * status diz `PENDENTE`/`PROCESSANDO`. Se a releitura cair e o card apenas
       * engolir o erro, o status fica no antigo, o polling nunca liga e a promessa
       * que o médico acabou de ler vira mentira até ele recarregar a página por
       * conta própria. Um `catch` que salva a tela e quebra a promessa troca um
       * defeito por outro mais silencioso.
       *
       * O servidor já confirmou o job (`ok: true`, com `jobId`), então isto não
       * afirma nada que ele não tenha dito. Na leitura que voltar, `aguardandoStatus`
       * some e o status real assume.
       */
      setAguardandoStatus(true);
      await atualizarStatus();
    });
  }

  /**
   * ☠️ Mesmo `finally` sem `catch` do `export-record-button`, e mesmo estrago:
   * o spinner some, o botão volta a *"Baixar"* e **nada é dito** — a tela de quem
   * não recebeu o arquivo fica igual à de quem recebeu.
   *
   * 🔴 **`FALHA_AO_ABRIR_ARQUIVO`**: é a mesma frase do botão do paciente, de
   * propósito. Buscar um link presigned é leitura pura — repetir não cria nada —,
   * e escrever uma segunda redação para a mesma situação é exatamente como a
   * família A14 nasceu.
   */
  async function download() {
    if (!status) return;
    setDownloading(true);
    const result = await chamarAction(() => getClinicExportUrl(status.id), {
      semResposta: FALHA_AO_ABRIR_ARQUIVO,
      rotulo: "baixar-acervo-da-clinica",
    });
    setDownloading(false);

    if (!result) return;
    if (!result.ok || !result.data) {
      toast.error(result.ok ? "Pacote indisponível." : result.error);
      /*
       * Releitura de cortesia: a recusa quase sempre quer dizer que o pacote
       * mudou de estado (expirou, foi expurgado), e é ela que move o card para
       * `EXPIRADA` sem esperar um F5.
       *
       * ⚠️ Muda, e aqui não há promessa a cumprir: o médico já leu a frase da
       * action na linha de cima, e ela continua verdadeira mesmo que esta leitura
       * não volte. Não liga `aguardandoStatus` porque não há job novo para
       * acompanhar — se cair, o card fica no último estado confirmado e o próximo
       * clique recusa de novo, com a mesma frase.
       */
      await atualizarStatus();
      return;
    }
    const a = document.createElement("a");
    a.href = result.data.url;
    a.rel = "noopener";
    a.download = result.data.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-start gap-3">
        <FileArchive
          aria-hidden
          className="mt-0.5 size-5 shrink-0 text-primary"
          strokeWidth={1.5}
        />
        <div className="min-w-0">
          <h3 className="font-semibold text-text">Exportar o acervo da clínica</h3>
          <p className="mt-1 text-sm text-text-2">
            Gera um pacote com o registro de todos os pacientes: cadastro,
            consultas, notas de prontuário assinadas, documentos emitidos e
            consentimentos. Vem em três formatos: JSON aberto, PDF legível e{" "}
            <strong>FHIR R4</strong>, o padrão internacional de troca de dados
            de saúde — se o próximo sistema já lê FHIR, a migração não precisa
            de conversor.
          </p>
          <p className="mt-2 text-sm text-text-2">
            Não inclui transcrição bruta nem rascunho da IA — o registro clínico
            é a nota revisada e aprovada pelo profissional.
          </p>
        </div>
      </div>

      {running && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-text-2"
        >
          <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.5} />
          {status.total > 0
            ? `Montando o pacote — ${status.done} de ${status.total} pacientes.`
            : "Montando o pacote…"}
        </div>
      )}

      {status?.status === "PRONTA" && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-primary/40 bg-sec-container/25 px-3 py-2 text-sm">
          <span className="text-text">
            Pacote pronto com {status.total} paciente{status.total === 1 ? "" : "s"}.
          </span>
          <Button size="sm" onClick={download} disabled={downloading}>
            {downloading ? (
              <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.5} />
            ) : (
              <Download aria-hidden className="size-4" strokeWidth={1.5} />
            )}
            Baixar
          </Button>
          {status.expiresAt && (
            <span className="text-xs text-muted">
              O link expira em{" "}
              {new Date(status.expiresAt).toLocaleString("pt-BR", {
                dateStyle: "short",
                timeStyle: "short",
              })}
              .
            </span>
          )}
        </div>
      )}

      {status?.status === "EXPIRADA" && (
        <p className="rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-text-2">
          O pacote anterior expirou. Peça uma nova exportação — o arquivo é
          apagado por segurança, já que reúne o prontuário inteiro da clínica.
        </p>
      )}

      {status?.status === "FALHOU" && (
        <p className="rounded-md border border-error/40 bg-error/5 px-3 py-2 text-sm text-text">
          A exportação anterior falhou. Tente de novo; se repetir, fale com a
          gente pelo contato da Zyma.
        </p>
      )}

      <div>
        <Button variant="tonal" onClick={request} disabled={pending || running}>
          {pending && (
            <Loader2 aria-hidden className="size-5 animate-spin" strokeWidth={1.5} />
          )}
          {status?.status === "PRONTA" ? "Gerar novamente" : "Exportar tudo"}
        </Button>
      </div>

      <p className="text-xs text-muted">
        O arquivo contém dados sensíveis de saúde. A partir do download, a guarda
        é de quem baixou. Exportar não apaga nada: a Resolução CFM 1.821/2007
        exige a guarda do prontuário por 20 anos.
      </p>
    </Card>
  );
}
