import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { inbox } from '../../src/modules/finance/infrastructure/requests';
import { authorizeSpace } from '../../src/modules/spaces/access';
import { createSpace } from '../../src/modules/spaces/schema.mjs';
import { connect, migrate } from '../../src/server/storage.mjs';
import { readJsonSafe } from '../../src/shared/http';

const dirs: string[] = [];
const dbs: DatabaseSync[] = [];

afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
  for (const dir of dirs.splice(0)) {
    const resolved = realpathSync(dir);
    if (dirname(resolved) !== realpathSync(tmpdir()) || !basename(resolved).startsWith('omeumes-test-g4-'))
      throw new Error('Diretório inesperado.');
    rmSync(resolved, { recursive: true, force: true, maxRetries: 5 });
  }
});

describe('readJsonSafe', () => {
  it('lê JSON válido e devolve objeto vazio em 200 sem corpo', async () => {
    const okJson = new Response(JSON.stringify({ ok: true, id: '1' }), { status: 200 });
    await expect(readJsonSafe(okJson)).resolves.toEqual({ ok: true, id: '1' });

    const okEmpty = new Response('', { status: 200 });
    await expect(readJsonSafe(okEmpty)).resolves.toEqual({});
  });

  it('rejeita corpo vazio em erro HTTP e HTML/JSON inválido com mensagem legível', async () => {
    const emptyErr = new Response('', { status: 502 });
    await expect(readJsonSafe(emptyErr, 'Proxy indisponível.')).rejects.toThrow('Proxy indisponível.');

    const htmlErr = new Response('<html><body>502 Bad Gateway</body></html>', { status: 502 });
    await expect(readJsonSafe(htmlErr, 'Erro ao contactar o servidor.')).rejects.toThrow(
      'Erro ao contactar o servidor.',
    );

    const brokenOk = new Response('{not-json', { status: 200 });
    await expect(readJsonSafe(brokenOk)).rejects.toThrow('Não foi possível ler a resposta');
  });
});

describe('requests.inbox resultId', () => {
  it('propaga resultId em consulta individual e na lista de pendentes', () => {
    const dir = mkdtempSync(join(realpathSync(tmpdir()), 'omeumes-test-g4-'));
    dirs.push(dir);
    const path = join(dir, 'test.sqlite');
    migrate(path, undefined, true);
    const db = connect(path, 5000);
    dbs.push(db);

    db.exec('BEGIN IMMEDIATE');
    const userId = 'user-g4';
    db.prepare(
      "INSERT INTO users(id,first_name,last_name,email,verified,country,adult_at,created) VALUES(?,'Ana','Teste','ana-g4@example.invalid',1,'PT',1,1)",
    ).run(userId);
    const space = createSpace(db, userId, 'Espaço G4', 'req-space-g4');
    const ctx = authorizeSpace(db, userId, space.id, 'receipt');
    db.prepare('INSERT INTO months(space_id,period) VALUES(?,?)').run(ctx.spaceId, '2026-11');
    db.prepare(
      "INSERT INTO receipts(space_id,user_id,request_id,period,status,result_id,acknowledged) VALUES(?,?,?,?,'confirmed',?,0)",
    ).run(ctx.spaceId, ctx.userId, 'req-with-result', '2026-11', 'evt-123');
    db.prepare(
      "INSERT INTO receipts(space_id,user_id,request_id,period,status,result_id,acknowledged) VALUES(?,?,?,?,'closed',NULL,0)",
    ).run(ctx.spaceId, ctx.userId, 'req-without-result', '2026-11');
    db.exec('COMMIT');

    expect(inbox(db, ctx, 'req-with-result')).toEqual({
      request: {
        requestId: 'req-with-result',
        period: '2026-11',
        status: 'confirmed',
        resultId: 'evt-123',
      },
    });
    expect(inbox(db, ctx, 'req-without-result')).toEqual({
      request: {
        requestId: 'req-without-result',
        period: '2026-11',
        status: 'closed',
      },
    });
    expect(inbox(db, ctx)).toEqual({
      requests: [
        {
          requestId: 'req-with-result',
          period: '2026-11',
          status: 'confirmed',
          resultId: 'evt-123',
        },
        {
          requestId: 'req-without-result',
          period: '2026-11',
          status: 'closed',
          resultId: null,
        },
      ],
    });
  });
});
