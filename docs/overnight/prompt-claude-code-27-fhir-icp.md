# Épico 27 — Exportação FHIR e a ponte para ICP/RNDS

> Branch: `feat/fhir-export` (base: `dev`, **depois** do Épico 23)
> Ao final, rode `/security-review`.
> Leia antes: `docs/analise-icp-esus-rnds.md` — a estratégia já está lá, e este épico executa a parte de baixo custo dela.

**Sinceridade de escopo primeiro.** RNDS de verdade — transmitir para o DATASUS — é projeto de meses com homologação, certificados, terminologias e consentimento via Conecte SUS. **Não é isso que este épico faz.** Este épico produz **recursos FHIR válidos** que o paciente ou o próximo médico consegue consumir, e deixa o modelo pronto para a transmissão futura custar mapeamento, não recomeço. É o "desenhar FHIR-friendly agora" da recomendação 3 do documento de análise.

Se em algum momento o trabalho exigir decidir sobre transmissão à RNDS, certificado ou homologação, **pare** — isso é outro épico, com dependência externa e jurídica.

---

## Bloco 1 — FHIR como formato do export clínico

O Épico 23 construiu a exportação com um JSON estruturado, modelado para não ser recomeço aqui. Agora produza **FHIR R4** de verdade como formato adicional do mesmo export.

Recursos mínimos, mapeados do que já existe no schema:

- **Patient** ← `Patient`
- **Practitioner** ← o médico (`user`, com CRM)
- **Encounter** ← `Appointment`
- **Composition** / **DocumentReference** ← `ProntuarioEntry` (a nota assinada) e `Document` (atestado, receita)
- **Consent** ← `Consent` (com versão e data — é prova de base legal)
- **Organization** ← a clínica (tenant)

Regras:

- **FHIR R4**, validável contra o perfil base. Não invente extensão sem necessidade.
- Terminologias: onde houver código nacional esperado (CID, por exemplo), deixe o ponto de mapeamento explícito, mesmo que comece sem preencher. Documente o que ficou sem código.
- O bundle sai do mesmo serviço de export do Épico 23 — não duplique a coleta de dados, só acrescente o serializador FHIR ao lado do PDF e do JSON.
- Reaproveite tudo do Bloco 3 de segurança do Épico 23: RBAC no servidor, auditoria, artefato temporário escopado ao tenant, isolamento cross-tenant testado. FHIR não afrouxa nada disso.

---

## Bloco 2 — não prometa interoperabilidade que não entregou

FHIR bem formado **não é** RNDS. Um export FHIR que ninguém validou contra a RNDS não deve, em lugar nenhum da UI ou do marketing, dizer "integrado ao SUS" ou "enviado ao prontuário nacional".

- A UI descreve o que é: "exportação em formato FHIR, padrão interoperável de saúde". Sem sigla que implique homologação.
- Nada de badge "RNDS" ou "Conecte SUS" — isso é exatamente o tipo de promessa que o Épico 21 acabou de arrancar da tabela de planos.
- Use `design:ux-copy` para o texto ficar honesto e ainda soar como o diferencial que é.

---

## Bloco 3 — o mapa do que vem depois (documentar, não construir)

Deixe no relatório o caminho para as duas peças que a análise chama de fast-follow e roadmap, para o próximo épico começar andando:

**ICP-Brasil (o fast-follow real, mais valioso que RNDS no curto prazo).** O `SignaturePort` já está previsto na arquitetura e o adapter BRy existe em mock. O que falta é credencial real (pendência do Fabio, prazo externo) e ligar a assinatura em nuvem (A3, VIDaaS/BirdID) ao "Aprovar e assinar", gravando o PDF assinado (PAdES). Liste o que o mock já cobre e o que falta para o real.

**RNDS/FHIR (roadmap).** Com os recursos FHIR do Bloco 1 prontos, o que resta para transmitir: homologação DATASUS, certificado, consentimento do paciente via Conecte SUS, e o mapeamento de terminologias que ficou pendente. Liste, para virar dimensionamento — não estimativa chutada.

**Atenção regulatória que a análise levanta:** a RDC ANVISA 1.000/2025 (em vigor desde fev/2026) exige integração ao SNCR via API para receita de controlados. Se a Zyma for atender especialidade que prescreve controlado, isso deixa de ser roadmap e vira requisito. Registre como pergunta para o Fabio e o Dudu — não é decisão de engenharia.

---

## Verificação (DoD)

- [ ] Bundle FHIR R4 válido como formato do export, saindo do mesmo serviço do Épico 23
- [ ] Recursos Patient, Practitioner, Encounter, Composition/DocumentReference, Consent, Organization mapeados
- [ ] Pontos de terminologia sem código documentados, não inventados
- [ ] Segurança do Épico 23 preservada: RBAC, auditoria, isolamento cross-tenant testado
- [ ] Nenhuma promessa de RNDS/SUS na UI ou no texto
- [ ] Relatório com o mapa de ICP (fast-follow) e RNDS (roadmap), mais a pergunta sobre SNCR/controlados
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo
- [ ] `/security-review` no diff
- [ ] Relatório em `docs/overnight/RELATORIO-FHIR-EXPORT.md`

---

## Fora do escopo

Transmissão à RNDS, homologação DATASUS, certificado, integração SNCR, ICP real (depende de credencial do Fabio), e-SUS APS. Este épico produz FHIR válido e mapeia o resto. Se esbarrar em qualquer transmissão externa, **pare e registre** — é épico próprio com dependência jurídica.
