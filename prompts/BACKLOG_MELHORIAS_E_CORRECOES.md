# O meu mês — Backlog consolidado de melhorias, correções e prompts de execução

**Última atualização de 31/12/2026** — `origin/master` com as frentes **`G1`–`G5` concluídas** e publicadas em produção (`https://omeumes.pt`), **`LAN-REVERT` concluída**, **`MSI-01` concluída e integrada** sobre `5be989e`, e **`MBR-01` concluída** (Modelo Base no mês aberto, `syncMonthPlan`, `deleteMonth`, recorrentes automáticos no plano e `deleteRecurring`).
**Regra de sincronização entre PCs (`AGENTS.md`):** este ficheiro é a fonte única de verdade partilhada via Git entre computadores. Antes de começar qualquer tarefa, confirmar `git status --short`, fazer `git fetch origin` e alinhar com `origin/master`; ao concluir uma frente, tarefa ou operação de VPS/host, atualizar os estados aqui e registar o commit/data antes de sincronizar.

Este documento consolida:
1. Os itens originais do backlog de melhorias (**`OMM-001`** e **`OMM-002`**), já implementados na frente **`G1`** (`9172003`).
2. As correções técnicas, de segurança, domínio, acessibilidade, CSS e melhorias de UI/UX identificadas na auditoria multi-especialista (`T01`–`T17`).
3. As frentes `/goal` (**`G1`–`G5`** concluídas; **`G6`** pendente), mais as frentes/pendências ativas entre dispositivos (**`MSI-01`**, **`LAN-REVERT`**, **`VPS-OPS`**, **`INV-07`**, **`INV-08`**) e prompts individuais (`T13`–`T17` ativos; anteriores preservados como arquivo histórico).

---

## 1. Regras comuns obrigatórias e política de modelos

- **Ler primeiro:** `AGENTS.md`, `docs/REQUISITOS.md`, `docs/DOMINIO_FINANCEIRO.md`, `docs/PLANO.md` e `docs/UX.md` (mais `docs/multiutilizador/*` e `docs/DEPLOYMENT.md` quando aplicável).
- **Orquestração habitual:**
  - **Orquestrador principal:** agente principal em todas as frentes `/goal` e tarefas — gere planeamento, arquitetura, raciocínio complexo, depuração profunda, UI/browser, pesquisa, verificação final e operações Git.
  - **Parceiro de execução e revisão (delegação isolada):** atua apenas em módulos bem delimitados em paralelo, testes/scripts/refactors isolados e *code review* independente. Não delegar edições triviais rápidas.
  - **Modelo padrão na delegação de execução/revisão:** usar o modelo padrão (`gpt-6.2-sol`, `-Effort high` para implementação substancial; `-Effort medium` para rotina e `-Mode review`), reservando `gpt-6.2-astra` estritamente como exceção cirúrgica em impasses, informando sempre o utilizador.
- **Fronteiras do produto:** nunca alterar ou criar dependências com *Finanças Pessoais*; não ligar bancos, não importar extratos/histórico, não integrar IA no produto e não reintroduzir Cartão Refeição.
- **Regras financeiras imutáveis:** dinheiro em cêntimos inteiros (`BigInt` nos somatórios); isolamento mensal sem transporte de sobras/pendentes; execução funciona antes de guardar o plano inicial; plano inicial imutável; reforço de poupança, transferência própria e despesa são operações distintas; despesa financiada por poupança reduz a poupança e conta a despesa uma única vez; total manual e compras individuais nunca duplicam gastos; sobras para Fundo de Emergência são indicativas; lembretes não alteram totais/saldos; origens restritas não compensam faltas noutras contas.
- **Idioma e formato:** Português de Portugal (`pt-PT`), EUR (`1.234,56 €`), datas portuguesas (`dd/mm/aaaa`).
- **Verificação e bases de teste:** executar testes apenas em bases sintéticas descartáveis e portas efémeras (nunca com a base habitual nem apagando bases reais); para revisão visual local, usar `Iniciar.cmd` em `http://127.0.0.1:3000/` conforme `AGENTS.md`.
- **Git:** implementar localmente e deixar as alterações prontas para revisão no diretório de trabalho. **Não fazer commit, push, merge ou deployment** salvo instrução explícita do utilizador.
- **Checklist manual obrigatória no final de cada tarefa:** todas as tarefas abaixo exigem que o agente termine a resposta com uma lista breve e prática de **cenários de teste manual** (passos curtos + resultado esperado) para validação direta pelo utilizador.

---

## 2. Como começar num novo chat

- **Para trabalhar por blocos grandes com `/goal` no Antigravity (Gemini):**  
  Abre um novo chat no Antigravity, escreve `/goal` seguido de:  
  `Lê prompts/BACKLOG_MELHORIAS_E_CORRECOES.md e executa integralmente a frente G1 (ou G4, G5, etc.).`  
  *(O Antigravity orquestra tudo e, nas frentes backend/testes/review, pode delegar fatias delimitadas ao Codex CLI com `gpt-6.2-sol`.)*
- **Para executar diretamente uma tarefa isolada no Codex CLI (`gpt-6.2-sol`):**  
  Abre um chat no Codex e cola o prompt individual (`OMM-001`, `T01`–`T03`, `T07`–`T09`, `T17`) ou usa o Antigravity como orquestrador principal.
- **Para iniciar já uma correção específica num novo chat do Antigravity:**  
  Cola o prompt da tarefa correspondente da Secção 6, ou pede simplesmente:  
  `Lê prompts/BACKLOG_MELHORIAS_E_CORRECOES.md e implementa [OMM-001 / OMM-002 / T04 / G4].`

---

## 3. Mapa das frentes `/goal` e matriz completa de tarefas

### Estado das frentes `/goal` e pendências ativas

| Frente / Item | Tarefas incluídas | Foco | Estado atual | Ordem / notas |
|---|---|---|---|---|
| **G1** | `OMM-001` + `OMM-002` + `T03` | Domínio financeiro, despesas por poupanças, edição/migração de banco e eliminação de objetos `Poupança` (`Reserve`) e invariantes | ✅ **Concluída** (`9172003`, 02/12/2026) | Em `origin/master` e produção |
| **G2** | `T01` + `T02` | Segurança em produção (rate-limit por IP, quota de email), contenção SQLite (`guardRegistry` + Argon2id) e recuperação de backups | ✅ **Concluída** (`583baaa`, 02/12/2026; Caddy aplicado na VPS em 17/12/2026) | Em `origin/master` e VPS |
| **G3** | `T07` + `T08` + `T09` | Resiliência de email Brevo, logging estruturado, scripts de deploy/backup/Docker, `.dockerignore` e hardening auth/CSP | ✅ **Concluída** (`df692f2`, 03/12/2026; scripts instalados na VPS em 17/12/2026) | Em `origin/master` e VPS |
| **G4** | `T04` + `T05` + `T06` | Bugs críticos de estado frontend, perda silenciosa de erros, `Choice` combobox, `MonthField`/`DateField`, acesso `reader` e confirmações destrutivas | ✅ **Concluída** (`5b8ff5b`, 03/12/2026) | Em `origin/master` e produção |
| **G5** | `T10` + `T11` + `T12` | Cabeçalho/sidebar unificados, menu 8 itens, `Definições`, scroll/CTA móvel em `<dialog>`, WCAG 2.1 AA, limpeza CSS e remoção do Tailwind não usado | ✅ **Concluída** (`93c980b`, 04/12/2026) | Em `origin/master` e produção |
| **LAN-REVERT** | Reversão de rede no portátil Windows | Reverter integralmente as alterações de acesso doméstico LAN Windows (firewall, tarefa agendada, IP estático/certificados/restrições de rede) para restaurar acesso normal a qualquer rede e encerrar em `docs/PLANO.md` | ✅ **Concluída** (17/12/2026) | Ligação normal a outras redes confirmada; `Iniciar.cmd` preservado |
| **MSI-01** | Trabalho local de 17/12/2026 (13 ficheiros) | Transferências diretas de poupança para outro banco (via conta principal / `transferLink`, com correção/anulação ligadas e compatibilidade `OMM-002`) + sugestão de reposição de poupança quando despesa de poupança é paga por outro banco | ✅ **Concluída** (18/12/2026, sobre `5be989e`) | Em `origin/master`; validada com toda a bateria de testes |
| **MBR-01** | Correção Modelo Base, Eliminação de Meses e Pagamentos Recorrentes | Aplicação automática de novas definições do Modelo Base e Recorrentes ao mês aberto + `syncMonthPlan` («Carregar definições em falta») + entrada automática de recorrentes ativos no plano mensal + `deleteRecurring` + `deleteMonth` (qualquer mês com confirmação reforçada em 2 passos, mantendo esquema `v9`) | ✅ **Concluída** (31/12/2026, sobre `1feec26`) | Em `origin/master`; validada com testes unitários, integração e E2E |
| **VPS-OPS** | Operações root-owned + validações VPS (`docs/DEPLOYMENT.md`) | Caddy (G2), scripts `omeumes-deploy`/`omeumes-backup` (G3) e backup cifrado `age` fora da VPS concluídos e validados em 17/12/2026 (cifragem `age` também ativa em `predeploy-*`); falta ensaio de restauro integral na VPS, validações pós-deploy pendentes e opcional `OMEUMES_RIGHTS_CONTACT` | ⏳ **Em curso** (SSH na VPS) | Executar ensaio de restauro antes de dados reais na VPS |
| **G6** | `T13` + `T14` + `T15` + `T16` | Polimento diário de UX (`Mês`, `Plano`, `Poupanças`, `Histórico`, Perfil/convites), copy PT-PT uniforme e fuso `Europe/Lisbon` | ⏳ **Pendente** | Executar após sincronizar `MSI-01` (mexe em `FinanceWorkspace.tsx`) |
| **INV-07 / INV-08** | Pontos 7 e 8 (`8.1`–`8.4`) do backlog de convites | **INV-07:** passo opcional de convite após criar 1.º mês (com «Saltar este passo»); **INV-08 (`8.1`–`8.4`):** área visual para mensagem de convite, botão `Email` com `mailto:` pré-preenchido, percurso/ligação de aceitação separada da privacidade e envio de convite por email na app | ⏳ **Pendente** | Especificação consolidada na Secção `5.2` |
| **T17** | Decomposição modular de `FinanceWorkspace.tsx` | Partir `FinanceWorkspace.tsx` em subcomponentes coesos sem alterar comportamento nem fronteiras | ⏳ **Pendente (opcional)** | **Por último**, só após estabilizar `MSI-01`, `G6` e `INV-07/08` |

### Matriz individual (`OMM-001`, `OMM-002`, `T01`–`T17` e pendências entre dispositivos)

| ID | Prioridade | Estado atual | Título resumido | Notas / Orquestração |
|---|---|---|---|---|
| **OMM-001** | **P0 Alta** | ✅ **Concluída** (`9172003`, G1) | Corrigir contabilização de despesas financiadas por poupanças | Fechada em `G1` |
| **OMM-002** | **P1 Alta** | ✅ **Concluída** (`9172003`, G1) | Permitir editar (nome e banco de origem com propagação) e eliminar objetos `Poupança` | Fechada em `G1` |
| **T01** | **P0 Crítica** | ✅ **Concluída** (`583baaa`, G2 + Caddy VPS 17/12/2026) | Rate-limit por IP fidedigno, partição `dailyMail`, HSTS e cache `/_next/static/*` | Fechada em código e VPS |
| **T02** | **P0 Crítica** | ✅ **Concluída** (`583baaa`, G2) | Crash FK de `reconcile()`, contenção SQLite (`guardRegistry` + Argon2id), `503` pós-commit, `retire()`, quotas e `export` | Fechada em `G2` |
| **T03** | **P0/P1 Alta** | ✅ **Concluída** (`9172003`, G1) | Invariantes financeiros (`execute` cross-bank em `saving`, reembolsos `accountFunding`, contas arquivadas `null`), `inputMoney`, `canonical()` e concorrência | Fechada em `G1` |
| **T04** | **P0/P1 Alta** | ✅ **Concluída** (`5b8ff5b`, G4) | `SpaceChoice` (`deleteSpace`), erros engolidos em modais, lock `checkInbox`/`busy`, recuperação incerta, `readJsonSafe`, pureza React 19 | Fechada em `G4` |
| **T05** | **P1 Alta** | ✅ **Concluída** (`5b8ff5b`, G4) | Hardening de `Select.tsx` (`Choice` + filtros), `MonthField` (contraste 2027, foco, `"Novo mês"`) e `DateField` (`Hoje`) | Fechada em `G4` |
| **T06** | **P1 Alta** | ✅ **Concluída** (`5b8ff5b`, G4) | Desbloqueio de consulta `reader` em `AccountFunding`/`RecurringPayments` + confirmação em 2 passos para eliminar/anular | Fechada em `G4` |
| **T07** | **P1 Alta** | ✅ **Concluída** (`df692f2`, G3) | Resiliência do polling Brevo, `idempotencyKey` na rotação de tokens e logging estruturado sem PII | Fechada em `G3` |
| **T08** | **P1 Alta** | ✅ **Concluída** (`df692f2`, G3 + scripts VPS 17/12/2026) | Rollback `omeumes-deploy.sh`, retenção GDPR, `omeumes-backup.sh`, `.dockerignore` e `hosted-recover.mjs` | Fechada em código e VPS |
| **T09** | **P2 Média** | ✅ **Concluída** (`df692f2`, G3) | Squatting de registos não verificados (30 dias), CSP global + `/privacidade` Host check e paridade `cancelProposal`/`cancelTransfer` | Fechada em `G3` |
| **T10** | **P0 Alta** | ✅ **Concluída** (`93c980b`, G5) | Unificação de cabeçalho/sidebar, agrupamento dos 8 itens do menu, badge móvel e `Definições` pós-`Categorias` | Fechada em `G5` |
| **T11** | **P0 Alta** | ✅ **Concluída** (`93c980b`, G5) | Scroll duplo e CTA cortado em modais móveis, contraste `.callout`, tipografia `>=11–12px`, alvos `>=44px` e WCAG 2.1 AA | Fechada em `G5` |
| **T12** | **P1 Média** | ✅ **Concluída** (`93c980b`, G5) | Remoção de Tailwind v4 não usado, `<select>` uniformes, isolamento de seletores globais e limpeza CSS/morta | Fechada em `G5` |
| **T13** | **P1 Alta** | ⏳ **Pendente** (`G6`) | Estado calmo em `MonthFunding` saudável, detalhe de `Saldo previsto` + largura de popovers e `.toast` flutuante visível após scroll | Orquestrador principal |
| **T14** | **P1 Alta** | ⏳ **Pendente** (`G6`) | Sinalização de `Excesso`/valores em falta, botões `Pagar` limpos + `Detalhe` visível em desktop, poupanças `"Por confirmar"` e histórico limpo | Orquestrador principal |
| **T15** | **P1/P2 Média** | ⏳ **Pendente** (`G6`) | Reordenação do Perfil + CTA `"Abrir espaço"` após convite, guia inicial em espaço vazio, explicação dos rádios e pílulas em móvel | Orquestrador principal |
| **T16** | **P2 Média** | ⏳ **Pendente** (`G6`) | Registo uniforme PT-PT (`tu` vs `você`), remoção de copy `"local"`, `monthLabel(pendingPeriod)`, notas dev e fuso `Europe/Lisbon` | Orquestrador principal / delegação isolada |
| **T17** | **P2 Opcional** | ⏳ **Pendente (opcional)** | Decomposição modular de `FinanceWorkspace.tsx` após estabilizar `MSI-01`, `G6` e `INV-07/08` | Orquestrador principal + delegação estrutural |
| **LAN-REVERT** | **P1 Alta** | ✅ **Concluída** (17/12/2026) | Reverter todas as alterações de acesso doméstico LAN no portátil Windows (firewall, tarefa agendada, IP estático/certificados) e encerrar em `docs/PLANO.md` | Concluída e confirmada ligação normal a outras redes |
| **MSI-01** | **P1 Alta** | ✅ **Concluída** (18/12/2026, sobre `5be989e`) | Transferência direta de poupança para outro banco (`transferLink`, correção/anulação ligadas) + reposição sugerida de poupança | Em `origin/master` |
| **VPS-OPS** | **P1 Alta** | ⏳ **Em curso (VPS)** | Caddy (G2), scripts (G3) e 1.º backup cifrado `age` fora da VPS concluídos e validados em 17/12/2026; falta ensaio de restauro integral na VPS, validações pós-deploy e opcional `OMEUMES_RIGHTS_CONTACT` | Comandos SSH em `docs/DEPLOYMENT.md` |
| **INV-07** | **P2 Média** | ⏳ **Pendente** | Passo opcional de convite depois de criar o primeiro mês (com «Saltar este passo») | Especificação na Secção `5.2` |
| **INV-08** | **P2 Média** | ⏳ **Pendente** | Área visual da mensagem de convite (`8.1`), `Email` com `mailto:` (`8.2`), aceitação separada da privacidade (`8.3`) e envio de convite por email na app (`8.4`) | Especificação na Secção `5.2` |

