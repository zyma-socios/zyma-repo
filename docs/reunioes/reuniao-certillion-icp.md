# Reunião Certillion — dúvidas pendentes para implementar a assinatura ICP

> **Data:** 10/08/2026 · **Fornecedor:** Certillion — produto da **E-SEC Tecnologia em Segurança de Dados** (Florianópolis/SC)
> **Alternativa em mesa:** BRy Tecnologia — conta já criada, adapter já escrito, nunca exercitado.
> **O que esta reunião destrava:** sprint 7 da `SPEC-WEB-SITE`, que é bloqueio de go-live.
>
> Base: documentação pública da Certillion (kit de integração 0.3-beta no GitHub, OpenAPI, termos de
> uso) + SPEC interna. A **§9 lista o que a doc pública já responde** — não gastar reunião com aquilo.

---

## As 8 perguntas que não podem faltar

| # | Pergunta | Por que decide algo |
|---|---|---|
| **1** | Vocês têm produto ou perfil específico para **documento médico**, com metadados no padrão CFM/CFF/ITI, ou é a API genérica e os metadados, o rodapé e o QR são nossos? | A BRy insere os metadados dentro do preço. Se aqui é nosso, **vira desenvolvimento a mais** — e precisa entrar na conta |
| **2** | A **política de assinatura** (AD-RB / AD-RT / AD-RC / AD-RA) afeta o preço? E **AD-RA está disponível em PAdES**, ou só em CAdES? | Se não afetar o preço, o prontuário vai para **AD-RA sem custo extra** e a retenção de 20 anos se resolve (P19). Mas a doc de vocês diz que PAdES "suporta apenas attached" e que **CAdES suporta todas as políticas** — se AD-RA não existir em PAdES, a resposta muda tudo |
| **3** | O **certificado gratuito do CFM** é emitido pela AC Valid, cujo produto em nuvem é o **VIDaaS** — que está no enum de PSCs de vocês. **Confirmam que funciona?** E qual o **teto de sessão do VIDaaS**? | É o certificado que a maioria dos nossos médicos vai usar. O teto de sessão dele define se o "modo plantão" existe ou não |
| **4** | Quais **PSCs sustentam sessão de 8 horas ou mais**? | Nosso modo plantão já existe no código com 8 h. A regra R6 de vocês diz que quem manda é o PSC (SerproID ~15 min, RemoteID até 24 h) |
| **5** | Existe **chave de idempotência** na chamada de assinatura? Repetir por timeout de rede cobra duas vezes? | É a lacuna L7 da nossa SPEC. Confirmado: **não há idempotência nem webhook no OpenAPI de vocês** — então a pergunta é genuína |
| **6** | Qual a **tabela de faixas de preço por volume**? Existe custo mínimo mensal? É **pré-pago ou pós-pago**? | Os termos de uso de vocês dizem "modalidade pós-paga"; nossa decisão interna (D49) assumiu crédito pré-pago com recarga. Precisa bater |
| **7** | Os termos de uso dizem que documento assinado fica **6 meses** com vocês, e que **cancelar a conta não exclui** os arquivos. Para dado de saúde, isso é um problema. Dá para contratar **retenção zero**? | É dado pessoal sensível. Sem isso, não passa na revisão jurídica — que já é bloqueio de lançamento |
| **8** | **Quanto tempo leva**, na prática, uma assinatura em nuvem com PIN ou push? | É o número que dimensiona a trava de edição do prontuário (L1) e o timeout da nossa função serverless |

---

## 1. Contexto para abrir a conversa

- **Produto:** Zyma — prontuário eletrônico com scribe por IA para consultórios e clínicas pequenas.
- **Dois artefatos, naturezas diferentes:**
  - `Document` — **RECEITA, ATESTADO, PEDIDO_EXAME**. É prescrição, vai para a mão do paciente e da farmácia. Assinatura ICP exigida pela **CFM 2.299/2021**. Para **atestado** e **controlados**, a Lei 14.063/2020 art. 5º exige assinatura **qualificada**.
  - `ProntuarioEntry` — **o registro clínico aprovado**. Não é prescrição. **CFM 1.821/2007**, com **retenção de 20 anos**, e SBIS NGS2.
