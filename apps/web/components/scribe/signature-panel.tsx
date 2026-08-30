"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { format, isSameDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import { BadgeCheck, FileSignature, Link2 } from "lucide-react";
import { toast } from "sonner";
import {
  ACAO_SEM_CONFIRMACAO,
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
import { loteSegueApos } from "@repo/core";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { Checkbox } from "@repo/ui/checkbox";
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
  lerResumoDoLote,
  signDocument,
  signProntuario,
  startSignatureAuth,
  type ResumoDoLote,
} from "@/lib/actions/signature";
import { podeAssinar } from "@/lib/signature-quota";
import { rotuloDeArtefato } from "@/lib/rotulo-de-artefato";
import { chamarAction } from "@/lib/chamar-action";
import { AvisoModoTeste } from "@/components/assinatura/aviso-modo-teste";
// CRM agora mora no perfil (Épico 20); aqui é só um atalho para quem ainda
// não preencheu e está tentando conectar o certificado.
import { updateMyCrm } from "@/lib/actions/profile";

export interface SignableDocument {
  id: string;
  kind: DocumentKind;
  title: string;
  /**
   * Quando o documento foi EMITIDO — o que desempata dois artefatos do mesmo
   * tipo e do mesmo paciente na lista (ver `lib/rotulo-de-artefato.ts`).
   *
   * ⚠️ Ele já viajava até o `documents-panel` da mesma tela e chegava aqui
   * descartado em `revisao/page.tsx`. O dado nunca faltou; faltava usá-lo.
   */
  createdAtISO: string;
  status: "NAO_ASSINADO" | "ASSINADO" | "ERRO";
  signedAtISO: string | null;
}

/* ── O lote (feature 4.3) ─────────────────────────────────────────────── */

/**
 * Um artefato assinável da consulta, com prontuário e documento no MESMO tipo.
 *
 * ⚠️ O lote precisa tratá-los uniformemente — a única diferença é qual action
 * cada um chama —, e dois laços paralelos (um para a entry, outro para os
 * documentos) reintroduziriam a ordem por acidente. A ordem é do ARRAY, e o
 * prontuário é o primeiro dele.
 */
interface ItemAssinavel {
  /** `PRONTUARIO|entry_1` — a mesma chave de `SignatureAttempt`. */
  chave: string;
  kind: "PRONTUARIO" | "DOCUMENT";
  id: string;
  rotulo: string;
  assinadoEmISO: string | null;
}

/** O que a tela mostra ao lado de cada item enquanto o lote roda. */
type EstadoDoItem = "pendente" | "assinando" | "assinado" | "erro";

