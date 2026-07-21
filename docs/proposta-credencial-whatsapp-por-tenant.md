# Proposta — onde guardar a credencial de WhatsApp de cada clínica

> **Status: decisão pendente do Yan.** Nada foi implementado. Nenhuma
> credencial de clínica é persistida hoje: `WhatsAppConnection` guarda só
> identificadores públicos, e `credentialRef` é um ponteiro opaco que continua
> nulo. Enquanto isso, todas as clínicas usam o número único da Zyma.

## O problema

A Fase 2.2 permite que a clínica conecte a própria conta de WhatsApp Business.
O que passa a existir por clínica é um **access token** da Meta — um segredo de
portador: quem o tiver manda mensagem em nome daquela clínica, para os
pacientes dela, até o token expirar ou ser revogado.

Precisamos decidir onde ele mora.

## O que **não** dá para reaproveitar

O áudio da consulta é protegido com SSE-KMS no S3
(`packages/core/src/adapters/s3-storage.ts`): o adapter passa
`ServerSideEncryption: "aws:kms"` e `SSEKMSKeyId` no `PutObject`, e **quem
criptografa é o S3**. Não há client KMS no repositório, não há
`@aws-sdk/client-kms` nas dependências, e não existe nenhum helper de cifra na
aplicação.

Ou seja: o cuidado que existe hoje é um recurso do S3, não um mecanismo nosso.
Para uma coluna do Postgres não há nada a reusar — seja qual for o caminho, ele
é construído do zero.

## As três opções

### A. Custódia pelo BSP — o token nunca chega até nós

Se o Embedded Signup for intermediado por um BSP, é ele quem guarda o token e
nos dá um identificador de canal. A Zyma passa a guardar um id não-secreto, e o
problema deixa de existir.

- **A favor:** elimina a classe inteira de risco. Zero código de cifra, zero
  rotação, zero chave mestra. Vazamento do nosso banco não compromete conta de
  cliente nenhuma.
- **Contra:** dependência comercial e custo por conta/mensagem. Amarra a
  arquitetura a um fornecedor — mitigado pelo `WhatsAppConnectionPort`, que já
  isola isso.
- **Pré-requisito:** escolher o BSP (decisão comercial em aberto).

### B. Envelope encryption com AWS KMS

Uma chave mestra no KMS, uma chave de dados por registro; o token é cifrado com
a chave de dados e o texto plano só existe em memória durante o envio.

- **A favor:** padrão de mercado para segredo multi-tenant. Rotação e trilha de
  auditoria pela AWS (quem descriptografou o quê, e quando — útil sob LGPD).
  Mesma conta e região que já usamos para o S3. Vazamento do dump do banco não
  basta: o atacante precisaria também de credencial da AWS.
- **Contra:** dependência nova (`@aws-sdk/client-kms`) — e o brief desta fase
  restringe dependências novas. Uma chamada de rede por operação (mitigável com
  cache curto da chave de dados). Custo por request do KMS, irrelevante neste
  volume.

### C. AES-256-GCM na aplicação, com `node:crypto`

Cifra antes do insert, com uma chave mestra vinda de variável de ambiente.

- **A favor:** zero dependência nova; `node:crypto` já vem no runtime. Simples
  de entender e de testar.
- **Contra:** a chave mestra vira mais um segredo de ambiente — e quem tem
  acesso às envs do projeto passa a ter acesso a **todos** os tokens de
  **todas** as clínicas. Rotação é manual e exige recriptografar tudo. Sem
  trilha de auditoria de uso. É o caminho em que um vazamento de env vira
  incidente com todos os clientes.

## Recomendação

**A**, se um BSP for escolhido — não guardar segredo é estritamente melhor do
que guardá-lo bem.

**B**, se a integração for direta com a Meta. A dependência nova se paga: ela
troca "um vazamento de env compromete todos os clientes" por "o atacante
precisa também de credencial da AWS", e entrega rotação e auditoria de graça.

**C** só como último recurso, e nesse caso com a chave mestra fora do mesmo
cofre das outras envs e um plano de rotação escrito antes de subir.

## O que já está preparado

Independente da escolha, o encaixe existe e é pequeno:

- `WhatsAppCredentialsPort` (`packages/core/src/ports/whatsapp-credentials.ts`)
  — a única porta por onde uma credencial entra no sistema. A implementação de
  produção é o que falta.
- `WhatsAppConnection.credentialRef` — coluna já prevista, hoje nula, para o
  ponteiro (ARN do KMS, id do canal no BSP, o que for).
- `buildWhatsAppFor(tenantId)` (`apps/web/lib/whatsapp.ts`) — em produção hoje
  **não resolve nada** e manda todo mundo para o número único, de propósito:
  cair no fallback é melhor que enviar com credencial mal guardada.

## Decisão

| | |
|---|---|
| **Dono** | Yan (mesmo dono do S3/KMS e do schema) |
| **Bloqueia** | clínica usar a própria conta em produção |
| **Não bloqueia** | tela, roteamento, follow-up e envio pelo número único |
| **Depende de** | escolha entre BSP e Meta direto (JV, com os sócios) |
