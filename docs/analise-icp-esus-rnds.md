# Análise — Integrar ICP-Brasil e e-SUS/RNDS na Zyma

> Estratégia + viabilidade. Não é parecer jurídico — validar com advogado (Dudu). Fontes ao final.

## 1. ICP-Brasil (assinatura digital) — alto valor, complexidade média
**Base legal:** MP 2.200-2/2001 (validade jurídica: autenticidade, integridade, não-repúdio); CFM 2.299/2021 (documentos médicos eletrônicos). Controlados: **RDC ANVISA 1.000/2025** (vigor fev/2026) exige **integração ao SNCR via API** para Notificações de Receita (A/B/B2), especiais e de retenção.

**Como integrar:**
- Via **BSP/AC** com **assinatura em nuvem (A3)** — VIDaaS, BirdID, SafeID etc.: médico assina por app/PIN, **sem token físico** (melhor UX). Aceitar também certificado próprio do médico.
- Ao "Aprovar e assinar": assinar o `ProntuarioEntry` e os documentos (PAdES no PDF). Guardar assinado (S3). Tudo atrás do **`SignaturePort`** (já previsto como pós-MVP na arquitetura).
- **SNCR** (só se suportar controlados): módulo separado que registra a receita na API do SNCR.

**Benefícios p/ Zyma:**
- Prontuário/receita/atestado com **validade jurídica** — o diferencial que justifica preço maior.
- Casa com "compartilhar com o paciente": documento assinado é aceito na farmácia/onde for.
- Compliance, não-repúdio, trilha; caminho de certificação SBIS/CFM.

**Caveats:** custo por assinatura/certificado; exige o médico ter certificado (nuvem resolve a fricção); SNCR só p/ controlados (mais escopo). Pós-MVP, mas **fast-follow forte**.

## 2. e-SUS / RNDS (interoperabilidade) — estratégico, pesado
**Distinção:** **e-SUS APS** = software do SUS p/ atenção primária (UBS) — relevante só se mirar clínicas que atendem SUS. **RNDS** = Rede Nacional de Dados em Saúde (Ministério/DATASUS), padrão **FHIR** — o jogo nacional. Desde out/2025 **unifica rede privada e pública** (histórico no Conecte SUS / Meu SUS Digital).

**Como integrar:** enviar recursos **FHIR** à RNDS via APIs do DATASUS (Portal de Serviços), com **homologação**, certificados e **consentimento do paciente via Conecte SUS**; seguir guias de implementação e terminologias.

**Benefícios p/ Zyma:** continuidade de cuidado (registro entra no prontuário nacional); **contexto mais rico p/ o scribe** (histórico do paciente); posicionamento future-proof.

**Caveats:** complexo (FHIR, terminologias, burocracia DATASUS); foco Zyma é **privado** → ROI de curto prazo menor. **Roadmap.**

## 3. Recomendação / sequência
1. **ICP-Brasil (assinatura em nuvem) = fast-follow prioritário** pós-core. Atrás do `SignaturePort`. Torna os documentos usáveis + argumento de venda.
2. **SNCR** = módulo **condicional** (só se atender especialidades que prescrevem controlados).
3. **RNDS/FHIR = roadmap.** Já desenhar o modelo de dados **FHIR-friendly** (recursos, terminologias) para reduzir o custo do mapeamento futuro.
4. **e-SUS APS** = só se mirar clínicas SUS (fora do foco atual: consultório privado).
5. Validar bases legais/contratos (BSP, DPA, consentimento RNDS) com advogado.

## Fontes
- ICP-Brasil / prescrição eletrônica / RDC ANVISA 1.000/2025 (SNCR); CFM 2.299/2021; MP 2.200-2/2001.
- RNDS (FHIR, DATASUS, Conecte SUS); integração público-privada a partir de out/2025.
