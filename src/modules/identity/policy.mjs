import { isIP } from 'node:net';

const minute = 60_000;
const day = 24 * 60 * minute;

// Durations are milliseconds. No client-supplied deadline participates in a decision.
export const policy = Object.freeze({
  idle: 30 * minute,
  absolute: 12 * 60 * minute,
  rememberedIdle: 7 * day,
  rememberedAbsolute: 30 * day,
  recent: 10 * minute,
  verify: day,
  reset: 30 * minute,
  email: 30 * minute,
  recoverEmail: 30 * minute,
  invite: 7 * day,
  otpWindow: 1,
  otpPeriod: 30,
  recoveryCodes: 8,
  resend: minute,
  attemptWindow: 15 * minute,
  attempts: 12,
  networkAttempts: 180,
  accountNetworkAttempts: 180,
  day,
  dailyMail: 280,
  dailySecurityMail: 80,
  maxDeliveries: 5,
  retry: minute,
  lease: minute,
  transportTimeout: 10_000,
  workerTick: 1000,
  deliveryCheck: 15 * minute,
  deliveryWindow: day,
  maintenanceInterval: 60 * minute,
  refresh: 15_000,
  duplicateWarning: 5 * minute,
  unverifiedRetention: 30 * day,
  operationalRetention: 30 * day,
  auditRetention: 90 * day,
  backupRetention: 30 * day,
  maxOpenPrivacyCases: 10,
  maxPrivacyMessagesPerCase: 50,
  maxOwnedSpaces: 50,
  hashMemory: 19456,
  hashIterations: 2,
  minPassword: 15,
  maxPassword: 256,
});

if (
  Object.entries(policy).some(
    ([name, value]) => !Number.isSafeInteger(value) || value < (name === 'otpWindow' ? 0 : 1),
  ) ||
  policy.idle > policy.absolute ||
  policy.rememberedIdle > policy.rememberedAbsolute ||
  policy.recent > policy.idle ||
  policy.transportTimeout >= policy.lease ||
  policy.dailySecurityMail >= policy.dailyMail ||
  policy.minPassword > policy.maxPassword ||
  policy.otpWindow > 1
) {
  throw new Error('Os prazos ou limites da identidade são inválidos.');
}

/**
 * Normalizes an IPv6 address into 8 lowercase 4-hex-digit groups, returning IPv4-mapped addresses as dotted IPv4.
 * @param {string} address
 */
function normalizeIpv6(address) {
  const expandSide = (part) => {
    if (!part) return [];
    const tokens = part.split(':');
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.includes('.')) {
        const octets = token.split('.').map(Number);
        out.push(((octets[0] << 8) | octets[1]).toString(16).padStart(4, '0'));
        out.push(((octets[2] << 8) | octets[3]).toString(16).padStart(4, '0'));
      } else {
        out.push(token.toLowerCase().padStart(4, '0'));
      }
    }
    return out;
  };
  const doubleColon = address.indexOf('::');
  let groups;
  if (doubleColon === -1) {
    groups = expandSide(address);
  } else {
    const left = expandSide(address.slice(0, doubleColon));
    const right = expandSide(address.slice(doubleColon + 2));
    const missing = 8 - left.length - right.length;
    groups = [...left, ...Array(missing).fill('0000'), ...right];
  }
  if (groups.length === 8 && groups.slice(0, 5).every((g) => g === '0000') && groups[5] === 'ffff') {
    const hi = parseInt(groups[6], 16);
    const lo = parseInt(groups[7], 16);
    return 'ip:' + [(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255].join('.');
  }
  return 'ip6:' + groups.slice(0, 4).join(':') + '::/64';
}

/**
 * Resolves the trusted client network bucket for auth rate limiting.
 * @param {Pick<Headers, 'get'>} headers
 * @param {string | undefined} [runtime]
 * @returns {string}
 */
export function trustedClientNetwork(headers, runtime = process.env.OMEUMES_RUNTIME) {
  if (runtime !== 'hosted') return 'loopback';
  const raw = headers.get('x-client-ip')?.trim() ?? '';
  if (!raw || /[\s,]/.test(raw)) return 'unknown';
  const version = isIP(raw);
  if (version === 4) return 'ip:' + raw;
  if (version === 6) return normalizeIpv6(raw);
  return 'unknown';
}

/** @param {Record<string, string | undefined>} [env] */
export function settings(env = process.env) {
  const key = Buffer.from(env.OMEUMES_AUTH_KEY || '', 'base64');
  if (key.length !== 32 || key.toString('base64') !== env.OMEUMES_AUTH_KEY)
    throw new Error('Chave de identidade inválida.');
  const origin = new URL(env.OMEUMES_AUTH_ORIGIN || 'http://127.0.0.1:3000');
  if (
    origin.origin !== (env.OMEUMES_AUTH_ORIGIN || 'http://127.0.0.1:3000') ||
    !(
      origin.protocol === 'https:' ||
      (origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))
    )
  ) {
    throw new Error('Origem de autenticação inválida.');
  }
  const transport = env.OMEUMES_MAIL_TRANSPORT || 'test';
  const inviteDays = Number(env.OMEUMES_INVITE_DAYS ?? 7);
  if (!Number.isInteger(inviteDays) || inviteDays < 1 || inviteDays > 30)
    throw new Error('O prazo dos convites deve ser entre 1 e 30 dias.');
  if (
    !['brevo', 'test'].includes(transport) ||
    (transport === 'brevo' &&
      (env.OMEUMES_TEST_MODE === '1' ||
        !env.BREVO_API_KEY ||
        !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env.BREVO_SENDER || '') ||
        origin.protocol !== 'https:'))
  ) {
    throw new Error('Configuração de email inválida.');
  }
  return {
    key,
    origin: origin.origin,
    secure: origin.protocol === 'https:',
    transport,
    inviteLifetime: inviteDays * day,
    mailbox: env.OMEUMES_TEST_MODE === '1' && env.OMEUMES_TEST_MAILBOX === '1',
    apiKey: env.BREVO_API_KEY,
    sender: env.BREVO_SENDER,
  };
}
