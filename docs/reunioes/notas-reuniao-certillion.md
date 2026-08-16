# Certillion — reunião, proposta e análise

> Consolidado: reunião de 10/08/2026 + áudio + **proposta comercial recebida** (`2026-08-10 Proposta Comercial CERTILLION - Zyma.pdf`).
> Fornecedor: **E-SEC Tecnologia em Segurança de Dados Ltda.** · CNPJ 03.242.841/0001-01 · Florianópolis/SC
> Contato: **Rodrigo Sodré — rodrigo@esec.com.br** · (61) 3323-4410
> **Proposta válida por 30 dias — até 09/09/2026.**

---

## 1. O fluxo, como ele demonstrou

1. O médico **escolhe o provedor do certificado** (PSC) — a lista vem pronta de `/psc-info`.
2. **Escolhe a duração da sessão.** A API aceita segundos, mas **o certificado do CFM oferece 1 h, 4 h ou 12 h**. Quem limita é o certificado, não a Certillion.
3. **Aparece um QR Code.** O médico escaneia com o app do certificado e autoriza.
4. Dentro da janela, ele **assina quantos documentos quiser**, sem repetir o PIN.

Três modalidades de autorização: `single_signature` (1 documento), `multiple_signature` (1 lote),
**`signature_session`** (N requisições durante o tempo contratado — é a nossa).

Material: kit de integração no GitHub, **vídeo de ~30 min** na página, e o tratamento de erro documentado.

---

## 2. A proposta comercial

### Preço — PAdES (assinatura visível em PDF)

| Plano | Volume mensal | Franquia | R$ / assinatura |
|---|---|---|---|
| **Flex** | 0–999 | — | **R$ 0,33** |
| **Essencial** | 1.000–4.999 | R$ 325,00 | **R$ 0,22** |
| **Profissional** | 5.000–24.999 | R$ 1.191,67 | **R$ 0,15** |
| **Empresarial** | 25.000–49.999 | R$ 4.080,56 | **R$ 0,10** |

- A franquia **já inclui** o volume do piso da faixa (ex.: os R$ 325 cobrem as primeiras 1.000).
- **Ajuste automático de faixa**, para cima e para baixo, sem mexer no contrato.
- **Sem franquia mínima.** Consumo zero, fatura zero.
- Acima de 50 mil/mês: **Private Cloud ilimitado**, sob consulta.

**Conferi a continuidade das faixas — não há degrau.** Trocar de faixa sempre sai mais barato:

| Ponto | Custo |
|---|---|
| 999 assinaturas (Flex) | R$ 329,67 |
| 1.000 assinaturas (Essencial) | **R$ 325,00** ↓ |
| 4.999 (Essencial) | R$ 1.204,78 |
| 5.000 (Profissional) | **R$ 1.191,67** ↓ |
| 24.999 (Profissional) | R$ 4.191,52 |
| 25.000 (Empresarial) | **R$ 4.080,56** ↓ |

> ⚠️ **Correção do que ficou do áudio:** a faixa de **R$ 0,05 não existe** nesta proposta. O piso é
> **R$ 0,10**, e o limite é 50 mil/mês, não 40 mil. O preço efetivo médio vai de R$ 0,33 a R$ 0,13.

### O que está incluso em cada assinatura
- **1 assinatura PAdES AD-RB verificada**
- **200 KB de transmissão** — 100 KB de envio + 100 KB de retorno
- Excedente: **cada 1 MB extra equivale a 1 assinatura**

### Outros itens cobrados
- **Login com certificado = 100% do valor da assinatura**
- **Verificação avulsa = 50%**

### Condições
- **Pós-pago.** Apuração mensal, cobrança só se houver consumo, vencimento dia 05 do mês seguinte.
- **Suporte 8×5** (8h–18h úteis), e-mail/WhatsApp, **à nossa equipe técnica — não ao usuário final**.
- **Reajuste:** preços fixos na vigência; na renovação, índice ICTI/Ipea.
- **Tributos inclusos.**
- Assinar a "ciência dos termos" **não gera cobrança**, exceto uso em produção.