---

## 4. Referência histórica de `OMM-001` e `OMM-002` (auditoria pré-`G1`, já concluída em `9172003`)

*(Nota: ambos os itens foram implementados na frente **`G1`** — commit `9172003` em 02/12/2026. Mantém-se o diagnóstico abaixo apenas como contexto histórico.)*

1. **`OMM-001` — Estado antes de `G1` (`7bdf9db`):**
   - **O que já existia:** `plannedSource(l)` (`src/modules/finance/domain/projections.ts:29`) encaminhava despesas com `reserveId` para `rid(l.reserveId)`, pelo que `obligations(m, aid(accountId))` (`projections.ts:31`), `accountFunding()` (`funding.ts:37`) e `knownBankAvailability()` (`funding.ts:145`) já não somavam essas despesas como saída direta das contas à ordem; além disso, `reserveFunding()` (`funding.ts:24-31`) calculava a falta da poupança e mostrava um aviso passivo em `MonthFunding`.
   - **O que faltava antes de `G1` (resolvido em `9172003`):** separar claramente nos KPIs/totais e gerar/sincronizar automaticamente o reforço em falta (`kind: 'saving'`) com aviso prévio na UI.

2. **`OMM-002` — Estado antes de `G1` (`7bdf9db`):**
   - **O que existia antes de `G1`:** em `Poupanças` (`FinanceWorkspace.tsx`), os cartões não tinham Editar nem Eliminar e `engine.ts` bloqueava mudança de banco de uma `Reserve` existente.
   - **O que foi entregue em `G1` (`9172003`):** edição de nome e conta bancária de raiz com migração atómica em SQLite (preservando `snapshots` imutáveis) e eliminação segura do objeto `Poupança` (`deleteReserve`).

---

## 5. Prompts `/goal` (Frentes G1–G6) e pendências sincronizadas

*(Nota: as frentes **`G1`–`G5`** já estão concluídas em `origin/master`. Mantêm-se abaixo para arquivo histórico; os itens ativos estão na **Secção 5.1** e na **Frente G6**.)*

### [CONCLUÍDA — `9172003`] Frente G1 — Domínio Financeiro, Despesas por Poupanças e Edição/Eliminação de Objetos `Poupança` (`OMM-001` + `OMM-002` + `T03`)

- **Estado:** ✅ Concluída em `9172003` (02/12/2026).

````markdown
/goal Lê `AGENTS.md`, `docs/REQUISITOS.md`, `docs/DOMINIO_FINANCEIRO.md` e `prompts/BACKLOG_MELHORIAS_E_CORRECOES.md` (Frente G1: OMM-001, OMM-002 e T03). Verifica primeiro o estado Git (`git status --short` e garante que o checkout está atualizado com `origin/master` `7bdf9db` antes de editar).

Objetivo único desta frente: fechar todas as falhas e melhorias do domínio financeiro, a contabilização de despesas financiadas por poupanças (OMM-001), a edição completa (incluindo migração de banco Banco X -> Banco Y com propagação aos movimentos) e eliminação do objeto `Poupança` (`Reserve`) em `Poupanças` (OMM-002), e os restantes invariantes de domínio e concorrência otimista (T03).

Executa por marcos sequenciais com verificação automática em cada marco:

Marco 1 — Invariantes do motor financeiro e dinheiro (`T03`):
1. Em `src/modules/finance/domain/engine.ts` (`:81-85`, `129-197`), impedir que `execute` numa linha `kind: 'saving'` transfira diretamente de outro banco para uma poupança violando a Regra 5 (exigir `type: 'save'` ou aplicar as mesmas validações e transferência intermédia de `saving()`, verificando `!bank.archived` e `knownBalance(bank)`).
2. Em `src/modules/finance/domain/funding.ts` (`:57-82`), corrigir `accountFunding()` para detetar reembolsos entre bancos mesmo quando existe um delta negativo de poupança (`r:...`) antes de `a:...`, usando `-event.deltas[from]` (líquido de reduções aplicáveis) em vez de `event.amount`.
3. Em `src/modules/finance/domain/funding.ts` (`:35-48, 137-138`) e `src/modules/finance/domain/projections.ts` (`:92-100`), impedir que contas arquivadas sem obrigações e com saldo inicial `null` colapsem `accountFunding().total`, `uncovered` e `summary().incomplete` em todos os meses futuros, e alinhar `summary()` com `monthSummary()` para contas arquivadas.
4. Em `src/modules/finance/domain/projections.ts` (`:98`), exigir `pending(m, l) !== 0` para `summary().unassigned`.
5. Em `src/modules/finance/domain/money.ts` (`:3-23`), corrigir `inputMoney(-150)` (`"-2,-50"` -> `"-1,50"`), corrigir `normalizeMoneyInput("1.000")` e alinhar a política de saldos negativos/descobertos se aplicável.
6. Em `src/modules/finance/domain/actions.ts` (`:23-27`), substituir `localeCompare` em `canonical()` por comparação determinística por code-unit (`a < b ? -1 : a > b ? 1 : 0`), preservando compatibilidade com recibos legados se necessário.
7. Em `src/modules/finance/domain/engine.ts` (`:260, 352-381`), fazer trim e comparação normalizada de nomes de contas/categorias contra duplicados com espaços, permitir editar nome de reservas cuja conta principal foi arquivada mantendo o mesmo `accountId` (além da migração explícita de `OMM-002`), e preservar `description` na execução imediata não variável.
8. Em `src/modules/finance/infrastructure/versions.ts` (`:32-58`), `repository.ts` (`:38-43, 97-113`), `contracts/command-schema.ts` (`:15-25`), `duplicates.ts` (`:64-67`) e `engine.ts` (`:148, 168, 292-294`), fechar as lacunas de dependências otimistas (`save`, `associateSaving`, `action.initials`, colisão `expenseModeRevision`), adicionar `groupId` em `recordSuggestedTransfers`, validar `knownBalance` antes do retorno antecipado em ajuste zero de total e aceitar `expenseModeRevision` no schema de linha.

Marco 2 — Contabilização de despesas financiadas por poupanças (`OMM-001`):
1. Analisar `month-summary.ts`, `projections.ts`, `funding.ts`, `engine.ts`, `MonthOverview.tsx` e `FinanceWorkspace.tsx`. Nota: `plannedSource(l)` já exclui despesas com `reserveId` de `obligations(m, aid(...))`, mas `Despesas por pagar` e `Plano e movimentos` ainda não separam claramente despesas financiadas por poupança das despesas à ordem, e não há geração/sincronização automática do reforço em falta.
2. Centralizar a regra de financiamento por poupança no domínio:
   - Coberto pelo saldo disponível da poupança = `min(despesa, max(0, disponível))`.
   - Reforço necessário = `max(0, despesa - disponível)`, gerando/atualizando um reforço mensal planeado (`kind: 'saving'`) associado de forma estável à despesa de origem (sem duplicar em gravações repetidas), financiado pela conta à ordem selecionada.
   - Quando o saldo disponível for suficiente (>= despesa), não criar reforço nem imputar saída adicional às contas à ordem; apenas o valor do reforço necessário afeta a disponibilidade prevista das contas à ordem.
   - Gerir múltiplas despesas na mesma poupança sem reutilizar o mesmo saldo disponível duas vezes, e manter movimentos já realizados intactos quando o saldo/plano muda.
3. Na UI (`FinanceWorkspace.tsx`, `MonthOverview.tsx`, `MonthFunding.tsx`), mostrar aviso explícito pré-gravação quando a poupança tiver saldo insuficiente indicando o reforço que será criado/atualizado, atualizar totais/saldos previstos imediatamente ao criar/editar/associar/desassociar/remover, e distinguir no resumo o que sai de poupanças vs. contas à ordem sem ocultar a despesa do consumo nem a duplicar.

Marco 3 — Editar e eliminar o objeto `Poupança` (`Reserve`) na secção `Poupanças` (`OMM-002`):
1. Em `src/modules/finance/ui/FinanceWorkspace.tsx:845-872` (`screen === 'savings'`), adicionar ações claras de **Editar poupança** e **Eliminar poupança** no próprio cartão de cada `Reserve` (distintas das ações de objetivos/movimentos mensais).
2. **Editar objeto `Poupança` (incluindo alteração de conta bancária de raiz Banco X -> Banco Y):**
   - Remover o bloqueio `if (old && old.accountId !== r.accountId) fail(...)` em `engine.ts:357`.
   - Implementar no domínio e persistência (transação SQLite atómica em `state-tables.ts` / `repository.ts` / `versions.ts`) a alteração do nome e/ou conta bancária associada de `Banco X` para `Banco Y` (ativa e não restrita):
     - Atualizar `reserve.accountId` para `Banco Y`.
     - Propagar de forma consistente para todos os meses, Modelo Base e pagamentos recorrentes (`lines` com `reserveId === r.id`, `base_lines`, `recurring`), e migrar as pernas da conta principal nos movimentos/efeitos históricos relacionados entre `a:bancoX` e `a:bancoY` para que os saldos de Banco X, Banco Y e da poupança fiquem 100% corretos em cêntimos inteiros (verificando saldo inicial de Banco Y quando aplicável e **nunca reescrevendo `snapshots` iniciais guardados** pela Regra 4).
   - Na UI, antes de confirmar mudança de banco numa poupança já com movimentos/linhas, apresentar uma prévia clara do impacto (quantos movimentos/linhas serão atualizados para o novo banco).
3. **Eliminar objeto `Poupança` (`deleteReserve`):**
   - Adicionar comando `deleteReserve` em `actions.ts`, `command-schema.ts`, `engine.ts`, `state-tables.ts` e `versions.ts`, com confirmação em dois passos na UI.
   - Se a poupança não tiver movimentos, linhas, ocorrências nem snapshots guardados, removê-la e limpar `initials[rid(id)]` / `origins` de forma atómica (padrão `deleteAccount`).
   - Se já tiver movimentos, referências `OMM-001` ou snapshots guardados, impedir eliminação silenciosa que corrompa saldos/snapshots — apresentar exatamente as referências existentes ou fluxo explícito seguro que preserve integridade financeira.
   - *(Adicionalmente, manter suporte claro para remover uma linha mensal planeada `kind: 'saving'` no plano do mês sem confundir com eliminar o objeto `Poupança`.)*

Verificação obrigatória antes de terminar:
- Escrever testes unitários, de integração e E2E cobrindo todas as regressões de `T03`, todos os 7 critérios de aceitação + robustez de `OMM-001` (incluindo 30 € poupança / 50 € despesa / 20 € reforço) e os cenários de `OMM-002` (editar nome e migrar banco X -> Y atualizando todos os movimentos relacionados e saldos; eliminar poupança sem referências vs. proteção quando há histórico/snapshots).
- Executar `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:integration` e `pnpm run test:e2e`.
- Não fazer commit nem push. No fim da resposta, apresentar resumo dos ficheiros alterados, resultados dos comandos executados, como reverter apenas estas alterações e uma **lista breve de cenários para teste manual** (passos + resultado esperado) para eu validar pessoalmente a implementação.
````

---

### [CONCLUÍDA — `583baaa`] Frente G2 — Segurança em Produção, Contenção SQLite e Recuperação de Backups (`T01` + `T02`)

- **Estado:** ✅ Concluída no código (`583baaa`, 02/12/2026) e aplicada na VPS (`Caddyfile` e `route-app.caddy` em 17/12/2026).

````markdown
/goal Lê `AGENTS.md`, `docs/multiutilizador/SEGURANCA.md`, `docs/multiutilizador/PRIVACIDADE.md`, `docs/DEPLOYMENT.md` e `prompts/BACKLOG_MELHORIAS_E_CORRECOES.md` (Frente G2: T01 e T02). Verifica primeiro o estado Git (`git status --short` e garante base `origin/master` `7bdf9db`).

