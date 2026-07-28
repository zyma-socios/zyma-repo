# Roteiro de teste — Zyma (para o Dudu e o Victor)

> Obrigado por testar. A ideia é vocês usarem o sistema como um médico ou uma clínica usariam, e anotarem tudo que parecer errado, confuso ou feio. Não precisa entender de código — só usar e reportar.

---

## Antes de começar — leia, poupa confusão

Este é um ambiente de **teste**. Algumas coisas são de propósito assim:

- **Pagamento é simulado.** Use o cartão de teste **`4242 4242 4242 4242`**, validade qualquer data futura, CVC qualquer, CPF qualquer. **Nenhuma cobrança real acontece.**
- **A transcrição por IA pode estar em modo demonstração.** Se o rascunho do prontuário vier com um texto genérico que se diz "placeholder", é porque a IA ainda não está ligada neste ambiente — **não reporte "a transcrição está errada"**, é esperado.
- **Os documentos saem com uma tarja "SEM VALIDADE".** A assinatura com validade jurídica (ICP) ainda não entrou. É esperado.
- **A tela de privacidade mostra um aviso "versão preliminar".** O texto está justamente com o Dudu. Esperado.
- **Use no computador.** O sistema é feito para navegador no desktop; o celular funciona, mas o foco do teste é o computador.

**Como reportar cada problema** (por mensagem ou numa planilha):
> 1. O que eu fiz · 2. O que eu esperava · 3. O que aconteceu · 4. Print da tela · 5. Em que navegador

---

## Parte 1 — Roteiro comum (os dois fazem)

Vá em ordem; cada passo prepara o próximo.

1. **Criar conta.** Entre no link, crie uma conta e confirme o e-mail. → *Espera-se:* receber o e-mail (ou, no teste, ver o link no aviso) e conseguir entrar.
2. **Primeiros passos.** Siga o checklist de configuração que aparece. → *Espera-se:* entender o que fazer sem se perder.
3. **Escolher plano e pagar.** Escolha um plano, use o cartão de teste. → *Espera-se:* o teste grátis começar e o app liberar.
4. **Cadastrar um paciente.** → *Espera-se:* paciente aparece na lista.
5. **Criar um Encontro — teste os quatro tipos:** Consulta, Procedimento, Exame e Personalizado. → *Espera-se:* cada tipo pede campos diferentes, e o Personalizado deixa você escolher o documento.
6. **Preencher e aprovar um prontuário.** Depois de aprovar, tente editar. → *Espera-se:* dá para editar por 30 minutos; depois disso o sistema oferece **adicionar um adendo**, não editar por cima.
7. **Anamnese dirigida.** Abra o botão de anamnese, responda as perguntas; tente criar um modelo seu. → *Espera-se:* as respostas entram no prontuário; você consegue montar um modelo próprio.
8. **Gerar um documento** (receita, atestado) e abrir o PDF. → *Espera-se:* o PDF sai correto (com a tarja "sem validade", que é esperada).
9. **Financeiro.** Veja o gráfico no topo, troque as formas de visualização, filtre por categoria, lance uma receita e uma despesa. → *Espera-se:* o gráfico é legível e o filtro funciona.
10. **Estoque.** Em procedimentos/estoque, cadastre um insumo, dê uma baixa, e confira se aparece como despesa no financeiro. → *Espera-se:* o saldo baixa e o custo reflete.
11. **Compartilhar com o paciente.** Gere um link seguro de um documento. → *Espera-se:* o link abre o documento com uma checagem de acesso.
12. **Cancelar um encontro** — um com prontuário já aprovado e um sem. → *Espera-se:* o aviso explica o que acontece em cada caso, e o prontuário aprovado é **preservado**.
13. **Assinatura.** Vá em Ajustes → Cobrança e experimente **trocar de plano** e **cancelar** (é tudo na tela da Zyma, não no Stripe). → *Espera-se:* trocar para um plano menor pergunta quem continua ativo; cancelar explica a retenção do prontuário.
14. **Exportar os dados** de um paciente. → *Espera-se:* baixa um pacote com o registro clínico.

---

## Parte 2 — Foco do Dudu (olhar jurídico)

Além do roteiro comum, olhe com atenção nestes pontos, que são os que você vai precisar validar:

- **O termo de consentimento de gravação** que aparece no início de um encontro do tipo Consulta — o texto, o momento em que aparece, se dá para recusar.
- **As páginas `/privacidade` e `/termos`** no site e no app — leia como se fosse publicar (lembrando que estão com o aviso de rascunho).
- **Os documentos gerados** (receita, atestado) e a **tarja de validade** — se o texto e o aviso fazem sentido juridicamente.
- **O texto de retenção do prontuário** que aparece ao cancelar a assinatura.
- **O aviso de que a receita é comum** (não serve para controlado) — onde aparece e se está claro.
- **Linguagem** em geral: algo que prometa mais do que o produto entrega, ou que soe arriscado.

---

## Parte 3 — Foco do Victor (olhar técnico)

Além do roteiro comum, explore o que quebra:

- **Teste com papéis diferentes.** Convide uma segunda conta como **Recepção (secretária)** e uma como **Profissional de saúde (médico)**, e veja o que cada uma consegue e não consegue ver — em especial, se a recepção **não** enxerga conteúdo de prontuário.
- **Equipe:** convide, troque papéis, e tente rebaixar o único administrador (deve ser bloqueado).
- **Pagamento:** cancele, deixe "vencer", troque de plano — veja se o acesso reage certo.
- **Mobile e navegadores diferentes** — onde o layout quebra.
- **As integrações que você conhece** (WhatsApp, fila, storage) — o que já dá para exercitar e o que ainda está desligado neste ambiente.
- Qualquer erro cru na tela (mensagem técnica, "Error:", página em branco).

---

## O que NÃO precisa testar agora (está pendente de propósito)

Para não gastarem tempo: a assinatura ICP com validade real, a troca da IA para o DeepSeek, o WhatsApp de lembrete e a integração de receita controlada (SNCR) **ainda não estão neste ambiente** — são as próximas etapas, algumas esperando o parecer jurídico. Se esbarrarem, é esperado.

Obrigado. Cada bug que vocês acharem agora é um que o primeiro cliente não vai achar.
