import { describe, expect, it } from 'vitest';
import { parseAction } from '../../src/modules/finance/contracts/command-schema';
import { canonical, legacyCanonical } from '../../src/modules/finance/domain/actions';
import {
  autoSavingLineId,
  balance,
  canDeleteReserve,
  newMonth,
  pending,
  previewExpenseReserveFinancing,
  realized,
  reserveExpenseFinancing,
  reserveReferences,
  summary,
  transact,
  type Action,
} from '../../src/modules/finance/domain/engine';
import { accountFunding } from '../../src/modules/finance/domain/funding';
import { aid, rid, type State } from '../../src/modules/finance/domain/model';
import { inputMoney, normalizeMoneyInput, parseMoney } from '../../src/modules/finance/domain/money';
import { monthSummary } from '../../src/modules/finance/domain/month-summary';
import { examples } from '../fixtures';

const P = '2026-11';
let seq = 0;
const nextKey = (prefix = 'g1') => `${prefix}-${++seq}`;

function baseState(): State {
  const s: State = {
    selected: P,
    requests: {},
    accounts: [
      { id: 'bx', name: 'Banco X', color: '#7a9c8c', restricted: false },
      { id: 'by', name: 'Banco Y', color: '#9eabc3', restricted: false },
      { id: 'bz', name: 'Banco Z', color: '#6eaaa6', restricted: false },
    ],
    categories: [{ id: 'cat-1', name: 'Geral' }],
    reserves: [{ id: 'res-a', name: 'Poupança A', accountId: 'bx' }],
    base: [],
    recurring: [],
    months: {},
  };
  s.months[P] = newMonth(s, P);
  s.months[P].initials = { 'a:bx': 100000, 'a:by': 50000, 'a:bz': 20000, 'r:res-a': 3000 };
  return s;
}

