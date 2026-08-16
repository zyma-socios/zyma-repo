# Reunião Certillion — guia de conversa

**O que eu quero sair sabendo, em uma frase:**
como fazer o médico assinar um PDF pelo celular, quanto isso custa, e o que eu preciso
montar no documento antes de mandar para eles.

---

## Mini-glossário — para acompanhar a conversa

Ele vai usar essas palavras. Você não precisa usá-las, só entender.

| Se ele falar... | Quer dizer |
|---|---|
| **Certificado digital** | A identidade eletrônica do médico. É o que dá validade jurídica à assinatura |
| **Certificado em nuvem** | O certificado fica guardado num servidor, e o médico libera pelo app do celular com um PIN. **É o que a gente quer** — sem pendrive, sem instalar nada |
| **PSC** | Apelido das empresas que guardam esse certificado na nuvem: Bird ID, VIDaaS, SafeID, NeoID, RemoteID. A Certillion conversa com todas |
| **PAdES** | A assinatura fica **dentro** do PDF. É o que a gente quer: a farmácia abre o arquivo e vê |
| **CAdES** | A assinatura fica num arquivo separado, do lado do PDF |
| **Carimbo do tempo** | Prova oficial da data e hora da assinatura, em vez de confiar no relógio do servidor |
| **Política de assinatura** (ele pode falar AD-RB, AD-RT, AD-RA) | **Quanto de prova vai junto da assinatura.** Quanto mais completa, mais anos ela continua podendo ser verificada. Importa porque prontuário a gente guarda 20 anos |

---

## 1. O fluxo inteiro, do botão ao PDF pronto

Comece pedindo para ele desenhar o caminho. Depois confirme os detalhes.

1. "Me explica o passo a passo: o médico entra no meu sistema, aperta assinar — o que acontece daí até o PDF assinado voltar pra mim?"
2. "O médico precisa instalar alguma coisa no computador dele? Dá pra fazer tudo pelo celular?"
   > **Fica de olho:** se a resposta for "precisa instalar", é um problema. Nosso médico grava a consulta pelo telefone.
3. "Quanto tempo demora, do apertar o botão até o PDF voltar? Cinco segundos? Um minuto?"
   > Preciso do número para saber quanto tempo a tela fica esperando.
4. **"O médico digita o PIN a cada documento, ou ele autoriza uma vez de manhã e assina o dia inteiro?"**
   > Essa é das mais importantes. O médico atende 20 pacientes por dia. Se ele tiver que pegar o celular 40 vezes, ele abandona o produto.
5. "Se ele autoriza uma vez, quanto tempo dura essa autorização? Uma hora? Oito?"
6. "Isso muda dependendo de qual empresa guarda o certificado dele? Qual delas dura mais?"

---

## 2. O certificado do médico

Aqui está a fricção de venda: se o médico precisar comprar e configurar coisa, ele desiste.

7. "O médico precisa comprar um certificado? Quanto custa, mais ou menos, por ano?"
8. **"O CFM dá certificado digital de graça pro médico. Ele funciona com vocês?"**
   > Se funcionar, o médico não gasta nada — e minha venda fica muito mais fácil.
9. "Se o médico já tem certificado de outra empresa, funciona também, ou tem que ser de uma específica?"
10. "Como eu mostro pro médico, na tela, quais opções ele tem? Tem uma lista que eu puxo de vocês, ou eu escrevo na mão no meu código?"
11. "Dá pra eu descobrir automaticamente onde o médico já tem certificado, pelo CPF dele? Isso tem custo?"

---

## 3. O que eu preciso montar no PDF antes de mandar

Como explicar o porquê: *"receita e atestado precisam ser aceitos na farmácia, e o prontuário
precisa valer numa fiscalização do CRM. Preciso saber quem monta o quê."*

