import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import { Button } from "@repo/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { requireAppContext } from "@/lib/app-context";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { FAQ, FINANCE_GLOSSARY, FIRST_STEPS } from "@/components/ajuda/help-content";
import { HelpFaq } from "@/components/ajuda/help-faq";
import { HelpFirstSteps } from "@/components/ajuda/help-first-steps";
import { HelpGlossary } from "@/components/ajuda/help-glossary";
import { RestoreFirstSteps } from "@/components/ajuda/restore-first-steps";
import { getFirstSteps } from "@/lib/first-steps";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ajuda" };

/**
 * Ajuda (Épico 16, Bloco 5.2): página de consulta, aberta a todos os papéis
 * (nav.ts marca roles ALL). Conteúdo estático em components/ajuda, sem
 * consulta ao banco: aqui só exigimos sessão e clínica ativa.
 */
export default async function AjudaPage() {
  const ctx = await requireAppContext();
  // Entrada permanente do checklist de primeiros passos (Épico 22).
  const firstSteps = await getFirstSteps(ctx);

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <PageHeader
          title="Ajuda"
          description="Como usar o Zyma no dia a dia da clínica: os primeiros passos de cada módulo, o vocabulário do financeiro e as dúvidas que mais aparecem."
        />
      </Reveal>

      <Reveal index={1}>
        <Card>
          <CardHeader>
            <CardTitle as="h2">Primeiros passos por módulo</CardTitle>
            <CardDescription>
              Se você está começando agora, siga nesta ordem. Leva uma tarde.
            </CardDescription>
            <div className="mt-2">
              <RestoreFirstSteps dismissed={firstSteps.dismissed} />
            </div>
          </CardHeader>
          <CardContent>
            <HelpFirstSteps modules={FIRST_STEPS} />
          </CardContent>
        </Card>
      </Reveal>

      <Reveal index={2}>
        <Card>
          <CardHeader>
            <CardTitle as="h2">Glossário do financeiro</CardTitle>
            <CardDescription>
              O que cada palavra da tela de finanças quer dizer, com a diferença
              entre as que costumam ser confundidas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <HelpGlossary entries={FINANCE_GLOSSARY} />
          </CardContent>
        </Card>
      </Reveal>

      <Reveal index={3}>
        <Card>
          <CardHeader>
            <CardTitle as="h2">Perguntas frequentes</CardTitle>
            <CardDescription>
              Toque em uma pergunta para abrir a resposta.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <HelpFaq items={FAQ} />
          </CardContent>
        </Card>
      </Reveal>

      <Reveal index={4}>
        <Card>
          <CardHeader>
            <CardTitle as="h2">Não achou o que precisava?</CardTitle>
            <CardDescription>
              Abra um chamado e a nossa equipe responde aqui dentro, no mesmo
              lugar — em dias úteis, no horário comercial.
            </CardDescription>
          </CardHeader>
          {/*
           * O `mailto:` daqui saiu na 4.2 (SPEC-WEB-SITE sprint 4). O e-mail
           * mandava a conversa para fora do produto: sem histórico na tela, sem
           * status, sem jeito de a pessoa reler o que já foi respondido — e
           * ainda convidava a colar print de prontuário num canal que não é
           * nosso. O chamado guarda a thread onde ela é auditável.
           */}
          <CardContent className="flex flex-col items-start gap-2">
            <Button asChild size="md">
              <Link href="/suporte">
                <LifeBuoy aria-hidden className="size-4 shrink-0" strokeWidth={1.5} />
                Abrir um chamado
              </Link>
            </Button>
            <p className="text-small text-text-2">
              Conte o que você estava fazendo, o que esperava que acontecesse e o
              que apareceu na tela. Não escreva nome nem dado de paciente — e
              nunca mande senhas.
            </p>
          </CardContent>
        </Card>
      </Reveal>
    </div>
  );
}
