# Validação do documento jurídico (Política de Privacidade e Termos) — 20/07/2026

> Análise do PDF "Politica_Privacidade_e_Termos_de_Consentimento.pdf" (v1.0, 14 seções) contra o produto REAL e os requisitos LGPD/CFM. **Isto não é parecer jurídico** — é validação de aderência ao produto e checklist técnico-regulatório. O texto final deve passar pelo advogado (Dudu) antes do go-live.
>
> ⚠️ **Atualizado em 31/08/2026**: a lacuna 5 (evidência de aceite) foi
> **RESOLVIDA no código** desde então — ver a nota na própria seção, abaixo.
> As lacunas 1–4 são de TEXTO jurídico e não têm como se resolver sozinhas;
> permanecem como estavam em 20/07, sem verificação nova nesta atualização.

## Veredito

Base sólida e bem estruturada (papéis Controlador/Operadora corretos para SaaS de saúde B2B2C, bases legais, retenção CFM 20 anos, limitação de responsabilidade, DPO, aceite eletrônico com evidências). **Mas NÃO está pronto para publicar**: tem 5 lacunas materiais em relação ao que o produto realmente faz — a mais grave é não mencionar a gravação de áudio da consulta, que é o coração da Zyma. E ele **não substitui** o termo de consentimento de gravação usado dentro do app (`lib/legal.ts`, `CONSENT_TERM_VERSION "v1-gravacao-ambiente"`): são dois artefatos distintos.

## Lacunas materiais (corrigir antes de publicar)

### 1. Gravação de áudio e IA — AUSENTES (crítico)
O documento não menciona em nenhum lugar: gravação do áudio ambiente da consulta; transcrição automática (ASR); estruturação do prontuário por IA; revisão e aprovação obrigatórias pelo médico; **descarte do áudio após o processamento** (que é um diferencial LGPD forte do produto — data minimization, art. 6º III). Precisa de cláusula própria (em 4.2/4.3 + no termo do paciente §7) cobrindo: o que é gravado, finalidade, quem processa, descarte do áudio, que o rascunho da IA é sempre revisado/aprovado pelo médico (mitiga art. 20 — decisão automatizada), e a alternativa sem gravação (modo manual existe no produto — direito de recusa real).

### 2. Consentimento do Paciente pressupõe cadastro que não existe (crítico)
§1.4 e §7 assumem que o Paciente "se cadastra na Plataforma" e aceita via checkbox no cadastro. **No produto atual, paciente não tem conta**: é registrado pela clínica, e o consentimento de gravação é colhido presencialmente no início da consulta (checkbox marcado pelo médico atestando o consentimento verbal — `Consent` no banco com `termVersion`). O acesso do paciente é só por link compartilhado (`/p/[token]`), sem cadastro. Ajustar o §7 para refletir: (a) consentimento colhido pelo Médico Gestor e registrado na Plataforma (com versão/data — o app já faz); (b) aviso de privacidade exibível ao paciente no portal do link compartilhado; (c) menores: consentimento pelo responsável legal (o produto atende pediatria — hoje o texto só trata menores como "usuários da conta", §3.1).

### 3. Transferência internacional subestimada
§4.5 diz "eventuais transferências". Na prática a transferência é **sistemática**: áudio → Deepgram (EUA) e texto → Anthropic/Google (EUA) em toda consulta com IA. O armazenamento primário fica no Brasil (S3 `sa-east-1`, Postgres Neon — conferir região do Neon). Recomendação: assumir a transferência como regra para os subprocessadores de IA, citar salvaguardas (cláusulas contratuais, art. 33) e manter lista de categorias de suboperadores (infra/armazenamento, transcrição de voz, processamento de linguagem, pagamentos [Stripe], e-mail [Resend]) — categorias bastam, sem precisar nomear fornecedor.

### 4. Identificação da Controladora e canal do DPO — placeholders
§1.2 não traz razão social/CNPJ/endereço; §12 remete a "canal disponibilizado na Plataforma" que **hoje não existe**. Necessário: dados da PJ (quando constituída) e um e-mail real de privacidade (ex.: privacidade@zyma...) publicado em `/privacidade` e no rodapé do site. Sem canal, o §12 é promessa vazia — risco perante ANPD.

