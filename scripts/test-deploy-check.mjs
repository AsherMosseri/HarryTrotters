// The deploy workflow's checks (scripts/deploy-check.mjs), in a throwaway git
// repo: when the server must deploy before the site, and when a re-run of an
// old run must not ship (it would roll the site back).
// Run: node scripts/test-deploy-check.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checks } from './assert.mjs';
import { newest, notOlderThanLive, serverNeeded } from './deploy-check.mjs';

const { eq, done } = checks();
const dir = mkdtempSync(join(tmpdir(), 'deploycheck-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const origin = join(dir, 'origin.git');
const repo = join(dir, 'repo');
sh(dir, 'init', '-q', '--bare', '-b', 'main', origin);
sh(dir, 'clone', '-q', origin, repo);
for (const [k, v] of [['user.name', 'Test'], ['user.email', 'test@example.com'], ['commit.gpgsign', 'false']]) sh(repo, 'config', k, v);
const commit = (file, text) => {
  mkdirSync(join(repo, file, '..'), { recursive: true });
  writeFileSync(join(repo, file), text);
  sh(repo, 'add', '-A');
  sh(repo, 'commit', '-q', '-m', file);
  return sh(repo, 'rev-parse', 'HEAD');
};
process.chdir(repo);
const env = (vars) => {
  for (const k of ['DEPLOYED_SHA', 'FORCE_SERVER', 'CLIENT_ONLY', 'LIVE_SHA']) delete process.env[k];
  Object.assign(process.env, vars);
};

const a = commit('functions/index.js', 'v1');
const b = commit('src/App.jsx', 'client change');
const c = commit('firestore.rules', 'rules v2');
const d = commit('README.md', 'docs');

env({ DEPLOYED_SHA: '' });
eq((await serverNeeded(b))[0], true, 'no server deploy on record: deploy it');
env({ DEPLOYED_SHA: a });
eq((await serverNeeded(a))[0], false, 'deployed from this very commit: no');
eq((await serverNeeded(b))[0], false, 'only client files changed since: no');
eq((await serverNeeded(c))[0], true, 'rules changed since: yes');
eq((await serverNeeded(d))[0], true, 'a client-only push still deploys a server that is behind (a failed or skipped deploy is still owed)');
env({ DEPLOYED_SHA: c });
eq((await serverNeeded(d))[0], false, 'server caught up: a docs push skips it');
eq((await serverNeeded(b))[0], false, 'a re-run of an older commit never deploys older server code over a newer one');
env({ DEPLOYED_SHA: '0123456789abcdef0123456789abcdef01234567' });
eq((await serverNeeded(d))[0], true, 'last deploy not in this history: deploy to be safe');
env({ DEPLOYED_SHA: c, FORCE_SERVER: 'true' });
eq((await serverNeeded(d))[0], true, 'asked to deploy the server: yes');
env({ DEPLOYED_SHA: a, CLIENT_ONLY: 'true' });
eq((await serverNeeded(c))[0], false, 'asked to ship only the site: no');
env({ DEPLOYED_SHA: a });
const w = commit('.github/workflows/deploy.yml', 'steps');
eq((await serverNeeded(w))[0], true, 'a change to the deploy workflow deploys the server too');

// Re-runs: ship only if still the newest commit on main.
sh(repo, 'push', '-q', 'origin', 'main');
eq(newest(w, 1)[0], true, 'first attempt: always ship');
eq(newest(w, 2)[0], true, 're-run of the newest commit: ship');
eq(newest(c, 2)[0], false, 're-run of an older commit after main moved on: don’t roll the site back');

// Runs finishing out of order: the older one must not overwrite a newer live site.
env({ LIVE_SHA: w });
eq((await notOlderThanLive(c))[0], false, 'an older run finishing last doesn’t roll the site back');
eq((await notOlderThanLive(w))[0], true, 'the live commit itself can ship again');
env({ LIVE_SHA: c });
eq((await notOlderThanLive(w))[0], true, 'a newer commit than the live one ships');
env({ LIVE_SHA: '' });
eq((await notOlderThanLive(c))[0], true, 'no record of a live site: ship');
env({ LIVE_SHA: '0123456789abcdef0123456789abcdef01234567' });
eq((await notOlderThanLive(w))[0], true, 'a live commit that isn’t in this history: ship');
done();