- **Volume estimado:** ~20 consultas por semana por médico. Contando 2 documentos + o prontuário, dá **160 a 240 assinaturas/mês por médico**. Multiplicado pela base.
- **Onde estamos:** assinatura em **mock**, com tarja "SEM VALIDADE JURÍDICA" no PDF. É bloqueio de lançamento.
- **Arquitetura:** trocar de fornecedor, para nós, é trocar um adapter atrás de uma porta. Não é reescrita.
- **Orçamento:** infra em free tier; assinatura é a exceção consciente, atrelada a uso clínico real.
- **Controlados** (Portaria 344, RDC Anvisa 1.000/2025, SNCR): **fora do escopo v1**, mas está no roadmap.

---

## 2. Tipos de documento e conformidade CFM/CFF — o bloco mais importante

O ponto de atrito conhecido: a **R10** do kit de vocês diz que **rodapé e QR Code são
responsabilidade do integrador**, e que qualquer alteração no PDF depois da assinatura a invalida.
A BRy, no produto de Assinatura Médica, insere os metadados no padrão CFM/CFF/ITI dentro do preço.
Precisamos saber exatamente onde fica a fronteira aqui.

1. Existe **produto ou perfil específico para documento médico** — receita, atestado, requisição de exame — com metadados no padrão **CFM/CFF/ITI**? Ou é a API genérica?
2. Se é a API genérica: **quais metadados** precisamos inserir no PDF antes do upload para a receita ser aceita na farmácia e validar em `validar.iti.gov.br`? Existe especificação, exemplo ou biblioteca?
3. A plataforma de **Prescrição Eletrônica do CFM usa a Certillion** — está no FAQ do próprio CFM. Vocês têm a **especificação do rodapé e do QR** daquela plataforma?
   > **Ressalva a ter na cabeça:** o FAQ do CFM instrui o médico a **instalar o Certillion na máquina** — ou seja, a arquitetura de referência de lá é o **Assinador local**, não a API em nuvem. Pedir a spec do rodapé continua valendo; supor que o caminho inteiro se reaproveita, não.
4. Vocês atendem cliente com **certificação SBIS/CFM (NGS2)**? Muda algum requisito de assinatura?
5. Vocês têm **clientes de saúde em produção** — prontuário eletrônico, telemedicina, clínica? Alguma referência que possamos citar internamente?
6. `PADES` × `PADES_ICP_BR`: qual é o correto para documento médico? **Muda preço?**
7. **Controlados e SNCR** (RDC Anvisa 1.000/2025): vocês têm integração, caminho ou parceiro?

> **Não ancorar na Portaria MS 467/2020.** Ela é norma **excepcional e temporária** da emergência da COVID, vinculada à Lei 13.979/2020 — a ESPIN encerrou em 2022. É a referência que veio da página comercial da BRy. Ancorar "o padrão de documento médico" nela, em 2026, é frágil na frente de quem conhece a norma. Usar **CFM 2.299/2021** e **CFM 2.381/2024**.

---

## 3. Política de assinatura e a retenção de 20 anos

Contexto para explicar: o prontuário tem guarda legal de **20 anos**. O certificado do médico expira
em 1 a 3 anos. Passado esse prazo, verificar uma assinatura AD-RT depende de dados de revogação que
podem não existir mais. AD-RA existe exatamente para isso. É a pendência **P19**, ainda em aberto.

