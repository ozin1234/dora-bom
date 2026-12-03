import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve, dirname} from 'node:path';
import worker from '../../dist/server/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const schema = readFileSync(resolve(root, 'drizzle/0000_sturdy_bug.sql'), 'utf8')
  .replaceAll('--> statement-breakpoint', '');

function d1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schema);
  return {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        bind(...args) {
          return {
            async first() { return statement.get(...args) || null; },
            async all() { return {results: statement.all(...args)}; },
            async run() { return {meta: statement.run(...args)}; }
          };
        }
      };
    },
    close() { sqlite.close(); }
  };
}

test('Sites Worker keeps the full signup, plan, retry and access flow', async () => {
  const DB = d1();
  const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  const runtimeCrypto = globalThis.crypto;
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: {
      getRandomValues: value => runtimeCrypto.getRandomValues(value),
      subtle: {
        digest: (...args) => runtimeCrypto.subtle.digest(...args),
        importKey: (...args) => runtimeCrypto.subtle.importKey(...args),
        deriveBits: (algorithm, ...args) => {
          if (algorithm.iterations > 100000) throw new DOMException('Worker PBKDF2 limit exceeded', 'NotSupportedError');
          return runtimeCrypto.subtle.deriveBits(algorithm, ...args);
        }
      }
    }
  });
  let cookie = '';
  let csrf = '';
  async function call(path, method = 'GET', body = null, authenticated = true, csrfHeader = true) {
    const headers = {'Content-Type': 'application/json'};
    if (authenticated && cookie) headers.Cookie = cookie;
    if (authenticated && csrfHeader && csrf) headers['X-CSRF-Token'] = csrf;
    const response = await worker.fetch(new Request('http://localhost' + path,
      {method, headers, body: body ? JSON.stringify(body) : undefined}), {DB});
    const setCookie = response.headers.get('Set-Cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return {status: response.status, body: await response.json()};
  }
  try {
    const homepage = await worker.fetch(new Request('http://localhost/'), {DB});
    assert.equal(homepage.status, 200);
    assert.match(await homepage.text(), /병원에 갔다가/);
    assert.deepEqual((await call('/api/health')).body, {status: 'ok'});
    const regions = await call('/api/regions');
    assert.equal(regions.body.length, 269);
    assert.equal((await call('/api/plans', 'GET', null, false)).status, 401);
    const signup = await call('/api/auth/signup', 'POST',
      {username: 'worker_test', password: 'TestPass123!', regionCode: '47730'});
    assert.equal(signup.status, 200);
    assert.equal(signup.body.regionCode, '47730');
    csrf = signup.body.csrfToken;
    const stops = (await call('/api/stops')).body;
    assert.equal(stops.length, 3);
    const origin = stops.find(stop => stop.name.includes('사천')).id;
    const target = stops.find(stop => stop.name.includes('안계')).id;
    const input = {originStopId: origin, targetStopId: target, appointmentAt: '2026-12-01T10:00',
      visitMinutes: 60, walkMinutes: 15, idempotencyKey: 'worker-test-001'};
    const first = await call('/api/plans', 'POST', input);
    assert.equal(first.status, 200);
    assert.equal(first.body.status, 'ROUND_TRIP');
    assert.equal(first.body.outbound.departure, '08:10:00');
    assert.equal(first.body.returnTrip.departure, '11:30:00');
    assert.equal((await call('/api/plans', 'POST', input)).body.id, first.body.id);
    assert.equal((await call('/api/plans', 'POST', {...input, appointmentAt: '2026-12-01T11:00'})).status, 409);
    const late = await call('/api/plans', 'POST', {...input, appointmentAt: '2026-12-01T16:00', idempotencyKey: 'worker-test-002'});
    assert.equal(late.body.status, 'NO_RETURN');
    assert.equal((await call('/api/plans')).body.length, 2);
    assert.equal((await call('/api/plans', 'POST', {...input, idempotencyKey: 'worker-test-003'}, true, false)).status, 403);
    assert.equal((await call('/api/plans/' + first.body.id)).body.status, 'ROUND_TRIP');
    assert.equal((await call('/api/auth/logout', 'POST')).status, 200);
    assert.equal((await call('/api/plans')).status, 401);
    const second = await call('/api/auth/signup', 'POST',
      {username: 'other_user', password: 'TestPass123!', regionCode: '11110'});
    assert.equal(second.status, 200);
    csrf = second.body.csrfToken;
    assert.equal((await call('/api/stops')).body.length, 0);
    assert.equal((await call('/api/plans')).body.length, 0);
    assert.equal((await call('/api/plans/' + first.body.id)).status, 404);
    assert.equal((await call('/api/region-guide')).body, null);
    assert.equal((await call('/api/auth/logout', 'POST')).status, 200);
    const samcheok = await call('/api/auth/signup', 'POST',
      {username: 'samcheok_user', password: 'TestPass123!', regionCode: '51230'});
    assert.equal(samcheok.status, 200);
    csrf = samcheok.body.csrfToken;
    const samcheokStops = (await call('/api/stops')).body;
    assert.equal(samcheokStops.length, 4);
    const guide = (await call('/api/region-guide')).body;
    assert.equal(guide.regionCode, '51230');
    assert.equal(guide.coverage, 'DEPARTURE_ONLY');
    assert.deepEqual(guide.routes[0].departures.map(item => item.time), ['09:40', '12:10', '12:30', '15:40']);
    assert.deepEqual(guide.routes[1].departures.map(item => item.time), ['09:40', '11:30', '13:40', '16:00']);
    const samcheokInput = {originStopId: samcheokStops.find(stop => stop.name === '도계버스터미널').id,
      targetStopId: samcheokStops.find(stop => stop.name === '삼척의료원').id,
      appointmentAt: '2026-12-04T11:00', visitMinutes: 60, walkMinutes: 15,
      idempotencyKey: 'samcheok-route-001'};
    const recommended = await call('/api/plans', 'POST', samcheokInput);
    assert.equal(recommended.body.status, 'ROUND_TRIP');
    assert.equal(recommended.body.outbound.routeName, '70');
    assert.equal(recommended.body.outbound.departure, '09:40:00');
    assert.equal(recommended.body.outbound.arrival, '10:28:00');
    assert.equal(recommended.body.estimatedEndAt, '2026-12-04T12:00');
    assert.equal(recommended.body.readyToReturnAt, '2026-12-04T12:15');
    assert.equal(recommended.body.returnTrip.departure, '13:42:00');
    assert.equal(recommended.body.returnTrip.arrival, '14:31:00');
    assert.equal((await call('/api/plans', 'POST', samcheokInput)).body.id, recommended.body.id);
    assert.equal((await call('/api/plans')).body.length, 1);
    assert.equal((await call('/api/plans/' + recommended.body.id)).body.returnTrip.departure, '13:42:00');
  } finally {
    Object.defineProperty(globalThis, 'crypto', originalCrypto);
    DB.close();
  }
});
