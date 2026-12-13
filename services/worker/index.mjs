const SOURCE_URL = 'https://www.usc.go.kr/ko/page.do?mnu_uid=548';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const PASSWORD_HASH_ITERATIONS = 100000;
const encoder = new TextEncoder();

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function json(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers}
  });
}

function hex(bytes) {
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

function randomHex(length) {
  return hex(crypto.getRandomValues(new Uint8Array(length)));
}

async function sha256(value) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(salt.match(/../g), item => parseInt(item, 16)), iterations: PASSWORD_HASH_ITERATIONS}, key, 256);
  return hex(new Uint8Array(bits));
}

function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let different = 0;
  for (let i = 0; i < a.length; i++) different |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return different === 0;
}

function cookieToken(request) {
  const item = (request.headers.get('Cookie') || '').split(';').map(part => part.trim()).find(part => part.startsWith('dorabom_session='));
  return item ? item.slice('dorabom_session='.length) : null;
}

function sessionCookie(request, token, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return 'dorabom_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + secure;
}

async function readBody(request, limit = 8192) {
  const raw = await request.text();
  if (raw.length > limit) throw new ApiError(413, 'TOO_LARGE', '입력 크기를 줄여 주세요.');
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'INVALID_JSON', '입력 형식을 확인해 주세요.'); }
}

function regionProfile(account, regions, csrf) {
  const region = regions.find(item => item.code === account.region_code);
  return {username: account.username, regionCode: account.region_code,
    province: region?.province || '', district: region?.district || '', csrfToken: csrf};
}

async function requireSession(request, db) {
  const token = cookieToken(request);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new ApiError(401, 'LOGIN_REQUIRED', '로그인이 필요합니다.');
  const tokenHash = await sha256(token);
  const row = await db.prepare('SELECT s.account_id, s.csrf_token, a.username, a.region_code FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>?')
    .bind(tokenHash, Math.floor(Date.now() / 1000)).first();
  if (!row) throw new ApiError(401, 'LOGIN_REQUIRED', '로그인이 필요합니다.');
  return {...row, tokenHash};
}

function requireCsrf(request, session) {
  if (!same(request.headers.get('X-CSRF-Token'), session.csrf_token)) {
    throw new ApiError(403, 'CSRF_REQUIRED', '요청을 다시 시도해 주세요.');
  }
}

async function startSession(request, db, account, regions) {
  const previous = cookieToken(request);
  if (previous && /^[a-f0-9]{64}$/.test(previous)) {
    await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha256(previous)).run();
  }
  const token = randomHex(32);
  const csrf = randomHex(24);
  await db.prepare('INSERT INTO sessions(token_hash,account_id,csrf_token,expires_at) VALUES(?,?,?,?)')
    .bind(await sha256(token), account.id, csrf, Math.floor(Date.now() / 1000) + SESSION_SECONDS).run();
  return json(regionProfile(account, regions, csrf), 200, {'Set-Cookie': sessionCookie(request, token, SESSION_SECONDS)});
}

function minutes(value) {
  const [hour, minute] = value.slice(0, 5).split(':').map(Number);
  return hour * 60 + minute;
}

function tripView(trip, stops) {
  return trip && {id: trip.id, departure: trip.departure, arrival: trip.arrival,
    routeName: trip.routeName || '비안 행복버스',
    origin: stops.find(stop => stop.id === trip.originStopId)?.name || '',
    target: stops.find(stop => stop.id === trip.targetStopId)?.name || '',
    sourceUrl: trip.sourceUrl || SOURCE_URL};
}

function addMinutes(localDateTime, amount) {
  const date = new Date(localDateTime.slice(0, 16) + ':00Z');
  date.setUTCMinutes(date.getUTCMinutes() + amount);
  return date.toISOString().slice(0, 16);
}

