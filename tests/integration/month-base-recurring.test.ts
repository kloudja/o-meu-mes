import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { Action } from '../../src/modules/finance/domain/actions';
import { canDeleteReserve } from '../../src/modules/finance/domain/engine';
import { aid, rid } from '../../src/modules/finance/domain/model';
import { applyCommand, readMonth } from '../../src/modules/finance/infrastructure/repository';
import { authorizeSpace } from '../../src/modules/spaces/access';
import { connect, migrate } from '../../src/server/storage.mjs';

const temp = realpathSync(tmpdir());
const dirs: string[] = [];

function createFixtureDb() {
  const dir = mkdtempSync(join(temp, 'omeumes-test-mbr-int-'));
  dirs.push(dir);
  const path = join(dir, 'fixture.sqlite');
  migrate(path, undefined, true);
  const db = connect(path);
  const userId = 'u-mbr';
  const spaceId = 'sp-mbr';
  db.exec('BEGIN IMMEDIATE');
  db.prepare(
    "INSERT INTO users(id,email,verified,first_name,last_name,country,adult_at,created) VALUES(?,?,1,'Ana','Teste','PT',1,1)",
  ).run(userId, 'ana-mbr@example.invalid');
  db.prepare("INSERT INTO spaces(id,owner_id,name,creation_key) VALUES(?,?, 'Espaço MBR', 'k-mbr')").run(
    spaceId,
    userId,
  );
  db.prepare('INSERT INTO memberships(space_id,user_id) VALUES(?,?)').run(spaceId, userId);
  db.prepare('INSERT INTO meta(space_id) VALUES(?)').run(spaceId);
  db.exec('COMMIT');

  const run = (
    action: Action,
    period = '2026-12',
    requestId: string = randomUUID(),
    expectedRevision?: number,
  ) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const ctx = authorizeSpace(db, userId, spaceId, 'write');
      const rev =
        expectedRevision ??
        Number(db.prepare('SELECT revision FROM meta WHERE space_id=?').get(spaceId)!.revision);
      const result = applyCommand(db, ctx, { period, requestId, revision: rev, action });
      db.exec('COMMIT');
      return result;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  };

  const read = (period?: string) => {
    db.exec('BEGIN');
    try {
      const ctx = authorizeSpace(db, userId, spaceId, 'read');
      return readMonth(db, ctx, period);
    } finally {
      db.exec('COMMIT');
    }
  };

  const checkIntegrity = () => {
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(db.prepare('PRAGMA quick_check').get()?.quick_check).toBe('ok');
    expect(db.prepare('SELECT * FROM privacy_gate').all()).toEqual([]);
  };

  return { db, path, run, read, checkIntegrity, spaceId };
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

it('elimina qualquer mês (incluindo movimentos, reversões e plano inicial) e permite recriar o mesmo período', () => {
  const { db, run, read, checkIntegrity } = createFixtureDb();
  try {
    run({ type: 'month', period: '2026-12' }, '2026-12');
    run(
      { type: 'account', account: { id: 'san', name: 'Santander', color: '#4d6b53', restricted: false } },
      '2026-12',
    );
    run({ type: 'initial', source: aid('san'), amount: 100000 }, '2026-12');
    run(
      {
        type: 'line',
        target: 'base',
        line: { id: 'renda', name: 'Renda', kind: 'expense', plan: 50000, accountId: 'san', categoryId: '' },
      },
      '2026-12',
    );
    // Nova definição do Modelo Base entrou logo no mês aberto 2026-12
    expect(read('2026-12').state.months['2026-12'].lines.some((l) => l.id === 'renda')).toBe(true);

    // Registar pagamento, anular (criando reversão) e guardar plano inicial (snapshot)
    const payId = randomUUID();
    run(
      {
        type: 'execute',
        lineId: 'renda',
        amount: 50000,
        date: '2026-12-05',
        source: aid('san'),
        complete: true,
      },
      '2026-12',
      payId,
    );
    run({ type: 'void', id: payId }, '2026-12');
    run({ type: 'snapshot', date: '2026-12-06' }, '2026-12');

    // Abrir 2027-01 (recebe Renda + saldo inicial 1000 €)
    run({ type: 'month', period: '2027-01' }, '2027-01');
    expect(read('2027-01').state.months['2027-01'].initials[aid('san')]).toBe(100000);

    // Eliminar 2026-12 (com eventos, reversão e snapshot!) com replay idempotente
    const delKey = randomUUID();
    const afterDelete = run({ type: 'deleteMonth', period: '2026-12' }, '2026-12', delKey);
    expect(afterDelete.periods).toEqual(['2027-01']);
    expect(afterDelete.state.selected).toBe('2027-01');
    const replay = run({ type: 'deleteMonth', period: '2026-12' }, '2026-12', delKey);
    expect(replay.replay).toBe(true);
    expect(replay.periods).toEqual(['2027-01']);
    checkIntegrity();

    // Eliminar o último mês restante deixa espaço sem meses
    const emptyRes = run({ type: 'deleteMonth', period: '2027-01' }, '2027-01');
    expect(emptyRes.periods).toEqual([]);
    expect(emptyRes.state.selected).toBe('');
    checkIntegrity();

    // Recriar 2026-12 limpo funciona sem colisões de snapshot/PK e volta a carregar Modelo Base
    const recreated = run({ type: 'month', period: '2026-12' }, '2026-12');
    expect(recreated.periods).toEqual(['2026-12']);
    expect(recreated.state.months['2026-12'].snapshot).toBeUndefined();
    expect(recreated.state.months['2026-12'].events).toEqual([]);
    expect(recreated.state.months['2026-12'].lines.map((l) => l.id)).toEqual(['renda']);
    checkIntegrity();
  } finally {
    db.close();
  }
});