12. **"Vocês entregam o documento médico já pronto — com QR code, rodapé, nome e CRM do médico — ou eu tenho que desenhar tudo isso no PDF antes de mandar pra vocês?"**
    > A documentação de vocês dá a entender que é comigo. Só quero confirmar, porque muda bastante o meu trabalho.
13. "Se for comigo: **o que exatamente precisa estar no documento** pra receita ser aceita na farmácia? Vocês têm um modelo, uma especificação, um exemplo?"
14. "Vocês assinam a plataforma de Prescrição Eletrônica do CFM. Eu consigo ver como o documento sai de lá, pra fazer igual?"
15. "O QR code aponta pra onde — pro meu site ou pro de vocês?"
16. "Dá pra colocar o CRM e o estado do médico no carimbo que aparece no PDF?"
17. "Depois que vocês assinam, eu ainda posso mexer no PDF? Carimbar alguma coisa por cima, por exemplo?"
    > Desconfio que não. Mas preciso ouvir dele, porque isso define a ordem das coisas no meu sistema.

---

## 4. O prontuário tem que valer por 20 anos

Como explicar: *"receita e atestado o paciente usa e pronto. Mas prontuário eu sou obrigado por
lei a guardar 20 anos, e ele pode ser pedido num processo daqui a 15 anos."*

18. "O certificado do médico vence em um, dois, três anos. Depois que vence, uma assinatura antiga dele ainda dá pra verificar?"
19. "Vocês têm um tipo de assinatura mais reforçada, que continua valendo mesmo depois de o certificado do médico vencer?"
20. "Essa reforçada **custa mais caro**? Quanto a mais?"
21. **"Essa assinatura reforçada funciona em PDF, ou só naquele formato de arquivo separado?"**
    > A pergunta mais importante deste bloco. A documentação de vocês dá a entender que talvez não funcione em PDF — e se for isso, muda todo o meu plano.
22. "Se um dia eu precisar renovar essas assinaturas antigas pra continuarem verificáveis, isso é automático de vocês, ou é serviço meu? Cobra de novo?"
23. "O carimbo do tempo já vem junto no preço, ou é cobrado à parte?"

---

## 5. Preço, e como não gastar à toa

24. "Quanto custa uma assinatura? Tem tabela por volume — quanto mais eu assino, mais barato fica?"
25. "Tem mensalidade mínima? Se num mês eu não assinar nada, eu pago alguma coisa?"
26. "É pré-pago, tipo crédito que eu recarrego, ou vocês mandam a fatura no fim do mês?"
27. "Se der erro no meio — o médico cancela, cai a internet, dá timeout — eu pago mesmo assim?"
28. "Onde eu vejo quanto já gastei? Tem um painel? Dá pra puxar isso por API pra eu mostrar no meu sistema?"
29. "Tem alguma coisa que faz o custo subir sem eu perceber? Tamanho do arquivo, número de páginas, alguma coisa assim?"
30. **"Tem algum jeito de economizar que vocês costumam recomendar pros clientes?"**
    > Pergunta aberta de propósito. É onde ele conta as pegadinhas que ninguém escreve na documentação.

---

## 6. Quando dá errado — não pagar duas vezes

31. **"Se cair a internet no meio e eu tentar de novo, vocês cobram duas vezes?"**
32. "Tem algum jeito de eu avisar 'essa é a mesma tentativa de antes, não cobra de novo'?"
33. "Se a assinatura deu certo do lado de vocês mas a resposta não chegou até mim, como eu recupero aquele documento? Fico sem, ou tem como consultar?"
34. "Se der problema, eu consigo saber se foi no sistema de vocês ou na empresa do certificado? Meu médico vai me ligar perguntando o que houve."
35. "Vocês têm página de status? E avisam com antecedência quando vão mudar alguma coisa que possa quebrar minha integração?"

---

## 7. Dado de paciente — o que o jurídico vai perguntar