function result(row, trips, stops) {
  const messages = {
    ROUND_TRIP: '예약 전 도착하는 마지막 버스와 진료 후 탈 수 있는 첫 버스를 추천합니다.',
    NO_OUTBOUND: '진료 시각 전에 도착하는 버스가 없습니다.',
    NO_RETURN: '진료 후 귀가할 수 있는 버스가 없습니다.',
    DATA_UNAVAILABLE: '이 지역 또는 정류장 구간의 검증된 시간표가 아직 없습니다.'
  };
  const out = trips.find(trip => trip.id === row.outbound_trip_id);
  const back = trips.find(trip => trip.id === row.return_trip_id);
  const samcheok = stops.find(stop => stop.id === row.origin_stop_id)?.regionCode === '51230';
  return {id: row.id, status: row.result_status, message: messages[row.result_status],
    outbound: tripView(out, stops), returnTrip: tripView(back, stops),
    appointmentAt: row.appointment_at, visitMinutes: row.visit_minutes, walkMinutes: row.walk_minutes,
    estimatedEndAt: addMinutes(row.appointment_at, row.visit_minutes),
    readyToReturnAt: addMinutes(row.appointment_at, row.visit_minutes + row.walk_minutes),
    operatingDaysConfirmed: false, sourceUrl: (out || back)?.sourceUrl ||
      (samcheok ? 'https://busmaps.com/ko/south-korea/public_transit-line-70-%EC%82%BC%EC%B2%99-1943215610-1167093214' : SOURCE_URL),
    officialSourceUrl: samcheok ? 'https://samcheokbis.busrang.com/bis/schedule' : null};
}

function validatePlan(input, stops) {
  if (!input || !Number.isInteger(input.originStopId) || !Number.isInteger(input.targetStopId) ||
      input.originStopId === input.targetStopId ||
      !stops.some(stop => stop.id === input.originStopId) || !stops.some(stop => stop.id === input.targetStopId)) {
    throw new ApiError(400, 'INVALID_STOPS', '출발지와 목적지를 다시 선택해 주세요.');
  }
  if (typeof input.appointmentAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.appointmentAt) ||
      Number.isNaN(Date.parse(input.appointmentAt + ':00Z'))) {
    throw new ApiError(400, 'INVALID_APPOINTMENT', '진료 일시를 다시 입력해 주세요.');
  }
  if (!Number.isInteger(input.visitMinutes) || input.visitMinutes < 10 || input.visitMinutes > 480 ||
      !Number.isInteger(input.walkMinutes) || input.walkMinutes < 0 || input.walkMinutes > 120 ||
      typeof input.idempotencyKey !== 'string' || !/^[a-zA-Z0-9-]{8,80}$/.test(input.idempotencyKey)) {
    throw new ApiError(400, 'INVALID_PLAN', '진료 시간과 이동 여유를 확인해 주세요.');
  }
}

