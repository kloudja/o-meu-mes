const SAFE_CODE = /^[A-Za-z0-9_.-]{1,64}$/;
const SAFE_TEXT_KEYS = ['route', 'kind', 'outcome', 'signal', 'reason'];

/**
 * Extracts a safe, PII-free error code identifier without inspecting error messages or stacks.
 * @param {unknown} error
 * @returns {string}
 */
export function errorCode(error) {
  if (error && typeof error === 'object') {
    const obj = /** @type {{ code?: unknown; errcode?: unknown; cause?: unknown; name?: unknown }} */ (error);
    const cause =
      obj.cause && typeof obj.cause === 'object' ? /** @type {{ code?: unknown }} */ (obj.cause) : null;
    for (const candidate of [obj.code, obj.errcode, cause?.code, obj.name]) {
      if (typeof candidate === 'number' && Number.isFinite(candidate)) return String(candidate);
      if (typeof candidate === 'string') {
        const trimmed = candidate.trim();
        if (SAFE_CODE.test(trimmed)) return trimmed;
      }
    }
  }
  return 'UNKNOWN';
}

/**
 * Sanitizes short static/enum diagnostic text so no email addresses or long free-form strings leak.
 * @param {unknown} value
 * @returns {string | null}
 */
function sanitizeLabel(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, 64);
  if (!trimmed || trimmed.includes('@') || /[\r\n]/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Emits a structured JSON error log strictly free of PII, secrets, bodies, and stack traces.
 * @param {string} component
 * @param {string} event
 * @param {{
 *   route?: string;
 *   kind?: string;
 *   outcome?: string;
 *   signal?: string | null;
 *   reason?: string;
 *   code?: string;
 *   status?: number;
 *   exitCode?: number | null;
 * }} [fields]
 */
export function logError(component, event, fields = {}) {
  /** @type {Record<string, unknown>} */
  const entry = {
    ts: new Date().toISOString(),
    level: 'error',
    component: sanitizeLabel(component) ?? 'unknown',
    event: sanitizeLabel(event) ?? 'unknown',
  };
  if (fields && typeof fields === 'object') {
    if ('code' in fields && fields.code !== undefined) {
      const code = typeof fields.code === 'string' ? fields.code.trim() : '';
      entry.code = SAFE_CODE.test(code) ? code : 'UNKNOWN';
    }
    if ('status' in fields && typeof fields.status === 'number' && Number.isInteger(fields.status)) {
      entry.status = fields.status;
    }
    if ('exitCode' in fields) {
      entry.exitCode =
        typeof fields.exitCode === 'number' && Number.isInteger(fields.exitCode) ? fields.exitCode : null;
    }
    for (const key of SAFE_TEXT_KEYS) {
      if (!(key in fields) || fields[/** @type {keyof typeof fields} */ (key)] === undefined) continue;
      if (key === 'signal' && fields.signal === null) {
        entry.signal = null;
        continue;
      }
      const clean = sanitizeLabel(fields[/** @type {keyof typeof fields} */ (key)]);
      if (clean !== null) entry[key] = clean;
    }
  }
  console.error(JSON.stringify(entry));
}
