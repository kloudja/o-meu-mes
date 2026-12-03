import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { NextRequest } from 'next/server';
import { TOTP } from 'otpauth';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { executeIdentity } from '../../src/modules/identity/account';
import { identityInput } from '../../src/modules/identity/input';
import { dispatchOne } from '../../src/modules/identity/mail.mjs';
import { policy, settings } from '../../src/modules/identity/policy.mjs';
import { createSpace } from '../../src/modules/spaces/schema.mjs';
import { sharingInput } from '../../src/modules/spaces/sharing';
import { config as proxyConfig, proxy } from '../../src/proxy';
import { startBackgroundJobs } from '../../src/server/background-jobs.mjs';
import { errorCode, logError } from '../../src/server/log.mjs';
import { connect, migrate } from '../../src/server/storage.mjs';

const passwordA = 'Primeira frase longa de ensaio 2026';
const passwordB = 'Segunda frase longa de ensaio 2026';
const dirs: string[] = [];
const dbs: DatabaseSync[] = [];

function createFixture() {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'omeumes-test-g3-unit-'));
  dirs.push(dir);
  const path = join(dir, 'g3.sqlite');
  migrate(path, undefined, true);
  const db = connect(path, 5000);
  dbs.push(db);
  const config = settings({
    OMEUMES_AUTH_KEY: randomBytes(32).toString('base64'),
    OMEUMES_AUTH_ORIGIN: 'https://omeumes.example.invalid',
  });
  return { dir, path, db, config };
}

afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const dir of dirs.splice(0)) {
    const resolved = realpathSync(dir);
    if (dirname(resolved) !== realpathSync(tmpdir()) || !basename(resolved).startsWith('omeumes-test-g3-unit-'))
      throw new Error('Diretório inesperado.');
    rmSync(resolved, { recursive: true, force: true, maxRetries: 5 });
  }
});

