#!/usr/bin/env node
/*
 * AllergenLedger — fixing the first misread report and closing D+1~D+3 (0027): the step after `rc_cases.js`.
 *
 *   node tools/rc_fix.js --rehearse --feedback <feedback.tsv> --fix <fix.patch> [--rc RC-01] [--keep]
 *        rehearse a fix patch on a copy of this folder in a temp folder outside it: paste the drafted RC rows into the
 *        copy's 72-hour table 6 (고침 대기), check them, apply the fix patch (assets/js/ only) with `git apply`, flip only
 *        that RC row to 고침 확인, then --check, the fixed cases, every internal test in tests/ (if present), the
 *        launch smoke and verify.py must pass in the copy. The copy is removed afterwards (--keep leaves it).
 *   node tools/rc_fix.js --close <D+1|D+2|D+3> [--feedback <feedback.tsv>] [--deploy 완료|보류] [--patch <번호>]
 *        the board line of the day card (tools/first-report-drill.md 6) from the feedback file (none = 0 reports) and
 *        the 72-hour table 6, with the closing checks (every RC candidate is in the table, the table passes --check,
 *        0 reports closes as "제보 0건, RC 0개" with the two example rows only)
 *   add --json for machine-readable output
 *
 * This folder is never changed: the feedback, the fix patch and the copy all live outside it (paths inside it are
 * refused, exit 2). No network, no login, no posting, no deploy. Exit 0 = OK, 2 = problems found / refused.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { triage, insideRepo } = require('./launch_log.js');
const { draft, verifyCases, checkTable } = require('./rc_cases.js');

const ROOT = path.join(__dirname, '..');
const DOC72 = 'tools/post-launch-72h.md';
const DAYS = ['D+1', 'D+2', 'D+3'];
const SKIP_DIRS = new Set(['.git', 'node_modules', 'qa']);
const SITE = ['allergens.js', 'extract.js', 'pricing.js', 'i18n.js', 'i18n-terms.js', 'i18n-quick.js', 'quick-check.js'];

const read = (f) => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');

function loadSite(root) {
  const ctx = { console, URLSearchParams };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of SITE) vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', f), 'utf8'), ctx, { filename: f });
  return ctx.AL;
}

/* paste RC rows after the last row of the 72-hour table 6 (what a person does at D+1 12:00) */
function pasteRows(doc, rows) {
  const i = doc.indexOf('## 6.');
  const j = doc.indexOf('## 7.', i);
  const lines = doc.slice(i, j).split('\n');
  let last = -1;
  lines.forEach((l, k) => { if (l.startsWith('| ')) last = k; });
  lines.splice(last + 1, 0, ...rows);
  return doc.slice(0, i) + lines.join('\n') + doc.slice(j);
}

/* the fix patch flips exactly one cell: the 상태 of that RC row */
function flipRow(doc, id) {
  const re = new RegExp('^(\\| ' + id + ' \\|.*\\| )고침 대기( \\|)$', 'm');
  if (!re.test(doc)) return null;
  return doc.replace(re, '$1고침 확인$2');
}

const patchFiles = (text) => Array.from(text.matchAll(/^diff --git a\/(\S+) b\/(\S+)$/gm), (m) => m[2]);

function copyRepo(dest) {
  fs.cpSync(ROOT, dest, {
    recursive: true,
    filter: (src) => { const b = path.basename(src); return !(SKIP_DIRS.has(b) && path.dirname(src) === ROOT) && b.toLowerCase() !== 'desktop.ini'; },
  });
}

function sh(cmd, args, cwd, extraEnv) {
  const env = Object.assign({}, process.env, extraEnv || {});
  delete env.NODE_TEST_CONTEXT; /* a nested `node --test` must report on its own, not to an outer test runner */
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, out: (r.stdout || '') + (r.stderr || ''), error: r.error };
}

