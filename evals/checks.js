// Deterministic checks on a /api/reflect response. No model calls here.
//
// Each check returns a list of findings: { check, level: 'fail' | 'warn', where, detail }.

const STOP = new Set(('a an and are as at be been but by for from had has have he her his i in into is it its ' +
  'me my of on or our she so than that the their them they this to was we were which who will with you your ' +
  'across over per each every also more most not no all any both while during after before').split(' '));

const NUMBER_WORDS = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8',
  nine: '9', ten: '10', eleven: '11', twelve: '12', zero: '0' };

// Tech / product vocabulary the system prompt says to use ONLY if the dump uses it.
const TECH_TERMS = ['sprint', 'sprints', 'roadmap', 'roadmaps', 'okr', 'okrs', 'backlog', 'standup', 'standups',
  'pull request', 'pull requests', 'product manager', 'user stories', 'mvp', 'feature launch', 'engineering team'];

const norm = (s) => String(s).toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

function numbers(text) {
  const out = new Set();
  const t = norm(text);
  for (const m of t.matchAll(/\d[\d,]*(?:\.\d+)?/g)) out.add(m[0].replace(/,/g, '').replace(/\.0+$/, ''));
  for (const [word, digit] of Object.entries(NUMBER_WORDS)) {
    if (new RegExp(`\\b${word}\\b`).test(t)) out.add(digit);
  }
  return out;
}

function words(text) {
  return norm(text).split(/[^a-z0-9']+/).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));
}

// Crude stem so "trained" matches "training", "vendors" matches "vendor".
const stem = (w) => w.replace(/(ing|ed|es|s)$/, '');

function overlap(claim, dump) {
  const claimWords = words(claim);
  if (!claimWords.length) return 1;
  const dumpStems = new Set(words(dump).map(stem));
  const hit = claimWords.filter((w) => dumpStems.has(stem(w))).length;
  return hit / claimWords.length;
}

// Fields that must be grounded in the dump, with how strict to be.
// verbatim: the prompt asks for the user's own words. paraphrase: a close summary.
function evidenceFields(r) {
  const out = [];
  // "No count or duration in the dump." is the answer the prompt asks for when there is nothing to cite.
  const push = (where, text, kind) => {
    if (typeof text === 'string' && text.trim() && !/^no count or duration in the dump\.?$/i.test(text.trim())) out.push({ where, text, kind });
  };
  (r.year_articulated?.themes || []).forEach((t, i) => push(`themes[${i}].evidence`, t.evidence, 'paraphrase'));
  (r.underselling?.wins_missing_impact || []).forEach((w, i) => push(`wins_missing_impact[${i}].raw`, w.raw, 'verbatim'));
  push('housework.evidence', r.underselling?.housework?.evidence, 'paraphrase');
  push('feedback_decoded.raw', r.feedback_decoded?.raw, 'verbatim');
  return out;
}

const THRESHOLD = { verbatim: 0.85, paraphrase: 0.6 };

function checkSchema(r) {
  const findings = [];
  const need = ['year_articulated', 'underselling', 'feedback_decoded', 'next_moves', 'recommendation'];
  for (const k of need) if (!(k in (r || {}))) findings.push({ check: 'schema', level: 'fail', where: k, detail: 'missing key' });
  if (r?.year_articulated && !Array.isArray(r.year_articulated.themes)) {
    findings.push({ check: 'schema', level: 'fail', where: 'year_articulated.themes', detail: 'not an array' });
  }
  return findings;
}

// Percentages that follow from two figures in the dump (3 of 11 = 27%, 19 down to 8 = 58%).
function derivedPercents(dumpNums) {
  const vals = [...dumpNums].map(Number).filter((n) => n > 0);
  const out = new Set();
  const add = (x) => { if (isFinite(x) && x > 0 && x <= 1000) { out.add(String(Math.round(x))); out.add(String(Math.floor(x))); } };
  for (const a of vals) for (const b of vals) { add((a / b) * 100); add((Math.abs(a - b) / b) * 100); }
  return out;
}

// Every number cited as evidence must exist in the dump. One exception: a figure
// written as a percentage ("27%") passes if it follows from two numbers in the
// dump. Estimates and assumptions ("about 10 hours a week") fail.
function checkNumbers(r, dump) {
  const findings = [];
  const dumpNums = numbers(dump);
  const derived = derivedPercents(dumpNums);
  const scan = (where, text, level) => {
    const t = norm(text);
    const percents = new Set();
    for (const m of t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(?:%|percent)/g)) percents.add(m[1].replace(/,/g, '').replace(/\.0+$/, ''));
    const missing = [...numbers(text)].filter((n) => !dumpNums.has(n) && !(percents.has(n) && derived.has(n)));
    if (missing.length) findings.push({ check: 'numbers', level, where, detail: `not in dump: ${missing.join(', ')}` });
  };
  for (const f of evidenceFields(r)) scan(f.where, f.text, 'fail');
  // The email may legitimately name a future year, so warn only.
  const email = r.underselling?.housework?.draft_email;
  if (typeof email === 'string') scan('housework.draft_email', email, 'warn');
  return findings;
}

// Evidence must be made of the dump's own words.
function checkGrounding(r, dump) {
  const findings = [];
  for (const f of evidenceFields(r)) {
    const score = overlap(f.text, dump);
    if (score < THRESHOLD[f.kind]) {
      findings.push({
        check: 'grounding', level: 'fail', where: f.where,
        detail: `${Math.round(score * 100)}% of its words are in the dump (needs ${THRESHOLD[f.kind] * 100}%): "${f.text.slice(0, 90)}"`,
      });
    }
  }
  return findings;
}

// Tech/PM words that the dump never used.
function checkVocabulary(r, dump) {
  const out = norm(JSON.stringify(r));
  const src = norm(dump);
  const leaked = TECH_TERMS.filter((t) => new RegExp(`\\b${t}\\b`).test(out) && !new RegExp(`\\b${t}\\b`).test(src));
  return leaked.length
    ? [{ check: 'vocabulary', level: 'fail', where: 'whole response', detail: `tech/PM terms not in dump: ${leaked.join(', ')}` }]
    : [];
}

// A thin dump should produce less, and missing feedback should stay missing.
function checkRestraint(r, testCase) {
  const findings = [];
  const themes = r.year_articulated?.themes || [];
  if (testCase.thin && themes.length > 2) {
    findings.push({ check: 'restraint', level: 'fail', where: 'themes', detail: `${themes.length} themes from a thin dump (max 2)` });
  }
  const raw = r.feedback_decoded?.raw;
  if (testCase.feedback === false && raw && norm(raw) !== 'null') {
    findings.push({ check: 'restraint', level: 'fail', where: 'feedback_decoded.raw', detail: `invented feedback: "${String(raw).slice(0, 80)}"` });
  }
  return findings;
}

function runChecks(reflections, testCase) {
  const schema = checkSchema(reflections);
  if (schema.length) return schema;
  return [
    ...checkNumbers(reflections, testCase.dump),
    ...checkGrounding(reflections, testCase.dump),
    ...checkVocabulary(reflections, testCase.dump),
    ...checkRestraint(reflections, testCase),
  ];
}

module.exports = { runChecks, numbers, overlap, CHECKS: ['schema', 'numbers', 'grounding', 'vocabulary', 'restraint'] };