8. **A política de assinatura afeta o preço?** A seção de otimização de custo do kit lista só três fatores — quantidade, padrão e tamanho — e **não menciona política**. Confirmar: **AD-RA custa o mesmo que AD-RB?**
9. 🔴 **AD-RA está disponível em PAdES, ou só em CAdES?** A página de visão geral de vocês diz que **CAdES** "suporta os modos attached e detached **e todas as políticas**", e que **PAdES** "suporta apenas o formato attached". Se AD-RA não existir em PAdES, toda a tese acima cai — e a decisão do prontuário passa a ser a mesma da pergunta 19.
10. Para prontuário com guarda de 20 anos, o que vocês **recomendam**: AD-RT, AD-RC ou AD-RA?
11. O **carimbo do tempo** está incluso no preço ou é cobrado à parte? Qual ACT vocês usam? É própria?
12. AD-RA "acrescida de novas assinaturas para prolongar a verificabilidade": **quem faz esse prolongamento** ao longo dos 20 anos? É automático do lado de vocês, ou nós temos que re-carimbar — e isso é nova cobrança?
13. Quanto AD-RC e AD-RA **engordam o PDF**? Impacta direto a franquia de 200 KB de transferência.
14. Existe caminho para **re-carimbar em lote** um acervo antigo antes de o certificado expirar?

> No enum da API as políticas usam underscore: `AD_RB`, `AD_RT`, `AD_RV`, `AD_RC`, `AD_RA`, com default `AD_RB`. Irrelevante na conversa, relevante no código.

---

## 4. Certificado do médico, PSCs e o "modo plantão"

Este bloco define a **fricção de onboarding** — o motivo número um de um médico desistir.

15. O **certificado gratuito do CFM** é emitido pela **AC Valid**, e o produto em nuvem da Valid é o **VIDaaS** — que **está no enum de PSCs de vocês**. Confirmam que funciona ponta a ponta? Vocês têm cliente usando esse certificado hoje?
16. Requisitos do certificado gratuito (Resolução CFM 2.296/2021): adimplência no CRM, **CIM em policarbonato**, não ter recebido certificado gratuito nos 12 meses anteriores e biometria compatível. Na experiência de vocês, **qual a taxa real de médico que consegue emitir**? Vale nós documentarmos esse caminho no onboarding?
17. `POST /find-psc-accounts` por CPF: **tem custo? tem rate limit?** Podemos chamar no onboarding de cada médico para mostrar só os PSCs onde ele já tem certificado?
18. **Modo plantão.** Já implementamos sessão de **8 h** para o médico autorizar uma vez e assinar o dia inteiro — e já respeitamos a R6, truncando pelo prazo que o provedor devolve. Então: **quais PSCs sustentam 8 h ou mais?** Existe tabela? **Qual o teto do VIDaaS**, que é o do certificado do CFM?
19. Se o PSC cortar a sessão, `otp_authorize` e `pwd_authorize` — sem navegador — são caminho? Funcionam com quais PSCs?
20. **Rate limit de ~80 chamadas por minuto por CPF** — confirma? E existe limite **por aplicação/credencial**? Somos multi-tenant: muitos médicos de clínicas diferentes na mesma credencial.
21. Rodamos em **Vercel — serverless, IP de saída compartilhado**. Há limite por IP de origem?
    > Na BRy são 20 req/s por IP, o que num SaaS multi-tenant é risco real.

---

## 5. Custo e formas de economizar

22. **Qual a tabela de faixas de preço por volume mensal?** Preço unitário em cada faixa e o volume de corte.
23. O escalonamento é automático **e retroativo dentro do mês**, ou só vale da faixa seguinte em diante?
24. **Pré-pago ou pós-pago?** Os termos de uso de vocês dizem que os planos de recorrência são adquiridos **na modalidade pós-paga**, e o guia de integração diz "consumo zero, fatura zero". Nossa decisão interna (D49) assumiu **crédito pré-pago com recarga automática**. Qual dos dois é possível?
25. **CAdES detached para o prontuário.** PAdES custa ~30% mais que CAdES — trocar economiza **~23% naquele artefato**. E CAdES detached **dispensa o upload** (basta o hash), então nenhum dado de paciente sai da nossa infra e a transferência vai a zero. **Duas perguntas:** isso é aceito sob CFM 1.821 / SBIS na opinião técnica de vocês, e o preço é mesmo o de CAdES?
    > Dimensionar antes de empolgar: o prontuário é ~1 dos 3 artefatos por consulta. A economia incide sobre **um terço** do volume, não sobre o todo.
