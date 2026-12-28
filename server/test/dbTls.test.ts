import test from 'node:test';
import assert from 'node:assert/strict';
import { connectionSecurity } from '../src/dbTls';

const url = 'postgresql://u:p@db.example.test:6543/postgres';

test('the database server is verified by default, in production too', () => {
  for (const production of [true, false]) {
    assert.deepEqual(connectionSecurity({ DATABASE_URL: url }, production).ssl, { rejectUnauthorized: true });
  }
});

// A throwaway self-signed certificate. Public part only; its key was never kept
const CERT = `-----BEGIN CERTIFICATE-----
MIIDEDCCAfigAwIBAgIUGzMXzTMMwX/Cz3vwzGjAxWLz6YYwDQYJKoZIhvcNAQEL
BQAwHDEaMBgGA1UEAwwRc3luYXBzZSB0ZXN0IHJvb3QwIBcNMjYxMjI4MTIxODU2
WhgPMjEyNjEyMDQxMjE4NTZaMBwxGjAYBgNVBAMMEXN5bmFwc2UgdGVzdCByb290
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAmH8phbdn8Xg4eP4LRaG+
81oFWsAgimwZt2zl9pzpYgva5ZSmWLNwPsDNDbPACnqT6yoEIho8HqpZ7JFICEtm
VQzQtGusPEC01lEgQBJebvH+AL825uXPPihuJ2O9gs20OswKkaMCjVCMWa2mA381
aFXZpTpeXvWNinRxM8jcEXnoPVVbiKzn1KYzXNx21ANipkIdCnooX07Ks4fdqJOv
84RNZiXpHtg8jFn1yMxl23M4PglcV4YhfTtRCmkyYs8kV0PKrz4/3+iBRWNC+HW+
GEJzXkS7gwBirCFFeeJPeW4QYzF1HNptjiZRz0D9J0krVr6GUmJmUIQbqWR1NApG
MwIDAQABo0gwRjAdBgNVHQ4EFgQU/YV1QUJMJ+ZnyHOeaShsGolc6rowDwYDVR0T
AQH/BAUwAwEB/zAUBgNVHREEDTALgglsb2NhbGhvc3QwDQYJKoZIhvcNAQELBQAD
ggEBAJFgaC/lQ2JVMT+0vgxePP/0Rf7lZ4bwh14aiuW8E7g/Z7ocMEjA4AHv9tV7
a8QUHPsEzLBKj0U1osxsSnwRg+Qq7I5B5x5tFfEjBWakUbtl1a/821XzQFPyUmuP
zzhwJyrMBMHs0L4IOYDgf3Zp1DP6BE6KgOqhlZfCW6+5Q6/bqjcljCU+sEMGBW8G
Bv75jsjxFKaEvODzKiqTuXNOLrptnCW+19x43YReD49Q4F/kIcsOEGMlVhLYx3IJ
WZzzyp3m5U2cwr5DOUBd0JAkrHMnP6Ea/BjUjO1BhEy9+0cFL7i/jkMSrU1C+OyE
/CAGM+NP/hInVdMrbZcVmLI4Ok8=
-----END CERTIFICATE-----
`;
const lines = CERT.trim().split('\n');
const caFrom = (value: string) => (connectionSecurity({ DATABASE_URL: url, DATABASE_CA: value }, true).ssl as { ca?: string }).ca;

test('a certificate is read with real, escaped, spaced or no line breaks', () => {
  const forms = {
    multiline: CERT,
    windows: lines.join('\r\n'),
    escaped: lines.join('\\n'),
    escapedWindows: lines.join('\\r\\n'),
    spaces: lines.join(' '),
    joined: lines.join(''),
    padded: `  ${lines.join(' ')}  `,
  };
  for (const [form, value] of Object.entries(forms)) assert.equal(caFrom(value), CERT, form);
  assert.equal(caFrom(`${lines.join(' ')} ${lines.join(' ')}`), CERT + CERT, 'a chain');
  assert.equal(caFrom('   '), undefined);
});

test('anything that is not a certificate is refused, without echoing it', () => {
  const body = lines.slice(1, -1).join('');
  const bad = [
    'not-a-certificate-secret', body, `"${CERT}"`, `${CERT}trailing`, lines.slice(0, -1).join(' '),
    `-----BEGIN CERTIFICATE----- ${body.slice(0, 200)} -----END CERTIFICATE-----`,
    CERT.replace(body.slice(0, 4), '!!!!'),
    '-----BEGIN PRIVATE KEY----- AAAA -----END PRIVATE KEY-----',
  ];
  for (const value of bad) {
    assert.throws(() => caFrom(value), (err: Error) => err.message === 'DATABASE_CA is not a valid PEM certificate.', value.slice(0, 40));
  }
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
