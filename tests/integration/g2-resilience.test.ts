import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as identityPost } from '../../src/app/api/identity/route';
import { executeIdentity, readIdentity } from '../../src/modules/identity/account';
import { identityInput } from '../../src/modules/identity/input';
import { maintenance } from '../../src/modules/identity/mail.mjs';
import { policy, settings } from '../../src/modules/identity/policy.mjs';
import { rights } from '../../src/modules/privacy/rights';
import { createSpace } from '../../src/modules/spaces/schema.mjs';
import { authorizeSpace } from '../../src/modules/spaces/access';
import { applyCommand } from '../../src/modules/finance/infrastructure/repository';
import { readSpaceExport } from '../../src/modules/finance/infrastructure/space-export';
import { spaceRoute } from '../../src/server/http';
import { createBackup, restoreBackup } from '../../src/server/local-files.mjs';
import { guardRegistry, provisionRegistry, reconcile } from '../../src/server/recovery-registry.mjs';
import { connect, migrate } from '../../src/server/storage.mjs';

const password = 'Frase longa de ensaio G2 2026';
const dirs: string[] = [];
const dbs = new Set<DatabaseSync>();

function makeDir() {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'omeumes-test-g2-int-'));
  dirs.push(dir);
  return dir;
}

function open(path: string) {
  const db = connect(path, 5000);
  dbs.add(db);
  return db;
}

function close(db: DatabaseSync) {
  dbs.delete(db);
  db.close();
}

function tx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK');
  }
}

afterEach(() => {
  for (const db of dbs) db.close();
  dbs.clear();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) {
    const resolved = realpathSync(dir);
    if (dirname(resolved) !== realpathSync(tmpdir()) || !basename(resolved).startsWith('omeumes-test-g2-int-'))
      throw new Error('Diretório inesperado.');
    rmSync(resolved, { recursive: true, force: true, maxRetries: 5 });
  }
});

function setupLocal() {
  const dir = makeDir();
  const path = join(dir, 'finance.sqlite');
  const registry = join(makeDir(), 'authority.sqlite');
  const authKey = randomBytes(32).toString('base64');
  const recoveryKey = randomBytes(32).toString('base64');
  const origin = 'http://127.0.0.1:3000';
  vi.stubEnv('OMEUMES_AUTH_KEY', authKey);
  vi.stubEnv('OMEUMES_RECOVERY_KEY', recoveryKey);
  vi.stubEnv('OMEUMES_RECOVERY_REGISTRY', registry);
  vi.stubEnv('OMEUMES_DB_PATH', path);
  vi.stubEnv('OMEUMES_AUTH_ORIGIN', origin);
  vi.stubEnv('OMEUMES_MAIL_TRANSPORT', 'test');
  migrate(path, undefined, true);
  const db = open(path);
  const config = settings();
  const now = Date.now();
  return { dir, path, registry, config, origin, db, now };
}

async function seedUser(db: DatabaseSync, config: ReturnType<typeof settings>, email: string, now: number) {
  await executeIdentity(
    db,
    config,
    identityInput.parse({
      action: 'register',
      firstName: 'Ana',
      lastName: 'Sintética',
      country: 'PT',
      adult: true,
      terms: 'dev-2',
      email,
      password,
    }),
    '',
    now,
  );
  const id = String(db.prepare('SELECT id FROM users WHERE email=?').get(email)!.id);
  db.exec('BEGIN IMMEDIATE');
  db.prepare('UPDATE users SET verified=1 WHERE id=?').run(id);
  db.exec('COMMIT');
  return id;
}

