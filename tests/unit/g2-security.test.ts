import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { executeIdentity } from '../../src/modules/identity/account';
import { identityInput } from '../../src/modules/identity/input';
import { dispatchOne } from '../../src/modules/identity/mail.mjs';
import { policy, settings, trustedClientNetwork } from '../../src/modules/identity/policy.mjs';
import { seal } from '../../src/modules/identity/secrets.mjs';
import { rights } from '../../src/modules/privacy/rights';
import { authorizeSpace } from '../../src/modules/spaces/access';
import { createSpace, SpaceQuotaError } from '../../src/modules/spaces/schema.mjs';
import { persist, retire } from '../../src/modules/finance/infrastructure/state-tables';
import { connect, migrate } from '../../src/server/storage.mjs';

const password = 'Quatro barcos sobre o rio 2026';
const dirs: string[] = [];
const dbs: DatabaseSync[] = [];

function createFixture() {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'omeumes-test-g2-unit-'));
  dirs.push(dir);
  const path = join(dir, 'g2.sqlite');
  migrate(path, undefined, true);
  const db = connect(path, 5000);
  dbs.push(db);
  const config = settings({ OMEUMES_AUTH_KEY: randomBytes(32).toString('base64') });
  return { dir, path, db, config };
}

afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
  vi.unstubAllGlobals();
  for (const dir of dirs.splice(0)) {
    const resolved = realpathSync(dir);
    if (dirname(resolved) !== realpathSync(tmpdir()) || !basename(resolved).startsWith('omeumes-test-g2-unit-'))
      throw new Error('Diretório inesperado.');
    rmSync(resolved, { recursive: true, force: true, maxRetries: 5 });
  }
});

describe('T01: trustedClientNetwork e isolamento per-IP', () => {
  it('resolve IP fidedigno apenas em runtime hosted e ignora X-Forwarded-For', () => {
    const headers = (entries: Record<string, string>) => new Headers(entries);
    expect(
      trustedClientNetwork(
        headers({ 'x-client-ip': '203.0.113.10', 'x-forwarded-for': '198.51.100.1' }),
        undefined,
      ),
    ).toBe('loopback');
    expect(trustedClientNetwork(headers({ 'x-forwarded-for': '198.51.100.1' }), 'hosted')).toBe('unknown');
    expect(
      trustedClientNetwork(
        headers({ 'x-client-ip': '203.0.113.10', 'x-forwarded-for': '198.51.100.1' }),
        'hosted',
      ),
    ).toBe('ip:203.0.113.10');
    expect(trustedClientNetwork(headers({ 'x-client-ip': '::ffff:203.0.113.10' }), 'hosted')).toBe(
      'ip:203.0.113.10',
    );
    expect(trustedClientNetwork(headers({ 'x-client-ip': '2001:db8:1:2:3:4:5:6' }), 'hosted')).toBe(
      'ip6:2001:0db8:0001:0002::/64',
    );
    expect(trustedClientNetwork(headers({ 'x-client-ip': '2001:db8:1:2:aa:bb::1' }), 'hosted')).toBe(
      'ip6:2001:0db8:0001:0002::/64',
    );
    expect(trustedClientNetwork(headers({ 'x-client-ip': '203.0.113.10, 198.51.100.9' }), 'hosted')).toBe(
      'unknown',
    );
    expect(trustedClientNetwork(headers({ 'x-client-ip': 'not-an-ip' }), 'hosted')).toBe('unknown');
  });

  it('isola rate-limit por IP e separa ações autenticadas do flood público', async () => {
    const { db, path, config } = createFixture();
    const now = 1_800_000_000_000;
    await executeIdentity(
      db,
      config,
      identityInput.parse({
        action: 'register',
        firstName: 'Ana',
        lastName: 'Teste',
        country: 'PT',
        adult: true,
        terms: 'dev-2',
        email: 'ana@example.invalid',
        password,
      }),
      '',
      now,
      null,
      'ip:198.51.100.1',
    );
    let verifyToken = '';
    await dispatchOne(
      path,
      config,
      async (_job, _cfg, msg) => {
        verifyToken =
          new URLSearchParams(new URL(msg.text.match(/http[^\s]+/)![0]).hash.slice(1)).values().next().value ??
          '';
        return { status: 'delivered' };
      },
      now,
    );
    await executeIdentity(
      db,
      config,
      identityInput.parse({ action: 'verify', token: verifyToken, password }),
      '',
      now,
      null,
      'ip:198.51.100.1',
    );
    const cookie = (
      await executeIdentity(
        db,
        config,
        identityInput.parse({ action: 'login', email: 'ana@example.invalid', password }),
        '',
        now,
        null,
        'ip:198.51.100.1',
      )
    ).cookie!;

    for (let i = 0; i < policy.networkAttempts; i++) {
      await executeIdentity(
        db,
        config,
        identityInput.parse({ action: 'forgot', email: `flood-${i}@example.invalid` }),
        '',
        now,
        null,
        'ip:198.51.100.5',
      );
    }
    await expect(
      executeIdentity(
        db,
        config,
        identityInput.parse({ action: 'forgot', email: 'flood-extra@example.invalid' }),
        '',
        now,
        null,
        'ip:198.51.100.5',
      ),
    ).rejects.toMatchObject({ status: 429 });

    // Outro IP continua operacional, e o sujeito rejeitado pelo flood de rede não teve a sua quota debitada
    await expect(
      executeIdentity(
        db,
        config,
        identityInput.parse({ action: 'forgot', email: 'flood-extra@example.invalid' }),
        '',
        now,
        null,
        'ip:198.51.100.99',
      ),
    ).resolves.toMatchObject({ message: expect.any(String) });
    for (let i = 0; i < policy.attempts - 1; i++) {
      await executeIdentity(
        db,
        config,
        identityInput.parse({ action: 'forgot', email: 'flood-extra@example.invalid' }),
        '',
        now,
        null,
        'ip:198.51.100.99',
      );
    }
    await expect(
      executeIdentity(
        db,
        config,
        identityInput.parse({ action: 'forgot', email: 'flood-extra@example.invalid' }),
        '',
        now,
        null,
        'ip:198.51.100.99',
      ),
    ).rejects.toMatchObject({ status: 429 });

    // Ação autenticada no mesmo IP não fica bloqueada pelo flood público
    await expect(
      executeIdentity(
        db,
        config,
        identityInput.parse({ action: 'interfaceLocale', locale: 'pt-PT' }),
        cookie,
        now,
        null,
        'ip:198.51.100.5',
      ),
    ).resolves.toMatchObject({ message: expect.any(String) });

    // Pedido autenticado sem sessão consome apenas o balde público já esgotado
    await expect(
      executeIdentity(
        db,
        config,
        identityInput.parse({ action: 'reauth', password }),
        '',
        now,
        null,
        'ip:198.51.100.5',
      ),
    ).rejects.toMatchObject({ status: 429 });
  });
});