Objetivo único desta frente: eliminar vulnerabilidades críticas de disponibilidade, concorrência SQLite e recuperação de desastres no serviço alojado (`https://omeumes.pt`).

Marco 1 — Proteção contra DoS de autenticação, quotas de email e cabeçalhos HTTPS (`T01`):
1. Em `deploy/route-app.caddy.example` (e documentação associada), injetar um cabeçalho fidedigno de IP do cliente no proxy Caddy (`header_up X-Client-IP {remote_host}`, substituindo qualquer valor vindo do exterior).
2. Em `src/modules/identity/account.ts` (`:165-179, 247-253`), `src/modules/identity/policy.mjs` (`:20-24`) e `src/app/api/identity/route.ts`, quando `OMEUMES_RUNTIME === 'hosted'`, aplicar o limite de rede (`limits()`) por IP fidedigno (nunca num balde global `'loopback'` partilhado por toda a Internet) e separar ações públicas não autenticadas das ações autenticadas de gestão de conta. Ignorar cabeçalhos `X-Forwarded-For` forjados pelo cliente.
3. Em `src/modules/identity/mail.mjs` (`:216-224`) e `policy.mjs`, particionar `dailyMail` (280/dia) reservando uma fatia protegida exclusiva para emails de segurança/recuperação de contas verificadas (`reset`, `email`, `recoverEmail`, `notice`), impedindo que pedidos não autenticados de `register`/`verify` esgotem o envio de recuperações.
4. Em `deploy/Caddyfile` (bloco do site para abranger respostas normais e 503 de manutenção) e `deploy/route-app.caddy.example`, adicionar `Strict-Transport-Security`, `Permissions-Policy` restritivo e cache imutável (`public, max-age=31536000, immutable`) apenas para `/_next/static/*`, mantendo `private, no-store` para HTML e `/api/*`.

Marco 2 — Recuperação `reconcile()` sem falhas FK e eliminação de contenção SQLite (`T02`):
1. Em `src/server/recovery-registry.mjs` (`:59-69, 280-299`) e `src/modules/privacy/schema.mjs`, resolver o crash `FOREIGN KEY constraint failed` quando um backup anterior à criação de um utilizador é restaurado com `privacy_cases` posteriores ao backup (materializar tombstones/placeholders mínimos de `users` com `lifecycle='Deleted'` ou estratégia FK-safe equivalente que preserve os casos e mensagens sem perder integridade referencial).
2. Em `src/server/recovery-registry.mjs` (`:45-71, 141-186`), eliminar o `BEGIN IMMEDIATE` incondicional em `db.close()` para ligações só de leitura (`GET` e healthchecks): só adquirir bloqueio de escrita e sincronizar quando `recovery_fence` tiver disparado nessa ligação ou existir `handoff` pendente; evitar re-serialização e re-encriptação `O(N)` de todos os recibos e `privacy_cases` em cada escrita financeira (captura incremental ou por sujidade real).
3. Em `src/modules/identity/account.ts` (`:254-319`) e `src/app/api/identity/route.ts` / `src/modules/identity/mail.mjs`, mover `hashSync`/`verifySync` (Argon2id assíncrono `hash`/`verify`) para fora de `BEGIN IMMEDIATE` (ler o hash antes, calcular fora do bloqueio, abrir `BEGIN IMMEDIATE` e revalidar estado/versão antes de gravar) e uniformizar `connect(path, 5000)`.
4. Em `src/server/http.ts` (`:76-78, 192-196`) e `src/app/api/identity/route.ts` (`:62-84`), isolar erros de flush pós-commit no `finally` (`db.close()`) para nunca devolver HTTP `503` após `COMMIT` já confirmado nem descartar `Set-Cookie` nem mascarar `DomainError`/`DuplicateError`.
5. Em `src/modules/finance/infrastructure/state-tables.ts` (`:173-175`), substituir a dupla chamada a `strftime(...,'now')` em `retire()` por um único timestamp ligado a `ModifiedAt=?` e `DeletedAt=?` (evitando falhas `SQLITE_CONSTRAINT_CHECK` em mudanças de milissegundo).
6. Em `src/modules/privacy/rights.ts` (`:74-90`), `spaces` e `src/modules/finance/infrastructure/space-export.ts` (`:13-39`) / `http.ts` (`:78`), introduzir quotas razoáveis por utilizador para `privacy_cases`/mensagens/espaços e executar a leitura multi-mês de `POST /api/export` fora do bloqueio `BEGIN IMMEDIATE` após consumir o token de uso único.

Verificação obrigatória:
- Acrescentar testes unitários e de integração para: isolamento per-IP do rate-limit e proteção de emails de segurança, `reconcile()` com `privacy_cases` pós-backup, `GET` sem write-lock, concorrência de logins sem `SQLITE_BUSY`, erro simulado de `close()` pós-commit sem `503`, `retire()` atómico e testes Python `test_deployment_routes.py` / `test_image_identity.py`.
- Executar `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:integration` e os testes Python.
- Não fazer commit nem push. Terminar com os ficheiros alterados, comandos/resultados, instruções de reversão e uma **lista breve de cenários para teste manual**.
````

---

### [CONCLUÍDA — `df692f2`] Frente G3 — Mail Brevo, Scripts de Deploy/Backup, Docker e Hardening Auth (`T07` + `T08` + `T09`)

- **Estado:** ✅ Concluída no código (`df692f2`, 03/12/2026) e aplicada na VPS (`/usr/local/sbin/omeumes-deploy` e `/usr/local/sbin/omeumes-backup` em 17/12/2026).

````markdown
/goal Lê `AGENTS.md`, `docs/DEPLOYMENT.md`, `docs/multiutilizador/SEGURANCA.md` e `prompts/BACKLOG_MELHORIAS_E_CORRECOES.md` (Frente G3: T07, T08 e T09). Verifica primeiro o estado Git (`git status --short` e garante base `origin/master` `7bdf9db`).

Objetivo único desta frente: blindar a entrega de email Brevo, a observabilidade de produção sem PII, a segurança dos scripts de deploy/backup/Docker e os restantes detalhes de autenticação, CSP e higiene do repositório.

Marco 1 — Resiliência de email Brevo e observabilidade sem PII (`T07`):
1. Em `src/modules/identity/mail.mjs` (`:184-215`), envolver o polling de estatísticas Brevo (`fetch` e `response.json()`) em `try/catch` para não partir `dispatchOne()`, não impedir `rotateBackups()` e não fazer falhar `/ready` após 60s.
2. Em `src/modules/identity/mail.mjs` (`:106, 114-115, 230-269`), derivar `idempotencyKey` incluindo o digest/rotação do token atual (em vez de reutilizar apenas `job.id`) para que tokens renovados após expiração sejam efetivamente enviados pela Brevo.
3. Em `src/server/http.ts` (`:197-212`), `src/app/api/identity/route.ts` (`:85-92`), `src/server/background-jobs.mjs` (`:21-22`), `src/modules/identity/mail.mjs` e `scripts/hosted.mjs` (`:58-104`), emitir logs estruturados estritamente sem PII nem segredos (apenas componente, código/status HTTP, código SQLite/Node ou código de saída) sempre que ocorrer erro inesperado ou falha de entrega.

Marco 2 — Deploy, Backups, `.dockerignore` e Recuperação (`T08`):
1. Em `deploy/omeumes-deploy.sh` (`:42-88`), corrigir `rollback()` para restaurar `write_release "$previous"` **antes** da sondagem `PRAGMA user_version` (nunca sondar com a imagem candidata partida) e marcar `switched=1` imediatamente após `route maintenance` (antes de `compose stop app`); atualizar `tests/deployment/test_deployment_routes.py` com testes com estado para estes dois cenários.
2. Em `deploy/omeumes-deploy.sh` e `deploy/omeumes-backup.sh` (`:14-48`), adicionar verificação de espaço livre em disco, rotação com teto máximo e retenção de 30 dias (RGPD P04) para `predeploy-*.tar.gz` (com encriptação `age` opcional se `backup-recipients.txt` existir) e limpeza de imagens Docker antigas mantendo ativa + anterior; tornar `resume()` em `omeumes-backup.sh` resiliente (`|| true` na limpeza, remoção de `.partial`, minimizar downtime offline).
3. Em `.dockerignore` (`:11-17`), corrigir `!scripts/` + `scripts/**` para expor estritamente os scripts de runtime alojado e incluir `!scripts/hosted-http.mjs` (impedindo fuga de `start-local.mjs`/`restore-local.mjs`/`assign-legacy.mjs` para a imagem pública); validar explicitamente em `tests/deployment/image-smoke.mjs`.
4. Em `deploy/app.env.example` documentar `# OMEUMES_RIGHTS_CONTACT=`, e em `scripts/hosted-recover.mjs` (`:23-29`) assegurar que `reconcile()` ocorre antes de qualquer migração futura incompatível ou orienta claramente para a imagem da versão do backup.

Marco 3 — Edge cases de autenticação, CSP completo e higiene (`T09`):
1. Em `src/modules/identity/account.ts` (`:281-354`) e `policy.mjs` (`:35`), impedir bloqueio de 30 dias por registos não verificados ("squatting" ou engano na palavra-passe): reduzir a retenção ou permitir substituir atomicamente um registo `verified=0` expirado mantendo respostas públicas genéricas sem enumeração.
2. Em `src/proxy.ts` (`:3-14`) e `src/app/privacidade/page.tsx` (`:1-41`), cobrir todas as rotas (incluindo `/api/*` e 404s) com CSP restritivo adequado e aplicar `applicationAccess(await headers())` também em `/privacidade`.
3. Alinhar política step-up entre `cancelProposal` (`account.ts:463-480`) e `cancelTransfer` (`spaces/sharing.ts:227-265`).
4. Reportar apenas comandos git sugeridos para o utilizador limpar `origin/codex/primeiro-mes-calendario` (já fundido em `7bdf9db`) se desejar — sem executar pushes/apagamentos remotos por iniciativa própria.

Verificação obrigatória:
- Correr `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:integration`, `python tests/deployment/test_image_identity.py`, `python tests/deployment/test_deployment_routes.py` e `bash -n deploy/*.sh` se disponível.
- Não fazer commit nem push. Terminar com resumo dos ficheiros alterados, comandos/resultados, reversão e uma **lista breve de cenários para teste manual**.
````

---

### [CONCLUÍDA — `5b8ff5b`] Frente G4 — Integridade de Estado Frontend, Combobox, Calendários e Ações Seguras (`T04` + `T05` + `T06`)

- **Estado:** ✅ Concluída em `5b8ff5b` (03/12/2026).

````markdown
/goal Lê `AGENTS.md`, `docs/REQUISITOS.md`, `docs/UX.md` e `prompts/BACKLOG_MELHORIAS_E_CORRECOES.md` (Frente G4: T04, T05 e T06). Verifica primeiro o estado Git (`git status --short` e garante base `origin/master` `7bdf9db`).

Objetivo único desta frente: eliminar todos os bugs de perda silenciosa de erros, bloqueios de estado, regressões no combobox e seletores de data/mês, becos sem saída para leitores e ações destrutivas sem confirmação no frontend.

Marco 1 — Integridade de estado e erros em formulários (`T04`):
1. Em `src/modules/identity/ui/PrivacyPanel.tsx` (`:377-425`), corrigir o dessincronismo de `SpaceChoice` onde `choice='proposeTransfer'` desaparece das `<option>` após submissão e o `<select>` envia silenciosamente `action='deleteSpace'`. Validar e clamped `action` sempre contra as opções válidas atuais.
2. Em `src/modules/finance/ui/FinanceWorkspace.tsx` (`:630-636, 945-1088`) e `InitialBalances.tsx` (`:29`), garantir que `fieldCode` só oculta `#form-error` se o modal atual tiver efetivamente um campo montado a renderizar `fieldError(code)` para esse código (corrigindo especialmente `correct` com `fieldError('NOTE')` + `aria-invalid`, `save`, `goal`, `link`, `deleteAccount`, `initial`, `recurring`).
3. Em `src/modules/finance/client/usePersistentStore.ts` (`:24, 108-133, 171, 220-267`), separar carregamento inicial de inbox (`inboxReady`) do estado `busy` de escrita (evitando bloquear indefinidamente com `"A confirmar gravação local…"` se `/api/requests` falhar), sincronizar alterações de `readOnly`, usar `action.type === 'month' ? action.period : current.current.state.selected` ao criar ticket de mês, e propagar `resultId` de `requests.ts:30` / `retry()` para não perder recibos em `FinanceWorkspace.tsx:525`.
4. Em `src/modules/finance/ui/FinanceApp.tsx` (`:29-30, 68, 76-114`), corrigir o deadlock se `store.uncertain === true` com `pendingPeriod === ''` (mostrar sempre `"Verificar confirmação"` quando `store.uncertain`), evitar duplo `role="alert"` simultâneo e trocar `<section id="main">` de carregamento/erro para `<main id="main">`.
5. Criar helper `readJsonSafe(response)` para substituir `response.json()` incondicional em todos os clientes (`usePersistentStore`, `MovementHistory`, `IdentityApp`, `PrivacyPanel`, `SpacesHome`, `ExportSpace`, `sharing-request`), adicionar guarda `busy || uncertain` em `safe()` (`FinanceWorkspace.tsx:520`), clamp 32-bit no `setTimeout` de `IdentityApp.tsx:140-147`, corrigir flicker/ID hardcoded em `Dialog.tsx:20-34, 67`, evitar fechar `AccountFunding` quando `retry()` devolve `false`, e eliminar leituras de refs/`Date.now()` durante o render em `Application.tsx:18`, `IdentityApp.tsx:299`, `PrivacyPanel.tsx:379` e `InviteText.tsx:11`.

