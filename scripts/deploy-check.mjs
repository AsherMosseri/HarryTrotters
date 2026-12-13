// Small checks the deploy workflow (.github/workflows/deploy.yml) makes.
//
//   node scripts/deploy-check.mjs server
//     Does the server (functions, rules, the quiz banks) need deploying for
//     this commit? Yes when its files differ from the commit the server was
//     last deployed from. That commit is recorded by the "server-deployed"
//     artifact the server job uploads when it succeeds, so a server deploy
//     that failed (or never ran) is still owed by the next push, whatever it
//     changes. Writes server=true|false.
//   node scripts/deploy-check.mjs newest
//     On a re-run (attempt 2 or later): is this still the newest commit on
//     main? If main has moved on, its own run ships the site and re-running
//     this old one would roll the site back. Writes ship=true|false.
//
//   node scripts/deploy-check.mjs live
//     Right before the site deploys (inside the one-at-a-time pages group):
//     is a newer commit's site already live? Runs finish out of order (one
//     waits for the server, the next doesn't), and the slower, older one must
//     not overwrite the newer site. Writes ship=true|false.
//
// Env: GITHUB_SHA, GITHUB_REPOSITORY, GH_TOKEN (actions: read; deployments:
// read for live), GITHUB_OUTPUT. LIVE_SHA skips the deployments lookup.
// FORCE_SERVER=true deploys the server anyway; CLIENT_ONLY=true never does.
// DEPLOYED_SHA skips the artifact lookup (for trying it locally).
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

// Everything the server job deploys or runs.
export const SERVER_PATHS = [
  'functions',
  'firestore.rules',
  'storage.rules',
  'firebase.json',
  'scripts/keep-live-codes.mjs',
  'scripts/seed-quiz-banks.mjs',
  'scripts/seed-roster.mjs',
  'scripts/deploy-check.mjs',
  '.github/workflows/deploy.yml',
];
export const MARKER = 'server-deployed';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const tryGit = (...args) => {
  try {
    return { ok: true, out: git(...args) };
  } catch {
    return { ok: false, out: '' };
  }
};
const short = (sha) => String(sha || '').slice(0, 7);
const out = (key, value, why) => {
  console.log(`${key}=${value}: ${why}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
};

// The commit of the newest successful server deploy, from its marker artifact.
async function deployedSha() {
  if (process.env.DEPLOYED_SHA !== undefined) return process.env.DEPLOYED_SHA || null;
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/actions/artifacts?name=${MARKER}&per_page=20`, {
    headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  const body = await res.json();
  // The newest record. An expired artifact still names its commit, which is all we need.
  const newestFirst = (body.artifacts || []).filter((a) => a.workflow_run?.head_sha).sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at));
  return newestFirst[0]?.workflow_run.head_sha || null;
}

export async function serverNeeded(head = process.env.GITHUB_SHA || git('rev-parse', 'HEAD')) {
  if (process.env.CLIENT_ONLY === 'true') return [false, 'asked to ship the site only'];
  if (process.env.FORCE_SERVER === 'true') return [true, 'asked to deploy the server'];
  let deployed;
  try {
    deployed = await deployedSha();
  } catch (e) {
    return [true, `couldn't look up the last server deploy (${e.message}), so deploying it to be safe`];
  }
  if (!deployed) return [true, 'no record of a server deploy yet'];
  if (deployed === head) return [false, `the server is already deployed from this commit (${short(head)})`];
  if (!tryGit('cat-file', '-e', `${deployed}^{commit}`).ok) return [true, `the last server deploy (${short(deployed)}) isn't in this history`];
  // A newer commit's server is live: never deploy older server code over it.
  if (tryGit('merge-base', '--is-ancestor', head, deployed).ok) return [false, `a newer server (${short(deployed)}) is already live`];
  const changed = tryGit('diff', '--name-only', deployed, head, '--', ...SERVER_PATHS);
  if (!changed.ok) return [true, `couldn't compare with ${short(deployed)}, so deploying to be safe`];
  const files = changed.out.split('\n').filter(Boolean);
  if (!files.length) return [false, `no server files changed since the last server deploy (${short(deployed)})`];
  return [true, `${files.length} server file(s) changed since ${short(deployed)}: ${files.slice(0, 5).join(', ')}${files.length > 5 ? ', …' : ''}`];
}

export function newest(head = process.env.GITHUB_SHA || git('rev-parse', 'HEAD'), attempt = Number(process.env.GITHUB_RUN_ATTEMPT || 1)) {
  if (attempt < 2) return [true, 'first attempt'];
  if (!tryGit('fetch', '--no-tags', '--quiet', 'origin', 'main').ok) return [true, 'couldn’t fetch main, so shipping'];
  const main = tryGit('rev-parse', 'FETCH_HEAD').out;
  if (!main || main === head) return [true, 'still the newest commit on main'];
  if (tryGit('merge-base', '--is-ancestor', head, main).ok) return [false, `main has moved on to ${short(main)}; its run ships the site (re-run that one instead)`];
  return [true, `main (${short(main)}) doesn't contain this commit, so shipping`];
}

// The commit of the newest successful github-pages deployment (each deploy
// job's environment records one; one still running isn't counted).
async function liveSha() {
  if (process.env.LIVE_SHA !== undefined) return process.env.LIVE_SHA || null;
  const api = (path) =>
    fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${path}`, {
      headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    }).then((res) => {
      if (!res.ok) throw new Error(`GitHub API ${res.status}`);
      return res.json();
    });
  const deployments = await api('deployments?environment=github-pages&per_page=10');
  for (const d of deployments || []) {
    const [latest] = await api(`deployments/${d.id}/statuses?per_page=1`);
    if (latest?.state === 'success') return d.sha;
  }
  return null;
}

export async function notOlderThanLive(head = process.env.GITHUB_SHA || git('rev-parse', 'HEAD')) {
  let live;
  try {
    live = await liveSha();
  } catch (e) {
    return [true, `couldn't look up the live site (${e.message}), so shipping`];
  }
  if (!live) return [true, 'no record of a live site yet'];
  if (live === head) return [true, 'this commit is already live; shipping it again'];
  if (!tryGit('cat-file', '-e', `${live}^{commit}`).ok) tryGit('fetch', '--no-tags', '--quiet', 'origin', live);
  if (tryGit('merge-base', '--is-ancestor', head, live).ok) return [false, `a newer site (${short(live)}) is already live; not rolling it back`];
  return [true, `the live site (${short(live)}) is older, so shipping`];
}

const cmd = process.argv[2];
if (cmd === 'server') {
  const [yes, why] = await serverNeeded();
  out('server', yes, why);
} else if (cmd === 'newest') {
  const [yes, why] = newest();
  out('ship', yes, why);
} else if (cmd === 'live') {
  const [yes, why] = await notOlderThanLive();
  out('ship', yes, why);
} else if (cmd) {
  console.error('Use: node scripts/deploy-check.mjs server|newest|live');
  process.exit(1);
}