describe('T01: partição de quota dailyMail', () => {
  it('reserva quota exclusiva para emails de segurança mesmo após esgotar quota de verify', async () => {
    const { db, path, config } = createFixture();
    const now = 1_800_000_000_000;
    const verifyUserId = randomUUID();
    const verifiedUserId = randomUUID();
    db.exec('BEGIN IMMEDIATE');
    db.prepare(
      "INSERT INTO users(id,first_name,last_name,email,verified,country,adult_at,created) VALUES(?,'U','Um','u1@example.invalid',0,'PT',?,?)",
    ).run(verifyUserId, now, now);
    db.prepare(
      "INSERT INTO users(id,first_name,last_name,email,verified,country,adult_at,created) VALUES(?,'V','Dois','v2@example.invalid',1,'PT',?,?)",
    ).run(verifiedUserId, now, now);
    db.prepare('INSERT INTO credentials(user_id,password_hash) VALUES(?,?),(?,?)').run(
      verifyUserId,
      'h1',
      verifiedUserId,
      'h2',
    );
    const verifyQuota = policy.dailyMail - policy.dailySecurityMail;
    db.prepare('INSERT INTO auth_limits VALUES(?,?,?),(?,?,?)').run(
      'daily-mail',
      now,
      verifyQuota,
      'daily-mail-verify',
      now,
      verifyQuota,
    );
    db.exec('COMMIT');

    await executeIdentity(
      db,
      config,
      identityInput.parse({ action: 'login', email: 'u1@example.invalid', password: 'wrong' }),
      '',
      now,
    ).catch(() => undefined);
    // Colocar job de verify diretamente para testar defer por quota verify
    db.prepare(
      "INSERT INTO mail_jobs(id,user_id,kind,payload,locale,status,available,created,priority) VALUES(?,?,'verify',?,'pt-PT','pending',?,?,1)",
    ).run('verify-job', verifyUserId, '{}', now, now);

    const sent = vi.fn(async () => ({ status: 'accepted', providerId: 'm1' }));
    await dispatchOne(path, config, sent, now);
    expect(sent).not.toHaveBeenCalled();
    expect(db.prepare('SELECT status FROM mail_jobs WHERE id=?').get('verify-job')?.status).toBe('deferred');

    // Pedido forgot para conta verificada cria reset com prioridade 0 e envia pela fatia de segurança
    await executeIdentity(
      db,
      config,
      identityInput.parse({ action: 'forgot', email: 'v2@example.invalid' }),
      '',
      now,
    );
    await dispatchOne(path, config, sent, now);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(db.prepare("SELECT status FROM mail_jobs WHERE kind='reset'").get()?.status).toBe('accepted');
  });

  it('alinha a janela de daily-mail-verify à janela global daily-mail', async () => {
    const { db, path, config } = createFixture();
    const t0 = 1_800_000_000_000;
    const verifyUserId = randomUUID();
    const verifiedUserId = randomUUID();
    db.exec('BEGIN IMMEDIATE');
    db.prepare(
      "INSERT INTO users(id,first_name,last_name,email,verified,country,adult_at,created) VALUES(?,'U','Um','u1@example.invalid',0,'PT',?,?)",
    ).run(verifyUserId, t0, t0);
    db.prepare(
      "INSERT INTO users(id,first_name,last_name,email,verified,country,adult_at,created) VALUES(?,'V','Dois','v2@example.invalid',1,'PT',?,?)",
    ).run(verifiedUserId, t0, t0);
    db.prepare('INSERT INTO credentials(user_id,password_hash) VALUES(?,?),(?,?)').run(
      verifyUserId,
      'h1',
      verifiedUserId,
      'h2',
    );
    // Segurança iniciou a janela em t=0; verify iniciou 12h depois (t=12h) e enviou 150.
    // Em t=24h+1 a janela global renova; um verify em t=25h tem de ficar ligado a globalStarted=24h+1.
    const t24 = t0 + policy.day + 1;
    db.prepare('INSERT INTO auth_limits VALUES(?,?,?),(?,?,?)').run(
      'daily-mail',
      t24,
      1,
      'daily-mail-verify',
      t0 + 12 * 3_600_000,
      150,
    );
    db.exec('COMMIT');

    const sent = vi.fn(async () => ({ status: 'accepted', providerId: 'm1' }));
    const verifyQuota = policy.dailyMail - policy.dailySecurityMail;
    const sealed = (id: string) =>
      seal(config.key, 'mail:' + id, JSON.stringify({ to: 'u1@example.invalid', token: '' }));
    db.prepare(
      "INSERT INTO mail_jobs(id,user_id,kind,payload,locale,status,available,created,priority) VALUES(?,?,'verify',?,'pt-PT','pending',?,?,1)",
    ).run('v-reset-align', verifyUserId, sealed('v-reset-align'), t24 + 3_600_000, t24 + 3_600_000);
    await dispatchOne(path, config, sent, t24 + 3_600_000);
    expect(sent).toHaveBeenCalledTimes(1);
    const verifyRow = db.prepare('SELECT started,count FROM auth_limits WHERE id=?').get('daily-mail-verify');
    expect(verifyRow).toEqual({ started: t24, count: 1 });

    // Se já houve verifyQuota envios nesta janela global alinhada, outro verify é adiado até t24 + day
    db.prepare('INSERT OR REPLACE INTO auth_limits VALUES(?,?,?)').run('daily-mail-verify', t24, verifyQuota);
    db.prepare(
      "INSERT INTO mail_jobs(id,user_id,kind,payload,locale,status,available,created,priority) VALUES(?,?,'verify',?,'pt-PT','pending',?,?,1)",
    ).run('v-capped', verifyUserId, sealed('v-capped'), t24 + 7_200_000, t24 + 7_200_000);
    await dispatchOne(path, config, sent, t24 + 7_200_000);
    expect(db.prepare('SELECT status,available FROM mail_jobs WHERE id=?').get('v-capped')).toEqual({
      status: 'deferred',
      available: t24 + policy.day,
    });
  });
});