Marco 2 — Hardening de `Select.tsx` (`Choice`) e seletores `MonthField` / `DateField` (`T05`):
1. Em `src/shared/ui/Select.tsx` e `src/modules/finance/ui/MovementFilters.tsx`, impedir que texto digitado não confirmado mantenha o ID antigo ativo nas prévias ou em submissões sem blur; evitar limpar uma correspondência exata única ao carregar em `Tab`; adicionar `onMouseDown={(e)=>e.preventDefault()}` no `<ul className="choice-options">` para clique na barra de scroll / `"Sem resultados"` não limpar o campo; impedir que filtros em `MovementFilters` revertam silenciosamente para `"Todos"` ao perder foco; remover `aria-describedby="form-error"` hardcoded e preservar o texto errado para o utilizador o poder corrigir facilmente em caso de erro.
2. Em `src/modules/finance/ui/MonthField.tsx` e `src/app/globals.css`, corrigir o contraste baixo (texto escuro sobre verde escuro) observado ao navegar para outro ano (ex.: `2027`), adicionar focus trap (`keepFocus`), `stopPropagation()`, guarda de arrasto `backdropPress`, validação contra `value` vazio/inválido, e evitar que os botões `"Ano anterior"`/`"Ano seguinte"` e `"Mês anterior"`/`"Mês seguinte"` (também em `DateField.tsx:62-67`) roubem o foco teclado para dentro da grelha a cada clique.
3. Reutilizar `MonthField` no diálogo `"Criar ou abrir mês"` (`FinanceWorkspace.tsx:956`) e adicionar atalhos **`Hoje`** (em `DateField.tsx`) e **`Mês atual`** (em `MonthField.tsx`), com bom comportamento em `320px` e zoom `200%`.

Marco 3 — Leitura para `reader` e confirmações de segurança (`T06`):
1. Separar `readOnly` de `disabled` em `AccountFunding.tsx:34` (`FinanceWorkspace.tsx:811`) e `RecurringPayments.tsx:41` (`FinanceWorkspace.tsx:903`) para que utilizadores `Leitor` possam consultar `"Quanto transferir para cada conta"` (com botões de registo bloqueados) e abrir `"Ver no plano"` em lembretes.
2. Adicionar confirmação em dois passos em linha (padrão `.share-confirm` de `SharingPanel`) antes de `"Remover do plano atual"` / `"Remover do Modelo Base"` (`FinanceWorkspace.tsx:1004`) e antes de `"Anular"` em `MovementHistory.tsx:286-299`.

Verificação obrigatória:
- Atualizar e acrescentar testes unitários/E2E Playwright cobrindo `SpaceChoice`, erros de modais, `Select.tsx`, `MonthField` em `FinanceApp` + `"Novo mês"`, leitura `reader` e confirmação de remoção/anulação.
- Executar `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:integration` e `pnpm run test:e2e`.
- Inspecionar os fluxos reais no browser (desktop `1366` e móvel `390`) sobre base sintética descartável.
- Não fazer commit nem push. Terminar com resumo, reversão e uma **lista breve de cenários para teste manual**.
````

---

### [CONCLUÍDA — `93c980b`] Frente G5 — Shell Unificado, Sistema de Design, Limpeza CSS e WCAG 2.1 AA (`T10` + `T11` + `T12`)

- **Estado:** ✅ Concluída em `93c980b` (04/12/2026).

````markdown
/goal Lê `AGENTS.md`, `docs/REQUISITOS.md`, `docs/UX.md`, `prompts/FASE_6_CORRECOES_REVISAO_UI_UX_FRONTEND.md` e `prompts/BACKLOG_MELHORIAS_E_CORRECOES.md` (Frente G5: T10, T11 e T12). Verifica primeiro o estado Git (`git status --short` e garante base `origin/master` `7bdf9db`).

Objetivo único desta frente: corrigir os problemas estruturais de layout desktop/móvel, unificar o sistema de design CSS e atingir conformidade sólida WCAG 2.1 AA.

Marco 1 — Shell unificado, navegação dos 8 ecrãs e `Definições` pós-`Categorias` (`T10`):
1. Eliminar o cabeçalho duplo empilhado (129px desktop / 139px móvel), o logótipo duplicado `"O meu mês"` e o vazio de 60px acima da `.sidebar` fixa ao fazer scroll (e a sobreposição com `.space-access-notice` em `SpacesHome.tsx`/`spaces.css`), adotando um cabeçalho único coeso e `.sidebar` sticky com `overflow-y: auto`.
2. Organizar `WorkspaceNavigation.tsx` / `pt-PT.ts` em dois grupos subtis (`Este mês`: `Mês`, `Plano e movimentos`, `Contas`, `Poupanças`; `Configuração`: `Pagamentos recorrentes`, `Modelo Base`, `Categorias`, `Definições`), atribuir um ícone distinto a `Plano e movimentos` em `Icon.tsx` (atualmente repetido com `Modelo Base`), mostrar a contagem de lembretes no menu móvel apenas quando `> 0` (esconder `0` em desktop e móvel), e corrigir a `scroll-margin-top` em móvel.
3. Em `FinanceWorkspace.tsx:915` (`Definições`), corrigir `.settings-grid` órfã de 2 colunas que deixa o `Catálogo de contas` a meia largura (525px) num ecrã de 1071px, alinhar largura de `Categorias` (`720px` vs rodapé) e atualizar o texto de `SpacesHome.tsx:279` (*"contas e categorias"* -> incluir menção atualizada).

Marco 2 — Modais móveis sem scroll duplo nem CTA cortado + WCAG 2.1 AA (`T11`):
1. Bloquear scroll do fundo quando `<dialog open>` está aberto (`html:has(dialog[open]) { overflow: hidden }`), retirar o `<fieldset className="form-fields">` em volta do `.dialog-footer` (aplicar `disabled` apenas dentro de `.dialog-body`) e colocar avisos de conflito/incerteza dentro de `.dialog-body` com padding inferior adequado para nunca cortar o CTA principal em `390px`.
2. Corrigir contraste `.callout` (`#60755c` sobre `#ecf1e8` = `4.36:1` -> escurecer para `>= 6:1` mantendo harmonia verde).
3. Subir toda a micro-tipografia de `7px–10px` para o mínimo de `11px–12px` (`rem`).
4. Garantir alvos de toque `>= 44×44px` em móvel/toque para `Definições` (`Editar`, `Desativar`, `Adicionar`, `Gerar código`), `Categorias` (`Editar`, `Reativar`, `+ Adicionar categoria`), `SharingPanel`, `Contas`, `IdentityApp`, `DateField` e ações de movimento.
5. Corrigir semântica WCAG: `name` comum nos radios de `SpacesHome.tsx:270-274`, `aria-label` da navegação para não silenciar o contador de lembretes, skip link + `<main id="main">` em `IdentityApp.tsx` e `/privacidade`, distinguir os dois `<nav>` / `<aside aria-label>`, corrigir saltos de cabeçalhos (`MonthFunding`, `EmptySearch`, `MovementList`, `DateField`, `MonthField`), `role="alert"` em erros de `PrivacyPanel`/`ExportSpace`/diálogo incerto, `<span className="sr-only">` em `MovementFilters.tsx:59`, `role="list"` + `aria-label` por linha em `renderCatalog` e `SharingPanel`, `type="button"` em botões não-submit e impedir cores ilegíveis no picker de conta.

Marco 3 — Arquitetura CSS, remoção do Tailwind v4 não utilizado e isolamento entre módulos (`T12`):
1. Remover `@import "tailwindcss";` (`globals.css:1`), `tailwindcss` e `@tailwindcss/postcss` (`package.json`, `postcss.config.mjs`) substituindo por um reset explícito mínimo (~15 linhas).
2. Aplicar classe `.select` e seta (`./select-arrow.svg`) consistentes em todos os `<select>` de `SharingPanel.tsx` (`Papel no convite`!), `SpacesHome.tsx`, `IdentityForm.tsx` e `PrivacyPanel.tsx`.
3. Substituir seletores globais que vazam entre módulos (`dl`, `dt`, `dd`, `nav`, `h1::first-letter`, `details`, `summary`) por classes explícitas — corrigindo também o espaço vazio de ~500px entre rótulo e valor em `Perfil e preferências` (`IdentityApp.tsx:346`).
4. Desminificar/formatar as linhas longas de `globals.css` (`:6` e `:10`), remover as 16+ famílias de regras CSS mortas e confirmar/limpar `LocalFiles.tsx` e `command-messages.pt-PT.ts` caso não tenham qualquer uso.

Verificação obrigatória:
- Executar `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:integration` e `pnpm run test:e2e`.
- Realizar **inspeção visual real no browser** em desktop (`1366×768`) e móvel (`390×844` e `360×800`), medindo scroll horizontal = 0, alvos `>= 44px`, modais abertos com teclado e teclado/Tab em todos os ecrãs.
- Não fazer commit nem push. Terminar com resumo, reversão e uma **lista breve de cenários para teste manual**.
````

---

### Frente G6 — Polimento de Fluxos Diários, Onboarding, Copy PT-PT e Refactor (`T13` + `T14` + `T15` + `T16` + opcional `T17`)

- **Estado:** ⏳ Pendente (executar após integrar `MSI-01` em `origin/master`).
- **Orquestração e modelo recomendados:** orquestrador principal (`G6`: `T13`–`T16` com inspeção visual no browser); se executares `T17`, delegação estrutural isolada (`gpt-6.2-sol` · `-Effort high`) + `-Mode review` (`-Effort medium`).

````markdown
/goal Lê `AGENTS.md`, `docs/REQUISITOS.md`, `docs/UX.md` e `prompts/BACKLOG_MELHORIAS_E_CORRECOES.md` (Frente G6: T13, T14, T15 e T16; opcionalmente T17 no final se seguro). Verifica primeiro o estado Git (`git status --short`, `git fetch origin` e garante que `master` está alinhado com `origin/master` atual).

Objetivo único desta frente: tornar a leitura diária mais calma e imediata, eliminar atritos nos fluxos de pagamentos/poupanças/histórico/convites e uniformizar o português de Portugal e fuso horário em toda a aplicação.

Marco 1 — Leitura mensal calma, KPI `"Saldo previsto"` e toast visível (`T13`):
1. Em `src/modules/finance/ui/MonthFunding.tsx` (`:43-130`) e `globals.css`, quando não houver faltas, reembolsos, valores por indicar ou avisos de poupança, apresentar um resumo verde discreto de uma linha (reservando o estilo alerta terracota e as subsecções apenas quando há algo real para rever).
2. Em `src/modules/finance/ui/MonthOverview.tsx` (`:69-108`) e `globals.css` (`:282-287`), acrescentar `"Ver detalhe"` ao KPI principal **`Saldo previsto`** (explicando `Atual − Compromissos = Previsto` por conta e notando despesas cobertas por poupança), alargar/alinhar `.metric-detail` para não cortar nem esmagar nomes, e rodar o chevron quando aberto (respeitando `tests/e2e/month-plan-accounts.spec.ts` sem deslocar cartões).
3. Tornar `.toast` (`FinanceWorkspace.tsx:762`) flutuante e visível no fundo do ecrã mesmo quando o utilizador está com scroll em baixo em listas longas.

Marco 2 — Movimentos diários, poupanças honestas e histórico limpo (`T14`):
1. Em `Plano e movimentos` (`FinanceWorkspace.tsx:620`, `globals.css`), criar estilos semânticos claros `.status.excess` (vermelho com texto explícito `"Excesso de ..."`, nunca verde `"Concluída"` enganador) e `.status.missing` (âmbar).
2. Simplificar os rótulos do botão rápido de pagamento para `Pagar` (ou `Pagar da poupança` quando sai de reserva, evitando botões de 4 linhas; manter a conta completa em `aria-label`/`title`), e tornar o botão `"Detalhe"` claramente visível também em desktop.
3. Em `Poupanças` (`FinanceWorkspace.tsx:850-854`), substituir o `0,00 €` enganador em reservas ainda sem saldo confirmado por estado explícito **`Por confirmar`** (com sugestão de 1 clique do saldo do mês anterior quando existir) ou **`Por indicar`** quando não houver histórico; evitar referências rígidas a `"Fundo de Emergência"` em `BudgetRemainders.tsx` quando o utilizador usar outros nomes de poupança.
4. Em `src/modules/finance/ui/MovementHistory.tsx` (`:250-273`), colocar o montante alinhado à direita sem repetir a linha de conta/valor em movimentos simples de uma única origem.

Marco 3 — Perfil, aceitação de convites e primeiros passos (`T15`):
1. Reordenar os cartões do Perfil (`IdentityApp.tsx:323-451`) por frequência e segurança (`Perfil` com nomes legíveis de idioma/país → `Aceitar convite` → `Segurança da conta` → `Sessões ativas` → `Privacidade e direitos` → `Espaços e encerramento` no fim), unificar o estilo dos botões e corrigir valores `<dl>`.
2. Em `AcceptInvite.tsx:32` e `Application.tsx`, atualizar os espaços imediatamente e oferecer botão direto **`Abrir espaço`** após aceitar um convite.
3. Em `MonthOverview.tsx`, quando um espaço ainda não tem contas nem movimentos (`s.accounts.length === 0 && m.lines.length === 0`), mostrar um guia simples de 3 passos (`1. Contas → 2. Categorias / Modelo Base → 3. Planear mês`); em `SpacesHome.tsx:268-281`, explicar claramente ambas as opções (`Começar rapidamente` e `Configurar agora`); em móvel, mostrar pílulas discretas `Partilhado` e `Só leitura` quando aplicável.

Marco 4 — Uniformidade PT-PT, copy alojado e fuso `Europe/Lisbon` (`T16`):
1. Normalizar o tratamento gramatical em toda a aplicação para um único registo consistente (**"tu"** por omissão — ou confirmar se preferes `"você"` — eliminando a mistura atual entre `Identity`/`Spaces`/`SharingPanel` e `FinanceWorkspace`, e dentro do próprio `usePersistentStore.ts`).
2. Substituir copy desatualizado `"REGISTO LOCAL DO MÊS"` / `"Gravação local confirmada"` / `"guardado localmente"` (`Dialog.tsx:10`, `FinanceWorkspace.tsx`, `AccountFunding.tsx`) por formulação neutra rigorosa (`"REGISTO DO MÊS"`, `"Gravação confirmada"`), formatar `store.pendingPeriod` com `monthLabel()` (`FinanceWorkspace.tsx:760`), remover mensagens hard-coded de `"desenvolvimento"` quando não estiver em modo de desenvolvimento e centralizar todos os formatadores de data/hora com `timeZone: 'Europe/Lisbon'`.

(Opcional apenas depois de tudo passar: executar `T17` num passo separado para partir `FinanceWorkspace.tsx` em subcomponentes coesos sem alterar comportamento.)

Verificação obrigatória:
- Executar `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:integration` e `pnpm run test:e2e`.
- Inspecionar os ecrãs alterados no browser em `1366×768` e `390×844`.
- Não fazer commit nem push. Terminar com resumo, reversão e uma **lista breve de cenários para teste manual**.
````

