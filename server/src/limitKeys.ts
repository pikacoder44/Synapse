/** What rate limits count by. */

/** One IPv6 customer holds a whole /64, so the address within it is not counted. */
export function clientKey(ip: string | undefined): string {
  return prefix(ip, 4);
}

/** The /48 around an IPv6 address: one allocation holds 65536 /64s. IPv4 stays the address. */
export function networkKey(ip: string | undefined): string {
  return prefix(ip, 3);
}

function prefix(ip: string | undefined, length: 3 | 4): string {
  if (!ip) return 'unknown';
  if (!ip.includes(':') || ip.includes('.')) return ip; // IPv4, mapped included
  const [head, tail] = ip.split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const groups = tail === undefined ? start : [...start, ...Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end];
  return `${groups.slice(0, length).map((g) => parseInt(g, 16).toString(16)).join(':')}::/${length * 16}`;
}

/**
 * A typed username or email, folded at least as far as PostgreSQL's LOWER folds it. JavaScript
 * lowers a dotted capital I to "i" plus a combining dot, which would count as a different account.
 */
export function accountKey(value: unknown): string {
  // Only a string: an object from a request body can make String() throw
  return (typeof value === 'string' ? value : '').trim().toLowerCase().replace(/\u0307/g, '').slice(0, 100);
}
