#!/usr/bin/env node
// Runs every case in evals/cases.js through /api/reflect and applies evals/checks.js.
//
//   node evals/run.js                      local: calls api/reflect.js directly (needs ANTHROPIC_API_KEY)
//   node evals/run.js --url https://host   remote: calls a deployed /api/reflect
//   node evals/run.js --only banking       one case
//   node evals/run.js --recheck            re-score evals/results/latest.json, no model calls
//
// Exit code 1 if any check fails. Full responses are written to evals/results/latest.json.

const fs = require('fs');
const path = require('path');
const cases = require('./cases');
const { runChecks, CHECKS } = require('./checks');

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const url = flag('--url');
const only = flag('--only');

async function reflectRemote(dump) {
  const base = url.replace(/\/$/, '');
  const res = await fetch(`${base}/api/reflect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ dump }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.error || 'no error message'}`);
  return body;
}

function reflectLocal(dump) {
  const handler = require('../api/reflect');
  return new Promise((resolve, reject) => {
    const res = {
      code: 200,
      setHeader() {},
      status(c) { this.code = c; return this; },
      json(body) { this.code === 200 ? resolve(body) : reject(new Error(`HTTP ${this.code}: ${body.error} ${body.detail || ''}`)); },
      end() { reject(new Error(`HTTP ${this.code}`)); },
    };
    const req = { method: 'POST', body: { dump }, headers: { origin: 'http://localhost', host: 'localhost' } };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}

(async () => {
  const selected = only ? cases.filter((c) => c.name === only) : cases;
  if (!selected.length) { console.error(`No case named "${only}"`); process.exit(2); }
  const saved = args.includes('--recheck')
    ? JSON.parse(fs.readFileSync(path.join(__dirname, 'results', 'latest.json'), 'utf8')).results
    : null;
  if (!saved && !url && !(process.env.ANTHROPIC_API_KEY || process.env.Anthropic_API_Key || process.env.anthropic_api_key)) {
    console.error('No ANTHROPIC_API_KEY in the environment. Set one, or pass --url to test a deployed copy.');
    process.exit(2);
  }

  const results = [];
  for (const c of selected) {
    process.stdout.write(`${c.name.padEnd(12)} `);
    try {
      const prior = saved && saved.find((r) => r.case === c.name && r.reflections);
      if (saved && !prior) throw new Error('no saved response for this case');
      const body = prior
        ? { reflections: prior.reflections, meta: { model: prior.model } }
        : await (url ? reflectRemote(c.dump) : reflectLocal(c.dump));
      const findings = runChecks(body.reflections, c);
      results.push({ case: c.name, model: body.meta?.model, findings, reflections: body.reflections });
      const fails = findings.filter((f) => f.level === 'fail');
      const warns = findings.filter((f) => f.level === 'warn');
      console.log(CHECKS.map((k) => `${k} ${fails.some((f) => f.check === k) ? 'FAIL' : 'ok'}`).join('  ') +
        (warns.length ? `  (${warns.length} warning${warns.length > 1 ? 's' : ''})` : ''));
      for (const f of findings) console.log(`    ${f.level.toUpperCase()} ${f.check} @ ${f.where}: ${f.detail}`);
    } catch (err) {
      results.push({ case: c.name, error: err.message });
      console.log(`ERROR ${err.message}`);
    }
  }

  const dir = path.join(__dirname, 'results');
  fs.mkdirSync(dir, { recursive: true });
  if (!saved) fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify({ ran_at: new Date().toISOString(), target: url || 'local', results }, null, 2));

  const failed = results.filter((r) => r.error || r.findings.some((f) => f.level === 'fail'));
  console.log(`\n${results.length - failed.length} of ${results.length} cases passed. Details: evals/results/latest.json`);
  process.exit(failed.length ? 1 : 0);
})();