---

## 5.1. Frentes e pendências adicionais sincronizadas entre dispositivos

1. **`LAN-REVERT` — Reverter acesso doméstico LAN no portátil Windows (✅ Concluída em 17/12/2026):**
   - Revertidas integralmente as alterações de acesso pela rede doméstica no Windows: interface `Wi-Fi` reposta para DHCP e DNS automáticos, regra de firewall `Omeumes-Home-HTTPS-8443` removida, tarefa agendada `O meu mes - Ensaio domestico` removida, certificados antigos do ensaio removidos de `CurrentUser\My` e pasta de configuração LAN removida.
   - Ligação normal a outras redes confirmada pelo utilizador; arranque local habitual via `Iniciar.cmd` (`http://127.0.0.1:3000/`) preservado e processo de acesso doméstico marcado como encerrado em `docs/PLANO.md` e `docs/MOBILE_REDE_RESULTADOS.md`.

2. **`MSI-01` — Transferências diretas de poupança para outro banco e sugestão de reposição (✅ Concluída em 18/12/2026 sobre `5be989e`):**
   - Reaplicada e integrada nos 13 ficheiros (`model.ts`, `projections.ts`, `funding.ts`, `engine.ts`, `versions.ts`, `AccountFunding.tsx`, `FinanceWorkspace.tsx`, `MonthFunding.tsx`, `MovementHistory.tsx` e 4 ficheiros de testes) em cima de `origin/master` (`5be989e`, `G1`–`G5`), preservando todas as correções de `G1` (`OMM-001`, `OMM-002` — incluindo migração de banco de poupanças com `transferLink`, `T03`), `G4` (confirmação em 2 passos ao anular e acesso `reader`) e `G5`.
   - Permite transferências diretas de uma poupança para outro banco (passando pela conta principal via `transferLink`, com correção/anulação ligadas) e sugere reposição de poupança quando uma despesa de poupança é paga por outro banco.
   - Validada com `quality`, `typecheck`, `build`, `test` (240), `test:integration` (61) e `test:e2e` (149) e sincronizada em `origin/master`.

3. **`VPS-OPS` — Manutenção manual root-owned e validações na VPS (⏳ Em curso):**
   - ✅ Aplicar `deploy/Caddyfile` e `deploy/route-app.caddy.example` (G2: `X-Client-IP`, HSTS, `Permissions-Policy`, cache `/_next/static/*`) — concluído na VPS em 17/12/2026.
   - ✅ Reinstalar `/usr/local/sbin/omeumes-deploy` e `/usr/local/sbin/omeumes-backup` a partir de `deploy/` (G3) — concluído na VPS em 17/12/2026.
   - ✅ Configurar backup cifrado `age` fora da VPS (`/etc/omeumes/backup-recipients.txt`), gerar 1.º backup offsite, validar hash e testar desencriptação (cifragem `age` também ativa em `predeploy-*`) — concluído em 17/12/2026.
   - ⏳ Pendente: ensaio de restauro integral na VPS (`docs/DEPLOYMENT.md` secção 7), validações pós-deploy pendentes e opcional `OMEUMES_RIGHTS_CONTACT` em `/etc/omeumes/app.env`.

4. **`INV-07` e `INV-08` — Melhorias de convites (⏳ Pendente):**
   - **`INV-07`:** oferecer um passo opcional de convite depois de criar o primeiro mês (com «Saltar este passo»).
   - **`INV-08` (`8.1`–`8.4`):** melhorar o fluxo de convite — área visual própria para a mensagem (`8.1`), botão `Email` com `mailto:` pré-preenchido (`8.2`), percurso e ligação de aceitação separada da privacidade (`8.3`) e botão «Enviar convite por email» diretamente pela aplicação (`8.4`).
   - Especificação técnica detalhada, dependências e critérios de verificação consolidados na **Secção 5.2** abaixo.

5. **Importação de documentos financeiros — fase 1 (plano aprovado em 22/12/2026, implementação por iniciar)**
   - Plano e 16 instruções individuais de execução (`M01`–`M16`) aprovados com base em `1feec26`. A documentação detalhada permanece privada. Ainda não existe commit desta frente.
   - A fase 1 abrange a seleção de PDF com texto e CSV compatíveis, análise em segundo plano, notificações, revisão editável e regras por empresa ou contrato. A introdução manual mantém-se disponível.
   - Aguarda indicação explícita para iniciar `M01`. A primeira validação completa termina em `M05` com uma fatura sintética, atualização do plano mensal e confirmação de que não houve débito sem pagamento. A receção por email fica para a fase 2.

---

## 5.2. Especificações consolidadas de `INV-07` e `INV-08` (`8.1`–`8.4`)

### Ordem e dependências recomendadas

1. **`8.1` — Dar à mensagem de convite uma área própria:** independente (aproveita a hierarquia de `SharingPanel.tsx`).
2. **`8.3` — Criar um percurso claro de aceitação:** independente de `8.1`; **concluir antes de `8.2` e `8.4`** para que os três canais (cópia manual, rascunho `mailto:` e envio direto por email) partilhem exatamente a mesma mensagem e ligação de aceitação.
3. **`8.2` — Abrir um email pronto a rever e enviar:** concluir `8.3` primeiro (e preferencialmente `8.1` para integrar na área final).
4. **`8.4` — Enviar o convite por email na aplicação:** concluir `8.3` primeiro (`8.2` é independente do transporte e pode coexistir com este botão).
5. **`7` (`INV-07`) — Oferecer convite após criar o primeiro mês:** concluir `8.1` e `8.3` primeiro para reutilizar o percurso final (`8.2` e `8.4` são opcionais para este passo).

### `INV-08.1` (`8.1`) — Dar à mensagem de convite uma área própria

- **Problema:** o prazo de validade aparece acima de um painel que mistura a caixa de texto «Mensagem do convite», o código, a ligação de privacidade, os botões de cópia e os canais de partilha, sem limite visual claro nem agrupamento intuitivo das ações.
- **Requisitos:**
  - Em `SharingPanel.tsx` e `InviteText.tsx`, separar visualmente: (1) geração do convite, (2) prazo de validade, (3) texto destinado ao destinatário e (4) ações de cópia e partilha.
  - Tornar o rótulo da `<textarea>` visível e dar à caixa de texto um limite visual inequívoco.
  - Agrupar as ações de forma a perceber o que cada botão faz, mantendo copiar código, copiar mensagem, ocultar código e partilha nativa quando disponível.
- **Verificação:** testar texto longo, quebra de linhas em móvel (`360`/`390 px`), foco e feedback de cópia, incluindo alternativa manual.

### `INV-08.3` (`8.3`) — Explicar como se aceita o convite e criar percurso claro

- **Problema:** o único URL visível na mensagem de convite aponta para a página de privacidade, levando destinatários a interpretá-lo como o link para criar conta.
- **Requisitos:**
  - Definir uma mensagem reutilizável com uma ação principal clara (**«Aceitar convite»**) e ligação própria para abrir e aceitar o convite.
  - Explicar claramente como entrar ou criar conta com o email convidado e indicar explicitamente que a aceitação dá acesso ao espaço e a todo o seu histórico.
  - Identificar a ligação de privacidade separadamente (nunca confundida com a ação principal).
  - Rever o percurso em `InviteText.tsx`, `IdentityApp.tsx`, `IdentityForm.tsx` e `AcceptInvite.tsx`, aproveitando a entrada por código e a confirmação explícita.
  - Usar o endereço de acesso configurado para o destinatário; se existir apenas loopback, explicar a limitação e disponibilizar o código sem inventar ou publicar um domínio.
  - **Segurança:** evitar expor o código do convite em registos de acesso e garantir que abrir a ligação, por si só, nunca concede acesso sem autenticação e aceitação explícita.
- **Verificação:** testar abrir a ligação sem sessão, entrar ou registar-se com o email convidado, retomar e aceitar; cobrir conta errada, convite expirado e convite revogado.

### `INV-08.2` (`8.2`) — Abrir um email pronto a enviar (`mailto:`)

- **Problema:** ao clicar em «Email», o rascunho abre vazio sem destinatário, assunto nem corpo do convite.
- **Requisitos:**
  - Substituir o `mailto:` vazio em `InviteText.tsx` por um rascunho com destinatário do convite emitido, assunto e corpo comuns ao `8.3`.
  - Obter o email a partir do convite correspondente emitido, sem depender de texto editado depois da emissão.
  - Codificar corretamente acentos, quebras de linha e símbolos do URL, apresentando o URL completo para que o cliente de correio o torne clicável e a pessoa possa rever e enviar sem copiar/colar.
  - Manter a cópia manual caso não exista aplicação de correio associada.
- **Verificação:** validar em teste automatizado o destinatário, assunto, corpo descodificado, ligação de aceitação e privacidade separada (sem enviar correio real em testes; distinguir verificação da string `mailto:` da abertura/clicabilidade num cliente real).

### `INV-08.4` (`8.4`) — Enviar o convite por email com um botão na aplicação

- **Requisitos:**
  - Disponibilizar o botão **«Enviar convite por email»** como ação explícita sobre um convite ativo (distinta de emitir/criar o convite), usando a mensagem e ligação do `8.3`.
  - Avaliar a reutilização do transporte Brevo e da caixa de correio de testes de `src/modules/identity/mail.mjs` (mantendo separados os desafios de identidade).
  - Verificar como o código é protegido após emissão e como o servidor obtém os dados necessários sem guardar códigos em claro por conveniência.
  - Validar no servidor permissões do utilizador no espaço, validade do convite, estado não revogado/expirado e destinatário; impedir envios duplicados em duplo clique.
  - Distinguir aceitação pelo serviço de entrega comprovada; confirmar o envio na UI ou, em falha/resposta incerta, mostrar erro claro e ação adequada sem regenerar o convite.
  - Atualizar a documentação de partilha e segurança (`docs/multiutilizador/*`) afetada.
- **Verificação:** testar sucesso, indisponibilidade do serviço, repetição/duplo clique, convite revogado e falta de permissão com transporte simulado (sem credenciais reais nem envios externos).

### `INV-07` (`7`) — Oferecer um passo opcional de convite depois de criar o primeiro mês

- **Problema:** no ecrã «Ainda sem meses» (`FinanceApp.tsx`), criar o primeiro mês leva diretamente para o espaço, pelo que o utilizador pode não reparar que podia convidar alguém durante a configuração.
- **Requisitos:**
  - Apresentar um passo opcional de convite imediatamente após a confirmação da criação do primeiro mês, apenas a utilizadores com permissão para convidar no espaço.
  - Reutilizar o fluxo final de convite e as permissões do espaço, permitindo gerar e consultar/copiar (e enviar se disponível) o convite antes de continuar, ou escolher **«Saltar este passo»** e entrar logo no espaço.
  - O mês já criado deve permanecer acessível mesmo se a geração do convite falhar.
  - Evitar repetir este passo na utilização diária após existir histórico de meses e impedir criação duplicada de mês ou convite por duplo clique.
- **Verificação:** testar criação + convite, «Saltar este passo», falha na emissão do convite mantendo o mês disponível, repetição da criação, confirmação incerta, recarregamento de página, editor sem permissão de convite e abertura de espaço já com meses.

---

## 6. Prompts individuais (`OMM-001`, `OMM-002`, `T01`–`T17`)

*(Os itens marcados com `[CONCLUÍDA]` já se encontram em `origin/master` e servem apenas de arquivo histórico. Os itens ativos começam em **`T13`**.)*

---

### [CONCLUÍDA — `9172003`] `OMM-001` — Corrigir contabilização de despesas financiadas por poupanças

- **Origem:** Backlog de melhorias (`G1`)
- **Estado:** ✅ Concluída em `9172003` (02/12/2026). *(Prompt preservado abaixo como arquivo histórico.)*

````markdown
Lê primeiro `AGENTS.md`, `docs/REQUISITOS.md` e `docs/DOMINIO_FINANCEIRO.md`. Verifica o estado do repositório (`git status --short`) e garante que estás atualizado com `origin/master` (`7bdf9db`) antes de alterar ficheiros.

Implementa a tarefa **OMM-001 — Corrigir contabilização de despesas financiadas por poupanças** no projeto **O meu mês**.

Contexto real já existente no código (não reimplementes do zero):
- `plannedSource(l)` em `src/modules/finance/domain/projections.ts:29` já devolve `rid(l.reserveId)` quando `l.kind === 'expense' && l.reserveId`, pelo que `obligations(m, aid(...))` (`:31`), `accountFunding()` (`funding.ts:37`) e `knownBankAvailability()` (`funding.ts:145`) já excluem essas despesas das obrigações diretas das contas à ordem, e `reserveFunding()` (`funding.ts:24-31`) já calcula faltas em poupanças.
- Contudo, o KPI `Despesas por pagar` (`month-summary.ts:23-35`, `MonthOverview.tsx:82-84`) e os totais de despesas em `Plano e movimentos` continuam a somar despesas de poupança com despesas à ordem sem distinguir impacto na conta à ordem, e NÃO existe geração nem atualização automática do reforço de poupança em falta com aviso explícito ao criar/editar uma despesa associada a uma poupança.

Comportamento e regras obrigatórias a implementar:
1. Centraliza a regra de financiamento por poupança para criação e edição:
   - Montante coberto pelo saldo disponível da poupança = `min(despesa, max(0, saldoDisponível))`.
   - Reforço necessário = `max(0, despesa - saldoDisponível)`.
   - Impacto adicional nas contas à ordem = apenas `reforço necessário` (se saldo >= despesa, impacto = `0`).
   - Exemplo de referência: Poupança A com 30,00 € disponíveis + despesa de 50,00 € -> valor coberto 30,00 €, reforço automático de poupança de 20,00 € no mês, impacto adicional nas contas à ordem de 20,00 €, saldo previsto da poupança após reforço e pagamento = 0,00 €.