26. Franquia de **200 KB por assinatura** (upload + download), com excedente de 1 MB equivalendo a 1 assinatura. Como acompanhamos esse consumo? **Tem extrato, painel ou API de consumo?** Em tempo real ou só no fechamento mensal?
27. `POST /signature/validate` — **é cobrado?** Quanto? *(Na BRy, verificação custa 0,5 crédito.)*
28. Upload e download do documento são cobrados à parte ou entram na franquia?
29. **Assinatura que falha é cobrada?** Especificamente: `400 USER_CANCELED`, `301 TIMEOUT`, `249` token expirado, e falha do PSC.
30. `multi_signature` (lote): N documentos numa chamada custam N assinaturas, ou há desconto?
31. Confirmar por contrato: **sem custo mínimo mensal**. Tem taxa de setup, ativação ou anuidade?
32. Existe **contrato de faixa ou mensalidade** com preço melhor? A partir de que volume e com que compromisso mínimo?

---

## 6. Confiabilidade, idempotência e dinheiro

Este bloco é o que impede a gente de **pagar duas vezes**. É a lacuna L7 da nossa SPEC — e a
verificação do OpenAPI de vocês confirmou que **nem idempotência nem webhook estão documentados**.

33. Existe **chave de idempotência** em `/oauth/signature`? Se a rede cair e eu repetir a chamada com o mesmo `document_hash`, **cobra duas vezes?**
34. Se a conexão cair **depois** de a assinatura ser feita e **antes** de eu receber o `transaction_id` — como recupero? Dá para **consultar por `document_hash`** o que já foi assinado?
35. O documento **enviado e ainda não assinado** é expurgado em 48 h — é o que a skill de vocês indica. Confirmam? Depois disso o retry exige novo upload, e nova transferência cobrada.
36. `/signature` é **síncrona**, ou pode devolver `110 TRANSACTION_IN_PROGRESS`? Existe **webhook de conclusão** ou só polling?
    > Crítico para nós: rodamos em serverless, com limite de tempo de execução.
37. **Tempo real de uma assinatura em nuvem com PIN ou push**, medido na prática de vocês.
38. **SLA de disponibilidade**, status page e janela de manutenção.
39. **Versionamento e política de depreciação** da API. Com quanta antecedência vocês avisam de mudança de contrato?
40. Quando o PSC é a causa da falha, o erro chega **distinguível** do erro de vocês? *(Os códigos 212/218/6xx sugerem que sim.)*

---

## 7. LGPD, dado de saúde e jurídico

Nosso produto trata **dado pessoal sensível de saúde** — art. 5º, II e art. 11 da LGPD. Não é
formalidade: a revisão jurídica já é um bloqueio de lançamento aberto no projeto.

41. 🔴 **Retenção.** Os termos de uso de vocês dizem que, havendo ao menos uma assinatura, o documento é mantido **por 6 meses**, e que **o cancelamento da conta não resulta na exclusão** dos arquivos. Para prontuário e receita, isso é uma cópia de dado sensível fora do nosso controle. **Dá para contratar retenção zero** — apagar logo após o download — ou um prazo curto acordado?
42. **Certillion Agent** (processa local, sem subir o documento): roda em **serverless ou container** — Vercel, Lambda —, ou exige máquina fixa? **Qual o custo?**
    > Se resolvermos com ele, dado de paciente não sai da nossa infra e a conversa jurídica encurta muito.