describe('T07: Brevo resilience, idempotencyKey e logging sem PII', () => {
  it('protege polling Brevo contra falha de rede, HTTP 500 e JSON inválido sem bloquear manutenção', async () => {
    const { path, db, config } = createFixture();
    const brevoConfig = {
      ...config,
      transport: 'brevo',
      apiKey: 'secret-brevo-key',
      sender: 'noreply@example.invalid',
    };
    const now = 1_800_000_000_000;
    await executeIdentity(
      db,
      brevoConfig,
      identityInput.parse({
        action: 'register',
        firstName: 'Ana',
        lastName: 'Teste',
        country: 'PT',
        adult: true,
        terms: 'dev-2',
        email: 'ana@example.invalid',
        password: passwordA,
      }),
      '',
      now,
    );
    await dispatchOne(path, brevoConfig, async () => ({ status: 'accepted', providerId: 'prov-123' }), now);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    // 1. Falha de rede
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('ana@example.invalid'), { code: 'ECONNRESET' }));
    expect(await dispatchOne(path, brevoConfig, undefined, now + policy.deliveryCheck)).toBe(true);

    // 2. HTTP 500
    fetchMock.mockResolvedValueOnce(new Response('erro interno', { status: 500 }));
    expect(await dispatchOne(path, brevoConfig, undefined, now + policy.deliveryCheck * 2)).toBe(true);

    // 3. JSON inválido
    fetchMock.mockResolvedValueOnce(new Response('{bad-json', { status: 200 }));
    expect(await dispatchOne(path, brevoConfig, undefined, now + policy.deliveryCheck * 3)).toBe(true);

    expect(db.prepare('SELECT status FROM mail_jobs').get()?.status).toBe('accepted');
    const logs = errSpy.mock.calls.map((c) => JSON.parse(String(c[0])));
    expect(logs.map((l) => l.event)).toEqual([
      'brevo_statistics_error',
      'brevo_statistics_http_error',
      'brevo_statistics_error',
    ]);
    const serialized = errSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(serialized).not.toContain('ana@example.invalid');
    expect(serialized).not.toContain('secret-brevo-key');
  });

  it('mantém background-jobs saudável e executa limpeza mesmo com falha na API de estatísticas Brevo', async () => {
    const { path, db, config } = createFixture();
    const brevoConfig = {
      ...config,
      transport: 'brevo',
      apiKey: 'secret-brevo-key',
      sender: 'noreply@example.invalid',
    };
    const now = Date.now();
    await executeIdentity(
      db,
      brevoConfig,
      identityInput.parse({
        action: 'register',
        firstName: 'Ana',
        lastName: 'Worker',
        country: 'PT',
        adult: true,
        terms: 'dev-2',
        email: 'worker@example.invalid',
        password: passwordA,
      }),
      '',
      now,
    );
    await dispatchOne(path, brevoConfig, async () => ({ status: 'accepted', providerId: 'prov-worker' }), now);
    db.prepare('UPDATE mail_jobs SET available=0').run();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('brevo down')));

    const jobs = startBackgroundJobs(path, brevoConfig);
    try {
      await vi.waitFor(
        () => {
          expect(db.prepare('SELECT last_cleanup FROM privacy_control').get()?.last_cleanup).toBeGreaterThan(0);
          expect(jobs.healthy()).toBe(true);
        },
        { timeout: 4000, interval: 100 },
      );
    } finally {
      await jobs.stop();
    }
  });

  it('conserva idempotencyKey em retries do mesmo token e roda quando o token expira', async () => {
    const { path, db, config } = createFixture();
    const brevoConfig = {
      ...config,
      transport: 'brevo',
      apiKey: 'secret-brevo-key',
      sender: 'noreply@example.invalid',
    };
    let now = 1_800_000_000_000;
    await executeIdentity(
      db,
      brevoConfig,
      identityInput.parse({
        action: 'register',
        firstName: 'Ana',
        lastName: 'Token',
        country: 'PT',
        adult: true,
        terms: 'dev-2',
        email: 'token@example.invalid',
        password: passwordA,
      }),
      '',
      now,
    );

    const seenKeys: string[] = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body ?? '{}')) as { headers?: { idempotencyKey?: string } };
      seenKeys.push(String(payload.headers?.idempotencyKey ?? ''));
      if (seenKeys.length < 3) return new Response('{}', { status: 429 });
      return Response.json({ messageId: 'brevo-ok' }, { status: 201 });
    });
    vi.stubGlobal('fetch', fetchMock);

    // Tentativa 1: falha transitória 429
    await dispatchOne(path, brevoConfig, undefined, now);
    // Tentativa 2 (antes da expiração): mesmo token -> mesmo idempotencyKey
    now += policy.retry;
    await dispatchOne(path, brevoConfig, undefined, now);
    // Tentativa 3 (após expiração do desafio): novo token -> novo idempotencyKey
    now += policy.verify + 1;
    await dispatchOne(path, brevoConfig, undefined, now);

    expect(seenKeys).toHaveLength(3);
    expect(seenKeys[0]).toBeTruthy();
    expect(seenKeys[1]).toBe(seenKeys[0]);
    expect(seenKeys[2]).not.toBe(seenKeys[0]);
    expect(db.prepare('SELECT status FROM mail_jobs').get()?.status).toBe('accepted');
  });

  it('sanitiza errorCode e restringe logError a campos sem PII nem segredos', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(errorCode(new Error('segredo@example.invalid token=xyz'))).toBe('Error');
    expect(errorCode(Object.assign(new Error('leak'), { code: 'SQLITE_BUSY' }))).toBe('SQLITE_BUSY');
    expect(errorCode({ cause: { code: 'ETIMEDOUT' } })).toBe('ETIMEDOUT');
    expect(errorCode({ code: 'invalid code @ leak' })).toBe('UNKNOWN');

    logError('http', 'unhandled_error', {
      route: 'state',
      status: 503,
      code: 'SQLITE_BUSY',
      email: 'leak@example.invalid',
      token: 'secret-token',
    } as Record<string, unknown>);
    const logged = JSON.parse(String(errSpy.mock.calls[0][0]));
    expect(logged).toMatchObject({
      level: 'error',
      component: 'http',
      event: 'unhandled_error',
      route: 'state',
      status: 503,
      code: 'SQLITE_BUSY',
    });
    expect(logged).not.toHaveProperty('email');
    expect(logged).not.toHaveProperty('token');
  });
});