2. Quando houver insuficiência (`reforço necessário > 0`), gera ou atualiza automaticamente um item planeado de reforço de poupança (`kind: 'saving'`) no mesmo mês ligado de forma estável à despesa de origem (para não duplicar em gravações repetidas), financiado pela conta à ordem selecionada, e mostra um aviso explícito na UI antes/ao confirmar.
3. Suporta todo o ciclo de vida:
   - Editar montante, data ou poupança associada -> recalcula o reforço automático e totais do mês imediatamente.
   - Associar uma despesa originalmente à ordem a uma poupança (ou desassociar/eliminar a despesa) -> atualiza ou remove o reforço automático associado e recalcula totais/saldos previstos imediatamente.
   - Várias despesas na mesma poupança: impedir dupla utilização do mesmo saldo disponível, considerando compromissos e reforços pela ordem adequada.
   - Alterar saldo da poupança: rever reforços previstos ainda não executados sem alterar movimentos já realizados; nunca reduzir saldos reais ao registar despesa futura nem remover a despesa do histórico de consumo por ser paga por poupança.
   - Preservar consistência entre `Mês`, `Plano e movimentos`, `Contas`, `Poupanças` e previsões.

Verificação:
- Escreve testes unitários, de integração e E2E cobrindo todos os cenários: 50 € com 100 € na poupança; 50 € com 50 €; 50 € com 30 € (reforço 20 € + aviso); 50 € com 0 € (reforço 50 €); editar despesa à ordem -> poupança 100 € e -> poupança 30 €; edição repetida sem duplicar; múltiplas despesas na mesma poupança; remoção/desassociação.
- Executa `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:integration` e `pnpm run test:e2e`.
- Não faças commit nem push.

No relatório final indica a causa/lacuna encontrada, os ficheiros alterados, os comandos executados e apresenta no fim uma **lista breve de cenários de teste manual** (passos + resultado esperado) para eu testar a implementação.
````

---

### [CONCLUÍDA — `9172003`] `OMM-002` — Permitir editar (incluindo banco de origem) e eliminar objetos `Poupança` (`Reserve`)

- **Origem:** Backlog de melhorias + clarificação sobre o objeto raiz `Poupança` (`G1`)
- **Estado:** ✅ Concluída em `9172003` (02/12/2026). *(Prompt preservado abaixo como arquivo histórico.)*

````markdown
Lê primeiro `AGENTS.md`, `docs/REQUISITOS.md` e `docs/DOMINIO_FINANCEIRO.md`. Verifica o estado do repositório (`git status --short`) e garante base `origin/master` (`7bdf9db`).

Implementa a tarefa **OMM-002 — Permitir editar e eliminar objetos `Poupança` (`Reserve`)** no projeto **O meu mês**.

Problema real e lacuna no código atual (`7bdf9db`):
- Na secção `Poupanças` (`src/modules/finance/ui/FinanceWorkspace.tsx:830-872`), só existe o botão `"Criar poupança"` (`:833`); os cartões individuais (`savings-card`, `:845-872`) **não têm nenhuma ação para editar nem eliminar o objeto `Poupança`**.
- No domínio (`src/modules/finance/domain/engine.ts:352-360`), `case 'reserve'` bloqueia explicitamente a mudança de banco: `if (old && old.accountId !== r.accountId) fail('HISTORY', 'A conta de uma poupança existente não pode ser alterada.');`.
- Não existe comando `deleteReserve` em `actions.ts`, `command-schema.ts`, `engine.ts`, `state-tables.ts` ou `versions.ts`.
- Exemplo prático do problema: o utilizador cria uma poupança associada ao Banco X, percebe que se enganou no banco e precisa de alterá-la de raiz para o Banco Y, propagando essa correção a todos os movimentos/linhas associados à poupança — algo hoje impossível.

Requisitos a implementar:
1. **Ações diretas no cartão da `Poupança` (`src/modules/finance/ui/FinanceWorkspace.tsx:845-872`):**
   - Adicionar botões claros de **Editar poupança** e **Eliminar poupança** em cada cartão `savings-card` (distintos dos botões de objetivo/movimento mensal).
2. **Editar `Poupança` (`Reserve`) — nome e conta bancária de raiz (`Banco X -> Banco Y`):**
   - Permitir alterar o nome da poupança e a conta bancária principal associada (`accountId` para qualquer conta principal ativa e não restrita).
   - Remover o bloqueio rígido em `engine.ts:357` e executar a alteração de banco numa **transação atómica** (`engine.ts` + `state-tables.ts` + `repository.ts` + `versions.ts`) que propague consistentemente:
     1. A própria `Reserve` (`reserves` / `origins`);
     2. Todas as linhas relacionadas com `reserveId === r.id` nos meses (`lines`: `expense` -> novo `accountId`; `saving` ligado ao Banco X antigo -> novo Banco Y), no `Modelo Base` (`base_lines`) e nos `Pagamentos recorrentes` (`recurring`);
     3. Todos os movimentos e efeitos registados (`events` e `effects` / `deltas` envolvendo `a:bancoX` e `r:<reserveId>`, mais metadados `event.line.accountId`), migrando a perna da conta principal de `a:bancoX` para `a:bancoY` para que os saldos de Banco X, Banco Y e da poupança fiquem 100% certos em cêntimos inteiros (validando/pedindo saldo inicial de Banco Y se estiver por indicar);
     4. **Regra 4 imutável:** nunca reescrever `snapshots` iniciais históricos guardados!
   - Na UI, ao tentar mudar o banco de uma poupança que já tem linhas ou movimentos, apresentar uma prévia explícita do impacto (quantos meses/linhas/movimentos vão ser atualizados para o novo banco) antes de confirmar.
3. **Eliminar `Poupança` (`deleteReserve`):**
   - Implementar comando `deleteReserve` (`actions.ts`, `command-schema.ts`, `engine.ts`, `state-tables.ts`, `versions.ts`) com confirmação explícita em dois passos na UI.
   - Se a poupança não tiver movimentos, linhas, ocorrências nem snapshots guardados: eliminar definitivamente e limpar `initials[rid(id)]` / `origins` de forma atómica (seguindo o padrão de `deleteAccount` + `canDeleteAccount`).
   - Se já tiver movimentos, referências de despesas (`OMM-001`), linhas no plano ou snapshots guardados: proteger a integridade financeira e os snapshots (recusar eliminação destrutiva silenciosa listando exatamente as referências que impedem a remoção ou guiando a resolução explícita sem corromper saldos bancários).
   - *(Manter também clara a distinção face à remoção de apenas uma linha mensal planeada `kind: 'saving'` no plano do mês, nunca confundindo um movimento mensal com o objeto raiz `Poupança`.)*

Verificação:
- Acrescenta testes unitários, de integração e E2E Playwright cobrindo: editar nome; alterar `accountId` de Banco X para Banco Y propagando para linhas mensais, Modelo Base, recorrentes e movimentos/saldos (verificando saldos recalculados em Banco X e Banco Y e preservação de snapshots); eliminar poupança sem referências; bloqueio seguro ao tentar eliminar poupança com histórico/snapshots; e persistência após recarregar.
- Executa `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:integration` e `pnpm run test:e2e`.
- Não faças commit nem push.

No fim da tarefa, apresenta os ficheiros afetados, os resultados dos testes e uma **lista breve de cenários de teste manual** (passos + resultado esperado) para eu validar a implementação.
````

---

### [CONCLUÍDA — `583baaa`] `T01` — Proteger autenticação alojada contra DoS (`'loopback'`), isolar quota de email e adicionar HSTS/cache estático

- **Estado:** ✅ Concluída em código (`583baaa`, 02/12/2026) e aplicada no Caddy da VPS em 17/12/2026.

````markdown
Lê `AGENTS.md`, `docs/multiutilizador/SEGURANCA.md` e `docs/DEPLOYMENT.md`. Verifica o Git (`git status --short`) e garante base `origin/master` (`7bdf9db`).

Corrige a vulnerabilidade crítica de DoS e transporte em produção (T01):
1. `src/modules/identity/account.ts:165-179, 247-253` e `policy.mjs:20-24` usam um único balde global `'loopback'` (`180` pedidos / 15 min) partilhado por todos os utilizadores em `POST /api/identity`. Como `https://omeumes.pt` expõe o formulário sem Basic Auth, 180 pedidos `forgot` bloqueiam todos os utilizadores (HTTP 429).
   - Em `deploy/route-app.caddy.example`, configurar `header_up X-Client-IP {remote_host}` (substituindo qualquer valor vindo do cliente).
   - Em `account.ts` / `policy.mjs` / `src/app/api/identity/route.ts`, quando `OMEUMES_RUNTIME === 'hosted'`, aplicar o limite de rede por IP fidedigno (ignorando `X-Forwarded-For` não fidedigno) e separar endpoints não autenticados de ações de sessão autenticada.
2. Em `src/modules/identity/mail.mjs:216-224` e `policy.mjs`, particionar `dailyMail` (280/dia) reservando uma quota protegida exclusiva para emails de contas já verificadas (`reset`, `email`, `recoverEmail`, `notice`), impedindo que flood de `register` bloqueie recuperações.
3. Em `deploy/Caddyfile` e `deploy/route-app.caddy.example`, adicionar `Strict-Transport-Security "max-age=31536000; includeSubDomains"` e `Permissions-Policy` restritivo ao nível do site (cobrindo também respostas 503 de manutenção), e restringir `Cache-Control: private, no-store` para não anular cache `public, max-age=31536000, immutable` em `/_next/static/*`.

Verificação: testes unitários/integração para isolamento por IP, proteção da quota de segurança, cabeçalhos e `pnpm run quality`, `pnpm run typecheck`, `pnpm test`, `pnpm run test:integration`, `python tests/deployment/test_deployment_routes.py`. Não faças commit nem push. No fim, exibe uma **lista breve de cenários de teste manual** para validação.
````

---

### [CONCLUÍDA — `583baaa`] `T02` — Corrigir crash FK de `reconcile()`, contenção SQLite (`guardRegistry` + Argon2id), `retire()` e `POST /api/export`

- **Estado:** ✅ Concluída em `583baaa` (02/12/2026).

````markdown
Lê `AGENTS.md`, `docs/multiutilizador/PRIVACIDADE.md`, `docs/multiutilizador/SEGURANCA.md` e `docs/DEPLOYMENT.md`. Garante base `origin/master` (`7bdf9db`).

Resolve as falhas críticas e altas de persistência, recuperação e contenção SQLite (T02):
1. **`reconcile()` crash FK (`src/server/recovery-registry.mjs:59-69, 280-299`, `src/modules/privacy/schema.mjs:30-31`):** se um utilizador registado após um backup abrir um pedido `privacy_cases`, restaurar esse backup falha com `SQLITE_CONSTRAINT_FOREIGNKEY`. Garante reconciliação FK-safe (ex.: materializando registo mínimo `users` com `lifecycle='Deleted'` para IDs de `subject`/`handler` em falta no backup) e adiciona teste em `tests/integration/recovery.test.ts`.
2. **Contenção SQLite em `guardRegistry()` (`recovery-registry.mjs:45-71, 141-186`) e `privacy/schema.mjs`:** `db.close()` abre `BEGIN IMMEDIATE` em todas as leituras `GET`/healthcheck e re-serializa/re-encripta todas as tabelas e recibos em cada escrita. Só executar escrita/sincronização em `db.close()` quando `recovery_fence` disparou na ligação ou há `handoff`, evitar re-serialização O(N) de todos os recibos/casos inalterados e manter fsync seguro.
3. **Argon2id fora de `BEGIN IMMEDIATE` (`src/modules/identity/account.ts:254-319`) & busy timeout:** usar Argon2id assíncrono (`hash`/`verify`) fora do lock exclusivo, revalidando estado dentro do `BEGIN IMMEDIATE` antes de persistir; usar timeout `5000ms` uniforme em `src/app/api/identity/route.ts:57` e `src/modules/identity/mail.mjs:172`.
4. **Falso `503` pós-commit (`src/server/http.ts:192-196`, `identity/route.ts:62-84`):** isolar erro de checkpoint em `db.close()` após `COMMIT` já concluído para nunca devolver `503`, perder `Set-Cookie` nem mascarar `DomainError`/`DuplicateError`.
5. **Timestamp atómico em `retire()` (`src/modules/finance/infrastructure/state-tables.ts:173-175`):** substituir duas chamadas a `strftime(...,'now')` por um único timestamp em `ModifiedAt=?` e `DeletedAt=?`.
6. **Quotas e exportação sem lock (`src/modules/privacy/rights.ts:74-90`, `space-export.ts:13-39`, `http.ts:78`):** limitar casos abertos/mensagens/espaços por utilizador e ler o snapshot multi-mês de `POST /api/export` numa transação de leitura após consumir o token único.

Verificação: `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:integration`. Não faças commit nem push. No fim, apresenta uma **lista breve de cenários de teste manual**.
````

---

### [CONCLUÍDA — `9172003`] `T03` — Invariantes do domínio financeiro, dinheiro negativo, `canonical()` e concorrência otimista

- **Estado:** ✅ Concluída em `9172003` (02/12/2026).

````markdown
Lê `AGENTS.md`, `docs/REQUISITOS.md` e `docs/DOMINIO_FINANCEIRO.md`. Garante base `origin/master` (`7bdf9db`).

Corrige os defeitos restantes do domínio financeiro e camada de persistência/contratos (T03):
1. `src/modules/finance/domain/engine.ts:81-85, 129-197`: impedir que `execute` em linha `kind: 'saving'` debite outro banco diretamente para a poupança sem transferência intermédia (violação da Regra 5) nem verificação de conta arquivada / saldo inicial conhecido.
2. `src/modules/finance/domain/funding.ts:57-82`: em `accountFunding()`, corrigir a deteção de reembolso entre bancos quando há delta negativo em poupança (`r:...`) antes de `a:...`, e usar `-event.deltas[from]` (líquido de reduções de total) em vez de `event.amount`.
3. `src/modules/finance/domain/funding.ts:35-48, 137-138` e `projections.ts:92-100`: excluir contas arquivadas sem obrigações (`required === 0`) e alinhar `summary()` com `monthSummary()` para saldo inicial `null` de contas arquivadas não colapsar `total`, `uncovered` nem `summary().incomplete`.
4. `src/modules/finance/domain/projections.ts:98`: adicionar `&& pending(m, l) !== 0` a `summary().unassigned`.
5. `src/modules/finance/domain/money.ts:3-23`: corrigir `inputMoney(-150)` (`"-2,-50"` -> `"-1,50"`) usando `Math.abs` e validar inteiro; corrigir `normalizeMoneyInput("1.000")` para aceitar milhares sem vírgula; alinhar política de descoberto/negativos se aplicável.
6. `src/modules/finance/domain/actions.ts:23-27`: substituir `localeCompare` em `canonical()` por ordenação determinística por code-unit (`<`/`>`), verificando compatibilidade de recibos/HMACs existentes.
7. `src/modules/finance/domain/engine.ts:260, 352-381`: fazer trim de nomes e bloquear duplicados com espaços em contas/categorias; permitir editar nome de poupança ligada a conta arquivada mantendo o mesmo `accountId` (além da migração explícita de `OMM-002`); não descartar `description` em execução imediata de despesa não variável.
8. `src/modules/finance/infrastructure/versions.ts:32-58`, `repository.ts:38-43, 97-113`, `contracts/command-schema.ts:15-25`, `duplicates.ts:64-67`, `engine.ts:148, 168, 292-294`, `spaces/access.ts:21-27`, `space-export.ts:30` e `http.ts`: completar dependências otimistas (`save`, `associateSaving`, `initials`), incluir `expenseModeRevision` na deteção de colisão e no schema, adicionar `groupId` em `recordSuggestedTransfers`, validar `knownBalance` antes do retorno antecipado em ajuste 0, e propagar o relógio `now` de forma consistente.

