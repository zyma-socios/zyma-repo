# Validação do documento jurídico (Política de Privacidade e Termos) — 20/07/2026

> Análise do PDF "Politica_Privacidade_e_Termos_de_Consentimento.pdf" (v1.0, 14 seções) contra o produto REAL e os requisitos LGPD/CFM. **Isto não é parecer jurídico** — é validação de aderência ao produto e checklist técnico-regulatório. O texto final deve passar pelo advogado (Dudu) antes do go-live.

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

### 5. Promessa de evidência de aceite sem implementação
§3.3 promete registrar "data, hora, IP, identificador e versão aceita". **O signup atual não tem checkbox de aceite nem registro de evidência.** Ou se implementa (recomendado — é o prompt 7 desta pasta), ou se remove a promessa. Implementar também o §13 (nova versão ⇒ novo aceite no próximo login).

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

- `prompt-claude-code-7-legal-consent.md` (novo): checkbox de aceite no signup + tabela `TermsAcceptance` (userId, versão, IP, user-agent, timestamp) + página `/privacidade` renderizando o texto real versionado + re-aceite quando a versão mudar + e-mail do DPO no rodapé. Roda **depois** que o Dudu devolver o texto corrigido (as lacunas 1–5 acima).
- O texto v1.0 enviado fica em `docs/legal/politica-v1.0.md` como fonte (o prompt 7 instrui a criação).
- `CONSENT_TERM_VERSION` só muda quando o termo de gravação real chegar (lacuna "O que não cobre" #1).

## Checklist para o Dudu (resumo acionável)

- [ ] Inserir cláusula de gravação/IA/descarte de áudio/modo manual (lacuna 1)
- [ ] Reescrever §7 para consentimento colhido pelo médico + portal por link + menores (lacuna 2)
- [ ] Ajustar §4.5 para transferência sistemática a subprocessadores de IA + categorias (lacuna 3)
- [ ] Preencher Controladora (CNPJ/endereço) e definir e-mail do DPO (lacuna 4)
- [ ] Manter §3.3 (nós implementamos a evidência — prompt 7) (lacuna 5)
- [ ] Revisar citações (art. 8º LGPD; CFM 2.381/2024; retirar ou justificar 2.314/2022)
- [ ] Escrever o termo curto de consentimento de gravação (artefato separado, linguagem leiga)
