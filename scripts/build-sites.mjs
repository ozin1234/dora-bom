import {readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(resolve(root, path), 'utf8');
const manifest = JSON.parse(read('.openai/hosting.json'));
if (!manifest.project_id || manifest.d1 !== 'DB') throw Error('A separate Sites project and DB binding are required');

const regions = [...read('db/migrations/V2__regions.sql').matchAll(
  /VALUES \('([0-9]{5})', '([^']+)', '([^']+)'\);/g
)].map(([, code, province, district]) => ({code, province, district}));
if (regions.length !== 269 || !regions.some(item => item.code === '47730')) throw Error('Region source mismatch');

const stopNames = [...read('db/migrations/V3__uiseong_example.sql').matchAll(
  /INSERT INTO stops\(region_code, name\) VALUES \('47730', '([^']+)'\);/g
)].map(match => match[1]);
const stops = stopNames.map((name, index) => ({id: index + 1, regionCode: '47730', name}));
if (stops.length !== 3) throw Error('Stop source mismatch');

const trips = [...read('db/migrations/V3__uiseong_example.sql').matchAll(
  /\('([^']+)', '([^']+)', TIME '([0-9]{2}:[0-9]{2})', TIME '([0-9]{2}:[0-9]{2})'\)/g
)].map((match, index) => {
  const [, origin, target, departure, arrival] = match;
  const from = stops.find(stop => stop.name === origin);
  const to = stops.find(stop => stop.name === target);
  if (!from || !to) throw Error('Trip source mismatch');
  return {id: index + 1, regionCode: '47730', originStopId: from.id, targetStopId: to.id,
    departure: departure + ':00', arrival: arrival + ':00'};
});
if (trips.length !== 16) throw Error('Timetable source mismatch');

const samcheokGuide = JSON.parse(read('reference/samcheok-guide.json'));
if (samcheokGuide.regionCode !== '51230' || samcheokGuide.routes.length !== 2 ||
    !samcheokGuide.routes.every(route => route.departures.length === 4)) {
  throw Error('Samcheok guide source mismatch');
}
const guides = {[samcheokGuide.regionCode]: samcheokGuide};

const assets = {
  '/': {body: read('apps/web/index.html'), type: 'text/html; charset=utf-8'},
  '/index.html': {body: read('apps/web/index.html'), type: 'text/html; charset=utf-8'},
  '/app.js': {body: read('apps/web/app.js'), type: 'text/javascript; charset=utf-8'},
  '/styles.css': {body: read('apps/web/styles.css'), type: 'text/css; charset=utf-8'}
};
const dest = resolve(root, 'dist');
if (dest !== resolve(root, 'dist')) throw Error('Unsafe build destination');
rmSync(dest, {recursive: true, force: true});
mkdirSync(resolve(dest, 'server'), {recursive: true});
mkdirSync(resolve(dest, '.openai'), {recursive: true});
const source = read('services/worker/index.mjs');
const output = 'const DATA = ' + JSON.stringify({regions, stops, trips, guides, assets}) + ';\n'
  + source + '\nexport default createWorker(DATA);\n';
writeFileSync(resolve(dest, 'server/index.js'), output);
copyFileSync(resolve(root, '.openai/hosting.json'), resolve(dest, '.openai/hosting.json'));
console.log('Sites Worker built:', regions.length, 'regions,', trips.length, 'trips,', Object.keys(guides).length, 'regional guide');