43. Sem o Agent, o PDF com dado de paciente sobe para vocês. **Onde ficam os servidores?** No Brasil? Há transferência internacional?
44. Vocês assinam **DPA como operador**, cobrindo **dado pessoal sensível de saúde**? Tem modelo pronto? Podem enviar hoje?
45. **Sub-operadores:** quem mais toca o documento no caminho? **O PSC vê o conteúdo, ou só o hash?**
46. **Certificações:** ISO 27001, SOC 2, auditoria do ITI? Podem enviar?
47. **Incidente de segurança:** prazo e canal de notificação ao cliente. Está no contrato?
48. Quem é a **AC** e a **ACT** por trás — próprias ou de terceiros? Importa para a nossa cadeia de responsabilidade.
49. Em disputa judicial sobre uma assinatura, vocês fornecem **laudo ou evidência técnica**? É serviço à parte?
50. **Responsabilidade:** se uma assinatura sair inválida por falha de vocês e o documento for recusado numa farmácia ou num processo, qual a cobertura contratual?

---

## 8. Comercial, contrato e integração

51. **Prazo do contrato**, multa de rescisão, **reajuste** — índice e periodicidade.
52. Por quanto tempo o **preço fica travado**?
53. **Revenda e white-label.** Nós vendemos "assinatura ICP ilimitada" dentro da mensalidade da clínica — o custo por assinatura fica conosco, não com o médico. Isso é permitido? Existe **modelo de parceria** para quem embarca a assinatura no próprio produto?
54. Podemos, ou não podemos, **citar a marca de vocês** na comunicação com a clínica?
55. Referência que temos hoje — **leitura interna de julho/2026, não tabela pública**: ~R$2 por assinatura em pay-as-you-go, ou mensalidade a partir de R$600. Onde vocês entram nessa régua?
56. **Suporte:** canal, horário e tempo de resposta. Existe **suporte de integração dedicado** no começo? *(A concorrência oferece 2 h de suporte técnico grátis para cliente novo.)*
57. **O limite de 100 KB da chave de teste é rígido.** Nosso PDF de prontuário com cabeçalho e logo pode passar disso e travar a homologação. **Dá para subir esse limite?** E os 90 dias, prorrogáveis, cobrem nosso ciclo?
58. **Virada de teste para produção:** prazo, e o que ela exige — contrato assinado, documentação, homologação aprovada por vocês?
59. Existe **SDK oficial para Node/TypeScript**, ou só o OpenAPI e os exemplos? *(Nossa stack é Next.js com TypeScript.)*
60. Na experiência de vocês, **quanto tempo leva uma integração completa** — OAuth2 com PKCE, os seis passos, sessão reaproveitável e tratamento de erro?

---

## 9. O que a doc pública já responde — **não perguntar**

