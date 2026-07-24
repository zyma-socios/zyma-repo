# Pauta da reunião — Zyma

> Derivada do `CHECKLIST-LANCAMENTO.md`. Cada tópico é uma coisa para falar em voz alta: o que é, o que preciso decidir, de quem depende.
> Participantes: Fabio, Dudu (jurídico), Victor/JV (integrações).

---

## 0. Abertura — onde estamos (1 minuto)

O produto está pronto muito à frente do jurídico e da cobrança. O que trava o lançamento hoje **não é código — é jurídico, contrato e configuração de conta.** Esta reunião existe para destravar o que depende de vocês.

Meus 5 pontos do grupo, na ordem: domínio, Stripe, IA, prontuário ICP, jurídico. Os tópicos abaixo detalham cada um.

---

## 1. Jurídico — com o Dudu (o maior bloqueio)

Boa base, mas não pode ser publicado como está.

- **Cláusula de gravação e IA está ausente** — é o coração do produto e não aparece no texto. Lacuna crítica.
- **Termo de consentimento de gravação** — peça separada, curta, mostrada no início da consulta. Hoje é placeholder, e placeholder não sustenta base legal.
- **§7 (consentimento do paciente)** pressupõe cadastro que não existe.
- **Dados da controladora e e-mail do DPO** no texto — vou providenciar a caixa.

> **Fechar:** qual prazo você consegue? É o que segura a data de lançamento.

---

## 2. Atendemos controlados no dia 1? — Dudu + eu

- **RDC ANVISA 1.000/2025** já em vigor: exige integração ao SNCR para receita de controlados. Hoje o sistema emite receita sem distinguir controlado de comum.
- Abrir para **psiquiatria, neurologia ou clínico com ansiolítico** torna isso requisito regulatório de lançamento.

> **Decisão:** limitar as especialidades no dia 1 para evitar controlados, ou integrar o SNCR antes de abrir? Define o público inicial.

---

## 3. Provedor de IA — impacta o jurídico — Dudu + eu

- Estou ligando a IA agora, com **Claude/Anthropic** (EUA). Transcrição é Deepgram (EUA).
- A cláusula de transferência internacional precisa citar esses subprocessadores e a transferência para os EUA.

> **Alinhamento:** já sei o provedor — é Claude. O texto legal só precisa listar a categoria.

---

## 4. WhatsApp — com o JV (já está pronto, faltam decisões)

O JV terminou: lembrete antes e depois da consulta, com opção de remarcar. Está em branch, não mergeado — e ele fez certo em não mergear sozinho.

- **Arquitetura:** número próprio da Zyma vs. por clínica, e como fica o token. Ele tem as opções documentadas — é o que a reunião fecha.
- **Integração:** as branches mudam o schema por SQL cru, não por migration. Integrar como está reintroduz o drift de banco que a gente acabou de eliminar — então vira migration versionada. Combinar quem faz e quando.
- **Meta:** teste com mensagem real depende de aprovar o texto e ter um número dedicado — leva dias. Começar o pedido já; é relógio externo.

> **Fechar:** arquitetura do número/token, e quem toca a integração como migration.

---

## 5. Prontuário com ICP — trazer para a mesa

Quero ir atrás do ICP (assinatura digital com validade jurídica). O adapter existe em mock; falta credencial real da BRy (mando e-mail ao comercial — prazo externo) e ligar a assinatura em nuvem ao "aprovar e assinar".

- Dá **validade jurídica** a prontuário, receita e atestado — vira argumento de venda.
- Casa com o compartilhamento: documento assinado é aceito na farmácia, onde for.
- Depende do Dudu validar a base legal (CFM 2.299/2021) e do contrato com a BSP.

> **Alinhar:** ICP entra no lançamento ou é fast-follow logo depois? E atenção ao tópico 2 — se envolver controlado, encosta no SNCR.

---

## 6. O que está comigo — status, não discussão (30 segundos)

- **Domínio:** `zymamed.com.br`, ~R$40/ano. Compro e aponto.
- **E-mail:** `privacidade@` e `contato@` como aliases encaminhando para uma caixa só (Cloudflare Email Routing, grátis) — não preciso pagar caixa por endereço.
- **Stripe ao vivo:** teste ponta a ponta e downgrade real, esta semana. Mostro para vocês como está o checkout.

---

## 7. Fechamento

- **Data-alvo de lançamento** — só cravável depois do prazo do Dudu (tópico 1). Sai daqui uma data provisória?
- **Donos e prazos** de cada item, por escrito.
- Próxima call de acompanhamento.

---

### Cola rápida (se faltar tempo, são estes quatro)

1. Dudu: prazo do texto legal + termo de gravação.
2. Dudu + eu: atendemos controlados no dia 1? (ANVISA/SNCR)
3. JV: arquitetura do número WhatsApp + quem faz a integração como migration.
4. Todos: ICP entra no lançamento ou é fast-follow?
