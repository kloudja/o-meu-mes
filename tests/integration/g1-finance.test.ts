import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, it } from 'vitest';
import type { Action } from '../../src/modules/finance/domain/actions';
import { legacyCanonical } from '../../src/modules/finance/domain/actions';
import { autoSavingLineId, balance, canDeleteReserve, reserveReferences } from '../../src/modules/finance/domain/engine';
import { aid, rid } from '../../src/modules/finance/domain/model';
import { applyCommand, readMonth } from '../../src/modules/finance/infrastructure/repository';
import { authorizeSpace } from '../../src/modules/spaces/access';
import { connect, migrate } from '../../src/server/storage.mjs';

const temp = realpathSync(tmpdir());
const dirs: string[] = [];

function createFixtureDb() {
  const dir = mkdtempSync(join(temp, 'omeumes-test-g1-int-'));
  dirs.push(dir);
  const path = join(dir, 'fixture.sqlite');
  migrate(path, undefined, true);
  const db = connect(path);
  const userId = 'u-g1';
  const spaceId = 'sp-g1';
  db.exec('BEGIN IMMEDIATE');
  db.prepare(
    "INSERT INTO users(id,email,verified,first_name,last_name,country,adult_at,created) VALUES(?,?,1,'Ana','G1','PT',1,1)",
  ).run(userId, 'ana-g1@example.invalid');
  db.prepare("INSERT INTO spaces(id,owner_id,name,creation_key) VALUES(?,?, 'G1 Espaço', 'k-g1')").run(
    spaceId,
    userId,
  );
  db.prepare('INSERT INTO memberships(space_id,user_id) VALUES(?,?)').run(spaceId, userId);
  db.prepare('INSERT INTO meta(space_id) VALUES(?)').run(spaceId);
  db.exec('COMMIT');
  const run = (action: Action, period = '2026-11', requestId: string = randomUUID(), expectedRevision?: number) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const ctx = authorizeSpace(db, userId, spaceId, 'write');
      const rev =
        expectedRevision ?? Number(db.prepare('SELECT revision FROM meta WHERE space_id=?').get(spaceId)!.revision);
      const result = applyCommand(db, ctx, { period, requestId, revision: rev, action });
      db.exec('COMMIT');
      return result;
    } catch (e) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw e;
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
  return { db, path, spaceId, userId, run, read };
}

afterEach(() => {
  for (const d of dirs.splice(0)) {
    const actual = realpathSync(d);
    if (dirname(actual) !== temp || !basename(actual).startsWith('omeumes-test-g1-int-')) {
      throw new Error('Diretório inesperado');
    }
    rmSync(actual, { recursive: true, force: true, maxRetries: 5 });
  }
});