Verificação: novos testes unitários/integração para cada caso + `pnpm run quality`, `pnpm run typecheck`, `pnpm test`, `pnpm run test:integration`. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### [CONCLUÍDA — `5b8ff5b`] `T04` — Bugs críticos de estado frontend, erros silenciosos, `SpaceChoice` e pureza React 19

- **Estado:** ✅ Concluída em `5b8ff5b` (03/12/2026).

````markdown
Lê `AGENTS.md` e `docs/REQUISITOS.md`. Garante base `origin/master` (`7bdf9db`).

Corrige os bugs de integridade de estado e perda de feedback no frontend (T04):
1. **`SpaceChoice` (`src/modules/identity/ui/PrivacyPanel.tsx:377-425`):** quando `proposeTransfer` é submetido e a opção desaparece do `<select>`, `choice` continua `'proposeTransfer'` enquanto o `<select>` cai silenciosamente para `'deleteSpace'`. Clampa sempre `action` às opções válidas atuais.
2. **Erros engolidos nos modais (`src/modules/finance/ui/FinanceWorkspace.tsx:630-636, 945-1088` e `InitialBalances.tsx:29`):** `fieldCode` só pode suprimir `#form-error` se existir de facto um campo montado no modal ativo a apresentar `fieldError` para esse código; adiciona `fieldError('NOTE')` + `aria-invalid` em `correct` (`:947`), e garante visibilidade em `save`, `goal`, `link`, `deleteAccount`, `initial` e `recurring`.
3. **Lock `checkInbox` / `busy` (`src/modules/finance/client/usePersistentStore.ts:24, 108-133, 265`):** separa `inboxReady` de `busy` para leituras ou falhas em `/api/requests` não deixarem a UI bloqueada em `"A confirmar gravação local…"`, adiciona recuperação/retry claro e sincroniza mudanças de `readOnly`.
4. **Recuperação incerta e `FinanceApp` (`usePersistentStore.ts:171, 220-256`, `requests.ts:30`, `FinanceWorkspace.tsx:525`, `FinanceApp.tsx:29-30, 68, 76-114`):** usa `action.period` no ticket de criação de mês; retorna `resultId` em `inbox()`/`retry()` para não perder recibos; em `FinanceApp`, mostra `"Verificar confirmação"` sempre que `store.uncertain` for verdadeiro (mesmo se `pendingPeriod === ''`), evita duplo `role="alert"` simultâneo e usa `<main id="main">` no estado de carregamento/erro.
5. **Robustez geral:** substitui `response.json()` incondicional por helper `readJsonSafe(response)` em todos os módulos cliente; adiciona guarda `busy || uncertain` em `safe()` (`FinanceWorkspace.tsx:520`); aplica clamp 32-bit em `setTimeout` (`IdentityApp.tsx:140-147`); não fecha `AccountFunding` quando `retry()` devolve `false`; corrige `Dialog.tsx:20-34, 67` (flicker de `useLayoutEffect`, fallback de foco, `useId()` no título); corrige pureza React 19 (leituras de refs/`Date.now()` durante render em `Application.tsx:18`, `IdentityApp.tsx:299`, `PrivacyPanel.tsx:379`, `InviteText.tsx:11`); corrige `'undefined'` em `SharingPanel.tsx:308-309` e deps de `useEffect` em `MovementHistory.tsx:112`.

Verificação: testes unitários/E2E relevantes + `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:e2e`. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### [CONCLUÍDA — `5b8ff5b`] `T05` — Hardening de `Select.tsx` (`Choice`), `MonthField` e `DateField`

- **Estado:** ✅ Concluída em `5b8ff5b` (03/12/2026).

````markdown
Lê `AGENTS.md`, `docs/REQUISITOS.md` e `prompts/FASE_6_CORRECOES_REVISAO_UI_UX_FRONTEND.md`. Garante base `origin/master` (`7bdf9db`).

Aperfeiçoa a fiabilidade, acessibilidade e consistência dos seletores pesquisáveis e calendários (T05):
1. **`Select.tsx` (`Choice`) e `MovementFilters.tsx`:**
   - Enquanto `filter !== null`, impedir que o ID anterior continue ativo em pré-visualizações (`FinanceWorkspace.tsx:674-717`) ou caso o formulário seja submetido sem blur prévio (ex.: leitor de ecrã / `requestSubmit()`).
   - Preservar `Escape` restaurando a seleção anterior sem efeitos destrutivos (como limpar a poupança associada).
   - Ao sair com `Tab` tendo escrito o nome exato único de uma opção, confirmar ou validar sem apagar silenciosamente; em texto inválido, preservar o texto errado para facilitar correção sem limpar para vazio.
   - Adicionar `onMouseDown={(e) => e.preventDefault()}` à `<ul className="choice-options">` para cliques na barra de scroll / `"Sem resultados"` não dispararem `onBlur`.
   - Em `MovementFilters.tsx:17-18, 71-72`, não reverter silenciosamente para `"Todos"` em blur com texto parcial.
   - Remover `aria-describedby="form-error"` hardcoded de `Select.tsx:121`.
2. **`MonthField.tsx` (`d0de772`):**
   - Corrigir o defeito visual observado ao navegar para outro ano (ex.: `2027`), onde o mês selecionado fica com texto escuro de baixo contraste sobre fundo verde escuro.
   - Portar focus trap (`keepFocus`), `stopPropagation()`, guarda de arrasto `backdropPress` e tratamento seguro para `value` vazio/inválido (`monthLabel("")` / `-13`).
   - Impedir que `"Ano anterior"`/`"Ano seguinte"` (e `"Mês anterior"`/`"Mês seguinte"` em `DateField.tsx:62-67`) roubem o foco do botão para a grelha a cada clique.
   - Melhorar ajuste em `320px` e zoom `200%` (padding/largura dos meses sem cortar).
3. **Unificação:** usar `MonthField` também no modal `"Criar ou abrir mês"` (`FinanceWorkspace.tsx:956`) e adicionar atalhos **`Hoje`** em `DateField.tsx` e **`Mês atual`** em `MonthField.tsx`.

Verificação: `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm run test:e2e` (incluindo `selectors.spec.ts`, `date-picker.spec.ts`, `mu2-spaces.spec.ts`, `phase-6-review.spec.ts`) e inspeção ao vivo no browser. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### [CONCLUÍDA — `5b8ff5b`] `T06` — Desbloquear consultas de `reader` e adicionar confirmação antes de eliminar/anular

- **Estado:** ✅ Concluída em `5b8ff5b` (03/12/2026).

````markdown
Lê `AGENTS.md` e `docs/REQUISITOS.md`. Garante base `origin/master` (`7bdf9db`).

Corrige fluxos bloqueados para leitores e ações destrutivas de 1 clique (T06):
1. Em `src/modules/finance/ui/AccountFunding.tsx:34` (`FinanceWorkspace.tsx:811`) e `src/modules/finance/ui/RecurringPayments.tsx:41` (`FinanceWorkspace.tsx:903`), separa `readOnly` de `disabled` (`busy || uncertain || conflict`) para que um utilizador `Leitor` possa abrir `"Quanto transferir para cada conta"` (apenas consulta, mantendo desativadas as ações de preparar/registar transferência) e clicar em `"Ver no plano"` nos lembretes.
2. Adiciona confirmação em dois passos em linha (reutilizando o padrão `.share-confirm` de `SharingPanel.tsx:189-207`, sem modais aninhados) antes de:
   - `"Remover do plano atual"` / `"Remover do Modelo Base"` em `FinanceWorkspace.tsx:1004`;
   - `"Anular"` em `src/modules/finance/ui/MovementHistory.tsx:286-299`.

Verificação: testes E2E dedicados para `reader` em `AccountFunding`/`RecurringPayments` e confirmação de remoção/anulação + `pnpm run quality`, `pnpm run typecheck`, `pnpm run test:e2e`. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### [CONCLUÍDA — `df692f2`] `T07` — Resiliência de polling Brevo, `idempotencyKey` em rotação de tokens e logging estruturado

- **Estado:** ✅ Concluída em `df692f2` (03/12/2026).

````markdown
Lê `AGENTS.md` e `docs/DEPLOYMENT.md`. Garante base `origin/master` (`7bdf9db`).

Corrige a fiabilidade de entrega de email e observabilidade em produção (T07):
1. Em `src/modules/identity/mail.mjs:184-215`, protege a consulta `fetch` e `.json()` das estatísticas da Brevo com `try/catch`, evitando que um erro transitório bloqueie `background-jobs.mjs`, impeça `rotateBackups()` e faça `/ready` devolver 503 após 60s.
2. Em `src/modules/identity/mail.mjs:106, 114-115, 230-269`, inclui o digest/versão do token atual no `idempotencyKey` enviado à Brevo para que um token regenerado após expiração seja realmente entregue em vez de ser ignorado como `duplicate_parameter`.
3. Em `src/server/http.ts:197-212`, `src/app/api/identity/route.ts:85-92`, `src/server/background-jobs.mjs:21-22`, `mail.mjs` e `scripts/hosted.mjs:58-104`, acrescenta logging de erro estruturado estritamente livre de PII/segredos (sem emails, tokens, passwords, cookies ou montantes; apenas rota/componente, código de erro, status HTTP e código de saída).

Verificação: testes unitários simulando falha no polling Brevo, rotação de token e verificação de logs sem PII + `pnpm run quality`, `pnpm run typecheck`, `pnpm test`, `pnpm run test:integration`. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### [CONCLUÍDA — `df692f2`] `T08` — Hardening de deploy/rollback, retenção de backups, `.dockerignore` e recuperação

- **Estado:** ✅ Concluída em código (`df692f2`, 03/12/2026) e aplicada nos scripts da VPS em 17/12/2026.

````markdown
Lê `AGENTS.md`, `docs/DEPLOYMENT.md` e `docs/multiutilizador/PRIVACIDADE.md`. Garante base `origin/master` (`7bdf9db`).

Corrige falhas operacionais nos scripts de deploy, backup e empacotamento Docker (T08):
1. `deploy/omeumes-deploy.sh:52-88`: em `rollback()`, restaura `write_release "$previous"` **antes** de sondar `PRAGMA user_version` (para não executar a imagem candidata partida) e define `switched=1` antes de `compose stop app` para nunca deixar a produção presa em 503 Maintenance. Cobre ambos os cenários em `tests/deployment/test_deployment_routes.py`.
2. `deploy/omeumes-deploy.sh` & `deploy/omeumes-backup.sh:14-48`: adiciona verificação de espaço em disco, retenção máxima de 30 dias (RGPD P04) para `predeploy-*.tar.gz` (encriptando com `age` se `backup-recipients.txt` existir) e limpeza de imagens Docker antigas mantendo ativa + anterior; protege `resume()` em `omeumes-backup.sh` (`|| true`), limpa `.partial` e reduz tempo em manutenção copiando primeiro o estado e empacotando offline.
3. `.dockerignore:11-17`: corrige `!scripts/` + `scripts/**` e adiciona `!scripts/hosted-http.mjs` à lista restrita (impedindo fuga de scripts locais/Windows para a imagem), validando em `tests/deployment/image-smoke.mjs`.
4. `deploy/app.env.example` & `scripts/hosted-recover.mjs:23-29`: documenta `# OMEUMES_RIGHTS_CONTACT=` e garante que `reconcile()` corre sobre o esquema nativo do backup antes de qualquer migração incompatível.

Verificação: `python tests/deployment/test_deployment_routes.py`, `python tests/deployment/test_image_identity.py`, `pnpm run quality`, `pnpm test`, `pnpm run test:integration` e verificação sintática dos `.sh`. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### [CONCLUÍDA — `df692f2`] `T09` — Squatting de registos não verificados, CSP global, `/privacidade` Host check e higiene

- **Estado:** ✅ Concluída em `df692f2` (03/12/2026). *(Nota: o ramo remoto `origin/codex/primeiro-mes-calendario` foi removido em 17/12/2026.)*

````markdown
Lê `AGENTS.md` e `docs/multiutilizador/SEGURANCA.md`. Garante base `origin/master` (`7bdf9db`).

Resolve lacunas médias de segurança de conta e cabeçalhos (T09):
1. `src/modules/identity/account.ts:281-354` & `policy.mjs:35`: evita bloqueio de 30 dias sobre emails não verificados (`verified=0`) encurtando a retenção ou permitindo que um novo `register` após expiração do desafio substitua atomicamente o utilizador `verified=0` sem vazar enumeração de contas verificadas.
2. `src/proxy.ts:3-14` & `src/app/privacidade/page.tsx:1-41`: aplica CSP restritivo também a `/api/*` e respostas não encontradas, e chama `applicationAccess(await headers())` em `/privacidade` (paridade com `/`).
3. Alinha exigência de reautenticação/MFA entre `cancelProposal` (`account.ts:463-480`) e `cancelTransfer` (`spaces/sharing.ts:227-265`).
4. Verifica estado das refs/workflows obsoletos no GitHub apenas para informar o utilizador (não apagar nem alterar refs remotas sem autorização explícita).

Verificação: `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:integration`. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### [CONCLUÍDA — `93c980b`] `T10` — Unificar cabeçalho/sidebar, organizar navegação (8 itens) e corrigir `Definições`

- **Estado:** ✅ Concluída em `93c980b` (04/12/2026).

````markdown
Lê `AGENTS.md`, `docs/UX.md` e `docs/REQUISITOS.md`. Garante base `origin/master` (`7bdf9db`).

