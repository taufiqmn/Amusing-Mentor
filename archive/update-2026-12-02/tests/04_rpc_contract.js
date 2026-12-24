// Verifies every action in the admin allowlist maps to a real SQL function
// with exactly the argument names the panel passes. Run against the test DB.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

const src = fs.readFileSync('app/admin/_lib/actions.ts', 'utf8');
const block = src.slice(src.indexOf('const ACTIONS'), src.indexOf('} as const;'));

const actions = [];
const re = /'([a-z_.]+)':\s*\{\s*fn:\s*'([a-z_]+)',\s*minRole:\s*'(\w+)',\s*args:\s*\[([^\]]*)\](?:,\s*actorArg:\s*'(\w+)')?/g;
let m;
while ((m = re.exec(block))) {
  actions.push({
    name: m[1], fn: m[2], minRole: m[3],
    args: m[4].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean),
    actorArg: m[5] || null,
  });
}

const psql = (sql) => execFileSync('/usr/lib/postgresql/16/bin/psql',
  ['-h', '/tmp/pgrun', '-p', '5433', '-U', 'postgres', '-d', 'final', '-At', '-c', sql],
  { encoding: 'utf8' }).trim();

const rows = psql(`
  select p.proname || '|' || coalesce(array_to_string(p.proargnames, ','), '')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'am'`).split('\n').filter(Boolean);

const sigs = new Map();
for (const r of rows) {
  const [fn, args] = r.split('|');
  sigs.set(fn, (args || '').split(',').filter(Boolean));
}

let pass = 0; const fails = [];
for (const a of actions) {
  if (!sigs.has(a.fn)) { fails.push(`${a.name}: am.${a.fn}() does not exist`); continue; }
  const real = sigs.get(a.fn);
  const declared = [...a.args, ...(a.actorArg ? [a.actorArg] : [])];
  const missing = declared.filter((x) => !real.includes(x));
  if (missing.length) {
    fails.push(`${a.name}: am.${a.fn}() has no argument(s) ${missing.join(', ')} (real: ${real.join(', ')})`);
    continue;
  }
  if (!['moderator', 'admin', 'owner'].includes(a.minRole)) {
    fails.push(`${a.name}: unknown minRole "${a.minRole}"`); continue;
  }
  pass++;
}

console.log('='.repeat(70));
console.log(`  RPC contract: ${pass} of ${actions.length} admin actions match the database`);
console.log('='.repeat(70));
fails.forEach((f) => console.log('  FAIL  ' + f));

// every money-moving function should be reachable from the panel
const moneyFns = ['verify_payment', 'mark_cashout_paid', 'approve_refund', 'complete_enrolment',
                  'grant_trial_classes', 'settle_due', 'reverse_txn'];
const covered = new Set(actions.map((a) => a.fn));
const uncovered = moneyFns.filter((f) => !covered.has(f));
if (uncovered.length) console.log('  WARN  not exposed in the panel: ' + uncovered.join(', '));
else console.log('  every money-moving function is reachable from the admin panel');

process.exit(fails.length ? 1 : 0);
