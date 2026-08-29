"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format, isSameDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import { BadgeCheck, FileSignature, Link2 } from "lucide-react";
import { toast } from "sonner";
import {
  ALTERACAO_SEM_CONFIRMACAO,
  ASSINATURA_SEM_CONFIRMACAO,
  AVISO_PROPRIEDADE_DO_CERTIFICADO,
  CONEXAO_SEM_RESPOSTA,
  DOCUMENT_KIND_LABEL,
  NOTA_PRESERVACAO_LONGO_PRAZO,
  SIGNATURE_SESSION_OPTIONS,
  SIGNATURE_SESSION_OPTION_LABEL,
  pscOptionLabel,
  type DocumentKind,
  type SignatureSessionOption,
} from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import {
  signDocument,
  signProntuario,
  startSignatureAuth,
} from "@/lib/actions/signature";
import { chamarAction } from "@/lib/chamar-action";
import { AvisoModoTeste } from "@/components/assinatura/aviso-modo-teste";
// CRM agora mora no perfil (Épico 20); aqui é só um atalho para quem ainda
// não preencheu e está tentando conectar o certificado.
import { updateMyCrm } from "@/lib/actions/profile";

export interface SignableDocument {
  id: string;
  kind: DocumentKind;
  title: string;
  status: "NAO_ASSINADO" | "ASSINADO" | "ERRO";
  signedAtISO: string | null;
}

/**
 * Assinatura digital ICP-Brasil (Épico 5) — pós-aprovação, opcional por
 * documento. Desconectado: dialog explica o certificado em nuvem (Bird ID
 * etc.) e redireciona ao PSC ("modo plantão"). Conectado: assina o
 * prontuário e cada documento; erros têm retry.
 */