### Período de integração
- **Até 3 meses, sem custo e sem compromisso**, prorrogável por e-mail, com suporte técnico.
- **Até 100 assinaturas/mês**, documentos de até 100 KB.
- ⚠️ **Não cobre uso em produção.**

> ⚠️ **Correção:** o áudio registrou 200 assinaturas/mês. A proposta diz **100**. Vale o documento.

---

## 3. A conta que decide o negócio

Nossos planos vendem **"assinatura ICP ilimitada"** por preço fixo. Premissa da conta:
**2 assinaturas por consulta** e **87 consultas/mês** por médico = **174 assinaturas/mês por médico**.

| Base | Assinaturas/mês | Faixa | Custo total | Custo por médico | Custo marginal do médico extra | % de R$ 129 |
|---|---|---|---|---|---|---|
| 1 médico | 174 | Flex | R$ 57 | R$ 57 | R$ 0,33 | **45%** |
| 5 | 870 | Flex | R$ 287 | R$ 57 | R$ 0,33 | 45% |
| 10 | 1.740 | Essencial | R$ 488 | R$ 49 | R$ 0,22 | **30%** |
| 30 | 5.220 | Profissional | R$ 1.225 | R$ 41 | R$ 0,15 | **20%** |
| 100 | 17.400 | Profissional | R$ 3.052 | R$ 31 | R$ 0,15 | 20% |
| 150 | 26.100 | Empresarial | R$ 4.191 | R$ 28 | R$ 0,10 | **13%** |

**Leitura:** o aperto é só no começo. Com poucos clientes você fica no Flex, e a assinatura come
~45% da receita marginal — mas o valor absoluto é pequeno (R$ 57/mês com um médico). A partir de
~10 médicos cai para 30%, e a partir de ~30 fica em 20%. **O modelo funciona; ele só é ruim
enquanto a base é minúscula.**

**Contra os planos** (custo de assinatura como % da mensalidade, na faixa Essencial):

| Plano | Preço | Médicos | Custo de assinatura | % |
|---|---|---|---|---|
| Solo | R$ 149 | 1 | R$ 38 | 26% |
| Clínica | R$ 449 | 3 | R$ 115 | 26% |
| Pro | R$ 899 | 6 | R$ 230 | 26% |

> **O vazamento a fechar:** consulta **MANUAL não consome franquia de IA** e mesmo assim gera
> assinatura. Hoje o teto de assinaturas é aberto em todos os planos. Um médico que digite 300
> consultas no mês custa o triplo da conta acima, pela mesma mensalidade. Precisa de teto.

---

## 4. 🔴 Três coisas que ainda podem mudar a conta

### 4.1 O PSC pode cobrar por fora
> *"Certificados em nuvem: os provedores (PSCs) podem cobrar à parte pelo uso do certificado.
> Neste caso o valor adicional será repassado na fatura ou negociado direto com o provedor."*

Isto **qualifica** o "o médico não tem custo adicional". O R$ 0,33 é o preço da Certillion — o
provedor do certificado pode cobrar em cima. A documentação pública deles confirma que isso
acontece: existe código de erro para "conta sem crédito no PSC" (BirdID é o exemplo citado).

**Perguntar:** *o certificado do CFM — que é da Valid, produto VIDaaS — cobra por assinatura?
Quanto? Vem na fatura de vocês ou eu negocio direto?*

Se cobrar, é custo por cima do R$ 0,33 e muda toda a seção 3.

### 4.2 "Login com certificado = 100% do valor da assinatura"
Precisa saber se **iniciar a sessão de assinatura** conta como "login com certificado".

Se contar: 1 sessão por dia × 22 dias úteis × R$ 0,33 = **R$ 7,26/mês por médico** só para abrir
o dia. E cada reconexão por sessão caída custa de novo.

**Perguntar:** *o `/authorize` + `/token` para abrir uma `signature_session` é cobrado, ou "login
com certificado" é outro produto — usar o certificado como forma de login no sistema?*