function nodeTests(copy) {
  const dir = path.join(copy, 'tests');
  if (!fs.existsSync(dir)) return { ran: false, line: '내부 테스트 없음(tests/ 없음) — 건너뜀' };
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.test.js')).sort().map((f) => 'tests/' + f);
  if (!files.length) return { ran: false, line: '내부 테스트 없음 — 건너뜀' };
  /* AL_FIX_REHEARSAL tells the 0027 internal test not to start another rehearsal inside this copy */
  const r = sh(process.execPath, ['--test', '--test-reporter=tap', ...files], copy, { AL_FIX_REHEARSAL: '1' });
  const num = (k) => { const m = new RegExp('^\\S*\\s*' + k + '\\s+(\\d+)', 'm').exec(r.out); return m ? +m[1] : 0; };
  const t = { ran: true, files: files.length, tests: num('tests'), pass: num('pass'), fail: num('fail'), skipped: num('skipped') };
  t.ok = r.status === 0 && t.tests > 0 && t.fail === 0;
  t.failed = t.ok ? [] : r.out.split(/\r?\n/).filter((l) => /^\s*not ok /.test(l)).slice(0, 10).map((l) => l.trim());
  t.line = '내부 테스트 ' + t.pass + '/' + t.tests + ' (fail ' + t.fail + ', 건너뜀 ' + t.skipped + ', 파일 ' + t.files + ')';
  return t;
}

function smoke(copy) {
  const r = sh(process.execPath, ['tools/launch_smoke.js'], copy);
  const m = /^(PASS|FAIL) (\d+)\/(\d+)/m.exec(r.out);
  return { ok: r.status === 0 && Boolean(m) && m[1] === 'PASS', line: m ? m[0] : 'launch_smoke 출력 없음' };
}

function verifyPy(copy) {
  if (!fs.existsSync(path.join(copy, 'tools/verify.py'))) return { ok: true, line: 'verify.py 없음 — 건너뜀' };
  const r = sh('python', ['tools/verify.py'], copy);
  if (r.error) return { ok: true, skip: true, line: 'verify.py SKIP(python 없음)' };
  if (/No module named 'playwright'/.test(r.out)) return { ok: true, skip: true, line: 'verify.py SKIP(playwright 없음)' };
  return { ok: r.status === 0, line: 'verify.py ' + (r.status === 0 ? 'PASS' : 'FAIL') };
}

