# Para o Dudu — tópicos para validar com o advogado (Zyma)

Dudu, boa notícia que achou o especialista. Segue **tudo** que precisa passar por ele, organizado por prioridade. Os quatro primeiros são os que travam o lançamento; o resto é para deixar sólido antes de abrir para cliente real.

Contexto de uma linha: a Zyma grava o áudio da consulta, transcreve e monta o prontuário com IA — **o médico revisa e aprova sempre**, e o áudio é descartado depois do processamento.

---

## 1. Política de Privacidade e Termos — o documento que já temos

A base existe, mas tem lacunas que o advogado precisa fechar:

- **Cláusula de gravação de áudio e uso de IA** — hoje **não existe no texto**, e é o coração do produto. Precisa cobrir: o que é gravado, finalidade, quem processa, o descarte do áudio, e que o rascunho da IA é sempre revisado e aprovado pelo médico.
- **Termo de consentimento de gravação** — peça **separada**, curta, em linguagem leiga, mostrada ao paciente no início da consulta. Hoje é um placeholder no sistema.
- **Consentimento do paciente sem cadastro** — o paciente não tem conta; é a clínica que registra, e o consentimento é colhido presencialmente pelo médico. O texto atual assume um cadastro que não existe.
- **Identificação da controladora e canal do DPO** — falta CNPJ, endereço e um e-mail de privacidade publicado (vou criar `privacidade@zymaclinic.com.br`).
- **Evidência de aceite** — registramos data, hora, IP e versão aceita; confirmar o encaixe legal (art. 8º da LGPD).
- **Papéis** — a clínica é **controladora** dos dados do paciente e a Zyma **operadora**; confirmar isso e se precisamos de um acordo de operador (DPA) entre a Zyma e a clínica.

## 2. IA e transferência internacional de dados — atenção especial

Vamos usar um provedor de IA chamado **DeepSeek** (por custo e desempenho). O ponto sensível: **o processamento acontece sob jurisdição chinesa.**

Perguntas para o advogado:
- Transferir **dado de saúde de paciente brasileiro para a China** é sustentável sob a LGPD (art. 33)? Qual base legal?
- Muda algo em relação a processar nos EUA (que era a alternativa)?
- O que precisamos exigir do DeepSeek em contrato (DPA sob lei brasileira, residência de dado) para que isso se sustente?
- A transcrição usa outro fornecedor (Deepgram, EUA) — os dois entram como subprocessadores na cláusula de transferência internacional.

Essa é a decisão que pode nos fazer voltar atrás no provedor, então é a que eu mais quero a leitura dele.

## 3. Receituário e controlados — RDC ANVISA 1.000/2025

Decidimos atender especialidades que prescrevem controlados (psiquiatria, neuro), mas **isso não entra no lançamento** — a integração ao SNCR fica para depois. No começo a Zyma emite só **receita comum**.

Perguntas:
- Podemos emitir **receita simples (não controlada) sem o SNCR**? Que texto/disclaimer no documento e nos termos protege a Zyma?
- Como deixar claro, de forma juridicamente segura, que a ferramenta **não serve para medicamento de controle especial** enquanto não integramos o SNCR?
- O que exatamente a RDC 1.000/2025 exige, e a partir de quando, para quando formos integrar?

## 4. Assinatura digital (ICP-Brasil) e validade dos documentos

Estamos indo atrás da assinatura com validade jurídica (ICP-Brasil, via provedor). Enquanto isso não entra:

- Qual a **validade jurídica de receita e atestado emitidos hoje**, sem assinatura ICP? Podemos emitir mesmo assim, com qual ressalva?
- Confirmar o enquadramento com a CFM 2.299/2021 e a MP 2.200-2/2001 quando a ICP entrar.

---

## 5. Demais pontos (para deixar sólido antes do cliente real)

- **Prontuário — imutabilidade e adendo.** Decidimos travar o prontuário e tratar correção posterior como **adendo assinado** (não apagar o original). Confirmar que é o desenho correto pelo CFM e o prazo/regras da retificação.
- **Autoria e retenção.** Só o médico que conduziu a consulta edita o próprio prontuário; retenção de 20 anos (CFM). Confirmar.
- **Responsabilidade sobre o conteúdo da IA.** O médico revisa e aprova todo rascunho antes de virar documento — desenhamos assim para mitigar a questão de decisão automatizada (art. 20 da LGPD). Confirmar que basta.
- **Compartilhamento de documento com o paciente.** Geramos um link seguro para o paciente acessar prontuário/documento. Verificar as normas de expor dado sensível e se o desenho está conforme.
- **Portabilidade de dados (art. 18 da LGPD).** O paciente/clínica pode exportar os dados clínicos. Confirmar o que é obrigatório entregar e em que formato.
- **Consumidor (CDC).** Trial de 14 dias, cancelamento (a lei exige que sair seja tão fácil quanto entrar) e o cupom de fundador. Confirmar que os termos cobrem.

---

Se ajudar, tenho um documento interno mais detalhado de cada um desses pontos com referência ao que o produto faz — mando se o advogado quiser. O prazo que combinamos foi de uma semana; me diz o que ele consegue nesse tempo e o que precisa de mais.