it('elimina definição recorrente preservando FKs históricas e liberta referência na poupança', () => {
  const { db, run, read, checkIntegrity } = createFixtureDb();
  try {
    run({ type: 'month', period: '2026-12' }, '2026-12');
    run(
      { type: 'account', account: { id: 'moey', name: 'Moey', color: '#4d6b53', restricted: false } },
      '2026-12',
    );
    run({ type: 'reserve', reserve: { id: 'iuc-res', name: 'IUC', accountId: 'moey' } }, '2026-12');
    run(
      {
        type: 'recurring',
        definition: {
          id: 'rec-iuc',
          name: 'IUC Anual',
          date: '2026-09-01',
          frequency: 'annual',
          active: true,
          amount: 15000,
          accountId: 'moey',
          reserveId: 'iuc-res',
        },
      },
      '2026-12',
    );
    // Anual de setembro não entrou em dezembro, mas bloqueia eliminação da poupança enquanto existir
    expect(canDeleteReserve(read('2026-12').state, 'iuc-res')).toBe(false);
    // Eliminar definição recorrente liberta a poupança
    run({ type: 'deleteRecurring', id: 'rec-iuc' }, '2026-12');
    expect(read('2026-12').state.recurring).toEqual([]);
    expect(canDeleteReserve(read('2026-12').state, 'iuc-res')).toBe(true);

    // Recorrente mensal criado entra logo em dezembro; eliminá-lo preserva a linha e ocorrência já criadas
    run(
      {
        type: 'recurring',
        definition: {
          id: 'rec-net',
          name: 'Internet',
          date: '2026-12-05',
          frequency: 'monthly',
          active: true,
          amount: 4000,
          accountId: 'moey',
        },
      },
      '2026-12',
    );
    expect(read('2026-12').state.months['2026-12'].lines.some((l) => l.id === 'occ:rec-net:2026-12')).toBe(
      true,
    );
    run({ type: 'deleteRecurring', id: 'rec-net' }, '2026-12');
    // FK em occurrences continua íntegra graças ao soft-delete em recurring
    expect(read('2026-12').state.months['2026-12'].lines.some((l) => l.id === 'occ:rec-net:2026-12')).toBe(
      true,
    );
    run({ type: 'month', period: '2027-01' }, '2027-01');
    expect(read('2027-01').state.months['2027-01'].occurrences).toEqual([]);
    checkIntegrity();
  } finally {
    db.close();
  }
});

it('syncMonthPlan carrega definições em falta no mês já criado e deteta conflito concorrente em deleteMonth', () => {
  const { db, run, read, checkIntegrity } = createFixtureDb();
  try {
    run({ type: 'month', period: '2026-12' }, '2026-12');
    run(
      { type: 'account', account: { id: 'san', name: 'Santander', color: '#4d6b53', restricted: false } },
      '2026-12',
    );
    // Abrir 2027-01 antes de criar Modelo Base e Recorrentes em 2026-12
    run({ type: 'month', period: '2027-01' }, '2027-01');
    run(
      {
        type: 'line',
        target: 'base',
        line: { id: 'sal', name: 'Salário', kind: 'income', plan: 200000, accountId: 'san', categoryId: '' },
      },
      '2026-12',
    );
    run(
      {
        type: 'recurring',
        definition: {
          id: 'cond',
          name: 'Condomínio',
          date: '2026-12-01',
          frequency: 'monthly',
          active: true,
          amount: 14000,
          accountId: 'san',
        },
      },
      '2026-12',
    );
    // Em 2027-01 (já criado antes), ainda não existem as 2 definições
    expect(read('2027-01').state.months['2027-01'].lines).toEqual([]);
    run({ type: 'syncMonthPlan' }, '2027-01');
    expect(read('2027-01').state.months['2027-01'].lines.map((l) => l.id).sort()).toEqual([
      'occ:cond:2027-01',
      'sal',
    ]);

    // Conflito otimista se alguém alterar 2027-01 antes de confirmar deleteMonth com revisão antiga
    const staleRev = read('2027-01').revision;
    run({ type: 'initial', source: aid('san'), amount: 50000 }, '2027-01');
    expect(() => run({ type: 'deleteMonth', period: '2027-01' }, '2027-01', randomUUID(), staleRev)).toThrow(
      'atualizados',
    );
    checkIntegrity();
  } finally {
    db.close();
  }
});