describe('T03 — Invariantes de domínio e dinheiro', () => {
  it('execute em saving rejeita cross-bank direto e banco arquivado', () => {
    let s = baseState();
    s = transact(
      s,
      {
        type: 'line',
        line: { id: 'goal-1', name: 'Objetivo', kind: 'saving', plan: 5000, accountId: 'by', categoryId: '', reserveId: 'res-a' },
      },
      nextKey(),
    );
    expect(() =>
      transact(
        s,
        { type: 'execute', lineId: 'goal-1', source: aid('by'), amount: 5000, date: `${P}-02`, complete: true },
        nextKey(),
      ),
    ).toThrow('transferência intermédia');

    s = transact(
      s,
      {
        type: 'line',
        line: { id: 'goal-2', name: 'Objetivo X', kind: 'saving', plan: 5000, accountId: 'bx', categoryId: '', reserveId: 'res-a' },
      },
      nextKey(),
    );
    s = transact(s, { type: 'account', account: { ...s.accounts[0], archived: true } }, nextKey());
    expect(() =>
      transact(
        s,
        { type: 'execute', lineId: 'goal-2', source: aid('bx'), amount: 5000, date: `${P}-02`, complete: true },
        nextKey(),
      ),
    ).toThrow('arquivado');
  });

  it('accountFunding deteta reembolsos mesmo com delta negativo de poupança antes da conta e usa -event.deltas[from]', () => {
    const s = baseState();
    const m = s.months[P];
    m.lines.push({
      id: 'exp-x',
      name: 'Despesa de X',
      kind: 'expense',
      plan: 10000,
      accountId: 'bx',
      categoryId: '',
    });
    m.events.push({
      id: 'ev-split',
      lineId: 'exp-x',
      type: 'execution',
      amount: 10000,
      date: `${P}-03`,
      note: 'Pagamento misto',
      deltas: { 'r:res-a': -3000, 'a:by': -7000 },
      line: m.lines[0],
    });
    const report = accountFunding(s, m);
    expect(report.reimbursements).toHaveLength(1);
    expect(report.reimbursements[0]).toMatchObject({
      source: { id: 'bx' },
      destination: { id: 'by' },
      amount: 7000,
      suggested: 7000,
    });
  });

  it('contas arquivadas sem obrigações e saldo null não colapsam accountFunding nem summary; unassigned exige pendente != 0', () => {
    let s = baseState();
    s.months[P].initials['a:bz'] = null;
    s = transact(s, { type: 'account', account: { ...s.accounts[2], archived: true } }, nextKey());
    s = transact(s, { type: 'month', period: '2026-12' }, nextKey());
    const dec = s.months['2026-12'];
    expect(dec.initials['a:bz']).toBeNull();
    const funding = accountFunding(s, dec);
    expect(funding.accounts.map((a) => a.account.id)).toEqual(['bx', 'by']);
    expect(funding.total).toBe(0);
    expect(funding.uncovered).toBe(0);
    expect(summary(s, dec).incomplete).toBe(false);

    // Linha sem conta já concluída (pending === 0) não torna unassigned true.
    dec.lines.push({
      id: 'no-acc',
      name: 'Sem conta concluída',
      kind: 'expense',
      plan: 1000,
      accountId: '',
      categoryId: '',
    });
    dec.events.push({
      id: 'done-no-acc',
      lineId: 'no-acc',
      type: 'execution',
      amount: 1000,
      date: '2026-12-02',
      note: 'Pago',
      deltas: { 'a:bx': -1000 },
      complete: true,
    });
    expect(pending(dec, dec.lines[0])).toBe(0);
    expect(summary(s, dec).free).not.toBeNull();
    expect(summary(s, dec).incomplete).toBe(false);
  });

  it('inputMoney negativo, normalizeMoneyInput com milhares e canonical determinístico', () => {
    expect(inputMoney(-150)).toBe('-1,50');
    expect(inputMoney(-5)).toBe('-0,05');
    expect(inputMoney(0)).toBe('0,00');
    expect(normalizeMoneyInput('1.000')).toBe('1000');
    expect(parseMoney('1.000')).toBe(100000);
    expect(parseMoney('12.345')).toBe(1234500);
    expect(() => parseMoney('0.123')).toThrow();

    const obj = { a_1: 1, 'a-1': 2, b: 3 };
    const c = canonical(obj);
    expect(c).toBe('{"a-1":2,"a_1":1,"b":3}');
    expect(typeof legacyCanonical(obj)).toBe('string');
  });

  it('trim e bloqueio de duplicados normalizados, renomear reserva em conta arquivada, description imediata e total=0 sem saldo', () => {
    let s = baseState();
    s = transact(
      s,
      { type: 'account', account: { id: 'dup-a', name: '  Banco   Novo  ', color: '#111111', restricted: false } },
      nextKey(),
    );
    expect(s.accounts.at(-1)?.name).toBe('Banco   Novo');
    expect(() =>
      transact(
        s,
        { type: 'account', account: { id: 'dup-b', name: 'banco   novo', color: '#222222', restricted: false } },
        nextKey(),
      ),
    ).toThrow('Já existe uma conta');
    expect(() =>
      transact(s, { type: 'category', category: { id: 'cat-2', name: '  geral ' } }, nextKey()),
    ).toThrow('Já existe uma categoria');

    // Renomear reserva cuja conta principal foi arquivada mantendo o mesmo accountId.
    s = transact(s, { type: 'account', account: { ...s.accounts[0], archived: true } }, nextKey());
    s = transact(
      s,
      { type: 'reserve', reserve: { id: 'res-a', name: '  Poupança A Renomeada  ', accountId: 'bx' } },
      nextKey(),
    );
    expect(s.reserves[0].name).toBe('Poupança A Renomeada');

    // Execução imediata de despesa não variável preserva description.
    s = transact(
      s,
      {
        type: 'line',
        line: { id: 'imm-1', name: 'Seguro', kind: 'expense', plan: 2500, accountId: 'by', categoryId: 'cat-1' },
        execution: { amount: 2500, date: `${P}-05`, source: aid('by'), description: '  Apólice 2026  ' },
      },
      nextKey(),
    );
    expect(s.months[P].events.at(-1)?.description).toBe('Apólice 2026');

    // Ajuste total igual a zero valida knownBalance antes de sair.
    s = transact(
      s,
      {
        type: 'line',
        line: { id: 'var-1', name: 'Mercado', kind: 'expense', plan: 10000, accountId: 'by', categoryId: 'cat-1', variable: true },
      },
      nextKey(),
    );
    s.months[P].initials['a:dup-a'] = null;
    expect(() =>
      transact(
        s,
        { type: 'execute', lineId: 'var-1', amount: 0, date: `${P}-05`, source: aid('dup-a'), complete: false, total: true },
        nextKey(),
      ),
    ).toThrow('saldo por indicar');
  });

  it('recordSuggestedTransfers define groupId e command-schema aceita expenseModeRevision e deleteReserve', () => {
    let s = baseState();
    s.months[P].initials['a:bx'] = 0;
    s.months[P].lines.push({
      id: 'need-x',
      name: 'Renda',
      kind: 'expense',
      plan: 10000,
      accountId: 'bx',
      categoryId: 'cat-1',
    });
    const routes = accountFunding(s, s.months[P]).suggestions.map((r) => ({
      source: aid(r.source.id),
      destination: aid(r.destination.id),
      amount: r.amount,
    }));
    const reqId = nextKey('batch');
    s = transact(s, { type: 'recordSuggestedTransfers', date: `${P}-03`, period: P, routes }, reqId);
    expect(s.months[P].events.every((e) => e.groupId === reqId)).toBe(true);

    const parsedLine = parseAction({
      type: 'line',
      line: {
        id: 'l1',
        name: 'Teste',
        kind: 'expense',
        plan: 100,
        accountId: 'bx',
        categoryId: '',
        expenseModeRevision: 'rev-1',
      },
    });
    expect(parsedLine.type).toBe('line');
    expect(parseAction({ type: 'deleteReserve', id: 'res-a' })).toEqual({ type: 'deleteReserve', id: 'res-a' });
  });
});

