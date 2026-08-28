"use client";

import { useState } from "react";
import { Download, FileText, Lock, ShieldCheck, TriangleAlert } from "lucide-react";
import {
  ACESSO_DO_PACIENTE_SEM_RESPOSTA,
  CANONICAL_FIELDS,
  SHARE_SCOPE_LABEL,
  type CanonicalFieldKey,
} from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { validateShareAccess, type SharedContent } from "@/lib/actions/share";
import { chamarAction } from "@/lib/chamar-action";
import { ZymaLogo } from "@/components/brand/zyma-logo";

/**
 * Página pública do paciente: 2º fator → conteúdo read-only do escopo.
 * Mobile-first, simples, sem depender de cor (handoff §Acessibilidade).
 */
export function ShareAccess({ token }: { token: string }) {
  const [factor, setFactor] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [content, setContent] = useState<SharedContent | null>(null);

  /**
   * 🔴 O ÚNICO CLIQUE DA **B446** CUJO LEITOR NÃO É O MÉDICO.
   *
   * Classe de LEITURA: `validateShareAccess` não cria nada além da linha de
   * `ShareAccessLog` da própria tentativa (verdadeira — houve mesmo uma segunda
   * tentativa), e converge: ou o segundo fator confere, ou a recusa é a mesma.
   *
   * ☠️ **A frase avisa que as tentativas são contadas, e isso é obrigatório
   * aqui.** A action tem rate limit por `token+IP` (`lib/actions/share.ts:225`,
   * `max: 8` em 15 min). Mandar "tente de novo" sem dizer isso empurra o paciente
   * para o teto e o tranca fora do próprio prontuário por 15 minutos — o defeito
   * OPOSTO ao que a família combate, e que só aparece nesta superfície.
   *
   * ⚠️ **O texto sai por DOIS canais de propósito, e é a única superfície da
   * família em que isso se justifica.** O `toast` é a garantia uniforme do helper;
   * o `<p role="alert">` desta tela é o canal que **fica**. Quem lê é um paciente
   * num celular, possivelmente idoso: um toast que some em segundos não é canal
   * para quem talvez precise reler antes de digitar de novo. O `role="alert"` já
   * existia e já era como esta página fala.
   *
   * ⚠️ Sem gesto — classe de leitura não aceita —, e não haveria o que recarregar:
   * a página não mostra estado nenhum antes da validação.
   */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    /*
     * ☠️ A GUARDA QUE FALTAVA, E ELA NÃO É REDUNDANTE COM O `loading` DO BOTÃO.
     *
     * **Medido nesta grade**: o `Button` do DS neutraliza o `onClick` enquanto
     * carrega (`onClick={carregando ? undefined : props.onClick}`) e usa
     * `aria-disabled` em vez de `disabled` — de propósito, para não perder o foco
     * (a razão está escrita no `packages/ui/src/button.tsx`). Só que este botão é
     * `type="submit"`: o clique **submete o formulário** sem passar pelo
     * `onClick`, e a trava anunciava sem barrar nada.
     *
     * O custo do segundo envio não é artefato clínico — `validateShareAccess` é
     * idempotente —, é o TETO: são 8 tentativas por `token+IP` em 15 minutos, e
     * um toque duplo do paciente queimava duas de uma vez.
     */
    if (pending) return;
    setPending(true);
    setError(null);
    const res = await chamarAction(
      () => validateShareAccess({ token, secondFactor: factor }),
      { semResposta: ACESSO_DO_PACIENTE_SEM_RESPOSTA, rotulo: "share-validar-acesso" },
    );
    setPending(false);
    if (!res) {
      setError(ACESSO_DO_PACIENTE_SEM_RESPOSTA);
      return;
    }
    if (!res.ok || !res.data) {
      setError(res.ok ? "Falha ao validar." : res.error);
      return;
    }
    setContent(res.data);
  }

  if (!content) {
    return (
      <>
        <ZymaLogo title="Zyma" className="h-9 w-auto self-center text-primary" />
        <Card>
          <CardHeader>
            <CardTitle as="h1" className="flex items-center gap-2 text-text">
              <Lock aria-hidden className="size-5 text-primary" strokeWidth={1.5} />
              Acesso do paciente
            </CardTitle>
            <CardDescription>
              Seu profissional de saúde compartilhou informações com você. Para proteger seus
              dados, confirme sua identidade.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} noValidate className="flex flex-col gap-4">
              {error && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="share-factor-input">
                  Código de acesso ou data de nascimento
                </Label>
                <Input
                  id="share-factor-input"
                  value={factor}
                  onChange={(e) => setFactor(e.target.value)}
                  placeholder="Ex.: 123456 ou 15/03/1980"
                  inputMode="numeric"
                  autoComplete="off"
                  required
                />
                <p className="text-xs text-muted">
                  O código foi enviado junto com este link por quem atendeu você.
                </p>
              </div>
              <Button type="submit" className="w-full" loading={pending}>
                Ver minhas informações
              </Button>
            </form>
          </CardContent>
        </Card>
      </>
    );
  }

  return (
    <>
      <ZymaLogo title="Zyma" className="h-9 w-auto self-center text-primary" />
      <div className="flex flex-col gap-4">
        <Card className="p-6">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-primary">
            <ShieldCheck aria-hidden className="size-3.5" strokeWidth={2} />
            {SHARE_SCOPE_LABEL[content.scope]}
          </p>
          <h1 className="mt-1 text-h2 text-text">{content.patientName}</h1>
          <p className="text-sm text-text-2">
            {content.clinicName} · acesso válido até{" "}
            {new Date(content.expiresAt).toLocaleDateString("pt-BR")}
          </p>
        </Card>

        {content.documents.length > 0 && (
          <Card className="p-6">
            <h2 className="mb-3 text-h3 text-text">Seus documentos</h2>
            <ul className="flex flex-col gap-2">
              {content.documents.map((d, i) => (
                <li key={i}>
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    /* ⚠️ `flex-wrap` + `basis-40` MEDIDOS no gate
                       `conserta-design-ruim` do delta 32d05f7..ea45416
                       (bancada a 375/320px). É o MESMO padrão que
                       `documents-list.tsx` já usa na lista do médico — e que
                       esta lista não tinha herdado.

                       Sem eles, a pílula `shrink-0` comia 116px do título:
                       215px → 99px a 375px, e 44px a 320px. Medido: duas
                       "Pedido de exame — ..." diferentes viravam AMBAS
                       "Pedi…" — o paciente não conseguia dizer qual PDF
                       estava baixando.

                       Com o wrap, a pílula desce inteira e o título volta a
                       241px (375px) e 186px (320px) — as duas voltam a se
                       distinguir. ⚠️ `basis-40` é o que faz a quebra
                       acontecer: `flex-1` sozinho é `flex:1 1 0%`, e com
                       base 0 a linha "cabe" sempre e o título é espremido em
                       vez de a pílula descer. No DESKTOP nada muda — o
                       `max-w-lg` (512px) comporta os dois na mesma linha e a
                       fileira segue com 44px (medido). */
                    className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-md border border-border px-3 py-2.5 text-sm font-semibold text-text transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                  >
                    <FileText aria-hidden className="size-4 shrink-0 text-primary" strokeWidth={1.5} />
                    <span className="min-w-0 flex-1 basis-40 truncate">{d.title}</span>
                    {/*
                      🔴 Quem lê esta página é o PACIENTE — a pessoa com menos
                      condição de saber que aquele PDF é de teste, e a que
                      levaria o papel à farmácia. A tarja existe DENTRO do
                      arquivo; quem olha a lista de links não vê nada.
                    */}
                    {d.semValidade && (
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-warning/40 bg-surface-warning px-2 py-0.5 text-xs font-medium text-text">
                        <TriangleAlert
                          aria-hidden
                          className="size-3 text-warning-strong"
                          strokeWidth={2}
                        />
                        Sem validade
                      </span>
                    )}
                    <Download aria-hidden className="size-4 shrink-0" strokeWidth={1.5} />
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">
              Os links de download expiram em alguns minutos. Recarregue se precisar.
            </p>
          </Card>
        )}

        {content.documents.length === 0 && (
          <Card className="p-6 text-sm text-text-2">
            Nenhum documento disponível neste compartilhamento.
          </Card>
        )}

        {content.orientacoes && (
          <Card className="p-6">
            <h2 className="mb-2 text-h3 text-text">Orientações para você</h2>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-text-2">
              {content.orientacoes}
            </p>
          </Card>
        )}

        {content.prontuario && (
          <Card className="p-6">
            <h2 className="mb-3 text-h3 text-text">Registro da consulta</h2>
            <dl className="flex flex-col gap-3">
              {(Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[]).map((key) => {
                const value = content.prontuario?.[key];
                if (!value || (Array.isArray(value) && value.length === 0)) return null;
                return (
                  <div key={key}>
                    <dt className="text-xs font-semibold text-muted">
                      {CANONICAL_FIELDS[key].label}
                    </dt>
                    <dd className="mt-0.5 whitespace-pre-wrap text-sm text-text">
                      {Array.isArray(value) ? value.join("; ") : value}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </Card>
        )}

        <p className="text-center text-xs text-muted">
          Documento disponibilizado pela sua clínica via Zyma. Em caso de dúvida,
          fale diretamente com seu profissional de saúde.
        </p>
      </div>
    </>
  );
}