function rehearse(opts) {
  const problems = []; const steps = [];
  const fb = read(opts.feedback);
  const fixText = read(opts.fix);
  const files = patchFiles(fixText);
  if (!files.length) problems.push('고침 패치에 diff --git 줄이 없음');
  const outside = files.filter((f) => !/^assets\/js\/[\w-]+\.js$/.test(f));
  if (outside.length) problems.push('리허설 고침 패치는 assets/js/ 만 바꾼다(6번 표 상태는 이 도구가 바꾼다): ' + outside.join(', '));
  const d = draft(fb);
  if (!d.ok) problems.push(...d.problems.map((p) => '제보 파일: ' + p));
  if (!d.cases.length) problems.push('제보 파일에서 회귀 후보가 나오지 않음(재현 안 됨이거나 오판 줄 없음)');
  const target = opts.rc || (d.cases[0] && d.cases[0].id);
  if (d.cases.length && !d.cases.some((c) => c.id === target)) problems.push(target + ' 는 이번 초안의 RC 가 아님(' + d.cases.map((c) => c.id).join(', ') + ')');
  if (problems.length) return { ok: false, problems, steps, target, files };

  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'al-fix-'));
  const copy = path.join(base, 'allergen-ledger');
  const r = { ok: false, problems, steps, target, files, copy: opts.keep ? copy : undefined };
  try {
    copyRepo(copy);
    const docFile = path.join(copy, DOC72);
    /* 1. paste (고침 대기) and check before the fix */
    fs.writeFileSync(docFile, pasteRows(read(docFile), d.rows), 'utf8');
    const before = checkTable(read(docFile), loadSite(copy));
    r.before = { waiting: before.waiting, fixed: before.fixed, lastRc: before.lastRc };
    steps.push('1) RC 줄 ' + d.rows.length + '개를 사본 6번 표에 붙임 → --check ' + (before.ok ? 'OK' : 'FAIL') + ' (고침 대기 ' + before.waiting + ' · 고침 확인 ' + before.fixed + ')');
    if (!before.ok) problems.push(...before.problems.map((p) => '고치기 전: ' + p));
    /* 2. apply the fix patch to the copy */
    const ap = sh('git', ['apply', '--whitespace=nowarn', path.resolve(opts.fix)], copy);
    steps.push('2) 고침 패치 git apply (' + files.join(', ') + ') → ' + (ap.status === 0 ? 'OK' : 'FAIL'));
    if (ap.status !== 0) { problems.push('git apply 실패: ' + ap.out.trim().split(/\r?\n/)[0]); return r; }
    /* 3. flip only the target row, then the table and the fixed cases */
    const flipped = flipRow(read(docFile), target);
    if (!flipped) { problems.push(target + ' 줄(고침 대기)을 사본 6번 표에서 못 찾음'); return r; }
    fs.writeFileSync(docFile, flipped, 'utf8');
    const AL = loadSite(copy);
    const after = checkTable(read(docFile), AL);
    r.after = { waiting: after.waiting, fixed: after.fixed, lastRc: after.lastRc };
    steps.push('3) ' + target + ' 만 고침 확인으로 → --check ' + (after.ok ? 'OK' : 'FAIL') + ' (고침 대기 ' + after.waiting + ' · 고침 확인 ' + after.fixed + ')');
    if (!after.ok) problems.push(...after.problems.map((p) => '고친 뒤: ' + p));
    if (after.fixed !== before.fixed + 1 || after.waiting !== before.waiting - 1) problems.push('고친 뒤 상태 변화가 그 줄 하나가 아님');
    const cases = d.cases.map((c) => Object.assign({}, c, { status: c.id === target ? '고침 확인' : c.status }));
    const vc = verifyCases(cases, AL);
    r.cases = { waiting: vc.waiting, fixed: vc.fixed };
    steps.push('4) 고정 케이스 → 고침 대기 ' + vc.waiting + ' · 고침 확인 ' + vc.fixed + ' · 문제 ' + vc.problems.length);
    if (!vc.ok) problems.push(...vc.problems.map((p) => '고정 케이스: ' + p));
    /* 4. every internal test, the launch smoke, verify.py in the copy */
    const t = nodeTests(copy); r.tests = t;
    steps.push('5) ' + t.line);
    if (t.ran && !t.ok) problems.push('사본 내부 테스트 실패: ' + (t.failed.join(' / ') || 'exit ' + t.fail));
    const s = smoke(copy); r.smoke = s.line;
    steps.push('6) launch_smoke ' + s.line);
    if (!s.ok) problems.push('사본 launch_smoke: ' + s.line);
    const py = verifyPy(copy); r.py = py.line;
    steps.push('7) ' + py.line);
    if (!py.ok) problems.push('사본 ' + py.line);
    r.ok = problems.length === 0;
    return r;
  } finally {
    if (!opts.keep) fs.rmSync(base, { recursive: true, force: true });
  }
}

