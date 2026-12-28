import test from 'node:test';
import assert from 'node:assert/strict';
import { accountKey, clientKey } from '../src/limitKeys';

test('a dotted capital I counts as the account it signs in to', () => {
  assert.equal(accountKey(' V\u0130CTIM '), accountKey('victim'));
});

test('IPv6 is counted by /64, IPv4 by address', () => {
  assert.equal(clientKey('2001:db8:1:2::1'), clientKey('2001:0db8:0001:0002:ffff:ffff:ffff:ffff'));
  assert.notEqual(clientKey('2001:db8:1:2::1'), clientKey('2001:db8:1:3::1'));
  assert.equal(clientKey('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(clientKey('203.0.113.7'), '203.0.113.7');
  assert.equal(clientKey('::ffff:203.0.113.7'), '::ffff:203.0.113.7');
});
