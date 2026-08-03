# docs/ — artefatos vivos do projeto

Esta pasta recebe os documentos gerados pelas skills ao longo do fluxo.
Os templates canônicos moram nas references das skills — não duplique.

| Arquivo | Gerado pela skill | Quando |
|---|---|---|
| `PRD.md` | `criar-prd` | estruturação/revalidação do produto |
| `specs/SPEC-<slug>.json` + `.md` | `criar-specs` | PRD pronto → antes de codar |
| `ARQUITETURA.md` | `modular-arquitetura` (+ `arquitetura-software`) | início do projeto e a cada mudança de fronteira |
| `DESIGN-SYSTEM.md` | `design-system-figma` | base de design pronta no Figma |
| `adr/` (opcional) | decisões avulsas que não couberam como `D*`/`A*` | quando necessário |

Regra de manutenção: quem muda contrato/fronteira/token atualiza o doc
correspondente NO MESMO PR (checklist do template de PR). Doc defasada é
🔴 na auditoria da skill `contexto-projeto`.