function close(day, opts) {
  const problems = [];
  let t = { counts: {}, rc: [], notReproduced: 0, problems: [] };
  if (opts.feedback) {
    t = triage(read(opts.feedback));
    problems.push(...t.problems.map((p) => '제보 파일: ' + p));
  }
  const reports = Object.values(t.counts).reduce((a, b) => a + b, 0);
  const misread = (t.counts['오판-놓침'] || 0) + (t.counts['오판-과잉'] || 0);
  const doc = read(path.join(ROOT, DOC72));
  const tab = checkTable(doc, loadSite(ROOT));
  if (!tab.ok) problems.push(...tab.problems.map((p) => '6번 표: ' + p));
  /* every candidate from the feedback must already be in the table (pasted at D+1 12:00) */
  const inTable = new Set(doc.split(/\r?\n/).filter((l) => /^\| RC-\d\d \|/.test(l)).map((l) => { const c = l.split('|').map((x) => x.trim()); return c[4] + '\u0000' + c[5]; }));
  const missing = t.rc.filter((c) => !inTable.has(c.sentence + '\u0000' + c.allergen));
  if (missing.length) problems.push('6번 표에 아직 없는 회귀 후보 ' + missing.length + '개(rc_cases.js --draft 줄을 붙일 것)');
  const k = tab.lastRc;
  const rcSpan = k ? 'RC-01' + (k > 1 ? '~RC-' + String(k).padStart(2, '0') : '') : '';
  const deploy = opts.deploy ? '배포 ' + opts.deploy : '배포 —';
  let line;
  if (day === 'D+1') line = 'D+1: 제보 ' + reports + '건(오판 ' + misread + '), ' + (k ? rcSpan + ' 고침 대기 ' + tab.waiting : 'RC 없음') + ', 재현 안 됨 ' + t.notReproduced + ', ' + deploy;
  else if (day === 'D+2') line = 'D+2: 새 제보 ' + reports + '건, 고침 대기 ' + tab.waiting + ' · 고침 확인 ' + (tab.fixed - tab.examples) + ', 고치는 패치 ' + (opts.patch || '없음');
  else line = 'D+3 마감: 제보 ' + reports + '건, RC ' + k + '개(고침 확인 ' + (tab.fixed - tab.examples) + '), 다음 패치 후보 ' + tab.waiting + '개';
  const zero = reports === 0 && k === 0;
  if (day === 'D+3' && zero && tab.rows !== tab.examples) problems.push('제보 0건인데 6번 표에 예시 밖 줄이 있음');
  return { ok: problems.length === 0, problems, day, line, zero, reports, misread, rc: k, waiting: tab.waiting, fixed: tab.fixed - tab.examples, examples: tab.examples };
}

function main(argv) {
  const json = argv.includes('--json');
  const arg = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : undefined; };
  const refuse = (f) => { console.error('거부: ' + f + ' 는 저장소 안이다. 제보 파일·고침 패치·사본은 저장소 밖 임시 폴더에 둔다(tools/first-fix-rehearsal.md 4번).'); return 2; };
  const out = (r, lines) => { if (json) console.log(JSON.stringify(r, null, 1)); else lines.forEach((l) => console.log(l)); };

  if (argv.includes('--rehearse')) {
    const feedback = arg('--feedback'); const fix = arg('--fix');
    if (!feedback || !fix) { console.error('--rehearse 는 --feedback <파일> --fix <고침 패치> 가 필요하다'); return 2; }
    for (const f of [feedback, fix]) if (insideRepo(f)) return refuse(f);
    const r = rehearse({ feedback, fix, rc: arg('--rc'), keep: argv.includes('--keep') });
    out(r, [...r.steps, ...r.problems.map((p) => 'PROBLEM ' + p), r.copy ? 'copy kept: ' + r.copy : '', r.ok ? 'OK' : 'FAIL'].filter(Boolean));
    return r.ok ? 0 : 2;
  }

  const day = arg('--close');
  if (day !== undefined) {
    if (!DAYS.includes(day)) { console.error('--close 는 D+1·D+2·D+3 중 하나'); return 2; }
    const feedback = arg('--feedback');
    if (feedback && insideRepo(feedback)) return refuse(feedback);
    const deploy = arg('--deploy');
    if (deploy !== undefined && !['완료', '보류'].includes(deploy)) { console.error('--deploy 는 완료·보류 중 하나'); return 2; }
    const r = close(day, { feedback, deploy, patch: arg('--patch') });
    out(r, [...r.problems.map((p) => 'PROBLEM ' + p), r.line, r.ok ? 'OK' : 'FAIL']);
    return r.ok ? 0 : 2;
  }
  console.error('usage: node tools/rc_fix.js --rehearse --feedback <feedback.tsv> --fix <fix.patch> [--rc RC-01] [--keep] | --close <D+1|D+2|D+3> [--feedback <feedback.tsv>] [--deploy 완료|보류] [--patch <번호>] [--json]');
  return 2;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { rehearse, close, pasteRows, flipRow, patchFiles, main };