| Tema | Resposta que já está documentada |
|---|---|
| **Lista dinâmica de PSCs** | `GET /oauth/psc-info` é a fonte, e a doc afirma que **PSC novo passa a funcionar sem alteração de código**. **Isto fecha a pendência P15** — podemos aposentar o enum fixo antes mesmo da reunião |
| **Assinador no celular** | Existe para **Windows, macOS, iOS e Android**. Já respondido: sim |
| **CRM e UF no carimbo visual** | As variáveis são só `CERT_CN`, `CERT_CN_WO_CPF`, `CERT_CPF` e `SIGN_DATE`. CRM e UF entram como **texto que nós mandamos**, não vêm do certificado |
| Padrões | PAdES, PAdES_ICP_BR, CAdES, XAdES, XMLDSIG_ENVELOPED, XMLDSIG_ENVELOPING, RAW |
| Políticas | `AD_RB`, `AD_RT` (carimbo), `AD_RV`, `AD_RC`, `AD_RA` (arquivamento). Default `AD_RB` |
| PSCs | BirdID, VaultID, RemoteID, SafeID, **VIDaaS**, NeoID, DSCloud + `CERTILLION_SIGNER` (local) |
| Fluxo | 6 passos, OAuth2 + PKCE (S256): `client_token` → `document` → `authorize` → `token` → `signature` → `document/{id}` |
| Base URL | `cloud.certillion.com`; **`cloud-ws.certillion.com` só para `CERTILLION_SIGNER`** — trocar dá 404 |
| Sessão | `scope=signature_session` + `lifetime`. **`expires_in` do `/token` é a verdade**, não o pedido |
| Custo — 3 fatores | quantidade · padrão (PAdES/XAdES ~30% acima de CAdES) · tamanho (franquia de 200 KB; 1 MB excedente = 1 assinatura) |
| Crescimento do PDF | ~4 KB por assinatura adicionada |
| Lote | 5–10 documentos é o teto seguro, **mas a recomendação de vocês é preferir chamadas individuais** — "a diferença de desempenho é baixa" |
| Rate limit | ~80/min por CPF, definido pelo PSC, **sujeito a mudar sem aviso** |
| Chave de teste | 90 dias prorrogáveis · 200 assinaturas/mês · **100 KB rígido** · gratuita na integração |
| Não existe sandbox | toda assinatura, inclusive de teste, é ICP-Brasil real com validade jurídica |
| Chaves privadas | a plataforma **não armazena** certificado nem chave do usuário |
| QR e rodapé | **são do integrador**, entram no PDF **antes** do upload, e o QR nunca aponta para a Certillion |
| `redirect_uri` | não precisa ser pré-cadastrado — só idêntico em `/authorize` e `/token` |
| Credenciais | `manager_id`/`manager_secret` recebem os valores de `client_id`/`client_secret` |
| CAdES detached | dispensa upload: basta o SHA-256 no campo `hash` |
| Certillion Agent | existe; instalação sob solicitação ao suporte, depois da integração padrão |
| Idempotência e webhook | **não existem no OpenAPI** — por isso as perguntas 33 e 36 são legítimas |
| CFM | o FAQ da Prescrição Eletrônica declara a integração com a Certillion — via **Assinador instalado na máquina** |

---

## 10. Comparativo com a BRy

> ⚠️ **A coluna BRy é leitura interna de julho/2026** (FAQ e conversa comercial registrados na SPEC),
> **não tabela pública verificada**. Citar como "nossa referência", nunca como "o preço da BRy".

| Item | BRy *(ref. interna, jul/2026)* | Certillion (doc pública) |
|---|---|---|
| Produto médico dedicado | **Sim** — metadados CFM/CFF/ITI inclusos | **Não documentado** — a confirmar (pergunta 1) |
| Preço do documento médico | 1,10 crédito, metadados inclusos | Faixa por volume, a levantar |
| Preço por perfil | básica 0,5 · com carimbo 1,0 · arquivamento 1,5 · verificação 0,5 | Política **aparentemente não é fator de preço** — a confirmar (perguntas 8 e 9) |
| Padrão como fator de preço | não citado | **PAdES ~30% acima de CAdES** |
| Transferência | **não documentado** (os 100 MB são teto técnico de requisição, não franquia) | franquia de 200 KB/assinatura; excedente cobrado |
| Rate limit | 20 req/s **por IP de origem** | ~80/min **por CPF**, do PSC |
| Ambiente de teste | 10 créditos de homologação | 90 dias · 200 assinaturas/mês · 100 KB rígido |
| Modelo comercial | ~R$2/assinatura, ou mensalidade a partir de R$600 | escalonado por volume; termos indicam **pós-pago** |
| Retenção do assinado | não levantado | **6 meses**, e cancelar a conta não exclui |
| Suporte de entrada | 2 h grátis para cliente novo | a levantar |
| Modo sem upload | não citado | **Agent local** + CAdES detached por hash |
| Estado na Zyma | adapter de 228 linhas, 8 testes, nunca chamado de verdade | zero código |

