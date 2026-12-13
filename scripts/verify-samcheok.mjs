// Opt-in: runs against an isolated Spring instance and the live Transitous API.
import assert from 'node:assert/strict';
import {findOrigins, planJourney} from '../apps/web/journey-core.mjs';

const server = 'http://localhost:' + Number(process.env.PORT || 18083);
const send = globalThis.fetch;
globalThis.fetch = (url, options) => send(url, {...options, headers: {
  'User-Agent':'DoraBom/1.1 (https://github.com/ozin1234/dora-bom)', ...options?.headers
}});
let cookie, token;

async function api(path, options={}, expected=200) {
  const response = await fetch(server + '/api' + path, {...options, headers:{
    'Content-Type':'application/json', ...(cookie ? {Cookie:cookie} : {}), ...(token ? {'X-CSRF-Token':token} : {})
  }});
  const body = await response.json();
  assert.equal(response.status,expected,path + ' ' + (body.code || ''));
  if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  return body;
}

const post = value => ({method:'POST',body:JSON.stringify(value)});
async function signup() {
  const user = await api('/auth/signup',post({username:'qa_'+Date.now(),password:crypto.randomUUID(),regionCode:'51230'}));
  token = user.csrfToken;
  return user;
}

await api('/journeys',{},401);
const region = await signup();
const hospitals = await api('/hospitals');
assert.ok(hospitals.every(row => row[2].includes('삼척시')));
const examples = [['강원대학교도계캠퍼스','고려의원'],['근덕면사무소','삼척시보건소'],['삼척해수욕장','선한이웃병원']];
const appointment = process.argv[2] || '2026-12-15T11:00';
for (const [query,target] of examples) {
  const [origin] = await findOrigins(region,query);
  assert.ok(origin,query);
  const [,name,address,lat,lon] = hospitals.find(row => row[1] === target);
  const trip = await planJourney(origin,{name,address,lat,lon},appointment,60,15,undefined,api);
  trip.key = crypto.randomUUID();
  const routes = direction => direction?.legs.filter(l => l.mode!=='WALK').map(l=>l.route);
  console.log(query, target, trip.out?.start,trip.out?.end,routes(trip.out),
    trip.back?.start,trip.back?.end,routes(trip.back),trip.earlyMinutes,trip.waitMinutes);
  assert.ok(trip.out && trip.back,'Check availability on the requested date');
  assert.ok(routes(trip.out).some(name=>!/^70(?:\(|$)/.test(name)));
  const csrf = token;
  token = null;
  await api('/journeys',post(trip),403);
  token = csrf;
  await api('/journeys',post({...trip,estimatedEnd:'2000-01-01T00:00'}),400);
  await Promise.all([api('/journeys',post(trip)),api('/journeys',post(trip))]);
  await api('/journeys',post({...trip,origin:'다른 출발지'}),409);
  const saved = await api('/journeys');
  assert.equal(saved.filter(row=>row.key===trip.key).length,1);
  assert.deepEqual(saved[0],trip);
}
await api('/auth/logout',post({}));
await signup();
assert.deepEqual(await api('/journeys'),[]);
console.log('PASS: account isolation, CSRF, input validation, simultaneous retries, saved legs');