describe('OMM-001 — Despesas financiadas por poupanças e reforço automático', () => {
  it('cobre 50 € com 100 € e 50 € com 50 € sem reforço nem impacto nas contas à ordem', () => {
    for (const initial of [10000, 5000]) {
      let s = baseState();
      s.months[P].initials['r:res-a'] = initial;
      s = transact(
        s,
        {
          type: 'line',
          line: { id: 'e1', name: 'Viagem', kind: 'expense', plan: 5000, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a' },
        },
        nextKey(),
      );
      const m = s.months[P];
      expect(m.lines.filter((l) => l.kind === 'saving')).toHaveLength(0);
      expect(accountFunding(s, m).accounts.find((a) => a.account.id === 'bx')?.required).toBe(0);
      const ms = monthSummary(s, m);
      expect(ms.expenses.amount).toBe(5000);
      expect(ms.checkingExpenses.amount).toBe(0);
      expect(ms.reserveExpenses.amount).toBe(5000);
      expect(ms.forecast.amount).toBe(170000); // 1000 + 500 + 200 sem desconto da despesa da poupança
    }
  });

  it('cenário de referência: 30 € na poupança + despesa de 50 € -> coberto 30 €, reforço auto 20 €, saldo previsto poupança 0 €', () => {
    let s = baseState();
    const preview = previewExpenseReserveFinancing(s, s.months[P], {
      id: 'e-ref',
      name: 'Equipamento',
      plan: 5000,
      reserveId: 'res-a',
    });
    expect(preview.allocation).toMatchObject({ availableBefore: 3000, covered: 3000, extraNeeded: 2000 });

    const createCmd: Action = {
      type: 'line',
      line: { id: 'e-ref', name: 'Equipamento', kind: 'expense', plan: 5000, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a' },
    };
    const key = nextKey('create');
    s = transact(s, createCmd, key);
    s = transact(s, createCmd, key); // idempotência / gravação repetida não duplica
    const m1 = s.months[P];
    const autoId = autoSavingLineId('e-ref', 'res-a');
    expect(m1.lines.filter((l) => l.kind === 'saving')).toHaveLength(1);
    expect(m1.lines.find((l) => l.id === autoId)).toMatchObject({
      plan: 2000,
      accountId: 'bx',
      reserveId: 'res-a',
      sourceExpenseId: 'e-ref',
    });
    // Impacto nas contas à ordem é apenas os 20 € do reforço.
    expect(accountFunding(s, m1).accounts.find((a) => a.account.id === 'bx')?.required).toBe(2000);
    expect(monthSummary(s, m1).forecast.amount).toBe(168000);

    // Edição repetida da despesa mantém o mesmo reforço sem duplicar.
    s = transact(
      s,
      {
        type: 'line',
        line: { id: 'e-ref', name: 'Equipamento revisto', kind: 'expense', plan: 6000, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a' },
      },
      nextKey(),
    );
    expect(s.months[P].lines.filter((l) => l.kind === 'saving')).toHaveLength(1);
    expect(s.months[P].lines.find((l) => l.id === autoId)?.plan).toBe(3000);

    // Executar reforço e pagar a despesa deixa a poupança a 0,00 €.
    s = transact(s, { type: 'save', reserveId: 'res-a', lineId: autoId, amount: 3000, date: `${P}-05`, source: aid('bx') }, nextKey());
    expect(balance(s.months[P], rid('res-a'))).toBe(6000);
    s = transact(s, { type: 'execute', lineId: 'e-ref', source: rid('res-a'), amount: 6000, date: `${P}-06`, complete: true }, nextKey());
    expect(balance(s.months[P], rid('res-a'))).toBe(0);
    expect(realized(s.months[P], 'e-ref')).toBe(6000);
  });

  it('0 € na poupança gera reforço de 50 € e permite financiar por outro banco', () => {
    let s = baseState();
    s.months[P].initials['r:res-a'] = 0;
    s = transact(
      s,
      {
        type: 'line',
        reserveFundingAccountId: 'by',
        line: { id: 'e-zero', name: 'Seguro', kind: 'expense', plan: 5000, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a' },
      },
      nextKey(),
    );
    const auto = s.months[P].lines.find((l) => l.id === autoSavingLineId('e-zero', 'res-a'))!;
    expect(auto.plan).toBe(5000);
    expect(auto.accountId).toBe('by');
  });

  it('editar despesa à ordem -> poupança -> desassociar / remover recalcula e limpa reforço automático', () => {
    let s = baseState();
    const exp = { id: 'e-edit', name: 'Férias', kind: 'expense' as const, plan: 5000, accountId: 'bx', categoryId: 'cat-1' };
    s = transact(s, { type: 'line', line: exp }, nextKey());
    expect(accountFunding(s, s.months[P]).accounts[0].required).toBe(5000);

    // Associar à poupança com 30 € -> gera reforço automático de 20 €.
    s = transact(s, { type: 'line', line: { ...exp, reserveId: 'res-a' } }, nextKey());
    expect(s.months[P].lines.find((l) => l.id === autoSavingLineId('e-edit', 'res-a'))?.plan).toBe(2000);

    // Desassociar poupança -> remove reforço automático aberto e devolve saída direta à conta à ordem.
    s = transact(s, { type: 'line', line: { ...exp, reserveId: undefined } }, nextKey());
    expect(s.months[P].lines.some((l) => l.id === autoSavingLineId('e-edit', 'res-a'))).toBe(false);
    expect(accountFunding(s, s.months[P]).accounts[0].required).toBe(5000);

    // Reassociar e depois remover a despesa -> remove também o reforço automático.
    s = transact(s, { type: 'line', line: { ...exp, reserveId: 'res-a' } }, nextKey());
    expect(s.months[P].lines.some((l) => l.id === autoSavingLineId('e-edit', 'res-a'))).toBe(true);
    s = transact(s, { type: 'removeLine', id: 'e-edit' }, nextKey());
    expect(s.months[P].lines.some((l) => l.id === autoSavingLineId('e-edit', 'res-a'))).toBe(false);
  });

  it('múltiplas despesas na mesma poupança não reutilizam saldo disponível e alteração de saldo revê reforços sem tocar em realizados', () => {
    let s = baseState(); // res-a = 3000
    s = transact(
      s,
      {
        type: 'line',
        line: { id: 'e1', name: 'D1', kind: 'expense', plan: 2000, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a', dueDate: `${P}-10` },
      },
      nextKey(),
    );
    s = transact(
      s,
      {
        type: 'line',
        line: { id: 'e2', name: 'D2', kind: 'expense', plan: 2500, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a', dueDate: `${P}-20` },
      },
      nextKey(),
    );
    const fin = reserveExpenseFinancing(s, s.months[P], 'res-a');
    expect(fin.byExpense.get('e1')).toMatchObject({ covered: 2000, extraNeeded: 0 });
    expect(fin.byExpense.get('e2')).toMatchObject({ covered: 1000, extraNeeded: 1500 });
    expect(s.months[P].lines.find((l) => l.id === autoSavingLineId('e1', 'res-a'))).toBeUndefined();
    expect(s.months[P].lines.find((l) => l.id === autoSavingLineId('e2', 'res-a'))?.plan).toBe(1500);

    // Reforço parcial de 10 € no auto-save:e2 e posterior conferência da poupança para 55 € (cobrindo tudo)
    // preserva o evento já realizado de 10 € e fecha o pendente sem alterar movimentos.
    s = transact(
      s,
      { type: 'save', reserveId: 'res-a', lineId: autoSavingLineId('e2', 'res-a'), amount: 1000, date: `${P}-05`, source: aid('bx') },
      nextKey(),
    );
    expect(s.months[P].lines.find((l) => l.id === autoSavingLineId('e2', 'res-a'))?.plan).toBe(1500);
    s = transact(
      s,
      { type: 'reconcile', source: rid('res-a'), amount: 5500, date: `${P}-06`, note: 'Saldo real' },
      nextKey(),
    );
    const keptAuto = s.months[P].lines.find((l) => l.id === autoSavingLineId('e2', 'res-a'))!;
    expect(keptAuto.plan).toBe(1000);
    expect(realized(s.months[P], keptAuto.id)).toBe(1000);
    expect(pending(s.months[P], keptAuto)).toBe(0);
  });

  it('reforço automático concluído cria linha :2 quando despesa aumenta, preserva A->B com realizado e bloqueia removeLine isolado', () => {
    let s = baseState(); // res-a = 3000
    s = transact(
      s,
      { type: 'reserve', reserve: { id: 'res-b', name: 'Poupança B', accountId: 'by' } },
      nextKey(),
    );
    s = transact(s, { type: 'initial', source: rid('res-b'), amount: 0 }, nextKey());

    // Despesa de 50 € na res-a (30 €) gera auto-save de 20 €.
    s = transact(
      s,
      { type: 'line', line: { id: 'e-inc', name: 'Obra', kind: 'expense', plan: 5000, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a' } },
      nextKey(),
    );
    const firstAuto = autoSavingLineId('e-inc', 'res-a');
    // Tentar remover a linha automática isoladamente falha enquanto a despesa precisar dela.
    expect(() => transact(s, { type: 'removeLine', id: firstAuto }, nextKey())).toThrow('reforço automático');

    // Concluir os 20 € de reforço.
    s = transact(
      s,
      { type: 'save', reserveId: 'res-a', lineId: firstAuto, amount: 2000, date: `${P}-05`, source: aid('bx'), complete: true },
      nextKey(),
    );
    expect(balance(s.months[P], rid('res-a'))).toBe(5000);

    // Aumentar a despesa para 80 € mantém a linha concluída intacta e cria :2 com 30 €!
    s = transact(
      s,
      { type: 'line', line: { id: 'e-inc', name: 'Obra', kind: 'expense', plan: 8000, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a' } },
      nextKey(),
    );
    expect(s.months[P].lines.find((l) => l.id === firstAuto)?.plan).toBe(2000);
    const secondAuto = s.months[P].lines.find((l) => l.id === `${firstAuto}:2`);
    expect(secondAuto).toMatchObject({ plan: 3000, reserveId: 'res-a', sourceExpenseId: 'e-inc' });

    // Mudar despesa com reforço parcial em A para poupança B preserva progresso em A e cria reforço separado em B.
    s = transact(
      s,
      { type: 'line', line: { id: 'e-ab', name: 'Viagem', kind: 'expense', plan: 5000, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a' } },
      nextKey(),
    );
    const abAutoA = autoSavingLineId('e-ab', 'res-a');
    s = transact(
      s,
      { type: 'save', reserveId: 'res-a', lineId: abAutoA, amount: 1000, date: `${P}-07`, source: aid('bx') },
      nextKey(),
    );
    s = transact(
      s,
      { type: 'line', line: { id: 'e-ab', name: 'Viagem', kind: 'expense', plan: 5000, accountId: 'by', categoryId: 'cat-1', reserveId: 'res-b' } },
      nextKey(),
    );
    const keptA = s.months[P].lines.find((l) => l.id === abAutoA)!;
    const newB = s.months[P].lines.find((l) => l.id === autoSavingLineId('e-ab', 'res-b'))!;
    expect(keptA.plan).toBe(1000);
    expect(keptA.sourceExpenseId).toBeUndefined();
    expect(realized(s.months[P], keptA.id)).toBe(1000);
    expect(newB.plan).toBe(5000);
    expect(realized(s.months[P], newB.id)).toBe(0);
  });

  it('monthSummary distingue despesa de poupança com montante por indicar das contas à ordem', () => {
    let s = baseState();
    s = transact(
      s,
      { type: 'line', line: { id: 'e-null', name: 'Por apurar', kind: 'expense', plan: null, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a' } },
      nextKey(),
    );
    const ms = monthSummary(s, s.months[P]);
    expect(ms.hasReserveExpenses).toBe(true);
    expect(ms.hasCheckingExpenses).toBe(false);
    expect(ms.hasUnassignedExpenses).toBe(false);
    expect(ms.reserveExpenses).toEqual({ amount: null, missing: 1 });
  });
});

describe('OMM-002 — Editar (incluindo banco) e eliminar objetos Poupança', () => {
  it('migra Banco X -> Banco Y em base, recorrentes, ocorrências, linhas e movimentos mantendo snapshots intactos', () => {
    let s = baseState();
    s = transact(
      s,
      { type: 'line', target: 'base', line: { id: 'b-exp', name: 'Base Despesa', kind: 'expense', plan: 4000, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a' } },
      nextKey(),
    );
    s = transact(
      s,
      { type: 'recurring', definition: { id: 'rec-1', name: 'Recorrente', date: `${P}-15`, frequency: 'monthly', active: true, amount: 2000, accountId: 'bx', reserveId: 'res-a' } },
      nextKey(),
    );
    s = transact(s, { type: 'month', period: '2026-12' }, nextKey());
    // Em 2026-11: reforço de 20 € de Banco X, reforço cross-bank de 10 € de Banco Y, transferência de 5 € para Banco X,
    // anulação + correção de reforço, e snapshot guardado.
    s = transact(s, { type: 'month', period: P }, nextKey());
    s = transact(s, { type: 'snapshot', date: `${P}-01` }, nextKey());
    const snapBefore = structuredClone(s.months[P].snapshot);

    s = transact(
      s,
      { type: 'line', line: { id: 'exp-11', name: 'Despesa Nov', kind: 'expense', plan: 4000, accountId: 'bx', categoryId: 'cat-1', reserveId: 'res-a' } },
      nextKey(),
    );
    s = transact(s, { type: 'save', reserveId: 'res-a', amount: 2000, date: `${P}-02`, source: aid('bx') }, 'save-x');
    s = transact(s, { type: 'save', reserveId: 'res-a', amount: 1000, date: `${P}-03`, source: aid('by') }, 'save-y');
    s = transact(s, { type: 'transfer', source: rid('res-a'), destination: aid('bx'), amount: 500, date: `${P}-04` }, 'ret-x');

    // Agora em 2026-11: bx = 1000 - 20 + 5 = 985 €, by = 500 - 10 = 490 €, res-a = 30 + 20 + 10 - 5 = 55 €.
    expect(balance(s.months[P], aid('bx'))).toBe(98500);
    expect(balance(s.months[P], aid('by'))).toBe(49000);
    expect(balance(s.months[P], rid('res-a'))).toBe(5500);

    // Em 2026-12, inicial de by começa null; testar que migrar sem inicial quando 2026-12 não tem movimentos migrados funciona,
    // e que 2026-11 atualiza saldos corretamente!
    s = transact(
      s,
      { type: 'reserve', reserve: { id: 'res-a', name: 'Poupança Migrada', accountId: 'by' } },
      nextKey(),
    );

    expect(s.reserves[0]).toEqual({ id: 'res-a', name: 'Poupança Migrada', accountId: 'by' });
    expect(s.base[0].accountId).toBe('by');
    expect(s.recurring[0].accountId).toBe('by');
    expect(s.months['2026-12'].occurrences[0].accountId).toBe('by');
    expect(s.months[P].lines.find((l) => l.id === 'exp-11')?.accountId).toBe('by');
    // Snapshot permanece 100% intacto (Regra 4).
    expect(s.months[P].snapshot).toEqual(snapBefore);
    // Saldos após migrar res-a de bx -> by:
    // Todos os 20 € reforçados e 5 € devolvidos passam a pertencer a Banco Y; os 10 € de Banco Y -> res-a não deixam delta em Banco X.
    expect(balance(s.months[P], aid('bx'))).toBe(100000);
    expect(balance(s.months[P], aid('by'))).toBe(47500); // 500 - 20 - 10 + 5 = 475 €
    expect(balance(s.months[P], rid('res-a'))).toBe(5500);

    // Ida e volta (Banco Y -> Banco X) recupera saldos originais e sourceNames sem perder transferência intermédia.
    s = transact(
      s,
      { type: 'reserve', reserve: { id: 'res-a', name: 'Poupança Volta', accountId: 'bx' } },
      nextKey(),
    );
    expect(balance(s.months[P], aid('bx'))).toBe(98500);
    expect(balance(s.months[P], aid('by'))).toBe(49000);
    const saveY = s.months[P].events.find((e) => e.id === 'save-y');
    const restoredTr = s.months[P].events.find((e) => e.id === saveY?.saving?.transferId);
    expect(restoredTr?.sourceNames?.[aid('by')]).toBe('Banco Y');
    expect(restoredTr?.sourceNames?.[aid('bx')]).toBe('Banco X');
  });

  it('migração preserva nomes históricos de terceiros bancos (ex. Banco Z renomeado)', () => {
    let s = baseState();
    s = transact(s, { type: 'save', reserveId: 'res-a', amount: 1500, date: `${P}-02`, source: aid('bz') }, 'save-z');
    s = transact(
      s,
      { type: 'account', account: { id: 'bz', name: 'Banco Z Novo', color: '#6eaaa6', restricted: false } },
      nextKey(),
    );
    s = transact(
      s,
      { type: 'reserve', reserve: { id: 'res-a', name: 'Poupança Migrada', accountId: 'by' } },
      nextKey(),
    );
    const ev = s.months[P].events.find((e) => e.id === 'save-z')!;
    const tr = s.months[P].events.find((e) => e.id === ev.saving?.transferId)!;
    expect(tr.sourceNames?.[aid('bz')]).toBe('Banco Z');
    expect(tr.sourceNames?.[aid('by')]).toBe('Banco Y');
    expect(tr.sourceNames?.[aid('bx')]).toBeUndefined();
  });

  it('recusa migração que deixaria o novo banco negativo ou sem saldo inicial', () => {
    let s = baseState();
    s.months[P].initials['a:by'] = 1000; // apenas 10 € em Banco Y
    s = transact(s, { type: 'save', reserveId: 'res-a', amount: 5000, date: `${P}-02`, source: aid('bx') }, nextKey());
    expect(() =>
      transact(s, { type: 'reserve', reserve: { id: 'res-a', name: 'Poupança A', accountId: 'by' } }, nextKey()),
    ).toThrow('negativa');

    s.months[P].initials['a:by'] = null;
    expect(() =>
      transact(s, { type: 'reserve', reserve: { id: 'res-a', name: 'Poupança A', accountId: 'by' } }, nextKey()),
    ).toThrow('saldo inicial por indicar');
  });

  it('deleteReserve elimina poupança sem referências (mesmo com snapshot sem linhas dela) e bloqueia se tiver histórico/referências', () => {
    let s = examples();
    s = transact(s, { type: 'reserve', reserve: { id: 'empty-res', name: 'Sem uso', accountId: 'act-r' } }, nextKey());
    s = transact(s, { type: 'snapshot', date: `${P}-02` }, nextKey());
    expect(canDeleteReserve(s, 'empty-res')).toBe(true);
    s = transact(s, { type: 'deleteReserve', id: 'empty-res' }, nextKey());
    expect(s.reserves.some((r) => r.id === 'empty-res')).toBe(false);
    expect(Object.hasOwn(s.months[P].initials, rid('empty-res'))).toBe(false);

    // Poupança 'em' tem linhas, saldo e snapshot com linhas -> bloqueada com contagem detalhada.
    expect(canDeleteReserve(s, 'em')).toBe(false);
    expect(reserveReferences(s, 'em')).toMatchObject({ lines: 2, snapshots: 1, initials: 1, baseLines: 2 });
    expect(() => transact(s, { type: 'deleteReserve', id: 'em' }, nextKey())).toThrow('não pode ser eliminada');
  });
});
