import test from 'node:test';
import assert from 'node:assert/strict';
import { connectionSecurity } from '../src/dbTls';

const url = 'postgresql://u:p@db.example.test:6543/postgres';

test('the database server is verified by default, in production too', () => {
  for (const production of [true, false]) {
    assert.deepEqual(connectionSecurity({ DATABASE_URL: url }, production).ssl, { rejectUnauthorized: true });
  }
});

test('a configured root certificate is used, with single-line newlines restored', () => {
  assert.deepEqual(connectionSecurity({ DATABASE_URL: url, DATABASE_CA: 'a\\nb' }, true).ssl, { rejectUnauthorized: true, ca: 'a\nb' });
});

test('sslmode in the URL cannot replace the verification settings', () => {
  const r = connectionSecurity({ DATABASE_URL: `${url}?sslmode=no-verify&application_name=x&sslrootcert=y` }, true);
  assert.equal(r.connectionString, `${url}?application_name=x`);
  assert.equal(connectionSecurity({ DATABASE_URL: `${url}?sslmode=require` }, true).connectionString, url);
});

test('turning TLS off is refused in production', () => {
  assert.throws(() => connectionSecurity({ DATABASE_URL: url, DATABASE_SSL: 'false' }, true), /not allowed/);
  assert.equal(connectionSecurity({ DATABASE_URL: url, DATABASE_SSL: 'false' }, false).ssl, false);
  // Loopback only: tests run a production-like server against a local database
  assert.equal(connectionSecurity({ DATABASE_URL: 'postgresql://u@127.0.0.1:5432/x', DATABASE_SSL: 'false' }, true).ssl, false);
});