it('OMM-002 SQLite multi-mês: migra Banco X -> Banco Y e volta Y -> X preservando snapshots, effects e FK', () => {
  const { db, run, read, spaceId } = createFixtureDb();
  try {
    const P1 = '2026-11';
    const P2 = '2026-12';
    run({ type: 'month', period: P1 }, P1);
    run({ type: 'account', account: { id: 'bx', name: 'Banco X', color: '#7a9c8c', restricted: false } }, P1);
    run({ type: 'account', account: { id: 'by', name: 'Banco Y', color: '#9eabc3', restricted: false } }, P1);
    run({ type: 'reserve', reserve: { id: 'res', name: 'Férias', accountId: 'bx' } }, P1);
    run({ type: 'initial', source: aid('bx'), amount: 100000 }, P1);
    run({ type: 'initial', source: aid('by'), amount: 50000 }, P1);
    run({ type: 'initial', source: rid('res'), amount: 0 }, P1);
    run(
      {
        type: 'line',
        target: 'base',
        line: { id: 'base-exp', name: 'Hotel', kind: 'expense', plan: 2000, accountId: 'bx', categoryId: '', reserveId: 'res' },
      },
      P1,
    );
    run({ type: 'snapshot', date: `${P1}-02` }, P1);
    const snap1 = read(P1).state.months[P1].snapshot;

    // Reforço direto de Banco X e reforço cross-bank vindo de Banco Y no mês 1.
    run({ type: 'save', reserveId: 'res', amount: 3000, date: `${P1}-03`, source: aid('bx') }, P1);
    run({ type: 'save', reserveId: 'res', amount: 1000, date: `${P1}-04`, source: aid('by') }, P1);
    // Abrir mês 2 (herda Banco X = 970 € e Banco Y = 490 €) e reforçar 20 € em Banco X.
    run({ type: 'month', period: P2 }, P1);
    run({ type: 'initial', source: rid('res'), amount: 4000 }, P2);
    run({ type: 'save', reserveId: 'res', amount: 2000, date: `${P2}-05`, source: aid('bx') }, P2);

    // Migrar poupança de Banco X -> Banco Y (a partir de P2).
    run({ type: 'reserve', reserve: { id: 'res', name: 'Férias Migrada', accountId: 'by' } }, P2);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);

    const m1 = read(P1).state.months[P1];
    const m2 = read(P2).state.months[P2];
    expect(m1.snapshot).toEqual(snap1); // Regra 4: snapshot intacto
    expect(balance(m1, aid('bx'))).toBe(100000);
    expect(balance(m1, aid('by'))).toBe(46000); // 500 - 30 - 10 = 460 €
    expect(balance(m1, rid('res'))).toBe(4000);
    expect(balance(m2, aid('bx'))).toBe(97000); // inicial herdado de P1 antes da migração fica como estava em P2; +20 € saiu de by
    expect(balance(m2, aid('by'))).toBe(47000); // 490 - 20 = 470 €
    expect(balance(m2, rid('res'))).toBe(6000);

    // Migrar de volta Banco Y -> Banco X verifica que limpeza de effects obsoletos permite ida-e-volta sem erro de IsDeleted.
    run({ type: 'reserve', reserve: { id: 'res', name: 'Férias', accountId: 'bx' } }, P2);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(balance(read(P1).state.months[P1], aid('bx'))).toBe(97000);
    expect(balance(read(P1).state.months[P1], aid('by'))).toBe(49000);
    expect(
      db
        .prepare('SELECT COALESCE(SUM(delta),0) AS total FROM effects WHERE space_id=? AND period=? AND source=?')
        .get(spaceId, P1, aid('bx'))?.total,
    ).toBe(-3000);
  } finally {
    db.close();
  }
});

it('OMM-002 SQLite deleteReserve protege referências noutros meses via reserveStats e elimina poupança limpa', () => {
  const { db, run, read } = createFixtureDb();
  try {
    run({ type: 'month', period: '2026-11' }, '2026-11');
    run({ type: 'account', account: { id: 'bx', name: 'Banco X', color: '#7a9c8c', restricted: false } }, '2026-11');
    run({ type: 'reserve', reserve: { id: 'r-clean', name: 'Limpa', accountId: 'bx' } }, '2026-11');
    run({ type: 'reserve', reserve: { id: 'r-used', name: 'Usada em Nov', accountId: 'bx' } }, '2026-11');
    run({ type: 'initial', source: rid('r-used'), amount: 1000 }, '2026-11');
    run({ type: 'month', period: '2026-12' }, '2026-11');

    // Estando em Dezembro (2026-12), r-used tem inicial apenas em 2026-11 -> reserveStats deteta e bloqueia.
    const dec = read('2026-12').state;
    expect(canDeleteReserve(dec, 'r-used')).toBe(false);
    expect(reserveReferences(dec, 'r-used').months).toEqual(['2026-11']);
    expect(() => run({ type: 'deleteReserve', id: 'r-used' }, '2026-12')).toThrow('não pode ser eliminada');

    expect(canDeleteReserve(dec, 'r-clean')).toBe(true);
    run({ type: 'deleteReserve', id: 'r-clean' }, '2026-12');
    expect(read('2026-12').state.reserves.map((r) => r.id)).toEqual(['r-used']);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    db.close();
  }
});

