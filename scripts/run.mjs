import {spawnSync} from 'node:child_process';
import {readFileSync, existsSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';

const root = resolve(import.meta.dirname, '..');
const apiDir = resolve(root, 'services/api');
process.env.MAVEN_USER_HOME ||= resolve(root, '.tools/maven');
process.env.MAVEN_OPTS = [process.env.MAVEN_OPTS || '', `-Dmaven.repo.local=${resolve(root, '.tools/maven/repository').replaceAll('\\', '/')}`].join(' ').trim();
const command = process.argv[2];
const allowed = new Set(['setup', 'dev', 'check', 'test', 'build']);
if (!allowed.has(command)) { console.error('Unknown command'); process.exit(2); }

if (existsSync(resolve(root, '.env'))) {
  for (const line of readFileSync(resolve(root, '.env'), 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

const run = (file, args, cwd = root) => {
  // Only repository-defined commands and arguments reach the Windows batch wrapper.
  const child = spawnSync(file, args, {cwd, stdio: 'inherit', shell: process.platform === 'win32' && file.endsWith('.cmd'), env: process.env});
  if (child.error) { console.error(child.error.message); process.exit(1); }
  if (child.status !== 0) process.exit(child.status ?? 1);
};
let wrapper = process.platform === 'win32' ? 'mvnw.cmd' : './mvnw';
if (process.platform === 'win32') {
  const dists = resolve(root, '.tools/maven/wrapper/dists');
  if (existsSync(dists)) {
    for (const release of readdirSync(dists)) {
      for (const hash of readdirSync(resolve(dists, release))) {
        const candidate = resolve(dists, release, hash, 'bin/mvn.cmd');
        if (existsSync(candidate)) wrapper = candidate;
      }
    }
  }
}
if (command === 'check') {
  for (const file of ['app.js','journey.js','journey-core.mjs','ranking.mjs']) run(process.execPath, ['--check','apps/web/'+file]);
  run(process.execPath, ['--check', 'services/worker/index.mjs']);
  run(process.execPath, ['--check', 'scripts/build-sites.mjs']);
  run(wrapper, ['-q', 'validate'], apiDir);
} else if (command === 'setup') run(wrapper, ['-q', 'dependency:go-offline'], apiDir);
else if (command === 'dev') run(wrapper, ['spring-boot:run'], apiDir);
else if (command === 'test') {
  run(process.execPath, ['scripts/build-sites.mjs']);
  run(process.execPath, ['--test', 'services/worker/worker.test.mjs']);
  run(wrapper, ['test'], apiDir);
} else if (command === 'build') {
  run(process.execPath, ['scripts/build-sites.mjs']);
  run(wrapper, ['-DskipTests', 'package'], apiDir);
}