describe('T02: retire() atómico e quotas', () => {
  it('retire() usa o mesmo timestamp em ModifiedAt e DeletedAt', () => {
    const { db } = createFixture();
    const now = Date.now();
    const userId = randomUUID();
    db.exec('BEGIN IMMEDIATE');
    db.prepare(
      "INSERT INTO users(id,first_name,last_name,email,verified,country,adult_at,created) VALUES(?,'Ana','Teste','r@example.invalid',1,'PT',?,?)",
    ).run(userId, now, now);
    const space = createSpace(db, userId, 'Espaço', randomUUID());
    const ctx = authorizeSpace(db, userId, String(space.id), 'write');
    persist(db, ctx, {
      accounts: [{ id: 'a1', name: 'Banco A', color: '#112233', restricted: false }],
      categories: [],
      reserves: [],
      base: [{ id: 'b1', name: 'Linha', kind: 'expense', accountId: 'a1', categoryId: '', plan: 1000 }],
      recurring: [],
      selected: '',
      months: {},
      requests: {},
    });
    for (let i = 0; i < 10; i++) {
      const id = 'b-extra-' + i;
      persist(db, ctx, {
        accounts: [{ id: 'a1', name: 'Banco A', color: '#112233', restricted: false }],
        categories: [],
        reserves: [],
        base: [{ id, name: 'Linha ' + i, kind: 'expense', accountId: 'a1', categoryId: '', plan: 1000 }],
        recurring: [],
        selected: '',
        months: {},
        requests: {},
      });
      retire(db, ctx, 'base_lines', 'id', id);
      const row = db
        .prepare('SELECT IsDeleted,ModifiedAt,DeletedAt FROM base_lines WHERE space_id=? AND id=?')
        .get(space.id, id);
      expect(row?.IsDeleted).toBe(1);
      expect(row?.ModifiedAt).toBe(row?.DeletedAt);
    }
    db.exec('COMMIT');
  });

  it('impõe quotas em privacy_cases, privacy_messages do titular e createSpace preservando idempotência', () => {
    const { db, config } = createFixture();
    const now = Date.now();
    const user = randomUUID();
    const handler = randomUUID();
    process.env.OMEUMES_RIGHTS_HANDLER = handler;
    db.exec('BEGIN IMMEDIATE');
    db.prepare(
      "INSERT INTO users(id,first_name,last_name,email,verified,country,adult_at,created) VALUES(?,'Titular','A','t@example.invalid',1,'PT',?,?),(?,'Operador','B','op@example.invalid',1,'PT',?,?)",
    ).run(user, now, now, handler, now, now);
    db.prepare('INSERT INTO credentials(user_id,password_hash,totp) VALUES(?,?,NULL),(?,?,?)').run(
      user,
      'h1',
      handler,
      'h2',
      'totp',
    );
    for (let i = 0; i < policy.maxOpenPrivacyCases; i++) {
      rights(db, user, false, { action: 'submit', text: `Pedido ${i}` }, now + i, config.key);
    }
    expect(() => rights(db, user, false, { action: 'submit', text: 'Excesso' }, now + 100, config.key)).toThrow(
      /limite/,
    );
    const caseId = String(db.prepare('SELECT id FROM privacy_cases WHERE subject=? LIMIT 1').get(user)!.id);
    // Já existe 1 mensagem ('Titular') criada pelo submit
    for (let i = 1; i < policy.maxPrivacyMessagesPerCase; i++) {
      rights(db, user, false, { action: 'reply', id: caseId, text: `Resposta ${i}` }, now + i, config.key);
    }
    expect(() =>
      rights(db, user, false, { action: 'reply', id: caseId, text: 'Extra' }, now + 500, config.key),
    ).toThrow(/limite/);
    // Operador continua a poder responder mesmo após o titular atingir a quota
    expect(() =>
      rights(db, handler, true, { action: 'clarify', id: caseId, text: 'Esclarecimento' }, now + 501, config.key),
    ).not.toThrow();

    let lastRequestId = '';
    for (let i = 0; i < policy.maxOwnedSpaces; i++) {
      lastRequestId = randomUUID();
      createSpace(db, user, `Espaço ${i}`, lastRequestId, now);
    }
    expect(() => createSpace(db, user, 'Espaço extra', randomUUID(), now)).toThrow(SpaceQuotaError);
    // Replay idempotente do último pedido continua a funcionar no limite
    expect(createSpace(db, user, `Espaço ${policy.maxOwnedSpaces - 1}`, lastRequestId, now).name).toBe(
      `Espaço ${policy.maxOwnedSpaces - 1}`,
    );
    db.exec('COMMIT');
    delete process.env.OMEUMES_RIGHTS_HANDLER;
  });
});
