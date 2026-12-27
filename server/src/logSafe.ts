/**
 * Database errors reduced to a code and a description written here. An error's own message, detail
 * and stack can hold host names, account names, connection details or query values, so none is logged.
 */
const BY_CODE = new Map([
  // Node and TLS
  ['ENOTFOUND', 'database host name not found'],
  ['EAI_AGAIN', 'database host name lookup failed'],
  ['ECONNREFUSED', 'connection refused'],
  ['ECONNRESET', 'connection reset'],
  ['ETIMEDOUT', 'network timeout'],
  ['ENETUNREACH', 'network unreachable'],
  ['EHOSTUNREACH', 'host unreachable'],
  ['EPIPE', 'connection closed while writing'],
  ['SELF_SIGNED_CERT_IN_CHAIN', 'TLS certificate not trusted'],
  ['DEPTH_ZERO_SELF_SIGNED_CERT', 'TLS certificate not trusted'],
  ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'TLS certificate not trusted'],
  ['CERT_HAS_EXPIRED', 'TLS certificate expired'],
  ['ERR_TLS_CERT_ALTNAME_INVALID', 'TLS certificate does not match the host'],
  // SQLSTATE
  ['23503', 'foreign key violation'],
  ['23505', 'unique violation'],
  ['23514', 'check constraint violation'],
  ['25P03', 'ended for being idle in a transaction'],
  ['28000', 'authorization rejected'],
  ['28P01', 'password authentication failed'],
  ['3D000', 'database does not exist'],
  ['40P01', 'deadlock'],
  ['42501', 'insufficient privilege'],
  ['42703', 'column does not exist'],
  ['42804', 'data type mismatch'],
  ['42809', 'wrong object type'],
  ['42830', 'invalid foreign key'],
  ['42P01', 'table does not exist'],
  ['53300', 'too many connections'],
  ['55P03', 'lock timeout'],
  ['57014', 'statement timeout or cancelled'],
  ['57P01', 'connection ended by the server'],
  ['XX000', 'server or pooler internal error'],
]);

/** The first two characters of a SQLSTATE name its class. */
const BY_CLASS = new Map([
  ['08', 'connection error'],
  ['22', 'invalid data'],
  ['23', 'integrity constraint violation'],
  ['28', 'authorization rejected'],
  ['42', 'syntax or access rule error'],
  ['53', 'insufficient resources'],
  ['57', 'stopped by the server'],
]);

/** `pg` gives these no code. Only an exact match counts. */
const BY_MESSAGE = new Map([
  ['Query read timeout', 'query read timeout'],
  ['timeout exceeded when trying to connect', 'connection timed out'],
  ['Connection terminated due to connection timeout', 'connection timed out'],
  ['Connection terminated unexpectedly', 'connection closed unexpectedly'],
  ['Connection terminated', 'connection closed'],
]);

export function describeDbError(err: unknown): string {
  const { code, message } = (typeof err === 'object' && err ? err : {}) as { code?: unknown; message?: unknown };
  // A code is printed only if it is listed above or shaped like a SQLSTATE
  const safe = typeof code === 'string' && (BY_CODE.has(code) || /^[0-9A-Z]{5}$/.test(code)) ? code : undefined;
  const description =
    (safe && (BY_CODE.get(safe) ?? BY_CLASS.get(safe.slice(0, 2)))) ??
    (typeof message === 'string' ? BY_MESSAGE.get(message) : undefined) ??
    'unrecognised error';
  return `code=${safe ?? 'none'}: ${description}`;
}