export function createWorker({regions, stops, trips, guides = {}, assets, hospitals = {}}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (request.method === 'GET' && assets[url.pathname]) {
        const asset = assets[url.pathname];
        const bytes = asset.binary ? Uint8Array.from(atob(asset.body), c => c.charCodeAt(0)) : asset.body;
        return new Response(bytes, {headers: {'Content-Type': asset.type, 'Cache-Control': 'no-cache',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'self'; connect-src 'self' https://api.transitous.org; base-uri 'none'; object-src 'none'; frame-ancestors 'none'"}});
      }
      if (!url.pathname.startsWith('/api/')) return new Response('Not found', {status: 404});
      try {
        if (request.method === 'POST') {
          const origin = request.headers.get('Origin');
          if (origin && origin !== url.origin) throw new ApiError(403, 'INVALID_ORIGIN', '요청 출처를 확인해 주세요.');
        }
        if (url.pathname === '/api/health' && request.method === 'GET') return json({status: 'ok'});
        if (!env.DB) throw new Error('D1 binding DB is missing');
        const db = env.DB;
        if (url.pathname === '/api/regions' && request.method === 'GET') return json(regions);
        if (url.pathname === '/api/auth/signup' && request.method === 'POST') {
          const input = await readBody(request);
          if (typeof input.username !== 'string' || !/^[a-zA-Z0-9_]{3,30}$/.test(input.username) ||
              typeof input.password !== 'string' || input.password.length < 8 || input.password.length > 72) {
            throw new ApiError(400, 'INVALID_ACCOUNT', '아이디와 비밀번호 형식을 확인해 주세요.');
          }
          if (!regions.some(region => region.code === input.regionCode)) throw new ApiError(400, 'INVALID_REGION', '지역을 다시 선택해 주세요.');
          const username = input.username.toLowerCase();
          const salt = randomHex(16);
          try {
            await db.prepare('INSERT INTO accounts(username,password_salt,password_hash,region_code) VALUES(?,?,?,?)')
              .bind(username, salt, await passwordHash(input.password, salt), input.regionCode).run();
          } catch (error) {
            if (String(error).includes('UNIQUE')) throw new ApiError(409, 'USERNAME_TAKEN', '이미 사용 중인 아이디입니다.');
            throw error;
          }
          const account = await db.prepare('SELECT id,username,region_code FROM accounts WHERE username=?').bind(username).first();
          return startSession(request, db, account, regions);
        }
        if (url.pathname === '/api/auth/login' && request.method === 'POST') {
          const input = await readBody(request);
          if (!input || typeof input.username !== 'string' || typeof input.password !== 'string') {
            throw new ApiError(400, 'INVALID_ACCOUNT', '아이디와 비밀번호를 확인해 주세요.');
          }
          const account = await db.prepare('SELECT id,username,region_code,password_salt,password_hash FROM accounts WHERE username=?')
            .bind(input.username.toLowerCase()).first();
          if (!account || !same(await passwordHash(input.password, account.password_salt), account.password_hash)) {
            throw new ApiError(401, 'BAD_CREDENTIALS', '아이디 또는 비밀번호를 확인해 주세요.');
          }
          return startSession(request, db, account, regions);
        }
        const session = await requireSession(request, db);
        if (url.pathname === '/api/auth/me' && request.method === 'GET') return json(regionProfile(session, regions, session.csrf_token));
        if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
          requireCsrf(request, session);
          await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(session.tokenHash).run();
          return json({status: 'logged_out'}, 200, {'Set-Cookie': sessionCookie(request, '', 0)});
        }
        if (url.pathname === '/api/hospitals' && request.method === 'GET') {
          const bytes = Uint8Array.from(atob(hospitals[session.region_code]), c => c.charCodeAt(0));
          const body = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
          return new Response(body, {headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'}});
        }
        if (url.pathname === '/api/journeys/recommend' && request.method === 'POST') {
          requireCsrf(request, session);
          const input = await readBody(request, 256000);
          try { return json(recommend(input)); }
          catch { throw new ApiError(400, 'INVALID_INPUT', '예약 조건과 이동 구간을 확인해 주세요.'); }
        }
        if (url.pathname === '/api/journeys' && request.method === 'GET') {
          const {results} = await db.prepare('SELECT payload FROM journeys WHERE account_id=? ORDER BY id DESC LIMIT 10').bind(session.account_id).all();
          return json(results.map(row=>JSON.parse(row.payload)));
        }
        if (url.pathname === '/api/journeys' && request.method === 'POST') {
          requireCsrf(request, session);
          const raw = await request.text();
          if (raw.length > 24000) throw new ApiError(413,'TOO_LARGE','경로가 너무 깁니다.');
          let value;
          try {value=JSON.parse(raw);} catch {throw new ApiError(400,'INVALID_INPUT','경로를 다시 조회하세요.');}
          if (!value || typeof value.key !== 'string' || !/^[a-f0-9-]{36}$/.test(value.key) ||
              !['origin','hospital','appointment','estimatedEnd'].every(k=>typeof value[k]==='string' && value[k].length<=180) ||
              ![value.out,value.back].every(d=>d===null || (d && Array.isArray(d.legs) && d.legs.length>0 && d.legs.length<=64 &&
                typeof d.start==='string' && typeof d.end==='string' && d.legs.every(leg=>leg &&
                  ['start','end','from','to','mode'].every(field=>typeof leg[field]==='string'))))) {
            throw new ApiError(400,'INVALID_INPUT','경로를 다시 조회하세요.');
          }
          try {
            const result = recommend({appointment:value.appointment, visit:value.visit, buffer:value.buffer,
              outbound:value.out ? [value.out] : [], returning:value.back ? [value.back] : []});
            if ((!result.out && !result.back) || Boolean(result.out) !== Boolean(value.out) ||
                Boolean(result.back) !== Boolean(value.back) || result.estimatedEnd !== value.estimatedEnd) {
              throw new Error('Invalid recommendation');
            }
          } catch { throw new ApiError(400,'INVALID_INPUT','예약 조건과 이동 구간을 확인해 주세요.'); }
          await db.prepare('INSERT INTO journeys(account_id,request_key,payload) VALUES(?,?,?) ON CONFLICT(account_id,request_key) DO NOTHING')
            .bind(session.account_id,value.key,raw).run();
          const saved=await db.prepare('SELECT payload FROM journeys WHERE account_id=? AND request_key=?').bind(session.account_id,value.key).first();
          if(saved.payload!==raw) throw new ApiError(409,'KEY_CONFLICT','다시 조회한 뒤 저장해 주세요.');
          return json({saved:true});
        }
        const localStops = stops.filter(stop => stop.regionCode === session.region_code);
        if (url.pathname === '/api/stops' && request.method === 'GET') return json(localStops.map(({id, name}) => ({id, name})));
        if (url.pathname === '/api/region-guide' && request.method === 'GET') return json(guides[session.region_code] || null);
        if (url.pathname === '/api/plans' && request.method === 'GET') {
          const rows = await db.prepare('SELECT p.id,p.appointment_at,p.result_status,p.origin_stop_id,p.target_stop_id FROM plan_requests p WHERE p.account_id=? ORDER BY p.id DESC LIMIT 20')
            .bind(session.account_id).all();
          return json(rows.results.map(row => ({id: row.id, appointmentAt: row.appointment_at, status: row.result_status,
            origin: stops.find(stop => stop.id === row.origin_stop_id)?.name || '',
            target: stops.find(stop => stop.id === row.target_stop_id)?.name || ''})));
        }
        if (url.pathname === '/api/plans' && request.method === 'POST') {
          requireCsrf(request, session);
          const input = await readBody(request);
          validatePlan(input, localStops);
          const fingerprint = await sha256([input.originStopId,input.targetStopId,input.appointmentAt,input.visitMinutes,input.walkMinutes].join('|'));
          const existing = await db.prepare('SELECT * FROM plan_requests WHERE account_id=? AND idempotency_key=?')
            .bind(session.account_id, input.idempotencyKey).first();
          if (existing) {
            if (existing.request_fingerprint !== fingerprint) throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', '같은 요청 번호로 다른 입력을 보낼 수 없습니다.');
            return json(result(existing, trips, stops));
          }
          const outbound = trips.filter(trip => trip.regionCode === session.region_code &&
            trip.originStopId === input.originStopId && trip.targetStopId === input.targetStopId);
          const inbound = trips.filter(trip => trip.regionCode === session.region_code &&
            trip.originStopId === input.targetStopId && trip.targetStopId === input.originStopId);
          const appointment = minutes(input.appointmentAt.slice(11));
          const outward = outbound.filter(trip => minutes(trip.arrival) + input.walkMinutes <= appointment)
            .sort((a, b) => minutes(b.arrival) - minutes(a.arrival))[0];
          const back = inbound.filter(trip => minutes(trip.departure) >= appointment + input.visitMinutes + input.walkMinutes)
            .sort((a, b) => minutes(a.departure) - minutes(b.departure))[0];
          const status = !outbound.length || !inbound.length ? 'DATA_UNAVAILABLE'
            : !outward ? 'NO_OUTBOUND' : !back ? 'NO_RETURN' : 'ROUND_TRIP';
          try {
            await db.prepare('INSERT INTO plan_requests(account_id,idempotency_key,request_fingerprint,origin_stop_id,target_stop_id,appointment_at,visit_minutes,walk_minutes,result_status,outbound_trip_id,return_trip_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
              .bind(session.account_id, input.idempotencyKey, fingerprint, input.originStopId, input.targetStopId,
                input.appointmentAt, input.visitMinutes, input.walkMinutes, status, outward?.id || null,
                status === 'ROUND_TRIP' ? back.id : null).run();
          } catch (error) {
            const prior = await db.prepare('SELECT * FROM plan_requests WHERE account_id=? AND idempotency_key=?')
              .bind(session.account_id, input.idempotencyKey).first();
            if (!prior) throw error;
            if (prior.request_fingerprint !== fingerprint) throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', '같은 요청 번호로 다른 입력을 보낼 수 없습니다.');
            return json(result(prior, trips, stops));
          }
          const saved = await db.prepare('SELECT * FROM plan_requests WHERE account_id=? AND idempotency_key=?')
            .bind(session.account_id, input.idempotencyKey).first();
          return json(result(saved, trips, stops));
        }
        const planMatch = url.pathname.match(/^\/api\/plans\/(\d+)$/);
        if (planMatch && request.method === 'GET') {
          const row = await db.prepare('SELECT * FROM plan_requests WHERE id=? AND account_id=?')
            .bind(Number(planMatch[1]), session.account_id).first();
          if (!row) throw new ApiError(404, 'NOT_FOUND', '조회 기록을 찾을 수 없습니다.');
          return json(result(row, trips, stops));
        }
        return json({code: 'NOT_FOUND', message: '요청을 찾을 수 없습니다.'}, 404);
      } catch (error) {
        if (error instanceof ApiError) return json({code: error.code, message: error.message}, error.status);
        console.error('Worker request failed', error);
        return json({code: 'SERVER_ERROR', message: '잠시 후 다시 시도해 주세요.'}, 500);
      }
    }
  };
}
