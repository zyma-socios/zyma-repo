# Análise — Compartilhar informações com o paciente (link online)

> Verificação jurídica + viabilidade técnica. **Não é parecer jurídico** — validar com advogado (Dudu). Fontes ao final.

## 1. Jurídico (é viável, com condições)
- **Os dados do prontuário pertencem ao paciente.** LGPD art. 6º IV (livre acesso) e art. 18 (direito de acesso, correção, portabilidade). Código de Ética Médica **art. 70**: é vedado ao médico negar ao paciente acesso ao próprio prontuário. → dar acesso é *alinhado ao direito*, não um risco em si.
- **Mas é dado sensível** (LGPD art. 11): segurança reforçada; a clínica (controladora) responde pela proteção (art. 46–49). Prontuário deve ser criptografado e com acesso controlado.
- **O médico controla o escopo (art. 70, parte final):** pode restringir o que expõe se o acesso "ocasionar riscos ao paciente ou a terceiros". Logo, não expor raciocínio/hipóteses por padrão.
- **Guarda continua da clínica** — compartilhar não transfere a guarda do prontuário.
- **Só ao próprio paciente** (ou representante/menor): **autenticar é obrigatório** para não divulgar a terceiro.
- **CFM 2.381/2024** normatiza a emissão de documentos médicos (receita/atestado) — relevante para os documentos compartilhados.

## 2. O que compartilhar
- **Padrão seguro:** documentos (receita, atestado, pedido de exame) + orientações/resumo ao paciente (linguagem acessível).
- **Prontuário clínico completo** (hipóteses, conduta detalhada): **só a critério do médico** (art. 70 risco). Não expor por padrão.

## 3. Viabilidade técnica (alta)
**MVP recomendado — link seguro com 2º fator:**
- Token **opaco de 128 bits** (não adivinhável); enviado por WhatsApp/e-mail/SMS.
- Ao abrir, **confirmar identidade**: OTP por SMS/e-mail (mais forte) ou data de nascimento / últimos dígitos do CPF (mínimo).
- Página **read-only** mostra só o escopo permitido; **expira** (ex.: 7–30 dias), **revogável**; **cada acesso logado** (AuditLog).
- PDFs via **signed URL curta** do S3; HTTPS; **sem PHI na URL**; rate-limit; `noindex`.
- **Modelo de dados:** `PatientShareLink { id, tenantId, patientId, scope (DOCS|DOCS_ORIENTACOES|PRONTUARIO), tokenHash, secondFactorHash, expiresAt, revokedAt, createdBy }` + `ShareAccessLog`. Rota pública `/p/[token]` **fora** do app-auth, com verificação do 2º fator.

**Roadmap:** portal do paciente com conta própria (autenticação forte, histórico, agendamento).

## 4. Riscos e mitigações
- Link adivinhável → token 128-bit + 2º fator + expiração.
- Encaminhamento a terceiros → 2º fator (idealmente OTP) + expiração + revogação.
- Exposição indevida de raciocínio clínico → **escopo escolhido pelo médico**.
- Menor de idade / incapaz → acesso pelo responsável legal.
- Accountability (LGPD) → auditoria + previsão na política de privacidade + consentimento do paciente.

## 5. Recomendação
- **MVP:** link seguro (documentos + orientações) com **2º fator + expiração + revogação + auditoria**; médico escolhe o escopo. Validar base legal e textos com advogado.
- **Roadmap:** portal do paciente com conta.

## 6. No design (onde entra)
- Na **revisão/documentos** e na **ficha do paciente**: botão **"Compartilhar com o paciente"** → escolher **escopo** (documentos / +orientações / prontuário), **método de envio**, **validade** e o **2º fator**. Mostrar o link, o status ("visualizado em…") e o botão **Revogar**.

## Fontes
- LGPD e direito de acesso ao prontuário (dado sensível de saúde).
- Código de Ética Médica art. 70; propriedade dos dados x guarda; CFM 2.381/2024 (emissão de documentos).