describe('T09: Squatting não verificado, CSP global e paridade cancelProposal/cancelTransfer', () => {
  it('substitui conta não verificada após expiração do desafio sem permitir sobrescrever contas ativas ou verificadas', async () => {
    const { path, db, config } = createFixture();
    const email = 'squat@example.invalid';
    let now = 1_800_000_000_000;
    const expectedMsg =
      'Se o registo for novo, receberás uma ligação de confirmação. Podes entrar para consultar o estado.';

    const firstRes = await executeIdentity(
      db,
      config,
      identityInput.parse({
        action: 'register',
        firstName: 'Primeiro',
        lastName: 'Registo',
        country: 'PT',
        adult: true,
        terms: 'dev-2',
        email,
        password: passwordA,
      }),
      '',
      now,
    );
    expect(firstRes.message).toBe(expectedMsg);
    const firstUserId = String(db.prepare('SELECT id FROM users WHERE email=?').get(email)!.id);

    // Enquanto o desafio de verificação está ativo, não substitui
    const blockedRes = await executeIdentity(
      db,
      config,
      identityInput.parse({
        action: 'register',
        firstName: 'Segundo',
        lastName: 'Registo',
        country: 'PT',
        adult: true,
        terms: 'dev-2',
        email,
        password: passwordB,
      }),
      '',
      now + 1000,
    );
    expect(blockedRes.message).toBe(expectedMsg);
    expect(String(db.prepare('SELECT id FROM users WHERE email=?').get(email)!.id)).toBe(firstUserId);

    // Após expirar o desafio de verificação, substitui atomicamente mantendo resposta genérica
    now += policy.verify + 1;
    const replacedRes = await executeIdentity(
      db,
      config,
      identityInput.parse({
        action: 'register',
        firstName: 'Legítimo',
        lastName: 'Titular',
        country: 'PT',
        adult: true,
        terms: 'dev-2',
        email,
        password: passwordB,
      }),
      '',
      now,
    );
    expect(replacedRes.message).toBe(expectedMsg);
    const users = db.prepare('SELECT id,first_name,verified FROM users WHERE email=?').all(email);
    expect(users).toHaveLength(1);
    expect(users[0].id).not.toBe(firstUserId);
    expect(users[0].first_name).toBe('Legítimo');

    // Extrai o novo token e confirma com passwordB
    let verifyToken = '';
    while (
      await dispatchOne(
        path,
        config,
        async (job, _cfg, msg) => {
          if (job.kind === 'verify') {
            verifyToken =
              new URLSearchParams(new URL(msg.text.match(/http[^\s]+/)![0]).hash.slice(1)).values().next()
                .value ?? '';
          }
          return { status: 'delivered' };
        },
        now,
      )
    ) {
      // drain
    }
    expect(verifyToken).toBeTruthy();
    await expect(
      executeIdentity(db, config, identityInput.parse({ action: 'verify', token: verifyToken, password: passwordA }), '', now),
    ).rejects.toThrow();
    await executeIdentity(
      db,
      config,
      identityInput.parse({ action: 'verify', token: verifyToken, password: passwordB }),
      '',
      now,
    );
    expect(db.prepare('SELECT verified FROM users WHERE email=?').get(email)?.verified).toBe(1);

    // Conta já verificada nunca é substituída mesmo muito depois
    const verifiedRes = await executeIdentity(
      db,
      config,
      identityInput.parse({
        action: 'register',
        firstName: 'Invasor',
        lastName: 'Teste',
        country: 'PT',
        adult: true,
        terms: 'dev-2',
        email,
        password: passwordA,
      }),
      '',
      now + policy.unverifiedRetention + 1,
    );
    expect(verifiedRes.message).toBe(expectedMsg);
    expect(db.prepare('SELECT first_name FROM users WHERE email=?').get(email)?.first_name).toBe('Legítimo');
  });

  it('proxy aplica CSP restritiva em /api/*, páginas e 404s, e exclui /_next/static/*', () => {
    const apiRes = proxy(new NextRequest('https://omeumes.example.invalid/api/identity'));
    expect(apiRes.headers.get('content-security-policy')).toBe(
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    expect(apiRes.headers.get('cache-control')).toBe('private, no-store');

    for (const path of ['/', '/privacidade', '/rota-inexistente']) {
      const pageRes = proxy(new NextRequest('https://omeumes.example.invalid' + path));
      const csp = pageRes.headers.get('content-security-policy') ?? '';
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("'nonce-");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(pageRes.headers.get('x-content-type-options')).toBe('nosniff');
    }

    const pattern = new RegExp('^' + proxyConfig.matcher[0].replace('/', '\\/') + '$');
    expect(pattern.test('/')).toBe(true);
    expect(pattern.test('/privacidade')).toBe(true);
    expect(pattern.test('/api/state')).toBe(true);
    expect(pattern.test('/nao-existe')).toBe(true);
    expect(pattern.test('/_next/static/chunks/main.js')).toBe(false);
    expect(pattern.test('/_next/image')).toBe(false);
    expect(pattern.test('/favicon.ico')).toBe(false);
  });

  it('recusa cancelTransfer em /api/sharing e exige palavra-passe + MFA em cancelProposal', async () => {
    expect(sharingInput.safeParse({ action: 'cancelTransfer', id: randomUUID() }).success).toBe(false);

    const { path, db, config } = createFixture();
    let now = 1_800_000_000_000;
    const registerUser = async (email: string) => {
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
          email,
          password: passwordA,
        }),
        '',
        now,
      );
      let token = '';
      await dispatchOne(
        path,
        config,
        async (_job, _cfg, msg) => {
          token =
            new URLSearchParams(new URL(msg.text.match(/http[^\s]+/)![0]).hash.slice(1)).values().next()
              .value ?? '';
          return { status: 'delivered' };
        },
        now,
      );
      await executeIdentity(db, config, identityInput.parse({ action: 'verify', token, password: passwordA }), '', now);
      const id = String(db.prepare('SELECT id FROM users WHERE email=?').get(email)!.id);
      const login = await executeIdentity(db, config, identityInput.parse({ action: 'login', email, password: passwordA }), '', now);
      return { id, cookie: login.cookie! };
    };

    const owner = await registerUser('owner@example.invalid');
    const member = await registerUser('member@example.invalid');
    db.exec('BEGIN IMMEDIATE');
    const space = createSpace(db, owner.id, 'Espaço', randomUUID(), now);
    db.prepare("INSERT INTO memberships(space_id,user_id,role) VALUES(?,?,'editor')").run(space.id, member.id);
    db.exec('COMMIT');

    // Ativa MFA no proprietário
    const enroll = await executeIdentity(
      db,
      config,
      identityInput.parse({ action: 'enroll', password: passwordA }),
      owner.cookie,
      now,
      owner.id,
    );
    now += 30_000;
    const activated = await executeIdentity(
      db,
      config,
      identityInput.parse({ action: 'activate', otp: new TOTP({ secret: enroll.secret! }).generate({ timestamp: now }) }),
      owner.cookie,
      now,
      owner.id,
    );
    owner.cookie = activated.cookie!;

    now += 30_000;
    await executeIdentity(
      db,
      config,
      identityInput.parse({
        action: 'proposeTransfer',
        spaceId: String(space.id),
        memberId: member.id,
        password: passwordA,
        otp: new TOTP({ secret: enroll.secret! }).generate({ timestamp: now }),
      }),
      owner.cookie,
      now,
      owner.id,
    );

    // Sem OTP falha
    await expect(
      executeIdentity(
        db,
        config,
        identityInput.parse({ action: 'cancelProposal', spaceId: String(space.id), password: passwordA }),
        owner.cookie,
        now,
        owner.id,
      ),
    ).rejects.toThrow(/autenticador/);

    const transferId = String(
      db.prepare("SELECT id FROM ownership_transfers WHERE space_id=? AND status='pending'").get(space.id)?.id,
    );

    // transferId diferente do pendente devolve 409 sem cancelar a proposta ativa
    now += 30_000;
    await expect(
      executeIdentity(
        db,
        config,
        identityInput.parse({
          action: 'cancelProposal',
          spaceId: String(space.id),
          transferId: randomUUID(),
          password: passwordA,
          otp: new TOTP({ secret: enroll.secret! }).generate({ timestamp: now }),
        }),
        owner.cookie,
        now,
        owner.id,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(db.prepare('SELECT status FROM ownership_transfers WHERE id=?').get(transferId)?.status).toBe('pending');

    // Com OTP válido e transferId exato cancela
    now += 30_000;
    const cancelled = await executeIdentity(
      db,
      config,
      identityInput.parse({
        action: 'cancelProposal',
        spaceId: String(space.id),
        transferId,
        password: passwordA,
        otp: new TOTP({ secret: enroll.secret! }).generate({ timestamp: now }),
      }),
      owner.cookie,
      now,
      owner.id,
    );
    expect(cancelled.message).toBe('Proposta cancelada.');

    // Repetição (sem proposta pendente) devolve 409
    await expect(
      executeIdentity(
        db,
        config,
        identityInput.parse({
          action: 'cancelProposal',
          spaceId: String(space.id),
          password: passwordA,
          otp: new TOTP({ secret: enroll.secret! }).generate({ timestamp: now + 30_000 }),
        }),
        owner.cookie,
        now + 30_000,
        owner.id,
      ),
    ).rejects.toMatchObject({ status: 409 });
  });
});