> **Leitura honesta.** Onde a Certillion parece **melhor**: custo (política aparentemente fora da
> conta de preço, e CAdES por hash sem upload) e privacidade no fluxo (Agent, detached). Onde parece
> **pior**: ausência de produto médico pronto — vira trabalho nosso de metadados, rodapé e QR — e a
> **retenção de 6 meses** do documento assinado. As perguntas **1, 9 e 41** decidem a comparação.

---

## 11. Decisões da Zyma que dependem desta reunião

| ID | O que está em aberto | O que a reunião precisa devolver |
|---|---|---|
| **P19** | Prontuário em AD-RT ou em perfil de arquivamento, dada a guarda de 20 anos | Se a política não muda o preço **e** AD-RA existe em PAdES, a resposta vira AD-RA e a pendência fecha |
| **P15** | Lista de provedores: enum fixo ou endpoint | **Já resolvida pela doc pública** — `psc-info`. Só confirmar |
| **D48** | Hoje: dois produtos da BRy para artefatos diferentes | Se não há produto médico aqui, D48 precisa ser reescrita e o custo dos metadados vira nosso |
| **D49** | Crédito com recarga automática, sem teto rígido | Os termos indicam **pós-pago**. Se for, D49 precisa ser revista |
| **L1** | Corrida entre o render do PDF e a gravação da assinatura | Depende do **tempo real** de assinatura (pergunta 37) |
| **L7** | Retry após erro pode cobrar duas vezes | Depende de **idempotência** (pergunta 33) |

---

## 12. Sair da reunião com

- [ ] Tabela de preços por faixa, **por escrito**, **em reais**
- [ ] Resposta objetiva: metadados CFM/CFF — **produto de vocês ou trabalho nosso?**
- [ ] Resposta objetiva: **política entra no preço?** E **AD-RA existe em PAdES?**
- [ ] Resposta objetiva: **retenção zero é contratável?**
- [ ] **Credenciais de teste** solicitadas, e o limite de 100 KB negociado
- [ ] **Minuta do DPA** e do contrato por e-mail
- [ ] Nome e canal direto do **contato técnico** de integração
- [ ] Confirmação do **VIDaaS / certificado do CFM** e do **teto de sessão** dele
- [ ] Uma frase clara sobre **quem responde** se uma assinatura sair inválida

> **Levantar antes de entrar na sala:** quanto custa, **em reais**, 1 crédito da BRy. A SPEC registra
> "1,10 crédito" e "~R$2 por assinatura" como se fossem comparáveis, e a conversão nunca foi
> documentada. Se perguntarem "quanto vocês pagam hoje?", hoje não temos a resposta.

---

## Fontes

- Certillion — [Visão geral da API](https://certillion.com/certillion-api/documentacao-de-api/) · [Documentação para IA](https://certillion.com/documentacao-para-ia/) · [Kit de integração no GitHub](https://github.com/certillion/ai-integration-kit) (guia, skill R1–R16, troubleshooting, OpenAPI 3.0) · [Termos de uso](https://certillion.com/termos-de-uso/)
- CFM — [Prescrição Eletrônica, FAQ de assinatura digital](https://prescricaoeletronica.cfm.org.br/faq_medicos/assinatura-digital/) · [Certificado ICP-Brasil em nuvem para médicos](https://crmvirtual.cfm.org.br/BR/servico/emissao-certificado-digital---padrao-icp-brasil---em-nuvem) (Resolução CFM 2.296/2021)
- Interno — `docs/specs/SPEC-WEB-SITE.json` (sprint 7, D48, D49, L1–L8, P15/P17/P19) · `docs/overnight/02-regras-de-negocio.md` §2.1–§2.3 · `docs/analise-icp-esus-rnds.md` · `AGENTS.md`

> Não é parecer jurídico. As §7 e §8 passam pela revisão jurídica antes de qualquer assinatura de contrato.
