# Handoff jurídico → Dudu — o que falta pro go-live da Zyma

> **Para:** Dudu (jurídico/compliance) · **De:** Fabio
> **Base:** `docs/overnight/03-validacao-juridica.md` (validação do PDF v1.0 contra o produto real) + texto versionado em `packages/contracts/src/legal.ts` (`v1.0-rascunho`).
> **Este é o último bloqueador de lançamento.** Todo o resto — domínio, e-mail, Stripe, deploy, segurança de banco — já está feito.

## Situação em uma frase

O documento v1.0 (o PDF que você redigiu) é uma base sólida e bem estruturada, mas **não pode ser publicado como está**: tem 5 lacunas materiais em relação ao que o produto realmente faz. A mais grave é que ele **não menciona a gravação de áudio da consulta** — que é o coração da Zyma. Enquanto isso não volta corrigido, a flag `NEXT_PUBLIC_TERMS_DRAFT` fica ligada e **não há go-live**.

## São dois documentos, não um

1. **Política de Privacidade + Termos** (as 14 seções que você já redigiu) — corrigir as lacunas abaixo.
2. **Termo curto de consentimento de gravação** — artefato **separado**, mostrado ao paciente no início da consulta, em linguagem leiga. Hoje é placeholder no app. Precisa citar: gravação, uso de IA, descarte do áudio, e o direito de recusar (existe modo manual, sem gravação).

## As 5 lacunas a corrigir

**1. Gravação de áudio + IA — ausentes (crítico).** Inserir cláusula (em 4.2/4.3 e no §7) cobrindo: o que é gravado (áudio ambiente da consulta), finalidade, quem processa (transcrição + estruturação por IA), **descarte do áudio após o processamento** (diferencial forte de LGPD — minimização, art. 6º III), que o rascunho da IA é **sempre revisado e aprovado pelo médico** (mitiga o art. 20 — decisão automatizada), e a **alternativa sem gravação** (modo manual = direito de recusa real).

**2. Consentimento do paciente pressupõe cadastro que não existe (crítico).** O §7 assume que o paciente "se cadastra" e aceita por checkbox. No produto, **paciente não tem conta**: é registrado pela clínica, e o consentimento de gravação é colhido presencialmente pelo médico no início da consulta (registrado no banco com versão/data). Reescrever o §7 para: (a) consentimento colhido pelo Médico Gestor e registrado na plataforma; (b) aviso de privacidade exibível no portal do link do paciente (`/p/[token]`); (c) menores via responsável legal (o produto atende pediatria).

**3. Transferência internacional subestimada.** O §4.5 diz "eventuais transferências". Na prática é **sistemática**: áudio → Deepgram (EUA) e texto → Anthropic (EUA) em toda consulta com IA. Assumir como regra para os subprocessadores de IA, citar salvaguardas (cláusulas contratuais, art. 33) e manter a lista por **categorias** de suboperador (infra/armazenamento, transcrição de voz, processamento de linguagem, pagamentos, e-mail) — categoria basta, sem nomear fornecedor.

**4. Dados da controladora + canal do DPO — placeholders.** O §1.2 não traz razão social/CNPJ/endereço, e o §12 remete a um canal genérico. ✅ **Boa notícia: o canal do DPO já existe** — `privacidade@zymaclinic.com.br` já está configurado e encaminha pra uma inbox monitorada. Falta só **os dados da PJ** (CNPJ + endereço), quando a empresa estiver constituída.

**5. Evidência de aceite (§3.3) — manter.** A engenharia vai implementar o registro (checkbox de aceite + tabela `TermsAcceptance` com IP, versão, timestamp), então **mantenha a promessa** — não precisa remover. Isso roda depois que você devolver o texto corrigido.

## Ajustes menores (recomendados)

- Citação do aceite: usar **art. 8º, §1º–§6º** da LGPD (prova de consentimento), não só o art. 6º IX.
- CFM: avaliar citar a **2.381/2024** (documentos médicos eletrônicos — o app já imprime no rodapé dos PDFs); **retirar ou justificar a 2.314/2022** (telemedicina — a Zyma não faz teleconsulta hoje).
- §5.1: dizer "criptografia em trânsito **e em repouso**" (o stack já suporta: TLS + SSE-KMS/Neon).
- Cookies: mencionar que só há cookies essenciais de sessão, sem tracking (é verdade e é ponto forte).

## Decisões que dependem de nós (pra você fechar o texto)

- **⚠️ ANVISA / RDC 1.000/2025 — decide pra quem vendemos no dia 1.** A Zyma vai atender especialidade que prescreve controlado (psiquiatria, neurologia, clínico com ansiolítico)? **Se sim**, a integração ao SNCR vira **requisito regulatório de lançamento** (não roadmap), e hoje o sistema emite receita sem distinguir controlado de comum. Precisamos bater isso antes.
- Transcrição bruta + rascunho da IA entram no **export do paciente** (portabilidade LGPD)? (O Épico 23 vai parar e perguntar.)
- Dados da PJ (CNPJ, endereço) — depende de a empresa estar constituída.

## O que a engenharia já cuida (pra você não se preocupar)

As páginas `/privacidade` e `/termos` já renderizam o texto versionado; o checkbox de aceite + evidência roda **depois** que você devolver o texto; a versão do termo de gravação (`CONSENT_TERM_VERSION`) só muda quando o texto real chegar. Quando o texto aprovado voltar, é só substituir as seções em `legal.ts` e subir a versão — dispara o re-aceite automático no próximo login.

---

> **Nota:** este handoff não é parecer jurídico — é a lista de aderência ao produto. O texto final é seu, e passa por você antes do go-live.