Corrige a estrutura visual do shell, menu de 8 ecrãs e layout de `Definições` (T10):
1. Unifica `.space-bar` e `.topbar` (`SpacesHome.tsx:180-224`, `spaces.css:1,8`, `FinanceWorkspace.tsx:750-755`, `globals.css:6,11`) para eliminar o cabeçalho duplo (129px desktop / 139px móvel), o logótipo duplicado `"O meu mês"`, o vazio de 60px acima da `.sidebar` fixa ao fazer scroll e a sobreposição com `.space-access-notice`. Adiciona `overflow-y: auto` à `.sidebar` e ajusta `scroll-margin-top` em móvel.
2. Em `WorkspaceNavigation.tsx` / `pt-PT.ts:11-20` / `Icon.tsx`: agrupa os 8 itens em `Este mês` (`Mês`, `Plano e movimentos`, `Contas`, `Poupanças`) e `Configuração` (`Pagamentos recorrentes`, `Modelo Base`, `Categorias`, `Definições`), cria ícone distinto para `Plano e movimentos` (não repetir o de `Modelo Base`), e mostra o badge de lembretes apenas quando `> 0` tanto em desktop como no menu móvel (sem mostrar `0`).
3. Em `FinanceWorkspace.tsx:915` (`Definições`), remove a `.settings-grid` de 2 colunas órfã (que deixa `Catálogo de contas` a meia largura após a separação de `Categorias`), alinha a largura de `Categorias` (`720px` vs rodapé) e atualiza o texto de `SpacesHome.tsx:279`.

Verificação: `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm run test:e2e` + inspeção visual real em `1366×768` e `390×844` (com scroll). Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### [CONCLUÍDA — `93c980b`] `T11` — Corrigir scroll/CTA de modais móveis, contraste, micro-tipografia, alvos `>=44px` e WCAG 2.1 AA

- **Estado:** ✅ Concluída em `93c980b` (04/12/2026).

````markdown
Lê `AGENTS.md`, `docs/REQUISITOS.md` e `prompts/FASE_6_CORRECOES_REVISAO_UI_UX_FRONTEND.md`. Garante base `origin/master` (`7bdf9db`).

Executa uma passagem completa de correção WCAG 2.1 AA e ergonomia móvel (T11):
1. **Modais em móvel (`globals.css:6,74-80,125-128,394-400,420`, `FinanceWorkspace.tsx:918,943`):** impede scroll duplo bloqueando o scroll da página atrás de `dialog[open]` (`html:has(dialog[open])`), move `.form-fields` `disabled` para dentro de `.dialog-body` sem envolver `.dialog-footer` (impedindo CTA cortado em WebKit/móvel) e coloca avisos do diálogo dentro da zona rolável com folga inferior.
2. **Contraste & Tipografia (`globals.css`):** escurece texto de `.callout` sobre `#ecf1e8` (`4.36:1` atual -> `>= 6:1`) e sobe toda a micro-tipografia de `7px–10px` para `>= 11px–12px` (`rem`).
3. **Alvos de toque `>= 44×44px` em móvel:** aplica a `Definições` (`Editar`, `Desativar`, `Adicionar`, `Gerar código`), `Categorias` (`Editar`, `Reativar`, `+ Adicionar categoria`), `SharingPanel`, `Contas`, `Poupanças`, `Plano e movimentos`, `DateField` e `IdentityApp`.
4. **Semântica ARIA & Teclado:** adiciona `name` comum aos radios de `SpacesHome.tsx:270-274`; inclui contagem no nome acessível de `WorkspaceNavigation.tsx:17,24`; adiciona skip link + `<main id="main">` em `IdentityApp.tsx` e `/privacidade` e `<main>` no loading de `FinanceApp.tsx`; distingue os dois `<nav>` / `<aside>`; corrige saltos de headings (`MonthFunding`, `EmptySearch`, `MovementList`, `DateField`, `MonthField`); corrige `role="alert"` em `PrivacyPanel`/`ExportSpace`/diálogo incerto; substitui `<span aria-label>` em `MovementFilters.tsx:59` por `.sr-only`; adiciona `role="list"` e `aria-label` com nome do item em `renderCatalog` e `SharingPanel`; adiciona `type="button"` nos botões não-submit e restringe cores ilegíveis no picker de conta.

Verificação: `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm run test:e2e` e inspeção ao vivo em `1366×768` e `390×844` (medindo alvos e `scrollWidth <= innerWidth`). Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### [CONCLUÍDA — `93c980b`] `T12` — Limpeza da arquitetura CSS, remoção de Tailwind v4 não usado e `<select>` uniformes

- **Estado:** ✅ Concluída em `93c980b` (04/12/2026).

````markdown
Lê `AGENTS.md` e `docs/UX.md`. Garante base `origin/master` (`7bdf9db`).

Limpa e unifica o sistema de estilos CSS entre módulos (T12):
1. Remove `@import "tailwindcss";` (`src/app/globals.css:1`), `tailwindcss` e `@tailwindcss/postcss` (`package.json`, `postcss.config.mjs`), substituindo por um reset explícito simples para evitar efeitos secundários do Preflight (como `<select>` sem borda).
2. Aplica estilo `.select` + seta (`./select-arrow.svg`) uniforme a todos os `<select>` de `SharingPanel.tsx` (`:172, 244, 362`), `SpacesHome.tsx` (`:188`), `IdentityForm.tsx` (`:185`) e `PrivacyPanel.tsx` (`:198, 224, 400, 417`).
3. Substitui seletores bare globais (`dl`, `dt`, `dd`, `nav`, `h1::first-letter`, `details`, `summary`) em `globals.css:6,10,227-230` por classes explícitas — corrigindo o espaçamento de ~500px em `Perfil e preferências` (`IdentityApp.tsx:346`) e a capitalização forçada de nomes.
4. Formata/organiza as linhas minificadas `:6` (14.8 KB) e `:10` (3.7 KB) de `globals.css`, remove as 16+ famílias de regras CSS mortas, e verifica se `LocalFiles.tsx` / `command-messages.pt-PT.ts` (e CSS `.local-files*`) podem ser removidos com segurança por não terem referências.

Verificação: `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm run test:e2e` + inspeção visual em `Finance`, `Spaces`, `Sharing`, `Identity` e `/privacidade`. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### `T13` — Estado calmo em `MonthFunding`, detalhe de `Saldo previsto` e `.toast` flutuante

- **Estado:** ⏳ Pendente (`G6`).
- **Orquestração e modelo recomendados:** orquestrador principal.

````markdown
Lê `AGENTS.md`, `docs/REQUISITOS.md` e `docs/UX.md`. Garante que `master` está alinhado com `origin/master` atual (após `git fetch`/`git pull`).

Melhora a leitura diária e visibilidade de confirmações no painel mensal (T13):
1. Em `MonthFunding.tsx:43-130` e `globals.css:177-187`, quando não houver faltas, reembolsos, valores por indicar nem avisos em poupanças, renderiza uma faixa calma verde de uma linha; mostra o painel terracota e apenas as subsecções relevantes quando existir ação real a tomar.
2. Em `MonthOverview.tsx:69-108` e `globals.css:282-287`, adiciona `"Ver detalhe"` ao KPI **`Saldo previsto`** (listando `Atual − Compromissos = Previsto` por conta ativa e nota quando existirem despesas pagas por poupança), dá largura mínima legível e alinhamento à direita ao último popover `.metric-detail`, e roda o chevron quando aberto (respeitando `tests/e2e/month-plan-accounts.spec.ts`).
3. Em `FinanceWorkspace.tsx:762` e `globals.css`, torna `.toast` flutuante e visível no fundo do ecrã para confirmações em listas longas após scroll nunca ficarem fora de vista.

Verificação: `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm run test:e2e` + inspeção ao vivo em `1366×768` e `390×844`. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### `T14` — Sinais de `Excesso`, botões de pagamento, poupanças `"Por confirmar"` e histórico limpo

- **Estado:** ⏳ Pendente (`G6`).
- **Orquestração e modelo recomendados:** orquestrador principal.

````markdown
Lê `AGENTS.md`, `docs/REQUISITOS.md` e `docs/UX.md`. Garante que `master` está alinhado com `origin/master` atual (após `git fetch`/`git pull`).

Melhora os fluxos diários em `Plano e movimentos`, `Poupanças` e `Histórico` (T14):
1. Em `FinanceWorkspace.tsx:620` e `globals.css:458`, adiciona `.status.excess` (vermelho com texto explícito `"Excesso de ..."`, nunca verde `"Concluída"` enganador) e `.status.missing` (âmbar).
2. Em `FinanceWorkspace.tsx:618, 602` e `globals.css:348, 464-467`, encurta os botões rápidos para `Pagar` / `Pagar da poupança` (mantendo a origem completa em `aria-label`/`title`) evitando quebra em 4 linhas, e mantém o rótulo `"Detalhe"` visível também em desktop.
3. Em `Poupanças` (`FinanceWorkspace.tsx:850-854`), substitui `0,00 €` em reservas sem saldo inicial confirmado por **`Por confirmar`** (com botão de 1 clique para confirmar o saldo do mês anterior quando existir) ou **`Por indicar`** quando não houver histórico; em `BudgetRemainders.tsx`, não assumir o nome fixo `"Fundo de Emergência"` se não existir essa poupança.
4. Em `MovementHistory.tsx:250-273`, elimina a duplicação da linha conta+montante em movimentos de uma única origem, mantendo o valor alinhado à direita e mostrando o detalhe de origens quando há múltiplas origens ou vista de despesa.

Verificação: `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm run test:e2e` + inspeção ao vivo em `1366×768` e `390×844`. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### `T15` — Ordem do Perfil, CTA pós-convite, guia em espaço vazio e clareza móvel

- **Estado:** ⏳ Pendente (`G6`).
- **Orquestração e modelo recomendados:** orquestrador principal.

````markdown
Lê `AGENTS.md`, `docs/REQUISITOS.md` e `docs/UX.md`. Garante que `master` está alinhado com `origin/master` atual (após `git fetch`/`git pull`).

Melhora a entrada de novos espaços, convites partilhados e perfil de utilizador (T15):
1. Em `IdentityApp.tsx:323-451`, reordena os cartões por utilidade e segurança (`Perfil` com nomes legíveis para país/idioma → `Aceitar convite` → `Segurança da conta` → `Sessões ativas` → `Privacidade e direitos` → `Espaços e encerramento` no fim) e uniformiza botões sem borda vs botões secundários.
2. Em `AcceptInvite.tsx:32` e `Application.tsx`, atualiza a lista de espaços após aceitar um convite e mostra botão direto **`Abrir espaço`**.
3. Em `MonthOverview.tsx`, quando `s.accounts.length === 0 && m.lines.length === 0`, exibe cartão orientador `"Primeiros passos neste espaço"` com atalhos diretos para Contas, Categorias/Modelo Base e Plano; em `SpacesHome.tsx:268-281`, explica ambas as opções radio (`Começar rapidamente` e `Configurar agora`); em móvel, mostra pílula discreta `Partilhado` e `Só leitura` quando aplicável.

Verificação: `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm run test:e2e` + inspeção no browser. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### `T16` — Uniformidade PT-PT (`tu` vs `você`), copy alojado e fuso `Europe/Lisbon`

- **Estado:** ⏳ Pendente (`G6`).
- **Orquestração e modelo recomendados:** orquestrador principal *(ou delegação em paralelo · `gpt-6.2-sol` · `-Effort medium`)*.

````markdown
Lê `AGENTS.md` e `docs/REQUISITOS.md`. Garante que `master` está alinhado com `origin/master` atual (após `git fetch`/`git pull`).

Uniformiza o português de Portugal, o contexto multiutilizador/alojado e o fuso horário (T16):
1. Uniformiza o tratamento gramatical em toda a aplicação (adotar **"tu"** de ponta a ponta — já dominante em Identidade/Espaços/Partilha/Privacidade/onboarding — ou confirmar com o utilizador se prefere "você"), eliminando a mistura atual dentro de `usePersistentStore.ts:164-168` e entre `SharingPanel` e `FinanceWorkspace`.
2. Substitui textos obsoletos `"REGISTO LOCAL DO MÊS"`, `"Gravação local confirmada"`, `"A confirmar gravação local…"` e `"guardado localmente"` (`Dialog.tsx:10`, `FinanceWorkspace.tsx`, `AccountFunding.tsx`, `layout.tsx:4`) por redação rigorosa adequada tanto ao modo local como a espaços partilhados.
3. Formata `store.pendingPeriod` com `monthLabel()` em `FinanceWorkspace.tsx:760`.
4. Condiciona rótulos de `"desenvolvimento"` (`IdentityApp.tsx:271`, `IdentityForm.tsx:201,210`, `privacidade/page.tsx:11`) a metadados reais de ambiente/documentos de ensaio.
5. Centraliza todos os formatadores de data/hora (`IdentityApp.tsx:436`, `PrivacyPanel.tsx:21,431`, `SpacesHome.tsx:216`, `money.ts:24-30`) com `timeZone: 'Europe/Lisbon'` (ou UTC explícito para datas civis).

Verificação: `pnpm run quality`, `pnpm run typecheck`, `pnpm run test:e2e`. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual**.
````

---

### `T17` — (Opcional) Decompor `FinanceWorkspace.tsx`

- **Estado:** ⏳ Pendente (opcional, apenas após estabilizar `MSI-01`, `G6` e `INV-07/08`).
- **Orquestração e modelo recomendados:** orquestrador principal + delegação estrutural isolada (`gpt-6.2-sol` · `-Effort high`) + `-Mode review` (`-Effort medium`).

````markdown
Lê `AGENTS.md` e `scripts/check-boundaries.mjs`. Garante que `master` está alinhado com `origin/master` atual (após `git fetch`/`git pull`).

Refatoriza `src/modules/finance/ui/FinanceWorkspace.tsx` (1.079 linhas) sem alterar comportamento visual, contratos nem acessibilidade (T17):
- Extrai subcomponentes e hooks coesos (ex.: separação por vista de ecrã, painel de catálogos, formulários de modais e gestão de estado/recibos de comandos) mantendo 100% das fronteiras verificadas por `scripts/check-boundaries.mjs`.

Verificação: `pnpm run quality`, `pnpm run typecheck`, `pnpm run build`, `pnpm test`, `pnpm run test:integration` e `pnpm run test:e2e`. Não faças commit nem push. No fim, inclui uma **lista breve de cenários de teste manual** para regressão rápida.
````