const ROTULO_DO_ESTADO: Record<EstadoDoItem, string> = {
  pendente: "",
  assinando: "Assinando…",
  assinado: "Assinado",
  erro: "Falhou",
};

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

  /* ── O lote (feature 4.3) ──────────────────────────────────────────── */

  /**
   * Todos os artefatos assináveis da consulta, na ORDEM em que são assinados.
   *
   * 🔴 O prontuário primeiro, e não por estética: é o registro clínico, o mais
   * caro de ficar pela metade, e o item 4 do caso positivo o nomeia.
   */
  const itens = useMemo<ItemAssinavel[]>(() => {
    const lista: ItemAssinavel[] = [];
    if (entry) {
      lista.push({
        chave: `PRONTUARIO|${entry.id}`,
        kind: "PRONTUARIO",
        id: entry.id,
        rotulo: "Prontuário",
        assinadoEmISO: entry.icpSignedAtISO,
      });
    }
    for (const doc of documents) {
      lista.push({
        chave: `DOCUMENT|${doc.id}`,
        kind: "DOCUMENT",
        id: doc.id,
        /* 🔴 Rótulo com a hora de emissão: duas receitas do mesmo paciente na
           mesma consulta têm `title` IDÊNTICO, e marcar a caixa errada custa
           uma assinatura ICP-Brasil real sobre um PDF imutável. */
        rotulo: rotuloDeArtefato(doc),
        assinadoEmISO: doc.status === "ASSINADO" ? doc.signedAtISO : null,
      });
    }
    return lista;
  }, [entry, documents]);

  const pendentes = useMemo(
    () => itens.filter((i) => i.assinadoEmISO === null),
    [itens],
  );

  /*
   * TODOS MARCADOS por padrão (item 1 do caso positivo): assinar segue opcional
   * por documento, e o médico DESMARCA o que não quer. O oposto — nascer
   * desmarcado — transformaria o lote num formulário a preencher.
   *
   * ⚠️ Sincroniza com o servidor: depois do `router.refresh()`, um item que
   * passou a assinado sai de `pendentes` e some da seleção sozinho. É o que faz
   * o AC-4.3.11 valer também quando a página recarrega no meio.
   */
  const [selecionados, setSelecionados] = useState<Set<string>>(
    () => new Set(pendentes.map((i) => i.chave)),
  );
  /* Quem o painel JÁ ofereceu alguma vez. É o que separa "o médico desmarcou"
     de "este item acabou de nascer" — sem isso, um documento emitido durante a
     consulta nasceria desmarcado, e um desmarcado voltaria marcado a cada
     `router.refresh()`. */
  const jaVisto = useRef<Set<string>>(new Set(pendentes.map((i) => i.chave)));
  useEffect(() => {
    setSelecionados((antes) => {
      const vivos = new Set(pendentes.map((i) => i.chave));
      const novo = new Set<string>();
      /* Some quem foi assinado (AC-4.3.11); fica quem falhou (AC-4.3.2). */
      for (const c of antes) if (vivos.has(c)) novo.add(c);
      /* Item que APARECE depois (documento emitido agora) nasce marcado. */
      for (const c of vivos) if (!jaVisto.current.has(c)) novo.add(c);
      for (const c of vivos) jaVisto.current.add(c);
      return novo;
    });
  }, [pendentes]);

  const [estados, setEstados] = useState<Record<string, EstadoDoItem>>({});
  const [loteEmCurso, setLoteEmCurso] = useState(false);
  const [resumo, setResumo] = useState<ResumoDoLote | null>(null);

  /**
   * 🔴 O FOCO PERDIDO NO FIM DO LOTE — gate `acessibilidade` do sprint 4.
   *
   * Quem dispara o lote pelo teclado fica com o foco NO botão de lote. Ao
   * terminar, ele desaparece de baixo do foco por DOIS caminhos independentes,
   * os dois medidos em Chrome (`document.activeElement` vira `<body>` nos dois):
   *
   *  • a seleção esvazia → `disabled={marcados.length === 0}` vira `disabled`
   *    de verdade, e o navegador tira o foco de elemento desabilitado;
   *  • o `router.refresh()` traz tudo assinado → `pendentes` cai abaixo de 2 e
   *    a região inteira do lote sai da árvore.
   *
   * ⚠️ **O jsdom NÃO reproduz nenhum dos dois** — ele mantém o foco num
   * elemento desabilitado, estado que navegador nenhum produz (regra
   * permanente do `AGENTS.md`, lastro B401/B63). Por isso a medição que vale
   * foi feita no navegador, e por isso a guarda abaixo também olha o atributo
   * `disabled`: é o que torna o conserto verificável nos dois ambientes.
   *
   * ⛔ RESGATA, NÃO SEQUESTRA: só move o foco quando ele JÁ se perdeu. Puxar o
   * foco de onde o médico o deixou seria trocar um defeito por outro — e o
   * resumo é `role="status"`, então quem não perdeu o foco já vai ouvi-lo pela
   * região viva.
   *
   * O destino é o resumo porque ele é a resposta à pergunta que a operação
   * deixa: o que foi assinado, o que faltou, e onde clicar de novo.
   */
  const resumoRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!resumo) return;
    const ativo = document.activeElement;
    const perdido =
      !ativo ||
      ativo === document.body ||
      !ativo.isConnected ||
      (ativo instanceof HTMLElement && ativo.hasAttribute("disabled"));
    if (perdido) resumoRef.current?.focus();
  }, [resumo]);

  /**
   * ☠️ A TRAVA DO SEGUNDO ACIONAMENTO É UM `ref`, NÃO O ESTADO — e a diferença
   * é a que o AC-4.3.1 cobra.
   *
   * `setLoteEmCurso(true)` só vale no próximo render: dois cliques dentro do
   * mesmo tick leem `loteEmCurso === false` os dois e disparam DOIS lotes.
   * ⛔ E a trava do `Button` não cobre isso: `packages/ui/src/button.tsx:97`
   * neutraliza o `onClick` quando `loading`, mas **não** o `type="submit"` —
   * foram 13 botões achados assim (B446). A trava tem de estar no HANDLER, e o
   * criterion manda afirmar sobre o EFEITO (nenhuma segunda chamada à action),
   * nunca sobre o atributo `disabled`, justamente porque `disabled` pode ser
   * pintura.
   */
  const loteRodando = useRef(false);

  const marcados = useMemo(
    () => pendentes.filter((i) => selecionados.has(i.chave)),
    [pendentes, selecionados],
  );

  const alternar = useCallback((chave: string) => {
    setSelecionados((antes) => {
      const novo = new Set(antes);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });
  }, []);

  /**
   * 🔴 AVISO AO SAIR COM O LOTE EM ANDAMENTO (AC-4.3.4).
   *
   * É o análogo do *dirty state* de um formulário, traduzido para o que este
   * painel é: o que se perde de vista aqui não é texto não salvo — é
   * **assinatura paga em curso**. Fechar a aba não cancela a cobrança do
   * provedor; só tira do médico a tela que diria o que foi assinado.
   *
   * ⚠️ `returnValue` além do `preventDefault()`: navegadores divergem em qual
   * dos dois respeitam, e o custo de fazer os dois é uma linha.
   */
  useEffect(() => {
    if (!loteEmCurso) return;
    const aoSair = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aoSair);
    return () => window.removeEventListener("beforeunload", aoSair);
  }, [loteEmCurso]);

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

  /**
   * ☠️ O LOTE — N ASSINATURAS INDEPENDENTES, UM CLIQUE.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * 🔴 É ORQUESTRAÇÃO NO CLIENTE, E ISSO FOI DECIDIDO CONTRA O LOTE DA API
   *
   * O `/signature` da Certillion aceita vários `hashes` numa chamada e foi
   * deliberadamente RECUSADO: o preço é por ASSINATURA e não por chamada (4
   * documentos custam 4 assinaturas dos dois jeitos), cada documento ainda
   * exige upload e download próprios (o lote pouparia 3 idas em ~12), e ele
   * introduziria falha parcial DENTRO de uma transação — contra o modelo de
   * `SignatureAttempt` por alvo que a 4.1 construiu. Nenhuma action nova no
   * servidor; nenhum caminho de assinatura novo para auditar.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * 🔴 SEQUENCIAL, NUNCA EM PARALELO — SÃO DOIS LIMITES EM JOGO
   *
   * O do PSC (~80 chamadas/min por CPF, definido por ele) e o NOSSO (20 atos
   * cobrados por 5 min, criado na 4.2 contra sessão roubada). Em paralelo, 4
   * artefatos põem 12 requisições no ar de uma vez, e uma falha deixa 3
   * chamadas em voo sem ninguém para decidir sobre elas. Sequencial ainda dá
   * progresso legível.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * ☠️ ABORTAR É O PADRÃO. SEGUIR É A EXCEÇÃO, E ELA PRECISA DE PROVA.
   *
   * Quem decide é `loteSegueApos` (`@repo/core`), pelo RAIO da falha — e a
   * regra é escrita por INCLUSÃO: só uma falha comprovadamente do ARTEFATO
   * deixa o lote seguir. Tudo o mais para, inclusive o que não trouxe código.
   *
   * ⛔ **A rejeição da promessa é o caso mais importante, e ele não tem código
   * nenhum** (D76): quando a chamada não responde, o cliente não sabe se a
   * assinatura aconteceu — `withTenant` é transação INTERATIVA, o COMMIT sai
   * depois do callback, e a resposta pode ter se perdido na volta com a
   * assinatura já feita. Insistir na mesma rede quebrada gasta crédito sem
   * saber se a anterior foi cobrada, e na Certillion **não existe sandbox**:
   * toda assinatura é real e cobrada (R2). Um lote de 8 numa rede que caiu
   * vira até 8 cobranças de estado desconhecido, sobre PDFs que não se
   * reescrevem (invariante 6), não se apagam (invariante 4) e não têm backfill
   * (D56).
   *
   * A assimetria decide: parar cedo custa cliques numa rede que já está ruim;
   * seguir custa N assinaturas irreversíveis. Em dado de saúde decide a
   * CONSEQUÊNCIA, não a probabilidade (mesmo raciocínio da D75).
   */
  async function assinarSelecionados() {
    /* Ver `loteRodando`: a trava é do HANDLER, porque a do `Button` não segura
       submit e porque o estado só vale no próximo render. */
    if (loteRodando.current) return;
    const doLote = marcados;
    if (doLote.length === 0) return;
    loteRodando.current = true;
    setLoteEmCurso(true);
    setResumo(null);
    setEstados(Object.fromEntries(doLote.map((i) => [i.chave, "pendente" as const])));

    try {
      /*
       * 🔴 A FRANQUIA ANTES DA PRIMEIRA ASSINATURA (AC-4.3.10), e perguntando
       * pelo LOTE INTEIRO. A razão está no docblock de `podeAssinar`: nunca
       * assinar 2 e travar na 3ª, porque as duas já teriam sido pagas e a
       * consulta ficaria pela metade.
       *
       * ⚠️ Leitura idempotente: pode afirmar a falha e mandar tentar de novo.
       */
      const franquia = await chamarAction(() => podeAssinar(doLote.length), {
        semResposta: ACAO_SEM_CONFIRMACAO,
        rotulo: "franquia-de-assinatura",
      });
      if (!franquia) return;
      if (!franquia.ok) {
        toast.error(
          franquia.mensagem ??
            "Sua franquia de assinaturas do mês acabou. Fale com o suporte da Zyma.",
        );
        return;
      }

      for (const item of doLote) {
        setEstados((e) => ({ ...e, [item.chave]: "assinando" }));

        const res = await chamarAction(
          () =>
            item.kind === "PRONTUARIO"
              ? signProntuario({ entryId: item.id })
              : signDocument({ documentId: item.id }),
          {
            semResposta: ASSINATURA_SEM_CONFIRMACAO,
            rotulo: "assinar-lote",
            executarGesto: () => router.refresh(),
          },
        );

        /* ⛔ D76: a promessa REJEITOU. Sem código, sem resposta, sem saber se
           cobrou — o lote para aqui, e o médico já leu a frase que manda
           conferir (o helper a exibiu e recarregou a tela junto). */
        if (!res) {
          setEstados((e) => ({ ...e, [item.chave]: "erro" }));
          break;
        }

        if (res.ok) {
          setEstados((e) => ({ ...e, [item.chave]: "assinado" }));
          /* Sai da seleção: retentar não reenvia o que já assinou (AC-4.3.11).
             ⚠️ Só no SUCESSO — no erro a seleção FICA (AC-4.3.2), senão o
             médico teria de remarcar tudo para tentar de novo. */
          setSelecionados((antes) => {
            const novo = new Set(antes);
            novo.delete(item.chave);
            return novo;
          });
          continue;
        }

        setEstados((e) => ({ ...e, [item.chave]: "erro" }));
        tratarFalhaDeAssinatura(res);
        if (!loteSegueApos(res.code)) break;
      }

      /*
       * 🔴 O RESUMO VEM DO SERVIDOR, LIDO DE `SignatureAttempt` (AC-4.3.3).
       *
       * ⛔ Não é um contador daqui. "4 de 4 assinados" precisa ser VERDADE no
       * instante em que é escrito — é a lição da B432/D68, em que seis gates
       * conferiram se a frase EXISTIA e nenhum se ela era verdadeira. Um
       * contador de cliente conta as vezes que a action respondeu `ok`, que não
       * é a mesma coisa que assinatura registrada.
       *
       * ⚠️ Roda TAMBÉM quando o lote abortou no meio — abortado também é fim, e
       * é justamente aí que o médico mais precisa saber o que ficou de pé.
       */
      const r = await chamarAction(
        () => lerResumoDoLote({ alvos: doLote.map((i) => ({ kind: i.kind, id: i.id })) }),
        { semResposta: ACAO_SEM_CONFIRMACAO, rotulo: "resumo-do-lote" },
      );
      if (r?.ok && r.data) setResumo(r.data);
    } finally {
      /* ⛔ `finally`: um `break` no meio ou uma exceção que escape deixariam o
         painel travado com o aviso de saída ligado para sempre. */
      loteRodando.current = false;
      setLoteEmCurso(false);
      router.refresh();
    }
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

          {/*
            CABEÇALHO DO LOTE — some com 1 pendente (AC-4.3.12), porque um botão
            de lote para um item é ruído: ele duplica o botão individual que já
            está ali embaixo, com outro nome.
          */}
          {pendentes.length >= 2 && (
            <div className="mb-3 flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-text">Assinar de uma vez</span>
                <span className="text-xs text-text-2">
                  {marcados.length} de {pendentes.length} selecionados
                </span>
              </div>
              {/* `type="button"` de propósito: dentro de um `<form>` o default é
                  submit, e a trava de `loading` do `button.tsx` NÃO segura
                  submit (B446). A trava real é o `loteRodando`, mas não há
                  razão para deixar a segunda porta aberta. */}
              <Button
                type="button"
                size="md"
                className="w-full"
                loading={loteEmCurso}
                disabled={marcados.length === 0}
                onClick={assinarSelecionados}
              >
                Assinar selecionados ({marcados.length})
              </Button>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {itens.map((item) => {
              const doc =
                item.kind === "DOCUMENT"
                  ? documents.find((d) => d.id === item.id)
                  : undefined;
              const estado = estados[item.chave];

              /* Artefato JÁ ASSINADO não aparece com checkbox: aparece com o
                 selo e a data. Oferecer a caixa seria oferecer uma cobrança
                 nova sobre o que já está pronto. */
              if (item.assinadoEmISO !== null) {
                return (
                  <div key={item.chave} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs text-text-2">{item.rotulo}</span>
                    <Badge variant="primary">
                      <BadgeCheck aria-hidden />
                      Assinado{" "}
                      {format(new Date(item.assinadoEmISO), "d/MM HH:mm", { locale: ptBR })}
                    </Badge>
                  </div>
                );
              }

              return (
                <div key={item.chave} className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {/* ⚠️ O checkbox só existe quando há lote a formar. Com 1
                        pendente ele seria um controle sem função — a região do
                        lote nem é renderizada. */}
                    {pendentes.length >= 2 && (
                      <Checkbox
                        id={`assinar-${item.chave}`}
                        /* `relative toque-44`: a caixa MEDE 20×20 (medido em
                           Chrome), e o DS §4.1 regra 4 cobra 44 no toque. O
                           utilitário do próprio DS (`theme.css`) cresce a área
                           por pseudo-elemento centrado, sem mexer em um pixel
                           do desenho — a alternativa (`size-11`) empurraria as
                           quatro linhas do painel.
                           ⛔ Isto conserta a INSTÂNCIA. A classe são os 13
                           call-sites de `<Checkbox>` do repo, todos em 20px,
                           porque `packages/ui/src/checkbox.tsx` é `size-5` — e
                           o DS manda consertar LÁ. Está no relatório do gate
                           com dono, não fechado por este remendo. */
                        className="relative toque-44"
                        checked={selecionados.has(item.chave)}
                        onCheckedChange={() => alternar(item.chave)}
                        disabled={loteEmCurso}
                      />
                    )}
                    {/* `htmlFor` e não texto solto ao lado: sem a associação, o
                        leitor de tela anuncia "caixa de seleção" sem dizer de
                        quê, e o alvo de toque fica só na caixa de 20px. */}
                    <Label
                      htmlFor={pendentes.length >= 2 ? `assinar-${item.chave}` : undefined}
                      /* ☠️ `peer-disabled:opacity-100` NEUTRALIZA a variante
                         herdada do DS, e é conserto de LEGIBILIDADE, não de
                         estilo. Durante o lote o `<Checkbox>` fica `disabled`,
                         e o `peer-disabled:opacity-40` do `label.tsx` levava
                         TODO rótulo desta lista a **2,05:1** — medido a 375px
                         pelo gate `conserta-design-ruim`. Os 20–60 s em que o
                         médico mais quer conferir *o que está sendo assinado e
                         cobrado* eram exatamente os segundos em que a lista
                         ficava ilegível.
                         ⚠️ O esmaecimento fica onde ele significa alguma coisa:
                         na CAIXA, que é o controle inativo. O texto que
                         IDENTIFICA o artefato não é controle — apagá-lo não
                         comunica "desabilitado", comunica "não dá para ler".
                         ⛔ Isto conserta a INSTÂNCIA. A variante do `Label` vale
                         para os 13 call-sites do repo, e o DS manda decidir lá —
                         está no relatório do gate com dono. */
                      className="min-w-0 truncate text-xs font-normal text-text-2 peer-disabled:opacity-100"
                    >
                      {item.rotulo}
                    </Label>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {estado && estado !== "pendente" && (
                      /* `aria-live` porque o estado muda SOZINHO, item a item,
                         enquanto o médico olha — sem ele, quem usa leitor de
                         tela não sabe onde o lote está.

                         ☠️ `text-danger` no ERRO — mapa de status do DS §1.1
                         (`Falhou → danger`), que este painel ignorava. Medido na
                         bancada a 375px: "Falhou" e "Assinado" saíam no MESMO
                         token (`--muted`), MESMO tamanho (12px) e MESMO peso
                         (400) — 5,63:1 os dois no claro, 7,52:1 os dois no
                         escuro. Numa lista em que cada linha é dinheiro
                         irreversível, o estado que pede ação tinha o mesmo peso
                         visual do que deu certo.
                         ⛔ A cor é ACRÉSCIMO, nunca o portador: quem distingue
                         continua sendo a PALAVRA ("Falhou" × "Assinado"), senão
                         o conserto criaria dependência de cor (WCAG 1.4.1).
                         Medido depois: 6,46:1 no claro e 10,07:1 no escuro
                         sobre `--surface`. */
                      <span
                        aria-live="polite"
                        className={`text-xs ${estado === "erro" ? "text-danger" : "text-muted"}`}
                      >
                        {ROTULO_DO_ESTADO[estado]}
                      </span>
                    )}
                    <Button
                      type="button"
                      variant={
                        estado === "erro" || doc?.status === "ERRO" ? "secondary" : "tonal"
                      }
                      size={item.kind === "PRONTUARIO" ? "md" : "sm"}
                      loading={busy === (item.kind === "PRONTUARIO" ? "entry" : item.id)}
                      disabled={loteEmCurso}
                      /*
                       * ☠️ O NOME ACESSÍVEL CARREGA O RÓTULO — cada botão destes
                       * é uma assinatura ICP-Brasil real e cobrada.
                       *
                       * Sem isto, uma consulta com três documentos oferece três
                       * botões chamados `"Assinar"` e nada mais: quem navega por
                       * voz ouve a mesma palavra três vezes e escolhe no escuro.
                       * O desempate da hora tinha chegado ao checkbox e ao botão
                       * de download, e parava aqui.
                       *
                       * ⚠️ O texto visível vem PRIMEIRO (WCAG 2.5.3, *Label in
                       * Name*): quem usa comando de voz diz "Assinar" e o
                       * comando tem de casar.
                       *
                       * ⛔ O prontuário fica de fora de propósito: ele é ÚNICO na
                       * lista e o texto dele (`Assinar prontuário`) já o
                       * identifica. Um `aria-label` ali só repetiria o visível.
                       */
                      aria-label={
                        item.kind === "PRONTUARIO"
                          ? undefined
                          : `${
                              estado === "erro" || doc?.status === "ERRO"
                                ? "Tentar de novo"
                                : "Assinar"
                            } ${item.rotulo}`
                      }
                      onClick={() =>
                        item.kind === "PRONTUARIO"
                          ? onSignProntuario()
                          : doc && onSignDocument(doc)
                      }
                    >
                      {item.kind === "PRONTUARIO"
                        ? "Assinar prontuário"
                        : estado === "erro" || doc?.status === "ERRO"
                          ? "Tentar de novo"
                          : "Assinar"}
                    </Button>
                  </div>
                </div>
              );
            })}

            {/*
              RESUMO DO LOTE — aparece ao fim, INCLUSIVE quando ele abortou no
              meio: abortado também é fim, e é aí que o médico mais precisa
              saber o que ficou de pé.

              🔴 Os números vêm de `SignatureAttempt`, não de contador daqui
              (AC-4.3.3). O caminho de retentar é o próprio botão de lote, que
              continua acima com a seleção preservada.
            */}
            {resumo && (
              /* `tabIndex={-1}`: não entra na tabulação (a ordem de tabulação
                 medida continua com 9 paradas, as mesmas de antes), mas pode
                 RECEBER o foco quando o efeito acima resgata um foco perdido.
                 O par `focus-visible:` é o do DS §4.1 (regra 3), e ele foi
                 MEDIDO aqui: em Chrome, com o documento em foco,
                 `st.matches(':focus-visible')` dá `true` depois de `.focus()`
                 neste `<p>` — inclusive quando a última interação foi de mouse.
                 ⚠️ A primeira medição disse `false` e era do INSTRUMENTO: a
                 aba estava sem foco do sistema, e ali `:focus` também não casava
                 num elemento que `document.activeElement` apontava. O sinal de
                 que é o instrumento é a IMPOSSIBILIDADE — elemento focado que
                 não casa `:focus`. Confira `document.hasFocus()` antes. */
              <p
                ref={resumoRef}
                tabIndex={-1}
                role="status"
                className="text-xs text-text-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                {resumo.assinados} de {resumo.assinados + resumo.falharam + resumo.naoTentados}{" "}
                assinados
                {/* ☠️ CONCORDÂNCIA: com UM item a frase saía *"1 falharam"* e
                    *"1 não tentados"*. Não é hipótese — é a string que a bancada
                    mediu na tela: `1 de 4 assinados · 1 falharam · 2 não
                    tentados`. E o lote de 2 com uma falha é o caso MAIS comum,
                    não o raro. Erro de concordância na única frase que diz ao
                    médico quanto ele pagou é o descuido que faz duvidar do
                    número — e o número aqui vem do `SignatureAttempt`. */}
                {resumo.falharam > 0 &&
                  ` · ${resumo.falharam} ${resumo.falharam === 1 ? "falhou" : "falharam"}`}
                {resumo.naoTentados > 0 &&
                  ` · ${resumo.naoTentados} não ${resumo.naoTentados === 1 ? "tentado" : "tentados"}`}
                {resumo.falharam + resumo.naoTentados > 0 &&
                  " — os que faltam continuam selecionados; clique em assinar de novo."}
              </p>
            )}

            {itens.length === 0 && (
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