export function SignaturePanel({
  sessionId,
  entry,
  documents,
  connected,
  provider,
  expiresAtISO,
  hasCrm,
  pscs,
  modoTeste,
}: {
  sessionId: string;
  entry: { id: string; icpSignedAtISO: string | null } | null;
  documents: SignableDocument[];
  connected: boolean;
  provider: string | null;
  expiresAtISO: string | null;
  hasCrm: boolean;
  pscs: { providers: string[]; aoVivo: boolean };
  modoTeste: boolean;
}) {
  const router = useRouter();
  const [connectOpen, setConnectOpen] = useState(false);
  /* O primeiro da lista viva; a de emergência começa em BIRDID como antes.
     ⚠️ Sem o `?? "BIRDID"` uma lista vazia deixaria o select sem valor — e
     `listarPscsDisponiveis` promete nunca devolver vazio, mas a promessa
     mora no servidor e este componente não a fiscaliza. */
  const [psc, setPsc] = useState<string>(pscs.providers[0] ?? "BIRDID");
  /* 12 h pré-selecionada: é o dia de consultas. A escolha FICA porque quem
     atende meio período não deve carregar uma sessão de 12 h à toa. */
  const [duracao, setDuracao] = useState<SignatureSessionOption>(43200);
  const [crm, setCrm] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  /*
   * A expiração cai no dia de HOJE? Compara a data de parede local, não o
   * instante — "hoje" é o dia do relógio do médico.
   *
   * ⚠️ `isSameDay` do date-fns e não `toDateString()`: o segundo depende do
   * locale do runtime, e este projeto já pagou (B402) por comparar tempo com
   * a régua errada.
   */
  const expiraHoje = expiresAtISO ? isSameDay(new Date(expiresAtISO), new Date()) : false;

  /**
   * ☠️ O HANDLER QUE NAVEGA — E ISSO É UMA **SUBCLASSE**, NÃO UMA EXCEÇÃO.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * O QUE MUDOU AQUI (B446, fatia 1)
   *
   * As duas chamadas passam pelo `chamarAction`, que **nunca rejeita**: server
   * action falha também ANTES de chegar ao servidor (rede caiu, deploy trocou no
   * meio, resposta não desserializa), e aí não existe `{ ok: false }` que chegue
   * — existe uma promessa rejeitada, um botão preso e o médico sem nada na tela.
   * Medido no código anterior, com o clique dado: **toasts: 0 ·
   * `aria-busy="true"` para sempre**.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * 🔴 A TRAVA TEM PROPRIEDADES OPOSTAS NOS DOIS LADOS
   *
   * • **Sucesso** → a trava **PERMANECE** ligada. A página está indo embora
   *   (`window.location.href`, navegação DURA), e destravar devolveria um botão
   *   clicável durante o load: o segundo clique começaria uma SEGUNDA
   *   autorização no PSC, que tem rate limit **por CPF** (R7) — o CPF do médico,
   *   não o nosso, e num limite que o nosso suporte não zera.
   *   ⛔ Por isso **não existe `finally` aqui**, e acrescentar um seria o
   *   conserto que reintroduz o defeito pelo outro lado.
   * • **Falha ou rejeição** → a trava **CAI**, senão não há segunda tentativa
   *   numa tela que não foi a lugar nenhum.
   *
   * Sai de graça porque `chamarAction` sempre resolve: `setBusy(null)` mora
   * apenas nos ramos de saída, e o caminho feliz simplesmente não passa por ele.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠️ A SUBCLASSE, NOMEADA PARA A PRÓXIMA FATIA NÃO A TRATAR COMO CASO ÚNICO
   *
   * É a lição B433/B434/B435 (três defeitos que eram *um* mecanismo lido como
   * três acidentes). **"Handler cujo caminho feliz NAVEGA"** tem hoje **cinco**
   * membros em `apps/web`, conferidos por `grep` em 28/08/2026 — este e mais
   * quatro, que a fatia de migração encontra JÁ NOMEADOS:
   *
   *   • `app/(onboarding)/onboarding/page.tsx:143` — `window.location.href`
   *     (navegação dura, mesmo formato deste)
   *   • `components/scribe/cancel-encounter-dialog.tsx:79` — `router.push`
   *   • `components/scribe/consent-gate.tsx:53` — `router.push`
   *   • `components/scribe/new-encounter.tsx:86` — `router.push`
   *
   * ⚠️ **E eles NÃO são idênticos a este**: os três de `router.push` destravam
   * ANTES de navegar (`setPending(false)` na linha de cima), porque com o
   * roteador do Next o componente pode continuar montado. Quem migrar decide
   * **por membro**, com a pergunta *o componente sobrevive à navegação?* —
   * uniformizar os cinco por simetria quebra um dos dois lados.
   */
  async function connect() {
    setBusy("connect");
    if (!hasCrm) {
      const crmRes = await chamarAction(() => updateMyCrm({ crm }), {
        /* Escrita genérica: o CRM é do perfil, e o `router.refresh()` do gesto
           é o que torna "confira nesta tela" executável — o painel relê
           `hasCrm` do servidor. */
        semResposta: ALTERACAO_SEM_CONFIRMACAO,
        rotulo: "conectar-certificado-crm",
        executarGesto: () => router.refresh(),
      });
      if (!crmRes || !crmRes.ok) {
        setBusy(null);
        /* `null` quer dizer *o médico já foi avisado pelo helper* — um segundo
           toast aqui seria a mesma janela contada duas vezes. */
        if (crmRes) toast.error(crmRes.error);
        return;
      }
    }
    const res = await chamarAction(
      () =>
        startSignatureAuth({
          pscName: psc,
          lifetimeSec: duracao,
          from: `/encontros/${sessionId}/revisao`,
        }),
      {
        /* CONEXÃO, não alteração: a frase de escrita mandaria conferir nesta
           tela, e a conexão com o PSC não existe até o callback dele voltar —
           não há o que conferir. Conectar é idempotente do nosso lado, então a
           frase pode afirmar e mandar tentar de novo. Sem gesto: não há lista
           para recarregar, e o `router.refresh()` daqui só custaria um
           re-render. */
        semResposta: CONEXAO_SEM_RESPOSTA,
        rotulo: "conectar-certificado-psc",
      },
    );
    if (!res || !res.ok || !res.data) {
      setBusy(null);
      if (res) toast.error(res.ok ? "Falha ao iniciar a conexão." : res.error);
      return;
    }
    // Redirect ao PSC (mock volta instantaneamente pelo callback).
    window.location.href = res.data.url;
  }

  /**
   * A falha de assinatura, tratada num lugar só.
   *
   * ☠️ POR QUE ISTO EXISTE (achado B4 do gate `testar-sistema:features`).
   *
   * O caso alternativo da 2.2 diz, palavra por palavra: *"E se a sessão
   * expirar com o médico no meio de uma lista de documentos: mensagem única
   * com caminho de reconectar, não um erro por documento"*. O gate montou o
   * painel com 3 documentos e mediu:
   *
   *     toasts de erro: 3 · router.refresh(): 0× ·
   *     o painel ainda diz "Conectado até": true
   *
   * A metade discutível é a contagem de toasts — o médico clica documento a
   * documento, então é uma mensagem por AÇÃO, e lote não existe neste produto.
   *
   * ⛔ A metade que NÃO é discutível é a segunda: sem `router.refresh()` no
   * erro, o painel segue anunciando **"Conectado até HH:mm"** para uma sessão
   * morta. O caminho de reconectar está na tela, e ao lado dele o produto
   * afirma que não é preciso reconectar. Recarregar corrige o painel inteiro
   * de uma vez — é o `getSignatureState` que decide, no servidor.
   */
  function tratarFalhaDeAssinatura(res: { error: string; code?: string }) {
    toast.error(res.error);
    /*
     * ☠️ DECIDE PELO CÓDIGO, NUNCA PELA FRASE — achado C1 do gate.
     *
     * A primeira versão casava regex sobre o texto do erro, e errava
     * exatamente o caminho literal do caso alternativo da 2.2: *"Conecte seu
     * certificado digital antes de assinar."* não casava com
     * `conecte o certificado`. O gate mediu `refresh = 0×` e o painel seguiu
     * anunciando "Conectado até" — número IDÊNTICO ao de antes do conserto.
     *
     * ⚠️ Recarrega SÓ quando a sessão morreu, não em toda falha: um documento
     * recusado pelo provedor (711/712/713) não invalida a conexão, e um
     * refresh ali só piscaria a tela sem mudar nada.
     */
    if (res.code === "sessao_morta") router.refresh();
  }

  /**
   * ☠️ ASSINAR É O CLIQUE MAIS CARO DO APP PARA FICAR MUDO — B446, fatia 1.
   *
   * Antes, `setBusy(null)` morava DEPOIS de um `await` sem `catch`: quando a
   * chamada rejeitava, a linha nunca rodava. Medido no código anterior, com o
   * nó CONFERIDO no documento (nó órfão mantém ARIA para sempre e mediria um
   * cadáver): **toasts: 0 · `aria-busy="true"` · `aria-disabled="true"` ·
   * rótulo "Assinar prontuárioCarregando…"** — resposta nenhuma E nenhuma
   * segunda tentativa, nem a de conferir.
   *
   * 🔴 E o preço é o que o sprint 3 inteiro combateu: sem resposta o médico
   * conclui que não assinou e **assina de novo**. Na Certillion não existe
   * sandbox — toda assinatura é real e cobrada (R2) —, o PDF assinado não se
   * reescreve (invariante 6), não se apaga (invariante 4) e não tem backfill
   * (D56).
   *
   * ⚠️ `setBusy(null)` na linha DE BAIXO do `await` é tão seguro quanto um
   * `finally` porque `chamarAction` **nunca rejeita** — é a garantia que o
   * helper compra, e é por ela que ele não tem `destravar`.
   *
   * ⛔ A frase da janela sem resposta **não afirma que falhou** (B432): daqui
   * não dá para saber se a assinatura saiu. Ela manda CONFERIR, e vem com o
   * `router.refresh()` junto — mandar conferir a tela sem recarregá-la é
   * conselho vazio.
   */
  async function onSignProntuario() {
    if (!entry) return;
    /* Cópia local: `entry` é parâmetro, e o TS não preserva o estreitamento
       dentro do thunk. */
    const entryId = entry.id;
    setBusy("entry");
    const res = await chamarAction(() => signProntuario({ entryId }), {
      semResposta: ASSINATURA_SEM_CONFIRMACAO,
      rotulo: "assinar-prontuario",
      executarGesto: () => router.refresh(),
    });
    setBusy(null);
    /* `null` = o helper já avisou e já recarregou. Nada a acrescentar. */
    if (!res) return;
    if (!res.ok) return void tratarFalhaDeAssinatura(res);
    toast.success("Prontuário assinado digitalmente.");
    router.refresh();
  }

  async function onSignDocument(doc: SignableDocument) {
    setBusy(doc.id);
    const res = await chamarAction(() => signDocument({ documentId: doc.id }), {
      semResposta: ASSINATURA_SEM_CONFIRMACAO,
      rotulo: "assinar-documento",
      executarGesto: () => router.refresh(),
    });
    setBusy(null);
    if (!res) return;
    if (!res.ok) return void tratarFalhaDeAssinatura(res);
    toast.success(`${DOCUMENT_KIND_LABEL[doc.kind]} assinado digitalmente.`);
    router.refresh();
  }

  return (
    <Card className="p-4">
      <h2 className="mb-1 inline-flex items-center gap-1.5 text-h3 text-text">
        <FileSignature aria-hidden className="size-4 text-primary" strokeWidth={1.5} />
        Assinatura digital (ICP-Brasil)
      </h2>

      {modoTeste && (
        <div className="mb-3">
          <AvisoModoTeste contexto="painel" />
        </div>
      )}

      {!connected ? (
        <>
          <p className="mb-3 text-xs text-text-2">
            Conecte seu certificado em nuvem (Bird ID, VIDaaS…) uma vez e
            assine todos os documentos do plantão.
          </p>
          <Button
            type="button"
            variant="tonal"
            size="md"
            className="w-full"
            onClick={() => setConnectOpen(true)}
          >
            <Link2 aria-hidden className="size-4" strokeWidth={1.5} />
            Conectar certificado digital
          </Button>
        </>
      ) : (
        <>
          {/*
            Lista de definição, e não um parágrafo corrido: são três fatos
            independentes que o médico consulta separadamente. É ESTE bloco
            que a feature 2.3 acrescenta uma linha — ela não o reimplementa.
          */}
          <dl className="mb-3 flex flex-col gap-1 text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-text-2">Certificado</dt>
              {/* `pscOptionLabel` e não `pscLabel`: aqui é RÓTULO, não frase.
                  O genérico "seu provedor de certificado" numa lista de
                  definição não diz ao médico QUAL certificado está conectado —
                  metade restante do achado A5. */}
              <dd className="font-medium text-text">{pscOptionLabel(provider ?? "")}</dd>
            </div>
            {expiresAtISO && (
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-text-2">Conectado até</dt>
                <dd className="font-medium text-text">
                  {/*
                    🔴 O horário REAL de expiração, derivado do `expiresAt`
                    que o callback gravou a partir do `expires_in` CONCEDIDO
                    pelo PSC (R6) — nunca da duração pedida. Um provedor que
                    conceda 15 min quando o médico pediu 12 h mostra 15 min
                    aqui, e é essa a diferença entre um aviso e uma surpresa
                    no meio de uma lista de documentos.
                  */}
                  {/*
                    ☠️ A DATA APARECE QUANDO NÃO É HOJE, e isto é conserto de
                    um achado do gate (A12): mostrar só "08:00" era idêntico
                    para hoje, amanhã e daqui a três dias — medido.
                    A sessão de 12 h é o caso REAL (é o padrão do seletor) e
                    ela atravessa a meia-noite sempre que o médico conecta à
                    tarde. "Conectado até 08:00" no dia seguinte é uma frase
                    que o médico lê como "já venceu".
                  */}
                  {expiraHoje
                    ? format(new Date(expiresAtISO), "HH:mm", { locale: ptBR })
                    : format(new Date(expiresAtISO), "d/MM 'às' HH:mm", { locale: ptBR })}
                </dd>
              </div>
            )}
            {/*
              Feature 2.3, item 2: UMA linha somada à lista da 2.2 — não uma
              região nova, e não uma reimplementação do bloco acima.
            */}
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-text-2">Franquia</dt>
              <dd className="text-right font-medium text-text">Do seu provedor</dd>
            </div>
          </dl>

          {/* D59, em linguagem de médico. ⛔ Sem sigla de perfil — há um
              criterion verificando por grep, e trocar o perfil do prontuário
              depois (D51) não pode exigir reescrever isto. */}
          <p className="mb-3 text-xs text-muted">{NOTA_PRESERVACAO_LONGO_PRAZO}</p>

          {/* `size="md"` (40px MEDIDOS), e não `sm` (32px): é a MESMA ação que
              o "Conectar certificado digital" do estado desconectado, que já é
              md — a mesma ação não pode mudar de alvo conforme o estado. O
              gate do sprint 2 mediu os dois: 32px contra 40px.
              ⚠️ 40px ainda está abaixo do piso de 44px do DS §4.1: o painel
              INTEIRO está em 40 (dívida pré-existente reportada no relatório
              do gate), e subir só este botão o deixaria mais alto que o
              primário "Assinar prontuário". */}
          <Button
            type="button"
            variant="ghost"
            size="md"
            className="mb-3 w-full"
            onClick={() => setConnectOpen(true)}
          >
            <Link2 aria-hidden className="size-4" strokeWidth={1.5} />
            Reconectar certificado
          </Button>

          <div className="flex flex-col gap-2">
            {entry &&
              (entry.icpSignedAtISO ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-text-2">Prontuário</span>
                  <Badge variant="primary">
                    <BadgeCheck aria-hidden />
                    Assinado{" "}
                    {format(new Date(entry.icpSignedAtISO), "d/MM HH:mm", { locale: ptBR })}
                  </Badge>
                </div>
              ) : (
                <Button
                  type="button"
                  size="md"
                  className="w-full"
                  loading={busy === "entry"}
                  onClick={onSignProntuario}
                >
                  Assinar prontuário
                </Button>
              ))}

            {documents.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-xs text-text-2">{doc.title}</span>
                {doc.status === "ASSINADO" ? (
                  <Badge variant="primary">
                    <BadgeCheck aria-hidden />
                    Assinado
                  </Badge>
                ) : (
                  <Button
                    type="button"
                    variant={doc.status === "ERRO" ? "secondary" : "tonal"}
                    size="sm"
                    loading={busy === doc.id}
                    onClick={() => onSignDocument(doc)}
                  >
                    {doc.status === "ERRO" ? "Tentar de novo" : "Assinar"}
                  </Button>
                )}
              </div>
            ))}

            {!entry && documents.length === 0 && (
              <p className="text-xs text-muted">
                Aprove o prontuário e emita documentos para assinar.
              </p>
            )}
          </div>
        </>
      )}

      <Dialog open={connectOpen} onOpenChange={setConnectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-text">Conectar certificado digital</DialogTitle>
            <DialogDescription>
              Você será direcionado(a) ao seu provedor de certificado em nuvem
              (PSC) para autorizar uma sessão de assinatura, o modo plantão:
              autoriza uma vez e assina vários documentos. Precisa de um e-CPF
              em nuvem (ex.: Bird ID).
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            {modoTeste && <AvisoModoTeste contexto="dialogo" />}

            {/*
              Feature 2.3 / D58 — de quem é o certificado e de quem é a
              franquia, dito ANTES de dar problema.

              🔴 Este é o momento de primeiro contato: NÃO existe passo de
              certificado no onboarding (`onboarding/page.tsx` tem dois
              passos, perfil e clínica) e criar um está fora do escopo.
              Tom informativo, não defensivo — sem isto, o primeiro código
              212 vira chamado para nós sobre uma conta que não é nossa.
            */}
            <p className="text-xs text-muted">{AVISO_PROPRIEDADE_DO_CERTIFICADO}</p>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="psc-select">Provedor do certificado</Label>
              <Select value={psc} onValueChange={setPsc}>
                {/* ⚠️ `aria-describedby` condicional: o aviso de lista offline
                    só existe quando `!pscs.aoVivo`. Apontar para um id que não
                    está no DOM faz o leitor de tela anunciar o campo SEM
                    descrição nenhuma — pior que não apontar. */}
                <SelectTrigger
                  id="psc-select"
                  aria-describedby={pscs.aoVivo ? undefined : "psc-ajuda"}
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {/* A lista VIVA vem do `/psc-info`; em falha, a de
                      emergência. `pscLabel` é FUNÇÃO e não mapa: PSC que a
                      Certillion adicionar amanhã ganha rótulo legível em vez
                      de `undefined` no meio da frase. */}
                  {pscs.providers.map((p) => (
                    <SelectItem key={p} value={p}>
                      {/* `pscOptionLabel` e NÃO `pscLabel`: numa LISTA, o
                          genérico "seu provedor de certificado" faria dois
                          PSCs novos virarem a mesma opção, indistinguíveis. */}
                      {pscOptionLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!pscs.aoVivo && (
                /* Discreto de propósito: é informação de diagnóstico, não um
                   problema que o médico possa resolver — e o formulário
                   continua utilizável, que é o caso alternativo da 2.2. */
                <p id="psc-ajuda" className="text-xs text-muted">
                  Lista offline. Se o seu provedor não estiver aqui, tente de novo em
                  alguns minutos.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="duracao-select">Duração da sessão</Label>
              <Select
                value={String(duracao)}
                onValueChange={(v) => setDuracao(Number(v) as SignatureSessionOption)}
              >
                <SelectTrigger
                  id="duracao-select"
                  aria-describedby="duracao-ajuda"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SIGNATURE_SESSION_OPTIONS.map((s) => (
                    <SelectItem key={s} value={String(s)}>
                      {SIGNATURE_SESSION_OPTION_LABEL[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {/* ⚠️ "até" e não "por": quem decide a duração real é o PSC
                  (R6). Prometer a duração pedida seria anunciar uma sessão
                  que pode morrer horas antes. */}
              <p id="duracao-ajuda" className="text-xs text-muted">
                Seu provedor pode conceder menos. Ao conectar, mostramos o horário
                real de expiração.
              </p>
            </div>

            {!hasCrm && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="crm-input">Seu CRM</Label>
                {/* `aria-required` e não `required`: a validação real é a do
                    servidor (`updateMyCrm`); `required` do HTML dispararia a
                    bolha nativa do navegador, que não é do design system e não
                    é traduzida. O que falta ao leitor de tela é a INFORMAÇÃO de
                    que o campo é obrigatório — e é isso que o atributo dá. */}
                <Input
                  id="crm-input"
                  aria-describedby="crm-ajuda"
                  aria-required
                  placeholder="CRM/SP 123456"
                  value={crm}
                  onChange={(e) => setCrm(e.target.value)}
                  maxLength={20}
                />
                <p id="crm-ajuda" className="text-xs text-muted">
                  Obrigatório para assinar: sai no carimbo da assinatura.
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConnectOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              loading={busy === "connect"}
              onClick={connect}
              disabled={!hasCrm && crm.trim().length < 4}
            >
              Continuar no provedor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
