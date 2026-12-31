import { aid, rid, type State, type Month, type Line, type Occurrence, type Recurring } from './model';
import { fail, validDate, validPeriod, daysInMonth } from './validation';
import { balance, occurrenceLineId, precedingMonth, previousPeriod } from './projections';

export function dueDate(r: Recurring, period: string) {
  validPeriod(period);
  validDate(r.date);
  if (!['monthly', 'annual'].includes(r.frequency)) fail('FREQUENCY', 'Periodicidade inválida.');
  if (r.frequency === 'annual' && r.date.slice(5, 7) !== period.slice(5)) return null;
  const [year, month] = period.split('-').map(Number);
  return `${period}-${String(Math.min(Number(r.date.slice(8)), daysInMonth(year, month))).padStart(2, '0')}`;
}

export function recurringEntryForPeriod(
  r: Recurring,
  period: string,
): { occurrence: Occurrence; line: Line } | null {
  if (!r.active) return null;
  const date = dueDate(r, period);
  if (!date) return null;
  const occId = `${r.id}:${period}`;
  const lineId = occurrenceLineId(occId);
  return {
    occurrence: {
      id: occId,
      definitionId: r.id,
      name: r.name,
      date,
      amount: r.amount,
      accountId: r.accountId,
      reserveId: r.reserveId,
      state: 'linked',
      lineId,
    },
    line: {
      id: lineId,
      name: r.name,
      kind: 'expense',
      plan: r.amount,
      accountId: r.accountId,
      categoryId: '',
      reserveId: r.reserveId,
      dueDate: date,
    },
  };
}

export function missingMonthDefinitions(s: State, m: Month) {
  const existingLineIds = new Set([...m.lines.map((l) => l.id), ...(m.removedLines ?? []).map((l) => l.id)]);
  const existingOccurrences = new Set(m.occurrences.map((o) => o.id));
  const base = s.base.filter((l) => !existingLineIds.has(l.id));
  const recurring = s.recurring.filter((r) => {
    const entry = recurringEntryForPeriod(r, m.period);
    if (!entry) return false;
    return !existingOccurrences.has(entry.occurrence.id) && !existingLineIds.has(entry.line.id);
  });
  return { base, recurring, total: base.length + recurring.length };
}

export function applyMissingDefinitions(s: State, m: Month) {
  const { base, recurring } = missingMonthDefinitions(s, m);
  for (const line of base) m.lines.push(structuredClone(line));
  for (const def of recurring) {
    const entry = recurringEntryForPeriod(def, m.period);
    if (!entry) continue;
    m.lines.push(entry.line);
    m.occurrences.push(entry.occurrence);
  }
  return { addedBase: base.length, addedRecurring: recurring.length };
}

export function newMonth(s: State, period: string): Month {
  validPeriod(period);
  const previous = precedingMonth(s, period);
  const initials = Object.fromEntries([
    ...s.accounts.map(
      (a) =>
        [
          aid(a.id),
          previous
            ? balance(previous, aid(a.id))
            : s.previousBalances?.period === previousPeriod(period)
              ? (s.previousBalances.balances[aid(a.id)] ?? null)
              : null,
        ] as const,
    ),
    ...s.reserves.map((r) => [rid(r.id), null] as const),
  ]);
  const month: Month = { period, lines: [], removedLines: [], initials, events: [], occurrences: [] };
  applyMissingDefinitions(s, month);
  return month;
}
