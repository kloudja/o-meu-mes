import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { POST as identityPost } from '../../src/app/api/identity/route';
import { digest } from '../../src/modules/identity/secrets.mjs';
import { spaceRoute } from '../../src/server/http';
import { hostedSettings } from '../../src/server/hosted-config.mjs';
import {
  initializeHostedDatabase,
  checkHostedDatabase,
  prepareHostedDatabase,
} from '../../src/server/hosted-database.mjs';
import { allowTransition } from '../../src/server/transition.mjs';
import { APP_ID, connect, migrate, migrations } from '../../src/server/storage.mjs';
import { lockDatabase } from '../../scripts/instance-lock.mjs';
import { startBackgroundJobs } from '../../src/server/background-jobs.mjs';
import { requestLoopback } from '../../scripts/hosted-http.mjs';
import { createBackup, restoreBackup } from '../../src/server/local-files.mjs';
import { reconcile } from '../../src/server/recovery-registry.mjs';
import { createSpace } from '../../src/modules/spaces/schema.mjs';
import { authorizeSpace } from '../../src/modules/spaces/access';
import { applyCommand, readMonth } from '../../src/modules/finance/infrastructure/repository';
import { balance, realized } from '../../src/modules/finance/domain/projections';
import type { Action } from '../../src/modules/finance/domain/actions';

const directories: string[] = [];
function setup() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'omeumes-test-hosted-'));
  directories.push(root);
  mkdirSync(join(root, 'database'));
  mkdirSync(join(root, 'authority'));
  for (const key of Object.keys(process.env))
    if (
      /^OMEUMES_TEST_/.test(key) ||
      ['OMEUMES_BUILD_DIR', 'OMEUMES_RECOVERY_SCOPE', 'OMEUMES_RELEASED_PATH'].includes(key)
    )
      vi.stubEnv(key, undefined);
  const env = {
    OMEUMES_RUNTIME: 'hosted',
    OMEUMES_DATA_ROOT: root,
    OMEUMES_DB_PATH: join(root, 'database', 'hosted.sqlite'),
    OMEUMES_RECOVERY_REGISTRY: join(root, 'authority', 'recovery.sqlite'),
    OMEUMES_AUTH_KEY: randomBytes(32).toString('base64'),
    OMEUMES_RECOVERY_KEY: randomBytes(32).toString('base64'),
    OMEUMES_AUTH_ORIGIN: 'https://omeumes.example.invalid',
    OMEUMES_MAIL_TRANSPORT: 'brevo',
    BREVO_API_KEY: 'synthetic-never-sent',
    BREVO_SENDER: 'sender@example.invalid',
  };
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  return hostedSettings();
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  for (const path of directories.splice(0)) {
    if (path.startsWith(join(realpathSync(tmpdir()), 'omeumes-test-hosted-')))
      rmSync(path, { recursive: true, force: true, maxRetries: 5 });
  }
});