it('OMM-001 e T03 SQLite: persistência de reforço automático, concorrência otimista, resultId e legacyCanonical', () => {
  const { db, run, read, spaceId, userId } = createFixtureDb();
  try {
    const P = '2026-11';
    run({ type: 'month', period: P }, P);
    run({ type: 'account', account: { id: 'bx', name: 'Banco X', color: '#7a9c8c', restricted: false } }, P);
    run({ type: 'reserve', reserve: { id: 'res', name: 'Poupança', accountId: 'bx' } }, P);
    run({ type: 'initial', source: aid('bx'), amount: 100000 }, P);
    run({ type: 'initial', source: rid('res'), amount: 3000 }, P);

    // Criar despesa de 50 € na poupança com 30 € -> grava auto-save de 20 € em SQLite.
    const lineRes = run(
      {
        type: 'line',
        line: { id: 'e1', name: 'Revisão', kind: 'expense', plan: 5000, accountId: 'bx', categoryId: '', reserveId: 'res' },
      },
      P,
    );
    const autoId = autoSavingLineId('e1', 'res');
    expect(lineRes.state.months[P].lines.find((l) => l.id === autoId)?.plan).toBe(2000);

    // Concorrência otimista quando duas despesas competem pelo mesmo saldo disponível (reserveKey inclui linhas da poupança).
    const first25 = run(
      { type: 'line', line: { id: 'c1', name: 'Conc 1', kind: 'expense', plan: 2500, accountId: 'bx', categoryId: '', reserveId: 'res' } },
      P,
      randomUUID(),
      lineRes.revision,
    );
    // e1 (50 €) já consumiu os 30 € iniciais; c1 cria auto-save:c1:res (sem alterar saldo da poupança).
    // Uma segunda gravação concorrente com a revisão de lineRes deve falhar CONFLICT.
    expect(() =>
      run(
        { type: 'line', line: { id: 'c2', name: 'Conc 2', kind: 'expense', plan: 2500, accountId: 'bx', categoryId: '', reserveId: 'res' } },
        P,
        randomUUID(),
        lineRes.revision,
      ),
    ).toThrow('atualizados');
    expect(first25.revision).toBeGreaterThan(lineRes.revision);

    // Concorrência otimista em save + associateSaving + initials.
    const extraReq = 'extra-save';
    const afterExtra = run({ type: 'save', reserveId: 'res', amount: 1000, date: `${P}-02`, source: aid('bx') }, P, extraReq);
    // Agora auto-save baixou para 1000. Uma segunda gravação usando revisão desatualizada antes do extra deve falhar CONFLICT!
    expect(() =>
      run(
        { type: 'save', reserveId: 'res', lineId: autoId, amount: 2000, date: `${P}-03`, source: aid('bx'), complete: true },
        P,
        randomUUID(),
        lineRes.revision,
      ),
    ).toThrow('atualizados');

    // recordSuggestedTransfers retorna resultId = group.
    run({ type: 'account', account: { id: 'by', name: 'Banco Y', color: '#9eabc3', restricted: false } }, P);
    run({ type: 'initial', source: aid('by'), amount: 0 }, P);
    const beforeBatch = run(
      { type: 'line', line: { id: 'exp-y', name: 'Conta Y', kind: 'expense', plan: 5000, accountId: 'by', categoryId: '' } },
      P,
    );
    const batchReq = 'batch-1';
    const batchResult = run(
      {
        type: 'recordSuggestedTransfers',
        period: P,
        date: `${P}-04`,
        routes: [{ source: aid('bx'), destination: aid('by'), amount: 5000 }],
      },
      P,
      batchReq,
      beforeBatch.revision,
    );
    expect(batchResult.resultId).toBe(batchReq);

    // Replay de recibo antigo gravado com legacyCanonical continua a ser reconhecido.
    const legacyAction: Action = { type: 'initial', source: aid('bx'), amount: 100000 };
    const legacyEnvelope = { period: P, action: legacyAction, duplicateConfirmation: undefined };
    const oldDigest = createHash('sha256').update(legacyCanonical(legacyEnvelope)).digest('hex');
    const oldReqId = 'legacy-req-1';
    db.prepare(
      "INSERT INTO receipts(space_id,user_id,request_id,period,status,fingerprint,version) VALUES(?,?,?,?,'confirmed',?,2)",
    ).run(spaceId, userId, oldReqId, P, oldDigest);
    const replay = run(legacyAction, P, oldReqId);
    expect(replay.replay).toBe(true);
    expect(read(P).state.months[P].lines.some((l) => l.id === autoId)).toBe(true);
    expect(afterExtra.revision).toBeGreaterThan(lineRes.revision);
  } finally {
    db.close();
  }
});