### 5. ✅ RESOLVIDA em código (verificado em 31/08/2026) — Promessa de evidência de aceite
§3.3 promete registrar "data, hora, IP, identificador e versão aceita". **Quando esta análise foi escrita (20/07), o signup não tinha checkbox de aceite nem registro de evidência.** Isso mudou: hoje existem, ponta a ponta —
- checkbox no cadastro (`apps/web/app/(auth)/signup/page.tsx`, com o próprio botão de Google desabilitado até marcar);
- a tabela `terms_acceptance` grava `userId`, `version`, `ip` (`x-forwarded-for`/`x-real-ip`), `userAgent` (truncado a 500 chars) e o timestamp, em `apps/web/lib/actions/legal.ts` (`recordTermsAcceptance`);
- `/privacidade` (`apps/web/app/privacidade/page.tsx`) renderiza o texto versionado;
- **o §13 também está coberto**: existe um gate de re-aceite (`apps/web/components/legal/terms-gate.tsx`, consumido em `app/(app)/layout.tsx`) que compara a versão aceita contra `TERMS_VERSION` (`apps/web/lib/legal-terms.ts`) e bloqueia até re-aceitar quando a versão muda.

**O que isto NÃO resolve**: o TEXTO que a página `/privacidade` exibe ainda é o v1.0 com as lacunas 1–4 abaixo — a evidência de aceite ficou pronta, o conteúdo do que se aceita continua pendente do Dudu.

## Ajustes menores (recomendados)

- **Citação legal do aceite**: art. 6º, IX da LGPD é o princípio da responsabilização — para prova de consentimento o encaixe natural é o **art. 8º, §1º-§6º**. Conferir com o advogado.
- §4.3 cita CFM 1.821/2007 e **2.314/2022 (telemedicina)** — a Zyma não faz teleconsulta hoje; avaliar citar também **CFM 2.381/2024** (emissão de documentos médicos eletrônicos, que o app já imprime no rodapé dos PDFs) e, quando a assinatura ICP entrar, a CFM 2.299/2021.
- §5.1: dizer "criptografia em trânsito **e em repouso**" (o stack já suporta: TLS + SSE-KMS/Neon).
- Cookies: mencionar que só há cookies essenciais de sessão (sem tracking) — hoje é verdade e é um ponto forte.
- Financeiro (§8): ok e já compatível com o Épico 6 (registro de honorários; a Controladora não intermedia pagamento de paciente).

## O que este documento NÃO cobre (artefatos separados ainda necessários)

1. **Termo de consentimento de gravação** (in-app, mostrado no início da consulta) — substitui o placeholder `CONSENT_TERM_TEXT` de `lib/legal.ts` e ganha nova versão (`v2-...`) quando o texto real entrar. Deve ser curto, em linguagem leiga, e citar: gravação, IA, descarte do áudio, direito de recusar (modo manual).
2. **Aviso de privacidade do portal do paciente** (`/p/[token]`) — 2 parágrafos + link para a política.
3. **DPA/Acordo de operador** (anexo B2B para clínicas maiores) — pós-MVP, mas o §6 já ajuda.

## Como fica no produto (já refletido nos prompts)

- `prompt-claude-code-7-legal-consent.md` (novo): checkbox de aceite no signup + tabela `TermsAcceptance` (userId, versão, IP, user-agent, timestamp) + página `/privacidade` renderizando o texto real versionado + re-aceite quando a versão mudar + e-mail do DPO no rodapé. ✅ **A parte de CÓDIGO já rodou** (ver a nota da lacuna 5) — falta só o e-mail do DPO publicado (lacuna 4) e o TEXTO que a página renderiza, que segue esperando o Dudu devolver as lacunas 1–4.
- O texto v1.0 enviado fica em `docs/legal/politica-v1.0.md` como fonte (o prompt 7 instrui a criação).
- `CONSENT_TERM_VERSION` só muda quando o termo de gravação real chegar (lacuna "O que não cobre" #1).

## Checklist para o Dudu (resumo acionável)

- [ ] Inserir cláusula de gravação/IA/descarte de áudio/modo manual (lacuna 1)
- [ ] Reescrever §7 para consentimento colhido pelo médico + portal por link + menores (lacuna 2)
- [ ] Ajustar §4.5 para transferência sistemática a subprocessadores de IA + categorias (lacuna 3)
- [ ] Preencher Controladora (CNPJ/endereço) e definir e-mail do DPO (lacuna 4)
- [x] ✅ Manter §3.3 — **implementado em código** (lacuna 5, verificado 31/08/2026); nada pendente aqui além do texto em si (lacunas 1–4)
- [ ] Revisar citações (art. 8º LGPD; CFM 2.381/2024; retirar ou justificar 2.314/2022)
- [ ] Escrever o termo curto de consentimento de gravação (artefato separado, linguagem leiga)