it('hosted HTTP connects to loopback with the public Host and preserves authenticated JSON requests', async () => {
  const host = 'omeumes.example.invalid';
  const server = createServer((request, response) => {
    if (request.headers.host !== host) {
      response.writeHead(403).end('Origem inválida.');
      return;
    }
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      response.end(
        JSON.stringify({ method: request.method, path: request.url, headers: request.headers, body }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  try {
    expect((await requestLoopback(port, '/api/identity')).status).toBe(403);
    const ready = await requestLoopback(port, '/api/identity', { headers: { host } });
    expect(ready.status).toBe(200);
    expect(JSON.parse(ready.body)).toMatchObject({ method: 'GET', path: '/api/identity', headers: { host } });
    const payload = JSON.stringify({ name: 'CI sintética', amount: 1234 });
    const saved = await requestLoopback(port, '/api/state?period=2028-11', {
      method: 'POST',
      headers: {
        Host: host,
        Origin: 'https://' + host,
        Cookie: '__Host-omeumes=synthetic-cookie',
        'X-Account': 'synthetic-account',
        'Content-Type': 'application/json',
      },
      body: payload,
    });
    expect(saved.status).toBe(200);
    expect(JSON.parse(saved.body)).toMatchObject({
      method: 'POST',
      path: '/api/state?period=2028-11',
      headers: {
        host,
        origin: 'https://' + host,
        cookie: '__Host-omeumes=synthetic-cookie',
        'x-account': 'synthetic-account',
        'content-type': 'application/json',
      },
      body: payload,
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

it('hosted HTTP fails on stalled or broken connections and preserves unavailable responses', async () => {
  const server = createServer((request, response) => {
    if (request.url === '/broken') request.socket.destroy();
    else if (request.url === '/unavailable') response.writeHead(503).end('unavailable');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  try {
    expect(await requestLoopback(port, '/unavailable')).toEqual({ status: 503, body: 'unavailable' });
    await expect(requestLoopback(port, '/broken')).rejects.toThrow();
    await expect(requestLoopback(port, '/stalled', { timeout: 100 })).rejects.toMatchObject({
      name: 'AbortError',
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

it('fresh hosted init is explicit, empty, registered and refuses to overwrite; test flags cannot authorize it', () => {
  const { path } = setup();
  expect(() => allowTransition(path)).toThrow('init');
  expect(() => migrate(path, undefined, true)).toThrow('init');
  expect(() => prepareHostedDatabase()).toThrow('init');
  initializeHostedDatabase();
  checkHostedDatabase(path);
  const db = connect(path);
  try {
    for (const table of ['users', 'spaces', 'months', 'accounts', 'categories', 'events'])
      expect(db.prepare('SELECT count(*) AS n FROM ' + table).get()?.n).toBe(0);
  } finally {
    db.close();
  }
  const before = readFileSync(path);
  expect(() => initializeHostedDatabase()).toThrow('novas');
  expect(readFileSync(path)).toEqual(before);
  vi.stubEnv('OMEUMES_TEST_MODE', '1');
  expect(() => allowTransition(path, true)).toThrow('teste');
});

it('hosted config refuses local paths, test mail and shared keys; incompatible schemas remain unchanged', () => {
  const { path } = setup();
  vi.stubEnv('OMEUMES_MAIL_TRANSPORT', 'test');
  expect(() => initializeHostedDatabase()).toThrow('Brevo');
  vi.stubEnv('OMEUMES_MAIL_TRANSPORT', 'brevo');
  vi.stubEnv('OMEUMES_RECOVERY_KEY', process.env.OMEUMES_AUTH_KEY!);
  expect(() => initializeHostedDatabase()).toThrow('independentes');
  vi.stubEnv('OMEUMES_RECOVERY_KEY', randomBytes(32).toString('base64'));
  initializeHostedDatabase();
  const db = new DatabaseSync(path);
  db.exec('PRAGMA user_version=8');
  db.close();
  const before = readFileSync(path);
  expect(() => prepareHostedDatabase()).toThrow('snapshot');
  vi.stubEnv('OMEUMES_OFFLINE_SNAPSHOT', 'confirmed');
  expect(() => prepareHostedDatabase()).toThrow('autorizar');
  expect(readFileSync(path)).toEqual(before);
  vi.stubEnv('OMEUMES_DB_PATH', join(process.cwd(), 'data', 'o-meu-mes.sqlite'));
  expect(() => hostedSettings()).toThrow('pasta database');
});

it('saved cents and receipt survive prepare/reopen and reconciled backup; maintenance runs and duplicate supervisors refuse', async () => {
  const { path, root, config } = setup();
  initializeHostedDatabase();
  let db = connect(path);
  const userId = randomUUID(),
    now = Date.now(),
    period = '2028-11';
  db.exec('BEGIN IMMEDIATE');
  db.prepare(
    "INSERT INTO users(id,first_name,last_name,email,verified,country,adult_at,created) VALUES(?,'Ana','Sintética','ana@example.invalid',1,'PT',?,?)",
  ).run(userId, now, now);
  const spaceId = createSpace(db, userId, 'Aceitação alojada', randomUUID()).id as string;
  const ctx = authorizeSpace(db, userId, spaceId, 'write');
  function command(action: Action, requestId: string = randomUUID()) {
    const revision = readMonth(db, ctx).revision;
    return applyCommand(db, ctx, { action, period, requestId, revision }, config.key);
  }
  try {
    command({ type: 'month', period });
    command({
      type: 'account',
      account: { id: 'bank', name: 'Banco fictício', color: '#446677', restricted: false },
    });
    command({ type: 'category', category: { id: 'group', name: 'Teste' } });
    command({ type: 'initial', source: 'a:bank', amount: 10000 });
    command({
      type: 'line',
      line: {
        id: 'food',
        name: 'Teste',
        kind: 'expense',
        accountId: 'bank',
        categoryId: 'group',
        plan: 1234,
      },
    });
    command(
      {
        type: 'execute',
        lineId: 'food',
        amount: 1234,
        source: 'a:bank',
        date: period + '-02',
        complete: true,
      },
      'saved-payment',
    );
    db.exec('COMMIT');
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK');
    db.close();
  }
  prepareHostedDatabase();
  const lock = lockDatabase(path);
  expect(() => lockDatabase(path)).toThrow('instância');
  lock.close();
  const jobs = startBackgroundJobs(path, config);
  try {
    await vi.waitFor(
      () => {
        const read = connect(path);
        try {
          expect(
            read.prepare('SELECT last_cleanup FROM privacy_control').get()?.last_cleanup,
          ).toBeGreaterThan(0);
        } finally {
          read.close();
        }
      },
      { timeout: 6000, interval: 100 },
    );
    expect(jobs.healthy()).toBe(true);
  } finally {
    await jobs.stop();
  }
  const backup = await createBackup(path);
  const recovered = join(root, 'database', 'recovered.sqlite');
  await restoreBackup(backup.path, recovered, path);
  vi.stubEnv('OMEUMES_DB_PATH', recovered);
  migrate(recovered);
  expect(() => checkHostedDatabase(recovered)).toThrow('quarentena');
  db = connect(recovered);
  try {
    reconcile(db, recovered, config.key);
  } finally {
    db.close();
  }
  checkHostedDatabase(recovered);
  db = connect(recovered);
  try {
    const month = readMonth(db, ctx, period).state.months[period];
    expect(realized(month, 'food')).toBe(1234);
    expect(balance(month, 'a:bank')).toBe(8766);
    expect(month.events).toHaveLength(1);
    expect(db.prepare("SELECT status FROM receipts WHERE request_id='saved-payment'").get()?.status).toBe(
      'confirmed',
    );
  } finally {
    db.close();
  }
});

it('hosted-recover reconciles backup without migrating and refuses incompatible backup schema versions', async () => {
  const { path, root } = setup();
  initializeHostedDatabase();
  const backup = await createBackup(path);
  const recoveredOk = join(root, 'database', 'recovered-cli.sqlite');
  const okRun = spawnSync(process.execPath, ['scripts/hosted-recover.mjs', backup.path, recoveredOk], {
    env: process.env,
    encoding: 'utf8',
    windowsHide: true,
  });
  expect(okRun.status, okRun.stderr).toBe(0);
  expect(okRun.stdout).toContain('Reconciliação concluída.');
  vi.stubEnv('OMEUMES_DB_PATH', recoveredOk);
  checkHostedDatabase(recoveredOk);

  // Simula backup válido com versão de esquema anterior (v8)
  const v8BackupPath = join(root, 'backup-v8.sqlite');
  const v8Edit = new DatabaseSync(v8BackupPath);
  try {
    v8Edit.exec('PRAGMA foreign_keys=OFF;');
    for (const step of migrations.slice(0, 8)) v8Edit.exec(step);
    v8Edit.exec(`PRAGMA user_version=8; PRAGMA application_id=${APP_ID}; PRAGMA journal_mode=DELETE;`);
  } finally {
    v8Edit.close();
  }
  const recoveredBad = join(root, 'database', 'recovered-v8.sqlite');
  const badRun = spawnSync(process.execPath, ['scripts/hosted-recover.mjs', v8BackupPath, recoveredBad], {
    env: process.env,
    encoding: 'utf8',
    windowsHide: true,
  });
  expect(badRun.status).not.toBe(0);
  expect(badRun.stderr).toContain('v8');
  const probe = new DatabaseSync(recoveredBad, { readOnly: true });
  expect(probe.prepare('PRAGMA user_version').get()?.user_version).toBe(8);
  probe.close();
});

it('http e identity/route emitem logs JSON estruturados sem PII nem segredos em erros 503', async () => {
  const { path, config } = setup();
  const origin = config.origin;
  initializeHostedDatabase();
  const userId = randomUUID();
  const cookie = randomBytes(32).toString('base64url');
  const now = Date.now();
  const seed = connect(path, 5000);
  seed.exec('BEGIN IMMEDIATE');
  seed
    .prepare(
      "INSERT INTO users(id,first_name,last_name,email,verified,country,adult_at,created) VALUES(?,'Ana','Sintética','ana-503@example.invalid',1,'PT',?,?)",
    )
    .run(userId, now, now);
  seed
    .prepare(
      "INSERT INTO sessions(id,digest,user_id,scope,created,active,expires,remembered,authenticated) VALUES(?,?,?,'account',?,?,?,0,?)",
    )
    .run(randomUUID(), digest(cookie), userId, now, now, now + 3600_000, now);
  seed.exec('COMMIT');
  seed.close();

  // Provoca erro de leitura na base (falta da tabela spaces) com sessão válida e host/origin válidos
  const db = new DatabaseSync(path);
  db.exec('DROP TABLE spaces');
  db.close();
  const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

  const httpRes = await spaceRoute(
    new NextRequest(`${origin}/api/spaces`, {
      headers: {
        host: new URL(origin).host,
        cookie: `__Host-omeumes=${cookie}`,
        'x-account': userId,
      },
    }),
    'spaces',
  );
  expect(httpRes.status).toBe(503);

  const idDb = new DatabaseSync(path);
  idDb.exec('DROP TABLE users');
  idDb.close();
  const idRes = await identityPost(
    new NextRequest(`${origin}/api/identity`, {
      method: 'POST',
      headers: { host: new URL(origin).host, origin, 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'forgot', email: 'sigilo@example.invalid' }),
    }),
  );
  expect(idRes.status).toBe(503);

  const logs = errSpy.mock.calls.map((c) => JSON.parse(String(c[0])));
  expect(logs.some((l) => l.component === 'http' && l.event === 'unhandled_error' && l.status === 503)).toBe(
    true,
  );
  expect(
    logs.some((l) => l.component === 'identity' && l.event === 'unhandled_error' && l.status === 503),
  ).toBe(true);
  expect(errSpy.mock.calls.map((c) => String(c[0])).join('\n')).not.toContain('sigilo@example.invalid');
});
