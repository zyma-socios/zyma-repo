# Gate `conserta-design-ruim` — Sprint 2 da **SPEC-PRE-PENTEST**

> ⚠️ Pasta compartilhada: `4-` a `15-` são da `SPEC-ADMIN-OPERACAO`. Este `2-` é
> da `SPEC-PRE-PENTEST`.

- **Data**: 2026-08-17
- **Skill**: `conserta-design-ruim`
- **Árvore**: branch `fix/pre-pentest-s1-corridas-do-suporte`, sobre `7a7357b`
- **Por que este gate está no sprint**: o `gates_razao` diz —
  *"`conserta-design-ruim` pelo B119, que é medição de layout e exige navegador"*.
- **Veredito**: 🟢 **PASSA** — o item de layout do sprint (B119) foi medido **em
  navegador, com sessão autenticada do dono**, e não reproduz. Fora dele, o
  sprint quase não tem superfície visual (§2).

---

## 1. B119 — a medição que o gate existe para fazer

O critério 7 exige navegador porque o jsdom devolve zero em
`getBoundingClientRect` (B127). O painel vive atrás de 2FA; **o dono autenticou**
e a medição saiu na tela original, `/clientes/[id]?tab=historico`, em `next dev`.

Teto aplicado **ao vivo pelo console**, sem tocar no código — o `timeline.tsx`
pede que ninguém reintroduza `max-h` antes de fechar o B119, e medir sem editar
respeita o pedido e ainda dá o par de leituras no mesmo instante.

| Estado | documento | shell | caixa | **sobra** |
|---|---|---|---|---|
| Linha do tempo real, sem teto | 2136 | 2136 | 338 | **0** |
| Mesma, teto de 200px | 1998 | 1998 | 200 | **0** |
| Inflada (30 seções clonadas), sem teto | 5669 | 5669 | 3872 | **0** |
| Inflada, teto de 420px | 2218 | 2218 | 420 | **0** |

Caixa −3452px, documento −3451px. **Sobra 0 em todos os estados**, a 5669px —
quase o dobro dos 2976px do relato. O documento acompanha o container.

**O passo que o registro dizia nunca ter sido feito**, feito: os filhos DIRETOS
do `body` são o shell + scripts `display:none` + dois `absolute` de altura zero
(`next-route-announcer`). Nada estica o documento.

**Bancada independente** (fora do Next, com a folha compilada, shell
reproduzido): `documento 720 = janela 720 = shell 720`. A estrutura do shell —
`min-h-dvh` + `aside` sticky com `self-start` + `main` com caixa limitada — é
inocente.

⚠️ **"Não reproduz" não é "consertei".** A causa do desaparecimento não foi
encontrada; entre 13/08 e 17/08 passaram sete commits pelo shell, pela ficha e
pelo design system. Bug que some sem causa conhecida pode voltar sem aviso, e o
`BUGS.md` e o `timeline.tsx` dizem isso com essas palavras.

**Consequência prática**: o `max-h` da linha do tempo **pode** voltar — o
impedimento técnico caiu. Mas voltar é **decisão do dono**: foi ele quem o tirou,
pesando rolagem mais longa contra tela sem defeito visível, e essa conta não é
minha. O comentário do arquivo foi atualizado para separar as duas coisas.

---

## 2. O resto do sprint: superfície visual quase nula, e é bom que seja

O sprint é de FUSO — aritmética e gravação. As três telas tocadas mudam o
**valor** que produzem, não o desenho:

| Tela | O que mudou | Efeito visual |
|---|---|---|
| Diálogo de lançamento | `isoDoDia` grava em São Paulo | nenhum — o campo continua `<input type="date">` |
| Diálogo de repasse | idem no `paidAt` | nenhum |
| Editor de cupom | `-03:00` da string saiu | nenhum — mesmo instante, outra grafia |
| **Editor de avisos (B54)** | o campo passa a ler/escrever em São Paulo | ⚠️ **muda o que se lê** para operador fora do Brasil — §2.1 |

### 2.1 B54 — o único com efeito percebido, e ele é o conserto

Antes, o editor convertia pelo fuso do NAVEGADOR e a tabela ao lado formatava em
`America/Sao_Paulo` fixo: um operador fora do Brasil agendava 14h e lia outro
horário na linha de baixo, **na mesma tela**. Agora as duas falam São Paulo.

A régua escolhida foi a da TABELA, não a do navegador, e a direção importa:
alinhar a tabela ao navegador faria duas telas mudarem de comportamento conforme
quem abre — que é o defeito com outro nome.

⚠️ **O campo não ganhou rótulo de fuso**, e isso é dívida reconhecida: quem
digita "14:00" não vê escrito que é 14h de Brasília. O registro do B54 já
apontava isso ("rotular o campo com ela") e o texto não entrou — a mudança de
copy é decisão de produto e não cabia num sprint de aritmética. Fica dito aqui
em vez de passar por completo.

---

## 3. ⚠️ O que este gate NÃO cobriu

- **375px e tema escuro** nas telas tocadas. Nenhuma mudou layout, então o risco
  é baixo — mas baixo não é medido, e a distinção é a que este gate existe para
  manter.
- **Contraste**. Nenhuma cor ou token foi tocado no sprint.
- **A tela do B119 em build de produção**. Medido em `next dev`, como o relato
  original.
- **As demais telas do painel** com caixa de altura limitada: a linha do tempo é
  a única, segundo o registro do B119, e isso não foi reconferido tela a tela.
