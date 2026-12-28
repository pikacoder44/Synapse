// Just enough of the Upstash REST API, held in memory, for tests. Never a real service.
import { createServer } from 'node:http';

export function startFakeRedis(port) {
  const store = new Map(); // key -> { value, expires }
  const fake = { store, commands: [], mode: 'ok', offsetMs: 0 };
  const read = (key) => {
    const entry = store.get(key);
    if (entry && entry.expires <= Date.now() + fake.offsetMs) store.delete(key);
    return store.get(key);
  };
  const run = ([name, key, ...args]) => {
    fake.commands.push([name.toLowerCase(), key, ...args]);
    switch (name.toLowerCase()) {
      case 'ping': return 'PONG';
      case 'get': return read(key)?.value ?? null;
      case 'set': {
        const ex = args.findIndex((a) => String(a).toLowerCase() === 'ex');
        store.set(key, { value: args[0], expires: ex < 0 ? Infinity : Date.now() + fake.offsetMs + args[ex + 1] * 1000 });
        return 'OK';
      }
      case 'incr': {
        const entry = read(key) ?? { value: '0', expires: Infinity };
        entry.value = String(Number(entry.value) + 1);
        store.set(key, entry);
        return Number(entry.value);
      }
      case 'expire': {
        const entry = read(key);
        if (entry) entry.expires = Date.now() + fake.offsetMs + args[0] * 1000;
        return entry ? 1 : 0;
      }
      default: throw new Error(`fake redis: unsupported ${name}`);
    }
  };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      if (fake.mode === 'hang') return;
      if (fake.mode === 'error') {
        res.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"ERR fake outage"}');
        return;
      }
      const base64 = req.headers['upstash-encoding'] === 'base64';
      const reply = (command) => {
        const result = run(command);
        return { result: base64 && typeof result === 'string' && result !== 'OK' ? Buffer.from(result).toString('base64') : result };
      };
      const json = JSON.parse(body);
      res.writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify(req.url === '/' ? reply(json) : json.map(reply)));
    });
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      fake.url = `http://127.0.0.1:${port}`;
      fake.close = () => { server.closeAllConnections(); server.close(); };
      resolve(fake);
    });
  });
}
