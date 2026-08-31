/**
 * @repo/contracts — Schemas Zod nas fronteiras de dados.
 *
 * Fonte única de verdade para os formatos que cruzam fronteiras (Server Actions,
 * workers, ports de integração). Não importa Prisma nem Next — só Zod.
 */
export * from "./common";
export * from "./enums";
export * from "./auth";
export * from "./clinic";
export * from "./user";
export * from "./patient";
export * from "./imported-record";
export * from "./appointment";
export * from "./prontuario";
export * from "./clinical-export";
export * from "./scribe";
export * from "./encounter";
export * from "./anamnese";
export * from "./estoque";
export * from "./audit";
/*
 * O FUSO DO NEGÓCIO (D77) — antes do `billing`, de propósito: `usagePeriod` lê
 * daqui, e quem abrir este índice procurando "onde mora a regra de fuso" acha
 * na primeira olhada em vez de caçar dentro de um módulo de cobrança.
 */
export * from "./fuso";
export * from "./billing";
/*
 * O histórico de cobrança POR CLIENTE (Sprint 14) — e ele é vizinho do
 * `billing` acima, não do `company-ledger` abaixo. A distinção é a fronteira que
 * o gate de segurança do sprint 9 elogiou: aqui é o dinheiro do CLIENTE, com
 * tenant e sob RLS; lá é o caixa da EMPRESA, sem tenant de propósito.
 */
export * from "./tenant-charge";
export * from "./entitlements";
export * from "./permissions";
export * from "./team";
export * from "./signature";
/*
 * A decisão da franquia de assinaturas (feature 5.1 do ICP) — vizinha do
 * `signature` de propósito: as frases de recusa e a aritmética das duas
 * camadas de teto moram juntas, e o `apps/web` só faz a fiação.
 */
export * from "./signature-quota";
/*
 * A tabela de preço da Certillion (feature 5.2) — vizinha da franquia acima:
 * uma decide SE a assinatura sai, a outra estima QUANTO ela custa. A constante
 * é única de propósito (caso alternativo da 5.2): proposta nova muda um arquivo.
 */
export * from "./certillion-preco";
/*
 * A copy do clique que não recebe resposta (B446) — vem DEPOIS de `signature`
 * porque deriva duas frases de lá para dentro das uniões de tipo.
 */
export * from "./resposta-sem-confirmacao";
export * from "./financeiro";
/*
 * ⚠️ `company-ledger` NÃO é o vizinho de cima. `financeiro` é o caixa DA
 * CLÍNICA (por tenant, sob RLS, no apps/web); este é o da EMPRESA — quanto a
 * Zyma gastou e quanto entrou. O nome do arquivo diz "company" justamente
 * porque "finance.ts" ao lado de "financeiro.ts" seria um convite ao import
 * errado, e o import errado aqui mistura o dinheiro dos clientes com o nosso.
 */
export * from "./company-ledger";
/* Os custos variáveis da própria Zyma (Sprint 12) — vizinhos do livro-caixa
   acima, e pela mesma razão longe do `financeiro` da clínica. */
export * from "./company-cost";
/* O capital de giro (Sprint 13) — mesma família, e o único número da tela que
   não é medido: o saldo vem de alguém olhando o extrato. */
export * from "./company-cash";
/* O consumo de IA MEDIDO (SPEC-ASSISTENTE-IA, D110/D111) — o outro lado da
   moeda do `company-cost` acima, que é o ESTIMADO. Os dois moram lado a lado e
   NÃO se fundem: a diferença entre eles é que diz se a estimativa ainda serve. */
export * from "./ai-usage";
export * from "./legal";
export * from "./contact";
export * from "./support";
export * from "./announcement";
export * from "./coupon";
export * from "./suspension";
export * from "./consent";
export * from "./ports";
export * from "./job";
export * from "./whatsapp";
export * from "./admin";
/*
 * O dialeto de JSON Schema que os provedores de IA aceitam em strict mode.
 * Veio de `core/src/adapters/deepseek-intent.ts` na SPEC-ASSISTENTE-IA: o
 * catálogo do assistente (abaixo) precisa dela e mora AQUI, e `contracts` não
 * pode importar `core` sem fechar um ciclo de dependência.
 */
export * from "./json-schema";
/* O assistente (SPEC-ASSISTENTE-IA): a conversa e o catálogo de ferramentas. */
export * from "./assistant";
export * from "./assistant-tools";