Como explicar: *"meu sistema é de saúde. Receita e prontuário têm nome, CPF e diagnóstico de
paciente. Isso é dado sensível na LGPD, e meu advogado vai querer tudo por escrito."*

36. "Quando eu mando o PDF pra vocês, ele fica guardado aí? Por quanto tempo?"
    > **Já li nos termos de uso de vocês** que documento assinado fica 6 meses, e que se eu cancelar a conta os arquivos não são apagados. Isso me preocupa bastante.
37. **"Dá pra contratar pra vocês apagarem logo depois que eu baixar?"**
38. "Os servidores ficam no Brasil?"
39. "Vocês assinam contrato de proteção de dados? Tem modelo pronto? Consegue me mandar hoje?"
40. **"Existe um jeito de eu assinar sem mandar o documento pra vocês?"**
    > Ouvi falar que existe algo assim. Se existir e for viável no meu caso, resolve meu problema jurídico inteiro.
41. "Quem mais vê o conteúdo do documento no caminho? A empresa do certificado vê?"
42. "Se der um vazamento, em quanto tempo vocês me avisam? Está no contrato?"
43. "Se uma assinatura sair inválida por falha de vocês e o documento for recusado numa farmácia, quem responde?"

---

## 8. Para começar hoje

44. "Consigo credencial de teste hoje? O que eu preciso mandar pra vocês?"
45. **"A credencial de teste tem limite de tamanho de arquivo?"**
    > Li que são 100 KB. Meu PDF de prontuário pode passar disso e travar meu teste logo no começo. Dá pra aumentar?
46. "Quanto tempo dura a credencial de teste?"
47. "Pra virar pra produção, o que precisa? Contrato assinado? Demora quanto?"
48. "Tem exemplo de código pra Node e TypeScript? É o que eu uso."
49. "Quem é meu contato técnico se eu travar na integração? Tem gente pra falar, ou só e-mail?"
50. "Na experiência de vocês, quanto tempo um dev leva pra integrar isso?"

---

## Como interpretar as respostas na hora

| Se ele disser... | Significa para nós |
|---|---|
| "O QR code e o rodapé são por sua conta" | Trabalho a mais do nosso lado. **Peça o modelo ou a especificação ali mesmo**, antes de sair da reunião |
| "A assinatura reforçada não muda o preço" | Ótimo. Usamos ela no prontuário e o problema dos 20 anos está resolvido |
| "A reforçada não funciona em PDF" | Complica. Ou aceitamos uma assinatura que enfraquece com o tempo, ou mudamos como o prontuário é guardado. **Anote a resposta exata** |
| "Não temos como marcar tentativa repetida" | Eu tenho que controlar isso do meu lado, senão pago dobrado quando a rede falhar |
| "O documento fica 6 meses conosco" | Levanta bandeira com o jurídico **antes** de fechar contrato |
| "Precisa instalar um programa no computador" | Isso mata nosso caso de uso, que é o médico no celular. Insista no certificado em nuvem |
| "O certificado do CFM funciona" | Excelente notícia comercial: o médico não gasta nada para começar |

---

## Sair da reunião com

- [ ] **Preço por assinatura**, escrito, em reais
- [ ] Resposta clara: **quem monta o documento médico — QR, rodapé, CRM — eu ou eles?**
- [ ] Resposta clara: **a assinatura que dura 20 anos existe em PDF? Custa quanto?**
- [ ] Resposta clara: **eles apagam o documento depois que eu baixo?**
- [ ] Resposta clara: **quanto tempo dura a autorização do médico** (o "assina o dia inteiro")
- [ ] Credencial de teste pedida, com o limite de tamanho negociado
- [ ] Contrato de proteção de dados pedido por e-mail
- [ ] Nome e contato direto do técnico de integração

---

> **Anexo técnico:** `docs/reuniao-certillion-icp.md` tem a versão detalhada, com nomes de endpoint,
> códigos de erro e os pontos da nossa SPEC. É para a hora de implementar, não para a reunião.