### 4.3 AD-RT e AD-RA não estão precificados
A proposta cobre **AD-RB apenas**. O carimbo do tempo e o perfil de arquivamento continuam
"a consultar" — e é exatamente o que decide o prontuário. Ele traz na semana que vem.

Também: a tabela é de **PAdES**. CAdES e XAdES estão como *"consulte"* — a hipótese de economizar
usando CAdES no prontuário **não está confirmada** e precisa de cotação própria.

---

## 5. O que ficou resolvido

| Tema | Resposta |
|---|---|
| **Retenção do documento** | **24 h a 48 h**, cifrado, apagado de forma irreversível. Está na documentação pública, não é promessa verbal. **Derruba a preocupação dos 6 meses dos termos de uso** |
| **Sigilo** | Sem processamento além da assinatura, sem extração de informação nem anonimizada |
| **Pré ou pós-pago** | **Pós-pago**, apuração mensal |
| **Mensalidade mínima** | **Não existe** |
| **Custo de setup** | Não existe |
| **Idempotência** | 🔴 **Não existe.** A doc diz literalmente que repetir requisição já processada **gera cobrança adicional**. A proteção é 100% nossa |
| **Lista de PSCs** | Vem de `/psc-info`, atualizada automaticamente — **fecha a pendência P15** |
| **Quem monta o documento** | **Nós.** Eles só assinam e carimbam. Ele se ofereceu para mandar o modelo |
| **Assinar sem subir o documento** | **Certillion Agent** — componente instalado no nosso ambiente, sem mudar o código de integração. Solicitar depois da integração padrão |
| **Escala** | 3 milhões de assinaturas/mês em produção, em sistemas críticos |
| **Suporte** | 8×5, à nossa equipe. **Não atende o médico** — a primeira linha é nossa |

---

## 6. O que muda no nosso código

| # | Mudança | Onde |
|---|---|---|
| 1 | Sessão deixa de ser 8 h fixas e vira escolha de **1 h, 4 h ou 12 h** | `signature.ts` — hoje é `8 * 3600` |
| 2 | **Autenticação por QR Code** | Hoje é link + callback. Ver se o QR substitui ou é outro caminho |
| 3 | **Lista de PSCs vem da API** | Aposentar o enum de `contracts/signature.ts` |
| 4 | **Montar o documento médico completo** — rodapé, QR, CRM — antes de enviar | Gerador de PDF. Depende do modelo que ele mandar |
| 5 | 🔴 **Orçamento de tamanho do PDF: mirar 85–90 KB, não 100** | O PDF **volta maior** — a assinatura acrescenta bytes. Se a fonte tem 100 KB, o retorno passa dos 100 KB e estoura os 200 KB de franquia |
| 6 | 🔴 **Proteção contra cobrança dupla é nossa** | Guardar `document_hash` e `transaction_id`, retentar **só o passo que falhou**. É a lacuna **L7** |
| 7 | **Carimbo vira decisão por tipo de documento** | O `SignaturePort` precisa saber se o artefato leva carimbo |
| 8 | **Teto de assinaturas por plano** | Fechar o vazamento da consulta MANUAL |
| 9 | **Rotina de re-carimbo periódico do acervo** | Feature nova. Obrigação de 20 anos |
| 10 | **Instalar o kit do GitHub no repo** | Ele é feito para virar skill/`AGENTS.md` — encaixa direto no nosso harness e acelera a implementação |

---

## 7. O ponto técnico que continua valendo

Sua ideia de usar AD-RB e revalidar por conta própria **funciona para receita, atestado e pedido
de exame** — o paciente usa em dias.

**Para o prontuário, a ordem importa.** O carimbo do tempo não se adiciona depois: ele prova
*quando* a assinatura foi feita, com o certificado ainda válido. Sem ele, a data é o relógio do
nosso servidor — contestável. E os dados de revogação precisam ser capturados **na hora da
assinatura**; anos depois podem não estar mais disponíveis.