describe('G2 resiliência, contenção SQLite e recuperação', () => {
  it('reconcile() materializa tombstones mínimos para subject/handler pós-backup em privacy_cases', async () => {
    const { dir, path, config, db, now } = setupLocal();
    const owner = await seedUser(db, config, 'owner@example.invalid', now);
    tx(db, () => createSpace(db, owner, 'Espaço', randomUUID(), now));
    provisionRegistry(db, path);
    const backup = await createBackup(path);
    const afterBackup = Date.now() + 1000;

    // Utilizador e operador registados APÓS o backup
    const postSubject = await seedUser(db, config, 'novo-titular@example.invalid', afterBackup);
    const postHandler = await seedUser(db, config, 'novo-operador@example.invalid', afterBackup + 1);
    tx(db, () => db.prepare("UPDATE credentials SET totp='totp-sintetico' WHERE user_id=?").run(postHandler));
    vi.stubEnv('OMEUMES_RIGHTS_HANDLER', postHandler);
    tx(db, () =>
      rights(db, postSubject, false, { action: 'submit', text: 'Pedido pós-backup' }, afterBackup + 2, config.key),
    );
    const caseId = String(db.prepare('SELECT id FROM privacy_cases').get()!.id);
    tx(db, () =>
      rights(
        db,
        postHandler,
        true,
        { action: 'clarify', id: caseId, text: 'Esclarece' },
        afterBackup + 3,
        config.key,
      ),
    );
    close(db);

    const recovered = join(dir, 'recovered.sqlite');
    await restoreBackup(backup.path, recovered, path);
    migrate(recovered);
    const copy = open(recovered);
    reconcile(copy, recovered, config.key, afterBackup + 10);
    expect(copy.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(copy.prepare('SELECT state FROM privacy_cases WHERE id=?').get(caseId)?.state).toBe('clarify');
    expect(copy.prepare('SELECT text FROM privacy_messages WHERE case_id=? ORDER BY rowid').all(caseId)).toEqual([
      { text: 'Pedido pós-backup' },
      { text: 'Esclarece' },
    ]);
    for (const tombstoneId of [postSubject, postHandler]) {
      expect(copy.prepare('SELECT lifecycle,verified FROM users WHERE id=?').get(tombstoneId)).toEqual({
        lifecycle: 'Deleted',
        verified: 0,
      });
      expect(copy.prepare('SELECT 1 FROM credentials WHERE user_id=?').get(tombstoneId)).toBeUndefined();
    }
    await expect(
      executeIdentity(
        copy,
        config,
        identityInput.parse({ action: 'login', email: 'novo-titular@example.invalid', password }),
        '',
        afterBackup + 11,
      ),
    ).rejects.toThrow();

    // Fecha o caso e avança para lá da retenção: tombstones são limpos em cleanPrivacy()
    tx(copy, () =>
      rights(
        copy,
        postHandler,
        true,
        { action: 'answer', id: caseId, text: 'Fechado', decision: 'granted', recipients: 'Nenhum' },
        afterBackup + 12,
        config.key,
      ),
    );
    tx(copy, () => maintenance(copy, afterBackup + 12 + policy.operationalRetention + 1, config.key));
    expect(copy.prepare('SELECT 1 FROM privacy_cases WHERE id=?').get(caseId)).toBeUndefined();
    for (const tombstoneId of [postSubject, postHandler]) {
      expect(copy.prepare('SELECT 1 FROM users WHERE id=?').get(tombstoneId)).toBeUndefined();
    }
    close(copy);
  });

  it('GET/leituras não adquirem write-lock nem re-encriptam privacy_cases em escritas financeiras', async () => {
    const { path, registry, config, db, now } = setupLocal();
    const owner = await seedUser(db, config, 'owner@example.invalid', now);
    const handler = await seedUser(db, config, 'handler@example.invalid', now);
    tx(db, () => db.prepare("UPDATE credentials SET totp='totp-sintetico' WHERE user_id=?").run(handler));
    vi.stubEnv('OMEUMES_RIGHTS_HANDLER', handler);
    const spaceId = tx(db, () => String(createSpace(db, owner, 'Espaço', randomUUID(), now).id));
    tx(db, () => rights(db, owner, false, { action: 'submit', text: 'Caso 1' }, now + 1, config.key));
    const caseId = String(db.prepare('SELECT id FROM privacy_cases').get()!.id);
    provisionRegistry(db, path);
    close(db);

    const regDb = new DatabaseSync(registry);
    const packetBefore = String(regDb.prepare('SELECT packet FROM authority_cases WHERE id=?').get(caseId)!.packet);
    regDb.close();

    // Outra ligação mantém BEGIN IMMEDIATE na BD principal: leitura + close() tem de concluir sem SQLITE_BUSY
    const locker = open(path);
    locker.exec('BEGIN IMMEDIATE');
    const reader = new DatabaseSync(path, { timeout: 50 });
    reader.exec('PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;');
    guardRegistry(reader, path);
    reader.exec('BEGIN');
    expect(readIdentity(reader, '', now)).toBeTruthy();
    reader.exec('COMMIT');
    expect(() => reader.close()).not.toThrow();
    locker.exec('ROLLBACK');
    close(locker);

    // Escrita financeira não re-encripta privacy_cases
    const writer = open(path);
    tx(writer, () => {
      const ctx = authorizeSpace(writer, owner, spaceId, 'write', now);
      applyCommand(
        writer,
        ctx,
        { period: '2028-02', revision: 0, requestId: randomUUID(), action: { type: 'month', period: '2028-02' } },
        config.key,
      );
    });
    close(writer);

    const regAfter = new DatabaseSync(registry);
    const packetAfter = String(
      regAfter.prepare('SELECT packet FROM authority_cases WHERE id=?').get(caseId)!.packet,
    );
    expect(packetAfter).toBe(packetBefore);

    // Adulterar authority_cases faz reconcile recusar
    const dirBackup = await createBackup(path);
    const tampered = join(dirname(path), 'tampered.sqlite');
    await restoreBackup(dirBackup.path, tampered, path);
    migrate(tampered);
    regAfter.prepare('UPDATE authority_cases SET packet=? WHERE id=?').run('adulterado', caseId);
    regAfter.close();
    const copy = open(tampered);
    expect(() => reconcile(copy, tampered, config.key, Date.now() + 1000)).toThrow(/quarentena/);
    close(copy);
  });

  it('concorrência de logins com Argon2id assíncrono não provoca SQLITE_BUSY mesmo sob lock noutra thread', async () => {
    const { path, config, db, now } = setupLocal();
    const emails = ['a@example.invalid', 'b@example.invalid', 'c@example.invalid', 'd@example.invalid'];
    for (const email of emails) await seedUser(db, config, email, now);
    provisionRegistry(db, path);
    close(db);

    // Worker em thread separada segura BEGIN IMMEDIATE durante 150ms enquanto logins concorrentes arrancam
    const worker = new Worker(
      `
      const { parentPort, workerData } = require('node:worker_threads');
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(workerData.path, { timeout: 5000 });
      db.exec('BEGIN IMMEDIATE');
      parentPort.postMessage('locked');
      setTimeout(() => {
        db.exec('COMMIT');
        db.close();
        parentPort.postMessage('released');
      }, 150);
      `,
      { eval: true, workerData: { path } },
    );

    const workerDone = new Promise<void>((resolve, reject) => {
      worker.once('error', reject);
      worker.once('exit', () => resolve());
    });

    await new Promise<void>((resolve, reject) => {
      worker.once('error', reject);
      worker.once('message', (msg) => {
        if (msg === 'locked') resolve();
      });
    });

    const logins = await Promise.all(
      emails.map(async (email) => {
        const conn = connect(path, 5000);
        try {
          return await executeIdentity(
            conn,
            config,
            identityInput.parse({ action: 'login', email, password }),
            '',
            now + 5,
          );
        } finally {
          conn.close();
        }
      }),
    );

    await workerDone;

    expect(logins.every((r) => typeof r.cookie === 'string' && r.cookie.length > 0)).toBe(true);
  });

  it('isola erro pós-commit de db.close() sem devolver 503 nem mascarar erros ou Set-Cookie', async () => {
    const { path, registry, config, origin, db, now } = setupLocal();
    const owner = await seedUser(db, config, 'owner@example.invalid', now);
    const spaceId = tx(db, () => String(createSpace(db, owner, 'Espaço', randomUUID(), now).id));
    tx(db, () => {
      const ctx = authorizeSpace(db, owner, spaceId, 'write', now);
      applyCommand(
        db,
        ctx,
        { period: '2028-02', revision: 0, requestId: randomUUID(), action: { type: 'month', period: '2028-02' } },
        config.key,
      );
    });
    const session = (
      await executeIdentity(
        db,
        config,
        identityInput.parse({ action: 'login', email: 'owner@example.invalid', password }),
        '',
        now,
      )
    ).cookie!;
    provisionRegistry(db, path);
    close(db);

    // Simular falha de flush em recovery.sqlite ao tentar limpar dirty=0 durante db.close()
    const regDb = new DatabaseSync(registry);
    regDb.exec(
      "CREATE TRIGGER fail_checkpoint BEFORE INSERT ON authority WHEN NEW.dirty=0 BEGIN SELECT RAISE(ABORT,'disk checkpoint failure'); END;",
    );
    regDb.close();

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // 1. POST /api/state válido devolve 200 e mantém alteração persistida
    const stateReq = new NextRequest(`${origin}/api/state?spaceId=${spaceId}`, {
      method: 'POST',
      headers: {
        host: new URL(origin).host,
        origin,
        'content-type': 'application/json',
        cookie: `omeumes-session=${session}`,
        'x-account': owner,
      },
      body: JSON.stringify({
        period: '2028-02',
        revision: 1,
        requestId: randomUUID(),
        action: { type: 'account', account: { id: 'b1', name: 'Banco A', color: '#112233', restricted: false } },
      }),
    });
    const stateRes = await spaceRoute(stateReq, 'state');
    expect(stateRes.status).toBe(200);

    // 2. POST /api/state com DomainError devolve 422 (não 503)
    const badStateReq = new NextRequest(`${origin}/api/state?spaceId=${spaceId}`, {
      method: 'POST',
      headers: {
        host: new URL(origin).host,
        origin,
        'content-type': 'application/json',
        cookie: `omeumes-session=${session}`,
        'x-account': owner,
      },
      body: JSON.stringify({
        period: '2028-02',
        revision: 2,
        requestId: randomUUID(),
        action: { type: 'initial', source: 'a:inexistente', amount: 1000 },
      }),
    });
    const badStateRes = await spaceRoute(badStateReq, 'state');
    expect(badStateRes.status).toBe(422);

    // 3. POST /api/identity válido com rotação de cookie devolve 200 e preserva Set-Cookie
    const newPassword = password + ' alterada';
    const passReq = new NextRequest(`${origin}/api/identity`, {
      method: 'POST',
      headers: {
        host: new URL(origin).host,
        origin,
        'content-type': 'application/json',
        cookie: `omeumes-session=${session}`,
        'x-account': owner,
      },
      body: JSON.stringify({ action: 'password', password, newPassword }),
    });
    const passRes = await identityPost(passReq);
    expect(passRes.status).toBe(200);
    expect(passRes.headers.get('set-cookie')).toContain('omeumes-session=');

    // 4. POST /api/identity com IdentityError devolve 403 (não 503)
    const badPassReq = new NextRequest(`${origin}/api/identity`, {
      method: 'POST',
      headers: {
        host: new URL(origin).host,
        origin,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ action: 'login', email: 'owner@example.invalid', password: 'errada' }),
    });
    const badPassRes = await identityPost(badPassReq);
    expect(badPassRes.status).toBe(403);
    expect(errSpy).toHaveBeenCalled();

    const regCheck = new DatabaseSync(registry);
    expect(regCheck.prepare('SELECT dirty FROM authority WHERE id=1').get()?.dirty).toBeGreaterThanOrEqual(1);
    regCheck.close();
  });

  it('POST /api/export consome token em escrita curta e lê multi-mês sem write-lock', async () => {
    const { path, config, origin, db, now } = setupLocal();
    const owner = await seedUser(db, config, 'owner@example.invalid', now);
    const spaceId = tx(db, () => String(createSpace(db, owner, 'Espaço Export', randomUUID(), now).id));
    tx(db, () => {
      const ctx = authorizeSpace(db, owner, spaceId, 'write', now);
      let rev = 0;
      for (const period of ['2028-01', '2028-02']) {
        rev = applyCommand(
          db,
          ctx,
          { period, revision: rev, requestId: randomUUID(), action: { type: 'month', period } },
          config.key,
        ).revision;
      }
    });
    const session = (
      await executeIdentity(
        db,
        config,
        identityInput.parse({ action: 'login', email: 'owner@example.invalid', password }),
        '',
        now,
      )
    ).cookie!;
    close(db);

    const makeExportReq = (body: unknown) =>
      new NextRequest(`${origin}/api/export?spaceId=${spaceId}`, {
        method: 'POST',
        headers: {
          host: new URL(origin).host,
          origin,
          'content-type': 'application/json',
          cookie: `omeumes-session=${session}`,
          'x-account': owner,
        },
        body: JSON.stringify(body),
      });

    const prepRes = await spaceRoute(makeExportReq({ action: 'prepare' }), 'export');
    expect(prepRes.status).toBe(200);
    const { token } = (await prepRes.json()) as { token: string };

    const downRes = await spaceRoute(makeExportReq({ action: 'download', token }), 'export');
    expect(downRes.status).toBe(200);
    const payload = (await downRes.json()) as { months: Record<string, unknown> };
    expect(Object.keys(payload.months)).toEqual(['2028-01', '2028-02']);

    // Token é de uso único
    const replayRes = await spaceRoute(makeExportReq({ action: 'download', token }), 'export');
    expect(replayRes.status).toBe(403);

    // readSpaceExport dentro de BEGIN não bloqueia nem é bloqueado por BEGIN IMMEDIATE noutra ligação
    const writer = open(path);
    const reader = open(path);
    writer.exec('BEGIN IMMEDIATE');
    reader.exec('BEGIN');
    const concurrentExport = readSpaceExport(reader, spaceId, owner, now);
    expect(Object.keys(concurrentExport.months)).toEqual(['2028-01', '2028-02']);
    reader.exec('COMMIT');
    writer.exec('ROLLBACK');
    close(reader);
    close(writer);
  });

  it('POST /api/identity em runtime hosted usa X-Client-IP e ignora X-Forwarded-For forjado', async () => {
    const root = makeDir();
    mkdirSync(join(root, 'database'));
    mkdirSync(join(root, 'authority'));
    for (const k of Object.keys(process.env)) {
      if (
        /^OMEUMES_TEST_/.test(k) ||
        ['OMEUMES_BUILD_DIR', 'OMEUMES_RECOVERY_SCOPE', 'OMEUMES_RELEASED_PATH'].includes(k)
      )
        vi.stubEnv(k, undefined);
    }
    const path = join(root, 'database', 'hosted.sqlite');
    const registry = join(root, 'authority', 'recovery.sqlite');
    const hostedOrigin = 'https://omeumes.example.invalid';
    const authKey = randomBytes(32).toString('base64');
    vi.stubEnv('OMEUMES_RUNTIME', 'hosted');
    vi.stubEnv('OMEUMES_DATA_ROOT', root);
    vi.stubEnv('OMEUMES_DB_PATH', path);
    vi.stubEnv('OMEUMES_RECOVERY_REGISTRY', registry);
    vi.stubEnv('OMEUMES_AUTH_KEY', authKey);
    vi.stubEnv('OMEUMES_RECOVERY_KEY', randomBytes(32).toString('base64'));
    vi.stubEnv('OMEUMES_AUTH_ORIGIN', hostedOrigin);
    vi.stubEnv('OMEUMES_MAIL_TRANSPORT', 'brevo');
    vi.stubEnv('BREVO_API_KEY', 'synthetic-never-sent');
    vi.stubEnv('BREVO_SENDER', 'sender@example.invalid');

    const { initializeHostedDatabase } = await import('../../src/server/hosted-database.mjs');
    initializeHostedDatabase();
    const config = settings();
    const host = new URL(hostedOrigin).host;
    const now = Date.now();

    const sendForgot = (headers: Record<string, string>, email: string) =>
      identityPost(
        new NextRequest(`${hostedOrigin}/api/identity`, {
          method: 'POST',
          headers: {
            host,
            origin: hostedOrigin,
            'content-type': 'application/json',
            ...headers,
          },
          body: JSON.stringify({ action: 'forgot', email }),
        }),
      );

    const ip1 = '198.51.100.11';
    const ip2 = '198.51.100.22';
    const hash = (id: string) => createHmac('sha256', config.key).update(id).digest('hex');
    const db = open(path);
    db.exec('BEGIN IMMEDIATE');
    db.prepare('INSERT INTO auth_limits VALUES(?,?,?)').run(
      hash('public:ip:' + ip1),
      now + 60_000,
      policy.networkAttempts,
    );
    db.exec('COMMIT');
    close(db);

    const blocked = await sendForgot({ 'x-client-ip': ip1, 'x-forwarded-for': ip2 }, 'a@example.invalid');
    expect(blocked.status).toBe(429);

    const allowed = await sendForgot({ 'x-client-ip': ip2, 'x-forwarded-for': ip1 }, 'b@example.invalid');
    expect(allowed.status).toBe(200);
  });

  it('sobreposição de ligações com geração renovada força saveFull e não perde revogação posterior', async () => {
    const { path, registry, config, db, now } = setupLocal();
    const owner = await seedUser(db, config, 'owner@example.invalid', now);
    const member = await seedUser(db, config, 'member@example.invalid', now);
    const spaceId = tx(db, () => String(createSpace(db, owner, 'Espaço', randomUUID(), now).id));
    tx(db, () => {
      db.prepare("INSERT INTO memberships(space_id,user_id,role) VALUES(?,?,'editor')").run(spaceId, member);
    });
    provisionRegistry(db, path);
    close(db);

    // connA marca dirty=1 (generation G) e fica aberta
    const connA = open(path);
    tx(connA, () => {
      connA
        .prepare("INSERT INTO receipts(space_id,user_id,request_id,period,status) VALUES(?,?,?,'2028-02','confirmed')")
        .run(spaceId, owner, 'req-a');
    });

    // connB escreve outro recibo (dirty=2) e fecha (saveFull -> dirty=0, generation=G+1)
    const connB = open(path);
    tx(connB, () => {
      connB
        .prepare("INSERT INTO receipts(space_id,user_id,request_id,period,status) VALUES(?,?,?,'2028-02','confirmed')")
        .run(spaceId, owner, 'req-b');
    });
    close(connB);

    // connC revoga o membro (dirty=1 em generation=G+1) e fica aberta
    const connC = open(path);
    tx(connC, () => {
      const at = new Date(now + 5).toISOString();
      connC
        .prepare('UPDATE memberships SET IsDeleted=1,DeletedAt=?,ModifiedAt=? WHERE space_id=? AND user_id=?')
        .run(at, at, spaceId, member);
    });

    // connA fecha: como generation mudou (G != G+1), tem de correr saveFull e conservar a revogação de connC
    close(connA);
    close(connC);

    const regDb = new DatabaseSync(registry);
    const state = JSON.parse(String(regDb.prepare('SELECT data FROM authority WHERE id=1').get()!.data)) as {
      members: Array<{ space_id: string; user_id: string }>;
    };
    regDb.close();
    expect(state.members.some((m) => m.space_id === spaceId && m.user_id === member)).toBe(false);
  });
});