A economia real está no **re-carimbo periódico** ao longo dos 20 anos — essa parte é recorrente e
dá para fazer com um job nosso. O carimbo **inicial** do prontuário é o que não dá para pular.

**Perguntar quando ele trouxer o preço do AD-RT:**
- Para prontuário sob CFM 1.821/2007 e SBIS NGS2, AD-RB sem carimbo é defensável?
- Se eu fizer o re-carimbo periódico por conta própria, qual o perfil mínimo na assinatura original?
- Os dados de revogação vêm embutidos no AD-RT, ou só no AD-RC?

> Não é parecer jurídico — ponto para o Dudu confirmar. Mas a decisão de custo depende dele.

---

## 8. Recomendação

**Assinar a "ciência dos termos" e abrir o período de integração agora.** Não gera cobrança
(exceto uso em produção), destrava 3 meses grátis com suporte técnico, e a proposta vence em 09/09.

**Não ir para produção** antes de fechar três números: o preço do **AD-RT**, se o **PSC cobra por
fora**, e se **abrir sessão é cobrado como login**. Os três mexem na conta da seção 3.

**Atenção de sequenciamento:** o período de integração **não cobre produção**. Beta com clínica
real já é produção — precisa do contrato antes.

---

## 9. Próximos passos

### Mandar para ele hoje (para liberar o acesso)
- [ ] **Dados da empresa:** razão social, CNPJ, nome visível *(o nome visível aparece na tela de autenticação do médico — usar "Zyma")*
- [ ] **Responsável legal:** nome, CPF, e-mail, telefone
- [ ] **Responsável técnico:** nome, e-mail, telefone
- [ ] **Responsável financeiro:** nome, e-mail, telefone

### Cobrar dele
- [ ] Preço do **carimbo do tempo (AD-RT)** e do **AD-RA**
- [ ] Cotação de **CAdES** (está como "consulte")
- [ ] **Modelo do documento médico** — rodapé, QR, CRM
- [ ] **Contrato de proteção de dados (DPA)** — vem com a aprovação da proposta
- [ ] O **PSC do CFM cobra por assinatura?**
- [ ] **Abrir sessão conta como "login com certificado"?**
- [ ] **Prazo de vigência do contrato** — a proposta fala em reajuste "na renovação" mas não diz a duração
- [ ] **Página de status** e como avisam quando um provedor cai

### Nosso lado
- [ ] Instalar o kit do GitHub no repo, como skill
- [ ] Definir o **teto de assinaturas por plano**
- [ ] Medir o tamanho real do PDF de prontuário e cortar para ~85 KB

---

## 10. Decisões da SPEC afetadas

| ID | Estado |
|---|---|
| **P15** — lista de PSCs | ✅ **Resolvida.** Vem de `/psc-info` |
| **P19** — perfil do prontuário | ⏳ Bloqueada no preço do AD-RT. Mudou de natureza: é decidir o perfil mínimo **e** assumir o re-carimbo como feature nossa |
| **D48** — dois produtos para artefatos diferentes | ⚠️ **Reescrever.** API única; a divisão vira "com carimbo × sem carimbo", por tipo de documento |
| **D49** — crédito pré-pago com recarga automática | ⚠️ **Revisar. É pós-pago.** Não precisamos construir máquina de recarga — mas precisamos de alerta de consumo |
| **L7** — cobrança dupla no retry | 🔴 **Confirmado como problema nosso.** Não há idempotência do lado deles |
| **Novo** | **Teto de assinaturas por plano** — proteção de margem |
| **Novo** | **Orçamento de 85 KB para o PDF** — requisito de produto |
| **Novo** | **Re-carimbo periódico do acervo** — obrigação de 20 anos |

---

## Fontes

- Proposta comercial `2026-08-10 Proposta Comercial CERTILLION - Zyma.pdf`
- [Tutoriais da API](https://certillion.com/certillion-api/tutoriais/) · [Visão geral](https://certillion.com/certillion-api/documentacao-de-api/) · [Kit de integração](https://github.com/certillion/ai-integration-kit) · [Vídeo tutorial](https://certillion.com/api-certillion/)
